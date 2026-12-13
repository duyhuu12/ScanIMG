export interface PreprocessOptions {
  removeBackground: boolean;
  maxDimension?: number;
}

export interface PreprocessedResult {
  canvas: HTMLCanvasElement;
  previewBlob: Blob;
  wasInverted: boolean;
}

async function loadImageFromBlob(source: Blob): Promise<HTMLImageElement> {
  const bitmapUrl = URL.createObjectURL(source);
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Không thể đọc dữ liệu ảnh"));
      el.src = bitmapUrl;
    });
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

/**
 * Removes uneven backgrounds, shadows, and colored textures using a fast
 * 2D integral-image adaptive threshold (Bradley-Roth method).
 * Automatically detects light-text-on-dark-background signs and normalizes
 * to crisp black-on-white for maximum Chinese OCR accuracy.
 */
export async function preprocessImageForScanning(
  source: Blob,
  options: PreprocessOptions
): Promise<PreprocessedResult> {
  const img = await loadImageFromBlob(source);
  const maxDim = options.maxDimension ?? 1600;
  const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas 2D context unavailable");

  ctx.drawImage(img, 0, 0, width, height);

  let wasInverted = false;

  if (options.removeBackground) {
    const imgData = ctx.getImageData(0, 0, width, height);
    const data = imgData.data;
    const totalPixels = width * height;

    // 1. Grayscale luminance + average brightness check
    const gray = new Uint8Array(totalPixels);
    let luminanceSum = 0;
    for (let i = 0; i < totalPixels; i++) {
      const p = i * 4;
      const lum = Math.round(
        0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]
      );
      gray[i] = lum;
      luminanceSum += lum;
    }

    const meanLum = luminanceSum / totalPixels;
    // If background is predominantly dark (e.g. blue/black street sign with white text), invert first
    if (meanLum < 110) {
      wasInverted = true;
      for (let i = 0; i < totalPixels; i++) {
        gray[i] = 255 - gray[i];
      }
    }

    // 2. Build 2D integral image for O(1) local window mean
    const integral = new Float64Array(totalPixels);
    for (let y = 0; y < height; y++) {
      let rowSum = 0;
      const rowOffset = y * width;
      for (let x = 0; x < width; x++) {
        rowSum += gray[rowOffset + x];
        integral[rowOffset + x] =
          y === 0 ? rowSum : integral[(y - 1) * width + x] + rowSum;
      }
    }

    // 3. Adaptive threshold (Bradley-Roth) to strip shadows & textured backgrounds
    const radius = Math.max(10, Math.round(Math.min(width, height) / 28));
    const thresholdRatio = 0.86; // Pixels darker than 86% of local neighborhood become foreground ink

    for (let y = 0; y < height; y++) {
      const y1 = Math.max(0, y - radius);
      const y2 = Math.min(height - 1, y + radius);
      for (let x = 0; x < width; x++) {
        const x1 = Math.max(0, x - radius);
        const x2 = Math.min(width - 1, x + radius);

        const count = (x2 - x1 + 1) * (y2 - y1 + 1);
        const sum =
          integral[y2 * width + x2] -
          (y1 > 0 ? integral[(y1 - 1) * width + x2] : 0) -
          (x1 > 0 ? integral[y2 * width + (x1 - 1)] : 0) +
          (y1 > 0 && x1 > 0 ? integral[(y1 - 1) * width + (x1 - 1)] : 0);

        const idx = y * width + x;
        const p = idx * 4;
        const isForeground = gray[idx] * count < sum * thresholdRatio;

        const outVal = isForeground ? 16 : 255;
        data[p] = outVal;
        data[p + 1] = outVal;
        data[p + 2] = outVal;
        data[p + 3] = 255;
      }
    }

    ctx.putImageData(imgData, 0, 0);
  }

  const previewBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Không thể tạo ảnh xem trước"));
    }, "image/png");
  });

  return { canvas, previewBlob, wasInverted };
}
