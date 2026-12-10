# Server Linux của SmartCarePC (bản sao lưu 10/12/2026)

Nhánh `backup` là đúng mã nguồn đang chạy trên server lúc sao lưu (commit 2b245c7), cộng với thư mục này: các script và cấu hình chỉ có trên server.

| Ở đây | Trên server |
|---|---|
| `scripts/smartcarepc-deploy` | `/usr/local/sbin/` |
| `scripts/smartcarepc-night.sh` | `~/` |
| `scripts/install-backend.sh`, `set-mail.sh` | `~/smartcarepc-deploy/` |
| `scripts/fix-boot.sh` | `~/smartcarepc-fix/` |
| `scripts/setup-deploy.sh`, `upgrade.sh`, `switch-ai.sh` | `~/smartcarepc-upgrade/` |
| `systemd/` | `/etc/systemd/system/` |
| `systemd-user/` | `~/.config/systemd/user/` |
| `searxng/settings.yml` | `/etc/smartcarepc/searxng/` |
| `pages/sync.sh` | `~/smartcarepc-pages/` |

## Không có trong nhánh này

- Khoá và mật khẩu: `/etc/smartcarepc/backend.env`, khoá AI, đăng nhập Cloudflare. Repo công khai nên không đưa lên. Tên biến xem `backend/.env.example` và `backend/src/main/resources/application.properties`.
- Dữ liệu MySQL (tài khoản, phản hồi): có thông tin cá nhân nên không đưa lên.
- File build: tạo lại bằng `npm run build` và `cd backend && sh mvnw package`.
