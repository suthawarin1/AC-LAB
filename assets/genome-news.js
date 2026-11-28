/* ==========================================================================
   The AC Lab · Nong Genome Real-time Facebook News Feed
   Reads AI-curated Facebook Page posts from Supabase (aclab_fb_news),
   triggers throttled background sync via Edge Function fb-news-sync,
   and integrates directly with the Nong Genome AI assistant.
   ========================================================================== */
(() => {
  'use strict';

  const FB_PAGE_URL = 'https://www.facebook.com/profile.php?id=61596337405692';
  const REFRESH_INTERVAL_MS = 180_000; // 3 minutes live poll while tab is visible
  const NEW_BADGE_DAYS = 7;

  // Detect base asset prefix cleanly across /, /th/, and /en/
  const currentScript = document.currentScript || document.querySelector('script[src*="genome-news.js"]');
  const scriptSrc = currentScript ? currentScript.getAttribute('src') || '' : '';
  const assetPrefix = scriptSrc.includes('assets/')
    ? scriptSrc.slice(0, scriptSrc.indexOf('assets/'))
    : '';
  const logoSrc = assetPrefix + 'assets/nong-genome-logo-128.png';
  const fallbackImageSrc = assetPrefix + 'assets/laboratory.jpg';

  const copy = {
    th: {
      title: 'ข่าวสารคัดสรรโดย น้อง Genome',
      subtitle: 'อัปเดตและสรุปเนื้อหาจากเพจ Facebook ของแล็บแบบเรียลไทม์',
      live: 'เรียลไทม์',
      followFb: 'ติดตามเพจ Facebook',
      all: 'ทั้งหมด',
      newTag: 'ใหม่',
      readOriginal: 'อ่านโพสต์ต้นฉบับบน Facebook',
      askGenome: 'ถามน้อง Genome',
      sourceFb: 'Facebook Page',
      emptyTitle: 'แถบข่าวสารอัตโนมัติโดย น้อง Genome พร้อมใช้งานแล้ว',
      emptyDesc: 'เมื่อเชื่อมต่อ Facebook Page Token ใน Supabase เรียบร้อยแล้ว โพสต์ใหม่จากเพจจะถูกคัดกรอง สรุป 2 ภาษา และดึงภาพมาแสดงที่นี่แบบเรียลไทม์อัตโนมัติค่ะ',
      digestLabel: 'สรุปข่าวล่าสุดโดย น้อง Genome',
      digestLead: (n, topics) => `สวัสดีค่ะ! น้อง Genome สรุปความเคลื่อนไหวล่าสุดจากเพจ The AC Lab มาให้ ${n} เรื่องเด่น ได้แก่ ${topics} — กดอ่านรายละเอียดหรือถามน้องเพิ่มเติมได้เลยนะคะ`,
      digestAsk: 'ให้ช่วยสรุปข่าวทั้งหมด',
      digestAskQuery: 'ช่วยสรุปข่าวและโพสต์ล่าสุดจากเพจ Facebook ของ The AC Lab ทั้งหมดให้ฟังหน่อยครับ',
      moreUpdates: 'คลังเรื่องราวและผลงานจากเว็บไซต์',
      askTemplate: (title) => `ช่วยเล่าเพิ่มเติมเกี่ยวกับข่าว "${title}" จากเพจ Facebook ของแล็บหน่อยครับ`,
    },
    en: {
      title: 'Curated by Nong Genome',
      subtitle: 'Real-time highlights & imagery curated from our official Facebook Page',
      live: 'Live',
      followFb: 'Follow Facebook Page',
      all: 'All',
      newTag: 'NEW',
      readOriginal: 'Read original post on Facebook',
      askGenome: 'Ask Nong Genome',
      sourceFb: 'Facebook Page',
      emptyTitle: 'Nong Genome Live Facebook News is ready',
      emptyDesc: 'Once the Facebook Page Token is added to Supabase Secrets, new posts from The AC Lab Facebook Page will be automatically curated, summarized in TH/EN, and displayed here in real time.',
      digestLabel: 'Latest Digest by Nong Genome',
      digestLead: (n, topics) => `Hi! Here are the ${n} latest highlights from The AC Lab Facebook Page: ${topics}. Click any card to read more or ask me directly!`,
      digestAsk: 'Summarize all updates',
      digestAskQuery: 'Please summarize all the latest news and posts from The AC Lab Facebook page.',
      moreUpdates: 'More stories & milestones from the website',
      askTemplate: (title) => `Tell me more about the lab news "${title}" from The AC Lab Facebook page.`,
    },
  };

  let allPosts = [];
  let activeCategory = 'all';
  let isLoaded = false;
  let rootEl = null;

  function getLang() {
    const htmlLang = (document.documentElement.lang || '').toLowerCase();
    if (htmlLang.startsWith('th')) return 'th';
    if (htmlLang.startsWith('en')) return 'en';
    return location.pathname.includes('/th') ? 'th' : 'en';
  }

  function t() {
    return copy[getLang()] || copy.en;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function safeUrl(url, fallback = FB_PAGE_URL) {
    try {
      const parsed = new URL(url, location.href);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.href;
    } catch (_) {}
    return fallback;
  }

  function formatDate(iso, lang) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    try {
      return new Intl.DateTimeFormat(lang === 'th' ? 'th-TH' : 'en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      }).format(d);
    } catch (_) {
      return iso.slice(0, 10);
    }
  }

  function isRecent(iso) {
    if (!iso) return false;
    const ms = Date.now() - new Date(iso).getTime();
    return ms >= 0 && ms <= NEW_BADGE_DAYS * 86_400_000;
  }

  function getSupabaseConfig() {
    const cfg = window.ACLabSupabase || {};
    return {
      url: String(cfg.url || 'https://nmzwvxdegtfartbhoixx.supabase.co').replace(/\/$/, ''),
      key: String(cfg.key || ''),
    };
  }

  async function fetchCuratedPosts() {
    const { url, key } = getSupabaseConfig();
    if (!url || !key) return [];
    try {
      const endpoint =
        `${url}/rest/v1/aclab_fb_news` +
        `?select=fb_post_id,permalink_url,posted_at,title_th,title_en,summary_th,summary_en,ai_highlight_th,ai_highlight_en,category_key,category_th,category_en,image_url,image_alt` +
        `&is_relevant=eq.true&is_published=eq.true&order=posted_at.desc&limit=12`;
      const headers = {
        apikey: key,
        Accept: 'application/json',
      };
      // Only send Authorization Bearer when using legacy JWT anon key (NOT sb_publishable_ keys!)
      if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`;
      const res = await fetch(endpoint, {
        headers,
        cache: 'no-store',
      });
      if (!res.ok) return [];
      const data = await res.json();
      return Array.isArray(data) ? data : [];
    } catch (_) {
      return [];
    }
  }

  // Silently trigger throttled server-side sync (server enforces 5-min cooldown)
  async function triggerBackgroundSync() {
    const { url } = getSupabaseConfig();
    if (!url) return false;
    try {
      const res = await fetch(`${url}/functions/v1/fb-news-sync?auto=1`, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
        body: JSON.stringify({ action: 'sync', auto: true }),
      });
      if (!res.ok) return false;
      const data = await res.json().catch(() => null);
      return Boolean(data && data.ok && Number(data.processed || 0) > 0);
    } catch (_) {
      return false;
    }
  }

  function mountContainer() {
    const newsSection = document.getElementById('news');
    const newsGrid = document.getElementById('news-grid');
    if (!newsSection || !newsGrid) return null;

    let existing = document.getElementById('genome-fb-news');
    if (existing) return existing;

    const container = document.createElement('div');
    container.id = 'genome-fb-news';
    container.className = 'gn-wrap';
    newsGrid.parentNode.insertBefore(container, newsGrid);
    return container;
  }

  function render() {
    if (!rootEl) return;
    const lang = getLang();
    const tr = t();

    const fbIconSvg = `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13.5 21v-8.2h2.7l.4-3.2h-3.1V7.5c0-.9.3-1.6 1.6-1.6h1.7V3.1c-.3 0-1.3-.1-2.5-.1-2.4 0-4.1 1.5-4.1 4.2v2.4H7.5v3.2h2.7V21h3.3Z"/></svg>`;
    const extArrowSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M9 7h8v8"/></svg>`;

    const barHtml = `
      <div class="gn-bar">
        <div class="gn-identity">
          <img class="gn-avatar" src="${escapeHtml(logoSrc)}" alt="Nong Genome" width="38" height="38" loading="lazy">
          <div class="gn-id-copy">
            <div class="gn-id-top">
              <span class="gn-id-title">${escapeHtml(tr.title)}</span>
              <span class="gn-live-pill"><span class="gn-live-dot" aria-hidden="true"></span>${escapeHtml(tr.live)}</span>
            </div>
            <span class="gn-id-sub">${escapeHtml(tr.subtitle)}</span>
          </div>
        </div>
        <div class="gn-bar-actions">
          <a class="gn-fb-link" href="${escapeHtml(FB_PAGE_URL)}" target="_blank" rel="noopener noreferrer">
            ${fbIconSvg}
            <span>${escapeHtml(tr.followFb)}</span>
            ${extArrowSvg}
          </a>
        </div>
      </div>`;

    if (!isLoaded) {
      rootEl.innerHTML = `${barHtml}
        <div class="gn-grid" aria-busy="true">
          <div class="gn-skeleton"></div>
          <div class="gn-skeleton"></div>
          <div class="gn-skeleton"></div>
        </div>`;
      return;
    }

    if (!allPosts.length) {
      rootEl.innerHTML = `${barHtml}
        <div class="gn-empty">
          <div>
            <strong>${escapeHtml(tr.emptyTitle)}</strong><br>
            <span>${escapeHtml(tr.emptyDesc)}</span>
          </div>
          <a class="gn-fb-link" href="${escapeHtml(FB_PAGE_URL)}" target="_blank" rel="noopener noreferrer">
            ${fbIconSvg}
            <span>${escapeHtml(tr.followFb)}</span>
            ${extArrowSvg}
          </a>
        </div>`;
      return;
    }

    // Build category filter chips only from categories present in live data
    const catMap = new Map();
    allPosts.forEach((p) => {
      const key = p.category_key || 'lab';
      if (!catMap.has(key)) {
        catMap.set(key, lang === 'th' ? (p.category_th || 'ข่าวสารแล็บ') : (p.category_en || 'Lab Update'));
      }
    });
    if (activeCategory !== 'all' && !catMap.has(activeCategory)) activeCategory = 'all';

    let filtersHtml = '';
    if (catMap.size > 1) {
      const chips = [
        `<button type="button" class="gn-chip" data-gn-cat="all" aria-pressed="${activeCategory === 'all'}">${escapeHtml(tr.all)} (${allPosts.length})</button>`,
      ];
      catMap.forEach((label, key) => {
        const count = allPosts.filter((p) => (p.category_key || 'lab') === key).length;
        chips.push(
          `<button type="button" class="gn-chip" data-gn-cat="${escapeHtml(key)}" aria-pressed="${activeCategory === key}">${escapeHtml(label)} (${count})</button>`
        );
      });
      filtersHtml = `<div class="gn-filters" role="group" aria-label="News categories">${chips.join('')}</div>`;
    }

    const visiblePosts = activeCategory === 'all'
      ? allPosts
      : allPosts.filter((p) => (p.category_key || 'lab') === activeCategory);

    const cardsHtml = visiblePosts.slice(0, 6).map((post, idx) => {
      const title = lang === 'th' ? (post.title_th || post.title_en) : (post.title_en || post.title_th);
      const summary = lang === 'th' ? (post.summary_th || post.summary_en) : (post.summary_en || post.summary_th);
      const highlight = lang === 'th' ? (post.ai_highlight_th || '') : (post.ai_highlight_en || '');
      const catLabel = lang === 'th' ? (post.category_th || 'ข่าวสารแล็บ') : (post.category_en || 'Lab Update');
      const imgUrl = post.image_url ? safeUrl(post.image_url, fallbackImageSrc) : fallbackImageSrc;
      const postUrl = safeUrl(post.permalink_url, FB_PAGE_URL);
      const dateStr = formatDate(post.posted_at, lang);
      const featuredClass = idx === 0 && visiblePosts.length >= 2 ? ' is-featured' : '';
      const newBadge = isRecent(post.posted_at) ? `<span class="gn-badge-new">${escapeHtml(tr.newTag)}</span>` : '';

      return `
        <article class="gn-card${featuredClass}">
          <a class="gn-media" href="${escapeHtml(postUrl)}" target="_blank" rel="noopener noreferrer" tabindex="-1">
            <div class="gn-media-badges">
              <span class="gn-badge-cat">${escapeHtml(catLabel)}</span>
              ${newBadge}
            </div>
            <img src="${escapeHtml(imgUrl)}" alt="${escapeHtml(post.image_alt || title)}" loading="${idx === 0 ? 'eager' : 'lazy'}" decoding="async" onerror="this.onerror=null;this.src='${escapeHtml(fallbackImageSrc)}'">
          </a>
          <div class="gn-body">
            <div class="gn-meta">
              <span>${escapeHtml(tr.sourceFb)}</span>
              ${dateStr ? `<span class="gn-meta-dot" aria-hidden="true"></span><time datetime="${escapeHtml(post.posted_at)}">${escapeHtml(dateStr)}</time>` : ''}
            </div>
            <h3 class="gn-title">${escapeHtml(title)}</h3>
            <p class="gn-summary">${escapeHtml(summary)}</p>
            ${highlight ? `<div class="gn-note"><img src="${escapeHtml(logoSrc)}" alt="" width="18" height="18" loading="lazy"><span>${escapeHtml(highlight)}</span></div>` : ''}
            <div class="gn-actions">
              <a class="gn-read-link" href="${escapeHtml(postUrl)}" target="_blank" rel="noopener noreferrer">
                <span>${escapeHtml(tr.readOriginal)}</span>
                ${extArrowSvg}
              </a>
              <button type="button" class="gn-ask-btn" data-gn-ask="${escapeHtml(title)}">
                <span>${escapeHtml(tr.askGenome)}</span>
              </button>
            </div>
          </div>
        </article>`;
    }).join('');

    // Nong Genome AI Digest summary bar across the latest Facebook posts
    const topTitles = allPosts.slice(0, 3).map((p) => {
      const ttl = lang === 'th' ? (p.title_th || p.title_en) : (p.title_en || p.title_th);
      return `“${ttl.length > 52 ? ttl.slice(0, 49) + '…' : ttl}”`;
    }).join(', ');
    const digestHtml = `
      <div class="gn-digest">
        <img class="gn-digest-avatar" src="${escapeHtml(logoSrc)}" alt="Nong Genome" width="34" height="34" loading="lazy">
        <div class="gn-digest-copy">
          <span class="gn-digest-label">${escapeHtml(tr.digestLabel)}</span>
          <p class="gn-digest-text">${escapeHtml(tr.digestLead(allPosts.length, topTitles))}</p>
        </div>
        <button type="button" class="gn-digest-btn" data-gn-digest="1">${escapeHtml(tr.digestAsk)} →</button>
      </div>`;

    const dividerHtml = `<div class="gn-divider-label">${escapeHtml(tr.moreUpdates)}</div>`;

    rootEl.innerHTML = `${barHtml}${digestHtml}${filtersHtml}<div class="gn-grid">${cardsHtml}</div>${dividerHtml}`;

    const digestBtn = rootEl.querySelector('[data-gn-digest]');
    if (digestBtn) {
      digestBtn.addEventListener('click', () => {
        if (window.ACLabNongGenome && typeof window.ACLabNongGenome.ask === 'function') {
          if (typeof window.ACLabNongGenome.open === 'function') window.ACLabNongGenome.open();
          window.ACLabNongGenome.ask(tr.digestAskQuery);
        } else {
          const fab = document.getElementById('nong-genome-fab') || document.querySelector('.ng-fab');
          if (fab) fab.click();
        }
      });
    }

    // Bind category filter buttons
    rootEl.querySelectorAll('[data-gn-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeCategory = btn.getAttribute('data-gn-cat') || 'all';
        render();
      });
    });

    // Bind "Ask Nong Genome" buttons
    rootEl.querySelectorAll('[data-gn-ask]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const title = btn.getAttribute('data-gn-ask') || '';
        const question = tr.askTemplate(title);
        if (window.ACLabNongGenome && typeof window.ACLabNongGenome.ask === 'function') {
          if (typeof window.ACLabNongGenome.open === 'function') window.ACLabNongGenome.open();
          window.ACLabNongGenome.ask(question);
        } else {
          const fab = document.getElementById('ng-fab') || document.querySelector('.ng-fab');
          if (fab) fab.click();
        }
      });
    });
  }

  async function refresh(withBackgroundSync = false) {
    const fresh = await fetchCuratedPosts();
    allPosts = fresh;
    isLoaded = true;
    render();

    if (withBackgroundSync) {
      const hasNew = await triggerBackgroundSync();
      if (hasNew) {
        const updated = await fetchCuratedPosts();
        if (updated.length) {
          allPosts = updated;
          render();
        }
      }
    }
  }

  function init() {
    rootEl = mountContainer();
    if (!rootEl) return;
    render();
    refresh(true);

    // Re-render smoothly when user switches TH <-> EN on homepage
    document.addEventListener('aclab:language', () => render());

    // Live polling every 3 minutes when tab is visible
    setInterval(() => {
      if (!document.hidden) refresh(true);
    }, REFRESH_INTERVAL_MS);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
