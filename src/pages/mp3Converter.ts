import { convertVideoToMp3 } from '../api';

type QueueStatus = 'waiting' | 'running' | 'done' | 'error' | 'cancelled';

interface Mp3QueueItem {
  id: string;
  file: File;
  status: QueueStatus;
  statusText: string;
  controller?: AbortController;
}

const MAX_VIDEO_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB
const BEST_MP3_BITRATE = '320' as const;

export function mountMp3Converter(root: HTMLElement): void {
  root.innerHTML = `
    <section class="page-header">
      <h1 class="page-title">MP4 → MP3</h1>
      <p class="page-subtitle">Tách âm thanh chất lượng cao nhất (320 kbps) từ video, không lưu file trên server.</p>
    </section>

    <div class="sharpen-stack">
      <div class="card dropzone-card">
        <input type="file" id="mp3-file-input" accept="video/*,.mp4,.mov,.webm,.mkv" multiple class="hidden" />
        <div id="mp3-dropzone" class="dropzone">
          <div class="dropzone-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
              <path d="M9 18V5l12-2v13"></path>
              <circle cx="6" cy="18" r="3"></circle>
              <circle cx="18" cy="16" r="3"></circle>
            </svg>
          </div>
          <div class="dropzone-title">Chọn hoặc kéo thả video cần tách MP3</div>
          <div class="dropzone-sub">Hỗ trợ MP4, MOV, WebM, MKV · Tối đa 50 MB / file · Tự xuất MP3 320 kbps</div>
          <div class="dropzone-actions">
            <button type="button" id="mp3-pick-btn" class="btn btn-primary">Chọn video</button>
          </div>
        </div>
      </div>

      <div id="mp3-queue-card" class="card queue-card hidden">
        <div class="queue-header">
          <span class="queue-title" id="mp3-queue-title">Hàng đợi MP3 (0)</span>
          <div style="display:flex; gap:6px;">
            <button type="button" id="mp3-add-more-btn" class="btn btn-secondary quality-btn">Thêm file</button>
            <button type="button" id="mp3-clear-done-btn" class="btn btn-secondary quality-btn">Xóa mục đã xong</button>
          </div>
        </div>
        <div id="mp3-queue-list" class="queue-list"></div>
      </div>
    </div>
  `;

  const fileInput = root.querySelector<HTMLInputElement>('#mp3-file-input')!;
  const dropzone = root.querySelector<HTMLDivElement>('#mp3-dropzone')!;
  const pickBtn = root.querySelector<HTMLButtonElement>('#mp3-pick-btn')!;
  const queueCard = root.querySelector<HTMLDivElement>('#mp3-queue-card')!;
  const queueTitle = root.querySelector<HTMLSpanElement>('#mp3-queue-title')!;
  const queueList = root.querySelector<HTMLDivElement>('#mp3-queue-list')!;
  const addMoreBtn = root.querySelector<HTMLButtonElement>('#mp3-add-more-btn')!;
  const clearDoneBtn = root.querySelector<HTMLButtonElement>('#mp3-clear-done-btn')!;

  const queue: Mp3QueueItem[] = [];
  let isProcessing = false;

  const renderQueue = (): void => {
    if (queue.length === 0) {
      queueCard.classList.add('hidden');
      return;
    }
    queueCard.classList.remove('hidden');
    const pending = queue.filter((i) => i.status === 'waiting' || i.status === 'running').length;
    queueTitle.textContent = `Hàng đợi MP3 (${pending > 0 ? `${pending} đang xử lý / ` : ''}${queue.length})`;

    queueList.replaceChildren(
      ...queue.map((item) => {
        const row = document.createElement('div');
        row.className = 'queue-item';

        const main = document.createElement('div');
        main.className = 'queue-item-main';

        const name = document.createElement('div');
        name.className = 'queue-item-name';
        name.textContent = item.file.name;

        const status = document.createElement('div');
        status.className = `queue-item-status ${item.status}`;
        status.textContent = item.statusText;

        main.append(name, status);

        const actions = document.createElement('div');
        actions.className = 'queue-item-actions';

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn btn-secondary quality-btn';
        if (item.status === 'running') {
          btn.textContent = 'Hủy';
          btn.addEventListener('click', () => item.controller?.abort());
        } else {
          btn.textContent = 'Xóa';
          btn.addEventListener('click', () => {
            const idx = queue.indexOf(item);
            if (idx !== -1) {
              queue.splice(idx, 1);
              renderQueue();
            }
          });
        }
        actions.appendChild(btn);
        row.append(main, actions);
        return row;
      })
    );
  };

  const enqueueFiles = (fileList: FileList | File[]): void => {
    const files = Array.from(fileList).filter((f) => f.type.startsWith('video/') || /\.(mp4|mov|webm|mkv)$/i.test(f.name));
    if (files.length === 0) return;

    files.forEach((file) => {
      queue.push({
        id: crypto.randomUUID(),
        file,
        status: 'waiting',
        statusText: 'Đang chờ trong hàng đợi...',
      });
    });
    renderQueue();
    void processNext();
  };

  const processNext = async (): Promise<void> => {
    if (isProcessing) return;
    const next = queue.find((i) => i.status === 'waiting');
    if (!next) return;

    isProcessing = true;
    next.status = 'running';
    next.statusText = 'Đang chuẩn bị...';
    renderQueue();

    const baseName = next.file.name.replace(/\.[^.]+$/, '') || 'audio';

    try {
      if (next.file.size > MAX_VIDEO_SIZE_BYTES) {
        next.status = 'error';
        next.statusText = `Vượt quá giới hạn 50 MB (${(next.file.size / 1048576).toFixed(1)} MB)`;
        return;
      }

      const controller = new AbortController();
      next.controller = controller;
      next.statusText = 'Đang tải video lên server... 0%';
      renderQueue();

      const blob = await convertVideoToMp3(
        next.file,
        BEST_MP3_BITRATE,
        (pct) => {
          if (next.status !== 'running') return;
          next.statusText = pct < 100
            ? `Đang tải lên server... ${pct}%`
            : 'Đang tách âm thanh MP3 320 kbps bằng ffmpeg...';
          renderQueue();
        },
        controller.signal
      );

      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.download = `${baseName}.mp3`;
      link.href = blobUrl;
      link.click();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 15000);

      next.status = 'done';
      next.statusText = 'Hoàn tất & đã tải về ✓';
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') {
        next.status = 'cancelled';
        next.statusText = 'Đã hủy';
      } else {
        next.status = 'error';
        next.statusText = err instanceof Error ? err.message : 'Chuyển đổi thất bại';
      }
    } finally {
      next.controller = undefined;
      isProcessing = false;
      renderQueue();
      void processNext();
    }
  };

  pickBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    fileInput.click();
  });
  dropzone.addEventListener('click', () => fileInput.click());
  addMoreBtn.addEventListener('click', () => fileInput.click());

  fileInput.addEventListener('change', () => {
    if (fileInput.files && fileInput.files.length > 0) {
      enqueueFiles(fileInput.files);
    }
    fileInput.value = '';
  });

  dropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropzone.classList.add('dragover');
  });
  dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
  dropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropzone.classList.remove('dragover');
    if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
      enqueueFiles(e.dataTransfer.files);
    }
  });

  clearDoneBtn.addEventListener('click', () => {
    for (let i = queue.length - 1; i >= 0; i--) {
      if (queue[i].status !== 'waiting' && queue[i].status !== 'running') {
        queue.splice(i, 1);
      }
    }
    renderQueue();
  });
}
