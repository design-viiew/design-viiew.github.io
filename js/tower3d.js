import { crescentGarden } from './planting.js';
// ============================================================================
// DESIGN VIEW — CENTRAL PARK TOWER IN MANHATTAN (CORONA VFB v4 + VOLUMETRIC CLOUDS)
// • Monumental 1:1 Architectural Scale Parity with Corona Master Reference
// • Hardware 4x WebGL2 MSAA + Corona Highlight Compress + AgX + Post-Tonemap
//   Corona VFB + Subpixel FXAA + Analytical Architectural GI/Cavity AO
// • True High-Altitude 3D Raymarched Volumetric Cloud-Sea Dive straight to Tower
// • True 3D Ray-Box Interior Mapping Rooms behind Physical Fresnel Low-E Glass
// • Transparent Double-Height Travertine Grand Lobby, Side Vehicular Portals,
//   Recessed Double-Height Planted Sky Loggias & 3D Origami Folded Copper Crown
// • Ultra-Batched Cross-Floor Instancing (~75 Draw Calls vs ~2,000 -> 60-120 FPS!)
// ============================================================================

import * as THREE from 'three';
import { createComposer, setSamples, ultraPixelRatio, balanceFrames, savedQuality } from './scene-pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';

import {
  SKY_VERTEX_SHADER,
  SKY_FRAGMENT_SHADER,
  VOLUMETRIC_CLOUD_SLAB_VERTEX_SHADER,
  VOLUMETRIC_CLOUD_SLAB_FRAGMENT_SHADER,
  CLOUD_BANK_VERTEX_SHADER,
  CLOUD_BANK_FRAGMENT_SHADER,
  SUN_SHAFT_VERTEX_SHADER,
  SUN_SHAFT_FRAGMENT_SHADER,
  OCEAN_VERTEX_SHADER,
  OCEAN_FRAGMENT_SHADER,
  POOL_CAUSTICS_VERTEX_SHADER,
  POOL_CAUSTICS_FRAGMENT_SHADER,
  GPU_PARTICLE_VERTEX_SHADER,
  GPU_PARTICLE_FRAGMENT_SHADER,
  CORONA_HDR_PRETONEMAP_SHADER,
  CORONA_VFB_SHADER
} from './shaders.js';

import {
  createCoronaHDRIEnvironment,
  createBrushedCopperMaps,
  createCurtainWallNormalMap,
  createOliveFoliageClusterTexture,
  deriveCoronaPBRMaps,
  createPavingMaps,
  createGolfTurfTexture,
  createGolfTurfNormalMap,
  createStoneMicroNormalMap,
  createMetropolisFacadeTexture,
  createSoftShadowDecalTexture
} from './pbr-textures.js';

import { buildWorldPlus } from './world-plus.js';

const IS_MOBILE = typeof matchMedia !== 'undefined' && (matchMedia('(pointer:coarse)').matches || window.innerWidth < 820);

function buildRoundedRectShape(w, d, r) {
  const s = new THREE.Shape();
  const hw = w * 0.5;
  const hd = d * 0.5;
  const cr = Math.min(r, hw - 0.05, hd - 0.05);
  s.moveTo(-hw + cr, -hd);
  s.lineTo(hw - cr, -hd);
  s.absarc(hw - cr, -hd + cr, cr, -Math.PI / 2, 0, false);
  s.lineTo(hw, hd - cr);
  s.absarc(hw - cr, hd - cr, cr, 0, Math.PI / 2, false);
  s.lineTo(-hw + cr, hd);
  s.absarc(-hw + cr, hd - cr, cr, Math.PI / 2, Math.PI, false);
  s.lineTo(-hw, -hd + cr);
  s.absarc(-hw + cr, -hd + cr, cr, Math.PI, Math.PI * 1.5, false);
  return s;
}

function buildRoundedRectPerimeterPoints(w, d, r, cornerSegs = 8) {
  const pts = [];
  const hw = w * 0.5;
  const hd = d * 0.5;
  const cr = Math.min(r, hw - 0.05, hd - 0.05);
  const corners = [
    { cx: hw - cr, cz: -hd + cr, a0: -Math.PI / 2, a1: 0 },
    { cx: hw - cr, cz: hd - cr, a0: 0, a1: Math.PI / 2 },
    { cx: -hw + cr, cz: hd - cr, a0: Math.PI / 2, a1: Math.PI },
    { cx: -hw + cr, cz: -hd + cr, a0: Math.PI, a1: Math.PI * 1.5 }
  ];
  for (const c of corners) {
    for (let i = 0; i <= cornerSegs; i++) {
      const a = c.a0 + (c.a1 - c.a0) * (i / cornerSegs);
      pts.push(new THREE.Vector2(c.cx + Math.cos(a) * cr, c.cz + Math.sin(a) * cr));
    }
  }
  return pts;
}

function buildOrganicLakeShape() {
  const s = new THREE.Shape();
  s.moveTo(-34, -4);
  s.bezierCurveTo(-30, -18, -6, -24, 16, -20);
  s.bezierCurveTo(36, -16, 48, -4, 46, 10);
  s.bezierCurveTo(44, 24, 20, 26, 4, 18);
  s.bezierCurveTo(-12, 11, -22, 18, -32, 10);
  s.bezierCurveTo(-38, 5, -37, 1, -34, -4);
  return s;
}

function seededRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function mergeBufferGeometriesSimple(geos) {
  const nonIdx = geos.map((g) => {
    const c = g.index ? g.toNonIndexed() : g.clone();
    if (!c.attributes.normal) c.computeVertexNormals();
    return c;
  });
  let total = 0;
  nonIdx.forEach((g) => { total += g.attributes.position.count; });
  const pos = new Float32Array(total * 3);
  const nrm = new Float32Array(total * 3);
  let off = 0;
  for (const g of nonIdx) {
    pos.set(g.attributes.position.array, off * 3);
    nrm.set(g.attributes.normal.array, off * 3);
    off += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  return out;
}

function hash2D(ix, iz) {
  const s = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}
function valueNoise2D(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  const a = hash2D(ix, iz), b = hash2D(ix + 1, iz);
  const c = hash2D(ix, iz + 1), d = hash2D(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}
function fbmNoise2D(x, z) {
  let v = 0, amp = 0.52, freq = 1.0;
  for (let i = 0; i < 4; i++) {
    v += amp * (valueNoise2D(x * freq, z * freq) * 2.0 - 1.0);
    freq *= 2.04;
    amp *= 0.48;
  }
  return v;
}
export function sampleTerrainHeight(x, z) {
  const dCenter = Math.hypot(x, z - 12);
  if (dCenter < 46) return 0;
  const dLake = Math.hypot((x - 56) / 56, (z + 34) / 36);
  if (dLake < 1.18) return 0;
  if (z > 62 && z < 118) return 0;
  if (z > -2 && z < 44 && Math.abs(x) < 280) return 0;
  if (Math.abs(x) < 15 && z > 20 && z < 84) return 0;

  const maskCenter = THREE.MathUtils.smoothstep(dCenter, 46, 76);
  const maskLake = THREE.MathUtils.smoothstep(dLake, 1.18, 1.68);
  const maskSouth = 1.0 - THREE.MathUtils.smoothstep(Math.abs(z - 88), 26, 46);
  const maskEW = 1.0 - THREE.MathUtils.smoothstep(Math.abs(z - 21), 22, 42);
  const mask = maskCenter * maskLake * Math.max(0, 1.0 - maskSouth) * Math.max(0, 1.0 - maskEW);
  if (mask <= 0.001) return 0;

  const hills = fbmNoise2D(x * 0.011 + 3.1, z * 0.011 - 1.7) * 3.2 + fbmNoise2D(x * 0.028, z * 0.028) * 0.80;
  return Math.max(0, (hills + 1.05) * 0.82) * mask;
}

// Compile for the same linear render target as the first composer pass.
// Queue programs together so a cold shader cache doesn't block the page per material.
export async function prepareScene(engine) {
  const { renderer, scene, camera, msaaTarget } = engine;
  // Include the batched city and planting in the same parallel compile queue.
  engine.ensureWorldPlus?.(false);
  if (!renderer.extensions.has('KHR_parallel_shader_compile')) return;
  const previous = renderer.getRenderTarget();
  let compiling;
  try {
    renderer.setRenderTarget(msaaTarget);
    const queue = [renderer.compileAsync(scene, camera)];
    // Postprocessing draws without scene lights, and only FXAA targets the screen.
    const fx = new THREE.Scene();
    const bloom = engine.bloomPass;
    const materials = [engine.hdrPrePass?.material, engine.vfbPass?.material,
      ...(bloom?.enabled ? [bloom.materialHighPassFilter,
        ...bloom.separableBlurMaterials, bloom.compositeMaterial, bloom.blendMaterial] : [])
    ].filter(Boolean);
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), materials);
    fx.add(quad);
    if (materials.length) queue.push(renderer.compileAsync(fx, camera));
    if (engine.fxaaPass?.enabled) {
      renderer.setRenderTarget(null);
      quad.material = engine.fxaaPass.material;
      queue.push(renderer.compileAsync(fx, camera));
    }
    compiling = Promise.all(queue).finally(() => quad.geometry.dispose());
  } finally {
    renderer.setRenderTarget(previous);
  }
  await compiling;
}

export class ParametricTowerEngine {
  constructor(container, callbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;
    // Monumental architectural proportions calibrated 1:1 to Central Park Tower Corona Master Render!
    this.totalFloors = 40;
    this.floorH = 1.36;
    this.podiumH = 5.6;

    this.archMode = 'redesigned';
    this.unitFilter = 'ALL';
    this.hoveredFloor = null;
    this.selectedFloor = 40;
    this.elevatorFloor = 40;
    this.timeNorm = 0.72;
    this.weather = 'clear';
    this.autoOrbit = true;
    this.active = true;

    const initAspect = (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight);
    const portrait = initAspect < 0.85;
    this.azimuth = 1.20;
    this.targetAzimuth = 1.20;
    this.polar = 1.38;
    this.targetPolar = 1.38;
    this.radius = portrait ? 172 : 154;
    this.targetRadius = this.radius;
    this.lookY = portrait ? 29.0 : 33.0;
    this.targetLookY = this.lookY;
    this.lookOffset = new THREE.Vector3(0, 0, 0);
    this.targetLookOffset = new THREE.Vector3(0, 0, 0);
    this.targetFov = portrait ? 44 : 38;
    this.cloudDiveProgress = 1.0;

    this.clipPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 999);

    this.floorRecords = [];
    this.beacons = [];
    this.fountainJets = [];
    this.cloudMeshes = [];
    this.cloudSlabMeshes = [];
    this.voronoiProgress = 0;
    this.lightningFlash = 0;
    this.nextLightningTime = 2.6;
    this._reflectFrame = 0;
    this.sampleTerrainHeight = sampleTerrainHeight;
    this._shadowDirty = true;
    this._lastShadowTime = 0;
    this._sharedRoomUniforms = {
      uInteriorGlow: { value: 0.72 },
      uTimeNorm: { value: 0.72 }
    };

    this._initThree();
    this._initPlanarReflector();
    this._buildSkyAndLandscape();
    this._buildIntroClouds();
    this._buildParkSetting();
    this._buildGpuParticles();
    this._buildFractalLightning();
    this._buildTowerMassing();
    this._buildProximityArcs();
    this.stackingPlanOn = false;
    this._stackingStatusFn = null;
    this._solarCustom = null;
    this.worldPlus = null;
    this._worldPlusDeferred = true;
    this._frameNum = 0;
    this._bindEvents();
  }

  ensureWorldPlus(progressive = true) {
    if (this.worldPlus || !this._worldPlusDeferred) return;
    this._worldPlusDeferred = false;
    try {
      this.worldPlus = buildWorldPlus(this, { progressive });
    } catch (e) {
      console.warn('world-plus skipped:', e);
    }
  }

  requestShadowUpdate() {
    this._shadowDirty = true;
  }

  _getEnvMap(key) {
    if (this.envMaps[key]) return this.envMaps[key];
    const tMap = { day: 0.22, dusk: 0.72, night: 0.95 };
    this.envMaps[key] = createCoronaHDRIEnvironment(this.renderer, tMap[key] ?? 0.72, { width: 256, height: 128 });
    return this.envMaps[key];
  }

  _initThree() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const savedQ = savedQuality();
    this.qualityMode = savedQ;
    const isSmooth = savedQ === 'smooth';

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x827F91, 0.00078);
    this.camera = new THREE.PerspectiveCamera(this.targetFov, w / Math.max(1, h), 0.6, 1550);

    // antialias: false on default backbuffer because EffectComposer uses dedicated 4x WebGL2 MSAA target!
    this.renderer = new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: 'high-performance',
      alpha: false
    });
    const dpr = isSmooth
      ? Math.min(window.devicePixelRatio || 1, 1.0)
      : ultraPixelRatio(IS_MOBILE);
    this.dpr = dpr;
    this.nativeRatio = ultraPixelRatio(IS_MOBILE);
    this.maxAniso = Math.min(16, this.renderer.capabilities.getMaxAnisotropy());
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h);
    this.renderer.toneMapping = THREE.AgXToneMapping !== undefined ? THREE.AgXToneMapping : THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.98;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.localClippingEnabled = false;

    this.container.innerHTML = '';
    this.container.appendChild(this.renderer.domElement);

    const isWebGL2 = this.renderer.capabilities.isWebGL2;
    const rtWidth = Math.max(1, Math.floor(w * dpr));
    const rtHeight = Math.max(1, Math.floor(h * dpr));
    this.msaaTarget = new THREE.WebGLRenderTarget(rtWidth, rtHeight, {
      type: THREE.HalfFloatType,
      resolveDepthBuffer: false,
      samples: isWebGL2 && savedQ === 'ultra' ? (IS_MOBILE ? 2 : 4) : 0
    });

    // PHYSICALLY CORRECT CORONA VFB PIPELINE:
    // 1. RenderPass (Linear HDR 4x MSAA)
    // 2. UnrealBloomPass (Restrained HDR threshold 1.38)
    // 3. Corona HDR Pre-Tonemap Pass (Highlight Compress = 2.35 + Optical Sun Glare)
    // 4. AgX and sRGB transfer share the preceding shader.
    // 5. Corona VFB Post-Tonemap Pass (Cloud Immersion Veil + Halo-Free CAS + Filmic Toe + Blue-Noise Dither)
    // 6. Subpixel FXAA runs only on targets without MSAA.
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.08, 0.36, 1.38);
    this.bloomPass.enabled = !isSmooth;

    this.hdrPrePass = new ShaderPass(CORONA_HDR_PRETONEMAP_SHADER);
    this.hdrPrePass.uniforms.uResolution.value = [rtWidth, rtHeight];
    this.hdrPrePass.uniforms.uHighlightCompress.value = 2.35;
    this.hdrPrePass.uniforms.uGlare.value = isSmooth ? 0.05 : 0.11;
    this.composer = createComposer(this, w, h);

    // Fold AgX and display transfer into the last linear-light pass.
    this.hdrPrePass.material.toneMapped = false;
    this.hdrPrePass.uniforms.toneMappingExposure = { value:this.renderer.toneMappingExposure };

    this.vfbPass = new ShaderPass(CORONA_VFB_SHADER);
    this.vfbPass.uniforms.uResolution.value = [rtWidth, rtHeight];
    this.vfbPass.uniforms.uSharpness.value = savedQ === 'auto' ? .62 : 0.38;
    this.vfbPass.uniforms.uContrast.value = 1.13;
    this.vfbPass.uniforms.uSaturation.value = 1.05;
    this.vfbPass.uniforms.uWarmth.value = 0.003;
    this.vfbPass.uniforms.uVignette.value = 0.14;
    this.vfbPass.uniforms.uGrain.value = 0.0038;
    this.vfbPass.uniforms.uCloudImmersion.value = 0.0;
    this.vfbPass.uniforms.uTimeNorm.value = this.timeNorm;
    this.vfbPass.uniforms.uResolveEdges.value = savedQ === 'auto' ? 1 : 0;
    this.composer.addPass(this.vfbPass);

    this.fxaaPass = new ShaderPass(FXAAShader);
    this.fxaaPass.material.uniforms['resolution'].value.set(1 / rtWidth, 1 / rtHeight);
    this.fxaaPass.enabled = isSmooth;
    this.composer.addPass(this.fxaaPass);

    this.envMaps = {
      dusk: this.callbacks.duskSource ? this._filterSunset(this.callbacks.duskSource) : createCoronaHDRIEnvironment(this.renderer, 0.72, { width: 256, height: 128 })
    };
    this.envTexture = this.envMaps.dusk;
    this.scene.environment = this.envTexture;

    this.hemiLight = new THREE.HemisphereLight(0xC2D7FA, 0x2A2118, 0.80);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xFFCA8C, 2.90);
    this.sunLight.position.set(82, 38, 72);
    this.sunLight.castShadow = true;
    const sRes = (IS_MOBILE || isSmooth) ? 2048 : 4096;
    this.sunLight.shadow.mapSize.set(sRes, sRes);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 310;
    this.sunLight.shadow.camera.left = -58;
    this.sunLight.shadow.camera.right = 58;
    this.sunLight.shadow.camera.top = 78;
    this.sunLight.shadow.camera.bottom = -46;
    this.sunLight.shadow.bias = -0.00020;
    this.sunLight.shadow.normalBias = 0.020;
    this.scene.add(this.sunLight);

    this.fillLight = new THREE.DirectionalLight(0x769EE2, 0.82);
    this.fillLight.position.set(-76, 46, -58);
    this.scene.add(this.fillLight);

    this.podiumGlow = new THREE.PointLight(0xFFB35C, 5.2, 38, 1.4);
    this.podiumGlow.position.set(0, 4.78, 11.72);
    this.scene.add(this.podiumGlow);

    this.fountainGlow = new THREE.PointLight(0xFFDEB0, 2.4, 20, 1.5);
    this.fountainGlow.position.set(0, 1.97, 23.0);
    this.scene.add(this.fountainGlow);

    this.crownGlow = new THREE.PointLight(0xEB9C4C, 3.0, 38);
    this.crownGlow.position.set(-3.2, this.podiumH + this.totalFloors * this.floorH + 3.4, 1.2);
    this.scene.add(this.crownGlow);

    this.raycaster = new THREE.Raycaster();
    this.pointerNDC = new THREE.Vector2(-99, -99);

    const loader = new THREE.TextureLoader();
    const maxA = this.maxAniso;
    // Tiny 1x1 warm neutral placeholder so the tower boots immediately without waiting on 533 KB of PBR stone/oak!
    const makeNeutralTex = (r, g, b) => {
      const data = new Uint8Array([r, g, b, 255]);
      const t = new THREE.DataTexture(data, 1, 1);
      t.colorSpace = THREE.SRGBColorSpace;
      t.needsUpdate = true;
      return t;
    };
    this.travertineTex = makeNeutralTex(220, 208, 190);
    this.oakTex = makeNeutralTex(178, 138, 98);
    // Keep the same shader variant before and after worker-generated maps arrive.
    this.neutralRoughness = makeNeutralTex(255,255,255);
    this.neutralRoughness.colorSpace = THREE.NoColorSpace;
    this._sharedRoomUniforms.uDistrict = { value: loader.load('assets/park-horizon.jpg') };
    const district = this._sharedRoomUniforms.uDistrict.value;
    district.colorSpace = THREE.SRGBColorSpace;
    district.wrapS = THREE.MirroredRepeatWrapping;
    setTimeout(() => {
      loader.load('assets/corona-travertine.webp', async (tex) => {
        tex.wrapS = THREE.MirroredRepeatWrapping;
        tex.wrapT = THREE.MirroredRepeatWrapping;
        tex.repeat.set(4, 1.8);
        tex.anisotropy = maxA;
        tex.colorSpace = THREE.SRGBColorSpace;
        const oldTrav = this.travertineTex;
        if (this.scene) {
          this.scene.traverse((obj) => {
            if (obj.material && obj.material.map === oldTrav && !obj.material.transparent) {
              obj.material.map = tex;
              obj.material.needsUpdate = true;
            }
          });
        }
        this.travertineTex = tex;
        const pbr = await deriveCoronaPBRMaps(tex.image, { strength: 2.3, roughMin: 0.42, roughMax: 0.80, repeat: [4, 1.8], anisotropy: maxA });
        this.travertineDetail = pbr;
        if (this.slabMatBase && !this.slabMatBase.transparent) {
          this.slabMatBase.map = tex;
          this.slabMatBase.normalMap = pbr.normalMap;
          this.slabMatBase.roughnessMap = pbr.roughnessMap;
          this.slabMatBase.roughness = 1.0;
          this.slabMatBase.needsUpdate = true;
        }
      });
      loader.load('assets/corona-oak-plank.webp', async (tex) => {
        tex.wrapS = THREE.MirroredRepeatWrapping;
        tex.wrapT = THREE.MirroredRepeatWrapping;
        tex.repeat.set(2, 2);
        tex.anisotropy = maxA;
        tex.colorSpace = THREE.SRGBColorSpace;
        const oldOak = this.oakTex;
        if (this.scene) {
          this.scene.traverse((obj) => {
            if (obj.material && obj.material.map === oldOak) {
              obj.material.map = tex;
              obj.material.needsUpdate = true;
            }
          });
        }
        this.oakTex = tex;
        this.soffitDetail = await deriveCoronaPBRMaps(tex.image, {
          strength:1.8,roughMin:.39,roughMax:.77,repeat:[2,2],anisotropy:maxA
        });
        if (this.oakSoffitMat) {
          Object.assign(this.oakSoffitMat,this.soffitDetail);
          this.oakSoffitMat.roughness = 1;
          this.oakSoffitMat.needsUpdate = true;
        }
      });
    }, 0);
    this.oliveClusterTex = createOliveFoliageClusterTexture();
    this.oliveClusterTex.anisotropy = maxA;

    this.stoneNormalTex = createStoneMicroNormalMap();
    this.stoneNormalTex.anisotropy = maxA;
    this.copperMaps = createBrushedCopperMaps();
    this.curtainWallMaps = { normalMap: createCurtainWallNormalMap() };

    this.pavingMaps = createPavingMaps();
    this.turfTex = createGolfTurfTexture();
    this.turfTex.anisotropy = maxA;
    this.turfNormalTex = createGolfTurfNormalMap();
    this.turfNormalTex.anisotropy = maxA;
    this.cityFacadeTex = createMetropolisFacadeTexture();
    this.cityFacadeTex.anisotropy = maxA;
    this.shadowDecalTex = createSoftShadowDecalTexture();
  }

  // =========================================================================
  // ANALYTICAL CORONA ARCHITECTURAL CAVITY & CONTACT AMBIENT OCCLUSION
  // Zero-pass, noise-free GI grounding at plinths, slab soffits & recesses!
  // =========================================================================
  _injectCoronaArchitecturalAO(mat, mode = 'facade') {
    const pH = this.podiumH.toFixed(2);
    const fH = this.floorH.toFixed(2);
    mat.customProgramCacheKey = () => 'dv-corona-arch-ao-' + mode;
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vAoWorldPos;\nvarying vec3 vAoWorldNorm;')
        .replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nvec4 aoWp = modelMatrix * vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\naoWp = modelMatrix * instanceMatrix * vec4(transformed, 1.0);\n#endif\nvAoWorldPos = aoWp.xyz;\nvAoWorldNorm = normalize(mat3(modelMatrix) * objectNormal);'
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vAoWorldPos;\nvarying vec3 vAoWorldNorm;')
        .replace(
          '#include <aomap_fragment>',
          `#include <aomap_fragment>
          float coronaAO = 1.0;
          // Ground-contact plinth & kerb ambient occlusion
          coronaAO *= mix(0.54, 1.0, smoothstep(0.0, 1.25, vAoWorldPos.y));
          // Podium roof-terrace base junction AO
          if (vAoWorldPos.y > ${pH} - 0.15 && vAoWorldPos.y < ${pH} + 1.1) {
            coronaAO *= mix(0.68, 1.0, smoothstep(0.0, 0.95, abs(vAoWorldPos.y - ${pH})));
          }
          ${mode === 'facade' ? `
          // Under-slab soffit & balcony crease GI occlusion along tower shaft
          if (vAoWorldPos.y > ${pH} + 0.1) {
            float flFrac = fract((vAoWorldPos.y - ${pH}) / ${fH});
            float underSlab = smoothstep(0.98, 0.76, flFrac);
            float floorBase = smoothstep(0.0, 0.16, flFrac);
            coronaAO *= mix(0.66, 1.0, (1.0 - underSlab * 0.42) * (0.72 + 0.28 * floorBase));
          }
          // Central core intersection crease AO
          float coreCrease = smoothstep(0.0, 1.6, abs(vAoWorldPos.x + 1.45));
          coronaAO *= mix(0.72, 1.0, coreCrease);
          ` : ''}
          ${mode === 'plaza' ? `
          // The parked sedan and basin are fixed in the arrival court.
          // Their broad contact penumbra survives grazing angles and night lighting.
          vec2 localCar = mat2(.974,-.228,.228,.974) * (vAoWorldPos.xz - vec2(3.48,13.8));
          vec2 hull = max(abs(localCar) - vec2(1.27,.41),0.);
          float carShade = 1. - smoothstep(.0,.72,length(hull));
          float basinShade = 1. - smoothstep(4.88,5.53,length(vAoWorldPos.xz - vec2(0.,23.)));
          float entryShade = (1.-smoothstep(9.5,12.8,vAoWorldPos.z)) * (1.-smoothstep(5.,7.,abs(vAoWorldPos.x)));
          float contact = 1.-max(.76*carShade,max(.56*basinShade,.38*entryShade));
          reflectedLight.directDiffuse *= contact;
          reflectedLight.directSpecular *= contact;
          reflectedLight.indirectSpecular *= contact;
          coronaAO *= contact;
          ` : ''}
          reflectedLight.indirectDiffuse *= coronaAO;
          reflectedLight.indirectSpecular *= mix(0.55, 1.0, coronaAO);`
        );
    };
    return mat;
  }

  _initPlanarReflector() {
    const res = IS_MOBILE ? 384 : 512;
    this.reflectTarget = new THREE.WebGLRenderTarget(res, res, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      type: THREE.UnsignedByteType,
      depthBuffer: true
    });
    this.reflectCamera = new THREE.PerspectiveCamera();
    this._waterFrustum = new THREE.Frustum();
    this._waterBounds = new THREE.Box3();
    this._waterVP = new THREE.Matrix4();
    this.reflectMatrix = new THREE.Matrix4();
    this._reflectBias = new THREE.Matrix4().set(
      0.5, 0.0, 0.0, 0.5,
      0.0, 0.5, 0.0, 0.5,
      0.0, 0.0, 0.5, 0.5,
      0.0, 0.0, 0.0, 1.0
    );
    this._reflectPlaneY = 0.14;
    this._viewPlane = new THREE.Plane();
    this._clipVector = new THREE.Vector4();
    this._clipCorner = new THREE.Vector4();
    this._reflectClipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -this._reflectPlaneY);
    this._tmpReflTarget = new THREE.Vector3();
  }

  _renderPlanarReflection() {
    if (this.qualityMode === 'smooth') return;
    if (!this.reflectTarget || !this.golfLake) return;
    // Skip planar water reflection while high up inside thick clouds during intro dive (saves 50% GPU during dive!)
    if (this.cloudDiveProgress < 0.35) return;
    // Only the lake and fountain sample this texture. No extra scene render
    // when the camera is looking at the crown or a close-up of the facade.
    this.camera.updateMatrixWorld();
    this._waterVP.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    this._waterFrustum.setFromProjectionMatrix(this._waterVP);
    if (!this._waterFrustum.intersectsBox(this._waterBounds.setFromObject(this.golfLake)) &&
        (!this.ftnWaterMesh || !this._waterFrustum.intersectsBox(this._waterBounds.setFromObject(this.ftnWaterMesh)))) {
      this._reflectFrame = 0;
      return;
    }
    if (!this._lastReflCam) this._lastReflCam = new THREE.Vector3(999, 999, 999);
    const travel = this._lastReflCam.distanceToSquared(this.camera.position);
    this._reflectFrame++;
    const forceInit = this._reflectFrame <= 2;
    // Reuse the last projective texture for small displacements. Refresh
    // promptly on fast drags, lighting changes and the first visible frame.
    const cadence = travel > 0.05 ? 4 : 12;
    if (!forceInit && this._frameNum - this._lastReflectionFrame < cadence) return;
    this._lastReflectionFrame = this._frameNum;
    this._lastReflCam.copy(this.camera.position);

    const planeY = this._reflectPlaneY;
    const cam = this.camera;
    const rCam = this.reflectCamera;
    rCam.fov = cam.fov;
    rCam.aspect = cam.aspect;
    rCam.near = cam.near;
    rCam.far = cam.far;
    rCam.updateProjectionMatrix();
    if (cam.view?.enabled) {
      rCam.projectionMatrix.copy(cam.projectionMatrix);
      rCam.projectionMatrixInverse.copy(cam.projectionMatrixInverse);
    }

    rCam.position.set(cam.position.x, 2 * planeY - cam.position.y, cam.position.z);
    this._tmpReflTarget.set(this.lookOffset.x, 2 * planeY - this.lookY, this.lookOffset.z);
    rCam.up.set(0, -1, 0);
    rCam.lookAt(this._tmpReflTarget);
    rCam.updateMatrixWorld();

    this.reflectMatrix.copy(this._reflectBias);
    this.reflectMatrix.multiply(rCam.projectionMatrix);
    this.reflectMatrix.multiply(rCam.matrixWorldInverse);

    if (this.oceanMat) this.oceanMat.uniforms.uReflectMatrix.value.copy(this.reflectMatrix);
    if (this.poolCausticsMat) this.poolCausticsMat.uniforms.uReflectMatrix.value.copy(this.reflectMatrix);

    const wpGroup = this.worldPlus && this.worldPlus.group ? this.worldPlus.group : null;
    const prevLakeVis = this.golfLake.visible;
    const prevFtnVis = this.ftnWaterMesh ? this.ftnWaterMesh.visible : true;
    const prevWpVis = wpGroup ? wpGroup.visible : true;
    const prevCloudVis = this.cloudGroup ? this.cloudGroup.visible : true;
    const prevFtnPts = this.fountainParticles ? this.fountainParticles.visible : true;
    const prevAtmosPts = this.atmosParticles ? this.atmosParticles.visible : true;
    const prevArcsVis = this.arcsGroup ? this.arcsGroup.visible : true;
    // Clip the reflection with an oblique near plane, retaining the same
    // light, shadow and material programs that the main camera uses.
    const eye = this._viewPlane.copy(this._reflectClipPlane).applyMatrix4(rCam.matrixWorldInverse);
    const v = this._clipVector.set(eye.normal.x,eye.normal.y,eye.normal.z,eye.constant);
    const corner = this._clipCorner.set(Math.sign(v.x),Math.sign(v.y),1,1).applyMatrix4(rCam.projectionMatrixInverse);
    const denom = v.dot(corner);
    if (denom > .001) {
      v.multiplyScalar(2 / denom);
      const p = rCam.projectionMatrix.elements;
      p[2]=v.x; p[6]=v.y; p[10]=v.z+1; p[14]=v.w;
      rCam.projectionMatrixInverse.copy(rCam.projectionMatrix).invert();
    }
    const pendingShadow = this.renderer.shadowMap.needsUpdate;
    const prevRT = this.renderer.getRenderTarget();

    this.golfLake.visible = false;
    if (this.ftnWaterMesh) this.ftnWaterMesh.visible = false;
    if (wpGroup) wpGroup.visible = false;
    if (this.cloudGroup) this.cloudGroup.visible = false;
    if (this.fountainParticles) this.fountainParticles.visible = false;
    if (this.atmosParticles) this.atmosParticles.visible = false;
    if (this.arcsGroup) this.arcsGroup.visible = false;
    this.renderer.shadowMap.needsUpdate = false;
    this.renderer.setRenderTarget(this.reflectTarget);
    this.renderer.clear();
    this.renderer.render(this.scene, rCam);

    this.renderer.setRenderTarget(prevRT);
    this.renderer.shadowMap.needsUpdate = pendingShadow;
    this.golfLake.visible = prevLakeVis;
    if (this.ftnWaterMesh) this.ftnWaterMesh.visible = prevFtnVis;
    if (wpGroup) wpGroup.visible = prevWpVis;
    if (this.cloudGroup) this.cloudGroup.visible = prevCloudVis;
    if (this.fountainParticles) this.fountainParticles.visible = prevFtnPts;
    if (this.atmosParticles) this.atmosParticles.visible = prevAtmosPts;
    if (this.arcsGroup) this.arcsGroup.visible = prevArcsVis;
  }

  _buildSkyAndLandscape() {
    this.sunDir = new THREE.Vector3(0.68, 0.16, 0.72).normalize();

    const skyGeo = new THREE.SphereGeometry(1080, 48, 32);
    this.skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERTEX_SHADER,
      fragmentShader: SKY_FRAGMENT_SHADER,
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uDescent: { value: 1 },
        uTimeNorm: { value: this.timeNorm },
        uTime: { value: 0 },
        uSunDir: { value: this.sunDir.clone() },
        uWeather: { value: 0 },
        uLightningFlash: { value: 0 },
        uLightningDir: { value: new THREE.Vector3(0.35, 0.45, -0.82).normalize() }
      }
    });
    this.skyMesh = new THREE.Mesh(skyGeo, this.skyMat);
    // Opaque buildings and land write depth before the costly sky shader.
    this.skyMesh.renderOrder = 1000;
    this.scene.add(this.skyMesh);

    // Subtle Atmospheric Aerial Horizon Mist Band (eliminates hard ground-to-sky seam & removes duplicate 2D Empire State Building!)
    const mistCanvas = document.createElement('canvas');
    mistCanvas.width = 64;
    mistCanvas.height = 128;
    const mCtx = mistCanvas.getContext('2d');
    const mGrad = mCtx.createLinearGradient(0, 0, 0, 128);
    mGrad.addColorStop(0.00, 'rgba(255,255,255,0.0)');
    mGrad.addColorStop(0.38, 'rgba(255,255,255,0.22)');
    mGrad.addColorStop(0.64, 'rgba(255,255,255,0.82)');
    mGrad.addColorStop(0.84, 'rgba(255,255,255,0.55)');
    mGrad.addColorStop(1.00, 'rgba(255,255,255,0.0)');
    mCtx.fillStyle = mGrad;
    mCtx.fillRect(0, 0, 64, 128);
    const mistTex = new THREE.CanvasTexture(mistCanvas);

    this.horizonRingMat = new THREE.MeshBasicMaterial({
      color: 0xD8BCA8,
      map: mistTex,
      side: THREE.BackSide,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      fog: false
    });
    const horizonArc = new THREE.Mesh(
      new THREE.CylinderGeometry(520, 520, 130, 48, 1, true, 0, Math.PI * 2),
      this.horizonRingMat
    );
    horizonArc.position.y = 18;
    this.scene.add(horizonArc);
    this.oceanRingMat = this.horizonRingMat;

    const lakeShape = buildOrganicLakeShape();
    const lakeGeo = new THREE.ShapeGeometry(lakeShape, 32);
    lakeGeo.rotateX(-Math.PI / 2);
    this.oceanMat = new THREE.ShaderMaterial({
      vertexShader: OCEAN_VERTEX_SHADER,
      fragmentShader: OCEAN_FRAGMENT_SHADER,
      transparent: true,
      uniforms: {
        uTime: { value: 0 },
        uTimeNorm: { value: this.timeNorm },
        uSunDir: { value: this.sunDir.clone() },
        uCameraPos: { value: new THREE.Vector3() },
        uWeather: { value: 0 },
        uReflectTex: { value: this.reflectTarget.texture },
        uReflectMatrix: { value: new THREE.Matrix4() },
        uHasReflect: { value: this.qualityMode === 'smooth' ? 0.0 : 1.0 }
      }
    });
    this.golfLake = new THREE.Mesh(lakeGeo, this.oceanMat);
    this.golfLake.position.set(52, 0.14, -34);
    this.scene.add(this.golfLake);

    const bankGeo = new THREE.ShapeGeometry(lakeShape, 28);
    bankGeo.rotateX(-Math.PI / 2);
    const bankMesh = new THREE.Mesh(bankGeo, new THREE.MeshStandardMaterial({ color: 0xA89B82, roughness: 0.94 }));
    bankMesh.scale.set(1.045, 1, 1.06);
    bankMesh.position.set(52, 0.055, -34);
    bankMesh.receiveShadow = true;
    this.scene.add(bankMesh);

    this.poolCausticsMat = new THREE.ShaderMaterial({
      vertexShader: POOL_CAUSTICS_VERTEX_SHADER,
      fragmentShader: POOL_CAUSTICS_FRAGMENT_SHADER,
      transparent: true,
      uniforms: {
        uTime: { value: 0 },
        uTimeNorm: { value: this.timeNorm },
        uReflectTex: { value: this.reflectTarget.texture },
        uReflectMatrix: { value: new THREE.Matrix4() },
        uHasReflect: { value: this.qualityMode === 'smooth' ? 0.0 : 1.0 }
      }
    });
  }

  // =========================================================================
  // TRUE 3D VOLUMETRIC CLOUD-SEA & CUMULUS DIVE ARCHITECTURE
  // 1) 6 World-Space Horizontal Volumetric Raymarched Cloud Sea Strata (y=68..134)
  //    with a natural noisy vortex clearing right around Central Park Tower's copper crown!
  // 2) 18 3D-World-Noise Volumetric Cumulus Cloud Volumes framing the descent!
  // 3) Synchronized uCloudImmersion lens vapor veil in Corona VFB as camera dives!
  // =========================================================================
  _buildIntroClouds() {
    this.cloudGroup = new THREE.Group();
    this.cloudGroup.name = 'volumetric-cloud-dive';
    this.scene.add(this.cloudGroup);

    const slabCount = 1;
    const random = seededRng(18703);
    const noise = new Uint8Array(64**3);
    for (let i=0;i<noise.length;i++) noise[i]=random()*256;
    const field = new THREE.Data3DTexture(noise,64,64,64);
    field.format = THREE.RedFormat;
    field.wrapS = field.wrapT = field.wrapR = THREE.RepeatWrapping;
    field.minFilter = field.magFilter = THREE.LinearFilter;
    field.needsUpdate = true;
    this.skyMat.uniforms.uField = { value: field };
    const slabGeo = new THREE.PlaneGeometry(1320, 1320, 1, 1);
    slabGeo.rotateX(-Math.PI / 2);
    this.cloudSlabMats = [];

    for (let s = 0; s < slabCount; s++) {
      const frac = s / Math.max(1, slabCount - 1);
      const y = THREE.MathUtils.lerp(66, 136, frac);
      const mat = new THREE.ShaderMaterial({
        vertexShader: VOLUMETRIC_CLOUD_SLAB_VERTEX_SHADER,
        fragmentShader: VOLUMETRIC_CLOUD_SLAB_FRAGMENT_SHADER,
        defines: { CLOUD_STEPS: IS_MOBILE ? 16 : 26 },
        forceSinglePass: true,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uTimeNorm: { value: this.timeNorm },
          uOpacity: { value: 0.0 },
          uField: { value: field },
          uClearingR: { value: 24.0 },
          uSunDir: { value: this.sunDir.clone() },
          uCameraPos: { value: new THREE.Vector3() }
        }
      });
      const slab = new THREE.Mesh(slabGeo, mat);
      slab.position.y = y;
      slab.renderOrder = 8 + s;
      this.cloudGroup.add(slab);
      this.cloudSlabMats.push(mat);
      this.cloudSlabMeshes.push(slab);
    }

    const R = seededRng(20261227);
    const count = IS_MOBILE ? 12 : 18;
    const planeGeo = new THREE.PlaneGeometry(1, 1);

    this.cloudMats = [0, 1, 2, 3].map((idx) => new THREE.ShaderMaterial({
      vertexShader: CLOUD_BANK_VERTEX_SHADER,
      fragmentShader: CLOUD_BANK_FRAGMENT_SHADER,
      forceSinglePass: true,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uTimeNorm: { value: this.timeNorm },
        uOpacity: { value: 0.0 },
        uField: { value: field },
        uSeed: { value: idx * 2.17 + 0.53 },
        uSunDir: { value: this.sunDir.clone() },
        uCameraPos: { value: new THREE.Vector3() }
      }
    }));

    for (let i = 0; i < count; i++) {
      const frac = i / count;
      const side = i % 2 === 0 ? 1 : -1;
      const az = THREE.MathUtils.lerp(1.86, 1.25, frac) + (R() - 0.5) * 0.22;
      const rad = THREE.MathUtils.lerp(185, 58, frac) + (R() - 0.5) * 22;
      const lateral = side * (46 + R() * 36) * (1 - frac * 0.12);
      const perpX = -Math.sin(az);
      const perpZ = Math.cos(az);
      const x = Math.cos(az) * rad + perpX * lateral;
      const z = Math.sin(az) * rad + perpZ * lateral;
      const y = THREE.MathUtils.lerp(142, 54, frac) + (R() - 0.35) * 22;
      const sx = 72 + R() * 64;
      const sy = 38 + R() * 30;
      const partDirX = perpX * side * (32 + R() * 24);
      const partDirZ = perpZ * side * (32 + R() * 24);

      const mesh = new THREE.Mesh(planeGeo, this.cloudMats[i % this.cloudMats.length]);
      mesh.position.set(x, y, z);
      mesh.scale.set(sx, sy, 1);
      mesh.renderOrder = 15;
      this.cloudGroup.add(mesh);
      this.cloudMeshes.push({
        mesh,
        baseX: x,
        baseY: y,
        baseZ: z,
        isCorridor: true,
        partDirX,
        partDirZ,
        driftSpeed: 0.35 + R() * 0.65
      });
    }

    // Subtle Volumetric Golden Crepuscular Sunbeams angling down from sky across Central Park Tower's crown
    this.sunShaftMat = new THREE.ShaderMaterial({
      vertexShader: SUN_SHAFT_VERTEX_SHADER,
      fragmentShader: SUN_SHAFT_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0.11 },
        uColor: { value: new THREE.Color(0xFFC982) }
      }
    });
    this.sunShafts = [];
    [
      { x: 28, y: 74, z: 20, sx: 30, sy: 132, rz: 0.42, ry: 0.55 },
      { x: 8,  y: 84, z: 28, sx: 26, sy: 144, rz: 0.44, ry: 0.72 },
      { x: -18, y: 78, z: 24, sx: 28, sy: 126, rz: 0.40, ry: 0.48 }
    ].forEach((s) => {
      const m = new THREE.Mesh(planeGeo, this.sunShaftMat);
      m.position.set(s.x, s.y, s.z);
      m.scale.set(s.sx, s.sy, 1);
      m.rotation.set(0, s.ry, s.rz);
      m.renderOrder = 14;
      this.scene.add(m);
      this.sunShafts.push(m);
    });
  }

  setCloudDiveProgress(progress) {
    this.cloudDiveProgress = THREE.MathUtils.clamp(progress, 0, 1);
    const p = this.cloudDiveProgress;
    this.skyMat.uniforms.uDescent.value = p;

    // 1. Horizontal Volumetric Cloud-Sea Strata: plush sunlit cumulus ocean parting softly along camera-to-crown sightline!
    const slabFade = 1.0 - THREE.MathUtils.smoothstep(p, 0.44, 0.90);
    const clearingRadius = THREE.MathUtils.lerp(42, 224, THREE.MathUtils.smoothstep(p, 0.0, 0.74));
    if (this.cloudSlabMats) {
      for (let i = 0; i < this.cloudSlabMats.length; i++) {
        this.cloudSlabMats[i].uniforms.uOpacity.value = slabFade * 0.92;
        this.cloudSlabMats[i].uniforms.uClearingR.value = clearingRadius;
      }
    }

    // 2. Sculpted 3D Cumulus Cloud Volumes framing the left/right edges of the descent corridor
    const bankFade = 1.0 - THREE.MathUtils.smoothstep(p, 0.48, 0.94);
    if (this.cloudMats) {
      for (let i = 0; i < this.cloudMats.length; i++) {
        this.cloudMats[i].uniforms.uOpacity.value = bankFade * 0.64;
      }
    }

    // 3. Silky Golden Cloud-Core Atmospheric Bloom as camera glides through the cloud deck
    if (this.vfbPass && this.vfbPass.uniforms.uCloudImmersion) {
      const enterBell = THREE.MathUtils.smoothstep(p, 0.08, 0.30) * (1.0 - THREE.MathUtils.smoothstep(p, 0.34, 0.68));
      this.vfbPass.uniforms.uCloudImmersion.value = enterBell * 0.11;
    }

    if (this.cloudGroup) {
      this.cloudGroup.visible = p < 0.96;
    }

    const partAmt = THREE.MathUtils.smoothstep(p, 0.10, 0.92);
    for (let i = 0; i < this.cloudMeshes.length; i++) {
      const c = this.cloudMeshes[i];
      c.mesh.visible = p < 0.96;
      c.mesh.position.set(
        c.baseX + c.partDirX * partAmt * 1.55,
        c.baseY + partAmt * 32,
        c.baseZ + c.partDirZ * partAmt * 1.55
      );
    }
  }

  setCameraFov(fov) {
    this.targetFov = THREE.MathUtils.clamp(fov, 30, 64);
  }

  _buildParkSetting() {
    this.siteGroup = new THREE.Group();
    this.scene.add(this.siteGroup);

    // Seamless Aerial-Perspective Horizon Blend injected into Championship Golf Terrain!
    const injectHorizonBlend = (mat) => {
      mat.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vTerrWorldPos;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTerrWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vTerrWorldPos;')
          .replace(
            '#include <fog_fragment>',
            `float terrDist = length(vTerrWorldPos.xz);
             float skySkirt = smoothstep(190.0, 460.0, terrDist);
             gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, skySkirt * 0.88);
             #include <fog_fragment>`
          );
      };
      return mat;
    };

    const lawnMat = injectHorizonBlend(new THREE.MeshStandardMaterial({
      map: this.turfTex,
      normalMap: this.turfNormalTex,
      normalScale: new THREE.Vector2(0.38, 0.38),
      color: 0xC1C7AA,
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.30
    }));
    const fairwayMat = injectHorizonBlend(new THREE.MeshStandardMaterial({
      map: this.turfTex,
      normalMap: this.turfNormalTex,
      normalScale: new THREE.Vector2(0.28, 0.28),
      color: 0xFBF2D1,
      roughness: 0.88,
      metalness: 0.0,
      envMapIntensity: 0.36
    }));

    const segs = IS_MOBILE ? 72 : 128;
    const groundGeo = new THREE.PlaneGeometry(1020, 1020, segs, segs);
    groundGeo.rotateX(-Math.PI / 2);
    const gPos = groundGeo.attributes.position;
    // Broad dry patches interrupt the small repeating grass grain. Bake once per vertex.
    const lawnTint = new THREE.Float32BufferAttribute(new Float32Array(gPos.count*3),3);
    for (let i = 0; i < gPos.count; i++) {
      const gx = gPos.getX(i), gz = gPos.getZ(i);
      const gy = sampleTerrainHeight(gx, gz);
      const dry = .5 + .31*Math.sin(gx*.074+gz*.042) + .19*Math.cos(gz*.18-gx*.037);
      lawnTint.setXYZ(i, .86+dry*.46, 1.14-dry*.32, .87+dry*.14);
      if (gy > 0) gPos.setY(i, gy);
    }
    groundGeo.setAttribute('color',lawnTint);
    groundGeo.computeVertexNormals();
    const ground = new THREE.Mesh(groundGeo, lawnMat);
    ground.receiveShadow = true;
    this.siteGroup.add(ground);

    [
      { x: 40, z: -22, rx: 52, rz: 30, rot: 0.24 },
      { x: -46, z: -36, rx: 48, rz: 24, rot: -0.28 },
      { x: 8, z: -56, rx: 42, rz: 18, rot: 0.08 },
      { x: 0, z: 48, rx: 36, rz: 16, rot: 0.0 }
    ].forEach((fw) => {
      const f = new THREE.Mesh(new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2), fairwayMat);
      f.scale.set(fw.rx, 1, fw.rz);
      f.position.set(fw.x, 0.018, fw.z);
      f.rotation.y = fw.rot;
      f.receiveShadow = true;
      this.siteGroup.add(f);
    });

    const bunkerMat = new THREE.MeshStandardMaterial({ color: 0xD2C0A0, roughness: 0.96 });
    [
      [26, -15, 6.0, 3.2, 0.4],
      [66, -14, 6.8, 3.6, -0.3],
      [18, -50, 5.4, 3.0, 0.2],
      [-28, -28, 5.6, 3.2, -0.5]
    ].forEach(([bx, bz, sx, sz, rot]) => {
      const b = new THREE.Mesh(new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2), bunkerMat);
      b.scale.set(sx, 1, sz);
      b.position.set(bx, 0.028, bz);
      b.rotation.y = rot;
      b.receiveShadow = true;
      this.siteGroup.add(b);
    });

    // Honed granite Arrival Plaza, Chamfered Granite Kerbs & Roundabout
    const cobbleMat = this._injectCoronaArchitecturalAO(new THREE.MeshPhysicalMaterial({
      map: this.pavingMaps.map,
      normalMap: this.pavingMaps.normalMap,
      normalScale: new THREE.Vector2(0.24, 0.24),
      roughnessMap: this.pavingMaps.roughnessMap,
      color: 0xB4B4B3,
      roughness: 0.91,
      metalness: 0.015,
      clearcoat: 0.08,
      clearcoatRoughness: 0.30,
      envMapIntensity: 1.38
    }), 'plaza');
    const graniteTrimMat = new THREE.MeshPhysicalMaterial({
      color: 0x52504C, roughness: 0.44, metalness: 0.10, clearcoat: 0.20, envMapIntensity: 1.05
    });

    const apron = new THREE.Mesh(new THREE.BoxGeometry(36, 0.14, 18), cobbleMat);
    const worldPaving = geometry => {
      const {uv,position} = geometry.attributes;
      for(let i=0;i<position.count;i++) uv.setXY(i,position.getX(i)/27,position.getZ(i)/27);
    };
    worldPaving(apron.geometry);
    apron.position.set(0, 0.07, 15.0);
    apron.receiveShadow = true;
    this.siteGroup.add(apron);

    // Chamfered architectural podium plinth kerb & expansion reveal (kills hard polygon ground seam!)
    const plinthKerbGeo = new THREE.ExtrudeGeometry(buildRoundedRectShape(30.6, 18.6, 2.0), {
      depth: 0.18, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 2
    });
    plinthKerbGeo.rotateX(-Math.PI / 2);
    const plinthKerb = new THREE.Mesh(plinthKerbGeo, graniteTrimMat);
    plinthKerb.position.set(0, 0.02, 0.4);
    plinthKerb.receiveShadow = true;
    this.siteGroup.add(plinthKerb);

    const roundabout = new THREE.Mesh(new THREE.CylinderGeometry(13.4, 13.7, 0.15, 56), cobbleMat);
    worldPaving(roundabout.geometry);
    roundabout.position.set(0, 0.075, 23.0);
    roundabout.receiveShadow = true;
    this.siteGroup.add(roundabout);

    const outerKerb = new THREE.Mesh(new THREE.TorusGeometry(13.42, 0.055, 8, 160).rotateX(Math.PI / 2), graniteTrimMat);
    outerKerb.position.set(0, 0.148, 23.0);
    this.siteGroup.add(outerKerb);
    const bands = [];
    for(const r of [5.36,5.54,12.68,12.85]) {
      const band = new THREE.RingGeometry(r,r+.072,150).rotateX(-Math.PI/2);
      bands.push(band.translate(0,.157,23));
    }
    const inlay = new THREE.Mesh(mergeBufferGeometriesSimple(bands), graniteTrimMat);
    inlay.receiveShadow=true;
    this.siteGroup.add(inlay);

    // Sculpted Multi-Tiered Architectural Fountain
    const ftnWall = new THREE.Mesh(new THREE.CylinderGeometry(4.78, 4.96, 0.56, 96, 1, true), graniteTrimMat);
    ftnWall.position.set(0, 0.28, 23.0);
    ftnWall.castShadow = true;
    ftnWall.receiveShadow = true;
    this.siteGroup.add(ftnWall);

    const ftnCoping = new THREE.Mesh(
      new THREE.LatheGeometry([[4.48,.015],[4.48,.098],[4.508,.124],[4.88,.124],[4.91,.092],[4.91,-.032],[4.48,-.032],[4.48,.015]].map(p=>new THREE.Vector2(...p)),112),
      new THREE.MeshPhysicalMaterial({ color: 0xD8CBB8, roughness: 0.34, clearcoat: 0.28, envMapIntensity: 1.25 })
    );
    ftnCoping.position.set(0, 0.54, 23.0);
    ftnCoping.castShadow = true;
    this.siteGroup.add(ftnCoping);

    const ftnWater = new THREE.Mesh(new THREE.CircleGeometry(4.53, 112).rotateX(-Math.PI / 2), this.poolCausticsMat);
    ftnWater.position.set(0, 0.573, 23.0);
    ftnWater.renderOrder = -3;
    this.ftnWaterMesh = ftnWater;
    this.siteGroup.add(ftnWater);

    const ftnBronzeMat = new THREE.MeshPhysicalMaterial({
      color: 0x8F6748, roughness: 0.22, metalness: 0.90, clearcoat: 0.55, envMapIntensity: 1.85
    });
    const bowlPts = [
      new THREE.Vector2(0.45, 0.0), new THREE.Vector2(0.55, 0.35),
      new THREE.Vector2(0.32, 0.62), new THREE.Vector2(1.48, 0.98),
      new THREE.Vector2(1.62, 1.08), new THREE.Vector2(1.40, 1.12),
      new THREE.Vector2(0.28, 1.02), new THREE.Vector2(0.22, 1.56),
      new THREE.Vector2(0.08, 1.66)
    ];
    const centerBowl = new THREE.Mesh(new THREE.LatheGeometry(bowlPts, 80), ftnBronzeMat);
    centerBowl.position.set(0, 0.34, 23.0);
    centerBowl.castShadow = true;
    this.siteGroup.add(centerBowl);

    const lightRing = new THREE.Mesh(
      new THREE.TorusGeometry(4.849, 0.012, 6, 110).rotateX(Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xFFE3B2 })
    );
    lightRing.position.set(0, 0.496, 23.0);
    this.siteGroup.add(lightRing);

    const jetMat = new THREE.MeshPhysicalMaterial({
      color: 0xFFFBF4, transparent: true, opacity: 0.66, roughness: 0.04, metalness: 0.0, clearcoat: 1.0, depthWrite: false
    });
    const veilPts = [
      new THREE.Vector2(1.56, 1.42), new THREE.Vector2(1.88, 1.18),
      new THREE.Vector2(2.08, 0.82), new THREE.Vector2(2.18, 0.51)
    ];
    const waterVeil = new THREE.Mesh(
      new THREE.LatheGeometry(veilPts, 36),
      new THREE.MeshPhysicalMaterial({ color: 0xF5FBFF, transparent: true, opacity: 0.12, roughness: 0.06, clearcoat: 1.0, side: THREE.DoubleSide, depthWrite: false })
    );
    waterVeil.position.set(0, 0.02, 23.0);
    const centerJet = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.11, 2.35, 12), jetMat);
    centerJet.geometry.translate(0, 2.35 * 0.5, 0); // Anchor pivot at nozzle so pulsing NEVER detaches base!
    centerJet.position.set(0, 1.65, 23.0);
    this.siteGroup.add(waterVeil, centerJet);
    this.fountainJets.push({ mesh: centerJet, isVertical: true, phase: 0 });

    // Merge all 18 radial fountain arcs into 1 single draw call (anchored cleanly in basin!)
    const arcGeos = [];
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      const sx = Math.cos(a) * 3.55, sz = 23.0 + Math.sin(a) * 3.55;
      const mx = Math.cos(a) * 2.25, mz = 23.0 + Math.sin(a) * 2.25;
      const ex = Math.cos(a) * 1.15, ez = 23.0 + Math.sin(a) * 1.15;
      const arcCurve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(sx, 0.57, sz),
        new THREE.Vector3(mx, 2.28, mz),
        new THREE.Vector3(ex, 1.38, ez)
      );
      arcGeos.push(new THREE.TubeGeometry(arcCurve, 22, 0.016, 6, false));
    }
    const mergedArcs = new THREE.Mesh(mergeBufferGeometriesSimple(arcGeos), jetMat);
    this.siteGroup.add(mergedArcs);

    // Merged 5-Draw-Call Sculpted Luxury Sedan at Arrival Canopy (scaled 0.72x to match Corona reference!)
    this._buildFlagshipPodiumSedan();

    crescentGarden(this.siteGroup,graniteTrimMat,seededRng(714));
  }

  _buildGpuParticles() {
    const R = seededRng(9091);
    const fCount = IS_MOBILE ? 640 : 1400;
    const fPos = new Float32Array(fCount * 3);
    const fVel = new Float32Array(fCount * 3);
    const fPhase = new Float32Array(fCount);
    const fLife = new Float32Array(fCount);
    const fSize = new Float32Array(fCount);

    for (let i = 0; i < fCount; i++) {
      const isCenter = i < fCount * 0.42;
      if (isCenter) {
        const ang = R() * Math.PI * 2;
        const spd = 0.35 + R() * 0.90;
        fPos[i * 3] = (R() - 0.5) * 0.18;
        fPos[i * 3 + 1] = 0.56;
        fPos[i * 3 + 2] = 23.0 + (R() - 0.5) * 0.18;
        fVel[i * 3] = Math.cos(ang) * spd;
        fVel[i * 3 + 1] = 4.6 + R() * 2.4;
        fVel[i * 3 + 2] = Math.sin(ang) * spd;
        fLife[i] = 0.95 + R() * 0.55;
        fSize[i] = 0.075 + R() * 0.11;
      } else {
        const jetIdx = i % 18;
        const a = (jetIdx / 18) * Math.PI * 2;
        const rStart = 3.55;
        fPos[i * 3] = Math.cos(a) * rStart;
        fPos[i * 3 + 1] = 0.55;
        fPos[i * 3 + 2] = 23.0 + Math.sin(a) * rStart;
        fVel[i * 3] = -Math.cos(a) * (2.1 + R() * 0.55) + (R() - 0.5) * 0.25;
        fVel[i * 3 + 1] = 3.9 + R() * 1.1;
        fVel[i * 3 + 2] = -Math.sin(a) * (2.1 + R() * 0.55) + (R() - 0.5) * 0.25;
        fLife[i] = 0.90 + R() * 0.42;
        fSize[i] = 0.06 + R() * 0.085;
      }
      fPhase[i] = R() * 4.0;
    }

    const fGeo = new THREE.BufferGeometry();
    fGeo.setAttribute('position', new THREE.BufferAttribute(fPos, 3));
    fGeo.setAttribute('aVelocity', new THREE.BufferAttribute(fVel, 3));
    fGeo.setAttribute('aPhase', new THREE.BufferAttribute(fPhase, 1));
    fGeo.setAttribute('aLife', new THREE.BufferAttribute(fLife, 1));
    fGeo.setAttribute('aSize', new THREE.BufferAttribute(fSize, 1));

    this.fountainParticleMat = new THREE.ShaderMaterial({
      vertexShader: GPU_PARTICLE_VERTEX_SHADER,
      fragmentShader: GPU_PARTICLE_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: this.dpr },
        uGravity: { value: -7.8 },
        uMode: { value: 0.0 },
        uColor: { value: new THREE.Color(0xFFEBD2) },
        uOpacity: { value: 0.62 }
      }
    });
    this.fountainParticles = new THREE.Points(fGeo, this.fountainParticleMat);
    this.fountainParticles.frustumCulled = false;
    this.scene.add(this.fountainParticles);

    const aCount = IS_MOBILE ? 480 : 1000;
    const aPos = new Float32Array(aCount * 3);
    const aVel = new Float32Array(aCount * 3);
    const aPhase = new Float32Array(aCount);
    const aLife = new Float32Array(aCount);
    const aSize = new Float32Array(aCount);

    for (let i = 0; i < aCount; i++) {
      aPos[i * 3] = (R() - 0.5) * 96;
      aPos[i * 3 + 1] = 1.5 + R() * 68;
      aPos[i * 3 + 2] = -16 + R() * 82;
      aVel[i * 3] = (R() - 0.5) * 0.4;
      aVel[i * 3 + 1] = 0.25 + R() * 0.45;
      aVel[i * 3 + 2] = (R() - 0.5) * 0.4;
      aPhase[i] = R() * 8.0;
      aLife[i] = 3.2 + R() * 4.5;
      aSize[i] = 0.13 + R() * 0.18;
    }

    const aGeo = new THREE.BufferGeometry();
    aGeo.setAttribute('position', new THREE.BufferAttribute(aPos, 3));
    aGeo.setAttribute('aVelocity', new THREE.BufferAttribute(aVel, 3));
    aGeo.setAttribute('aPhase', new THREE.BufferAttribute(aPhase, 1));
    aGeo.setAttribute('aLife', new THREE.BufferAttribute(aLife, 1));
    aGeo.setAttribute('aSize', new THREE.BufferAttribute(aSize, 1));

    this.atmosParticleMat = new THREE.ShaderMaterial({
      vertexShader: GPU_PARTICLE_VERTEX_SHADER,
      fragmentShader: GPU_PARTICLE_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: this.dpr },
        uGravity: { value: 0.0 },
        uMode: { value: 1.0 },
        uColor: { value: new THREE.Color(0xFFE4B8) },
        uOpacity: { value: 0.30 }
      }
    });
    this.atmosParticles = new THREE.Points(aGeo, this.atmosParticleMat);
    this.atmosParticles.frustumCulled = false;
    this.scene.add(this.atmosParticles);
  }

  _buildFractalLightning() {
    this.lightningGroup = new THREE.Group();
    this.scene.add(this.lightningGroup);

    this.lightningLight = new THREE.DirectionalLight(0xA6CCFF, 0);
    this.lightningLight.position.set(36, 125, -55);
    this.scene.add(this.lightningLight);

    this.lightningCoreMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(2.4, 2.9, 4.2),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this.lightningGlowMat = new THREE.LineBasicMaterial({
      color: new THREE.Color(1.4, 2.0, 3.6),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this.lightningAge = 0;
  }

  _subdivideBolt(a, b, depth, jitter, outSegs, rng, allowFork = true) {
    if (depth <= 0) {
      outSegs.push([a, b]);
      return;
    }
    const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
    mid.x += (rng() - 0.5) * jitter;
    mid.y += (rng() - 0.5) * jitter * 0.28;
    mid.z += (rng() - 0.5) * jitter;
    this._subdivideBolt(a, mid, depth - 1, jitter * 0.54, outSegs, rng, allowFork);
    this._subdivideBolt(mid, b, depth - 1, jitter * 0.54, outSegs, rng, allowFork);

    if (allowFork && depth >= 2 && rng() < 0.46) {
      const forkDir = new THREE.Vector3(
        (rng() - 0.5) * 1.4,
        -0.65 - rng() * 0.55,
        (rng() - 0.5) * 1.2
      ).normalize();
      const forkLen = a.distanceTo(b) * (0.45 + rng() * 0.35);
      const forkEnd = mid.clone().addScaledVector(forkDir, forkLen);
      this._subdivideBolt(mid, forkEnd, depth - 2, jitter * 0.48, outSegs, rng, false);
    }
  }

  _triggerFractalLightning(seedOffset = 1) {
    if (!this.lightningGroup) return;
    while (this.lightningGroup.children.length) {
      const ch = this.lightningGroup.children.pop();
      if (ch.geometry) ch.geometry.dispose();
    }

    const rng = seededRng(Math.floor(performance.now() * 13 + seedOffset * 97));
    const strikeX = (rng() > 0.5 ? 1 : -1) * (20 + rng() * 48);
    const strikeZ = -48 - rng() * 68;
    const start = new THREE.Vector3(strikeX + (rng() - 0.5) * 24, 155, strikeZ);
    const end = new THREE.Vector3(strikeX, 18 + rng() * 22, strikeZ + (rng() - 0.5) * 18);

    const segs = [];
    this._subdivideBolt(start, end, 4, 18.0, segs, rng, true);

    const linePts = new Float32Array(segs.length * 6);
    for (let i = 0; i < segs.length; i++) {
      linePts[i * 6]     = segs[i][0].x;
      linePts[i * 6 + 1] = segs[i][0].y;
      linePts[i * 6 + 2] = segs[i][0].z;
      linePts[i * 6 + 3] = segs[i][1].x;
      linePts[i * 6 + 4] = segs[i][1].y;
      linePts[i * 6 + 5] = segs[i][1].z;
    }
    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('position', new THREE.BufferAttribute(linePts, 3));
    this.lightningGroup.add(new THREE.LineSegments(lineGeo, this.lightningGlowMat));

    const trunkPts = [];
    const trunkCount = Math.min(16, segs.length);
    for (let i = 0; i < trunkCount; i++) trunkPts.push(segs[i][0]);
    if (trunkCount > 0) trunkPts.push(segs[trunkCount - 1][1]);
    if (trunkPts.length >= 2) {
      const curve = new THREE.CatmullRomCurve3(trunkPts);
      const tubeGeo = new THREE.TubeGeometry(curve, trunkPts.length * 2, 0.48, 5, false);
      this.lightningGroup.add(new THREE.Mesh(tubeGeo, this.lightningCoreMat));
    }

    this.lightningFlash = 1.0;
    this.lightningAge = 0.001;
    this.lightningLight.position.set(strikeX, 125, strikeZ);
    if (this.skyMat && this.skyMat.uniforms.uLightningDir) {
      this.skyMat.uniforms.uLightningDir.value.set(strikeX, 92, strikeZ).normalize();
    }
    if (this.callbacks && this.callbacks.onLightningStrike) {
      this.callbacks.onLightningStrike(0.75 + rng() * 0.45);
    }
  }

  // =========================================================================
  // SCULPTED 3D TAPERED FLAGSHIP GRAND SEDAN (5 DRAW CALLS INSTEAD OF 73!)
  // Uses true 3D plan-view taper + tumblehome curvature + 0.72x scale parity!
  // =========================================================================
  _buildFlagshipPodiumSedan() {
    const carGroup = new THREE.Group();
    const taper3D = (geo, planPinch = 0.16, roofTumble = 0.14) => {
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        const endTaper = 1.0 - planPinch * Math.pow(Math.min(1, Math.abs(x) / 2.55), 2.2);
        const topTaper = 1.0 - roofTumble * THREE.MathUtils.clamp((y - 0.55) / 0.75, 0, 1);
        pos.setZ(i, z * endTaper * topTaper);
      }
      geo.computeVertexNormals();
      return geo;
    };
    const ext = (shape, depth, bevel, pinch = 0.16, tumble = 0.14) => {
      const g = new THREE.ExtrudeGeometry(shape, {
        depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 4, curveSegments: 20
      });
      g.translate(0, 0, -depth * 0.5);
      return taper3D(g, pinch, tumble);
    };

    const bodySh = new THREE.Shape();
    bodySh.moveTo(-2.52, 0.26);
    bodySh.lineTo(-2.58, 0.54);
    bodySh.quadraticCurveTo(-2.46, 0.82, -1.96, 0.87);
    bodySh.lineTo(1.22, 0.85);
    bodySh.quadraticCurveTo(2.18, 0.80, 2.52, 0.56);
    bodySh.lineTo(2.58, 0.34);
    bodySh.lineTo(2.42, 0.24);
    bodySh.closePath();

    const cabinSh = new THREE.Shape();
    cabinSh.moveTo(-1.64, 0.82);
    cabinSh.quadraticCurveTo(-1.08, 1.24, -0.52, 1.26);
    cabinSh.lineTo(0.30, 1.26);
    cabinSh.quadraticCurveTo(0.86, 1.20, 1.30, 0.82);
    cabinSh.closePath();

    const glassSh = new THREE.Shape();
    glassSh.moveTo(-1.48, 0.85);
    glassSh.quadraticCurveTo(-0.98, 1.20, -0.48, 1.22);
    glassSh.lineTo(0.26, 1.22);
    glassSh.quadraticCurveTo(0.78, 1.16, 1.18, 0.85);
    glassSh.closePath();

    const obsidianPaint = new THREE.MeshPhysicalMaterial({
      color: 0x172536, roughness: 0.175, metalness: 0.76, clearcoat: 0.75, clearcoatRoughness: 0.155, envMapIntensity: 1.04
    });
    const chromeAlloyMat = new THREE.MeshPhysicalMaterial({
      color: 0x9C8A74, roughness: 0.18, metalness: 0.94, clearcoat: 0.5, envMapIntensity: 2.1
    });
    const tintedGlass = new THREE.MeshPhysicalMaterial({
      color: 0x05080D, roughness: 0.015, metalness: 0.95, clearcoat: 1.0, envMapIntensity: 2.6
    });
    const darkRubberMat = new THREE.MeshStandardMaterial({ color: 0x0D0E12, roughness: 0.88 });

    const paintGeos = [
      ext(bodySh, 1.88, 0.085, 0.16, 0.08),
      ext(cabinSh, 1.54, 0.065, 0.10, 0.18),
      new THREE.BoxGeometry(0.18, 0.075, 0.22).translate(0.68, 0.93, 0.94),
      new THREE.BoxGeometry(0.18, 0.075, 0.22).translate(0.68, 0.93, -0.94)
    ];
    const trimGeos = [
      new THREE.BoxGeometry(2.54, 0.026, 0.024).translate(-0.14, 0.85, 0.83),
      new THREE.BoxGeometry(2.54, 0.026, 0.024).translate(-0.14, 0.85, -0.83),
      new THREE.BoxGeometry(0.06, 0.26, 0.86).translate(2.54, 0.47, 0),
      new THREE.BoxGeometry(2.30, 0.03, 0.03).translate(0, 0.27, 0.94),
      new THREE.BoxGeometry(2.30, 0.03, 0.03).translate(0, 0.27, -0.94)
    ];
    for(const side of [-1,1]){
      for(const x of [-.98,.26]) trimGeos.push(new THREE.BoxGeometry(.205,.042,.035).translate(x,.733,side*.963));
      for(let j=-5;j<=5;j++)trimGeos.push(new THREE.BoxGeometry(.04,.013,.70).translate(2.587,.467+j*.039,0));
      paintGeos.push(new THREE.BoxGeometry(.071,.39,.05).translate(-.28,1.034,side*.819));
    }
    const rubberGeos = [];

    [[-1.60, 0.88], [1.60, 0.88], [-1.60, -0.88], [1.60, -0.88]].forEach(([wx, wz]) => {
      rubberGeos.push(
        new THREE.CylinderGeometry(0.40, 0.40, 0.24, 18).rotateX(Math.PI / 2).translate(wx, 0.36, wz * 0.85),
        new THREE.CylinderGeometry(0.35, 0.35, 0.24, 24).rotateX(Math.PI / 2).translate(wx, 0.35, wz)
      );
      trimGeos.push(
        new THREE.TorusGeometry(0.24, 0.018, 8, 22).translate(wx, 0.35, wz + (wz > 0 ? 0.115 : -0.115)),
        new THREE.CylinderGeometry(0.06, 0.06, 0.26, 12).rotateX(Math.PI / 2).translate(wx, 0.35, wz)
      );
      for (let sp = 0; sp < 8; sp++) {
        const spoke = new THREE.BoxGeometry(0.022, 0.45, 0.022);
        spoke.rotateZ((sp / 8) * Math.PI);
        spoke.translate(wx, 0.35, wz + (wz > 0 ? 0.115 : -0.115));
        trimGeos.push(spoke);
      }
    });

    const bodyMesh = new THREE.Mesh(mergeBufferGeometriesSimple(paintGeos), obsidianPaint);
    bodyMesh.castShadow = true;
    const glassMesh = new THREE.Mesh(ext(glassSh, 1.58, 0.025, 0.10, 0.18), tintedGlass);
    const trimMesh = new THREE.Mesh(mergeBufferGeometriesSimple(trimGeos), chromeAlloyMat);
    const rubberMesh = new THREE.Mesh(mergeBufferGeometriesSimple(rubberGeos), darkRubberMat);
    rubberMesh.castShadow = true;

    const headMat = new THREE.MeshBasicMaterial({ color: 0xFFF2D6 });
    const headGeos = [
      new THREE.BoxGeometry(0.07, 0.048, 0.38).translate(2.53, 0.60, 0.58),
      new THREE.BoxGeometry(0.07, 0.048, 0.38).translate(2.53, 0.60, -0.58)
    ];
    const headMesh = new THREE.Mesh(mergeBufferGeometriesSimple(headGeos), headMat);
    const tailBar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.048, 1.48), new THREE.MeshBasicMaterial({ color: 0xD9231E }));
    tailBar.position.set(-2.55, 0.66, 0);

    const shadowDecal = new THREE.Mesh(
      new THREE.PlaneGeometry(5.8, 2.75).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        map: this.shadowDecalTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.90,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4
      })
    );
    shadowDecal.position.set(0, 0.025, 0);

    carGroup.add(bodyMesh, glassMesh, trimMesh, rubberMesh, headMesh, tailBar, shadowDecal);
    // Calibrated 0.72x scale so 2-storey 5.6m podium & 65m tower loom monumentally above the car!
    carGroup.scale.setScalar(0.72);
    carGroup.position.set(3.48, 0.151, 13.8);
    carGroup.rotation.y = -.23;
    this.siteGroup.add(carGroup);
  }

  _syncEnvelope() {
    for (const {batch,entries} of this.envelopeBatches) {
      batch.count = 0;
      for (const {floor,matrix} of entries) {
        if (!floor.group.visible) batch.setMatrixAt(batch.count++,matrix);
      }
      batch.visible = batch.count > 0;
      batch.instanceMatrix.needsUpdate = true;
      batch.boundingSphere = null;
    }
  }

  _filterSunset(source) {
    const filter = new THREE.PMREMGenerator(this.renderer);
    try {
      this.sunsetTarget = filter.fromEquirectangular(source);
      return this.sunsetTarget.texture;
    } finally {
      source.dispose();
      filter.dispose();
    }
  }

  _buildTowerMassing() {
    const parts = this.callbacks.facade || {};
    if (this.towerRoot) this.scene.remove(this.towerRoot);
    this.towerRoot = new THREE.Group();
    this.scene.add(this.towerRoot);
    this.floorRecords = [];
    this.interactiveMeshes = [];

    const isOriginal = this.archMode === 'original';
    const isXray = this.archMode === 'xray';
    const isVoronoi = this.archMode === 'voronoi';
    const cp = [this.clipPlane];

    // Honed Ashlar Pale Roman Travertine for Monumental Two-Storey Podium (+ Analytical Corona AO)
    this.slabMatBase = isXray
      ? new THREE.MeshPhysicalMaterial({ color: 0xC99862, transparent: true, opacity: 0.20, roughness: 0.3, clippingPlanes: cp })
      : this._injectCoronaArchitecturalAO(new THREE.MeshPhysicalMaterial({
          map: this.travertineTex,
          normalMap: this.travertineDetail?.normalMap || this.stoneNormalTex,
          roughnessMap: this.travertineDetail?.roughnessMap || this.neutralRoughness,
          normalScale: new THREE.Vector2(0.58, 0.58),
          color: 0xD6C9B7,
          roughness: this.travertineDetail ? 1 : 0.58,
          metalness: 0.02,
          clearcoat: 0.08,
          clearcoatRoughness: 0.46,
          envMapIntensity: 0.88,
          clippingPlanes: cp
        }), 'podium');

    // Architectural Anisotropic Brushed Champagne Bronze (+ Analytical Corona AO, calibrated roughness * roughnessMap!)
    this.bronzeMat = isXray || isVoronoi
      ? new THREE.MeshPhysicalMaterial({
          color: isXray ? 0xD9A466 : 0xA87C5B,
          roughness: 0.26, metalness: 0.88, envMapIntensity: 1.75,
          transparent: true, opacity: isXray ? 0.42 : 0.58, clippingPlanes: cp
        })
      : this._injectCoronaArchitecturalAO(new THREE.MeshPhysicalMaterial({
          map: this.copperMaps.map,
          roughnessMap: this.copperMaps.roughnessMap,
          normalMap: this.copperMaps.normalMap,
          normalScale: new THREE.Vector2(0.42, 0.42),
          color: 0xC3B3A1,
          roughness: 0.92,
          metalness: 0.89,
          anisotropy: 0.72,
          anisotropyRotation: Math.PI * 0.5,
          clearcoat: 0.20,
          clearcoatRoughness: 0.28,
          envMapIntensity: 1.65,
          clippingPlanes: cp
        }), 'facade');

    this.darkBronzeMat = this._injectCoronaArchitecturalAO(new THREE.MeshPhysicalMaterial({
      color: 0x2B1E14,
      roughness: 0.34,
      metalness: 0.86,
      clearcoat: 0.18,
      clearcoatRoughness: 0.32,
      envMapIntensity: 1.35,
      clippingPlanes: cp
    }), 'facade');

    // Sculpted Origami Folded Anisotropic Copper Crown Material (true satin brushed copper!)
    this.copperMat = new THREE.MeshPhysicalMaterial({
      map: isXray ? null : this.copperMaps.map,
      roughnessMap: isXray ? null : this.copperMaps.roughnessMap,
      normalMap: isXray ? null : this.copperMaps.normalMap,
      normalScale: new THREE.Vector2(0.48, 0.48),
      color: isXray ? 0xE2975E : 0xCDA987,
      roughness: isXray ? 0.24 : 0.86,
      metalness: 0.91,
      anisotropy: 0.82,
      anisotropyRotation: Math.PI * 0.5,
      clearcoat: 0.28,
      clearcoatRoughness: 0.22,
      envMapIntensity: 1.92,
      clippingPlanes: cp
    });

    this.oakSoffitMat = new THREE.MeshStandardMaterial({
      map: this.oakTex,
      normalMap: this.soffitDetail?.normalMap || this.stoneNormalTex,
      roughnessMap: this.soffitDetail?.roughnessMap || this.neutralRoughness,
      normalScale: new THREE.Vector2(0.45, 0.45),
      color: 0xDDB893,
      roughness: this.soffitDetail ? 1 : 0.62,
      metalness: 0.02,
      clippingPlanes: cp
    });

    // Frameless Champagne Low-E Glass Balustrades (depthWrite: false fixes transparent sorting artifacts!)
    this.glassRailMat = new THREE.MeshPhysicalMaterial({
      color: isXray ? 0xDFB888 : 0xA89886,
      transparent: true,
      opacity: isXray ? 0.16 : 0.34,
      depthWrite: false,
      roughness: 0.04,
      metalness: 0.24,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      envMapIntensity: 2.15,
      clippingPlanes: cp
    });

    // =========================================================================
    // TRUE 3D RAY-BOX INTERIOR MAPPING SHADER (CORONA PARALLAX ROOMS!)
    // Ray-casts a genuine 3D room box (ceiling with recessed 2700K cove & spots,
    // oak floor, plaster/travertine back wall with walnut shelving, partition
    // walls, and mid-room furniture/drapery plane) behind physical Fresnel glass!
    // ZERO UV stretching on rounded corners & ZERO sliding 2D mullions!
    // =========================================================================
    const pHStr = this.podiumH.toFixed(3);
    const fHStr = this.floorH.toFixed(3);
    const sharedUni = this._sharedRoomUniforms;

    const injectTrue3DInteriorMapping = (mat, roomSeedOffset = 0.0) => {
      if (isXray || isVoronoi) return mat;
      // CRITICAL: share 1 compiled WebGL program across all 7 glass materials via uniform uRoomSeed (cuts cold compile by ~4s!)
      mat.customProgramCacheKey = () => 'dv-corona-3d-room-v1';
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uInteriorGlow = sharedUni.uInteriorGlow;
        shader.uniforms.uTimeNorm = sharedUni.uTimeNorm;
        shader.uniforms.uRoomSeed = { value: roomSeedOffset };
        shader.uniforms.uDistrict = sharedUni.uDistrict;
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vWorldPosP;\nvarying vec3 vWorldNormP;')
          .replace(
            '#include <begin_vertex>',
            '#include <begin_vertex>\nvec4 wpP = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\nwpP = instanceMatrix * wpP;\n#endif\nwpP = modelMatrix * wpP;\nvWorldPosP = wpP.xyz;\nvWorldNormP = normalize(mat3(modelMatrix) * objectNormal);'
          );
        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <common>',
            `#include <common>
            uniform float uInteriorGlow;
            uniform float uTimeNorm;
            uniform float uRoomSeed;
            uniform sampler2D uDistrict;
            varying vec3 vWorldPosP;
            varying vec3 vWorldNormP;

            float hashRoom(vec2 p) {
              return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
            }

            // Analytical 3D Ray-Box Room Interior Intersection (World-Space Bay Coordinates)
            vec3 evalCorona3DRoom(vec3 wPos, vec3 wNorm, vec3 camPos, float seedBias, out float outLit) {
              vec3 N = normalize(vec3(wNorm.x, 0.0, wNorm.z) + vec3(0.0001, 0.0, 0.0001));
              vec3 T = normalize(cross(vec3(0.0, 1.0, 0.0), N));
              vec3 B = vec3(0.0, 1.0, 0.0);

              // Seamless cylindrical/planar perimeter coordinate so rounded corners NEVER stretch!
              bool isRightWing = wPos.x > -1.35;
              vec2 wingCenter = isRightWing ? vec2(4.65, -0.10) : vec2(-5.55, 1.25);
              vec2 rel = wPos.xz - wingCenter;
              float perimCoord = isRightWing
                ? atan(rel.y, rel.x) * 6.3661977 // 20 bays around 2*PI perimeter
                : (abs(N.z) > 0.5 ? wPos.x * 0.58 : wPos.z * 0.58);

              float flIdx = floor(max(0.0, (wPos.y - ${pHStr}) / ${fHStr}));
              float bayIdx = floor(perimCoord);
              float u = fract(perimCoord) - 0.5;                // [-0.5 .. +0.5] across bay width
              float v = fract(max(0.0, (wPos.y - ${pHStr}) / ${fHStr})) - 0.5; // [-0.5 .. +0.5] floor-to-ceiling

              vec2 cellId = vec2(bayIdx + seedBias * 17.0, flIdx);
              float rnd1 = hashRoom(cellId);
              float rnd2 = hashRoom(cellId + vec2(31.7, 11.3));
              float rnd3 = hashRoom(cellId + vec2(73.1, 53.9));

              // Occupancy & warm Corona Kelvin variation
              float nightW = smoothstep(0.74, 0.96, uTimeNorm);
              float litProb = mix(0.10, 0.38, smoothstep(.38,.75,uTimeNorm)) + .23 * nightW;
              bool isLit = rnd1 < litProb;
              outLit = isLit ? (0.62 + 0.38 * rnd2) : 0.06;

              // View ray from camera into 3D room local space (T = +X, B = +Y, -N = +Z inward depth!)
              vec3 rayW = normalize(wPos - camPos);
              vec3 rd = vec3(dot(rayW, T), dot(rayW, B), max(0.08, dot(rayW, -N)));
              float roomDepth = 1.12 + .83*rnd3; // deep architectural perspective ratio

              float tWallX = ((rd.x > 0.0 ? 0.5 : -0.5) - u) / (abs(rd.x) < 0.001 ? 0.001 : rd.x);
              float tCeilY = ((rd.y > 0.0 ? 0.5 : -0.5) - v) / (abs(rd.y) < 0.001 ? 0.001 : rd.y);
              float tBackZ = roomDepth / rd.z;
              float tHit = min(min(max(0.0, tWallX), max(0.0, tCeilY)), tBackZ);

              vec3 hit = vec3(u, v, 0.0) + rd * tHit;
              // Corner & depth Corona GI ambient occlusion inside the 3D room!
              float cornerAO = smoothstep(0.52, 0.34, abs(hit.x)) * smoothstep(0.52, 0.36, abs(hit.y));
              cornerAO = mix(0.46, 1.0, cornerAO) * mix(1.0, 0.74, clamp(hit.z / roomDepth, 0.0, 1.0));

              vec3 kelvin = mix(vec3(1.06, 0.80, 0.50), vec3(1.02, 0.90, 0.74), rnd3);
              vec3 roomCol = vec3(0.06, 0.055, 0.05);

              if (tHit >= tBackZ - 0.002) {
                // 3D BACK FEATURE WALL (Venetian plaster + warm cove wash + walnut shelving / framed art)
                float y01 = clamp(hit.y + 0.5, 0.0, 1.0);
                vec3 plaster = mix(vec3(0.32, 0.27, 0.22), vec3(0.84, 0.74, 0.62), smoothstep(0.05, 0.92, y01));
                if (rnd2 > 0.42 && abs(hit.x) < 0.26 && y01 > 0.22 && y01 < 0.76) {
                  // Recessed dark smoked-walnut library / travertine art niche with warm shelf LED
                  plaster = mix(vec3(0.14, 0.09, 0.06), vec3(0.72, 0.52, 0.32), smoothstep(0.70, 0.76, y01));
                }
                float slats = smoothstep(.4,.49,abs(fract(hit.x * 18.)-.5));
                float wash = exp(-5. * (1. - y01));
                roomCol = plaster * (0.65 + 0.35 * y01) + kelvin * wash * outLit;
                if (rnd3 > .53 && abs(hit.x) > .22) roomCol *= vec3(.5,.32,.21) * (1.-.5*slats);
              } else if (abs(tHit - tCeilY) < 0.003) {
                if (rd.y > 0.0) {
                  // 3D RECESSED COFFERED CEILING + PERIMETER 2700K LED COVE + DOWNLIGHTS!
                  float trayDist = max(abs(hit.x) * 1.85, abs(hit.z / roomDepth - 0.5) * 1.9);
                  float coveRing = smoothstep(0.66, 0.80, trayDist) * smoothstep(0.95, 0.82, trayDist);
                  float spot1 = smoothstep(0.14, 0.02, length(vec2(hit.x - 0.18, hit.z - roomDepth * 0.42)));
                  float spot2 = smoothstep(0.14, 0.02, length(vec2(hit.x + 0.18, hit.z - roomDepth * 0.42)));
                  roomCol = vec3(0.78, 0.70, 0.60) + kelvin * (coveRing * 1.35 + (spot1 + spot2) * 1.45);
                } else {
                  // 3D WIDE-PLANK EUROPEAN OAK FLOOR + WOVEN RUG
                  bool onRug = abs(hit.x) < 0.32 && hit.z > 0.25 && hit.z < roomDepth * 0.82;
                  roomCol = onRug ? vec3(0.56, 0.50, 0.43) : vec3(0.38, 0.27, 0.18);
                }
              } else {
                // 3D SIDE PARTITION WALLS (grazing warm ceiling wash)
                float y01 = clamp(hit.y + 0.5, 0.0, 1.0);
                roomCol = mix(vec3(0.24, 0.20, 0.16), vec3(0.74, 0.65, 0.54), pow(y01, 0.8));
              }

              // Mid-depth 3D Furniture Silhouette (boucle sofa / dining console at z = 0.58)
              float tMid = 0.58 / rd.z;
              if (tMid < tHit) {
                vec3 midP = vec3(u, v, 0.0) + rd * tMid;
                float sofaH = -0.5 + 0.26 + 0.05 * step(abs(midP.x), 0.24);
                if (midP.y < sofaH && abs(midP.x - (rnd3 - 0.5) * 0.22) < 0.29) {
                  vec3 sofaCol = mix(vec3(0.18, 0.15, 0.12), vec3(0.54, 0.48, 0.41), smoothstep(-0.48, sofaH, midP.y));
                  roomCol = sofaCol;
                }
              }

              // Front Sheer Belgian Linen Curtain Panel on selected bays (at z = 0.10)
              if (rnd2 < 0.65) {
                float sideSign = rnd1 > 0.25 ? 1.0 : -1.0;
                if ((u * sideSign) > -.21+.78*rnd2) {
                  float pleat = 0.67 + 0.23 * sin(u * 97.0 + rnd3*4.0);
                  vec3 drapeCol = vec3(0.74, 0.68, 0.59) * pleat;
                  roomCol = mix(roomCol, drapeCol, 0.72);
                }
              }

              roomCol *= cornerAO;
              if (isLit) {
                roomCol *= kelvin * (0.65 + 0.85 * outLit);
              } else {
                // Cool twilight sky ambient inside unlit apartments
                roomCol *= mix(vec3(0.32, 0.37, 0.45), vec3(0.08, 0.11, 0.18), nightW);
              }

              // Crisp dark-bronze structural window frame edge & slab shadow band (locked in 3D, NEVER slides!)
              float frameMask = (1.0-smoothstep(.467,.49,abs(u)))*(1.0-smoothstep(.41,.48,abs(v)));
              roomCol *= mix(0.12, 1.0, frameMask);
              return roomCol;
            }`
          )
          .replace(
            '#include <map_fragment>',
            `vec3 viewDirGlass = normalize(cameraPosition - vWorldPosP);
             float fresnelGlass = 0.12 + 0.86 * pow(1.0 - max(0.0, dot(normalize(vWorldNormP), viewDirGlass)), 3.8);
             float roomLitAmt = 0.0;
             vec3 room3DCol = evalCorona3DRoom(vWorldPosP, vWorldNormP, cameraPosition, uRoomSeed, roomLitAmt);
             // At grazing angles Low-E champagne glass reflects sky/clouds like a mirror; straight-on shows 3D room depth!
             vec3 glassBaseTint = vec3(0.048, 0.078, 0.128);
             // Sky and the warm horizon reflect at different elevations as the camera orbits.
             vec3 reflectedRay = reflect(-viewDirGlass, normalize(vWorldNormP));
             float skyRatio = smoothstep(-0.21, 0.36, reflectedRay.y);
             float horizon = exp(-abs(reflectedRay.y) * 9.0);
             vec3 glazing = mix(vec3(0.022,0.033,0.041),vec3(0.11,0.21,0.36), skyRatio);
             glazing += vec3(0.115,0.072,0.052) * horizon * smoothstep(0.42,0.72,uTimeNorm);
             // Project the existing skyline plate into the reflected view only.
             // Mirrored azimuth sectors meet continuously at the atan seam.
             vec2 districtUV = vec2(atan(reflectedRay.z, reflectedRay.x) * .63661977 + .5,
                                    .49 + .68 * reflectedRay.y);
             vec3 district = texture2D(uDistrict, districtUV).rgb;
             float daylight = 1. - smoothstep(.74,.95,uTimeNorm);
             float shade = smoothstep(.0,.24,fract((vWorldPosP.y - ${pHStr}) / ${fHStr}));
             vec3 reflectedCity = mix(glazing,district, .78) * mix(vec3(.16,.24,.41),vec3(.86,.97,1.1),daylight);
             room3DCol *= mix(.66,1.,shade);
             diffuseColor.rgb *= mix(room3DCol * 0.72 + glassBaseTint * 0.28, glassBaseTint, fresnelGlass * 0.74);`
          )
          .replace(
            '#include <emissivemap_fragment>',
            `totalEmissiveRadiance = room3DCol * uInteriorGlow * (1.0 - fresnelGlass * 0.72) * (0.24 + 1.04 * roomLitAmt)
              + reflectedCity * (.37 + fresnelGlass * .53) * (1. - .38 * roomLitAmt);`
          );
      };
      return mat;
    };

    const makeGlassPoolMat = (seedOff, emBoost = 0) => injectTrue3DInteriorMapping(new THREE.MeshPhysicalMaterial({
      normalMap: isXray ? null : this.curtainWallMaps.normalMap,
      normalScale: new THREE.Vector2(0.12, 0.12),
      color: isXray ? 0xD9A466 : (isVoronoi ? 0xC8A582 : 0xA1C1CD),
      emissive: new THREE.Color(isXray ? 0xB87A3E : 0xFFFFFF),
      emissiveIntensity: isXray ? 0.26 : (isVoronoi ? 0.34 : (1.0 + emBoost)),
      roughness: 0.045,
      metalness: 0.38,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      envMapIntensity: 1.16,
      transparent: isXray || isVoronoi,
      opacity: isXray ? 0.18 : (isVoronoi ? 0.30 : 1.0),
      depthWrite: !(isXray || isVoronoi),
      clippingPlanes: cp
    }), seedOff);

    this.floorGlassPool = [
      makeGlassPoolMat(0.0),
      makeGlassPoolMat(1.0),
      makeGlassPoolMat(2.0),
      makeGlassPoolMat(3.0)
    ];
    this.hoverGlassMat = makeGlassPoolMat(0.5, 0.75);
    this.selectedGlassMat = makeGlassPoolMat(1.5, 0.28);
    this.filterGlassMat = makeGlassPoolMat(2.5, 0.48);

    this.hoverSlabMat = this.bronzeMat.clone();
    this.hoverSlabMat.emissive = new THREE.Color(0x3D74FF);
    this.hoverSlabMat.emissiveIntensity = 0.42;

    this.selectedSlabMat = this.bronzeMat.clone();
    this.selectedSlabMat.emissive = new THREE.Color(0xC98842);
    this.selectedSlabMat.emissiveIntensity = 0.18;

    this.filterSlabMat = this.bronzeMat.clone();
    this.filterSlabMat.emissive = new THREE.Color(0x3D74FF);
    this.filterSlabMat.emissiveIntensity = 0.28;

    // =========================================================================
    // 1. MONUMENTAL TWO-STOREY ROMAN TRAVERTINE PODIUM + TRANSPARENT GRAND LOBBY
    //    + RECESSED VEHICULAR DRIVE-THROUGH PORTALS (1:1 WITH CORONA REFERENCE!)
    // =========================================================================
    this.podiumGroup = new THREE.Group();
    this.towerRoot.add(this.podiumGroup);

    const podW = 29.2, podD = 17.2, podZ = 0.4;
    // Build U-shaped/portal-carved podium massing so central grand lobby & side vehicular portals have REAL 3D depth!
    const podBack = new THREE.Mesh(new THREE.BoxGeometry(podW - 2.4, this.podiumH, 10.6), this.slabMatBase);
    podBack.position.set(0, this.podiumH * 0.5, podZ - 3.0);
    podBack.castShadow = true;
    podBack.receiveShadow = true;
    this.podiumGroup.add(podBack);

    // Upper Podium Travertine Fascia & Crown Cornice spanning full rounded perimeter (y = 3.2 .. 5.6)
    const podUpperH = 2.45;
    const podUpperGeo = new THREE.ExtrudeGeometry(buildRoundedRectShape(podW, podD, 1.85), {
      depth: podUpperH, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.08, bevelSegments: 2
    });
    podUpperGeo.rotateX(-Math.PI / 2);
    const podUpper = new THREE.Mesh(podUpperGeo, this.slabMatBase);
    podUpper.position.set(0, this.podiumH - podUpperH, podZ);
    podUpper.castShadow = true;
    podUpper.receiveShadow = true;
    this.podiumGroup.add(podUpper);

    // Ground-level solid travertine piers flanking Central Grand Lobby (x in [-5.2..5.2]) & Side Vehicular Portals (x in [±8.4..±12.4])
    const pierH = this.podiumH - podUpperH + 0.05;
    [
      [-6.8, pierH * 0.5, 5.6, 3.1, pierH, 6.6],
      [ 6.8, pierH * 0.5, 5.6, 3.1, pierH, 6.6],
      [-13.5, pierH * 0.5, 2.2, 2.1, pierH, 13.4],
      [ 13.5, pierH * 0.5, 2.2, 2.1, pierH, 13.4]
    ].forEach(([px, py, pz, w, h, d]) => {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), this.slabMatBase);
      pier.position.set(px, py, pz);
      pier.castShadow = true;
      pier.receiveShadow = true;
      this.podiumGroup.add(pier);
    });

    // Dark Recessed Vehicular Drive-Through Portal Tunnels + Warm Soffit Downlights
    const portalDarkMat = new THREE.MeshStandardMaterial({ color: 0x151210, roughness: 0.85, clippingPlanes: cp });
    [-10.4, 10.4].forEach((vx) => {
      const tunnelBack = new THREE.Mesh(new THREE.BoxGeometry(4.2, pierH - 0.1, 0.4), portalDarkMat);
      tunnelBack.position.set(vx, pierH * 0.5, 3.02);
      const tunnelCeil = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.12, 6.4), this.oakSoffitMat);
      tunnelCeil.position.set(vx, pierH - 0.06, 5.6);
      this.podiumGroup.add(tunnelBack, tunnelCeil);
    });

    // Crisp Bronze Parapet Coping Band around Podium Roof Terrace
    const podBandGeo = new THREE.ExtrudeGeometry(buildRoundedRectShape(podW + 0.22, podD + 0.22, 1.92), { depth: 0.20, bevelEnabled: false });
    podBandGeo.rotateX(-Math.PI / 2);
    const podBand = new THREE.Mesh(podBandGeo, this.bronzeMat);
    podBand.position.set(0, this.podiumH - 0.12, podZ);
    this.podiumGroup.add(podBand);

    // Upper Mezzanine Backlit Architectural Bronze Louver Screens (matching Corona render flanks!)
    const backlitScreenMat = new THREE.MeshStandardMaterial({
      color: 0x2E2014,
      emissive: new THREE.Color(0xE89D46),
      emissiveIntensity: 0.62,
      roughness: 0.40,
      clippingPlanes: cp
    });
    this.podiumScreenGlowMat = backlitScreenMat;
    [-9.2, 9.2].forEach((bx) => {
      const back = new THREE.Mesh(new THREE.BoxGeometry(7.6, 1.78, 0.14), backlitScreenMat);
      back.position.set(bx, this.podiumH - 1.32, 9.05);
      this.podiumGroup.add(back);
    });

    if (!isOriginal) {
      const screenRibGeo = new THREE.BoxGeometry(0.09, 1.88, 0.30);
      const ribPositions = [];
      for (let rx = -13.0; rx <= -5.4; rx += 0.28) ribPositions.push([rx, this.podiumH - 1.32, 9.19, 0]);
      for (let rx = 5.4; rx <= 13.0; rx += 0.28) ribPositions.push([rx, this.podiumH - 1.32, 9.19, 0]);
      for (let rz = -6.2; rz <= 7.2; rz += 0.34) {
        ribPositions.push([-14.62, this.podiumH - 1.32, rz, Math.PI / 2]);
        ribPositions.push([ 14.62, this.podiumH - 1.32, rz, Math.PI / 2]);
      }
      const ribInst = new THREE.InstancedMesh(screenRibGeo, this.bronzeMat, ribPositions.length);
      const dummy = new THREE.Object3D();
      ribPositions.forEach(([x, y, z, ry], i) => {
        dummy.position.set(x, y, z);
        dummy.rotation.set(0, ry, 0);
        dummy.updateMatrix();
        ribInst.setMatrixAt(i, dummy.matrix);
      });
      this.podiumGroup.add(ribInst);
    }

    // TRUE TRANSPARENT DOUBLE-HEIGHT GRAND LOBBY ATRIUM (No 48 fake miniature apartment windows!)
    const lobbyH = 3.1;
    const lobbyBackMat = new THREE.MeshPhysicalMaterial({
      map: this.travertineTex,
      color: 0xF5DFBE,
      emissive: new THREE.Color(0xEB9E44),
      emissiveIntensity: 0.19,
      roughness: 0.38,
      clippingPlanes: cp
    });
    this.lobbyGlassMat = lobbyBackMat;

    // Interior lobby floor, backlit travertine feature wall, reception desk & glowing chandelier!
    const lobbyFloor = new THREE.Mesh(new THREE.PlaneGeometry(10.4, 4.4).rotateX(-Math.PI / 2), this.slabMatBase);
    lobbyFloor.position.set(0, 0.16, 6.8);
    const lobbyBackWall = new THREE.Mesh(new THREE.BoxGeometry(10.4, lobbyH, 0.25), lobbyBackMat);
    lobbyBackWall.position.set(0, lobbyH * 0.5, 4.7);
    const lobbyCeil = new THREE.Mesh(new THREE.BoxGeometry(10.4, 0.16, 4.4), this.oakSoffitMat);
    lobbyCeil.position.set(0, lobbyH, 6.8);
    const recDesk = new THREE.Mesh(new THREE.BoxGeometry(3.8, 1.05, 0.85), this.darkBronzeMat);
    recDesk.position.set(0, 0.68, 6.2);
    const recDeskGlow = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.08, 0.05), new THREE.MeshBasicMaterial({ color: 0xFFE3AD }));
    recDeskGlow.position.set(0, 1.16, 6.64);
    this.podiumGroup.add(lobbyFloor, lobbyBackWall, lobbyCeil, recDesk, recDeskGlow);

    // 2 Interior Double-Height Travertine Columns + 3-Tier Golden Atrium Chandelier inside Lobby
    [-3.4, 3.4].forEach((cx) => {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.28, lobbyH, 16), this.slabMatBase);
      col.position.set(cx, lobbyH * 0.5, 6.9);
      this.podiumGroup.add(col);
    });
    const chandMat = new THREE.MeshBasicMaterial({ color: 0xFFE6B4 });
    [1.35, 0.95, 0.55].forEach((rad, ti) => {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(rad, 0.045, 8, 28).rotateX(Math.PI / 2), chandMat);
      ring.position.set(0, lobbyH - 0.26 - ti * 0.18, 7.1);
      this.podiumGroup.add(ring);
    });

    // Crystal-Clear Physical Double-Height Lobby Curtain Glazing + Slim Structural Bronze Mullions
    const clearLobbyGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0x303D49,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
      roughness: 0.03,
      metalness: 0.18,
      clearcoat: 1.0,
      envMapIntensity: 2.35,
      clippingPlanes: cp
    });
    const lobbyGlassPane = new THREE.Mesh(new THREE.PlaneGeometry(10.4, lobbyH), clearLobbyGlassMat);
    lobbyGlassPane.position.set(0, lobbyH * 0.5, 8.95);
    this.podiumGroup.add(lobbyGlassPane);
    for (let mx = -5.2; mx <= 5.21; mx += 1.3) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.08, lobbyH, 0.24), this.darkBronzeMat);
      fin.position.set(mx, lobbyH * 0.5, 8.95);
      this.podiumGroup.add(fin);
    }

    // Sculpted Bronze Revolving Entrance Drum
    const revDrum = new THREE.Mesh(new THREE.CylinderGeometry(1.32, 1.32, 2.65, 24, 1, true), clearLobbyGlassMat);
    revDrum.position.set(0, 1.46, 9.35);
    const revCap = new THREE.Mesh(new THREE.CylinderGeometry(1.38, 1.38, 0.16, 24), this.bronzeMat);
    revCap.position.set(0, 2.84, 9.35);
    // Crossed bronze revolving door wings inside drum
    const wing1 = new THREE.Mesh(new THREE.BoxGeometry(2.48, 2.55, 0.042), clearLobbyGlassMat);
    wing1.position.set(0, 1.44, 9.35);
    wing1.rotation.y = 0.38;
    const wing2 = wing1.clone();
    wing2.rotation.y = 0.38 + Math.PI * 0.5;
    this.podiumGroup.add(revDrum, revCap, wing1, wing2);

    // Sweeping Curved Bronze Porte-Cochère Arrival Canopy (at y = 3.55, towering cleanly above car!)
    const canopyShape = new THREE.Shape();
    canopyShape.moveTo(-6.6, 0);
    canopyShape.quadraticCurveTo(0, 4.2, 6.6, 0);
    canopyShape.lineTo(6.6, -1.6);
    canopyShape.lineTo(-6.6, -1.6);
    canopyShape.closePath();
    const canopyGeo = new THREE.ExtrudeGeometry(canopyShape, { depth: 0.30, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.06, bevelSegments: 3 });
    canopyGeo.rotateX(Math.PI / 2);
    const canopy = new THREE.Mesh(canopyGeo, this.bronzeMat);
    canopy.position.set(0, 3.58, 9.75);
    canopy.castShadow = true;
    this.podiumGroup.add(canopy);

    const canopySoffitGeo = new THREE.ExtrudeGeometry(canopyShape, { depth: 0.06, bevelEnabled: false });
    canopySoffitGeo.rotateX(Math.PI / 2);
    const canopySoffit = new THREE.Mesh(canopySoffitGeo, this.oakSoffitMat);
    canopySoffit.scale.set(0.94, 1, 0.92);
    canopySoffit.position.set(0, 3.27, 9.80);
    this.podiumGroup.add(canopySoffit);

    const canopyCove = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.05, 0.08), new THREE.MeshBasicMaterial({ color: 0xFFD99C }));
    canopyCove.position.set(0, 3.23, 9.15);
    this.podiumGroup.add(canopyCove);
    // Tapered undulating warm light at the canopy lip and recessed porticos.
    const lighting=[];
    const lip=[];
    for (let j=0;j<=44;j++) {
      const t=j/44;
      lip.push(new THREE.Vector3(12.98*(t-.5),3.295,9.835+8.22*t*(1-t)));
    }
    lighting.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(lip),60,.021,5,false));
    const lining=[];
    for(const side of [-1,1]){
      const x=side*10.4;
      for(const dx of [-1.58,1.58]){
        lighting.push(new THREE.BoxGeometry(.036,.035,5.24).translate(x+dx,3.062,5.87));
        lighting.push(new THREE.BoxGeometry(.026,2.69,.038).translate(x+dx,1.56,3.26));
      }
      for(let i=-7;i<=7;i++){
        lining.push(new THREE.BoxGeometry(.065,2.92,.13).translate(x+.245*i,1.64,3.28));
      }
      for(const dx of [-.9,.9]) {
        lighting.push(new THREE.BoxGeometry(.036,1.22,.034).translate(side*6.8+dx,1.84,9.035));
        lining.push(new THREE.BoxGeometry(.107,1.42,.094).translate(side*6.8+dx,1.84,8.97));
      }
      lighting.push(new THREE.BoxGeometry(7.62,.038,.055).translate(side*9.22,3.33,9.34));
      lighting.push(new THREE.BoxGeometry(3,.038,.038).translate(side*3.48,2.73,7.48));
      lining.push(new THREE.BoxGeometry(3.12,.16,.07).translate(side*6.8,.29,8.94));
      for(let j=0;j<4;j++) {
        const height=2.95-.72*j;
        lining.push(new THREE.BoxGeometry(3.08,.015,.014).translate(side*6.8,height,8.902));
      }
    }
    const fixture = new THREE.MeshBasicMaterial({color:0xffd39c});
    fixture.color.multiplyScalar(2.8);
    this.podiumGroup.add(new THREE.Mesh(mergeBufferGeometriesSimple(lighting),fixture),
      new THREE.Mesh(mergeBufferGeometriesSimple(lining),this.darkBronzeMat));

    // Lettering sits on the stone fascia and follows the building in perspective.
    const plaque=document.createElement('canvas');
    plaque.width=1536; plaque.height=192;
    const context=plaque.getContext('2d');
    context.font='500 82px Georgia,serif';
    context.textAlign='center'; context.textBaseline='middle';
    const letters='CENTRAL PARK TOWER';
    for (let i=0;i<letters.length;i++) {
      const x=768+(i-(letters.length-1)/2)*77;
      context.fillStyle='#f5dbb3';context.fillText(letters[i],x,102);
      context.fillStyle='#2a2119';context.fillText(letters[i],x,97);
    }
    const type=new THREE.CanvasTexture(plaque);
    type.colorSpace=THREE.SRGBColorSpace;
    type.anisotropy=this.maxAniso;
    const sign=new THREE.Mesh(new THREE.PlaneGeometry(8.6,1.075),new THREE.MeshBasicMaterial({
      map:type, transparent:true, depthWrite:false,clippingPlanes:cp
    }));
    sign.position.set(0,4.48,9.105);
    this.podiumGroup.add(sign);


    // Architectural Slatted-Bronze & Oak Roof Pergolas (replaces unrealistic rubbery waving cloth sheets!)
    [[-10.4, 4.4], [10.4, 4.4]].forEach(([cx, cz]) => {
      const pergFrame = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.14, 3.6), this.bronzeMat);
      pergFrame.position.set(cx, this.podiumH + 2.45, cz);
      pergFrame.castShadow = !isXray;
      this.podiumGroup.add(pergFrame);
      [[-2.05, -1.65], [2.05, -1.65], [-2.05, 1.65], [2.05, 1.65]].forEach(([px, pz]) => {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.07, 2.45, 8), this.darkBronzeMat);
        post.position.set(cx + px, this.podiumH + 1.22, cz + pz);
        this.podiumGroup.add(post);
      });
    });

    // =========================================================================
    // 2. FULL-HEIGHT CENTRAL SCULPTED BRONZE SHEAR CORE & REFINED WARM ELEVATOR
    // =========================================================================
    const totalTowerH = this.podiumH + this.totalFloors * this.floorH;
    const coreMat = isVoronoi
      ? new THREE.MeshPhysicalMaterial({
          map: this.copperMaps.map, normalMap: this.copperMaps.normalMap,
          color: 0xC88A56, emissive: new THREE.Color(0xE88D3C), emissiveIntensity: 0.65,
          roughness: 0.24, metalness: 0.90, envMapIntensity: 2.0, clippingPlanes: cp
        })
      : this.bronzeMat;
    const shearCore = new THREE.Mesh(new THREE.BoxGeometry(2.25, totalTowerH + 3.0, 10.8), coreMat);
    shearCore.position.set(-1.35, (totalTowerH + 3.0) * 0.5, 0.45);
    shearCore.castShadow = !isXray;
    shearCore.receiveShadow = !isXray;
    this.core = shearCore;
    this.towerRoot.add(shearCore);

    // Smoked-bronze architectural elevator reveal channel + warm champagne glass cab (no neon blue!)
    const shaftGlass = new THREE.Mesh(new THREE.BoxGeometry(0.54, totalTowerH - 1.5, 0.35), this.darkBronzeMat);
    shaftGlass.position.set(-1.35, totalTowerH * 0.5 + 0.5, 5.88);
    this.shaft = shaftGlass;
    this.towerRoot.add(shaftGlass);

    this.elevatorCab = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, this.floorH * 0.78, 0.28),
      new THREE.MeshBasicMaterial({ color: 0xF5C98B })
    );
    this.elevatorCab.position.set(-1.35, this.podiumH + 39 * this.floorH, 5.98);
    this.towerRoot.add(this.elevatorCab);

    // =========================================================================
    // 3. 40 MONUMENTAL FLOORS — ULTRA-BATCHED CROSS-FLOOR INSTANCING!
    // Collapses ~540 per-floor facade/planter draw calls into ~11 InstancedMeshes!
    // =========================================================================
    const rightW = 11.2, rightD = 12.4, rightR = 2.95;
    const leftW = 7.0, leftD = 11.2;
    const rightX = 4.65, rightZ = -0.10;
    const leftX = -5.55, leftZ = 1.25;

    const rightSlabShape = buildRoundedRectShape(rightW, rightD, rightR);
    const rightSlabGeo = parts.Terrace || new THREE.ExtrudeGeometry(rightSlabShape, {
      depth: 0.20, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 2
    });
    if (!parts.Terrace) rightSlabGeo.rotateX(Math.PI / 2);

    const rightGlassStdGeo = parts.Curve || new THREE.ExtrudeGeometry(
      buildRoundedRectShape(rightW - 1.45, rightD - 1.45, rightR - 0.65),
      { depth: this.floorH - 0.20, bevelEnabled: false }
    );
    if (!parts.Curve) rightGlassStdGeo.rotateX(Math.PI / 2);

    // Recessed Sky-Loggia Curtain Wall (steps 2.35m inward so planted terrace sits INSIDE the slab with ZERO clipping!)
    const rightGlassLoggiaGeo = parts.Recess || new THREE.ExtrudeGeometry(
      buildRoundedRectShape(rightW - 3.65, rightD - 3.65, Math.max(0.6, rightR - 1.45)),
      { depth: this.floorH - 0.20, bevelEnabled: false }
    );
    if (!parts.Recess) rightGlassLoggiaGeo.rotateX(Math.PI / 2);

    const leftGlassGeo = parts.West || new THREE.BoxGeometry(leftW - 0.52, this.floorH - 0.10, leftD - 0.52);
    const leftSlabStdGeo = parts.String || new THREE.BoxGeometry(leftW + 0.18, 0.16, leftD + 0.18);
    const leftSlabBeltGeo = parts.Belt || new THREE.BoxGeometry(leftW + 0.46, 0.28, leftD + 0.46);

    const rightRailPts = buildRoundedRectPerimeterPoints(rightW - 0.12, rightD - 0.12, rightR, 7);
    const mullionGeo = new THREE.BoxGeometry(0.065, this.floorH - 0.20, 0.12);
    const railSegGeo = new THREE.BoxGeometry(1, 0.40, 0.038);
    const handrailSegGeo = new THREE.BoxGeometry(1, 0.038, 0.062);
    const pilasterGeo = parts.Fin || new THREE.BoxGeometry(0.28, this.floorH, 0.68);
    const fineMullionGeo = parts.Cap || new THREE.BoxGeometry(0.10, this.floorH, 0.34);
    const loggiaColGeo = new THREE.CylinderGeometry(0.14, 0.14, this.floorH - 0.18, 12);

    // Collect cross-floor instance transforms (preserving per-floor slice indices for hover pull-out!)
    const railMats = [], handrailMats = [], mulMats = [], pilMats = [], fineMats = [], loggiaColMats = [], soffitMats = [];
    const planterSpecs = []; // [x, y, z, w, d, withTree, treeScale]

    // Ground & Podium Roof Terrace Planters (batched into the exact same global InstancedMeshes!)
    [[-7.2, 0.05, 10.6], [7.2, 0.05, 10.6], [-9.4, 0.05, 11.4], [9.4, 0.05, 11.4]].forEach(([sx, sy, sz]) => {
      planterSpecs.push([sx, sy, sz, 1.9, 1.9, true, 0.62]);
    });
    [
      [-12.2, 6.8], [-8.4, 7.2], [8.4, 7.2], [12.2, 6.8],
      [-12.6, 2.8], [12.6, 2.8], [-12.6, -1.6], [12.6, -1.6], [-11.8, -5.4], [11.8, -5.4]
    ].forEach(([px, pz], idx) => {
      planterSpecs.push([px, this.podiumH, pz, 2.6, 2.2, idx % 2 === 0 || Math.abs(px) > 10, 0.72 + (idx % 3) * 0.10]);
    });

    const piece = new THREE.Object3D();

    for (let fl = 1; fl <= this.totalFloors; fl++) {
      const yBase = this.podiumH + (fl - 1) * this.floorH;
      // Double-height sculptural planted sky-loggia breaks matching Central Park Tower Corona elevation!
      const isPocketTerrace = !isOriginal && (fl === 14 || fl === 15 || fl === 27 || fl === 28);
      const isLowerLoggiaFloor = !isOriginal && (fl === 14 || fl === 27);
      const isBeltFloor = fl % 2 === 0;
      const vIdx = (fl * 7 + (fl % 3)) % 4;

      const floorGroup = new THREE.Group();
      floorGroup.position.set(0, yBase, 0);
      this.towerRoot.add(floorGroup);

      const baseGlassMat = this.floorGlassPool[vIdx];

      const slabMesh = new THREE.Mesh(rightSlabGeo, this.bronzeMat);
      slabMesh.position.set(rightX, 0.20, rightZ);
      // ALL 40 floors cast crisp Corona shadows (eliminating alternating unshadowed odd-floor glitch!)
      slabMesh.castShadow = !isXray;
      slabMesh.receiveShadow = !isXray;
      slabMesh.userData.floorNum = fl;
      floorGroup.add(slabMesh);

      piece.position.set(rightX, yBase + 0.055, rightZ);
      piece.rotation.set(0, 0, 0);
      piece.scale.set(0.955, 0.32, 0.955);
      piece.updateMatrix();
      const soffitIdx = soffitMats.length;
      soffitMats.push(piece.matrix.clone());

      const glassMesh = new THREE.Mesh(isPocketTerrace ? rightGlassLoggiaGeo : rightGlassStdGeo, baseGlassMat);
      glassMesh.position.set(rightX, this.floorH, rightZ);
      glassMesh.userData.floorNum = fl;
      floorGroup.add(glassMesh);

      const railStart = railMats.length;
      const mulStart = mulMats.length;
      const mulRadFactor = isPocketTerrace ? 0.68 : 0.87;
      for (let k = 0; k < rightRailPts.length; k++) {
        const p0 = rightRailPts[k];
        const p1 = rightRailPts[(k + 1) % rightRailPts.length];
        const mx = (p0.x + p1.x) * 0.5;
        const mz = (p0.y + p1.y) * 0.5;
        const dx = p1.x - p0.x;
        const dz = p1.y - p0.y;
        const segLen = Math.hypot(dx, dz) + 0.02;

        piece.position.set(rightX + mx, yBase + 0.40, rightZ + mz);
        piece.rotation.set(0, -Math.atan2(dz, dx), 0);
        piece.scale.set(segLen, 1, 1);
        piece.updateMatrix();
        railMats.push(piece.matrix.clone());

        piece.position.y = yBase + 0.61;
        piece.updateMatrix();
        handrailMats.push(piece.matrix.clone());

        if (k % 2 === 0) {
          piece.position.set(rightX + p0.x * mulRadFactor, yBase + 0.20 + (this.floorH - 0.20) * 0.5, rightZ + p0.y * mulRadFactor);
          piece.rotation.set(0, 0, 0);
          piece.scale.set(1, 1, 1);
          piece.updateMatrix();
          mulMats.push(piece.matrix.clone());
        }
      }

      if (isPocketTerrace && !isXray) {
        // Architectural perimeter bronze columns along the recessed sky loggia
        [
          [rightX + 4.35, rightZ + 3.4], [rightX + 1.8, rightZ + 5.1],
          [rightX - 1.8, rightZ + 5.1],  [rightX + 4.6, rightZ - 1.8]
        ].forEach(([cx, cz]) => {
          piece.position.set(cx, yBase + 0.20 + (this.floorH - 0.20) * 0.5, cz);
          piece.rotation.set(0, 0, 0);
          piece.scale.set(1, 1, 1);
          piece.updateMatrix();
          loggiaColMats.push(piece.matrix.clone());
        });

        // Place planters ONLY on the lower floor of the double-height loggia, tucked cleanly inside the slab!
        if (isLowerLoggiaFloor) {
          planterSpecs.push(
            [rightX + 3.15, yBase + 0.20, rightZ + 3.35, 1.55, 1.35, true, 0.56],
            [rightX - 0.45, yBase + 0.20, rightZ + 4.35, 1.65, 1.25, true, 0.52],
            [rightX + 3.75, yBase + 0.20, rightZ - 0.45, 1.35, 1.45, true, 0.48]
          );
        }
      }

      const leftCore = new THREE.Mesh(leftGlassGeo, baseGlassMat);
      leftCore.position.set(leftX, this.floorH * 0.5, leftZ);
      leftCore.userData.floorNum = fl;
      floorGroup.add(leftCore);

      const leftSlab = new THREE.Mesh(isBeltFloor ? leftSlabBeltGeo : leftSlabStdGeo, this.bronzeMat);
      leftSlab.position.set(leftX, 0.10, leftZ);
      leftSlab.castShadow = !isXray;
      leftSlab.receiveShadow = !isXray;
      floorGroup.add(leftSlab);

      const pilStart = pilMats.length;
      const pilCoords = [
        [leftX - leftW * 0.5, yBase + this.floorH * 0.5, leftZ + leftD * 0.5, 0],
        [leftX - leftW * 0.16, yBase + this.floorH * 0.5, leftZ + leftD * 0.5, 0],
        [leftX + leftW * 0.16, yBase + this.floorH * 0.5, leftZ + leftD * 0.5, 0],
        [leftX + leftW * 0.5, yBase + this.floorH * 0.5, leftZ + leftD * 0.5, 0],
        [leftX - leftW * 0.5, yBase + this.floorH * 0.5, leftZ - leftD * 0.5, 0],
        [leftX + leftW * 0.5, yBase + this.floorH * 0.5, leftZ - leftD * 0.5, 0],
        [leftX - leftW * 0.5, yBase + this.floorH * 0.5, leftZ - leftD * 0.18, Math.PI / 2],
        [leftX - leftW * 0.5, yBase + this.floorH * 0.5, leftZ + leftD * 0.18, Math.PI / 2]
      ];
      pilCoords.forEach(([x, y, z, ry]) => {
        piece.position.set(x, y, z);
        piece.rotation.set(0, ry, 0);
        piece.scale.set(1, 1, 1);
        piece.updateMatrix();
        pilMats.push(piece.matrix.clone());
      });

      const fineStart = fineMats.length;
      const fineCoords = [];
      for (const fx of [-leftW * 0.33, 0, leftW * 0.33]) {
        fineCoords.push([leftX + fx, yBase + this.floorH * 0.5, leftZ + leftD * 0.5 - 0.06, 0]);
        fineCoords.push([leftX + fx, yBase + this.floorH * 0.5, leftZ - leftD * 0.5 + 0.06, 0]);
      }
      for (const fz of [-leftD * 0.33, 0, leftD * 0.33]) {
        fineCoords.push([leftX - leftW * 0.5 + 0.06, yBase + this.floorH * 0.5, leftZ + fz, Math.PI / 2]);
      }
      fineCoords.forEach(([x, y, z, ry]) => {
        piece.position.set(x, y, z);
        piece.rotation.set(0, ry, 0);
        piece.scale.set(1, 1, 1);
        piece.updateMatrix();
        fineMats.push(piece.matrix.clone());
      });

      this.interactiveMeshes.push(slabMesh, glassMesh, leftCore);
      this.floorRecords.push({
        fl,
        yCenter: yBase + this.floorH * 0.5,
        rx: 6.5,
        rz: 7.2,
        group: floorGroup,
        slabMeshes: [slabMesh, leftSlab],
        glassMeshes: [glassMesh, leftCore],
        baseGlassMat,
        slabMat: this.bronzeMat,
        winMat: baseGlassMat,
        stateTag: 'base',
        isSkyLoggia: isPocketTerrace,
        pullOffset: 0,
        prevPull: 0,
        soffitIdx,
        railRange: [railStart, railMats.length],
        mulRange: [mulStart, mulMats.length],
        pilRange: [pilStart, pilMats.length],
        fineRange: [fineStart, fineMats.length]
      });
    }

    // Keep per-floor meshes for CPU picking and animated pull-outs. The rest
    // share draw calls by geometry and material, including the four room seeds.
    this.envelopeBatches = [];
    if (!isXray && !isVoronoi) {
      const buckets = new Map();
      for (const floor of this.floorRecords) {
        for (const mesh of [...floor.slabMeshes, ...floor.glassMeshes]) {
          const key = mesh.geometry.id + '/' + mesh.material.id;
          if (!buckets.has(key)) buckets.set(key, []);
          mesh.updateMatrix();
          const matrix = mesh.matrix.clone();
          matrix.elements[13] += floor.group.position.y;
          buckets.get(key).push({floor, matrix});
        }
      }
      for (const [key, entries] of buckets) {
        const [geometry, material] = key.split('/').map(Number);
        const first = entries[0].floor;
        const sample = [...first.slabMeshes, ...first.glassMeshes].find(
          part => part.geometry.id === geometry && part.material.id === material);
        const batch = new THREE.InstancedMesh(sample.geometry, sample.material, entries.length);
        batch.castShadow = sample.castShadow;
        batch.receiveShadow = sample.receiveShadow;
        this.towerRoot.add(batch);
        this.envelopeBatches.push({batch,entries});
      }
      for (const floor of this.floorRecords) floor.group.visible = false;
      this._syncEnvelope();
    }

    // Spawn single tower-wide InstancedMeshes (6 draw calls total for ALL 40 floors' details!)
    const buildTowerInst = (geo, mat, mats, castShadow = false) => {
      if (!mats.length) return null;
      const im = new THREE.InstancedMesh(geo, mat, mats.length);
      im.castShadow = castShadow && !isXray;
      im.receiveShadow = !isXray;
      for (let i = 0; i < mats.length; i++) im.setMatrixAt(i, mats[i]);
      im.instanceMatrix.needsUpdate = true;
      im.userData.baseMatrices = mats;
      this.towerRoot.add(im);
      return im;
    };
    this._instSoffits = buildTowerInst(rightSlabGeo, this.oakSoffitMat, soffitMats, false);
    this._instRails = buildTowerInst(railSegGeo, this.glassRailMat, railMats, false);
    this._instHandrails = buildTowerInst(handrailSegGeo, this.bronzeMat, handrailMats, false);
    this._instMullions = buildTowerInst(mullionGeo, this.darkBronzeMat, mulMats, false);
    this._instPilasters = buildTowerInst(pilasterGeo, this.bronzeMat, pilMats, true);
    this._instFineMullions = buildTowerInst(fineMullionGeo, this.darkBronzeMat, fineMats, false);
    if (loggiaColMats.length) buildTowerInst(loggiaColGeo, this.bronzeMat, loggiaColMats, true);

    // Globally batch ALL 20 Podium & Sky-Loggia Planters + Botanical Trees into 5 single InstancedMeshes!
    if (!isXray && planterSpecs.length) {
      this._buildBatchedLuxuryPlanters(planterSpecs, cp);
    }

    // =========================================================================
    // 4. TRUE 3D TRIANGULATED ORIGAMI FOLDED COPPER CROWN & PENTHOUSE BELVEDERE
    // =========================================================================
    const topY = this.podiumH + this.totalFloors * this.floorH;
    this.crownY = topY + 4.4;

    const crownGroup = new THREE.Group();
    crownGroup.position.set(0, topY, 0);
    this.crown = crownGroup;
    this.towerRoot.add(crownGroup);

    // Right rounded wing crown cornice + recessed rooftop sky-deck glass balustrade
    const rightCapGeo = new THREE.ExtrudeGeometry(buildRoundedRectShape(rightW + 0.44, rightD + 0.44, rightR + 0.14), {
      depth: 0.68, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.12, bevelSegments: 3
    });
    rightCapGeo.rotateX(Math.PI / 2);
    const rightCap = new THREE.Mesh(rightCapGeo, this.bronzeMat);
    rightCap.position.set(rightX, 0.76, rightZ);
    rightCap.castShadow = true;
    crownGroup.add(rightCap);

    const roofParapet = new THREE.Mesh(
      new THREE.ExtrudeGeometry(buildRoundedRectShape(rightW - 0.75, rightD - 0.75, rightR - 0.35), { depth: 0.92, bevelEnabled: false }).rotateX(Math.PI / 2),
      this.glassRailMat
    );
    roofParapet.position.set(rightX, 1.66, rightZ);
    crownGroup.add(roofParapet);

    // Rooftop architectural bronze louver MEP screen tucked cleanly behind right crown parapet
    const mepScreen = new THREE.Mesh(new THREE.BoxGeometry(rightW * 0.56, 1.25, rightD * 0.52), this.darkBronzeMat);
    mepScreen.position.set(rightX - 0.4, 1.38, rightZ - 0.5);
    mepScreen.castShadow = true;
    crownGroup.add(mepScreen);

    // Tall Left Wing Penthouse Clerestory & Sculptural Origami Folded Copper Wing Canopy
    const leftExtH = 3.45;
    const darkBandMat = new THREE.MeshPhysicalMaterial({
      normalMap: this.curtainWallMaps.normalMap,
      normalScale: new THREE.Vector2(0.08, 0.08),
      color: 0x1A222E,
      roughness: 0.035,
      metalness: 0.52,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      emissive: new THREE.Color(0xD4924A),
      emissiveIntensity: 0.24,
      envMapIntensity: 2.4,
      clippingPlanes: cp
    });
    const leftCrownGlass = new THREE.Mesh(new THREE.BoxGeometry(leftW - 0.24, leftExtH, leftD - 0.24), darkBandMat);
    leftCrownGlass.position.set(leftX, leftExtH * 0.5, leftZ);
    crownGroup.add(leftCrownGlass);

    for (const mx of [-leftW * 0.34, 0, leftW * 0.34]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.12, leftExtH, 0.22), this.darkBronzeMat);
      m.position.set(leftX + mx, leftExtH * 0.5, leftZ + leftD * 0.5 - 0.04);
      crownGroup.add(m);
    }

    // Monumental vertical copper fin wall anchoring the east flank of the folded crown (matches tower-masterpiece.webp!)
    const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.62, leftExtH + 1.55, leftD + 0.55), this.copperMat);
    cheek.position.set(leftX + leftW * 0.5 + 0.22, (leftExtH + 1.55) * 0.5, leftZ);
    cheek.castShadow = true;
    crownGroup.add(cheek);

    // 3D Multi-Plane Triangulated Origami Folded Copper Canopy (swept forward prow + dramatic V-valley fold!)
    const bladeShape = new THREE.Shape();
    bladeShape.moveTo(-leftW * 0.82, 2.15);
    bladeShape.lineTo(-0.35, 0.82);
    bladeShape.lineTo(leftW * 0.78, 1.62);
    bladeShape.lineTo(leftW * 0.74, 1.24);
    bladeShape.lineTo(-0.35, 0.38);
    bladeShape.lineTo(-leftW * 0.74, 1.68);
    bladeShape.closePath();

    const bladeDepth = leftD + 3.4;
    const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
      depth: bladeDepth, bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.07, bevelSegments: 3
    });
    // Taper & pitch the origami prow in 3D so front overhang sweeps upward and outward dynamically!
    const bPos = bladeGeo.attributes.position;
    for (let i = 0; i < bPos.count; i++) {
      const bx = bPos.getX(i), by = bPos.getY(i), bz = bPos.getZ(i);
      // The rear bevel extends below zero. A fractional power there produces NaN vertices.
      const zNorm = THREE.MathUtils.clamp(bz / bladeDepth, 0, 1);
      const prowLift = Math.pow(zNorm, 1.5) * 0.68;
      const wingFlare = 1.0 + zNorm * 0.12;
      bPos.setXYZ(i, bx * wingFlare, by + prowLift, bz);
    }
    bladeGeo.computeVertexNormals();

    const copperBlade = new THREE.Mesh(bladeGeo, this.copperMat);
    copperBlade.position.set(leftX, leftExtH - 0.12, leftZ - bladeDepth * 0.5 + 0.55);
    copperBlade.castShadow = true;
    copperBlade.receiveShadow = true;
    crownGroup.add(copperBlade);

    // Recessed warm slatted-oak & dark-bronze crown soffit reveal + subtle warm linear grazing wash
    const soffitPlate = new THREE.Mesh(new THREE.BoxGeometry(leftW * 1.12, 0.16, leftD + 1.6), this.darkBronzeMat);
    soffitPlate.position.set(leftX + 0.04, leftExtH + 0.22, leftZ + 0.22);
    const crownCove = new THREE.Mesh(new THREE.BoxGeometry(leftW * 0.92, 0.05, 0.08), new THREE.MeshBasicMaterial({ color: 0xFFDCA4 }));
    crownCove.position.set(leftX, leftExtH + 0.12, leftZ + leftD * 0.5 - 0.08);
    crownGroup.add(soffitPlate, crownCove);

    const avMat = new THREE.MeshBasicMaterial({ color: 0xFF3B28 });
    [-5.0, 5.2].forEach((az) => {
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.75, 6), this.darkBronzeMat);
      mast.position.set(leftX - leftW * 0.74, leftExtH + 2.55, leftZ + az);
      const av = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), avMat);
      av.position.set(leftX - leftW * 0.74, leftExtH + 2.95, leftZ + az);
      crownGroup.add(mast, av);
    });
    this.beacons.push(avMat);

    this.voronoiInst = null;
    this.voronoiSeeds = [];
    if (isVoronoi) {
      this._buildVoronoiFractureShards(rightX, rightZ, rightW, rightD, leftX, leftZ, leftW, leftD);
    } else {
      this.voronoiProgress = 0;
    }

    this.setTimeOfDay(this.timeNorm);
    this.requestShadowUpdate();
  }

  _buildBatchedLuxuryPlanters(specs, cp) {
    const boxGeo = new THREE.BoxGeometry(1, 0.44, 1);
    const copGeo = new THREE.BoxGeometry(1, 0.06, 1);
    const soilGeo = new THREE.BoxGeometry(1, 0.06, 1);
    const grassCardGeo = new THREE.PlaneGeometry(1.15, 0.62);
    grassCardGeo.translate(0, 0.28, 0);
    const gCross = mergeBufferGeometriesSimple([grassCardGeo, grassCardGeo.clone().rotateY(Math.PI * 0.5)]);
    // Re-add UVs for alpha-cutout botanical grass & olive tree cards
    const makeCrossedCardGeo = (w, h, yOff = 0) => {
      const g1 = new THREE.PlaneGeometry(w, h);
      g1.translate(0, yOff, 0);
      const g2 = g1.clone().rotateY(Math.PI * 0.5);
      const g3 = g1.clone().rotateY(Math.PI * 0.25).rotateX(0.16);
      const list = [g1, g2, g3];
      let tot = 0;
      list.forEach((g) => { tot += g.attributes.position.count; });
      const P = new Float32Array(tot * 3), N = new Float32Array(tot * 3), U = new Float32Array(tot * 2);
      const idx = [];
      let vOff = 0;
      list.forEach((g) => {
        P.set(g.attributes.position.array, vOff * 3);
        N.set(g.attributes.normal.array, vOff * 3);
        U.set(g.attributes.uv.array, vOff * 2);
        const gi = g.index.array;
        for (let i = 0; i < gi.length; i++) idx.push(gi[i] + vOff);
        vOff += g.attributes.position.count;
      });
      const out = new THREE.BufferGeometry();
      out.setAttribute('position', new THREE.BufferAttribute(P, 3));
      out.setAttribute('normal', new THREE.BufferAttribute(N, 3));
      out.setAttribute('uv', new THREE.BufferAttribute(U, 2));
      out.setIndex(idx);
      return out;
    };
    void gCross;

    const grassClusterGeo = makeCrossedCardGeo(1.05, 0.58, 0.26);
    const canopyCardsGeo = makeCrossedCardGeo(2.35, 1.95, 2.05);
    const trunkGeo = new THREE.CylinderGeometry(0.10, 0.18, 1.65, 7);
    trunkGeo.translate(0, 0.82, 0);

    const soilMat = new THREE.MeshStandardMaterial({ color: 0x2B2118, roughness: 0.96, clippingPlanes: cp });
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5B4938, roughness: 0.90, clippingPlanes: cp });
    const foliageMat = new THREE.MeshStandardMaterial({
      map: this.oliveClusterTex,
      color: 0x8BA66E,
      alphaTest: 0.32,
      side: THREE.DoubleSide,
      roughness: 0.76,
      clippingPlanes: cp
    });

    const n = specs.length;
    const treeSpecs = specs.filter((s) => s[5]);
    const boxIM = new THREE.InstancedMesh(boxGeo, this.slabMatBase, n);
    const copIM = new THREE.InstancedMesh(copGeo, this.bronzeMat, n);
    const soilIM = new THREE.InstancedMesh(soilGeo, soilMat, n);
    const grassIM = new THREE.InstancedMesh(grassClusterGeo, foliageMat, n * 4);
    boxIM.castShadow = true; boxIM.receiveShadow = true;

    const dm = new THREE.Object3D();
    let gi = 0;
    specs.forEach(([px, py, pz, w, d], i) => {
      dm.rotation.set(0, 0, 0);
      dm.position.set(px, py + 0.22, pz);
      dm.scale.set(w, 1, d);
      dm.updateMatrix();
      boxIM.setMatrixAt(i, dm.matrix);

      dm.position.set(px, py + 0.45, pz);
      dm.scale.set(w + 0.12, 1, d + 0.12);
      dm.updateMatrix();
      copIM.setMatrixAt(i, dm.matrix);

      dm.position.set(px, py + 0.43, pz);
      dm.scale.set(Math.max(0.2, w - 0.18), 1, Math.max(0.2, d - 0.18));
      dm.updateMatrix();
      soilIM.setMatrixAt(i, dm.matrix);

      [[-0.28, -0.22, 0.3], [0.28, -0.20, 1.1], [-0.24, 0.24, 2.0], [0.26, 0.24, 0.8]].forEach(([gx, gz, ry]) => {
        dm.position.set(px + gx * w, py + 0.42, pz + gz * d);
        dm.rotation.set(0, ry, 0);
        dm.scale.set(0.85, 0.85, 0.85);
        dm.updateMatrix();
        grassIM.setMatrixAt(gi++, dm.matrix);
      });
    });

    this.towerRoot.add(boxIM, copIM, soilIM, grassIM);

    if (treeSpecs.length) {
      const trkIM = new THREE.InstancedMesh(trunkGeo, trunkMat, treeSpecs.length);
      const canIM = new THREE.InstancedMesh(canopyCardsGeo, foliageMat, treeSpecs.length);
      trkIM.castShadow = true;
      canIM.castShadow = true;
      treeSpecs.forEach(([px, py, pz, , , , sc], ti) => {
        dm.position.set(px, py + 0.38, pz);
        dm.rotation.set(0, ti * 1.37, 0);
        dm.scale.setScalar(sc);
        dm.updateMatrix();
        trkIM.setMatrixAt(ti, dm.matrix);
        canIM.setMatrixAt(ti, dm.matrix);
      });
      this.towerRoot.add(trkIM, canIM);
    }
  }

  _buildVoronoiFractureShards(rightX, rightZ, rightW, rightD, leftX, leftZ, leftW, leftD) {
    const rng = seededRng(202699);
    const shardShape = new THREE.Shape();
    const verts = [
      [-0.78, -0.52], [0.12, -0.84], [0.86, -0.26],
      [0.64, 0.68], [-0.24, 0.88], [-0.90, 0.24]
    ];
    verts.forEach(([vx, vy], i) => {
      if (i === 0) shardShape.moveTo(vx, vy); else shardShape.lineTo(vx, vy);
    });
    shardShape.closePath();
    const shardGeo = new THREE.ExtrudeGeometry(shardShape, {
      depth: 0.08, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.025, bevelSegments: 1
    });
    shardGeo.center();

    const shardMat = new THREE.MeshPhysicalMaterial({
      map: this.copperMaps.map,
      normalMap: this.copperMaps.normalMap,
      roughnessMap: this.copperMaps.roughnessMap,
      color: 0xDFB68C,
      emissive: new THREE.Color(0xD9742A),
      emissiveIntensity: 0.34,
      roughness: 0.24,
      metalness: 0.86,
      clearcoat: 0.48,
      envMapIntensity: 2.1
    });

    const count = IS_MOBILE ? 160 : 280;
    const instMesh = new THREE.InstancedMesh(shardGeo, shardMat, count);
    const seeds = [];
    const totalH = this.totalFloors * this.floorH;
    const palette = [new THREE.Color(0xC88F60), new THREE.Color(0xDFC7A8), new THREE.Color(0x8D6344), new THREE.Color(0xB97D52)];

    for (let i = 0; i < count; i++) {
      const onRight = i < count * 0.66;
      const cx = onRight ? rightX : leftX;
      const cz = onRight ? rightZ : leftZ;
      const rx = (onRight ? rightW : leftW) * 0.51;
      const rz = (onRight ? rightD : leftD) * 0.51;
      const ang = rng() * Math.PI * 2;
      const y = this.podiumH + 0.8 + rng() * (totalH - 1.2);
      const bx = cx + Math.cos(ang) * rx;
      const bz = cz + Math.sin(ang) * rz;
      const nx = Math.cos(ang), nz = Math.sin(ang);
      instMesh.setColorAt(i, palette[i % palette.length]);
      seeds.push({
        bx, by: y, bz,
        nx, ny: (rng() - 0.45) * 0.26, nz,
        dist: 2.6 + rng() * 6.4,
        rotX: (rng() - 0.5) * 0.85,
        rotY: Math.atan2(nx, nz),
        rotZ: (rng() - 0.5) * 0.65,
        sx: 0.65 + rng() * 0.85,
        sy: 0.85 + rng() * 1.35,
        phase: rng() * Math.PI * 2
      });
    }
    if (instMesh.instanceColor) instMesh.instanceColor.needsUpdate = true;
    this.voronoiSeeds = seeds;
    this.voronoiInst = instMesh;
    this.voronoiProgress = 0.01;
    this.towerRoot.add(instMesh);
  }

  setClipHeight(y) {
    if (Math.abs(this.clipPlane.constant - y) > 0.05) {
      this.renderer.localClippingEnabled = y < 999;
      this.clipPlane.constant = y;
      this.requestShadowUpdate();
    }
  }

  setArchMode(mode) {
    if (this.archMode === mode) return;
    this.archMode = mode;
    this._buildTowerMassing();
  }

  _buildProximityArcs() {
    this.arcsGroup = new THREE.Group();
    this.arcsGroup.visible = false;
    this.scene.add(this.arcsGroup);
    this.arcSpecs = [
      { id: 'downtown', label: 'Empire State Building', end: new THREE.Vector3(58, 12, -165), peak: 78, color: 0x68A0FF },
      { id: 'mall',     label: 'Columbus Circle', end: new THREE.Vector3(-92, 6, -42), peak: 46, color: 0xEFC89E },
      { id: 'palm',     label: 'Lincoln Center', end: new THREE.Vector3(-148, 8, 56), peak: 62, color: 0x38BDF8 },
      { id: 'airport',  label: 'Midtown East', end: new THREE.Vector3(145, 10, -78), peak: 68, color: 0xF5B562 }
    ];
    this.arcPulses = [];
    const origin = new THREE.Vector3(0, this.podiumH + 38 * this.floorH, 0);
    this.arcSpecs.forEach((sp, i) => {
      const mid = origin.clone().lerp(sp.end, 0.5);
      mid.y = sp.peak;
      const curve = new THREE.QuadraticBezierCurve3(origin, mid, sp.end);
      const tube = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 36, 0.28, 6, false),
        new THREE.MeshBasicMaterial({ color: sp.color, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      const pin = new THREE.Mesh(new THREE.SphereGeometry(1.15, 12, 10), new THREE.MeshBasicMaterial({ color: sp.color }));
      pin.position.copy(sp.end);
      const pulse = new THREE.Mesh(
        new THREE.SphereGeometry(0.95, 10, 8),
        new THREE.MeshBasicMaterial({ color: 0xFFFFFF, blending: THREE.AdditiveBlending, transparent: true, opacity: 0.92 })
      );
      this.arcsGroup.add(tube, pin, pulse);
      this.arcPulses.push({ mesh: pulse, curve, phase: i * 0.25 });
      sp.anchor = mid.clone().lerp(sp.end, 0.42);
      sp.anchor.y += 5;
    });
  }

  setProximityArcsVisible(on) {
    if (this.arcsGroup) this.arcsGroup.visible = !!on;
  }

  getProjectedArcLabels() {
    if (!this.arcsGroup || !this.arcsGroup.visible || !this.arcSpecs) return [];
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    return this.arcSpecs.map((sp) => {
      const p = sp.anchor.clone().project(this.camera);
      return {
        id: sp.id,
        label: sp.label,
        x: (p.x * 0.5 + 0.5) * w,
        y: (-p.y * 0.5 + 0.5) * h,
        visible: p.z < 1 && p.x > -0.96 && p.x < 0.96 && p.y > -0.96 && p.y < 0.96
      };
    });
  }

  setSolarDateTime(month = 6, hour = 17.4) {
    const lat = THREE.MathUtils.degToRad(40.77);
    const dayOfYear = Math.round((Math.max(1, Math.min(12, month)) - 0.5) * 30.4);
    const decl = THREE.MathUtils.degToRad(23.44 * Math.sin((2 * Math.PI * (dayOfYear - 81)) / 365));
    const ha = THREE.MathUtils.degToRad((hour - 12) * 15);
    const sinAlt = Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(ha);
    const alt = Math.asin(THREE.MathUtils.clamp(sinAlt, -1, 1));
    const cosAz = (Math.sin(decl) - Math.sin(alt) * Math.sin(lat)) / (Math.max(0.001, Math.cos(alt) * Math.cos(lat)));
    let az = Math.acos(THREE.MathUtils.clamp(cosAz, -1, 1));
    if (hour > 12) az = 2 * Math.PI - az;

    let norm;
    if (alt < -0.06) norm = 0.95;
    else if (hour < 12) norm = THREE.MathUtils.lerp(0.05, 0.38, THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(alt) / 72, 0, 1));
    else norm = THREE.MathUtils.lerp(0.75, 0.38, THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(alt) / 72, 0, 1));

    this._solarCustom = { month, hour, altDeg: Math.round(THREE.MathUtils.radToDeg(alt)), azDeg: Math.round(THREE.MathUtils.radToDeg(az)) };
    this.setTimeOfDay(norm);
    if (alt > -0.1) {
      this.sunDir.set(Math.sin(az) * Math.cos(Math.max(0.05, alt)), Math.max(-0.08, Math.sin(alt)), Math.cos(az) * Math.cos(Math.max(0.05, alt))).normalize();
      this.skyMat.uniforms.uSunDir.value.copy(this.sunDir);
      this.oceanMat.uniforms.uSunDir.value.copy(this.sunDir);
      this.sunLight.position.copy(this.sunDir).multiplyScalar(148);
      this.requestShadowUpdate();
    }
    return { ...this._solarCustom, timeNorm: norm };
  }

  setStackingPlanActive(on, statusFn = null) {
    this.stackingPlanOn = !!on;
    this._stackingStatusFn = statusFn;
    if (!this._stackMats) {
      const mk = (col, em) => new THREE.MeshPhysicalMaterial({
        color: col, emissive: new THREE.Color(em), emissiveIntensity: 0.72,
        roughness: 0.14, metalness: 0.35, clearcoat: 0.85, envMapIntensity: 1.6
      });
      this._stackMats = {
        AVAILABLE: mk(0x22C55E, 0x16A34A),
        RESERVED:  mk(0xF59E0B, 0xD97706),
        PENTHOUSE: mk(0x68A0FF, 0x2563EB),
        SOLD:      mk(0x475569, 0x1E293B)
      };
    }
    this.floorRecords.forEach((rec) => { rec.stateTag = 'dirty'; });
  }

  setUnitFilter(filter) {
    this.unitFilter = filter;
    this.floorRecords.forEach((rec) => { rec.stateTag = 'dirty'; });
  }

  setWeather(weather) {
    this.weather = weather;
    const wVal = weather === 'rain' ? 2.0 : (weather === 'clouds' ? 1.0 : 0.0);
    this.skyMat.uniforms.uWeather.value = wVal;
    this.oceanMat.uniforms.uWeather.value = wVal;
    if (this.atmosParticleMat) {
      if (weather === 'rain') {
        this.atmosParticleMat.uniforms.uMode.value = 2.0;
        this.atmosParticleMat.uniforms.uColor.value.setHex(0xC2DCFF);
        this.atmosParticleMat.uniforms.uOpacity.value = 0.64;
        this._triggerFractalLightning(1);
        this.nextLightningTime = 1.8;
      } else {
        this.atmosParticleMat.uniforms.uMode.value = 1.0;
        this.atmosParticleMat.uniforms.uColor.value.setHex(0xFFE4B8);
        this.atmosParticleMat.uniforms.uOpacity.value = 0.30;
        this.lightningFlash = 0;
        this.lightningAge = 0;
      }
    }
    this.setTimeOfDay(this.timeNorm);
  }

  setTimeOfDay(norm) {
    this._reflectFrame = 0;
    this.timeNorm = Math.max(0, Math.min(1, norm));
    this.skyMat.uniforms.uTimeNorm.value = this.timeNorm;
    this.oceanMat.uniforms.uTimeNorm.value = this.timeNorm;
    this.poolCausticsMat.uniforms.uTimeNorm.value = this.timeNorm;
    this._sharedRoomUniforms.uTimeNorm.value = this.timeNorm;
    if (this.vfbPass && this.vfbPass.uniforms.uTimeNorm) {
      this.vfbPass.uniforms.uTimeNorm.value = this.timeNorm;
    }
    if (this.cloudMats) {
      this.cloudMats.forEach((m) => { m.uniforms.uTimeNorm.value = this.timeNorm; });
    }
    if (this.cloudSlabMats) {
      this.cloudSlabMats.forEach((m) => { m.uniforms.uTimeNorm.value = this.timeNorm; });
    }

    const envKey = this.timeNorm > 0.80 ? 'night' : (this.timeNorm < 0.44 ? 'day' : 'dusk');
    // Keep the same PMREM layout across lighting changes. Changing the
    // cube-UV face size recompiles every reflective surface on the first click.
    if (this.sunsetTarget) {
      const daylight = 1 - THREE.MathUtils.smoothstep(this.timeNorm,.34,.72);
      const darkness = THREE.MathUtils.smoothstep(this.timeNorm,.76,.95);
      this.scene.environmentIntensity = (1 + daylight * .52 - darkness * .84) *
        (this.weather === 'rain' ? .6 : 1);
    } else {
      this.scene.environment = this._getEnvMap(envKey);
    }

    const sunAz = (0.22 - this.timeNorm * 1.12) * Math.PI;
    const sunEl = Math.sin((1.0 - Math.min(0.95, this.timeNorm)) * Math.PI * 0.88) * 0.56 - (this.timeNorm > 0.84 ? 0.14 : 0.0);
    this.sunDir.set(
      Math.cos(sunAz) * Math.cos(Math.max(0.06, sunEl)),
      Math.max(-0.08, sunEl),
      Math.sin(sunAz) * Math.cos(Math.max(0.06, sunEl))
    ).normalize();

    this.skyMat.uniforms.uSunDir.value.copy(this.sunDir);
    this.oceanMat.uniforms.uSunDir.value.copy(this.sunDir);
    if (this.cloudMats) this.cloudMats.forEach((m) => { m.uniforms.uSunDir.value.copy(this.sunDir); });
    if (this.cloudSlabMats) this.cloudSlabMats.forEach((m) => { m.uniforms.uSunDir.value.copy(this.sunDir); });
    this.sunLight.position.copy(this.sunDir).multiplyScalar(148);
    this.requestShadowUpdate();

    const sunsetW = THREE.MathUtils.smoothstep(this.timeNorm, 0.42, 0.72) * (1 - THREE.MathUtils.smoothstep(this.timeNorm, 0.76, 0.94));
    const nightW = THREE.MathUtils.smoothstep(this.timeNorm, 0.76, 0.96);

    const dayCol = new THREE.Color(0xFFF8EE);
    const sunsetCol = new THREE.Color(0xFFC98B);
    const nightCol = new THREE.Color(0x4563A8);
    this.sunLight.color.copy(dayCol).lerp(sunsetCol, sunsetW).lerp(nightCol, nightW);
    this.sunLight.intensity = THREE.MathUtils.lerp(2.80, 0.34, nightW) * (this.weather === 'rain' ? 0.48 : 1.0);
    this.hemiLight.intensity = THREE.MathUtils.lerp(0.94, 0.36, nightW);
    this.renderer.toneMappingExposure = THREE.MathUtils.lerp(0.98, 1.06, nightW);


    const fogDay = new THREE.Color(0xB8D2EC);
    const fogSunset = new THREE.Color(0x827F91);
    const fogNight = new THREE.Color(0x0B1328);
    const fogStorm = new THREE.Color(0x465268);
    this.scene.fog.color.copy(fogDay).lerp(fogSunset, sunsetW).lerp(fogNight, nightW);
    if (this.weather === 'rain') this.scene.fog.color.lerp(fogStorm, 0.68);
    this.scene.fog.density = this.weather === 'rain'
      ? 0.00138
      : THREE.MathUtils.lerp(0.00062, 0.00084, Math.max(sunsetW, nightW));

    if (this.horizonRingMat) {
      const mistTint = new THREE.Color(0xDCE8F4)
        .lerp(new THREE.Color(0xE8BC9A), sunsetW)
        .lerp(new THREE.Color(0x111D38), nightW);
      this.horizonRingMat.color.copy(mistTint);
      this.horizonRingMat.opacity = this.weather === 'rain' ? 0.62 : THREE.MathUtils.lerp(0.27, 0.31, sunsetW);
    }

    if (this.sunShaftMat) {
      this.sunShaftMat.uniforms.uOpacity.value = THREE.MathUtils.lerp(0.032, 0.0, nightW) * (this.weather === 'rain' ? 0.0 : 1.0);
      this.sunShaftMat.uniforms.uColor.value.copy(dayCol).lerp(new THREE.Color(0xFFB460), sunsetW);
    }

    const duskFactor = Math.max(sunsetW * 0.78, nightW);
    this.bloomPass.strength = THREE.MathUtils.lerp(0.05, 0.14, duskFactor);
    this.podiumGlow.intensity = THREE.MathUtils.lerp(2.0, 5.8, duskFactor);
    if (this.fountainGlow) this.fountainGlow.intensity = THREE.MathUtils.lerp(0.5, 2.6, duskFactor);
    this.crownGlow.intensity = THREE.MathUtils.lerp(1.0, 3.4, nightW);
    if (this.podiumScreenGlowMat) this.podiumScreenGlowMat.emissiveIntensity = THREE.MathUtils.lerp(0.014, 0.15, duskFactor);
    if (this.lobbyGlassMat) this.lobbyGlassMat.emissiveIntensity = THREE.MathUtils.lerp(0.07, 0.23, duskFactor);

    // Drive 3D Interior Mapping Room Illumination smoothly across Day -> Dusk -> Night
    this._sharedRoomUniforms.uInteriorGlow.value = 0.12 + sunsetW * 0.71 + nightW * 1.04;
  }

  setOrbitDegrees(deg) {
    this.autoOrbit = false;
    this.targetAzimuth = ((deg - 31) * Math.PI) / 180 + 1.15;
  }

  getOrbitDegrees() {
    let deg = ((this.azimuth - 1.15) * 180) / Math.PI + 31;
    deg = ((deg % 360) + 360) % 360;
    return deg;
  }

  focusWaypoint(preset) {
    this.autoOrbit = false;
    this.streetView = preset === 'street';
    if (this.streetView) {
      this.targetAzimuth = 1.29 + Math.round((this.azimuth - 1.29) / (2 * Math.PI)) * 2 * Math.PI;
      this.targetRadius = 34;
      this.targetPolar = Math.PI / 2;
      this.targetLookY = 5.4;
      this.targetLookOffset.set(0, 0, 0);
      this.setCameraFov(this.camera.aspect < .8 ? 65 : 49);
    } else if (preset === 'cityview') {
      this.targetAzimuth = 1.06;
      this.targetPolar = 1.25;
      this.targetRadius = 154;
      this.targetLookY = 28;
      this.targetLookOffset.set(0, 0, 0);
    } else if (preset === 'podium') {
      this.targetAzimuth = 1.27;
      this.targetPolar = 1.522;
      this.targetRadius = this.camera.aspect < .8 ? 55 : 38;
      this.targetLookY = 4.55;
      this.targetLookOffset.set(0, 0, 12.5);
    } else if (preset === 'loggia') {
      this.targetAzimuth = 0.92;
      this.targetPolar = 1.36;
      this.targetRadius = 52;
      this.targetLookY = this.podiumH + 26.5 * this.floorH;
      this.targetLookOffset.set(2.5, 0, 0);
    } else if (preset === 'crown') {
      this.targetAzimuth = 1.32;
      this.targetPolar = 1.18;
      this.targetRadius = 46;
      this.targetLookY = this.podiumH + 38.5 * this.floorH;
      this.targetLookOffset.set(-1.5, 0, 0);
    }
  }

  flyToFloor(floorNum, onArrive) {
    const fl = Math.max(1, Math.min(this.totalFloors, Math.round(floorNum)));
    this.selectedFloor = fl;
    this.autoOrbit = false;
    const rec = this.floorRecords[fl - 1];
    if (rec) {
      this.targetLookY = rec.yCenter;
      this.targetRadius = 19;
      this.targetPolar = 1.42;
      this.setCameraFov(44);
    }
    if (onArrive) setTimeout(onArrive, 420);
  }

  getProjectedCallouts() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const pts = [
      { id: 'crown', preset: 'crown', label: 'FOLDED COPPER CROWN', v: new THREE.Vector3(-5.5, this.crownY, 1.3) },
      { id: 'loggia', preset: 'loggia', label: 'PLANTED SKY LOGGIA', v: new THREE.Vector3(9.8, this.podiumH + 27 * this.floorH, 4.2) },
      { id: 'podium', preset: 'podium', label: 'TRAVERTINE GRAND LOBBY', v: new THREE.Vector3(0, 3.8, 12.2) }
    ];
    return pts.map((p) => {
      const proj = p.v.clone().project(this.camera);
      return {
        id: p.id,
        preset: p.preset,
        label: p.label,
        x: (proj.x * 0.5 + 0.5) * w,
        y: (-proj.y * 0.5 + 0.5) * h,
        visible: proj.z < 1 && proj.x > -0.95 && proj.x < 0.95 && proj.y > -0.95 && proj.y < 0.95
      };
    });
  }

  _bindEvents() {
    const el = this.renderer.domElement;
    let dragging = false, moved = 0, lastX = 0, lastY = 0;
    const pointers = new Map();
    let pinchDist = 0;

    el.addEventListener('pointerdown', (e) => {
      if (!this.active || e.button !== 0) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2) {
        const [p1, p2] = [...pointers.values()];
        pinchDist = Math.hypot(p1.x - p2.x, p1.y - p2.y);
        dragging = false;
        return;
      }
      dragging = true;
      moved = 0;
      lastX = e.clientX;
      lastY = e.clientY;
    });

    window.addEventListener('pointermove', (e) => {
      if (!this.active || (dragging && !pointers.has(e.pointerId))) return;
      if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2) {
        const [p1, p2] = [...pointers.values()];
        const d = Math.hypot(p1.x - p2.x, p1.y - p2.y);
        this.autoOrbit = false;
        this.callbacks.onManualOrbit?.();
        if (pinchDist > 0) {
          this.targetRadius = Math.max(24, Math.min(210, this.targetRadius * (pinchDist / Math.max(1, d))));
        }
        pinchDist = d;
        return;
      }
      if (dragging) {
        const dx = e.clientX - lastX;
        const dy = e.clientY - lastY;
        moved += Math.hypot(dx, dy);
        lastX = e.clientX;
        lastY = e.clientY;
        this.autoOrbit = false;
        this.targetAzimuth -= dx * 0.0055;
        if (this.streetView) {
          this.targetLookY = THREE.MathUtils.clamp(this.targetLookY + dy * this.targetRadius * .003, -3, 68);
        } else {
          this.targetPolar = THREE.MathUtils.clamp(this.targetPolar - dy * .0042, .45, 1.85);
        }
        if (this.callbacks.onManualOrbit) this.callbacks.onManualOrbit();
      } else {
        this._pendingHover = { x: e.clientX, y: e.clientY };
      }
    });

    const endPtr = (e) => {
      if (!pointers.delete(e.pointerId) || !dragging) return;
      dragging = false;
      if (this.active && e.type === 'pointerup' && moved < 8) {
        const fl = this._raycastFloor(e.clientX, e.clientY, true);
        if (fl && this.callbacks.onFloorClick) this.callbacks.onFloorClick(fl);
      }
    };
    window.addEventListener('pointerup', endPtr);
    window.addEventListener('pointercancel', endPtr);

    el.addEventListener('wheel', (e) => {
      if (!e.ctrlKey && this.container.id === 'webgl') return;
      e.preventDefault();
      this.targetRadius = Math.max(24, Math.min(210, this.targetRadius * (1 + Math.sign(e.deltaY) * 0.08)));
    }, { passive: false });

    el.addEventListener('pointerleave', () => {
      this._pendingHover = null;
      if (!dragging && this.hoveredFloor !== null) {
        this.hoveredFloor = null;
        this.container.classList.remove('floor-hover');
        if (this.callbacks.onFloorHover) this.callbacks.onFloorHover(null, 0, 0);
      }
    });
  }

  _raycastFloor(px, py, force = false) {
    if (!this.active && !force) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (px < rect.left || px > rect.right || py < rect.top || py > rect.bottom) return null;
    this.pointerNDC.x = ((px - rect.left) / rect.width) * 2 - 1;
    this.pointerNDC.y = -((py - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
    const hits = this.raycaster.intersectObjects(this.interactiveMeshes || [], false);
    const fl = hits.length && hits[0].object.userData.floorNum ? hits[0].object.userData.floorNum : null;
    if (fl !== this.hoveredFloor || force) {
      this.hoveredFloor = fl;
      this.container.classList.toggle('floor-hover', !!fl);
    }
    if (this.callbacks.onFloorHover) {
      this.callbacks.onFloorHover(fl, px - rect.left, py - rect.top, px, py);
    }
    return fl;
  }

  resetFullView() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const portrait = (w / Math.max(1, h)) < 0.85;
    this.targetRadius = portrait ? 172 : 154;
    this.targetPolar = 1.38;
    this.targetLookY = portrait ? 29.0 : 33.0;
    this.targetLookOffset.set(0, 0, 0);
    this.targetFov = portrait ? 44 : 38;
  }

  setAdaptiveDpr(nextDpr) {
    const maxCap = this.qualityMode === 'smooth' ? 1.0 : ultraPixelRatio(IS_MOBILE);
    const clamped = THREE.MathUtils.clamp(nextDpr, 0.70, maxCap);
    if (Math.abs(clamped - this.dpr) < 0.04) return;
    this.dpr = clamped;
    // Resolve to the native display in the last pass. Keep UI and the
    // contrast-adaptive reconstruction at full output resolution.
    if (this.qualityMode !== 'auto') this.renderer.setPixelRatio(this.dpr);
    if (this.composer && this.composer.setPixelRatio) this.composer.setPixelRatio(this.dpr);
    this.resize();
  }

  captureSnapshotDataURL(mime = 'image/jpeg', quality = 0.90) {
    this.composer.render();
    return this.renderer.domElement.toDataURL(mime, quality);
  }

  setQualityMode(mode) {
    const smooth = mode === 'smooth';
    this.qualityMode = mode;
    this.budget = null;
    this.nativeRatio = ultraPixelRatio(IS_MOBILE);
    const baseDpr = ultraPixelRatio(IS_MOBILE);
    this.dpr = smooth ? Math.min(window.devicePixelRatio || 1, 1.0) : baseDpr;
    // Changing the DPR alone does not update MSAA on the composer's buffers.
    const samples = mode === 'ultra' ? (IS_MOBILE ? 2 : 4) : 0;
    setSamples(this.msaaTarget, samples);
    this.fxaaPass.enabled = smooth;
    this.vfbPass.uniforms.uResolveEdges.value = mode === 'auto' ? 1 : 0;
    this.vfbPass.uniforms.uSharpness.value = mode === 'auto' ? .62 : 0.38;
    if (this.bloomPass) this.bloomPass.enabled = !smooth;
    if (this.oceanMat && this.oceanMat.uniforms.uHasReflect) {
      this.oceanMat.uniforms.uHasReflect.value = smooth ? 0.0 : 1.0;
    }
    if (this.poolCausticsMat && this.poolCausticsMat.uniforms.uHasReflect) {
      this.poolCausticsMat.uniforms.uHasReflect.value = smooth ? 0.0 : 1.0;
    }
    if (this.hdrPrePass && this.hdrPrePass.uniforms.uGlare) {
      this.hdrPrePass.uniforms.uGlare.value = smooth ? 0.05 : 0.11;
    }
    if (!smooth) {
      this._reflectFrame = 0;
      if (this._lastReflCam) this._lastReflCam.set(999, 999, 999);
    }
    this.renderer.setPixelRatio(this.dpr);
    if (this.composer && this.composer.setPixelRatio) this.composer.setPixelRatio(this.dpr);
    this.resize();
    return this.qualityMode;
  }

  resize() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const aspect = w / Math.max(1, h);
    this.camera.aspect = aspect;
    if (this.streetView) this.targetFov = aspect < .85 ? 64 : 49;
    else if (aspect < 0.85 && this.targetFov < 43) this.targetFov = 44;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    const rtW = Math.max(1, Math.floor(w * this.dpr));
    const rtH = Math.max(1, Math.floor(h * this.dpr));
    this.composer.setSize(w, h);
    if (this.hdrPrePass) this.hdrPrePass.uniforms.uResolution.value = [rtW, rtH];
    if (this.vfbPass) this.vfbPass.uniforms.uResolution.value = [rtW, rtH];
    if (this.fxaaPass) this.fxaaPass.material.uniforms['resolution'].value.set(1 / rtW, 1 / rtH);
  }

  _offsetInstancedRange(im, range, dx, dz) {
    if (!im || !range) return;
    const base = im.userData.baseMatrices;
    if (!this._tmpPullMat) this._tmpPullMat = new THREE.Matrix4();
    const m = this._tmpPullMat;
    for (let idx = range[0]; idx < range[1]; idx++) {
      m.copy(base[idx]);
      m.elements[12] += dx;
      m.elements[14] += dz;
      im.setMatrixAt(idx, m);
    }
    im.instanceMatrix.needsUpdate = true;
  }

  update(dt, elapsed, floorStatusFn) {
    if (!this.active) return;
    this._frameNum++;
    // Mount villas, palms & skyline immediately on frame 3 (while still high above clouds) so nothing ever pops in during the dive!
    if (this._worldPlusDeferred && this._frameNum >= 3) {
      this.ensureWorldPlus();
    }

    if (this.autoOrbit && this.hoveredFloor === null) {
      this.targetAzimuth += dt * (this.orbitSpeed ?? 0.10);
    }

    const damp = 1 - Math.exp(-dt * 5.6);
    this.streetBlend = THREE.MathUtils.lerp(this.streetBlend || 0, this.streetView ? 1 : 0, damp);
    this.azimuth += (this.targetAzimuth - this.azimuth) * damp;
    this.polar += (this.targetPolar - this.polar) * damp;
    this.radius += (this.targetRadius - this.radius) * damp;
    this.lookY += (this.targetLookY - this.lookY) * damp;
    this.lookOffset.lerp(this.targetLookOffset, damp);

    if (Math.abs(this.camera.fov - this.targetFov) > 0.05) {
      this.camera.fov += (this.targetFov - this.camera.fov) * damp;
      this.camera.updateProjectionMatrix();
    }

    const sinP = Math.sin(this.polar);
    this.camera.position.set(
      Math.cos(this.azimuth) * sinP * this.radius + this.lookOffset.x,
      THREE.MathUtils.lerp(Math.max(2.8, this.lookY + Math.cos(this.polar) * this.radius * 0.82),
        .16 + 1.65 * this.floorH / 3.2, this.streetBlend),
      Math.sin(this.azimuth) * sinP * this.radius + this.lookOffset.z
    );
    this.camera.lookAt(this.lookOffset.x, this.lookY, this.lookOffset.z);

    const sign = this.lettering;
    if (sign) {
      const reveal = THREE.MathUtils.smoothstep(this.cloudDiveProgress, .87, 1);
      sign.visible = this.titleAlpha * reveal > .001;
      if (sign.visible) {
        const depth = this.radius + 23;
        const h = 2 * depth * Math.tan(this.camera.fov * Math.PI / 360);
        const w = Math.min(h * this.camera.aspect,h * 2.6);
        sign.quaternion.copy(this.camera.quaternion);
        sign.position.set(0,h*.123,-depth).applyQuaternion(sign.quaternion).add(this.camera.position);
        sign.scale.set(w,w/6,1);
        sign.material.opacity = this.titleAlpha * reveal;
      }
    }

    this.skyMat.uniforms.uTime.value = elapsed;
    this.oceanMat.uniforms.uTime.value = elapsed;
    this.oceanMat.uniforms.uCameraPos.value.copy(this.camera.position);
    this.poolCausticsMat.uniforms.uTime.value = elapsed;
    if (this.sunShaftMat) this.sunShaftMat.uniforms.uTime.value = elapsed;

    if (this.fountainParticleMat) this.fountainParticleMat.uniforms.uTime.value = elapsed;
    if (this.atmosParticleMat) this.atmosParticleMat.uniforms.uTime.value = elapsed;

    if (this.weather === 'rain') {
      this.nextLightningTime -= dt;
      if (this.nextLightningTime <= 0) {
        this._triggerFractalLightning(elapsed);
        this.nextLightningTime = 2.0 + Math.abs(Math.sin(elapsed * 7.3)) * 2.0;
      }
    }
    if (this.lightningAge > 0 && this.lightningAge < 0.84) {
      this.lightningAge += dt;
      const a = this.lightningAge;
      let env = 0;
      if (a < 0.18) env = 1.0 - (a / 0.18) * 0.55;
      else if (a < 0.24) env = 0.28;
      else if (a < 0.44) env = 0.92 * (1.0 - (a - 0.24) / 0.20 * 0.35);
      else env = Math.max(0, 0.60 * (1.0 - (a - 0.44) / 0.40));
      const flicker = env * (0.82 + 0.18 * Math.sin(elapsed * 78.0));
      this.lightningFlash = flicker;
      if (this.lightningCoreMat) this.lightningCoreMat.opacity = Math.min(1, flicker * 1.55);
      if (this.lightningGlowMat) this.lightningGlowMat.opacity = Math.min(1, flicker * 1.25);
      if (this.lightningLight) this.lightningLight.intensity = flicker * 7.2;
      if (this.skyMat.uniforms.uLightningFlash) this.skyMat.uniforms.uLightningFlash.value = flicker;
    } else {
      this.lightningAge = 0;
      this.lightningFlash = 0;
      if (this.lightningCoreMat && this.lightningCoreMat.opacity > 0) this.lightningCoreMat.opacity = 0;
      if (this.lightningGlowMat && this.lightningGlowMat.opacity > 0) this.lightningGlowMat.opacity = 0;
      if (this.lightningLight && this.lightningLight.intensity > 0) this.lightningLight.intensity = 0;
      if (this.skyMat.uniforms.uLightningFlash) this.skyMat.uniforms.uLightningFlash.value = 0;
    }

    if (this.arcsGroup && this.arcsGroup.visible && this.arcPulses) {
      for (let i = 0; i < this.arcPulses.length; i++) {
        const ap = this.arcPulses[i];
        const t = (elapsed * 0.28 + ap.phase) % 1;
        ap.curve.getPoint(t, ap.mesh.position);
      }
    }

    if (this.voronoiInst && this.voronoiSeeds.length) {
      this.voronoiProgress = Math.min(1, this.voronoiProgress + dt * 1.35);
      const ease = 1 - Math.pow(1 - this.voronoiProgress, 3);
      if (!this._vDummy) this._vDummy = new THREE.Object3D();
      const dm = this._vDummy;
      for (let i = 0; i < this.voronoiSeeds.length; i++) {
        const s = this.voronoiSeeds[i];
        const hover = Math.sin(elapsed * 1.4 + s.phase) * 0.28 * ease;
        const d = s.dist * ease + hover;
        dm.position.set(s.bx + s.nx * d, s.by + s.ny * d, s.bz + s.nz * d);
        dm.rotation.set(s.rotX * ease, s.rotY + ease * 0.35, s.rotZ * ease);
        dm.scale.set(s.sx, s.sy, 1.0);
        dm.updateMatrix();
        this.voronoiInst.setMatrixAt(i, dm.matrix);
      }
      this.voronoiInst.instanceMatrix.needsUpdate = true;
    }

    // Update 3D Volumetric Cloud Strata & Cumulus Volumes only while visible during dive!
    if (this.cloudGroup && this.cloudGroup.visible) {
      if (this.cloudSlabMats) {
        for (let i = 0; i < this.cloudSlabMats.length; i++) {
          this.cloudSlabMats[i].uniforms.uTime.value = elapsed;
          this.cloudSlabMats[i].uniforms.uCameraPos.value.copy(this.camera.position);
        }
      }
      if (this.cloudMats) {
        for (let i = 0; i < this.cloudMats.length; i++) {
          this.cloudMats[i].uniforms.uTime.value = elapsed;
          this.cloudMats[i].uniforms.uCameraPos.value.copy(this.camera.position);
        }
        for (let i = 0; i < this.cloudMeshes.length; i++) {
          const c = this.cloudMeshes[i];
          if (c.mesh.visible) c.mesh.quaternion.copy(this.camera.quaternion);
        }
      }
    }

    const targetFl = this.hoveredFloor || this.selectedFloor;
    this.elevatorFloor += (targetFl - this.elevatorFloor) * (1 - Math.exp(-dt * 6.5));
    if (this.elevatorCab) {
      this.elevatorCab.position.y = this.podiumH + (this.elevatorFloor - 0.5) * this.floorH;
    }

    for (let i = 0; i < this.fountainJets.length; i++) {
      const fj = this.fountainJets[i];
      if (fj.isVertical) fj.mesh.scale.y = 0.88 + Math.sin(elapsed * 4.4 + fj.phase) * 0.12;
    }

    const bp = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(elapsed * 2.4), 4);
    for (let i = 0; i < this.beacons.length; i++) {
      this.beacons[i].color.setRGB(bp, 0.15 * bp, 0.10 * bp);
    }

    if (this._pendingHover && !this.crossing) {
      const ph = this._pendingHover;
      this._pendingHover = null;
      this._raycastFloor(ph.x, ph.y);
    }

    let envelopeChanged = false;
    const camDirX = Math.cos(this.azimuth);
    const camDirZ = Math.sin(this.azimuth);

    for (let i = 0; i < this.floorRecords.length; i++) {
      const rec = this.floorRecords[i];
      const isHov = this.hoveredFloor === rec.fl;
      const isSel = !this.hoveredFloor && this.selectedFloor === rec.fl;

      const targetPull = isHov ? 0.68 : (isSel ? 0.16 : 0);
      const pulling = Math.abs(rec.pullOffset - targetPull) > 0.0005 || Math.abs(rec.pullOffset - rec.prevPull) > 0.0008;
      if (pulling) {
        rec.pullOffset += (targetPull - rec.pullOffset) * (1 - Math.exp(-dt * 11));
        if (Math.abs(rec.pullOffset - targetPull) <= 0.0005) rec.pullOffset = targetPull;
        const dx = camDirX * rec.pullOffset;
        const dz = camDirZ * rec.pullOffset;
        rec.group.position.x = dx;
        rec.group.position.z = dz;

        // Sync batched cross-floor instanced mullions/railings ONLY for the 1 actively moving floor!
        if (Math.abs(rec.pullOffset - rec.prevPull) > 0.0008 || (rec.pullOffset === 0 && rec.prevPull !== 0)) {
          rec.prevPull = rec.pullOffset;
          this._offsetInstancedRange(this._instSoffits, [rec.soffitIdx, rec.soffitIdx + 1], dx, dz);
          this._offsetInstancedRange(this._instRails, rec.railRange, dx, dz);
          this._offsetInstancedRange(this._instHandrails, rec.railRange, dx, dz);
          this._offsetInstancedRange(this._instMullions, rec.mulRange, dx, dz);
          this._offsetInstancedRange(this._instPilasters, rec.pilRange, dx, dz);
          this._offsetInstancedRange(this._instFineMullions, rec.fineRange, dx, dz);
        }
      }

      if (this.archMode !== 'xray') {
        const st = floorStatusFn ? floorStatusFn(rec.fl) : (this._stackingStatusFn ? this._stackingStatusFn(rec.fl) : 'AVAILABLE');
        let nextTag = 'base';
        if (isHov) nextTag = 'hover';
        else if (this.stackingPlanOn && this._stackMats) nextTag = 'stack:' + st;
        else if (this.unitFilter !== 'ALL' && st === this.unitFilter) nextTag = 'filter';
        else if (isSel) nextTag = 'selected';

        if (this.envelopeBatches.length) {
          const separate = nextTag !== 'base' || rec.pullOffset !== 0;
          if (rec.group.visible !== separate) {
            rec.group.visible = separate;
            envelopeChanged = true;
          }
        }
        if (rec.stateTag !== nextTag) {
          rec.stateTag = nextTag;
          let sMat = this.bronzeMat;
          let gMat = rec.baseGlassMat;
          if (nextTag === 'hover') { sMat = this.hoverSlabMat; gMat = this.hoverGlassMat; }
          else if (nextTag === 'filter') { sMat = this.filterSlabMat; gMat = this.filterGlassMat; }
          else if (nextTag === 'selected') { sMat = this.selectedSlabMat; gMat = this.selectedGlassMat; }
          else if (nextTag.startsWith('stack:')) {
            const key = nextTag.slice(6);
            gMat = this._stackMats[key] || this._stackMats.AVAILABLE;
            sMat = key === 'AVAILABLE' ? this.bronzeMat : (key === 'PENTHOUSE' ? this.selectedSlabMat : this.darkBronzeMat);
          }
          rec.slabMeshes[0].material = sMat;
          rec.slabMeshes[1].material = sMat;
          rec.glassMeshes[0].material = gMat;
          rec.glassMeshes[1].material = gMat;
        }
      }
    }

    if (envelopeChanged) this._syncEnvelope();
    if (this._shadowDirty && elapsed - this._lastShadowTime > 0.08) {
      this.renderer.shadowMap.needsUpdate = true;
      this._shadowDirty = false;
      this._lastShadowTime = elapsed;
    }

    if (!this.facadeOnly) this._renderPlanarReflection();
    // Once the opaque elevation fills the frustum, omit occluded district geometry.
    if (this.facadeOnly) {
      this._hiddenBehindFacade ??= [];
      for (const obj of [this.worldPlus?.group,this.siteGroup,this.skyMesh,this.golfLake,
                         this.fountainParticles,this.podiumGroup]) {
        if (obj?.visible) {
          this._hiddenBehindFacade.push(obj);
          obj.visible = false;
        }
      }
    }

    if (this.vfbPass) this.vfbPass.uniforms.uTime.value = elapsed;
    this.composer.render();
    if (this.facadeOnly) {
      for (const obj of this._hiddenBehindFacade) obj.visible = true;
      this._hiddenBehindFacade.length = 0;
    }
    if (!this.crossing) balanceFrames(this);
  }
}
