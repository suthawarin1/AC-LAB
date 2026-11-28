// Supabase Edge Function: nong-genome
// Secure Gemini proxy for "น้องจีโนม (Nong Genome)" — The AC Lab Research Assistant
//
// Deploy:
//   supabase secrets set GEMINI_API_KEY="YOUR_GEMINI_API_KEY"
//   supabase functions deploy nong-genome --no-verify-jwt

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const ALLOWED_ORIGINS = new Set([
  "https://theaclab.in.th",
  "https://www.theaclab.in.th",
  "http://localhost:8000",
  "http://127.0.0.1:8000",
  "http://localhost:3000",
  "http://127.0.0.1:5500",
]);

const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = 20;
const buckets = new Map<string, { count: number; resetAt: number }>();

function corsHeaders(origin: string | null) {
  const allowed = origin && ALLOWED_ORIGINS.has(origin) ? origin : "https://theaclab.in.th";
  return {
    "Access-Control-Allow-Origin": allowed,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "content-type, apikey, authorization",
    "Vary": "Origin",
  };
}

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = buckets.get(ip);
  if (!entry || now > entry.resetAt) {
    buckets.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return true;
  }
  if (entry.count >= RATE_LIMIT_MAX) return false;
  entry.count += 1;
  return true;
}

interface PaperRecord {
  id: string;
  title: string;
  authors?: string[];
  journal?: string;
  year?: number;
  doi?: string;
  topics?: string[];
  summary_th?: string;
  summary_en?: string;
  summary?: { th?: string; en?: string };
}

async function loadLivePapers(fallbackCatalog: PaperRecord[]): Promise<PaperRecord[]> {
  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseAnon = Deno.env.get("SUPABASE_ANON_KEY");
    if (!supabaseUrl || !supabaseAnon) return fallbackCatalog;

    const sb = createClient(supabaseUrl, supabaseAnon);
    const { data } = await sb
      .from("aclab_cms_public_pages")
      .select("content")
      .eq("page_id", "publication")
      .maybeSingle();

    const livePapers = data?.content?.papers;
    if (Array.isArray(livePapers) && livePapers.length > 0) {
      return livePapers.map((p: PaperRecord) => ({
        id: p.id,
        title: p.title,
        authors: p.authors || [],
        journal: p.journal || "",
        year: p.year,
        doi: p.doi || "",
        topics: p.topics || [],
        summary_th: p.summary?.th || p.summary_th || "",
        summary_en: p.summary?.en || p.summary_en || "",
      }));
    }
  } catch (err) {
    console.warn("CMS lookup fallback:", err);
  }
  return fallbackCatalog;
}

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  const headers = { ...corsHeaders(origin), "Content-Type": "application/json; charset=utf-8" };

  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers });
  }
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), { status: 405, headers });
  }

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (!checkRateLimit(ip)) {
    return new Response(
      JSON.stringify({ error: "Too many requests. Please try again in a minute." }),
      { status: 429, headers },
    );
  }

  const apiKey = Deno.env.get("GEMINI_API_KEY");
  if (!apiKey) {
    return new Response(
      JSON.stringify({ error: "GEMINI_API_KEY secret is not configured." }),
      { status: 503, headers },
    );
  }

  try {
    const body = await req.json();
    const question = String(body?.question || "").trim().slice(0, 600);
    const language = body?.language === "en" ? "en" : "th";
    const history = Array.isArray(body?.history) ? body.history.slice(-6) : [];
    const clientCatalog = Array.isArray(body?.catalog) ? body.catalog.slice(0, 120) : [];

    if (!question) {
      return new Response(JSON.stringify({ error: "Question is required." }), { status: 400, headers });
    }

    const papers = await loadLivePapers(clientCatalog);
    const validIds = new Set(papers.map((p) => p.id));

    const systemInstruction = [
      `คุณคือ "น้องจีโนม" (Nong Genome) ผู้ช่วย AI อัจฉริยะประจำห้องปฏิบัติการ The AC Lab คณะวิทยาศาสตร์ มหาวิทยาลัยขอนแก่น`,
      `บุคลิก: สุภาพ เป็นกันเอง ฉลาด ตอบคำถามได้อย่างอิสระเป็นธรรมชาติ กระชับและอ่านง่ายเหมือนนักวิจัยรุ่นน้องที่คุยสนุก`,
      `ภาษาในการตอบ: ตอบเป็นภาษาเดียวกับที่ผู้ใช้ถาม (${language === "th" ? "ภาษาไทย" : "English"})`,
      ``,
      `ข้อมูลพื้นฐานของห้องปฏิบัติการ The AC Lab:`,
      `- สังกัด: ห้อง 3124 ชั้น 1 อาคาร SC.03 คณะวิทยาศาสตร์ มหาวิทยาลัยขอนแก่น จ.ขอนแก่น 40002 (อีเมล: raccha@kku.ac.th, เว็บไซต์: https://theaclab.in.th)`,
      `- คณาจารย์หัวหน้าทีมวิจัย (PI): 1) ศ. ดร. อรุณรัตน์ ฉวีราช (Lead PI, สาขาชีววิทยา มข.) 2) รศ. ดร. ธวัดชัย ธานี (มมส.) 3) ผศ. ดร. รุ่งลาวัลย์ สุดมูล (มข.) พร้อมผู้ร่วมวิจัยในไทย แคนาดา และมาเลเซีย`,
      `- งานวิจัย 3 ด้านหลัก: 1) จีโนมิกส์พืช (Plant Genomics: จีโนมคลอโรพลาสต์, DNA barcode, วิวัฒนาการพืช) 2) พฤกษเคมี (Phytochemistry: สารสกัดและสารออกฤทธิ์จากพืชธรรมชาติ เช่น Resveratrol, Barlerin, Verbascoside) 3) ชีวการแพทย์และต่อยอดนวัตกรรม (Biomedical Research: ฤทธิ์ต้านมะเร็ง, ภูมิคุ้มกัน, คอลลาเจน, ยับยั้งเอนไซม์, นาโนเทคโนโลยีสีเขียว และผลิตภัณฑ์เสริมอาหาร/เครื่องสำอาง)`,
      ``,
      `แนวทางการตอบคำถาม:`,
      `1. ตอบคำถามได้อิสระ ทั้งการทักทาย แนะนำแล็บ อธิบายศัพท์/ความรู้ทางวิทยาศาสตร์ทั่วไป (เช่น จีโนมพลาสติด, qRT-PCR, พฤกษเคมี) รวมถึงช่วยค้นหา เปรียบเทียบ และสรุปเปเปอร์ของแล็บ`,
      `2. กฎเหล็กสำหรับเปเปอร์ของแล็บ (ZERO HALLUCINATION): เมื่ออ้างอิงผลงานตีพิมพ์ของ The AC Lab ห้ามแต่งชื่อเปเปอร์ ผู้แต่ง ปี หรือ DOI ขึ้นมาเอง ให้เลือกเฉพาะ id ที่มีจริงใน "คลังเปเปอร์ของ The AC Lab" ด้านล่างใส่ลงใน matchedPaperIds เท่านั้น (ถ้าคำถามไม่เกี่ยวกับเปเปอร์เฉพาะเรื่อง ให้ปล่อย matchedPaperIds เป็น [])`,
      `3. แนะนำคำถามต่อยอดสั้นๆ 2-3 ข้อใน followUpQuestions`,
      ``,
      `คลังเปเปอร์ของ The AC Lab (JSON):`,
      JSON.stringify(papers),
    ].join("\n");

    const contents = [
      ...history
        .filter((m: { role?: string; text?: string }) => m && typeof m.text === "string" && m.text.trim())
        .map((m: { role?: string; text?: string }) => ({
          role: m.role === "model" ? "model" : "user",
          parts: [{ text: String(m.text).slice(0, 800) }],
        })),
      { role: "user", parts: [{ text: question }] },
    ];

    const model = Deno.env.get("GEMINI_MODEL") || "gemini-2.5-flash";
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const geminiRes = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: systemInstruction }] },
        contents,
        generationConfig: {
          temperature: 0.25,
          maxOutputTokens: 700,
          responseMimeType: "application/json",
          responseSchema: {
            type: "OBJECT",
            properties: {
              answer: { type: "STRING" },
              matchedPaperIds: {
                type: "ARRAY",
                items: { type: "STRING" },
              },
              followUpQuestions: {
                type: "ARRAY",
                items: { type: "STRING" },
              },
            },
            required: ["answer", "matchedPaperIds", "followUpQuestions"],
          },
        },
      }),
    });

    if (!geminiRes.ok) {
      const errText = await geminiRes.text();
      console.error("Gemini API error:", geminiRes.status, errText);
      return new Response(JSON.stringify({ error: "Upstream Gemini error" }), { status: 502, headers });
    }

    const geminiData = await geminiRes.json();
    const rawText = geminiData?.candidates?.[0]?.content?.parts?.[0]?.text || "{}";
    const parsed = JSON.parse(rawText);

    // Strictly enforce only real paper IDs from The AC Lab catalog
    const safeIds = Array.isArray(parsed.matchedPaperIds)
      ? [...new Set(parsed.matchedPaperIds.filter((id: string) => validIds.has(id)))].slice(0, 5)
      : [];

    const safeFollowups = Array.isArray(parsed.followUpQuestions)
      ? parsed.followUpQuestions.map((s: unknown) => String(s).trim()).filter(Boolean).slice(0, 3)
      : [];

    return new Response(
      JSON.stringify({
        answer: String(parsed.answer || "").trim(),
        matchedPaperIds: safeIds,
        followUpQuestions: safeFollowups,
      }),
      { status: 200, headers },
    );
  } catch (err) {
    console.error("nong-genome error:", err);
    return new Response(JSON.stringify({ error: "Failed to process request" }), { status: 500, headers });
  }
});
