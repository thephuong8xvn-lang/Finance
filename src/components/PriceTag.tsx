import React from 'react'
import { formatPrice, formatPct } from '@/lib/formatters'

interface PriceTagProps {
  price: number
  change?: number
  changePct?: number
  ceilPrice?: number
  floorPrice?: number
  refPrice?: number
  showIcon?: boolean
}

export const PriceTag: React.FC<PriceTagProps> = ({
  price,
  change = 0,
  changePct = 0,
  ceilPrice,
  floorPrice,
  refPrice,
  showIcon = true,
}) => {
  // Xác định màu sắc và biểu tượng dựa trên quy tắc sàn VN
  let colorClass = 'text-price-ref' // mặc định là màu vàng tham chiếu
  let arrow = ''
  let label = ''

  if (ceilPrice && price >= ceilPrice) {
    colorClass = 'text-price-ceil' // màu tím trần
    arrow = '▲'
    label = 'CE'
  } else if (floorPrice && price <= floorPrice) {
    colorClass = 'text-price-floor' // màu xanh cyan sàn
    arrow = '▼'
    label = 'FL'
  } else if (change > 0 || changePct > 0) {
    colorClass = 'text-price-up' // màu xanh lá tăng
    arrow = '▲'
  } else if (change < 0 || changePct < 0) {
    colorClass = 'text-price-down' // màu đỏ giảm
    arrow = '▼'
  } else if (refPrice && price === refPrice) {
    colorClass = 'text-price-ref' // màu vàng đứng giá
  }

  const displayPrice = formatPrice(price)
  const displayPct = formatPct(changePct)

  return (
    <div className={`inline-flex items-center gap-1.5 font-mono font-semibold tabular-nums ${colorClass}`}>
      <span>{displayPrice}</span>
      {changePct !== 0 && (
        <span className="text-[12px] flex items-center gap-0.5">
          {showIcon && arrow && <span className="text-[10px]">{arrow}</span>}
          <span>{displayPct}</span>
          {label && <span className="text-[10px] px-1 bg-current/10 rounded ml-0.5">{label}</span>}
        </span>
      )}
    </div>
  )
}
