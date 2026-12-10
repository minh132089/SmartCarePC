#!/bin/bash
# (24/11: tìm địa chỉ tunnel trong log từ lần khởi động máy, không phải 6 giờ: tunnel chạy quá 6 giờ thì không thấy địa chỉ)
# Mỗi phút (smartcarepc-pages-sync.timer) xem địa chỉ quick tunnel hiện tại của backend. Đổi so với lần trước và tunnel
# trả lời được thì ghi functions/_backend.js rồi deploy lại smartcarepc.pages.dev (nhánh production main).
# Chạy bằng user yuuki: đọc journal được nhờ nhóm adm, wrangler dùng phiên đăng nhập trong ~/.config/.wrangler.
set -uo pipefail
SITE="$HOME/smartcarepc-pages/site"
STATE="$HOME/smartcarepc-pages/last-url"
WRANGLER="npx --yes wrangler@4.151.1"
cd "$SITE" || exit 1

URL="$(journalctl -u smartcarepc-tunnel -b --no-pager -o cat 2>/dev/null | grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' | grep -v '^https://api\.' | tail -1 || true)"
[ -n "$URL" ] || { echo "Chưa thấy địa chỉ tunnel"; exit 0; }
[ "$URL" = "$(cat "$STATE" 2>/dev/null)" ] && exit 0

# Tunnel mới cần vài giây mới nhận request: chưa trả lời thì để lần chạy sau
curl -s -o /dev/null -w '%{http_code}' --max-time 15 "$URL/api/categories" | grep -q 200 || { echo "Tunnel $URL chưa sẵn sàng"; exit 0; }

printf "// Ghi bởi smartcarepc-pages-sync trên laptop\nexport const BACKEND = '%s'\n" "$URL" > functions/_backend.js
if $WRANGLER pages deploy dist --project-name smartcarepc --branch main --commit-dirty=true >"$HOME/smartcarepc-pages/last-deploy.log" 2>&1; then
  # Cloudflare có lúc báo "Deployment complete" mà bản deploy hỏng (13/11: link bản đó 404, web vẫn bản cũ). Chỉ ghi STATE
  # khi trang thật đã dùng đúng file JS của dist và /api trả lời; chưa đúng thì để lần chạy sau (1 phút) deploy lại
  WANT="$(grep -o "assets/index-[A-Za-z0-9_-]*\.js" dist/index.html | head -1)"
  for i in $(seq 1 12); do
    LIVE="$(curl -s --max-time 10 https://smartcarepc.pages.dev/ | grep -o "assets/index-[A-Za-z0-9_-]*\.js" | head -1)"
    API="$(curl -s -o /dev/null -w "%{http_code}" --max-time 15 https://smartcarepc.pages.dev/api/categories)"
    [ "$LIVE" = "$WANT" ] && [ "$API" = 200 ] && break
    sleep 5
  done
  if [ "$LIVE" != "$WANT" ] || [ "$API" != 200 ]; then
    echo "Deploy báo xong nhưng web chưa đổi (đang $LIVE, cần $WANT, api $API): thử lại lần sau"
    exit 1
  fi
  echo "$URL" > "$STATE"
  echo "Đã trỏ smartcarepc.pages.dev về $URL"
else
  echo "Deploy lỗi, xem ~/smartcarepc-pages/last-deploy.log"
  exit 1
fi
