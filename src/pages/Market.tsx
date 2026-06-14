import { Search } from 'lucide-react'
import React, { useState, useEffect, useMemo, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/context/AuthContext'
import { DataTable } from '@/components/DataTable'
import type { Column } from '@/components/DataTable'
import { PriceTag } from '@/components/PriceTag'
import { Skeleton, EmptyState } from '@/components/FeedbackStates'
import { formatVolume, formatNumber } from '@/lib/formatters'

interface SectorOption {
  id: string
  name_vi: string
}

interface StockData {
  id: string
  symbol: string
  name: string | null
  exchange: string
  sectorId: string | null
  index_membership: string[]
  price: number
  change: number
  changePct: number
  ref: number
  ceil: number
  floor: number
  volume: number
  value: number
  isLive?: boolean
}

interface LiveQuote {
  price: number
  changePct: number
  volume: number
  ts: string
}

// Quote intraday được coi là "tươi" nếu cập nhật trong 10 phút gần đây.
const LIVE_FRESH_MS = 10 * 60 * 1000

// PostgREST mặc định trả tối đa 1000 dòng/lần → phân trang để lấy ĐỦ mọi mã.
async function fetchAllRows<T>(
  buildQuery: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: any }>
): Promise<T[]> {
  const PAGE = 1000
  const all: T[] = []
  let from = 0
  // eslint-disable-next-line no-constant-condition
  while (true) {
    const { data, error } = await buildQuery(from, from + PAGE - 1)
    if (error) throw error
    const batch = data || []
    all.push(...batch)
    if (batch.length < PAGE) break
    from += PAGE
  }
  return all
}

// Helper bỏ dấu tiếng Việt để tìm kiếm
const removeVietnameseTones = (str: string): string => {
  str = str.replace(/à|á|ạ|ả|ã|â|ầ|ấ|ậ|ẩ|ẫ|ă|ằ|ắ|ặ|ẳ|ẵ/g, 'a')
  str = str.replace(/è|é|ẹ|ẻ|ẽ|ê|ề|ế|ệ|ể|ễ/g, 'e')
  str = str.replace(/ì|í|ị|ỉ|ĩ/g, 'i')
  str = str.replace(/ò|ó|ọ|ỏ|õ|ô|ồ|ố|ộ|ổ|ỗ|ơ|ờ|ớ|ợ|ở|ỡ/g, 'o')
  str = str.replace(/ù|ú|ụ|ủ|ũ|ư|ừ|ứ|ự|ử|ữ/g, 'u')
  str = str.replace(/ỳ|ý|ỵ|ỷ|ỹ/g, 'y')
  str = str.replace(/đ/g, 'd')
  str = str.replace(/À|Á|Ạ|Ả|Ã|Â|Ầ|Ấ|Ậ|Ẩ|Ẫ|Ă|Ằ|Ắ|Ặ|Ẳ|Ẵ/g, 'A')
  str = str.replace(/È|É|Ẹ|Ẻ|Ẽ|Ê|Ề|Ế|Ệ|Ể|Ễ/g, 'E')
  str = str.replace(/Ì|Í|Ị|Ỉ|Ĩ/g, 'I')
  str = str.replace(/Ò|Ó|Ọ|Ỏ|Õ|Ô|Ồ|Ố|Ộ|Ổ|Ỗ|Ơ|Ờ|Ớ|Ợ|Ở|Ỡ/g, 'O')
  str = str.replace(/Ù|Ú|Ụ|Ủ|Ũ|Ư|Ừ|Ứ|Ự|Ử|Ữ/g, 'U')
  str = str.replace(/Ỳ|Ý|Ỵ|Ỷ|Ỹ/g, 'Y')
  str = str.replace(/Đ/g, 'D')
  str = str.replace(/\u0300|\u0301|\u0309|\u0303|\u0323/g, '')
  str = str.replace(/\u02C6|\u0306|\u031B/g, '')
  return str
}

export const Market: React.FC = () => {
  const { user } = useAuth()
  const navigate = useNavigate()
  
  const [stocks, setStocks] = useState<StockData[]>([])
  const [sectors, setSectors] = useState<SectorOption[]>([])
  const [watchlistSymbols, setWatchlistSymbols] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(true)
  const [latestDate, setLatestDate] = useState<string>('')
  const [activeFilter, setActiveFilter] = useState<'ALL' | 'HOSE' | 'HNX' | 'UPCOM' | 'VN30'>('ALL')
  const [sectorFilter, setSectorFilter] = useState<string>('ALL')
  const [searchTerm, setSearchTerm] = useState('')
  const [liveMap, setLiveMap] = useState<Map<string, LiveQuote>>(new Map())

  const searchInputRef = useRef<HTMLInputElement>(null)

  // Nạp quote intraday tươi vào liveMap (bỏ qua quote cũ ngoài giờ giao dịch)
  const loadIntraday = async () => {
    const { data } = await supabase
      .from('intraday_quotes')
      .select('symbol, price, change_pct, total_volume, updated_at')
    const now = Date.now()
    const next = new Map<string, LiveQuote>()
    ;(data || []).forEach((q: any) => {
      if (q.price == null) return
      if (now - new Date(q.updated_at).getTime() > LIVE_FRESH_MS) return
      next.set(q.symbol, {
        price: Number(q.price),
        changePct: q.change_pct != null ? Number(q.change_pct) : 0,
        volume: q.total_volume != null ? Number(q.total_volume) : 0,
        ts: q.updated_at,
      })
    })
    setLiveMap(next)
  }

  // 1. Lắng nghe phím tắt Ctrl+K để focus ô tìm kiếm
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

  // 2. Fetch dữ liệu từ Supabase
  const fetchData = async () => {
    setLoading(true)
    try {
      // a. Lấy danh sách sàn và biên độ
      const { data: exchanges } = await supabase.from('exchanges').select('*')
      const exchangeMap = new Map(exchanges?.map(e => [e.code, Number(e.price_limit_pct)]) || [])

      // b. Lấy 2 ngày giao dịch gần nhất (dùng HPG làm mẫu vì HPG luôn có giao dịch)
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

      // c. Tải price_history thuộc 2 ngày này (phân trang lấy đủ mọi mã)
      const priceData = await fetchAllRows<any>((from, to) =>
        supabase
          .from('price_history')
          .select('symbol, date, close, open, high, low, volume, value')
          .in('date', [date1, date2])
          .order('symbol')
          .order('date')
          .range(from, to)
      )

      // d. Tải danh sách symbols + ngành (phân trang lấy đủ mọi mã)
      const symbolsData = await fetchAllRows<any>((from, to) =>
        supabase
          .from('symbols')
          .select('symbol, company_name, exchange_code, sector_id, index_membership')
          .eq('is_active', true)
          .order('symbol')
          .range(from, to)
      )

      const { data: sectorsData } = await supabase
        .from('sectors')
        .select('id, name_vi, parent_id')
        .not('parent_id', 'is', null)
        .order('name_vi')
      setSectors(sectorsData?.map(s => ({ id: s.id, name_vi: s.name_vi })) || [])

      // e. Tải watchlist của user
      let watchlistSet = new Set<string>()
      if (user) {
        const { data: watchlistData } = await supabase
          .from('watchlist')
          .select('symbol')
          .eq('user_id', user.id)
        
        watchlistSet = new Set(watchlistData?.map(w => w.symbol) || [])
        setWatchlistSymbols(watchlistSet)
      }

      // f. Nhóm dữ liệu price_history theo symbol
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

      // g. Xử lý & tính toán Trần/Sàn/Thay đổi
      const processed = symbolsData?.map(s => {
        const prices = priceBySymbol[s.symbol] || {}
        const latestPrice = prices.latest
        const prevPrice = prices.prev

        const close = latestPrice?.close ? Number(latestPrice.close) : 0
        const ref = prevPrice?.close ? Number(prevPrice.close) : (latestPrice?.open ? Number(latestPrice.open) : 0)
        
        const limitPct = exchangeMap.get(s.exchange_code) || 7

        // Tính Trần/Sàn làm tròn 2 chữ số
        const ceil = Math.floor(ref * (1 + limitPct / 100) * 100) / 100
        const floor = Math.ceil(ref * (1 - limitPct / 100) * 100) / 100

        const change = close - ref
        const changePct = ref > 0 ? (change / ref) * 100 : 0

        return {
          id: s.symbol,
          symbol: s.symbol,
          name: s.company_name,
          exchange: s.exchange_code,
          sectorId: s.sector_id,
          index_membership: s.index_membership || [],
          price: close,
          change,
          changePct,
          ref,
          ceil,
          floor,
          volume: latestPrice?.volume ? Number(latestPrice.volume) : 0,
          value: latestPrice?.value ? Number(latestPrice.value) : 0,
        }
      }) || []

      // Chỉ hiển thị các mã có giá giao dịch EOD hôm nay
      const activeProcessed = processed.filter(p => p.price > 0)
      setStocks(activeProcessed)
    } catch (err) {
      console.error('Lỗi tải dữ liệu bảng giá:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchData()
    loadIntraday()
  }, [user])

  // Realtime: cập nhật khi poll_intraday ghi quote mới + poll dự phòng mỗi 15s
  useEffect(() => {
    const channel = supabase
      .channel('market_intraday')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'intraday_quotes' }, (payload: any) => {
        const q = payload.new
        if (!q || q.price == null) return
        setLiveMap(prev => {
          const next = new Map(prev)
          next.set(q.symbol, {
            price: Number(q.price),
            changePct: q.change_pct != null ? Number(q.change_pct) : 0,
            volume: q.total_volume != null ? Number(q.total_volume) : 0,
            ts: q.updated_at || new Date().toISOString(),
          })
          return next
        })
      })
      .subscribe()

    const poll = setInterval(loadIntraday, 15000)
    return () => {
      supabase.removeChannel(channel)
      clearInterval(poll)
    }
  }, [])

  // Realtime EOD: khi có dữ liệu giá mới được nạp (insert/update price_history),
  // tự nạp lại bảng giá. Debounce vì ingest hàng loạt bắn nhiều sự kiện liên tiếp.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null
    const scheduleRefetch = () => {
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => { fetchData() }, 4000)
    }
    const channel = supabase
      .channel('market_price_history')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'price_history' }, scheduleRefetch)
      .subscribe()
    return () => {
      if (timer) clearTimeout(timer)
      supabase.removeChannel(channel)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user])

  // 3. Toggle Watchlist
  const handleToggleWatchlist = async (e: React.MouseEvent, symbol: string) => {
    e.stopPropagation() // Ngăn chặn sự kiện click lan ra row click
    if (!user) return

    const isWatched = watchlistSymbols.has(symbol)
    try {
      if (isWatched) {
        const { error } = await supabase
          .from('watchlist')
          .delete()
          .eq('user_id', user.id)
          .eq('symbol', symbol)

        if (error) throw error
        setWatchlistSymbols(prev => {
          const next = new Set(prev)
          next.delete(symbol)
          return next
        })
      } else {
        const { error } = await supabase
          .from('watchlist')
          .insert({
            user_id: user.id,
            symbol: symbol
          })

        if (error) throw error
        setWatchlistSymbols(prev => {
          const next = new Set(prev)
          next.add(symbol)
          return next
        })
      }
    } catch (err) {
      console.error('Lỗi toggle watchlist:', err)
    }
  }

  // Hợp nhất giá intraday (nếu tươi) lên dữ liệu EOD
  const displayStocks = useMemo(() => {
    if (liveMap.size === 0) return stocks
    return stocks.map(s => {
      const live = liveMap.get(s.symbol)
      if (!live) return s
      return {
        ...s,
        price: live.price,
        change: live.price - s.ref,
        changePct: live.changePct,
        volume: live.volume || s.volume,
        isLive: true,
      }
    })
  }, [stocks, liveMap])

  const liveCount = useMemo(
    () => displayStocks.reduce((n, s) => n + (s.isLive ? 1 : 0), 0),
    [displayStocks]
  )

  // 4. Lọc danh sách ở Client
  const filteredStocks = useMemo(() => {
    let result = displayStocks

    // Lọc theo sàn giao dịch / VN30
    if (activeFilter === 'HOSE') {
      result = result.filter(s => s.exchange === 'HOSE')
    } else if (activeFilter === 'HNX') {
      result = result.filter(s => s.exchange === 'HNX')
    } else if (activeFilter === 'UPCOM') {
      result = result.filter(s => s.exchange === 'UPCOM')
    } else if (activeFilter === 'VN30') {
      result = result.filter(s => s.index_membership.includes('VN30'))
    }

    // Lọc theo ngành (ICB level 2)
    if (sectorFilter !== 'ALL') {
      result = result.filter(s => s.sectorId === sectorFilter)
    }

    // Lọc theo từ khóa tìm kiếm (không dấu)
    if (searchTerm.trim()) {
      const normalizedSearch = removeVietnameseTones(searchTerm.trim().toLowerCase())
      result = result.filter(s => {
        const normalizedSymbol = s.symbol.toLowerCase()
        const normalizedName = s.name ? removeVietnameseTones(s.name.toLowerCase()) : ''
        return normalizedSymbol.includes(normalizedSearch) || normalizedName.includes(normalizedSearch)
      })
    }

    return result
  }, [displayStocks, activeFilter, sectorFilter, searchTerm])

  // Cấu hình các cột của DataTable
  const columns = useMemo((): Column<StockData>[] => [
    {
      key: 'symbol',
      header: 'Mã',
      sortable: true,
      render: (row) => {
        const isWatched = watchlistSymbols.has(row.symbol)
        return (
          <div className="flex items-center gap-2 font-bold text-[#F7F9FB] group-hover:text-[#2E6FF2] transition-colors">
            <button
              onClick={(e) => handleToggleWatchlist(e, row.symbol)}
              className="p-0.5 text-[#8c90a0] hover:text-yellow-500 transition-colors focus:outline-none"
            >
              <span 
                className="material-symbols-outlined text-[18px] select-none" 
                style={{ fontVariationSettings: isWatched ? "'FILL' 1" : undefined, color: isWatched ? '#EAB308' : undefined }}
              >
                star
              </span>
            </button>
            <span>{row.symbol}</span>
            <span className="text-[10px] text-[#6B7585] px-1 bg-[#1C232C] border border-[#232B36] rounded font-medium">
              {row.exchange}
            </span>
          </div>
        )
      }
    },
    {
      key: 'ref',
      header: 'TC',
      align: 'right',
      sortable: true,
      render: (row) => <span className="text-price-ref font-medium">{formatNumber(row.ref, 2)}</span>
    },
    {
      key: 'ceil',
      header: 'Trần',
      align: 'right',
      sortable: true,
      render: (row) => <span className="text-price-ceil font-medium">{formatNumber(row.ceil, 2)}</span>
    },
    {
      key: 'floor',
      header: 'Sàn',
      align: 'right',
      sortable: true,
      render: (row) => <span className="text-price-floor font-medium">{formatNumber(row.floor, 2)}</span>
    },
    {
      key: 'price',
      header: 'Giá',
      align: 'right',
      sortable: true,
      render: (row) => (
        <div className="flex items-center justify-end gap-1.5">
          {row.isLive && (
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" title="Giá trong phiên (realtime)" />
          )}
          <PriceTag
            price={row.price}
            change={row.change}
            changePct={row.changePct}
            ceilPrice={row.ceil}
            floorPrice={row.floor}
            refPrice={row.ref}
          />
        </div>
      ),
      sortValue: (row) => row.price
    },
    {
      key: 'volume',
      header: 'Khối lượng',
      align: 'right',
      sortable: true,
      render: (row) => formatVolume(row.volume),
      sortValue: (row) => row.volume
    },
    {
      key: 'value',
      header: 'GTGD (Tỷ)',
      align: 'right',
      sortable: true,
      render: (row) => formatNumber(row.value, 1),
      sortValue: (row) => row.value
    }
  ], [watchlistSymbols])

  const handleRowClick = (row: StockData) => {
    navigate(`/stocks/${row.symbol}`)
  }

  return (
    <div className="space-y-6">
      {/* Top Banner & Title */}
      <div className="flex flex-col gap-3">
        <div className="inline-flex items-center bg-[#151A21] px-3 py-1 rounded-full border border-[#232B36] w-fit">
          <span className={`w-2 h-2 rounded-full mr-2 ${liveCount > 0 ? 'bg-emerald-500 animate-pulse' : 'bg-[#6B7585]'}`}></span>
          <span className="text-[11px] font-semibold tracking-wider text-[#97A1B0] uppercase">
            {liveCount > 0
              ? `LIVE • ${liveCount} mã đang cập nhật trong phiên`
              : `Dữ liệu EOD • Cập nhật lúc 15h15 ngày ${latestDate ? new Date(latestDate).toLocaleDateString('vi-VN') : '—'}`}
          </span>
        </div>

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-[24px] font-bold text-[#F7F9FB] tracking-tight">Bảng giá</h1>
            <p className="text-[13px] text-[#97A1B0]">
              Xem biến động giá, khối lượng và giá trị giao dịch các mã niêm yết.
              {!loading && <span className="text-[#E4E8EE] font-medium"> · {filteredStocks.length} mã</span>}
            </p>
          </div>

          {/* Sàn + Ngành Filters */}
          <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
            <div className="flex gap-1 bg-[#151A21] p-1 rounded-lg border border-[#232B36] w-fit select-none">
              {(['ALL', 'HOSE', 'HNX', 'UPCOM', 'VN30'] as const).map((filter) => (
                <button
                  key={filter}
                  onClick={() => setActiveFilter(filter)}
                  className={`px-3 py-1.5 rounded-md text-[11px] font-semibold transition-all ${
                    activeFilter === filter
                      ? 'bg-[#2E6FF2] text-white'
                      : 'text-[#97A1B0] hover:text-[#E4E8EE]'
                  }`}
                >
                  {filter === 'ALL' ? 'TẤT CẢ' : filter}
                </button>
              ))}
            </div>
            <select
              value={sectorFilter}
              onChange={(e) => setSectorFilter(e.target.value)}
              className="h-9 bg-[#151A21] border border-[#232B36] rounded-lg px-3 text-[12px] font-medium text-[#E4E8EE] outline-none focus:border-[#2E6FF2] focus:ring-2 focus:ring-[#2E6FF2]/20 transition-all cursor-pointer w-fit"
            >
              <option value="ALL">Tất cả ngành</option>
              {sectors.map((s) => (
                <option key={s.id} value={s.id}>{s.name_vi}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Search Bar */}
      <div className="relative w-full md:max-w-md">
        <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-[#8c90a0] text-[18px]">
          search
        </span>
        <input
          ref={searchInputRef}
          type="text"
          placeholder="Tìm theo mã hoặc tên công ty... (Ctrl+K)"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="w-full h-10 bg-[#151A21] border border-[#232B36] rounded-lg pl-10 pr-16 text-[13px] text-[#E4E8EE] placeholder:text-[#97A1B0]/50 outline-none focus:border-[#2E6FF2] focus:ring-2 focus:ring-[#2E6FF2]/20 transition-all"
        />
        <kbd className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] bg-[#0C0F14] text-[#8c90a0] border border-[#232B36] rounded px-1.5 py-0.5 pointer-events-none">
          Ctrl+K
        </kbd>
      </div>

      {/* Main Table */}
      {loading ? (
        <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-6 space-y-4">
          <Skeleton className="h-6 w-1/4" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      ) : filteredStocks.length === 0 ? (
        <EmptyState
          icon={Search}
          title="Không tìm thấy mã cổ phiếu"
          description="Thử tìm kiếm bằng ký tự khác hoặc thay đổi bộ lọc sàn giao dịch hiện tại."
        />
      ) : (
        <div className="animate-in">
          <DataTable
            columns={columns}
            data={filteredStocks}
            pageSize={30}
            onRowClick={handleRowClick}
            dense={true}
          />
        </div>
      )}
    </div>
  )
}
