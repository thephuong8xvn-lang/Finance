"""Verify Step P2.5 paper trading tren DB live (xoa sau khi xong)."""
import requests

import config
import db

ANON = None  # set duoi


def login(email, pw):
    r = requests.post(
        config.SUPABASE_URL + "/auth/v1/token?grant_type=password",
        headers={"apikey": ANON, "Content-Type": "application/json"},
        json={"email": email, "password": pw}, timeout=30)
    r.raise_for_status()
    return r.json()["access_token"]


def rpc(tok, fn, args):
    r = requests.post(
        config.SUPABASE_URL + f"/rest/v1/rpc/{fn}",
        headers={"apikey": ANON, "Authorization": f"Bearer {tok}", "Content-Type": "application/json"},
        json=args, timeout=30)
    return r.status_code, r.json() if r.text else None


def rest(tok, method, path, **kw):
    h = {"apikey": ANON, "Authorization": f"Bearer {tok}", "Content-Type": "application/json",
         "Prefer": "return=representation"}
    r = requests.request(method, config.SUPABASE_URL + "/rest/v1/" + path, headers=h, timeout=30, **kw)
    return r.status_code, (r.json() if r.text else None)


def main(anon_key: str):
    global ANON
    ANON = anon_key
    ta = login("test-phase1@gmail.com", "Test123456!")
    tb = login("test-phase1b@gmail.com", "Test123456!")

    # don dep portfolio test cu
    code, pfs = rest(ta, "GET", "paper_portfolios?select=id&name=eq.VERIFY-P25")
    for pf in pfs or []:
        rest(ta, "DELETE", f"paper_portfolios?id=eq.{pf['id']}")

    # 1) tao danh muc 100tr
    code, pf = rest(ta, "POST", "paper_portfolios", json={
        "user_id": None, "name": "VERIFY-P25", "initial_capital": 100_000_000, "cash_balance": 100_000_000})
    # user_id NOT NULL -> RLS with check user_id=auth.uid; lay tu profile
    if code >= 300:
        # lay user id tu token
        me = requests.get(config.SUPABASE_URL + "/auth/v1/user",
                          headers={"apikey": ANON, "Authorization": f"Bearer {ta}"}, timeout=30).json()
        code, pf = rest(ta, "POST", "paper_portfolios", json={
            "user_id": me["id"], "name": "VERIFY-P25",
            "initial_capital": 100_000_000, "cash_balance": 100_000_000})
    assert code < 300, pf
    pfid = pf[0]["id"]
    print("1) tao danh muc OK", pfid[:8])

    # 2) mua lo le -> phai bi tu choi
    _, r = rpc(ta, "paper_buy", {"p_portfolio_id": pfid, "p_symbol": "HPG", "p_qty": 150, "p_price": 23300})
    print("2) mua lo le 150:", r)
    assert not r["ok"]

    # 3) mua qua tran vi the (>10% von = 10tr) -> tu choi
    _, r = rpc(ta, "paper_buy", {"p_portfolio_id": pfid, "p_symbol": "HPG", "p_qty": 1000, "p_price": 23300})
    print("3) mua 1000 HPG (23.3tr > 10% von):", r)
    assert not r["ok"]

    # 4) mua hop le 400 HPG @23300 = 9.32tr < 10tr
    _, r = rpc(ta, "paper_buy", {"p_portfolio_id": pfid, "p_symbol": "HPG", "p_qty": 400, "p_price": 23300})
    print("4) mua 400 HPG:", r)
    assert r["ok"]
    fee_expected = round(23300 * 400 * 0.15 / 100)
    assert abs(r["fee"] - fee_expected) <= 1, (r["fee"], fee_expected)

    # 5) ban ngay -> chan T+2
    _, r = rpc(ta, "paper_sell", {"p_portfolio_id": pfid, "p_symbol": "HPG", "p_qty": 400, "p_price": 24000})
    print("5) ban ngay (T+2):", r)
    assert not r["ok"]

    # 6) user B khong thay danh muc cua A
    _, rows = rest(tb, "GET", f"paper_portfolios?id=eq.{pfid}")
    print("6) user B thay:", len(rows), "row (mong doi 0)")
    assert len(rows) == 0

    # 7) mo khoa T+2 bang service_role roi ban -> kiem tra toan
    db.patch("paper_positions", f"portfolio_id=eq.{pfid}&symbol=eq.HPG", {"t_plus_lock_until": "2020-01-01"})
    _, r = rpc(ta, "paper_sell", {"p_portfolio_id": pfid, "p_symbol": "HPG", "p_qty": 400, "p_price": 24000})
    print("7) ban sau mo khoa:", r)
    assert r["ok"]
    # doi chieu: avg_cost = (23300*400 + fee)/400; proceeds = 24000*400 - fee_ban - thue
    buy_cost = 23300 * 400 + fee_expected
    fee_sell = round(24000 * 400 * 0.15 / 100)
    tax = round(24000 * 400 * 0.1 / 100)
    pnl_expected = (24000 * 400 - fee_sell - tax) - buy_cost
    print(f"   P&L engine={r['net_pnl']} vs tay={pnl_expected}")
    assert abs(float(r["net_pnl"]) - pnl_expected) <= 2

    # 8) cash cuoi = 100tr - buy_cost + proceeds
    _, pf2 = rest(ta, "GET", f"paper_portfolios?id=eq.{pfid}&select=cash_balance")
    cash = float(pf2[0]["cash_balance"])
    cash_expected = 100_000_000 - buy_cost + (24000 * 400 - fee_sell - tax)
    print(f"8) cash={cash:,.0f} vs tay={cash_expected:,.0f}")
    assert abs(cash - cash_expected) <= 2

    # 9) recalc equity (service role)
    n = db.rpc("recalc_paper_portfolios")
    print("9) recalc_paper_portfolios:", n, "danh muc")

    print("\nP2.5 VERIFY: PASS")


if __name__ == "__main__":
    import sys

    main(sys.argv[1])
