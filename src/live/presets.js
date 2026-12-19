// Weather and theme presets. Values are the parameters of the Win-TC cloud demo
// (go/clouds/params.go). The storm preset is the one of the wallpaper:
// wind 22 m/s, time scale 40, churn 0.6.
const hx = h => [1, 3, 5].map(i => parseInt(h.substr(i, 2), 16) / 255);
const hsl = (h, s, l) => {
  const a = s * Math.min(l, 1 - l);
  const f = n => { const k = (n + h / 30) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
  return [f(0), f(8), f(4)];
};

// 12 stripes. Rainbow: a hue every 27 degrees. Corpo: grey-blue steps (the greeter flag).
export const PAL_RAINBOW = Array.from({ length: 12 }, (_, i) => hsl(i * 27, 0.8, 0.55)).flat();
export const PAL_CORPO = [150, 96, 128, 78, 112, 70, 124, 84, 140, 90, 118, 74].flatMap(v => [v / 255, (v + 3) / 255, (v + 8) / 255]);

// What every weather starts from.
export const BASE = {
  cov: 0.45, soft: 0.18, dens: 1.6, detail: 0.35, scale: 12, alt: 2, haze: 0.5,
  wind: 8, windDir: 45, timeScale: 25, churn: 0.1, churnRate: 0.012,
  bright: 1, silver: 0.5, shadow: 0.45, godMul: 1,
  over: 0, ovCov: 0.93, ovDarken: 0.4, ovWind: 0.08,
  l2op: 0.5, l2alt: 7, l2scale: 30, l2cov: 0.35, l2stretch: 3, l2speed: 1.6,
  flagStr: 0.55, gust: 0.12, gMul: 1,
  pal: PAL_RAINBOW,
};

export const WEATHERS = {
  clear: { label: "Clear", set: { cov: -0.25, l2op: 0, wind: 5, shadow: 0.2, haze: 0.3 } },
  fair: { label: "Fair", set: { cov: 0.3, dens: 1.4, l2op: 0.35, wind: 7 } },
  cloudy: { label: "Cloudy", set: {} },
  overcast: { label: "Overcast", set: { over: 1, wind: 8, godMul: 0, gMul: 0.85 } },
  storm: {
    label: "Storm",
    // The storm preset of the wallpaper (2026-12-19).
    set: {
      cov: 0.72, dens: 2.6, detail: 0.6, bright: 0.58, silver: 0.15, haze: 0.7, l2op: 0,
      wind: 22, timeScale: 40, churn: 0.6, shadow: 0.6, flagStr: 0.45, pal: PAL_CORPO,
      gust: 0.35, godMul: 0, gMul: 0.6,
    },
  },
};

// A theme is the light. Colours replace. bright, silver, shadow multiply. sunAz is a heading in degrees.
const noonCol = { cloudCol: [1, 1, 1], shadeCol: [0.54, 0.58, 0.65], sunCol: [1, 0.906, 0.69], ground: [1, 1, 1], sky: [1, 1, 1] };
export const THEMES = {
  morning: {
    label: "Morning",
    set: { sunAz: 80, sunEl: 12, bMul: 0.95, sMul: 1.6, shMul: 1, god: 0.5, stars: 0, flagDim: 1,
      cloudCol: [1, 0.93, 0.9], shadeCol: [0.5, 0.56, 0.72], sunCol: [1, 0.85, 0.7], ground: [0.82, 0.88, 0.96], sky: [0.88, 0.94, 1] },
  },
  noon: { label: "Noon", set: { sunAz: 200, sunEl: 35, bMul: 1, sMul: 1, shMul: 1, god: 0, stars: 0, flagDim: 1, ...noonCol } },
  afternoon: {
    label: "Afternoon",
    set: { sunAz: 250, sunEl: 30, bMul: 1, sMul: 1.2, shMul: 1.15, god: 0, stars: 0, flagDim: 1,
      cloudCol: [1, 0.96, 0.88], shadeCol: [0.56, 0.57, 0.66], sunCol: [1, 0.85, 0.6], ground: [1, 0.95, 0.85], sky: [1, 0.95, 0.88] },
  },
  golden: {
    label: "Golden",
    set: { sunAz: 330, sunEl: 7, bMul: 1, sMul: 2.4, shMul: 1, god: 1.2, stars: 0, flagDim: 1,
      cloudCol: [1, 0.8, 0.65], shadeCol: [0.45, 0.35, 0.45], sunCol: [1, 0.62, 0.32], ground: [0.8, 0.55, 0.4], sky: [1, 0.75, 0.6] },
  },
  dusk: {
    label: "Dusk",
    set: { sunAz: 300, sunEl: 3, bMul: 0.55, sMul: 0.4, shMul: 0.6, god: 0, stars: 0.25, flagDim: 0.9,
      cloudCol: [0.8, 0.7, 0.8], shadeCol: [0.25, 0.25, 0.35], sunCol: [1, 0.6, 0.5], ground: [0.35, 0.33, 0.45], sky: [0.5, 0.45, 0.6] },
  },
  night: {
    label: "Night",
    set: { sunAz: 300, sunEl: 3, bMul: 0.3, sMul: 0, shMul: 0.2, god: 0, stars: 1, flagDim: 0.6,
      cloudCol: [0.55, 0.62, 0.85], shadeCol: [0.12, 0.14, 0.26], sunCol: [0.5, 0.6, 1], ground: [0.2, 0.26, 0.42], sky: [0.12, 0.17, 0.34] },
  },
};

export const BIRD_KINDS = { any: -1, swallows: 0, gulls: 1, geese: 2 };
