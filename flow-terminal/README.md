# Flow terminal

Chạy website trên localhost kèm một terminal theo dõi: bấm tới đâu trên web thì flowchart sáng tới đó. Không sửa file nào của
app, chỉ chèn `tracker.js` vào trang khi chạy dev.

```bash
npm ci
./flow-terminal/activity-flow
```

Windows (cần Node.js 22.12 trở lên): bấm đúp `flow-terminal\activity-flow.cmd`, hoặc gõ trong thư mục dự án

```bat
flow-terminal\activity-flow.cmd
```

Lần đầu file tự chạy `npm ci`. Nên mở bằng Windows Terminal (có sẵn trên Windows 11) cho đủ ký tự và màu. Cửa sổ nhỏ hơn
96 x 53 ô thì bấm `Ctrl -` cho chữ nhỏ lại, hoặc mở sẵn đúng cỡ:

```bat
wt --size 100,56 -d . cmd /c flow-terminal\activity-flow.cmd
```

- Web: http://localhost:5173
- Cùng sơ đồ đó trên trình duyệt (chiếu cho thầy cô): http://localhost:5173/__flow/view
- Phím trong terminal: `r` làm lại từ đầu, `o` mở web, `q` thoát.
- Hiện đủ cả sơ đồ cần terminal 96 x 53 ô. Nhỏ hơn thì khung nhìn tự trượt theo ô đang đứng.
- Form "Upgrade my PC" được điền sẵn mỗi khi mở tab mới; sửa mẫu trong `sample.js`.
- Sửa ô, vị trí, đường nối: `chart.mjs`. Quy tắc "màn nào ứng với ô nào": `locate` trong `flow.mjs`.

Tuỳ chọn: `--port 5173`, `--backend <địa chỉ>` (chạy thẳng `node flow-terminal/start.mjs` thì mặc định http://localhost:8083).
Backend đó không trả lời thì tự chuyển sang backend thật (https://smartcarepc.pages.dev) và ghi vào nhật ký.

Ký hiệu: `◐` đang ở đây, `✓` đã xong, `◇` đã mở nhưng chưa xong, `○` chưa tới, `✗` lỗi.

Không gửi lên terminal: chữ người dùng gõ, mật khẩu, tên và email tài khoản. Dữ liệu theo dõi chỉ nằm trên máy này.

Muốn gõ `activity-flow` ở đâu cũng được: `ln -s "$PWD/flow-terminal/activity-flow" ~/.local/bin/`

Lệnh này mặc định dùng backend thật (https://smartcarepc.pages.dev): tài khoản, góp ý và câu hỏi AI gửi lúc demo
vào dữ liệu thật. Dùng backend trên máy: `activity-flow --backend http://localhost:8083`.
