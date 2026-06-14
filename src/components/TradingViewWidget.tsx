import React, { useEffect, useRef, useState } from 'react'

interface TradingViewWidgetProps {
  symbol: string
  theme?: 'light' | 'dark'
}

declare global {
  interface Window {
    TradingView: any
  }
}

export const TradingViewWidget: React.FC<TradingViewWidgetProps> = ({ symbol, theme = 'dark' }) => {
  const containerId = useRef(`tradingview_${Math.random().toString(36).substring(2, 9)}`).current
  const [scriptLoaded, setScriptLoaded] = useState(false)

  // 1. Tải script tv.js một lần duy nhất nếu chưa có
  useEffect(() => {
    if (window.TradingView) {
      setScriptLoaded(true)
      return
    }

    const existingScript = document.getElementById('tradingview-tv-script')
    if (existingScript) {
      const handleLoad = () => setScriptLoaded(true)
      existingScript.addEventListener('load', handleLoad)
      return () => {
        existingScript.removeEventListener('load', handleLoad)
      }
    }

    const script = document.createElement('script')
    script.id = 'tradingview-tv-script'
    script.src = 'https://s3.tradingview.com/tv.js'
    script.type = 'text/javascript'
    script.async = true
    script.onload = () => setScriptLoaded(true)
    document.head.appendChild(script)
  }, [])

  // 2. Khởi tạo widget khi script đã tải và symbol sẵn sàng
  useEffect(() => {
    if (!scriptLoaded || !symbol || !window.TradingView) return

    let formattedSymbol = symbol
    if (!symbol.includes(':')) {
      formattedSymbol = `HOSE:${symbol}`
    }

    try {
      new window.TradingView.widget({
        width: '100%',
        height: 500,
        symbol: formattedSymbol,
        interval: 'D',
        timezone: 'Asia/Ho_Chi_Minh',
        theme: theme,
        style: '1',
        locale: 'vi_VN',
        toolbar_bg: '#151A21',
        enable_publishing: false,
        hide_side_toolbar: false,
        allow_symbol_change: false,
        container_id: containerId,
        calendar: false,
        studies: []
      })
    } catch (err) {
      console.error('Lỗi khởi tạo TradingView Widget:', err)
    }
  }, [scriptLoaded, symbol, theme, containerId])

  return (
    <div className="tradingview-widget-container h-[500px] w-full border border-[#232B36] rounded-xl overflow-hidden bg-[#151A21]">
      <div id={containerId} className="h-full w-full" />
    </div>
  )
}

