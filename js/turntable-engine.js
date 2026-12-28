/* Lightweight exterior viewer. Uses real turntable frames when present and
   keeps the existing architectural stills as an instant, graceful fallback. */
const moods = ['day', 'dusk', 'night'];
const fallback = { day: 'assets/tower-masterpiece.webp', dusk: 'assets/blue-hour.webp', night: 'assets/tower-masterpiece.webp' };

const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const lerp = (a, b, t) => a + (b - a) * t;

class TurntableEngine {
  constructor() {
    this.canvas = document.querySelector('#turntable-canvas');
    this.building = document.querySelector('#building');
    if (!this.canvas || !this.building) return;
    this.ctx = this.canvas.getContext('2d', { alpha: false, desynchronized: true });
    this.images = Object.fromEntries(moods.map(m => [m, Array(72).fill(null)]));
    this.ready = Object.fromEntries(moods.map(m => [m, false]));
    this.angle = 0;
    this.velocity = 0.018;
    this.drag = false;
    this.lastX = 0;
    this.targetMood = 'dusk';
    this.moodMix = { day: 0, dusk: 1, night: 0 };
    this.frame = 0;
    this.hasFrames = false;
    this.resize = this.resize.bind(this);
    this.pointerDown = this.pointerDown.bind(this);
    this.pointerMove = this.pointerMove.bind(this);
    this.pointerUp = this.pointerUp.bind(this);
    this.building.hidden = false;
    this.building.classList.add('dv-hero-revealed');
    const language = new URLSearchParams(location.search).get('lang') === 'en' ? 'en' : 'ar';
    document.documentElement.lang = language;
    document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
    const languageButton = document.querySelector('#language-toggle');
    if (languageButton) languageButton.textContent = language === 'ar' ? 'EN' : 'عربي';
    if (language === 'en') {
      const copy = { '.dv-hero-kicker span': 'Dubai Hills  /  United Arab Emirates', '.tower-note': 'Forty floors above the fairways. Explore the tower, then walk through the penthouse.', '#walk-now span': 'Enter residence', '.still-link': 'View interiors ↓', '.scroll-floor-hint': 'Scroll to change floor', '#visit span': 'Enter floor' };
      Object.entries(copy).forEach(([selector, value]) => { const node = document.querySelector(selector); if (node) node.textContent = value; });
      const labelsEn = { '0.22': 'Day', '0.72': 'Dusk', '0.95': 'Night', '0.86': 'Storm' };
      document.querySelectorAll('[data-tod]').forEach(node => { node.textContent = labelsEn[node.dataset.tod]; });
      const cameraEn = { hero: 'Orbit', podium: 'Arrival', crown: 'Crown', cityview: 'Skyline' };
      document.querySelectorAll('[data-cam]').forEach(node => { node.textContent = cameraEn[node.dataset.cam]; });
    }
    languageButton?.addEventListener('click', () => { const next = language === 'ar' ? 'en' : 'ar'; const url = new URL(location.href); url.searchParams.set('lang', next); location.href = url.href; });
    document.documentElement.classList.remove('loading-tower');
    this.canvas.addEventListener('pointerdown', this.pointerDown);
    this.canvas.addEventListener('pointermove', this.pointerMove);
    this.canvas.addEventListener('pointerup', this.pointerUp);
    this.canvas.addEventListener('pointercancel', this.pointerUp);
    this.canvas.addEventListener('wheel', e => { e.preventDefault(); this.angle += e.deltaY * 0.0008; }, { passive: false });
    addEventListener('resize', this.resize, { passive: true });
    this.bindControls();
    this.resize();
    fetch('assets/turntable/manifest.json').then(r => r.ok ? r.json() : null).then(manifest => {
      if (!manifest || !manifest.length) { moods.forEach(m => this.loadFallback(m)); return; }
      this.hasFrames = true;
      this.loadMood('dusk', true); this.loadMood('day'); this.loadMood('night');
    }).catch(() => moods.forEach(m => this.loadFallback(m)));
    requestAnimationFrame(() => this.draw());
  }

  bindControls() {
    document.querySelectorAll('[data-tod]').forEach(button => button.addEventListener('click', () => {
      this.targetMood = button.dataset.weather === 'rain' ? 'night' : (button.dataset.tod === '0.22' ? 'day' : button.dataset.tod === '0.95' ? 'night' : 'dusk');
      document.querySelectorAll('[data-tod]').forEach(b => b.setAttribute('aria-pressed', String(b === button)));
    }));
    document.querySelectorAll('[data-cam]').forEach(button => button.addEventListener('click', () => {
      const positions = { hero: 0, podium: 0.16, crown: 0.58, cityview: -0.28 };
      this.angle = positions[button.dataset.cam] ?? 0;
      document.querySelectorAll('[data-cam]').forEach(b => b.setAttribute('aria-pressed', String(b === button)));
    }));
    document.querySelector('#resetCamera')?.addEventListener('click', () => { this.angle = 0; this.velocity = 0.018; });
  }

  loadMood(mood, eager = false) {
    const slots = eager ? [0, 6, 12, 18, 24, 30, 36, 42, 48, 54, 60, 66] : Array.from({ length: 72 }, (_, i) => i);
    slots.forEach(i => this.loadFrame(mood, i));
  }

  loadFallback(mood) {
    if (this.images[mood][0]) return;
    const image = new Image(); image.decoding = 'async'; image.onload = () => { this.images[mood].fill(image); this.ready[mood] = true; }; image.src = fallback[mood];
  }

  loadFrame(mood, i) {
    if (this.images[mood][i]) return;
    const image = new Image();
    image.decoding = 'async';
    image.src = `assets/turntable/${mood}/frame_${String(i).padStart(3, '0')}.webp`;
    image.onload = () => { this.images[mood][i] = image; this.ready[mood] = true; };
    image.onerror = () => this.loadFallback(mood);
  }

  pointerDown(e) { this.drag = true; this.lastX = e.clientX; this.velocity = 0; this.canvas.setPointerCapture?.(e.pointerId); }
  pointerMove(e) { if (!this.drag) return; const dx = e.clientX - this.lastX; this.lastX = e.clientX; this.angle += dx * 0.006; this.velocity = dx * 0.0012; }
  pointerUp() { this.drag = false; }
  resize() { const dpr = Math.min(devicePixelRatio || 1, 2); this.canvas.width = Math.floor(innerWidth * dpr); this.canvas.height = Math.floor(innerHeight * dpr); this.canvas.style.width = `${innerWidth}px`; this.canvas.style.height = `${innerHeight}px`; this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0); }

  draw() {
    const ctx = this.ctx, w = innerWidth, h = innerHeight;
    this.velocity = this.drag ? this.velocity : lerp(this.velocity, 0.012, 0.012);
    this.angle += this.velocity;
    moods.forEach(m => { const target = m === this.targetMood ? 1 : 0; this.moodMix[m] = lerp(this.moodMix[m], target, 0.055); });
    const total = moods.reduce((a, m) => a + this.moodMix[m], 0) || 1;
    ctx.fillStyle = '#0e0d0c'; ctx.fillRect(0, 0, w, h);
    const index = ((Math.round(this.angle * 72 / (Math.PI * 2)) % 72) + 72) % 72;
    moods.forEach(m => { const image = this.images[m][index] || this.images[m][0]; if (!image) return; const weight = this.moodMix[m] / total; ctx.globalAlpha = weight; const scale = Math.max(w / image.width, h / image.height); const iw = image.width * scale, ih = image.height * scale; ctx.drawImage(image, (w - iw) / 2, (h - ih) / 2, iw, ih); });
    ctx.globalAlpha = 1;
    this.frame = requestAnimationFrame(() => this.draw());
  }
}

window.DV_TURNTABLE = new TurntableEngine();
