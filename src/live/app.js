// GreyOS live background: the WebGL2 demo and its control panel.
// The scene shader and the birds shader come from the Win-TC live wallpaper.
// No sound. No external files. The ground is drawn by ground.js.
import quadSrc from "./shaders/quad.vert?raw";
import sceneSrc from "./shaders/scene.frag?raw";
import birdsSrc from "./shaders/birds.frag?raw";
import { bakeNoiseRGBA, TEX_N } from "./noise.js";
import { makeGround } from "./ground.js";
import { BASE, WEATHERS, THEMES, BIRD_KINDS } from "./presets.js";

const $ = id => document.getElementById(id);
const stage = $("stage"), cv = $("c");
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const small = matchMedia("(max-width: 800px)").matches || matchMedia("(pointer: coarse)").matches;

// ---- limits for the effects ----
const FPS_TARGET = 30;          // the frame rate that we aim at
const FPS_STEPS = [30, 20, 15]; // what we drop to when the GPU is slow
const SCALE_MIN = 0.3;
const BIRD_CROSS = 30;          // seconds that a flock needs to cross the view
const FLASH_PEAK = 0.3;         // lightning: lowest peak (the wallpaper goes up to 1.5)
const FLASH_GAP = [3.5, 9.5];   // seconds between two flashes: never more than 0.3 a second

// ---- state ----
const choice = { weather: "cloudy", theme: "noon" };
const ui = { userScale: small ? 0.5 : 0.75, userWind: null, locked: false, lightning: !reduced, autoFlocks: true, flagSky: false, autoQuality: true, paused: reduced, scale: small ? 0.5 : 0.75 };
let T = null; // target values
let S = null; // shown values
const num = v => typeof v === "number";

function target() {
  const w = WEATHERS[choice.weather].set, th = THEMES[choice.theme].set;
  const t = { ...BASE, ...w, ...th };
  if (ui.userWind !== null) t.wind = ui.userWind;
  t.over = Math.max(w.over || 0, ui.locked ? 1 : 0);
  t.locked = ui.locked ? 1 : 0;
  t.thunder = choice.weather === "storm" ? 1 : 0;
  t.godTotal = (th.god || 0) * (w.godMul === undefined ? 1 : w.godMul);
  return t;
}
function lerpTo(s, t, k) {
  for (const key in t) {
    const a = s[key], b = t[key];
    if (key === "sunAz") { let d = ((b - a + 540) % 360) - 180; s[key] = a + d * k; }
    else if (num(b)) s[key] = a + (b - a) * k;
    else if (Array.isArray(b)) for (let i = 0; i < b.length; i++) a[i] += (b[i] - a[i]) * k;
  }
}
const clone = t => { const o = {}; for (const k in t) o[k] = Array.isArray(t[k]) ? t[k].slice() : t[k]; return o; };

// ---- WebGL ----
let gl = null, progS = null, progB = null, uS = {}, uB = {}, texN, texG, texM, vao;
let lost = false, W = 0, H = 0;

function compile(type, src) {
  const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
  return s;
}
function program(fs) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl.VERTEX_SHADER, quadSrc)); gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs));
  gl.bindAttribLocation(p, 0, "a"); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  return p;
}
function uniforms(p) {
  const u = {};
  for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) {
    const name = gl.getActiveUniform(p, i).name.replace("[0]", ""); u[name] = gl.getUniformLocation(p, name);
  }
  return u;
}
function texture(unit, src, data, repeat, mip) {
  const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
  if (data) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, TEX_N, TEX_N, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
  else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
  const wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  if (mip) gl.generateMipmap(gl.TEXTURE_2D);
  return t;
}

function initGL() {
  gl = cv.getContext("webgl2", { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: "default" });
  if (!gl) return false;
  progS = program(sceneSrc); uS = uniforms(progS);
  progB = program(birdsSrc); uB = uniforms(progB);
  vao = gl.createVertexArray(); gl.bindVertexArray(vao);
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const { ground, mask } = makeGround();
  texN = texture(0, null, bakeNoiseRGBA(), true, true);
  texG = texture(1, ground, null, false, true);
  texM = texture(2, mask, null, false, false);
  gl.useProgram(progS);
  gl.uniform1i(uS.uNoise, 0); gl.uniform1i(uS.uGround, 1); gl.uniform1i(uS.uMask, 2);
  return true;
}

// ---- time ----
let simT = 0, windOff = [0, 0], wind2 = 0, churnOff = 0, flashLevel = 0, flashPos = [0.5, 0.2];
const wrap = v => v - Math.floor(v);
const flocks = [];
let nextAuto = 6, nextStrike = 4, strikeAt = -10, strikePeak = 0;

function lightning(dt) {
  if (!(ui.lightning && S.thunder > 0.8)) { flashLevel = 0; return; }
  if (simT >= nextStrike) {
    strikeAt = simT; strikePeak = FLASH_PEAK * (0.7 + 0.3 * Math.random());
    flashPos = [0.1 + 0.8 * Math.random(), 0.12 + 0.25 * Math.random()];
    nextStrike = simT + FLASH_GAP[0] + Math.random() * (FLASH_GAP[1] - FLASH_GAP[0]);
  }
  // One soft pulse for each strike: rises in 0.08 s, falls in about 0.4 s. No quick repeats.
  const a = simT - strikeAt;
  flashLevel = a < 0 ? 0 : strikePeak * (a < 0.08 ? a / 0.08 : Math.exp(-(a - 0.08) / 0.18));
  if (flashLevel < 0.004) flashLevel = 0;
}

function sendFlock(kind) {
  if (flocks.length >= 3) flocks.shift();
  flocks.push({ seed: Math.floor(Math.random() * 100000) * 7.31 + 1.7, age: 0, kind: BIRD_KINDS[kind] ?? -1 });
  touch();
}

// ---- draw ----
function size() {
  const r = stage.getBoundingClientRect();
  const k = Math.min(1, 1920 / Math.max(1, r.width)) * ui.scale; // at most 1920 px wide
  const w = Math.max(2, Math.round(r.width * k)), h = Math.max(2, Math.round(r.height * k));
  if (w !== W || h !== H) { W = w; H = h; cv.width = W; cv.height = H; }
}

function step(dt) {
  simT += dt;
  const k = 1 - Math.exp(-dt / 1.1);
  T = target();
  lerpTo(S, T, k);
  const w = S.over;
  const gustMul = 1 + S.gust * (Math.sin(simT * 0.37) + 0.6 * Math.sin(simT * 0.91 + 1.3)) / 1.6;
  const windSpeed = S.wind * (1 + (S.ovWind - 1) * w) * gustMul;
  const km = windSpeed * S.timeScale * dt / 1000;
  const wd = S.windDir * Math.PI / 180, dir = [Math.sin(wd), Math.cos(wd)];
  windOff = [wrap(windOff[0] + dir[0] * km / S.scale), wrap(windOff[1] + dir[1] * km / S.scale)];
  wind2 = wrap(wind2 + km * S.l2speed / (S.l2scale * S.l2stretch));
  churnOff = wrap(churnOff + (S.churn + (1 - S.churn) * w) * S.churnRate * S.timeScale / 25 * dt);
  for (const f of flocks) f.age += dt;
  while (flocks.length && flocks[0].age > BIRD_CROSS) flocks.shift();
  if (ui.autoFlocks && simT >= nextAuto) { sendFlock("any"); nextAuto = simT + 40 + Math.random() * 50; }
  lightning(dt);
}

function draw() {
  size();
  const w = S.over, E = { cov: S.cov + (S.ovCov - S.cov) * w, dens: S.dens * (1 + 0.8 * w), darken: S.ovDarken * w, flagDim: 1 - 0.3 * w };
  const wd = S.windDir * Math.PI / 180, dir = [Math.sin(wd), Math.cos(wd)];
  const az = S.sunAz * Math.PI / 180, el = S.sunEl * Math.PI / 180;
  gl.viewport(0, 0, W, H);
  gl.disable(gl.BLEND);
  gl.useProgram(progS);
  const u = uS;
  gl.uniform2f(u.uRes, W, H);
  gl.uniform1f(u.uCov, E.cov); gl.uniform1f(u.uSoft, S.soft); gl.uniform1f(u.uDens, E.dens);
  gl.uniform1f(u.uDetail, S.detail); gl.uniform1f(u.uScale, S.scale); gl.uniform1f(u.uAlt, S.alt); gl.uniform1f(u.uHaze, S.haze);
  gl.uniform2f(u.uWind, windOff[0], windOff[1]); gl.uniform2f(u.uChurn, churnOff, churnOff * 0.6);
  gl.uniform1f(u.uFov, 70); gl.uniform1f(u.uHorizon, 0.65); gl.uniform1f(u.uHeading, 0); gl.uniform1f(u.uEye, 0.08);
  gl.uniform3f(u.uSun, Math.sin(az) * Math.cos(el), Math.cos(az) * Math.cos(el), Math.sin(el));
  gl.uniform3fv(u.uCloudCol, S.cloudCol); gl.uniform3fv(u.uShadeCol, S.shadeCol); gl.uniform3fv(u.uSunCol, S.sunCol);
  gl.uniform1f(u.uBright, S.bright * S.bMul); gl.uniform1f(u.uSilver, S.silver * S.sMul); gl.uniform1f(u.uShadow, S.shadow * S.shMul);
  gl.uniform1f(u.uDarken, E.darken); gl.uniform1f(u.uDelight, 0); gl.uniform1f(u.uGod, Math.max(0, S.godTotal));
  gl.uniform1f(u.uL2On, S.l2op > 0.01 ? 1 : 0); gl.uniform1f(u.uL2Alt, S.l2alt); gl.uniform1f(u.uL2Scale, S.l2scale); gl.uniform1f(u.uL2Cov, S.l2cov);
  gl.uniform1f(u.uL2Op, S.l2op); gl.uniform1f(u.uL2Stretch, S.l2stretch);
  gl.uniform2f(u.uL2Wind, wind2, 0); gl.uniform2f(u.uWindDir, dir[0], dir[1]);
  gl.uniform1f(u.uFlagStr, S.flagStr); gl.uniform1f(u.uFlagDim, E.flagDim * S.flagDim); gl.uniform1f(u.uSkyMode, 0); gl.uniform1f(u.uBlue, ui.flagSky ? 0 : 1);
  gl.uniform1f(u.uT, simT); gl.uniform1f(u.uEdgeAA, 1);
  gl.uniform3f(u.uGroundTint, S.ground[0] * S.gMul, S.ground[1] * S.gMul, S.ground[2] * S.gMul); gl.uniform3fv(u.uSkyTint, S.sky);
  gl.uniform3fv(u.uPal, new Float32Array(S.pal));
  gl.uniform1i(u.uLook, 0); gl.uniform1i(u.uLookFrom, 0); gl.uniform1f(u.uLookM, 1);
  gl.uniform1f(u.uFlash, flashLevel); gl.uniform2f(u.uFlashPos, flashPos[0], flashPos[1]);
  gl.uniform1f(u.uStars, S.stars);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

  if (flocks.length) {
    gl.useProgram(progB);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform2f(uB.uRes, W, H);
    gl.uniform1f(uB.uBirdCross, BIRD_CROSS); gl.uniform1f(uB.uBirdSize, 2.8);
    gl.uniform1f(uB.uFade, 1 - S.locked); gl.uniform1f(uB.uTone, 0.3 + 0.7 * Math.min(1, S.bMul + 0.1));
    for (const f of flocks) {
      gl.uniform1f(uB.uSeed, f.seed); gl.uniform1f(uB.uAge, f.age); gl.uniform1f(uB.uKind, f.kind);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.disable(gl.BLEND);
  }
}

// ---- loop ----
let running = false, raf = 0, last = 0, lastDraw = 0, fpsN = 0, fpsT = 0, fps = 0, target30 = FPS_STEPS[0], slow = 0, warm = 3, visible = true;

function loop(now) {
  raf = 0;
  if (!running) return;
  raf = requestAnimationFrame(loop);
  if (now - lastDraw < 1000 / target30 - 4) return; // hold the frame rate
  const dt = Math.min(0.1, (now - (last || now)) / 1000); last = now; lastDraw = now;
  step(dt); draw();
  fpsN++;
  if (now - fpsT >= 1000) {
    fps = fpsN * 1000 / (now - fpsT); fpsN = 0; fpsT = now;
    if (warm > 0) warm--; else adapt();
    readout();
  }
}

// Drop the cost when the frames come too slowly: first the render size, then the frame rate.
// When the frames stay fast for a while, go back up one step (after a longer wait each time).
let good = 0, wait = 12;
function adapt() {
  if (!ui.autoQuality) { slow = 0; good = 0; return; }
  if (fps >= target30 * 0.8) {
    slow = 0;
    const lowered = ui.scale < ui.userScale - 0.01 || target30 < FPS_STEPS[0];
    if (lowered && fps >= target30 * 0.95 && ++good >= wait) {
      good = 0;
      if (target30 < FPS_STEPS[0]) target30 = FPS_STEPS[FPS_STEPS.indexOf(target30) - 1];
      else setScale(Math.min(ui.userScale, Math.round(ui.scale * 1.2 * 100) / 100), true);
      warm = 1;
    }
    return;
  }
  good = 0;
  if (++slow < 2) return;
  slow = 0; wait = Math.min(120, wait * 2);
  if (ui.scale > SCALE_MIN + 0.01) setScale(Math.max(SCALE_MIN, Math.round(ui.scale * 0.8 * 100) / 100), true);
  else { const i = FPS_STEPS.indexOf(target30); if (i < FPS_STEPS.length - 1) target30 = FPS_STEPS[i + 1]; }
  warm = 1;
}

function updateRun() {
  const want = !ui.paused && visible && !document.hidden && !lost && !!gl;
  if (want && !running) { running = true; last = 0; lastDraw = 0; fpsN = 0; fpsT = performance.now(); warm = 3; raf = requestAnimationFrame(loop); }
  else if (!want && running) { running = false; if (raf) cancelAnimationFrame(raf); raf = 0; }
  $("play").textContent = ui.paused ? "Play" : "Pause";
  $("play").setAttribute("aria-pressed", String(ui.paused));
  stage.classList.toggle("paused", ui.paused);
  readout();
}

// A change while we draw nothing: show it now.
function touch() {
  if (!gl || lost) return;
  if (running) return;
  S = clone(target()); flashLevel = 0;
  size(); draw();
}

function readout() {
  const r = $("fps");
  if (!gl) { r.textContent = ""; return; }
  r.textContent = running ? `${fps.toFixed(0)} fps (aim ${target30}) · ${W}×${H} px` : `stopped · ${W}×${H} px`;
}

function setScale(v, fromAuto) {
  ui.scale = v;
  $("scale").value = v; $("scaleV").textContent = Math.round(v * 100) + "%";
  if (!fromAuto) { ui.userScale = v; target30 = FPS_STEPS[0]; slow = 0; good = 0; wait = 12; warm = 2; }
  touch();
}

// ---- panel ----
function pressed(group, name) {
  document.querySelectorAll(`[data-${group}]`).forEach(b => b.setAttribute("aria-pressed", String(b.dataset[group] === name)));
}
function setWeather(name) {
  choice.weather = name; ui.userWind = null; pressed("weather", name);
  const wv = (WEATHERS[name].set.wind ?? BASE.wind);
  $("wind").value = wv; $("windV").textContent = wv + " m/s";
  touch();
}
function setTheme(name) { choice.theme = name; pressed("theme", name); touch(); }

function bindPanel() {
  document.querySelectorAll("[data-weather]").forEach(b => b.addEventListener("click", () => setWeather(b.dataset.weather)));
  document.querySelectorAll("[data-theme]").forEach(b => b.addEventListener("click", () => setTheme(b.dataset.theme)));
  $("storm").addEventListener("click", () => { setWeather("storm"); if (ui.paused) { ui.paused = false; updateRun(); } });
  $("flock").addEventListener("click", () => { if (ui.paused) { ui.paused = false; updateRun(); } sendFlock($("kind").value); });
  $("play").addEventListener("click", () => { ui.paused = !ui.paused; updateRun(); });
  $("lock").addEventListener("click", e => { ui.locked = !ui.locked; e.currentTarget.setAttribute("aria-pressed", String(ui.locked)); touch(); });
  $("wind").addEventListener("input", e => { ui.userWind = +e.target.value; $("windV").textContent = e.target.value + " m/s"; touch(); });
  $("scale").addEventListener("input", e => setScale(+e.target.value, false));
  $("lightning").addEventListener("change", e => { ui.lightning = e.target.checked; touch(); });
  $("flagsky").addEventListener("change", e => { ui.flagSky = e.target.checked; touch(); });
  $("autoflock").addEventListener("change", e => { ui.autoFlocks = e.target.checked; });
  $("autoq").addEventListener("change", e => { ui.autoQuality = e.target.checked; target30 = FPS_STEPS[0]; slow = 0; });
  $("lightning").checked = ui.lightning;
  $("scale").value = ui.scale; $("scaleV").textContent = Math.round(ui.scale * 100) + "%";
  pressed("weather", choice.weather); pressed("theme", choice.theme);
  $("wind").value = BASE.wind; $("windV").textContent = BASE.wind + " m/s";
}

// ---- start ----
function start() {
  let ok = false;
  try { ok = initGL(); } catch (e) { console.error(e); ok = false; }
  if (!ok) { document.body.classList.add("no-gl"); $("fallback").hidden = false; stage.classList.add("failed"); return; }
  document.body.classList.add("has-gl");
  S = clone(target()); T = clone(S);
  bindPanel();
  new ResizeObserver(() => { if (!lost) { size(); if (!running) touch(); } }).observe(stage);
  new IntersectionObserver(es => { visible = es[es.length - 1].isIntersecting; updateRun(); }).observe(stage);
  document.addEventListener("visibilitychange", updateRun);
  cv.addEventListener("webglcontextlost", e => { e.preventDefault(); lost = true; updateRun(); $("fps").textContent = "The graphics card reset. Please wait."; });
  cv.addEventListener("webglcontextrestored", () => { try { initGL(); lost = false; W = H = 0; updateRun(); touch(); } catch (err) { console.error(err); } });
  if (reduced) {
    $("note").textContent = "The sky is still, because your device asks for less motion. Press Play to move it.";
    $("note").hidden = false;
  }
  size(); draw();
  updateRun();
  if (new URLSearchParams(location.search).has("debug")) window.greyLive = {
    setWeather, setTheme, sendFlock, setScale, ui, pause: () => { ui.paused = true; updateRun(); }, choice, flocks, advance: dt => { step(dt); draw(); },
    snap: (type = "image/jpeg") => { draw(); return cv.toDataURL(type, 0.9); },
    flash: () => flashLevel, state: () => ({ fps, W, H, target30, running, simT }),
  };
}
start();
