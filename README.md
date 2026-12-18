# greyos-site

The GreyOS microsite: home page, install page, and a browser demo.

The demo runs Alpine Linux for aarch64 in the browser. It uses
[unkernel](https://github.com/pithings/unkernel) (WebAssembly kernel and an aarch64 emulator).
The browser must support JSPI: Chrome or Edge 137 or later, Firefox 153 or later.

    npm ci
    npm run distro     # fetch the Alpine image (checked by hash)
    npm run dev        # http://localhost:5180
    npm run build      # static site in dist/

Host notes: serve `distros/alpine.bin` with HTTP range support and without compression.
Add the COOP and COEP headers (see `vite.config.js`) to let the demo use more than one CPU.

GitHub Pages: `.github/workflows/pages.yml` builds and deploys it (set Pages source to "GitHub Actions"). Pages cannot send COOP and COEP, so the demo runs on one CPU there; it was tested without those headers.

Updates: CI builds on each push and every Monday. `npm run update` takes the newest unkernel.
