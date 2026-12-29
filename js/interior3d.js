// ============================================================================
// DESIGN VIEW — FULL FIRST-PERSON 3D WALKABLE CORONA-PBR PENTHOUSE ENGINE
// Seamless 5-Room Walkable Residence (Reception, Chef's Kitchen, Sky Terrace,
// Monolithic Spa, & 4K Home Cinema) with Native WebGL2 4x MSAA, Real Interior
// CubeCamera Reflections, Manhattan & Empire State Building Dusk Horizon Panorama,
// & Warm Bronze / Champagne / Travertine / Oak Finishes.
// ============================================================================

import * as THREE from 'three';
import { buildGarden } from './sky-garden.js';
import { createComposer, setSamples, ultraPixelRatio, balanceFrames, savedQuality } from './scene-pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';

import {
  CORONA_HDR_PRETONEMAP_SHADER,
  CORONA_VFB_SHADER,
  SUN_SHAFT_VERTEX_SHADER,
  SUN_SHAFT_FRAGMENT_SHADER,
  FIRE_FLAME_VERTEX_SHADER,
  FIRE_FLAME_FRAGMENT_SHADER,
  GPU_PARTICLE_VERTEX_SHADER,
  GPU_PARTICLE_FRAGMENT_SHADER
} from './shaders.js';
import {
  createInteriorCoronaHDRI,
  deriveCoronaPBRMaps,
  createVenetianPlasterMaps,
  createBoucleFabricMaps,
  createSlubLinenMaps,
  createVelvetNubuckMaps,
  createPebbledLeatherMaps,
  createBrushedMetalMicroMaps,
  createCeramicStonewareMaps,
  createNeroMarbleMaps,
  createWovenRugMaps,
  createFlutedWoodMaps,
  createStoneMicroNormalMap,
  createSoftShadowDecalTexture,
  createLinenWeaveNormalMap,
  createOliveFoliageClusterTexture
} from './pbr-textures.js';

function makeRoundedSlabGeo(w, d, thickness, radius, bevel = 0.03) {
  const s = new THREE.Shape();
  const hw = w * 0.5, hd = d * 0.5, cr = Math.min(radius, hw - 0.02, hd - 0.02);
  s.moveTo(-hw + cr, -hd);
  s.lineTo(hw - cr, -hd);
  s.absarc(hw - cr, -hd + cr, cr, -Math.PI / 2, 0, false);
  s.lineTo(hw, hd - cr);
  s.absarc(hw - cr, hd - cr, cr, 0, Math.PI / 2, false);
  s.lineTo(-hw + cr, hd);
  s.absarc(-hw + cr, hd - cr, cr, Math.PI / 2, Math.PI, false);
  s.lineTo(-hw, -hd + cr);
  s.absarc(-hw + cr, -hd + cr, cr, Math.PI, Math.PI * 1.5, false);
  const g = new THREE.ExtrudeGeometry(s, {
    depth: Math.max(0.01, thickness - bevel * 2),
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 4,
    curveSegments: 10
  });
  g.rotateX(-Math.PI / 2);
  g.translate(0, bevel, 0);
  return g;
}

export class WalkablePenthouseEngine {
  constructor(container, callbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;
    this.active = false;
    this.eyeHeight = 1.64;
    this.seated = false;
    this.inBed = false;
    this.sleeping = false;
    this.stepDistance = 0;
    this.tvOn = false;
    this.walkGoal = null;

    // Player First-Person Position & Smooth Walk/Look Targets
    // Floorplan coordinates (in meters):
    //   Reception:   x [-6.2 .. +1.2], z [-3.6 .. +3.8]
    //   Kitchen:     x [+1.2 .. +8.4], z [-3.6 .. +3.8]
    //   Sky Terrace: x [-6.2 .. +8.4], z [-7.2 .. -3.6] (through sliding glass at z = -3.6!)
    //   Cinema:      x [-6.2 .. +1.0], z [+3.8 .. +9.2] (through doorway at x = -2.4, z = +3.8)
    //   Spa Suite:   x [+1.4 .. +8.4], z [+3.8 .. +9.2] (through doorway at x = +4.8, z = +3.8)
    this.pos = new THREE.Vector3(-2.2, this.eyeHeight, 1.4);
    this.targetPos = this.pos.clone();
    this.yaw = 0.15;        // 0 = looking -Z (toward Oceanfront Glass & Sky Terrace)
    this.targetYaw = 0.15;
    this.pitch = -0.03;
    this.targetPitch = -0.03;

    this.keys = { w: false, a: false, s: false, d: false, up: false, down: false, left: false, right: false, shift: false };
    this.joyVec = { x: 0, y: 0 }; // Mobile / On-Screen Walk Pad

    // Master Interactive States
    this.timeNorm = 0.72;
    this.mainLightsOn = true;
    this.coveLedsOn = true;
    this.curtainsClosed = false;
    this.curtainProgress = 0;
    this.balconyDoorsOpen = false;
    this.balconyProgress = 0;
    this.fireplaceOn = true;
    this.terraceFireOn = true;
    this.cinemaPlaying = false;
    this.materialIdx = 0;

    // Individual Walk-By Appliance & Fixture States
    this.faucets = {
      kitchen: false,
      spaLeft: false,
      spaRight: false,
      shower: false
    };
    this.fridgeOpen = false;
    this.fridgeAnim = 0;
    this.ovenOn = false;
    this.ovenDoorOpen = false;
    this.ovenAnim = 0;
    this.cooktopOn = false;
    this.cabinets = {
      u1: false, u2: false, u3: false, u4: false,
      pantry: false,
      d1: false, d2: false,
      spaDrawer: false
    };
    this.cabAnims = { u1: 0, u2: 0, u3: 0, u4: 0, pantry: 0, d1: 0, d2: 0, spaDrawer: 0 };

    this.interactables = []; // { id, label, actionLabel, meshList, worldPos, triggerDistance, onInteract }
    this.hoveredInteractable = null;
    this.nearbyInteractable = null;

    this.mainLightList = [];
    this.coveMatList = [];
    this.coveLightList = [];
    this.colliders = []; // 2D AABB boxes { minX, maxX, minZ, maxZ, blockingFn? }
    this._shadowDirty = true;
    this._lastShadowTime = 0;
    this._tmpLookDir = new THREE.Vector3();
    this._tmpToObj = new THREE.Vector3();
    this._lastPromptSig = '';
    this._lastRadarSig = '';

    this._texPromises = [];
    this._initThree();
    this._loadCoronaMaterials();
    this._buildExteriorCoronaPanorama();
    this.texturesReady = Promise.race([
      Promise.all(this._texPromises),
      new Promise((resolve) => setTimeout(resolve, 6500))
    ]);
    this._buildArchitectureShell();
    this._buildReceptionFurniture();
    this._buildInteractiveChefKitchen();
    this._buildSkyTerrace();
    this._buildMonolithicSpa();
    this._buildMasterBedroom();
    this._buildPrivateHomeCinema();
    this._buildLivingTV();
    this._buildVolumetricSunbeams();
    this._buildFloorWalkCursor();
    this._allInteractMeshes = [];
    this.interactables.forEach((it) => this._allInteractMeshes.push(...it.meshes));
    this._batchFixtures();
    this._captureInteriorCubeReflections();
    this._bindEvents();
  }

  // Keep the original indexed geometry, normals, UVs and shared materials.
  // Only stationary siblings can be combined. Pivots still move as whole units.
  _batchFixtures() {
    const reserved = new Set([...Object.values(this), ...this._allInteractMeshes,
      ...this.floorMeshes]);
    const groups = new Map();
    this.scene.traverse(m => {
      if (!m.isMesh || !m.visible || m.children.length || m.isInstancedMesh || m.isSkinnedMesh ||
          reserved.has(m) || m.renderOrder || m.material.transparent ||
          Array.isArray(m.material) || m.material.isShaderMaterial ||
          !m.geometry.index || Object.keys(m.geometry.attributes).sort().join() !== 'normal,position,uv') return;
      const key = [m.parent.id,m.material.id,m.castShadow,m.receiveShadow].join('/');
      if (!groups.has(key)) groups.set(key,[]);
      groups.get(key).push(m);
    });
    for (const list of groups.values()) {
      if (list.length < 4) continue;
      const first = list[0], parent = first.parent;
      const geo = new THREE.BufferGeometry();
      const count = list.reduce((n,m) => n+m.geometry.attributes.position.count,0);
      for (const [key,size] of [['position',3],['normal',3],['uv',2]]) {
        geo.setAttribute(key,new THREE.BufferAttribute(new Float32Array(count*size),size));
      }
      const indices = [];
      let offset = 0;
      for (const m of list) {
        m.updateMatrix();
        const data = m.geometry.clone().applyMatrix4(m.matrix);
        for (const [key,attr] of Object.entries(geo.attributes)) {
          attr.array.set(data.attributes[key].array,offset*attr.itemSize);
        }
        for (const i of data.index.array) indices.push(i+offset);
        offset += data.attributes.position.count;
        parent.remove(m);
        data.dispose();
      }
      geo.setIndex(indices);
      const batch = new THREE.Mesh(geo,first.material);
      batch.castShadow = first.castShadow;
      batch.receiveShadow = first.receiveShadow;
      parent.add(batch);
    }
  }

  requestShadowUpdate() {
    this._shadowDirty = true;
  }

  _captureInteriorCubeReflections() {
    this.envMaps = this.envMaps || {};
    const key = this.timeNorm > 0.80 ? 'night' : (this.timeNorm < 0.44 ? 'day' : 'dusk');
    if (!this.envMaps[key]) {
      const tMap = { day: 0.22, dusk: 0.72, night: 0.95 };
      this.envMaps[key] = createInteriorCoronaHDRI(this.renderer, tMap[key]);
    }
    this.envTex = this.envMaps[key];
    this.scene.environment = this.envTex;
  }

  // Crisp 1-pass planar mirror (zero clippingPlanes shader recompiles!) + lightweight 128px cube envMap fallback.
  // Strictly deferred until spa entry, split across 2 frames so entering the spa NEVER hitches, and refreshes on light/time/finish changes!
  _refreshSpaMirror() {
    if (!this.spaMirrorMesh) return;
    const stateSig = `${this.timeNorm.toFixed(2)}|${this.mainLightsOn}|${this.coveLedsOn}|${this.materialIdx}|${this.faucets.spaLeft}|${this.faucets.spaRight}|${this.faucets.shower}`;
    const needsCube = this._mirrorEnvironment !== this.envTex || this._mirrorStateSig !== stateSig;
    if (needsCube) this._spaPlanarDirty = true;

    // 1. Crisp 1-pass true planar mirror reflection (hides only the 4 rear-wall meshes -> ZERO shader recompiles!)
    if (!this._mirrorPlanarRT) {
      this._mirrorPlanarRT = new THREE.WebGLRenderTarget(512, 256, {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        type: THREE.HalfFloatType,
        depthBuffer: true
      });
      this._mirrorPlanarCam = new THREE.PerspectiveCamera();
      this._mirrorMatrix = new THREE.Matrix4();
      this._mirrorBias = new THREE.Matrix4().set(
        0.5, 0.0, 0.0, 0.5,
        0.0, 0.5, 0.0, 0.5,
        0.0, 0.0, 0.5, 0.5,
        0.0, 0.0, 0.0, 1.0
      );
      this._mirrorLastCam = new THREE.Vector3(999, 999, 999);
      this._mirrorLastRot = new THREE.Vector2(999, 999);
      this._mirrorLookTmp = new THREE.Vector3();
      this._mirrorFrame = 0;
    }

    this._mirrorFrame++;
    const moved =
      this._mirrorLastCam.distanceToSquared(this.camera.position) > 0.0004 ||
      Math.abs(this._mirrorLastRot.x - this.yaw) > 0.003 ||
      Math.abs(this._mirrorLastRot.y - this.pitch) > 0.003;
    if (this._spaPlanarDirty || (moved && (this._mirrorFrame % 2 === 0 || this._mirrorFrame <= 2))) {
      this._mirrorLastCam.copy(this.camera.position);
      this._mirrorLastRot.set(this.yaw, this.pitch);
      this._spaPlanarDirty = false;

      const mirrorZ = 8.94;
      const cam = this.camera;
      const mCam = this._mirrorPlanarCam;
      mCam.fov = cam.fov;
      mCam.aspect = cam.aspect;
      mCam.near = cam.near;
      mCam.far = cam.far;
      mCam.updateProjectionMatrix();

      mCam.position.set(cam.position.x, cam.position.y, 2 * mirrorZ - cam.position.z);
      cam.getWorldDirection(this._mirrorLookTmp);
      const tx = cam.position.x + this._mirrorLookTmp.x;
      const ty = cam.position.y + this._mirrorLookTmp.y;
      const tz = 2 * mirrorZ - (cam.position.z + this._mirrorLookTmp.z);
      mCam.up.set(0, 1, 0);
      mCam.lookAt(tx, ty, tz);
      mCam.updateMatrixWorld();

      this._mirrorMatrix.copy(this._mirrorBias);
      this._mirrorMatrix.multiply(mCam.projectionMatrix);
      this._mirrorMatrix.multiply(mCam.matrixWorldInverse);

      if (this._spaMirrorUniforms) {
        this._spaMirrorUniforms.uMirrorTex.value = this._mirrorPlanarRT.texture;
        this._spaMirrorUniforms.uMirrorMatrix.value.copy(this._mirrorMatrix);
        this._spaMirrorUniforms.uHasMirror.value = 1.0;
      }

      const prevRT = this.renderer.getRenderTarget();
      const prevTM = this.renderer.toneMapping;
      const prevShadow = this.renderer.shadowMap.enabled;
      const hideBack = [this.spaMirrorMesh, this.spaMirrorFrame, this.spaMirrorHalo, this.spaWalnutWall].filter(Boolean);
      hideBack.forEach((m) => { m.visible = false; });
      this.renderer.shadowMap.enabled = false;
      this.renderer.toneMapping = THREE.NoToneMapping;
      this.renderer.setRenderTarget(this._mirrorPlanarRT);
      this.renderer.clear();
      try {
        this.renderer.render(this.scene, mCam);
      } finally {
        this.renderer.setRenderTarget(prevRT);
        this.renderer.toneMapping = prevTM;
        this.renderer.shadowMap.enabled = prevShadow;
        hideBack.forEach((m) => { m.visible = true; });
      }
      // Defer 6-face cube fallback to the next frame so initial spa entry stays < 15ms!
      if (needsCube && this._mirrorFrame === 1) return;
    }

    // 2. Lightweight 128px mipmapped cube capture for physical clearcoat/envMap reflections (deferred 1 frame after entry)
    if (needsCube) {
      if (!this._mirrorCubeRT) {
        this._mirrorCubeRT = new THREE.WebGLCubeRenderTarget(128, {
          generateMipmaps: true,
          minFilter: THREE.LinearMipmapLinearFilter,
          magFilter: THREE.LinearFilter,
          type: THREE.UnsignedByteType
        });
        this._mirrorCubeCam = new THREE.CubeCamera(0.15, 24, this._mirrorCubeRT);
      }
      const prevShadow = this.renderer.shadowMap.enabled;
      this.spaMirrorMesh.visible = false;
      this.renderer.shadowMap.enabled = false;
      this._mirrorCubeCam.position.set(4.3, 1.78, 8.82);
      try {
        this._mirrorCubeCam.update(this.renderer, this.scene);
      } finally {
        this.renderer.shadowMap.enabled = prevShadow;
        this.spaMirrorMesh.visible = true;
      }
      this._mirrorEnvironment = this.envTex;
      this._mirrorStateSig = stateSig;
      if (this.spaMirrorMesh.material && 'envMap' in this.spaMirrorMesh.material) {
        this.spaMirrorMesh.material.envMap = this._mirrorCubeRT.texture;
        this.spaMirrorMesh.material.needsUpdate = true;
      }
    }
  }

  _initThree() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const isMob = typeof matchMedia !== 'undefined' && (matchMedia('(pointer:coarse)').matches || window.innerWidth < 820);

    this.scene = new THREE.Scene();
    const initAspect = w / Math.max(1, h);
    const initFov = initAspect < 0.85 ? THREE.MathUtils.clamp(76 - initAspect * 18, 60, 74) : 56;
    this.camera = new THREE.PerspectiveCamera(initFov, initAspect, 0.12, 300);
    this.camera.rotation.order = 'YXZ';

    this.renderer = new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: 'high-performance'
    });
    const savedQ = savedQuality();
    this.qualityMode = savedQ;
    const isSmooth = savedQ === 'smooth';
    const dpr = isSmooth
      ? Math.min(window.devicePixelRatio || 1, 1.0)
      : ultraPixelRatio(isMob);
    this.dpr = dpr;
    this.nativeRatio = ultraPixelRatio(isMob);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h);
    this.renderer.toneMapping = THREE.AgXToneMapping !== undefined ? THREE.AgXToneMapping : THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.88;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.localClippingEnabled = true;

    this.container.appendChild(this.renderer.domElement);
    this.renderer.domElement.addEventListener("wheel", event => {
      if (!this.active) return;
      event.preventDefault();
      this._userZoomed = true;
      this.camera.fov = THREE.MathUtils.clamp(this.camera.fov + event.deltaY * 0.035, 30, 78);
      this.camera.updateProjectionMatrix();
    }, { passive: false });

    const isWebGL2 = this.renderer.capabilities.isWebGL2;
    const rtW = Math.max(1, Math.floor(w * dpr));
    const rtH = Math.max(1, Math.floor(h * dpr));
    this.msaaTarget = new THREE.WebGLRenderTarget(rtW, rtH, {
      type: THREE.HalfFloatType,
      resolveDepthBuffer: false,
      samples: isWebGL2 && savedQ === 'ultra' ? (isMob ? 2 : 4) : 0
    });
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.07, 0.36, 1.35);
    this.bloomPass.enabled = !isSmooth;

    this.hdrPrePass = new ShaderPass(CORONA_HDR_PRETONEMAP_SHADER);
    this.hdrPrePass.uniforms.uResolution.value = [rtW, rtH];
    this.hdrPrePass.uniforms.uHighlightCompress.value = 2.25;
    this.hdrPrePass.uniforms.uGlare.value = isSmooth ? 0.04 : 0.08;
    this.composer = createComposer(this, w, h);

    this.hdrPrePass.material.toneMapped = false;
    this.hdrPrePass.uniforms.toneMappingExposure = { value:this.renderer.toneMappingExposure };

    this.vfbPass = new ShaderPass(CORONA_VFB_SHADER);
    this.vfbPass.uniforms.uResolution.value = [rtW, rtH];
    this.vfbPass.uniforms.uSharpness.value = savedQ === 'auto' ? .62 : 0.28;
    this.vfbPass.uniforms.uContrast.value = 1.14;
    this.vfbPass.uniforms.uSaturation.value = 1.04;
    this.vfbPass.uniforms.uWarmth.value = 0.018;
    this.vfbPass.uniforms.uVignette.value = 0.13;
    this.vfbPass.uniforms.uGrain.value = 0.005;
    this.vfbPass.uniforms.uResolveEdges.value = savedQ === 'auto' ? 1 : 0;
    this.composer.addPass(this.vfbPass);

    this.fxaaPass = new ShaderPass(FXAAShader);
    this.fxaaPass.material.uniforms['resolution'].value.set(1 / rtW, 1 / rtH);
    this.fxaaPass.enabled = isSmooth;
    this.composer.addPass(this.fxaaPass);

    this._captureInteriorCubeReflections();

    // Corona-calibrated soft architectural GI bounce + crisp dappled oculus sunlight + cool sky window fill
    this.hemiLight = new THREE.HemisphereLight(0xF2E8D9, 0x2B2016, 0.44);
    this.scene.add(this.hemiLight);

    // Direct golden sun streaming through circular skylight oculus & tree canopy onto sofa, pillows, coffee table & oak floor!
    this.sunLight = new THREE.DirectionalLight(0xFFC882, 2.55);
    this.sunLight.position.set(0.4, 14.5, -9.2);
    this.sunLight.castShadow = true;
    const sRes = isMob ? 1024 : 2048;
    this.sunLight.shadow.mapSize.set(sRes, sRes);
    this.sunLight.shadow.camera.near = 4;
    this.sunLight.shadow.camera.far = 42;
    this.sunLight.shadow.camera.left = -9.5;
    this.sunLight.shadow.camera.right = 11.5;
    this.sunLight.shadow.camera.top = 9.0;
    this.sunLight.shadow.camera.bottom = -8.5;
    this.sunLight.shadow.bias = -0.00018;
    this.sunLight.shadow.normalBias = 0.011;
    this.sunLight.shadow.radius = 2.6;
    this.scene.add(this.sunLight);

    // Cool sky window bounce from panoramic -Z glazing (authentic warm-sun vs cool-sky Corona depth!)
    this.skyPortalLight = new THREE.DirectionalLight(0x9EC6F6, 0.42);
    this.skyPortalLight.position.set(-4, 6, -18);
    this.scene.add(this.skyPortalLight);

    this.raycaster = new THREE.Raycaster();
    this.pointerNDC = new THREE.Vector2(0, 0);
  }

  _loadCoronaMaterials() {
    const loader = new THREE.TextureLoader();
    const maxAniso = Math.min(16, this.renderer.capabilities.getMaxAnisotropy());
    this.maxAniso = maxAniso;

    const trackTex = (url, onLoad) => {
      let done;
      this._texPromises.push(new Promise((res) => { done = res; }));
      return loader.load(
        url,
        async (tex) => { try { await onLoad?.(tex); } catch (err) { console.warn("Surface details unavailable", err); } finally { done(); } },
        undefined,
        () => done()
      );
    };

    // 1. Corona Vein-Cut Roman Travertine PBR (unified .webp — true roughness=1.0 when roughnessMap attached!)
    this.travTex = trackTex('assets/corona-travertine.webp', async (tex) => {
      this.travFloorTex.needsUpdate = true;
      const [pbrW, pbrF] = await Promise.all([
        deriveCoronaPBRMaps(tex.image, { strength: 2.35, roughMin: 0.40, roughMax: 0.80, repeat: [2, 1.5], anisotropy: maxAniso }),
        deriveCoronaPBRMaps(tex.image, { strength: 2.0, roughMin: 0.38, roughMax: 0.76, repeat: [5, 5], anisotropy: maxAniso })
      ]);
      if (this.mats?.travertine) {
        this.mats.travertine.normalMap = pbrW.normalMap;
        this.mats.travertine.roughnessMap = pbrW.roughnessMap;
        this.mats.travertine.roughness = 1.0;
        this.mats.travertine.needsUpdate = true;
      }
      if (this.mats?.planterStone) {
        this.mats.planterStone.normalMap = pbrW.normalMap;
        this.mats.planterStone.roughnessMap = pbrW.roughnessMap;
        this.mats.planterStone.roughness = 1.0;
        this.mats.planterStone.needsUpdate = true;
      }
      if (this.mats?.travertineFloor) {
        this.mats.travertineFloor.normalMap = pbrF.normalMap;
        this.mats.travertineFloor.roughnessMap = pbrF.roughnessMap;
        this.mats.travertineFloor.roughness = 1.0;
        this.mats.travertineFloor.needsUpdate = true;
      }
    });
    this.travTex.wrapS = THREE.MirroredRepeatWrapping;
    this.travTex.wrapT = THREE.MirroredRepeatWrapping;
    this.travTex.repeat.set(2, 1.5);
    this.travTex.anisotropy = maxAniso;
    this.travTex.colorSpace = THREE.SRGBColorSpace;

    this.travFloorTex = this.travTex.clone();
    this.travFloorTex.wrapS = this.travFloorTex.wrapT = THREE.MirroredRepeatWrapping;
    this.travFloorTex.anisotropy = maxAniso;
    this.travFloorTex.colorSpace = THREE.SRGBColorSpace;
    this.travFloorTex.repeat.set(5, 5);

    // 2. Corona Wide-Plank European White Oak PBR (.webp — calibrated satin oil, zero wet plastic!)
    this.oakFloorTex = trackTex('assets/corona-oak-plank.webp', async (tex) => {
      this.oakMillworkTex.needsUpdate = true;
      const pbr = await deriveCoronaPBRMaps(tex.image, { strength: 2.35, roughMin: 0.34, roughMax: 0.74, repeat: [5.5, 5.5], anisotropy: maxAniso });
      if (this.mats?.oakFloor) {
        this.mats.oakFloor.normalMap = pbr.normalMap;
        this.mats.oakFloor.roughnessMap = pbr.roughnessMap;
        this.mats.oakFloor.roughness = 1.0;
        this.mats.oakFloor.needsUpdate = true;
      }
    });
    this.oakFloorTex.wrapS = THREE.MirroredRepeatWrapping;
    this.oakFloorTex.wrapT = THREE.MirroredRepeatWrapping;
    this.oakFloorTex.repeat.set(5.5, 5.5);
    this.oakFloorTex.anisotropy = maxAniso;
    this.oakFloorTex.colorSpace = THREE.SRGBColorSpace;

    this.oakMillworkTex = this.oakFloorTex.clone();
    this.oakMillworkTex.wrapS = THREE.MirroredRepeatWrapping;
    this.oakMillworkTex.wrapT = THREE.MirroredRepeatWrapping;
    this.oakMillworkTex.repeat.set(1.4, 2.2);
    this.oakMillworkTex.rotation = Math.PI / 2;
    this.oakMillworkTex.anisotropy = maxAniso;
    this.oakMillworkTex.colorSpace = THREE.SRGBColorSpace;

    this.flutedMaps = createFlutedWoodMaps(48);
    this.flutedNormal = this.flutedMaps.normalMap;
    this.stoneNormal = createStoneMicroNormalMap();
    this.plasterMaps = createVenetianPlasterMaps();
    this.boucleMaps = createBoucleFabricMaps();
    this.slubLinenMaps = createSlubLinenMaps();
    this.velvetMaps = createVelvetNubuckMaps();
    this.leatherMaps = createPebbledLeatherMaps();
    this.metalMaps = createBrushedMetalMicroMaps();
    this.ceramicMaps = createCeramicStonewareMaps();
    this.neroMaps = createNeroMarbleMaps();
    this.rugMaps = createWovenRugMaps();
    this.shadowDecalTex = createSoftShadowDecalTexture();

    // Core Architectural Materials (True Corona Physical Calibration: roughness=1.0 whenever roughnessMap drives range!)
    this.mats = {
      oakFloor: new THREE.MeshPhysicalMaterial({
        map: this.oakFloorTex,
        normalMap: this.stoneNormal,
        normalScale: new THREE.Vector2(0.62, 0.62),
        color: 0xDFCEBA,
        roughness: 0.52,
        metalness: 0.01,
        clearcoat: 0.22,
        clearcoatRoughness: 0.36,
        envMapIntensity: 0.88
      }),
      travertine: new THREE.MeshPhysicalMaterial({
        map: this.travTex,
        normalMap: this.stoneNormal,
        normalScale: new THREE.Vector2(0.82, 0.82),
        color: 0xEAE0D0,
        roughness: 0.56,
        metalness: 0.01,
        clearcoat: 0.08,
        clearcoatRoughness: 0.48,
        envMapIntensity: 0.80
      }),
      planterStone: new THREE.MeshPhysicalMaterial({
        map: this.travTex,
        normalMap: this.stoneNormal,
        normalScale: new THREE.Vector2(0.76, 0.76),
        color: 0xEAE1D2,
        roughness: 0.66,
        metalness: 0.0,
        clearcoat: 0.03,
        clearcoatRoughness: 0.62,
        envMapIntensity: 0.54
      }),
      travertineFloor: new THREE.MeshPhysicalMaterial({
        map: this.travFloorTex,
        normalMap: this.stoneNormal,
        normalScale: new THREE.Vector2(0.72, 0.72),
        color: 0xE4D8C6,
        roughness: 0.54,
        clearcoat: 0.18,
        clearcoatRoughness: 0.36,
        envMapIntensity: 0.90
      }),
      flutedOak: new THREE.MeshPhysicalMaterial({
        map: this.oakMillworkTex,
        normalMap: this.flutedMaps.normalMap,
        normalScale: new THREE.Vector2(0.84, 0.84),
        roughnessMap: this.flutedMaps.roughnessMap,
        color: 0xB0865E,
        roughness: 1.0,
        metalness: 0.02,
        clearcoat: 0.12,
        clearcoatRoughness: 0.44,
        envMapIntensity: 0.78
      }),
      flutedWalnut: new THREE.MeshPhysicalMaterial({
        map: this.oakMillworkTex,
        normalMap: this.flutedMaps.normalMap,
        normalScale: new THREE.Vector2(0.86, 0.86),
        roughnessMap: this.flutedMaps.roughnessMap,
        color: 0x4A2F1D,
        roughness: 1.0,
        metalness: 0.03,
        clearcoat: 0.16,
        clearcoatRoughness: 0.38,
        envMapIntensity: 0.84
      }),
      plasterWall: new THREE.MeshPhysicalMaterial({
        map: this.plasterMaps.map,
        normalMap: this.plasterMaps.normalMap,
        normalScale: new THREE.Vector2(0.24, 0.24),
        roughnessMap: this.plasterMaps.roughnessMap,
        color: 0xEEE6D8,
        roughness: 0.96,
        metalness: 0.0,
        envMapIntensity: 0.34
      }),
      brushedBrass: new THREE.MeshPhysicalMaterial({
        color: 0xC69254,
        normalMap: this.metalMaps.normalMap,
        normalScale: new THREE.Vector2(0.32, 0.32),
        roughnessMap: this.metalMaps.roughnessMap,
        roughness: 0.92,
        metalness: 0.93,
        anisotropy: 0.76,
        clearcoat: 0.28,
        clearcoatRoughness: 0.22,
        envMapIntensity: 1.85
      }),
      darkBronze: new THREE.MeshPhysicalMaterial({
        color: 0x2D1F16,
        normalMap: this.metalMaps.normalMap,
        normalScale: new THREE.Vector2(0.26, 0.26),
        roughnessMap: this.metalMaps.roughnessMap,
        roughness: 1.0,
        metalness: 0.86,
        anisotropy: 0.58,
        clearcoat: 0.20,
        clearcoatRoughness: 0.30,
        envMapIntensity: 1.45
      }),
      stainlessSteel: new THREE.MeshPhysicalMaterial({
        color: 0xB8ADA0,
        normalMap: this.metalMaps.normalMap,
        normalScale: new THREE.Vector2(0.30, 0.30),
        roughnessMap: this.metalMaps.roughnessMap,
        roughness: 0.96,
        metalness: 0.92,
        anisotropy: 0.74,
        clearcoat: 0.26,
        clearcoatRoughness: 0.24,
        envMapIntensity: 1.75
      }),
      neroMarble: new THREE.MeshPhysicalMaterial({
        map: this.neroMaps.map,
        normalMap: this.neroMaps.normalMap,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughnessMap: this.neroMaps.roughnessMap,
        color: 0xFFFFFF,
        roughness: 1.0,
        metalness: 0.02,
        clearcoat: 0.24,
        clearcoatRoughness: 0.28,
        envMapIntensity: 1.05
      }),
      smokedGlass: new THREE.MeshPhysicalMaterial({
        color: 0x161210,
        transparent: true,
        opacity: 0.72,
        roughness: 0.04,
        metalness: 0.28,
        clearcoat: 1.0,
        clearcoatRoughness: 0.02,
        envMapIntensity: 1.9
      }),
      clearGlass: new THREE.MeshPhysicalMaterial({
        color: 0xD2C4B2,
        transparent: true,
        opacity: 0.11,
        roughness: 0.08,
        metalness: 0.12,
        clearcoat: 0.24,
        clearcoatRoughness: 0.12,
        envMapIntensity: 0.95
      }),
      showerGlass: new THREE.MeshPhysicalMaterial({
        color: 0xC8DFD8,
        transparent: true,
        opacity: 0.14,
        roughness: 0.03,
        metalness: 0.12,
        clearcoat: 1.0,
        clearcoatRoughness: 0.02,
        envMapIntensity: 1.35
      }),
      boucleCream: new THREE.MeshPhysicalMaterial({
        map: this.boucleMaps.map,
        normalMap: this.boucleMaps.normalMap,
        normalScale: new THREE.Vector2(1.08, 1.08),
        roughnessMap: this.boucleMaps.roughnessMap,
        color: 0xEFE6D8,
        roughness: 1.0,
        metalness: 0.0,
        sheen: 0.78,
        sheenRoughness: 0.56,
        sheenColor: new THREE.Color(0xFAF3E8),
        envMapIntensity: 0.38
      }),
      linenPillow: new THREE.MeshPhysicalMaterial({
        map: this.slubLinenMaps.map,
        normalMap: this.slubLinenMaps.normalMap,
        normalScale: new THREE.Vector2(0.86, 0.86),
        roughnessMap: this.slubLinenMaps.roughnessMap,
        color: 0xCBB79C,
        roughness: 1.0,
        sheen: 0.62,
        sheenRoughness: 0.68,
        sheenColor: new THREE.Color(0xEFE1CE),
        envMapIntensity: 0.36
      }),
      espressoPillow: new THREE.MeshPhysicalMaterial({
        map: this.velvetMaps.map,
        normalMap: this.velvetMaps.normalMap,
        normalScale: new THREE.Vector2(0.45, 0.45),
        roughnessMap: this.velvetMaps.roughnessMap,
        color: 0x5B493D,
        roughness: 1.0,
        sheen: 0.90,
        sheenRoughness: 0.34,
        sheenColor: new THREE.Color(0xA68D79),
        envMapIntensity: 0.36
      }),
      sandPillow: new THREE.MeshPhysicalMaterial({
        map: this.slubLinenMaps.map,
        normalMap: this.slubLinenMaps.normalMap,
        normalScale: new THREE.Vector2(0.82, 0.82),
        roughnessMap: this.slubLinenMaps.roughnessMap,
        color: 0xE2D7C6,
        roughness: 1.0,
        sheen: 0.66,
        sheenRoughness: 0.64,
        sheenColor: new THREE.Color(0xFAF2E6),
        envMapIntensity: 0.36
      }),
      cognacLeather: new THREE.MeshPhysicalMaterial({
        map: this.leatherMaps.map,
        normalMap: this.leatherMaps.normalMap,
        normalScale: new THREE.Vector2(0.56, 0.56),
        roughnessMap: this.leatherMaps.roughnessMap,
        color: 0xE8D2C0,
        roughness: 1.0,
        metalness: 0.02,
        sheen: 0.28,
        sheenRoughness: 0.52,
        sheenColor: new THREE.Color(0xC68252),
        clearcoat: 0.22,
        clearcoatRoughness: 0.40,
        envMapIntensity: 1.15
      }),
      ceramicVase: new THREE.MeshPhysicalMaterial({
        map: this.ceramicMaps.map,
        normalMap: this.ceramicMaps.normalMap,
        normalScale: new THREE.Vector2(0.68, 0.68),
        roughnessMap: this.ceramicMaps.roughnessMap,
        color: 0xEFE7DC,
        roughness: 1.0,
        clearcoat: 0.22,
        clearcoatRoughness: 0.36,
        envMapIntensity: 0.85
      }),
      ceramicBowl: new THREE.MeshPhysicalMaterial({
        map: this.ceramicMaps.map,
        normalMap: this.ceramicMaps.normalMap,
        normalScale: new THREE.Vector2(0.58, 0.58),
        roughnessMap: this.ceramicMaps.roughnessMap,
        color: 0x6F5A48,
        roughness: 0.92,
        clearcoat: 0.42,
        clearcoatRoughness: 0.22,
        envMapIntensity: 1.05
      }),
      brushedCopper: new THREE.MeshPhysicalMaterial({
        color: 0xCC7E4E,
        normalMap: this.metalMaps.normalMap,
        normalScale: new THREE.Vector2(0.32, 0.32),
        roughnessMap: this.metalMaps.roughnessMap,
        roughness: 0.88,
        metalness: 0.94,
        anisotropy: 0.80,
        clearcoat: 0.30,
        clearcoatRoughness: 0.20,
        envMapIntensity: 1.95
      }),
      waterStream: new THREE.MeshPhysicalMaterial({
        color: 0xDAF6FF,
        transparent: true,
        opacity: 0.80,
        roughness: 0.02,
        metalness: 0.08,
        clearcoat: 1.0,
        emissive: new THREE.Color(0x3D74FF),
        emissiveIntensity: 0.22,
        envMapIntensity: 2.2
      })
    };

    // Analytical Corona Room Corner GI, Fluted-Valley Crevice AO & Warm Bounce (0 extra passes!)
    const injectInteriorCoronaGI = (mat, isFluted = false) => {
      mat.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vGiWorldPos;\nvarying vec3 vGiWorldNorm;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGiWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvGiWorldNorm = normalize(mat3(modelMatrix) * objectNormal);');
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vGiWorldPos;\nvarying vec3 vGiWorldNorm;')
          .replace(
            '#include <aomap_fragment>',
            `#include <aomap_fragment>
            vec3 gp = vGiWorldPos;
            // Floor-wall & ceiling-wall architectural corner crease occlusion
            float aoFloor = smoothstep(0.0, 0.52, gp.y);
            float aoCeil  = smoothstep(3.56, 3.02, gp.y);
            float aoWest  = smoothstep(-6.12, -5.52, gp.x);
            float aoEast  = (gp.z < 3.80 || gp.x > 14.0) ? smoothstep(gp.z < 3.80 ? 8.42 : 14.55, gp.z < 3.80 ? 7.82 : 13.95, gp.x) : 1.0;
            float aoMidZ  = gp.x < 8.45 ? smoothstep(0.0, 0.46, abs(gp.z - 3.80)) : 1.0;
            float aoBackZ = smoothstep(9.06, 8.48, gp.z);
            float aoPartX = gp.z > 3.75 ? smoothstep(0.0, 0.44, abs(gp.x - 1.20)) : 1.0;

            float wallProximity = (1.0 - aoWest) + (1.0 - aoEast) + (1.0 - aoMidZ) + (1.0 - aoBackZ) + (1.0 - aoPartX);
            float vertProximity = (1.0 - aoFloor) + (1.0 - aoCeil);
            float cornerCrease = clamp(1.0 - (wallProximity * 0.22 + vertProximity * 0.18 + wallProximity * vertProximity * 0.34), 0.48, 1.0);

            // Kitchen island & back millwork plinth contact GI occlusion
            float islDx = max(0.0, abs(gp.x - 5.10) - 1.66);
            float islDz = max(0.0, abs(gp.z + 0.35) - 0.62);
            float islAO = mix(0.56, 1.0, smoothstep(0.0, 0.42, length(vec2(islDx, islDz)) + gp.y * 1.4));
            float millAO = (gp.x > 1.55 && gp.z < 3.75) ? mix(0.62, 1.0, smoothstep(2.96, 2.45, gp.z) + smoothstep(0.0, 0.45, gp.y)) : 1.0;
            ${isFluted ? 'float fluteAO = mix(0.72, 1.0, smoothstep(0.84, 0.42, roughnessFactor));' : 'float fluteAO = 1.0;'}
            float totalGI_AO = cornerCrease * min(1.0, islAO) * min(1.0, millAO) * fluteAO;

            reflectedLight.indirectDiffuse *= totalGI_AO;
            reflectedLight.indirectSpecular *= mix(0.50, 1.0, totalGI_AO);
            // Warm Corona oak-floor bounce onto lower plaster & travertine walls
            float bounceMask = smoothstep(1.65, 0.05, gp.y) * max(0.0, 1.0 - abs(vGiWorldNorm.y));
            reflectedLight.indirectDiffuse += vec3(0.048, 0.030, 0.015) * bounceMask * totalGI_AO;`
          );
      };
      return mat;
    };
    ['oakFloor', 'travertine', 'planterStone', 'travertineFloor', 'flutedOak', 'flutedWalnut', 'plasterWall'].forEach((k) => {
      if (this.mats[k]) injectInteriorCoronaGI(this.mats[k], k === 'flutedOak' || k === 'flutedWalnut');
    });
  }

  _makeCoveMat(intensity = 1.65) {
    const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xFFD591).multiplyScalar(intensity) });
    this.coveMatList.push({ mat: m, baseColor: new THREE.Color(0xFFD591), intensity });
    return m;
  }

  _addShadowDecal(x, z, w, d, y = 0.004, opacity = 0.62) {
    const decal = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: this.shadowDecalTex, transparent: true, depthWrite: false, opacity })
    );
    decal.position.set(x, y, z);
    this.scene.add(decal);
  }

  _registerInteractable(spec) {
    // spec: { id, title, actionText, meshes, pos: Vector3, radius, onInteract }
    spec.meshes.forEach((m) => {
      m.userData.interactId = spec.id;
    });
    this.interactables.push(spec);
  }

  _buildExteriorCoronaPanorama() {
    // Draw background after opaque walls to reuse their depth, before transparency.
    this.upperSkyMat = new THREE.MeshBasicMaterial({ color: 0x627494, side: THREE.BackSide, depthWrite: false });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(94, 24, 16), this.upperSkyMat);
    dome.renderOrder = 90;
    this.scene.add(dome);

    const loader = new THREE.TextureLoader();
    let panoDone;
    if (this._texPromises) this._texPromises.push(new Promise((res) => { panoDone = res; }));
    const horizonPano = loader.load(
      'assets/park-horizon.jpg',
      () => panoDone?.(),
      undefined,
      () => panoDone?.()
    );
    horizonPano.colorSpace = THREE.SRGBColorSpace;
    horizonPano.wrapS = THREE.MirroredRepeatWrapping;
    horizonPano.repeat.set(2, 1);
    horizonPano.anisotropy = this.maxAniso || 16;

    this.oceanCycloMat = new THREE.MeshBasicMaterial({
      map: horizonPano,
      color: new THREE.Color(1.18, 1.14, 1.10),
      side: THREE.BackSide,
      depthWrite: false
    });
    this.cityCycloMat = this.oceanCycloMat;
    const fullCyclo = new THREE.Mesh(
      new THREE.CylinderGeometry(72, 72, 68, 64, 1, true, 0, Math.PI * 2),
      this.oceanCycloMat
    );
    fullCyclo.position.set(0, 5.8, 0);
    // Align Empire State Building & golden sunset lake directly outside the -Z panoramic Reception / Terrace glazing!
    fullCyclo.rotation.y = Math.PI * 0.5;
    fullCyclo.renderOrder = 91;
    this.scene.add(fullCyclo);

    this.setViewFloor = floor => {
      const elevation = (Math.max(1, Math.min(40, floor)) - 1) / 39;
      fullCyclo.position.y = 11.8 - elevation * 8.2;
    };

    // Calm golden-reflected water plane far below terrace
    this.belowOceanMat = new THREE.MeshPhysicalMaterial({
      color: 0x263B46,
      roughness: 0.14,
      metalness: 0.42,
      envMapIntensity: 1.4
    });
    const belowWater = new THREE.Mesh(new THREE.PlaneGeometry(240, 240).rotateX(-Math.PI / 2), this.belowOceanMat);
    belowWater.position.set(0, -19.5, -55);
    this.scene.add(belowWater);
  }

  _buildArchitectureShell() {
    const H = 3.55; // Luxury 3.55m ceiling height
    this.ceilH = H;
    this.floorMeshes = [];

    // 1. FLOORS: Wide-Plank European Oak (Reception + Kitchen), Travertine (Terrace + Spa), Plush Carpet (Cinema)
    const mainOakFloor = new THREE.Mesh(new THREE.PlaneGeometry(14.8, 7.6).rotateX(-Math.PI / 2), this.mats.oakFloor);
    mainOakFloor.position.set(1.1, 0, 0.1);
    mainOakFloor.receiveShadow = true;
    this.scene.add(mainOakFloor);
    this.floorMeshes.push(mainOakFloor);

    const terraceFloor = new THREE.Mesh(new THREE.PlaneGeometry(15.2, 3.8).rotateX(-Math.PI / 2), this.mats.travertineFloor);
    terraceFloor.position.set(1.1, -0.02, -5.4);
    terraceFloor.receiveShadow = true;
    this.scene.add(terraceFloor);
    this.floorMeshes.push(terraceFloor);

    const spaFloor = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 5.4).rotateX(-Math.PI / 2), this.mats.travertineFloor);
    spaFloor.position.set(4.9, 0.002, 6.5);
    spaFloor.receiveShadow = true;
    this.scene.add(spaFloor);
    this.floorMeshes.push(spaFloor);

    const carpetMat = new THREE.MeshStandardMaterial({ color: 0x5C4E42, roughness: 0.95, bumpMap: this.stoneNormal, bumpScale: 0.02 });
    const cinemaFloor = new THREE.Mesh(new THREE.PlaneGeometry(7.5, 5.4).rotateX(-Math.PI / 2), carpetMat);
    cinemaFloor.position.set(-2.55, 0.002, 6.5);
    cinemaFloor.receiveShadow = true;
    this.scene.add(cinemaFloor);
    this.floorMeshes.push(cinemaFloor);

    // 2. TRUE ARCHITECTURAL RECESSED COFFERED CEILING & WARM COVE SOFFITS (tagged in ceilingGroup for Dollhouse cutaway!)
    this.ceilingGroup = new THREE.Group();
    this.scene.add(this.ceilingGroup);
    buildGarden(this);

    // Stepped perimeter plaster soffit frames creating genuine 3D recessed ceiling trays (matches reception.jpg!)
    const soffitH = 0.24;
    const recTrayDrop = [
      [-2.5, H - soffitH * 0.5, -3.15, 6.8, 0.85],
      [-2.5, H - soffitH * 0.5, 3.35, 6.8, 0.85],
      [-5.65, H - soffitH * 0.5, 0.1, 0.85, 5.65],
      [0.65, H - soffitH * 0.5, 0.1, 0.85, 5.65]
    ];
    recTrayDrop.forEach(([x, y, z, w, d]) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, soffitH, d), this.mats.plasterWall);
      m.position.set(x, y, z);
      m.castShadow = true;
      m.receiveShadow = true;
      this.ceilingGroup.add(m);
    });
    // Subtle plaster floor skirting baseboard along west & south reception walls
    const skirtW = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.12, 7.6), this.mats.plasterWall);
    skirtW.position.set(-6.08, 0.06, 0.1);
    const skirtS = new THREE.Mesh(new THREE.BoxGeometry(14.6, 0.12, 0.03), this.mats.plasterWall);
    skirtS.position.set(1.1, 0.06, 3.66);
    this.scene.add(skirtW, skirtS);

    const coveZones = [
      { x: -2.5, z: 0.1, w: 5.5, d: 5.3 },
      { x: 4.8,  z: 0.1, w: 5.4, d: 5.4 },
      { x: 1.1,  z: -5.2, w: 12.6, d: 2.4 },
      { x: 4.9,  z: 6.5, w: 5.4, d: 3.8 },
      { x: -2.5, z: 6.5, w: 5.6, d: 3.8 }
    ];
    const coveMat = this._makeCoveMat(1.15);
    coveZones.forEach((cz) => {
      const stripF = new THREE.Mesh(new THREE.BoxGeometry(cz.w, 0.04, 0.06), coveMat);
      stripF.position.set(cz.x, H - 0.16, cz.z - cz.d * 0.5);
      const stripB = stripF.clone();
      stripB.position.z = cz.z + cz.d * 0.5;
      const stripL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, cz.d), coveMat);
      stripL.position.set(cz.x - cz.w * 0.5, H - 0.16, cz.z);
      const stripR = stripL.clone();
      stripR.position.x = cz.x + cz.w * 0.5;
      this.ceilingGroup.add(stripF, stripB, stripL, stripR);
    });
    const masterCoveFill = new THREE.PointLight(0xFFCA82, 0.68, 18);
    masterCoveFill.position.set(1.2, H - 0.55, 0.5);
    this.scene.add(masterCoveFill);
    this.coveLightList.push({ light: masterCoveFill, base: 0.68 });

    // Solid Exterior & Perimeter Walls (Closing West Reception Wall & South Back Wall cleanly!)
    const westRecWall = new THREE.Mesh(new THREE.BoxGeometry(0.24, H, 7.6), this.mats.plasterWall);
    westRecWall.position.set(-6.22, H * 0.5, 0.1);
    westRecWall.receiveShadow = true;
    this.scene.add(westRecWall);

    // West Cinema Wall surrounding the panoramic city window (z = 3.8..9.2, window opening z = 4.7..8.3)
    const cinWallTop = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.72, 5.4), this.mats.flutedWalnut);
    cinWallTop.position.set(-6.18, H - 0.36, 6.5);
    const cinWallBot = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.32, 5.4), this.mats.flutedWalnut);
    cinWallBot.position.set(-6.18, 0.16, 6.5);
    const cinWallPillar1 = new THREE.Mesh(new THREE.BoxGeometry(0.22, H, 0.9), this.mats.flutedWalnut);
    cinWallPillar1.position.set(-6.18, H * 0.5, 4.25);
    const cinWallPillar2 = cinWallPillar1.clone();
    cinWallPillar2.position.z = 8.75;
    this.scene.add(cinWallTop, cinWallBot, cinWallPillar1, cinWallPillar2);

    // East Spa Travertine Wall split with a 1.6m bronze-framed doorway (z = 4.35..5.95) opening into the Master Bedroom Suite!
    const eastSpaNorth = new THREE.Mesh(new THREE.BoxGeometry(0.22, H, 0.55), this.mats.travertine);
    eastSpaNorth.position.set(8.42, H * 0.5, 4.075);
    const eastSpaSouth = new THREE.Mesh(new THREE.BoxGeometry(0.22, H, 3.25), this.mats.travertine);
    eastSpaSouth.position.set(8.42, H * 0.5, 7.575);
    const eastSpaLintel = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.75, 1.60), this.mats.travertine);
    eastSpaLintel.position.set(8.42, H - 0.375, 5.15);
    const spaBedFrameL = new THREE.Mesh(new THREE.BoxGeometry(0.26, 2.8, 0.06), this.mats.darkBronze);
    spaBedFrameL.position.set(8.42, 1.4, 4.35);
    const spaBedFrameR = spaBedFrameL.clone();
    spaBedFrameR.position.z = 5.95;
    this.scene.add(eastSpaNorth, eastSpaSouth, eastSpaLintel, spaBedFrameL, spaBedFrameR);

    // Cinema & Spa Partition Wall (x = 1.2, z = 3.8..9.2)
    const midBackPart = new THREE.Mesh(new THREE.BoxGeometry(0.22, H, 5.4), this.mats.plasterWall);
    midBackPart.position.set(1.2, H * 0.5, 6.5);
    this.scene.add(midBackPart);

    // 3. ARCHITECTURAL WALLS, DOORWAYS & PANORAMIC BRONZE GLAZING
    // Outer room boundary colliders (L-shaped penthouse including Master Bedroom east wing x: 8.4..14.6, z: 3.8..9.2)
    this.colliders.push(
      { minX: -6.5, maxX: -6.1, minZ: -7.4, maxZ: 9.4 },  // Far West Exterior Wall
      { minX: 8.3,  maxX: 8.7,  minZ: -3.7, maxZ: 4.35 }, // East Kitchen Wall + Spa Door North Jamb
      { minX: 8.3,  maxX: 8.7,  minZ: 5.95, maxZ: 9.4 },  // Spa/Bedroom Wall South of Doorway
      { minX: 14.45, maxX: 14.85, minZ: 3.7, maxZ: 9.4 }, // Far East Master Bedroom Glass Wall
      { minX: 8.3,  maxX: 14.85, minZ: 3.62, maxZ: 3.98 }, // North Master Bedroom Panoramic Glass Wall
      { minX: -6.4, maxX: 8.6,  minZ: -7.35, maxZ: -7.05 }, // Sky Terrace Glass Railing!
      { minX: -6.4, maxX: 14.85, minZ: 9.1, maxZ: 9.5 },  // Far South Cinema/Spa/Bedroom Back Wall
      { minX: 1.05, maxX: 1.35, minZ: 3.7,  maxZ: 9.3 }   // Partition between Cinema & Spa
    );

    // Mid Partition Wall (z = +3.8) separating Reception/Kitchen from Cinema & Spa, with 2 wide 1.8m portals!
    // Portal 1 (to Cinema): x in [-3.3 .. -1.5]
    // Portal 2 (to Spa):    x in [+4.0 .. +5.8]
    const wallSegs = [
      { x1: -6.3, x2: -3.3 },
      { x1: -1.5, x2: 4.0 },
      { x1: 5.8,  x2: 8.5 }
    ];
    wallSegs.forEach((s) => {
      const sw = s.x2 - s.x1;
      const wall = new THREE.Mesh(new THREE.BoxGeometry(sw, H, 0.24), this.mats.plasterWall);
      wall.position.set((s.x1 + s.x2) * 0.5, H * 0.5, 3.8);
      wall.castShadow = true;
      wall.receiveShadow = true;
      this.scene.add(wall);
      this.colliders.push({ minX: s.x1, maxX: s.x2, minZ: 3.62, maxZ: 3.98 });
    });
    // Portal lintels above doorways + bronze door frames
    [[-2.4, 'PRIVATE 4K CINEMA'], [4.9, 'TRAVERTINE SPA SUITE']].forEach(([px]) => {
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(1.84, 0.75, 0.25), this.mats.plasterWall);
      lintel.position.set(px, H - 0.375, 3.8);
      this.scene.add(lintel);
      const frameL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.8, 0.28), this.mats.darkBronze);
      frameL.position.set(px - 0.9, 1.4, 3.8);
      const frameR = frameL.clone();
      frameR.position.x = px + 0.9;
      this.scene.add(frameL, frameR);
    });

    // Oceanfront Glazing Line (z = -3.6) with Interactive Sliding Glass Balcony Doors!
    // Fixed Glass Left (-6.2..-3.6), Sliding Portal 1 (-3.6..-0.4), Fixed Center Mullion (-0.4..+2.8), Sliding Portal 2 (+2.8..+6.0), Fixed Right (+6.0..+8.4)
    const fixedGlassSpecs = [
      [-6.2, -3.6],
      [-0.4, 2.8],
      [6.0, 8.4]
    ];
    fixedGlassSpecs.forEach(([gx1, gx2]) => {
      const gw = gx2 - gx1;
      const pane = new THREE.Mesh(new THREE.BoxGeometry(gw, H - 0.1, 0.06), this.mats.clearGlass);
      pane.position.set((gx1 + gx2) * 0.5, (H - 0.1) * 0.5, -3.6);
      this.scene.add(pane);
      const mullL = new THREE.Mesh(new THREE.BoxGeometry(0.08, H, 0.14), this.mats.darkBronze);
      mullL.position.set(gx1, H * 0.5, -3.6);
      const mullR = mullL.clone();
      mullR.position.x = gx2;
      this.scene.add(mullL, mullR);
      this.colliders.push({ minX: gx1, maxX: gx2, minZ: -3.75, maxZ: -3.45 });
    });

    // Flush Recessed Dark-Bronze Sliding-Door Floor Threshold Track along z = -3.60 (interior oak -> travertine terrace)
    const trackBase = new THREE.Mesh(new THREE.BoxGeometry(14.8, 0.018, 0.24), this.mats.darkBronze);
    trackBase.position.set(1.1, 0.004, -3.60);
    const trackGroove1 = new THREE.Mesh(new THREE.BoxGeometry(14.8, 0.022, 0.018), this.mats.brushedBrass);
    trackGroove1.position.set(1.1, 0.008, -3.55);
    const trackGroove2 = trackGroove1.clone();
    trackGroove2.position.z = -3.64;
    this.scene.add(trackBase, trackGroove1, trackGroove2);

    // Animated Sliding Glass Doors (Portals at [-3.6..-0.4] and [+2.8..+6.0])!
    this.slidingDoors = [];
    [[-2.0, 3.2], [4.4, 3.2]].forEach(([cx, pw], idx) => {
      const doorGroup = new THREE.Group();
      doorGroup.position.set(cx, 0, -3.55);
      const glass = new THREE.Mesh(new THREE.BoxGeometry(pw, H - 0.12, 0.05), this.mats.clearGlass);
      glass.position.y = (H - 0.12) * 0.5;
      const borderB = new THREE.Mesh(new THREE.BoxGeometry(pw, 0.07, 0.09), this.mats.darkBronze);
      borderB.position.y = 0.035;
      const borderT = borderB.clone();
      borderT.position.y = H - 0.12;
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.65, 0.12), this.mats.brushedBrass);
      handle.position.set(-pw * 0.44, 1.15, 0);
      doorGroup.add(glass, borderB, borderT, handle);
      this.scene.add(doorGroup);
      this.slidingDoors.push({ group: doorGroup, baseX: cx, slideDist: pw * 0.86 });

      this._registerInteractable({
        id: `balcony_door_${idx}`,
        title: 'Minimal Bronze Oceanfront Sliding Glass',
        getActionText: () => this.balconyDoorsOpen ? 'Slide Close Terrace Glass Door' : 'Slide Open Glass & Walk Onto Sky Terrace',
        meshes: [glass, handle],
        pos: new THREE.Vector3(cx, 1.3, -3.5),
        radius: 3.1,
        onInteract: () => this.toggleBalconyDoors()
      });

      // Dynamic collider that only blocks walking onto the terrace when closed!
      this.colliders.push({
        minX: cx - pw * 0.5,
        maxX: cx + pw * 0.5,
        minZ: -3.75,
        maxZ: -3.42,
        blockingFn: () => !this.balconyDoorsOpen
      });
    });

    // East Kitchen Panoramic Ocean Window Wall (x = +8.4, z = -3.6..+3.8) — Looking straight down Miami Beach Coastline!
    const eastGlass = new THREE.Mesh(new THREE.BoxGeometry(0.06, H, 7.4), this.mats.clearGlass);
    eastGlass.position.set(8.4, H * 0.5, 0.1);
    this.scene.add(eastGlass);
    for (let mz = -3.6; mz <= 3.8; mz += 2.45) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.12, H, 0.08), this.mats.darkBronze);
      m.position.set(8.4, H * 0.5, mz);
      this.scene.add(m);
    }

    // REAL-TIME 2D VERLET CLOTH SIMULATION FOR SHEER LINEN BALCONY DRAPERY
    // Pinned top rail + gravity + structural distance constraints + live terrace breeze!
    this.curtainMeshes = [];
    const linenNorm = createLinenWeaveNormalMap();
    const sheerMat = new THREE.MeshPhysicalMaterial({
      color: 0xF3EBDD,
      normalMap: linenNorm,
      normalScale: new THREE.Vector2(0.45, 0.45),
      transparent: true,
      opacity: 0.76,
      roughness: 0.86,
      sheen: 0.72,
      sheenRoughness: 0.62,
      sheenColor: new THREE.Color(0xFFEBD0),
      side: THREE.DoubleSide
    });
    const cCols = 12, cRows = 10;
    const cW = 1.05, cH = H - 0.08;
    [[-5.65, 1], [0.2, -1]].forEach(([baseX, dir], i) => {
      const geo = new THREE.PlaneGeometry(cW, cH, cCols, cRows);
      const count = (cCols + 1) * (cRows + 1);
      const posAttr = geo.attributes.position;
      const prev = new Float32Array(count * 3);
      const rest = new Float32Array(count * 3);
      const pinned = new Uint8Array(count);

      for (let r = 0; r <= cRows; r++) {
        for (let c = 0; c <= cCols; c++) {
          const idx = r * (cCols + 1) + c;
          const lx = (c / cCols - 0.5) * cW;
          const ly = (0.5 - r / cRows) * cH;
          const lz = Math.sin((c / cCols) * Math.PI * 6.0) * 0.055;
          posAttr.setXYZ(idx, lx, ly, lz);
          prev[idx * 3] = rest[idx * 3] = lx;
          prev[idx * 3 + 1] = rest[idx * 3 + 1] = ly;
          prev[idx * 3 + 2] = rest[idx * 3 + 2] = lz;
          if (r === 0) pinned[idx] = 1;
        }
      }
      geo.computeVertexNormals();
      const cMesh = new THREE.Mesh(geo, sheerMat);
      cMesh.position.set(baseX, cH * 0.5 + 0.02, -3.38);
      this.scene.add(cMesh);
      this.curtainMeshes.push({
        mesh: cMesh,
        geo,
        prev,
        rest,
        pinned,
        cols: cCols,
        rows: cRows,
        segX: cW / cCols,
        segY: cH / cRows,
        baseX,
        dir,
        phase: i * 2.1
      });

      this._registerInteractable({
        id: `curtain_${i}`,
        title: 'Cloth-Simulated Sheer Linen Drapery',
        getActionText: () => this.curtainsClosed ? 'Open Motorized Sheer Curtains' : 'Close Motorized Sheer Curtains',
        meshes: [cMesh],
        pos: new THREE.Vector3(baseX, 1.4, -3.3),
        radius: 2.8,
        onInteract: () => this.toggleCurtains()
      });
    });

    // GPU-DRIVEN INTERIOR PARTICLES (Rising Fireplace Embers + Kitchen Sink Splash Droplets!)
    this._buildInteriorGpuParticles();
  }

  _buildInteriorGpuParticles() {
    // 1. Rising Amber Hearth Embers & Heat Shimmer (GPU shader)
    const eCount = 220;
    const ePos = new Float32Array(eCount * 3);
    const eVel = new Float32Array(eCount * 3);
    const ePhase = new Float32Array(eCount);
    const eLife = new Float32Array(eCount);
    const eSize = new Float32Array(eCount);
    for (let i = 0; i < eCount; i++) {
      const onTerrace = i >= 140;
      if (!onTerrace) {
        ePos[i * 3] = -5.37 + (Math.random() - 0.5) * 0.075;
        ePos[i * 3 + 1] = 0.72 + Math.random() * 0.08;
        ePos[i * 3 + 2] = -0.2 + (Math.random() - 0.5) * 1.7;
      } else {
        const a = Math.random() * Math.PI * 2, r = Math.random() * 0.30;
        ePos[i * 3] = -2.1 + Math.cos(a) * r;
        ePos[i * 3 + 1] = 0.54;
        ePos[i * 3 + 2] = -5.55 + Math.sin(a) * r;
      }
      eVel[i * 3] = (Math.random() - 0.5) * 0.08;
      eVel[i * 3 + 1] = 0.42 + Math.random() * 0.52;
      eVel[i * 3 + 2] = (Math.random() - 0.5) * 0.08;
      ePhase[i] = Math.random() * 3.0;
      eLife[i] = 1.1 + Math.random() * 1.2;
      eSize[i] = 0.018 + Math.random() * 0.024;
    }
    const eGeo = new THREE.BufferGeometry();
    eGeo.setAttribute('position', new THREE.BufferAttribute(ePos, 3));
    eGeo.setAttribute('aVelocity', new THREE.BufferAttribute(eVel, 3));
    eGeo.setAttribute('aPhase', new THREE.BufferAttribute(ePhase, 1));
    eGeo.setAttribute('aLife', new THREE.BufferAttribute(eLife, 1));
    eGeo.setAttribute('aSize', new THREE.BufferAttribute(eSize, 1));
    this.emberParticleMat = new THREE.ShaderMaterial({
      vertexShader: GPU_PARTICLE_VERTEX_SHADER,
      fragmentShader: GPU_PARTICLE_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: this.dpr || 1 },
        uGravity: { value: 0.0 },
        uMode: { value: 1.0 },
        uColor: { value: new THREE.Color(0xFF9E3D) },
        uOpacity: { value: 0.85 }
      }
    });
    this.emberParticles = new THREE.Points(eGeo, this.emberParticleMat);
    this.scene.add(this.emberParticles);

    // 2. Ballistic GPU Kitchen Sink Water Splash Mist (activates when brass island faucet runs!)
    const sCount = 180;
    const sPos = new Float32Array(sCount * 3);
    const sVel = new Float32Array(sCount * 3);
    const sPhase = new Float32Array(sCount);
    const sLife = new Float32Array(sCount);
    const sSize = new Float32Array(sCount);
    for (let i = 0; i < sCount; i++) {
      const a = Math.random() * Math.PI * 2;
      sPos[i * 3] = 5.08 + (Math.random() - 0.5) * 0.04;
      sPos[i * 3 + 1] = 0.73;
      sPos[i * 3 + 2] = -0.31 + (Math.random() - 0.5) * 0.04;
      sVel[i * 3] = Math.cos(a) * (0.18 + Math.random() * 0.28);
      sVel[i * 3 + 1] = 0.55 + Math.random() * 0.45;
      sVel[i * 3 + 2] = Math.sin(a) * (0.18 + Math.random() * 0.28);
      sPhase[i] = Math.random() * 2.0;
      sLife[i] = 0.42 + Math.random() * 0.26;
      sSize[i] = 0.012 + Math.random() * 0.014;
    }
    const sGeo = new THREE.BufferGeometry();
    sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
    sGeo.setAttribute('aVelocity', new THREE.BufferAttribute(sVel, 3));
    sGeo.setAttribute('aPhase', new THREE.BufferAttribute(sPhase, 1));
    sGeo.setAttribute('aLife', new THREE.BufferAttribute(sLife, 1));
    sGeo.setAttribute('aSize', new THREE.BufferAttribute(sSize, 1));
    this.sinkSplashMat = new THREE.ShaderMaterial({
      vertexShader: GPU_PARTICLE_VERTEX_SHADER,
      fragmentShader: GPU_PARTICLE_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: this.dpr || 1 },
        uGravity: { value: -4.8 },
        uMode: { value: 0.0 },
        uColor: { value: new THREE.Color(0xDDF4FF) },
        uOpacity: { value: 0.78 }
      }
    });
    this.sinkSplashParticles = new THREE.Points(sGeo, this.sinkSplashMat);
    this.sinkSplashParticles.visible = false;
    this.scene.add(this.sinkSplashParticles);
  }

  _buildWallLightSwitch(x, y, z, rotY, roomName) {
    const swGroup = new THREE.Group();
    swGroup.position.set(x, y, z);
    swGroup.rotation.y = rotY;

    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.22, 0.02), this.mats.brushedBrass);
    swGroup.add(plate);

    const ledDot = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.015, 0.026), new THREE.MeshBasicMaterial({ color: 0xFFB347 }));
    ledDot.position.y = 0.05;
    swGroup.add(ledDot);

    const btn1 = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.045, 0.025), this.mats.darkBronze);
    btn1.position.y = -0.02;
    swGroup.add(btn1);

    this.scene.add(swGroup);

    this._registerInteractable({
      id: `light_switch_${roomName}`,
      title: `${roomName} Brushed-Brass Smart Light Panel`,
      getActionText: () => (this.mainLightsOn ? 'Turn Off Main Chandeliers & Spots' : 'Turn On Main Chandeliers & Spots'),
      meshes: [plate, btn1, ledDot],
      pos: new THREE.Vector3(x, y, z),
      radius: 2.8,
      onInteract: () => {
        this.setMainLights(!this.mainLightsOn);
        if (this.callbacks.onStateChange) this.callbacks.onStateChange('lights', this.mainLightsOn, `${roomName} Main Lighting ${this.mainLightsOn ? 'ON' : 'OFF'}`);
      }
    });
  }

  _buildReceptionFurniture() {
    // 1. Floor-to-Ceiling Honed Roman Travertine Fireplace Wall (West Wall x = -6.0, z = -0.2)
    const hearthWall = new THREE.Mesh(new THREE.BoxGeometry(0.72, this.ceilH, 3.6), this.mats.travertine);
    hearthWall.position.set(-5.85, this.ceilH * 0.5, -0.2);
    hearthWall.castShadow = true;
    hearthWall.receiveShadow = true;
    this.scene.add(hearthWall);
    this.colliders.push({ minX: -6.3, maxX: -5.4, minZ: -2.05, maxZ: 1.65 });

    // Recessed Black-Steel Firebox + Dark-Bronze Surround Trim + Glowing Ember Bed + Live 3D Flames cleanly contained inside!
    const firebox = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, 0.52, 2.1),
      new THREE.MeshStandardMaterial({ color: 0x0A0B0E, roughness: 0.76 })
    );
    firebox.position.set(-5.68, 0.86, -0.2);
    const hearthTrimTop = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.032, 2.18), this.mats.darkBronze);
    hearthTrimTop.position.set(-5.48, 1.125, -0.2);
    const hearthTrimBot = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.036, 2.18), this.mats.darkBronze);
    hearthTrimBot.position.set(-5.47, 0.595, -0.2);
    const emberStrip = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.034, 1.84),
      new THREE.MeshStandardMaterial({
        color: 0x26140C,
        emissive: new THREE.Color(0xFF5A14),
        emissiveIntensity: 1.25,
        roughness: 0.88
      })
    );
    emberStrip.position.set(-5.435, 0.625, -0.2);
    this.hearthEmberMat = emberStrip.material;
    this.scene.add(firebox, hearthTrimTop, hearthTrimBot, emberStrip);

    this.hearthFlames = [];
    this.fireFlameMat = new THREE.ShaderMaterial({
      vertexShader: FIRE_FLAME_VERTEX_SHADER,
      fragmentShader: FIRE_FLAME_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uIntensity: { value: 1.0 }
      }
    });
    const flameRibbonGeo = new THREE.PlaneGeometry(0.165, 0.29, 2, 6);
    flameRibbonGeo.translate(0, 0.145, 0);
    // Keep all 21 flame ribbons cleanly visible in front of the black firebox back (-5.455) and well inside z=[-1.04 .. +0.64]!
    for (let i = 0; i < 21; i++) {
      const fl = new THREE.Mesh(flameRibbonGeo, this.fireFlameMat);
      fl.position.set(-5.425, 0.625, -1.04 + i * 0.084 + 0.012 * Math.sin(i * 7.4));
      fl.rotation.y = Math.PI * 0.5 + (i % 2 === 0 ? 0.24 : -0.24);
      this.scene.add(fl);
      this.hearthFlames.push({ mesh: fl, phase: i * 0.9 });
    }
    this.hearthLight = new THREE.PointLight(0xFF7B1C, 2.2, 6.5);
    this.hearthLight.position.set(-5.1, 0.95, -0.2);
    this.scene.add(this.hearthLight);

    this._registerInteractable({
      id: 'reception_fireplace',
      title: 'Roman Travertine Linear Fireplace',
      getActionText: () => this.fireplaceOn ? 'Extinguish Linear Hearth Flame' : 'Ignite Linear Hearth Flame',
      meshes: [firebox, hearthWall],
      pos: new THREE.Vector3(-5.4, 0.9, -0.2),
      radius: 3.0,
      onInteract: () => {
        this.fireplaceOn = !this.fireplaceOn;
        if (this.callbacks.onStateChange) this.callbacks.onStateChange('fire', this.fireplaceOn, this.fireplaceOn ? 'Linear Travertine Fireplace Lit' : 'Fireplace Extinguished');
      }
    });

    // 2. CORONA-SCULPTED BOUCLÉ SECTIONAL SOFA + CHUNKY WOVEN WOOL RUG + ROUNDED TRAVERTINE TABLE
    const rug = new THREE.Mesh(
      makeRoundedSlabGeo(4.4, 3.8, 0.032, 0.08, 0.008),
      new THREE.MeshPhysicalMaterial({
        map: this.rugMaps.map,
        normalMap: this.rugMaps.normalMap,
        normalScale: new THREE.Vector2(1.15, 1.15),
        roughnessMap: this.rugMaps.roughnessMap,
        color: 0xECE3D4,
        roughness: 1.0,
        sheen: 0.56,
        sheenRoughness: 0.78,
        sheenColor: new THREE.Color(0xF5ECDC),
        envMapIntensity: 0.34
      })
    );
    rug.position.set(-2.5, 0.002, 0.15);
    rug.receiveShadow = true;
    this.scene.add(rug);

    // Sculpted Pillowed Cream Bouclé Sectional (beveled individual modules + plush backrests + linen throw pillows!)
    const sofaGroup = new THREE.Group();
    const darkPlinthMat = new THREE.MeshStandardMaterial({ color: 0x2A2018, roughness: 0.65 });
    const plinth1 = new THREE.Mesh(new THREE.BoxGeometry(3.05, 0.07, 0.98), darkPlinthMat);
    plinth1.position.set(-2.1, 0.035, 1.35);
    const plinth2 = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.07, 1.92), darkPlinthMat);
    plinth2.position.set(-0.98, 0.035, 0.32);
    sofaGroup.add(plinth1, plinth2);

    // Three plush beveled seat modules along back run + two side chaise modules (ZERO sharp Lego edges!)
    // Round the edges continuously and crown each upholstered panel.
    function cushion(w,d,h,r,loose=false) {
      const g=new THREE.BoxGeometry(w,h,d,24,16,20);
      const pos=g.attributes.position, normal=g.attributes.normal;
      const half=new THREE.Vector3(w,h,d).multiplyScalar(.5);
      const core=half.clone().addScalar(-r), min=core.clone().negate();
      const p=new THREE.Vector3(), q=p.clone(), n=p.clone();
      for(let i=0;i<pos.count;i++){
        p.fromBufferAttribute(pos,i);
        q.copy(p).clamp(min,core);
        n.subVectors(p,q).normalize();
        p.copy(q).addScaledVector(n,r);
        const x=p.x/half.x,y=p.y/half.y,z=p.z/half.z;
        const crown=(1-x*x)*(1-z*z)*Math.abs(n.y)+(1-y*y)*((1-x*x)*Math.abs(n.z)+(1-z*z)*Math.abs(n.x));
        const fold = loose ? 0.0018 * Math.sin(x * 5.2 + y * 3.1) * Math.pow(Math.abs(y), 3) : 0;
        p.addScaledVector(n,crown*(loose ? .049:.021)+fold);
        pos.setXYZ(i,p.x,p.y+h/2,p.z);
        normal.setXYZ(i,n.x,n.y,n.z);
      }
      g.computeVertexNormals();
      return g;
    }
    const seatModGeo = cushion(1.02, 1.04, 0.38, 0.13);
    [-3.12, -2.08, -1.04].forEach((sx) => {
      const m = new THREE.Mesh(seatModGeo, this.mats.boucleCream);
      m.position.set(sx, 0.06, 1.35);
      m.castShadow = true; m.receiveShadow = true;
      sofaGroup.add(m);
    });
    const sideModGeo = cushion(1.04, 0.98, 0.38, 0.13);
    [0.32, -0.66].forEach((sz) => {
      const m = new THREE.Mesh(sideModGeo, this.mats.boucleCream);
      m.position.set(-1.02, 0.06, sz);
      m.castShadow = true; m.receiveShadow = true;
      sofaGroup.add(m);
    });

    // Plump rounded backrests & curved armrest bolster
    const backModGeo = cushion(1.00, 0.34, 0.44, 0.135);
    [-3.10, -2.08, -1.06].forEach((bx) => {
      const b = new THREE.Mesh(backModGeo, this.mats.boucleCream);
      b.position.set(bx, 0.36, 1.72);
      b.castShadow = true; b.receiveShadow = true;
      sofaGroup.add(b);
    });
    const sideBackGeo = cushion(0.32, 1.92, 0.44, 0.135);
    const sb = new THREE.Mesh(sideBackGeo, this.mats.boucleCream);
    sb.position.set(-0.56, 0.36, 0.34);
    sb.receiveShadow = sb.castShadow = true;
    const armBolster = new THREE.Mesh(cushion(0.30, 1.04, 0.46, 0.13), this.mats.boucleCream);
    armBolster.position.set(-3.60, 0.18, 1.35);
    armBolster.castShadow = true;
    sofaGroup.add(sb, armBolster);

    // Curated mixed-tone architectural throw cushions (cream bouclé, oatmeal linen & deep espresso accent) with natural slouch!
    const pillowStdGeo = cushion(0.48, 0.16, 0.44, 0.072, true);
    const pillowAccentGeo = cushion(0.40, 0.14, 0.36, 0.064, true);
    const pillowLumbarGeo = cushion(0.54, 0.15, 0.30, 0.062, true);
    [
      { geo: pillowStdGeo, mat: this.mats.linenPillow,    pos: [-3.08, 0.42, 1.48], rot: [0.22, 0.28, 0.06] },
      { geo: pillowAccentGeo, mat: this.mats.espressoPillow, pos: [-2.72, 0.41, 1.37], rot: [0.28, -0.14, -0.08] },
      { geo: pillowLumbarGeo, mat: this.mats.sandPillow,  pos: [-2.02, 0.41, 1.46], rot: [0.20, 0.06, 0.03] },
      { geo: pillowStdGeo, mat: this.mats.linenPillow,    pos: [-1.24, 0.42, 1.44], rot: [0.22, -0.32, -0.07] },
      { geo: pillowAccentGeo, mat: this.mats.espressoPillow, pos: [-0.82, 0.41, 0.94], rot: [0.24, -1.24, 0.06] },
      { geo: pillowStdGeo, mat: this.mats.sandPillow,     pos: [-0.82, 0.42, -0.18], rot: [0.20, -1.48, -0.05] }
    ].forEach(({ geo, mat, pos, rot }) => {
      const p = new THREE.Mesh(geo, mat);
      p.position.set(...pos);
      p.rotation.set(rot[0], rot[1], rot[2], 'YXZ');
      p.receiveShadow = p.castShadow = true;
      sofaGroup.add(p);
    });

    this.scene.add(sofaGroup);
    this._registerInteractable({
      id:'sofa', title:'Living room sofa', pos:new THREE.Vector3(-2.08,.47,1.35),
      radius:2.4, meshes:sofaGroup.children,
      getActionText:() => this.seated ? 'Stand up' : 'Sit and face the fireplace',
      onInteract:() => this.toggleSeat()
    });
    // Grounded soft contact AO shadows resting right above the 32 mm woven wool rug (never muddying the whole rug!)
    const rugSurface = rug.position.y + 0.032 + 0.002;
    this._addShadowDecal(-2.10, 1.35, 3.65, 1.42, rugSurface, 0.46);
    this._addShadowDecal(-0.98, 0.32, 1.48, 2.52, rugSurface, 0.46);
    this.colliders.push(
      { minX: -3.75, maxX: -0.45, minZ: 0.8, maxZ: 1.95 },
      { minX: -1.55, maxX: -0.42, minZ: -0.7, maxZ: 1.35 }
    );

    // Sculpted Dual-Tier Travertine & Smoked-Walnut Pebble Coffee Tables + Ceramic Vessels & Art Books
    const tableTop = new THREE.Mesh(makeRoundedSlabGeo(1.42, 0.98, 0.085, 0.28, 0.020), this.mats.travertine);
    tableTop.position.set(-2.55, 0.34, -0.05);
    tableTop.castShadow = true; tableTop.receiveShadow = true;
    const tableBase = new THREE.Mesh(new THREE.CylinderGeometry(0.30, 0.34, 0.34, 28), this.mats.travertine);
    tableBase.scale.set(1.25, 1, 0.82);
    tableBase.position.set(-2.55, 0.17, -0.05);
    tableBase.castShadow = true;
    // Secondary organic nesting walnut-oak pebble side table (reference-reel dual-tier aesthetic)
    const nestTop = new THREE.Mesh(makeRoundedSlabGeo(0.76, 0.66, 0.065, 0.28, 0.016), this.mats.flutedWalnut);
    nestTop.position.set(-1.76, 0.24, -0.34);
    nestTop.rotation.y = 0.24;
    nestTop.castShadow = true; nestTop.receiveShadow = true;
    const nestBase = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.21, 0.24, 22), this.mats.flutedWalnut);
    nestBase.position.set(-1.76, 0.12, -0.34);
    nestBase.castShadow = true;

    // Sculpted speckled stoneware ceramic amphora vase + woven-linen coffee-table art books + glazed stoneware bowl
    const vasePts = [
      new THREE.Vector2(0.06, 0), new THREE.Vector2(0.115, 0.08),
      new THREE.Vector2(0.105, 0.18), new THREE.Vector2(0.055, 0.25), new THREE.Vector2(0.065, 0.28)
    ];
    const vase = new THREE.Mesh(new THREE.LatheGeometry(vasePts, 28), this.mats.ceramicVase);
    vase.position.set(-2.86, 0.425, -0.14);
    vase.castShadow = true; vase.receiveShadow = true;
    const bookDarkMat = new THREE.MeshPhysicalMaterial({
      map: this.slubLinenMaps.map, normalMap: this.slubLinenMaps.normalMap, normalScale: new THREE.Vector2(0.65, 0.65),
      roughnessMap: this.slubLinenMaps.roughnessMap, color: 0x3D352E, roughness: 1.0, sheen: 0.35, sheenRoughness: 0.75
    });
    const bookLightMat = new THREE.MeshPhysicalMaterial({
      map: this.slubLinenMaps.map, normalMap: this.slubLinenMaps.normalMap, normalScale: new THREE.Vector2(0.62, 0.62),
      roughnessMap: this.slubLinenMaps.roughnessMap, color: 0xEAE2D6, roughness: 1.0, sheen: 0.40, sheenRoughness: 0.74
    });
    const pagesMat = new THREE.MeshStandardMaterial({ color: 0xF5EFE4, roughness: 0.90 });
    const book1 = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.032, 0.24), bookDarkMat);
    book1.position.set(-2.45, 0.44, 0.08); book1.rotation.y = 0.08;
    book1.castShadow = true; book1.receiveShadow = true;
    const book1Pages = new THREE.Mesh(new THREE.BoxGeometry(0.305, 0.024, 0.232), pagesMat);
    book1Pages.position.set(0.008, 0, 0);
    book1.add(book1Pages);
    const book2 = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.028, 0.21), bookLightMat);
    book2.position.set(-2.44, 0.47, 0.07); book2.rotation.y = -0.04;
    book2.castShadow = true; book2.receiveShadow = true;
    const book2Pages = new THREE.Mesh(new THREE.BoxGeometry(0.266, 0.020, 0.202), pagesMat);
    book2Pages.position.set(0.008, 0, 0);
    book2.add(book2Pages);
    const bowlPts = [
      new THREE.Vector2(0.001, 0), new THREE.Vector2(0.072, 0),
      new THREE.Vector2(0.118, 0.028), new THREE.Vector2(0.132, 0.062),
      new THREE.Vector2(0.122, 0.064), new THREE.Vector2(0.092, 0.022), new THREE.Vector2(0.001, 0.018)
    ];
    const bowl = new THREE.Mesh(new THREE.LatheGeometry(bowlPts, 28), this.mats.ceramicBowl);
    bowl.position.set(-2.12, 0.425, -0.18);
    bowl.castShadow = true; bowl.receiveShadow = true;
    this.scene.add(tableTop, tableBase, nestTop, nestBase, vase, book1, book2, bowl);
    this._addShadowDecal(-2.55, -0.05, 1.68, 1.24, rugSurface, 0.42);
    this._addShadowDecal(-1.76, -0.34, 0.96, 0.86, rugSurface, 0.38);
    this._addShadowDecal(-2.86, -0.14, 0.34, 0.30, 0.427, 0.52);
    this._addShadowDecal(-2.45, 0.08, 0.50, 0.40, 0.427, 0.48);
    this._addShadowDecal(-2.12, -0.18, 0.32, 0.30, 0.427, 0.48);
    this.colliders.push({ minX: -3.28, maxX: -1.42, minZ: -0.68, maxZ: 0.45 });

    // 3. 3-TIER SPARKLING FLUTED-CRYSTAL & BRUSHED-BRASS CHANDELIER (matches reception.jpg!)
    const chandGroup = new THREE.Group();
    chandGroup.position.set(1.38, this.ceilH, 2.12);
    chandGroup.scale.setScalar(.73);
    const canopy = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.10, 0.04, 18), this.mats.brushedBrass);
    canopy.position.y = -0.02;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.72, 10), this.mats.brushedBrass);
    stem.position.y = -0.36;
    chandGroup.add(canopy, stem);

    this.chandelierCrystalMats = [];
    const crystalGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0xFFF5E4, transparent: true, opacity: 0.58, roughness: 0.06, metalness: 0.1,
      clearcoat: 1.0, emissive: new THREE.Color(0xFFD696), emissiveIntensity: 0.45, envMapIntensity: 2.4
    });
    this.chandelierCrystalMats.push(crystalGlassMat);
    const rodGeo = new THREE.CylinderGeometry(0.011, 0.011, 0.19, 8);

    [
      { rad: 0.62, y: -0.62, rods: 44 },
      { rad: 0.44, y: -0.82, rods: 32 },
      { rad: 0.25, y: -1.00, rods: 20 }
    ].forEach(({ rad, y, rods }) => {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(rad, 0.018, 10, 42).rotateX(Math.PI / 2), this.mats.brushedBrass);
      ring.position.y = y + 0.08;
      chandGroup.add(ring);
      // Individual fluted crystal glass rods around each tier
      const instRods = new THREE.InstancedMesh(rodGeo, crystalGlassMat, rods);
      const dummy = new THREE.Object3D();
      for (let r = 0; r < rods; r++) {
        const a = (r / rods) * Math.PI * 2;
        dummy.position.set(Math.cos(a) * rad, y, Math.sin(a) * rad);
        dummy.updateMatrix();
        instRods.setMatrixAt(r, dummy.matrix);
      }
      chandGroup.add(instRods);
    });
    // Warm inner glowing bulb core
    const coreGlowMat = new THREE.MeshBasicMaterial({ color: 0xFFEBC4 });
    this.chandelierCrystalMats.push(coreGlowMat);
    const coreOrb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 10), coreGlowMat);
    coreOrb.position.y = -0.78;
    chandGroup.add(coreOrb);
    this.scene.add(chandGroup);

    const recLight = new THREE.PointLight(0xFFD599, 1.15, 12);
    recLight.position.set(1.38, this.ceilH - 0.68, 2.12);
    this.scene.add(recLight);
    this.mainLightList.push({ light: recLight, base: 1.15 });

    // Wall Smart Switch beside Cinema Portal
    this._buildWallLightSwitch(-3.55, 1.35, 3.66, Math.PI, 'Reception');

    // Interactive 2-Bone Analytical Inverse Kinematics (IK) Sculptural Brass Architect Floor Lamp!
    this._buildIKArchitectLamp();

    // Architectural Recessed Brushed-Brass Ceiling Downlight Cans + Gallery Textured Canvas Art
    const spotBezelGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.014, 14);
    const spotLensMat = new THREE.MeshBasicMaterial({ color: 0xFFF2D6 });
    [[-4.9, -2.6], [-4.9, 2.6], [0.0, -2.6], [0.0, 2.6], [3.2, -2.4], [6.6, -2.4], [3.2, 2.2], [6.6, 2.2]].forEach(([dx, dz]) => {
      const bezel = new THREE.Mesh(spotBezelGeo, this.mats.brushedBrass);
      bezel.position.set(dx, this.ceilH - 0.245, dz);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.036, 12).rotateX(Math.PI / 2), spotLensMat);
      lens.position.set(dx, this.ceilH - 0.254, dz);
      this.ceilingGroup.add(bezel, lens);
    });

    // Large Framed Minimalist Plaster-Relief Gallery Artwork on South Reception Wall
    const artCanvas = document.createElement('canvas');
    artCanvas.width = 256; artCanvas.height = 320;
    const actx = artCanvas.getContext('2d');
    const ag = actx.createLinearGradient(0, 0, 256, 320);
    ag.addColorStop(0, '#E8DFD1'); ag.addColorStop(0.55, '#D2C2AE'); ag.addColorStop(1, '#AE9579');
    actx.fillStyle = ag; actx.fillRect(0, 0, 256, 320);
    actx.strokeStyle = 'rgba(54, 42, 30, 0.34)'; actx.lineWidth = 10;
    actx.beginPath(); actx.arc(138, 152, 74, 0.2, Math.PI * 1.65); actx.stroke();
    actx.fillStyle = 'rgba(42, 62, 98, 0.16)'; actx.fillRect(36, 186, 112, 86);
    const artTex = new THREE.CanvasTexture(artCanvas);
    artTex.colorSpace = THREE.SRGBColorSpace;
    const artFrame = new THREE.Mesh(new THREE.BoxGeometry(1.48, 1.84, 0.045), this.mats.darkBronze);
    artFrame.position.set(-4.65, 1.82, 3.65);
    const artPlane = new THREE.Mesh(new THREE.PlaneGeometry(1.38, 1.74), new THREE.MeshStandardMaterial({ map: artTex, roughness: 0.85 }));
    artPlane.rotation.y = Math.PI;
    artPlane.position.set(-4.65, 1.82, 3.622);
    this.scene.add(artFrame, artPlane);
  }

  // =========================================================================
  // INTERACTIVE 2-BONE ANALYTICAL INVERSE KINEMATICS (IK) BRASS ARCHITECT LAMP
  // Smoothly computes shoulder + elbow joint angles via Law of Cosines to aim
  // the sculpted brass head between Reading, Coffee Table & Gallery presets!
  // =========================================================================
  _buildIKArchitectLamp() {
    // Prominent sculptural placement between bouclé sofa arm & Roman travertine fireplace
    const basePos = new THREE.Vector3(-3.97, 0, 2.12);
    const group = new THREE.Group();
    group.position.copy(basePos);

    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.22, 0.08, 24), this.mats.travertine);
    plinth.position.y = 0.04;
    plinth.castShadow = true;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.020, 0.024, 0.96, 12), this.mats.brushedBrass);
    stem.position.y = 0.52;
    const shoulderOrb = new THREE.Mesh(new THREE.SphereGeometry(0.038, 14, 12), this.mats.darkBronze);
    shoulderOrb.position.y = 1.00;
    group.add(plinth, stem, shoulderOrb);

    const L1 = 0.80, L2 = 0.70;
    const shoulder = new THREE.Group();
    shoulder.position.set(0, 1.00, 0);
    const arm1 = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.017, L1, 10), this.mats.brushedBrass);
    arm1.position.y = L1 * 0.5;
    shoulder.add(arm1);

    const elbow = new THREE.Group();
    elbow.position.set(0, L1, 0);
    const elbowOrb = new THREE.Mesh(new THREE.SphereGeometry(0.032, 12, 10), this.mats.darkBronze);
    const arm2 = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, L2, 10), this.mats.brushedBrass);
    arm2.position.y = L2 * 0.5;
    elbow.add(elbowOrb, arm2);

    const head = new THREE.Group();
    head.position.set(0, L2, 0);
    const shadeOuterMat = new THREE.MeshPhysicalMaterial({
      color: 0x2F251E, roughness: 0.32, metalness: 0.82, clearcoat: 0.35, clearcoatRoughness: 0.28, envMapIntensity: 1.5, side: THREE.FrontSide
    });
    const shadeInnerMat = new THREE.MeshStandardMaterial({ color: 0xC89858, roughness: 0.36, metalness: 0.72, side: THREE.BackSide });
    const shade = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.20, 64, 1, true), shadeOuterMat);
    shade.position.y = -0.06;
    const shadeInner = new THREE.Mesh(new THREE.ConeGeometry(0.176, 0.196, 64, 1, true), shadeInnerMat);
    shadeInner.position.y = -0.06;
    const shadeCap = new THREE.Mesh(new THREE.CircleGeometry(0.025, 24).rotateX(-Math.PI / 2), shadeOuterMat);
    shadeCap.position.y = 0.04;
    const shadeRim = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.008, 12, 64).rotateX(Math.PI / 2), this.mats.brushedBrass);
    shadeRim.position.y = -0.16;
    const innerGlow = new THREE.Mesh(
      new THREE.SphereGeometry(0.042, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0xFFE6B4 })
    );
    innerGlow.position.y = -0.08;
    const lampLight = new THREE.PointLight(0xFFD694, 1.25, 6.2);
    lampLight.position.set(0, -0.18, 0);
    head.add(shade, shadeInner, shadeCap, shadeRim, innerGlow, lampLight);

    elbow.add(head);
    shoulder.add(elbow);
    group.add(shoulder);
    this.scene.add(group);
    this._addShadowDecal(basePos.x, basePos.z, 0.58, 0.58);

    const presets = [
      { name: 'Sofa Reading Mode', target: new THREE.Vector3(0.84, 1.50, -0.35) },
      { name: 'Coffee Table Sculptural Focus', target: new THREE.Vector3(1.06, 1.26, -0.78) },
      { name: 'Hearth & Gallery Uplight', target: new THREE.Vector3(-0.32, 2.04, -0.45) }
    ];
    this.ikLamp = {
      group,
      shoulder,
      elbow,
      head,
      L1,
      L2,
      presets,
      presetIdx: 0,
      curTarget: presets[0].target.clone()
    };

    this._registerInteractable({
      id: 'ik_architect_lamp',
      title: '2-Bone IK Articulated Brass Floor Lamp',
      getActionText: () => {
        const nextIdx = (this.ikLamp.presetIdx + 1) % this.ikLamp.presets.length;
        return `Articulate IK Lamp → ${this.ikLamp.presets[nextIdx].name}`;
      },
      meshes: [plinth, stem, arm1, arm2, shade],
      pos: new THREE.Vector3(basePos.x, 1.25, basePos.z),
      radius: 2.9,
      onInteract: () => {
        this.ikLamp.presetIdx = (this.ikLamp.presetIdx + 1) % this.ikLamp.presets.length;
        const p = this.ikLamp.presets[this.ikLamp.presetIdx];
        if (this.callbacks.onStateChange) this.callbacks.onStateChange('ikLamp', true, `IK Architect Lamp: ${p.name}`);
      }
    });
  }

  _buildInteractiveChefKitchen() {
    // =========================================================================
    // CHEF'S INTERACTIVE TRAVERTINE & FLUTED-OAK SKY KITCHEN (x: +1.6..+8.4)
    // Walk up and operate:
    //  1) Brushed-Brass Island Gooseneck Faucet & Sink
    //  2) Sub-Zero French-Door Stainless/Oak Fridge (Swings Open + Cold LED Shelves!)
    //  3) Stacked Gaggenau Dark-Bronze Wall Ovens (Cavity Light + Hinged Door!)
    //  4) 4-Zone Flush Induction Cooktop + Copper Stockpot & Steam
    //  5) 4 Upper Fluted-Oak Glassware Cabinets + Tall Pantry + 2 Soft-Close Drawers
    //  6) Brushed-Brass Smart Wall Light Panel
    // =========================================================================

    // --- A. MONOLITHIC CHAMFERED WATERFALL TRAVERTINE ISLAND (Center x = 5.1, z = -0.35) ---
    const ix = 5.1, iz = -0.35, iw = 3.25, id = 1.18, ih = 0.94;
    // Chamfered mitered travertine countertop slabs around undermount sink basin
    const counterL = new THREE.Mesh(makeRoundedSlabGeo(1.18, id, 0.08, 0.025, 0.012), this.mats.travertine);
    counterL.position.set(ix - 1.035, ih - 0.08, iz);
    const counterR = new THREE.Mesh(makeRoundedSlabGeo(1.22, id, 0.08, 0.025, 0.012), this.mats.travertine);
    counterR.position.set(ix + 1.015, ih - 0.08, iz);
    const counterF = new THREE.Mesh(makeRoundedSlabGeo(0.87, 0.34, 0.08, 0.018, 0.010), this.mats.travertine);
    counterF.position.set(ix - 0.02, ih - 0.08, iz - 0.42);
    const counterB = new THREE.Mesh(makeRoundedSlabGeo(0.87, 0.34, 0.08, 0.018, 0.010), this.mats.travertine);
    counterB.position.set(ix - 0.02, ih - 0.08, iz + 0.42);

    // Beveled waterfall mitered travertine side legs + front panel
    const legL = new THREE.Mesh(makeRoundedSlabGeo(0.095, id, ih - 0.01, 0.02, 0.010), this.mats.travertine);
    legL.position.set(ix - iw * 0.5 + 0.048, 0, iz);
    const legR = legL.clone();
    legR.position.x = ix + iw * 0.5 - 0.048;
    const frontApron = new THREE.Mesh(new THREE.BoxGeometry(iw - 0.18, ih - 0.08, 0.72), this.mats.travertine);
    frontApron.position.set(ix, (ih - 0.08) * 0.5, iz - 0.16);

    [counterL, counterR, counterF, counterB, legL, legR, frontApron].forEach((m) => {
      m.castShadow = true;
      m.receiveShadow = true;
      this.scene.add(m);
    });

    // Recessed Dark-Bronze Base Plinth + Warm 2700K Toe-Kick LED Strip + Mitered Brass Waterfall Edge Trim
    const toeKickPlinth = new THREE.Mesh(new THREE.BoxGeometry(iw - 0.22, 0.065, id - 0.22), this.mats.darkBronze);
    toeKickPlinth.position.set(ix, 0.032, iz);
    const toeKickLedMat = this._makeCoveMat(1.55);
    const toeKickLedF = new THREE.Mesh(new THREE.BoxGeometry(iw - 0.24, 0.016, 0.025), toeKickLedMat);
    toeKickLedF.position.set(ix, 0.052, iz - id * 0.5 + 0.09);
    const toeKickLedB = toeKickLedF.clone();
    toeKickLedB.position.z = iz + id * 0.5 - 0.09;
    const brassEdgeF = new THREE.Mesh(new THREE.BoxGeometry(iw + 0.01, 0.014, 0.014), this.mats.brushedBrass);
    brassEdgeF.position.set(ix, ih - 0.004, iz - id * 0.5 - 0.002);
    const brassEdgeB = brassEdgeF.clone();
    brassEdgeB.position.z = iz + id * 0.5 + 0.002;
    this.scene.add(toeKickPlinth, toeKickLedF, toeKickLedB, brassEdgeF, brassEdgeB);
    this._addShadowDecal(ix, iz, iw + 0.45, id + 0.45);
    this.colliders.push({ minX: ix - iw * 0.5 - 0.18, maxX: ix + iw * 0.5 + 0.18, minZ: iz - id * 0.5 - 0.25, maxZ: iz + id * 0.5 + 0.18 });

    // Undermount Brushed-Steel Sink Basin & Rising Water Surface
    const sinkBox = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.24, 0.50), this.mats.stainlessSteel);
    sinkBox.position.set(ix - 0.02, ih - 0.20, iz);
    this.scene.add(sinkBox);

    this.kitchenSinkWater = new THREE.Mesh(
      new THREE.PlaneGeometry(0.78, 0.46).rotateX(-Math.PI / 2),
      this.mats.waterStream
    );
    this.kitchenSinkWater.position.set(ix - 0.02, ih - 0.26, iz);
    this.kitchenSinkWater.visible = false;
    this.scene.add(this.kitchenSinkWater);

    // 1. WALK-BY INTERACTIVE BRUSHED-BRASS GOOSENECK FAUCET
    const fx = ix - 0.02, fz = iz + 0.28;
    const faucetGroup = new THREE.Group();
    faucetGroup.position.set(fx, ih, fz);

    const fBase = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.18, 16), this.mats.brushedBrass);
    fBase.position.y = 0.09;
    faucetGroup.add(fBase);

    // Curved gooseneck tube
    const gooseCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.17, 0),
      new THREE.Vector3(0, 0.42, -0.02),
      new THREE.Vector3(0, 0.46, -0.15),
      new THREE.Vector3(0, 0.33, -0.24)
    ]);
    const gooseSpout = new THREE.Mesh(new THREE.TubeGeometry(gooseCurve, 20, 0.016, 12, false), this.mats.brushedBrass);
    gooseSpout.castShadow = true;
    faucetGroup.add(gooseSpout);

    // Articulated Mixer Lever Handle (rotates physically when toggled!)
    this.kitchenFaucetLever = new THREE.Group();
    this.kitchenFaucetLever.position.set(0.04, 0.09, 0);
    const leverPin = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.10, 8), this.mats.brushedBrass);
    leverPin.position.y = 0.04;
    this.kitchenFaucetLever.add(leverPin);
    faucetGroup.add(this.kitchenFaucetLever);

    // 3D Flowing Crystal Water Column + Splash Droplets
    this.kitchenWaterStream = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.016, 0.52, 12), this.mats.waterStream);
    this.kitchenWaterStream.position.set(0, 0.07, -0.24);
    this.kitchenWaterStream.visible = false;
    faucetGroup.add(this.kitchenWaterStream);

    this.kitchenDroplets = [];
    for (let i = 0; i < 16; i++) {
      const drop = new THREE.Mesh(new THREE.SphereGeometry(0.009, 6, 6), this.mats.waterStream);
      drop.visible = false;
      faucetGroup.add(drop);
      this.kitchenDroplets.push({ mesh: drop, phase: i / 16, angle: i * 1.9 });
    }
    this.scene.add(faucetGroup);

    this._registerInteractable({
      id: 'faucet_kitchen',
      title: 'Brushed-Brass Gooseneck Island Faucet',
      getActionText: () => this.faucets.kitchen ? 'Turn Off Brass Island Faucet' : 'Turn On Brass Island Faucet Water',
      meshes: [fBase, gooseSpout, leverPin, sinkBox],
      pos: new THREE.Vector3(fx, ih + 0.25, fz - 0.12),
      radius: 2.7,
      onInteract: () => this.toggleFaucet('kitchen')
    });

    // 2. TWO WALK-BY SOFT-CLOSE ISLAND DRAWERS (Chef Side z = iz + 0.59)
    ['d1', 'd2'].forEach((dKey, idx) => {
      const dx = ix - 0.95 + idx * 1.90;
      const dGroup = new THREE.Group();
      dGroup.position.set(dx, 0.56, iz + 0.55);

      const face = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.34, 0.04), this.mats.flutedOak);
      const pull = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.022, 0.04), this.mats.brushedBrass);
      pull.position.set(0, 0.11, 0.03);
      const tray = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.14, 0.48), this.mats.flutedWalnut);
      tray.position.set(0, -0.06, -0.24);
      // Silver cutlery blocks inside tray
      for (let k = -2; k <= 2; k++) {
        const utensil = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.02, 0.28), this.mats.stainlessSteel);
        utensil.position.set(k * 0.16, 0.02, -0.24);
        dGroup.add(utensil);
      }
      dGroup.add(face, pull, tray);
      this.scene.add(dGroup);
      this[`mesh_${dKey}`] = dGroup;
      this[`baseZ_${dKey}`] = iz + 0.55;

      this._registerInteractable({
        id: `island_${dKey}`,
        title: `Soft-Close Waterfall Island Drawer ${idx + 1}`,
        getActionText: () => this.cabinets[dKey] ? 'Close Soft-Close Cutlery Drawer' : 'Slide Open Soft-Close Cutlery Drawer',
        meshes: [face, pull],
        pos: new THREE.Vector3(dx, 0.65, iz + 0.6),
        radius: 2.6,
        onInteract: () => this.toggleCabinet(dKey, `Island Cutlery Drawer ${idx + 1}`)
      });
    });

    // 3 Sculpted Curved Saddle-Cognac Leather & Brushed-Brass Barstools on Ocean Side of Island
    [-0.95, 0, 0.95].forEach((bx) => {
      const sg = new THREE.Group();
      sg.position.set(ix + bx, 0, iz - 0.86);
      const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.19, 0.065, 24), this.mats.cognacLeather);
      seat.scale.set(1.06, 1, 0.96);
      seat.position.y = 0.66;
      seat.castShadow = true;
      const backrest = new THREE.Mesh(
        new THREE.CylinderGeometry(0.21, 0.21, 0.20, 20, 1, true, -Math.PI * 0.38, Math.PI * 0.76),
        this.mats.cognacLeather
      );
      backrest.material = this.mats.cognacLeather.clone();
      backrest.material.side = THREE.DoubleSide;
      backrest.rotation.y = Math.PI;
      backrest.position.set(0, 0.78, 0);
      const footrest = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.008, 8, 24).rotateX(Math.PI / 2), this.mats.brushedBrass);
      footrest.position.y = 0.24;
      [[-0.15, -0.15], [0.15, -0.15], [-0.15, 0.15], [0.15, 0.15]].forEach(([lx, lz]) => {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.009, 0.66, 8), this.mats.brushedBrass);
        leg.position.set(lx, 0.33, lz);
        sg.add(leg);
      });
      sg.add(seat, backrest, footrest);
      this.scene.add(sg);
      this._addShadowDecal(ix + bx, iz - 0.86, 0.56, 0.56);
    });

    // Linear Brushed-Brass Suspension Lamp over Kitchen Island
    const linBar = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.055, 0.07), this.mats.brushedBrass);
    linBar.position.set(ix, 2.25, iz);
    this.kitchenPendantStrip = new THREE.Mesh(new THREE.BoxGeometry(2.30, 0.015, 0.05), new THREE.MeshBasicMaterial({ color: 0xFFE6B3 }));
    this.kitchenPendantStrip.position.set(ix, 2.218, iz);
    const wire1 = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, this.ceilH - 2.25, 6), this.mats.brushedBrass);
    wire1.position.set(ix - 0.85, (this.ceilH + 2.25) * 0.5, iz);
    const wire2 = wire1.clone();
    wire2.position.x = ix + 0.85;
    this.scene.add(linBar, this.kitchenPendantStrip, wire1, wire2);

    const kLight = new THREE.PointLight(0xFFD89C, 1.08, 11);
    kLight.position.set(ix, 2.12, iz);
    this.scene.add(kLight);
    this.mainLightList.push({ light: kLight, base: 1.08 });

    // --- B. MILLWORK BACK WALL & APPLIANCE TOWER (Along z = +3.35, facing -Z so you walk between Island & Appliances!) ---
    // Layout left-to-right along z = +3.35 (from x = 1.65 to x = 8.15):
    //   [x: 1.70..2.90] Sub-Zero French-Door Stainless/Fluted-Oak Refrigerator!
    //   [x: 2.95..3.85] Stacked Double Gaggenau Dark-Bronze Wall Ovens!
    //   [x: 3.90..7.25] Travertine Counter + Backsplash + Flush Induction Cooktop + 4 Upper Fluted-Oak Glassware Cabinets!
    //   [x: 7.30..8.15] Tall Fluted-Oak Walk-By Pantry Cabinet!
    this.colliders.push({ minX: 1.55, maxX: 8.25, minZ: 2.82, maxZ: 3.85 });

    // 3. WALK-BY INTERACTIVE SUB-ZERO FRENCH-DOOR REFRIGERATOR (xCenter = 2.30, zFront = 2.95)
    const fxC = 2.30, fzF = 2.95;
    const fridgeBox = new THREE.Group();
    fridgeBox.position.set(fxC, 0, 3.32);

    // Outer tall fluted oak surround + warm brushed alabaster-steel interior cavity (calibrated for AgX, never blown-out white!)
    const fTopCrown = new THREE.Mesh(new THREE.BoxGeometry(1.22, this.ceilH - 2.25, 0.72), this.mats.flutedOak);
    fTopCrown.position.y = 2.25 + (this.ceilH - 2.25) * 0.5;
    const fBack = new THREE.Mesh(new THREE.BoxGeometry(1.18, 2.24, 0.06), new THREE.MeshStandardMaterial({ color: 0xCFC6B8, roughness: 0.46, metalness: 0.14 }));
    fBack.position.set(0, 1.12, 0.32);
    const fSideL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.24, 0.68), this.mats.flutedOak);
    fSideL.position.set(-0.585, 1.12, 0);
    const fSideR = fSideL.clone();
    fSideR.position.x = 0.585;
    const fFreezerDrawer = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.68, 0.06), this.mats.stainlessSteel);
    fFreezerDrawer.position.set(0, 0.35, -0.35);
    const fFreezerPull = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.025, 0.05), this.mats.brushedBrass);
    fFreezerPull.position.set(0, 0.58, -0.39);
    fridgeBox.add(fTopCrown, fBack, fSideL, fSideR, fFreezerDrawer, fFreezerPull);

    // Interior Balanced 4000K Neutral-Warm LED Light + Stocked Glass Shelves (San Pellegrino bottles, lemons, carafe!)
    this.fridgeLight = new THREE.PointLight(0xFFF3E2, 0, 2.8);
    this.fridgeLight.position.set(0, 1.55, -0.05);
    fridgeBox.add(this.fridgeLight);

    this.fridgeLedStrips = new THREE.Mesh(
      new THREE.BoxGeometry(1.06, 0.03, 0.04),
      new THREE.MeshBasicMaterial({ color: 0xEFE5D6 })
    );
    this.fridgeLedStrips.position.set(0, 2.18, -0.10);
    fridgeBox.add(this.fridgeLedStrips);

    // Digital 3°C OLED Telemetry Bar inside top of fridge
    const oledBar = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.05, 0.03), new THREE.MeshBasicMaterial({ color: 0xE2B272 }));
    oledBar.position.set(0, 2.12, 0.28);
    fridgeBox.add(oledBar);

    // Glass bottles request a full transmission render even when both steel
    // doors occlude them. Keep the original materials and draw on first motion.
    this.fridgeContents = new THREE.Group();
    this.fridgeContents.visible = false;
    fridgeBox.add(this.fridgeContents);
    const bottleEmeraldMat = new THREE.MeshPhysicalMaterial({ color: 0x15803D, roughness: 0.08, transmission: 0.5, transparent: true, opacity: 0.88 });
    const lemonMat = new THREE.MeshStandardMaterial({ color: 0xFACC15, roughness: 0.45 });
    const carafeMat = new THREE.MeshPhysicalMaterial({ color: 0xFFFBEB, roughness: 0.12, transparent: true, opacity: 0.85 });

    [0.92, 1.32, 1.72].forEach((sy, sIdx) => {
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.02, 0.52), this.mats.clearGlass);
      shelf.position.set(0, sy, 0.02);
      this.fridgeContents.add(shelf);

      if (sIdx === 2) {
        // 4 Sparkling Green Glass Water Bottles
        for (let b = -1.5; b <= 1.5; b += 1) {
          const bot = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.042, 0.26, 12), bottleEmeraldMat);
          bot.position.set(b * 0.16, sy + 0.14, 0.04);
          this.fridgeContents.add(bot);
        }
      } else if (sIdx === 1) {
        // Milk/Juice Carafes + Citrus Bowl
        const carafe = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.065, 0.25, 14), carafeMat);
        carafe.position.set(-0.24, sy + 0.135, 0.02);
        this.fridgeContents.add(carafe);
        for (let l = 0; l < 4; l++) {
          const lem = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 10), lemonMat);
          lem.position.set(0.18 + (l % 2) * 0.09, sy + 0.05, (l < 2 ? -0.04 : 0.05));
          this.fridgeContents.add(lem);
        }
      } else {
        // Lower Crisper Bins
        const binL = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.18, 0.44), this.mats.clearGlass);
        binL.position.set(-0.26, sy + 0.10, 0.02);
        const binR = binL.clone();
        binR.position.x = 0.26;
        this.fridgeContents.add(binL, binR);
      }
    });

    // Articulated Left & Right Hinged French Doors (Pivot around outer edges -0.56 and +0.56!)
    this.fridgePivotL = new THREE.Group();
    this.fridgePivotL.position.set(-0.56, 1.48, -0.35);
    const fDoorL = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.46, 0.06), this.mats.stainlessSteel);
    fDoorL.position.set(0.275, 0, 0);
    fDoorL.castShadow = true;
    const fHandleL = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.96, 0.05), this.mats.brushedBrass);
    fHandleL.position.set(0.50, 0, -0.045);
    this.fridgePivotL.add(fDoorL, fHandleL);
    fridgeBox.add(this.fridgePivotL);

    this.fridgePivotR = new THREE.Group();
    this.fridgePivotR.position.set(0.56, 1.48, -0.35);
    const fDoorR = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.46, 0.06), this.mats.stainlessSteel);
    fDoorR.position.set(-0.275, 0, 0);
    fDoorR.castShadow = true;
    const fHandleR = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.96, 0.05), this.mats.brushedBrass);
    fHandleR.position.set(-0.50, 0, -0.045);
    this.fridgePivotR.add(fDoorR, fHandleR);
    fridgeBox.add(this.fridgePivotR);

    this.scene.add(fridgeBox);

    this._registerInteractable({
      id: 'fridge_main',
      title: 'Sub-Zero Integrated French-Door Refrigerator (3°C)',
      getActionText: () => this.fridgeOpen ? 'Close French-Door Refrigerator' : 'Open French-Door Fridge & Interior LEDs',
      meshes: [fDoorL, fDoorR, fHandleL, fHandleR, fFreezerDrawer],
      pos: new THREE.Vector3(fxC, 1.45, fzF),
      radius: 2.8,
      onInteract: () => this.toggleFridge()
    });

    // 4. WALK-BY INTERACTIVE DOUBLE GAGGENAU DARK-BRONZE WALL OVENS (xCenter = 3.40)
    const oxC = 3.40;
    const ovenCol = new THREE.Group();
    ovenCol.position.set(oxC, 0, 3.32);

    const oBaseCab = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.68, 0.70), this.mats.flutedOak);
    oBaseCab.position.y = 0.34;
    const oTopCab = new THREE.Mesh(new THREE.BoxGeometry(0.92, this.ceilH - 1.98, 0.70), this.mats.flutedOak);
    oTopCab.position.y = 1.98 + (this.ceilH - 1.98) * 0.5;
    const oCavity = new THREE.Mesh(new THREE.BoxGeometry(0.84, 1.26, 0.60), new THREE.MeshStandardMaterial({ color: 0x171412, roughness: 0.4 }));
    oCavity.position.set(0, 1.33, 0.04);
    ovenCol.add(oBaseCab, oTopCab, oCavity);

    // Chrome oven wire racks + copper roasting dish inside cavity
    [0.92, 1.12, 1.56].forEach((ry, ri) => {
      const rack = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.014, 0.46), this.mats.stainlessSteel);
      rack.position.set(0, ry, -0.02);
      ovenCol.add(rack);
      if (ri === 0) {
        const pan = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, 0.30), this.mats.brushedCopper);
        pan.position.set(0, ry + 0.04, -0.02);
        ovenCol.add(pan);
      }
    });

    // Warm 2200K Oven Cavity Light + Glowing Broil Element + OLED 220°C Ring
    this.ovenLight = new THREE.PointLight(0xFF9429, 0, 3.4);
    this.ovenLight.position.set(0, 1.22, -0.10);
    ovenCol.add(this.ovenLight);

    this.ovenDisplayMat = new THREE.MeshBasicMaterial({ color: 0x332922 });
    const ovenCtrlPanel = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.14, 0.04), this.mats.darkBronze);
    ovenCtrlPanel.position.set(0, 1.90, -0.35);
    const ovenOled = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.055, 0.045), this.ovenDisplayMat);
    ovenOled.position.set(0, 1.90, -0.352);
    ovenCol.add(ovenCtrlPanel, ovenOled);

    // Upper Combi-Steam Oven Front + Lower Bottom-Hinged Articulated Main Convection Oven Door!
    const upperOvenGlass = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.48, 0.04), this.mats.smokedGlass);
    upperOvenGlass.position.set(0, 1.58, -0.35);
    ovenCol.add(upperOvenGlass);

    this.ovenDoorPivot = new THREE.Group();
    this.ovenDoorPivot.position.set(0, 0.72, -0.35); // Bottom hinge!
    const lowerOvenFrame = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.58, 0.045), this.mats.smokedGlass);
    lowerOvenFrame.position.set(0, 0.29, 0);
    const ovenHandle = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.025, 0.05), this.mats.brushedBrass);
    ovenHandle.position.set(0, 0.52, -0.04);
    this.ovenDoorPivot.add(lowerOvenFrame, ovenHandle);
    ovenCol.add(this.ovenDoorPivot);

    this.scene.add(ovenCol);

    this._registerInteractable({
      id: 'oven_main',
      title: 'Gaggenau Built-In Convection Oven (220°C)',
      getActionText: () => {
        if (!this.ovenOn) return 'Turn On Wall Oven (220°C) & Cavity Light';
        if (!this.ovenDoorOpen) return 'Open Hinged Smoked-Glass Oven Door';
        return 'Close Oven Door & Power Off';
      },
      meshes: [lowerOvenFrame, ovenHandle, upperOvenGlass, ovenCtrlPanel],
      pos: new THREE.Vector3(oxC, 1.25, 2.95),
      radius: 2.8,
      onInteract: () => this.cycleOven()
    });

    // 5. BACK COUNTER, TRAVERTINE BACKSPLASH, INDUCTION COOKTOP & 4 INTERACTIVE UPPER CABINETS (x: 3.90..7.25)
    const bcX = 5.58, bcW = 3.36;
    const backBase = new THREE.Mesh(new THREE.BoxGeometry(bcW, 0.88, 0.66), this.mats.flutedOak);
    backBase.position.set(bcX, 0.44, 3.34);
    const backTop = new THREE.Mesh(new THREE.BoxGeometry(bcW, 0.06, 0.70), this.mats.travertine);
    backTop.position.set(bcX, 0.91, 3.32);
    const backsplash = new THREE.Mesh(new THREE.BoxGeometry(bcW, 0.78, 0.05), this.mats.travertine);
    backsplash.position.set(bcX, 1.32, 3.64);
    this.scene.add(backBase, backTop, backsplash);

    // Concealed Under-Cabinet LED Backsplash Strip!
    const underCabMat = this._makeCoveMat(1.85);
    const underCabStrip = new THREE.Mesh(new THREE.BoxGeometry(bcW - 0.1, 0.025, 0.04), underCabMat);
    underCabStrip.position.set(bcX, 1.69, 3.42);
    this.scene.add(underCabStrip);
    const bsLight = new THREE.PointLight(0xFFBE66, 1.35, 4.5);
    bsLight.position.set(bcX, 1.55, 3.35);
    this.scene.add(bsLight);
    this.coveLightList.push({ light: bsLight, base: 1.35 });

    // Walk-By Interactive 4-Zone Flush Induction Cooktop + Copper Saucepan
    const cooktop = new THREE.Mesh(
      new THREE.BoxGeometry(0.86, 0.016, 0.50),
      new THREE.MeshPhysicalMaterial({ color: 0x0B0C0F, roughness: 0.08, clearcoat: 1.0 })
    );
    cooktop.position.set(5.58, 0.946, 3.30);
    this.scene.add(cooktop);

    this.inductionRings = [];
    this.inductionMat = new THREE.MeshBasicMaterial({ color: 0x2A1816 });
    [[-0.22, -0.11], [0.22, -0.11], [-0.22, 0.12], [0.22, 0.12]].forEach(([rx, rz]) => {
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.065, 0.092, 24).rotateX(-Math.PI / 2), this.inductionMat);
      ring.position.set(5.58 + rx, 0.956, 3.30 + rz);
      this.scene.add(ring);
      this.inductionRings.push(ring);
    });
    // Genuine Anisotropic Brushed-Copper Chef Stockpot on Front-Left Burner
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.10, 0.13, 24), this.mats.brushedCopper);
    pot.position.set(5.36, 1.02, 3.19);
    const potLid = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.018, 20), this.mats.brushedBrass);
    potLid.position.set(5.36, 1.09, 3.19);
    this.scene.add(pot, potLid);

    this._registerInteractable({
      id: 'cooktop_main',
      title: 'Gaggenau 4-Zone Flush Induction Cooktop',
      getActionText: () => this.cooktopOn ? 'Turn Off Induction Cooktop Zones' : 'Ignite Induction Cooktop Heating Rings',
      meshes: [cooktop, pot, potLid],
      pos: new THREE.Vector3(5.58, 1.0, 3.25),
      radius: 2.7,
      onInteract: () => this.toggleCooktop()
    });

    // 4 Articulated Upper Fluted-Oak Glassware Cabinets (u1, u2, u3, u4)
    const cabW = bcW / 4;
    this.cabShelfLights = {};
    ['u1', 'u2', 'u3', 'u4'].forEach((cKey, idx) => {
      const cx = 3.90 + cabW * (idx + 0.5);
      const boxGroup = new THREE.Group();
      boxGroup.position.set(cx, 2.28, 3.45);

      // Cabinet Carcass Interior + Warm Hidden Shelf LED + Crystal Wine Stemware!
      const cBack = new THREE.Mesh(new THREE.BoxGeometry(cabW - 0.02, 1.16, 0.04), this.mats.flutedWalnut);
      cBack.position.z = 0.18;
      const cShelf1 = new THREE.Mesh(new THREE.BoxGeometry(cabW - 0.04, 0.025, 0.34), this.mats.flutedOak);
      cShelf1.position.y = -0.16;
      const cShelf2 = cShelf1.clone();
      cShelf2.position.y = 0.22;
      const cBot = cShelf1.clone();
      cBot.position.y = -0.56;
      const cTop = cShelf1.clone();
      cTop.position.y = 0.56;
      boxGroup.add(cBack, cShelf1, cShelf2, cBot, cTop);

      // Crystal wine glasses & ceramic plates on shelves
      for (let g = -1; g <= 1; g++) {
        const glassCup = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.022, 0.14, 10), this.mats.clearGlass);
        glassCup.position.set(g * 0.20, -0.07, 0.0);
        const plateStack = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.09, 0.05, 16), this.mats.travertine);
        plateStack.position.set(g * 0.22, -0.51, 0.0);
        boxGroup.add(glassCup, plateStack);
      }

      const shelfGlowStrip = new THREE.Mesh(
        new THREE.BoxGeometry(cabW - 0.08, 0.018, 0.03),
        new THREE.MeshBasicMaterial({ color: 0x3D3126 })
      );
      shelfGlowStrip.position.set(0, 0.53, -0.06);
      boxGroup.add(shelfGlowStrip);
      this.cabShelfLights[cKey] = shelfGlowStrip;

      // Hinged Fluted-Oak Door (Even idx hinges Left, Odd idx hinges Right!)
      const hingeLeft = idx % 2 === 0;
      const pivot = new THREE.Group();
      pivot.position.set(hingeLeft ? -cabW * 0.49 : cabW * 0.49, 0, -0.18);
      const door = new THREE.Mesh(new THREE.BoxGeometry(cabW - 0.015, 1.15, 0.035), this.mats.flutedOak);
      door.position.x = hingeLeft ? cabW * 0.49 : -cabW * 0.49;
      door.castShadow = true;
      const pull = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.22, 0.035), this.mats.brushedBrass);
      pull.position.set(hingeLeft ? cabW * 0.88 : -cabW * 0.88, -0.38, -0.025);
      pivot.add(door, pull);
      boxGroup.add(pivot);

      this.scene.add(boxGroup);
      this[`pivot_${cKey}`] = { pivot, dir: hingeLeft ? 1 : -1 };

      this._registerInteractable({
        id: `cab_${cKey}`,
        title: `Upper Fluted-Oak Glassware Cabinet 0${idx + 1}`,
        getActionText: () => this.cabinets[cKey] ? 'Close Fluted-Oak Cabinet Door' : 'Open Cabinet Door & Shelf LEDs',
        meshes: [door, pull],
        pos: new THREE.Vector3(cx, 1.95, 3.25),
        radius: 2.8,
        onInteract: () => this.toggleCabinet(cKey, `Upper Glassware Cabinet 0${idx + 1}`)
      });
    });

    // 6. TALL WALK-BY PANTRY CABINET (xCenter = 7.72)
    const pxC = 7.72, pW = 0.86;
    const pantryGroup = new THREE.Group();
    pantryGroup.position.set(pxC, 1.45, 3.35);
    const pBack = new THREE.Mesh(new THREE.BoxGeometry(pW, 2.88, 0.05), this.mats.flutedWalnut);
    pBack.position.z = 0.28;
    pantryGroup.add(pBack);

    [-0.9, -0.4, 0.1, 0.6].forEach((sy) => {
      const sh = new THREE.Mesh(new THREE.BoxGeometry(pW - 0.06, 0.03, 0.52), this.mats.flutedOak);
      sh.position.y = sy;
      const jar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.18, 12), this.mats.brushedBrass);
      jar.position.set(-0.14, sy + 0.10, 0);
      const jar2 = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.22, 12), this.mats.travertine);
      jar2.position.set(0.14, sy + 0.12, 0.04);
      pantryGroup.add(sh, jar, jar2);
    });

    const pGlowStrip = new THREE.Mesh(
      new THREE.BoxGeometry(pW - 0.1, 0.025, 0.04),
      new THREE.MeshBasicMaterial({ color: 0x3D3126 })
    );
    pGlowStrip.position.set(0, 1.35, -0.1);
    pantryGroup.add(pGlowStrip);
    this.cabShelfLights.pantry = pGlowStrip;

    const pPivot = new THREE.Group();
    pPivot.position.set(pW * 0.49, 0, -0.32);
    const pDoor = new THREE.Mesh(new THREE.BoxGeometry(pW - 0.02, 2.86, 0.04), this.mats.flutedOak);
    pDoor.position.x = -pW * 0.49;
    pDoor.castShadow = true;
    const pHandle = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.85, 0.045), this.mats.brushedBrass);
    pHandle.position.set(-pW * 0.88, -0.1, -0.035);
    pPivot.add(pDoor, pHandle);
    pantryGroup.add(pPivot);
    this.scene.add(pantryGroup);
    this.pivot_pantry = { pivot: pPivot, dir: -1 };

    this._registerInteractable({
      id: 'cab_pantry',
      title: 'Tall Fluted-Oak Chef Pantry',
      getActionText: () => this.cabinets.pantry ? 'Close Tall Pantry Door' : 'Open Tall Chef Pantry & Shelf LEDs',
      meshes: [pDoor, pHandle],
      pos: new THREE.Vector3(pxC, 1.4, 3.0),
      radius: 2.8,
      onInteract: () => this.toggleCabinet('pantry', 'Tall Fluted-Oak Pantry')
    });

    // Kitchen Wall Smart Switch beside Spa Portal
    this._buildWallLightSwitch(3.85, 1.35, 3.66, Math.PI, 'Kitchen');
  }

  _buildSkyTerrace() {
    // 1. Continuous Warm Oak Slatted Timber Terrace Ceiling Soffit + Bronze Fascia + Warm Cove Light
    const soffitDeck = new THREE.Mesh(new THREE.BoxGeometry(15.2, 0.10, 3.65), this.mats.flutedOak);
    soffitDeck.position.set(1.1, this.ceilH - 0.06, -5.42);
    soffitDeck.receiveShadow = true;
    const fasciaEdge = new THREE.Mesh(new THREE.BoxGeometry(15.24, 0.14, 0.08), this.mats.darkBronze);
    fasciaEdge.position.set(1.1, this.ceilH - 0.08, -7.20);
    if (this.ceilingGroup) this.ceilingGroup.add(soffitDeck, fasciaEdge);
    else this.scene.add(soffitDeck, fasciaEdge);

    // 2. Cantilevered Frameless Champagne-Glass Balustrade with Continuous Recessed Bronze Glass-Shoe Base Channel
    const glassShoe = new THREE.Mesh(new THREE.BoxGeometry(15.1, 0.10, 0.13), this.mats.darkBronze);
    glassShoe.position.set(1.1, 0.03, -7.15);
    const railGlass = new THREE.Mesh(new THREE.BoxGeometry(15.0, 1.08, 0.035), this.mats.clearGlass);
    railGlass.position.set(1.1, 0.60, -7.15);
    const railCap = new THREE.Mesh(new THREE.BoxGeometry(15.08, 0.032, 0.062), this.mats.brushedBrass);
    railCap.position.set(1.1, 1.15, -7.15);
    this.scene.add(glassShoe, railGlass, railCap);

    // 3. Helper for Sculpted Outdoor Travertine & Plump Bouclé Lounge Chairs (matching assets/terrace.jpg!)
    const addTerraceChair = (cx, cz, ry) => {
      const chair = new THREE.Group();
      chair.position.set(cx, -0.015, cz);
      chair.rotation.y = ry;
      const base = new THREE.Mesh(makeRoundedSlabGeo(0.86, 0.88, 0.28, 0.12, 0.03), this.mats.travertine);
      base.position.y = 0.0;
      base.castShadow = true; base.receiveShadow = true;
      const cushion = new THREE.Mesh(makeRoundedSlabGeo(0.80, 0.82, 0.16, 0.12, 0.05), this.mats.boucleCream);
      cushion.position.y = 0.28;
      cushion.castShadow = true;
      const back = new THREE.Mesh(makeRoundedSlabGeo(0.78, 0.22, 0.40, 0.10, 0.06), this.mats.boucleCream);
      back.position.set(0, 0.40, 0.30);
      back.rotation.x = -0.14;
      back.castShadow = true;
      const throwP = new THREE.Mesh(makeRoundedSlabGeo(0.36, 0.14, 0.32, 0.08, 0.045), this.mats.linenPillow);
      throwP.position.set(ry > 0 ? 0.12 : -0.12, 0.44, 0.14);
      throwP.rotation.set(-0.22, ry > 0 ? -0.25 : 0.25, 0);
      chair.add(base, cushion, back, throwP);
      this.scene.add(chair);
      this._addShadowDecal(cx, cz, 1.12, 1.12, -0.012);
    };

    // Main Reception Sightline Lounge (centered on x = -2.1 so it frames perfectly through Reception sliding glass!)
    addTerraceChair(-3.45, -5.45, 0.55);
    addTerraceChair(-0.75, -5.45, -0.55);
    // Secondary Kitchen Sky-Terrace Lounge Chair + Low Travertine Side Table
    addTerraceChair(3.95, -5.45, -0.35);
    const sideTbl = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.24, 0.42, 24), this.mats.travertine);
    sideTbl.position.set(4.85, 0.20, -5.40);
    sideTbl.castShadow = true;
    this.scene.add(sideTbl);

    // 4. Sculpted Potted Mediterranean Olive Trees with Realistic Alpha-Cutout Botanical Foliage Cards!
    const oliveTex = createOliveFoliageClusterTexture();
    oliveTex.anisotropy = this.maxAniso || 8;
    const oliveLeafMat = new THREE.MeshStandardMaterial({
      map: oliveTex,
      color: 0xC8D8B2,
      alphaTest: 0.32,
      side: THREE.DoubleSide,
      roughness: 0.72,
      envMapIntensity: 0.55
    });
    const oliveBarkMat = new THREE.MeshStandardMaterial({ color: 0x5B4938, roughness: 0.92 });
    [[-5.05, -6.15], [6.25, -6.15]].forEach(([px, pz]) => {
      const pg = new THREE.Group();
      pg.position.set(px, -0.015, pz);
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.33, 0.66, 28), this.mats.travertine);
      pot.position.y = 0.33;
      pot.castShadow = true;
      const potRim = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.022, 8, 28).rotateX(Math.PI / 2), this.mats.brushedBrass);
      potRim.position.y = 0.66;
      const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.39, 0.39, 0.04, 18), new THREE.MeshStandardMaterial({ color: 0x2B2118, roughness: 0.96 }));
      soil.position.y = 0.63;
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.072, 1.15, 8), oliveBarkMat);
      trunk.position.y = 1.08;
      trunk.rotation.z = 0.07;
      const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.036, 0.58, 6), oliveBarkMat);
      branch.position.set(0.14, 1.48, 0.06);
      branch.rotation.z = -0.55;
      pg.add(pot, potRim, soil, trunk, branch);
      [
        [0, 1.82, 0, 1.25, 0.0], [0, 1.82, 0, 1.25, 1.05], [0, 1.82, 0, 1.25, 2.1],
        [0.34, 1.66, 0.16, 0.98, 0.5], [-0.30, 1.70, -0.14, 0.98, 1.7], [0, 2.08, 0, 0.95, 0.8]
      ].forEach(([lx, ly, lz, sz, ry]) => {
        const card = new THREE.Mesh(new THREE.PlaneGeometry(sz, sz * 0.88), oliveLeafMat);
        card.position.set(lx, ly, lz);
        card.rotation.set(0.16, ry, 0.08);
        card.castShadow = true;
        pg.add(card);
      });
      this.scene.add(pg);
      this._addShadowDecal(px, pz, 1.15, 1.15, -0.012);
    });

    // 5. Monolithic Roman Travertine Fire-Bowl (perfectly centered at x = -2.1, z = -5.55 matching GPU embers!)
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.34, 0.36, 28), this.mats.travertine);
    bowl.position.set(-2.1, 0.16, -5.55);
    bowl.castShadow = true;
    const emberBed = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.05, 20), new THREE.MeshStandardMaterial({ color: 0x2A1A12, roughness: 0.9 }));
    emberBed.position.set(-2.1, 0.33, -5.55);
    this.scene.add(bowl, emberBed);
    this._addShadowDecal(-2.1, -5.55, 1.25, 1.25, -0.012);
    this.colliders.push({ minX: -2.75, maxX: -1.45, minZ: -6.15, maxZ: -4.95 });

    this.terraceFlames = [];
    const tRibbonGeo = new THREE.PlaneGeometry(0.18, 0.32, 2, 6);
    tRibbonGeo.translate(0, 0.16, 0);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const fl = new THREE.Mesh(tRibbonGeo, this.fireFlameMat);
      fl.position.set(-2.1 + Math.cos(a) * 0.12, 0.33, -5.55 + Math.sin(a) * 0.12);
      fl.rotation.y = a;
      this.scene.add(fl);
      this.terraceFlames.push({ mesh: fl, phase: i * 1.1 });
    }
    this.terraceFireLight = new THREE.PointLight(0xFF8822, 1.9, 6.5);
    this.terraceFireLight.position.set(-2.1, 0.68, -5.55);
    this.scene.add(this.terraceFireLight);

    this._registerInteractable({
      id: 'terrace_firebowl',
      title: 'Outdoor Roman Travertine Fire-Bowl',
      getActionText: () => this.terraceFireOn ? 'Extinguish Sunset Fire-Bowl' : 'Ignite Sunset Fire-Bowl',
      meshes: [bowl, emberBed],
      pos: new THREE.Vector3(-2.1, 0.4, -5.55),
      radius: 2.8,
      onInteract: () => {
        this.terraceFireOn = !this.terraceFireOn;
        if (this.callbacks.onStateChange) this.callbacks.onStateChange('fire', this.terraceFireOn, this.terraceFireOn ? 'Sky Terrace Fire-Bowl Lit' : 'Terrace Fire-Bowl Extinguished');
      }
    });
  }

  _buildMonolithicSpa() {
    // Spa Bathroom Suite (x: +1.4..+8.4, z: +3.8..+9.2)
    // Back Fluted-Walnut Feature Wall along z = 9.05
    const walnutWall = new THREE.Mesh(new THREE.BoxGeometry(6.9, this.ceilH, 0.12), this.mats.flutedWalnut);
    walnutWall.position.set(4.85, this.ceilH * 0.5, 9.05);
    this.spaWalnutWall = walnutWall;
    this.scene.add(walnutWall);

    // True Planar-Reflected Architectural Backlit Spa Mirror (with lazy mipmapped cube envMap fallback & bronze bezel)!
    this._spaMirrorUniforms = {
      uMirrorTex: { value: null },
      uMirrorMatrix: { value: new THREE.Matrix4() },
      uHasMirror: { value: 0.0 }
    };
    const mirrorMat = new THREE.MeshPhysicalMaterial({
      color: 0xE2E6EC,
      roughness: 0.04,
      metalness: 0.92,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      envMapIntensity: 1.1
    });
    mirrorMat.onBeforeCompile = (shader) => {
      shader.uniforms.uMirrorTex = this._spaMirrorUniforms.uMirrorTex;
      shader.uniforms.uMirrorMatrix = this._spaMirrorUniforms.uMirrorMatrix;
      shader.uniforms.uHasMirror = this._spaMirrorUniforms.uHasMirror;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform mat4 uMirrorMatrix;\nvarying vec4 vMirrorProj;\nvarying vec3 vMirWorldPos;\nvarying vec3 vMirWorldNorm;')
        .replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nvec4 mirWp = modelMatrix * vec4(transformed, 1.0);\nvMirWorldPos = mirWp.xyz;\nvMirWorldNorm = normalize(mat3(modelMatrix) * objectNormal);\nvMirrorProj = uMirrorMatrix * mirWp;'
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D uMirrorTex;\nuniform float uHasMirror;\nvarying vec4 vMirrorProj;\nvarying vec3 vMirWorldPos;\nvarying vec3 vMirWorldNorm;')
        .replace(
          '#include <dithering_fragment>',
          `if (uHasMirror > 0.5 && vMirWorldNorm.z < -0.5 && vMirrorProj.w > 0.001) {
            vec2 mUv = clamp(vMirrorProj.xy / vMirrorProj.w, vec2(0.002), vec2(0.998));
            vec3 refl = texture2D(uMirrorTex, mUv).rgb;
            vec3 viewV = normalize(cameraPosition - vMirWorldPos);
            float fres = 0.86 + 0.12 * pow(1.0 - max(0.0, dot(normalize(vMirWorldNorm), viewV)), 3.0);
            // Low-iron architectural silvered mirror tint + subtle glass sheen
            gl_FragColor.rgb = mix(gl_FragColor.rgb * 0.25, refl * vec3(0.96, 0.98, 0.97), fres);
          }
          #include <dithering_fragment>`
        );
    };
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(3.1, 1.25, 0.032), mirrorMat);
    mirror.position.set(4.3, 1.78, 8.955);
    const mirrorFrame = new THREE.Mesh(new THREE.BoxGeometry(3.15, 1.30, 0.022), this.mats.darkBronze);
    mirrorFrame.position.set(4.3, 1.78, 8.972);
    this.scene.add(mirrorFrame);
    this.spaMirrorFrame = mirrorFrame;
    this.spaMirrorMesh = mirror;
    const haloMat = this._makeCoveMat(0.95);
    const halo = new THREE.Mesh(new THREE.BoxGeometry(3.18, 1.32, 0.02), haloMat);
    halo.position.set(4.3, 1.78, 8.98);
    this.spaMirrorHalo = halo;
    this.scene.add(halo, mirror);

    // Floating Monolithic Chamfered Roman Travertine Double Vanity (xCenter = 4.3, z = 8.55)
    const vanity = new THREE.Mesh(makeRoundedSlabGeo(3.2, 0.68, 0.36, 0.03, 0.014), this.mats.travertine);
    vanity.position.set(4.3, 0.60, 8.62);
    vanity.castShadow = true;
    this.scene.add(vanity);
    this._addShadowDecal(4.3, 8.62, 3.4, 0.95);
    this.colliders.push({ minX: 2.65, maxX: 5.95, minZ: 8.15, maxZ: 9.1 });

    // Interactive Under-Vanity Fluted-Walnut Towel Drawer
    const sDrawer = new THREE.Group();
    sDrawer.position.set(4.3, 0.44, 8.38);
    const sdFace = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.22, 0.04), this.mats.flutedWalnut);
    const sdPull = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.02, 0.04), this.mats.brushedBrass);
    sdPull.position.set(0, 0.06, -0.03);
    const towel1 = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.36, 12).rotateZ(Math.PI / 2), this.mats.boucleCream);
    towel1.position.set(-0.28, 0.02, 0.18);
    const towel2 = towel1.clone();
    towel2.position.x = 0.28;
    sDrawer.add(sdFace, sdPull, towel1, towel2);
    this.scene.add(sDrawer);
    this.mesh_spaDrawer = sDrawer;
    this.baseZ_spaDrawer = 8.38;

    this._registerInteractable({
      id: 'spa_drawer',
      title: 'Under-Vanity Spa Linen Drawer',
      getActionText: () => this.cabinets.spaDrawer ? 'Close Spa Linen Drawer' : 'Slide Open Spa Towel Drawer',
      meshes: [sdFace, sdPull],
      pos: new THREE.Vector3(4.3, 0.5, 8.35),
      radius: 2.6,
      onInteract: () => this.toggleCabinet('spaDrawer', 'Spa Linen Drawer')
    });

    // TWO INDEPENDENTLY INTERACTIVE WALL-MOUNTED BRASS VANITY FAUCETS (spaLeft & spaRight)
    this.spaFaucetNodes = {};
    [['spaLeft', 3.45, 'Left'], ['spaRight', 5.15, 'Right']].forEach(([fKey, vx, lbl]) => {
      const basin = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.04, 0.38), this.mats.neroMarble);
      basin.position.set(vx, 0.962, 8.60);
      const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.24, 12).rotateX(Math.PI / 2), this.mats.brushedBrass);
      spout.position.set(vx, 1.14, 8.85);
      const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.06, 14).rotateX(Math.PI / 2), this.mats.brushedBrass);
      dial.position.set(vx + 0.14, 1.14, 8.92);

      const stream = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.013, 0.22, 10), this.mats.waterStream);
      stream.position.set(vx, 1.03, 8.73);
      stream.visible = false;

      const pool = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.34).rotateX(-Math.PI / 2), this.mats.waterStream);
      pool.position.set(vx, 0.975, 8.60);
      pool.visible = false;

      this.scene.add(basin, spout, dial, stream, pool);
      this.spaFaucetNodes[fKey] = { dial, stream, pool };

      this._registerInteractable({
        id: `faucet_${fKey}`,
        title: `${lbl} Brushed-Brass Wall Vanity Faucet`,
        getActionText: () => this.faucets[fKey] ? `Turn Off ${lbl} Vanity Faucet` : `Turn On ${lbl} Brass Vanity Faucet`,
        meshes: [spout, dial, basin],
        pos: new THREE.Vector3(vx, 1.05, 8.65),
        radius: 2.7,
        onInteract: () => this.toggleFaucet(fKey)
      });
    });

    // Walk-In Frameless Starphire Glass Rainfall Shower (East Corner x: 6.6..8.3, z: 6.8..9.0)
    const shGlass = new THREE.Mesh(new THREE.BoxGeometry(0.04, 2.95, 2.2), this.mats.showerGlass);
    shGlass.position.set(6.55, 1.475, 7.9);
    const shFrame = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.95, 0.05), this.mats.brushedBrass);
    shFrame.position.set(6.55, 1.475, 6.8);
    const rainHead = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.025, 24), this.mats.brushedBrass);
    rainHead.position.set(7.45, 3.15, 7.95);
    const rainStem = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.4, 8), this.mats.brushedBrass);
    rainStem.position.set(7.45, 3.35, 7.95);
    const shMixer = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.05, 16).rotateZ(Math.PI / 2), this.mats.brushedBrass);
    shMixer.position.set(8.28, 1.25, 7.95);
    this.scene.add(shGlass, shFrame, rainHead, rainStem, shMixer);

    this.showerStreaks = [];
    for (let i = 0; i < 64; i++) {
      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.34, 5), this.mats.waterStream);
      st.visible = false;
      this.scene.add(st);
      this.showerStreaks.push({
        mesh: st,
        ox: 7.45 + (Math.random() - 0.5) * 0.36,
        oz: 7.95 + (Math.random() - 0.5) * 0.36,
        phase: Math.random(),
        speed: 1.4 + Math.random() * 0.7
      });
    }

    this._registerInteractable({
      id: 'shower_spa',
      title: 'Walk-In Brass Ceiling Rainfall Shower',
      getActionText: () => this.faucets.shower ? 'Turn Off Rainfall Shower' : 'Turn On Walk-In Rainfall Shower',
      meshes: [rainHead, shMixer, shGlass],
      pos: new THREE.Vector3(7.1, 1.4, 7.5),
      radius: 3.0,
      onInteract: () => this.toggleFaucet('shower')
    });

    const spaLight = new THREE.PointLight(0xFFE0B2, 0.88, 9.0);
    spaLight.position.set(4.6, 3.1, 6.6);
    this.scene.add(spaLight);
    this.mainLightList.push({ light: spaLight, base: 0.88 });
  }

  _buildMasterBedroom() {
    // =========================================================================
    // 6TH ROOM: CORNER MASTER BEDROOM SUITE (x: +8.4..+14.6, z: +3.8..+9.2)
    // Dual-aspect corner floor-to-ceiling glass overlooking Manhattan sunset,
    // fluted-walnut headboard wall, sculpted king bed with layered linens,
    // travertine nightstands, brass lamps & interactive Lie / Sleep mode!
    // =========================================================================
    const H = this.ceilH;
    const bx = 11.5, bz = 6.5, bw = 6.3, bd = 5.4;

    // 1. Wide-Plank Oak Floor & Recessed Coffered Ceiling Slab (in ceilingGroup for Dollhouse!)
    const bedFloor = new THREE.Mesh(new THREE.PlaneGeometry(bw, bd).rotateX(-Math.PI / 2), this.mats.oakFloor);
    bedFloor.position.set(bx, 0.002, bz);
    bedFloor.receiveShadow = true;
    this.scene.add(bedFloor);
    this.floorMeshes.push(bedFloor);

    const bedCeil = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.3, 0.28, bd + 0.4), this.mats.plasterWall);
    bedCeil.position.set(bx + 0.1, H + 0.14, bz);
    bedCeil.receiveShadow = true;
    this.ceilingGroup.add(bedCeil);

    // Warm Perimeter Ceiling Cove LED
    const bedCoveMat = this._makeCoveMat(1.15);
    const bcF = new THREE.Mesh(new THREE.BoxGeometry(bw - 1.1, 0.04, 0.06), bedCoveMat);
    bcF.position.set(bx, H - 0.14, 4.35);
    const bcB = bcF.clone(); bcB.position.z = 8.65;
    const bcL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, bd - 1.1), bedCoveMat);
    bcL.position.set(8.95, H - 0.14, bz);
    const bcR = bcL.clone(); bcR.position.x = 14.05;
    this.ceilingGroup.add(bcF, bcB, bcL, bcR);

    // 2. Fluted-Walnut Headboard Feature Wall (South z = 9.04) + Corner Panoramic Bronze Glazing (-Z & +X)
    const headWall = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.1, H, 0.14), this.mats.flutedWalnut);
    headWall.position.set(bx, H * 0.5, 9.04);
    headWall.receiveShadow = true;
    this.scene.add(headWall);

    // Subtle vertical warm LED accent channels flanking headboard wall
    const vSlotMat = this._makeCoveMat(1.35);
    [9.45, 13.55].forEach((sx) => {
      const slot = new THREE.Mesh(new THREE.BoxGeometry(0.032, 2.55, 0.04), vSlotMat);
      slot.position.set(sx, 1.55, 8.95);
      this.scene.add(slot);
    });

    // North Panoramic Sunset Window (z = 3.82, x = 8.4..14.6)
    const northGlass = new THREE.Mesh(new THREE.BoxGeometry(bw - 0.1, H - 0.08, 0.06), this.mats.clearGlass);
    northGlass.position.set(bx, (H - 0.08) * 0.5, 3.82);
    this.scene.add(northGlass);
    [8.42, 10.5, 12.6, 14.55].forEach((mx) => {
      const mul = new THREE.Mesh(new THREE.BoxGeometry(0.08, H, 0.14), this.mats.darkBronze);
      mul.position.set(mx, H * 0.5, 3.82);
      this.scene.add(mul);
    });
    const northTopRail = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.14, 0.16), this.mats.darkBronze);
    northTopRail.position.set(bx, H - 0.07, 3.82);
    const northBotRail = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.08, 0.16), this.mats.darkBronze);
    northBotRail.position.set(bx, 0.04, 3.82);
    this.scene.add(northTopRail, northBotRail);

    // East Panoramic Skyline Window (x = 14.55, z = 3.8..9.2)
    const eastGlass = new THREE.Mesh(new THREE.BoxGeometry(0.06, H - 0.08, bd), this.mats.clearGlass);
    eastGlass.position.set(14.55, (H - 0.08) * 0.5, bz);
    this.scene.add(eastGlass);
    [5.6, 7.4, 9.05].forEach((mz) => {
      const mul = new THREE.Mesh(new THREE.BoxGeometry(0.14, H, 0.08), this.mats.darkBronze);
      mul.position.set(14.55, H * 0.5, mz);
      this.scene.add(mul);
    });

    // Sleek dark-bronze bottom window mullion rail along East skyline glass
    const eastBotRail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, bd), this.mats.darkBronze);
    eastBotRail.position.set(14.55, 0.04, bz);
    const eastTopRail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, bd), this.mats.darkBronze);
    eastTopRail.position.set(14.55, H - 0.07, bz);
    this.scene.add(eastBotRail, eastTopRail);

    // Architectural framed sheer linen side drapes framing the corner glass
    const drapeMat = new THREE.MeshPhysicalMaterial({
      color: 0xEFE6D8, transparent: true, opacity: 0.72, roughness: 0.9, sheen: 0.7, side: THREE.DoubleSide
    });
    [[8.82, 4.02, 0.72, 0], [14.32, 4.25, 0.72, Math.PI / 2], [14.32, 8.65, 0.68, Math.PI / 2]].forEach(([dx, dz, dw, ry]) => {
      const dr = new THREE.Mesh(new THREE.PlaneGeometry(dw, H - 0.12), drapeMat);
      dr.position.set(dx, (H - 0.12) * 0.5 + 0.04, dz);
      dr.rotation.y = ry;
      this.scene.add(dr);
    });

    // 3. Hand-Loomed Oatmeal Area Rug Under Bed
    const bedRug = new THREE.Mesh(
      makeRoundedSlabGeo(4.35, 3.35, 0.028, 0.08, 0.006),
      new THREE.MeshPhysicalMaterial({
        map: this.rugMaps.map,
        normalMap: this.rugMaps.normalMap,
        normalScale: new THREE.Vector2(1.1, 1.1),
        roughnessMap: this.rugMaps.roughnessMap,
        color: 0xEDE4D5,
        roughness: 1.0,
        sheen: 0.55,
        sheenRoughness: 0.78,
        envMapIntensity: 0.34
      })
    );
    bedRug.position.set(11.55, 0.004, 7.20);
    bedRug.receiveShadow = true;
    this.scene.add(bedRug);
    const bedRugTop = 0.033;

    // 4. Sculpted King-Size Architectural Platform Bed (centered x = 11.55, headboard against z = 8.95, facing -Z sunset!)
    const bedGroup = new THREE.Group();
    bedGroup.position.set(11.55, 0, 7.55);

    const plinth = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.14, 2.38), this.mats.flutedWalnut);
    plinth.position.set(0, 0.07, 0.06);
    plinth.castShadow = plinth.receiveShadow = true;
    // Recessed warm floating under-bed LED strip
    this.bedUnderLedMat = this._makeCoveMat(1.1);
    const ledF = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.022, 0.025), this.bedUnderLedMat);
    ledF.position.set(0, 0.035, -1.14);
    const ledL = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.022, 2.24), this.bedUnderLedMat);
    ledL.position.set(-1.14, 0.035, 0.04);
    const ledR = ledL.clone(); ledR.position.x = 1.14;
    bedGroup.add(plinth, ledF, ledL, ledR);

    // Upholstered cream bouclé bed frame surround
    const frame = new THREE.Mesh(makeRoundedSlabGeo(2.44, 2.48, 0.24, 0.09, 0.03), this.mats.boucleCream);
    frame.position.set(0, 0.12, 0.08);
    frame.castShadow = frame.receiveShadow = true;
    bedGroup.add(frame);

    // Tall Sculpted Channel-Tufted Upholstered Headboard (3.26m wide across bed) + Warm Backlit Grazing LED Halo
    const hb = new THREE.Mesh(makeRoundedSlabGeo(3.26, 0.20, 1.32, 0.08, 0.04), this.mats.boucleCream);
    hb.position.set(0, 0.04, 1.28);
    hb.castShadow = hb.receiveShadow = true;
    bedGroup.add(hb);
    this.bedHeadboardLedMat = this._makeCoveMat(1.65);
    const hbHaloTop = new THREE.Mesh(new THREE.BoxGeometry(3.26, 0.028, 0.04), this.bedHeadboardLedMat);
    hbHaloTop.position.set(0, 1.385, 1.39);
    const hbHaloL = new THREE.Mesh(new THREE.BoxGeometry(0.028, 1.24, 0.04), this.bedHeadboardLedMat);
    hbHaloL.position.set(-1.655, 0.74, 1.39);
    const hbHaloR = hbHaloL.clone(); hbHaloR.position.x = 1.655;
    bedGroup.add(hbHaloTop, hbHaloL, hbHaloR);
    // Subtle vertical tufting ridges on headboard
    for (let t = -3; t <= 3; t++) {
      const panel = new THREE.Mesh(makeRoundedSlabGeo(0.41, 0.09, 1.12, 0.04, 0.02), this.mats.sandPillow);
      panel.position.set(t * 0.43, 0.16, 1.18);
      panel.castShadow = panel.receiveShadow = true;
      bedGroup.add(panel);
    }

    // Crisp Linen Mattress + Plump Layered Duvet + Draped Linen Throw
    const mattress = new THREE.Mesh(makeRoundedSlabGeo(2.04, 2.12, 0.28, 0.10, 0.05), this.mats.sandPillow);
    mattress.position.set(0, 0.30, 0.04);
    mattress.castShadow = mattress.receiveShadow = true;
    const duvet = new THREE.Mesh(makeRoundedSlabGeo(2.14, 1.56, 0.15, 0.14, 0.055), this.mats.boucleCream);
    duvet.position.set(0, 0.46, -0.26);
    duvet.castShadow = duvet.receiveShadow = true;
    const cuff = new THREE.Mesh(makeRoundedSlabGeo(2.16, 0.32, 0.075, 0.06, 0.025), this.mats.linenPillow);
    cuff.position.set(0, 0.56, 0.36);
    cuff.castShadow = cuff.receiveShadow = true;
    // A continuous woven throw curls around the bed edge; fine folds catch grazing light.
    const weave = this.mats.linenPillow.clone();
    weave.color.setHex(0xa55736);
    weave.sheenColor.setHex(0xd08a66);
    weave.side = THREE.DoubleSide;
    const fabric = new THREE.PlaneGeometry(2.82, .62, 112, 28);
    const points = fabric.attributes.position;
    for (let i=0; i<points.count; i++) {
      const x = points.getX(i), z = points.getY(i);
      const fall = Math.max(0, Math.abs(x)-1.02);
      const bend = Math.min(Math.PI/2, fall/.11);
      const fold = .014*Math.sin(22*x+5*z)+.008*Math.sin(36*x-13*z)+.009*Math.sin(16*z+3*x);
      points.setXYZ(i, Math.sign(x)*(Math.min(1.02, Math.abs(x))+(.11+fold)*Math.sin(bend)),
        .186 + fold*Math.cos(bend) - .11*(1-Math.cos(bend)) - Math.max(0,fall-.11*Math.PI/2),
        -z + .018*Math.cos(8*x));
    }
    fabric.computeVertexNormals();
    const throwBlanket = new THREE.Mesh(fabric, weave);
    throwBlanket.position.set(0, 0.46, -0.78);
    throwBlanket.castShadow = throwBlanket.receiveShadow = true;
    bedGroup.add(mattress, duvet, cuff, throwBlanket);

    // 5 Softly Sculpted Crowned King Pillows (organic rounded edges, zero blocky bricks!)
    const makeSoftBedPillow = (w, d, h, r, x, y, z, rx, ry, mat) => {
      const g = new THREE.BoxGeometry(w, h, d, 20, 14, 14);
      const pos = g.attributes.position, nrm = g.attributes.normal;
      const half = new THREE.Vector3(w, h, d).multiplyScalar(0.5);
      const core = half.clone().addScalar(-r), min = core.clone().negate();
      const pv = new THREE.Vector3(), qv = new THREE.Vector3(), nv = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) {
        pv.fromBufferAttribute(pos, i);
        qv.copy(pv).clamp(min, core);
        nv.subVectors(pv, qv).normalize();
        pv.copy(qv).addScaledVector(nv, r);
        const nx = pv.x / half.x, ny = pv.y / half.y, nz = pv.z / half.z;
        const crown = (1 - nx * nx) * (1 - nz * nz) * Math.abs(nv.y) + (1 - ny * ny) * (1 - nx * nx) * Math.abs(nv.z);
        pv.addScaledVector(nv, crown * 0.042);
        pos.setXYZ(i, pv.x, pv.y, pv.z);
        nrm.setXYZ(i, nv.x, nv.y, nv.z);
      }
      g.computeVertexNormals();
      const p = new THREE.Mesh(g, mat);
      p.position.set(x, y, z);
      p.rotation.set(rx, ry, 0, 'YXZ');
      p.castShadow = p.receiveShadow = true;
      bedGroup.add(p);
    };
    makeSoftBedPillow(0.76, 0.22, 0.50, 0.08, -0.46, 0.80, 0.96, -0.22, 0.03, this.mats.linenPillow);
    makeSoftBedPillow(0.76, 0.22, 0.50, 0.08,  0.46, 0.80, 0.96, -0.22, -0.03, this.mats.linenPillow);
    makeSoftBedPillow(0.64, 0.18, 0.42, 0.07, -0.44, 0.74, 0.76, -0.34, 0.06, this.mats.boucleCream);
    makeSoftBedPillow(0.64, 0.18, 0.42, 0.07,  0.44, 0.74, 0.76, -0.34, -0.06, this.mats.boucleCream);
    const inkVelvet = this.mats.espressoPillow.clone();
    inkVelvet.color.setHex(0x232e4b);
    inkVelvet.sheenColor.setHex(0x596988);
    makeSoftBedPillow(0.56, 0.14, 0.28, 0.06,  0.00, 0.68, 0.58, -0.32, 0.00, inkVelvet);

    this.scene.add(bedGroup);
    this._addShadowDecal(11.55, 7.60, 3.05, 2.95, bedRugTop, 0.48);
    this.colliders.push({ minX: 10.22, maxX: 12.88, minZ: 6.22, maxZ: 8.95 });

    // Upholstered Bouclé End-of-Bed Bench
    const benchBase = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.20, 0.40), this.mats.darkBronze);
    benchBase.position.set(11.55, 0.10, 5.76);
    const benchTop = new THREE.Mesh(makeRoundedSlabGeo(1.70, 0.48, 0.22, 0.10, 0.05), this.mats.linenPillow);
    benchTop.position.set(11.55, 0.20, 5.76);
    benchTop.castShadow = benchTop.receiveShadow = true;
    this.scene.add(benchBase, benchTop);
    this._addShadowDecal(11.55, 5.76, 1.95, 0.72, bedRugTop, 0.42);
    this.colliders.push({ minX: 10.62, maxX: 12.48, minZ: 5.44, maxZ: 6.08 });

    // 5. Dual Floating Travertine Nightstands + Brushed-Brass Opal Globe Bedside Lamps
    this.bedLampMats = [];
    this.bedLampLights = [];
    [9.82, 13.28].forEach((nx) => {
      const ns = new THREE.Mesh(makeRoundedSlabGeo(0.64, 0.48, 0.34, 0.03, 0.015), this.mats.travertine);
      ns.position.set(nx, 0.22, 8.62);
      ns.castShadow = ns.receiveShadow = true;
      const pull = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.016, 0.03), this.mats.brushedBrass);
      pull.position.set(nx, 0.40, 8.37);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.095, 0.04, 20), this.mats.brushedBrass);
      base.position.set(nx, 0.58, 8.62);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.28, 12), this.mats.brushedBrass);
      stem.position.set(nx, 0.72, 8.62);
      const globeMat = new THREE.MeshStandardMaterial({
        color: 0xFFF2D6, emissive: new THREE.Color(0xFFD08A), emissiveIntensity: 1.15, roughness: 0.25
      });
      this.bedLampMats.push(globeMat);
      const globe = new THREE.Mesh(new THREE.SphereGeometry(0.095, 20, 16), globeMat);
      globe.position.set(nx, 0.90, 8.62);
      this.scene.add(ns, pull, base, stem, globe);
      this._addShadowDecal(nx, 8.62, 0.86, 0.68, bedRugTop, 0.42);
      this.colliders.push({ minX: nx - 0.38, maxX: nx + 0.38, minZ: 8.30, maxZ: 8.95 });

      const pt = new THREE.PointLight(0xFFD190, 0.78, 5.2);
      pt.position.set(nx, 0.98, 8.48);
      this.scene.add(pt);
      this.bedLampLights.push({ light: pt, base: 0.78 });
      this.mainLightList.push({ light: pt, base: 0.78 });
    });

    // Minimalist Travertine Console & Sculpted Vase on West Wall (south of Spa doorway)
    const consoleTop = new THREE.Mesh(makeRoundedSlabGeo(0.46, 1.56, 0.08, 0.03, 0.012), this.mats.travertine);
    consoleTop.position.set(8.84, 0.72, 7.55);
    const consoleBase = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.72, 1.38), this.mats.flutedWalnut);
    consoleBase.position.set(8.82, 0.36, 7.55);
    const bVasePts = [new THREE.Vector2(0.05, 0), new THREE.Vector2(0.09, 0.09), new THREE.Vector2(0.075, 0.21), new THREE.Vector2(0.04, 0.28)];
    const bVase = new THREE.Mesh(new THREE.LatheGeometry(bVasePts, 24), this.mats.ceramicVase);
    bVase.position.set(8.84, 0.80, 7.28);
    bVase.castShadow = true;
    // Travertine valet tray + amber crystal carafe & tumbler
    const tray = new THREE.Mesh(makeRoundedSlabGeo(0.28, 0.42, 0.025, 0.02, 0.008), this.mats.travertine);
    tray.position.set(8.84, 0.80, 7.78);
    tray.castShadow = tray.receiveShadow = true;
    const amberGlass = new THREE.MeshPhysicalMaterial({
      color: 0xD28E46, roughness: 0.08, metalness: 0.02, clearcoat: 1.0, transparent: true, opacity: 0.74, envMapIntensity: 1.6
    });
    const carafe = new THREE.Mesh(new THREE.LatheGeometry([
      new THREE.Vector2(0.01, 0), new THREE.Vector2(0.048, 0), new THREE.Vector2(0.056, 0.08),
      new THREE.Vector2(0.026, 0.16), new THREE.Vector2(0.032, 0.21), new THREE.Vector2(0.026, 0.21)
    ], 20), amberGlass);
    carafe.position.set(8.84, 0.825, 7.72);
    const tumbler = new THREE.Mesh(new THREE.CylinderGeometry(0.030, 0.026, 0.078, 16), amberGlass);
    tumbler.position.set(8.86, 0.864, 7.86);
    // Gallery-framed monochrome architectural relief artwork centered above console
    const artC = document.createElement('canvas');
    artC.width = 256; artC.height = 320;
    const ac = artC.getContext('2d');
    ac.fillStyle = '#EFE9DF'; ac.fillRect(0, 0, 256, 320);
    ac.fillStyle = '#E1D6C6'; ac.fillRect(28, 30, 200, 260);
    ac.fillStyle = '#C9BBA7';
    ac.beginPath(); ac.arc(128, 160, 68, Math.PI, 0); ac.lineTo(196, 262); ac.lineTo(60, 262); ac.closePath(); ac.fill();
    ac.strokeStyle = '#9C8D79'; ac.lineWidth = 3;
    for (let k = 0; k < 5; k++) { ac.beginPath(); ac.moveTo(76 + k * 26, 174); ac.lineTo(76 + k * 26, 256); ac.stroke(); }
    ac.fillStyle = '#D8CCB9'; ac.beginPath(); ac.arc(128, 120, 34, 0, Math.PI * 2); ac.fill();
    const artTex = new THREE.CanvasTexture(artC);
    artTex.colorSpace = THREE.SRGBColorSpace;
    const artFrame = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.18, 0.94), this.mats.brushedBrass);
    artFrame.position.set(8.52, 1.72, 7.55);
    const artFace = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 1.10), new THREE.MeshStandardMaterial({ map: artTex, roughness: 0.88 }));
    artFace.rotation.y = Math.PI / 2;
    artFace.position.set(8.545, 1.72, 7.55);
    this.scene.add(consoleTop, consoleBase, bVase, tray, carafe, tumbler, artFrame, artFace);
    this.colliders.push({ minX: 8.55, maxX: 9.15, minZ: 6.72, maxZ: 8.38 });

    // Overhead gentle warm suite chandelier fill
    const bedCeilLight = new THREE.PointLight(0xFFDEB2, 0.92, 10.5);
    bedCeilLight.position.set(11.55, H - 0.55, 6.2);
    this.scene.add(bedCeilLight);
    this.mainLightList.push({ light: bedCeilLight, base: 0.92 });

    // Register King Bed as an interactive "Lie down / Sleep" object!
    this._registerInteractable({
      id: 'master_bed',
      title: 'Sculpted King Bed · Master Suite',
      getActionText: () => this.inBed ? 'Get out of bed' : 'Lie on the bed & face the skyline',
      meshes: [mattress, duvet, cuff, throwBlanket, hb],
      pos: new THREE.Vector3(11.55, 0.72, 7.45),
      radius: 3.1,
      onInteract: () => this.toggleBed()
    });
  }

  toggleBed() {
    this.gardenIntro = null;
    if (this.dollhouseMode) this.setDollhouseMode(false);
    if (this.seated) { this.seated = false; }
    this.stopWalking();
    this.inBed = !this.inBed;
    if (!this.inBed && this.sleeping) {
      this.sleeping = false;
      this._applySleepMood(false);
    }
    this.eyeHeight = this.inBed ? 1.18 : 1.64;
    if (this.inBed) {
      // Unobstructed luxury waking-up view slightly above pillows across duvet, bench & Empire State Building sunset!
      this.targetPos.set(11.55, 1.18, 7.98);
      this.targetYaw = -0.10;
      this.targetPitch = -0.04;
    } else {
      this.targetPos.set(9.75, 1.64, 6.45);
      this.targetYaw = -1.05;
      this.targetPitch = -0.04;
    }
    this.callbacks.onStateChange?.('bed', this.inBed, this.inBed ? 'Relaxing in bed · Tap Sleep to dim lights' : 'Out of bed');
  }

  _applySleepMood(sleepOn) {
    this.setMainLights(!sleepOn);
    this.setCoveLeds(!sleepOn);
    this.bedLampMats?.forEach((m) => { m.emissiveIntensity = sleepOn ? 0.08 : 1.15; });
    if (this.bedUnderLedMat) {
      this.bedUnderLedMat.color.copy(new THREE.Color(0xFFD591)).multiplyScalar(sleepOn ? 0.25 : 1.1);
    }
    if (this.bedHeadboardLedMat) {
      this.bedHeadboardLedMat.color.copy(new THREE.Color(0xFFCF8A)).multiplyScalar(sleepOn ? 0.14 : 1.45);
    }
    // Calm midnight-sanctuary tone when Sleep mode is active
    this.renderer.toneMappingExposure = sleepOn ? 0.56 : (this.timeNorm > 0.76 ? 0.98 : 0.90);
    if (this.oceanCycloMat) {
      this.oceanCycloMat.color.setHex(sleepOn ? 0x3C4B72 : 0xF6F2EC);
    }
    if (this.upperSkyMat) {
      this.upperSkyMat.color.setHex(sleepOn ? 0x091024 : 0x5A6C88);
    }
    if (this.hemiLight) this.hemiLight.intensity = sleepOn ? 0.16 : 0.42;
  }

  toggleSleep() {
    if (!this.inBed) this.toggleBed();
    this.sleeping = !this.sleeping;
    this._applySleepMood(this.sleeping);
    if (this.sleeping) {
      this.targetPitch = 0.08;
    } else {
      this.targetPitch = -0.04;
    }
    this.callbacks.onStateChange?.('sleep', this.sleeping, this.sleeping ? 'Sleep mode · Suite lights dimmed' : 'Good morning · Suite lights restored');
  }

  _buildPrivateHomeCinema() {
    // Private 4K Home Cinema (x: -6.2..+1.0, z: +3.8..+9.2)
    // Fluted Smoked-Walnut Acoustic Side & Screen Walls + Vertical Glowing Linear LED Slots!
    const cinBackWall = new THREE.Mesh(new THREE.BoxGeometry(7.2, this.ceilH, 0.14), this.mats.flutedWalnut);
    cinBackWall.position.set(-2.55, this.ceilH * 0.5, 9.04);
    this.scene.add(cinBackWall);

    const slotMat = this._makeCoveMat(1.75);
    [-5.1, -0.1].forEach((sx) => {
      const slot = new THREE.Mesh(new THREE.BoxGeometry(0.035, 2.45, 0.04), slotMat);
      slot.position.set(sx, 1.55, 8.95);
      this.scene.add(slot);
    });

    // West Panoramic Twilight Window in Cinema looking directly at the Glowing Full Miami City Skyline!
    // Cut window opening on West Wall x = -6.15, z = 4.6..8.4
    const cinWinFrame = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.6, 3.8), this.mats.clearGlass);
    cinWinFrame.position.set(-6.08, 1.55, 6.5);
    this.scene.add(cinWinFrame);

    // Seamless 16:9 4K Cinema Wall Screen (Live Animated Procedural Film CanvasTexture!)
    this.cinemaCanvas = document.createElement('canvas');
    this.cinemaCanvas.width = 512;
    this.cinemaCanvas.height = 288;
    this.cinemaCtx = this.cinemaCanvas.getContext('2d');
    this.cinemaTex = new THREE.CanvasTexture(this.cinemaCanvas);
    this.cinemaTex.colorSpace = THREE.SRGBColorSpace;
    this.cinemaTex.generateMipmaps = false;
    this.cinemaTex.minFilter = THREE.LinearFilter;
    this._drawCinemaFrame(0);

    const screenBezel = new THREE.Mesh(new THREE.BoxGeometry(3.75, 2.15, 0.08), this.mats.darkBronze);
    screenBezel.position.set(-2.55, 1.78, 8.92);
    this.cinemaScreenMat = new THREE.MeshBasicMaterial({ map: this.cinemaTex });
    const screenSurface = new THREE.Mesh(new THREE.PlaneGeometry(3.58, 2.01), this.cinemaScreenMat);
    screenSurface.rotation.y = Math.PI; // Facing -Z toward audience!
    screenSurface.position.set(-2.55, 1.78, 8.87);
    this.scene.add(screenBezel, screenSurface);

    this.cinemaBounceLight = new THREE.PointLight(0xFF9F45, 0, 8.5);
    this.cinemaBounceLight.position.set(-2.55, 1.75, 7.4);
    this.scene.add(this.cinemaBounceLight);

    // Sculpted Plush Cream Bouclé Cinema Lounge Daybeds + Travertine Side Drinks Table
    [-3.55, -1.55].forEach((lx) => {
      const basePlinth = new THREE.Mesh(makeRoundedSlabGeo(1.58, 1.48, 0.10, 0.14, 0.02), this.mats.flutedWalnut);
      basePlinth.position.set(lx, 0.0, 5.85);
      const lounge = new THREE.Mesh(makeRoundedSlabGeo(1.56, 1.46, 0.32, 0.16, 0.08), this.mats.boucleCream);
      lounge.position.set(lx, 0.09, 5.85);
      lounge.castShadow = true; lounge.receiveShadow = true;
      const back = new THREE.Mesh(makeRoundedSlabGeo(1.52, 0.32, 0.42, 0.12, 0.08), this.mats.boucleCream);
      back.position.set(lx, 0.36, 5.26);
      back.rotation.x = 0.16;
      back.castShadow = true;
      const bolster = new THREE.Mesh(makeRoundedSlabGeo(0.56, 0.18, 0.34, 0.09, 0.05), this.mats.linenPillow);
      bolster.position.set(lx, 0.44, 5.46);
      bolster.rotation.x = 0.24;
      this.scene.add(basePlinth, lounge, back, bolster);
      this._addShadowDecal(lx, 5.85, 1.82, 1.72);
      this.colliders.push({ minX: lx - 0.82, maxX: lx + 0.82, minZ: 5.08, maxZ: 6.62 });
    });
    const cinSideTable = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.46, 24), this.mats.travertine);
    cinSideTable.position.set(-2.55, 0.23, 5.75);
    cinSideTable.castShadow = true;
    this.scene.add(cinSideTable);

    this._registerInteractable({
      id: 'cinema_4k',
      title: '4K Anamorphic Home Cinema Wall',
      getActionText: () => this.cinemaPlaying ? 'Stop 4K Projection & Restore Lights' : 'Play 4K Cinema Film & Dim Suite',
      meshes: [screenSurface, screenBezel],
      pos: new THREE.Vector3(-2.55, 1.5, 8.4),
      radius: 4.5,
      onInteract: () => this.toggleCinema()
    });
  }

  _buildLivingTV() {
    const panel = new THREE.Mesh(new THREE.BoxGeometry(.068,1.08,1.89), this.mats.darkBronze);
    panel.position.set(-5.445,1.83,-.2);
    const canvas = document.createElement('canvas');
    canvas.width = 512; canvas.height = 288;
    this.tvCtx = canvas.getContext('2d');
    this.tvTex = new THREE.CanvasTexture(canvas);
    this.tvTex.colorSpace = THREE.SRGBColorSpace;
    this.tvTex.generateMipmaps = false;
    this.tvTex.minFilter = THREE.LinearFilter;
    // Physical anti-glare obsidian OLED glass: crisp subtle room reflection when OFF, vibrant emission when ON!
    this.tvScreenMat = new THREE.MeshPhysicalMaterial({
      color: 0x05070B,
      map: this.tvTex,
      emissiveMap: this.tvTex,
      emissive: new THREE.Color(0xFFFFFF),
      emissiveIntensity: 0.0,
      roughness: 0.04,
      metalness: 0.12,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      envMapIntensity: 0.72
    });
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(1.83,1.03), this.tvScreenMat);
    screen.position.set(-5.407,1.83,-.2);
    screen.rotation.y = Math.PI/2;
    this.scene.add(panel,screen);
    this.tvCtx.fillStyle = '#091019';
    this.tvCtx.fillRect(0,0,512,288);
    this._registerInteractable({id:'living-tv',title:'Living room TV',
      meshes:[screen,panel],pos:screen.position.clone(),radius:4.6,
      getActionText:()=>this.tvOn ? 'Turn off TV' : 'Turn on TV',
      onInteract:()=>this.toggleTV()});
  }

  toggleTV() {
    this.tvOn = !this.tvOn;
    if (this.tvScreenMat) this.tvScreenMat.emissiveIntensity = this.tvOn ? 1.0 : 0.0;
    if (!this.tvOn) {
      this.tvCtx.fillStyle = '#091019';
      this.tvCtx.fillRect(0,0,512,288);
      this.tvTex.needsUpdate = true;
    }
    this.callbacks.onStateChange?.('tv',this.tvOn,this.tvOn ? 'TV on' : 'TV off');
  }

  stopWalking() {
    for (const k of Object.keys(this.keys)) this.keys[k] = false;
    this.joyVec.x = this.joyVec.y = 0;
    this.walkGoal = null;
    this.stepDistance = 0;
  }

  toggleSeat() {
    this.gardenIntro = null;
    if (this.dollhouseMode) this.setDollhouseMode(false);
    if (this.inBed) { this.inBed = false; if (this.sleeping) { this.sleeping = false; this._applySleepMood(false); } }
    this.stopWalking();
    this.seated = !this.seated;
    this.eyeHeight = this.seated ? 1.12 : 1.64;
    if (this.seated) {
      this.targetPos.set(-2.08,1.12,1.26);
      this.targetYaw = Math.atan2(3.33,1.46);
      this.targetPitch = .068;
    } else {
      this.targetPos.set(-4.34,1.64,1.12);
      this.targetYaw = .30;
      this.targetPitch = -.08;
    }
    this.callbacks.onStateChange?.('seat',this.seated,this.seated ? 'Seated · Select the TV or fireplace' : 'Standing');
  }

  _drawCinemaFrame(t, tv = false) {
    const ctx = tv ? this.tvCtx : this.cinemaCtx;
    if (!ctx) return;
    if (!tv && !this.cinemaPlaying) {
      ctx.fillStyle = '#0D0E12';
      ctx.fillRect(0, 0, 512, 288);
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.28)';
      ctx.strokeRect(18, 18, 476, 252);
      ctx.fillStyle = 'rgba(245, 241, 234, 0.55)';
      ctx.font = '500 18px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText('DESIGN VIEW • 4K ANAMORPHIC THEATER', 256, 142);
      ctx.font = '11px monospace';
      ctx.fillStyle = '#F59E0B';
      ctx.fillText('CLICK SCREEN OR PRESS [E] TO PLAY', 256, 166);
      this.cinemaTex.needsUpdate = true;
      return;
    }

    // Photorealistic Twilight New York Film Loop reusing the already-loaded panorama image (zero extra network fetch!)
    const panoImg = this.oceanCycloMat?.map?.image;
    const readyImg = (panoImg && (panoImg.naturalWidth || panoImg.width) > 0) ? panoImg : (this._filmPanoReady && this._filmPanoImg?.naturalWidth > 0 ? this._filmPanoImg : null);
    if (!readyImg && !this._filmPanoImg) {
      this._filmPanoImg = new Image();
      this._filmPanoImg.crossOrigin = 'anonymous';
      this._filmPanoImg.onload = () => {
        this._filmPanoReady = true;
        if (this.tvOn) this._drawCinemaFrame(performance.now() * 0.001, true);
        if (this.cinemaPlaying) this._drawCinemaFrame(performance.now() * 0.001, false);
      };
      this._filmPanoImg.src = 'assets/park-horizon.jpg';
    }

    if (readyImg) {
      const iw = readyImg.naturalWidth || readyImg.width;
      const ih = readyImg.naturalHeight || readyImg.height;
      // Gentle Ken Burns architectural film pan + slow zoom
      const zoom = 1.10 + Math.sin(t * 0.11) * 0.05;
      const sw = iw / zoom;
      const sh = Math.min(ih, sw * (288 / 512));
      const panU = 0.5 + Math.sin(t * 0.08 + (tv ? 0.6 : 0.0)) * 0.42;
      const sx = Math.max(0, Math.min(iw - sw, panU * (iw - sw)));
      const sy = Math.max(0, Math.min(ih - sh, (ih - sh) * 0.48));
      ctx.drawImage(readyImg, sx, sy, sw, sh, 0, 0, 512, 288);

      // Subtle living warm-golden atmospheric sunset sheen & slow drifting haze veil
      const lx = 256 + Math.sin(t * 0.14) * 140;
      const ly = 112 + Math.cos(t * 0.10) * 18;
      const lg = ctx.createRadialGradient(lx, ly, 8, lx, ly, 210);
      lg.addColorStop(0.00, 'rgba(255,214,138,0.20)');
      lg.addColorStop(0.45, 'rgba(255,152,72,0.08)');
      lg.addColorStop(1.00, 'rgba(18,24,42,0.0)');
      ctx.fillStyle = lg;
      ctx.fillRect(0, 0, 512, 288);

      // Subtle living city shimmer specks along horizon line
      for (let i = 0; i < 18; i++) {
        const px = ((i * 31.7 + t * 1.6) % 490) + 11;
        const py = 152 + ((i * 19.3) % 36);
        const tw = 0.18 + 0.35 * (0.5 + 0.5 * Math.sin(t * 2.2 + i * 1.9));
        ctx.fillStyle = `rgba(255,228,176,${tw.toFixed(2)})`;
        ctx.fillRect(px, py, 2.0, 1.4);
      }

      // Filmic OLED vignette + razor-thin anamorphic letterbox bars
      const vg = ctx.createRadialGradient(256, 144, 110, 256, 144, 310);
      vg.addColorStop(0.0, 'rgba(0,0,0,0)');
      vg.addColorStop(1.0, 'rgba(6,8,14,0.48)');
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, 512, 288);
      ctx.fillStyle = '#07080C';
      ctx.fillRect(0, 0, 512, 13);
      ctx.fillRect(0, 275, 512, 13);
      (tv ? this.tvTex : this.cinemaTex).needsUpdate = true;
      return;
    }

    // Immediate crisp fallback gradient while photograph finishes decoding
    const g = ctx.createLinearGradient(0, 0, 0, 288);
    g.addColorStop(0.00, '#0B1630');
    g.addColorStop(0.45, '#59425A');
    g.addColorStop(0.75, '#C9783E');
    g.addColorStop(1.00, '#121826');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 288);
    ctx.fillStyle = '#07080C';
    ctx.fillRect(0, 0, 512, 13);
    ctx.fillRect(0, 275, 512, 13);
    (tv ? this.tvTex : this.cinemaTex).needsUpdate = true;
  }

  _buildVolumetricSunbeams() {
    // Delicate volumetric golden sun shafts streaming diagonally through the panoramic oceanfront glass!
    this.intSunShaftMat = new THREE.ShaderMaterial({
      vertexShader: SUN_SHAFT_VERTEX_SHADER,
      fragmentShader: SUN_SHAFT_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0.09 },
        uColor: { value: new THREE.Color(0xFFC47A) }
      }
    });
    const beamGeo = new THREE.PlaneGeometry(2.6, 5.2);
    [
      { x: -2.4,  y: 1.65, z: -1.45, rx: 0.58, ry: 0.22,  rz: -0.26 },
      { x: -2.08, y: 1.88, z: -0.62, rx: 0.36, ry: 0.14,  rz: -0.14, sx: 1.18, sy: 0.92 },
      { x: 4.8,   y: 1.65, z: -1.35, rx: 0.56, ry: -0.18, rz: -0.22 }
    ].forEach((b) => {
      const m = new THREE.Mesh(beamGeo, this.intSunShaftMat);
      m.position.set(b.x, b.y, b.z);
      m.rotation.set(b.rx, b.ry, b.rz);
      if (b.sx) m.scale.set(b.sx, b.sy || 1, 1);
      m.renderOrder = 4;
      this.scene.add(m);
    });
  }

  _buildFloorWalkCursor() {
    const ringGeo = new THREE.RingGeometry(0.18, 0.25, 32).rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0x3D74FF, transparent: true, opacity: 0.82, side: THREE.DoubleSide });
    this.walkRing = new THREE.Mesh(ringGeo, ringMat);
    this.walkRing.position.set(0, 0.015, 0);
    this.walkRing.visible = false;
    this.scene.add(this.walkRing);
  }

  // =========================================================================
  // PUBLIC ROOM TELEPORT & INTERACTIVE APPLIANCE TOGGLES
  // =========================================================================
  teleportToRoom(roomKey, withGlide = false) {
    this.routeBreak = true;
    this.introDistance = 0;
    this.stopWalking();
    this.hoveredInteractable = null;
    this.seated = false;
    this.inBed = false;
    if (this.sleeping) { this.sleeping = false; this._applySleepMood(false); }
    this.eyeHeight = 1.64;
    // Magazine-grade architectural diagonal compositions showcasing full room depth + New York sunset panorama!
    const presets = {
      reception: { x: 0.48,  z: 2.34,  yaw: 0.57,  pitch: .085 },
      kitchen:   { x: 1.92,  z: -2.05, yaw: -2.32, pitch: -0.06 },
      terrace:   { x: -3.95, z: -5.25, yaw: -1.32, pitch: -0.04 },
      spa:       { x: 2.38,  z: 4.95,  yaw: -2.52, pitch: -0.05 },
      cinema:    { x: -5.15, z: 4.65,  yaw: -2.56, pitch: -0.03 },
      bedroom:   { x: 9.42,  z: 4.86,  yaw: -2.36, pitch: -0.06 }
    };
    const p = presets[roomKey] || presets.reception;
    this.gardenIntro = roomKey === 'reception' && withGlide && !this.seenGarden ? 0 : null;
    document.body.classList.toggle('garden-intro', this.gardenIntro !== null);
    if (roomKey === 'reception') this.seenGarden = true;
    if (roomKey === 'terrace' && !this.balconyDoorsOpen) {
      this.balconyDoorsOpen = true;
    }
    this.targetPos.set(p.x, this.eyeHeight, p.z);
    if (withGlide) {
      // Smooth forward cinematic glide on entry from exterior!
      const sinY = Math.sin(p.yaw), cosY = Math.cos(p.yaw);
      // Keep the initial camera on the correct side of the kitchen boundary.
      const glide = roomKey === 'reception' || roomKey === 'kitchen' ? 0.55 : 0.9;
      this.pos.set(p.x + sinY * glide, this.eyeHeight + 0.14, p.z + cosY * glide);
      this.yaw = p.yaw - 0.08;
      this.pitch = p.pitch - 0.04;
    } else {
      this.pos.copy(this.targetPos);
      this.yaw = p.yaw;
      this.pitch = p.pitch;
    }
    this.targetYaw = p.yaw;
    this.targetPitch = p.pitch;
    this.requestShadowUpdate();
  }

  getCurrentRoomKey() {
    if (this.pos.z < -3.6) return 'terrace';
    if (this.pos.z > 3.8) {
      if (this.pos.x > 8.4) return 'bedroom';
      return this.pos.x < 1.2 ? 'cinema' : 'spa';
    }
    return this.pos.x > 1.3 ? 'kitchen' : 'reception';
  }

  getRadarCoords() {
    // Maps full L-shaped penthouse world x [-6.2..14.6], z [-7.2..9.2] -> SVG viewBox [4..136], [4..90]
    const ux = THREE.MathUtils.clamp((this.pos.x - (-6.2)) / 20.8, 0, 1);
    const uz = THREE.MathUtils.clamp((this.pos.z - (-7.2)) / 16.4, 0, 1);
    return {
      metres: this.walkMetres || 0,
      jump: this.routeBreak,
      rx: 8 + ux * 124,
      ry: 8 + uz * 80,
      rotDeg: -THREE.MathUtils.radToDeg(this.yaw)
    };
  }

  setMainLights(on) {
    this.mainLightsOn = on;
    this.mainLightList.forEach((item) => {
      item.light.intensity = on ? item.base : 0.05;
    });
    this.bedLampMats?.forEach((m) => {
      m.emissiveIntensity = on ? 1.15 : 0.06;
    });
    this.chandelierCrystalMats.forEach((m) => {
      m.color.setHex(on ? 0xFFF3DE : 0x62584D);
      if ('emissiveIntensity' in m) m.emissiveIntensity = on ? 0.45 : 0.0;
    });
    if (this.kitchenPendantStrip) {
      this.kitchenPendantStrip.material.color.setHex(on ? 0xFFE6B3 : 0x4A4238);
    }
  }

  setCoveLeds(on) {
    this.coveLedsOn = on;
    this.coveLightList.forEach((item) => {
      item.light.intensity = on ? item.base : 0.0;
    });
    this.coveMatList.forEach((item) => {
      item.mat.color.copy(item.baseColor).multiplyScalar(on ? item.intensity : 0.18);
    });
  }

  toggleFaucet(which = 'kitchen') {
    this.faucets[which] = !this.faucets[which];
    const anyWater = Object.values(this.faucets).some(Boolean);
    const labels = {
      kitchen: 'Kitchen Brass Gooseneck Faucet',
      spaLeft: 'Left Spa Brass Vanity Faucet',
      spaRight: 'Right Spa Brass Vanity Faucet',
      shower: 'Walk-In Brass Rainfall Shower'
    };
    if (this.callbacks.onStateChange) {
      this.callbacks.onStateChange('water', anyWater, `${labels[which]} ${this.faucets[which] ? 'OPENED' : 'CLOSED'}`);
    }
    return this.faucets[which];
  }

  toggleAllRoomWater() {
    const room = this.getCurrentRoomKey();
    if (room === 'spa') {
      const next = !(this.faucets.spaLeft || this.faucets.spaRight || this.faucets.shower);
      this.faucets.spaLeft = next;
      this.faucets.spaRight = next;
      this.faucets.shower = next;
    } else {
      this.faucets.kitchen = !this.faucets.kitchen;
    }
    const anyWater = Object.values(this.faucets).some(Boolean);
    if (this.callbacks.onStateChange) {
      this.callbacks.onStateChange('water', anyWater, anyWater ? 'Brass Faucets Running' : 'All Faucets Shut Off');
    }
  }

  toggleFridge() {
    this.fridgeOpen = !this.fridgeOpen;
    if (this.callbacks.onStateChange) {
      this.callbacks.onStateChange('fridge', this.fridgeOpen, this.fridgeOpen ? 'Sub-Zero French-Door Fridge Opened (3°C LEDs Active)' : 'Refrigerator Doors Closed');
    }
  }

  cycleOven() {
    if (!this.ovenOn) {
      this.ovenOn = true;
      this.ovenDoorOpen = false;
    } else if (!this.ovenDoorOpen) {
      this.ovenDoorOpen = true;
    } else {
      this.ovenDoorOpen = false;
      this.ovenOn = false;
    }
    this.ovenLight.intensity = this.ovenOn ? 2.4 : 0;
    this.ovenDisplayMat.color.setHex(this.ovenOn ? 0xFFA733 : 0x332922);
    if (this.callbacks.onStateChange) {
      const msg = !this.ovenOn ? 'Gaggenau Wall Oven Off' : (this.ovenDoorOpen ? 'Wall Oven Door Opened (220°C Cavity Lit)' : 'Wall Oven Heating (220°C Convection)');
      this.callbacks.onStateChange('oven', this.ovenOn || this.cooktopOn, msg);
    }
  }

  toggleCooktop() {
    this.cooktopOn = !this.cooktopOn;
    this.inductionMat.color.setHex(this.cooktopOn ? 0xFF451A : 0x2A1816);
    if (this.callbacks.onStateChange) {
      this.callbacks.onStateChange('oven', this.ovenOn || this.cooktopOn, this.cooktopOn ? '4-Zone Induction Cooktop Ignited' : 'Induction Cooktop Off');
    }
  }

  toggleCabinet(key, label = 'Cabinet') {
    this.cabinets[key] = !this.cabinets[key];
    const anyOpen = Object.values(this.cabinets).some(Boolean);
    if (this.callbacks.onStateChange) {
      this.callbacks.onStateChange('cabinets', anyOpen, `${label} ${this.cabinets[key] ? 'Opened' : 'Closed'}`);
    }
  }

  toggleAllCabinets() {
    const anyOpen = Object.values(this.cabinets).some(Boolean);
    const next = !anyOpen;
    Object.keys(this.cabinets).forEach((k) => { this.cabinets[k] = next; });
    if (this.callbacks.onStateChange) {
      this.callbacks.onStateChange('cabinets', next, next ? 'Fluted-Oak Cabinets & Soft-Close Drawers Opened' : 'All Cabinets & Drawers Closed');
    }
  }

  toggleCurtains() {
    this.curtainsClosed = !this.curtainsClosed;
    if (this.callbacks.onStateChange) {
      this.callbacks.onStateChange('curtains', this.curtainsClosed, this.curtainsClosed ? 'Motorized Sheer Curtains Drawn' : 'Sheer Curtains Opened');
    }
  }

  toggleBalconyDoors() {
    this.balconyDoorsOpen = !this.balconyDoorsOpen;
    if (this.callbacks.onStateChange) {
      this.callbacks.onStateChange('balcony', this.balconyDoorsOpen, this.balconyDoorsOpen ? 'Sliding Glass Doors Open — Walk Outside Onto Sky Terrace!' : 'Balcony Glass Doors Closed');
    }
  }

  toggleCinema() {
    this.cinemaPlaying = !this.cinemaPlaying;
    this.setMainLights(!this.cinemaPlaying);
    this._drawCinemaFrame(performance.now() * 0.001);
    if (this.callbacks.onStateChange) {
      this.callbacks.onStateChange('cinema', this.cinemaPlaying, this.cinemaPlaying ? '4K Anamorphic Cinema Playing — Lights Dimmed' : 'Cinema Standby');
    }
  }

  setDollhouseMode(on) {
    if (on && this.seated) this.toggleSeat();
    if (on && this.inBed) this.toggleBed();
    this.hoveredInteractable = null;
    this.dollhouseMode = !!on;
    if (this.ceilingGroup) this.ceilingGroup.visible = !this.dollhouseMode;
    if (this.dollhouseMode) {
      this._dhAzimuth = 0.62;
      this._dhTargetAz = 0.62;
      this._dhPolar = 0.84;
      this._dhRadius = 22.8;
      this.walkRing.visible = false;
    } else {
      this.camera.rotation.order = 'YXZ';
      this.pos.copy(this.targetPos);
      this.yaw = this.targetYaw;
      this.pitch = this.targetPitch;
    }
    if (this.callbacks && this.callbacks.onStateChange) {
      this.callbacks.onStateChange('dollhouse', this.dollhouseMode, this.dollhouseMode ? '3D Dollhouse Cutaway Active — Drag to Orbit, Click a Room to Enter' : 'Returned to First-Person Walkthrough');
    }
  }

  setSunDirection(dirVec) {
    if (this.sunLight && dirVec) {
      this.sunLight.position.set(dirVec.x * 26, Math.max(4.5, dirVec.y * 28), dirVec.z * 26);
      this.requestShadowUpdate();
    }
  }

  cycleMaterialPalette(idx) {
    this.materialIdx = idx;
    if (idx === 0) {
      // Desert Bronze Travertine & Natural European Oak (Included)
      this.mats.travertine.color.setHex(0xF7F1E6);
      if (this.mats.planterStone) this.mats.planterStone.color.setHex(0xEAE1D2);
      this.mats.oakFloor.color.setHex(0xF5EDE2);
      this.mats.flutedOak.color.setHex(0xCFA87C);
      if (this.mats.boucleCream) this.mats.boucleCream.color.setHex(0xEFE6D8);
      if (this.mats.plasterWall) this.mats.plasterWall.color.setHex(0xEAE0D0);
    } else if (idx === 1) {
      // Smoked Walnut Penthouse (+$42,000)
      this.mats.travertine.color.setHex(0xDFD3C3);
      if (this.mats.planterStone) this.mats.planterStone.color.setHex(0xD5C8B8);
      this.mats.oakFloor.color.setHex(0x8C6B4F);
      this.mats.flutedOak.color.setHex(0x6E4E35);
      if (this.mats.boucleCream) this.mats.boucleCream.color.setHex(0xC9B9A6);
      if (this.mats.plasterWall) this.mats.plasterWall.color.setHex(0xD2C3B0);
    } else {
      // Calacatta Marble & Pale Nordic Ash (+$68,000)
      this.mats.travertine.color.setHex(0xFAFAFC);
      if (this.mats.planterStone) this.mats.planterStone.color.setHex(0xF2F0EC);
      this.mats.oakFloor.color.setHex(0xF7F5F0);
      this.mats.flutedOak.color.setHex(0xDFCBB2);
      if (this.mats.boucleCream) this.mats.boucleCream.color.setHex(0xEDEAE4);
      if (this.mats.plasterWall) this.mats.plasterWall.color.setHex(0xF2EFE9);
    }
    this.requestShadowUpdate();
  }

  setTimeOfDay(norm) {
    this.timeNorm = Math.max(0, Math.min(1, norm));
    this._captureInteriorCubeReflections();
    const sunsetW = THREE.MathUtils.smoothstep(this.timeNorm, 0.42, 0.72) * (1 - THREE.MathUtils.smoothstep(this.timeNorm, 0.76, 0.95));
    const nightW = THREE.MathUtils.smoothstep(this.timeNorm, 0.76, 0.96);

    const dayCol = new THREE.Color(0xFFF6E8);
    const sunsetCol = new THREE.Color(0xFFBC68);
    const nightCol = new THREE.Color(0x305298);
    this.sunLight.target.position.set(-2.25, 0.35, 0.25);
    if (!this.sunLight.target.parent) this.scene.add(this.sunLight.target);
    // Angle sun through the circular skylight & sculptural tree onto sofa/rug for genuine organic leaf dapple!
    this.sunLight.position.set(-0.6 + 3.4 * (this.timeNorm - 0.5), 14.2, -9.0 + 1.8 * (this.timeNorm - 0.5));
    this.sunLight.color.copy(dayCol).lerp(sunsetCol, sunsetW * 0.62).lerp(nightCol, nightW);
    this.sunLight.intensity = THREE.MathUtils.lerp(2.75, 0.14, nightW);
    this.hemiLight.intensity = THREE.MathUtils.lerp(0.46, 0.20, nightW);
    if (this.skyPortalLight) {
      this.skyPortalLight.intensity = THREE.MathUtils.lerp(0.44, 0.16, nightW);
    }
    this.renderer.toneMappingExposure = THREE.MathUtils.lerp(0.90, 0.98, nightW);
    if (this.intSunShaftMat) {
      this.intSunShaftMat.uniforms.uOpacity.value = THREE.MathUtils.lerp(0.09, 0.0, nightW);
      this.intSunShaftMat.uniforms.uColor.value.copy(dayCol).lerp(sunsetCol, sunsetW);
    }

    const panoTint = new THREE.Color(0xF6F2EC).lerp(new THREE.Color(0xF5D2B0), sunsetW * 0.22).lerp(new THREE.Color(0x283A62), nightW * 0.78);
    this.oceanCycloMat.color.copy(panoTint);
    this.cityCycloMat.color.copy(panoTint);
    this.upperSkyMat.color.copy(new THREE.Color(0x6D96C4).lerp(new THREE.Color(0x5A6C88), sunsetW).lerp(new THREE.Color(0x090F22), nightW));
    this.requestShadowUpdate();
  }

  // =========================================================================
  // COLLISION-SAFE WALKING, CLICK-TO-WALK & PROXIMITY / CLICK INTERACTION
  // =========================================================================
  _tryMoveTo(nx, nz) {
    // Clamp L-shaped penthouse outer bounds (Master Bedroom extends east x: 8.4..14.6 for z > 3.8!)
    let z = THREE.MathUtils.clamp(nz, -6.90, 8.85);
    const maxBoundX = z > 3.85 ? 14.22 : 8.15;
    let x = THREE.MathUtils.clamp(nx, -5.95, maxBoundX);
    const r = 0.32; // player body radius

    for (let i = 0; i < this.colliders.length; i++) {
      const c = this.colliders[i];
      if (c.blockingFn && !c.blockingFn()) continue;
      if (x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ) {
        // Slide smoothly along whichever axis penetrates less
        const penLeft = (x + r) - c.minX;
        const penRight = c.maxX - (x - r);
        const penTop = (z + r) - c.minZ;
        const penBot = c.maxZ - (z - r);
        const minPen = Math.min(penLeft, penRight, penTop, penBot);
        if (minPen === penLeft) x = c.minX - r;
        else if (minPen === penRight) x = c.maxX + r;
        else if (minPen === penTop) z = c.minZ - r;
        else z = c.maxZ + r;
      }
    }
    this.targetPos.x = x;
    this.targetPos.z = z;
  }

  _bindEvents() {
    const stopIntro = () => { this.gardenIntro = null; document.body.classList.remove('garden-intro'); };
    window.addEventListener('pointerdown', e => { if (!e.target.closest?.('#restore-hud-btn')) stopIntro(); }, true);
    window.addEventListener('keydown', stopIntro, true);
    window.addEventListener('wheel', stopIntro, {passive:true});
    window.addEventListener('blur', () => this.stopWalking());
    let dragging = false;
    let didDrag = false;
    let sx = 0, sy = 0;
    const el = this.renderer.domElement;

    el.addEventListener('pointerdown', (e) => {
      if (!this.active) return;
      dragging = true;
      didDrag = false;
      sx = e.clientX;
      sy = e.clientY;
    });

    window.addEventListener('pointermove', (e) => {
      if (!this.active) return;
      const rect = el.getBoundingClientRect();
      if (dragging) {
        const dx = e.clientX - sx;
        const dy = e.clientY - sy;
        if (Math.abs(dx) > 4 || Math.abs(dy) > 4) didDrag = true;
        sx = e.clientX;
        sy = e.clientY;
        if (this.dollhouseMode) {
          this._dhTargetAz = (this._dhTargetAz ?? 0.62) - dx * 0.0065;
          this._dhPolar = THREE.MathUtils.clamp((this._dhPolar ?? 0.86) - dy * 0.005, 0.35, 1.24);
        } else {
          this.targetYaw += dx * 0.0042;
          this.targetPitch = THREE.MathUtils.clamp(this.targetPitch + dy * 0.0034, -1.05, 0.95);
        }
      } else if (
        e.clientX >= rect.left && e.clientX <= rect.right &&
        e.clientY >= rect.top && e.clientY <= rect.bottom &&
        e.target === el
      ) {
        this.pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        this.pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        this._hoverDirty = true;
      }
    });

    window.addEventListener('pointerup', (e) => {
      if (!this.active) { dragging = false; return; }
      if (dragging && !didDrag && e.target === el) {
        this._handleSceneClick(e);
      }
      dragging = false;
    });
    window.addEventListener('pointercancel', () => { dragging = false; });

    window.addEventListener('keydown', (e) => {
      if (!this.active) return;
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA')) return;
      const k = e.key.toLowerCase();
      if (k === 'w') this.keys.w = true;
      if (k === 's') this.keys.s = true;
      if (k === 'a') this.keys.a = true;
      if (k === 'd') this.keys.d = true;
      if (k === 'arrowup') { this.keys.up = true; e.preventDefault(); }
      if (k === 'arrowdown') { this.keys.down = true; e.preventDefault(); }
      if (k === 'arrowleft') { this.keys.left = true; e.preventDefault(); }
      if (k === 'arrowright') { this.keys.right = true; e.preventDefault(); }
      if (k === 'shift') this.keys.shift = true;
      if (k === 'e') {
        const target = this.hoveredInteractable || this.nearbyInteractable;
        if (target) target.onInteract();
      }
    });

    window.addEventListener('keyup', (e) => {
      const k = e.key.toLowerCase();
      if (k === 'w') this.keys.w = false;
      if (k === 's') this.keys.s = false;
      if (k === 'a') this.keys.a = false;
      if (k === 'd') this.keys.d = false;
      if (k === 'arrowup') this.keys.up = false;
      if (k === 'arrowdown') this.keys.down = false;
      if (k === 'arrowleft') this.keys.left = false;
      if (k === 'arrowright') this.keys.right = false;
      if (k === 'shift') this.keys.shift = false;
    });

    window.addEventListener('resize', () => this.resize());
  }

  _updateHoverRaycast() {
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
    const hits = this.raycaster.intersectObjects(this._allInteractMeshes, false);
    if (hits.length > 0 && hits[0].distance < 9.5) {
      const id = hits[0].object.userData.interactId;
      this.hoveredInteractable = this.interactables.find((x) => x.id === id) || null;
      this.renderer.domElement.style.cursor = 'pointer';
      this.walkRing.visible = false;
      return;
    }

    this.hoveredInteractable = null;

    // Check floor hit for Click-to-Walk ring!
    const floorHits = this.raycaster.intersectObjects(this.floorMeshes, false);
    if (floorHits.length > 0 && floorHits[0].distance < 16) {
      this.walkRing.position.set(floorHits[0].point.x, floorHits[0].point.y + 0.015, floorHits[0].point.z);
      this.walkRing.visible = true;
      this.renderer.domElement.style.cursor = 'pointer';
    } else {
      this.walkRing.visible = false;
      this.renderer.domElement.style.cursor = 'grab';
    }
  }

  _handleSceneClick(e) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);

    const hits = this.raycaster.intersectObjects(this._allInteractMeshes, false);

    if (hits.length > 0 && hits[0].distance < 11.5) {
      const id = hits[0].object.userData.interactId;
      const spec = this.interactables.find((x) => x.id === id);
      if (spec) {
        // If user clicked an appliance from across the room (> 2.9m away), walk right up to it AND operate it!
        const dist = this.pos.distanceTo(spec.pos);
        if (dist > 2.9 && !this.seated && !['sofa','living-tv','reception_fireplace'].includes(id)) {
          const dir = new THREE.Vector3().subVectors(this.pos, spec.pos).setY(0).normalize();
          this.walkGoal = spec.pos.clone().addScaledVector(dir, 1.45);
        }
        spec.onInteract();
        return;
      }
    }

    // Otherwise Click-on-Floor Smooth Walk (or drop straight inside when clicking from Dollhouse!)
    const floorHits = this.raycaster.intersectObjects(this.floorMeshes, false);
    if (floorHits.length > 0 && floorHits[0].distance < 40) {
      if (this.seated) this.toggleSeat();
      if (this.inBed) this.toggleBed();
      if (this.dollhouseMode) {
        this._tryMoveTo(floorHits[0].point.x, floorHits[0].point.z);
        this.setDollhouseMode(false);
      } else this.walkGoal = floorHits[0].point.clone();
    }
  }

  setAdaptiveDpr(nextDpr) {
    const isMob = window.matchMedia && (window.matchMedia('(pointer:coarse)').matches || window.innerWidth < 820);
    const maxCap = this.qualityMode === 'smooth' ? 1.0 : ultraPixelRatio(isMob);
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
    const isMob = window.matchMedia && (window.matchMedia('(pointer:coarse)').matches || window.innerWidth < 820);
    this.qualityMode = mode;
    this.budget = null;
    this.nativeRatio = ultraPixelRatio(isMob);
    this.dpr = smooth
      ? Math.min(window.devicePixelRatio || 1, 1.0)
      : ultraPixelRatio(isMob);
    // Changing the DPR alone does not update MSAA on the composer's buffers.
    const samples = mode === 'ultra' ? (isMob ? 2 : 4) : 0;
    setSamples(this.msaaTarget, samples);
    this.fxaaPass.enabled = smooth;
    this.vfbPass.uniforms.uResolveEdges.value = mode === 'auto' ? 1 : 0;
    this.vfbPass.uniforms.uSharpness.value = mode === 'auto' ? .62 : 0.28;
    if (this.bloomPass) this.bloomPass.enabled = !smooth;
    if (this.hdrPrePass && this.hdrPrePass.uniforms.uGlare) {
      this.hdrPrePass.uniforms.uGlare.value = smooth ? 0.04 : 0.08;
    }
    this.renderer.setPixelRatio(this.dpr);
    if (this.composer && this.composer.setPixelRatio) this.composer.setPixelRatio(this.dpr);
    this.resize();
    return this.qualityMode;
  }

  resize() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const dpr = this.dpr || Math.min(window.devicePixelRatio || 1, 1.5);
    const aspect = w / Math.max(1, h);
    this.camera.aspect = aspect;
    const baseFov = aspect < 0.85 ? THREE.MathUtils.clamp(76 - aspect * 18, 60, 74) : 56;
    if (!this._userZoomed) this.camera.fov = baseFov;
    this.camera.updateProjectionMatrix();
    if (this._lastWidth === w && this._lastHeight === h && this._lastDpr === dpr) return;
    this._lastWidth = w;
    this._lastHeight = h;
    this._lastDpr = dpr;
    this.renderer.setSize(w, h);
    const rtW = Math.max(1, Math.floor(w * dpr));
    const rtH = Math.max(1, Math.floor(h * dpr));
    this.composer.setSize(w, h);
    if (this.hdrPrePass) this.hdrPrePass.uniforms.uResolution.value = [rtW, rtH];
    if (this.vfbPass) this.vfbPass.uniforms.uResolution.value = [rtW, rtH];
    if (this.fxaaPass) this.fxaaPass.material.uniforms['resolution'].value.set(1 / rtW, 1 / rtH);
  }

  update(dt, elapsed) {
    if (!this.active) return;

    if (this.dollhouseMode) {
      this._dhAzimuth = (this._dhAzimuth ?? 0.62) + ((this._dhTargetAz ?? 0.62) - (this._dhAzimuth ?? 0.62)) * (1 - Math.exp(-dt * 7));
      const r = this._dhRadius ?? 22.8;
      const p = this._dhPolar ?? 0.84;
      const cx = 4.1, cz = 1.6;
      this.camera.position.set(
        cx + Math.cos(this._dhAzimuth) * Math.sin(p) * r,
        1.2 + Math.cos(p) * r,
        cz + Math.sin(this._dhAzimuth) * Math.sin(p) * r
      );
      this.camera.lookAt(cx, 0.6, cz);
    } else {
      // 1. First-Person WASD / Arrow / On-Screen Walk Pad Movement
      const speed = (this.keys.shift ? 1.85 : 1.28) * dt;
      const startX = this.targetPos.x, startZ = this.targetPos.z;
      let fwd = (this.keys.w || this.keys.up ? 1 : 0) - (this.keys.s || this.keys.down ? 1 : 0) + this.joyVec.y;
      let strafe = (this.keys.d || this.keys.right ? 1 : 0) - (this.keys.a || this.keys.left ? 1 : 0) + this.joyVec.x;

      if (Math.abs(fwd) > 0.01 || Math.abs(strafe) > 0.01) {
        if (this.seated) this.toggleSeat();
        if (this.inBed) this.toggleBed();
        this.walkGoal = null;
        const len = Math.hypot(fwd, strafe);
        if (len > 1) { fwd /= len; strafe /= len; }
        const sinY = Math.sin(this.yaw);
        const cosY = Math.cos(this.yaw);
        const dx = (-sinY * fwd + cosY * strafe) * speed;
        const dz = (-cosY * fwd - sinY * strafe) * speed;
        this._tryMoveTo(this.targetPos.x + dx, this.targetPos.z + dz);
      } else if (this.walkGoal && !this.seated && !this.inBed) {
        const x = this.walkGoal.x - startX, z = this.walkGoal.z - startZ;
        const distance = Math.hypot(x,z);
        if (distance < .04) this.walkGoal = null;
        else {
          const ratio = Math.min(1,speed/distance);
          this._tryMoveTo(startX+x*ratio,startZ+z*ratio);
          if (Math.hypot(this.targetPos.x-startX,this.targetPos.z-startZ) < .0001) this.walkGoal = null;
        }
      }
      const walked = Math.hypot(this.targetPos.x-startX,this.targetPos.z-startZ);
      if (!this.seated && !this.inBed && walked > 0 && walked < .15) {
        this.walkMetres = (this.walkMetres || 0) + walked;
        this.stepDistance += walked;
        if (this.stepDistance >= .69) {
          this.stepDistance -= .69;
          const rug = (this.pos.x < -.5 && this.pos.x > -4.5 && Math.abs(this.pos.z) < 1.75) || (this.pos.x > 9.4 && this.pos.x < 13.7 && this.pos.z > 5.5 && this.pos.z < 8.8);
          this.callbacks.onStep?.(rug ? 'rug' : this.getCurrentRoomKey());
        }
      }
      const posDamp = 1 - Math.exp(-dt * (this.seated || this.inBed ? 4.8 : 9.5));
      const lookDamp = 1 - Math.exp(-dt * 14.0);

      this.pos.x += (this.targetPos.x - this.pos.x) * posDamp;
      this.pos.z += (this.targetPos.z - this.pos.z) * posDamp;
      const strideBob = walked > .001 && !this.seated && !this.inBed ? Math.sin(this.stepDistance * Math.PI * 2 / .69) * .014 : 0;
      this.pos.y += (this.eyeHeight + strideBob - this.pos.y) * (1 - Math.exp(-dt * (this.seated || this.inBed ? 6 : 16)));

      this.yaw += (this.targetYaw - this.yaw) * lookDamp;
      this.pitch += (this.targetPitch - this.pitch) * lookDamp;
      if (this.entryDistance != null) {
        const d = this.entryDistance;
        const settle = THREE.MathUtils.smoothstep(-d,0,2.6466);
        // The reception looks out along -Z. Approach from the terrace facing +Z.
        this.pos.set(-.98+.60*settle,1.64,-3.55-d);
        this.yaw = Math.PI - 1.19*settle;
        this.pitch = -.09*settle;
        if (this.entryFrom) {
          const a = this.entryFrom;
          this.pos.x += (a.pos.x+.38)*settle;
          this.pos.y += (a.pos.y-1.64)*settle;
          this.pos.z += (a.pos.z+3.55-2.6466)*settle;
          const angle = a.yaw-Math.PI;
          this.yaw = Math.PI+Math.atan2(Math.sin(angle),Math.cos(angle))*settle;
          this.pitch = a.pitch*settle;
        }
        this.targetPos.copy(this.pos);
        this.targetYaw = this.yaw;
        this.targetPitch = this.pitch;
        // Discard the terrace on the exterior side of the shared window plane.
        this.camera.near = Math.max(.12,d-.18);
        this.camera.updateProjectionMatrix();
      } else if (this.gardenIntro !== null && this.gardenIntro !== undefined && !this.seated) {
        this.gardenIntro += dt;
        const ease = (a,b) => THREE.MathUtils.smootherstep(this.gardenIntro,a,b);
        const approach = ease(0,3.9), lift = ease(3.6,7.2), settle = ease(7.3,10);
        const displacement = Math.hypot(.82,1.51) * approach;
        this.walkMetres = (this.walkMetres || 0) + displacement - (this.introDistance || 0);
        this.introDistance = displacement;
        this.pos.set(.98-.82*approach,1.61-.34*approach+.37*lift,3.04-1.51*approach);
        this.targetPos.copy(this.pos);
        this.targetYaw = this.yaw = .58+.23*approach-.26*lift;
        this.targetPitch = this.pitch = .12-.29*approach+.72*lift-.44*settle;
        if (this.gardenIntro >= 10) {
          this.gardenIntro = null;
          document.body.classList.remove('garden-intro');
        }
      }

      this.camera.position.copy(this.pos);
      this.camera.rotation.y = this.yaw;
      this.camera.rotation.x = this.pitch;
    }

    // The host owns input during the crossing. Avoid layout reads and raycasts
    // for the hidden room HUD until the user is back in walk mode.
    if (this.entryDistance == null) this._syncWalkControls();

    // 3. Animate Articulated 3D Doors, Fridge, Ovens, Cabinets, Drawers, Curtains & Water!
    const mechDamp = 1 - Math.exp(-dt * 7.5);

    // Sub-Zero French-Door Fridge Hinges (Swing OUTWARD toward -Z into the kitchen!)
    this.fridgeAnim += ((this.fridgeOpen ? 1 : 0) - this.fridgeAnim) * mechDamp;
    this.fridgeContents.visible = this.fridgeOpen || this.fridgeAnim > .001;
    this.fridgePivotL.rotation.y = this.fridgeAnim * 1.46;
    this.fridgePivotR.rotation.y = -this.fridgeAnim * 1.46;
    this.fridgeLight.intensity = this.fridgeAnim * 0.62;

    // Gaggenau Bottom-Hinged Wall Oven Door (Tilts OUTWARD & DOWNWARD toward -Z!)
    this.ovenAnim += ((this.ovenDoorOpen ? 1 : 0) - this.ovenAnim) * mechDamp;
    this.ovenDoorPivot.rotation.x = -this.ovenAnim * 1.22;

    // Fluted-Oak Upper Cabinets & Tall Pantry (Swing OUTWARD toward -Z, capped to prevent clipping!)
    ['u1', 'u2', 'u3', 'u4', 'pantry'].forEach((k) => {
      this.cabAnims[k] += ((this.cabinets[k] ? 1 : 0) - this.cabAnims[k]) * mechDamp;
      const pv = this[`pivot_${k}`];
      const maxAngle = k === 'pantry' ? 1.04 : 1.28;
      if (pv) pv.pivot.rotation.y = pv.dir * (this.cabAnims[k] * maxAngle);
      if (this.cabShelfLights[k]) {
        this.cabShelfLights[k].material.color.setHex(this.cabAnims[k] > 0.15 ? 0xFFD98E : 0x3D3126);
      }
    });
    ['d1', 'd2'].forEach((k) => {
      this.cabAnims[k] += ((this.cabinets[k] ? 1 : 0) - this.cabAnims[k]) * mechDamp;
      const m = this[`mesh_${k}`];
      if (m) m.position.z = this[`baseZ_${k}`] + this.cabAnims[k] * 0.44;
    });
    this.cabAnims.spaDrawer += ((this.cabinets.spaDrawer ? 1 : 0) - this.cabAnims.spaDrawer) * mechDamp;
    if (this.mesh_spaDrawer) {
      this.mesh_spaDrawer.position.z = this.baseZ_spaDrawer - this.cabAnims.spaDrawer * 0.40;
    }

    // Sliding Balcony Glass Doors & Sheer Linen Curtains
    this.balconyProgress += ((this.balconyDoorsOpen ? 1 : 0) - this.balconyProgress) * mechDamp;
    this.slidingDoors.forEach((sd, idx) => {
      sd.group.position.x = sd.baseX + (idx === 0 ? 1 : -1) * sd.slideDist * this.balconyProgress;
    });

    this.curtainProgress += ((this.curtainsClosed ? 1 : 0) - this.curtainProgress) * mechDamp;
    // Skip CPU Verlet curtain solver when player is inside Cinema or Spa back rooms (z > 3.9)!
    if (this.pos.z <= 3.9 || this.dollhouseMode) {
      const subDt = Math.min(0.022, dt);
      const windPower = this.balconyDoorsOpen ? 1.35 : 0.28;
      this.curtainMeshes.forEach((cm) => {
        cm.mesh.scale.x = 1 + this.curtainProgress * 3.2;
        cm.mesh.position.x = cm.baseX + cm.dir * this.curtainProgress * 1.40;

        const pos = cm.geo.attributes.position;
        const arr = pos.array;
        const prev = cm.prev;
        const rest = cm.rest;
        const pinned = cm.pinned;
        const cols = cm.cols, rows = cm.rows, stride = cols + 1;
        const count = stride * (rows + 1);
        const dt2 = subDt * subDt;

        for (let idx = 0; idx < count; idx++) {
          if (pinned[idx]) continue;
          const i3 = idx * 3;
          const x = arr[i3], y = arr[i3 + 1], z = arr[i3 + 2];
          const vx = (x - prev[i3]) * 0.94;
          const vy = (y - prev[i3 + 1]) * 0.94;
          const vz = (z - prev[i3 + 2]) * 0.94;
          prev[i3] = x; prev[i3 + 1] = y; prev[i3 + 2] = z;

          const rIdx = Math.floor(idx / stride);
          const rFrac = rIdx / rows;
          const isWeightedHem = rIdx === rows;
          const bellyProfile = Math.sin(rFrac * Math.PI * 0.88);
          const gust = (
            Math.sin(elapsed * 2.0 + x * 2.8 + y * 1.5 + cm.phase) * 0.62 +
            Math.cos(elapsed * 3.4 - y * 2.4 + cm.phase) * 0.34 +
            0.26
          ) * windPower * (isWeightedHem ? 0.36 : (0.35 + 0.65 * bellyProfile));
          const sideSway = Math.sin(elapsed * 1.4 + y * 1.7 + cm.phase) * 0.16 * windPower;
          const pleatRestoreZ = (rest[i3 + 2] - z) * 2.2;
          const grav = isWeightedHem ? -22.0 : -11.5;

          arr[i3]     = x + vx + sideSway * dt2;
          arr[i3 + 1] = y + vy + grav * dt2;
          arr[i3 + 2] = THREE.MathUtils.clamp(z + vz + (gust + pleatRestoreZ) * dt2, -0.18, 0.34);
        }

        const sX = cm.segX, sY = cm.segY;
        for (let iter = 0; iter < 3; iter++) {
          for (let r = 0; r <= rows; r++) {
            for (let c = 0; c <= cols; c++) {
              const idx = r * stride + c;
              const i3 = idx * 3;
              if (r < rows) {
                const j = (r + 1) * stride + c, j3 = j * 3;
                const dx = arr[j3] - arr[i3], dy = arr[j3 + 1] - arr[i3 + 1], dz = arr[j3 + 2] - arr[i3 + 2];
                const d = Math.hypot(dx, dy, dz) || 0.0001;
                const diff = (d - sY) / d;
                if (pinned[idx]) {
                  arr[j3] -= dx * diff; arr[j3 + 1] -= dy * diff; arr[j3 + 2] -= dz * diff;
                } else {
                  const h = diff * 0.5;
                  arr[i3] += dx * h; arr[i3 + 1] += dy * h; arr[i3 + 2] += dz * h;
                  arr[j3] -= dx * h; arr[j3 + 1] -= dy * h; arr[j3 + 2] -= dz * h;
                }
              }
              if (c < cols) {
                const j = idx + 1, j3 = j * 3;
                const dx = arr[j3] - arr[i3], dy = arr[j3 + 1] - arr[i3 + 1], dz = arr[j3 + 2] - arr[i3 + 2];
                const d = Math.hypot(dx, dy, dz) || 0.0001;
                const diff = (d - sX) / d;
                if (!pinned[idx] && !pinned[j]) {
                  const h = diff * 0.45;
                  arr[i3] += dx * h; arr[i3 + 1] += dy * h; arr[i3 + 2] += dz * h;
                  arr[j3] -= dx * h; arr[j3 + 1] -= dy * h; arr[j3 + 2] -= dz * h;
                }
              }
            }
          }
        }
        pos.needsUpdate = true;
        cm.geo.computeVertexNormals();
      });
    }

    // REAL-TIME 2-BONE ANALYTICAL IK SOLVER FOR SCULPTURAL BRASS ARCHITECT LAMP
    if (this.ikLamp) {
      const ik = this.ikLamp;
      const goal = ik.presets[ik.presetIdx].target;
      ik.curTarget.lerp(goal, 1 - Math.exp(-dt * 5.2));
      const tx = ik.curTarget.x;
      const ty = ik.curTarget.y - 1.00;
      const tz = ik.curTarget.z;
      const yaw = Math.atan2(tx, tz);
      const planar = Math.hypot(tx, tz);
      const dist = Math.max(0.15, Math.min(ik.L1 + ik.L2 - 0.02, Math.hypot(planar, ty)));
      const cosElbow = THREE.MathUtils.clamp((ik.L1 * ik.L1 + ik.L2 * ik.L2 - dist * dist) / (2 * ik.L1 * ik.L2), -1, 1);
      const elbowBend = Math.PI - Math.acos(cosElbow);
      const cosSh = THREE.MathUtils.clamp((ik.L1 * ik.L1 + dist * dist - ik.L2 * ik.L2) / (2 * ik.L1 * dist), -1, 1);
      const aimElev = Math.atan2(planar, ty);
      const shTilt = aimElev - Math.acos(cosSh);
      ik.shoulder.rotation.set(shTilt, yaw, 0, 'YXZ');
      ik.elbow.rotation.x = elbowBend;
      ik.head.rotation.x = -(shTilt + elbowBend) + 0.18;
    }

    // Update Interior GPU Particles (Embers & Kitchen Sink Splash Mist!)
    if (this.emberParticleMat) {
      this.emberParticleMat.uniforms.uTime.value = elapsed;
      this.emberParticles.visible = this.fireplaceOn || this.terraceFireOn;
    }
    if (this.sinkSplashMat) {
      this.sinkSplashMat.uniforms.uTime.value = elapsed;
      this.sinkSplashParticles.visible = !!this.faucets.kitchen;
    }

    // Kitchen Brass Island Faucet Water Physics
    const kOn = this.faucets.kitchen;
    this.kitchenFaucetLever.rotation.z = THREE.MathUtils.lerp(this.kitchenFaucetLever.rotation.z, kOn ? -0.62 : 0, mechDamp);
    this.kitchenWaterStream.visible = kOn;
    this.kitchenSinkWater.visible = kOn;
    if (kOn) {
      const ripple = 1 + Math.sin(elapsed * 22) * 0.14;
      this.kitchenWaterStream.scale.set(ripple, 1, ripple);
      this.kitchenSinkWater.position.y = 0.72 + Math.sin(elapsed * 4) * 0.004;
    }
    this.kitchenDroplets.forEach((d) => {
      d.mesh.visible = kOn;
      if (kOn) {
        const ph = (elapsed * 2.8 + d.phase) % 1;
        d.mesh.position.set(
          Math.cos(d.angle) * ph * 0.16,
          -0.16 + Math.sin(ph * Math.PI) * 0.11,
          -0.24 + Math.sin(d.angle) * ph * 0.14
        );
      }
    });

    // Spa Dual Vanity Faucets & Walk-In Rainfall Shower
    ['spaLeft', 'spaRight'].forEach((fk) => {
      const node = this.spaFaucetNodes[fk];
      const on = this.faucets[fk];
      node.stream.visible = on;
      node.pool.visible = on;
      node.dial.rotation.z = on ? 0.8 : 0;
      if (on) {
        const rp = 1 + Math.sin(elapsed * 20) * 0.15;
        node.stream.scale.set(rp, 1, rp);
      }
    });

    const shOn = this.faucets.shower;
    this.showerStreaks.forEach((st) => {
      st.mesh.visible = shOn;
      if (shOn) {
        const pr = (st.phase + elapsed * st.speed) % 1;
        st.mesh.position.set(st.ox, 3.05 - pr * 2.9, st.oz);
      }
    });

    // Volumetric FBM Fireplaces & 4K Home Cinema Projection
    if (this.fireFlameMat) this.fireFlameMat.uniforms.uTime.value = elapsed;
    this.hearthLight.intensity = this.fireplaceOn ? 2.0 + Math.sin(elapsed * 11) * 0.24 : 0;
    if (this.hearthEmberMat) this.hearthEmberMat.emissiveIntensity = this.fireplaceOn ? 1.05 + Math.sin(elapsed * 7.5) * 0.18 : 0;
    this.hearthFlames.forEach(({mesh,phase}) => {
      mesh.visible = this.fireplaceOn;
      mesh.scale.y = 0.96 + .16*Math.cos(phase*12) + .28*Math.sin(elapsed*5+phase*4.3) + .16*Math.sin(elapsed*9.2+phase);
    });

    this.terraceFireLight.intensity = this.terraceFireOn ? 1.7 + Math.cos(elapsed * 9.5) * 0.22 : 0;
    this.terraceFlames.forEach((fl) => { fl.mesh.visible = this.terraceFireOn; });

    if (this.tvOn && elapsed - (this.lastTVFrame || 0) >= 1/24) {
      this._drawCinemaFrame(elapsed,true);
      this.lastTVFrame = elapsed;
    }
    if (this.cinemaPlaying) {
      if (elapsed - (this.lastCinemaFrame || 0) >= 1 / 24) {
        this._drawCinemaFrame(elapsed);
        this.lastCinemaFrame = elapsed;
      }
      this.cinemaBounceLight.intensity = 1.65 + Math.sin(elapsed * 2.2) * 0.25;
    } else {
      this.cinemaBounceLight.intensity = 0;
    }

    if (this.walkRing.visible) {
      const s = 0.92 + Math.sin(elapsed * 4.5) * 0.08;
      this.walkRing.scale.set(s, s, 1);
    }

    if (this.intSunShaftMat) this.intSunShaftMat.uniforms.uTime.value = elapsed;
    // Update shadow map ONLY when doors/curtains move or marked dirty (0 passes while walking -> 60-120 FPS!)
    const doorsMoving =
      Math.abs((this.fridgeOpen ? 1 : 0) - this.fridgeAnim) > 0.02 ||
      Math.abs((this.balconyDoorsOpen ? 1 : 0) - this.balconyProgress) > 0.02 ||
      Math.abs((this.curtainsClosed ? 1 : 0) - this.curtainProgress) > 0.02;
    if ((this._shadowDirty || doorsMoving) && elapsed - this._lastShadowTime > 0.12) {
      this.renderer.shadowMap.needsUpdate = true;
      this._shadowDirty = false;
      this._lastShadowTime = elapsed;
    }

    if (this.getCurrentRoomKey() === 'spa') this._refreshSpaMirror();
    if (this.vfbPass) this.vfbPass.uniforms.uTime.value = elapsed;
    this.composer.render();
    if (this.entryDistance == null) balanceFrames(this);
  }
  _syncWalkControls() {
    if (this._hoverDirty && !this.dollhouseMode) {
      this._hoverDirty = false;
      this._updateHoverRaycast();
    }

    // 2. Check Closest Walk-By Proximity Interactable (zero GC allocations per frame!)
    let bestNear = null;
    let bestDist = 2.45;
    const lookDir = this._tmpLookDir.set(0, 0, -1).applyQuaternion(this.camera.quaternion).setY(0).normalize();
    for (let i = 0; i < this.interactables.length; i++) {
      const it = this.interactables[i];
      if (this.seated && it.id !== 'living-tv' && it.id !== 'reception_fireplace') continue;
      const d = Math.hypot(it.pos.x - this.pos.x, it.pos.z - this.pos.z);
      if (d < bestDist) {
        const toObj = this._tmpToObj.set(it.pos.x - this.pos.x, 0, it.pos.z - this.pos.z).normalize();
        if (lookDir.dot(toObj) > 0.32) {
          bestDist = d;
          bestNear = it;
        }
      }
    }
    this.nearbyInteractable = bestNear;

    if (this.callbacks.onPromptUpdate) {
      const activePrompt = this.hoveredInteractable || this.nearbyInteractable;
      const roomKey = this.getCurrentRoomKey();
      const radar = this.getRadarCoords();
      const pTitle = activePrompt ? activePrompt.title : '';
      const pAction = activePrompt ? activePrompt.getActionText() : '';
      const sig = `${roomKey}|${pTitle}|${pAction}`;
      const rSig = `${radar.jump}|${radar.metres.toFixed(1)}|${Math.round(radar.rx)}|${Math.round(radar.ry)}|${Math.round(radar.rotDeg)}`;
      if (sig !== this._lastPromptSig || rSig !== this._lastRadarSig) {
        this._lastPromptSig = sig;
        this._lastRadarSig = rSig;
        this.routeBreak = false;
        this.callbacks.onPromptUpdate(activePrompt ? { title: pTitle, action: pAction } : null, roomKey, radar);
      }
    }
  }
}





