// Animate on a dedicated worker so building the tower cannot stall the sky.
function animateSky(canvas, reduced, size) {
  const gl = canvas.getContext('webgl2', {alpha:false,depth:false,antialias:false});
  if (!gl) return;
  let frame;
  const program = gl.createProgram();
  function attach(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  attach(gl.VERTEX_SHADER, `#version 300 es
    out vec2 uv;
    void main() {
      uv = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
      gl_Position = vec4(uv * 2. - 1., 0., 1.);
    }`);
  attach(gl.FRAGMENT_SHADER, `#version 300 es
    precision highp float;
    in vec2 uv;
    uniform float seconds, aspect;
    out vec4 pixel;
    float hash(vec2 p) {
      vec3 q = fract(p.xyx * vec3(.1031,.1030,.0973));
      q += dot(q, q.yzx + 33.33);
      return fract((q.x + q.y) * q.z);
    }
    float noise(vec2 p) {
      vec2 f = fract(p), i = floor(p);
      f = f*f*(3.-2.*f);
      return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
                 mix(hash(i+vec2(0,1)),hash(i+1.),f.x), f.y);
    }
    void main() {
      vec2 p = (uv-.5)*vec2(aspect,1.);
      float horizon = exp(-abs(p.y+.27)*4.6);
      vec3 sky = mix(vec3(.045,.083,.17),vec3(.23,.32,.48),1.-uv.y);
      sky += vec3(.63,.32,.16)*horizon;
      vec2 q = vec2(p.x,1.8*p.y)/(.21+abs(p.y+.27));
      float n = 0., a = .54;
      for(int i=0;i<6;i++){
        n += a*noise(q+seconds*vec2(.062,.029));
        q = mat2(1.61,1.22,-1.22,1.61)*q+vec2(4.8,9.7); a *= .49;
      }
      float edge = smoothstep(.43,.71,n);
      sky = mix(sky,vec3(.12,.16,.26)+vec3(.53,.31,.18)*horizon*(1.-edge),edge*.86);
      pixel=vec4(sky*(1.-.21*dot(p,p))+(hash(gl_FragCoord.xy)-.5)/255.,1.);
    }`);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) return;
  gl.useProgram(program);
  const time = gl.getUniformLocation(program,'seconds');
  const aspect = gl.getUniformLocation(program,'aspect');
  let w = 0, h = 0;
  function draw(now) {
    if (w !== size.width || h !== size.height) {
      w = canvas.width = size.width;
      h = canvas.height = size.height;
      gl.viewport(0,0,w,h);
      gl.uniform1f(aspect,w/h);
    }
    gl.uniform1f(time,now*.001);
    gl.drawArrays(gl.TRIANGLES,0,3);
    if (!reduced) frame = requestAnimationFrame(draw);
  }
  draw(performance.now());
  return () => {
    if (frame !== undefined) cancelAnimationFrame(frame);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  };
}

if (typeof document === 'undefined') {
  const size = {};
  self.onmessage = ({data}) => {
    Object.assign(size,data.size);
    if (data.canvas) {
      if (!self.requestAnimationFrame || !animateSky(data.canvas,false,size)) self.postMessage('fallback');
    }
  };
} else startSky();

function startSky() {
  const root = document.documentElement;
  if (!root.classList.contains('loading-tower')) return;
  let canvas = document.getElementById('intro-sky-canvas');
  const panel = canvas.parentElement;
  const fill = document.getElementById('intro-progress-fill');
  const caption = document.getElementById('intro-status-text');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const size = {};
  let worker, stop, dismissed = false;
  function resize() {
    size.width = Math.max(1,innerWidth);
    size.height = Math.max(1,innerHeight);
    worker?.postMessage({size});
  }
  function localSky() {
    worker?.terminate();
    worker = null;
    if (dismissed || stop) return;
    const fresh = canvas.cloneNode(false);
    canvas.replaceWith(fresh);
    canvas = fresh;
    stop = animateSky(canvas,reduced,size);
  }
  const dismiss = () => {
    if (dismissed) return;
    dismissed = true;
    panel.classList.add('fading-out');
    panel.inert = true;
    setTimeout(() => {
      removeEventListener('resize',resize);
      worker?.terminate();
      stop?.();
      panel.classList.add('gone');
      canvas.remove();
    }, 550);
  };
  addEventListener('dv:intro-dismiss', dismiss, {once:true});
  panel.querySelector('a').addEventListener('click', dismiss);
  addEventListener('dv:intro-progress', ({detail}) => {
    fill.style.transform = 'scaleX(' + detail.progress + ')';
    caption.textContent = detail.label;
  });
  resize();
  addEventListener('resize',resize);
  if (!reduced && canvas.transferControlToOffscreen && window.Worker) {
    try {
      worker = new Worker(document.currentScript.src);
      worker.onerror = localSky;
      worker.onmessage = localSky;
      const surface = canvas.transferControlToOffscreen();
      worker.postMessage({canvas:surface,size},[surface]);
      return;
    } catch { worker?.terminate(); worker = null; }
  }
  localSky();
}
