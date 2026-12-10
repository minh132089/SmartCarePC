#!/bin/bash
# Chạy MỘT lần: sudo bash ~/smartcarepc-upgrade/setup-deploy.sh
# Cho phép tài khoản yuuki cập nhật backend SmartCarePC mà không cần mật khẩu, chỉ đúng hai việc:
#   sudo -n /usr/local/sbin/smartcarepc-deploy            cài ~/smartcarepc-upgrade/backend.jar rồi khởi động lại
#   sudo -n /usr/local/sbin/smartcarepc-deploy rollback   quay về bản sao lưu gần nhất
# Không mở quyền root cho lệnh nào khác. Gỡ bỏ: sudo rm /etc/sudoers.d/smartcarepc-deploy /usr/local/sbin/smartcarepc-deploy
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Cần chạy bằng sudo: sudo bash $0"; exit 1; }

cat > /usr/local/sbin/smartcarepc-deploy <<'SCRIPT'
#!/bin/bash
# Cập nhật hoặc quay lại backend SmartCarePC. Chỉ đổi file jar và khởi động lại dịch vụ, KHÔNG đụng database hay .env.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Cần chạy bằng sudo"; exit 1; }
SRC=/home/yuuki/smartcarepc-upgrade/backend.jar
DEST=/opt/smartcarepc/backend.jar
BACKUPS=/var/backups/smartcarepc
wait_up() {
  for i in $(seq 1 60); do
    curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8083/api/categories 2>/dev/null | grep -q 200 && break
    sleep 2
  done
  echo "Backend: $(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8083/api/categories)"
}
case "${1:-deploy}" in
  deploy)
    # File phải là jar thật nằm đúng chỗ, không phải liên kết (tránh chép nhầm file hệ thống ra chỗ ai cũng đọc được)
    [ -f "$SRC" ] && [ ! -L "$SRC" ] || { echo "Không có $SRC (hoặc là liên kết)"; exit 1; }
    [ "$(stat -c %U "$SRC")" = yuuki ] || { echo "$SRC phải thuộc yuuki"; exit 1; }
    [ "$(head -c 2 "$SRC")" = PK ] || { echo "$SRC không phải file jar"; exit 1; }
    STAMP="$(date +%Y%m%d-%H%M%S)"
    install -d -m 700 "$BACKUPS/$STAMP"
    cp -a "$DEST" "$BACKUPS/$STAMP/"
    install -m 644 -o root -g root "$SRC" "$DEST"
    echo "Đã cài bản mới (bản cũ lưu ở $BACKUPS/$STAMP)"
    ;;
  rollback)
    LAST="$(ls -1d "$BACKUPS"/2* 2>/dev/null | tail -1)"
    [ -n "$LAST" ] && [ -f "$LAST/backend.jar" ] || { echo "Không có bản sao lưu"; exit 1; }
    install -m 644 -o root -g root "$LAST/backend.jar" "$DEST"
    echo "Đã quay về $LAST"
    ;;
  *) echo "Dùng: smartcarepc-deploy [deploy|rollback]"; exit 1 ;;
esac
systemctl restart smartcarepc
wait_up
SCRIPT
chown root:root /usr/local/sbin/smartcarepc-deploy
chmod 755 /usr/local/sbin/smartcarepc-deploy

TMP="$(mktemp)"
cat > "$TMP" <<'SUDOERS'
# SmartCarePC: yuuki cập nhật / quay lại backend không cần mật khẩu, chỉ đúng lệnh này
yuuki ALL=(root) NOPASSWD: /usr/local/sbin/smartcarepc-deploy, /usr/local/sbin/smartcarepc-deploy deploy, /usr/local/sbin/smartcarepc-deploy rollback
SUDOERS
visudo -cf "$TMP"
install -m 440 -o root -g root "$TMP" /etc/sudoers.d/smartcarepc-deploy
rm -f "$TMP"
echo "Đã cho phép: sudo -n /usr/local/sbin/smartcarepc-deploy [deploy|rollback]"

# Cài luôn bản backend đang chờ trong ~/smartcarepc-upgrade
/usr/local/sbin/smartcarepc-deploy deploy
echo
echo "Xong. Nhắn Claude là đã chạy xong."
