import { API_BASE } from './config';
import type { VideoInfo } from './types';

type VideoInfoResponse = { success: boolean; data?: VideoInfo; error?: string };

export async function fetchVideoInfo(url: string): Promise<VideoInfo> {
  const response = await fetch(`${API_BASE}/video-info`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
  });
  const data = await response.json() as VideoInfoResponse;
  if (!response.ok || !data.success || !data.data) {
    throw new Error(data.error || 'Failed to fetch video information');
  }
  return data.data;
}

export function getDownloadUrl(sourceUrl: string, filename: string): string {
  return `${API_BASE}/download?url=${encodeURIComponent(sourceUrl)}&filename=${encodeURIComponent(filename)}`;
}

// Server-side yt-dlp download (YouTube / Facebook / Instagram): the server
// fetches + merges the best streams, so we pass the page URL and format id.
// jobId/expected enable live progress via /api/progress/:jobId (SSE).
export function getYtdlpDownloadUrl(
  pageUrl: string,
  formatId: string,
  filename: string,
  jobId?: string,
  expectedSize?: number
): string {
  let target = `${API_BASE}/download-ytdlp?url=${encodeURIComponent(pageUrl)}&selector=${encodeURIComponent(formatId)}&filename=${encodeURIComponent(filename)}`;
  if (jobId) target += `&job=${encodeURIComponent(jobId)}`;
  if (expectedSize && expectedSize > 0) target += `&expected=${expectedSize}`;
  return target;
}

export function getProgressUrl(jobId: string): string {
  return `${API_BASE}/progress/${encodeURIComponent(jobId)}`;
}

export function cancelDownload(jobId: string): Promise<{ ok: boolean }> {
  return fetch(`${API_BASE}/cancel/${encodeURIComponent(jobId)}`, { method: 'POST' })
    .then((r) => r.json())
    .catch(() => ({ ok: false }));
}

export function getPreviewUrl(sourceUrl: string): string {
  return `${API_BASE}/preview?url=${encodeURIComponent(sourceUrl)}`;
}

export function sharpenVideoOnServer(
  file: File,
  mode: '1080p' | '2k' | '4k',
  onUploadProgress: (percent: number) => void,
  signal: AbortSignal
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_BASE}/sharpen-video`);
    xhr.responseType = 'blob';

    const onAbort = (): void => {
      xhr.abort();
      reject(new DOMException('Cancelled', 'AbortError'));
    };
    signal.addEventListener('abort', onAbort, { once: true });

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) {
        onUploadProgress(Math.round((e.loaded / e.total) * 100));
      }
    };

    xhr.onload = async () => {
      signal.removeEventListener('abort', onAbort);
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(xhr.response as Blob);
        return;
      }
      let message = 'Xử lý video thất bại. Vui lòng thử lại.';
      try {
        const text = await (xhr.response as Blob).text();
        const json = JSON.parse(text) as { error?: string };
        if (json.error) message = json.error;
      } catch {
        // ignore parse error
      }
      reject(new Error(message));
    };

    xhr.onerror = () => {
      signal.removeEventListener('abort', onAbort);
      reject(new Error('Lỗi kết nối tới server. Vui lòng thử lại.'));
    };

    const formData = new FormData();
    formData.append('video', file);
    formData.append('mode', mode);
    xhr.send(formData);
  });
}
