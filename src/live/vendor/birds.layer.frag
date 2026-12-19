// Generated from win-tc d5df6fa325 (wallpaper/clouds/layers/32-birds.frag) by scripts/sync-win-tc.mjs. Do not edit by hand.
// blend: over
// gate: uBirdChance uEvtT0
// Birds for the live wallpaper GL back end. GLSL ES 1.00 (GLES2).
// A seeded schedule from uTime alone: in each slot of uBirdEvery seconds, one flock may cross
// the view (chance uBirdChance). The seed of the slot picks the kind (swallows, gulls, geese),
// the size, the side it comes from, the height, and the distance. The same flocks as
// ../go/cmd/clouds-gl/birds.go, drawn flat in screen space, at most 32 birds a flock.
// Each bird is two bent wings, drawn by the distance to four line segments. A box around the
// flock skips all other pixels, so the layer costs almost nothing when no flock is in view.
// The birds fade out when the scene rests (uRun). They still fly under an overcast sky.
// A flock on request: the host sets uEvtT0 to the uTime of the start, and may set uEvtKind
// (0 swallows, 1 gulls, 2 geese), uEvtSize (0 small, 1 medium, 2 large), and uEvtFrom (1 from
// the west, -1 from the east). -1 or 0 means the seed picks. That flock flies in place of the
// flock of the schedule.
//
// uniform float uBirdEvery = 150.0;
// uniform float uBirdChance = 0.75;
// uniform float uBirdCross = 45.0;
// uniform float uBirdSize = 1.0;
// uniform float uEvtT0 = -1.0;
// uniform float uEvtKind = -1.0;
// uniform float uEvtSize = -1.0;
// uniform float uEvtFrom = 0.0;

float bHash(float n) { return fract(sin(n * 12.9898 + 4.1414) * 43758.5453); }

// Distance from p to the segment a-b.
float bSeg(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h);
}

vec4 layer(vec2 uv) {
  float slot = floor(uTime / uBirdEvery);
  float age = uTime - slot * uBirdEvery;
  float s = slot * 7.31 + 1.7;
  bool asked = uEvtT0 >= 0.0 && uTime >= uEvtT0 && uTime - uEvtT0 <= uBirdCross;
  if (asked) {
    age = uTime - uEvtT0;
    s = fract(uEvtT0 * 0.1373) * 977.0 + 3.3;
  } else if (bHash(s) > uBirdChance || age > uBirdCross) {
    return vec4(0.0);
  }

  // kind 0 swallows, 1 gulls, 2 geese
  float kind = floor(bHash(s + 1.0) * 3.0);
  float sz = floor(bHash(s + 2.0) * 3.0); // small, medium, large
  if (asked && uEvtKind >= 0.0) kind = uEvtKind;
  if (asked && uEvtSize >= 0.0) sz = uEvtSize;
  float n = kind == 0.0 ? (sz == 0.0 ? 9.0 : (sz == 1.0 ? 20.0 : 32.0))
          : kind == 1.0 ? (sz == 0.0 ? 5.0 : (sz == 1.0 ? 14.0 : 28.0))
          : (sz == 0.0 ? 7.0 : (sz == 1.0 ? 15.0 : 29.0));
  vec3 col = kind == 0.0 ? vec3(0.13, 0.15, 0.22) : (kind == 1.0 ? vec3(0.86, 0.87, 0.89) : vec3(0.42, 0.38, 0.32));
  float rate = kind == 0.0 ? 7.0 : (kind == 1.0 ? 2.6 : 3.2);   // wing beats a second
  float glide = kind == 1.0 ? 0.55 : 0.0;

  // The size of a bird and of the flock, in pixels. Near flocks are larger.
  float near = 0.7 + 0.6 * bHash(s + 3.0);
  float span = uRes.y * uBirdSize * near * (kind == 0.0 ? 0.011 : (kind == 1.0 ? 0.022 : 0.026));
  float rad = span * (1.3 + 1.1 * pow(n, 0.333));
  if (kind == 2.0) rad = span * (2.0 + 0.9 * sqrt(n));

  // The path: across the view, high in the sky, a slow climb or fall.
  float dir = bHash(s + 4.0) < 0.5 ? 1.0 : -1.0;
  if (asked && uEvtFrom != 0.0) dir = uEvtFrom;
  float p = age / uBirdCross;
  float margin = rad + span;
  float cx = mix(-margin, uRes.x + margin, dir > 0.0 ? p : 1.0 - p);
  float cy = uRes.y * (0.12 + 0.3 * bHash(s + 5.0)) + uRes.y * 0.05 * (bHash(s + 6.0) - 0.5) * p;
  vec2 c = vec2(cx, cy);

  vec2 px = uv * uRes;
  vec2 d0 = px - c;
  if (abs(d0.x) > rad + span || abs(d0.y) > rad * 0.6 + span) return vec4(0.0);

  float fade = clamp(uRun, 0.0, 1.0);
  float th = max(0.9, span * 0.07); // half the wing thickness
  float cover = 0.0;
  for (int i = 0; i < 32; i++) {
    float fi = float(i);
    if (fi >= n) break;
    float h1 = bHash(s * 3.1 + fi * 1.37), h2 = bHash(s * 5.3 + fi * 2.11), h3 = bHash(s + fi * 0.73);
    vec2 o;
    if (kind == 2.0) {
      // geese: a V that points the way they fly; a large skein has two Vs
      float j = mod(fi, 15.0), g = floor(fi / 15.0);
      float rank = floor((j + 1.0) / 2.0), side = mod(j, 2.0) < 0.5 ? 1.0 : -1.0;
      o = vec2(-dir * (rank * 0.9 + g * 2.5) * span, side * rank * 0.45 * span + g * 1.6 * span);
      o.y += 0.08 * span * sin(age * 1.1 + h1 * 6.28);
    } else {
      // a loose cloud that wanders; swallows swirl more
      float a = h1 * 6.2832, r = sqrt(h2) * rad;
      o = vec2(cos(a) * r, sin(a) * r * 0.5);
      float q = (kind == 0.0 ? 0.3 : 0.18) * rad;
      o += q * vec2(sin(age * 0.7 * (0.6 + h3) + h1 * 6.28), 0.5 * sin(age * 0.9 * (0.6 + h3) + h2 * 6.28));
    }
    vec2 b = c + o;
    vec2 q2 = px - b;
    if (abs(q2.x) > span * 0.6 || abs(q2.y) > span * 0.6) continue;
    // the flap: wing tips up and down; gulls glide, then beat a few times
    float amp = 1.0;
    if (glide > 0.0) amp = clamp((sin(age * 0.6 + h1 * 6.28) - glide + 0.5) * 3.0, 0.0, 1.0);
    float ph = h2 * 6.2832 + age * rate * (0.85 + 0.3 * h3) * 6.2832;
    float lift = sin(ph) * amp;
    float w = span * 0.5;
    vec2 elbow = vec2(w * 0.45, -w * (0.12 + 0.25 * lift));
    vec2 tip = vec2(w, w * (0.1 - 0.55 * lift));
    float dd = min(min(bSeg(q2, vec2(0.0), elbow), bSeg(q2, elbow, tip)),
                   min(bSeg(q2, vec2(0.0), elbow * vec2(-1.0, 1.0)), bSeg(q2, elbow * vec2(-1.0, 1.0), tip * vec2(-1.0, 1.0))));
    // the body: a short dash along the way they fly
    dd = min(dd, bSeg(q2, vec2(-dir * w * 0.25, 0.0), vec2(dir * w * 0.2, 0.0)) - th * 0.4);
    cover = max(cover, clamp(th + 0.5 - dd, 0.0, 1.0));
  }
  float a = cover * fade;
  return vec4(col * a, a);
}
