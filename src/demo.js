import { createKernel, checkSupport } from "unkernel";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import "./style.css";

const login = document.getElementById("login"), session = document.getElementById("session"), user = document.getElementById("user"), lmsg = document.getElementById("login-msg");
document.body.classList.add("is-login");
const state = document.getElementById("state");
const warn = document.getElementById("warn");
const term = new Terminal({ fontSize: 14, convertEol: false, cursorBlink: true });
const fit = new FitAddon();
term.loadAddon(fit);

// The boot splash is the grey-plymouth theme greeter-spin: the mascot fades in over 1 s, spins up like a CD
// (600 deg/s^2 up to 720 deg/s, with a resting tilt of up to 12 deg) and fades to black at the end.
function splash() {
  const el = document.getElementById("splash"), m = document.getElementById("sp-mascot");
  el.hidden = false; el.style.opacity = 1;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let angle = (Math.random() * 2 - 1) * 12, speed = 0, last = performance.now(), age = 0, stop = false, raf = 0;
  const frame = now => {
    const dt = Math.min(0.05, (now - last) / 1000); last = now; age += dt;
    if (!reduce) speed = Math.min(720, speed + 600 * dt);
    angle = (angle + speed * dt) % 360;
    const k = Math.min(1, age); const a = k * k * (3 - 2 * k);
    el.style.setProperty("--a", a * (0.97 + 0.03 * Math.random()));
    m.style.transform = "translate(-50%,-50%) rotate(" + angle.toFixed(1) + "deg)";
    if (!stop) raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  return { done: async () => { el.style.transition = "opacity 1s"; el.style.opacity = 0; await new Promise(r => setTimeout(r, 1000)); stop = true; cancelAnimationFrame(raf); el.hidden = true; } };
}

// The login screen waits for the user "whimsical" (a demo account, no password). A click, Enter or Space starts the session.
let started = false;
async function logon() {
  if (started) return;
  started = true;
  lmsg.textContent = "Welcome";
  user.disabled = true;
  await new Promise(r => setTimeout(r, 350));
  login.hidden = true;
  const sp = splash();
  session.hidden = false;
  term.open(document.getElementById("term"));
  fit.fit();
  await Promise.all([run(), new Promise(r => setTimeout(r, 3000))]);
  await sp.done();
  document.body.classList.remove("is-login");
}
user.addEventListener("click", logon);
addEventListener("keydown", e => { if ((e.key === "Enter" || e.key === " ") && !started && document.activeElement !== user) { e.preventDefault(); logon(); } });
user.focus();

async function run() {
const rep = await checkSupport();
if (!rep.ok) {
  warn.innerHTML = '<p class="warn">This browser cannot run the demo. It needs WebAssembly JSPI: Chrome or Edge 137 or later, or Firefox 153 or later. Problem: ' + rep.problems.join("; ") + "</p>";
  state.textContent = "Not supported";
} else {
  try {
    const t0 = performance.now();
    const vm = await createKernel({ distro: new URL("distros/alpine.bin", location.href).href });
    vm.onOutput((b) => term.write(b));
    term.onData((d) => vm.write(d));
    vm.resize(term.cols, term.rows);
    term.onResize(({ cols, rows }) => vm.resize(cols, rows));
    addEventListener("resize", () => fit.fit());
    state.textContent = "Running (started in " + Math.round(performance.now() - t0) + " ms)";
    term.focus();
    vm.exited.then((r) => { state.textContent = "Stopped (" + r.kind + ")"; });
    window.vm = vm;
  } catch (e) {
    state.textContent = "Failed";
    warn.innerHTML = '<p class="warn">The demo did not start: ' + String(e) + "</p>";
  }
}
}
