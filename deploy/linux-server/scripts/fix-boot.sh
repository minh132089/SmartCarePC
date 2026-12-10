#!/bin/bash
# Sửa lỗi mở máy xong tunnel không chạy: lịch tắt 03:00 có Persistent=true nên chạy bù lúc khởi động
# và huỷ lệnh bật backend + tunnel. Lịch tắt không cần chạy bù, lịch bật 07:00 thì giữ.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Chạy bằng: sudo bash $0"; exit 1; }
T=/etc/systemd/system/smartcarepc-night-stop.timer
B=/var/backups/smartcarepc/timers-$(date +%Y%m%d-%H%M%S)
mkdir -p "$B" && cp /etc/systemd/system/smartcarepc-*.timer /etc/systemd/system/smartcarepc-*-st*.service "$B"/
sed -i "s/^Persistent=true/Persistent=false/" "$T"
systemctl daemon-reload
systemctl restart smartcarepc-night-stop.timer
# Đảm bảo đang chạy ngay bây giờ (không làm gì nếu đã chạy)
systemctl start smartcarepc smartcarepc-tunnel
echo "Night-stop Persistent: $(systemctl show smartcarepc-night-stop.timer -p Persistent --value)"
echo "Backend: $(systemctl is-active smartcarepc)  Tunnel: $(systemctl is-active smartcarepc-tunnel)"
echo "Bản cũ lưu ở $B"
