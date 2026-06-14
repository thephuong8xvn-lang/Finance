import React, { useState, useEffect } from 'react'
import { TrendingUp, TrendingDown, MoveRight, Activity } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { TRENDS, type Trend } from '@/lib/regimes'
import { formatNumber } from '@/lib/formatters'

interface Regime {
  date: string
  trend: Trend
  volatility: 'high' | 'low'
  regime: string
  breadth_pct: number | null
  vnindex_vs_ma200_pct: number | null
  vol_annualized_pct: number | null
  note: string | null
}

const ICON: Record<Trend, React.ComponentType<any>> = {
  up: TrendingUp, down: TrendingDown, side: MoveRight,
}

export const RegimeBanner: React.FC = () => {
  const [reg, setReg] = useState<Regime | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    (async () => {
      const { data } = await supabase
        .from('market_regimes')
        .select('*')
        .order('date', { ascending: false })
        .limit(1)
      setReg((data && data[0]) as Regime || null)
      setLoading(false)
    })()
  }, [])

  if (loading || !reg) return null
  const meta = TRENDS[reg.trend] || TRENDS.side
  const Icon = ICON[reg.trend] || MoveRight

  return (
    <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center gap-4">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-lg flex items-center justify-center shrink-0"
          style={{ background: `${meta.color}1A`, border: `1px solid ${meta.color}40` }}>
          <Icon className="w-5 h-5" style={{ color: meta.color }} />
        </div>
        <div>
          <div className="text-[10px] uppercase tracking-wider text-[#6B7585] font-semibold">Chế độ thị trường hôm nay</div>
          <div className="text-[15px] font-bold text-[#F7F9FB] flex items-center gap-2">
            {reg.regime}
            <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${meta.bg}`}>
              {reg.volatility === 'high' ? 'Vol cao' : 'Vol thấp'}
            </span>
          </div>
        </div>
      </div>

      <div className="flex-1 flex flex-wrap items-center gap-x-5 gap-y-1 text-[12px] sm:justify-end">
        <span className="text-[#97A1B0]">
          VN-Index so MA200:{' '}
          <strong className={`font-mono ${Number(reg.vnindex_vs_ma200_pct) >= 0 ? 'text-price-up' : 'text-price-down'}`}>
            {reg.vnindex_vs_ma200_pct == null ? '—' : `${Number(reg.vnindex_vs_ma200_pct) >= 0 ? '+' : ''}${formatNumber(Number(reg.vnindex_vs_ma200_pct), 1)}%`}
          </strong>
        </span>
        <span className="text-[#97A1B0]">
          Độ rộng:{' '}
          <strong className="font-mono text-[#E4E8EE]">
            {reg.breadth_pct == null ? '—' : `${formatNumber(Number(reg.breadth_pct), 0)}%`}
          </strong>
          <span className="text-[#6B7585]"> mã &gt; MA50</span>
        </span>
        <span className="text-[#97A1B0] flex items-center gap-1">
          <Activity className="w-3.5 h-3.5 text-[#6B7585]" />
          <strong className="font-mono text-[#E4E8EE]">
            {reg.vol_annualized_pct == null ? '—' : `${formatNumber(Number(reg.vol_annualized_pct), 0)}%`}
          </strong>
          <span className="text-[#6B7585]">/năm</span>
        </span>
      </div>
    </div>
  )
}
