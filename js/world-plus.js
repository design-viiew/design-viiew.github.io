// ============================================================================
// DESIGN VIEW — LIVING DUBAI HILLS ENVIRONMENT (WORLD-PLUS v2 CORONA EDITION)
// • Progressive chunked initialization (ZERO Frame-0 startup freeze!)
// • Wet-satin dusk-reflective asphalt boulevards + architectural streetlamps
// • Upgraded multi-part sculpted luxury vehicles (Executive Sedan, SUV, Coupé)
//   with tapered cabin glass, metallic trim, multi-piece alloy wheels, brake
//   rotors, LED DRL blades, OLED lightbars & showroom clearcoat sun reflections
// • Upgraded anatomical architectural scale figures (tailored blazer/coat
//   silhouettes, sculpted heads with styled hair, natural shoes & smooth stride)
// • Feathered pinnate Date Palms, lush botanical Olive/Cypress groves, Dubai
//   Hills luxury villas with glowing pools, Burj Khalifa & 115 skyline towers
// ============================================================================

import * as THREE from 'three';
import { datePalm } from './planting.js';
import {

  createOliveFoliageClusterTexture,
  createMetropolisFacadeTexture,
  createSleekSkylineEmissiveTexture,
  createAsphaltNormalMap
} from './pbr-textures.js';

const MOBILE = typeof matchMedia !== 'undefined' && (matchMedia('(pointer:coarse)').matches || window.innerWidth < 820);
const Q = MOBILE ? 0.55 : 1.0;

const CX = 0, CZ = 23.0;
const RING_OUT = 21.6;

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const lerp = THREE.MathUtils.lerp;
const sstep = THREE.MathUtils.smoothstep;
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _a = new THREE.Matrix4();
const _b = new THREE.Matrix4();
const _base = new THREE.Matrix4();
const _c = new THREE.Color();

function TRS(x, y, z, ry = 0, sx = 1, sy = sx, sz = sx) {
  _q.setFromAxisAngle(_up, ry);
  return _m.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz));
}

function prep(g, color, shade = true) {
  g = g.index ? g.toNonIndexed() : g;
  g.deleteAttribute('uv');
  if (!g.attributes.normal) g.computeVertexNormals();
  const pos = g.attributes.position, n = pos.count;
  const arr = new Float32Array(n * 3);
  const col = new THREE.Color(color);
  for (let i = 0; i < n; i++) {
    const k = shade ? 0.78 + 0.22 * sstep(pos.getY(i), 0, 1.6) : 1.0;
    arr[i * 3] = col.r * k;
    arr[i * 3 + 1] = col.g * k;
    arr[i * 3 + 2] = col.b * k;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

function mergeColored(list) {
  let total = 0;
  list.forEach(g => { total += g.attributes.position.count; });
  const P = new Float32Array(total * 3);
  const N = new Float32Array(total * 3);
  const C = new Float32Array(total * 3);
  let o = 0;
  for (const g of list) {
    P.set(g.attributes.position.array, o * 3);
    N.set(g.attributes.normal.array, o * 3);
    C.set(g.attributes.color.array, o * 3);
    o += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(P, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  out.setAttribute('color', new THREE.BufferAttribute(C, 3));
  return out;
}

function mergeTextured(list) {
  const non = list.map(g => {
    const gn = g.index ? g.toNonIndexed() : g;
    if (!gn.attributes.normal) gn.computeVertexNormals();
    return gn;
  });
  let total = 0;
  non.forEach(gn => { total += gn.attributes.position.count; });
  const P = new Float32Array(total * 3);
  const N = new Float32Array(total * 3);
  const U = new Float32Array(total * 2);
  let o = 0;
  for (const gn of non) {
    P.set(gn.attributes.position.array, o * 3);
    N.set(gn.attributes.normal.array, o * 3);
    U.set(gn.attributes.uv.array, o * 2);
    o += gn.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(P, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(U, 2));
  return out;
}

const part = (g, color, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, ry = 0, shade = true) => {
  g.applyMatrix4(TRS(x, y, z, ry, sx, sy, sz).clone());
  return prep(g, color, shade);
};
const box = (w, h, d, color, x, y, z, ry = 0) => part(new THREE.BoxGeometry(w, h, d), color, x, y, z, 1, 1, 1, ry);

function inst(geo, mat, count, { shadow = false, receive = false, dynamic = false } = {}) {
  const m = new THREE.InstancedMesh(geo, mat, Math.max(1, count));
  m.count = count;
  // Keep frustum culling enabled on static instanced world batches (computed after matrix setup); only dynamic movers disable it!
  m.frustumCulled = !dynamic;
  if (dynamic) m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  m.castShadow = shadow;
  m.receiveShadow = receive;
  return m;
}
function tint(mesh, i, color) { _c.set(color); mesh.setColorAt(i, _c); }

function canvasTex(w, h, draw, repeat, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}

function windMat(mat, shared, amp, freq, height) {
  mat.customProgramCacheKey = () => [amp, freq, height].join("/");
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = shared.uTime;
    sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `
      vec3 transformed = vec3(position);
      #ifdef USE_INSTANCING
        vec3 ip = instanceMatrix[3].xyz;
      #else
        vec3 ip = vec3(0.0);
      #endif
      float wv = clamp(position.y / ${height.toFixed(2)}, 0.0, 1.0);
      wv *= wv;
      transformed.x += sin(uTime * ${freq.toFixed(2)} + ip.x * 0.31 + ip.z * 0.21 + position.y * 0.9) * ${amp.toFixed(3)} * wv;
      transformed.z += cos(uTime * ${(freq * 0.78).toFixed(2)} + ip.z * 0.27 + ip.x * 0.13) * ${(amp * 0.65).toFixed(3)} * wv;
    `);
  };
  return mat;
}

function buildRoadRibbon(curve, halfW, y, segments = 120, tileLen = 8) {
  const pts = curve.getSpacedPoints(segments);
  const P = [], N = [], U = [], idx = [];
  let dist = 0;
  for (let i = 0; i <= segments; i++) {
    const p = pts[i];
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(segments, i + 1)];
    if (i > 0) dist += p.distanceTo(prev);
    const tx = next.x - prev.x, tz = next.z - prev.z;
    const len = Math.hypot(tx, tz) || 1;
    const nx = -tz / len, nz = tx / len;
    P.push(p.x - nx * halfW, y, p.z - nz * halfW);
    P.push(p.x + nx * halfW, y, p.z + nz * halfW);
    N.push(0, 1, 0, 0, 1, 0);
    U.push(0, dist / tileLen, 1, dist / tileLen);
    if (i < segments) {
      const k = i * 2;
      idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  g.setIndex(idx);
  return g;
}

export function buildWorldPlus(engine, options = {}) {
  const progressive = options.progressive !== false;
  const scene = engine.scene;
  const R = rng(20261226);
  const world = new THREE.Group();
  world.name = 'world-plus';
  scene.add(world);

  const shared = { uTime: { value: 0 } };
  const terrainY = (x, z) => (engine.sampleTerrainHeight ? engine.sampleTerrainHeight(x, z) : 0);

  // Analytical estate boulevard road-height field (subtle crosswalk speed-tables & micro asphalt crown)
  function sampleRoadHeight(x, z) {
    const bump = Math.pow(Math.max(0, Math.cos(x * 0.14 + z * 0.06)), 18.0) * 0.14;
    const micro = Math.sin(x * 0.45) * Math.cos(z * 0.45) * 0.015;
    return 0.08 + bump + micro;
  }

  // Analytical 2-Bone Inverse Kinematics Solver (Sagittal plane: hip -> knee -> foot target)
  // Returns exact upper-bone & lower-bone angles using Law of Cosines!
  function solve2BoneIK(tz, ty, L1, L2, bendSign = 1) {
    const dist = Math.max(0.08, Math.min(L1 + L2 - 0.005, Math.hypot(tz, ty)));
    const cosKnee = THREE.MathUtils.clamp((L1 * L1 + L2 * L2 - dist * dist) / (2 * L1 * L2), -1, 1);
    const kneeAngle = Math.PI - Math.acos(cosKnee); // 0 = straight leg, > 0 = bent knee
    const cosHipOff = THREE.MathUtils.clamp((L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist), -1, 1);
    const baseAngle = Math.atan2(tz, -ty); // 0 = straight down (-Y), +Z = forward
    const hipAngle = baseAngle + bendSign * Math.acos(cosHipOff);
    return { hipAngle, kneeAngle: -bendSign * kneeAngle };
  }
  const dyn = {
    lamps: [],
    lampHalos: [],
    carLights: [],
    carBeamMat: null,
    villaGlass: [],
    skylineMat: null,
    bkMat: null,
    bkBeacons: [],
    motesMat: null
  };
  const updaters = [];

  // Shared road curves & spatial exclusion masks
  const blvdEast = new THREE.CatmullRomCurve3([
    new THREE.Vector3(14, 0, 23.0), new THREE.Vector3(34, 0, 24.5), new THREE.Vector3(68, 0, 31.0),
    new THREE.Vector3(118, 0, 22.0), new THREE.Vector3(178, 0, 8.0), new THREE.Vector3(250, 0, -14.0), new THREE.Vector3(340, 0, -34.0)
  ]);
  const blvdWest = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-14, 0, 23.0), new THREE.Vector3(-36, 0, 25.5), new THREE.Vector3(-76, 0, 34.0),
    new THREE.Vector3(-128, 0, 24.0), new THREE.Vector3(-188, 0, 6.0), new THREE.Vector3(-260, 0, -24.0), new THREE.Vector3(-340, 0, -48.0)
  ]);
  const blvdSouth = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-260, 0, 96), new THREE.Vector3(-140, 0, 84), new THREE.Vector3(-42, 0, 74),
    new THREE.Vector3(0, 0, 72), new THREE.Vector3(48, 0, 76), new THREE.Vector3(148, 0, 92), new THREE.Vector3(260, 0, 108)
  ]);
  const blvdLink = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 36.2), new THREE.Vector3(0, 0, 54), new THREE.Vector3(0, 0, 72)
  ]);
  const roadCurves = [blvdEast, blvdWest, blvdSouth, blvdLink];

  const roadSamples = [];
  roadCurves.forEach(c => {
    const pts = c.getSpacedPoints(64);
    pts.forEach(p => roadSamples.push([p.x, p.z]));
  });
  function isNearRoad(x, z, pad = 9.5) {
    const p2 = pad * pad;
    for (let i = 0; i < roadSamples.length; i++) {
      const dx = x - roadSamples[i][0], dz = z - roadSamples[i][1];
      if (dx * dx + dz * dz < p2) return true;
    }
    return false;
  }
  function isInLake(x, z, pad = 6) {
    const ex = (x - 52) / (36 + pad), ez = (z + 32) / (20 + pad);
    if (ex * ex + ez * ez < 1.0) return true;
    const ex2 = (x - 76) / (24 + pad), ez2 = (z + 44) / (15 + pad);
    return (ex2 * ex2 + ez2 * ez2 < 1.0);
  }
  function isBlocked(x, z) {
    if (Math.hypot(x - CX, z - CZ) < RING_OUT + 3.5) return true;
    if (Math.abs(x) < 22 && z > -14 && z < 24) return true;
    if (isNearRoad(x, z, 9.5)) return true;
    if (isInLake(x, z, 5)) return true;
    return false;
  }

  // Contact shadow decal helper (reuses engine's decal texture if already built!)
  const blobTex = engine.shadowDecalTex || canvasTex(64, 64, (ctx) => {
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(6,8,6,0.68)');
    g.addColorStop(0.65, 'rgba(6,8,6,0.28)');
    g.addColorStop(1, 'rgba(6,8,6,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  });
  const blobMat = new THREE.MeshBasicMaterial({
    map: blobTex, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4
  });
  const blobGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const makeBlobs = (n) => inst(blobGeo, blobMat, n);

  let sidewalkMat;
  const treeSpots = [];

  // =========================================================================
  // STAGE 1: WET-SATIN ESTATE BOULEVARDS & ARCHITECTURAL STREET LAMPS
  // =========================================================================
  const buildStage1RoadsAndLamps = () => {
    const asphaltTex = canvasTex(512, 512, (ctx, w, h) => {
      ctx.fillStyle = '#24262B';
      ctx.fillRect(0, 0, w, h);
      const r = rng(17);
      const wearL = ctx.createLinearGradient(0, 0, w, 0);
      wearL.addColorStop(0.0, 'rgba(16,17,20,0)');
      wearL.addColorStop(0.25, 'rgba(14,15,18,0.42)');
      wearL.addColorStop(0.5, 'rgba(34,36,40,0.14)');
      wearL.addColorStop(0.75, 'rgba(14,15,18,0.42)');
      wearL.addColorStop(1.0, 'rgba(16,17,20,0)');
      ctx.fillStyle = wearL;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 8500; i++) {
        const v = 24 + Math.floor(r() * 44);
        ctx.fillStyle = `rgb(${v},${v},${v + 2})`;
        ctx.fillRect(r() * w, r() * h, 1 + r() * 1.8, 1 + r() * 1.8);
      }
      ctx.fillStyle = 'rgba(232, 228, 218, 0.76)';
      ctx.fillRect(14, 0, 5, h);
      ctx.fillRect(w - 19, 0, 5, h);
      ctx.fillStyle = 'rgba(238, 216, 152, 0.72)';
      for (let y = 16; y < h; y += 96) ctx.fillRect(w * 0.5 - 3, y, 6, 46);
    }, [1, 1], true);

    // Satin tire-track roughness variation so dusk sun & streetlamps glint cleanly across asphalt!
    const asphaltRough = canvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#D4D4D4';
      ctx.fillRect(0, 0, w, h);
      const g = ctx.createLinearGradient(0, 0, w, 0);
      g.addColorStop(0.0, '#C8C8C8');
      g.addColorStop(0.25, '#686868');
      g.addColorStop(0.5, '#C0C0C0');
      g.addColorStop(0.75, '#686868');
      g.addColorStop(1.0, '#C8C8C8');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }, [1, 1], false);

    const asphaltNormal = createAsphaltNormalMap();
    const asphaltMat = new THREE.MeshPhysicalMaterial({
      map: asphaltTex,
      normalMap: asphaltNormal,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: asphaltRough,
      roughness: 0.84,
      metalness: 0.06,
      clearcoat: 0.22,
      clearcoatRoughness: 0.36,
      envMapIntensity: 1.32
    });

    const sidewalkTex = canvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#B8B1A4';
      ctx.fillRect(0, 0, w, h);
      const r = rng(23);
      for (let i = 0; i < 2000; i++) {
        const v = 160 + Math.floor(r() * 38);
        ctx.fillStyle = `rgb(${v},${v - 5},${v - 12})`;
        ctx.fillRect(r() * w, r() * h, 2, 2);
      }
      ctx.strokeStyle = 'rgba(72,66,58,0.45)';
      ctx.lineWidth = 2;
      for (let i = 0; i <= 4; i++) {
        ctx.beginPath(); ctx.moveTo(0, i * 64); ctx.lineTo(w, i * 64); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(i * 64, 0); ctx.lineTo(i * 64, h); ctx.stroke();
      }
    }, [1, 1], true);
    sidewalkMat = new THREE.MeshStandardMaterial({ map: sidewalkTex, roughness: 0.82, envMapIntensity: 0.48 });

    roadCurves.forEach((curve, idx) => {
      const segs = idx === 3 ? 24 : 96;
      const halfW = idx === 2 ? 5.6 : 4.8;
      const walkMesh = new THREE.Mesh(buildRoadRibbon(curve, halfW + 2.3, 0.042, segs, 4.5), sidewalkMat);
      walkMesh.receiveShadow = true;
      world.add(walkMesh);

      const roadMesh = new THREE.Mesh(buildRoadRibbon(curve, halfW, 0.068, segs, 9), asphaltMat);
      roadMesh.receiveShadow = true;
      world.add(roadMesh);
    });

    // Architectural street lamps & bronze bollards
    const poleGeo = mergeColored([
      part(new THREE.CylinderGeometry(0.06, 0.10, 5.4, 8), 0x242321, 0, 2.7, 0),
      part(new THREE.CylinderGeometry(0.045, 0.045, 1.35, 6).rotateZ(Math.PI / 2), 0x242321, 0.65, 5.32, 0),
      part(new THREE.BoxGeometry(0.45, 0.09, 0.24), 0x1E1D1B, 1.24, 5.34, 0)
    ]);
    const headGeo = part(new THREE.BoxGeometry(0.42, 0.06, 0.20), 0xFFFFFF, 1.24, 5.27, 0, 1, 1, 1, 0, false);

    const haloTex = canvasTex(64, 64, (ctx) => {
      const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0.0, 'rgba(255, 224, 162, 0.94)');
      g.addColorStop(0.35, 'rgba(248, 178, 92, 0.40)');
      g.addColorStop(1.0, 'rgba(248, 178, 92, 0.0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 64, 64);
    });
    const haloMat = new THREE.MeshBasicMaterial({
      map: haloTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.68
    });
    const haloGeo = new THREE.PlaneGeometry(5.8, 5.8).rotateX(-Math.PI / 2);

    const spots = [];
    const sampleLamps = (curve, count, offset) => {
      const pts = curve.getSpacedPoints(count);
      for (let i = 1; i < count; i++) {
        const p = pts[i], pPrev = pts[i - 1];
        const tx = p.x - pPrev.x, tz = p.z - pPrev.z;
        const len = Math.hypot(tx, tz) || 1;
        const nx = -tz / len, nz = tx / len;
        const side = i % 2 === 0 ? 1 : -1;
        const lx = p.x + nx * offset * side;
        const lz = p.z + nz * offset * side;
        if (Math.hypot(lx - CX, lz - CZ) < RING_OUT + 1.5) continue;
        const ry = Math.atan2(-(nz * -side), nx * -side);
        spots.push([lx, lz, ry]);
      }
    };
    sampleLamps(blvdEast, 14, 5.8);
    sampleLamps(blvdWest, 14, 5.8);
    sampleLamps(blvdSouth, 16, 6.6);

    const bollardGeo = mergeColored([part(new THREE.CylinderGeometry(0.055, 0.065, 1.5, 8), 0x28231E, 0, 0.75, 0)]);
    const bollardCap = new THREE.CylinderGeometry(0.065, 0.065, 0.14, 8).translate(0, 1.54, 0);
    const bPts = [];
    for (let k = 0; k < 10; k++) {
      const a = -0.35 + (k / 9) * (Math.PI + 0.7);
      bPts.push([CX + Math.cos(a) * 14.1, CZ + Math.sin(a) * 14.1]);
    }
    const poleMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.76 });
    const headMat = new THREE.MeshBasicMaterial({ color: 0xFFDCA0 });
    dyn.lamps.push(headMat);
    dyn.lampHalos.push(haloMat);

    const poleM = inst(poleGeo, poleMat, spots.length);
    const headM = inst(headGeo, headMat, spots.length);
    const haloM = inst(haloGeo, haloMat, spots.length);
    spots.forEach(([x, z, ry], i) => {
      poleM.setMatrixAt(i, TRS(x, 0.05, z, ry));
      headM.setMatrixAt(i, TRS(x, 0.05, z, ry));
      haloM.setMatrixAt(i, TRS(x + Math.cos(-ry) * 1.2, 0.09, z + Math.sin(-ry) * 1.2, 0));
    });
    poleM.instanceMatrix.needsUpdate = headM.instanceMatrix.needsUpdate = haloM.instanceMatrix.needsUpdate = true;

    const bolM = inst(bollardGeo, poleMat, bPts.length);
    const bolCapM = inst(bollardCap, headMat, bPts.length);
    const bolPoolM = inst(haloGeo, haloMat, bPts.length);
    bPts.forEach(([x, z], i) => {
      bolM.setMatrixAt(i, TRS(x, 0.08, z));
      bolCapM.setMatrixAt(i, TRS(x, 0.08, z));
      bolPoolM.setMatrixAt(i, TRS(x, 0.11, z, 0, 0.48, 1, 0.48));
    });
    bolM.instanceMatrix.needsUpdate = bolCapM.instanceMatrix.needsUpdate = bolPoolM.instanceMatrix.needsUpdate = true;
    world.add(poleM, headM, haloM, bolM, bolCapM, bolPoolM);
  };

  // =========================================================================
  // STAGE 2: UPGRADED LUXURY VEHICLES & ANATOMICAL ARCHITECTURAL SCALE FIGURES
  // =========================================================================
  const buildStage2CarsAndPeople = () => {
    function buildCarArchetype(kind) {
      // kind: 0 = Flagship Luxury Sedan, 1 = Sculpted Range-Rover Executive SUV, 2 = Grand Touring Coupé
      const suv = kind === 1, coupe = kind === 2;
      const W = suv ? 1.90 : 1.82;
      const ext = (shape, depth, bevel) => {
        const g = new THREE.ExtrudeGeometry(shape, {
          depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 12
        });
        g.translate(0, 0, -depth * 0.5);
        return g;
      };

      const sill = new THREE.Shape();
      sill.moveTo(-2.18, 0.24); sill.lineTo(2.20, 0.24); sill.lineTo(2.26, 0.42); sill.lineTo(-2.24, 0.44); sill.closePath();

      const b = new THREE.Shape();
      if (suv) {
        b.moveTo(-2.24, 0.34); b.lineTo(-2.28, 0.74); b.quadraticCurveTo(-2.22, 1.02, -1.90, 1.06);
        b.lineTo(1.24, 1.05); b.quadraticCurveTo(2.02, 1.00, 2.24, 0.76); b.lineTo(2.28, 0.48); b.lineTo(2.16, 0.34); b.closePath();
      } else if (coupe) {
        b.moveTo(-2.16, 0.28); b.lineTo(-2.20, 0.58); b.quadraticCurveTo(-2.12, 0.86, -1.68, 0.90);
        b.lineTo(0.88, 0.90); b.quadraticCurveTo(1.80, 0.85, 2.18, 0.58); b.lineTo(2.22, 0.38); b.lineTo(2.10, 0.28); b.closePath();
      } else {
        b.moveTo(-2.24, 0.32); b.lineTo(-2.28, 0.64); b.quadraticCurveTo(-2.20, 0.94, -1.84, 0.97);
        b.lineTo(0.98, 0.97); b.quadraticCurveTo(1.92, 0.93, 2.22, 0.68); b.lineTo(2.28, 0.46); b.lineTo(2.16, 0.32); b.closePath();
      }

      const gh = new THREE.Shape(), gl = new THREE.Shape();
      if (suv) {
        gh.moveTo(-1.86, 1.00); gh.quadraticCurveTo(-1.72, 1.48, -1.48, 1.52); gh.lineTo(0.56, 1.52); gh.quadraticCurveTo(0.94, 1.40, 1.24, 1.00); gh.closePath();
        gl.moveTo(-1.74, 1.04); gl.lineTo(-1.44, 1.46); gl.lineTo(0.50, 1.47); gl.lineTo(1.12, 1.04); gl.closePath();
      } else if (coupe) {
        gh.moveTo(-1.52, 0.84); gh.quadraticCurveTo(-1.02, 1.22, -0.58, 1.24); gh.lineTo(0.28, 1.24); gh.quadraticCurveTo(0.76, 1.18, 1.10, 0.84); gh.closePath();
        gl.moveTo(-1.36, 0.88); gl.lineTo(-0.56, 1.19); gl.lineTo(0.24, 1.19); gl.lineTo(0.98, 0.88); gl.closePath();
      } else {
        gh.moveTo(-1.54, 0.88); gh.quadraticCurveTo(-1.08, 1.26, -0.62, 1.29); gh.lineTo(0.38, 1.29); gh.quadraticCurveTo(0.88, 1.22, 1.24, 0.88); gh.closePath();
        gl.moveTo(-1.38, 0.92); gl.lineTo(-0.60, 1.24); gl.lineTo(0.34, 1.24); gl.lineTo(1.10, 0.92); gl.closePath();
      }

      const mirrorL = part(new THREE.BoxGeometry(0.17, 0.08, 0.21), 0xFFFFFF, 0.72, suv ? 1.12 : 0.96, W * 0.5 + 0.08, 1, 1, 1, 0, false);
      const mirrorR = part(new THREE.BoxGeometry(0.17, 0.08, 0.21), 0xFFFFFF, 0.72, suv ? 1.12 : 0.96, -(W * 0.5 + 0.08), 1, 1, 1, 0, false);

      // Tapered narrower cabin roof sits cleanly inside muscular wheel-arch haunches!
      const paint = mergeColored([
        prep(ext(sill, W - 0.08, 0.03), 0xC8CAD0, false),
        prep(ext(b, W, 0.075), 0xFFFFFF, false),
        prep(ext(gh, W - 0.38, 0.055), 0xFFFFFF, false),
        mirrorL, mirrorR
      ]);
      const glass = prep(ext(gl, W - 0.22, 0.025), 0xFFFFFF, false);

      // Separate chassis trim (grille & rear diffuser) from individual articulated spinning wheel geometry!
      const wr = suv ? 0.38 : 0.34;
      const trim = [];
      const gx = suv ? 2.28 : (coupe ? 2.20 : 2.26);
      trim.push(part(new THREE.BoxGeometry(0.08, 0.28, 0.94), 0x9E9C98, gx, suv ? 0.62 : 0.52, 0, 1, 1, 1, 0, false));
      trim.push(part(new THREE.BoxGeometry(0.10, 0.14, W - 0.34), 0x18191D, -(gx + 0.01), 0.34, 0, 1, 1, 1, 0, false));
      // Glazing seals, B pillars, handles and individual grille slats share one trim batch.
      for (const sign of [-1, 1]) {
        const side = sign * (W / 2 - .074);
        const sillY = suv ? 1.04 : (coupe ? .88 : .92);
        trim.push(box(2.36,.026,.042,0x848482,-.09,sillY,side));
        trim.push(box(.072,suv ? .40 : .29,.04,0x191b20,-.27,sillY+.14,side));
        for (const x of (coupe ? [.16] : [-.94,.18])) {
          trim.push(box(.18,.034,.038,0xaca99e,x,sillY-.12,sign*(W/2+.07)));
        }
      }
      for (let g=-4; g<=4; g++) trim.push(box(.02,.245,.042,0x14171e,gx+.05,suv ? .62 : .52,g*.099));
      const trimGeo = mergeColored(trim);

      // Single articulated wheel centered at local (0,0,0) for independent Raycast Suspension travel & spin!
      const singleWheel = mergeColored([
        part(new THREE.CylinderGeometry(wr, wr, 0.24, 18).rotateX(Math.PI / 2), 0x0E1014, 0, 0, 0, 1, 1, 1, 0, false),
        part(new THREE.CylinderGeometry(wr * 0.66, wr * 0.66, 0.258, 14).rotateX(Math.PI / 2), 0x4E5460, 0, 0, 0, 1, 1, 1, 0, false),
        part(new THREE.CylinderGeometry(wr * 0.42, wr * 0.42, 0.266, 10).rotateX(Math.PI / 2), 0x20232A, 0, 0, 0, 1, 1, 1, 0, false),
        ...Array.from({length:5}, (_,i) => part(
          new THREE.BoxGeometry(wr*1.21,.023,.273).rotateZ(i*Math.PI/5),
          0xa2a5aa,0,0,0,1,1,1,0,false)),
        part(new THREE.CylinderGeometry(.054,.054,.28,12).rotateX(Math.PI/2),0x34363a,0,0,0,1,1,1,0,false)
      ]);

      // Razor-thin LED DRL headlamp blades + full-width crimson OLED rear lightbar
      const li = [];
      const lx = suv ? 2.29 : (coupe ? 2.22 : 2.28);
      const ly = suv ? 0.80 : (coupe ? 0.60 : 0.69);
      for (const z of [-0.63, 0.63]) {
        li.push(part(new THREE.BoxGeometry(0.07, 0.068, 0.44), 0xFFF7E4, lx, ly, z, 1, 1, 1, 0, false));
      }
      li.push(part(new THREE.BoxGeometry(0.07, 0.062, W - 0.24), 0xF02820, -(lx + 0.02), ly + 0.05, 0, 1, 1, 1, 0, false));
      return {
        paint,
        glass,
        trim: trimGeo,
        singleWheel,
        wheelRadius: wr,
        wheelOffsets: [
          [1.46, W * 0.5 + 0.01],
          [1.46, -(W * 0.5 + 0.01)],
          [-1.46, W * 0.5 + 0.01],
          [-1.46, -(W * 0.5 + 0.01)]
        ],
        lights: mergeColored(li)
      };
    }

    // Showroom automotive clearcoat paint & reflective tinted glass!
    const paintMat = new THREE.MeshPhysicalMaterial({
      color: 0xFFFFFF,
      metalness: 0.80,
      roughness: 0.14,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      envMapIntensity: 2.75
    });
    const carGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0x091018,
      metalness: 0.92,
      roughness: 0.03,
      clearcoat: 1.0,
      envMapIntensity: 2.9
    });
    const tireMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.56, metalness: 0.42, envMapIntensity: 1.3 });
    const carLightMat = new THREE.MeshBasicMaterial({ vertexColors: true });
    dyn.carLights.push(carLightMat);

    // Subtle warm road headlight glow pools projected ahead of moving cars at dusk/night!
    const beamTex = canvasTex(64, 64, (ctx) => {
      const g = ctx.createRadialGradient(14, 32, 2, 34, 32, 30);
      g.addColorStop(0.0, 'rgba(255, 244, 214, 0.72)');
      g.addColorStop(0.45, 'rgba(255, 224, 168, 0.22)');
      g.addColorStop(1.0, 'rgba(255, 210, 140, 0.0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
    });
    const carBeamMat = new THREE.MeshBasicMaterial({
      map: beamTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.48
    });
    dyn.carBeamMat = carBeamMat;
    const beamGeo = new THREE.PlaneGeometry(5.2, 2.2).rotateX(-Math.PI / 2).translate(4.6, 0, 0);

    const carPalette = [
      0x101216, 0x101216, 0xF2F0EB, 0xF2F0EB, 0xE6E4DE,
      0xB8BDC4, 0x323740, 0x172A45, 0x564336, 0x1E332B, 0x6A1A22, 0xB8A58C
    ];

    const offsetCurvePts = (curve, latOffset, reverse = false, n = 84) => {
      const pts = curve.getSpacedPoints(n);
      const out = [];
      for (let i = 0; i <= n; i++) {
        const idx = reverse ? n - i : i;
        const p = pts[idx];
        const p0 = pts[Math.max(0, idx - 1)], p1 = pts[Math.min(n, idx + 1)];
        let tx = p1.x - p0.x, tz = p1.z - p0.z;
        if (reverse) { tx = -tx; tz = -tz; }
        const len = Math.hypot(tx, tz) || 1;
        const nx = -tz / len, nz = tx / len;
        out.push(new THREE.Vector3(p.x + nx * latOffset, 0.075, p.z + nz * latOffset));
      }
      return out;
    };
    const mkTrafficRoute = (pts, speed) => {
      const c = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
      const len = c.getLength(), n = Math.max(40, Math.round(len / 1.9));
      return { pts: c.getSpacedPoints(n), n, len, speed };
    };

    const routeSouth1 = mkTrafficRoute(offsetCurvePts(blvdSouth, 2.5, false, 68), 10.6);
    const routeSouth2 = mkTrafficRoute(offsetCurvePts(blvdSouth, 2.5, true, 68), 9.8);
    const routeEastOut = mkTrafficRoute(offsetCurvePts(blvdEast, 2.3, false, 52).slice(8), 9.2);
    const routeWestOut = mkTrafficRoute(offsetCurvePts(blvdWest, 2.3, false, 52).slice(8), 8.6);

    const cars = [];
    const addTraffic = (route, count) => {
      for (let k = 0; k < count; k++) {
        const roll = R();
        cars.push({
          route,
          u: (k + 0.15 + R() * 0.55) / count,
          kind: roll < 0.48 ? 0 : (roll < 0.80 ? 1 : 2),
          col: carPalette[Math.floor(R() * carPalette.length)]
        });
      }
    };
    addTraffic(routeSouth1, Math.round(7 * Q));
    addTraffic(routeSouth2, Math.round(7 * Q));
    addTraffic(routeEastOut, Math.round(5 * Q));
    addTraffic(routeWestOut, Math.round(5 * Q));
    cars.push({ x: -38, z: 28, ry: 0.2, kind: 0, col: 0x101216 });
    cars.push({ x: 42, z: 30, ry: -0.2, kind: 1, col: 0xF2F0EB });
    cars.push({ x: -48, z: 68, ry: 0.08, kind: 2, col: 0x172A45 });

    const carGroups = [0, 1, 2].map((k) => {
      const geo = buildCarArchetype(k);
      const list = cars.filter(c => c.kind === k);
      // CRITICAL FIX: Moving traffic cars must NOT cast into the static cached shadowMap (eliminates frozen ghost car shadows!)
      // They already carry smooth moving ground contact-shadow decals (blobs)!
      const mk = (g, m, cnt = list.length) => inst(g, m, cnt, { shadow: false, dynamic: true });
      const mesh = {
        paint: mk(geo.paint, paintMat),
        glass: mk(geo.glass, carGlassMat),
        trim: mk(geo.trim, tireMat),
        wheels: mk(geo.singleWheel, tireMat, list.length * 4),
        lights: mk(geo.lights, carLightMat),
        beams: mk(beamGeo, carBeamMat),
        blobs: inst(blobGeo, blobMat, list.length, { dynamic: true })
      };
      list.forEach((c, i) => {
        c.i = i;
        c.suspY = 0; c.suspVel = 0;
        c.pitch = 0; c.pitchVel = 0;
        c.roll = 0; c.rollVel = 0;
        c.prevYaw = c.ry || 0;
        c.wheelSpin = 0;
        tint(mesh.paint, i, c.col);
      });
      mesh.paint.instanceColor.needsUpdate = true;
      world.add(mesh.paint, mesh.glass, mesh.trim, mesh.wheels, mesh.lights, mesh.beams, mesh.blobs);
      return { list, mesh, wheelRadius: geo.wheelRadius, wheelOffsets: geo.wheelOffsets };
    });

    const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
    const _wMat = new THREE.Matrix4();
    const _wQ = new THREE.Quaternion();
    const wH = new Float64Array(4);
    const cScale = 0.72;

    const placeCar = (grp, c, x, z, ry, dt = 0) => {
      const cosR = Math.cos(ry), sinR = Math.sin(ry);
      const wr = grp.wheelRadius;
      const wOff = grp.wheelOffsets;

      // 4-WHEEL RAYCAST SUSPENSION SOLVER (cast 4 rays onto analytical road/speed-table heightfield!)
      let avgGround = 0, frontH = 0, rearH = 0, leftH = 0, rightH = 0;
      for (let wi = 0; wi < 4; wi++) {
        const lx = wOff[wi][0] * cScale, lz = wOff[wi][1] * cScale;
        const wx = x + lx * cosR + lz * sinR;
        const wz = z - lx * sinR + lz * cosR;
        const gh = sampleRoadHeight(wx, wz);
        wH[wi] = gh;
        avgGround += gh * 0.25;
        if (wi < 2) frontH += gh * 0.5; else rearH += gh * 0.5;
        if (wi % 2 === 0) leftH += gh * 0.5; else rightH += gh * 0.5;
      }

      if (dt > 0 && c.route) {
        // Spring-damper vertical heave (k = 58, damping c = 9.5)
        const targetHeave = avgGround - 0.08;
        c.suspVel += ((targetHeave - c.suspY) * 58.0 - c.suspVel * 9.5) * dt;
        c.suspY += c.suspVel * dt;

        // Longitudinal pitch from front/rear wheel raycast delta
        const targetPitch = THREE.MathUtils.clamp((frontH - rearH) * 0.34, -0.09, 0.09);
        c.pitchVel += ((targetPitch - c.pitch) * 44.0 - c.pitchVel * 8.5) * dt;
        c.pitch += c.pitchVel * dt;

        // Centripetal lateral body roll on curved Dubai Hills boulevards + road camber
        let dYaw = ry - c.prevYaw;
        while (dYaw > Math.PI) dYaw -= Math.PI * 2;
        while (dYaw < -Math.PI) dYaw += Math.PI * 2;
        c.prevYaw = ry;
        const yawRate = dYaw / Math.max(0.008, dt);
        const targetRoll = THREE.MathUtils.clamp(yawRate * 0.14 + (leftH - rightH) * 0.22, -0.10, 0.10);
        c.rollVel += ((targetRoll - c.roll) * 38.0 - c.rollVel * 7.8) * dt;
        c.roll += c.rollVel * dt;

        c.wheelSpin = (c.wheelSpin - (c.route.speed * dt) / (wr * cScale)) % (Math.PI * 2);
      }

      // Scale moving traffic 0.72x to match the monumental 1:1 Burj Al Waha architectural scale — ZERO per-frame Matrix4.clone() GC allocations!
      _euler.set(c.roll, ry, c.pitch, 'YXZ');
      _q.setFromEuler(_euler);
      _m.compose(_p.set(x, 0.08 + c.suspY, z), _q, _s.set(cScale, cScale, cScale));
      const { mesh } = grp;
      mesh.paint.setMatrixAt(c.i, _m);
      mesh.glass.setMatrixAt(c.i, _m);
      mesh.trim.setMatrixAt(c.i, _m);
      mesh.lights.setMatrixAt(c.i, _m);
      mesh.beams.setMatrixAt(c.i, TRS(x, avgGround + 0.015, z, ry, cScale));
      mesh.blobs.setMatrixAt(c.i, TRS(x, avgGround - 0.002, z, ry, 5.4 * cScale, 1, 2.75 * cScale));

      for (let wi = 0; wi < 4; wi++) {
        const lx = wOff[wi][0] * cScale, lz = wOff[wi][1] * cScale;
        const wx = x + lx * cosR + lz * sinR;
        const wz = z - lx * sinR + lz * cosR;
        _euler.set(0, ry, c.wheelSpin, 'YXZ');
        _wQ.setFromEuler(_euler);
        _wMat.compose(_p.set(wx, wH[wi] + wr * cScale, wz), _wQ, _s.set(cScale, cScale, cScale));
        mesh.wheels.setMatrixAt(c.i * 4 + wi, _wMat);
      }
    };
    const flushCars = (grp) => {
      const { mesh } = grp;
      mesh.paint.instanceMatrix.needsUpdate = true;
      mesh.glass.instanceMatrix.needsUpdate = true;
      mesh.trim.instanceMatrix.needsUpdate = true;
      mesh.wheels.instanceMatrix.needsUpdate = true;
      mesh.lights.instanceMatrix.needsUpdate = true;
      mesh.beams.instanceMatrix.needsUpdate = true;
      mesh.blobs.instanceMatrix.needsUpdate = true;
    };
    carGroups.forEach(grp => {
      grp.list.forEach(c => { if (!c.route) placeCar(grp, c, c.x, c.z, c.ry, 0); });
      flushCars(grp);
    });

    updaters.push((dt) => {
      for (const grp of carGroups) {
        for (const c of grp.list) {
          if (!c.route) continue;
          const r = c.route;
          c.u = (c.u + (dt * r.speed) / r.len) % 1;
          const f = c.u * r.n;
          const i0 = Math.floor(f);
          const t = f - i0;
          const a = r.pts[i0];
          const b = r.pts[Math.min(r.n, i0 + 1)];
          const d = r.pts[Math.min(r.n, i0 + 2)];
          const x = lerp(a.x, b.x, t), z = lerp(a.z, b.z, t);
          placeCar(grp, c, x, z, Math.atan2(-(d.z - a.z), d.x - a.x), dt);
        }
        flushCars(grp);
      }
    });

    // =========================================================================
    // REALISTIC ARTICULATED ARCHITECTURAL SCALE FIGURES (COUTURE SILHOUETTES)
    // Multi-segment bent-knee stride, natural elbow bend, collar detail & bags!
    // =========================================================================
    const skin = [0xCFA684, 0xB88B68, 0x92684A, 0xE0BE9C];
    const hairCols = [0x171412, 0x291E16, 0x3D2D20, 0x1E1B18];
    const attire = [0x202840, 0xA14B30, 0xC9B7A1, 0xE5DDD0, 0x2A4058, 0x7A6B5B, 0x32463D];
    const trouserCols = [0x1A1D24, 0x2A2E38, 0x463E36, 0xCFC4B4, 0x222D3D];

    // Sculpted tailored coat/blazer torso with subtle shoulder pads & crisp white shirt collar V
    const torsoPts = [
      new THREE.Vector2(0.01, 0.78),
      new THREE.Vector2(0.155, 0.80),
      new THREE.Vector2(0.128, 1.02),
      new THREE.Vector2(0.158, 1.24),
      new THREE.Vector2(0.185, 1.39),
      new THREE.Vector2(0.12, 1.46),
      new THREE.Vector2(0.054, 1.48),
      new THREE.Vector2(0.01, 1.48)
    ];
    const baseTorso = new THREE.LatheGeometry(torsoPts, 14);
    baseTorso.scale(1.14, 1.0, 0.72);
    const torsoGeo = mergeColored([
      prep(baseTorso, 0xFFFFFF, true),
      ...[-1,1].map(side => part(new THREE.BoxGeometry(.037,.29,.012).rotateZ(-side*.30),
        0xb5afa4,side*.048,1.288,.116,1,1,1,0,false)),
      ...[1.01,1.10,1.19].map(y => part(new THREE.SphereGeometry(.011,6,4),0x39352d,0,y,.108,1,1,1,0,false)),
      part(new THREE.CylinderGeometry(0.056, 0.068, 0.06, 10), 0xEDE7DC, 0, 1.465, 0.015, 1, 1, 1, 0, false)
    ]);

    // Sculpted neck + realistic oval head + sculpted hairstyle crown
    const headGeo = mergeColored([
      part(new THREE.CylinderGeometry(0.044, 0.050, 0.085, 10), 0xFFFFFF, 0, 1.505, 0, 1, 1, 1, 0, false),
      ...[-1,1].map(side => part(new THREE.SphereGeometry(.016,8,6),0xe5d2c0,side*.085,1.623,0,.65,1.5,.78,0,false)),
      part(new THREE.SphereGeometry(.016,8,6),0xf6e5d4,0,1.623,.098,.80,1.33,1.05,0,false),
      ...[-1,1].map(side => part(new THREE.SphereGeometry(.009,6,4),0x3e332c,side*.034,1.644,.094,1.45,.55,.67,0,false)),
      part(new THREE.SphereGeometry(0.098, 14, 12), 0xFFFFFF, 0, 1.635, 0.008, 0.90, 1.08, 0.96, 0, false)
    ]);
    const hairGeo = mergeColored([
      part(new THREE.SphereGeometry(0.105, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.62), 0xFFFFFF, 0, 1.648, -0.012, 0.93, 1.06, 1.04, 0, false),
      part(new THREE.SphereGeometry(0.082, 10, 8), 0xFFFFFF, 0, 1.585, -0.045, 1.02, 0.95, 0.82, 0, false)
    ]);

    // 2-BONE ANALYTICAL INVERSE KINEMATICS (IK) ARTICULATED LIMB GEOMETRIES
    // Thigh (L1=0.41m) + Calf & Dress Shoe (L2=0.41m) + Upper Arm (0.28m) + Forearm & Hand (0.27m)
    const L_THIGH = 0.41, L_SHIN = 0.41, L_UARM = 0.28, L_FARM = 0.27;
    const thighGeo = part(new THREE.CylinderGeometry(0.068, 0.053, L_THIGH, 10), 0xFFFFFF, 0, -L_THIGH * 0.5, 0, 1, 1, 1, 0, true);
    const shinGeo = mergeColored([
      part(new THREE.CylinderGeometry(0.052, 0.038, L_SHIN, 10), 0xFFFFFF, 0, -L_SHIN * 0.5, 0, 1, 1, 1, 0, true),
      part(new THREE.BoxGeometry(0.086, 0.062, 0.22), 0x181513, 0, -L_SHIN + 0.015, 0.055, 1, 1, 1, 0, false)
    ]);
    const uArmGeo = part(new THREE.CylinderGeometry(0.049, 0.040, L_UARM, 8), 0xFFFFFF, 0, -L_UARM * 0.5, 0, 1, 1, 1, 0, true);
    const fArmGeo = mergeColored([
      part(new THREE.CylinderGeometry(0.038, 0.030, L_FARM, 8), 0xFFFFFF, 0, -L_FARM * 0.5, 0, 1, 1, 1, 0, true),
      part(new THREE.SphereGeometry(0.034, 8, 6), 0xC89E7C, 0, -L_FARM - 0.01, 0, 0.85, 1.15, 0.85, 0, false)
    ]);
    const bagGeo = mergeColored([
      part(new THREE.BoxGeometry(0.085, 0.28, 0.38), 0x3D2618, 0.04, -0.16, 0.02, 1, 1, 1, 0, true),
      part(new THREE.TorusGeometry(0.05, 0.01, 6, 12, Math.PI), 0x9C754E, 0.04, -0.02, 0.02, 1, 1, 1, Math.PI * 0.5, false)
    ]);

    const N = Math.round(14 * Q);
    const pMat = new THREE.MeshPhysicalMaterial({ color: 0xFFFFFF, vertexColors: true, roughness: 0.78, sheen: 0.45, sheenRoughness: 0.68 });
    const hairMat = new THREE.MeshStandardMaterial({ color: 0xFFFFFF, vertexColors: true, roughness: 0.58 });
    // Moving pedestrians use dynamic contact blobs rather than static cached directional shadows (zero frozen ghost shadows!)
    const mkP = (g, m = pMat) => inst(g, m, N, { shadow: false, dynamic: true });

    const torso = mkP(torsoGeo);
    const head = mkP(headGeo);
    const hair = mkP(hairGeo, hairMat);
    const thighL = mkP(thighGeo), shinL = mkP(shinGeo);
    const thighR = mkP(thighGeo), shinR = mkP(shinGeo);
    const uArmL = mkP(uArmGeo), fArmL = mkP(fArmGeo);
    const uArmR = mkP(uArmGeo), fArmR = mkP(fArmGeo);
    const bagM = inst(bagGeo, hairMat, N, { shadow: false, dynamic: true });
    const blobs = inst(blobGeo, blobMat, N, { dynamic: true });

    // Keep architectural scale figures along outer boulevards & golf paths (not crowded directly under close-up Arrival camera!)
    const segs = [
      [-8.6, 11.64, -1.38, 11.64, .16],
      [5.8, 12.15, 12.6, 12.15, .16],
      [-58, 29.5, -24, 27.2, 0.06],
      [24, 27.2, 64, 35.4, 0.06],
      [18, -15, 38, -11, 0.04],
      [21, -26, 33, -48, 0.04],
      [-18.5, 33, -10.5, 39, 0.06],
      [10.5, 39, 18.2, 32, 0.06]
    ];

    const ppl = [];
    for (let i = 0; i < N; i++) {
      const sg = segs[i % segs.length];
      ppl.push({
        sg,
        len: Math.hypot(sg[2]-sg[0],sg[3]-sg[1]) || 1,
        yaw: Math.atan2(sg[2]-sg[0],sg[3]-sg[1]) + (i % 2 ? Math.PI : 0),
        t: (i * 0.37 + R() * 0.25) % 1,
        dir: i % 2 === 0 ? 1 : -1,
        v: 0.56 + R() * 0.28,
        ph: R() * Math.PI * 2,
        s: (0.92 + R() * 0.10) * 0.70,
        off: (R() - 0.5) * 0.9,
        hasBag: i % 2 === 0
      });
      const col = attire[i % attire.length];
      const trs = trouserCols[i % trouserCols.length];
      const sk = skin[i % skin.length];
      const hc = hairCols[i % hairCols.length];
      tint(torso, i, col); tint(head, i, sk); tint(hair, i, hc);
      tint(uArmL, i, col); tint(fArmL, i, col);
      tint(uArmR, i, col); tint(fArmR, i, col);
      tint(thighL, i, trs); tint(shinL, i, trs);
      tint(thighR, i, trs); tint(shinR, i, trs);
      tint(bagM, i, i % 4 === 0 ? 0x261E18 : 0x5A3A24);
    }
    [torso, head, hair, thighL, shinL, thighR, shinR, uArmL, fArmL, uArmR, fArmR, bagM].forEach(m => { m.instanceColor.needsUpdate = true; });
    world.add(torso, head, hair, thighL, shinL, thighR, shinR, uArmL, fArmL, uArmR, fArmR, bagM, blobs);

    const _cM = new THREE.Matrix4();
    const _dM = new THREE.Matrix4();
    const set2BoneChain = (upperMesh, lowerMesh, idx, ox, oy, angUpper, L1, angLower, endCb) => {
      _a.makeTranslation(ox, oy, 0);
      _b.makeRotationX(-angUpper);
      _a.multiply(_b);
      _cM.multiplyMatrices(_base, _a);
      upperMesh.setMatrixAt(idx, _cM);

      _dM.makeTranslation(0, -L1, 0);
      _b.makeRotationX(-angLower);
      _dM.multiply(_b);
      _m.multiplyMatrices(_cM, _dM);
      lowerMesh.setMatrixAt(idx, _m);
      if (endCb) endCb(_m);
    };

    updaters.push((dt, el) => {
      for (let i = 0; i < N; i++) {
        const p = ppl[i], sg = p.sg;
        const dx = sg[2] - sg[0], dz = sg[3] - sg[1], len = p.len;
        p.t += (p.dir * p.v * dt) / len;
        if (p.t > 1) { p.t = 1; p.dir = -1; } else if (p.t < 0) { p.t = 0; p.dir = 1; }
        const nx = -dz / len, nz = dx / len;
        const x = lerp(sg[0], sg[2], p.t) + nx * p.off;
        const z = lerp(sg[1], sg[3], p.t) + nz * p.off;
        const y = Math.max(sg[4], terrainY(x, z));
        p.ph += dt * p.v * Math.PI / (.68 * p.s);
        const ph = p.ph;
        const heading = Math.atan2(dx * p.dir, dz * p.dir);
        p.yaw += Math.atan2(Math.sin(heading-p.yaw),Math.cos(heading-p.yaw)) * (1-Math.exp(-dt*8));
        const yaw = p.yaw + .038*Math.sin(ph);
        const hipH = 0.80;
        const pelvisBob = Math.abs(Math.sin(ph)) * 0.026;
        _base.copy(TRS(x, y + pelvisBob, z, yaw, p.s));
        torso.setMatrixAt(i, _base);
        _a.makeRotationY(.16*Math.sin(el*.74 + i*3.17) - .038*Math.sin(ph));
        _b.multiplyMatrices(_base, _a);
        head.setMatrixAt(i, _b);
        hair.setMatrixAt(i, _b);

        // Grounded Left & Right Foot Target Trajectories -> Analytical 2-Bone Leg IK!
        const footZL = Math.sin(ph) * 0.30;
        const footYL = -(hipH + pelvisBob) + Math.max(0, Math.cos(ph)) * 0.13;
        const ikL = solve2BoneIK(footZL, footYL, L_THIGH, L_SHIN, 1);
        set2BoneChain(thighL, shinL, i, -0.088, hipH, ikL.hipAngle, L_THIGH, ikL.kneeAngle);

        const footZR = Math.sin(ph + Math.PI) * 0.30;
        const footYR = -(hipH + pelvisBob) + Math.max(0, Math.cos(ph + Math.PI)) * 0.13;
        const ikR = solve2BoneIK(footZR, footYR, L_THIGH, L_SHIN, 1);
        set2BoneChain(thighR, shinR, i, 0.088, hipH, ikR.hipAngle, L_THIGH, ikR.kneeAngle);

        // Counter-swinging 2-Bone Arm IK (natural bent elbows!)
        const handZL = Math.sin(ph + Math.PI) * 0.22 + 0.04;
        const handYL = -0.50 + Math.max(0, Math.sin(ph + Math.PI)) * 0.06;
        const armIkL = solve2BoneIK(handZL, handYL, L_UARM, L_FARM, -1);
        set2BoneChain(uArmL, fArmL, i, -0.22, 1.38, armIkL.hipAngle, L_UARM, armIkL.kneeAngle);

        const handZR = p.hasBag ? Math.sin(ph) * 0.10 + 0.03 : Math.sin(ph) * 0.22 + 0.04;
        const handYR = p.hasBag ? -0.52 : (-0.50 + Math.max(0, Math.sin(ph)) * 0.06);
        const armIkR = solve2BoneIK(handZR, handYR, L_UARM, L_FARM, -1);
        set2BoneChain(uArmR, fArmR, i, 0.22, 1.38, armIkR.hipAngle, L_UARM, armIkR.kneeAngle, (foreArmMat) => {
          if (p.hasBag) {
            _a.makeTranslation(0, -L_FARM, 0);
            bagM.setMatrixAt(i, _dM.multiplyMatrices(foreArmMat, _a));
          } else {
            bagM.setMatrixAt(i, TRS(0, -50, 0, 0, 0.001));
          }
        });

        blobs.setMatrixAt(i, TRS(x, y + 0.018, z, 0, 0.82, 1, 0.82));
      }
      [torso, head, hair, thighL, shinL, thighR, shinR, uArmL, fArmL, uArmR, fArmR, bagM, blobs].forEach(m => { m.instanceMatrix.needsUpdate = true; });
    });
  };

  // =========================================================================
  // STAGE 3: FEATHERED DATE PALMS & BOTANICAL OLIVE/CYPRESS GROVES
  // =========================================================================
  const buildStage3PalmsAndVillas = () => {
    const { crown:frondsGeo, bark:trunkNon, arch, stem } = datePalm(rng(413));
    const leafMap=canvasTex(256,768,(ctx,w,h)=>{
      const rand=rng(392);
      ctx.fillStyle='#796435';
      ctx.fillRect(124,0,8,h);
      for(let i=0;i<46;i++) for(const side of [-1,1]){
        const t=.08+.85*(i+rand()*.45)/46;
        const x=w/2+side*(26+91*Math.sin(t*Math.PI)**.69)*(.87+.13*rand());
        const y=h*(1-t);
        const end=y-(.04+.095*t)*h;
        ctx.fillStyle='hsl('+(68+rand()*26)+',32%,'+(26+rand()*19)+'%)';
        ctx.beginPath();ctx.moveTo(128,y+7);
        ctx.quadraticCurveTo((128+x)/2,y-6,x,end);
        ctx.quadraticCurveTo((128+x)/2,y-24,128,y-7);
        ctx.fill();
      }
    });
    const foliage=windMat(new THREE.MeshStandardMaterial({
      map:leafMap,color:0x91ab80,side:THREE.DoubleSide,alphaTest:.34,roughness:.89,envMapIntensity:.35
    }),shared,.085,1.28,8.5);
    const stemMat=new THREE.MeshStandardMaterial({color:0x806348,roughness:.98});
    const palmFrondMat = windMat(new THREE.MeshStandardMaterial({
      color:0x91ab80,vertexColors:true, side:THREE.DoubleSide, roughness:.89,
      emissive:0x111706,emissiveIntensity:.16,envMapIntensity:.35
    }), shared, .085, 1.28, 8.5);
    const trunkMat = new THREE.MeshStandardMaterial({vertexColors:true,roughness:.98});
    // Keep all shoreline palms planted firmly on dry golf banks (zero palms wading inside the lake!)
    const palmSpots = [
      [-15.8, 29.0, 0.82], [-19.8, 21.5, 0.90], [-16.2, 12.6, 0.78], [-23.5, 31.5, 0.86],
      [15.8, 29.0, 0.84], [19.8, 21.5, 0.90], [16.2, 12.6, 0.78], [23.8, 30.8, 0.86],
      [14.5, -12.5, 0.84], [11.5, -24.0, 0.90], [28.0, -61.0, 0.86], [72.0, -6.0, 0.82],
      [104.0, -24.0, 0.90], [22.5, -2.5, 0.80], [-22.5, -2.0, 0.82], [-24.0, 10.5, 0.78]
    ];
    [blvdEast, blvdWest, blvdSouth].forEach((curve, ci) => {
      const cnt = ci === 2 ? 12 : 10;
      const pts = curve.getSpacedPoints(cnt);
      for (let i = 1; i < cnt; i++) {
        const p = pts[i], pPrev = pts[i - 1];
        const tx = p.x - pPrev.x, tz = p.z - pPrev.z, len = Math.hypot(tx, tz) || 1;
        const nx = -tz / len, nz = tx / len;
        for (const side of [-1, 1]) {
          const px = p.x + nx * 7.6 * side;
          const pz = p.z + nz * 7.6 * side;
          if (Math.hypot(px - CX, pz - CZ) < RING_OUT + 4.5 || isInLake(px, pz, 3)) continue;
          if (R() < 0.72) palmSpots.push([px, pz, 0.78 + R() * 0.42]);
        }
      }
    });

    const palmRandom = rng(219);
    const plantRow = spots => {
      if (!spots.length) return;
      const trunks = inst(trunkNon,trunkMat,spots.length,{shadow:true,receive:true});
      const leaves = inst(frondsGeo,palmFrondMat,spots.length,{shadow:true});
      const shadows = makeBlobs(spots.length);
      spots.forEach(([x,z,s],i) => {
        const y = Math.max(.04,terrainY(x,z));
        const scale = s*(.99+palmRandom()*.14);
        const m=TRS(x,y,z,palmRandom()*Math.PI*2,scale,scale*(.91+palmRandom()*.23),scale);
        trunks.setMatrixAt(i,m);
        leaves.setMatrixAt(i,m);
        tint(leaves,i,new THREE.Color().setHSL(.19+palmRandom()*.1,.29,.74+palmRandom()*.23));
        shadows.setMatrixAt(i,TRS(x,y+.015,z,0,3.9*s,1,3.9*s));
      });
      const distant=inst(arch,foliage,spots.length,{shadow:true});
      const stems=inst(stem,stemMat,spots.length,{shadow:true,receive:true});
      const placements=spots.map(([x,z,s],i)=>{
        const matrix=new THREE.Matrix4(), tint=new THREE.Color();
        leaves.getMatrixAt(i,matrix);
        leaves.getColorAt(i,tint);
        return {x,z,s,matrix,tint,near:null};
      });
      function selectDetail(){
        const eye=engine.camera.position;
        let changed=false;
        for(const tree of placements){
          const limit=tree.s*(tree.near?55:48);
          const near=(eye.x-tree.x)**2+(eye.y-6)**2+(eye.z-tree.z)**2 < limit*limit;
          if(tree.near!==near){ tree.near=near;changed=true; }
        }
        if(!changed)return;
        leaves.count=distant.count=0;
        for(const {matrix,tint,near} of placements){
          const fronds=near?leaves:distant, wood=near?trunks:stems;
          const i=fronds.count++;
          fronds.setMatrixAt(i,matrix);fronds.setColorAt(i,tint);
          wood.setMatrixAt(i,matrix);wood.count=fronds.count;
        }
        stems.count=distant.count;
        trunks.count=leaves.count;
        for(const m of [trunks,leaves,stems,distant]){
          m.visible=m.count>0;
          m.instanceMatrix.needsUpdate=true;
          if(m.instanceColor)m.instanceColor.needsUpdate=true;
          m.boundingSphere=null;
        }
      }
      distant.setColorAt(0,new THREE.Color());
      selectDetail();
      updaters.push(selectDetail);
      world.add(trunks,leaves,shadows,stems,distant);
    };
    const rows = Array.from({length:8},()=>[]);
    for (const spot of palmSpots) {
      const [x,z] = spot;
      if (isInLake(x,z,1.3)) continue;
      const band = Math.abs(x)>42 || Math.abs(z)>52 ? 4 : 0;
      rows[band+(x>0?1:0)+(z>20?2:0)].push(spot);
    }
    rows.forEach(plantRow);

    // 3 Bespoke Architectural Dubai Hills Villas + Illuminated Pools (warm desert sandstone tones, dark parapet reveals)
    const STUCCO = 0xD0C1AA, TRAV = 0xBCAD97, WOOD = 0x6E4E33, BRONZE = 0x352D27, ROOF = 0x3A3530;
    const v1 = { w: [], r: [], g: [] };
    v1.w.push(
      box(12.6, 3.2, 10.4, STUCCO, 0, 1.6, 0), box(8.8, 3.0, 8.4, 0xD8CAB6, 1.5, 4.7, -0.4),
      box(3.8, 2.7, 0.26, WOOD, 4.1, 1.35, 5.25), box(1.1, 3.2, 0.85, TRAV, -5.4, 1.6, 5.25),
      box(9.2, 0.18, 1.1, TRAV, 1.5, 3.25, 4.35), box(4.6, 0.16, 2.6, WOOD, -3.2, 3.2, 6.2)
    );
    v1.r.push(
      box(13.2, 0.34, 11.0, ROOF, 0, 3.35, 0), box(13.3, 0.10, 11.1, BRONZE, 0, 3.55, 0),
      box(9.4, 0.36, 9.0, ROOF, 1.5, 6.35, -0.4), box(9.5, 0.10, 9.1, BRONZE, 1.5, 6.56, -0.4),
      box(2.4, 0.85, 1.8, 0x938878, -2.0, 6.8, -1.5)
    );
    v1.g.push(box(7.2, 2.4, 0.16, 0xFFFFFF, -1.5, 1.6, 5.24), box(6.8, 2.1, 0.16, 0xFFFFFF, 1.5, 4.65, 3.84), box(0.16, 2.4, 6.2, 0xFFFFFF, 6.32, 1.6, -0.3));

    const v2 = { w: [], r: [], g: [] };
    v2.w.push(box(14.0, 3.4, 9.6, TRAV, 0, 1.7, 0), box(10.2, 3.1, 7.6, STUCCO, -1.2, 4.95, 0.2), box(0.6, 3.4, 4.2, BRONZE, 6.8, 1.7, 3.8), box(14.6, 0.24, 10.2, 0xC6B7A2, 0, 3.45, 0));
    for (let lx = -5.6; lx <= -2.0; lx += 0.45) v2.w.push(box(0.12, 3.0, 0.34, WOOD, lx, 4.95, 4.05));
    v2.r.push(box(10.8, 0.36, 8.2, ROOF, -1.2, 6.65, 0.2), box(10.9, 0.10, 8.3, BRONZE, -1.2, 6.86, 0.2), box(4.8, 0.24, 3.2, BRONZE, 4.4, 3.58, 3.2));
    v2.g.push(box(8.8, 2.5, 0.16, 0xFFFFFF, 1.4, 1.6, 4.84), box(5.4, 2.2, 0.16, 0xFFFFFF, 1.2, 4.95, 4.04), box(0.16, 2.4, 5.8, 0xFFFFFF, -7.02, 1.7, -0.2));

    const v3 = { w: [], r: [], g: [] };
    v3.w.push(box(13.2, 3.5, 6.2, 0xD4C6B2, 0, 1.75, 2.0), box(5.8, 3.5, 10.4, TRAV, -3.7, 1.75, -2.5), box(7.8, 2.9, 5.6, STUCCO, 1.8, 4.95, 2.0), box(5.6, 0.22, 1.6, WOOD, 2.6, 3.35, 5.6));
    v3.r.push(box(13.8, 0.34, 6.8, ROOF, 0, 3.65, 2.0), box(6.4, 0.34, 11.0, ROOF, -3.7, 3.65, -2.5), box(8.4, 0.34, 6.2, ROOF, 1.8, 6.55, 2.0), box(8.5, 0.10, 6.3, BRONZE, 1.8, 6.75, 2.0));
    v3.g.push(box(8.2, 2.7, 0.16, 0xFFFFFF, 1.6, 1.65, 5.14), box(6.0, 2.1, 0.16, 0xFFFFFF, 1.8, 4.95, 4.84), box(0.16, 2.6, 6.4, 0xFFFFFF, -6.62, 1.7, -2.5));

    const vWallTex = canvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#DED3C2';
      ctx.fillRect(0, 0, w, h);
      const r = rng(991);
      // Warm Roman travertine ashlar stone bands & subtle trowel stucco patina
      for (let y = 0; y < h; y += 32) {
        const shade = 206 + Math.floor(r() * 24);
        ctx.fillStyle = `rgb(${shade},${shade - 10},${shade - 22})`;
        ctx.fillRect(0, y + 1, w, 30);
        for (let k = 0; k < 5; k++) {
          ctx.fillStyle = r() > 0.5 ? 'rgba(138,122,100,0.12)' : 'rgba(255,248,236,0.16)';
          ctx.fillRect(0, y + 4 + r() * 22, w, 1.5);
        }
        ctx.fillStyle = 'rgba(92,80,66,0.22)';
        ctx.fillRect(0, y, w, 1);
      }
      for (let i = 0; i < 1800; i++) {
        ctx.fillStyle = r() > 0.5 ? 'rgba(255,248,238,0.14)' : 'rgba(96,82,68,0.12)';
        ctx.fillRect(r() * w, r() * h, 1.5, 1.5);
      }
    }, [1.5, 1.5]);
    const vGlassTex = canvasTex(256, 128, (ctx, w, h) => {
      const r = rng(442);
      ctx.fillStyle = '#18202B'; ctx.fillRect(0, 0, w, h);
      const cols = 4, cw = w / cols;
      for (let c = 0; c < cols; c++) {
        const x0 = c * cw;
        if (r() > 0.25) {
          const g = ctx.createLinearGradient(x0, 0, x0, h);
          g.addColorStop(0.0, '#FFE8BD');
          g.addColorStop(0.45, '#C88D50');
          g.addColorStop(1.0, '#2C1F14');
          ctx.fillStyle = g;
          ctx.fillRect(x0 + 3, 4, cw - 6, h - 8);
          // Sheer curtain edge silhouette
          ctx.fillStyle = 'rgba(24,18,14,0.34)';
          ctx.fillRect(x0 + 3, 4, 11, h - 8);
        }
        ctx.fillStyle = '#1E1813';
        ctx.fillRect(x0, 0, 3, h);
      }
    });
    const vWallMat = new THREE.MeshStandardMaterial({ map: vWallTex, vertexColors: true, roughness: 0.88, envMapIntensity: 0.38 });
    vWallMat.onBeforeCompile = (sh) => {
      sh.vertexShader = 'varying vec3 vVWp;\nvarying vec3 vVWN;\n' + sh.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvVWp = transformed;\nvVWN = abs(objectNormal);'
      );
      sh.fragmentShader = 'varying vec3 vVWp;\nvarying vec3 vVWN;\n' + sh.fragmentShader.replace(
        '#include <map_fragment>',
        `vec2 vwUv = vVWN.x > 0.5 ? vVWp.zy : (vVWN.z > 0.5 ? vVWp.xy : vVWp.xz);
         vec4 sampledDiffuseColor = texture2D(map, vwUv * 0.16);
         diffuseColor *= sampledDiffuseColor;`
      );
    };
    const vRoofMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.80, envMapIntensity: 0.34 });
    const vGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0x1A2028, metalness: 0.64, roughness: 0.05, clearcoat: 1.0,
      emissiveMap: vGlassTex, emissive: new THREE.Color(0xF6B262), emissiveIntensity: 0.72, envMapIntensity: 2.2
    });
    vGlassMat.onBeforeCompile = (sh) => {
      sh.vertexShader = 'varying vec3 vGWp;\nvarying vec3 vGWN;\n' + sh.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvGWp = transformed;\nvGWN = abs(objectNormal);'
      );
      sh.fragmentShader = 'varying vec3 vGWp;\nvarying vec3 vGWN;\n' + sh.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `vec2 gUv = vGWN.x > 0.5 ? vec2(vGWp.z * 0.14, (vGWp.y - 0.4) * 0.34) : vec2(vGWp.x * 0.14, (vGWp.y - 0.4) * 0.34);
         totalEmissiveRadiance *= texture2D(emissiveMap, gUv).rgb;`
      );
    };
    dyn.villaGlass.push(vGlassMat);

    // Deep side reveals, perimeter privacy hedges & warm architectural landscape walls!
    for (const [i,v] of [v1,v2,v3].entries()) {
      const rear=[-5.24,-4.84,-7.72][i], cx=i===2?-3.7:0;
      v.g.push(box(5,2.42,.14,0xffffff,cx,1.67,rear));
      for (let j=-3;j<=3;j++) v.w.push(box(.09,2.66,.38,BRONZE,cx+j*.81,1.67,rear-.1));
      v.r.push(box(5.82,.15,1.24,WOOD,cx,3.03,rear-.49));
      // Stone plinth extends into uneven ground, with a recessed reveal.
      v.w.push(box(17.6,1.56,15.4,0x706759,0,-.78,0));
      v.w.push(box(17.8,.14,15.6,0xb8a58b,0,.065,0));
      for(let j=0;j<9;j++) {
        v.w.push(box(.105,2.85,.23,BRONZE,cx-2.58+j*.645,1.62,rear-.18));
      }
      for(const side of [-1,1]){
        v.w.push(box(.55,.73,13.1,0x435634,side*8.16,.52,.3));
        v.w.push(box(.13,.54,13.4,0xab9d82,side*7.86,.34,.3));
      }
      // Landscaped perimeter low garden wall + lush Mediterranean cypress hedge strip
      v.w.push(box(17.8,0.82,0.34,TRAV,0,0.41,-7.65));
      v.w.push(box(0.34,0.82,15.6,TRAV,-8.75,0.41,0));
      v.w.push(box(0.34,0.82,15.6,TRAV,8.75,0.41,0));
      for (let j=0;j<6;j++) v.w.push(box(2,.09,.54,TRAV,2,.09,8.18+j*.72));
    }
    const variants = [v1, v2, v3].map(v => ({ geo: { w: mergeColored(v.w), r: mergeColored(v.r), g: mergeColored(v.g) }, spots: [] }));
    const villaCoords = [
      [-62, -16, 0.4], [-72, -46, 0.8], [-54, -76, 1.1], [-94, -26, 0.2], [-108, -62, 0.6],
      [-82, 14, -0.3], [-116, 10, 0.1], [-68, 56, 3.0], [-108, 54, 2.9], [-148, 52, 3.1],
      [-24, -92, 0.1], [8, -96, -0.15], [44, -90, -0.35], [82, -84, -0.5], [116, -72, -0.7],
      [-58, -116, 0.2], [-14, -124, 0.0], [32, -120, -0.2], [74, -114, -0.4], [118, -104, -0.6],
      [108, -32, -1.2], [102, 2, -1.4], [136, -12, -1.1], [82, 56, 3.1], [124, 62, 2.95], [164, 66, 2.85],
      [-46, 106, 0.05], [0, 104, 0.0], [46, 108, -0.05], [96, 118, -0.12], [-96, 114, 0.12]
    ];
    villaCoords.forEach(([x, z, ry], i) => {
      if (isBlocked(x, z)) return;
      variants[i % 3].spots.push({ x, z, ry, s: (0.90 + R() * 0.22) * 0.76 });
    });

    const pools = [];
    variants.forEach((v) => {
      const n = v.spots.length;
      if (!n) return;
      const wM = inst(v.geo.w, vWallMat, n, { shadow: true, receive: true });
      const rM = inst(v.geo.r, vRoofMat, n, { shadow: true });
      const gM = inst(v.geo.g, vGlassMat, n);
      v.spots.forEach((p, i) => {
        const ty = terrainY(p.x, p.z);
        const m = TRS(p.x, ty + 0.02, p.z, p.ry, p.s, 1, p.s).clone();
        wM.setMatrixAt(i, m); rM.setMatrixAt(i, m); gM.setMatrixAt(i, m);
        tint(wM, i, new THREE.Color().setHSL(0.09, 0.12, 0.85 + R() * 0.08));
        if (R() < 0.65 && ty < 0.25) pools.push(p);
        for (let k = 0; k < 2; k++) {
          const a = R() * Math.PI * 2, d = 10.5 + R() * 4.5;
          const tx = p.x + Math.cos(a) * d, tz = p.z + Math.sin(a) * d;
          if (!isBlocked(tx, tz)) treeSpots.push({ x: tx, z: tz, s: 0.65 + R() * 0.42, k: 0 });
        }
      });
      wM.instanceMatrix.needsUpdate = rM.instanceMatrix.needsUpdate = gM.instanceMatrix.needsUpdate = true;
      wM.instanceColor.needsUpdate = true;
      world.add(wM, rM, gM);
    });

    if (pools.length) {
      const poolMat = new THREE.MeshPhysicalMaterial({
        color: 0x1D6A7C, roughness: 0.06, metalness: 0.14, clearcoat: 1.0,
        emissive: new THREE.Color(0x0B3C4E), emissiveIntensity: 0.28, envMapIntensity: 1.8
      });
      const deckM = inst(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), sidewalkMat, pools.length);
      const poolM = inst(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), poolMat, pools.length);
      pools.forEach((p, i) => {
        const bx = -Math.sin(p.ry) * 8.6, bz = -Math.cos(p.ry) * 8.6;
        deckM.setMatrixAt(i, TRS(p.x + bx, 0.045, p.z + bz, p.ry, 8.6, 1, 5.2));
        poolM.setMatrixAt(i, TRS(p.x + bx, 0.06, p.z + bz, p.ry, 7.0, 1, 3.6));
      });
      deckM.instanceMatrix.needsUpdate = poolM.instanceMatrix.needsUpdate = true;
      world.add(deckM, poolM);
    }
  };

  // =========================================================================
  // STAGE 4: BOTANICAL LEAF-CLUSTER GROVES & SWAYING ORNAMENTAL GRASS
  // =========================================================================
  const buildStage4TreesAndGrass = () => {
    const leafClusterTex = engine.oliveClusterTex || createOliveFoliageClusterTexture();
    const canopyMat = windMat(new THREE.MeshStandardMaterial({
      map: leafClusterTex, color: 0xC6D8AE, emissive: new THREE.Color(0x283816), emissiveIntensity: 0.14,
      alphaTest: 0.32, side: THREE.DoubleSide, roughness: 0.72, metalness: 0.0, envMapIntensity: 0.52
    }), shared, 0.14, 1.45, 5.5);
    const barkMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94 });

    function buildBotanicalCrown(specs, seed) {
      const r = rng(seed);
      const cards = [];
      for (const [cx, cy, cz, w, h] of specs) {
        for (let pair = 0; pair < 2; pair++) {
          const g = new THREE.PlaneGeometry(w, h, 2, 2);
          const p = g.attributes.position;
          for (let i = 0; i < p.count; i++) {
            const x = p.getX(i), y = p.getY(i);
            p.setZ(i, -(x * x + y * y) * 0.09);
          }
          g.computeVertexNormals();
          g.rotateX((r() - 0.5) * 0.65);
          g.rotateY(pair * Math.PI * 0.52 + r() * Math.PI);
          g.rotateZ((r() - 0.5) * 0.45);
          g.translate(cx, cy, cz);
          cards.push(g);
        }
      }
      return mergeTextured(cards);
    }

    const oliveCrown = buildBotanicalCrown([
      [0.0, 3.8, 0.0, 3.6, 3.2], [1.3, 3.3, 0.5, 2.8, 2.5], [-1.3, 3.4, -0.5, 2.9, 2.6],
      [0.3, 4.6, -0.3, 2.9, 2.5], [-0.4, 3.1, 1.3, 2.7, 2.4], [0.7, 3.2, -1.2, 2.7, 2.4],
      [1.1, 4.1, -0.8, 2.4, 2.2], [-1.1, 4.0, 0.9, 2.5, 2.2]
    ], 103);
    const cypressCrown = buildBotanicalCrown([
      [0, 2.5, 0, 2.2, 2.4], [0, 3.8, 0, 2.3, 2.6], [0, 5.2, 0, 1.9, 2.4], [0, 6.4, 0, 1.4, 1.9]
    ], 209);
    const treeTrunkGeo = mergeColored([
      ...Array.from({length:8}, (_,j) => {
        const a = j * 2.39996, d = .68+.17*(j%3);
        return part(new THREE.CylinderGeometry(.017,.073,d*2.25,6).rotateZ(-.82),
          j%2 ? 0x665543 : 0x594734,d*.74*Math.cos(a),2.45+.22*(j%4),-d*.74*Math.sin(a),1,1,1,a,false);
      }),
      part(new THREE.CylinderGeometry(0.14, 0.27, 2.8, 7), 0x4E3F30, 0, 1.4, 0, 1, 1, 1, 0, false),
      part(new THREE.CylinderGeometry(0.07, 0.13, 1.7, 6).rotateZ(-0.48), 0x4E3F30, 0.48, 2.75, 0.14, 1, 1, 1, 0, false),
      part(new THREE.CylinderGeometry(0.07, 0.12, 1.6, 6).rotateZ(0.50), 0x4E3F30, -0.44, 2.70, -0.12, 1, 1, 1, 0, false),
      part(new THREE.CylinderGeometry(0.06, 0.10, 1.4, 6).rotateX(0.45), 0x4E3F30, 0.08, 2.85, 0.40, 1, 1, 1, 0, false)
    ]);

    const heroTrees = [
      [-26, 12, 1.15], [-31, 4, 1.28], [-29, -8, 1.22], [-37, -14, 1.35], [-44, -26, 1.25],
      [-25, -24, 1.18], [-18, -32, 1.10], [-36, -42, 1.38], [-54, -36, 1.42], [-28, 36, 1.08],
      [28, 8, 1.12], [32, -4, 1.22], [25, -36, 1.15], [16, -42, 1.18], [8, -46, 1.25],
      [-8, -42, 1.12], [58, -58, 1.34], [86, -16, 1.28], [94, -32, 1.35], [28, 38, 1.08]
    ];
    heroTrees.forEach(([x, z, s]) => treeSpots.push({ x, z, s, k: 0 }));

    const cellMap = new Map();
    const cellBusy = (x, z, spacing) => {
      const cx = Math.floor(x / spacing), cz = Math.floor(z / spacing);
      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          if (cellMap.has(`${cx + dx},${cz + dz}`)) return true;
        }
      }
      cellMap.set(`${cx},${cz}`, 1);
      return false;
    };
    // Seed groups around mature trees to form irregular groves along the fairways.
    const grove = rng(716);
    const wantTrees = Math.round(465 * Q);
    for (let tries = 0, got = 0; got < wantTrees && tries < wantTrees * 10; tries++) {
      const x = (R() * 2 - 1) * 290;
      const z = -165 + R() * 310;
      if (isBlocked(x, z) || cellBusy(x, z, 8.8)) continue;
      const inMainFairway = (Math.abs(x - 16) < 28 && z > -55 && z < -12) || (Math.abs(x + 28) < 22 && z > -64 && z < -28);
      if (inMainFairway && R() < 0.82) continue;
      treeSpots.push({ x, z, s: 0.72 + R() * 0.92, k: R() < 0.16 ? 1 : 0 });
      if (!inMainFairway && grove() < .42) {
        for(let n=0; n<3; n++){
          const a = grove()*Math.PI*2, radius = 3.8+grove()*3;
          const tx = x + radius*Math.cos(a), tz = z + radius*Math.sin(a);
          if(!isBlocked(tx,tz)) treeSpots.push({x:tx,z:tz,s:.55+grove()*.52,k:n===0 ? 1 : 0});
        }
      }
      got++;
    }

    const roundList = treeSpots.filter(t => t.k === 0);
    const tallList = treeSpots.filter(t => t.k === 1);
    // The remote groves keep their canopy and shadows. Omit twigs that
    // project to less than a pixel, retaining full trees along the camera path.
    const remoteStem = mergeColored([
      part(new THREE.CylinderGeometry(.10,.25,3.9,6,1,true),0x503d29,0,1.95,0,1,1,1,0,false),
      part(new THREE.CylinderGeometry(.055,.105,1.7,4,1,true).rotateZ(-.55),0x574432,.42,2.86,.12,1,1,1,0,false)
    ]);
    const addTreeGroup = (list, crown, distant) => {
      if (!list.length) return;
      const fol = inst(crown, canopyMat, list.length, { shadow: true });
      const trk = inst(distant ? remoteStem : treeTrunkGeo, barkMat, list.length, { shadow: true });
      const blb = makeBlobs(list.length);
      list.forEach((t, i) => {
        const ry = R() * Math.PI * 2;
        const ty = terrainY(t.x, t.z);
        const m = TRS(t.x, ty + 0.02, t.z, ry, t.s, t.s*(.97+.14*Math.sin(i*2.69)),t.s*(.95+.12*Math.cos(i*1.31)));
        fol.setMatrixAt(i, m);
        trk.setMatrixAt(i, m);
        blb.setMatrixAt(i, TRS(t.x, ty + 0.04, t.z, 0, 5.0 * t.s, 1, 5.0 * t.s));
        tint(fol, i, new THREE.Color().setHSL(0.24 + (R() - 0.5) * 0.06, 0.30 + R() * 0.16, 0.78 + R() * 0.32));
      });
      fol.instanceMatrix.needsUpdate = trk.instanceMatrix.needsUpdate = blb.instanceMatrix.needsUpdate = true;
      fol.instanceColor.needsUpdate = true;
      world.add(fol, trk, blb);
    };
    // Cull groves outside the camera frustum as groups, including their
    // detailed branches and shadow casters. Keep every visible tree intact.
    for (const [trees,crown] of [[roundList,oliveCrown],[tallList,cypressCrown]]) {
      const patches = Array.from({length:12}, () => []);
      for (const t of trees) {
        const column = THREE.MathUtils.clamp(Math.floor((t.x+180)/90),0,3);
        const row = THREE.MathUtils.clamp(Math.floor((t.z+120)/80),0,2);
        patches[column + 4*row].push(t);
      }
      for (const patch of patches) {
        addTreeGroup(patch.filter(t=>Math.hypot(t.x,t.z)<85),crown,false);
        addTreeGroup(patch.filter(t=>Math.hypot(t.x,t.z)>=85),crown,true);
      }
    }

    // Swaying ornamental grass tufts around shoreline & fairways
    const grassTex = canvasTex(128, 128, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      const r = rng(45);
      for (let i = 0; i < 32; i++) {
        const x = 12 + r() * 104, hgt = 44 + r() * 72, lean = (r() - 0.5) * 32;
        ctx.strokeStyle = `hsl(${82 + r() * 26},${34 + r() * 20}%,${22 + r() * 20}%)`;
        ctx.lineWidth = 2 + r() * 2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x, h);
        ctx.quadraticCurveTo(x + lean * 0.25, h - hgt * 0.6, x + lean, h - hgt);
        ctx.stroke();
      }
    });
    const q1 = new THREE.PlaneGeometry(1.3, 0.85); q1.translate(0, 0.425, 0);
    const q2 = q1.clone().rotateY(Math.PI * 0.5);
    const grassGeo = mergeTextured([q1, q2]);
    const grassMat = windMat(new THREE.MeshStandardMaterial({
      map: grassTex, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.94, envMapIntensity: 0.35
    }), shared, 0.14, 2.2, 0.85);

    const nGrass = Math.round(1200 * Q);
    const gm = inst(grassGeo, grassMat, nGrass);
    let gi = 0;
    for (let tries = 0; gi < nGrass && tries < nGrass * 6; tries++) {
      let x, z;
      if (R() < 0.45) {
        const a = R() * Math.PI * 2;
        const rad = 1.02 + R() * 0.28;
        x = 52 + Math.cos(a) * 36 * rad;
        z = -32 + Math.sin(a) * 20 * rad;
      } else {
        x = (R() * 2 - 1) * 95;
        z = -55 + R() * 120;
      }
      if (isBlocked(x, z)) continue;
      const gy = terrainY(x, z);
      gm.setMatrixAt(gi, TRS(x, gy + 0.02, z, R() * Math.PI * 2, 0.7 + R() * 0.8, 0.55 + R() * 0.75, 0.7 + R() * 0.8));
      tint(gm, gi, new THREE.Color().setHSL(0.22 + R() * 0.06, 0.30, 0.62 + R() * 0.28));
      gi++;
    }
    gm.count = gi;
    gm.instanceMatrix.needsUpdate = gm.instanceColor.needsUpdate = true;
    world.add(gm);
  };

  // =========================================================================
  // STAGE 5: DOWNTOWN DUBAI SKYLINE, BURJ KHALIFA, MOTES & SOARING BIRDS
  // =========================================================================
  const buildStage5SkylineAndAtmosphere = () => {
    const skyGroup = new THREE.Group();
    skyGroup.position.set(26, -.6, -421);
    skyGroup.scale.set(1,.75,1);
    world.add(skyGroup);

    const facadeTex = engine.cityFacadeTex || createMetropolisFacadeTexture();
    const emiTex = createSleekSkylineEmissiveTexture();

    // Soft atmospheric base-haze & aerial perspective integration so distant Downtown Dubai towers NEVER look like floating cardboard boxes!
    const injectSkylineAtmosphere = (mat) => {
      mat.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying float vSkyH;')
          .replace(
            '#include <begin_vertex>',
            '#include <begin_vertex>\nvec4 skWp = modelMatrix * vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\nskWp = modelMatrix * instanceMatrix * vec4(transformed, 1.0);\n#endif\nvSkyH = skWp.y;'
          );
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying float vSkyH;')
          .replace(
            '#include <fog_fragment>',
            `// Ground-level desert haze seamlessly anchors distant skyline bases into the horizon mist
            float baseHaze = 1.0 - smoothstep(-1.0, 18.0, vSkyH);
            float aerialMix = .24 + baseHaze * .31;
            gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, aerialMix);
            #include <fog_fragment>`
          );
      };
      return mat;
    };

    const skylineMat = injectSkylineAtmosphere(new THREE.MeshStandardMaterial({
      map: facadeTex, color: 0x9AA5B8, emissiveMap: emiTex, emissive: new THREE.Color(0xFFD99A),
      emissiveIntensity: 0.22, roughness: 0.42, metalness: 0.34, envMapIntensity: 0.95
    }));
    dyn.skylineMat = skylineMat;

    const bkMat = injectSkylineAtmosphere(new THREE.MeshStandardMaterial({
      map: facadeTex, color: 0xA8B2C4, emissiveMap: emiTex, emissive: new THREE.Color(0xFFE0A8),
      emissiveIntensity: 0.24, roughness: 0.36, metalness: 0.42, envMapIntensity: 1.1
    }));
    dyn.bkMat = bkMat;

    // Continuous urban low-rise base horizon belt connecting all skyline towers seamlessly to the ground!
    // Layered mid-rise blocks break up the base of the skyline. Window spacing
    // follows the building height instead of stretching a single floor.
    const district = rng(393);
    const blocks = [];
    for (let row=0; row<4; row++) {
      for (let j=0; j<68; j++) {
        const w=4+district()*6, h=2+district()*district()*12;
        const block=new THREE.BoxGeometry(w,h,6+district()*7);
        const uv=block.attributes.uv;
        for(let v=0;v<uv.count;v++) uv.setXY(v,uv.getX(v)*w/7,uv.getY(v)*h/26);
        block.rotateY(district()*.55); block.translate(j*10-340+district()*6,h*.5,38+row*21+district()*12);
        blocks.push(block);
      }
    }
    skyGroup.add(new THREE.Mesh(mergeTextured(blocks),skylineMat));

    // Streets follow the arc of the outer district. Leave the central
    // view through to Downtown clear. Each sector can be culled as a unit.
    for(let sector=0;sector<12;sector++) {
      const neighbourhood=[];
      const bearing=(sector+.5)*Math.PI/6;
      const cluster=.5+.5*Math.cos(bearing*4+.6);
      for(let j=0;j<42;j++) {
        const a=(sector+(j%14+district()*.65)/14)*Math.PI/6;
        const r=218+Math.floor(j/14)*47+district()*19;
        const x=r*Math.sin(a), z=r*Math.cos(a);
        const h=2+district()**2*(8+cluster*17)*(z<-150?.43:1);
        const w=4+district()*4, d=4+district()*5;
        const angle=Math.round(a*4)/4;
        const add=(width,height,depth,y)=>{
          const block=new THREE.BoxGeometry(width,height,depth);
          const uv=block.attributes.uv;
          for(let k=0;k<uv.count;k++)uv.setXY(k,uv.getX(k)*width/7,uv.getY(k)*height/22);
          block.rotateY(angle);block.translate(x,y,z);
          neighbourhood.push(block);
        };
        add(w,h+1,d,(h-1)*.5);
        add(w*.62,1.1,d*.55,h+.55);
        if(h>14)add(w*.33,1.28,d*.31,h+1.74);
      }
      world.add(new THREE.Mesh(mergeTextured(neighbourhood),skylineMat));
    }

    // Stepped spire and three radial wings.
    const bkGeos = [];
    const tiers = [
      { r: 5.0, h: 16, y: 8 }, { r: 4.1, h: 16, y: 24 }, { r: 3.3, h: 16, y: 40 },
      { r: 2.5, h: 16, y: 56 }, { r: 1.8, h: 16, y: 72 }, { r: 1.15, h: 15, y: 87.5 },
      { r: 0.60, h: 14, y: 102 }, { r: 0.14, h: 22, y: 120 }
    ];
    tiers.forEach((t, ti) => {
      bkGeos.push(new THREE.CylinderGeometry(t.r * 0.85, t.r, t.h, 6).translate(0, t.y, 0));
      if (ti < 5) {
        for (let w = 0; w < 3; w++) {
          const ang = (w * 2 * Math.PI) / 3 + ti * 0.18;
          bkGeos.push(new THREE.CylinderGeometry(t.r * 0.50, t.r * 0.60, t.h * 0.94, 6).translate(Math.cos(ang) * t.r * 0.72, t.y - 0.5, Math.sin(ang) * t.r * 0.72));
        }
      }
    });
    const bkGroup = new THREE.Group();
    bkGroup.add(new THREE.Mesh(mergeTextured(bkGeos), bkMat));
    const beaconMat = new THREE.MeshBasicMaterial({ color: 0xFF3322 });
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 8), beaconMat);
    beacon.position.y = 131.5;
    bkGroup.add(beacon);
    dyn.bkBeacons.push(beaconMat);
    skyGroup.add(bkGroup);

    const classes = [12, 19, 27, 34, 43, 54].map((h, ci) => {
      const parts = [];
      const base = new THREE.BoxGeometry(6.2, h, 6.2);
      base.translate(0, h * 0.5, 0);
      const uv0 = base.attributes.uv;
      for (let i = 0; i < uv0.count; i++) uv0.setXY(i, uv0.getX(i) * 0.85, uv0.getY(i) * (h / 24));
      parts.push(base);
      // Offset services, terraces and a narrow roof shadow distinguish silhouettes.
      parts.push(new THREE.BoxGeometry(6.4,.28,6.4).translate(0,h+.12,0));
      parts.push(new THREE.BoxGeometry(3.1,1.9,2.7).translate(-.74,h+.95,.7));
      if(ci%2)parts.push(new THREE.BoxGeometry(2.8,h*.71,5.5).translate(3.1,h*.355,.1));
      if(ci>=2)parts.push(new THREE.CylinderGeometry(.055,.085,5,6).translate(1.4,h*(ci>=3?1.22:1)+2.35,.1));
      // Add architectural stepped crowns on taller Downtown Dubai skyline silhouettes (eliminates flat cardboard boxes!)
      if (ci >= 3) {
        const crownH = h * 0.22;
        const crown = new THREE.BoxGeometry(4.4, crownH, 4.4);
        crown.translate(0, h + crownH * 0.5, 0);
        const uv1 = crown.attributes.uv;
        for (let i = 0; i < uv1.count; i++) uv1.setXY(i, uv1.getX(i) * 0.6, uv1.getY(i) * (crownH / 24));
        parts.push(crown);
      }
      return { g: mergeTextured(parts), list: [] };
    });
    const totalTowers = 245;
    for (let i = 0; i < totalTowers; i++) {
      const x = (R() * 2 - 1) * 280;
      const z = -48 + R() * 132;
      if (Math.abs(x) < 12 && Math.abs(z) < 14) continue;
      const cluster = Math.exp(-Math.pow(x / 95, 2));
      const ci = Math.min(5, Math.floor(Math.pow(R(), 1.65) * (1.6 + cluster * 4.4)));
      classes[ci].list.push({ x, z, sx: 0.65 + R() * 0.85, sz: 0.65 + R() * 0.85, ry: R() < 0.30 ? 0.35 : 0 });
    }
    classes.forEach(c => {
      if (!c.list.length) return;
      const m = inst(c.g, skylineMat, c.list.length);
      c.list.forEach((b, i) => {
        m.setMatrixAt(i, TRS(b.x, 0, b.z, b.ry, b.sx, .68+.58*Math.abs(Math.cos(i*3.64)), b.sz));
        tint(m, i, new THREE.Color().setHSL(0.58 + (R() - 0.5) * 0.04, 0.16, 0.72 + R() * 0.22));
      });
      m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true;
      skyGroup.add(m);
    });

    // Subtle golden-hour atmospheric motes & soaring twilight birds
    const count = Math.round(80 * Q);
    const pos = new Float32Array(count * 3);
    const seed = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (R() - 0.5) * 48;
      pos[i * 3 + 1] = 1.2 + R() * 34;
      pos[i * 3 + 2] = -6 + R() * 44;
      seed[i] = R() * Math.PI * 2;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const moteTex = canvasTex(32, 32, (ctx) => {
      const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
      g.addColorStop(0, 'rgba(255,232,190,0.9)');
      g.addColorStop(1, 'rgba(255,232,190,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, 32, 32);
    });
    const moteMat = new THREE.PointsMaterial({
      map: moteTex, size: 0.40, transparent: true, opacity: 0.32, depthWrite: false, blending: THREE.AdditiveBlending
    });
    dyn.motesMat = moteMat;
    world.add(new THREE.Points(moteGeo, moteMat));
    updaters.push((dt, el) => {
      const p = moteGeo.attributes.position;
      for (let i = 0; i < count; i++) {
        let y = p.getY(i) + dt * 0.22;
        if (y > 38) y = 1.2;
        p.setXYZ(i, p.getX(i) + Math.sin(el * 0.4 + seed[i]) * dt * 0.16, y, p.getZ(i));
      }
      p.needsUpdate = true;
    });

    // One animated flock. Vertices on the wings flex around the shoulder
    // while the breast, head and tail keep their shape in flight.
    const wingVertices = [];
    for (const sign of [-1,1]) {
      const leading = [[.042,.038,.084],[.29,.11,.092],[.52,.095,.035],[.79,.034,-.154]];
      const trailing = [[.042,0,-.11],[.29,.043,-.16],[.52,.06,-.15],[.79,.034,-.154]];
      const vertex = ([x,y,z]) => [x*sign,y,z];
      for (let j=0;j<3;j++) {
        wingVertices.push(...vertex(leading[j]),...vertex(trailing[j]),...vertex(leading[j+1]));
        if (j<2) wingVertices.push(...vertex(leading[j+1]),...vertex(trailing[j]),...vertex(trailing[j+1]));
      }
      wingVertices.push(0,0,-.11,sign*.042,.018,-.1,sign*.116,.028,-.32);
    }
    const wing = new THREE.BufferGeometry();
    wing.setAttribute('position',new THREE.Float32BufferAttribute(wingVertices,3));
    const bg = mergeColored([
      prep(wing,0x686567,false),
      part(new THREE.SphereGeometry(.078,10,7),0x98928a,0,0,0,1,.85,2.85,0,false),
      part(new THREE.SphereGeometry(.056,8,6),0xbcb6aa,0,.045,.18,1,1,1,0,false),
      part(new THREE.ConeGeometry(.022,.085,6).rotateX(Math.PI/2),0x9c7651,0,.041,.251,1,1,1,0,false)
    ]);
    const birdMat = new THREE.MeshStandardMaterial({vertexColors:true, roughness:.86, side:THREE.DoubleSide});
    birdMat.onBeforeCompile = shader => {
      shader.uniforms.uFlightTime = shared.uTime;
      shader.vertexShader = 'uniform float uFlightTime;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>', `vec3 transformed = position;
        float seed = float(gl_InstanceID) * 2.39996;
        float spread = max(abs(position.x)-.075,0.);
        float beat = smoothstep(-.4,.25,sin(uFlightTime*1.2+seed));
        float flap = .12 + .52*beat*sin(10.6*uFlightTime+seed-spread*1.4);
        transformed.y += spread*sin(flap);
        transformed.x -= sign(position.x)*spread*(1.-cos(flap));`
      );
    };
    const bn = Math.round(14 * Q);
    const bm = inst(bg,birdMat,bn,{dynamic:true});
    const birds = Array.from({length:bn}, () => ({
      r:55+R()*85, h:36+R()*34, sp:.035+R()*.045, a:R()*Math.PI*2, ph:R()*Math.PI*2
    }));
    const bank = new THREE.Euler(0,0,0,'YXZ');
    updaters.push((dt,el) => {
      birds.forEach((o,i) => {
        o.a += dt*o.sp;
        const x=Math.cos(o.a)*o.r+16, z=Math.sin(o.a)*o.r-48;
        bank.set(-.06*Math.cos(el*.8+o.ph),-o.a,.14+.12*Math.sin(el*.54+o.ph));
        _m.compose(_p.set(x,o.h+Math.sin(el*.8+o.ph)*2.2,z),_q.setFromEuler(bank),_s.setScalar(.88+.1*Math.cos(o.ph)));
        bm.setMatrixAt(i,_m);
      });
      bm.instanceMatrix.needsUpdate=true;
    });
    world.add(bm);
  };

  // Dynamic Time-of-Day Atmospheric Sync
  const setTime = (t) => {
    const sunset = sstep(t, 0.42, 0.72) * (1 - sstep(t, 0.76, 0.94));
    const night = sstep(t, 0.76, 0.96);
    const dusk = Math.max(sunset * 0.78, night);

    dyn.lamps.forEach(m => m.color.setRGB(lerp(0.55, 1.0, dusk), lerp(0.55, 0.86, dusk), lerp(0.52, 0.60, dusk)).multiplyScalar(lerp(1.0, 2.5, dusk)));
    dyn.lampHalos.forEach(m => { m.opacity = lerp(0.02, 0.72, dusk); });
    dyn.carLights.forEach(m => m.color.setScalar(lerp(0.75, 2.1, dusk)));
    if (dyn.carBeamMat) dyn.carBeamMat.opacity = lerp(0.02, 0.56, dusk);
    dyn.villaGlass.forEach(m => { m.emissiveIntensity = lerp(0.08, 1.32, dusk); });
    if (dyn.skylineMat) dyn.skylineMat.emissiveIntensity = lerp(0.10, 1.55, Math.max(sunset * 0.68, night));
    if (dyn.bkMat) dyn.bkMat.emissiveIntensity = lerp(0.10, 1.48, Math.max(sunset * 0.68, night));
    if (dyn.motesMat) dyn.motesMat.opacity = lerp(0.14, 0.36, sunset) * (1 - night * 0.65);
  };

  updaters.push((_dt, el) => {
    const pulse = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(el * 2.6), 4);
    dyn.bkBeacons.forEach(m => m.color.setRGB(1.0 * pulse, 0.14 * pulse, 0.10 * pulse));
  });

  const origTime = engine.setTimeOfDay.bind(engine);
  engine.setTimeOfDay = (n) => { origTime(n); setTime(engine.timeNorm); };

  const origUpdate = engine.update.bind(engine);
  engine.update = (dt, el, f) => {
    if (engine.active) {
      shared.uTime.value = el;
      const d = Math.min(0.05, dt || 0.016);
      for (let i = 0; i < updaters.length; i++) updaters[i](d, el);
    }
    origUpdate(dt, el, f);
  };

  // Run stages progressively across idle animation frames so startup never freezes!
  const stages = [
    buildStage1RoadsAndLamps,
    buildStage2CarsAndPeople,
    buildStage3PalmsAndVillas,
    buildStage4TreesAndGrass,
    buildStage5SkylineAndAtmosphere
  ];

  if (progressive && typeof requestAnimationFrame === 'function') {
    let idx = 0;
    const step = () => {
      if (idx >= stages.length) {
        setTime(engine.timeNorm);
        if (engine.requestShadowUpdate) engine.requestShadowUpdate();
        return;
      }
      try {
        stages[idx++]();
        // Compute tight bounding spheres & freeze world transforms on InstancedMeshes (dynamic cars/peds animate instanceMatrix, not mesh transform!)
        world.traverse((obj) => {
          if (obj.isInstancedMesh && !obj.userData._bsComputed) {
            if (obj.frustumCulled) {
              obj.computeBoundingSphere();
              obj.boundingSphere.radius += .5; // allow wind displacement
            }
            obj.updateMatrix();
            obj.matrixAutoUpdate = false;
            obj.userData._bsComputed = true;
          }
        });
        setTime(engine.timeNorm);
        if (engine.requestShadowUpdate) engine.requestShadowUpdate();
      } catch (err) {
        console.warn('world-plus stage error:', err);
      }
      requestAnimationFrame(() => requestAnimationFrame(step));
    };
    requestAnimationFrame(step);
  } else {
    stages.forEach(fn => fn());
    world.traverse((obj) => {
      if (obj.isInstancedMesh && !obj.userData._bsComputed) {
        if (obj.frustumCulled) obj.computeBoundingSphere();
        obj.updateMatrix();
        obj.matrixAutoUpdate = false;
        obj.userData._bsComputed = true;
      }
    });
    setTime(engine.timeNorm);
    if (engine.requestShadowUpdate) engine.requestShadowUpdate();
  }

  return { group: world, setTime };
}
