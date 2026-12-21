# Contributing to Santa's Voxel Workshop

Thank you for helping keep the North Pole running smoothly! Contributions of bug fixes, performance improvements, voxel props, soundscapes, camera shots, and documentation updates are all welcome.

## Local Setup

No build step or `npm install` is required — the app runs purely with native ES modules and Three.js r160 loaded via import map.

```bash
git clone https://github.com/TejaPriyan/Santa-Workshop.git
cd Santa-Workshop
npm run dev
# Open http://127.0.0.1:8765/
```

If you prefer Node over Python, any static HTTP server works (`npx serve .`, VS Code Live Server, etc.). Opening `index.html` over `file://` will block ES modules and Service Worker registration.

## Module Map

| File | Responsibility |
| --- | --- |
| `js/main.js` | Bootstrap, simulation loop, Tycoon state, raycast click-to-fix, capture/recording, SW registration |
| `js/utils.js` | Math/RNG helpers, palettes, conveyor path `BP`/`BSEG`/`BL`, station coordinates `ST` |
| `js/renderer.js` | WebGLRenderer, scene, camera, lazy `OrbitControls`, lights, voxel `Batch` builder, DPI resize |
| `js/particles.js` | Pooled normal/additive GPU particle systems (`P`/`PA`) with dirty-range uploads + shader snow |
| `js/sky.js` | Sky dome shader, stars, moon & halo, aurora curtains |
| `js/weather.js` | Smooth `night`/`twilight`/`day`/`blizzard` transitions, `autoCycle`, time-of-day scrub |
| `js/world.js` | Terrain, mountains, village, church, pond, skaters, level crossing, 3 North Pole landmarks |
| `js/workshop.js` | Floor, walls, roof, clock tower, fireplace, shelves, toy corner, conveyor slats, festoon lights |
| `js/machines.js` | Hoppers, press, paint booth, assembly gantry, QA scanner, boxing/wrap/bow rigs, beacon, crane |
| `js/production.js` | 5 toy recipes, conveyor stage events, custom Wish gift badges, dynamic sleigh sack & counters |
| `js/elves.js` | Animated voxel elf workers, aisle waypoint routing, bucket brigade, hireable Tycoon elves |
| `js/sleigh.js` | Reindeer, sleighs, dock crane loading, takeoff/landing spline trajectories |
| `js/train.js` | North Pole steam locomotive & cars on elliptical track, whistle steam puffs |
| `js/incidents.js` | Random/manual conveyor jams & paint spills, cleanup flow, floor splats |
| `js/camera.js` | Director shots, landmark shots, smooth FOV damping, `Director` ↔ `OrbitControls` handoff |
| `js/audio.js` | Zero-dependency procedural Web Audio engine (5 ambient beds + 19 SFX) |
| `js/ui.js` | Accessible frosted-voxel HUD, 5-tab collapsible drawer, shortcuts, toast stack |
| `css/ui.css` | Stylesheet for HUD, drawer, responsive mobile layout, reduced-motion handling |

## Code Style & Invariants

- Follow `.editorconfig` (UTF-8, LF, 2-space indent).
- Keep the project **zero-dependency** on runtime npm packages and free of CSS framework CDNs.
- Every file under `js/` that references `THREE.` must explicitly import `* as THREE from 'three';`.
- Scale particle emissions and animations by clamped `dt` so 30 Hz, 60 Hz, and 144 Hz monitors behave identically.
- Respect `FY = 0.25` (workshop floor top) for indoor props/splats and keep outdoor landmarks clear of `free()`, the train ellipse, road (`|x| < 6, z = 12..125`), pond, and sleigh flight corridor (`x >= 34`).
- Guard `localStorage`, `window`, and Web Audio APIs cleanly so modules remain testable in Node.
- Keep `sw.js` precache entries in sync with any new local files and bump `CACHE_NAME` when cached assets change.

## Verification

Before opening a pull request, run the repository verification suite (Node.js 20+):

```bash
npm run verify
```

This runs syntax checks (`node --check`), ES module import/export integrity, `THREE` import auditing, JSON/XML validation, SEO/GEO/AEO metadata checks, and Service Worker precache validation.

## Pull Request Checklist

- [ ] `npm run verify` exits `0` with zero errors.
- [ ] Tested locally at `http://127.0.0.1:8765/` with zero browser console errors.
- [ ] Verified changes don't regress `Director` vs `OrbitControls`, `?mode=overlay`, mobile viewport (`<= 600px`), or `prefers-reduced-motion`.
- [ ] Updated `CHANGELOG.md` and `README.md` (or `about.html` / `llms*.txt`) if user-facing features changed.
- [ ] No unrelated edits, stray temporary files, or secret tokens committed.
