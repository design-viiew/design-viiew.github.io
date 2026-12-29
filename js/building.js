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
// Cinematic 3.8s Silky Volumetric Cloud-Sea Dive straight to Central Park Tower!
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
  // Chromium can defer compositing entirely clipped frames. Prime the surface
  // below one 8-bit colour step, then hide it before any pane is projected.
  residence.classList.add('priming');
  residence.title = 'Central Park Tower · Walkable apartment';
  residence.allowFullscreen = true;
  residence.inert = true;
  prepared = new Promise((resolve, reject) => {
    residence.addEventListener('residence-ready', resolve, {once:true});
    residence.addEventListener('residence-failed', reject, {once:true});
  });
  const finishPriming = () => residence.classList.remove('priming');
  prepared.then(finishPriming,finishPriming);
  residence.src = 'tour.html?' + params + '#/fl=40&room=reception';
  document.body.append(residence);
  return prepared;
}

const clamp = THREE.MathUtils.clamp;
const ease = THREE.MathUtils.smoothstep;
const mix = THREE.MathUtils.lerp;
const note = document.createElement('button');
note.id = 'entry-note';
note.onclick = () => { if (flight) flight.target = 0; };
const inside = () => root.classList.contains('in-residence');

function begin(n, restoring = false) {
  if (flight) return flight;
  if (flyDownActive) reset();
  setActiveFloor(n, false);
  const f = flight = {
    t:0, target:0, n:floor, restoring, url:restoring ? location.pathname+location.search : location.href,
    radius:engine.radius, az:engine.azimuth, polar:engine.polar, y:engine.lookY,
    offset:engine.lookOffset.clone(), fov:engine.camera.fov, street:engine.streetBlend
  };
  engine.autoOrbit = engine.streetView = false;
  engine.hoveredFloor = engine._pendingHover = null;
  controls.inert = true;
  stage.classList.add('approaching');
  note.textContent = 'Floor ' + label(f.n) + '  /  Return outside';
  stage.append(note);
  const fail = () => {
    if (flight !== f) return;
    f.failed = true;
    if (f.target >= .6) {
      const url = new URL(residence.src);
      url.searchParams.delete('embedded');
      url.searchParams.set('floor', f.n);
      url.hash = '/fl='+f.n+'&room=reception';
      location.assign(url);
    }
    else f.target = 0;
  };
  f.timer = setTimeout(fail, 30000);
  warmResidence().then(() => {
    if (flight !== f || f.failed) return;
    clearTimeout(f.timer);
    f.visit = residence.contentWindow.DV;
    if (!residence.dataset.bound) {
      bindTravel(residence.contentWindow, true);
      residence.dataset.bound = '1';
    }
  }, fail);
  return f;
}
function enter(n, restoring = false) {
  begin(n, restoring === true).target = 1;
}
function openRoom(f) {
  const win = residence.contentWindow;
  win.dispatchEvent(new CustomEvent('dv:quality-change', {detail:engine.qualityMode}));
  win.dispatchEvent(new CustomEvent('dv:scope', {detail:projectParams().toString()}));
  if (f.visit.state.timeNorm !== engine.timeNorm) f.visit.setTimeOfDay(engine.timeNorm);
  if (f.visit.interior3D.dollhouseMode) f.visit.interior3D.setDollhouseMode(false);
  f.visit.enterWalkableInterior('reception', f.n, false);
  f.room = f.visit.interior3D;
  f.room.gardenIntro = null;
  win.document.body.classList.add('garden-intro');
  // Both cameras are stepped by the parent's animation clock until release.
  win.document.body.classList.add('crossing-pane');
  f.room.entryDistance = null;
}
function returnOutside(target = 0) {
  if (!flight) return;
  flight.target = target;
  if (!inside()) return;
  root.classList.remove('in-residence');
  residence.inert = true;
  document.querySelectorAll('main,footer').forEach(el => el.inert = false);
  flight.nextFrame = undefined;
  flight.visit.pauseVisit(true);
  residence.contentDocument.body.classList.add('garden-intro','crossing-pane');
  const i = flight.room;
  if (i.dollhouseMode) i.setDollhouseMode(false);
  flight.from = {pos:i.pos.clone(), yaw:i.yaw, pitch:i.pitch};
  resumeTower();
}
// The door is 3.2 metres across, 3.43 high in apartment coordinates.
// Map that opening into the actual clear height of a tower bay.
const bayScale = 1.08 / 3.43;
const crossing = .80;
function projectPane(f, distance, dt, now) {
  const room = f.room;
  const metres = distance / bayScale;
  const halfHeight = Math.max(.001, metres) * Math.tan(room.camera.fov * Math.PI / 360);
  const halfWidth = halfHeight * room.camera.aspect;
  const inset = (edge, extent) => Math.max(0, 50*(1-edge/extent));
  const top = inset(1.79,halfHeight), bottom = inset(1.64,halfHeight);
  const left = inset(3.78,halfWidth), right = inset(5.22,halfWidth);
  f.covered = !top && !left && !right && !bottom;
  const w = viewW/100, h = viewH/100;
  residence.style.clip = f.covered ? 'auto' :
    'rect('+top*h+'px,'+(100-right)*w+'px,'+(100-bottom)*h+'px,'+left*w+'px)';
  room.entryDistance = metres;
  room.entryFrom = f.from;
  // Restrict fragment work to the aperture plus a guard band for bloom.
  const target = room.msaaTarget;
  target.scissorTest = !f.covered;
  if (!f.covered) {
    const w = target.width, h = target.height;
    const x = Math.max(0,Math.floor(w*left/100)-96);
    const y = Math.max(0,Math.floor(h*bottom/100)-96);
    target.scissor.set(x,y,Math.min(w,Math.ceil(w*(1-right/100))+96)-x,
      Math.min(h,Math.ceil(h*(1-top/100))+96)-y);
  }
  // Restrict the colour passes and output to visible samples. Keep the larger
  // geometry guard band intact for light scattered across the edge of the pane.
  const renderer = room.renderer;
  const {renderTarget1,renderTarget2} = room.composer;
  if (!f.covered) {
    const x = Math.max(0,Math.floor(w*left)-3);
    const y = Math.max(0,Math.floor(h*bottom)-3);
    const width = Math.ceil(w*(100-right))-x+3;
    const height = Math.ceil(h*(100-top))-y+3;
    renderer.setScissor(x,y,width,height);
    renderer.setScissorTest(true);
    for (const rt of [renderTarget1,renderTarget2]) {
      rt.scissor.copy(target.scissor);
      rt.scissorTest = true;
    }
  }
  try {
    room.update(dt,now/1000);
  } finally {
    target.scissorTest = false;
    if (!f.covered) {
      renderTarget1.scissorTest = renderTarget2.scissorTest = false;
      renderer.setScissorTest(false);
    }
  }
}
function advance(dt,now) {
  const f = flight;
  const end = Math.min(f.target, f.visit ? 1 : .41);
  const gap = end - f.t;
  f.t += reduced || Math.abs(gap)<.001 ? gap :
    clamp(gap*(1-Math.exp(-12*dt)), -dt*.53, dt*.53);
  const t = f.t;
  const aim = ease(t,0,.44);
  const rec = engine.floorRecords[f.n-1];
  const paneZ = (rec.isSkyLoggia ? 4.275 : 5.375) + .16;
  // Keep constant velocity at the pane. Ease to rest inside the room.
  const remaining = Math.max(0,1-t/crossing);
  const u = Math.max(0,(t-crossing)/(1-crossing));
  const distance = (f.radius-paneZ-5)*remaining**3.3 + 6.25*(crossing-t)*(1-u*u/3);
  const arc = Math.PI/2-f.az;
  engine.azimuth = engine.targetAzimuth = f.az + Math.atan2(Math.sin(arc), Math.cos(arc))*aim;
  engine.polar = engine.targetPolar = mix(f.polar, Math.PI/2, aim);
  engine.lookY = engine.targetLookY = mix(f.y, rec.yCenter+.20+1.64*bayScale-engine.floorH/2, aim);
  engine.lookOffset.copy(f.offset).multiplyScalar(1-aim);
  engine.lookOffset.x += aim*4.65;
  engine.targetLookOffset.copy(engine.lookOffset);
  engine.streetBlend = f.street*(1-aim);
  engine.radius = engine.targetRadius = paneZ + distance;
  const camera = engine.camera;
  const lens = f.visit?.interior3D.camera.fov || (viewW/viewH < .85 ? clamp(76-viewW/viewH*18,60,74) : 56);
  camera.fov = engine.targetFov = mix(f.fov,lens,aim);
  camera.near = mix(.6,.035,aim);
  camera.updateProjectionMatrix();
  note.style.setProperty('--travel', t);
  f.covered = false;
  // Set up the room UI and the floor before both scenes need GPU time.
  // Keep the paused room ready when the visitor reverses at the threshold.
  if (f.visit && !f.room && t >= .25) openRoom(f);
  if (t >= .44) {
    projectPane(f,distance,dt,now);
  } else if (f.room && f.room.entryDistance != null) {
    residence.style.clip = '';
    f.room.entryDistance = f.room.entryFrom = null;
    f.room.camera.near = .12;
    f.room.camera.updateProjectionMatrix();
    f.from = null;
  }
  if (t === 1) {
    f.room.entryDistance = f.room.entryFrom = null;
    residence.contentDocument.body.classList.remove('crossing-pane');
    f.visit.pauseVisit(false);
    residence.contentDocument.body.classList.remove('garden-intro');
    if (!f.restoring && !history.state?.residence) history.pushState({residence:true}, '', '#/fl='+f.n+'&room=reception');
    f.restoring = false;
    document.querySelectorAll('main,footer').forEach(el => el.inert = true);
    residence.inert = false;
    f.nextRoomAt = performance.now()+750;
    root.classList.add('in-residence');
    residence.contentWindow.focus();
    resumeTower();
  } else if (!t && !f.target) {
    clearTimeout(f.timer);
    note.remove();
    flight = null;
    stage.classList.remove('approaching');
    reset();
    setActiveFloor(f.n, false);
    if (document.activeElement === residence) get('visit').focus({preventScroll:true});
  }
}
function bindTravel(win, embedded) {
  function move(ev, delta) {
    if (!delta || ev.ctrlKey || stage.hidden || !engine || scrollY > 2 ||
        ev.target.closest?.('dialog,input,textarea,select,[role="dialog"],[aria-modal="true"]')) return;
    if (embedded && !flight) return;
    // Native page scroll owns downward input until a crossing begins.
    const horizontal = embedded && ev.type==='wheel' && Math.abs(ev.deltaX)>Math.abs(ev.deltaY);
    const travel = -delta;
    if (!flight && travel<0) return;
    if (inside()) {
      if (flight.room.dollhouseMode || flight.visit.state.corona8kOverlay || ev.shiftKey) return;
      // Down reverses the glass crossing. A new upward gesture
      // on the canvas advances a room, leaving HUD lists and pinch zoom alone.
      if (travel > 0 || horizontal) {
        if (!embedded || !ev.target.closest?.('#interior-3d-container')) return;
        ev.preventDefault();
        ev.stopImmediatePropagation();
        const now = performance.now();
        if (now < flight.nextRoomAt || touch?.advanced) {
          flight.nextRoomAt = Math.max(flight.nextRoomAt,now+150);
          return;
        }
        if (touch) touch.advanced = true;
        flight.nextRoomAt = now+720;
        flight.visit.slideRoom(null,horizontal && delta<0 ? -1 : 1);
        return;
      }
      history.replaceState(null,'',flight.url);
      returnOutside(1);
    }
    if (ev.target.closest?.('nav') && !embedded) return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
    const f = begin(floor);
    f.target = clamp(f.target + travel/1250,0,1);
    if (travel > 0 && f.target > .93) f.target = 1;
    if (travel < 0 && f.target < .055) f.target = 0;
  }
  // A trackpad coasting back from the page must stop at the tower.
  let returningUntil = 0;
  win.addEventListener('wheel', e => {
    if (!embedded && !flight && e.deltaY<0 && (scrollY>2 || performance.now()<returningUntil)) {
      returningUntil = performance.now()+120;
      return;
    }
    const horizontal = embedded && inside() && Math.abs(e.deltaX)>Math.abs(e.deltaY);
    move(e,horizontal ? e.deltaX : e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?innerHeight:1));
  },{capture:true,passive:false});
  let touch;
  win.addEventListener('touchend', () => {touch=null;}, {capture:true,passive:true});
  win.addEventListener('touchcancel', () => {touch=null;}, {capture:true,passive:true});
  win.addEventListener('touchstart', e => {
    const p = e.touches[0];
    touch = e.touches.length===1 && (embedded || scrollY<=2) ? {x:p.clientX,y:p.clientY} : null;
  },{capture:true,passive:true});
  win.addEventListener('touchmove', e => {
    if (!touch || e.touches.length!==1) return;
    const p = e.touches[0], dy = touch.y-p.clientY;
    if (!touch.vertical) {
      if (Math.abs(dy)<5 && Math.abs(touch.x-p.clientX)<5) return;
      if (Math.abs(touch.x-p.clientX)>Math.abs(dy)) { touch=null; return; }
      touch.vertical = true;
    }
    if (touch.advanced) return;
    if (embedded && inside() && dy<0 && dy>-32) return;
    touch.y = p.clientY;
    move(e,dy*1250/Math.max(360,innerHeight*.72));
  },{capture:true,passive:false});
  win.addEventListener('keydown', e => {
    if (flight && e.key==='Escape') {
      if (inside()) history.replaceState(null,'',flight.url);
      returnOutside();
    }
  });
}
window.addEventListener('popstate', e => {
  if (e.state?.residence) enter(Number(new URLSearchParams(location.hash.slice(2)).get('fl')) || 40,true);
  else returnOutside();
});
window.addEventListener('dv:return-outside', () => {
  if (history.state?.residence) history.back();
  else returnOutside();
});

window.addEventListener('pageshow', (e) => {
  if (!e.persisted || !flight) return;
  if (inside()) return;
  clearTimeout(flight.timer);
  note.remove();
  residence.style.clip = '';
  if (flight.room) {
    flight.room.entryDistance = flight.room.entryFrom = null;
    flight.room.camera.near = .12;
    flight.room.camera.updateProjectionMatrix();
  }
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
  ctx.font = 'bold 260px Arial';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'right';
  ctx.fillText('CENTRAL', 1300, 265, 1200);
  ctx.textAlign = 'left';
  ctx.fillText('PARK', 1750, 265, 1100);
  ctx.font = 'bold 74px Arial';
  ctx.fillText('T O W E R', 1760, 435);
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
  const goal = focused ? 0 : 1;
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

  // Start high ABOVE the sunlit 3D volumetric cloud sea (+185m altitude) with Central Park Tower's copper crown emerging through parting clouds!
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
  get('floor-select').value = floor;
  if (engine) engine.selectedFloor = floor;
  const lvl = get('level');
  if (lvl && !engine?.hoveredFloor && lvl.textContent !== label(floor)) lvl.textContent = label(floor);

  if (frameCamera && engine && !window.DV_TOWER_LOCKED) {
    engine.targetLookY = getHeroLookY();
    engine.targetRadius = getHeroRadius();
    engine.targetPolar = 1.71;
  }
}

function scrollTower() {
  if (!section || !stage || !engine) return;
  const rect = section.getBoundingClientRect();
  const stageH = Math.max(1, stage.offsetHeight);
  const scrolled = Math.max(0, -rect.top);

  const exitProgress = scrolled / stageH;
  if (scrolled > 2 && flight && !inside()) returnOutside();
  if (!reduced) {
    stage.style.setProperty('--chrome', Math.max(0, 1 - exitProgress * 1.9).toFixed(3));
  } else {
    stage.style.setProperty('--chrome', '1');
  }
}

let flyFrameCount = 0;
function draw(now) {
  if (!visible) return;
  if (flight && !reduced) {
    const period = 1000/60;
    if (now + 1 < flight.nextFrame) {
      frame = requestAnimationFrame(draw);
      return;
    }
    // Keep the phase anchored to the display clock across occasional late
    // refreshes. Never step the camera twice for one presented frame.
    flight.nextFrame = Math.max(now - 2*period, (flight.nextFrame ?? now) + period);
  }
  if (flyDownActive && !reduced) {
    flyFrameCount++;
    if (flyFrameCount >= 2 && flyDownStart === 0) flyDownStart = now;
    const tRaw = flyDownStart === 0 ? 0 : Math.min(1, (now - flyDownStart) / FLY_DOWN_DURATION);
    // Continuous aerial glide from instant sky intro + velvety cubic-quintic deceleration onto Central Park Tower!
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
    engine.targetAzimuth = 1.15 + 0.26 * Math.sin(now * 0.00013) + smoothPtrX * 0.065;
    engine.targetPolar = 1.71 + smoothPtrY * 0.025;
  }

  const dt = Math.min(.05, (now - last) / 1000 || .016);
  if (flight) advance(dt,now);
  if (!visible) return;
  compose(dt);
  if (!flight?.covered) {
    engine.crossing = !!flight;
    // Cull only when the complete view fits between the podium and roof.
    const depth = engine.radius - (engine.floorRecords[floor-1].isSkyLoggia ? 4.275 : 5.375);
    const halfH = depth * Math.tan(engine.camera.fov * Math.PI / 360);
    engine.facadeOnly = !!flight && flight.t >= .44 && halfH*engine.camera.aspect < 4.4 &&
      halfH < (Math.min(floor-1,40-floor)+.42)*engine.floorH;
    engine.update(dt, now / 1000);
  }
  last = now;
  frame = requestAnimationFrame(draw);
}

function fallback() {
  visible = false;
  cancelAnimationFrame(frame);
  window.removeEventListener('scroll', scrollTower);
  if (stage.querySelector('header')) document.querySelector('.room-stage').prepend(stage.querySelector('header'));
  document.documentElement.classList.remove('loading-tower');
  window.dispatchEvent(new Event('dv:intro-dismiss'));
  stage.hidden = true;
  section.classList.remove('live');
}

try {
  emitIntro(0.32, 'Central Park Tower · Manhattan');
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
  engine.fixedOutput = true;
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
  get('webgl').setAttribute('aria-label', 'Interactive 40-storey Central Park Tower');

  if (!location.hash && requested >= 1 && requested <= 40 && scrollY < 10) {
    setActiveFloor(requested,false);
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
    if (window.DV_TOWER_LOCKED) reset();
    setActiveFloor(level,false);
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
  bindTravel(window,false);
  if (!finePointer) stage.querySelector('.scroll-floor-hint').textContent = 'Swipe down';
  get('floor-select').oninput = e => setActiveFloor(Number(e.target.value),false);
  const prefetch = () => {
    if (!visible || flyDownActive || navigator.connection?.saveData) return;
    warmResidence();
  };
  // Warm the hidden apartment after the fly-in, outside the input path.
  if (!navigator.connection?.saveData && (navigator.deviceMemory || 8) >= 4) {
    setTimeout(() => {
      if (window.requestIdleCallback) requestIdleCallback(prefetch, {timeout:1800});
      else prefetch();
    }, FLY_DOWN_DURATION+900);
  }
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
