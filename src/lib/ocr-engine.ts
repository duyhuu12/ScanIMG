import { pinyin } from "pinyin-pro";
import { createWorker, type Worker } from "tesseract.js";
import {
  analyzeVocabularyFromText,
  buildCharBreakdowns,
  containsChinese,
  detectScriptMode,
  segmentChineseText,
} from "./chinese-analyzer";
import { preprocessImageForScanning } from "./image-preprocess";
import type {
  ScanLineResult,
  ScanResult,
  ScannerSettings,
  VocabEntry,
} from "./types";

export interface OcrProgressUpdate {
  stage: "preparing" | "loading-model" | "recognizing" | "analyzing";
  progress: number; // 0..100
  message: string;
}

export interface ExtendedScanResult extends ScanResult {
  cleanedPreviewBlob?: Blob;
  wasInverted?: boolean;
}

interface VisionJsonPayload {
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
}

const VISION_PROMPT =
  'Extract all Chinese text from the image. If the image has no Chinese text, identify the main visible objects in the photo and provide their Chinese vocabulary words. Return valid JSON only with this exact shape: {"rawText": "...", "lines": ["..."], "vocab": [{"hanzi": "...", "meaningVi": "...", "partOfSpeech": "...", "hskLevel": 1, "exampleZh": "...", "exampleVi": "..."}]}. Translate meanings into natural Vietnamese.';

async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Không thể mã hóa ảnh"));
    };
    reader.onerror = () => reject(new Error("Lỗi đọc file ảnh"));
    reader.readAsDataURL(blob);
  });
}

function parseJsonSafely(text: string): VisionJsonPayload {
  const cleaned = text
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```$/i, "")
    .trim();
  return JSON.parse(cleaned) as VisionJsonPayload;
}

function buildScanResultFromVision(
  parsed: VisionJsonPayload,
  sourceName: string,
  startedAt: number,
  cleanedPreviewBlob?: Blob,
  wasInverted?: boolean
): ExtendedScanResult {
  const rawText = parsed.rawText ?? (parsed.lines ?? []).join("\n");
  const lines: ScanLineResult[] = (parsed.lines ?? rawText.split(/\n+/)).map(
    (lineText) => ({
      text: lineText.trim(),
      confidence: 98,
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
    confidence: 98,
    durationMs: Math.round(performance.now() - startedAt),
    scriptMode: detectScriptMode(rawText),
    lines,
    vocab,
    mode: "ai-vision",
    cleanedPreviewBlob,
    wasInverted,
  };
}

/**
 * Runs Vision AI scan via Google Gemini, OpenAI ChatGPT, Custom endpoint,
 * or Vercel server-side /api/vision route.
 */
export async function runAiVisionScan(
  image: Blob,
  sourceName: string,
  settings: ScannerSettings,
  onProgress?: (update: OcrProgressUpdate) => void
): Promise<ExtendedScanResult> {
  const startedAt = performance.now();

  onProgress?.({
    stage: "preparing",
    progress: 22,
    message: settings.removeBackground
      ? "Đang xóa nền và tối ưu ảnh trước khi gửi AI..."
      : "Đang nén ảnh để gửi tới mô hình Vision...",
  });

  const processed = await preprocessImageForScanning(image, {
    removeBackground: settings.removeBackground,
    maxDimension: 1600,
  });

  const imageForApi = settings.removeBackground ? processed.previewBlob : image;
  const dataUrl = await blobToDataUrl(imageForApi);

  onProgress?.({
    stage: "recognizing",
    progress: 55,
    message: "Đang đọc chữ Hán và dịch nghĩa theo ngữ cảnh...",
  });

  if (settings.aiProvider === "server") {
    const res = await fetch("/api/vision", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ imageDataUrl: dataUrl }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.error || `Server Vision lỗi (${res.status})`);
    }
    return buildScanResultFromVision(
      data.result as VisionJsonPayload,
      sourceName,
      startedAt,
      settings.removeBackground ? processed.previewBlob : undefined,
      processed.wasInverted
    );
  }

  if (settings.aiProvider === "gemini") {
    const apiKey = settings.aiApiKey.trim();
    if (!apiKey) {
      throw new Error("Vui lòng nhập Gemini API Key trong mục Tùy chỉnh OCR.");
    }
    const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
    if (!match) throw new Error("Định dạng ảnh không hợp lệ.");

    const model = settings.aiModel.trim() || "gemini-4-hydrogen";
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
        apiKey
      )}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text: `${VISION_PROMPT}\n\nQuét toàn bộ chữ tiếng Trung trong ảnh và trả về JSON.`,
                },
                {
                  inlineData: {
                    mimeType: match[1],
                    data: match[2],
                  },
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: "application/json",
          },
        }),
      }
    );

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`Gemini API lỗi (${res.status}): ${errText.slice(0, 140)}`);
    }

    const payload = await res.json();
    const content = payload?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!content) {
      throw new Error("Gemini không trả về kết quả văn bản.");
    }

    return buildScanResultFromVision(
      parseJsonSafely(content),
      sourceName,
      startedAt,
      settings.removeBackground ? processed.previewBlob : undefined,
      processed.wasInverted
    );
  }

  // OpenAI ChatGPT or Custom OpenAI-compatible endpoint
  const endpoint =
    settings.aiProvider === "openai"
      ? "https://api.openai.com/v1/chat/completions"
      : (() => {
          const ep = settings.aiApiEndpoint.trim().replace(/\/+$/, "");
          return ep.endsWith("/chat/completions") ? ep : `${ep}/chat/completions`;
        })();

  const apiKey = settings.aiApiKey.trim();
  if (!apiKey) {
    throw new Error("Vui lòng nhập API Key trong mục Tùy chỉnh OCR.");
  }

  const model =
    settings.aiModel.trim() ||
    (settings.aiProvider === "openai" ? "gpt-4o-mini" : "gpt-4o-mini");

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.1,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: VISION_PROMPT },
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

  return buildScanResultFromVision(
    parseJsonSafely(content),
    sourceName,
    startedAt,
    settings.removeBackground ? processed.previewBlob : undefined,
    processed.wasInverted
  );
}

/**
 * Runs 100% browser-based Tesseract OCR for Simplified & Traditional Chinese,
 * with optional adaptive background removal for noisy photos.
 */
export async function runLocalChineseOcr(
  image: Blob,
  sourceName: string,
  lang: ScannerSettings["ocrScript"],
  removeBackground: boolean,
  onProgress?: (update: OcrProgressUpdate) => void
): Promise<ExtendedScanResult> {
  const startedAt = performance.now();
  let worker: Worker | null = null;

  try {
    onProgress?.({
      stage: "preparing",
      progress: 8,
      message: removeBackground
        ? "Đang xóa nền và làm sắc nét chữ Hán..."
        : "Đang tối ưu kích thước ảnh trước khi quét...",
    });

    const processed = await preprocessImageForScanning(image, {
      removeBackground,
      maxDimension: 1600,
    });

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
      processed.canvas,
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
      cleanedPreviewBlob: removeBackground ? processed.previewBlob : undefined,
      wasInverted: processed.wasInverted,
    };
  } finally {
    if (worker) {
      await worker.terminate().catch(() => {});
    }
  }
}
