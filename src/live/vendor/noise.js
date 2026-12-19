// Generated from win-tc d5df6fa325 (wallpaper/clouds/noise.js) by scripts/sync-win-tc.mjs. Do not edit by hand.
// The shared cloud noise. The Go demo (go/field.go) bakes the same texture.
// A 256 x 256 tile. Two channels (R, G). Each is value-noise fbm with five
// octaves (4, 8, 16, 32, 64 cells), so the tile repeats with no seam.
// The values are stretched to 0..255.

const TEX_N = 256;

function hash(x, y, s) {
  let h = (Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(s, 0x9e3779b9)) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return (h & 0xffff) / 65535;
}

function bakeChannel(seed) {
  const out = new Float64Array(TEX_N * TEX_N);
  let lo = 1e9, hi = -1e9;
  for (let y = 0; y < TEX_N; y++) {
    for (let x = 0; x < TEX_N; x++) {
      let sum = 0, amp = 1, norm = 0;
      for (let k = 0; k < 5; k++) {
        const n = 4 << k;
        const fx = x * n / TEX_N, fy = y * n / TEX_N;
        const ix = Math.floor(fx), iy = Math.floor(fy);
        let tx = fx - ix, ty = fy - iy;
        tx = tx * tx * (3 - 2 * tx);
        ty = ty * ty * (3 - 2 * ty);
        const s = seed * 16 + k;
        const a = hash(ix % n, iy % n, s), b = hash((ix + 1) % n, iy % n, s);
        const c = hash(ix % n, (iy + 1) % n, s), d = hash((ix + 1) % n, (iy + 1) % n, s);
        const v = (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
        sum += amp * v; norm += amp; amp *= 0.5;
      }
      const v = sum / norm;
      out[y * TEX_N + x] = v;
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
  }
  const b = new Uint8Array(TEX_N * TEX_N);
  for (let i = 0; i < b.length; i++) b[i] = Math.round((out[i] - lo) / (hi - lo) * 255);
  return b;
}

// RGBA8 data: R = channel 1, G = channel 2.
function bakeNoiseRGBA() {
  const r = bakeChannel(1), g = bakeChannel(2);
  const px = new Uint8Array(TEX_N * TEX_N * 4);
  for (let i = 0; i < TEX_N * TEX_N; i++) {
    px[i * 4] = r[i]; px[i * 4 + 1] = g[i]; px[i * 4 + 2] = 0; px[i * 4 + 3] = 255;
  }
  return px;
}

export { TEX_N, bakeNoiseRGBA };
