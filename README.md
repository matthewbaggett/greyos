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

`live-background/index.html` is the microsite for the Win-TC live wallpaper (clouds, cloud
shadows, birds, weather, themes). It has a live WebGL 2 demo with a control panel. The code is in
`src/live/`:

| File | What |
|---|---|
| `shaders/scene.frag`, `shaders/quad.vert` | The scene shader of the wallpaper (`wallpaper/clouds/shaders/clouds.frag`): flag sky, clouds, cirrus, cloud shadows on the ground, god rays. Changed: no photo, no snow, stars added |
| `shaders/birds.frag` | `32-birds.frag` of the wallpaper, in GLSL ES 3.00, with a seed and an age from the page |
| `noise.js` | The cloud noise tile (the same bytes as the wallpaper) |
| `ground.js` | The hill and the sky mask, drawn with a 2D canvas. No third-party picture |
| `presets.js` | Weathers and themes. The storm is the wallpaper preset (wind 22 m/s, time scale 40, churn 0.6) |
| `app.js` | The loop, the panel, the frame rate and render size control, the lightning limits |

No sound, no external file, no framework. The page stops in a hidden tab, starts paused when the
device asks for less motion, and lowers the render size and the frame rate when it is slow.
Lightning: one soft pulse (peak 0.3), at least 3.5 s apart. Add `?debug` to the URL for a small
`window.greyLive` object (used for screenshots and tests).

The poster `public/img/live-background-poster.jpg` is a frame of the demo itself. It shows when
WebGL 2 is missing.

Host notes: serve `distros/alpine.bin` with HTTP range support and without compression.
Add the COOP and COEP headers (see `vite.config.js`) to let the demo use more than one CPU.

GitHub Pages: `.github/workflows/pages.yml` builds and deploys it (set Pages source to "GitHub Actions"). Pages cannot send COOP and COEP, so the demo runs on one CPU there; it was tested without those headers.

Updates: CI builds on each push and every Monday. `npm run update` takes the newest unkernel.
