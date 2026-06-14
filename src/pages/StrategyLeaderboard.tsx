import React, { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { Trophy, ArrowLeft, AlertTriangle, BrainCircuit } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { Skeleton, EmptyState } from '@/components/FeedbackStates'
import { formatNumber } from '@/lib/formatters'

interface ScorecardRow {
  strategy_id: string
  live_win_rate: number | null
  live_avg_return: number | null
  backtest_win_rate: number | null
  backtest_vs_live_gap: number | null
  total_signals: number
  real_user_adoption: number
  rank: number
  strategies: { name: string; code: string; status: string; owner_type: string; config_json: any } | null
}

interface MLInfo {
  oos_accuracy: number | null
  beats_baseline: boolean
  trained_to: string | null
  name: string
}

export const StrategyLeaderboard: React.FC = () => {
  const [loading, setLoading] = useState(true)
  const [rows, setRows] = useState<ScorecardRow[]>([])
  const [mlByStrategy, setMlByStrategy] = useState<Record<string, MLInfo>>({})

  useEffect(() => {
    const fetchData = async () => {
      const { data } = await supabase
        .from('strategy_scorecard')
        .select('*, strategies(name, code, status, owner_type, config_json)')
        .order('rank', { ascending: true })
      const list = (data as ScorecardRow[]) || []
      setRows(list)

      // nạp thông tin model ML cho các chiến lược nguồn ML
      const modelMap: Record<string, string> = {}  // strategy_id -> model_id
      list.forEach(r => {
        const mid = r.strategies?.config_json?.ml_model_id
        if (r.strategies?.config_json?.kind === 'ml' && mid) modelMap[r.strategy_id] = mid
      })
      const modelIds = [...new Set(Object.values(modelMap))]
      if (modelIds.length > 0) {
        const { data: models } = await supabase
          .from('ml_models')
          .select('id, name, oos_metric_json, beats_baseline, trained_to')
          .in('id', modelIds)
        const byId = Object.fromEntries((models || []).map(m => [m.id, m]))
        const info: Record<string, MLInfo> = {}
        Object.entries(modelMap).forEach(([sid, mid]) => {
          const m = byId[mid]
          if (m) info[sid] = {
            oos_accuracy: m.oos_metric_json?.accuracy ?? null,
            beats_baseline: m.beats_baseline, trained_to: m.trained_to, name: m.name,
          }
        })
        setMlByStrategy(info)
      }
      setLoading(false)
    }
    fetchData()
  }, [])

  if (loading) {
    return <div className="space-y-4"><Skeleton className="h-8 w-1/3" /><Skeleton className="h-64 w-full" /></div>
  }

  return (
    <div className="space-y-6">
      <div>
        <Link to="/strategies" className="text-[12px] text-[#97A1B0] hover:text-[#2E6FF2] flex items-center gap-1 mb-2">
          <ArrowLeft className="w-3.5 h-3.5" /> Thư viện chiến lược
        </Link>
        <h1 className="text-[24px] font-bold text-[#F7F9FB] tracking-tight flex items-center gap-2">
          <Trophy className="w-6 h-6 text-[#EAB308]" /> Bảng xếp hạng chiến lược
        </h1>
        <p className="text-[13px] text-[#97A1B0]">
          Xếp theo hiệu suất <strong className="text-[#E4E8EE]">THỰC TẾ</strong> của tín hiệu (return trung bình sau 10 phiên),
          không chỉ theo backtest. Gap lớn giữa backtest và thực tế = cảnh báo overfit.
        </p>
      </div>

      {rows.length === 0 ? (
        <EmptyState icon={Trophy} title="Chưa có dữ liệu xếp hạng"
          description="Bảng xếp hạng được tính sau khi job EOD đánh giá hiệu suất tín hiệu (cần tín hiệu đủ 10 phiên tuổi)." />
      ) : (
        <div className="bg-[#151A21] border border-[#232B36] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead>
                <tr className="bg-[#0C0F14] text-[#6B7585] text-[11px] uppercase">
                  <th className="text-left px-5 py-3 font-semibold">#</th>
                  <th className="text-left px-4 py-3 font-semibold">Chiến lược</th>
                  <th className="text-right px-4 py-3 font-semibold">Return TB/10 phiên</th>
                  <th className="text-right px-4 py-3 font-semibold">Win rate thực tế</th>
                  <th className="text-right px-4 py-3 font-semibold">Win rate backtest</th>
                  <th className="text-right px-4 py-3 font-semibold">Gap BT−Live</th>
                  <th className="text-right px-4 py-3 font-semibold">Tín hiệu</th>
                  <th className="text-right px-5 py-3 font-semibold">Lệnh thật</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#232B36] font-mono tabular-nums">
                {rows.map((r) => {
                  const gapWarn = r.backtest_vs_live_gap != null && Number(r.backtest_vs_live_gap) > 15
                  const ret = r.live_avg_return != null ? Number(r.live_avg_return) : null
                  const ml = mlByStrategy[r.strategy_id]
                  // drift ML: win rate thực tế lệch dưới độ chính xác OOS đáng kể
                  const oosPct = ml?.oos_accuracy != null ? ml.oos_accuracy * 100 : null
                  const driftWarn = ml && oosPct != null && r.live_win_rate != null
                    && (oosPct - Number(r.live_win_rate)) > 10
                  return (
                    <tr key={r.strategy_id} className="hover:bg-[#1C232C]/30 transition-colors">
                      <td className="px-5 py-3.5 font-bold text-[#F7F9FB]">
                        {r.rank === 1 ? '🥇' : r.rank === 2 ? '🥈' : r.rank === 3 ? '🥉' : r.rank}
                      </td>
                      <td className="px-4 py-3.5 font-sans">
                        <div className="font-semibold text-[#E4E8EE] flex items-center gap-1.5">
                          {r.strategies?.name || '—'}
                          {ml && (
                            <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-purple-500/15 text-purple-300 border border-purple-500/30 flex items-center gap-0.5">
                              <BrainCircuit className="w-2.5 h-2.5" /> ML
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#6B7585]">{r.strategies?.code}{r.strategies?.owner_type === 'user' ? ' · người dùng' : ' · hệ thống'}</div>
                        {ml && (
                          <div className="text-[10px] text-[#6B7585] mt-0.5">
                            OOS acc {oosPct != null ? `${formatNumber(oosPct, 0)}%` : '—'}
                            {ml.trained_to ? ` · train ${ml.trained_to}` : ''}
                            {driftWarn && <span className="text-amber-400 font-semibold"> · ⚠ drift: thực tế kém OOS {formatNumber(oosPct! - Number(r.live_win_rate), 0)} điểm</span>}
                          </div>
                        )}
                      </td>
                      <td className={`text-right px-4 py-3.5 font-bold ${ret == null ? 'text-[#6B7585]' : ret >= 0 ? 'text-price-up' : 'text-price-down'}`}>
                        {ret != null ? `${ret >= 0 ? '+' : ''}${formatNumber(ret, 2)}%` : '—'}
                      </td>
                      <td className="text-right px-4 py-3.5 text-[#E4E8EE]">
                        {r.live_win_rate != null ? `${formatNumber(Number(r.live_win_rate), 1)}%` : '—'}
                      </td>
                      <td className="text-right px-4 py-3.5 text-[#97A1B0]">
                        {r.backtest_win_rate != null ? `${formatNumber(Number(r.backtest_win_rate), 1)}%` : '—'}
                      </td>
                      <td className="text-right px-4 py-3.5">
                        {r.backtest_vs_live_gap != null ? (
                          <span className={`inline-flex items-center gap-1 ${gapWarn ? 'text-amber-400 font-bold' : 'text-[#97A1B0]'}`}>
                            {gapWarn && <AlertTriangle className="w-3.5 h-3.5" />}
                            {Number(r.backtest_vs_live_gap) > 0 ? '+' : ''}{formatNumber(Number(r.backtest_vs_live_gap), 1)}
                          </span>
                        ) : '—'}
                      </td>
                      <td className="text-right px-4 py-3.5 text-[#E4E8EE]">{r.total_signals}</td>
                      <td className="text-right px-5 py-3.5 text-[#E4E8EE]">{r.real_user_adoption}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <div className="px-5 py-3 border-t border-[#232B36] text-[11px] text-[#6B7585]">
            ⚠ Gap &gt; 15 điểm % (backtest đẹp hơn thực tế nhiều) → nghi overfit, cân nhắc trước khi theo tín hiệu.
          </div>
        </div>
      )}
    </div>
  )
}
