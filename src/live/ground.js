// The hill. Drawn by this page with the 2D canvas: no photo, no third-party picture.
// It makes two canvases: the ground colour and the sky mask (1 = sky, 0 = ground).
// The shader puts the cloud shadows on the ground and the sky behind the mask.
const W = 1024, H = 512;

// Hill lines, as a share of the height (y down), for x from 0 to 1.
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const far = x => 0.64 - 0.075 * Math.exp(-(((x - 0.9) / 0.13) ** 2));      // a blue mountain on the right
const near = x => 0.60 - 0.075 * Math.exp(-(((x - 0.25) / 0.3) ** 2)) + 0.11 * sstep(0.35, 1.0, x)
  + 0.004 * Math.sin(x * 61) + 0.003 * Math.sin(x * 140 + 1);

function rng(seed) { let s = seed >>> 0; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) + 374761393 >>> 0) / 4294967296); }

function path(ctx, f) {
  ctx.beginPath();
  ctx.moveTo(0, H);
  for (let i = 0; i <= W; i += 4) ctx.lineTo(i, f(i / W) * H);
  ctx.lineTo(W, H);
  ctx.closePath();
}

export function makeGround() {
  const g = document.createElement("canvas"); g.width = W; g.height = H;
  const m = document.createElement("canvas"); m.width = W; m.height = H;
  const c = g.getContext("2d"), k = m.getContext("2d");
  const r = rng(7);

  // The mask: sky white, ground black, soft edge.
  k.fillStyle = "#fff"; k.fillRect(0, 0, W, H);
  k.fillStyle = "#000"; path(k, far); k.fill(); path(k, near); k.fill();

  // The ground colour.
  c.fillStyle = "#6f8f7a"; c.fillRect(0, 0, W, H);
  // the far mountain: blue, hazy
  path(c, far);
  let gr = c.createLinearGradient(0, 0.5 * H, 0, 0.65 * H);
  gr.addColorStop(0, "#8c9fc2"); gr.addColorStop(1, "#6d86ac");
  c.fillStyle = gr; c.fill();
  // the hill: bright grass on top, darker in front
  path(c, near);
  gr = c.createLinearGradient(0, 0.52 * H, 0, H);
  gr.addColorStop(0, "#86b83a"); gr.addColorStop(0.3, "#5f9a30"); gr.addColorStop(0.75, "#356f26"); gr.addColorStop(1, "#1f4a1d");
  c.fillStyle = gr; c.fill();
  c.save(); path(c, near); c.clip();
  // light on the slope, and a dark band in front
  const lg = c.createRadialGradient(0.3 * W, 0.62 * H, 10, 0.3 * W, 0.72 * H, 0.55 * W);
  lg.addColorStop(0, "rgba(255,255,170,0.28)"); lg.addColorStop(1, "rgba(255,255,170,0)");
  c.fillStyle = lg; c.fillRect(0, 0, W, H);
  const dg = c.createLinearGradient(0, 0.84 * H, 0, 0.9 * H);
  dg.addColorStop(0, "rgba(10,40,10,0)"); dg.addColorStop(0.5, "rgba(10,40,10,0.25)"); dg.addColorStop(1, "rgba(10,40,10,0)");
  c.fillStyle = dg; c.fillRect(0, 0.82 * H, W, 0.1 * H);
  // grass strokes
  for (let i = 0; i < 12000; i++) {
    const x = r() * W, y = (0.55 + r() * 0.45) * H;
    const l = 2 + (y / H - 0.55) * 14 * r();
    c.strokeStyle = r() < 0.5 ? "rgba(255,255,160,0.10)" : "rgba(10,60,10,0.12)";
    c.lineWidth = 1;
    c.beginPath(); c.moveTo(x, y); c.lineTo(x + (r() - 0.5) * 3, y - l); c.stroke();
  }
  // yellow flowers in the front field
  for (let i = 0; i < 160; i++) {
    c.fillStyle = "rgba(255,230,80,0.55)"; c.fillRect(r() * W, (0.9 + r() * 0.1) * H, 1.5, 1.5);
  }
  c.restore();
  return { ground: g, mask: m };
}
