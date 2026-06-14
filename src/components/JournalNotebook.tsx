import React, { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/context/AuthContext'
import { Skeleton, EmptyState } from '@/components/FeedbackStates'
import { MOODS, MOOD_ORDER, type Mood } from '@/lib/moods'
import { NotebookPen, Link2, Tag, Trash2, ExternalLink } from 'lucide-react'

interface Entry {
  id: string
  entry_date: string
  trade_id: string | null
  mood: Mood
  content: string
  tags: string[]
  created_at: string
}
interface TradeOpt {
  id: string
  symbol: string
  entry_date: string
  status: string
}

export const JournalNotebook: React.FC = () => {
  const { user } = useAuth()
  const [loading, setLoading] = useState(true)
  const [entries, setEntries] = useState<Entry[]>([])
  const [trades, setTrades] = useState<TradeOpt[]>([])

  // form soạn nhanh
  const [mood, setMood] = useState<Mood>('neutral')
  const [content, setContent] = useState('')
  const [tradeId, setTradeId] = useState('')
  const [tagsInput, setTagsInput] = useState('')
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const fetchAll = async () => {
    if (!user) return
    setLoading(true)
    const [{ data: e }, { data: t }] = await Promise.all([
      supabase.from('journal_entries').select('*').order('entry_date', { ascending: false }).order('created_at', { ascending: false }),
      supabase.from('trade_journal').select('id,symbol,entry_date,status').order('entry_date', { ascending: false }),
    ])
    setEntries((e as Entry[]) || [])
    setTrades((t as TradeOpt[]) || [])
    setLoading(false)
  }
  useEffect(() => { fetchAll() }, [user])

  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault()
    if (!user || !content.trim()) { setErr('Hãy viết nội dung ghi chú.'); return }
    setSaving(true); setErr(null)
    const tags = tagsInput.split(',').map(s => s.trim()).filter(Boolean)
    const { error } = await supabase.from('journal_entries').insert({
      user_id: user.id, mood, content: content.trim(),
      trade_id: tradeId || null, tags,
    })
    if (error) { setErr(error.message); setSaving(false); return }
    setContent(''); setTagsInput(''); setTradeId(''); setMood('neutral')
    setSaving(false)
    fetchAll()
  }

  const remove = async (id: string) => {
    if (!window.confirm('Xóa ghi chú này?')) return
    await supabase.from('journal_entries').delete().eq('id', id)
    fetchAll()
  }

  const tradeOf = (id: string | null) => id ? trades.find(t => t.id === id) : null

  // gom theo ngày
  const grouped = entries.reduce<Record<string, Entry[]>>((acc, e) => {
    (acc[e.entry_date] = acc[e.entry_date] || []).push(e)
    return acc
  }, {})

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      {/* Soạn nhanh */}
      <form onSubmit={submit} className="bg-[#151A21] border border-[#232B36] rounded-xl p-5 space-y-4 h-fit">
        <h3 className="text-[14px] font-bold text-[#F7F9FB] flex items-center gap-2">
          <NotebookPen className="w-4 h-4 text-[#2E6FF2]" /> Ghi chú nhanh
        </h3>

        <div className="space-y-1.5">
          <label className="text-[10px] uppercase text-[#6B7585] font-semibold">Tâm trạng</label>
          <div className="grid grid-cols-3 gap-1.5">
            {MOOD_ORDER.map(m => (
              <button key={m} type="button" onClick={() => setMood(m)}
                className={`py-1.5 rounded-lg text-[11px] font-semibold border transition-all flex flex-col items-center gap-0.5 ${
                  mood === m ? MOODS[m].bg : 'border-[#232B36] text-[#97A1B0] hover:bg-[#1C232C]'}`}>
                <span className="text-[15px]">{MOODS[m].emoji}</span>
                {MOODS[m].label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-[10px] uppercase text-[#6B7585] font-semibold">Nội dung</label>
          <textarea value={content} onChange={e => setContent(e.target.value)} rows={4}
            placeholder="Hôm nay tôi cảm thấy... lý do vào/thoát lệnh, bài học..."
            className="w-full bg-[#0C0F14] border border-[#232B36] rounded-lg px-3 py-2 text-[13px] text-[#E4E8EE] outline-none focus:border-[#2E6FF2] resize-none" />
        </div>

        <div className="space-y-1.5">
          <label className="text-[10px] uppercase text-[#6B7585] font-semibold flex items-center gap-1"><Link2 className="w-3 h-3" /> Gắn lệnh (tùy chọn)</label>
          <select value={tradeId} onChange={e => setTradeId(e.target.value)}
            className="w-full h-9 bg-[#0C0F14] border border-[#232B36] rounded-lg px-2 text-[13px] text-[#E4E8EE] outline-none">
            <option value="">— Không gắn —</option>
            {trades.map(t => (
              <option key={t.id} value={t.id}>
                {t.symbol} · {new Date(t.entry_date).toLocaleDateString('vi-VN')} · {t.status === 'open' ? 'mở' : 'đã đóng'}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <label className="text-[10px] uppercase text-[#6B7585] font-semibold flex items-center gap-1"><Tag className="w-3 h-3" /> Tags (phẩy cách)</label>
          <input value={tagsInput} onChange={e => setTagsInput(e.target.value)} placeholder="kỷ luật, fomo, bài học"
            className="w-full h-9 bg-[#0C0F14] border border-[#232B36] rounded-lg px-3 text-[13px] text-[#E4E8EE] outline-none focus:border-[#2E6FF2]" />
        </div>

        {err && <div className="text-[12px] text-red-300 bg-red-950/20 border border-red-900/30 rounded-lg p-2.5">{err}</div>}

        <button type="submit" disabled={saving}
          className="w-full h-10 bg-[#2E6FF2] hover:opacity-90 disabled:opacity-50 text-white font-bold rounded-lg text-[13px]">
          {saving ? 'Đang lưu...' : 'Lưu ghi chú'}
        </button>
      </form>

      {/* Timeline */}
      <div className="lg:col-span-2">
        {loading ? (
          <div className="space-y-4"><Skeleton className="h-24 w-full" /><Skeleton className="h-24 w-full" /></div>
        ) : entries.length === 0 ? (
          <EmptyState icon={NotebookPen} title="Sổ tay còn trống"
            description="Ghi lại cảm xúc và lý do mỗi quyết định giao dịch — dữ liệu này sẽ thành thống kê tâm lý ở mục Báo cáo." />
        ) : (
          <div className="space-y-6">
            {Object.entries(grouped).map(([date, items]) => (
              <div key={date}>
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#6B7585] mb-2 pl-1">
                  {new Date(date).toLocaleDateString('vi-VN', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' })}
                </div>
                <div className="space-y-3">
                  {items.map(e => {
                    const tr = tradeOf(e.trade_id)
                    return (
                      <div key={e.id} className="bg-[#151A21] border border-[#232B36] rounded-xl p-4 group">
                        <div className="flex items-start justify-between gap-3">
                          <span className={`text-[11px] font-semibold px-2 py-1 rounded-lg border ${MOODS[e.mood].bg} flex items-center gap-1 shrink-0`}>
                            <span>{MOODS[e.mood].emoji}</span> {MOODS[e.mood].label}
                          </span>
                          <button onClick={() => remove(e.id)}
                            className="text-[#6B7585] hover:text-red-400 opacity-0 group-hover:opacity-100 transition-opacity">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                        <p className="text-[13px] text-[#E4E8EE] mt-2.5 whitespace-pre-wrap leading-relaxed">{e.content}</p>
                        <div className="flex flex-wrap items-center gap-2 mt-3">
                          {tr && (
                            <Link to={`/journal/${tr.id}`}
                              className="text-[11px] px-2 py-0.5 rounded bg-[#2E6FF2]/10 text-[#2E6FF2] border border-[#2E6FF2]/20 flex items-center gap-1 hover:bg-[#2E6FF2]/20">
                              <Link2 className="w-3 h-3" /> {tr.symbol} <ExternalLink className="w-3 h-3" />
                            </Link>
                          )}
                          {e.tags.map(t => (
                            <span key={t} className="text-[11px] px-2 py-0.5 rounded bg-[#1C232C] text-[#97A1B0] border border-[#232B36]">#{t}</span>
                          ))}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
