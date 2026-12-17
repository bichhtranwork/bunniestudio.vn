# Hướng dẫn deploy lên Netlify

Website chạy trên Netlify ở gói miễn phí:
- File tĩnh (CSS, JS, font, logo, sample) do Netlify phục vụ trực tiếp.
- Phần động (trang HTML, /admin, form, lịch) chạy bằng **Netlify Function** (`netlify/functions/app.mjs`).
- Ảnh upload từ /admin và bản dự phòng brief lưu trong **Netlify Blobs** (kho lưu trữ có sẵn của Netlify, không cần cài thêm).

## 1. Tạo tài khoản và kết nối GitHub
1. Vào https://app.netlify.com/signup, chọn **Sign up with GitHub** bằng tài khoản `bichhtranwork`.
2. Bấm **Add new site → Import an existing project → GitHub**.
3. Cho Netlify quyền truy cập repo **bunniestudio.vn**, rồi chọn repo này.

## 2. Cài đặt build
Netlify tự đọc file `netlify.toml` trong repo, nên các ô sau thường đã điền sẵn. Bạn kiểm tra lại:
- **Branch to deploy:** `main`
- **Build command:** để như mặc định (đọc từ netlify.toml)
- **Publish directory:** `public`
- **Functions directory:** `netlify/functions`

## 3. Biến môi trường
Trước khi bấm Deploy, mở **Add environment variables** (hoặc sau này vào **Site configuration → Environment variables**) và thêm:

| Biến | Giá trị |
|---|---|
| `SITE_URL` | `https://bunniestudio.vn` (hoặc địa chỉ `…netlify.app` nếu chưa có tên miền) |
| `ADMIN_PASSWORD` | mật khẩu trang /admin, dài và khó đoán |
| `SESSION_SECRET` | một chuỗi ngẫu nhiên dài, khác mật khẩu (bắt buộc, thiếu thì /admin bị khóa) |
| `AVAILABILITY_CSV_URL` | link CSV tab Lịch (đuôi `output=csv`) |
| `APPS_SCRIPT_URL` | URL ứng dụng web Apps Script (đuôi `/exec`) |
| `APPS_SCRIPT_TOKEN` | chuỗi TOKEN giống trong Code.gs |

Bấm **Deploy**. Khoảng 1–2 phút sau, web chạy ở địa chỉ dạng `https://<tên>.netlify.app`. Có thể đổi phần `<tên>` trong **Site configuration → Change site name**, ví dụ `bunniestudio`.

Sửa biến môi trường xong phải **deploy lại** mới có hiệu lực: **Deploys → Trigger deploy → Deploy site**.

## 4. Gắn tên miền riêng (bunniestudio.vn)
Netlify không bán tên miền `.vn`. Bạn mua tại nhà cung cấp Việt Nam (Mắt Bão, PA Vietnam, iNET, Nhân Hòa…), rồi:
1. Trên Netlify: **Domain management → Add a domain** → nhập `bunniestudio.vn`.
2. Netlify sẽ hiện bản ghi DNS cần tạo. Vào trang quản lý tên miền ở nhà cung cấp, tạo đúng các bản ghi đó (thường là bản ghi **A** cho `bunniestudio.vn` và **CNAME** cho `www`).
3. Đợi từ vài phút đến vài giờ, Netlify tự cấp chứng chỉ **HTTPS** miễn phí.
4. Cập nhật biến `SITE_URL` thành `https://bunniestudio.vn` rồi deploy lại.

## 5. Kiểm tra sau khi deploy
- Mở trang chủ, thử gửi form bằng số điện thoại của bạn → xem tab **Brief** trong Google Sheet và email.
- Vào `/admin`, đăng nhập, thêm 1 ảnh → ảnh hiện ở mục Sample.
- Bấm **Trigger deploy** một lần → ảnh vừa upload vẫn còn.

## Cập nhật web sau này
Mỗi khi code mới được đẩy lên nhánh `main` trên GitHub, Netlify tự deploy lại.

## Giới hạn cần biết
- Ảnh upload qua /admin được thu nhỏ về tối đa 1600px ngay trên trình duyệt, mỗi ảnh sau khi nén tối đa khoảng 2,5MB.
- Video không tải thẳng lên web: dán link Google Drive hoặc YouTube.
- Gói miễn phí của Netlify có giới hạn băng thông và số lần chạy function mỗi tháng, thường đủ cho web studio. Xem bảng giá hiện tại tại https://www.netlify.com/pricing/.
- Brief dự phòng (khi Google Sheet lỗi) nằm trong Netlify Blobs: **Site configuration → Blobs → store `bunnie` → thư mục `briefs/`**.
