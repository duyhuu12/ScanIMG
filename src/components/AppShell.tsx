"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { analyzeVocabularyFromText } from "@/lib/chinese-analyzer";
import {
  DEFAULT_SETTINGS,
  loadFlashcards,
  loadSettings,
  saveFlashcards,
  saveSettings,
} from "@/lib/storage";
import type {
  SavedFlashcard,
  ScanResult,
  ScannerSettings,
  VocabEntry,
} from "@/lib/types";
import { FlashcardDeck } from "./FlashcardDeck";
import { HeroSection } from "./HeroSection";
import { Navbar } from "./Navbar";
import { ScenariosBento } from "./ScenariosBento";
import { ScannerWorkspace } from "./ScannerWorkspace";

export function AppShell() {
  const pathname = usePathname();
  const router = useRouter();
  const activeTab = pathname === "/deck" ? "deck" : pathname === "/scenarios" ? "scenarios" : "scanner";
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [savedCards, setSavedCards] = useState<SavedFlashcard[]>([]);
  const [settings, setSettings] = useState<ScannerSettings>(DEFAULT_SETTINGS);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setSavedCards(loadFlashcards());
    setSettings(loadSettings());
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (hydrated) {
      saveFlashcards(savedCards);
    }
  }, [savedCards, hydrated]);

  const handleUpdateSettings = useCallback((next: ScannerSettings) => {
    setSettings(next);
    saveSettings(next);
  }, []);

  const savedIds = useMemo(
    () => new Set(savedCards.map((c) => c.id)),
    [savedCards]
  );

  const handleToggleSaveWord = useCallback(
    (entry: VocabEntry, sourceLabel?: string) => {
      setSavedCards((prev) => {
        const exists = prev.some((c) => c.id === entry.id);
        if (exists) {
          return prev.filter((c) => c.id !== entry.id);
        }
        const nextCard: SavedFlashcard = {
          ...entry,
          savedAt: Date.now(),
          mastery: "new",
          reviewCount: 0,
          sourceImageLabel: sourceLabel,
        };
        return [nextCard, ...prev];
      });
    },
    []
  );

  const handleSaveAllWords = useCallback(
    (entries: VocabEntry[], sourceLabel?: string) => {
      setSavedCards((prev) => {
        const existingIds = new Set(prev.map((c) => c.id));
        const additions: SavedFlashcard[] = entries
          .filter((e) => !existingIds.has(e.id))
          .map((e) => ({
            ...e,
            savedAt: Date.now(),
            mastery: "new",
            reviewCount: 0,
            sourceImageLabel: sourceLabel,
          }));
        return [...additions, ...prev];
      });
    },
    []
  );

  const handleUpdateMastery = useCallback(
    (id: string, mastery: SavedFlashcard["mastery"]) => {
      setSavedCards((prev) =>
        prev.map((c) =>
          c.id === id
            ? { ...c, mastery, reviewCount: c.reviewCount + 1 }
            : c
        )
      );
    },
    []
  );

  const handleDeleteCard = useCallback((id: string) => {
    setSavedCards((prev) => prev.filter((c) => c.id !== id));
  }, []);

  const handleLoadStarterDeck = useCallback(() => {
    const starterEntries = analyzeVocabularyFromText(
      "你好 谢谢 请问 菜单 地铁站 学习"
    );
    handleSaveAllWords(starterEntries, "Bộ HSK khởi đầu");
  }, [handleSaveAllWords]);

  const handleScanComplete = useCallback((_result: ScanResult) => {
    // Hook ready for future scan history extension
  }, []);

  const handleScanCtaClick = useCallback(() => {
    if (pathname !== "/scanner") router.push("/scanner");
    else document.getElementById("scanner")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [pathname, router]);

  return (
    <>
      <Navbar
        savedCount={savedCards.length}
        onScanCtaClick={handleScanCtaClick}
        activeTab={activeTab}
      />

      <main className="min-h-[calc(100dvh-4rem)]">
        {activeTab === "scanner" && <>
        <HeroSection onScanCtaClick={handleScanCtaClick} />

        <ScannerWorkspace
          settings={settings}
          onUpdateSettings={handleUpdateSettings}
          savedIds={savedIds}
          onToggleSaveWord={handleToggleSaveWord}
          onSaveAllWords={handleSaveAllWords}
          onScanComplete={handleScanComplete}
          fileInputRef={fileInputRef}
        />

        </>}

        {activeTab === "scenarios" && <ScenariosBento />}

        {activeTab === "deck" && <FlashcardDeck
          cards={savedCards}
          speechRate={settings.speechRate}
          showToneColors={settings.showToneColors}
          onUpdateMastery={handleUpdateMastery}
          onDeleteCard={handleDeleteCard}
          onLoadStarterDeck={handleLoadStarterDeck}
        />}
      </main>
    </>
  );
}
