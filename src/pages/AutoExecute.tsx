import React, { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/context/AuthContext'
import { Skeleton, EmptyState } from '@/components/FeedbackStates'
import { formatNumber } from '@/lib/formatters'
import { ShieldAlert, Power, Loader2, TriangleAlert, Bot, ListChecks } from 'lucide-react'

interface Settings {
  armed: boolean
  execution_mode: 'dry_run' | 'live'
  max_daily_orders: number
  max_order_value: number
  accepted_risk_terms_at: string | null
}

interface StrategyRow {
  id: string
  code: string
  name: string
  status: string
  auto_execute: boolean
}

interface Order {
  id: string
  symbol: string
  side: 'buy' | 'sell'
  quantity: number
  limit_price: number | null
  est_value: number | null
  mode: string
  status: string
  risk_check_json: any
  broker_ref: string | null
  error: string | null
  created_at: string
}

const DEFAULTS: Settings = {
  armed: false, execution_mode: 'dry_run', max_daily_orders: 5,
  max_order_value: 50000000, accepted_risk_terms_at: null,
}

const STATUS_STYLE: Record<string, string> = {
  dry_run: 'bg-sky-500/10 text-sky-400 border-sky-500/20',
  submitted: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
  rejected: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
  error: 'bg-red-500/10 text-red-400 border-red-500/20',
  pending: 'bg-[#1C232C] text-[#97A1B0] border-[#232B36]',
  cancelled: 'bg-[#1C232C] text-[#6B7585] border-[#232B36]',
}

export const AutoExecute: React.FC = () => {
  const { user } = useAuth()
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [settings, setSettings] = useState<Settings>(DEFAULTS)
  const [strategies, setStrategies] = useState<StrategyRow[]>([])
  const [orders, setOrders] = useState<Order[]>([])
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)

  const flash = (kind: 'ok' | 'err', text: string) => {
    setMsg({ kind, text }); setTimeout(() => setMsg(null), 4000)
  }

  const load = async () => {
    if (!user) return
    setLoading(true)
    try {
      const { data: s } = await supabase
        .from('auto_execute_settings').select('*').eq('user_id', user.id).maybeSingle()
      if (s) setSettings(s as Settings)

      // Chỉ chiến lược của user, đã validated/live mới được phép tự động hóa.
      const { data: st } = await supabase
        .from('strategies')
        .select('id, code, name, status, auto_execute')
        .eq('owner_type', 'user')
        .in('status', ['validated', 'live'])
        .order('created_at', { ascending: false })
      setStrategies((st as StrategyRow[]) || [])

      const { data: o } = await supabase
        .from('broker_orders').select('*').order('created_at', { ascending: false }).limit(50)
      setOrders((o as Order[]) || [])
    } catch (err) {
      console.error('Lỗi tải auto-execute:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() /* eslint-disable-next-line */ }, [user])

  const saveSettings = async (patch: Partial<Settings>) => {
    if (!user) return
    setBusy(true)
    const next = { ...settings, ...patch }
    setSettings(next)
    try {
      const { error } = await supabase
        .from('auto_execute_settings')
        .upsert({ user_id: user.id, ...next }, { onConflict: 'user_id' })
      if (error) throw error
    } catch (e) {
      flash('err', 'Không lưu được cấu hình.')
      setSettings(settings)
    } finally {
      setBusy(false)
    }
  }

  const toggleArm = async () => {
    if (!settings.armed) {
      if (!window.confirm('BẬT mô phỏng đặt lệnh? Hệ thống sẽ tạo lệnh GIẢ LẬP theo tín hiệu của các chiến lược đã bật (không đặt lệnh thật).')) return
    }
    await saveSettings({ armed: !settings.armed })
    flash('ok', !settings.armed ? 'Đã bật mô phỏng.' : 'Đã tắt — dừng mọi mô phỏng đặt lệnh.')
  }

  const toggleStrategy = async (s: StrategyRow) => {
    setStrategies(prev => prev.map(x => x.id === s.id ? { ...x, auto_execute: !x.auto_execute } : x))
    const { error } = await supabase
      .from('strategies').update({ auto_execute: !s.auto_execute }).eq('id', s.id)
    if (error) {
      flash('err', 'Không cập nhật được chiến lược.')
      setStrategies(prev => prev.map(x => x.id === s.id ? { ...x, auto_execute: s.auto_execute } : x))
    }
  }

  const Toggle: React.FC<{ on: boolean; onClick: () => void; tone?: 'blue' | 'red' }> = ({ on, onClick, tone = 'blue' }) => (
    <button onClick={onClick} disabled={busy}
      className={`relative w-11 h-6 rounded-full transition-colors disabled:opacity-50 ${on ? (tone === 'red' ? 'bg-red-500' : 'bg-[#2E6FF2]') : 'bg-[#232B36]'}`}>
      <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white transition-transform ${on ? 'translate-x-5' : ''}`} />
    </button>
  )

  if (loading) return <div className="space-y-4"><Skeleton className="h-28 w-full" /><Skeleton className="h-40 w-full" /></div>

  const armedStrategies = strategies.filter(s => s.auto_execute).length

  return (
    <div className="space-y-6 max-w-[960px]">
      {/* Header */}
      <div>
        <div className="flex items-center gap-2 text-[#2E6FF2]">
          <ShieldAlert className="w-5 h-5" />
          <span className="text-[11px] font-bold tracking-wider uppercase">Mô phỏng · Tối ưu chiến lược</span>
        </div>
        <h1 className="text-[24px] font-bold text-[#F7F9FB] tracking-tight">Mô phỏng đặt lệnh tự động</h1>
        <p className="text-[13px] text-[#97A1B0]">Sinh lệnh GIẢ LẬP theo tín hiệu chiến lược để xem chiến lược sẽ hành động ra sao — phục vụ tối ưu & so sánh hiệu quả. Không đặt lệnh thật.</p>
      </div>

      {/* Ghi chú: chỉ mô phỏng */}
      <div className="bg-sky-500/5 border border-sky-500/20 rounded-xl p-4 flex gap-3">
        <TriangleAlert className="w-5 h-5 text-sky-400 shrink-0 mt-0.5" />
        <p className="text-[12.5px] text-sky-200/90 leading-relaxed">
          Đây là <b>công cụ mô phỏng & hỗ trợ quyết định</b> — KHÔNG kết nối broker, KHÔNG đặt lệnh bằng tiền thật, KHÔNG phải lời khuyên đầu tư.
          Mọi lệnh chỉ được giả lập (dry-run), đi qua kiểm tra rủi ro cứng và ghi nhật ký để bạn đánh giá chiến lược trước khi tự đầu tư bằng tay.
        </p>
      </div>

      {msg && (
        <div className={`rounded-lg px-4 py-2.5 text-[13px] border ${msg.kind === 'ok' ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' : 'bg-red-500/10 text-red-400 border-red-500/20'}`}>{msg.text}</div>
      )}

      {/* Kill switch + mode */}
      <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-5 space-y-5">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className={`p-2.5 rounded-lg border ${settings.armed ? 'bg-[#2E6FF2]/10 border-[#2E6FF2]/30' : 'bg-[#0C0F14] border-[#232B36]'}`}>
              <Power className={`w-6 h-6 ${settings.armed ? 'text-[#2E6FF2]' : 'text-[#6B7585]'}`} />
            </div>
            <div>
              <h3 className="text-[15px] font-bold text-[#F7F9FB]">Bật/tắt mô phỏng</h3>
              <p className="text-[12px] text-[#97A1B0]">{settings.armed ? 'ĐANG BẬT — sinh lệnh giả lập theo tín hiệu (dry-run).' : 'ĐANG TẮT — không sinh lệnh mô phỏng.'}</p>
            </div>
          </div>
          <button onClick={toggleArm} disabled={busy}
            className="h-10 px-5 rounded-lg text-[13px] font-bold transition-all disabled:opacity-50 flex items-center gap-2 bg-[#2E6FF2] hover:opacity-90 text-white">
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Power className="w-4 h-4" />}
            {settings.armed ? 'Tắt' : 'Bật'}
          </button>
        </div>
      </div>

      {/* Giới hạn cứng */}
      <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-5 space-y-4">
        <h3 className="text-[14px] font-bold text-[#F7F9FB]">Giới hạn cứng (risk gate)</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="space-y-1.5">
            <label className="text-[11px] uppercase text-[#6B7585]">Số lệnh tối đa / ngày</label>
            <input type="number" value={settings.max_daily_orders}
              onChange={(e) => setSettings({ ...settings, max_daily_orders: Number(e.target.value) })}
              onBlur={() => saveSettings({ max_daily_orders: settings.max_daily_orders })}
              className="w-full h-10 bg-[#0C0F14] border border-[#232B36] rounded-lg px-3 text-[13px] text-[#E4E8EE] outline-none focus:border-[#2E6FF2]" />
          </div>
          <div className="space-y-1.5">
            <label className="text-[11px] uppercase text-[#6B7585]">Giá trị tối đa / lệnh (₫)</label>
            <input type="number" value={settings.max_order_value}
              onChange={(e) => setSettings({ ...settings, max_order_value: Number(e.target.value) })}
              onBlur={() => saveSettings({ max_order_value: settings.max_order_value })}
              className="w-full h-10 bg-[#0C0F14] border border-[#232B36] rounded-lg px-3 text-[13px] text-[#E4E8EE] outline-none focus:border-[#2E6FF2]" />
          </div>
        </div>
        <p className="text-[11.5px] text-[#6B7585]">Còn áp thêm giới hạn từ Hồ sơ rủi ro (P2.4): % vốn/vị thế, số vị thế mở tối đa, ngưỡng drawdown danh mục.</p>
      </div>

      {/* Per-strategy */}
      <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Bot className="w-4.5 h-4.5 text-[#2E6FF2]" />
          <h3 className="text-[14px] font-bold text-[#F7F9FB]">Chiến lược tự động hóa ({armedStrategies}/{strategies.length})</h3>
        </div>
        {strategies.length === 0 ? (
          <p className="text-[12.5px] text-[#97A1B0]">Chưa có chiến lược của bạn ở trạng thái validated/live. Chỉ chiến lược đã kiểm chứng mới được bật tự động hóa.</p>
        ) : (
          <div className="divide-y divide-[#232B36]">
            {strategies.map(s => (
              <div key={s.id} className="py-3 flex items-center justify-between gap-4">
                <div>
                  <p className="text-[13px] font-semibold text-[#E4E8EE]">{s.name} <span className="text-[#6B7585] font-mono text-[11px]">{s.code}</span></p>
                  <p className="text-[11px] text-[#97A1B0] uppercase">{s.status}</p>
                </div>
                <Toggle on={s.auto_execute} onClick={() => toggleStrategy(s)} tone="red" />
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Nhật ký lệnh */}
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <ListChecks className="w-4.5 h-4.5 text-[#2E6FF2]" />
          <h3 className="text-[15px] font-bold text-[#F7F9FB]">Nhật ký lệnh tự động</h3>
        </div>
        {orders.length === 0 ? (
          <EmptyState icon={ListChecks} title="Chưa có lệnh nào" description="Khi ARM và có tín hiệu thỏa điều kiện, các lệnh (giả lập hoặc thật) sẽ hiển thị tại đây kèm kết quả kiểm tra rủi ro." />
        ) : (
          <div className="bg-[#151A21] border border-[#232B36] rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[13px]">
                <thead className="bg-[#0C0F14] border-b border-[#232B36] text-[11px] font-semibold uppercase tracking-wider text-[#6B7585]">
                  <tr>
                    <th className="px-4 py-3">Thời gian</th>
                    <th className="px-4 py-3">Mã</th>
                    <th className="px-4 py-3">Lệnh</th>
                    <th className="px-4 py-3 text-right">KL</th>
                    <th className="px-4 py-3 text-right">Giá trị (₫)</th>
                    <th className="px-4 py-3 text-center">Chế độ</th>
                    <th className="px-4 py-3 text-center">Trạng thái</th>
                    <th className="px-4 py-3">Ghi chú risk</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#232B36]">
                  {orders.map(o => (
                    <tr key={o.id} className="hover:bg-[#1C232C]/30">
                      <td className="px-4 py-3 text-[#97A1B0] font-mono text-[11px]">{new Date(o.created_at).toLocaleString('vi-VN')}</td>
                      <td className="px-4 py-3 font-bold font-mono text-price-ref">{o.symbol}</td>
                      <td className="px-4 py-3"><span className={o.side === 'buy' ? 'text-emerald-400' : 'text-red-400'}>{o.side === 'buy' ? 'MUA' : 'BÁN'}</span></td>
                      <td className="px-4 py-3 text-right font-mono">{formatNumber(o.quantity, 0)}</td>
                      <td className="px-4 py-3 text-right font-mono">{o.est_value ? formatNumber(o.est_value, 0) : '—'}</td>
                      <td className="px-4 py-3 text-center text-[11px] uppercase text-[#97A1B0]">{o.mode}</td>
                      <td className="px-4 py-3 text-center">
                        <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${STATUS_STYLE[o.status] || STATUS_STYLE.pending}`}>{o.status}</span>
                      </td>
                      <td className="px-4 py-3 text-[11.5px] text-[#97A1B0] max-w-[260px] truncate" title={o.risk_check_json?.reason || o.error || ''}>
                        {o.status === 'rejected' ? o.risk_check_json?.reason : o.error || (o.broker_ref ?? '—')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
