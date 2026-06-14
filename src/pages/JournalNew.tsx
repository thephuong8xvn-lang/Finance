import React, { useState, useEffect, useMemo } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/context/AuthContext'
import { Sliders, HelpCircle, Star, Sparkles } from 'lucide-react'
import { formatNumber } from '@/lib/formatters'

export const JournalNew: React.FC = () => {
  const { user } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  // Profile states for position sizing
  const [profile, setProfile] = useState<{
    default_capital: number
    risk_per_trade_pct: number
    broker_fee_pct: number
  } | null>(null)

  // Form states
  const [symbol, setSymbol] = useState('')
  const [entryType, setEntryType] = useState<'signal_based' | 'manual'>('manual')
  const [entryDate, setEntryDate] = useState(new Date().toISOString().split('T')[0])
  const [entryPrice, setEntryPrice] = useState<number>(0)
  const [quantity, setQuantity] = useState<number>(0)
  const [entryFee, setEntryFee] = useState<number>(0)
  const [plannedStopLoss, setPlannedStopLoss] = useState<number>(0)
  const [plannedTarget, setPlannedTarget] = useState<number>(0)
  const [entryRationale, setEntryRationale] = useState('')
  const [conviction, setConviction] = useState<number>(3)

  // Prefill references if any
  const [sourceSignalId, setSourceSignalId] = useState<string | null>(null)
  const [sourceStrategyId, setSourceStrategyId] = useState<string | null>(null)

  // Autocomplete state
  const [symbolSuggestions, setSymbolSuggestions] = useState<{ symbol: string; company_name: string }[]>([])
  const [symbolError, setSymbolError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  // 1. Load User Profile for calculation metrics
  useEffect(() => {
    const fetchProfile = async () => {
      if (!user) return
      try {
        const { data, error } = await supabase
          .from('profiles')
          .select('default_capital, risk_per_trade_pct, broker_fee_pct')
          .eq('id', user.id)
          .single()
        if (error) throw error
        setProfile(data)
      } catch (err) {
        console.error('Lỗi lấy thông tin profile:', err)
      }
    }
    fetchProfile()
  }, [user])

  // 2. Parse pre-filled navigation state (from signals or stock detail)
  useEffect(() => {
    const state = location.state as {
      prefillSymbol?: string
      prefillPrice?: number
      prefillStopLoss?: number
      prefillTarget?: number
      prefillSignalId?: string
      prefillStrategyId?: string
      prefillType?: 'signal_based' | 'manual'
    } | null

    if (state) {
      if (state.prefillSymbol) setSymbol(state.prefillSymbol)
      if (state.prefillPrice) setEntryPrice(state.prefillPrice)
      if (state.prefillStopLoss) setPlannedStopLoss(state.prefillStopLoss)
      if (state.prefillTarget) setPlannedTarget(state.prefillTarget)
      if (state.prefillSignalId) setSourceSignalId(state.prefillSignalId)
      if (state.prefillStrategyId) setSourceStrategyId(state.prefillStrategyId)
      if (state.prefillType) setEntryType(state.prefillType)
    }
  }, [location])

  // 3. Autocomplete search
  const handleSymbolChange = async (val: string) => {
    const upperVal = val.toUpperCase()
    setSymbol(upperVal)
    setSymbolError('')
    if (upperVal.length >= 2) {
      try {
        const { data } = await supabase
          .from('symbols')
          .select('symbol, company_name')
          .ilike('symbol', `%${upperVal}%`)
          .limit(5)
        setSymbolSuggestions(data || [])
      } catch (err) {
        console.error(err)
      }
    } else {
      setSymbolSuggestions([])
    }
  }

  // 4. Calculate entry fee automatically based on quantity, price and broker_fee_pct
  useEffect(() => {
    if (profile && entryPrice > 0 && quantity > 0) {
      const positionVal = quantity * entryPrice * 1000 // entryPrice is in thousand VND, so quantity * price * 1000
      const fee = positionVal * (profile.broker_fee_pct / 100)
      setEntryFee(Math.round(fee))
    }
  }, [profile, entryPrice, quantity])

  // 5. Position Sizing calculation engine
  const positionSizing = useMemo(() => {
    if (!profile || entryPrice <= 0 || plannedStopLoss <= 0 || plannedStopLoss >= entryPrice) {
      return null
    }

    const defaultCapital = profile.default_capital
    const riskPct = profile.risk_per_trade_pct
    const riskAmt = defaultCapital * (riskPct / 100)
    
    // Khoảng cách cắt lỗ (VND)
    const diffVnd = (entryPrice - plannedStopLoss) * 1000
    const diffPct = ((entryPrice - plannedStopLoss) / entryPrice) * 100

    // Số lượng khuyên dùng
    const qtySuggested = Math.floor(riskAmt / diffVnd)
    // Làm tròn theo lô 100
    const qtySuggestedRounded = Math.floor(qtySuggested / 100) * 100

    // Giá trị vị thế tương ứng
    const positionValue = qtySuggestedRounded * entryPrice * 1000

    return {
      riskAmt,
      diffVnd,
      diffPct,
      qtySuggested,
      qtySuggestedRounded,
      positionValue
    }
  }, [profile, entryPrice, plannedStopLoss])

  // 6. Handle Form Submission
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user) return
    setSymbolError('')

    // a. Validation checks
    if (!symbol) {
      setSymbolError('Vui lòng nhập mã cổ phiếu.')
      return
    }

    if (entryPrice <= 0) {
      alert('Giá mua phải lớn hơn 0.')
      return
    }

    if (quantity <= 0) {
      alert('Số lượng cổ phiếu phải lớn hơn 0.')
      return
    }

    if (plannedStopLoss >= entryPrice) {
      alert('Giá cắt lỗ dự định phải nhỏ hơn giá mua.')
      return
    }

    if (plannedTarget <= entryPrice) {
      alert('Giá chốt lời dự định phải lớn hơn giá mua.')
      return
    }

    setSubmitting(true)
    try {
      // b. Verify symbol exists in database
      const { data: symExists } = await supabase
        .from('symbols')
        .select('symbol')
        .eq('symbol', symbol)
        .maybeSingle()

      if (!symExists) {
        setSymbolError('Mã cổ phiếu không tồn tại trong hệ thống.')
        setSubmitting(false)
        return
      }

      // c. Insert trade journal entry (converting thousand VND prices to single VND)
      const tradeData = {
        user_id: user.id,
        symbol,
        source_signal_id: entryType === 'signal_based' ? sourceSignalId : null,
        source_strategy_id: entryType === 'signal_based' ? sourceStrategyId : null,
        entry_type: entryType,
        entry_date: entryDate,
        entry_price: entryPrice * 1000, // convert back to VND
        quantity,
        entry_fee: entryFee,
        planned_stop_loss: plannedStopLoss * 1000, // convert back to VND
        planned_target: plannedTarget * 1000, // convert back to VND
        entry_rationale: entryRationale,
        conviction,
        status: 'open'
      }

      const { error } = await supabase
        .from('trade_journal')
        .insert(tradeData)

      if (error) throw error

      alert('Ghi nhận lệnh mua thành công!')
      navigate('/journal')
    } catch (err) {
      console.error('Lỗi lưu nhật ký lệnh mua:', err)
      alert('Có lỗi xảy ra khi lưu lệnh. Vui lòng kiểm tra lại.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="max-w-[1000px] mx-auto space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-[24px] font-bold text-[#F7F9FB] tracking-tight">Ghi sổ lệnh mua mới</h1>
        <p className="text-[13px] text-[#97A1B0]">Lưu trữ vị thế mua thực tế để theo dõi lãi lỗ và phân tích kỷ luật giao dịch.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left column: Entry Form */}
        <div className="lg:col-span-2 bg-[#151A21] border border-[#232B36] rounded-xl p-5 md:p-6 shadow-sm">
          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Row 1: Symbol & Source Type */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5 relative">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-[#97A1B0]">
                  Mã cổ phiếu
                </label>
                <input
                  type="text"
                  required
                  placeholder="Nhập mã, ví dụ: HPG, VRE..."
                  value={symbol}
                  onChange={(e) => handleSymbolChange(e.target.value)}
                  className={`w-full h-10 bg-[#0C0F14] border rounded-lg px-3 text-[13px] text-[#E4E8EE] outline-none focus:border-[#2E6FF2] ${
                    symbolError ? 'border-red-500' : 'border-[#232B36]'
                  }`}
                />
                {symbolError && <p className="text-[10px] text-red-400 mt-1">{symbolError}</p>}

                {/* Autocomplete dropdown */}
                {symbolSuggestions.length > 0 && (
                  <div className="absolute top-16 left-0 right-0 bg-[#151A21] border border-[#232B36] rounded-lg shadow-xl z-20 overflow-hidden divide-y divide-[#232B36]">
                    {symbolSuggestions.map((item) => (
                      <div
                        key={item.symbol}
                        onClick={() => {
                          setSymbol(item.symbol)
                          setSymbolSuggestions([])
                        }}
                        className="px-3 py-2 text-[12px] text-[#E4E8EE] hover:bg-[#1C232C] cursor-pointer flex justify-between"
                      >
                        <span className="font-bold">{item.symbol}</span>
                        <span className="text-[#97A1B0] truncate max-w-[180px]">{item.company_name}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-[#97A1B0]">
                  Nguồn gốc lệnh
                </label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setEntryType('manual')}
                    className={`flex-grow h-10 rounded-lg text-[13px] font-semibold border transition-all ${
                      entryType === 'manual'
                        ? 'bg-[#2E6FF2]/10 text-[#2E6FF2] border-[#2E6FF2]/30'
                        : 'border-[#232B36] text-[#97A1B0] hover:text-[#E4E8EE] hover:bg-[#1C232C]'
                    }`}
                  >
                    Tự phân tích (Manual)
                  </button>
                  <button
                    type="button"
                    onClick={() => setEntryType('signal_based')}
                    className={`flex-grow h-10 rounded-lg text-[13px] font-semibold border transition-all flex items-center justify-center gap-1 ${
                      entryType === 'signal_based'
                        ? 'bg-[#2E6FF2]/10 text-[#2E6FF2] border-[#2E6FF2]/30'
                        : 'border-[#232B36] text-[#97A1B0] hover:text-[#E4E8EE] hover:bg-[#1C232C]'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Theo tín hiệu (Signal)
                  </button>
                </div>
              </div>
            </div>

            {/* Row 2: Date & Price & Qty */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-[#97A1B0]">
                  Ngày mua
                </label>
                <input
                  type="date"
                  required
                  value={entryDate}
                  onChange={(e) => setEntryDate(e.target.value)}
                  className="w-full h-10 bg-[#0C0F14] border border-[#232B36] rounded-lg px-3 text-[13px] text-[#E4E8EE] outline-none focus:border-[#2E6FF2]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-[#97A1B0]">
                  Giá mua (nghìn đồng)
                </label>
                <input
                  type="number"
                  step="0.01"
                  required
                  placeholder="Ví dụ: 28.50"
                  value={entryPrice || ''}
                  onChange={(e) => setEntryPrice(Number(e.target.value))}
                  className="w-full h-10 bg-[#0C0F14] border border-[#232B36] rounded-lg px-3 text-[13px] text-[#E4E8EE] outline-none focus:border-[#2E6FF2] font-mono"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-[#97A1B0]">
                  Số lượng (CP)
                </label>
                <input
                  type="number"
                  step="100"
                  required
                  placeholder="Bội số của 100"
                  value={quantity || ''}
                  onChange={(e) => setQuantity(Number(e.target.value))}
                  className="w-full h-10 bg-[#0C0F14] border border-[#232B36] rounded-lg px-3 text-[13px] text-[#E4E8EE] outline-none focus:border-[#2E6FF2] font-mono"
                />
              </div>
            </div>

            {/* Row 3: Planned SL & Target */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-[#97A1B0]">
                  Giá Cắt lỗ SL (nghìn)
                </label>
                <input
                  type="number"
                  step="0.01"
                  required
                  placeholder="Mục tiêu cắt lỗ"
                  value={plannedStopLoss || ''}
                  onChange={(e) => setPlannedStopLoss(Number(e.target.value))}
                  className="w-full h-10 bg-[#0C0F14] border border-[#232B36] rounded-lg px-3 text-[13px] text-[#E4E8EE] outline-none focus:border-[#2E6FF2] font-mono text-price-down"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-[#97A1B0]">
                  Giá Chốt lời Target (nghìn)
                </label>
                <input
                  type="number"
                  step="0.01"
                  required
                  placeholder="Mục tiêu chốt lời"
                  value={plannedTarget || ''}
                  onChange={(e) => setPlannedTarget(Number(e.target.value))}
                  className="w-full h-10 bg-[#0C0F14] border border-[#232B36] rounded-lg px-3 text-[13px] text-[#E4E8EE] outline-none focus:border-[#2E6FF2] font-mono text-price-up"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-[#97A1B0] flex items-center gap-1">
                  Thuế & Phí ước tính (VND)
                  <span title="Tính tự động dựa trên phí CTCK của bạn">
                    <HelpCircle className="w-3.5 h-3.5 text-[#6B7585]" />
                  </span>
                </label>
                <input
                  type="text"
                  readOnly
                  value={formatNumber(entryFee) + ' ₫'}
                  className="w-full h-10 bg-[#0C0F14]/50 border border-[#232B36] rounded-lg px-3 text-[13px] text-[#97A1B0] outline-none cursor-default font-mono"
                />
              </div>
            </div>

            {/* Row 4: Rationale */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-[#97A1B0]">
                Lý do vào lệnh & Kế hoạch nắm giữ
              </label>
              <textarea
                rows={3}
                placeholder="Mô tả phân tích kỹ thuật, cơ bản hoặc tin tức hỗ trợ quyết định mua..."
                value={entryRationale}
                onChange={(e) => setEntryRationale(e.target.value)}
                className="w-full bg-[#0C0F14] border border-[#232B36] rounded-lg p-3 text-[13px] text-[#E4E8EE] outline-none focus:border-[#2E6FF2] resize-none"
              />
            </div>

            {/* Row 5: Conviction Star Rating */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-[#97A1B0] block">
                Độ tự tin lúc vào lệnh (Conviction)
              </label>
              <div className="flex gap-2">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setConviction(star)}
                    className="p-1 text-yellow-500 hover:scale-110 transition-transform"
                  >
                    <Star
                      className={`w-6 h-6 ${
                        star <= conviction ? 'fill-yellow-500 text-yellow-500' : 'text-[#232B36]'
                      }`}
                    />
                  </button>
                ))}
              </div>
            </div>

            {/* Form actions */}
            <div className="flex gap-3 justify-end pt-3 border-t border-[#232B36]/50">
              <button
                type="button"
                onClick={() => navigate('/journal')}
                className="h-10 px-4 border border-[#232B36] hover:bg-[#1C232C] text-[#E4E8EE] rounded-lg text-[13px] font-medium transition-colors"
              >
                Hủy bỏ
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="h-10 px-6 bg-[#2E6FF2] hover:opacity-90 active:scale-[0.98] disabled:opacity-50 disabled:scale-100 text-white font-semibold rounded-lg text-[13px] transition-all shadow-md shadow-[#2E6FF2]/10"
              >
                {submitting ? 'Đang ghi sổ...' : 'Lưu vị thế mua'}
              </button>
            </div>
          </form>
        </div>

        {/* Right column: Dynamic Position Sizing Help Widget */}
        <div className="space-y-4">
          <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-5 md:p-6 space-y-4">
            <div className="flex items-center gap-2 text-[#2E6FF2]">
              <Sliders className="w-5 h-5" />
              <h3 className="text-[14px] font-bold text-[#F7F9FB]">Quản trị vốn & Rủi ro</h3>
            </div>

            {profile ? (
              <div className="text-[12.5px] space-y-3">
                <div className="flex justify-between border-b border-[#232B36]/50 pb-2">
                  <span className="text-[#97A1B0]">Tổng vốn tài khoản:</span>
                  <span className="font-bold text-[#E4E8EE] font-mono">
                    {formatNumber(profile.default_capital)} ₫
                  </span>
                </div>
                <div className="flex justify-between border-b border-[#232B36]/50 pb-2">
                  <span className="text-[#97A1B0]">Rủi ro tối đa/lệnh:</span>
                  <span className="font-bold text-[#E4E8EE] font-mono">
                    {profile.risk_per_trade_pct}%
                  </span>
                </div>
                <div className="flex justify-between pb-1">
                  <span className="text-[#97A1B0]">Phí giao dịch CTCK:</span>
                  <span className="font-bold text-[#E4E8EE] font-mono">
                    {profile.broker_fee_pct}%
                  </span>
                </div>
              </div>
            ) : (
              <p className="text-[12px] text-[#6B7585]">Đang tải tham số tài khoản cá nhân...</p>
            )}
          </div>

          {/* Dynamic Position size advice */}
          {positionSizing ? (
            <div className="bg-[#151A21] border border-[#2E6FF2]/30 rounded-xl p-5 md:p-6 space-y-4 shadow-sm">
              <h4 className="text-[13px] font-bold text-[#F7F9FB] flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#2E6FF2]"></span>
                Định cỡ vị thế khuyến nghị
              </h4>

              <div className="space-y-3 text-[12.5px]">
                <div className="flex justify-between">
                  <span className="text-[#97A1B0]">Rủi ro chấp nhận tối đa:</span>
                  <span className="font-bold text-[#E4E8EE] font-mono">
                    {formatNumber(positionSizing.riskAmt)} ₫
                  </span>
                </div>

                <div className="flex justify-between">
                  <span className="text-[#97A1B0]">Khoảng cách cắt lỗ:</span>
                  <span className="font-semibold text-price-down font-mono">
                    -{formatNumber(positionSizing.diffVnd)} ₫ ({formatNumber(positionSizing.diffPct, 2)}%)
                  </span>
                </div>

                <div className="flex justify-between border-t border-[#232B36]/50 pt-2 items-center">
                  <span className="text-[#97A1B0]">Khối lượng lý thuyết:</span>
                  <span className="font-bold text-[#E4E8EE] font-mono text-[13px]">
                    {formatNumber(positionSizing.qtySuggested)} CP
                  </span>
                </div>

                <div className="bg-[#0C0F14] border border-[#232B36] p-3 rounded-lg space-y-1">
                  <div className="text-[10px] uppercase text-[#6B7585]">Khuyến nghị lô 100</div>
                  <div className="text-[18px] font-extrabold text-[#2E6FF2] font-mono">
                    {formatNumber(positionSizing.qtySuggestedRounded)} <span className="text-[12px] font-normal text-[#97A1B0]">CP</span>
                  </div>
                  <div className="text-[11px] text-[#97A1B0] pt-1">
                    Giá trị giao dịch: <strong className="font-mono text-[#E4E8EE]">{formatNumber(positionSizing.positionValue)} ₫</strong>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setQuantity(positionSizing.qtySuggestedRounded)}
                  className="w-full h-8 bg-[#2E6FF2]/10 hover:bg-[#2E6FF2]/20 border border-[#2E6FF2]/30 text-[#2E6FF2] text-[12px] font-bold rounded-lg transition-all"
                >
                  Áp dụng khối lượng khuyến nghị
                </button>
              </div>
            </div>
          ) : (
            <div className="bg-[#151A21]/50 border border-[#232B36]/50 rounded-xl p-5 text-center text-[#6B7585] text-[12px] py-8">
              Nhập đầy đủ **Giá mua** và **Giá cắt lỗ** để hiển thị bảng tính Position Sizing khuyến nghị.
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
