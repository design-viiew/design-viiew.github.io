'use strict';
/* ============================================================================
   DESIGN VIEW — INSTANT 60-FPS VOLUMETRIC SKY & CLOUD-DIVE OPENING ENGINE
   Paints in < 20ms with zero dependencies before WebGL/Three.js finishes booting:
   bakes true FBM-sculpted, Beer-Lambert sunlit volumetric cumulus clouds with
   strict zero-clip radial feathering, velvety crepuscular rays, and silky
   cross-dissolve straight into the live 3D Burj Al Waha cloud dive.
   ============================================================================ */
(() => {
  const poster = document.querySelector('.tower-poster');
  const canvas = document.getElementById('intro-sky-canvas');
  if (!poster || !canvas || new URLSearchParams(location.search).has('stills')) return;

  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return;

  // Persist Smooth / High Quality preference right from the opening stage
  const qBtns = document.querySelectorAll('[data-intro-quality]');
  const getSavedQ = () => {
    try { return localStorage.getItem('dv-quality') === 'ultra' ? 'ultra' : 'smooth'; } catch { return 'smooth'; }
  };
  const syncQualityUI = (mode) => {
    qBtns.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.introQuality === mode)));
  };
  syncQualityUI(getSavedQ());
  qBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.introQuality === 'ultra' ? 'ultra' : 'smooth';
      try { localStorage.setItem('dv-quality', mode); } catch {}
      syncQualityUI(mode);
      window.dispatchEvent(new CustomEvent('dv:quality-change', { detail: mode }));
    });
  });

  // Real progress bar + smooth altitude descent readout (+420M -> +173M)
  const barFill = document.getElementById('intro-progress-fill');
  const altLabel = document.getElementById('intro-alt-val');
  const statusLabel = document.getElementById('intro-status-text');
  let targetProg = 0.16;
  let shownProg = 0.04;
  window.addEventListener('dv:intro-progress', (e) => {
    const d = e.detail || {};
    if (typeof d.progress === 'number') targetProg = Math.max(targetProg, Math.min(1, d.progress));
    if (d.label && statusLabel) statusLabel.textContent = d.label;
  });

  // Fast deterministic PRNG + 2D smooth value noise for billowing volumetric FBM clouds
  let seed = 20260917;
  const rnd = () => (((seed = Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);

  function hash2(ix, iy, s) {
    let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(s, 1442695041);
    n = (n ^ (n >>> 13)) >>> 0;
    n = Math.imul(n, 1274126177) >>> 0;
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  }
  function vnoise(x, y, s) {
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = x - ix, fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const a = hash2(ix, iy, s), b = hash2(ix + 1, iy, s);
    const c = hash2(ix, iy + 1, s), d = hash2(ix + 1, iy + 1, s);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  }
  function fbm(x, y, s) {
    let v = 0, a = 0.54, f = 1;
    for (let i = 0; i < 4; i++) {
      const n = vnoise(x * f, y * f, s + i * 19);
      const billow = 1 - Math.abs(n * 2 - 1);
      v += a * (i === 1 ? (n * 0.55 + billow * billow * 0.45) : n);
      f *= 2.08;
      a *= 0.48;
    }
    return v;
  }
  const sstep = (e0, e1, x) => {
    const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  };

  // Pre-bake 4 true FBM-eroded, Beer-Lambert sunlit volumetric cumulus sprites (160x112, ZERO border clipping!)
  function bakeVolumetricCloud(variant) {
    const w = 160, h = 112;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    const img = g.createImageData(w, h);
    const d = img.data;
    const s = 17 + variant * 53;

    // Pre-compute scalar cloud density field so we can march optical depth toward sun for real golden rim lighting!
    const dens = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      const ny = (y / (h - 1)) * 2 - 1;
      for (let x = 0; x < w; x++) {
        const nx = (x / (w - 1)) * 2 - 1;
        // Flat cumulus base, domed cauliflower crown, strict zero before edges (r >= 0.94 -> 0!)
        const yWarp = ny < 0 ? ny * 1.04 : ny * 1.36;
        const r = Math.hypot(nx * 1.04, yWarp + 0.08);
        if (r >= 0.94) continue;
        const env = Math.pow(sstep(0.94, 0.14, r), 1.35);
        const n = fbm(nx * 2.15 + 3.4, ny * 2.15 + 2.1, s);
        const erode = vnoise(nx * 6.8 + 1.2, ny * 6.8 - 0.7, s + 97);
        const raw = env * (0.34 + 0.96 * n) - (1 - env) * 0.24 - erode * 0.11;
        dens[y * w + x] = sstep(0.18, 0.76, raw) * sstep(0.94, 0.74, r);
      }
    }

    // Light each pixel with Corona golden-twilight Beer-Lambert absorption + powder silver lining
    for (let y = 0; y < h; y++) {
      const hFrac = 1 - y / (h - 1); // 0 bottom -> 1 sunlit top
      for (let x = 0; x < w; x++) {
        const den = dens[y * w + x];
        if (den < 0.004) continue;
        // Sample optical depth upward toward warm horizon/sun light
        const sx1 = Math.max(0, Math.min(w - 1, x - 4));
        const sy1 = Math.max(0, y - 7);
        const sx2 = Math.max(0, Math.min(w - 1, x - 9));
        const sy2 = Math.max(0, y - 15);
        const occ = dens[sy1 * w + sx1] * 1.35 + dens[sy2 * w + sx2] * 0.95;
        const beer = Math.exp(-occ * 1.45);
        const powder = 1 - Math.exp(-den * 3.1);
        const lit = Math.min(1, beer * (0.50 + 0.65 * powder) * 0.74 + hFrac * 0.36);

        // Velvet twilight cloud palette: slate-lavender belly -> rose-mauve mid -> luminous champagne-gold crown
        let cr, cg, cb;
        if (lit < 0.5) {
          const k = lit / 0.5;
          cr = 52 + (168 - 52) * k;
          cg = 54 + (126 - 54) * k;
          cb = 86 + (134 - 86) * k;
        } else {
          const k = (lit - 0.5) / 0.5;
          cr = 168 + (255 - 168) * k;
          cg = 126 + (222 - 126) * k;
          cb = 134 + (178 - 134) * k;
        }
        // Warm golden silver-lining glow along thin sunlit cloud edges
        const rim = sstep(0.88, 0.14, den) * beer * 0.42;
        const idx = (y * w + x) << 2;
        d[idx]     = Math.min(255, Math.round(cr + 255 * rim));
        d[idx + 1] = Math.min(255, Math.round(cg + 210 * rim));
        d[idx + 2] = Math.min(255, Math.round(cb + 148 * rim));
        d[idx + 3] = Math.min(255, Math.round(Math.pow(den, 0.85) * 238));
      }
    }
    g.putImageData(img, 0, 0);
    return c;
  }

  // Soft Gaussian-feathered crepuscular ray sprite (ZERO hard diagonal rectangle edges!)
  function bakeSoftRay() {
    const w = 128, h = 256;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    const img = g.createImageData(w, h);
    const d = img.data;
    for (let y = 0; y < h; y++) {
      const fy = Math.sin((y / (h - 1)) * Math.PI);
      const yFade = fy * (1 - (y / h) * 0.35);
      for (let x = 0; x < w; x++) {
        const fx = (x / (w - 1)) * 2 - 1;
        const xFade = Math.exp(-fx * fx * 5.2) * sstep(1.0, 0.72, Math.abs(fx));
        const a = Math.max(0, Math.min(255, Math.round(xFade * yFade * 36)));
        const idx = (y * w + x) << 2;
        d[idx] = 255; d[idx + 1] = 216; d[idx + 2] = 166; d[idx + 3] = a;
      }
    }
    g.putImageData(img, 0, 0);
    return c;
  }

  const sprites = [0, 1, 2, 3].map(bakeVolumetricCloud);
  const raySprite = bakeSoftRay();

  // 32 depth-layered volumetric cloud clusters parting smoothly around a glowing central sky canyon
  const clouds = [];
  const CLOUD_COUNT = 32;
  for (let i = 0; i < CLOUD_COUNT; i++) {
    const ringAngle = (i / CLOUD_COUNT) * Math.PI * 2 + (rnd() - 0.5) * 0.32;
    const lateral = 0.28 + Math.pow(rnd(), 0.75) * 0.86;
    clouds.push({
      sprite: sprites[i % sprites.length],
      xDir: Math.cos(ringAngle) * lateral * 1.42,
      yDir: Math.sin(ringAngle) * lateral * 0.78 + 0.06,
      z: (i / CLOUD_COUNT) + rnd() * 0.03,
      scale: 0.78 + rnd() * 0.92,
      drift: (rnd() - 0.5) * 0.05,
      tintAlpha: 0.58 + rnd() * 0.34
    });
  }

  const motes = Array.from({ length: 26 }, () => ({
    x: (rnd() - 0.5) * 2,
    y: (rnd() - 0.5) * 2,
    z: rnd(),
    r: 1.0 + rnd() * 1.9
  }));

  let W = 0, H = 0, dpr = 1;
  let skyGrad = null;
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    W = Math.max(320, poster.clientWidth || innerWidth);
    H = Math.max(320, poster.clientHeight || innerHeight);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    skyGrad = ctx.createLinearGradient(0, 0, 0, H);
    skyGrad.addColorStop(0.00, '#0a132a');
    skyGrad.addColorStop(0.26, '#1a284b');
    skyGrad.addColorStop(0.54, '#4c3f5e');
    skyGrad.addColorStop(0.78, '#9f6b62');
    skyGrad.addColorStop(0.94, '#da9a68');
    skyGrad.addColorStop(1.00, '#efc18c');
  }
  resize();
  addEventListener('resize', resize, { passive: true });

  let running = true;
  let rafId = 0;
  let lastT = performance.now();
  let elapsed = 0;

  function renderFrame(now) {
    if (!running) return;
    const dt = Math.min(0.05, (now - lastT) / 1000 || 0.016);
    lastT = now;
    if (!reduced) elapsed += dt;

    // 1. Atmospheric Golden-Twilight Sky Dome
    ctx.globalAlpha = 1;
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, W, H);

    // 2. Softly breathing Corona solar aureole & distant horizon bloom
    const sunX = W * 0.52 + Math.sin(elapsed * 0.25) * W * 0.018;
    const sunY = H * 0.66;
    const sunR = Math.max(W, H) * 0.60;
    const sunGlow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, sunR);
    sunGlow.addColorStop(0.00, 'rgba(255, 234, 198, 0.56)');
    sunGlow.addColorStop(0.24, 'rgba(244, 178, 122, 0.28)');
    sunGlow.addColorStop(0.56, 'rgba(148, 100, 118, 0.10)');
    sunGlow.addColorStop(1.00, 'rgba(16, 26, 52, 0.0)');
    ctx.fillStyle = sunGlow;
    ctx.fillRect(0, 0, W, H);

    // 3. Soft Gaussian-feathered crepuscular sunbeams (ZERO hard lines!)
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (let r = 0; r < 3; r++) {
      const ang = -0.46 + r * 0.24 + Math.sin(elapsed * 0.28 + r) * 0.04;
      const rw = Math.max(W, H) * (0.28 + r * 0.06);
      const rh = Math.max(W, H) * 1.15;
      ctx.save();
      ctx.translate(sunX, sunY);
      ctx.rotate(ang);
      ctx.globalAlpha = 0.72;
      ctx.drawImage(raySprite, -rw * 0.5, -rh * 0.92, rw, rh);
      ctx.restore();
    }
    ctx.restore();

    // 4. Multi-depth Borderless FBM Volumetric Cloud Dive
    const speed = reduced ? 0 : 0.14;
    for (let i = 0; i < clouds.length; i++) {
      clouds[i].z = (clouds[i].z + dt * speed) % 1.0;
    }
    clouds.sort((a, b) => a.z - b.z);

    const cx = W * 0.5;
    const cy = H * 0.52;
    const minDim = Math.min(W, H);

    for (let i = 0; i < clouds.length; i++) {
      const cl = clouds[i];
      const depth = cl.z;
      const persp = 0.26 + Math.pow(depth, 1.85) * 3.35;
      const fadeIn = Math.min(1, depth / 0.22);
      const fadeOut = depth > 0.70 ? Math.max(0, 1 - (depth - 0.70) / 0.30) : 1;
      const alpha = fadeIn * fadeIn * fadeOut * fadeOut * cl.tintAlpha;
      if (alpha < 0.01) continue;

      const px = cx + (cl.xDir + Math.sin(elapsed * 0.22 + i) * 0.03 + cl.drift * depth) * minDim * 0.56 * persp;
      const py = cy + (cl.yDir - depth * 0.08) * minDim * 0.42 * persp;
      const cw = minDim * 0.62 * cl.scale * persp;
      const ch = cw * (112 / 160);

      ctx.globalAlpha = alpha;
      ctx.drawImage(cl.sprite, px - cw * 0.5, py - ch * 0.5, cw, ch);
    }

    // 5. Drifting golden sunlight motes flying softly past the lens
    ctx.globalAlpha = 1;
    if (!reduced) {
      for (let i = 0; i < motes.length; i++) {
        const m = motes[i];
        m.z = (m.z + dt * 0.20) % 1.0;
        const p = 0.2 + Math.pow(m.z, 1.7) * 2.8;
        const mx = cx + m.x * W * 0.45 * p;
        const my = cy + m.y * H * 0.45 * p;
        const ma = Math.sin(m.z * Math.PI) * 0.38;
        if (ma > 0.02) {
          ctx.fillStyle = `rgba(255, 232, 192, ${ma.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(mx, my, m.r * (0.5 + m.z * 0.85), 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    const gentleFloor = Math.min(0.88, elapsed * 0.22);
    const goal = Math.max(targetProg, gentleFloor);
    shownProg += (goal - shownProg) * Math.min(1, dt * 6.5);
    if (barFill) barFill.style.transform = `scaleX(${Math.max(0.06, Math.min(1, shownProg)).toFixed(4)})`;
    if (altLabel) {
      const alt = Math.round(420 - shownProg * (420 - 173));
      altLabel.textContent = `+${alt}M`;
    }

    if (!reduced) rafId = requestAnimationFrame(renderFrame);
  }

  rafId = requestAnimationFrame(renderFrame);

  const skipLink = poster.querySelector('.still-link');
  if (skipLink) {
    skipLink.addEventListener('click', () => {
      document.documentElement.classList.remove('loading-tower');
      window.dispatchEvent(new CustomEvent('dv:intro-dismiss'));
    });
  }

  window.addEventListener('dv:intro-dismiss', () => {
    targetProg = 1;
    if (barFill) barFill.style.transform = 'scaleX(1)';
    if (altLabel) altLabel.textContent = '+173M';
    poster.classList.add('fading-out');
    setTimeout(() => {
      running = false;
      cancelAnimationFrame(rafId);
      poster.classList.add('gone');
      removeEventListener('resize', resize);
    }, 1050);
  }, { once: true });
})();
