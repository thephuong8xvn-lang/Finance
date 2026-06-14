import React, { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '@/lib/supabase'

export const Register: React.FC = () => {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [disclaimerAccepted, setDisclaimerAccepted] = useState(false)
  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const [successMsg, setSuccessMsg] = useState('')

  const navigate = useNavigate()

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setErrorMsg('')
    setSuccessMsg('')

    if (password !== confirmPassword) {
      setErrorMsg('Mật khẩu nhập lại không khớp.')
      setLoading(false)
      return
    }

    if (!disclaimerAccepted) {
      setErrorMsg('Bạn phải đồng ý với tuyên bố miễn trừ trách nhiệm.')
      setLoading(false)
      return
    }

    try {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
      })

      if (error) {
        setErrorMsg(error.message)
      } else {
        const user = data.user
        const session = data.session

        if (user && session) {
          // Auto-login happens (confirmations are off), update database accepted_disclaimer_at directly
          const nowStr = new Date().toISOString()
          await supabase
            .from('profiles')
            .update({ accepted_disclaimer_at: nowStr })
            .eq('id', user.id)

          setSuccessMsg('Đăng ký thành công!')
          setTimeout(() => {
            navigate('/')
          }, 1500)
        } else {
          // Confirmations are on, tell user to verify email
          setSuccessMsg('Đăng ký thành công! Vui lòng kiểm tra hộp thư email để xác nhận tài khoản.')
        }
      }
    } catch (err: any) {
      setErrorMsg('Đã có lỗi xảy ra. Vui lòng thử lại.')
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex items-center justify-center min-h-screen bg-[#0C0F14] relative selection:bg-[#2E6FF2]/30 overflow-hidden px-4">
      {/* Background Decoration */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-[#2E6FF2]/10 rounded-full blur-[120px]"></div>
        <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-[#c65400]/5 rounded-full blur-[120px]"></div>
      </div>

      <main className="w-full max-w-[440px] px-6 py-12 relative z-10 animate-in fade-in zoom-in duration-500">
        <div className="glass-card p-8 md:p-10 rounded-xl shadow-2xl flex flex-col gap-6">
          {/* Logo Section */}
          <div className="flex flex-col items-center gap-2">
            <div className="w-12 h-12 bg-[#2E6FF2] rounded-lg flex items-center justify-center mb-2 shadow-lg shadow-[#2E6FF2]/20">
              <span className="material-symbols-outlined text-white text-3xl" style={{ fontVariationSettings: "'FILL' 1" }}>
                monitoring
              </span>
            </div>
            <h1 className="text-[24px] font-bold text-[#E4E8EE] tracking-tighter">VIET-TRADER</h1>
            <p className="text-[14px] text-[#97A1B0]">Đăng ký tài khoản</p>
          </div>

          {errorMsg && (
            <div className="p-3 bg-red-950/40 border border-red-900/50 rounded-lg text-red-400 text-[13px] flex items-center gap-2">
              <span className="material-symbols-outlined text-[18px] flex-shrink-0">error</span>
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="p-3 bg-emerald-950/40 border border-emerald-900/50 rounded-lg text-emerald-400 text-[13px] flex items-center gap-2">
              <span className="material-symbols-outlined text-[18px] flex-shrink-0">check_circle</span>
              <span>{successMsg}</span>
            </div>
          )}

          {/* Form Section */}
          <form className="flex flex-col gap-4" onSubmit={handleRegister}>
            {/* Email Field */}
            <div className="flex flex-col gap-1.5">
              <label className="text-[11px] font-semibold text-[#97A1B0] uppercase tracking-widest px-0.5" htmlFor="email">
                Email
              </label>
              <div className="relative">
                <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-[#8c90a0] text-[20px]">
                  mail
                </span>
                <input
                  type="email"
                  id="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full bg-[#0C0F14] border border-[#232B36] rounded-lg py-2.5 pl-10 pr-4 text-[#E4E8EE] text-[14px] outline-none focus:border-[#2E6FF2] focus:ring-2 focus:ring-[#2E6FF2]/20 transition-all placeholder:text-[#8c90a0]/40"
                  placeholder="name@company.com"
                />
              </div>
            </div>

            {/* Password Field */}
            <div className="flex flex-col gap-1.5">
              <label className="text-[11px] font-semibold text-[#97A1B0] uppercase tracking-widest px-0.5" htmlFor="password">
                Mật khẩu
              </label>
              <div className="relative">
                <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-[#8c90a0] text-[20px]">
                  lock
                </span>
                <input
                  type="password"
                  id="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full bg-[#0C0F14] border border-[#232B36] rounded-lg py-2.5 pl-10 pr-4 text-[#E4E8EE] text-[14px] outline-none focus:border-[#2E6FF2] focus:ring-2 focus:ring-[#2E6FF2]/20 transition-all placeholder:text-[#8c90a0]/40"
                  placeholder="••••••••"
                />
              </div>
            </div>

            {/* Confirm Password Field */}
            <div className="flex flex-col gap-1.5">
              <label className="text-[11px] font-semibold text-[#97A1B0] uppercase tracking-widest px-0.5" htmlFor="confirm-password">
                Nhập lại mật khẩu
              </label>
              <div className="relative">
                <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-[#8c90a0] text-[20px]">
                  shield_lock
                </span>
                <input
                  type="password"
                  id="confirm-password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full bg-[#0C0F14] border border-[#232B36] rounded-lg py-2.5 pl-10 pr-4 text-[#E4E8EE] text-[14px] outline-none focus:border-[#2E6FF2] focus:ring-2 focus:ring-[#2E6FF2]/20 transition-all placeholder:text-[#8c90a0]/40"
                  placeholder="••••••••"
                />
              </div>
            </div>

            {/* Disclaimer Checkbox */}
            <div className="flex items-start gap-3 mt-1">
              <div className="relative flex items-center h-5">
                <input
                  type="checkbox"
                  id="disclaimer"
                  required
                  checked={disclaimerAccepted}
                  onChange={(e) => setDisclaimerAccepted(e.target.checked)}
                  className="w-4 h-4 bg-[#0C0F14] border-[#232B36] rounded text-[#2E6FF2] focus:ring-[#2E6FF2] focus:ring-offset-0 focus:ring-0"
                />
              </div>
              <label className="text-[13px] text-[#97A1B0] leading-tight select-none cursor-pointer" htmlFor="disclaimer">
                Tôi hiểu đây là công cụ phân tích, không phải lời khuyên đầu tư.
              </label>
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={loading}
              className="w-full bg-[#2E6FF2] hover:bg-[#1a5adb] text-white font-semibold py-3 rounded-lg transition-all shadow-lg shadow-[#2E6FF2]/20 active:scale-[0.98] mt-2 flex items-center justify-center gap-2"
            >
              {loading ? (
                <span className="material-symbols-outlined animate-spin text-[20px]">progress_activity</span>
              ) : (
                'Đăng ký'
              )}
            </button>
          </form>

          {/* Divider */}
          <div className="relative flex items-center my-1">
            <div className="flex-grow border-t border-[#232B36]"></div>
            <span className="flex-shrink mx-4 text-[11px] font-semibold text-[#8c90a0] uppercase tracking-wider">hoặc</span>
            <div className="flex-grow border-t border-[#232B36]"></div>
          </div>

          {/* Social Auth */}
          <button
            type="button"
            className="w-full bg-transparent border border-[#232B36] hover:bg-[#1c232c] text-[#E4E8EE] font-medium py-3 rounded-lg flex items-center justify-center gap-3 transition-all active:scale-[0.98]"
          >
            <svg height="20" viewBox="0 0 24 24" width="20">
              <path
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                fill="#4285F4"
              ></path>
              <path
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                fill="#34A853"
              ></path>
              <path
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"
                fill="#FBBC05"
              ></path>
              <path
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                fill="#EA4335"
              ></path>
            </svg>
            Đăng ký với Google
          </button>

          {/* Footer Link */}
          <div className="text-center mt-2">
            <p className="text-[13px] text-[#97A1B0]">
              Đã có tài khoản?
              <Link to="/login" className="text-[#2E6FF2] font-semibold hover:underline ml-1">
                Đăng nhập
              </Link>
            </p>
          </div>
        </div>

        {/* Terminal Branding Footer */}
        <div className="mt-8 text-center flex flex-col gap-2 opacity-50 text-[#8c90a0]">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em]">Viet-Trader Terminal v4.0</p>
          <div className="flex justify-center gap-4 text-[11px]">
            <a href="#" className="hover:text-[#2E6FF2] transition-colors">Bảo mật</a>
            <span className="w-1 h-1 bg-[#424654] rounded-full my-auto"></span>
            <a href="#" className="hover:text-[#2E6FF2] transition-colors">Điều khoản</a>
          </div>
        </div>
      </main>

      {/* Visual Polish: Data Grid Overlay */}
      <div
        className="fixed inset-0 pointer-events-none opacity-[0.03] z-0"
        style={{
          backgroundImage: 'radial-gradient(#97A1B0 0.5px, transparent 0.5px)',
          backgroundSize: '24px 24px',
        }}
      ></div>
    </div>
  )
}
