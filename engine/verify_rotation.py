"""Kiểm tra rotation secret — KHÔNG in giá trị secret, chỉ in pass/fail + độ dài."""
import pathlib

import requests

import config


def mask(v: str | None) -> str:
    return f"<đã nạp, len={len(v)}>" if v else "<THIẾU>"


ok = True

# 1) Access token (Management API)
print("SUPABASE_ACCESS_TOKEN:", mask(config.SUPABASE_ACCESS_TOKEN))
try:
    import apply_migration
    r = apply_migration.run_sql("select 1 as ping")
    print("  -> Management API select 1:", r, "✓ OK")
except Exception as e:  # noqa: BLE001
    ok = False
    print("  -> ✗ FAIL:", str(e)[:200])

# 2) service_role key (PostgREST, bypass RLS)
print("SUPABASE_SERVICE_ROLE_KEY:", mask(config.SUPABASE_SERVICE_ROLE_KEY))
try:
    import db
    n = db.count("symbols")
    print(f"  -> đọc symbols bằng service_role: {n} row", "✓ OK" if n > 0 else "✗ rỗng")
    ok = ok and n > 0
except Exception as e:  # noqa: BLE001
    ok = False
    print("  -> ✗ FAIL:", str(e)[:200])

# 3) anon key (từ ../.env.local) + đăng nhập user test
def read_env_local(key: str) -> str | None:
    p = pathlib.Path(__file__).resolve().parent.parent / ".env.local"
    for line in p.read_text(encoding="utf-8").splitlines():
        if line.strip().startswith(key + "="):
            return line.split("=", 1)[1].strip()
    return None


anon = read_env_local("VITE_SUPABASE_ANON_KEY")
print("VITE_SUPABASE_ANON_KEY:", mask(anon))
try:
    r = requests.post(
        config.SUPABASE_URL + "/auth/v1/token?grant_type=password",
        headers={"apikey": anon, "Content-Type": "application/json"},
        json={"email": "test-phase1@gmail.com", "password": "Test123456!"},
        timeout=30,
    )
    print("  -> đăng nhập user test:", r.status_code,
          "✓ OK" if r.status_code == 200 else "✗ " + r.text[:150])
    ok = ok and r.status_code == 200
except Exception as e:  # noqa: BLE001
    ok = False
    print("  -> ✗ FAIL:", str(e)[:200])

print("\nROTATION VERIFY:", "PASS ✓" if ok else "FAIL ✗")
