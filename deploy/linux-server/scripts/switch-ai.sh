#!/bin/bash
# Đổi model AI của backend SmartCarePC. Chạy: sudo bash ~/smartcarepc-upgrade/switch-ai.sh [gpt|deepseek]
#   gpt      : gpt-6.1-sol, key trong ~/smartcarepc-upgrade/ai-key-gpt
#   deepseek : quay về cấu hình trước lần đổi đầu tiên (bản sao lưu /etc/smartcarepc/backend.env.deepseek)
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Cần chạy bằng sudo"; exit 1; }
ENV=/etc/smartcarepc/backend.env
KEEP=/etc/smartcarepc/backend.env.deepseek
case "${1:-gpt}" in
  gpt)
    KEY="$(tr -d '[:space:]' < /home/yuuki/smartcarepc-upgrade/ai-key-gpt)"
    [ -n "$KEY" ] || { echo "Thiếu key"; exit 1; }
    [ -f "$KEEP" ] || cp -a "$ENV" "$KEEP"
    TMP="$(mktemp)"
    grep -v -E '^(AI_API_KEY|AI_MODEL|AI_BASE_URL)=' "$ENV" > "$TMP" || true
    printf 'AI_BASE_URL=https://api.vilao.ai/v1\nAI_MODEL=gpt-6.1-sol\nAI_API_KEY=%s\n' "$KEY" >> "$TMP"
    install -m 600 -o root -g root "$TMP" "$ENV"; rm -f "$TMP"
    echo "Đã đổi sang gpt-6.1-sol (bản cũ: $KEEP)"
    ;;
  deepseek)
    [ -f "$KEEP" ] || { echo "Không có bản sao lưu"; exit 1; }
    install -m 600 -o root -g root "$KEEP" "$ENV"
    echo "Đã quay về cấu hình DeepSeek"
    ;;
  *) echo "Dùng: switch-ai.sh [gpt|deepseek]"; exit 1 ;;
esac
systemctl restart smartcarepc
for i in $(seq 1 60); do curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8083/api/categories | grep -q 200 && break; sleep 2; done
echo "Backend: $(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8083/api/categories)"
grep -E '^AI_MODEL=' "$ENV"
