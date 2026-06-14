import React, { useState, useEffect, useMemo } from 'react'
import { useLocation } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/context/AuthContext'
import { Skeleton, EmptyState } from '@/components/FeedbackStates'
import { Badge } from '@/components/Badge'
import { formatNumber } from '@/lib/formatters'
import {
  Bell,
  Trash2,
  Plus,
  Volume2,
  Mail,
  Sliders,
  Inbox
} from 'lucide-react'

interface StrategyOption {
  id: string
  code: string
  name: string
}

interface AlertRule {
  id: string
  name: string
  scope: 'symbol' | 'strategy' | 'watchlist'
  symbol: string | null
  strategy_id: string | null
  condition_json: any
  channels: string[]
  is_active: boolean
  cooldown_hours: number
  last_triggered_at: string | null
  created_at: string
}

interface TriggeredAlert {
  id: string
  rule_id: string
  symbol: string | null
  triggered_at: string
  trigger_date: string
  message: string
  context_json: any
  is_read: boolean
}

export const Alerts: React.FC = () => {
  const { user } = useAuth()
  const location = useLocation()

  // Tab State
  const [activeTab, setActiveTab] = useState<'rules' | 'history'>('rules')
  const [loading, setLoading] = useState(true)

  // Data States
  const [rules, setRules] = useState<AlertRule[]>([])
  const [history, setHistory] = useState<TriggeredAlert[]>([])
  const [strategies, setStrategies] = useState<StrategyOption[]>([])

  // Form states
  const [showAddForm, setShowAddForm] = useState(false)
  const [name, setName] = useState('')
  const [scope, setScope] = useState<'symbol' | 'strategy' | 'watchlist'>('symbol')
  const [symbol, setSymbol] = useState('')
  const [strategyId, setStrategyId] = useState('')
  const [condType, setCondType] = useState<'price' | 'indicator' | 'cross' | 'volume_spike' | 'fundamental'>('price')

  // Đa điều kiện (P2.4): danh sách điều kiện đã thêm + cách kết hợp
  const [multiConditions, setMultiConditions] = useState<any[]>([])
  const [combinator, setCombinator] = useState<'all_of' | 'any_of'>('all_of')

  // Price condition
  const [priceOp, setPriceOp] = useState<string>('<=')
  const [priceVal, setPriceVal] = useState<number>(0)

  // Fundamental condition (P2.4)
  const [fundField, setFundField] = useState<string>('pe')
  const [fundOp, setFundOp] = useState<string>('<')
  const [fundVal, setFundVal] = useState<number>(0)

  // Indicator condition
  const [indName, setIndName] = useState<string>('RSI14')
  const [indOp, setIndOp] = useState<string>('<')
  const [indVal, setIndVal] = useState<number>(0)

  // Cross condition
  const [crossA, setCrossA] = useState<string>('MA20')
  const [crossB, setCrossB] = useState<string>('MA50')
  const [crossDir, setCrossDir] = useState<string>('above')

  // Volume spike condition
  const [volFactor, setVolFactor] = useState<number>(2)

  // Channels & Cooldown
  const [channelInApp, setChannelInApp] = useState(true)
  const [channelEmail, setChannelEmail] = useState(false)
  const [cooldownHours, setCooldownHours] = useState<number>(24)

  // Symbol suggestions
  const [symbolSuggestions, setSymbolSuggestions] = useState<{ symbol: string; company_name: string }[]>([])
  const [symbolError, setSymbolError] = useState('')

  // Prefill symbol from navigation state
  useEffect(() => {
    const prefill = location.state as { prefillSymbol?: string; prefillScreener?: any } | null
    if (prefill?.prefillSymbol) {
      setSymbol(prefill.prefillSymbol)
      setName(`Cảnh báo giá ${prefill.prefillSymbol}`)
      setScope('symbol')
      setShowAddForm(true)
    }
    // P2.4: nhận bộ lọc từ Screener → map sang điều kiện cảnh báo (áp lên watchlist)
    if (prefill?.prefillScreener?.conditions?.length) {
      const opMap: Record<string, string> = { gt: '>', gte: '>=', lt: '<', lte: '<=', eq: '=' }
      const FUND_KEYS = ['pe', 'pb', 'ps', 'eps', 'roe', 'roa', 'debt_to_equity', 'gross_margin', 'net_margin', 'revenue_growth_yoy', 'profit_growth_yoy', 'market_cap']
      const mapped: any[] = []
      for (const c of prefill.prefillScreener.conditions) {
        if (c.field_b) continue // so sánh giá-vs-MA: không có dạng cảnh báo tương đương
        if (FUND_KEYS.includes(c.field)) {
          mapped.push({ type: 'fundamental', field: c.field, op: opMap[c.op] || '<', value: c.value })
        } else if (c.field === 'rsi14') {
          mapped.push({ type: 'indicator', indicator: 'RSI14', op: opMap[c.op] || '<', value: c.value })
        }
      }
      if (mapped.length > 0) {
        setMultiConditions(mapped)
        setCombinator('all_of')
        setScope('watchlist')
        setName('Cảnh báo từ bộ lọc')
        setShowAddForm(true)
      }
    }
  }, [location])

  // 1. Tải danh sách cấu hình khi mount/user change
  const fetchInitialData = async () => {
    if (!user) return
    setLoading(true)
    try {
      // a. Tải chiến lược
      const { data: strats } = await supabase
        .from('strategies')
        .select('id, code, name')
        .eq('status', 'live')
      setStrategies(strats || [])
      if (strats && strats.length > 0) {
        setStrategyId(strats[0].id)
      }

      // b. Tải danh sách alert rules
      const { data: alertRules, error: rulesErr } = await supabase
        .from('alert_rules')
        .select('*')
        .order('created_at', { ascending: false })
      if (rulesErr) throw rulesErr
      setRules(alertRules as AlertRule[] || [])

      // c. Tải lịch sử triggered alerts
      const { data: alertsHistory, error: historyErr } = await supabase
        .from('alerts_triggered')
        .select('*')
        .order('triggered_at', { ascending: false })
      if (historyErr) throw historyErr
      setHistory(alertsHistory as TriggeredAlert[] || [])
    } catch (err) {
      console.error('Lỗi tải dữ liệu cảnh báo:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchInitialData()
  }, [user])

  // 2. Autocomplete tìm kiếm mã cổ phiếu
  const handleSymbolChange = async (val: string) => {
    const upperVal = val.toUpperCase()
    setSymbol(upperVal)
    setSymbolError('')
    if (upperVal.length >= 2) {
      try {
        const { data } = await supabase
          .from('symbols')
          .select('symbol, company_name')
          .ilike('symbol', `%${upperVal}%`)
          .limit(5)
        setSymbolSuggestions(data || [])
      } catch (err) {
        console.error(err)
      }
    } else {
      setSymbolSuggestions([])
    }
  }

  // 3. Xử lý lưu quy tắc mới
  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user) return
    setSymbolError('')

    // a. Validate symbol if scope is symbol
    if (scope === 'symbol') {
      if (!symbol) {
        setSymbolError('Vui lòng nhập mã cổ phiếu.')
        return
      }
      // Kiểm tra xem mã cổ phiếu có tồn tại trong hệ thống không
      const { data: symExists } = await supabase
        .from('symbols')
        .select('symbol')
        .eq('symbol', symbol)
        .maybeSingle()

      if (!symExists) {
        setSymbolError('Mã cổ phiếu không tồn tại trong hệ thống.')
        return
      }
    }

    // b. Xây dựng condition_json: đa điều kiện (P2.4) nếu đã thêm vào danh sách,
    //    ngược lại dùng điều kiện đơn đang chọn trên form.
    let conditionJson: any = {}
    if (scope !== 'strategy' && multiConditions.length > 0) {
      conditionJson = { type: combinator, conditions: multiConditions }
    } else if (scope !== 'strategy' && buildCurrentCondition() === null) {
      alert('Vui lòng nhập giá trị cho điều kiện cảnh báo.')
      return
    } else if (condType === 'price') {
      // Chuyển đổi giá nghìn đồng (trên UI) sang đồng (trong DB)
      conditionJson = {
        type: 'price',
        op: priceOp,
        value: priceVal * 1000
      }
    } else if (condType === 'indicator') {
      conditionJson = {
        type: 'indicator',
        indicator: indName,
        op: indOp,
        value: indVal
      }
    } else if (condType === 'cross') {
      conditionJson = {
        type: 'cross',
        a: crossA,
        b: crossB,
        direction: crossDir
      }
    } else if (condType === 'volume_spike') {
      conditionJson = {
        type: 'volume_spike',
        factor: volFactor,
        vs: 'VOL_MA20'
      }
    } else if (condType === 'fundamental') {
      conditionJson = {
        type: 'fundamental',
        field: fundField,
        op: fundOp,
        value: fundVal
      }
    }

    // c. Kênh thông báo
    const channels: string[] = []
    if (channelInApp) channels.push('in_app')
    if (channelEmail) channels.push('email')

    if (channels.length === 0) {
      alert('Vui lòng chọn ít nhất một kênh nhận thông báo.')
      return
    }

    try {
      const newRule = {
        user_id: user.id,
        name: name || (scope === 'symbol' ? `Cảnh báo ${symbol}` : 'Cảnh báo chiến lược'),
        scope,
        symbol: scope === 'symbol' ? symbol : null,
        strategy_id: scope === 'strategy' ? strategyId : null,
        condition_json: conditionJson,
        channels,
        is_active: true,
        cooldown_hours: cooldownHours
      }

      const { data, error } = await supabase
        .from('alert_rules')
        .insert(newRule)
        .select()
        .single()

      if (error) throw error

      setRules(prev => [data as AlertRule, ...prev])
      resetForm()
      setShowAddForm(false)
      alert('Tạo quy tắc cảnh báo thành công!')
    } catch (err) {
      console.error('Lỗi tạo quy tắc cảnh báo:', err)
      alert('Không thể tạo quy tắc cảnh báo. Vui lòng thử lại.')
    }
  }

  const resetForm = () => {
    setName('')
    setSymbol('')
    setCondType('price')
    setPriceVal(0)
    setIndVal(0)
    setVolFactor(2)
    setFundVal(0)
    setMultiConditions([])
    setSymbolSuggestions([])
  }

  // P2.4: gom giá trị editor hiện tại thành 1 condition object
  const buildCurrentCondition = (): any | null => {
    if (condType === 'price') {
      if (!priceVal) return null
      return { type: 'price', op: priceOp, value: priceVal * 1000 }
    }
    if (condType === 'indicator') {
      if (!indVal && indVal !== 0) return null
      return { type: 'indicator', indicator: indName, op: indOp, value: indVal }
    }
    if (condType === 'cross') {
      return { type: 'cross', a: crossA, b: crossB, direction: crossDir }
    }
    if (condType === 'volume_spike') {
      if (!volFactor) return null
      return { type: 'volume_spike', factor: volFactor, vs: 'VOL_MA20' }
    }
    if (condType === 'fundamental') {
      if (!fundVal && fundVal !== 0) return null
      return { type: 'fundamental', field: fundField, op: fundOp, value: fundVal }
    }
    return null
  }

  const addToMultiConditions = () => {
    const cond = buildCurrentCondition()
    if (cond) setMultiConditions(prev => [...prev, cond])
  }

  // 4. Xóa quy tắc cảnh báo
  const handleDeleteRule = async (id: string) => {
    if (!window.confirm('Bạn có chắc chắn muốn xóa quy tắc cảnh báo này?')) return
    try {
      const { error } = await supabase
        .from('alert_rules')
        .delete()
        .eq('id', id)

      if (error) throw error
      setRules(prev => prev.filter(r => r.id !== id))
    } catch (err) {
      console.error('Lỗi xóa quy tắc:', err)
      alert('Không thể xóa quy tắc này.')
    }
  }

  // 5. Toggle Active Status
  const handleToggleActive = async (rule: AlertRule) => {
    try {
      const { error } = await supabase
        .from('alert_rules')
        .update({ is_active: !rule.is_active })
        .eq('id', rule.id)

      if (error) throw error
      setRules(prev => prev.map(r => r.id === rule.id ? { ...r, is_active: !r.is_active } : r))
    } catch (err) {
      console.error('Lỗi thay đổi trạng thái:', err)
    }
  }

  // 6. Đánh dấu một cảnh báo đã đọc
  const handleMarkAsRead = async (alertId: string) => {
    try {
      const { error } = await supabase
        .from('alerts_triggered')
        .update({ is_read: true })
        .eq('id', alertId)

      if (error) throw error
      setHistory(prev => prev.map(h => h.id === alertId ? { ...h, is_read: true } : h))
    } catch (err) {
      console.error('Lỗi đánh dấu đã đọc:', err)
    }
  }

  // 7. Đánh dấu tất cả đã đọc
  const handleMarkAllAsRead = async () => {
    if (history.filter(h => !h.is_read).length === 0) return
    try {
      const { error } = await supabase
        .from('alerts_triggered')
        .update({ is_read: true })
        .eq('user_id', user?.id)
        .eq('is_read', false)

      if (error) throw error
      setHistory(prev => prev.map(h => ({ ...h, is_read: true })))
      alert('Đã đánh dấu tất cả cảnh báo là đã đọc.')
    } catch (err) {
      console.error('Lỗi đánh dấu tất cả đã đọc:', err)
    }
  }

  // 8. Định nghĩa hàm dịch điều kiện cảnh báo sang chuỗi tiếng Việt dễ hiểu
  const FUND_LABELS: Record<string, string> = {
    pe: 'P/E', pb: 'P/B', ps: 'P/S', eps: 'EPS', roe: 'ROE', roa: 'ROA',
    debt_to_equity: 'Nợ vay/VCSH', gross_margin: 'Biên LN gộp', net_margin: 'Biên LN ròng',
    revenue_growth_yoy: 'Tăng trưởng DT YoY', profit_growth_yoy: 'Tăng trưởng LN YoY', market_cap: 'Vốn hóa (tỷ)',
  }

  const renderConditionString = (cond: any): string => {
    if (!cond) return 'Không có điều kiện'
    const { type, op, value, indicator, a, b, direction, factor, field, conditions } = cond

    let opText = op
    if (op === '<=') opText = '≤'
    if (op === '>=') opText = '≥'

    switch (type) {
      case 'price':
        // Đổi ngược giá đồng về nghìn đồng
        return `Giá ${opText} ${formatNumber(value / 1000, 2)}`
      case 'indicator':
        return `Chỉ báo ${indicator} ${opText} ${formatNumber(value, 1)}`
      case 'cross':
        return `Giao cắt: ${a} ${direction === 'above' ? 'cắt lên' : 'cắt xuống'} ${b}`
      case 'volume_spike':
        return `Đột biến KL: Khớp lệnh ≥ ${factor}x so với VOL MA20`
      case 'fundamental':
        return `${FUND_LABELS[field] || field} ${opText} ${formatNumber(value, 1)}`
      case 'all_of':
        return (conditions || []).map(renderConditionString).join(' VÀ ')
      case 'any_of':
        return (conditions || []).map(renderConditionString).join(' HOẶC ')
      default:
        return 'Cảnh báo tùy chỉnh'
    }
  }

  // Đếm số lượng cảnh báo chưa đọc
  const unreadAlertsCount = useMemo(() => {
    return history.filter(h => !h.is_read).length
  }, [history])

  return (
    <div className="space-y-6">
      {/* Top Banner & Tabs */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-[#2E6FF2]">
            <Bell className="w-5 h-5 fill-[#2E6FF2]/10" />
            <span className="text-[11px] font-bold tracking-wider uppercase font-sans">Giám sát tài sản</span>
          </div>
          <h1 className="text-[24px] font-bold text-[#F7F9FB] tracking-tight">Cảnh báo của tôi</h1>
          <p className="text-[13px] text-[#97A1B0]">Đặt quy tắc cảnh báo giá hoặc chỉ báo, nhận thông báo tức thì in-app và email.</p>
        </div>

        {/* Tab Selector */}
        <div className="flex gap-1 bg-[#151A21] p-1 rounded-lg border border-[#232B36] w-fit select-none">
          <button
            onClick={() => setActiveTab('rules')}
            className={`px-3 py-1.5 rounded-md text-[12px] font-semibold transition-all ${
              activeTab === 'rules' ? 'bg-[#2E6FF2] text-white' : 'text-[#97A1B0] hover:text-[#E4E8EE]'
            }`}
          >
            Đang giám sát ({rules.length})
          </button>
          <button
            onClick={() => setActiveTab('history')}
            className={`px-3 py-1.5 rounded-md text-[12px] font-semibold transition-all relative ${
              activeTab === 'history' ? 'bg-[#2E6FF2] text-white' : 'text-[#97A1B0] hover:text-[#E4E8EE]'
            }`}
          >
            Lịch sử cảnh báo
            {unreadAlertsCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-red-500 text-white font-bold text-[9px] flex items-center justify-center border border-[#151A21]">
                {unreadAlertsCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Rules Tab Workspace */}
      {activeTab === 'rules' && (
        <div className="space-y-6">
          {/* Action Header */}
          <div className="flex justify-between items-center">
            <h3 className="text-[15px] font-bold text-[#F7F9FB]">Danh sách quy tắc cảnh báo</h3>
            <button
              onClick={() => setShowAddForm(!showAddForm)}
              className="h-9 px-3 bg-[#2E6FF2] hover:opacity-90 active:scale-[0.98] text-white font-semibold rounded-lg text-[13px] transition-all flex items-center gap-1.5 shadow-md shadow-[#2E6FF2]/10"
            >
              <Plus className="w-4.5 h-4.5" />
              Tạo quy tắc mới
            </button>
          </div>

          {/* Form thêm quy tắc cảnh báo mới */}
          {showAddForm && (
            <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-5 md:p-6 space-y-5 animate-in">
              <div className="flex justify-between items-center border-b border-[#232B36] pb-3">
                <div className="flex items-center gap-2">
                  <Sliders className="w-4.5 h-4.5 text-[#2E6FF2]" />
                  <h4 className="text-[14px] font-bold text-[#F7F9FB]">Thiết lập quy tắc cảnh báo</h4>
                </div>
                <button
                  onClick={() => setShowAddForm(false)}
                  className="text-[#97A1B0] hover:text-[#E4E8EE] text-[12px]"
                >
                  Đóng
                </button>
              </div>

              <form onSubmit={handleAddRule} className="space-y-5">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                  {/* Tên cảnh báo */}
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-semibold uppercase tracking-wider text-[#97A1B0]">
                      Tên gợi nhớ cảnh báo
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Ví dụ: VRE chạm đáy 29"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full h-10 bg-[#0C0F14] border border-[#232B36] rounded-lg px-3 text-[13px] text-[#E4E8EE] outline-none focus:border-[#2E6FF2]"
                    />
                  </div>

                  {/* Phạm vi giám sát */}
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-semibold uppercase tracking-wider text-[#97A1B0]">
                      Phạm vi giám sát
                    </label>
                    <select
                      value={scope}
                      onChange={(e) => setScope(e.target.value as any)}
                      className="w-full h-10 bg-[#0C0F14] border border-[#232B36] text-[13px] text-[#E4E8EE] rounded-lg px-3 outline-none focus:border-[#2E6FF2] cursor-pointer"
                    >
                      <option value="symbol">Cổ phiếu riêng lẻ</option>
                      <option value="strategy">Theo tín hiệu chiến lược</option>
                      <option value="watchlist">Tất cả trong Watchlist</option>
                    </select>
                  </div>

                  {/* Tùy thuộc vào Phạm vi để chọn mã hoặc chiến lược */}
                  {scope === 'symbol' && (
                    <div className="space-y-1.5 relative">
                      <label className="text-[11px] font-semibold uppercase tracking-wider text-[#97A1B0]">
                        Mã cổ phiếu
                      </label>
                      <input
                        type="text"
                        placeholder="Nhập mã, ví dụ: HPG, VNM..."
                        value={symbol}
                        onChange={(e) => handleSymbolChange(e.target.value)}
                        className={`w-full h-10 bg-[#0C0F14] border rounded-lg px-3 text-[13px] text-[#E4E8EE] outline-none focus:border-[#2E6FF2] ${
                          symbolError ? 'border-red-500' : 'border-[#232B36]'
                        }`}
                      />
                      {symbolError && <p className="text-[10px] text-red-400 mt-1">{symbolError}</p>}

                      {/* Suggestions list */}
                      {symbolSuggestions.length > 0 && (
                        <div className="absolute top-16 left-0 right-0 bg-[#151A21] border border-[#232B36] rounded-lg shadow-xl z-20 overflow-hidden divide-y divide-[#232B36]">
                          {symbolSuggestions.map((item) => (
                            <div
                              key={item.symbol}
                              onClick={() => {
                                setSymbol(item.symbol)
                                setName(`Cảnh báo giá ${item.symbol}`)
                                setSymbolSuggestions([])
                              }}
                              className="px-3 py-2 text-[12px] text-[#E4E8EE] hover:bg-[#1C232C] cursor-pointer flex justify-between"
                            >
                              <span className="font-bold">{item.symbol}</span>
                              <span className="text-[#97A1B0] truncate max-w-[180px]">{item.company_name}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {scope === 'strategy' && (
                    <div className="space-y-1.5">
                      <label className="text-[11px] font-semibold uppercase tracking-wider text-[#97A1B0]">
                        Chọn chiến lược
                      </label>
                      <select
                        value={strategyId}
                        onChange={(e) => setStrategyId(e.target.value)}
                        className="w-full h-10 bg-[#0C0F14] border border-[#232B36] text-[13px] text-[#E4E8EE] rounded-lg px-3 outline-none focus:border-[#2E6FF2] cursor-pointer"
                      >
                        {strategies.map((strat) => (
                          <option key={strat.id} value={strat.id}>
                            {strat.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {scope === 'watchlist' && (
                    <div className="space-y-1.5 bg-[#0C0F14]/40 border border-[#232B36]/30 p-2.5 rounded-lg text-[12px] text-[#97A1B0] flex items-center justify-center">
                      Cảnh báo sẽ tự động áp dụng cho mọi mã đang có trong Watchlist của bạn.
                    </div>
                  )}
                </div>

                {/* Thiết lập điều kiện (chỉ bật khi scope không phải là strategy - vì strategy đã có luật tín hiệu riêng) */}
                {scope !== 'strategy' && (
                  <div className="border-t border-[#232B36]/50 pt-4 space-y-4">
                    <div className="flex flex-wrap items-center gap-3">
                      <label className="text-[11px] font-semibold uppercase tracking-wider text-[#97A1B0] w-full block">
                        Loại điều kiện cảnh báo
                      </label>
                      <div className="flex gap-2 flex-wrap">
                        {(['price', 'indicator', 'cross', 'volume_spike', 'fundamental'] as const).map((type) => (
                          <button
                            key={type}
                            type="button"
                            onClick={() => setCondType(type)}
                            className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold border transition-all ${
                              condType === type
                                ? 'bg-[#2E6FF2]/10 text-[#2E6FF2] border-[#2E6FF2]/30'
                                : 'border-[#232B36] text-[#97A1B0] hover:text-[#E4E8EE] hover:bg-[#1C232C]'
                            }`}
                          >
                            {type === 'price'
                              ? 'Giá cổ phiếu'
                              : type === 'indicator'
                              ? 'Chỉ báo kỹ thuật'
                              : type === 'cross'
                              ? 'Giao cắt MA'
                              : type === 'volume_spike'
                              ? 'Đột biến KL'
                              : 'Cơ bản (P/E, ROE...)'}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Inputs tương ứng với Loại điều kiện */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-5 bg-[#0C0F14]/30 border border-[#232B36]/40 p-4 rounded-xl items-end">
                      {condType === 'price' && (
                        <>
                          <div className="space-y-1.5">
                            <label className="text-[10px] uppercase text-[#6B7585]">Toán tử so sánh</label>
                            <select
                              value={priceOp}
                              onChange={(e) => setPriceOp(e.target.value)}
                              className="w-full h-9 bg-[#0C0F14] border border-[#232B36] text-[13px] rounded-lg px-2"
                            >
                              <option value=">">Lớn hơn (&gt;)</option>
                              <option value=">=">Lớn hơn hoặc bằng (&ge;)</option>
                              <option value="<">Nhỏ hơn (&lt;)</option>
                              <option value="<=">Nhỏ hơn hoặc bằng (&le;)</option>
                            </select>
                          </div>
                          <div className="space-y-1.5">
                            <label className="text-[10px] uppercase text-[#6B7585]">Ngưỡng giá (nghìn đồng)</label>
                            <input
                              type="number"
                              step="0.01"
                              value={priceVal || ''}
                              onChange={(e) => setPriceVal(Number(e.target.value))}
                              placeholder="Ví dụ: 29.15"
                              className="w-full h-9 bg-[#0C0F14] border border-[#232B36] rounded-lg px-3 text-[13px] text-[#E4E8EE] outline-none"
                            />
                          </div>
                        </>
                      )}

                      {condType === 'indicator' && (
                        <>
                          <div className="space-y-1.5">
                            <label className="text-[10px] uppercase text-[#6B7585]">Chỉ báo</label>
                            <select
                              value={indName}
                              onChange={(e) => setIndName(e.target.value)}
                              className="w-full h-9 bg-[#0C0F14] border border-[#232B36] text-[13px] rounded-lg px-2"
                            >
                              <option value="RSI14">Sức mạnh tương đối (RSI 14)</option>
                              <option value="MA20">Trung bình động MA20</option>
                              <option value="MA50">Trung bình động MA50</option>
                              <option value="MA200">Đường dài hạn MA200</option>
                              <option value="ATR14">Biên độ thực ATR14</option>
                            </select>
                          </div>
                          <div className="space-y-1.5">
                            <label className="text-[10px] uppercase text-[#6B7585]">Toán tử</label>
                            <select
                              value={indOp}
                              onChange={(e) => setIndOp(e.target.value)}
                              className="w-full h-9 bg-[#0C0F14] border border-[#232B36] text-[13px] rounded-lg px-2"
                            >
                              <option value=">">Lớn hơn (&gt;)</option>
                              <option value=">=">Lớn hơn hoặc bằng (&ge;)</option>
                              <option value="<">Nhỏ hơn (&lt;)</option>
                              <option value="<=">Nhỏ hơn hoặc bằng (&le;)</option>
                            </select>
                          </div>
                          <div className="space-y-1.5">
                            <label className="text-[10px] uppercase text-[#6B7585]">Giá trị ngưỡng</label>
                            <input
                              type="number"
                              value={indVal || ''}
                              onChange={(e) => setIndVal(Number(e.target.value))}
                              placeholder="Ví dụ: 30"
                              className="w-full h-9 bg-[#0C0F14] border border-[#232B36] rounded-lg px-3 text-[13px] text-[#E4E8EE] outline-none"
                            />
                          </div>
                        </>
                      )}

                      {condType === 'cross' && (
                        <>
                          <div className="space-y-1.5">
                            <label className="text-[10px] uppercase text-[#6B7585]">Chỉ báo A (Nhanh)</label>
                            <select
                              value={crossA}
                              onChange={(e) => setCrossA(e.target.value)}
                              className="w-full h-9 bg-[#0C0F14] border border-[#232B36] text-[13px] rounded-lg px-2"
                            >
                              <option value="MA20">Đường MA20</option>
                              <option value="MA50">Đường MA50</option>
                              <option value="RSI14">Đường RSI14</option>
                            </select>
                          </div>
                          <div className="space-y-1.5">
                            <label className="text-[10px] uppercase text-[#6B7585]">Hướng cắt</label>
                            <select
                              value={crossDir}
                              onChange={(e) => setCrossDir(e.target.value)}
                              className="w-full h-9 bg-[#0C0F14] border border-[#232B36] text-[13px] rounded-lg px-2"
                            >
                              <option value="above">Cắt lên trên (Cross Above)</option>
                              <option value="below">Cắt xuống dưới (Cross Below)</option>
                            </select>
                          </div>
                          <div className="space-y-1.5">
                            <label className="text-[10px] uppercase text-[#6B7585]">Chỉ báo B (Chậm)</label>
                            <select
                              value={crossB}
                              onChange={(e) => setCrossB(e.target.value)}
                              className="w-full h-9 bg-[#0C0F14] border border-[#232B36] text-[13px] rounded-lg px-2"
                            >
                              <option value="MA50">Đường MA50</option>
                              <option value="MA200">Đường MA200</option>
                              <option value="MA20">Đường MA20</option>
                            </select>
                          </div>
                        </>
                      )}

                      {condType === 'volume_spike' && (
                        <>
                          <div className="space-y-1.5 col-span-2">
                            <label className="text-[10px] uppercase text-[#6B7585]">Hệ số đột biến khớp lệnh (lần)</label>
                            <input
                              type="number"
                              step="0.1"
                              value={volFactor || ''}
                              onChange={(e) => setVolFactor(Number(e.target.value))}
                              placeholder="Ví dụ: 2 (tức gấp 2 lần trung bình)"
                              className="w-full h-9 bg-[#0C0F14] border border-[#232B36] rounded-lg px-3 text-[13px] text-[#E4E8EE] outline-none"
                            />
                          </div>
                          <div className="text-[11.5px] text-[#97A1B0] pb-2 px-1">
                            So với mức thanh khoản trung bình 20 phiên (VOL MA20).
                          </div>
                        </>
                      )}

                      {condType === 'fundamental' && (
                        <>
                          <div className="space-y-1.5">
                            <label className="text-[10px] uppercase text-[#6B7585]">Chỉ số cơ bản</label>
                            <select
                              value={fundField}
                              onChange={(e) => setFundField(e.target.value)}
                              className="w-full h-9 bg-[#0C0F14] border border-[#232B36] text-[13px] rounded-lg px-2"
                            >
                              <option value="pe">P/E</option>
                              <option value="pb">P/B</option>
                              <option value="roe">ROE % (TTM)</option>
                              <option value="roa">ROA % (TTM)</option>
                              <option value="eps">EPS trailing (đồng)</option>
                              <option value="debt_to_equity">Nợ vay/VCSH %</option>
                              <option value="revenue_growth_yoy">Tăng trưởng DT YoY %</option>
                              <option value="profit_growth_yoy">Tăng trưởng LN YoY %</option>
                              <option value="market_cap">Vốn hóa (tỷ đồng)</option>
                            </select>
                          </div>
                          <div className="space-y-1.5">
                            <label className="text-[10px] uppercase text-[#6B7585]">Toán tử</label>
                            <select
                              value={fundOp}
                              onChange={(e) => setFundOp(e.target.value)}
                              className="w-full h-9 bg-[#0C0F14] border border-[#232B36] text-[13px] rounded-lg px-2"
                            >
                              <option value=">">Lớn hơn (&gt;)</option>
                              <option value=">=">Lớn hơn hoặc bằng (&ge;)</option>
                              <option value="<">Nhỏ hơn (&lt;)</option>
                              <option value="<=">Nhỏ hơn hoặc bằng (&le;)</option>
                            </select>
                          </div>
                          <div className="space-y-1.5">
                            <label className="text-[10px] uppercase text-[#6B7585]">Giá trị ngưỡng</label>
                            <input
                              type="number"
                              step="0.1"
                              value={fundVal || ''}
                              onChange={(e) => setFundVal(Number(e.target.value))}
                              placeholder="Ví dụ: 15"
                              className="w-full h-9 bg-[#0C0F14] border border-[#232B36] rounded-lg px-3 text-[13px] text-[#E4E8EE] outline-none"
                            />
                          </div>
                        </>
                      )}
                    </div>

                    {/* P2.4 — Đa điều kiện: thêm điều kiện hiện tại vào danh sách */}
                    <div className="bg-[#0C0F14]/30 border border-dashed border-[#2F3947] p-4 rounded-xl space-y-3">
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-[#97A1B0]">
                          Kết hợp nhiều điều kiện (tùy chọn)
                        </div>
                        <div className="flex items-center gap-2">
                          {multiConditions.length > 1 && (
                            <select
                              value={combinator}
                              onChange={(e) => setCombinator(e.target.value as any)}
                              className="h-8 bg-[#0C0F14] border border-[#232B36] text-[12px] text-[#E4E8EE] rounded-lg px-2"
                            >
                              <option value="all_of">Thỏa TẤT CẢ (VÀ)</option>
                              <option value="any_of">Thỏa BẤT KỲ (HOẶC)</option>
                            </select>
                          )}
                          <button
                            type="button"
                            onClick={addToMultiConditions}
                            className="h-8 px-3 border border-[#2E6FF2]/40 text-[#2E6FF2] hover:bg-[#2E6FF2]/10 rounded-lg text-[12px] font-semibold flex items-center gap-1 transition-colors"
                          >
                            <Plus className="w-3.5 h-3.5" /> Thêm điều kiện trên vào danh sách
                          </button>
                        </div>
                      </div>
                      {multiConditions.length === 0 ? (
                        <p className="text-[12px] text-[#6B7585]">
                          Để trống nếu chỉ cần 1 điều kiện. Khi thêm vào danh sách, quy tắc sẽ dùng các điều kiện bên dưới thay cho điều kiện đơn ở trên.
                        </p>
                      ) : (
                        <div className="space-y-1.5">
                          {multiConditions.map((c, idx) => (
                            <div key={idx} className="flex items-center justify-between bg-[#151A21] border border-[#232B36] rounded-lg px-3 py-2">
                              <span className="text-[12px] font-mono text-[#E4E8EE]">
                                {idx + 1}. {renderConditionString(c)}
                              </span>
                              <button
                                type="button"
                                onClick={() => setMultiConditions(prev => prev.filter((_, i) => i !== idx))}
                                className="p-1 text-[#6B7585] hover:text-red-400 transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Kênh thông báo & Cooldown */}
                <div className="border-t border-[#232B36]/50 pt-4 grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div className="space-y-2">
                    <label className="text-[11px] font-semibold uppercase tracking-wider text-[#97A1B0] block">
                      Nhận thông báo qua kênh
                    </label>
                    <div className="flex gap-4">
                      <label className="flex items-center gap-2 cursor-pointer text-[13px] text-[#E4E8EE]">
                        <input
                          type="checkbox"
                          checked={channelInApp}
                          onChange={(e) => setChannelInApp(e.target.checked)}
                          className="w-4 h-4 rounded border-[#232B36] bg-[#0C0F14] text-[#2E6FF2] focus:ring-0"
                        />
                        <span className="flex items-center gap-1">
                          <Volume2 className="w-4 h-4 text-[#2E6FF2]" />
                          In-app Terminal
                        </span>
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer text-[13px] text-[#E4E8EE]">
                        <input
                          type="checkbox"
                          checked={channelEmail}
                          onChange={(e) => setChannelEmail(e.target.checked)}
                          className="w-4 h-4 rounded border-[#232B36] bg-[#0C0F14] text-[#2E6FF2] focus:ring-0"
                        />
                        <span className="flex items-center gap-1">
                          <Mail className="w-4 h-4 text-[#2E6FF2]" />
                          Thư điện tử Email
                        </span>
                      </label>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[11px] font-semibold uppercase tracking-wider text-[#97A1B0] block">
                      Thời gian chờ kích hoạt lại (Cooldown)
                    </label>
                    <select
                      value={cooldownHours}
                      onChange={(e) => setCooldownHours(Number(e.target.value))}
                      className="w-full h-10 bg-[#0C0F14] border border-[#232B36] text-[13px] text-[#E4E8EE] rounded-lg px-3 outline-none cursor-pointer"
                    >
                      <option value={0}>Không chờ (Kích hoạt liên tiếp)</option>
                      <option value={12}>12 giờ</option>
                      <option value={24}>24 giờ (Khuyên dùng - 1 ngày)</option>
                      <option value={48}>48 giờ (2 ngày)</option>
                      <option value={168}>168 giờ (1 tuần)</option>
                    </select>
                  </div>
                </div>

                {/* Form Buttons */}
                <div className="flex gap-3 justify-end pt-3 border-t border-[#232B36]/50">
                  <button
                    type="button"
                    onClick={() => setShowAddForm(false)}
                    className="h-10 px-4 border border-[#232B36] hover:bg-[#1C232C] text-[#E4E8EE] rounded-lg text-[13px] font-medium transition-colors"
                  >
                    Hủy bỏ
                  </button>
                  <button
                    type="submit"
                    className="h-10 px-5 bg-[#2E6FF2] hover:opacity-90 active:scale-[0.98] text-white font-semibold rounded-lg text-[13px] transition-all shadow-md shadow-[#2E6FF2]/10"
                  >
                    Kích hoạt giám sát
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* List of rules */}
          {loading ? (
            <div className="space-y-4">
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
            </div>
          ) : rules.length === 0 ? (
            <EmptyState
              icon={Bell}
              title="Không có quy tắc giám sát"
              description="Bạn chưa thiết lập bất kỳ cảnh báo tự động nào. Hãy thêm cảnh báo giá, chỉ báo kỹ thuật hoặc theo tín hiệu chiến lược để hệ thống giám sát thay bạn."
            />
          ) : (
            <div className="bg-[#151A21] border border-[#232B36] rounded-xl overflow-hidden shadow-xs">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-[13px]">
                  <thead className="bg-[#0C0F14] border-b border-[#232B36] text-[11px] font-semibold uppercase tracking-wider text-[#6B7585]">
                    <tr>
                      <th className="px-4 py-3">Tên cảnh báo</th>
                      <th className="px-4 py-3">Đối tượng</th>
                      <th className="px-4 py-3">Điều kiện kích hoạt</th>
                      <th className="px-4 py-3">Kênh nhận</th>
                      <th className="px-4 py-3 text-center">Trạng thái</th>
                      <th className="px-4 py-3 text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#232B36]">
                    {rules.map((rule) => (
                      <tr key={rule.id} className="hover:bg-[#1C232C]/30 transition-colors">
                        <td className="px-4 py-3.5 font-bold text-[#E4E8EE]">{rule.name}</td>
                        <td className="px-4 py-3.5">
                          {rule.scope === 'symbol' && (
                            <span className="font-semibold text-price-ref bg-[#0C0F14] border border-[#232B36]/60 px-2 py-0.5 rounded">
                              {rule.symbol}
                            </span>
                          )}
                          {rule.scope === 'strategy' && (
                            <Badge variant="validated">
                              {strategies.find(s => s.id === rule.strategy_id)?.name || 'Chiến lược'}
                            </Badge>
                          )}
                          {rule.scope === 'watchlist' && (
                            <span className="text-[#97A1B0] italic">Danh sách Watchlist</span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 font-mono text-[#E4E8EE]">
                          {rule.scope === 'strategy' ? (
                            <span className="text-[#97A1B0]">Phát tín hiệu chiến lược</span>
                          ) : (
                            renderConditionString(rule.condition_json)
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex gap-2">
                            {rule.channels.includes('in_app') && (
                              <span className="p-1 bg-[#1C232C] rounded text-[#E4E8EE]" title="In-app">
                                <Volume2 className="w-3.5 h-3.5" />
                              </span>
                            )}
                            {rule.channels.includes('email') && (
                              <span className="p-1 bg-[#1C232C] rounded text-[#E4E8EE]" title="Email">
                                <Mail className="w-3.5 h-3.5" />
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-center">
                          <button
                            onClick={() => handleToggleActive(rule)}
                            className={`px-3 py-1 rounded-full text-[11px] font-semibold transition-all ${
                              rule.is_active
                                ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                                : 'bg-[#1C232C] text-[#6B7585] border border-[#232B36]'
                            }`}
                          >
                            {rule.is_active ? 'Đang bật' : 'Tạm tắt'}
                          </button>
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <button
                            onClick={() => handleDeleteRule(rule.id)}
                            className="p-1.5 text-[#97A1B0] hover:text-red-400 hover:bg-red-950/20 rounded-md transition-colors"
                            title="Xóa quy tắc"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* History Tab Workspace */}
      {activeTab === 'history' && (
        <div className="space-y-6">
          {/* Action Header */}
          <div className="flex justify-between items-center">
            <h3 className="text-[15px] font-bold text-[#F7F9FB]">Lịch sử cảnh báo đã phát sinh</h3>
            {history.filter(h => !h.is_read).length > 0 && (
              <button
                onClick={handleMarkAllAsRead}
                className="h-9 px-3 border border-[#232B36] hover:bg-[#1C232C] text-[#E4E8EE] rounded-lg text-[13px] font-medium transition-colors"
              >
                Đánh dấu đọc tất cả
              </button>
            )}
          </div>

          {loading ? (
            <div className="space-y-4">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : history.length === 0 ? (
            <EmptyState
              icon={Inbox}
              title="Lịch sử trống"
              description="Chưa có cảnh báo nào được kích hoạt. Các thông báo cảnh báo sẽ hiển thị ở đây sau khi điều kiện thị trường thỏa mãn."
            />
          ) : (
            <div className="space-y-3">
              {history.map((alert) => (
                <div
                  key={alert.id}
                  className={`border rounded-xl p-4 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                    alert.is_read
                      ? 'bg-[#151A21]/45 border-[#232B36]/50 opacity-75'
                      : 'bg-[#151A21] border-[#2E6FF2]/30 shadow-md shadow-[#2E6FF2]/2'
                  }`}
                >
                  <div className="space-y-1.5 flex-grow">
                    <div className="flex items-center gap-2 flex-wrap">
                      {!alert.is_read && <span className="w-2 h-2 rounded-full bg-[#2E6FF2] animate-pulse"></span>}
                      {alert.symbol && (
                        <span className="text-[11px] font-bold px-2 py-0.5 bg-[#0C0F14] border border-[#232B36] rounded text-price-ref font-mono">
                          {alert.symbol}
                        </span>
                      )}
                      <span className="text-[11px] text-[#6B7585] font-mono">
                        {new Date(alert.triggered_at).toLocaleString('vi-VN')}
                      </span>
                    </div>
                    <p className="text-[13px] text-[#E4E8EE] leading-relaxed">{alert.message}</p>
                  </div>

                  <div className="flex items-center gap-2 justify-end">
                    {!alert.is_read && (
                      <button
                        onClick={() => handleMarkAsRead(alert.id)}
                        className="h-8 px-3 hover:bg-[#1C232C] border border-[#232B36] text-[#E4E8EE] rounded-lg text-[12px] font-medium transition-colors"
                      >
                        Đánh dấu đã đọc
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
