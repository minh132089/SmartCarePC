#!/bin/bash
# Điền Gmail gửi email nhắc bảo dưỡng vào /etc/smartcarepc/backend.env rồi khởi động lại backend.
# Chạy: sudo bash ~/smartcarepc-deploy/set-mail.sh
# App Password gõ ẩn, không in ra màn hình, không lưu ở đâu khác ngoài file env (chỉ root đọc được).
set -euo pipefail
ENV=/etc/smartcarepc/backend.env
[ "$(id -u)" = 0 ] || { echo "Chạy bằng sudo"; exit 1; }
[ -f "$ENV" ] || { echo "Không thấy $ENV"; exit 1; }

read -r -p "Gmail dùng để gửi (vd nhom@gmail.com): " MAIL_USER
[[ "$MAIL_USER" =~ ^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$ ]] || { echo "Địa chỉ email không hợp lệ"; exit 1; }
PASS_FILE=/home/yuuki/smartcarepc-deploy/.mailpass
if [ -s "$PASS_FILE" ]; then
  # Mã gửi từ clipboard của Mac (pbpaste | ssh ...): đọc rồi xoá ngay
  MAIL_PASS="$(cat "$PASS_FILE")"; shred -u "$PASS_FILE" 2>/dev/null || rm -f "$PASS_FILE"
  echo "Đã đọc App Password từ clipboard gửi sang (file tạm đã xoá)"
else
  read -r -s -p "App Password 16 ký tự (gõ hoặc dán, không hiện ra): " MAIL_PASS; echo
fi
# Chép từ trang Google hay kèm dấu cách đặc biệt (non-breaking space): chỉ giữ chữ cái a-z
MAIL_PASS="$(printf '%s' "$MAIL_PASS" | LC_ALL=C tr -cd 'A-Za-z')"
[ ${#MAIL_PASS} -eq 16 ] || { echo "Đọc được ${#MAIL_PASS} chữ cái, cần đúng 16. Có thể chưa dán được: chép lại mã rồi chạy lại. Chưa đổi gì."; exit 1; }

TS=$(date +%Y%m%d-%H%M%S)
cp -p "$ENV" "$ENV.bak-$TS"
TMP="$(mktemp)"
MAIL_USER="$MAIL_USER" MAIL_PASS="$MAIL_PASS" awk '
  /^MAIL_USERNAME=/ { print "MAIL_USERNAME=" ENVIRON["MAIL_USER"]; u=1; next }
  /^MAIL_PASSWORD=/ { print "MAIL_PASSWORD=" ENVIRON["MAIL_PASS"]; p=1; next }
  { print }
  END { if (!u) print "MAIL_USERNAME=" ENVIRON["MAIL_USER"]; if (!p) print "MAIL_PASSWORD=" ENVIRON["MAIL_PASS"] }
' "$ENV" > "$TMP"
cat "$TMP" > "$ENV"   # giữ nguyên quyền và chủ của file env
rm -f "$TMP"; unset MAIL_PASS
echo "Đã ghi MAIL_USERNAME / MAIL_PASSWORD (bản env cũ: $ENV.bak-$TS)"

systemctl restart smartcarepc
echo "Đang chờ backend khởi động..."
for i in $(seq 1 60); do curl -s -o /dev/null --max-time 3 http://127.0.0.1:8083/api/categories && break; sleep 2; done
echo "backend: $(systemctl is-active smartcarepc)"
echo "email available: $(curl -s --max-time 5 http://127.0.0.1:8083/api/reminders/email/available)"
echo "Web công khai cần thêm khoảng 1-2 phút để tunnel trỏ lại."
