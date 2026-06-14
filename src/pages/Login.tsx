import React, { useState } from 'react'
import { Link, useNavigate, useLocation } from 'react-router-dom'
import { supabase } from '@/lib/supabase'

export const Login: React.FC = () => {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [rememberMe, setRememberMe] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  
  const navigate = useNavigate()
  const location = useLocation()
  
  // Route to navigate after login
  const from = (location.state as any)?.from?.pathname || '/'

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setErrorMsg('')

    try {
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password,
      })

      if (error) {
        setErrorMsg(error.message)
      } else {
        navigate(from, { replace: true })
      }
    } catch (err: any) {
      setErrorMsg('Đã có lỗi xảy ra. Vui lòng thử lại.')
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  const handleGoogleLogin = async () => {
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: window.location.origin
        }
      })
      if (error) {
        setErrorMsg(error.message)
      }
    } catch (err: any) {
      setErrorMsg('Không thể đăng nhập bằng Google.')
      console.error(err)
    }
  }

  return (
    <div className="flex items-center justify-center min-h-screen bg-[#0C0F14] relative selection:bg-[#2E6FF2]/30 overflow-hidden px-4">
      {/* Background Decoration */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        <div className="absolute top-[-10%] right-[-10%] w-[40%] h-[40%] bg-[#2E6FF2]/5 rounded-full blur-[120px]"></div>
        <div className="absolute bottom-[-10%] left-[-10%] w-[40%] h-[40%] bg-[#c65400]/5 rounded-full blur-[120px]"></div>
      </div>

      <main className="w-full max-w-[420px] animate-in fade-in zoom-in duration-500 relative z-10 py-12">
        {/* Login Card */}
        <div className="login-card bg-[#151A21] border border-[#232B36] rounded-[10px] p-8 md:p-10 shadow-2xl">
          {/* 1. Logo */}
          <div className="flex justify-center mb-8">
            <div className="flex items-center gap-2">
              <div className="w-10 h-10 bg-[#2E6FF2] rounded-lg flex items-center justify-center shadow-lg shadow-[#2E6FF2]/20">
                <span className="material-symbols-outlined text-white text-[24px]" style={{ fontVariationSettings: "'FILL' 1" }}>
                  trending_up
                </span>
              </div>
              <span className="text-[24px] font-bold tracking-tight text-[#E4E8EE]">VIET-TRADER</span>
            </div>
          </div>

          {/* 2. Title */}
          <div className="text-center mb-6">
            <h1 className="text-[18px] font-semibold text-[#E4E8EE] mb-1">Đăng nhập</h1>
            <p className="text-[13px] text-[#97A1B0]">Chào mừng bạn quay lại với hệ thống terminal</p>
          </div>

          {errorMsg && (
            <div className="mb-4 p-3 bg-red-950/40 border border-red-900/50 rounded-lg text-red-400 text-[13px] flex items-center gap-2">
              <span className="material-symbols-outlined text-[18px] flex-shrink-0">error</span>
              <span>{errorMsg}</span>
            </div>
          )}

          {/* 3. Form */}
          <form className="space-y-4" onSubmit={handleLogin}>
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-[#97A1B0] block px-0.5">
                Email
              </label>
              <div className="relative">
                <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-[#8c90a0] text-[20px]">
                  mail
                </span>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full h-11 bg-[#0C0F14] border border-[#232B36] rounded-lg pl-10 pr-4 text-[14px] text-[#E4E8EE] placeholder:text-[#97A1B0]/50 focus:border-[#2E6FF2] focus:ring-2 focus:ring-[#2E6FF2]/20 outline-none transition-all"
                  placeholder="name@company.com"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-[#97A1B0] block px-0.5">
                Mật khẩu
              </label>
              <div className="relative">
                <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-[#8c90a0] text-[20px]">
                  lock
                </span>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full h-11 bg-[#0C0F14] border border-[#232B36] rounded-lg pl-10 pr-12 text-[14px] text-[#E4E8EE] placeholder:text-[#97A1B0]/50 focus:border-[#2E6FF2] focus:ring-2 focus:ring-[#2E6FF2]/20 outline-none transition-all"
                  placeholder="••••••••"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8c90a0] hover:text-[#2E6FF2] transition-colors"
                >
                  <span className="material-symbols-outlined text-[20px]">
                    {showPassword ? 'visibility_off' : 'visibility'}
                  </span>
                </button>
              </div>
            </div>

            {/* 4. Remember & Forgot */}
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 cursor-pointer group">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="w-4 h-4 rounded border-[#232B36] bg-[#0C0F14] text-[#2E6FF2] focus:ring-offset-0 focus:ring-[#2E6FF2] focus:ring-0"
                />
                <span className="text-[13px] text-[#97A1B0] group-hover:text-[#E4E8EE] transition-colors">
                  Ghi nhớ
                </span>
              </label>
              <Link to="/forgot-password" className="text-[13px] text-[#2E6FF2] hover:underline">
                Quên mật khẩu?
              </Link>
            </div>

            {/* 5. Primary Button */}
            <button
              type="submit"
              disabled={loading}
              className="w-full h-11 bg-[#2E6FF2] text-[#F7F9FB] font-semibold rounded-[10px] hover:opacity-90 active:scale-[0.98] transition-all flex items-center justify-center gap-2 shadow-lg shadow-[#2E6FF2]/20"
            >
              {loading ? (
                <span className="material-symbols-outlined animate-spin text-[20px]">progress_activity</span>
              ) : (
                <>
                  Đăng nhập
                  <span className="material-symbols-outlined text-[18px]">login</span>
                </>
              )}
            </button>

            {/* 6. Divider */}
            <div className="relative py-2 flex items-center">
              <div className="flex-grow border-t border-[#232B36]"></div>
              <span className="flex-shrink mx-4 text-[11px] font-semibold uppercase tracking-wider text-[#97A1B0]">hoặc</span>
              <div className="flex-grow border-t border-[#232B36]"></div>
            </div>

            {/* 7. Social Button */}
            <button
              type="button"
              onClick={handleGoogleLogin}
              className="w-full h-11 border border-[#232B36] bg-transparent text-[#E4E8EE] font-medium rounded-[10px] hover:bg-[#1C232C] transition-colors flex items-center justify-center gap-3 active:scale-[0.98]"
            >
              <svg className="w-5 h-5" viewBox="0 0 24 24">
                <path
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  fill="#4285F4"
                ></path>
                <path
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  fill="#34A853"
                ></path>
                <path
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                  fill="#FBBC05"
                ></path>
                <path
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.66l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                  fill="#EA4335"
                ></path>
              </svg>
              Đăng nhập với Google
            </button>
          </form>

          {/* 8. Footer Link */}
          <div className="mt-8 text-center">
            <p className="text-[13px] text-[#97A1B0]">
              Chưa có tài khoản?
              <Link to="/register" className="text-[#2E6FF2] font-semibold hover:underline ml-1">
                Đăng ký
              </Link>
            </p>
          </div>
        </div>

        {/* Atmospheric Elements */}
        <div className="flex items-center justify-center gap-6 opacity-40 mt-6 text-[#97A1B0]">
          <div className="flex items-center gap-1.5">
            <span className="material-symbols-outlined text-[16px]">verified_user</span>
            <span className="text-[11px] font-semibold uppercase tracking-wider">Mã hóa AES-256</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="material-symbols-outlined text-[16px]">speed</span>
            <span className="text-[11px] font-semibold uppercase tracking-wider">Độ trễ thấp</span>
          </div>
        </div>
      </main>
    </div>
  )
}
