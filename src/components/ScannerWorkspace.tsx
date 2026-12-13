"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import {
  ArrowsClockwise,
  BookmarkSimple,
  Camera,
  Check,
  ClipboardText,
  Eraser,
  Eye,
  Faders,
  Image as ImageIcon,
  MagnifyingGlass,
  PencilSimple,
  SlidersHorizontal,
  Sparkle,
  SpeakerHigh,
  UploadSimple,
  WarningCircle,
  X,
} from "@phosphor-icons/react";
import {
  analyzeVocabularyFromText,
  detectScriptMode,
  getToneColorClass,
  segmentChineseText,
  speakChinese,
} from "@/lib/chinese-analyzer";
import {
  runAiVisionScan,
  runLocalChineseOcr,
  type OcrProgressUpdate,
} from "@/lib/ocr-engine";
import {
  renderSamplePhotoBlob,
  SAMPLE_PHOTOS,
  type SamplePhotoSpec,
} from "@/lib/sample-images";
import type {
  AiProvider,
  SavedFlashcard,
  ScanResult,
  ScannerSettings,
  VocabEntry,
} from "@/lib/types";
import { BackgroundDissolveCanvas } from "./BackgroundDissolveCanvas";

interface ScannerWorkspaceProps {
  settings: ScannerSettings;
  onUpdateSettings: (next: ScannerSettings) => void;
  savedIds: Set<string>;
  onToggleSaveWord: (entry: VocabEntry, sourceLabel?: string) => void;
  onSaveAllWords: (entries: VocabEntry[], sourceLabel?: string) => void;
  onScanComplete: (result: ScanResult) => void;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
}

type FilterTab = "all" | "dict" | "hsk12" | "hsk34";

async function makeTransparentForeground(source: Blob): Promise<Blob> {
  const url = URL.createObjectURL(source);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error("Could not load processed image"));
      element.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("Canvas 2D context unavailable");
    context.drawImage(image, 0, 0);
    const frame = context.getImageData(0, 0, canvas.width, canvas.height);
    const { data } = frame;
    const width = canvas.width;
    const height = canvas.height;
    const pixelCount = width * height;
    // Estimate the background from a thin border. Flood only connected pixels
    // that match it, so enclosed light areas inside the object remain opaque.
    const step = Math.max(1, Math.floor(Math.min(width, height) / 180));
    let red = 0, green = 0, blue = 0, samples = 0;
    for (let x = 0; x < width; x += step) for (const y of [0, height - 1]) {
      const p = (y * width + x) * 4; red += data[p]; green += data[p + 1]; blue += data[p + 2]; samples++;
    }
    for (let y = step; y < height - 1; y += step) for (const x of [0, width - 1]) {
      const p = (y * width + x) * 4; red += data[p]; green += data[p + 1]; blue += data[p + 2]; samples++;
    }
    red /= samples; green /= samples; blue /= samples;
    const visited = new Uint8Array(pixelCount);
    const queue = new Int32Array(pixelCount);
    let head = 0, tail = 0;
    const matchesBackground = (index: number) => {
      const p = index * 4;
      const dr = data[p] - red, dg = data[p + 1] - green, db = data[p + 2] - blue;
      return dr * dr + dg * dg + db * db < 58 * 58;
    };
    const enqueue = (index: number) => {
      if (index < 0 || index >= pixelCount || visited[index] || !matchesBackground(index)) return;
      visited[index] = 1;
      queue[tail++] = index;
    };
    for (let x = 0; x < width; x += step) { enqueue(x); enqueue((height - 1) * width + x); }
    for (let y = 0; y < height; y += step) { enqueue(y * width); enqueue(y * width + width - 1); }
    while (head < tail) {
      const index = queue[head++];
      const p = index * 4;
      data[p + 3] = 0;
      const x = index % width;
      if (x > 0) enqueue(index - 1);
      if (x + 1 < width) enqueue(index + 1);
      if (index >= width) enqueue(index - width);
      if (index + width < pixelCount) enqueue(index + width);
    }
    context.putImageData(frame, 0, 0);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("Could not create cutout")), "image/png")
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function ScannerWorkspace({
  settings,
  onUpdateSettings,
  savedIds,
  onToggleSaveWord,
  onSaveAllWords,
  onScanComplete,
  fileInputRef,
}: ScannerWorkspaceProps) {
  const reduce = useReducedMotion();
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [cleanedPreviewUrl, setCleanedPreviewUrl] = useState<string | null>(null);
  const [foregroundPreviewUrl, setForegroundPreviewUrl] = useState<string | null>(null);
  const [showCleanedPreview, setShowCleanedPreview] = useState(false);
  const [isDissolving, setIsDissolving] = useState(false);
  const [dissolveReplayKey, setDissolveReplayKey] = useState(0);
  const imageUrlsRef = useRef(new Set<string>());
  const lastImageRef = useRef<{ blob: Blob; label: string } | null>(null);
  const [serverVisionStatus, setServerVisionStatus] = useState<{
    hasGemini: boolean;
    hasOpenAI: boolean;
  } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [progress, setProgress] = useState<OcrProgressUpdate | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [scanResult, setScanResult] = useState<ScanResult | null>(null);

  // Interactive vocab state
  const [selectedWord, setSelectedWord] = useState<string | null>(null);
  const [expandedCardId, setExpandedCardId] = useState<string | null>(null);
  const [filterTab, setFilterTab] = useState<FilterTab>("all");
  const [searchQuery, setSearchQuery] = useState("");

  // Manual text editing / fallback
  const [isEditingText, setIsEditingText] = useState(false);
  const [editableText, setEditableText] = useState("");

  // Settings & Live Camera modal
  const [showSettings, setShowSettings] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  // Keep preview URLs alive while either image toggle can still reference them.
  useEffect(() => {
    return () => {
      imageUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      imageUrlsRef.current.clear();
    };
  }, []);

  // Check if Vercel server environment keys are configured
  useEffect(() => {
    fetch("/api/vision")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setServerVisionStatus(data);
      })
      .catch(() => {});
  }, []);

  const stopCameraStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
    setCameraError(null);
  }, []);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const processImageBlob = useCallback(
    async (blob: Blob, label: string) => {
      lastImageRef.current = { blob, label };
      const nextUrl = URL.createObjectURL(blob);
      imageUrlsRef.current.add(nextUrl);
      setPreviewUrl((prev) => {
        if (prev) {
          URL.revokeObjectURL(prev);
          imageUrlsRef.current.delete(prev);
        }
        return nextUrl;
      });
      setCleanedPreviewUrl((prev) => {
        if (prev) {
          URL.revokeObjectURL(prev);
          imageUrlsRef.current.delete(prev);
        }
        return null;
      });
      setForegroundPreviewUrl((prev) => {
        if (prev) {
          URL.revokeObjectURL(prev);
          imageUrlsRef.current.delete(prev);
        }
        return null;
      });
      setShowCleanedPreview(false);
      setIsDissolving(false);
      setErrorMsg(null);
      setIsScanning(true);
      setSelectedWord(null);
      setExpandedCardId(null);
      setIsEditingText(false);

      try {
        const useAi = settings.aiProvider !== "local";

        const result = useAi
          ? await runAiVisionScan(blob, label, settings, setProgress)
          : await runLocalChineseOcr(
              blob,
              label,
              settings.ocrScript,
              settings.removeBackground,
              setProgress
            );

        if (result.cleanedPreviewBlob) {
          const cleanUrl = URL.createObjectURL(result.cleanedPreviewBlob);
          imageUrlsRef.current.add(cleanUrl);
          setCleanedPreviewUrl(cleanUrl);
          if (settings.removeBackground) {
            try {
              const foregroundBlob = await makeTransparentForeground(blob);
              const foregroundUrl = URL.createObjectURL(foregroundBlob);
              imageUrlsRef.current.add(foregroundUrl);
              setForegroundPreviewUrl(foregroundUrl);
              setShowCleanedPreview(true);
              if (!reduce) {
                setIsDissolving(true);
                await new Promise((resolve) => window.setTimeout(resolve, 1200));
                setIsDissolving(false);
              }
            } catch {
              // Keep the regular processed preview available if cutout creation fails.
            }
          }
        }

        setScanResult(result);
        setEditableText(result.rawText);
        onScanComplete(result);

        if (result.vocab.length === 0) {
          setErrorMsg(
            "Không tìm thấy chữ Hán rõ ràng trong ảnh này. Hãy thử bật hoặc tắt Xóa nền, chụp gần hơn hoặc dùng nút Sửa văn bản."
          );
        }
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : "Đã xảy ra lỗi khi quét ảnh. Vui lòng thử lại.";
        setErrorMsg(msg);
      } finally {
        setIsScanning(false);
        setProgress(null);
        setIsDissolving(false);
      }
    },
    [onScanComplete, settings]
  );

  // Global clipboard paste support for desktop productivity
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            void processImageBlob(file, "Ảnh từ Clipboard");
            break;
          }
        }
      }
    };
    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, [processImageBlob]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void processImageBlob(file, file.name);
    }
    e.target.value = "";
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith("image/")) {
      void processImageBlob(file, file.name);
    } else if (file) {
      setErrorMsg("Vui lòng chọn tệp hình ảnh (JPG, PNG, WebP).");
    }
  };

  const handlePasteButtonClick = async () => {
    setErrorMsg(null);
    if (!navigator.clipboard || !navigator.clipboard.read) {
      setErrorMsg(
        "Trình duyệt chưa hỗ trợ nút dán nhanh. Hãy nhấn Ctrl+V (hoặc Cmd+V) để dán ảnh trực tiếp."
      );
      return;
    }
    try {
      const clipItems = await navigator.clipboard.read();
      for (const item of clipItems) {
        const imageType = item.types.find((t) => t.startsWith("image/"));
        if (imageType) {
          const blob = await item.getType(imageType);
          await processImageBlob(blob, "Ảnh dán từ bộ nhớ tạm");
          return;
        }
      }
      setErrorMsg("Không có ảnh nào trong bộ nhớ tạm (Clipboard).");
    } catch {
      setErrorMsg(
        "Không thể truy cập bộ nhớ tạm. Bạn có thể nhấn Ctrl+V (hoặc Cmd+V) trên bàn phím."
      );
    }
  };

  const handleSampleClick = async (spec: SamplePhotoSpec) => {
    try {
      const blob = await renderSamplePhotoBlob(spec);
      await processImageBlob(blob, spec.label);
    } catch {
      setErrorMsg("Không thể tạo ảnh mẫu. Vui lòng thử tải ảnh của bạn.");
    }
  };

  const openLiveCamera = async () => {
    setCameraError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      // Fallback straight to native mobile capture input
      cameraInputRef.current?.click();
      return;
    }
    setCameraOpen(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    } catch {
      setCameraError(
        "Không thể mở camera trực tiếp trên trình duyệt. Bạn có thể dùng nút Chụp bằng ứng dụng camera bên dưới."
      );
    }
  };

  const captureFromLiveCamera = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) return;

    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        stopCameraStream();
        if (blob) {
          void processImageBlob(blob, "Ảnh chụp Camera");
        }
      },
      "image/jpeg",
      0.92
    );
  };

  const handleReanalyzeEditedText = () => {
    const trimmed = editableText.trim();
    if (!trimmed) return;
    const vocab = analyzeVocabularyFromText(trimmed);
    const lines = trimmed.split(/\n+/).map((lineText) => ({
      text: lineText.trim(),
      confidence: 100,
      words: segmentChineseText(lineText),
    }));
    const updated: ScanResult = {
      id: `scan-${Date.now()}`,
      createdAt: Date.now(),
      sourceName: scanResult?.sourceName ?? "Văn bản chỉnh sửa",
      rawText: trimmed,
      confidence: scanResult?.confidence ?? 100,
      durationMs: 10,
      scriptMode: detectScriptMode(trimmed),
      lines,
      vocab,
      mode: scanResult?.mode ?? "local-ocr",
    };
    setScanResult(updated);
    setIsEditingText(false);
    setErrorMsg(null);
    onScanComplete(updated);
  };

  const handleWordChipClick = (word: string) => {
    setSelectedWord(word);
    setFilterTab("all");
    setSearchQuery("");
    speakChinese(word, settings.speechRate);
    const targetId = `vocab-card-${word}`;
    const el = document.getElementById(targetId);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  };

  const filteredVocab = useMemo(() => {
    if (!scanResult) return [];
    const q = searchQuery.trim().toLowerCase();
    return scanResult.vocab.filter((item) => {
      if (filterTab === "dict" && !item.inDictionary) return false;
      if (filterTab === "hsk12" && (!item.hskLevel || item.hskLevel > 2))
        return false;
      if (filterTab === "hsk34" && (!item.hskLevel || item.hskLevel < 3))
        return false;
      if (!q) return true;
      return (
        item.hanzi.includes(q) ||
        (item.traditional && item.traditional.includes(q)) ||
        item.pinyinPlain.toLowerCase().includes(q) ||
        item.pinyin.toLowerCase().includes(q) ||
        item.meaningVi.toLowerCase().includes(q)
      );
    });
  }, [scanResult, filterTab, searchQuery]);

  const resetScanner = () => {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      imageUrlsRef.current.delete(previewUrl);
    }
    if (cleanedPreviewUrl) {
      URL.revokeObjectURL(cleanedPreviewUrl);
      imageUrlsRef.current.delete(cleanedPreviewUrl);
    }
    if (foregroundPreviewUrl) {
      URL.revokeObjectURL(foregroundPreviewUrl);
      imageUrlsRef.current.delete(foregroundPreviewUrl);
    }
    lastImageRef.current = null;
    setPreviewUrl(null);
    setCleanedPreviewUrl(null);
    setForegroundPreviewUrl(null);
    setShowCleanedPreview(false);
    setScanResult(null);
    setErrorMsg(null);
    setSelectedWord(null);
    setEditableText("");
    setIsEditingText(false);
  };

  return (
    <section
      id="scanner"
      className="mx-auto max-w-[1400px] px-4 py-12 sm:px-6 lg:px-8 lg:py-16"
    >
      {/* Hidden file inputs */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileChange}
        className="hidden"
        aria-label="Chọn tệp ảnh tiếng Trung"
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleFileChange}
        className="hidden"
        aria-label="Chụp ảnh tiếng Trung bằng camera"
      />

      {/* Section Heading (Stacked vertically per Split-Header Ban) */}
      <div className="mb-8 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#181A18] sm:text-3xl dark:text-[#F2F3F1]">
            Máy quét chữ Hán đa nền tảng
          </h2>
          <p className="mt-2 max-w-[60ch] text-sm leading-relaxed text-stone-600 sm:text-base dark:text-zinc-400">
            Chụp trực tiếp từ camera, tải ảnh lên hoặc dán bằng Ctrl+V. Toàn bộ quá trình nhận diện chạy trực tiếp trên trình duyệt.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              onUpdateSettings({
                ...settings,
                removeBackground: !settings.removeBackground,
              })
            }
            aria-pressed={settings.removeBackground}
            className={`inline-flex h-10 items-center gap-2 rounded-full border px-4 text-xs font-semibold transition-all active:scale-[0.98] whitespace-nowrap ${
              settings.removeBackground
                ? "border-[#0E7C5B] bg-emerald-700/10 text-[#0E7C5B] dark:border-emerald-400 dark:bg-emerald-400/15 dark:text-emerald-300"
                : "border-stone-300 bg-white text-stone-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
            }`}
          >
            <Sparkle size={15} weight={settings.removeBackground ? "fill" : "regular"} aria-hidden="true" />
            <span>Xóa nền: {settings.removeBackground ? "Bật" : "Tắt"}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowSettings((s) => !s)}
            className="inline-flex h-10 items-center gap-2 rounded-full border border-stone-300 bg-white px-4 text-sm font-medium text-stone-700 transition-all hover:border-stone-400 active:scale-[0.98] whitespace-nowrap dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-zinc-600"
          >
            <SlidersHorizontal size={16} weight="regular" aria-hidden="true" />
            <span>Tùy chỉnh OCR & AI</span>
          </button>
        </div>
      </div>

      {/* Collapsible Settings Panel */}
      <AnimatePresence>
        {showSettings && (
          <motion.div
            initial={reduce ? false : { opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduce ? undefined : { opacity: 0, y: -8 }}
            transition={{ duration: 0.22 }}
            className="mb-8 rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 dark:border-zinc-800 dark:bg-zinc-900"
          >
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Faders size={18} className="text-[#0E7C5B] dark:text-emerald-400" />
                <h3 className="text-base font-semibold text-[#181A18] dark:text-[#F2F3F1]">
                  Thiết lập nhận diện & phát âm
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowSettings(false)}
                aria-label="Đóng bảng thiết lập"
                className="rounded-full p-1.5 text-stone-500 hover:bg-stone-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
              >
                <X size={18} />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
              <div className="flex flex-col gap-2">
                <label
                  htmlFor="ocr-script-select"
                  className="text-xs font-semibold uppercase tracking-wider text-stone-700 dark:text-zinc-300"
                >
                  Bộ chữ Hán
                </label>
                <select
                  id="ocr-script-select"
                  value={settings.ocrScript}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      ocrScript: e.target.value as ScannerSettings["ocrScript"],
                    })
                  }
                  className="h-11 rounded-xl border border-stone-300 bg-[#FAF9F6] px-3 text-sm text-[#181A18] focus:border-[#0E7C5B] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                >
                  <option value="chi_sim+chi_tra">Giản thể + Phồn thể</option>
                  <option value="chi_sim">Chỉ Giản thể (Đại lục)</option>
                  <option value="chi_tra">Chỉ Phồn thể (Đài Loan / HK)</option>
                </select>
                <p className="text-xs text-stone-500 dark:text-zinc-400">
                  Chọn đúng bộ chữ giúp tốc độ quét nhanh hơn.
                </p>
              </div>

              <div className="flex flex-col gap-2">
                <label
                  htmlFor="speech-rate-select"
                  className="text-xs font-semibold uppercase tracking-wider text-stone-700 dark:text-zinc-300"
                >
                  Tốc độ phát âm mẫu
                </label>
                <select
                  id="speech-rate-select"
                  value={String(settings.speechRate)}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      speechRate: Number(e.target.value),
                    })
                  }
                  className="h-11 rounded-xl border border-stone-300 bg-[#FAF9F6] px-3 text-sm text-[#181A18] focus:border-[#0E7C5B] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                >
                  <option value="0.7">Chậm (0.7x - cho người mới)</option>
                  <option value="0.9">Tự nhiên (0.9x)</option>
                  <option value="1.1">Nhanh (1.1x)</option>
                </select>
                <label className="mt-1 inline-flex items-center gap-2 text-xs text-stone-700 dark:text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.showToneColors}
                    onChange={(e) =>
                      onUpdateSettings({
                        ...settings,
                        showToneColors: e.target.checked,
                      })
                    }
                    className="h-4 w-4 rounded accent-[#0E7C5B]"
                  />
                  <span>Tô màu Pinyin theo 4 thanh điệu</span>
                </label>
              </div>

              <div className="flex flex-col gap-2">
                <label
                  htmlFor="ai-provider-select"
                  className="text-xs font-semibold uppercase tracking-wider text-stone-700 dark:text-zinc-300"
                >
                  Bộ máy nhận diện (OCR / AI Vision)
                </label>
                <select
                  id="ai-provider-select"
                  value={settings.aiProvider}
                  onChange={(e) => {
                    const provider = e.target.value as AiProvider;
                    const defaultModel =
                      provider === "gemini"
                        ? "gemini-4-hydrogen"
                        : provider === "openai"
                        ? "gpt-4o-mini"
                        : settings.aiModel;
                    onUpdateSettings({
                      ...settings,
                      aiProvider: provider,
                      aiModel: defaultModel,
                    });
                  }}
                  className="h-11 rounded-xl border border-stone-300 bg-[#FAF9F6] px-3 text-sm text-[#181A18] focus:border-[#0E7C5B] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                >
                  <option value="local">Tesseract OCR (Miễn phí trên máy)</option>
                  <option value="gemini">Google Gemini Vision (API Key)</option>
                  <option value="openai">OpenAI ChatGPT Vision (API Key)</option>
                  <option value="server">
                    Server Vercel (.env{" "}
                    {serverVisionStatus?.hasGemini || serverVisionStatus?.hasOpenAI
                      ? "- Đã cấu hình"
                      : "- Chưa có key"}
                    )
                  </option>
                  <option value="custom">Custom OpenAI-Compatible</option>
                </select>

                {(settings.aiProvider === "gemini" ||
                  settings.aiProvider === "openai" ||
                  settings.aiProvider === "custom") && (
                  <>
                    {settings.aiProvider === "custom" && (
                      <input
                        id="ai-endpoint-input"
                        type="url"
                        value={settings.aiApiEndpoint}
                        onChange={(e) =>
                          onUpdateSettings({
                            ...settings,
                            aiApiEndpoint: e.target.value,
                          })
                        }
                        placeholder="https://api.openai.com/v1"
                        aria-label="Endpoint API"
                        className="h-11 rounded-xl border border-stone-300 bg-[#FAF9F6] px-3 text-sm text-[#181A18] placeholder:text-stone-500 focus:border-[#0E7C5B] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                      />
                    )}
                    <input
                      id="ai-key-input"
                      type="password"
                      value={settings.aiApiKey}
                      onChange={(e) =>
                        onUpdateSettings({ ...settings, aiApiKey: e.target.value })
                      }
                      placeholder={
                        settings.aiProvider === "gemini"
                          ? "Gemini API Key (AIza...)"
                          : "OpenAI API Key (sk-...)"
                      }
                      aria-label="API Key cho AI Vision"
                      className="h-11 rounded-xl border border-stone-300 bg-[#FAF9F6] px-3 text-sm text-[#181A18] placeholder:text-stone-500 focus:border-[#0E7C5B] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                    />
                    <input
                      id="ai-model-input"
                      type="text"
                      value={settings.aiModel}
                      onChange={(e) =>
                        onUpdateSettings({ ...settings, aiModel: e.target.value })
                      }
                      placeholder="Tên model (vd: gemini-4-hydrogen hoặc gpt-4o-mini)"
                      aria-label="Tên model Vision"
                      className="h-10 rounded-xl border border-stone-300 bg-[#FAF9F6] px-3 font-mono-meta text-xs text-[#181A18] placeholder:text-stone-500 focus:border-[#0E7C5B] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                    />
                  </>
                )}

                {settings.aiProvider === "server" && (
                  <p className="text-xs text-stone-500 dark:text-zinc-400">
                    Dùng biến môi trường GEMINI_API_KEY hoặc OPENAI_API_KEY trên Vercel để không lộ key trên trình duyệt.
                  </p>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Two-Column Studio Workspace */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* LEFT COLUMN: Image Input, Live Preview & Recognized Text Strip */}
        <div className="lg:col-span-5 flex flex-col gap-5">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={`rounded-2xl border bg-white p-5 transition-colors dark:bg-zinc-900 ${
              isDragging
                ? "border-[#0E7C5B] bg-emerald-50/40 dark:border-emerald-400 dark:bg-emerald-950/20"
                : "border-stone-200 dark:border-zinc-800"
            }`}
          >
            {/* Action buttons row */}
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <button
                type="button"
                onClick={openLiveCamera}
                disabled={isScanning}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-[#0E7C5B] px-4 text-sm font-medium text-white transition-all hover:bg-[#0B664B] active:scale-[0.98] disabled:opacity-50 whitespace-nowrap dark:bg-emerald-500 dark:text-zinc-950 dark:hover:bg-emerald-400"
              >
                <Camera size={17} weight="bold" aria-hidden="true" />
                <span>Chụp ảnh</span>
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isScanning}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-full border border-stone-300 bg-[#FAF9F6] px-4 text-sm font-medium text-[#181A18] transition-all hover:border-stone-400 active:scale-[0.98] disabled:opacity-50 whitespace-nowrap dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:hover:border-zinc-600"
              >
                <UploadSimple size={17} weight="regular" aria-hidden="true" />
                <span>Tải ảnh</span>
              </button>

              <button
                type="button"
                onClick={handlePasteButtonClick}
                disabled={isScanning}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-full border border-stone-300 bg-[#FAF9F6] px-4 text-sm font-medium text-[#181A18] transition-all hover:border-stone-400 active:scale-[0.98] disabled:opacity-50 whitespace-nowrap dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:hover:border-zinc-600"
              >
                <ClipboardText size={17} weight="regular" aria-hidden="true" />
                <span>Dán ảnh</span>
              </button>
            </div>

            {/* Image Preview or Dropzone */}
            <div className="mt-4">
              {previewUrl ? (
                <div className="flex flex-col gap-2.5">
                  <div className="relative overflow-hidden rounded-xl border border-stone-200 bg-stone-100 dark:border-zinc-800 dark:bg-zinc-950">
                    <img
                      src={
                        isDissolving && foregroundPreviewUrl
                          ? foregroundPreviewUrl
                          : showCleanedPreview && (foregroundPreviewUrl || cleanedPreviewUrl)
                            ? foregroundPreviewUrl || cleanedPreviewUrl!
                            : previewUrl
                      }
                      alt="Ảnh đang quét từ vựng tiếng Trung"
                      className="max-h-[340px] w-full object-contain"
                    />
                    {showCleanedPreview && foregroundPreviewUrl && (
                      <BackgroundDissolveCanvas originalImage={previewUrl} segmentedObjectImage={foregroundPreviewUrl} replayKey={dissolveReplayKey} />
                    )}
                    {false && isDissolving && (
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 bg-contain bg-center bg-no-repeat"
                        style={{
                          backgroundImage: `url("${previewUrl}")`,
                          maskImage: "repeating-conic-gradient(#000 0% 25%, transparent 0% 50%)",
                          WebkitMaskImage: "repeating-conic-gradient(#000 0% 25%, transparent 0% 50%)",
                          maskSize: "18px 18px",
                          WebkitMaskSize: "18px 18px",
                          animation: "photo-dissolve 1800ms steps(8, end) forwards",
                        }}
                      />
                    )}
                    {!isScanning && (
                      <button
                        type="button"
                        onClick={resetScanner}
                        className="mt-0 absolute top-3 right-3 inline-flex h-9 items-center gap-1.5 rounded-full border border-stone-300 bg-white/95 px-3 text-xs font-medium text-stone-800 backdrop-blur-sm transition-transform hover:bg-white active:scale-[0.98] dark:border-zinc-700 dark:bg-zinc-900/95 dark:text-zinc-100"
                      >
                        <Eraser size={14} weight="regular" aria-hidden="true" />
                        <span>Quét ảnh khác</span>
                      </button>
                    )}
                  </div>

                  {!isScanning && (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {cleanedPreviewUrl ? (
                        <button
                          type="button"
                          onClick={() => setShowCleanedPreview((v) => !v)}
                          className="inline-flex h-9 items-center gap-1.5 rounded-full border border-stone-300 bg-[#FAF9F6] px-3 text-xs font-medium text-stone-700 hover:border-[#0E7C5B] dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
                        >
                          <Eye size={14} aria-hidden="true" />
                          <span>
                            {showCleanedPreview
                              ? "Xem ảnh gốc"
                              : "Xem ảnh đã xóa nền"}
                          </span>
                        </button>
                      ) : (
                        <span className="text-xs text-stone-500 dark:text-zinc-400">
                          Đang hiển thị ảnh gốc
                        </span>
                      )}
                      {foregroundPreviewUrl && (
                        <button type="button" onClick={() => setDissolveReplayKey((key) => key + 1)} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-stone-300 bg-[#FAF9F6] px-3 text-xs font-medium text-stone-700 hover:border-[#0E7C5B] dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200">Replay Effect</button>
                      )}

                      {lastImageRef.current && (
                        <button
                          type="button"
                          onClick={() => {
                            if (lastImageRef.current) {
                              void processImageBlob(
                                lastImageRef.current.blob,
                                lastImageRef.current.label
                              );
                            }
                          }}
                          className="inline-flex h-9 items-center gap-1.5 rounded-full border border-stone-300 bg-[#FAF9F6] px-3 text-xs font-medium text-stone-700 hover:border-[#0E7C5B] dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
                        >
                          <ArrowsClockwise size={14} aria-hidden="true" />
                          <span>Quét lại ảnh này</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div
                  onClick={() => fileInputRef.current?.click()}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                  className="flex min-h-[210px] cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-stone-300 bg-[#FAF9F6] p-6 text-center transition-colors hover:border-[#0E7C5B] dark:border-zinc-700 dark:bg-zinc-950 dark:hover:border-emerald-500"
                >
                  <ImageIcon
                    size={36}
                    weight="regular"
                    className="text-[#0E7C5B] dark:text-emerald-400"
                    aria-hidden="true"
                  />
                  <p className="mt-3 text-sm font-semibold text-[#181A18] dark:text-zinc-100">
                    Kéo thả ảnh vào đây hoặc nhấn để chọn tệp
                  </p>
                  <p className="mt-1 text-xs text-stone-600 dark:text-zinc-400">
                    Hỗ trợ JPG, PNG, WebP hoặc nhấn Ctrl+V để dán ảnh chụp màn hình
                  </p>
                </div>
              )}
            </div>

            {/* Scanning Progress Bar */}
            {isScanning && progress && (
              <div
                aria-live="polite"
                className="mt-4 rounded-xl border border-emerald-700/20 bg-emerald-50/70 p-4 dark:border-emerald-500/25 dark:bg-emerald-950/30"
              >
                <div className="flex items-center justify-between text-xs font-medium text-emerald-900 dark:text-emerald-200">
                  <span>{progress.message}</span>
                  <span className="font-mono-meta">{progress.progress}%</span>
                </div>
                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-emerald-900/10 dark:bg-emerald-400/15">
                  <div
                    className="h-full rounded-full bg-[#0E7C5B] transition-all duration-300 dark:bg-emerald-400"
                    style={{ width: `${progress.progress}%` }}
                  />
                </div>
              </div>
            )}

            {/* Inline Error State */}
            {errorMsg && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2.5 rounded-xl border border-rose-300 bg-rose-50 p-3.5 text-sm text-rose-900 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-200"
              >
                <WarningCircle
                  size={18}
                  weight="fill"
                  className="mt-0.5 shrink-0 text-rose-600 dark:text-rose-400"
                  aria-hidden="true"
                />
                <div className="flex-1">
                  <p>{errorMsg}</p>
                </div>
              </div>
            )}

            {/* Built-in Sample Photos for instant cross-platform testing */}
            <div className="mt-5 border-t border-stone-200 pt-4 dark:border-zinc-800">
              <p className="text-xs font-semibold uppercase tracking-wider text-stone-600 dark:text-zinc-400">
                Thử ngay với ảnh mẫu thực tế
              </p>
              <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-3">
                {SAMPLE_PHOTOS.map((sample) => (
                  <button
                    key={sample.id}
                    type="button"
                    disabled={isScanning}
                    onClick={() => void handleSampleClick(sample)}
                    className="flex flex-col items-start rounded-xl border border-stone-200 bg-[#FAF9F6] px-3 py-2.5 text-left transition-all hover:border-[#0E7C5B] active:scale-[0.98] disabled:opacity-50 dark:border-zinc-800 dark:bg-zinc-950 dark:hover:border-emerald-500"
                  >
                    <span className="text-xs font-semibold text-[#181A18] dark:text-zinc-100">
                      {sample.label}
                    </span>
                    <span className="mt-0.5 text-[11px] text-stone-600 dark:text-zinc-400">
                      {sample.caption}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Interactive Segmented Text Card */}
          {(scanResult || isEditingText) && (
            <div className="rounded-2xl border border-stone-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-[#181A18] dark:text-[#F2F3F1]">
                    Chữ Hán nhận diện được
                  </h3>
                  {scanResult && (
                    <p className="font-mono-meta mt-0.5 text-xs text-stone-600 dark:text-zinc-400">
                      {scanResult.vocab.length} từ vựng - Độ tin cậy {scanResult.confidence}% - {(scanResult.durationMs / 1000).toFixed(1)}s
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setIsEditingText((v) => !v)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-stone-300 bg-[#FAF9F6] px-3 text-xs font-medium text-stone-700 hover:border-stone-400 active:scale-[0.98] dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
                >
                  <PencilSimple size={14} aria-hidden="true" />
                  <span>{isEditingText ? "Hủy sửa" : "Sửa / Nhập chữ"}</span>
                </button>
              </div>

              {isEditingText ? (
                <div className="mt-3 flex flex-col gap-2">
                  <label
                    htmlFor="manual-hanzi-textarea"
                    className="text-xs font-medium text-stone-700 dark:text-zinc-300"
                  >
                    Chỉnh sửa hoặc dán văn bản tiếng Trung
                  </label>
                  <textarea
                    id="manual-hanzi-textarea"
                    rows={4}
                    value={editableText}
                    onChange={(e) => setEditableText(e.target.value)}
                    placeholder="Ví dụ: 请问洗手间在哪里？我要一杯乌龙茶。"
                    className="font-hanzi w-full rounded-xl border border-stone-300 bg-[#FAF9F6] p-3 text-base text-[#181A18] placeholder:text-stone-500 focus:border-[#0E7C5B] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                  />
                  <button
                    type="button"
                    onClick={handleReanalyzeEditedText}
                    className="inline-flex h-10 self-start items-center gap-2 rounded-full bg-[#0E7C5B] px-5 text-xs font-semibold text-white hover:bg-[#0B664B] active:scale-[0.98] dark:bg-emerald-500 dark:text-zinc-950"
                  >
                    Tách từ vựng lại
                  </button>
                </div>
              ) : (
                scanResult && (
                  <div className="mt-4 flex flex-col gap-2.5">
                    {scanResult.lines.length > 0 ? (
                      scanResult.lines.map((line, idx) => (
                        <div
                          key={`${line.text}-${idx}`}
                          className="rounded-xl border border-stone-200/80 bg-[#FAF9F6] p-3 dark:border-zinc-800 dark:bg-zinc-950"
                        >
                          <div className="flex flex-wrap items-center gap-1.5">
                            {line.words.length > 0 ? (
                              line.words.map((word, wIdx) => {
                                const isActive = selectedWord === word;
                                return (
                                  <button
                                    key={`${word}-${wIdx}`}
                                    type="button"
                                    onClick={() => handleWordChipClick(word)}
                                    className={`font-hanzi rounded-lg px-2 py-1 text-lg font-medium transition-colors ${
                                      isActive
                                        ? "bg-[#0E7C5B] text-white dark:bg-emerald-500 dark:text-zinc-950"
                                        : "bg-white text-[#181A18] hover:bg-emerald-700/10 hover:text-[#0E7C5B] dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-emerald-400/15 dark:hover:text-emerald-300"
                                    }`}
                                  >
                                    {word}
                                  </button>
                                );
                              })
                            ) : (
                              <span className="font-hanzi text-base text-stone-700 dark:text-zinc-300">
                                {line.text}
                              </span>
                            )}
                          </div>
                        </div>
                      ))
                    ) : (
                      <p className="font-hanzi text-sm text-stone-600 dark:text-zinc-400">
                        {scanResult.rawText || "Không có ký tự nào."}
                      </p>
                    )}
                    <p className="text-xs text-stone-500 dark:text-zinc-400">
                      Nhấn vào từng cụm chữ Hán ở trên để nghe phát âm và nhảy tới thẻ từ vựng.
                    </p>
                  </div>
                )
              )}
            </div>
          )}
        </div>

        {/* RIGHT COLUMN: Extracted Vocabulary Cards */}
        <div className="lg:col-span-7 rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 pb-4 dark:border-zinc-800">
            <div>
              <h3 className="text-lg font-semibold text-[#181A18] dark:text-[#F2F3F1]">
                Từ vựng tiếng Trung trích xuất
              </h3>
              <p className="mt-0.5 text-xs text-stone-600 dark:text-zinc-400">
                Pinyin có dấu thanh điệu, nghĩa tiếng Việt và phát âm chuẩn Bắc Kinh
              </p>
            </div>

            {scanResult && scanResult.vocab.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  onSaveAllWords(scanResult.vocab, scanResult.sourceName)
                }
                className="inline-flex h-10 items-center gap-2 rounded-full border border-[#0E7C5B] bg-emerald-700/5 px-4 text-xs font-semibold text-[#0E7C5B] transition-colors hover:bg-[#0E7C5B] hover:text-white active:scale-[0.98] whitespace-nowrap dark:border-emerald-500 dark:bg-emerald-500/10 dark:text-emerald-300 dark:hover:bg-emerald-500 dark:hover:text-zinc-950"
              >
                <BookmarkSimple size={15} weight="bold" aria-hidden="true" />
                <span>Lưu tất cả ({scanResult.vocab.length})</span>
              </button>
            )}
          </div>

          {/* Search and Filter Controls */}
          {scanResult && scanResult.vocab.length > 0 && (
            <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ["all", "Tất cả"],
                    ["dict", "Từ điển chuẩn"],
                    ["hsk12", "HSK 1-2"],
                    ["hsk34", "HSK 3-4"],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setFilterTab(key)}
                    className={`h-9 rounded-full px-3.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      filterTab === key
                        ? "bg-[#181A18] text-white dark:bg-zinc-100 dark:text-zinc-950"
                        : "border border-stone-300 bg-[#FAF9F6] text-stone-700 hover:border-stone-400 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="flex flex-col gap-1.5 sm:w-64">
                <label
                  htmlFor="vocab-search"
                  className="text-[11px] font-semibold uppercase tracking-wider text-stone-600 dark:text-zinc-400"
                >
                  Lọc kết quả
                </label>
                <div className="relative">
                  <MagnifyingGlass
                    size={15}
                    className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-stone-500 dark:text-zinc-400"
                    aria-hidden="true"
                  />
                  <input
                    id="vocab-search"
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Tìm chữ Hán, Pinyin, nghĩa..."
                    className="h-10 w-full rounded-xl border border-stone-300 bg-[#FAF9F6] pr-3 pl-9 text-sm text-[#181A18] placeholder:text-stone-500 focus:border-[#0E7C5B] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Loading Skeleton State */}
          {isScanning && (
            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {[1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className="animate-pulse rounded-xl border border-stone-200 bg-[#FAF9F6] p-4 dark:border-zinc-800 dark:bg-zinc-950"
                >
                  <div className="h-8 w-24 rounded-lg bg-stone-200 dark:bg-zinc-800" />
                  <div className="mt-3 h-4 w-32 rounded bg-stone-200 dark:bg-zinc-800" />
                  <div className="mt-2 h-4 w-48 rounded bg-stone-200 dark:bg-zinc-800" />
                </div>
              ))}
            </div>
          )}

          {/* Empty State before first scan */}
          {!isScanning && !scanResult && (
            <div className="mt-8 flex flex-col items-center justify-center rounded-xl border border-stone-200/80 bg-[#FAF9F6] px-6 py-14 text-center dark:border-zinc-800 dark:bg-zinc-950">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-700/10 text-[#0E7C5B] dark:bg-emerald-400/15 dark:text-emerald-400">
                <MagnifyingGlass size={24} weight="regular" aria-hidden="true" />
              </div>
              <h4 className="mt-4 text-base font-semibold text-[#181A18] dark:text-zinc-100">
                Chưa có ảnh nào được quét
              </h4>
              <p className="mt-1.5 max-w-[44ch] text-sm text-stone-600 dark:text-zinc-400">
                Chọn chụp ảnh, tải ảnh từ máy hoặc nhấn vào một trong 3 ảnh mẫu bên cạnh để xem danh sách từ vựng tiếng Trung.
              </p>
            </div>
          )}

          {/* Vocabulary Results Grid */}
          {!isScanning && scanResult && (
            <div className="mt-5">
              {filteredVocab.length === 0 ? (
                <div className="rounded-xl border border-stone-200 bg-[#FAF9F6] p-8 text-center text-sm text-stone-600 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400">
                  Không có từ vựng nào khớp với bộ lọc hiện tại.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  {filteredVocab.map((entry) => {
                    const isSaved = savedIds.has(entry.id);
                    const isHighlighted = selectedWord === entry.hanzi;
                    const isExpanded = expandedCardId === entry.id;

                    return (
                      <article
                        key={entry.id}
                        id={`vocab-card-${entry.hanzi}`}
                        className={`flex flex-col justify-between rounded-xl border p-4 transition-colors ${
                          isHighlighted
                            ? "border-[#0E7C5B] bg-emerald-50/50 dark:border-emerald-400 dark:bg-emerald-950/25"
                            : "border-stone-200 bg-[#FAF9F6] dark:border-zinc-800 dark:bg-zinc-950"
                        }`}
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="flex flex-wrap items-baseline gap-2">
                                <span className="font-hanzi text-3xl font-bold tracking-tight text-[#181A18] dark:text-[#F2F3F1]">
                                  {entry.hanzi}
                                </span>
                                {entry.traditional && (
                                  <span className="font-hanzi text-sm text-stone-500 dark:text-zinc-400">
                                    ({entry.traditional})
                                  </span>
                                )}
                              </div>

                              {/* Tone-colored character Pinyin */}
                              <div className="mt-1 flex flex-wrap items-center gap-1 font-mono-meta text-sm font-medium">
                                {entry.chars.map((c, idx) => (
                                  <span
                                    key={`${c.char}-${idx}`}
                                    className={
                                      settings.showToneColors
                                        ? getToneColorClass(c.tone)
                                        : "text-[#0E7C5B] dark:text-emerald-400"
                                    }
                                  >
                                    {c.pinyin}
                                  </span>
                                ))}
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  speakChinese(entry.hanzi, settings.speechRate)
                                }
                                aria-label={`Nghe phát âm ${entry.hanzi}`}
                                className="flex h-9 w-9 items-center justify-center rounded-full border border-stone-300 bg-white text-stone-700 transition-transform hover:border-[#0E7C5B] hover:text-[#0E7C5B] active:scale-[0.98] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-emerald-400"
                              >
                                <SpeakerHigh size={16} weight="regular" />
                              </button>

                              <button
                                type="button"
                                onClick={() =>
                                  onToggleSaveWord(entry, scanResult.sourceName)
                                }
                                aria-label={
                                  isSaved
                                    ? `Bỏ lưu ${entry.hanzi}`
                                    : `Lưu ${entry.hanzi} vào sổ từ`
                                }
                                className={`flex h-9 w-9 items-center justify-center rounded-full border transition-transform active:scale-[0.98] ${
                                  isSaved
                                    ? "border-[#0E7C5B] bg-[#0E7C5B] text-white dark:border-emerald-500 dark:bg-emerald-500 dark:text-zinc-950"
                                    : "border-stone-300 bg-white text-stone-700 hover:border-[#0E7C5B] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                                }`}
                              >
                                {isSaved ? (
                                  <Check size={16} weight="bold" />
                                ) : (
                                  <BookmarkSimple size={16} weight="regular" />
                                )}
                              </button>
                            </div>
                          </div>

                          <p className="mt-2.5 text-sm font-medium text-[#181A18] dark:text-zinc-100">
                            {entry.meaningVi}
                          </p>

                          <div className="mt-2 flex flex-wrap items-center gap-1.5">
                            <span className="rounded-full border border-stone-300 bg-white px-2.5 py-0.5 text-[11px] font-medium text-stone-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300">
                              {entry.partOfSpeech}
                            </span>
                            {entry.hskLevel && (
                              <span className="font-mono-meta rounded-full bg-emerald-700/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#0E7C5B] dark:bg-emerald-400/15 dark:text-emerald-300">
                                HSK {entry.hskLevel}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="mt-3 border-t border-stone-200/80 pt-2.5 dark:border-zinc-800">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedCardId(isExpanded ? null : entry.id)
                            }
                            className="text-xs font-medium text-[#0E7C5B] hover:underline dark:text-emerald-400"
                          >
                            {isExpanded
                              ? "Thu gọn chi tiết"
                              : "Chiết tự từng chữ & ví dụ"}
                          </button>

                          {isExpanded && (
                            <div className="mt-2.5 flex flex-col gap-2 text-xs text-stone-700 dark:text-zinc-300">
                              <div className="flex flex-wrap gap-1.5">
                                {entry.chars.map((ch, idx) => (
                                  <span
                                    key={`${ch.char}-detail-${idx}`}
                                    className="rounded-lg border border-stone-200 bg-white px-2 py-1 dark:border-zinc-800 dark:bg-zinc-900"
                                  >
                                    <strong className="font-hanzi text-sm text-[#181A18] dark:text-zinc-100">
                                      {ch.char}
                                    </strong>{" "}
                                    <span className="font-mono-meta text-stone-500 dark:text-zinc-400">
                                      {ch.pinyin}
                                    </span>
                                    {ch.meaning ? ` : ${ch.meaning}` : ""}
                                  </span>
                                ))}
                              </div>

                              {entry.exampleZh && (
                                <div className="rounded-lg border border-stone-200 bg-white p-2.5 dark:border-zinc-800 dark:bg-zinc-900">
                                  <div className="flex items-center justify-between gap-2">
                                    <p className="font-hanzi text-sm font-medium text-[#181A18] dark:text-zinc-100">
                                      {entry.exampleZh}
                                    </p>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        speakChinese(
                                          entry.exampleZh!,
                                          settings.speechRate
                                        )
                                      }
                                      aria-label="Nghe câu ví dụ"
                                      className="text-[#0E7C5B] dark:text-emerald-400"
                                    >
                                      <SpeakerHigh size={14} />
                                    </button>
                                  </div>
                                  {entry.examplePinyin && (
                                    <p className="font-mono-meta mt-0.5 text-[11px] text-stone-500 dark:text-zinc-400">
                                      {entry.examplePinyin}
                                    </p>
                                  )}
                                  {entry.exampleVi && (
                                    <p className="mt-0.5 text-xs text-stone-700 dark:text-zinc-300">
                                      {entry.exampleVi}
                                    </p>
                                  )}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Live Cross-Platform Camera Viewfinder Modal */}
      <AnimatePresence>
        {cameraOpen && (
          <motion.div
            initial={reduce ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={reduce ? undefined : { opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/85 p-4 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-label="Chụp ảnh chữ Hán bằng camera"
          >
            <div className="w-full max-w-2xl overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900 text-zinc-100">
              <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-3.5">
                <h3 className="text-sm font-semibold">
                  Đưa chữ tiếng Trung vào khung hình
                </h3>
                <button
                  type="button"
                  onClick={stopCameraStream}
                  aria-label="Đóng camera"
                  className="rounded-full p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-white"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="relative bg-zinc-950">
                {cameraError ? (
                  <div className="flex min-h-[280px] flex-col items-center justify-center gap-4 p-6 text-center">
                    <WarningCircle size={32} className="text-amber-400" />
                    <p className="max-w-md text-sm text-zinc-300">{cameraError}</p>
                    <button
                      type="button"
                      onClick={() => {
                        stopCameraStream();
                        cameraInputRef.current?.click();
                      }}
                      className="inline-flex h-11 items-center gap-2 rounded-full bg-emerald-500 px-5 text-sm font-semibold text-zinc-950 hover:bg-emerald-400"
                    >
                      <Camera size={17} weight="bold" />
                      <span>Mở camera mặc định của máy</span>
                    </button>
                  </div>
                ) : (
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className="aspect-video w-full object-cover"
                  />
                )}
              </div>

              {!cameraError && (
                <div className="flex items-center justify-between gap-3 border-t border-zinc-800 px-5 py-4">
                  <button
                    type="button"
                    onClick={() => {
                      stopCameraStream();
                      cameraInputRef.current?.click();
                    }}
                    className="text-xs font-medium text-zinc-300 hover:text-white"
                  >
                    Dùng app camera gốc
                  </button>
                  <button
                    type="button"
                    onClick={captureFromLiveCamera}
                    className="inline-flex h-11 items-center gap-2 rounded-full bg-emerald-500 px-6 text-sm font-semibold text-zinc-950 transition-transform hover:bg-emerald-400 active:scale-[0.98]"
                  >
                    <Camera size={18} weight="bold" />
                    <span>Chụp & Quét chữ</span>
                  </button>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
