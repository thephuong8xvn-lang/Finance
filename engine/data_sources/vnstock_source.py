"""Nguồn dữ liệu dựa trên thư viện `vnstock` (API mới `vnstock.api`).

Lưu ý đặc thù:
- Dùng API ổn định `vnstock.api` (Listing/Quote) — API cũ `Vnstock().stock()`
  đã bị ngừng hỗ trợ.
- Lịch sử OHLCV của VCI/TCBS đã ĐIỀU CHỈNH cổ tức/chia tách → dùng làm adj_close.
  Phase 1 lưu cùng giá cho open/high/low/close và adj_close (tách giá thô khi có
  corporate_actions ở Phase 2).
- Giá vnstock trả theo NGHÌN ĐỒNG → nhân 1000 để lưu theo ĐỒNG (quy ước §17).
"""
from __future__ import annotations

import config
from datetime import date

from .base import DataSource, PriceBar, SymbolInfo

# vnstock trả giá theo nghìn đồng; DB lưu theo đồng
_PRICE_SCALE = 1000.0


def _to_exchange(raw: str | None) -> str | None:
    if not raw:
        return None
    return config.EXCHANGE_MAP.get(str(raw).strip().upper())


class VnstockSource(DataSource):
    def __init__(self, source: str = "VCI") -> None:
        self.name = source.upper()
        self.source = source.upper()

    def _listing(self):
        from vnstock.api.listing import Listing

        return Listing(source=self.source, show_log=False)

    def _quote(self, symbol: str):
        from vnstock.api.quote import Quote

        return Quote(symbol=symbol, source=self.source, show_log=False)

    # ------------------------------------------------------------------
    # Danh sách mã
    # ------------------------------------------------------------------
    def list_symbols(self) -> list[SymbolInfo]:
        df = self._listing().symbols_by_exchange()
        if df is None or len(df) == 0:
            raise RuntimeError("Không lấy được danh sách mã từ vnstock.")

        cols = {c.lower(): c for c in df.columns}
        c_sym = cols.get("symbol")
        c_exch = cols.get("exchange")
        c_type = cols.get("type")
        c_name = cols.get("organ_name") or cols.get("organ_short_name")

        vn30 = set(self.group_symbols("VN30"))

        out: dict[str, SymbolInfo] = {}
        for _, r in df.iterrows():
            sym = str(r[c_sym]).strip().upper() if c_sym else ""
            if len(sym) != 3:  # cổ phiếu VN = mã 3 ký tự (loại ETF/CW/bond)
                continue
            if c_type is not None and str(r[c_type]).strip().upper() != "STOCK":
                continue
            exch = _to_exchange(r[c_exch]) if c_exch else None
            if exch is None:
                continue
            name = None
            if c_name and r[c_name] is not None and str(r[c_name]).strip():
                name = str(r[c_name]).strip()
            out[sym] = SymbolInfo(
                symbol=sym,
                exchange_code=exch,
                company_name=name,
                index_membership=["VN30"] if sym in vn30 else [],
                tv_symbol=f"{exch}:{sym}",
            )
        return list(out.values())

    def list_industries(self) -> list[dict]:
        df = self._listing().symbols_by_industries()
        if df is None or len(df) == 0:
            raise RuntimeError("Không lấy được phân ngành ICB từ vnstock.")
        out: list[dict] = []
        for _, r in df.iterrows():
            sym = str(r["symbol"]).strip().upper()
            code = str(r["icb_code"]).strip()
            name = str(r["icb_name"]).strip()
            if not sym or not code or not name:
                continue
            out.append(
                {
                    "symbol": sym,
                    "icb_level": int(r["icb_level"]),
                    "icb_code": code,
                    "icb_name": name,
                }
            )
        return out

    def group_symbols(self, group: str) -> list[str]:
        try:
            g = self._listing().symbols_by_group(group)
        except Exception:
            return []
        if g is None:
            return []
        try:
            return [str(x).strip().upper() for x in list(g) if str(x).strip()]
        except TypeError:
            return []

    # ------------------------------------------------------------------
    # Lịch sử giá
    # ------------------------------------------------------------------
    def get_history(self, symbol: str, start: date, end: date) -> list[PriceBar]:
        df = self._quote(symbol).history(
            start=start.isoformat(),
            end=end.isoformat(),
            interval="1D",
        )
        if df is None or len(df) == 0:
            return []
        cols = {c.lower(): c for c in df.columns}
        c_time = cols.get("time") or cols.get("date") or cols.get("tradingdate")
        c_open, c_high, c_low, c_close = (
            cols.get("open"), cols.get("high"), cols.get("low"), cols.get("close"),
        )
        c_vol = cols.get("volume")
        c_val = cols.get("value")

        bars: list[PriceBar] = []
        for _, r in df.iterrows():
            d = r[c_time]
            d = d.date() if hasattr(d, "date") else date.fromisoformat(str(d)[:10])

            def px(col):
                if not col or r[col] is None:
                    return None
                try:
                    return round(float(r[col]) * _PRICE_SCALE, 2)
                except (TypeError, ValueError):
                    return None

            close = px(c_close)
            vol = None
            if c_vol is not None and r[c_vol] is not None:
                try:
                    vol = int(r[c_vol])
                except (TypeError, ValueError):
                    vol = None
            bars.append(
                PriceBar(
                    symbol=symbol.upper(),
                    date=d,
                    open=px(c_open),
                    high=px(c_high),
                    low=px(c_low),
                    close=close,
                    adj_close=close,  # VCI/TCBS history đã điều chỉnh
                    volume=vol,
                    value=px(c_val),
                )
            )
        return bars
