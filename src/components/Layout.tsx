import React, { useState, useEffect } from 'react'
import { Link, useLocation, Outlet } from 'react-router-dom'
import { useAuth } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'
import {
  LayoutDashboard,
  CandlestickChart,
  Zap,
  GitBranch,
  FlaskConical,
  Bell,
  BookOpen,
  Star,
  SlidersHorizontal,
  Briefcase,
  FileBarChart,
  LogOut,
  Search,
  Menu,
  X,
  Sun,
  Moon,
  TrendingUp,
  Settings,
  ShieldAlert,
  GraduationCap
} from 'lucide-react'

interface SidebarItem {
  name: string
  path: string
  icon: React.ComponentType<any>
}

export const Layout: React.FC = () => {
  const { user, profile, signOut } = useAuth()
  const location = useLocation()
  const [isDark, setIsDark] = useState(true)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [unreadCount, setUnreadCount] = useState(0)

  const fetchUnreadCount = async () => {
    if (!user) return
    try {
      const { count, error } = await supabase
        .from('alerts_triggered')
        .select('*', { count: 'exact', head: true })
        .eq('is_read', false)
      if (error) throw error
      setUnreadCount(count || 0)
    } catch (err) {
      console.error('Lỗi lấy số lượng cảnh báo chưa đọc:', err)
    }
  }

  useEffect(() => {
    fetchUnreadCount()
    if (!user) return

    const channel = supabase
      .channel('layout_alerts_count')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'alerts_triggered'
        },
        () => {
          fetchUnreadCount()
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [user])

  // Sync dark mode class with state
  useEffect(() => {
    const root = window.document.documentElement
    if (isDark) {
      root.classList.add('dark')
    } else {
      root.classList.remove('dark')
    }
  }, [isDark])

  const menuItems: SidebarItem[] = [
    { name: 'Trang chủ', path: '/', icon: LayoutDashboard },
    { name: 'Bảng giá', path: '/market', icon: CandlestickChart },
    { name: 'Tín hiệu', path: '/signals', icon: Zap },
    { name: 'Chiến lược', path: '/strategies', icon: GitBranch },
    { name: 'Backtest', path: '/backtest', icon: FlaskConical },
    { name: 'Cảnh báo', path: '/alerts', icon: Bell },
    { name: 'Sổ lệnh', path: '/journal', icon: BookOpen },
    { name: 'Screener', path: '/screener', icon: SlidersHorizontal },
    { name: 'Mô phỏng', path: '/paper', icon: Briefcase },
    { name: 'Báo cáo', path: '/reports', icon: FileBarChart },
    { name: 'Watchlist', path: '/watchlist', icon: Star },
    { name: 'Tự động (mô phỏng)', path: '/auto-execute', icon: ShieldAlert },
    { name: 'Hướng dẫn (HDSD)', path: '/guide', icon: GraduationCap },
  ]

  const toggleTheme = () => {
    setIsDark(!isDark)
  }

  const handleLogout = async () => {
    if (window.confirm('Bạn có chắc chắn muốn đăng xuất khỏi terminal?')) {
      await signOut()
    }
  }

  return (
    <div className={`min-h-screen bg-[#0C0F14] text-[#E4E8EE] flex flex-col font-sans transition-colors duration-150`}>
      {/* 1. TOPBAR */}
      <header className="sticky top-0 z-30 h-14 bg-[#151A21]/90 backdrop-blur border-b border-[#232B36] flex items-center justify-between px-4 lg:px-6">
        <div className="flex items-center gap-3">
          {/* Mobile menu toggle */}
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="lg:hidden p-1 text-[#97A1B0] hover:text-[#E4E8EE] focus:outline-none"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>

          {/* Logo */}
          <Link to="/" className="flex items-center gap-2 select-none">
            <div className="w-8 h-8 bg-[#2E6FF2] rounded-lg flex items-center justify-center">
              <TrendingUp className="w-4 h-4 text-white" />
            </div>
            <span className="font-bold tracking-tight text-[16px] hidden sm:inline-block text-[#F7F9FB]">
              VIET-TRADER
            </span>
          </Link>
        </div>

        {/* Global Search & System actions */}
        <div className="flex items-center gap-3">
          {/* Quick search shortcut visual placeholder */}
          <div className="relative hidden md:block w-60">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#8c90a0] w-4.5 h-4.5" />
            <input
              type="text"
              readOnly
              placeholder="Tìm mã chứng khoán... (Ctrl+K)"
              className="w-full h-8 bg-[#0C0F14] border border-[#232B36] rounded-[4px] pl-8 pr-12 text-[12px] text-[#E4E8EE] outline-none cursor-pointer hover:border-[#2E6FF2] transition-colors"
            />
            <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] bg-[#1C232C] text-[#8c90a0] border border-[#232B36] rounded px-1.5 py-0.5">
              ⌘K
            </span>
          </div>

          {/* Dark Mode toggle */}
          <button
            onClick={toggleTheme}
            className="p-1.5 text-[#97A1B0] hover:text-[#E4E8EE] hover:bg-[#1C232C] rounded-md transition-colors"
            title="Đổi giao diện"
          >
            {isDark ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
          </button>

          {/* Notifications */}
          <Link
            to="/alerts"
            className="p-1.5 text-[#97A1B0] hover:text-[#E4E8EE] hover:bg-[#1C232C] rounded-md relative transition-colors"
            title="Xem cảnh báo"
          >
            <Bell className="w-5 h-5" />
            {unreadCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-red-500 text-white font-bold text-[9px] flex items-center justify-center border border-[#151A21] animate-pulse">
                {unreadCount}
              </span>
            )}
          </Link>

          {/* Hướng dẫn sử dụng */}
          <Link
            to="/guide"
            className="p-1.5 text-[#97A1B0] hover:text-[#E4E8EE] hover:bg-[#1C232C] rounded-md transition-colors"
            title="Hướng dẫn sử dụng"
          >
            <GraduationCap className="w-5 h-5" />
          </Link>

          {/* Notification settings */}
          <Link
            to="/settings/notifications"
            className="p-1.5 text-[#97A1B0] hover:text-[#E4E8EE] hover:bg-[#1C232C] rounded-md transition-colors"
            title="Cài đặt thông báo"
          >
            <Settings className="w-5 h-5" />
          </Link>

          {/* User profile dropdown visual */}
          <div className="flex items-center gap-2 pl-2 border-l border-[#232B36]">
            <div className="w-8 h-8 rounded-full bg-[#2E6FF2]/20 border border-[#2E6FF2]/30 flex items-center justify-center text-[13px] font-bold text-[#2E6FF2] overflow-hidden">
              {profile?.avatar_url ? (
                <img src={profile.avatar_url} alt="Avatar" className="w-full h-full object-cover" />
              ) : (
                profile?.full_name?.charAt(0) || profile?.email?.charAt(0).toUpperCase() || 'U'
              )}
            </div>
            <div className="hidden lg:block text-left">
              <p className="text-[12px] font-medium text-[#E4E8EE] max-w-[100px] truncate">
                {profile?.full_name || 'Nhà đầu tư'}
              </p>
              <p className="text-[10px] text-[#97A1B0] capitalize">{profile?.role || 'User'}</p>
            </div>
          </div>
        </div>
      </header>

      <div className="flex-grow flex relative">
        {/* 2. SIDEBAR - DESKTOP */}
        <aside className="hidden lg:flex flex-col w-[240px] border-r border-[#232B36] bg-[#151A21] fixed top-14 bottom-0 left-0 z-20 justify-between py-4">
          <nav className="space-y-1 px-2">
            {menuItems.map((item) => {
              const isActive = location.pathname === item.path
              const IconComponent = item.icon
              return (
                <Link
                  key={item.name}
                  to={item.path}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-[13px] font-medium transition-all group ${
                    isActive
                      ? 'bg-[#2E6FF2]/10 border-l-[3px] border-[#2E6FF2] text-[#2E6FF2]'
                      : 'text-[#97A1B0] hover:text-[#E4E8EE] hover:bg-[#1C232C]'
                  }`}
                >
                  <IconComponent
                    className={`w-5 h-5 transition-colors ${
                      isActive ? 'text-[#2E6FF2]' : 'text-[#97A1B0] group-hover:text-[#E4E8EE]'
                    }`}
                  />
                  {item.name}
                </Link>
              )
            })}
          </nav>

          {/* Logout Action */}
          <div className="px-4">
            <button
              onClick={handleLogout}
              className="w-full flex items-center gap-3 px-3 py-2 text-[#97A1B0] hover:text-red-400 hover:bg-red-950/20 border border-transparent hover:border-red-950/30 rounded-lg text-[13px] font-medium transition-all"
            >
              <LogOut className="w-5 h-5" />
              Đăng xuất
            </button>
          </div>
        </aside>

        {/* MOBILE SIDEBAR DRAWERS */}
        {mobileMenuOpen && (
          <div className="lg:hidden fixed inset-0 z-40 flex">
            {/* Backdrop */}
            <div
              className="fixed inset-0 bg-black/60 backdrop-blur-sm"
              onClick={() => setMobileMenuOpen(false)}
            ></div>

            {/* Sidebar content */}
            <div className="relative w-[260px] bg-[#151A21] border-r border-[#232B36] h-full flex flex-col justify-between py-6 z-50 animate-in">
              <div className="px-4 space-y-6">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 bg-[#2E6FF2] rounded-lg flex items-center justify-center">
                      <TrendingUp className="w-4 h-4 text-white" />
                    </div>
                    <span className="font-bold text-[16px] text-[#F7F9FB]">VIET-TRADER</span>
                  </div>
                  <button onClick={() => setMobileMenuOpen(false)} className="text-[#97A1B0] hover:text-[#E4E8EE]">
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <nav className="space-y-1">
                  {menuItems.map((item) => {
                    const isActive = location.pathname === item.path
                    const IconComponent = item.icon
                    return (
                      <Link
                        key={item.name}
                        to={item.path}
                        onClick={() => setMobileMenuOpen(false)}
                        className={`flex items-center gap-3 px-3 py-3 rounded-lg text-[14px] font-medium transition-all ${
                          isActive
                            ? 'bg-[#2E6FF2]/10 border-l-[3px] border-[#2E6FF2] text-[#2E6FF2]'
                            : 'text-[#97A1B0] hover:text-[#E4E8EE] hover:bg-[#1C232C]'
                        }`}
                      >
                        <IconComponent className="w-5 h-5" />
                        {item.name}
                      </Link>
                    )
                  })}
                </nav>
              </div>

              <div className="px-4">
                <button
                  onClick={() => {
                    setMobileMenuOpen(false)
                    handleLogout()
                  }}
                  className="w-full flex items-center gap-3 px-3 py-3 text-[#97A1B0] hover:text-red-400 hover:bg-red-950/20 border border-transparent hover:border-red-950/30 rounded-lg text-[14px] font-medium transition-all"
                >
                  <LogOut className="w-5 h-5" />
                  Đăng xuất
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 3. MAIN CONTENT WORKSPACE */}
        <main className="flex-grow min-h-[calc(100vh-3.5rem)] lg:pl-[240px] flex flex-col justify-between">
          <div className="p-4 lg:p-6 w-full max-w-[1400px] mx-auto">
            <Outlet />
          </div>

          {/* 4. FOOTER DISCLAIMER */}
          <footer className="w-full py-6 px-4 lg:px-6 bg-[#0C0F14] border-t border-[#232B36]/50 text-center select-none">
            <div className="max-w-[800px] mx-auto space-y-2 text-[#6B7585]">
              <p className="text-[11px] font-semibold tracking-wider uppercase">
                Thông báo miễn trừ trách nhiệm
              </p>
              <p className="text-[11px] leading-relaxed">
                VIET-TRADER là nền tảng phân tích và phát hiện tín hiệu kỹ thuật tự động. Mọi thông tin, phân tích và tín hiệu được cung cấp chỉ nhằm mục đích học tập, tham khảo và không cấu thành một lời khuyên đầu tư hay khuyến nghị mua bán cụ thể. Thị trường chứng khoán luôn tiềm ẩn rủi ro thua lỗ. Nhà đầu tư tự chịu trách nhiệm hoàn toàn đối với các quyết định giao dịch của mình.
              </p>
              <p className="text-[10px]">
                Phiên bản Phase 1 · Cập nhật EOD lúc 15h15 hàng ngày.
              </p>
            </div>
          </footer>
        </main>
      </div>

      {/* 5. BOTTOM NAVIGATION FOR MOBILE */}
      <nav className="lg:hidden sticky bottom-0 z-30 h-16 bg-[#151A21] border-t border-[#232B36] flex items-center justify-around px-2 py-1 select-none">
        <Link
          to="/"
          className={`flex flex-col items-center gap-1 text-[10px] ${
            location.pathname === '/' ? 'text-[#2E6FF2]' : 'text-[#97A1B0]'
          }`}
        >
          <LayoutDashboard className="w-5 h-5 mb-0.5" />
          Trang chủ
        </Link>
        <Link
          to="/market"
          className={`flex flex-col items-center gap-1 text-[10px] ${
            location.pathname === '/market' ? 'text-[#2E6FF2]' : 'text-[#97A1B0]'
          }`}
        >
          <CandlestickChart className="w-5 h-5 mb-0.5" />
          Bảng giá
        </Link>
        <Link
          to="/signals"
          className={`flex flex-col items-center gap-1 text-[10px] ${
            location.pathname === '/signals' ? 'text-[#2E6FF2]' : 'text-[#97A1B0]'
          }`}
        >
          <Zap className="w-5 h-5 mb-0.5" />
          Tín hiệu
        </Link>
        <Link
          to="/journal"
          className={`flex flex-col items-center gap-1 text-[10px] ${
            location.pathname === '/journal' ? 'text-[#2E6FF2]' : 'text-[#97A1B0]'
          }`}
        >
          <BookOpen className="w-5 h-5 mb-0.5" />
          Sổ lệnh
        </Link>
      </nav>
    </div>
  )
}

