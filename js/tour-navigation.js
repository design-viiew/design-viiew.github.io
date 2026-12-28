// Keep the studio reachable even if graphics or module loading fails.
(() => {
  const back = document.getElementById('loading-back');
  const loader = document.getElementById('preloader');
  const home = 'index.html' + location.search;
  if (back) back.href = home;

  const brand = document.querySelector('.brand-mark');
  if (brand) {
    brand.href = home;
    if (new URLSearchParams(location.search).has('tower')) {
      const sub = brand.querySelector('.mono');
      if (sub) sub.textContent = '← BACK TO TOWER';
      brand.title = 'Back to tower';
      window.addEventListener('dv:state-change', event => {
        const floor = event.detail?.activeFloor;
        if (!Number.isInteger(floor)) return;
        const target = new URL(brand.href);
        target.searchParams.set('floor', floor);
        brand.href = target.href;
      });
    }
    brand.ariaLabel = 'Back to Design View';
  }

  const quote = document.querySelector('a.quote-pill');
  if (quote) quote.href = home + '#pricing';

  const preview = new URL(home, location.href);
  preview.searchParams.set('stills', '1');
  const room = new URLSearchParams(location.hash.replace(/^#\/?/, '')).get('room');
  if (['kitchen','reception','spa','bedroom','cinema','terrace'].includes(room)) preview.searchParams.set('view', room);
  preview.hash = 'rooms';
  function offerPreview() {
    if (loader.classList.contains('done')) return;
    loader.removeAttribute('aria-hidden');
    loader.setAttribute('role', 'status');
    const title = loader && loader.querySelector('.serif');
    if (title) title.textContent = 'Still loading? You can open room renders below.';
    if (back) {
      back.href = preview.href;
      back.textContent = 'View room renders without 3D →';
    }
  }
  const timeout = setTimeout(offerPreview, 12000);
  window.addEventListener('dv:tour-unavailable', () => {
    clearTimeout(timeout);
    offerPreview();
    loader.querySelector('.serif').textContent = '3D is unavailable on this browser. Explore the still renders instead.';
  });
  document.addEventListener('webglcontextcreationerror', offerPreview, true);
  document.querySelector('script[src="js/app.js"]')?.addEventListener('error', offerPreview);
  document.addEventListener('webglcontextlost', () => {
    if (!loader.classList.contains('done')) return offerPreview();
    if (document.getElementById('recover-tour')) return;
    const link = document.createElement('a');
    link.id = 'recover-tour';
    link.href = preview.href;
    link.textContent = '3D interrupted · Open still renders →';
    document.body.append(link);
    link.focus();
  }, true);

  function ready() {
    if (!loader || !loader.classList.contains('done')) return;
    clearTimeout(timeout);
    observer.disconnect();
    if (back) back.remove();
  }
  const observer = new MutationObserver(ready);
  if (loader) observer.observe(loader, { attributes: true, attributeFilter: ['class'] });
  ready();
})();
