import React, { useState, useEffect } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/context/AuthContext'
import { PriceTag } from '@/components/PriceTag'
import { Skeleton, EmptyState } from '@/components/FeedbackStates'
import { TradingViewWidget } from '@/components/TradingViewWidget'
import { SignalCard } from '@/components/SignalCard'
import { formatNumber, formatVolume, formatVND } from '@/lib/formatters'
import { Search } from 'lucide-react'

interface SymbolDetail {
  symbol: string
  company_name: string | null
  exchange_code: string
  listed_date: string | null
  outstanding_shares: number | null
  foreign_room_pct: number | null
  tv_symbol: string | null
}

interface PriceState {
  close: number
  open: number
  high: number
  low: number
  volume: number
  value: number
  ref: number
  ceil: number
  floor: number
  change: number
  changePct: number
  date: string
}

export const StockDetail: React.FC = () => {
  const { symbol } = useParams<{ symbol: string }>()
  const { user } = useAuth()
  const navigate = useNavigate()

  const [loading, setLoading] = useState(true)
  const [symDetail, setSymDetail] = useState<SymbolDetail | null>(null)
  const [priceState, setPriceState] = useState<PriceState | null>(null)
  const [indicators, setIndicators] = useState<{ [code: string]: number }>({})
  const [signals, setSignals] = useState<any[]>([])
  const [fundamentals, setFundamentals] = useState<any[]>([])
  const [foreignTrades, setForeignTrades] = useState<any[]>([])
  const [isWatched, setIsWatched] = useState(false)
  const [activeTab, setActiveTab] = useState<'chart' | 'indicators' | 'fundamentals' | 'signals' | 'foreign'>('chart')

  const fetchData = async () => {
    if (!symbol) return
    setLoading(true)
    try {
      // a. Tải thông tin chung symbol
      const { data: sym, error: symError } = await supabase
        .from('symbols')
        .select('symbol, company_name, exchange_code, listed_date, outstanding_shares, foreign_room_pct, tv_symbol')
        .eq('symbol', symbol)
        .single()

      if (symError) throw symError
      setSymDetail(sym as SymbolDetail)

      // b. Lấy biên độ sàn
      const { data: ex } = await supabase
        .from('exchanges')
        .select('price_limit_pct')
        .eq('code', sym.exchange_code)
        .single()
      const limitPct = ex ? Number(ex.price_limit_pct) : 7

      // c. Tải 2 phiên giá gần nhất từ price_history
      const { data: prices, error: priceError } = await supabase
        .from('price_history')
        .select('*')
        .eq('symbol', symbol)
        .order('date', { ascending: false })
        .limit(2)

      if (priceError) throw priceError

      if (prices && prices.length > 0) {
        const latest = prices[0]
        const prev = prices[1]

        const close = Number(latest.close || 0)
        const ref = prev?.close ? Number(prev.close) : Number(latest.open || 0)
        const ceil = Math.floor(ref * (1 + limitPct / 100) * 100) / 100
        const floor = Math.ceil(ref * (1 - limitPct / 100) * 100) / 100
        const change = close - ref
        const changePct = ref > 0 ? (change / ref) * 100 : 0

        setPriceState({
          close,
          open: Number(latest.open || 0),
          high: Number(latest.high || 0),
          low: Number(latest.low || 0),
          volume: Number(latest.volume || 0),
          value: Number(latest.value || 0),
          ref,
          ceil,
          floor,
          change,
          changePct,
          date: latest.date,
        })
      }

      // d. Tải chỉ báo kỹ thuật mới nhất
      const { data: indDates } = await supabase
        .from('indicators')
        .select('date')
        .eq('symbol', symbol)
        .order('date', { ascending: false })
        .limit(1)

      if (indDates && indDates.length > 0) {
        const latestIndDate = indDates[0].date
        const { data: indData } = await supabase
          .from('indicators')
          .select('indicator_code, value')
          .eq('symbol', symbol)
          .eq('date', latestIndDate)

        if (indData) {
          const parsed = indData.reduce((acc, curr) => {
            acc[curr.indicator_code] = Number(curr.value)
            return acc
          }, {} as { [key: string]: number })
          setIndicators(parsed)
        }
      }

      // e. Tải lịch sử tín hiệu
      const { data: sigs } = await supabase
        .from('signals')
        .select('*, strategies(name, code)')
        .eq('symbol', symbol)
        .order('trigger_date', { ascending: false })
      setSignals(sigs || [])

      // e2. Tải chỉ số cơ bản theo quý (P2.2)
      const { data: funda } = await supabase
        .from('fundamentals')
        .select('*')
        .eq('symbol', symbol)
        .eq('period_type', 'quarter')
        .order('period', { ascending: false })
        .limit(8)
      setFundamentals(funda || [])

      // e3. Tải giao dịch khối ngoại 20 phiên gần nhất (P2.2)
      const { data: foreign } = await supabase
        .from('foreign_trading')
        .select('*')
        .eq('symbol', symbol)
        .order('date', { ascending: false })
        .limit(20)
      setForeignTrades(foreign || [])

      // f. Tải trạng thái Watchlist
      if (user) {
        const { data: watch } = await supabase
          .from('watchlist')
          .select('id')
          .eq('user_id', user.id)
          .eq('symbol', symbol)
          .maybeSingle()
        setIsWatched(!!watch)
      }
    } catch (err) {
      console.error('Lỗi tải chi tiết mã cổ phiếu:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchData()
  }, [symbol, user])

  // Toggle Watchlist
  const handleToggleWatchlist = async () => {
    if (!user || !symbol) return
    try {
      if (isWatched) {
        await supabase
          .from('watchlist')
          .delete()
          .eq('user_id', user.id)
          .eq('symbol', symbol)
        setIsWatched(false)
      } else {
        await supabase
          .from('watchlist')
          .insert({ user_id: user.id, symbol })
        setIsWatched(true)
      }
    } catch (err) {
      console.error('Lỗi toggle watchlist:', err)
    }
  }

  // Phân tích chỉ báo để diễn giải
  const rsi = indicators['RSI14']
  let rsiVerdict = 'Không có dữ liệu'
  let rsiColor = 'text-[#97A1B0]'
  if (rsi !== undefined) {
    if (rsi > 70) {
      rsiVerdict = 'Quá mua (Rủi ro đảo chiều giảm)'
      rsiColor = 'text-price-down font-semibold'
    } else if (rsi < 30) {
      rsiVerdict = 'Quá bán (Khả năng đảo chiều tăng)'
      rsiColor = 'text-price-up font-semibold'
    } else {
      rsiVerdict = 'Trung lập'
      rsiColor = 'text-[#E4E8EE]'
    }
  }

  const ma20 = indicators['MA20']
  const closePrice = priceState?.close || 0
  let trendMA20 = 'Không có dữ liệu'
  if (ma20 !== undefined && closePrice > 0) {
    trendMA20 = closePrice > ma20 ? 'Nằm trên MA20 (Xu hướng ngắn hạn Tăng)' : 'Nằm dưới MA20 (Xu hướng ngắn hạn Giảm)'
  }

  const macd = indicators['MACD']
  const macdSignal = indicators['MACD_SIGNAL']
  let trendMACD = 'Không có dữ liệu'
  if (macd !== undefined && macdSignal !== undefined) {
    trendMACD = macd > macdSignal ? 'MACD nằm trên đường tín hiệu (Tín hiệu Tăng)' : 'MACD nằm dưới đường tín hiệu (Tín hiệu Giảm)'
  }

  // Cờ cảnh báo
  const isCeilStreak = indicators['CE'] === 1
  const isFloorStreak = indicators['FL'] === 1
  const isLowLiq = indicators['LOW_LIQ'] === 1

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-6 space-y-4">
          <Skeleton className="h-8 w-1/3" />
          <Skeleton className="h-6 w-1/4" />
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mt-6">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        </div>
        <Skeleton className="h-[520px] w-full" />
      </div>
    )
  }

  if (!symDetail) {
    return (
      <EmptyState
        icon={Search}
        title="Không tìm thấy thông tin cổ phiếu"
        description="Mã cổ phiếu này không tồn tại hoặc đã bị hủy niêm yết khỏi hệ thống."
        action={
          <Link to="/market" className="px-4 py-2 bg-[#2E6FF2] hover:opacity-90 rounded-lg text-[13px] font-semibold text-white">
            Về bảng giá
          </Link>
        }
      />
    )
  }

  const marketCap = symDetail.outstanding_shares && priceState?.close
    ? (symDetail.outstanding_shares * priceState.close * 1000)
    : null

  return (
    <div className="space-y-6">
      {/* 1. Header & General Info Grid */}
      <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-6 flex flex-col gap-6">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
          {/* Symbol Title & Name */}
          <div className="space-y-1">
            <div className="flex items-center gap-3">
              <Link to="/market" className="text-[#97A1B0] hover:text-[#2E6FF2] flex items-center">
                <span className="material-symbols-outlined text-[20px]">arrow_back</span>
              </Link>
              <h1 className="text-[28px] font-bold text-[#F7F9FB] tracking-tight">{symDetail.symbol}</h1>
              <span className="text-[11px] font-semibold px-2 py-0.5 bg-[#1C232C] border border-[#232B36] text-[#97A1B0] rounded">
                {symDetail.exchange_code}
              </span>
            </div>
            <p className="text-[14px] text-[#97A1B0]">{symDetail.company_name}</p>
          </div>

          {/* Action buttons */}
          <div className="flex items-center gap-2">
            <button
              onClick={handleToggleWatchlist}
              className={`h-9 px-3 rounded-lg border text-[13px] font-medium flex items-center gap-1.5 transition-colors ${
                isWatched
                  ? 'bg-yellow-500/10 text-yellow-500 border-yellow-500/20 hover:bg-yellow-500/20'
                  : 'border-[#232B36] hover:bg-[#1C232C] text-[#E4E8EE]'
              }`}
            >
              <span className="material-symbols-outlined text-[18px]" style={{ fontVariationSettings: isWatched ? "'FILL' 1" : undefined }}>
                star
              </span>
              {isWatched ? 'Đang theo dõi' : 'Theo dõi'}
            </button>
            <button
              onClick={() => navigate('/alerts', { state: { prefillSymbol: symDetail.symbol } })}
              className="h-9 px-3 border border-[#232B36] hover:bg-[#1C232C] text-[#E4E8EE] rounded-lg text-[13px] font-medium flex items-center gap-1.5 transition-colors"
            >
              <span className="material-symbols-outlined text-[18px]">bell</span>
              Cảnh báo
            </button>
          </div>
        </div>

        {/* Price Tag & Core Indicators Grid */}
        <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-6 pt-4 border-t border-[#232B36]/50">
          {priceState && (
            <div className="flex items-baseline gap-4">
              <span className="text-[32px] font-bold tracking-tight">
                <PriceTag
                  price={priceState.close}
                  change={priceState.change}
                  changePct={priceState.changePct}
                  ceilPrice={priceState.ceil}
                  floorPrice={priceState.floor}
                  refPrice={priceState.ref}
                />
              </span>
              <span className="text-[11px] text-[#6B7585] tabular-nums">
                Cập nhật: {new Date(priceState.date).toLocaleDateString('vi-VN')}
              </span>
            </div>
          )}

          {priceState && (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-4 w-full lg:w-auto">
              <div className="bg-[#0C0F14] border border-[#232B36]/30 rounded-lg p-2.5 text-center">
                <div className="text-[10px] uppercase text-[#6B7585]">Tham chiếu</div>
                <div className="text-[14px] font-bold text-price-ref font-mono mt-0.5">{formatNumber(priceState.ref, 2)}</div>
              </div>
              <div className="bg-[#0C0F14] border border-[#232B36]/30 rounded-lg p-2.5 text-center">
                <div className="text-[10px] uppercase text-[#6B7585]">Trần</div>
                <div className="text-[14px] font-bold text-price-ceil font-mono mt-0.5">{formatNumber(priceState.ceil, 2)}</div>
              </div>
              <div className="bg-[#0C0F14] border border-[#232B36]/30 rounded-lg p-2.5 text-center">
                <div className="text-[10px] uppercase text-[#6B7585]">Sàn</div>
                <div className="text-[14px] font-bold text-price-floor font-mono mt-0.5">{formatNumber(priceState.floor, 2)}</div>
              </div>
              <div className="bg-[#0C0F14] border border-[#232B36]/30 rounded-lg p-2.5 text-center">
                <div className="text-[10px] uppercase text-[#6B7585]">Khối lượng</div>
                <div className="text-[14px] font-bold text-[#E4E8EE] font-mono mt-0.5">{formatVolume(priceState.volume)}</div>
              </div>
              <div className="bg-[#0C0F14] border border-[#232B36]/30 rounded-lg p-2.5 text-center">
                <div className="text-[10px] uppercase text-[#6B7585]">GTGD (Tỷ)</div>
                <div className="text-[14px] font-bold text-[#E4E8EE] font-mono mt-0.5">{formatNumber(priceState.value, 1)}</div>
              </div>
            </div>
          )}
        </div>

        {/* Additional Stats */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-[13px] bg-[#0C0F14]/40 border border-[#232B36]/50 rounded-lg p-4">
          <div>
            <span className="text-[#97A1B0]">Vốn hóa thị trường:</span>
            <span className="font-semibold text-[#E4E8EE] ml-2">
              {marketCap ? formatVND(marketCap, true) : '—'}
            </span>
          </div>
          <div>
            <span className="text-[#97A1B0]">CP lưu hành:</span>
            <span className="font-semibold text-[#E4E8EE] ml-2">
              {symDetail.outstanding_shares ? formatNumber(symDetail.outstanding_shares) : '—'}
            </span>
          </div>
          <div>
            <span className="text-[#97A1B0]">Room ngoại còn lại:</span>
            <span className="font-semibold text-[#E4E8EE] ml-2">
              {symDetail.foreign_room_pct ? `${formatNumber(symDetail.foreign_room_pct, 2)}%` : '—'}
            </span>
          </div>
        </div>
      </div>

      {/* 2. Navigation Tabs */}
      <div className="border-b border-[#232B36] flex gap-4 overflow-x-auto">
        {(['chart', 'indicators', 'fundamentals', 'signals', 'foreign'] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`px-4 py-2.5 text-[14px] font-medium border-b-2 transition-all relative top-[1px] whitespace-nowrap ${
              activeTab === tab
                ? 'border-[#2E6FF2] text-[#2E6FF2] font-semibold'
                : 'border-transparent text-[#97A1B0] hover:text-[#E4E8EE]'
            }`}
          >
            {tab === 'chart' ? 'Biểu đồ kỹ thuật'
              : tab === 'indicators' ? 'Chỉ báo'
              : tab === 'fundamentals' ? 'Cơ bản'
              : tab === 'signals' ? 'Lịch sử tín hiệu'
              : 'Khối ngoại'}
          </button>
        ))}
      </div>

      {/* 3. Tab Workspaces */}
      <div className="space-y-6">
        {/* Tab Chart */}
        {activeTab === 'chart' && symDetail.tv_symbol && (
          <div className="animate-in">
            <TradingViewWidget symbol={symDetail.tv_symbol} theme="dark" />
          </div>
        )}

        {/* Tab Indicators */}
        {activeTab === 'indicators' && (
          <div className="space-y-6 animate-in">
            {/* Banner Cảnh báo cờ CE / FL / LOW_LIQ */}
            {(isCeilStreak || isFloorStreak || isLowLiq) && (
              <div className="space-y-2">
                {isCeilStreak && (
                  <div className="p-3 bg-purple-950/20 border border-purple-900/30 text-purple-300 text-[13px] rounded-lg flex items-center gap-2">
                    <span className="material-symbols-outlined text-[20px] text-[#C084FC]">warning</span>
                    <span><strong>Cảnh báo CE Streak:</strong> Mã cổ phiếu đang tăng trần liên tiếp. Tín hiệu mua kỹ thuật có rủi ro đu đỉnh rất cao.</span>
                  </div>
                )}
                {isFloorStreak && (
                  <div className="p-3 bg-cyan-950/20 border border-cyan-900/30 text-cyan-300 text-[13px] rounded-lg flex items-center gap-2">
                    <span className="material-symbols-outlined text-[20px] text-[#22D3EE]">warning</span>
                    <span><strong>Cảnh báo FL Streak:</strong> Mã cổ phiếu đang giảm sàn liên tiếp. Hạn chế bắt đáy khi chưa có tín hiệu tạo đáy rõ ràng.</span>
                  </div>
                )}
                {isLowLiq && (
                  <div className="p-3 bg-amber-950/20 border border-amber-900/30 text-amber-300 text-[13px] rounded-lg flex items-center gap-2">
                    <span className="material-symbols-outlined text-[20px] text-amber-500">warning</span>
                    <span><strong>Cảnh báo Thanh khoản thấp:</strong> Giá trị giao dịch trung bình nhỏ hơn 1 tỷ đồng/phiên. Tín hiệu chỉ báo dễ bị nhiễu và khó mua/bán với khối lượng lớn.</span>
                  </div>
                )}
              </div>
            )}

            {/* Bảng giá trị chỉ báo */}
            <div className="bg-[#151A21] border border-[#232B36] rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-[#232B36]">
                <h3 className="text-[16px] font-bold text-[#F7F9FB]">Các chỉ báo kỹ thuật cốt lõi</h3>
                <p className="text-[12px] text-[#97A1B0]">Tính toán dựa trên giá đóng cửa điều chỉnh (adjusted close) phiên mới nhất.</p>
              </div>

              <div className="divide-y divide-[#232B36] text-[13px]">
                {/* RSI14 */}
                <div className="grid grid-cols-1 md:grid-cols-3 px-5 py-3.5 items-center gap-4 hover:bg-[#1C232C]/30 transition-colors">
                  <div className="font-bold text-[#E4E8EE]">RSI (14)</div>
                  <div className="font-mono text-[#E4E8EE]">{rsi !== undefined ? formatNumber(rsi, 2) : '—'}</div>
                  <div className={rsiColor}>{rsiVerdict}</div>
                </div>

                {/* MA lines */}
                <div className="grid grid-cols-1 md:grid-cols-3 px-5 py-3.5 items-center gap-4 hover:bg-[#1C232C]/30 transition-colors">
                  <div className="font-bold text-[#E4E8EE]">Đường trung bình động MA</div>
                  <div className="font-mono space-y-1 text-[#E4E8EE]">
                    <div>MA20: {indicators['MA20'] ? formatNumber(indicators['MA20'], 2) : '—'}</div>
                    <div>MA50: {indicators['MA50'] ? formatNumber(indicators['MA50'], 2) : '—'}</div>
                    <div>MA200: {indicators['MA200'] ? formatNumber(indicators['MA200'], 2) : '—'}</div>
                  </div>
                  <div className="text-[#E4E8EE]">{trendMA20}</div>
                </div>

                {/* MACD */}
                <div className="grid grid-cols-1 md:grid-cols-3 px-5 py-3.5 items-center gap-4 hover:bg-[#1C232C]/30 transition-colors">
                  <div className="font-bold text-[#E4E8EE]">MACD (12, 26, 9)</div>
                  <div className="font-mono space-y-1 text-[#E4E8EE]">
                    <div>MACD: {indicators['MACD'] ? formatNumber(indicators['MACD'], 2) : '—'}</div>
                    <div>Signal: {indicators['MACD_SIGNAL'] ? formatNumber(indicators['MACD_SIGNAL'], 2) : '—'}</div>
                    <div>Hist: {indicators['MACD_HIST'] ? formatNumber(indicators['MACD_HIST'], 2) : '—'}</div>
                  </div>
                  <div className="text-[#E4E8EE]">{trendMACD}</div>
                </div>

                {/* Bollinger Bands */}
                <div className="grid grid-cols-1 md:grid-cols-3 px-5 py-3.5 items-center gap-4 hover:bg-[#1C232C]/30 transition-colors">
                  <div className="font-bold text-[#E4E8EE]">Dải Bollinger Bands (20, 2)</div>
                  <div className="font-mono space-y-1 text-[#E4E8EE]">
                    <div>Upper: {indicators['BB_UPPER'] ? formatNumber(indicators['BB_UPPER'], 2) : '—'}</div>
                    <div>Mid (MA20): {indicators['BB_MID'] ? formatNumber(indicators['BB_MID'], 2) : '—'}</div>
                    <div>Lower: {indicators['BB_LOWER'] ? formatNumber(indicators['BB_LOWER'], 2) : '—'}</div>
                  </div>
                  <div className="text-[#97A1B0]">
                    {indicators['BB_UPPER'] && closePrice >= indicators['BB_UPPER'] * 0.98 && (
                      <span className="text-price-ceil font-medium">Giá đang tiếp cận dải trên (quá mua)</span>
                    )}
                    {indicators['BB_LOWER'] && closePrice <= indicators['BB_LOWER'] * 1.02 && (
                      <span className="text-price-floor font-medium">Giá đang tiếp cận dải dưới (quá bán)</span>
                    )}
                    {(!indicators['BB_UPPER'] || (closePrice < indicators['BB_UPPER'] * 0.98 && closePrice > indicators['BB_LOWER'] * 1.02)) && (
                      <span>Vùng giá an toàn</span>
                    )}
                  </div>
                </div>

                {/* VOL_MA20 */}
                <div className="grid grid-cols-1 md:grid-cols-3 px-5 py-3.5 items-center gap-4 hover:bg-[#1C232C]/30 transition-colors">
                  <div className="font-bold text-[#E4E8EE]">Khối lượng TB 20 phiên (VOL MA20)</div>
                  <div className="font-mono text-[#E4E8EE]">
                    {indicators['VOL_MA20'] ? formatVolume(indicators['VOL_MA20']) : '—'}
                  </div>
                  <div className="text-[#97A1B0]">
                    {priceState && indicators['VOL_MA20'] && priceState.volume >= indicators['VOL_MA20'] * 2 && (
                      <span className="text-price-up font-bold">Đột biến khối lượng (&gt;2x TB)</span>
                    )}
                    {priceState && indicators['VOL_MA20'] && priceState.volume >= indicators['VOL_MA20'] * 1.2 && (
                      <span className="text-price-up font-semibold">Khối lượng tăng mạnh (&gt;1.2x TB)</span>
                    )}
                    {(!priceState || !indicators['VOL_MA20'] || priceState.volume < indicators['VOL_MA20'] * 1.2) && (
                      <span>Khối lượng ở mức trung bình</span>
                    )}
                  </div>
                </div>

                {/* ATR14 */}
                <div className="grid grid-cols-1 md:grid-cols-3 px-5 py-3.5 items-center gap-4 hover:bg-[#1C232C]/30 transition-colors">
                  <div className="font-bold text-[#E4E8EE]">Biên độ thực tế TB 14 phiên (ATR14)</div>
                  <div className="font-mono text-[#E4E8EE]">{indicators['ATR14'] ? formatNumber(indicators['ATR14'], 2) : '—'}</div>
                  <div className="text-[#97A1B0]">
                    Dùng để đặt khoảng cắt lỗ động (gợi ý cắt lỗ: {closePrice > 0 && indicators['ATR14'] ? formatNumber(closePrice - 2 * indicators['ATR14'], 2) : '—'})
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Tab Fundamentals (P2.2) */}
        {activeTab === 'fundamentals' && (
          <div className="space-y-6 animate-in">
            {fundamentals.length === 0 ? (
              <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-8 text-center text-[#97A1B0] max-w-[480px] mx-auto my-6">
                <span className="material-symbols-outlined text-4xl mb-2 text-[#2E6FF2]">account_balance</span>
                <h3 className="text-[16px] font-bold text-[#E4E8EE] mb-2">Chưa có dữ liệu cơ bản</h3>
                <p className="text-[13px] leading-relaxed">
                  Hệ thống chưa nạp báo cáo tài chính cho mã này. Dữ liệu cơ bản được ưu tiên cập nhật cho nhóm VN30 trước.
                </p>
              </div>
            ) : (
              <>
                {/* KPI định giá kỳ mới nhất */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  {[
                    { label: 'P/E', value: fundamentals[0].pe, digits: 2 },
                    { label: 'P/B', value: fundamentals[0].pb, digits: 2 },
                    { label: 'ROE (TTM)', value: fundamentals[0].roe, digits: 2, suffix: '%' },
                    { label: 'EPS trailing (₫)', value: fundamentals[0].eps, digits: 0 },
                  ].map((kpi) => (
                    <div key={kpi.label} className="bg-[#151A21] border border-[#232B36] rounded-xl p-4">
                      <div className="text-[11px] uppercase text-[#6B7585] font-semibold">{kpi.label}</div>
                      <div className="text-[22px] font-bold text-[#F7F9FB] font-mono mt-1">
                        {kpi.value != null ? `${formatNumber(Number(kpi.value), kpi.digits)}${kpi.suffix || ''}` : '—'}
                      </div>
                      <div className="text-[11px] text-[#6B7585] mt-0.5">Kỳ {fundamentals[0].period}</div>
                    </div>
                  ))}
                </div>

                {/* Bảng theo quý */}
                <div className="bg-[#151A21] border border-[#232B36] rounded-xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-[#232B36]">
                    <h3 className="text-[16px] font-bold text-[#F7F9FB]">Kết quả kinh doanh theo quý</h3>
                    <p className="text-[12px] text-[#97A1B0]">Doanh thu/LNST: tỷ đồng · Tăng trưởng: % so cùng kỳ năm trước (YoY).</p>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-[13px]">
                      <thead>
                        <tr className="bg-[#0C0F14] text-[#6B7585] text-[12px]">
                          <th className="text-left px-5 py-2.5 font-semibold">Kỳ</th>
                          <th className="text-right px-4 py-2.5 font-semibold">Doanh thu</th>
                          <th className="text-right px-4 py-2.5 font-semibold">LNST</th>
                          <th className="text-right px-4 py-2.5 font-semibold">+/- DT YoY</th>
                          <th className="text-right px-4 py-2.5 font-semibold">+/- LN YoY</th>
                          <th className="text-right px-4 py-2.5 font-semibold">Biên LN gộp</th>
                          <th className="text-right px-4 py-2.5 font-semibold">Biên LN ròng</th>
                          <th className="text-right px-5 py-2.5 font-semibold">Nợ vay/VCSH</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#232B36] font-mono tabular-nums">
                        {fundamentals.map((f) => (
                          <tr key={f.period} className="hover:bg-[#1C232C]/30 transition-colors">
                            <td className="px-5 py-3 font-sans font-semibold text-[#E4E8EE]">{f.period}</td>
                            <td className="text-right px-4 py-3 text-[#E4E8EE]">{f.revenue != null ? formatNumber(Number(f.revenue), 0) : '—'}</td>
                            <td className="text-right px-4 py-3 text-[#E4E8EE]">{f.net_profit != null ? formatNumber(Number(f.net_profit), 0) : '—'}</td>
                            <td className={`text-right px-4 py-3 ${f.revenue_growth_yoy > 0 ? 'text-price-up' : f.revenue_growth_yoy < 0 ? 'text-price-down' : 'text-[#97A1B0]'}`}>
                              {f.revenue_growth_yoy != null ? `${f.revenue_growth_yoy > 0 ? '+' : ''}${formatNumber(Number(f.revenue_growth_yoy), 1)}%` : '—'}
                            </td>
                            <td className={`text-right px-4 py-3 ${f.profit_growth_yoy > 0 ? 'text-price-up' : f.profit_growth_yoy < 0 ? 'text-price-down' : 'text-[#97A1B0]'}`}>
                              {f.profit_growth_yoy != null ? `${f.profit_growth_yoy > 0 ? '+' : ''}${formatNumber(Number(f.profit_growth_yoy), 1)}%` : '—'}
                            </td>
                            <td className="text-right px-4 py-3 text-[#E4E8EE]">{f.gross_margin != null ? `${formatNumber(Number(f.gross_margin), 1)}%` : '—'}</td>
                            <td className="text-right px-4 py-3 text-[#E4E8EE]">{f.net_margin != null ? `${formatNumber(Number(f.net_margin), 1)}%` : '—'}</td>
                            <td className="text-right px-5 py-3 text-[#E4E8EE]">{f.debt_to_equity != null ? `${formatNumber(Number(f.debt_to_equity), 1)}%` : '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* Tab Foreign (P2.2) */}
        {activeTab === 'foreign' && (
          <div className="space-y-6 animate-in">
            {foreignTrades.length === 0 ? (
              <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-8 text-center text-[#97A1B0] max-w-[480px] mx-auto my-6">
                <span className="material-symbols-outlined text-4xl mb-2 text-[#2E6FF2]">public</span>
                <h3 className="text-[16px] font-bold text-[#E4E8EE] mb-2">Chưa có dữ liệu khối ngoại</h3>
                <p className="text-[13px] leading-relaxed">
                  Dữ liệu giao dịch khối ngoại được tích lũy theo phiên kể từ khi bật job EOD (không có lịch sử trước đó).
                </p>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  {(() => {
                    const ft = foreignTrades[0]
                    const net = ft.net_value != null ? Number(ft.net_value) : null
                    return [
                      { label: 'NN mua (phiên)', value: ft.buy_volume != null ? formatVolume(Number(ft.buy_volume)) : '—', cls: 'text-[#F7F9FB]' },
                      { label: 'NN bán (phiên)', value: ft.sell_volume != null ? formatVolume(Number(ft.sell_volume)) : '—', cls: 'text-[#F7F9FB]' },
                      { label: 'Mua/bán ròng (tỷ)', value: net != null ? `${net > 0 ? '+' : ''}${formatNumber(net / 1e9, 2)}` : '—', cls: net == null ? 'text-[#F7F9FB]' : net >= 0 ? 'text-price-up' : 'text-price-down' },
                      { label: 'Room còn lại', value: ft.current_room_pct != null ? `${formatNumber(Number(ft.current_room_pct), 2)}%` : '—', cls: 'text-[#F7F9FB]' },
                    ].map((kpi) => (
                      <div key={kpi.label} className="bg-[#151A21] border border-[#232B36] rounded-xl p-4">
                        <div className="text-[11px] uppercase text-[#6B7585] font-semibold">{kpi.label}</div>
                        <div className={`text-[22px] font-bold font-mono mt-1 ${kpi.cls}`}>{kpi.value}</div>
                        <div className="text-[11px] text-[#6B7585] mt-0.5">Phiên {new Date(ft.date).toLocaleDateString('vi-VN')}</div>
                      </div>
                    ))
                  })()}
                </div>

                <div className="bg-[#151A21] border border-[#232B36] rounded-xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-[#232B36]">
                    <h3 className="text-[16px] font-bold text-[#F7F9FB]">Giao dịch khối ngoại theo phiên</h3>
                    <p className="text-[12px] text-[#97A1B0]">Tối đa 20 phiên gần nhất · Giá trị ròng: tỷ đồng.</p>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-[13px]">
                      <thead>
                        <tr className="bg-[#0C0F14] text-[#6B7585] text-[12px]">
                          <th className="text-left px-5 py-2.5 font-semibold">Phiên</th>
                          <th className="text-right px-4 py-2.5 font-semibold">KL mua</th>
                          <th className="text-right px-4 py-2.5 font-semibold">KL bán</th>
                          <th className="text-right px-4 py-2.5 font-semibold">GT ròng (tỷ)</th>
                          <th className="text-right px-5 py-2.5 font-semibold">Room còn lại</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#232B36] font-mono tabular-nums">
                        {foreignTrades.map((ft) => {
                          const net = ft.net_value != null ? Number(ft.net_value) : null
                          return (
                            <tr key={ft.date} className="hover:bg-[#1C232C]/30 transition-colors">
                              <td className="px-5 py-3 font-sans font-medium text-[#E4E8EE]">{new Date(ft.date).toLocaleDateString('vi-VN')}</td>
                              <td className="text-right px-4 py-3 text-[#E4E8EE]">{ft.buy_volume != null ? formatVolume(Number(ft.buy_volume)) : '—'}</td>
                              <td className="text-right px-4 py-3 text-[#E4E8EE]">{ft.sell_volume != null ? formatVolume(Number(ft.sell_volume)) : '—'}</td>
                              <td className={`text-right px-4 py-3 font-semibold ${net == null ? 'text-[#97A1B0]' : net >= 0 ? 'text-price-up' : 'text-price-down'}`}>
                                {net != null ? `${net > 0 ? '+' : ''}${formatNumber(net / 1e9, 2)}` : '—'}
                              </td>
                              <td className="text-right px-5 py-3 text-[#E4E8EE]">{ft.current_room_pct != null ? `${formatNumber(Number(ft.current_room_pct), 2)}%` : '—'}</td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* Tab Signals */}
        {activeTab === 'signals' && (
          <div className="space-y-4 animate-in">
            {signals.length === 0 ? (
              <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-8 text-center text-[#97A1B0] max-w-[480px] mx-auto my-6">
                <span className="material-symbols-outlined text-4xl mb-2 text-[#2E6FF2]">campaign</span>
                <h3 className="text-[16px] font-bold text-[#E4E8EE] mb-2">Không có tín hiệu lịch sử</h3>
                <p className="text-[13px] leading-relaxed">
                  Mã cổ phiếu này chưa phát sinh tín hiệu Mua hoặc Bán nào từ các chiến lược của hệ thống.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {signals.map((sig) => (
                  <SignalCard key={sig.id} signal={sig} />
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
