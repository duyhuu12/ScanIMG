import type { SavedFlashcard, ScanResult, ScannerSettings } from "./types";

const FLASHCARDS_KEY = "hanzilens_flashcards_v1";
const HISTORY_KEY = "hanzilens_history_v1";
const SETTINGS_KEY = "hanzilens_settings_v1";

export const DEFAULT_SETTINGS: ScannerSettings = {
  ocrScript: "chi_sim+chi_tra",
  speechRate: 0.9,
  showToneColors: true,
  removeBackground: true,
  aiProvider: "local",
  aiApiEndpoint: "",
  aiApiKey: "",
  aiModel: "gemini-4-hydrogen",
};

export function loadFlashcards(): SavedFlashcard[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(FLASHCARDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveFlashcards(cards: SavedFlashcard[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(FLASHCARDS_KEY, JSON.stringify(cards));
  } catch {
    // Ignore quota errors cleanly
  }
}

export function loadScanHistory(): ScanResult[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveScanHistory(items: ScanResult[]): void {
  if (typeof window === "undefined") return;
  try {
    // Keep last 12 scans to avoid blowing localStorage quota
    window.localStorage.setItem(HISTORY_KEY, JSON.stringify(items.slice(0, 12)));
  } catch {
    // Ignore quota errors cleanly
  }
}

export function loadSettings(): ScannerSettings {
  if (typeof window === "undefined") return DEFAULT_SETTINGS;
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: ScannerSettings): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore quota errors cleanly
  }
}

export function exportFlashcardsToCsv(cards: SavedFlashcard[]): string {
  const escapeCell = (value: string) =>
    `"${(value ?? "").replace(/"/g, '""')}"`;

  const header = ["Hanzi", "Traditional", "Pinyin", "Meaning (VI)", "Part of Speech", "HSK", "Example"];
  const rows = cards.map((card) => [
    escapeCell(card.hanzi),
    escapeCell(card.traditional ?? ""),
    escapeCell(card.pinyin),
    escapeCell(card.meaningVi),
    escapeCell(card.partOfSpeech),
    escapeCell(card.hskLevel ? `HSK ${card.hskLevel}` : ""),
    escapeCell(card.exampleZh ? `${card.exampleZh} (${card.exampleVi ?? ""})` : ""),
  ]);

  return "\uFEFF" + [header.join(","), ...rows.map((r) => r.join(","))].join("\n");
}
