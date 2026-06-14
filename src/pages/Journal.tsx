import React, { useState, useEffect, useMemo } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/context/AuthContext'
import { Skeleton, EmptyState } from '@/components/FeedbackStates'
import { JournalNotebook } from '@/components/JournalNotebook'
import { formatNumber } from '@/lib/formatters'
import {
  BookOpen,
  Plus,
  Search,
  ExternalLink,
  FileText,
  X,
  Sparkles,
  ShoppingBag,
  NotebookPen,
  TableProperties
} from 'lucide-react'

interface TradeItem {
  id: string
  user_id: string
  symbol: string
  source_signal_id: string | null
  source_strategy_id: string | null
  entry_type: 'signal_based' | 'manual'
  entry_date: string
  entry_price: number
  quantity: number
  entry_fee: number
  planned_stop_loss: number
  planned_target: number
  entry_rationale: string
  conviction: number
  exit_date: string | null
  exit_price: number | null
  exit_fee: number | null
  sell_tax: number | null
  exit_reason: string | null
  status: 'open' | 'closed'
  created_at: string
  trade_reports: {
    discipline_score: number
    net_pnl: number
    net_pnl_pct: number
  } | null
}

export const Journal: React.FC = () => {
  const { user } = useAuth()

  const [loading, setLoading] = useState(true)
  const [trades, setTrades] = useState<TradeItem[]>([])
  const [closePrices, setClosePrices] = useState<{ [symbol: string]: number }>({})
  const [view, setView] = useState<'trades' | 'notebook'>('trades')

  // User Profile
  const [profile, setProfile] = useState<{
    default_capital: number
    broker_fee_pct: number
  } | null>(null)

  // Filters
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'closed'>('all')
  const [searchQuery, setSearchQuery] = useState('')

  // Sell Modal overlay states
  const [selectedTrade, setSelectedTrade] = useState<TradeItem | null>(null)
  const [exitDate, setExitDate] = useState(new Date().toISOString().split('T')[0])
  const [exitPrice, setExitPrice] = useState<number>(0)
  const [exitFee, setExitFee] = useState<number>(0)
  const [exitReason, setExitReason] = useState<string>('manual_discretion')
  const [savingExit, setSavingExit] = useState(false)

  // Fetch initial profile & trade data
  const fetchData = async () => {
    if (!user) return
    setLoading(true)
    try {
      // a. Tải profile user
      const { data: prof } = await supabase
        .from('profiles')
        .select('default_capital, broker_fee_pct')
        .eq('id', user.id)
        .single()
      setProfile(prof)

      // b. Tải nhật ký lệnh kèm theo báo cáo (nếu có)
      const { data: journalData, error: journalErr } = await supabase
        .from('trade_journal')
        .select('*, trade_reports(discipline_score, net_pnl, net_pnl_pct)')
        .order('entry_date', { ascending: false })

      if (journalErr) throw journalErr
      const items = (journalData as TradeItem[]) || []
      setTrades(items)

      // c. Tìm giá đóng cửa mới nhất cho các vị thế đang mở (open)
      const openTrades = items.filter(t => t.status === 'open')
      if (openTrades.length > 0) {
        // Lấy ngày EOD mới nhất làm chuẩn
        const { data: datesData } = await supabase
          .from('price_history')
          .select('date')
          .eq('symbol', 'HPG')
          .order('date', { ascending: false })
          .limit(1)

        if (datesData && datesData.length > 0) {
          const lDate = datesData[0].date

          const openSymbols = openTrades.map(t => t.symbol)
          const { data: priceData } = await supabase
            .from('price_history')
            .select('symbol, close')
            .in('symbol', openSymbols)
            .eq('date', lDate)

          const priceMap: { [symbol: string]: number } = {}
          priceData?.forEach(p => {
            priceMap[p.symbol] = Number(p.close)
          })
          setClosePrices(priceMap)
        }
      }
    } catch (err) {
      console.error('Lỗi tải nhật ký sổ lệnh:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchData()
  }, [user])

  // Open the sale overlay
  const handleOpenExitModal = (trade: TradeItem) => {
    setSelectedTrade(trade)
    setExitDate(new Date().toISOString().split('T')[0])
    // Pre-fill exit price with latest close price if available
    const prefPrice = closePrices[trade.symbol] ? (closePrices[trade.symbol] / 1000) : (trade.entry_price / 1000)
    setExitPrice(Number(prefPrice.toFixed(2)))
    setExitReason('manual_discretion')
    
    // Auto calculate exit fee placeholder
    if (profile) {
      const positionVal = trade.quantity * prefPrice * 1000
      const calculatedFee = positionVal * (profile.broker_fee_pct / 100)
      setExitFee(Math.round(calculatedFee))
    } else {
      setExitFee(0)
    }
  }

  // Calculate exit fee on input price change
  useEffect(() => {
    if (selectedTrade && profile && exitPrice > 0) {
      const positionVal = selectedTrade.quantity * exitPrice * 1000
      const calculatedFee = positionVal * (profile.broker_fee_pct / 100)
      setExitFee(Math.round(calculatedFee))
    }
  }, [exitPrice, selectedTrade, profile])

  // Submit Exit Trade (Sell)
  const handleSubmitExit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user || !selectedTrade) return

    if (exitPrice <= 0) {
      alert('Giá bán phải lớn hơn 0.')
      return
    }

    setSavingExit(true)
    try {
      const quantity = selectedTrade.quantity
      const exitPriceVnd = exitPrice * 1000
      // Thuế bán mặc định tại VN là 0.1% giá trị bán
      const sellTax = Math.round(quantity * exitPriceVnd * 0.001)

      const updateData = {
        exit_date: exitDate,
        exit_price: exitPriceVnd,
        exit_fee: exitFee,
        sell_tax: sellTax,
        exit_reason: exitReason,
        status: 'closed'
      }

      const { error } = await supabase
        .from('trade_journal')
        .update(updateData)
        .eq('id', selectedTrade.id)

      if (error) throw error

      alert('Đã ghi nhận bán thành công! Hệ thống đang tự động lập báo cáo P&L phân tích.')
      setSelectedTrade(null)
      fetchData() // Refresh data to load reports
    } catch (err) {
      console.error('Lỗi khi đóng lệnh:', err)
      alert('Có lỗi xảy ra khi cập nhật thoát lệnh.')
    } finally {
      setSavingExit(false)
    }
  }

  // Filter lists
  const filteredTrades = useMemo(() => {
    let result = trades
    if (statusFilter !== 'all') {
      result = result.filter(t => t.status === statusFilter)
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toUpperCase().trim()
      result = result.filter(t => t.symbol.includes(q))
    }
    return result
  }, [trades, statusFilter, searchQuery])

  // KPI Calculations
  const stats = useMemo(() => {
    let openCount = 0
    let closedCount = 0
    let wins = 0
    let realizedPnl = 0
    let openUnrealizedPnl = 0

    trades.forEach(t => {
      if (t.status === 'open') {
        openCount++
        const currentClose = closePrices[t.symbol] || 0
        if (currentClose > 0) {
          openUnrealizedPnl += (currentClose - t.entry_price) * t.quantity
        }
      } else {
        closedCount++
        if (t.trade_reports) {
          realizedPnl += Number(t.trade_reports.net_pnl)
          if (t.trade_reports.net_pnl > 0) wins++
        }
      }
    })

    const winRate = closedCount > 0 ? Math.round((wins / closedCount) * 100) : 0

    return {
      openCount,
      closedCount,
      realizedPnl,
      openUnrealizedPnl,
      winRate
    }
  }, [trades, closePrices])

  return (
    <div className="space-y-6">
      {/* 1. Top bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-[#2E6FF2]">
            <BookOpen className="w-5 h-5 fill-[#2E6FF2]/10" />
            <span className="text-[11px] font-bold tracking-wider uppercase font-sans">Sổ ghi nhật ký</span>
          </div>
          <h1 className="text-[24px] font-bold text-[#F7F9FB] tracking-tight">Nhật ký & Sổ lệnh</h1>
          <p className="text-[13px] text-[#97A1B0]">Quản lý danh sách các lệnh mua/bán thực tế, đo lường kỷ luật và hiệu suất giao dịch.</p>
        </div>

        <Link
          to="/journal/new"
          className="h-9 px-3 bg-[#2E6FF2] hover:opacity-90 active:scale-[0.98] text-white font-semibold rounded-lg text-[13px] transition-all flex items-center gap-1.5 shadow-md shadow-[#2E6FF2]/10 w-fit"
        >
          <Plus className="w-4.5 h-4.5" />
          Ghi nhận lệnh mua mới
        </Link>
      </div>

      {/* Tabs: Sổ lệnh / Sổ tay */}
      <div className="flex gap-1 bg-[#0C0F14] border border-[#232B36] p-1 rounded-lg w-fit">
        <button onClick={() => setView('trades')}
          className={`px-4 py-1.5 rounded text-[12px] font-semibold transition-all flex items-center gap-1.5 ${
            view === 'trades' ? 'bg-[#2E6FF2] text-white' : 'text-[#97A1B0] hover:text-[#E4E8EE]'}`}>
          <TableProperties className="w-3.5 h-3.5" /> Sổ lệnh
        </button>
        <button onClick={() => setView('notebook')}
          className={`px-4 py-1.5 rounded text-[12px] font-semibold transition-all flex items-center gap-1.5 ${
            view === 'notebook' ? 'bg-[#2E6FF2] text-white' : 'text-[#97A1B0] hover:text-[#E4E8EE]'}`}>
          <NotebookPen className="w-3.5 h-3.5" /> Sổ tay
        </button>
      </div>

      {view === 'notebook' ? <JournalNotebook /> : (
      <>
      {/* 2. KPI Summary cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        {/* Vốn khả dụng / mặc định */}
        <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-4 flex flex-col justify-between">
          <span className="text-[11px] font-bold text-[#6B7585] uppercase tracking-wider">Vốn tài khoản</span>
          <span className="text-[20px] font-bold text-[#F7F9FB] mt-2 font-mono">
            {profile ? formatNumber(profile.default_capital) : '—'} <span className="text-[11px] font-normal text-[#97A1B0]">₫</span>
          </span>
        </div>

        {/* Lệnh đang mở */}
        <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-4 flex flex-col justify-between">
          <span className="text-[11px] font-bold text-[#6B7585] uppercase tracking-wider">Đang mở (Open)</span>
          <span className="text-[20px] font-bold text-[#F7F9FB] mt-2 font-mono">
            {stats.openCount} <span className="text-[11px] font-normal text-[#97A1B0]">vị thế</span>
          </span>
        </div>

        {/* Lợi nhuận đã chốt */}
        <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-4 flex flex-col justify-between">
          <span className="text-[11px] font-bold text-[#6B7585] uppercase tracking-wider">Lợi nhuận đã chốt</span>
          <span className={`text-[20px] font-bold mt-2 font-mono ${
            stats.realizedPnl > 0 ? 'text-price-up' : stats.realizedPnl < 0 ? 'text-price-down' : 'text-price-ref'
          }`}>
            {stats.realizedPnl > 0 ? '+' : ''}
            {formatNumber(stats.realizedPnl)} <span className="text-[11px] font-normal text-[#97A1B0]">₫</span>
          </span>
        </div>

        {/* Lãi lỗ tạm tính (unrealized) */}
        <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-4 flex flex-col justify-between">
          <span className="text-[11px] font-bold text-[#6B7585] uppercase tracking-wider">Lãi/Lỗ tạm tính</span>
          <span className={`text-[20px] font-bold mt-2 font-mono ${
            stats.openUnrealizedPnl > 0 ? 'text-price-up' : stats.openUnrealizedPnl < 0 ? 'text-price-down' : 'text-price-ref'
          }`}>
            {stats.openUnrealizedPnl > 0 ? '+' : ''}
            {formatNumber(stats.openUnrealizedPnl)} <span className="text-[11px] font-normal text-[#97A1B0]">₫</span>
          </span>
        </div>

        {/* Tỷ lệ thắng (Win Rate) */}
        <div className="bg-[#151A21] border border-[#2E6FF2]/20 rounded-xl p-4 flex flex-col justify-between">
          <span className="text-[11px] font-bold text-[#6B7585] uppercase tracking-wider">Tỷ lệ thắng (Win Rate)</span>
          <span className="text-[20px] font-bold text-[#2E6FF2] mt-2 font-mono">
            {stats.winRate}%
            <span className="text-[10px] font-normal text-[#97A1B0] ml-1">({stats.closedCount} lệnh đóng)</span>
          </span>
        </div>
      </div>

      {/* 3. Toolbar Filters */}
      <div className="flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-4 bg-[#151A21] border border-[#232B36] px-4 py-3 rounded-xl">
        <div className="relative flex-grow max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-[#8c90a0] w-4.5 h-4.5" />
          <input
            type="text"
            placeholder="Tìm theo mã cổ phiếu..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full h-10 bg-[#0C0F14] border border-[#232B36] rounded-lg pl-9 pr-4 text-[13px] text-[#E4E8EE] outline-none focus:border-[#2E6FF2]"
          />
        </div>

        <div className="flex gap-1 bg-[#0C0F14] border border-[#232B36] p-1 rounded-lg w-fit">
          {(['all', 'open', 'closed'] as const).map((status) => (
            <button
              key={status}
              onClick={() => setStatusFilter(status)}
              className={`px-3.5 py-1.5 rounded text-[12px] font-semibold transition-all ${
                statusFilter === status ? 'bg-[#2E6FF2] text-white' : 'text-[#97A1B0] hover:text-[#E4E8EE]'
              }`}
            >
              {status === 'all' ? 'Tất cả' : status === 'open' ? 'Đang mở' : 'Đã đóng'}
            </button>
          ))}
        </div>
      </div>

      {/* 4. Trades Data Table */}
      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : filteredTrades.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="Không tìm thấy nhật ký"
          description="Chưa có lệnh giao dịch nào được ghi nhận khớp với bộ lọc."
          action={
            <Link
              to="/journal/new"
              className="px-4 py-2 bg-[#2E6FF2] hover:opacity-90 rounded-lg text-[13px] font-semibold text-white inline-flex items-center gap-1"
            >
              Ghi lệnh mua đầu tiên
            </Link>
          }
        />
      ) : (
        <div className="bg-[#151A21] border border-[#232B36] rounded-xl overflow-hidden shadow-xs">
          <div className="overflow-x-auto font-sans">
            <table className="w-full border-collapse text-left text-[13px]">
              <thead className="bg-[#0C0F14] border-b border-[#232B36] text-[11px] font-semibold uppercase tracking-wider text-[#6B7585]">
                <tr>
                  <th className="px-4 py-3">Mã CK</th>
                  <th className="px-4 py-3 text-center">Trạng thái</th>
                  <th className="px-4 py-3 text-center">Phân loại</th>
                  <th className="px-4 py-3 text-right">Ngày / Giá vào</th>
                  <th className="px-4 py-3 text-right">Số lượng</th>
                  <th className="px-4 py-3 text-right">Kế hoạch Target/SL</th>
                  <th className="px-4 py-3 text-right">Ngày / Giá thoát</th>
                  <th className="px-4 py-3 text-right">Kết quả P&L</th>
                  <th className="px-4 py-3 text-center">Độ kỷ luật</th>
                  <th className="px-4 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#232B36]">
                {filteredTrades.map((trade) => {
                  const currentClose = closePrices[trade.symbol] || 0
                  
                  // PNL calculation variables
                  let pnlPct = 0
                  let pnlAmt = 0
                  let displayUnrealized = false

                  if (trade.status === 'open') {
                    if (currentClose > 0) {
                      pnlAmt = (currentClose - trade.entry_price) * trade.quantity
                      pnlPct = ((currentClose - trade.entry_price) / trade.entry_price) * 100
                      displayUnrealized = true
                    }
                  } else if (trade.trade_reports) {
                    pnlPct = Number(trade.trade_reports.net_pnl_pct)
                    pnlAmt = Number(trade.trade_reports.net_pnl)
                  }

                  const pnlColorClass = pnlAmt > 0 ? 'text-price-up' : pnlAmt < 0 ? 'text-price-down' : 'text-price-ref'

                  return (
                    <tr key={trade.id} className="hover:bg-[#1C232C]/30 transition-colors group">
                      {/* Symbol */}
                      <td className="px-4 py-3.5 font-bold">
                        <Link to={`/stocks/${trade.symbol}`} className="flex items-center gap-1 text-[#E4E8EE] hover:text-[#2E6FF2]">
                          <span className="font-mono">{trade.symbol}</span>
                          <ExternalLink className="w-3 h-3 text-[#6B7585] opacity-0 group-hover:opacity-100 transition-opacity" />
                        </Link>
                      </td>

                      {/* Status */}
                      <td className="px-4 py-3.5 text-center">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                          trade.status === 'open'
                            ? 'bg-blue-500/10 text-blue-400 border-blue-500/20'
                            : 'bg-[#1C232C] text-[#6B7585] border-[#232B36]'
                        }`}>
                          {trade.status === 'open' ? 'MỞ' : 'ĐÃ BÁN'}
                        </span>
                      </td>

                      {/* Entry Type */}
                      <td className="px-4 py-3.5 text-center">
                        <span className="text-[11px] font-semibold text-[#97A1B0]">
                          {trade.entry_type === 'signal_based' ? (
                            <span className="text-purple-400 flex items-center justify-center gap-0.5">
                              <Sparkles className="w-3 h-3" /> Signal
                            </span>
                          ) : 'Manual'}
                        </span>
                      </td>

                      {/* Entry details */}
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums">
                        <span className="text-[#E4E8EE] block">{formatNumber(trade.entry_price / 1000, 2)}</span>
                        <span className="text-[10px] text-[#6B7585] block">{new Date(trade.entry_date).toLocaleDateString('vi-VN')}</span>
                      </td>

                      {/* Quantity */}
                      <td className="px-4 py-3.5 text-right font-mono text-[#E4E8EE] tabular-nums">
                        {formatNumber(trade.quantity)}
                      </td>

                      {/* Target / Stop loss planned */}
                      <td className="px-4 py-3.5 text-right font-mono text-[11px] text-[#97A1B0] tabular-nums">
                        <div className="text-price-up">{formatNumber(trade.planned_target / 1000, 2)}</div>
                        <div className="text-price-down">{formatNumber(trade.planned_stop_loss / 1000, 2)}</div>
                      </td>

                      {/* Exit details */}
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums">
                        {trade.status === 'closed' && trade.exit_price ? (
                          <>
                            <span className="text-[#E4E8EE] block">{formatNumber(trade.exit_price / 1000, 2)}</span>
                            <span className="text-[10px] text-[#6B7585] block">
                              {trade.exit_date ? new Date(trade.exit_date).toLocaleDateString('vi-VN') : '—'}
                            </span>
                          </>
                        ) : (
                          <span className="text-[#6B7585]">—</span>
                        )}
                      </td>

                      {/* Net/Unrealized P&L */}
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums">
                        {trade.status === 'open' && currentClose === 0 ? (
                          <span className="text-[#6B7585]">—</span>
                        ) : (
                          <>
                            <span className={`font-bold block ${pnlColorClass}`}>
                              {pnlAmt > 0 ? '+' : ''}
                              {formatNumber(pnlPct, 2)}%
                            </span>
                            <span className={`text-[10.5px] block ${pnlColorClass}`}>
                              {pnlAmt > 0 ? '+' : ''}
                              {formatNumber(pnlAmt)} ₫
                            </span>
                            {displayUnrealized && (
                              <span className="text-[9.5px] text-[#6B7585] block font-sans">Tạm tính</span>
                            )}
                          </>
                        )}
                      </td>

                      {/* Discipline Score */}
                      <td className="px-4 py-3.5 text-center font-mono font-bold">
                        {trade.status === 'closed' && trade.trade_reports ? (
                          <span className={`${
                            trade.trade_reports.discipline_score >= 80
                              ? 'text-emerald-400'
                              : trade.trade_reports.discipline_score >= 50
                              ? 'text-amber-400'
                              : 'text-red-400'
                          }`}>
                            {trade.trade_reports.discipline_score}
                          </span>
                        ) : (
                          <span className="text-[#6B7585]">—</span>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="px-4 py-3.5 text-right">
                        {trade.status === 'open' ? (
                          <button
                            onClick={() => handleOpenExitModal(trade)}
                            className="h-8 px-3 bg-orange-600/10 hover:bg-orange-600/20 border border-orange-500/20 text-orange-400 text-[12px] font-bold rounded-lg transition-all flex items-center gap-1"
                          >
                            <ShoppingBag className="w-3.5 h-3.5" />
                            Bán
                          </button>
                        ) : (
                          <Link
                            to={`/journal/${trade.id}`}
                            className="h-8 px-3 bg-[#1C232C] hover:bg-[#2E6FF2]/10 border border-[#232B36] hover:border-[#2E6FF2]/20 text-[#E4E8EE] hover:text-[#2E6FF2] text-[12px] font-bold rounded-lg transition-all inline-flex items-center gap-1"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            Báo cáo
                          </Link>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      </>
      )}

      {/* 5. Sell Modal Overlay */}
      {selectedTrade && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-[#151A21] border border-[#232B36] rounded-xl w-full max-w-md overflow-hidden shadow-2xl animate-in">
            {/* Modal Header */}
            <div className="flex justify-between items-center bg-[#0C0F14] px-5 py-4 border-b border-[#232B36]">
              <div className="flex items-center gap-2">
                <ShoppingBag className="w-4.5 h-4.5 text-orange-400" />
                <h3 className="text-[14px] font-bold text-[#F7F9FB]">
                  Ghi nhận bán cổ phiếu {selectedTrade.symbol}
                </h3>
              </div>
              <button
                onClick={() => setSelectedTrade(null)}
                className="text-[#97A1B0] hover:text-[#E4E8EE]"
              >
                <X className="w-4.5 h-4.5" />
              </button>
            </div>

            {/* Modal Form */}
            <form onSubmit={handleSubmitExit} className="p-5 space-y-4 text-[13px]">
              <div className="bg-[#0C0F14] border border-[#232B36]/60 p-3 rounded-lg flex justify-between font-mono">
                <span className="text-[#97A1B0]">Mua vào:</span>
                <span className="text-[#E4E8EE]">
                  {formatNumber(selectedTrade.quantity)} CP @ {formatNumber(selectedTrade.entry_price / 1000, 2)} nghìn
                </span>
              </div>

              {/* Exit Date */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-[#97A1B0]">
                  Ngày bán (Thoát vị thế)
                </label>
                <input
                  type="date"
                  required
                  value={exitDate}
                  onChange={(e) => setExitDate(e.target.value)}
                  className="w-full h-9 bg-[#0C0F14] border border-[#232B36] rounded-lg px-3 text-[13px] text-[#E4E8EE] outline-none focus:border-[#2E6FF2]"
                />
              </div>

              {/* Exit Price */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-[#97A1B0]">
                  Giá bán thực tế (nghìn đồng)
                </label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={exitPrice || ''}
                  onChange={(e) => setExitPrice(Number(e.target.value))}
                  placeholder="Ví dụ: 30.15"
                  className="w-full h-9 bg-[#0C0F14] border border-[#232B36] rounded-lg px-3 text-[13px] text-[#E4E8EE] outline-none focus:border-[#2E6FF2] font-mono text-price-up"
                />
              </div>

              {/* Exit Fee */}
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-[10px] font-semibold uppercase tracking-wider text-[#6B7585]">
                    Phí bán (VND)
                  </label>
                  <input
                    type="number"
                    required
                    value={exitFee || ''}
                    onChange={(e) => setExitFee(Number(e.target.value))}
                    className="w-full h-9 bg-[#0C0F14] border border-[#232B36] rounded-lg px-3 text-[13px] text-[#E4E8EE] outline-none focus:border-[#2E6FF2] font-mono"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] font-semibold uppercase tracking-wider text-[#6B7585]">
                    Thuế 0.1% tự tính (VND)
                  </label>
                  <div className="w-full h-9 bg-[#0C0F14]/50 border border-[#232B36] rounded-lg px-3 text-[13px] text-[#97A1B0] flex items-center font-mono cursor-default">
                    {formatNumber(Math.round(selectedTrade.quantity * exitPrice * 1000 * 0.001))} ₫
                  </div>
                </div>
              </div>

              {/* Exit Reason */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-[#97A1B0]">
                  Lý do thoát lệnh
                </label>
                <select
                  value={exitReason}
                  onChange={(e) => setExitReason(e.target.value)}
                  className="w-full h-9 bg-[#0C0F14] border border-[#232B36] text-[13px] text-[#E4E8EE] rounded-lg px-2 outline-none cursor-pointer"
                >
                  <option value="hit_target">Bán chạm mục tiêu chốt lời (Hit Target)</option>
                  <option value="hit_stop">Cắt lỗ chạm SL kế hoạch (Hit Stop)</option>
                  <option value="manual_discretion">Tự động bán chủ động (Manual)</option>
                  <option value="signal_exit">Thoát theo tín hiệu hệ thống (Signal Exit)</option>
                  <option value="panic">Bán tháo do hoảng loạn (Panic)</option>
                  <option value="other">Lý do khác (Other)</option>
                </select>
              </div>

              {/* Modal Actions */}
              <div className="flex gap-3 justify-end pt-3 border-t border-[#232B36]/50">
                <button
                  type="button"
                  onClick={() => setSelectedTrade(null)}
                  className="h-9 px-4 border border-[#232B36] hover:bg-[#1C232C] text-[#E4E8EE] rounded-lg font-medium transition-colors"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingExit}
                  className="h-9 px-5 bg-orange-600 hover:opacity-90 active:scale-[0.98] disabled:opacity-50 disabled:scale-100 text-white font-semibold rounded-lg transition-all shadow-md shadow-orange-600/10"
                >
                  {savingExit ? 'Đang cập nhật...' : 'Xác nhận bán'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
