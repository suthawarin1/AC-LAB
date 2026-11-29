/* ==========================================================================
   The AC Lab · Site Manager Upgrade & Nong Genome AI Studio Copilot
   Features:
     1. Live Operations Command Strip (Facebook News, Daily Blog, Services, Drafts)
     2. Inline AI Bilingual Translator & Copy Polisher on every TH/EN field
     3. 1-Click DOI Auto-Import into Publications (OpenAlex + Crossref + Gemini TH/EN Summary)
     4. Nong Genome Admin Copilot Drawer (Chat with active CMS draft context + Live Ops Console)
   ========================================================================== */
(() => {
  'use strict';

  const LOGO_SRC = '../assets/nong-genome-logo-128.png';

  function getSupabase() {
    const cfg = window.ACLabSupabase || {};
    const url = String(cfg.url || 'https://nmzwvxdegtfartbhoixx.supabase.co').replace(/\/$/, '');
    const key = String(cfg.key || '');
    return { url, key };
  }

  function restHeaders() {
    const { key } = getSupabase();
    const h = { apikey: key, Accept: 'application/json' };
    if (key.startsWith('eyJ')) h.Authorization = 'Bearer ' + key;
    return h;
  }

  function getBangkokToday() {
    return new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
  }

  async function callNongGenomeAI(prompt, history = []) {
    const { url } = getSupabase();
    const ctx = window.ACLabManagerStudio?.getActiveContext?.() || null;
    const res = await fetch(`${url}/functions/v1/nong-genome-`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body: JSON.stringify({
        question: prompt,
        language: /[\u0E00-\u0E7F]/.test(prompt) ? 'th' : 'en',
        page: '/manager/' + (ctx?.pageId || ''),
        pageSnapshot: ctx
          ? {
              title: `Site Manager · Editing ${ctx.pageTitleTh} (${ctx.pageTitleEn})`,
              description: `Mode: ${ctx.mode}, Section: ${ctx.group}`,
              excerpt: JSON.stringify(ctx.settings || {}).slice(0, 1600),
              links: [],
            }
          : null,
        history: history.slice(-6),
        catalog: [],
        members: [],
      }),
    });
    if (!res.ok) throw new Error(`Nong Genome HTTP ${res.status}`);
    const data = await res.json();
    let answer = String(data?.answer || '').trim();
    if (answer.startsWith('{') && /"answer"\s*:/.test(answer)) {
      try { answer = JSON.parse(answer).answer || answer; } catch (_) {}
    }
    return { answer, data };
  }

  // =========================================================================
  // 1. Live Operations Command Strip (Above Page Hero)
  // =========================================================================
  let opsStrip = null;
  let fbCountEl, fbSubEl, blogValEl, blogSubEl, draftValEl, opsLogEl;

  function mountOpsStrip() {
    const workspace = document.getElementById('workspace');
    const hero = workspace?.querySelector('.page-hero');
    if (!workspace || !hero || document.getElementById('mg-ops-strip')) return;

    opsStrip = document.createElement('section');
    opsStrip.id = 'mg-ops-strip';
    opsStrip.className = 'mg-ops-strip';
    opsStrip.setAttribute('aria-label', 'Nong Genome Operations');

    opsStrip.innerHTML = `
      <div class="mg-op-card is-genome">
        <div class="mg-op-top">
          <span class="mg-op-label">AI Studio Copilot</span>
          <span class="mg-live-dot" style="background:#80cbc4;"></span>
        </div>
        <div>
          <div class="mg-op-val">น้อง Genome พร้อมช่วย</div>
          <div class="mg-op-sub">ช่วยแปลไทย–อังกฤษ ร่างข่าว ตรวจหน้าเว็บ และนำเข้า DOI</div>
        </div>
        <button type="button" class="mg-op-btn" id="mg-open-copilot-card">เปิดผู้ช่วย น้อง Genome →</button>
      </div>

      <div class="mg-op-card">
        <div class="mg-op-top">
          <span class="mg-op-label">Facebook News Feed</span>
          <span class="mg-live-dot"></span>
        </div>
        <div>
          <div class="mg-op-val" id="mg-fb-val">กำลังโหลด...</div>
          <div class="mg-op-sub" id="mg-fb-sub">คัดกรองข่าว + รูปถาวรจากเพจ The AC Lab</div>
        </div>
        <button type="button" class="mg-op-btn" id="mg-fb-sync-btn">↻ ซิงก์โพสต์ Facebook</button>
      </div>

      <div class="mg-op-card">
        <div class="mg-op-top">
          <span class="mg-op-label">Daily Lab Blog (วันต่อวัน)</span>
          <span class="mg-live-dot"></span>
        </div>
        <div>
          <div class="mg-op-val" id="mg-blog-val">กำลังตรวจสอบ...</div>
          <div class="mg-op-sub" id="mg-blog-sub">คอลัมน์ประจำวันโดย น้อง Genome</div>
        </div>
        <button type="button" class="mg-op-btn" id="mg-blog-gen-btn">✦ สร้าง/เปลี่ยนตอนวันนี้</button>
      </div>

      <div class="mg-op-card">
        <div class="mg-op-top">
          <span class="mg-op-label">สถานะการแก้ไข</span>
        </div>
        <div>
          <div class="mg-op-val" id="mg-draft-val">พร้อมแก้ไข (Ctrl+S)</div>
          <div class="mg-op-sub">กด Ctrl+S เพื่อบันทึกและเผยแพร่ได้ทันที</div>
        </div>
        <button type="button" class="mg-op-btn" id="mg-ops-console-btn">⚙ ศูนย์ควบคุมระบบ AI</button>
      </div>`;

    hero.parentNode.insertBefore(opsStrip, hero);

    fbCountEl = document.getElementById('mg-fb-val');
    fbSubEl = document.getElementById('mg-fb-sub');
    blogValEl = document.getElementById('mg-blog-val');
    blogSubEl = document.getElementById('mg-blog-sub');
    draftValEl = document.getElementById('mg-draft-val');

    document.getElementById('mg-open-copilot-card').addEventListener('click', () => openDrawer('chat'));
    document.getElementById('mg-ops-console-btn').addEventListener('click', () => openDrawer('ops'));
    document.getElementById('mg-fb-sync-btn').addEventListener('click', (e) => runFacebookSync(e.currentTarget, false));
    document.getElementById('mg-blog-gen-btn').addEventListener('click', (e) => runDailyBlogGenerate(e.currentTarget, true));

    refreshOpsMetrics();
  }

  async function refreshOpsMetrics() {
    const { url } = getSupabase();
    const today = getBangkokToday();

    // 1. Facebook News count
    try {
      const res = await fetch(`${url}/rest/v1/aclab_fb_news?select=fb_post_id,posted_at,title_th&is_relevant=eq.true&is_published=eq.true&order=posted_at.desc&limit=20`, {
        headers: restHeaders(), cache: 'no-store',
      });
      if (res.ok) {
        const rows = await res.json();
        if (fbCountEl) fbCountEl.textContent = `${rows.length} โพสต์ออนไลน์`;
        if (fbSubEl && rows[0]?.title_th) fbSubEl.textContent = `ล่าสุด: ${rows[0].title_th.slice(0, 44)}…`;
      }
    } catch (_) {
      if (fbCountEl) fbCountEl.textContent = 'พร้อมเชื่อมต่อ';
    }

    // 2. Daily Blog today status
    try {
      const res = await fetch(`${url}/rest/v1/aclab_genome_blog?select=publish_date,title_th,category_th&publish_date=eq.${encodeURIComponent(today)}&limit=1`, {
        headers: restHeaders(), cache: 'no-store',
      });
      if (res.ok) {
        const rows = await res.json();
        if (rows[0]) {
          if (blogValEl) blogValEl.textContent = rows[0].title_th;
          if (blogSubEl) blogSubEl.textContent = `ฉบับ ${today} · ${rows[0].category_th}`;
        } else {
          if (blogValEl) blogValEl.textContent = 'ยังไม่ได้สร้างฉบับวันนี้';
          if (blogSubEl) blogSubEl.textContent = `วันที่ ${today} · กดปุ่มเพื่อให้น้องเขียนทันที`;
        }
      } else {
        if (blogValEl) blogValEl.textContent = 'โหมดวันต่อวันพร้อมใช้';
      }
    } catch (_) {
      if (blogValEl) blogValEl.textContent = 'โหมดวันต่อวันพร้อมใช้';
    }

    updateDraftMetric();
  }

  function updateDraftMetric() {
    const ctx = window.ACLabManagerStudio?.getActiveContext?.();
    if (!draftValEl || !ctx) return;
    draftValEl.textContent = ctx.dirtyPagesCount > 0
      ? `ฉบับร่างรอเผยแพร่ ${ctx.dirtyPagesCount} หน้า`
      : `กำลังแก้: ${ctx.pageTitleTh}`;
  }

  function logOps(msg) {
    if (opsLogEl) {
      const time = new Date().toLocaleTimeString('th-TH');
      opsLogEl.textContent = `[${time}] ${msg}\n` + opsLogEl.textContent;
    }
  }

  async function runFacebookSync(btn, force = false) {
    const { url } = getSupabase();
    const orig = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'กำลังซิงก์…';
    logOps(`เริ่มดึงโพสต์จากเพจ Facebook (${force ? 'คัดกรองใหม่ทั้งหมด' : 'เช็กโพสต์ใหม่'})...`);
    try {
      const res = await fetch(`${url}/functions/v1/fb-news-sync?action=sync${force ? '&force=1' : ''}`, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
        body: JSON.stringify({ action: 'sync', force }),
      });
      const data = await res.json().catch(() => ({}));
      if (data.ok) {
        logOps(`สำเร็จ! เพจ "${data.pageName || data.pageId}" · ดึง ${data.fetched} โพสต์ · อัปเดตใหม่ ${data.processed} โพสต์`);
        await refreshOpsMetrics();
      } else {
        logOps(`ไม่สำเร็จ: ${data.error || data.message || `HTTP ${res.status}`}`);
      }
    } catch (err) {
      logOps(`เชื่อมต่อ fb-news-sync ไม่ได้: ${err.message}`);
    } finally {
      btn.disabled = false;
      btn.textContent = orig;
    }
  }

  async function runDailyBlogGenerate(btn, force = true) {
    const { url } = getSupabase();
    const orig = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'น้องกำลังเขียน…';
    logOps('กำลังให้น้อง Genome คิดหัวข้อและเขียนบทความประจำวันนี้ใหม่...');
    try {
      const res = await fetch(`${url}/functions/v1/genome-blog-daily?force=${force ? '1' : '0'}`, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
        body: JSON.stringify({ action: 'generate', force }),
      });
      const data = await res.json().catch(() => ({}));
      if (data.ok && data.post) {
        try { localStorage.setItem('aclab.genomeBlog.today', JSON.stringify(data.post)); } catch (_) {}
        logOps(`เขียนเสร็จแล้ว! หัวข้อวันนี้: "${data.post.title_th}" (${data.theme || data.post.theme_key})`);
        if (blogValEl) blogValEl.textContent = data.post.title_th;
        if (blogSubEl) blogSubEl.textContent = `ฉบับ ${data.publish_date} · ${data.post.category_th}`;
      } else {
        logOps(`ไม่สำเร็จ: ${data.error || `HTTP ${res.status}`} (เช็กว่าได้ Deploy ฟังก์ชัน genome-blog-daily และปิด Verify JWT แล้ว)`);
      }
    } catch (err) {
      logOps(`เชื่อมต่อ genome-blog-daily ไม่ได้: ${err.message}`);
    } finally {
      btn.disabled = false;
      btn.textContent = orig;
    }
  }

  // =========================================================================
  // 2. Inline AI Writing, Brainstorming & Direct Replacement on EVERY Field!
  // =========================================================================
  let lastFocusedInput = null;
  let lastFocusedLabel = '';

  function setInputValueAndNotify(input, val, append = false) {
    const next = append && input.value.trim() ? `${input.value.trim()}\n${val}` : val;
    input.value = next;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    input.classList.remove('mg-filled-flash');
    void input.offsetWidth;
    input.classList.add('mg-filled-flash');
  }

  function extractJsonBlock(raw) {
    const s = String(raw || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
    try { return JSON.parse(s); } catch (_) {}
    const arrMatch = s.match(/\[[\s\S]*\]/);
    if (arrMatch) {
      try { return JSON.parse(arrMatch[0]); } catch (_) {}
    }
    const objMatch = s.match(/\{[\s\S]*\}/);
    if (objMatch) {
      try { return JSON.parse(objMatch[0]); } catch (_) {}
    }
    return null;
  }

  function collectNearbyContext(container) {
    const ctx = window.ACLabManagerStudio?.getActiveContext?.();
    const record = container.closest('.record-body, .object-card, #editor-fields');
    const hints = [];
    if (ctx) hints.push(`Page: ${ctx.pageTitleTh} (${ctx.pageTitleEn}) / Section: ${ctx.group}`);
    if (record) {
      record.querySelectorAll('input[type="text"], textarea').forEach((el) => {
        const v = el.value.trim();
        if (v && v.length < 160 && hints.length < 5) hints.push(v);
      });
    }
    return hints.join(' | ');
  }

  function toggleBrainstormBox(hostEl, opts) {
    const existing = hostEl.querySelector('.mg-brainstorm-box');
    if (existing) {
      existing.remove();
      return;
    }

    const box = document.createElement('div');
    box.className = 'mg-brainstorm-box';
    let selectedTone = 'academic';

    const tones = [
      ['academic', 'ทางการ / วิชาการ'],
      ['friendly', 'อบอุ่น เข้าถึงง่าย'],
      ['concise', 'สั้นกระชับ โดดเด่น'],
      ['creative', 'สร้างสรรค์ น่าสนใจ'],
    ];

    box.innerHTML = `
      <div class="mg-bs-top">
        <span class="mg-bs-title"><img src="${LOGO_SRC}" alt="">ให้น้อง Genome ช่วยคิดคำสำหรับ "${opts.fieldName}"</span>
        <button type="button" class="mg-bs-close" aria-label="ปิด">×</button>
      </div>
      <div class="mg-bs-tones" role="group" aria-label="สไตล์ภาษา"></div>
      <div class="mg-bs-row">
        <input type="text" class="mg-bs-prompt" placeholder="บอกไอเดียสั้นๆ (หรือปล่อยว่างให้น้องคิดให้ 3 แบบจากบริบทหน้านี้เลย)...">
        <button type="button" class="button primary tiny mg-bs-go">✦ คิดคำให้ 3 แบบ</button>
      </div>
      <div class="mg-bs-results"></div>`;

    const tonesWrap = box.querySelector('.mg-bs-tones');
    tones.forEach(([key, label]) => {
      const pill = document.createElement('button');
      pill.type = 'button';
      pill.className = 'mg-tone-pill';
      pill.textContent = label;
      pill.setAttribute('aria-pressed', String(key === selectedTone));
      pill.addEventListener('click', () => {
        selectedTone = key;
        tonesWrap.querySelectorAll('.mg-tone-pill').forEach(p => p.setAttribute('aria-pressed', String(p === pill)));
      });
      tonesWrap.append(pill);
    });

    const promptInput = box.querySelector('.mg-bs-prompt');
    const goBtn = box.querySelector('.mg-bs-go');
    const resultsWrap = box.querySelector('.mg-bs-results');

    box.querySelector('.mg-bs-close').addEventListener('click', () => box.remove());

    const generateIdeas = async () => {
      const idea = promptInput.value.trim();
      const toneLabel = tones.find(t => t[0] === selectedTone)?.[1] || 'วิชาการ';
      const nearby = collectNearbyContext(hostEl);
      const currentVal = opts.bilingual
        ? `TH: "${opts.thInput.value.trim()}" | EN: "${opts.enInput.value.trim()}"`
        : `"${opts.singleInput.value.trim()}"`;

      goBtn.disabled = true;
      goBtn.textContent = 'กำลังคิดคำ…';
      resultsWrap.innerHTML = `<div class="mg-bs-opt-text" style="color:#52706b;">น้อง Genome กำลังช่วยคิดตัวเลือกให้ 3 แบบนะคะ…</div>`;

      try {
        const prompt = opts.bilingual
          ? [
              `คุณเป็นผู้ช่วยเขียนคอนเทนต์ให้ผู้ดูแลเว็บ The AC Lab (คณะวิทยาศาสตร์ มหาวิทยาลัยขอนแก่น)`,
              `กรุณาคิดข้อความ 3 ตัวเลือกที่แตกต่างกัน (ทั้งภาษาไทยและภาษาอังกฤษ) สำหรับช่อง "${opts.fieldName}"`,
              `สไตล์ที่ต้องการ: ${toneLabel}`,
              idea ? `ไอเดียจากผู้ใช้: ${idea}` : `ผู้ใช้ยังคิดไม่ออก ให้คิดข้อความที่เหมาะสมและน่าสนใจให้เองจากบริบทหน้านี้`,
              `บริบทในหน้า: ${nearby}`,
              `ข้อความเดิมในช่อง (ถ้ามี): ${currentVal}`,
              `ตอบเป็น JSON Array เท่านั้น รูปแบบ: [{"th":"...","en":"..."},{"th":"...","en":"..."},{"th":"...","en":"..."}] ห้ามใส่คำอธิบายอื่นนอก JSON`,
            ].join('\n')
          : [
              `คุณเป็นผู้ช่วยเขียนคอนเทนต์ให้ผู้ดูแลเว็บ The AC Lab (คณะวิทยาศาสตร์ มหาวิทยาลัยขอนแก่น)`,
              `กรุณาคิดข้อความ 3 ตัวเลือกที่แตกต่างกันสำหรับช่อง "${opts.fieldName}" (ใช้ภาษาให้ตรงกับบริบทหรือภาษาไทยหากไม่ได้ระบุ)`,
              `สไตล์ที่ต้องการ: ${toneLabel}`,
              idea ? `ไอเดียจากผู้ใช้: ${idea}` : `ผู้ใช้ยังคิดไม่ออก ให้คิดข้อความที่เหมาะสมให้เองจากบริบท`,
              `บริบทในหน้า: ${nearby}`,
              `ข้อความเดิมในช่อง (ถ้ามี): ${currentVal}`,
              `ตอบเป็น JSON Array ของข้อความ 3 ตัวเลือกเท่านั้น รูปแบบ: ["ตัวเลือก 1","ตัวเลือก 2","ตัวเลือก 3"] ห้ามใส่คำอธิบายอื่นนอก JSON`,
            ].join('\n');

        const { answer } = await callNongGenomeAI(prompt);
        const parsed = extractJsonBlock(answer);
        let items = [];

        if (opts.bilingual) {
          if (Array.isArray(parsed)) {
            items = parsed.filter(x => x && (x.th || x.en)).slice(0, 3);
          }
          if (!items.length && answer) {
            items = [{ th: answer.trim(), en: '' }];
          }
        } else {
          if (Array.isArray(parsed)) {
            items = parsed.map(x => typeof x === 'string' ? x : (x?.th || x?.en || x?.text || '')).filter(Boolean).slice(0, 3);
          }
          if (!items.length && answer) {
            items = answer.split(/\n(?=\d+[.)]\s|- )/).map(s => s.replace(/^\d+[.)]\s*|^-\s*/, '').trim()).filter(Boolean).slice(0, 3);
          }
        }

        resultsWrap.replaceChildren();
        items.forEach((item, idx) => {
          const card = document.createElement('div');
          card.className = 'mg-bs-option';

          if (opts.bilingual) {
            const thDiv = document.createElement('div');
            thDiv.className = 'mg-bs-opt-text';
            thDiv.textContent = `${idx + 1}. ${item.th || ''}`;
            card.append(thDiv);
            if (item.en) {
              const enDiv = document.createElement('div');
              enDiv.className = 'mg-bs-opt-en';
              enDiv.textContent = item.en;
              card.append(enDiv);
            }
            const acts = document.createElement('div');
            acts.className = 'mg-bs-opt-actions';
            const applyBoth = document.createElement('button');
            applyBoth.type = 'button';
            applyBoth.className = 'mg-mini-ai is-accent';
            applyBoth.textContent = '✓ แทนที่ทั้ง TH + EN';
            applyBoth.addEventListener('click', () => {
              if (item.th) setInputValueAndNotify(opts.thInput, item.th);
              if (item.en) setInputValueAndNotify(opts.enInput, item.en);
              box.remove();
            });
            acts.append(applyBoth);
            if (item.th) {
              const applyTh = document.createElement('button');
              applyTh.type = 'button';
              applyTh.className = 'mg-mini-ai';
              applyTh.textContent = 'ใส่เฉพาะ TH';
              applyTh.addEventListener('click', () => { setInputValueAndNotify(opts.thInput, item.th); box.remove(); });
              acts.append(applyTh);
            }
            if (item.en) {
              const applyEn = document.createElement('button');
              applyEn.type = 'button';
              applyEn.className = 'mg-mini-ai';
              applyEn.textContent = 'ใส่เฉพาะ EN';
              applyEn.addEventListener('click', () => { setInputValueAndNotify(opts.enInput, item.en); box.remove(); });
              acts.append(applyEn);
            }
            card.append(acts);
          } else {
            const txtDiv = document.createElement('div');
            txtDiv.className = 'mg-bs-opt-text';
            txtDiv.textContent = `${idx + 1}. ${item}`;
            card.append(txtDiv);
            const acts = document.createElement('div');
            acts.className = 'mg-bs-opt-actions';
            const rep = document.createElement('button');
            rep.type = 'button';
            rep.className = 'mg-mini-ai is-accent';
            rep.textContent = '✓ แทนที่ลงช่องนี้';
            rep.addEventListener('click', () => { setInputValueAndNotify(opts.singleInput, item, false); box.remove(); });
            const app = document.createElement('button');
            app.type = 'button';
            app.className = 'mg-mini-ai';
            app.textContent = '+ ต่อท้ายข้อความเดิม';
            app.addEventListener('click', () => { setInputValueAndNotify(opts.singleInput, item, true); box.remove(); });
            acts.append(rep, app);
            card.append(acts);
          }

          resultsWrap.append(card);
        });
      } catch (err) {
        resultsWrap.innerHTML = `<div class="mg-bs-opt-text" style="color:#a12b2b;">คิดคำไม่สำเร็จชั่วคราว: ${err.message}</div>`;
      } finally {
        goBtn.disabled = false;
        goBtn.textContent = '↺ คิดชุดใหม่ 3 แบบ';
      }
    };

    goBtn.addEventListener('click', generateIdeas);
    promptInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        generateIdeas();
      }
    });

    hostEl.append(box);
    setTimeout(() => promptInput.focus(), 60);
  }

  function enhanceLocalizedFields() {
    const fieldsRoot = document.getElementById('editor-fields');
    if (!fieldsRoot) return;

    // Track last focused input/textarea so Copilot Chat can also directly replace into it!
    fieldsRoot.querySelectorAll('input:not([type="checkbox"]):not([type="file"]):not([type="number"]), textarea').forEach((inp) => {
      if (inp.dataset.mgTracked) return;
      inp.dataset.mgTracked = '1';
      inp.addEventListener('focus', () => {
        lastFocusedInput = inp;
        const lbl = inp.closest('fieldset.localized')?.querySelector('legend')?.textContent
          || inp.closest('label.field')?.querySelector('span')?.textContent
          || 'ช่องข้อความ';
        lastFocusedLabel = lbl.trim().slice(0, 32);
      });
    });

    // A. Bilingual <fieldset class="localized"> blocks
    fieldsRoot.querySelectorAll('fieldset.localized').forEach((fs) => {
      if (fs.querySelector('.mg-inline-ai')) return;
      const inputs = [...fs.querySelectorAll('input:not([type="checkbox"]):not([type="file"]), textarea')];
      if (inputs.length < 2) return;
      const thInput = inputs[0];
      const enInput = inputs[1];
      const fieldName = fs.querySelector('legend')?.textContent?.trim() || 'ข้อความบนเว็บไซต์';

      const bar = document.createElement('div');
      bar.className = 'mg-inline-ai';

      const makeBtn = (label, handler, cls = 'mg-mini-ai') => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = cls;
        b.textContent = label;
        b.addEventListener('click', () => handler(b));
        return b;
      };

      const runTranslate = async (btn, direction) => {
        const src = direction === 'th2en' ? thInput.value.trim() : enInput.value.trim();
        if (!src) {
          alert(direction === 'th2en' ? 'กรุณาพิมพ์ข้อความภาษาไทยก่อนนะคะ' : 'กรุณาพิมพ์ข้อความภาษาอังกฤษก่อนนะคะ');
          return;
        }
        const orig = btn.textContent;
        btn.disabled = true;
        btn.textContent = 'กำลังแปล…';
        try {
          const prompt = direction === 'th2en'
            ? `Translate the following Thai website text for The AC Lab (field: "${fieldName}") into concise, natural academic English. Output ONLY the translated English text with no quotes, no preamble, and no explanation:\n\n${src}`
            : `แปลข้อความเว็บไซต์ The AC Lab ต่อไปนี้ (ช่อง: "${fieldName}") เป็นภาษาไทยที่สละสลวย เป็นธรรมชาติ เหมาะกับเว็บไซต์ห้องปฏิบัติการวิจัย ตอบเฉพาะข้อความที่แปลแล้วเท่านั้น ไม่ต้องมีคำนำหรือคำอธิบายเพิ่ม:\n\n${src}`;
          const { answer } = await callNongGenomeAI(prompt);
          if (answer) setInputValueAndNotify(direction === 'th2en' ? enInput : thInput, answer.replace(/^["“]|["”]$/g, '').trim());
        } catch (err) {
          alert('น้อง Genome แปลไม่สำเร็จชั่วคราว: ' + err.message);
        } finally {
          btn.disabled = false;
          btn.textContent = orig;
        }
      };

      const runPolish = async (btn) => {
        const hasTh = thInput.value.trim().length > 0;
        const targetInput = hasTh ? thInput : enInput;
        const src = targetInput.value.trim();
        if (!src) return;
        const orig = btn.textContent;
        btn.disabled = true;
        btn.textContent = 'กำลังเกลา…';
        try {
          const prompt = hasTh
            ? `ช่วยเกลาข้อความภาษาไทยต่อไปนี้สำหรับเว็บไซต์ The AC Lab (ช่อง: "${fieldName}") ให้กระชับ สละสลวย น่าเชื่อถือแบบมืออาชีพ ตอบเฉพาะข้อความที่เกลาแล้วเท่านั้น ห้ามมีคำนำหรือคำอธิบาย:\n\n${src}`
            : `Polish this English website copy for The AC Lab (field: "${fieldName}") so it reads crisply and professionally. Output ONLY the polished text with no preamble:\n\n${src}`;
          const { answer } = await callNongGenomeAI(prompt);
          if (answer) setInputValueAndNotify(targetInput, answer.replace(/^["“]|["”]$/g, '').trim());
        } catch (err) {
          alert('เกลาข้อความไม่สำเร็จชั่วคราว: ' + err.message);
        } finally {
          btn.disabled = false;
          btn.textContent = orig;
        }
      };

      bar.append(
        makeBtn('✦ ช่วยคิดคำ (TH+EN)', () => toggleBrainstormBox(fs, { bilingual: true, thInput, enInput, fieldName }), 'mg-mini-ai is-accent'),
        makeBtn('ไทย → EN', (b) => runTranslate(b, 'th2en')),
        makeBtn('EN → ไทย', (b) => runTranslate(b, 'en2th')),
        makeBtn('เกลาภาษา', (b) => runPolish(b)),
      );
      fs.append(bar);
    });

    // B. Single-language text / textarea fields (not inside localized fieldset, not technical URL/ID/date/email)
    fieldsRoot.querySelectorAll('label.field').forEach((lbl) => {
      if (lbl.closest('fieldset.localized') || lbl.querySelector('.mg-single-ai-btn')) return;
      const inp = lbl.querySelector('textarea, input[type="text"], input:not([type])');
      if (!inp) return;
      const titleSpan = lbl.querySelector(':scope > span:first-child');
      const fieldName = titleSpan?.textContent?.trim() || '';
      if (!fieldName || /^(?:รหัส|ลิงก์|พาธ|อีเมล|วันที่|ปี|DOI|PMID|PMCID|Slug|Canonical|จุดโฟกัส|ตำแหน่ง|ขยายภาพ|เวลาสลับ|เลขที่)/i.test(fieldName)) return;

      const head = document.createElement('span');
      head.className = 'mg-field-head';
      const txt = document.createElement('span');
      txt.textContent = fieldName;
      const aiBtn = document.createElement('button');
      aiBtn.type = 'button';
      aiBtn.className = 'mg-mini-ai mg-single-ai-btn';
      aiBtn.textContent = '✦ น้อง Genome ช่วยคิดคำ';
      aiBtn.addEventListener('click', (e) => {
        e.preventDefault();
        toggleBrainstormBox(lbl, { bilingual: false, singleInput: inp, fieldName });
      });
      head.append(txt, aiBtn);
      titleSpan.replaceWith(head);
    });
  }

  // =========================================================================
  // 3. 1-Click DOI Paper Auto-Importer (On Publications Page!)
  // =========================================================================
  function mountDoiImporterIfPublication() {
    const existing = document.getElementById('mg-doi-bar');
    const ctx = window.ACLabManagerStudio?.getActiveContext?.();
    if (!ctx || ctx.pageId !== 'publication' || ctx.mode !== 'settings' || ctx.group !== 'papers') {
      if (existing) existing.remove();
      return;
    }
    if (existing) return;

    const fieldsRoot = document.getElementById('editor-fields');
    if (!fieldsRoot) return;

    const bar = document.createElement('div');
    bar.id = 'mg-doi-bar';
    bar.className = 'mg-doi-bar';
    bar.innerHTML = `
      <strong><img src="${LOGO_SRC}" alt="">นำเข้างานวิจัยจาก DOI อัตโนมัติด้วย น้อง Genome</strong>
      <div class="mg-doi-row">
        <input type="text" id="mg-doi-input" placeholder="วางเลข DOI เช่น 10.1038/s41598-025-33167-4" maxlength="160">
        <button type="button" class="button primary" id="mg-doi-btn">✦ ดึงข้อมูล + สรุป 2 ภาษา</button>
      </div>
      <p class="mg-doi-status" id="mg-doi-status">ดึงชื่อเรื่อง ผู้แต่ง วารสาร ปี PDF จาก Crossref/OpenAlex พร้อมให้น้อง Genome สรุปภาษาไทย–อังกฤษลงรายการให้อัตโนมัติ</p>`;

    fieldsRoot.prepend(bar);

    const input = document.getElementById('mg-doi-input');
    const btn = document.getElementById('mg-doi-btn');
    const status = document.getElementById('mg-doi-status');

    btn.addEventListener('click', async () => {
      const doi = input.value.trim().replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '');
      if (!doi || !doi.includes('/')) {
        status.textContent = 'กรุณาวางเลข DOI ให้ถูกต้อง เช่น 10.1038/s41598-025-33167-4';
        status.classList.add('error');
        return;
      }
      status.classList.remove('error');
      btn.disabled = true;
      btn.textContent = 'กำลังดึง DOI…';
      status.textContent = 'น้อง Genome กำลังดึงข้อมูลจาก Crossref / OpenAlex และสรุปเนื้อหา 2 ภาษา…';

      try {
        const [crRes, oaRes] = await Promise.all([
          fetch(`https://api.crossref.org/works/${encodeURIComponent(doi)}`).then(r => r.ok ? r.json() : null).catch(() => null),
          fetch(`https://api.openalex.org/works/https://doi.org/${encodeURIComponent(doi)}`).then(r => r.ok ? r.json() : null).catch(() => null),
        ]);

        const cr = crRes?.message;
        const title = (Array.isArray(cr?.title) ? cr.title[0] : cr?.title) || oaRes?.title || '';
        if (!title) throw new Error('ไม่พบข้อมูลของ DOI นี้ในฐานข้อมูล Crossref / OpenAlex');

        const authors = (cr?.author || []).map(a => [a.given, a.family].filter(Boolean).join(' ')).filter(Boolean);
        const oaAuthors = (oaRes?.authorships || []).map(a => a?.author?.display_name).filter(Boolean);
        const finalAuthors = authors.length ? authors : oaAuthors;
        const journal = (Array.isArray(cr?.['container-title']) ? cr['container-title'][0] : '') || oaRes?.primary_location?.source?.display_name || '';
        const year = Number(cr?.issued?.['date-parts']?.[0]?.[0] || oaRes?.publication_year || new Date().getFullYear());
        const pdf = oaRes?.open_access?.oa_url || oaRes?.primary_location?.pdf_url || '';

        // Ask Nong Genome to draft concise Thai + English summaries
        let summaryTh = '';
        let summaryEn = '';
        try {
          const [thRes, enRes] = await Promise.all([
            callNongGenomeAI(`สรุปงานวิจัยเรื่อง "${title}" (วารสาร ${journal} ปี ${year}) เป็นภาษาไทย 2 ประโยคสั้นๆ เข้าใจง่ายสำหรับหน้าเว็บไซต์ The AC Lab ตอบเฉพาะข้อความสรุปเท่านั้น`),
            callNongGenomeAI(`Write a concise 2-sentence English summary of the research paper "${title}" (${journal}, ${year}) for The AC Lab website. Output ONLY the summary text.`),
          ]);
          summaryTh = thRes.answer || '';
          summaryEn = enRes.answer || '';
        } catch (_) {}

        const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 38) + '-' + year;
        const newPaper = {
          id: slug,
          title,
          authors: finalAuthors,
          journal,
          year,
          doi,
          pdf,
          topics: ['genomics'],
          summary: { th: summaryTh, en: summaryEn },
        };

        const added = window.ACLabManagerStudio?.addPublicationRecord?.(newPaper);
        if (added) {
          input.value = '';
          status.textContent = `นำเข้า "${title}" เรียบร้อยแล้ว! ตรวจสอบด้านล่างแล้วกด "บันทึกและเผยแพร่" ได้เลยค่ะ`;
        }
      } catch (err) {
        status.textContent = 'นำเข้าไม่สำเร็จ: ' + err.message;
        status.classList.add('error');
      } finally {
        btn.disabled = false;
        btn.textContent = '✦ ดึงข้อมูล + สรุป 2 ภาษา';
      }
    });
  }

  // =========================================================================
  // 4. Nong Genome Admin Copilot Slide-Over Drawer (Chat + AI Ops Console)
  // =========================================================================
  let backdrop, drawer, chatBody, opsBody, chatInput, chatSendBtn, tabChatBtn, tabOpsBtn;
  const chatHistory = [];

  function mountCopilotDrawer() {
    if (document.getElementById('mg-drawer')) return;

    // Topbar launch pill
    const topActions = document.getElementById('top-actions');
    if (topActions && !document.getElementById('mg-top-btn')) {
      const topBtn = document.createElement('button');
      topBtn.id = 'mg-top-btn';
      topBtn.type = 'button';
      topBtn.className = 'mg-top-btn';
      topBtn.innerHTML = `<img src="${LOGO_SRC}" alt=""><span>น้อง Genome Copilot</span>`;
      topBtn.addEventListener('click', () => openDrawer('chat'));
      topActions.prepend(topBtn);
    }

    // Sidebar launch card
    const sidebar = document.querySelector('#studio .sidebar');
    if (sidebar && !document.getElementById('mg-side-launch')) {
      const sideBtn = document.createElement('button');
      sideBtn.id = 'mg-side-launch';
      sideBtn.type = 'button';
      sideBtn.className = 'mg-side-launch';
      sideBtn.innerHTML = `<img src="${LOGO_SRC}" alt=""><span><strong>น้อง Genome Copilot</strong><small>ผู้ช่วย AI + ซิงก์ Facebook / บล็อก</small></span>`;
      sideBtn.addEventListener('click', () => openDrawer('chat'));
      sidebar.append(sideBtn);
    }

    backdrop = document.createElement('div');
    backdrop.className = 'mg-backdrop';
    backdrop.addEventListener('click', closeDrawer);

    drawer = document.createElement('aside');
    drawer.id = 'mg-drawer';
    drawer.className = 'mg-drawer';
    drawer.setAttribute('aria-hidden', 'true');
    drawer.innerHTML = `
      <div class="mg-drawer-head">
        <div class="mg-drawer-id">
          <img src="${LOGO_SRC}" alt="Nong Genome">
          <div>
            <strong>น้อง Genome · Admin Copilot</strong>
            <small>ผู้ช่วยจัดการเว็บ The AC Lab</small>
          </div>
        </div>
        <button type="button" class="mg-drawer-close" id="mg-close-drawer" aria-label="ปิด">×</button>
      </div>
      <div class="mg-drawer-tabs" role="tablist">
        <button type="button" class="mg-drawer-tab" id="mg-tab-chat" role="tab" aria-selected="true">💬 คุยกับน้อง Genome</button>
        <button type="button" class="mg-drawer-tab" id="mg-tab-ops" role="tab" aria-selected="false">⚙ ศูนย์ควบคุม AI & ข่าว</button>
      </div>
      <div class="mg-drawer-body" id="mg-chat-body"></div>
      <div class="mg-drawer-body" id="mg-ops-body" hidden>
        <div class="mg-ops-panel-card">
          <h3>1. ซิงก์ข่าวสารจากเพจ Facebook The AC Lab</h3>
          <p>ดึงโพสต์ใหม่จากเพจ ให้น้อง Genome คัดกรอง สรุป 2 ภาษา และดูดภาพเก็บถาวรบน Supabase Storage</p>
          <div class="mg-ops-row">
            <button type="button" class="button primary tiny" id="mg-panel-fb-sync">↻ ดึงโพสต์ใหม่ทันที</button>
            <button type="button" class="button quiet tiny" id="mg-panel-fb-force">คัดกรองใหม่ทั้งหมด</button>
          </div>
        </div>
        <div class="mg-ops-panel-card">
          <h3>2. บล็อกประจำวันโดย น้อง Genome (โหมดวันต่อวัน)</h3>
          <p>ให้น้อง Genome คิดหัวข้อและเขียนบทความใหม่ประจำวันนี้แทนฉบับเดิมทันที (ไม่เก็บคลังย้อนหลัง)</p>
          <div class="mg-ops-row">
            <button type="button" class="button primary tiny" id="mg-panel-blog-gen">✦ สร้าง/สุ่มบทความวันนี้ใหม่</button>
            <a class="button quiet tiny" href="../th/lab-blog/" target="_blank" rel="noopener">เปิดหน้า Lab Blog ↗</a>
          </div>
        </div>
        <div class="mg-ops-panel-card">
          <h3>3. ตรวจสถานะบริการ AI ทั้งหมด</h3>
          <p>ตรวจสอบความพร้อมของ Edge Functions (<code>nong-genome-</code>, <code>fb-news-sync</code>, <code>genome-blog-daily</code>)</p>
          <div class="mg-ops-row">
            <button type="button" class="button quiet tiny" id="mg-panel-health">✓ ทดสอบการเชื่อมต่อทั้งหมด</button>
          </div>
        </div>
        <div class="mg-status-log" id="mg-ops-log">พร้อมรับคำสั่งค่ะ — เลือกกดการทำงานด้านบนได้เลยนะคะ</div>
      </div>
      <form class="mg-composer" id="mg-composer">
        <input type="text" id="mg-chat-input" placeholder="สั่งน้อง Genome เช่น ร่างข่าว 2 ภาษา, ตรวจหน้านี้..." autocomplete="off">
        <button type="submit" class="button primary" id="mg-chat-send">ส่ง</button>
      </form>`;

    document.body.append(backdrop, drawer);

    chatBody = document.getElementById('mg-chat-body');
    opsBody = document.getElementById('mg-ops-body');
    chatInput = document.getElementById('mg-chat-input');
    chatSendBtn = document.getElementById('mg-chat-send');
    tabChatBtn = document.getElementById('mg-tab-chat');
    tabOpsBtn = document.getElementById('mg-tab-ops');
    opsLogEl = document.getElementById('mg-ops-log');

    document.getElementById('mg-close-drawer').addEventListener('click', closeDrawer);
    tabChatBtn.addEventListener('click', () => switchDrawerTab('chat'));
    tabOpsBtn.addEventListener('click', () => switchDrawerTab('ops'));

    document.getElementById('mg-panel-fb-sync').addEventListener('click', (e) => runFacebookSync(e.currentTarget, false));
    document.getElementById('mg-panel-fb-force').addEventListener('click', (e) => runFacebookSync(e.currentTarget, true));
    document.getElementById('mg-panel-blog-gen').addEventListener('click', (e) => runDailyBlogGenerate(e.currentTarget, true));
    document.getElementById('mg-panel-health').addEventListener('click', runHealthCheck);

    document.getElementById('mg-composer').addEventListener('submit', (e) => {
      e.preventDefault();
      submitAdminChat(chatInput.value);
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && drawer.classList.contains('is-open')) closeDrawer();
    });

    seedAdminGreeting();
  }

  function seedAdminGreeting() {
    if (!chatBody || chatBody.children.length) return;
    const msg = document.createElement('div');
    msg.className = 'mg-chat-msg bot';
    msg.textContent = 'สวัสดีค่ะแอดมิน! น้อง Genome โหมด Manager พร้อมช่วยแล้วนะคะ หนูเห็นหน้าที่กำลังแก้อยู่ด้วย ลองสั่งให้ช่วยร่างข้อความ 2 ภาษา ตรวจคำผิด หรือเช็กเปเปอร์ใหม่ที่ยังไม่ได้ลงเว็บได้เลยค่ะ!';
    const prompts = [
      'ช่วยตรวจและแนะนำการปรับปรุงหน้าเว็บที่กำลังแก้อยู่นี้หน่อย',
      'ช่วยร่างประกาศรับสมัครนักศึกษาทำวิจัยที่ The AC Lab (ไทย + อังกฤษ)',
      'เช็กเปเปอร์ล่าสุดของ ศ. ดร. อรุณรัตน์ พร้อม DOI เพื่อเอาไปลงหน้า Publications',
      'ช่วยคิดคำอธิบาย SEO ภาษาไทยและอังกฤษสำหรับหน้านี้',
    ];
    const qWrap = document.createElement('div');
    qWrap.className = 'mg-quick-prompts';
    prompts.forEach((p) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'mg-quick-chip';
      b.textContent = p;
      b.addEventListener('click', () => submitAdminChat(p));
      qWrap.append(b);
    });
    msg.append(qWrap);
    chatBody.append(msg);
  }

  function switchDrawerTab(tab) {
    const isChat = tab === 'chat';
    tabChatBtn.setAttribute('aria-selected', String(isChat));
    tabOpsBtn.setAttribute('aria-selected', String(!isChat));
    chatBody.hidden = !isChat;
    opsBody.hidden = isChat;
    document.getElementById('mg-composer').hidden = !isChat;
  }

  function openDrawer(tab = 'chat') {
    if (!drawer) mountCopilotDrawer();
    switchDrawerTab(tab);
    backdrop.classList.add('is-open');
    drawer.classList.add('is-open');
    drawer.setAttribute('aria-hidden', 'false');
    if (tab === 'chat') setTimeout(() => chatInput?.focus(), 200);
  }

  function closeDrawer() {
    backdrop?.classList.remove('is-open');
    drawer?.classList.remove('is-open');
    drawer?.setAttribute('aria-hidden', 'true');
  }

  async function submitAdminChat(raw) {
    const q = String(raw || '').trim();
    if (!q || chatSendBtn.disabled) return;
    chatInput.value = '';
    chatSendBtn.disabled = true;

    const uMsg = document.createElement('div');
    uMsg.className = 'mg-chat-msg user';
    uMsg.textContent = q;
    chatBody.append(uMsg);

    const bMsg = document.createElement('div');
    bMsg.className = 'mg-chat-msg bot';
    bMsg.textContent = 'น้อง Genome กำลังคิดให้สักครู่นะคะ…';
    chatBody.append(bMsg);
    chatBody.scrollTop = chatBody.scrollHeight;

    try {
      const { answer } = await callNongGenomeAI(q, chatHistory);
      const replyText = answer || 'ขออภัยค่ะ ลองถามใหม่อีกครั้งนะคะ';
      bMsg.textContent = replyText;

      // Add 1-click Copy + Replace directly into the last focused CMS field!
      const actBar = document.createElement('div');
      actBar.className = 'mg-chat-actions';

      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'mg-mini-ai';
      copyBtn.textContent = 'คัดลอกข้อความ';
      copyBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(replyText);
          copyBtn.textContent = 'คัดลอกแล้ว ✓';
          setTimeout(() => { copyBtn.textContent = 'คัดลอกข้อความ'; }, 1600);
        } catch (_) {}
      });
      actBar.append(copyBtn);

      if (lastFocusedInput && document.body.contains(lastFocusedInput)) {
        const repBtn = document.createElement('button');
        repBtn.type = 'button';
        repBtn.className = 'mg-mini-ai is-accent';
        repBtn.textContent = `↳ แทนที่ลงช่อง "${lastFocusedLabel || 'ล่าสุด'}"`;
        repBtn.addEventListener('click', () => {
          setInputValueAndNotify(lastFocusedInput, replyText, false);
          repBtn.textContent = 'แทนที่ลงช่องแล้ว ✓';
          setTimeout(() => { repBtn.textContent = `↳ แทนที่ลงช่อง "${lastFocusedLabel || 'ล่าสุด'}"`; }, 1800);
        });
        actBar.append(repBtn);
      }

      bMsg.append(actBar);
      chatHistory.push({ role: 'user', text: q }, { role: 'model', text: replyText });
    } catch (err) {
      bMsg.textContent = `เชื่อมต่อ น้อง Genome ไม่ได้ชั่วคราว: ${err.message}`;
    } finally {
      chatSendBtn.disabled = false;
      chatBody.scrollTop = chatBody.scrollHeight;
    }
  }

  async function runHealthCheck(e) {
    const btn = e.currentTarget;
    const { url } = getSupabase();
    btn.disabled = true;
    logOps('กำลังทดสอบการเชื่อมต่อ Edge Functions ทั้ง 3 ตัว...');
    const checks = [
      ['nong-genome-', `${url}/functions/v1/nong-genome-`],
      ['fb-news-sync', `${url}/functions/v1/fb-news-sync?auto=1`],
      ['genome-blog-daily', `${url}/functions/v1/genome-blog-daily`],
    ];
    for (const [name, endpoint] of checks) {
      try {
        const res = await fetch(endpoint, { method: 'GET' });
        logOps(`${res.ok ? '✓' : '⚠'} ${name}: HTTP ${res.status}`);
      } catch (err) {
        logOps(`✕ ${name}: ${err.message}`);
      }
    }
    btn.disabled = false;
  }

  // =========================================================================
  // 5. Lifecycle Hooks into Site Manager
  // =========================================================================
  let fieldsObserved = false;
  function observeEditorFields() {
    const fieldsRoot = document.getElementById('editor-fields');
    if (!fieldsRoot || fieldsObserved) return;
    fieldsObserved = true;
    new MutationObserver(() => {
      enhanceLocalizedFields();
      mountDoiImporterIfPublication();
    }).observe(fieldsRoot, { childList: true, subtree: true });
  }

  function onManagerRender() {
    observeEditorFields();
    enhanceLocalizedFields();
    mountDoiImporterIfPublication();
    updateDraftMetric();
  }

  document.addEventListener('aclab:manager-ready', () => {
    mountCopilotDrawer();
    mountOpsStrip();
    onManagerRender();
  });

  document.addEventListener('aclab:manager-page', onManagerRender);
  document.addEventListener('aclab:manager-render', onManagerRender);

  // Fallback observer in case Manager signed in before script loaded
  const checkTimer = setInterval(() => {
    if (window.ACLabManagerStudio?.isSignedIn?.()) {
      clearInterval(checkTimer);
      mountCopilotDrawer();
      mountOpsStrip();
      onManagerRender();
    }
  }, 500);
  setTimeout(() => clearInterval(checkTimer), 15000);
})();
