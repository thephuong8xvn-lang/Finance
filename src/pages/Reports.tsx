import React, { useState, useEffect } from 'react'
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Cell,
} from 'recharts'
import { FileBarChart, RefreshCw, AlertTriangle, ThumbsUp, Trophy, Brain } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/context/AuthContext'
import { Skeleton, EmptyState } from '@/components/FeedbackStates'
import { PortfolioRisk } from '@/components/PortfolioRisk'
import { formatNumber, formatVND } from '@/lib/formatters'
import { MOODS, type Mood } from '@/lib/moods'

interface BehaviorItem { code: string; count: number }
interface ConvictionItem { conviction: number; trades: number; win_rate: number }
interface StrategyItem { strategy: string; trades: number; win_rate: number; avg_pnl_pct: number }
interface BehaviorStats {
  mistakes: BehaviorItem[]
  strengths: BehaviorItem[]
  by_conviction: ConvictionItem[]
  by_strategy: StrategyItem[]
}
interface MoodDist { mood: Mood; count: number }
interface MoodWin { mood: Mood; trades: number; win_rate: number; avg_pnl_pct: number }
interface MoodStats { distribution: MoodDist[]; by_mood: MoodWin[] }
interface PeriodicReport {
  id: string
  period_type: 'week' | 'month'
  period: string
  total_trades: number
  win_rate: number
  avg_pnl_pct: number
  total_pnl: number
  top_mistakes: string[]
  top_strengths: string[]
  avg_discipline_score: number
  vs_benchmark_pct: number
  generated_at: string
}

// ISO week của một ngày (để mặc định kỳ "tuần này")
const isoWeek = (d: Date): string => {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()))
  const day = t.getUTCDay() || 7
  t.setUTCDate(t.getUTCDate() + 4 - day)
  const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1))
  const week = Math.ceil(((t.getTime() - yearStart.getTime()) / 86400000 + 1) / 7)
  return `${t.getUTCFullYear()}-W${String(week).padStart(2, '0')}`
}

export const Reports: React.FC = () => {
  const { user } = useAuth()
  const [loading, setLoading] = useState(true)
  const [behavior, setBehavior] = useState<BehaviorStats | null>(null)
  const [moods, setMoods] = useState<MoodStats | null>(null)
  const [reports, setReports] = useState<PeriodicReport[]>([])
  const [equity, setEquity] = useState<any[]>([])
  const [winByMonth, setWinByMonth] = useState<any[]>([])
  const [labels, setLabels] = useState<Record<string, string>>({})
  const [avgDiscipline, setAvgDiscipline] = useState<number | null>(null)
  const [genMsg, setGenMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [genType, setGenType] = useState<'month' | 'week'>('month')
  const [generating, setGenerating] = useState(false)

  const fetchAll = async () => {
    if (!user) return
    setLoading(true)

    const [
      { data: bs },
      { data: ms },
      { data: rep },
      { data: cat },
      { data: closed },
    ] = await Promise.all([
      supabase.rpc('behavior_stats'),
      supabase.rpc('mood_stats'),
      supabase.from('trade_periodic_reports').select('*').order('period', { ascending: false }),
      supabase.from('mistake_catalog').select('code,label_vi'),
      // lệnh đã đóng (join report để lấy net_pnl) — dựng equity thực + win theo tháng
      supabase
        .from('trade_reports')
        .select('net_pnl,net_pnl_pct,outcome,discipline_score,trade_journal!inner(exit_date,symbol)')
        .order('trade_journal(exit_date)', { ascending: true }),
    ])

    setBehavior((bs as BehaviorStats) || null)
    setMoods((ms as MoodStats) || null)
    setReports((rep as PeriodicReport[]) || [])

    // nhãn tiếng Việt cho cả mistake + strength
    const { data: sCat } = await supabase.from('strength_catalog').select('code,label_vi')
    const labelMap: Record<string, string> = {}
    ;[...(cat || []), ...(sCat || [])].forEach((c: any) => { labelMap[c.code] = c.label_vi })
    setLabels(labelMap)

    // ---- equity thực tế (P&L lũy kế) vs VN-Index ----
    const rows = (closed || []) as any[]
    if (rows.length > 0) {
      let cum = 0
      let disc = 0
      const eqPoints = rows.map(r => {
        cum += Number(r.net_pnl || 0)
        disc += Number(r.discipline_score || 0)
        return { date: r.trade_journal.exit_date as string, cum }
      })
      setAvgDiscipline(Math.round(disc / rows.length))

      const from = eqPoints[0].date
      const { data: idx } = await supabase
        .from('index_history')
        .select('date,close')
        .gte('date', from)
        .order('date', { ascending: true })
      const idxMap = Object.fromEntries((idx || []).map((r: any) => [r.date, Number(r.close)]))
      const baseIdx = idx && idx.length > 0 ? Number(idx[0].close) : null
      // chuẩn hóa: P&L lũy kế theo % so vốn ban đầu khó suy ra → hiển thị P&L lũy kế (đồng) + VN-Index (%)
      setEquity(eqPoints.map(p => ({
        date: new Date(p.date).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' }),
        'P&L lũy kế': p.cum,
        'VN-Index %': baseIdx && idxMap[p.date] ? Number(((idxMap[p.date] / baseIdx - 1) * 100).toFixed(2)) : null,
      })))

      // ---- win rate theo tháng ----
      const byMonth: Record<string, { win: number; total: number }> = {}
      rows.forEach(r => {
        const m = String(r.trade_journal.exit_date).slice(0, 7)
        byMonth[m] = byMonth[m] || { win: 0, total: 0 }
        byMonth[m].total += 1
        if (r.outcome === 'win') byMonth[m].win += 1
      })
      setWinByMonth(
        Object.entries(byMonth)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([m, v]) => ({ month: m, 'Win rate': Math.round((v.win / v.total) * 100), trades: v.total }))
      )
    } else {
      setEquity([]); setWinByMonth([]); setAvgDiscipline(null)
    }

    setLoading(false)
  }
  useEffect(() => { fetchAll() }, [user])

  const generateReport = async () => {
    if (!user) return
    setGenerating(true)
    setGenMsg(null)
    const now = new Date()
    const period = genType === 'month'
      ? `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
      : isoWeek(now)
    try {
      const { data, error } = await supabase.rpc('generate_periodic_report', {
        p_user_id: user.id, p_period_type: genType, p_period: period,
      })
      if (error) throw error
      if (data?.ok) {
        setGenMsg({ ok: true, text: `Đã tạo báo cáo ${period}: ${data.trades} lệnh, win ${data.win_rate}%.` })
        fetchAll()
      } else {
        setGenMsg({ ok: false, text: data?.error || 'Không tạo được báo cáo.' })
      }
    } catch (err: any) {
      setGenMsg({ ok: false, text: err.message || 'Lỗi tạo báo cáo.' })
    } finally {
      setGenerating(false)
    }
  }

  const labelOf = (code: string) => labels[code] || code
  const hasData = (behavior && (behavior.mistakes.length > 0 || behavior.strengths.length > 0))
    || reports.length > 0 || equity.length > 0
    || (moods != null && moods.distribution.length > 0)

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-1/3" />
        <Skeleton className="h-64 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    )
  }

  const mistakeBars = (behavior?.mistakes || []).slice(0, 6).map(m => ({ name: labelOf(m.code), count: m.count }))
  const strengthBars = (behavior?.strengths || []).slice(0, 6).map(s => ({ name: labelOf(s.code), count: s.count }))

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-[24px] font-bold text-[#F7F9FB] tracking-tight flex items-center gap-2">
            <FileBarChart className="w-6 h-6 text-[#2E6FF2]" /> Báo cáo & hành vi
          </h1>
          <p className="text-[13px] text-[#97A1B0]">
            Hiệu suất thực tế, thói quen lặp lại và báo cáo định kỳ — tổng hợp từ sổ lệnh đã đóng.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select value={genType} onChange={(e) => setGenType(e.target.value as 'month' | 'week')}
            className="h-9 bg-[#151A21] border border-[#232B36] rounded-lg px-3 text-[13px] text-[#E4E8EE] outline-none">
            <option value="month">Tháng này</option>
            <option value="week">Tuần này</option>
          </select>
          <button onClick={generateReport} disabled={generating}
            className="h-9 px-3 bg-[#2E6FF2] hover:opacity-90 disabled:opacity-50 text-white font-semibold rounded-lg text-[13px] flex items-center gap-1.5">
            <RefreshCw className={`w-4 h-4 ${generating ? 'animate-spin' : ''}`} /> Tạo báo cáo kỳ
          </button>
        </div>
      </div>

      {genMsg && (
        <div className={`text-[13px] p-3 rounded-lg border ${genMsg.ok
          ? 'bg-emerald-950/20 border-emerald-900/30 text-emerald-300'
          : 'bg-amber-950/20 border-amber-900/30 text-amber-300'}`}>
          {genMsg.text}
        </div>
      )}

      {!hasData ? (
        <EmptyState icon={FileBarChart} title="Chưa có dữ liệu báo cáo"
          description="Đóng vài lệnh trong sổ lệnh để hệ thống chấm điểm kỷ luật, phát hiện lỗi lặp lại và dựng báo cáo định kỳ." />
      ) : (
        <>
          {/* KPI tổng */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-4">
              <div className="text-[11px] uppercase text-[#6B7585] font-semibold">Điểm kỷ luật TB</div>
              <div className={`text-[20px] font-bold font-mono mt-1 ${
                avgDiscipline == null ? 'text-[#97A1B0]'
                  : avgDiscipline >= 80 ? 'text-emerald-400' : avgDiscipline >= 50 ? 'text-amber-400' : 'text-red-400'}`}>
                {avgDiscipline == null ? '—' : `${avgDiscipline}/100`}
              </div>
            </div>
            <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-4">
              <div className="text-[11px] uppercase text-[#6B7585] font-semibold">Lỗi lặp nhiều nhất</div>
              <div className="text-[15px] font-bold text-[#F7F9FB] mt-1.5 truncate">
                {mistakeBars[0]?.name || '—'}
              </div>
            </div>
            <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-4">
              <div className="text-[11px] uppercase text-[#6B7585] font-semibold">Điểm mạnh nổi bật</div>
              <div className="text-[15px] font-bold text-[#F7F9FB] mt-1.5 truncate">
                {strengthBars[0]?.name || '—'}
              </div>
            </div>
            <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-4">
              <div className="text-[11px] uppercase text-[#6B7585] font-semibold">Báo cáo đã lưu</div>
              <div className="text-[20px] font-bold text-[#F7F9FB] font-mono mt-1">{reports.length}</div>
            </div>
          </div>

          {/* Equity thực tế vs VN-Index */}
          {equity.length > 1 && (
            <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-5">
              <h3 className="text-[14px] font-bold text-[#F7F9FB] mb-4">P&L lũy kế thực tế (đồng) so VN-Index (%)</h3>
              <ResponsiveContainer width="100%" height={260}>
                <LineChart data={equity} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#232B36" />
                  <XAxis dataKey="date" tick={{ fill: '#6B7585', fontSize: 11 }} />
                  <YAxis yAxisId="left" tick={{ fill: '#6B7585', fontSize: 11 }} tickFormatter={(v) => formatVND(v, true)} width={70} />
                  <YAxis yAxisId="right" orientation="right" tick={{ fill: '#6B7585', fontSize: 11 }} tickFormatter={(v) => `${v}%`} />
                  <Tooltip contentStyle={{ background: '#151A21', border: '1px solid #232B36', borderRadius: 8, fontSize: 12 }}
                    formatter={(val: any, name: any) => name === 'P&L lũy kế' ? [formatVND(Number(val)), name] : [`${val}%`, name]} />
                  <Line yAxisId="left" type="monotone" dataKey="P&L lũy kế" stroke="#2E6FF2" strokeWidth={2} dot={false} />
                  <Line yAxisId="right" type="monotone" dataKey="VN-Index %" stroke="#EAB308" strokeWidth={1.5} dot={false} strokeDasharray="4 3" />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Top lỗi lặp lại */}
            <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-5">
              <h3 className="text-[14px] font-bold text-[#F7F9FB] mb-4 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-red-400" /> Lỗi lặp lại nhiều nhất
              </h3>
              {mistakeBars.length === 0 ? (
                <p className="text-[12px] text-[#6B7585] py-6 text-center">Chưa phát hiện lỗi lặp lại — tốt!</p>
              ) : (
                <ResponsiveContainer width="100%" height={Math.max(160, mistakeBars.length * 40)}>
                  <BarChart data={mistakeBars} layout="vertical" margin={{ left: 10, right: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#232B36" horizontal={false} />
                    <XAxis type="number" allowDecimals={false} tick={{ fill: '#6B7585', fontSize: 11 }} />
                    <YAxis type="category" dataKey="name" width={140} tick={{ fill: '#97A1B0', fontSize: 11 }} />
                    <Tooltip cursor={{ fill: '#1C232C' }} contentStyle={{ background: '#151A21', border: '1px solid #232B36', borderRadius: 8, fontSize: 12 }} />
                    <Bar dataKey="count" name="Số lần" fill="#EF4444" radius={[0, 4, 4, 0]} barSize={18} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>

            {/* Top điểm mạnh */}
            <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-5">
              <h3 className="text-[14px] font-bold text-[#F7F9FB] mb-4 flex items-center gap-2">
                <ThumbsUp className="w-4 h-4 text-emerald-400" /> Điểm mạnh lặp lại
              </h3>
              {strengthBars.length === 0 ? (
                <p className="text-[12px] text-[#6B7585] py-6 text-center">Chưa có dữ liệu điểm mạnh.</p>
              ) : (
                <ResponsiveContainer width="100%" height={Math.max(160, strengthBars.length * 40)}>
                  <BarChart data={strengthBars} layout="vertical" margin={{ left: 10, right: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#232B36" horizontal={false} />
                    <XAxis type="number" allowDecimals={false} tick={{ fill: '#6B7585', fontSize: 11 }} />
                    <YAxis type="category" dataKey="name" width={140} tick={{ fill: '#97A1B0', fontSize: 11 }} />
                    <Tooltip cursor={{ fill: '#1C232C' }} contentStyle={{ background: '#151A21', border: '1px solid #232B36', borderRadius: 8, fontSize: 12 }} />
                    <Bar dataKey="count" name="Số lần" fill="#10B981" radius={[0, 4, 4, 0]} barSize={18} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Win rate theo tháng */}
            <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-5">
              <h3 className="text-[14px] font-bold text-[#F7F9FB] mb-4">Tỷ lệ thắng theo tháng</h3>
              {winByMonth.length === 0 ? (
                <p className="text-[12px] text-[#6B7585] py-6 text-center">Chưa đủ lệnh đóng.</p>
              ) : (
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={winByMonth} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#232B36" />
                    <XAxis dataKey="month" tick={{ fill: '#6B7585', fontSize: 11 }} />
                    <YAxis domain={[0, 100]} tick={{ fill: '#6B7585', fontSize: 11 }} tickFormatter={(v) => `${v}%`} />
                    <Tooltip cursor={{ fill: '#1C232C' }} contentStyle={{ background: '#151A21', border: '1px solid #232B36', borderRadius: 8, fontSize: 12 }}
                      formatter={(val: any, _n: any, p: any) => [`${val}% (${p.payload.trades} lệnh)`, 'Win rate']} />
                    <Bar dataKey="Win rate" radius={[4, 4, 0, 0]} barSize={32}>
                      {winByMonth.map((d, i) => (
                        <Cell key={i} fill={d['Win rate'] >= 50 ? '#10B981' : '#EF4444'} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>

            {/* Conviction vs kết quả */}
            <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-5">
              <h3 className="text-[14px] font-bold text-[#F7F9FB] mb-4">Mức độ tự tin (conviction) vs tỷ lệ thắng</h3>
              {!behavior || behavior.by_conviction.length === 0 ? (
                <p className="text-[12px] text-[#6B7585] py-6 text-center">Chưa có dữ liệu conviction.</p>
              ) : (
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={behavior.by_conviction} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#232B36" />
                    <XAxis dataKey="conviction" tick={{ fill: '#6B7585', fontSize: 11 }} tickFormatter={(v) => `${v}★`} />
                    <YAxis domain={[0, 100]} tick={{ fill: '#6B7585', fontSize: 11 }} tickFormatter={(v) => `${v}%`} />
                    <Tooltip cursor={{ fill: '#1C232C' }} contentStyle={{ background: '#151A21', border: '1px solid #232B36', borderRadius: 8, fontSize: 12 }}
                      formatter={(val: any, _n: any, p: any) => [`${val}% (${p.payload.trades} lệnh)`, 'Win rate']} />
                    <Bar dataKey="win_rate" name="Win rate" fill="#2E6FF2" radius={[4, 4, 0, 0]} barSize={32} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          {/* Hiệu suất theo chiến lược nguồn */}
          {behavior && behavior.by_strategy.length > 0 && (
            <div className="bg-[#151A21] border border-[#232B36] rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#232B36]">
                <h3 className="text-[14px] font-bold text-[#F7F9FB]">Hiệu suất theo chiến lược nguồn</h3>
              </div>
              <table className="w-full text-[13px]">
                <thead>
                  <tr className="bg-[#0C0F14] text-[#6B7585] text-[11px] uppercase">
                    <th className="text-left px-5 py-2.5 font-semibold">Chiến lược</th>
                    <th className="text-right px-4 py-2.5 font-semibold">Số lệnh</th>
                    <th className="text-right px-4 py-2.5 font-semibold">Win rate</th>
                    <th className="text-right px-5 py-2.5 font-semibold">P&L TB</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#232B36] font-mono tabular-nums">
                  {behavior.by_strategy.map((s, i) => (
                    <tr key={i} className="hover:bg-[#1C232C]/30">
                      <td className="px-5 py-3 font-sans font-semibold text-[#F7F9FB]">{s.strategy}</td>
                      <td className="text-right px-4 py-3 text-[#E4E8EE]">{s.trades}</td>
                      <td className={`text-right px-4 py-3 font-semibold ${s.win_rate >= 50 ? 'text-price-up' : 'text-price-down'}`}>
                        {formatNumber(s.win_rate, 1)}%
                      </td>
                      <td className={`text-right px-5 py-3 font-semibold ${s.avg_pnl_pct >= 0 ? 'text-price-up' : 'text-price-down'}`}>
                        {s.avg_pnl_pct >= 0 ? '+' : ''}{formatNumber(s.avg_pnl_pct, 2)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Rủi ro danh mục thật (P3.3) */}
          <PortfolioRisk scope="real" portfolioId={null} />

          {/* Thống kê tâm lý (P2.9) */}
          {moods && moods.distribution.length > 0 && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-5">
                <h3 className="text-[14px] font-bold text-[#F7F9FB] mb-4 flex items-center gap-2">
                  <Brain className="w-4 h-4 text-purple-400" /> Phân bố tâm trạng
                </h3>
                <div className="space-y-2.5">
                  {(() => {
                    const total = moods.distribution.reduce((s, d) => s + d.count, 0)
                    return moods.distribution.map(d => {
                      const meta = MOODS[d.mood] || { label: d.mood, emoji: '•', color: '#94A3B8' }
                      const pct = total > 0 ? (d.count / total) * 100 : 0
                      return (
                        <div key={d.mood} className="flex items-center gap-3">
                          <span className="text-[12px] w-24 shrink-0 flex items-center gap-1 text-[#E4E8EE]">
                            <span>{meta.emoji}</span> {meta.label}
                          </span>
                          <div className="flex-1 h-3 bg-[#0C0F14] rounded-full overflow-hidden">
                            <div className="h-full rounded-full" style={{ width: `${pct}%`, background: meta.color }} />
                          </div>
                          <span className="text-[12px] font-mono text-[#97A1B0] w-16 text-right">{d.count} ({Math.round(pct)}%)</span>
                        </div>
                      )
                    })
                  })()}
                </div>
              </div>

              <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-5">
                <h3 className="text-[14px] font-bold text-[#F7F9FB] mb-4">Tỷ lệ thắng theo tâm trạng lúc vào lệnh</h3>
                {moods.by_mood.length === 0 ? (
                  <p className="text-[12px] text-[#6B7585] py-6 text-center">
                    Gắn ghi chú tâm lý vào lệnh ở mục Sổ tay để có thống kê này.
                  </p>
                ) : (
                  <table className="w-full text-[13px]">
                    <thead>
                      <tr className="text-[#6B7585] text-[11px] uppercase border-b border-[#232B36]">
                        <th className="text-left py-2 font-semibold">Tâm trạng</th>
                        <th className="text-right py-2 font-semibold">Số lệnh</th>
                        <th className="text-right py-2 font-semibold">Win rate</th>
                        <th className="text-right py-2 font-semibold">P&L TB</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#232B36] font-mono tabular-nums">
                      {moods.by_mood.map(m => {
                        const meta = MOODS[m.mood] || { label: m.mood, emoji: '•' }
                        return (
                          <tr key={m.mood}>
                            <td className="py-2.5 font-sans text-[#E4E8EE]">{meta.emoji} {meta.label}</td>
                            <td className="text-right py-2.5 text-[#E4E8EE]">{m.trades}</td>
                            <td className={`text-right py-2.5 font-semibold ${m.win_rate >= 50 ? 'text-price-up' : 'text-price-down'}`}>
                              {formatNumber(m.win_rate, 1)}%
                            </td>
                            <td className={`text-right py-2.5 font-semibold ${m.avg_pnl_pct >= 0 ? 'text-price-up' : 'text-price-down'}`}>
                              {m.avg_pnl_pct >= 0 ? '+' : ''}{formatNumber(m.avg_pnl_pct, 2)}%
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {/* Danh sách báo cáo kỳ */}
          <div className="bg-[#151A21] border border-[#232B36] rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#232B36] flex items-center gap-2">
              <Trophy className="w-4 h-4 text-[#2E6FF2]" />
              <h3 className="text-[14px] font-bold text-[#F7F9FB]">Báo cáo định kỳ</h3>
            </div>
            {reports.length === 0 ? (
              <p className="text-[12px] text-[#6B7585] px-5 py-6 text-center">
                Chưa có báo cáo kỳ. Bấm "Tạo báo cáo kỳ" để tổng hợp tháng/tuần hiện tại.
              </p>
            ) : (
              <table className="w-full text-[13px]">
                <thead>
                  <tr className="bg-[#0C0F14] text-[#6B7585] text-[11px] uppercase">
                    <th className="text-left px-5 py-2.5 font-semibold">Kỳ</th>
                    <th className="text-right px-4 py-2.5 font-semibold">Số lệnh</th>
                    <th className="text-right px-4 py-2.5 font-semibold">Win rate</th>
                    <th className="text-right px-4 py-2.5 font-semibold">P&L kỳ</th>
                    <th className="text-right px-4 py-2.5 font-semibold">vs Index</th>
                    <th className="text-left px-5 py-2.5 font-semibold">Lỗi / điểm mạnh</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#232B36]">
                  {reports.map(r => (
                    <tr key={r.id} className="hover:bg-[#1C232C]/30">
                      <td className="px-5 py-3 font-mono font-semibold text-[#F7F9FB]">
                        {r.period}
                        <span className="ml-2 text-[10px] uppercase text-[#6B7585]">{r.period_type === 'week' ? 'Tuần' : 'Tháng'}</span>
                      </td>
                      <td className="text-right px-4 py-3 font-mono text-[#E4E8EE]">{r.total_trades}</td>
                      <td className={`text-right px-4 py-3 font-mono font-semibold ${Number(r.win_rate) >= 50 ? 'text-price-up' : 'text-price-down'}`}>
                        {formatNumber(Number(r.win_rate), 1)}%
                      </td>
                      <td className={`text-right px-4 py-3 font-mono font-semibold ${Number(r.total_pnl) >= 0 ? 'text-price-up' : 'text-price-down'}`}>
                        {Number(r.total_pnl) >= 0 ? '+' : ''}{formatVND(Number(r.total_pnl), true)}
                      </td>
                      <td className={`text-right px-4 py-3 font-mono ${Number(r.vs_benchmark_pct) >= 0 ? 'text-price-up' : 'text-price-down'}`}>
                        {r.vs_benchmark_pct == null ? '—' : `${Number(r.vs_benchmark_pct) >= 0 ? '+' : ''}${formatNumber(Number(r.vs_benchmark_pct), 2)}%`}
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex flex-wrap gap-1">
                          {(r.top_mistakes || []).slice(0, 2).map(c => (
                            <span key={c} className="text-[10px] px-1.5 py-0.5 rounded bg-red-950/30 text-red-300 border border-red-900/30">{labelOf(c)}</span>
                          ))}
                          {(r.top_strengths || []).slice(0, 2).map(c => (
                            <span key={c} className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-950/30 text-emerald-300 border border-emerald-900/30">{labelOf(c)}</span>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}
    </div>
  )
}
