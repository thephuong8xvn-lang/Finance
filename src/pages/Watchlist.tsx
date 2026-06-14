import React, { useState, useEffect, useMemo, useRef } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/context/AuthContext'
import { PriceTag } from '@/components/PriceTag'
import { Skeleton, EmptyState } from '@/components/FeedbackStates'
import { formatNumber, formatVolume } from '@/lib/formatters'
import {
  Star,
  Bell,
  Search,
  Sparkles,
  Plus,
  ExternalLink,
  ChevronRight,
  Inbox
} from 'lucide-react'

interface WatchlistItem {
  symbol: string
  company_name: string | null
  exchange_code: string
  close: number
  ref: number
  ceil: number
  floor: number
  change: number
  changePct: number
  volume: number
  value: number
  signal: any | null
}

export const Watchlist: React.FC = () => {
  const { user } = useAuth()
  const navigate = useNavigate()

  const [loading, setLoading] = useState(true)
  const [watchlistItems, setWatchlistItems] = useState<WatchlistItem[]>([])
  const [searchQuery, setSearchQuery] = useState('')
  const [latestDate, setLatestDate] = useState<string | null>(null)

  const searchInputRef = useRef<HTMLInputElement>(null)

  // 1. Focus search with Ctrl+K shortcut
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault()
        searchInputRef.current?.focus()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  // 2. Fetch all watchlist data
  const fetchWatchlistData = async () => {
    if (!user) return
    setLoading(true)
    try {
      // a. Lấy 2 ngày EOD gần nhất (dùng HPG làm mẫu)
      const { data: datesData } = await supabase
        .from('price_history')
        .select('date')
        .eq('symbol', 'HPG')
        .order('date', { ascending: false })
        .limit(2)

      if (!datesData || datesData.length === 0) {
        setLoading(false)
        return
      }

      const date1 = datesData[0]?.date
      const date2 = datesData[1]?.date
      setLatestDate(date1)

      // b. Lấy danh sách các mã đang theo dõi của user
      const { data: watchlistData, error: watchlistErr } = await supabase
        .from('watchlist')
        .select('symbol')
        .eq('user_id', user.id)

      if (watchlistErr) throw watchlistErr

      if (!watchlistData || watchlistData.length === 0) {
        setWatchlistItems([])
        setLoading(false)
        return
      }

      const symbolsList = watchlistData.map(w => w.symbol)

      // c. Lấy thông tin chi tiết symbol (sàn, tên công ty)
      const { data: symbolsData, error: symbolsErr } = await supabase
        .from('symbols')
        .select('symbol, company_name, exchange_code')
        .in('symbol', symbolsList)

      if (symbolsErr) throw symbolsErr

      // d. Lấy giá EOD trong 2 ngày gần nhất
      const { data: priceData, error: priceErr } = await supabase
        .from('price_history')
        .select('symbol, date, close, open, high, low, volume, value')
        .in('symbol', symbolsList)
        .in('date', [date1, date2])

      if (priceErr) throw priceErr

      // e. Lấy tín hiệu mới trong ngày EOD gần nhất
      const { data: signalsData, error: signalsErr } = await supabase
        .from('signals')
        .select('*, strategies(name, code)')
        .in('symbol', symbolsList)
        .eq('trigger_date', date1)

      if (signalsErr) throw signalsErr

      // f. Nhóm dữ liệu giá
      const priceBySymbol: { [symbol: string]: { latest?: any; prev?: any } } = {}
      priceData?.forEach(p => {
        if (!priceBySymbol[p.symbol]) {
          priceBySymbol[p.symbol] = {}
        }
        if (p.date === date1) {
          priceBySymbol[p.symbol].latest = p
        } else if (p.date === date2) {
          priceBySymbol[p.symbol].prev = p
        }
      })

      // g. Nhóm tín hiệu
      const signalsBySymbol: { [symbol: string]: any } = {}
      signalsData?.forEach(s => {
        signalsBySymbol[s.symbol] = s
      })

      // h. Lấy danh sách exchanges để tính biên độ
      const { data: exchanges } = await supabase.from('exchanges').select('*')
      const exchangeMap = new Map(exchanges?.map(e => [e.code, Number(e.price_limit_pct)]) || [])

      // i. Tổng hợp dữ liệu hiển thị
      const processed = symbolsData?.map(s => {
        const prices = priceBySymbol[s.symbol] || {}
        const latestPrice = prices.latest
        const prevPrice = prices.prev
        const signal = signalsBySymbol[s.symbol] || null

        const close = latestPrice?.close ? Number(latestPrice.close) : 0
        const ref = prevPrice?.close ? Number(prevPrice.close) : (latestPrice?.open ? Number(latestPrice.open) : 0)
        
        const limitPct = exchangeMap.get(s.exchange_code) || 7
        const ceil = Math.floor(ref * (1 + limitPct / 100) * 100) / 100
        const floor = Math.ceil(ref * (1 - limitPct / 100) * 100) / 100
        const change = close - ref
        const changePct = ref > 0 ? (change / ref) * 100 : 0

        return {
          symbol: s.symbol,
          company_name: s.company_name,
          exchange_code: s.exchange_code,
          close,
          ref,
          ceil,
          floor,
          change,
          changePct,
          volume: latestPrice?.volume ? Number(latestPrice.volume) : 0,
          value: latestPrice?.value ? Number(latestPrice.value) : 0,
          signal
        }
      }) || []

      setWatchlistItems(processed)
    } catch (err) {
      console.error('Lỗi lấy danh sách Watchlist:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchWatchlistData()
  }, [user])

  // 3. Remove item from watchlist
  const handleRemoveWatchlist = async (symbol: string) => {
    if (!user) return
    try {
      const { error } = await supabase
        .from('watchlist')
        .delete()
        .eq('user_id', user.id)
        .eq('symbol', symbol)

      if (error) throw error
      setWatchlistItems(prev => prev.filter(item => item.symbol !== symbol))
    } catch (err) {
      console.error('Lỗi xóa watchlist:', err)
      alert('Không thể xóa khỏi danh sách theo dõi.')
    }
  }

  // 4. Search filter helper
  const removeAccents = (str: string) => {
    return str
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
  }

  const filteredItems = useMemo(() => {
    const cleanQuery = removeAccents(searchQuery.toLowerCase().trim())
    if (!cleanQuery) return watchlistItems

    return watchlistItems.filter(item => {
      const cleanSymbol = item.symbol.toLowerCase()
      const cleanCompany = removeAccents(item.company_name?.toLowerCase() || '')
      return cleanSymbol.includes(cleanQuery) || cleanCompany.includes(cleanQuery)
    })
  }, [searchQuery, watchlistItems])

  // 5. Calculate KPI stats
  const stats = useMemo(() => {
    let ups = 0
    let downs = 0
    let references = 0
    let signalsCount = 0

    watchlistItems.forEach(item => {
      if (item.change > 0) ups++
      else if (item.change < 0) downs++
      else references++

      if (item.signal) signalsCount++
    })

    return {
      total: watchlistItems.length,
      ups,
      downs,
      references,
      signalsCount
    }
  }, [watchlistItems])

  return (
    <div className="space-y-6">
      {/* 1. Header & Quick stats */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-yellow-500">
            <Star className="w-5 h-5 fill-yellow-500/10" />
            <span className="text-[11px] font-bold tracking-wider uppercase font-sans">Danh mục của tôi</span>
          </div>
          <h1 className="text-[24px] font-bold text-[#F7F9FB] tracking-tight">Watchlist theo dõi</h1>
          <p className="text-[13px] text-[#97A1B0]">Giám sát biến động giá, khối lượng giao dịch và tín hiệu kỹ thuật tức thì.</p>
        </div>

        <Link
          to="/market"
          className="h-9 px-3 bg-[#2E6FF2] hover:opacity-90 active:scale-[0.98] text-white font-semibold rounded-lg text-[13px] transition-all flex items-center gap-1.5 shadow-md shadow-[#2E6FF2]/10 w-fit"
        >
          <Plus className="w-4.5 h-4.5" />
          Thêm mã chứng khoán
        </Link>
      </div>

      {/* 2. KPI Summary Widgets */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        {/* Total */}
        <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-4 flex flex-col justify-between">
          <span className="text-[11px] font-bold text-[#6B7585] uppercase tracking-wider">Đang theo dõi</span>
          <span className="text-[22px] font-bold text-[#F7F9FB] mt-2 font-mono">{stats.total} <span className="text-[12px] font-normal text-[#97A1B0]">mã</span></span>
        </div>

        {/* Ups */}
        <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-4 flex flex-col justify-between">
          <span className="text-[11px] font-bold text-[#6B7585] uppercase tracking-wider flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-price-up"></span> Mã Tăng giá
          </span>
          <span className="text-[22px] font-bold text-price-up mt-2 font-mono">
            {stats.ups}
            {stats.total > 0 && (
              <span className="text-[11px] font-normal text-[#97A1B0] ml-1.5">
                ({Math.round((stats.ups / stats.total) * 100)}%)
              </span>
            )}
          </span>
        </div>

        {/* Downs */}
        <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-4 flex flex-col justify-between">
          <span className="text-[11px] font-bold text-[#6B7585] uppercase tracking-wider flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-price-down"></span> Mã Giảm giá
          </span>
          <span className="text-[22px] font-bold text-price-down mt-2 font-mono">
            {stats.downs}
            {stats.total > 0 && (
              <span className="text-[11px] font-normal text-[#97A1B0] ml-1.5">
                ({Math.round((stats.downs / stats.total) * 100)}%)
              </span>
            )}
          </span>
        </div>

        {/* Unchanged */}
        <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-4 flex flex-col justify-between">
          <span className="text-[11px] font-bold text-[#6B7585] uppercase tracking-wider flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-price-ref"></span> Tham chiếu
          </span>
          <span className="text-[22px] font-bold text-price-ref mt-2 font-mono">{stats.references}</span>
        </div>

        {/* New Signals */}
        <div className="bg-[#151A21] border border-[#2E6FF2]/20 rounded-xl p-4 flex flex-col justify-between shadow-xs">
          <span className="text-[11px] font-bold text-[#6B7585] uppercase tracking-wider flex items-center gap-1">
            <Sparkles className="w-3.5 h-3.5 text-[#2E6FF2]" /> Tín hiệu hôm nay
          </span>
          <span className="text-[22px] font-bold text-[#2E6FF2] mt-2 font-mono">
            {stats.signalsCount}
            {stats.signalsCount > 0 && (
              <span className="animate-ping absolute inline-flex h-2 w-2 rounded-full bg-red-400 opacity-75 ml-1 mt-1"></span>
            )}
          </span>
        </div>
      </div>

      {/* 3. Toolbar */}
      <div className="flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-4 bg-[#151A21] border border-[#232B36] px-4 py-3 rounded-xl">
        <div className="relative flex-grow max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-[#8c90a0] w-4.5 h-4.5" />
          <input
            ref={searchInputRef}
            type="text"
            placeholder="Tìm nhanh mã hoặc tên công ty trong danh sách... (Ctrl+K)"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full h-10 bg-[#0C0F14] border border-[#232B36] rounded-lg pl-9 pr-4 text-[13px] text-[#E4E8EE] outline-none focus:border-[#2E6FF2] transition-colors"
          />
        </div>

        {latestDate && (
          <div className="text-[11.5px] text-[#97A1B0] flex items-center justify-end font-mono">
            Phiên dữ liệu EOD: {new Date(latestDate).toLocaleDateString('vi-VN')}
          </div>
        )}
      </div>

      {/* 4. Content Workspace */}
      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : watchlistItems.length === 0 ? (
        <EmptyState
          icon={Star}
          title="Watchlist của bạn đang trống"
          description="Bạn chưa theo dõi bất kỳ cổ phiếu nào. Hãy truy cập Bảng giá để bắt đầu lập danh sách giám sát các mã quan trọng."
          action={
            <Link
              to="/market"
              className="px-4 py-2 bg-[#2E6FF2] hover:opacity-90 rounded-lg text-[13px] font-semibold text-white inline-flex items-center gap-1"
            >
              Xem bảng giá chứng khoán
              <ChevronRight className="w-4 h-4" />
            </Link>
          }
        />
      ) : filteredItems.length === 0 ? (
        <EmptyState
          icon={Inbox}
          title="Không tìm thấy kết quả"
          description={`Không tìm thấy mã hoặc doanh nghiệp nào khớp với từ khóa "${searchQuery}".`}
        />
      ) : (
        <div className="bg-[#151A21] border border-[#232B36] rounded-xl overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-[13px]">
              <thead className="bg-[#0C0F14] border-b border-[#232B36] text-[11px] font-semibold uppercase tracking-wider text-[#6B7585]">
                <tr>
                  <th className="px-4 py-3 w-10 text-center"></th>
                  <th className="px-4 py-3">Mã CK</th>
                  <th className="px-4 py-3 hidden md:table-cell">Doanh nghiệp</th>
                  <th className="px-4 py-3 text-center">Sàn</th>
                  <th className="px-4 py-3 text-right">Trần / TC / Sàn</th>
                  <th className="px-4 py-3 text-right">Khớp lệnh</th>
                  <th className="px-4 py-3 text-right">Khối lượng</th>
                  <th className="px-4 py-3 text-right">Giá trị (Tỷ)</th>
                  <th className="px-4 py-3 text-center">Tín hiệu mới hôm nay</th>
                  <th className="px-4 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#232B36]">
                {filteredItems.map((item) => {
                  let rowColorClass = 'text-[#E4E8EE]'
                  if (item.change > 0) {
                    rowColorClass = item.close === item.ceil ? 'text-price-ceil' : 'text-price-up'
                  } else if (item.change < 0) {
                    rowColorClass = item.close === item.floor ? 'text-price-floor' : 'text-price-down'
                  } else if (item.close > 0) {
                    rowColorClass = 'text-price-ref'
                  }

                  return (
                    <tr
                      key={item.symbol}
                      className="hover:bg-[#1C232C]/30 transition-colors group cursor-pointer"
                      onClick={() => navigate(`/stocks/${item.symbol}`)}
                    >
                      {/* Star (Remove from watchlist) */}
                      <td
                        className="px-4 py-3 text-center"
                        onClick={(e) => {
                          e.stopPropagation()
                          handleRemoveWatchlist(item.symbol)
                        }}
                      >
                        <button
                          className="text-yellow-500 hover:text-[#97A1B0] transition-colors"
                          title="Hủy theo dõi"
                        >
                          <Star className="w-4.5 h-4.5 fill-yellow-500 hover:fill-none" />
                        </button>
                      </td>

                      {/* Symbol */}
                      <td className="px-4 py-3.5 font-bold">
                        <div className="flex items-center gap-1.5">
                          <span className={`${rowColorClass} font-mono text-[14px] tracking-wide`}>
                            {item.symbol}
                          </span>
                          <ExternalLink className="w-3 h-3 text-[#6B7585] opacity-0 group-hover:opacity-100 transition-opacity" />
                        </div>
                      </td>

                      {/* Company Name */}
                      <td className="px-4 py-3.5 text-[#97A1B0] max-w-[240px] truncate hidden md:table-cell">
                        {item.company_name || '—'}
                      </td>

                      {/* Exchange */}
                      <td className="px-4 py-3.5 text-center">
                        <span className="text-[11px] font-semibold px-2 py-0.5 bg-[#0C0F14] border border-[#232B36]/60 text-[#97A1B0] rounded">
                          {item.exchange_code}
                        </span>
                      </td>

                      {/* Ceil / Ref / Floor */}
                      <td className="px-4 py-3.5 text-right font-mono text-[11.5px] tracking-tight text-[#97A1B0] tabular-nums">
                        <span className="text-price-ceil">{formatNumber(item.ceil, 2)}</span>
                        <span className="mx-1">/</span>
                        <span className="text-price-ref">{formatNumber(item.ref, 2)}</span>
                        <span className="mx-1">/</span>
                        <span className="text-price-floor">{formatNumber(item.floor, 2)}</span>
                      </td>

                      {/* Price & Change % */}
                      <td className="px-4 py-3.5 text-right">
                        {item.close > 0 ? (
                          <div className="inline-block text-right">
                            <PriceTag
                              price={item.close}
                              change={item.change}
                              changePct={item.changePct}
                              ceilPrice={item.ceil}
                              floorPrice={item.floor}
                              refPrice={item.ref}
                            />
                          </div>
                        ) : (
                          <span className="text-[#6B7585]">—</span>
                        )}
                      </td>

                      {/* Volume */}
                      <td className="px-4 py-3.5 text-right font-mono text-[#E4E8EE] tabular-nums">
                        {item.volume > 0 ? formatVolume(item.volume) : '—'}
                      </td>

                      {/* Value (Billion) */}
                      <td className="px-4 py-3.5 text-right font-mono text-[#E4E8EE] tabular-nums">
                        {item.value > 0 ? formatNumber(item.value, 1) : '—'}
                      </td>

                      {/* Today's Signal */}
                      <td className="px-4 py-3.5 text-center" onClick={(e) => e.stopPropagation()}>
                        {item.signal ? (
                          <Link
                            to="/signals"
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border transition-all ${
                              item.signal.action === 'BUY'
                                ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20 hover:bg-emerald-500/20'
                                : 'bg-red-500/10 text-red-400 border-red-500/20 hover:bg-red-500/20'
                            }`}
                            title={`Chiến lược: ${item.signal.strategies?.name || 'Kỹ thuật'}`}
                          >
                            {item.signal.action === 'BUY' ? 'MUA' : 'BÁN'}
                            <span className="text-[9.5px] font-medium opacity-80">
                              ({item.signal.confidence === 'high' ? 'Cao' : item.signal.confidence === 'medium' ? 'Trung' : 'Thấp'})
                            </span>
                          </Link>
                        ) : (
                          <span className="text-[#6B7585] font-mono text-[12px]">—</span>
                        )}
                      </td>

                      {/* Action tools */}
                      <td className="px-4 py-3.5 text-right" onClick={(e) => e.stopPropagation()}>
                        <button
                          onClick={() => navigate('/alerts', { state: { prefillSymbol: item.symbol } })}
                          className="p-1.5 text-[#97A1B0] hover:text-[#2E6FF2] hover:bg-[#2E6FF2]/10 rounded-md transition-all"
                          title="Đặt cảnh báo nhanh"
                        >
                          <Bell className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
