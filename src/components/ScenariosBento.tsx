"use client";

import { motion, useReducedMotion } from "motion/react";
import {
  Desktop,
  DeviceMobile,
  DeviceTablet,
  SpeakerHigh,
} from "@phosphor-icons/react";
import { speakChinese } from "@/lib/chinese-analyzer";

const TONE_SAMPLES = [
  {
    tone: 1,
    hanzi: "妈",
    pinyin: "mā",
    meaning: "mẹ (thanh 1 - ngang cao)",
    colorClass: "text-emerald-300",
    dotClass: "bg-emerald-400",
  },
  {
    tone: 2,
    hanzi: "麻",
    pinyin: "má",
    meaning: "cây gai / tê (thanh 2 - đi lên)",
    colorClass: "text-sky-300",
    dotClass: "bg-sky-400",
  },
  {
    tone: 3,
    hanzi: "马",
    pinyin: "mǎ",
    meaning: "con ngựa (thanh 3 - xuống rồi lên)",
    colorClass: "text-amber-300",
    dotClass: "bg-amber-400",
  },
  {
    tone: 4,
    hanzi: "骂",
    pinyin: "mà",
    meaning: "mắng (thanh 4 - dứt khoát xuống)",
    colorClass: "text-rose-300",
    dotClass: "bg-rose-400",
  },
];

export function ScenariosBento() {
  const reduce = useReducedMotion();

  return (
    <section
      id="scenarios"
      className="mx-auto max-w-[1400px] px-4 py-12 sm:px-6 lg:px-8 lg:py-20"
    >
      <div className="mb-10">
        <p className="font-mono-meta mb-3 text-[11px] font-medium uppercase tracking-[0.18em] text-[#0E7C5B] dark:text-emerald-400">
          ỨNG DỤNG THỰC TẾ
        </p>
        <h2 className="max-w-[24ch] text-2xl font-bold tracking-tight text-[#181A18] sm:text-3xl lg:text-4xl dark:text-[#F2F3F1]">
          Từ phố xá đến bàn học, mọi khung hình đều thành bài học.
        </h2>
      </div>

      {/* Exact 4-cell Asymmetric Bento Grid with explicit mobile single-column collapse */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-12">
        {/* Cell 1 (7 cols): Street sign photography */}
        <motion.article
          initial={reduce ? false : { opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.25 }}
          transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
          className="md:col-span-7 flex flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white dark:border-zinc-800 dark:bg-zinc-900"
        >
          <div className="overflow-hidden bg-stone-100 dark:bg-zinc-950">
            <img
              src="https://picsum.photos/seed/taipei-street-signs/1200/720"
              alt="Biển hiệu đường phố và cửa tiệm bằng chữ Hán"
              width={1200}
              height={720}
              loading="lazy"
              className="aspect-[16/9] w-full object-cover"
            />
          </div>
          <div className="p-6">
            <h3 className="text-lg font-semibold text-[#181A18] dark:text-[#F2F3F1]">
              Biển hiệu, nhà ga và bảng chỉ dẫn
            </h3>
            <p className="mt-2 max-w-[54ch] text-sm leading-relaxed text-stone-600 dark:text-zinc-400">
              Hỗ trợ đồng thời Giản thể lẫn Phồn thể. Chụp nhanh bảng chỉ dẫn ở sân bay hoặc cửa hàng để tách riêng từng cụm danh từ cần nhớ.
            </p>
          </div>
        </motion.article>

        {/* Cell 2 (5 cols): Dark-tinted interactive Tone Color Guide */}
        <motion.article
          initial={reduce ? false : { opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.25 }}
          transition={{ duration: 0.5, delay: 0.06, ease: [0.16, 1, 0.3, 1] }}
          className="md:col-span-5 flex flex-col justify-between rounded-2xl border border-zinc-800 bg-[#181E1B] p-6 text-[#F2F3F1]"
        >
          <div>
            <h3 className="text-lg font-semibold">
              Mã màu 4 thanh điệu trực quan
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-zinc-300">
              Nhấn vào từng chữ bên dưới để nghe sự khác biệt giữa 4 thanh điệu tiếng Phổ thông.
            </p>
          </div>

          <div className="mt-6 grid grid-cols-2 gap-2.5">
            {TONE_SAMPLES.map((item) => (
              <button
                key={item.tone}
                type="button"
                onClick={() => speakChinese(item.hanzi, 0.85)}
                className="flex flex-col items-start rounded-xl border border-zinc-700/80 bg-zinc-900/80 p-3.5 text-left transition-all hover:border-emerald-500/60 active:scale-[0.98]"
              >
                <div className="flex w-full items-center justify-between">
                  <span className="font-hanzi text-2xl font-bold text-white">
                    {item.hanzi}
                  </span>
                  <SpeakerHigh
                    size={15}
                    className="text-zinc-400"
                    aria-hidden="true"
                  />
                </div>
                <span className={`font-mono-meta mt-1 text-sm font-medium ${item.colorClass}`}>
                  {item.pinyin}
                </span>
                <span className="mt-1 text-[11px] leading-snug text-zinc-400">
                  {item.meaning}
                </span>
              </button>
            ))}
          </div>
        </motion.article>

        {/* Cell 3 (5 cols): Cross-platform PWA & browser surface */}
        <motion.article
          initial={reduce ? false : { opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.25 }}
          transition={{ duration: 0.5, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
          className="md:col-span-5 flex flex-col justify-between rounded-2xl border border-emerald-800/15 bg-emerald-50/70 p-6 dark:border-emerald-500/20 dark:bg-emerald-950/25"
        >
          <div>
            <h3 className="text-lg font-semibold text-[#181A18] dark:text-[#F2F3F1]">
              Dùng mượt trên mọi thiết bị
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-stone-700 dark:text-zinc-300">
              Không cần cài đặt rườm rà. Mở bằng trình duyệt trên điện thoại, máy tính bảng hoặc thêm vào màn hình chính như ứng dụng độc lập.
            </p>
          </div>

          <div className="mt-6 flex flex-col gap-3">
            <div className="flex items-center gap-3 rounded-xl border border-stone-200/80 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-zinc-900">
              <DeviceMobile
                size={22}
                className="shrink-0 text-[#0E7C5B] dark:text-emerald-400"
                aria-hidden="true"
              />
              <div>
                <p className="text-sm font-semibold text-[#181A18] dark:text-zinc-100">
                  iOS Safari & Android Chrome
                </p>
                <p className="text-xs text-stone-600 dark:text-zinc-400">
                  Chụp camera sau trực tiếp, thanh điều hướng ngón cái
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 rounded-xl border border-stone-200/80 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-zinc-900">
              <DeviceTablet
                size={22}
                className="shrink-0 text-[#0E7C5B] dark:text-emerald-400"
                aria-hidden="true"
              />
              <div>
                <p className="text-sm font-semibold text-[#181A18] dark:text-zinc-100">
                  iPad & Máy tính bảng
                </p>
                <p className="text-xs text-stone-600 dark:text-zinc-400">
                  Chia đôi màn hình vừa đọc PDF vừa tra từ vựng
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 rounded-xl border border-stone-200/80 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-zinc-900">
              <Desktop
                size={22}
                className="shrink-0 text-[#0E7C5B] dark:text-emerald-400"
                aria-hidden="true"
              />
              <div>
                <p className="text-sm font-semibold text-[#181A18] dark:text-zinc-100">
                  Windows, macOS & Linux
                </p>
                <p className="text-xs text-stone-600 dark:text-zinc-400">
                  Dán ảnh chụp màn hình bằng Ctrl+V và xuất file CSV sang Anki
                </p>
              </div>
            </div>
          </div>
        </motion.article>

        {/* Cell 4 (7 cols): Menu & Textbook photo */}
        <motion.article
          initial={reduce ? false : { opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.25 }}
          transition={{ duration: 0.5, delay: 0.12, ease: [0.16, 1, 0.3, 1] }}
          className="md:col-span-7 flex flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white dark:border-zinc-800 dark:bg-zinc-900"
        >
          <div className="overflow-hidden bg-stone-100 dark:bg-zinc-950">
            <img
              src="https://picsum.photos/seed/ceramic-tea-menu/1200/720"
              alt="Thực đơn trà và đồ ăn tiếng Trung trên bàn đá"
              width={1200}
              height={720}
              loading="lazy"
              className="aspect-[16/9] w-full object-cover"
            />
          </div>
          <div className="p-6">
            <h3 className="text-lg font-semibold text-[#181A18] dark:text-[#F2F3F1]">
              Thực đơn quán ăn và trang sách giáo trình
            </h3>
            <p className="mt-2 max-w-[54ch] text-sm leading-relaxed text-stone-600 dark:text-zinc-400">
              Tự động phân tách cụm từ ghép như món ăn, gia vị hay từ vựng HSK 1-4 để bạn hiểu ngữ cảnh thay vì dịch từng chữ rời rạc.
            </p>
          </div>
        </motion.article>
      </div>
    </section>
  );
}
