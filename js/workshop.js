import * as THREE from 'three';
import {
  TAU, rnd, pick, lerp, srnd, spick, PAL, FY, YB, CL, BV,
  TIMBER, PLANK, PLASTER, STONE, STEEL, DSTEEL, YEL, SNOW, WINC, BSEG, BL, pathAt,
} from './utils.js';
import { scene, S, G, unitGeo, vox, bas, fireLight, updaters } from './renderer.js';
import { PA, GL, smokers } from './particles.js';
import { lamp } from './world.js';

/* ============================== workshop exports ============================== */
export const CLOCKS = [];
export const flames = [];
export const bulbList = [];
export const bulbLines = [];
export let slats = null;
export let NSL = 0;
export let SLAT_PITCH = 0;
export let bulbs = null;
export let bulbMat = null;
export let bulbCables = null;
export let bulbCol = [];
export let meshS = null;
export let meshG = null;

/* ============================== workshop builders ============================== */
export function wallRun(axis, fixed, c0, c1, n, out) {
  const t = 1;
  const H = 10;
  const pw = 1.2;
  const L = c1 - c0;
  const put = (a, b, y0, h, col, th = t) => {
    const c = (a + b) / 2;
    const len = b - a;
    S.box(axis === 'x' ? c : fixed, y0, axis === 'x' ? fixed : c, axis === 'x' ? len : th, h, axis === 'x' ? th : len, col);
  };
  const putG = (a, b, y0, h, col, th) => {
    const c = (a + b) / 2;
    const len = b - a;
    G.box(axis === 'x' ? c : fixed, y0, axis === 'x' ? fixed : c, axis === 'x' ? len : th, h, axis === 'x' ? th : len, col, 0, 0);
  };
  if (n === 0) {
    put(c0, c1, 0, H, PLASTER);
    put(c0, c1, 0, 3.2, PLANK, t + 0.12);
    return;
  }
  const ww = (L - (n + 1) * pw) / n;
  for (let i = 0; i <= n; i++) {
    const a = c0 + i * (ww + pw);
    put(a, a + pw, 0, H, TIMBER, t + 0.3);
  }
  for (let i = 0; i < n; i++) {
    const a = c0 + pw + i * (ww + pw);
    const b = a + ww;
    const c = (a + b) / 2;
    put(a, b, 0, 4.2, PLANK);
    put(a, b, 8.2, 1.8, PLASTER);
    putG(a + 0.1, b - 0.1, 4.3, 3.9, spick(WINC), 0.3);
    put(c - 0.12, c + 0.12, 4.2, 4.0, 0x3b2a20, t + 0.16);
    put(a, b, 6.15, 0.22, 0x3b2a20, t + 0.16);
    put(a - 0.2, b + 0.2, 4.0, 0.3, 0x3b2a20, t + 0.5);
    const o = out * (t / 2 + 1.5);
    GL.push({ x: axis === 'x' ? c : fixed + o, y: 6.2, z: axis === 'x' ? fixed + o : c, c: 0xffa83a, s: 13 });
  }
}

export function clockFace(cx, cy, cz, ry) {
  const cs = Math.cos(ry);
  const sn = Math.sin(ry);
  const cell = 0.66;
  const Bx = (lx, ly, lz, w, h, d, c, gl) => {
    (gl ? G : S).box(cx + lx * cs + lz * sn, cy + ly - h / 2, cz - lx * sn + lz * cs, w, h, d, c, ry, 0);
  };
  for (let i = -8; i <= 8; i++) {
    for (let j = -8; j <= 8; j++) {
      const r = Math.hypot(i, j) * cell;
      if (r > 5.5) continue;
      Bx(i * cell, j * cell, 0, cell, cell, 0.5, r > 4.8 ? 0xd9a82b : 0xf3e9c4, true);
    }
  }
  for (let k = 0; k < 12; k++) {
    const a = (k * Math.PI) / 6;
    const big = k % 3 === 0;
    const w = big ? 0.8 : 0.5;
    Bx(Math.sin(a) * 4.0, Math.cos(a) * 4.0, 0.3, w, w, 0.3, 0x2a2018, false);
  }
  const g = new THREE.Group();
  g.position.set(cx, cy, cz);
  g.rotation.y = ry;
  scene.add(g);
  const mk = (len, w, col, z) => {
    const h = new THREE.Group();
    h.position.z = z;
    g.add(h);
    vox(h, 0, -0.9, 0, w, len + 0.9, 0.25, col, false);
    return h;
  };
  CLOCKS.push({
    hour: mk(2.7, 0.55, 0x2a2018, 0.45),
    min: mk(4.0, 0.42, 0x2a2018, 0.65),
    sec: mk(4.4, 0.14, 0xc1121f, 0.85),
  });
}

export function shelfRun(ax, fixed, a, b) {
  const lv = [0.25, 1.55, 2.85];
  for (const y0 of lv) {
    const mid = (a + b) / 2;
    const len = b - a;
    if (ax === 'x') S.box(mid, y0, fixed, len, 0.18, 1.0, PLANK);
    else S.box(fixed, y0, mid, 1.0, 0.18, len, PLANK);
    let p = a + 0.3;
    while (p < b - 1) {
      const w = srnd(0.8, 1.6);
      const h = srnd(0.6, 1.1);
      const kind = srnd();
      const px = ax === 'x' ? p + w / 2 : fixed;
      const pz = ax === 'x' ? fixed : p + w / 2;
      if (kind < 0.2) {
        S.box(px, y0 + 0.18, pz, 0.9, 0.8, 0.8, 0x9a6a3a);
        S.box(px, y0 + 0.98, pz, 0.7, 0.6, 0.6, 0x9a6a3a);
        S.box(px - 0.25, y0 + 1.5, pz, 0.2, 0.25, 0.2, 0x9a6a3a);
        S.box(px + 0.25, y0 + 1.5, pz, 0.2, 0.25, 0.2, 0x9a6a3a);
      } else if (kind < 0.35) {
        S.box(px, y0 + 0.18, pz, 0.9, 0.9, 0.9, spick(PAL), 0.6);
      } else {
        S.box(px, y0 + 0.18, pz, w, h, 0.8, spick(PAL));
        S.box(px, y0 + 0.18 + h * 0.45, pz, w + 0.02, 0.14, 0.82, 0xf4f4f4, 0, 0.02);
      }
      p += w + srnd(0.1, 0.5);
    }
  }
  // Ensure an upright post always lands cleanly at both `a` and `b`.
  const placePost = (pos) => {
    if (ax === 'x') S.box(pos, 0.25, fixed, 0.25, 3.9, 1.0, TIMBER);
    else S.box(fixed, 0.25, pos, 1.0, 3.9, 0.25, TIMBER);
  };
  let lastP = a;
  for (let p = a; p <= b + 0.01; p += 4.2) {
    placePost(p);
    lastP = p;
  }
  if (Math.abs(b - lastP) > 0.2) {
    placePost(b);
  }
}

export function bulbLine(x0, y0, z0, x1, y1, z1, n, spans, sag) {
  const line = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const pt = [lerp(x0, x1, u), lerp(y0, y1, u) - sag * Math.sin(Math.PI * ((u * spans) % 1)), lerp(z0, z1, u)];
    bulbList.push(pt);
    line.push(pt);
  }
  bulbLines.push(line);
}

let _built = false;

export function buildWorkshop() {
  if (_built) return { CLOCKS, flames, slats, NSL, SLAT_PITCH, bulbList, bulbs, bulbMat, bulbCables, bulbCol };
  _built = true;

  // floor
  for (let i = 0; i < 20; i++) {
    S.box(-19.5 + 0.975 + i * 1.95, -0.2, 0, 1.9, 0.45, 27, i % 2 ? 0x8c5d38 : 0x9a6a40, 0, 0.04);
  }

  // walls
  wallRun('x', -13, -19.5, 19.5, 5, -1);
  wallRun('z', -19, -13.5, 13.5, 4, -1);
  wallRun('z', 19, -13.5, 3.5, 3, 1);
  wallRun('z', 19, 8.5, 13.5, 0, 1);
  S.box(19, 5, 6, 1.2, 5, 5.2, PLASTER);
  S.box(19, 4.6, 6, 1.5, 0.5, 5.6, TIMBER);
  for (const sz of [-1, 1]) S.box(19, 0, 6 + sz * 2.8, 0.7, 5.2, 0.5, TIMBER);

  // south low wall + posts
  for (let i = 0; i <= 6; i++) S.box(-19 + i * 6.333, 0, 13, 1.2, 10, 1.2, TIMBER);
  for (let i = 0; i < 6; i++) {
    const c = -19 + 3.1665 + i * 6.333;
    S.box(c, 0, 13, 5.1, 2.6, 1.0, PLANK);
    S.box(c, 2.6, 13, 5.2, 0.5, 1.2, SNOW, 0, 0.02);
    S.box(c, 0.9, 13, 4.9, 0.3, 1.1, TIMBER);
  }
  S.box(0, 9.2, 13, 40, 0.8, 1.2, TIMBER);

  // roof (back strip) and beams
  S.box(0, 10, -11.7, 43.5, 0.8, 4.8, 0x5b3326);
  S.box(0, 10.8, -11.7, 44, 0.9, 5.2, SNOW, 0, 0.03);
  for (let i = 0; i <= 6; i++) {
    const x = -19 + i * 6.333;
    S.box(x, 9.3, 1.6, 0.9, 0.8, 24.2, TIMBER);
    S.box(x, 10.1, 1.6, 0.9, 0.3, 24.2, SNOW, 0, 0.02);
  }
  S.box(0, 9.3, 2, 38, 0.7, 0.7, TIMBER);
  S.box(0, 9.3, -9.6, 38, 0.7, 0.7, TIMBER);
  S.box(0, 8.4, -12.0, 38.5, 0.4, 0.6, STEEL);
  S.box(0, 8.4, 12.2, 38.5, 0.4, 0.6, STEEL);

  // clock tower
  S.box(0, 0, -17.3, 14, 31, 7.6, 0xd9c7a0);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      S.box(sx * 6.6, 0, -17.3 + sz * 3.5, 1.0, 31.2, 1.0, TIMBER);
    }
  }
  for (let y = 6; y < 31; y += 8) S.box(0, y, -17.3, 14.3, 0.8, 7.9, TIMBER);
  for (let i = 0; i < 9; i++) S.box(0, 31 + i, -17.3, 15.6 - 1.7 * i, 1.0, 8.9 - 0.95 * i, i % 2 ? 0x7a2626 : 0x8e2f2f);
  for (let i = 0; i < 9; i++) S.box(0, 31.85 + i, -17.3, Math.max(0.4, 15.8 - 1.7 * i), 0.3, Math.max(0.4, 9.1 - 0.95 * i), SNOW, 0, 0.02);
  S.box(0, 40, -17.3, 0.3, 3, 0.3, YEL);
  G.box(0, 43, -17.3, 1.4, 1.4, 0.5, 0xffd45e, 0, 0);
  GL.push({ x: 0, y: 43.6, z: -16.5, c: 0xffd45e, s: 12 });
  for (let k = -2; k <= 2; k++) G.box(k * 2.4, 27.6, -13.45, 1.1, 2.6, 0.15, 0xffc766, 0, 0);
  GL.push({ x: 0, y: 28.5, z: -12.2, c: 0xffa83a, s: 26 });

  clockFace(0, 21.5, -13.3, 0);
  clockFace(7.2, 21.5, -17.3, Math.PI / 2);
  clockFace(-7.2, 21.5, -17.3, -Math.PI / 2);

  // fireplace
  S.box(12, FY, -11.5, 4.8, 4.4, 2.2, STONE, 0, 0.1);
  S.box(12, FY + 0.3, -10.35, 2.7, 2.4, 0.3, 0x120c0a, 0, 0);
  S.box(12, FY + 4.4, -10.75, 5.6, 0.45, 1.7, TIMBER);
  S.box(12, FY + 4.8, -12.7, 3.2, 12.5, 1.7, 0x8f4b3a, 0, 0.08);
  S.box(12, 17.2, -12.7, 3.8, 0.5, 2.3, 0x6d4a3a);
  S.box(12, 17.7, -12.7, 3.9, 0.4, 2.4, SNOW);
  for (let k = 0; k < 5; k++) {
    const x = 10.2 + k * 0.9;
    S.box(x, FY + 3.2, -10.2, 0.4, 1.2, 0.25, k % 2 ? 0xd7263d : 0x2a9d8f);
    S.box(x + 0.15, FY + 3.2, -10.0, 0.35, 0.35, 0.3, 0xffffff);
  }
  smokers.push({ x: 12, y: 18.2, z: -12.7, rate: 5, acc: 0 });

  // shelves
  shelfRun('x', -12.0, -17.5, 8.0);
  shelfRun('z', -18.0, -5.5, 10.5);

  // toy corner
  S.box(11.5, FY, -1, 6.4, 0.08, 5.4, 0xe9c46a);
  S.box(11.5, FY + 0.08, -1, 5.8, 0.06, 4.8, 0xb02a37);
  S.box(9.9, FY + 0.14, -0.2, 2.8, 0.25, 0.5, 0x7a4a2b);
  S.box(9.9, FY + 0.4, -0.2, 1.7, 0.9, 0.7, 0xc58b4a);
  S.box(10.9, FY + 1.0, -0.2, 0.6, 1.0, 0.55, 0xc58b4a);
  S.box(11.2, FY + 1.9, -0.2, 0.25, 0.5, 0.15, 0x3a2412);
  S.box(9.0, FY + 1.2, -0.2, 0.3, 0.7, 0.2, 0x3a2412);
  S.box(13.2, FY + 0.1, -2.3, 1.7, 1.3, 1.7, 0xd7263d);
  S.box(13.2, FY + 1.4, -2.3, 1.8, 0.12, 1.8, 0xf4f4f4);
  S.box(12.8, FY + 1.5, -2.3, 0.12, 0.9, 0.12, 0xe9c46a);
  S.box(13.6, FY + 1.5, -2.2, 0.12, 0.9, 0.12, 0xe9c46a);
  {
    const cc = [0x2a9d8f, 0xe63946, 0xe9c46a, 0x457b9d, 0x9b5de5];
    for (let i = 0; i < 5; i++) S.box(9.8 + (i % 2) * 0.2, FY + 0.1 + i * 0.9, 1.5, 0.9, 0.9, 0.9, cc[i], i * 0.2);
  }
  S.box(12.3, FY + 0.1, 1.2, 1.2, 1.0, 1.0, 0x8a5a2e);
  S.box(12.3, FY + 1.1, 1.2, 0.9, 0.8, 0.8, 0x8a5a2e);
  S.box(12.3, FY + 1.9, 1.2, 0.3, 0.3, 0.3, 0xf4f4f4);
  S.box(13.3, FY + 0.1, 0.4, 1.3, 0.8, 0.9, 0x3d6fa8, 0.4);

  // pallets & sacks (crane stock)
  S.box(15.5, FY, -6.5, 3.6, 0.3, 3.6, PLANK);
  S.box(-14.5, FY, 10, 3.6, 0.3, 3.6, PLANK);
  for (const [x, z] of [[17.3, -8.3], [17.3, -4.5], [-17.2, 12], [-16, 7.6]]) {
    S.box(x, FY, z, 1.7, 2.0, 1.5, 0xa3733f, srnd(1));
    S.box(x, FY + 2.0, z, 1.0, 0.4, 0.9, 0x8a5f30, 0);
  }
  for (const [x, z] of [[17.4, -11], [16, -11.2], [-17.4, -12]]) {
    S.box(x, FY, z, 1.4, 1.7, 1.4, 0x7a4a2b);
    S.box(x, FY + 0.4, z, 1.5, 0.15, 1.5, 0x2b2f3a);
    S.box(x, FY + 1.2, z, 1.5, 0.15, 1.5, 0x2b2f3a);
  }
  for (let i = 0; i < 3; i++) S.box(16.2, FY + i * 1.3, -2.2 + (i % 2) * 0.2, 1.8, 1.3, 1.8, 0xb98a4e, 0.1 * i);
  // Vertically stacked gift boxes (fixes overlapping z-fighting stack)
  for (let i = 0; i < 4; i++) {
    const ox = i % 2 ? 0.06 : -0.05;
    const oz = i % 2 ? -0.05 : 0.06;
    const sz = 1.6 - i * 0.05;
    S.box(-16.6 + ox, FY + i * 1.1, -5 + oz, sz, 1.1, sz, spick(PAL), 0.1 + i * 0.18);
  }

  // stools
  S.box(-14, FY, -10.7, 1.7, 1.0, 1.7, PLANK);
  S.box(-11, FY, -5.0, 1.7, 1.0, 1.7, PLANK);

  // christmas tree
  {
    const x = 16.4;
    const z = 10.9;
    S.box(x, FY, z, 1.0, 1.4, 1.0, 0x5b3a1e);
    const tiers = [[5.4, 1.8], [4.4, 1.8], [3.4, 1.7], [2.4, 1.6], [1.4, 1.4]];
    let yy = FY + 1.1;
    tiers.forEach(([w, h], i) => {
      S.box(x, yy, z, w, h, w, i % 2 ? 0x1f7a4a : 0x186a3f);
      for (let k = 0; k < 5; k++) {
        const a = srnd(TAU);
        const ox = Math.cos(a) * ((w / 2) * 0.72) * srnd(0.8, 1.1);
        const oz = Math.sin(a) * ((w / 2) * 0.72) * srnd(0.8, 1.1);
        G.box(x + ox, yy + h * 0.3, z + oz, 0.36, 0.36, 0.36, spick(PAL), 0, 0);
      }
      yy += h * 0.75;
    });
    G.box(x, yy + 0.6, z, 0.9, 0.9, 0.5, 0xffd45e, 0, 0);
    GL.push({ x, y: yy + 1, z: z + 0.5, c: 0xffd45e, s: 8 });
    for (let i = 0; i < 5; i++) {
      S.box(x + srnd(-2.2, 2.2), FY, z + srnd(1.6, 3) * (i % 2 ? 1 : -0.4), srnd(0.9, 1.5), srnd(0.8, 1.2), srnd(0.9, 1.5), spick(PAL), srnd(1));
    }
  }

  // sacks near hopper stools / bins
  S.box(-17.2, FY, -10.2, 1.5, 0.9, 1.5, 0x3d6fa8);
  S.box(-17.2, FY + 0.9, -10.2, 1.4, 0.2, 1.4, 0xe9c46a);

  // belt: frame, slats, chute
  for (const g of BSEG) {
    const horiz = Math.abs(g.dx) > 0.5;
    const L = g.L + 2.8;
    const cx = g.x0 + (g.dx * g.L) / 2;
    const cz = g.z0 + (g.dz * g.L) / 2;
    if (horiz) {
      S.box(cx, 1.1, cz, L, 0.45, 2.8, 0x2a2d3a);
      for (const sd of [-1, 1]) S.box(cx, 1.5, cz + sd * 1.45, L, 0.55, 0.25, 0xaeb8c8);
    } else {
      S.box(cx, 1.1, cz, 2.8, 0.45, L, 0x2a2d3a);
      for (const sd of [-1, 1]) S.box(cx + sd * 1.45, 1.5, cz, 0.25, 0.55, L, 0xaeb8c8);
    }
    for (let d = 0; d <= g.L; d += 3.5) {
      const x = g.x0 + g.dx * d;
      const z = g.z0 + g.dz * d;
      for (const sd of [-1, 1]) {
        const px = horiz ? x : x + sd * 1.1;
        const pz = horiz ? z + sd * 1.1 : z;
        S.box(px, FY, pz, 0.4, 0.85, 0.4, 0x5a6272);
      }
    }
  }
  // Seamless slat wrap: NSL * SLAT_PITCH === BL with zero gap.
  NSL = Math.ceil(BL / 0.8);
  SLAT_PITCH = BL / NSL;
  slats = new THREE.InstancedMesh(unitGeo, new THREE.MeshLambertMaterial({ color: 0xffffff }), NSL);
  slats.frustumCulled = false;
  slats.receiveShadow = true;
  scene.add(slats);
  {
    const c = new THREE.Color();
    for (let i = 0; i < NSL; i++) {
      c.set(i % 6 === 0 ? 0xd9a21b : i % 2 ? 0x2b2e3a : 0x353948);
      slats.setColorAt(i, c);
    }
  }
  {
    const dm = new THREE.Object3D();
    const po = {};
    updaters.push((t) => {
      const off = (((t * BV) % SLAT_PITCH) + SLAT_PITCH) % SLAT_PITCH;
      for (let i = 0; i < NSL; i++) {
        let s = (i * SLAT_PITCH + off) % BL;
        if (s < 0) s += BL;
        pathAt(s, po);
        dm.position.set(po.x, YB - 0.15, po.z);
        dm.rotation.y = Math.atan2(po.dx, po.dz);
        dm.scale.set(2.5, 0.15, 0.62);
        dm.updateMatrix();
        slats.setMatrixAt(i, dm.matrix);
      }
      slats.instanceMatrix.needsUpdate = true;
    });
  }

  // chute
  {
    const cg = new THREE.Group();
    cg.position.set(20, 1.42, 6);
    cg.rotation.z = -Math.atan2(0.98, CL);
    scene.add(cg);
    const L = Math.hypot(CL, 0.98);
    vox(cg, L / 2, 0, 0, L, 0.18, 2.8, 0x9ec8e6);
    for (const sd of [-1, 1]) {
      for (let i = 0; i < 8; i++) vox(cg, 0.4 + i * 0.82, 0.15, sd * 1.5, 0.82, 0.6, 0.25, i % 2 ? 0xf4f4f4 : 0xd7263d, false);
    }
    for (let i = 0; i < 4; i++) vox(cg, 1 + i * 1.6, 0.18, 0, 0.1, 0.02, 2.6, 0x6fa8d6, false);
    for (const x of [22.4, 25.2]) {
      const y = lerp(1.5, 0.62, (x - 20) / CL);
      S.box(x, FY, 4.6, 0.4, Math.max(0.1, y - FY - 0.2), 0.4, 0x5a6272);
      S.box(x, FY, 7.4, 0.4, Math.max(0.1, y - FY - 0.2), 0.4, 0x5a6272);
    }
  }

  // dock / bay
  for (let i = 0; i < 14; i++) S.box(20.95 + i * 1.93, -0.2, 11, 1.88, 0.45, 30, i % 2 ? 0x835633 : 0x91623b, 0, 0.04);
  S.box(41, FY, 5, 6.4, 0.05, 10, 0x9e2a2b);
  S.box(41, FY + 0.05, 5, 6.8, 0.04, 10.4, 0xe9c46a, 0, 0);
  S.box(41, FY + 0.07, 5, 6.2, 0.03, 9.8, 0x9e2a2b, 0, 0);
  for (let z = -4; z <= 24; z += 4) S.box(47, FY, z, 0.5, 2.6, 0.5, TIMBER);
  S.box(47, FY + 2.2, 10, 0.4, 0.4, 28.5, TIMBER);
  S.box(47, FY + 1.2, 10, 0.3, 0.3, 28.5, TIMBER);
  for (let x = 20; x <= 47; x += 4.5) S.box(x, FY, -4, 0.5, 2.6, 0.5, TIMBER);
  S.box(33.5, FY + 2.2, -4, 27.5, 0.4, 0.4, TIMBER);
  S.box(33.5, FY + 1.2, -4, 27.5, 0.3, 0.3, TIMBER);
  lamp(22, -3.4, 5);
  lamp(46, -3.4, 5);
  lamp(46, 24, 5);
  for (const [x, z] of [[34, -0.5], [34, 8.5], [44.5, -0.5], [44.5, 8.5]]) {
    S.box(x, FY, z, 0.8, 12.3, 0.8, YEL);
    for (let y = 1; y < 12; y += 2) S.box(x, FY + y, z, 0.86, 0.9, 0.86, 0x2b2f3a, 0, 0);
  }
  S.box(39.25, 12.5, 4, 11.4, 0.7, 0.9, YEL);
  S.box(34, 12.5, 4, 0.9, 0.7, 10, YEL);
  S.box(44.5, 12.5, 4, 0.9, 0.7, 10, YEL);
  S.box(37, FY, 4, 3.4, 0.35, 3.4, PLANK);
  for (const [x, z, s] of [[31, 13, 1.8], [24, 10, 1.5], [27, -1.8, 1.6], [45, -2, 1.6], [24, 16, 1.6]]) {
    S.box(x, FY, z, s, s, s, spick(PAL), srnd(1));
    S.box(x, FY + s * 0.45, z, s + 0.02, 0.2, s + 0.02, 0xf4f4f4);
  }
  S.box(28, FY, -2, 2, 1.2, 2, 0x7a4a2b);

  // festoon lights + thin dark hanging cables connecting consecutive bulbs per line
  bulbLine(-19, 9.4, -3.5, 19, 9.4, -3.5, 42, 6, 1.0);
  bulbLine(-19, 9.4, 8.8, 19, 9.4, 8.8, 42, 6, 1.0);
  bulbLine(-19, 9.4, -9.6, 19, 9.4, -9.6, 42, 6, 1.0);
  bulbLine(21, 4.6, -4, 46, 4.6, -4, 28, 6, 0.7);
  bulbLine(47, 4.6, -4, 47, 4.6, 24, 30, 7, 0.7);

  {
    const segCount = bulbLines.reduce((acc, line) => acc + Math.max(0, line.length - 1), 0);
    bulbCables = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.065, 0.065, 1),
      new THREE.MeshLambertMaterial({ color: 0x1b202b }),
      segCount,
    );
    bulbCables.frustumCulled = false;
    scene.add(bulbCables);
    const dm = new THREE.Object3D();
    const pA = new THREE.Vector3();
    const pB = new THREE.Vector3();
    const mid = new THREE.Vector3();
    let idx = 0;
    for (const line of bulbLines) {
      for (let i = 0; i < line.length - 1; i++) {
        pA.set(line[i][0], line[i][1], line[i][2]);
        pB.set(line[i + 1][0], line[i + 1][1], line[i + 1][2]);
        mid.addVectors(pA, pB).multiplyScalar(0.5);
        dm.position.copy(mid);
        dm.lookAt(pB);
        dm.scale.set(1, 1, pA.distanceTo(pB) + 0.04);
        dm.updateMatrix();
        bulbCables.setMatrixAt(idx++, dm.matrix);
      }
    }
    bulbCables.instanceMatrix.needsUpdate = true;
  }

  bulbMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  bulbs = new THREE.InstancedMesh(unitGeo, bulbMat, bulbList.length);
  bulbs.frustumCulled = false;
  scene.add(bulbs);
  bulbCol = bulbList.map(() => new THREE.Color(pick(PAL)));
  {
    const dm = new THREE.Object3D();
    bulbList.forEach((b, i) => {
      dm.position.set(b[0], b[1] - 0.14, b[2]);
      dm.scale.set(0.3, 0.3, 0.3);
      dm.updateMatrix();
      bulbs.setMatrixAt(i, dm.matrix);
      bulbs.setColorAt(i, bulbCol[i]);
    });
  }
  const _bc2 = new THREE.Color();
  updaters.push((t) => {
    bulbList.forEach((b, i) => {
      const k = 0.45 + 0.55 * Math.max(0, Math.sin(t * 2.6 + i * 1.9));
      _bc2.copy(bulbCol[i]).multiplyScalar(0.35 + k * 1.0);
      bulbs.setColorAt(i, _bc2);
    });
    bulbs.instanceColor.needsUpdate = true;
  });
  // Match each glow halo to its actual bulb color.
  bulbList.forEach((b, i) => {
    if (i % 7 === 0) GL.push({ x: b[0], y: b[1] - 0.04, z: b[2], c: bulbCol[i].getHex(), s: 2.6 });
  });

  // fireplace flames + fireLight flicker + dt-scaled sparks
  for (let i = 0; i < 5; i++) {
    const f = vox(scene, 12 + (i - 2) * 0.45, FY + 0.5, -10.9, 0.55, 1.0, 0.55, bas(pick([0xff7a1a, 0xffa31a, 0xffd23f])), false);
    flames.push(f);
  }
  vox(scene, 12, FY + 0.4, -10.9, 2.2, 0.3, 0.5, 0x4a2a14, false);
  let sparkAcc = 0;
  updaters.push((t, dt = 1 / 60) => {
    flames.forEach((f, i) => {
      const s = 0.7 + 0.5 * Math.abs(Math.sin(t * 7 + i * 1.7));
      f.scale.y = 0.9 * s + 0.4 * Math.sin(t * 11 + i);
      f.position.y = FY + 0.55;
    });
    fireLight.intensity = 105 + Math.sin(t * 13) * 20 + Math.sin(t * 5.3) * 15;
    const step = Math.min(0.1, Math.max(0, Number.isFinite(dt) ? dt : 1 / 60));
    sparkAcc += step * 12;
    while (sparkAcc >= 1) {
      sparkAcc -= 1;
      PA.emit(12 + rnd(-0.8, 0.8), FY + 1.6, -10.8, rnd(-0.2, 0.2), rnd(1, 2), rnd(0, 0.2), 1.2, 0.15, 0.04, 0xffb347, -0.5, 1);
    }
  });

  // clocks tick
  updaters.push(() => {
    const d = new Date();
    const ms = d.getMilliseconds() / 1000;
    const s = d.getSeconds() + ms;
    const m = d.getMinutes() + s / 60;
    const h = (d.getHours() % 12) + m / 60;
    for (const c of CLOCKS) {
      c.sec.rotation.z = (-s / 60) * TAU;
      c.min.rotation.z = (-m / 60) * TAU;
      c.hour.rotation.z = (-h / 12) * TAU;
    }
  });

  return { CLOCKS, flames, slats, NSL, SLAT_PITCH, bulbList, bulbs, bulbMat, bulbCables, bulbCol };
}

/* ============================== finish static geometry ============================== */
export function buildStaticGeometry(batchS = S, batchG = G) {
  if (meshS) {
    scene.remove(meshS);
    meshS.geometry.dispose();
  }
  if (meshG) {
    scene.remove(meshG);
    meshG.geometry.dispose();
  }
  meshS = batchS.build(new THREE.MeshLambertMaterial({ vertexColors: true }));
  meshS.castShadow = true;
  meshS.receiveShadow = true;
  scene.add(meshS);
  meshG = batchG.build(new THREE.MeshBasicMaterial({ vertexColors: true }));
  scene.add(meshG);
  return { meshS, meshG };
}
