# =====================================================================
# Tự động cập nhật dữ liệu EOD hằng ngày cho VIET-TRADER.
# Được Windows Task Scheduler gọi (đăng ký bằng register_daily_task.ps1).
# Chạy chuỗi run_eod.py: nạp giá TOÀN BỘ mã cho bảng giá + chỉ báo/tín hiệu
# + cảnh báo + rủi ro danh mục. Ghi log theo ngày vào engine\logs\.
# Có thể chạy tay để kiểm tra:  powershell -ExecutionPolicy Bypass -File run_eod_daily.ps1
# =====================================================================
$ErrorActionPreference = 'Continue'
Set-Location -Path $PSScriptRoot
$env:PYTHONUTF8 = '1'

$logDir = Join-Path $PSScriptRoot 'logs'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$log = Join-Path $logDir ("eod_{0}.log" -f (Get-Date -Format 'yyyyMMdd'))
$py  = Join-Path $PSScriptRoot '.venv\Scripts\python.exe'

"==== EOD bắt đầu $(Get-Date -Format 'u') ====" | Out-File -Append -Encoding utf8 $log
& $py run_eod.py *>> $log
"==== EOD kết thúc $(Get-Date -Format 'u') (exit=$LASTEXITCODE) ====" | Out-File -Append -Encoding utf8 $log
