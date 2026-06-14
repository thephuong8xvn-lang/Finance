import React, { useState, useEffect, useMemo } from 'react'
import { supabase } from '@/lib/supabase'
import { SignalCard } from '@/components/SignalCard'
import type { SignalData } from '@/components/SignalCard'
import { Skeleton, EmptyState } from '@/components/FeedbackStates'
import { KpiCard } from '@/components/KpiCard'
import { AlertCircle, Filter, Search, Zap } from 'lucide-react'

interface StrategyData {
  id: string
  code: string
  name: string
}

export const Signals: React.FC = () => {
  const [loading, setLoading] = useState(true)
  const [signals, setSignals] = useState<SignalData[]>([])
  const [strategies, setStrategies] = useState<StrategyData[]>([])
  
  // Filter States
  const [selectedType, setSelectedType] = useState<string>('ALL')
  const [selectedStrategy, setSelectedStrategy] = useState<string>('ALL')
  const [selectedConfidence, setSelectedConfidence] = useState<string>('ALL')
  const [searchTerm, setSearchTerm] = useState<string>('')

  // 1. Fetch data from Supabase
  const fetchData = async () => {
    setLoading(true)
    try {
      // a. Tải danh sách chiến lược để bỏ vào dropdown bộ lọc
      const { data: strats, error: stratsErr } = await supabase
        .from('strategies')
        .select('id, code, name')
      if (stratsErr) throw stratsErr
      setStrategies(strats || [])

      // b. Tải danh sách tín hiệu
      const { data: sigs, error: sigsErr } = await supabase
        .from('signals')
        .select('*, strategies(name, code)')
        .order('trigger_date', { ascending: false })
        .order('created_at', { ascending: false })
      if (sigsErr) throw sigsErr
      setSignals(sigs as SignalData[] || [])
    } catch (err) {
      console.error('Lỗi tải danh sách tín hiệu:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchData()
  }, [])

  // 2. Lọc danh sách ở Client
  const filteredSignals = useMemo(() => {
    return signals.filter(sig => {
      // Lọc theo loại (buy/sell)
      if (selectedType !== 'ALL') {
        const isBuy = sig.signal_type === 'buy' || sig.signal_type === 'take_profit'
        if (selectedType === 'BUY' && !isBuy) return false
        if (selectedType === 'SELL' && isBuy) return false
      }

      // Lọc theo chiến lược (id)
      if (selectedStrategy !== 'ALL' && sig.strategy_id !== selectedStrategy) {
        return false
      }

      // Lọc theo độ tin cậy (high/medium/low)
      if (selectedConfidence !== 'ALL' && sig.confidence !== selectedConfidence.toLowerCase()) {
        return false
      }

      // Lọc theo mã cổ phiếu tìm kiếm
      if (searchTerm.trim() !== '') {
        const term = searchTerm.trim().toUpperCase()
        if (!sig.symbol.toUpperCase().includes(term)) {
          return false
        }
      }

      return true
    })
  }, [signals, selectedType, selectedStrategy, selectedConfidence, searchTerm])

  // 3. Tính toán thống kê nhanh cho KPI cards
  const stats = useMemo(() => {
    const total = filteredSignals.length
    const buyCount = filteredSignals.filter(s => s.signal_type === 'buy' || s.signal_type === 'take_profit').length
    const sellCount = filteredSignals.filter(s => s.signal_type === 'sell' || s.signal_type === 'stop_loss').length
    const highConfidenceCount = filteredSignals.filter(s => s.confidence === 'high').length

    return {
      total,
      buyCount,
      sellCount,
      highConfidencePercent: total > 0 ? Math.round((highConfidenceCount / total) * 100) : 0
    }
  }, [filteredSignals])

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-2 text-[#2E6FF2]">
          <Zap className="w-5 h-5 fill-[#2E6FF2]/10" />
          <span className="text-[11px] font-bold tracking-wider uppercase">Hệ thống phân tích tự động</span>
        </div>
        <h1 className="text-[24px] font-bold text-[#F7F9FB] tracking-tight">Tín hiệu giao dịch</h1>
        <p className="text-[13px] text-[#97A1B0]">
          Theo dõi các tín hiệu Mua/Bán kỹ thuật được phát hiện tự động sau mỗi phiên giao dịch EOD.
        </p>
      </div>

      {/* Disclaimer Banner */}
      <div className="p-4 bg-amber-950/20 border border-amber-900/30 text-amber-300 rounded-xl flex items-start gap-3 shadow-sm select-none">
        <AlertCircle className="w-5 h-5 text-amber-500 flex-shrink-0 mt-0.5" />
        <div className="text-[12.5px] leading-relaxed">
          <strong>Thông báo miễn trừ trách nhiệm:</strong> Các tín hiệu kỹ thuật ở đây được tổng hợp hoàn toàn tự động bằng thuật toán dựa trên dữ liệu lịch sử EOD và không phải là lời khuyên hay khuyến nghị đầu tư. Quyết định giao dịch cuối cùng là trách nhiệm của riêng nhà đầu tư.
        </div>
      </div>

      {/* KPI Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <KpiCard
          label="Tổng số tín hiệu lọc"
          value={loading ? '' : `${stats.total} tín hiệu`}
          subtext="Đang được kích hoạt"
          loading={loading}
        />
        <KpiCard
          label="Tín hiệu Mua"
          value={loading ? '' : `${stats.buyCount} mã`}
          subtext="Vùng giá hỗ trợ/phá vỡ"
          loading={loading}
        />
        <KpiCard
          label="Tín hiệu Bán"
          value={loading ? '' : `${stats.sellCount} mã`}
          subtext="Chốt lời/Cắt lỗ ngắn hạn"
          loading={loading}
        />
        <KpiCard
          label="Độ tin cậy cao"
          value={loading ? '' : `${stats.highConfidencePercent}%`}
          subtext="Tín hiệu có độ chính xác tốt"
          loading={loading}
        />
      </div>

      {/* Filter Bar */}
      <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        {/* Search */}
        <div className="relative w-full md:w-60">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-[#8c90a0] w-4.5 h-4.5" />
          <input
            type="text"
            placeholder="Tìm mã cổ phiếu..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full h-9 bg-[#0C0F14] border border-[#232B36] rounded-lg pl-9 pr-4 text-[13px] text-[#E4E8EE] placeholder:text-[#97A1B0]/50 outline-none focus:border-[#2E6FF2] transition-colors"
          />
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-3 w-full md:w-auto justify-start md:justify-end">
          <div className="flex items-center gap-1.5 text-[#97A1B0] text-[12px] font-semibold mr-1">
            <Filter className="w-3.5 h-3.5" />
            Lọc theo:
          </div>

          {/* Type Filter */}
          <select
            value={selectedType}
            onChange={(e) => setSelectedType(e.target.value)}
            className="h-9 bg-[#0C0F14] border border-[#232B36] text-[13px] text-[#E4E8EE] rounded-lg px-3 outline-none focus:border-[#2E6FF2] transition-colors cursor-pointer"
          >
            <option value="ALL">Tất cả loại</option>
            <option value="BUY">Chỉ MUA</option>
            <option value="SELL">Chỉ BÁN</option>
          </select>

          {/* Strategy Filter */}
          <select
            value={selectedStrategy}
            onChange={(e) => setSelectedStrategy(e.target.value)}
            className="h-9 bg-[#0C0F14] border border-[#232B36] text-[13px] text-[#E4E8EE] rounded-lg px-3 outline-none focus:border-[#2E6FF2] transition-colors cursor-pointer max-w-[200px]"
          >
            <option value="ALL">Tất cả chiến lược</option>
            {strategies.map((strat) => (
              <option key={strat.id} value={strat.id}>
                {strat.name}
              </option>
            ))}
          </select>

          {/* Confidence Filter */}
          <select
            value={selectedConfidence}
            onChange={(e) => setSelectedConfidence(e.target.value)}
            className="h-9 bg-[#0C0F14] border border-[#232B36] text-[13px] text-[#E4E8EE] rounded-lg px-3 outline-none focus:border-[#2E6FF2] transition-colors cursor-pointer"
          >
            <option value="ALL">Mọi độ tin cậy</option>
            <option value="HIGH">Tin cậy cao</option>
            <option value="MEDIUM">Tin cậy trung bình</option>
            <option value="LOW">Tin cậy thấp</option>
          </select>
        </div>
      </div>

      {/* Signals List / Cards Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <Skeleton className="h-44 w-full" />
          <Skeleton className="h-44 w-full" />
          <Skeleton className="h-44 w-full" />
          <Skeleton className="h-44 w-full" />
        </div>
      ) : filteredSignals.length === 0 ? (
        <EmptyState
          icon={Zap}
          title="Không tìm thấy tín hiệu"
          description="Hiện không có tín hiệu giao dịch nào khớp với tiêu chí tìm kiếm và bộ lọc của bạn."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 animate-in">
          {filteredSignals.map((sig) => (
            <SignalCard key={sig.id} signal={sig} />
          ))}
        </div>
      )}
    </div>
  )
}
