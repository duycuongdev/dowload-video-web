import { sharpenVideoOnServer } from '../api';

type SharpenMode = '1080p' | '2k' | '4k';
type MediaKind = 'image' | 'video' | null;
type QueueStatus = 'waiting' | 'running' | 'done' | 'skipped' | 'error' | 'cancelled';

interface ModeConfig {
  id: SharpenMode;
  label: string;
  targetMaxEdge: number;
  sharpenAmount: number;
}

interface SharpenQueueItem {
  id: string;
  file: File;
  mode: SharpenMode;
  kind: 'image' | 'video';
  status: QueueStatus;
  statusText: string;
  controller?: AbortController;
}

const MAX_VIDEO_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB

const MODES: ModeConfig[] = [
  { id: '1080p', label: '1080', targetMaxEdge: 1920, sharpenAmount: 0.7 },
  { id: '2k', label: '2K', targetMaxEdge: 2560, sharpenAmount: 1.05 },
  { id: '4k', label: '4K', targetMaxEdge: 3840, sharpenAmount: 1.35 },
];

export function mountImageSharpener(root: HTMLElement): void {
  root.innerHTML = `
    <section class="page-header">
      <h1 class="page-title">Làm Nét</h1>
      <p class="page-subtitle">Nâng cấp độ phân giải và làm nét ảnh, video theo chuẩn 1080p, 2K, 4K (hỗ trợ chọn nhiều file cùng lúc).</p>
    </section>

    <div class="sharpen-stack">
      <div class="card dropzone-card">
        <input type="file" id="file-input" accept="image/*,video/*" multiple class="hidden" />
        <div id="dropzone" class="dropzone">
          <div class="dropzone-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
              <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
              <circle cx="8.5" cy="8.5" r="1.5"></circle>
              <polyline points="21 15 16 10 5 21"></polyline>
            </svg>
          </div>
          <div class="dropzone-title">Chọn hoặc kéo thả ảnh / video vào đây</div>
          <div class="dropzone-sub">Chọn 1 file để xem trước · Chọn nhiều file để tự chạy hàng đợi<span class="desktop-only"> · Dán ảnh bằng <kbd>Ctrl+V</kbd></span></div>
          <div class="dropzone-actions">
            <button type="button" id="pick-file-btn" class="btn btn-primary">Chọn ảnh / video</button>
            <button type="button" id="sample-btn" class="btn btn-secondary">Thử ảnh mẫu</button>
          </div>
        </div>

        <div id="preview-stage" class="preview-stage hidden">
          <div class="preview-toolbar">
            <span id="preview-info" class="preview-info"></span>
            <div style="display:flex; gap:8px;">
              <button type="button" id="compare-btn" class="btn btn-secondary quality-btn">Giữ để xem ảnh gốc</button>
              <button type="button" id="change-img-btn" class="btn btn-secondary quality-btn">Chọn / thêm file</button>
            </div>
          </div>
          <div class="canvas-wrap">
            <canvas id="output-canvas"></canvas>
          </div>
          <div id="video-progress-row" class="status-row hidden" style="margin-top:0; justify-content:space-between;">
            <div style="display:flex; align-items:center; gap:10px;">
              <div class="spinner"></div>
              <span id="video-progress-text">Đang tải lên video... 0%</span>
            </div>
            <button type="button" id="cancel-video-btn" class="btn btn-secondary quality-btn">Hủy</button>
          </div>
          <div id="sharpen-error" class="error-box hidden" style="margin-top:0;"></div>
        </div>
      </div>

      <div class="card sharpen-bar">
        <div class="quality-bar-left">
          <span class="quality-bar-label">CHẾ ĐỘ CHẤT LƯỢNG</span>
          <div class="mode-pills" id="mode-grid">
            ${MODES.map(
              (m, i) => `
              <button type="button" class="mode-pill${i === 0 ? ' active' : ''}" data-mode="${m.id}">
                ${m.label}
              </button>`
            ).join('')}
          </div>
        </div>

        <button type="button" id="download-img-btn" class="btn btn-primary" disabled>
          Tải Ảnh Đã Làm Nét
        </button>
      </div>

      <div id="sharpen-queue-card" class="card queue-card hidden">
        <div class="queue-header">
          <span class="queue-title" id="sharpen-queue-title">Hàng đợi làm nét (0)</span>
          <div style="display:flex; gap:6px;">
            <button type="button" id="sharpen-add-more-btn" class="btn btn-secondary quality-btn">Thêm file</button>
            <button type="button" id="sharpen-clear-done-btn" class="btn btn-secondary quality-btn">Xóa mục đã xong</button>
          </div>
        </div>
        <div id="sharpen-queue-list" class="queue-list"></div>
      </div>
    </div>
  `;

  const modeGrid = root.querySelector<HTMLDivElement>('#mode-grid')!;
  const downloadBtn = root.querySelector<HTMLButtonElement>('#download-img-btn')!;
  const fileInput = root.querySelector<HTMLInputElement>('#file-input')!;
  const pickFileBtn = root.querySelector<HTMLButtonElement>('#pick-file-btn')!;
  const sampleBtn = root.querySelector<HTMLButtonElement>('#sample-btn')!;
  const dropzone = root.querySelector<HTMLDivElement>('#dropzone')!;
  const previewStage = root.querySelector<HTMLDivElement>('#preview-stage')!;
  const previewInfo = root.querySelector<HTMLSpanElement>('#preview-info')!;
  const compareBtn = root.querySelector<HTMLButtonElement>('#compare-btn')!;
  const changeImgBtn = root.querySelector<HTMLButtonElement>('#change-img-btn')!;
  const videoProgressRow = root.querySelector<HTMLDivElement>('#video-progress-row')!;
  const videoProgressText = root.querySelector<HTMLSpanElement>('#video-progress-text')!;
  const cancelVideoBtn = root.querySelector<HTMLButtonElement>('#cancel-video-btn')!;
  const errorBox = root.querySelector<HTMLDivElement>('#sharpen-error')!;
  const queueCard = root.querySelector<HTMLDivElement>('#sharpen-queue-card')!;
  const queueTitle = root.querySelector<HTMLSpanElement>('#sharpen-queue-title')!;
  const queueList = root.querySelector<HTMLDivElement>('#sharpen-queue-list')!;
  const addMoreBtn = root.querySelector<HTMLButtonElement>('#sharpen-add-more-btn')!;
  const clearDoneBtn = root.querySelector<HTMLButtonElement>('#sharpen-clear-done-btn')!;
  const canvas = root.querySelector<HTMLCanvasElement>('#output-canvas')!;
  const ctx = canvas.getContext('2d')!;

  let currentMode: SharpenMode = '1080p';
  let mediaKind: MediaKind = null;
  let sourceImage: HTMLImageElement | null = null;
  let sourceVideoFile: File | null = null;
  let sourceVideoUrl: string | null = null;
  let sourceVideoEl: HTMLVideoElement | null = null;
  let scaledOriginalData: ImageData | null = null;
  let processedImageData: ImageData | null = null;
  let originalFileName = 'media';
  let isProcessingVideo = false;
  let activeAbort: AbortController | null = null;

  const queue: SharpenQueueItem[] = [];
  let isProcessingQueue = false;

  const showError = (msg: string): void => {
    errorBox.textContent = msg;
    errorBox.classList.remove('hidden');
  };

  const hideError = (): void => {
    errorBox.classList.add('hidden');
  };

  const cleanupVideo = (): void => {
    activeAbort?.abort();
    activeAbort = null;
    if (sourceVideoEl) {
      sourceVideoEl.pause();
      sourceVideoEl.removeAttribute('src');
      sourceVideoEl.load();
      sourceVideoEl = null;
    }
    if (sourceVideoUrl) {
      URL.revokeObjectURL(sourceVideoUrl);
      sourceVideoUrl = null;
    }
    sourceVideoFile = null;
    videoProgressRow.classList.add('hidden');
    isProcessingVideo = false;
  };

  const getModeConfig = (id: SharpenMode): ModeConfig => MODES.find((m) => m.id === id) || MODES[0];
  const getActiveMode = (): ModeConfig => getModeConfig(currentMode);

  const calcOutputSize = (origW: number, origH: number, modeCfg: ModeConfig): { outW: number; outH: number; scale: number } => {
    const maxOrig = Math.max(origW, origH);
    const scale = maxOrig < modeCfg.targetMaxEdge ? modeCfg.targetMaxEdge / maxOrig : 1;
    const outW = Math.round((origW * scale) / 2) * 2;
    const outH = Math.round((origH * scale) / 2) * 2;
    return { outW, outH, scale };
  };

  const renderQueue = (): void => {
    if (queue.length === 0) {
      queueCard.classList.add('hidden');
      return;
    }
    queueCard.classList.remove('hidden');
    const pending = queue.filter((i) => i.status === 'waiting' || i.status === 'running').length;
    queueTitle.textContent = `Hàng đợi làm nét (${pending > 0 ? `${pending} đang xử lý / ` : ''}${queue.length})`;

    queueList.replaceChildren(
      ...queue.map((item) => {
        const row = document.createElement('div');
        row.className = 'queue-item';

        const main = document.createElement('div');
        main.className = 'queue-item-main';

        const name = document.createElement('div');
        name.className = 'queue-item-name';
        const kindLabel = item.kind === 'video' ? 'Video' : 'Ảnh';
        name.textContent = `${kindLabel} (${getModeConfig(item.mode).label}) · ${item.file.name}`;

        const status = document.createElement('div');
        const statusCls = item.status === 'skipped' ? '' : item.status;
        status.className = `queue-item-status ${statusCls}`;
        status.textContent = item.statusText;

        main.append(name, status);

        const actions = document.createElement('div');
        actions.className = 'queue-item-actions';

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn btn-secondary quality-btn';
        if (item.status === 'running' && item.kind === 'video') {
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

  const enqueueFiles = (files: File[]): void => {
    const valid = files.filter((f) => f.type.startsWith('image/') || f.type.startsWith('video/'));
    if (valid.length === 0) return;

    valid.forEach((file) => {
      queue.push({
        id: crypto.randomUUID(),
        file,
        mode: currentMode,
        kind: file.type.startsWith('video/') ? 'video' : 'image',
        status: 'waiting',
        statusText: 'Đang chờ trong hàng đợi...',
      });
    });
    renderQueue();
    void processNextInQueue();
  };

  const getVideoDimensions = (file: File): Promise<{ w: number; h: number }> =>
    new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const v = document.createElement('video');
      v.preload = 'metadata';
      v.onloadedmetadata = () => {
        const res = { w: v.videoWidth || 0, h: v.videoHeight || 0 };
        URL.revokeObjectURL(url);
        resolve(res);
      };
      v.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('Không đọc được thông tin video'));
      };
      v.src = url;
    });

  const sharpenImageFile = (file: File, mode: SharpenMode): Promise<void> =>
    new Promise((resolve, reject) => {
      const modeCfg = getModeConfig(mode);
      const baseName = file.name.replace(/\.[^.]+$/, '') || 'image';
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Không đọc được file ảnh'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Ảnh không hợp lệ'));
        img.onload = () => {
          const { outW, outH } = calcOutputSize(img.naturalWidth, img.naturalHeight, modeCfg);
          const off = document.createElement('canvas');
          off.width = outW;
          off.height = outH;
          const octx = off.getContext('2d')!;
          octx.imageSmoothingEnabled = true;
          octx.imageSmoothingQuality = 'high';
          octx.drawImage(img, 0, 0, outW, outH);
          const outData = processImage(octx.getImageData(0, 0, outW, outH), mode, modeCfg.sharpenAmount);
          octx.putImageData(outData, 0, 0);

          const link = document.createElement('a');
          link.download = `${baseName}_${mode}.png`;
          link.href = off.toDataURL('image/png');
          link.click();
          resolve();
        };
        img.src = reader.result as string;
      };
      reader.readAsDataURL(file);
    });

  const processNextInQueue = async (): Promise<void> => {
    if (isProcessingQueue) return;
    const next = queue.find((i) => i.status === 'waiting');
    if (!next) return;

    isProcessingQueue = true;
    next.status = 'running';
    next.statusText = 'Đang xử lý...';
    renderQueue();

    const modeCfg = getModeConfig(next.mode);
    const baseName = next.file.name.replace(/\.[^.]+$/, '') || 'media';

    try {
      if (next.kind === 'image') {
        await sharpenImageFile(next.file, next.mode);
        next.status = 'done';
        next.statusText = 'Hoàn tất & đã tải về ✓';
      } else {
        if (next.file.size > MAX_VIDEO_SIZE_BYTES) {
          next.status = 'error';
          next.statusText = `Vượt quá giới hạn 50 MB (${(next.file.size / 1048576).toFixed(1)} MB)`;
          return;
        }
        try {
          const { w, h } = await getVideoDimensions(next.file);
          if (w > 0 && h > 0 && Math.max(w, h) >= modeCfg.targetMaxEdge) {
            next.status = 'skipped';
            next.statusText = `Bỏ qua: đã đạt chuẩn ${modeCfg.label} (${w}×${h} px)`;
            return;
          }
        } catch {
          // continue and let ffmpeg validate
        }

        const controller = new AbortController();
        next.controller = controller;
        next.statusText = 'Đang tải video lên server... 0%';
        renderQueue();

        const blob = await sharpenVideoOnServer(
          next.file,
          next.mode,
          (pct) => {
            if (next.status !== 'running') return;
            next.statusText = pct < 100
              ? `Đang tải lên server... ${pct}%`
              : 'Đang làm nét bằng ffmpeg...';
            renderQueue();
          },
          controller.signal
        );

        const blobUrl = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.download = `${baseName}_${next.mode}.mp4`;
        link.href = blobUrl;
        link.click();
        setTimeout(() => URL.revokeObjectURL(blobUrl), 15000);

        next.status = 'done';
        next.statusText = 'Hoàn tất & đã tải về ✓';
      }
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') {
        next.status = 'cancelled';
        next.statusText = 'Đã hủy';
      } else {
        next.status = 'error';
        next.statusText = err instanceof Error ? err.message : 'Xử lý thất bại';
      }
    } finally {
      next.controller = undefined;
      isProcessingQueue = false;
      renderQueue();
      void processNextInQueue();
    }
  };

  addMoreBtn.addEventListener('click', () => fileInput.click());
  clearDoneBtn.addEventListener('click', () => {
    for (let i = queue.length - 1; i >= 0; i--) {
      if (queue[i].status !== 'waiting' && queue[i].status !== 'running') {
        queue.splice(i, 1);
      }
    }
    renderQueue();
  });

  const setLoadedImage = (img: HTMLImageElement, name: string): void => {
    cleanupVideo();
    hideError();
    mediaKind = 'image';
    originalFileName = name;
    sourceImage = img;
    compareBtn.classList.remove('hidden');
    dropzone.classList.add('hidden');
    previewStage.classList.remove('hidden');
    downloadBtn.textContent = 'Tải Ảnh Đã Làm Nét';
    downloadBtn.disabled = false;
    applyImageSharpen();
  };

  const setLoadedVideo = (file: File): void => {
    cleanupVideo();
    hideError();
    mediaKind = 'video';
    sourceImage = null;
    sourceVideoFile = file;
    originalFileName = file.name.replace(/\.[^.]+$/, '') || 'video';
    sourceVideoUrl = URL.createObjectURL(file);

    const video = document.createElement('video');
    video.src = sourceVideoUrl;
    video.playsInline = true;
    video.preload = 'auto';
    sourceVideoEl = video;

    video.addEventListener('loadeddata', () => {
      video.currentTime = Math.min(0.1, video.duration || 0);
    }, { once: true });

    video.addEventListener('seeked', () => {
      if (isProcessingVideo) return;
      renderVideoFramePreview(video);
    }, { once: true });

    compareBtn.classList.add('hidden');
    dropzone.classList.add('hidden');
    previewStage.classList.remove('hidden');
    downloadBtn.textContent = 'Làm Nét & Tải Video';
    downloadBtn.disabled = file.size > MAX_VIDEO_SIZE_BYTES;
    if (file.size > MAX_VIDEO_SIZE_BYTES) {
      showError(`Video nặng ${(file.size / 1048576).toFixed(1)} MB — vượt quá giới hạn 50 MB để xử lý trên server.`);
    }
  };

  const handleFilesSelected = (fileList: FileList | File[]): void => {
    const files = Array.from(fileList).filter((f) => f.type.startsWith('image/') || f.type.startsWith('video/'));
    if (files.length === 0) return;

    // Multiple files (or queue already active) -> queue them all sequentially; single file -> show instant preview
    if (files.length > 1 || queue.length > 0) {
      enqueueFiles(files);
      return;
    }

    const file = files[0];
    if (file.type.startsWith('video/')) {
      setLoadedVideo(file);
      return;
    }
    const baseName = file.name.replace(/\.[^.]+$/, '') || 'image';
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => setLoadedImage(img, baseName);
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  };

  const loadSampleImage = (): void => {
    const sampleCanvas = document.createElement('canvas');
    sampleCanvas.width = 800;
    sampleCanvas.height = 500;
    const sctx = sampleCanvas.getContext('2d')!;
    const grad = sctx.createLinearGradient(0, 0, 800, 500);
    grad.addColorStop(0, '#e8dfd3');
    grad.addColorStop(1, '#c9b8a3');
    sctx.fillStyle = grad;
    sctx.fillRect(0, 0, 800, 500);

    sctx.fillStyle = '#9a3412';
    sctx.beginPath();
    sctx.arc(400, 230, 95, 0, Math.PI * 2);
    sctx.fill();

    sctx.fillStyle = '#1c1917';
    sctx.font = 'bold 34px sans-serif';
    sctx.textAlign = 'center';
    sctx.fillText('VideoSave Sample 800×500', 400, 390);

    const img = new Image();
    img.onload = () => setLoadedImage(img, 'sample');
    img.src = sampleCanvas.toDataURL('image/png');
  };

  const applyImageSharpen = (): void => {
    if (!sourceImage) return;
    const modeCfg = getActiveMode();
    const origW = sourceImage.naturalWidth;
    const origH = sourceImage.naturalHeight;
    const { outW, outH, scale } = calcOutputSize(origW, origH, modeCfg);

    canvas.width = outW;
    canvas.height = outH;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(sourceImage, 0, 0, outW, outH);

    scaledOriginalData = ctx.getImageData(0, 0, outW, outH);
    previewInfo.textContent =
      scale > 1
        ? `Gốc: ${origW}×${origH} → Xuất: ${outW}×${outH} px (${modeCfg.label})`
        : `${outW}×${outH} px (${modeCfg.label})`;

    processedImageData = processImage(scaledOriginalData, currentMode, modeCfg.sharpenAmount);
    ctx.putImageData(processedImageData, 0, 0);
  };

  const renderVideoFramePreview = (video: HTMLVideoElement): void => {
    const modeCfg = getActiveMode();
    const origW = video.videoWidth || 1280;
    const origH = video.videoHeight || 720;
    const { outW, outH } = calcOutputSize(origW, origH, modeCfg);

    const previewMax = 1280;
    const pScale = Math.max(origW, origH) > previewMax ? previewMax / Math.max(origW, origH) : 1;
    canvas.width = Math.round(origW * pScale);
    canvas.height = Math.round(origH * pScale);
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const dur = Number.isFinite(video.duration) ? `${Math.round(video.duration)}s · ` : '';
    const sizeMb = sourceVideoFile ? `${(sourceVideoFile.size / 1048576).toFixed(1)} MB · ` : '';
    const alreadyAtTarget = Math.max(origW, origH) >= modeCfg.targetMaxEdge;

    if (sourceVideoFile && sourceVideoFile.size > MAX_VIDEO_SIZE_BYTES) {
      previewInfo.textContent = `Video ${dur}${sizeMb}${origW}×${origH} px`;
      downloadBtn.disabled = true;
      showError(`Video nặng ${(sourceVideoFile.size / 1048576).toFixed(1)} MB — vượt quá giới hạn 50 MB để xử lý trên server.`);
      return;
    }

    if (alreadyAtTarget) {
      previewInfo.textContent = `Video ${dur}${sizeMb}${origW}×${origH} px (Đã đạt chuẩn ${modeCfg.label})`;
      downloadBtn.disabled = true;
      showError(`Video gốc đã đạt hoặc vượt chuẩn ${modeCfg.label} (${origW}×${origH} px), không cần nâng cấp thêm. Hãy chọn chế độ cao hơn.`);
      return;
    }

    hideError();
    downloadBtn.disabled = false;
    previewInfo.textContent = `Video ${dur}${sizeMb}Gốc: ${origW}×${origH} → Xuất: ${outW}×${outH} px (${modeCfg.label})`;
  };

  const processAndDownloadVideo = async (): Promise<void> => {
    if (!sourceVideoFile || isProcessingVideo) return;
    if (sourceVideoFile.size > MAX_VIDEO_SIZE_BYTES) {
      showError('Video vượt quá giới hạn 50 MB.');
      return;
    }
    if (sourceVideoEl) {
      const modeCfg = getActiveMode();
      const origW = sourceVideoEl.videoWidth || 0;
      const origH = sourceVideoEl.videoHeight || 0;
      if (Math.max(origW, origH) >= modeCfg.targetMaxEdge) {
        showError(`Video gốc đã đạt hoặc vượt chuẩn ${modeCfg.label} (${origW}×${origH} px), không cần nâng cấp thêm.`);
        return;
      }
    }

    hideError();
    isProcessingVideo = true;
    downloadBtn.disabled = true;
    downloadBtn.textContent = 'Đang xử lý...';
    videoProgressRow.classList.remove('hidden');
    videoProgressText.textContent = 'Đang tải video lên server... 0%';

    const controller = new AbortController();
    activeAbort = controller;

    try {
      const blob = await sharpenVideoOnServer(
        sourceVideoFile,
        currentMode,
        (pct) => {
          videoProgressText.textContent =
            pct < 100
              ? `Đang tải video lên server... ${pct}%`
              : 'Đang làm nét bằng ffmpeg (vui lòng chờ)...';
        },
        controller.signal
      );

      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.download = `${originalFileName}_${currentMode}.mp4`;
      link.href = blobUrl;
      link.click();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 15000);
    } catch (err) {
      if ((err as { name?: string })?.name !== 'AbortError') {
        showError(err instanceof Error ? err.message : 'Xử lý video thất bại. Vui lòng thử lại.');
      }
    } finally {
      activeAbort = null;
      isProcessingVideo = false;
      videoProgressRow.classList.add('hidden');
      downloadBtn.disabled = false;
      downloadBtn.textContent = 'Làm Nét & Tải Video';
    }
  };

  modeGrid.addEventListener('click', (e) => {
    if (isProcessingVideo) return;
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('.mode-pill');
    if (!btn) return;
    modeGrid.querySelectorAll('.mode-pill').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    currentMode = btn.dataset.mode as SharpenMode;
    if (mediaKind === 'image') applyImageSharpen();
    else if (mediaKind === 'video' && sourceVideoEl) renderVideoFramePreview(sourceVideoEl);
  });

  cancelVideoBtn.addEventListener('click', () => {
    activeAbort?.abort();
  });

  pickFileBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    fileInput.click();
  });

  sampleBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    loadSampleImage();
  });

  dropzone.addEventListener('click', () => fileInput.click());
  changeImgBtn.addEventListener('click', () => {
    if (!isProcessingVideo) fileInput.click();
  });

  fileInput.addEventListener('change', () => {
    if (fileInput.files && fileInput.files.length > 0) {
      handleFilesSelected(fileInput.files);
    }
    fileInput.value = '';
  });

  dropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropzone.classList.add('dragover');
  });

  dropzone.addEventListener('dragleave', () => {
    dropzone.classList.remove('dragover');
  });

  dropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropzone.classList.remove('dragover');
    if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
      handleFilesSelected(e.dataTransfer.files);
    }
  });

  window.addEventListener('paste', (e) => {
    if (!root.contains(dropzone) || isProcessingVideo) return;
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) handleFilesSelected([file]);
        break;
      }
    }
  });

  const showOriginal = (): void => {
    if (mediaKind === 'image' && scaledOriginalData) ctx.putImageData(scaledOriginalData, 0, 0);
  };

  const showProcessed = (): void => {
    if (mediaKind === 'image' && processedImageData) ctx.putImageData(processedImageData, 0, 0);
  };

  compareBtn.addEventListener('mousedown', showOriginal);
  compareBtn.addEventListener('mouseup', showProcessed);
  compareBtn.addEventListener('mouseleave', showProcessed);
  compareBtn.addEventListener('touchstart', (e) => {
    e.preventDefault();
    showOriginal();
  });
  compareBtn.addEventListener('touchend', showProcessed);

  downloadBtn.addEventListener('click', () => {
    if (mediaKind === 'video') {
      void processAndDownloadVideo();
      return;
    }
    if (!processedImageData) return;
    const link = document.createElement('a');
    link.download = `${originalFileName}_${currentMode}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  });
}

function processImage(source: ImageData, mode: SharpenMode, amount: number): ImageData {
  const { width, height, data } = source;
  const base = mode === '4k' ? boxBlur3x3(data, width, height, 0.35) : data;
  const output = new Uint8ClampedArray(data.length);
  const blurred = boxBlur3x3(base, width, height, 1);

  for (let i = 0; i < data.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      const orig = base[i + c];
      const diff = orig - blurred[i + c];
      let val = orig + diff * amount;

      if (mode === '2k' || mode === '4k') {
        val = (val - 128) * (1 + Math.min(amount, 1.5) * 0.05) + 128;
      }

      output[i + c] = val < 0 ? 0 : val > 255 ? 255 : val;
    }
    output[i + 3] = data[i + 3];
  }

  return new ImageData(output, width, height);
}

function boxBlur3x3(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  blend: number
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(data.length);
  for (let y = 0; y < height; y++) {
    const y0 = y > 0 ? y - 1 : 0;
    const y2 = y < height - 1 ? y + 1 : height - 1;
    for (let x = 0; x < width; x++) {
      const x0 = x > 0 ? x - 1 : 0;
      const x2 = x < width - 1 ? x + 1 : width - 1;

      const idx = (y * width + x) * 4;
      for (let c = 0; c < 3; c++) {
        const sum =
          data[(y0 * width + x0) * 4 + c] +
          data[(y0 * width + x) * 4 + c] +
          data[(y0 * width + x2) * 4 + c] +
          data[(y * width + x0) * 4 + c] +
          data[idx + c] +
          data[(y * width + x2) * 4 + c] +
          data[(y2 * width + x0) * 4 + c] +
          data[(y2 * width + x) * 4 + c] +
          data[(y2 * width + x2) * 4 + c];

        const avg = sum / 9;
        out[idx + c] = data[idx + c] * (1 - blend) + avg * blend;
      }
      out[idx + 3] = data[idx + 3];
    }
  }
  return out;
}
