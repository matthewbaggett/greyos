// The hill. Drawn by this page with the 2D canvas: no photo, no third-party picture.
// It makes two canvases: the ground colour and the sky mask (1 = sky, 0 = ground).
// The shader puts the cloud shadows on the ground and the sky behind the mask.
const W = 1024, H = 512;

// Hill lines, as a share of the height (y down), for x from 0 to 1. Smooth curves of our own.
const gauss = (x, c, w) => Math.exp(-(((x - c) / w) ** 2));
const far = x => 0.585 - 0.03 * gauss(x, 0.82, 0.22) + 0.012 * Math.sin(x * 5 + 1);   // the back hill
const near = x => 0.60 + 0.16 * (1 / (1 + Math.exp(-(x - 0.62) * 5))) - 0.05 * gauss(x, 0.12, 0.3)
  + 0.004 * Math.sin(x * 9 + 2);                                                       // the front hill

function rng(seed) { let s = seed >>> 0; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) + 374761393 >>> 0) / 4294967296); }

function path(ctx, f) {
  ctx.beginPath();
  ctx.moveTo(0, H);
  for (let i = 0; i <= W; i += 4) ctx.lineTo(i, f(i / W) * H);
  ctx.lineTo(W, H);
  ctx.closePath();
}

// The ground provider: it returns { ground, mask } canvases or images. The site tries the
// picture and the sky mask of the desktop wallpaper (../img/bliss.jpg, ../img/sky-mask.png). If one
// does not load (the files are not on the server), the hill of makeGround() stays.
export async function loadPicture() {
  const load = src => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = new URL(src, document.baseURI).href; });
  const [ground, mask] = await Promise.all([load("../img/bliss.jpg"), load("../img/sky-mask.png")]);
  return { ground, mask };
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
  c.fillStyle = "#9fc27a"; c.fillRect(0, 0, W, H);
  // the back hill: paler, with haze
  path(c, far);
  let gr = c.createLinearGradient(0, 0.5 * H, 0, 0.7 * H);
  gr.addColorStop(0, "#bfe39a"); gr.addColorStop(1, "#86c25a");
  c.fillStyle = gr; c.fill();
  // the front hill: warm sunlit green, darker toward the bottom
  path(c, near);
  gr = c.createLinearGradient(0, 0.55 * H, 0, H);
  gr.addColorStop(0, "#c4ea62"); gr.addColorStop(0.3, "#8fd23c"); gr.addColorStop(0.7, "#62b032"); gr.addColorStop(1, "#438c2a");
  c.fillStyle = gr; c.fill();
  c.save(); path(c, near); c.clip();
  // sun on the left slope, soft shade on the right
  const lg = c.createRadialGradient(0.28 * W, 0.62 * H, 10, 0.28 * W, 0.7 * H, 0.6 * W);
  lg.addColorStop(0, "rgba(255,255,160,0.34)"); lg.addColorStop(1, "rgba(255,255,160,0)");
  c.fillStyle = lg; c.fillRect(0, 0, W, H);
  const sg = c.createLinearGradient(0.55 * W, 0, W, 0);
  sg.addColorStop(0, "rgba(10,50,20,0)"); sg.addColorStop(1, "rgba(10,60,20,0.2)");
  c.fillStyle = sg; c.fillRect(0, 0, W, H);
  // soft grass texture from value noise (blobs, then fine strokes)
  for (let i = 0; i < 2600; i++) {
    const x = r() * W, y = (0.58 + r() * 0.42) * H, rad = 6 + r() * 22;
    const bl = c.createRadialGradient(x, y, 0, x, y, rad);
    const warm = r() < 0.5;
    bl.addColorStop(0, warm ? "rgba(230,255,120,0.07)" : "rgba(10,70,20,0.08)"); bl.addColorStop(1, "rgba(0,0,0,0)");
    c.fillStyle = bl; c.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  for (let i = 0; i < 9000; i++) {
    const x = r() * W, y = (0.58 + r() * 0.42) * H;
    const l = 2 + (y / H - 0.58) * 14 * r();
    c.strokeStyle = r() < 0.5 ? "rgba(255,255,170,0.09)" : "rgba(10,60,10,0.10)";
    c.lineWidth = 1;
    c.beginPath(); c.moveTo(x, y); c.lineTo(x + (r() - 0.5) * 3, y - l); c.stroke();
  }
  // a lighter ridge on the crest of the front hill
  c.lineWidth = 5; c.strokeStyle = "rgba(235,255,150,0.30)";
  c.beginPath(); for (let i = 0; i <= W; i += 4) { const y = near(i / W) * H + 3; i ? c.lineTo(i, y) : c.moveTo(i, y); } c.stroke();
  c.restore();
  // haze at the horizon, over both hills
  c.save(); path(c, far); c.clip();
  const hz = c.createLinearGradient(0, 0.5 * H, 0, 0.7 * H);
  hz.addColorStop(0, "rgba(205,225,245,0.55)"); hz.addColorStop(1, "rgba(205,225,245,0)");
  c.fillStyle = hz; c.fillRect(0, 0, W, H);
  c.restore();
  return { ground: g, mask: m };
}
