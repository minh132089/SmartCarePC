#!/bin/bash
# Cài backend có email nhắc bảo dưỡng (commit 1c39586). Chạy: sudo bash ~/smartcarepc-deploy/install-backend.sh
# Giữ bản cũ để quay lại: sudo cp /opt/smartcarepc/backend.jar.bak-<giờ> /opt/smartcarepc/backend.jar && sudo systemctl restart smartcarepc
set -euo pipefail
NEW=/home/yuuki/smartcarepc-deploy/backend-1c39586.jar
ENV=/etc/smartcarepc/backend.env
TS=$(date +%Y%m%d-%H%M)
[ "$(id -u)" = 0 ] || { echo "Chạy bằng sudo"; exit 1; }
[ -f "$NEW" ] || { echo "Không thấy $NEW"; exit 1; }
cp -p /opt/smartcarepc/backend.jar "/opt/smartcarepc/backend.jar.bak-$TS"
install -o root -g root -m 0644 "$NEW" /opt/smartcarepc/backend.jar
cp -p "$ENV" "$ENV.bak-$TS"
# Khoá ký bằng chứng email của Google: tạo ngẫu nhiên ngay trên máy này, không ai cần biết
grep -q '^EMAIL_PROOF_SECRET=' "$ENV" || echo "EMAIL_PROOF_SECRET=$(openssl rand -hex 24)" >> "$ENV"
# Gmail gửi email nhắc: để trống thì web ẩn lựa chọn email. Minh tự điền rồi restart
grep -q '^MAIL_USERNAME=' "$ENV" || printf '%s\n' '# Gmail gui email nhac: dien App Password roi chay sudo systemctl restart smartcarepc' 'MAIL_USERNAME=' 'MAIL_PASSWORD=' >> "$ENV"
systemctl restart smartcarepc
echo "Đang chờ backend khởi động..."
for i in $(seq 1 60); do
  curl -s -o /dev/null --max-time 3 http://127.0.0.1:8083/api/categories && break
  sleep 2
done
echo "categories: $(curl -s -o /dev/null -w '%{http_code}' --max-time 5 http://127.0.0.1:8083/api/categories)"
echo "email available: $(curl -s --max-time 5 http://127.0.0.1:8083/api/reminders/email/available)"
systemctl is-active smartcarepc
echo "Xong. Bản cũ: /opt/smartcarepc/backend.jar.bak-$TS"
