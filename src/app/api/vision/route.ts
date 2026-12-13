import { NextResponse } from "next/server";

const VISION_SYSTEM_PROMPT =
  'Extract all Chinese text from the image and return valid JSON only with this exact shape: {"rawText": "...", "lines": ["..."], "vocab": [{"hanzi": "...", "meaningVi": "...", "partOfSpeech": "...", "hskLevel": 1, "exampleZh": "...", "exampleVi": "..."}]}. Translate meanings into natural Vietnamese for Chinese language learners.';

export async function GET() {
  return NextResponse.json({
    hasGemini: Boolean(process.env.GEMINI_API_KEY),
    hasOpenAI: Boolean(process.env.OPENAI_API_KEY),
  });
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      imageDataUrl?: string;
      preferredProvider?: "gemini" | "openai";
    };

    const dataUrl = body.imageDataUrl;
    if (!dataUrl || !dataUrl.startsWith("data:image/")) {
      return NextResponse.json(
        { error: "Thiếu dữ liệu ảnh hợp lệ." },
        { status: 400 }
      );
    }

    const geminiKey = process.env.GEMINI_API_KEY;
    const openaiKey = process.env.OPENAI_API_KEY;

    const useGemini =
      (body.preferredProvider === "gemini" && Boolean(geminiKey)) ||
      (!body.preferredProvider && Boolean(geminiKey)) ||
      (body.preferredProvider === "openai" && !openaiKey && Boolean(geminiKey));

    if (useGemini && geminiKey) {
      const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
      if (!match) {
        return NextResponse.json(
          { error: "Định dạng ảnh base64 không hợp lệ." },
          { status: 400 }
        );
      }
      const mimeType = match[1];
      const base64Data = match[2];
      const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";

      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
          geminiKey
        )}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  {
                    text: `${VISION_SYSTEM_PROMPT}\n\nQuét toàn bộ chữ tiếng Trung trong ảnh và trả về JSON.`,
                  },
                  {
                    inlineData: {
                      mimeType,
                      data: base64Data,
                    },
                  },
                ],
              },
            ],
            generationConfig: {
              temperature: 0.1,
              responseMimeType: "application/json",
            },
          }),
        }
      );

      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        return NextResponse.json(
          { error: `Gemini API lỗi (${res.status}): ${errText.slice(0, 140)}` },
          { status: res.status }
        );
      }

      const payload = await res.json();
      const text = payload?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) {
        return NextResponse.json(
          { error: "Gemini không trả về nội dung." },
          { status: 502 }
        );
      }

      return NextResponse.json({ provider: "gemini", result: JSON.parse(text) });
    }

    if (openaiKey) {
      const model = process.env.OPENAI_MODEL || "gpt-4o-mini";
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${openaiKey}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0.1,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: VISION_SYSTEM_PROMPT },
            {
              role: "user",
              content: [
                {
                  type: "text",
                  text: "Quét chữ tiếng Trung trong ảnh và liệt kê từ vựng kèm nghĩa tiếng Việt tự nhiên.",
                },
                {
                  type: "image_url",
                  image_url: { url: dataUrl },
                },
              ],
            },
          ],
        }),
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        return NextResponse.json(
          { error: `OpenAI API lỗi (${res.status}): ${errText.slice(0, 140)}` },
          { status: res.status }
        );
      }

      const payload = await res.json();
      const content = payload?.choices?.[0]?.message?.content;
      if (!content) {
        return NextResponse.json(
          { error: "ChatGPT không trả về nội dung." },
          { status: 502 }
        );
      }

      return NextResponse.json({
        provider: "openai",
        result: JSON.parse(content),
      });
    }

    return NextResponse.json(
      {
        error:
          "Server chưa cấu hình GEMINI_API_KEY hoặc OPENAI_API_KEY trong Environment Variables.",
      },
      { status: 400 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Lỗi xử lý Vision API";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
