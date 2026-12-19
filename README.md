# greyos-site

The GreyOS microsite: home page, install page, and a browser demo.

The demo runs Alpine Linux for aarch64 in the browser. It uses
[unkernel](https://github.com/pithings/unkernel) (WebAssembly kernel and an aarch64 emulator).
The browser must support JSPI: Chrome or Edge 137 or later, Firefox 153 or later.

    npm ci
    npm run distro     # fetch the Alpine image (checked by hash)
    npm run dev        # http://localhost:5180
    npm run build      # static site in dist/

## Live background page

`live-background/index.html` is the microsite for the Win-TC live wallpaper. It has a live WebGL 2
demo with a control panel. The scene is **not** a copy of its own: the shaders and the numbers come
from the Win-TC repository (`wallpaper/clouds`). `scripts/sync-win-tc.mjs` copies them into
`src/live/vendor/` from a commit, and writes the commit in the header of each file:

```bash
node scripts/sync-win-tc.mjs <win-tc checkout> <commit>     # first sync: d5df6fa (PR 213)
```

| File | What |
|---|---|
| `vendor/clouds.frag`, `quad.vert` | The scene shader of the Go demo and the wallpaper. Two patches only (see `SCENE_PATCHES` in the script): the photo sampler is renamed `uGround`, and `uBlue` (a plain blue sky) is added |
| `vendor/rain.frag` | The second pass: rain, drops, fog and snow. The page does not have the CPU drop simulation (`uUseMap` is 0), so the shader draws its own drops |
| `vendor/birds.layer.frag` | `layers/32-birds.frag` of the wallpaper (GLSL ES 1.00), wrapped like `wallpaper/layers.go` does |
| `vendor/noise.js`, `vendor/params.json` | The noise tile, the default of each parameter, the 12 weather keys of the tour, and the flag palettes. `params.json` is made from `params.go`, `tour.go` and `schedule.go` |
| `model.js` | What the Go demo does with those numbers: weather fade, wind, churn, overcast, snow cover, thunder |
| `app.js` | The host: the pass order of the Go demo (scene, birds, rain), the panel, frame rate and render size control |
| `ground.js` | **The hill.** The desktop uses a photo and a sky mask that this site does not have. This file draws a hill with a 2D canvas (the "ground provider"). Anything that returns a ground canvas and a mask canvas can replace it |

Site limits that the desktop does not have: lightning is one soft pulse with a peak of 0.3
(`model.js`, `FLASH_PEAK` in `app.js`), and the page has no fly-by craft. The sky is blue by default.
The checkbox "Show the GreyOS flag in the sky" gives the sky of the desktop. The weather buttons are
the buttons of the Go demo. `?debug` gives `window.greyLive`; `greyLive.tourAt(t)` draws the frame of
the Go tour at time t (used to compare with `clouds-gl -tour -shots`).

No sound, no external file, no framework. The page stops in a hidden tab, starts paused when the
device asks for less motion, and lowers the render size and the frame rate when it is slow.

The poster `public/img/live-background-poster.jpg` is a frame of the demo itself. It shows when
WebGL 2 is missing.

Host notes: serve `distros/alpine.bin` with HTTP range support and without compression.
Add the COOP and COEP headers (see `vite.config.js`) to let the demo use more than one CPU.

GitHub Pages: `.github/workflows/pages.yml` builds and deploys it (set Pages source to "GitHub Actions"). Pages cannot send COOP and COEP, so the demo runs on one CPU there; it was tested without those headers.

Updates: CI builds on each push and every Monday. `npm run update` takes the newest unkernel.
