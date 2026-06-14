import React from 'react'
import { Database } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

interface SkeletonProps {
  className?: string
  variant?: 'text' | 'rect' | 'circle'
}

export const Skeleton: React.FC<SkeletonProps> = ({ className = '', variant = 'rect' }) => {
  let style = 'bg-[#1C232C] animate-pulse'
  
  if (variant === 'text') {
    style += ' h-4 w-full rounded'
  } else if (variant === 'circle') {
    style += ' rounded-full'
  } else {
    style += ' rounded-lg'
  }

  return <div className={`${style} ${className}`} />
}

interface EmptyStateProps {
  icon?: LucideIcon
  title?: string
  description?: string
  action?: React.ReactNode
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon: Icon = Database,
  title = 'Không có dữ liệu',
  description = 'Hệ thống hiện không tìm thấy dữ liệu phù hợp với bộ lọc này.',
  action,
}) => {
  return (
    <div className="flex flex-col items-center justify-center p-8 text-center bg-[#151A21] border border-[#232B36] rounded-xl max-w-[480px] mx-auto my-6 animate-in">
      <div className="w-14 h-14 rounded-full bg-[#1C232C] border border-[#232B36] flex items-center justify-center text-[#97A1B0] mb-4">
        <Icon className="w-6 h-6" />
      </div>
      <h3 className="text-[16px] font-bold text-[#E4E8EE] mb-2">{title}</h3>
      <p className="text-[13px] text-[#97A1B0] leading-relaxed mb-4">{description}</p>
      {action && <div>{action}</div>}
    </div>
  )
}

