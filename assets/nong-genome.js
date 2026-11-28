/* ==========================================================================
   Nong Genome (น้องจีโนม) — AI Research Assistant for The AC Lab (All Pages)
   - Uses transparent cutout mascot logo (assets/nong-genome-logo.webp / .png)
   - Grounded strictly in The AC Lab's real publication records (Zero Hallucination)
   - Connects securely to Gemini via Supabase Edge Function (nong-genome)
   - Works across ALL pages: inline ask bar on Publications + floating assistant everywhere
   ========================================================================== */
(() => {
  'use strict';
  if (window.__ACLAB_SSG) return;
  if (window.__ACLAB_NONG_GENOME_MOUNTED) return;
  window.__ACLAB_NONG_GENOME_MOUNTED = true;

  // Automatically resolve root base URL from this script's own src (.../assets/nong-genome.js)
  const scriptSrc = document.currentScript?.src || document.querySelector('script[src*="nong-genome.js"]')?.src || '';
  let rootURL;
  try {
    rootURL = scriptSrc ? new URL('../', scriptSrc).href : new URL('./', document.baseURI).href;
  } catch (_) {
    rootURL = './';
  }
  const assetURL = rel => {
    try { return new URL(rel, rootURL).href; }
    catch (_) { return rel; }
  };

  const DEFAULT_CONFIG = {
    name: { th: 'น้องจีโนม', en: 'Nong Genome' },
    logo: assetURL('assets/nong-genome-logo-128.png'),
    logoLarge: assetURL('assets/nong-genome-logo.webp'),
    fallbackLogo: assetURL('assets/nong-genome-logo.png'),
    endpoint: window.ACLabSupabase?.url
      ? window.ACLabSupabase.url.replace(/\/$/, '') + '/functions/v1/nong-genome'
      : '',
    anonKey: window.ACLabSupabase?.key || '',
    timeoutMs: 18000,
  };

  const cfg = { ...DEFAULT_CONFIG, ...(window.ACLabNongGenomeConfig || {}) };

  const COPY = {
    th: {
      name: 'น้องจีโนม',
      badge: 'AI ผู้ช่วยวิจัย · Gemini',
      sub: 'ถามหางานวิจัย เปเปอร์ สารสำคัญ พืช หรือชื่อผู้แต่งของ The AC Lab ได้เลย',
      placeholder: 'ถามน้องจีโนม เช่น มีเปเปอร์เรื่องมะเร็ง หรือจีโนมพลาสติดไหม?',
      askBtn: 'ถามน้องจีโนม',
      fabSub: 'AI ค้นหาวิจัยแล็บ',
      drawerSub: 'ผู้ช่วย AI ค้นหางานวิจัย · The AC Lab',
      modeGemini: 'เชื่อมต่อ Gemini AI แล้ว',
      modeLocal: 'โหมดค้นหาคลังแล็บอัตโนมัติ',
      papersCount: n => `ฐานข้อมูลเปเปอร์ ${n} เรื่อง`,
      clear: 'ล้างบทสนทนา',
      close: 'ปิดหน้าต่าง',
      greeting: n =>
        `สวัสดีครับ! ผมชื่อ "น้องจีโนม" ผู้ช่วยค้นหางานวิจัยของ The AC Lab\nตอนนี้ผมมีข้อมูลเปเปอร์ของแล็บทั้งหมด ${n} เรื่อง สามารถถามเรื่องชื่อพืช สารสำคัญ ปีตีพิมพ์ หรือชื่อผู้วิจัยได้เลยครับ`,
      jumpBtn: 'ดูเปเปอร์นี้',
      doiBtn: 'เปิด DOI ↗',
      pdfBtn: 'PDF ↗',
      copyCite: 'คัดลอกอ้างอิง APA',
      copied: 'คัดลอกแล้ว ✓',
      localFound: (n, q) => `น้องจีโนมพบงานวิจัยของ The AC Lab ที่เกี่ยวข้องกับ "${q}" จำนวน ${n} เรื่องครับ:`,
      localNone: q =>
        `ยังไม่พบเปเปอร์ที่ตรงกับ "${q}" โดยตรงในคลังของ The AC Lab ครับ แต่น้องจีโนมขอแนะนำผลงานล่าสุดของแล็บให้ลองดูแทนนะครับ:`,
      quickPrompts: [
        'เปเปอร์ล่าสุดปี 2025–2026 มีเรื่องอะไรบ้าง?',
        'มีงานวิจัยเกี่ยวกับเซลล์มะเร็งหรือภูมิคุ้มกันไหม?',
        'สรุปงานวิจัยด้านจีโนมพลาสติดของแล็บ',
        'งานวิจัยเกี่ยวกับ Resveratrol และสารสกัดพืช',
      ],
    },
    en: {
      name: 'Nong Genome',
      badge: 'AI Research Guide · Gemini',
      sub: 'Ask about The AC Lab papers, plant species, compounds, methods or authors.',
      placeholder: 'Ask Nong Genome, e.g. Any papers on cancer cells or plastid genomes?',
      askBtn: 'Ask AI',
      fabSub: 'AI Paper Assistant',
      drawerSub: 'AI Research Assistant · The AC Lab',
      modeGemini: 'Connected to Gemini AI',
      modeLocal: 'Smart Lab Catalog Mode',
      papersCount: n => `${n} lab papers indexed`,
      clear: 'Clear chat',
      close: 'Close',
      greeting: n =>
        `Hi! I'm Nong Genome, The AC Lab's AI research guide.\nI currently index ${n} publications from our lab. Ask me about plant species, bioactive compounds, methods, years or authors!`,
      jumpBtn: 'View paper',
      doiBtn: 'DOI ↗',
      pdfBtn: 'PDF ↗',
      copyCite: 'Copy APA citation',
      copied: 'Copied ✓',
      localFound: (n, q) => `I found ${n} AC Lab publication${n > 1 ? 's' : ''} matching "${q}":`,
      localNone: q =>
        `I couldn't find an exact match for "${q}" in our current catalog. Here are the lab's latest publications instead:`,
      quickPrompts: [
        'What are the latest 2025–2026 publications?',
        'Which papers study cancer cells or immunity?',
        'Summarize the lab’s plastid genome studies',
        'Papers on Resveratrol and plant extracts',
      ],
    },
  };

  const SYNONYMS = [
    ['มะเร็ง', 'cancer', 'prostate', 'tumor', 'anticancer'],
    ['ภูมิคุ้มกัน', 'immunity', 'immune', 'boost', 'cyp450'],
    ['จีโนม', 'พลาสติด', 'ดีเอ็นเอ', 'genome', 'plastid', 'plastome', 'dna', 'genomics', 'genetic'],
    ['มะเขือ', 'มะเขือขน', 'solanum', 'eggplant', 'lasiocarpum'],
    ['เสลดพังพอน', 'อังกาบ', 'barleria', 'barlerin', 'verbascoside'],
    ['ติ้ว', 'เรสเวอราทรอล', 'cratoxylum', 'resveratrol'],
    ['ยอ', 'ลูกยอ', 'คอลลาเจน', 'morinda', 'noni', 'collagen', 'fibroblast', 'qrt-pcr'],
    ['เอนไซม์', 'ไขมัน', 'ตับอ่อน', 'enzyme', 'lipase', 'cholesterol', 'esterase', 'pancreatic'],
    ['พฤกษเคมี', 'สารสกัด', 'phytochemistry', 'extract', 'compound', 'natural'],
    ['เซลล์', 'ยีน', 'cell', 'gene', 'molecular', 'cell-biology'],
    ['อรุณรัตน์', 'อ.อรุณรัตน์', 'ศ.อรุณรัตน์', 'arunrat', 'chaveerach'],
    ['รุ่งลาวัลย์', 'runglawan', 'sudmoon'],
    ['ธวัดชัย', 'tawatchai', 'tanee'],
    ['สานิตย์', 'sanit', 'kaewdaungdee'],
    ['ล่าสุด', 'ใหม่', 'latest', 'recent', 'newest', '2026', '2025'],
  ];

  // Built-in minimal seed so Nong Genome works even on file:// pages without fetch
  const SEED_PAPERS = [
    {
      id: 'hairy-fruited-eggplant-2026',
      title: 'Intraspecific genetic variation of the hairy-fruited eggplant (Solanum lasiocarpum Dunal.) based on plastid genome sequences',
      authors: ['Rebecca Jia Yiin Ng', 'Sanit Kaewdaungdee', 'Yangyang Liu', 'Arunrat Chaveerach', 'Xue Jing Wong', 'Chuan Guo', 'Douglas Sie Nguong Law', 'Shiou Yih Lee'],
      journal: 'Scientific Reports', year: 2026, doi: '10.1038/s41598-025-33167-4',
      pdf: 'https://www.nature.com/articles/s41598-025-33167-4.pdf', topics: ['genomics'],
      summary: {
        th: 'เปรียบเทียบจีโนมพลาสติดของมะเขือขนจากหลายแหล่งตัวอย่าง เพื่ออธิบายความแปรผันภายในชนิดและสำรวจตำแหน่งดีเอ็นเอที่ใช้แยกความแตกต่างระหว่างตัวอย่าง',
        en: 'Compares plastid genomes from different accessions of hairy-fruited eggplant to characterize variation within the species and identify informative sequence regions.'
      }
    },
    {
      id: 'barleria-bioactivity-2025',
      title: 'Barleria extracts containing barlerin and verbascoside boost immunity and regulate CYP450 gene in prostate cancer',
      authors: ['Sanit Kaewdaungdee', 'Zi Wei Sham', 'Hao Xuan Ho', 'Shiou Yih Lee', 'Tawatchai Tanee', 'Yannick D Benoit', 'Thomas Liehr', 'Sakda Daduang', 'Runglawan Sudmoon', 'Arunrat Chaveerach'],
      journal: 'Scientific Reports', year: 2025, doi: '10.1038/s41598-025-07397-5',
      pdf: 'https://www.nature.com/articles/s41598-025-07397-5.pdf', topics: ['phytochemistry', 'cell-biology'],
      summary: {
        th: 'ศึกษาสารสกัดจากพืชสกุล Barleria ที่มี barlerin และ verbascoside และติดตามตัวชี้วัดด้านภูมิคุ้มกันกับการแสดงออกของยีน CYP450 ในระบบทดลอง',
        en: 'Examines Barleria extracts containing barlerin and verbascoside and measures immune responses and CYP450 expression in experimental models.'
      }
    },
    {
      id: 'cratoxylum-resveratrol-2024',
      title: 'A New Source and Large Quantity of Resveratrol in Cratoxylum Species and Their Activities on Normal Human and Cancer Cells',
      authors: ['Sanit Kaewdaungdee', 'Tankun Banlue', 'Napatsakon Youngsanbhu', 'Mallika Naeklang', 'Shiou Yih Lee', 'Arnold Ang', 'Runglawan Sudmoon', 'Tawatchai Tanee', 'Sakda Daduang', 'Arunrat Chaveerach'],
      journal: 'Biology', year: 2024, doi: '10.3390/biology13060402', pdf: '', topics: ['phytochemistry', 'cell-biology'],
      summary: {
        th: 'วิเคราะห์สารจากพืชสกุล Cratoxylum รวมถึงเรสเวอราทรอล และเปรียบเทียบการตอบสนองต่อสารสกัดระหว่างเซลล์มะเร็งกับเซลล์เม็ดเลือดขาวปกติในห้องปฏิบัติการ',
        en: 'Profiles compounds including resveratrol in Cratoxylum and compares the effects of the extracts on cancer cell lines and normal human peripheral blood mononuclear cells.'
      }
    },
    {
      id: 'morinda-collagen-2023',
      title: 'Investigation of Morinda citrifolia Activity Related Collagen Type II Synthesis Through Gene Expression',
      authors: ['Unchaleeporn Ameamsri', 'Runglawan Sudmoon', 'Warin Wonok', 'Sanit Kaewdaungdee', 'Tawatchai Tanee', 'Arunrat Chaveerach'],
      journal: 'HAYATI Journal of Biosciences', year: 2023, doi: '10.4308/hjb.30.6.1194-1200',
      pdf: 'https://journal.ipb.ac.id/hayati/article/download/46623/26264', topics: ['phytochemistry', 'cell-biology'],
      summary: {
        th: 'เปรียบเทียบสารสกัดจากส่วนต่าง ๆ ของต้นยอ และใช้ qRT-PCR ติดตามการแสดงออกของยีนที่เกี่ยวข้องกับคอลลาเจนชนิดที่ 2 ในเซลล์ไฟโบรบลาสต์ของมนุษย์',
        en: 'Compares extracts from different parts of noni and uses qRT-PCR to assess type II collagen related gene expression in human dermal fibroblasts.'
      }
    },
    {
      id: 'plant-extract-enzyme-inhibition-2023',
      title: 'High inhibition efficacy of pancreatic cholesterol esterase and porcine pancreatic lipase from natural products',
      authors: ['Runglawan Sudmoon', 'Sanit Kaewdaungdee', 'Unchaleeporn Ameamsri', 'Tawatchai Tanee', 'Arunrat Chaveerach'],
      journal: 'Scientific Reports', year: 2023, doi: '10.1038/s41598-023-39150-1', pdf: '', topics: ['phytochemistry'],
      summary: {
        th: 'ศึกษาฤทธิ์การยับยั้งเอนไซม์ตับอ่อนที่เกี่ยวข้องกับการย่อยและดูดซึมไขมันจากสารสกัดพืชธรรมชาติ',
        en: 'Investigates inhibitory efficacy of natural plant extracts against pancreatic cholesterol esterase and pancreatic lipase.'
      }
    },
    {
      id: 'cratoxylum-plastomes-2022',
      title: 'Characterization of the plastid genome of Cratoxylum species (Hypericaceae) and phylogenetic implications',
      authors: ['Sanit Kaewdaungdee', 'Shiou Yih Lee', 'Runglawan Sudmoon', 'Tawatchai Tanee', 'Arunrat Chaveerach'],
      journal: 'Scientific Reports', year: 2022, doi: '', pdf: '', topics: ['genomics'],
      summary: {
        th: 'ศึกษาและวิเคราะห์โครงสร้างจีโนมพลาสติดของพืชสกุล Cratoxylum เพื่อทำความเข้าใจความสัมพันธ์เชิงวิวัฒนาการ',
        en: 'Characterizes plastid genome structure of Cratoxylum species and examines phylogenetic relationships.'
      }
    }
  ];

  const state = {
    lang: document.documentElement.lang === 'en' ? 'en' : 'th',
    papers: [...SEED_PAPERS],
    history: [],
    open: false,
    loading: false,
    mode: 'local',
  };

  const t = () => COPY[state.lang] || COPY.th;
  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  function makeAvatar(cls = 'ng-avatar', large = false) {
    const img = el('img', cls);
    img.src = large ? (cfg.logoLarge || cfg.logo) : cfg.logo;
    img.alt = t().name;
    img.decoding = 'async';
    img.addEventListener('error', () => {
      if (img.src !== cfg.fallbackLogo) img.src = cfg.fallbackLogo;
    }, { once: true });
    return img;
  }

  function readPapersFromPage() {
    try {
      const pubRaw = document.getElementById('publication-config')?.textContent;
      if (pubRaw) {
        const parsed = JSON.parse(pubRaw);
        if (Array.isArray(parsed.papers) && parsed.papers.length) {
          state.papers = parsed.papers;
          return;
        }
      }
      const snapRaw = document.getElementById('aclab-public-snapshot')?.textContent;
      if (snapRaw) {
        const snap = JSON.parse(snapRaw);
        const snapPapers = snap?.publication?.content?.papers;
        if (Array.isArray(snapPapers) && snapPapers.length) {
          state.papers = snapPapers;
        }
      }
    } catch (_) {}
  }

  function refreshFromLiveSources() {
    if (!['http:', 'https:'].includes(location.protocol)) return;
    fetch(assetURL('publication/site.json'))
      .then(r => (r.ok ? r.json() : null))
      .then(data => {
        if (Array.isArray(data?.papers) && data.papers.length) {
          state.papers = data.papers;
          updateCounts();
        }
      })
      .catch(() => {});

    if (window.ACLabData?.load) {
      window.ACLabData.load('publication')
        .then(data => {
          if (Array.isArray(data?.papers) && data.papers.length) {
            state.papers = data.papers;
            updateCounts();
          }
        })
        .catch(() => {});
    }
  }

  function formatAPA(paper) {
    const authors = Array.isArray(paper.authors) ? paper.authors.join(', ') : '';
    const yr = paper.year ? `(${paper.year}). ` : '';
    const ref = paper.reference ? `, ${paper.reference}` : '';
    const doi = paper.doi ? ` https://doi.org/${String(paper.doi).replace(/^https?:\/\/(?:dx\.)?doi\.org\//, '')}` : '';
    return `${authors} ${yr}${paper.title}. ${paper.journal || ''}${ref}.${doi}`.replace(/\s+/g, ' ').trim();
  }

  function detectReplyLang(query) {
    if (/[\u0E00-\u0E7F]/.test(query)) return 'th';
    if (/[a-zA-Z]/.test(query)) return 'en';
    return state.lang;
  }

  function localSearch(query) {
    const q = String(query || '').toLowerCase().trim();
    const rLang = detectReplyLang(query);
    const L = COPY[rLang] || COPY.th;

    // 1. Conversational & Lab Info Intents (handles natural Thai/EN questions + minor typos)
    if (/ทำอ[ะั]?พ?ไร|ทำไรได้|ช่วยอ[ะั]?พ?ไร|ช่วยไร|สามารถทำ|คือใคร|แนะนำตัว|สวัสดี|หวัดดี|ดีครับ|ดีค่ะ|what can you do|who are you|help me|\bhello\b|\bhi\b|\bhey\b/i.test(q) && !/(?:แล็บ|แลป|เเล็บ|เเลป)/i.test(q)) {
      return {
        answer: rLang === 'th'
          ? `สวัสดีครับ! ผมชื่อ "น้องจีโนม" ผู้ช่วย AI ของห้องปฏิบัติการ The AC Lab มหาวิทยาลัยขอนแก่นครับ\n\nสิ่งที่น้องจีโนมช่วยคุณได้:\n• ค้นหาและสรุปเปเปอร์วิจัยของแล็บ (ตอนนี้มี ${state.papers.length} เรื่อง) จากชื่อพืช สารสำคัญ ปีตีพิมพ์ หรือชื่อผู้วิจัย\n• เปิดลิงก์ DOI / ดาวน์โหลด PDF และคัดลอกอ้างอิงแบบ APA ได้ในคลิกเดียว\n• แนะนำข้อมูลห้องแล็บ แนวทางวิจัย 3 ด้านหลัก ทีมอาจารย์ และช่องทางติดต่อ\n\nลองกดคำถามด้านล่าง หรือพิมพ์หัวข้อที่สนใจได้เลยครับ!`
          : `Hi! I'm Nong Genome, the AI research assistant for The AC Lab at Khon Kaen University.\n\nHere's what I can help you with:\n• Search & summarize The AC Lab's publications (${state.papers.length} papers indexed) by plant species, compounds, methods, year or author\n• Open DOI / PDF links and copy APA citations in one click\n• Share lab info, our 3 research areas, faculty team and contact details\n\nTry one of the questions below or ask me anything!`,
        matchedPaperIds: [],
        followUpQuestions: L.quickPrompts.slice(0, 3),
        source: 'local',
      };
    }

    if (/ติดต่อ|ที่อยู่|อยู่ไหน|อยู่ที|อีเมล|email|contact|address|location|campus|sc\.?03/i.test(q)) {
      return {
        answer: rLang === 'th'
          ? 'ติดต่อ The AC Lab ได้ที่:\n• อีเมล: raccha@kku.ac.th\n• ที่อยู่: ห้อง 3124 ชั้น 1 อาคาร SC.03 คณะวิทยาศาสตร์ มหาวิทยาลัยขอนแก่น จ.ขอนแก่น 40002\n\nหากสนใจร่วมวิจัย ฝึกงาน หรือสอบถามเรื่องเปเปอร์ สามารถส่งอีเมลติดต่อห้องแล็บได้เลยครับ'
          : 'You can reach The AC Lab at:\n• Email: raccha@kku.ac.th\n• Location: Room 3124, 1st Floor, SC.03 Building, Faculty of Science, Khon Kaen University, Khon Kaen 40002, Thailand.',
        matchedPaperIds: [],
        followUpQuestions: rLang === 'th'
          ? ['ทีมอาจารย์ของแล็บมีใครบ้าง?', 'เปเปอร์ล่าสุดปี 2025–2026 มีเรื่องอะไรบ้าง?']
          : ['Who leads The AC Lab?', 'What are the latest 2025–2026 publications?'],
        source: 'local',
      };
    }

    if (/หัวหน้าแล็บ|หัวหน้าทีม|อาจารย์.*ใคร|ทีมวิจัย|สมาชิก|who leads|principal investigator|\bteam\b|faculty/i.test(q)) {
      return {
        answer: rLang === 'th'
          ? 'คณาจารย์หัวหน้าทีมวิจัย (Principal Investigators) ของ The AC Lab ได้แก่:\n1. ศ. ดร. อรุณรัตน์ ฉวีราช (Lead PI · สาขาชีววิทยา คณะวิทยาศาสตร์ มข.)\n2. รศ. ดร. ธวัดชัย ธานี (คณะสิ่งแวดล้อมและทรัพยากรศาสตร์ มมส.)\n3. ผศ. ดร. รุ่งลาวัลย์ สุดมูล (คณะนิติศาสตร์ มข.)\n\nพร้อมเครือข่ายคณาจารย์ผู้ร่วมวิจัยทั้งในไทย แคนาดา และมาเลเซีย สามารถดูอันดับและรายละเอียดเต็มได้ที่หน้า The Team ครับ'
          : 'The AC Lab is led by Principal Investigators:\n1. Prof. Dr. Arunrat Chaveerach (Lead PI · Faculty of Science, KKU)\n2. Assoc. Prof. Dr. Tawatchai Tanee (Mahasarakham University)\n3. Asst. Prof. Dr. Runglawan Sudmoon (Khon Kaen University)\n\nAlongside national and international collaborators in Canada and Malaysia — explore the full ranked directory on The Team page.',
        matchedPaperIds: state.papers.slice(0, 2).map(p => p.id),
        followUpQuestions: L.quickPrompts.slice(0, 2),
        source: 'local',
      };
    }

    if (/เกี่ยวกับ(?:แล็บ|แลป|เเล็บ|เเลป)|(?:แล็บ|แลป|เเล็บ|เเลป).*ทำ|วิจัยด้านไหน|ทำวิจัย|about the lab|what does.*lab do|research area/i.test(q)) {
      return {
        answer: rLang === 'th'
          ? 'The AC Lab (คณะวิทยาศาสตร์ มหาวิทยาลัยขอนแก่น) ดำเนินงานวิจัยเชื่อมโยง 3 ศาสตร์หลักครับ:\n1. จีโนมิกส์พืช (Plant Genomics) — จีโนมคลอโรพลาสต์ เครื่องหมายพันธุกรรม และวิวัฒนาการ\n2. พฤกษเคมี (Phytochemistry) — สารสกัดและสารออกฤทธิ์จากพืชธรรมชาติ\n3. ชีวการแพทย์ (Biomedical Research) — ฤทธิ์ทางชีวภาพ ความเป็นพิษ และกลไกระดับเซลล์/ยีน'
          : 'The AC Lab at Khon Kaen University connects three core research areas:\n1. Plant Genomics — chloroplast genomes, DNA markers & phylogenetics\n2. Phytochemistry — plant-derived natural compounds & chemical profiling\n3. Biomedical Research — bioactivity, toxicity testing & molecular mechanisms.',
        matchedPaperIds: state.papers.slice(0, 3).map(p => p.id),
        followUpQuestions: L.quickPrompts.slice(1, 3),
        source: 'local',
      };
    }

    if (/ทั้งหมด|กี่เรื่อง|มีเปเปอร์อะไรบ้าง|รายชื่อเปเปอร์|all papers|list.*papers|how many papers/i.test(q)) {
      const sorted = [...state.papers].sort((a, b) => (Number(b.year) || 0) - (Number(a.year) || 0));
      return {
        answer: rLang === 'th'
          ? `ตอนนี้ในคลังข้อมูลของ The AC Lab มีผลงานวิจัยทั้งหมด ${sorted.length} เรื่อง (ปี 2022–2026) น้องจีโนมคัดมาให้ดูทั้งหมดด้านล่างนี้ครับ:`
          : `The AC Lab currently has ${sorted.length} indexed publications (2022–2026). Here they are:`,
        matchedPaperIds: sorted.map(p => p.id),
        followUpQuestions: L.quickPrompts.slice(1, 3),
        source: 'local',
      };
    }

    // 2. Research Paper Keyword + Bilingual Synonym Search
    const expanded = new Set(q.split(/[\s,?.!–-]+/).filter(w => w.length >= 2));
    for (const group of SYNONYMS) {
      if (group.some(term => q.includes(term))) {
        group.forEach(term => expanded.add(term));
      }
    }

    const wantLatest = /ล่าสุด|ใหม่|latest|recent|newest/i.test(q);
    const scored = state.papers.map(paper => {
      const hay = [
        paper.title,
        (paper.authors || []).join(' '),
        paper.journal,
        String(paper.year || ''),
        paper.doi,
        (paper.topics || []).join(' '),
        paper.summary?.th,
        paper.summary?.en,
      ].join(' ').toLowerCase();

      let score = 0;
      if (q && hay.includes(q)) score += 12;
      for (const token of expanded) {
        if (hay.includes(token)) score += token.length >= 4 ? 4 : 2;
      }
      if (wantLatest && Number(paper.year) >= 2025) score += 8;
      return { paper, score };
    });

    const matches = scored
      .filter(x => x.score > 0)
      .sort((a, b) => b.score - a.score || (Number(b.paper.year) || 0) - (Number(a.paper.year) || 0))
      .slice(0, 4)
      .map(x => x.paper);

    if (matches.length) {
      return {
        answer: L.localFound(matches.length, query),
        matchedPaperIds: matches.map(p => p.id),
        followUpQuestions: [],
        source: 'local',
      };
    }

    const latest = [...state.papers]
      .sort((a, b) => (Number(b.year) || 0) - (Number(a.year) || 0))
      .slice(0, 2);

    return {
      answer: L.localNone(query),
      matchedPaperIds: latest.map(p => p.id),
      followUpQuestions: L.quickPrompts.slice(0, 2),
      source: 'local',
    };
  }

  async function askNongGenome(question) {
    if (!cfg.endpoint) return localSearch(question);

    const compactCatalog = state.papers.map(p => ({
      id: p.id,
      title: p.title,
      authors: p.authors,
      journal: p.journal,
      year: p.year,
      doi: p.doi,
      topics: p.topics,
      summary_th: p.summary?.th || '',
      summary_en: p.summary?.en || '',
    }));

    const headers = { 'Content-Type': 'application/json' };
    if (cfg.anonKey) {
      headers.apikey = cfg.anonKey;
      if (cfg.anonKey.startsWith('eyJ')) headers.Authorization = 'Bearer ' + cfg.anonKey;
    }

    try {
      const res = await fetch(cfg.endpoint, {
        method: 'POST',
        headers,
        signal: AbortSignal.timeout(cfg.timeoutMs),
        body: JSON.stringify({
          question,
          language: detectReplyLang(question),
          history: state.history.slice(-6),
          catalog: compactCatalog,
        }),
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      if (!data || typeof data.answer !== 'string') throw new Error('Invalid AI payload');
      state.mode = 'gemini';
      updateModeBadge();
      return {
        answer: data.answer,
        matchedPaperIds: Array.isArray(data.matchedPaperIds) ? data.matchedPaperIds : [],
        followUpQuestions: Array.isArray(data.followUpQuestions) ? data.followUpQuestions.slice(0, 3) : [],
        source: 'gemini',
      };
    } catch (_) {
      return localSearch(question);
    }
  }

  function jumpToPaper(paperId) {
    closeDrawer();
    const resetBtn = document.getElementById('paper-reset');
    let target = document.getElementById('paper-' + paperId);
    if (!target && resetBtn && !resetBtn.hidden) {
      resetBtn.click();
      target = document.getElementById('paper-' + paperId);
    }
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      target.classList.remove('ng-paper-highlight');
      void target.offsetWidth;
      target.classList.add('ng-paper-highlight');
      return;
    }
    // On non-publication pages, navigate straight to the publications page & paper anchor
    const dest = assetURL((state.lang === 'th' ? 'th/publications/' : 'en/publications/') + '#paper-' + paperId);
    location.assign(dest);
  }

  function buildPaperCard(paper) {
    const card = el('div', 'ng-paper-card');
    const meta = el('div', 'ng-paper-meta');
    if (paper.year) meta.append(el('span', 'ng-paper-year', String(paper.year)));
    if (paper.journal) meta.append(el('span', '', paper.journal));
    card.append(meta, el('div', 'ng-paper-title', paper.title));

    const summary = paper.summary?.[state.lang] || paper.summary?.en || paper.summary?.th || '';
    if (summary) card.append(el('div', 'ng-paper-summary', summary));

    const actions = el('div', 'ng-paper-actions');
    const jump = el('button', 'ng-paper-btn is-primary', t().jumpBtn);
    jump.type = 'button';
    jump.addEventListener('click', () => jumpToPaper(paper.id));
    actions.append(jump);

    if (paper.doi) {
      const doi = el('a', 'ng-paper-btn', t().doiBtn);
      doi.href = 'https://doi.org/' + String(paper.doi).replace(/^https?:\/\/(?:dx\.)?doi\.org\//, '');
      doi.target = '_blank';
      doi.rel = 'noopener noreferrer';
      actions.append(doi);
    }
    if (paper.pdf) {
      const pdf = el('a', 'ng-paper-btn', t().pdfBtn);
      pdf.href = paper.pdf;
      pdf.target = '_blank';
      pdf.rel = 'noopener noreferrer';
      actions.append(pdf);
    }

    const cite = el('button', 'ng-paper-btn', t().copyCite);
    cite.type = 'button';
    cite.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(formatAPA(paper));
        cite.textContent = t().copied;
        setTimeout(() => { cite.textContent = t().copyCite; }, 1800);
      } catch (_) {}
    });
    actions.append(cite);

    card.append(actions);
    return card;
  }

  let inlineBar, inlineInput, chipsWrap, fab, backdrop, drawer, msgList, composerInput, sendBtn, modeDot, modeLabel, countLabel;

  function appendMessage(role, text, extra = {}) {
    const row = el('div', 'ng-msg ' + (role === 'user' ? 'is-user' : 'is-bot'));
    if (role === 'bot') row.append(makeAvatar('ng-msg-avatar'));

    const bubble = el('div', 'ng-bubble');
    if (extra.typing) {
      const dots = el('div', 'ng-typing');
      dots.append(el('span'), el('span'), el('span'));
      bubble.append(dots);
    } else {
      bubble.append(document.createTextNode(text));
    }

    if (Array.isArray(extra.matchedPaperIds) && extra.matchedPaperIds.length) {
      const list = el('div', 'ng-paper-list');
      const seen = new Set();
      for (const id of extra.matchedPaperIds) {
        if (seen.has(id)) continue;
        const paper = state.papers.find(p => p.id === id);
        if (paper) {
          seen.add(id);
          list.append(buildPaperCard(paper));
        }
      }
      if (list.children.length) bubble.append(list);
    }

    if (Array.isArray(extra.followUpQuestions) && extra.followUpQuestions.length) {
      const fwrap = el('div', 'ng-followups');
      for (const q of extra.followUpQuestions) {
        const b = el('button', 'ng-followup-btn', q);
        b.type = 'button';
        b.addEventListener('click', () => submitQuestion(q));
        fwrap.append(b);
      }
      bubble.append(fwrap);
    }

    row.append(bubble);
    msgList.append(row);
    msgList.scrollTop = msgList.scrollHeight;
    return row;
  }

  function resetConversation() {
    state.history = [];
    msgList.replaceChildren();
    appendMessage('bot', t().greeting(state.papers.length), {
      followUpQuestions: t().quickPrompts.slice(0, 3),
    });
  }

  async function submitQuestion(raw) {
    const question = String(raw || '').trim();
    if (!question || state.loading) return;
    openDrawer();
    state.loading = true;
    sendBtn.disabled = true;
    composerInput.value = '';
    if (inlineInput) inlineInput.value = '';

    appendMessage('user', question);
    state.history.push({ role: 'user', text: question });
    const typingRow = appendMessage('bot', '', { typing: true });

    const reply = await askNongGenome(question);
    typingRow.remove();
    appendMessage('bot', reply.answer, {
      matchedPaperIds: reply.matchedPaperIds,
      followUpQuestions: reply.followUpQuestions,
    });
    state.history.push({ role: 'model', text: reply.answer });

    state.loading = false;
    sendBtn.disabled = false;
    composerInput.focus();
  }

  function openDrawer() {
    state.open = true;
    backdrop.classList.add('is-open');
    drawer.classList.add('is-open');
    drawer.setAttribute('aria-hidden', 'false');
    if (!msgList.children.length) resetConversation();
    setTimeout(() => composerInput.focus(), 200);
  }

  function closeDrawer() {
    state.open = false;
    backdrop.classList.remove('is-open');
    drawer.classList.remove('is-open');
    drawer.setAttribute('aria-hidden', 'true');
  }

  function updateModeBadge() {
    if (!modeDot || !modeLabel) return;
    const isGemini = state.mode === 'gemini';
    modeDot.classList.toggle('is-local', !isGemini);
    modeLabel.textContent = isGemini ? t().modeGemini : t().modeLocal;
  }

  function updateCounts() {
    if (countLabel) countLabel.textContent = t().papersCount(state.papers.length);
  }

  function syncLanguageUI() {
    state.lang = document.documentElement.lang === 'en' ? 'en' : 'th';
    const c = t();
    if (inlineBar) {
      inlineBar.querySelector('.ng-name').textContent = c.name;
      inlineBar.querySelector('.ng-pill-text').textContent = c.badge;
      inlineBar.querySelector('.ng-sub').textContent = c.sub;
      inlineInput.placeholder = c.placeholder;
      inlineBar.querySelector('.ng-ask-btn span').textContent = c.askBtn;
      chipsWrap.replaceChildren();
      for (const prompt of c.quickPrompts) {
        const chip = el('button', 'ng-chip', prompt);
        chip.type = 'button';
        chip.addEventListener('click', () => submitQuestion(prompt));
        chipsWrap.append(chip);
      }
    }
    if (fab) {
      fab.querySelector('strong').textContent = c.name;
      fab.querySelector('small').textContent = c.fabSub;
      fab.setAttribute('aria-label', c.name + ' — ' + c.fabSub);
    }
    if (drawer) {
      drawer.querySelector('.ng-drawer-head .ng-name').textContent = c.name;
      drawer.querySelector('.ng-drawer-head .ng-sub').textContent = c.drawerSub;
      composerInput.placeholder = c.placeholder;
      updateModeBadge();
      updateCounts();
    }
  }

  function mountUI() {
    // 1. Inline AI Research Bar inside Publications page
    const filters = document.getElementById('paper-filters');
    if (filters && !document.getElementById('nong-genome-bar')) {
      inlineBar = el('section', 'ng-inline-bar');
      inlineBar.id = 'nong-genome-bar';
      inlineBar.setAttribute('aria-label', t().name);

      const top = el('div', 'ng-inline-top');
      const idBox = el('div', 'ng-identity');
      const copy = el('div', 'ng-identity-copy');
      const nameRow = el('div', 'ng-name-row');
      const pill = el('span', 'ng-pill');
      pill.append(el('span', 'ng-pill-dot'), el('span', 'ng-pill-text', t().badge));
      nameRow.append(el('span', 'ng-name', t().name), pill);
      copy.append(nameRow, el('span', 'ng-sub', t().sub));
      idBox.append(makeAvatar('ng-avatar', true), copy);
      top.append(idBox);

      const form = el('form', 'ng-inline-form');
      inlineInput = el('input', 'ng-inline-input');
      inlineInput.type = 'search';
      inlineInput.autocomplete = 'off';
      const askBtn = el('button', 'ng-ask-btn');
      askBtn.type = 'submit';
      askBtn.innerHTML = '<span></span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
      form.append(inlineInput, askBtn);
      form.addEventListener('submit', e => {
        e.preventDefault();
        if (inlineInput.value.trim()) submitQuestion(inlineInput.value);
        else openDrawer();
      });

      chipsWrap = el('div', 'ng-chips');
      inlineBar.append(top, form, chipsWrap);
      filters.parentNode.insertBefore(inlineBar, filters);
    }

    // 2. Floating Launcher Button (available across all AC Lab pages)
    fab = el('button', 'ng-fab');
    fab.type = 'button';
    fab.id = 'nong-genome-fab';
    const fabText = el('span', 'ng-fab-text');
    fabText.append(el('strong', '', t().name), el('small', '', t().fabSub));
    fab.append(makeAvatar('ng-avatar'), fabText);
    fab.addEventListener('click', () => (state.open ? closeDrawer() : openDrawer()));

    // 3. Slide-over Chat Drawer
    backdrop = el('div', 'ng-backdrop');
    backdrop.addEventListener('click', closeDrawer);

    drawer = el('aside', 'ng-drawer');
    drawer.id = 'nong-genome-drawer';
    drawer.setAttribute('role', 'dialog');
    drawer.setAttribute('aria-modal', 'true');
    drawer.setAttribute('aria-hidden', 'true');

    const head = el('div', 'ng-drawer-head');
    const headId = el('div', 'ng-identity');
    const headCopy = el('div', 'ng-identity-copy');
    headCopy.append(el('span', 'ng-name', t().name), el('span', 'ng-sub', t().drawerSub));
    headId.append(makeAvatar('ng-avatar', true), headCopy);

    const headActions = el('div', 'ng-head-actions');
    const clearBtn = el('button', 'ng-icon-btn');
    clearBtn.type = 'button';
    clearBtn.title = t().clear;
    clearBtn.setAttribute('aria-label', t().clear);
    clearBtn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>';
    clearBtn.addEventListener('click', resetConversation);

    const closeBtn = el('button', 'ng-icon-btn');
    closeBtn.type = 'button';
    closeBtn.title = t().close;
    closeBtn.setAttribute('aria-label', t().close);
    closeBtn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>';
    closeBtn.addEventListener('click', closeDrawer);

    headActions.append(clearBtn, closeBtn);
    head.append(headId, headActions);

    const modeBar = el('div', 'ng-mode-bar');
    const modeStatus = el('span', 'ng-mode-status');
    modeDot = el('span', 'ng-mode-dot is-local');
    modeLabel = el('span', '', t().modeLocal);
    modeStatus.append(modeDot, modeLabel);
    countLabel = el('span', '', t().papersCount(state.papers.length));
    modeBar.append(modeStatus, countLabel);

    msgList = el('div', 'ng-messages');
    msgList.setAttribute('aria-live', 'polite');

    const composer = el('div', 'ng-composer');
    const cForm = el('form', 'ng-composer-form');
    composerInput = el('input', 'ng-composer-input');
    composerInput.type = 'text';
    composerInput.autocomplete = 'off';
    sendBtn = el('button', 'ng-send-btn');
    sendBtn.type = 'submit';
    sendBtn.setAttribute('aria-label', 'Send');
    sendBtn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
    cForm.append(composerInput, sendBtn);
    cForm.addEventListener('submit', e => {
      e.preventDefault();
      submitQuestion(composerInput.value);
    });
    composer.append(cForm);

    drawer.append(head, modeBar, msgList, composer);
    document.body.append(fab, backdrop, drawer);

    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && state.open) closeDrawer();
    });

    new MutationObserver(() => {
      const next = document.documentElement.lang === 'en' ? 'en' : 'th';
      if (next !== state.lang) syncLanguageUI();
    }).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });

    syncLanguageUI();
  }

  function init() {
    readPapersFromPage();
    mountUI();
    refreshFromLiveSources();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }

  window.ACLabNongGenome = {
    open: openDrawer,
    close: closeDrawer,
    ask: submitQuestion,
    setLogo(url) {
      cfg.logo = url;
      cfg.logoLarge = url;
      document.querySelectorAll('.ng-avatar, .ng-msg-avatar').forEach(img => { img.src = url; });
    },
  };
})();
