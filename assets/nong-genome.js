/* ==========================================================================
   Nong Genome (น้อง Genome) — Free-Form AI & Live Lab-Member Research Search
   - Pulls ALL lab researchers' names dynamically (team/site.json + CMS)
   - Searches REAL publications & DOIs live via OpenAlex + Crossref + Lab Catalog
   - Connects securely to Gemini via Supabase Edge Function (nong-genome)
   - Uses transparent cutout mascot logo (assets/nong-genome-logo-128.png / .webp)
   ========================================================================== */
(() => {
  'use strict';
  if (window.__ACLAB_SSG) return;
  if (window.__ACLAB_NONG_GENOME_MOUNTED) return;
  window.__ACLAB_NONG_GENOME_MOUNTED = true;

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
    name: { th: 'น้อง Genome', en: 'Nong Genome' },
    logo: assetURL('assets/nong-genome-logo-128.png'),
    logoLarge: assetURL('assets/nong-genome-logo.webp'),
    fallbackLogo: assetURL('assets/nong-genome-logo.png'),
    endpoint: window.ACLabSupabase?.url
      ? window.ACLabSupabase.url.replace(/\/$/, '') + '/functions/v1/nong-genome-'
      : 'https://nmzwvxdegtfartbhoixx.supabase.co/functions/v1/nong-genome-',
    anonKey: window.ACLabSupabase?.key || '',
    timeoutMs: 22000,
  };

  const cfg = { ...DEFAULT_CONFIG, ...(window.ACLabNongGenomeConfig || {}) };

  // Core AC Lab researchers seed (automatically merged with team/site.json & live CMS!)
  const SEED_MEMBERS = [
    {
      id: 'arunrat', group: 'pi', en: 'Arunrat Chaveerach', th: 'อรุณรัตน์ ฉวีราช',
      academicTitle: { en: 'Professor, Ph.D.', th: 'ศาสตราจารย์ ดร.' },
      position: { en: 'Principal Investigator', th: 'หัวหน้าทีมวิจัย' },
      affiliation: { en: 'Department of Biology, Faculty of Science, Khon Kaen University', th: 'สาขาวิชาชีววิทยา คณะวิทยาศาสตร์ มหาวิทยาลัยขอนแก่น' },
      expertise: { en: ['Molecular systematics', 'Phytochemistry', 'Toxicity testing', 'Green nanotech'], th: ['อนุกรมวิธานเชิงโมเลกุล', 'พฤกษเคมี', 'การทดสอบความเป็นพิษ', 'นาโนเทคโนโลยีสีเขียว'] },
      email: 'raccha@kku.ac.th', photo: assetURL('team/profiles/arunrat.jpg'),
      aliases: ['อรุณรัตน์', 'ฉวีราช', 'อ.อรุณรัตน์', 'ศ.อรุณรัตน์', 'chaveerach', 'arunrat']
    },
    {
      id: 'tawatchai', group: 'pi', en: 'Tawatchai Tanee', th: 'ธวัดชัย ธานี',
      academicTitle: { en: 'Associate Professor, Ph.D.', th: 'รองศาสตราจารย์ ดร.' },
      position: { en: 'Principal Investigator', th: 'นักวิจัยหลัก' },
      affiliation: { en: 'Faculty of Environment and Resource Studies, Mahasarakham University', th: 'คณะสิ่งแวดล้อมและทรัพยากรศาสตร์ มหาวิทยาลัยมหาสารคาม' },
      aliases: ['ธวัดชัย', 'ธานี', 'อ.ธวัดชัย', 'รศ.ธวัดชัย', 'tanee', 'tawatchai']
    },
    {
      id: 'runglawan', group: 'pi', en: 'Runglawan Sudmoon', th: 'รุ่งลาวัลย์ สุดมูล',
      academicTitle: { en: 'Assistant Professor, Ph.D.', th: 'ผู้ช่วยศาสตราจารย์ ดร.' },
      position: { en: 'Principal Investigator', th: 'นักวิจัยหลัก' },
      affiliation: { en: 'Faculty of Law, Khon Kaen University', th: 'คณะนิติศาสตร์ มหาวิทยาลัยขอนแก่น' },
      photo: assetURL('team/profiles/runglawan.jpg'),
      aliases: ['รุ่งลาวัลย์', 'สุดมูล', 'อ.รุ่งลาวัลย์', 'ผศ.รุ่งลาวัลย์', 'sudmoon', 'runglawan']
    },
    {
      id: 'sanit', group: 'collaboration', en: 'Sanit Kaewdaungdee', th: 'สานิตย์ แก้วดวงดี',
      academicTitle: { en: 'Ph.D.', th: 'ดร.' },
      position: { en: 'Researcher', th: 'นักวิจัย' },
      affiliation: { en: 'Department of Biology, Faculty of Science, Khon Kaen University', th: 'สาขาวิชาชีววิทยา คณะวิทยาศาสตร์ มหาวิทยาลัยขอนแก่น' },
      aliases: ['สานิตย์', 'แก้วดวงดี', 'kaewdaungdee', 'sanit']
    },
    {
      id: 'nisachon', group: 'collaboration', en: 'Nisachon Jangpromma', th: 'นิศาชล แจ้งพรมมา',
      academicTitle: { en: 'Assistant Professor, Ph.D.', th: 'ผู้ช่วยศาสตราจารย์ ดร.' },
      position: { en: 'Collaborator', th: 'นักวิจัยร่วม' },
      affiliation: { en: 'Faculty of Science, Khon Kaen University', th: 'คณะวิทยาศาสตร์ มหาวิทยาลัยขอนแก่น' },
      photo: assetURL('team/profiles/nisachon.jpg'),
      aliases: ['นิศาชล', 'แจ้งพรมมา', 'jangpromma', 'nisachon']
    },
    {
      id: 'sakda', group: 'collaboration', en: 'Sakda Daduang', th: 'ศักดา ดาดวง',
      academicTitle: { en: 'Professor, Ph.D.', th: 'ศาสตราจารย์ ดร.' },
      position: { en: 'Collaborator', th: 'นักวิจัยร่วม' },
      affiliation: { en: 'Faculty of Science, Khon Kaen University', th: 'คณะวิทยาศาสตร์ มหาวิทยาลัยขอนแก่น' },
      aliases: ['ศักดา', 'ดาดวง', 'daduang', 'sakda']
    },
    {
      id: 'yannick', group: 'collaboration', en: 'Yannick D. Benoit', th: '',
      academicTitle: { en: 'Associate Professor, Ph.D.', th: 'Associate Professor, Ph.D.' },
      position: { en: 'Collaborator', th: 'นักวิจัยร่วมนานาชาติ' },
      affiliation: { en: 'University of Ottawa, Canada', th: 'University of Ottawa, Canada' },
      photo: assetURL('team/profiles/yannick.jpg'),
      aliases: ['yannick', 'benoit']
    },
    {
      id: 'shiou-yih', group: 'collaboration', en: 'Shiou Yih Lee', th: '',
      academicTitle: { en: 'Professor, Ph.D.', th: 'Professor, Ph.D.' },
      position: { en: 'Collaborator', th: 'นักวิจัยร่วมนานาชาติ' },
      affiliation: { en: 'INTI International University, Malaysia', th: 'INTI International University, Malaysia' },
      photo: assetURL('team/profiles/shiou-yih.webp'),
      aliases: ['shiou', 'shiou yih']
    },
  ];

  // Built-in AC Lab featured papers seed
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

  // Thai -> English scientific keywords for live OpenAlex/Crossref database queries
  const TH_TO_EN_TERMS = [
    [/มะเร็งต่อมลูกหมาก/g, 'prostate cancer'],
    [/มะเร็ง/g, 'cancer'],
    [/ภูมิคุ้มกัน/g, 'immunity'],
    [/จีโนมคลอโรพลาสต์|คลอโรพลาสต์/g, 'chloroplast genome'],
    [/จีโนมพลาสติด|พลาสติด/g, 'plastid genome'],
    [/จีโนม/g, 'genome'],
    [/ดีเอ็นเอบาร์โค้ด|บาร์โค้ด/g, 'DNA barcode'],
    [/ดีเอ็นเอ/g, 'DNA'],
    [/วิวัฒนาการ|อนุกรมวิธาน/g, 'phylogenetic taxonomy'],
    [/มะเขือขน|มะเขือ/g, 'Solanum'],
    [/เสลดพังพอน|อังกาบ/g, 'Barleria'],
    [/ติ้ว|เรสเวอราทรอล/g, 'Cratoxylum resveratrol'],
    [/ลูกยอ|ต้นยอ|ยอ/g, 'Morinda citrifolia'],
    [/คอลลาเจน/g, 'collagen'],
    [/กัญชา/g, 'Cannabis'],
    [/ขิง|ข่า|กระชาย|ขมิ้น/g, 'Zingiberaceae'],
    [/พริกไทย|ชะพลู|พลู/g, 'Piper'],
    [/ความเป็นพิษ|พิษวิทยา/g, 'toxicity cytotoxicity'],
    [/สารสกัด|พฤกษเคมี/g, 'extract phytochemical'],
    [/สมุนไพร/g, 'medicinal plant'],
    [/ต้านอนุมูลอิสระ/g, 'antioxidant'],
    [/เอนไซม์|ไขมัน/g, 'lipase enzyme'],
    [/นาโน/g, 'nanoparticle'],
    [/นิติวิทยาศาสตร์/g, 'forensic'],
    [/โปรตีโอมิกส์|โปรตีน/g, 'proteomics protein'],
    [/ออร์แกนอยด์/g, 'organoid'],
    [/พืช/g, 'plant'],
  ];

  const COPY = {
    th: {
      name: 'น้อง Genome',
      badge: 'AI ค้นหาวิจัย · Live DOI + Gemini',
      sub: 'ดึงชื่อคนในแล็บค้นหางานวิจัยจริง + DOI สดจากฐานข้อมูลวิชาการ (OpenAlex / Crossref) และคลัง The AC Lab',
      placeholder: 'ถามอิสระ เช่น หางานวิจัย อ.อรุณรัตน์ เรื่อง DNA barcode หรือ เปเปอร์ของรุ่งลาวัลย์ พร้อม DOI...',
      askBtn: 'ค้นหา / ถาม',
      fabSub: 'ผู้ช่วย AI ตัวน้อยของคุณ',
      drawerSub: 'ผู้ช่วย AI ตัวน้อยของคุณ',
      modeGemini: 'เชื่อมต่อ Gemini AI + Live DOI',
      modeLive: 'ค้นหาสด OpenAlex/Crossref (ดึง DOI จริง)',
      papersCount: (p, m) => `ทีม ${m} คน · คลังเว็บ ${p} เรื่อง + ค้น DOI สด`,
      clear: 'ล้างบทสนทนา',
      close: 'ปิดหน้าต่าง',
      greeting: (p, m) => pickFreshGreeting('th', p, m),
      jumpBtn: 'ดูบนหน้าเว็บ',
      doiBtn: 'เปิด DOI ↗',
      pdfBtn: 'PDF ↗',
      copyCite: 'คัดลอก APA',
      copyDoi: 'คัดลอก DOI',
      copied: 'คัดลอกแล้ว ✓',
      liveBadge: 'ค้นสด · OpenAlex',
      crossrefBadge: 'ค้นสด · Crossref',
      labBadge: 'คลัง The AC Lab',
      quickPrompts: [
        'หางานวิจัยของ ศ. ดร. อรุณรัตน์ พร้อม DOI',
        'งานวิจัยด้าน DNA barcode หรือจีโนมของคนในแล็บ',
        'เปเปอร์ของ รศ. ดร. ธวัดชัย และ ผศ. ดร. รุ่งลาวัลย์',
        'แล็บ The AC Lab ทำวิจัยด้านไหนบ้าง?',
      ],
    },
    en: {
      name: 'Nong Genome',
      badge: 'AI Research · Live DOI + Gemini',
      sub: 'Searches live academic databases (OpenAlex / Crossref) across all AC Lab researchers and pulls verified DOIs.',
      placeholder: 'Ask freely, e.g. Papers by Arunrat Chaveerach on DNA barcode with DOIs...',
      askBtn: 'Search / Ask',
      fabSub: 'Your little AI assistant',
      drawerSub: 'Your little AI assistant',
      modeGemini: 'Gemini AI + Live DOI Active',
      modeLive: 'Live OpenAlex/Crossref DOI Search',
      papersCount: (p, m) => `${m} lab members · ${p} web + Live DOI`,
      clear: 'Clear chat',
      close: 'Close',
      greeting: (p, m) => pickFreshGreeting('en', p, m),
      jumpBtn: 'View on page',
      doiBtn: 'Open DOI ↗',
      pdfBtn: 'PDF ↗',
      copyCite: 'Copy APA',
      copyDoi: 'Copy DOI',
      copied: 'Copied ✓',
      liveBadge: 'Live · OpenAlex',
      crossrefBadge: 'Live · Crossref',
      labBadge: 'AC Lab Catalog',
      quickPrompts: [
        'Find papers by Arunrat Chaveerach with DOIs',
        'Lab publications on DNA barcode or chloroplast genome',
        'Papers by Tawatchai Tanee & Runglawan Sudmoon',
        'What does The AC Lab research?',
      ],
    },
  };

  const state = {
    lang: document.documentElement.lang === 'en' ? 'en' : 'th',
    papers: [...SEED_PAPERS],
    members: [...SEED_MEMBERS],
    history: [],
    open: false,
    loading: false,
    mode: 'live',
    lastError: '',
  };

  function pickNonRepeating(storageKey, pool) {
    if (!pool.length) return '';
    let lastIdx = -1;
    try { lastIdx = Number(localStorage.getItem(storageKey) ?? -1); } catch (_) {}
    const choices = pool.map((_, i) => i).filter(i => i !== lastIdx);
    const pickedIdx = choices.length
      ? choices[Math.floor(Math.random() * choices.length)]
      : 0;
    try { localStorage.setItem(storageKey, String(pickedIdx)); } catch (_) {}
    return pool[pickedIdx];
  }

  function pickFreshGreeting(lang, papersCount, membersCount) {
    const hr = new Date().getHours();
    const path = location.pathname.toLowerCase();
    const isBlog = path.includes('blog');
    const isTeam = path.includes('team');
    const isPub = path.includes('publication');

    if (lang === 'en') {
      const timeLead = hr < 12 ? 'Good morning!' : hr < 17 ? 'Good afternoon!' : hr < 22 ? 'Good evening!' : 'Researching late tonight?';
      const pool = [
        `${timeLead} I'm Nong Genome — your little AI companion at The AC Lab. Curious about a paper, plant genome, or our team today?`,
        `Hi there! Nong Genome is ready to explore with you. Ask me for worldwide DOIs, lab photos, team cards, or anything about plant science!`,
        `Welcome to The AC Lab! I'm Nong Genome — whether you need a quick research digest, a verified DOI, or a tour of our website, just ask!`,
        `${timeLead} Ready to uncover something new from plants and molecules? Tell me what you'd like to search or learn today.`,
        `Hello! I'm Nong Genome. I can pull live papers & figures from around the world, introduce our ${membersCount} lab members, or chat about science in any language!`,
        `Hey! Drop a researcher's name, a plant species, or a science question — I'll fetch real DOIs, visuals, and summaries in seconds.`,
        `Nice to see you! I'm Nong Genome. Want to hear the latest news from The AC Lab, explore chloroplast genomes, or find a paper?`,
        isBlog
          ? `Welcome to the Lab Blog! I'm Nong Genome — I write a fresh daily science column here too. Want to discuss today's article or search a paper?`
          : isTeam
          ? `Meeting the people behind The AC Lab? I'm Nong Genome — ask me about any researcher here and I'll pull their profile card & global papers!`
          : isPub
          ? `Browsing publications? Tell me a topic or author name and I'll hunt down verified DOIs and figures — even beyond what's listed on this page!`
          : `Curiosity starts here! I'm Nong Genome — ask me about The AC Lab's research, latest Facebook updates, or any biology concept you're wondering about.`,
      ];
      return pickNonRepeating('aclab.ng.lastGreetEn', pool);
    }

    const timeLead = hr < 11
      ? 'อรุณสวัสดิ์ค่ะ!'
      : hr < 14
      ? 'สวัสดีตอนเที่ยงค่ะ!'
      : hr < 17
      ? 'สวัสดีตอนบ่ายค่ะ!'
      : hr < 21
      ? 'สวัสดีตอนเย็นค่ะ!'
      : 'ดึกแล้วยังขยันหาข้อมูลอยู่เลยนะคะ!';

    const pool = [
      `${timeLead} น้อง Genome มาแล้วค่ะ วันนี้อยากค้นหางานวิจัย ดูภาพประกอบ หรืออัปเดตข่าวสารของแล็บเรื่องไหน ถามหนูได้เลยนะคะ!`,
      `สวัสดีค่ะ! น้อง Genome ยินดีต้อนรับสู่ The AC Lab ค่ะ อยากรู้จักสมาชิกในแล็บ ค้นเปเปอร์พร้อม DOI หรือชวนคุยเรื่องวิทย์ๆ พิมพ์มาได้เลยนะคะ`,
      `เย้! เจอกันอีกแล้วค่ะ น้อง Genome พร้อมช่วยค้นงานวิจัยทั่วโลก ดึงภาพประกอบ หรือพาเดินชมส่วนต่างๆ ของเว็บให้เลยค่ะ วันนี้สนใจเรื่องอะไรดีคะ?`,
      `${timeLead} มีคำถามเรื่องจีโนมพืช พฤกษเคมี หรือกำลังตามหาเปเปอร์ของอาจารย์ท่านไหนอยู่ไหมคะ? บอกน้อง Genome ได้เลยเดี๋ยวหนูรีบไปค้นให้ค่ะ!`,
      `สวัสดีค่า~ น้อง Genome ผู้ช่วยตัวน้อยของ The AC Lab รายงานตัวค่ะ อยากดูข่าวล่าสุดจากเพจ Facebook แล็บ หรือขอความรู้วิทยาศาสตร์สั้นๆ ถามมาได้เลยนะคะ`,
      `ยินดีที่ได้เจอกันค่ะ! วันนี้จะลองให้หนูช่วยสรุปงานวิจัย หาภาพจากเปเปอร์ หรือเปิดการ์ดแนะนำทีมวิจัยทั้ง ${membersCount} ท่านของแล็บดีคะ?`,
      `ฮัลโหลค่ะ! น้อง Genome อยู่ที่นี่เสมอนะคะ พิมพ์ถามแบบสบายๆ เป็นภาษาไทย อังกฤษ หรือภาษาไหนก็ได้เลย หนูพร้อมตอบสุดๆ ค่ะ`,
      `แวะมาเติมความรู้วิทยาศาสตร์กันหน่อยไหมคะ? น้อง Genome ช่วยอธิบายศัพท์ยากๆ เช่น chloroplast genome หรือหาเปเปอร์พร้อม DOI ให้ได้ในพริบตาเลยค่ะ!`,
      isBlog
        ? `ยินดีต้อนรับสู่หน้าบล็อกแล็บค่ะ! น้อง Genome แอบเขียนคอลัมน์ประจำวันไว้ให้ด้วยนะคะ อยากชวนคุยต่อจากบทความวันนี้หรือหาเปเปอร์เพิ่ม ถามได้เลยค่ะ!`
        : isTeam
        ? `กำลังดูสมาชิกทีม The AC Lab อยู่ใช่ไหมคะ? พิมพ์ชื่ออาจารย์หรือนักวิจัยที่สนใจได้เลย เดี๋ยวน้อง Genome เปิดการ์ดโปรไฟล์พร้อมดึงงานวิจัยทั่วโลกมาให้ดูค่ะ!`
        : isPub
        ? `กำลังมองหางานวิจัยเรื่องไหนอยู่คะ? บอกชื่อพืช หัวข้อ หรือชื่ออาจารย์ได้เลย น้อง Genome ค้นได้ทั้งในเว็บ (${papersCount} เรื่อง) และฐานข้อมูลทั่วโลกพร้อม DOI ค่ะ!`
        : `ความอยากรู้อยากเห็นเริ่มต้นที่นี่ค่ะ! น้อง Genome พร้อมพาสำรวจทุกซอกทุกมุมของ The AC Lab — ลองถามอะไรสนุกๆ หรือขอเปเปอร์สัก 1 เรื่องได้เลยนะคะ`,
    ];
    return pickNonRepeating('aclab.ng.lastGreetTh', pool);
  }

  function pickFreshPrompts(lang) {
    const pool = lang === 'en'
      ? [
          'Show The AC Lab team member cards',
          'Latest news from The AC Lab Facebook page',
          'Find 1 paper by Arunrat Chaveerach with figure & DOI',
          'Show photos of The AC Lab atmosphere',
          'What is a chloroplast genome?',
          'Most cited worldwide papers by Prof. Arunrat',
          'Read today’s daily blog by Nong Genome',
        ]
      : [
          'แนะนำสมาชิกและอาจารย์ในทีม The AC Lab',
          'ช่วงนี้เพจ Facebook ของแล็บมีข่าวอะไรบ้าง',
          'ขอภาพบรรยากาศในห้องแล็บ The AC Lab',
          'หางานวิจัยของ ศ. ดร. อรุณรัตน์ 1 เรื่องพร้อม DOI',
          'chloroplast genome คืออะไร อธิบายเข้าใจง่ายๆ',
          'เปเปอร์ของแล็บที่ถูกอ้างอิงมากที่สุด',
          'วันนี้บล็อกประจำวันของน้อง Genome เขียนเรื่องอะไร',
        ];
    const shuffled = [...pool].sort(() => Math.random() - 0.5);
    return shuffled.slice(0, 3);
  }

  function pickWelcomeSpeech(isTh) {
    const pool = isTh
      ? [
          'สวัสดีค่ะ! <strong>น้อง Genome</strong> อยู่ตรงนี้นะคะ<br>ถามหางานวิจัยหรือคุยกับหนูได้ตลอดเลย',
          'แวะมาทักทายค่ะ! <strong>น้อง Genome</strong> พร้อมแล้ว<br>อยากดูข่าวแล็บหรือหาเปเปอร์กดเรียกหนูนะ',
          'ยินดีต้อนรับสู่ The AC Lab ค่ะ!<br>มีอะไรสงสัยเรียก <strong>น้อง Genome</strong> ตรงมุมขวาล่างได้เลย',
          'ฮัลโหลค่ะ! วันนี้อยากค้นงานวิจัยหรือดูภาพแล็บไหมคะ?<br><strong>น้อง Genome</strong> รออยู่ตรงนี้นะคะ',
        ]
      : [
          'Hi! <strong>Nong Genome</strong> is right here.<br>Ask me about research or papers anytime!',
          'Welcome to The AC Lab!<br>Tap <strong>Nong Genome</strong> anytime for papers, photos & news.',
          'Curiosity starts here!<br><strong>Nong Genome</strong> is ready to explore with you.',
        ];
    return pickNonRepeating(isTh ? 'aclab.ng.lastWarpTh' : 'aclab.ng.lastWarpEn', pool);
  }

  const t = () => COPY[state.lang] || COPY.th;
  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  function detectReplyLang(query) {
    if (/[\u0E00-\u0E7F]/.test(query)) return 'th';
    if (/[^\x00-\x7F]/.test(query) || /[a-zA-Z]/.test(query)) return 'en';
    return state.lang;
  }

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

  function resolveTeamPhoto(rawPhoto, mediaMap) {
    let src = String(rawPhoto || '').trim();
    if (!src) return '';
    if (mediaMap && mediaMap[src]) src = String(mediaMap[src]).trim();
    if (!src) return '';
    if (/^(?:https?:|data:image\/)/i.test(src)) return src;
    const clean = src.replace(/^\.?\//, '');
    if (clean.startsWith('team/') || clean.startsWith('assets/')) return assetURL(clean);
    return assetURL('team/' + clean);
  }

  function normalizeMemberList(rawMembers, mediaMap) {
    if (!Array.isArray(rawMembers)) return;
    const byId = new Map(state.members.map(m => [m.id, m]));
    for (const m of rawMembers) {
      if (!m || m.visible === false) continue;
      const en = String(m.name?.en || m.en || '').trim();
      const th = String(m.name?.th || m.th || '').trim();
      // Keep members with full EN name OR valid TH name (supports newly added Thai/EN students & researchers!)
      if (en.split(/\s+/).length < 2 && !th) continue;
      const id = String(m.id || (en || th).toLowerCase().replace(/[^a-z0-9\u0E00-\u0E7F]+/g, '-'));
      const tokens = new Set(
        [...en.toLowerCase().split(/\s+/), ...th.toLowerCase().split(/\s+/)]
          .filter(s => s.length >= 2)
      );
      const existing = byId.get(id);
      const aliases = [...new Set([...(existing?.aliases || []), ...tokens])];
      const photo = resolveTeamPhoto(m.photo || m.image || m.avatar, mediaMap) || existing?.photo || '';
      byId.set(id, {
        id,
        group: m.group || existing?.group || 'researcher',
        en: en || existing?.en || th,
        th: th || existing?.th || '',
        academicTitle: (m.academicTitle && typeof m.academicTitle === 'object') ? m.academicTitle : existing?.academicTitle,
        position: (m.position && typeof m.position === 'object') ? m.position : existing?.position,
        affiliation: (m.affiliation && typeof m.affiliation === 'object') ? m.affiliation : existing?.affiliation,
        expertise: (m.expertise && typeof m.expertise === 'object') ? m.expertise : existing?.expertise,
        email: String(m.email || existing?.email || '').trim() || undefined,
        photo: photo || undefined,
        sourceUrl: String(m.sourceUrl || existing?.sourceUrl || '').trim() || undefined,
        aliases,
      });
    }
    state.members = [...byId.values()];
  }

  function readDataFromPage() {
    try {
      const pubRaw = document.getElementById('publication-config')?.textContent;
      if (pubRaw) {
        const parsed = JSON.parse(pubRaw);
        if (Array.isArray(parsed.papers) && parsed.papers.length) state.papers = parsed.papers;
      }
      const teamRaw = document.getElementById('team-config')?.textContent;
      if (teamRaw) {
        const parsed = JSON.parse(teamRaw);
        normalizeMemberList(parsed.members, parsed.media);
      }
      const snapRaw = document.getElementById('aclab-public-snapshot')?.textContent;
      if (snapRaw) {
        const snap = JSON.parse(snapRaw);
        if (Array.isArray(snap?.publication?.content?.papers) && snap.publication.content.papers.length) {
          state.papers = snap.publication.content.papers;
        }
        if (Array.isArray(snap?.team?.content?.members)) {
          normalizeMemberList(snap.team.content.members, snap.team.content.media);
        }
      }
    } catch (_) {}
  }

  function refreshFromLiveSources() {
    if (!['http:', 'https:'].includes(location.protocol)) return;
    fetch(assetURL('publication/site.json'), { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .then(data => {
        if (Array.isArray(data?.papers) && data.papers.length) {
          state.papers = data.papers;
          updateCounts();
        }
      })
      .catch(() => {});

    fetch(assetURL('team/site.json'), { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .then(data => {
        if (Array.isArray(data?.members)) {
          normalizeMemberList(data.members, data.media);
          updateCounts();
        }
      })
      .catch(() => {});

    // Always pull live Supabase CMS updates (newly added papers & researchers appear instantly!)
    if (window.ACLabData?.load) {
      window.ACLabData.load('publication')
        .then(data => {
          if (Array.isArray(data?.papers) && data.papers.length) {
            state.papers = data.papers;
            updateCounts();
          }
        })
        .catch(() => {});
      window.ACLabData.load('team')
        .then(data => {
          if (Array.isArray(data?.members)) {
            normalizeMemberList(data.members, data.media);
            updateCounts();
          }
        })
        .catch(() => {});
    }

    // Also pull newly approved members from aclab_published_team_members directly
    if (window.ACLabSupabase?.url && window.ACLabSupabase?.key) {
      const url = window.ACLabSupabase.url.replace(/\/$/, '') + '/rest/v1/aclab_published_team_members?select=member_id,profile';
      const headers = { apikey: window.ACLabSupabase.key, Accept: 'application/json' };
      if (window.ACLabSupabase.key.startsWith('eyJ')) headers.Authorization = 'Bearer ' + window.ACLabSupabase.key;
      fetch(url, { headers, cache: 'no-store' })
        .then(r => (r.ok ? r.json() : null))
        .then(rows => {
          if (Array.isArray(rows) && rows.length) {
            normalizeMemberList(rows.map(r => (r?.profile ? { ...r.profile, id: r.profile.id || r.member_id } : null)).filter(Boolean));
            updateCounts();
          }
        })
        .catch(() => {});
    }
  }

  function cleanDOI(raw) {
    return String(raw || '').trim().replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '');
  }

  function formatAPA(paper) {
    const authors = Array.isArray(paper.authors) ? paper.authors.slice(0, 8).join(', ') + (paper.authors.length > 8 ? ', et al.' : '') : '';
    const yr = paper.year ? `(${paper.year}). ` : '';
    const ref = paper.reference ? `, ${paper.reference}` : '';
    const doi = cleanDOI(paper.doi);
    const doiPart = doi ? ` https://doi.org/${doi}` : '';
    return `${authors} ${yr}${paper.title}. ${paper.journal || ''}${ref}.${doiPart}`.replace(/\s+/g, ' ').trim();
  }

  function reconstructAbstract(inverted) {
    if (!inverted || typeof inverted !== 'object') return '';
    const words = [];
    for (const [word, positions] of Object.entries(inverted)) {
      if (!Array.isArray(positions)) continue;
      for (const pos of positions) words[pos] = word;
    }
    const text = words.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
    return text.length > 210 ? text.slice(0, 207) + '…' : text;
  }

  // Detect which lab members the user specifically asked about
  function detectMentionedMembers(query) {
    const q = String(query || '').toLowerCase();
    return state.members.filter(m =>
      m.aliases.some(alias => alias.length >= 3 && q.includes(alias.toLowerCase())) ||
      (m.en && q.includes(m.en.toLowerCase())) ||
      (m.th && q.includes(m.th.toLowerCase()))
    );
  }

  // Extract English topic keywords from Thai/English query (stripping member names & filler words)
  function extractTopicKeywords(query, mentionedMembers) {
    let s = String(query || '').toLowerCase();
    for (const m of mentionedMembers) {
      for (const a of [m.en, m.th, ...m.aliases]) {
        if (a && a.length >= 2) s = s.split(a.toLowerCase()).join(' ');
      }
    }
    for (const [re, en] of TH_TO_EN_TERMS) {
      s = s.replace(re, ' ' + en + ' ');
    }
    // Remove Thai filler words & common English stopwords
    s = s.replace(/[\u0E00-\u0E7F]+/g, ' ');
    const stop = new Set([
      'find', 'search', 'paper', 'papers', 'research', 'study', 'studies', 'article', 'articles',
      'publication', 'publications', 'lab', 'aclab', 'with', 'doi', 'dois', 'from', 'about',
      'by', 'of', 'the', 'and', 'for', 'in', 'on', 'all', 'list', 'show', 'give', 'me', 'any', 'what', 'which', 'are'
    ]);
    const tokens = s.split(/[^a-z0-9-]+/).filter(w => w.length >= 2 && !stop.has(w));
    return [...new Set(tokens)].slice(0, 5).join(' ');
  }

  // Verify at least one author matches a target lab member (prevents false positives!)
  function matchesLabAuthor(authors, targetMembers) {
    const hay = (authors || []).join(' | ').toLowerCase();
    return targetMembers.some(m => {
      const parts = m.en.toLowerCase().split(/\s+/).filter(p => p.length >= 3);
      const last = parts[parts.length - 1];
      const first = parts[0];
      if (!last) return false;
      // Check surname match; for common surnames like "lee", require first name too
      if (last.length <= 4) return hay.includes(last) && hay.includes(first);
      return hay.includes(last);
    });
  }

  // Fetch live global OpenAlex Author Profile (total works, citations, h-index, ORCID)
  async function fetchOpenAlexAuthorProfile(authorName) {
    try {
      const url = new URL('https://api.openalex.org/authors');
      url.searchParams.set('search', authorName);
      url.searchParams.set('per-page', '5');
      url.searchParams.set('select', 'id,display_name,orcid,works_count,cited_by_count,summary_stats,last_known_institutions,topics');
      const res = await fetch(url.href, { signal: AbortSignal.timeout(6500) });
      if (!res.ok) return null;
      const data = await res.json();
      const list = Array.isArray(data?.results) ? data.results : [];
      if (!list.length) return null;
      const best = list.find(a =>
        (a.last_known_institutions || []).some(inst => /khon kaen|mahasarakham|ottawa|inti/i.test(inst?.display_name || '') || inst?.country_code === 'TH')
      ) || list.sort((a, b) => (b.works_count || 0) - (a.works_count || 0))[0];
      if (!best?.id) return null;
      return {
        name: best.display_name || authorName,
        openAlexId: String(best.id).replace('https://openalex.org/', ''),
        orcid: best.orcid || '',
        worksCount: Number(best.works_count || 0),
        citedByCount: Number(best.cited_by_count || 0),
        hIndex: Number(best.summary_stats?.h_index || 0),
        i10Index: Number(best.summary_stats?.i10_index || 0),
        institutions: (best.last_known_institutions || []).map(i => i?.display_name).filter(Boolean).slice(0, 3),
        topTopics: (best.topics || []).map(x => x?.display_name).filter(Boolean).slice(0, 5),
      };
    } catch (_) {
      return null;
    }
  }

  // Pull ALL worldwide publications by OpenAlex Author ID (not limited to website!)
  async function searchOpenAlexByAuthorId(authorId, topic, sortMostCited = false, perPage = 10) {
    const url = new URL('https://api.openalex.org/works');
    url.searchParams.set('filter', `authorships.author.id:${authorId}`);
    if (topic) url.searchParams.set('search', topic);
    url.searchParams.set('per-page', String(perPage));
    url.searchParams.set('sort', sortMostCited ? 'cited_by_count:desc' : (topic ? 'relevance_score:desc' : 'publication_year:desc'));
    url.searchParams.set('select', 'id,doi,title,publication_year,cited_by_count,primary_location,authorships,open_access,abstract_inverted_index');
    const res = await fetch(url.href, { signal: AbortSignal.timeout(9000) });
    if (!res.ok) throw new Error('OpenAlex Author Works HTTP ' + res.status);
    const data = await res.json();
    const results = [];
    for (const w of data?.results || []) {
      const authors = (w.authorships || []).map(a => a?.author?.display_name).filter(Boolean);
      const doi = cleanDOI(w.doi);
      const journal = w.primary_location?.source?.display_name || '';
      const pdf = w.open_access?.oa_url || w.primary_location?.pdf_url || '';
      const abs = reconstructAbstract(w.abstract_inverted_index);
      results.push({
        id: 'oa-' + (doi || w.id || Math.random().toString(36).slice(2)),
        title: w.title || 'Untitled',
        authors,
        journal,
        year: w.publication_year || '',
        doi,
        pdf,
        citedBy: typeof w.cited_by_count === 'number' ? w.cited_by_count : null,
        summary: { en: abs, th: abs },
        sourceTag: 'openalex',
      });
    }
    return results;
  }

  // Live OpenAlex Search across lab members + optional topic
  async function searchOpenAlex(authorQuery, topic, targetMembers, perPage = 10) {
    const q = [authorQuery, topic].filter(Boolean).join(' ').trim();
    const url = new URL('https://api.openalex.org/works');
    url.searchParams.set('search', q);
    url.searchParams.set('per-page', String(perPage));
    url.searchParams.set('sort', topic ? 'relevance_score:desc' : 'publication_year:desc');
    url.searchParams.set('select', 'id,doi,title,publication_year,cited_by_count,primary_location,authorships,open_access,abstract_inverted_index');

    const res = await fetch(url.href, { signal: AbortSignal.timeout(9000) });
    if (!res.ok) throw new Error('OpenAlex HTTP ' + res.status);
    const data = await res.json();
    const results = [];
    for (const w of data?.results || []) {
      const authors = (w.authorships || []).map(a => a?.author?.display_name).filter(Boolean);
      if (!matchesLabAuthor(authors, targetMembers)) continue;
      const doi = cleanDOI(w.doi);
      const journal = w.primary_location?.source?.display_name || '';
      const pdf = w.open_access?.oa_url || w.primary_location?.pdf_url || '';
      const abs = reconstructAbstract(w.abstract_inverted_index);
      results.push({
        id: 'oa-' + (doi || w.id || Math.random().toString(36).slice(2)),
        title: w.title || 'Untitled',
        authors,
        journal,
        year: w.publication_year || '',
        doi,
        pdf,
        citedBy: typeof w.cited_by_count === 'number' ? w.cited_by_count : null,
        summary: { en: abs, th: abs },
        sourceTag: 'openalex',
      });
    }
    return results;
  }

  // Live Crossref Search backup (great for exact author + DOI lookup)
  async function searchCrossref(authorName, topic, targetMembers, rows = 8) {
    const url = new URL('https://api.crossref.org/works');
    url.searchParams.set('query.author', authorName);
    if (topic) url.searchParams.set('query.bibliographic', topic);
    url.searchParams.set('rows', String(rows));
    url.searchParams.set('sort', topic ? 'score' : 'published');
    url.searchParams.set('order', 'desc');

    const res = await fetch(url.href, { signal: AbortSignal.timeout(9000) });
    if (!res.ok) throw new Error('Crossref HTTP ' + res.status);
    const data = await res.json();
    const results = [];
    for (const item of data?.message?.items || []) {
      const authors = (item.author || []).map(a => [a.given, a.family].filter(Boolean).join(' ')).filter(Boolean);
      if (!matchesLabAuthor(authors, targetMembers)) continue;
      const doi = cleanDOI(item.DOI);
      const title = Array.isArray(item.title) ? item.title[0] : (item.title || '');
      if (!title) continue;
      const year = item.issued?.['date-parts']?.[0]?.[0] || item.published?.['date-parts']?.[0]?.[0] || '';
      const journal = Array.isArray(item['container-title']) ? item['container-title'][0] : '';
      results.push({
        id: 'cr-' + (doi || Math.random().toString(36).slice(2)),
        title,
        authors,
        journal,
        year,
        doi,
        pdf: '',
        citedBy: typeof item['is-referenced-by-count'] === 'number' ? item['is-referenced-by-count'] : null,
        summary: { en: '', th: '' },
        sourceTag: 'crossref',
      });
    }
    return results;
  }

  // Deduplicate papers by DOI or normalized title (preserving AC Lab local catalog metadata first!)
  function mergePapers(localList, liveList) {
    const out = [];
    const seenDoi = new Set();
    const seenTitle = new Set();
    const normTitle = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 70);

    for (const p of [...localList, ...liveList]) {
      const d = cleanDOI(p.doi).toLowerCase();
      const nt = normTitle(p.title);
      if (d && seenDoi.has(d)) continue;
      if (nt && seenTitle.has(nt)) continue;
      if (d) seenDoi.add(d);
      if (nt) seenTitle.add(nt);
      out.push(p);
    }
    return out;
  }

  function extractRequestedCount(query) {
    const q = String(query || '').toLowerCase();
    const numMatch = q.match(/(\d+)\s*(?:เรื่อง|เปเปอร์|ฉบับ|งาน|บทความ|papers?|articles?|studies?)/i)
      || q.match(/(?:ขอ|เอา|หา|แสดง|show|give|find)\s*(?:เปเปอร์|วิจัย|งานวิจัย|paper|papers)?\s*(\d+)/i);
    if (numMatch) return Math.max(1, Math.min(10, Number(numMatch[1])));
    if (/สัก\s*(?:1|หนึ่ง)?\s*(?:เรื่อง|เปเปอร์)|หนึ่งเรื่อง|เรื่องเดียว|a\s+paper|one\s+paper|1\s+paper/i.test(q)) return 1;
    if (/ทั้งหมด|ทุกเรื่อง|all\s+papers|list\s+all/i.test(q)) return 8;
    return 3; // Clean concise default instead of dumping 8-10 cards!
  }

  // Friendly science concept explainer + live Wikipedia summary fallback for general questions ("chloroplast genome คือไร" etc.)
  const SCIENCE_CONCEPTS = [
    {
      re: /chloroplast\s*genome|plastid\s*genome|plastome|จีโนมคลอโรพลาสต์|จีโนมพลาสติด/i,
      th: 'Chloroplast genome (จีโนมคลอโรพลาสต์ หรือ Plastid genome / Plastome) คือสารพันธุกรรม (DNA) วงกลมที่อยู่ภายในคลอโรพลาสต์ของพืชค่ะ\n\nจุดเด่นที่นักวิจัยนิยมใช้ศึกษา:\n• ขนาดกะทัดรัด (ประมาณ 120–160 kb) และมีโครงสร้างค่อนข้างอนุรักษ์ (มี 4 ส่วนหลัก: LSC, SSC และ IRa/IRb)\n• มักถ่ายทอดทางฝ่ายแม่ (maternal inheritance) และมีอัตราการกลายพันธุ์สม่ำเสมอ\n• ใช้จำแนกชนิดพืช สร้าง DNA barcode และวิเคราะห์สายสัมพันธ์ทางวิวัฒนาการ (Phylogenetics) ได้แม่นยำมากค่ะ\n\nที่ The AC Lab ก็ใช้การศึกษาจีโนมคลอโรพลาสต์เป็นงานวิจัยหลักในการระบุเอกลักษณ์พืชสมุนไพรและพืชพื้นถิ่นค่ะ!',
      en: 'A chloroplast genome (plastome) is the circular DNA located inside plant chloroplasts (typically ~120–160 kb with LSC, SSC, and two inverted repeat regions).\n\nBecause it is conserved, usually maternally inherited, and rich in informative loci, researchers use it widely for plant species identification, DNA barcoding, and evolutionary phylogenetics — a core research area at The AC Lab!',
      paperTopic: 'genomics',
    },
    {
      re: /dna\s*barcod|ดีเอ็นเอ\s*บาร์โค้ด|บาร์โค้ดดีเอ็นเอ/i,
      th: 'DNA Barcoding (ดีเอ็นเอบาร์โค้ด) คือการใช้ลำดับเบส DNA ช่วงสั้นๆ ที่มีเอกลักษณ์เฉพาะชนิด (เช่น ยีน rbcL, matK, trnH-psbA หรือ ITS ในพืช) เพื่อใช้จำแนกชนิดสิ่งมีชีวิตให้แม่นยำเหมือนการสแกนบาร์โค้ดสินค้าเลยค่ะ\n\nมีประโยชน์มากในงานอนุกรมวิธาน ตรวจสอบพืชสมุนไพรปลอมปน และนิติวิทยาศาสตร์พืช ซึ่งเป็นความเชี่ยวชาญเด่นของ The AC Lab ค่ะ!',
      en: 'DNA barcoding uses short, standardized genetic markers (such as rbcL, matK, trnH-psbA, or ITS in plants) to rapidly and accurately identify species — widely used in taxonomy, herbal authentication, and botanical forensics at The AC Lab.',
      paperTopic: 'genomics',
    },
    {
      re: /phytochem|พฤกษเคมี/i,
      th: 'พฤกษเคมี (Phytochemistry) คือศาสตร์ที่ศึกษาสารเคมีทุติยภูมิที่พืชสร้างขึ้นตามธรรมชาติ เช่น ฟีนอลิก ฟลาโวนอยด์ แอลคาลอยด์ เทอร์พีนอยด์ หรือสารสำคัญอย่าง Resveratrol และ Barlerin ค่ะ\n\nนักวิจัยจะสกัดและวิเคราะห์โครงสร้างด้วยเทคนิคอย่าง GC-MS, LC-MS, HPLC และ NMR เพื่อนำไปต่อยอดทดสอบฤทธิ์ทางชีวภาพ เช่น ต้านอนุมูลอิสระ ต้านมะเร็ง หรือเสริมภูมิคุ้มกันค่ะ!',
      en: 'Phytochemistry studies bioactive natural compounds produced by plants (e.g., phenolics, flavonoids, resveratrol, barlerin) using analytical methods like GC-MS, LC-MS, HPLC, and NMR to discover therapeutic and cosmeceutical candidates.',
      paperTopic: 'phytochemistry',
    },
    {
      re: /qrt-?pcr|rt-?pcr|pcr/i,
      th: 'qRT-PCR (Quantitative Reverse Transcription PCR) คือเทคนิคที่ใช้ตรวจวัด "ระดับการแสดงออกของยีน" (Gene Expression) อย่างแม่นยำ โดยแปลง mRNA เป็น cDNA แล้วเพิ่มปริมาณพร้อมวัดสัญญาณฟลูออเรสเซนต์แบบเรียลไทม์ค่ะ\n\nใน The AC Lab ใช้ qRT-PCR ศึกษาการตอบสนองของยีนเป้าหมาย เช่น ยีน CYP450 ในเซลล์มะเร็ง หรือยีนสร้างคอลลาเจน Type II หลังได้รับสารสกัดจากพืชค่ะ!',
      en: 'qRT-PCR (Quantitative Reverse Transcription PCR) measures real-time gene expression levels by converting mRNA into cDNA and quantifying amplification via fluorescence — used at The AC Lab to track genes such as CYP450 and type II collagen synthesis.',
      paperTopic: 'cell-biology',
    },
  ];

  async function tryGeneralScienceAnswer(query, rLang) {
    const isQuestion = /คืออะไร|คือไร|หมายถึง|อธิบาย|คือหยัง|what\s+is|what\s+are|explain|define/i.test(query);
    if (!isQuestion) return null;

    // 1. Check rich built-in lab science concepts first
    for (const c of SCIENCE_CONCEPTS) {
      if (c.re.test(query)) {
        const related = state.papers.find(p => (p.topics || []).includes(c.paperTopic));
        return {
          answer: rLang === 'th' ? c.th : c.en,
          papers: related ? [{ ...related, sourceTag: 'lab' }] : [],
          authorStats: [],
          webSources: [],
          followUpQuestions: rLang === 'th'
            ? ['ขอเปเปอร์ด้านนี้ของแล็บ 1 เรื่องพร้อม DOI', 'ข้อมูลเพิ่มเติมและงานวิจัยทั่วโลกของ ศ. ดร. อรุณรัตน์']
            : ['Show 1 related paper from the lab with DOI', 'Worldwide publications of Prof. Arunrat Chaveerach'],
          source: 'live',
        };
      }
    }

    // 2. Live Wikipedia Summary lookup (free, CORS-enabled, handles arbitrary general knowledge!)
    if (['http:', 'https:'].includes(location.protocol)) {
      const term = query
        .replace(/คืออะไร|คือไร|หมายถึงอะไร|ช่วยอธิบาย|อธิบาย|what\s+is|what\s+are|explain|define|\?/gi, '')
        .trim();
      if (term.length >= 2) {
        const wikis = /[\u0E00-\u0E7F]/.test(term) ? ['th', 'en'] : ['en', 'th'];
        for (const wlang of wikis) {
          try {
            const sUrl = `https://${wlang}.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(term)}&limit=1&namespace=0&format=json&origin=*`;
            const sRes = await fetch(sUrl, { signal: AbortSignal.timeout(5000) });
            if (!sRes.ok) continue;
            const sData = await sRes.json();
            const title = sData?.[1]?.[0];
            if (!title) continue;
            const sumUrl = `https://${wlang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`;
            const sumRes = await fetch(sumUrl, { signal: AbortSignal.timeout(5000) });
            if (!sumRes.ok) continue;
            const sum = await sumRes.json();
            if (sum?.extract) {
              return {
                answer: (rLang === 'th'
                  ? `สรุปเรื่อง "${sum.title}" ค่ะ:\n\n${sum.extract}\n\nถ้าอยากให้น้อง Genome ค้นหางานวิจัยของทีม The AC Lab ที่เกี่ยวข้องกับหัวข้อนี้เพิ่มเติม บอกได้เลยนะคะ!`
                  : `Here is a summary of "${sum.title}":\n\n${sum.extract}\n\nLet me know if you'd like me to find related AC Lab papers with DOIs!`),
                papers: [],
                authorStats: [],
                webSources: sum.content_urls?.desktop?.page
                  ? [{ title: `Wikipedia · ${sum.title}`, url: sum.content_urls.desktop.page }]
                  : [],
                followUpQuestions: rLang === 'th'
                  ? [`หางานวิจัยของแล็บเรื่อง ${term} 1 เรื่อง`, 'ข้อมูลเพิ่มเติมของ ศ. ดร. อรุณรัตน์']
                  : [`Find 1 lab paper about ${term}`, 'More info about Prof. Arunrat Chaveerach'],
                source: 'live',
              };
            }
          } catch (_) {}
        }
      }
    }
    return null;
  }

  // Search local catalog + LIVE OpenAlex/Crossref using lab members' names
  async function liveLabResearchSearch(query, rLang) {
    const L = COPY[rLang] || COPY.th;
    const mentioned = detectMentionedMembers(query);
    const topic = extractTopicKeywords(query, mentioned);
    const yearMatch = query.match(/\b(20\d{2})\b/);
    const filterYear = yearMatch ? Number(yearMatch[1]) : null;

    // 1. Score local catalog papers first
    const qLower = query.toLowerCase();
    const topicWords = topic.split(/\s+/).filter(Boolean);
    const localHits = state.papers.filter(p => {
      const hay = [p.title, (p.authors || []).join(' '), p.journal, String(p.year || ''), p.doi, (p.topics || []).join(' '), p.summary?.th, p.summary?.en].join(' ').toLowerCase();
      const memberOk = !mentioned.length || matchesLabAuthor(p.authors, mentioned);
      const yearOk = !filterYear || Number(p.year) === filterYear;
      const topicOk = !topicWords.length || topicWords.some(w => hay.includes(w));
      return memberOk && yearOk && (topicOk || (mentioned.length && !topicWords.length) || hay.includes(qLower));
    }).map(p => ({ ...p, sourceTag: 'lab' }));

    // 2. Query live OpenAlex (+ Crossref fallback) using lab member names!
    // If specific member(s) mentioned -> query those members. Otherwise -> query top PIs + core lab authors!
    const queryTargets = mentioned.length
      ? mentioned.slice(0, 3)
      : state.members.filter(m => m.group === 'pi').slice(0, 3);
    const verifyTargets = mentioned.length ? mentioned : state.members;

    let liveHits = [];
    const authorStats = [];
    const sortMostCited = /อ้างอิงมาก|cited|top|ดัง|เด่น/i.test(query);

    if (['http:', 'https:'].includes(location.protocol)) {
      const profiles = await Promise.all(queryTargets.map(m => fetchOpenAlexAuthorProfile(m.en)));
      const tasks = queryTargets.map(async (m, idx) => {
        const prof = profiles[idx];
        if (prof) {
          authorStats.push(prof);
          try {
            const byId = await searchOpenAlexByAuthorId(prof.openAlexId, topic, sortMostCited, mentioned.length === 1 ? 12 : 6);
            if (byId.length) return byId;
          } catch (_) {}
        }
        return searchOpenAlex(m.en, topic, verifyTargets, mentioned.length ? 10 : 6)
          .catch(() => searchCrossref(m.en, topic, verifyTargets, 6).catch(() => []));
      });
      const settled = await Promise.all(tasks);
      liveHits = settled.flat();
      if (!liveHits.length && queryTargets.length) {
        const cr = await Promise.all(
          queryTargets.slice(0, 2).map(m => searchCrossref(m.en, topic, verifyTargets, 8).catch(() => []))
        );
        liveHits = cr.flat();
      }
    }

    if (filterYear) {
      liveHits = liveHits.filter(p => Number(p.year) === filterYear);
    }

    const limitCount = extractRequestedCount(query);
    const merged = mergePapers(localHits, liveHits)
      .sort((a, b) => sortMostCited
        ? ((b.citedBy || 0) - (a.citedBy || 0) || (Number(b.year) || 0) - (Number(a.year) || 0))
        : ((Number(b.year) || 0) - (Number(a.year) || 0) || (b.citedBy || 0) - (a.citedBy || 0)))
      .slice(0, limitCount);

    const whoNames = mentioned.length
      ? mentioned.map(m => (rLang === 'th' && m.th ? m.th : m.en)).join(', ')
      : (rLang === 'th' ? 'นักวิจัยของ The AC Lab' : 'The AC Lab researchers');

    if (merged.length) {
      const liveCount = merged.filter(p => p.sourceTag !== 'lab').length;
      const doiCount = merged.filter(p => cleanDOI(p.doi)).length;
      const topProf = authorStats[0];
      const statsLine = topProf && mentioned.length === 1
        ? (rLang === 'th'
          ? `\nข้อมูลระดับนานาชาติของ ${topProf.name}: ตีพิมพ์ทั่วโลก ${topProf.worksCount} เรื่อง · อ้างอิง ${topProf.citedByCount} ครั้ง · h-index ${topProf.hIndex}`
          : `\nGlobal profile for ${topProf.name}: ${topProf.worksCount} worldwide works · ${topProf.citedByCount} citations · h-index ${topProf.hIndex}`)
        : '';
      const answer = rLang === 'th'
        ? `น้อง Genome ดึงชื่อ ${whoNames} ไปค้นหางานวิจัยทั่วโลก${topic ? ` (คำค้น: "${topic}")` : ''} พบที่คัดมาให้ ${merged.length} เรื่อง (มี DOI ยืนยัน ${doiCount} เรื่อง${liveCount ? ` · ดึงสดจาก OpenAlex/Crossref ${liveCount} เรื่อง` : ''}) ค่ะ:${statsLine}`
        : `I searched worldwide publications for ${whoNames}${topic ? ` (topic: "${topic}")` : ''} and found ${merged.length} papers (${doiCount} with verified DOIs${liveCount ? `, ${liveCount} live from OpenAlex/Crossref` : ''}):${statsLine}`;

      return {
        answer,
        papers: merged,
        authorStats: authorStats.slice(0, 2),
        webSources: [],
        followUpQuestions: rLang === 'th'
          ? ['เปเปอร์ของ ศ. ดร. อรุณรัตน์ ที่ถูกอ้างอิงมากที่สุด', 'ข้อมูลเพิ่มเติมและประวัติของ ศ. ดร. อรุณรัตน์', 'งานวิจัยเรื่อง DNA barcode ของแล็บ']
          : ['Most cited papers by Prof. Arunrat Chaveerach', 'More external info about Prof. Arunrat Chaveerach', 'Lab papers on DNA barcode'],
        source: liveCount ? 'live' : 'local',
      };
    }

    return {
      answer: rLang === 'th'
        ? `น้อง Genomeลองค้นฐานข้อมูลวิชาการด้วยชื่อ ${whoNames} สำหรับ "${query}" แล้วแต่ยังไม่พบเรื่องที่ตรงเป๊ะค่ะ ลองระบุชื่อพืช/หัวข้อภาษาอังกฤษสั้นๆ หรือพิมพ์ชื่ออาจารย์ที่ต้องการค้นหาได้เลยค่ะ`
        : `I searched academic databases for ${whoNames} on "${query}" but didn't find an exact match. Try a broader plant/topic keyword or a specific researcher's name!`,
      papers: [],
      followUpQuestions: L.quickPrompts.slice(0, 3),
      source: 'local',
    };
  }

  async function localOrLiveFallback(query) {
    const q = String(query || '').toLowerCase().trim();
    const rLang = detectReplyLang(query);
    const L = COPY[rLang] || COPY.th;

    // 1. Conversational & Open Inquiry Intents
    if (/^(?:สอบถาม|สแบถาม|ขอสอบถาม|ขอถาม|อยากถาม|ถามหน่อย|ปรึกษา|มีคำถาม|ทักทาย|สวัสดี|หวัดดี|ดีค่ะ|ดีค่ะ|เทส|test|hello|hi|hey|ask|question)[\s!?.ๆค่ะค่ะ]*$/i.test(q)) {
      return {
        answer: rLang === 'th'
          ? `ยินดีเลยค่ะ! อยากสอบถามเรื่องอะไรพิมพ์มาได้เลยค่ะ น้อง Genomeช่วยได้ทั้ง:\n• ดึงชื่อนักวิจัยในแล็บ (${state.members.length} ท่าน) ไปค้นหางานวิจัยจริงพร้อม DOI สดจาก OpenAlex / Crossref\n• สรุปเปเปอร์ คัดลอกอ้างอิง APA และเปิดลิงก์ DOI / PDF\n• แนะนำข้อมูลแล็บ แนวทางวิจัย 3 ด้าน ทีมอาจารย์ และช่องทางติดต่อ\n\nลองพิมพ์ชื่ออาจารย์หรือหัวข้อที่อยากค้นหาได้เลยค่ะ!`
          : `Of course! Ask me anything — I can search real peer-reviewed publications and DOIs across all ${state.members.length} AC Lab researchers live on OpenAlex & Crossref, or answer questions about our lab, team, and contact details.`,
        papers: [],
        followUpQuestions: L.quickPrompts.slice(0, 3),
        source: 'live',
      };
    }

    if (/ทำอ[ะั]?พ?ไร|ทำไรได้|ช่วยอ[ะั]?พ?ไร|ช่วยไร|สามารถทำ|คือใคร|แนะนำตัว|what can you do|who are you|help me/i.test(q) && !/(?:แล็บ|แลป|เเล็บ|เเลป)/i.test(q)) {
      return {
        answer: rLang === 'th'
          ? `น้องชื่อ "น้อง Genome" ผู้ช่วย AI ของ The AC Lab มหาวิทยาลัยขอนแก่นค่ะ\n\nสิ่งที่ทำได้ตอนนี้:\n• ดึงชื่อนักวิจัยในแล็บทั้ง ${state.members.length} ท่านไปค้นหางานวิจัยจริง + DOI สดจากฐานข้อมูลวิชาการ (OpenAlex / Crossref) และคลังเว็บแล็บ\n• เปิด DOI / PDF และคัดลอก DOI หรืออ้างอิง APA ได้ในคลิกเดียว\n• ให้ข้อมูลแนวทางวิจัยของแล็บ ทีมอาจารย์ และช่องทางติดต่อ`
          : `I'm Nong Genome, The AC Lab's AI research assistant.\n\nI can:\n• Search real peer-reviewed papers & DOIs live from OpenAlex / Crossref using all ${state.members.length} AC Lab researchers' names\n• Open DOI / PDF links and copy APA citations or DOIs in one click\n• Share lab research areas, faculty roster and contact details`,
        papers: [],
        followUpQuestions: L.quickPrompts.slice(0, 3),
        source: 'live',
      };
    }

    if (/ติดต่อ|ที่อยู่|อยู่ไหน|อีเมล|email|contact|address|location|sc\.?03/i.test(q)) {
      return {
        answer: rLang === 'th'
          ? 'ติดต่อ The AC Lab ได้ที่:\n• อีเมล: raccha@kku.ac.th\n• ที่อยู่: ห้อง 3124 ชั้น 1 อาคาร SC.03 คณะวิทยาศาสตร์ มหาวิทยาลัยขอนแก่น จ.ขอนแก่น 40002'
          : 'Contact The AC Lab:\n• Email: raccha@kku.ac.th\n• Address: Room 3124, 1st Floor, SC.03 Building, Faculty of Science, Khon Kaen University, Khon Kaen 40002, Thailand.',
        papers: [],
        followUpQuestions: L.quickPrompts.slice(0, 2),
        source: 'live',
      };
    }

    if (/เกี่ยวกับ(?:แล็บ|แลป|เเล็บ|เเลป)|(?:แล็บ|แลป|เเล็บ|เเลป).*(?:ทำ|ชื่อ)|ชื่อ(?:แล็บ|แลป|เเล็บ|เเลป)|วิจัยด้านไหน|about the lab|what does.*lab do|lab name/i.test(q)) {
      return {
        answer: rLang === 'th'
          ? 'The AC Lab (คณะวิทยาศาสตร์ มหาวิทยาลัยขอนแก่น) นำโดย ศ. ดร. อรุณรัตน์ ฉวีราช ดำเนินงานวิจัย 3 ด้านหลักค่ะ:\n1. จีโนมิกส์พืช (Plant Genomics) — จีโนมคลอโรพลาสต์, DNA barcode, วิวัฒนาการพืช\n2. พฤกษเคมี (Phytochemistry) — สารสกัดและสารออกฤทธิ์จากพืชธรรมชาติ\n3. ชีวการแพทย์ (Biomedical Research) — ฤทธิ์ต้านมะเร็ง, ภูมิคุ้มกัน, ความเป็นพิษ และกลไกระดับโมเลกุล\n\nลองกดค้นหางานวิจัยพร้อม DOI ของทีมแล็บด้านล่างได้เลยค่ะ!'
          : 'The AC Lab at Khon Kaen University (led by Prof. Dr. Arunrat Chaveerach) connects three core fields:\n1. Plant Genomics — chloroplast genomes, DNA barcoding & phylogenetics\n2. Phytochemistry — natural compounds & plant chemical profiling\n3. Biomedical Research — bioactivity, toxicity testing & molecular mechanisms.',
        papers: state.papers.slice(0, 3).map(p => ({ ...p, sourceTag: 'lab' })),
        followUpQuestions: L.quickPrompts.slice(0, 3),
        source: 'live',
      };
    }

    if (/หัวหน้าแล็บ|หัวหน้าทีม|ทีมวิจัย|สมาชิก.*ใคร|คนในแล็บ|คนในเเลป|who leads|principal investigator|\bteam\b|\bmember/i.test(q) && !/เปเปอร์|วิจัย|doi|paper|publication/i.test(q)) {
      const mentionedMembers = detectMentionedMembers(query);
      const cards = mentionedMembers.length ? mentionedMembers.slice(0, 6) : state.members.slice(0, 6);
      const teamHref = assetURL(rLang === 'th' ? 'th/team/' : 'en/team/');
      return {
        answer: rLang === 'th'
          ? `นี่คือสมาชิกของทีมวิจัย The AC Lab (${state.members.length} ท่าน) ค่ะ สามารถกดดูโปรไฟล์หรือค้นหางานวิจัยพร้อม DOI จากการ์ดด้านล่างได้เลยนะคะ!`
          : `Here are the researchers from The AC Lab (${state.members.length} members indexed). Click any card below to view their profile or pull live publications & DOIs!`,
        papers: [],
        memberCards: cards,
        suggestedLinks: [{ label: rLang === 'th' ? 'เปิดหน้าทีมวิจัยทั้งหมด' : 'View Full Team Page', url: teamHref }],
        followUpQuestions: L.quickPrompts.slice(0, 3),
        source: 'live',
      };
    }

    // 1.4 Client-side fallback Wikimedia image lookup if user explicitly asks for images
    if (/ขอรูป|ขอภาพ|ดูรูป|ดูภาพ|แสดงรูป|แสดงภาพ|image|photo|picture|diagram/i.test(q)) {
      const topic = extractTopicKeywords(query, detectMentionedMembers(query)) || 'Chloroplast genome';
      try {
        const wmUrl = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(topic)}&gsrlimit=4&prop=imageinfo&iiprop=url|mime&iiurlwidth=680&format=json&origin=*`;
        const res = await fetch(wmUrl, { signal: AbortSignal.timeout(5000) });
        if (res.ok) {
          const data = await res.json();
          const mediaItems = Object.values(data?.query?.pages || [])
            .map(p => {
              const info = p?.imageinfo?.[0];
              const url = info?.thumburl || info?.url || '';
              if (!url || !/^image\/(jpeg|png|webp|svg\+xml)$/i.test(info?.mime || '')) return null;
              return {
                url,
                title: String(p.title || topic).replace(/^File:/i, '').replace(/\.[^.]+$/, '').replace(/_/g, ' ').slice(0, 80),
                caption: topic,
                sourceLabel: 'Wikimedia Commons',
                sourceUrl: info?.descriptionurl || url,
                kind: 'science',
              };
            })
            .filter(Boolean)
            .slice(0, 3);
          if (mediaItems.length) {
            return {
              answer: rLang === 'th'
                ? `น้อง Genome หาภาพประกอบที่เกี่ยวข้องกับ "${topic}" มาให้แล้วค่ะ กดที่รูปเพื่อขยายดูภาพเต็มได้เลยนะคะ!`
                : `Here are verified visuals related to "${topic}". Click any image to view it full-size!`,
              papers: [],
              mediaItems,
              followUpQuestions: L.quickPrompts.slice(0, 2),
              source: 'live',
            };
          }
        }
      } catch (_) {}
    }

    // 1.5 General knowledge / science definition questions ("chloroplast genome คือไร" etc.)
    const scienceAns = await tryGeneralScienceAnswer(query, rLang);
    if (scienceAns) return scienceAns;

    // 2. Otherwise -> LIVE search using all lab members' names + DOI extraction!
    return await liveLabResearchSearch(query, rLang);
  }

  // Capture live visible content of ANY current page (including shop, portfolio, or brand-new future pages!)
  function captureCurrentPageSnapshot() {
    try {
      const title = document.title || '';
      const description = document.querySelector('meta[name="description"]')?.content || '';
      const mainEl = document.querySelector('main') || document.body;
      const clone = mainEl.cloneNode(true);
      clone.querySelectorAll('script, style, svg, #nong-genome-bar, #nong-genome-fab, #nong-genome-drawer, .ng-welcome-stage').forEach(n => n.remove());
      const excerpt = (clone.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 1800);
      const seenHref = new Set();
      const links = [...document.querySelectorAll('header nav a[href], .desktop-nav a[href], .reward-menu a[href], footer a[href]')]
        .map(a => {
          const label = (a.textContent || '').trim();
          let href = a.getAttribute('href') || '';
          try { href = new URL(href, location.href).href; } catch (_) {}
          return { label, href };
        })
        .filter(x => {
          if (!x.label || !x.href || seenHref.has(x.href)) return false;
          seenHref.add(x.href);
          return true;
        })
        .slice(0, 22);
      return { title, description, excerpt, links };
    } catch (_) {
      return null;
    }
  }

  async function askNongGenome(question) {
    const rLang = detectReplyLang(question);

    if (cfg.endpoint) {
      const compactCatalog = state.papers.map(p => ({
        id: p.id, title: p.title, authors: p.authors, journal: p.journal,
        year: p.year, doi: p.doi, topics: p.topics,
        summary_th: p.summary?.th || '', summary_en: p.summary?.en || '',
      }));
      // Use CORS-safelisted text/plain JSON body (zero OPTIONS preflight!)
      try {
        const res = await fetch(cfg.endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
          signal: AbortSignal.timeout(cfg.timeoutMs),
          body: JSON.stringify({
            question,
            language: rLang,
            page: location.pathname,
            pageSnapshot: captureCurrentPageSnapshot(),
            history: state.history.slice(-8),
            catalog: compactCatalog,
            members: state.members.map(m => ({
              id: m.id, en: m.en, th: m.th, group: m.group,
              academicTitle: m.academicTitle, position: m.position,
              affiliation: m.affiliation, expertise: m.expertise,
              email: m.email, photo: m.photo, sourceUrl: m.sourceUrl,
            })),
          }),
        });
        if (!res.ok) {
          const errBody = await res.text().catch(() => '');
          state.lastError = res.status === 401
            ? 'HTTP 401 (ปิด Verify JWT บน Supabase)'
            : res.status === 404
            ? 'HTTP 404 (ยังไม่พบฟังก์ชัน nong-genome)'
            : res.status === 503
            ? 'HTTP 503 (ยังไม่ได้ใส่ GEMINI_API_KEY)'
            : `HTTP ${res.status}`;
          updateModeBadge();
          console.warn('[Nong Genome] Gemini Edge Function returned HTTP', res.status, errBody.slice(0, 200));
          throw new Error(state.lastError);
        }
        const data = await res.json();
        if (!data || typeof data.answer !== 'string') throw new Error('Invalid AI payload');
        state.mode = 'gemini';
        state.lastError = '';
        updateModeBadge();

        // Combine matched local papers + live external DOI papers returned by Edge Function
        const matchedLocal = (Array.isArray(data.matchedPaperIds) ? data.matchedPaperIds : [])
          .map(id => state.papers.find(p => p.id === id))
          .filter(Boolean)
          .map(p => ({ ...p, sourceTag: 'lab' }));
        const externalPapers = Array.isArray(data.externalPapers) ? data.externalPapers : [];
        return {
          answer: data.answer,
          papers: mergePapers(matchedLocal, externalPapers),
          memberCards: Array.isArray(data.memberCards) ? data.memberCards : [],
          mediaItems: Array.isArray(data.mediaItems) ? data.mediaItems : [],
          suggestedLinks: Array.isArray(data.suggestedLinks) ? data.suggestedLinks : [],
          infoCards: Array.isArray(data.infoCards) ? data.infoCards : [],
          authorStats: Array.isArray(data.authorStats) ? data.authorStats : [],
          webSources: Array.isArray(data.webSources) ? data.webSources : [],
          followUpQuestions: Array.isArray(data.followUpQuestions) ? data.followUpQuestions.slice(0, 3) : [],
          source: 'gemini',
        };
      } catch (err) {
        if (!state.lastError) state.lastError = err?.message || 'Network/CORS';
        updateModeBadge();
        console.warn('[Nong Genome] Using live OpenAlex/Crossref fallback:', err?.message || err);
      }
    }

    return await localOrLiveFallback(question);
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
    const dest = assetURL((state.lang === 'th' ? 'th/publications/' : 'en/publications/') + '#paper-' + paperId);
    location.assign(dest);
  }

  function openLightbox(item) {
    if (!item?.url) return;
    const prev = document.getElementById('ng-lightbox');
    if (prev) prev.remove();

    const lb = el('div', 'ng-lightbox');
    lb.id = 'ng-lightbox';
    lb.setAttribute('role', 'dialog');
    lb.setAttribute('aria-modal', 'true');

    const inner = el('div', 'ng-lightbox-inner');
    const closeBtn = el('button', 'ng-lightbox-close', '×');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', t().close);
    closeBtn.addEventListener('click', () => lb.remove());

    const img = el('img', 'ng-lightbox-img');
    img.src = item.url;
    img.alt = item.title || '';

    const foot = el('div', 'ng-lightbox-foot');
    const copyBox = el('div', 'ng-lightbox-copy');
    if (item.title) copyBox.append(el('strong', '', item.title));
    if (item.caption) copyBox.append(el('span', '', item.caption));
    foot.append(copyBox);

    if (item.sourceUrl && /^https?:\/\//i.test(item.sourceUrl)) {
      const link = el('a', 'ng-paper-btn is-primary', (item.sourceLabel || 'Source') + ' ↗');
      link.href = item.sourceUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      foot.append(link);
    }

    inner.append(closeBtn, img, foot);
    lb.append(inner);
    lb.addEventListener('click', e => { if (e.target === lb) lb.remove(); });
    document.body.append(lb);
  }

  function buildMemberCard(m) {
    const isTh = state.lang === 'th';
    const card = el('div', 'ng-member-card');

    const head = el('div', 'ng-member-head');
    if (m.photo) {
      const img = el('img', 'ng-member-photo');
      img.src = m.photo;
      img.alt = m.en || m.th || '';
      img.loading = 'lazy';
      img.decoding = 'async';
      img.addEventListener('error', () => {
        const initials = (m.en || m.th || 'AC').split(/\s+/).map(s => s[0]).join('').slice(0, 2).toUpperCase();
        img.replaceWith(el('span', 'ng-member-monogram', initials));
      }, { once: true });
      head.append(img);
    } else {
      const initials = (m.en || m.th || 'AC').split(/\s+/).map(s => s[0]).join('').slice(0, 2).toUpperCase();
      head.append(el('span', 'ng-member-monogram', initials));
    }

    const info = el('div', 'ng-member-info');
    const groupLabels = {
      pi: isTh ? 'อาจารย์ / นักวิจัยหลัก' : 'Principal Investigator',
      collaboration: isTh ? 'นักวิจัยร่วม' : 'Collaborator',
      phd: isTh ? 'นักศึกษาปริญญาเอก' : 'Ph.D. Student',
      master: isTh ? 'นักศึกษาปริญญาโท' : 'Master Student',
      bachelor: isTh ? 'นักศึกษาปริญญาตรี' : 'Undergraduate',
      internship: isTh ? 'นักศึกษาฝึกงาน' : 'Intern',
      alumni: isTh ? 'ศิษย์เก่า' : 'Alumni',
    };
    const posText = (isTh ? (m.position?.th || m.position?.en) : (m.position?.en || m.position?.th)) || groupLabels[m.group] || (isTh ? 'สมาชิกแล็บ' : 'Lab Member');
    info.append(el('span', 'ng-member-role', posText));

    const acTitle = isTh ? (m.academicTitle?.th || m.academicTitle?.en || '') : (m.academicTitle?.en || m.academicTitle?.th || '');
    const mainName = isTh ? (m.th || m.en) : (m.en || m.th);
    const fullName = acTitle && !mainName.startsWith(acTitle) ? `${acTitle} ${mainName}` : mainName;
    info.append(el('div', 'ng-member-name', fullName));
    if (isTh && m.en && m.th && m.en !== m.th) {
      info.append(el('div', 'ng-member-subname', m.en));
    }

    const aff = (isTh ? (m.affiliation?.th || m.affiliation?.en) : (m.affiliation?.en || m.affiliation?.th)) || '';
    if (aff) info.append(el('div', 'ng-member-aff', aff.replace(/\n+/g, ' · ')));
    head.append(info);
    card.append(head);

    const expList = isTh ? (m.expertise?.th || m.expertise?.en) : (m.expertise?.en || m.expertise?.th);
    if (Array.isArray(expList) && expList.length) {
      const tags = el('div', 'ng-member-tags');
      for (const tag of expList.slice(0, 4)) tags.append(el('span', 'ng-member-tag', tag));
      card.append(tags);
    }

    const actions = el('div', 'ng-paper-actions');
    const searchBtn = el('button', 'ng-paper-btn is-primary', isTh ? 'ค้นงานวิจัย + DOI' : 'Find Papers + DOI');
    searchBtn.type = 'button';
    searchBtn.addEventListener('click', () => {
      const ask = isTh ? `หางานวิจัยของ ${m.th || m.en} พร้อม DOI` : `Find publications by ${m.en || m.th} with DOIs`;
      submitQuestion(ask);
    });
    actions.append(searchBtn);

    const teamLink = el('a', 'ng-paper-btn', isTh ? 'ดูในหน้าทีม ↗' : 'Team Page ↗');
    teamLink.href = assetURL((isTh ? 'th/team/' : 'en/team/') + (m.id ? `#member-${encodeURIComponent(m.id)}` : ''));
    actions.append(teamLink);

    if (m.email) {
      const mail = el('a', 'ng-paper-btn', 'Email');
      mail.href = 'mailto:' + m.email;
      actions.append(mail);
    }

    card.append(actions);
    return card;
  }

  function buildMediaGallery(items) {
    const valid = items.filter(it => it?.url && /^https?:\/\//i.test(it.url));
    if (!valid.length) return null;
    const grid = el('div', 'ng-media-gallery' + (valid.length === 1 ? ' is-single' : ''));
    for (const item of valid.slice(0, 4)) {
      const card = el('figure', 'ng-media-card');
      const imgWrap = el('button', 'ng-media-thumb-btn');
      imgWrap.type = 'button';
      imgWrap.setAttribute('aria-label', item.title || 'Preview image');

      const img = el('img', 'ng-media-img');
      img.src = item.url;
      img.alt = item.title || '';
      img.loading = 'lazy';
      img.decoding = 'async';
      img.referrerPolicy = 'no-referrer';
      img.addEventListener('error', () => {
        card.remove();
        if (!grid.children.length) grid.remove();
      }, { once: true });

      imgWrap.append(img);
      imgWrap.addEventListener('click', () => openLightbox(item));
      card.append(imgWrap);

      const cap = el('figcaption', 'ng-media-cap');
      if (item.title) cap.append(el('div', 'ng-media-title', item.title));
      const metaRow = el('div', 'ng-media-meta');
      if (item.sourceLabel) metaRow.append(el('span', 'ng-media-src', item.sourceLabel));
      if (item.sourceUrl && /^https?:\/\//i.test(item.sourceUrl)) {
        const a = el('a', 'ng-media-link', '↗');
        a.href = item.sourceUrl;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        metaRow.append(a);
      }
      if (metaRow.children.length) cap.append(metaRow);
      card.append(cap);
      grid.append(card);
    }
    return grid;
  }

  function buildInfoCard(cardData) {
    const card = el('div', 'ng-info-card');
    if (cardData.imageUrl && /^https?:\/\//i.test(cardData.imageUrl)) {
      const img = el('img', 'ng-info-thumb');
      img.src = cardData.imageUrl;
      img.alt = cardData.title || '';
      img.loading = 'lazy';
      img.decoding = 'async';
      img.addEventListener('error', () => img.remove(), { once: true });
      img.addEventListener('click', () => openLightbox({
        url: cardData.imageUrl,
        title: cardData.title,
        caption: cardData.description || cardData.subtitle || '',
        sourceLabel: cardData.badge || 'The AC Lab',
        sourceUrl: cardData.url || '',
      }));
      card.append(img);
    }
    const body = el('div', 'ng-info-body');
    if (cardData.badge) body.append(el('span', 'ng-info-badge', cardData.badge));
    body.append(el('div', 'ng-info-title', cardData.title));
    if (cardData.subtitle) body.append(el('div', 'ng-info-sub', cardData.subtitle));
    if (cardData.description) body.append(el('div', 'ng-info-desc', cardData.description));
    if (cardData.url && /^https?:\/\//i.test(cardData.url)) {
      const a = el('a', 'ng-paper-btn is-primary', (cardData.linkLabel || (state.lang === 'th' ? 'เปิดดูเพิ่มเติม' : 'Open')) + ' ↗');
      a.href = cardData.url;
      if (!cardData.url.startsWith(location.origin)) {
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
      }
      const act = el('div', 'ng-paper-actions');
      act.append(a);
      body.append(act);
    }
    card.append(body);
    return card;
  }

  function buildPaperCard(paper) {
    const c = t();
    const card = el('div', 'ng-paper-card');
    if (paper.imageUrl && /^https?:\/\//i.test(paper.imageUrl)) {
      const figBtn = el('button', 'ng-paper-fig-wrap');
      figBtn.type = 'button';
      const figImg = el('img', 'ng-paper-fig');
      figImg.src = paper.imageUrl;
      figImg.alt = paper.title || '';
      figImg.loading = 'lazy';
      figImg.decoding = 'async';
      figImg.referrerPolicy = 'no-referrer';
      figImg.addEventListener('error', () => figBtn.remove(), { once: true });
      figBtn.append(figImg);
      figBtn.addEventListener('click', () => openLightbox({
        url: paper.imageUrl,
        title: paper.title,
        caption: `${paper.journal || ''}${paper.year ? ` (${paper.year})` : ''}`,
        sourceLabel: paper.journal || 'DOI',
        sourceUrl: cleanDOI(paper.doi) ? 'https://doi.org/' + cleanDOI(paper.doi) : (paper.pdf || ''),
      }));
      card.append(figBtn);
    }
    const meta = el('div', 'ng-paper-meta');
    if (paper.year) meta.append(el('span', 'ng-paper-year', String(paper.year)));
    if (paper.journal) meta.append(el('span', '', paper.journal));
    if (paper.sourceTag === 'openalex') meta.append(el('span', 'ng-source-tag', c.liveBadge));
    else if (paper.sourceTag === 'crossref') meta.append(el('span', 'ng-source-tag', c.crossrefBadge));
    else if (paper.sourceTag === 'lab') meta.append(el('span', 'ng-source-tag is-lab', c.labBadge));
    if (typeof paper.citedBy === 'number' && paper.citedBy > 0) {
      meta.append(el('span', 'ng-cite-count', `Cited ${paper.citedBy}`));
    }
    card.append(meta, el('div', 'ng-paper-title', paper.title));

    if (Array.isArray(paper.authors) && paper.authors.length) {
      const authText = paper.authors.slice(0, 5).join(', ') + (paper.authors.length > 5 ? ` +${paper.authors.length - 5}` : '');
      card.append(el('div', 'ng-paper-authors', authText));
    }

    const doi = cleanDOI(paper.doi);
    if (doi) {
      const doiLine = el('div', 'ng-paper-doi', 'DOI: ' + doi);
      card.append(doiLine);
    }

    const summary = paper.summary?.[state.lang] || paper.summary?.en || paper.summary?.th || '';
    if (summary) card.append(el('div', 'ng-paper-summary', summary));

    const actions = el('div', 'ng-paper-actions');
    const isLocalCatalog = state.papers.some(p => p.id === paper.id);
    if (isLocalCatalog) {
      const jump = el('button', 'ng-paper-btn is-primary', c.jumpBtn);
      jump.type = 'button';
      jump.addEventListener('click', () => jumpToPaper(paper.id));
      actions.append(jump);
    }

    if (doi) {
      const doiLink = el('a', 'ng-paper-btn' + (isLocalCatalog ? '' : ' is-primary'), c.doiBtn);
      doiLink.href = 'https://doi.org/' + doi;
      doiLink.target = '_blank';
      doiLink.rel = 'noopener noreferrer';
      actions.append(doiLink);

      const copyDoiBtn = el('button', 'ng-paper-btn', c.copyDoi);
      copyDoiBtn.type = 'button';
      copyDoiBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText('https://doi.org/' + doi);
          copyDoiBtn.textContent = c.copied;
          setTimeout(() => { copyDoiBtn.textContent = c.copyDoi; }, 1800);
        } catch (_) {}
      });
      actions.append(copyDoiBtn);
    }

    if (paper.pdf) {
      const pdf = el('a', 'ng-paper-btn', c.pdfBtn);
      pdf.href = paper.pdf;
      pdf.target = '_blank';
      pdf.rel = 'noopener noreferrer';
      actions.append(pdf);
    }

    const cite = el('button', 'ng-paper-btn', c.copyCite);
    cite.type = 'button';
    cite.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(formatAPA(paper));
        cite.textContent = c.copied;
        setTimeout(() => { cite.textContent = c.copyCite; }, 1800);
      } catch (_) {}
    });
    actions.append(cite);

    card.append(actions);
    return card;
  }

  let inlineBar, inlineInput, chipsWrap, fab, backdrop, drawer, msgList, composerInput, sendBtn, modeDot, modeLabel, countLabel;

  function sanitizeReplyText(raw) {
    let s = String(raw || '').trim();
    if (s.startsWith('{') && /"answer"\s*:/.test(s)) {
      try {
        const parsed = JSON.parse(s);
        if (typeof parsed?.answer === 'string') return parsed.answer.trim();
      } catch (_) {
        const m = s.match(/"answer"\s*:\s*"((?:\\.|[^"\\])*)"/) || s.match(/"answer"\s*:\s*"([\s\S]+)$/);
        if (m?.[1]) {
          return m[1]
            .replace(/\\n/g, '\n')
            .replace(/\\"/g, '"')
            .replace(/\\\\/g, '\\')
            .trim();
        }
      }
    }
    return s;
  }

  function appendMessage(role, text, extra = {}) {
    const row = el('div', 'ng-msg ' + (role === 'user' ? 'is-user' : 'is-bot'));
    if (role === 'bot') row.append(makeAvatar('ng-msg-avatar'));

    const bubble = el('div', 'ng-bubble');
    if (extra.typing) {
      const dots = el('div', 'ng-typing');
      dots.append(el('span'), el('span'), el('span'));
      bubble.append(dots);
    } else {
      bubble.append(document.createTextNode(role === 'bot' ? sanitizeReplyText(text) : text));
    }

    if (Array.isArray(extra.authorStats) && extra.authorStats.length) {
      const sList = el('div', 'ng-author-stats-list');
      for (const st of extra.authorStats) {
        const card = el('div', 'ng-author-card');
        const head = el('div', 'ng-author-head');
        head.append(el('span', 'ng-author-name', st.name), el('span', 'ng-author-badge', 'OpenAlex Global'));
        const metrics = el('div', 'ng-author-metrics');
        const worksLbl = state.lang === 'th' ? 'งานวิจัยทั่วโลก' : 'Global works';
        const citesLbl = state.lang === 'th' ? 'อ้างอิงรวม' : 'Citations';
        metrics.innerHTML = `<span>${worksLbl}: <strong>${st.worksCount}</strong></span><span>${citesLbl}: <strong>${st.citedByCount}</strong></span><span>h-index: <strong>${st.hIndex}</strong></span>`;
        card.append(head, metrics);
        sList.append(card);
      }
      bubble.append(sList);
    }

    if (Array.isArray(extra.memberCards) && extra.memberCards.length) {
      const mList = el('div', 'ng-member-list');
      for (const m of extra.memberCards) mList.append(buildMemberCard(m));
      if (mList.children.length) bubble.append(mList);
    }

    if (Array.isArray(extra.mediaItems) && extra.mediaItems.length) {
      const gallery = buildMediaGallery(extra.mediaItems);
      if (gallery) bubble.append(gallery);
    }

    if (Array.isArray(extra.infoCards) && extra.infoCards.length) {
      const iList = el('div', 'ng-info-list');
      for (const cardData of extra.infoCards) {
        if (cardData?.title) iList.append(buildInfoCard(cardData));
      }
      if (iList.children.length) bubble.append(iList);
    }

    if (Array.isArray(extra.papers) && extra.papers.length) {
      const list = el('div', 'ng-paper-list');
      for (const paper of extra.papers) {
        list.append(buildPaperCard(paper));
      }
      if (list.children.length) bubble.append(list);
    }

    if (Array.isArray(extra.suggestedLinks) && extra.suggestedLinks.length) {
      const navWrap = el('div', 'ng-nav-links');
      for (const lk of extra.suggestedLinks) {
        if (!lk?.label || !lk?.url) continue;
        const a = el('a', 'ng-nav-link');
        a.href = lk.url;
        if (/^https?:\/\//i.test(lk.url) && !lk.url.startsWith(location.origin)) {
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
        }
        a.append(el('span', 'ng-nav-link-label', lk.label), el('span', 'ng-nav-link-arrow', '↗'));
        navWrap.append(a);
      }
      if (navWrap.children.length) bubble.append(navWrap);
    }

    if (Array.isArray(extra.webSources) && extra.webSources.length) {
      const wWrap = el('div', 'ng-web-sources');
      for (const src of extra.webSources) {
        if (!src?.url) continue;
        const a = el('a', 'ng-source-chip', (src.title || src.url) + ' ↗');
        a.href = src.url;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        wWrap.append(a);
      }
      if (wWrap.children.length) bubble.append(wWrap);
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
    appendMessage('bot', t().greeting(state.papers.length, state.members.length), {
      followUpQuestions: pickFreshPrompts(state.lang),
    });
  }

  async function submitQuestion(raw) {
    const question = String(raw || '').trim();
    if (!question || state.loading) return;
    const detected = detectReplyLang(question);
    if (detected !== state.lang) {
      syncLanguageUI(detected);
    }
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
      papers: reply.papers,
      memberCards: reply.memberCards,
      mediaItems: reply.mediaItems,
      suggestedLinks: reply.suggestedLinks,
      infoCards: reply.infoCards,
      authorStats: reply.authorStats,
      webSources: reply.webSources,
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
    modeLabel.textContent = isGemini
      ? t().modeGemini
      : (state.lastError ? `${t().modeLive} · ${state.lastError}` : t().modeLive);
  }

  function updateCounts() {
    if (countLabel) countLabel.textContent = t().papersCount(state.papers.length, state.members.length);
  }

  function syncLanguageUI(overrideLang) {
    state.lang = overrideLang || (document.documentElement.lang === 'en' ? 'en' : 'th');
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

    fab = el('button', 'ng-fab');
    fab.type = 'button';
    fab.id = 'nong-genome-fab';
    const fabText = el('span', 'ng-fab-text');
    fabText.append(el('strong', '', t().name), el('small', '', t().fabSub));
    fab.append(makeAvatar('ng-avatar'), fabText);
    fab.addEventListener('click', () => (state.open ? closeDrawer() : openDrawer()));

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
    modeDot = el('span', 'ng-mode-dot');
    modeLabel = el('span', '', t().modeLive);
    modeStatus.append(modeDot, modeLabel);
    countLabel = el('span', '', t().papersCount(state.papers.length, state.members.length));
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

  function playWelcomeWarp(force = false) {
    if (!fab) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return;
    const seenKey = 'aclab.ng.greeted.v1';
    try {
      if (!force && sessionStorage.getItem(seenKey)) return;
      sessionStorage.setItem(seenKey, '1');
    } catch (_) {}

    // Hide corner FAB while Nong Genome pops up to greet center-stage
    fab.classList.add('is-intro-hidden');

    const stage = el('div', 'ng-welcome-stage');
    stage.setAttribute('aria-live', 'polite');

    const avatarWrap = el('div', 'ng-welcome-avatar-wrap');
    avatarWrap.append(makeAvatar('', true));

    const speech = el('div', 'ng-welcome-speech');
    const isTh = state.lang === 'th';
    speech.innerHTML = pickWelcomeSpeech(isTh);

    let finished = false;
    let t1, t2, t3;

    const finishImmediately = (openAfter = false) => {
      if (finished) return;
      finished = true;
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
      stage.remove();
      fab.classList.remove('is-intro-hidden');
      if (openAfter) openDrawer();
    };

    avatarWrap.addEventListener('click', () => finishImmediately(true));
    speech.addEventListener('click', () => finishImmediately(true));

    stage.append(avatarWrap, speech);
    document.body.append(stage);

    // Phase 1: Pop in to greet
    requestAnimationFrame(() => {
      avatarWrap.classList.add('is-visible');
      t1 = setTimeout(() => speech.classList.add('is-visible'), 220);
    });

    // Phase 2: Fade speech & warp avatar smoothly down into the bottom-right FAB
    t2 = setTimeout(() => {
      if (finished || state.open) { finishImmediately(false); return; }
      speech.classList.remove('is-visible');
      speech.classList.add('is-hiding');

      // Measure exact center-to-FAB trajectory
      const aRect = avatarWrap.getBoundingClientRect();
      const fRect = fab.getBoundingClientRect();
      const dx = (fRect.left + fRect.width / 2) - (aRect.left + aRect.width / 2);
      const dy = (fRect.top + fRect.height / 2) - (aRect.top + aRect.height / 2);
      const scale = fRect.width / aRect.width;

      avatarWrap.classList.add('is-warping');
      requestAnimationFrame(() => {
        avatarWrap.style.transform = `translate(${dx}px, ${dy}px) scale(${scale.toFixed(3)})`;
        avatarWrap.style.opacity = '0.2';
      });

      // Phase 3: Land inside the circular FAB with elastic bounce + teal ripple ring
      t3 = setTimeout(() => {
        if (finished) return;
        finished = true;
        stage.remove();
        fab.classList.remove('is-intro-hidden');
        fab.classList.remove('is-landed');
        void fab.offsetWidth;
        fab.classList.add('is-landed');
        setTimeout(() => fab.classList.remove('is-landed'), 1100);
      }, 640);
    }, 2700);
  }

  function init() {
    readDataFromPage();
    mountUI();
    refreshFromLiveSources();
    setTimeout(() => playWelcomeWarp(false), 650);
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
    replayIntro: () => playWelcomeWarp(true),
    setLogo(url) {
      cfg.logo = url;
      cfg.logoLarge = url;
      document.querySelectorAll('.ng-avatar, .ng-msg-avatar').forEach(img => { img.src = url; });
    },
  };
})();
