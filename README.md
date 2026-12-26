# VideoSave Web (Frontend)

Giao diện web & PWA của **VideoSave** — tải video đa nền tảng và làm nét ảnh / video theo chuẩn `1080`, `2K`, `4K`.

- **Production:** https://dowload-videos-web.vercel.app
- **Repository:** https://github.com/duycuongdev/dowload-video-web

## Tính năng
- **Tải Video**: TikTok, Douyin, YouTube, Facebook, Instagram — dán **1 link** (xem trước + chọn chất lượng) hoặc **nhiều link cùng lúc** (mỗi dòng 1 link) để tự chạy hàng đợi tuần tự (FIFO).
  - Tự động chọn luồng TikTok có bitrate/dung lượng cao nhất và fallback gọi thẳng `tikwm.com` khi video gắn giỏ hàng hoặc backend bị chặn `403`.
- **Làm Nét**: Chọn/kéo thả 1 hoặc **nhiều ảnh & video** (`1080`, `2K`, `4K`) — ảnh xử lý 100% trên trình duyệt, video xử lý bằng `ffmpeg` thật (tự bỏ qua nếu video gốc đã đạt chuẩn).
- **MP4 → MP3**: Kéo thả 1 hoặc nhiều video vào hàng đợi, tự động tách âm thanh chuẩn **MP3 `320 kbps`**.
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
