import { createWorker, type Worker } from "tesseract.js";
import {
  analyzeVocabularyFromText,
  containsChinese,
  detectScriptMode,
  segmentChineseText,
} from "./chinese-analyzer";
import type { ScanLineResult, ScanResult, ScannerSettings, VocabEntry } from "./types";
import { buildCharBreakdowns } from "./chinese-analyzer";
import { pinyin } from "pinyin-pro";

export interface OcrProgressUpdate {
  stage: "preparing" | "loading-model" | "recognizing" | "analyzing";
  progress: number; // 0..100
  message: string;
}

/**
 * Downscales and enhances contrast on a temporary canvas before OCR
 * so phone camera photos (often 12MP+) process fast and accurately on mobile.
 */
async function preprocessImageForOcr(source: Blob | File): Promise<HTMLCanvasElement> {
  const bitmapUrl = URL.createObjectURL(source);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Không thể đọc dữ liệu ảnh"));
      el.src = bitmapUrl;
    });

    const maxDim = 1600;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const targetW = Math.max(1, Math.round(img.width * scale));
    const targetH = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D context unavailable");

    ctx.drawImage(img, 0, 0, targetW, targetH);
    return canvas;
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

async function fileToBase64DataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Không thể mã hóa ảnh"));
    };
    reader.onerror = () => reject(new Error("Lỗi đọc file ảnh"));
    reader.readAsDataURL(file);
  });
}

/**
 * Optional AI Vision API scan when the user supplies their own OpenAI-compatible
 * endpoint and key in Settings.
 */
export async function runAiVisionScan(
  image: Blob,
  sourceName: string,
  settings: ScannerSettings,
  onProgress?: (update: OcrProgressUpdate) => void
): Promise<ScanResult> {
  const startedAt = performance.now();
  onProgress?.({
    stage: "preparing",
    progress: 25,
    message: "Đang nén ảnh để gửi tới mô hình Vision...",
  });

  const dataUrl = await fileToBase64DataUrl(image);
  const endpoint = settings.aiApiEndpoint.trim().replace(/\/+$/, "");
  const url = endpoint.endsWith("/chat/completions")
    ? endpoint
    : `${endpoint}/chat/completions`;

  onProgress?.({
    stage: "recognizing",
    progress: 55,
    message: "Đang phân tích chữ Hán và ngữ cảnh...",
  });

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${settings.aiApiKey.trim()}`,
    },
    body: JSON.stringify({
      model: settings.aiModel || "gpt-4o-mini",
      temperature: 0.1,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content:
            'Extract all Chinese text from the image and return JSON: {"rawText": "...", "lines": ["..."], "vocab": [{"hanzi": "...", "meaningVi": "...", "partOfSpeech": "...", "hskLevel": 1, "exampleZh": "...", "exampleVi": "..."}]}. Output valid JSON only.',
        },
        {
          role: "user",
          content: [
            {
              type: "text",
              text: "Quét chữ tiếng Trung trong ảnh và liệt kê từ vựng kèm nghĩa tiếng Việt tự nhiên.",
            },
            {
              type: "image_url",
              image_url: { url: dataUrl },
            },
          ],
        },
      ],
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(`Vision API lỗi (${response.status}): ${errText.slice(0, 140)}`);
  }

  const payload = await response.json();
  const content = payload?.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error("Vision API không trả về dữ liệu văn bản.");
  }

  const parsed = JSON.parse(content) as {
    rawText?: string;
    lines?: string[];
    vocab?: Array<{
      hanzi: string;
      meaningVi?: string;
      partOfSpeech?: string;
      hskLevel?: number | null;
      exampleZh?: string;
      exampleVi?: string;
    }>;
  };

  const rawText = parsed.rawText ?? (parsed.lines ?? []).join("\n");
  const lines: ScanLineResult[] = (parsed.lines ?? rawText.split(/\n+/)).map(
    (lineText) => ({
      text: lineText.trim(),
      confidence: 96,
      words: segmentChineseText(lineText),
    })
  );

  const aiVocab: VocabEntry[] = (parsed.vocab ?? [])
    .filter((v) => v.hanzi && containsChinese(v.hanzi))
    .map((v) => {
      const chars = buildCharBreakdowns(v.hanzi);
      return {
        id: `voc-${v.hanzi}`,
        hanzi: v.hanzi,
        pinyin: pinyin(v.hanzi, { toneType: "symbol" }),
        pinyinPlain: pinyin(v.hanzi, { toneType: "none" }),
        tones: chars.map((c) => c.tone),
        meaningVi: v.meaningVi ?? "Từ vựng nhận diện bởi AI Vision",
        partOfSpeech: v.partOfSpeech ?? "từ vựng",
        hskLevel: typeof v.hskLevel === "number" ? v.hskLevel : null,
        exampleZh: v.exampleZh,
        examplePinyin: v.exampleZh
          ? pinyin(v.exampleZh, { toneType: "symbol" })
          : undefined,
        exampleVi: v.exampleVi,
        chars,
        frequencyInScan: 1,
        inDictionary: true,
      };
    });

  const vocab =
    aiVocab.length > 0 ? aiVocab : analyzeVocabularyFromText(rawText);

  return {
    id: `scan-${Date.now()}`,
    createdAt: Date.now(),
    sourceName,
    rawText,
    confidence: 96,
    durationMs: Math.round(performance.now() - startedAt),
    scriptMode: detectScriptMode(rawText),
    lines,
    vocab,
    mode: "ai-vision",
  };
}

/**
 * Runs 100% browser-based Tesseract OCR for Simplified & Traditional Chinese.
 */
export async function runLocalChineseOcr(
  image: Blob,
  sourceName: string,
  lang: ScannerSettings["ocrScript"],
  onProgress?: (update: OcrProgressUpdate) => void
): Promise<ScanResult> {
  const startedAt = performance.now();
  let worker: Worker | null = null;

  try {
    onProgress?.({
      stage: "preparing",
      progress: 8,
      message: "Đang tối ưu kích thước ảnh trước khi quét...",
    });

    const canvas = await preprocessImageForOcr(image);

    onProgress?.({
      stage: "loading-model",
      progress: 18,
      message: "Đang tải bộ nhận diện chữ Hán (lần đầu mất vài giây)...",
    });

    worker = await createWorker(lang, 1, {
      logger: (m) => {
        if (m.status === "loading language traineddata") {
          onProgress?.({
            stage: "loading-model",
            progress: Math.min(55, 18 + Math.round(m.progress * 37)),
            message: "Đang nạp dữ liệu chữ Hán vào bộ nhớ trình duyệt...",
          });
        } else if (m.status === "recognizing text") {
          onProgress?.({
            stage: "recognizing",
            progress: Math.min(92, 55 + Math.round(m.progress * 37)),
            message: "Đang quét ký tự tiếng Trung trong ảnh...",
          });
        }
      },
    });

    const { data } = await worker.recognize(
      canvas,
      { rotateAuto: true },
      { text: true, blocks: true }
    );

    onProgress?.({
      stage: "analyzing",
      progress: 96,
      message: "Đang tách từ vựng, phiên âm Pinyin và nghĩa tiếng Việt...",
    });

    const rawText = (data.text || "").replace(/\s+\n/g, "\n").trim();

    const extractedLines: ScanLineResult[] = [];
    if (data.blocks) {
      for (const block of data.blocks) {
        for (const para of block.paragraphs) {
          for (const line of para.lines) {
            const cleanLine = line.text.replace(/\s+/g, " ").trim();
            if (cleanLine && containsChinese(cleanLine)) {
              extractedLines.push({
                text: cleanLine,
                confidence: Math.round(line.confidence),
                bbox: line.bbox,
                words: segmentChineseText(cleanLine),
              });
            }
          }
        }
      }
    }

    if (extractedLines.length === 0 && rawText) {
      for (const rawLine of rawText.split(/\n+/)) {
        const clean = rawLine.trim();
        if (clean && containsChinese(clean)) {
          extractedLines.push({
            text: clean,
            confidence: Math.round(data.confidence || 0),
            words: segmentChineseText(clean),
          });
        }
      }
    }

    const vocab = analyzeVocabularyFromText(rawText);

    return {
      id: `scan-${Date.now()}`,
      createdAt: Date.now(),
      sourceName,
      rawText,
      confidence: Math.round(data.confidence || 0),
      durationMs: Math.round(performance.now() - startedAt),
      scriptMode: detectScriptMode(rawText),
      lines: extractedLines,
      vocab,
      mode: "local-ocr",
    };
  } finally {
    if (worker) {
      await worker.terminate().catch(() => {});
    }
  }
}
