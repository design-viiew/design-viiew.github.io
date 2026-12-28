/* Design View — Ultra-Light Ambient Dust Canvas (HassanLasheen-inspired, 0 WebGL!) */
(function () {
  'use strict';
  const canvas = document.getElementById('intro-sky-canvas');
  const poster = document.querySelector('.tower-poster');
  const fill = document.getElementById('intro-progress-fill');
  const statusEl = document.getElementById('intro-status-text');
  if (!canvas || !poster) return;

  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ctx = canvas.getContext('2d', { alpha: true });
  let w = 0, h = 0, raf = null, running = true;
  let mx = 0, my = 0, smx = 0, smy = 0;

  const rand = (s) => {
    const x = Math.sin(s * 127.1 + 311.7) * 43758.5453123;
    return x - Math.floor(x);
  };
  const motes = Array.from({ length: 38 }, (_, i) => ({
    x: rand(i * 3 + 1),
    y: rand(i * 3 + 2),
    r: 0.7 + rand(i * 5 + 3) * 1.4,
    vy: 0.007 + rand(i * 7 + 4) * 0.011,
    vx: (rand(i * 11 + 5) - 0.5) * 0.009,
    a: 0.14 + rand(i * 13 + 6) * 0.28,
    ph: rand(i * 17 + 7) * 6.28
  }));

  function resize() {
    // Low internal buffer (0.6x) for buttery 60 FPS and < 1% CPU like hassanlasheen.net
    const scale = 0.6;
    w = canvas.width = Math.max(240, Math.round(window.innerWidth * scale));
    h = canvas.height = Math.max(180, Math.round(window.innerHeight * scale));
  }
  resize();
  window.addEventListener('resize', resize, { passive: true });

  window.addEventListener('pointermove', (e) => {
    if (!running || reduced) return;
    mx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
    my = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
  }, { passive: true });

  const frameEl = poster.querySelector('.instant-hero-frame');
  let last = performance.now();
  function tick(now) {
    if (!running) return;
    raf = requestAnimationFrame(tick);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (ctx) {
      ctx.clearRect(0, 0, w, h);
      const t = now * 0.001;
      for (let i = 0; i < motes.length; i++) {
        const m = motes[i];
        m.y -= m.vy * dt;
        m.x += (m.vx + Math.sin(t * 0.4 + m.ph) * 0.004) * dt;
        if (m.y < -0.02) m.y = 1.02;
        if (m.x < -0.02) m.x = 1.02;
        if (m.x > 1.02) m.x = -0.02;
        const alpha = m.a * (0.6 + 0.4 * Math.sin(t * 1.1 + m.ph));
        ctx.fillStyle = `rgba(255, 224, 178, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(m.x * w, m.y * h, m.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (frameEl && !reduced) {
      smx += (mx - smx) * 0.06;
      smy += (my - smy) * 0.06;
      frameEl.style.transform = `translate3d(${(-smx * 9).toFixed(2)}px, ${(-smy * 7).toFixed(2)}px, 0)`;
    }
  }
  if (!reduced) raf = requestAnimationFrame(tick);

  window.addEventListener('dv:intro-progress', (e) => {
    const { progress = 0, label } = e.detail || {};
    if (fill) fill.style.width = `${Math.round(Math.max(4, Math.min(100, progress * 100)))}%`;
    if (statusEl && label) statusEl.textContent = label;
    if (progress >= 0.94) {
      running = false;
      if (raf) cancelAnimationFrame(raf);
      poster.classList.add('gone');
      setTimeout(() => { poster.style.display = 'none'; }, 700);
    }
  });
})();
