import { API_BASE, detectPlatformId } from './config';
import type { VideoInfo } from './types';

type VideoInfoResponse = { success: boolean; data?: VideoInfo; error?: string };

const TIKWM_ORIGIN = 'https://www.tikwm.com';
const TIKWM_API = `${TIKWM_ORIGIN}/api/`;

function hasPlayableVideo(info: VideoInfo): boolean {
  return Boolean(info.hdVideoUrl || info.videoUrl || (info.formats && info.formats.length > 0));
}

async function fetchTikwmDirect(url: string): Promise<VideoInfo> {
  const response = await fetch(TIKWM_API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ url, hd: '1' }),
  });
  const payload = await response.json() as {
    code?: number;
    msg?: string;
    data?: {
      id?: string;
      title?: string;
      duration?: number;
      cover?: string;
      play?: string;
      hdplay?: string;
      wmplay?: string;
      size?: number;
      hd_size?: number;
      images?: string[];
      author?: { nickname?: string; unique_id?: string; avatar?: string };
      play_count?: number;
      digg_count?: number;
      comment_count?: number;
      share_count?: number;
    };
  };
  if (payload.code !== 0 || !payload.data) {
    throw new Error(payload.msg || 'Failed to fetch TikTok video');
  }
  const v = payload.data;
  const formatUrl = (raw?: string): string | null => {
    if (!raw) return null;
    if (raw.startsWith('http')) return raw;
    return `${TIKWM_ORIGIN}${raw.startsWith('/') ? '' : '/'}${raw}`;
  };
  const playUrl = formatUrl(v.play);
  const hdUrl = formatUrl(v.hdplay);
  const playSize = Number(v.size) || 0;
  const hdSize = Number(v.hd_size) || 0;
  const bestUrl = playUrl && playSize > hdSize ? playUrl : (hdUrl || playUrl);

  return {
    id: v.id,
    title: v.title,
    cover: formatUrl(v.cover) || undefined,
    author: {
      name: v.author?.nickname || v.author?.unique_id || 'Unknown',
      username: v.author?.unique_id || 'unknown',
      avatar: formatUrl(v.author?.avatar) || undefined,
    },
    stats: {
      plays: v.play_count,
      likes: v.digg_count,
      comments: v.comment_count,
      shares: v.share_count,
    },
    videoUrl: playUrl || undefined,
    hdVideoUrl: bestUrl || undefined,
    wmVideoUrl: formatUrl(v.wmplay) || undefined,
    images: v.images?.map((img) => formatUrl(img)).filter((x): x is string => Boolean(x)) || [],
    platform: 'tiktok',
    sourceUrl: url,
  };
}

export async function fetchVideoInfo(url: string): Promise<VideoInfo> {
  const isTikTok = detectPlatformId(url) === 'tiktok';
  let backendError: Error | null = null;

  try {
    const response = await fetch(`${API_BASE}/video-info`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
    });
    const text = await response.text();
    let data: VideoInfoResponse = { success: false };
    try {
      data = text ? (JSON.parse(text) as VideoInfoResponse) : { success: false };
    } catch {
      data = { success: false, error: `Server trả về dữ liệu không hợp lệ (HTTP ${response.status})` };
    }
    if (response.ok && data.success && data.data) {
      // TikTok shopping-cart/ad videos lose their video stream on yt-dlp fallback (audio-only);
      // fall back to calling tikwm directly from the user's browser IP (CORS: *).
      if (isTikTok && !hasPlayableVideo(data.data)) {
        try {
          const direct = await fetchTikwmDirect(url);
          if (hasPlayableVideo(direct)) return direct;
        } catch {
          // Keep original backend response if browser-direct call fails
        }
      }
      return data.data;
    }
    backendError = new Error(data.error || `Không kết nối được server API (HTTP ${response.status}).`);
  } catch (err) {
    backendError = err instanceof Error ? err : new Error('Failed to fetch video information');
  }

  if (isTikTok) {
    try {
      return await fetchTikwmDirect(url);
    } catch {
      // Fall through and throw the original backend error
    }
  }
  throw backendError;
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

export function convertVideoToMp3(
  file: File,
  bitrate: '128' | '192' | '320',
  onUploadProgress: (percent: number) => void,
  signal: AbortSignal
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_BASE}/convert-mp3`);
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
      let message = 'Chuyển đổi MP3 thất bại. Vui lòng thử lại.';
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
    formData.append('bitrate', bitrate);
    xhr.send(formData);
  });
}
