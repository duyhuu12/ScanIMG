export type ToneNumber = 1 | 2 | 3 | 4 | 5;

export interface CharBreakdown {
  char: string;
  pinyin: string;
  tone: ToneNumber;
  meaning?: string;
}

export interface VocabEntry {
  id: string;
  hanzi: string;
  traditional?: string;
  pinyin: string;
  pinyinPlain: string;
  tones: ToneNumber[];
  meaningVi: string;
  partOfSpeech: string;
  hskLevel: number | null;
  exampleZh?: string;
  examplePinyin?: string;
  exampleVi?: string;
  chars: CharBreakdown[];
  frequencyInScan: number;
  inDictionary: boolean;
}

export interface ScanLineResult {
  text: string;
  confidence: number;
  bbox?: {
    x0: number;
    y0: number;
    x1: number;
    y1: number;
  };
  words: string[];
}

export interface ScanResult {
  id: string;
  createdAt: number;
  sourceName: string;
  rawText: string;
  confidence: number;
  durationMs: number;
  scriptMode: "simplified" | "traditional" | "mixed";
  lines: ScanLineResult[];
  vocab: VocabEntry[];
  mode: "local-ocr" | "ai-vision";
}

export interface SavedFlashcard extends VocabEntry {
  savedAt: number;
  mastery: "new" | "learning" | "mastered";
  reviewCount: number;
  sourceImageLabel?: string;
}

export type AiProvider = "local" | "gemini" | "openai" | "custom" | "server";

export interface ScannerSettings {
  ocrScript: "chi_sim" | "chi_tra" | "chi_sim+chi_tra";
  speechRate: number;
  showToneColors: boolean;
  removeBackground: boolean;
  aiProvider: AiProvider;
  aiApiEndpoint: string;
  aiApiKey: string;
  aiModel: string;
}
