import React from 'react'

export type BadgeVariant = 'buy' | 'sell' | 'high' | 'medium' | 'low' | 'draft' | 'validated' | 'live' | 'retired' | 'default'

interface BadgeProps {
  variant?: BadgeVariant
  children: React.ReactNode
  className?: string
}

export const Badge: React.FC<BadgeProps> = ({ variant = 'default', children, className = '' }) => {
  // Base styling for badges
  let baseStyle = 'inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-semibold border'
  
  switch (variant) {
    case 'buy':
      // Tín hiệu MUA: bg-green-50 text-green-700 border-green-100 ở light, map sang dark mode phù hợp
      baseStyle += ' bg-emerald-500/10 text-price-up border-emerald-500/20'
      break
    case 'sell':
      // Tín hiệu BÁN: bg-red-50 text-red-700
      baseStyle += ' bg-red-500/10 text-price-down border-red-500/20'
      break
    case 'high':
      baseStyle = 'inline-flex items-center gap-1.5 text-price-up font-semibold text-[11px]'
      return (
        <span className={`${baseStyle} ${className}`}>
          <span className="w-2 h-2 rounded-full bg-price-up"></span>
          {children}
        </span>
      )
    case 'medium':
      baseStyle = 'inline-flex items-center gap-1.5 text-price-ref font-semibold text-[11px]'
      return (
        <span className={`${baseStyle} ${className}`}>
          <span className="w-2 h-2 rounded-full bg-price-ref"></span>
          {children}
        </span>
      )
    case 'low':
      baseStyle = 'inline-flex items-center gap-1.5 text-brand-text-secondary font-semibold text-[11px]'
      return (
        <span className={`${baseStyle} ${className}`}>
          <span className="w-2 h-2 rounded-full bg-brand-text-secondary"></span>
          {children}
        </span>
      )
    case 'draft':
      baseStyle += ' bg-brand-bg-hover text-brand-text-secondary border-brand-border'
      break
    case 'validated':
      baseStyle += ' bg-blue-500/10 text-blue-400 border-blue-500/20'
      break
    case 'live':
      baseStyle += ' bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
      break
    case 'retired':
      baseStyle += ' bg-red-500/10 text-red-400 border-red-500/20'
      break
    default:
      baseStyle += ' bg-[#1C232C] text-[#97A1B0] border-[#232B36]'
      break
  }

  return (
    <span className={`${baseStyle} ${className}`}>
      {children}
    </span>
  )
}
