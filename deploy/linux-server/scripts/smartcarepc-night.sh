#!/bin/bash
# Lịch đêm cho laptop chạy SmartCarePC: 3:00 tắt, 7:00 chạy lại.
#   sudo bash ~/smartcarepc-night.sh test      tắt máy ngay và hẹn tự bật sau 3 phút (thử xem máy có tự bật không)
#   sudo bash ~/smartcarepc-night.sh off       3:00 tắt hẳn máy, hẹn đồng hồ phần cứng bật lại lúc 7:00
#   sudo bash ~/smartcarepc-night.sh services  máy vẫn bật; 3:00 chỉ dừng backend + tunnel, 7:00 bật lại (khi máy không tự bật được)
#   sudo bash ~/smartcarepc-night.sh remove    bỏ lịch đêm
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Cần chạy bằng sudo: sudo bash $0 ${1:-}"; exit 1; }
MODE="${1:-}"
U=/etc/systemd/system

remove() {
  systemctl disable --now smartcarepc-night-off.timer smartcarepc-night-stop.timer smartcarepc-morning-start.timer 2>/dev/null || true
  rm -f $U/smartcarepc-night-off.{service,timer} $U/smartcarepc-night-stop.{service,timer} $U/smartcarepc-morning-start.{service,timer}
  /usr/sbin/rtcwake -m disable >/dev/null 2>&1 || true
  systemctl daemon-reload
}

case "$MODE" in
  test)
    echo "Máy sẽ tắt ngay và tự bật lại sau khoảng 3 phút."
    echo "Nếu 5 phút sau máy vẫn tắt: bấm nút nguồn, rồi dùng chế độ 'services'."
    sleep 3
    # Đặt giờ bật trước (-m no chỉ hẹn, không tắt), rồi tắt máy bỏ qua lệnh chặn của phiên GNOME đang đăng nhập
    /usr/sbin/rtcwake -m no -s 180
    systemctl poweroff -i
    ;;
  off)
    remove
    cat >$U/smartcarepc-night-off.service <<'UNIT'
[Unit]
Description=SmartCarePC night: power off now, RTC wake at 07:00

[Service]
Type=oneshot
ExecStart=/bin/sh -c '/usr/sbin/rtcwake -m no -t "$$(date -d "07:00" +%%s)" && /bin/systemctl poweroff -i'
UNIT
    cat >$U/smartcarepc-night-off.timer <<'UNIT'
[Unit]
Description=Power off at 03:00 (wakes at 07:00)

[Timer]
OnCalendar=*-*-* 03:00:00
Persistent=false

[Install]
WantedBy=timers.target
UNIT
    systemctl daemon-reload
    systemctl enable --now smartcarepc-night-off.timer
    echo "Đã đặt: 3:00 tắt máy, 7:00 tự bật."
    ;;
  services)
    remove
    for pair in "night-stop:03:00:stop:Stop" "morning-start:07:00:start:Start"; do
      IFS=: read -r name hh mm action label <<<"$pair"
      cat >$U/smartcarepc-$name.service <<UNIT
[Unit]
Description=SmartCarePC $label backend and tunnel

[Service]
Type=oneshot
ExecStart=/bin/systemctl $action smartcarepc smartcarepc-tunnel
UNIT
      cat >$U/smartcarepc-$name.timer <<UNIT
[Unit]
Description=$label SmartCarePC at $hh:$mm

[Timer]
OnCalendar=*-*-* $hh:$mm:00
Persistent=true

[Install]
WantedBy=timers.target
UNIT
    done
    systemctl daemon-reload
    systemctl enable --now smartcarepc-night-stop.timer smartcarepc-morning-start.timer
    echo "Đã đặt: máy vẫn bật, 3:00 dừng server, 7:00 chạy lại."
    ;;
  remove)
    remove
    echo "Đã bỏ lịch đêm."
    ;;
  *)
    sed -n '2,7p' "$0"; exit 1 ;;
esac
systemctl list-timers --no-pager 'smartcarepc-*' 2>/dev/null | head -5 || true
