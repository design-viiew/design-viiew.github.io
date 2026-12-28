import { ParametricTowerEngine, prepareScene } from './tower3d.js';

import * as THREE from 'three';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';

// Blender exports one interleaved position / normal / UV buffer per shared profile.
async function loadFacade() {
  const response = await fetch('assets/waha.bin');
  if (!response.ok) throw Error('Facade unavailable');
  const data = await response.arrayBuffer();
  const view = new DataView(data), parts = {};
  for (let i = 0; i < data.byteLength;) {
    const key = new TextDecoder().decode(new Uint8Array(data,i,12)).replaceAll('\0','');
    const count = view.getUint32(i+12,true);
    if (!count || count % 24) throw Error('Incomplete profile');
    const buffer = new THREE.InterleavedBuffer(new Float32Array(data,i+16,count),8);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.InterleavedBufferAttribute(buffer,3,0));
    geo.setAttribute('normal',new THREE.InterleavedBufferAttribute(buffer,3,3));
    geo.setAttribute('uv',new THREE.InterleavedBufferAttribute(buffer,2,6));
    geo.name = key;
    parts[key] = geo;
    i += 16 + count*4;
  }
  return parts;
}
const facadeReady = loadFacade().catch(() => null);
const sunsetReady = new RGBELoader().loadAsync('assets/venice_sunset_1k.hdr').catch(() => null);

const get = (id) => document.getElementById(id);
const section = get('home'), stage = get('building'), host = get('webgl');
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const finePointer = matchMedia('(hover:hover) and (pointer:fine)').matches;

let floor = 40, frame, last = 0, visible = true, engine;
let flyDownActive = false;
let flyDownStart = 0;
let heroRevealed = false;
let scrollFloorProgress = 0;
// Cinematic 3.8s Silky Volumetric Cloud-Sea Dive straight to Burj Al Waha!
const FLY_DOWN_DURATION = 3800;
const emitIntro = (progress, labelText) => window.dispatchEvent(new CustomEvent('dv:intro-progress', { detail: { progress, label: labelText } }));
const label = (n) => String(n).padStart(2, '0');
let flight = null;

let ptrX = 0, ptrY = 0, smoothPtrX = 0, smoothPtrY = 0;

let residence, prepared, resumeTower;
const root = document.documentElement;
function warmResidence() {
  if (prepared) return prepared;
  const params = window.projectParams();
  params.set('tower', '1');
  params.set('embedded', '1');
  residence = document.createElement('iframe');
  residence.id = 'residence';
  residence.title = 'Burj Al Waha · Walkable apartment';
  residence.allowFullscreen = true;
  residence.inert = true;
  prepared = new Promise((resolve, reject) => {
    residence.addEventListener('residence-ready', resolve, {once:true});
    residence.addEventListener('residence-failed', reject, {once:true});
  });
  prepared.catch(() => {});
  residence.src = 'tour.html?' + params + '#/fl=40&room=reception';
  document.body.append(residence);
  return prepared;
}

function returnOutside() {
  if (!root.classList.contains('in-residence')) return;
  root.classList.remove('in-residence');
  residence.inert = true;
  document.querySelectorAll('main,footer').forEach(el => el.inert = false);
  residence.contentWindow.DV.pauseVisit(true);
  stage.classList.remove('approaching');
  flight = null;
  reset();
  setActiveFloor(floor);
  resumeTower();
  scrollTower();
  get('visit').focus({preventScroll:true});
}
window.addEventListener('popstate', event => {
  if (event.state?.residence && !flight) {
    const level = Number(new URLSearchParams(location.hash.slice(2)).get('fl'));
    if (level >= 1 && level <= 40) enter(level, true);
  } else returnOutside();
});
window.addEventListener('dv:return-outside', () => {
  if (history.state?.residence) history.back();
  else returnOutside();
});

async function enter(n, restoring = false) {
  if (flight) return;
  flight = true;
  controls.inert = true;
  const params = typeof projectParams === 'function' ? projectParams() : new URLSearchParams(location.search);
  params.set('tower', '1');
  params.set('floor', n);
  const url = 'tour.html?' + params + '#/fl=' + n + '&room=reception';
  const ready = warmResidence();
  flyDownActive = false;
  engine.setCloudDiveProgress(1);
  engine.autoOrbit = false;
  engine.selectedFloor = n;
  engine.streetView = false;
  const rec = engine.floorRecords[n - 1];
  if (rec) engine.targetLookY = rec.yCenter;
  engine.targetPolar = 1.42;
  engine.targetRadius = 16;
  engine.setCameraFov(36);
  stage.classList.add('approaching');
  const note = document.createElement('span');
  note.id = 'entry-note';
  note.setAttribute('role','status');
  note.textContent = 'Entering floor ' + label(n) + '…';
  const hint = setTimeout(() => stage.append(note), 550);
  let deadline;
  try {
    await Promise.all([
      new Promise(resolve => setTimeout(resolve, reduced ? 0 : 340)),
      Promise.race([ready, new Promise((_, reject) => { deadline = setTimeout(reject, 30000); })])
    ]);
    const visit = residence.contentWindow.DV;
    residence.contentWindow.dispatchEvent(new CustomEvent('dv:quality-change', {detail:engine.qualityMode}));
    residence.contentWindow.dispatchEvent(new CustomEvent('dv:scope', {detail:params.toString()}));
    visit.pauseVisit(false);
    visit.setTimeOfDay(engine.timeNorm);
    visit.enterWalkableInterior('reception', n);
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    if (restoring !== true) history.pushState({residence:true}, '', '#/fl=' + n + '&room=reception');
    document.querySelectorAll('main,footer').forEach(el => el.inert = true);
    residence.inert = false;
    root.classList.add('in-residence');
    residence.contentWindow.focus();
    resumeTower();
  } catch {
    location.assign(url);
  } finally {
    clearTimeout(hint); clearTimeout(deadline); note.remove();
  }
}

window.addEventListener('pageshow', (e) => {
  if (!e.persisted || !flight) return;
  flight = null;
  stage.classList.remove('approaching');
  reset();
  scrollTower();
});

function hover(n) {
  const lvl = get('level');
  if (lvl) lvl.textContent = label(n || floor);
}

// Reserve space for the title only in the opening view. Recenter the
// projection for detail shots without moving the orbit pivot or hit targets.
const title = stage.querySelector('.dv-tower-hero');
// The wordmark is a physical plane beyond the facade, so the silhouette
// and the water pass can both see it from their own camera positions.
function makeTitle() {
  const surface = document.createElement('canvas');
  surface.width = 3072;
  surface.height = 512;
  const ctx = surface.getContext('2d');
  ctx.fillStyle = '#fff9ed';
  ctx.font = 'bold 430px Arial';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'right';
  ctx.fillText('BURJ', 1210, 278, 1080);
  ctx.font = 'bold 89px Arial';
  ctx.fillText('AL', 1330, 170);
  ctx.font = 'bold 430px Arial';
  ctx.textAlign = 'left';
  ctx.fillText('WAHA', 1732, 278, 1210);
  const map = new THREE.CanvasTexture(surface);
  map.colorSpace = THREE.SRGBColorSpace;
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(1,1),
    new THREE.MeshBasicMaterial({map,transparent:true,depthWrite:false,fog:false}));
  plane.renderOrder = -10;
  engine.scene.add(plane);
  return plane;
}
let lettering;
const controls = stage.querySelector('.building-foot');
const views = [...stage.querySelectorAll('[data-cam]')];
let viewW = 0, viewH = 0, composition = 1;
function setView(name) {
  stage.classList.toggle('street-view', name === 'street');
  for (const button of views) button.setAttribute('aria-pressed', String(button.dataset.cam === name));
}
function compose(dt, force = false) {
  const focused = flight || window.DV_TOWER_LOCKED;
  const goal = focused ? 0 : Math.max(0, 1 - scrollFloorProgress * 3.5);
  if (!force && composition === goal) return;
  composition += (goal - composition) * (reduced ? 1 : 1 - Math.exp(-dt * 8));
  if (Math.abs(goal - composition) < .001) composition = goal;
  const wide = viewW >= 900 || viewW > viewH;
  const dx = wide && viewW < 900 ? -.158 * viewW * composition : 0;
  engine.titleAlpha = wide && viewW >= 900 ? composition : 0;
  const dy = wide ? 0 : -viewH * .052 * composition;
  if (viewW && viewH) engine.camera.setViewOffset(viewW,viewH,dx,dy,viewW,viewH);
  stage.style.setProperty('--copy', composition.toFixed(3));
  title.inert = !heroRevealed || goal < .04;
}
function align() {
  if (!engine) return;
  viewW = host.clientWidth;
  viewH = host.clientHeight;
  engine.resize();
  compose(0,true);
}

function isPortraitMobile() {
  return innerWidth < 900 && innerHeight > innerWidth;
}

function getHeroRadius() {
  if (isPortraitMobile()) return Math.min(180, Math.max(148, 72 * innerHeight / Math.max(1, innerWidth)));
  return Math.min(149, Math.max(131, 104 * innerHeight / Math.max(1, innerWidth)));
}

function getHeroLookY() {
  return isPortraitMobile() ? 30.0 : 33.4;
}

function getHeroFov() {
  return isPortraitMobile() ? 44 : 38;
}

function setHeroRevealed(on) {
  if (heroRevealed === on) return;
  heroRevealed = on;
  title.inert = !on || composition < .04;
  controls.inert = !on;
  stage.classList.toggle('dv-hero-revealed', on);
}

function startCloudDive() {
  engine.streetView = false;
  engine.streetBlend = 0;
  setView('hero');
  if (reduced) return reset();
  flyDownActive = true;
  flyDownStart = 0;
  flyFrameCount = 0;
  setHeroRevealed(false);
  engine.autoOrbit = false;

  // Start high ABOVE the sunlit 3D volumetric cloud sea (+185m altitude) with Burj Al Waha's copper crown emerging through parting clouds!
  const crownTop = engine.podiumH + engine.totalFloors * engine.floorH;
  const startR = isPortraitMobile() ? 248 : 226;
  engine.targetRadius = startR;
  engine.radius = startR;
  engine.targetPolar = 0.78;
  engine.polar = 0.78;
  engine.targetAzimuth = 1.66;
  engine.azimuth = 1.66;
  engine.targetLookY = crownTop + 14.0;
  engine.lookY = crownTop + 14.0;
  engine.targetLookOffset.set(0, 0, 0);
  engine.lookOffset.set(0, 0, 0);
  engine.camera.fov = 54;
  engine.targetFov = 54;
  engine.camera.updateProjectionMatrix();
  engine.setCloudDiveProgress(0.0);
}

function reset() {
  engine.streetView = false;
  setView('hero');
  window.DV_TOWER_LOCKED = false;
  controls.inert = false;
  flyDownActive = false;
  setHeroRevealed(true);
  engine.setCloudDiveProgress(1.0);
  engine.targetRadius = getHeroRadius();
  engine.targetPolar = 1.71;
  engine.targetAzimuth = 1.20;
  engine.targetLookY = getHeroLookY();
  engine.targetLookOffset.set(0, 0, 0);
  engine.setCameraFov(getHeroFov());
  engine.autoOrbit = false;
}

function setActiveFloor(n, frameCamera = true) {
  const next = Math.max(1, Math.min(40, Math.round(n)));
  floor = next;
  if (engine) engine.selectedFloor = floor;
  const lvl = get('level');
  if (lvl && !engine?.hoveredFloor && lvl.textContent !== label(floor)) lvl.textContent = label(floor);

  if (frameCamera && engine && !window.DV_TOWER_LOCKED) {
    const rec = engine.floorRecords[floor - 1];
    if (rec) {
      const heroY = getHeroLookY();
      const targetY = 7.4 + (rec.yCenter - engine.podiumH) * 0.78;
      const blend = Math.min(1, scrollFloorProgress * 1.15);
      engine.targetLookY = heroY + (targetY - heroY) * blend;
      engine.targetRadius = getHeroRadius() - blend * 36;
      engine.targetPolar = 1.71 - blend * 0.24;
    }
  }
}

function scrollTower() {
  if (!section || !stage || !engine) return;
  const rect = section.getBoundingClientRect();
  const stageH = Math.max(1, stage.offsetHeight);
  const travel = Math.max(1, section.offsetHeight - stageH);
  const scrolled = Math.max(0, -rect.top);

  const previousProgress = scrollFloorProgress;
  scrollFloorProgress = Math.min(1, Math.max(0, scrolled / travel));
  const exitProgress = Math.min(1, Math.max(0, (scrolled - travel) / stageH));

  if (scrollFloorProgress > 0.03 && flyDownActive) {
    flyDownActive = false;
    setHeroRevealed(true);
    engine.setCloudDiveProgress(1.0);
    engine.setCameraFov(getHeroFov());
  }

  const nextFloor = Math.max(1, Math.min(40, Math.round(40 - scrollFloorProgress * 39)));
  if (!flight && (nextFloor !== floor || previousProgress !== scrollFloorProgress)) {
    setActiveFloor(nextFloor, !flyDownActive);
  }

  if (!reduced) {
    stage.style.setProperty('--chrome', Math.max(0, 1 - exitProgress * 1.9).toFixed(3));
  } else {
    stage.style.setProperty('--chrome', '1');
  }
}

let flyFrameCount = 0;
function draw(now) {
  if (!visible) return;
  if (flyDownActive && !reduced) {
    flyFrameCount++;
    if (flyFrameCount >= 2 && flyDownStart === 0) flyDownStart = now;
    const tRaw = flyDownStart === 0 ? 0 : Math.min(1, (now - flyDownStart) / FLY_DOWN_DURATION);
    // Continuous aerial glide from instant sky intro + velvety cubic-quintic deceleration onto Burj Al Waha!
    const e = 1 - Math.pow(1 - tRaw, 2.75);

    const startR = isPortraitMobile() ? 248 : 226;
    const frontR = getHeroRadius();
    const crownTop = engine.podiumH + engine.totalFloors * engine.floorH;
    const heroLookY = getHeroLookY();
    const heroFov = getHeroFov();

    engine.targetRadius = startR + (frontR - startR) * e;
    engine.targetPolar = 0.78 + (1.71 - 0.78) * e;
    engine.targetAzimuth = 1.66 + (1.20 - 1.66) * e;
    engine.targetLookY = (crownTop + 14.0) + (heroLookY - (crownTop + 14.0)) * e;
    engine.setCameraFov(54 + (heroFov - 54) * e);
    engine.setCloudDiveProgress(tRaw);

    if (tRaw >= 0.42) setHeroRevealed(true);
    if (tRaw >= 1) {
      flyDownActive = false;
      engine.setCloudDiveProgress(1.0);
    }
  } else if (!flight && !reduced && engine.hoveredFloor === null && !window.DV_TOWER_LOCKED) {
    smoothPtrX += (ptrX - smoothPtrX) * 0.05;
    smoothPtrY += (ptrY - smoothPtrY) * 0.05;
    const scrollAz = scrollFloorProgress * 0.34;
    engine.targetAzimuth = 1.15 + scrollAz + 0.26 * Math.sin(now * 0.00013) + smoothPtrX * 0.065;
    engine.targetPolar = 1.71 - scrollFloorProgress * 0.24 + smoothPtrY * 0.025;
  }

  const dt = Math.min(.05, (now - last) / 1000 || .016);
  compose(dt);
  engine.update(dt, now / 1000);
  last = now;
  frame = requestAnimationFrame(draw);
}

function fallback() {
  visible = false;
  cancelAnimationFrame(frame);
  window.removeEventListener('scroll', scrollTower);
  if (stage.querySelector('header')) get('rooms').prepend(stage.querySelector('header'));
  document.documentElement.classList.remove('loading-tower');
  window.dispatchEvent(new Event('dv:intro-dismiss'));
  stage.hidden = true;
  section.classList.remove('live');
}

try {
  emitIntro(0.32, 'Burj Al Waha · Dubai Hills');
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  title.inert = controls.inert = true;
  stage.hidden = false;
  // Preloads already run while modules are parsed. Allow the small profile
  // buffer and the lighting source time to arrive on the first public visit.
  const timeout = new Promise(resolve => setTimeout(resolve, 2400, null));
  const [facade,duskSource] = await Promise.all([facadeReady,sunsetReady].map(p => Promise.race([p,timeout])));
  if (!duskSource) sunsetReady.then(tex => tex?.dispose());
  engine = new ParametricTowerEngine(host, {
    facade, duskSource,
    onFloorHover: hover,
    onFloorClick: enter,
    onManualOrbit: () => {
      if (!engine.streetView && (!window.DV_TOWER_LOCKED || views.some(b => b.getAttribute('aria-pressed') === 'true'))) setView(null);
      flyDownActive = false;
      window.DV_TOWER_LOCKED = true;
      setHeroRevealed(true);
      engine.setCloudDiveProgress(1.0);
    }
  });
  window.DV_TOWER = engine;
  engine.orbitSpeed = 0;
  engine.setTimeOfDay(0.72);
  align();
  emitIntro(0.68, 'Preparing the skyline');
  const entryHash = location.hash;
  let userScrolled = false;
  const markScrolled = () => { userScrolled = true; };
  const navigationEvents = ['wheel', 'touchmove', 'keydown'];
  navigationEvents.forEach(name => window.addEventListener(name, markScrolled, { passive:true }));
  lettering = makeTitle();
  engine.lettering = lettering;
  await prepareScene(engine).catch(error => console.warn('Shader warmup skipped', error));
  navigationEvents.forEach(name => window.removeEventListener(name, markScrolled));
  align();
  emitIntro(0.96, 'Entering the tower');

  const requested = Number(new URLSearchParams(location.search).get('floor'));

  if (!reduced && window.scrollY < 10 && !location.hash && !(requested >= 1 && requested <= 40)) {
    startCloudDive();
  } else {
    reset();
    engine.azimuth = engine.targetAzimuth;
    engine.polar = engine.targetPolar;
    engine.radius = engine.targetRadius;
    engine.lookY = engine.targetLookY;
    if (requested >= 1 && requested <= 40) setActiveFloor(requested, true);
  }

  engine.update(0.016, 0);
  const anchor = get(location.hash.slice(1));
  const atAnchor = anchor && Math.abs(anchor.getBoundingClientRect().top) < 90;
  const previousHeight = section.offsetHeight;
  const previousScroll = scrollY;
  section.classList.add('live');
  document.documentElement.classList.remove('loading-tower');
  window.dispatchEvent(new CustomEvent('dv:intro-dismiss'));
  document.documentElement.classList.add('dv-ready');
  window.dispatchEvent(new CustomEvent('dv:tower-ready'));
  stage.prepend(document.querySelector('header'));
  get('webgl').setAttribute('aria-label', 'Interactive 40-storey Burj Al Waha tower');

  if (!location.hash && requested >= 1 && requested <= 40 && scrollY < 10) {
    const travel = section.offsetHeight - stage.offsetHeight;
    scrollTo({ top: travel * (40 - Math.round(requested)) / 39, behavior: 'instant' });
  } else if (anchor && (atAnchor || previousScroll < 10 || (!userScrolled && entryHash === location.hash))) {
    anchor.scrollIntoView({ behavior: 'instant' });
  } else if (previousScroll >= previousHeight - 1) {
    scrollTo({ top: previousScroll + section.offsetHeight - previousHeight, behavior: 'instant' });
  }

  scrollTower();
  window.addEventListener('scroll', scrollTower, { passive: true });
  window.addEventListener('resize', () => {
    align();
    scrollTower();
    if (!flyDownActive && !flight && !window.DV_TOWER_LOCKED) {
      engine.setCameraFov(getHeroFov());
      setActiveFloor(floor);
    }
  });

  if (finePointer && !reduced) {
    stage.addEventListener('pointermove', (e) => {
      const r = stage.getBoundingClientRect();
      ptrX = ((e.clientX - r.left) / Math.max(1, r.width) - 0.5) * 2;
      ptrY = ((e.clientY - r.top) / Math.max(1, r.height) - 0.5) * 2;
    }, { passive: true });
    stage.addEventListener('pointerleave', () => { ptrX = 0; ptrY = 0; });
  }

  const visitButton = get('visit');
  visitButton.onclick = () => enter(floor);
  visitButton.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey || flight) return;
    const next = { ArrowUp:floor+1, ArrowDown:floor-1, Home:40, End:1 }[event.key];
    if (!Number.isFinite(next)) return;
    event.preventDefault();
    const level = Math.max(1, Math.min(40,next));
    const travel = section.offsetHeight - stage.offsetHeight;
    if (window.DV_TOWER_LOCKED) reset();
    window.scrollTo({top:section.offsetTop+travel*(40-level)/39, behavior:'instant'});
    scrollTower();
  });
  get('walk-now').onclick = event => { event.preventDefault(); enter(floor); };
  if (get('resetCamera')) get('resetCamera').onclick = () => {
    window.DV_TOWER_LOCKED = false;
    window.scrollTo({ top: 0, behavior: 'instant' });
    scrollTower();
    startCloudDive();
  };

  // Preserve explicit quality choices between the tower and residence.
  const heroQBtn = get('hero-quality-toggle');
  const applyQuality = (mode) => {
    const next = ['ultra','smooth'].includes(mode) ? mode : 'auto';
    if (engine.qualityMode !== next) {
      try { localStorage.setItem('dv-render-mode', next); } catch {}
      engine.setQualityMode(next);
    }
    if (heroQBtn) {
      heroQBtn.removeAttribute('aria-pressed');
      heroQBtn.textContent = next[0].toUpperCase() + next.slice(1);
      heroQBtn.title = 'Render quality · Auto → Ultra → Smooth';
    }
  };
  applyQuality(engine.qualityMode);
  if (heroQBtn) heroQBtn.onclick = () => applyQuality(({auto:'ultra',ultra:'smooth',smooth:'auto'})[engine.qualityMode]);
  window.addEventListener('dv:quality-change', (e) => applyQuality(e.detail));

  document.querySelectorAll('[data-tod]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const t = parseFloat(btn.dataset.tod);
      const w = btn.dataset.weather || 'clear';
      if (Number.isFinite(t)) engine.setTimeOfDay(t);
      if (engine.setWeather) engine.setWeather(w);
      document.querySelectorAll('[data-tod]').forEach((b) => b.setAttribute('aria-pressed', b === btn));
    });
  });
  views.forEach((btn) => {
    btn.addEventListener('click', () => {
      flyDownActive = false;
      setHeroRevealed(true);
      engine.setCloudDiveProgress(1.0);
      engine.setCameraFov(getHeroFov());
      const c = btn.dataset.cam;
      if (c === 'hero') { reset(); setActiveFloor(floor); }
      else { window.DV_TOWER_LOCKED = true; engine.focusWaypoint(c); }
      setView(c);
    });
  });

  host.querySelector('canvas').addEventListener('webglcontextlost', fallback);

  let inView = true;
  const syncPlayback = () => {
    visible = inView && !stage.hidden && !document.hidden && !root.classList.contains('in-residence');
    cancelAnimationFrame(frame);
    if (visible) {
      last = performance.now();
      frame = requestAnimationFrame(draw);
    }
  };
  resumeTower = syncPlayback;
  const prefetch = () => {
    if (!visible || flyDownActive || navigator.connection?.saveData) return;
    warmResidence();
  };
  // Build the second WebGL scene only when the visitor intends to enter it.
  for (const button of [get('visit'), get('walk-now')]) {
    button?.addEventListener('pointerenter', prefetch, { passive: true });
    button?.addEventListener('touchstart', prefetch, { passive: true });
    button?.addEventListener('focus', prefetch);
  }
  const observer = new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    syncPlayback();
  });
  observer.observe(stage);
  document.addEventListener('visibilitychange', syncPlayback);
} catch (error) {
  console.warn('Showing room previews', error);
  fallback();
}
