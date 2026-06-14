import React, { useState, useEffect } from 'react'
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts'
import { Briefcase, Plus, ArrowUpRight, ArrowDownRight } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/context/AuthContext'
import { Skeleton, EmptyState } from '@/components/FeedbackStates'
import { PortfolioRisk } from '@/components/PortfolioRisk'
import { formatNumber, formatVND, formatVolume } from '@/lib/formatters'

interface Portfolio {
  id: string
  name: string
  initial_capital: number
  cash_balance: number
  created_at: string
}

export const Paper: React.FC = () => {
  const { user } = useAuth()

  const [loading, setLoading] = useState(true)
  const [portfolios, setPortfolios] = useState<Portfolio[]>([])
  const [active, setActive] = useState<Portfolio | null>(null)
  const [positions, setPositions] = useState<any[]>([])
  const [trades, setTrades] = useState<any[]>([])
  const [equity, setEquity] = useState<any[]>([])
  const [latestPrices, setLatestPrices] = useState<Record<string, number>>({})

  // form tạo danh mục
  const [showCreate, setShowCreate] = useState(false)
  const [newName, setNewName] = useState('')
  const [newCapital, setNewCapital] = useState<number>(100)

  // form đặt lệnh ảo
  const [orderSide, setOrderSide] = useState<'buy' | 'sell'>('buy')
  const [orderSymbol, setOrderSymbol] = useState('')
  const [orderQty, setOrderQty] = useState<number>(100)
  const [orderPrice, setOrderPrice] = useState<number>(0) // nghìn đồng trên UI
  const [orderMsg, setOrderMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const fetchPortfolios = async () => {
    if (!user) return
    setLoading(true)
    const { data } = await supabase
      .from('paper_portfolios')
      .select('*')
      .order('created_at', { ascending: true })
    const list = (data as Portfolio[]) || []
    setPortfolios(list)
    setActive(prev => list.find(p => p.id === prev?.id) || list[0] || null)
    setLoading(false)
  }
  useEffect(() => { fetchPortfolios() }, [user])

  const fetchDetail = async (pf: Portfolio) => {
    const [{ data: pos }, { data: trd }, { data: eq }] = await Promise.all([
      supabase.from('paper_positions').select('*').eq('portfolio_id', pf.id).gt('quantity', 0),
      supabase.from('paper_trades').select('*').eq('portfolio_id', pf.id).order('created_at', { ascending: false }).limit(30),
      supabase.from('paper_equity_history').select('*').eq('portfolio_id', pf.id).order('date', { ascending: true }),
    ])
    setPositions(pos || [])
    setTrades(trd || [])

    // giá mới nhất cho định giá vị thế
    const syms = (pos || []).map(p => p.symbol)
    let priceMap: Record<string, number> = {}
    if (syms.length > 0) {
      const { data: snap } = await supabase
        .from('stock_snapshot')
        .select('symbol, close')
        .in('symbol', syms)
      priceMap = Object.fromEntries((snap || []).map(s => [s.symbol, Number(s.close)]))
    }
    setLatestPrices(priceMap)

    // equity curve + so VN-Index cùng kỳ
    const eqRows = eq || []
    if (eqRows.length > 0) {
      const from = eqRows[0].date
      const { data: idx } = await supabase
        .from('index_history')
        .select('date, close')
        .gte('date', from)
        .order('date', { ascending: true })
      const idxMap = Object.fromEntries((idx || []).map(r => [r.date, Number(r.close)]))
      const baseIdx = idx && idx.length > 0 ? Number(idx[0].close) : null
      setEquity(eqRows.map(r => ({
        date: new Date(r.date).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' }),
        'Danh mục': Number(((Number(r.equity) / pf.initial_capital - 1) * 100).toFixed(2)),
        'VN-Index': baseIdx && idxMap[r.date] ? Number(((idxMap[r.date] / baseIdx - 1) * 100).toFixed(2)) : null,
      })))
    } else {
      setEquity([])
    }
  }
  useEffect(() => { if (active) fetchDetail(active) }, [active?.id])

  const createPortfolio = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user || !newName.trim() || newCapital <= 0) return
    const capital = newCapital * 1e6 // UI nhập triệu đồng
    const { error } = await supabase.from('paper_portfolios').insert({
      user_id: user.id, name: newName.trim(),
      initial_capital: capital, cash_balance: capital,
    })
    if (!error) {
      setNewName(''); setShowCreate(false)
      fetchPortfolios()
    }
  }

  const placeOrder = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!active || !orderSymbol || orderQty <= 0 || orderPrice <= 0) return
    setSubmitting(true)
    setOrderMsg(null)
    try {
      const fn = orderSide === 'buy' ? 'paper_buy' : 'paper_sell'
      const { data, error } = await supabase.rpc(fn, {
        p_portfolio_id: active.id,
        p_symbol: orderSymbol.toUpperCase(),
        p_qty: orderQty,
        p_price: orderPrice * 1000, // nghìn đồng -> đồng
      })
      if (error) throw error
      if (data?.ok) {
        const extra = orderSide === 'sell' && data.net_pnl != null
          ? ` · P&L: ${Number(data.net_pnl) >= 0 ? '+' : ''}${formatVND(Number(data.net_pnl))}`
          : data.lock_until ? ` · Bán được từ ${new Date(data.lock_until).toLocaleDateString('vi-VN')} (T+2)` : ''
        setOrderMsg({ ok: true, text: `Khớp lệnh ${orderSide === 'buy' ? 'MUA' : 'BÁN'} ${orderQty} ${orderSymbol.toUpperCase()}${extra}` })
        const { data: pf } = await supabase.from('paper_portfolios').select('*').eq('id', active.id).single()
        if (pf) {
          setActive(pf as Portfolio)
          setPortfolios(prev => prev.map(p => p.id === pf.id ? pf as Portfolio : p))
          fetchDetail(pf as Portfolio)
        }
      } else {
        setOrderMsg({ ok: false, text: data?.error || 'Lệnh bị từ chối.' })
      }
    } catch (err: any) {
      setOrderMsg({ ok: false, text: err.message || 'Lỗi đặt lệnh.' })
    } finally {
      setSubmitting(false)
    }
  }

  const positionsValue = positions.reduce((acc, p) =>
    acc + Number(p.quantity) * (latestPrices[p.symbol] || Number(p.avg_cost)), 0)
  const totalEquity = active ? Number(active.cash_balance) + positionsValue : 0
  const totalPnlPct = active ? (totalEquity / Number(active.initial_capital) - 1) * 100 : 0

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-1/3" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-[24px] font-bold text-[#F7F9FB] tracking-tight flex items-center gap-2">
            <Briefcase className="w-6 h-6 text-[#2E6FF2]" /> Mô phỏng giao dịch
          </h1>
          <p className="text-[13px] text-[#97A1B0]">
            Danh mục ảo, tách biệt hoàn toàn sổ lệnh thật — đủ phí, thuế bán 0.1%, lô 100, T+2.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {portfolios.length > 0 && (
            <select
              value={active?.id || ''}
              onChange={(e) => setActive(portfolios.find(p => p.id === e.target.value) || null)}
              className="h-9 bg-[#151A21] border border-[#232B36] rounded-lg px-3 text-[13px] text-[#E4E8EE] outline-none"
            >
              {portfolios.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          )}
          <button onClick={() => setShowCreate(!showCreate)}
            className="h-9 px-3 bg-[#2E6FF2] hover:opacity-90 text-white font-semibold rounded-lg text-[13px] flex items-center gap-1.5">
            <Plus className="w-4 h-4" /> Danh mục mới
          </button>
        </div>
      </div>

      {showCreate && (
        <form onSubmit={createPortfolio} className="bg-[#151A21] border border-[#232B36] rounded-xl p-5 flex flex-col md:flex-row gap-4 md:items-end animate-in">
          <div className="space-y-1.5 flex-1">
            <label className="text-[11px] font-semibold uppercase tracking-wider text-[#97A1B0]">Tên danh mục</label>
            <input value={newName} onChange={(e) => setNewName(e.target.value)} required placeholder="Ví dụ: Thử chiến lược MA"
              className="w-full h-10 bg-[#0C0F14] border border-[#232B36] rounded-lg px-3 text-[13px] text-[#E4E8EE] outline-none focus:border-[#2E6FF2]" />
          </div>
          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold uppercase tracking-wider text-[#97A1B0]">Vốn ban đầu (triệu đồng)</label>
            <input type="number" value={newCapital || ''} onChange={(e) => setNewCapital(Number(e.target.value))} required min={1}
              className="w-full md:w-44 h-10 bg-[#0C0F14] border border-[#232B36] rounded-lg px-3 text-[13px] text-[#E4E8EE] outline-none focus:border-[#2E6FF2] font-mono" />
          </div>
          <button type="submit" className="h-10 px-5 bg-[#2E6FF2] hover:opacity-90 text-white font-semibold rounded-lg text-[13px]">
            Tạo danh mục ảo
          </button>
        </form>
      )}

      {!active ? (
        <EmptyState icon={Briefcase} title="Chưa có danh mục mô phỏng"
          description="Tạo danh mục ảo với số vốn tùy chọn để thử chiến lược trước khi dùng tiền thật." />
      ) : (
        <>
          {/* KPI */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-4">
              <div className="text-[11px] uppercase text-[#6B7585] font-semibold">Tổng tài sản</div>
              <div className="text-[20px] font-bold text-[#F7F9FB] font-mono mt-1">{formatVND(totalEquity)}</div>
            </div>
            <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-4">
              <div className="text-[11px] uppercase text-[#6B7585] font-semibold">Lãi/lỗ tổng</div>
              <div className={`text-[20px] font-bold font-mono mt-1 flex items-center gap-1 ${totalPnlPct >= 0 ? 'text-price-up' : 'text-price-down'}`}>
                {totalPnlPct >= 0 ? <ArrowUpRight className="w-4 h-4" /> : <ArrowDownRight className="w-4 h-4" />}
                {totalPnlPct >= 0 ? '+' : ''}{formatNumber(totalPnlPct, 2)}%
              </div>
            </div>
            <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-4">
              <div className="text-[11px] uppercase text-[#6B7585] font-semibold">Tiền mặt</div>
              <div className="text-[20px] font-bold text-[#F7F9FB] font-mono mt-1">{formatVND(Number(active.cash_balance))}</div>
            </div>
            <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-4">
              <div className="text-[11px] uppercase text-[#6B7585] font-semibold">Vị thế mở</div>
              <div className="text-[20px] font-bold text-[#F7F9FB] font-mono mt-1">{positions.length}</div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Đặt lệnh ảo */}
            <form onSubmit={placeOrder} className="bg-[#151A21] border border-[#232B36] rounded-xl p-5 space-y-4 h-fit">
              <h3 className="text-[14px] font-bold text-[#F7F9FB]">Đặt lệnh ảo</h3>
              <div className="flex gap-1 bg-[#0C0F14] p-1 rounded-lg border border-[#232B36]">
                {(['buy', 'sell'] as const).map(s => (
                  <button key={s} type="button" onClick={() => setOrderSide(s)}
                    className={`flex-1 py-1.5 rounded-md text-[12px] font-bold transition-all ${
                      orderSide === s
                        ? s === 'buy' ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'
                        : 'text-[#97A1B0]'
                    }`}>
                    {s === 'buy' ? 'MUA' : 'BÁN'}
                  </button>
                ))}
              </div>
              <div className="space-y-1.5">
                <label className="text-[10px] uppercase text-[#6B7585]">Mã cổ phiếu</label>
                <input value={orderSymbol} onChange={(e) => setOrderSymbol(e.target.value.toUpperCase())} required placeholder="HPG"
                  className="w-full h-9 bg-[#0C0F14] border border-[#232B36] rounded-lg px-3 text-[13px] text-[#E4E8EE] outline-none focus:border-[#2E6FF2] font-mono" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-[10px] uppercase text-[#6B7585]">Khối lượng (lô 100)</label>
                  <input type="number" step={100} min={100} value={orderQty || ''} onChange={(e) => setOrderQty(Number(e.target.value))} required
                    className="w-full h-9 bg-[#0C0F14] border border-[#232B36] rounded-lg px-3 text-[13px] text-[#E4E8EE] outline-none font-mono" />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] uppercase text-[#6B7585]">Giá (nghìn đồng)</label>
                  <input type="number" step="0.01" min={0.01} value={orderPrice || ''} onChange={(e) => setOrderPrice(Number(e.target.value))} required
                    className="w-full h-9 bg-[#0C0F14] border border-[#232B36] rounded-lg px-3 text-[13px] text-[#E4E8EE] outline-none font-mono" />
                </div>
              </div>
              {orderMsg && (
                <div className={`text-[12px] p-2.5 rounded-lg border ${orderMsg.ok
                  ? 'bg-emerald-950/20 border-emerald-900/30 text-emerald-300'
                  : 'bg-red-950/20 border-red-900/30 text-red-300'}`}>
                  {orderMsg.text}
                </div>
              )}
              <button type="submit" disabled={submitting}
                className={`w-full h-10 text-white text-[13px] font-bold rounded-lg transition-all disabled:opacity-50 ${
                  orderSide === 'buy' ? 'bg-emerald-600 hover:bg-emerald-500' : 'bg-red-600 hover:bg-red-500'}`}>
                {submitting ? 'Đang khớp...' : orderSide === 'buy' ? 'Mua (ảo)' : 'Bán (ảo)'}
              </button>
              <p className="text-[11px] text-[#6B7585]">
                Phí theo hồ sơ + thuế bán 0.1% được trừ tự động. Cổ phiếu mua xong khóa T+2.
              </p>
            </form>

            {/* Vị thế + equity */}
            <div className="lg:col-span-2 space-y-6">
              <div className="bg-[#151A21] border border-[#232B36] rounded-xl overflow-hidden">
                <div className="px-5 py-3.5 border-b border-[#232B36]">
                  <h3 className="text-[14px] font-bold text-[#F7F9FB]">Vị thế đang nắm</h3>
                </div>
                {positions.length === 0 ? (
                  <p className="text-[12px] text-[#6B7585] px-5 py-6 text-center">Chưa có vị thế nào.</p>
                ) : (
                  <table className="w-full text-[13px]">
                    <thead>
                      <tr className="bg-[#0C0F14] text-[#6B7585] text-[11px] uppercase">
                        <th className="text-left px-5 py-2.5 font-semibold">Mã</th>
                        <th className="text-right px-4 py-2.5 font-semibold">KL</th>
                        <th className="text-right px-4 py-2.5 font-semibold">Giá vốn</th>
                        <th className="text-right px-4 py-2.5 font-semibold">Giá hiện tại</th>
                        <th className="text-right px-4 py-2.5 font-semibold">Unrealized</th>
                        <th className="text-right px-5 py-2.5 font-semibold">Bán được từ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#232B36] font-mono tabular-nums">
                      {positions.map(p => {
                        const cur = latestPrices[p.symbol]
                        const pnlPct = cur ? (cur / Number(p.avg_cost) - 1) * 100 : null
                        return (
                          <tr key={p.symbol} className="hover:bg-[#1C232C]/30">
                            <td className="px-5 py-3 font-sans font-bold text-[#F7F9FB]">{p.symbol}</td>
                            <td className="text-right px-4 py-3 text-[#E4E8EE]">{formatVolume(Number(p.quantity))}</td>
                            <td className="text-right px-4 py-3 text-[#E4E8EE]">{formatNumber(Number(p.avg_cost) / 1000, 2)}</td>
                            <td className="text-right px-4 py-3 text-[#E4E8EE]">{cur ? formatNumber(cur / 1000, 2) : '—'}</td>
                            <td className={`text-right px-4 py-3 font-semibold ${pnlPct == null ? 'text-[#97A1B0]' : pnlPct >= 0 ? 'text-price-up' : 'text-price-down'}`}>
                              {pnlPct != null ? `${pnlPct >= 0 ? '+' : ''}${formatNumber(pnlPct, 2)}%` : '—'}
                            </td>
                            <td className="text-right px-5 py-3 text-[#97A1B0] font-sans text-[12px]">
                              {p.t_plus_lock_until && new Date(p.t_plus_lock_until) > new Date()
                                ? new Date(p.t_plus_lock_until).toLocaleDateString('vi-VN')
                                : 'Bán được'}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                )}
              </div>

              {equity.length > 1 && (
                <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-5">
                  <h3 className="text-[14px] font-bold text-[#F7F9FB] mb-4">Hiệu suất danh mục vs VN-Index (%)</h3>
                  <ResponsiveContainer width="100%" height={260}>
                    <LineChart data={equity} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#232B36" />
                      <XAxis dataKey="date" tick={{ fill: '#6B7585', fontSize: 11 }} />
                      <YAxis tick={{ fill: '#6B7585', fontSize: 11 }} />
                      <Tooltip contentStyle={{ background: '#151A21', border: '1px solid #232B36', borderRadius: 8, fontSize: 12 }} />
                      <Line type="monotone" dataKey="Danh mục" stroke="#2E6FF2" strokeWidth={2} dot={false} />
                      <Line type="monotone" dataKey="VN-Index" stroke="#EAB308" strokeWidth={1.5} dot={false} strokeDasharray="4 3" />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}

              <PortfolioRisk scope="paper" portfolioId={active.id} />

              <div className="bg-[#151A21] border border-[#232B36] rounded-xl overflow-hidden">
                <div className="px-5 py-3.5 border-b border-[#232B36]">
                  <h3 className="text-[14px] font-bold text-[#F7F9FB]">Lịch sử lệnh ảo</h3>
                </div>
                {trades.length === 0 ? (
                  <p className="text-[12px] text-[#6B7585] px-5 py-6 text-center">Chưa có lệnh nào.</p>
                ) : (
                  <table className="w-full text-[13px]">
                    <thead>
                      <tr className="bg-[#0C0F14] text-[#6B7585] text-[11px] uppercase">
                        <th className="text-left px-5 py-2.5 font-semibold">Ngày</th>
                        <th className="text-left px-4 py-2.5 font-semibold">Lệnh</th>
                        <th className="text-left px-4 py-2.5 font-semibold">Mã</th>
                        <th className="text-right px-4 py-2.5 font-semibold">KL</th>
                        <th className="text-right px-4 py-2.5 font-semibold">Giá</th>
                        <th className="text-right px-4 py-2.5 font-semibold">Phí+thuế</th>
                        <th className="text-right px-5 py-2.5 font-semibold">P&L</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#232B36] font-mono tabular-nums">
                      {trades.map(t => (
                        <tr key={t.id} className="hover:bg-[#1C232C]/30">
                          <td className="px-5 py-2.5 font-sans text-[#97A1B0] text-[12px]">{new Date(t.trade_date).toLocaleDateString('vi-VN')}</td>
                          <td className={`px-4 py-2.5 font-sans font-bold text-[12px] ${t.side === 'buy' ? 'text-price-up' : 'text-price-down'}`}>
                            {t.side === 'buy' ? 'MUA' : 'BÁN'}
                          </td>
                          <td className="px-4 py-2.5 font-sans font-semibold text-[#F7F9FB]">{t.symbol}</td>
                          <td className="text-right px-4 py-2.5 text-[#E4E8EE]">{formatVolume(Number(t.quantity))}</td>
                          <td className="text-right px-4 py-2.5 text-[#E4E8EE]">{formatNumber(Number(t.price) / 1000, 2)}</td>
                          <td className="text-right px-4 py-2.5 text-[#97A1B0]">{formatVND(Number(t.fee) + Number(t.tax))}</td>
                          <td className={`text-right px-5 py-2.5 font-semibold ${t.net_pnl == null ? 'text-[#6B7585]' : Number(t.net_pnl) >= 0 ? 'text-price-up' : 'text-price-down'}`}>
                            {t.net_pnl != null ? `${Number(t.net_pnl) >= 0 ? '+' : ''}${formatVND(Number(t.net_pnl))}` : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
