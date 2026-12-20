type SharpenMode = '1080p' | '2k' | '4k';
type MediaKind = 'image' | 'video' | null;

interface ModeConfig {
  id: SharpenMode;
  label: string;
  targetMaxEdge: number;
  sharpenAmount: number;
  videoContrast: number;
  videoSaturate: number;
  videoBitrate: number;
}

const MODES: ModeConfig[] = [
  { id: '1080p', label: '1080', targetMaxEdge: 1920, sharpenAmount: 0.7, videoContrast: 1.07, videoSaturate: 1.04, videoBitrate: 4_500_000 },
  { id: '2k', label: '2K', targetMaxEdge: 2560, sharpenAmount: 1.05, videoContrast: 1.12, videoSaturate: 1.07, videoBitrate: 7_500_000 },
  { id: '4k', label: '4K', targetMaxEdge: 3840, sharpenAmount: 1.35, videoContrast: 1.16, videoSaturate: 1.09, videoBitrate: 12_000_000 },
];

export function mountImageSharpener(root: HTMLElement): void {
  root.innerHTML = `
    <section class="page-header">
      <h1 class="page-title">Làm Nét</h1>
      <p class="page-subtitle">Nâng cấp độ phân giải và làm nét ảnh, video theo chuẩn 1080p, 2K, 4K trực tiếp trên trình duyệt.</p>
    </section>

    <div class="sharpen-stack">
      <div class="card dropzone-card">
        <input type="file" id="file-input" accept="image/*,video/*" class="hidden" />
        <div id="dropzone" class="dropzone">
          <div class="dropzone-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
              <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
              <circle cx="8.5" cy="8.5" r="1.5"></circle>
              <polyline points="21 15 16 10 5 21"></polyline>
            </svg>
          </div>
          <div class="dropzone-title">Chọn hoặc kéo thả ảnh / video vào đây</div>
          <div class="dropzone-sub">Hỗ trợ PNG, JPG, WebP, MP4, WebM, MOV<span class="desktop-only"> · Có thể dán ảnh bằng <kbd>Ctrl+V</kbd></span></div>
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
              <button type="button" id="change-img-btn" class="btn btn-secondary quality-btn">Đổi file khác</button>
            </div>
          </div>
          <div class="canvas-wrap">
            <canvas id="output-canvas"></canvas>
          </div>
          <div id="video-progress-row" class="status-row hidden" style="margin-top:0; justify-content:space-between;">
            <div style="display:flex; align-items:center; gap:10px;">
              <div class="spinner"></div>
              <span id="video-progress-text">Đang xử lý video... 0%</span>
            </div>
            <button type="button" id="cancel-video-btn" class="btn btn-secondary quality-btn">Hủy</button>
          </div>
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
  const canvas = root.querySelector<HTMLCanvasElement>('#output-canvas')!;
  const ctx = canvas.getContext('2d')!; // GPU-accelerated context for smooth 2K/4K video

  let currentMode: SharpenMode = '1080p';
  let mediaKind: MediaKind = null;
  let sourceImage: HTMLImageElement | null = null;
  let sourceVideoUrl: string | null = null;
  let sourceVideoEl: HTMLVideoElement | null = null;
  let scaledOriginalData: ImageData | null = null;
  let processedImageData: ImageData | null = null;
  let originalFileName = 'media';
  let isProcessingVideo = false;
  let cancelRequested = false;

  const cleanupVideo = (): void => {
    cancelRequested = true;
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
    videoProgressRow.classList.add('hidden');
    isProcessingVideo = false;
  };

  const getActiveMode = (): ModeConfig => MODES.find((m) => m.id === currentMode) || MODES[0];

  const setLoadedImage = (img: HTMLImageElement, name: string): void => {
    cleanupVideo();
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
    mediaKind = 'video';
    sourceImage = null;
    originalFileName = file.name.replace(/\.[^.]+$/, '') || 'video';
    sourceVideoUrl = URL.createObjectURL(file);

    const video = document.createElement('video');
    video.src = sourceVideoUrl;
    video.playsInline = true;
    video.preload = 'auto';
    video.crossOrigin = 'anonymous';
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
    downloadBtn.disabled = false;
  };

  const loadFile = (file: File): void => {
    if (file.type.startsWith('video/')) {
      setLoadedVideo(file);
      return;
    }
    if (!file.type.startsWith('image/')) return;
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

  const calcOutputSize = (origW: number, origH: number, modeCfg: ModeConfig): { outW: number; outH: number; scale: number } => {
    const maxOrig = Math.max(origW, origH);
    const scale = maxOrig < modeCfg.targetMaxEdge ? modeCfg.targetMaxEdge / maxOrig : 1;
    // Keep even dimensions for video encoders
    const outW = Math.round((origW * scale) / 2) * 2;
    const outH = Math.round((origH * scale) / 2) * 2;
    return { outW, outH, scale };
  };

  const applyImageSharpen = (): void => {
    if (!sourceImage) return;
    const modeCfg = getActiveMode();
    const origW = sourceImage.naturalWidth;
    const origH = sourceImage.naturalHeight;
    const { outW, outH, scale } = calcOutputSize(origW, origH, modeCfg);

    canvas.width = outW;
    canvas.height = outH;
    ctx.filter = 'none';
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
    const { outW, outH, scale } = calcOutputSize(origW, origH, modeCfg);

    canvas.width = outW;
    canvas.height = outH;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.filter = `contrast(${modeCfg.videoContrast}) saturate(${modeCfg.videoSaturate})`;
    ctx.drawImage(video, 0, 0, outW, outH);
    ctx.filter = 'none';

    const dur = Number.isFinite(video.duration) ? `${Math.round(video.duration)}s · ` : '';
    previewInfo.textContent =
      scale > 1
        ? `Video ${dur}Gốc: ${origW}×${origH} → Xuất: ${outW}×${outH} px (${modeCfg.label})`
        : `Video ${dur}${outW}×${outH} px (${modeCfg.label})`;
  };

  const processAndDownloadVideo = async (): Promise<void> => {
    if (!sourceVideoEl || isProcessingVideo) return;
    if (typeof MediaRecorder === 'undefined') {
      previewInfo.textContent = 'Trình duyệt này chưa hỗ trợ xuất video trực tiếp.';
      return;
    }

    const video = sourceVideoEl;
    const modeCfg = getActiveMode();
    const origW = video.videoWidth || 1280;
    const origH = video.videoHeight || 720;
    const { outW, outH } = calcOutputSize(origW, origH, modeCfg);

    canvas.width = outW;
    canvas.height = outH;

    isProcessingVideo = true;
    cancelRequested = false;
    downloadBtn.disabled = true;
    downloadBtn.textContent = 'Đang xử lý...';
    videoProgressRow.classList.remove('hidden');
    videoProgressText.textContent = 'Đang xử lý video... 0%';

    // Wait for seek to 0 to complete BEFORE creating captureStream / starting recorder
    video.pause();
    video.currentTime = 0;
    await new Promise<void>((resolve) => {
      if (video.currentTime === 0 && video.readyState >= 2) {
        resolve();
        return;
      }
      const onReady = (): void => {
        video.removeEventListener('seeked', onReady);
        video.removeEventListener('canplay', onReady);
        resolve();
      };
      video.addEventListener('seeked', onReady, { once: true });
      video.addEventListener('canplay', onReady, { once: true });
    });

    // Prefer hardware-accelerated H.264 High Profile (Level 5.0/5.1) before software VP9/VP8
    const preferredTypes = [
      'video/mp4;codecs=avc1.640033,mp4a.40.2',
      'video/mp4;codecs=avc1.640032,mp4a.40.2',
      'video/webm;codecs=vp8,opus',
      'video/webm;codecs=vp9,opus',
      'video/mp4',
      'video/webm',
    ];
    const mimeType = preferredTypes.find((t) => MediaRecorder.isTypeSupported(t)) || '';
    const ext = mimeType.includes('mp4') ? 'mp4' : 'webm';
    const targetFps = modeCfg.id === '4k' ? 24 : 30;
    const minFrameMs = 1000 / targetFps;

    // captureStream(0) + manual requestFrame() prevents duplicate frames and encoder flooding on 120/144Hz monitors
    const canvasStream = (canvas as HTMLCanvasElement & { captureStream(fps?: number): MediaStream }).captureStream(0);
    const canvasTrack = canvasStream.getVideoTracks()[0] as MediaStreamTrack & { requestFrame?: () => void };

    const videoCapture = (video as HTMLVideoElement & { captureStream?(): MediaStream }).captureStream?.();
    if (videoCapture) {
      videoCapture.getAudioTracks().forEach((track) => canvasStream.addTrack(track));
    }

    const chunks: Blob[] = [];
    const recorder = new MediaRecorder(canvasStream, {
      ...(mimeType ? { mimeType } : {}),
      videoBitsPerSecond: modeCfg.videoBitrate,
    });
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };

    const donePromise = new Promise<void>((resolve) => {
      recorder.onstop = () => resolve();
    });

    // Configure canvas once before loop (avoid per-frame pipeline flush)
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'medium';
    ctx.filter = `contrast(${modeCfg.videoContrast}) saturate(${modeCfg.videoSaturate})`;

    let stopped = false;
    let rafId = 0;
    let vfcId = 0;
    let lastDrawTime = 0;

    const pushFrame = (now: number): void => {
      if (stopped || cancelRequested) return;
      if (now - lastDrawTime >= minFrameMs) {
        lastDrawTime = now;
        ctx.drawImage(video, 0, 0, outW, outH);
        canvasTrack?.requestFrame?.();
        if (video.duration > 0) {
          const pct = Math.min(99, Math.round((video.currentTime / video.duration) * 100));
          videoProgressText.textContent = `Đang xử lý video... ${pct}%`;
        }
      }
    };

    const rvfcVideo = video as HTMLVideoElement & {
      requestVideoFrameCallback?: (cb: (now: number) => void) => number;
      cancelVideoFrameCallback?: (id: number) => void;
    };

    const scheduleNextFrame = (): void => {
      if (stopped || cancelRequested || video.ended) return;
      if (typeof rvfcVideo.requestVideoFrameCallback === 'function') {
        vfcId = rvfcVideo.requestVideoFrameCallback((now) => {
          pushFrame(now);
          scheduleNextFrame();
        });
      } else {
        rafId = requestAnimationFrame((now) => {
          pushFrame(now);
          scheduleNextFrame();
        });
      }
    };

    // Draw frame 0 and start recorder without a short timeslice to avoid muxer stalls
    ctx.drawImage(video, 0, 0, outW, outH);
    recorder.start();
    canvasTrack?.requestFrame?.();

    const endPromise = new Promise<void>((resolve) => {
      const onEnded = (): void => resolve();
      const onCancelCheck = window.setInterval(() => {
        if (cancelRequested || video.ended) {
          window.clearInterval(onCancelCheck);
          video.removeEventListener('ended', onEnded);
          resolve();
        }
      }, 150);
      video.addEventListener('ended', () => {
        window.clearInterval(onCancelCheck);
        onEnded();
      }, { once: true });
    });

    video.muted = false;
    await video.play();
    scheduleNextFrame();

    await endPromise;

    stopped = true;
    if (rafId) cancelAnimationFrame(rafId);
    if (vfcId && typeof rvfcVideo.cancelVideoFrameCallback === 'function') {
      rvfcVideo.cancelVideoFrameCallback(vfcId);
    }
    ctx.filter = 'none';
    video.pause();
    if (recorder.state !== 'inactive') recorder.stop();
    await donePromise;

    videoProgressRow.classList.add('hidden');
    isProcessingVideo = false;
    downloadBtn.disabled = false;
    downloadBtn.textContent = 'Làm Nét & Tải Video';

    if (!cancelRequested && chunks.length > 0) {
      const blob = new Blob(chunks, { type: mimeType || 'video/webm' });
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.download = `${originalFileName}_${currentMode}.${ext}`;
      link.href = blobUrl;
      link.click();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 10000);
    }
    cancelRequested = false;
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
    cancelRequested = true;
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
    const file = fileInput.files?.[0];
    if (file) loadFile(file);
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
    const file = e.dataTransfer?.files?.[0];
    if (file) loadFile(file);
  });

  window.addEventListener('paste', (e) => {
    if (!root.contains(dropzone) || isProcessingVideo) return;
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) loadFile(file);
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
