'use strict';
/* Design View — Tour Plus Suite (100% English):
   1. Live Finish & Quote Configurator Drawer (strictly CLOSED until opened, sticky footer, synced floor)
   2. True 3D Interior Laser Tape Measure (click two 3D surfaces -> live m / ft readout)
   3. Guided Voice Tour Narration (Web Speech API EN)
   4. Adaptive Pixel Ratio FPS Guard + Deep-Link Share + Keyboard Shortcuts + PWA */
(() => {
  const d = document;
  const toast = msg => { if (window.DV && DV.showToast) DV.showToast(msg); };

  // ---- 1. Floating Action Dock
  const dock = d.createElement('div');
  dock.id = 'dvp-dock';
  dock.innerHTML =
    '<button type="button" id="dvp-cfg">Finishes &amp; Quote</button>' +
    '<button type="button" id="dvp-meas3d">3D Measure</button>' +
    '<button type="button" id="dvp-voice">Voice Guide</button>' +
    '<button type="button" id="dvp-share" title="Copy link to this exact view">Share</button>' +
    '<button type="button" id="dvp-help" title="Controls">?</button>';
  d.body.append(dock);

  // ---- 2. Live Finish & Real-Time Pricing Configurator Drawer (Scrollable Body + Sticky Footer!)
  const drawer = d.createElement('aside');
  drawer.id = 'dvp-drawer';
  drawer.innerHTML =
    '<header><h4>Live Configurator</h4><button type="button" class="x" aria-label="Close">×</button></header>' +
    '<div class="dvp-body">' +
      '<div class="dvp-sec"><span class="dvp-lbl">Flooring &amp; Millwork</span>' +
      '<div class="dvp-swatches" id="dvp-mat">' +
        '<button type="button" class="dvp-sw" data-m="0" aria-pressed="true"><i style="background:#dfd1bc"></i>Travertine</button>' +
        '<button type="button" class="dvp-sw" data-m="1" aria-pressed="false"><i style="background:#7a593d"></i>Walnut</button>' +
        '<button type="button" class="dvp-sw" data-m="2" aria-pressed="false"><i style="background:#eef0f4"></i>Calacatta</button>' +
      '</div></div>' +
      '<div class="dvp-sec"><span class="dvp-lbl">Wall Plaster Mood</span>' +
      '<div class="dvp-swatches" id="dvp-wall">' +
        '<button type="button" class="dvp-sw" data-w="0xEAE0D0" aria-pressed="true"><i style="background:#eae0d0"></i>Alabaster</button>' +
        '<button type="button" class="dvp-sw" data-w="0xD6C5AE" aria-pressed="false"><i style="background:#d6c5ae"></i>Limestone</button>' +
        '<button type="button" class="dvp-sw" data-w="0x3E362E" aria-pressed="false"><i style="background:#3e362e"></i>Charcoal</button>' +
      '</div></div>' +
      '<div class="dvp-sec"><span class="dvp-lbl dvp-lbl-row"><span>Tower Floor Elevation</span><b id="dvp-fl-val">FL 40</b></span>' +
      '<input id="dvp-fl-range" class="dvp-range" type="range" min="1" max="40" value="40" aria-label="Select floor 1 to 40"></div>' +
      '<div class="dvp-sec"><span class="dvp-lbl">Atmosphere &amp; Weather</span>' +
      '<div class="dvp-swatches dvp-swatches-4" id="dvp-tod">' +
        '<button type="button" class="dvp-sw" data-t="0.22" data-w="clear" aria-pressed="false"><i style="background:#8cc0eb"></i>Day</button>' +
        '<button type="button" class="dvp-sw" data-t="0.72" data-w="clear" aria-pressed="true"><i style="background:#e6a96c"></i>Dusk</button>' +
        '<button type="button" class="dvp-sw" data-t="0.95" data-w="clear" aria-pressed="false"><i style="background:#1c2848"></i>Night</button>' +
        '<button type="button" class="dvp-sw" data-t="0.86" data-w="rain" aria-pressed="false"><i style="background:#4f6ea8"></i>Storm</button>' +
      '</div></div>' +
      '<div class="dvp-sec"><span class="dvp-lbl">Project Package &amp; Extras</span>' +
      '<div class="dvp-swatches dvp-tiers" id="dvp-tier">' +
        '<button type="button" class="dvp-sw" data-p="0" data-fee="800" data-d="5" aria-pressed="true">Apartment<br><b>$800</b></button>' +
        '<button type="button" class="dvp-sw" data-p="1" data-fee="1400" data-d="8" aria-pressed="false">Villa<br><b>$1,400</b></button>' +
        '<button type="button" class="dvp-sw" data-p="2" data-fee="2200" data-d="12" aria-pressed="false">Tower<br><b>$2,200</b></button>' +
      '</div>' +
      '<div class="dvp-checks">' +
        '<label><input type="checkbox" data-ei="0" data-fee="150" data-d="1" checked><span>Daylight &amp; dusk</span><b>+$150</b></label>' +
        '<label><input type="checkbox" data-ei="1" data-fee="180" data-d="2" checked><span>Interactive appliances</span><b>+$180</b></label>' +
        '<label><input type="checkbox" data-ei="2" data-fee="120" data-d="1" checked><span>Live finish switcher</span><b>+$120</b></label>' +
      '</div></div>' +
    '</div>' +
    '<div class="dvp-footer">' +
      '<div class="dvp-total"><div><small>Starting estimate</small><span id="dvp-days">Approx. 9 days</span></div><strong id="dvp-price">$1,250</strong></div>' +
      '<a class="dvp-cta" id="dvp-go-quote" href="index.html#pricing">Request this tour ↗</a>' +
    '</div>';
  d.body.append(drawer);

  const flRange = d.getElementById('dvp-fl-range');
  const flVal = d.getElementById('dvp-fl-val');

  const syncFloorDisplay = () => {
    if (!window.DV || !DV.state) return;
    const fl = Math.max(1, Math.min(40, Math.round(DV.state.activeFloor || 40)));
    if (flRange && parseInt(flRange.value, 10) !== fl) flRange.value = String(fl);
    if (flVal) flVal.textContent = 'FL ' + String(fl).padStart(2, '0');
  };

  window.addEventListener('dv:state-change', syncFloorDisplay);

  const cfgBtn = d.getElementById('dvp-cfg');
  const toggleDrawer = (open) => {
    const show = open ?? !drawer.classList.contains('open');
    if (show) syncFloorDisplay();
    drawer.classList.toggle('open', show);
    cfgBtn.classList.toggle('active', show);
  };
  cfgBtn.onclick = () => toggleDrawer();
  drawer.querySelector('.x').onclick = () => toggleDrawer(false);

  // Material switching
  const matLabels = ['Travertine', 'Smoked Walnut', 'Calacatta'];
  drawer.querySelectorAll('#dvp-mat button').forEach(btn => {
    btn.onclick = () => {
      const idx = parseInt(btn.dataset.m, 10);
      drawer.querySelectorAll('#dvp-mat button').forEach(b => b.setAttribute('aria-pressed', b === btn));
      if (window.DV) {
        DV.state.materialIdx = idx;
        if (DV.interior3D) DV.interior3D.cycleMaterialPalette(idx);
        const mn = d.getElementById('material-name');
        if (mn) mn.textContent = matLabels[idx];
        toast('Finish updated: ' + matLabels[idx]);
      }
    };
  });

  // Wall plaster mood switching
  drawer.querySelectorAll('#dvp-wall button').forEach(btn => {
    btn.onclick = () => {
      drawer.querySelectorAll('#dvp-wall button').forEach(b => b.setAttribute('aria-pressed', b === btn));
      if (window.DV && DV.interior3D && DV.interior3D.mats && DV.interior3D.mats.plasterWall) {
        DV.interior3D.mats.plasterWall.color.setHex(parseInt(btn.dataset.w, 16));
        toast('Wall finish updated');
      }
    };
  });

  // Floor elevation control inside Configurator Drawer
  if (flRange) {
    flRange.oninput = () => {
      const fl = parseInt(flRange.value, 10);
      if (flVal) flVal.textContent = 'FL ' + String(fl).padStart(2, '0');
      if (window.DV) {
        DV.state.activeFloor = fl;
        if (DV.tower3D) DV.tower3D.selectedFloor = fl;
        if (DV.interior3D) DV.interior3D.setViewFloor(fl);
        const badge = d.getElementById('interior-floor-badge');
        if (badge) badge.textContent = 'FL ' + String(fl).padStart(2, '0') + ' • +' + Math.round(11 + fl * 4.05) + 'M';
        const rfl = d.getElementById('radar-fl-lbl');
        if (rfl) rfl.textContent = 'FL ' + String(fl).padStart(2, '0');
        const telRoom = d.getElementById('telemetry-room');
        const telLocation = d.getElementById('telemetry-location');
        if (telRoom) telRoom.textContent = telRoom.textContent.replace(/^FL \d+/, 'FL ' + String(fl).padStart(2, '0'));
        if (telLocation) telLocation.textContent = telLocation.textContent.replace(/^ELEV \+\d+M/, 'ELEV +' + Math.round(11 + fl * 4.05) + 'M');
        if (DV.syncUrlHash) DV.syncUrlHash();
      }
    };
  }

  // Time-of-day & Storm weather switching
  drawer.querySelectorAll('#dvp-tod button').forEach(btn => {
    btn.onclick = () => {
      drawer.querySelectorAll('#dvp-tod button').forEach(b => b.setAttribute('aria-pressed', b === btn));
      if (window.DV) {
        if (DV.setTimeOfDay) DV.setTimeOfDay(parseFloat(btn.dataset.t));
        if (DV.tower3D && DV.tower3D.setWeather) DV.tower3D.setWeather(btn.dataset.w || 'clear');
      }
    };
  });

  // Live quote calculation synced to homepage pricing URL
  const incoming = new URLSearchParams(location.search);
  const tiers = [...drawer.querySelectorAll('#dvp-tier button')];
  const initialTier = tiers.find(b => b.dataset.p === incoming.get('plan')) || tiers[0];
  tiers.forEach(b => b.setAttribute('aria-pressed', String(b === initialTier)));
  let tierIdx = Number(initialTier.dataset.p);
  let tierFee = Number(initialTier.dataset.fee);
  let tierDays = Number(initialTier.dataset.d);
  const selectedExtras = incoming.getAll('extra');
  drawer.querySelectorAll('.dvp-checks input').forEach(cb => {
    cb.checked = selectedExtras.includes(cb.dataset.ei);
  });
  const syncQuote = () => {
    let total = tierFee, days = tierDays;
    const params = new URLSearchParams();
    params.set('plan', tierIdx);
    for (const key of ['scope-area', 'scope-rooms', 'view']) {
      if (incoming.has(key)) params.set(key, incoming.get(key));
    }
    drawer.querySelectorAll('.dvp-checks input').forEach(cb => {
      if (cb.checked) {
        total += parseInt(cb.dataset.fee, 10);
        days += parseInt(cb.dataset.d, 10);
        params.append('extra', cb.dataset.ei);
      }
    });
    d.getElementById('dvp-price').textContent = '$' + total.toLocaleString('en-US');
    d.getElementById('dvp-days').textContent = 'Approx. ' + days + ' days';
    const href = 'index.html?' + params.toString() + '#pricing';
    d.getElementById('dvp-go-quote').href = href;
    const topQuote = d.querySelector('a.quote-pill');
    if (topQuote) topQuote.href = href;
    const homeLink = d.querySelector('.brand-mark');
    if (homeLink) {
      const home = new URL(homeLink.href);
      for (const key of ['plan', 'extra']) {
        home.searchParams.delete(key);
        for (const value of params.getAll(key)) home.searchParams.append(key, value);
      }
      homeLink.href = home.href;
    }
  };
  drawer.querySelectorAll('#dvp-tier button').forEach(btn => {
    btn.onclick = () => {
      drawer.querySelectorAll('#dvp-tier button').forEach(b => b.setAttribute('aria-pressed', b === btn));
      tierIdx = parseInt(btn.dataset.p, 10);
      tierFee = parseInt(btn.dataset.fee, 10);
      tierDays = parseInt(btn.dataset.d, 10);
      syncQuote();
    };
  });
  drawer.querySelectorAll('.dvp-checks input').forEach(cb => { cb.onchange = syncQuote; });
  syncQuote();
  let lastScope = incoming.toString();
  window.addEventListener('dv:scope', ({detail}) => {
    if (lastScope === detail) return;
    lastScope = detail;
    const scope = new URLSearchParams(detail);
    for (const key of ['scope-area','scope-rooms','view']) {
      if (scope.has(key)) incoming.set(key,scope.get(key));
    }
    const extras = scope.getAll('extra');
    drawer.querySelectorAll('.dvp-checks input').forEach(cb => cb.checked = extras.includes(cb.dataset.ei));
    (tiers.find(b => b.dataset.p === scope.get('plan')) || tiers[0]).click();
  });

  // ---- 3. True 3D Interior Laser Measure Tool
  const mBar = d.createElement('div');
  mBar.id = 'dvp-measure-bar';
  mBar.innerHTML = '<span id="dvp-m-txt"></span><button type="button" id="dvp-m-clear">Clear</button>';
  d.body.append(mBar);

  let measActive = false;
  let measPts = [];
  let measObjs = [];
  let measDownX = 0, measDownY = 0;
  const clearMeasure = () => {
    if (window.DV && DV.interior3D) {
      measObjs.forEach(o => {
        DV.interior3D.scene.remove(o);
        if (o.geometry) o.geometry.dispose();
        if (o.material) o.material.dispose();
      });
    }
    measObjs = [];
    measPts = [];
    d.getElementById('dvp-m-txt').textContent = 'Click two 3D surfaces inside a room to measure';
  };
  const measBtn = d.getElementById('dvp-meas3d');
  measBtn.onclick = () => {
    measActive = !measActive;
    measBtn.classList.toggle('active', measActive);
    mBar.classList.toggle('show', measActive);
    clearMeasure();
    if (measActive && window.DV && DV.state.mode === 'exterior') {
      toast('Enter an interior room first to use 3D Laser Measure');
    }
  };
  d.getElementById('dvp-m-clear').onclick = clearMeasure;

  window.addEventListener('pointerdown', (e) => {
    measDownX = e.clientX;
    measDownY = e.clientY;
  }, { passive: true });

  window.addEventListener('pointerup', (e) => {
    if (!measActive || !window.DV || !DV.THREE || !DV.interior3D || DV.state.mode !== 'interior') return;
    if (Math.hypot(e.clientX - measDownX, e.clientY - measDownY) > 6) return;
    if (e.target.closest('#dvp-dock,#dvp-drawer,#dvp-measure-bar,.hud-chrome')) return;
    const eng = DV.interior3D;
    const rect = eng.renderer.domElement.getBoundingClientRect();
    const ndc = new DV.THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    const rc = new DV.THREE.Raycaster();
    rc.setFromCamera(ndc, eng.camera);
    const hits = rc.intersectObjects(eng.scene.children, true).filter(h => h.object.isMesh && !measObjs.includes(h.object));
    if (!hits.length) return;
    if (measPts.length >= 2) clearMeasure();
    const pt = hits[0].point.clone();
    measPts.push(pt);
    const pin = new DV.THREE.Mesh(new DV.THREE.SphereGeometry(0.055, 12, 12), new DV.THREE.MeshBasicMaterial({ color: 0xF5D29A }));
    pin.position.copy(pt);
    eng.scene.add(pin);
    measObjs.push(pin);
    if (measPts.length === 2) {
      const dist = measPts[0].distanceTo(measPts[1]);
      const lineGeo = new DV.THREE.BufferGeometry().setFromPoints(measPts);
      const line = new DV.THREE.Line(lineGeo, new DV.THREE.LineBasicMaterial({ color: 0xF5D29A }));
      eng.scene.add(line);
      measObjs.push(line);
      const ft = (dist * 3.28084).toFixed(1);
      d.getElementById('dvp-m-txt').textContent = `Distance: ${dist.toFixed(2)} m (${ft} ft)`;
    } else {
      d.getElementById('dvp-m-txt').textContent = 'Point 1 placed — click second point';
    }
  });

  // ---- 4. Guided Architectural Voice Narration (EN Web Speech API)
  const scripts = {
    exterior: 'Welcome to Burj Al Waha in Dubai Hills. Notice the folded copper crown, bronze fins, travertine arrival podium, dancing fountain, and surrounding championship golf course.',
    reception: 'You are now in the main reception suite. Switch between Roman travertine, smoked walnut, or Calacatta marble live using the configurator.',
    kitchen: 'Welcome to the bespoke oak chef kitchen. Click the Sub-Zero fridge, ovens, fluted cabinets, or brass faucet to experience live interaction.',
    terrace: 'Step onto the cantilevered sky terrace. Drag the time-of-day dial to watch Dubai golden hour transform into twilight.',
    spa: 'Inside the monolithic travertine spa suite. Tap the brass faucets or rain shower to hear spatial water acoustics.',
    bedroom: 'Welcome to the corner master bedroom suite. Click the king bed to lie down facing the Dubai Hills skyline, or toggle Sleep mode.',
    cinema: 'Welcome to the private 4K home cinema with automated evening dimming and panoramic skyline views.'
  };
  const voiceBtn = d.getElementById('dvp-voice');
  let speaking = false;
  voiceBtn.onclick = () => {
    if (!('speechSynthesis' in window)) {
      toast('Voice narration is not supported in this browser');
      return;
    }
    if (speaking) {
      speechSynthesis.cancel();
      speaking = false;
      voiceBtn.classList.remove('active');
      return;
    }
    const room = window.DV && DV.state ? (DV.state.mode === 'exterior' ? 'exterior' : DV.state.room) : 'exterior';
    const utt = new SpeechSynthesisUtterance(scripts[room] || scripts.exterior);
    utt.lang = 'en-US';
    utt.rate = 0.96;
    utt.onend = utt.onerror = () => { speaking = false; voiceBtn.classList.remove('active'); };
    speechSynthesis.cancel();
    speaking = true;
    voiceBtn.classList.add('active');
    speechSynthesis.speak(utt);
  };

  // ---- 5. Deep-Link Share
  d.getElementById('dvp-share').onclick = async () => {
    const link = new URL(location.href);
    if (window.DV && DV.state && typeof DV.state.timeNorm === 'number') {
      const p = new URLSearchParams(link.hash.replace(/^#\/?/, ''));
      p.set('fl', String(DV.state.activeFloor || 40));
      p.set('room', DV.state.mode === 'exterior' ? 'exterior' : DV.state.room);
      p.set('t', DV.state.timeNorm.toFixed(2));
      link.hash = '/' + p.toString();
    }
    try {
      if (navigator.share) { await navigator.share({ title: 'Design View · Burj Al Waha', url: link.href }); return; }
      await navigator.clipboard.writeText(link.href);
      toast('View link copied');
    } catch (e) {
      if (e.name !== 'AbortError') prompt('Copy this link', link.href);
    }
  };

  // ---- 6. Shortcuts Help Dialog
  const help = d.createElement('dialog');
  help.id = 'dvp-helpbox';
  help.innerHTML =
    '<form method="dialog"><button class="x" aria-label="Close">×</button></form>' +
    '<h3>Tour Controls</h3><ul>' +
    '<li><kbd>W A S D</kbd> / <kbd>↑ ↓ ← →</kbd> — Walk freely indoors</li>' +
    '<li>Drag — Orbit tower or look around</li>' +
    '<li>Click floor or appliance — Walk or interact (<kbd>E</kbd>)</li>' +
    '<li>Mouse wheel — Optical zoom</li>' +
    '<li><kbd>H</kbd> — Clean presentation mode</li>' +
    '<li><kbd>?</kbd> — Toggle this guide</li></ul>';
  d.body.append(help);
  d.getElementById('dvp-help').onclick = () => help.showModal();
  addEventListener('keydown', e => {
    if (e.key === '?' && !/input|textarea/i.test(e.target.tagName)) help.open ? help.close() : help.showModal();
  });

  // ---- 7. Adaptive Quality FPS Guard (Syncs EffectComposer, MSAA target & VFB resolution cleanly!)
  let last = performance.now(), acc = 0, frames = 0, ratio = null, lowStreak = 0, highStreak = 0;
  const activeEngine = () => {
    const v = window.DV;
    if (!v || !v.state) return null;
    return v.state.mode === 'interior' ? v.interior3D : v.tower3D;
  };
  const applyRatio = r => {
    ratio = r;
    const eng = activeEngine();
    if (eng && eng.setAdaptiveDpr) eng.setAdaptiveDpr(r);
  };
  const tick = now => {
    acc += now - last; last = now; frames++;
    if (acc >= 1600) {
      const eng = activeEngine();
      if (eng && eng.qualityMode !== 'smooth') {
        const fps = frames * 1000 / acc;
        const maxR = Math.min(devicePixelRatio || 1, 1.5);
        if (ratio === null) ratio = eng.dpr || maxR;
        if (fps < 30 && ratio > 0.8) { lowStreak++; highStreak = 0; if (lowStreak >= 2) { applyRatio(Math.max(0.8, +(ratio - 0.2).toFixed(2))); lowStreak = 0; } }
        else if (fps > 55 && ratio < maxR) { highStreak++; lowStreak = 0; if (highStreak >= 3) { applyRatio(Math.min(maxR, +(ratio + 0.2).toFixed(2))); highStreak = 0; } }
        else { lowStreak = 0; highStreak = 0; }
      }
      acc = 0; frames = 0;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  }
})();
