import { Scan } from "@phosphor-icons/react/dist/ssr";

export function Footer() {
  return (
    <footer className="border-t border-stone-200 bg-[#FAF9F6] pt-10 pb-24 md:pb-12 dark:border-zinc-800 dark:bg-[#121413]">
      <div className="mx-auto flex max-w-[1400px] flex-col gap-6 px-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#0E7C5B] text-white">
            <Scan size={19} weight="bold" aria-hidden="true" />
          </span>
          <div>
            <p className="text-sm font-semibold text-[#181A18] dark:text-[#F2F3F1]">
              HanziLens
            </p>
            <p className="mt-0.5 max-w-[46ch] text-xs leading-relaxed text-stone-600 dark:text-zinc-400">
              Công cụ quét ảnh chữ Hán thành từ vựng tiếng Trung, xử lý trực tiếp trên trình duyệt và tôn trọng quyền riêng tư của người học.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-6 text-xs font-medium text-stone-600 dark:text-zinc-400">
          <a
            href="#scanner"
            className="hover:text-[#0E7C5B] dark:hover:text-emerald-400"
          >
            Máy quét ảnh
          </a>
          <a
            href="#scenarios"
            className="hover:text-[#0E7C5B] dark:hover:text-emerald-400"
          >
            Ứng dụng thực tế
          </a>
          <a
            href="#deck"
            className="hover:text-[#0E7C5B] dark:hover:text-emerald-400"
          >
            Sổ từ vựng
          </a>
        </div>
      </div>
    </footer>
  );
}
