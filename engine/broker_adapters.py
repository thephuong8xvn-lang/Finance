"""Adapter "đặt lệnh" (P3.7) — CHỈ MÔ PHỎNG (dry-run).

QUAN TRỌNG: Dự án là CÔNG CỤ HỖ TRỢ QUYẾT ĐỊNH — KHÔNG bao giờ đặt lệnh thật qua
broker. Không có đường nối broker API thật. Mọi "lệnh" chỉ là giả lập để mô phỏng
xem chiến lược sẽ hành động ra sao, phục vụ tối ưu & xếp hạng chiến lược.

Mỗi adapter: submit_order(order) -> dict { broker_ref, raw }.
`order` là dict: { symbol, side, order_type, quantity, limit_price, idempotency_key }.
"""
from __future__ import annotations

import uuid
from typing import Protocol


class BrokerAdapter(Protocol):
    name: str
    def submit_order(self, order: dict) -> dict: ...


class DryRunAdapter:
    """Giả lập gửi lệnh — KHÔNG gọi API broker nào (duy nhất được dùng)."""

    name = "dry_run"

    def submit_order(self, order: dict) -> dict:
        # Sinh mã tham chiếu giả lập ổn định theo idempotency_key.
        ref = "DRYRUN-" + (order.get("idempotency_key") or uuid.uuid4().hex)[:24]
        return {"broker_ref": ref, "raw": {"simulated": True, **order}}


def get_adapter(_mode: str | None = None) -> BrokerAdapter:
    """Luôn trả DryRunAdapter — dự án simulation-only, không nối broker thật."""
    return DryRunAdapter()
