"""Lớp trừu tượng nguồn dữ liệu — đổi nguồn (VCI/TCBS) không sửa code ingest."""
from __future__ import annotations

import config
from .base import DataSource, PriceBar, SymbolInfo
from .vnstock_source import VnstockSource


def get_data_source(name: str | None = None) -> DataSource:
    """Factory: trả về nguồn theo tên (mặc định lấy từ config.DATA_SOURCE)."""
    name = (name or config.DATA_SOURCE or "VCI").upper()
    if name in ("VCI", "TCBS"):
        return VnstockSource(source=name)
    raise ValueError(f"Nguồn dữ liệu không hỗ trợ: {name}")


__all__ = ["DataSource", "PriceBar", "SymbolInfo", "get_data_source"]
