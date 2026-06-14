import { BrowserRouter as Router, Routes, Route } from 'react-router-dom'
import { AuthProvider } from './context/AuthContext'
import { ProtectedRoute } from './components/ProtectedRoute'
import { Layout } from './components/Layout'
import { Login } from './pages/Login'
import { Register } from './pages/Register'
import { Dashboard } from './pages/Dashboard'
import { Market } from './pages/Market'
import { Signals } from './pages/Signals'
import { Strategies } from './pages/Strategies'
import { Backtest } from './pages/Backtest'
import { Alerts } from './pages/Alerts'
import { Journal } from './pages/Journal'
import { JournalNew } from './pages/JournalNew'
import { JournalDetail } from './pages/JournalDetail'
import { Watchlist } from './pages/Watchlist'
import { Screener } from './pages/Screener'
import { Paper } from './pages/Paper'
import { StrategyNew } from './pages/StrategyNew'
import { StrategyLeaderboard } from './pages/StrategyLeaderboard'
import { Reports } from './pages/Reports'
import { Demo } from './pages/Demo'
import { StockDetail } from './pages/StockDetail'
import { NotificationSettings } from './pages/NotificationSettings'
import { AutoExecute } from './pages/AutoExecute'
import { Guide } from './pages/Guide'

function App() {
  return (
    <AuthProvider>
      <Router>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/demo" element={<Demo />} />
          
          <Route element={<ProtectedRoute><Layout /></ProtectedRoute>}>
            <Route path="/" element={<Dashboard />} />
            <Route path="/market" element={<Market />} />
            <Route path="/signals" element={<Signals />} />
            <Route path="/strategies" element={<Strategies />} />
            <Route path="/strategies/new" element={<StrategyNew />} />
            <Route path="/strategies/leaderboard" element={<StrategyLeaderboard />} />
            <Route path="/backtest" element={<Backtest />} />
            <Route path="/alerts" element={<Alerts />} />
            <Route path="/journal" element={<Journal />} />
            <Route path="/journal/new" element={<JournalNew />} />
            <Route path="/journal/:id" element={<JournalDetail />} />
            <Route path="/watchlist" element={<Watchlist />} />
            <Route path="/screener" element={<Screener />} />
            <Route path="/paper" element={<Paper />} />
            <Route path="/reports" element={<Reports />} />
            <Route path="/stocks/:symbol" element={<StockDetail />} />
            <Route path="/settings/notifications" element={<NotificationSettings />} />
            <Route path="/auto-execute" element={<AutoExecute />} />
            <Route path="/guide" element={<Guide />} />
          </Route>
        </Routes>
      </Router>
    </AuthProvider>
  )
}

export default App
