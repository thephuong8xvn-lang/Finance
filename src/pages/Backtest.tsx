import React, { useState, useEffect, useMemo } from 'react'
import { supabase } from '@/lib/supabase'
import { KpiCard } from '@/components/KpiCard'
import { DataTable } from '@/components/DataTable'
import type { Column } from '@/components/DataTable'
import { Skeleton, EmptyState } from '@/components/FeedbackStates'
import { formatNumber } from '@/lib/formatters'
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer
} from 'recharts'
import { AlertTriangle, Play, Calendar, DollarSign, FlaskConical } from 'lucide-react'

interface StrategyOption {
  id: string
  code: string
  name: string
}

interface SimulatedTrade {
  id?: string | number
  symbol: string
  entry_date: string
  exit_date: string
  entry_price: number
  exit_price: number
  holding_days: number
  net_pnl_pct: number
  exit_reason: string
}

interface BacktestResultData {
  id: string
  strategy_id: string
  run_at: string
  period_from: string
  period_to: string
  universe: string
  initial_capital: number
  total_return_pct: number
  cagr_pct: number
  sharpe_ratio: number
  max_drawdown_pct: number
  win_rate_pct: number
  profit_factor: number
  total_trades: number
  avg_holding_days: number
  benchmark_return_pct: number
  alpha_vs_benchmark: number
  validation_method: string
  is_overfit_warning: boolean
  equity_curve_json: {
    strategy: { date: string; equity: number }[]
    benchmark: { date: string; equity: number }[]
  }
  trades_json: SimulatedTrade[]
  fees_config_json: {
    tax_pct?: number
    broker_fee_pct?: number
    slippage_pct?: number
  }
}

export const Backtest: React.FC = () => {
  const [strategies, setStrategies] = useState<StrategyOption[]>([])
  const [selectedStrategyId, setSelectedStrategyId] = useState<string>('')
  const [universe, setUniverse] = useState<string>('VN30')
  const [periodFrom, setPeriodFrom] = useState<string>('2021-06-11')
  const [periodTo, setPeriodTo] = useState<string>('2026-06-11')
  const [capital, setCapital] = useState<number>(100000000) // 100M VND

  const [loading, setLoading] = useState(false)
  const [activeResult, setActiveResult] = useState<BacktestResultData | null>(null)
  const [errorMsg, setErrorMsg] = useState<string>('')

  // 1. Tải danh sách chiến lược khi mount
  useEffect(() => {
    const loadStrategies = async () => {
      try {
        const { data, error } = await supabase
          .from('strategies')
          .select('id, code, name')
          .eq('status', 'live')
        if (error) throw error
        setStrategies(data || [])
        if (data && data.length > 0) {
          setSelectedStrategyId(data[0].id)
        }
      } catch (err) {
        console.error('Lỗi tải danh sách chiến lược:', err)
      }
    }
    loadStrategies()
  }, [])

  // 2. Chạy backtest giả lập (đọc kết quả từ DB và show loading cho thật)
  const handleRunBacktest = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedStrategyId) {
      setErrorMsg('Vui lòng chọn một chiến lược.')
      return
    }

    setLoading(true)
    setErrorMsg('')
    setActiveResult(null)

    try {
      // Giả lập thời gian chạy backtest của engine trong 1.5s
      await new Promise((resolve) => setTimeout(resolve, 1500))

      // Truy vấn kết quả backtest mới nhất cho chiến lược đã chọn
      const { data, error } = await supabase
        .from('backtest_results')
        .select('*')
        .eq('strategy_id', selectedStrategyId)
        .order('run_at', { ascending: false })
        .limit(1)
        .maybeSingle()

      if (error) throw error

      if (!data) {
        setErrorMsg('Hiện chưa có dữ liệu backtest được lưu cho chiến lược này trong hệ thống.')
      } else {
        setActiveResult(data as BacktestResultData)
      }
    } catch (err: any) {
      console.error('Lỗi chạy backtest:', err)
      setErrorMsg('Đã có lỗi xảy ra khi kết nối máy chủ backtest.')
    } finally {
      setLoading(false)
    }
  }

  // 3. Chuẩn bị dữ liệu cho biểu đồ Recharts (merge đường strategy và benchmark)
  const chartData = useMemo(() => {
    if (!activeResult?.equity_curve_json) return []
    const { strategy, benchmark } = activeResult.equity_curve_json
    if (!strategy || !benchmark) return []

    const merged: { [date: string]: { date: string; strategy?: number; benchmark?: number } } = {}

    strategy.forEach((item) => {
      merged[item.date] = { date: item.date, strategy: item.equity }
    })

    benchmark.forEach((item) => {
      if (merged[item.date]) {
        merged[item.date].benchmark = item.equity
      } else {
        merged[item.date] = { date: item.date, benchmark: item.equity }
      }
    })

    return Object.values(merged)
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
      .map((item) => ({
        ...item,
        // Chuyển đổi sang hiệu suất phần trăm từ mốc ban đầu (100,000,000)
        strategyReturn: item.strategy ? ((item.strategy - capital) / capital) * 100 : 0,
        benchmarkReturn: item.benchmark ? ((item.benchmark - capital) / capital) * 100 : 0
      }))
  }, [activeResult, capital])

  // Định dạng hiển thị ngày cho trục hoành của biểu đồ
  const formatXAxisDate = (dateStr: string) => {
    try {
      const date = new Date(dateStr)
      return `${date.getMonth() + 1}/${date.getFullYear().toString().substring(2)}`
    } catch {
      return dateStr
    }
  }

  // Custom tooltip cho biểu đồ đường vốn
  const CustomTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
      return (
        <div className="bg-[#151A21] border border-[#232B36] p-3 rounded-lg shadow-xl text-[12px] space-y-1">
          <p className="font-semibold text-[#E4E8EE] mb-1">{new Date(label).toLocaleDateString('vi-VN')}</p>
          {payload.map((p: any, idx: number) => (
            <p key={idx} style={{ color: p.color }}>
              {p.name === 'strategyReturn' ? 'Chiến lược: ' : 'VN-Index (Benchmark): '}
              <span className="font-mono font-bold">
                {p.value >= 0 ? '+' : ''}
                {formatNumber(p.value, 2)}%
              </span>
            </p>
          ))}
        </div>
      )
    }
    return null
  }

  // Cấu hình các cột hiển thị cho DataTable danh sách lệnh mô phỏng
  const columns = useMemo((): Column<SimulatedTrade>[] => [
    {
      key: 'symbol',
      header: 'Mã',
      sortable: true,
      render: (row) => <span className="font-bold text-[#F7F9FB]">{row.symbol}</span>
    },
    {
      key: 'entry_date',
      header: 'Ngày vào',
      sortable: true,
      render: (row) => new Date(row.entry_date).toLocaleDateString('vi-VN')
    },
    {
      key: 'exit_date',
      header: 'Ngày ra',
      sortable: true,
      render: (row) => new Date(row.exit_date).toLocaleDateString('vi-VN')
    },
    {
      key: 'entry_price',
      header: 'Giá vào',
      align: 'right',
      sortable: true,
      render: (row) => formatNumber(row.entry_price, 2)
    },
    {
      key: 'exit_price',
      header: 'Giá ra',
      align: 'right',
      sortable: true,
      render: (row) => formatNumber(row.exit_price, 2)
    },
    {
      key: 'holding_days',
      header: 'Ngày nắm giữ',
      align: 'right',
      sortable: true,
      render: (row) => `${row.holding_days} phiên`
    },
    {
      key: 'net_pnl_pct',
      header: 'PnL %',
      align: 'right',
      sortable: true,
      render: (row) => {
        const isUp = row.net_pnl_pct >= 0
        return (
          <span className={`font-mono font-bold ${isUp ? 'text-price-up' : 'text-price-down'}`}>
            {isUp ? '+' : ''}
            {formatNumber(row.net_pnl_pct, 2)}%
          </span>
        )
      },
      sortValue: (row) => row.net_pnl_pct
    },
    {
      key: 'exit_reason',
      header: 'Lý do thoát',
      render: (row) => {
        let text = 'Hết hiệu lực'
        let style = 'bg-[#1C232C] text-[#97A1B0]'
        if (row.exit_reason === 'hit_stop' || row.exit_reason === 'stop_loss') {
          text = 'Cắt lỗ'
          style = 'bg-red-500/10 text-red-400 border border-red-500/20'
        } else if (row.exit_reason === 'hit_target' || row.exit_reason === 'take_profit') {
          text = 'Chốt lời'
          style = 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
        } else if (row.exit_reason === 'signal_exit') {
          text = 'Đóng tín hiệu'
          style = 'bg-blue-500/10 text-blue-400 border border-blue-500/20'
        }
        return (
          <span className={`px-2 py-0.5 rounded text-[11px] font-semibold uppercase ${style}`}>
            {text}
          </span>
        )
      }
    }
  ], [])

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-2 text-[#2E6FF2]">
          <FlaskConical className="w-5 h-5" />
          <span className="text-[11px] font-bold tracking-wider uppercase">Kiểm nghiệm lịch sử</span>
        </div>
        <h1 className="text-[24px] font-bold text-[#F7F9FB] tracking-tight">Backtest hệ thống</h1>
        <p className="text-[13px] text-[#97A1B0]">
          Mô phỏng chiến lược đầu tư dựa trên dữ liệu lịch sử để kiểm định hiệu quả tỷ lệ thắng và tỷ lệ Sharpe trước khi giao dịch.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 items-start">
        {/* Form cấu hình chạy backtest */}
        <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-5 space-y-4 lg:col-span-1">
          <h3 className="text-[14px] font-bold text-[#F7F9FB] border-b border-[#232B36] pb-3">Cấu hình tham số</h3>
          <form className="space-y-4" onSubmit={handleRunBacktest}>
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-[#97A1B0] block">
                Chiến lược
              </label>
              <select
                value={selectedStrategyId}
                onChange={(e) => setSelectedStrategyId(e.target.value)}
                className="w-full h-10 bg-[#0C0F14] border border-[#232B36] text-[13px] text-[#E4E8EE] rounded-lg px-3 outline-none focus:border-[#2E6FF2] cursor-pointer"
              >
                {strategies.map((strat) => (
                  <option key={strat.id} value={strat.id}>
                    {strat.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-[#97A1B0] block">
                Vũ trụ cổ phiếu (Universe)
              </label>
              <select
                value={universe}
                onChange={(e) => setUniverse(e.target.value)}
                className="w-full h-10 bg-[#0C0F14] border border-[#232B36] text-[13px] text-[#E4E8EE] rounded-lg px-3 outline-none focus:border-[#2E6FF2] cursor-pointer"
              >
                <option value="VN30">Danh mục VN30</option>
                <option value="HOSE">Toàn bộ sàn HOSE</option>
                <option value="ALL">Toàn thị trường</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-[#97A1B0] block">
                Vốn ban đầu (VND)
              </label>
              <div className="relative">
                <DollarSign className="absolute left-3 top-1/2 -translate-y-1/2 text-[#8c90a0] w-4 h-4" />
                <input
                  type="number"
                  value={capital}
                  onChange={(e) => setCapital(Number(e.target.value))}
                  className="w-full h-10 bg-[#0C0F14] border border-[#232B36] rounded-lg pl-9 pr-4 text-[13px] text-[#E4E8EE] outline-none focus:border-[#2E6FF2]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-[#97A1B0] block">
                  Từ ngày
                </label>
                <div className="relative">
                  <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 text-[#8c90a0] w-3.5 h-3.5" />
                  <input
                    type="date"
                    value={periodFrom}
                    onChange={(e) => setPeriodFrom(e.target.value)}
                    className="w-full h-10 bg-[#0C0F14] border border-[#232B36] rounded-lg pl-9 pr-2 text-[12px] text-[#E4E8EE] outline-none focus:border-[#2E6FF2]"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-[#97A1B0] block">
                  Đến ngày
                </label>
                <div className="relative">
                  <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 text-[#8c90a0] w-3.5 h-3.5" />
                  <input
                    type="date"
                    value={periodTo}
                    onChange={(e) => setPeriodTo(e.target.value)}
                    className="w-full h-10 bg-[#0C0F14] border border-[#232B36] rounded-lg pl-9 pr-2 text-[12px] text-[#E4E8EE] outline-none focus:border-[#2E6FF2]"
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full h-10 bg-[#2E6FF2] hover:opacity-90 active:scale-[0.98] disabled:opacity-60 text-white font-semibold rounded-lg text-[13px] transition-all flex items-center justify-center gap-2 shadow-lg shadow-[#2E6FF2]/10"
            >
              <Play className="w-4 h-4 fill-white" />
              {loading ? 'Đang chạy mô phỏng...' : 'Khởi chạy Backtest'}
            </button>
          </form>
        </div>

        {/* Khu vực hiển thị kết quả */}
        <div className="lg:col-span-3 space-y-6">
          {loading ? (
            <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-6 space-y-6">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
              </div>
              <Skeleton className="h-[350px] w-full" />
            </div>
          ) : errorMsg ? (
            <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-6 text-center text-red-400">
              <p className="text-[13px]">{errorMsg}</p>
            </div>
          ) : !activeResult ? (
            <EmptyState
              icon={FlaskConical}
              title="Chưa có kết quả"
              description="Vui lòng thiết lập cấu hình và bấm nút Khởi chạy Backtest để xem kết quả phân tích hiệu suất lịch sử."
            />
          ) : (
            <div className="space-y-6 animate-in">
              {/* Overfit Warning Banner */}
              {activeResult.is_overfit_warning && (
                <div className="p-4 bg-amber-950/20 border border-amber-900/30 text-amber-300 rounded-xl flex items-start gap-3 shadow-sm select-none">
                  <AlertTriangle className="w-5 h-5 text-amber-500 flex-shrink-0 mt-0.5" />
                  <div className="text-[12.5px] leading-relaxed">
                    <strong>Cảnh báo Overfitting:</strong> Chiến lược này cho thấy dấu hiệu tối ưu hóa quá mức vào dữ liệu lịch sử (Overfitting). Tỷ lệ thắng thực tế trên thị trường thật có thể giảm sút nghiêm trọng.
                  </div>
                </div>
              )}

              {/* KPI Results Grid */}
              <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
                <KpiCard
                  label="Lợi nhuận chiến lược"
                  value={`${activeResult.total_return_pct >= 0 ? '+' : ''}${formatNumber(activeResult.total_return_pct, 2)}%`}
                  delta={activeResult.alpha_vs_benchmark}
                  deltaLabel="Alpha vs Index"
                />
                <KpiCard
                  label="CAGR (Lũy kế năm)"
                  value={`${formatNumber(activeResult.cagr_pct, 2)}%`}
                  subtext="Lợi nhuận bình quân năm"
                />
                <KpiCard
                  label="Tỷ lệ Sharpe"
                  value={formatNumber(activeResult.sharpe_ratio, 2)}
                  subtext="Đo lường rủi ro/lợi nhuận"
                />
                <KpiCard
                  label="Lỗ tối đa (Drawdown)"
                  value={`-${formatNumber(Math.abs(activeResult.max_drawdown_pct), 2)}%`}
                  subtext="Độ sụt giảm tài sản lớn nhất"
                />
                <KpiCard
                  label="Tỷ lệ thắng (Win Rate)"
                  value={`${formatNumber(activeResult.win_rate_pct, 2)}%`}
                  subtext={`Từ ${activeResult.total_trades} lệnh mô phỏng`}
                />
              </div>

              {/* Equity Curve Chart */}
              <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-5">
                <div className="flex items-center justify-between border-b border-[#232B36]/60 pb-3 mb-4">
                  <div>
                    <h4 className="text-[14px] font-bold text-[#F7F9FB]">Đường cong vốn (Equity Curve)</h4>
                    <p className="text-[11px] text-[#97A1B0]">So sánh biến động tài sản ròng tích lũy với chỉ số VN-Index (%).</p>
                  </div>
                  <div className="flex items-center gap-4 text-[11px] font-medium">
                    <div className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-[#2E6FF2]"></span>
                      <span className="text-[#E4E8EE]">Chiến lược</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-[#6B7585]"></span>
                      <span className="text-[#97A1B0]">VN-Index (Benchmark)</span>
                    </div>
                  </div>
                </div>

                <div className="h-[300px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#232B36/20" vertical={false} />
                      <XAxis
                        dataKey="date"
                        tickFormatter={formatXAxisDate}
                        stroke="#6B7585"
                        fontSize={10}
                        tickLine={false}
                        axisLine={false}
                      />
                      <YAxis
                        stroke="#6B7585"
                        fontSize={10}
                        tickLine={false}
                        axisLine={false}
                        tickFormatter={(v) => `${v}%`}
                      />
                      <Tooltip content={<CustomTooltip />} />
                      <Line
                        type="monotone"
                        dataKey="strategyReturn"
                        name="strategyReturn"
                        stroke="#2E6FF2"
                        strokeWidth={2}
                        dot={false}
                        activeDot={{ r: 4 }}
                      />
                      <Line
                        type="monotone"
                        dataKey="benchmarkReturn"
                        name="benchmarkReturn"
                        stroke="#6B7585"
                        strokeWidth={1.5}
                        strokeDasharray="4 4"
                        dot={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Audit / Fee parameters card */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6 bg-[#151A21] border border-[#232B36] rounded-xl p-4 text-[12px]">
                <div>
                  <span className="text-[#97A1B0]">Kỳ kiểm định:</span>
                  <span className="font-semibold text-[#E4E8EE] ml-2">
                    {new Date(activeResult.period_from).toLocaleDateString('vi-VN')} - {new Date(activeResult.period_to).toLocaleDateString('vi-VN')}
                  </span>
                </div>
                <div>
                  <span className="text-[#97A1B0]">Hệ số Profit Factor:</span>
                  <span className="font-semibold text-[#E4E8EE] ml-2">
                    {formatNumber(activeResult.profit_factor, 2)}
                  </span>
                </div>
                <div>
                  <span className="text-[#97A1B0]">Thời gian giữ trung bình:</span>
                  <span className="font-semibold text-[#E4E8EE] ml-2">
                    {formatNumber(activeResult.avg_holding_days, 1)} phiên
                  </span>
                </div>
              </div>

              {/* Simulated Trades Table */}
              <div className="space-y-3">
                <h4 className="text-[14px] font-bold text-[#F7F9FB]">Danh sách lệnh giao dịch mô phỏng</h4>
                <div className="animate-in">
                  <DataTable
                    columns={columns}
                    data={activeResult.trades_json || []}
                    pageSize={10}
                    dense={true}
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
