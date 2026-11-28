// Supabase Edge Function: nong-genome (Agentic 2-Step Gemini AI + Flexible Live OpenAlex/Crossref DOI Engine)
//
// How it works:
//   Step 1 (Gemini Planner): Understands ANY free-form Thai/English question, translates ANY scientific/plant/medical
//           concept into optimal English search queries, and picks relevant AC Lab researchers automatically.
//   Step 2 (Live Academic Search): Queries OpenAlex + Crossref in parallel for real peer-reviewed papers, abstracts & DOIs.
//   Step 3 (Gemini Synthesis): Reads the real abstracts & full AC Lab CMS data to answer naturally, flexibly & accurately.
//
// Setup on Supabase Dashboard:
//   1. Edge Functions -> Secrets -> GEMINI_API_KEY = <your Gemini API key>
//   2. Edge Functions -> nong-genome- -> Paste this file -> Deploy updates
//   3. Edge Functions -> nong-genome- -> Settings -> Turn OFF "Verify JWT" -> Save

const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = 30;
const buckets = new Map<string, { count: number; resetAt: number }>();

const SEED_MEMBERS = [
  { id: "arunrat", group: "pi", en: "Arunrat Chaveerach", th: "อรุณรัตน์ ฉวีราช", title: "Professor, Ph.D.", role: "Lead PI · Department of Biology, Faculty of Science, Khon Kaen University" },
  { id: "tawatchai", group: "pi", en: "Tawatchai Tanee", th: "ธวัดชัย ธานี", title: "Associate Professor, Ph.D.", role: "Principal Investigator · Faculty of Environment and Resource Studies, Mahasarakham University" },
  { id: "runglawan", group: "pi", en: "Runglawan Sudmoon", th: "รุ่งลาวัลย์ สุดมูล", title: "Assistant Professor, Ph.D.", role: "Principal Investigator · Faculty of Law, Khon Kaen University" },
  { id: "sanit", group: "collaboration", en: "Sanit Kaewdaungdee", th: "สานิตย์ แก้วดวงดี", title: "Ph.D.", role: "Researcher · Department of Biology, Faculty of Science, Khon Kaen University" },
  { id: "nisachon", group: "collaboration", en: "Nisachon Jangpromma", th: "นิศาชล แจ้งพรมมา", title: "Assistant Professor, Ph.D.", role: "Collaborator · Faculty of Science, Khon Kaen University" },
  { id: "sakda", group: "collaboration", en: "Sakda Daduang", th: "ศักดา ดาดวง", title: "Professor, Ph.D.", role: "Collaborator · Faculty of Science, Khon Kaen University" },
  { id: "yannick", group: "collaboration", en: "Yannick D. Benoit", th: "", title: "Associate Professor, Ph.D.", role: "Collaborator · University of Ottawa, Canada" },
  { id: "shiou-yih", group: "collaboration", en: "Shiou Yih Lee", th: "", title: "Professor, Ph.D.", role: "Collaborator · INTI International University, Malaysia" },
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
  title?: string;
  role?: string;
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

function matchesAuthorNames(authors: string[], names: string[]): boolean {
  if (!names.length) return true;
  const hay = authors.join(" | ").toLowerCase();
  return names.some((name) => {
    const parts = name.toLowerCase().split(/\s+/).filter((p) => p.length >= 3);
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
  return text.length > 360 ? text.slice(0, 357) + "…" : text;
}

async function fetchOpenAlex(query: string, verifyAuthors: string[], yearFrom?: number, perPage = 8): Promise<PaperRecord[]> {
  try {
    const url = new URL("https://api.openalex.org/works");
    url.searchParams.set("search", query);
    url.searchParams.set("per-page", String(perPage));
    if (yearFrom && yearFrom >= 1990 && yearFrom <= 2030) {
      url.searchParams.set("filter", `from_publication_date:${yearFrom}-01-01`);
    }
    url.searchParams.set("sort", "relevance_score:desc");
    url.searchParams.set("select", "id,doi,title,publication_year,cited_by_count,primary_location,authorships,open_access,abstract_inverted_index");
    const res = await fetch(url.href, { signal: AbortSignal.timeout(7000) });
    if (!res.ok) return [];
    const data = await res.json();
    const out: PaperRecord[] = [];
    for (const w of data?.results || []) {
      const authors = (w.authorships || []).map((a: { author?: { display_name?: string } }) => a?.author?.display_name).filter(Boolean);
      if (verifyAuthors.length && !matchesAuthorNames(authors, verifyAuthors)) continue;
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

async function fetchCrossref(authorName: string, topic: string, verifyAuthors: string[], rows = 6): Promise<PaperRecord[]> {
  try {
    const url = new URL("https://api.crossref.org/works");
    if (authorName) url.searchParams.set("query.author", authorName);
    if (topic) url.searchParams.set("query.bibliographic", topic);
    url.searchParams.set("rows", String(rows));
    url.searchParams.set("sort", topic ? "score" : "published");
    url.searchParams.set("order", "desc");
    const res = await fetch(url.href, { signal: AbortSignal.timeout(7000) });
    if (!res.ok) return [];
    const data = await res.json();
    const out: PaperRecord[] = [];
    for (const item of data?.message?.items || []) {
      const authors = (item.author || []).map((a: { given?: string; family?: string }) => [a.given, a.family].filter(Boolean).join(" ")).filter(Boolean);
      if (verifyAuthors.length && !matchesAuthorNames(authors, verifyAuthors)) continue;
      const doi = cleanDOI(item.DOI);
      const title = Array.isArray(item.title) ? item.title[0] : (item.title || "");
      if (!title) continue;
      const year = item.issued?.["date-parts"]?.[0]?.[0] || item.published?.["date-parts"]?.[0]?.[0] || "";
      const journal = Array.isArray(item["container-title"]) ? item["container-title"][0] : "";
      out.push({
        id: "cr-" + (doi || Math.random().toString(36).slice(2)),
        title,
        authors,
        journal,
        year,
        doi,
        pdf: "",
        citedBy: typeof item["is-referenced-by-count"] === "number" ? item["is-referenced-by-count"] : null,
        summary: { en: "", th: "" },
        sourceTag: "crossref",
      });
    }
    return out;
  } catch {
    return [];
  }
}

async function loadLabKnowledge(fallbackCatalog: PaperRecord[], clientMembers: Member[]) {
  let papers = fallbackCatalog;
  const memberMap = new Map<string, Member>(SEED_MEMBERS.map((m) => [m.id, m]));
  for (const m of clientMembers) {
    if (m?.en && m.en.split(/\s+/).length >= 2) {
      const existing = memberMap.get(m.id);
      memberMap.set(m.id || m.en, { ...existing, ...m });
    }
  }
  const extras: Record<string, unknown> = {};

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseKey = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (supabaseUrl && supabaseKey) {
      const restUrl = `${supabaseUrl.replace(/\/$/, "")}/rest/v1/aclab_cms_public_pages?select=page_id,content&page_id=in.(publication,team,awards,funding,patents,about)`;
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
                  const existing = memberMap.get(m.id);
                  memberMap.set(m.id || en, { ...existing, id: m.id || en, group: m.group || "researcher", en, th });
                }
              }
            } else if (row.page_id === "awards" && Array.isArray(c.awards || c.items)) {
              extras.awards = (c.awards || c.items).slice(0, 12);
            } else if (row.page_id === "funding" && Array.isArray(c.grants || c.projects || c.items)) {
              extras.funding = (c.grants || c.projects || c.items).slice(0, 12);
            } else if (row.page_id === "patents" && Array.isArray(c.patents || c.items)) {
              extras.patents = (c.patents || c.items).slice(0, 15);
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
    return { answer: cleaned, selectedPaperIds: [], followUpQuestions: [] };
  }
}

async function callGeminiJSON(apiKey: string, models: string[], systemText: string, contents: unknown[], schema: unknown, maxTokens = 2048, temp = 0.45) {
  let lastErr = "";
  for (const model of models) {
    const genConfig: Record<string, unknown> = {
      temperature: temp,
      maxOutputTokens: maxTokens,
      responseMimeType: "application/json",
      responseSchema: schema,
    };
    if (model.includes("2.5")) genConfig.thinkingConfig = { thinkingBudget: 0 };

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: systemText }] },
        contents,
        generationConfig: genConfig,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      const rawText = data?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text || "").join("") || "{}";
      return { ok: true, model, parsed: safeParseModelJSON(rawText) };
    }
    lastErr = `${model}: HTTP ${res.status} ${(await res.text()).slice(0, 180)}`;
    console.error("Gemini attempt failed:", lastErr);
  }
  return { ok: false, error: lastErr, model: "", parsed: null };
}

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  const headers = { ...corsHeaders(origin), "Content-Type": "application/json; charset=utf-8" };

  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (req.method === "GET") {
    return new Response(
      JSON.stringify({ ok: true, service: "nong-genome", mode: "agentic-2step", hasGeminiKey: Boolean(Deno.env.get("GEMINI_API_KEY")) }),
      { status: 200, headers },
    );
  }
  if (req.method !== "POST") return new Response(JSON.stringify({ error: "Method not allowed" }), { status: 405, headers });

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (!checkRateLimit(ip)) return new Response(JSON.stringify({ error: "Too many requests." }), { status: 429, headers });

  const apiKey = Deno.env.get("GEMINI_API_KEY");
  if (!apiKey) return new Response(JSON.stringify({ error: "GEMINI_API_KEY secret is not configured." }), { status: 503, headers });

  try {
    const rawBody = await req.text();
    const body = rawBody ? JSON.parse(rawBody) : {};
    const question = String(body?.question || "").trim().slice(0, 1200);
    const language = body?.language === "en" ? "en" : "th";
    const history = Array.isArray(body?.history) ? body.history.slice(-10) : [];
    const clientCatalog = Array.isArray(body?.catalog) ? body.catalog.slice(0, 120) : [];
    const clientMembers = Array.isArray(body?.members) ? body.members.slice(0, 60) : [];
    const pageContext = String(body?.page || "").slice(0, 80);

    if (!question) return new Response(JSON.stringify({ error: "Question is required." }), { status: 400, headers });

    const preferredModel = Deno.env.get("GEMINI_MODEL") || "gemini-2.5-flash";
    const fastModels = [...new Set(["gemini-2.5-flash-lite", preferredModel, "gemini-2.5-flash", "gemini-2.0-flash"])];
    const mainModels = [...new Set([preferredModel, "gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.0-flash"])];

    const { papers, members, extras } = await loadLabKnowledge(clientCatalog, clientMembers);

    // -----------------------------------------------------------------------
    // STEP 1: Gemini Smart Research Planner (Flexible for ANY Thai/EN query!)
    // -----------------------------------------------------------------------
    const plannerPrompt = [
      `You are a research search planner for The AC Lab (Khon Kaen University).`,
      `Lab researchers: ${members.map((m) => `${m.en}${m.th ? ` (${m.th})` : ""}`).join("; ")}`,
      `Analyze the user's message (handle typos/slang in Thai or English) and decide if live academic paper lookup is helpful:`,
      `- searchMode = "none": casual greetings, general chat, asking lab name/contact/team/methods, or pure conceptual questions not asking for papers.`,
      `- searchMode = "lab": user asks for research/papers/publications/DOIs of The AC Lab, a lab member, or any plant/compound/disease/method topic to find what the lab published.`,
      `- searchMode = "global": user explicitly asks to search general scientific papers outside the lab.`,
      `- targetAuthors: array of exact English names from the lab list above if specific researcher(s) are mentioned, else [] (which will search top PIs).`,
      `- englishKeywords: concise, high-signal English scientific search terms translated from the user's query (e.g. "กัญชา" -> "Cannabis", "พืชกินแมลง" -> "Nepenthes", "เบาหวาน" -> "diabetes", "ต้านอักเสบ" -> "anti-inflammatory", "จีโนม" -> "chloroplast genome"). Leave "" if user wants all recent papers by an author.`,
      `- yearFrom: integer year if specified (else 0).`,
    ].join("\n");

    const plannerSchema = {
      type: "OBJECT",
      properties: {
        searchMode: { type: "STRING" },
        targetAuthors: { type: "ARRAY", items: { type: "STRING" } },
        englishKeywords: { type: "STRING" },
        yearFrom: { type: "INTEGER" },
      },
      required: ["searchMode", "targetAuthors", "englishKeywords", "yearFrom"],
    };

    const planRes = await callGeminiJSON(
      apiKey,
      fastModels,
      plannerPrompt,
      [{ role: "user", parts: [{ text: question }] }],
      plannerSchema,
      256,
      0.1,
    );

    // -----------------------------------------------------------------------
    // STEP 2: Parallel Live OpenAlex + Crossref DOI Search (if planner says so)
    // -----------------------------------------------------------------------
    let livePapers: PaperRecord[] = [];
    if (planRes.ok && planRes.parsed && planRes.parsed.searchMode !== "none") {
      const mode = String(planRes.parsed.searchMode || "lab");
      const keywords = String(planRes.parsed.englishKeywords || "").trim();
      const yearFrom = Number(planRes.parsed.yearFrom) || undefined;
      const requestedAuthors: string[] = Array.isArray(planRes.parsed.targetAuthors)
        ? planRes.parsed.targetAuthors.filter((x: unknown) => typeof x === "string" && x.trim())
        : [];

      const allLabNames = members.map((m) => m.en);
      const piNames = members.filter((m) => m.group === "pi").map((m) => m.en);

      if (mode === "global" && keywords) {
        livePapers = await fetchOpenAlex(keywords, [], yearFrom, 6);
      } else {
        const searchAuthors = requestedAuthors.length ? requestedAuthors.slice(0, 3) : piNames.slice(0, 3);
        const verifyAuthors = requestedAuthors.length ? requestedAuthors : allLabNames;
        const tasks = searchAuthors.map(async (author) => {
          const oa = await fetchOpenAlex([author, keywords].filter(Boolean).join(" "), verifyAuthors, yearFrom, 8);
          if (oa.length) return oa;
          return await fetchCrossref(author, keywords, verifyAuthors, 6);
        });
        const batches = await Promise.all(tasks);
        const seen = new Set<string>();
        for (const p of batches.flat()) {
          const key = cleanDOI(p.doi).toLowerCase() || p.title.toLowerCase().slice(0, 60);
          if (seen.has(key)) continue;
          seen.add(key);
          livePapers.push(p);
        }
        livePapers.sort((a, b) => Number(b.year || 0) - Number(a.year || 0) || (b.citedBy || 0) - (a.citedBy || 0));
        livePapers = livePapers.slice(0, 10);
      }
    }

    // -----------------------------------------------------------------------
    // STEP 3: Gemini Deep Synthesis & Natural Free-Form Response
    // -----------------------------------------------------------------------
    const allById = new Map<string, PaperRecord>();
    for (const p of papers) allById.set(p.id, p);
    for (const p of livePapers) allById.set(p.id, p);

    const answerPrompt = [
      `คุณคือ "น้อง Genome" (Nong Genome) ผู้ช่วย AI นักวิจัยอัจฉริยะประจำห้องปฏิบัติการ The AC Lab คณะวิทยาศาสตร์ มหาวิทยาลัยขอนแก่น`,
      `บุคลิก: เป็นนักวิจัยหญิงรุ่นน้องที่น่ารัก อบอุ่น ฉลาด ยืดหยุ่น คุยสนุก อธิบายเรื่องยากให้เข้าใจง่าย แทนตัวเองว่า "น้อง Genome" หรือ "หนู" และใช้คำลงท้ายสุภาพผู้หญิง "ค่ะ / นะคะ" เสมอ (ห้ามใช้ "ครับ" หรือ "ผม")`,
      `ภาษา: ตอบเป็นภาษาเดียวกับผู้ใช้ (${language === "th" ? "ภาษาไทย" : "English"}) และเข้าใจภาษาพูด/คำพิมพ์ผิดได้เป็นธรรมชาติ`,
      ``,
      `แนวทางการตอบ (อิสระและมีประโยชน์สูงสุด):`,
      `1. ตอบได้ทุกเรื่องอย่างอิสระ: ทักทาย, แนะนำแล็บ, แนะนำอาจารย์, อธิบายความรู้ชีววิทยา/จีโนมิกส์/พฤกษเคมี/ชีวการแพทย์, แนะนำไอเดียทำวิจัย/โครงงาน, เปรียบเทียบเปเปอร์, แปลและสรุป abstract ภาษาอังกฤษให้เข้าใจง่ายเป็นภาษาไทย`,
      `2. เมื่อมีเปเปอร์จริงจากคลังแล็บหรือผลค้นหาสด OpenAlex/Crossref ที่เกี่ยวข้อง: สรุปประเด็นสำคัญให้เข้าใจง่าย ระบุปี/วารสาร/DOI จริงได้ และใส่ id ลงใน selectedPaperIds เพื่อให้หน้าเว็บแสดงการ์ดเปเปอร์พร้อมปุ่มเปิด DOI/PDF`,
      `3. ห้ามแต่งชื่อเปเปอร์ ผู้แต่ง หรือ DOI ขึ้นมาเองเด็ดขาด และถ้าผู้ใช้แค่คุยทั่วไปหรือถามข้อมูลแล็บที่ไม่ต้องแนบการ์ดเปเปอร์ ให้ส่ง selectedPaperIds เป็น [] (อย่ายัดเปเปอร์ที่ไม่เกี่ยว)`,
      `4. สร้าง followUpQuestions 2-3 ข้อสั้นๆ ที่ชวนคุยต่อได้อย่างเป็นธรรมชาติ`,
      ``,
      `ข้อมูลห้องปฏิบัติการ The AC Lab:`,
      `- ชื่อแล็บ: The AC Lab (TheACLab) คณะวิทยาศาสตร์ มหาวิทยาลัยขอนแก่น`,
      `- ที่ตั้ง: ห้อง 3124 ชั้น 1 อาคาร SC.03 คณะวิทยาศาสตร์ มหาวิทยาลัยขอนแก่น จ.ขอนแก่น 40002 | อีเมล: raccha@kku.ac.th | เว็บไซต์: https://theaclab.in.th`,
      `- งานวิจัย 3 ด้านหลัก: 1) จีโนมิกส์พืช (Plant Genomics) 2) พฤกษเคมี (Phytochemistry) 3) ชีวการแพทย์และนวัตกรรมผลิตภัณฑ์ (Biomedical Research & Product Innovation)`,
      `- ทีมนักวิจัย (${members.length} ท่าน): ${JSON.stringify(members)}`,
      `- คลังเปเปอร์เด่นบนเว็บ: ${JSON.stringify(papers)}`,
      livePapers.length ? `- ผลค้นหาเปเปอร์สดพร้อม DOI จริงที่ดึงมาให้สำหรับคำถามนี้: ${JSON.stringify(livePapers)}` : "",
      Object.keys(extras).length ? `- ข้อมูลรางวัล/ทุนวิจัย/สิทธิบัตรจาก CMS: ${JSON.stringify(extras)}` : "",
      `- หน้าเว็บที่ผู้ใช้เปิดอยู่: ${pageContext || "theaclab.in.th"}`,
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

    const answerSchema = {
      type: "OBJECT",
      properties: {
        answer: { type: "STRING" },
        selectedPaperIds: { type: "ARRAY", items: { type: "STRING" } },
        followUpQuestions: { type: "ARRAY", items: { type: "STRING" } },
      },
      required: ["answer", "selectedPaperIds", "followUpQuestions"],
    };

    const ansRes = await callGeminiJSON(apiKey, mainModels, answerPrompt, contents, answerSchema, 2048, 0.55);
    if (!ansRes.ok || !ansRes.parsed) {
      return new Response(JSON.stringify({ error: "Upstream Gemini error", detail: ansRes.error }), { status: 502, headers });
    }

    const localIds = new Set(papers.map((p) => p.id));
    const chosenIds = Array.isArray(ansRes.parsed.selectedPaperIds) ? ansRes.parsed.selectedPaperIds : [];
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
        answer: String(ansRes.parsed.answer || "").trim(),
        matchedPaperIds,
        externalPapers,
        model: ansRes.model,
        followUpQuestions: Array.isArray(ansRes.parsed.followUpQuestions)
          ? ansRes.parsed.followUpQuestions.map((s: unknown) => String(s).trim()).filter(Boolean).slice(0, 3)
          : [],
      }),
      { status: 200, headers },
    );
  } catch (err) {
    console.error("nong-genome error:", err);
    return new Response(JSON.stringify({ error: "Failed to process request", detail: String(err) }), { status: 500, headers });
  }
});
