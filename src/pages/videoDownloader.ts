import {
  cancelDownload,
  fetchVideoInfo,
  getDownloadUrl,
  getPreviewUrl,
  getProgressUrl,
  getYtdlpDownloadUrl,
} from '../api';
import {
  DEFAULT_AVATAR,
  DOWNLOAD_FILE_EXTENSION,
  PLATFORM_META,
  detectPlatformId,
  type PlatformId,
} from '../config';
import { downloadWithPicker } from '../download';
import type { DownloadProgress, VideoFormat, VideoInfo } from '../types';

export function mountVideoDownloader(root: HTMLElement): void {
  root.innerHTML = `
    <section class="page-header">
      <h1 class="page-title">Tải Video</h1>
      <p class="page-subtitle">Dán liên kết TikTok, Douyin, YouTube, Facebook hoặc Instagram để xem trước và tải video chất lượng cao.</p>
    </section>

    <div class="card">
      <form id="download-form" class="search-form">
        <div class="input-wrap">
          <svg class="input-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path>
            <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path>
          </svg>
          <input
            type="text"
            id="url-input"
            placeholder="Dán link video vào đây..."
            required
            autocomplete="off"
          />
          <button type="button" id="paste-btn" class="icon-btn" title="Dán từ clipboard" aria-label="Dán từ clipboard">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"></path>
              <rect x="8" y="2" width="8" height="4" rx="1" ry="1"></rect>
            </svg>
          </button>
        </div>
        <button type="submit" id="submit-btn" class="btn btn-primary">
          <span>Lấy Video</span>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <line x1="5" y1="12" x2="19" y2="12"></line>
            <polyline points="12 5 19 12 12 19"></polyline>
          </svg>
        </button>
      </form>

      <div id="loading" class="status-row hidden">
        <div class="spinner"></div>
        <span>Đang lấy thông tin video...</span>
      </div>

      <div id="error-message" class="error-box hidden"></div>

      <div class="support-row">
        <span class="support-chip">TikTok</span>
        <span class="support-chip">Douyin</span>
        <span class="support-chip">YouTube</span>
        <span class="support-chip">Facebook</span>
        <span class="support-chip">Instagram</span>
      </div>
    </div>

    <div id="result-container" class="card result-card hidden"></div>
  `;

  const form = root.querySelector<HTMLFormElement>('#download-form')!;
  const urlInput = root.querySelector<HTMLInputElement>('#url-input')!;
  const pasteBtn = root.querySelector<HTMLButtonElement>('#paste-btn')!;
  const loading = root.querySelector<HTMLDivElement>('#loading')!;
  const errorBox = root.querySelector<HTMLDivElement>('#error-message')!;
  const resultContainer = root.querySelector<HTMLDivElement>('#result-container')!;

  const showError = (msg: string): void => {
    errorBox.textContent = msg;
    errorBox.classList.remove('hidden');
  };

  const hideError = (): void => {
    errorBox.classList.add('hidden');
  };

  const extractVideo = async (rawUrl: string): Promise<void> => {
    const url = rawUrl.trim();
    if (!detectPlatformId(url)) {
      showError('Vui lòng nhập link hợp lệ từ TikTok, Douyin, YouTube, Facebook hoặc Instagram.');
      return;
    }

    hideError();
    resultContainer.classList.add('hidden');
    loading.classList.remove('hidden');

    try {
      const video = await fetchVideoInfo(url);
      renderResult(video);
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Không thể lấy thông tin video. Vui lòng thử lại.');
    } finally {
      loading.classList.add('hidden');
    }
  };

  pasteBtn.addEventListener('click', async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        urlInput.value = text;
        urlInput.focus();
        if (detectPlatformId(text.trim())) {
          void extractVideo(text);
        }
      }
    } catch {
      showError('Không thể đọc clipboard. Hãy dán link trực tiếp vào ô.');
    }
  });

  urlInput.addEventListener('paste', () => {
    setTimeout(() => {
      const val = urlInput.value.trim();
      if (detectPlatformId(val)) {
        void extractVideo(val);
      }
    }, 0);
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    void extractVideo(urlInput.value);
  });

  function renderResult(video: VideoInfo): void {
    resultContainer.replaceChildren(createPreview(video), createVideoMeta(video));
    resultContainer.classList.remove('hidden');
  }

  function createPreview(video: VideoInfo): HTMLDivElement {
    const container = document.createElement('div');
    container.className = 'video-preview';

    const showCover = (): void => {
      if (!video.cover) return;
      const img = document.createElement('img');
      img.src = video.cover;
      img.alt = 'Ảnh bìa video';
      container.replaceChildren(img);
    };

    const source = video.hdVideoUrl || video.videoUrl || video.previewUrl;
    if (source) {
      const player = document.createElement('video');
      player.src = getPreviewUrl(source);
      player.poster = video.cover || '';
      player.controls = true;
      player.preload = 'metadata';
      player.addEventListener('error', showCover, { once: true });
      container.appendChild(player);
    } else {
      showCover();
    }
    return container;
  }

  function createVideoMeta(video: VideoInfo): HTMLDivElement {
    const meta = document.createElement('div');
    meta.className = 'video-meta';

    const authorRow = document.createElement('div');
    authorRow.className = 'author-row';

    const avatar = document.createElement('img');
    avatar.className = 'author-avatar';
    avatar.src = video.author?.avatar || DEFAULT_AVATAR;
    avatar.alt = video.author?.name || 'Tác giả';
    avatar.addEventListener('error', () => { avatar.src = DEFAULT_AVATAR; }, { once: true });

    const authorText = document.createElement('div');
    const name = document.createElement('div');
    name.className = 'author-name';
    name.textContent = video.author?.name || 'Không rõ tác giả';

    const badge = document.createElement('span');
    badge.className = 'platform-tag';
    const platformId = (video.platform?.toLowerCase() || 'tiktok') as PlatformId;
    badge.textContent = PLATFORM_META[platformId]?.name || video.platform || 'Video';

    authorText.append(name, badge);
    authorRow.append(avatar, authorText);

    const desc = document.createElement('p');
    desc.className = 'video-desc';
    desc.textContent = video.title || 'Không có mô tả';

    meta.append(authorRow, desc, createDownloadActions(video));
    return meta;
  }

  function createDownloadActions(video: VideoInfo): HTMLDivElement {
    const actions = document.createElement('div');
    actions.className = 'download-actions';
    const baseName = `${video.platform || 'video'}_${video.id || Date.now()}${DOWNLOAD_FILE_EXTENSION}`;

    if (video.formats && video.formats.length > 0) {
      const best = video.formats[0];
      const bestSize = formatSize(best.filesize);
      addYtdlpButton(
        actions,
        video,
        'best',
        `Tải Video Chất Lượng Cao (${best.label}${bestSize ? ` · ~${bestSize}` : ''})`,
        'btn-primary'
      );

      const others = video.formats.slice(1);
      if (others.length > 0) {
        const group = document.createElement('div');
        group.className = 'quality-group';
        others.forEach((fmt: VideoFormat) => {
          const size = formatSize(fmt.filesize);
          addYtdlpButton(
            group,
            video,
            fmt.formatId,
            `${fmt.label}${size ? ` (${size})` : ''}`,
            'btn-secondary quality-btn'
          );
        });
        actions.appendChild(group);
      }
      return actions;
    }

    const videoSource = video.hdVideoUrl || video.videoUrl;
    if (videoSource) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-primary';
      btn.textContent = 'Tải Video HD';
      btn.addEventListener('click', () => runDirectDownload(getDownloadUrl(videoSource, baseName), baseName, btn));
      actions.appendChild(btn);
    } else {
      const note = document.createElement('p');
      note.className = 'page-subtitle';
      note.textContent = 'Liên kết này không có luồng video để tải.';
      actions.appendChild(note);
    }

    return actions;
  }

  function addYtdlpButton(
    container: HTMLElement,
    video: VideoInfo,
    formatId: string,
    label: string,
    className: string
  ): void {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `btn ${className}`;
    btn.textContent = label;
    btn.addEventListener('click', () => runYtdlpDownload(video, formatId, label, btn));
    container.appendChild(btn);
  }

  async function runDirectDownload(url: string, filename: string, btn: HTMLButtonElement): Promise<void> {
    const orig = btn.textContent || '';
    btn.disabled = true;
    btn.textContent = 'Đang tải...';
    hideError();

    try {
      await downloadWithPicker(url, filename, btn, {
        onProgress: (p) => {
          btn.textContent = p.percent != null
            ? `Đang tải... ${Math.round(p.percent)}%`
            : `Đang tải... ${((p.downloaded ?? 0) / 1048576).toFixed(1)} MB`;
        },
      });
      btn.textContent = 'Đã tải xong';
      setTimeout(() => { btn.textContent = orig; }, 2000);
    } catch (err) {
      if ((err as { name?: string })?.name !== 'AbortError') {
        showError('Tải video thất bại. Vui lòng thử lại.');
      }
      btn.textContent = orig;
    } finally {
      btn.disabled = false;
    }
  }

  async function runYtdlpDownload(
    video: VideoInfo,
    formatId: string,
    origLabel: string,
    btn: HTMLButtonElement
  ): Promise<void> {
    const sourceUrl = video.sourceUrl || urlInput.value.trim();
    const jobId = crypto.randomUUID();
    const filename = `${video.platform}_${video.id || 'video'}${DOWNLOAD_FILE_EXTENSION}`;
    const url = getYtdlpDownloadUrl(sourceUrl, formatId, filename, jobId);

    btn.disabled = true;
    btn.textContent = 'Đang chuẩn bị...';
    hideError();

    const controller = new AbortController();
    const source = new EventSource(getProgressUrl(jobId));
    source.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data) as DownloadProgress;
        if (data.phase === 'downloading') {
          btn.textContent = `Đang tải... ${Math.round(data.percent ?? 0)}%`;
        } else if (data.phase === 'merging') {
          btn.textContent = 'Đang ghép video & âm thanh...';
        }
      } catch {
        // ignore parse errors
      }
    };

    try {
      await downloadWithPicker(url, filename, btn, {
        signal: controller.signal,
        onProgress: (p) => {
          btn.textContent = p.percent != null
            ? `Đang lưu... ${Math.round(p.percent)}%`
            : `Đang lưu... ${((p.downloaded ?? 0) / 1048576).toFixed(1)} MB`;
        },
      });
      btn.textContent = 'Đã tải xong';
      setTimeout(() => { btn.textContent = origLabel; }, 2000);
    } catch (err) {
      if ((err as { name?: string })?.name !== 'AbortError') {
        showError('Tải video thất bại. Vui lòng thử lại.');
      }
      void cancelDownload(jobId);
      btn.textContent = origLabel;
    } finally {
      source.close();
      btn.disabled = false;
    }
  }
}

function formatSize(bytes?: number | null): string {
  if (!bytes) return '';
  if (bytes >= 1073741824) return `${(bytes / 1073741824).toFixed(1)} GB`;
  return `${Math.round(bytes / 1048576)} MB`;
}
