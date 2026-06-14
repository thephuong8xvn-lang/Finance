import React, { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus, Trash2, SlidersHorizontal, Save, FolderOpen, BellPlus } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/context/AuthContext'
import { DataTable } from '@/components/DataTable'
import type { Column } from '@/components/DataTable'
import { Skeleton, EmptyState } from '@/components/FeedbackStates'
import { formatNumber, formatVolume } from '@/lib/formatters'

// Trường lọc: value nhập ở UI × multiplier = giá trị trong stock_snapshot
interface FieldDef {
  key: string
  label: string
  group: 'Cơ bản' | 'Kỹ thuật'
  unit?: string
  multiplier?: number
}

const FIELDS: FieldDef[] = [
  { key: 'pe', label: 'P/E', group: 'Cơ bản', unit: 'x' },
  { key: 'pb', label: 'P/B', group: 'Cơ bản', unit: 'x' },
  { key: 'roe', label: 'ROE (TTM)', group: 'Cơ bản', unit: '%' },
  { key: 'roa', label: 'ROA (TTM)', group: 'Cơ bản', unit: '%' },
  { key: 'eps', label: 'EPS trailing', group: 'Cơ bản', unit: '₫' },
  { key: 'market_cap', label: 'Vốn hóa', group: 'Cơ bản', unit: 'tỷ' },
  { key: 'revenue_growth_yoy', label: 'Tăng trưởng DT YoY', group: 'Cơ bản', unit: '%' },
  { key: 'profit_growth_yoy', label: 'Tăng trưởng LN YoY', group: 'Cơ bản', unit: '%' },
  { key: 'debt_to_equity', label: 'Nợ vay/VCSH', group: 'Cơ bản', unit: '%' },
  { key: 'gross_margin', label: 'Biên LN gộp', group: 'Cơ bản', unit: '%' },
  { key: 'net_margin', label: 'Biên LN ròng', group: 'Cơ bản', unit: '%' },
  { key: 'rsi14', label: 'RSI (14)', group: 'Kỹ thuật' },
  { key: 'change_pct', label: '% thay đổi phiên', group: 'Kỹ thuật', unit: '%' },
  { key: 'avg_value_20d', label: 'GTGD TB 20 phiên', group: 'Kỹ thuật', unit: 'tỷ', multiplier: 1e9 },
  { key: 'volume', label: 'Khối lượng phiên', group: 'Kỹ thuật', unit: 'CP' },
]

// So sánh giá với đường MA (field vs field)
const MA_FIELDS = [
  { key: 'ma20', label: 'MA20' },
  { key: 'ma50', label: 'MA50' },
  { key: 'ma200', label: 'MA200' },
]

const OPS = [
  { key: 'gt', label: '>' },
  { key: 'gte', label: '≥' },
  { key: 'lt', label: '<' },
  { key: 'lte', label: '≤' },
]

interface UiCondition {
  id: number
  kind: 'threshold' | 'price_vs_ma'
  field: string
  op: string
  value: string
  fieldB: string
}

let nextId = 1
const newCondition = (kind: UiCondition['kind'] = 'threshold'): UiCondition => ({
  id: nextId++,
  kind,
  field: kind === 'threshold' ? 'pe' : 'close',
  op: kind === 'threshold' ? 'lt' : 'gt',
  value: '',
  fieldB: 'ma50',
})

export const Screener: React.FC = () => {
  const { user } = useAuth()
  const navigate = useNavigate()

  const [conditions, setConditions] = useState<UiCondition[]>([newCondition()])
  const [results, setResults] = useState<any[]>([])
  const [loading, setLoading] = useState(false)
  const [ran, setRan] = useState(false)
  const [savedScreens, setSavedScreens] = useState<any[]>([])
  const [screenName, setScreenName] = useState('')

  const loadSaved = async () => {
    if (!user) return
    const { data } = await supabase
      .from('saved_screens')
      .select('*')
      .order('created_at', { ascending: false })
    setSavedScreens(data || [])
  }
  useEffect(() => { loadSaved() }, [user])

  const buildCriteria = () => ({
    conditions: conditions
      .filter(c => c.kind === 'price_vs_ma' || c.value.trim() !== '')
      .map(c => {
        if (c.kind === 'price_vs_ma') {
          return { field: 'close', op: c.op, field_b: c.fieldB }
        }
        const def = FIELDS.find(f => f.key === c.field)
        const mult = def?.multiplier || 1
        return { field: c.field, op: c.op, value: Number(c.value) * mult }
      }),
  })

  const runScreen = async (criteria?: any) => {
    setLoading(true)
    setRan(true)
    try {
      const { data, error } = await supabase.rpc('run_screener', {
        criteria: criteria || buildCriteria(),
      })
      if (error) throw error
      setResults(data || [])
    } catch (err) {
      console.error('Lỗi chạy bộ lọc:', err)
      setResults([])
    } finally {
      setLoading(false)
    }
  }

  const saveScreen = async () => {
    if (!user || !screenName.trim()) return
    const { error } = await supabase.from('saved_screens').insert({
      user_id: user.id,
      name: screenName.trim(),
      criteria_json: { ui: conditions, criteria: buildCriteria() },
    })
    if (!error) {
      setScreenName('')
      loadSaved()
    }
  }

  const loadScreen = (screen: any) => {
    const ui = screen.criteria_json?.ui
    if (Array.isArray(ui) && ui.length > 0) {
      nextId = Math.max(...ui.map((c: any) => c.id || 0)) + 1
      setConditions(ui)
      runScreen(screen.criteria_json?.criteria)
    }
  }

  const deleteScreen = async (id: string) => {
    await supabase.from('saved_screens').delete().eq('id', id)
    loadSaved()
  }

  const update = (id: number, patch: Partial<UiCondition>) =>
    setConditions(cs => cs.map(c => (c.id === id ? { ...c, ...patch } : c)))

  const columns: Column<any>[] = [
    {
      key: 'symbol', header: 'Mã', sortable: true,
      render: (r) => (
        <div className="flex items-center gap-2">
          <span className="font-bold text-[#F7F9FB]">{r.symbol}</span>
          <span className="text-[10px] text-[#6B7585] px-1 bg-[#1C232C] border border-[#232B36] rounded">{r.exchange_code}</span>
        </div>
      ),
    },
    { key: 'sector_name', header: 'Ngành', sortable: true, render: (r) => <span className="text-[#97A1B0]">{r.sector_name || '—'}</span> },
    {
      key: 'close', header: 'Giá', align: 'right', sortable: true, sortValue: (r) => Number(r.close || 0),
      render: (r) => <span className="font-mono text-[#E4E8EE]">{r.close != null ? formatNumber(Number(r.close) / 1000, 2) : '—'}</span>,
    },
    {
      key: 'change_pct', header: '+/-%', align: 'right', sortable: true, sortValue: (r) => Number(r.change_pct || 0),
      render: (r) => {
        const v = r.change_pct != null ? Number(r.change_pct) : null
        return <span className={`font-mono font-semibold ${v == null ? 'text-[#97A1B0]' : v > 0 ? 'text-price-up' : v < 0 ? 'text-price-down' : 'text-price-ref'}`}>{v != null ? `${v > 0 ? '+' : ''}${formatNumber(v, 2)}%` : '—'}</span>
      },
    },
    { key: 'pe', header: 'P/E', align: 'right', sortable: true, sortValue: (r) => Number(r.pe || 0), render: (r) => <span className="font-mono">{r.pe != null ? formatNumber(Number(r.pe), 1) : '—'}</span> },
    { key: 'pb', header: 'P/B', align: 'right', sortable: true, sortValue: (r) => Number(r.pb || 0), render: (r) => <span className="font-mono">{r.pb != null ? formatNumber(Number(r.pb), 2) : '—'}</span> },
    { key: 'roe', header: 'ROE %', align: 'right', sortable: true, sortValue: (r) => Number(r.roe || 0), render: (r) => <span className="font-mono">{r.roe != null ? formatNumber(Number(r.roe), 1) : '—'}</span> },
    { key: 'rsi14', header: 'RSI', align: 'right', sortable: true, sortValue: (r) => Number(r.rsi14 || 0), render: (r) => <span className="font-mono">{r.rsi14 != null ? formatNumber(Number(r.rsi14), 1) : '—'}</span> },
    { key: 'market_cap', header: 'Vốn hóa (tỷ)', align: 'right', sortable: true, sortValue: (r) => Number(r.market_cap || 0), render: (r) => <span className="font-mono">{r.market_cap != null ? formatVolume(Number(r.market_cap)) : '—'}</span> },
  ]

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[24px] font-bold text-[#F7F9FB] tracking-tight flex items-center gap-2">
          <SlidersHorizontal className="w-6 h-6 text-[#2E6FF2]" /> Bộ lọc cổ phiếu
        </h1>
        <p className="text-[13px] text-[#97A1B0]">Kết hợp điều kiện cơ bản + kỹ thuật trên dữ liệu EOD mới nhất. Các điều kiện AND với nhau.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Panel điều kiện */}
        <div className="space-y-4">
          <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-4 space-y-3">
            <h3 className="text-[14px] font-bold text-[#F7F9FB]">Điều kiện lọc</h3>

            {conditions.map((c) => (
              <div key={c.id} className="flex items-center gap-2">
                {c.kind === 'threshold' ? (
                  <>
                    <select value={c.field} onChange={(e) => update(c.id, { field: e.target.value })}
                      className="flex-1 h-9 bg-[#0C0F14] border border-[#232B36] rounded-lg px-2 text-[12px] text-[#E4E8EE] outline-none focus:border-[#2E6FF2]">
                      <optgroup label="Cơ bản">
                        {FIELDS.filter(f => f.group === 'Cơ bản').map(f => <option key={f.key} value={f.key}>{f.label}</option>)}
                      </optgroup>
                      <optgroup label="Kỹ thuật">
                        {FIELDS.filter(f => f.group === 'Kỹ thuật').map(f => <option key={f.key} value={f.key}>{f.label}</option>)}
                      </optgroup>
                    </select>
                    <select value={c.op} onChange={(e) => update(c.id, { op: e.target.value })}
                      className="w-14 h-9 bg-[#0C0F14] border border-[#232B36] rounded-lg px-1 text-[12px] text-[#E4E8EE] outline-none text-center">
                      {OPS.map(o => <option key={o.key} value={o.key}>{o.label}</option>)}
                    </select>
                    <div className="relative w-24">
                      <input type="number" value={c.value} onChange={(e) => update(c.id, { value: e.target.value })}
                        placeholder="0"
                        className="w-full h-9 bg-[#0C0F14] border border-[#232B36] rounded-lg px-2 pr-7 text-[12px] text-[#E4E8EE] outline-none focus:border-[#2E6FF2] font-mono" />
                      <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-[#6B7585]">
                        {FIELDS.find(f => f.key === c.field)?.unit || ''}
                      </span>
                    </div>
                  </>
                ) : (
                  <>
                    <span className="flex-1 h-9 leading-9 px-2 text-[12px] text-[#E4E8EE] bg-[#0C0F14] border border-[#232B36] rounded-lg">Giá đóng cửa</span>
                    <select value={c.op} onChange={(e) => update(c.id, { op: e.target.value })}
                      className="w-14 h-9 bg-[#0C0F14] border border-[#232B36] rounded-lg px-1 text-[12px] text-[#E4E8EE] outline-none text-center">
                      <option value="gt">&gt;</option>
                      <option value="lt">&lt;</option>
                    </select>
                    <select value={c.fieldB} onChange={(e) => update(c.id, { fieldB: e.target.value })}
                      className="w-24 h-9 bg-[#0C0F14] border border-[#232B36] rounded-lg px-2 text-[12px] text-[#E4E8EE] outline-none">
                      {MA_FIELDS.map(m => <option key={m.key} value={m.key}>{m.label}</option>)}
                    </select>
                  </>
                )}
                <button onClick={() => setConditions(cs => cs.filter(x => x.id !== c.id))}
                  className="p-1.5 text-[#6B7585] hover:text-red-400 transition-colors">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}

            <div className="flex gap-2 pt-1">
              <button onClick={() => setConditions(cs => [...cs, newCondition()])}
                className="flex-1 h-8 border border-dashed border-[#2F3947] hover:border-[#2E6FF2] text-[12px] text-[#97A1B0] hover:text-[#2E6FF2] rounded-lg flex items-center justify-center gap-1 transition-colors">
                <Plus className="w-3.5 h-3.5" /> Ngưỡng
              </button>
              <button onClick={() => setConditions(cs => [...cs, newCondition('price_vs_ma')])}
                className="flex-1 h-8 border border-dashed border-[#2F3947] hover:border-[#2E6FF2] text-[12px] text-[#97A1B0] hover:text-[#2E6FF2] rounded-lg flex items-center justify-center gap-1 transition-colors">
                <Plus className="w-3.5 h-3.5" /> Giá vs MA
              </button>
            </div>

            <button onClick={() => runScreen()} disabled={loading}
              className="w-full h-10 bg-[#2E6FF2] hover:bg-[#1D58D8] disabled:opacity-50 text-white text-[13px] font-semibold rounded-lg transition-colors">
              {loading ? 'Đang lọc...' : 'Chạy bộ lọc'}
            </button>
          </div>

          {/* Lưu / nạp bộ lọc */}
          <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-4 space-y-3">
            <h3 className="text-[14px] font-bold text-[#F7F9FB] flex items-center gap-1.5">
              <FolderOpen className="w-4 h-4 text-[#2E6FF2]" /> Bộ lọc đã lưu
            </h3>
            <div className="flex gap-2">
              <input value={screenName} onChange={(e) => setScreenName(e.target.value)} placeholder="Tên bộ lọc..."
                className="flex-1 h-9 bg-[#0C0F14] border border-[#232B36] rounded-lg px-2 text-[12px] text-[#E4E8EE] outline-none focus:border-[#2E6FF2]" />
              <button onClick={saveScreen} disabled={!screenName.trim()}
                className="h-9 px-3 bg-[#1C232C] border border-[#232B36] hover:border-[#2E6FF2] disabled:opacity-40 text-[12px] text-[#E4E8EE] rounded-lg flex items-center gap-1 transition-colors">
                <Save className="w-3.5 h-3.5" /> Lưu
              </button>
            </div>
            {savedScreens.length === 0 ? (
              <p className="text-[12px] text-[#6B7585]">Chưa có bộ lọc nào được lưu.</p>
            ) : (
              <div className="space-y-1.5">
                {savedScreens.map((s) => (
                  <div key={s.id} className="flex items-center justify-between bg-[#0C0F14] border border-[#232B36] rounded-lg px-3 py-2">
                    <button onClick={() => loadScreen(s)} className="text-[12px] font-medium text-[#E4E8EE] hover:text-[#2E6FF2] transition-colors text-left flex-1">
                      {s.name}
                    </button>
                    <button onClick={() => deleteScreen(s.id)} className="p-1 text-[#6B7585] hover:text-red-400 transition-colors">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <button
            onClick={() => navigate('/alerts', { state: { prefillScreener: buildCriteria() } })}
            className="w-full h-9 border border-[#232B36] hover:border-[#2E6FF2] text-[12px] text-[#97A1B0] hover:text-[#2E6FF2] rounded-lg flex items-center justify-center gap-1.5 transition-colors">
            <BellPlus className="w-4 h-4" /> Tạo cảnh báo từ bộ lọc này
          </button>
        </div>

        {/* Kết quả */}
        <div className="lg:col-span-2">
          {loading ? (
            <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-6 space-y-4">
              <Skeleton className="h-6 w-1/4" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : !ran ? (
            <EmptyState icon={SlidersHorizontal} title="Chưa chạy bộ lọc"
              description="Thiết lập điều kiện bên trái rồi bấm 'Chạy bộ lọc' để tìm cổ phiếu phù hợp." />
          ) : results.length === 0 ? (
            <EmptyState icon={SlidersHorizontal} title="Không có mã nào khớp"
              description="Thử nới lỏng điều kiện. Lưu ý: dữ liệu cơ bản hiện ưu tiên nhóm VN30." />
          ) : (
            <div className="space-y-2 animate-in">
              <p className="text-[12px] text-[#97A1B0]">{results.length} mã khớp điều kiện · bấm vào mã để xem chi tiết</p>
              <DataTable columns={columns} data={results.map(r => ({ ...r, id: r.symbol }))} pageSize={12} dense
                onRowClick={(r: any) => navigate(`/stocks/${r.symbol}`)} />
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
