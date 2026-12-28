// ============================================================================
// DESIGN VIEW — CORONA-GRADE CUSTOM GLSL GPU SHADER SUITE (v4 ULTRA EDITION)
// • Full-Altitude 3D Raymarched Atmospheric Sky (Interleaved Gradient Noise —
//   ZERO pixel stippling; raymarches seamlessly from ABOVE, INSIDE & BELOW clouds!)
// • True World-Space 3D Volumetric Cloud Stratum & Cumulus Volume Shaders
//   for Cinematic High-Altitude Zoom-In Volumetric Cloud Dive to Central Park Tower
// • Physically-Accurate Pre-Tonemap Corona Highlight Compression & HDR Glare
// • Post-Tonemap Display-Space Corona VFB (Cloud Immersion Veil, Halo-Free CAS
//   Micro-Sharpening, Filmic Toe Contrast, Warm/Cool Split-Tone & Blue-Noise Dither)
// • Organic Turbulent FBM Fireplace & Fire-Bowl Flame Ribbon Shaders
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
  precision highp float;
  uniform float uTimeNorm;   // 0.0 (07:30) -> 0.38 (13:00) -> 0.72 (17:25 Dusk) -> 1.0 (21:30 Night)
  uniform float uTime;
  uniform vec3 uSunDir;
  uniform float uDescent;
  uniform float uWeather;    // 0 = clear, 1 = clouds, 2 = storm/rain
  uniform float uLightningFlash;
  uniform vec3 uLightningDir;
  varying vec3 vWorldPosition;

  // Jorge Jimenez Interleaved Gradient Noise — silky smooth spatial distribution, ZERO grainy white-noise dots!
  float ign(vec2 pixel) {
    return fract(52.9829189 * fract(dot(pixel, vec2(0.06711056, 0.00583715))));
  }

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  // Shared trilinear volume. Hermite interpolation retains smooth density gradients.
  uniform highp sampler3D uField;
  float noise3D(vec3 p) {
    vec3 f = fract(p);
    vec3 uv = (floor(p) + f*f*(3.0-2.0*f) + 0.5) / 64.0;
    return textureLod(uField, uv, 0.0).r;
  }

  float fbm3(vec3 p) {
    float v = 0.0;
    float a = 0.55;
    for (int i = 0; i < 3; i++) {
      v += a * noise3D(p);
      p = p * 2.07 + vec3(13.1, 7.7, 5.3);
      a *= 0.47;
    }
    return v;
  }

  float hgPhase(float cosTheta, float g) {
    float g2 = g * g;
    return (1.0 - g2) / (4.0 * 3.14159265 * pow(max(0.001, 1.0 + g2 - 2.0 * g * cosTheta), 1.5));
  }

  float cloudDensity3D(vec3 p, float cover) {
    float hFrac = clamp((p.y - 108.0) / 138.0, 0.0, 1.0);
    // Flat cumulus condensation base, billowing cauliflower dome top
    float heightProfile = smoothstep(0.0, 0.18, hFrac) * (1.0 - smoothstep(0.30, 1.0, hFrac));
    if (heightProfile < 0.004) return 0.0;
    vec3 q = p * vec3(0.0082, 0.0112, 0.0082) + vec3(uTime * 0.011, 0.0, uTime * 0.005);
    // Upper bound on the remaining octaves and billow contribution.
    float octave = .55 * noise3D(q);
    float cutoff = (1.0 - cover) * .48;
    if ((.81 * (octave + .381) + .22) * heightProfile <= cutoff) return 0.0;
    vec3 q2 = q * 2.07 + vec3(13.1, 7.7, 5.3);
    float base = octave + .2585 * noise3D(q2) + .121495 * noise3D(q2 * 2.07 + vec3(13.1, 7.7, 5.3));
    float billow = 1.0 - abs(noise3D(q * 2.18 + vec3(2.4, 0.0, 1.7)) * 2.0 - 1.0);
    float detail = noise3D(q * 6.3 - vec3(uTime * 0.018, 0.0, 0.0));
    float d = mix(base, base * 0.62 + billow * 0.44, 0.50) * heightProfile - (1.0 - cover) * 0.48 - detail * 0.088;
    return max(0.0, d * 2.55);
  }

  void main() {
    vec3 dir = normalize(vWorldPosition - cameraPosition);
    float h = clamp(dir.y, -0.15, 1.0);
    float hAbove = max(0.0, h);
    float hPow = pow(hAbove, 0.48);

    float morningW = 1.0 - smoothstep(0.0, 0.32, uTimeNorm);
    float dayW     = smoothstep(0.12, 0.38, uTimeNorm) * (1.0 - smoothstep(0.45, 0.68, uTimeNorm));
    float sunsetW  = smoothstep(0.42, 0.72, uTimeNorm) * (1.0 - smoothstep(0.76, 0.94, uTimeNorm));
    float nightW   = smoothstep(0.76, 0.96, uTimeNorm);

    // Corona Physical Sky & Aerial Perspective Palettes
    vec3 zenithMorning = vec3(0.18, 0.42, 0.78);
    vec3 horizMorning  = vec3(0.94, 0.88, 0.81);

    vec3 zenithDay     = vec3(0.13, 0.40, 0.80);
    vec3 horizDay      = vec3(0.82, 0.89, 0.96);

    vec3 zenithSunset  = vec3(0.023, 0.058, 0.162);
    vec3 midSunset     = vec3(0.12, 0.206, 0.36);
    vec3 horizSunset   = vec3(0.82, 0.43, 0.29);

    vec3 zenithNight   = vec3(0.012, 0.028, 0.078);
    vec3 horizNight    = vec3(0.07, 0.12, 0.23);

    vec3 skyMorning = mix(horizMorning, zenithMorning, hPow);
    vec3 skyDay     = mix(horizDay, zenithDay, hPow);
    vec3 skySunset  = mix(horizSunset, mix(midSunset, zenithSunset, smoothstep(0.04, 0.31, hAbove)), smoothstep(0.0, 0.118, hAbove));
    vec3 skyNight   = mix(horizNight, zenithNight, hPow);

    float wSum = max(0.001, morningW + dayW + sunsetW + nightW);
    vec3 horizCol = (horizMorning * morningW + horizDay * dayW + horizSunset * sunsetW + horizNight * nightW) / wSum;
    vec3 col = (skyMorning * morningW + skyDay * dayW + skySunset * sunsetW + skyNight * nightW) / wSum;

    // Seamless below-horizon atmospheric aerial haze (eliminates hard ground-to-sky horizon seam!)
    if (h < 0.0) {
      vec3 groundMist = mix(horizCol * vec3(0.76, 0.78, 0.76), vec3(0.03, 0.05, 0.10), nightW * 0.85);
      col = mix(horizCol, groundMist, 1.0 - smoothstep(-0.14, 0.0, h));
    }

    // Physical solar disc + Corona Mie forward-scattering aureole
    vec3 sDir = normalize(uSunDir);
    float sunAmt = max(0.0, dot(dir, sDir));
    float sunVis = (1.0 - nightW * 0.95) * (uWeather > 1.5 ? 0.14 : 1.0);
    vec3 sunWarm = mix(vec3(1.0, 0.96, 0.88), vec3(1.0, 0.74, 0.45), sunsetW);
    col += sunWarm * pow(sunAmt, 5.4) * 0.14 * sunVis;
    col += sunWarm * pow(sunAmt, 46.0) * 0.40 * sunVis;
    col += vec3(1.0, 0.97, 0.90) * smoothstep(0.9984, 0.9997, sunAmt) * 2.1 * sunVis;

    // FULL-ALTITUDE 3D RAYMARCHED VOLUMETRIC CLOUDS (works from ABOVE, INSIDE, and BELOW the cloud slab!)
    float yBot = 108.0;
    float yTop = 246.0;
    float tEnter = -1.0;
    float tExit = -1.0;
    if (abs(dir.y) > 0.004) {
      float ta = (yBot - cameraPosition.y) / dir.y;
      float tb = (yTop - cameraPosition.y) / dir.y;
      tEnter = min(ta, tb);
      tExit = max(ta, tb);
    } else if (cameraPosition.y >= yBot && cameraPosition.y <= yTop) {
      tEnter = 0.0;
      tExit = 980.0;
    }

    float tMin = max(8.0, tEnter);
    float tMax = min(1320.0, tExit);

    // After leaving the cloud volume, trace two wind-sheared sheets at
    // different altitudes. Keep full volume integration through the dive.
    float sheets = smoothstep(.64,.96,uDescent);
    vec3 clearSky = col;
    if (sheets < 1. && tMax > tMin + 4.0 && dir.y > -0.16 && tMin < 1300.0) {
      float cover = uWeather > 1.5 ? 0.76 : (uWeather > 0.5 ? 0.60 : 0.085);
      const int STEPS = 10;
      float dt = (tMax - tMin) / float(STEPS);
      // Stratify the sample centres tightly to avoid crosshatching on pale sky.
      float jitter = (.397 + .03 * ign(gl_FragCoord.xy)) * dt;

      float transmittance = 1.0;
      vec3 scattered = vec3(0.0);
      float phase = mix(hgPhase(sunAmt, 0.62), hgPhase(sunAmt, -0.24), 0.28) * 3.85;

      vec3 sunCol = mix(vec3(1.10, 1.02, 0.94), vec3(.86, .51, .32), sunsetW) * sunVis;
      vec3 ambCol = mix(vec3(0.46, 0.57, 0.74), vec3(0.105, 0.14, 0.218), sunsetW);
      ambCol = mix(ambCol, vec3(0.04, 0.07, 0.14), nightW);
      if (uWeather > 1.5) { ambCol *= 0.52; sunCol *= 0.26; }

      float flashGlow = uLightningFlash * (0.55 + 1.65 * pow(max(0.0, dot(dir, normalize(uLightningDir))), 2.5));
      vec3 boltCol = vec3(0.76, 0.90, 1.48) * flashGlow;

      for (int i = 0; i < STEPS; i++) {
        float t = tMin + (float(i) + 0.15) * dt + jitter * 0.85;
        vec3 pos = cameraPosition + dir * t;
        float dens = cloudDensity3D(pos, cover);
        if (dens > 0.006) {
          float sunDens = cloudDensity3D(pos + sDir * 28.0, cover);
          float beer = exp(-sunDens * 2.15);
          float powder = 1.0 - exp(-dens * 3.6);
          float hLight = smoothstep(yBot, yTop - 18.0, pos.y);
          vec3 baseAmb = ambCol * (0.62 + 0.52 * hLight);
          vec3 lightIn = baseAmb + sunCol * beer * (0.46 + 0.90 * powder) * (0.44 + phase * 0.71) + boltCol * (0.68 + 0.62 * powder);
          float stepExt = exp(-dens * dt * 0.032);
          scattered += transmittance * (1.0 - stepExt) * lightIn;
          transmittance *= stepExt;
          if (transmittance < 0.06) break;
        }
      }

      float distFade = 1.0 - smoothstep(720.0, 1300.0, tMin);
      float horizonFade = cameraPosition.y > yBot
        ? smoothstep(-0.16, 0.06, dir.y)
        : smoothstep(0.015, 0.13, dir.y);
      float cloudVis = horizonFade * distFade * (uWeather > 1.5 ? 0.96 : mix(.88,.67,sunsetW));
      float cloudAlpha = (1.0 - transmittance) * cloudVis;
      col = col * (1.0 - cloudAlpha) + scattered * cloudVis;
    }

    if (sheets > 0. && h > .014) {
      vec2 cloudUV = (cameraPosition.xz + dir.xz * (150.-cameraPosition.y) / (h+.038)) * .006;
      vec2 drift = uTime * vec2(.010,.004);
      vec3 field = vec3(cloudUV+drift, 4.31);
      float f = fbm3(field);
      float detail = fbm3(vec3(cloudUV*3.7 + drift*2.4,5.3));
      float density = f*.76 + detail*.24;
      float profile = smoothstep(.014,.18,h);
      float cover = uWeather>1.5 ? .22 : (uWeather>.5 ? .36 : .47);
      float mass = smoothstep(cover,cover+.22,density)*profile;
      float silver = smoothstep(.31,.69,noise3D(field+vec3(.0,.0,.18))) * .42;
      vec3 shadow = mix(vec3(.36,.45,.58),vec3(.115,.149,.218),sunsetW);
      vec3 rim = mix(vec3(1.03,1.05,1.10),vec3(.97,.53,.32),sunsetW);
      vec3 cloud = mix(shadow,rim,clamp(.96-density+silver+sunAmt*.18,.0,1.));
      cloud *= (1.-.92*nightW) * (uWeather>1.5 ? .44 : 1.);
      col = mix(col,mix(clearSky,cloud,mass*.86),sheets);
    }
    // High cirrus catches the last light above the denser cumulus layer.
    if (h > 0.015 && uWeather < 1.5) {
      vec2 wind = vec2(uTime * 0.012, uTime * 0.003);
      vec2 q = dir.xz / (h + 0.12) + wind;
      float wisps = fbm3(vec3(q * vec2(1.62, 5.8), 4.8));
      float veil = smoothstep(0.52,0.82,wisps) * smoothstep(0.015,0.13,h);
      col = mix(col, mix(vec3(0.86,0.90,1.),vec3(1.,0.66,0.46),sunsetW), veil * .46 * (1.-nightW));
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
// TRUE 3D WORLD-SPACE RAYMARCHED VOLUMETRIC CLOUD STRATUM (FOR CLOUD-DECK DIVE!)
// Evaluated in true 3D world space across horizontal cloud-sea strata so camera
// dives FROM ABOVE a sunlit cumulus ocean, punches THROUGH dense golden vapor,
// and reveals Central Park Tower emerging majestically through a natural vortex!
// ============================================================================
export const VOLUMETRIC_CLOUD_SLAB_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const VOLUMETRIC_CLOUD_SLAB_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;
  uniform highp sampler3D uField;
  uniform float uTime, uTimeNorm, uOpacity, uClearingR;
  uniform vec3 uSunDir, uCameraPos;
  varying vec3 vWorldPos;
  float field(vec3 q) {
    return textureLod(uField, q, 0.0).r;
  }
  float cloud(vec3 p) {
    // Crisp multi-octave billowing volumetric cumulus sea with a dynamic sightline canyon parting straight onto Central Park Tower!
    vec3 q = (p + vec3(uTime * 1.4, 0.0, uTime * 0.55)) * vec3(0.0026, 0.0066, 0.0026);
    float f1 = field(q);
    float f2 = field(q * 2.12 + vec3(0.17, 0.31, 0.23));
    float f3 = field(q * 4.35 - vec3(0.11, 0.19, 0.29));
    float f4 = field(q * 8.60 + vec3(0.41, 0.07, 0.13));
    float billow = 1.0 - abs(f2 * 2.0 - 1.0);
    float mass = f1 * 0.48 + mix(f2, billow * billow, 0.46) * 0.28 + f3 * 0.15 + f4 * 0.09;
    float h = clamp((p.y - 58.0) / 88.0, 0.0, 1.0);
    float profile = smoothstep(0.0, 0.22, h) * (1.0 - smoothstep(0.56, 1.0, h));
    // Sightline-aligned organic cloud canyon: keeps Central Park Tower's crown & upper facade heroically framed from frame 1!
    vec3 crownTarget = vec3(0.0, 48.0, 0.0);
    vec3 sightDir = normalize(crownTarget - uCameraPos);
    vec3 rel = p - uCameraPos;
    float along = max(0.0, dot(rel, sightDir));
    float rayDist = length(rel - sightDir * along);
    float towerClear = min(rayDist, length(p.xz) * 0.85);
    float clearing = smoothstep(0.45, 1.38, (towerClear + 32.0 * (mass - 0.5)) / max(24.0, uClearingR));
    return smoothstep(0.36, 0.78, mass) * profile * clearing;
  }
  void main() {
    if (uOpacity < 0.004) discard;
    vec3 dir = normalize(vWorldPos - uCameraPos);
    if (abs(dir.y) < 0.012) discard;
    float ta = (148.0 - uCameraPos.y) / dir.y;
    float tb = (56.0 - uCameraPos.y) / dir.y;
    float entry = max(4.0, min(ta, tb));
    float leave = min(580.0, max(ta, tb));
    if (leave <= entry + 1.0) discard;
    float stride = (leave - entry) / float(CLOUD_STEPS);
    float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    float trans = 1.0;
    vec3 sum = vec3(0.0);
    float dusk = smoothstep(0.40, 0.72, uTimeNorm) * (1.0 - smoothstep(0.76, 0.94, uTimeNorm));
    float night = smoothstep(0.76, 0.95, uTimeNorm);
    vec3 sun = normalize(uSunDir);
    float cosT = max(0.0, dot(dir, sun));
    float phase = pow(cosT, 4.5) * 0.72 + pow(cosT, 18.0) * 1.25;
    for (int i = 0; i < CLOUD_STEPS; i++) {
      vec3 p = uCameraPos + dir * (entry + stride * (float(i) + jitter));
      float den = cloud(p);
      if (den < 0.010) continue;
      float sunOcc = cloud(p + sun * 14.0) * 1.15 + cloud(p + sun * 32.0) * 0.78;
      float visibility = exp(-sunOcc);
      float powder = 1.0 - exp(-den * 2.8);
      float top = smoothstep(58.0, 144.0, p.y);
      vec3 shadeDay = mix(vec3(0.46, 0.58, 0.76), vec3(0.88, 0.92, 0.97), top);
      vec3 shadeDusk = mix(vec3(0.24, 0.27, 0.44), vec3(0.78, 0.61, 0.66), top);
      vec3 shade = mix(shadeDay, shadeDusk, dusk);
      vec3 light = mix(vec3(1.18, 1.15, 1.08), vec3(1.52, 0.98, 0.60), dusk);
      vec3 radiance = shade + light * visibility * (0.50 + 0.62 * powder) * (0.60 + 0.40 * top + phase * 0.58);
      float absorb = 1.0 - exp(-den * stride * 0.048 * uOpacity);
      sum += trans * absorb * mix(radiance, radiance * vec3(0.09, 0.14, 0.26), night);
      trans *= 1.0 - absorb;
      if (trans < 0.04) break;
    }
    // Velvety height & edge feathering near cloud base so diving out of clouds feels silky smooth!
    float exitSoft = smoothstep(38.0, 72.0, uCameraPos.y);
    float alpha = (1.0 - trans) * mix(0.28, 1.0, exitSoft);
    if (alpha < 0.006) discard;
    gl_FragColor = vec4(sum / max(0.001, 1.0 - trans), alpha);
  }
`;

// ============================================================================
// VOLUMETRIC 3D CUMULUS CLOUD BANK SHADER (3D WORLD-SPACE NOISE — NO 2D SPIN!)
// Evaluates 3D FBM using vWorldPos mixed with soft radial envelope so orbiting
// or diving NEVER rotates a 2D texture pattern!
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

  // Shared trilinear volume. Hermite interpolation retains smooth density gradients.
  uniform highp sampler3D uField;
  float noise3D(vec3 p) {
    vec3 f = fract(p);
    vec3 uv = (floor(p) + f*f*(3.0-2.0*f) + 0.5) / 64.0;
    return textureLod(uField, uv, 0.0).r;
  }

  float cumulus3D(vec3 p) {
    float v = 0.0;
    float a = 0.52;
    for (int i = 0; i < 4; i++) {
      float n = noise3D(p);
      float billow = 1.0 - abs(n * 2.0 - 1.0);
      v += a * mix(n, billow * billow, 0.46);
      p = p * 2.06 + vec3(3.7, 7.1, 5.3);
      a *= 0.48;
    }
    return v;
  }

  float cloudDensityAt(vec2 uv, vec3 wPos) {
    vec2 p = uv * 2.0 - 1.0;
    float yBias = p.y < 0.0 ? p.y * 1.38 : p.y * 0.92;
    float radial = length(vec2(p.x * 0.92, yBias + 0.06));
    if (radial > 1.0) return 0.0;

    // Ultra-soft feathered volumetric radial envelope (ZERO billboard edges!)
    float baseMask = pow((1.0 - smoothstep(0.08, 1.0, radial)), 1.25);
    vec3 q = wPos * 0.024 + vec3(uTime * 0.022 + uSeed * 3.7, uSeed * 1.9, uTime * 0.011);
    float shape = cumulus3D(q);
    float fineErode = noise3D(q * 3.2 - vec3(uTime * 0.036, 0.0, 0.0));
    float raw = baseMask * (0.40 + 0.92 * shape) - (1.0 - baseMask) * 0.26 - fineErode * 0.12;
    return smoothstep(0.18, 0.76, raw);
  }

  void main() {
    if (uOpacity < 0.005) discard;
    float d0 = cloudDensityAt(vUv, vWorldPos);
    if (d0 < 0.012) discard;

    vec3 sDir = normalize(uSunDir);
    vec2 sunStepUv = normalize(vec2(sDir.x + 0.32, max(0.22, sDir.y + 0.52))) * 0.09;
    float d1 = cloudDensityAt(vUv + sunStepUv, vWorldPos + sDir * 4.5);
    float d2 = cloudDensityAt(vUv + sunStepUv * 2.1, vWorldPos + sDir * 9.5);
    float opticalDepth = (d1 * 0.65 + d2 * 0.45) * 2.1;

    float beer = exp(-opticalDepth * 1.55);
    float powder = 1.0 - exp(-d0 * 2.7);
    float heightLight = smoothstep(0.10, 0.88, vUv.y);
    float litFactor = clamp(beer * (0.48 + 0.68 * powder) * 0.72 + heightLight * 0.42, 0.0, 1.0);

    float camDist = distance(uCameraPos, vWorldPos);
    float nearFade = smoothstep(5.0, 28.0, camDist);
    float alpha = pow(d0, 0.86) * uOpacity * nearFade * 0.90;
    if (alpha < 0.008) discard;

    float sunsetW = smoothstep(0.42, 0.72, uTimeNorm) * (1.0 - smoothstep(0.76, 0.94, uTimeNorm));
    float nightW  = smoothstep(0.76, 0.96, uTimeNorm);

    vec3 viewDir = normalize(vWorldPos - uCameraPos);
    float cosTheta = max(0.0, dot(viewDir, sDir));
    float forwardScatter = pow(cosTheta, 5.0) * 0.80 + pow(cosTheta, 20.0) * 1.30;

    vec3 dayCol   = mix(vec3(0.45, 0.56, 0.73), vec3(1.02, 1.00, 0.97), litFactor);
    vec3 duskCol  = litFactor < 0.52
      ? mix(vec3(0.18, 0.24, 0.40), vec3(0.67, 0.52, 0.56), litFactor / 0.52)
      : mix(vec3(0.67, 0.52, 0.56), vec3(1.14, 0.86, 0.60), (litFactor - 0.52) / 0.48);
    vec3 nightCol = mix(vec3(0.03, 0.055, 0.12), vec3(0.12, 0.19, 0.34), litFactor);

    vec3 col = mix(mix(dayCol, duskCol, sunsetW), nightCol, nightW);

    float edgeMask = smoothstep(0.95, 0.16, d0) * (0.36 + 0.64 * beer) * (1.0 - nightW * 0.92);
    vec3 sunRimCol = mix(vec3(1.06, 1.01, 0.92), vec3(1.28, 0.82, 0.44), sunsetW);
    col += sunRimCol * (0.20 + forwardScatter) * edgeMask;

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
    float edgeX = sin(vUv.x * 3.14159265);
    float fadeY = smoothstep(0.0, 0.26, vUv.y) * smoothstep(1.0, 0.14, vUv.y);
    float rays = 0.68 + 0.32 * sin(vUv.x * 17.0 + uTime * 0.22) * cos(vUv.x * 9.0 - uTime * 0.16);
    float facing = pow(abs(dot(normalize(vNormalW), normalize(vViewDir))), 0.72);
    float alpha = edgeX * edgeX * fadeY * rays * facing * uOpacity;
    if (alpha < 0.002) discard;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

// ============================================================================
// CORONA GOLF LAKE WATER (Clamped Physical Sun Specular — ZERO Whiteout Glare!)
// ============================================================================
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
    float w1 = sin(wp.x * 0.22 + uTime * 0.95) * cos(wp.z * 0.19 + uTime * 0.76) * 0.032;
    float w2 = (noiseW(wp.xz * 0.30 + vec2(uTime * 0.38, -uTime * 0.26)) - 0.5) * 0.042;
    vWaveH = w1 + w2;
    wp.y += vWaveH;
    vWorldPos = wp.xyz;
    vReflectUv = uReflectMatrix * wp;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const OCEAN_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;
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
    vec2 p = vWorldPos.xz * 0.44;
    float n1 = noise(p + vec2(uTime * 0.28, uTime * 0.18));
    float n2 = noise(p * 2.7 - vec2(uTime * 0.24, uTime * 0.34));
    float n3 = noise(p * 7.2 + vec2(uTime * 0.52, -uTime * 0.28));
    vec3 N = normalize(vec3(
      (n1 - 0.5) * 0.10 + (n2 - 0.5) * 0.07 + (n3 - 0.5) * 0.05,
      1.0,
      (n2 - 0.5) * 0.10 + (n3 - 0.5) * 0.06
    ));

    vec3 V = normalize(uCameraPos - vWorldPos);
    vec3 L = normalize(uSunDir);
    float ndv = max(0.0, dot(N, V));
    // Authentic dielectric water Fresnel (F0 = 0.02, calm deep emerald core at steeper angles!)
    float fresnel = 0.02 + 0.98 * pow(1.0 - ndv, 4.4);

    float sunsetW = smoothstep(0.42, 0.72, uTimeNorm) * (1.0 - smoothstep(0.76, 0.94, uTimeNorm));
    float nightW = smoothstep(0.76, 0.96, uTimeNorm);

    vec3 deepCol    = vec3(0.016, 0.052, 0.066);
    vec3 shallowCol = vec3(0.038, 0.095, 0.086);
    float centerGrad = clamp(noise(vWorldPos.xz * 0.055), 0.0, 1.0);
    vec3 waterBase = mix(deepCol, shallowCol, centerGrad * 0.44);
    waterBase = mix(waterBase, vec3(0.008, 0.018, 0.042), nightW * 0.88);

    vec3 reflDir = reflect(-V, N);
    float rElev = clamp(reflDir.y, 0.0, 1.0);
    vec3 skyReflectDay = mix(vec3(0.42, 0.62, 0.84), vec3(0.11, 0.30, 0.64), pow(rElev, 0.55));
    vec3 skyReflectDusk = mix(vec3(0.88, 0.52, 0.28), vec3(0.12, 0.19, 0.38), pow(rElev, 0.45));
    vec3 skyReflect = mix(skyReflectDay, skyReflectDusk, sunsetW);
    skyReflect = mix(skyReflect, vec3(0.03, 0.06, 0.16), nightW);

    // Rich directional golden-sunset shimmer + dark palm/tower reflection across lake ripples even in Smooth mode!
    float sunTrack = pow(max(0.0, dot(normalize(vec3(reflDir.x, max(0.06, reflDir.y), reflDir.z)), L)), 24.0);
    skyReflect += mix(vec3(0.85, 0.88, 0.92), vec3(1.18, 0.72, 0.34), sunsetW) * sunTrack * (1.0 - nightW * 0.85) * 0.72;
    vec2 toTower = normalize(vec2(-vWorldPos.x, -vWorldPos.z) + 0.001);
    float towerAlign = pow(max(0.0, dot(normalize(reflDir.xz + 0.001), toTower)), 14.0);
    float towerGlowRefl = towerAlign * smoothstep(0.36, 0.02, rElev);
    skyReflect = mix(skyReflect, mix(vec3(0.09, 0.08, 0.09), vec3(0.82, 0.54, 0.28), sunsetW * 0.52 + nightW * 0.85), towerGlowRefl * 0.60);

    vec3 reflCol = skyReflect;
    if (uHasReflect > 0.5 && vReflectUv.w > 0.001) {
      vec2 projUv = vReflectUv.xy / vReflectUv.w;
      vec2 rippleOffset = vec2(N.x, N.z) * 0.075;
      vec2 rUv = clamp(projUv + rippleOffset, vec2(0.004), vec2(0.996));
      vec3 planarSample = texture2D(uReflectTex, rUv).rgb;
      planarSample = planarSample / (1.0 + max(vec3(0.0), planarSample - 0.95) * 0.55);
      reflCol = mix(skyReflect, planarSample, 0.82);
    }

    float bankMask = smoothstep(0.0, 1.0, noise(vWorldPos.xz * 0.12 + 3.0));
    vec3 col = mix(waterBase, reflCol, clamp(fresnel * 0.56 + 0.12, 0.14, 0.62));
    col = mix(col, col * vec3(0.66, 0.84, 0.72), bankMask * 0.20 * (1.0 - nightW));

    // Restrained Corona micro-glitter path (never causes whiteout bloom across the lake!)
    vec3 H = normalize(L + V);
    float ndh = max(0.0, dot(N, H));
    float specBroad = pow(ndh, 64.0) * 0.42;
    float specSharp = pow(ndh, 420.0) * 2.15;
    vec3 specCol = mix(vec3(1.0, 0.96, 0.88), vec3(1.08, 0.74, 0.42), sunsetW);
    float sunVis = (1.0 - nightW * 0.88) * (uWeather > 1.5 ? 0.15 : 1.0);
    col += specCol * (specBroad + specSharp) * sunVis;

    float dist = length(vWorldPos.xz);
    float fogFactor = smoothstep(220.0, 560.0, dist);
    col = mix(col, mix(vec3(0.56, 0.54, 0.58), skyReflect, nightW), fogFactor * 0.62);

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
  precision highp float;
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
    vec3 basePool = mix(vec3(0.035, 0.085, 0.115), vec3(0.015, 0.042, 0.082), nightW);
    vec3 glow = mix(vec3(0.86, 0.95, 1.0), vec3(1.0, 0.82, 0.54), 0.42 + nightW * 0.42);
    vec3 col = basePool + glow * (caustic * 0.24 + ripple * 0.15 * (1.0 - radial));

    if (uHasReflect > 0.5 && vReflectUv.w > 0.001) {
      vec2 rUv = vReflectUv.xy / vReflectUv.w;
      vec2 disp = normalize(vUv - vec2(0.5) + 0.001) * (ripple - 0.5) * 0.018;
      vec3 planar = texture2D(uReflectTex, clamp(rUv + disp, vec2(0.005), vec2(0.995))).rgb;
      planar = planar / (1.0 + max(vec3(0.0), planar - 1.0) * 0.5);
      col = mix(col, planar, 0.50);
    }
    gl_FragColor = vec4(col, 0.96);
  }
`;

// ============================================================================
// VOLUMETRIC TURBULENT FBM FIREPLACE & FIRE-BOWL FLAME RIBBON SHADER
// Replaces rigid orange ConeGeometry triangles with organic dancing fire!
// ============================================================================
export const FIRE_FLAME_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  varying float vSeed;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vSeed = wp.x * 3.7 + wp.z * 5.3;
    float sway = sin(uTime * 5.2 + vSeed + uv.y * 4.0) * 0.028 * uv.y * uv.y;
    wp.x += sway;
    wp.z += cos(uTime * 4.4 + vSeed * 1.3 + uv.y * 3.5) * 0.020 * uv.y * uv.y;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const FIRE_FLAME_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;
  uniform float uTime;
  uniform float uIntensity;
  varying vec2 vUv;
  varying float vSeed;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.55;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = p * 2.12 + vec2(3.1, 5.7);
      a *= 0.48;
    }
    return v;
  }

  void main() {
    if (uIntensity < 0.01) discard;
    vec2 uv = vUv;
    float n = fbm(vec2(uv.x * 4.6 + vSeed, uv.y * 3.4 - uTime * 3.4));
    float n2 = noise(vec2(uv.x * 9.5 - vSeed, uv.y * 6.8 - uTime * 5.6));

    // Tapered organic flame tongue silhouette
    float cx = abs(uv.x - 0.5 + (n-0.5)*uv.y*1.05) * 2.0;
    float width = (1.0 - pow(uv.y, 0.78)) * (0.72 + 0.52 * n);
    float mask = 1.0 - smoothstep(width * 0.19, width + 0.001, cx + (n2 - 0.5) * 0.61 * uv.y);
    float baseFade = smoothstep(0.0, 0.12, uv.y) * (1.0 - smoothstep(0.35, 1.0, uv.y + (1.0 - n) * 0.46));
    float flame = mask * baseFade * uIntensity;
    if (flame < 0.02) discard;

    // Blackbody combustion gradient: hot ivory-yellow core -> rich amber -> deep crimson tip
    vec3 colTip  = vec3(0.85, 0.18, 0.02);
    vec3 colMid  = vec3(1.15, 0.52, 0.08);
    vec3 colCore = vec3(1.45, 1.24, 0.78);
    float heat = clamp(flame * 0.89 + (1.0 - uv.y) * 0.14, 0.0, 1.0);
    vec3 col = heat < 0.55
      ? mix(colTip, colMid, heat / 0.55)
      : mix(colMid, colCore, (heat - 0.55) / 0.45);

    gl_FragColor = vec4(col, clamp(flame * 0.92, 0.0, 1.0));
  }
`;

// ============================================================================
// GPU-DRIVEN PARTICLE SYSTEM SHADERS (Fountain Spray, Rain, Dusk Motes, Embers)
// ============================================================================
export const GPU_PARTICLE_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uGravity;
  uniform float uMode;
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
      float t = cycle * aLife;
      pos += aVelocity * t + vec3(0.0, 0.5 * uGravity * t * t, 0.0);
      vAlpha = sin(cycle * 3.14159265) * (1.0 - cycle * 0.35);
    } else if (uMode < 1.5) {
      float t = cycle * aLife;
      pos += aVelocity * t;
      pos.x += sin(uTime * 1.4 + aPhase * 6.28) * 0.35;
      pos.z += cos(uTime * 1.1 + aPhase * 5.13) * 0.35;
      vAlpha = smoothstep(0.0, 0.18, cycle) * smoothstep(1.0, 0.65, cycle);
    } else {
      float t = cycle * aLife;
      pos.y = mod(position.y - t * 38.0, 68.0);
      pos.x += -t * 5.4;
      vAlpha = smoothstep(0.0, 0.12, cycle) * smoothstep(1.0, 0.85, cycle);
    }

    vMode = uMode;
    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPos;
    float distAtten = 280.0 / max(1.2, -mvPos.z);
    gl_PointSize = clamp(aSize * uPixelRatio * distAtten, 1.5, 20.0);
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
      vec2 rc = vec2(c.x * 4.5 + c.y * 0.65, c.y * 1.1);
      shape = smoothstep(0.5, 0.05, length(rc));
    } else {
      float d = length(c);
      shape = smoothstep(0.5, 0.04, d);
      shape = pow(shape, 1.45);
    }
    float alpha = shape * vAlpha * uOpacity;
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(uColor * (1.0 + shape * 0.30), alpha);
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
// PASS A (PRE-TONEMAP LINEAR HDR): CORONA HIGHLIGHT COMPRESSION & SOLAR GLARE
// Runs BEFORE OutputPass (AgX)! Replicates 3ds Max Corona VFB "Highlight Compress"
// (rolls off intense speculars on lake, copper crown & oak without whiteout) +
// soft optical starburst glare ONLY on true HDR solar reflections (> 2.2 linear).
// ============================================================================
export const CORONA_HDR_PRETONEMAP_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    uResolution: { value: [1440, 900] },
    uHighlightCompress: { value: 2.35 }, // Corona VFB standard archviz value (2.0 - 3.0)
    uGlare: { value: 0.11 }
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
    #include <tonemapping_pars_fragment>
    uniform float uHighlightCompress;
    uniform float uGlare;
    varying vec2 vUv;

    void main() {
      vec2 texel = 1.0 / max(uResolution, vec2(1.0));
      vec3 col = max(texture2D(tDiffuse, vUv).rgb, vec3(0.0));

      // Subtle 6-point Corona optical sun-star glare strictly on true HDR peaks (> 2.35 linear)
      if (uGlare > 0.001) {
        vec3 glareAcc = vec3(0.0);
        for (int i = 1; i <= 3; i++) {
          float fi = float(i) * 2.4;
          vec3 s1 = texture2D(tDiffuse, vUv + vec2( texel.x * fi, 0.0)).rgb;
          vec3 s2 = texture2D(tDiffuse, vUv - vec2( texel.x * fi, 0.0)).rgb;
          vec3 s3 = texture2D(tDiffuse, vUv + vec2( texel.x * fi * 0.55,  texel.y * fi * 0.86)).rgb;
          vec3 s4 = texture2D(tDiffuse, vUv - vec2( texel.x * fi * 0.55,  texel.y * fi * 0.86)).rgb;
          float w = (1.0 / float(i)) * 0.16;
          glareAcc += (
            max(s1 - vec3(2.35), vec3(0.0)) +
            max(s2 - vec3(2.35), vec3(0.0)) +
            max(s3 - vec3(2.35), vec3(0.0)) +
            max(s4 - vec3(2.35), vec3(0.0))
          ) * w;
        }
        col += min(glareAcc * uGlare, vec3(1.8)) * vec3(1.04, 0.92, 0.76);
      }

      // Authentic Corona VFB Highlight Compression curve:
      // Preserves linear 0..0.85 midtones 1:1 while gracefully compressing super-white HDR peaks!
      if (uHighlightCompress > 0.01) {
        vec3 knee = vec3(0.85);
        vec3 over = max(col - knee, vec3(0.0));
        col = min(col, knee) + over / (1.0 + over * (uHighlightCompress * 0.34));
      }

      gl_FragColor = sRGBTransferOETF(vec4(AgXToneMapping(col), 1.0));
    }
  `
};

// ============================================================================
// PASS B (POST-TONEMAP DISPLAY sRGB): CORONA VFB MASTER FINISHING + CLOUD VEIL
// Runs AFTER OutputPass (AgX ToneMapping -> Display sRGB)!
// • Volumetric Cloud Immersion Lens Pass (uCloudImmersion) as camera punches
//   physically through the dense cumulus cloud stratum during Zoom-In Intro!
// • Clamped Halo-Free Perceptual CAS Micro-Sharpening (zero HDR edge ringing!)
// • Corona Filmic S-Curve Contrast + Architectural Warm/Cool Split-Tone
// • Subtle Optical Lens Vignette & Interleaved Blue-Noise Perceptual Dither
// ============================================================================
export const CORONA_VFB_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    uResolution: { value: [1440, 900] },
    uTime: { value: 0 },
    uResolveEdges: { value: 0 },
    uSharpness: { value: 0.32 },
    uContrast: { value: 1.06 },
    uSaturation: { value: 1.05 },
    uWarmth: { value: 0.020 },
    uGlare: { value: 0.0 },
    uVignette: { value: 0.14 },
    uGrain: { value: 0.006 },
    uCloudImmersion: { value: 0.0 }, // 0..1 when camera passes inside volumetric cloud deck!
    uTimeNorm: { value: 0.72 }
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
    uniform float uResolveEdges;
    uniform float uContrast;
    uniform float uSaturation;
    uniform float uWarmth;
    uniform float uGlare;
    uniform float uVignette;
    uniform float uGrain;
    uniform float uCloudImmersion;
    uniform float uTimeNorm;
    varying vec2 vUv;

    float ign(vec2 pixel) {
      return fract(52.9829189 * fract(dot(pixel, vec2(0.06711056, 0.00583715))));
    }

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
    }

    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
                 mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
    }

    float vaporFbm(vec2 p) {
      float v = 0.0, a = 0.54;
      mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
      for (int i = 0; i < 4; i++) {
        v += a * noise(p);
        p = rot * p * 2.08 + vec2(4.1, 2.7);
        a *= 0.48;
      }
      return v;
    }

    float luma(vec3 c) {
      return dot(c, vec3(0.2126, 0.7152, 0.0722));
    }

    void main() {
      vec2 texel = 1.0 / max(uResolution, vec2(1.0));
      vec2 centered = vUv - 0.5;
      float r2 = dot(centered, centered);

      vec3 cCenter = texture2D(tDiffuse, vUv).rgb;
      vec3 cN = texture2D(tDiffuse, vUv + vec2(0.0,  texel.y)).rgb;
      vec3 cS = texture2D(tDiffuse, vUv + vec2(0.0, -texel.y)).rgb;
      vec3 cE = texture2D(tDiffuse, vUv + vec2( texel.x, 0.0)).rgb;
      vec3 cW = texture2D(tDiffuse, vUv + vec2(-texel.x, 0.0)).rgb;

      // Halo-free perceptual CAS Micro-Sharpening (clamped tightly to local neighborhood min/max!)
      vec3 mn = min(cCenter, min(min(cN, cS), min(cE, cW)));
      vec3 mx = max(cCenter, max(max(cN, cS), max(cE, cW)));
      vec3 avg = (cN + cS + cE + cW) * 0.25;
      float localRange = luma(mx - mn);
      // Suppress sharpening on high-contrast silhouette edges to prevent stair-stepping jaggies!
      float edgeGuard = 1.0 - smoothstep(0.14, 0.42, localRange);
      float sharpAmt = uSharpness * edgeGuard * (1.0 - uCloudImmersion * 0.85);
      vec3 sharpened = cCenter + (cCenter - avg) * sharpAmt;
      vec3 col = clamp(sharpened, mn - 0.02, mx + 0.02);
      // Reuse the four neighbourhood taps to smooth oblique high-contrast
      // edges along their tangent while keeping narrow frame details crisp.
      if (uResolveEdges > .5) {
        vec2 gradient = abs(vec2(luma(cE-cW),luma(cN-cS)));
        float edge = smoothstep(.06,.28,min(gradient.x,gradient.y));
        vec3 along = gradient.x > gradient.y ? (cN+cS)*.5 : (cE+cW)*.5;
        col = mix(col,along,edge*.32);
      }

      // VOLUMETRIC CLOUD-STRATUM IMMERSION VEIL (active only as camera plunges through 3D clouds!)
      if (uCloudImmersion > 0.003) {
        // Radial zoom-expansion flow so cloud wisps rush outward past the lens as we dive!
        float zoomScale = 2.6 - uCloudImmersion * 0.85;
        vec2 flowUv = centered * zoomScale + vec2(uTime * 0.04, -uTime * 0.07);
        float wisp1 = vaporFbm(flowUv * 2.2 + vec2(1.7, 3.4));
        float wisp2 = vaporFbm(centered * 4.4 - vec2(uTime * 0.06, uTime * 0.09));
        // Clearer sightline tunnel toward screen center so Central Park Tower's crown emerges through parting mist!
        float radialTunnel = smoothstep(0.02, 0.62, length(centered) + (wisp1 - 0.46) * 0.38);
        float mistDensity = clamp((wisp1 * 0.68 + wisp2 * 0.32) * (0.42 + 0.72 * radialTunnel) * uCloudImmersion * 1.35, 0.0, 0.94);

        float sunsetW = smoothstep(0.42, 0.72, uTimeNorm) * (1.0 - smoothstep(0.76, 0.94, uTimeNorm));
        float nightW  = smoothstep(0.76, 0.96, uTimeNorm);
        vec3 mistDay   = mix(vec3(0.74, 0.82, 0.93), vec3(0.98, 0.97, 0.95), wisp1);
        vec3 mistDusk  = mix(vec3(0.42, 0.44, 0.58), vec3(0.97, 0.81, 0.64), smoothstep(0.25, 0.82, wisp1 + vUv.y * 0.25));
        vec3 mistNight = mix(vec3(0.06, 0.10, 0.20), vec3(0.16, 0.23, 0.38), wisp1);
        vec3 mistCol   = mix(mix(mistDay, mistDusk, sunsetW), mistNight, nightW);

        // Soft Mie contrast diffusion + cloud vapor scattering
        col = mix(col, mix(avg, mistCol, 0.78), mistDensity);
      }

      // Smooth display-space Corona Filmic S-Curve (gentle shadow anchor + silky highlight rolloff)
      col = clamp(col, 0.0, 1.0);
      vec3 sCurve = col * col * (3.0 - 2.0 * col);
      float cMix = clamp((uContrast - 1.0) * 1.85, 0.0, 0.45);
      col = mix(col, sCurve, cMix);

      // Balanced architectural vibrance (boosts muted stone/bronze tones more than already-saturated pixels)
      float y = luma(col);
      float satMask = 1.0 + (uSaturation - 1.0) * (1.0 - smoothstep(0.35, 0.85, max(col.r, max(col.g, col.b)) - min(col.r, min(col.g, col.b))));
      col = mix(vec3(y), col, satMask);

      // Subtle Corona warm sunlit highlight / cool sapphire shadow balance
      vec3 warmTint = vec3(1.0 + uWarmth, 1.0 + uWarmth * 0.28, 1.0 - uWarmth * 0.48);
      vec3 coolShadow = vec3(0.975, 0.99, 1.025);
      col *= mix(coolShadow, warmTint, smoothstep(0.12, 0.68, y));

      // Delicate optical architectural lens vignette
      col *= 1.0 - r2 * uVignette;

      // Perceptual Interleaved Gradient Blue-Noise Dither (eliminates 8-bit sky banding with ZERO visible grain!)
      float dither = (ign(gl_FragCoord.xy + fract(uTime * 7.13) * 64.0) - 0.5) * uGrain;
      col += dither;

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `
};
