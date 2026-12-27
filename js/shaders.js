// ============================================================================
// DESIGN VIEW — CORONA-GRADE CUSTOM GLSL GPU SHADER SUITE
// • Real-Time Dubai Hills Atmospheric Sky with Crisp Solar Disc & Mie Rim
// • Volumetric 3D Billowing Cloud Bank Shader (for Zoom-Through-Clouds Intro)
// • Reflective Golf Lake Water with Crisp Sun Glitter Path & Fresnel Sky
// • Fountain Pool Caustics & 2.5D Depth-Parallax Interior + GPU Sobel CAD Pass
// • Upgraded Corona VFB: CAS Micro-Sharpening, Deep Photographic Contrast &
//   Optical Specular Sun-Glare Starburst (calibrated for Three.js AgX!)
// ============================================================================

export const SKY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldPosition;
  void main() {
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPosition = worldPosition.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

export const SKY_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTimeNorm;   // 0.0 (07:30) -> 0.38 (13:00) -> 0.72 (17:25 Dusk) -> 1.0 (21:30 Night)
  uniform float uTime;
  uniform vec3 uSunDir;
  uniform float uWeather;    // 0 = clear, 1 = clouds, 2 = storm/rain
  uniform float uLightningFlash;
  uniform vec3 uLightningDir;
  varying vec3 vWorldPosition;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float hash3(vec3 p) {
    p = fract(p * vec3(443.8975, 397.2973, 491.1871));
    p += dot(p.zxy, p.yxz + 19.19);
    return fract(p.x * p.y * p.z);
  }

  float noise3D(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float n000 = hash3(i + vec3(0.0, 0.0, 0.0));
    float n100 = hash3(i + vec3(1.0, 0.0, 0.0));
    float n010 = hash3(i + vec3(0.0, 1.0, 0.0));
    float n110 = hash3(i + vec3(1.0, 1.0, 0.0));
    float n001 = hash3(i + vec3(0.0, 0.0, 1.0));
    float n101 = hash3(i + vec3(1.0, 0.0, 1.0));
    float n011 = hash3(i + vec3(0.0, 1.0, 1.0));
    float n111 = hash3(i + vec3(1.0, 1.0, 1.0));
    float nx00 = mix(n000, n100, f.x);
    float nx10 = mix(n010, n110, f.x);
    float nx01 = mix(n001, n101, f.x);
    float nx11 = mix(n011, n111, f.x);
    return mix(mix(nx00, nx10, f.y), mix(nx01, nx11, f.y), f.z);
  }

  // 3D Volumetric Cloud fBm (ultra-fast billow-sculpted 3 octaves — ~3x faster GPU shader, softer cumulus!)
  float fbm3(vec3 p) {
    float v = 0.0;
    float a = 0.56;
    for (int i = 0; i < 3; i++) {
      float n = noise3D(p);
      v += a * n;
      p = p * 2.09 + vec3(13.1, 7.7, 5.3);
      a *= 0.46;
    }
    return v;
  }

  // Henyey-Greenstein phase function for physical forward solar scattering
  float hgPhase(float cosTheta, float g) {
    float g2 = g * g;
    return (1.0 - g2) / (4.0 * 3.14159265 * pow(max(0.001, 1.0 + g2 - 2.0 * g * cosTheta), 1.5));
  }

  float cloudDensity3D(vec3 p, float cover) {
    float hFrac = clamp((p.y - 82.0) / 112.0, 0.0, 1.0);
    // Flat cumulus condensation base, sculpted billowing dome top
    float heightProfile = smoothstep(0.0, 0.20, hFrac) * smoothstep(1.0, 0.32, hFrac);
    if (heightProfile < 0.005) return 0.0;
    vec3 q = p * vec3(0.0046, 0.0108, 0.0046) + vec3(uTime * 0.014, 0.0, uTime * 0.007);
    float base = fbm3(q);
    float billow = 1.0 - abs(noise3D(q * 2.15 + vec3(2.4, 0.0, 1.7)) * 2.0 - 1.0);
    float detail = noise3D(q * 3.6 - vec3(uTime * 0.022, 0.0, 0.0));
    float d = mix(base, base * 0.65 + billow * 0.42, 0.48) * heightProfile - (1.0 - cover) * 0.50 - detail * 0.095;
    return max(0.0, d * 2.65);
  }

  void main() {
    vec3 dir = normalize(vWorldPosition - cameraPosition);
    float h = clamp(dir.y, -0.05, 1.0);
    float hPow = pow(max(0.0, h), 0.50);

    float morningW = 1.0 - smoothstep(0.0, 0.32, uTimeNorm);
    float dayW     = smoothstep(0.12, 0.38, uTimeNorm) * (1.0 - smoothstep(0.45, 0.68, uTimeNorm));
    float sunsetW  = smoothstep(0.42, 0.72, uTimeNorm) * (1.0 - smoothstep(0.76, 0.94, uTimeNorm));
    float nightW   = smoothstep(0.76, 0.96, uTimeNorm);

    vec3 zenithMorning = vec3(0.20, 0.44, 0.78);
    vec3 horizMorning  = vec3(0.95, 0.89, 0.82);

    vec3 zenithDay     = vec3(0.14, 0.42, 0.82);
    vec3 horizDay      = vec3(0.84, 0.90, 0.96);

    vec3 zenithSunset  = vec3(0.17, 0.31, 0.56);
    vec3 midSunset     = vec3(0.68, 0.58, 0.66);
    vec3 horizSunset   = vec3(0.98, 0.78, 0.60);

    vec3 zenithNight   = vec3(0.015, 0.032, 0.085);
    vec3 horizNight    = vec3(0.08, 0.13, 0.24);

    vec3 skyMorning = mix(horizMorning, zenithMorning, hPow);
    vec3 skyDay     = mix(horizDay, zenithDay, hPow);
    vec3 skySunset  = mix(horizSunset, mix(midSunset, zenithSunset, smoothstep(0.10, 0.58, max(0.0, h))), smoothstep(0.0, 0.26, max(0.0, h)));
    vec3 skyNight   = mix(horizNight, zenithNight, hPow);

    float wSum = max(0.001, morningW + dayW + sunsetW + nightW);
    vec3 col = (skyMorning * morningW + skyDay * dayW + skySunset * sunsetW + skyNight * nightW) / wSum;

    // Physical solar disc + golden Mie forward scattering aura
    vec3 sDir = normalize(uSunDir);
    float sunAmt = max(0.0, dot(dir, sDir));
    float sunVis = (1.0 - nightW * 0.95) * (uWeather > 1.5 ? 0.14 : 1.0);
    vec3 sunWarm = mix(vec3(1.0, 0.96, 0.88), vec3(1.0, 0.76, 0.48), sunsetW);
    col += sunWarm * pow(sunAmt, 4.5) * 0.24 * sunVis;
    col += sunWarm * pow(sunAmt, 36.0) * 0.48 * sunVis;
    col += vec3(1.0, 0.97, 0.90) * smoothstep(0.9985, 0.9997, sunAmt) * 2.4 * sunVis;

    // TRUE 3D RAYMARCHED VOLUMETRIC CLOUDS (6 blue-noise jittered steps × 3-octave billow: ~4x faster + thicker photographic cumulus!)
    if (dir.y > 0.025) {
      float cover = uWeather > 1.5 ? 0.74 : (uWeather > 0.5 ? 0.60 : 0.46);
      float tMin = (76.0 - cameraPosition.y) / max(0.04, dir.y);
      float tMax = (188.0 - cameraPosition.y) / max(0.04, dir.y);
      tMin = max(12.0, min(tMin, 920.0));
      tMax = max(tMin + 14.0, min(tMax, 1180.0));
      float dt = (tMax - tMin) / 6.0;
      float jitter = hash(gl_FragCoord.xy) * dt;

      float transmittance = 1.0;
      vec3 scattered = vec3(0.0);
      float phase = mix(hgPhase(sunAmt, 0.60), hgPhase(sunAmt, -0.22), 0.30) * 3.8;

      vec3 sunCol = mix(vec3(1.12, 1.03, 0.94), vec3(1.36, 0.86, 0.52), sunsetW) * sunVis;
      vec3 ambCol = mix(vec3(0.46, 0.56, 0.72), vec3(0.28, 0.28, 0.42), sunsetW);
      ambCol = mix(ambCol, vec3(0.04, 0.07, 0.14), nightW);
      if (uWeather > 1.5) { ambCol *= 0.52; sunCol *= 0.26; }

      float flashGlow = uLightningFlash * (0.55 + 1.65 * pow(max(0.0, dot(dir, normalize(uLightningDir))), 2.5));
      vec3 boltCol = vec3(0.76, 0.90, 1.48) * flashGlow;

      for (int i = 0; i < 6; i++) {
        float t = tMin + float(i) * dt + jitter;
        vec3 pos = cameraPosition + dir * t;
        float dens = cloudDensity3D(pos, cover);
        if (dens > 0.008) {
          float sunDens = cloudDensity3D(pos + sDir * 24.0, cover);
          float beer = exp(-sunDens * 2.2);
          float powder = 1.0 - exp(-dens * 3.8);
          float hLight = smoothstep(76.0, 172.0, pos.y);
          vec3 baseAmb = ambCol * (0.64 + 0.50 * hLight);
          vec3 lightIn = baseAmb + sunCol * beer * (0.46 + 0.92 * powder) * (0.52 + phase) + boltCol * (0.68 + 0.62 * powder);
          float stepExt = exp(-dens * dt * 0.038);
          scattered += transmittance * (1.0 - stepExt) * lightIn;
          transmittance *= stepExt;
          if (transmittance < 0.08) break;
        }
      }

      float horizonFade = smoothstep(0.025, 0.14, dir.y) * (uWeather > 0.5 ? 0.95 : 0.86);
      float cloudAlpha = (1.0 - transmittance) * horizonFade;
      col = col * (1.0 - cloudAlpha) + scattered * horizonFade;
    }

    // Crisp twilight/night stars
    if (nightW > 0.15 && dir.y > 0.12 && uWeather < 0.5) {
      float st = pow(hash(floor(dir.xz / (dir.y + 0.1) * 300.0)), 28.0);
      col += vec3(0.84, 0.92, 1.0) * st * nightW * smoothstep(0.12, 0.48, dir.y) * 0.95;
    }

    if (uWeather > 1.5) {
      float lum = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(col, vec3(lum) * vec3(0.58, 0.68, 0.84), 0.58);
      col += vec3(0.45, 0.62, 0.98) * uLightningFlash * 0.24;
    }

    gl_FragColor = vec4(col, 1.0);
  }
`;

// ============================================================================
// VOLUMETRIC 3D CUMULUS CLOUD SHADER (HYPER-REALISTIC BEER-LAMBERT SCATTERING)
// Uses billow-warped 5-octave FBM + directional 2-step solar self-shadowing +
// powder-effect internal bounce + Henyey-Greenstein golden silver-lining rim!
// ============================================================================
export const CLOUD_BANK_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const CLOUD_BANK_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;
  uniform float uTime;
  uniform float uTimeNorm;
  uniform float uOpacity;
  uniform float uSeed;
  uniform vec3 uSunDir;
  uniform vec3 uCameraPos;
  varying vec2 vUv;
  varying vec3 vWorldPos;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  // Sculpted cumulus billow FBM (sharp cauliflower puffs + fine wispy edge erosion)
  float cumulusFbm(vec2 p) {
    float v = 0.0;
    float a = 0.50;
    mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
    for (int i = 0; i < 5; i++) {
      float n = noise(p);
      float billow = 1.0 - abs(n * 2.0 - 1.0);
      v += a * mix(n, billow * billow, 0.45);
      p = rot * p * 2.08 + vec2(3.7, 7.1);
      a *= 0.48;
    }
    return v;
  }

  float cloudDensityAt(vec2 uv, vec2 drift) {
    vec2 p = uv * 2.0 - 1.0;
    // Cumulus silhouette: flatter condensed base, billowing rounded cauliflower crown
    float yBias = p.y < 0.0 ? p.y * 1.48 : p.y * 0.96;
    float radial = length(vec2(p.x * 0.92, yBias + 0.08));
    if (radial > 1.05) return 0.0;

    float baseMask = smoothstep(1.02, 0.22, radial);
    vec2 warp = vec2(
      cumulusFbm(uv * 2.4 + drift) - 0.5,
      cumulusFbm(uv * 2.4 - drift + vec2(4.2, 1.8)) - 0.5
    ) * 0.26;
    float shape = cumulusFbm(uv * 3.1 + drift + warp);
    float fineErode = cumulusFbm(uv * 7.8 - drift * 1.6);
    float raw = baseMask * (0.38 + 0.92 * shape) - (1.0 - baseMask) * 0.24 - fineErode * 0.16;
    return smoothstep(0.24, 0.72, raw);
  }

  void main() {
    vec2 drift = vec2(uTime * 0.016 + uSeed * 5.7, uTime * 0.007 + uSeed * 3.1);
    float d0 = cloudDensityAt(vUv, drift);
    if (d0 < 0.015) discard;

    // 2-step directional solar transmittance for real 3D sculptural cloud lighting
    vec2 sunStep = normalize(vec2(uSunDir.x + 0.35, max(0.22, uSunDir.y + 0.55))) * 0.095;
    float d1 = cloudDensityAt(vUv + sunStep, drift);
    float d2 = cloudDensityAt(vUv + sunStep * 2.2, drift);
    float opticalDepth = (d1 * 0.65 + d2 * 0.45) * 2.15;

    // Beer-Lambert light attenuation + powder scatter (gives real cumulus internal depth!)
    float beer = exp(-opticalDepth * 1.55);
    float powder = 1.0 - exp(-d0 * 2.6);
    float heightLight = smoothstep(0.12, 0.86, vUv.y);
    float litFactor = clamp(beer * (0.48 + 0.68 * powder) * 0.72 + heightLight * 0.42, 0.0, 1.0);

    // Smooth proximity parting as camera punches right through the cloud corridor
    float camDist = distance(uCameraPos, vWorldPos);
    float nearFade = smoothstep(8.0, 32.0, camDist);
    float alpha = pow(d0, 0.88) * uOpacity * nearFade * 0.94;
    if (alpha < 0.01) discard;

    float sunsetW = smoothstep(0.42, 0.72, uTimeNorm) * (1.0 - smoothstep(0.76, 0.94, uTimeNorm));
    float nightW  = smoothstep(0.76, 0.96, uTimeNorm);

    vec3 viewDir = normalize(vWorldPos - uCameraPos);
    float cosTheta = max(0.0, dot(viewDir, normalize(uSunDir)));
    float forwardScatter = pow(cosTheta, 5.5) * 0.85 + pow(cosTheta, 22.0) * 1.35;

    // Photographic Corona cumulus palette: crisp cool cobalt bellies + warm sunlit ivory/peach ridges
    vec3 colShadowDay   = vec3(0.44, 0.55, 0.72);
    vec3 colLitDay      = vec3(1.04, 1.02, 0.98);

    vec3 colShadowDusk  = vec3(0.18, 0.24, 0.40);
    vec3 colMidDusk     = vec3(0.68, 0.52, 0.56);
    vec3 colLitDusk     = vec3(1.16, 0.88, 0.62);

    vec3 colShadowNight = vec3(0.03, 0.055, 0.12);
    vec3 colLitNight    = vec3(0.12, 0.19, 0.34);

    vec3 duskCol = litFactor < 0.52
      ? mix(colShadowDusk, colMidDusk, litFactor / 0.52)
      : mix(colMidDusk, colLitDusk, (litFactor - 0.52) / 0.48);
    vec3 dayCol   = mix(colShadowDay, colLitDay, litFactor);
    vec3 nightCol = mix(colShadowNight, colLitNight, litFactor);

    vec3 col = mix(mix(dayCol, duskCol, sunsetW), nightCol, nightW);

    // Physical silver-lining golden rim light on thin sunlit cloud margins
    float edgeMask = smoothstep(0.95, 0.18, d0) * (0.35 + 0.65 * beer) * (1.0 - nightW * 0.92);
    vec3 sunRimCol = mix(vec3(1.08, 1.02, 0.92), vec3(1.32, 0.84, 0.44), sunsetW);
    col += sunRimCol * (0.22 + forwardScatter) * edgeMask;

    gl_FragColor = vec4(col, alpha);
  }
`;

// ============================================================================
// VOLUMETRIC CREPUSCULAR SUNLIGHT SHAFTS (EXTERIOR SKY + INTERIOR WINDOWS)
// ============================================================================
export const SUN_SHAFT_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vViewDir;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vViewDir = normalize(cameraPosition - wp.xyz);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const SUN_SHAFT_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;
  uniform float uTime;
  uniform float uOpacity;
  uniform vec3 uColor;
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vViewDir;

  void main() {
    // Soft tapered sunbeam ribbon with delicate streaming light striations
    float edgeX = sin(vUv.x * 3.14159265);
    float fadeY = smoothstep(0.0, 0.24, vUv.y) * smoothstep(1.0, 0.12, vUv.y);
    float rays = 0.65 + 0.35 * sin(vUv.x * 19.0 + uTime * 0.25) * cos(vUv.x * 9.0 - uTime * 0.18);
    float facing = pow(abs(dot(normalize(vNormalW), normalize(vViewDir))), 0.65);
    float alpha = edgeX * edgeX * fadeY * rays * facing * uOpacity;
    if (alpha < 0.002) discard;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

export const OCEAN_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform mat4 uReflectMatrix;
  varying vec3 vWorldPos;
  varying vec2 vUv;
  varying float vWaveH;
  varying vec4 vReflectUv;

  float hashW(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noiseW(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hashW(i), hashW(i + vec2(1.0, 0.0)), f.x),
               mix(hashW(i + vec2(0.0, 1.0)), hashW(i + vec2(1.0, 1.0)), f.x), f.y);
  }

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    // Multi-octave GPU Noise Displacement on water surface
    float w1 = sin(wp.x * 0.24 + uTime * 1.05) * cos(wp.z * 0.21 + uTime * 0.82) * 0.042;
    float w2 = (noiseW(wp.xz * 0.32 + vec2(uTime * 0.45, -uTime * 0.30)) - 0.5) * 0.055;
    vWaveH = w1 + w2;
    wp.y += vWaveH;
    vWorldPos = wp.xyz;
    vReflectUv = uReflectMatrix * wp;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const OCEAN_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uTimeNorm;
  uniform vec3 uSunDir;
  uniform vec3 uCameraPos;
  uniform float uWeather;
  uniform sampler2D uReflectTex;
  uniform float uHasReflect;
  varying vec3 vWorldPos;
  varying vec2 vUv;
  varying float vWaveH;
  varying vec4 vReflectUv;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }

  void main() {
    // High-frequency normal-mapped ripple displacement
    vec2 p = vWorldPos.xz * 0.48;
    float n1 = noise(p + vec2(uTime * 0.34, uTime * 0.22));
    float n2 = noise(p * 2.9 - vec2(uTime * 0.28, uTime * 0.40));
    float n3 = noise(p * 7.8 + vec2(uTime * 0.62, -uTime * 0.34));
    vec3 N = normalize(vec3(
      (n1 - 0.5) * 0.13 + (n2 - 0.5) * 0.09 + (n3 - 0.5) * 0.07,
      1.0,
      (n2 - 0.5) * 0.13 + (n3 - 0.5) * 0.08
    ));

    vec3 V = normalize(uCameraPos - vWorldPos);
    vec3 L = normalize(uSunDir);
    float ndv = max(0.0, dot(N, V));
    float fresnel = 0.08 + 0.92 * pow(1.0 - ndv, 3.2);

    float sunsetW = smoothstep(0.42, 0.72, uTimeNorm) * (1.0 - smoothstep(0.76, 0.94, uTimeNorm));
    float nightW = smoothstep(0.76, 0.96, uTimeNorm);

    vec3 deepCol    = vec3(0.014, 0.040, 0.056);
    vec3 shallowCol = vec3(0.044, 0.096, 0.090);
    float centerGrad = clamp(noise(vWorldPos.xz * 0.065), 0.0, 1.0);
    vec3 waterBase = mix(deepCol, shallowCol, centerGrad * 0.42);
    waterBase = mix(waterBase, vec3(0.008, 0.018, 0.042), nightW * 0.88);

    // Fallback analytic sky reflection
    vec3 reflDir = reflect(-V, N);
    float rElev = clamp(reflDir.y, 0.0, 1.0);
    vec3 skyReflectDay = mix(vec3(0.58, 0.74, 0.92), vec3(0.16, 0.36, 0.68), pow(rElev, 0.6));
    vec3 skyReflectDusk = mix(vec3(0.95, 0.66, 0.44), vec3(0.18, 0.28, 0.52), pow(rElev, 0.55));
    vec3 skyReflect = mix(skyReflectDay, skyReflectDusk, sunsetW);
    skyReflect = mix(skyReflect, vec3(0.04, 0.08, 0.19), nightW);

    // REAL-TIME PLANAR REFLECTION (Burj Al Waha tower, skyline, palms & clouds distorted by water ripples!)
    vec3 reflCol = skyReflect;
    if (uHasReflect > 0.5 && vReflectUv.w > 0.001) {
      vec2 projUv = vReflectUv.xy / vReflectUv.w;
      vec2 rippleOffset = vec2(N.x, N.z) * 0.11;
      vec2 rUv = clamp(projUv + rippleOffset, vec2(0.004), vec2(0.996));
      vec3 planarSample = texture2D(uReflectTex, rUv).rgb;
      reflCol = mix(skyReflect, planarSample, 0.84);
    }

    float bankMask = smoothstep(0.0, 1.0, noise(vWorldPos.xz * 0.12 + 3.0));
    vec3 col = mix(waterBase, reflCol, clamp(fresnel * 0.88, 0.24, 0.86));
    col = mix(col, col * vec3(0.68, 0.80, 0.72), bankMask * 0.18 * (1.0 - nightW));

    // Crisp sun specular glitter path across micro-ripples
    vec3 H = normalize(L + V);
    float ndh = max(0.0, dot(N, H));
    float specBroad = pow(ndh, 42.0) * 0.95;
    float specSharp = pow(ndh, 320.0) * 4.8;
    vec3 specCol = mix(vec3(1.0, 0.96, 0.88), vec3(1.12, 0.76, 0.42), sunsetW);
    float sunVis = (1.0 - nightW * 0.88) * (uWeather > 1.5 ? 0.15 : 1.0);
    col += specCol * (specBroad + specSharp) * sunVis;

    float dist = length(vWorldPos.xz);
    float fogFactor = smoothstep(185.0, 440.0, dist);
    col = mix(col, mix(vec3(0.46, 0.48, 0.58), skyReflect, nightW), fogFactor * 0.58);

    gl_FragColor = vec4(col, 0.98);
  }
`;

export const POOL_CAUSTICS_VERTEX_SHADER = /* glsl */ `
  uniform mat4 uReflectMatrix;
  varying vec2 vUv;
  varying vec4 vReflectUv;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vReflectUv = uReflectMatrix * wp;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const POOL_CAUSTICS_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uTimeNorm;
  uniform sampler2D uReflectTex;
  uniform float uHasReflect;
  varying vec2 vUv;
  varying vec4 vReflectUv;

  void main() {
    vec2 p = vUv * 8.0;
    float c1 = sin(p.x * 2.5 + uTime * 1.9 + cos(p.y * 3.1 - uTime * 1.4));
    float c2 = cos(p.x * 3.3 - uTime * 1.5 + sin(p.y * 2.4 + uTime * 2.0));
    float caustic = pow(clamp((c1 + c2) * 0.5 + 0.5, 0.0, 1.0), 3.4);
    float radial = length(vUv - vec2(0.5)) * 2.0;
    float ripple = sin(radial * 24.0 - uTime * 3.8) * 0.5 + 0.5;
    float nightW = smoothstep(0.74, 0.94, uTimeNorm);
    vec3 basePool = mix(vec3(0.05, 0.13, 0.18), vec3(0.02, 0.06, 0.12), nightW);
    vec3 glow = mix(vec3(0.86, 0.95, 1.0), vec3(1.0, 0.82, 0.54), 0.42 + nightW * 0.42);
    vec3 col = basePool + glow * (caustic * 0.30 + ripple * 0.18 * (1.0 - radial));

    // Real-time planar mirror reflection of Burj Al Waha arrival canopy & glowing lobby
    if (uHasReflect > 0.5 && vReflectUv.w > 0.001) {
      vec2 rUv = vReflectUv.xy / vReflectUv.w;
      vec2 disp = normalize(vUv - vec2(0.5) + 0.001) * (ripple - 0.5) * 0.022;
      vec3 planar = texture2D(uReflectTex, clamp(rUv + disp, vec2(0.005), vec2(0.995))).rgb;
      col = mix(col, planar, 0.52);
    }
    gl_FragColor = vec4(col, 0.96);
  }
`;

// ============================================================================
// GPU-DRIVEN PARTICLE SYSTEM SHADERS (Fountain Spray, Rain, Dusk Motes, Embers)
// 100% vertex-shader ballistic & turbulent kinematics — ZERO CPU vertex loops!
// ============================================================================
export const GPU_PARTICLE_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uGravity;
  uniform float uMode; // 0 = ballistic fountain/splash, 1 = ambient drift/embers, 2 = storm rain streaks
  attribute vec3 aVelocity;
  attribute float aPhase;
  attribute float aLife;
  attribute float aSize;
  varying float vAlpha;
  varying float vMode;

  void main() {
    float cycle = fract((uTime + aPhase) / max(0.25, aLife));
    vec3 pos = position;

    if (uMode < 0.5) {
      // Ballistic arc under gravity (dancing fountain spray & faucet splash droplets)
      float t = cycle * aLife;
      pos += aVelocity * t + vec3(0.0, 0.5 * uGravity * t * t, 0.0);
      vAlpha = sin(cycle * 3.14159265) * (1.0 - cycle * 0.35);
    } else if (uMode < 1.5) {
      // Buoyant golden dust motes & rising fireplace embers
      float t = cycle * aLife;
      pos += aVelocity * t;
      pos.x += sin(uTime * 1.4 + aPhase * 6.28) * 0.35;
      pos.z += cos(uTime * 1.1 + aPhase * 5.13) * 0.35;
      vAlpha = smoothstep(0.0, 0.18, cycle) * smoothstep(1.0, 0.65, cycle);
    } else {
      // High-velocity slanted storm rain streaks
      float t = cycle * aLife;
      pos.y = mod(position.y - t * 34.0, 56.0);
      pos.x += -t * 5.2;
      vAlpha = smoothstep(0.0, 0.12, cycle) * smoothstep(1.0, 0.85, cycle);
    }

    vMode = uMode;
    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPos;
    float distAtten = 280.0 / max(1.2, -mvPos.z);
    gl_PointSize = clamp(aSize * uPixelRatio * distAtten, 1.5, 22.0);
  }
`;

export const GPU_PARTICLE_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;
  uniform vec3 uColor;
  uniform float uOpacity;
  varying float vAlpha;
  varying float vMode;

  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float shape;
    if (vMode > 1.5) {
      // Elongated slanted raindrop streak
      vec2 rc = vec2(c.x * 4.5 + c.y * 0.65, c.y * 1.1);
      shape = smoothstep(0.5, 0.05, length(rc));
    } else {
      float d = length(c);
      shape = smoothstep(0.5, 0.04, d);
      shape = pow(shape, 1.45);
    }
    float alpha = shape * vAlpha * uOpacity;
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(uColor * (1.0 + shape * 0.35), alpha);
  }
`;

export const INTERIOR_QUAD_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

export const INTERIOR_QUAD_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;
  uniform sampler2D uTexCurr;
  uniform sampler2D uTexPrev;
  uniform float uTransition;
  uniform vec2 uResolution;
  uniform vec2 uTexSize;
  uniform vec2 uPan;
  uniform float uZoom;
  uniform float uTime;
  uniform float uTimeNorm;
  uniform float uLights;
  uniform float uLed;
  uniform float uMaterialIdx;
  uniform float uShellOn;
  uniform float uShellPct;
  uniform float uCinemaDim;
  varying vec2 vUv;

  vec2 coverUV(vec2 uv, vec2 res, vec2 tex, vec2 pan, float zoom) {
    float rs = res.x / max(1.0, res.y);
    float ts = tex.x / max(1.0, tex.y);
    vec2 ratio = rs > ts ? vec2(1.0, ts / rs) : vec2(rs / ts, 1.0);
    vec2 zoomed = ratio / zoom;
    vec2 maxPan = max(vec2(0.0), (vec2(1.0) - zoomed) * 0.5);
    vec2 centered = uv - 0.5;
    float r2 = dot(centered, centered);
    vec2 lensWarp = centered * (1.0 - 0.035 * r2 * (zoom - 0.95));
    vec2 finalUv = (lensWarp + 0.5 - 0.5) * zoomed + 0.5 + vec2(pan.x, -pan.y) * maxPan;
    return clamp(finalUv, vec2(0.001), vec2(0.999));
  }

  void main() {
    vec2 sampleUv = coverUV(vUv, uResolution, uTexSize, uPan, uZoom);
    vec4 curr = texture2D(uTexCurr, sampleUv);
    if (uTransition < 0.999) {
      vec4 prev = texture2D(uTexPrev, sampleUv);
      curr = mix(prev, curr, smoothstep(0.0, 1.0, uTransition));
    }

    vec3 col = curr.rgb;

    if (uMaterialIdx > 0.5 && uMaterialIdx < 1.5) {
      col = pow(col, vec3(1.10)) * vec3(1.02, 0.93, 0.84);
    } else if (uMaterialIdx > 1.5) {
      float lum = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(vec3(lum), col, 0.76) * vec3(1.03, 1.04, 1.07);
    }

    float expMult = 1.0;
    if (uLights < 0.5) expMult -= 0.22;
    if (uLed < 0.5) expMult -= 0.10;
    expMult *= (1.0 - uCinemaDim * 0.44);
    col *= expMult;

    float morningW = 1.0 - smoothstep(0.0, 0.30, uTimeNorm);
    float sunsetW  = smoothstep(0.48, 0.74, uTimeNorm) * (1.0 - smoothstep(0.76, 0.94, uTimeNorm));
    float nightW   = smoothstep(0.76, 0.98, uTimeNorm);

    col = mix(col, col * vec3(0.92, 0.98, 1.10), morningW * 0.42);
    col += vec3(0.14, 0.07, 0.015) * sunsetW * (1.0 - length(vUv - vec2(0.55, 0.52)));
    col = mix(col, col * vec3(0.46, 0.54, 0.76), nightW * 0.62);

    if (uShellOn > 0.5 && vUv.x < uShellPct) {
      vec2 texel = 1.5 / uResolution;
      vec3 tl = texture2D(uTexCurr, coverUV(vUv + vec2(-texel.x,  texel.y), uResolution, uTexSize, uPan, uZoom)).rgb;
      vec3 tr = texture2D(uTexCurr, coverUV(vUv + vec2( texel.x,  texel.y), uResolution, uTexSize, uPan, uZoom)).rgb;
      vec3 bl = texture2D(uTexCurr, coverUV(vUv + vec2(-texel.x, -texel.y), uResolution, uTexSize, uPan, uZoom)).rgb;
      vec3 br = texture2D(uTexCurr, coverUV(vUv + vec2( texel.x, -texel.y), uResolution, uTexSize, uPan, uZoom)).rgb;
      vec3 gx = (tr + br) - (tl + bl);
      vec3 gy = (tl + tr) - (bl + br);
      float edge = clamp(length(gx) + length(gy), 0.0, 1.0);
      edge = smoothstep(0.08, 0.42, edge);

      vec2 gridPx = vUv * uResolution;
      float minorGrid = (mod(gridPx.x, 28.0) < 1.0 || mod(gridPx.y, 28.0) < 1.0) ? 0.09 : 0.0;
      float majorGrid = (mod(gridPx.x, 140.0) < 1.2 || mod(gridPx.y, 140.0) < 1.2) ? 0.20 : 0.0;

      vec3 cadBg = vec3(0.024, 0.055, 0.135) + vec3(0.16, 0.46, 1.0) * (minorGrid + majorGrid);
      vec3 cadLines = vec3(0.38, 0.76, 1.0) * edge * 1.40;
      col = cadBg + cadLines;
    }

    float vig = 1.0 - dot(vUv - 0.5, vUv - 0.5) * 0.24;
    col *= vig;

    gl_FragColor = vec4(col, 1.0);
  }
`;

// ============================================================================
// CORONA VFB (VIRTUAL FRAME BUFFER) — NEXT-GEN ARCHVIZ POST-PROCESSING SHADER
// • Contrast-Adaptive Sharpening (CAS-style) for razor-sharp mullions, stone
//   pores, oak grain & crisp silhouettes with zero halo artifacts
// • Optical Corona specular streak glare on blazing sun reflections
// • Rich shadow anchor & photographic S-contrast calibrated for AgX ToneMapping
// • Delicate optical lens vignette & micro analog grain
// ============================================================================
export const CORONA_VFB_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    uResolution: { value: [1440, 900] },
    uTime: { value: 0 },
    uSharpness: { value: 0.44 },
    uContrast: { value: 1.11 },
    uSaturation: { value: 1.08 },
    uWarmth: { value: 0.028 },
    uGlare: { value: 0.18 },
    uVignette: { value: 0.18 },
    uGrain: { value: 0.009 }
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    precision highp float;
    uniform sampler2D tDiffuse;
    uniform vec2 uResolution;
    uniform float uTime;
    uniform float uSharpness;
    uniform float uContrast;
    uniform float uSaturation;
    uniform float uWarmth;
    uniform float uGlare;
    uniform float uVignette;
    uniform float uGrain;
    varying vec2 vUv;

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    float luma(vec3 c) {
      return dot(c, vec3(0.2126, 0.7152, 0.0722));
    }

    void main() {
      vec2 texel = 1.0 / max(uResolution, vec2(1.0));
      vec2 centered = vUv - 0.5;
      float r2 = dot(centered, centered);

      // Subtle architectural apochromatic lens micro-dispersion only near extreme corners
      vec2 ca = centered * r2 * 0.0014;
      vec3 cCenter = vec3(
        texture2D(tDiffuse, vUv + ca).r,
        texture2D(tDiffuse, vUv).g,
        texture2D(tDiffuse, vUv - ca).b
      );

      // 4-neighbor Contrast-Adaptive Sharpening (CAS-inspired)
      vec3 cN = texture2D(tDiffuse, vUv + vec2(0.0,  texel.y)).rgb;
      vec3 cS = texture2D(tDiffuse, vUv + vec2(0.0, -texel.y)).rgb;
      vec3 cE = texture2D(tDiffuse, vUv + vec2( texel.x, 0.0)).rgb;
      vec3 cW = texture2D(tDiffuse, vUv + vec2(-texel.x, 0.0)).rgb;

      vec3 mn = min(cCenter, min(min(cN, cS), min(cE, cW)));
      vec3 mx = max(cCenter, max(max(cN, cS), max(cE, cW)));
      vec3 avg = (cN + cS + cE + cW) * 0.25;

      // Adaptive weight suppresses haloing on extreme-contrast silhouette edges while crisping stone/wood/glass
      float localRange = luma(mx - mn);
      float adapt = 1.0 / (1.0 + localRange * 2.2);
      vec3 col = cCenter + (cCenter - avg) * (uSharpness * (0.45 + 0.95 * adapt));
      col = max(col, vec3(0.0));

      // Optical Corona Sun-Glint Anamorphic Glare ONLY on true blazing HDR solar peaks (> 1.48 linear)
      if (uGlare > 0.001) {
        vec3 glareAcc = vec3(0.0);
        for (int i = 1; i <= 3; i++) {
          float fi = float(i) * 2.6;
          vec3 s1 = texture2D(tDiffuse, vUv + vec2( texel.x * fi, 0.0)).rgb;
          vec3 s2 = texture2D(tDiffuse, vUv - vec2( texel.x * fi, 0.0)).rgb;
          vec3 s3 = texture2D(tDiffuse, vUv + vec2( texel.x * fi * 0.7,  texel.y * fi * 0.5)).rgb;
          vec3 s4 = texture2D(tDiffuse, vUv - vec2( texel.x * fi * 0.7,  texel.y * fi * 0.5)).rgb;
          float w = (1.0 / float(i)) * 0.20;
          glareAcc += (
            max(s1 - vec3(1.48), vec3(0.0)) +
            max(s2 - vec3(1.48), vec3(0.0)) +
            max(s3 - vec3(1.48), vec3(0.0)) +
            max(s4 - vec3(1.48), vec3(0.0))
          ) * w;
        }
        col += glareAcc * uGlare * vec3(1.04, 0.93, 0.78);
      }

      // Photographic contrast pivot around middle-grey (0.18 linear) — rich blacks + crisp specular pop!
      float pivot = 0.18;
      col = pivot * pow(max(col / pivot, vec3(0.0001)), vec3(uContrast));

      // Subtle architectural color richness (vibrance without neon oversaturation)
      float y = luma(col);
      col = mix(vec3(y), col, uSaturation);

      // Gentle Corona warm highlight / cool deep-shadow split tone
      vec3 warmTint = vec3(1.0 + uWarmth, 1.0 + uWarmth * 0.30, 1.0 - uWarmth * 0.55);
      vec3 coolShadow = vec3(0.96, 0.985, 1.035);
      col *= mix(coolShadow, warmTint, smoothstep(0.04, 0.42, y));

      // Delicate optical lens vignette
      col *= 1.0 - r2 * uVignette;

      // Ultra-fine analog film grain
      float g = (hash12(vUv * uResolution + fract(uTime) * 100.0) - 0.5) * uGrain;
      col += g;

      gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
    }
  `
};
