#version 300 es
// Generated from win-tc c46cc21067 (wallpaper/clouds/shaders/clouds.frag) by scripts/sync-win-tc.mjs. Do not edit by hand.
// greyOS live wallpaper: clouds over a hill and the greyOS flag.
// GLSL ES 3.00, so the same file runs in WebGL2 (clouds.html), in the Go demo
// (GLES 3 through GLFW) and on the Gemini (panfrost, Mali-T880, GLES 3.1).
precision highp float;
in vec2 vUv;
out vec4 o;

uniform sampler2D uNoise, uGround, uMask;
uniform vec2 uRes;
// clouds
uniform float uCov, uSoft, uDens, uDetail, uScale, uAlt, uHaze;
uniform vec2 uWind, uChurn;
// camera
uniform float uFov, uHorizon, uHeading, uEye;
// light
uniform vec3 uSun, uCloudCol, uShadeCol, uSunCol;
uniform float uBright, uSilver, uShadow, uDarken, uDelight, uGod;
// layer 2 (cirrus)
uniform float uL2On, uL2Alt, uL2Scale, uL2Cov, uL2Op, uL2Stretch;
uniform vec2 uL2Wind, uWindDir;
// flag: 12 stripes, already faded between palettes on the CPU (the greeter
// schedule). Looks: 0 banded, 1 smooth, 2 ribbons. uLookM fades uLookFrom to uLook.
uniform float uFlagStr, uFlagDim, uSkyMode, uT, uEdgeAA;
uniform int uLook, uLookFrom;
uniform float uLookM;
uniform vec3 uPal[12];
// time of day: multiplies the ground and the flag sky (1, 1, 1 is noon)
uniform vec3 uGroundTint, uSkyTint;
uniform float uBlue; // site: 0 = the flag sky, 1 = a plain blue sky
// thunder: flash strength (0 = none) and where it is, in 0..1 screen units
uniform float uFlash;
uniform vec2 uFlashPos;
// snow on the ground, 0 none .. 1 full cover. It settles and melts on the CPU.
uniform float uSnowCover;

const vec3 BG = vec3(11.0, 14.0, 19.0) / 255.0;

// Ray for a screen point. x right, y down, in pixels. World: x east, y north, z up.
vec3 ray(vec2 px) {
  float t = tan(radians(uFov) * 0.5);
  float nx = (2.0 * px.x - uRes.x) / uRes.y * t;
  float ny = (1.0 - 2.0 * px.y / uRes.y) * t;
  float p = atan((2.0 * uHorizon - 1.0) * t);
  float cy = cos(p), sy = sin(p);
  float x = nx, y = cy - sy * ny, z = sy + cy * ny;
  float h = radians(uHeading);
  return normalize(vec3(x * cos(h) + y * sin(h), -x * sin(h) + y * cos(h), z));
}

// Base field: two channels that move in opposite directions (churn). The
// clouds change shape in place, with no net drift.
float baseN(vec2 q) {
  float a = texture(uNoise, q + uChurn).r;
  float b = texture(uNoise, q - vec2(uChurn.y, -uChurn.x)).g;
  return 0.5 + (a + b - 1.0) * 0.707;
}
float dens(vec2 q, float det, float fl) {
  float n = baseN(q) + uDetail * (texture(uNoise, q * 3.1 + uChurn * 2.0).r - 0.5) * det;
  n = 0.5 + (n - 0.5) * fl;
  float thr = 1.0 - uCov;
  return smoothstep(thr - uSoft, thr + uSoft, n);
}
float cirrus(vec2 pkm) {
  float al = dot(pkm, uWindDir), ac = dot(pkm, vec2(-uWindDir.y, uWindDir.x));
  vec2 q = vec2(al / (uL2Scale * uL2Stretch) - uL2Wind.x, ac / uL2Scale);
  float n = texture(uNoise, q + 0.37).g;
  float thr = 1.0 - uL2Cov;
  return smoothstep(thr - 0.12, thr + 0.12, n);
}

vec4 cloud(vec3 d) {
  float s = max(d.z, 0.035);
  vec2 P = d.xy / s * uAlt;
  float dist = uAlt / s;
  vec2 q = P / uScale - uWind;
  float det = smoothstep(0.035, 0.16, d.z);
  float fl = mix(0.35, 1.0, smoothstep(0.0, 0.10, d.z));
  float dd = dens(q, det, fl);
  float path = sqrt(min(1.0 / s, 8.0));
  float a = 1.0 - exp(-uDens * dd * path * 1.5);
  a *= mix(1.0, exp(-dist / 40.0), uHaze);
  vec2 sh = normalize(uSun.xy + 1e-5);
  float ds = dens(q + sh * 0.6 / uScale, 0.0, fl);
  float light = clamp(1.1 - 0.85 * ds, 0.2, 1.0) * (1.0 - 0.25 * dd);
  vec3 c = mix(uShadeCol, uCloudCol, light) * uBright * (1.0 - uDarken * dd);
  c += uSunCol * uSilver * pow(max(dot(d, uSun), 0.0), 6.0) * (1.0 - dd) * 0.6;
  return vec4(c, a);
}
float alphaOnly(vec3 d) {
  float s = max(d.z, 0.035);
  vec2 q = d.xy / s * uAlt / uScale - uWind;
  float dd = dens(q, 0.0, mix(0.35, 1.0, smoothstep(0.0, 0.10, d.z)));
  return 1.0 - exp(-uDens * dd * sqrt(min(1.0 / s, 8.0)) * 1.5);
}

vec3 shade(vec3 c, float k) { return clamp(BG + (c - BG) * k, 0.0, 1.0) * uFlagDim; }

// The flag in one look. Same wave and fold as the greeter (flag.rs).
vec3 flagLook(vec2 px, int look) {
  float h = uRes.y, u = px.x / uRes.x;
  if (look == 2) { // ribbons: 8 bands, each from its edge down
    float k = h / 450.0;
    vec3 c = BG * uFlagDim;
    for (int i = 0; i < 8; i++) {
      float fi = float(i);
      float y = h * (0.08 + 0.11 * fi) + (14.0 * sin(5.0 * u - uT * 0.8 + fi * 0.7) + 8.0 * sin(11.0 * u - uT * 1.3 + fi * 1.3)) * k;
      float cov = uEdgeAA > 0.5 ? clamp(px.y - y + 0.5, 0.0, 1.0) : step(y, px.y);
      c = mix(c, shade(uPal[i * 12 / 8], uFlagStr), cov);
    }
    return c;
  }
  float a1 = 6.9 * u - uT * 1.2, a2 = 14.4 * u - uT * 1.9 + 1.0;
  float shift = (sin(a1) + 0.5 * sin(a2)) * h * 0.1;
  float fold = (6.9 * cos(a1) + 7.2 * cos(a2)) * 0.012;
  float top = shift - h * 0.15;
  float p = (px.y - top) * 12.0 / (h * 1.3); // stripe position
  float k = uFlagStr * (1.0 + fold);
  if (look == 1) { // smooth: blend between stripe centres
    float q = clamp(p - 0.5, 0.0, 11.0);
    int i0 = int(floor(q));
    int i1 = min(i0 + 1, 11);
    return shade(mix(uPal[i0], uPal[i1], q - float(i0)), k);
  }
  int i = int(clamp(floor(p), 0.0, 11.0));
  vec3 c = shade(uPal[i], k);
  if (uEdgeAA > 0.5 && i > 0) { // soften the edge over one pixel
    float px1 = 12.0 / (h * 1.3);
    float f = (p - floor(p)) / px1;
    if (f < 1.0 && p < 12.0) c = mix(shade(uPal[i - 1], k), c, f);
  }
  return c;
}

void main() {
  vec2 px = vec2(vUv.x * uRes.x, (1.0 - vUv.y) * uRes.y);
  vec2 uv = vec2(vUv.x, 1.0 - vUv.y);
  float m = texture(uMask, uv).r;
  vec3 pic = texture(uGround, uv).rgb;
  vec3 d = ray(px);

  // Sky: flag (or the picture sky), then layer 2, then layer 1.
  vec3 fl = flagLook(px, uLook);
  if (uLookM < 1.0 && uLookFrom != uLook) fl = mix(flagLook(px, uLookFrom), fl, uLookM);
  // site: a plain blue sky, pale at the horizon and deeper overhead
  fl = mix(fl, mix(vec3(0.72, 0.86, 0.97), vec3(0.10, 0.38, 0.84), pow(clamp(d.z * 1.7, 0.0, 1.0), 0.55)), uBlue);
  vec3 sky = mix(fl, pic, uSkyMode) * uSkyTint;
  if (uL2On > 0.5) {
    float s = max(d.z, 0.035);
    float a2 = uL2Op * cirrus(d.xy / s * uL2Alt) * mix(1.0, exp(-uL2Alt / s / 60.0), uHaze) * smoothstep(0.0, 0.06, d.z);
    sky = mix(sky, uCloudCol * uBright * (1.0 - uDarken), a2);
  }
  vec4 c = cloud(d);
  // Lightning lights the clouds from inside: most near the strike, some everywhere.
  float fl2 = 0.0;
  if (uFlash > 0.0) {
    float r = length((px - uFlashPos * uRes) / uRes.y);
    fl2 = uFlash * (0.45 + 0.55 * exp(-r * r / 0.18));
    c.rgb += vec3(0.8, 0.85, 1.0) * fl2 * (0.15 + 0.6 * c.a);
    sky += vec3(0.7, 0.75, 0.9) * fl2 * 0.12;
  }
  sky = mix(sky, c.rgb, c.a);

  // God rays: march toward the sun on the screen and count clear sky.
  if (uGod > 0.0) {
    float hd = radians(uHeading);
    vec3 sc = vec3(uSun.x * cos(hd) - uSun.y * sin(hd), uSun.x * sin(hd) + uSun.y * cos(hd), uSun.z);
    float t = tan(radians(uFov) * 0.5), p = atan((2.0 * uHorizon - 1.0) * t);
    float yf = cos(p) * sc.y + sin(p) * sc.z, zf = -sin(p) * sc.y + cos(p) * sc.z;
    if (yf > 0.05) {
      vec2 sp = vec2((sc.x / yf / t * uRes.y + uRes.x) * 0.5, (1.0 - zf / yf / t) * uRes.y * 0.5);
      float acc = 0.0, wsum = 0.0;
      for (int k = 0; k < 20; k++) {
        float f = (float(k) + 0.5) / 20.0;
        vec2 sp2 = mix(px, sp, f);
        float mm = texture(uMask, sp2 / uRes).r;
        float clear = mm * (1.0 - alphaOnly(ray(sp2)));
        float wgt = 1.0 - f * 0.5;
        acc += clear * wgt;
        wsum += wgt;
      }
      float rays = acc / wsum * exp(-length(px - sp) / uRes.y * 1.6);
      sky += uSunCol * rays * uGod * 0.6;
      pic += uSunCol * rays * uGod * 0.25;
    }
  }

  // Ground: take out the baked sun (de-light), then the cloud shadow.
  vec3 low = textureLod(uGround, uv, 5.0).rgb;
  float ll = dot(low, vec3(0.3, 0.59, 0.11)) + 0.02;
  vec3 g = pic * mix(1.0, 0.42 / ll, uDelight);
  // The hill rises above the horizon row. Move the ground depth down, so each
  // row of the hill still has its own distance (no vertical stripes).
  float dz = min(d.z - 0.2, -0.02);
  vec2 G = d.xy / -dz * uEye;
  vec2 C = G + uSun.xy / uSun.z * (uAlt + uEye);
  float gd = dens(C / uScale - uWind, 1.0, 1.0);
  float lit = 1.0 - uShadow * (1.0 - exp(-uDens * gd * 1.5));
  if (uL2On > 0.5) lit *= 1.0 - uShadow * 0.3 * uL2Op * cirrus(G + uSun.xy / uSun.z * (uL2Alt + uEye));
  lit *= 1.0 - 0.5 * uDarken;
  if (uSnowCover > 0.0) {
    // Patches: bright (sunlit) parts of the photo melt first, then the noise
    // breaks the edge into patches. Grass shows through thin snow.
    // Rotated layers at odd scales, with a warp, so the pattern never lines up.
    float lum = dot(pic, vec3(0.3, 0.59, 0.11));
    vec2 w = vec2(texture(uNoise, G * 3.7 + 0.21).g, texture(uNoise, G * 3.7 + 0.63).r) - 0.5;
    vec2 q1 = mat2(0.80, -0.60, 0.60, 0.80) * (G * 11.3) + w * 1.7;
    vec2 q2 = mat2(0.28, 0.96, -0.96, 0.28) * (G * 37.9) + w * 3.1;
    float nm = texture(uNoise, q1).r * 0.5 + texture(uNoise, q2).g * 0.25 + lum * 0.8;
    float k = uSnowCover * 1.7 - 0.2;
    float sm = 1.0 - smoothstep(k - 0.1, k + 0.1, nm);
    // keep the shape of the hill: light it with the blurred photo
    float shapeL = smoothstep(0.08, 0.45, ll);
    vec3 snow = vec3(0.9, 0.93, 0.98) * mix(0.72, 1.08, shapeL) * (0.92 + 0.08 * texture(uNoise, q2 * 4.3).r);
    g = mix(g, snow, sm);
  }
  g *= lit * uGroundTint;
  g += g * uFlash * 0.7; // the hill lights up in the flash

  o = vec4(mix(g, sky, m), 1.0);
}
