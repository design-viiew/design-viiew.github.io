// Generate tangent normals and micro-roughness together from one luminance plane.
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export function bakeSurface(src, size, {strength, roughMin, roughMax, invertRoughness}) {
  const lum = new Float32Array(size * size);
  let mean = 0;
  for (let i = 0; i < size * size; i++) {
    const p = i * 4;
    const v = (src[p] * 0.299 + src[p + 1] * 0.587 + src[p + 2] * 0.114) / 255;
    lum[i] = v;
    mean += v;
  }
  mean /= (size * size);

  const nd = new Uint8Array(size * size * 4);
  const rd = new Uint8Array(size * size * 2);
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
      const stretched = clamp(0.5 + (c - mean) * 1.85, 0, 1);
      const base = invertRoughness ? (1.0 - stretched) : stretched;
      const rv = clamp(roughMin + (base * 0.62 + edgeRough * 0.38) * (roughMax - roughMin), 0.06, 0.98);
      const rb = Math.round(rv * 255);
      rd[(idx >> 1) + 1] = rb; // Three samples roughness in green.
    }
  }
  return {nd, rd};
}

if (typeof document === 'undefined') {
  self.onmessage = ({data}) => {
    const {nd, rd} = bakeSurface(data.src, data.size, data);
    self.postMessage({nd, rd}, [nd.buffer, rd.buffer]);
  };
}
