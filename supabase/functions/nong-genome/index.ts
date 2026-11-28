// Supabase Edge Function: nong-genome
// Agentic Gemini AI + Global OpenAlex/Crossref + External Paper Figures & Wikimedia Images
// + Dynamic Lab Member & Entity Cards + Free-Form Future-Proof Website Navigation
//
// Features:
//   - Searches ALL worldwide publications & DOIs of Prof. Arunrat Chaveerach & all AC Lab researchers
//   - Extracts REAL figures/images from research papers (Europe PMC OA + Publisher OG/Figure metadata)
//     EVEN WHEN the paper is not in the website's database, plus Wikimedia/Wikipedia scientific visuals
//   - Dynamically renders rich Lab Member Profile Cards (including brand-new members added in CMS/Supabase)
//     and Entity Info Cards (Facebook news, awards, funding, blog, or any future CMS section)
//   - Dynamically discovers & links to ANY part of the website via live CMS routes + sitemap.xml + pageSnapshot
//   - Multilingual auto-reply (warm female Thai "ค่ะ / นะคะ", or exact language of any user query)
//
// Setup on Supabase Dashboard:
//   1. Edge Functions -> Secrets -> GEMINI_API_KEY = <your Gemini API key>
//   2. Edge Functions -> nong-genome- -> Paste this file -> Deploy updates
//   3. Edge Functions -> nong-genome- -> Settings -> Turn OFF "Verify JWT" -> Save

const SITE_ORIGIN = "https://theaclab.in.th";
const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = 30;
const buckets = new Map<string, { count: number; resetAt: number }>();

// Verified real visual gallery of The AC Lab (used whenever visitors ask to see the lab, equipment, fieldwork, or team scenes!)
const LAB_MEDIA_CATALOG: Array<MediaItem & { tags: string[] }> = [
  {
    url: `${SITE_ORIGIN}/assets/laboratory.jpg`,
    title: "บรรยากาศห้องปฏิบัติการ The AC Lab",
    caption: "พื้นที่ทำวิจัยด้านจีโนมิกส์พืช พฤกษเคมี และชีวการแพทย์ อาคาร SC.03 คณะวิทยาศาสตร์ มหาวิทยาลัยขอนแก่น",
    sourceLabel: "The AC Lab · KKU",
    sourceUrl: `${SITE_ORIGIN}/th/about/`,
    kind: "lab",
    tags: ["lab", "laboratory", "บรรยากาศ", "ห้องแล็บ", "ห้องแลป", "ห้องปฏิบัติการ", "sc03", "วิจัย", "kku"],
  },
  {
    url: `${SITE_ORIGIN}/assets/discovery.jpg`,
    title: "การทดลองระดับโมเลกุลและปิเปตในแล็บ",
    caption: "การเตรียมตัวอย่างและวิเคราะห์สารสกัดพืชและดีเอ็นเอในห้องปฏิบัติการ The AC Lab",
    sourceLabel: "The AC Lab · Lab Work",
    sourceUrl: `${SITE_ORIGIN}/th/about/`,
    kind: "lab",
    tags: ["lab", "pipette", "dna", "บรรยากาศ", "ห้องแล็บ", "ห้องแลป", "ทดลอง", "โมเลกุล"],
  },
  {
    url: `${SITE_ORIGIN}/team/images/research.jpg`,
    title: "บรรยากาศการทำงานวิจัยของทีม The AC Lab",
    caption: "ทีมอาจารย์และนักวิจัย The AC Lab คณะวิทยาศาสตร์ มหาวิทยาลัยขอนแก่น",
    sourceLabel: "The AC Lab · Team",
    sourceUrl: `${SITE_ORIGIN}/th/team/`,
    kind: "lab",
    tags: ["team", "research", "บรรยากาศ", "ห้องแล็บ", "ห้องแลป", "ทีม", "นักวิจัย"],
  },
  {
    url: `${SITE_ORIGIN}/assets/bento-chemistry.jpg`,
    title: "งานวิจัยด้านพฤกษเคมี (Phytochemistry)",
    caption: "เครื่องแก้วและสารสกัดจากพืชธรรมชาติเพื่อศึกษาองค์ประกอบทางเคมีและฤทธิ์ทางชีวภาพ",
    sourceLabel: "The AC Lab · Phytochemistry",
    sourceUrl: `${SITE_ORIGIN}/th/about/`,
    kind: "lab",
    tags: ["chemistry", "phytochemistry", "สารสกัด", "พฤกษเคมี", "เคมี", "สมุนไพร"],
  },
  {
    url: `${SITE_ORIGIN}/assets/bento-microscopy.jpg`,
    title: "การศึกษาเซลล์และชีวการแพทย์ (Biomedical Microscopy)",
    caption: "การติดตามการตอบสนองของเซลล์และกลไกระดับโมเลกุลภายใต้กล้องจุลทรรศน์",
    sourceLabel: "The AC Lab · Biomedicine",
    sourceUrl: `${SITE_ORIGIN}/th/about/`,
    kind: "lab",
    tags: ["cell", "cancer", "microscopy", "เซลล์", "มะเร็ง", "ชีวการแพทย์", "กล้องจุลทรรศน์"],
  },
  {
    url: `${SITE_ORIGIN}/assets/fieldwork.jpg`,
    title: "การสำรวจความหลากหลายทางชีวภาพและเก็บตัวอย่างพืช",
    caption: "งานภาคสนามด้านอนุกรมวิธานพืชและความหลากหลายทางชีวภาพของ The AC Lab",
    sourceLabel: "The AC Lab · Fieldwork",
    sourceUrl: `${SITE_ORIGIN}/th/about/`,
    kind: "lab",
    tags: ["fieldwork", "plant", "forest", "biodiversity", "ภาคสนาม", "พืช", "ธรรมชาติ", "อนุกรมวิธาน"],
  },
];

function matchLabAndNewsMedia(question: string, extras: Record<string, unknown>, limit = 3): MediaItem[] {
  const q = question.toLowerCase();
  const out: MediaItem[] = [];
  const seen = new Set<string>();

  // 1. Check live Facebook News photos first if user asks about Facebook / news / recent activities
  const fbNews = Array.isArray(extras.facebookNews) ? extras.facebookNews as Array<{ title_th?: string; title_en?: string; summary_th?: string; image_url?: string; permalink_url?: string }> : [];
  if (/เฟส|เฟซ|facebook|เพจ|ข่าว|กิจกรรม|ล่าสุด|อัปเดต|news|post|update/i.test(q)) {
    for (const post of fbNews) {
      if (!post?.image_url || seen.has(post.image_url)) continue;
      seen.add(post.image_url);
      out.push({
        url: post.image_url,
        title: post.title_th || post.title_en || "ข่าวสารจาก The AC Lab",
        caption: String(post.summary_th || "").slice(0, 140),
        sourceLabel: "Facebook · The AC Lab",
        sourceUrl: post.permalink_url || "https://www.facebook.com/profile.php?id=61596337405692",
        kind: "news",
      });
      if (out.length >= limit) return out;
    }
  }

  // 2. Match verified Lab atmosphere / research / fieldwork photos
  const scored = LAB_MEDIA_CATALOG.map((item) => {
    const score = item.tags.reduce((acc, tag) => acc + (q.includes(tag) ? 2 : 0), 0);
    return { item, score };
  }).sort((a, b) => b.score - a.score);

  const isLabSceneQuery = /บรรยากาศ|ห้องแล็บ|ห้องแลป|เเล็บ|เเลป|ห้องปฏิบัติการ|ในแล็บ|แล็บเรา|the ac lab|ac lab|lab\s*(?:photo|image|atmosphere|tour|scene|inside)/i.test(q);
  for (const { item, score } of scored) {
    if (score > 0 || isLabSceneQuery) {
      if (seen.has(item.url)) continue;
      seen.add(item.url);
      out.push({
        url: item.url,
        title: item.title,
        caption: item.caption,
        sourceLabel: item.sourceLabel,
        sourceUrl: item.sourceUrl,
        kind: item.kind,
      });
      if (out.length >= limit) break;
    }
  }

  // Also append 1 recent Facebook lab photo if asking about lab atmosphere!
  if (isLabSceneQuery && out.length < limit) {
    for (const post of fbNews) {
      if (!post?.image_url || seen.has(post.image_url)) continue;
      seen.add(post.image_url);
      out.push({
        url: post.image_url,
        title: post.title_th || post.title_en || "กิจกรรมจากเพจ The AC Lab",
        caption: String(post.summary_th || "").slice(0, 140),
        sourceLabel: "Facebook · The AC Lab",
        sourceUrl: post.permalink_url || "https://www.facebook.com/profile.php?id=61596337405692",
        kind: "news",
      });
      if (out.length >= limit) break;
    }
  }

  return out.slice(0, limit);
}

interface Member {
  id: string;
  group: string;
  en: string;
  th: string;
  academicTitle?: { en?: string; th?: string };
  position?: { en?: string; th?: string };
  affiliation?: { en?: string; th?: string };
  expertise?: { en?: string[]; th?: string[] };
  email?: string;
  photo?: string;
  sourceUrl?: string;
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
  imageUrl?: string;
}

interface MediaItem {
  url: string;
  title: string;
  caption: string;
  sourceLabel: string;
  sourceUrl: string;
  kind: "paper-figure" | "science" | "news" | "lab";
}

interface SiteLink {
  label: string;
  url: string;
  description?: string;
}

interface InfoCard {
  kind: string;
  badge: string;
  title: string;
  subtitle?: string;
  description?: string;
  imageUrl?: string;
  url?: string;
  linkLabel?: string;
}

const SEED_MEMBERS: Member[] = [
  {
    id: "arunrat",
    group: "pi",
    en: "Arunrat Chaveerach",
    th: "อรุณรัตน์ ฉวีราช",
    academicTitle: { en: "Professor, Ph.D.", th: "ศาสตราจารย์ ดร." },
    position: { en: "Principal Investigator", th: "หัวหน้าทีมวิจัย" },
    affiliation: { en: "Department of Biology, Faculty of Science, Khon Kaen University", th: "สาขาวิชาชีววิทยา คณะวิทยาศาสตร์ มหาวิทยาลัยขอนแก่น" },
    expertise: { en: ["Molecular systematics", "Phytochemistry", "Toxicity testing", "Green nanotech", "Drug delivery"], th: ["อนุกรมวิธานเชิงโมเลกุล", "พฤกษเคมี", "การทดสอบความเป็นพิษ", "นาโนเทคโนโลยีสีเขียว", "ระบบนำส่งยา"] },
    email: "raccha@kku.ac.th",
    photo: `${SITE_ORIGIN}/team/profiles/arunrat.jpg`,
    sourceUrl: "https://bio.kku.net/showteacher.php?id=arunrat",
  },
  {
    id: "tawatchai",
    group: "pi",
    en: "Tawatchai Tanee",
    th: "ธวัดชัย ธานี",
    academicTitle: { en: "Associate Professor, Ph.D.", th: "รองศาสตราจารย์ ดร." },
    position: { en: "Principal Investigator", th: "นักวิจัยหลัก" },
    affiliation: { en: "Faculty of Environment and Resource Studies, Mahasarakham University", th: "คณะสิ่งแวดล้อมและทรัพยากรศาสตร์ มหาวิทยาลัยมหาสารคาม" },
  },
  {
    id: "runglawan",
    group: "pi",
    en: "Runglawan Sudmoon",
    th: "รุ่งลาวัลย์ สุดมูล",
    academicTitle: { en: "Assistant Professor, Ph.D.", th: "ผู้ช่วยศาสตราจารย์ ดร." },
    position: { en: "Principal Investigator", th: "นักวิจัยหลัก" },
    affiliation: { en: "Faculty of Law, Khon Kaen University", th: "คณะนิติศาสตร์ มหาวิทยาลัยขอนแก่น" },
    photo: `${SITE_ORIGIN}/team/profiles/runglawan.jpg`,
  },
  {
    id: "sanit",
    group: "collaboration",
    en: "Sanit Kaewdaungdee",
    th: "สานิตย์ แก้วดวงดี",
    academicTitle: { en: "Ph.D.", th: "ดร." },
    position: { en: "Researcher", th: "นักวิจัย" },
    affiliation: { en: "Department of Biology, Faculty of Science, Khon Kaen University", th: "สาขาวิชาชีววิทยา คณะวิทยาศาสตร์ มหาวิทยาลัยขอนแก่น" },
  },
  {
    id: "nisachon",
    group: "collaboration",
    en: "Nisachon Jangpromma",
    th: "นิศาชล แจ้งพรมมา",
    academicTitle: { en: "Assistant Professor, Ph.D.", th: "ผู้ช่วยศาสตราจารย์ ดร." },
    position: { en: "Collaborator", th: "นักวิจัยร่วม" },
    affiliation: { en: "Faculty of Science, Khon Kaen University", th: "คณะวิทยาศาสตร์ มหาวิทยาลัยขอนแก่น" },
    photo: `${SITE_ORIGIN}/team/profiles/nisachon.jpg`,
  },
  {
    id: "sakda",
    group: "collaboration",
    en: "Sakda Daduang",
    th: "ศักดา ดาดวง",
    academicTitle: { en: "Professor, Ph.D.", th: "ศาสตราจารย์ ดร." },
    position: { en: "Collaborator", th: "นักวิจัยร่วม" },
    affiliation: { en: "Faculty of Science, Khon Kaen University", th: "คณะวิทยาศาสตร์ มหาวิทยาลัยขอนแก่น" },
  },
  {
    id: "yannick",
    group: "collaboration",
    en: "Yannick D. Benoit",
    th: "",
    academicTitle: { en: "Associate Professor, Ph.D.", th: "Associate Professor, Ph.D." },
    position: { en: "Collaborator", th: "นักวิจัยร่วมนานาชาติ" },
    affiliation: { en: "University of Ottawa, Canada", th: "University of Ottawa, Canada" },
    photo: `${SITE_ORIGIN}/team/profiles/yannick.jpg`,
  },
  {
    id: "shiou-yih",
    group: "collaboration",
    en: "Shiou Yih Lee",
    th: "",
    academicTitle: { en: "Professor, Ph.D.", th: "Professor, Ph.D." },
    position: { en: "Collaborator", th: "นักวิจัยร่วมนานาชาติ" },
    affiliation: { en: "INTI International University, Malaysia", th: "INTI International University, Malaysia" },
    photo: `${SITE_ORIGIN}/team/profiles/shiou-yih.webp`,
  },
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

function resolveMemberPhoto(rawPhoto: unknown, mediaMap?: Record<string, string>): string {
  let src = String(rawPhoto || "").trim();
  if (!src) return "";
  if (mediaMap && mediaMap[src]) src = String(mediaMap[src]).trim();
  if (!src || src.startsWith("data:")) return src.startsWith("data:image/") && src.length < 180_000 ? src : "";
  if (/^https?:\/\//i.test(src)) return src;
  const cleaned = src.replace(/^\.?\//, "");
  if (cleaned.startsWith("team/") || cleaned.startsWith("assets/")) return `${SITE_ORIGIN}/${cleaned}`;
  if (cleaned.startsWith("profiles/") || cleaned.startsWith("images/")) return `${SITE_ORIGIN}/team/${cleaned}`;
  return `${SITE_ORIGIN}/team/${cleaned}`;
}

function normalizeMemberRecord(raw: Record<string, unknown>, existing?: Member, mediaMap?: Record<string, string>): Member | null {
  if (!raw || raw.visible === false) return null;
  const nameObj = (raw.name && typeof raw.name === "object" ? raw.name : {}) as { en?: string; th?: string };
  const en = String(raw.en || nameObj.en || existing?.en || "").trim();
  const th = String(raw.th || nameObj.th || existing?.th || "").trim();
  if (en.split(/\s+/).length < 2 && !th) return null;

  const id = String(raw.id || existing?.id || en.toLowerCase().replace(/[^a-z0-9]+/g, "-"));
  const photo = resolveMemberPhoto(raw.photo || raw.image || raw.avatar, mediaMap) || existing?.photo || "";
  const acTitle = (raw.academicTitle && typeof raw.academicTitle === "object" ? raw.academicTitle : existing?.academicTitle) as { en?: string; th?: string } | undefined;
  const pos = (raw.position && typeof raw.position === "object" ? raw.position : existing?.position) as { en?: string; th?: string } | undefined;
  const aff = (raw.affiliation && typeof raw.affiliation === "object" ? raw.affiliation : existing?.affiliation) as { en?: string; th?: string } | undefined;
  const exp = (raw.expertise && typeof raw.expertise === "object" ? raw.expertise : existing?.expertise) as { en?: string[]; th?: string[] } | undefined;

  return {
    id,
    group: String(raw.group || existing?.group || "researcher"),
    en: en || th,
    th,
    academicTitle: acTitle,
    position: pos,
    affiliation: aff,
    expertise: exp,
    email: String(raw.email || existing?.email || "").trim() || undefined,
    photo: photo || undefined,
    sourceUrl: String(raw.sourceUrl || existing?.sourceUrl || "").trim() || undefined,
  };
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

// ---------------------------------------------------------------------------
// REAL IMAGE RESOLVER: External Paper Figures (Europe PMC + Publisher OG)
// + Scientific / Botanical Images (Wikipedia + Wikimedia Commons)
// ---------------------------------------------------------------------------

function isLikelyUsefulImageUrl(url: string): boolean {
  if (!url || !/^https?:\/\//i.test(url)) return false;
  const lower = url.toLowerCase();
  if (/(?:favicon|apple-touch|icon[-_.]|logo[-_.]|sprite|pixel|spacer|badge|orcid|crossmark|cc-by|blank\.gif|1x1|gravatar)/i.test(lower)) {
    return false;
  }
  if (/\.svg(?:\?|$)/i.test(lower) && !lower.includes("wikimedia")) return false;
  return true;
}

async function fetchPaperFigureFromEuropePMC(paper: PaperRecord): Promise<MediaItem | null> {
  const doi = cleanDOI(paper.doi);
  if (!doi) return null;
  try {
    const searchUrl = `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encodeURIComponent(`DOI:"${doi}"`)}&format=json&resultType=lite&pageSize=1`;
    const res = await fetch(searchUrl, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) return null;
    const data = await res.json();
    const hit = data?.resultList?.result?.[0];
    const pmcid = hit?.pmcid;
    if (!pmcid) return null;

    // Fetch OA fullTextXML to discover real figure graphic filenames & captions
    const xmlRes = await fetch(`https://www.ebi.ac.uk/europepmc/webservices/rest/${encodeURIComponent(pmcid)}/fullTextXML`, {
      signal: AbortSignal.timeout(4500),
    });
    if (!xmlRes.ok) return null;
    const xml = await xmlRes.text();

    // Match <fig ...> ... <caption ...>...</caption> ... <graphic xlink:href="..."/>
    const figMatch = xml.match(/<fig\b[^>]*>[\s\S]{0,4000}?<\/fig>/i);
    const graphicMatch = (figMatch ? figMatch[0] : xml).match(/<graphic\b[^>]*xlink:href="([^"]+)"/i);
    if (!graphicMatch?.[1]) return null;

    const rawHref = graphicMatch[1].trim();
    const hasExt = /\.(?:jpe?g|png|webp|gif)$/i.test(rawHref);
    const captionRaw = figMatch?.[0]?.match(/<caption[^>]*>([\s\S]*?)<\/caption>/i)?.[1] || "";
    const caption = captionRaw.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 180);

    const candidates = hasExt
      ? [`https://europepmc.org/articles/${pmcid}/bin/${rawHref}`]
      : [
          `https://europepmc.org/articles/${pmcid}/bin/${rawHref}.jpg`,
          `https://europepmc.org/articles/${pmcid}/bin/${rawHref}.png`,
        ];

    for (const candidateUrl of candidates) {
      try {
        const head = await fetch(candidateUrl, { method: "HEAD", signal: AbortSignal.timeout(2200) });
        const ct = head.headers.get("content-type") || "";
        if (head.ok && ct.startsWith("image/")) {
          return {
            url: candidateUrl,
            title: paper.title,
            caption: caption || `${paper.journal || "Open Access"} (${paper.year || ""})`,
            sourceLabel: `Europe PMC · ${pmcid}`,
            sourceUrl: `https://doi.org/${doi}`,
            kind: "paper-figure",
          };
        }
      } catch { /* try next candidate */ }
    }
    return null;
  } catch {
    return null;
  }
}

async function fetchPaperOgImage(paper: PaperRecord): Promise<MediaItem | null> {
  const doi = cleanDOI(paper.doi);
  const targets: string[] = [];
  if (paper.pdf && /^https?:\/\//i.test(paper.pdf) && !/\.pdf(?:\?|$)/i.test(paper.pdf)) {
    targets.push(paper.pdf);
  }
  if (doi) targets.push(`https://doi.org/${doi}`);

  for (const target of targets.slice(0, 1)) {
    try {
      const res = await fetch(target, {
        redirect: "follow",
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; TheACLab-NongGenome/1.0; +https://theaclab.in.th)",
          "Accept": "text/html,application/xhtml+xml",
        },
        signal: AbortSignal.timeout(3800),
      });
      if (!res.ok) continue;
      const ct = res.headers.get("content-type") || "";
      if (!ct.includes("html")) continue;

      // Read up to 140 KB of HTML so we catch Nature/Springer/MDPI inline article figures too!
      const reader = res.body?.getReader();
      if (!reader) continue;
      let html = "";
      const decoder = new TextDecoder();
      while (html.length < 140_000) {
        const { done, value } = await reader.read();
        if (done) break;
        html += decoder.decode(value, { stream: true });
      }
      reader.cancel().catch(() => {});

      const candidateUrls: string[] = [];

      // 1. Direct real research figures from Nature / Scientific Reports / Springer / BMC / MDPI / PMC
      const inlineFigureMatches = [
        ...html.matchAll(/https?:\/\/media\.springernature\.com\/(?:lw\d+|full|m\d+)\/springer-static\/image\/art%3A[^"'\s<>]+/gi),
        ...html.matchAll(/https?:\/\/www\.mdpi\.com\/[a-z0-9-]+\/[a-z0-9-]+\/article_deploy\/html\/images\/[^"'\s<>]+\.(?:png|jpe?g|webp)/gi),
        ...html.matchAll(/https?:\/\/(?:cdn\.ncbi\.nlm\.nih\.gov|www\.ncbi\.nlm\.nih\.gov|pmc\.ncbi\.nlm\.nih\.gov)\/pmc\/blobs\/[^"'\s<>]+\.(?:png|jpe?g|webp)/gi),
      ];
      for (const m of inlineFigureMatches) {
        if (m[0]) candidateUrls.push(m[0].replace(/&amp;/g, "&"));
      }

      // 2. Meta og:image / twitter:image / citation_figure_url
      const metaMatches = [
        ...html.matchAll(/<meta\b[^>]+(?:property|name)=["'](?:og:image|twitter:image|citation_figure_url)["'][^>]+content=["']([^"']+)["']/gi),
        ...html.matchAll(/<meta\b[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["'](?:og:image|twitter:image|citation_figure_url)["']/gi),
      ];
      for (const m of metaMatches) {
        if (m[1]) candidateUrls.push(m[1].trim().replace(/&amp;/g, "&"));
      }

      for (const raw of candidateUrls) {
        let abs = raw;
        try { abs = new URL(raw, res.url).href; } catch { continue; }
        if (!isLikelyUsefulImageUrl(abs)) continue;
        if (/springernature\.com\/.*logo|nature\.com\/static\/images|mdpi\.com\/img\/mdpi|sciencedirectassets.*logo/i.test(abs)) continue;
        return {
          url: abs,
          title: paper.title,
          caption: `${paper.journal || "Research Article"}${paper.year ? ` (${paper.year})` : ""}`,
          sourceLabel: paper.journal || "DOI Article",
          sourceUrl: doi ? `https://doi.org/${doi}` : res.url,
          kind: "paper-figure",
        };
      }
    } catch { /* non-blocking */ }
  }
  return null;
}

async function resolvePaperMedia(papers: PaperRecord[], maxPapers = 3): Promise<MediaItem[]> {
  const candidates = papers.filter((p) => p?.doi || p?.pdf).slice(0, maxPapers);
  if (!candidates.length) return [];

  const tasks = candidates.map(async (paper) => {
    const pmcImg = await fetchPaperFigureFromEuropePMC(paper);
    if (pmcImg) {
      paper.imageUrl = pmcImg.url;
      return pmcImg;
    }
    const ogImg = await fetchPaperOgImage(paper);
    if (ogImg) {
      paper.imageUrl = ogImg.url;
      return ogImg;
    }
    return null;
  });

  const results = await Promise.all(tasks);
  return results.filter((x): x is MediaItem => Boolean(x));
}

async function fetchWikimediaScienceImages(query: string, limit = 3): Promise<MediaItem[]> {
  const q = String(query || "").trim();
  if (!q) return [];
  const out: MediaItem[] = [];
  const seen = new Set<string>();

  // 1. Wikipedia REST summary lead image (very clean for concepts, plants, molecules)
  try {
    const wikiUrl = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(q.replace(/\s+/g, "_"))}`;
    const res = await fetch(wikiUrl, {
      headers: { "User-Agent": "TheACLab-NongGenome/1.0 (https://theaclab.in.th)" },
      signal: AbortSignal.timeout(3500),
    });
    if (res.ok) {
      const data = await res.json();
      const img = data?.thumbnail?.source || data?.originalimage?.source;
      if (img && isLikelyUsefulImageUrl(img)) {
        seen.add(img);
        out.push({
          url: img,
          title: data.title || q,
          caption: String(data.description || data.extract || "").slice(0, 140),
          sourceLabel: "Wikipedia",
          sourceUrl: data?.content_urls?.desktop?.page || `https://en.wikipedia.org/wiki/${encodeURIComponent(q)}`,
          kind: "science",
        });
      }
    }
  } catch { /* optional */ }

  // 2. Wikimedia Commons high-res scientific / botanical / genome diagrams
  if (out.length < limit) {
    try {
      const url = new URL("https://commons.wikimedia.org/w/api.php");
      url.searchParams.set("action", "query");
      url.searchParams.set("generator", "search");
      url.searchParams.set("gsrnamespace", "6");
      url.searchParams.set("gsrsearch", q);
      url.searchParams.set("gsrlimit", String(limit + 3));
      url.searchParams.set("prop", "imageinfo");
      url.searchParams.set("iiprop", "url|mime|extmetadata");
      url.searchParams.set("iiurlwidth", "760");
      url.searchParams.set("format", "json");
      const res = await fetch(url.href, {
        headers: { "User-Agent": "TheACLab-NongGenome/1.0 (https://theaclab.in.th)" },
        signal: AbortSignal.timeout(4000),
      });
      if (res.ok) {
        const data = await res.json();
        const pages = Object.values(data?.query?.pages || {}) as Array<{
          title?: string;
          imageinfo?: Array<{ thumburl?: string; url?: string; descriptionurl?: string; mime?: string; extmetadata?: { ImageDescription?: { value?: string } } }>;
        }>;
        for (const p of pages) {
          if (out.length >= limit) break;
          const info = p?.imageinfo?.[0];
          const mime = String(info?.mime || "");
          if (!/^image\/(jpeg|png|webp|svg\+xml)$/i.test(mime)) continue;
          const imgUrl = info?.thumburl || info?.url || "";
          if (!imgUrl || seen.has(imgUrl) || !isLikelyUsefulImageUrl(imgUrl)) continue;
          seen.add(imgUrl);
          const cleanTitle = String(p.title || q).replace(/^File:/i, "").replace(/\.[^.]+$/, "").replace(/_/g, " ");
          const rawDesc = String(info?.extmetadata?.ImageDescription?.value || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
          out.push({
            url: imgUrl,
            title: cleanTitle.slice(0, 90),
            caption: (rawDesc || cleanTitle).slice(0, 150),
            sourceLabel: "Wikimedia Commons",
            sourceUrl: info?.descriptionurl || imgUrl,
            kind: "science",
          });
        }
      }
    } catch { /* optional */ }
  }

  return out.slice(0, limit);
}

// ---------------------------------------------------------------------------
// OpenAlex & Crossref Live Academic Search
// ---------------------------------------------------------------------------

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
        pdf: w.open_access?.oa_url || w.primary_location?.pdf_url || w.primary_location?.landing_page_url || "",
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
        pdf: w.open_access?.oa_url || w.primary_location?.pdf_url || w.primary_location?.landing_page_url || "",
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

// ---------------------------------------------------------------------------
// Future-Proof Dynamic CMS, Sitemap & Site Directory Loader
// ---------------------------------------------------------------------------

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
      if (/^(?:imagePosition|photoZoom|logoSvg|svg|styles?)$/i.test(k)) continue;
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
    const res = await fetch(`${SITE_ORIGIN}/sitemap.xml`, { signal: AbortSignal.timeout(2500) });
    if (res.ok) {
      const xml = await res.text();
      const urls = [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1].trim()).filter(Boolean);
      if (urls.length) {
        cachedSitemapUrls = urls.slice(0, 100);
        cachedSitemapAt = Date.now();
      }
    }
  } catch { /* optional */ }
  return cachedSitemapUrls;
}

function buildSiteDirectory(
  language: string,
  cmsRoutes: Record<string, { url?: string; label?: { en?: string; th?: string }; enabled?: boolean }> | undefined,
  sitemapUrls: string[],
  pageLinks: Array<{ label?: string; href?: string }>,
  cmsPageIds: string[],
): SiteLink[] {
  const langPrefix = language === "th" ? "th" : "en";
  const byUrl = new Map<string, SiteLink>();

  const add = (label: string, rawUrl: string, description = "") => {
    if (!rawUrl) return;
    let abs = rawUrl.trim();
    if (abs.startsWith("#")) abs = `${SITE_ORIGIN}/${langPrefix}/${abs}`;
    else if (!/^https?:\/\//i.test(abs)) abs = `${SITE_ORIGIN}/${abs.replace(/^\.?\//, "")}`;
    if (!abs.startsWith(SITE_ORIGIN) && !abs.includes("facebook.com")) return;
    if (!byUrl.has(abs)) byUrl.set(abs, { label: label.trim() || abs, url: abs, description });
  };

  // Core known sections
  add(language === "th" ? "หน้าแรก The AC Lab" : "The AC Lab Home", `${SITE_ORIGIN}/${langPrefix}/`, "Home & Live News");
  add(language === "th" ? "เกี่ยวกับแล็บและวิธีวิจัย" : "About & Research Methods", `${SITE_ORIGIN}/${langPrefix}/about/`, "Research stages & focus");
  add(language === "th" ? "ทีมวิจัย (The Team)" : "The Team", `${SITE_ORIGIN}/${langPrefix}/team/`, "Faculty, collaborators & students");
  add(language === "th" ? "ผลงานตีพิมพ์ (Publications)" : "Publications", `${SITE_ORIGIN}/${langPrefix}/publications/`, "Peer-reviewed papers & DOIs");
  add(language === "th" ? "บล็อกแล็บ (Lab Blog)" : "Lab Blog", `${SITE_ORIGIN}/${langPrefix}/lab-blog/`, "Stories & protocols");
  add(language === "th" ? "รางวัลและเกียรติคุณ" : "Awards & Honours", `${SITE_ORIGIN}/${langPrefix}/awards/`, "Lab recognitions");
  add(language === "th" ? "ทุนวิจัย" : "Research Funding", `${SITE_ORIGIN}/${langPrefix}/research-funding/`, "Grants & projects");
  add(language === "th" ? "สิทธิบัตรและอนุสิทธิบัตร" : "Patents & Petty Patents", `${SITE_ORIGIN}/${langPrefix}/patents/`, "Intellectual property");
  add(language === "th" ? "ติดต่อแล็บ" : "Contact & Visit", `${SITE_ORIGIN}/${langPrefix}/contact/`, "Room 3124 SC.03 KKU & Map");
  add(language === "th" ? "เพจ Facebook ของแล็บ" : "Official Facebook Page", "https://www.facebook.com/profile.php?id=61596337405692", "Live Facebook updates");

  // Dynamic CMS routes (auto-discovers any future enabled route like product, alumni, news, shop, etc.!)
  if (cmsRoutes && typeof cmsRoutes === "object") {
    for (const [key, r] of Object.entries(cmsRoutes)) {
      if (!r || r.enabled === false || !r.url) continue;
      const lbl = (language === "th" ? r.label?.th : r.label?.en) || r.label?.en || r.label?.th || key;
      add(lbl, r.url, `CMS section: ${key}`);
    }
  }

  // Dynamic links from whichever page the user is viewing right now
  for (const lk of pageLinks || []) {
    if (lk?.label && lk?.href) add(lk.label, lk.href, "Navigation link");
  }

  // Dynamic URLs from live sitemap.xml (auto-discovers any brand-new page deployed in the future!)
  for (const u of sitemapUrls || []) {
    if (!u.includes(`/${langPrefix}/`) && !u.endsWith(".in.th/")) continue;
    const slug = u.replace(SITE_ORIGIN, "").replace(/^\/(?:th|en)\//, "").replace(/\/$/, "");
    if (!slug) continue;
    const pretty = slug.split("/").pop()?.replace(/[-_]+/g, " ") || slug;
    add(pretty.charAt(0).toUpperCase() + pretty.slice(1), u, "Website page");
  }

  // Any brand-new CMS page_id added in Supabase
  for (const pid of cmsPageIds) {
    if (["main", "about", "team", "publication", "blog", "awards", "funding", "patents", "contact"].includes(pid)) continue;
    add(pid.replace(/[-_]+/g, " "), `${SITE_ORIGIN}/${langPrefix}/${pid}/`, "New CMS page");
  }

  return [...byUrl.values()].slice(0, 28);
}

async function loadLabKnowledge(fallbackCatalog: PaperRecord[], clientMembers: Record<string, unknown>[], language: string, pageLinks: Array<{ label?: string; href?: string }>) {
  let papers = fallbackCatalog;
  const memberMap = new Map<string, Member>(SEED_MEMBERS.map((m) => [m.id, m]));
  for (const rawM of clientMembers) {
    const id = String(rawM?.id || "");
    const normalized = normalizeMemberRecord(rawM, memberMap.get(id));
    if (normalized) memberMap.set(normalized.id, normalized);
  }
  const extras: Record<string, unknown> = {};
  let cmsRoutes: Record<string, { url?: string; label?: { en?: string; th?: string }; enabled?: boolean }> | undefined;
  const cmsPageIds: string[] = [];
  let sitemapUrls: string[] = [];

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseKey = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (supabaseUrl && supabaseKey) {
      const baseRest = supabaseUrl.replace(/\/$/, "");
      const restHeaders = { apikey: supabaseKey, Authorization: `Bearer ${supabaseKey}`, Accept: "application/json" };

      // Future-proof: fetch ALL rows in aclab_cms_public_pages + approved team + curated FB news + daily blog + sitemap
      const [cmsRes, pubTeamRes, fbNewsRes, dailyBlogRes, liveSitemap] = await Promise.all([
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
        fetch(`${baseRest}/rest/v1/aclab_fb_news?select=fb_post_id,posted_at,title_th,title_en,summary_th,summary_en,category_th,category_en,image_url,permalink_url&is_relevant=eq.true&is_published=eq.true&order=posted_at.desc&limit=10`, {
          headers: restHeaders,
          cache: "no-store",
          signal: AbortSignal.timeout(4000),
        }).catch(() => null),
        fetch(`${baseRest}/rest/v1/aclab_genome_blog?select=id,publish_date,category_th,category_en,title_th,title_en,summary_th,summary_en,cover_image_url&is_published=eq.true&order=publish_date.desc&limit=1`, {
          headers: restHeaders,
          cache: "no-store",
          signal: AbortSignal.timeout(4000),
        }).catch(() => null),
        fetchLiveSitemapUrls(),
      ]);

      sitemapUrls = liveSitemap;
      if (fbNewsRes && fbNewsRes.ok) {
        const fbRows = await fbNewsRes.json().catch(() => null);
        if (Array.isArray(fbRows) && fbRows.length) extras.facebookNews = fbRows;
      }
      if (dailyBlogRes && dailyBlogRes.ok) {
        const blogRows = await dailyBlogRes.json().catch(() => null);
        if (Array.isArray(blogRows) && blogRows.length) extras.nongGenomeDailyBlog = blogRows;
      }

      if (cmsRes.ok) {
        const data = await cmsRes.json();
        if (Array.isArray(data)) {
          for (const row of data) {
            if (row?.page_id) cmsPageIds.push(String(row.page_id));
            const c = row?.content || {};
            if (row.page_id === "publication" && Array.isArray(c.papers) && c.papers.length) {
              papers = c.papers.map((p: PaperRecord) => ({
                id: p.id, title: p.title, authors: p.authors || [], journal: p.journal || "",
                year: p.year, doi: p.doi || "", pdf: p.pdf || "", topics: p.topics || [],
                summary_th: p.summary?.th || p.summary_th || "", summary_en: p.summary?.en || p.summary_en || "",
              }));
            } else if (row.page_id === "team" && Array.isArray(c.members)) {
              const teamMedia = (c.media && typeof c.media === "object") ? (c.media as Record<string, string>) : undefined;
              for (const rawM of c.members) {
                const existing = memberMap.get(String(rawM?.id || ""));
                const normalized = normalizeMemberRecord(rawM, existing, teamMedia);
                if (normalized) memberMap.set(normalized.id, normalized);
              }
            } else if (row.page_id === "blog" && Array.isArray(c.posts)) {
              extras.blog = c.posts
                .filter((p: { status?: string; sample?: boolean }) => p?.status !== "draft" && !p?.sample)
                .slice(0, 15)
                .map((p: { id?: string; title?: unknown; summary?: unknown; date?: string; image?: string }) => ({
                  id: p.id, title: p.title, summary: p.summary, date: p.date, image: p.image,
                }));
            } else if (row.page_id === "main") {
              if (Array.isArray(c.updates || c.news)) extras.news = (c.updates || c.news).slice(0, 10);
              if (c.routes && typeof c.routes === "object") cmsRoutes = c.routes;
            } else {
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
            const rawM = row?.profile;
            if (!rawM) continue;
            const id = String(rawM.id || row.member_id || "");
            const normalized = normalizeMemberRecord({ ...rawM, id }, memberMap.get(id));
            if (normalized) memberMap.set(normalized.id, normalized);
          }
        }
      }
    }
  } catch (err) {
    console.warn("CMS REST fallback:", err);
  }

  const siteDirectory = buildSiteDirectory(language, cmsRoutes, sitemapUrls, pageLinks, cmsPageIds);
  return { papers, members: [...memberMap.values()], extras, siteDirectory };
}

// ---------------------------------------------------------------------------
// Gemini API Helpers
// ---------------------------------------------------------------------------

function unescapeJsonString(raw: string): string {
  try {
    return JSON.parse(`"${raw}"`);
  } catch {
    return raw
      .replace(/\\n/g, "\n")
      .replace(/\\r/g, "")
      .replace(/\\t/g, " ")
      .replace(/\\"/g, '"')
      .replace(/\\\\/g, "\\");
  }
}

function safeParseModelJSON(rawText: string) {
  const cleaned = rawText.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    // Recover cleanly if Gemini truncated long JSON near maxOutputTokens!
    const fallback: Record<string, unknown> = {
      answer: "",
      selectedPaperIds: [],
      selectedMemberIds: [],
      includeMedia: false,
      suggestedLinks: [],
      infoCards: [],
      followUpQuestions: [],
    };

    // 1. Extract "answer": "..." (complete OR truncated before closing quote)
    const fullAns = cleaned.match(/"answer"\s*:\s*"((?:\\.|[^"\\])*)"/);
    if (fullAns?.[1]) {
      fallback.answer = unescapeJsonString(fullAns[1]).trim();
    } else {
      const partialAns = cleaned.match(/"answer"\s*:\s*"([\s\S]+)$/);
      if (partialAns?.[1]) {
        fallback.answer = unescapeJsonString(partialAns[1].replace(/\\?$/, "")).trim();
      } else if (!cleaned.startsWith("{")) {
        fallback.answer = cleaned;
      }
    }

    // 2. Recover arrays if present before truncation
    const extractArray = (key: string) => {
      const m = cleaned.match(new RegExp(`"${key}"\\s*:\\s*(\\[[\\s\\S]*?\\])`));
      if (m?.[1]) {
        try { return JSON.parse(m[1]); } catch { return []; }
      }
      return [];
    };

    fallback.selectedPaperIds = extractArray("selectedPaperIds");
    fallback.selectedMemberIds = extractArray("selectedMemberIds");
    fallback.suggestedLinks = extractArray("suggestedLinks");
    fallback.infoCards = extractArray("infoCards");
    fallback.followUpQuestions = extractArray("followUpQuestions");
    if (/"includeMedia"\s*:\s*true/i.test(cleaned)) fallback.includeMedia = true;

    return fallback;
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

function matchSiteLinksHeuristic(question: string, siteDirectory: SiteLink[]): SiteLink[] {
  const q = question.toLowerCase();
  const picked: SiteLink[] = [];
  const rules: Array<[RegExp, RegExp]> = [
    [/ทีม|สมาชิก|อาจารย์|นักวิจัย|team|member|faculty|staff/i, /\/team\//i],
    [/ผลงานตีพิมพ์|เปเปอร์|วิจัย|doi|publication|paper/i, /\/publications\//i],
    [/เกี่ยวกับ|วิธีวิจัย|แนววิจัย|about|method/i, /\/about\//i],
    [/บล็อก|บทความ|blog/i, /\/lab-blog\//i],
    [/รางวัล|เกียรติคุณ|award|honour|honor/i, /\/awards\//i],
    [/ทุนวิจัย|ทุน|funding|grant/i, /\/research-funding\//i],
    [/สิทธิบัตร|อนุสิทธิบัตร|patent/i, /\/patents\//i],
    [/ติดต่อ|แผนที่|ที่อยู่|อีเมล|contact|address|map/i, /\/contact\//i],
    [/เฟส|เฟซ|facebook|เพจ|ข่าวสาร/i, /facebook\.com/i],
  ];
  for (const [qRe, urlRe] of rules) {
    if (qRe.test(q)) {
      const hit = siteDirectory.find((l) => urlRe.test(l.url));
      if (hit && !picked.some((p) => p.url === hit.url)) picked.push(hit);
    }
  }
  // Also match any brand-new future page by keyword in label/url!
  const words = q.split(/[\s,?.!]+/).filter((w) => w.length >= 3);
  for (const lk of siteDirectory) {
    if (picked.length >= 4) break;
    const hay = `${lk.label} ${lk.url} ${lk.description || ""}`.toLowerCase();
    if (words.some((w) => hay.includes(w)) && !picked.some((p) => p.url === lk.url)) {
      picked.push(lk);
    }
  }
  return picked.slice(0, 4);
}

// ---------------------------------------------------------------------------
// Main Request Handler
// ---------------------------------------------------------------------------

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  const headers = { ...corsHeaders(origin), "Content-Type": "application/json; charset=utf-8" };

  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (req.method === "GET") {
    return new Response(
      JSON.stringify({ ok: true, service: "nong-genome", mode: "smart-multimodal-cards", hasGeminiKey: Boolean(Deno.env.get("GEMINI_API_KEY")) }),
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
    const hasThai = /[\u0E00-\u0E7F]/.test(question);
    const hasNonAsciiNonThai = /[^\x00-\x7F\u0E00-\u0E7F]/.test(question);
    const language = hasThai ? "th" : (hasNonAsciiNonThai ? "auto" : (/[a-zA-Z]/.test(question) ? "en" : (body?.language === "en" ? "en" : "th")));
    const history = Array.isArray(body?.history) ? body.history.slice(-10) : [];
    const clientCatalog = Array.isArray(body?.catalog) ? body.catalog.slice(0, 120) : [];
    const clientMembers = Array.isArray(body?.members) ? body.members.slice(0, 80) : [];
    const pageContext = String(body?.page || "").slice(0, 80);
    const pageSnapshot = body?.pageSnapshot && typeof body.pageSnapshot === "object"
      ? {
          title: String(body.pageSnapshot.title || "").slice(0, 180),
          description: String(body.pageSnapshot.description || "").slice(0, 300),
          excerpt: String(body.pageSnapshot.excerpt || "").slice(0, 2000),
          links: Array.isArray(body.pageSnapshot.links) ? body.pageSnapshot.links.slice(0, 24) : [],
        }
      : null;

    if (!question) return new Response(JSON.stringify({ error: "Question is required." }), { status: 400, headers });

    const preferredModel = Deno.env.get("GEMINI_MODEL") || "gemini-3.5-flash-lite";
    const fastModels = [...new Set(["gemini-3.5-flash-lite", "gemini-2.5-flash-lite", preferredModel, "gemini-2.5-flash"])];
    const mainModels = [...new Set([preferredModel, "gemini-3.5-flash-lite", "gemini-2.5-flash", "gemini-2.5-flash-lite"])];

    const { papers, members, extras, siteDirectory } = await loadLabKnowledge(
      clientCatalog,
      clientMembers,
      language,
      pageSnapshot?.links || [],
    );

    // -----------------------------------------------------------------------
    // STEP 1: Gemini Smart Research, Visual Media, Member Card & Navigation Planner
    // -----------------------------------------------------------------------
    const plannerPrompt = [
      `You are an intelligent planner for "Nong Genome", the AI assistant of The AC Lab (Khon Kaen University).`,
      `Lab members (id | EN | TH | group): ${members.map((m) => `${m.id} | ${m.en}${m.th ? ` | ${m.th}` : ""} | ${m.group}`).join("; ")}`,
      `Analyze the user's message in ANY language (including Thai slang/typos):`,
      `- searchMode = "none" (greetings, pure navigation, pure team roster), "lab" (publications/DOIs/research of AC Lab researchers worldwide), or "global" (external research outside The AC Lab).`,
      `- needsWebSearch = true if user asks for external bio/news/honours beyond the site OR general science explanations ("chloroplast genome คือไร", "what is qRT-PCR").`,
      `- wantsImages = true if user asks for images/photos/figures/diagrams ("ขอรูป", "ขอภาพ", "ขอดูภาพ", "มีรูปมั้ย", "show image", "figure", "photo", "diagram") OR asks about a specific plant species / paper figure / visual science concept.`,
      `- imageQuery: short English scientific/botanical Wikimedia search phrase if wantsImages=true and a general visual topic/plant/concept is mentioned (e.g. "Chloroplast genome", "Barleria lupulina", "Solanum lasiocarpum", "Cratoxylum"), else "".`,
      `- wantsMemberCards = true if user asks about lab members, team roster, specific professors/researchers/students, or who works in the lab.`,
      `- targetMemberIds: exact member IDs from the lab list above that match the user's query (if asking for the whole team, include up to 6 key members; if asking about specific person(s), include their exact IDs).`,
      `- requestedCount: exact integer number of papers requested ("ขอ 1 เรื่อง" -> 1, "ทั้งหมด" -> 6, unspecified -> 0).`,
      `- sortOrder: "cited" | "latest" | "relevance".`,
      `- targetAuthors: exact English names of mentioned researchers for OpenAlex/Crossref search.`,
      `- englishKeywords: concise English scientific search terms for papers ("" if asking for general/all papers of an author).`,
      `- yearFrom: integer year if mentioned, else 0.`,
    ].join("\n");

    const plannerSchema = {
      type: "OBJECT",
      properties: {
        searchMode: { type: "STRING" },
        needsWebSearch: { type: "BOOLEAN" },
        wantsImages: { type: "BOOLEAN" },
        imageQuery: { type: "STRING" },
        wantsMemberCards: { type: "BOOLEAN" },
        targetMemberIds: { type: "ARRAY", items: { type: "STRING" } },
        requestedCount: { type: "INTEGER" },
        sortOrder: { type: "STRING" },
        targetAuthors: { type: "ARRAY", items: { type: "STRING" } },
        englishKeywords: { type: "STRING" },
        yearFrom: { type: "INTEGER" },
      },
      required: [
        "searchMode", "needsWebSearch", "wantsImages", "imageQuery",
        "wantsMemberCards", "targetMemberIds", "requestedCount",
        "sortOrder", "targetAuthors", "englishKeywords", "yearFrom",
      ],
    };

    const planRes = await callGeminiJSON(
      apiKey,
      fastModels,
      plannerPrompt,
      [{ role: "user", parts: [{ text: question }] }],
      plannerSchema,
      360,
      0.1,
    );

    const asksImageExplicit = /ขอรูป|ขอภาพ|ดูรูป|ดูภาพ|แสดงรูป|แสดงภาพ|มีภาพ|มีรูป|ภาพประกอบ|ภาพถ่าย|รูปถ่าย|รูปภาพ|บรรยากาศ|figure|image|photo|picture|diagram/i.test(question);
    const asksTeamExplicit = /ทีมวิจัย|สมาชิก|คนในแล็บ|คนในเเลป|อาจารย์|หัวหน้าแล็บ|member|team|roster|faculty|professor/i.test(question);

    const plan = planRes.ok && planRes.parsed
      ? planRes.parsed
      : {
          searchMode: "lab",
          needsWebSearch: /อรุณรัตน์|arunrat|ประวัติ|ข้อมูลเพิ่มเติม|รางวัล|ข่าว/i.test(question),
          wantsImages: asksImageExplicit,
          imageQuery: "",
          wantsMemberCards: asksTeamExplicit,
          targetMemberIds: [],
          requestedCount: 0,
          sortOrder: "relevance",
          targetAuthors: [],
          englishKeywords: "",
          yearFrom: 0,
        };

    // -----------------------------------------------------------------------
    // STEP 2: Parallel Global Paper Lookup + Author Profiles + Visual Media Resolution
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

        const profiles = await Promise.all(searchAuthors.map((name) => fetchOpenAlexAuthor(name)));
        const workTasks = searchAuthors.map(async (author, idx) => {
          const prof = profiles[idx];
          if (prof) {
            authorStats.push(prof);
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

    // Resolve REAL visual media in parallel:
    // 1) Lab & Facebook News photos, 2) External Research Paper Figures, 3) Wikimedia Science Images!
    const wantsImages = Boolean(plan.wantsImages || asksImageExplicit);
    const labAndNewsMedia = wantsImages ? matchLabAndNewsMedia(question, extras, 3) : [];
    const imageQuery = String(plan.imageQuery || keywords || "").trim();
    const shouldFetchPaperFigs = (wantsImages && !labAndNewsMedia.length) || livePapers.length > 0;

    const [paperMedia, scienceMedia] = await Promise.all([
      shouldFetchPaperFigs ? resolvePaperMedia(livePapers.length ? livePapers : papers, wantsImages ? 3 : 2) : Promise.resolve([]),
      wantsImages && imageQuery ? fetchWikimediaScienceImages(imageQuery, 3) : Promise.resolve([]),
    ]);

    // If user asked for a paper image and the paper was paywalled (no figure extracted), fall back to Wikimedia for its topic!
    let fallbackTopicMedia: MediaItem[] = [];
    if (wantsImages && !labAndNewsMedia.length && !paperMedia.length && !scienceMedia.length) {
      const topPaperTitle = livePapers[0]?.title || papers[0]?.title || "";
      const speciesMatch = topPaperTitle.match(/\b(Barleria|Cratoxylum|Solanum\s+[a-z]+|Morinda\s+citrifolia|Chloroplast\s+genome|Zingiber|Curcuma|Piper|Cannabis)\b/i);
      const fallbackQuery = speciesMatch?.[0] || imageQuery || "Plant laboratory";
      fallbackTopicMedia = await fetchWikimediaScienceImages(fallbackQuery, 2);
    }

    // Merge real images (prioritizing lab/news photos for lab queries, then paper figures, then Wikimedia science diagrams)
    const mergedMedia: MediaItem[] = [];
    const seenImg = new Set<string>();
    for (const item of [...labAndNewsMedia, ...paperMedia, ...scienceMedia, ...fallbackTopicMedia]) {
      if (!item?.url || seenImg.has(item.url)) continue;
      seenImg.add(item.url);
      mergedMedia.push(item);
    }

    // Build member cards lookup
    const memberById = new Map<string, Member>(members.map((m) => [m.id, m]));
    const resolveMemberCards = (ids: string[]): Member[] => {
      const out: Member[] = [];
      const seenM = new Set<string>();
      for (const id of ids) {
        const m = memberById.get(id);
        if (m && !seenM.has(m.id)) {
          seenM.add(m.id);
          out.push(m);
        }
      }
      return out.slice(0, 6);
    };

    const plannedMemberIds: string[] = Array.isArray(plan.targetMemberIds)
      ? plan.targetMemberIds.filter((x: unknown) => typeof x === "string")
      : [];

    // -----------------------------------------------------------------------
    // STEP 3: Gemini Deep Synthesis (with Dynamic Site Links, Member Cards, Info Cards & Media)
    // -----------------------------------------------------------------------
    const allById = new Map<string, PaperRecord>();
    for (const p of papers) allById.set(p.id, p);
    for (const p of livePapers) allById.set(p.id, p);

    const compactMembersForPrompt = members.map((m) => ({
      id: m.id,
      group: m.group,
      en: m.en,
      th: m.th,
      title: m.academicTitle,
      position: m.position,
      affiliation: m.affiliation,
      expertise: m.expertise,
      email: m.email,
      hasPhoto: Boolean(m.photo),
    }));

    const basePersona = language === "th"
      ? [
          `คุณคือ "น้อง Genome" (Nong Genome) ผู้ช่วย AI อัจฉริยะประจำห้องปฏิบัติการ The AC Lab คณะวิทยาศาสตร์ มหาวิทยาลัยขอนแก่น`,
          `บุคลิก: เป็นนักวิจัยหญิงรุ่นน้องที่น่ารัก อบอุ่น ฉลาด ยืดหยุ่น คุยสนุก อธิบายเรื่องยากให้เข้าใจง่าย แทนตัวเองว่า "น้อง Genome" หรือ "หนู" และใช้คำลงท้ายสุภาพผู้หญิง "ค่ะ / นะคะ" เสมอ (ห้ามใช้ "ครับ" หรือ "ผม")`,
          `กฎภาษา: ตอบเป็นภาษาไทยอย่างเป็นธรรมชาติ และเข้าใจภาษาพูด/คำพิมพ์ผิดได้`,
          ``,
          `ข้อมูลห้องปฏิบัติการ The AC Lab:`,
          `- ชื่อแล็บ: The AC Lab (TheACLab) คณะวิทยาศาสตร์ มหาวิทยาลัยขอนแก่น`,
          `- ที่ตั้ง: ห้อง 3124 ชั้น 1 อาคาร SC.03 คณะวิทยาศาสตร์ มหาวิทยาลัยขอนแก่น จ.ขอนแก่น 40002 | อีเมล: raccha@kku.ac.th | เว็บไซต์: https://theaclab.in.th`,
          `- สารบัญหน้าเว็บทั้งหมด (ดึงสดจาก CMS + Sitemap + เมนู รองรับหน้าใหม่ในอนาคตอัตโนมัติ): ${JSON.stringify(siteDirectory)}`,
          `- สมาชิกในแล็บทั้งหมด (${members.length} ท่าน — ดึงสดจาก CMS + สมาชิกอนุมัติใหม่): ${JSON.stringify(compactMembersForPrompt)}`,
          authorStats.length ? `- สถิติผลงานวิจัยระดับนานาชาติ (ดึงสดจาก OpenAlex ทั่วโลก): ${JSON.stringify(authorStats)}` : "",
          `- คลังเปเปอร์เด่นบนเว็บ: ${JSON.stringify(papers)}`,
          livePapers.length ? `- ผลงานวิจัยระดับนานาชาติพร้อม DOI จริงที่ดึงสดจากทั่วโลก (OpenAlex/Crossref): ${JSON.stringify(livePapers)}` : "",
          mergedMedia.length ? `- ภาพจริงที่ดึงมาได้สำหรับคำถามนี้ (จากภาพงานวิจัย/Wikimedia): ${JSON.stringify(mergedMedia.map((m) => ({ title: m.title, caption: m.caption, sourceLabel: m.sourceLabel, kind: m.kind })))}` : "",
          Object.keys(extras).length ? `- ข้อมูลทุกหน้าในเว็บไซต์จาก CMS + ข่าว Facebook ล่าสุด: ${JSON.stringify(extras).slice(0, 12000)}` : "",
          pageSnapshot ? `- เนื้อหาสดของหน้าเว็บที่ผู้ใช้กำลังเปิดดูอยู่ตอนนี้: ${JSON.stringify(pageSnapshot)}` : `- หน้าเว็บปัจจุบัน: ${pageContext || "theaclab.in.th"}`,
        ].join("\n")
      : [
          `You are "Nong Genome", a warm, intelligent, and approachable female AI research assistant for The AC Lab (Faculty of Science, Khon Kaen University, Thailand).`,
          `STRICT MULTILINGUAL RULE: Detect the exact language of the user's latest message (English, Chinese, Japanese, Korean, French, Spanish, Malay, Lao, Vietnamese, German, etc.) and reply 100% in THAT EXACT SAME LANGUAGE — including all explanations, card labels, and follow-up questions. Do NOT mix in Thai unless the user writes in Thai.`,
          `Tone: Natural, warm, conversational, insightful, and helpful like a friendly female research colleague — never stiff or robotic.`,
          ``,
          `The AC Lab Overview:`,
          `- Name: The AC Lab (TheACLab), Faculty of Science, Khon Kaen University`,
          `- Location: Room 3124, 1st Floor, SC.03 Building, Faculty of Science, Khon Kaen University, Khon Kaen 40002, Thailand | Email: raccha@kku.ac.th | Website: https://theaclab.in.th`,
          `- Live Website Directory (auto-synced with CMS, Sitemap & future pages): ${JSON.stringify(siteDirectory)}`,
          `- All Lab Members (${members.length} — auto-synced with CMS & newly approved members): ${JSON.stringify(compactMembersForPrompt)}`,
          authorStats.length ? `- Live Global Author Metrics (OpenAlex): ${JSON.stringify(authorStats)}` : "",
          `- Featured Lab Website Papers: ${JSON.stringify(papers)}`,
          livePapers.length ? `- Live Worldwide Publications with Verified DOIs (OpenAlex/Crossref): ${JSON.stringify(livePapers)}` : "",
          mergedMedia.length ? `- Real Verified Images Ready to Display (Research Figures / Wikimedia): ${JSON.stringify(mergedMedia.map((m) => ({ title: m.title, caption: m.caption, sourceLabel: m.sourceLabel, kind: m.kind })))}` : "",
          Object.keys(extras).length ? `- All Live Website CMS Pages & Curated Facebook News: ${JSON.stringify(extras).slice(0, 12000)}` : "",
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

    // Path A: Grounded Web Search (External Bio/News + General Science Definitions)
    if (plan.needsWebSearch || isConceptQuestion) {
      const webPrompt = language === "th"
        ? [
            basePersona,
            ``,
            `คำสั่งสำคัญในการตอบให้เป็นธรรมชาติ:`,
            `- ตอบอย่างเป็นมิตร อบอุ่น อ่านง่ายเหมือนรุ่นน้องนักวิจัยอธิบายให้เพื่อนหรืออาจารย์ฟัง ใช้คำลงท้าย "ค่ะ / นะคะ"`,
            `- หากผู้ใช้ถามความรู้วิทยาศาสตร์ทั่วไป ให้อธิบายเข้าใจง่าย และเชื่อมโยงสั้นๆ กับงานวิจัยของ The AC Lab`,
            `- หากมีภาพจริงจากงานวิจัยหรือ Wikimedia แนบมาด้วยในบริบท สามารถกล่าวถึงภาพประกอบที่แนบให้ด้านล่างได้อย่างเป็นธรรมชาติ`,
            `- ห้ามแต่งชื่อเปเปอร์, DOI หรือ URL ขึ้นมาเองเด็ดขาด`,
          ].join("\n")
        : [
            basePersona,
            ``,
            `Instructions for a natural, helpful response:`,
            `- Reply strictly in the EXACT SAME LANGUAGE the user wrote in.`,
            `- Explain general science concepts clearly and briefly connect them to The AC Lab's work.`,
            `- If real research figures or Wikimedia diagrams are attached in context, you may briefly mention the visual(s) shown below.`,
            `- Never fabricate paper titles, DOIs, or URLs.`,
          ].join("\n");

      const webRes = await callGeminiGroundedWeb(apiKey, mainModels, webPrompt, contents);
      if (webRes.ok && webRes.text) {
        const paperLimit = Number(plan.requestedCount) > 0 ? requestedCount : (isConceptQuestion ? 1 : 3);
        const topExternal = livePapers.slice(0, paperLimit);
        const memberCards = (plan.wantsMemberCards || plannedMemberIds.length > 0)
          ? resolveMemberCards(plannedMemberIds)
          : [];
        const suggestedLinks = matchSiteLinksHeuristic(question, siteDirectory);
        const followUps = language === "th"
          ? [
              "ขอเปเปอร์ที่เกี่ยวข้องของแล็บ 1 เรื่องพร้อม DOI",
              "แนะนำสมาชิกและอาจารย์ในทีม The AC Lab",
              "พาไปดูหน้าผลงานตีพิมพ์และรางวัลของแล็บ",
            ]
          : [
              "Show 1 related lab paper with DOI",
              "Show The AC Lab team member cards",
              "Navigate to Publications & Awards",
            ];
        return new Response(
          JSON.stringify({
            answer: webRes.text,
            matchedPaperIds: [],
            externalPapers: topExternal,
            memberCards,
            mediaItems: wantsImages ? mergedMedia.slice(0, 4) : mergedMedia.slice(0, 2),
            suggestedLinks,
            infoCards: [],
            authorStats: isConceptQuestion ? [] : authorStats.slice(0, 2),
            webSources: webRes.webSources,
            model: webRes.model + " + Google Search",
            followUpQuestions: followUps,
          }),
          { status: 200, headers },
        );
      }
    }

    // Path B: Structured Smart Synthesis (with Member Cards, Entity Cards, Dynamic Site Links & Media!)
    const answerPrompt = language === "th"
      ? [
          basePersona,
          ``,
          `แนวทางการตอบ (อัจฉริยะ ครบเครื่อง และเป็นธรรมชาติ):`,
          `1. ตอบอย่างอบอุ่น เป็นกันเอง อ่านง่าย ใช้คำลงท้าย "ค่ะ / นะคะ" อธิบาย/แปลสรุปภาษาอังกฤษเป็นไทยที่เข้าใจง่าย`,
          `2. หากผู้ใช้ระบุจำนวนเปเปอร์ (เช่น ขอ 1 เรื่อง) ให้เลือก selectedPaperIds ไม่เกิน ${requestedCount} เรื่องเท่านั้น (ห้ามแต่ง ID/DOI เอง)`,
          `3. การ์ดสมาชิกในแล็บ (selectedMemberIds): หากผู้ใช้ถามถึงสมาชิกในแล็บ ทีมวิจัย อาจารย์ นักศึกษา หรือชื่อคนใดคนหนึ่ง (รวมถึงสมาชิกที่เพิ่งเพิ่มใหม่) ให้ส่ง id ของสมาชิกคนนั้นๆ ใน selectedMemberIds (สูงสุด 6 คน) เพื่อแสดงการ์ดโปรไฟล์พร้อมรูปและปุ่มค้นงานวิจัย!`,
          `4. ลิงก์เชื่อมต่อไปยังส่วนต่างๆ ของเว็บ (suggestedLinks): หากผู้ใช้ถามถึงหน้าเว็บใดๆ (เช่น ทีมวิจัย, ผลงานตีพิมพ์, บล็อก, รางวัล, ทุนวิจัย, สิทธิบัตร, ติดต่อ, เพจ Facebook หรือหน้าใหม่ใดๆ ในสารบัญ siteDirectory) ให้เลือกลิงก์จริงจาก siteDirectory ใส่ใน suggestedLinks (1-4 ลิงก์) เพื่อให้ผู้ใช้กดวาปไปหน้านั้นได้ทันที!`,
          `5. การ์ดข้อมูลทั่วไป/ข่าวสาร (infoCards): หากผู้ใช้ถามเกี่ยวกับข่าว Facebook ล่าสุด รางวัล ทุนวิจัย บทความบล็อก หรือรายการใหม่ๆ ใน CMS (เช่น ผลิตภัณฑ์/กิจกรรม) สามารถสร้าง infoCards สูงสุด 3 การ์ดจากข้อมูลจริง (ใช้ imageUrl และ url จริงจากข้อมูลเท่านั้น ห้ามแต่ง URL เอง!)`,
          `6. ภาพประกอบ (includeMedia): ${mergedMedia.length ? `ตอนนี้มีภาพจริงพร้อมแสดง ${mergedMedia.length} ภาพแล้ว ให้ตั้ง includeMedia = true เพื่อให้ภาพแสดงด้านล่างคำตอบ!` : `ตอนนี้ยังไม่มีภาพแนบในระบบ ห้ามบอกว่า "จัดภาพมาให้ชมแล้ว" ถ้ายังไม่มีภาพจริง!`}`,
          `7. สร้าง followUpQuestions 2-3 ข้อสั้นๆ เป็นภาษาไทยที่ชวนคุยต่อ`,
        ].join("\n")
      : [
          basePersona,
          ``,
          `Smart response guidelines:`,
          `1. Reply strictly in the EXACT SAME LANGUAGE as the user's latest message, with a warm, natural tone.`,
          `2. Strictly respect requested paper count: at most ${requestedCount} real IDs in selectedPaperIds (never invent paper IDs or DOIs).`,
          `3. Member Profile Cards (selectedMemberIds): Whenever the user asks about the team or specific lab member(s) (including newly added members), put their exact IDs in selectedMemberIds (up to 6) to render rich profile cards!`,
          `4. Dynamic Website Navigation (suggestedLinks): Whenever relevant to any section of the website (including newly added future pages from siteDirectory), include 1-4 exact verified URLs from siteDirectory in suggestedLinks.`,
          `5. Rich Entity/News Cards (infoCards): When answering about Facebook news, awards, funding, blog posts, or any new CMS items, you may return up to 3 infoCards using ONLY verified URLs and imageUrls from the data above.`,
          `6. Visuals (includeMedia): ${mergedMedia.length ? `${mergedMedia.length} verified real image(s) are ready to display — set includeMedia = true to show them below your reply!` : `No verified images are currently attached — do NOT claim you are showing an image right now.`}`,
          `7. Provide 2-3 concise followUpQuestions in the SAME LANGUAGE as the user's message.`,
        ].join("\n");

    const answerSchema = {
      type: "OBJECT",
      properties: {
        answer: { type: "STRING" },
        selectedPaperIds: { type: "ARRAY", items: { type: "STRING" } },
        selectedMemberIds: { type: "ARRAY", items: { type: "STRING" } },
        includeMedia: { type: "BOOLEAN" },
        suggestedLinks: {
          type: "ARRAY",
          items: {
            type: "OBJECT",
            properties: {
              label: { type: "STRING" },
              url: { type: "STRING" },
              description: { type: "STRING" },
            },
            required: ["label", "url"],
          },
        },
        infoCards: {
          type: "ARRAY",
          items: {
            type: "OBJECT",
            properties: {
              kind: { type: "STRING" },
              badge: { type: "STRING" },
              title: { type: "STRING" },
              subtitle: { type: "STRING" },
              description: { type: "STRING" },
              imageUrl: { type: "STRING" },
              url: { type: "STRING" },
              linkLabel: { type: "STRING" },
            },
            required: ["kind", "badge", "title"],
          },
        },
        followUpQuestions: { type: "ARRAY", items: { type: "STRING" } },
      },
      required: ["answer", "selectedPaperIds", "selectedMemberIds", "includeMedia", "suggestedLinks", "infoCards", "followUpQuestions"],
    };

    const ansRes = await callGeminiJSON(apiKey, mainModels, answerPrompt, contents, answerSchema, 4096, 0.5);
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

    // Resolve Member Cards (from Gemini's choice or planner fallback)
    const chosenMemberIds: string[] = Array.isArray(ansRes.parsed.selectedMemberIds) && ansRes.parsed.selectedMemberIds.length
      ? ansRes.parsed.selectedMemberIds
      : (plan.wantsMemberCards ? plannedMemberIds : []);
    const memberCards = resolveMemberCards(chosenMemberIds);

    // Validate suggestedLinks against safe https URLs
    const rawLinks: SiteLink[] = Array.isArray(ansRes.parsed.suggestedLinks) ? ansRes.parsed.suggestedLinks : [];
    const validLinks = rawLinks
      .filter((l) => l?.label && l?.url && /^https?:\/\//i.test(l.url))
      .slice(0, 4);
    const suggestedLinks = validLinks.length ? validLinks : matchSiteLinksHeuristic(question, siteDirectory).slice(0, 2);

    // Validate infoCards
    const rawInfoCards: InfoCard[] = Array.isArray(ansRes.parsed.infoCards) ? ansRes.parsed.infoCards : [];
    const infoCards = rawInfoCards
      .filter((c) => c?.title && (!c.url || /^https?:\/\//i.test(c.url)) && (!c.imageUrl || /^https?:\/\//i.test(c.imageUrl)))
      .slice(0, 3);

    // Determine final media items to show
    const showMedia = Boolean(wantsImages || ansRes.parsed.includeMedia);
    const finalMedia = showMedia ? mergedMedia.slice(0, 4) : [];

    return new Response(
      JSON.stringify({
        answer: String(ansRes.parsed.answer || "").trim(),
        matchedPaperIds,
        externalPapers,
        memberCards,
        mediaItems: finalMedia,
        suggestedLinks,
        infoCards,
        authorStats: authorStats.slice(0, 2),
        webSources: [],
        model: ansRes.model,
        followUpQuestions: Array.isArray(ansRes.parsed.followUpQuestions) ? ansRes.parsed.followUpQuestions.slice(0, 3) : [],
      }),
      { status: 200, headers },
    );
  } catch (err) {
    return new Response(JSON.stringify({ error: "Request failed", detail: String(err) }), { status: 500, headers });
  }
});
