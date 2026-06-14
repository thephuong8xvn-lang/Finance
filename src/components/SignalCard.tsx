import React from 'react'
import { useNavigate } from 'react-router-dom'
import { Badge } from './Badge'
import { formatPrice } from '@/lib/formatters'
import { ChevronRight } from 'lucide-react'

export interface SignalData {
  id: string
  strategy_id: string
  symbol: string
  signal_type: 'buy' | 'sell' | 'take_profit' | 'stop_loss'
  generated_at: string
  trigger_date: string
  price_at_signal: number
  suggested_stop_loss: number | null
  suggested_target: number | null
  confidence: 'high' | 'medium' | 'low'
  rationale: string
  strategies?: {
    name: string
    code: string
  }
}

interface SignalCardProps {
  signal: SignalData
}

export const SignalCard: React.FC<SignalCardProps> = ({ signal }) => {
  const navigate = useNavigate()

  const {
    symbol,
    signal_type,
    trigger_date,
    price_at_signal,
    suggested_stop_loss,
    suggested_target,
    confidence,
    rationale,
    strategies,
  } = signal

  const strategyName = strategies?.name || 'Chiến lược hệ thống'
  const isBuy = signal_type === 'buy' || signal_type === 'take_profit' // Quy về Mua hoặc Bán badge

  const handleJournalEntry = () => {
    // Navigate to order entry page, prefilling details via state
    navigate('/journal/new', {
      state: {
        prefill: {
          symbol,
          entry_date: trigger_date,
          entry_price: price_at_signal,
          planned_stop_loss: suggested_stop_loss,
          planned_target: suggested_target,
          source_signal_id: signal.id,
          source_strategy_id: signal.strategy_id,
        },
      },
    })
  }

  return (
    <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-5 hover:border-[#2E6FF2]/30 transition-all flex flex-col gap-4 animate-in">
      {/* Header section */}
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-3">
          <div className="text-[20px] font-bold text-[#F7F9FB] tracking-tight">{symbol}</div>
          <Badge variant={isBuy ? 'buy' : 'sell'}>
            {isBuy ? 'MUA' : 'BÁN'}
          </Badge>
          <span className="text-[11px] text-[#97A1B0]">
            {new Date(trigger_date).toLocaleDateString('vi-VN')}
          </span>
        </div>
        <Badge variant={confidence}>
          {confidence === 'high' ? 'Tin cậy cao' : confidence === 'medium' ? 'Tin cậy trung bình' : 'Tin cậy thấp'}
        </Badge>
      </div>

      {/* Strategy and logic */}
      <div className="text-[13px] leading-relaxed">
        <div className="text-[#97A1B0] font-semibold text-[11px] uppercase tracking-wider mb-1">Chiến lược</div>
        <div className="text-[#E4E8EE] font-medium">{strategyName}</div>
        <p className="text-[#97A1B0] mt-1 text-[13px]">{rationale}</p>
      </div>

      {/* Pricing info */}
      <div className="grid grid-cols-3 gap-2 bg-[#0C0F14] border border-[#232B36]/50 rounded-lg p-3 text-center">
        <div>
          <div className="text-[10px] uppercase text-[#6B7585]">Giá tín hiệu</div>
          <div className="text-[14px] font-semibold text-[#E4E8EE] font-mono mt-0.5">
            {formatPrice(price_at_signal)}
          </div>
        </div>
        <div>
          <div className="text-[10px] uppercase text-[#6B7585]">Mục tiêu</div>
          <div className="text-[14px] font-semibold text-price-up font-mono mt-0.5">
            {suggested_target ? formatPrice(suggested_target) : '—'}
          </div>
        </div>
        <div>
          <div className="text-[10px] uppercase text-[#6B7585]">Cắt lỗ</div>
          <div className="text-[14px] font-semibold text-price-down font-mono mt-0.5">
            {suggested_stop_loss ? formatPrice(suggested_stop_loss) : '—'}
          </div>
        </div>
      </div>

      {/* Action buttons */}
      <div className="flex items-center gap-2 mt-2 pt-2 border-t border-[#232B36]/30">
        <button
          onClick={() => navigate(`/stocks/${symbol}`)}
          className="flex-grow h-9 border border-[#232B36] hover:bg-[#1C232C] text-[#E4E8EE] rounded-lg text-[13px] font-medium transition-colors"
        >
          Phân tích mã
        </button>
        {isBuy && (
          <button
            onClick={handleJournalEntry}
            className="flex-grow h-9 bg-[#2E6FF2] hover:opacity-90 text-[#F7F9FB] rounded-lg text-[13px] font-medium transition-all flex items-center justify-center gap-1 shadow-md shadow-[#2E6FF2]/10"
          >
            Ghi nhận mua
            <ChevronRight className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  )
}

