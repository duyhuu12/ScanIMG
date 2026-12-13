export interface SamplePhotoSpec {
  id: string;
  label: string;
  caption: string;
  bg: string;
  fg: string;
  accent: string;
  border: string;
  lines: Array<{
    text: string;
    size: number;
    weight?: string;
    subtext?: string;
  }>;
}

export const SAMPLE_PHOTOS: SamplePhotoSpec[] = [
  {
    id: "tea-menu",
    label: "Thực đơn quán trà",
    caption: "Mẫu chữ in rõ nét cho OCR trực tiếp",
    bg: "#F8F7F4",
    fg: "#181A18",
    accent: "#0E7C5B",
    border: "#D4D2CA",
    lines: [
      { text: "菜单 招牌推荐", size: 34, weight: "700" },
      { text: "乌龙茶 半糖 少冰", size: 28, weight: "600" },
      { text: "红烧牛肉面 不辣", size: 28, weight: "600" },
      { text: "小笼包 饺子 青菜", size: 26, weight: "500" },
      { text: "扫码点菜 谢谢光临", size: 24, weight: "500" },
    ],
  },
  {
    id: "metro-sign",
    label: "Biển chỉ dẫn tàu điện",
    caption: "Biển hiệu giao thông công cộng",
    bg: "#10253B",
    fg: "#F5F7FA",
    accent: "#34D399",
    border: "#284B6E",
    lines: [
      { text: "地铁站 出口方向", size: 32, weight: "700" },
      { text: "洗手间 直走右边", size: 28, weight: "600" },
      { text: "电梯 前方左边", size: 28, weight: "600" },
      { text: "注意安全 小心地滑", size: 26, weight: "500" },
      { text: "禁止吸烟 禁止拍照", size: 25, weight: "500" },
    ],
  },
  {
    id: "study-page",
    label: "Trang sách luyện đọc",
    caption: "Đoạn văn ngắn HSK 1-3",
    bg: "#FFFFFF",
    fg: "#1C1E1C",
    accent: "#0E7C5B",
    border: "#E2E0D8",
    lines: [
      { text: "你好 请问这里有人吗", size: 27, weight: "600" },
      { text: "我每天学习汉字和词汇", size: 26, weight: "500" },
      { text: "今天天气非常舒服", size: 26, weight: "500" },
      { text: "周末喜欢去图书馆阅读", size: 26, weight: "500" },
      { text: "希望中文越来越简单", size: 26, weight: "500" },
    ],
  },
];

/**
 * Renders a crisp high-DPI sample image on a canvas and returns a PNG Blob URL
 * so Tesseract.js performs real optical character recognition on it.
 */
export async function renderSamplePhotoBlob(spec: SamplePhotoSpec): Promise<Blob> {
  const width = 960;
  const height = 640;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");

  if (!ctx) {
    throw new Error("Canvas 2D context is unavailable");
  }

  // Background plate
  ctx.fillStyle = spec.bg;
  ctx.fillRect(0, 0, width, height);

  // Subtle surface frame to resemble printed card / signboard
  ctx.strokeStyle = spec.border;
  ctx.lineWidth = 4;
  ctx.strokeRect(36, 36, width - 72, height - 72);

  // Top accent bar
  ctx.fillStyle = spec.accent;
  ctx.fillRect(36, 36, width - 72, 10);

  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillStyle = spec.fg;

  let y = 135;
  const x = 84;
  for (const line of spec.lines) {
    ctx.font = `${line.weight ?? "600"} ${line.size * 1.45}px "Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif`;
    ctx.fillText(line.text, x, y);
    y += 96;
  }

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Failed to render sample image blob"));
    }, "image/png");
  });
}
