# =====================================================================
# Đăng ký tác vụ Windows chạy run_eod_daily.ps1 tự động hằng ngày (T2–T6).
# Chạy 1 lần:
#     powershell -ExecutionPolicy Bypass -File register_daily_task.ps1
# Đổi giờ chạy (vd 18:30):
#     powershell -ExecutionPolicy Bypass -File register_daily_task.ps1 -Time 18:30
# Gỡ tác vụ:
#     Unregister-ScheduledTask -TaskName VietTrader_EOD -Confirm:$false
#
# Lưu ý: tác vụ chạy dưới quyền user hiện tại ("chỉ khi đã đăng nhập").
# StartWhenAvailable = nếu lỡ giờ (máy tắt) sẽ chạy bù khi máy bật & đã đăng nhập.
# Nạp giá toàn bộ ~1.532 mã mất ~80 phút do nguồn miễn phí giới hạn 20 req/phút.
# =====================================================================
param(
  [string]$Time = '16:00',
  [string]$TaskName = 'VietTrader_EOD'
)

$script = Join-Path $PSScriptRoot 'run_eod_daily.ps1'
if (-not (Test-Path $script)) { throw "Không thấy $script" }

$action = New-ScheduledTaskAction -Execute 'powershell.exe' `
  -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$script`""

$trigger = New-ScheduledTaskTrigger -Weekly `
  -DaysOfWeek Monday,Tuesday,Wednesday,Thursday,Friday -At $Time

$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable `
  -DontStopIfGoingOnBatteries -AllowStartIfOnBatteries `
  -ExecutionTimeLimit (New-TimeSpan -Hours 3) -MultipleInstances IgnoreNew

Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger `
  -Settings $settings -Force `
  -Description 'VIET-TRADER: cap nhat du lieu EOD hang ngay (gia toan bo ma + chi bao/tin hieu + canh bao + rui ro danh muc).' | Out-Null

Write-Host "Da dang ky tac vu '$TaskName' chay T2-T6 luc $Time (chay bu neu lo gio)."
