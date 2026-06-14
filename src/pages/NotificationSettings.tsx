import React, { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/context/AuthContext'
import { Skeleton } from '@/components/FeedbackStates'
import { pushSupported, subscribeWebPush, unsubscribeWebPush, VAPID_PUBLIC_KEY } from '@/lib/push'
import { BellRing, Mail, Smartphone, MessageCircle, Check, Loader2 } from 'lucide-react'

type Channel = 'email' | 'web_push' | 'zalo'

interface ChannelRow {
  channel: Channel
  config_json: any
  enabled: boolean
}

// Loại sự kiện -> nhãn tiếng Việt cho profiles.notification_prefs
const EVENT_TYPES: { key: string; label: string; desc: string }[] = [
  { key: 'signal', label: 'Tín hiệu chiến lược', desc: 'Khi chiến lược phát tín hiệu mua/bán mới.' },
  { key: 'price_alert', label: 'Cảnh báo giá / chỉ báo', desc: 'Khi giá hoặc chỉ báo chạm điều kiện bạn đặt.' },
  { key: 'periodic_report', label: 'Báo cáo định kỳ', desc: 'Tổng kết hiệu suất tuần/tháng.' },
  { key: 'corporate_action', label: 'Sự kiện quyền (GDKHQ)', desc: 'Ngày giao dịch không hưởng quyền của mã đang nắm giữ.' },
]

export const NotificationSettings: React.FC = () => {
  const { user, profile, refreshProfile } = useAuth()
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<Channel | null>(null)
  const [channels, setChannels] = useState<Record<Channel, ChannelRow | undefined>>({} as any)
  const [prefs, setPrefs] = useState<Record<string, boolean>>({})
  const [zaloId, setZaloId] = useState('')
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)

  const flash = (kind: 'ok' | 'err', text: string) => {
    setMsg({ kind, text })
    setTimeout(() => setMsg(null), 4000)
  }

  const load = async () => {
    if (!user) return
    setLoading(true)
    try {
      const { data } = await supabase
        .from('notification_channels')
        .select('channel, config_json, enabled')
      const map: Record<string, ChannelRow> = {}
      for (const r of (data as ChannelRow[]) || []) map[r.channel] = r
      setChannels(map as any)
      setZaloId(map['zalo']?.config_json?.user_id || '')
      setPrefs((profile?.notification_prefs as Record<string, boolean>) || {})
    } catch (err) {
      console.error('Lỗi tải cấu hình thông báo:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, profile])

  // Upsert 1 kênh (enabled + config)
  const upsertChannel = async (channel: Channel, enabled: boolean, config?: any) => {
    if (!user) return
    const row = {
      user_id: user.id,
      channel,
      enabled,
      config_json: config ?? channels[channel]?.config_json ?? {},
    }
    const { error } = await supabase
      .from('notification_channels')
      .upsert(row, { onConflict: 'user_id,channel' })
    if (error) throw error
    setChannels((prev) => ({ ...prev, [channel]: { channel, enabled, config_json: row.config_json } }))
  }

  // Email: chỉ bật/tắt (địa chỉ lấy từ profiles.email)
  const toggleEmail = async () => {
    setBusy('email')
    try {
      const next = !(channels['email']?.enabled)
      await upsertChannel('email', next)
      flash('ok', next ? 'Đã bật nhận cảnh báo qua email.' : 'Đã tắt email.')
    } catch (e) {
      flash('err', 'Không lưu được cấu hình email.')
    } finally {
      setBusy(null)
    }
  }

  // Web Push: đăng ký service worker + subscribe -> lưu subscription
  const toggleWebPush = async () => {
    setBusy('web_push')
    try {
      const cur = channels['web_push']
      if (cur?.enabled) {
        await unsubscribeWebPush()
        await upsertChannel('web_push', false)
        flash('ok', 'Đã tắt thông báo đẩy trên trình duyệt này.')
      } else {
        const sub = await subscribeWebPush()
        if (!sub) {
          flash('err', 'Bạn đã từ chối quyền thông báo của trình duyệt.')
          return
        }
        await upsertChannel('web_push', true, sub)
        flash('ok', 'Đã bật thông báo đẩy. Thử tạo điều kiện cảnh báo để nhận.')
      }
    } catch (e: any) {
      flash('err', e?.message || 'Không bật được Web Push.')
    } finally {
      setBusy(null)
    }
  }

  // Zalo: lưu zalo user_id + bật
  const saveZalo = async () => {
    setBusy('zalo')
    try {
      const id = zaloId.trim()
      if (!id) {
        flash('err', 'Nhập Zalo User ID đã follow OA trước.')
        return
      }
      await upsertChannel('zalo', true, { user_id: id })
      flash('ok', 'Đã liên kết Zalo. Cảnh báo sẽ gửi qua Zalo OA.')
    } catch (e) {
      flash('err', 'Không lưu được liên kết Zalo.')
    } finally {
      setBusy(null)
    }
  }

  const toggleZalo = async () => {
    setBusy('zalo')
    try {
      const cur = channels['zalo']
      const next = !cur?.enabled
      if (next && !cur?.config_json?.user_id) {
        flash('err', 'Liên kết Zalo User ID trước khi bật.')
        return
      }
      await upsertChannel('zalo', next)
      flash('ok', next ? 'Đã bật Zalo.' : 'Đã tắt Zalo.')
    } catch (e) {
      flash('err', 'Không cập nhật được Zalo.')
    } finally {
      setBusy(null)
    }
  }

  // Lưu prefs theo loại sự kiện
  const toggleEvent = async (key: string) => {
    if (!user) return
    const next = { ...prefs, [key]: prefs[key] === false ? true : false }
    setPrefs(next)
    const { error } = await supabase.from('profiles').update({ notification_prefs: next }).eq('id', user.id)
    if (error) {
      flash('err', 'Không lưu được tùy chọn sự kiện.')
      setPrefs(prefs)
    } else {
      await refreshProfile()
    }
  }

  const Toggle: React.FC<{ on: boolean; onClick: () => void; loading?: boolean; disabled?: boolean }> = ({ on, onClick, loading, disabled }) => (
    <button
      onClick={onClick}
      disabled={loading || disabled}
      className={`relative w-11 h-6 rounded-full transition-colors disabled:opacity-50 ${on ? 'bg-[#2E6FF2]' : 'bg-[#232B36]'}`}
    >
      <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white transition-transform flex items-center justify-center ${on ? 'translate-x-5' : ''}`}>
        {loading && <Loader2 className="w-3 h-3 text-[#2E6FF2] animate-spin" />}
      </span>
    </button>
  )

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    )
  }

  return (
    <div className="space-y-6 max-w-[820px]">
      {/* Header */}
      <div>
        <div className="flex items-center gap-2 text-[#2E6FF2]">
          <BellRing className="w-5 h-5" />
          <span className="text-[11px] font-bold tracking-wider uppercase">Cài đặt</span>
        </div>
        <h1 className="text-[24px] font-bold text-[#F7F9FB] tracking-tight">Thông báo đa kênh</h1>
        <p className="text-[13px] text-[#97A1B0]">Chọn kênh nhận cảnh báo (email, thông báo đẩy, Zalo) và loại sự kiện muốn theo dõi.</p>
      </div>

      {msg && (
        <div className={`rounded-lg px-4 py-2.5 text-[13px] border ${msg.kind === 'ok' ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' : 'bg-red-500/10 text-red-400 border-red-500/20'}`}>
          {msg.text}
        </div>
      )}

      {/* Kênh nhận */}
      <div className="bg-[#151A21] border border-[#232B36] rounded-xl divide-y divide-[#232B36]">
        {/* Email */}
        <div className="p-5 flex items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="p-2 bg-[#0C0F14] border border-[#232B36] rounded-lg"><Mail className="w-5 h-5 text-[#2E6FF2]" /></div>
            <div>
              <h3 className="text-[14px] font-bold text-[#F7F9FB]">Email</h3>
              <p className="text-[12px] text-[#97A1B0]">Gửi tới {profile?.email || 'email tài khoản'}.</p>
            </div>
          </div>
          <Toggle on={!!channels['email']?.enabled} onClick={toggleEmail} loading={busy === 'email'} />
        </div>

        {/* Web Push */}
        <div className="p-5 flex items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="p-2 bg-[#0C0F14] border border-[#232B36] rounded-lg"><Smartphone className="w-5 h-5 text-[#2E6FF2]" /></div>
            <div>
              <h3 className="text-[14px] font-bold text-[#F7F9FB]">Thông báo đẩy (Web Push)</h3>
              <p className="text-[12px] text-[#97A1B0]">
                {!pushSupported()
                  ? 'Trình duyệt này không hỗ trợ Web Push.'
                  : !VAPID_PUBLIC_KEY
                  ? 'Chưa cấu hình VAPID public key (VITE_VAPID_PUBLIC_KEY).'
                  : 'Nhận thông báo ngay trên trình duyệt này, kể cả khi không mở tab.'}
              </p>
            </div>
          </div>
          <Toggle
            on={!!channels['web_push']?.enabled}
            onClick={toggleWebPush}
            loading={busy === 'web_push'}
            disabled={!pushSupported() || !VAPID_PUBLIC_KEY}
          />
        </div>

        {/* Zalo */}
        <div className="p-5 space-y-3">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="p-2 bg-[#0C0F14] border border-[#232B36] rounded-lg"><MessageCircle className="w-5 h-5 text-[#2E6FF2]" /></div>
              <div>
                <h3 className="text-[14px] font-bold text-[#F7F9FB]">Zalo OA</h3>
                <p className="text-[12px] text-[#97A1B0]">Follow Official Account và dán Zalo User ID để nhận cảnh báo qua Zalo.</p>
              </div>
            </div>
            <Toggle on={!!channels['zalo']?.enabled} onClick={toggleZalo} loading={busy === 'zalo'} disabled={!channels['zalo']?.config_json?.user_id} />
          </div>
          <div className="flex gap-2 pl-12">
            <input
              type="text"
              value={zaloId}
              onChange={(e) => setZaloId(e.target.value)}
              placeholder="Zalo User ID (vd: 1234567890123456789)"
              className="flex-grow h-9 bg-[#0C0F14] border border-[#232B36] rounded-lg px-3 text-[13px] text-[#E4E8EE] outline-none focus:border-[#2E6FF2]"
            />
            <button
              onClick={saveZalo}
              disabled={busy === 'zalo'}
              className="h-9 px-4 bg-[#2E6FF2] hover:opacity-90 text-white font-semibold rounded-lg text-[13px] disabled:opacity-50 flex items-center gap-1.5"
            >
              {busy === 'zalo' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
              Liên kết
            </button>
          </div>
        </div>
      </div>

      {/* Loại sự kiện */}
      <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-5 space-y-1">
        <h3 className="text-[14px] font-bold text-[#F7F9FB] mb-2">Loại sự kiện muốn nhận</h3>
        <p className="text-[12px] text-[#97A1B0] mb-3">Áp dụng cho mọi kênh đang bật ở trên.</p>
        <div className="divide-y divide-[#232B36]">
          {EVENT_TYPES.map((ev) => (
            <div key={ev.key} className="py-3 flex items-center justify-between gap-4">
              <div>
                <p className="text-[13px] font-semibold text-[#E4E8EE]">{ev.label}</p>
                <p className="text-[12px] text-[#97A1B0]">{ev.desc}</p>
              </div>
              <Toggle on={prefs[ev.key] !== false} onClick={() => toggleEvent(ev.key)} />
            </div>
          ))}
        </div>
      </div>

      <p className="text-[11px] text-[#6B7585] leading-relaxed">
        Công cụ hỗ trợ phân tích — KHÔNG phải lời khuyên đầu tư. Cảnh báo gửi sau phiên (EOD); một kênh lỗi không ảnh hưởng kênh khác.
      </p>
    </div>
  )
}
