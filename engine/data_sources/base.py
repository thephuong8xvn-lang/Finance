"""Interface nguồn dữ liệu + DTO. Mọi nguồn (VCI/TCBS/SSI...) đều theo đây."""
from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from datetime import date


@dataclass
class SymbolInfo:
    symbol: str
    exchange_code: str  # đã map về HOSE/HNX/UPCOM
    company_name: str | None = None
    listed_date: date | None = None
    is_active: bool = True
    index_membership: list[str] = field(default_factory=list)
    tv_symbol: str | None = None

    def to_row(self) -> dict:
        """Map sang cột bảng `symbols` (chỉ field nguồn cấp được)."""
        row: dict = {
            "symbol": self.symbol,
            "exchange_code": self.exchange_code,
            "is_active": self.is_active,
        }
        if self.company_name:
            row["company_name"] = self.company_name
        if self.listed_date:
            row["listed_date"] = self.listed_date.isoformat()
        if self.index_membership:
            row["index_membership"] = self.index_membership
        if self.tv_symbol:
            row["tv_symbol"] = self.tv_symbol
        return row


@dataclass
class PriceBar:
    symbol: str
    date: date
    open: float | None
    high: float | None
    low: float | None
    close: float | None
    adj_close: float | None  # giá điều chỉnh — dùng cho mọi tính toán
    volume: int | None
    value: float | None = None

    def to_row(self) -> dict:
        return {
            "symbol": self.symbol,
            "date": self.date.isoformat(),
            "open": self.open,
            "high": self.high,
            "low": self.low,
            "close": self.close,
            "adj_close": self.adj_close,
            "volume": self.volume,
            "value": self.value,
        }


class DataSource(ABC):
    """Hợp đồng tối thiểu cho Phase 1: danh sách mã + lịch sử OHLCV."""

    name: str

    def list_industries(self) -> list[dict]:
        """Phân ngành ICB long-format: {symbol, icb_level, icb_code, icb_name}.

        Nguồn nào không cấp được thì giữ NotImplementedError (P2.1).
        """
        raise NotImplementedError(f"{self.name} không hỗ trợ phân ngành")

    @abstractmethod
    def list_symbols(self) -> list[SymbolInfo]:
        """Toàn bộ mã cổ phiếu niêm yết (kèm sàn + cờ VN30 nếu có)."""

    @abstractmethod
    def group_symbols(self, group: str) -> list[str]:
        """Danh sách mã theo nhóm chỉ số, vd 'VN30'."""

    @abstractmethod
    def get_history(
        self, symbol: str, start: date, end: date
    ) -> list[PriceBar]:
        """Lịch sử OHLCV (đã điều chỉnh) trong [start, end]."""
