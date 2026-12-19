#version 300 es
// Generated from win-tc d5df6fa325 (wallpaper/clouds/shaders/rain.frag) by scripts/sync-win-tc.mjs. Do not edit by hand.
// Rain on the glass. A second pass over the rendered scene (uTex, with mipmaps).
// Layers: falling rain behind the glass, fog on the glass, still drops,
// drops that slide down and leave a clear trail. The drops refract the scene.
precision highp float;
in vec2 vUv;
out vec4 o;

uniform sampler2D uTex;
uniform vec2 uRes;
uniform float uTime;
uniform float uRain;     // 0 none .. 1 heavy. Scales all layers
uniform float uDrops;    // drop amount on the glass
uniform float uDropSize; // 1 is normal
uniform float uSlide;    // slide speed
uniform float uFog;      // fog on the glass, 0..1
uniform float uStreaks;  // falling rain amount
uniform float uSlant;    // rain slant from the wind
uniform float uRefract;  // refraction strength
uniform float uSnow;     // falling snow, 0 none .. 1 heavy
uniform float uSnowLight; // brightness of the flakes (darker at dusk)
// The simulated drops (drops.go): rg = normal, b = cover. uWipe: clear trails.
uniform sampler2D uDropMap, uWipe;
uniform float uUseMap;

float h21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
vec2 h22(vec2 p) { float n = h21(p); return vec2(n, h21(p + n)); }

// Still drops in a grid: each grows, stays, then dries. Returns the drop
// normal (xy) and the cover (z).
vec3 stillDrops(vec2 q, float scale, float t) {
  vec2 g = q * scale;
  vec2 id = floor(g);
  vec2 f = fract(g) - 0.5;
  vec2 r = h22(id);
  if (r.x > uDrops * uRain) return vec3(0.0);
  vec2 p = (h22(id + 3.1) - 0.5) * 0.6;
  float life = fract(t * (0.04 + 0.05 * r.y) + r.x * 7.0);
  float rad = (0.10 + 0.20 * r.y) * smoothstep(0.0, 0.08, life) * (1.0 - smoothstep(0.7, 1.0, life));
  vec2 d = (f - p) * vec2(1.0, 1.15); // a little flat at the bottom
  float l = length(d);
  float m = smoothstep(rad, rad * 0.75, l);
  return vec3(d / max(rad, 1e-3) * m, m);
}

// Sliding drops in columns. Returns normal (xy), cover (z), trail (w).
vec4 slideDrops(vec2 q, float scale, float t) {
  vec2 cell = vec2(1.0, 5.0); // tall cells
  vec2 g = q * scale / cell;
  float col = floor(g.x);
  float rc = h21(vec2(col, 7.7));
  g.y += rc * 13.0;
  vec2 id = floor(g);
  vec2 f = fract(g) - 0.5;
  vec2 r = h22(id + vec2(0.0, col));
  if (r.x > uDrops * uRain * 0.8) return vec4(0.0);
  // the drop sticks, then slides: a jerky fall
  float ph = t * uSlide * (0.10 + 0.25 * r.y) + r.x * 6.28;
  float y = fract(ph) - 0.5; // q.y grows downward, so the drop falls
  y += 0.05 * sin(ph * 6.28 * 3.0) * fract(ph);
  float x = (r.y - 0.5) * 0.5 + 0.06 * sin(f.y * 9.0 + r.x * 10.0); // the trail wanders
  vec2 d = (f - vec2(x, y)) * cell * vec2(1.0, 1.0);
  float rad = 0.16 + 0.10 * r.y;
  float m = smoothstep(rad, rad * 0.7, length(d * vec2(1.0, 0.8)));
  vec2 n = d / rad * m;
  // trail above the drop: clear glass, with tiny drops left behind
  float above = y - f.y; // > 0 above the drop
  float trail = smoothstep(0.08, 0.0, abs(f.x - x)) * smoothstep(0.0, 0.05, above) * (1.0 - smoothstep(0.0, 0.9, above));
  vec2 td = vec2(f.x - x, fract(above * 10.0 * cell.y / 5.0 * 2.0) - 0.5) * vec2(10.0, 1.0) / 10.0;
  float tm = smoothstep(0.045, 0.02, length(td * vec2(1.0, 2.0))) * trail * step(0.12, above);
  n += td / 0.04 * tm;
  return vec4(n, max(m, tm), trail);
}

float streaks(vec2 q, float t, float scale, float speed) {
  q.x += q.y * uSlant;
  vec2 p = vec2(q.x * scale, q.y * scale * 0.04 - t * speed); // falls down
  float id = floor(p.x);
  float r = h21(vec2(id, 1.3));
  float y = fract(p.y + r * 17.0);
  float w = abs(fract(p.x) - 0.5);
  return smoothstep(0.08, 0.0, w) * smoothstep(0.0, 0.08, y) * smoothstep(0.35, 0.1, y) * step(r, 0.55);
}

// One layer of snow flakes. Flakes fall, sway, and drift with the wind.
float snowLayer(vec2 q, float t, float scale, float speed, float size, float dens) {
  q.x += q.y * uSlant * 2.0 + t * uSlant * 0.3;
  float col = floor(q.x * scale);
  float cs = h21(vec2(col, scale)); // each column falls at its own speed
  vec2 p = vec2(q.x * scale, q.y * scale - t * speed * (0.6 + 0.8 * cs) + cs * 37.0);
  vec2 id = floor(p);
  vec2 r = h22(id + 11.0);
  // each flake fades in as the amount grows past its own threshold
  float show = clamp((dens - r.y) / 0.15, 0.0, 1.0);
  if (show <= 0.0) return 0.0;
  float r3 = h21(id + 5.7);
  vec2 c = 0.5 + (r - 0.5) * 0.8 + vec2(sin(t * (0.6 + 1.4 * r.x) + r3 * 6.28) * (0.08 + 0.2 * r3), 0.0);
  float sz = size * (0.45 + 1.1 * r3);
  float d = length(fract(p) - c);
  return smoothstep(sz, sz * 0.25, d) * (0.55 + 0.45 * r.x) * show;
}

// Tiny mist drops in a grid: slope (xy, glass units, y down) and height (z).
// dens is the share of cells that hold a drop.
vec3 mist(vec2 q, float scale, float seed, float dens) {
  vec2 g = q * scale + seed;
  vec2 id = floor(g);
  vec2 f = fract(g) - 0.5;
  vec2 r = h22(id + seed);
  if (r.x > dens) return vec3(0.0);
  vec2 p = (h22(id + seed + 4.1) - 0.5) * 0.6;
  float rad = 0.10 + 0.22 * r.y;
  vec2 d = (f - p) / rad;
  float k = 1.0 - dot(d, d);
  if (k <= 0.0) return vec3(0.0);
  return vec3(d, sqrt(k) * (0.18 + 0.12 * r.y));
}

void main() {
  vec2 uv = vUv;
  if (uRain <= 0.001 && uSnow <= 0.001) { o = texture(uTex, uv); return; }
  vec2 q = vec2(uv.x * uRes.x / uRes.y, 1.0 - uv.y); // y down, square units
  float t = uTime;
  vec3 col;
  float fog;

  if (uUseMap > 0.5) {
    // Drops from the simulation: a height field. The slope gives the normal,
    // so drops that touch join into one smooth shape.
    vec2 px = 1.5 / uRes;
    float h = texture(uDropMap, uv).r;
    vec2 g = vec2(texture(uDropMap, uv + vec2(px.x, 0.0)).r - texture(uDropMap, uv - vec2(px.x, 0.0)).r,
                  texture(uDropMap, uv + vec2(0.0, px.y)).r - texture(uDropMap, uv - vec2(0.0, px.y)).r);
    float wipe = texture(uWipe, uv).r;
    // the mist of tiny drops; a running drop wipes it away, and it forms again
    float md = uRain * uDrops * (1.0 - wipe);
    vec3 m1 = mist(q, 110.0 / uDropSize, 0.0, md);
    vec3 m2 = mist(q, 65.0 / uDropSize, 7.3, md * 0.7);
    vec3 m = m1.z > m2.z ? m1 : m2;
    if (m.z > h) { h = m.z; g = vec2(m.x, -m.y) * m.z * 0.5; }
    float cover = smoothstep(0.02, 0.08, h);
    // The scene behind the glass is out of focus. A drop is a small lens: it
    // shows the scene sharp and upside down.
    fog = uFog * uRain * (1.0 - wipe * 0.7) * (1.0 - cover);
    vec3 bg = textureLod(uTex, uv, 1.4 + uFog * uRain * 2.5 * (1.0 - wipe * 0.6)).rgb;
    vec3 lens = textureLod(uTex, uv - g * 0.9 * uRefract, 0.3).rgb;
    col = mix(bg, lens, cover);
    // a dark rim where the drop is steep, a highlight, and a soft shadow under it
    float slope = length(g);
    col *= 1.0 - 0.3 * smoothstep(0.1, 0.35, slope) * cover;
    vec3 nrm = normalize(vec3(-g * 5.0, 1.0));
    float spec = pow(max(dot(nrm, normalize(vec3(-0.3, 0.5, 1.0))), 0.0), 80.0);
    col += vec3(1.0) * spec * cover * 0.9;
    float above = texture(uDropMap, uv + vec2(0.0, 3.0 * px.y)).r;
    col *= 1.0 - 0.12 * smoothstep(0.05, 0.25, above) * (1.0 - cover);
  } else {
    float s = 14.0 / uDropSize;
    vec3 a = stillDrops(q, s, t);
    vec3 b = stillDrops(q + 0.37, s * 1.9, t + 3.0);
    vec4 c = slideDrops(q, s * 0.55, t);
    vec2 n = a.xy + b.xy * 0.7 + c.xy;
    float cover = clamp(max(max(a.z, b.z), c.z), 0.0, 1.0);
    fog = uFog * uRain * (1.0 - clamp(c.w * 1.5 + cover, 0.0, 1.0));
    vec2 off = vec2(n.x, -n.y) * uRefract * 0.025 * cover;
    col = textureLod(uTex, uv - off, mix(fog * 4.0, 0.0, cover)).rgb;
    col *= 1.0 - 0.18 * smoothstep(0.7, 1.0, length(n)) * cover;
    col += vec3(1.0) * smoothstep(0.55, 0.9, dot(normalize(n + 1e-4), vec2(-0.6, -0.8))) * smoothstep(0.4, 0.8, length(n)) * cover * 0.35;
  }

  // falling rain behind the glass, two depths
  float st = streaks(q, t, 160.0, 2.2) * 0.6 + streaks(q + 0.5, t, 90.0, 1.6);
  col += vec3(0.75, 0.8, 0.85) * st * uStreaks * uRain * 0.22;
  // the fog is a little bright and grey
  col = mix(col, vec3(dot(col, vec3(0.3, 0.59, 0.11))) * 1.05 + 0.03, fog * 0.35);
  if (uSnow > 0.001) { // far, middle and near flakes
    float f = snowLayer(q, t, 38.0, 1.1, 0.10, uSnow) * 0.55
            + snowLayer(q + 0.31, t, 20.0, 1.3, 0.12, uSnow * 0.8) * 0.8
            + snowLayer(q + 0.67, t, 9.0, 1.2, 0.16, uSnow * 0.5);
    col = mix(col, vec3(0.94, 0.96, 1.0) * uSnowLight, clamp(f, 0.0, 1.0) * 0.9);
  }
  o = vec4(col, 1.0);
}
