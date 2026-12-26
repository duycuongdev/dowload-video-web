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
import type { DownloadProgress, VideoFormat, VideoInfo } from '../types';

type QueueStatus = 'waiting' | 'running' | 'done' | 'error' | 'cancelled';

interface DownloadQueueItem {
  id: string;
  title: string;
  platform: string;
  filename: string;
  kind: 'direct' | 'ytdlp' | 'resolve';
  url: string;
  directFallbackUrl?: string;
  sourceUrl?: string;
  status: QueueStatus;
  statusText: string;
  jobId?: string;
  controller?: AbortController;
}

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
          <textarea
            id="url-input"
            rows="1"
            placeholder="Dán 1 link hoặc nhiều link (mỗi dòng 1 link)..."
            required
            autocomplete="off"
          ></textarea>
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

    <div id="queue-card" class="card queue-card hidden">
      <div class="queue-header">
        <span class="queue-title" id="queue-title">Hàng đợi tải (0)</span>
        <button type="button" id="clear-done-btn" class="btn btn-secondary quality-btn">Xóa mục đã xong</button>
      </div>
      <div id="queue-list" class="queue-list"></div>
    </div>
  `;

  const form = root.querySelector<HTMLFormElement>('#download-form')!;
  const urlInput = root.querySelector<HTMLTextAreaElement>('#url-input')!;
  const pasteBtn = root.querySelector<HTMLButtonElement>('#paste-btn')!;
  const loading = root.querySelector<HTMLDivElement>('#loading')!;
  const errorBox = root.querySelector<HTMLDivElement>('#error-message')!;
  const resultContainer = root.querySelector<HTMLDivElement>('#result-container')!;
  const queueCard = root.querySelector<HTMLDivElement>('#queue-card')!;
  const queueTitle = root.querySelector<HTMLSpanElement>('#queue-title')!;
  const queueList = root.querySelector<HTMLDivElement>('#queue-list')!;
  const clearDoneBtn = root.querySelector<HTMLButtonElement>('#clear-done-btn')!;

  const queue: DownloadQueueItem[] = [];
  let isProcessingQueue = false;

  const showError = (msg: string): void => {
    errorBox.textContent = msg;
    errorBox.classList.remove('hidden');
  };

  const hideError = (): void => {
    errorBox.classList.add('hidden');
  };

  const renderQueue = (): void => {
    if (queue.length === 0) {
      queueCard.classList.add('hidden');
      return;
    }
    queueCard.classList.remove('hidden');
    const waitingCount = queue.filter((i) => i.status === 'waiting' || i.status === 'running').length;
    queueTitle.textContent = `Hàng đợi tải (${waitingCount > 0 ? `${waitingCount} đang xử lý / ` : ''}${queue.length})`;

    queueList.replaceChildren(
      ...queue.map((item) => {
        const row = document.createElement('div');
        row.className = 'queue-item';

        const main = document.createElement('div');
        main.className = 'queue-item-main';

        const name = document.createElement('div');
        name.className = 'queue-item-name';
        name.textContent = `${item.platform} · ${item.title}`;

        const status = document.createElement('div');
        status.className = `queue-item-status ${item.status}`;
        status.textContent = item.statusText;

        main.append(name, status);

        const actions = document.createElement('div');
        actions.className = 'queue-item-actions';

        const actionBtn = document.createElement('button');
        actionBtn.type = 'button';
        actionBtn.className = 'btn btn-secondary quality-btn';
        if (item.status === 'running') {
          actionBtn.textContent = 'Hủy';
          actionBtn.addEventListener('click', () => {
            item.controller?.abort();
            if (item.jobId) void cancelDownload(item.jobId);
          });
        } else {
          actionBtn.textContent = 'Xóa';
          actionBtn.addEventListener('click', () => {
            const idx = queue.indexOf(item);
            if (idx !== -1) {
              queue.splice(idx, 1);
              renderQueue();
            }
          });
        }
        actions.appendChild(actionBtn);
        row.append(main, actions);
        return row;
      })
    );
  };

  const enqueueDownload = (item: Omit<DownloadQueueItem, 'id' | 'status' | 'statusText'>): void => {
    const newItem: DownloadQueueItem = {
      ...item,
      id: crypto.randomUUID(),
      status: 'waiting',
      statusText: 'Đang chờ trong hàng đợi...',
    };
    queue.push(newItem);
    renderQueue();
    void processNextInQueue();
  };

  const processNextInQueue = async (): Promise<void> => {
    if (isProcessingQueue) return;
    const next = queue.find((i) => i.status === 'waiting');
    if (!next) return;

    isProcessingQueue = true;
    next.status = 'running';
    next.statusText = 'Đang chuẩn bị tải...';
    const controller = new AbortController();
    next.controller = controller;
    renderQueue();

    let eventSource: EventSource | null = null;

    try {
      // Batch-pasted URL: resolve video info right before downloading so queue stays lightweight
      if (next.kind === 'resolve' && next.sourceUrl) {
        next.statusText = 'Đang lấy thông tin video...';
        renderQueue();
        const video = await fetchVideoInfo(next.sourceUrl);
        if (controller.signal.aborted) {
          throw new DOMException('Cancelled', 'AbortError');
        }
        const platformId = (video.platform?.toLowerCase() || detectPlatformId(next.sourceUrl) || 'tiktok') as PlatformId;
        next.platform = PLATFORM_META[platformId]?.name || video.platform || 'Video';
        next.title = String(video.title || video.id || next.sourceUrl).slice(0, 60);
        const baseName = `${video.platform || 'video'}_${video.id || Date.now()}${DOWNLOAD_FILE_EXTENSION}`;
        next.filename = baseName;

        if (video.formats && video.formats.length > 0) {
          const jobId = crypto.randomUUID();
          next.jobId = jobId;
          next.kind = 'ytdlp';
          next.url = getYtdlpDownloadUrl(video.sourceUrl || next.sourceUrl, video.formats[0].formatId || 'best', baseName, jobId);
        } else if (video.hdVideoUrl || video.videoUrl) {
          next.kind = 'direct';
          next.directFallbackUrl = video.hdVideoUrl || video.videoUrl || '';
          next.url = getDownloadUrl(next.directFallbackUrl, baseName);
        } else {
          throw new Error('Không tìm thấy luồng video để tải');
        }
        next.statusText = 'Đang chuẩn bị tải...';
        renderQueue();
      }

      if (next.kind === 'ytdlp' && next.jobId) {
        eventSource = new EventSource(getProgressUrl(next.jobId));
        eventSource.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data) as DownloadProgress;
            if (next.status !== 'running') return;
            if (data.phase === 'downloading') {
              next.statusText = `Đang tải trên server... ${Math.round(data.percent ?? 0)}%`;
              renderQueue();
            } else if (data.phase === 'merging') {
              next.statusText = 'Đang ghép hình & âm thanh...';
              renderQueue();
            }
          } catch {
            // ignore
          }
        };
      }

      let response = await fetch(next.url, { signal: controller.signal });
      if (!response.ok && next.kind === 'direct' && next.directFallbackUrl) {
        response = await fetch(next.directFallbackUrl, { signal: controller.signal });
      }
      if (!response.ok) throw new Error('Download failed');

      const totalHeader = response.headers.get('content-length');
      const total = totalHeader ? Number(totalHeader) : 0;
      const reader = response.body?.getReader();

      let blob: Blob;
      if (reader) {
        const chunks: BlobPart[] = [];
        let loaded = 0;
        let lastRender = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            chunks.push(value);
            loaded += value.byteLength;
            const now = Date.now();
            if (now - lastRender > 250) {
              lastRender = now;
              next.statusText = total > 0
                ? `Đang tải về máy... ${Math.round((loaded / total) * 100)}%`
                : `Đang tải về máy... ${(loaded / 1048576).toFixed(1)} MB`;
              renderQueue();
            }
          }
        }
        blob = new Blob(chunks, { type: response.headers.get('content-type') || 'video/mp4' });
      } else {
        blob = await response.blob();
      }

      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = next.filename;
      link.click();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 15000);

      next.status = 'done';
      next.statusText = 'Hoàn tất ✓';
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') {
        next.status = 'cancelled';
        next.statusText = 'Đã hủy';
      } else {
        next.status = 'error';
        next.statusText = 'Tải thất bại';
      }
    } finally {
      eventSource?.close();
      next.controller = undefined;
      isProcessingQueue = false;
      renderQueue();
      void processNextInQueue();
    }
  };

  clearDoneBtn.addEventListener('click', () => {
    for (let i = queue.length - 1; i >= 0; i--) {
      if (queue[i].status !== 'waiting' && queue[i].status !== 'running') {
        queue.splice(i, 1);
      }
    }
    renderQueue();
  });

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

  const parseUrls = (raw: string): string[] => {
    const tokens = raw.split(/[\s,;]+/).map((t) => t.trim()).filter(Boolean);
    const seen = new Set<string>();
    const valid: string[] = [];
    for (const token of tokens) {
      if (detectPlatformId(token) && !seen.has(token)) {
        seen.add(token);
        valid.push(token);
      }
    }
    return valid;
  };

  const autoResizeInput = (): void => {
    urlInput.style.height = 'auto';
    urlInput.style.height = `${Math.min(urlInput.scrollHeight, 140)}px`;
  };

  const handleInputSubmit = (rawText: string): void => {
    const urls = parseUrls(rawText);
    if (urls.length === 0) {
      showError('Vui lòng nhập ít nhất 1 link hợp lệ từ TikTok, Douyin, YouTube, Facebook hoặc Instagram.');
      return;
    }

    hideError();

    // Multiple links -> push all into FIFO queue and resolve/download sequentially
    if (urls.length > 1) {
      resultContainer.classList.add('hidden');
      urls.forEach((u) => {
        const pid = detectPlatformId(u)!;
        enqueueDownload({
          title: u,
          platform: PLATFORM_META[pid]?.name || pid,
          filename: `${pid}_video${DOWNLOAD_FILE_EXTENSION}`,
          kind: 'resolve',
          url: '',
          sourceUrl: u,
        });
      });
      urlInput.value = '';
      autoResizeInput();
      return;
    }

    void extractVideo(urls[0]);
  };

  urlInput.addEventListener('input', autoResizeInput);

  urlInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleInputSubmit(urlInput.value);
    }
  });

  pasteBtn.addEventListener('click', async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        urlInput.value = text;
        autoResizeInput();
        urlInput.focus();
        if (parseUrls(text).length > 0) {
          handleInputSubmit(text);
        }
      }
    } catch {
      showError('Không thể đọc clipboard. Hãy dán link trực tiếp vào ô.');
    }
  });

  urlInput.addEventListener('paste', () => {
    setTimeout(() => {
      autoResizeInput();
      const val = urlInput.value.trim();
      if (parseUrls(val).length > 0) {
        handleInputSubmit(val);
      }
    }, 0);
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    handleInputSubmit(urlInput.value);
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

    meta.append(authorRow, desc, createDownloadActions(video, badge.textContent || 'Video'));
    return meta;
  }

  function createDownloadActions(video: VideoInfo, platformLabel: string): HTMLDivElement {
    const actions = document.createElement('div');
    actions.className = 'download-actions';
    const baseName = `${video.platform || 'video'}_${video.id || Date.now()}${DOWNLOAD_FILE_EXTENSION}`;
    const shortTitle = (video.title || baseName).slice(0, 60);

    if (video.formats && video.formats.length > 0) {
      const best = video.formats[0];
      const bestSize = formatSize(best.filesize);
      addYtdlpButton(
        actions,
        video,
        platformLabel,
        shortTitle,
        best.formatId || 'best',
        `Tải Video / Thêm hàng đợi (${best.label}${bestSize ? ` · ~${bestSize}` : ''})`,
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
            platformLabel,
            shortTitle,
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
      btn.textContent = 'Tải Video HD (Thêm hàng đợi)';
      btn.addEventListener('click', () => {
        enqueueDownload({
          title: shortTitle,
          platform: platformLabel,
          filename: baseName,
          kind: 'direct',
          url: getDownloadUrl(videoSource, baseName),
          directFallbackUrl: videoSource,
        });
      });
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
    platformLabel: string,
    shortTitle: string,
    formatId: string,
    label: string,
    className: string
  ): void {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `btn ${className}`;
    btn.textContent = label;
    btn.addEventListener('click', () => {
      const sourceUrl = video.sourceUrl || urlInput.value.trim();
      const jobId = crypto.randomUUID();
      const filename = `${video.platform}_${video.id || 'video'}${DOWNLOAD_FILE_EXTENSION}`;
      enqueueDownload({
        title: shortTitle,
        platform: platformLabel,
        filename,
        kind: 'ytdlp',
        jobId,
        url: getYtdlpDownloadUrl(sourceUrl, formatId, filename, jobId),
      });
    });
    container.appendChild(btn);
  }
}

function formatSize(bytes?: number | null): string {
  if (!bytes) return '';
  if (bytes >= 1073741824) return `${(bytes / 1073741824).toFixed(1)} GB`;
  return `${Math.round(bytes / 1048576)} MB`;
}
