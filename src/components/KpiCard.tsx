import React from 'react'
import { formatPct } from '@/lib/formatters'

interface KpiCardProps {
  label: string
  value: string | number
  delta?: number
  deltaLabel?: string
  subtext?: string
  loading?: boolean
}

export const KpiCard: React.FC<KpiCardProps> = ({
  label,
  value,
  delta,
  deltaLabel,
  subtext,
  loading = false,
}) => {
  if (loading) {
    return (
      <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-5 space-y-3">
        <div className="h-4 w-24 bg-[#1C232C] rounded animate-pulse"></div>
        <div className="h-8 w-36 bg-[#1C232C] rounded animate-pulse"></div>
        <div className="h-3 w-32 bg-[#1C232C] rounded animate-pulse"></div>
      </div>
    )
  }

  // Determine trend color and arrow
  let deltaColor = 'text-[#97A1B0]'
  let arrow = ''
  
  if (delta !== undefined) {
    if (delta > 0) {
      deltaColor = 'text-price-up'
      arrow = '▲'
    } else if (delta < 0) {
      deltaColor = 'text-price-down'
      arrow = '▼'
    }
  }

  return (
    <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-5 hover:border-[#2E6FF2]/30 transition-all select-none">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#97A1B0]">{label}</p>
      
      <div className="flex items-baseline gap-2 mt-2">
        <span className="text-[24px] font-bold tracking-tight text-[#E4E8EE] tabular-nums">
          {value}
        </span>
        
        {delta !== undefined && (
          <span className={`text-[12px] font-mono font-semibold flex items-center gap-0.5 ${deltaColor}`}>
            {arrow && <span className="text-[10px]">{arrow}</span>}
            <span>{formatPct(delta)}</span>
            {deltaLabel && <span className="text-[10px] text-[#97A1B0] ml-1">{deltaLabel}</span>}
          </span>
        )}
      </div>

      {subtext && <p className="text-[11px] text-[#97A1B0] mt-1">{subtext}</p>}
    </div>
  )
}
