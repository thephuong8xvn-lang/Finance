import React, { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { GitBranch, Plus, FlaskConical, Trash2, Globe, Lock, Sparkles } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/context/AuthContext'
import { Skeleton, EmptyState } from '@/components/FeedbackStates'
import { OptimizeModal } from '@/components/OptimizeModal'
import { trendLabel } from '@/lib/regimes'
import { formatNumber } from '@/lib/formatters'

interface Strategy {
  id: string
  code: string
  name: string
  description: string | null
  owner_type: 'system' | 'user'
  owner_user_id: string | null
  status: string
  is_public: boolean
  latest_backtest_id: string | null
  config_json?: any
  backtest?: any
}

const STATUS_LABELS: Record<string, { label: string; cls: string }> = {
  draft: { label: 'Bản nháp', cls: 'bg-[#1C232C] text-[#97A1B0] border-[#232B36]' },
  backtesting: { label: 'Đang kiểm định...', cls: 'bg-amber-500/10 text-amber-400 border-amber-500/20' },
  validated: { label: 'Đã kiểm chứng', cls: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' },
  live: { label: 'Đang chạy', cls: 'bg-[#2E6FF2]/10 text-[#2E6FF2] border-[#2E6FF2]/20' },
  retired: { label: 'Ngừng dùng', cls: 'bg-[#1C232C] text-[#6B7585] border-[#232B36]' },
}

export const Strategies: React.FC = () => {
  const { user } = useAuth()
  const [loading, setLoading] = useState(true)
  const [strategies, setStrategies] = useState<Strategy[]>([])
  const [optimizeFor, setOptimizeFor] = useState<Strategy | null>(null)

  const fetchData = async () => {
    setLoading(true)
    const { data: strats } = await supabase
      .from('strategies')
      .select('id, code, name, description, owner_type, owner_user_id, status, is_public, latest_backtest_id, config_json')
      .order('owner_type')
      .order('name')
    const list = (strats as Strategy[]) || []

    const btIds = list.map(s => s.latest_backtest_id).filter(Boolean)
    if (btIds.length > 0) {
      const { data: bts } = await supabase
        .from('backtest_results')
        .select('id, total_return_pct, sharpe_ratio, max_drawdown_pct, win_rate_pct, alpha_vs_benchmark, total_trades, validation_method, is_overfit_warning')
        .in('id', btIds as string[])
      const btMap = Object.fromEntries((bts || []).map(b => [b.id, b]))
      list.forEach(s => { if (s.latest_backtest_id) s.backtest = btMap[s.latest_backtest_id] })
    }
    setStrategies(list)
    setLoading(false)
  }
  useEffect(() => { fetchData() }, [user])

  const requestBacktest = async (s: Strategy) => {
    await supabase.from('strategies').update({ status: 'backtesting' }).eq('id', s.id)
    fetchData()
  }

  const deleteStrategy = async (s: Strategy) => {
    if (!window.confirm(`Xóa chiến lược "${s.name}"? Tín hiệu đã sinh cũng bị xóa theo.`)) return
    await supabase.from('strategies').delete().eq('id', s.id)
    fetchData()
  }

  const renderCard = (s: Strategy) => {
    const st = STATUS_LABELS[s.status] || STATUS_LABELS.draft
    const bt = s.backtest
    const mine = s.owner_user_id === user?.id
    return (
      <div key={s.id} className="bg-[#151A21] border border-[#232B36] rounded-xl p-5 space-y-3 hover:border-[#2F3947] transition-colors">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-[15px] font-bold text-[#F7F9FB] flex items-center gap-2">
              {s.name}
              {s.owner_type === 'user' && (
                s.is_public ? <Globe className="w-3.5 h-3.5 text-[#6B7585]" /> : <Lock className="w-3.5 h-3.5 text-[#6B7585]" />
              )}
            </h3>
            <div className="text-[11px] text-[#6B7585] font-mono mt-0.5">{s.code}</div>
          </div>
          <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border whitespace-nowrap ${st.cls}`}>
            {st.label}
          </span>
        </div>

        {s.description && <p className="text-[12px] text-[#97A1B0] leading-relaxed line-clamp-3">{s.description}</p>}

        {s.config_json?.preferred_regimes?.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] text-[#6B7585] uppercase tracking-wider">Chỉ vào lệnh khi thị trường:</span>
            {s.config_json.preferred_regimes.map((t: string) => (
              <span key={t} className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#2E6FF2]/10 border border-[#2E6FF2]/20 text-[#2E6FF2]">
                {trendLabel(t)}
              </span>
            ))}
          </div>
        )}

        {bt ? (
          <div className="grid grid-cols-3 gap-2 pt-1">
            {[
              { label: 'Return', value: `${Number(bt.total_return_pct) >= 0 ? '+' : ''}${formatNumber(Number(bt.total_return_pct), 1)}%`, up: Number(bt.total_return_pct) >= 0 },
              { label: 'Alpha vs VNI', value: `${Number(bt.alpha_vs_benchmark) >= 0 ? '+' : ''}${formatNumber(Number(bt.alpha_vs_benchmark), 1)}%`, up: Number(bt.alpha_vs_benchmark) >= 0 },
              { label: 'Sharpe', value: formatNumber(Number(bt.sharpe_ratio), 2), up: Number(bt.sharpe_ratio) >= 1 },
              { label: 'Max DD', value: `${formatNumber(Number(bt.max_drawdown_pct), 1)}%`, up: false },
              { label: 'Win rate', value: `${formatNumber(Number(bt.win_rate_pct), 0)}%`, up: Number(bt.win_rate_pct) >= 50 },
              { label: 'Lệnh', value: String(bt.total_trades), up: true },
            ].map(k => (
              <div key={k.label} className="bg-[#0C0F14] border border-[#232B36]/40 rounded-lg p-2 text-center">
                <div className="text-[9px] uppercase text-[#6B7585]">{k.label}</div>
                <div className={`text-[13px] font-bold font-mono ${k.label === 'Return' || k.label === 'Alpha vs VNI' ? (k.up ? 'text-price-up' : 'text-price-down') : 'text-[#E4E8EE]'}`}>
                  {k.value}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-[11px] text-[#6B7585] italic">Chưa có kết quả backtest.</p>
        )}

        {bt?.is_overfit_warning && (
          <div className="text-[11px] text-amber-400 bg-amber-950/20 border border-amber-900/30 rounded-lg px-3 py-1.5">
            ⚠ Kết quả đẹp bất thường / ít lệnh — cẩn trọng overfit.
          </div>
        )}

        {user && (
          <button onClick={() => setOptimizeFor(s)}
            className="w-full h-8 border border-[#232B36] hover:border-[#2E6FF2]/40 text-[#97A1B0] hover:text-[#2E6FF2] rounded-lg text-[12px] font-semibold flex items-center justify-center gap-1.5 transition-colors">
            <Sparkles className="w-3.5 h-3.5" /> Tối ưu tham số
          </button>
        )}

        {mine && (
          <div className="flex gap-2 pt-1">
            {(s.status === 'draft' || s.status === 'validated') && (
              <button onClick={() => requestBacktest(s)}
                className="flex-1 h-8 border border-[#2E6FF2]/40 text-[#2E6FF2] hover:bg-[#2E6FF2]/10 rounded-lg text-[12px] font-semibold flex items-center justify-center gap-1.5 transition-colors">
                <FlaskConical className="w-3.5 h-3.5" /> Chạy backtest
              </button>
            )}
            {s.status === 'backtesting' && (
              <div className="flex-1 h-8 text-[11px] text-amber-400 flex items-center justify-center">
                Đã xếp hàng — chạy trong job EOD kế tiếp
              </div>
            )}
            <button onClick={() => deleteStrategy(s)}
              className="h-8 px-2.5 border border-[#232B36] text-[#6B7585] hover:text-red-400 hover:border-red-900/40 rounded-lg transition-colors">
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    )
  }

  const system = strategies.filter(s => s.owner_type === 'system')
  const mine = strategies.filter(s => s.owner_type === 'user' && s.owner_user_id === user?.id)
  const community = strategies.filter(s => s.owner_type === 'user' && s.owner_user_id !== user?.id)

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-1/3" />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Skeleton className="h-56 w-full" /><Skeleton className="h-56 w-full" />
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-[24px] font-bold text-[#F7F9FB] tracking-tight flex items-center gap-2">
            <GitBranch className="w-6 h-6 text-[#2E6FF2]" /> Thư viện chiến lược
          </h1>
          <p className="text-[13px] text-[#97A1B0]">
            Chiến lược hệ thống đã backtest + chiến lược bạn tự tạo bằng trình thiết kế không-code.
          </p>
        </div>
        <div className="flex gap-2">
          <Link to="/strategies/leaderboard"
            className="h-9 px-3 border border-[#232B36] hover:border-[#EAB308]/40 text-[#E4E8EE] font-semibold rounded-lg text-[13px] flex items-center gap-1.5 w-fit transition-colors">
            🏆 Xếp hạng
          </Link>
          <Link to="/strategies/new"
            className="h-9 px-3 bg-[#2E6FF2] hover:opacity-90 text-white font-semibold rounded-lg text-[13px] flex items-center gap-1.5 w-fit">
            <Plus className="w-4 h-4" /> Tạo chiến lược
          </Link>
        </div>
      </div>

      <section className="space-y-3">
        <h2 className="text-[15px] font-bold text-[#F7F9FB]">Chiến lược hệ thống</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">{system.map(renderCard)}</div>
      </section>

      <section className="space-y-3">
        <h2 className="text-[15px] font-bold text-[#F7F9FB]">Của tôi ({mine.length})</h2>
        {mine.length === 0 ? (
          <EmptyState icon={GitBranch} title="Chưa có chiến lược riêng"
            description='Bấm "Tạo chiến lược" để thiết kế luật vào/thoát lệnh không cần code, rồi chạy backtest kiểm chứng.' />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">{mine.map(renderCard)}</div>
        )}
      </section>

      {community.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-[15px] font-bold text-[#F7F9FB]">Cộng đồng (đã kiểm chứng)</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">{community.map(renderCard)}</div>
        </section>
      )}

      {optimizeFor && (
        <OptimizeModal
          strategy={optimizeFor}
          onClose={() => setOptimizeFor(null)}
          onApplied={fetchData}
        />
      )}
    </div>
  )
}
