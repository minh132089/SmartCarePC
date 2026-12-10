#!/bin/bash
# Nâng cấp backend SmartCarePC trên laptop: tìm kiếm nhanh hơn (bỏ lượt An Phát không còn tính là lỗi, từ khoá có mã model
# lấy từ kho giá, việc làm mới kho nhường người dùng, tìm CPU thay thế song song). Chỉ đổi file jar, KHÔNG đụng database
# hay SearXNG. Chạy: sudo bash ~/smartcarepc-upgrade/upgrade.sh
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Cần chạy bằng sudo: sudo bash $0"; exit 1; }
HERE="$(cd "$(dirname "$0")" && pwd)"
STAMP="$(date +%Y%m%d-%H%M%S)"
say() { printf '\n== %s\n' "$1"; }

say "1/2 Cài backend mới (bản cũ lưu ở /var/backups/smartcarepc/$STAMP)"
install -d -m 700 "/var/backups/smartcarepc/$STAMP"
cp -a /opt/smartcarepc/backend.jar "/var/backups/smartcarepc/$STAMP/"
install -m 644 -o root -g root "$HERE/backend.jar" /opt/smartcarepc/backend.jar

say "2/2 Khởi động lại backend (tunnel khởi động lại theo, web tự đổi link và lên giao diện mới sau khoảng 1-2 phút)"
systemctl restart smartcarepc
for i in $(seq 1 60); do
  curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8083/api/categories 2>/dev/null | grep -q 200 && break
  sleep 2
done
echo "Backend: $(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8083/api/categories)"
echo
echo "Xong. Nhắn Claude là đã chạy xong."
