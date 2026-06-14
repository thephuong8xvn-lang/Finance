/**
 * Định dạng số theo chuẩn Việt Nam (dấu chấm phân cách hàng nghìn, dấu phẩy phân cách thập phân)
 */
export const formatNumber = (num: number, decimals: number = 0): string => {
  if (num === null || num === undefined || isNaN(num)) return '0'
  
  const options: Intl.NumberFormatOptions = {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }
  
  // Sử dụng locale vi-VN để tự động dùng dấu chấm phân cách hàng nghìn và dấu phẩy cho phần thập phân
  return new Intl.NumberFormat('vi-VN', options).format(num)
}

/**
 * Định dạng tiền tệ VND (ví dụ: 1.250.000 ₫ hoặc rút gọn dạng 1,25 tỷ)
 */
export const formatVND = (value: number, compact: boolean = false): string => {
  if (value === null || value === undefined || isNaN(value)) return '0 ₫'
  
  if (compact) {
    const absVal = Math.abs(value)
    const sign = value < 0 ? '-' : ''
    
    if (absVal >= 1e9) {
      const bill = absVal / 1e9
      return `${sign}${formatNumber(bill, 2)} tỷ`
    }
    if (absVal >= 1e6) {
      const mill = absVal / 1e6
      return `${sign}${formatNumber(mill, 1)} tr`
    }
  }
  
  return `${formatNumber(value, 0)} ₫`
}

/**
 * Định dạng giá cổ phiếu theo quy ước bảng giá VN (đơn vị nghìn đồng)
 * Ví dụ: giá 25.5 tương đương 25.500đ, hiển thị là 25.50
 */
export const formatPrice = (price: number): string => {
  if (price === null || price === undefined || isNaN(price)) return '0,00'
  return formatNumber(price, 2)
}

/**
 * Định dạng phần trăm tăng giảm, luôn có dấu + hoặc - đi kèm
 * Ví dụ: +2,35% hoặc -1,80%
 */
export const formatPct = (pct: number): string => {
  if (pct === null || pct === undefined || isNaN(pct)) return '0,00%'
  const sign = pct > 0 ? '+' : ''
  return `${sign}${formatNumber(pct, 2)}%`
}

/**
 * Định dạng khối lượng giao dịch rút gọn
 * Ví dụ: 1.250.000 -> 1,25tr; 8.500 -> 8,5k hoặc 8.500
 */
export const formatVolume = (vol: number): string => {
  if (vol === null || vol === undefined || isNaN(vol)) return '0'
  
  const absVol = Math.abs(vol)
  const sign = vol < 0 ? '-' : ''
  
  if (absVol >= 1e6) {
    return `${sign}${formatNumber(absVol / 1e6, 2)}tr`
  }
  if (absVol >= 1e3) {
    return `${sign}${formatNumber(absVol / 1e3, 1)}k`
  }
  return `${sign}${formatNumber(vol, 0)}`
}
