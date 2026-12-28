const rooms = ['reception', 'kitchen', 'bedroom', 'terrace', 'spa', 'cinema'];
const labels = { reception: 'الاستقبال', kitchen: 'المطبخ', bedroom: 'غرفة النوم', terrace: 'التراس', spa: 'السبا', cinema: 'السينما' };
const stills = Object.fromEntries(rooms.map(room => [room, `assets/${room}.webp`]));

class PanoTour {
  constructor() {
    this.root = document.querySelector('#pano-root');
    this.canvas = document.querySelector('#pano-canvas');
    this.ctx = this.canvas.getContext('2d', { alpha: false, desynchronized: true });
    this.room = this.readRoom(); this.image = new Image(); this.offset = 0; this.velocity = 0; this.drag = false; this.lastX = 0; this.zoom = 1;
    this.bind(); this.resize(); this.load(); addEventListener('resize', () => this.resize(), { passive: true }); requestAnimationFrame(() => this.draw());
  }
  readRoom() { const match = location.hash.match(/room=([a-z]+)/); return rooms.includes(match?.[1]) ? match[1] : 'reception'; }
  bind() {
    this.canvas.addEventListener('pointerdown', e => { this.drag = true; this.lastX = e.clientX; this.velocity = 0; this.canvas.setPointerCapture?.(e.pointerId); });
    this.canvas.addEventListener('pointermove', e => { if (!this.drag) return; const dx = e.clientX - this.lastX; this.lastX = e.clientX; this.offset += dx; this.velocity = dx; });
    ['pointerup', 'pointercancel'].forEach(type => this.canvas.addEventListener(type, () => { this.drag = false; }));
    this.canvas.addEventListener('wheel', e => { e.preventDefault(); this.zoom = Math.max(1, Math.min(1.5, this.zoom - e.deltaY * .001)); }, { passive: false });
    document.querySelectorAll('[data-pano-room]').forEach(button => button.addEventListener('click', () => this.go(button.dataset.panoRoom)));
    addEventListener('hashchange', () => { const next = this.readRoom(); if (next !== this.room) { this.room = next; this.load(); } });
  }
  go(room) { location.hash = `#/room=${room}`; }
  load() {
    this.image = new Image(); this.image.decoding = 'async';
    this.image.onload = () => { document.querySelector('#pano-room-label').textContent = labels[this.room]; };
    fetch('assets/panos/manifest.json').then(r => r.ok ? r.json() : []).then(list => {
      const available = Array.isArray(list) ? list : (list.rooms || []);
      this.image.src = available.includes(this.room) ? `assets/panos/${this.room}.webp` : stills[this.room];
    }).catch(() => { this.image.src = stills[this.room]; });
  }
  resize() { const dpr = Math.min(devicePixelRatio || 1, 2); this.canvas.width = innerWidth * dpr; this.canvas.height = innerHeight * dpr; this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0); }
  draw() { const ctx = this.ctx, w = innerWidth, h = innerHeight; this.velocity *= .94; this.offset += this.velocity; ctx.fillStyle = '#0e0d0c'; ctx.fillRect(0, 0, w, h); if (this.image.complete && this.image.naturalWidth) { const scale = Math.max(w / this.image.width, h / this.image.height) * this.zoom, iw = this.image.width * scale, ih = this.image.height * scale; const x = (w - iw) / 2 + this.offset; ctx.drawImage(this.image, x, (h - ih) / 2, iw, ih); if (x > 0) ctx.drawImage(this.image, x - iw, (h - ih) / 2, iw, ih); if (x + iw < w) ctx.drawImage(this.image, x + iw, (h - ih) / 2, iw, ih); } requestAnimationFrame(() => this.draw()); }
}
window.DV_PANO = new PanoTour();
