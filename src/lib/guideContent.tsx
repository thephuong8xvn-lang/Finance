// =====================================================================
// NỘI DUNG HƯỚNG DẪN SỬ DỤNG (HDSD)
// ---------------------------------------------------------------------
// ĐÂY LÀ NGUỒN DUY NHẤT của tài liệu HDSD hiển thị trong app (/guide).
// MỖI KHI NÂNG CẤP ỨNG DỤNG:
//   1. Cập nhật/thêm block trong GUIDE_SECTIONS cho tính năng thay đổi.
//   2. Tăng GUIDE_VERSION + đổi GUIDE_UPDATED (ngày).
//   3. Thêm 1 mục vào CHANGELOG (mới nhất lên đầu).
// Giữ văn phong ngắn gọn, có bước thực hiện rõ ràng. Tiếng Việt.
// =====================================================================
import {
  Info, Rocket, LayoutDashboard, CandlestickChart, LineChart, Star,
  SlidersHorizontal, Zap, GitBranch, Sliders, FlaskConical, Trophy,
  Bell, BellRing, BookOpen, Briefcase, FileBarChart, ShieldAlert,
  GraduationCap, HelpCircle, type LucideIcon,
} from 'lucide-react'

export const GUIDE_VERSION = '1.0.0'
export const GUIDE_UPDATED = '14/06/2026'

export interface ChangelogEntry {
  version: string
  date: string
  changes: string[]
}

// Mới nhất lên đầu.
export const CHANGELOG: ChangelogEntry[] = [
  {
    version: '1.0.0',
    date: '14/06/2026',
    changes: [
      'Ra mắt tài liệu Hướng dẫn sử dụng (HDSD) ngay trong ứng dụng.',
      'Bao phủ toàn bộ tính năng Phase 1 → Phase 3: bảng giá, tín hiệu, chiến lược, tối ưu tham số, backtest, bảng xếp hạng (gồm mô hình ML), cảnh báo, thông báo đa kênh, sổ lệnh, mô phỏng + phân tích rủi ro danh mục, báo cáo, và mô phỏng đặt lệnh tự động.',
      'Bổ sung mục Khái niệm & thuật ngữ và Câu hỏi thường gặp.',
    ],
  },
]

export type Block =
  | { type: 'p'; text: string }
  | { type: 'steps'; items: string[] }
  | { type: 'list'; items: string[] }
  | { type: 'tip'; text: string }
  | { type: 'warn'; text: string }

export interface GuideSection {
  id: string
  title: string
  icon: LucideIcon
  summary: string
  blocks: Block[]
}

export const GUIDE_SECTIONS: GuideSection[] = [
  // -----------------------------------------------------------------
  {
    id: 'gioi-thieu',
    title: 'Giới thiệu & nguyên tắc an toàn',
    icon: Info,
    summary: 'VIET-TRADER là gì và những điều bắt buộc phải nhớ trước khi dùng.',
    blocks: [
      { type: 'p', text: 'VIET-TRADER là nền tảng phân tích & phát hiện tín hiệu kỹ thuật cho thị trường chứng khoán Việt Nam. Ứng dụng giúp bạn theo dõi giá, phát hiện tín hiệu, xây dựng và kiểm chứng chiến lược, mô phỏng danh mục và nhận cảnh báo.' },
      { type: 'warn', text: 'Đây là CÔNG CỤ HỖ TRỢ QUYẾT ĐỊNH, KHÔNG phải lời khuyên đầu tư. Mọi tín hiệu/phân tích chỉ để tham khảo. Bạn tự chịu trách nhiệm với quyết định giao dịch của mình.' },
      { type: 'warn', text: 'Ứng dụng CHỈ mô phỏng (dry-run). Tính năng "đặt lệnh tự động" không kết nối công ty chứng khoán và không bao giờ mua/bán bằng tiền thật — mục đích là để đánh giá chiến lược trước khi bạn tự đầu tư bằng tay.' },
      { type: 'list', items: [
        'Mọi giá hiển thị theo Đồng (₫); tính toán dùng giá điều chỉnh (adj_close) để loại ảnh hưởng cổ tức/chia tách.',
        'Dữ liệu cập nhật theo phiên (EOD) — thường sau 15h15 mỗi ngày giao dịch.',
        'Dữ liệu cá nhân (watchlist, cảnh báo, sổ lệnh, danh mục mô phỏng) chỉ mình bạn xem được.',
      ] },
    ],
  },
  // -----------------------------------------------------------------
  {
    id: 'bat-dau',
    title: 'Bắt đầu nhanh',
    icon: Rocket,
    summary: 'Đăng ký, đăng nhập, xác nhận miễn trừ và thiết lập hồ sơ vốn/rủi ro.',
    blocks: [
      { type: 'steps', items: [
        'Mở trang Đăng ký, tạo tài khoản bằng email + mật khẩu (hoặc đăng nhập Google nếu được bật).',
        'Đăng nhập. Lần đầu, đọc và xác nhận Thông báo miễn trừ trách nhiệm.',
        'Thiết lập hồ sơ rủi ro: vốn dự kiến, % rủi ro mỗi lệnh, phí công ty chứng khoán, trần % vốn/vị thế và số vị thế mở tối đa. Các tham số này được dùng cho cảnh báo tập trung, mô phỏng và phân tích rủi ro danh mục.',
        'Mở Bảng giá hoặc Trang chủ để bắt đầu.',
      ] },
      { type: 'tip', text: 'Thiết lập hồ sơ rủi ro sát thực tế ngay từ đầu — nhiều tính năng (mô phỏng, cảnh báo tập trung, VaR) lấy số liệu từ đây.' },
    ],
  },
  // -----------------------------------------------------------------
  {
    id: 'trang-chu',
    title: 'Trang chủ Terminal',
    icon: LayoutDashboard,
    summary: 'Tổng quan thị trường, chế độ thị trường (regime) và lối tắt.',
    blocks: [
      { type: 'p', text: 'Trang chủ tổng hợp tình hình chung: chỉ số VN-Index, các nhóm tín hiệu nổi bật và biểu ngữ Chế độ thị trường (regime) hôm nay.' },
      { type: 'list', items: [
        'Biểu ngữ Chế độ thị trường cho biết xu hướng (tăng/giảm/đi ngang), biến động (cao/thấp) và độ rộng (% mã trên MA50).',
        'Dùng chế độ thị trường để biết bối cảnh chung trước khi vào lệnh; nhiều chiến lược chỉ phát tín hiệu mua khi regime phù hợp.',
      ] },
      { type: 'tip', text: 'Khi thị trường ở chế độ "giảm", hãy thận trọng với tín hiệu mua — đó là lý do hệ thống có thể tạm khóa tín hiệu mua của một số chiến lược.' },
    ],
  },
  // -----------------------------------------------------------------
  {
    id: 'bang-gia',
    title: 'Bảng giá',
    icon: CandlestickChart,
    summary: 'Theo dõi giá nhiều mã, lọc nhóm và mở chi tiết từng mã.',
    blocks: [
      { type: 'steps', items: [
        'Vào mục Bảng giá ở thanh điều hướng.',
        'Lọc theo nhóm (vd VN30) hoặc tìm mã cụ thể.',
        'Nhấn vào một mã để mở trang Chi tiết cổ phiếu.',
      ] },
      { type: 'list', items: [
        'Các cột thường gặp: giá khớp, thay đổi (%), khối lượng, và các chỉ báo tóm tắt.',
        'Màu xanh = tăng, đỏ = giảm, vàng/tham chiếu = đứng giá (quy ước sàn VN).',
      ] },
    ],
  },
  // -----------------------------------------------------------------
  {
    id: 'chi-tiet-ma',
    title: 'Chi tiết cổ phiếu',
    icon: LineChart,
    summary: 'Biểu đồ, chỉ báo kỹ thuật, cơ bản, khối ngoại và tín hiệu của một mã.',
    blocks: [
      { type: 'p', text: 'Trang chi tiết gom mọi thông tin của một mã: biểu đồ giá/nến, các chỉ báo (RSI, MA, MACD, Bollinger, khối lượng), số liệu cơ bản (P/E, P/B, ROE…), giao dịch khối ngoại và lịch sử tín hiệu.' },
      { type: 'steps', items: [
        'Mở từ Bảng giá, Watchlist, kết quả Screener, hoặc gõ mã vào ô tìm kiếm.',
        'Xem biểu đồ và chỉ báo để đánh giá xu hướng/điểm vào.',
        'Thêm vào Watchlist hoặc tạo Cảnh báo trực tiếp cho mã đang xem.',
      ] },
    ],
  },
  // -----------------------------------------------------------------
  {
    id: 'watchlist',
    title: 'Watchlist theo dõi',
    icon: Star,
    summary: 'Danh sách mã quan tâm để theo dõi nhanh và đặt cảnh báo hàng loạt.',
    blocks: [
      { type: 'steps', items: [
        'Vào Watchlist, thêm mã bằng cách nhập mã (có gợi ý tự động).',
        'Theo dõi giá/biến động của các mã đã lưu ở một nơi.',
        'Tạo cảnh báo phạm vi "Watchlist" để áp một điều kiện cho tất cả mã đang theo dõi.',
      ] },
      { type: 'tip', text: 'Watchlist là đầu vào tiện lợi cho cảnh báo: một quy tắc giá/chỉ báo có thể áp đồng thời cho mọi mã trong danh sách.' },
    ],
  },
  // -----------------------------------------------------------------
  {
    id: 'screener',
    title: 'Screener (bộ lọc cổ phiếu)',
    icon: SlidersHorizontal,
    summary: 'Lọc cổ phiếu theo điều kiện kỹ thuật và cơ bản.',
    blocks: [
      { type: 'steps', items: [
        'Vào Screener, thêm các điều kiện lọc: chỉ số cơ bản (P/E, P/B, ROE, tăng trưởng…), chỉ báo kỹ thuật (RSI…), so sánh giá với đường MA.',
        'Kết hợp nhiều điều kiện (thỏa TẤT CẢ hoặc BẤT KỲ).',
        'Chạy lọc để ra danh sách mã thỏa điều kiện; nhấn vào mã để xem chi tiết.',
      ] },
      { type: 'tip', text: 'Bạn có thể chuyển bộ lọc Screener thành một quy tắc Cảnh báo áp lên Watchlist để được báo khi có mã mới thỏa điều kiện.' },
    ],
  },
  // -----------------------------------------------------------------
  {
    id: 'tin-hieu',
    title: 'Tín hiệu giao dịch',
    icon: Zap,
    summary: 'Xem tín hiệu mua/bán mới nhất do các chiến lược phát ra.',
    blocks: [
      { type: 'p', text: 'Mục Tín hiệu liệt kê các tín hiệu (mua/bán/chốt lời/cắt lỗ) do chiến lược hệ thống và chiến lược của bạn phát ra sau mỗi phiên, kèm giá tại thời điểm phát, gợi ý cắt lỗ/mục tiêu và lý do.' },
      { type: 'steps', items: [
        'Lọc theo loại tín hiệu, chiến lược hoặc mã.',
        'Nhấn vào tín hiệu để xem chi tiết mã và bối cảnh chỉ báo (snapshot).',
        'Nếu quyết định hành động, ghi vào Sổ lệnh để theo dõi kết quả.',
      ] },
      { type: 'warn', text: 'Tín hiệu là tham khảo, không phải lệnh khuyến nghị. Luôn đối chiếu với bối cảnh thị trường và quản trị rủi ro của bạn.' },
    ],
  },
  // -----------------------------------------------------------------
  {
    id: 'chien-luoc',
    title: 'Chiến lược',
    icon: GitBranch,
    summary: 'Dùng chiến lược hệ thống/cộng đồng và tự tạo chiến lược không cần code.',
    blocks: [
      { type: 'p', text: 'Trang Chiến lược gồm: Chiến lược hệ thống (có sẵn, vd Cắt vàng MA50/200, Bật lại từ quá bán RSI), Cộng đồng (chiến lược công khai đã kiểm chứng) và các chiến lược của riêng bạn.' },
      { type: 'steps', items: [
        'Mở một chiến lược để xem luật vào/ra, bộ lọc, tham số rủi ro và hiệu suất.',
        'Nhấn "Tạo chiến lược mới" để mở wizard không-code: chọn luật vào/ra (giao cắt MA, ngưỡng RSI…), bộ lọc thanh khoản, cắt lỗ/mục tiêu.',
        'Tùy chọn khai báo "chế độ thị trường ưa thích" để chỉ phát tín hiệu mua khi bối cảnh phù hợp.',
        'Lưu, rồi Backtest và/hoặc Tối ưu tham số trước khi dùng.',
      ] },
      { type: 'tip', text: 'Chiến lược của bạn ở trạng thái nháp → kiểm chứng (validated) → chạy (live). Chỉ chiến lược đã kiểm chứng mới nên dùng để ra quyết định thật.' },
    ],
  },
  // -----------------------------------------------------------------
  {
    id: 'toi-uu',
    title: 'Tối ưu tham số (walk-forward)',
    icon: Sliders,
    summary: 'Quét lưới tham số chống overfit và áp bộ tham số tốt nhất an toàn.',
    blocks: [
      { type: 'p', text: 'Bộ tối ưu quét nhiều tổ hợp tham số (vd MA nhanh/chậm, ngưỡng RSI, cắt lỗ/mục tiêu) bằng phương pháp walk-forward: chọn tham số trên dữ liệu trong mẫu (in-sample) rồi kiểm trên dữ liệu ngoài mẫu (out-of-sample) để hạn chế khớp quá mức (overfit).' },
      { type: 'steps', items: [
        'Tại thẻ một chiến lược, nhấn "Tối ưu tham số".',
        'Chờ hệ thống chạy hàng đợi; xem bảng kết quả xếp theo hiệu suất ngoài mẫu.',
        'Chú ý cờ cảnh báo overfit (chênh lệch lớn giữa in-sample và out-of-sample).',
        'Nhấn "Áp tham số tốt nhất" để tạo một chiến lược nháp mới với bộ tham số tốt — KHÔNG ghi đè bản gốc.',
      ] },
      { type: 'warn', text: 'Tổ hợp bị gắn cờ overfit thường "đẹp" trong quá khứ nhưng dễ thất bại ngoài thực tế. Ưu tiên bộ tham số ổn định ngoài mẫu hơn là điểm số cao nhất.' },
    ],
  },
  // -----------------------------------------------------------------
  {
    id: 'backtest',
    title: 'Backtest hệ thống',
    icon: FlaskConical,
    summary: 'Kiểm tra hiệu suất chiến lược trên dữ liệu lịch sử.',
    blocks: [
      { type: 'steps', items: [
        'Vào Backtest, chọn chiến lược và khoảng thời gian.',
        'Chạy và xem kết quả: lợi nhuận, tỷ lệ thắng, drawdown, so sánh với mua-và-giữ.',
        'Dùng kết quả để quyết định có nâng trạng thái chiến lược lên kiểm chứng/chạy hay không.',
      ] },
      { type: 'tip', text: 'Hiệu suất quá khứ không đảm bảo tương lai. Hãy xem cả giai đoạn thị trường giảm để biết chiến lược chịu rủi ro thế nào.' },
    ],
  },
  // -----------------------------------------------------------------
  {
    id: 'xep-hang',
    title: 'Bảng xếp hạng chiến lược',
    icon: Trophy,
    summary: 'So sánh hiệu suất THỰC của các chiến lược, gồm cả mô hình ML và cảnh báo drift.',
    blocks: [
      { type: 'p', text: 'Bảng xếp hạng so các chiến lược theo hiệu suất tín hiệu THỰC (live), không phải chỉ backtest. Mô hình ML đã kiểm chứng cũng xuất hiện ở đây như một "chiến lược" và cạnh tranh sòng phẳng.' },
      { type: 'list', items: [
        'Mỗi dòng hiển thị tỷ lệ thắng thực, lợi nhuận trung bình, số tín hiệu và thứ hạng.',
        'Chiến lược ML có nhãn riêng kèm độ chính xác ngoài mẫu (OOS) và ngày huấn luyện.',
        'Cảnh báo "drift" bật khi hiệu suất thực lệch nhiều so với kết quả kiểm chứng — dấu hiệu mô hình/chiến lược đang kém đi.',
      ] },
      { type: 'warn', text: 'Chỉ mô hình ML vượt được mốc tham chiếu (baseline) ngoài mẫu mới được phát tín hiệu. Mô hình chưa đạt sẽ bị giữ ở trạng thái thử nghiệm và không hiển thị tín hiệu.' },
    ],
  },
  // -----------------------------------------------------------------
  {
    id: 'canh-bao',
    title: 'Cảnh báo',
    icon: Bell,
    summary: 'Đặt quy tắc cảnh báo giá/chỉ báo/tín hiệu và xem lịch sử kích hoạt.',
    blocks: [
      { type: 'steps', items: [
        'Vào Cảnh báo → "Tạo quy tắc mới".',
        'Đặt tên gợi nhớ, chọn phạm vi: một mã, theo tín hiệu chiến lược, hoặc toàn bộ Watchlist.',
        'Chọn loại điều kiện: Giá, Chỉ báo kỹ thuật, Giao cắt MA, Đột biến khối lượng, hoặc Cơ bản (P/E, ROE…).',
        'Có thể kết hợp nhiều điều kiện (thỏa TẤT CẢ / BẤT KỲ).',
        'Chọn kênh nhận (in-app, email) và thời gian chờ kích hoạt lại (cooldown) để tránh spam.',
        'Lưu. Khi điều kiện thỏa sau phiên, cảnh báo xuất hiện ở thẻ "Lịch sử cảnh báo" và biểu tượng chuông trên thanh trên.',
      ] },
      { type: 'tip', text: 'Giá nhập theo nghìn đồng trên giao diện (vd 29.15 = 29.150 ₫). Cooldown 24 giờ là mức khuyên dùng cho hầu hết quy tắc.' },
      { type: 'p', text: 'Để nhận cảnh báo qua Web Push hoặc Zalo (ngoài email/in-app), hãy bật kênh tương ứng ở mục Thông báo đa kênh.' },
    ],
  },
  // -----------------------------------------------------------------
  {
    id: 'thong-bao',
    title: 'Thông báo đa kênh',
    icon: BellRing,
    summary: 'Bật email, thông báo đẩy (Web Push) và Zalo; chọn loại sự kiện muốn nhận.',
    blocks: [
      { type: 'p', text: 'Mở bằng biểu tượng bánh răng (Cài đặt) ở thanh trên, hoặc đường dẫn /settings/notifications.' },
      { type: 'steps', items: [
        'Bật/tắt từng kênh: Email, Thông báo đẩy (Web Push) trên trình duyệt, và Zalo OA.',
        'Với Web Push: nhấn bật và cho phép quyền thông báo của trình duyệt; có thể nhận báo cả khi không mở tab.',
        'Với Zalo: follow Official Account và dán Zalo User ID rồi nhấn Liên kết.',
        'Ở mục "Loại sự kiện muốn nhận", bật/tắt theo: Tín hiệu chiến lược, Cảnh báo giá/chỉ báo, Báo cáo định kỳ, Sự kiện quyền (GDKHQ).',
      ] },
      { type: 'list', items: [
        'Các kênh hoạt động song song; lỗi một kênh không ảnh hưởng kênh khác.',
        'Tùy chọn loại sự kiện áp cho mọi kênh đang bật.',
      ] },
      { type: 'tip', text: 'Web Push cần được quản trị viên cấu hình khóa (VAPID) phía máy chủ. Nếu nút bị mờ kèm ghi chú thiếu cấu hình, hãy dùng email/in-app trong lúc chờ.' },
    ],
  },
  // -----------------------------------------------------------------
  {
    id: 'so-lenh',
    title: 'Nhật ký & Sổ lệnh',
    icon: BookOpen,
    summary: 'Ghi lệnh thật bạn đã đặt, theo dõi lãi/lỗ và rút kinh nghiệm.',
    blocks: [
      { type: 'p', text: 'Sổ lệnh ghi lại các lệnh THẬT bạn đã thực hiện tại công ty chứng khoán (ứng dụng không tự đặt lệnh). Hệ thống tự tính phí mua/bán và thuế bán 0,1% theo quy định VN.' },
      { type: 'steps', items: [
        'Nhấn "Ghi sổ lệnh mua mới": nhập mã, ngày, giá, khối lượng, cắt lỗ/mục tiêu dự kiến, lý do và mức độ tin tưởng.',
        'Theo dõi lãi/lỗ chưa thực hiện của lệnh mở (định giá lại theo giá đóng cửa mới nhất).',
        'Khi đóng lệnh, nhập giá/ngày bán và lý do thoát; hệ thống tính lãi/lỗ thực hiện.',
        'Dùng phần nhật ký/tâm lý để ghi lại bài học cho lần sau.',
      ] },
      { type: 'tip', text: 'Ghi cả lý do và cảm xúc khi vào/ra lệnh — đây là dữ liệu quý để cải thiện kỷ luật giao dịch.' },
    ],
  },
  // -----------------------------------------------------------------
  {
    id: 'mo-phong',
    title: 'Mô phỏng (Paper) & Rủi ro danh mục',
    icon: Briefcase,
    summary: 'Giao dịch giả lập bằng tiền ảo và phân tích VaR/tương quan/tập trung.',
    blocks: [
      { type: 'p', text: 'Mục Mô phỏng cho phép xây danh mục giả lập (paper) để thử chiến lược mà không rủi ro tiền thật. Danh mục được định giá lại mỗi phiên.' },
      { type: 'steps', items: [
        'Mở Mô phỏng, tạo lệnh mua/bán ảo theo giá thị trường.',
        'Theo dõi giá trị danh mục, lãi/lỗ và đường vốn (equity) theo thời gian.',
        'Mở phần Phân tích rủi ro danh mục để xem VaR (95%/99%), biến động, ma trận tương quan giữa các vị thế, đóng góp rủi ro từng mã và mức tập trung ngành.',
      ] },
      { type: 'list', items: [
        'Cảnh báo bật khi hai mã tương quan quá cao (≥ 0,8), khi một vị thế vượt trần % vốn, hoặc khi tập trung ngành vượt ngưỡng bạn đặt.',
        'Phân tích rủi ro cũng áp được cho sổ lệnh thật (ở mục Báo cáo).',
      ] },
      { type: 'tip', text: 'Tương quan cao giữa các mã làm danh mục kém đa dạng hơn vẻ ngoài — VaR và heatmap giúp bạn nhận ra điều đó.' },
    ],
  },
  // -----------------------------------------------------------------
  {
    id: 'bao-cao',
    title: 'Báo cáo',
    icon: FileBarChart,
    summary: 'Báo cáo hiệu suất định kỳ và phân tích hành vi giao dịch.',
    blocks: [
      { type: 'p', text: 'Mục Báo cáo tổng kết hiệu suất theo kỳ (tuần/tháng) từ sổ lệnh thật, kèm phân tích hành vi (vd hay cắt lời sớm/để lỗ chạy) và phân tích rủi ro danh mục thật.' },
      { type: 'steps', items: [
        'Vào Báo cáo, chọn kỳ muốn xem.',
        'Đọc các chỉ số: lợi nhuận, tỷ lệ thắng, lãi/lỗ trung bình, drawdown.',
        'Xem khối Rủi ro để biết VaR và mức tập trung của danh mục thật.',
      ] },
    ],
  },
  // -----------------------------------------------------------------
  {
    id: 'tu-dong',
    title: 'Tự động (mô phỏng)',
    icon: ShieldAlert,
    summary: 'Sinh lệnh GIẢ LẬP theo tín hiệu để đánh giá chiến lược — không đặt lệnh thật.',
    blocks: [
      { type: 'warn', text: 'Tính năng này CHỈ mô phỏng. Ứng dụng không kết nối broker và không bao giờ đặt lệnh bằng tiền thật. Mục đích là xem chiến lược sẽ "đặt lệnh" thế nào để bạn so sánh và tối ưu.' },
      { type: 'steps', items: [
        'Vào "Tự động (mô phỏng)".',
        'Đặt giới hạn cứng: số lệnh tối đa/ngày và giá trị tối đa/lệnh (kết hợp với hồ sơ rủi ro: % vốn/vị thế, số vị thế mở, ngưỡng drawdown).',
        'Bật tự động hóa cho từng chiến lược (chỉ chiến lược của bạn đã ở trạng thái kiểm chứng/chạy).',
        'Nhấn Bật mô phỏng. Sau mỗi phiên, hệ thống sinh lệnh giả lập theo tín hiệu và ghi vào Nhật ký lệnh.',
      ] },
      { type: 'list', items: [
        'Mỗi lệnh đều qua kiểm tra rủi ro cứng TRƯỚC khi giả lập: vượt giới hạn → trạng thái "rejected" kèm lý do, không tạo lệnh.',
        'Lệnh hợp lệ có trạng thái "dry_run" (giả lập) kèm mã tham chiếu DRYRUN-…',
        'Idempotent: mỗi tín hiệu chỉ sinh tối đa một lệnh, chạy lại không nhân đôi.',
        'Tắt bất cứ lúc nào để dừng sinh lệnh mô phỏng.',
      ] },
    ],
  },
  // -----------------------------------------------------------------
  {
    id: 'khai-niem',
    title: 'Khái niệm & thuật ngữ',
    icon: GraduationCap,
    summary: 'Giải thích nhanh các thuật ngữ hay gặp trong ứng dụng.',
    blocks: [
      { type: 'list', items: [
        'adj_close (giá điều chỉnh): giá đã hiệu chỉnh cổ tức/chia tách, dùng cho mọi tính toán để so sánh công bằng theo thời gian.',
        'Chế độ thị trường (regime): trạng thái chung của thị trường (xu hướng/biến động/độ rộng) dùng để bật/tắt chiến lược theo bối cảnh.',
        'Walk-forward: cách kiểm thử chọn tham số trên quá khứ rồi kiểm trên giai đoạn kế tiếp, hạn chế overfit.',
        'Overfit (khớp quá mức): chiến lược "đẹp" trên quá khứ nhưng kém ngoài thực tế.',
        'In-sample / Out-of-sample (OOS): dữ liệu dùng để chọn tham số / dữ liệu để kiểm chứng độc lập.',
        'Baseline: mốc tham chiếu (vd mua-và-giữ, đà tăng ngây thơ) mà mô hình ML phải vượt mới được dùng.',
        'Drift: hiện tượng hiệu suất thực lệch dần khỏi kết quả kiểm chứng.',
        'VaR (Value at Risk): mức lỗ tối đa ước tính của danh mục ở độ tin cậy 95%/99% trong điều kiện bình thường.',
        'Drawdown: mức sụt giảm từ đỉnh vốn — đo độ đau của một chiến lược/danh mục.',
        'Dry-run: chế độ giả lập, không gửi lệnh thật.',
      ] },
    ],
  },
  // -----------------------------------------------------------------
  {
    id: 'faq',
    title: 'Câu hỏi thường gặp',
    icon: HelpCircle,
    summary: 'Những thắc mắc phổ biến khi sử dụng.',
    blocks: [
      { type: 'p', text: 'Ứng dụng có tự mua/bán giúp tôi không? — Không. Đây là công cụ hỗ trợ; mọi "đặt lệnh" chỉ là mô phỏng. Bạn tự đặt lệnh tại công ty chứng khoán.' },
      { type: 'p', text: 'Vì sao tôi không nhận được cảnh báo? — Kiểm tra: quy tắc đang bật, điều kiện đã thỏa sau phiên, kênh nhận đã bật ở Thông báo đa kênh, và cooldown chưa chặn lần kích hoạt mới.' },
      { type: 'p', text: 'Vì sao chiến lược không phát tín hiệu mua? — Có thể do bộ lọc thanh khoản, hoặc chiến lược chỉ phát khi chế độ thị trường phù hợp (regime), hoặc đang ở trạng thái nháp.' },
      { type: 'p', text: 'Dữ liệu cập nhật khi nào? — Theo phiên (EOD), thường sau 15h15 ngày giao dịch.' },
      { type: 'p', text: 'Mô hình ML của tôi không có tín hiệu? — Mô hình phải vượt baseline ngoài mẫu mới được phát tín hiệu; nếu chưa đạt, nó bị giữ ở trạng thái thử nghiệm (đúng theo thiết kế chống overfit).' },
    ],
  },
]
