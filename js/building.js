import { ParametricTowerEngine } from './tower3d.js';

const get = (id) => document.getElementById(id);
const section = get('home'), stage = get('building'), host = get('webgl');
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const finePointer = matchMedia('(hover:hover) and (pointer:fine)').matches;

let floor = 40, frame, last = 0, visible = true, engine;
let flyDownActive = false;
let flyDownStart = 0;
let heroRevealed = false;
let scrollFloorProgress = 0;
const FLY_DOWN_DURATION = 2900;
const label = (n) => String(n).padStart(2, '0');
let flight = null;

// Subtle desktop pointer parallax once cloud dive settles
let ptrX = 0, ptrY = 0, smoothPtrX = 0, smoothPtrY = 0;

function enter(n) {
  if (flight) return;
  const params = typeof projectParams === 'function' ? projectParams() : new URLSearchParams(location.search);
  params.set('tower', '1');
  params.set('floor', n);
  const url = 'tour.html?' + params + '#/fl=' + n + '&room=reception';
  if (reduced) { location.assign(url); return; }
  flyDownActive = false;
  engine.autoOrbit = false;
  engine.selectedFloor = n;
  const rec = engine.floorRecords[n - 1];
  if (rec) engine.targetLookY = rec.yCenter;
  engine.targetPolar = 1.42;
  engine.targetRadius = 11;
  engine.setCameraFov(36);
  flight = setTimeout(() => location.assign(url), 620);
  stage.classList.add('approaching');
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

function align() {
  if (!engine) return;
  const w = host.clientWidth, h = host.clientHeight;
  engine.resize();
  engine.camera.setViewOffset(w, h, 0, 0, w, h);
}

function isPortraitMobile() {
  return innerWidth < 820 && innerHeight > innerWidth;
}

function getHeroRadius() {
  if (isPortraitMobile()) return Math.min(124, Math.max(104, 60 * innerHeight / Math.max(1, innerWidth)));
  return Math.min(116, Math.max(92, 58 * innerHeight / Math.max(1, innerWidth)));
}

function getHeroLookY() {
  return isPortraitMobile() ? 22.0 : 23.8;
}

function getHeroFov() {
  return isPortraitMobile() ? 45 : 38;
}

function setHeroRevealed(on) {
  if (heroRevealed === on) return;
  heroRevealed = on;
  stage.classList.toggle('dv-hero-revealed', on);
}

function startCloudDive() {
  if (reduced || !engine) {
    setHeroRevealed(true);
    engine?.setCloudDiveProgress(1);
    return;
  }
  flyDownActive = true;
  flyDownStart = 0;
  setHeroRevealed(false);
  engine.autoOrbit = false;

  const crownTop = engine.podiumH + engine.totalFloors * engine.floorH;
  engine.targetRadius = 116;
  engine.radius = 116;
  engine.targetPolar = 1.04;
  engine.polar = 1.04;
  engine.targetAzimuth = 1.74;
  engine.azimuth = 1.74;
  engine.targetLookY = crownTop + 2.4;
  engine.lookY = crownTop + 2.4;
  engine.targetLookOffset.set(0, 0, 0);
  engine.lookOffset.set(0, 0, 0);
  engine.camera.fov = 54;
  engine.targetFov = 54;
  engine.camera.updateProjectionMatrix();
  engine.setCloudDiveProgress(0.0);
}

function reset() {
  flyDownActive = false;
  setHeroRevealed(true);
  engine.setCloudDiveProgress(1.0);
  engine.targetRadius = getHeroRadius();
  engine.targetPolar = 1.43;
  engine.targetAzimuth = 1.24;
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
  if (lvl && (!engine || !engine.hoveredFloor)) lvl.textContent = label(floor);

  if (frameCamera && engine && !window.DV_TOWER_LOCKED) {
    const rec = engine.floorRecords[floor - 1];
    if (rec) {
      const heroY = getHeroLookY();
      const targetY = 5.6 + (rec.yCenter - engine.podiumH) * 0.78;
      // Blend smoothly from full hero framing at top (FL 40) down to podium/fountain at bottom (FL 01)
      const blend = Math.min(1, scrollFloorProgress * 1.15);
      engine.targetLookY = heroY + (targetY - heroY) * blend;
      engine.targetRadius = getHeroRadius() - blend * 22;
      engine.targetPolar = 1.43 + blend * 0.04;
    }
  }
}

// ============================================================================
// PURE SCROLL-DRIVEN FLOOR PROGRESSION (40 -> 01) + SMOOTH HANDOFF TO #rooms
// No range slider, no cursor tooltip — scrolling glides gracefully down Burj Al Waha!
// ============================================================================
function scrollTower() {
  if (!section || !stage || !engine) return;
  const rect = section.getBoundingClientRect();
  const stageH = Math.max(1, stage.offsetHeight);
  const travel = Math.max(1, section.offsetHeight - stageH);
  const scrolled = Math.max(0, -rect.top);

  // Sticky phase (0..1): glide floors 40 -> 01 as user scrolls through #home
  scrollFloorProgress = Math.min(1, Math.max(0, scrolled / travel));

  // Exit phase (0..1): after sticky stage releases and #rooms enters
  const exitProgress = Math.min(1, Math.max(0, (scrolled - travel) / stageH));

  if (scrollFloorProgress > 0.03 && flyDownActive) {
    flyDownActive = false;
    setHeroRevealed(true);
    engine.setCloudDiveProgress(1.0);
    engine.setCameraFov(getHeroFov());
  }

  const nextFloor = Math.max(1, Math.min(40, Math.round(40 - scrollFloorProgress * 39)));
  if (nextFloor !== floor || scrollFloorProgress > 0) {
    setActiveFloor(nextFloor, true);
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
    // Wait until frame 2 renders so shader compilation never eats up the zoom-through-clouds intro!
    flyFrameCount++;
    if (flyFrameCount >= 2 && flyDownStart === 0) flyDownStart = now;
    const tRaw = flyDownStart === 0 ? 0 : Math.min(1, (now - flyDownStart) / FLY_DOWN_DURATION);
    const e = tRaw < 0.5
      ? 4 * tRaw * tRaw * tRaw
      : 1 - Math.pow(-2 * tRaw + 2, 3) / 2;

    const frontR = getHeroRadius();
    const crownTop = engine.podiumH + engine.totalFloors * engine.floorH;
    const heroLookY = getHeroLookY();
    const heroFov = getHeroFov();

    engine.targetRadius = 116 + (frontR - 116) * e;
    engine.targetPolar = 1.04 + (1.43 - 1.04) * e;
    engine.targetAzimuth = 1.74 + (1.24 - 1.74) * e;
    engine.targetLookY = (crownTop + 2.4) + (heroLookY - (crownTop + 2.4)) * e;
    engine.setCameraFov(54 + (heroFov - 54) * e);
    engine.setCloudDiveProgress(tRaw);

    if (tRaw >= 0.52) setHeroRevealed(true);
    if (tRaw >= 1) {
      flyDownActive = false;
      engine.setCloudDiveProgress(1.0);
    }
  } else if (!reduced && engine.hoveredFloor === null && !window.DV_TOWER_LOCKED) {
    smoothPtrX += (ptrX - smoothPtrX) * 0.05;
    smoothPtrY += (ptrY - smoothPtrY) * 0.05;
    const scrollAz = scrollFloorProgress * 0.34;
    engine.targetAzimuth = 1.24 + scrollAz + 0.07 * Math.sin(now * 0.00018) + smoothPtrX * 0.065;
    engine.targetPolar = 1.43 + scrollFloorProgress * 0.04 + smoothPtrY * 0.025;
  }

  engine.update(Math.min(0.05, (now - last) / 1000 || 0.016), now / 1000);
  last = now;
  frame = requestAnimationFrame(draw);
}

function fallback() {
  visible = false;
  cancelAnimationFrame(frame);
  window.removeEventListener('scroll', scrollTower);
  if (stage.querySelector('header')) get('rooms').prepend(stage.querySelector('header'));
  document.documentElement.classList.remove('loading-tower');
  stage.hidden = true;
  section.classList.remove('live');
}

try {
  stage.hidden = false;
  engine = new ParametricTowerEngine(host, {
    onFloorHover: hover,
    onFloorClick: enter,
    onManualOrbit: () => {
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
  section.classList.add('live');
  document.documentElement.classList.remove('loading-tower');
  document.documentElement.classList.add('dv-ready');
  window.dispatchEvent(new CustomEvent('dv:tower-ready'));
  stage.prepend(document.querySelector('header'));
  get('webgl').setAttribute('aria-label', 'Interactive 40-storey Burj Al Waha tower');

  if (location.hash && get(location.hash.slice(1))) {
    get(location.hash.slice(1)).scrollIntoView({ behavior: 'instant' });
  }

  scrollTower();
  window.addEventListener('scroll', scrollTower, { passive: true });
  window.addEventListener('resize', () => { align(); scrollTower(); });

  if (finePointer && !reduced) {
    stage.addEventListener('pointermove', (e) => {
      const r = stage.getBoundingClientRect();
      ptrX = ((e.clientX - r.left) / Math.max(1, r.width) - 0.5) * 2;
      ptrY = ((e.clientY - r.top) / Math.max(1, r.height) - 0.5) * 2;
    }, { passive: true });
    stage.addEventListener('pointerleave', () => { ptrX = 0; ptrY = 0; });
  }

  if (get('visit')) get('visit').onclick = () => enter(floor);
  if (get('resetCamera')) get('resetCamera').onclick = () => {
    window.DV_TOWER_LOCKED = false;
    window.scrollTo({ top: 0, behavior: 'smooth' });
    startCloudDive();
  };

  document.querySelectorAll('[data-tod]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const t = parseFloat(btn.dataset.tod);
      const w = btn.dataset.weather || 'clear';
      if (Number.isFinite(t)) engine.setTimeOfDay(t);
      if (engine.setWeather) engine.setWeather(w);
      document.querySelectorAll('[data-tod]').forEach((b) => b.setAttribute('aria-pressed', b === btn));
    });
  });
  document.querySelectorAll('[data-cam]').forEach((btn) => {
    btn.addEventListener('click', () => {
      flyDownActive = false;
      setHeroRevealed(true);
      engine.setCloudDiveProgress(1.0);
      engine.setCameraFov(getHeroFov());
      const c = btn.dataset.cam;
      if (c === 'hero') { window.DV_TOWER_LOCKED = false; reset(); }
      else { window.DV_TOWER_LOCKED = true; engine.focusWaypoint(c); }
      document.querySelectorAll('[data-cam]').forEach((b) => b.setAttribute('aria-pressed', b === btn));
    });
  });

  host.querySelector('canvas').addEventListener('webglcontextlost', fallback);

  let inView = true;
  const syncPlayback = () => {
    visible = inView && !document.hidden;
    cancelAnimationFrame(frame);
    if (visible) {
      last = performance.now();
      frame = requestAnimationFrame(draw);
    }
  };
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
