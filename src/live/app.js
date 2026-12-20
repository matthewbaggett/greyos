// GreyOS live background: the WebGL2 demo and its control panel.
// The scene is the one of the Win-TC live wallpaper: the shaders and the numbers are copied by
// scripts/sync-win-tc.mjs into vendor/. model.js does what the Go demo does with them, and this file
// is the host: it draws the passes in the order of the Go demo (scene, birds, rain) and runs the panel.
// The hill is drawn by ground.js (the desktop uses a photo that this site does not have).
// No sound. No external files.
import quadSrc from "./vendor/quad.vert?raw";
import sceneSrc from "./vendor/clouds.frag?raw";
import rainSrc from "./vendor/rain.frag?raw";
import birdsLayer from "./vendor/birds.layer.frag?raw";
import { bakeNoiseRGBA, TEX_N } from "./vendor/noise.js";
import { makeGround, loadPicture } from "./ground.js";
import { Model, KEYS, PALETTES, ease, SOURCE } from "./model.js";

const $ = id => document.getElementById(id);
const stage = $("stage"), cv = $("c");
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const small = matchMedia("(max-width: 800px)").matches || matchMedia("(pointer: coarse)").matches;

// ---- limits for the effects ----
const FPS_STEPS = [30, 20, 15]; // what we aim at, and what we drop to when the GPU is slow
const SCALE_MIN = 0.3;
const FLASH_PEAK = 0.3;         // lightning: the highest brightness (the wallpaper goes up to 1.5). model.js has one soft pulse
const BIRD_SIZE = 2.0;          // the bird layer has this as an option (uBirdSize)

// ---- state ----
const ui = { userScale: small ? 0.5 : 0.75, userWind: null, locked: false, lightning: !reduced, autoFlocks: true, flagSky: false, autoQuality: true, paused: reduced, scale: small ? 0.5 : 0.75, speed: 1 };
const ov = {};                 // values that a slider holds (it stops a weather change from setting them)
const layers = { clouds: true, shadows: true, rain: true };
const M = new Model();
M.jump("noon");
let flockReq = null; // { t0, kind, size, from }: a flock on request (the bird layer flies one at a time)
const BIRD_KINDS = { any: -1, swallows: 0, gulls: 1, geese: 2 };

// ---- WebGL ----
let gl = null, progS = null, progR = null, progL = null, uS = {}, uR = {}, uL = {}, texN, texG, texM, texZ, vao;
let fbo = null, fboTex = null, fboW = 0, fboH = 0;
let lost = false, W = 0, H = 0, forced = null;

function compile(type, src) {
  const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
  return s;
}
function program(fs, vs = quadSrc) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl.VERTEX_SHADER, vs)); gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs));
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

// A layer of the wallpaper is a GLSL ES 1.00 file with a function layer(uv) (wallpaper/layers.go).
// This is the same wrapper: the header, the extra uniforms from the comment lines, and a main function.
// The layer draws its own colour, and the GL blend unit puts it over the picture (ONE, ONE_MINUS_SRC_ALPHA).
const LAYER_VERT = "attribute vec2 a; varying vec2 vUV; void main() { vUV = vec2(a.x * 0.5 + 0.5, 0.5 - a.y * 0.5); gl_Position = vec4(a, 0.0, 1.0); }";
function layerProgram(src) {
  const extra = {};
  let decl = "";
  for (const m of src.matchAll(/^\/\/ uniform (float|vec2|vec3) (\w+) = ([^;]+);/gm)) { decl += `uniform ${m[1]} ${m[2]};\n`; extra[m[2]] = m[3]; }
  const header = "precision highp float;\nvarying vec2 vUV;\nuniform sampler2D uPrev, uBase, uSky;\nuniform vec2 uRes;\nuniform float uTime, uRun;\n";
  return { prog: program(header + decl + src + "\nvoid main() { gl_FragColor = layer(vUV); }\n", LAYER_VERT), extra };
}

function initGL() {
  gl = cv.getContext("webgl2", { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: "default" });
  if (!gl) return false;
  progS = program(sceneSrc); uS = uniforms(progS);
  progR = program(rainSrc); uR = uniforms(progR);
  const L = layerProgram(birdsLayer); progL = L.prog; uL = uniforms(progL);
  gl.useProgram(progL);
  for (const k in L.extra) { const v = L.extra[k].match(/-?[\d.]+/g).map(Number); if (v.length === 1) gl.uniform1f(uL[k], v[0]); }
  vao = gl.createVertexArray(); gl.bindVertexArray(vao);
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const { ground, mask } = makeGround();
  texN = texture(0, null, bakeNoiseRGBA(), true, true);
  texG = texture(1, ground, null, false, true);
  texM = texture(2, mask, null, false, false);
  texZ = gl.createTexture(); gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, texZ); // the drop maps of the glass: none, the shader makes its own
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  fbo = fboTex = null; fboW = fboH = 0;
  gl.useProgram(progS);
  gl.uniform1i(uS.uNoise, 0); gl.uniform1i(uS.uGround, 1); gl.uniform1i(uS.uMask, 2);
  gl.useProgram(progR);
  gl.uniform1i(uR.uTex, 4); gl.uniform1i(uR.uDropMap, 3); gl.uniform1i(uR.uWipe, 3);
  return true;
}
// Try the real picture of the wallpaper; keep the drawn hill if it is not there.
async function upgradeGround() {
  try {
    const { ground, mask } = await loadPicture();
    if (!gl || lost) return;
    for (const [unit, tex, img, mip] of [[1, texG, ground, true], [2, texM, mask, false]]) {
      gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      if (mip) gl.generateMipmap(gl.TEXTURE_2D);
    }
    document.body.classList.add("has-picture");
    touch();
  } catch { /* the drawn hill stays */ }
}
function ensureFBO() {
  if (fbo && fboW === W && fboH === H) return;
  if (fbo) { gl.deleteFramebuffer(fbo); gl.deleteTexture(fboTex); }
  fboTex = gl.createTexture(); gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, fboTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, fboTex, 0);
  fboW = W; fboH = H;
}

function sendFlock(kind) {
  const k = BIRD_KINDS[kind] ?? -1;
  flockReq = { t0: M.t, kind: k, size: Math.floor(Math.random() * 3), from: Math.random() < 0.5 ? 1 : -1 };
  touch();
}

// ---- draw ----
function size() {
  if (forced) { if (forced[0] !== W || forced[1] !== H) { W = forced[0]; H = forced[1]; cv.width = W; cv.height = H; } return; }
  const r = stage.getBoundingClientRect();
  const k = Math.min(1, 1920 / Math.max(1, r.width)) * ui.scale; // at most 1920 px wide
  const w = Math.max(2, Math.round(r.width * k)), h = Math.max(2, Math.round(r.height * k));
  if (w !== W || h !== H) { W = w; H = h; cv.width = W; cv.height = H; }
}

function applyOverrides() { for (const k in ov) M.s[k] = ov[k]; if (ov.rainAmt !== undefined) M.s.rainLink = 0; }
function step(dt) {
  M.step(dt * ui.speed);
  applyOverrides();
}

// The scene pass: the same uniforms as drawScene() in the Go demo.
function drawScene() {
  const s = M.s, e = M.effective(), u = uS;
  gl.useProgram(progS);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texN);
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texG);
  gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, texM);
  const f = (n, v) => gl.uniform1f(u[n], v);
  gl.uniform2f(u.uRes, W, H);
  f("uCov", layers.clouds ? e.Coverage : -1); f("uSoft", s.Softness); f("uDens", e.Density); f("uDetail", s.Detail);
  f("uScale", s.Scale); f("uAlt", s.Altitude); f("uHaze", s.Haze);
  gl.uniform2f(u.uWind, M.windU, M.windV); gl.uniform2f(u.uChurn, M.churn, M.churn * 0.6);
  f("uFov", s.Fov); f("uHorizon", s.Horizon); f("uHeading", s.Heading); f("uEye", s.Eye);
  gl.uniform3fv(u.uSun, M.sun());
  gl.uniform3fv(u.uCloudCol, s.CloudCol); gl.uniform3fv(u.uShadeCol, s.ShadeCol); gl.uniform3fv(u.uSunCol, s.SunCol);
  f("uBright", s.Brightness); f("uSilver", s.Silver); f("uShadow", layers.shadows ? s.Shadow : 0);
  f("uDarken", e.Darken); f("uDelight", s.delight); f("uGod", s.godrays);
  f("uL2On", layers.clouds ? s.L2On : 0); f("uL2Alt", s.L2Alt); f("uL2Scale", s.L2Scale); f("uL2Cov", s.L2Cov);
  f("uL2Op", s.L2Opacity); f("uL2Stretch", s.L2Stretch);
  gl.uniform2f(u.uL2Wind, M.wind2, 0);
  const wd = s.WindDir * Math.PI / 180;
  gl.uniform2f(u.uWindDir, Math.sin(wd), Math.cos(wd));
  f("uFlagStr", s.FlagStr); f("uFlagDim", e.FlagDim); f("uSkyMode", s.skyMode); f("uT", M.t); f("uEdgeAA", 1);
  f("uBlue", ui.flagSky ? 0 : 1);
  gl.uniform3fv(u.uGroundTint, s.groundTint); gl.uniform3fv(u.uSkyTint, s.skyTint);
  f("uSnowCover", M.snowCover);
  const [fl, fx, fy] = ui.lightning ? M.thunder() : [0, 0, 0];
  f("uFlash", Math.min(1, fl) * FLASH_PEAK); gl.uniform2f(u.uFlashPos, fx, fy);
  gl.uniform1i(u.uLook, M.look); gl.uniform1i(u.uLookFrom, M.lookFrom); f("uLookM", ease(M.lookM));
  const from = PALETTES[M.palFrom], to = PALETTES[M.palette], m = ease(M.palM), pal = new Float32Array(36);
  for (let i = 0; i < 12; i++) for (let q = 0; q < 3; q++) pal[i * 3 + q] = (from[i][q] + (to[i][q] - from[i][q]) * m) / 255;
  gl.uniform3fv(u.uPal, pal);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
}

// The birds layer, blended over the picture.
function drawBirds() {
  gl.useProgram(progL);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.uniform2f(uL.uRes, W, H); gl.uniform1f(uL.uTime, M.t); gl.uniform1f(uL.uRun, ui.locked ? 0 : 1);
  gl.uniform1f(uL.uBirdChance, ui.autoFlocks ? 0.75 : 0); gl.uniform1f(uL.uBirdSize, BIRD_SIZE);
  const q = flockReq && M.t - flockReq.t0 < 45 ? flockReq : null;
  gl.uniform1f(uL.uEvtT0, q ? q.t0 : -1); gl.uniform1f(uL.uEvtKind, q ? q.kind : -1);
  gl.uniform1f(uL.uEvtSize, q ? q.size : -1); gl.uniform1f(uL.uEvtFrom, q ? q.from : 0);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  gl.disable(gl.BLEND);
}

// The rain pass: the same uniforms as the Go demo. It reads the scene with mipmaps (the fog on the glass).
function drawRain(rain) {
  const s = M.s, u = uR;
  gl.useProgram(progR);
  gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, fboTex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, rain > 0.001 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  if (rain > 0.001) gl.generateMipmap(gl.TEXTURE_2D);
  gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, texZ);
  const f = (n, v) => gl.uniform1f(u[n], v);
  f("uUseMap", 0); gl.uniform2f(u.uRes, W, H); f("uTime", M.t);
  f("uRain", rain); f("uDrops", s.drops); f("uDropSize", s.dropSize); f("uSlide", s.slideSp);
  f("uFog", s.fogAmt); f("uStreaks", s.streakAmt); f("uSlant", Math.sin(s.WindDir * Math.PI / 180) * 0.15);
  f("uRefract", s.refract); f("uSnow", M.snowNow());
  f("uSnowLight", (s.groundTint[0] + s.groundTint[1] + s.groundTint[2]) / 3 * (1 - 0.3 * s.Overcast) + 0.15);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
}

function draw() {
  size();
  gl.viewport(0, 0, W, H);
  gl.disable(gl.BLEND);
  const rain = layers.rain ? M.rain() : 0, snow = layers.rain ? M.snowNow() : 0, glass = rain > 0.001 || snow > 0.001;
  if (glass) { ensureFBO(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); } else gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  drawScene();
  drawBirds();
  if (glass) { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); drawRain(rain); }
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
  if (now - fpsT >= (fps > 0 ? 1000 : 400)) {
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
  size(); draw();
}

// Developer flag: ?dev=1 turns it on and remembers it, ?dev=0 turns it off, the key D toggles it.
let dev = false;
try { const q = new URLSearchParams(location.search).get("dev"); if (q === "1") localStorage.setItem("greyDev", "1"); else if (q === "0") localStorage.removeItem("greyDev"); dev = localStorage.getItem("greyDev") === "1"; } catch { dev = new URLSearchParams(location.search).get("dev") === "1"; }
function toggleDev() { setDev(!dev); }
function setDev(v) { dev = v; try { dev ? localStorage.setItem("greyDev", "1") : localStorage.removeItem("greyDev"); } catch { /* no storage */ } const c = $("devtoggle"); if (c) c.checked = dev; readout(); }
{ const c = $("devtoggle"); if (c) { c.checked = dev; c.addEventListener("change", () => setDev(c.checked)); } }
document.addEventListener("keydown", e => { if ((e.key === "d" || e.key === "D") && !e.ctrlKey && !e.metaKey && !e.altKey && !/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) toggleDev(); });

function readout() {
  const dv = $("devfps");
  if (dv) { dv.hidden = !dev || !gl; if (dev) dv.textContent = running && fps > 0 ? `${fps.toFixed(0)} fps · ${(1000 / fps).toFixed(0)} ms` : running ? "… fps" : "stopped"; }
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
function pressed(name) {
  document.querySelectorAll("[data-key]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.key === name)));
}
const SL = { sunel: ["SunEl", v => v + "°"], wind: ["WindSpeed", v => v + " m/s"], cover: ["Coverage", v => Math.round(v * 100) + "%"],
  shadow: ["Shadow", v => Math.round(v * 100) + "%"], rainamt: ["rainAmt", v => Math.round(v * 100) + "%"] };
const shownRain = v => v.rainAmt * (1 + (ease((v.Overcast - 0.5) / 0.5) - 1) * Math.min(1, Math.max(0, v.rainLink)));
function showSliders(vals) {
  vals = { ...vals, rainAmt: shownRain(vals) };
  for (const id in SL) { const [k, fmt] = SL[id]; $(id).value = vals[k]; $(id + "V").textContent = fmt(+(+vals[k]).toFixed(2)); }
}
function setKey(name) {
  for (const k in ov) delete ov[k];
  pressed(name);
  if (running) M.go(name); else M.jump(name);
  if (ui.locked) M.lock(true);
  showSliders(M.targetOf(name));
  touch();
}
function setScale2(v) { document.querySelectorAll("[data-scale]").forEach(b => b.setAttribute("aria-pressed", String(+b.dataset.scale === v))); setScale(v, false); }

function bindPanel() {
  document.querySelectorAll("[data-key]").forEach(b => b.addEventListener("click", () => setKey(b.dataset.key)));
  document.querySelectorAll("[data-scale]").forEach(b => b.addEventListener("click", () => setScale2(+b.dataset.scale)));
  for (const id in SL) $(id).addEventListener("input", e => { const [k, fmt] = SL[id]; ov[k] = +e.target.value; $(id + "V").textContent = fmt(+e.target.value); applyOverrides(); touch(); });
  $("speed").addEventListener("input", e => { ui.speed = +e.target.value; $("speedV").textContent = ui.speed + "×"; });
  $("l-clouds").addEventListener("change", e => { layers.clouds = e.target.checked; touch(); });
  $("l-shadows").addEventListener("change", e => { layers.shadows = e.target.checked; touch(); });
  $("l-rain").addEventListener("change", e => { layers.rain = e.target.checked; touch(); });
  $("reset").addEventListener("click", () => {
    ui.speed = 1; $("speed").value = 1; $("speedV").textContent = "1×";
    ui.locked = false; $("lock").setAttribute("aria-pressed", "false"); M.lock(false);
    for (const id of ["l-clouds", "l-shadows", "l-rain", "autoflock", "lightning"]) $(id).checked = true;
    layers.clouds = layers.shadows = layers.rain = ui.autoFlocks = ui.lightning = true;
    $("flagsky").checked = ui.flagSky = false;
    setScale(small ? 0.5 : 0.75, false); document.querySelectorAll("[data-scale]").forEach(b => b.setAttribute("aria-pressed", "false"));
    setKey("noon");
  });
  $("full").addEventListener("click", () => { if (document.fullscreenElement) document.exitFullscreen(); else if (stage.requestFullscreen) stage.requestFullscreen(); });
  if (!stage.requestFullscreen) $("full").hidden = true;
  document.addEventListener("fullscreenchange", () => { $("full").textContent = document.fullscreenElement ? "Exit full screen" : "Full screen"; touch(); });
  $("storm").addEventListener("click", () => { setKey("rain"); if (ui.paused) { ui.paused = false; updateRun(); } });
  $("flock").addEventListener("click", () => { if (ui.paused) { ui.paused = false; updateRun(); } sendFlock($("kind").value); });
  $("play").addEventListener("click", () => { ui.paused = !ui.paused; updateRun(); });
  $("lock").addEventListener("click", e => { ui.locked = !ui.locked; M.lock(ui.locked); e.currentTarget.setAttribute("aria-pressed", String(ui.locked)); touch(); });
  $("scale").addEventListener("input", e => setScale2(+e.target.value));
  $("lightning").addEventListener("change", e => { ui.lightning = e.target.checked; touch(); });
  $("flagsky").addEventListener("change", e => { ui.flagSky = e.target.checked; touch(); });
  $("autoflock").addEventListener("change", e => { ui.autoFlocks = e.target.checked; touch(); });
  $("autoq").addEventListener("change", e => { ui.autoQuality = e.target.checked; target30 = FPS_STEPS[0]; slow = 0; });
  $("lightning").checked = ui.lightning;
  $("scale").value = ui.scale; $("scaleV").textContent = Math.round(ui.scale * 100) + "%";
  pressed("noon");
  showSliders(M.s);
}

// ---- start ----
function start() {
  let ok = false;
  try { ok = initGL(); } catch (e) { console.error(e); ok = false; }
  if (!ok) { document.body.classList.add("no-gl"); $("fallback").hidden = false; stage.classList.add("failed"); return; }
  document.body.classList.add("has-gl");
  upgradeGround();
  bindPanel();
  new ResizeObserver(() => { if (!lost) { size(); if (!running) touch(); } }).observe(stage);
  new IntersectionObserver(es => { visible = es[es.length - 1].isIntersecting; updateRun(); }).observe(stage);
  document.addEventListener("visibilitychange", updateRun);
  cv.addEventListener("webglcontextlost", e => { e.preventDefault(); lost = true; updateRun(); $("fps").textContent = "The graphics card reset. Please wait."; });
  cv.addEventListener("webglcontextrestored", () => { try { initGL(); lost = false; W = H = 0; fbo = null; updateRun(); touch(); } catch (err) { console.error(err); } });
  if (reduced) {
    $("note").textContent = "The sky is still, because your device asks for less motion. Press Play to move it.";
    $("note").hidden = false;
  }
  size(); draw();
  updateRun();
  if (new URLSearchParams(location.search).has("debug")) window.greyLive = {
    tourAt: (t, w = 1080, h = 540) => { forced = [w, h]; ui.paused = true; updateRun(); M.tourTo(t); draw(); },
    setKey, sendFlock, setScale, ov, layers, ui, M, pause: () => { ui.paused = true; updateRun(); }, advance: dt => { step(dt); draw(); },
    snap: (type = "image/jpeg") => { draw(); return cv.toDataURL(type, 0.9); },
    state: () => ({ fps, W, H, target30, running, simT: M.t, source: SOURCE }),
  };
}
start();
