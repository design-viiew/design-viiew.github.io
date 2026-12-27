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

  const quote = document.querySelector('.top-bar a.hud-btn');
  if (quote) quote.href = home + '#pricing';

  const timeout = setTimeout(() => {
    const title = loader && loader.querySelector('.serif');
    if (title) title.textContent = 'Still loading? Check your connection and WebGL 2 support.';
    if (back) back.textContent = 'Return to previews and pricing';
  }, 15000);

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
