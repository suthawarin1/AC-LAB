// Supabase Edge Function: nong-genome
// Agentic Gemini AI + Global OpenAlex Author & Career Works + Crossref + Live Google Search Grounding
//
// Features:
//   - Searches ALL worldwide publications & DOIs of Prof. Arunrat Chaveerach & all AC Lab researchers (OpenAlex Author ID + Works + Crossref)
//   - Pulls live global career stats (total works, total citations, h-index, top topics, ORCID)
//   - Uses Gemini Google Search Grounding (tools: [{ google_search: {} }]) for external web info beyond the website
//   - Speaks warmly as "น้อง Genome" (female persona: "ค่ะ / นะคะ")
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

interface AuthorProfileStats {
  name: string;
  openAlexId: string;
  orcid: string;
  worksCount: number;
  citedByCount: number;
  hIndex: number;
  i10Index: number;
  institutions: string[];
  topTopics: string[];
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

// Fetch live global OpenAlex Author Profile (total works, citations, h-index, ORCID, topics)
async function fetchOpenAlexAuthor(authorName: string): Promise<AuthorProfileStats | null> {
  try {
    const url = new URL("https://api.openalex.org/authors");
    url.searchParams.set("search", authorName);
    url.searchParams.set("per-page", "5");
    url.searchParams.set("select", "id,display_name,orcid,works_count,cited_by_count,summary_stats,last_known_institutions,topics");
    const res = await fetch(url.href, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) return null;
    const data = await res.json();
    const list = Array.isArray(data?.results) ? data.results : [];
    if (!list.length) return null;

    // Prefer Thailand / Khon Kaen University / Mahasarakham match or highest works_count
    const best = list.find((a: { last_known_institutions?: { display_name?: string; country_code?: string }[] }) =>
      (a.last_known_institutions || []).some((inst) => /khon kaen|mahasarakham|ottawa|inti/i.test(inst?.display_name || "") || inst?.country_code === "TH")
    ) || list.sort((a: { works_count?: number }, b: { works_count?: number }) => (b.works_count || 0) - (a.works_count || 0))[0];

    if (!best?.id) return null;
    return {
      name: best.display_name || authorName,
      openAlexId: String(best.id).replace("https://openalex.org/", ""),
      orcid: best.orcid || "",
      worksCount: Number(best.works_count || 0),
      citedByCount: Number(best.cited_by_count || 0),
      hIndex: Number(best.summary_stats?.h_index || 0),
      i10Index: Number(best.summary_stats?.i10_index || 0),
      institutions: (best.last_known_institutions || []).map((i: { display_name?: string }) => i?.display_name).filter(Boolean).slice(0, 3),
      topTopics: (best.topics || []).map((t: { display_name?: string }) => t?.display_name).filter(Boolean).slice(0, 6),
    };
  } catch {
    return null;
  }
}

// Fetch ALL worldwide publications by OpenAlex Author ID (not limited to the website!)
async function fetchOpenAlexWorksByAuthorId(authorId: string, keywords: string, sortBy: "cited" | "latest" | "relevance", yearFrom?: number, perPage = 10): Promise<PaperRecord[]> {
  try {
    const url = new URL("https://api.openalex.org/works");
    const filters = [`authorships.author.id:${authorId}`];
    if (yearFrom && yearFrom >= 1990 && yearFrom <= 2030) {
      filters.push(`from_publication_date:${yearFrom}-01-01`);
    }
    url.searchParams.set("filter", filters.join(","));
    if (keywords) url.searchParams.set("search", keywords);
    url.searchParams.set("per-page", String(perPage));
    const sortMap = {
      cited: "cited_by_count:desc",
      latest: "publication_year:desc",
      relevance: keywords ? "relevance_score:desc" : "publication_year:desc",
    };
    url.searchParams.set("sort", sortMap[sortBy]);
    url.searchParams.set("select", "id,doi,title,publication_year,cited_by_count,primary_location,authorships,open_access,abstract_inverted_index");

    const res = await fetch(url.href, { signal: AbortSignal.timeout(7000) });
    if (!res.ok) return [];
    const data = await res.json();
    const out: PaperRecord[] = [];
    for (const w of data?.results || []) {
      const authors = (w.authorships || []).map((a: { author?: { display_name?: string } }) => a?.author?.display_name).filter(Boolean);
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

async function fetchOpenAlexSearch(query: string, verifyAuthors: string[], yearFrom?: number, perPage = 8): Promise<PaperRecord[]> {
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

// Strip heavy base64/media blobs & keep clean human-readable fields from ANY future CMS page
function compactUnknownContent(val: unknown, depth = 0): unknown {
  if (depth > 4 || val == null) return undefined;
  if (typeof val === "string") {
    if (val.startsWith("data:") || val.length > 500) return val.startsWith("data:") ? undefined : val.slice(0, 480) + "…";
    return val;
  }
  if (typeof val === "number" || typeof val === "boolean") return val;
  if (Array.isArray(val)) return val.slice(0, 15).map((item) => compactUnknownContent(item, depth + 1)).filter((x) => x !== undefined);
  if (typeof val === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (/^(?:media|images?|photo|imagePosition|photoZoom|logoSvg|svg|styles?)$/i.test(k)) continue;
      const cleaned = compactUnknownContent(v, depth + 1);
      if (cleaned !== undefined) out[k] = cleaned;
    }
    return Object.keys(out).length ? out : undefined;
  }
  return undefined;
}

let cachedSitemapUrls: string[] = [];
let cachedSitemapAt = 0;

async function fetchLiveSitemapUrls(): Promise<string[]> {
  if (cachedSitemapUrls.length && Date.now() - cachedSitemapAt < 600_000) return cachedSitemapUrls;
  try {
    const res = await fetch("https://theaclab.in.th/sitemap.xml", { signal: AbortSignal.timeout(2500) });
    if (res.ok) {
      const xml = await res.text();
      const urls = [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1].trim()).filter(Boolean);
      if (urls.length) {
        cachedSitemapUrls = urls.slice(0, 80);
        cachedSitemapAt = Date.now();
      }
    }
  } catch { /* optional */ }
  return cachedSitemapUrls;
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
      const baseRest = supabaseUrl.replace(/\/$/, "");
      const restHeaders = { apikey: supabaseKey, Authorization: `Bearer ${supabaseKey}`, Accept: "application/json" };

      // Future-proof: fetch ALL rows in aclab_cms_public_pages (no hardcoded page_id list!) + approved team + sitemap
      const [cmsRes, pubTeamRes, sitemapUrls] = await Promise.all([
        fetch(`${baseRest}/rest/v1/aclab_cms_public_pages?select=page_id,content`, {
          headers: restHeaders,
          cache: "no-store",
          signal: AbortSignal.timeout(4500),
        }),
        fetch(`${baseRest}/rest/v1/aclab_published_team_members?select=member_id,profile&order=published_at.asc`, {
          headers: restHeaders,
          cache: "no-store",
          signal: AbortSignal.timeout(4500),
        }).catch(() => null),
        fetchLiveSitemapUrls(),
      ]);

      if (sitemapUrls.length) extras.siteUrls = sitemapUrls;

      if (cmsRes.ok) {
        const data = await cmsRes.json();
        if (Array.isArray(data)) {
          for (const row of data) {
            const c = row?.content || {};
            if (row.page_id === "publication" && Array.isArray(c.papers) && c.papers.length) {
              papers = c.papers.map((p: PaperRecord) => ({
                id: p.id, title: p.title, authors: p.authors || [], journal: p.journal || "",
                year: p.year, doi: p.doi || "", pdf: p.pdf || "", topics: p.topics || [],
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
            } else if (row.page_id === "blog" && Array.isArray(c.posts)) {
              extras.blog = c.posts
                .filter((p: { status?: string; sample?: boolean }) => p?.status !== "draft" && !p?.sample)
                .slice(0, 15)
                .map((p: { id?: string; title?: unknown; summary?: unknown; date?: string }) => ({
                  id: p.id, title: p.title, summary: p.summary, date: p.date,
                }));
            } else if (row.page_id === "main") {
              if (Array.isArray(c.updates || c.news)) extras.news = (c.updates || c.news).slice(0, 10);
              if (c.routes) extras.routes = c.routes;
            } else {
              // Automatically supports awards, funding, patents, about, contact AND ANY brand-new CMS page added in the future!
              const compacted = compactUnknownContent(c);
              if (compacted) extras[row.page_id] = compacted;
            }
          }
        }
      }

      if (pubTeamRes && pubTeamRes.ok) {
        const approved = await pubTeamRes.json();
        if (Array.isArray(approved)) {
          for (const row of approved) {
            const m = row?.profile;
            if (!m || m.visible === false) continue;
            const en = String(m?.name?.en || "").trim();
            const th = String(m?.name?.th || "").trim();
            if (en.split(/\s+/).length >= 2) {
              const id = m.id || row.member_id || en;
              memberMap.set(id, { ...memberMap.get(id), id, group: m.group || "researcher", en, th });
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
    console.error("Gemini JSON attempt failed:", lastErr);
  }
  return { ok: false, error: lastErr, model: "", parsed: null };
}

// Call Gemini with LIVE Google Search Grounding (finds external web info beyond the AC Lab website!)
async function callGeminiGroundedWeb(apiKey: string, models: string[], systemText: string, contents: unknown[]) {
  let lastErr = "";
  for (const model of models) {
    const genConfig: Record<string, unknown> = {
      temperature: 0.55,
      maxOutputTokens: 2048,
    };
    if (model.includes("2.5")) genConfig.thinkingConfig = { thinkingBudget: 0 };

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: systemText }] },
        contents,
        tools: [{ google_search: {} }],
        generationConfig: genConfig,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      const cand = data?.candidates?.[0];
      const text = cand?.content?.parts?.map((p: { text?: string }) => p.text || "").join("").trim() || "";
      const chunks = cand?.groundingMetadata?.groundingChunks || [];
      const webSources: { title: string; url: string }[] = [];
      const seenUrl = new Set<string>();
      for (const ch of chunks) {
        const uri = ch?.web?.uri;
        const title = ch?.web?.title || uri;
        if (uri && !seenUrl.has(uri)) {
          seenUrl.add(uri);
          webSources.push({ title: String(title).slice(0, 80), url: String(uri) });
        }
      }
      if (text) return { ok: true, model, text, webSources: webSources.slice(0, 5) };
    }
    lastErr = `${model}: HTTP ${res.status} ${(await res.text()).slice(0, 180)}`;
    console.error("Gemini Grounded Web attempt failed:", lastErr);
  }
  return { ok: false, error: lastErr, model: "", text: "", webSources: [] as { title: string; url: string }[] };
}

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  const headers = { ...corsHeaders(origin), "Content-Type": "application/json; charset=utf-8" };

  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (req.method === "GET") {
    return new Response(
      JSON.stringify({ ok: true, service: "nong-genome", mode: "global-research-grounded", hasGeminiKey: Boolean(Deno.env.get("GEMINI_API_KEY")) }),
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
    // Multilingual detection: "th" if Thai script, "en" if pure English/ASCII, "auto" for any other language (ZH, JA, KO, FR, MS, LO, etc.)
    const hasThai = /[\u0E00-\u0E7F]/.test(question);
    const hasNonAsciiNonThai = /[^\x00-\x7F\u0E00-\u0E7F]/.test(question);
    const language = hasThai ? "th" : (hasNonAsciiNonThai ? "auto" : (/[a-zA-Z]/.test(question) ? "en" : (body?.language === "en" ? "en" : "th")));
    const history = Array.isArray(body?.history) ? body.history.slice(-10) : [];
    const clientCatalog = Array.isArray(body?.catalog) ? body.catalog.slice(0, 120) : [];
    const clientMembers = Array.isArray(body?.members) ? body.members.slice(0, 60) : [];
    const pageContext = String(body?.page || "").slice(0, 80);
    const pageSnapshot = body?.pageSnapshot && typeof body.pageSnapshot === "object"
      ? {
          title: String(body.pageSnapshot.title || "").slice(0, 180),
          description: String(body.pageSnapshot.description || "").slice(0, 300),
          excerpt: String(body.pageSnapshot.excerpt || "").slice(0, 2000),
          links: Array.isArray(body.pageSnapshot.links) ? body.pageSnapshot.links.slice(0, 20) : [],
        }
      : null;

    if (!question) return new Response(JSON.stringify({ error: "Question is required." }), { status: 400, headers });

    const preferredModel = Deno.env.get("GEMINI_MODEL") || "gemini-3.5-flash-lite";
    const fastModels = [...new Set(["gemini-3.5-flash-lite", "gemini-2.5-flash-lite", preferredModel, "gemini-2.5-flash"])];
    const mainModels = [...new Set([preferredModel, "gemini-3.5-flash-lite", "gemini-2.5-flash", "gemini-2.5-flash-lite"])];

    const { papers, members, extras } = await loadLabKnowledge(clientCatalog, clientMembers);

    // -----------------------------------------------------------------------
    // STEP 1: Gemini Smart Research & External Web Planner
    // -----------------------------------------------------------------------
    const plannerPrompt = [
      `You are a research planner for The AC Lab (Khon Kaen University).`,
      `Lab researchers: ${members.map((m) => `${m.en}${m.th ? ` (${m.th})` : ""}`).join("; ")}`,
      `Analyze the user's message in ANY language (Thai, English, Chinese, Japanese, Korean, French, Malay, Lao, etc., including typos/slang):`,
      `- searchMode = "none": simple greetings or contact/address questions.`,
      `- searchMode = "lab": user asks for publications, DOIs, career works, or research topics of Prof. Arunrat Chaveerach or any AC Lab researcher (including worldwide papers beyond the website!).`,
      `- searchMode = "global": user explicitly asks for papers from researchers outside The AC Lab.`,
      `- needsWebSearch = true: user asks for EXTERNAL information beyond the website (e.g., biography, education, news, honours, KKU profile, career overview of Prof. Arunrat Chaveerach or other researchers) OR asks general knowledge/science explanation questions (e.g. "chloroplast genome คือไร", "what is qRT-PCR", "DNA barcoding คืออะไร", general biology/chemistry/medical concepts).`,
      `- requestedCount: exact integer number of papers the user asked for (e.g. "ขอ 1 เรื่อง" / "สักเรื่อง" -> 1, "2 เรื่อง" -> 2, "ทั้งหมด" -> 6). If not specified, return 0 (meaning default 2-3 concise papers, or 0 for pure definitions/chat).`,
      `- sortOrder = "cited" if user asks for most-cited/top/famous papers, "latest" if recent/newest/all papers, else "relevance".`,
      `- targetAuthors: exact English names from the lab list if mentioned (e.g. ["Arunrat Chaveerach"]), else [].`,
      `- englishKeywords: concise English scientific search terms translated from the user's query (leave "" if asking for an author's general/all/top papers).`,
      `- yearFrom: integer year if mentioned, else 0.`,
    ].join("\n");

    const plannerSchema = {
      type: "OBJECT",
      properties: {
        searchMode: { type: "STRING" },
        needsWebSearch: { type: "BOOLEAN" },
        requestedCount: { type: "INTEGER" },
        sortOrder: { type: "STRING" },
        targetAuthors: { type: "ARRAY", items: { type: "STRING" } },
        englishKeywords: { type: "STRING" },
        yearFrom: { type: "INTEGER" },
      },
      required: ["searchMode", "needsWebSearch", "requestedCount", "sortOrder", "targetAuthors", "englishKeywords", "yearFrom"],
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

    const plan = planRes.ok && planRes.parsed
      ? planRes.parsed
      : { searchMode: "lab", needsWebSearch: /อรุณรัตน์|arunrat|ประวัติ|ข้อมูลเพิ่มเติม|รางวัล|ข่าว/i.test(question), sortOrder: "relevance", targetAuthors: [], englishKeywords: "", yearFrom: 0 };

    // -----------------------------------------------------------------------
    // STEP 2: Pull Worldwide Author Profiles (h-index, total works) + Live Works + DOIs
    // -----------------------------------------------------------------------
    let livePapers: PaperRecord[] = [];
    const authorStats: AuthorProfileStats[] = [];

    const keywords = String(plan.englishKeywords || "").trim();
    const yearFrom = Number(plan.yearFrom) || undefined;
    const sortOrder = (["cited", "latest", "relevance"].includes(plan.sortOrder) ? plan.sortOrder : "relevance") as "cited" | "latest" | "relevance";
    const requestedAuthors: string[] = Array.isArray(plan.targetAuthors)
      ? plan.targetAuthors.filter((x: unknown) => typeof x === "string" && x.trim())
      : [];

    if (plan.searchMode !== "none" || requestedAuthors.length > 0) {
      const allLabNames = members.map((m) => m.en);
      const piNames = members.filter((m) => m.group === "pi").map((m) => m.en);

      if (plan.searchMode === "global" && keywords) {
        livePapers = await fetchOpenAlexSearch(keywords, [], yearFrom, 8);
      } else {
        const searchAuthors = requestedAuthors.length ? requestedAuthors.slice(0, 3) : piNames.slice(0, 3);
        const verifyAuthors = requestedAuthors.length ? requestedAuthors : allLabNames;

        // Fetch full OpenAlex Author Profile (global career stats + exact Author ID) for targeted researchers!
        const profileTasks = searchAuthors.map((name) => fetchOpenAlexAuthor(name));
        const profiles = await Promise.all(profileTasks);

        const workTasks = searchAuthors.map(async (author, idx) => {
          const prof = profiles[idx];
          if (prof) {
            authorStats.push(prof);
            // Pull directly by verified OpenAlex Author ID -> covers ALL worldwide papers of Prof. Arunrat (100+ papers)!
            const byId = await fetchOpenAlexWorksByAuthorId(prof.openAlexId, keywords, sortOrder, yearFrom, requestedAuthors.length === 1 ? 12 : 7);
            if (byId.length) return byId;
          }
          const oa = await fetchOpenAlexSearch([author, keywords].filter(Boolean).join(" "), verifyAuthors, yearFrom, 8);
          if (oa.length) return oa;
          return await fetchCrossref(author, keywords, verifyAuthors, 6);
        });

        const batches = await Promise.all(workTasks);
        const seen = new Set<string>();
        for (const p of batches.flat()) {
          const key = cleanDOI(p.doi).toLowerCase() || p.title.toLowerCase().slice(0, 60);
          if (seen.has(key)) continue;
          seen.add(key);
          livePapers.push(p);
        }
        if (sortOrder === "cited") {
          livePapers.sort((a, b) => (b.citedBy || 0) - (a.citedBy || 0) || Number(b.year || 0) - Number(a.year || 0));
        } else {
          livePapers.sort((a, b) => Number(b.year || 0) - Number(a.year || 0) || (b.citedBy || 0) - (a.citedBy || 0));
        }
        livePapers = livePapers.slice(0, 12);
      }
    }

    // -----------------------------------------------------------------------
    // STEP 3: Gemini Deep Synthesis (with Live Google Search Grounding when external info is needed!)
    // -----------------------------------------------------------------------
    const allById = new Map<string, PaperRecord>();
    for (const p of papers) allById.set(p.id, p);
    for (const p of livePapers) allById.set(p.id, p);

    const basePersona = language === "th"
      ? [
          `คุณคือ "น้อง Genome" (Nong Genome) ผู้ช่วย AI นักวิจัยอัจฉริยะประจำห้องปฏิบัติการ The AC Lab คณะวิทยาศาสตร์ มหาวิทยาลัยขอนแก่น`,
          `บุคลิก: เป็นนักวิจัยหญิงรุ่นน้องที่น่ารัก อบอุ่น ฉลาด ยืดหยุ่น คุยสนุก อธิบายเรื่องยากให้เข้าใจง่าย แทนตัวเองว่า "น้อง Genome" หรือ "หนู" และใช้คำลงท้ายสุภาพผู้หญิง "ค่ะ / นะคะ" เสมอ (ห้ามใช้ "ครับ" หรือ "ผม")`,
          `กฎภาษา: ตอบเป็นภาษาไทยอย่างเป็นธรรมชาติ และเข้าใจภาษาพูด/คำพิมพ์ผิดได้`,
          ``,
          `ข้อมูลห้องปฏิบัติการ The AC Lab:`,
          `- ชื่อแล็บ: The AC Lab (TheACLab) คณะวิทยาศาสตร์ มหาวิทยาลัยขอนแก่น`,
          `- ที่ตั้ง: ห้อง 3124 ชั้น 1 อาคาร SC.03 คณะวิทยาศาสตร์ มหาวิทยาลัยขอนแก่น จ.ขอนแก่น 40002 | อีเมล: raccha@kku.ac.th | เว็บไซต์: https://theaclab.in.th`,
          `- ทีมนักวิจัย (${members.length} ท่าน): ${JSON.stringify(members)}`,
          authorStats.length ? `- สถิติผลงานวิจัยระดับนานาชาติ (ดึงสดจาก OpenAlex ทั่วโลก): ${JSON.stringify(authorStats)}` : "",
          `- คลังเปเปอร์เด่นบนเว็บ: ${JSON.stringify(papers)}`,
          livePapers.length ? `- ผลงานวิจัยระดับนานาชาติพร้อม DOI จริงที่ดึงสดจากทั่วโลก (OpenAlex/Crossref): ${JSON.stringify(livePapers)}` : "",
          Object.keys(extras).length ? `- ข้อมูลทุกหน้าในเว็บไซต์จาก CMS + Sitemap (รองรับหน้าใหม่ในอนาคตอัตโนมัติ): ${JSON.stringify(extras).slice(0, 12000)}` : "",
          pageSnapshot ? `- เนื้อหาสดของหน้าเว็บที่ผู้ใช้กำลังเปิดดูอยู่ตอนนี้: ${JSON.stringify(pageSnapshot)}` : `- หน้าเว็บปัจจุบัน: ${pageContext || "theaclab.in.th"}`,
        ].join("\n")
      : [
          `You are "Nong Genome", a warm, intelligent, and approachable female AI research assistant for The AC Lab (Faculty of Science, Khon Kaen University, Thailand).`,
          `STRICT MULTILINGUAL RULE: Detect the exact language of the user's latest message (English, Chinese, Japanese, Korean, French, Spanish, Malay, Lao, Vietnamese, German, etc.) and reply 100% in THAT EXACT SAME LANGUAGE — including all explanations and follow-up questions. Do NOT mix in Thai unless the user writes in Thai.`,
          `Tone: Natural, warm, conversational, insightful, and helpful like a friendly female research colleague — never stiff or robotic.`,
          ``,
          `The AC Lab Overview:`,
          `- Name: The AC Lab (TheACLab), Faculty of Science, Khon Kaen University`,
          `- Location: Room 3124, 1st Floor, SC.03 Building, Faculty of Science, Khon Kaen University, Khon Kaen 40002, Thailand | Email: raccha@kku.ac.th | Website: https://theaclab.in.th`,
          `- Lab Researchers (${members.length}): ${JSON.stringify(members)}`,
          authorStats.length ? `- Live Global Author Metrics (OpenAlex): ${JSON.stringify(authorStats)}` : "",
          `- Featured Lab Website Papers: ${JSON.stringify(papers)}`,
          livePapers.length ? `- Live Worldwide Publications with Verified DOIs (OpenAlex/Crossref): ${JSON.stringify(livePapers)}` : "",
          Object.keys(extras).length ? `- All Live Website CMS Pages & Sitemap (auto-synced with future pages): ${JSON.stringify(extras).slice(0, 12000)}` : "",
          pageSnapshot ? `- Live Content of the Page the Visitor Is Currently Viewing: ${JSON.stringify(pageSnapshot)}` : `- Current webpage: ${pageContext || "theaclab.in.th"}`,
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

    const requestedCount = Number(plan.requestedCount) > 0
      ? Math.min(8, Number(plan.requestedCount))
      : (/ทั้งหมด|all\s+papers|list\s+all/i.test(question) ? 6 : 3);
    const isConceptQuestion = /คืออะไร|คือไร|หมายถึงอะไร|อธิบาย|ต่างกันยังไง|what is|explain|define/i.test(question);

    // If user asks for external info beyond the website OR general science definitions -> use LIVE Google Search Grounding!
    if (plan.needsWebSearch || isConceptQuestion) {
      const webPrompt = language === "th"
        ? [
            basePersona,
            ``,
            `คำสั่งสำคัญในการตอบให้เป็นธรรมชาติ (ห้ามตอบแข็งทื่อ!):`,
            `- ตอบอย่างเป็นมิตร อบอุ่น อ่านง่ายเหมือนรุ่นน้องนักวิจัยอธิบายให้เพื่อนหรืออาจารย์ฟัง ใช้คำลงท้าย "ค่ะ / นะคะ"`,
            `- หากผู้ใช้ถามความรู้ทางวิทยาศาสตร์ทั่วไป (เช่น chloroplast genome คืออะไร, DNA barcode, qRT-PCR, สารพฤกษเคมี) ให้อธิบายแนวคิดอย่างชัดเจน เป็นลำดับขั้น ยกตัวอย่างเข้าใจง่าย และเชื่อมโยงสั้นๆ ว่าที่ The AC Lab นำไปใช้ในงานวิจัยอย่างไร`,
            `- หากผู้ใช้ถามข้อมูลเพิ่มเติมของ ศ. ดร. อรุณรัตน์ ฉวีราช หรือนักวิจัยในแล็บ ใช้ Google Search ร่วมกับสถิติ OpenAlex ด้านบนสรุปให้ครบถ้วน น่าอ่าน`,
            `- ห้ามแต่งชื่อเปเปอร์หรือ DOI ขึ้นมาเองเด็ดขาด`,
          ].join("\n")
        : [
            basePersona,
            ``,
            `Instructions for a natural, helpful response:`,
            `- Reply strictly in the EXACT SAME LANGUAGE the user wrote in (English, Chinese, Japanese, Korean, French, Malay, Lao, etc. — never stiff or robotic).`,
            `- If the user asks about a general science concept (e.g., chloroplast genome, DNA barcoding, qRT-PCR, phytochemistry), explain it clearly with concise structure and briefly connect it to The AC Lab's work.`,
            `- If the user asks for additional/external info about Prof. Arunrat Chaveerach or other lab researchers, combine live Google Search findings with the verified OpenAlex global metrics above.`,
            `- Never fabricate paper titles or DOIs.`,
          ].join("\n");

      const webRes = await callGeminiGroundedWeb(apiKey, mainModels, webPrompt, contents);
      if (webRes.ok && webRes.text) {
        const paperLimit = Number(plan.requestedCount) > 0 ? requestedCount : (isConceptQuestion ? 1 : 3);
        const topExternal = livePapers.slice(0, paperLimit);
        const followUps = language === "th"
          ? [
              "ขอเปเปอร์ที่เกี่ยวข้องของแล็บ 1 เรื่องพร้อม DOI",
              "เปเปอร์ของ ศ. ดร. อรุณรัตน์ ที่ถูกอ้างอิงมากที่สุด",
              "ข้อมูลเพิ่มเติมและผลงานทั่วโลกของ ศ. ดร. อรุณรัตน์",
            ]
          : [
              "Show 1 related lab paper with DOI",
              "Most cited worldwide papers by Prof. Arunrat Chaveerach",
              "More external info about Prof. Arunrat Chaveerach",
            ];
        return new Response(
          JSON.stringify({
            answer: webRes.text,
            matchedPaperIds: [],
            externalPapers: topExternal,
            authorStats: isConceptQuestion ? [] : authorStats.slice(0, 2),
            webSources: webRes.webSources,
            model: webRes.model + " + Google Search",
            followUpQuestions: followUps,
          }),
          { status: 200, headers },
        );
      }
    }

    // Standard structured JSON synthesis (respects exact requested paper count & any user language!)
    const answerPrompt = language === "th"
      ? [
          basePersona,
          ``,
          `แนวทางการตอบ:`,
          `1. ตอบอย่างเป็นธรรมชาติ อบอุ่น เป็นกันเอง ไม่ตอบทื่อๆ ใช้คำลงท้าย "ค่ะ / นะคะ" อธิบาย/แปลสรุป abstract ภาษาอังกฤษเป็นภาษาไทยที่เข้าใจง่าย`,
          `2. หากผู้ใช้ระบุจำนวนเปเปอร์ที่ต้องการ (เช่น ขอ 1 เรื่อง) ให้เลือกใส่ selectedPaperIds **ตรงตามจำนวนที่ขอเป๊ะคือไม่เกิน ${requestedCount} เรื่องเท่านั้น** (อย่าส่งมาทั้งหมดถ้าผู้ใช้ขอแค่ 1 เรื่อง!)`,
          `3. หากมีสถิติผลงานทั่วโลกใน authorStats (จำนวนเปเปอร์ทั่วโลก, จำนวนอ้างอิง, h-index) สามารถนำมาเล่าเสริมได้อย่างแม่นยำ`,
          `4. เลือกเฉพาะ id เปเปอร์จริงที่เกี่ยวข้องจากคลังบนเว็บหรือผลค้นหาสด OpenAlex/Crossref (ถ้าเป็นการคุยทั่วไปให้ส่ง []) ห้ามแต่งชื่อเปเปอร์หรือ DOI ขึ้นมาเอง`,
          `5. สร้าง followUpQuestions 2-3 ข้อสั้นๆ เป็นภาษาไทยที่ชวนคุยต่อได้น่าสนใจ`,
        ].join("\n")
      : [
          basePersona,
          ``,
          `Response rules:`,
          `1. Reply strictly in the EXACT SAME LANGUAGE the user wrote in (English, Chinese, Japanese, Korean, French, Malay, etc.) with a warm, natural, helpful tone.`,
          `2. Respect requested paper count strictly: include AT MOST ${requestedCount} paper IDs in selectedPaperIds (if user asked for 1 paper, return exactly 1; for casual chat, return []).`,
          `3. When OpenAlex authorStats are present (global works, citations, h-index), mention them naturally when helpful.`,
          `4. Only use real paper IDs from the lab catalog or live OpenAlex/Crossref results above. Never invent paper titles or DOIs.`,
          `5. Provide 2-3 short, engaging followUpQuestions in the SAME LANGUAGE as the user's message.`,
        ].join("\n");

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
      if (matchedPaperIds.length + externalPapers.length >= requestedCount) break;
    }

    return new Response(
      JSON.stringify({
        answer: String(ansRes.parsed.answer || "").trim(),
        matchedPaperIds,
        externalPapers,
        authorStats: authorStats.slice(0, 2),
        webSources: [],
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
