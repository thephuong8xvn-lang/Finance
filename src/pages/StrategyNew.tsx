import React, { useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { GitBranch, ArrowLeft, Check } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/context/AuthContext'

// Luật wizard hỗ trợ — PHẢI khớp interpreter engine/strategy_rules.py
const ENTRY_RULES = [
  { key: 'cross_above', label: 'Giao cắt MA (golden cross)', desc: 'Đường MA nhanh cắt lên MA chậm' },
  { key: 'rsi_cross_up', label: 'RSI thoát quá bán', desc: 'RSI14 bật lên qua ngưỡng' },
  { key: 'macd_cross_up', label: 'MACD cắt lên Signal', desc: 'Động lượng chuyển tăng' },
  { key: 'bb_bounce', label: 'Bật lại từ dải Bollinger dưới', desc: 'Giá hồi từ vùng quá bán thống kê' },
  { key: 'volume_breakout', label: 'Đột biến khối lượng', desc: 'KL ≥ k× trung bình 20 phiên, giá tăng' },
] as const

const EXIT_RULES = [
  { key: 'cross_below', label: 'Giao cắt MA (death cross)', desc: 'MA nhanh cắt xuống MA chậm' },
  { key: 'rsi_cross_down', label: 'RSI rời quá mua', desc: 'RSI14 cắt xuống qua ngưỡng' },
  { key: 'macd_cross_down', label: 'MACD cắt xuống Signal', desc: 'Động lượng chuyển giảm' },
  { key: 'bb_upper_exit', label: 'Giá vượt dải Bollinger trên', desc: 'Chốt lời vùng quá mua thống kê' },
] as const

const MA_OPTIONS = ['MA20', 'MA50', 'MA200', 'EMA12', 'EMA26']

export const StrategyNew: React.FC = () => {
  const { user } = useAuth()
  const navigate = useNavigate()

  const [name, setName] = useState('')
  const [entryRule, setEntryRule] = useState<string>('cross_above')
  const [entryFast, setEntryFast] = useState('MA20')
  const [entrySlow, setEntrySlow] = useState('MA50')
  const [entryRsiTh, setEntryRsiTh] = useState(30)
  const [entryVolFactor, setEntryVolFactor] = useState(2)

  const [exitRule, setExitRule] = useState<string>('cross_below')
  const [exitFast, setExitFast] = useState('MA20')
  const [exitSlow, setExitSlow] = useState('MA50')
  const [exitRsiTh, setExitRsiTh] = useState(70)

  const [minValue, setMinValue] = useState(5) // GTGD TB tối thiểu (tỷ)
  const [exchanges, setExchanges] = useState<string[]>(['HOSE', 'HNX'])
  const [stopLoss, setStopLoss] = useState(8)
  const [target, setTarget] = useState(20)
  const [maxPos, setMaxPos] = useState(10)
  const [isPublic, setIsPublic] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const buildConfig = () => {
    const entry: any = { rule: entryRule }
    if (entryRule === 'cross_above') { entry.fast = entryFast; entry.slow = entrySlow }
    if (entryRule === 'rsi_cross_up') { entry.indicator = 'RSI14'; entry.threshold = entryRsiTh }
    if (entryRule === 'volume_breakout') { entry.factor = entryVolFactor }

    const exit: any = { rule: exitRule }
    if (exitRule === 'cross_below') { exit.fast = exitFast; exit.slow = exitSlow }
    if (exitRule === 'rsi_cross_down') { exit.indicator = 'RSI14'; exit.threshold = exitRsiTh }

    return {
      entry,
      exit,
      filters: [
        { field: 'avg_value_20d', op: '>=', value: minValue },
        { field: 'exchange', op: 'in', value: exchanges },
      ],
      risk: { stop_loss_pct: stopLoss, target_pct: target, max_position_pct: maxPos },
    }
  }

  const describe = () => {
    const e = ENTRY_RULES.find(r => r.key === entryRule)
    const x = EXIT_RULES.find(r => r.key === exitRule)
    let entryTxt = e?.label || ''
    if (entryRule === 'cross_above') entryTxt = `${entryFast} cắt lên ${entrySlow}`
    if (entryRule === 'rsi_cross_up') entryTxt = `RSI14 bật lên qua ${entryRsiTh}`
    if (entryRule === 'volume_breakout') entryTxt = `KL ≥ ${entryVolFactor}× VOL_MA20 và giá tăng`
    let exitTxt = x?.label || ''
    if (exitRule === 'cross_below') exitTxt = `${exitFast} cắt xuống ${exitSlow}`
    if (exitRule === 'rsi_cross_down') exitTxt = `RSI14 cắt xuống ${exitRsiTh}`
    return `Mua khi ${entryTxt}. Bán khi ${exitTxt}. Lọc: GTGD TB ≥ ${minValue} tỷ, sàn ${exchanges.join('/')}. ` +
      `Rủi ro: cắt lỗ ${stopLoss}%, mục tiêu +${target}%, tối đa ${maxPos}% vốn/vị thế.`
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user || !name.trim()) return
    setSaving(true)
    setError('')
    const code = 'USER_' + name.trim().toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/đ/gi, 'D').replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 30)
      + '_' + Math.random().toString(36).slice(2, 6).toUpperCase()
    const { data, error: err } = await supabase.from('strategies').insert({
      code,
      name: name.trim(),
      description: describe(),
      owner_type: 'user',
      owner_user_id: user.id,
      config_json: buildConfig(),
      layers: ['technical'],
      status: 'draft',
      is_public: isPublic,
    }).select().single()
    setSaving(false)
    if (err) {
      setError(err.message)
    } else if (data) {
      navigate('/strategies')
    }
  }

  const inputCls = "w-full h-9 bg-[#0C0F14] border border-[#232B36] rounded-lg px-2.5 text-[13px] text-[#E4E8EE] outline-none focus:border-[#2E6FF2]"
  const labelCls = "text-[10px] uppercase text-[#6B7585] font-semibold"

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <Link to="/strategies" className="text-[12px] text-[#97A1B0] hover:text-[#2E6FF2] flex items-center gap-1 mb-2">
          <ArrowLeft className="w-3.5 h-3.5" /> Thư viện chiến lược
        </Link>
        <h1 className="text-[24px] font-bold text-[#F7F9FB] tracking-tight flex items-center gap-2">
          <GitBranch className="w-6 h-6 text-[#2E6FF2]" /> Tạo chiến lược mới
        </h1>
        <p className="text-[13px] text-[#97A1B0]">
          Chọn điều kiện vào/thoát lệnh — không cần viết code. Chiến lược cần qua backtest đạt chuẩn mới được gắn nhãn "đã kiểm chứng".
        </p>
      </div>

      <form onSubmit={handleSave} className="space-y-5">
        <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-5 space-y-4">
          <label className={labelCls}>1 · Tên chiến lược</label>
          <input value={name} onChange={(e) => setName(e.target.value)} required
            placeholder="Ví dụ: MA20 cắt MA50 + thanh khoản cao" className={inputCls} />
        </div>

        {/* Entry */}
        <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-5 space-y-4">
          <label className={labelCls}>2 · Điều kiện VÀO lệnh (mua)</label>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {ENTRY_RULES.map(r => (
              <button key={r.key} type="button" onClick={() => setEntryRule(r.key)}
                className={`text-left p-3 rounded-lg border transition-all ${entryRule === r.key
                  ? 'border-[#2E6FF2] bg-[#2E6FF2]/5' : 'border-[#232B36] hover:border-[#2F3947]'}`}>
                <div className="text-[13px] font-semibold text-[#E4E8EE] flex items-center gap-1.5">
                  {entryRule === r.key && <Check className="w-3.5 h-3.5 text-[#2E6FF2]" />}{r.label}
                </div>
                <div className="text-[11px] text-[#6B7585] mt-0.5">{r.desc}</div>
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
            {entryRule === 'cross_above' && (
              <>
                <div className="space-y-1"><label className={labelCls}>Đường nhanh</label>
                  <select value={entryFast} onChange={(e) => setEntryFast(e.target.value)} className={inputCls}>
                    {MA_OPTIONS.map(m => <option key={m}>{m}</option>)}
                  </select></div>
                <div className="space-y-1"><label className={labelCls}>Đường chậm</label>
                  <select value={entrySlow} onChange={(e) => setEntrySlow(e.target.value)} className={inputCls}>
                    {MA_OPTIONS.map(m => <option key={m}>{m}</option>)}
                  </select></div>
              </>
            )}
            {entryRule === 'rsi_cross_up' && (
              <div className="space-y-1"><label className={labelCls}>Ngưỡng RSI</label>
                <input type="number" value={entryRsiTh} onChange={(e) => setEntryRsiTh(Number(e.target.value))} className={inputCls} /></div>
            )}
            {entryRule === 'volume_breakout' && (
              <div className="space-y-1"><label className={labelCls}>Hệ số KL (lần)</label>
                <input type="number" step="0.5" value={entryVolFactor} onChange={(e) => setEntryVolFactor(Number(e.target.value))} className={inputCls} /></div>
            )}
          </div>
        </div>

        {/* Exit */}
        <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-5 space-y-4">
          <label className={labelCls}>3 · Điều kiện THOÁT lệnh (bán)</label>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {EXIT_RULES.map(r => (
              <button key={r.key} type="button" onClick={() => setExitRule(r.key)}
                className={`text-left p-3 rounded-lg border transition-all ${exitRule === r.key
                  ? 'border-[#2E6FF2] bg-[#2E6FF2]/5' : 'border-[#232B36] hover:border-[#2F3947]'}`}>
                <div className="text-[13px] font-semibold text-[#E4E8EE] flex items-center gap-1.5">
                  {exitRule === r.key && <Check className="w-3.5 h-3.5 text-[#2E6FF2]" />}{r.label}
                </div>
                <div className="text-[11px] text-[#6B7585] mt-0.5">{r.desc}</div>
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
            {exitRule === 'cross_below' && (
              <>
                <div className="space-y-1"><label className={labelCls}>Đường nhanh</label>
                  <select value={exitFast} onChange={(e) => setExitFast(e.target.value)} className={inputCls}>
                    {MA_OPTIONS.map(m => <option key={m}>{m}</option>)}
                  </select></div>
                <div className="space-y-1"><label className={labelCls}>Đường chậm</label>
                  <select value={exitSlow} onChange={(e) => setExitSlow(e.target.value)} className={inputCls}>
                    {MA_OPTIONS.map(m => <option key={m}>{m}</option>)}
                  </select></div>
              </>
            )}
            {exitRule === 'rsi_cross_down' && (
              <div className="space-y-1"><label className={labelCls}>Ngưỡng RSI</label>
                <input type="number" value={exitRsiTh} onChange={(e) => setExitRsiTh(Number(e.target.value))} className={inputCls} /></div>
            )}
          </div>
        </div>

        {/* Filters + Risk */}
        <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-5 space-y-4">
          <label className={labelCls}>4 · Bộ lọc & quản trị rủi ro</label>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="space-y-1"><label className={labelCls}>GTGD TB ≥ (tỷ)</label>
              <input type="number" value={minValue} onChange={(e) => setMinValue(Number(e.target.value))} className={inputCls} /></div>
            <div className="space-y-1"><label className={labelCls}>Cắt lỗ (%)</label>
              <input type="number" value={stopLoss} onChange={(e) => setStopLoss(Number(e.target.value))} className={inputCls} /></div>
            <div className="space-y-1"><label className={labelCls}>Mục tiêu (%)</label>
              <input type="number" value={target} onChange={(e) => setTarget(Number(e.target.value))} className={inputCls} /></div>
            <div className="space-y-1"><label className={labelCls}>Tối đa %vốn/vị thế</label>
              <input type="number" value={maxPos} onChange={(e) => setMaxPos(Number(e.target.value))} className={inputCls} /></div>
          </div>
          <div className="flex gap-2">
            {['HOSE', 'HNX', 'UPCOM'].map(ex => (
              <label key={ex} className="flex items-center gap-1.5 text-[12px] text-[#E4E8EE] cursor-pointer">
                <input type="checkbox" checked={exchanges.includes(ex)}
                  onChange={(e) => setExchanges(prev => e.target.checked ? [...prev, ex] : prev.filter(x => x !== ex))}
                  className="w-4 h-4 rounded border-[#232B36] bg-[#0C0F14]" />
                {ex}
              </label>
            ))}
          </div>
        </div>

        {/* Preview + submit */}
        <div className="bg-[#0C0F14] border border-[#2E6FF2]/20 rounded-xl p-5 space-y-3">
          <label className={labelCls}>Mô tả luật (tự sinh)</label>
          <p className="text-[13px] text-[#E4E8EE] leading-relaxed">{describe()}</p>
          <details className="text-[11px] text-[#6B7585]">
            <summary className="cursor-pointer hover:text-[#97A1B0]">Xem config_json</summary>
            <pre className="mt-2 p-3 bg-[#151A21] rounded-lg overflow-x-auto text-[11px]">{JSON.stringify(buildConfig(), null, 2)}</pre>
          </details>
          <label className="flex items-center gap-2 text-[12px] text-[#E4E8EE] cursor-pointer pt-1">
            <input type="checkbox" checked={isPublic} onChange={(e) => setIsPublic(e.target.checked)}
              className="w-4 h-4 rounded border-[#232B36] bg-[#151A21]" />
            Chia sẻ công khai sau khi được kiểm chứng (validated)
          </label>
          {error && <p className="text-[12px] text-red-400">{error}</p>}
          <button type="submit" disabled={saving || !name.trim()}
            className="w-full h-11 bg-[#2E6FF2] hover:bg-[#1D58D8] disabled:opacity-50 text-white text-[14px] font-semibold rounded-lg transition-colors">
            {saving ? 'Đang lưu...' : 'Lưu chiến lược (bản nháp)'}
          </button>
          <p className="text-[11px] text-[#6B7585]">
            Sau khi lưu, bấm "Chạy backtest" trong thư viện — hệ thống sẽ kiểm định walk-forward và chỉ gắn nhãn
            "đã kiểm chứng" khi: alpha &gt; 0 sau phí, ≥ 30 lệnh, không có cảnh báo overfit.
          </p>
        </div>
      </form>
    </div>
  )
}
