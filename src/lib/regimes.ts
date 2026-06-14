// Chế độ thị trường (P3.2) — nhãn + màu cho trend, dùng chung Dashboard + Strategies.
export type Trend = 'up' | 'down' | 'side'

export const TRENDS: Record<Trend, { label: string; short: string; color: string; bg: string }> = {
  up:   { label: 'Tăng',     short: 'Tăng',     color: '#10B981', bg: 'bg-emerald-950/30 text-emerald-300 border-emerald-900/40' },
  down: { label: 'Giảm',     short: 'Giảm',     color: '#EF4444', bg: 'bg-red-950/30 text-red-300 border-red-900/40' },
  side: { label: 'Đi ngang', short: 'Đi ngang', color: '#EAB308', bg: 'bg-amber-950/30 text-amber-300 border-amber-900/40' },
}

export const trendLabel = (t: string): string => (TRENDS as any)[t]?.label || t
