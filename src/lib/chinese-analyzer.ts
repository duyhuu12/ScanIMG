import { pinyin } from "pinyin-pro";
import { HANZI_CHAR_GLOSS, ZH_VI_DICT } from "./cedict-vi";
import type { CharBreakdown, ToneNumber, VocabEntry } from "./types";

const CJK_REGEX = /[\u4e00-\u9fff\u3400-\u4dbf]/;
const CJK_RUN_REGEX = /[\u4e00-\u9fff\u3400-\u4dbf]+/g;

// Build a reverse lookup for traditional -> simplified keys present in ZH_VI_DICT
const TRAD_TO_SIMP: Record<string, string> = {};
for (const [simp, rec] of Object.entries(ZH_VI_DICT)) {
  if (rec.trad) {
    TRAD_TO_SIMP[rec.trad] = simp;
  }
}

const MAX_DICT_LEN = Object.keys(ZH_VI_DICT).reduce(
  (max, key) => Math.max(max, key.length),
  1
);

export function containsChinese(text: string): boolean {
  return CJK_REGEX.test(text);
}

/**
 * Segments a Chinese text chunk using dictionary longest-match combined with
 * Intl.Segmenter("zh-Hans") so multi-character phrases remain intact.
 */
export function segmentChineseText(input: string): string[] {
  const runs = input.match(CJK_RUN_REGEX);
  if (!runs) return [];

  const segmenter =
    typeof Intl !== "undefined" && "Segmenter" in Intl
      ? new Intl.Segmenter("zh-Hans", { granularity: "word" })
      : null;

  const tokens: string[] = [];

  for (const run of runs) {
    let i = 0;
    while (i < run.length) {
      let matched = "";
      const maxLen = Math.min(MAX_DICT_LEN, run.length - i);
      for (let len = maxLen; len >= 2; len--) {
        const slice = run.slice(i, i + len);
        if (ZH_VI_DICT[slice] || TRAD_TO_SIMP[slice]) {
          matched = slice;
          break;
        }
      }

      if (matched) {
        tokens.push(matched);
        i += matched.length;
        continue;
      }

      // Collect contiguous unmatched span up to next dictionary hit
      let spanEnd = i + 1;
      while (spanEnd < run.length) {
        let hitAhead = false;
        const aheadMax = Math.min(MAX_DICT_LEN, run.length - spanEnd);
        for (let len = aheadMax; len >= 2; len--) {
          const slice = run.slice(spanEnd, spanEnd + len);
          if (ZH_VI_DICT[slice] || TRAD_TO_SIMP[slice]) {
            hitAhead = true;
            break;
          }
        }
        if (hitAhead) break;
        spanEnd++;
      }

      const span = run.slice(i, spanEnd);
      if (segmenter) {
        for (const seg of segmenter.segment(span)) {
          if (containsChinese(seg.segment)) {
            tokens.push(seg.segment);
          }
        }
      } else {
        for (const ch of span) {
          tokens.push(ch);
        }
      }
      i = spanEnd;
    }
  }

  return tokens;
}

function normalizeTone(num: number): ToneNumber {
  if (num === 1 || num === 2 || num === 3 || num === 4) return num;
  return 5;
}

export function buildCharBreakdowns(hanzi: string): CharBreakdown[] {
  const allData = pinyin(hanzi, { type: "all" });
  return allData.map((item) => {
    const ch = item.origin;
    const simpChar = TRAD_TO_SIMP[ch] ?? ch;
    return {
      char: ch,
      pinyin: item.pinyin || ch,
      tone: normalizeTone(item.num),
      meaning: HANZI_CHAR_GLOSS[simpChar] ?? HANZI_CHAR_GLOSS[ch],
    };
  });
}

function inferMeaningFromChars(chars: CharBreakdown[]): string {
  const glosses = chars
    .map((c) => c.meaning)
    .filter((m): m is string => Boolean(m));
  if (glosses.length > 0) {
    return `Ghép nghĩa: ${glosses.join(" + ")}`;
  }
  return "Từ nhận diện từ ảnh (nhấn vào từng chữ để tra sâu hơn)";
}

export function analyzeVocabularyFromText(rawText: string): VocabEntry[] {
  const tokens = segmentChineseText(rawText);
  const counts = new Map<string, number>();

  for (const token of tokens) {
    counts.set(token, (counts.get(token) ?? 0) + 1);
  }

  const entries: VocabEntry[] = [];

  for (const [token, count] of counts.entries()) {
    const simpKey = TRAD_TO_SIMP[token] ?? token;
    const dictRec = ZH_VI_DICT[simpKey] ?? ZH_VI_DICT[token];
    const chars = buildCharBreakdowns(token);
    const fullPinyin = pinyin(token, { toneType: "symbol" });
    const plainPinyin = pinyin(token, { toneType: "none" });
    const tones = chars.map((c) => c.tone);

    entries.push({
      id: `voc-${token}`,
      hanzi: token,
      traditional: dictRec?.trad && dictRec.trad !== token ? dictRec.trad : undefined,
      pinyin: fullPinyin,
      pinyinPlain: plainPinyin,
      tones,
      meaningVi: dictRec ? dictRec.vi : inferMeaningFromChars(chars),
      partOfSpeech: dictRec ? dictRec.pos : token.length === 1 ? "đơn tự" : "cụm từ",
      hskLevel: dictRec ? dictRec.hsk : null,
      exampleZh: dictRec?.exZh,
      examplePinyin: dictRec?.exPy,
      exampleVi: dictRec?.exVi,
      chars,
      frequencyInScan: count,
      inDictionary: Boolean(dictRec),
    });
  }

  // Sort: dictionary hits first, then multi-char words, then frequency
  entries.sort((a, b) => {
    if (a.inDictionary !== b.inDictionary) return a.inDictionary ? -1 : 1;
    if (a.hanzi.length !== b.hanzi.length) return b.hanzi.length - a.hanzi.length;
    return b.frequencyInScan - a.frequencyInScan;
  });

  return entries;
}

export function detectScriptMode(text: string): "simplified" | "traditional" | "mixed" {
  let hasTrad = false;
  let hasSimpOnly = false;
  for (const ch of text) {
    if (TRAD_TO_SIMP[ch]) hasTrad = true;
    for (const rec of Object.values(ZH_VI_DICT)) {
      if (rec.trad && rec.trad.includes(ch) && !text.includes(rec.trad)) {
        // lightweight check
      }
    }
  }
  // Check whole words for traditional forms
  for (const rec of Object.values(ZH_VI_DICT)) {
    if (rec.trad && text.includes(rec.trad)) {
      hasTrad = true;
    }
  }
  for (const simp of Object.keys(ZH_VI_DICT)) {
    const rec = ZH_VI_DICT[simp];
    if (rec.trad && rec.trad !== simp && text.includes(simp)) {
      hasSimpOnly = true;
    }
  }
  if (hasTrad && hasSimpOnly) return "mixed";
  if (hasTrad) return "traditional";
  return "simplified";
}

export function speakChinese(text: string, rate = 0.9): void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "zh-CN";
    utterance.rate = rate;
    const voices = window.speechSynthesis.getVoices();
    const zhVoice =
      voices.find((v) => v.lang.toLowerCase().startsWith("zh-cn")) ??
      voices.find((v) => v.lang.toLowerCase().startsWith("zh"));
    if (zhVoice) {
      utterance.voice = zhVoice;
    }
    window.speechSynthesis.speak(utterance);
  } catch {
    // Ignore speech synthesis errors on unsupported browsers
  }
}

export function getToneColorClass(tone: ToneNumber): string {
  switch (tone) {
    case 1:
      return "text-emerald-700 dark:text-emerald-400";
    case 2:
      return "text-sky-700 dark:text-sky-400";
    case 3:
      return "text-amber-700 dark:text-amber-400";
    case 4:
      return "text-rose-700 dark:text-rose-400";
    default:
      return "text-zinc-600 dark:text-zinc-400";
  }
}
