import React, { useState, useEffect } from 'react'
import { useParams, Link } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/context/AuthContext'
import { Skeleton } from '@/components/FeedbackStates'
import { formatNumber } from '@/lib/formatters'
import {
  ArrowLeft,
  Clock,
  Award,
  AlertTriangle,
  FileText,
  ThumbsUp,
  Target,
  ShieldAlert,
  TrendingUp
} from 'lucide-react'

interface TradeReport {
  trade_id: string
  user_id: string
  net_pnl: number
  net_pnl_pct: number
  outcome: 'win' | 'loss' | 'breakeven'
  holding_days: number
  vs_benchmark_pct: number
  vs_plan_json: any
  mistakes: string[]
  strengths: string[]
  lessons_text: string
  signal_accuracy: 'accurate' | 'partially' | 'inaccurate' | null
  discipline_score: number
  generated_at: string
  trade_journal: {
    symbol: string
    entry_date: string
    entry_price: number
    quantity: number
    entry_fee: number
    planned_stop_loss: number
    planned_target: number
    entry_rationale: string
    conviction: number
    exit_date: string
    exit_price: number
    exit_fee: number
    sell_tax: number
    exit_reason: string
    entry_type: string
  }
}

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

const strengthCatalog: { [code: string]: { label: string; desc: string } } = {
  respected_stop: { label: 'Tuân thủ cắt lỗ tốt', desc: 'Cắt lỗ dứt khoát ngay khi giá chạm điểm kế hoạch.' },
  let_winner_run: { label: 'Kiên nhẫn gồng lãi', desc: 'Nắm giữ cổ phiếu bám sát mục tiêu chốt lời, không bán non.' },
  good_entry_timing: { label: 'Điểm vào tối ưu', desc: 'Mua sát điểm kích hoạt tín hiệu, slippage trượt giá thấp.' },
  proper_sizing: { label: 'Định cỡ vị thế chuẩn', desc: 'Khối lượng giao dịch tuân thủ đúng tỷ lệ quản lý vốn.' },
  beat_benchmark: { label: 'Vượt trội VN-Index', desc: 'Hiệu suất giao dịch chiến thắng chỉ số VN-Index cùng kỳ.' },
  followed_plan: { label: 'Bám sát kế hoạch', desc: 'Mọi hành động tuân thủ hoàn hảo kế hoạch SL/Target ban đầu.' },
  patient_entry: { label: 'Kiên nhẫn chờ điểm mua', desc: 'Chờ đợi điểm mua tối ưu, không giao dịch cảm xúc.' }
}

export const JournalDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>()
  const { user } = useAuth()

  const [loading, setLoading] = useState(true)
  const [report, setReport] = useState<TradeReport | null>(null)

  useEffect(() => {
    const fetchReport = async () => {
      if (!user || !id) return
      setLoading(true)
      try {
        const { data, error } = await supabase
          .from('trade_reports')
          .select('*, trade_journal(*)')
          .eq('trade_id', id)
          .single()

        if (error) throw error
        setReport(data as TradeReport)
      } catch (err) {
        console.error('Lỗi tải báo cáo giao dịch:', err)
      } finally {
        setLoading(false)
      }
    }
    fetchReport()
  }, [id, user])

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-10 w-40" />
        <Skeleton className="h-48 w-full" />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <Skeleton className="h-[300px] w-full" />
          <Skeleton className="h-[300px] w-full" />
        </div>
      </div>
    )
  }

  if (!report) {
    return (
      <div className="space-y-6">
        <Link to="/journal" className="flex items-center gap-2 text-[#97A1B0] hover:text-[#2E6FF2] text-[13px] font-medium w-fit">
          <ArrowLeft className="w-4 h-4" /> Quay lại sổ lệnh
        </Link>
        <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-12 text-center text-[#97A1B0]">
          <AlertTriangle className="w-12 h-12 text-yellow-500 mx-auto mb-3" />
          <h2 className="text-[16px] font-bold text-[#F7F9FB] mb-1">Không tìm thấy báo cáo</h2>
          <p className="text-[13px]">Báo cáo giao dịch này không tồn tại hoặc chưa được khởi tạo.</p>
        </div>
      </div>
    )
  }

  const { trade_journal: journal } = report
  const isWin = report.outcome === 'win'
  const isLoss = report.outcome === 'loss'



  // Get discipline rating feedback
  const getDisciplineFeedback = (score: number) => {
    if (score >= 80) return { text: 'Xuất sắc! Kỷ luật thép', color: 'text-emerald-400 border-emerald-500/20 bg-emerald-500/5' }
    if (score >= 50) return { text: 'Cần cải thiện kỷ luật', color: 'text-amber-400 border-amber-500/20 bg-amber-500/5' }
    return { text: 'Vi phạm kế hoạch nghiêm trọng', color: 'text-red-400 border-red-500/20 bg-red-500/5' }
  }
  const rating = getDisciplineFeedback(report.discipline_score)

  // Parse planned comparisons
  const vsPlan = report.vs_plan_json || {}

  return (
    <div className="space-y-6 max-w-[1200px] mx-auto">
      {/* Navigation & Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <Link to="/journal" className="flex items-center gap-1.5 text-[#97A1B0] hover:text-[#E4E8EE] text-[13px] font-semibold w-fit transition-colors">
          <ArrowLeft className="w-4.5 h-4.5" /> Quay lại sổ nhật ký
        </Link>
        <span className="text-[11.5px] text-[#6B7585] font-mono">
          Báo cáo tự sinh lúc: {new Date(report.generated_at).toLocaleString('vi-VN')}
        </span>
      </div>

      {/* 1. Main Performance Card (TradeReportCard) */}
      <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-6 relative overflow-hidden shadow-md">
        {/* Decorative corner tag */}
        <div className={`absolute top-0 right-0 w-24 h-24 pointer-events-none opacity-10 flex items-center justify-center translate-x-8 -translate-y-8 rotate-45 ${
          isWin ? 'bg-emerald-500' : isLoss ? 'bg-red-500' : 'bg-[#97A1B0]'
        }`}></div>

        <div className="flex flex-col lg:flex-row gap-6 justify-between">
          <div className="space-y-4 flex-grow">
            {/* Header info */}
            <div>
              <div className="flex items-center gap-3">
                <span className="text-[26px] font-black text-[#F7F9FB] tracking-tight font-mono">{journal.symbol}</span>
                <span className="text-[11px] font-bold px-2 py-0.5 bg-[#0C0F14] border border-[#232B36] text-[#97A1B0] rounded">
                  {journal.entry_type === 'signal_based' ? 'Theo tín hiệu' : 'Tự quyết manual'}
                </span>
                <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                  isWin
                    ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                    : isLoss
                    ? 'bg-red-500/10 text-red-400 border-red-500/20'
                    : 'bg-[#1C232C] text-[#97A1B0] border-[#232B36]'
                }`}>
                  {report.outcome === 'win' ? 'Thắng (Win)' : report.outcome === 'loss' ? 'Thua (Loss)' : 'Hòa vốn'}
                </span>
              </div>
              <p className="text-[12px] text-[#97A1B0] mt-1">Lý do vào lệnh: "{journal.entry_rationale || 'Không ghi chú'}"</p>
            </div>

            {/* Price detail grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 bg-[#0C0F14]/40 p-4 border border-[#232B36]/60 rounded-xl text-[12.5px]">
              <div>
                <span className="text-[#6B7585] block">Vào lệnh</span>
                <strong className="text-[#E4E8EE] font-mono">{formatNumber(journal.entry_price / 1000, 2)}</strong>
                <span className="text-[10px] text-[#6B7585] font-mono block">{new Date(journal.entry_date).toLocaleDateString('vi-VN')}</span>
              </div>
              <div>
                <span className="text-[#6B7585] block">Thoát lệnh</span>
                <strong className="text-[#E4E8EE] font-mono">{formatNumber(journal.exit_price / 1000, 2)}</strong>
                <span className="text-[10px] text-[#6B7585] font-mono block">{new Date(journal.exit_date).toLocaleDateString('vi-VN')}</span>
              </div>
              <div>
                <span className="text-[#6B7585] block">Số lượng</span>
                <strong className="text-[#E4E8EE] font-mono">{formatNumber(journal.quantity)} CP</strong>
                <span className="text-[10px] text-[#6B7585] block">Độ tự tin: {journal.conviction}/5 ★</span>
              </div>
              <div>
                <span className="text-[#6B7585] block">Thời gian nắm giữ</span>
                <strong className="text-[#E4E8EE] flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-[#2E6FF2]" />
                  {report.holding_days} phiên EOD
                </strong>
                <span className="text-[10px] text-[#6B7585] block">Thoát do: {journal.exit_reason ? journal.exit_reason.substring(0, 15) : '—'}</span>
              </div>
            </div>
          </div>

          {/* Large P&L block */}
          <div className="flex flex-col justify-center items-center lg:items-end lg:pl-6 lg:border-l lg:border-[#232B36] min-w-[200px]">
            <div className="text-center lg:text-right">
              <span className="text-[11px] font-bold text-[#6B7585] uppercase tracking-wider block">Lợi nhuận ròng (Net P&L)</span>
              <span className={`text-[32px] font-black tracking-tight font-mono block ${
                report.net_pnl > 0 ? 'text-price-up' : report.net_pnl < 0 ? 'text-price-down' : 'text-price-ref'
              }`}>
                {report.net_pnl > 0 ? '+' : ''}
                {formatNumber(report.net_pnl_pct, 2)}%
              </span>
              <span className={`text-[14px] font-bold font-mono block mt-1 ${
                report.net_pnl > 0 ? 'text-price-up' : report.net_pnl < 0 ? 'text-price-down' : 'text-price-ref'
              }`}>
                {report.net_pnl > 0 ? '+' : ''}
                {formatNumber(report.net_pnl)} ₫
              </span>

              {/* Benchmarking */}
              <div className="mt-3 inline-flex items-center gap-1 text-[11.5px] bg-[#0C0F14] border border-[#232B36] rounded px-2.5 py-1 text-[#97A1B0] font-mono">
                {report.vs_benchmark_pct > 0 ? (
                  <>
                    <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Alpha: <strong className="text-emerald-400">+{formatNumber(report.vs_benchmark_pct, 2)}%</strong> vs VN-Index</span>
                  </>
                ) : (
                  <>
                    <span className="w-1.5 h-1.5 rounded-full bg-red-400"></span>
                    <span>Alpha: <strong className="text-red-400">{formatNumber(report.vs_benchmark_pct, 2)}%</strong> vs VN-Index</span>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 2. Discipline Score Gauge & Comparison Details Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Discipline Score Gauge */}
        <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-5 md:p-6 flex flex-col justify-between items-center text-center">
          <div className="w-full flex items-center gap-2 border-b border-[#232B36]/50 pb-3">
            <Award className="w-4.5 h-4.5 text-[#2E6FF2]" />
            <h3 className="text-[14px] font-bold text-[#F7F9FB]">Điểm số kỷ luật giao dịch</h3>
          </div>

          <div className="relative my-6 flex items-center justify-center">
            {/* SVG circular progress indicator */}
            <svg className="w-32 h-32 transform -rotate-90">
              <circle
                cx="64"
                cy="64"
                r="52"
                stroke="#0C0F14"
                strokeWidth="10"
                fill="transparent"
              />
              <circle
                cx="64"
                cy="64"
                r="52"
                stroke={report.discipline_score >= 80 ? '#10B981' : report.discipline_score >= 50 ? '#F59E0B' : '#EF4444'}
                strokeWidth="10"
                fill="transparent"
                strokeDasharray="326.7"
                strokeDashoffset={326.7 - (326.7 * report.discipline_score) / 100}
                strokeLinecap="round"
                className="transition-all duration-1000 ease-out"
              />
            </svg>
            <div className="absolute flex flex-col items-center justify-center">
              <span className="text-[28px] font-black font-mono text-[#F7F9FB]">
                {report.discipline_score}
              </span>
              <span className="text-[10px] text-[#6B7585] uppercase tracking-wider font-bold">điểm</span>
            </div>
          </div>

          <div className={`w-full py-2 px-3 border rounded-lg text-[13px] font-bold ${rating.color}`}>
            {rating.text}
          </div>
          
          <p className="text-[11px] text-[#6B7585] mt-3 text-left leading-relaxed">
            Điểm tính từ thang 100, trừ 30 điểm khi vi phạm Stop Loss, trừ 20 điểm khi bán non nghiêm trọng (&gt;15%), trừ 15 điểm nếu định cỡ sai (oversized) hoặc đua giá FOMO.
          </p>
        </div>

        {/* Right Column: Execution Plan vs Actual Comparison Table (col-span-2) */}
        <div className="lg:col-span-2 bg-[#151A21] border border-[#232B36] rounded-xl p-5 md:p-6 space-y-4">
          <div className="flex items-center gap-2 border-b border-[#232B36]/50 pb-3">
            <Target className="w-4.5 h-4.5 text-[#2E6FF2]" />
            <h3 className="text-[14px] font-bold text-[#F7F9FB]">Đối chiếu kế hoạch (Plan vs Actual)</h3>
          </div>

          <div className="overflow-x-auto text-[13px]">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-[#232B36] text-[11px] uppercase text-[#6B7585] font-semibold">
                  <th className="pb-2">Tiêu chí</th>
                  <th className="pb-2 text-right">Kế hoạch</th>
                  <th className="pb-2 text-right">Thực tế</th>
                  <th className="pb-2 text-center w-[180px]">Đánh giá</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#232B36]/50">
                {/* 1. Stop loss */}
                <tr>
                  <td className="py-3 font-semibold text-[#E4E8EE]">Cắt lỗ (Stop Loss)</td>
                  <td className="py-3 text-right font-mono text-price-down">{formatNumber(journal.planned_stop_loss / 1000, 2)}</td>
                  <td className="py-3 text-right font-mono text-[#E4E8EE]">
                    {journal.exit_price ? formatNumber(journal.exit_price / 1000, 2) : '—'}
                  </td>
                  <td className="py-3 text-center">
                    {vsPlan.stop_loss ? (
                      vsPlan.stop_loss.respected ? (
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                          Tuân thủ cắt lỗ
                        </span>
                      ) : (
                        <div className="inline-block">
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-red-500/10 text-red-400 border border-red-500/20 block">
                            Vi phạm cắt lỗ
                          </span>
                          {vsPlan.stop_loss.extra_loss_pct && (
                            <span className="text-[9.5px] text-red-400 font-mono block mt-0.5">
                              Lỗ thêm: {formatNumber(vsPlan.stop_loss.extra_loss_pct, 1)}%
                            </span>
                          )}
                        </div>
                      )
                    ) : (
                      <span className="text-[#6B7585]">—</span>
                    )}
                  </td>
                </tr>

                {/* 2. Target */}
                <tr>
                  <td className="py-3 font-semibold text-[#E4E8EE]">Mục tiêu (Target)</td>
                  <td className="py-3 text-right font-mono text-price-up">{formatNumber(journal.planned_target / 1000, 2)}</td>
                  <td className="py-3 text-right font-mono text-[#E4E8EE]">
                    {journal.exit_price ? formatNumber(journal.exit_price / 1000, 2) : '—'}
                  </td>
                  <td className="py-3 text-center">
                    {vsPlan.target ? (
                      vsPlan.target.left_on_table_pct && vsPlan.target.left_on_table_pct > 15 ? (
                        <div className="inline-block">
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/10 text-amber-400 border border-amber-500/20 block">
                            Bán non nghiêm trọng
                          </span>
                          <span className="text-[9.5px] text-[#97A1B0] font-mono block mt-0.5">
                            Bỏ lỡ: {formatNumber(vsPlan.target.left_on_table_pct, 1)}%
                          </span>
                        </div>
                      ) : (
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                          Bán chuẩn kế hoạch
                        </span>
                      )
                    ) : (
                      <span className="text-[#6B7585]">—</span>
                    )}
                  </td>
                </tr>

                {/* 3. Entry Timing */}
                <tr>
                  <td className="py-3 font-semibold text-[#E4E8EE]">Trễ nhịp mua (Slippage)</td>
                  <td className="py-3 text-right text-[#97A1B0]">Mua tại tín hiệu</td>
                  <td className="py-3 text-right text-[#E4E8EE]">
                    {vsPlan.timing?.entry_vs_signal_days !== undefined
                      ? `Trễ ${vsPlan.timing.entry_vs_signal_days} phiên`
                      : '—'}
                  </td>
                  <td className="py-3 text-center">
                    {vsPlan.timing?.entry_slippage_pct !== undefined ? (
                      vsPlan.timing.entry_slippage_pct > 3 ? (
                        <span className="text-red-400 font-mono text-[11px] font-medium block">
                          Trượt giá: +{formatNumber(vsPlan.timing.entry_slippage_pct, 1)}%
                        </span>
                      ) : (
                        <span className="text-emerald-400 font-mono text-[11px] font-medium block">
                          Khớp tốt: {formatNumber(vsPlan.timing.entry_slippage_pct, 1)}%
                        </span>
                      )
                    ) : (
                      <span className="text-[#6B7585]">Mua tay (Manual)</span>
                    )}
                  </td>
                </tr>

                {/* 4. Holding Verdict */}
                <tr>
                  <td className="py-3 font-semibold text-[#E4E8EE]">Nhịp nắm giữ</td>
                  <td className="py-3 text-right text-[#97A1B0]">Swing / Trung hạn</td>
                  <td className="py-3 text-right text-[#E4E8EE] font-mono">{report.holding_days} phiên</td>
                  <td className="py-3 text-center">
                    {vsPlan.holding?.verdict ? (
                      <span className="px-2 py-0.5 bg-[#0C0F14] border border-[#232B36] rounded text-[10.5px] font-medium text-[#E4E8EE]">
                        {vsPlan.holding.verdict === 'respected_plan'
                          ? 'Đúng nhịp kế hoạch'
                          : vsPlan.holding.verdict === 'sold_too_early'
                          ? 'Bán sớm (Short holding)'
                          : vsPlan.holding.verdict === 'held_too_long'
                          ? 'Gồng quá lâu (Gồng lỗ)'
                          : vsPlan.holding.verdict}
                      </span>
                    ) : (
                      <span className="text-[#6B7585]">—</span>
                    )}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* 3. Strengths vs Mistakes Tag Analysis */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Column 1: Strengths */}
        <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-5 md:p-6 space-y-4">
          <div className="flex items-center gap-2 border-b border-[#232B36]/50 pb-3 text-emerald-400">
            <ThumbsUp className="w-4.5 h-4.5" />
            <h3 className="text-[14px] font-bold text-[#F7F9FB]">Điểm tốt cần duy trì</h3>
          </div>

          {report.strengths && report.strengths.length > 0 ? (
            <div className="space-y-3">
              {report.strengths.map((code) => {
                const catalog = strengthCatalog[code] || { label: code, desc: 'Điểm cộng kỹ thuật giao dịch.' }
                return (
                  <div key={code} className="p-3 bg-emerald-500/5 border border-emerald-500/10 rounded-lg flex items-start gap-2.5">
                    <span className="text-[14px] text-emerald-400 mt-0.5">✓</span>
                    <div>
                      <h4 className="text-[12.5px] font-bold text-emerald-400">{catalog.label}</h4>
                      <p className="text-[11.5px] text-[#97A1B0] mt-0.5 leading-normal">{catalog.desc}</p>
                    </div>
                  </div>
                )
              })}
            </div>
          ) : (
            <div className="py-8 text-center text-[#6B7585] text-[12px]">
              Không phát hiện điểm cộng đáng kể nào trong lệnh giao dịch này.
            </div>
          )}
        </div>

        {/* Column 2: Mistakes */}
        <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-5 md:p-6 space-y-4">
          <div className="flex items-center gap-2 border-b border-[#232B36]/50 pb-3 text-red-400">
            <ShieldAlert className="w-4.5 h-4.5" />
            <h3 className="text-[14px] font-bold text-[#F7F9FB]">Sai lầm cần khắc phục</h3>
          </div>

          {report.mistakes && report.mistakes.length > 0 ? (
            <div className="space-y-3">
              {report.mistakes.map((code) => {
                const catalog = mistakeCatalog[code] || { label: code, desc: 'Lỗi kỷ luật cần tránh lần sau.' }
                return (
                  <div key={code} className="p-3 bg-red-500/5 border border-red-500/10 rounded-lg flex items-start gap-2.5 animate-pulse-once">
                    <span className="text-[14px] text-red-400 mt-0.5">⚠️</span>
                    <div>
                      <h4 className="text-[12.5px] font-bold text-red-400">{catalog.label}</h4>
                      <p className="text-[11.5px] text-[#97A1B0] mt-0.5 leading-normal">{catalog.desc}</p>
                    </div>
                  </div>
                )
              })}
            </div>
          ) : (
            <div className="py-8 text-center text-emerald-400 text-[12px] bg-emerald-500/5 border border-emerald-500/10 rounded-lg font-bold">
              ✓ Hoàn hảo! Không phạm sai lầm kỷ luật nào trong lệnh giao dịch này.
            </div>
          )}
        </div>
      </div>

      {/* 4. Lesson Summary Text */}
      <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-5 md:p-6 space-y-3">
        <div className="flex items-center gap-2 text-[#2E6FF2]">
          <FileText className="w-4.5 h-4.5" />
          <h3 className="text-[14px] font-bold text-[#F7F9FB]">Bài học rút ra & Nhận định giao dịch</h3>
        </div>

        <div className="bg-[#0C0F14] border border-[#232B36] p-4 rounded-lg text-[13px] text-[#E4E8EE] leading-relaxed italic">
          "{report.lessons_text || 'Đang chờ cập nhật bài học đúc rút cho vị thế này.'}"
        </div>
      </div>
    </div>
  )
}
