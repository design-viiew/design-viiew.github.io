'use strict';
/* ============================================================================
   DESIGN VIEW — PRO PROPTECH & CINEMA SUITE (100% English, Zero Clutter)
   Features:
   1. 3D Dollhouse / Cutaway Mode (toggle roof + 45° isometric orbit)
   2. True Astronomical New York Solar Simulator (40.77°N, Month Jan–Dec + Hour)
   3. 3D Proximity Arcs (Downtown, Manhattan Mall, Palm Jumeirah, DXB)
   4. Live Stacking Plan + Unit Filter + Interactive Mortgage Calculator
   5. Co-Browsing Presentation Link (BroadcastChannel + Live Laser Pointer)
   6. Instant Snapshot & Printable A4 Luxury PDF Dossier
   7. Spatial Dynamic Ambient Audio + Storm Rain & Synchronized Thunder Rumble
   8. Built-In 9:16 Vertical Cinematic Reel Recorder (720×1280 WebM/MP4)
   9. Finish Package Pricing Delta synced with Live Dossier
   ============================================================================ */
(() => {
  const d = document;
  const toast = (m) => { if (window.DV && DV.showToast) DV.showToast(m); };

  // Deterministic unit inventory & pricing model for Floors 1..40 (Central Park Tower)
  const FINISH_PACKAGES = [
    { name: 'Desert Bronze Travertine', deltaUsd: 0 },
    { name: 'Smoked Walnut Penthouse', deltaUsd: 42000 },
    { name: 'Calacatta Nordic Suite', deltaUsd: 68000 }
  ];
  const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const AED_RATE = 3.6725;

  function unitSpec(fl) {
    const f = Math.max(1, Math.min(40, Math.round(fl)));
    const status = f >= 37 ? 'PENTHOUSE'
      : (f % 5 === 0 ? 'RESERVED' : (f % 7 === 0 ? 'SOLD' : 'AVAILABLE'));
    const beds = f >= 37 ? 4 : (f >= 22 ? 3 : (f >= 10 ? 2 : 1));
    const areaM2 = f >= 37 ? 385 + (f - 37) * 28 : (beds === 3 ? 215 : beds === 2 ? 148 : 96) + (f % 4) * 6;
    const areaSqFt = Math.round(areaM2 * 10.7639);
    const baseUsd = Math.round((areaSqFt * (f >= 37 ? 980 : 690 + f * 6)) / 1000) * 1000;
    const room = f >= 37 ? 'reception' : (f >= 22 ? 'kitchen' : (f >= 14 ? 'terrace' : 'spa'));
    return { fl: f, status, beds, areaM2, areaSqFt, baseUsd, room, elev: Math.round(11 + f * 4.05) };
  }

  // ---- Extend floating #dvp-dock with clean compact buttons
  const dock = d.getElementById('dvp-dock');
  if (!dock) return;
  const mkBtn = (id, label, title) => {
    const b = d.createElement('button');
    b.type = 'button';
    b.id = id;
    b.textContent = label;
    if (title) b.title = title;
    return b;
  };
  const btnDollhouse = mkBtn('dvp-dollhouse', 'Dollhouse', '3D Cutaway Penthouse View');
  const btnStack = mkBtn('dvp-stack', 'Units & Plan', 'Live Stacking Plan & Mortgage Calculator');
  const btnSolar = mkBtn('dvp-solar', 'Sun Study', 'New York 40.77°N Astronomical Solar Simulator');
  const btnArcs = mkBtn('dvp-arcs', 'Distance Arcs', '3D Landmarks Proximity Arcs');
  const btnAmbient = mkBtn('dvp-ambient', 'Audio FX', 'Spatial Fountain, Wind, Rain & Thunder');
  const btnCobrowse = mkBtn('dvp-cobrowse', 'Co-Browse', 'Live Presenter Sync Link');
  const btnDossier = mkBtn('dvp-dossier', 'PDF Dossier', 'Export Snapshot & Unit Brochure');
  const btnReel = mkBtn('dvp-reel', 'Record 9:16', 'Record Vertical Reel for TikTok / IG');
  const btnQuality = mkBtn('dvp-quality', 'Smooth', 'Switch between Ultra and Smooth rendering');

  const btnProToggle = mkBtn('dvp-pro-more', 'Pro Tools ▾', 'Expand Studio Pro Tools');
  const proSecondary = [btnArcs, btnAmbient, btnCobrowse, btnDossier, btnReel, d.getElementById('dvp-meas3d'), d.getElementById('dvp-voice')].filter(Boolean);

  dock.insertBefore(btnQuality, dock.querySelector('#dvp-share'));
  dock.insertBefore(btnProToggle, dock.querySelector('#dvp-share'));
  dock.insertBefore(btnDossier, dock.querySelector('#dvp-share'));
  dock.insertBefore(btnReel, dock.querySelector('#dvp-share'));
  dock.insertBefore(btnAmbient, dock.querySelector('#dvp-share'));
  dock.insertBefore(btnCobrowse, dock.querySelector('#dvp-share'));
  dock.insertBefore(btnArcs, dock.firstChild);
  dock.insertBefore(btnSolar, dock.firstChild);
  dock.insertBefore(btnStack, dock.firstChild);
  dock.insertBefore(btnDollhouse, dock.firstChild);

  let proExpanded = false;
  const syncProVis = () => {
    proSecondary.forEach(b => { b.style.display = proExpanded ? '' : 'none'; });
    btnProToggle.textContent = proExpanded ? 'Pro Tools ▴' : 'Pro Tools ▾';
    btnProToggle.classList.toggle('active', proExpanded);
  };
  syncProVis();
  btnProToggle.onclick = () => { proExpanded = !proExpanded; syncProVis(); };

  // ---- 0. Quality Mode Toggle (Ultra Realism vs Smooth 60 FPS)
  let qualityMode = 'auto';
  try {
    const preference=localStorage.getItem('dv-render-mode');
    if(['ultra','smooth'].includes(preference)) qualityMode=preference;
  } catch {}
  const syncQualityBtn = () => {
    btnQuality.textContent = qualityMode[0].toUpperCase()+qualityMode.slice(1);
    btnQuality.classList.toggle('active', qualityMode === 'ultra');
    btnQuality.title = 'Render quality · Auto → Ultra → Smooth';
  };
  syncQualityBtn();
  function setQuality(next) {
    qualityMode = ['ultra','smooth'].includes(next) ? next : 'auto';
    for (const engine of [window.DV?.tower3D, window.DV?.interior3D]) {
      if (engine && engine.qualityMode !== qualityMode) engine.setQualityMode(qualityMode);
    }
    syncQualityBtn();
  }
  window.addEventListener('dv:quality-change', event => setQuality(event.detail));
  btnQuality.onclick = () => {
    setQuality(({auto:'ultra',ultra:'smooth',smooth:'auto'})[qualityMode]);
    try { localStorage.setItem('dv-render-mode', qualityMode); } catch (_) {}
    if (window.frameElement?.id === 'residence') {
      parent.dispatchEvent(new CustomEvent('dv:quality-change', {detail:qualityMode}));
    }
    toast(qualityMode === 'auto' ? 'Auto adjusts resolution to keep movement smooth' : qualityMode === 'smooth'
      ? 'Smooth mode — planar reflections & bloom off'
      : 'Ultra mode — planar reflections & bloom enabled');
  };

  // ---- Projected 3D Proximity Arcs Label Layer
  const arcLayer = d.createElement('div');
  arcLayer.id = 'dvp-arc-layer';
  d.body.append(arcLayer);

  // ---- Co-Browse Laser Pointer Overlay
  const laserDot = d.createElement('div');
  laserDot.id = 'dvp-laser';
  d.body.append(laserDot);

  // ---- 1. Dollhouse 3D Toggle
  window.addEventListener('dv:state-change', () => {
    btnDollhouse.classList.toggle('active', !!window.DV?.interior3D?.dollhouseMode && DV.state.mode === 'interior');
  });
  btnDollhouse.onclick = () => {
    if (!window.DV) return;
    if (DV.state.mode === 'exterior') {
      DV.enterWalkableInterior('reception', DV.state.activeFloor || 40);
    }
    const iEng = DV.getInterior3D();
    const dollhouseOn = !iEng.dollhouseMode;
    iEng.setDollhouseMode(dollhouseOn);
    btnDollhouse.classList.toggle('active', dollhouseOn);
    broadcastState({ dollhouse: dollhouseOn });
  };

  // ---- 2. Proximity Arcs Toggle
  let arcsOn = false;
  btnArcs.onclick = () => {
    if (!window.DV) return;
    if (DV.state.mode !== 'exterior') DV.enterExterior(true);
    const tEng = DV.getTower3D();
    arcsOn = !arcsOn;
    tEng.setProximityArcsVisible(arcsOn);
    btnArcs.classList.toggle('active', arcsOn);
    if (arcsOn) {
      tEng.focusWaypoint('cityview');
      toast('3D Proximity Arcs active — landmarks around Manhattan');
    } else {
      arcLayer.innerHTML = '';
    }
  };

  function updateArcLabels() {
    if (!arcsOn || !window.DV || !DV.tower3D || DV.state.mode !== 'exterior') {
      if (arcLayer.childElementCount) arcLayer.innerHTML = '';
      return;
    }
    const labels = DV.tower3D.getProjectedArcLabels ? DV.tower3D.getProjectedArcLabels() : [];
    arcLayer.innerHTML = labels
      .filter(l => l.visible)
      .map(l => `<div class="dvp-arc-tag" style="left:${l.x.toFixed(1)}px;top:${l.y.toFixed(1)}px">${l.label}</div>`)
      .join('');
  }
  setInterval(updateArcLabels, 90);

  // ---- 3. Astronomical New York Solar Simulator Panel
  const solarPop = d.createElement('div');
  solarPop.id = 'dvp-solar-pop';
  solarPop.className = 'dvp-pop';
  solarPop.innerHTML =
    '<div class="dvp-pop-head"><span>New York Solar Study · 40.77°N</span><button type="button" class="x" aria-label="Close">×</button></div>' +
    '<label class="dvp-lbl dvp-lbl-row"><span>Month</span><b id="dvp-sol-m-val">Jun</b></label>' +
    '<input id="dvp-sol-m" class="dvp-range" type="range" min="1" max="12" step="1" value="6">' +
    '<label class="dvp-lbl dvp-lbl-row" style="margin-top:10px"><span>Local Hour</span><b id="dvp-sol-h-val">17:25</b></label>' +
    '<input id="dvp-sol-h" class="dvp-range" type="range" min="5.5" max="20.5" step="0.25" value="17.4">' +
    '<div class="dvp-sol-meta" id="dvp-sol-meta">Altitude 14° · Azimuth 286°</div>';
  d.body.append(solarPop);

  const applySolar = () => {
    const m = parseInt(d.getElementById('dvp-sol-m').value, 10);
    const h = parseFloat(d.getElementById('dvp-sol-h').value);
    const hh = String(Math.floor(h)).padStart(2, '0');
    const mm = String(Math.round((h % 1) * 60)).padStart(2, '0');
    d.getElementById('dvp-sol-m-val').textContent = MONTHS[m - 1];
    d.getElementById('dvp-sol-h-val').textContent = `${hh}:${mm}`;
    if (window.DV) {
      const tEng = DV.getTower3D();
      const info = tEng.setSolarDateTime(m, h);
      DV.state.timeNorm = info.timeNorm;
      if (DV.interior3D) {
        DV.interior3D.setTimeOfDay(info.timeNorm);
        DV.interior3D.setSunDirection(tEng.sunDir);
      }
      d.getElementById('dvp-sol-meta').textContent = `Altitude ${info.altDeg}° · Azimuth ${info.azDeg}°`;
    }
  };
  btnSolar.onclick = () => {
    const open = !solarPop.classList.contains('open');
    solarPop.classList.toggle('open', open);
    btnSolar.classList.toggle('active', open);
    if (open) applySolar();
  };
  solarPop.querySelector('.x').onclick = () => { solarPop.classList.remove('open'); btnSolar.classList.remove('active'); };
  solarPop.querySelectorAll('input').forEach(inp => inp.oninput = applySolar);

  // ---- 4. Live Stacking Plan + Unit Filter + Interactive Mortgage Calculator Drawer
  const stackPanel = d.createElement('aside');
  stackPanel.id = 'dvp-stack-panel';
  stackPanel.className = 'dvp-sidepanel';
  stackPanel.innerHTML =
    '<header><h4>Live Stacking Plan</h4><button type="button" class="x" aria-label="Close">×</button></header>' +
    '<div class="dvp-body">' +
      '<div class="dvp-chips" id="dvp-st-filter">' +
        '<button type="button" data-f="ALL" class="on">All</button>' +
        '<button type="button" data-f="AVAILABLE">Available</button>' +
        '<button type="button" data-f="RESERVED">Reserved</button>' +
        '<button type="button" data-f="PENTHOUSE">Penthouse</button>' +
      '</div>' +
      '<div class="dvp-stack-grid" id="dvp-st-grid"></div>' +
      '<div class="dvp-unit-card" id="dvp-unit-card"></div>' +
      '<div class="dvp-mort">' +
        '<span class="dvp-lbl">Mortgage Estimator</span>' +
        '<label class="dvp-lbl-row"><small>Down Payment</small><b id="dvp-dp-val">20%</b></label>' +
        '<input id="dvp-dp" class="dvp-range" type="range" min="10" max="60" step="5" value="20">' +
        '<label class="dvp-lbl-row" style="margin-top:8px"><small>Tenure / Rate</small><b id="dvp-yr-val">25 yr · 4.5%</b></label>' +
        '<div class="dvp-row2"><input id="dvp-yr" class="dvp-range" type="range" min="5" max="30" step="1" value="25"><input id="dvp-rt" class="dvp-range" type="range" min="3.0" max="8.0" step="0.25" value="4.5"></div>' +
        '<div class="dvp-mort-out"><span>Est. Monthly</span><strong id="dvp-mo-usd">$0</strong></div>' +
        '<div class="dvp-mort-sub" id="dvp-mo-aed">AED 0 / mo</div>' +
      '</div>' +
    '</div>' +
    '<div class="dvp-footer dvp-row2">' +
      '<button type="button" id="dvp-st-enter" class="dvp-cta">Enter Unit →</button>' +
      '<button type="button" id="dvp-st-pdf" class="dvp-cta dvp-cta-alt">PDF Dossier</button>' +
    '</div>';
  d.body.append(stackPanel);

  let selectedFl = 40;
  let stackFilter = 'ALL';

  function renderStackGrid() {
    const grid = d.getElementById('dvp-st-grid');
    let html = '';
    for (let fl = 40; fl >= 1; fl--) {
      const u = unitSpec(fl);
      const dim = stackFilter !== 'ALL' && u.status !== stackFilter ? ' is-dim' : '';
      const sel = fl === selectedFl ? ' is-sel' : '';
      html += `<button type="button" class="dvp-fl-cell st-${u.status.toLowerCase()}${dim}${sel}" data-fl="${fl}">${String(fl).padStart(2,'0')}</button>`;
    }
    grid.innerHTML = html;
    grid.querySelectorAll('button').forEach(b => {
      b.onclick = () => selectStackFloor(parseInt(b.dataset.fl, 10));
    });
  }

  function updateUnitCard() {
    const u = unitSpec(selectedFl);
    const pkg = FINISH_PACKAGES[window.DV && DV.state ? (DV.state.materialIdx || 0) : 0];
    const totalUsd = u.baseUsd + pkg.deltaUsd;
    const totalAed = Math.round(totalUsd * AED_RATE);
    d.getElementById('dvp-unit-card').innerHTML =
      `<div class="dvp-uc-top"><strong>Floor ${String(u.fl).padStart(2,'0')} · +${u.elev}m</strong><span class="dvp-badge st-${u.status.toLowerCase()}">${u.status}</span></div>` +
      `<div class="dvp-uc-meta">${u.beds} Bedrooms · ${u.areaM2} m² (${u.areaSqFt.toLocaleString()} sq ft)</div>` +
      `<div class="dvp-uc-meta">Finish: ${pkg.name} ${pkg.deltaUsd ? `(+$${pkg.deltaUsd.toLocaleString()})` : '(Included)'}</div>` +
      `<div class="dvp-uc-price">$${totalUsd.toLocaleString()} <small>· AED ${(totalAed/1e6).toFixed(2)}M</small></div>`;

    const dp = parseInt(d.getElementById('dvp-dp').value, 10);
    const yrs = parseInt(d.getElementById('dvp-yr').value, 10);
    const rate = parseFloat(d.getElementById('dvp-rt').value);
    d.getElementById('dvp-dp-val').textContent = dp + '%';
    d.getElementById('dvp-yr-val').textContent = `${yrs} yr · ${rate.toFixed(2)}%`;
    const loan = totalUsd * (1 - dp / 100);
    const mr = rate / 100 / 12;
    const n = yrs * 12;
    const monthly = mr > 0 ? loan * (mr * Math.pow(1 + mr, n)) / (Math.pow(1 + mr, n) - 1) : loan / n;
    d.getElementById('dvp-mo-usd').textContent = '$' + Math.round(monthly).toLocaleString() + '/mo';
    d.getElementById('dvp-mo-aed').textContent = 'AED ' + Math.round(monthly * AED_RATE).toLocaleString() + ' / month';
  }

  function selectStackFloor(fl) {
    selectedFl = fl;
    if (window.DV) {
      DV.state.activeFloor = fl;
      if (DV.tower3D) DV.tower3D.selectedFloor = fl;
    }
    renderStackGrid();
    updateUnitCard();
  }

  btnStack.onclick = () => {
    const open = !stackPanel.classList.contains('open');
    stackPanel.classList.toggle('open', open);
    btnStack.classList.toggle('active', open);
    if (window.DV) {
      DV.stackingMode = open;
      const tEng = DV.getTower3D();
      tEng.setStackingPlanActive(open, fl => unitSpec(fl).status);
      if (open && DV.state.mode !== 'exterior') DV.enterExterior(true);
    }
    if (open) { renderStackGrid(); updateUnitCard(); }
  };
  stackPanel.querySelector('.x').onclick = () => {
    stackPanel.classList.remove('open');
    btnStack.classList.remove('active');
    if (window.DV) { DV.stackingMode = false; if (DV.tower3D) DV.tower3D.setStackingPlanActive(false); }
  };
  stackPanel.querySelectorAll('#dvp-st-filter button').forEach(b => {
    b.onclick = () => {
      stackFilter = b.dataset.f;
      stackPanel.querySelectorAll('#dvp-st-filter button').forEach(x => x.classList.toggle('on', x === b));
      if (window.DV && DV.tower3D) DV.tower3D.setUnitFilter(stackFilter);
      renderStackGrid();
    };
  });
  ['dvp-dp','dvp-yr','dvp-rt'].forEach(id => { d.getElementById(id).oninput = updateUnitCard; });
  d.getElementById('dvp-st-enter').onclick = () => {
    const u = unitSpec(selectedFl);
    stackPanel.classList.remove('open');
    btnStack.classList.remove('active');
    if (window.DV) {
      DV.stackingMode = false;
      if (DV.tower3D) DV.tower3D.setStackingPlanActive(false);
      DV.enterWalkableInterior(u.room, u.fl);
    }
  };
  d.getElementById('dvp-st-pdf').onclick = () => openPdfDossier();
  window.addEventListener('dv:stack-select', e => {
    if (e.detail && e.detail.fl) selectStackFloor(e.detail.fl);
  });

  // ---- 5. Spatial Dynamic Ambient Audio + Synchronized Storm Thunder
  let ambCtx = null, rainGain = null, breezeGain = null, birdTimer = null, ambientOn = false;
  function ensureAmbientCtx() {
    if (ambCtx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ambCtx = new AC();
    const len = ambCtx.sampleRate * 2;
    const buf = ambCtx.createBuffer(1, len, ambCtx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;

    const rainSrc = ambCtx.createBufferSource();
    rainSrc.buffer = buf; rainSrc.loop = true;
    const rainFilt = ambCtx.createBiquadFilter();
    rainFilt.type = 'bandpass'; rainFilt.frequency.value = 1850; rainFilt.Q.value = 0.5;
    rainGain = ambCtx.createGain(); rainGain.gain.value = 0;
    rainSrc.connect(rainFilt).connect(rainGain).connect(ambCtx.destination);
    rainSrc.start();

    const breezeSrc = ambCtx.createBufferSource();
    breezeSrc.buffer = buf; breezeSrc.loop = true;
    const bFilt = ambCtx.createBiquadFilter();
    bFilt.type = 'lowpass'; bFilt.frequency.value = 320;
    breezeGain = ambCtx.createGain(); breezeGain.gain.value = 0;
    breezeSrc.connect(bFilt).connect(breezeGain).connect(ambCtx.destination);
    breezeSrc.start();
  }

  function playThunder(strength = 1) {
    if (!ambientOn || !ambCtx) return;
    const now = ambCtx.currentTime;
    const dur = 2.6 + Math.random() * 1.4;
    const buf = ambCtx.createBuffer(1, Math.floor(ambCtx.sampleRate * dur), ambCtx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < ch.length; i++) ch[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ambCtx.sampleRate * 0.9));
    const src = ambCtx.createBufferSource();
    src.buffer = buf;
    const lp = ambCtx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.setValueAtTime(160, now); lp.frequency.exponentialRampToValueAtTime(48, now + dur);
    const g = ambCtx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.32 * strength, now + 0.08);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(lp).connect(g).connect(ambCtx.destination);
    src.start(now + 0.14);
  }

  function syncAmbientMix() {
    if (!ambCtx || !rainGain || !breezeGain) return;
    const isStorm = window.DV && DV.tower3D && DV.tower3D.weather === 'rain';
    const isOut = window.DV && DV.state && (DV.state.mode === 'exterior' || DV.state.room === 'terrace');
    const now = ambCtx.currentTime;
    rainGain.gain.setTargetAtTime(ambientOn && isStorm ? 0.095 : 0, now, 0.4);
    breezeGain.gain.setTargetAtTime(ambientOn ? (isOut ? 0.055 : 0.018) : 0, now, 0.4);
  }

  btnAmbient.onclick = () => {
    ensureAmbientCtx();
    if (ambCtx && ambCtx.state === 'suspended') ambCtx.resume();
    ambientOn = !ambientOn;
    btnAmbient.classList.toggle('active', ambientOn);
    syncAmbientMix();
    if (ambientOn) {
      toast('Spatial Ambient Audio ON — synchronized with Storm & Terrace');
      birdTimer = setInterval(() => {
        if (!ambientOn || !ambCtx || (DV.tower3D && DV.tower3D.weather === 'rain')) return;
        const osc = ambCtx.createOscillator();
        const g = ambCtx.createGain();
        const t = ambCtx.currentTime;
        osc.frequency.setValueAtTime(2400 + Math.random() * 800, t);
        osc.frequency.exponentialRampToValueAtTime(1600, t + 0.14);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.012, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
        osc.connect(g).connect(ambCtx.destination);
        osc.start(t); osc.stop(t + 0.19);
      }, 4600);
    } else {
      clearInterval(birdTimer);
    }
  };
  setInterval(syncAmbientMix, 800);
  window.addEventListener('dv:lightning', e => playThunder((e.detail && e.detail.strength) || 1));

  // ---- 6. Co-Browsing Presentation Link (BroadcastChannel + Live Laser Pointer)
  const bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('dv-cobrowse') : null;
  let presenterOn = false;

  function broadcastState(patch) {
    if (!presenterOn || !bc) return;
    bc.postMessage({ type: 'state', ...patch });
  }
  btnCobrowse.onclick = async () => {
    presenterOn = !presenterOn;
    btnCobrowse.classList.toggle('active', presenterOn);
    const link = new URL(location.href);
    const p = new URLSearchParams(link.hash.replace(/^#\/?/, ''));
    if (window.DV) {
      p.set('fl', String(DV.state.activeFloor || 40));
      p.set('room', DV.state.mode === 'exterior' ? 'exterior' : DV.state.room);
      p.set('present', '1');
    }
    link.hash = '/' + p.toString();
    if (presenterOn) {
      try { await navigator.clipboard.writeText(link.href); toast('Co-Browse Presenter ON — live link copied'); }
      catch { toast('Co-Browse Presenter ON — mirrors open browser tabs'); }
    } else {
      toast('Co-Browse Presenter OFF');
    }
  };
  window.addEventListener('pointermove', e => {
    if (!presenterOn || !bc) return;
    bc.postMessage({ type: 'laser', nx: e.clientX / window.innerWidth, ny: e.clientY / window.innerHeight });
  });
  if (bc) {
    bc.onmessage = ev => {
      const m = ev.data;
      if (!m || presenterOn) return;
      if (m.type === 'laser') {
        laserDot.style.left = (m.nx * window.innerWidth) + 'px';
        laserDot.style.top = (m.ny * window.innerHeight) + 'px';
        laserDot.classList.add('on');
        clearTimeout(laserDot._t);
        laserDot._t = setTimeout(() => laserDot.classList.remove('on'), 1200);
      } else if (m.type === 'state' && window.DV) {
        if (typeof m.dollhouse === 'boolean' && DV.interior3D) DV.interior3D.setDollhouseMode(m.dollhouse);
        if (m.room && m.room !== 'exterior') DV.enterWalkableInterior(m.room, m.fl || DV.state.activeFloor);
        else if (m.room === 'exterior') DV.enterExterior(true);
      }
    };
  }
  window.addEventListener('dv:state-change', e => {
    if (e.detail) broadcastState({ room: e.detail.mode === 'exterior' ? 'exterior' : e.detail.room, fl: e.detail.activeFloor });
  });

  // ---- 7. Printable Luxury A4 PDF Dossier Export
  const dossierModal = d.createElement('div');
  dossierModal.id = 'dvp-dossier-sheet';
  dossierModal.innerHTML =
    '<div class="dos-card">' +
      '<div class="dos-top"><div><small>DESIGN VIEW · CENTRAL PARK TOWER · MANHATTAN</small><h2 id="dos-title">Floor 40 Residence</h2></div><button type="button" class="x" id="dos-close">×</button></div>' +
      '<img id="dos-img" alt="Live 3D snapshot">' +
      '<div class="dos-grid" id="dos-grid"></div>' +
      '<div class="dos-actions no-print"><button type="button" id="dos-print" class="dvp-cta">Print / Save PDF Dossier</button></div>' +
    '</div>';
  d.body.append(dossierModal);

  function openPdfDossier() {
    const fl = window.DV && DV.state ? (DV.state.activeFloor || 40) : 40;
    const u = unitSpec(fl);
    const pkg = FINISH_PACKAGES[window.DV && DV.state ? (DV.state.materialIdx || 0) : 0];
    const totalUsd = u.baseUsd + pkg.deltaUsd;
    const activeEng = (window.DV && DV.state.mode === 'interior' && DV.interior3D)
      ? DV.interior3D
      : (window.DV && DV.tower3D);
    if (activeEng) {
      try {
        d.getElementById('dos-img').src = activeEng.captureSnapshotDataURL
          ? activeEng.captureSnapshotDataURL('image/jpeg', 0.90)
          : activeEng.renderer.domElement.toDataURL('image/jpeg', 0.88);
      } catch {}
    }
    d.getElementById('dos-title').textContent = `Floor ${String(u.fl).padStart(2,'0')} · +${u.elev}m Residence`;
    d.getElementById('dos-grid').innerHTML =
      `<div><small>Status</small><strong>${u.status}</strong></div>` +
      `<div><small>Layout</small><strong>${u.beds} Bedrooms</strong></div>` +
      `<div><small>Interior Area</small><strong>${u.areaM2} m² / ${u.areaSqFt.toLocaleString()} sq ft</strong></div>` +
      `<div><small>Finish Package</small><strong>${pkg.name}</strong></div>` +
      `<div><small>Est. Price (USD)</small><strong>$${totalUsd.toLocaleString()}</strong></div>` +
      `<div><small>Est. Price (AED)</small><strong>AED ${(totalUsd * AED_RATE / 1e6).toFixed(2)}M</strong></div>`;
    dossierModal.classList.add('open');
  }
  btnDossier.onclick = openPdfDossier;
  d.getElementById('dos-close').onclick = () => dossierModal.classList.remove('open');
  d.getElementById('dos-print').onclick = () => window.print();

  // ---- 8. Built-In 9:16 Vertical Cinematic Reel Recorder (720×1280 WebM/MP4)
  let recording = false;
  btnReel.onclick = () => {
    if (recording || !window.DV) return;
    if (!('MediaRecorder' in window)) { toast('Video recording is not supported in this browser'); return; }
    const srcCanvas = (DV.state.mode === 'interior' && DV.interior3D)
      ? DV.interior3D.renderer.domElement
      : (DV.tower3D && DV.tower3D.renderer.domElement);
    if (!srcCanvas) return;

    recording = true;
    btnReel.classList.add('active');
    btnReel.textContent = 'REC 6s…';
    toast('Recording vertical 9:16 Reel (6 seconds)…');

    const outC = d.createElement('canvas');
    outC.width = 720; outC.height = 1280;
    const ctx = outC.getContext('2d');
    const stream = outC.captureStream(30);
    const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm';
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 4500000 });
    const chunks = [];
    rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    rec.onstop = () => {
      const blob = new Blob(chunks, { type: mime });
      const a = d.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `design-view-central-park-fl${DV.state.activeFloor || 40}.webm`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      recording = false;
      btnReel.classList.remove('active');
      btnReel.textContent = 'Record 9:16';
      toast('9:16 Reel saved — ready for TikTok & Instagram!');
    };

    // Smooth cinematic camera glide during the 6-second capture
    if (DV.state.mode === 'exterior' && DV.tower3D) {
      DV.tower3D.autoOrbit = true;
      DV.tower3D.targetRadius = Math.max(46, Math.min(82, DV.tower3D.radius));
    }

    const start = performance.now();
    rec.start();
    const drawFrame = () => {
      const t = (performance.now() - start) / 1000;
      const cw = srcCanvas.width, ch = srcCanvas.height;
      const sScale = Math.max(720 / cw, 1280 / ch);
      const dw = cw * sScale, dh = ch * sScale;
      ctx.drawImage(srcCanvas, (720 - dw) * 0.5, (1280 - dh) * 0.5, dw, dh);
      // Luxury subtle gradient + watermark
      const g = ctx.createLinearGradient(0, 1020, 0, 1280);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(8,6,4,0.72)');
      ctx.fillStyle = g; ctx.fillRect(0, 1020, 720, 260);
      ctx.fillStyle = '#efc89e'; ctx.font = '600 18px "JetBrains Mono", monospace';
      ctx.fillText(`CENTRAL PARK TOWER · MANHATTAN · FL ${String(DV.state.activeFloor || 40).padStart(2,'0')}`, 42, 1185);
      ctx.fillStyle = '#f5f1ea'; ctx.font = '500 42px Georgia, serif';
      ctx.fillText('Design View', 42, 1236);
      if (t < 6.0) requestAnimationFrame(drawFrame);
      else rec.stop();
    };
    drawFrame();
  };
})();
