'use strict';
/* Design View — Editorial interactions, theme switcher, before/after slider,
   gallery filter, brief composer, PWA & reduced-motion guard. */
(() => {
  const d = document, root = d.documentElement;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = matchMedia('(hover:hover) and (pointer:fine)').matches;
  root.classList.add('dv-js');

  // ---- 1. Dark / Light Theme Switcher (persisted in localStorage)
  const themeBtn = d.getElementById('theme-toggle');
  const applyTheme = (mode) => {
    root.dataset.theme = mode;
    if (themeBtn) themeBtn.textContent = mode === 'light' ? '☾' : '☀';
  };
  const savedTheme = (() => { try { return localStorage.getItem('dv-theme'); } catch { return null; } })();
  applyTheme(savedTheme === 'light' ? 'light' : 'dark');
  if (themeBtn) {
    themeBtn.addEventListener('click', () => {
      const next = root.dataset.theme === 'light' ? 'dark' : 'light';
      applyTheme(next);
      try { localStorage.setItem('dv-theme', next); } catch {}
    });
  }

  // ---- 2. Zero-Blocking Instant Entry
  const hasTowerHero = !!d.getElementById('building');
  if (!hasTowerHero) {
    root.classList.add('dv-ready');
  } else {
    const markReady = () => root.classList.add('dv-ready');
    addEventListener('dv:tower-ready', markReady, { once: true });
    setTimeout(markReady, 450);
  }

  // ---- 3. Top Scroll Progress Line (no duplicate floating back-to-top button!)
  const bar = d.createElement('div');
  bar.id = 'dv-progress';
  d.body.append(bar);

  let tick = false;
  const onScroll = () => {
    if (tick) return;
    tick = true;
    requestAnimationFrame(() => {
      const h = root.scrollHeight - innerHeight;
      bar.style.transform = 'scaleX(' + (h > 0 ? Math.min(1, scrollY / h) : 0) + ')';
      tick = false;
    });
  };
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  // ---- 4. Interactive Before / After Slider (no accidental text highlight!)
  const baStage = d.getElementById('ba-stage');
  const baRange = d.getElementById('ba-range');
  if (baStage && baRange) {
    const syncBA = (v) => baStage.style.setProperty('--pos', v + '%');
    baRange.addEventListener('input', () => syncBA(baRange.value));
    baStage.addEventListener('pointerdown', () => {
      if (window.getSelection) window.getSelection().removeAllRanges();
    });
    syncBA(baRange.value);
  }

  // ---- 5. Filterable Curated Spaces Gallery
  const gChips = d.querySelectorAll('#gallery-chips button');
  const gCards = d.querySelectorAll('#gallery-grid .dv-space-card');
  gChips.forEach(btn => {
    btn.addEventListener('click', () => {
      gChips.forEach(x => x.setAttribute('aria-pressed', x === btn));
      const cat = btn.dataset.cat;
      gCards.forEach(c => { c.hidden = cat !== 'all' && c.dataset.cat !== cat; });
    });
  });

  // ---- 5.5 Prompt Studio Output Preview Tabs
  const psTabs = d.querySelectorAll('[data-ps-tab]');
  const psCode = d.getElementById('ps-preview-code');
  if (psTabs.length && psCode) {
    const samples = {
      full:
        'PART 0 · PROJECT BRIEF (FILLED)\n' +
        '[PROJECT_NAME]: Burj Al Waha   [PROJECT_STATUS]: concept\n' +
        '[ARCH_STYLE]: Honed travertine slabs, brushed bronze fins, planted terraces\n' +
        '[STYLE_A_MATERIALS]: Travertine, pale marble, fluted oak\n' +
        '[STYLE_B_MATERIALS]: Dark emerald marble, walnut, bronze highlights\n\n' +
        'SHOT 1 (0.0–3.3s) · THE HOOK: Wide dusk orbit; units slide out in a wave under the pointer.\n' +
        'SHOT 4 (14.9–22.5s) · CONCRETE TO HOME: Expanding depth-aware finishing wave from bare slab to furnished suite, then live material swap.',
      clips:
        'CLIP 1 · THE HOOK (3.3s · 16:9)\n' +
        'Photorealistic aerial dusk film of the 40-storey sculpted tower. Units glide out smoothly like drawers with warm interior glow, then settle. Stable verticals, restrained bronze reflections.\n\n' +
        'CLIP 6 · START → END KEYFRAME TRANSITION (4.4s)\n' +
        'Start frame: raw cast-concrete suite with exposed slab joints and bare bulb.\n' +
        'End frame: identical camera, finished honed travertine living room, curved cream sofa, fluted oak millwork.',
      post:
        'POV: your home before it is built\n\n' +
        'Hover over any home and it slides out, opened up, with its own details 👇\n' +
        'Then step inside: raw concrete transforms into honed travertine with one click, and switches to deep emerald on the next.\n\n' +
        'Everything here is a 3D concept made for this video. It is not a real building or a live tour.\n' +
        'Comment "TOUR" and I will send you the details.'
    };
    const renderTab = (key) => {
      psCode.textContent = samples[key] || samples.full;
      psTabs.forEach(t => t.setAttribute('aria-selected', String(t.dataset.psTab === key)));
    };
    psTabs.forEach(t => t.addEventListener('click', () => renderTab(t.dataset.psTab)));
  }

  // ---- 6. Rock-Solid Scroll Reveal (NEVER leaves jumped/scrolled sections stuck invisible!)
  const targets = '.wrap h2,.wrap .eyebrow,.wrap>p,.feature>div,.feature figure,.steps article,.plan,.estimate>div,.estimate aside,#answers>*,.dv-stat,.dv-compare,.dv-cta>*,.dv-band h2,.dv-band p,.dv-band .eyebrow,.dv-ba-stage,.dv-space-card,.card';
  let io = null;
  if ('IntersectionObserver' in window && !reduce) {
    io = new IntersectionObserver(es => {
      es.forEach(e => {
        if (e.isIntersecting) {
          e.target.classList.add('dv-in');
          io.unobserve(e.target);
        }
      });
    }, { threshold: 0.01, rootMargin: '260px 0px 260px 0px' });
  }
  const revealNear = () => {
    const cutoff = innerHeight * 1.25;
    d.querySelectorAll('.dv-r:not(.dv-in)').forEach(el => {
      const r = el.getBoundingClientRect();
      // Reveal anything already above, inside, or approaching the viewport!
      if (r.top < cutoff) {
        el.classList.add('dv-in');
        if (io) io.unobserve(el);
      }
    });
  };
  const scan = () => {
    d.querySelectorAll(targets).forEach((el, i) => {
      if (el.dataset.dv) return;
      el.dataset.dv = '1';
      if (!io) return;
      el.classList.add('dv-r');
      el.style.setProperty('--d', (i % 3) * 0.04 + 's');
      io.observe(el);
    });
    revealNear();
  };
  scan();
  addEventListener('scroll', revealNear, { passive: true });
  addEventListener('hashchange', () => setTimeout(revealNear, 60));
  addEventListener('resize', revealNear, { passive: true });
  new MutationObserver(scan).observe(d.body, { childList: true, subtree: true });

  // ---- 7. Precision Animated Counters & Scroll-Linked Manifesto Fill
  const manifesto = d.querySelector('#why .wrap > p');
  if (manifesto && !reduce) {
    const rawText = manifesto.textContent.trim();
    const parts = rawText.split(/\s+/);
    manifesto.classList.add('dv-manifesto');
    manifesto.textContent = '';
    const spans = parts.map((w, idx) => {
      const s = d.createElement('span');
      s.className = 'dv-mw';
      s.textContent = w;
      manifesto.append(s);
      if (idx < parts.length - 1) manifesto.append(' ');
      return s;
    });
    let mTick = false;
    const updateManifesto = () => {
      mTick = false;
      const r = manifesto.getBoundingClientRect();
      const vh = innerHeight || 800;
      const p = Math.min(1, Math.max(0, (0.86 * vh - r.top) / (0.62 * vh + r.height)));
      const n = spans.length;
      for (let i = 0; i < n; i++) {
        const a = i / n - 0.12, b = i / n + 0.08;
        const k = Math.min(1, Math.max(0, (p - a) / (b - a)));
        spans[i].style.opacity = (0.34 + 0.66 * k).toFixed(3);
      }
    };
    addEventListener('scroll', () => { if (!mTick) { mTick = true; requestAnimationFrame(updateManifesto); } }, { passive: true });
    updateManifesto();
  }

  const count = el => {
    const to = +el.dataset.count, dur = reduce ? 1 : 1200, t0 = performance.now();
    const step = now => {
      const p = Math.min(1, (now - t0) / dur);
      const v = Math.round(to * (1 - Math.pow(1 - p, 4)));
      el.textContent = (el.dataset.pre || '') + v + (el.dataset.suf || '');
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };
  if ('IntersectionObserver' in window) {
    const co = new IntersectionObserver(es => es.forEach(e => {
      if (e.isIntersecting) { count(e.target); co.unobserve(e.target); }
    }), { threshold: 0.35 });
    d.querySelectorAll('[data-count]').forEach(el => co.observe(el));
  } else {
    d.querySelectorAll('[data-count]').forEach(el => { el.textContent = (el.dataset.pre || '') + el.dataset.count + (el.dataset.suf || ''); });
  }

  // ---- 8. Service Worker (PWA)
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  }

  // ---- 9. Reliable Brief Composer inside Request Dialog (Zero broken API calls on static hosting!)
  const dlg = d.querySelector('#brief');
  if (dlg) {
    const ta = dlg.querySelector('textarea');
    const box = d.createElement('div');
    box.className = 'dv-lead';
    box.innerHTML =
      '<input name="name" autocomplete="name" placeholder="Your name (optional)" aria-label="Your name">' +
      '<input name="contact" autocomplete="email" placeholder="Email, phone or WhatsApp (optional)" aria-label="Contact">';
    ta.before(box);

    const nameIn = box.querySelector('[name=name]');
    const contactIn = box.querySelector('[name=contact]');

    const compose = (baseText) => {
      const base = (baseText || ta.dataset.base || ta.value).trim();
      const name = nameIn.value.trim();
      const contact = contactIn.value.trim();
      const extra = [];
      if (name) extra.push('Name: ' + name);
      if (contact) extra.push('Contact: ' + contact);
      return extra.length ? base + '\n' + extra.join(' · ') : base;
    };
    window.DV_COMPOSE_BRIEF = compose;

    try {
      const saved = JSON.parse(localStorage.getItem('dv-lead-draft') || '{}');
      if (saved.name) nameIn.value = saved.name;
      if (saved.contact) contactIn.value = saved.contact;
    } catch {}

    box.addEventListener('input', () => {
      try {
        localStorage.setItem('dv-lead-draft', JSON.stringify({
          name: nameIn.value,
          contact: contactIn.value
        }));
      } catch {}
      if (ta.dataset.base) ta.value = compose(ta.dataset.base);
      const copyBtn = d.getElementById('copy');
      if (copyBtn) copyBtn.textContent = 'Copy request';
    });
  }

  if (reduce || !fine) return;

  // ---- 10. Subtle Magnetic Pills & Plan Card Tilt (zero custom pointer ring!)
  d.addEventListener('pointermove', e => {
    const b = e.target.closest('.pill');
    d.querySelectorAll('.pill[data-mag]').forEach(p => { if (p !== b) { p.style.translate = ''; delete p.dataset.mag; } });
    if (!b) return;
    const r = b.getBoundingClientRect();
    b.dataset.mag = '1';
    b.style.translate = ((e.clientX - r.left - r.width / 2) * 0.14).toFixed(1) + 'px ' + ((e.clientY - r.top - r.height / 2) * 0.18).toFixed(1) + 'px';
  }, { passive: true });

  d.addEventListener('pointermove', e => {
    const c = e.target.closest('.plan');
    d.querySelectorAll('.plan[data-tilt]').forEach(p => { if (p !== c) { p.style.transform = ''; delete p.dataset.tilt; } });
    if (!c) return;
    const r = c.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    c.dataset.tilt = '1';
    c.style.transform = 'perspective(950px) rotateY(' + (x * 4.5).toFixed(2) + 'deg) rotateX(' + (-y * 4.5).toFixed(2) + 'deg) translateY(-4px)';
  }, { passive: true });
})();
