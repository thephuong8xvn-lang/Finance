"""Step P2.1 — Nạp phân ngành ICB -> bảng `sectors` + gán `symbols.sector_id`.

Cây ngành: ICB level 1 (11 ngành cha) -> level 2 (19 ngành, gán cho mã).
sectors.code = icb_code (unique), name_vi = icb_name, parent_id = ngành cha L1.

Dùng:
    python ingest_sectors.py
"""
from __future__ import annotations

import config
import db
from data_sources import get_data_source


def main() -> None:
    config.require_credentials()
    src = get_data_source()
    print(f"[sectors] nguồn = {src.name}")

    rows = src.list_industries()
    print(f"[sectors] lấy được {len(rows)} dòng phân ngành (long-format)")

    lv1 = {r["icb_code"]: r["icb_name"] for r in rows if r["icb_level"] == 1}
    lv2 = {r["icb_code"]: r["icb_name"] for r in rows if r["icb_level"] == 2}
    # ngành cha L1 của từng ngành L2 (theo mã: cùng symbol có cả dòng L1 và L2)
    sym_lv1: dict[str, str] = {}
    sym_lv2: dict[str, str] = {}
    for r in rows:
        if r["icb_level"] == 1:
            sym_lv1[r["symbol"]] = r["icb_code"]
        elif r["icb_level"] == 2:
            sym_lv2[r["symbol"]] = r["icb_code"]
    lv2_parent: dict[str, str] = {}
    for sym, code2 in sym_lv2.items():
        code1 = sym_lv1.get(sym)
        if code1:
            lv2_parent[code2] = code1

    # 1) upsert ngành cha L1
    db.upsert(
        "sectors",
        [{"code": c, "name_vi": n} for c, n in sorted(lv1.items())],
        on_conflict="code",
    )
    id_by_code = {s["code"]: s["id"] for s in db.fetch_all("sectors", "select=id,code")}

    # 2) upsert ngành L2 kèm parent_id
    db.upsert(
        "sectors",
        [
            {"code": c, "name_vi": n, "parent_id": id_by_code.get(lv2_parent.get(c))}
            for c, n in sorted(lv2.items())
        ],
        on_conflict="code",
    )
    id_by_code = {s["code"]: s["id"] for s in db.fetch_all("sectors", "select=id,code")}
    print(f"[sectors] cây ngành: {len(lv1)} L1 + {len(lv2)} L2 -> {db.count('sectors')} row")

    # 3) gán sector_id (ngành L2) cho mã đã có trong DB.
    # Không dùng upsert: INSERT..ON CONFLICT vẫn check NOT NULL (exchange_code)
    # trên tuple đề xuất -> PATCH theo từng nhóm ngành.
    in_db = {s["symbol"] for s in db.fetch_all("symbols", "select=symbol")}
    by_sector: dict[str, list[str]] = {}
    for sym, code2 in sym_lv2.items():
        if sym in in_db and code2 in id_by_code:
            by_sector.setdefault(id_by_code[code2], []).append(sym)
    n = 0
    for sector_id, syms in sorted(by_sector.items()):
        for i in range(0, len(syms), 200):
            chunk = syms[i : i + 200]
            db.patch("symbols", f"symbol=in.({','.join(chunk)})", {"sector_id": sector_id})
            n += len(chunk)
    print(f"[sectors] gán sector_id cho {n}/{len(in_db)} mã")

    # verify nhanh
    total = db.count("symbols")
    no_sector = db.fetch("symbols", "select=symbol&sector_id=is.null&is_active=eq.true&limit=1000")
    print(f"[sectors] mã active chưa có ngành: {len(no_sector)}/{total}")


if __name__ == "__main__":
    main()
