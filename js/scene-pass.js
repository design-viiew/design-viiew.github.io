import { Pass } from 'three/addons/postprocessing/Pass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { HalfFloatType, WebGLRenderTarget } from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';

// Multisampling helps geometry edges. Once the scene has been resolved,
// screen-space operations only need one HDR value per output pixel.
class ScenePass extends Pass {
  constructor(engine) {
    super();
    this.engine = engine;
    this.geometry = new RenderPass(engine.scene, engine.camera);
  }

  setSize(width, height) {
    const { msaaTarget, bloomPass } = this.engine;
    msaaTarget.setSize(Math.floor(width), Math.floor(height));
    // Bloom is additive and already low-pass filtered. Keep sharp surfaces
    // at scene resolution and do the wide halo separately.
    const scale = this.engine.qualityMode === 'auto' ? .5 : 1;
    bloomPass.setSize(Math.ceil(width*scale), Math.ceil(height*scale));
  }

  render(renderer, output, input, dt) {
    const { msaaTarget, bloomPass, hdrPrePass } = this.engine;
    hdrPrePass.uniforms.toneMappingExposure.value = renderer.toneMappingExposure;
    // A scissor limits fragments, but still submits the whole apartment.
    // A matching off-axis projection culls meshes beyond the visible window.
    // Restoring the viewport before bloom keeps its samples in full-frame UVs.
    const {camera} = this.engine;
    const box = msaaTarget.scissor;
    const cropped = msaaTarget.scissorTest && !camera.view?.enabled &&
      (box.z < msaaTarget.width || box.w < msaaTarget.height);
    if (cropped) {
      const aspect = camera.aspect;
      msaaTarget.viewport.copy(box);
      camera.setViewOffset(msaaTarget.width,msaaTarget.height,box.x,
        msaaTarget.height-box.y-box.w,box.z,box.w);
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
      try {
        this.geometry.render(renderer, output, msaaTarget);
      } finally {
        camera.clearViewOffset();
        msaaTarget.viewport.set(0,0,msaaTarget.width,msaaTarget.height);
      }
    } else {
      this.geometry.render(renderer, output, msaaTarget);
    }
    if (bloomPass.enabled) bloomPass.render(renderer, output, msaaTarget, dt, false);
    hdrPrePass.render(renderer, output, msaaTarget, dt, false);
  }
}

export function createComposer(engine, w, h) {
  const target = new WebGLRenderTarget(w, h, {
    type: HalfFloatType, depthBuffer: false, stencilBuffer: false
  });
  const composer = new EffectComposer(engine.renderer, target);
  composer.setSize(w,h);
  composer.addPass(new ScenePass(engine));
  return composer;
}

export function setSamples(target, samples) {
  if (target.samples === samples) return;
  target.dispose();
  target.samples = samples;
}

// Keep fine railings and foliage sharp on high-density phones. Reserve roughly
// one desktop frame of pixels for a phone and retain the existing tablet floor.
export function ultraPixelRatio(mobile) {
  const area = Math.max(1, window.innerWidth * window.innerHeight);
  const limit = mobile ? Math.max(1.2, Math.min(2, Math.sqrt(1350000 / area))) : 1.5;
  return Math.min(window.devicePixelRatio || 1, limit);
}

export function savedQuality() {
  try {
    const stored=localStorage.getItem('dv-render-mode');
    if (stored === 'smooth' || stored === 'ultra') return stored;
  } catch {}
  return 'auto';
}

// Measure delivered frames, not clamped simulation time. Allow recovery
// after navigation and shader compilation. Never resize every frame.
export function balanceFrames(engine) {
  if (engine.fixedOutput || engine.qualityMode === 'ultra' || document.hidden) return;
  const now = performance.now();
  const sample = engine.budget ??= {start:now,last:now,frames:0,fast:0};
  if (now-sample.last>200) {
    sample.start=now;
    sample.frames=0;
  }
  sample.last=now;
  const elapsed=now-sample.start;
  if (++sample.frames<12 || elapsed<1450) return;
  const ms=elapsed/sample.frames;
  sample.frames=0;
  sample.start=now;
  sample.fast = ms<13.9 ? sample.fast+1 : 0;
  if (ms>17.35 || sample.fast>=3) {
    const cap=engine.qualityMode==='smooth' ? 1 : engine.nativeRatio;
    const floor=engine.qualityMode==='smooth' ? .70 : Math.max(.73,cap*.65);
    const next=Math.max(floor,Math.min(cap,engine.dpr*Math.sqrt(15.45/ms)));
    if(Math.abs(next-engine.dpr)>.045)engine.setAdaptiveDpr(next);
    sample.fast=0;
  }
}
