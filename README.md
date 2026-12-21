<div align="center">

<img src="assets/og-preview.png" alt="Santa's Voxel Workshop — Interactive 3D North Pole Simulation" width="100%" />

# Santa's Voxel Workshop

**An interactive, zero-dependency 3D North Pole simulation built with Three.js, procedural Web Audio, dynamic Arctic weather, Tycoon Mode, custom Wish gifts, and offline PWA support.**

[![Live Demo](https://img.shields.io/badge/Live%20Demo-santa--workshop.vercel.app-ffd45e?style=for-the-badge&logo=vercel&logoColor=050a18)](https://santa-workshop-wine.vercel.app)
[![License: MIT](https://img.shields.io/badge/License-MIT-80ed99?style=for-the-badge)](LICENSE)
[![Three.js r160](https://img.shields.io/badge/Three.js-r160.0-4cc9f0?style=for-the-badge&logo=threedotjs&logoColor=white)](https://threejs.org/)
[![CI Verify](https://github.com/TejaPriyan/Santa-Workshop/actions/workflows/ci.yml/badge.svg)](https://github.com/TejaPriyan/Santa-Workshop/actions/workflows/ci.yml)
[![Zero Dependencies](https://img.shields.io/badge/Runtime%20Deps-0-ff6b6b?style=for-the-badge)](#architecture)

[**Launch Live Demo**](https://santa-workshop-wine.vercel.app) · [**Companion Guide & FAQ**](https://santa-workshop-wine.vercel.app/about.html) · [**Report a Bug**](https://github.com/TejaPriyan/Santa-Workshop/issues/new?template=bug_report.yml) · [**Request a Feature**](https://github.com/TejaPriyan/Santa-Workshop/issues/new?template=feature_request.yml)

</div>

---

## Overview

Santa's Voxel Workshop runs a bustling cutaway toy factory in the browser with no build step, no tracking, and zero external runtime npm packages. Watch **23+ animated elves** keep a 9-stage conveyor belt humming through hammers, paint sprays, assembly gantries, QA scanners, boxing, gift wrapping, ribbon bows, and a bucket brigade loading Santa's sleigh — all surrounded by a living Arctic village with a steam train, level crossing, frozen-pond skaters, glowing aurora sky, and cozy procedural soundscape.

## Features

- **9-Stage Automated Toy Line & 5 Toy Recipes:** Hoppers, stamping press, paint booth, robotic assembly gantry, laser QA scanner, boxing machine, gift wrap station, bow maker, and loading chute producing **robots, teddy bears, race cars, rockets, and mini-trains**.
- **23+ Elves with Smart Aisle Routing:** Floor crews, patrol carriers, and a 5-elf bucket brigade dynamically route around conveyor rows and machines when rushing to jams or paint spills.
- **Sleigh, Reindeer & Dual Cranes:** Overhead indoor stock crane and dock loading crane hoist packed sacks onto Santa's reindeer-drawn sleigh, which launches and lands on smooth spline trajectories with heading-aligned sparkle trails.
- **Living North Pole Village:** Stepped voxel village houses, church spire, mountains, steam locomotive circling the elliptical track, automated **railroad level crossing** (lowering red/white gates + flashing lamps), **5 frozen-pond figure skaters**, **Santa's Cozy Cottage**, **Reindeer Stables**, and the **North Pole Post Office** with candy-cane sign.
- **Dynamic Weather & Time of Day:** Smooth linear-RGB transitions between **Night**, **Twilight**, **Day**, and **Blizzard** modes, cyclic **Auto Cycle**, and a manual **Time-of-Day** scrub slider driving sky shaders, aurora, fog, snow density/wind, stars, moon, and workshop lamp intensity.
- **Procedural Web Audio Soundscape:** Zero-asset, lazy-unlocked Web Audio API mixer with glue compressor, limiter, and zero-DC soft clipper. Features **5 ambient beds** (music-box/celesta holiday loop, fireplace crackle, conveyor hum, weather-responsive wind, distance-scaled train chug) and **19 rate-limited SFX**.
- **Custom Wish Gifts:** Send personalized presents (up to 18-character recipient label + 8 color swatches) down the belt carrying crisp floating `CanvasTexture` name badges.
- **Optional Tycoon Mode:** Persisted in `localStorage` (`voxelWorkshop.tycoon.v1`). Earn coins from toys, sacks, wishes, takeoffs, and clicking the jammed alarm beacon in 3D; hit delivery quotas; upgrade **Conveyor Speed**, **Hopper Rate**, **Paint & Wrap**, and **Sleigh Capacity**; and hire up to **12 extra elves** (35 total).
- **Director & Free-Cam (`OrbitControls`):** 23 cinematic shots (including landmark views for the crossing, skaters, cottage, stables, and post office) plus seamless jump-free switching to free orbit controls.
- **Capture & Stream Ready:** Built-in up-to-**4K PNG screenshot export**, **WebM clip recording** (`MediaRecorder`), and clean **`?mode=overlay`** mode for OBS / Wallpaper Engine.
- **Installable Offline PWA:** `manifest.json` + network-first Service Worker (`sw.js`) for fast reloads and offline resilience.

## Controls & Keyboard Shortcuts

Click the compact **`Controls [?]`** pill in the top-right corner to expand the 5-tab drawer (**Director**, **Events**, **Wish**, **Tycoon**, **Capture**). Keyboard shortcuts are automatically ignored while typing inside inputs.

| Key | Action |
| --- | --- |
| `Space` | Pause / resume simulation |
| `M` | Toggle audio mute |
| `H` | Hide / show HUD |
| `F` | Toggle **Director** ↔ **Free-Cam (`OrbitControls`)** |
| `R` | Reset view (`WIDE` shot in Director / default pose in Free-Cam) |
| `J` | Trigger conveyor jam incident |
| `P` | Trigger paint booth spill incident |
| `L` | Launch sleigh (when parked on dock) |
| `W` | Blow North Pole train whistle |
| `1` – `9` | Jump to camera shots 1–9 |
| `?` | Toggle Control Drawer open / closed |
| `Esc` | Close Control Drawer |

### Stream Overlay, Wishes, Tycoon & Audio Tips

- **OBS / Wallpaper Engine:** Append `?mode=overlay` to the URL (e.g. `https://santa-workshop-wine.vercel.app/?mode=overlay`) to hide the control drawer and display a minimal broadcast-friendly HUD.
- **Wish Gifts:** Open the **Wish** tab, type a recipient name (max 18 chars), pick a ribbon/wrap color swatch, and press **Send Gift**. Badges are rendered purely in local canvas memory and disposed when delivered.
- **Tycoon Mode:** Enable **Tycoon Mode** in the **Tycoon** tab. When a jam occurs, click the flashing red alarm beacon directly in the 3D scene (or use **Fix Active Jam**) to clear it for bonus coins.
- **Weather & Audio:** Audio stays muted/uninitialized until your first click or keypress (browser autoplay policy). Volume and mute preferences persist locally in `localStorage`.

## Architecture

No bundler, no framework, no runtime dependencies — just native ES modules loaded via import map (`three@0.160.0` + `three/addons/` from jsDelivr):

```text
Santa-Workshop/
├── index.html                  # App shell, import map, SEO/GEO/AEO head & JSON-LD
├── about.html                  # Companion documentation, features & FAQ page
├── css/
│   └── ui.css                  # Frosted-voxel HUD, drawer, mobile & reduced-motion styles
├── js/
│   ├── main.js                 # Bootstrap, sim loop, Tycoon state, raycast, capture, SW
│   ├── utils.js                # Math/RNG, palettes, conveyor path & station constants
│   ├── renderer.js             # WebGLRenderer, scene, camera, OrbitControls, lights, Batch
│   ├── particles.js            # Dirty-range GPU particle pools (P/PA) + wind-driven snow
│   ├── sky.js                  # Atmospheric sky dome, stars, moon/halo & aurora curtains
│   ├── weather.js              # Night/twilight/day/blizzard presets & time-of-day cycle
│   ├── world.js                # Village, church, crossing, skaters & 3 North Pole landmarks
│   ├── workshop.js             # Cutaway building, clock tower, fireplace, slats & festoons
│   ├── machines.js             # Hoppers, press, booth, gantry, QA, wrap, bow, beacon, crane
│   ├── production.js           # 5 toy recipes, stage events, Wish badges, sack & counters
│   ├── elves.js                # 23+ animated elves, aisle routing & bucket brigade
│   ├── sleigh.js               # Reindeer, sleighs, dock crane & takeoff/landing splines
│   ├── train.js                # Steam locomotive/cars, track traversal & whistle puffs
│   ├── incidents.js            # Jam & paint spill lifecycle, floor splats & click-to-fix
│   ├── camera.js               # Director/landmark shots & seamless OrbitControls handoff
│   ├── audio.js                # Procedural Web Audio engine (5 ambient beds + 19 SFX)
│   └── ui.js                   # 5-tab accessible drawer, shortcuts & toast notifications
├── assets/                     # OG preview banner & PWA icons
├── scripts/
│   └── verify.mjs              # Zero-dep CI verifier (syntax, ESM graph, JSON/XML, SEO, SW)
├── manifest.json               # Web App Manifest
├── sw.js                       # Network-first Service Worker
├── vercel.json                 # Vercel headers, CSP, MIME types & cache rules
├── robots.txt                  # Search & AI/GEO crawler directives
├── sitemap.xml                 # XML sitemap (/ and /about.html)
├── llms.txt & llms-full.txt    # Structured context for AI answer engines
├── humans.txt                  # Project credits
└── .well-known/security.txt    # Security contact metadata
```

## Local Development & Verification

Prerequisites: Python 3 (or any static HTTP server) for local serving, and Node.js 20+ for verification.

```bash
# 1. Clone the repository
git clone https://github.com/TejaPriyan/Santa-Workshop.git
cd Santa-Workshop

# 2. Serve locally over HTTP (required for ES modules & Service Worker)
npm run dev
# Visit http://127.0.0.1:8765/

# 3. Run full static, module-graph, schema & asset verification
npm run verify
```

## SEO, GEO & AEO Readiness

This repository ships ready for search engines, social previews, and AI answer engines:

- Rich Open Graph / Twitter Card metadata, canonical links, and Schema.org JSON-LD (`WebSite`, `Person`, `WebApplication`, `FAQPage`, `HowTo`) in `index.html`.
- Companion `about.html` documentation & FAQ page with structured data.
- `robots.txt` explicitly welcoming major search and AI crawlers, `sitemap.xml`, `llms.txt`, `llms-full.txt`, `humans.txt`, and `.well-known/security.txt`.

## Deploying to Vercel

This is a static site with zero build step (`vercel.json` handles headers, CSP, MIME types, and caching automatically):

1. Import `TejaPriyan/Santa-Workshop` in [Vercel](https://vercel.com/new).
2. Leave **Framework Preset** as **Other**, **Build Command** empty, and **Output Directory** as `.`.
3. Click **Deploy** — updates pushed to `main` deploy automatically.

## Contributing & License

Contributions are welcome! Please read [CONTRIBUTING.md](CONTRIBUTING.md) and our [Code of Conduct](CODE_OF_CONDUCT.md). For security issues, see [SECURITY.md](SECURITY.md).

Licensed under the [MIT License](LICENSE) — Copyright © 2026 **Teja Priyan**.
