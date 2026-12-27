// ============================================================================
// DESIGN VIEW — CORONA-GRADE 32-BIT FLOAT HDRI & PBR MATERIAL SUITE
// • Fast-optimized Linear FloatType HDR Equirectangular Maps (sun radiance up
//   to 46.0 for razor-crisp photographic reflections on glass, copper, cars & oak!)
// • High-clarity Sobel Normal & Roughness derivation from Corona 8K photos
// • Hand-troweled Venetian Limewash Plaster, Anisotropic Brushed Copper,
//   Beveled Basalt Cobblestone, 1024px Depth Curtain Wall & Lush Foliage Maps
// ============================================================================

import * as THREE from 'three';

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ============================================================================
// 1. TRUE 32-BIT FLOATING-POINT HDRI ENVIRONMENT GENERATOR (CORONA RADIANCE)
//    Optimized trig tables + blazing physical solar core + crisp horizon glints!
// ============================================================================
export function createCoronaHDRIEnvironment(renderer, timeNorm = 0.72, opts = {}) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const W = opts.width || 512;
  const H = opts.height || 256;
  const data = new Float32Array(W * H * 4);

  const sunsetW = THREE.MathUtils.smoothstep(timeNorm, 0.40, 0.72) * (1 - THREE.MathUtils.smoothstep(timeNorm, 0.76, 0.95));
  const nightW = THREE.MathUtils.smoothstep(timeNorm, 0.76, 0.96);

  // Align HDRI sun cleanly with hero 3/4 tower reflection angle so glass, copper & cars catch rich Corona reflections!
  const sunAz = (0.22 - timeNorm * 1.12) * Math.PI;
  const sunEl = Math.max(0.07, Math.sin((1.0 - Math.min(0.95, timeNorm)) * Math.PI * 0.88) * 0.56);
  const sx = Math.cos(sunAz) * Math.cos(sunEl);
  const sy = Math.sin(sunEl);
  const sz = Math.sin(sunAz) * Math.cos(sunEl);

  const rx2 = -sx * 0.85, ry2 = 0.28, rz2 = sz * 0.9;
  const r2Len = Math.hypot(rx2, ry2, rz2) || 1;
  const s2x = rx2 / r2Len, s2y = ry2 / r2Len, s2z = rz2 / r2Len;

  const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

  // Corona Physical Sky + Cumulus Cloud Radiance + Warm Golf/Travertine Ground Bounce
  const zenDay   = [0.16, 0.44, 1.38], horDay   = [1.85, 2.08, 2.38], gndDay   = [0.24, 0.28, 0.19];
  const zenDusk  = [0.14, 0.27, 0.72], midDusk  = [1.12, 0.78, 0.84], horDusk  = [3.45, 2.05, 1.18], gndDusk  = [0.16, 0.14, 0.10];
  const zenNight = [0.015, 0.034, 0.11], horNight = [0.13, 0.22, 0.45], gndNight = [0.03, 0.028, 0.025];

  const cosPhi = new Float32Array(W);
  const sinPhi = new Float32Array(W);
  const uArr = new Float32Array(W);
  const skylineProf = new Float32Array(W);
  for (let x = 0; x < W; x++) {
    const u = (x + 0.5) / W;
    const phi = (u - 0.5) * Math.PI * 2;
    uArr[x] = u;
    cosPhi[x] = Math.cos(phi);
    sinPhi[x] = Math.sin(phi);
    // Multi-frequency architectural Dubai skyline silhouette for authentic window reflections
    const h1 = Math.max(0, Math.sin(u * 47.0 + 0.4) * Math.cos(u * 19.0));
    const h2 = Math.pow(Math.max(0, Math.sin(u * 113.0)), 4.0) * 0.65;
    const spire = Math.exp(-Math.pow((u - 0.34) * 55.0, 2.0)) * 1.4;
    skylineProf[x] = 0.025 + h1 * 0.055 + h2 * 0.045 + spire * 0.11;
  }

  const sunVis = 1.0 - nightW * 0.95;
  const sunCol = mix3([1.0, 0.96, 0.88], [1.04, 0.68, 0.34], sunsetW);
  const rimCol = mix3([0.65, 0.84, 1.15], [0.55, 0.74, 1.22], Math.max(sunsetW, nightW));
  const cloudWarm = mix3([1.05, 1.03, 0.98], [1.28, 0.86, 0.56], sunsetW);

  for (let y = 0; y < H; y++) {
    const v = 1.0 - (y + 0.5) / H;
    const theta = (1.0 - v) * Math.PI;
    const sinT = Math.sin(theta);
    const dy = Math.cos(theta);

    let baseCol;
    if (dy >= 0) {
      const hPow = Math.pow(dy, 0.46);
      const cDay = mix3(horDay, zenDay, hPow);
      const cDusk = dy < 0.22
        ? mix3(horDusk, midDusk, dy / 0.22)
        : mix3(midDusk, zenDusk, Math.pow((dy - 0.22) / 0.78, 0.68));
      const cNight = mix3(horNight, zenNight, hPow);
      baseCol = mix3(mix3(cDay, cDusk, sunsetW), cNight, nightW);
    } else {
      const gPow = Math.pow(-dy, 0.48);
      const cDay = mix3([horDay[0] * 0.44, horDay[1] * 0.44, horDay[2] * 0.42], gndDay, gPow);
      const cDusk = mix3([horDusk[0] * 0.30, horDusk[1] * 0.29, horDusk[2] * 0.28], gndDusk, gPow);
      const cNight = mix3([horNight[0] * 0.36, horNight[1] * 0.36, horNight[2] * 0.36], gndNight, gPow);
      baseCol = mix3(mix3(cDay, cDusk, sunsetW), cNight, nightW);
    }

    const cloudElevMask = dy > 0.06 && dy < 0.68 ? Math.sin(((dy - 0.06) / 0.62) * Math.PI) : 0;

    for (let x = 0; x < W; x++) {
      const dx = sinT * cosPhi[x];
      const dz = sinT * sinPhi[x];
      const u = uArr[x];

      let r = baseCol[0];
      let g = baseCol[1];
      let b = baseCol[2];

      // Sculpted Cumulus Cloud Radiance Lobes inside HDRI (reflects real clouds on glass & car roofs!)
      if (cloudElevMask > 0.01) {
        const cWave = Math.sin(u * 18.84 + dy * 7.5) * 0.5 + Math.cos(u * 37.7 - dy * 11.2) * 0.32 + Math.sin(u * 75.4 + 1.3) * 0.18;
        const cPuff = Math.max(0, cWave) * cloudElevMask * (1.0 - nightW * 0.78);
        if (cPuff > 0.02) {
          r = r * (1.0 - cPuff * 0.35) + cloudWarm[0] * cPuff * 1.15;
          g = g * (1.0 - cPuff * 0.35) + cloudWarm[1] * cPuff * 1.10;
          b = b * (1.0 - cPuff * 0.35) + cloudWarm[2] * cPuff * 1.05;
        }
      }

      // Corona Physical Solar Core (peaking at smooth ~26.0 radiance to eliminate 1px specular aliasing!)
      const sunDot = Math.max(0, dx * sx + dy * sy + dz * sz);
      if (sunDot > 0.18) {
        const mie = Math.pow(sunDot, 9.0) * 2.3 * sunVis;
        const inner = Math.pow(sunDot, 58.0) * 8.2 * sunVis;
        const core = Math.pow(sunDot, 240.0) * 18.5 * sunVis;
        const sTot = mie + inner + core;
        r += sunCol[0] * sTot;
        g += sunCol[1] * sTot;
        b += sunCol[2] * sTot;
      }

      // Cool azure-cobalt opposing sky softbox for sculpted bronze & chamfered edge contrast
      const skyDot = Math.max(0, dx * s2x + dy * s2y + dz * s2z);
      if (skyDot > 0.40) {
        const skyRim = Math.pow(skyDot, 10.0) * (1.28 - nightW * 0.65);
        r += rimCol[0] * skyRim;
        g += rimCol[1] * skyRim;
        b += rimCol[2] * skyRim;
      }

      // Realistic architectural skyline silhouette & warm twilight window glints at horizon
      const skH = skylineProf[x];
      if (dy > -0.02 && dy < skH) {
        const sil = 0.32 + 0.45 * (dy / skH);
        r *= sil; g *= sil; b *= sil * 1.08;
        const winGrid = Math.max(0, Math.sin(u * 380.0) * Math.sin(dy * 420.0));
        if (winGrid > 0.42) {
          const boost = (nightW * 2.2 + sunsetW * 0.95 + 0.12) * winGrid;
          r += boost * 1.15;
          g += boost * 0.80;
          b += boost * 0.44;
        }
      }

      const idx = (y * W + x) * 4;
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = 1.0;
    }
  }

  const hdrTex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.FloatType);
  hdrTex.mapping = THREE.EquirectangularReflectionMapping;
  hdrTex.colorSpace = THREE.LinearSRGBColorSpace;
  hdrTex.magFilter = THREE.LinearFilter;
  hdrTex.minFilter = THREE.LinearFilter;
  hdrTex.needsUpdate = true;

  const envRT = pmrem.fromEquirectangular(hdrTex);
  hdrTex.dispose();
  pmrem.dispose();
  return envRT.texture;
}

// ============================================================================
// 2. CORONA INTERIOR STUDIO SOFTBOX HDRI (Panoramic Sun Window + Cove Light!)
//    Delivers authentic rectangular window & blazing sun reflections across
//    oak planks, travertine islands, brass faucets, leather stools & glass!
// ============================================================================
export function createInteriorCoronaHDRI(renderer, timeNorm = 0.72) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const W = 256, H = 128;
  const data = new Float32Array(W * H * 4);
  const nightW = THREE.MathUtils.smoothstep(timeNorm, 0.76, 0.96);
  const sunsetW = THREE.MathUtils.smoothstep(timeNorm, 0.42, 0.72) * (1 - nightW);

  // Sun portal direction streaming through panoramic -Z/+X oceanfront windows
  const sx = 0.42, sy = THREE.MathUtils.lerp(0.36, 0.14, sunsetW), sz = -0.88;
  const sLen = Math.hypot(sx, sy, sz);
  const sunX = sx / sLen, sunY = sy / sLen, sunZ = sz / sLen;

  for (let y = 0; y < H; y++) {
    const theta = ((y + 0.5) / H) * Math.PI;
    const sinT = Math.sin(theta), dy = Math.cos(theta);
    for (let x = 0; x < W; x++) {
      const phi = ((x + 0.5) / W - 0.5) * Math.PI * 2;
      const dx = sinT * Math.cos(phi), dz = sinT * Math.sin(phi);

      // Deep warm plastered room bounce base (calibrated for rich Corona interior shadow depth!)
      let r = 0.085, g = 0.070, b = 0.056;

      // Soft warm overhead ceiling cove bounce (NEVER blows out mirrors or marble!)
      if (dy > 0.42) {
        const cov = Math.pow((dy - 0.42) / 0.58, 1.5) * (0.68 + nightW * 0.45);
        r += cov * 1.15; g += cov * 0.86; b += cov * 0.58;
      } else if (dy < -0.15) {
        r = 0.055; g = 0.042; b = 0.030;
      }

      // Panoramic Oceanfront Window Portal (-Z) — balanced HDR softbox for crisp satin oak & brass reflections without white blowout!
      if (dz < -0.24 && dy > -0.16 && dy < 0.58) {
        const horizFade = smoothstepJS(-0.24, -0.60, dz);
        const vertFade = smoothstepJS(-0.16, 0.04, dy) * smoothstepJS(0.58, 0.34, dy);
        const win = horizFade * vertFade * (1.0 - nightW * 0.84);
        const wR = THREE.MathUtils.lerp(1.45, 1.92, sunsetW);
        const wG = THREE.MathUtils.lerp(1.55, 1.32, sunsetW);
        const wB = THREE.MathUtils.lerp(1.85, 0.86, sunsetW);
        r += win * wR; g += win * wG; b += win * wB;
      }

      // East Panoramic Kitchen Window Portal (+X)
      if (dx > 0.32 && dy > -0.14 && dy < 0.54) {
        const win2 = smoothstepJS(0.32, 0.66, dx) * smoothstepJS(-0.14, 0.05, dy) * smoothstepJS(0.54, 0.32, dy) * (1.0 - nightW * 0.82);
        r += win2 * THREE.MathUtils.lerp(1.15, 1.48, sunsetW);
        g += win2 * THREE.MathUtils.lerp(1.25, 1.05, sunsetW);
        b += win2 * THREE.MathUtils.lerp(1.48, 0.72, sunsetW);
      }

      // Focused HDR Solar Specular Core right outside the panoramic glass (crisp glint on brass & oak without clipping!)
      const sDot = Math.max(0, dx * sunX + dy * sunY + dz * sunZ);
      if (sDot > 0.65) {
        const sunVis = 1.0 - nightW * 0.94;
        const sunGlint = (Math.pow(sDot, 28.0) * 1.1 + Math.pow(sDot, 220.0) * 6.5) * sunVis;
        r += sunGlint * 1.05;
        g += sunGlint * THREE.MathUtils.lerp(0.95, 0.72, sunsetW);
        b += sunGlint * THREE.MathUtils.lerp(0.84, 0.40, sunsetW);
      }

      // Warm linear fireplace bounce on West wall (-X)
      if (dx < -0.48 && Math.abs(dy + 0.05) < 0.30) {
        const fp = Math.pow((-dx - 0.48) / 0.52, 2.0) * (0.75 + nightW * 0.65);
        r += fp * 1.65; g += fp * 0.78; b += fp * 0.28;
      }

      // Subtle cool twilight sapphire ambient reflection at night
      if (nightW > 0.1 && dz < -0.3 && dy > 0.0) {
        const nSky = (-dz - 0.3) * nightW * 0.95;
        r += nSky * 0.18; g += nSky * 0.38; b += nSky * 0.85;
      }

      const idx = (y * W + x) * 4;
      data[idx] = r; data[idx + 1] = g; data[idx + 2] = b; data[idx + 3] = 1.0;
    }
  }

  const hdrTex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.FloatType);
  hdrTex.mapping = THREE.EquirectangularReflectionMapping;
  hdrTex.colorSpace = THREE.LinearSRGBColorSpace;
  hdrTex.magFilter = THREE.LinearFilter;
  hdrTex.minFilter = THREE.LinearFilter;
  hdrTex.needsUpdate = true;

  const envRT = pmrem.fromEquirectangular(hdrTex);
  hdrTex.dispose();
  pmrem.dispose();
  return envRT.texture;
}

function smoothstepJS(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

// ============================================================================
// 3. PIXEL-ACCURATE SOBEL NORMAL & ROUGHNESS DERIVATION FROM CORONA 8K PHOTOS
// ============================================================================
export function deriveCoronaPBRMaps(image, {
  strength = 2.0,
  roughMin = 0.18,
  roughMax = 0.74,
  invertRoughness = true,
  repeat = [1, 1],
  rotation = 0,
  anisotropy = 8
} = {}) {
  const size = 512;
  const srcCan = document.createElement('canvas');
  srcCan.width = srcCan.height = size;
  const sCtx = srcCan.getContext('2d');
  sCtx.drawImage(image, 0, 0, size, size);
  const src = sCtx.getImageData(0, 0, size, size).data;

  const lum = new Float32Array(size * size);
  let mean = 0;
  for (let i = 0; i < size * size; i++) {
    const p = i * 4;
    const v = (src[p] * 0.299 + src[p + 1] * 0.587 + src[p + 2] * 0.114) / 255;
    lum[i] = v;
    mean += v;
  }
  mean /= (size * size);

  const nCan = document.createElement('canvas'); nCan.width = nCan.height = size;
  const nCtx = nCan.getContext('2d');
  const nImg = nCtx.createImageData(size, size);
  const nd = nImg.data;

  const rCan = document.createElement('canvas'); rCan.width = rCan.height = size;
  const rCtx = rCan.getContext('2d');
  const rImg = rCtx.createImageData(size, size);
  const rd = rImg.data;

  const mask = size - 1;
  const at = (x, y) => lum[(y & mask) * size + (x & mask)];

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = at(x - 1, y - 1), t = at(x, y - 1), tr = at(x + 1, y - 1);
      const l = at(x - 1, y), c = at(x, y), r = at(x + 1, y);
      const bl = at(x - 1, y + 1), b = at(x, y + 1), br = at(x + 1, y + 1);

      const gx = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const gy = (bl + 2 * b + br) - (tl + 2 * t + tr);
      let nx = -gx * strength;
      let ny = -gy * strength;
      const invLen = 1.0 / (Math.sqrt(nx * nx + ny * ny + 1.0) || 1.0);
      nx *= invLen; ny *= invLen; const nz = invLen;

      const idx = (y * size + x) << 2;
      nd[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      nd[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      nd[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      nd[idx + 3] = 255;

      // High-contrast tactile roughness: dark seams/pores -> matte; polished flats/veins -> satin sheen
      const edgeRough = Math.min(1, Math.sqrt(gx * gx + gy * gy) * 1.8);
      const stretched = THREE.MathUtils.clamp(0.5 + (c - mean) * 1.85, 0, 1);
      const base = invertRoughness ? (1.0 - stretched) : stretched;
      const rv = THREE.MathUtils.clamp(roughMin + (base * 0.62 + edgeRough * 0.38) * (roughMax - roughMin), 0.06, 0.98);
      const rb = Math.round(rv * 255);
      rd[idx] = rd[idx + 1] = rd[idx + 2] = rb;
      rd[idx + 3] = 255;
    }
  }
  nCtx.putImageData(nImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const setup = (can) => {
    const tex = new THREE.CanvasTexture(can);
    tex.wrapS = tex.wrapT = THREE.MirroredRepeatWrapping;
    tex.repeat.set(repeat[0], repeat[1]);
    tex.rotation = rotation;
    tex.anisotropy = anisotropy;
    return tex;
  };
  return { normalMap: setup(nCan), roughnessMap: setup(rCan) };
}

// ============================================================================
// 4. HAND-TROWELED ARCHITECTURAL LIMEWASH PLASTER (Refined Matte Corona Finish!)
// ============================================================================
export function createVenetianPlasterMaps() {
  const size = 512;
  const rng = mulberry32(604);

  const aCan = document.createElement('canvas'); aCan.width = aCan.height = size;
  const aCtx = aCan.getContext('2d');
  aCtx.fillStyle = '#EFE7DB';
  aCtx.fillRect(0, 0, size, size);

  const rCan = document.createElement('canvas'); rCan.width = rCan.height = size;
  const rCtx = rCan.getContext('2d');
  rCtx.fillStyle = '#D8D8D8';
  rCtx.fillRect(0, 0, size, size);

  // Subtle wide architectural lime-plaster trowel washes (zero muddy blotches or polka-dot ceilings!)
  for (let i = 0; i < 140; i++) {
    const x = rng() * size, y = rng() * size;
    const rx = 54 + rng() * 96;
    const ry = 22 + rng() * 44;
    const ang = (rng() - 0.5) * 0.45;
    const bright = rng() > 0.48;
    aCtx.save();
    aCtx.translate(x, y);
    aCtx.rotate(ang);
    aCtx.scale(1, ry / rx);
    const g = aCtx.createRadialGradient(0, 0, 4, 0, 0, rx);
    g.addColorStop(0, bright ? 'rgba(255,251,244,0.045)' : 'rgba(196,184,168,0.042)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    aCtx.fillStyle = g;
    aCtx.fillRect(-rx, -rx, rx * 2, rx * 2);
    aCtx.restore();

    rCtx.save();
    rCtx.translate(x, y);
    rCtx.rotate(ang);
    rCtx.scale(1, ry / rx);
    const rg = rCtx.createRadialGradient(0, 0, 4, 0, 0, rx);
    rg.addColorStop(0, bright ? 'rgba(202,202,202,0.10)' : 'rgba(232,232,232,0.10)');
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    rCtx.fillStyle = rg;
    rCtx.fillRect(-rx, -rx, rx * 2, rx * 2);
    rCtx.restore();
  }
  // Delicate fine mineral lime grain
  for (let i = 0; i < 9000; i++) {
    const v = 226 + Math.floor(rng() * 24);
    aCtx.fillStyle = `rgba(${v},${v - 7},${v - 16},0.16)`;
    aCtx.fillRect(rng() * size, rng() * size, 1.5, 1.5);
  }

  const nCan = document.createElement('canvas'); nCan.width = nCan.height = size;
  const nCtx = nCan.getContext('2d');
  const nImg = nCtx.createImageData(size, size);
  const src = aCtx.getImageData(0, 0, size, size).data;
  const nd = nImg.data;
  const mask = size - 1;
  const at = (x, y) => src[(((y & mask) * size + (x & mask)) << 2)] / 255;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const gx = (at(x + 1, y) - at(x - 1, y)) * 0.85;
      const gy = (at(x, y + 1) - at(x, y - 1)) * 0.85;
      const idx = (y * size + x) << 2;
      nd[idx] = Math.round((-gx * 0.5 + 0.5) * 255);
      nd[idx + 1] = Math.round((-gy * 0.5 + 0.5) * 255);
      nd[idx + 2] = 250;
      nd[idx + 3] = 255;
    }
  }
  nCtx.putImageData(nImg, 0, 0);

  const mk = (can, srgb) => {
    const t = new THREE.CanvasTexture(can);
    t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping;
    t.repeat.set(2.2, 1.6);
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { map: mk(aCan, true), normalMap: mk(nCan, false), roughnessMap: mk(rCan, false) };
}

// ============================================================================
// 5. BOTANICAL OLIVE / GHAF LEAF-CLUSTER ALPHA ATLAS (CRISP SUNLIT FOLIAGE)
// ============================================================================
export function createOliveFoliageClusterTexture() {
  const size = 512;
  const rng = mulberry32(808);
  const c = document.createElement('canvas'); c.width = c.height = size;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  ctx.strokeStyle = '#483929';
  ctx.lineCap = 'round';
  for (let b = 0; b < 11; b++) {
    const ang = -Math.PI * 0.90 + (b / 10) * Math.PI * 0.80 + (rng() - 0.5) * 0.16;
    const len = 115 + rng() * 145;
    const cx = size * 0.5, cy = size * 0.54;
    ctx.lineWidth = 3.2 + rng() * 2.4;
    ctx.beginPath();
    ctx.moveTo(cx, cy + 52);
    ctx.quadraticCurveTo(cx + Math.cos(ang) * len * 0.5, cy + Math.sin(ang) * len * 0.4, cx + Math.cos(ang) * len, cy + Math.sin(ang) * len);
    ctx.stroke();
  }

  // 520 crisp overlapping Mediterranean olive leaves with rich inner AO & warm sunlit tips
  for (let i = 0; i < 520; i++) {
    const a = rng() * Math.PI * 2;
    const rad = Math.pow(rng(), 0.56) * (size * 0.42);
    const lx = size * 0.5 + Math.cos(a) * rad;
    const ly = size * 0.5 + Math.sin(a) * rad * 0.92;
    const rot = a + (rng() - 0.5) * 1.3;
    const lw = 16 + rng() * 18;
    const lh = 6 + rng() * 6;

    const outer = rad / (size * 0.42);
    const topBias = 1.0 - (ly / size);
    const shade = 0.44 + outer * 0.34 + topBias * 0.32 + (rng() - 0.5) * 0.16;
    const r = Math.min(255, Math.round(76 * shade + topBias * 14));
    const g = Math.min(255, Math.round(108 * shade + outer * 10));
    const b = Math.min(255, Math.round(52 * shade));

    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(rot);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.beginPath();
    ctx.ellipse(0, 0, lw * 0.5, lh * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `rgba(${Math.min(255, r + 38)},${Math.min(255, g + 42)},${Math.min(255, b + 20)},0.60)`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-lw * 0.38, 0);
    ctx.lineTo(lw * 0.38, 0);
    ctx.stroke();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// ============================================================================
// 6. INTERIOR CORONA TEXTURES (Bouclé Fabric, Hand-Knotted Wool Rug, Copper)
// ============================================================================
export function createBoucleFabricMaps() {
  const size = 512;
  const rng = mulberry32(412);
  const aCan = document.createElement('canvas'); aCan.width = aCan.height = size;
  const aCtx = aCan.getContext('2d');
  aCtx.fillStyle = '#EFE7DB';
  aCtx.fillRect(0, 0, size, size);

  const nCan = document.createElement('canvas'); nCan.width = nCan.height = size;
  const nCtx = nCan.getContext('2d');
  nCtx.fillStyle = '#8080FF';
  nCtx.fillRect(0, 0, size, size);

  // Subtle woven warp/weft linen-bouclé yarn understructure
  for (let y = 0; y < size; y += 4) {
    const v = 224 + Math.floor(rng() * 18);
    aCtx.fillStyle = `rgba(${v},${v - 8},${v - 18},0.35)`;
    aCtx.fillRect(0, y, size, 1.5);
  }
  for (let x = 0; x < size; x += 4) {
    const v = 218 + Math.floor(rng() * 20);
    aCtx.fillStyle = `rgba(${v},${v - 8},${v - 18},0.28)`;
    aCtx.fillRect(x, 0, 1.5, size);
  }

  // Fine tactile knotted wool bouclé loops with warm highlights & micro-crevices
  for (let i = 0; i < 32000; i++) {
    const x = rng() * size, y = rng() * size, r = 0.9 + rng() * 1.9;
    const v = 198 + Math.floor(rng() * 52);
    aCtx.fillStyle = `rgb(${v},${v - 8},${v - 18})`;
    aCtx.beginPath(); aCtx.arc(x, y, r, 0, Math.PI * 2); aCtx.fill();

    const nx = 92 + Math.floor(rng() * 72), ny = 92 + Math.floor(rng() * 72);
    nCtx.fillStyle = `rgb(${nx},${ny},240)`;
    nCtx.beginPath(); nCtx.arc(x, y, r, 0, Math.PI * 2); nCtx.fill();
  }
  const map = new THREE.CanvasTexture(aCan);
  map.wrapS = map.wrapT = THREE.RepeatWrapping; map.repeat.set(8, 8); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const normalMap = new THREE.CanvasTexture(nCan);
  normalMap.wrapS = normalMap.wrapT = THREE.RepeatWrapping; normalMap.repeat.set(8, 8); normalMap.anisotropy = 8;
  return { map, normalMap };
}

export function createWovenRugMaps() {
  const size = 512;
  const rng = mulberry32(519);
  const aCan = document.createElement('canvas'); aCan.width = aCan.height = size;
  const aCtx = aCan.getContext('2d');
  aCtx.fillStyle = '#DED3C2';
  aCtx.fillRect(0, 0, size, size);

  const nCan = document.createElement('canvas'); nCan.width = nCan.height = size;
  const nCtx = nCan.getContext('2d');
  nCtx.fillStyle = '#8080FF';
  nCtx.fillRect(0, 0, size, size);

  // Hand-loomed speckled oatmeal & warm greige wool bouclé rug (matches architectural reel!)
  const step = 6;
  for (let y = 0; y < size; y += step) {
    const rowVar = (rng() - 0.5) * 14;
    for (let x = 0; x < size; x += step) {
      const alt = ((x / step) + (y / step)) % 2 === 0;
      const fleck = rng();
      let base = 204 + rowVar + Math.floor(rng() * 28) + (alt ? 7 : -7);
      if (fleck < 0.08) base -= 42; // subtle organic dark wool speckle
      else if (fleck > 0.88) base += 18; // soft cream slub highlight
      base = Math.max(124, Math.min(246, Math.round(base)));
      aCtx.fillStyle = `rgb(${base},${base - 9},${base - 20})`;
      aCtx.fillRect(x + 0.6, y + 0.6, step - 1.2, step - 1.2);
      aCtx.fillStyle = 'rgba(132,118,98,0.16)';
      aCtx.fillRect(x, y, step, 0.8);

      nCtx.fillStyle = alt ? 'rgb(154,118,236)' : 'rgb(102,148,236)';
      nCtx.fillRect(x + 0.6, y + 0.6, step - 1.2, step - 1.2);
    }
  }
  const map = new THREE.CanvasTexture(aCan);
  map.wrapS = map.wrapT = THREE.RepeatWrapping; map.repeat.set(0.72, 0.72); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const normalMap = new THREE.CanvasTexture(nCan);
  normalMap.wrapS = normalMap.wrapT = THREE.RepeatWrapping; normalMap.repeat.set(0.72, 0.72); normalMap.anisotropy = 8;
  return { map, normalMap };
}

export function createBrushedCopperMaps() {
  const size = 512;
  const rng = mulberry32(901);

  const aCan = document.createElement('canvas'); aCan.width = aCan.height = size;
  const aCtx = aCan.getContext('2d');
  const grad = aCtx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0.0, '#BD7E56');
  grad.addColorStop(0.5, '#A26440');
  grad.addColorStop(1.0, '#844D2F');
  aCtx.fillStyle = grad;
  aCtx.fillRect(0, 0, size, size);

  const rCan = document.createElement('canvas'); rCan.width = rCan.height = size;
  const rCtx = rCan.getContext('2d');
  rCtx.fillStyle = '#3C3C3C';
  rCtx.fillRect(0, 0, size, size);

  const nCan = document.createElement('canvas'); nCan.width = nCan.height = size;
  const nCtx = nCan.getContext('2d');
  nCtx.fillStyle = '#8080FF';
  nCtx.fillRect(0, 0, size, size);

  // Fine architectural vertical brushed metal micro-streaks
  for (let i = 0; i < 2400; i++) {
    const x = rng() * size, y = rng() * size, len = 36 + rng() * 150;
    const bright = rng() > 0.48;
    aCtx.fillStyle = bright ? `rgba(252,210,168,${0.04 + rng() * 0.06})` : `rgba(38,18,10,${0.05 + rng() * 0.07})`;
    aCtx.fillRect(x, y, 1 + rng() * 1.2, len);

    const rv = bright ? 34 + Math.floor(rng() * 34) : 64 + Math.floor(rng() * 48);
    rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rCtx.fillRect(x, y, 1.3, len);

    const nx = bright ? 148 : 108;
    nCtx.fillStyle = `rgba(${nx},128,248,0.45)`;
    nCtx.fillRect(x, y, 1.4, len);
  }
  // Crisp beveled architectural cassette panel seams
  aCtx.strokeStyle = 'rgba(32,16,8,0.34)';
  aCtx.lineWidth = 2;
  rCtx.strokeStyle = '#9E9E9E';
  rCtx.lineWidth = 2;
  nCtx.strokeStyle = 'rgb(64,128,236)';
  nCtx.lineWidth = 2;
  for (let p = 128; p < size; p += 128) {
    aCtx.beginPath(); aCtx.moveTo(p, 0); aCtx.lineTo(p, size); aCtx.stroke();
    aCtx.beginPath(); aCtx.moveTo(0, p); aCtx.lineTo(size, p); aCtx.stroke();
    rCtx.beginPath(); rCtx.moveTo(p, 0); rCtx.lineTo(p, size); rCtx.stroke();
    rCtx.beginPath(); rCtx.moveTo(0, p); rCtx.lineTo(size, p); rCtx.stroke();
    nCtx.beginPath(); nCtx.moveTo(p, 0); nCtx.lineTo(p, size); nCtx.stroke();
    nCtx.beginPath(); nCtx.moveTo(0, p); nCtx.lineTo(size, p); nCtx.stroke();
  }

  const mk = (can, srgb) => {
    const t = new THREE.CanvasTexture(can);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { map: mk(aCan, true), roughnessMap: mk(rCan, false), normalMap: mk(nCan, false) };
}

export function createArchitecturalCurtainWallMaps() {
  const w = 1024, h = 512;
  const rng = mulberry32(202607);

  const alb = document.createElement('canvas'); alb.width = w; alb.height = h;
  const aCtx = alb.getContext('2d');
  const emi = document.createElement('canvas'); emi.width = w; emi.height = h;
  const eCtx = emi.getContext('2d');
  const rgh = document.createElement('canvas'); rgh.width = w; rgh.height = h;
  const rCtx = rgh.getContext('2d');
  const nrm = document.createElement('canvas'); nrm.width = w; nrm.height = h;
  const nCtx = nrm.getContext('2d');

  aCtx.fillStyle = '#24201C'; aCtx.fillRect(0, 0, w, h);
  eCtx.fillStyle = '#000000'; eCtx.fillRect(0, 0, w, h);
  rCtx.fillStyle = '#090909'; rCtx.fillRect(0, 0, w, h); // razor-mirror Low-E architectural glass!
  nCtx.fillStyle = '#8080FF'; nCtx.fillRect(0, 0, w, h);

  const rows = 4, cols = 12, cw = w / cols, rh = h / rows;

  for (let r = 0; r < rows; r++) {
    const y0 = r * rh;
    for (let c = 0; c < cols; c++) {
      const x0 = c * cw;
      const roll = rng();
      const lit = roll > 0.44;
      const warmTone = rng();

      if (lit) {
        const lum = 0.58 + rng() * 0.42;
        const gA = aCtx.createLinearGradient(x0, y0 + 6, x0, y0 + rh - 6);
        gA.addColorStop(0.00, warmTone > 0.28 ? '#FFE9BF' : '#F4E8D4');
        gA.addColorStop(0.24, warmTone > 0.28 ? '#D49A58' : '#B89B7A');
        gA.addColorStop(0.68, '#46301E');
        gA.addColorStop(1.00, '#18110C');
        aCtx.fillStyle = gA;
        aCtx.fillRect(x0 + 3, y0 + 4, cw - 6, rh - 8);

        const gE = eCtx.createRadialGradient(x0 + cw * 0.5, y0 + rh * 0.22, 4, x0 + cw * 0.5, y0 + rh * 0.48, cw * 0.80);
        gE.addColorStop(0.0, `rgba(255, 230, 174, ${lum})`);
        gE.addColorStop(0.45, `rgba(224, 152, 74, ${lum * 0.56})`);
        gE.addColorStop(1.0, 'rgba(72, 42, 18, 0.04)');
        eCtx.fillStyle = gE;
        eCtx.fillRect(x0 + 3, y0 + 4, cw - 6, rh - 8);

        // Recessed ceiling cove light strip + crisp architectural downlight spots
        eCtx.fillStyle = `rgba(255, 245, 218, ${0.72 * lum})`;
        eCtx.fillRect(x0 + 8, y0 + 8, cw - 16, 4);
        for (let d = 0; d < 2; d++) {
          const dx = x0 + cw * (0.3 + d * 0.4);
          const sp = eCtx.createRadialGradient(dx, y0 + 18, 1, dx, y0 + 18, 14);
          sp.addColorStop(0, `rgba(255,244,218,${0.85 * lum})`);
          sp.addColorStop(1, 'rgba(255,220,160,0)');
          eCtx.fillStyle = sp;
          eCtx.fillRect(dx - 14, y0 + 4, 28, 28);
        }

        // Interior living room sofa/console silhouette for depth
        aCtx.fillStyle = 'rgba(22, 16, 12, 0.72)';
        eCtx.fillStyle = 'rgba(0, 0, 0, 0.78)';
        const fw = cw * (0.36 + rng() * 0.30), fh = rh * (0.20 + rng() * 0.14);
        const fx = x0 + (cw - fw) * (0.2 + rng() * 0.6);
        aCtx.fillRect(fx, y0 + rh - fh - 4, fw, fh);
        eCtx.fillRect(fx, y0 + rh - fh - 4, fw, fh);

        if (rng() > 0.35) {
          const drW = 10 + rng() * 14;
          const drX = rng() > 0.5 ? x0 + 4 : x0 + cw - 4 - drW;
          aCtx.fillStyle = 'rgba(232, 212, 184, 0.36)';
          aCtx.fillRect(drX, y0 + 5, drW, rh - 10);
          eCtx.fillStyle = 'rgba(0, 0, 0, 0.38)';
          eCtx.fillRect(drX, y0 + 5, drW, rh - 10);
        }
      } else {
        // Reflective champagne-slate unlit glass bay with crisp subtle sky bounce gradient
        const gU = aCtx.createLinearGradient(x0, y0, x0, y0 + rh);
        gU.addColorStop(0.0, '#6A7B94');
        gU.addColorStop(0.45, '#5E5650');
        gU.addColorStop(1.0, '#221C18');
        aCtx.fillStyle = gU;
        aCtx.fillRect(x0 + 3, y0 + 4, cw - 6, rh - 8);
        eCtx.fillStyle = 'rgba(72, 54, 36, 0.04)';
        eCtx.fillRect(x0 + 3, y0 + 4, cw - 6, rh - 8);
      }

      // Subtle architectural pane micro-waviness in glass normal (gives hyper-real curved sun distortion!)
      const tiltX = 124 + Math.floor(rng() * 9);
      const tiltY = 124 + Math.floor(rng() * 9);
      nCtx.fillStyle = `rgb(${tiltX},${tiltY},254)`;
      nCtx.fillRect(x0 + 4, y0 + 5, cw - 8, rh - 10);

      // Dark anodized bronze structural mullions + beveled specular edge
      aCtx.fillStyle = '#2E1F15';
      aCtx.fillRect(x0, y0, 3.6, rh);
      aCtx.fillRect(x0 + cw - 2.4, y0, 2.4, rh);
      aCtx.fillRect(x0, y0, cw, 4.2);
      aCtx.fillRect(x0, y0 + rh - 4.2, cw, 4.2);
      aCtx.fillStyle = 'rgba(218, 174, 132, 0.24)';
      aCtx.fillRect(x0 + 3.6, y0 + 4, 1.0, rh - 8);

      eCtx.fillStyle = '#000000';
      eCtx.fillRect(x0, y0, 3.6, rh);
      eCtx.fillRect(x0 + cw - 2.4, y0, 2.4, rh);
      eCtx.fillRect(x0, y0, cw, 4.2);
      eCtx.fillRect(x0, y0 + rh - 4.2, cw, 4.2);

      rCtx.fillStyle = '#8C8C8C';
      rCtx.fillRect(x0, y0, 3.6, rh);
      rCtx.fillRect(x0, y0, cw, 4.2);

      // Raised mullion bevel in normal map
      nCtx.fillStyle = 'rgb(192,128,236)';
      nCtx.fillRect(x0 + 3, y0, 2, rh);
      nCtx.fillStyle = 'rgb(64,128,236)';
      nCtx.fillRect(x0 + cw - 3, y0, 2, rh);
      nCtx.fillStyle = 'rgb(128,192,236)';
      nCtx.fillRect(x0, y0 + 3, cw, 2);
    }
  }

  const mk = (canvas, srgb = true) => {
    const t = new THREE.CanvasTexture(canvas);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 16;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return {
    map: mk(alb, true),
    emissiveMap: mk(emi, true),
    roughnessMap: mk(rgh, false),
    normalMap: mk(nrm, false)
  };
}

export function createTravertineAshlarMaps() {
  const size = 512;
  const rng = mulberry32(314);
  const c = document.createElement('canvas'); c.width = c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#DDD2C0';
  ctx.fillRect(0, 0, size, size);

  const rows = 8, rh = size / rows;
  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * 64;
    for (let x = -64; x < size; x += 128) {
      const shade = 210 + Math.floor(rng() * 20);
      ctx.fillStyle = `rgb(${shade}, ${shade - 10}, ${shade - 26})`;
      ctx.fillRect(x + offset + 1.5, r * rh + 1.5, 125, rh - 3);
      for (let v = 0; v < 7; v++) {
        const vy = r * rh + 5 + rng() * (rh - 10);
        ctx.fillStyle = rng() > 0.5 ? 'rgba(142,126,102,0.20)' : 'rgba(255,248,238,0.24)';
        ctx.fillRect(x + offset + 3, vy, 122, 1.2 + rng() * 2.4);
      }
    }
    ctx.fillStyle = 'rgba(72, 60, 46, 0.44)';
    ctx.fillRect(0, r * rh, size, 1.8);
  }
  const map = new THREE.CanvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping; map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  return map;
}

export function createCobblestoneMaps() {
  const size = 512;
  const rng = mulberry32(771);
  const c = document.createElement('canvas'); c.width = c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#181A1E';
  ctx.fillRect(0, 0, size, size);

  const rCan = document.createElement('canvas'); rCan.width = rCan.height = size;
  const rCtx = rCan.getContext('2d');
  rCtx.fillStyle = '#E8E8E8'; // matte dark grout joints
  rCtx.fillRect(0, 0, size, size);

  const nCan = document.createElement('canvas'); nCan.width = nCan.height = size;
  const nCtx = nCan.getContext('2d');
  nCtx.fillStyle = '#8080FF';
  nCtx.fillRect(0, 0, size, size);

  const rows = 26, cols = 16, pw = size / cols, ph = size / rows;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * (pw * 0.5);
    for (let col = -1; col <= cols; col++) {
      const px = col * pw + off, py = r * ph;
      const v = 46 + Math.floor(rng() * 28);
      ctx.fillStyle = `rgb(${v + Math.floor(rng() * 6)}, ${v + 2}, ${v + 4})`;
      ctx.fillRect(px + 1.3, py + 1.3, pw - 2.6, ph - 2.6);

      // Honed satin basalt paver tops catch dusk golden reflections!
      const rv = 72 + Math.floor(rng() * 54);
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.fillRect(px + 1.5, py + 1.5, pw - 3.0, ph - 3.0);

      // Crisp stone bevel normals
      nCtx.fillStyle = 'rgb(128,176,240)'; nCtx.fillRect(px + 1, py + 1, pw - 2, 2);
      nCtx.fillStyle = 'rgb(128,80,240)';  nCtx.fillRect(px + 1, py + ph - 3, pw - 2, 2);
      nCtx.fillStyle = 'rgb(176,128,240)'; nCtx.fillRect(px + 1, py + 1, 2, ph - 2);
      nCtx.fillStyle = 'rgb(80,128,240)';  nCtx.fillRect(px + pw - 3, py + 1, 2, ph - 2);
    }
  }
  const mk = (can, srgb) => {
    const t = new THREE.CanvasTexture(can);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(10, 10);
    t.anisotropy = 16;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { map: mk(c, true), roughnessMap: mk(rCan, false), normalMap: mk(nCan, false) };
}

export function createCobblestoneTexture() {
  return createCobblestoneMaps().map;
}

export function createGolfTurfTexture() {
  const size = 512;
  const rng = mulberry32(552);
  const c = document.createElement('canvas'); c.width = c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#3B5428';
  ctx.fillRect(0, 0, size, size);

  // Subtle championship golf fairway mowing stripes!
  for (let s = 0; s < size; s += 64) {
    ctx.fillStyle = (s / 64) % 2 === 0 ? 'rgba(110,144,68,0.12)' : 'rgba(26,44,18,0.10)';
    ctx.fillRect(s, 0, 32, size);
  }
  for (let i = 0; i < 420; i++) {
    const x = rng() * size, y = rng() * size, r = 14 + rng() * 52;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rng() > 0.52 ? 'rgba(94, 126, 56, 0.14)' : 'rgba(28, 48, 20, 0.14)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 9500; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(122, 154, 74, 0.18)' : 'rgba(24, 42, 16, 0.18)';
    ctx.fillRect(rng() * size, rng() * size, 1.5, 2.2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(16, 16); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  return tex;
}

export function createPalmFrondTexture() {
  const w = 256, h = 512;
  const rng = mulberry32(417);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, w, h);

  // Rich olive-brown central rachis rib tapering cleanly to the tip
  const stemGrad = ctx.createLinearGradient(0, h, 0, 0);
  stemGrad.addColorStop(0, '#3D381F');
  stemGrad.addColorStop(0.5, '#354822');
  stemGrad.addColorStop(1, '#2B421C');
  ctx.strokeStyle = stemGrad;
  ctx.lineWidth = 7.5;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(w * 0.5, h); ctx.lineTo(w * 0.5, 14); ctx.stroke();

  // Dense lush dark-emerald Mediterranean date palm leaflets (72 overlapping pairs, NO gray/blue spikes!)
  const pairs = 72;
  for (let i = 0; i < pairs; i++) {
    const t = i / (pairs - 1);
    const y = h - 22 - t * (h - 36);
    const env = Math.sin(Math.pow(t, 0.62) * Math.PI);
    const len = 16 + env * 102;
    const sweepUp = 18 + t * 28;
    const droopTip = 24 + (1 - t) * 26;
    const baseShade = 0.52 + Math.sin(i * 1.4) * 0.12 + t * 0.24 + (rng() - 0.5) * 0.12;

    for (const side of [-1, 1]) {
      // Deep emerald shadow base fading into warm sunlit olive-green tip
      const lg = ctx.createLinearGradient(w * 0.5, y, w * 0.5 + side * len, y - sweepUp + droopTip);
      const r0 = Math.round(28 * baseShade), g0 = Math.round(52 * baseShade), b0 = Math.round(20 * baseShade);
      const r1 = Math.round(64 * baseShade + 10), g1 = Math.round(92 * baseShade + 8), b1 = Math.round(34 * baseShade);
      lg.addColorStop(0, `rgb(${r0},${g0},${b0})`);
      lg.addColorStop(0.65, `rgb(${Math.round((r0 + r1) * 0.55)},${Math.round((g0 + g1) * 0.55)},${Math.round((b0 + b1) * 0.5)})`);
      lg.addColorStop(1, `rgb(${r1},${g1},${b1})`);

      ctx.fillStyle = lg;
      const midX = w * 0.5 + side * len * 0.52;
      const midY = y - sweepUp;
      const tipX = w * 0.5 + side * len;
      const tipY = y - sweepUp * 0.45 + droopTip;
      const bladeW = Math.max(2.6, 5.4 * (1 - t * 0.35));

      ctx.beginPath();
      ctx.moveTo(w * 0.5, y - bladeW * 0.45);
      ctx.quadraticCurveTo(midX, midY - bladeW * 0.55, tipX, tipY);
      ctx.quadraticCurveTo(midX, midY + bladeW * 0.65, w * 0.5, y + bladeW * 0.55);
      ctx.closePath();
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  return tex;
}

export function createFlutedWoodNormalMap(flutes = 48) {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const ctx = c.getContext('2d');
  const imgData = ctx.createImageData(512, 512);
  const d = imgData.data;

  for (let y = 0; y < 512; y++) {
    for (let x = 0; x < 512; x++) {
      const u = (x / 512) * flutes * Math.PI * 2;
      const nx = Math.cos(u) * 0.46 + Math.sin(x * 1.9 + y * 0.15) * 0.03;
      const ny = Math.sin(y * 0.35 + x * 0.2) * 0.025;
      const nz = Math.sqrt(Math.max(0.15, 1.0 - nx * nx - ny * ny));
      const idx = (y * 512 + x) * 4;
      d[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      d[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(imgData, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 16;
  return tex;
}

export function createStoneMicroNormalMap() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const ctx = c.getContext('2d');
  const imgData = ctx.createImageData(256, 256);
  const d = imgData.data;

  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const pore = Math.sin(x * 0.26 + Math.cos(y * 0.13) * 3.0) * Math.sin(y * 0.68);
      const nx = pore * 0.16;
      const ny = Math.cos(y * 0.48 + x * 0.09) * 0.18;
      const idx = (y * 256 + x) * 4;
      d[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      d[idx + 2] = 244;
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(imgData, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  tex.anisotropy = 8;
  return tex;
}

export function createMetropolisFacadeTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 512;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, '#7888A0');
  g.addColorStop(1, '#556278');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 512);

  for (let y = 0; y < 512; y += 16) {
    ctx.fillStyle = 'rgba(24, 32, 46, 0.46)';
    ctx.fillRect(0, y, 256, 4);
    ctx.fillStyle = 'rgba(224, 234, 248, 0.15)';
    ctx.fillRect(0, y + 4, 256, 3);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSleekSkylineEmissiveTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, 256, 512);
  const rng = mulberry32(884);
  for (let y = 0; y < 512; y += 16) {
    const floorLit = rng() < 0.38;
    if (!floorLit) continue;
    for (let x = 0; x < 256; x += 32) {
      if (rng() < 0.56) {
        const alpha = 0.34 + rng() * 0.56;
        ctx.fillStyle = rng() < 0.78 ? `rgba(255,216,154,${alpha})` : `rgba(192,222,255,${alpha * 0.85})`;
        ctx.fillRect(x + 2, y + 5, 26, 7);
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSoftShadowDecalTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
  g.addColorStop(0.0, 'rgba(8, 5, 3, 0.72)');
  g.addColorStop(0.55, 'rgba(8, 5, 3, 0.34)');
  g.addColorStop(1.0, 'rgba(8, 5, 3, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

// ============================================================================
// 11. PROCEDURAL VORONOI BASALT FLAGSTONE PBR MAPS (Albedo + Normal + Roughness)
// True periodic Voronoi cellular fracture pattern for arrival plaza & podium!
// ============================================================================
export function createVoronoiStoneMaps() {
  const size = 256;
  const rng = mulberry32(4049);
  const cells = 18;
  const seeds = [];
  for (let i = 0; i < cells; i++) {
    seeds.push([rng() * size, rng() * size, 0.82 + rng() * 0.28]);
  }

  const aCan = document.createElement('canvas'); aCan.width = aCan.height = size;
  const aCtx = aCan.getContext('2d');
  const aImg = aCtx.createImageData(size, size);

  const rCan = document.createElement('canvas'); rCan.width = rCan.height = size;
  const rCtx = rCan.getContext('2d');
  const rImg = rCtx.createImageData(size, size);

  const heightBuf = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let d1Sq = 1e18, d2Sq = 1e18, bestTone = 1.0;
      const half = size * 0.5;
      for (let s = 0; s < cells; s++) {
        let dx = Math.abs(x - seeds[s][0]);
        let dy = Math.abs(y - seeds[s][1]);
        if (dx > half) dx = size - dx;
        if (dy > half) dy = size - dy;
        const dSq = dx * dx + dy * dy;
        if (dSq < d1Sq) { d2Sq = d1Sq; d1Sq = dSq; bestTone = seeds[s][2]; }
        else if (dSq < d2Sq) { d2Sq = dSq; }
      }
      const edge = Math.sqrt(d2Sq) - Math.sqrt(d1Sq);
      const seam = THREE.MathUtils.smoothstep(edge, 1.2, 4.6);
      const micro = (Math.sin(x * 0.7 + y * 0.4) * Math.cos(y * 0.9 - x * 0.3)) * 0.04;
      const hVal = seam * 0.92 + micro;
      heightBuf[y * size + x] = hVal;

      const idx = (y * size + x) * 4;
      const base = (66 + bestTone * 44) * (0.44 + 0.56 * seam);
      aImg.data[idx]     = Math.min(255, Math.max(0, Math.round(base * 1.05)));
      aImg.data[idx + 1] = Math.min(255, Math.max(0, Math.round(base * 1.00)));
      aImg.data[idx + 2] = Math.min(255, Math.max(0, Math.round(base * 0.94)));
      aImg.data[idx + 3] = 255;

      const rv = Math.round((0.88 - seam * 0.44) * 255);
      rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = rv;
      rImg.data[idx + 3] = 255;
    }
  }
  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const nCan = document.createElement('canvas'); nCan.width = nCan.height = size;
  const nCtx = nCan.getContext('2d');
  const nImg = nCtx.createImageData(size, size);
  const mask = size - 1;
  const hAt = (x, y) => heightBuf[((y & mask) << 8) | (x & mask)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const gx = (hAt(x + 1, y) - hAt(x - 1, y)) * 4.2;
      const gy = (hAt(x, y + 1) - hAt(x, y - 1)) * 4.2;
      const invLen = 1.0 / (Math.sqrt(gx * gx + gy * gy + 1.0) || 1.0);
      const idx = ((y << 8) | x) << 2;
      nImg.data[idx]     = Math.round(((-gx * invLen) * 0.5 + 0.5) * 255);
      nImg.data[idx + 1] = Math.round(((-gy * invLen) * 0.5 + 0.5) * 255);
      nImg.data[idx + 2] = Math.round((invLen * 0.5 + 0.5) * 255);
      nImg.data[idx + 3] = 255;
    }
  }
  nCtx.putImageData(nImg, 0, 0);

  const mk = (can, srgb) => {
    const t = new THREE.CanvasTexture(can);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(9, 9);
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { map: mk(aCan, true), normalMap: mk(nCan, false), roughnessMap: mk(rCan, false) };
}

// ============================================================================
// 12. HIGH-FREQUENCY NORMAL MAPS (Golf Turf, Estate Asphalt, Woven Sheer Linen)
// ============================================================================
export function createGolfTurfNormalMap() {
  const size = 256;
  const rng = mulberry32(7101);
  const c = document.createElement('canvas'); c.width = c.height = size;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Smooth isotropic organic turf micro-normal (ZERO periodic zebra striping!)
      const bladeX = (rng() - 0.5) * 0.22;
      const bladeY = (rng() - 0.5) * 0.22;
      const idx = (y * size + x) * 4;
      d[idx]     = Math.round((bladeX * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round((bladeY * 0.5 + 0.5) * 255);
      d[idx + 2] = 244;
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(16, 16);
  t.anisotropy = 8;
  return t;
}

export function createAsphaltNormalMap() {
  const size = 256;
  const rng = mulberry32(8192);
  const c = document.createElement('canvas'); c.width = c.height = size;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = (rng() - 0.5) * 0.42;
      const ny = (rng() - 0.5) * 0.42;
      const idx = (y * size + x) * 4;
      d[idx]     = Math.round((nx * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      d[idx + 2] = 232;
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

export function createLinenWeaveNormalMap() {
  const size = 128;
  const c = document.createElement('canvas'); c.width = c.height = size;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const warp = Math.sin(x * 1.57) * 0.28;
      const weft = Math.sin(y * 1.57) * 0.28;
      const idx = (y * size + x) * 4;
      d[idx]     = Math.round((warp * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round((weft * 0.5 + 0.5) * 255);
      d[idx + 2] = 240;
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(14, 28);
  t.anisotropy = 8;
  return t;
}
