// ============================================================================
// DESIGN VIEW — TRI-ENGINE APPLICATION CONTROLLER
// 1) 360° Three.js Central Park Tower + Living Manhattan Estate + UnrealBloom
// 2) Full First-Person 3D Walkable Corona-PBR Penthouse (Walk-By Faucets,
//    French-Door Fridge, Double Ovens, Cooktop, Cabinets/Drawers, Lights)
// 3) Photoreal Reference Still & GPU Sobel CAD Blueprint Split Overlay
// ============================================================================

import * as THREE from 'three';
import { ParametricTowerEngine, prepareScene } from './tower3d.js';
import { WalkablePenthouseEngine } from './interior3d.js';
import {
  INTERIOR_QUAD_VERTEX_SHADER,
  INTERIOR_QUAD_FRAGMENT_SHADER
} from './shaders.js';

(function bootDesignView() {
  'use strict';
  const embedded = window.frameElement?.id === 'residence';
  let paused = false;
  let animationFrame = null;
  let animationReady = false;
  function syncAnimation() {
    if (animationFrame !== null) cancelAnimationFrame(animationFrame);
    animationFrame = null;
    if (!animationReady || paused || document.hidden) return;
    lastTime = performance.now();
    animationFrame = requestAnimationFrame(animate);
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && interior3D) interior3D.stopWalking();
    syncAnimation();
  });
  function leaveResidence() {
    window.parent.dispatchEvent(new Event('dv:return-outside'));
  }
  if (embedded) {
    const backLabel = document.querySelector('#btn-back-exterior span');
    document.getElementById('btn-back-exterior').title = 'Scroll down for the next room, up to exit. Hold Shift while scrolling to zoom.';
    if (backLabel) backLabel.textContent = matchMedia('(pointer:coarse)').matches ? 'Swipe down to exit' : 'Scroll up to exit';
    document.querySelector('.brand-mark').onclick = e => { e.preventDefault(); leaveResidence(); };
    document.addEventListener('click', e => {
      const quote = e.target.closest('.quote-pill,#dvp-go-quote');
      if (quote) { e.preventDefault(); window.parent.location.assign(quote.href); }
    });
  }

  const CONFIG = {
    brandName: 'Design View',
    location: 'CENTRAL PARK TOWER · MANHATTAN',
    totalFloors: 40
  };

  function getFloorSpec(floorNum) {
    const maxFl = CONFIG.totalFloors;
    const fl = Math.max(1, Math.min(maxFl, Math.round(floorNum)));
    const elev = Math.round(11 + fl * 4.05);
    let title, target;

    if (fl >= 37) {
      title = fl === 40 ? 'Copper Crown Sky Penthouse' : 'Stepped Sky-Terrace Penthouse';
      target = 'reception';
    } else if (fl >= 31) {
      title = 'Twilight Cinema & Skyline Suite';
      target = 'cinema';
    } else if (fl >= 20) {
      title = 'Interactive Chef Kitchen Residence';
      target = 'kitchen';
    } else if (fl === 18 || fl === 19) {
      title = 'Planted Sky Loggia & Terrace';
      target = 'terrace';
    } else if (fl % 2 === 0) {
      title = 'Monolithic Travertine Spa Residence';
      target = 'spa';
    } else {
      title = 'Manhattan Park-View Residence';
      target = 'terrace';
    }
    return { fl, elev, title, target };
  }

  const SCENES = {
    exterior:  { title: '3D CITY & TOWER ORBIT', location: '40 FLOORS' },
    reception: { title: 'WALKABLE 3D RECEPTION', location: 'MANHATTAN LIVING', src: 'assets/reception.webp' },
    kitchen:   { title: 'INTERACTIVE 3D KITCHEN', location: 'FRIDGE • OVENS • FAUCET • CABINETS', src: 'assets/corona-kitchen-open.webp' },
    terrace:   { title: 'WALKABLE SKY TERRACE', location: 'MANHATTAN LOGGIA', src: 'assets/terrace.webp' },
    spa:       { title: 'MONOLITHIC 3D SPA', location: 'DUAL FAUCETS & RAIN SHOWER', src: 'assets/spa.webp' },
    bedroom:   { title: 'MASTER BEDROOM SUITE', location: 'CORNER SKYLINE & KING BED', src: 'assets/bedroom.webp' },
    cinema:    { title: 'WALKABLE 4K CINEMA', location: 'TWILIGHT SKYLINE VIEW', src: 'assets/cinema.webp' }
  };

  const MATERIAL_NAMES = ['Travertine', 'Smoked Walnut', 'Calacatta'];

  const state = {
    mode: 'exterior',
    room: 'reception',
    corona8kOverlay: false,
    shellOn: false,
    shellPct: 50,
    measureOn: false,
    measurePts: [],
    panX: 0, panY: 0, targetPanX: 0, targetPanY: 0,
    zoom: 1.05, targetZoom: 1.05,
    timeNorm: 0.72,
    materialIdx: 0,
    audioOn: false,
    waterSoundActive: false,
    activeFloor: 40,
    diving: false,
    autoTourOn: false
  };

  function syncUrlHash() {
    const nextRoom = state.mode === 'exterior' ? 'exterior' : state.room;
    const nextHash = `#/fl=${state.activeFloor}&room=${nextRoom}`;
    if (window.location.hash !== nextHash) {
      try { history.replaceState(null, '', window.location.pathname + window.location.search + nextHash); } catch (_) {}
    }
    window.dispatchEvent(new CustomEvent('dv:state-change', { detail: { ...state } }));
  }

  // --- Toast & Clipboard ---
  let toastTimer = null;
  function showToast(msg) {
    const t = document.getElementById('toast');
    const txt = document.getElementById('toast-text');
    if (!t || !txt) return;
    txt.textContent = msg;
    t.style.opacity = '1';
    t.style.transform = 'translateY(0)';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      t.style.opacity = '0';
      t.style.transform = 'translateY(8px)';
    }, 2600);
  }

  function copyText(text, msg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => showToast(msg)).catch(() => fallbackCopy(text, msg));
    } else {
      fallbackCopy(text, msg);
    }
  }
  function fallbackCopy(text, msg) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); showToast(msg); } catch (_) {}
    document.body.removeChild(ta);
  }

  // =========================================================================
  // 1. SPATIAL 3D STEREO WEB AUDIO ENGINE
  // =========================================================================
  let audioCtx = null, waterGain = null, waterPanner = null, ambientGain = null;
  let stepNoise, muted = false, leftFoot = false;
  function unlockWalkAudio(event) {
    if (paused || muted || state.mode !== 'interior' || event.target.closest?.('#ctrl-audio')) return;
    if (event.type === 'keydown' && !/^(w|a|s|d|arrow(up|down|right|left))$/i.test(event.key)) return;
    initAudio();
    if (!audioCtx) return;
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    if (!state.audioOn) { state.audioOn = true; syncAudio(); syncControlsUI(); }
  }
  window.addEventListener('pointerdown', unlockWalkAudio, true);
  window.addEventListener('keydown', unlockWalkAudio, true);
  function footstep(surface) {
    if (!audioCtx || !state.audioOn || paused || muted || audioCtx.state !== 'running') return;
    const ctx = audioCtx, now = ctx.currentTime;
    const soft = surface === 'rug' || surface === 'cinema';
    const stone = surface === 'spa' || surface === 'terrace';
    leftFoot = !leftFoot;
    const pan = ctx.createStereoPanner();
    pan.pan.value = leftFoot ? -0.13 : 0.13;
    pan.connect(ctx.destination);
    const pitch = (stone ? 158 : 112) * (0.94 + Math.random() * 0.12);
    const heel = ctx.createOscillator(), body = ctx.createGain();
    heel.frequency.setValueAtTime(pitch, now);
    heel.frequency.exponentialRampToValueAtTime(54, now + .095);
    body.gain.setValueAtTime(.001, now);
    body.gain.linearRampToValueAtTime(soft ? .035 : .088, now + .008);
    body.gain.exponentialRampToValueAtTime(.0001, now + .14);
    heel.connect(body).connect(pan); heel.start(now); heel.stop(now + .15);
    const shoe = ctx.createBufferSource(), tone = ctx.createBiquadFilter(), gain = ctx.createGain();
    shoe.buffer = stepNoise;
    tone.type = 'lowpass'; tone.frequency.value = soft ? 620 : stone ? 2750 : 1550;
    gain.gain.setValueAtTime(.001, now);
    gain.gain.linearRampToValueAtTime(soft ? .045 : .11, now + .01);
    gain.gain.exponentialRampToValueAtTime(.009, now + .065);
    gain.gain.linearRampToValueAtTime(.037, now + .09);
    gain.gain.exponentialRampToValueAtTime(.0001, now + .22);
    shoe.connect(tone).connect(gain).connect(pan);
    shoe.start(now, Math.random(), .23);
    shoe.onended = () => pan.disconnect();
  }
  function initAudio() {
    if (audioCtx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    audioCtx = new AC();
    const bufferSize = audioCtx.sampleRate * 2;
    const noiseBuf = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
    stepNoise = noiseBuf;
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;

    const waterSrc = audioCtx.createBufferSource();
    waterSrc.buffer = noiseBuf;
    waterSrc.loop = true;
    const waterFilter = audioCtx.createBiquadFilter();
    waterFilter.type = 'bandpass';
    waterFilter.frequency.value = 1520;
    waterFilter.Q.value = 0.85;
    waterGain = audioCtx.createGain();
    waterGain.gain.value = 0;
    if (audioCtx.createStereoPanner) {
      waterPanner = audioCtx.createStereoPanner();
      waterSrc.connect(waterFilter).connect(waterPanner).connect(waterGain).connect(audioCtx.destination);
    } else {
      waterSrc.connect(waterFilter).connect(waterGain).connect(audioCtx.destination);
    }
    waterSrc.start();

    const ambSrc = audioCtx.createBufferSource();
    ambSrc.buffer = noiseBuf;
    ambSrc.loop = true;
    const ambFilter = audioCtx.createBiquadFilter();
    ambFilter.type = 'lowpass';
    ambFilter.frequency.value = 340;
    ambientGain = audioCtx.createGain();
    ambientGain.gain.value = 0;
    ambSrc.connect(ambFilter).connect(ambientGain).connect(audioCtx.destination);
    ambSrc.start();
  }

  function syncAudio() {
    if (!audioCtx || !waterGain || !ambientGain) return;
    const now = audioCtx.currentTime;
    const waterPlay = state.audioOn && state.waterSoundActive && state.mode === 'interior';
    const doorsOpen = interior3D ? interior3D.balconyDoorsOpen : false;
    const ambVol = state.audioOn ? (doorsOpen || state.room === 'terrace' ? 0.10 : 0.03) : 0;
    waterGain.gain.setTargetAtTime(waterPlay ? 0.16 : 0, now, 0.18);
    ambientGain.gain.setTargetAtTime(ambVol, now, 0.25);
  }

  // =========================================================================
  // 2. LAZY ON-DEMAND ENGINE INITIALIZERS
  // =========================================================================
  const shell = document.getElementById('viewport-shell');
  const towerContainer = document.getElementById('webgl-tower-container');
  const interior3DContainer = document.getElementById('interior-3d-container');
  const walkPromptEl = document.getElementById('walk-prompt');
  const walkReticleEl = document.getElementById('walk-reticle');

  let tower3D = null;
  let interior3D = null;
  const trace = document.getElementById('walk-trace');
  const replay = document.getElementById('retrace');
  const route = [];
  let previousMetres = -1;
  let lastFloor;
  function updateRoute(room, point) {
    const title = {reception:'Lounge',kitchen:'Kitchen',terrace:'Sky terrace',spa:'Spa',bedroom:'Bedroom',cinema:'Cinema'};
    document.getElementById('walk-space').textContent = title[room] || '';
    const metres = point.metres || 0;
    if (lastFloor !== state.activeFloor || metres < previousMetres) {
      lastFloor = state.activeFloor;
      route.length = 0;
      previousMetres = -1;
      trace.removeAttribute('d');
      replay.disabled = true;
    }
    const distance = metres.toFixed(1) + ' m';
    document.getElementById('walk-length').textContent = distance;
    replay.textContent = 'Replay walk · ' + distance;
    if (!point.jump && metres - previousMetres < .12) return;
    const move = point.jump || !route.length;
    route.push((move ? 'M' : 'L') + point.rx.toFixed(1) + ' ' + point.ry.toFixed(1));
    if (route.length > 600) {
      route.shift();
      route[0] = 'M' + route[0].slice(1);
    }
    previousMetres = metres;
    trace.setAttribute('d',route.join(' '));
    if (!move) replay.disabled = false;
  }
  replay.onclick = () => {
    const length = trace.getTotalLength();
    if (length && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      trace.animate([{strokeDasharray:length+' '+length,strokeDashoffset:length},
        {strokeDasharray:length+' '+length,strokeDashoffset:0}],{duration:2400});
    } else trace.animate([{opacity:.3},{opacity:1}],{duration:400});
  };
  let intRenderer = null;
  let intScene = null;
  let intCam = null;
  let intUniforms = null;
  const roomTextures = {};
  const roomImages = {};

  function getTower3D() {
    if (tower3D) return tower3D;
    tower3D = new ParametricTowerEngine(towerContainer, {
      onManualOrbit: () => {
        document.getElementById('orbit-auto')?.classList.remove('active');
      },
      onFloorClick: (fl) => {
        if (window.DV && window.DV.stackingMode) {
          window.dispatchEvent(new CustomEvent('dv:stack-select', { detail: { fl } }));
          return;
        }
        diveIntoFloor(fl);
      },
      onLightningStrike: (strength) => {
        window.dispatchEvent(new CustomEvent('dv:lightning', { detail: { strength } }));
      }
    });
    tower3D.setTimeOfDay(state.timeNorm);
    return tower3D;
  }

  function getInterior3D() {
    if (interior3D) return interior3D;
    interior3D = new WalkablePenthouseEngine(interior3DContainer, {
      onStep: footstep,
      onStateChange: (type, isActive, toastMsg) => {
        if (!muted && (type === 'water' || type === 'balcony') && isActive && !state.audioOn) {
          initAudio();
          state.audioOn = true;
        }
        if (type === 'water') state.waterSoundActive = isActive;
        syncControlsUI();
        syncAudio();
        if (toastMsg) showToast(toastMsg);
      },
      onPromptUpdate: (promptObj, currentRoom, radarCoords) => {
        if (promptObj && !state.corona8kOverlay) {
          document.getElementById('wp-title').textContent = promptObj.title;
          document.getElementById('wp-action').textContent = promptObj.action;
          walkPromptEl.classList.add('visible');
          walkReticleEl.classList.add('active');
        } else {
          walkPromptEl.classList.remove('visible');
          walkReticleEl.classList.remove('active');
        }

        if (currentRoom && currentRoom !== state.room && !state.corona8kOverlay) {
          state.room = currentRoom;
          document.querySelectorAll('.room-tab').forEach((b) => b.classList.toggle('active', b.dataset.scene === currentRoom));
          document.querySelectorAll('.radar-room').forEach((r) => r.classList.toggle('active', r.dataset.rscene === currentRoom));
          const spec = getFloorSpec(state.activeFloor);
          const flStr = String(spec.fl).padStart(2, '0');
          const telRoom = document.getElementById('telemetry-room');
          if (telRoom) telRoom.textContent = `FL ${flStr} • ${SCENES[currentRoom].title}`;
          const locationLabel = document.getElementById('telemetry-location');
          if (locationLabel) locationLabel.textContent = `ELEV +${spec.elev}M • ${SCENES[currentRoom].location}`;
          if (intUniforms && roomTextures[currentRoom]) {
            intUniforms.uTexCurr.value = intUniforms.uTexPrev.value = roomTextures[currentRoom];
          }
          syncControlsUI();
          const fireLbl = document.getElementById('ctrl-fire-label');
          if (fireLbl) fireLbl.textContent = currentRoom === 'cinema' ? 'Cinema 4K' : 'Fireplace';
          syncUrlHash();
        }

        const radCam = document.getElementById('radar-cam');
        if (radCam && radarCoords) {
          updateRoute(currentRoom, radarCoords);
          radCam.setAttribute('transform', `translate(${radarCoords.rx.toFixed(1)}, ${radarCoords.ry.toFixed(1)}) rotate(${radarCoords.rotDeg.toFixed(1)})`);
        }
      }
    });
    interior3D.setTimeOfDay(state.timeNorm);
    interior3D.cycleMaterialPalette(state.materialIdx);
    return interior3D;
  }

  walkPromptEl.addEventListener('click', () => {
    const target = interior3D && (interior3D.hoveredInteractable || interior3D.nearbyInteractable);
    if (target) target.onInteract();
  });

  // =========================================================================
  // 3. LAZY ENGINE 3: PHOTOREAL STILL & GPU SOBEL CAD OVERLAY
  // =========================================================================
  const interiorWrap = document.getElementById('interior-canvas-wrap');
  const intGlCanvas = document.getElementById('interior-webgl-canvas');
  const intVfxCanvas = document.getElementById('interior-vfx-canvas');
  const vfxCtx = intVfxCanvas.getContext('2d');

  // Only load a render when its comparison tool is actually opened.
  const previewLoader = new THREE.TextureLoader();
  function roomPreview(key) {
    if (roomTextures[key]) return roomTextures[key];
    const tex = previewLoader.load(SCENES[key].src,
      loaded => { roomImages[key] = loaded.image; },
      undefined, () => {
        delete roomTextures[key];
        tex.dispose();
        if (state.room === key && state.corona8kOverlay) {
          setCoronaOverlay(false);
          showToast('Preview unavailable. Resuming the live tour.');
        }
      });
    tex.minFilter = tex.magFilter = THREE.LinearFilter;
    tex.colorSpace = THREE.SRGBColorSpace;
    roomTextures[key] = tex;
    return tex;
  }

  function ensureStillOverlayEngine() {
    const preview = roomPreview(state.room);
    if (intRenderer) {
      intUniforms.uTexCurr.value = intUniforms.uTexPrev.value = preview;
      return;
    }
    intRenderer = new THREE.WebGLRenderer({ canvas: intGlCanvas, antialias: false, powerPreference: 'high-performance' });
    intRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    intScene = new THREE.Scene();
    intCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    intUniforms = {
      uTexCurr: { value: preview },
      uTexPrev: { value: preview },
      uTransition: { value: 1.0 },
      uResolution: { value: new THREE.Vector2(window.innerWidth, window.innerHeight) },
      uTexSize: { value: new THREE.Vector2(1344, 756) },
      uPan: { value: new THREE.Vector2(0, 0) },
      uZoom: { value: 1.05 },
      uTime: { value: 0 },
      uTimeNorm: { value: state.timeNorm },
      uLights: { value: 1.0 },
      uLed: { value: 1.0 },
      uMaterialIdx: { value: state.materialIdx },
      uShellOn: { value: 0.0 },
      uShellPct: { value: 0.5 },
      uCinemaDim: { value: 0.0 }
    };
    intScene.add(new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        vertexShader: INTERIOR_QUAD_VERTEX_SHADER,
        fragmentShader: INTERIOR_QUAD_FRAGMENT_SHADER,
        uniforms: intUniforms,
        depthTest: false,
        depthWrite: false
      })
    ));
  }

  function updatePreloader(prog) {
    const fill = document.getElementById('preloader-fill');
    const elev = document.getElementById('preloader-elev');
    if (fill) fill.style.transform = `scaleX(${prog.toFixed(3)})`;
    if (elev) elev.textContent = `+${Math.round(prog * 173)}M / +173M`;
    if (prog >= 1) {
      setTimeout(() => {
        document.getElementById('preloader')?.classList.add('done');
      }, 120);
    }
  }

  // =========================================================================
  // 4. NAVIGATION: 3D CITY/TOWER EXTERIOR <-> FULL 3D WALKABLE INTERIOR
  // =========================================================================
  function enterExterior(updateUrl = true) {
    const tEng = getTower3D();
    if (state.corona8kOverlay) setCoronaOverlay(false);
    tEng.selectedFloor = state.activeFloor;
    displayedDegrees = -1;
    state.mode = 'exterior';
    state.diving = false;
    state.corona8kOverlay = false;
    state.shellOn = false;
    state.measureOn = false;
    tEng.active = true;
    tEng.resize();
    if (tEng.targetRadius < 42) tEng.resetFullView();
    if (interior3D) interior3D.active = false;
    interior3DContainer.classList.remove('active');
    interiorWrap.classList.remove('active');

    const extEd = document.getElementById('exterior-editorial');
    const intHud = document.getElementById('interior-hud');
    const orbDock = document.getElementById('orbit-dock');
    const archBar = document.getElementById('arch-mode-bar');
    const shellBar = document.getElementById('room-shell-bar');

    if (extEd) { extEd.classList.remove('ext-hidden'); extEd.style.display = ''; extEd.style.opacity = '1'; extEd.style.pointerEvents = 'none'; }
    if (orbDock) { orbDock.classList.remove('ext-hidden'); orbDock.style.display = ''; orbDock.style.opacity = '1'; orbDock.style.pointerEvents = 'auto'; }
    if (archBar) { archBar.classList.remove('ext-hidden'); archBar.style.display = ''; archBar.style.opacity = '1'; archBar.style.pointerEvents = 'auto'; }
    if (shellBar) shellBar.style.display = 'none';
    if (intHud) {
      intHud.style.opacity = '0';
      setTimeout(() => { if (state.mode === 'exterior') intHud.style.display = 'none'; }, 380);
    }

    const deg = Math.round(tEng.getOrbitDegrees());
    const telRoom = document.getElementById('telemetry-room');
    const telLoc = document.getElementById('telemetry-location');
    if (telRoom) telRoom.textContent = `3D CITY & TOWER ORBIT • ${String(deg).padStart(3, '0')}°`;
    if (telLoc) telLoc.textContent = `${CONFIG.location} · ${CONFIG.totalFloors} FLOORS`;
    syncAudio();
    if (updateUrl) syncUrlHash();
  }

  function enterWalkableInterior(roomKey = 'reception', floorNum = 40, updateUrl = true) {
    const iEng = getInterior3D();
    if (iEng.dollhouseMode) iEng.setDollhouseMode(false);
    if (state.corona8kOverlay) setCoronaOverlay(false);
    state.mode = 'interior';
    state.room = roomKey;
    state.diving = false;
    state.corona8kOverlay = false;
    state.shellOn = false;
    state.measureOn = false;
    state.measurePts = [];
    const shellBar = document.getElementById('room-shell-bar');
    if (shellBar) shellBar.style.display = 'none';
    intVfxCanvas.classList.remove('measure-mode');

    if (typeof floorNum === 'number') {
      state.activeFloor = Math.max(1, Math.min(CONFIG.totalFloors, Math.round(floorNum)));
      if (tower3D) tower3D.selectedFloor = state.activeFloor;
    }

    if (tower3D) tower3D.active = false;
    iEng.active = true;
    iEng.resize();
    iEng.setViewFloor(state.activeFloor);
    iEng.teleportToRoom(roomKey, !matchMedia('(prefers-reduced-motion: reduce)').matches);
    interior3DContainer.classList.add('active');
    interiorWrap.classList.remove('active');

    const extEd = document.getElementById('exterior-editorial');
    const intHud = document.getElementById('interior-hud');
    const orbDock = document.getElementById('orbit-dock');
    const archBar = document.getElementById('arch-mode-bar');

    if (extEd) { extEd.classList.add('ext-hidden'); extEd.style.opacity = '0'; extEd.style.pointerEvents = 'none'; extEd.style.display = 'none'; }
    if (orbDock) { orbDock.classList.add('ext-hidden'); orbDock.style.opacity = '0'; orbDock.style.pointerEvents = 'none'; orbDock.style.display = 'none'; }
    if (archBar) { archBar.classList.add('ext-hidden'); archBar.style.opacity = '0'; archBar.style.pointerEvents = 'none'; archBar.style.display = 'none'; }

    if (intHud) {
      intHud.style.display = 'block';
      requestAnimationFrame(() => { intHud.style.opacity = '1'; });
    }

    const spec = getFloorSpec(state.activeFloor);
    const flStr = String(spec.fl).padStart(2, '0');
    const badge = document.getElementById('interior-floor-badge');
    const radarLbl = document.getElementById('radar-fl-lbl');
    const telRoom = document.getElementById('telemetry-room');
    const telLoc = document.getElementById('telemetry-location');
    const fireLbl = document.getElementById('ctrl-fire-label');

    if (badge) badge.textContent = `FL ${flStr} • +${spec.elev}M`;
    if (radarLbl) radarLbl.textContent = `FL ${flStr}`;
    if (telRoom) telRoom.textContent = `FL ${flStr} • ${SCENES[roomKey].title}`;
    if (telLoc) telLoc.textContent = `ELEV +${spec.elev}M • ${SCENES[roomKey].location}`;
    if (fireLbl) fireLbl.textContent = roomKey === 'cinema' ? 'Cinema 4K' : 'Fireplace';

    document.querySelectorAll('.room-tab').forEach((b) => b.classList.toggle('active', b.dataset.scene === roomKey));
    document.querySelectorAll('.radar-room').forEach((r) => r.classList.toggle('active', r.dataset.rscene === roomKey));

    if (intUniforms && roomTextures[roomKey]) {
      intUniforms.uTexCurr.value = roomTextures[roomKey];
      intUniforms.uTexPrev.value = roomTextures[roomKey];
    }

    syncControlsUI();
    syncAudio();
    if (updateUrl) syncUrlHash();
  }

  function diveIntoFloor(floorNum, explicitTarget) {
    if (state.diving) return;
    const spec = getFloorSpec(floorNum);
    const targetRoom = explicitTarget || spec.target;
    state.diving = true;
    state.activeFloor = spec.fl;
    document.getElementById('orbit-auto')?.classList.remove('active');

    showToast(`Entering Floor ${String(spec.fl).padStart(2, '0')} — ${spec.title}`);
    if (tower3D && state.mode === 'exterior') {
      tower3D.flyToFloor(spec.fl, () => {
        enterWalkableInterior(targetRoom, spec.fl);
      });
    } else {
      enterWalkableInterior(targetRoom, spec.fl);
    }
  }

  function syncControlsUI() {
    const iEng = interior3D;
    const seat = document.getElementById('ctrl-seat');
    if (seat) {
      seat.textContent = iEng?.seated ? 'Stand up' : 'Sit on sofa';
      seat.classList.toggle('active', !!iEng?.seated);
    }
    const bedBtn = document.getElementById('ctrl-bed');
    if (bedBtn) {
      bedBtn.textContent = iEng?.inBed ? 'Get up' : 'Bed';
      bedBtn.classList.toggle('active', !!iEng?.inBed);
    }
    const sleepBtn = document.getElementById('ctrl-sleep');
    if (sleepBtn) {
      sleepBtn.textContent = iEng?.sleeping ? 'Wake up' : 'Sleep';
      sleepBtn.classList.toggle('cyan-active', !!iEng?.sleeping);
    }
    document.getElementById('ctrl-tv')?.classList.toggle('active', !!iEng?.tvOn);
    document.getElementById('ctrl-lights')?.classList.toggle('active', iEng ? iEng.mainLightsOn : true);
    document.getElementById('ctrl-led')?.classList.toggle('active', iEng ? iEng.coveLedsOn : true);
    const anyWater = iEng ? Object.values(iEng.faucets).some(Boolean) : false;
    document.getElementById('ctrl-water')?.classList.toggle('water-active', anyWater);
    document.getElementById('ctrl-fridge')?.classList.toggle('cyan-active', iEng ? iEng.fridgeOpen : false);
    document.getElementById('ctrl-oven')?.classList.toggle('active', iEng ? (iEng.ovenOn || iEng.cooktopOn) : false);
    const anyCab = iEng ? Object.values(iEng.cabinets).some(Boolean) : false;
    document.getElementById('ctrl-cabinets')?.classList.toggle('active', anyCab);
    document.getElementById('ctrl-curtains')?.classList.toggle('active', iEng ? iEng.curtainsClosed : false);
    document.getElementById('ctrl-balcony')?.classList.toggle('cyan-active', iEng ? iEng.balconyDoorsOpen : false);
    const fireActive = iEng
      ? (state.room === 'cinema' ? iEng.cinemaPlaying : (state.room === 'terrace' ? iEng.terraceFireOn : iEng.fireplaceOn))
      : true;
    document.getElementById('ctrl-fire')?.classList.toggle('active', fireActive);

    document.getElementById('ctrl-corona8k')?.classList.toggle('active', state.corona8kOverlay && !state.shellOn);
    document.getElementById('ctrl-shell')?.classList.toggle('cyan-active', state.shellOn);
    document.getElementById('ctrl-measure')?.classList.toggle('cyan-active', state.measureOn);
    document.getElementById('ctrl-audio')?.classList.toggle('active', state.audioOn);
  }

  // =========================================================================
  // 5. MASTER ANIMATION LOOP
  // =========================================================================
  let lastTime = performance.now();
  let fpsFrames = 0, fpsAccum = 0;
  let draggingOrbitSlider = false;
  let lastRect = { dx: 0, dy: 0, dw: 1280, dh: 720, iw: 1344, ih: 756 };

  function getCompassDir(deg) {
    const dirs = ['E', 'NE', 'N', 'NW', 'W', 'SW', 'S', 'SE'];
    return dirs[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
  }

  function getDrawRect(img, cw, ch) {
    const iw = (img && img.naturalWidth) || 1344;
    const ih = (img && img.naturalHeight) || 756;
    const scale = Math.max(cw / iw, ch / ih) * state.zoom;
    const dw = iw * scale;
    const dh = ih * scale;
    const maxOffX = Math.max(0, (dw - cw) * 0.5);
    const maxOffY = Math.max(0, (dh - ch) * 0.5);
    const dx = (cw - dw) * 0.5 - state.panX * maxOffX;
    const dy = (ch - dh) * 0.5 - state.panY * maxOffY;
    return { dx, dy, dw, dh, iw, ih };
  }

  let displayedDegrees = -1;
  function animate(now) {
    animationFrame = null;
    if (paused || document.hidden) { lastTime = now; return; }
    animationFrame = requestAnimationFrame(animate);
    const frameSeconds = Math.max(0, (now - lastTime) / 1000);
    const dt = Math.min(frameSeconds, 0.05);
    lastTime = now;
    const t = now * 0.001;

    fpsFrames++;
    fpsAccum += frameSeconds;
    if (fpsAccum >= 0.5) {
      const el = document.getElementById('telemetry-fps');
      if (el) el.textContent = `${Math.round(fpsFrames / fpsAccum)} FPS`;
      fpsFrames = 0;
      fpsAccum = 0;
    }

    if (state.mode === 'exterior') {
      if (!tower3D) return;
      tower3D.update(dt, t);

      const deg = Math.round(tower3D.getOrbitDegrees()) % 360;
      if (displayedDegrees === deg && !draggingOrbitSlider) return;
      displayedDegrees = deg;
      const degRead = document.getElementById('orbit-deg-readout');
      const orbSlider = document.getElementById('orbit-slider');
      const telRoom = document.getElementById('telemetry-room');
      if (degRead) degRead.textContent = `${String(deg).padStart(3, '0')}° ${getCompassDir(deg)}`;
      if (orbSlider && !draggingOrbitSlider) orbSlider.value = deg.toFixed(1);
      if (telRoom) telRoom.textContent = `3D CITY & TOWER ORBIT • ${String(deg).padStart(3, '0')}°`;
      return;
    }

    if (!state.corona8kOverlay) {
      if (!interior3D) return;
      interior3D.update(dt, t);
      if (waterPanner && audioCtx) {
        waterPanner.pan.setTargetAtTime(Math.sin(interior3D.yaw) * 0.7, audioCtx.currentTime, 0.08);
      }
      return;
    }

    if (!intRenderer || !intUniforms) return;
    const cw = shell.clientWidth || window.innerWidth;
    const ch = shell.clientHeight || window.innerHeight;
    state.panX += (state.targetPanX - state.panX) * 0.09;
    state.panY += (state.targetPanY - state.panY) * 0.09;
    state.zoom += (state.targetZoom - state.zoom) * 0.09;

    const img = roomImages[state.room];
    const rect = getDrawRect(img, cw, ch);
    lastRect = rect;

    const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    if (intRenderer.domElement.width !== Math.round(cw * dpr) || intRenderer.domElement.height !== Math.round(ch * dpr)) {
      intRenderer.setSize(cw, ch, false);
    }

    intUniforms.uTexCurr.value = roomPreview(state.room);
    intUniforms.uTexPrev.value = intUniforms.uTexCurr.value;
    intUniforms.uResolution.value.set(cw, ch);
    intUniforms.uTexSize.value.set(rect.iw, rect.ih);
    intUniforms.uPan.value.set(state.panX, state.panY);
    intUniforms.uZoom.value = state.zoom;
    intUniforms.uTime.value = t;
    intUniforms.uTimeNorm.value = state.timeNorm;
    intUniforms.uLights.value = interior3D && interior3D.mainLightsOn ? 1.0 : 0.0;
    intUniforms.uLed.value = interior3D && interior3D.coveLedsOn ? 1.0 : 0.0;
    intUniforms.uMaterialIdx.value = state.materialIdx;
    intUniforms.uShellOn.value = state.shellOn ? 1.0 : 0.0;
    intUniforms.uShellPct.value = state.shellPct / 100;
    intRenderer.render(intScene, intCam);

    if (intVfxCanvas.width !== Math.round(cw * dpr) || intVfxCanvas.height !== Math.round(ch * dpr)) {
      intVfxCanvas.width = Math.round(cw * dpr);
      intVfxCanvas.height = Math.round(ch * dpr);
    }
    vfxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    vfxCtx.clearRect(0, 0, cw, ch);

    if (state.shellOn) {
      const splitX = (state.shellPct / 100) * cw;
      vfxCtx.save();
      vfxCtx.strokeStyle = '#F1B594';
      vfxCtx.lineWidth = 2;
      vfxCtx.shadowColor = '#9B4429';
      vfxCtx.shadowBlur = 14;
      vfxCtx.beginPath();
      vfxCtx.moveTo(splitX, 0);
      vfxCtx.lineTo(splitX, ch);
      vfxCtx.stroke();
      vfxCtx.restore();
    }

    if (state.measurePts.length > 0) {
      vfxCtx.save();
      const pts = state.measurePts.map((p) => ({ x: rect.dx + p.nx * rect.dw, y: rect.dy + p.ny * rect.dh }));
      vfxCtx.fillStyle = '#F1B594';
      vfxCtx.strokeStyle = '#F1B594';
      pts.forEach((p) => { vfxCtx.beginPath(); vfxCtx.arc(p.x, p.y, 5, 0, Math.PI * 2); vfxCtx.fill(); });
      if (pts.length === 2) {
        vfxCtx.lineWidth = 2;
        vfxCtx.setLineDash([6, 4]);
        vfxCtx.beginPath(); vfxCtx.moveTo(pts[0].x, pts[0].y); vfxCtx.lineTo(pts[1].x, pts[1].y); vfxCtx.stroke();
        vfxCtx.setLineDash([]);
        const distNorm = Math.hypot(state.measurePts[1].nx - state.measurePts[0].nx, (state.measurePts[1].ny - state.measurePts[0].ny) * 0.5625);
        const meters = (distNorm * 8.4).toFixed(2);
        const feet = (parseFloat(meters) * 3.28084).toFixed(1);
        const mx = (pts[0].x + pts[1].x) * 0.5, my = (pts[0].y + pts[1].y) * 0.5 - 14;
        vfxCtx.fillStyle = 'rgba(8, 12, 20, 0.90)';
        vfxCtx.fillRect(mx - 64, my - 13, 128, 22);
        vfxCtx.strokeRect(mx - 64, my - 13, 128, 22);
        vfxCtx.fillStyle = '#FFF6EB';
        vfxCtx.font = '600 11px "JetBrains Mono", monospace';
        vfxCtx.textAlign = 'center';
        vfxCtx.fillText(`${meters} m (${feet} ft)`, mx, my + 2);
      }
      vfxCtx.restore();
    }
  }

  // =========================================================================
  // 6. BIND CONTROLS, WALK PAD & INTERACTIONS
  // =========================================================================
  document.querySelectorAll('.walk-key').forEach((btn) => {
    const dir = btn.dataset.wdir;
    const setPress = (on) => {
      btn.classList.toggle('pressed', on);
      if (!interior3D) return;
      if (dir === 'fwd') interior3D.joyVec.y = on ? 1 : 0;
      if (dir === 'back') interior3D.joyVec.y = on ? -1 : 0;
      if (dir === 'left') interior3D.joyVec.x = on ? -1 : 0;
      if (dir === 'right') interior3D.joyVec.x = on ? 1 : 0;
    };
    btn.addEventListener('pointerdown', (e) => { e.preventDefault(); if (state.corona8kOverlay) setCoronaOverlay(false); setPress(true); });
    window.addEventListener('pointerup', () => setPress(false));
    window.addEventListener('pointercancel', () => setPress(false));
    btn.addEventListener('pointerleave', () => setPress(false));
  });

  let ovDrag = false, ovSX = 0, ovSY = 0;
  intVfxCanvas.addEventListener('pointerdown', (e) => {
    if (!state.corona8kOverlay) return;
    if (state.measureOn) {
      const r = intVfxCanvas.getBoundingClientRect();
      const nx = (e.clientX - r.left - lastRect.dx) / lastRect.dw;
      const ny = (e.clientY - r.top - lastRect.dy) / lastRect.dh;
      if (state.measurePts.length >= 2) state.measurePts = [];
      state.measurePts.push({ nx, ny });
      return;
    }
    ovDrag = true; ovSX = e.clientX; ovSY = e.clientY;
  });
  window.addEventListener('pointerup', () => { ovDrag = false; });
  window.addEventListener('pointermove', (e) => {
    if (!state.corona8kOverlay || !ovDrag) return;
    const w = shell.clientWidth || 1, h = shell.clientHeight || 1;
    state.targetPanX = Math.max(-1, Math.min(1, state.targetPanX - ((e.clientX - ovSX) / w) * 2.2));
    state.targetPanY = Math.max(-1, Math.min(1, state.targetPanY - ((e.clientY - ovSY) / h) * 2.2));
    ovSX = e.clientX; ovSY = e.clientY;
  });

  function setCoronaOverlay(on, withCad = false) {
    if (on) ensureStillOverlayEngine();
    state.corona8kOverlay = on;
    state.shellOn = on && withCad;
    interiorWrap.classList.toggle('active', on);
    document.getElementById('room-shell-bar').style.display = state.shellOn ? 'flex' : 'none';
    document.getElementById('walk-pad').style.display = on ? 'none' : 'grid';
    walkReticleEl.style.display = on ? 'none' : 'block';
    if (on) walkPromptEl.classList.remove('visible');
    syncControlsUI();
  }

  document.getElementById('ctrl-corona8k')?.addEventListener('click', () => {
    const next = !(state.corona8kOverlay && !state.shellOn);
    setCoronaOverlay(next, false);
    showToast(next ? 'Render preview (Click again to resume 3D Walk)' : 'Resumed Live 3D Walkable Tour');
  });

  document.getElementById('ctrl-shell')?.addEventListener('click', () => {
    const next = !state.shellOn;
    setCoronaOverlay(next, next);
    showToast(next ? 'GPU Sobel CAD Blueprint Split Active' : 'Resumed Live 3D Walkable Tour');
  });
  document.getElementById('room-shell-slider')?.addEventListener('input', (e) => { state.shellPct = parseFloat(e.target.value); });

  document.getElementById('ctrl-measure')?.addEventListener('click', () => {
    state.measureOn = !state.measureOn;
    state.measurePts = [];
    if (state.measureOn && !state.corona8kOverlay) setCoronaOverlay(true, false);
    intVfxCanvas.classList.toggle('measure-mode', state.measureOn);
    syncControlsUI();
    showToast(state.measureOn ? 'Laser Measure Active: Click 2 points' : 'Laser Measure Closed');
  });

  function ensure3DWalk() {
    if (state.corona8kOverlay) setCoronaOverlay(false, false);
  }

  document.getElementById('ctrl-lights')?.addEventListener('click', () => {
    ensure3DWalk();
    const eng = getInterior3D();
    eng.setMainLights(!eng.mainLightsOn);
    syncControlsUI();
    showToast(eng.mainLightsOn ? 'Chandeliers & Ceiling Lights ON' : 'Main Ceiling Lights OFF');
  });

  document.getElementById('ctrl-led')?.addEventListener('click', () => {
    ensure3DWalk();
    const eng = getInterior3D();
    eng.setCoveLeds(!eng.coveLedsOn);
    syncControlsUI();
    showToast(eng.coveLedsOn ? 'Recessed Cove & Under-Cabinet LEDs ON' : 'Concealed Cove LEDs OFF');
  });

  document.getElementById('ctrl-water')?.addEventListener('click', () => {
    ensure3DWalk();
    const eng = getInterior3D();
    if (state.room !== 'kitchen' && state.room !== 'spa') eng.teleportToRoom('kitchen');
    eng.toggleAllRoomWater();
  });

  document.getElementById('ctrl-fridge')?.addEventListener('click', () => {
    ensure3DWalk();
    const eng = getInterior3D();
    if (state.room !== 'kitchen') eng.teleportToRoom('kitchen');
    eng.toggleFridge();
  });

  document.getElementById('ctrl-oven')?.addEventListener('click', () => {
    ensure3DWalk();
    const eng = getInterior3D();
    if (state.room !== 'kitchen') eng.teleportToRoom('kitchen');
    eng.cycleOven();
    if (eng.ovenOn && !eng.cooktopOn) eng.toggleCooktop();
    else if (!eng.ovenOn && eng.cooktopOn) eng.toggleCooktop();
  });

  document.getElementById('ctrl-cabinets')?.addEventListener('click', () => {
    ensure3DWalk();
    const eng = getInterior3D();
    if (state.room !== 'kitchen' && state.room !== 'spa') eng.teleportToRoom('kitchen');
    eng.toggleAllCabinets();
  });

  document.getElementById('ctrl-curtains')?.addEventListener('click', () => {
    ensure3DWalk();
    const eng = getInterior3D();
    if (state.room !== 'reception') eng.teleportToRoom('reception');
    eng.toggleCurtains();
  });

  document.getElementById('ctrl-balcony')?.addEventListener('click', () => {
    ensure3DWalk();
    getInterior3D().toggleBalconyDoors();
  });

  document.getElementById('ctrl-seat').onclick = () => {
    ensure3DWalk();
    if (state.room !== 'reception') enterWalkableInterior('reception', state.activeFloor);
    getInterior3D().toggleSeat();
  };
  document.getElementById('ctrl-bed')?.addEventListener('click', () => {
    ensure3DWalk();
    if (state.room !== 'bedroom') enterWalkableInterior('bedroom', state.activeFloor);
    getInterior3D().toggleBed();
  });
  document.getElementById('ctrl-sleep')?.addEventListener('click', () => {
    ensure3DWalk();
    if (state.room !== 'bedroom') enterWalkableInterior('bedroom', state.activeFloor);
    getInterior3D().toggleSleep();
  });
  document.getElementById('ctrl-tv').onclick = () => {
    ensure3DWalk();
    if (state.room !== 'reception') enterWalkableInterior('reception', state.activeFloor);
    getInterior3D().toggleTV();
  };
  document.getElementById('ctrl-fire')?.addEventListener('click', () => {
    ensure3DWalk();
    const eng = getInterior3D();
    if (state.room === 'cinema') {
      eng.toggleCinema();
    } else if (state.room === 'terrace') {
      eng.terraceFireOn = !eng.terraceFireOn;
      syncControlsUI();
      showToast(eng.terraceFireOn ? 'Sky Terrace Fire-Bowl Lit' : 'Fire-Bowl Extinguished');
    } else {
      eng.fireplaceOn = !eng.fireplaceOn;
      syncControlsUI();
      showToast(eng.fireplaceOn ? 'Travertine Linear Fireplace Lit' : 'Fireplace Extinguished');
    }
  });

  document.getElementById('ctrl-material')?.addEventListener('click', () => {
    state.materialIdx = (state.materialIdx + 1) % MATERIAL_NAMES.length;
    if (interior3D) interior3D.cycleMaterialPalette(state.materialIdx);
    const mn = document.getElementById('material-name');
    if (mn) mn.textContent = MATERIAL_NAMES[state.materialIdx];
    showToast(`Material Finish: ${MATERIAL_NAMES[state.materialIdx]}`);
  });

  document.getElementById('ctrl-audio')?.addEventListener('click', () => {
    initAudio();
    state.audioOn = !state.audioOn;
    muted = !state.audioOn;
    syncControlsUI();
    syncAudio();
    showToast(state.audioOn ? 'Spatial 3D Stereo Audio Active' : 'Audio Muted');
  });

  document.getElementById('ctrl-share')?.addEventListener('click', () => {
    const deg = tower3D ? Math.round(tower3D.getOrbitDegrees()) : 31;
    const hash = `#/fl=${state.activeFloor}&room=${state.mode === 'exterior' ? 'exterior' : state.room}&t=${state.timeNorm.toFixed(2)}&orbit=${deg}`;
    copyText(`${window.location.origin}${window.location.pathname}${hash}`, `Deep link copied (FL ${state.activeFloor} • ${state.room})`);
  });

  document.getElementById('ctrl-fullscreen')?.addEventListener('click', () => {
    if (!document.fullscreenElement) shell.requestFullscreen?.().catch(() => {});
    else document.exitFullscreen?.();
  });

  // Exterior 3D Architecture Modes & Camera Waypoints
  document.querySelectorAll('.arch-mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.arch-mode-btn').forEach((b) => b.classList.remove('active', 'cyan-active'));
      const mode = btn.dataset.archmode;
      btn.classList.add(mode === 'xray' ? 'cyan-active' : 'active');
      getTower3D().setArchMode(mode);
      const msgs = {
        redesigned: 'Central Park Tower + Living Manhattan Active',
        xray: 'Structural Engineering X-Ray Active',
        voronoi: '3D Voronoi Fracture Facade Reveal Active'
      };
      showToast(msgs[mode]);
    });
  });

  document.querySelectorAll('.waypoint-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.waypoint-btn').forEach((b) => b.classList.remove('cyan-active'));
      btn.classList.add('cyan-active');
      getTower3D().focusWaypoint(btn.dataset.wp);
      document.getElementById('orbit-auto')?.classList.remove('active');
    });
  });

  function setTimeOfDay(norm) {
    state.timeNorm = Math.max(0, Math.min(1, norm));
    if (tower3D) tower3D.setTimeOfDay(state.timeNorm);
    if (interior3D) interior3D.setTimeOfDay(state.timeNorm);
    const mins = Math.round(7.5 * 60 + state.timeNorm * (13.5 * 60));
    const hh = String(Math.floor(mins / 60)).padStart(2, '0');
    const mm = String(mins % 60).padStart(2, '0');
    const angle = Math.PI * (1 - state.timeNorm);
    const knob = document.getElementById('arc-knob');
    if (knob) {
      knob.setAttribute('cx', (106 + 88 * Math.cos(angle)).toFixed(1));
      knob.setAttribute('cy', (74 - 88 * Math.sin(angle)).toFixed(1));
    }
    const clk = document.getElementById('arc-clock');
    if (clk) clk.textContent = `${hh}:${mm}`;
    let phase = 'GOLDEN HOUR';
    if (state.timeNorm < 0.28) phase = 'MORNING';
    else if (state.timeNorm < 0.56) phase = 'DAYLIGHT';
    else if (state.timeNorm > 0.84) phase = 'NIGHT';
    const phEl = document.getElementById('arc-phase');
    if (phEl) phEl.textContent = phase;
  }

  const arcSvg = document.getElementById('time-arc-svg');
  let draggingArc = false;
  function updateArc(e) {
    const r = arcSvg.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * 212;
    const y = ((e.clientY - r.top) / r.height) * 86;
    setTimeOfDay(1 - Math.atan2(Math.max(0, 74 - y), x - 106) / Math.PI);
  }
  arcSvg?.addEventListener('pointerdown', (e) => {
    if (e.target.dataset && e.target.dataset.t) { setTimeOfDay(parseFloat(e.target.dataset.t)); return; }
    draggingArc = true; updateArc(e);
  });
  window.addEventListener('pointermove', (e) => { if (draggingArc) updateArc(e); });
  window.addEventListener('pointerup', () => { draggingArc = false; });

  const orbitSlider = document.getElementById('orbit-slider');
  orbitSlider?.addEventListener('pointerdown', () => {
    draggingOrbitSlider = true;
    if (tower3D) tower3D.autoOrbit = false;
    document.getElementById('orbit-auto')?.classList.remove('active');
  });
  window.addEventListener('pointerup', () => { draggingOrbitSlider = false; });
  orbitSlider?.addEventListener('input', () => { if (tower3D) tower3D.setOrbitDegrees(parseFloat(orbitSlider.value)); });
  document.getElementById('orbit-prev')?.addEventListener('click', () => { if (!tower3D) return; tower3D.autoOrbit = false; document.getElementById('orbit-auto')?.classList.remove('active'); tower3D.targetAzimuth -= 0.35; });
  document.getElementById('orbit-next')?.addEventListener('click', () => { if (!tower3D) return; tower3D.autoOrbit = false; document.getElementById('orbit-auto')?.classList.remove('active'); tower3D.targetAzimuth += 0.35; });
  document.getElementById('orbit-auto')?.addEventListener('click', () => {
    if (!tower3D) return;
    tower3D.autoOrbit = !tower3D.autoOrbit;
    document.getElementById('orbit-auto').classList.toggle('active', tower3D.autoOrbit);
    showToast(tower3D.autoOrbit ? '360° Auto-Orbit Active' : '3D Orbit Paused');
  });

  // Hero & Room Teleport Buttons (pre-warm interior on hover/touch intent for zero-hitch entry)
  ['btn-step-inside', 'btn-jump-spa'].forEach((id) => {
    const el = document.getElementById(id);
    el?.addEventListener('pointerenter', prewarmInterior, { once: true, passive: true });
    el?.addEventListener('touchstart', prewarmInterior, { once: true, passive: true });
    el?.addEventListener('focus', prewarmInterior, { once: true });
  });
  document.getElementById('btn-step-inside')?.addEventListener('click', () => diveIntoFloor(state.activeFloor, 'reception'));
  document.getElementById('btn-jump-spa')?.addEventListener('click', () => diveIntoFloor(28, 'kitchen'));
  document.getElementById('btn-back-exterior')?.addEventListener('click', () => embedded ? leaveResidence() : enterExterior(true));

  // Only the live canvas travels. Keep the floor, tools and navigation still.
  const sequence = Array.from(document.querySelectorAll('.room-tab'), btn=>btn.dataset.scene);
  let roomTransition;
  if (!embedded) {
    let nextGesture = 0;
    interior3DContainer.setAttribute('aria-description','Scroll to change rooms. Hold Shift while scrolling to zoom.');
    interior3DContainer.addEventListener('wheel', e => {
      if (e.ctrlKey || e.shiftKey || state.mode!=='interior' || interior3D?.dollhouseMode || state.corona8kOverlay) return;
      const delta = Math.abs(e.deltaX)>Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (!delta) return;
      e.preventDefault();
      e.stopPropagation();
      const now = performance.now();
      if (now >= nextGesture) {
        nextGesture = now+720;
        slideRoom(null,Math.sign(delta));
      } else nextGesture = Math.max(nextGesture,now+150);
    }, {capture:true,passive:false});
  }
  function slideRoom(id, direction) {
    const index = sequence.indexOf(state.room);
    const target = id || sequence[(index+direction+sequence.length)%sequence.length];
    if (!target) return;
    const change = () => {
      ensure3DWalk();
      enterWalkableInterior(target, state.activeFloor, !embedded);
    };
    roomTransition?.skipTransition();
    if (target===state.room || !document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      change();
      return;
    }
    const root = document.documentElement;
    root.classList.add('room-travel');
    root.classList.toggle('room-reverse', (direction || sequence.indexOf(target)-index)<0);
    const slide = roomTransition = document.startViewTransition(change);
    slide.finished.finally(()=>{
      if (slide!==roomTransition) return;
      roomTransition = null;
      root.classList.remove('room-travel','room-reverse');
    });
  }

  document.querySelectorAll('.room-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      slideRoom(btn.dataset.scene);
    });
  });
  document.querySelectorAll('.radar-room').forEach((r) => {
    r.addEventListener('click', () => {
      slideRoom(r.dataset.rscene);
    });
  });

  function toggleCleanHUD() { document.body.classList.toggle('clean-hud'); }
  document.getElementById('btn-clean-hud')?.addEventListener('click', toggleCleanHUD);
  document.getElementById('restore-hud-btn')?.addEventListener('click', () => {
    document.body.classList.remove('clean-hud','garden-intro');
    if (interior3D) interior3D.gardenIntro = null;
  });

  // Guided Cinematic Director Auto-Tour
  let tourTimers = [];
  function stopAutoTour() {
    tourTimers.forEach(clearTimeout);
    tourTimers = [];
    state.autoTourOn = false;
    document.getElementById('btn-autotour')?.classList.remove('active');
  }
  document.getElementById('btn-autotour')?.addEventListener('click', () => {
    if (state.autoTourOn) { stopAutoTour(); showToast('Auto-Tour Paused'); return; }
    state.autoTourOn = true;
    document.getElementById('btn-autotour').classList.add('active');
    showToast('Cinematic Estate & Walkable 3D Tour Started');
    enterExterior();
    getTower3D().focusWaypoint('cityview');
    tourTimers.push(setTimeout(() => diveIntoFloor(28, 'kitchen'), 3200));
    tourTimers.push(setTimeout(() => { const eng = getInterior3D(); eng.toggleFaucet('kitchen'); eng.toggleFridge(); }, 5600));
    tourTimers.push(setTimeout(() => { const eng = getInterior3D(); eng.cycleOven(); eng.toggleCooktop(); eng.toggleAllCabinets(); }, 8200));
    tourTimers.push(setTimeout(() => { enterWalkableInterior('spa', 16); getInterior3D().toggleAllRoomWater(); }, 11500));
    tourTimers.push(setTimeout(() => { enterWalkableInterior('cinema', 33); getInterior3D().toggleCinema(); }, 14800));
    tourTimers.push(setTimeout(() => { stopAutoTour(); enterExterior(); getTower3D().autoOrbit = true; }, 18800));
  });

  // Global Keyboard Shortcuts (H = Clean HUD, Esc = Return to Exterior)
  window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA')) return;
    const k = e.key.toLowerCase();
    if (k === 'enter' && e.target.closest?.('button,a')) return;
    if (k === 'h') { toggleCleanHUD(); return; }
    if (state.mode === 'exterior' && tower3D) {
      if (k === 'arrowleft' || k === 'a') { tower3D.autoOrbit = false; tower3D.targetAzimuth -= 0.25; }
      if (k === 'arrowright' || k === 'd') { tower3D.autoOrbit = false; tower3D.targetAzimuth += 0.25; }
      if (k === 'arrowup' || k === 'w') { state.activeFloor = Math.min(CONFIG.totalFloors, state.activeFloor + 1); tower3D.selectedFloor = state.activeFloor; syncUrlHash(); }
      if (k === 'arrowdown' || k === 's') { state.activeFloor = Math.max(1, state.activeFloor - 1); tower3D.selectedFloor = state.activeFloor; syncUrlHash(); }
      if (k === 'enter') diveIntoFloor(state.activeFloor);
    } else if (k === 'escape') {
      if (state.corona8kOverlay) setCoronaOverlay(false, false);
      else if (interior3D?.seated) interior3D.toggleSeat();
      else if (embedded) leaveResidence();
      else enterExterior(true);
    }
  });

  let prewarmScheduled = false;
  function prewarmInterior() {
    if (interior3D || prewarmScheduled || paused || document.hidden || navigator.connection?.saveData || state.mode !== 'exterior') return;
    prewarmScheduled = true;
    const run = () => {
      prewarmScheduled = false;
      if (!interior3D && !paused && !document.hidden && state.mode === 'exterior') {
        try { prepareScene(getInterior3D()).catch(console.warn); } catch (error) { console.warn(error); }
      }
    };
    if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 1200 });
    else setTimeout(run, 300);
  }

  function restoreDeepLink() {
    const h = window.location.hash || '';
    const params = new URLSearchParams(h.replace(/^#\/?/, ''));
    const fl = parseInt(params.get('fl') || '40', 10);
    const room = params.get('room') || 'exterior';
    const tn = parseFloat(params.get('t') || '0.72');
    const orb = parseFloat(params.get('orbit') || '31');
    if (Number.isFinite(tn)) state.timeNorm = Math.max(0, Math.min(1, tn));
    if (Number.isFinite(fl)) state.activeFloor = Math.max(1, Math.min(CONFIG.totalFloors, fl));
    if (room === 'exterior' || !Object.hasOwn(SCENES, room)) {
      enterExterior(false);
      if (tower3D && !h.includes('orbit=') && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        // Trigger High-Altitude Volumetric Cloud-Sea Dive straight down to Central Park Tower!
        tower3D.autoOrbit = false;
        const crownTop = tower3D.podiumH + tower3D.totalFloors * tower3D.floorH;
        const portrait = window.innerWidth < 820 && window.innerHeight > window.innerWidth;
        const heroR = portrait ? 172 : 154;
        const heroY = portrait ? 29.5 : 33.0;
        const heroFov = portrait ? 44 : 38;
        tower3D.radius = 228; tower3D.targetRadius = heroR;
        tower3D.polar = 0.78; tower3D.targetPolar = 1.38;
        tower3D.azimuth = 1.66; tower3D.targetAzimuth = 1.20;
        tower3D.lookY = crownTop + 14; tower3D.targetLookY = heroY;
        tower3D.camera.fov = 54; tower3D.setCameraFov(54);
        tower3D.camera.updateProjectionMatrix();
        tower3D.setCloudDiveProgress(0.0);
        const startT = performance.now();
        const diveDur = 3300;
        const diveStep = (now) => {
          if (state.mode !== 'exterior' || !tower3D || tower3D.cloudDiveProgress >= 1) return;
          const p = Math.max(0, Math.min(1, (now - startT) / diveDur));
          tower3D.setCloudDiveProgress(p);
          tower3D.setCameraFov(58 + (heroFov - 58) * p);
          if (p < 1) requestAnimationFrame(diveStep);
          else {
            tower3D.setCloudDiveProgress(1.0);
            tower3D.autoOrbit = true;
          }
        };
        requestAnimationFrame(diveStep);
      } else {
        if (!isNaN(orb) && tower3D) tower3D.setOrbitDegrees(orb);
      }
    } else {
      enterWalkableInterior(room, state.activeFloor, false);
    }
    setTimeOfDay(state.timeNorm);
    window.dispatchEvent(new CustomEvent('dv:state-change', { detail: { ...state } }));
  }

  window.DV = {
    pauseVisit(value) {
      paused = value;
      syncAnimation();
      if (!value && interior3D && !state.hasVisited) {
        interior3D.seenGarden = false;
        state.hasVisited = true;
      }
      if (paused && interior3D) interior3D.stopWalking();
      if (audioCtx && paused) audioCtx.suspend().catch(() => {});
    },
    THREE,
    get interior3D() { return interior3D; },
    get tower3D() { return tower3D; },
    getTower3D,
    getInterior3D,
    enterExterior,
    enterWalkableInterior,
    slideRoom,
    diveIntoFloor,
    state,
    setTimeOfDay,
    showToast,
    syncUrlHash,
    stackingMode: false
  };
  try {
    restoreDeepLink();
  } catch (error) {
    console.warn('The 3D tour could not start', error);
    if (embedded) window.frameElement.dispatchEvent(new Event('residence-failed'));
    window.dispatchEvent(new Event('dv:tour-unavailable'));
    return;
  }
  window.addEventListener('hashchange', restoreDeepLink);
  const initial = state.mode === 'exterior' ? tower3D : interior3D;
  // Warm the exact first visible view, including its glass and shadow variants.
  if (embedded && interior3D) {
    interior3D.fixedOutput = true;
    interior3D.gardenIntro = null;
    interior3D.entryDistance = 8;
  }
  updatePreloader(0.35);
  Promise.all([
    prepareScene(initial).catch(error => console.warn('Shader warmup skipped', error)),
    initial?.texturesReady
  ]).finally(() => {
    updatePreloader(0.85);
    requestAnimationFrame((now) => {
      lastTime = now;
      animationReady = true;
      animate(now);
      updatePreloader(1);
      if (embedded) {
        // Prime the transparent door and furniture from both sides of the glass.
        const poses = [32, 14, 7, 3, 1.2, .25, -.5, -1.5, -2.64, 12];
        const warm = () => {
          if (poses.length) {
            const depth = poses.shift();
            interior3D.entryDistance = depth;
            const target = interior3D.msaaTarget;
            target.scissorTest = depth > 3;
            if (target.scissorTest) {
              const portion = Math.min(1,6/depth);
              const margin = (1-portion)/2;
              target.scissor.set(Math.floor(target.width*margin),Math.floor(target.height*margin),
                Math.ceil(target.width*portion),Math.ceil(target.height*portion));
            }
            requestAnimationFrame(warm);
          } else {
            interior3D.msaaTarget.scissorTest = false;
            window.DV.pauseVisit(true);
            interior3D.entryDistance = null;
            window.frameElement.dispatchEvent(new Event('residence-ready'));
          }
        };
        requestAnimationFrame(warm);
      }
    });
  });
})();
