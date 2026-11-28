// Supabase Edge Function: nong-genome (Zero-dependency, Fast, Gemini 2.5 Flash safe)
//
// Setup on Supabase Dashboard:
//   1. Edge Functions -> Secrets -> GEMINI_API_KEY = <your AIza... key>
//   2. Edge Functions -> nong-genome -> Paste this file -> Deploy
//   3. Edge Functions -> nong-genome -> Details -> Turn OFF "Verify JWT" -> Save

const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = 30;
const buckets = new Map<string, { count: number; resetAt: number }>();

const SEED_MEMBERS = [
  { id: "arunrat", group: "pi", en: "Arunrat Chaveerach", th: "อรุณรัตน์ ฉวีราช" },
  { id: "tawatchai", group: "pi", en: "Tawatchai Tanee", th: "ธวัดชัย ธานี" },
  { id: "runglawan", group: "pi", en: "Runglawan Sudmoon", th: "รุ่งลาวัลย์ สุดมูล" },
  { id: "sanit", group: "collaboration", en: "Sanit Kaewdaungdee", th: "สานิตย์ แก้วดวงดี" },
  { id: "nisachon", group: "collaboration", en: "Nisachon Jangpromma", th: "นิศาชล แจ้งพรมมา" },
  { id: "sakda", group: "collaboration", en: "Sakda Daduang", th: "ศักดา ดาดวง" },
  { id: "yannick", group: "collaboration", en: "Yannick D. Benoit", th: "" },
  { id: "shiou-yih", group: "collaboration", en: "Shiou Yih Lee", th: "" },
];

const TH_TO_EN: [RegExp, string][] = [
  [/มะเร็งต่อมลูกหมาก/g, "prostate cancer"],
  [/มะเร็ง/g, "cancer"],
  [/ภูมิคุ้มกัน/g, "immunity"],
  [/จีโนมคลอโรพลาสต์|คลอโรพลาสต์/g, "chloroplast genome"],
  [/จีโนมพลาสติด|พลาสติด/g, "plastid genome"],
  [/จีโนม/g, "genome"],
  [/ดีเอ็นเอบาร์โค้ด|บาร์โค้ด/g, "DNA barcode"],
  [/วิวัฒนาการ|อนุกรมวิธาน/g, "phylogenetic taxonomy"],
  [/มะเขือ/g, "Solanum"],
  [/เสลดพังพอน|อังกาบ/g, "Barleria"],
  [/ติ้ว|เรสเวอราทรอล/g, "Cratoxylum resveratrol"],
  [/ลูกยอ|ต้นยอ|ยอ/g, "Morinda citrifolia"],
  [/คอลลาเจน/g, "collagen"],
  [/กัญชา/g, "Cannabis"],
  [/ขิง|ข่า|กระชาย|ขมิ้น/g, "Zingiberaceae"],
  [/พริกไทย|ชะพลู|พลู/g, "Piper"],
  [/ความเป็นพิษ|พิษวิทยา/g, "toxicity cytotoxicity"],
  [/สารสกัด|พฤกษเคมี/g, "extract phytochemical"],
  [/สมุนไพร/g, "medicinal plant"],
  [/ต้านอนุมูลอิสระ/g, "antioxidant"],
  [/เอนไซม์|ไขมัน/g, "lipase enzyme"],
  [/นาโน/g, "nanoparticle"],
  [/นิติวิทยาศาสตร์/g, "forensic"],
];

function corsHeaders(origin: string | null) {
  return {
    "Access-Control-Allow-Origin": origin || "*",
    "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
    "Access-Control-Allow-Headers": "content-type, apikey, authorization, x-client-info",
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

function cleanDOI(raw: unknown): string {
  return String(raw || "").trim().replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, "");
}

interface Member {
  id: string;
  group: string;
  en: string;
  th: string;
}

interface PaperRecord {
  id: string;
  title: string;
  authors?: string[];
  journal?: string;
  year?: number | string;
  doi?: string;
  pdf?: string;
  citedBy?: number | null;
  topics?: string[];
  summary_th?: string;
  summary_en?: string;
  summary?: { th?: string; en?: string };
  sourceTag?: string;
}

function matchesLabAuthor(authors: string[], members: Member[]): boolean {
  const hay = authors.join(" | ").toLowerCase();
  return members.some((m) => {
    const parts = m.en.toLowerCase().split(/\s+/).filter((p) => p.length >= 3);
    const last = parts[parts.length - 1];
    const first = parts[0];
    if (!last) return false;
    if (last.length <= 4) return hay.includes(last) && hay.includes(first);
    return hay.includes(last);
  });
}

function reconstructAbstract(inverted: Record<string, number[]> | null | undefined): string {
  if (!inverted || typeof inverted !== "object") return "";
  const words: string[] = [];
  for (const [w, positions] of Object.entries(inverted)) {
    if (!Array.isArray(positions)) continue;
    for (const pos of positions) words[pos] = w;
  }
  const text = words.filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
  return text.length > 220 ? text.slice(0, 217) + "…" : text;
}

async function fetchOpenAlexForMember(memberName: string, topic: string, verifyMembers: Member[]): Promise<PaperRecord[]> {
  try {
    const url = new URL("https://api.openalex.org/works");
    url.searchParams.set("search", [memberName, topic].filter(Boolean).join(" "));
    url.searchParams.set("per-page", "8");
    url.searchParams.set("sort", topic ? "relevance_score:desc" : "publication_year:desc");
    url.searchParams.set("select", "id,doi,title,publication_year,cited_by_count,primary_location,authorships,open_access,abstract_inverted_index");
    const res = await fetch(url.href, { signal: AbortSignal.timeout(6500) });
    if (!res.ok) return [];
    const data = await res.json();
    const out: PaperRecord[] = [];
    for (const w of data?.results || []) {
      const authors = (w.authorships || []).map((a: { author?: { display_name?: string } }) => a?.author?.display_name).filter(Boolean);
      if (!matchesLabAuthor(authors, verifyMembers)) continue;
      const doi = cleanDOI(w.doi);
      const abs = reconstructAbstract(w.abstract_inverted_index);
      out.push({
        id: "oa-" + (doi || w.id),
        title: w.title || "Untitled",
        authors,
        journal: w.primary_location?.source?.display_name || "",
        year: w.publication_year || "",
        doi,
        pdf: w.open_access?.oa_url || w.primary_location?.pdf_url || "",
        citedBy: typeof w.cited_by_count === "number" ? w.cited_by_count : null,
        summary: { en: abs, th: abs },
        sourceTag: "openalex",
      });
    }
    return out;
  } catch {
    return [];
  }
}

async function searchLiveAcademicPapers(question: string, members: Member[]): Promise<PaperRecord[]> {
  const qLower = question.toLowerCase();
  const mentioned = members.filter((m) => {
    const parts = [...m.en.toLowerCase().split(/\s+/), ...m.th.toLowerCase().split(/\s+/)].filter((x) => x.length >= 3);
    return parts.some((p) => qLower.includes(p));
  });

  let s = qLower;
  for (const [re, en] of TH_TO_EN) s = s.replace(re, " " + en + " ");
  s = s.replace(/[\u0E00-\u0E7F]+/g, " ");
  const stop = new Set(["find", "search", "paper", "papers", "research", "lab", "doi", "with", "about", "the", "and", "for", "all"]);
  const topic = [...new Set(s.split(/[^a-z0-9-]+/).filter((w) => w.length >= 3 && !stop.has(w)))].slice(0, 4).join(" ");

  const wantsResearch = mentioned.length > 0 || Boolean(topic) || /เปเปอร์|วิจัย|ผลงาน|ตีพิมพ์|doi|paper|publication|journal|บทความ/i.test(question);
  if (!wantsResearch) return [];

  const targets = mentioned.length ? mentioned.slice(0, 3) : members.filter((m) => m.group === "pi").slice(0, 3);
  const verifySet = mentioned.length ? mentioned : members;
  const batches = await Promise.all(targets.map((m) => fetchOpenAlexForMember(m.en, topic, verifySet)));

  const seen = new Set<string>();
  const deduped: PaperRecord[] = [];
  for (const p of batches.flat()) {
    const key = cleanDOI(p.doi).toLowerCase() || p.title.toLowerCase().slice(0, 60);
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(p);
  }
  return deduped.sort((a, b) => Number(b.year || 0) - Number(a.year || 0)).slice(0, 10);
}

// Native fetch CMS reader (zero external npm/esm imports -> fast & reliable)
async function loadLabKnowledge(fallbackCatalog: PaperRecord[], clientMembers: Member[]) {
  let papers = fallbackCatalog;
  const memberMap = new Map<string, Member>(SEED_MEMBERS.map((m) => [m.id, m]));
  for (const m of clientMembers) {
    if (m?.en && m.en.split(/\s+/).length >= 2) memberMap.set(m.id || m.en, m);
  }
  const extras: Record<string, unknown> = {};

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseKey = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (supabaseUrl && supabaseKey) {
      const restUrl = `${supabaseUrl.replace(/\/$/, "")}/rest/v1/aclab_cms_public_pages?select=page_id,content&page_id=in.(publication,team,awards,funding,patents)`;
      const res = await fetch(restUrl, {
        headers: { apikey: supabaseKey, Authorization: `Bearer ${supabaseKey}`, Accept: "application/json" },
        signal: AbortSignal.timeout(4000),
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          for (const row of data) {
            const c = row?.content || {};
            if (row.page_id === "publication" && Array.isArray(c.papers) && c.papers.length) {
              papers = c.papers.map((p: PaperRecord) => ({
                id: p.id, title: p.title, authors: p.authors || [], journal: p.journal || "",
                year: p.year, doi: p.doi || "", topics: p.topics || [],
                summary_th: p.summary?.th || p.summary_th || "", summary_en: p.summary?.en || p.summary_en || "",
              }));
            } else if (row.page_id === "team" && Array.isArray(c.members)) {
              for (const m of c.members) {
                if (m?.visible === false) continue;
                const en = String(m?.name?.en || "").trim();
                const th = String(m?.name?.th || "").trim();
                if (en.split(/\s+/).length >= 2) {
                  memberMap.set(m.id || en, { id: m.id || en, group: m.group || "researcher", en, th });
                }
              }
            } else if (row.page_id === "awards" && Array.isArray(c.awards || c.items)) {
              extras.awards = (c.awards || c.items).slice(0, 10);
            } else if (row.page_id === "funding" && Array.isArray(c.grants || c.projects || c.items)) {
              extras.funding = (c.grants || c.projects || c.items).slice(0, 10);
            } else if (row.page_id === "patents" && Array.isArray(c.patents || c.items)) {
              extras.patents = (c.patents || c.items).slice(0, 12);
            }
          }
        }
      }
    }
  } catch (err) {
    console.warn("CMS REST fallback:", err);
  }

  return { papers, members: [...memberMap.values()], extras };
}

function safeParseModelJSON(rawText: string) {
  const cleaned = rawText.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    // Fallback if model returned plain prose instead of strict JSON
    return { answer: cleaned, selectedPaperIds: [], followUpQuestions: [] };
  }
}

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  const headers = { ...corsHeaders(origin), "Content-Type": "application/json; charset=utf-8" };

  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (req.method === "GET") {
    return new Response(
      JSON.stringify({ ok: true, service: "nong-genome", hasGeminiKey: Boolean(Deno.env.get("GEMINI_API_KEY")) }),
      { status: 200, headers },
    );
  }
  if (req.method !== "POST") return new Response(JSON.stringify({ error: "Method not allowed" }), { status: 405, headers });

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (!checkRateLimit(ip)) return new Response(JSON.stringify({ error: "Too many requests." }), { status: 429, headers });

  const apiKey = Deno.env.get("GEMINI_API_KEY");
  if (!apiKey) return new Response(JSON.stringify({ error: "GEMINI_API_KEY secret is not configured." }), { status: 503, headers });

  try {
    const body = await req.json();
    const question = String(body?.question || "").trim().slice(0, 1200);
    const language = body?.language === "en" ? "en" : "th";
    const history = Array.isArray(body?.history) ? body.history.slice(-10) : [];
    const clientCatalog = Array.isArray(body?.catalog) ? body.catalog.slice(0, 120) : [];
    const clientMembers = Array.isArray(body?.members) ? body.members.slice(0, 60) : [];
    const pageContext = String(body?.page || "").slice(0, 80);

    if (!question) return new Response(JSON.stringify({ error: "Question is required." }), { status: 400, headers });

    const { papers, members, extras } = await loadLabKnowledge(clientCatalog, clientMembers);
    const livePapers = await searchLiveAcademicPapers(question, members);

    const allById = new Map<string, PaperRecord>();
    for (const p of papers) allById.set(p.id, p);
    for (const p of livePapers) allById.set(p.id, p);

    const systemInstruction = [
      `คุณคือ "น้อง Genome" (Nong Genome) ผู้ช่วย AI นักวิจัยอัจฉริยะประจำห้องปฏิบัติการ The AC Lab คณะวิทยาศาสตร์ มหาวิทยาลัยขอนแก่น`,
      `บุคลิก: เป็นธรรมชาติ อบอุ่น ฉลาด ตอบได้อิสระเหมือนผู้ช่วยวิจัยตัวจริง เข้าใจคำพิมพ์ผิดเล็กน้อย (เช่น "สแบถาม", "เเลป")`,
      `ภาษา: ตอบเป็นภาษาเดียวกับผู้ใช้ (${language === "th" ? "ภาษาไทย" : "English"})`,
      ``,
      `ความสามารถ:`,
      `1. ตอบคำถามอิสระทุกหมวด: ทักทาย คุยสอบถาม ให้ข้อมูลแล็บ/ทีมอาจารย์/ติดต่อ อธิบายความรู้วิทยาศาสตร์ทั่วไป`,
      `2. ค้นหาและสรุปงานวิจัยของคนในแล็บพร้อม DOI จริง: ด้านล่างมีทั้ง "คลังเปเปอร์บนเว็บ" และ "ผลค้นหาสดจาก OpenAlex (ดึงด้วยชื่อนักวิจัยในแล็บพร้อม DOI จริง)"`,
      `3. กฎเหล็กเรื่อง DOI/เปเปอร์: ห้ามแต่งชื่อเปเปอร์หรือ DOI ขึ้นมาเอง ให้เลือก id ที่มีจริงในรายการด้านล่างใส่ลงใน selectedPaperIds เฉพาะเรื่องที่ตรงกับคำถาม (ถ้าเป็นการคุยทั่วไปให้ส่ง [])`,
      ``,
      `ข้อมูล The AC Lab: ห้อง 3124 ชั้น 1 อาคาร SC.03 คณะวิทยาศาสตร์ มหาวิทยาลัยขอนแก่น (raccha@kku.ac.th)`,
      `นักวิจัยของ The AC Lab (${members.length} ท่าน):`,
      JSON.stringify(members),
      `\nคลังเปเปอร์บนเว็บ The AC Lab:`,
      JSON.stringify(papers),
      livePapers.length ? `\nผลค้นหาเปเปอร์สดจาก OpenAlex (พร้อม DOI จริงของคนในแล็บ):\n${JSON.stringify(livePapers)}` : "",
      Object.keys(extras).length ? `\nข้อมูลเพิ่มเติมจาก CMS:\n${JSON.stringify(extras)}` : "",
      `\nหน้าเว็บปัจจุบัน: ${pageContext || "theaclab.in.th"}`,
    ].join("\n");

    const contents = [
      ...history
        .filter((m: { role?: string; text?: string }) => m && typeof m.text === "string" && m.text.trim())
        .map((m: { role?: string; text?: string }) => ({
          role: m.role === "model" ? "model" : "user",
          parts: [{ text: String(m.text).slice(0, 1200) }],
        })),
      { role: "user", parts: [{ text: question }] },
    ];

    const preferredModel = Deno.env.get("GEMINI_MODEL") || "gemini-2.5-flash";
    const modelsToTry = [...new Set([preferredModel, "gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.0-flash"])];

    let geminiRes: Response | null = null;
    let usedModel = "";
    let lastErr = "";

    for (const model of modelsToTry) {
      const genConfig: Record<string, unknown> = {
        temperature: 0.55,
        maxOutputTokens: 2048,
        responseMimeType: "application/json",
        responseSchema: {
          type: "OBJECT",
          properties: {
            answer: { type: "STRING" },
            selectedPaperIds: { type: "ARRAY", items: { type: "STRING" } },
            followUpQuestions: { type: "ARRAY", items: { type: "STRING" } },
          },
          required: ["answer", "selectedPaperIds", "followUpQuestions"],
        },
      };
      // Disable thinking budget on 2.5 models so thinking tokens never truncate JSON output
      if (model.includes("2.5")) {
        genConfig.thinkingConfig = { thinkingBudget: 0 };
      }

      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          system_instruction: { parts: [{ text: systemInstruction }] },
          contents,
          generationConfig: genConfig,
        }),
      });
      if (res.ok) {
        geminiRes = res;
        usedModel = model;
        break;
      }
      lastErr = `${model}: HTTP ${res.status} ${(await res.text()).slice(0, 180)}`;
      console.error("Gemini attempt failed:", lastErr);
    }

    if (!geminiRes || !geminiRes.ok) {
      return new Response(JSON.stringify({ error: "Upstream Gemini error", detail: lastErr }), { status: 502, headers });
    }

    const geminiData = await geminiRes.json();
    const rawText = geminiData?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text || "").join("") || "{}";
    const parsed = safeParseModelJSON(rawText);

    const localIds = new Set(papers.map((p) => p.id));
    const chosenIds = Array.isArray(parsed.selectedPaperIds) ? parsed.selectedPaperIds : [];
    const matchedPaperIds: string[] = [];
    const externalPapers: PaperRecord[] = [];
    const seen = new Set<string>();

    for (const id of chosenIds) {
      if (seen.has(id) || !allById.has(id)) continue;
      seen.add(id);
      if (localIds.has(id)) matchedPaperIds.push(id);
      else externalPapers.push(allById.get(id)!);
      if (matchedPaperIds.length + externalPapers.length >= 6) break;
    }

    return new Response(
      JSON.stringify({
        answer: String(parsed.answer || "").trim(),
        matchedPaperIds,
        externalPapers,
        model: usedModel,
        followUpQuestions: Array.isArray(parsed.followUpQuestions)
          ? parsed.followUpQuestions.map((s: unknown) => String(s).trim()).filter(Boolean).slice(0, 3)
          : [],
      }),
      { status: 200, headers },
    );
  } catch (err) {
    console.error("nong-genome error:", err);
    return new Response(JSON.stringify({ error: "Failed to process request", detail: String(err) }), { status: 500, headers });
  }
});
