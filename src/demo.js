import { createKernel, checkSupport } from "unkernel";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import "./style.css";

const state = document.getElementById("state");
const warn = document.getElementById("warn");
const term = new Terminal({ fontSize: 14, convertEol: false, cursorBlink: true });
const fit = new FitAddon();
term.loadAddon(fit);
term.open(document.getElementById("term"));
fit.fit();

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
