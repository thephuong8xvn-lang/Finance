// Tâm trạng giao dịch (P2.9) — nhãn, màu, emoji dùng chung cho sổ tay + báo cáo.
export type Mood = 'confident' | 'neutral' | 'anxious' | 'fomo' | 'fearful' | 'frustrated'

export const MOODS: Record<Mood, { label: string; emoji: string; color: string; bg: string }> = {
  confident:  { label: 'Tự tin',    emoji: '😎', color: '#10B981', bg: 'bg-emerald-950/30 text-emerald-300 border-emerald-900/40' },
  neutral:    { label: 'Bình thản', emoji: '😐', color: '#94A3B8', bg: 'bg-slate-800/40 text-slate-300 border-slate-700/40' },
  anxious:    { label: 'Lo lắng',   emoji: '😟', color: '#EAB308', bg: 'bg-amber-950/30 text-amber-300 border-amber-900/40' },
  fomo:       { label: 'FOMO',      emoji: '🤑', color: '#F97316', bg: 'bg-orange-950/30 text-orange-300 border-orange-900/40' },
  fearful:    { label: 'Sợ hãi',    emoji: '😨', color: '#EF4444', bg: 'bg-red-950/30 text-red-300 border-red-900/40' },
  frustrated: { label: 'Bực bội',   emoji: '😤', color: '#A855F7', bg: 'bg-purple-950/30 text-purple-300 border-purple-900/40' },
}

export const MOOD_ORDER: Mood[] = ['confident', 'neutral', 'anxious', 'fomo', 'fearful', 'frustrated']
