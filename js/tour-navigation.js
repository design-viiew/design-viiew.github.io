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
    }
    brand.ariaLabel = 'Back to Design View';
  }

  const quote = document.querySelector('a.quote-pill');
  if (quote) quote.href = home + '#pricing';

  const preview = new URL(home, location.href);
  preview.searchParams.set('stills', '1');
  const room = new URLSearchParams(location.hash.replace(/^#\/?/, '')).get('room');
  if (['kitchen','reception','spa','cinema','terrace'].includes(room)) preview.searchParams.set('view', room);
  preview.hash = 'rooms';
  function offerPreview() {
    if (loader.classList.contains('done')) return;
    loader.removeAttribute('aria-hidden');
    loader.setAttribute('role', 'status');
    const title = loader && loader.querySelector('.serif');
    if (title) title.textContent = 'Still loading? Check your connection and WebGL 2 support.';
    if (back) {
      back.href = preview.href;
      back.textContent = 'View room renders without 3D →';
    }
  }
  const timeout = setTimeout(offerPreview, 12000);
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
