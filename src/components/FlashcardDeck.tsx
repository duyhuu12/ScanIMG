"use client";

import { useMemo, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  ArrowCounterClockwise,
  ArrowsLeftRight,
  BookOpen,
  CheckCircle,
  DownloadSimple,
  SpeakerHigh,
  Trash,
} from "@phosphor-icons/react";
import { getToneColorClass, speakChinese } from "@/lib/chinese-analyzer";
import { exportFlashcardsToCsv } from "@/lib/storage";
import type { SavedFlashcard } from "@/lib/types";

interface FlashcardDeckProps {
  cards: SavedFlashcard[];
  speechRate: number;
  showToneColors: boolean;
  onUpdateMastery: (id: string, mastery: SavedFlashcard["mastery"]) => void;
  onDeleteCard: (id: string) => void;
  onLoadStarterDeck: () => void;
}

export function FlashcardDeck({
  cards,
  speechRate,
  showToneColors,
  onUpdateMastery,
  onDeleteCard,
  onLoadStarterDeck,
}: FlashcardDeckProps) {
  const reduce = useReducedMotion();
  const [studyIndex, setStudyIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [masteryFilter, setMasteryFilter] = useState<
    "all" | "new" | "learning" | "mastered"
  >("all");

  const filteredCards = useMemo(() => {
    if (masteryFilter === "all") return cards;
    return cards.filter((c) => c.mastery === masteryFilter);
  }, [cards, masteryFilter]);

  const safeIndex =
    filteredCards.length > 0 ? studyIndex % filteredCards.length : 0;
  const activeCard = filteredCards[safeIndex];

  const handleNextCard = (nextMastery?: SavedFlashcard["mastery"]) => {
    if (activeCard && nextMastery) {
      onUpdateMastery(activeCard.id, nextMastery);
    }
    setIsFlipped(false);
    setStudyIndex((i) => (filteredCards.length > 0 ? (i + 1) % filteredCards.length : 0));
  };

  const handleExportCsv = () => {
    if (cards.length === 0) return;
    const csv = exportFlashcardsToCsv(cards);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `hanzilens-tu-vung-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section
      id="deck"
      className="mx-auto max-w-[1400px] px-4 py-12 sm:px-6 lg:px-8 lg:py-20"
    >
      <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#181A18] sm:text-3xl dark:text-[#F2F3F1]">
            Sổ từ vựng & Thẻ ôn tập
          </h2>
          <p className="mt-2 max-w-[58ch] text-sm leading-relaxed text-stone-600 sm:text-base dark:text-zinc-400">
            Mọi từ vựng đã lưu được giữ ngay trên thiết bị của bạn và có thể xuất ra tệp CSV để nhập vào Anki.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {cards.length > 0 && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex h-10 items-center gap-2 rounded-full border border-stone-300 bg-white px-4 text-xs font-semibold text-[#181A18] transition-all hover:border-stone-400 active:scale-[0.98] whitespace-nowrap dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
            >
              <DownloadSimple size={16} weight="regular" aria-hidden="true" />
              <span>Xuất Anki CSV ({cards.length})</span>
            </button>
          )}
        </div>
      </div>

      {cards.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-stone-200 bg-white px-6 py-14 text-center dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-700/10 text-[#0E7C5B] dark:bg-emerald-400/15 dark:text-emerald-400">
            <BookOpen size={24} weight="regular" aria-hidden="true" />
          </div>
          <h3 className="mt-4 text-base font-semibold text-[#181A18] dark:text-[#F2F3F1]">
            Sổ từ vựng của bạn đang trống
          </h3>
          <p className="mt-1.5 max-w-[46ch] text-sm text-stone-600 dark:text-zinc-400">
            Quét một bức ảnh ở phía trên và nhấn biểu tượng đánh dấu để lưu từ mới, hoặc nạp nhanh bộ từ cơ bản để thử chế độ lật thẻ.
          </p>
          <button
            type="button"
            onClick={onLoadStarterDeck}
            className="mt-5 inline-flex h-11 items-center gap-2 rounded-full border border-[#0E7C5B] bg-emerald-700/5 px-5 text-sm font-semibold text-[#0E7C5B] transition-colors hover:bg-[#0E7C5B] hover:text-white active:scale-[0.98] dark:border-emerald-500 dark:bg-emerald-500/10 dark:text-emerald-300 dark:hover:bg-emerald-500 dark:hover:text-zinc-950"
          >
            <span>Nạp 6 từ vựng HSK mẫu</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
          {/* Interactive Flashcard Study Card */}
          <div className="lg:col-span-5">
            <div className="rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 dark:border-zinc-800 dark:bg-zinc-900">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-stone-600 dark:text-zinc-400">
                  Chế độ lật thẻ
                </span>
                <span className="font-mono-meta text-xs text-stone-500 dark:text-zinc-400">
                  {filteredCards.length > 0
                    ? `${safeIndex + 1} / ${filteredCards.length}`
                    : "0 / 0"}
                </span>
              </div>

              {activeCard ? (
                <div className="mt-4">
                  <motion.div
                    key={`${activeCard.id}-${isFlipped ? "back" : "front"}`}
                    initial={reduce ? false : { opacity: 0.7, scale: 0.98 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
                    onClick={() => setIsFlipped((f) => !f)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setIsFlipped((f) => !f);
                      }
                    }}
                    className="flex min-h-[240px] cursor-pointer flex-col items-center justify-center rounded-xl border border-stone-200 bg-[#FAF9F6] p-6 text-center transition-colors hover:border-[#0E7C5B] dark:border-zinc-800 dark:bg-zinc-950 dark:hover:border-emerald-500"
                  >
                    <span className="font-hanzi text-5xl font-bold tracking-tight text-[#181A18] dark:text-[#F2F3F1]">
                      {activeCard.hanzi}
                    </span>

                    {!isFlipped ? (
                      <p className="mt-4 flex items-center gap-1.5 text-xs font-medium text-stone-500 dark:text-zinc-400">
                        <ArrowsLeftRight size={14} aria-hidden="true" />
                        <span>Nhấn vào thẻ để xem Pinyin và nghĩa</span>
                      </p>
                    ) : (
                      <div className="mt-4 flex flex-col items-center gap-1.5">
                        <div className="flex flex-wrap justify-center gap-1 font-mono-meta text-base font-semibold">
                          {activeCard.chars.map((c, idx) => (
                            <span
                              key={`${c.char}-${idx}`}
                              className={
                                showToneColors
                                  ? getToneColorClass(c.tone)
                                  : "text-[#0E7C5B] dark:text-emerald-400"
                              }
                            >
                              {c.pinyin}
                            </span>
                          ))}
                        </div>
                        <p className="text-base font-semibold text-[#181A18] dark:text-zinc-100">
                          {activeCard.meaningVi}
                        </p>
                        {activeCard.exampleZh && (
                          <p className="font-hanzi mt-1 text-xs text-stone-600 dark:text-zinc-400">
                            {activeCard.exampleZh}
                          </p>
                        )}
                      </div>
                    )}
                  </motion.div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => speakChinese(activeCard.hanzi, speechRate)}
                      className="inline-flex h-10 items-center gap-2 rounded-full border border-stone-300 bg-[#FAF9F6] px-4 text-xs font-medium text-stone-800 hover:border-[#0E7C5B] active:scale-[0.98] dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
                    >
                      <SpeakerHigh size={15} weight="regular" />
                      <span>Nghe</span>
                    </button>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleNextCard("learning")}
                        className="inline-flex h-10 items-center gap-1.5 rounded-full border border-amber-600/30 bg-amber-50 px-3.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 active:scale-[0.98] dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-300"
                      >
                        <ArrowCounterClockwise size={14} />
                        <span>Ôn lại</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleNextCard("mastered")}
                        className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#0E7C5B] px-4 text-xs font-semibold text-white hover:bg-[#0B664B] active:scale-[0.98] dark:bg-emerald-500 dark:text-zinc-950 dark:hover:bg-emerald-400"
                      >
                        <CheckCircle size={15} weight="bold" />
                        <span>Đã thuộc</span>
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <p className="mt-6 text-sm text-stone-600 dark:text-zinc-400">
                  Không có thẻ nào trong nhóm trạng thái này.
                </p>
              )}
            </div>
          </div>

          {/* Saved Vocabulary Grid */}
          <div className="lg:col-span-7 rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 pb-4 dark:border-zinc-800">
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ["all", `Tất cả (${cards.length})`],
                    ["new", "Mới lưu"],
                    ["learning", "Đang ôn"],
                    ["mastered", "Đã thuộc"],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setMasteryFilter(key);
                      setStudyIndex(0);
                      setIsFlipped(false);
                    }}
                    className={`h-9 rounded-full px-3.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      masteryFilter === key
                        ? "bg-[#181A18] text-white dark:bg-zinc-100 dark:text-zinc-950"
                        : "border border-stone-300 bg-[#FAF9F6] text-stone-700 hover:border-stone-400 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {filteredCards.map((card, idx) => (
                <div
                  key={card.id}
                  className="flex items-start justify-between gap-3 rounded-xl border border-stone-200 bg-[#FAF9F6] p-3.5 dark:border-zinc-800 dark:bg-zinc-950"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setStudyIndex(idx);
                      setIsFlipped(false);
                    }}
                    className="flex-1 text-left"
                  >
                    <div className="flex items-baseline gap-2">
                      <span className="font-hanzi text-2xl font-bold text-[#181A18] dark:text-[#F2F3F1]">
                        {card.hanzi}
                      </span>
                      <span className="font-mono-meta text-xs font-medium text-[#0E7C5B] dark:text-emerald-400">
                        {card.pinyin}
                      </span>
                    </div>
                    <p className="mt-1 text-xs font-medium text-stone-700 dark:text-zinc-300">
                      {card.meaningVi}
                    </p>
                  </button>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => speakChinese(card.hanzi, speechRate)}
                      aria-label={`Phát âm ${card.hanzi}`}
                      className="flex h-8 w-8 items-center justify-center rounded-full text-stone-600 hover:bg-stone-200/70 dark:text-zinc-400 dark:hover:bg-zinc-800"
                    >
                      <SpeakerHigh size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteCard(card.id)}
                      aria-label={`Xóa ${card.hanzi}`}
                      className="flex h-8 w-8 items-center justify-center rounded-full text-stone-500 hover:bg-rose-100 hover:text-rose-700 dark:text-zinc-400 dark:hover:bg-rose-950/60 dark:hover:text-rose-300"
                    >
                      <Trash size={15} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
