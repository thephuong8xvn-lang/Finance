import React, { useState, useEffect } from 'react'
import { ShieldAlert, AlertTriangle, Info, Check } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { formatVND, formatNumber } from '@/lib/formatters'

interface Props {
  scope: 'real' | 'paper'
  portfolioId?: string | null
}

interface Snapshot {
  date: string
  n_positions: number
  portfolio_value: number
  window_days: number
  var_95_pct: number
  var_99_pct: number
  var_95_amount: number
  var_99_amount: number
  var_95_param_pct: number
  annualized_vol_pct: number
  max_pair_corr: number
  positions_json: any[]
  correlation_json: { symbols: string[]; matrix: number[][] }
  top_concentration_json: { sector: string; pct: number }[]
  suggestions_json: { level: string; text: string }[]
}

const corrColor = (c: number): string => {
  if (c >= 0.8) return 'bg-red-500/70'
  if (c >= 0.6) return 'bg-amber-500/60'
  if (c >= 0.3) return 'bg-[#2E6FF2]/30'
  if (c >= 0) return 'bg-emerald-500/20'
  return 'bg-emerald-500/40'
}

const SUG_ICON: Record<string, React.ComponentType<any>> = {
  warn: AlertTriangle, info: Info, ok: Check,
}
const SUG_CLS: Record<string, string> = {
  warn: 'bg-amber-950/20 border-amber-900/30 text-amber-300',
  info: 'bg-[#2E6FF2]/10 border-[#2E6FF2]/20 text-[#7AA2F7]',
  ok: 'bg-emerald-950/20 border-emerald-900/30 text-emerald-300',
}

export const PortfolioRisk: React.FC<Props> = ({ scope, portfolioId }) => {
  const [snap, setSnap] = useState<Snapshot | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    (async () => {
      setLoading(true)
      let q = supabase.from('portfolio_risk_snapshots').select('*')
        .eq('scope', scope).order('date', { ascending: false }).limit(1)
      q = portfolioId ? q.eq('portfolio_id', portfolioId) : q.is('portfolio_id', null)
      const { data } = await q
      setSnap((data && data[0]) as Snapshot || null)
      setLoading(false)
    })()
  }, [scope, portfolioId])

  if (loading) return null
  if (!snap) {
    return (
      <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-5">
        <h3 className="text-[14px] font-bold text-[#F7F9FB] flex items-center gap-2 mb-2">
          <ShieldAlert className="w-4 h-4 text-[#2E6FF2]" /> Rủi ro danh mục
        </h3>
        <p className="text-[12px] text-[#6B7585]">
          Chưa có phân tích rủi ro. Cần ≥ 2 vị thế mở và job rủi ro EOD chạy (VaR/tương quan tính trên 120 phiên).
        </p>
      </div>
    )
  }

  const syms = snap.correlation_json?.symbols || []
  const mat = snap.correlation_json?.matrix || []

  return (
    <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-5 space-y-5">
      <div className="flex items-center justify-between">
        <h3 className="text-[14px] font-bold text-[#F7F9FB] flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 text-[#2E6FF2]" /> Rủi ro danh mục
        </h3>
        <span className="text-[11px] text-[#6B7585]">{snap.n_positions} vị thế · {snap.window_days} phiên · {new Date(snap.date).toLocaleDateString('vi-VN')}</span>
      </div>

      {/* VaR + vol */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-[#0C0F14] border border-[#232B36] rounded-lg p-3">
          <div className="text-[10px] uppercase text-[#6B7585]">VaR 95% (1 phiên)</div>
          <div className="text-[16px] font-bold font-mono text-price-down mt-1">−{formatNumber(snap.var_95_pct, 2)}%</div>
          <div className="text-[11px] text-[#97A1B0]">≈ {formatVND(snap.var_95_amount, true)}</div>
        </div>
        <div className="bg-[#0C0F14] border border-[#232B36] rounded-lg p-3">
          <div className="text-[10px] uppercase text-[#6B7585]">VaR 99% (1 phiên)</div>
          <div className="text-[16px] font-bold font-mono text-price-down mt-1">−{formatNumber(snap.var_99_pct, 2)}%</div>
          <div className="text-[11px] text-[#97A1B0]">≈ {formatVND(snap.var_99_amount, true)}</div>
        </div>
        <div className="bg-[#0C0F14] border border-[#232B36] rounded-lg p-3">
          <div className="text-[10px] uppercase text-[#6B7585]">Biến động /năm</div>
          <div className="text-[16px] font-bold font-mono text-[#E4E8EE] mt-1">{formatNumber(snap.annualized_vol_pct, 1)}%</div>
          <div className="text-[11px] text-[#6B7585]">parametric VaR {formatNumber(snap.var_95_param_pct, 1)}%</div>
        </div>
        <div className="bg-[#0C0F14] border border-[#232B36] rounded-lg p-3">
          <div className="text-[10px] uppercase text-[#6B7585]">Tương quan cặp cao nhất</div>
          <div className={`text-[16px] font-bold font-mono mt-1 ${snap.max_pair_corr >= 0.8 ? 'text-amber-400' : 'text-[#E4E8EE]'}`}>
            {formatNumber(snap.max_pair_corr, 2)}
          </div>
        </div>
      </div>

      {/* Cảnh báo */}
      {snap.suggestions_json?.length > 0 && (
        <div className="space-y-1.5">
          {snap.suggestions_json.map((s, i) => {
            const Icon = SUG_ICON[s.level] || Info
            return (
              <div key={i} className={`text-[12px] px-3 py-1.5 rounded-lg border flex items-start gap-2 ${SUG_CLS[s.level] || SUG_CLS.info}`}>
                <Icon className="w-3.5 h-3.5 shrink-0 mt-0.5" /> {s.text}
              </div>
            )
          })}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Đóng góp rủi ro */}
        <div>
          <div className="text-[12px] font-semibold text-[#E4E8EE] mb-2">Đóng góp rủi ro theo vị thế</div>
          <div className="space-y-2">
            {snap.positions_json.map(p => (
              <div key={p.symbol} className="flex items-center gap-2 text-[12px]">
                <span className="w-12 font-mono font-semibold text-[#F7F9FB] shrink-0">{p.symbol}</span>
                <div className="flex-1 h-4 bg-[#0C0F14] rounded overflow-hidden">
                  <div className="h-full bg-[#2E6FF2] rounded" style={{ width: `${Math.max(p.risk_contribution_pct, 0)}%` }} />
                </div>
                <span className="w-12 text-right font-mono text-[#97A1B0]">{formatNumber(p.risk_contribution_pct, 0)}%</span>
                <span className="w-10 text-right font-mono text-[#6B7585] text-[11px]">{formatNumber(p.weight_pct, 0)}%w</span>
              </div>
            ))}
          </div>
          <div className="text-[10px] text-[#6B7585] mt-1.5">% đóng góp vào tổng rủi ro · "w" = tỷ trọng vốn</div>
        </div>

        {/* Heatmap tương quan */}
        <div>
          <div className="text-[12px] font-semibold text-[#E4E8EE] mb-2">Ma trận tương quan</div>
          <div className="overflow-x-auto">
            <table className="border-collapse text-[10px]">
              <thead>
                <tr>
                  <th className="p-1"></th>
                  {syms.map(s => <th key={s} className="p-1 font-mono text-[#97A1B0] font-semibold">{s}</th>)}
                </tr>
              </thead>
              <tbody>
                {syms.map((s, i) => (
                  <tr key={s}>
                    <td className="p-1 font-mono text-[#97A1B0] font-semibold text-right pr-2">{s}</td>
                    {syms.map((_, j) => (
                      <td key={j} className="p-0.5">
                        <div className={`w-9 h-7 rounded flex items-center justify-center font-mono text-[10px] text-[#E4E8EE] ${i === j ? 'bg-[#1C232C]' : corrColor(mat[i]?.[j] ?? 0)}`}
                          title={`${syms[i]}–${syms[j]}: ${mat[i]?.[j]}`}>
                          {i === j ? '—' : formatNumber(mat[i]?.[j] ?? 0, 2)}
                        </div>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Tập trung ngành */}
      <div>
        <div className="text-[12px] font-semibold text-[#E4E8EE] mb-2">Tập trung theo ngành</div>
        <div className="space-y-1.5">
          {snap.top_concentration_json.map(c => (
            <div key={c.sector} className="flex items-center gap-2 text-[12px]">
              <span className="w-40 truncate text-[#97A1B0] shrink-0">{c.sector}</span>
              <div className="flex-1 h-3 bg-[#0C0F14] rounded overflow-hidden">
                <div className={`h-full rounded ${c.pct > 40 ? 'bg-amber-500' : 'bg-[#2E6FF2]'}`} style={{ width: `${c.pct}%` }} />
              </div>
              <span className="w-12 text-right font-mono text-[#E4E8EE]">{formatNumber(c.pct, 0)}%</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
