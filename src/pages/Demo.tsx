import React from 'react'
import { Star } from 'lucide-react'
import { formatVND, formatPct, formatVolume } from '@/lib/formatters'
import { PriceTag } from '@/components/PriceTag'
import { Badge } from '@/components/Badge'
import { KpiCard } from '@/components/KpiCard'
import { SignalCard } from '@/components/SignalCard'
import type { SignalData } from '@/components/SignalCard'
import { DataTable } from '@/components/DataTable'
import type { Column } from '@/components/DataTable'
import { Skeleton, EmptyState } from '@/components/FeedbackStates'

export const Demo: React.FC = () => {
  // Dữ liệu mẫu cho DataTable
  interface StockRow {
    id: string
    symbol: string
    name: string
    price: number
    change: number
    changePct: number
    volume: number
    ceil: number
    floor: number
    ref: number
  }

  const stockData: StockRow[] = [
    { id: '1', symbol: 'HPG', name: 'Tập đoàn Hòa Phát', price: 26.4, change: 0.9, changePct: 3.53, volume: 8500000, ceil: 27.2, floor: 23.8, ref: 25.5 },
    { id: '2', symbol: 'VNM', name: 'Sữa Việt Nam', price: 61.5, change: -1.2, changePct: -1.91, volume: 1200000, ceil: 64.2, floor: 55.8, ref: 62.7 },
    { id: '3', symbol: 'SSI', name: 'Chứng khoán SSI', price: 32.0, change: 0.0, changePct: 0.0, volume: 4500000, ceil: 34.2, floor: 29.8, ref: 32.0 },
    { id: '4', symbol: 'FPT', name: 'Tập đoàn FPT', price: 115.0, change: 7.5, changePct: 6.98, volume: 2100000, ceil: 115.0, floor: 100.0, ref: 107.5 }, // Trần
    { id: '5', symbol: 'MWG', name: 'Thế Giới Di Động', price: 42.5, change: -3.2, changePct: -7.0, volume: 3800000, ceil: 48.8, floor: 42.5, ref: 45.7 }, // Sàn
  ]

  const columns: Column<StockRow>[] = [
    {
      key: 'symbol',
      header: 'Mã CK',
      sortable: true,
      render: (row) => <span className="font-bold text-[#F7F9FB]">{row.symbol}</span>,
    },
    {
      key: 'name',
      header: 'Tên Công ty',
      sortable: true,
    },
    {
      key: 'price',
      header: 'Giá',
      align: 'right',
      sortable: true,
      render: (row) => (
        <PriceTag
          price={row.price}
          change={row.change}
          changePct={row.changePct}
          ceilPrice={row.ceil}
          floorPrice={row.floor}
          refPrice={row.ref}
        />
      ),
    },
    {
      key: 'volume',
      header: 'Khối lượng',
      align: 'right',
      sortable: true,
      render: (row) => formatVolume(row.volume),
      sortValue: (row) => row.volume,
    },
  ]

  // Tín hiệu mẫu cho SignalCard
  const mockSignals: SignalData[] = [
    {
      id: 'sig-1',
      strategy_id: 'strat-1',
      symbol: 'HPG',
      signal_type: 'buy',
      generated_at: new Date().toISOString(),
      trigger_date: new Date().toISOString().split('T')[0],
      price_at_signal: 26.4,
      suggested_stop_loss: 24.3,
      suggested_target: 31.0,
      confidence: 'high',
      rationale: 'MA50 cắt lên MA200 tạo điểm giao cắt vàng (Golden Cross), khối lượng giao dịch tăng 120% so với trung bình 20 phiên.',
      strategies: {
        name: 'Giao cắt vàng MA50/200',
        code: 'MA_CROSS_50_200',
      },
    },
    {
      id: 'sig-2',
      strategy_id: 'strat-2',
      symbol: 'VNM',
      signal_type: 'sell',
      generated_at: new Date().toISOString(),
      trigger_date: new Date().toISOString().split('T')[0],
      price_at_signal: 61.5,
      suggested_stop_loss: 63.5,
      suggested_target: 55.0,
      confidence: 'medium',
      rationale: 'RSI14 cắt xuống từ vùng quá mua (78) kèm theo phân kỳ âm trên chỉ báo MACD.',
      strategies: {
        name: 'Đảo chiều RSI quá mua',
        code: 'RSI_OVERSOLD_BOUNCE',
      },
    },
  ]

  return (
    <div className="space-y-10 py-6">
      {/* Header */}
      <div>
        <h1 className="text-[28px] font-bold text-[#F7F9FB] tracking-tight">Thư viện Component Nền tảng</h1>
        <p className="text-[14px] text-[#97A1B0] mt-1">Trang kiểm thử trực quan các component dùng chung của VIET-TRADER terminal.</p>
      </div>

      <hr className="border-[#232B36]" />

      {/* SECTION 1: Formatters */}
      <section className="space-y-4">
        <h2 className="text-[20px] font-bold text-[#E4E8EE]">1. Helpers định dạng số liệu VN</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 bg-[#151A21] border border-[#232B36] rounded-xl p-5 text-[14px]">
          <div>
            <p className="text-[#97A1B0] text-[11px] uppercase tracking-wider">formatVND (Thường)</p>
            <p className="font-semibold text-[#E4E8EE] mt-1">{formatVND(1250000)}</p>
          </div>
          <div>
            <p className="text-[#97A1B0] text-[11px] uppercase tracking-wider">formatVND (Rút gọn)</p>
            <p className="font-semibold text-[#E4E8EE] mt-1">{formatVND(1250000000, true)} / {formatVND(12500000, true)}</p>
          </div>
          <div>
            <p className="text-[#97A1B0] text-[11px] uppercase tracking-wider">formatPct (Phần trăm)</p>
            <p className="font-semibold text-[#E4E8EE] mt-1">{formatPct(2.35)} / {formatPct(-1.8)}</p>
          </div>
          <div>
            <p className="text-[#97A1B0] text-[11px] uppercase tracking-wider">formatVolume (Khối lượng)</p>
            <p className="font-semibold text-[#E4E8EE] mt-1">{formatVolume(1250000)} / {formatVolume(8500)}</p>
          </div>
        </div>
      </section>

      {/* SECTION 2: PriceTags */}
      <section className="space-y-4">
        <h2 className="text-[20px] font-bold text-[#E4E8EE]">2. PriceTag (Quy ước màu giá sàn VN)</h2>
        <div className="flex flex-wrap gap-6 bg-[#151A21] border border-[#232B36] rounded-xl p-5 items-center">
          <div className="flex flex-col gap-1">
            <span className="text-[11px] text-[#97A1B0]">Tăng</span>
            <PriceTag price={26.4} change={0.9} changePct={3.53} />
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-[11px] text-[#97A1B0]">Giảm</span>
            <PriceTag price={61.5} change={-1.2} changePct={-1.91} />
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-[11px] text-[#97A1B0]">Tham chiếu</span>
            <PriceTag price={32.0} change={0} changePct={0} refPrice={32.0} />
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-[11px] text-[#97A1B0]">Trần (Ceiling)</span>
            <PriceTag price={115.0} change={7.5} changePct={6.98} ceilPrice={115.0} />
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-[11px] text-[#97A1B0]">Sàn (Floor)</span>
            <PriceTag price={42.5} change={-3.2} changePct={-7.0} floorPrice={42.5} />
          </div>
        </div>
      </section>

      {/* SECTION 3: Badges */}
      <section className="space-y-4">
        <h2 className="text-[20px] font-bold text-[#E4E8EE]">3. Badges (Tín hiệu & Trạng thái)</h2>
        <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap gap-3 items-center">
            <span className="text-[11px] text-[#97A1B0] w-28 block">Loại tín hiệu:</span>
            <Badge variant="buy">MUA</Badge>
            <Badge variant="sell">BÁN</Badge>
          </div>
          <div className="flex flex-wrap gap-6 items-center">
            <span className="text-[11px] text-[#97A1B0] w-28 block">Độ tin cậy:</span>
            <Badge variant="high">Tin cậy cao</Badge>
            <Badge variant="medium">Tin cậy trung bình</Badge>
            <Badge variant="low">Tin cậy thấp</Badge>
          </div>
          <div className="flex flex-wrap gap-3 items-center">
            <span className="text-[11px] text-[#97A1B0] w-28 block">Chiến lược:</span>
            <Badge variant="draft">Bản nháp</Badge>
            <Badge variant="validated">Đã kiểm chứng</Badge>
            <Badge variant="live">Đang chạy</Badge>
            <Badge variant="retired">Đã tạm dừng</Badge>
          </div>
        </div>
      </section>

      {/* SECTION 4: KpiCards */}
      <section className="space-y-4">
        <h2 className="text-[20px] font-bold text-[#E4E8EE]">4. KPI Cards</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <KpiCard label="Lợi nhuận ròng" value="+5.250.000 ₫" delta={3.5} deltaLabel="tháng này" />
          <KpiCard label="Lỗ sâu nhất" value="-12.500.000 ₫" delta={-1.5} deltaLabel="tỷ lệ giảm" />
          <KpiCard label="Số vị thế đang mở" value="3 lệnh" subtext="2 lệnh mua, 1 lệnh bán" />
          <KpiCard label="Đang tải dữ liệu" value="" loading={true} />
        </div>
      </section>

      {/* SECTION 5: SignalCards */}
      <section className="space-y-4">
        <h2 className="text-[20px] font-bold text-[#E4E8EE]">5. Signal Cards</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {mockSignals.map((sig) => (
            <SignalCard key={sig.id} signal={sig} />
          ))}
        </div>
      </section>

      {/* SECTION 6: DataTable */}
      <section className="space-y-4">
        <h2 className="text-[20px] font-bold text-[#E4E8EE]">6. DataTable (Sticky header, sorting, client search, pagination)</h2>
        <DataTable
          columns={columns}
          data={stockData}
          pageSize={3}
          searchPlaceholder="Lọc theo mã cổ phiếu..."
          searchKey="symbol"
          onRowClick={(row) => alert(`Click row: ${row.symbol}`)}
        />
      </section>

      {/* SECTION 7: Feedback States */}
      <section className="space-y-4">
        <h2 className="text-[20px] font-bold text-[#E4E8EE]">7. Trạng thái phản hồi (Empty / Loading)</h2>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          <div className="bg-[#151A21] border border-[#232B36] rounded-xl p-6 space-y-4">
            <h3 className="text-[14px] font-bold text-[#E4E8EE]">Mẫu Skeleton tải bảng</h3>
            <div className="space-y-3">
              <Skeleton className="h-6 w-1/4" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          </div>
          <EmptyState
            icon={Star}
            title="Watchlist trống"
            description="Bạn chưa thêm mã cổ phiếu nào vào danh sách theo dõi. Hãy bấm nút hình ngôi sao ở bảng giá để theo dõi nhanh."
          />
        </div>
      </section>
    </div>
  )
}
