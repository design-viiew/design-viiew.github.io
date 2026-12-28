'use strict';
const $ = s => document.querySelector(s);
const all = s => [...document.querySelectorAll(s)];
const url = new URL(location.href);
if (/^#\/?(?:fl=|room=)/.test(url.hash)) location.replace('tour.html' + url.search + url.hash);
if (url.hash === '#commission') location.replace('#pricing');

const usd = n => '$' + n.toLocaleString('en-US');
const daysText = n => 'Approx. ' + n + ' days';

function menu(open) {
  const nav = $('#nav');
  const btn = $('#menu');
  if (!nav || !btn) return;
  nav.classList.toggle('open', open);
  btn.setAttribute('aria-expanded', open);
  btn.textContent = open ? '×' : '☰';
}
if ($('#menu')) {
  $('#menu').onclick = () => menu(!$('#nav').classList.contains('open'));
}
document.addEventListener('click', e => { if (!e.target.closest('#menu')) menu(false); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#nav.open')) { menu(false); $('#menu').focus(); } });

const rooms = [
  ['reception', 'Living Room'],
  ['terrace', 'Sky Terrace'],
  ['kitchen', 'Oak Kitchen'],
  ['spa', 'Private Spa'],
  ['bedroom', 'Master Suite'],
  ['cinema', 'Home Cinema']
];
let current = Math.max(0, rooms.findIndex(([id]) => id === url.searchParams.get('view')));
let roomsHydrated = false;
const thumbs = rooms.map(([id, name], i) => {
  const b = document.createElement('button');
  b.title = name;
  b.setAttribute('aria-label', name);
  b.innerHTML = '<img decoding="async" alt="' + name + '" data-src="assets/' + id + '.webp">';
  b.onclick = () => showRoom(i);
  $('#thumbs').append(b);
  return b;
});

function hydrateRooms() {
  if (roomsHydrated) return;
  roomsHydrated = true;
  thumbs.forEach((b) => {
    const im = b.querySelector('img[data-src]');
    if (im) { im.src = im.dataset.src; im.removeAttribute('data-src'); }
  });
  const scene = $('#scene');
  if (scene && scene.dataset.src) {
    scene.src = scene.dataset.src;
    scene.removeAttribute('data-src');
  }
}

function showRoom(index, forceHydrate = true) {
  current = (index + rooms.length) % rooms.length;
  const [id, name] = rooms[current];
  const scene = $('#scene');
  if (forceHydrate) {
    hydrateRooms();
    if (scene && !scene.src.endsWith('/' + id + '.webp')) {
      scene.src = 'assets/' + id + '.webp';
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
        scene.animate([{ opacity: 0.55, transform: 'scale(1.04)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 650, easing: 'ease-out' });
      }
    }
  } else if (scene) {
    scene.dataset.src = 'assets/' + id + '.webp';
  }
  if (scene) scene.alt = name;
  $('#room').textContent = name;
  $('#enter').href = 'tour.html#/room=' + id;
  $('#counter').textContent = '0' + (current + 1);
  $('.track i').style.width = (current + 1) * 100 / rooms.length + '%';
  thumbs.forEach((b, i) => b.setAttribute('aria-pressed', i === current));
}
showRoom(current, false);
// Wait until the live tower has its final scroll height before observing the rooms.
function observeMedia() {
  const gallery = all('img[data-src]').filter(img => !img.closest('#rooms'));
  const roomsPanel = $('#rooms');
  const reveal = element => {
    if (element === roomsPanel) return hydrateRooms();
    if (!element.dataset.src) return;
    element.src = element.dataset.src;
    element.removeAttribute('data-src');
  };
  if (!('IntersectionObserver' in window)) {
    [roomsPanel,...gallery].forEach(reveal);
    return;
  }
  const io = new IntersectionObserver(entries => {
    for (const entry of entries) if (entry.isIntersecting) {
      io.unobserve(entry.target);
      reveal(entry.target);
    }
  }, {rootMargin:'380px 0px'});
  [roomsPanel,...gallery].forEach(el => io.observe(el));
}
all('a[href="#rooms"]').forEach(a => a.addEventListener('click',hydrateRooms,{once:true}));
if (location.hash === '#rooms' || url.searchParams.has('stills')) hydrateRooms();
if (document.documentElement.classList.contains('loading-tower')) {
  window.addEventListener('dv:intro-dismiss',observeMedia,{once:true});
} else observeMedia();
$('#next').onclick = () => showRoom(current + 1);
$('#prev').onclick = () => showRoom(current - 1);

let touch;
$('.hero').addEventListener('touchstart', e => { touch = e.touches[0]; }, { passive: true });
$('.hero').addEventListener('touchend', e => {
  const end = e.changedTouches[0];
  if (!touch) return;
  const dx = end.clientX - touch.clientX;
  if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(end.clientY - touch.clientY) * 2) showRoom(current - Math.sign(dx));
}, { passive: true });

$('#share').onclick = async () => {
  const link = new URL(location.pathname, location.href);
  link.hash = 'rooms';
  link.searchParams.set('view', rooms[current][0]);
  if (link.protocol === 'file:') {
    $('#notice').textContent = 'Sharing needs a hosted link';
  } else {
    if (navigator.share) {
      try { await navigator.share({ title: 'Design View · ' + rooms[current][1], url: link.href }); return; }
      catch (e) { if (e.name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(link.href); $('#notice').textContent = 'View link copied'; }
    catch { prompt('Copy this link', link.href); }
  }
  setTimeout(() => { $('#notice').textContent = ''; }, 3200);
};

// Confirmed starting USD packages & optional extras
const plans = [
  ['Apartment', 800, 5, 'reception', 'One residence with connected rooms and free movement.'],
  ['Villa or duplex', 1400, 8, 'terrace', 'Multiple levels, interior spaces and outdoor areas.'],
  ['City & tower', 2200, 12, 'burj-al-waha-720x960', 'Explore the building and its surroundings, then enter a show unit.']
];
const extras = [
  ['Daylight and sunset control', 150, 1],
  ['Interactive appliances, taps and cabinets', 180, 2],
  ['Material and drawing views', 120, 1]
];

let selected = Number(url.searchParams.get('plan')) || 0;
if (!Object.hasOwn(plans, selected)) selected = 0;

const options = extras.map(([name, fee, days], i) => {
  const label = document.createElement('label');
  label.innerHTML = '<input type="checkbox"><span>' + name + '<br><small>+' + days + (days === 1 ? ' day' : ' days') + '</small></span><b>+' + usd(fee) + '</b>';
  const input = label.querySelector('input');
  input.checked = url.searchParams.getAll('extra').includes(String(i));
  input.onchange = quote;
  $('#extras').append(label);
  return input;
});

const cards = plans.map(([name, price, days, img, desc], i) => {
  const b = document.createElement('button');
  b.className = 'plan';
  b.innerHTML = '<img loading="lazy" src="assets/' + img + '.webp" alt=""><span class="info"><strong>' + name + '</strong><small>' + desc + '</small><span class="amount">From <bdi>' + usd(price) + '</bdi></span>' + daysText(days) + '</span>';
  b.onclick = () => { selected = i; quote(); };
  $('#plans').append(b);
  return b;
});

const areaInput = $('#scope-area');
const roomsInput = $('#scope-rooms');
for (const field of [areaInput, roomsInput]) {
  const value = url.searchParams.get(field.id);
  if (value && /^\d+$/.test(value)) field.value = value;
}
if (areaInput) areaInput.oninput = quote;
if (roomsInput) roomsInput.oninput = quote;

function quote() {
  const [plan, price, days] = plans[selected];
  const chosen = extras.filter((_, i) => options[i].checked);
  const cost = usd(chosen.reduce((sum, item) => sum + item[1], price));
  const time = daysText(chosen.reduce((sum, item) => sum + item[2], days));
  const area = areaInput ? areaInput.value : 180;
  const roomCount = roomsInput ? roomsInput.value : 5;
  if ($('#scope-area-val')) $('#scope-area-val').textContent = area + ' m²';
  if ($('#scope-rooms-val')) $('#scope-rooms-val').textContent = roomCount;
  cards.forEach((b, i) => b.setAttribute('aria-pressed', i === selected));
  $('#total').textContent = cost;
  $('#duration').textContent = plan + ' · ' + time;
  const items = chosen.map(x => x[0]).join(', ') || 'None';
  return 'Hi Design View! I’d like a walkable 3D tour.' +
    '\n' + plan + ' · ' + cost + ' USD · ' + time +
    '\nApprox. area: ' + area + ' m² · Spaces: ' + roomCount +
    '\nExtras: ' + items +
    '\nCan you confirm the quote and earliest start date?';
}
quote();

const visit = $('#visit-date');
const today = new Date();
visit.min = new Date(today - today.getTimezoneOffset()*60000).toISOString().slice(0,10);
visit.onchange = () => {
  const text = $('#brief textarea');
  const body = text.value.replace(/\nPreferred consultation date: \d{4}-\d{2}-\d{2}/g,'');
  text.value = body + (visit.value && visit.validity.valid ? '\nPreferred consultation date: ' + visit.value : '');
  $('#copy').textContent = 'Copy request';
};
$('#request').onclick = () => {
  const ta = $('#brief textarea');
  const base = quote();
  if (ta.dataset.base !== base) {
    ta.value = base;
    ta.dataset.base = base;
    visit.onchange();
  }
  $('#copy').textContent = 'Copy request';
  $('#brief').showModal();
};
if ($('#export-pdf')) {
  $('#export-pdf').onclick = () => window.print();
  const summary = document.createElement('pre');
  summary.id = 'print-estimate';
  document.body.append(summary);
  window.addEventListener('beforeprint', () => {
    summary.textContent = 'Design View · Starting estimate\n\n' + quote().split('\n').slice(1,-1).join('\n') +
      '\n\nFinal fee and timing follow plan review.\ninstagram.com/design.viiew';
  });
}
$('#copy').onclick = async () => {
  try {
    if (!visit.reportValidity()) return;
    const message = $('#brief textarea').value;
    await navigator.clipboard.writeText(window.DV_COMPOSE_BRIEF?.(message) ?? message);
    $('#copy').textContent = 'Copied ✓';
  } catch {
    const ta = $('#brief textarea');
    ta.value = window.DV_COMPOSE_BRIEF?.(ta.value) ?? ta.value;
    ta.focus();
    ta.select();
    $('#copy').textContent = 'Select Copy on your device';
  }
};
$('#brief textarea').oninput = () => { $('#copy').textContent = 'Copy request'; };

const faq = [
  ['How is this different from a 360° photo?',
   'You choose where to walk and where to look freely. Drag to look around, click the floor or use WASD/arrows to move, open appliances and switch finishes live.'],
  ['Will buyers need an app?',
   'No. The tour runs directly in any modern browser supporting WebGL 2. Still architectural previews remain available as a fast fallback on older devices.'],
  ['What should I send for a quote?',
   'Send a dimensioned floor plan (PDF/CAD/image), area, number of floors and target date. Any 3D model or finish moodboard helps speed up production.'],
  ['What can change the estimate?',
   'Total area, 3D model readiness, custom furniture and number of interactive spaces affect production time and fee. We confirm scope, revisions and deliverables before starting.']
];
for (const [q, a] of faq) {
  const d = document.createElement('details');
  d.innerHTML = '<summary>' + q + '</summary><p>' + a + '</p>';
  $('#answers').append(d);
}

function projectParams() {
  const params = new URLSearchParams();
  params.set('view', rooms[current][0]);
  params.set('plan', selected);
  for (const field of [areaInput, roomsInput]) params.set(field.id, field.value);
  options.forEach((item, i) => { if (item.checked) params.append('extra', i); });
  return params;
}
window.projectParams = projectParams;

for (const link of all('a[href^="tour.html"]')) {
  link.addEventListener('click', () => {
    const hash = link.hash;
    link.search = projectParams().toString();
    if (hash) link.hash = hash;
  });
}
