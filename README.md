# VideoSave Web (Frontend)

Giao diện web & PWA của **VideoSave** — tải video đa nền tảng và làm nét ảnh / video theo chuẩn `1080`, `2K`, `4K`.

- **Production:** https://dowload-videos-web.vercel.app
- **Repository:** https://github.com/duycuongdev/dowload-video-web

## Tính năng
- **Tải Video**: TikTok, Douyin, YouTube, Facebook, Instagram — dán link tự động xem trước và tải chất lượng cao.
- **Làm Nét Ảnh**: Xử lý 100% trên trình duyệt (`1080`, `2K`, `4K`), so sánh trước/sau trực tiếp, hỗ trợ kéo thả và dán ảnh bằng `Ctrl+V`.
- **Làm Nét Video**: Gửi tới backend `ffmpeg` (giới hạn `50 MB`), tự động kiểm tra và báo ngay nếu video gốc đã đạt chuẩn độ phân giải đã chọn.
- **PWA & Mobile UI**: Cài đặt trực tiếp ra màn hình chính, thanh điều hướng cố định dưới đáy trên màn hình điện thoại (`<= 600px`).

## Chạy ở máy local

```bash
npm install
npm run dev
```

Mặc định chạy tại `http://localhost:5180` và proxy `/api` sang `http://127.0.0.1:3001`.

## Biến môi trường

Tạo file `.env` từ `.env.example`:

```env
VITE_API_URL=https://dowload-video-api.onrender.com/api
```

## Deploy lên Vercel
- Import repo `duycuongdev/dowload-video-web`.
- Build Command: `npm run build` · Output Directory: `dist`.
- Thêm biến môi trường `VITE_API_URL` rồi deploy.

## Công nghệ
- Vite, TypeScript, CSS thuần, Canvas 2D, Service Worker (PWA).
