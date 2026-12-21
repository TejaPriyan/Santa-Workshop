# Changelog

All notable changes to Santa's Voxel Workshop are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [2.0.0] - 2026-12-21

### Added

- **Modular ES architecture:** Split the original monolithic `index.html` into 17 clean zero-dependency ES modules under `js/` plus `css/ui.css`, with an ES import map for `three@0.160.0` and `three/addons/`.
- **Procedural Web Audio soundscape (`js/audio.js`):** Lazy `AudioContext` initialization, master glue/limiter/zero-DC soft-clip chain, independent ducking buses, `localStorage` persistence, 5 continuous procedural ambient beds (celesta/music-box loop, fireplace crackle, conveyor hum, weather-responsive wind, distance-scaled train chug), and 19 rate-limited SFX events.
- **Dynamic weather & time-of-day (`js/weather.js`, `js/sky.js`, `js/particles.js`):** Smooth linear-RGB transitions across `night`, `twilight`, `day`, and `blizzard` presets, cyclic `autoCycle` mode, manual time-of-day scrub slider, dynamic lamp scaling, and wind/density-driven shader snow with softened workshop cutaway.
- **Frosted-voxel HUD & Control Drawer (`js/ui.js`, `css/ui.css`):** Collapsible 5-tab panel (`Director`, `Events`, `Wish`, `Tycoon`, `Capture`), toast notification stack, full keyboard shortcuts, responsive mobile drawer, ARIA accessibility, `prefers-reduced-motion` support, and `?mode=overlay` for OBS / Wallpaper Engine.
- **World expansions (`js/world.js`):** Automated railroad level crossing (`CROSSING_Z = 45.7935`) with lowering red/white gates and flashing lamps, 5 animated frozen-pond skaters, and 3 new North Pole landmarks (Santa's Cozy Cottage, Reindeer Stables with paddock, North Pole Post Office with mailbox & candy-cane sign).
- **Production & Wish system (`js/production.js`):** Expanded toy recipes to 5 types (robot, teddy, race car, rocket, mini-train) plus `spawnWish(name, color)` with 18-character CanvasTexture gift badges and automatic texture disposal.
- **Tycoon Mode (`js/main.js`, `js/elves.js`, `js/machines.js`, `js/sleigh.js`):** Optional persisted progression loop with coins, delivery quota/level-ups, 4 station upgrades (`Conveyor Speed`, `Hopper Rate`, `Paint & Wrap`, `Sleigh Capacity`), up to 12 hireable extra elves, and 3D raycast click-to-fix on the jammed alarm beacon.
- **Capture & camera tools (`js/camera.js`, `js/main.js`):** Jump-free `Director` ↔ `OrbitControls` Free-Cam handoff, landmark camera shots (`crossing`, `skaters`, `cottage`, `stables`, `post-office`), up-to-4K PNG screenshot export, and WebM `MediaRecorder` clip capture.
- **PWA, SEO/GEO/AEO & repository standards:** `manifest.json`, network-first `sw.js` (`voxel-workshop-v3`), `about.html` companion guide/FAQ, `robots.txt`, `sitemap.xml`, `llms.txt`, `llms-full.txt`, `humans.txt`, `.well-known/security.txt`, `vercel.json` headers/caching/CSP, `scripts/verify.mjs`, MIT `LICENSE`, GitHub templates/CI workflow, and community docs.

### Fixed

- Missing `import * as THREE from 'three'` in `js/world.js` that crashed scene boot, and `...sp` object spread overwriting the skater `scarf` Mesh reference in `buildSkaters()`.
- Buried floor paint splats (`y = 0.02` → `FY + 0.015 = 0.265`) and brittle station check in `js/incidents.js`.
- Overlapping stacked gift boxes, conveyor slat wrap gap (`NSL = 109`, `SLAT_PITCH = BL / NSL`), mismatched festoon glow halo colors, and missing hanging cable segments in `js/workshop.js`.
- Road exclusion extended past southern lamps (`z < 125`) and snow-drift exclusions checking both `HOUSES` and frozen pond in `js/world.js`.
- Incoming sleigh landing trajectory raised to clear back dock railing (`y = 6.355` at `z = -4`, `+3.5m` clearance), sparkle trail direction aligned opposite actual heading, and dynamic sleigh capacity wired.
- Elf clipping positions nudged, frame-rate-independent leg damping applied, and orthogonal aisle waypoint routing added in `js/elves.js`.
- All particle emitters (fireplace, gantry, bow, paint booth, train headlight, sleigh trails, jam beacon, camera follow) converted to `dt`-scaled accumulators; `Particles` upgraded to dirty-range GPU uploads.
- Countdown now displays `'TONIGHT!'` on Dec 24 and `'MERRY XMAS!'` on Dec 25 before rolling over on Dec 26.
- Removed unused Tailwind browser CDN script and `cursor:none`; added DPI-aware resize, `webglcontextlost`/`restored` handling, inline SVG favicon, and visible `#webglError` fallback overlay.
- Gated UI toasts on actual backend return booleans, exposed `elfCost`, treated parked `'wait'` sleigh state as inactive, and fixed `resetOrbit()` in Director mode.

## [1.0.0] - 2025-12-20

### Added

- Initial single-file `index.html` release featuring the Three.js voxel Santa's Workshop cutaway, 9-stage conveyor line, 23 animated elves, 2 cranes, sleigh & reindeer delivery cycle, North Pole steam train, village houses, aurora sky dome, falling snow shader, random jam/paint incidents, and auto-switching Director camera.
