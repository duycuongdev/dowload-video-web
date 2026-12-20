type SharpenMode = '1080p' | '2k' | '4k';

interface ModeConfig {
  id: SharpenMode;
  label: string;
  targetMaxEdge: number;
  sharpenAmount: number;
}

const MODES: ModeConfig[] = [
  { id: '1080p', label: '1080', targetMaxEdge: 1920, sharpenAmount: 0.7 },
  { id: '2k', label: '2K', targetMaxEdge: 2560, sharpenAmount: 1.05 },
  { id: '4k', label: '4K', targetMaxEdge: 3840, sharpenAmount: 1.35 },
];

export function mountImageSharpener(root: HTMLElement): void {
  root.innerHTML = `
    <section class="page-header">
      <h1 class="page-title">Làm Nét Ảnh</h1>
      <p class="page-subtitle">Nâng cấp độ phân giải và làm nét ảnh theo chuẩn 1080p, 2K, 4K trực tiếp trên trình duyệt.</p>
    </section>

    <div class="sharpen-stack">
      <div class="card dropzone-card">
        <input type="file" id="file-input" accept="image/*" class="hidden" />
        <div id="dropzone" class="dropzone">
          <div class="dropzone-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
              <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
              <circle cx="8.5" cy="8.5" r="1.5"></circle>
              <polyline points="21 15 16 10 5 21"></polyline>
            </svg>
          </div>
          <div class="dropzone-title">Chọn hoặc kéo thả ảnh vào đây</div>
          <div class="dropzone-sub">Hỗ trợ PNG, JPG, WebP<span class="desktop-only"> · Có thể dán ảnh trực tiếp bằng <kbd>Ctrl+V</kbd></span></div>
          <div class="dropzone-actions">
            <button type="button" id="pick-file-btn" class="btn btn-primary">Chọn ảnh từ máy</button>
            <button type="button" id="sample-btn" class="btn btn-secondary">Thử ảnh mẫu</button>
          </div>
        </div>

        <div id="preview-stage" class="preview-stage hidden">
          <div class="preview-toolbar">
            <span id="preview-info" class="preview-info"></span>
            <div style="display:flex; gap:8px;">
              <button type="button" id="compare-btn" class="btn btn-secondary quality-btn">Giữ để xem ảnh gốc</button>
              <button type="button" id="change-img-btn" class="btn btn-secondary quality-btn">Đổi ảnh khác</button>
            </div>
          </div>
          <div class="canvas-wrap">
            <canvas id="output-canvas"></canvas>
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
  const canvas = root.querySelector<HTMLCanvasElement>('#output-canvas')!;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;

  let currentMode: SharpenMode = '1080p';
  let sourceImage: HTMLImageElement | null = null;
  let scaledOriginalData: ImageData | null = null;
  let processedImageData: ImageData | null = null;
  let originalFileName = 'image';

  const setLoadedImage = (img: HTMLImageElement, name: string): void => {
    originalFileName = name;
    sourceImage = img;
    dropzone.classList.add('hidden');
    previewStage.classList.remove('hidden');
    downloadBtn.disabled = false;
    applySharpen();
  };

  const loadFile = (file: File): void => {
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

  const applySharpen = (): void => {
    if (!sourceImage) return;
    const modeCfg = MODES.find((m) => m.id === currentMode) || MODES[0];

    const origW = sourceImage.naturalWidth;
    const origH = sourceImage.naturalHeight;
    const maxOrig = Math.max(origW, origH);

    const scale = maxOrig < modeCfg.targetMaxEdge ? modeCfg.targetMaxEdge / maxOrig : 1;
    const outW = Math.round(origW * scale);
    const outH = Math.round(origH * scale);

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

  modeGrid.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('.mode-pill');
    if (!btn) return;
    modeGrid.querySelectorAll('.mode-pill').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    currentMode = btn.dataset.mode as SharpenMode;
    applySharpen();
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
  changeImgBtn.addEventListener('click', () => fileInput.click());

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
    if (!root.contains(dropzone)) return;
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
    if (scaledOriginalData) ctx.putImageData(scaledOriginalData, 0, 0);
  };

  const showProcessed = (): void => {
    if (processedImageData) ctx.putImageData(processedImageData, 0, 0);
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
