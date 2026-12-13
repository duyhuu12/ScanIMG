"use client";

import { useEffect, useState } from "react";
import {
  BookBookmark,
  Camera,
  Moon,
  Scan,
  Sun,
} from "@phosphor-icons/react";

interface NavbarProps {
  savedCount: number;
  onScanCtaClick: () => void;
  activeTab: "scanner" | "scenarios" | "deck";
}

export function Navbar({ savedCount, onScanCtaClick, activeTab }: NavbarProps) {
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    setIsDark(document.documentElement.classList.contains("dark"));
  }, []);

  const toggleTheme = () => {
    const next = !isDark;
    setIsDark(next);
    if (next) {
      document.documentElement.classList.add("dark");
      localStorage.setItem("hanzilens_theme", "dark");
    } else {
      document.documentElement.classList.remove("dark");
      localStorage.setItem("hanzilens_theme", "light");
    }
  };

  return (
    <header className="sticky top-0 z-40 h-16 border-b border-stone-200/80 bg-[#FAF9F6]/90 backdrop-blur-md dark:border-zinc-800/80 dark:bg-[#121413]/90">
      <div className="mx-auto flex h-full max-w-[1400px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <a
          href="#"
          className="flex items-center gap-2.5 text-[#181A18] dark:text-[#F2F3F1] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0E7C5B] rounded-lg"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0E7C5B] text-white">
            <Scan size={20} weight="bold" aria-hidden="true" />
          </span>
          <span className="text-base font-semibold tracking-tight whitespace-nowrap">
            HanziLens
          </span>
        </a>

        <nav
          aria-label="Điều hướng chính"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-stone-700 dark:text-zinc-300"
        >
          <a
            href="/scanner"
            aria-current={activeTab === "scanner" ? "page" : undefined}
            className={`transition-colors whitespace-nowrap ${activeTab === "scanner" ? "text-[#0E7C5B] dark:text-emerald-400" : "hover:text-[#0E7C5B] dark:hover:text-emerald-400"}`}
          >
            Máy quét ảnh
          </a>
          <a
            href="/scenarios"
            aria-current={activeTab === "scenarios" ? "page" : undefined}
            className={`transition-colors whitespace-nowrap ${activeTab === "scenarios" ? "text-[#0E7C5B] dark:text-emerald-400" : "hover:text-[#0E7C5B] dark:hover:text-emerald-400"}`}
          >
            Ứng dụng thực tế
          </a>
          <a
            href="/deck"
            aria-current={activeTab === "deck" ? "page" : undefined}
            className={`flex items-center gap-1.5 transition-colors whitespace-nowrap ${activeTab === "deck" ? "text-[#0E7C5B] dark:text-emerald-400" : "hover:text-[#0E7C5B] dark:hover:text-emerald-400"}`}
          >
            <span>Sổ từ vựng</span>
            {savedCount > 0 && (
              <span className="font-mono-meta inline-flex min-w-5 items-center justify-center rounded-full bg-emerald-700/10 px-1.5 py-0.5 text-xs font-medium text-[#0E7C5B] dark:bg-emerald-400/15 dark:text-emerald-300">
                {savedCount}
              </span>
            )}
          </a>
        </nav>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? "Chuyển sang giao diện sáng" : "Chuyển sang giao diện tối"}
            className="flex h-10 w-10 items-center justify-center rounded-full border border-stone-300 bg-white text-stone-700 transition-transform hover:border-stone-400 active:scale-[0.98] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-zinc-600"
          >
            {isDark ? (
              <Sun size={18} weight="regular" aria-hidden="true" />
            ) : (
              <Moon size={18} weight="regular" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={onScanCtaClick}
            className="inline-flex h-10 items-center gap-2 rounded-full bg-[#0E7C5B] px-4 sm:px-5 text-sm font-medium text-white transition-all hover:bg-[#0B664B] active:scale-[0.98] whitespace-nowrap dark:bg-emerald-500 dark:text-zinc-950 dark:hover:bg-emerald-400"
          >
            <Camera size={17} weight="bold" aria-hidden="true" />
            <span>Quét ảnh ngay</span>
          </button>
        </div>
      </div>

      {/* Mobile bottom navigation bar for thumb-friendly cross-platform usage */}
      <nav
        aria-label="Thanh điều hướng di động"
        className="fixed inset-x-0 bottom-0 z-40 flex h-16 items-center justify-around border-t border-stone-200 bg-[#FAF9F6]/95 px-2 backdrop-blur-md md:hidden dark:border-zinc-800 dark:bg-[#121413]/95"
      >
        <a
          href="/scanner"
          className="flex flex-col items-center justify-center gap-1 px-3 py-1.5 text-xs font-medium text-stone-700 hover:text-[#0E7C5B] dark:text-zinc-300 dark:hover:text-emerald-400"
        >
          <Camera size={20} weight="regular" aria-hidden="true" />
          <span>Máy quét</span>
        </a>
        <a
          href="/scenarios"
          className="flex flex-col items-center justify-center gap-1 px-3 py-1.5 text-xs font-medium text-stone-700 hover:text-[#0E7C5B] dark:text-zinc-300 dark:hover:text-emerald-400"
        >
          <Scan size={20} weight="regular" aria-hidden="true" />
          <span>Tình huống</span>
        </a>
        <a
          href="/deck"
          className="relative flex flex-col items-center justify-center gap-1 px-3 py-1.5 text-xs font-medium text-stone-700 hover:text-[#0E7C5B] dark:text-zinc-300 dark:hover:text-emerald-400"
        >
          <BookBookmark size={20} weight="regular" aria-hidden="true" />
          <span>Sổ từ ({savedCount})</span>
        </a>
      </nav>
    </header>
  );
}
