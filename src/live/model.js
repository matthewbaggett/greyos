// The scene model of the live background. It follows the Go demo of the Win-TC live wallpaper
// (wallpaper/clouds/go/cmd/clouds-gl/main.go): the same parameters with the same defaults, the
// same weather keys, the same fade between them, and the same wind, churn, snow, and thunder code.
// The numbers come from vendor/params.json, which scripts/sync-win-tc.mjs makes from the Go source.
// The code here only does what the Go program does with them.
import data from "./vendor/params.json";

const clone = v => (Array.isArray(v) ? v.slice() : v);
export const ease = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
const wrap = v => v - Math.floor(v);

// The values that a weather key may change. The others (view, cost, snow cover) stay as they are.
const VALUES = [...Object.keys(data.params),
  ...["godrays", "delight", "skyMode", "thunder", "snowAmt", "snowLink", "settle", "melt", "rainAmt", "rainLink",
    "drops", "dropSize", "slideSp", "fogAmt", "streakAmt", "refract", "groundTint", "skyTint"]];

function defaults() {
  const d = {};
  for (const k in data.params) d[k] = clone(data.params[k]);
  for (const k in data.app) d[k] = clone(data.app[k]);
  d.groundTint = [1, 1, 1]; d.skyTint = [1, 1, 1];
  return d;
}

// The weather keys, with the names of the buttons of the Go demo.
// The tour of the Go demo (tour.go): every key holds 5 s and fades 3 s into the next one. The keys are
// numbered as in tourKeys. The compare tool of the site (?debug) uses this to draw the same frame as the Go demo.
export const TOUR_HOLD = data.tourHold, TOUR_FADE = 3.0, TOUR_KEYS = data.tour.length;

export const KEYS = [
  { id: "morning", label: "Morning", tour: 0 },
  { id: "noon", label: "Noon", tour: 1 },
  { id: "cumulus", label: "Cumulus", tour: 2 },
  { id: "cirrus", label: "Cirrus", tour: 4 },
  { id: "evening", label: "Evening", tour: 5 },
  { id: "dusk", label: "Dusk", tour: 6 },
  { id: "overcast", label: "Overcast", tour: 7 },
  { id: "rain", label: "Rain", tour: 8 },
  { id: "snow", label: "Snow", tour: 9 },
  { id: "thaw", label: "Thaw", tour: 10 },
  { id: "clear", label: "Clear", tour: 11 },
];

export class Model {
  constructor() {
    this.s = defaults();       // the values now
    this.t = 0;                // seconds
    this.windU = 0; this.windV = 0; this.wind2 = 0; this.churn = 0;
    this.snowCover = 0;
    this.ovTarget = this.s.Overcast;
    this.fade = null;
    this.locked = false;
    this.weatherSec = data.app.weatherSec;
    this.key = null;
    this.palette = 0; this.palFrom = 0; this.palM = 1; this.look = 0; this.lookFrom = 0; this.lookM = 1;
    this.flagT = 0;
  }
  // Go to a weather key: a smooth change from the values now to the values of the key.
  go(id) {
    const k = KEYS.find(x => x.id === id), tour = data.tour[k.tour];
    const to = defaults();
    Object.assign(to, JSON.parse(JSON.stringify(tour.set)));
    const from = {};
    for (const n of VALUES) from[n] = clone(this.s[n]);
    this.fade = { from, to, t: 0, dur: this.weatherSec };
    this.key = id;
    return to;
  }
  // Run the tour from 0 to tour time t in steps of dt (the Go demo records with 1/30 s) and leave the model as it is then.
  tourTo(t, dt = 1 / 30) {
    const snaps = data.tour.map(k => { const d = defaults(); Object.assign(d, JSON.parse(JSON.stringify(k.set))); return d; });
    const n = snaps.length, span = TOUR_HOLD + TOUR_FADE;
    Object.assign(this, new Model());
    let tt = 0;
    const apply = () => {
      const k = Math.floor(tt / span) % n, local = tt - Math.floor(tt / span) * span, next = (k + 1) % n;
      const m = local > TOUR_HOLD ? ease((local - TOUR_HOLD) / TOUR_FADE) : 0;
      for (const v of VALUES) {
        const a = snaps[k][v], b = snaps[next][v];
        if (Array.isArray(a)) for (let i = 0; i < a.length; i++) this.s[v][i] = a[i] + (b[i] - a[i]) * m;
        else this.s[v] = a + (b - a) * m;
      }
      this.ovTarget = this.s.Overcast;
      this.palette = data.tour[m === 0 ? k : next].pal; this.palFrom = data.tour[k].pal; this.palM = m === 0 ? 1 : m * 1.0001;
      this.look = data.tour[m === 0 ? k : next].look; this.lookFrom = data.tour[k].look; this.lookM = m === 0 ? 1 : m;
    };
    apply();
    while (tt < t - 1e-9) { this.autoFlag = true; this.stepScene(dt); tt += dt; apply(); }
  }
  // Go to a weather key at once.
  jump(id) { this.go(id); this.fade.t = this.fade.dur = 1; this.step(0); }
  // Lock the screen: the sky goes overcast and churns in place. Unlock: it goes back to the key.
  lock(on) {
    this.locked = on;
    this.ovTarget = on ? 1 : (this.fade ? this.fade.to.Overcast : this.targetOf(this.key || "noon").Overcast);
  }
  // The values that a key will reach (for the controls).
  targetOf(id) { const to = defaults(); Object.assign(to, JSON.parse(JSON.stringify(data.tour[KEYS.find(x => x.id === id).tour].set))); return to; }

  stepScene(dt) { this.step(dt); }
  step(dt) {
    const s = this.s;
    const f = this.fade;
    if (f) {
      f.t += dt;
      const m = ease(f.t / f.dur);
      for (const n of VALUES) {
        if (n === "Overcast" && this.locked) continue;
        const a = f.from[n], b = f.to[n];
        if (Array.isArray(b)) for (let i = 0; i < b.length; i++) s[n][i] = a[i] + (b[i] - a[i]) * m;
        else if (typeof b === "number") s[n] = a + (b - a) * m;
      }
      if (!this.locked) this.ovTarget = s.Overcast;
      if (f.t >= f.dur) this.fade = null;
    }
    if (s.Overcast !== this.ovTarget) {
      s.Overcast = this.ovTarget > s.Overcast
        ? Math.min(this.ovTarget, s.Overcast + dt / data.app.idleRamp)
        : Math.max(this.ovTarget, s.Overcast - dt / data.app.backRamp);
    }
    const e = this.effective();
    const wd = s.WindDir * Math.PI / 180;
    const km = e.WindSpeed * s.TimeScale * dt / 1000;
    this.windU = wrap(this.windU + Math.sin(wd) * km / s.Scale);
    this.windV = wrap(this.windV + Math.cos(wd) * km / s.Scale);
    this.wind2 = wrap(this.wind2 + km * s.L2Speed / (s.L2Scale * s.L2Stretch));
    this.churn = wrap(this.churn + e.Churn * s.ChurnRate * s.TimeScale / 25 * dt);
    this.t += dt;
    // snow settles while it falls and melts when it stops
    const sn = this.snowNow();
    if (sn > 0.05) this.snowCover += dt * s.settle * sn;
    else this.snowCover -= dt * s.melt * (1 - 0.7 * s.Overcast);
    this.snowCover = Math.max(0, Math.min(1, this.snowCover));
    if (this.autoFlag) return;
    // the flag: the palette changes every 23 s and the look every 14 s, with a 5 s fade (flag schedule of the greeter)
    this.flagT += dt;
    const P = data.palettes.length;
    const pr = Math.floor(this.flagT / 23), pf = this.flagT - pr * 23;
    this.palette = pr % P; this.palFrom = (pr + P - 1) % P; this.palM = Math.min(1, pf / 5);
    const lr = Math.floor(this.flagT / 14), lf = this.flagT - lr * 14;
    this.look = lr % 3; this.lookFrom = (lr + 2) % 3; this.lookM = Math.min(1, lf / 5);
  }

  // Effective values at the overcast level (Params.Effective in params.go).
  effective() {
    const p = this.s, w = p.Overcast;
    return {
      Coverage: p.Coverage + (p.OvCoverage - p.Coverage) * w, Density: p.Density * (1 + p.OvDensity * w),
      WindSpeed: p.WindSpeed * (1 + (p.OvWind - 1) * w), Churn: p.Churn + (1 - p.Churn) * w,
      Darken: p.OvDarken * w, FlagDim: 1 - 0.3 * w,
    };
  }
  rain() { const s = this.s; return s.rainAmt * (1 + (ease((s.Overcast - 0.5) / 0.5) - 1) * Math.min(1, Math.max(0, s.rainLink))); }
  snowNow() { const s = this.s; return s.snowAmt * (1 + (ease((s.Overcast - 0.5) / 0.5) - 1) * Math.min(1, Math.max(0, s.snowLink))); }
  sun() {
    const az = this.s.SunAz * Math.PI / 180, el = this.s.SunEl * Math.PI / 180;
    return [Math.sin(az) * Math.cos(el), Math.cos(az) * Math.cos(el), Math.sin(el)];
  }

  // Thunder: strikes fall in 6 s slots (thunderAt in main.go). A strike has up to three quick pulses.
  // The site keeps only the first pulse and caps the peak, so the page never flashes (see FLASH_PEAK in app.js).
  thunder() {
    const amount = this.s.thunder * ease((this.rain() - 0.3) / 0.5);
    if (amount <= 0) return [0, 0, 0];
    const t = this.t, slot = Math.floor(t / 6);
    const h = k => { const v = Math.sin(slot * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); };
    if (h(1) > amount * 0.8) return [0, 0, 0];
    // Site limits: a soft rise (0.08 s) and a slow fall (0.18 s) instead of the 0.07 s spike, and one pulse.
    const at = slot * 6 + 0.5 + h(2) * 4.5, dt = t - at;
    const f = dt >= 0 ? Math.min(1, dt / 0.08) * Math.exp(-dt / 0.18) : 0;
    return [f * (0.6 + 0.4 * h(6)), 0.1 + 0.8 * h(7), 0.12 + 0.25 * h(8)];
  }
}

// The 12 flag stripes of a palette, 0..255 (clouds.Palettes in schedule.go).
const hexRGB = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
function hsl(h, s, l) {
  h = ((h % 360) + 360) % 360; const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
}
export const PALETTES = data.palettes.map(p => {
  const out = [];
  for (let i = 0; i < 12; i++) out.push(p.hex ? hexRGB(p.hex[Math.floor(i * p.hex.length / 12)]) : hsl(i * data.rainbow.step, data.rainbow.s, data.rainbow.l));
  return out;
});
export const SOURCE = data.source;
export const APP = data.app;
