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
const suite = $('#rooms');
const roomStage = $('.room-stage');
const film = $('.room-film');
const planMap = $('#room-map');
const noMotion = matchMedia('(prefers-reduced-motion: reduce)');
const descriptions = [
  'Take a seat by the fire or look out across the city.',
  'Open the glass doors and step out into the evening.',
  'Explore the oak cabinetry and open the built-in appliances.',
  'See how the light falls across honed travertine.',
  'Watch the skyline change from the corner windows.',
  'Dim the lights and start a private screening.'
];
const lastRoom = rooms.length-1;
const initialRoom = Math.max(0,rooms.findIndex(([id])=>id===url.searchParams.get('view')));
let current = -1, hydrated = false, scrollFrame = 0, drag, snapTimer, pendingRoom;
const numberRoom = n => String(n+1).padStart(2,'0');
const bounded = n => Math.max(0,Math.min(lastRoom,n));
const slides = rooms.map(([id], n) => {
  const frame = n ? film.firstElementChild.cloneNode(true) : film.firstElementChild;
  const img = frame.firstElementChild;
  if (n) { img.removeAttribute('id'); film.append(frame); }
  img.dataset.src = 'assets/'+id+'.webp';
  img.draggable = false;
  return frame;
});
const roomButtons = rooms.map(([id,name], n) => {
  const thumb = document.createElement('button');
  thumb.title = name;
  thumb.setAttribute('aria-label',name);
  thumb.innerHTML = '<img decoding="async" alt="" data-src="assets/'+id+'.webp">';
  $('#thumbs').append(thumb);
  const cell = document.createElement('button');
  cell.className = 'map-'+id;
  cell.innerHTML = '<small>'+numberRoom(n)+'</small>'+name;
  $('.map-rooms').append(cell);
  cell.onclick = () => {planMap.close(); showRoom(n);};
  thumb.onclick = () => showRoom(n);
  return [thumb,cell];
});
function hydrateRooms() {
  if (hydrated) return;
  hydrated = true;
  const first = slides[Math.max(0,current)].firstElementChild;
  first.fetchPriority = 'high';
  for (const img of [first,...all('#rooms img[data-src]')]) {
    if (!img.dataset.src) continue;
    img.src = img.dataset.src;
    delete img.dataset.src;
  }
}
let lastPosition, restingRoom = initialRoom;
function renderRoom(position) {
  if (lastPosition === position) return;
  lastPosition = position;
  const n = Math.round(position);
  // Only the two adjacent photographs move. Images stay at source resolution.
  slides.forEach((frame,i) => {
    const offset = i-position;
    const visible = Math.abs(offset)<1;
    if (frame.hidden === visible) frame.hidden = !visible;
    if (!visible) return;
    frame.style.transform = 'translate3d('+offset*100+'%,0,0)';
    frame.firstElementChild.style.transform = 'translate3d('+(-offset*15)+'%,0,0)';
  });
  $('#rooms .track i').style.transform = 'scaleX('+(position+1)/rooms.length+')';
  if (n===current) return;
  const direction = Math.sign(n-current);
  current = n;
  const [id,name] = rooms[n];
  $('#room').textContent = name;
  $('#room-detail').textContent = descriptions[n];
  $('#enter').href = 'tour.html#/room='+id;
  $('#enter').setAttribute('aria-label','Explore '+name+' in 3D');
  $('#counter').textContent = numberRoom(n);
  roomButtons.forEach((pair,i) => pair.forEach(button => button.setAttribute('aria-pressed',String(n===i))));
  if (!noMotion.matches && hydrated) {
    for (const el of [$('#room'),$('#room-detail')]) {
      el.getAnimations().forEach(animation=>animation.cancel());
      el.animate([{transform:'translateX('+direction*30+'px)'},{transform:'none'}],
        {duration:460,easing:'cubic-bezier(.19,1,.22,1)'});
    }
  }
}
function roomMetrics() {
  const top = suite.getBoundingClientRect().top;
  const travel = suite.offsetHeight-roomStage.offsetHeight;
  return {top,step:travel/lastRoom};
}
function roomSeek(n,smooth=false) {
  const {top,step} = roomMetrics();
  const dest = bounded(n);
  if (step<=0 || noMotion.matches) renderRoom(Math.round(dest));
  window.scrollTo({top:scrollY+top+dest*step,behavior:smooth && !noMotion.matches ? 'smooth':'instant'});
}
function showRoom(index) {
  hydrateRooms();
  const n = (index+rooms.length)%rooms.length;
  pendingRoom = n;
  roomSeek(n,Math.abs(n-current)<=2);
  if (noMotion.matches) pendingRoom = null;
}
function syncRoom() {
  scrollFrame = 0;
  if (drag || noMotion.matches) return;
  const {top,step} = roomMetrics();
  if (step<=0) return;
  const raw = -top/step;
  if (raw < -.01 || raw > lastRoom+.01) {
    pendingRoom = null;
    restingRoom = bounded(raw);
    if (hydrated) renderRoom(restingRoom);
    return;
  }
  hydrateRooms();
  const pos = Math.abs(raw-Math.round(raw))*step < 1 ? bounded(Math.round(raw)) : bounded(raw);
  if (Number.isInteger(pos)) restingRoom = pos;
  if (pendingRoom!=null && Math.abs(pos-pendingRoom)<.01) pendingRoom=null;
  renderRoom(pos);
  clearTimeout(snapTimer);
  if (!Number.isInteger(pos)) {
    snapTimer = setTimeout(()=>{
      if (drag || planMap.open) return;
      const {top,step} = roomMetrics();
      const now = -top/step;
      if (now>0 && now<lastRoom && Math.abs(now-pos)<.01) {
        pendingRoom=null;
        const delta = now-restingRoom;
        const target = Math.abs(delta)<.5 && Math.abs(delta)*step>=48
          ? restingRoom+Math.sign(delta) : Math.round(now);
        roomSeek(target,true);
      }
    },210);
  }
}
function queueRoom() {
  if (!scrollFrame) scrollFrame=requestAnimationFrame(syncRoom);
}
renderRoom(initialRoom);
window.addEventListener('scroll',queueRoom,{passive:true});
window.addEventListener('resize',queueRoom);
noMotion.addEventListener('change',queueRoom);
function restoreView() {
  if (location.hash==='#rooms' && initialRoom) {hydrateRooms();roomSeek(initialRoom);}
  else queueRoom();
}
if (url.searchParams.has('stills')) window.addEventListener('load',restoreView,{once:true});
else window.addEventListener('dv:intro-dismiss',()=>requestAnimationFrame(restoreView),{once:true});
$('#open-plan').onclick=()=>{planMap.showModal();roomButtons[current][1].focus();};
$('.map-head button').onclick=()=>planMap.close();
planMap.onclick=e=>{
  const r=planMap.getBoundingClientRect();
  if(e.target===planMap && (e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom)) planMap.close();
};
$('#next').onclick=()=>showRoom((pendingRoom??current)+1);
$('#prev').onclick=()=>showRoom((pendingRoom??current)-1);
window.addEventListener('keydown',e=>{
  if (e.ctrlKey||e.metaKey||e.altKey||document.querySelector('dialog[open]')||e.target.closest('input,select,textarea')) return;
  if (Math.abs(roomStage.getBoundingClientRect().top)>2) return;
  if (!['ArrowLeft','ArrowRight'].includes(e.key)) return;
  e.preventDefault();
  showRoom((pendingRoom??current)+(e.key==='ArrowRight'?1:-1));
});
roomStage.addEventListener('pointerdown',e=>{
  if (!e.isPrimary || e.button!==0 || e.target.closest('button,a,header')) return;
  drag={id:e.pointerId,x:e.clientX,y:e.clientY,base:current,dx:0};
});
roomStage.addEventListener('pointermove',e=>{
  if (!drag || drag.id!==e.pointerId) return;
  const dx=drag.x-e.clientX,dy=drag.y-e.clientY;
  if (!drag.active) {
    if (Math.max(Math.abs(dx),Math.abs(dy))<7) return;
    if(Math.abs(dx)<=Math.abs(dy)) {drag=null;queueRoom();return;}
    roomStage.setPointerCapture(e.pointerId);
    drag.active=true;
    hydrateRooms();
    clearTimeout(snapTimer);
  }
  drag.dx=dx;
  if(!noMotion.matches) renderRoom(bounded(drag.base+dx/roomStage.clientWidth));
});
function endDrag(e) {
  if (!drag || drag.id!==e.pointerId) return;
  const {active,base,dx}=drag;
  drag=null;
  if (!active) return queueRoom();
  const dest=bounded(base+(Math.abs(dx)>Math.min(56,roomStage.clientWidth*.15)?Math.sign(dx):0));
  if (!noMotion.matches) roomSeek(base+dx/roomStage.clientWidth);
  requestAnimationFrame(()=>roomSeek(dest,true));
}
roomStage.addEventListener('pointerup',endDrag);
roomStage.addEventListener('pointercancel',endDrag);
roomStage.addEventListener('wheel',e=>{
  if (noMotion.matches || e.ctrlKey || Math.abs(e.deltaX)<=Math.abs(e.deltaY)) return;
  e.preventDefault();
  scrollBy({top:e.deltaX*(e.deltaMode===1?16:1),behavior:'instant'});
},{passive:false});

for (const button of all('.inspect-finish')) {
  button.onclick=()=>{
    const zoom=button.getAttribute('aria-pressed')!=='true';
    button.setAttribute('aria-pressed',zoom);
    button.lastElementChild.textContent=zoom?'−':'+';
  };
  button.addEventListener('pointermove',e=>{
    if(button.getAttribute('aria-pressed')!=='true')return;
    const r=button.getBoundingClientRect();
    button.style.setProperty('--focus',100*(e.clientX-r.left)/r.width+'% '+100*(e.clientY-r.top)/r.height+'%');
  });
}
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
