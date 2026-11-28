/* ==========================================================================
   The AC Lab · Nong Genome Autonomous Daily Lab Blog UI
   Loads daily AI-authored articles from Supabase (aclab_genome_blog),
   auto-triggers today's fresh article if not yet published today (Asia/Bangkok),
   and provides a full bilingual editorial reader + chat integration.
   ========================================================================== */
(() => {
  'use strict';

  const currentScript = document.currentScript || document.querySelector('script[src*="genome-blog.js"]');
  const scriptSrc = currentScript ? currentScript.getAttribute('src') || '' : '';
  const assetPrefix = scriptSrc.includes('assets/')
    ? scriptSrc.slice(0, scriptSrc.indexOf('assets/'))
    : '../';
  const logoSrc = assetPrefix + 'assets/nong-genome-logo-128.png';
  const fallbackCover = assetPrefix + 'assets/bento-botanical.jpg';

  const COPY = {
    th: {
      title: 'คอลัมน์บล็อกประจำวันโดย น้อง Genome',
      dailyBadge: 'เขียนใหม่ทุกวัน',
      sub: 'น้อง Genome คิดหัวข้อและเขียนบทความใหม่ไม่ซ้ำกันทุกวัน ทั้งสรุปงานวิจัยจากแล็บ เทรนด์วิทยาศาสตร์โลก และเกร็ดความรู้ชีววิทยา',
      todayTag: 'บทความประจำวันนี้',
      minRead: (m) => `อ่าน ~${m} นาที`,
      readFull: 'อ่านบทความฉบับเต็ม →',
      askGenome: 'คุยกับน้อง Genome เรื่องนี้',
      writing: 'น้อง Genome กำลังคิดหัวข้อและเขียนบทความใหม่ประจำวันนี้ให้ค่ะ รอสักครู่นะคะ...',
      dateChip: (d) => `ฉบับวันต่อวัน · ${d}`,
      takeaways: 'สรุปประเด็นสำคัญ (Key Takeaways)',
      signoffTitle: 'บันทึกท้ายบทความจาก น้อง Genome',
      sources: 'แหล่งอ้างอิง & DOI',
      divider: 'บทความจากสมาชิกและกองบรรณาธิการแล็บ',
      empty: 'คอลัมน์วันต่อวันโดย น้อง Genome พร้อมทำงานแล้วค่ะ — เมื่อ Deploy ฟังก์ชัน genome-blog-daily บน Supabase บทความประจำวันนี้จะปรากฏทันทีค่ะ',
      askTemplate: (title) => `ช่วยเล่าเพิ่มเติมหรือแลกเปลี่ยนความรู้เกี่ยวกับบทความ "${title}" ที่น้อง Genome เขียนหน่อยครับ`,
    },
    en: {
      title: "Nong Genome's Daily Lab Column",
      dailyBadge: 'Fresh Every Day',
      sub: 'Nong Genome autonomously writes one fresh, non-repeating science article each day — updated day by day without archiving old AI posts.',
      todayTag: "Today's Edition",
      minRead: (m) => `~${m} min read`,
      readFull: 'Read full article →',
      askGenome: 'Discuss with Nong Genome',
      writing: "Nong Genome is writing today's fresh Lab Blog article right now — just a few seconds...",
      dateChip: (d) => `Daily Edition · ${d}`,
      takeaways: 'Key Takeaways',
      signoffTitle: 'Closing Note from Nong Genome',
      sources: 'References & DOIs',
      divider: 'Articles from Lab Members & Editorial Desk',
      empty: "Nong Genome's Daily Column is ready — once the genome-blog-daily Edge Function is deployed on Supabase, today's edition will appear here automatically.",
      askTemplate: (title) => `Let's discuss your daily Lab Blog article "${title}" in more detail!`,
    },
  };

  const CACHE_KEY = 'aclab.genomeBlog.today';
  let todayPost = null;
  let isGenerating = false;
  let isLoaded = false;
  let rootEl = null;

  function getLang() {
    const l = (document.documentElement.lang || '').toLowerCase();
    return l.startsWith('en') ? 'en' : 'th';
  }

  function t() {
    return COPY[getLang()] || COPY.th;
  }

  function esc(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getBangkokToday() {
    const now = new Date(Date.now() + 7 * 60 * 60 * 1000);
    return now.toISOString().slice(0, 10);
  }

  function formatDate(ymd, lang) {
    if (!ymd) return '';
    const d = new Date(ymd + 'T00:00:00Z');
    if (Number.isNaN(d.getTime())) return ymd;
    try {
      return new Intl.DateTimeFormat(lang === 'th' ? 'th-TH' : 'en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
      }).format(d);
    } catch (_) {
      return ymd;
    }
  }

  function getSupabase() {
    const cfg = window.ACLabSupabase || {};
    return {
      url: String(cfg.url || 'https://nmzwvxdegtfartbhoixx.supabase.co').replace(/\/$/, ''),
      key: String(cfg.key || ''),
    };
  }

  function readTodayCache(today) {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.publish_date === today && parsed.title_th) return parsed;
    } catch (_) {}
    return null;
  }

  function writeTodayCache(post) {
    try {
      if (post && post.publish_date) localStorage.setItem(CACHE_KEY, JSON.stringify(post));
    } catch (_) {}
  }

  async function fetchTodayFromDB(today) {
    const { url, key } = getSupabase();
    if (!url || !key) return null;
    try {
      const headers = { apikey: key, Accept: 'application/json' };
      if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`;
      const res = await fetch(
        `${url}/rest/v1/aclab_genome_blog?publish_date=eq.${encodeURIComponent(today)}&is_published=eq.true&limit=1`,
        { headers, cache: 'no-store' },
      );
      if (!res.ok) return null;
      const data = await res.json();
      return Array.isArray(data) && data[0] ? data[0] : null;
    } catch (_) {
      return null;
    }
  }

  async function generateTodayPost() {
    const { url } = getSupabase();
    if (!url) return null;

    isGenerating = true;
    render();
    let result = null;
    try {
      const res = await fetch(`${url}/functions/v1/genome-blog-daily?auto=1`, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
        body: JSON.stringify({ action: 'generate', auto: true }),
      });
      if (res.ok) {
        const data = await res.json().catch(() => null);
        if (data && data.ok && data.post) {
          result = data.post;
          writeTodayCache(result);
        }
      }
    } catch (_) {}
    isGenerating = false;
    return result;
  }

  function openAsk(title) {
    const q = t().askTemplate(title);
    if (window.ACLabNongGenome && typeof window.ACLabNongGenome.ask === 'function') {
      if (typeof window.ACLabNongGenome.open === 'function') window.ACLabNongGenome.open();
      window.ACLabNongGenome.ask(q);
    } else {
      const fab = document.getElementById('nong-genome-fab') || document.querySelector('.ng-fab');
      if (fab) fab.click();
    }
  }

  function openReader(post) {
    if (!post) return;
    const prev = document.getElementById('gb-reader-modal');
    if (prev) prev.remove();

    const lang = getLang();
    const tr = t();
    const title = lang === 'th' ? (post.title_th || post.title_en) : (post.title_en || post.title_th);
    const summary = lang === 'th' ? (post.summary_th || post.summary_en) : (post.summary_en || post.summary_th);
    const cat = lang === 'th' ? (post.category_th || '') : (post.category_en || '');
    const note = lang === 'th' ? (post.genome_note_th || '') : (post.genome_note_en || '');
    const takeaways = lang === 'th' ? (post.key_takeaways_th || []) : (post.key_takeaways_en || []);
    const sections = Array.isArray(post.sections) ? post.sections : [];
    const sources = Array.isArray(post.sources) ? post.sources : [];
    const cover = post.cover_image_url || fallbackCover;

    const modal = document.createElement('div');
    modal.id = 'gb-reader-modal';
    modal.className = 'gb-modal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');

    const secHtml = sections.map((s) => {
      const h = lang === 'th' ? (s.heading_th || s.heading_en) : (s.heading_en || s.heading_th);
      const b = lang === 'th' ? (s.body_th || s.body_en) : (s.body_en || s.body_th);
      return `<section class="gb-reader-sec"><h3>${esc(h)}</h3><p>${esc(b)}</p></section>`;
    }).join('');

    const tkHtml = takeaways.length
      ? `<div class="gb-takeaways"><h4>${esc(tr.takeaways)}</h4><ul>${takeaways.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>`
      : '';

    const noteHtml = note
      ? `<div class="gb-signoff"><img src="${esc(logoSrc)}" alt="Nong Genome" width="44" height="44"><div><strong>${esc(tr.signoffTitle)}</strong><p>${esc(note)}</p></div></div>`
      : '';

    const srcHtml = sources.length
      ? `<div class="gb-sources"><h4>${esc(tr.sources)}</h4><div class="gb-source-list">${sources.map((s) => `<a class="gb-source-a" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.name)} ↗</a>`).join('')}</div></div>`
      : '';

    modal.innerHTML = `
      <article class="gb-reader">
        <button type="button" class="gb-reader-close" aria-label="Close">×</button>
        <img class="gb-reader-cover" src="${esc(cover)}" alt="${esc(post.cover_caption || title)}" onerror="this.onerror=null;this.src='${esc(fallbackCover)}'">
        <div class="gb-reader-inner">
          <div class="gb-meta">
            <span class="gb-badge-today">${esc(cat)}</span>
            <time datetime="${esc(post.publish_date)}">${esc(formatDate(post.publish_date, lang))}</time>
            <span class="gb-meta-dot"></span>
            <span>${esc(tr.minRead(post.reading_minutes || 3))}</span>
          </div>
          <h2 class="gb-reader-title">${esc(title)}</h2>
          <p class="gb-reader-lede">${esc(summary)}</p>
          ${secHtml}
          ${tkHtml}
          ${noteHtml}
          <div class="gb-actions" style="margin-top:18px;">
            <button type="button" class="gb-btn-primary" data-gb-reader-ask="1">${esc(tr.askGenome)}</button>
          </div>
          ${srcHtml}
        </div>
      </article>`;

    const closeModal = () => {
      modal.remove();
      document.removeEventListener('keydown', onEsc);
      if (location.hash.startsWith('#genome-post=')) {
        try { history.replaceState(null, '', location.pathname + location.search); } catch (_) {}
      }
    };
    const onEsc = (e) => { if (e.key === 'Escape') closeModal(); };

    modal.querySelector('.gb-reader-close').addEventListener('click', closeModal);
    modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });
    modal.querySelector('[data-gb-reader-ask]').addEventListener('click', () => {
      closeModal();
      openAsk(title);
    });
    document.addEventListener('keydown', onEsc);
    document.body.append(modal);

    try { history.replaceState(null, '', `#genome-post=${encodeURIComponent(post.id)}`); } catch (_) {}
  }

  function render() {
    if (!rootEl) return;
    const lang = getLang();
    const tr = t();
    const today = getBangkokToday();

    const headerHtml = `
      <div class="gb-header">
        <div class="gb-head-id">
          <img class="gb-avatar" src="${esc(logoSrc)}" alt="Nong Genome" width="48" height="48">
          <div class="gb-head-copy">
            <div class="gb-head-top">
              <span class="gb-head-title">${esc(tr.title)}</span>
              <span class="gb-daily-pill"><span class="gb-daily-dot" aria-hidden="true"></span>${esc(tr.dailyBadge)}</span>
            </div>
            <div class="gb-head-sub">${esc(tr.sub)}</div>
          </div>
        </div>
        <div class="gb-head-actions">
          <span class="gb-status-chip">${esc(tr.dateChip(formatDate(today, lang)))}</span>
        </div>
      </div>`;

    const writingHtml = isGenerating
      ? `<div class="gb-writing"><span class="gb-spinner" aria-hidden="true"></span><span>${esc(tr.writing)}</span></div>`
      : '';

    if (!isLoaded) {
      rootEl.innerHTML = `${headerHtml}${writingHtml}`;
      return;
    }

    if (!todayPost) {
      rootEl.innerHTML = `${headerHtml}${writingHtml}
        <div class="gb-writing" style="background:#f8fcfb;border-style:dashed;">
          <span>${esc(tr.empty)}</span>
        </div>
        <div class="gb-divider">${esc(tr.divider)}</div>`;
      return;
    }

    const latest = todayPost;
    const lTitle = lang === 'th' ? (latest.title_th || latest.title_en) : (latest.title_en || latest.title_th);
    const lSummary = lang === 'th' ? (latest.summary_th || latest.summary_en) : (latest.summary_en || latest.summary_th);
    const lCat = lang === 'th' ? latest.category_th : latest.category_en;
    const lNote = lang === 'th' ? (latest.genome_note_th || '') : (latest.genome_note_en || '');
    const lCover = latest.cover_image_url || fallbackCover;

    const spotHtml = `
      <article class="gb-spotlight">
        <div class="gb-spot-media" data-gb-open="1">
          <div class="gb-badges">
            <span class="gb-badge-today">${esc(tr.todayTag)}</span>
            <span class="gb-badge-cat">${esc(lCat)}</span>
          </div>
          <img src="${esc(lCover)}" alt="${esc(latest.cover_caption || lTitle)}" loading="eager" decoding="async" onerror="this.onerror=null;this.src='${esc(fallbackCover)}'">
        </div>
        <div class="gb-spot-body">
          <div class="gb-meta">
            <time datetime="${esc(latest.publish_date)}">${esc(formatDate(latest.publish_date, lang))}</time>
            <span class="gb-meta-dot"></span>
            <span>${esc(tr.minRead(latest.reading_minutes || 3))}</span>
          </div>
          <h3 class="gb-spot-title" data-gb-open="1">${esc(lTitle)}</h3>
          <p class="gb-spot-summary">${esc(lSummary)}</p>
          ${lNote ? `<div class="gb-note"><img src="${esc(logoSrc)}" alt="" width="20" height="20"><span>${esc(lNote)}</span></div>` : ''}
          <div class="gb-actions">
            <button type="button" class="gb-btn-primary" data-gb-open="1">${esc(tr.readFull)}</button>
            <button type="button" class="gb-btn-quiet" data-gb-ask="${esc(lTitle)}">${esc(tr.askGenome)}</button>
          </div>
        </div>
      </article>`;

    rootEl.innerHTML = `${headerHtml}${writingHtml}${spotHtml}<div class="gb-divider">${esc(tr.divider)}</div>`;

    rootEl.querySelectorAll('[data-gb-open]').forEach((el) => {
      el.addEventListener('click', () => openReader(todayPost));
    });

    rootEl.querySelectorAll('[data-gb-ask]').forEach((el) => {
      el.addEventListener('click', () => openAsk(el.getAttribute('data-gb-ask') || ''));
    });
  }

  function mount() {
    const filters = document.getElementById('blog-filters');
    if (!filters || !filters.parentNode) return null;
    let el = document.getElementById('genome-daily-blog');
    if (el) return el;
    el = document.createElement('section');
    el.id = 'genome-daily-blog';
    el.className = 'gb-section';
    filters.parentNode.insertBefore(el, filters);
    return el;
  }

  async function init() {
    rootEl = mount();
    if (!rootEl) return;
    const today = getBangkokToday();

    // 1. Instant local cache for today if already fetched today
    todayPost = readTodayCache(today);
    if (todayPost) {
      isLoaded = true;
      render();
    } else {
      render();
      // 2. Check optional 1-row DB cache for today, otherwise generate today's fresh edition live!
      todayPost = await fetchTodayFromDB(today);
      if (todayPost) {
        writeTodayCache(todayPost);
      } else {
        todayPost = await generateTodayPost();
      }
      isLoaded = true;
      render();
    }

    if (todayPost && location.hash.startsWith('#genome-post=')) {
      openReader(todayPost);
    }

    // Re-render smoothly when user switches TH <-> EN
    new MutationObserver(() => render()).observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['lang'],
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
