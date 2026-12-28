/* Design View service worker: offline shell + cached assets */
const V = 'dv-v30';
const SHELL = [
  './', 'index.html', 'projects.html', 'tour.html',
  'css/atelier.css', 'css/store.css', 'css/building.css', 'css/premium.css', 'css/styles.css', 'css/tour-plus.css',
  'js/intro-sky.js', 'js/store.js', 'js/premium.js', 'js/webmcp.js'
];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL).catch(() => {})).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('dv-v') && x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/') || u.pathname.startsWith('/.well-known/') || r.headers.has('range')) return;
  // Vendored Three.js is scoped to the shell version. Leave project code network-first.
  const assetsPath = new URL('assets/', self.registration.scope).pathname;
  const vendor = u.pathname.startsWith(new URL('js/vendor/three/', self.registration.scope).pathname);
  if (vendor || u.pathname.startsWith(assetsPath)) {
    let putPromise = null;
    const response = caches.open(V).then(async cache => {
      const cached = await cache.match(r);
      const storedAt = cached && Date.parse(cached.headers.get('date') || '');
      const forceRefresh = r.cache === 'reload' || r.cache === 'no-cache' || r.cache === 'no-store';
      if (!forceRefresh && cached && (vendor || (Number.isFinite(storedAt) && Date.now() - storedAt < 86400000))) return cached;
      try {
        const res = await fetch(r);
        if (res.ok && r.cache !== 'no-store') {
          const copy = res.clone();
          putPromise = cache.put(r, copy).catch(() => {});
          e.waitUntil(putPromise);
        }
        return res;
      } catch (error) {
        if (cached) return cached;
        throw error;
      }
    }).catch(() => fetch(r));
    e.respondWith(response);
    return;
  }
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
