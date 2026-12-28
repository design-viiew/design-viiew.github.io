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
    bloomPass.setSize(width, height);
  }

  render(renderer, output, input, dt) {
    const { msaaTarget, bloomPass, hdrPrePass } = this.engine;
    this.geometry.render(renderer, output, msaaTarget);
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
  const limit = mobile ? Math.max(1.0, Math.min(1.35, Math.sqrt(920000 / area))) : 1.25;
  return Math.min(window.devicePixelRatio || 1, limit);
}
