"use client";

import { motion, useReducedMotion } from "motion/react";
import { ArrowRight, Camera } from "@phosphor-icons/react";

interface HeroSectionProps {
  onScanCtaClick: () => void;
}

export function HeroSection({ onScanCtaClick }: HeroSectionProps) {
  const reduce = useReducedMotion();

  return (
    <section className="relative mx-auto max-w-[1400px] px-4 pt-10 pb-14 sm:px-6 lg:px-8 lg:pt-16 lg:pb-20">
      <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
        <motion.div
          initial={reduce ? false : { opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
          className="lg:col-span-7 flex flex-col items-start"
        >
          <p className="font-mono-meta mb-4 text-[11px] font-medium uppercase tracking-[0.18em] text-[#0E7C5B] dark:text-emerald-400">
            HỌC TIẾNG TRUNG QUA ẢNH
          </p>

          <h1 className="max-w-[16ch] text-4xl font-bold tracking-tight text-[#181A18] leading-[1.08] sm:text-5xl lg:text-[3.5rem] dark:text-[#F2F3F1]">
            Chụp ảnh chữ Hán, học ngay từ vựng.
          </h1>

          <p className="mt-5 max-w-[52ch] text-base leading-relaxed text-stone-600 sm:text-lg dark:text-zinc-400">
            Quét ảnh thực đơn, biển hiệu hoặc trang sách để lấy từ vựng tiếng Trung và Pinyin tức thì.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3.5">
            <button
              type="button"
              onClick={onScanCtaClick}
              className="inline-flex h-12 items-center gap-2.5 rounded-full bg-[#0E7C5B] px-6 text-sm font-semibold text-white transition-all hover:bg-[#0B664B] active:scale-[0.98] whitespace-nowrap dark:bg-emerald-500 dark:text-zinc-950 dark:hover:bg-emerald-400"
            >
              <Camera size={18} weight="bold" aria-hidden="true" />
              <span>Quét ảnh ngay</span>
            </button>

            <a
              href="#scenarios"
              className="inline-flex h-12 items-center gap-2 rounded-full border border-stone-300 bg-white px-6 text-sm font-medium text-[#181A18] transition-all hover:border-stone-400 hover:bg-stone-50 active:scale-[0.98] whitespace-nowrap dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:border-zinc-600 dark:hover:bg-zinc-800"
            >
              <span>Xem tình huống</span>
              <ArrowRight size={16} weight="regular" aria-hidden="true" />
            </a>
          </div>
        </motion.div>

        <motion.div
          initial={reduce ? false : { opacity: 0, scale: 0.98 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.65, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
          className="lg:col-span-5"
        >
          <div className="overflow-hidden rounded-2xl border border-stone-200 bg-stone-100 dark:border-zinc-800 dark:bg-zinc-900">
            <img
              src="https://picsum.photos/seed/hanzi-book-desk/1200/900"
              alt="Bàn học tiếng Trung với sách và điện thoại chụp ảnh tra từ vựng"
              width={1200}
              height={900}
              loading="eager"
              className="aspect-[4/3] w-full object-cover"
            />
          </div>
        </motion.div>
      </div>
    </section>
  );
}
