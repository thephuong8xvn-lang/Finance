import React, { useState, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/context/AuthContext'
import { Skeleton } from '@/components/FeedbackStates'
import { RegimeBanner } from '@/components/RegimeBanner'
import { formatNumber } from '@/lib/formatters'
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend
} from 'recharts'
import {
  ShoppingBag,
  Bell,
  Star,
  Sparkles,
  AlertTriangle,
  ArrowRight,
  Activity
} from 'lucide-react'

// Mistake mapping for Vietnamese localization
const mistakeCatalog: { [code: string]: { label: string; desc: string } } = {
  no_stop_loss: { label: 'Không tuân thủ cắt lỗ', desc: 'Giá chạm mức cắt lỗ nhưng không thực hiện bán ra.' },
  cut_loss_late: { label: 'Cắt lỗ trễ', desc: 'Thực hiện bán cắt lỗ muộn hơn nhiều so với giá cắt lỗ kế hoạch.' },
  sold_too_early: { label: 'Bán non', desc: 'Bán ra quá sớm khi giá chưa tiệm cận mục tiêu chốt lời.' },
  held_too_long: { label: 'Giữ lệnh quá lâu', desc: 'Giá đã tăng vượt mục tiêu rồi quay đầu giảm sâu mới bán.' },
  oversized_position: { label: 'Vị thế quá lớn', desc: 'Định cỡ vị thế vượt quá tỷ lệ rủi ro tối đa cho phép.' },
  chased_price: { label: 'Đua giá (Chasing)', desc: 'Vào lệnh muộn khi giá đã chạy xa khỏi điểm mua khuyến nghị.' },
  fomo_entry: { label: 'Giao dịch theo FOMO', desc: 'Mua đuổi khi chỉ báo quá mua hoặc cổ phiếu tăng trần.' },
  ignored_signal: { label: 'Bỏ qua tín hiệu thoát', desc: 'Hệ thống đã phát tín hiệu BÁN nhưng vẫn tiếp tục nắm giữ.' },
  revenge_trade: { label: 'Giao dịch trả thù', desc: 'Vào lệnh vội vàng ngay sau một lệnh thua lỗ trước đó.' },
  against_trend: { label: 'Giao dịch ngược xu hướng', desc: 'Mua cổ phiếu đang trong xu hướng giảm dài hạn (dưới MA200).' }
}

interface OpenTrade {
  id: string
  symbol: string
  entry_date: string
  entry_price: number
  quantity: number
  planned_stop_loss: number
  planned_target: number
  entry_type: string
  close?: number
  pnlAmt?: number
  pnlPct?: number
}

interface MistakeStat {
  code: string
  label: string
  count: number
}

interface TriggeredAlert {
  id: string
  symbol: string | null
  triggered_at: string
  message: string
}

interface SignalItem {
  id: string
  symbol: string
  action: 'BUY' | 'SELL'
  price: number
  confidence: string
  trigger_date: string
  strategies: {
    name: string
    code: string
  } | null
}

interface WatchlistItem {
  symbol: string
  close: number
  change: number
  changePct: number
}

export const Dashboard: React.FC = () => {
  const { user, profile } = useAuth()
  const navigate = useNavigate()

  const [loading, setLoading] = useState(true)

  // Dashboard dynamic states
  const [openTrades, setOpenTrades] = useState<OpenTrade[]>([])
  const [equityCurve, setEquityCurve] = useState<any[]>([])
  const [topMistakes, setTopMistakes] = useState<MistakeStat[]>([])
  const [recentAlerts, setRecentAlerts] = useState<TriggeredAlert[]>([])
  const [recentSignals, setRecentSignals] = useState<SignalItem[]>([])
  const [watchlistShort, setWatchlistShort] = useState<WatchlistItem[]>([])

  // Overall Performance KPIs
  const [kpis, setKpis] = useState({
    realizedPnl: 0,
    realizedPnlPct: 0,
    winRate: 0,
    avgAlpha: 0,
    openCount: 0,
    openUnrealizedPnl: 0,
    avgDiscipline: 0,
    closedCount: 0
  })

  const loadDashboardData = async () => {
    if (!user) return
    setLoading(true)
    try {
      // 1. Tải ngày EOD gần nhất làm mốc
      const { data: datesData } = await supabase
        .from('price_history')
        .select('date')
        .eq('symbol', 'HPG')
        .order('date', { ascending: false })
        .limit(1)

      const latestEodDate = datesData && datesData.length > 0 ? datesData[0].date : null

      // 2. Tải toàn bộ nhật ký giao dịch (trade_journal)
      const { data: journalData } = await supabase
        .from('trade_journal')
        .select('*')
        .order('entry_date', { ascending: true }) // tăng dần để tính lũy kế equity

      const allTrades = (journalData as any[]) || []
      const openItems = allTrades.filter(t => t.status === 'open')

      // Fetch giá đóng cửa mới nhất của các vị thế đang mở
      let openTradesProcessed: OpenTrade[] = []
      let openUnrealizedTotal = 0

      if (openItems.length > 0 && latestEodDate) {
        const openSymbols = openItems.map(t => t.symbol)
        const { data: priceData } = await supabase
          .from('price_history')
          .select('symbol, close')
          .in('symbol', openSymbols)
          .eq('date', latestEodDate)

        const closeMap: { [symbol: string]: number } = {}
        priceData?.forEach(p => {
          closeMap[p.symbol] = Number(p.close)
        })

        openTradesProcessed = openItems.map(t => {
          const currentClose = closeMap[t.symbol] || 0
          let pnlAmt = 0
          let pnlPct = 0
          if (currentClose > 0) {
            pnlAmt = (currentClose - t.entry_price) * t.quantity
            pnlPct = ((currentClose - t.entry_price) / t.entry_price) * 100
            openUnrealizedTotal += pnlAmt
          }
          return {
            ...t,
            close: currentClose,
            pnlAmt,
            pnlPct
          }
        })
      } else {
        openTradesProcessed = openItems
      }
      setOpenTrades(openTradesProcessed)

      // 3. Tải toàn bộ báo cáo giao dịch (trade_reports)
      const { data: reportData } = await supabase
        .from('trade_reports')
        .select('*, trade_journal(*)')
        .order('generated_at', { ascending: true }) // tăng dần theo thời gian sinh báo cáo

      const reportsList = (reportData as any[]) || []

      // a. Tính toán đường cong vốn (Equity Curve)
      let cumulativeUserReturn = 0
      let cumulativeIndexReturn = 0
      const curveData = reportsList.map(r => {
        cumulativeUserReturn += Number(r.net_pnl_pct || 0)
        // vs_benchmark_pct = user_return_pct - vnindex_return_pct
        // => vnindex_return_pct = user_return_pct - vs_benchmark_pct
        const vnindexReturn = Number(r.net_pnl_pct || 0) - Number(r.vs_benchmark_pct || 0)
        cumulativeIndexReturn += vnindexReturn
        return {
          date: new Date(r.trade_journal.exit_date).toLocaleDateString('vi-VN', { month: '2-digit', day: '2-digit' }),
          'Tài khoản': Number(cumulativeUserReturn.toFixed(2)),
          'VN-Index': Number(cumulativeIndexReturn.toFixed(2))
        }
      })
      setEquityCurve(curveData)

      // b. Tính toán KPI tổng hợp
      let totalRealizedPnl = 0
      let totalRealizedPnlPct = 0
      let totalAlpha = 0
      let totalDiscipline = 0
      let wins = 0

      reportsList.forEach(r => {
        totalRealizedPnl += Number(r.net_pnl || 0)
        totalRealizedPnlPct += Number(r.net_pnl_pct || 0)
        totalAlpha += Number(r.vs_benchmark_pct || 0)
        totalDiscipline += Number(r.discipline_score || 0)
        if (r.net_pnl > 0) wins++
      })

      const closedCount = reportsList.length
      setKpis({
        realizedPnl: totalRealizedPnl,
        realizedPnlPct: closedCount > 0 ? totalRealizedPnlPct / closedCount : 0,
        winRate: closedCount > 0 ? Math.round((wins / closedCount) * 100) : 0,
        avgAlpha: closedCount > 0 ? totalAlpha / closedCount : 0,
        openCount: openItems.length,
        openUnrealizedPnl: openUnrealizedTotal,
        avgDiscipline: closedCount > 0 ? Math.round(totalDiscipline / closedCount) : 0,
        closedCount
      })

      // c. Thống kê lỗi kỷ luật lặp lại nhiều nhất
      const mistakeCounts: { [code: string]: number } = {}
      reportsList.forEach(r => {
        r.mistakes?.forEach((code: string) => {
          mistakeCounts[code] = (mistakeCounts[code] || 0) + 1
        })
      })
      const sortedMistakes = Object.entries(mistakeCounts)
        .map(([code, count]) => ({
          code,
          label: mistakeCatalog[code]?.label || code,
          count
        }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 5)
      setTopMistakes(sortedMistakes)

      // 4. Tải tín hiệu EOD mới nhất (signals)
      const { data: sigData } = await supabase
        .from('signals')
        .select('*, strategies(name, code)')
        .order('trigger_date', { ascending: false })
        .limit(5)
      setRecentSignals((sigData as any[]) || [])

      // 5. Tải cảnh báo chưa đọc gần đây (alerts_triggered)
      const { data: altData } = await supabase
        .from('alerts_triggered')
        .select('*')
        .eq('is_read', false)
        .order('triggered_at', { ascending: false })
        .limit(3)
      setRecentAlerts((altData as any[]) || [])

      // 6. Tải Watchlist rút gọn (lấy tối đa 4 mã kèm giá EOD mới nhất)
      if (user && latestEodDate) {
        const { data: watchData } = await supabase
          .from('watchlist')
          .select('symbol')
          .limit(4)

        if (watchData && watchData.length > 0) {
          const watchSymbols = watchData.map(w => w.symbol)
          
          // Lấy 2 ngày EOD gần nhất của các mã này để tính % thay đổi
          const { data: datesSample } = await supabase
            .from('price_history')
            .select('date')
            .eq('symbol', 'HPG')
            .order('date', { ascending: false })
            .limit(2)

          if (datesSample && datesSample.length >= 2) {
            const date1 = datesSample[0].date
            const date2 = datesSample[1].date

            const { data: phData } = await supabase
              .from('price_history')
              .select('symbol, date, close')
              .in('symbol', watchSymbols)
              .in('date', [date1, date2])

            const pricesMap: { [symbol: string]: { date1?: number; date2?: number } } = {}
            phData?.forEach(p => {
              if (!pricesMap[p.symbol]) pricesMap[p.symbol] = {}
              if (p.date === date1) pricesMap[p.symbol].date1 = Number(p.close)
              else if (p.date === date2) pricesMap[p.symbol].date2 = Number(p.close)
            })

            const processedWatch = watchSymbols.map(sym => {
              const prices = pricesMap[sym] || {}
              const close = prices.date1 || 0
              const prev = prices.date2 || 0
              const change = close - prev
              const changePct = prev > 0 ? (change / prev) * 100 : 0
              return {
                symbol: sym,
                close,
                change,
                changePct
              }
            })
            setWatchlistShort(processedWatch)
          }
        }
      }
    } catch (err) {
      console.error('Lỗi tải dữ liệu Dashboard:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadDashboardData()
  }, [user])

  // Custom tooltips for Recharts
  const customChartTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
      return (
        <div className="bg-[#151A21] border border-[#232B36] p-3 rounded-lg text-[12px] font-mono shadow-xl">
          <p className="text-[#97A1B0] font-sans mb-1">Ngày chốt: {label}</p>
          {payload.map((p: any) => (
            <p key={p.name} style={{ color: p.color }} className="font-bold py-0.5">
              {p.name}: {p.value > 0 ? '+' : ''}{p.value}%
            </p>
          ))}
        </div>
      )
    }
    return null
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="flex justify-between items-center">
          <Skeleton className="h-8 w-1/4" />
          <Skeleton className="h-6 w-32" />
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
        <Skeleton className="h-[300px] w-full" />
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Skeleton className="h-[250px] lg:col-span-2 w-full" />
          <Skeleton className="h-[250px] w-full" />
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* 1. Welcome Header */}
      <div className="flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-4">
        <div>
          <h1 className="text-[24px] font-bold text-[#F7F9FB] tracking-tight">Trang chủ Terminal</h1>
          <p className="text-[13px] text-[#97A1B0]">
            Chào mừng quay trở lại, <strong className="text-[#E4E8EE]">{profile?.full_name || user?.email}</strong>. Đây là tổng quan hiệu suất đầu tư của bạn.
          </p>
        </div>
        <div className="bg-[#1C232C] border border-[#232B36] rounded px-3 py-1.5 text-[11px] font-bold text-[#2E6FF2] flex items-center gap-1.5 w-fit select-none">
          <Activity className="w-3.5 h-3.5 animate-pulse" />
          DỮ LIỆU EOD • CẬP NHẬT 15h15
        </div>
      </div>

      {/* 1b. Chế độ thị trường (P3.2) */}
      <RegimeBanner />

      {/* 2. KPI Metrics Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Lợi nhuận đã chốt */}
        <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-4 flex flex-col justify-between shadow-xs">
          <p className="text-[11px] uppercase tracking-wider text-[#6B7585] font-bold">Lợi nhuận đã chốt (Realized)</p>
          <div className="mt-3 flex items-baseline gap-2">
            <h3 className={`text-[22px] font-black font-mono tracking-tight ${
              kpis.realizedPnl > 0 ? 'text-price-up' : kpis.realizedPnl < 0 ? 'text-price-down' : 'text-price-ref'
            }`}>
              {kpis.realizedPnl > 0 ? '+' : ''}
              {formatNumber(kpis.realizedPnl)} ₫
            </h3>
          </div>
          <span className="text-[11px] text-[#97A1B0] mt-1.5">
            Từ {kpis.closedCount} giao dịch · WR: <strong className="text-[#E4E8EE]">{kpis.winRate}%</strong>
          </span>
        </div>

        {/* Chỉ số Alpha so VNIndex */}
        <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-4 flex flex-col justify-between shadow-xs">
          <p className="text-[11px] uppercase tracking-wider text-[#6B7585] font-bold">Hiệu suất vs VN-Index</p>
          <div className="mt-3">
            <h3 className={`text-[22px] font-black font-mono tracking-tight ${
              kpis.avgAlpha > 0 ? 'text-emerald-400' : kpis.avgAlpha < 0 ? 'text-red-400' : 'text-price-ref'
            }`}>
              {kpis.avgAlpha > 0 ? '+' : ''}
              {formatNumber(kpis.avgAlpha, 2)}%
            </h3>
          </div>
          <span className="text-[11px] text-[#97A1B0] mt-1.5 flex items-center gap-1">
            {kpis.avgAlpha > 0 ? (
              <span className="text-emerald-400 font-semibold">Tạo Alpha tích cực (Vượt trội)</span>
            ) : (
              <span className="text-red-400 font-semibold">Dưới hiệu suất thị trường</span>
            )}
          </span>
        </div>

        {/* Vị thế đang mở & Unrealized P&L */}
        <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-4 flex flex-col justify-between shadow-xs">
          <p className="text-[11px] uppercase tracking-wider text-[#6B7585] font-bold">Vị thế đang mở (Open)</p>
          <div className="mt-3">
            <h3 className="text-[22px] font-black font-mono text-[#F7F9FB] tracking-tight">
              {kpis.openCount} <span className="text-[12px] font-normal text-[#97A1B0]">lệnh</span>
            </h3>
          </div>
          <span className={`text-[11px] font-mono mt-1.5 font-bold ${
            kpis.openUnrealizedPnl > 0 ? 'text-price-up' : kpis.openUnrealizedPnl < 0 ? 'text-price-down' : 'text-price-ref'
          }`}>
            P&L tạm tính: {kpis.openUnrealizedPnl > 0 ? '+' : ''}{formatNumber(kpis.openUnrealizedPnl)} ₫
          </span>
        </div>

        {/* Điểm kỷ luật trung bình */}
        <div className="bg-[#151A21] border border-[#2E6FF2]/20 rounded-xl p-4 flex flex-col justify-between shadow-xs">
          <p className="text-[11px] uppercase tracking-wider text-[#6B7585] font-bold">Điểm kỷ luật trung bình</p>
          <div className="mt-3">
            <h3 className={`text-[22px] font-black font-mono tracking-tight ${
              kpis.avgDiscipline >= 80 ? 'text-emerald-400' : kpis.avgDiscipline >= 50 ? 'text-amber-400' : 'text-red-400'
            }`}>
              {kpis.avgDiscipline}/100
            </h3>
          </div>
          <span className="text-[11px] text-[#97A1B0] mt-1.5">
            {kpis.avgDiscipline >= 80
              ? 'Tuyệt vời · Kỷ luật giao dịch tốt'
              : kpis.avgDiscipline >= 50
              ? 'Khá tốt · Cần hạn chế bán non'
              : 'Cần khắc phục · Vi phạm SL nhiều'}
          </span>
        </div>
      </div>

      {/* 3. Equity Curve Chart */}
      <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-5 md:p-6 space-y-4 shadow-sm">
        <div>
          <h2 className="text-[16px] font-bold text-[#F7F9FB]">Đường cong vốn tài khoản (Equity Curve)</h2>
          <p className="text-[12px] text-[#97A1B0]">So sánh lợi nhuận ròng tích lũy (%) của tài khoản vs chỉ số VN-Index qua các ngày đóng lệnh.</p>
        </div>

        <div className="h-72 w-full text-[11px] font-mono select-none">
          {equityCurve.length === 0 ? (
            <div className="h-full flex items-center justify-center border border-dashed border-[#232B36] rounded-lg text-[#6B7585] text-[12px]">
              Chưa có đủ lịch sử lệnh đã đóng để vẽ biểu đồ vốn.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={equityCurve} margin={{ top: 10, right: 10, left: -25, bottom: 0 }}>
                <CartesianGrid stroke="#232B36" strokeDasharray="3 3" />
                <XAxis dataKey="date" stroke="#6B7585" tickLine={false} />
                <YAxis stroke="#6B7585" tickLine={false} unit="%" />
                <Tooltip content={customChartTooltip} cursor={{ stroke: '#232B36', strokeWidth: 1 }} />
                <Legend iconType="circle" wrapperStyle={{ paddingTop: '10px' }} />
                <Line
                  type="monotone"
                  dataKey="Tài khoản"
                  stroke="#2E6FF2"
                  strokeWidth={2.5}
                  dot={{ r: 4, strokeWidth: 0, fill: '#2E6FF2' }}
                  activeDot={{ r: 6 }}
                />
                <Line
                  type="monotone"
                  dataKey="VN-Index"
                  stroke="#6B7585"
                  strokeWidth={1.5}
                  strokeDasharray="4 4"
                  dot={{ r: 3, strokeWidth: 0, fill: '#6B7585' }}
                />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* 4. Bottom Grid Workspace (Split screen layout) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column (col-span-2) - Unrealized positions + New EOD Signals */}
        <div className="lg:col-span-2 space-y-6">
          {/* A. Unrealized Open Positions */}
          <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-5 md:p-6 space-y-4">
            <div className="flex justify-between items-center border-b border-[#232B36]/50 pb-3">
              <div className="flex items-center gap-2">
                <ShoppingBag className="w-4.5 h-4.5 text-[#2E6FF2]" />
                <h3 className="text-[14px] font-bold text-[#F7F9FB]">Vị thế đang nắm giữ (Open)</h3>
              </div>
              <Link to="/journal" className="text-[#2E6FF2] hover:underline text-[12px] flex items-center gap-0.5">
                Vào Sổ lệnh <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            {openTrades.length === 0 ? (
              <p className="text-[12px] text-[#6B7585] py-4 text-center italic">Bạn hiện không có vị thế mở nào.</p>
            ) : (
              <div className="overflow-x-auto text-[13px]">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-[#232B36] text-[11px] uppercase text-[#6B7585] font-semibold">
                      <th className="pb-2">Mã CK</th>
                      <th className="pb-2 text-right">Giá vào</th>
                      <th className="pb-2 text-right">Số lượng</th>
                      <th className="pb-2 text-right">Giá EOD</th>
                      <th className="pb-2 text-right">Lãi/Lỗ tạm tính</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#232B36]/50">
                    {openTrades.map((t) => {
                      const colorClass = (t.pnlAmt || 0) > 0 ? 'text-price-up' : (t.pnlAmt || 0) < 0 ? 'text-price-down' : 'text-price-ref'
                      return (
                        <tr
                          key={t.id}
                          className="hover:bg-[#1C232C]/30 transition-colors cursor-pointer"
                          onClick={() => navigate(`/stocks/${t.symbol}`)}
                        >
                          <td className="py-2.5 font-bold font-mono text-[#E4E8EE]">{t.symbol}</td>
                          <td className="py-2.5 text-right font-mono text-[#97A1B0]">{formatNumber(t.entry_price / 1000, 2)}</td>
                          <td className="py-2.5 text-right font-mono text-[#E4E8EE]">{formatNumber(t.quantity)}</td>
                          <td className="py-2.5 text-right font-mono text-[#E4E8EE]">
                            {t.close ? formatNumber(t.close / 1000, 2) : '—'}
                          </td>
                          <td className={`py-2.5 text-right font-mono font-bold ${colorClass}`}>
                            {(t.pnlAmt || 0) > 0 ? '+' : ''}{formatNumber(t.pnlPct || 0, 2)}%
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* B. New EOD Signals Today */}
          <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-5 md:p-6 space-y-4">
            <div className="flex justify-between items-center border-b border-[#232B36]/50 pb-3">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4.5 h-4.5 text-[#2E6FF2]" />
                <h3 className="text-[14px] font-bold text-[#F7F9FB]">Tín hiệu mới nhất EOD</h3>
              </div>
              <Link to="/signals" className="text-[#2E6FF2] hover:underline text-[12px] flex items-center gap-0.5">
                Xem tất cả <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            {recentSignals.length === 0 ? (
              <p className="text-[12px] text-[#6B7585] py-4 text-center italic">Không phát hiện tín hiệu mới hôm nay.</p>
            ) : (
              <div className="space-y-2.5 text-[12.5px]">
                {recentSignals.map((sig) => (
                  <div
                    key={sig.id}
                    className="flex items-center justify-between p-3 bg-[#0C0F14]/40 border border-[#232B36]/50 hover:bg-[#1C232C]/30 hover:border-[#2E6FF2]/20 rounded-xl transition-all cursor-pointer"
                    onClick={() => navigate(`/stocks/${sig.symbol}`)}
                  >
                    <div className="flex items-center gap-3">
                      <span className="font-bold font-mono text-[14px] text-[#E4E8EE] w-12">{sig.symbol}</span>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        sig.action === 'BUY' ? 'bg-emerald-500/10 text-emerald-400' : 'bg-red-500/10 text-red-400'
                      }`}>
                        {sig.action === 'BUY' ? 'MUA' : 'BÁN'}
                      </span>
                      <span className="text-[#97A1B0] text-[11.5px] truncate max-w-[150px] hidden sm:inline">
                        {sig.strategies?.name}
                      </span>
                    </div>

                    <div className="flex items-center gap-4">
                      <span className="font-mono text-[#E4E8EE]">{formatNumber(sig.price, 2)} nghìn</span>
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          navigate('/journal/new', {
                            state: {
                              prefillSymbol: sig.symbol,
                              prefillPrice: sig.price,
                              prefillSignalId: sig.id,
                              prefillStrategyId: sig.strategies?.code,
                              prefillType: 'signal_based'
                            }
                          })
                        }}
                        className="h-7 px-2.5 bg-[#2E6FF2]/10 hover:bg-[#2E6FF2] border border-[#2E6FF2]/30 hover:text-white text-[#2E6FF2] text-[11px] font-bold rounded transition-all"
                      >
                        Ghi nhật ký
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Column - Top Mistakes + Watchlist + Triggered Alerts */}
        <div className="space-y-6">
          {/* A. Top discipline mistakes */}
          <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-5 md:p-6 space-y-4">
            <div className="flex items-center gap-2 border-b border-[#232B36]/50 pb-3 text-red-400">
              <AlertTriangle className="w-4.5 h-4.5" />
              <h3 className="text-[14px] font-bold text-[#F7F9FB]">Top sai lầm kỷ luật lặp lại</h3>
            </div>

            {topMistakes.length === 0 ? (
              <p className="text-[12px] text-emerald-400 py-4 text-center font-bold">
                ✓ Thật tuyệt vời! Không ghi nhận lỗi kỷ luật nào.
              </p>
            ) : (
              <div className="space-y-3 text-[12.5px]">
                {topMistakes.map((m) => (
                  <div key={m.code} className="flex justify-between items-center p-2.5 bg-red-500/5 border border-red-500/10 rounded-lg">
                    <span className="font-semibold text-red-400">{m.label}</span>
                    <span className="font-mono text-red-400 font-bold bg-red-950/20 px-2 py-0.5 border border-red-900/30 rounded">
                      {m.count} lần
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* B. Mini Watchlist */}
          <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-5 md:p-6 space-y-4">
            <div className="flex justify-between items-center border-b border-[#232B36]/50 pb-3">
              <div className="flex items-center gap-2">
                <Star className="w-4.5 h-4.5 text-yellow-500 fill-yellow-500/10" />
                <h3 className="text-[14px] font-bold text-[#F7F9FB]">Watchlist rút gọn</h3>
              </div>
              <Link to="/watchlist" className="text-[#2E6FF2] hover:underline text-[12px] flex items-center gap-0.5">
                Xem thêm <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            {watchlistShort.length === 0 ? (
              <div className="text-center py-4 text-[12px] text-[#6B7585]">
                Watchlist đang trống.
              </div>
            ) : (
              <div className="space-y-2 text-[12.5px]">
                {watchlistShort.map((w) => (
                  <div
                    key={w.symbol}
                    className="flex justify-between items-center py-1.5 border-b border-[#232B36]/30 hover:bg-[#1C232C]/10 cursor-pointer"
                    onClick={() => navigate(`/stocks/${w.symbol}`)}
                  >
                    <span className="font-mono font-bold text-[#E4E8EE]">{w.symbol}</span>
                    <div className="flex items-center gap-4">
                      <span className="font-mono text-[#E4E8EE]">{formatNumber(w.close, 2)}</span>
                      <span className={`font-mono text-right min-w-[70px] font-bold text-[12px] ${
                        w.change > 0 ? 'text-price-up' : w.change < 0 ? 'text-price-down' : 'text-price-ref'
                      }`}>
                        {w.change > 0 ? '+' : ''}{formatNumber(w.changePct, 2)}%
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* C. Recent Triggered Alerts */}
          <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-5 md:p-6 space-y-4">
            <div className="flex justify-between items-center border-b border-[#232B36]/50 pb-3">
              <div className="flex items-center gap-2">
                <Bell className="w-4.5 h-4.5 text-[#2E6FF2]" />
                <h3 className="text-[14px] font-bold text-[#F7F9FB]">Cảnh báo gần đây</h3>
              </div>
              <Link to="/alerts" className="text-[#2E6FF2] hover:underline text-[12px] flex items-center gap-0.5">
                Vào Cảnh báo <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            {recentAlerts.length === 0 ? (
              <p className="text-[12px] text-[#6B7585] py-4 text-center italic">Không có thông báo mới.</p>
            ) : (
              <div className="space-y-2.5 text-[12.5px]">
                {recentAlerts.map((alt) => (
                  <div
                    key={alt.id}
                    className="p-3 bg-[#0C0F14]/40 border border-[#232B36]/50 rounded-xl hover:bg-[#1C232C]/20 transition-colors"
                  >
                    <div className="flex justify-between font-mono text-[10px] text-[#6B7585]">
                      <span className="font-bold text-price-ref">{alt.symbol || 'Hệ thống'}</span>
                      <span>{new Date(alt.triggered_at).toLocaleDateString('vi-VN')}</span>
                    </div>
                    <p className="text-[12px] text-[#E4E8EE] mt-1 line-clamp-2">{alt.message}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
