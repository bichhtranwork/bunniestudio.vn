# Website Bunnie Studio

Node.js (Express + EJS), deploy trên **Netlify** (Netlify Functions + Netlify Blobs).
Nội dung nằm trong `content/*.json`, sửa file là web cập nhật.

## Chạy thử trên máy
```
npm install
ADMIN_PASSWORD=matkhauthu npm start      # http://localhost:3000
```
Khi chạy trên máy, ảnh upload và brief dự phòng lưu trong thư mục `data/`.

## Cấu trúc
- `lib/app.js`: toàn bộ server (trang, API lịch trống, kiểm tra link brief, nhận form)
- `lib/admin.js`, `public/js/admin.js`: trang quản trị /admin (ảnh xử lý trên trình duyệt)
- `lib/storage.js`: lưu trữ (Netlify Blobs trên Netlify, thư mục `data/` trên máy)
- `netlify/functions/app.mjs`, `netlify.toml`: cấu hình chạy trên Netlify
- `server.js`: chạy trên máy
- `views/`: giao diện (EJS) · `public/`: CSS, JS, font, logo, sample · `content/`: nội dung
- `google-apps-script/Code.gs`: script nhận brief

## Hướng dẫn
- `docs/HUONG-DAN-GOOGLE-SHEET.md`: lịch trống và nhận brief qua Google Sheet
- `docs/HUONG-DAN-DEPLOY-NETLIFY.md`: deploy lên Netlify và gắn tên miền

Biến môi trường: xem `.env.example`.
