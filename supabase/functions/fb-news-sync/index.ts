// Supabase Edge Function: fb-news-sync
// Real-time Facebook Page -> Nong Genome (Gemini AI) Curated News Pipeline
//
// Capabilities:
//   1. Meta Graph API Pull Sync (GET / POST ?action=sync or ?auto=1 with 5-min cooldown)
//   2. Real-time Facebook Page Webhook (GET hub.verify_token + POST feed updates)
//   3. Automation Bridge Ingest (Make.com / n8n POST { mode: "ingest", secret, post })
//   4. Permanent Image Mirroring to Supabase Storage bucket "aclab-fb-news"
//      (so images never break when Facebook CDN signed URLs expire!)
//   5. Gemini AI Curation (TH + EN headline, summary, category, relevance filter, Nong Genome note)
//
// Required Supabase Secrets (Dashboard -> Edge Functions -> Secrets):
//   GEMINI_API_KEY          = (already set for nong-genome)
//   FB_PAGE_ID              = 61596337405692  (or exact Page ID from /me/accounts)
//   FB_PAGE_ACCESS_TOKEN    = <Long-Lived Never-Expiring Page Access Token>
// Optional Secrets:
//   FB_WEBHOOK_VERIFY_TOKEN = aclab_genome_news_2026 (for Meta Webhook verification)
//   FB_SYNC_SECRET          = <optional secret for force-resync or Make/n8n ingest>
//
// Deploy on Supabase Dashboard:
//   Edge Functions -> Create Function -> Name: fb-news-sync -> Paste -> Deploy
//   Settings -> Turn OFF "Verify JWT" (required for Meta Webhooks & public auto-refresh)

const DEFAULT_PAGE_ID = "61596337405692";
const DEFAULT_PAGE_URL = "https://www.facebook.com/profile.php?id=61596337405692";
const STORAGE_BUCKET = "aclab-fb-news";
const AUTO_SYNC_COOLDOWN_MS = 5 * 60 * 1000; // 5 minutes
const GRAPH_VERSION = "v22.0";

const GEMINI_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite",
];

interface FBAttachmentNode {
  media?: { image?: { src?: string } };
  subattachments?: { data?: FBAttachmentNode[] };
}

interface RawFBPost {
  id: string;
  message?: string;
  story?: string;
  created_time?: string;
  permalink_url?: string;
  full_picture?: string;
  attachments?: { data?: FBAttachmentNode[] };
}

interface CuratedPost {
  is_relevant: boolean;
  category_key: "research" | "award" | "activity" | "announcement" | "lab";
  category_th: string;
  category_en: string;
  title_th: string;
  title_en: string;
  summary_th: string;
  summary_en: string;
  ai_highlight_th: string;
  ai_highlight_en: string;
  image_alt: string;
}

const CATEGORY_MAP: Record<string, { th: string; en: string }> = {
  research: { th: "งานวิจัย", en: "Research" },
  award: { th: "รางวัลและเกียรติคุณ", en: "Award & Honour" },
  activity: { th: "กิจกรรมแล็บ", en: "Lab Activity" },
  announcement: { th: "ประกาศ", en: "Announcement" },
  lab: { th: "ข่าวสารแล็บ", en: "Lab Update" },
};

function corsHeaders(origin: string | null) {
  return {
    "Access-Control-Allow-Origin": origin || "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "content-type, apikey, authorization, x-client-info",
    "Vary": "Origin",
  };
}

function extractBestImageUrl(post: RawFBPost): string {
  const attachments = post.attachments?.data || [];
  for (const att of attachments) {
    if (att?.media?.image?.src) return att.media.image.src;
    const subs = att?.subattachments?.data || [];
    for (const sub of subs) {
      if (sub?.media?.image?.src) return sub.media.image.src;
    }
  }
  return post.full_picture || "";
}

function safeParseJSON<T>(raw: string): T | null {
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    return null;
  }
}

function fallbackCurate(post: RawFBPost): CuratedPost {
  const raw = String(post.message || post.story || "").trim();
  const cleanText = raw
    .replace(/#[^\s#]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const isRelevant = cleanText.length >= 25 || Boolean(extractBestImageUrl(post));
  const firstLine = (raw.split(/\n+/)[0] || cleanText || "ข่าวสารจาก The AC Lab").trim();
  const shortTitle = firstLine.length > 96 ? firstLine.slice(0, 93) + "…" : firstLine;
  const shortSummary = cleanText.length > 220 ? cleanText.slice(0, 217) + "…" : (cleanText || "ติดตามรายละเอียดเพิ่มเติมได้ที่โพสต์ต้นฉบับบนเพจ Facebook ของ The AC Lab");

  return {
    is_relevant: isRelevant,
    category_key: "lab",
    category_th: CATEGORY_MAP.lab.th,
    category_en: CATEGORY_MAP.lab.en,
    title_th: shortTitle,
    title_en: shortTitle,
    summary_th: shortSummary,
    summary_en: shortSummary,
    ai_highlight_th: "คัดสรรข่าวสารล่าสุดจากเพจ Facebook โดยน้อง Genome ค่ะ",
    ai_highlight_en: "Latest update curated from The AC Lab Facebook Page by Nong Genome.",
    image_alt: shortTitle,
  };
}

async function curateWithGemini(apiKey: string, post: RawFBPost): Promise<CuratedPost> {
  const rawText = String(post.message || post.story || "").trim();
  const hasImage = Boolean(extractBestImageUrl(post));

  // Skip completely empty posts with no image
  if (!rawText && !hasImage) {
    return { ...fallbackCurate(post), is_relevant: false };
  }
  if (!apiKey) return fallbackCurate(post);

  const systemPrompt = `You are "น้อง Genome" (Nong Genome), the editorial AI curator for The AC Lab (Plant Genomics, Phytochemistry & Biomedical Research, Faculty of Science, Khon Kaen University).
Your job is to inspect a raw Facebook Page post from The AC Lab and transform it into a clean, publication-grade bilingual news card for the lab's minimalist website.

Rules:
1. Determine is_relevant:
   - true: lab activities, research papers, student defenses, seminars, fieldwork, awards, grants, open positions, collaborations, lab updates, educational posts, or meaningful photo updates.
   - false: spam, completely blank shares, broken links, or meaningless 1-2 word test posts with no context.
2. Clean up raw Facebook formatting: remove hashtag dumps (#...), excessive emojis, and URL clutter.
3. Produce crisp, accurate, publication-ready Thai AND English versions:
   - title_th: Concise Thai headline (max 85 chars, natural editorial Thai).
   - title_en: Concise English headline (max 85 chars, natural academic/editorial English).
   - summary_th: Clear 2-3 sentence summary in Thai (max 210 chars), preserving key facts (names, dates, events, research topics).
   - summary_en: Clear 2-3 sentence summary in English (max 210 chars), preserving key facts.
   - ai_highlight_th: A warm, short 1-sentence editorial highlight written in Nong Genome's polite female voice ending with "ค่ะ" or "นะคะ" (max 110 chars).
   - ai_highlight_en: A warm, short 1-sentence editorial highlight in English (max 110 chars).
   - category_key: one of "research", "award", "activity", "announcement", "lab".
   - image_alt: short descriptive alt text for the post image.
4. NEVER fabricate facts, numbers, dates, or names that are not present in the post.
Return strictly valid JSON matching the schema.`;

  const schema = {
    type: "OBJECT",
    properties: {
      is_relevant: { type: "BOOLEAN" },
      category_key: { type: "STRING", enum: ["research", "award", "activity", "announcement", "lab"] },
      title_th: { type: "STRING" },
      title_en: { type: "STRING" },
      summary_th: { type: "STRING" },
      summary_en: { type: "STRING" },
      ai_highlight_th: { type: "STRING" },
      ai_highlight_en: { type: "STRING" },
      image_alt: { type: "STRING" },
    },
    required: [
      "is_relevant",
      "category_key",
      "title_th",
      "title_en",
      "summary_th",
      "summary_en",
      "ai_highlight_th",
      "ai_highlight_en",
      "image_alt",
    ],
  };

  const userPrompt = JSON.stringify({
    posted_at: post.created_time || "",
    has_image: hasImage,
    raw_post_text: rawText.slice(0, 3500),
    story_context: post.story || "",
  });

  for (const model of GEMINI_MODELS) {
    try {
      const genConfig: Record<string, unknown> = {
        temperature: 0.3,
        maxOutputTokens: 1024,
        responseMimeType: "application/json",
        responseSchema: schema,
      };
      if (model.includes("2.5")) genConfig.thinkingConfig = { thinkingBudget: 0 };

      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey,
          },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: [{ role: "user", parts: [{ text: userPrompt }] }],
            generationConfig: genConfig,
          }),
          signal: AbortSignal.timeout(15000),
        },
      );

      if (!res.ok) continue;
      const data = await res.json();
      const rawJson = (data?.candidates?.[0]?.content?.parts || [])
        .map((p: { text?: string }) => p.text || "")
        .join("")
        .trim();
      const parsed = safeParseJSON<Partial<CuratedPost>>(rawJson);
      if (parsed && parsed.title_th && parsed.summary_th) {
        const key = (parsed.category_key && CATEGORY_MAP[parsed.category_key]) ? parsed.category_key : "lab";
        return {
          is_relevant: parsed.is_relevant !== false,
          category_key: key as CuratedPost["category_key"],
          category_th: CATEGORY_MAP[key].th,
          category_en: CATEGORY_MAP[key].en,
          title_th: String(parsed.title_th).trim(),
          title_en: String(parsed.title_en || parsed.title_th).trim(),
          summary_th: String(parsed.summary_th).trim(),
          summary_en: String(parsed.summary_en || parsed.summary_th).trim(),
          ai_highlight_th: String(parsed.ai_highlight_th || "").trim(),
          ai_highlight_en: String(parsed.ai_highlight_en || "").trim(),
          image_alt: String(parsed.image_alt || parsed.title_en || parsed.title_th).trim(),
        };
      }
    } catch (err) {
      console.warn(`Gemini model ${model} curate error:`, err);
    }
  }

  return fallbackCurate(post);
}

// Download Facebook image & mirror permanently into Supabase Storage (prevents expired FB CDN URLs!)
async function mirrorImageToStorage(
  supabaseUrl: string,
  serviceKey: string,
  postId: string,
  sourceUrl: string,
): Promise<string> {
  if (!sourceUrl) return "";
  try {
    const imgRes = await fetch(sourceUrl, { signal: AbortSignal.timeout(10000) });
    if (!imgRes.ok) return sourceUrl;

    const contentType = (imgRes.headers.get("content-type") || "image/jpeg").split(";")[0].trim().toLowerCase();
    const extMap: Record<string, string> = {
      "image/jpeg": "jpg",
      "image/jpg": "jpg",
      "image/png": "png",
      "image/webp": "webp",
      "image/gif": "gif",
    };
    const ext = extMap[contentType] || "jpg";
    const bytes = new Uint8Array(await imgRes.arrayBuffer());
    if (!bytes.byteLength || bytes.byteLength > 5_242_880) return sourceUrl;

    const safeFileName = `${postId.replace(/[^a-zA-Z0-9_-]/g, "_")}.${ext}`;
    const base = supabaseUrl.replace(/\/$/, "");
    const uploadRes = await fetch(`${base}/storage/v1/object/${STORAGE_BUCKET}/${safeFileName}`, {
      method: "POST",
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        "Content-Type": contentType,
        "x-upsert": "true",
      },
      body: bytes,
      signal: AbortSignal.timeout(12000),
    });

    if (uploadRes.ok) {
      return `${base}/storage/v1/object/public/${STORAGE_BUCKET}/${safeFileName}`;
    }
    return sourceUrl;
  } catch (err) {
    console.warn("Image mirror fallback:", err);
    return sourceUrl;
  }
}

// Automatically resolves a Long-Lived User Token into the matching Page ID + Page Access Token
// via /me/accounts, OR uses the token directly if it is already a Page Access Token!
async function resolvePageCredentials(
  configuredPageId: string,
  rawToken: string,
): Promise<{ pageId: string; accessToken: string; pageName?: string }> {
  try {
    const url = new URL(`https://graph.facebook.com/${GRAPH_VERSION}/me/accounts`);
    url.searchParams.set("fields", "id,name,access_token");
    url.searchParams.set("access_token", rawToken);
    const res = await fetch(url.href, { signal: AbortSignal.timeout(8000) });
    if (res.ok) {
      const data = await res.json().catch(() => null);
      const pages = Array.isArray(data?.data) ? data.data : [];
      if (pages.length) {
        const matched =
          pages.find((p: { id?: string }) => String(p?.id) === String(configuredPageId)) ||
          pages.find((p: { name?: string }) => /ac\s*lab|arunrat/i.test(String(p?.name || ""))) ||
          pages[0];
        if (matched?.id && matched?.access_token) {
          return {
            pageId: String(matched.id),
            accessToken: String(matched.access_token),
            pageName: String(matched.name || ""),
          };
        }
      }
    }
  } catch { /* fallback to using rawToken directly */ }

  return { pageId: configuredPageId, accessToken: rawToken };
}

async function fetchFacebookPagePosts(pageId: string, accessToken: string, limit = 12): Promise<RawFBPost[]> {
  const fields = "id,message,story,created_time,permalink_url,full_picture,attachments{media,subattachments{media}}";
  const endpoints = [
    `https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(pageId)}/published_posts`,
    `https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(pageId)}/posts`,
  ];

  let lastError = "";
  for (const endpoint of endpoints) {
    const url = new URL(endpoint);
    url.searchParams.set("fields", fields);
    url.searchParams.set("limit", String(limit));
    url.searchParams.set("access_token", accessToken);

    const res = await fetch(url.href, { signal: AbortSignal.timeout(12000) });
    const data = await res.json().catch(() => ({}));
    if (res.ok && Array.isArray(data?.data)) {
      return data.data as RawFBPost[];
    }
    lastError = data?.error?.message || `HTTP ${res.status}`;
  }

  throw new Error(`Meta Graph API error: ${lastError}`);
}

async function fetchSingleFacebookPost(postId: string, accessToken: string): Promise<RawFBPost | null> {
  const url = new URL(`https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(postId)}`);
  url.searchParams.set("fields", "id,message,story,created_time,permalink_url,full_picture,attachments{media,subattachments{media}}");
  url.searchParams.set("access_token", accessToken);
  const res = await fetch(url.href, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) return null;
  const data = await res.json().catch(() => null);
  return data?.id ? (data as RawFBPost) : null;
}

async function upsertCuratedPosts(
  supabaseUrl: string,
  serviceKey: string,
  geminiKey: string,
  pageId: string,
  rawPosts: RawFBPost[],
  forceRecurate = false,
) {
  const base = supabaseUrl.replace(/\/$/, "");
  const headers = {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    "Content-Type": "application/json",
    Accept: "application/json",
  };

  // Load existing post IDs so we don't burn Gemini tokens re-processing old posts
  const existingIds = new Set<string>();
  if (!forceRecurate) {
    const existingRes = await fetch(`${base}/rest/v1/aclab_fb_news?select=fb_post_id&limit=100`, {
      headers,
      signal: AbortSignal.timeout(6000),
    });
    if (existingRes.ok) {
      const rows = await existingRes.json();
      if (Array.isArray(rows)) {
        for (const r of rows) {
          if (r?.fb_post_id) existingIds.add(String(r.fb_post_id));
        }
      }
    }
  }

  const toProcess = rawPosts.filter((p) => p?.id && (forceRecurate || !existingIds.has(String(p.id))));
  let inserted = 0;
  let skipped = rawPosts.length - toProcess.length;

  for (const post of toProcess.slice(0, 12)) {
    const curated = await curateWithGemini(geminiKey, post);
    const rawImg = extractBestImageUrl(post);
    const permanentImg = rawImg ? await mirrorImageToStorage(supabaseUrl, serviceKey, post.id, rawImg) : "";

    const permalink = post.permalink_url || `${DEFAULT_PAGE_URL}`;
    const postedAt = post.created_time ? new Date(post.created_time).toISOString() : new Date().toISOString();

    const record = {
      fb_post_id: String(post.id),
      page_id: pageId,
      permalink_url: permalink,
      posted_at: postedAt,
      raw_message: String(post.message || post.story || "").slice(0, 6000),
      title_th: curated.title_th,
      title_en: curated.title_en,
      summary_th: curated.summary_th,
      summary_en: curated.summary_en,
      ai_highlight_th: curated.ai_highlight_th,
      ai_highlight_en: curated.ai_highlight_en,
      category_key: curated.category_key,
      category_th: curated.category_th,
      category_en: curated.category_en,
      image_url: permanentImg || null,
      image_source_url: rawImg || null,
      image_alt: curated.image_alt,
      is_relevant: curated.is_relevant,
      is_published: true,
      curated_by: "nong-genome",
      synced_at: new Date().toISOString(),
    };

    const upRes = await fetch(`${base}/rest/v1/aclab_fb_news?on_conflict=fb_post_id`, {
      method: "POST",
      headers: { ...headers, Prefer: "resolution=merge-duplicates" },
      body: JSON.stringify(record),
      signal: AbortSignal.timeout(8000),
    });

    if (upRes.ok) inserted += 1;
    else console.warn("Upsert failed:", post.id, await upRes.text().catch(() => ""));
  }

  // Update sync metadata
  await fetch(`${base}/rest/v1/aclab_fb_sync_meta?on_conflict=id`, {
    method: "POST",
    headers: { ...headers, Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify({
      id: "default",
      last_synced_at: new Date().toISOString(),
      last_status: "ok",
      last_count: inserted,
      updated_at: new Date().toISOString(),
    }),
  }).catch(() => {});

  return { fetched: rawPosts.length, processed: inserted, skipped };
}

async function shouldThrottleAutoSync(supabaseUrl: string, serviceKey: string): Promise<boolean> {
  try {
    const base = supabaseUrl.replace(/\/$/, "");
    const res = await fetch(`${base}/rest/v1/aclab_fb_sync_meta?id=eq.default&select=last_synced_at`, {
      headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, Accept: "application/json" },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return false;
    const rows = await res.json();
    const last = rows?.[0]?.last_synced_at;
    if (!last) return false;
    return Date.now() - new Date(last).getTime() < AUTO_SYNC_COOLDOWN_MS;
  } catch {
    return false;
  }
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin");
  const cors = corsHeaders(origin);

  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: cors });
  }

  const url = new URL(req.url);
  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const geminiKey = Deno.env.get("GEMINI_API_KEY") || "";
  const pageId = Deno.env.get("FB_PAGE_ID") || DEFAULT_PAGE_ID;
  const fbToken = Deno.env.get("FB_PAGE_ACCESS_TOKEN") || "";
  const verifyToken = Deno.env.get("FB_WEBHOOK_VERIFY_TOKEN") || "aclab_genome_news_2026";
  const syncSecret = Deno.env.get("FB_SYNC_SECRET") || "";

  // 1. Facebook Webhook Verification Challenge (GET ?hub.mode=subscribe&hub.verify_token=...&hub.challenge=...)
  if (req.method === "GET" && url.searchParams.get("hub.mode") === "subscribe") {
    const token = url.searchParams.get("hub.verify_token");
    const challenge = url.searchParams.get("hub.challenge") || "";
    if (token === verifyToken) {
      return new Response(challenge, { status: 200, headers: { "Content-Type": "text/plain" } });
    }
    return new Response("Forbidden", { status: 403 });
  }

  // Parse body safely (supports both application/json and CORS-safelisted text/plain)
  let body: Record<string, unknown> = {};
  if (req.method === "POST") {
    try {
      const raw = await req.text();
      if (raw.trim()) body = JSON.parse(raw);
    } catch {
      body = {};
    }
  }

  // 2. Real-time Facebook Page Webhook Event (Meta sends { object: "page", entry: [...] })
  if (req.method === "POST" && body.object === "page" && Array.isArray(body.entry)) {
    if (!supabaseUrl || !serviceKey || !fbToken) {
      return new Response(JSON.stringify({ ok: false, error: "Server credentials incomplete" }), {
        status: 200,
        headers: { ...cors, "Content-Type": "application/json" },
      });
    }

    const resolved = await resolvePageCredentials(pageId, fbToken);
    const postsToSync: RawFBPost[] = [];
    for (const entry of body.entry as Array<{ changes?: Array<{ field?: string; value?: Record<string, unknown> }> }>) {
      for (const change of entry?.changes || []) {
        if (change.field !== "feed") continue;
        const val = change.value || {};
        const verb = String(val.verb || "");
        const postId = String(val.post_id || "");
        if (!postId) continue;

        if (verb === "remove") {
          // Hide deleted post automatically
          await fetch(`${supabaseUrl.replace(/\/$/, "")}/rest/v1/aclab_fb_news?fb_post_id=eq.${encodeURIComponent(postId)}`, {
            method: "PATCH",
            headers: {
              apikey: serviceKey,
              Authorization: `Bearer ${serviceKey}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ is_published: false }),
          }).catch(() => {});
          continue;
        }

        if (verb === "add" || verb === "edited") {
          const fullPost = await fetchSingleFacebookPost(postId, resolved.accessToken);
          if (fullPost) postsToSync.push(fullPost);
        }
      }
    }

    const result = postsToSync.length
      ? await upsertCuratedPosts(supabaseUrl, serviceKey, geminiKey, resolved.pageId, postsToSync, true)
      : { fetched: 0, processed: 0, skipped: 0 };

    return new Response(JSON.stringify({ ok: true, mode: "webhook", ...result }), {
      status: 200,
      headers: { ...cors, "Content-Type": "application/json" },
    });
  }

  // 3. Automation Bridge Ingest (Make.com / n8n / Zapier)
  if (req.method === "POST" && body.mode === "ingest") {
    if (syncSecret && body.secret !== syncSecret) {
      return new Response(JSON.stringify({ ok: false, error: "Invalid sync secret" }), {
        status: 401,
        headers: { ...cors, "Content-Type": "application/json" },
      });
    }
    const post = body.post as RawFBPost | undefined;
    if (!post?.id) {
      return new Response(JSON.stringify({ ok: false, error: "Missing post.id" }), {
        status: 400,
        headers: { ...cors, "Content-Type": "application/json" },
      });
    }
    const result = await upsertCuratedPosts(supabaseUrl, serviceKey, geminiKey, pageId, [post], Boolean(body.force));
    return new Response(JSON.stringify({ ok: true, mode: "ingest", ...result }), {
      status: 200,
      headers: { ...cors, "Content-Type": "application/json" },
    });
  }

  // 4. Pull Sync from Meta Graph API (Cron, Manual trigger, or Website auto-refresh)
  const isAuto = url.searchParams.get("auto") === "1" || body.auto === true;
  const force = (url.searchParams.get("force") === "1" || body.force === true) &&
    (!syncSecret || url.searchParams.get("secret") === syncSecret || body.secret === syncSecret);

  if (!supabaseUrl || !serviceKey) {
    return new Response(JSON.stringify({ ok: false, error: "Supabase service credentials missing" }), {
      status: 500,
      headers: { ...cors, "Content-Type": "application/json" },
    });
  }

  if (!fbToken) {
    return new Response(
      JSON.stringify({
        ok: false,
        configured: false,
        message: "FB_PAGE_ACCESS_TOKEN is not configured in Supabase Edge Function Secrets yet.",
      }),
      { status: 200, headers: { ...cors, "Content-Type": "application/json" } },
    );
  }

  if (isAuto && !force) {
    const throttled = await shouldThrottleAutoSync(supabaseUrl, serviceKey);
    if (throttled) {
      return new Response(JSON.stringify({ ok: true, throttled: true, message: "Recently synced" }), {
        status: 200,
        headers: { ...cors, "Content-Type": "application/json" },
      });
    }
  }

  try {
    const limit = Math.min(20, Math.max(3, Number(url.searchParams.get("limit") || body.limit || 12)));
    const resolved = await resolvePageCredentials(pageId, fbToken);
    const posts = await fetchFacebookPagePosts(resolved.pageId, resolved.accessToken, limit);
    const result = await upsertCuratedPosts(supabaseUrl, serviceKey, geminiKey, resolved.pageId, posts, force);

    return new Response(
      JSON.stringify({
        ok: true,
        configured: true,
        pageId: resolved.pageId,
        pageName: resolved.pageName || undefined,
        ...result,
      }),
      { status: 200, headers: { ...cors, "Content-Type": "application/json" } },
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return new Response(
      JSON.stringify({ ok: false, configured: true, error: msg }),
      { status: 502, headers: { ...cors, "Content-Type": "application/json" } },
    );
  }
});
