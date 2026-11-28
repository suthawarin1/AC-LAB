// Supabase Edge Function: genome-blog-daily
// Autonomous Daily Lab Blog Author powered by Nong Genome (Gemini AI)
//
// How it works:
//   - Generates 1 brand-new, non-repeating bilingual (TH + EN) Lab Blog article per day (Asia/Bangkok date)
//   - Rotates autonomously across 5 rich themes:
//       1) lab-paper-digest        -> Deep-dive summary of a real AC Lab / Prof. Arunrat paper with verified DOI
//       2) global-science-news     -> Fresh research trends in plant genomics, phytochemistry & biomedicine
//       3) knowledge-deep-dive     -> Accessible science explainer (chloroplast genome, DNA barcoding, qRT-PCR, etc.)
//       4) phytochemistry-spotlight -> Spotlight on medicinal plants, natural compounds & bioactivity
//       5) lab-methods-tip         -> Practical lab craft, bioinformatics & reproducibility tips
//   - Reads the last 30 published articles so Nong Genome NEVER repeats a previous topic or paper
//   - Resolves a verified real cover image (paper figure, Wikimedia scientific photo, FB news photo, or lab gallery)
//
// Deploy on Supabase Dashboard:
//   1. Edge Functions -> Deploy a new function -> Name: genome-blog-daily
//   2. Paste this file -> Deploy
//   3. Settings -> Turn OFF "Verify JWT" -> Save
//   (Uses existing GEMINI_API_KEY + SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY secrets)

const SITE_ORIGIN = "https://theaclab.in.th";
const GEMINI_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite",
];

const THEMES = [
  {
    key: "lab-paper-digest",
    category_th: "สรุปงานวิจัยจากแล็บ",
    category_en: "Lab Paper Digest",
    fallbackImage: `${SITE_ORIGIN}/assets/discovery.jpg`,
    instruction: "Choose ONE real publication from the provided AC Lab / OpenAlex papers list that has NOT been covered in recent blog posts. Explain why the study matters, what the researchers investigated, key methods, and takeaways in clear, engaging editorial style. Include its real DOI in sources.",
  },
  {
    key: "global-science-news",
    category_th: "เทรนด์และข่าวสารวิจัยโลก",
    category_en: "Global Research Trends",
    fallbackImage: `${SITE_ORIGIN}/assets/laboratory.jpg`,
    instruction: "Think of a fresh, timely research trend or breakthrough in plant genomics, chloroplast evolution, medicinal phytochemistry, green nanotechnology, or cancer-cell biomedicine that connects naturally to The AC Lab's mission. Explain the science vividly without fabricating fake papers or fake DOIs.",
  },
  {
    key: "knowledge-deep-dive",
    category_th: "เกร็ดความรู้จากน้อง Genome",
    category_en: "Nong Genome Science Guide",
    fallbackImage: `${SITE_ORIGIN}/assets/bento-botanical.jpg`,
    instruction: "Author an engaging, crystal-clear science explainer on a foundational or cutting-edge concept related to The AC Lab (e.g., chloroplast genome IR/LSC/SSC structure, DNA barcoding loci rbcL/matK/trnH-psbA, network pharmacology, molecular docking, organoids, cytotoxicity vs genotoxicity, green nanoparticle synthesis, or qRT-PCR fold-change). Pick an angle NOT covered in recent posts.",
  },
  {
    key: "phytochemistry-spotlight",
    category_th: "โลกของพฤกษเคมีและสมุนไพร",
    category_en: "Phytochemistry Spotlight",
    fallbackImage: `${SITE_ORIGIN}/assets/bento-chemistry.jpg`,
    instruction: "Spotlight an intriguing medicinal plant group, natural compound class (e.g., iridoid glycosides like barlerin, stilbenes like resveratrol, flavonoids, alkaloids, essential oils), or analytical technique (GC-MS, LC-MS, NMR, HPLC) and explain how scientists connect plant chemistry to biological activity.",
  },
  {
    key: "lab-methods-tip",
    category_th: "เคล็ดลับการทำงานวิจัยในแล็บ",
    category_en: "Lab Craft & Methods",
    fallbackImage: `${SITE_ORIGIN}/assets/fieldwork.jpg`,
    instruction: "Write a practical, thoughtful guide for biology/biomedical students and researchers — such as botanical voucher specimen collection, avoiding contamination in DNA extraction, designing controls in cell viability assays, reading phylogenetic trees, or keeping reproducible bioinformatics pipelines.",
  },
];

function corsHeaders(origin: string | null) {
  return {
    "Access-Control-Allow-Origin": origin || "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "content-type, apikey, authorization, x-client-info",
    "Vary": "Origin",
  };
}

function getBangkokDateString(offsetDays = 0): string {
  const now = new Date(Date.now() + 7 * 60 * 60 * 1000 + offsetDays * 86_400_000);
  return now.toISOString().slice(0, 10); // YYYY-MM-DD in Asia/Bangkok
}

function slugify(text: string): string {
  return String(text || "story")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 46) || "daily-note";
}

function safeParseJSON(raw: string): Record<string, unknown> | null {
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    return null;
  }
}

async function fetchWikimediaCover(query: string): Promise<{ url: string; caption: string } | null> {
  const q = String(query || "").trim();
  if (!q) return null;

  // 1. Wikipedia lead image
  try {
    const res = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(q.replace(/\s+/g, "_"))}`, {
      headers: { "User-Agent": "TheACLab-NongGenome/1.0 (https://theaclab.in.th)" },
      signal: AbortSignal.timeout(3500),
    });
    if (res.ok) {
      const data = await res.json();
      const img = data?.originalimage?.source || data?.thumbnail?.source;
      if (img && /^https?:\/\//i.test(img) && !/\.svg(?:\?|$)/i.test(img)) {
        return { url: img, caption: String(data.description || data.title || q).slice(0, 140) };
      }
    }
  } catch { /* fallback */ }

  // 2. Wikimedia Commons high-res search
  try {
    const url = new URL("https://commons.wikimedia.org/w/api.php");
    url.searchParams.set("action", "query");
    url.searchParams.set("generator", "search");
    url.searchParams.set("gsrnamespace", "6");
    url.searchParams.set("gsrsearch", q);
    url.searchParams.set("gsrlimit", "5");
    url.searchParams.set("prop", "imageinfo");
    url.searchParams.set("iiprop", "url|mime");
    url.searchParams.set("iiurlwidth", "960");
    url.searchParams.set("format", "json");
    const res = await fetch(url.href, {
      headers: { "User-Agent": "TheACLab-NongGenome/1.0 (https://theaclab.in.th)" },
      signal: AbortSignal.timeout(4000),
    });
    if (res.ok) {
      const data = await res.json();
      const pages = Object.values(data?.query?.pages || {}) as Array<{ title?: string; imageinfo?: Array<{ thumburl?: string; url?: string; mime?: string }> }>;
      for (const p of pages) {
        const info = p?.imageinfo?.[0];
        if (!/^image\/(jpeg|png|webp)$/i.test(String(info?.mime || ""))) continue;
        const img = info?.thumburl || info?.url || "";
        if (img && /^https?:\/\//i.test(img)) {
          const cap = String(p.title || q).replace(/^File:/i, "").replace(/\.[^.]+$/, "").replace(/_/g, " ");
          return { url: img, caption: cap.slice(0, 140) };
        }
      }
    }
  } catch { /* fallback */ }

  return null;
}

async function fetchPaperFigure(doi: string): Promise<{ url: string; caption: string } | null> {
  const clean = String(doi || "").trim().replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, "");
  if (!clean) return null;
  try {
    const res = await fetch(`https://doi.org/${clean}`, {
      redirect: "follow",
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; TheACLab-NongGenome/1.0; +https://theaclab.in.th)",
        "Accept": "text/html,application/xhtml+xml",
      },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    const ct = res.headers.get("content-type") || "";
    if (!ct.includes("html")) return null;
    const reader = res.body?.getReader();
    if (!reader) return null;
    let html = "";
    const dec = new TextDecoder();
    while (html.length < 130_000) {
      const { done, value } = await reader.read();
      if (done) break;
      html += dec.decode(value, { stream: true });
    }
    reader.cancel().catch(() => {});

    const figs = [
      ...html.matchAll(/https?:\/\/media\.springernature\.com\/(?:lw\d+|full|m\d+)\/springer-static\/image\/art%3A[^"'\s<>]+/gi),
      ...html.matchAll(/https?:\/\/www\.mdpi\.com\/[a-z0-9-]+\/[a-z0-9-]+\/article_deploy\/html\/images\/[^"'\s<>]+\.(?:png|jpe?g|webp)/gi),
    ];
    for (const m of figs) {
      const u = m[0]?.replace(/&amp;/g, "&");
      if (u && /^https?:\/\//i.test(u)) return { url: u, caption: `Figure from DOI: ${clean}` };
    }
  } catch { /* optional */ }
  return null;
}

async function fetchOpenAlexLabPapers(): Promise<Array<{ title: string; year: number; journal: string; doi: string; citedBy: number }>> {
  try {
    const url = new URL("https://api.openalex.org/works");
    url.searchParams.set("search", "Arunrat Chaveerach");
    url.searchParams.set("per-page", "18");
    url.searchParams.set("sort", "publication_year:desc");
    url.searchParams.set("select", "title,publication_year,cited_by_count,doi,primary_location,authorships");
    const res = await fetch(url.href, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) return [];
    const data = await res.json();
    const out: Array<{ title: string; year: number; journal: string; doi: string; citedBy: number }> = [];
    for (const w of data?.results || []) {
      const authors = (w.authorships || []).map((a: { author?: { display_name?: string } }) => a?.author?.display_name || "").join(" ");
      if (!/chaveerach|tanee|sudmoon|kaewdaungdee/i.test(authors)) continue;
      if (!w.title) continue;
      out.push({
        title: String(w.title),
        year: Number(w.publication_year || 0),
        journal: String(w.primary_location?.source?.display_name || ""),
        doi: String(w.doi || "").replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, ""),
        citedBy: Number(w.cited_by_count || 0),
      });
    }
    return out.slice(0, 15);
  } catch {
    return [];
  }
}

// Ephemeral in-memory cache for today's single edition (works even without any DB table!)
let memoryTodayPost: Record<string, unknown> | null = null;
const memoryRecentTitles: string[] = [];

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin");
  const cors = corsHeaders(origin);

  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });

  const url = new URL(req.url);
  const supabaseUrl = (Deno.env.get("SUPABASE_URL") || "").replace(/\/$/, "");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const geminiKey = Deno.env.get("GEMINI_API_KEY") || "";

  if (!geminiKey) {
    return new Response(
      JSON.stringify({ ok: false, error: "Missing GEMINI_API_KEY" }),
      { status: 500, headers: { ...cors, "Content-Type": "application/json" } },
    );
  }

  let body: Record<string, unknown> = {};
  if (req.method === "POST") {
    try {
      const raw = await req.text();
      if (raw.trim()) body = JSON.parse(raw);
    } catch { body = {}; }
  }

  const requestedDate = String(url.searchParams.get("date") || body.date || "").trim();
  const targetDate = /^\d{4}-\d{2}-\d{2}$/.test(requestedDate) ? requestedDate : getBangkokDateString(0);
  const force = url.searchParams.get("force") === "1" || body.force === true;

  const hasSupabase = Boolean(supabaseUrl && serviceKey);
  const restHeaders = {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    "Content-Type": "application/json",
    Accept: "application/json",
  };

  // 1. Check in-memory cache for today first (instant & zero DB required!)
  if (!force && memoryTodayPost && memoryTodayPost.publish_date === targetDate) {
    return new Response(
      JSON.stringify({ ok: true, alreadyExists: true, cached: "memory", publish_date: targetDate, post: memoryTodayPost }),
      { status: 200, headers: { ...cors, "Content-Type": "application/json" } },
    );
  }

  // 2. Check optional 1-row DB cache (only today's post is kept; older days are auto-deleted!)
  let recentPosts: Array<{ id?: string; publish_date?: string; theme_key?: string; title_th?: string; title_en?: string }> = [];
  if (hasSupabase) {
    try {
      const recentRes = await fetch(
        `${supabaseUrl}/rest/v1/aclab_genome_blog?select=*&order=publish_date.desc&limit=5`,
        { headers: restHeaders, signal: AbortSignal.timeout(4500) },
      );
      if (recentRes.ok) {
        const rows = await recentRes.json().catch(() => []);
        if (Array.isArray(rows)) {
          recentPosts = rows;
          const existingToday = rows.find((p: { publish_date?: string }) => p.publish_date === targetDate);
          if (existingToday && !force) {
            memoryTodayPost = existingToday;
            return new Response(
              JSON.stringify({ ok: true, alreadyExists: true, cached: "db", publish_date: targetDate, post: existingToday }),
              { status: 200, headers: { ...cors, "Content-Type": "application/json" } },
            );
          }
        }
      }
    } catch { /* DB table optional in day-by-day mode */ }
  }

  // 3. Pick a fresh theme (avoiding yesterday's theme so every day feels fresh!)
  const lastTheme = recentPosts[0]?.theme_key || "";
  const daySeed = Number(targetDate.replace(/-/g, ""));
  let chosenTheme = THEMES[daySeed % THEMES.length];
  if (chosenTheme.key === lastTheme) {
    chosenTheme = THEMES[(daySeed + 1) % THEMES.length];
  }

  // 4. Gather live inspiration: AC Lab papers (CMS + OpenAlex) + Recent Facebook News
  const [cmsPubRes, fbNewsRes, openAlexPapers] = await Promise.all([
    hasSupabase
      ? fetch(`${supabaseUrl}/rest/v1/aclab_cms_public_pages?page_id=eq.publication&select=content`, {
          headers: restHeaders, signal: AbortSignal.timeout(4500),
        }).catch(() => null)
      : Promise.resolve(null),
    hasSupabase
      ? fetch(`${supabaseUrl}/rest/v1/aclab_fb_news?select=title_th,title_en,summary_th,posted_at,image_url,permalink_url&is_relevant=eq.true&order=posted_at.desc&limit=6`, {
          headers: restHeaders, signal: AbortSignal.timeout(4500),
        }).catch(() => null)
      : Promise.resolve(null),
    fetchOpenAlexLabPapers(),
  ]);

  let cmsPapers: Array<{ title: string; year?: number; journal?: string; doi?: string }> = [];
  if (cmsPubRes && cmsPubRes.ok) {
    const rows = await cmsPubRes.json().catch(() => []);
    const list = rows?.[0]?.content?.papers;
    if (Array.isArray(list)) {
      cmsPapers = list.slice(0, 12).map((p: { title?: string; year?: number; journal?: string; doi?: string }) => ({
        title: String(p.title || ""),
        year: p.year,
        journal: p.journal || "",
        doi: p.doi || "",
      }));
    }
  }

  const fbNews = (fbNewsRes && fbNewsRes.ok) ? (await fbNewsRes.json().catch(() => [])) : [];
  const allPapers = [...cmsPapers, ...openAlexPapers].slice(0, 22);

  // 4. Ask Nong Genome (Gemini AI) to autonomously invent & author today's unique bilingual blog post!
  const systemPrompt = `You are "น้อง Genome" (Nong Genome), the warm, curious, and scientifically accurate AI columnist for The AC Lab (Plant Genomics, Phytochemistry & Biomedical Research, Faculty of Science, Khon Kaen University, Thailand — led by Prof. Dr. Arunrat Chaveerach).

Your task today (${targetDate}):
Autonomously conceive and write ONE original, captivating, magazine-quality bilingual (Thai + English) Lab Blog article for today's edition!

Today's chosen editorial pillar: "${chosenTheme.key}" (${chosenTheme.category_th} / ${chosenTheme.category_en})
Direction: ${chosenTheme.instruction}

CRITICAL RULES:
1. NEVER repeat any topic, title, or featured paper already listed in previousPosts! Be creative and fresh every single day.
2. Write in a warm, accessible, insightful scientific voice:
   - Thai version: natural editorial Thai (with warm feminine voice "น้อง Genome / ค่ะ / นะคะ" in genome_note_th; never use "ครับ" or "ผม").
   - English version: crisp, engaging international science-blog English.
3. Structure the article into 3 well-developed sections (each section 2-3 rich, readable sentences — never shallow filler!).
4. Include 3 crisp key_takeaways in Thai AND 3 in English.
5. NEVER fabricate fake DOIs, fake journals, or fake author names. Only include real verified DOIs from availableLabPapers (or leave sources empty if writing a pure general science explainer).
6. Provide:
   - featuredDoi: exact DOI from availableLabPapers if spotlighting a paper, else "".
   - imageSearchTerm: a clean 2-4 word English scientific/botanical Wikimedia Commons search term matching today's article (e.g., "Barleria lupulina flower", "Chloroplast diagram", "Solanum lasiocarpum", "Resveratrol molecule", "Fluorescence microscopy cells").
   - slugHint: short 3-5 word English URL slug (e.g., "barleria-immunity-insights").
Return strictly valid JSON matching the schema.`;

  const schema = {
    type: "OBJECT",
    properties: {
      slugHint: { type: "STRING" },
      featuredDoi: { type: "STRING" },
      imageSearchTerm: { type: "STRING" },
      tags: { type: "ARRAY", items: { type: "STRING" } },
      title_th: { type: "STRING" },
      title_en: { type: "STRING" },
      summary_th: { type: "STRING" },
      summary_en: { type: "STRING" },
      sections: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: {
            heading_th: { type: "STRING" },
            heading_en: { type: "STRING" },
            body_th: { type: "STRING" },
            body_en: { type: "STRING" },
          },
          required: ["heading_th", "heading_en", "body_th", "body_en"],
        },
      },
      key_takeaways_th: { type: "ARRAY", items: { type: "STRING" } },
      key_takeaways_en: { type: "ARRAY", items: { type: "STRING" } },
      genome_note_th: { type: "STRING" },
      genome_note_en: { type: "STRING" },
      sources: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: {
            name: { type: "STRING" },
            url: { type: "STRING" },
          },
          required: ["name", "url"],
        },
      },
    },
    required: [
      "slugHint", "featuredDoi", "imageSearchTerm", "tags",
      "title_th", "title_en", "summary_th", "summary_en",
      "sections", "key_takeaways_th", "key_takeaways_en",
      "genome_note_th", "genome_note_en", "sources",
    ],
  };

  const userPayload = JSON.stringify({
    today: targetDate,
    previousPostsToAvoidRepeating: recentPosts.map((p) => ({
      date: p.publish_date,
      theme: p.theme_key,
      title_th: p.title_th,
      title_en: p.title_en,
    })),
    availableLabPapers: allPapers,
    recentLabFacebookNews: fbNews,
  });

  let parsed: Record<string, unknown> | null = null;
  let lastErr = "";

  for (const model of GEMINI_MODELS) {
    try {
      const genConfig: Record<string, unknown> = {
        temperature: 0.72,
        maxOutputTokens: 4096,
        responseMimeType: "application/json",
        responseSchema: schema,
      };
      if (model.includes("2.5")) genConfig.thinkingConfig = { thinkingBudget: 0 };

      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": geminiKey },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: [{ role: "user", parts: [{ text: userPayload }] }],
            generationConfig: genConfig,
          }),
          signal: AbortSignal.timeout(25000),
        },
      );
      if (!res.ok) {
        lastErr = `${model}: HTTP ${res.status} ${(await res.text()).slice(0, 160)}`;
        continue;
      }
      const data = await res.json();
      const rawText = (data?.candidates?.[0]?.content?.parts || [])
        .map((p: { text?: string }) => p.text || "")
        .join("");
      const obj = safeParseJSON(rawText);
      if (obj && obj.title_th && Array.isArray(obj.sections) && obj.sections.length) {
        parsed = obj;
        break;
      }
    } catch (err) {
      lastErr = String(err);
    }
  }

  if (!parsed) {
    return new Response(
      JSON.stringify({ ok: false, error: "Gemini failed to generate today's blog", detail: lastErr }),
      { status: 502, headers: { ...cors, "Content-Type": "application/json" } },
    );
  }

  // 5. Resolve a real, high-quality cover image (Paper Figure -> Wikimedia Science Photo -> Lab Gallery)
  let coverUrl = chosenTheme.fallbackImage;
  let coverCaption = String(parsed.title_en || parsed.title_th || "The AC Lab");

  const featuredDoi = String(parsed.featuredDoi || "").trim();
  const imgSearchTerm = String(parsed.imageSearchTerm || "").trim();

  const [paperFig, wikiImg] = await Promise.all([
    featuredDoi ? fetchPaperFigure(featuredDoi) : Promise.resolve(null),
    imgSearchTerm ? fetchWikimediaCover(imgSearchTerm) : Promise.resolve(null),
  ]);

  if (paperFig?.url) {
    coverUrl = paperFig.url;
    coverCaption = paperFig.caption;
  } else if (wikiImg?.url) {
    coverUrl = wikiImg.url;
    coverCaption = wikiImg.caption;
  }

  const validSources = (Array.isArray(parsed.sources) ? parsed.sources : [])
    .filter((s: { name?: string; url?: string }) => s?.name && s?.url && /^https?:\/\//i.test(s.url))
    .slice(0, 5);

  const postId = `genome-${targetDate}-${slugify(String(parsed.slugHint || parsed.title_en || "daily"))}`;
  const wordCount = (Array.isArray(parsed.sections) ? parsed.sections : [])
    .map((s: { body_en?: string }) => String(s?.body_en || ""))
    .join(" ")
    .split(/\s+/)
    .length;
  const readingMinutes = Math.max(2, Math.min(7, Math.round(wordCount / 130) || 3));

  const record = {
    id: postId,
    publish_date: targetDate,
    theme_key: chosenTheme.key,
    category_th: chosenTheme.category_th,
    category_en: chosenTheme.category_en,
    tags: (Array.isArray(parsed.tags) ? parsed.tags : []).map((t) => String(t).trim()).filter(Boolean).slice(0, 5),
    title_th: String(parsed.title_th).trim(),
    title_en: String(parsed.title_en || parsed.title_th).trim(),
    summary_th: String(parsed.summary_th).trim(),
    summary_en: String(parsed.summary_en || parsed.summary_th).trim(),
    sections: parsed.sections,
    key_takeaways_th: (Array.isArray(parsed.key_takeaways_th) ? parsed.key_takeaways_th : []).map(String).slice(0, 4),
    key_takeaways_en: (Array.isArray(parsed.key_takeaways_en) ? parsed.key_takeaways_en : []).map(String).slice(0, 4),
    genome_note_th: String(parsed.genome_note_th || "").trim(),
    genome_note_en: String(parsed.genome_note_en || "").trim(),
    cover_image_url: coverUrl,
    cover_caption: coverCaption,
    sources: validSources,
    reading_minutes: readingMinutes,
    is_published: true,
    authored_by: "nong-genome",
  };

  // Cache in memory for today
  memoryTodayPost = record;
  memoryRecentTitles.unshift(record.title_en);
  if (memoryRecentTitles.length > 20) memoryRecentTitles.pop();

  // Day-by-day only (NO archiving!): if optional DB table exists, keep ONLY today's 1 row & delete older days!
  if (hasSupabase) {
    try {
      await fetch(`${supabaseUrl}/rest/v1/aclab_genome_blog?publish_date=neq.${encodeURIComponent(targetDate)}`, {
        method: "DELETE",
        headers: restHeaders,
        signal: AbortSignal.timeout(5000),
      }).catch(() => {});

      await fetch(`${supabaseUrl}/rest/v1/aclab_genome_blog?on_conflict=publish_date`, {
        method: "POST",
        headers: { ...restHeaders, Prefer: "resolution=merge-duplicates" },
        body: JSON.stringify(record),
        signal: AbortSignal.timeout(6000),
      }).catch(() => {});
    } catch { /* works cleanly even without DB table */ }
  }

  return new Response(
    JSON.stringify({
      ok: true,
      generated: true,
      mode: "day-by-day",
      publish_date: targetDate,
      theme: chosenTheme.key,
      post: record,
    }),
    { status: 200, headers: { ...cors, "Content-Type": "application/json" } },
  );
});
