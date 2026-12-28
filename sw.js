/* Design View service worker: offline shell + cached assets */
const V = 'dv-v22';
const SHELL = [
  './', 'index.html', 'projects.html', 'tour.html',
  'css/store.css', 'css/building.css', 'css/premium.css', 'css/styles.css', 'css/tour-plus.css',
  'js/intro-sky.js', 'js/store.js', 'js/premium.js', 'js/webmcp.js', 'assets/burj-al-waha-720x960.webp',
  'assets/dubai-hills-dusk-pano.webp', 'assets/corona-travertine.webp', 'assets/corona-oak-plank.webp'
];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL).catch(() => {})).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('dv-v') && x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/') || u.pathname.startsWith('/.well-known/') || r.headers.has('range')) return;
  if (r.mode === 'navigate') {
    e.respondWith(fetch(r).then(res => {
      if (res.ok) {
        const copy = res.clone();
        caches.open(V).then(cache => cache.put(u.pathname, copy)).catch(() => {});
      }
      return res;
    }).catch(async () => (await caches.match(u.pathname)) || caches.match('index.html')));
    return;
  }
  e.respondWith(fetch(r).then(res => { if (res.ok) { const c = res.clone(); caches.open(V).then(x => x.put(r, c)); } return res; }).catch(() => caches.match(r)));
});
