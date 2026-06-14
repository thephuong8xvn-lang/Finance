import React, { useState, useEffect, useCallback } from 'react'
import { X, Sparkles, RefreshCw, AlertTriangle, Check } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/context/AuthContext'
import { formatNumber } from '@/lib/formatters'

interface Props {
  strategy: { id: string; code: string; name: string }
  onClose: () => void
  onApplied: () => void
}

interface OptRow {
  id: string
  status: 'queued' | 'running' | 'done' | 'failed'
  n_combinations: number | null
  in_sample_metric: number | null
  out_sample_metric: number | null
  overfit_flag: boolean
  best_params_json: any
  results_json: any[]
  error: string | null
  created_at: string
}

const paramLabel = (p: any): string => {
  const e = p?.entry || {}
  if (e.rule === 'cross_above') return `${e.fast}/${e.slow}`
  if (e.rule === 'rsi_cross_up') return `RSI ${e.threshold}/${p?.exit?.threshold}`
  return e.rule || '—'
}
const riskLabel = (p: any): string => {
  const r = p?.risk || {}
  return `SL ${r.stop_loss_pct}% · TP ${r.target_pct}%`
}

export const OptimizeModal: React.FC<Props> = ({ strategy, onClose, onApplied }) => {
  const { user } = useAuth()
  const [opt, setOpt] = useState<OptRow | null>(null)
  const [loading, setLoading] = useState(true)
  const [queueing, setQueueing] = useState(false)
  const [applying, setApplying] = useState(false)
  const [applied, setApplied] = useState(false)

  const fetchLatest = useCallback(async () => {
    if (!user) return
    const { data } = await supabase
      .from('strategy_optimizations')
      .select('*')
      .eq('strategy_id', strategy.id)
      .order('created_at', { ascending: false })
      .limit(1)
    setOpt((data && data[0]) as OptRow || null)
    setLoading(false)
  }, [user, strategy.id])

  useEffect(() => { fetchLatest() }, [fetchLatest])

  // Poll khi đang chờ/đang chạy (engine xử lý queue ở job nền)
  useEffect(() => {
    if (opt && (opt.status === 'queued' || opt.status === 'running')) {
      const t = setInterval(fetchLatest, 4000)
      return () => clearInterval(t)
    }
  }, [opt, fetchLatest])

  const runOptimize = async () => {
    if (!user) return
    setQueueing(true)
    const { error } = await supabase.from('strategy_optimizations').insert({
      strategy_id: strategy.id, user_id: user.id, status: 'queued',
    })
    if (!error) await fetchLatest()
    setQueueing(false)
  }

  const applyBest = async () => {
    if (!user || !opt?.best_params_json) return
    setApplying(true)
    // nạp config gốc để merge tham số tốt nhất (không ghi đè bản gốc)
    const { data: orig } = await supabase
      .from('strategies').select('config_json, layers').eq('id', strategy.id).single()
    const best = opt.best_params_json
    const merged = {
      ...(orig?.config_json || {}),
      entry: best.entry, exit: best.exit, risk: best.risk,
    }
    const suffix = Math.random().toString(36).slice(2, 6).toUpperCase()
    const { error } = await supabase.from('strategies').insert({
      code: `${strategy.code}_OPT_${suffix}`,
      name: `${strategy.name} (tối ưu)`,
      description: `Bản tối ưu tham số từ "${strategy.name}" — OOS ${formatNumber(Number(opt.out_sample_metric), 1)}%.`,
      owner_type: 'user', owner_user_id: user.id,
      config_json: merged, layers: orig?.layers || ['technical'],
      status: 'draft', is_public: false,
    })
    setApplying(false)
    if (!error) { setApplied(true); onApplied() }
  }

  const results = (opt?.results_json || []).slice(0, 12)

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
      <div className="bg-[#151A21] border border-[#232B36] rounded-xl w-full max-w-2xl max-h-[90vh] overflow-hidden shadow-2xl animate-in flex flex-col">
        <div className="flex justify-between items-center bg-[#0C0F14] px-5 py-4 border-b border-[#232B36]">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4.5 h-4.5 text-[#2E6FF2]" />
            <h3 className="text-[14px] font-bold text-[#F7F9FB]">Tối ưu tham số — {strategy.name}</h3>
          </div>
          <button onClick={onClose} className="text-[#97A1B0] hover:text-[#E4E8EE]"><X className="w-4.5 h-4.5" /></button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          <p className="text-[12px] text-[#97A1B0] leading-relaxed">
            Quét lưới tham số bằng walk-forward (in-sample / out-of-sample). Chọn theo hiệu suất
            <strong className="text-[#E4E8EE]"> ngoài mẫu (OOS)</strong> để tránh tối ưu khớp quá khứ.
            Áp tham số tốt nhất sẽ tạo một <strong className="text-[#E4E8EE]">bản nháp mới</strong> — không đụng chiến lược gốc.
          </p>

          {loading ? (
            <div className="text-[13px] text-[#6B7585] py-6 text-center">Đang tải…</div>
          ) : !opt ? (
            <div className="bg-[#0C0F14] border border-[#232B36] rounded-lg p-6 text-center space-y-3">
              <p className="text-[13px] text-[#97A1B0]">Chưa có lần tối ưu nào cho chiến lược này.</p>
              <button onClick={runOptimize} disabled={queueing}
                className="h-9 px-4 bg-[#2E6FF2] hover:opacity-90 disabled:opacity-50 text-white font-semibold rounded-lg text-[13px] inline-flex items-center gap-1.5">
                <RefreshCw className={`w-4 h-4 ${queueing ? 'animate-spin' : ''}`} /> Chạy tối ưu
              </button>
            </div>
          ) : opt.status === 'queued' || opt.status === 'running' ? (
            <div className="bg-amber-950/20 border border-amber-900/30 rounded-lg p-5 text-center space-y-2">
              <RefreshCw className="w-5 h-5 text-amber-400 animate-spin mx-auto" />
              <p className="text-[13px] text-amber-300">
                {opt.status === 'queued' ? 'Đã xếp hàng — sẽ chạy trong job tối ưu kế tiếp.' : 'Đang quét lưới tham số…'}
              </p>
              <p className="text-[11px] text-[#6B7585]">Cửa sổ này tự cập nhật khi có kết quả.</p>
            </div>
          ) : opt.status === 'failed' ? (
            <div className="bg-red-950/20 border border-red-900/30 rounded-lg p-4 space-y-3">
              <p className="text-[13px] text-red-300">Tối ưu thất bại: {opt.error || 'lỗi không rõ'}</p>
              <button onClick={runOptimize} disabled={queueing}
                className="h-8 px-3 border border-[#232B36] text-[#E4E8EE] hover:bg-[#1C232C] rounded-lg text-[12px]">Thử lại</button>
            </div>
          ) : (
            <>
              {/* Tổng quan best */}
              <div className="grid grid-cols-3 gap-3">
                <div className="bg-[#0C0F14] border border-[#232B36] rounded-lg p-3">
                  <div className="text-[10px] uppercase text-[#6B7585]">Tham số tốt nhất</div>
                  <div className="text-[13px] font-bold text-[#F7F9FB] mt-1">{paramLabel(opt.best_params_json)}</div>
                  <div className="text-[11px] text-[#97A1B0]">{riskLabel(opt.best_params_json)}</div>
                </div>
                <div className="bg-[#0C0F14] border border-[#232B36] rounded-lg p-3">
                  <div className="text-[10px] uppercase text-[#6B7585]">Return OOS</div>
                  <div className={`text-[16px] font-bold font-mono mt-1 ${Number(opt.out_sample_metric) >= 0 ? 'text-price-up' : 'text-price-down'}`}>
                    {Number(opt.out_sample_metric) >= 0 ? '+' : ''}{formatNumber(Number(opt.out_sample_metric), 1)}%
                  </div>
                  <div className="text-[11px] text-[#6B7585]">IS {formatNumber(Number(opt.in_sample_metric), 1)}%</div>
                </div>
                <div className="bg-[#0C0F14] border border-[#232B36] rounded-lg p-3">
                  <div className="text-[10px] uppercase text-[#6B7585]">Số tổ hợp</div>
                  <div className="text-[16px] font-bold font-mono text-[#E4E8EE] mt-1">{opt.n_combinations}</div>
                </div>
              </div>

              {opt.overfit_flag && (
                <div className="text-[12px] text-amber-300 bg-amber-950/20 border border-amber-900/30 rounded-lg px-3 py-2 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  Tổ hợp tốt nhất có dấu hiệu overfit (IS đẹp nhưng OOS yếu / quá ít lệnh) — cân nhắc kỹ.
                </div>
              )}

              {/* Bảng kết quả */}
              <div className="border border-[#232B36] rounded-lg overflow-hidden">
                <table className="w-full text-[12px]">
                  <thead>
                    <tr className="bg-[#0C0F14] text-[#6B7585] text-[10px] uppercase">
                      <th className="text-left px-3 py-2">Tham số</th>
                      <th className="text-left px-2 py-2">Risk</th>
                      <th className="text-right px-2 py-2">IS</th>
                      <th className="text-right px-2 py-2">OOS</th>
                      <th className="text-right px-2 py-2">Lệnh</th>
                      <th className="text-center px-2 py-2">Cờ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#232B36] font-mono tabular-nums">
                    {results.map((r, i) => (
                      <tr key={i} className={i === 0 ? 'bg-[#2E6FF2]/5' : 'hover:bg-[#1C232C]/30'}>
                        <td className="px-3 py-1.5 font-sans font-semibold text-[#F7F9FB]">{paramLabel(r.params)}</td>
                        <td className="px-2 py-1.5 font-sans text-[#97A1B0]">{riskLabel(r.params)}</td>
                        <td className={`text-right px-2 py-1.5 ${r.is_return_pct >= 0 ? 'text-price-up' : 'text-price-down'}`}>{formatNumber(r.is_return_pct, 1)}</td>
                        <td className={`text-right px-2 py-1.5 font-semibold ${r.oos_return_pct >= 0 ? 'text-price-up' : 'text-price-down'}`}>{formatNumber(r.oos_return_pct, 1)}</td>
                        <td className="text-right px-2 py-1.5 text-[#E4E8EE]">{r.oos_trades}</td>
                        <td className="text-center px-2 py-1.5">{r.overfit ? <span className="text-amber-400" title="overfit">⚠</span> : <span className="text-emerald-500">·</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-between gap-3 pt-1">
                <button onClick={runOptimize} disabled={queueing}
                  className="h-9 px-3 border border-[#232B36] text-[#97A1B0] hover:text-[#E4E8EE] hover:bg-[#1C232C] rounded-lg text-[12px] flex items-center gap-1.5">
                  <RefreshCw className={`w-3.5 h-3.5 ${queueing ? 'animate-spin' : ''}`} /> Chạy lại
                </button>
                {applied ? (
                  <span className="text-[13px] text-emerald-400 font-semibold flex items-center gap-1.5">
                    <Check className="w-4 h-4" /> Đã tạo bản nháp tối ưu
                  </span>
                ) : (
                  <button onClick={applyBest} disabled={applying}
                    className="h-9 px-4 bg-[#2E6FF2] hover:opacity-90 disabled:opacity-50 text-white font-semibold rounded-lg text-[13px] flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4" /> {applying ? 'Đang tạo…' : 'Áp tham số tốt nhất'}
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
