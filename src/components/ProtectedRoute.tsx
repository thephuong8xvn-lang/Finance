import React from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '@/context/AuthContext'

export const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loading, acceptedDisclaimer, acceptDisclaimer } = useAuth()
  const location = useLocation()
  const [accepting, setAccepting] = React.useState(false)

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0C0F14] flex items-center justify-center text-[#E4E8EE]">
        <div className="flex flex-col items-center gap-4">
          <span className="material-symbols-outlined animate-spin text-4xl text-[#2E6FF2]">progress_activity</span>
          <p className="text-[14px] text-[#97A1B0]">Đang tải dữ liệu terminal...</p>
        </div>
      </div>
    )
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />
  }

  // Nếu đã đăng nhập nhưng chưa xác nhận disclaimer (ví dụ đăng nhập Google lần đầu)
  if (!acceptedDisclaimer) {
    const handleAccept = async () => {
      setAccepting(true)
      await acceptDisclaimer()
      setAccepting(false)
    }

    return (
      <div className="min-h-screen bg-[#0C0F14] flex items-center justify-center p-6">
        <div className="glass-card max-w-[480px] w-full p-8 rounded-xl flex flex-col gap-6 animate-in">
          <div className="flex items-center gap-3 text-amber-500">
            <span className="material-symbols-outlined text-3xl">warning</span>
            <h2 className="text-[18px] font-semibold text-[#F7F9FB]">Tuyên bố miễn trừ trách nhiệm</h2>
          </div>
          
          <div className="text-[13px] text-[#97A1B0] space-y-3 leading-relaxed">
            <p>
              Chào mừng bạn đến với <strong>VIET-TRADER</strong>. Trước khi tiếp tục sử dụng hệ thống terminal, bạn cần xác nhận và đồng ý với các điều khoản miễn trừ trách nhiệm dưới đây:
            </p>
            <ul className="list-disc pl-5 space-y-2">
              <li>Không hệ thống nào đảm bảo lợi nhuận. App là công cụ hỗ trợ phân tích, KHÔNG phải lời khuyên đầu tư. Người dùng tự chịu trách nhiệm với mọi quyết định giao dịch của mình.</li>
              <li>Tín hiệu chỉ mang tính tham khảo và chỉ đáng tin cậy sau khi qua backtest nghiêm ngặt và tính đủ thuế, phí, trượt giá thực tế.</li>
            </ul>
          </div>

          <button
            onClick={handleAccept}
            disabled={accepting}
            className="w-full h-11 bg-[#2E6FF2] hover:opacity-90 text-white font-semibold rounded-lg flex items-center justify-center gap-2 transition-all active:scale-[0.98]"
          >
            {accepting ? (
              <span className="material-symbols-outlined animate-spin text-[20px]">progress_activity</span>
            ) : (
              <>
                Tôi đã hiểu và đồng ý
                <span className="material-symbols-outlined text-[20px]">check_circle</span>
              </>
            )}
          </button>
        </div>
      </div>
    )
  }

  return <>{children}</>
}
