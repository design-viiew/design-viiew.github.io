// ============================================================================
// DESIGN VIEW — BURJ AL WAHA IN DUBAI HILLS (AGX + CORONA VFB + 3D CLOUD DIVE)
// • Fast instant-boot WebGL2 4x MSAA engine (lazy HDRI baking, pooled floor
//   materials, static shadow caching & progressive Dubai Hills world build)
// • Volumetric 3D Zoom-Through-Clouds cinematic descent straight to the tower
// • Anisotropic brushed copper crown & pilasters, mirror Low-E glazing with
//   blazing HDR sun reflections, honed Roman travertine podium, wet-satin
//   basalt roundabout, dancing fountain, sculpted flagship luxury sedan, and
//   glittering reflective Dubai Hills golf lake.
// ============================================================================

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import {
  SKY_VERTEX_SHADER,
  SKY_FRAGMENT_SHADER,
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
  CORONA_VFB_SHADER
} from './shaders.js';

import {
  createCoronaHDRIEnvironment,
  createBrushedCopperMaps,
  createArchitecturalCurtainWallMaps,
  createOliveFoliageClusterTexture,
  deriveCoronaPBRMaps,
  createCobblestoneMaps,
  createVoronoiStoneMaps,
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

// Analytical 4-Octave Simplex-Style Noise Displacement for Rolling Dubai Hills Golf Fairways
// Flat-masked smoothly around Burj Al Waha podium, roundabout, boulevards & lake so ZERO clipping!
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
  // Keep central tower podium, arrival roundabout, boulevard corridors, lake & villa flats at y = 0
  const dCenter = Math.hypot(x, z - 12);
  if (dCenter < 44) return 0;
  const dLake = Math.hypot((x - 56) / 56, (z + 34) / 36);
  if (dLake < 1.15) return 0;
  // Flat road corridors along blvdSouth (~z=72..108) and east/west approach (~z=8..36)
  if (z > 62 && z < 118) return 0;
  if (z > -2 && z < 44 && Math.abs(x) < 280) return 0;
  if (Math.abs(x) < 14 && z > 20 && z < 84) return 0;

  const maskCenter = THREE.MathUtils.smoothstep(dCenter, 44, 74);
  const maskLake = THREE.MathUtils.smoothstep(dLake, 1.15, 1.65);
  const maskSouth = 1.0 - THREE.MathUtils.smoothstep(Math.abs(z - 88), 26, 46);
  const maskEW = 1.0 - THREE.MathUtils.smoothstep(Math.abs(z - 21), 22, 42);
  const mask = maskCenter * maskLake * Math.max(0, 1.0 - maskSouth) * Math.max(0, 1.0 - maskEW);
  if (mask <= 0.001) return 0;

  const hills = fbmNoise2D(x * 0.011 + 3.1, z * 0.011 - 1.7) * 3.4 + fbmNoise2D(x * 0.028, z * 0.028) * 0.85;
  return Math.max(0, (hills + 1.1) * 0.85) * mask;
}

export class ParametricTowerEngine {
  constructor(container, callbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;
    this.totalFloors = 40;
    this.floorH = 0.88;
    this.podiumH = 3.8;

    this.archMode = 'redesigned';
    this.unitFilter = 'ALL';
    this.hoveredFloor = null;
    this.selectedFloor = 40;
    this.elevatorFloor = 40;
    this.timeNorm = 0.72;
    this.weather = 'clear';
    this.autoOrbit = true;
    this.active = true;

    // Three-quarter architectural wide lens framing arrival fountain, flagship car, podium & full folded crown!
    const initAspect = (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight);
    const portrait = initAspect < 0.85;
    this.azimuth = 1.24;
    this.targetAzimuth = 1.24;
    this.polar = 1.43;
    this.targetPolar = 1.43;
    this.radius = portrait ? 122 : 96;
    this.targetRadius = this.radius;
    this.lookY = portrait ? 22.0 : 23.8;
    this.targetLookY = this.lookY;
    this.lookOffset = new THREE.Vector3(0, 0, 0);
    this.targetLookOffset = new THREE.Vector3(0, 0, 0);
    this.targetFov = portrait ? 45 : 38;
    this.cloudDiveProgress = 1.0;

    this.clipPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 999);

    this.floorRecords = [];
    this.beacons = [];
    this.fountainJets = [];
    this.cloudMeshes = [];
    this.podiumCloths = [];
    this.voronoiProgress = 0;
    this.lightningFlash = 0;
    this.nextLightningTime = 2.6;
    this._reflectFrame = 0;
    this.sampleTerrainHeight = sampleTerrainHeight;
    this._shadowDirty = true;
    this._lastShadowTime = 0;

    this._initThree();
    this._initPlanarReflector();
    this._buildSkyAndLandscape();
    this._buildIntroClouds();
    this._buildDubaiHillsSetting();
    this._buildGpuParticles();
    this._buildFractalLightning();
    this._buildTowerMassing();
    this._buildProximityArcs();
    this.stackingPlanOn = false;
    this._stackingStatusFn = null;
    this._clothFrame = 0;
    this._solarCustom = null;

    // Progressive non-blocking build of surrounding Dubai Hills estate so Frame 1 renders immediately!
    try {
      this.worldPlus = buildWorldPlus(this, { progressive: true });
    } catch (e) {
      console.warn('world-plus skipped:', e);
    }
    this._bindEvents();
  }

  requestShadowUpdate() {
    this._shadowDirty = true;
  }

  _getEnvMap(key) {
    if (this.envMaps[key]) return this.envMaps[key];
    const tMap = { day: 0.22, dusk: 0.72, night: 0.95 };
    this.envMaps[key] = createCoronaHDRIEnvironment(this.renderer, tMap[key] ?? 0.72);
    return this.envMaps[key];
  }

  _initThree() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    let savedQ = 'ultra';
    try { if (localStorage.getItem('dv-quality') === 'smooth') savedQ = 'smooth'; } catch (_) {}
    this.qualityMode = savedQ;
    const isSmooth = savedQ === 'smooth';

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x88757E, 0.00182);
    this.camera = new THREE.PerspectiveCamera(this.targetFov, w / Math.max(1, h), 0.5, 1150);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false
    });
    const dpr = isSmooth
      ? Math.min(window.devicePixelRatio || 1, 1.0)
      : Math.min(window.devicePixelRatio || 1, IS_MOBILE ? 1.15 : 1.45);
    this.dpr = dpr;
    this.maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h);
    // Three.js r170 AgX ToneMapping: vastly richer copper, gold sunlight & deep contrast than ACES!
    this.renderer.toneMapping = THREE.AgXToneMapping !== undefined ? THREE.AgXToneMapping : THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.98;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.localClippingEnabled = true;

    this.container.innerHTML = '';
    this.container.appendChild(this.renderer.domElement);

    const isWebGL2 = this.renderer.capabilities.isWebGL2;
    const rtWidth = Math.max(1, Math.floor(w * dpr));
    const rtHeight = Math.max(1, Math.floor(h * dpr));
    this.msaaTarget = new THREE.WebGLRenderTarget(rtWidth, rtHeight, {
      type: THREE.HalfFloatType,
      samples: isWebGL2 ? ((IS_MOBILE || isSmooth) ? 0 : 2) : 0
    });
    this.composer = new EffectComposer(this.renderer, this.msaaTarget);
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(this.renderPass);

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(w, h),
      0.10,
      0.38,
      1.24
    );
    this.bloomPass.enabled = !isSmooth;
    this.composer.addPass(this.bloomPass);
    this.vfbPass = new ShaderPass(CORONA_VFB_SHADER);
    this.vfbPass.uniforms.uResolution.value = [w * dpr, h * dpr];
    this.vfbPass.uniforms.uSharpness.value = 0.58;
    this.vfbPass.uniforms.uContrast.value = 1.18;
    this.vfbPass.uniforms.uSaturation.value = 1.12;
    this.vfbPass.uniforms.uGlare.value = isSmooth ? 0.08 : 0.16;
    this.vfbPass.uniforms.uWarmth.value = 0.025;
    this.vfbPass.uniforms.uVignette.value = 0.16;
    this.composer.addPass(this.vfbPass);
    this.composer.addPass(new OutputPass());

    // Bake ONLY initial Dusk HDRI on boot (cuts Frame-0 HDRI cost by ~4x!); lazy-bake Day/Night on demand!
    this.envMaps = {
      dusk: createCoronaHDRIEnvironment(this.renderer, 0.72)
    };
    this.envTexture = this.envMaps.dusk;
    this.scene.environment = this.envTexture;

    // Physically calibrated Corona golden-hour key + cool sapphire sky fill (4096 static shadow map on desktop!)
    this.hemiLight = new THREE.HemisphereLight(0xBDD4FA, 0x261E16, 0.76);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xFFCA8C, 2.95);
    this.sunLight.position.set(62, 26, 54);
    this.sunLight.castShadow = true;
    const sRes = (IS_MOBILE || isSmooth) ? 2048 : 4096;
    this.sunLight.shadow.mapSize.set(sRes, sRes);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 250;
    const d = 50;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d + 16;
    this.sunLight.shadow.camera.bottom = -d + 8;
    this.sunLight.shadow.bias = -0.00022;
    this.sunLight.shadow.normalBias = 0.018;
    this.scene.add(this.sunLight);

    // Cool twilight cobalt counter-fill from opposite side for deep sculpted contrast
    this.fillLight = new THREE.DirectionalLight(0x749CE0, 0.78);
    this.fillLight.position.set(-64, 34, -48);
    this.scene.add(this.fillLight);

    // Warm architectural lobby glow + canopy downlight pool + crown accent
    this.podiumGlow = new THREE.PointLight(0xFFAF52, 4.4, 32, 1.5);
    this.podiumGlow.position.set(0, 2.6, 11.4);
    this.scene.add(this.podiumGlow);

    this.fountainGlow = new THREE.PointLight(0xFFDEB0, 2.2, 18, 1.5);
    this.fountainGlow.position.set(0, 1.2, 23.0);
    this.scene.add(this.fountainGlow);

    this.crownGlow = new THREE.PointLight(0xEB9C4C, 2.4, 30);
    this.crownGlow.position.set(-2.5, this.podiumH + this.totalFloors * this.floorH + 2.4, 1.2);
    this.scene.add(this.crownGlow);

    this.raycaster = new THREE.Raycaster();
    this.pointerNDC = new THREE.Vector2(-99, -99);

    const loader = new THREE.TextureLoader();
    const maxA = this.maxAniso;
    this.travertineTex = loader.load('assets/corona-travertine.webp', (tex) => {
      const pbr = deriveCoronaPBRMaps(tex.image, { strength: 2.2, roughMin: 0.22, roughMax: 0.68, repeat: [4, 1.5], anisotropy: maxA });
      if (this.slabMatBase && !this.slabMatBase.transparent) {
        this.slabMatBase.normalMap = pbr.normalMap;
        this.slabMatBase.roughnessMap = pbr.roughnessMap;
        this.slabMatBase.needsUpdate = true;
      }
    });
    this.travertineTex.wrapS = THREE.MirroredRepeatWrapping;
    this.travertineTex.wrapT = THREE.MirroredRepeatWrapping;
    this.travertineTex.repeat.set(4, 1.5);
    this.travertineTex.anisotropy = maxA;
    this.travertineTex.colorSpace = THREE.SRGBColorSpace;
    this.oliveClusterTex = createOliveFoliageClusterTexture();
    this.oliveClusterTex.anisotropy = maxA;

    this.oakTex = loader.load('assets/corona-oak-plank.webp');
    this.oakTex.wrapS = THREE.MirroredRepeatWrapping;
    this.oakTex.wrapT = THREE.MirroredRepeatWrapping;
    this.oakTex.repeat.set(2, 2);
    this.oakTex.anisotropy = maxA;
    this.oakTex.colorSpace = THREE.SRGBColorSpace;

    this.stoneNormalTex = createStoneMicroNormalMap();
    this.stoneNormalTex.anisotropy = maxA;
    this.copperMaps = createBrushedCopperMaps();
    this.curtainWallMaps = createArchitecturalCurtainWallMaps();
    this.cobbleMaps = createCobblestoneMaps();
    this.voronoiStoneMaps = createVoronoiStoneMaps();
    this.turfTex = createGolfTurfTexture();
    this.turfTex.anisotropy = maxA;
    this.turfNormalTex = createGolfTurfNormalMap();
    this.turfNormalTex.anisotropy = maxA;
    this.cityFacadeTex = createMetropolisFacadeTexture();
    this.cityFacadeTex.anisotropy = maxA;
    this.shadowDecalTex = createSoftShadowDecalTexture();
  }

  // =========================================================================
  // REAL-TIME PLANAR REFLECTION ENGINE (Mirrored Virtual Camera RenderTarget)
  // Projects live reflections of Burj Al Waha, glowing windows, palms, skyline
  // & volumetric clouds across the Dubai Hills Golf Lake AND Arrival Fountain!
  // =========================================================================
  _initPlanarReflector() {
    const res = IS_MOBILE ? 384 : 512;
    this.reflectTarget = new THREE.WebGLRenderTarget(res, res, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      type: THREE.UnsignedByteType,
      depthBuffer: true
    });
    this.reflectCamera = new THREE.PerspectiveCamera();
    this.reflectMatrix = new THREE.Matrix4();
    this._reflectBias = new THREE.Matrix4().set(
      0.5, 0.0, 0.0, 0.5,
      0.0, 0.5, 0.0, 0.5,
      0.0, 0.0, 0.5, 0.5,
      0.0, 0.0, 0.0, 1.0
    );
    this._reflectPlaneY = 0.14;
    this._reflectClipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -this._reflectPlaneY);
    this._tmpReflTarget = new THREE.Vector3();
  }

  _renderPlanarReflection() {
    if (this.qualityMode === 'smooth') return;
    if (!this.reflectTarget || !this.golfLake) return;
    if (!this._lastReflCam) this._lastReflCam = new THREE.Vector3(999, 999, 999);
    const camMoved = this._lastReflCam.distanceToSquared(this.camera.position) > 0.04;
    this._reflectFrame++;
    // Smart quality-preserving cache: full 512px reflection updates every 2nd frame while orbiting, every 6th idle
    const forceInit = this._reflectFrame <= 2;
    if (!forceInit && !camMoved && this._reflectFrame % 6 !== 0) return;
    if (!forceInit && camMoved && this._reflectFrame % 2 !== 0) return;
    this._lastReflCam.copy(this.camera.position);

    const planeY = this._reflectPlaneY;
    const cam = this.camera;
    const rCam = this.reflectCamera;
    rCam.fov = cam.fov;
    rCam.aspect = cam.aspect;
    rCam.near = cam.near;
    rCam.far = cam.far;
    rCam.updateProjectionMatrix();

    // Mirror camera position & look-at vertically across water plane y = planeY
    rCam.position.set(cam.position.x, 2 * planeY - cam.position.y, cam.position.z);
    this._tmpReflTarget.set(this.lookOffset.x, 2 * planeY - this.lookY, this.lookOffset.z);
    rCam.up.set(0, -1, 0);
    rCam.lookAt(this._tmpReflTarget);
    rCam.updateMatrixWorld();

    // Build texture projection matrix: Bias * Proj * View
    this.reflectMatrix.copy(this._reflectBias);
    this.reflectMatrix.multiply(rCam.projectionMatrix);
    this.reflectMatrix.multiply(rCam.matrixWorldInverse);

    if (this.oceanMat) this.oceanMat.uniforms.uReflectMatrix.value.copy(this.reflectMatrix);
    if (this.poolCausticsMat) this.poolCausticsMat.uniforms.uReflectMatrix.value.copy(this.reflectMatrix);

    // Smart culling: keep Burj Al Waha, glowing windows, sky & horizon crisp while skipping distant world/particles/clouds
    const wpGroup = this.worldPlus && this.worldPlus.group ? this.worldPlus.group : null;
    const prevLakeVis = this.golfLake.visible;
    const prevFtnVis = this.ftnWaterMesh ? this.ftnWaterMesh.visible : true;
    const prevWpVis = wpGroup ? wpGroup.visible : true;
    const prevCloudVis = this.cloudGroup ? this.cloudGroup.visible : true;
    const prevFtnPts = this.fountainParticles ? this.fountainParticles.visible : true;
    const prevAtmosPts = this.atmosParticles ? this.atmosParticles.visible : true;
    const prevArcsVis = this.arcsGroup ? this.arcsGroup.visible : true;
    const prevShadow = this.renderer.shadowMap.enabled;
    const prevClip = this.renderer.clippingPlanes;
    const prevRT = this.renderer.getRenderTarget();

    this.golfLake.visible = false;
    if (this.ftnWaterMesh) this.ftnWaterMesh.visible = false;
    if (wpGroup) wpGroup.visible = false;
    if (this.cloudGroup) this.cloudGroup.visible = false;
    if (this.fountainParticles) this.fountainParticles.visible = false;
    if (this.atmosParticles) this.atmosParticles.visible = false;
    if (this.arcsGroup) this.arcsGroup.visible = false;
    this.renderer.shadowMap.enabled = false;
    this.renderer.clippingPlanes = [this._reflectClipPlane];
    this.renderer.setRenderTarget(this.reflectTarget);
    this.renderer.clear();
    this.renderer.render(this.scene, rCam);

    this.renderer.setRenderTarget(prevRT);
    this.renderer.clippingPlanes = prevClip;
    this.renderer.shadowMap.enabled = prevShadow;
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

    const skyGeo = new THREE.SphereGeometry(680, 48, 32);
    this.skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERTEX_SHADER,
      fragmentShader: SKY_FRAGMENT_SHADER,
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTimeNorm: { value: this.timeNorm },
        uTime: { value: 0 },
        uSunDir: { value: this.sunDir.clone() },
        uWeather: { value: 0 },
        uLightningFlash: { value: 0 },
        uLightningDir: { value: new THREE.Vector3(0.35, 0.45, -0.82).normalize() }
      }
    });
    this.skyMesh = new THREE.Mesh(skyGeo, this.skyMat);
    this.scene.add(this.skyMesh);

    const alphaCanvas = document.createElement('canvas');
    alphaCanvas.width = 128;
    alphaCanvas.height = 128;
    const aCtx = alphaCanvas.getContext('2d');
    const aGrad = aCtx.createLinearGradient(0, 0, 0, 128);
    aGrad.addColorStop(0.00, '#000000');
    aGrad.addColorStop(0.32, '#888888');
    aGrad.addColorStop(0.66, '#FFFFFF');
    aGrad.addColorStop(0.92, '#444444');
    aGrad.addColorStop(1.00, '#000000');
    aCtx.fillStyle = aGrad;
    aCtx.fillRect(0, 0, 128, 128);
    const featherAlpha = new THREE.CanvasTexture(alphaCanvas);

    const loader = new THREE.TextureLoader();
    const dubaiPanoTex = loader.load('assets/dubai-hills-dusk-pano.webp');
    dubaiPanoTex.colorSpace = THREE.SRGBColorSpace;
    dubaiPanoTex.wrapS = THREE.MirroredRepeatWrapping;
    dubaiPanoTex.repeat.set(2, 1);

    this.horizonRingMat = new THREE.MeshBasicMaterial({
      map: dubaiPanoTex,
      alphaMap: featherAlpha,
      side: THREE.BackSide,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
      fog: false
    });
    const horizonArc = new THREE.Mesh(
      new THREE.CylinderGeometry(510, 510, 176, 56, 1, true, 0, Math.PI * 2),
      this.horizonRingMat
    );
    horizonArc.position.y = 26;
    this.scene.add(horizonArc);
    this.oceanRingMat = this.horizonRingMat;

    // Organic curved Dubai Hills Golf Course Lake with Noise Displacement + Real-Time Planar Reflections
    const lakeShape = buildOrganicLakeShape();
    const lakeGeo = new THREE.ShapeGeometry(lakeShape, 28);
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

    const bankGeo = new THREE.ShapeGeometry(lakeShape, 24);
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
  // HYPER-REALISTIC SCULPTED 3D CUMULUS CLOUDS & GOLDEN SUN SHAFTS
  // Positioned along the flanks & upper sky of the 3/4 glide corridor so the
  // tower's folded copper crown emerges majestically through parting clouds!
  // =========================================================================
  _buildIntroClouds() {
    this.cloudGroup = new THREE.Group();
    this.cloudGroup.name = 'intro-clouds';
    this.scene.add(this.cloudGroup);

    const R = seededRng(20261227);
    const count = IS_MOBILE ? 12 : 20;
    const planeGeo = new THREE.PlaneGeometry(1, 1);

    this.cloudMats = [0, 1, 2, 3].map((idx) => new THREE.ShaderMaterial({
      vertexShader: CLOUD_BANK_VERTEX_SHADER,
      fragmentShader: CLOUD_BANK_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uTimeNorm: { value: this.timeNorm },
        uOpacity: { value: 0.0 },
        uSeed: { value: idx * 2.17 + 0.53 },
        uSunDir: { value: this.sunDir.clone() },
        uCameraPos: { value: new THREE.Vector3() }
      }
    }));

    const corridorCount = Math.floor(count * 0.62);
    for (let i = 0; i < count; i++) {
      const isCorridor = i < corridorCount;
      let x, y, z, sx, sy, partDirX, partDirZ;

      if (isCorridor) {
        // Flanking sculpted cumulus towers lining the aerial approach from azimuth 1.76 -> 1.24, y 92 -> 42
        const frac = i / corridorCount;
        const side = i % 2 === 0 ? 1 : -1;
        const az = THREE.MathUtils.lerp(1.78, 1.26, frac);
        const rad = THREE.MathUtils.lerp(108, 42, frac) + (R() - 0.5) * 16;
        // Offset laterally so the camera flies through a dramatic sunlit canyon of sculpted cumulus toward the tower!
        const lateral = side * (11 + R() * 24) * (0.42 + 0.58 * (1 - frac * 0.45));
        const perpX = -Math.sin(az);
        const perpZ = Math.cos(az);
        x = Math.cos(az) * rad + perpX * lateral;
        z = Math.sin(az) * rad + perpZ * lateral;
        y = THREE.MathUtils.lerp(82, 34, frac) + (R() - 0.35) * 18;
        sx = 56 + R() * 48;
        sy = 30 + R() * 24;
        partDirX = perpX * side * (24 + R() * 20);
        partDirZ = perpZ * side * (24 + R() * 20);
      } else {
        // Distant scenic golden-lit cumulus deck & horizon crowns in upper Dubai sky
        const ang = -Math.PI * 0.95 + R() * Math.PI * 1.45;
        const rad = 165 + R() * 195;
        x = Math.cos(ang) * rad;
        z = Math.sin(ang) * rad;
        y = 76 + R() * 64;
        sx = 104 + R() * 98;
        sy = 38 + R() * 34;
        partDirX = 0;
        partDirZ = 0;
      }

      const mesh = new THREE.Mesh(planeGeo, this.cloudMats[i % this.cloudMats.length]);
      mesh.position.set(x, y, z);
      mesh.scale.set(sx, sy, 1);
      mesh.renderOrder = 10 + (isCorridor ? 1 : 0);
      this.cloudGroup.add(mesh);
      this.cloudMeshes.push({
        mesh,
        baseX: x,
        baseY: y,
        baseZ: z,
        isCorridor,
        partDirX,
        partDirZ,
        driftSpeed: 0.35 + R() * 0.65
      });
    }

    // Subtle Volumetric Golden Crepuscular Sunbeams angling down from sky across Burj Al Waha's crown
    this.sunShaftMat = new THREE.ShaderMaterial({
      vertexShader: SUN_SHAFT_VERTEX_SHADER,
      fragmentShader: SUN_SHAFT_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0.14 },
        uColor: { value: new THREE.Color(0xFFC982) }
      }
    });
    this.sunShafts = [];
    [
      { x: 24, y: 58, z: 18, sx: 26, sy: 108, rz: 0.42, ry: 0.55 },
      { x: 8,  y: 66, z: 26, sx: 22, sy: 118, rz: 0.44, ry: 0.72 },
      { x: -16, y: 62, z: 22, sx: 24, sy: 102, rz: 0.40, ry: 0.48 }
    ].forEach((s) => {
      const m = new THREE.Mesh(planeGeo, this.sunShaftMat);
      m.position.set(s.x, s.y, s.z);
      m.scale.set(s.sx, s.sy, 1);
      m.rotation.set(0, s.ry, s.rz);
      m.renderOrder = 9;
      this.cloudGroup.add(m);
      this.sunShafts.push(m);
    });
  }

  setCloudDiveProgress(progress) {
    this.cloudDiveProgress = THREE.MathUtils.clamp(progress, 0, 1);
    if (!this.cloudMats) return;

    // Foreground intro dive clouds part & dissolve to 0.0 so ONLY true 3D Raymarched Volumetric Clouds remain!
    const diveFade = 1.0 - THREE.MathUtils.smoothstep(this.cloudDiveProgress, 0.42, 0.92);
    const matOpacity = diveFade * 0.94;
    for (let i = 0; i < this.cloudMats.length; i++) {
      this.cloudMats[i].uniforms.uOpacity.value = matOpacity;
    }
    if (this.cloudGroup) {
      this.cloudGroup.visible = this.cloudDiveProgress < 0.95;
    }

    const partAmt = THREE.MathUtils.smoothstep(this.cloudDiveProgress, 0.14, 0.94);
    for (let i = 0; i < this.cloudMeshes.length; i++) {
      const c = this.cloudMeshes[i];
      if (c.isCorridor) {
        c.mesh.visible = this.cloudDiveProgress < 0.95;
        c.mesh.position.set(
          c.baseX + c.partDirX * partAmt * 1.65,
          c.baseY + partAmt * 28,
          c.baseZ + c.partDirZ * partAmt * 1.65
        );
      } else {
        c.mesh.visible = this.cloudDiveProgress < 0.95;
      }
    }
  }

  setCameraFov(fov) {
    this.targetFov = THREE.MathUtils.clamp(fov, 32, 62);
  }

  _buildDubaiHillsSetting() {
    this.siteGroup = new THREE.Group();
    this.scene.add(this.siteGroup);

    // 1. Noise-Displaced Championship Dubai Hills Golf Course Terrain + Normal-Mapped Fairways
    const lawnMat = new THREE.MeshStandardMaterial({
      map: this.turfTex,
      normalMap: this.turfNormalTex,
      normalScale: new THREE.Vector2(0.24, 0.24),
      color: 0x8CA870,
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: 0.36
    });
    const fairwayMat = new THREE.MeshStandardMaterial({
      map: this.turfTex,
      normalMap: this.turfNormalTex,
      normalScale: new THREE.Vector2(0.18, 0.18),
      color: 0xB2CA8A,
      roughness: 0.86,
      metalness: 0.0,
      envMapIntensity: 0.42
    });
    const segs = IS_MOBILE ? 72 : 128;
    const groundGeo = new THREE.PlaneGeometry(860, 860, segs, segs);
    groundGeo.rotateX(-Math.PI / 2);
    const gPos = groundGeo.attributes.position;
    for (let i = 0; i < gPos.count; i++) {
      const gx = gPos.getX(i), gz = gPos.getZ(i);
      const gy = sampleTerrainHeight(gx, gz);
      if (gy > 0) gPos.setY(i, gy);
    }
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

    // Sculpted Warm Sand Bunkers beside the golf fairways & lake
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

    // 2. Honed Wet-Satin Procedural Voronoi Basalt Flagstone Arrival Plaza, Kerbs & Roundabout
    const cobbleMat = new THREE.MeshPhysicalMaterial({
      map: this.voronoiStoneMaps.map,
      normalMap: this.voronoiStoneMaps.normalMap,
      normalScale: new THREE.Vector2(0.68, 0.68),
      roughnessMap: this.voronoiStoneMaps.roughnessMap,
      color: 0x9FA2AA,
      roughness: 0.62,
      metalness: 0.08,
      clearcoat: 0.28,
      clearcoatRoughness: 0.30,
      envMapIntensity: 1.48
    });
    const graniteTrimMat = new THREE.MeshPhysicalMaterial({
      color: 0x52504C, roughness: 0.46, metalness: 0.10, clearcoat: 0.18, envMapIntensity: 1.0
    });
    const hedgeMat = new THREE.MeshStandardMaterial({ color: 0x2B4822, roughness: 0.88 });
    const gravelMat = new THREE.MeshStandardMaterial({ color: 0xC8C0B2, roughness: 0.94 });

    const apron = new THREE.Mesh(new THREE.BoxGeometry(34, 0.14, 17), cobbleMat);
    apron.position.set(0, 0.07, 15.2);
    apron.receiveShadow = true;
    this.siteGroup.add(apron);

    const roundabout = new THREE.Mesh(new THREE.CylinderGeometry(13.4, 13.7, 0.15, 56), cobbleMat);
    roundabout.position.set(0, 0.075, 23.0);
    roundabout.receiveShadow = true;
    this.siteGroup.add(roundabout);

    const outerKerb = new THREE.Mesh(new THREE.TorusGeometry(13.6, 0.22, 8, 64).rotateX(Math.PI / 2), graniteTrimMat);
    outerKerb.position.set(0, 0.16, 23.0);
    this.siteGroup.add(outerKerb);

    // Sculpted Multi-Tiered Architectural Fountain (Honed Basalt Basin + Travertine Rim + Bronze Overflow Bowl + Water Veil!)
    const ftnWall = new THREE.Mesh(new THREE.CylinderGeometry(4.78, 4.96, 0.56, 48), graniteTrimMat);
    ftnWall.position.set(0, 0.28, 23.0);
    ftnWall.castShadow = true;
    ftnWall.receiveShadow = true;
    this.siteGroup.add(ftnWall);

    const ftnCoping = new THREE.Mesh(
      new THREE.TorusGeometry(4.70, 0.24, 14, 56).rotateX(Math.PI / 2),
      new THREE.MeshPhysicalMaterial({ color: 0xD8CBB8, roughness: 0.34, clearcoat: 0.28, envMapIntensity: 1.25 })
    );
    ftnCoping.position.set(0, 0.54, 23.0);
    ftnCoping.castShadow = true;
    this.siteGroup.add(ftnCoping);

    const ftnWater = new THREE.Mesh(new THREE.CircleGeometry(4.52, 48).rotateX(-Math.PI / 2), this.poolCausticsMat);
    ftnWater.position.set(0, 0.51, 23.0);
    this.ftnWaterMesh = ftnWater;
    this.siteGroup.add(ftnWater);

    // Central Sculpted Bronze Pedestal & Overflow Basin (LatheGeometry!)
    const ftnBronzeMat = new THREE.MeshPhysicalMaterial({
      color: 0x8F6748, roughness: 0.22, metalness: 0.90, clearcoat: 0.55, envMapIntensity: 1.9
    });
    const bowlPts = [
      new THREE.Vector2(0.45, 0.0), new THREE.Vector2(0.55, 0.35),
      new THREE.Vector2(0.32, 0.62), new THREE.Vector2(1.48, 0.98),
      new THREE.Vector2(1.62, 1.08), new THREE.Vector2(1.40, 1.12),
      new THREE.Vector2(0.28, 1.02), new THREE.Vector2(0.22, 1.56),
      new THREE.Vector2(0.08, 1.66)
    ];
    const centerBowl = new THREE.Mesh(new THREE.LatheGeometry(bowlPts, 32), ftnBronzeMat);
    centerBowl.position.set(0, 0.34, 23.0);
    centerBowl.castShadow = true;
    this.siteGroup.add(centerBowl);

    // Warm submerged amber uplight rings illuminating the bronze pedestal & rising plume
    const lightRing = new THREE.Mesh(
      new THREE.TorusGeometry(2.35, 0.055, 8, 40).rotateX(Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xFFE3B2 })
    );
    lightRing.position.set(0, 0.48, 23.0);
    const upperGlowRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.18, 0.04, 6, 32).rotateX(Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xFFE8C2 })
    );
    upperGlowRing.position.set(0, 1.44, 23.0);
    this.siteGroup.add(lightRing, upperGlowRing);

    const jetMat = new THREE.MeshPhysicalMaterial({
      color: 0xFFFBF4, transparent: true, opacity: 0.72, roughness: 0.04, metalness: 0.0, clearcoat: 1.0, depthWrite: false
    });
    const mistMat = new THREE.MeshBasicMaterial({ color: 0xFFF6E8, transparent: true, opacity: 0.32, depthWrite: false });
    // Sculpted translucent bell/veil sheet overflowing from bronze bowl
    const veilPts = [
      new THREE.Vector2(1.56, 1.42), new THREE.Vector2(1.88, 1.18),
      new THREE.Vector2(2.08, 0.82), new THREE.Vector2(2.18, 0.48)
    ];
    const waterVeil = new THREE.Mesh(
      new THREE.LatheGeometry(veilPts, 36),
      new THREE.MeshPhysicalMaterial({ color: 0xF5FBFF, transparent: true, opacity: 0.34, roughness: 0.06, clearcoat: 1.0, side: THREE.DoubleSide, depthWrite: false })
    );
    waterVeil.position.set(0, 0.02, 23.0);
    const centerJet = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.11, 2.35, 12), jetMat);
    centerJet.position.set(0, 2.82, 23.0);
    const centerJet2 = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.22, 1.75, 12), mistMat);
    centerJet2.position.set(0, 2.52, 23.0);
    this.siteGroup.add(waterVeil, centerJet, centerJet2);
    this.fountainJets.push({ mesh: centerJet, baseH: 2.35, phase: 0 }, { mesh: centerJet2, baseH: 1.75, phase: 0.4 });

    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      const sx = Math.cos(a) * 3.55, sz = 23.0 + Math.sin(a) * 3.55;
      const mx = Math.cos(a) * 2.25, mz = 23.0 + Math.sin(a) * 2.25;
      const ex = Math.cos(a) * 1.15, ez = 23.0 + Math.sin(a) * 1.15;
      const arcCurve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(sx, 0.51, sz),
        new THREE.Vector3(mx, 2.38, mz),
        new THREE.Vector3(ex, 1.38, ez)
      );
      const arcMesh = new THREE.Mesh(new THREE.TubeGeometry(arcCurve, 16, 0.026, 6, false), jetMat);
      this.siteGroup.add(arcMesh);
      this.fountainJets.push({ mesh: arcMesh, baseH: 1.0, phase: i * 0.55 });
    }

    // Sculpted Flagship Obsidian-Black Luxury Grand Sedan parked elegantly under the Bronze Canopy
    this._buildFlagshipPodiumSedan();

    // Sculpted Curved Foreground Boxwood Hedges + Pale Gravel Border framing roundabout
    for (let i = 0; i < 16; i++) {
      const ang = 0.08 + (i / 15) * (Math.PI - 0.16);
      const hx = Math.cos(ang) * 14.9;
      const hz = 23.0 + Math.sin(ang) * 14.9;
      const gravel = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.08, 1.7), gravelMat);
      gravel.position.set(hx, 0.04, hz);
      gravel.rotation.y = -ang + Math.PI / 2;
      const hedge = new THREE.Mesh(new THREE.BoxGeometry(2.45, 0.62, 0.96), hedgeMat);
      hedge.position.set(hx, 0.34, hz);
      hedge.rotation.y = -ang + Math.PI / 2;
      hedge.castShadow = true;
      hedge.receiveShadow = true;
      this.siteGroup.add(gravel, hedge);
    }

    // Manicured ornamental botanical planter shrubs flanking the podium entrance
    [[-6.8, 10.6], [6.8, 10.6], [-8.8, 11.4], [8.8, 11.4]].forEach(([sx, sz]) => {
      const bed = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.2, 0.26, 16), graniteTrimMat);
      bed.position.set(sx, 0.18, sz);
      const bush = this._createCanopyTree(new THREE.MeshStandardMaterial({ color: 0x4E3F30, roughness: 0.92 }), hedgeMat, 0.42);
      bush.position.set(sx, 0.12, sz);
      this.siteGroup.add(bed, bush);
    });
  }

  // =========================================================================
  // GPU PARTICLE SYSTEMS (Fountain Ballistic Water Spray + Dusk Motes / Storm Rain)
  // 100% GPU vertex-shader kinematics — zero per-frame JS vertex loops!
  // =========================================================================
  _buildGpuParticles() {
    const R = seededRng(9091);

    // 1. Dancing Arrival Fountain Spray & Fine Mist (GPU ballistic trajectories)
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
        const spd = 0.35 + R() * 0.95;
        fPos[i * 3] = (R() - 0.5) * 0.18;
        fPos[i * 3 + 1] = 0.56;
        fPos[i * 3 + 2] = 23.0 + (R() - 0.5) * 0.18;
        fVel[i * 3] = Math.cos(ang) * spd;
        fVel[i * 3 + 1] = 4.6 + R() * 2.4;
        fVel[i * 3 + 2] = Math.sin(ang) * spd;
        fLife[i] = 0.95 + R() * 0.55;
        fSize[i] = 0.08 + R() * 0.12;
      } else {
        const jetIdx = i % 12;
        const a = (jetIdx / 12) * Math.PI * 2;
        const rStart = 3.05;
        fPos[i * 3] = Math.cos(a) * rStart;
        fPos[i * 3 + 1] = 0.55;
        fPos[i * 3 + 2] = 23.0 + Math.sin(a) * rStart;
        fVel[i * 3] = -Math.cos(a) * (2.1 + R() * 0.55) + (R() - 0.5) * 0.25;
        fVel[i * 3 + 1] = 3.9 + R() * 1.1;
        fVel[i * 3 + 2] = -Math.sin(a) * (2.1 + R() * 0.55) + (R() - 0.5) * 0.25;
        fLife[i] = 0.90 + R() * 0.42;
        fSize[i] = 0.065 + R() * 0.09;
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
        uOpacity: { value: 0.68 }
      }
    });
    this.fountainParticles = new THREE.Points(fGeo, this.fountainParticleMat);
    this.fountainParticles.frustumCulled = false;
    this.scene.add(this.fountainParticles);

    // 2. Atmospheric Golden Dusk Motes -> Morphing into GPU Storm Rain Streaks!
    const aCount = IS_MOBILE ? 480 : 1000;
    const aPos = new Float32Array(aCount * 3);
    const aVel = new Float32Array(aCount * 3);
    const aPhase = new Float32Array(aCount);
    const aLife = new Float32Array(aCount);
    const aSize = new Float32Array(aCount);

    for (let i = 0; i < aCount; i++) {
      aPos[i * 3] = (R() - 0.5) * 90;
      aPos[i * 3 + 1] = 1.5 + R() * 52;
      aPos[i * 3 + 2] = -14 + R() * 76;
      aVel[i * 3] = (R() - 0.5) * 0.4;
      aVel[i * 3 + 1] = 0.25 + R() * 0.45;
      aVel[i * 3 + 2] = (R() - 0.5) * 0.4;
      aPhase[i] = R() * 8.0;
      aLife[i] = 3.2 + R() * 4.5;
      aSize[i] = 0.14 + R() * 0.20;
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
        uOpacity: { value: 0.34 }
      }
    });
    this.atmosParticles = new THREE.Points(aGeo, this.atmosParticleMat);
    this.atmosParticles.frustumCulled = false;
    this.scene.add(this.atmosParticles);
  }

  // =========================================================================
  // PROCEDURAL FRACTAL LIGHTNING ENGINE (Recursive Midpoint Displacement Bolts)
  // Generates jagged primary & branching secondary 3D electrical bolts + HDR
  // flash light illuminating Burj Al Waha & Raymarched Volumetric Storm Clouds!
  // =========================================================================
  _buildFractalLightning() {
    this.lightningGroup = new THREE.Group();
    this.scene.add(this.lightningGroup);

    this.lightningLight = new THREE.DirectionalLight(0xA6CCFF, 0);
    this.lightningLight.position.set(36, 95, -55);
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
    this.lightningBolts = [];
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

    // Recursive fractal secondary forks branching down & outward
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
    // Clear previous bolt meshes cleanly
    while (this.lightningGroup.children.length) {
      const ch = this.lightningGroup.children.pop();
      if (ch.geometry) ch.geometry.dispose();
    }

    const rng = seededRng(Math.floor(performance.now() * 13 + seedOffset * 97));
    const strikeX = (rng() > 0.5 ? 1 : -1) * (18 + rng() * 44);
    const strikeZ = -44 - rng() * 64;
    const start = new THREE.Vector3(strikeX + (rng() - 0.5) * 24, 132, strikeZ);
    const end = new THREE.Vector3(strikeX, 16 + rng() * 20, strikeZ + (rng() - 0.5) * 18);

    const segs = [];
    this._subdivideBolt(start, end, 4, 18.0, segs, rng, true);

    // Build crisp HDR branching LineSegments + bright primary trunk tube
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
    const boltLines = new THREE.LineSegments(lineGeo, this.lightningGlowMat);
    this.lightningGroup.add(boltLines);

    // Thick glowing primary ionized spine (first 16 segments form main trunk)
    const trunkPts = [];
    const trunkCount = Math.min(16, segs.length);
    for (let i = 0; i < trunkCount; i++) trunkPts.push(segs[i][0]);
    if (trunkCount > 0) trunkPts.push(segs[trunkCount - 1][1]);
    if (trunkPts.length >= 2) {
      const curve = new THREE.CatmullRomCurve3(trunkPts);
      const tubeGeo = new THREE.TubeGeometry(curve, trunkPts.length * 2, 0.48, 5, false);
      const trunkMesh = new THREE.Mesh(tubeGeo, this.lightningCoreMat);
      this.lightningGroup.add(trunkMesh);
    }

    this.lightningFlash = 1.0;
    this.lightningAge = 0.001;
    this.lightningLight.position.set(strikeX, 95, strikeZ);
    if (this.skyMat && this.skyMat.uniforms.uLightningDir) {
      this.skyMat.uniforms.uLightningDir.value.set(strikeX, 72, strikeZ).normalize();
    }
    if (this.callbacks && this.callbacks.onLightningStrike) {
      this.callbacks.onLightningStrike(0.75 + rng() * 0.45);
    }
  }

  _buildFlagshipPodiumSedan() {
    // Sleek Low-Slung Modern Luxury Grand Tourer (Maybach S680 / Rolls-Royce Spectre proportions!)
    const carGroup = new THREE.Group();
    const ext = (shape, depth, bevel) => {
      const g = new THREE.ExtrudeGeometry(shape, {
        depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 16
      });
      g.translate(0, 0, -depth * 0.5);
      return g;
    };

    // Muscular low aerodynamic body shell with long executive hood & sleek fastback deck
    const bodySh = new THREE.Shape();
    bodySh.moveTo(-2.52, 0.26);
    bodySh.lineTo(-2.58, 0.56);
    bodySh.quadraticCurveTo(-2.48, 0.84, -2.02, 0.88);
    bodySh.lineTo(1.22, 0.86);
    bodySh.quadraticCurveTo(2.18, 0.82, 2.52, 0.58);
    bodySh.lineTo(2.58, 0.34);
    bodySh.lineTo(2.42, 0.24);
    bodySh.closePath();

    // Sleek low fastback luxury greenhouse cabin (max height 1.28m — ZERO boxy 1930s roof!)
    const cabinSh = new THREE.Shape();
    cabinSh.moveTo(-1.62, 0.84);
    cabinSh.quadraticCurveTo(-1.12, 1.26, -0.56, 1.28);
    cabinSh.lineTo(0.32, 1.28);
    cabinSh.quadraticCurveTo(0.86, 1.22, 1.28, 0.84);
    cabinSh.closePath();

    const glassSh = new THREE.Shape();
    glassSh.moveTo(-1.46, 0.87);
    glassSh.quadraticCurveTo(-1.02, 1.22, -0.52, 1.24);
    glassSh.lineTo(0.28, 1.24);
    glassSh.quadraticCurveTo(0.78, 1.18, 1.16, 0.87);
    glassSh.closePath();

    const obsidianPaint = new THREE.MeshPhysicalMaterial({
      color: 0x090C11,
      roughness: 0.04,
      metalness: 0.92,
      clearcoat: 1.0,
      clearcoatRoughness: 0.015,
      envMapIntensity: 3.1
    });
    const chromeTrim = new THREE.MeshPhysicalMaterial({
      color: 0xC6A984, roughness: 0.16, metalness: 0.96, clearcoat: 0.6, envMapIntensity: 2.3
    });
    const tintedGlass = new THREE.MeshPhysicalMaterial({
      color: 0x05080D, roughness: 0.015, metalness: 0.96, clearcoat: 1.0, envMapIntensity: 3.0
    });
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x0E0F12, roughness: 0.86 });
    const gunmetalAlloy = new THREE.MeshPhysicalMaterial({ color: 0x626872, roughness: 0.18, metalness: 0.95, envMapIntensity: 2.1 });
    const rotorMat = new THREE.MeshStandardMaterial({ color: 0x8A8D91, roughness: 0.35, metalness: 0.88 });
    const darkWellMat = new THREE.MeshStandardMaterial({ color: 0x050608, roughness: 0.96 });

    const cBody = new THREE.Mesh(ext(bodySh, 1.88, 0.075), obsidianPaint);
    cBody.castShadow = true;
    const cCab = new THREE.Mesh(ext(cabinSh, 1.46, 0.055), obsidianPaint);
    cCab.castShadow = true;
    const cGlass = new THREE.Mesh(ext(glassSh, 1.56, 0.02), tintedGlass);

    // Subtle satin chrome window beltline, front vertical Pantheon grille & aero side mirrors
    const beltL = new THREE.Mesh(new THREE.BoxGeometry(2.58, 0.028, 0.024), chromeTrim);
    beltL.position.set(-0.14, 0.86, 0.85);
    const beltR = beltL.clone(); beltR.position.z = -0.85;
    const grille = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.28, 0.94), chromeTrim);
    grille.position.set(2.58, 0.48, 0);
    const mirrorL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.075, 0.22), obsidianPaint);
    mirrorL.position.set(0.68, 0.94, 0.96);
    const mirrorR = mirrorL.clone(); mirrorR.position.z = -0.96;

    // Crisp slim LED DRL blades & full-width smoked crimson rear lightbar
    const headL = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.055, 0.42), new THREE.MeshBasicMaterial({ color: 0xFFF4DC }));
    headL.position.set(2.57, 0.62, 0.64);
    const headR = headL.clone(); headR.position.z = -0.64;
    const tailBar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.055, 1.64), new THREE.MeshBasicMaterial({ color: 0xDC2620 }));
    tailBar.position.set(-2.59, 0.68, 0);

    // Sculpted dark wheel-arches + realistic multi-spoke turbine alloy wheels + brake rotors!
    [[-1.62, 0.92], [1.62, 0.92], [-1.62, -0.92], [1.62, -0.92]].forEach(([wx, wz]) => {
      const well = new THREE.Mesh(new THREE.CylinderGeometry(0.41, 0.41, 0.24, 18).rotateX(Math.PI / 2), darkWellMat);
      well.position.set(wx, 0.37, wz * 0.86);
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.24, 24).rotateX(Math.PI / 2), tireMat);
      tire.position.set(wx, 0.35, wz);
      const rotor = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.245, 16).rotateX(Math.PI / 2), rotorMat);
      rotor.position.set(wx, 0.35, wz);
      const rimOuter = new THREE.Mesh(new THREE.TorusGeometry(0.245, 0.018, 8, 22), gunmetalAlloy);
      rimOuter.position.set(wx, 0.35, wz + (wz > 0 ? 0.118 : -0.118));
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.27, 12).rotateX(Math.PI / 2), chromeTrim);
      hub.position.set(wx, 0.35, wz);
      carGroup.add(well, tire, rotor, rimOuter, hub);
      for (let sp = 0; sp < 8; sp++) {
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.46, 0.022), gunmetalAlloy);
        spoke.position.set(wx, 0.35, wz + (wz > 0 ? 0.118 : -0.118));
        spoke.rotation.z = (sp / 8) * Math.PI;
        carGroup.add(spoke);
      }
    });
    // Vertical Pantheon bronze grille slats + sculpted lower side chrome accent blade
    for (let gs = -0.36; gs <= 0.36; gs += 0.12) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.26, 0.022), darkWellMat);
      slat.position.set(2.585, 0.48, gs);
      carGroup.add(slat);
    }
    const skirtL = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.032, 0.03), chromeTrim);
    skirtL.position.set(0, 0.27, 0.99);
    const skirtR = skirtL.clone(); skirtR.position.z = -0.99;
    carGroup.add(skirtL, skirtR);

    // Clean grounded contact shadow decal flush with basalt apron (polygonOffset prevents z-fighting dots!)
    const shadowDecal = new THREE.Mesh(
      new THREE.PlaneGeometry(5.9, 2.85).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        map: this.shadowDecalTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.88,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4
      })
    );
    shadowDecal.position.set(0, 0.025, 0);

    carGroup.add(cBody, cCab, cGlass, beltL, beltR, grille, mirrorL, mirrorR, headL, headR, tailBar, shadowDecal);
    carGroup.position.set(2.4, 0.145, 14.3);
    carGroup.rotation.y = 0.08;
    this.siteGroup.add(carGroup);
  }

  _createCanopyTree(trunkMat, _foliageMat, scale = 1.0) {
    if (!this.botanicalOliveMat) {
      this.botanicalOliveMat = new THREE.MeshStandardMaterial({
        map: this.oliveClusterTex,
        alphaTest: 0.34,
        side: THREE.DoubleSide,
        roughness: 0.76,
        clippingPlanes: [this.clipPlane]
      });
    }
    const g = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.11 * scale, 0.19 * scale, 1.8 * scale, 7), trunkMat);
    trunk.position.y = 0.9 * scale;
    trunk.castShadow = true;
    g.add(trunk);
    const cards = [
      [0, 2.2, 0, 2.5, 0], [0, 2.2, 0, 2.5, 1.1], [0, 2.2, 0, 2.5, 2.2],
      [0.6, 2.0, 0.3, 1.9, 0.6], [-0.6, 2.05, -0.3, 1.9, 1.8], [0, 2.6, 0, 2.0, 0.4]
    ];
    cards.forEach(([x, y, z, sz, ry]) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(sz * scale, sz * 0.85 * scale), this.botanicalOliveMat);
      m.position.set(x * scale, y * scale, z * scale);
      m.rotation.set(0.18, ry, 0.12);
      g.add(m);
    });
    return g;
  }

  _buildTowerMassing() {
    if (this.towerRoot) this.scene.remove(this.towerRoot);
    this.towerRoot = new THREE.Group();
    this.scene.add(this.towerRoot);
    this.floorRecords = [];
    this.interactiveMeshes = [];

    const isOriginal = this.archMode === 'original';
    const isXray = this.archMode === 'xray';
    const isVoronoi = this.archMode === 'voronoi';
    const cp = [this.clipPlane];

    // Honed Ashlar Pale Roman Travertine for Two-Storey Podium
    this.slabMatBase = isXray
      ? new THREE.MeshPhysicalMaterial({ color: 0xC99862, transparent: true, opacity: 0.20, roughness: 0.3, clippingPlanes: cp })
      : new THREE.MeshPhysicalMaterial({
          map: this.travertineTex,
          normalMap: this.stoneNormalTex,
          normalScale: new THREE.Vector2(0.48, 0.48),
          color: 0xE2D5C2,
          roughness: 0.44,
          metalness: 0.04,
          clearcoat: 0.14,
          clearcoatRoughness: 0.36,
          envMapIntensity: 1.05,
          clippingPlanes: cp
        });

    // Architectural Anisotropic Brushed Champagne Bronze (deep luxury sheen, ZERO milky white clipping!)
    this.bronzeMat = new THREE.MeshPhysicalMaterial({
      map: isXray ? null : this.copperMaps.map,
      roughnessMap: isXray ? null : this.copperMaps.roughnessMap,
      normalMap: isXray ? null : this.copperMaps.normalMap,
      normalScale: new THREE.Vector2(0.36, 0.36),
      color: isXray ? 0xD9A466 : 0xA87C5B,
      roughness: 0.25,
      metalness: 0.90,
      anisotropy: 0.72,
      anisotropyRotation: Math.PI * 0.5,
      clearcoat: 0.30,
      clearcoatRoughness: 0.24,
      envMapIntensity: 1.85,
      transparent: isXray || isVoronoi,
      opacity: isXray ? 0.42 : (isVoronoi ? 0.58 : 1.0),
      clippingPlanes: cp
    });

    this.darkBronzeMat = new THREE.MeshPhysicalMaterial({
      color: 0x2F2015,
      roughness: 0.28,
      metalness: 0.88,
      clearcoat: 0.24,
      envMapIntensity: 1.5,
      clippingPlanes: cp
    });

    // Folded Sculptural Anisotropic Copper Crown Material (catches blazing sun glints!)
    this.copperMat = new THREE.MeshPhysicalMaterial({
      map: isXray ? null : this.copperMaps.map,
      roughnessMap: isXray ? null : this.copperMaps.roughnessMap,
      normalMap: isXray ? null : this.copperMaps.normalMap,
      normalScale: new THREE.Vector2(0.42, 0.42),
      color: isXray ? 0xE2975E : 0xCF8354,
      roughness: 0.21,
      metalness: 0.92,
      anisotropy: 0.82,
      anisotropyRotation: Math.PI * 0.5,
      clearcoat: 0.42,
      clearcoatRoughness: 0.16,
      envMapIntensity: 2.35,
      clippingPlanes: cp
    });

    this.oakSoffitMat = new THREE.MeshStandardMaterial({
      map: this.oakTex,
      color: 0x9E6F44,
      roughness: 0.54,
      metalness: 0.02,
      clippingPlanes: cp
    });

    // Mirror-clear champagne-tinted frameless glass balustrades
    this.glassRailMat = new THREE.MeshPhysicalMaterial({
      color: isXray ? 0xDFB888 : 0x9B8A76,
      transparent: true,
      opacity: isXray ? 0.16 : 0.30,
      roughness: 0.04,
      metalness: 0.26,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      envMapIntensity: 2.3,
      clippingPlanes: cp
    });

    // POOLED Floor Materials with TRUE 3D INTERIOR PARALLAX MAPPING SHADER (onBeforeCompile)!
    // Shifting view angle shifts recessed interior ceilings, warm downlights & room depth behind Low-E glass!
    const injectInteriorParallax = (mat) => {
      if (isXray) return mat;
      mat.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vWorldPosP;\nvarying vec3 vWorldNormP;')
          .replace(
            '#include <begin_vertex>',
            '#include <begin_vertex>\nvec4 wpP = modelMatrix * vec4(transformed, 1.0);\nvWorldPosP = wpP.xyz;\nvWorldNormP = normalize(mat3(modelMatrix) * objectNormal);'
          );
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vWorldPosP;\nvarying vec3 vWorldNormP;')
          .replace(
            '#include <map_fragment>',
            `#ifdef USE_MAP
              vec3 vDirP = normalize(cameraPosition - vWorldPosP);
              vec3 wN = normalize(vWorldNormP);
              vec3 tangX = normalize(cross(vec3(0.0, 1.0, 0.0), wN + vec3(0.0001, 0.0, 0.0001)));
              vec3 tangY = cross(wN, tangX);
              vec2 pShift = vec2(dot(vDirP, tangX), dot(vDirP, tangY)) * 0.038;
              vec2 pUv = vMapUv - pShift;
              vec4 sampledDiffuseColor = texture2D( map, pUv );
              // Recessed architectural depth vignette inside each floor bay
              float bayDepth = smoothstep(0.0, 0.18, fract(pUv.y * 4.0)) * smoothstep(1.0, 0.80, fract(pUv.y * 4.0));
              sampledDiffuseColor.rgb *= mix(0.68, 1.06, bayDepth);
              diffuseColor *= sampledDiffuseColor;
            #endif`
          )
          .replace(
            '#include <emissivemap_fragment>',
            `#ifdef USE_EMISSIVEMAP
              vec3 vDirE = normalize(cameraPosition - vWorldPosP);
              vec3 wNE = normalize(vWorldNormP);
              vec3 tXE = normalize(cross(vec3(0.0, 1.0, 0.0), wNE + vec3(0.0001, 0.0, 0.0001)));
              vec3 tYE = cross(wNE, tXE);
              vec2 pShiftE = vec2(dot(vDirE, tXE), dot(vDirE, tYE)) * 0.052;
              vec4 emissiveColor = texture2D( emissiveMap, vEmissiveMapUv - pShiftE );
              totalEmissiveRadiance *= emissiveColor.rgb;
            #endif`
          );
      };
      return mat;
    };

    const makeGlassPoolMat = (glowOffset, emColor = 0xEAA046, emBoost = 0) => injectInteriorParallax(new THREE.MeshPhysicalMaterial({
      map: isXray ? null : this.curtainWallMaps.map,
      roughnessMap: isXray ? null : this.curtainWallMaps.roughnessMap,
      normalMap: isXray ? null : this.curtainWallMaps.normalMap,
      normalScale: new THREE.Vector2(0.28, 0.28),
      color: isXray ? 0xD9A466 : (isVoronoi ? 0xC8A582 : 0xB8AEA4),
      emissive: new THREE.Color(isXray ? 0xB87A3E : emColor),
      emissiveMap: isXray ? null : this.curtainWallMaps.emissiveMap,
      emissiveIntensity: isXray ? 0.26 : (isVoronoi ? 0.34 : (0.50 + glowOffset + emBoost)),
      roughness: 0.06,
      metalness: 0.56,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      envMapIntensity: 2.9,
      transparent: isXray || isVoronoi,
      opacity: isXray ? 0.18 : (isVoronoi ? 0.30 : 1.0),
      depthWrite: !(isXray || isVoronoi),
      clippingPlanes: cp
    }));

    this.floorGlassPool = [
      makeGlassPoolMat(-0.08),
      makeGlassPoolMat(0.02),
      makeGlassPoolMat(0.10),
      makeGlassPoolMat(-0.02)
    ];
    this.hoverGlassMat = makeGlassPoolMat(0.0, 0xFFCC7E, 1.0);
    this.selectedGlassMat = makeGlassPoolMat(0.0, 0xF5B562, 0.35);
    this.filterGlassMat = makeGlassPoolMat(0.0, 0x60A5FA, 0.65);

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
    // 1. TWO-STOREY PALE ASHLAR TRAVERTINE PODIUM + BACKLIT BRONZE SCREENS
    // =========================================================================
    this.podiumGroup = new THREE.Group();
    this.towerRoot.add(this.podiumGroup);

    const podW = 25.4, podD = 16.0;
    const podShape = buildRoundedRectShape(podW, podD, 1.6);
    const podGeo = new THREE.ExtrudeGeometry(podShape, {
      depth: this.podiumH,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.08,
      bevelSegments: 2
    });
    podGeo.rotateX(-Math.PI / 2);
    const podBody = new THREE.Mesh(podGeo, this.slabMatBase);
    podBody.position.set(0, 0, 1.2);
    podBody.castShadow = true;
    podBody.receiveShadow = true;
    this.podiumGroup.add(podBody);

    const podBandGeo = new THREE.ExtrudeGeometry(buildRoundedRectShape(podW + 0.16, podD + 0.16, 1.65), { depth: 0.16, bevelEnabled: false });
    podBandGeo.rotateX(-Math.PI / 2);
    const podBand = new THREE.Mesh(podBandGeo, this.bronzeMat);
    podBand.position.set(0, this.podiumH - 0.10, 1.2);
    this.podiumGroup.add(podBand);

    const backlitScreenMat = new THREE.MeshStandardMaterial({
      color: 0x3D2B1C,
      emissive: new THREE.Color(0xF0A64B),
      emissiveIntensity: 0.82,
      roughness: 0.36
    });
    this.podiumScreenGlowMat = backlitScreenMat;
    [-7.8, 7.8].forEach((bx) => {
      const back = new THREE.Mesh(new THREE.BoxGeometry(6.8, this.podiumH - 1.15, 0.12), backlitScreenMat);
      back.position.set(bx, this.podiumH * 0.52, 9.20);
      this.podiumGroup.add(back);
    });

    if (!isOriginal) {
      const screenRibGeo = new THREE.BoxGeometry(0.10, this.podiumH - 0.92, 0.28);
      const ribPositions = [];
      for (let rx = -11.2; rx <= -4.4; rx += 0.28) ribPositions.push([rx, this.podiumH * 0.52, 9.32, 0]);
      for (let rx = 4.4; rx <= 11.2; rx += 0.28) ribPositions.push([rx, this.podiumH * 0.52, 9.32, 0]);
      for (let rz = -5.4; rz <= 8.2; rz += 0.32) {
        ribPositions.push([-12.78, this.podiumH * 0.52, rz, Math.PI / 2]);
        ribPositions.push([12.78, this.podiumH * 0.52, rz, Math.PI / 2]);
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

    const lobbyGlassMat = new THREE.MeshPhysicalMaterial({
      map: this.curtainWallMaps.map,
      normalMap: this.curtainWallMaps.normalMap,
      color: 0xF8DFBA,
      emissive: new THREE.Color(0xF0AA52),
      emissiveMap: this.curtainWallMaps.emissiveMap,
      emissiveIntensity: 1.35,
      roughness: 0.06,
      metalness: 0.28,
      clearcoat: 1.0,
      envMapIntensity: 2.3
    });
    this.lobbyGlassMat = lobbyGlassMat;
    const lobby = new THREE.Mesh(new THREE.BoxGeometry(8.4, this.podiumH - 0.25, 0.34), lobbyGlassMat);
    lobby.position.set(0, (this.podiumH - 0.25) * 0.5 + 0.05, 9.18);
    this.podiumGroup.add(lobby);

    const revDrum = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 2.35, 20), this.glassRailMat);
    revDrum.position.set(0, 1.18, 9.55);
    const revCap = new THREE.Mesh(new THREE.CylinderGeometry(1.22, 1.22, 0.14, 20), this.bronzeMat);
    revCap.position.set(0, 2.38, 9.55);
    this.podiumGroup.add(revDrum, revCap);

    const canopyShape = new THREE.Shape();
    canopyShape.moveTo(-5.2, 0);
    canopyShape.quadraticCurveTo(0, 3.6, 5.2, 0);
    canopyShape.lineTo(5.2, -1.3);
    canopyShape.lineTo(-5.2, -1.3);
    canopyShape.closePath();
    const canopyGeo = new THREE.ExtrudeGeometry(canopyShape, { depth: 0.24, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 2 });
    canopyGeo.rotateX(Math.PI / 2);
    const canopy = new THREE.Mesh(canopyGeo, this.bronzeMat);
    canopy.position.set(0, 2.58, 9.8);
    canopy.castShadow = true;
    this.podiumGroup.add(canopy);

    // Warm oak timber soffit lining & recessed golden cove strip under the curved bronze arrival canopy
    const canopySoffitGeo = new THREE.ExtrudeGeometry(canopyShape, { depth: 0.05, bevelEnabled: false });
    canopySoffitGeo.rotateX(Math.PI / 2);
    const canopySoffit = new THREE.Mesh(canopySoffitGeo, this.oakSoffitMat);
    canopySoffit.scale.set(0.92, 1, 0.90);
    canopySoffit.position.set(0, 2.34, 9.85);
    this.podiumGroup.add(canopySoffit);

    const canopyCove = new THREE.Mesh(
      new THREE.BoxGeometry(7.8, 0.05, 0.08),
      new THREE.MeshBasicMaterial({ color: 0xFFD99C })
    );
    canopyCove.position.set(0, 2.30, 9.32);
    this.podiumGroup.add(canopyCove);

    const spotMat = new THREE.MeshBasicMaterial({ color: 0xFFEDD0 });
    [-3.2, -1.6, 0, 1.6, 3.2].forEach((sx) => {
      const sp = new THREE.Mesh(new THREE.CircleGeometry(0.16, 12).rotateX(Math.PI / 2), spotMat);
      sp.position.set(sx, 2.30, 10.6 + (1 - Math.abs(sx) / 5.2) * 0.9);
      this.podiumGroup.add(sp);
    });

    // Realistic Podium Roof Terrace Planting: Honed Travertine Planters + Soil + Layered Ornamental Grasses + Botanical Olive Trees!
    const oliveFoliageMat = new THREE.MeshStandardMaterial({ color: 0x4E683B, roughness: 0.80, clippingPlanes: cp });
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5B4938, roughness: 0.90, clippingPlanes: cp });
    const planterSoilMat = new THREE.MeshStandardMaterial({ color: 0x2B2118, roughness: 0.96, clippingPlanes: cp });
    const grassCardGeo = new THREE.PlaneGeometry(1.15, 0.62);
    grassCardGeo.translate(0, 0.28, 0);
    const grassTuftMat = new THREE.MeshStandardMaterial({
      map: this.oliveClusterTex,
      color: 0x6F8C52,
      alphaTest: 0.30,
      side: THREE.DoubleSide,
      roughness: 0.78,
      clippingPlanes: cp
    });
    const addLuxuryPlanter = (parent, px, py, pz, w, d, withTree, treeScale) => {
      const pg = new THREE.Group();
      pg.position.set(px, py, pz);
      const box = new THREE.Mesh(new THREE.BoxGeometry(w, 0.44, d), this.slabMatBase);
      box.position.y = 0.22;
      box.castShadow = true; box.receiveShadow = true;
      const coping = new THREE.Mesh(new THREE.BoxGeometry(w + 0.12, 0.06, d + 0.12), this.bronzeMat);
      coping.position.y = 0.45;
      const soil = new THREE.Mesh(new THREE.BoxGeometry(w - 0.18, 0.06, d - 0.18), planterSoilMat);
      soil.position.y = 0.43;
      pg.add(box, coping, soil);
      // Crossed layered ornamental botanical grasses rising organically from the soil bed
      [[-0.45, -0.35, 0.3], [0.42, -0.30, 1.1], [-0.36, 0.36, 2.0], [0.46, 0.34, 0.8], [0, 0, 1.6]].forEach(([gx, gz, ry]) => {
        const g1 = new THREE.Mesh(grassCardGeo, grassTuftMat);
        g1.position.set(gx * (w / 2.4), 0.42, gz * (d / 2.2));
        g1.rotation.y = ry;
        const g2 = g1.clone();
        g2.rotation.y = ry + Math.PI * 0.5;
        pg.add(g1, g2);
      });
      if (withTree) {
        const smallTree = this._createCanopyTree(trunkMat, oliveFoliageMat, treeScale);
        smallTree.position.set(0, 0.38, 0);
        pg.add(smallTree);
      }
      parent.add(pg);
    };
    const terracePlanters = [
      [-10.6, 7.2], [-7.4, 7.6], [-4.5, 7.8], [4.5, 7.8], [7.6, 7.6], [10.6, 7.2],
      [-10.8, 3.6], [10.8, 3.6], [-10.8, -0.6], [10.8, -0.6], [-10.2, -4.6], [10.2, -4.6]
    ];
    terracePlanters.forEach(([px, pz], idx) => {
      const hasTree = idx % 2 === 0 || Math.abs(px) > 9;
      addLuxuryPlanter(this.podiumGroup, px, this.podiumH, pz, 2.4, 2.1, hasTree, 0.54 + (idx % 3) * 0.08);
    });

    // Real-Time Wind Cloth-Simulated Architectural Tensile Shade Canopies on Podium Roof Terraces
    // Warm desert taupe architectural canvas (ZERO specular white hotspot under golden hour sun!)
    this.podiumCloths = [];
    const sailMat = new THREE.MeshPhysicalMaterial({
      color: 0xB8A389,
      roughness: 0.92,
      metalness: 0.0,
      sheen: 0.22,
      sheenRoughness: 0.85,
      sheenColor: new THREE.Color(0xD8C2A4),
      envMapIntensity: 0.45,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.94,
      clippingPlanes: cp
    });
    [[-9.2, 5.2], [9.2, 5.2]].forEach(([cx, cz], idx) => {
      const sGeo = new THREE.PlaneGeometry(4.4, 3.6, 12, 10);
      sGeo.rotateX(-Math.PI / 2);
      const basePos = new Float32Array(sGeo.attributes.position.array);
      const sail = new THREE.Mesh(sGeo, sailMat);
      sail.position.set(cx, this.podiumH + 2.25, cz);
      sail.castShadow = !isXray;
      this.podiumGroup.add(sail);
      // 4 slim bronze pergola posts anchoring the tensile sail corners
      [[-2.15, -1.75], [2.15, -1.75], [-2.15, 1.75], [2.15, 1.75]].forEach(([px, pz]) => {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 2.30, 8), this.darkBronzeMat);
        post.position.set(cx + px, this.podiumH + 1.15, cz + pz);
        this.podiumGroup.add(post);
      });
      this.podiumCloths.push({ geo: sGeo, basePos, phase: idx * 1.7 });
    });

    // =========================================================================
    // 2. FULL-HEIGHT CENTRAL WARM BRONZE STRUCTURAL CORE
    // =========================================================================
    const totalTowerH = this.podiumH + this.totalFloors * this.floorH;
    const coreMat = isVoronoi
      ? new THREE.MeshPhysicalMaterial({
          map: this.copperMaps.map,
          normalMap: this.copperMaps.normalMap,
          color: 0xC88A56,
          emissive: new THREE.Color(0xE88D3C),
          emissiveIntensity: 0.65,
          roughness: 0.24,
          metalness: 0.90,
          envMapIntensity: 2.2,
          clippingPlanes: cp
        })
      : this.bronzeMat;
    const shearCore = new THREE.Mesh(new THREE.BoxGeometry(1.6, totalTowerH + 2.2, 9.6), coreMat);
    shearCore.position.set(-1.35, (totalTowerH + 2.2) * 0.5, 0.4);
    shearCore.castShadow = !isXray;
    this.core = shearCore;
    this.towerRoot.add(shearCore);

    const shaftGlass = new THREE.Mesh(new THREE.BoxGeometry(0.42, totalTowerH - 1, 1.2), this.glassRailMat);
    shaftGlass.position.set(-1.35, totalTowerH * 0.5 + 0.5, 5.28);
    this.shaft = shaftGlass;
    this.towerRoot.add(shaftGlass);

    this.elevatorCab = new THREE.Mesh(
      new THREE.BoxGeometry(0.48, this.floorH * 0.85, 1.05),
      new THREE.MeshBasicMaterial({ color: 0x60A5FA })
    );
    this.elevatorCab.position.set(-1.35, this.podiumH + 39 * this.floorH, 5.32);
    this.towerRoot.add(this.elevatorCab);

    // =========================================================================
    // 3. 40 FLOORS — SHARED GEOMETRY + POOLED CORONA PBR MATERIALS
    // =========================================================================
    const rightW = 9.4, rightD = 10.8, rightR = 2.5;
    const leftW = 5.6, leftD = 9.8;
    const rightX = 4.0, rightZ = 0.0;
    const leftX = -4.75, leftZ = 1.3;

    const rightSlabShape = buildRoundedRectShape(rightW, rightD, rightR);
    const rightSlabGeo = new THREE.ExtrudeGeometry(rightSlabShape, {
      depth: 0.14, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 1
    });
    rightSlabGeo.rotateX(Math.PI / 2);

    const makeRightGlassGeo = (vOff) => {
      const g = new THREE.ExtrudeGeometry(
        buildRoundedRectShape(rightW - 1.25, rightD - 1.25, rightR - 0.55),
        { depth: this.floorH - 0.14, bevelEnabled: false }
      );
      g.rotateX(Math.PI / 2);
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, uv.getX(i) * 0.11 + vOff * 0.37, uv.getY(i) * 0.24 + vOff * 0.25);
      }
      return g;
    };
    const rightGlassVariants = [0, 1, 2, 3].map(makeRightGlassGeo);

    const makeLeftGlassGeo = (vOff) => {
      const g = new THREE.BoxGeometry(leftW - 0.42, this.floorH - 0.06, leftD - 0.42);
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, uv.getX(i) * 0.85 + vOff * 0.29, uv.getY(i) * 0.24 + vOff * 0.25);
      }
      return g;
    };
    const leftGlassVariants = [0, 1, 2, 3].map(makeLeftGlassGeo);

    const leftSlabStdGeo = new THREE.BoxGeometry(leftW + 0.14, 0.12, leftD + 0.14);
    const leftSlabBeltGeo = new THREE.BoxGeometry(leftW + 0.38, 0.20, leftD + 0.38);

    const rightRailPts = buildRoundedRectPerimeterPoints(rightW - 0.08, rightD - 0.08, rightR, 6);
    const mullionGeo = new THREE.BoxGeometry(0.05, this.floorH - 0.14, 0.09);
    const railSegGeo = new THREE.BoxGeometry(1, 0.26, 0.032);
    const pilasterGeo = new THREE.BoxGeometry(0.22, this.floorH, 0.56);
    const fineMullionGeo = new THREE.BoxGeometry(0.08, this.floorH, 0.26);
    const skyTerraceLedMat = new THREE.MeshBasicMaterial({ color: 0xFFE3B0 });

    const piece = new THREE.Object3D();

    for (let fl = 1; fl <= this.totalFloors; fl++) {
      const yBase = this.podiumH + (fl - 1) * this.floorH;
      const isPocketTerrace = !isOriginal && (fl === 14 || fl === 22 || fl === 30);
      const isBeltFloor = fl % 3 === 0;
      const vIdx = (fl * 7 + (fl % 3)) % 4;

      const floorGroup = new THREE.Group();
      floorGroup.position.set(0, yBase, 0);
      this.towerRoot.add(floorGroup);

      const baseGlassMat = this.floorGlassPool[vIdx];

      const slabMesh = new THREE.Mesh(rightSlabGeo, this.bronzeMat);
      slabMesh.position.set(rightX, 0.14, rightZ);
      slabMesh.castShadow = !isXray && (fl % 2 === 0);
      slabMesh.receiveShadow = !isXray;
      slabMesh.userData.floorNum = fl;
      floorGroup.add(slabMesh);

      const soffit = new THREE.Mesh(rightSlabGeo, this.oakSoffitMat);
      soffit.scale.set(0.95, 0.35, 0.95);
      soffit.position.set(rightX, 0.04, rightZ);
      floorGroup.add(soffit);

      const glassMesh = new THREE.Mesh(rightGlassVariants[vIdx], baseGlassMat);
      glassMesh.position.set(rightX, this.floorH, rightZ);
      glassMesh.userData.floorNum = fl;
      floorGroup.add(glassMesh);

      const mulInst = new THREE.InstancedMesh(mullionGeo, this.darkBronzeMat, Math.floor(rightRailPts.length / 2));
      const railInst = new THREE.InstancedMesh(railSegGeo, this.glassRailMat, rightRailPts.length);
      let mi = 0;
      for (let k = 0; k < rightRailPts.length; k++) {
        const p0 = rightRailPts[k];
        const p1 = rightRailPts[(k + 1) % rightRailPts.length];
        const mx = (p0.x + p1.x) * 0.5;
        const mz = (p0.y + p1.y) * 0.5;
        const dx = p1.x - p0.x;
        const dz = p1.y - p0.y;
        const segLen = Math.hypot(dx, dz) + 0.02;
        piece.position.set(rightX + mx, 0.27, rightZ + mz);
        piece.rotation.set(0, -Math.atan2(dz, dx), 0);
        piece.scale.set(segLen, 1, 1);
        piece.updateMatrix();
        railInst.setMatrixAt(k, piece.matrix);

        if (k % 2 === 0 && mi < mulInst.count) {
          piece.position.set(rightX + p0.x * 0.87, 0.14 + (this.floorH - 0.14) * 0.5, rightZ + p0.y * 0.87);
          piece.scale.set(1, 1, 1);
          piece.updateMatrix();
          mulInst.setMatrixAt(mi++, piece.matrix);
        }
      }
      floorGroup.add(railInst, mulInst);

      if (isPocketTerrace && !isXray) {
        addLuxuryPlanter(floorGroup, rightX + 3.25, 0.16, rightZ + 3.7, 1.8, 1.5, true, 0.48);
        addLuxuryPlanter(floorGroup, rightX - 1.55, 0.16, rightZ + 4.4, 1.6, 1.3, true, 0.38);
        addLuxuryPlanter(floorGroup, rightX + 3.85, 0.16, rightZ - 1.2, 1.5, 1.3, true, 0.36);
        const ledTrim = new THREE.Mesh(new THREE.BoxGeometry(rightW - 1.6, 0.04, 0.08), skyTerraceLedMat);
        ledTrim.position.set(rightX, 0.02, rightZ + rightD * 0.48);
        floorGroup.add(ledTrim);
      }

      const leftCore = new THREE.Mesh(leftGlassVariants[vIdx], baseGlassMat);
      leftCore.position.set(leftX, this.floorH * 0.5, leftZ);
      leftCore.userData.floorNum = fl;
      floorGroup.add(leftCore);

      const leftSlab = new THREE.Mesh(isBeltFloor ? leftSlabBeltGeo : leftSlabStdGeo, this.bronzeMat);
      leftSlab.position.set(leftX, 0.08, leftZ);
      floorGroup.add(leftSlab);

      const pilCoords = [
        [leftX - leftW * 0.5, this.floorH * 0.5, leftZ + leftD * 0.5, 0],
        [leftX - leftW * 0.16, this.floorH * 0.5, leftZ + leftD * 0.5, 0],
        [leftX + leftW * 0.16, this.floorH * 0.5, leftZ + leftD * 0.5, 0],
        [leftX + leftW * 0.5, this.floorH * 0.5, leftZ + leftD * 0.5, 0],
        [leftX - leftW * 0.5, this.floorH * 0.5, leftZ - leftD * 0.5, 0],
        [leftX + leftW * 0.5, this.floorH * 0.5, leftZ - leftD * 0.5, 0],
        [leftX - leftW * 0.5, this.floorH * 0.5, leftZ - leftD * 0.16, Math.PI / 2],
        [leftX - leftW * 0.5, this.floorH * 0.5, leftZ + leftD * 0.16, Math.PI / 2]
      ];
      const pilInst = new THREE.InstancedMesh(pilasterGeo, this.bronzeMat, pilCoords.length);
      pilCoords.forEach(([x, y, z, ry], i) => {
        piece.position.set(x, y, z);
        piece.rotation.set(0, ry, 0);
        piece.scale.set(1, 1, 1);
        piece.updateMatrix();
        pilInst.setMatrixAt(i, piece.matrix);
      });

      const fineCoords = [];
      for (const fx of [-leftW * 0.33, 0, leftW * 0.33]) {
        fineCoords.push([leftX + fx, this.floorH * 0.5, leftZ + leftD * 0.5 - 0.06, 0]);
        fineCoords.push([leftX + fx, this.floorH * 0.5, leftZ - leftD * 0.5 + 0.06, 0]);
      }
      for (const fz of [-leftD * 0.33, 0, leftD * 0.33]) {
        fineCoords.push([leftX - leftW * 0.5 + 0.06, this.floorH * 0.5, leftZ + fz, Math.PI / 2]);
      }
      const fineInst = new THREE.InstancedMesh(fineMullionGeo, this.darkBronzeMat, fineCoords.length);
      fineCoords.forEach(([x, y, z, ry], i) => {
        piece.position.set(x, y, z);
        piece.rotation.set(0, ry, 0);
        piece.scale.set(1, 1, 1);
        piece.updateMatrix();
        fineInst.setMatrixAt(i, piece.matrix);
      });
      floorGroup.add(pilInst, fineInst);

      this.interactiveMeshes.push(slabMesh, glassMesh, leftCore);
      this.floorRecords.push({
        fl,
        yCenter: yBase + this.floorH * 0.5,
        rx: 5.5,
        rz: 6.2,
        group: floorGroup,
        slabMeshes: [slabMesh, leftSlab],
        glassMeshes: [glassMesh, leftCore],
        baseGlassMat,
        slabMat: this.bronzeMat,
        winMat: baseGlassMat,
        stateTag: 'base',
        isSkyLoggia: isPocketTerrace,
        pullOffset: 0
      });
    }

    // =========================================================================
    // 4. SCULPTURAL CROWN: ROUNDED BRONZE CAP + ORIGAMI FOLDED COPPER BLADE ROOF
    // =========================================================================
    const topY = this.podiumH + this.totalFloors * this.floorH;
    this.crownY = topY + 3.2;

    const crownGroup = new THREE.Group();
    crownGroup.position.set(0, topY, 0);
    this.crown = crownGroup;
    this.towerRoot.add(crownGroup);

    const rightCapGeo = new THREE.ExtrudeGeometry(buildRoundedRectShape(rightW + 0.38, rightD + 0.38, rightR + 0.1), {
      depth: 0.56, bevelEnabled: true, bevelThickness: 0.10, bevelSize: 0.10, bevelSegments: 2
    });
    rightCapGeo.rotateX(Math.PI / 2);
    const rightCap = new THREE.Mesh(rightCapGeo, this.bronzeMat);
    rightCap.position.set(rightX, 0.62, rightZ);
    rightCap.castShadow = true;
    crownGroup.add(rightCap);

    const roofGlass = new THREE.Mesh(
      new THREE.ExtrudeGeometry(buildRoundedRectShape(rightW - 0.6, rightD - 0.6, rightR - 0.3), { depth: 0.72, bevelEnabled: false }).rotateX(Math.PI / 2),
      this.glassRailMat
    );
    roofGlass.position.set(rightX, 1.32, rightZ);
    crownGroup.add(roofGlass);

    const leftExtH = 2.3;
    const darkBandMat = new THREE.MeshPhysicalMaterial({
      map: this.curtainWallMaps.map,
      normalMap: this.curtainWallMaps.normalMap,
      color: 0x222934,
      roughness: 0.04,
      metalness: 0.64,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      emissive: new THREE.Color(0xD2954E),
      emissiveMap: this.curtainWallMaps.emissiveMap,
      emissiveIntensity: 0.34,
      envMapIntensity: 2.9
    });
    const leftCrownGlass = new THREE.Mesh(new THREE.BoxGeometry(leftW - 0.14, leftExtH, leftD - 0.14), darkBandMat);
    leftCrownGlass.position.set(leftX, leftExtH * 0.5, leftZ);
    crownGroup.add(leftCrownGlass);
    for (const mx of [-leftW * 0.34, 0, leftW * 0.34]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.10, leftExtH, 0.16), this.darkBronzeMat);
      m.position.set(leftX + mx, leftExtH * 0.5, leftZ + leftD * 0.5 - 0.05);
      crownGroup.add(m);
    }

    const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.45, leftExtH + 1.2, leftD + 0.4), this.copperMat);
    cheek.position.set(leftX + leftW * 0.5 + 0.18, (leftExtH + 1.2) * 0.5, leftZ);
    crownGroup.add(cheek);

    const leftCapCollar = new THREE.Mesh(new THREE.BoxGeometry(leftW + 0.34, 0.24, leftD + 0.34), this.bronzeMat);
    leftCapCollar.position.set(leftX, leftExtH + 0.12, leftZ);
    crownGroup.add(leftCapCollar);

    // Sculpted asymmetric cantilevered folded copper blade roof (matching Burj Al Waha architectural silhouette)
    const bladeShape = new THREE.Shape();
    bladeShape.moveTo(-leftW * 0.78, 1.56);
    bladeShape.lineTo(0.08, 0.72);
    bladeShape.lineTo(leftW * 0.80, 1.24);
    bladeShape.lineTo(leftW * 0.76, 0.94);
    bladeShape.lineTo(0.08, 0.40);
    bladeShape.lineTo(-leftW * 0.72, 1.18);
    bladeShape.closePath();
    const bladeDepth = leftD + 2.6;
    const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
      depth: bladeDepth, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 2
    });
    const copperBlade = new THREE.Mesh(bladeGeo, this.copperMat);
    copperBlade.position.set(leftX, leftExtH + 0.06, leftZ - bladeDepth * 0.5 + 0.35);
    copperBlade.rotation.x = -0.045;
    copperBlade.castShadow = true;
    crownGroup.add(copperBlade);

    // Subtle warm bronze architectural soffit fascia + recessed under-blade shadow reveal
    const soffitPlate = new THREE.Mesh(
      new THREE.BoxGeometry(leftW * 1.18, 0.14, leftD + 1.4),
      this.darkBronzeMat
    );
    soffitPlate.position.set(leftX + 0.06, leftExtH + 0.34, leftZ + 0.18);
    crownGroup.add(soffitPlate);

    const avMat = new THREE.MeshBasicMaterial({ color: 0xFF3B28 });
    [-4.4, 4.4].forEach((az) => {
      const av = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 8), avMat);
      av.position.set(leftX - leftW * 0.72, leftExtH + 1.72, leftZ + az);
      crownGroup.add(av);
    });
    this.beacons.push(avMat);

    // =========================================================================
    // 5. 3D VORONOI FRACTURE ARCHITECTURAL CLADDING SHARDS (GPU INSTANCED!)
    // In 'voronoi' mode, outer faceted bronze/travertine Voronoi cells fracture
    // smoothly outward along cell normals with glowing copper fracture seams!
    // =========================================================================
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

  _buildVoronoiFractureShards(rightX, rightZ, rightW, rightD, leftX, leftZ, leftW, leftD) {
    const rng = seededRng(202699);
    // Sleek, thin asymmetric faceted Voronoi architectural bronze/travertine facade panels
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
      envMapIntensity: 2.25
    });

    const count = IS_MOBILE ? 160 : 280;
    const instMesh = new THREE.InstancedMesh(shardGeo, shardMat, count);
    instMesh.castShadow = false;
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
        dist: 2.2 + rng() * 5.6,
        rotX: (rng() - 0.5) * 0.85,
        rotY: Math.atan2(nx, nz),
        rotZ: (rng() - 0.5) * 0.65,
        sx: 0.58 + rng() * 0.72,
        sy: 0.75 + rng() * 1.15,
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
      this.clipPlane.constant = y;
      this.requestShadowUpdate();
    }
  }

  setArchMode(mode) {
    if (this.archMode === mode) return;
    this.archMode = mode;
    this._buildTowerMassing();
  }

  // =========================================================================
  // 3D PROXIMITY ARCS (Glowing distance ribbons to Dubai landmarks)
  // =========================================================================
  _buildProximityArcs() {
    this.arcsGroup = new THREE.Group();
    this.arcsGroup.visible = false;
    this.scene.add(this.arcsGroup);
    this.arcSpecs = [
      { id: 'downtown', label: 'Burj Khalifa · 12 min', end: new THREE.Vector3(58, 12, -165), peak: 62, color: 0x68A0FF },
      { id: 'mall',     label: 'Dubai Hills Mall · 4 min', end: new THREE.Vector3(-92, 6, -42), peak: 34, color: 0xEFC89E },
      { id: 'palm',     label: 'Palm Jumeirah · 18 min', end: new THREE.Vector3(-148, 8, 56), peak: 48, color: 0x38BDF8 },
      { id: 'airport',  label: 'DXB Airport · 22 min', end: new THREE.Vector3(145, 10, -78), peak: 52, color: 0xF5B562 }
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
      const pin = new THREE.Mesh(
        new THREE.SphereGeometry(1.15, 12, 10),
        new THREE.MeshBasicMaterial({ color: sp.color })
      );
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
    return this.arcSpecs.map(sp => {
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

  // =========================================================================
  // TRUE ASTRONOMICAL DUBAI SOLAR SIMULATOR (Latitude 25.2°N, Month 1..12, Hour 5..21)
  // =========================================================================
  setSolarDateTime(month = 6, hour = 17.4) {
    const lat = THREE.MathUtils.degToRad(25.2);
    const dayOfYear = Math.round((Math.max(1, Math.min(12, month)) - 0.5) * 30.4);
    const decl = THREE.MathUtils.degToRad(23.44 * Math.sin((2 * Math.PI * (dayOfYear - 81)) / 365));
    const ha = THREE.MathUtils.degToRad((hour - 12) * 15);
    const sinAlt = Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(ha);
    const alt = Math.asin(THREE.MathUtils.clamp(sinAlt, -1, 1));
    const cosAz = (Math.sin(decl) - Math.sin(alt) * Math.sin(lat)) / (Math.max(0.001, Math.cos(alt) * Math.cos(lat)));
    let az = Math.acos(THREE.MathUtils.clamp(cosAz, -1, 1));
    if (hour > 12) az = 2 * Math.PI - az;

    // Map solar altitude into timeNorm (dawn ~0.04, noon ~0.38, sunset ~0.72, night ~0.95)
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
      this.sunLight.position.copy(this.sunDir).multiplyScalar(118);
      this.requestShadowUpdate();
    }
    return { ...this._solarCustom, timeNorm: norm };
  }

  // =========================================================================
  // LIVE STACKING PLAN OVERLAY (Color-codes every floor by real availability!)
  // =========================================================================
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
    this.floorRecords.forEach(rec => { rec.stateTag = 'dirty'; });
  }

  setUnitFilter(filter) {
    this.unitFilter = filter;
    this.floorRecords.forEach(rec => { rec.stateTag = 'dirty'; });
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
        this.atmosParticleMat.uniforms.uOpacity.value = 0.62;
        this._triggerFractalLightning(1);
        this.nextLightningTime = 1.8;
      } else {
        this.atmosParticleMat.uniforms.uMode.value = 1.0;
        this.atmosParticleMat.uniforms.uColor.value.setHex(0xFFE4B8);
        this.atmosParticleMat.uniforms.uOpacity.value = 0.34;
        this.lightningFlash = 0;
        this.lightningAge = 0;
      }
    }
    this.setTimeOfDay(this.timeNorm);
  }

  setTimeOfDay(norm) {
    this.timeNorm = Math.max(0, Math.min(1, norm));
    this.skyMat.uniforms.uTimeNorm.value = this.timeNorm;
    this.oceanMat.uniforms.uTimeNorm.value = this.timeNorm;
    this.poolCausticsMat.uniforms.uTimeNorm.value = this.timeNorm;
    if (this.cloudMats) {
      this.cloudMats.forEach((m) => { m.uniforms.uTimeNorm.value = this.timeNorm; });
    }

    // Lazy-fetch matching HDRI environment for crisp day / golden dusk / night reflections!
    const envKey = this.timeNorm > 0.80 ? 'night' : (this.timeNorm < 0.44 ? 'day' : 'dusk');
    this.scene.environment = this._getEnvMap(envKey);

    const sunAz = (0.22 - this.timeNorm * 1.12) * Math.PI;
    const sunEl = Math.sin((1.0 - Math.min(0.95, this.timeNorm)) * Math.PI * 0.88) * 0.56 - (this.timeNorm > 0.84 ? 0.14 : 0.0);
    this.sunDir.set(
      Math.cos(sunAz) * Math.cos(Math.max(0.06, sunEl)),
      Math.max(-0.08, sunEl),
      Math.sin(sunAz) * Math.cos(Math.max(0.06, sunEl))
    ).normalize();

    this.skyMat.uniforms.uSunDir.value.copy(this.sunDir);
    this.oceanMat.uniforms.uSunDir.value.copy(this.sunDir);
    if (this.cloudMats) {
      this.cloudMats.forEach((m) => { m.uniforms.uSunDir.value.copy(this.sunDir); });
    }
    this.sunLight.position.copy(this.sunDir).multiplyScalar(118);
    this.requestShadowUpdate();

    const sunsetW = THREE.MathUtils.smoothstep(this.timeNorm, 0.42, 0.72) * (1 - THREE.MathUtils.smoothstep(this.timeNorm, 0.76, 0.94));
    const nightW = THREE.MathUtils.smoothstep(this.timeNorm, 0.76, 0.96);

    const dayCol = new THREE.Color(0xFFF8EE);
    const sunsetCol = new THREE.Color(0xFFC98B);
    const nightCol = new THREE.Color(0x4563A8);
    this.sunLight.color.copy(dayCol).lerp(sunsetCol, sunsetW).lerp(nightCol, nightW);
    this.sunLight.intensity = THREE.MathUtils.lerp(2.85, 0.36, nightW) * (this.weather === 'rain' ? 0.48 : 1.0);
    this.hemiLight.intensity = THREE.MathUtils.lerp(0.96, 0.36, nightW);
    this.renderer.toneMappingExposure = THREE.MathUtils.lerp(1.00, 1.08, nightW);

    const fogDay = new THREE.Color(0xA8C0DC);
    const fogSunset = new THREE.Color(0x88757E);
    const fogNight = new THREE.Color(0x0B1328);
    this.scene.fog.color.copy(fogDay).lerp(fogSunset, sunsetW).lerp(fogNight, nightW);
    this.scene.fog.density = THREE.MathUtils.lerp(0.00155, 0.00188, Math.max(sunsetW, nightW));

    if (this.sunShaftMat) {
      this.sunShaftMat.uniforms.uOpacity.value = THREE.MathUtils.lerp(0.14, 0.0, nightW) * (this.weather === 'rain' ? 0.0 : 1.0);
      this.sunShaftMat.uniforms.uColor.value.copy(dayCol).lerp(new THREE.Color(0xFFB460), sunsetW);
    }

    const cycloTint = new THREE.Color(0xECE5DC)
      .lerp(new THREE.Color(0xE0BEAA), sunsetW * 0.25)
      .lerp(new THREE.Color(0x324062), nightW * 0.72);
    if (this.horizonRingMat) this.horizonRingMat.color.copy(cycloTint);

    const duskFactor = Math.max(sunsetW * 0.78, nightW);
    this.bloomPass.strength = THREE.MathUtils.lerp(0.08, 0.20, duskFactor);
    this.podiumGlow.intensity = THREE.MathUtils.lerp(1.8, 5.2, duskFactor);
    if (this.fountainGlow) this.fountainGlow.intensity = THREE.MathUtils.lerp(0.5, 2.6, duskFactor);
    this.crownGlow.intensity = THREE.MathUtils.lerp(1.0, 3.2, nightW);
    if (this.podiumScreenGlowMat) this.podiumScreenGlowMat.emissiveIntensity = THREE.MathUtils.lerp(0.12, 0.56, duskFactor);
    if (this.lobbyGlassMat) this.lobbyGlassMat.emissiveIntensity = THREE.MathUtils.lerp(0.32, 1.12, duskFactor);

    // Update shared floor glass pool intensities cleanly (only 4 materials!)
    if (this.floorGlassPool && this.archMode !== 'xray') {
      const baseGlow = 0.16 + sunsetW * 0.58 + nightW * 1.24;
      const offsets = [-0.08, 0.02, 0.12, -0.02];
      this.floorGlassPool.forEach((mat, i) => {
        mat.emissiveIntensity = Math.max(0.08, baseGlow + offsets[i]);
      });
      this.selectedGlassMat.emissiveIntensity = baseGlow + 0.36;
      this.hoverGlassMat.emissiveIntensity = Math.max(1.45, baseGlow + 0.95);
      this.filterGlassMat.emissiveIntensity = baseGlow + 0.65;
    }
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
    if (preset === 'cityview') {
      this.targetAzimuth = 1.05;
      this.targetPolar = 1.24;
      this.targetRadius = 112;
      this.targetLookY = 18;
      this.targetLookOffset.set(0, 0, 0);
    } else if (preset === 'podium') {
      this.targetAzimuth = 1.38;
      this.targetPolar = 1.44;
      this.targetRadius = 38;
      this.targetLookY = 4.2;
      this.targetLookOffset.set(0, 0, 12);
    } else if (preset === 'loggia') {
      this.targetAzimuth = 0.92;
      this.targetPolar = 1.36;
      this.targetRadius = 42;
      this.targetLookY = this.podiumH + 17 * this.floorH;
      this.targetLookOffset.set(2, 0, 0);
    } else if (preset === 'crown') {
      this.targetAzimuth = 1.32;
      this.targetPolar = 1.18;
      this.targetRadius = 36;
      this.targetLookY = this.podiumH + 38 * this.floorH;
      this.targetLookOffset.set(-1, 0, 0);
    }
  }

  flyToFloor(floorNum, onArrive) {
    const fl = Math.max(1, Math.min(this.totalFloors, Math.round(floorNum)));
    this.selectedFloor = fl;
    this.autoOrbit = false;
    const rec = this.floorRecords[fl - 1];
    if (rec) {
      this.targetLookY = rec.yCenter;
      this.targetRadius = 14;
      this.targetPolar = 1.42;
      this.setCameraFov(46);
    }
    if (onArrive) setTimeout(onArrive, 420);
  }

  getProjectedCallouts() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const pts = [
      { id: 'crown', preset: 'crown', label: 'FOLDED COPPER CROWN', v: new THREE.Vector3(-4.6, this.crownY, 1.3) },
      { id: 'loggia', preset: 'loggia', label: 'PLANTED SKY TERRACE', v: new THREE.Vector3(8.5, this.podiumH + 22 * this.floorH, 3.8) },
      { id: 'podium', preset: 'podium', label: 'TRAVERTINE ARRIVAL PODIUM', v: new THREE.Vector3(0, 2.8, 12.2) }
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
      if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2) {
        const [p1, p2] = [...pointers.values()];
        const d = Math.hypot(p1.x - p2.x, p1.y - p2.y);
        if (pinchDist > 0) {
          this.targetRadius = Math.max(18, Math.min(130, this.targetRadius * (pinchDist / Math.max(1, d))));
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
        this.targetPolar = Math.max(0.45, Math.min(1.52, this.targetPolar - dy * 0.0042));
        if (this.callbacks.onManualOrbit) this.callbacks.onManualOrbit();
      } else {
        this._raycastFloor(e.clientX, e.clientY);
      }
    });

    const endPtr = (e) => {
      pointers.delete(e.pointerId);
      if (!dragging) return;
      dragging = false;
      if (moved < 8) {
        const fl = this._raycastFloor(e.clientX, e.clientY, true);
        if (fl && this.callbacks.onFloorClick) this.callbacks.onFloorClick(fl);
      }
    };
    window.addEventListener('pointerup', endPtr);
    window.addEventListener('pointercancel', endPtr);

    el.addEventListener('wheel', (e) => {
      if (!e.ctrlKey && this.container.id === 'webgl') return;
      e.preventDefault();
      this.targetRadius = Math.max(18, Math.min(130, this.targetRadius * (1 + Math.sign(e.deltaY) * 0.08)));
    }, { passive: false });

    el.addEventListener('pointerleave', () => {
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
    this.targetRadius = portrait ? 122 : 96;
    this.targetPolar = 1.43;
    this.targetLookY = portrait ? 22.0 : 23.8;
    this.targetLookOffset.set(0, 0, 0);
    this.targetFov = portrait ? 45 : 38;
  }

  setQualityMode(mode) {
    const smooth = mode === 'smooth';
    this.qualityMode = smooth ? 'smooth' : 'ultra';
    const baseDpr = Math.min(window.devicePixelRatio || 1, IS_MOBILE ? 1.15 : 1.45);
    this.dpr = smooth ? Math.min(window.devicePixelRatio || 1, 1.0) : baseDpr;
    if (this.bloomPass) this.bloomPass.enabled = !smooth;
    if (this.oceanMat && this.oceanMat.uniforms.uHasReflect) {
      this.oceanMat.uniforms.uHasReflect.value = smooth ? 0.0 : 1.0;
    }
    if (this.poolCausticsMat && this.poolCausticsMat.uniforms.uHasReflect) {
      this.poolCausticsMat.uniforms.uHasReflect.value = smooth ? 0.0 : 1.0;
    }
    if (this.vfbPass && this.vfbPass.uniforms.uGlare) {
      this.vfbPass.uniforms.uGlare.value = smooth ? 0.08 : 0.16;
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
    if (aspect < 0.85 && this.targetFov < 44) this.targetFov = 45;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.composer && this.composer.setPixelRatio) this.composer.setPixelRatio(this.dpr);
    this.composer.setSize(w, h);
    if (this.vfbPass) this.vfbPass.uniforms.uResolution.value = [w * this.dpr, h * this.dpr];
  }

  update(dt, elapsed, floorStatusFn) {
    if (!this.active) return;

    if (this.autoOrbit && this.hoveredFloor === null) {
      this.targetAzimuth += dt * (this.orbitSpeed ?? 0.10);
    }

    const damp = 1 - Math.exp(-dt * 5.6);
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
      Math.max(2.6, this.lookY + Math.cos(this.polar) * this.radius * 0.78),
      Math.sin(this.azimuth) * sinP * this.radius + this.lookOffset.z
    );
    this.camera.lookAt(this.lookOffset.x, this.lookY, this.lookOffset.z);

    this.skyMat.uniforms.uTime.value = elapsed;
    this.oceanMat.uniforms.uTime.value = elapsed;
    this.oceanMat.uniforms.uCameraPos.value.copy(this.camera.position);
    this.poolCausticsMat.uniforms.uTime.value = elapsed;
    if (this.sunShaftMat) this.sunShaftMat.uniforms.uTime.value = elapsed;

    // 1. Update GPU Particles (Fountain Ballistic Spray + Dusk Motes / Storm Rain)
    if (this.fountainParticleMat) this.fountainParticleMat.uniforms.uTime.value = elapsed;
    if (this.atmosParticleMat) this.atmosParticleMat.uniforms.uTime.value = elapsed;

    // 2. Update Fractal Lightning & Volumetric Storm Cloud Illumination (realistic double-flicker restrike!)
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
      // Primary blazing discharge (0..0.18s) + secondary restrike peak (0.24..0.44s) + ionized plasma decay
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

    // 3. Update Exterior Podium Tensile Cloth Canopies (throttled to every 2nd frame for smooth 60 FPS)
    this._clothFrame++;
    if (this.podiumCloths && this.podiumCloths.length && (this._clothFrame % 2 === 0)) {
      const windAmp = this.weather === 'rain' ? 0.24 : 0.095;
      const windFreq = this.weather === 'rain' ? 4.8 : 2.3;
      for (let ci = 0; ci < this.podiumCloths.length; ci++) {
        const c = this.podiumCloths[ci];
        const pos = c.geo.attributes.position;
        const bp = c.basePos;
        for (let vi = 0; vi < pos.count; vi++) {
          const bx = bp[vi * 3], by = bp[vi * 3 + 1], bz = bp[vi * 3 + 2];
          // Pin all 4 corners smoothly (0 displacement at corners, full billow in sail center!)
          const wx = Math.max(0, 1 - Math.pow(bx / 2.2, 2));
          const wz = Math.max(0, 1 - Math.pow(bz / 1.8, 2));
          const pinMask = wx * wz;
          const wave = Math.sin(bx * 1.55 + elapsed * windFreq + c.phase) * Math.cos(bz * 1.35 - elapsed * (windFreq * 0.78)) * windAmp;
          const sag = -0.14 * pinMask;
          pos.setY(vi, by + sag + wave * pinMask);
        }
        pos.needsUpdate = true;
        c.geo.computeVertexNormals();
      }
    }

    // 3b. Animate 3D Proximity Arc light pulses
    if (this.arcsGroup && this.arcsGroup.visible && this.arcPulses) {
      for (let i = 0; i < this.arcPulses.length; i++) {
        const ap = this.arcPulses[i];
        const t = (elapsed * 0.28 + ap.phase) % 1;
        ap.curve.getPoint(t, ap.mesh.position);
      }
    }

    // 4. Update 3D Voronoi Fracture Architectural Shards (smooth peel-away + hover drift!)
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

    // Update 3D volumetric cloud billboarding & subtle breeze drift
    if (this.cloudMats) {
      for (let i = 0; i < this.cloudMats.length; i++) {
        this.cloudMats[i].uniforms.uTime.value = elapsed;
        this.cloudMats[i].uniforms.uCameraPos.value.copy(this.camera.position);
      }
      for (let i = 0; i < this.cloudMeshes.length; i++) {
        const c = this.cloudMeshes[i];
        if (!c.mesh.visible) continue;
        c.mesh.quaternion.copy(this.camera.quaternion);
        if (!c.isCorridor) {
          c.mesh.position.x = c.baseX + Math.sin(elapsed * 0.04 * c.driftSpeed + i) * 8.0;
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
      fj.mesh.scale.y = 0.86 + Math.sin(elapsed * 4.4 + fj.phase) * 0.14;
    }

    const bp = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(elapsed * 2.4), 4);
    for (let i = 0; i < this.beacons.length; i++) {
      this.beacons[i].color.setRGB(bp, 0.15 * bp, 0.10 * bp);
    }

    const camDirX = Math.cos(this.azimuth);
    const camDirZ = Math.sin(this.azimuth);

    for (let i = 0; i < this.floorRecords.length; i++) {
      const rec = this.floorRecords[i];
      const isHov = this.hoveredFloor === rec.fl;
      const isSel = !this.hoveredFloor && this.selectedFloor === rec.fl;

      const targetPull = isHov ? 0.52 : (isSel ? 0.12 : 0);
      rec.pullOffset += (targetPull - rec.pullOffset) * (1 - Math.exp(-dt * 11));
      rec.group.position.x = camDirX * rec.pullOffset;
      rec.group.position.z = camDirZ * rec.pullOffset;

      if (this.archMode !== 'xray') {
        const st = floorStatusFn ? floorStatusFn(rec.fl) : (this._stackingStatusFn ? this._stackingStatusFn(rec.fl) : 'AVAILABLE');
        let nextTag = 'base';
        if (isHov) nextTag = 'hover';
        else if (this.stackingPlanOn && this._stackMats) nextTag = 'stack:' + st;
        else if (this.unitFilter !== 'ALL' && st === this.unitFilter) nextTag = 'filter';
        else if (isSel) nextTag = 'selected';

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

    // Re-bake static shadow map ONLY when marked dirty (saves huge GPU cost every frame!)
    if (this._shadowDirty && elapsed - this._lastShadowTime > 0.08) {
      this.renderer.shadowMap.needsUpdate = true;
      this._shadowDirty = false;
      this._lastShadowTime = elapsed;
    }

    // Render Real-Time Planar Reflection pass for Golf Lake & Arrival Fountain
    this._renderPlanarReflection();

    if (this.vfbPass) this.vfbPass.uniforms.uTime.value = elapsed;
    this.composer.render();
  }
}
