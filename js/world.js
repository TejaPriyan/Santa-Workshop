import * as THREE from 'three';
import { TAU, clamp, srnd, spick, lerp, PAL, SNOW, WALLS, ROOFS, WINC, TC, ellR } from './utils.js';
import { scene, S, G, vox } from './renderer.js';
import { PA, GL, smokers } from './particles.js';

/* ============================== world constants & state ============================== */
export const HOUSES = [];
export const LANDMARKS = {};

// Exact railroad level crossing on the road at x = 0 (south arc of the TC ellipse).
export const CROSSING_Z = TC.z + TC.rz * Math.sqrt(1 - ((0 - TC.x) / TC.rx) ** 2);

const POND_CX = -48;
const POND_CZ = 42;
const POND_EXCLUSION_R = 18;
const GATE_OPEN_ANGLE = Math.PI * 0.47;
const CROSSING_WARN_DIST = 24;

let crossing = null;
const skaters = [];

/* ============================== world helpers ============================== */
export function pine(x, z, s = 1, y = 0) {
  S.box(x, y, z, 0.9 * s, 1.8 * s, 0.9 * s, 0x5b3a1e);
  const tiers = [[4.4, 1.5], [3.6, 1.5], [2.8, 1.4], [2.0, 1.3], [1.1, 1.2]];
  let yy = y + 1.3 * s;
  tiers.forEach(([w, h], i) => {
    S.box(x, yy, z, w * s, h * s, w * s, i % 2 ? 0x1f6b45 : 0x175638);
    S.box(x, yy + h * s * 0.78, z, w * 0.78 * s, 0.38 * s, w * 0.78 * s, SNOW, 0, 0.03);
    yy += h * s * 0.78;
  });
}

export function house(cx, cz, rot, w, d, h, wallC, roofC) {
  const ry = (rot * Math.PI) / 2;
  const cs = Math.cos(ry);
  const sn = Math.sin(ry);
  const B = (lx, y, lz, ww, hh, dd, c, gl) => {
    const x = cx + lx * cs + lz * sn;
    const z = cz - lx * sn + lz * cs;
    (gl ? G : S).box(x, y, z, ww, hh, dd, c, ry, gl ? 0 : 0.06);
  };
  const Wp = (lx, y, lz) => ({ x: cx + lx * cs + lz * sn, y, z: cz - lx * sn + lz * cs });
  HOUSES.push({ x: cx, z: cz });
  B(0, 0, 0, w + 0.5, 0.7, d + 0.5, 0x707a8c);
  B(0, 0.7, 0, w, h - 0.7, d, wallC);
  B(0, h - 0.5, 0, w + 0.15, 0.5, d + 0.15, 0x5a3a26);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      B((sx * w) / 2, 0.7, (sz * d) / 2, 0.55, h - 0.7, 0.55, 0x5a3a26);
    }
  }
  const layers = Math.ceil((d + 1) / 2);
  for (let i = 0; i < layers; i++) {
    const rd = d + 1.8 - 2 * i;
    if (rd < 0.8) break;
    B(0, h + i, 0, w + 1.8, 1, rd, roofC);
    B(0, h + i + 0.85, 0, w + 2, 0.35, Math.max(0.6, rd - 0.5), 0xf1f6ff);
  }
  const nw = w >= 9 ? 2 : 1;
  for (let k = 0; k < nw; k++) {
    const lx = nw === 1 ? -w * 0.25 : (k ? 1 : -1) * w * 0.28;
    const y = h * 0.4;
    B(lx, y - 0.25, d / 2 + 0.04, 2.3, 2.4, 0.12, 0x4a3022);
    B(lx, y - 0.05, d / 2 + 0.1, 1.9, 2.0, 0.1, spick(WINC), true);
    const wp = Wp(lx, y + 0.9, d / 2 + 1.2);
    GL.push({ x: wp.x, y: wp.y, z: wp.z, c: 0xffa83a, s: 7 });
  }
  B(0, 0.7, d / 2 + 0.06, 1.9, 3.3, 0.15, 0x6b3f22);
  B(1.6, 3.0, d / 2 + 0.25, 0.35, 0.5, 0.35, 0xffd27a, true);
  {
    const wp = Wp(1.6, 3.2, d / 2 + 0.8);
    GL.push({ x: wp.x, y: wp.y, z: wp.z, c: 0xffc060, s: 4 });
  }
  B(w * 0.1, h * 0.35, -d / 2 - 0.06, 2.0, 2.0, 0.12, spick(WINC), true);
  for (const sx of [-1, 1]) {
    B(sx * (w / 2 + 0.06), h * 0.38, 0, 0.12, 2.0, 2.0, spick(WINC), true);
  }
  const nl = Math.floor(w / 1.3);
  for (let k = 0; k < nl; k++) {
    B(-w / 2 + 0.7 + (k * (w - 1.4)) / Math.max(1, nl - 1), h - 0.35, d / 2 + 0.15, 0.3, 0.3, 0.3, spick(PAL), true);
  }
  const cl = layers + 2.2;
  B(w * 0.28, h + 0.3, -d * 0.12, 1.5, cl, 1.5, 0x8f4b3a);
  B(w * 0.28, h + 0.3 + cl, -d * 0.12, 1.8, 0.4, 1.8, 0xf1f6ff);
  const sp = Wp(w * 0.28, h + 0.9 + cl, -d * 0.12);
  smokers.push({ x: sp.x, y: sp.y, z: sp.z, rate: 1.6, acc: Math.random() });
}

export function lamp(x, z, h = 5.5) {
  S.box(x, 0, z, 0.4, h, 0.4, 0x2c2f3a);
  S.box(x, h, z, 1.2, 0.25, 1.2, 0x2c2f3a);
  G.box(x, h + 0.25, z, 0.8, 0.9, 0.8, 0xffd27a, 0, 0);
  S.box(x, h + 1.15, z, 1.3, 0.3, 1.3, 0x2c2f3a);
  S.box(x, h + 1.4, z, 1.1, 0.3, 1.1, SNOW);
  GL.push({ x, y: h + 0.7, z, c: 0xffb84a, s: 9 });
}

export function snowman(x, z, s = 1) {
  S.box(x, 0, z, 2.6 * s, 2.2 * s, 2.6 * s, 0xffffff, 0, 0.03);
  S.box(x, 2.1 * s, z, 2.0 * s, 1.8 * s, 2.0 * s, 0xffffff, 0, 0.03);
  S.box(x, 3.8 * s, z, 1.5 * s, 1.4 * s, 1.5 * s, 0xffffff, 0, 0.03);
  S.box(x, 5.2 * s, z, 1.5 * s, 0.2 * s, 1.5 * s, 0x1c1c24);
  S.box(x, 5.4 * s, z, 0.9 * s, 1.0 * s, 0.9 * s, 0x1c1c24);
  S.box(x, 4.45 * s, z + 0.8 * s, 0.28 * s, 0.28 * s, 0.9 * s, 0xff7a1a);
  S.box(x - 0.3 * s, 4.7 * s, z + 0.76 * s, 0.2 * s, 0.2 * s, 0.1 * s, 0x111111);
  S.box(x + 0.3 * s, 4.7 * s, z + 0.76 * s, 0.2 * s, 0.2 * s, 0.1 * s, 0x111111);
  S.box(x, 3.7 * s, z, 1.7 * s, 0.35 * s, 1.7 * s, 0xd7263d);
  S.box(x + 0.7 * s, 2.9 * s, z + 0.5 * s, 0.4 * s, 1.0 * s, 0.3 * s, 0xd7263d);
  for (let i = 0; i < 3; i++) {
    S.box(x, 2.2 * s + i * 0.5 * s, z + 1.02 * s, 0.25 * s, 0.25 * s, 0.1 * s, 0x111111);
  }
  S.box(x - 1.6 * s, 2.7 * s, z, 1.4 * s, 0.2 * s, 0.2 * s, 0x5b3a1e);
  S.box(x + 1.6 * s, 2.7 * s, z, 1.4 * s, 0.2 * s, 0.2 * s, 0x5b3a1e);
}

function mountain(cx, cz, base, hgt, steps) {
  for (let i = 0; i < steps; i++) {
    const w = base * (1 - i / steps) * srnd(0.9, 1.05);
    const h = hgt / steps;
    S.box(
      cx + srnd(-3, 3),
      i * h - 6,
      cz + srnd(-3, 3),
      w,
      h + 0.6,
      w * 0.85,
      i > steps * 0.58 ? 0xf3f7ff : i > steps * 0.3 ? 0xa9bddb : 0x7f96bb,
      0,
      0.08,
    );
  }
}

function candyPillar(x, y0, z, h, w = 0.42) {
  const segs = Math.max(4, Math.round(h / 0.45));
  const sh = h / segs;
  for (let i = 0; i < segs; i++) {
    S.box(x, y0 + i * sh, z, w, sh, w, i % 2 ? 0xf7f9fc : 0xd7263d, 0, 0.02);
  }
}

/* ============================== North Pole landmarks ============================== */
function buildSantasCottage(cx, cz) {
  // Faces east toward the workshop yard (+x).
  const w = 10.5;
  const d = 8.4;
  const h = 5.8;
  LANDMARKS.cottage = { x: cx, y: 3.5, z: cz };
  HOUSES.push({ x: cx, z: cz, r: 12 });

  // Stone foundation & warm cream timber cabin
  S.box(cx, 0, cz, d + 0.8, 0.7, w + 0.8, 0x7d8594, 0, 0.05);
  S.box(cx, 0.7, cz, d, h - 0.7, w, 0xf2e3c6, 0, 0.05);
  // Dark corner timber posts
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      S.box(cx + sx * (d / 2), 0.7, cz + sz * (w / 2), 0.6, h - 0.7, 0.6, 0x5a3520, 0, 0.04);
    }
  }
  // Stepped festive red roof with thick snow cap
  const layers = 5;
  for (let i = 0; i < layers; i++) {
    const rd = d + 2.2 - i * 1.9;
    if (rd < 0.8) break;
    S.box(cx, h + i * 0.95, cz, rd, 0.95, w + 2.2, i % 2 ? 0x9b2226 : 0xb02a37, 0, 0.04);
    S.box(cx, h + i * 0.95 + 0.82, cz, Math.max(0.7, rd - 0.35), 0.32, w + 2.35, 0xf4f8ff, 0, 0.02);
  }
  // Porch deck + candy-cane pillars + pitched overhang
  const px = cx + d / 2 + 1.5;
  S.box(px, 0, cz, 3.0, 0.62, 6.6, 0x7d4e2d, 0, 0.04);
  S.box(px, 3.9, cz, 3.3, 0.45, 7.0, 0x9b2226, 0, 0.04);
  S.box(px, 4.32, cz, 3.4, 0.25, 7.1, SNOW, 0, 0.02);
  candyPillar(cx + d / 2 + 2.75, 0.62, cz - 2.9, 3.3, 0.44);
  candyPillar(cx + d / 2 + 2.75, 0.62, cz + 2.9, 3.3, 0.44);

  // Festive front door with wreath + glowing lanterns
  S.box(cx + d / 2 + 0.08, 0.7, cz, 0.24, 3.2, 2.0, 0x7a1f28, 0, 0.03);
  S.box(cx + d / 2 + 0.22, 2.35, cz, 0.16, 0.85, 0.85, 0x1f7a4a, 0, 0.03);
  G.box(cx + d / 2 + 0.28, 2.65, cz, 0.12, 0.26, 0.26, 0xffd45e, 0, 0);
  // Warm lit windows on all sides
  for (const sz of [-3.1, 3.1]) {
    S.box(cx + d / 2 + 0.06, 2.2, cz + sz, 0.16, 2.2, 2.0, 0x4a3022, 0, 0.02);
    G.box(cx + d / 2 + 0.12, 2.4, cz + sz, 0.14, 1.8, 1.6, 0xffcc66, 0, 0);
    GL.push({ x: cx + d / 2 + 1.0, y: 3.3, z: cz + sz, c: 0xffa83a, s: 7.5 });
  }
  for (const sx of [-1.8, 1.8]) {
    for (const sz of [-1, 1]) {
      G.box(cx + sx, 2.35, cz + sz * (w / 2 + 0.08), 1.6, 1.7, 0.14, 0xffbe55, 0, 0);
    }
  }
  // Eave string bulbs
  for (let i = -4; i <= 4; i++) {
    G.box(cx + d / 2 + 2.95, 3.72, cz + i * 0.78, 0.24, 0.24, 0.24, PAL[(i + 4) % PAL.length], 0, 0);
  }
  // Brick chimney + cozy smoke
  S.box(cx - 1.5, h + 1.2, cz - 2.6, 1.8, 6.2, 1.8, 0x8f4b3a, 0, 0.06);
  S.box(cx - 1.5, h + 7.4, cz - 2.6, 2.1, 0.42, 2.1, SNOW, 0, 0.02);
  smokers.push({ x: cx - 1.5, y: h + 8.0, z: cz - 2.6, rate: 2.8, acc: Math.random() });

  // White picket fence framing cottage front yard (gap at east path)
  const fx0 = cx - d / 2 - 1.8;
  const fx1 = cx + d / 2 + 4.4;
  const fz0 = cz - w / 2 - 1.6;
  const fz1 = cz + w / 2 + 1.6;
  S.box((fx0 + fx1) / 2, 0.52, fz0, fx1 - fx0, 0.14, 0.14, 0xf2f6ff, 0, 0.02);
  S.box((fx0 + fx1) / 2, 0.52, fz1, fx1 - fx0, 0.14, 0.14, 0xf2f6ff, 0, 0.02);
  S.box(fx0, 0.52, (fz0 + fz1) / 2, 0.14, 0.14, fz1 - fz0, 0xf2f6ff, 0, 0.02);
  for (let x = fx0; x <= fx1 + 0.01; x += 1.1) {
    S.box(x, 0, fz0, 0.22, 1.05, 0.18, 0xf7faff, 0, 0.02);
    S.box(x, 0, fz1, 0.22, 1.05, 0.18, 0xf7faff, 0, 0.02);
  }
  for (let z = fz0; z <= fz1 + 0.01; z += 1.1) {
    S.box(fx0, 0, z, 0.18, 1.05, 0.22, 0xf7faff, 0, 0.02);
    if (Math.abs(z - cz) > 1.8) {
      S.box(fx1, 0, z, 0.18, 1.05, 0.22, 0xf7faff, 0, 0.02);
    }
  }
}

function buildReindeerStables(cx, cz) {
  // Open-front timber barn facing south (+z) with fenced snowy paddock.
  const w = 10.6;
  const d = 5.4;
  const h = 4.6;
  LANDMARKS.stables = { x: cx, y: 2.8, z: cz + 2.5 };
  HOUSES.push({ x: cx, z: cz + 2.2, r: 12.5 });

  // Barn plank floor + back/side walls (front open!)
  S.box(cx, 0, cz, w + 0.6, 0.3, d + 0.6, 0x6e4b2e, 0, 0.04);
  S.box(cx, 0.3, cz - d / 2, w, h - 0.3, 0.55, 0x7b3f2b, 0, 0.05);
  for (const sx of [-1, 1]) {
    S.box(cx + sx * (w / 2), 0.3, cz, 0.55, h - 0.3, d, 0x7b3f2b, 0, 0.05);
    S.box(cx + sx * (w / 2), 0.3, cz + d / 2, 0.62, h, 0.62, 0x4d2f1c, 0, 0.04);
  }
  // Stall dividers
  for (const sx of [-1.7, 1.7]) {
    S.box(cx + sx, 0.3, cz - 0.4, 0.28, 1.6, d - 1.2, 0x5c3822, 0, 0.04);
  }
  // Gabled timber roof + snow blanket
  for (let i = 0; i < 4; i++) {
    const rd = d + 2.0 - i * 1.5;
    if (rd < 0.7) break;
    S.box(cx, h + i * 0.85, cz, w + 1.8, 0.85, rd, i % 2 ? 0x593426 : 0x693e2e, 0, 0.04);
    S.box(cx, h + i * 0.85 + 0.72, cz, w + 2.0, 0.28, Math.max(0.6, rd - 0.25), SNOW, 0, 0.02);
  }
  // Warm beam & hanging lantern inside open front
  S.box(cx, h - 0.55, cz + d / 2, w + 0.4, 0.55, 0.55, 0x4d2f1c, 0, 0.03);
  S.box(cx, h - 1.05, cz + d / 2 + 0.25, 0.14, 0.6, 0.14, 0x2c2f3a, 0, 0);
  G.box(cx, h - 1.65, cz + d / 2 + 0.25, 0.52, 0.62, 0.52, 0xffd27a, 0, 0);
  GL.push({ x: cx, y: h - 1.35, z: cz + d / 2 + 0.9, c: 0xffb347, s: 11 });

  // Hay bales inside stalls + paddock
  const bales = [
    [cx - 3.6, cz - 1.3, 0],
    [cx - 3.4, cz - 0.1, 0.2],
    [cx + 3.4, cz - 1.1, -0.15],
    [cx + 0.2, cz - 1.4, 0.08],
    [cx - 2.6, cz + 4.4, 0.3],
    [cx - 1.4, cz + 4.5, -0.1],
  ];
  for (const [bx, bz, rot] of bales) {
    S.box(bx, 0.28, bz, 1.45, 0.85, 0.95, 0xd4a64a, rot, 0.07);
    S.box(bx, 0.65, bz, 1.47, 0.1, 0.97, 0x8f6621, rot, 0.02);
  }

  // Fenced paddock extending south (z = cz+2.7 .. cz+7.8), stays clear of track (ellR <= 0.86)
  const px0 = cx - w / 2;
  const px1 = cx + w / 2;
  const pz0 = cz + d / 2;
  const pz1 = cz + 7.6;
  for (let x = px0; x <= px1 + 0.01; x += 2.65) {
    S.box(x, 0, pz1, 0.3, 1.45, 0.3, 0x5c3822, 0, 0.04);
  }
  for (let z = pz0 + 2.4; z < pz1; z += 2.4) {
    S.box(px0, 0, z, 0.3, 1.45, 0.3, 0x5c3822, 0, 0.04);
    S.box(px1, 0, z, 0.3, 1.45, 0.3, 0x5c3822, 0, 0.04);
  }
  for (const ry of [0.55, 1.15]) {
    S.box(cx, ry, pz1, px1 - px0, 0.18, 0.18, 0x7c4f31, 0, 0.03);
    S.box(px0, ry, (pz0 + pz1) / 2, 0.18, 0.18, pz1 - pz0, 0x7c4f31, 0, 0.03);
    S.box(px1, ry, (pz0 + pz1) / 2, 0.18, 0.18, pz1 - pz0, 0x7c4f31, 0, 0.03);
  }
}

function buildPostOffice(cx, cz) {
  // North Pole Post Office beside the road, facing east (+x).
  const w = 8.8;
  const d = 6.8;
  const h = 5.4;
  LANDMARKS.postOffice = { x: cx, y: 3.0, z: cz };
  HOUSES.push({ x: cx, z: cz, r: 10.5 });

  // Cream/blue facade
  S.box(cx, 0, cz, d + 0.6, 0.6, w + 0.6, 0x6f7c91, 0, 0.04);
  S.box(cx, 0.6, cz, d, h - 0.6, w, 0xeee6d3, 0, 0.04);
  S.box(cx, 0.6, cz, d + 0.16, 1.65, w + 0.16, 0x3b6ca8, 0, 0.04);
  S.box(cx, h - 0.55, cz, d + 0.25, 0.55, w + 0.25, 0x2c4f82, 0, 0.04);
  for (const sz of [-1, 1]) {
    for (const sx of [-1, 1]) {
      S.box(cx + sx * (d / 2), 0.6, cz + sz * (w / 2), 0.5, h - 0.6, 0.5, 0x2c4f82, 0, 0.03);
    }
  }
  // Stepped blue-slate roof + snow
  for (let i = 0; i < 4; i++) {
    const rd = d + 1.8 - i * 1.6;
    if (rd < 0.8) break;
    S.box(cx, h + i * 0.9, cz, rd, 0.9, w + 1.8, i % 2 ? 0x2f4d78 : 0x3c6094, 0, 0.04);
    S.box(cx, h + i * 0.9 + 0.78, cz, Math.max(0.6, rd - 0.3), 0.28, w + 1.95, SNOW, 0, 0.02);
  }
  // Door & glowing brass/gold sign plaque on east face
  S.box(cx + d / 2 + 0.08, 0.6, cz, 0.2, 3.0, 1.9, 0x8a1c28, 0, 0.03);
  S.box(cx + d / 2 + 0.18, 3.9, cz, 0.22, 0.85, 4.4, 0x1b2b48, 0, 0.02);
  G.box(cx + d / 2 + 0.26, 4.02, cz, 0.1, 0.6, 4.1, 0xffd45e, 0, 0);
  GL.push({ x: cx + d / 2 + 1.1, y: 4.3, z: cz, c: 0xffc857, s: 7 });
  // Windows
  for (const sz of [-2.8, 2.8]) {
    G.box(cx + d / 2 + 0.1, 2.35, cz + sz, 0.14, 1.6, 1.4, 0xffd27a, 0, 0);
    GL.push({ x: cx + d / 2 + 0.9, y: 3.1, z: cz + sz, c: 0xffb347, s: 5 });
  }
  G.box(cx - 1.2, 2.35, cz + w / 2 + 0.08, 1.8, 1.7, 0.14, 0xffc766, 0, 0);
  G.box(cx + 1.2, 2.35, cz - w / 2 - 0.08, 1.8, 1.7, 0.14, 0xffc766, 0, 0);
  // Classic red mailbox beside the door
  const mbx = cx + d / 2 + 1.8;
  const mbz = cz + 2.2;
  S.box(mbx, 0, mbz, 0.24, 1.25, 0.24, 0x2b303a, 0, 0.02);
  S.box(mbx, 1.2, mbz, 0.72, 0.78, 0.82, 0xd7263d, 0, 0.03);
  S.box(mbx, 1.98, mbz, 0.76, 0.22, 0.86, SNOW, 0, 0.02);
  G.box(mbx + 0.38, 1.62, mbz, 0.08, 0.18, 0.36, 0xffd45e, 0, 0);

  // Iconic candy-cane North Pole sign right beside the road!
  const npx = cx + d / 2 + 3.1;
  const npz = cz - 2.6;
  S.box(npx, 0, npz, 1.1, 0.35, 1.1, SNOW, 0, 0.02);
  candyPillar(npx, 0.35, npz, 4.3, 0.42);
  G.box(npx, 4.65, npz, 0.72, 0.72, 0.72, 0xffd45e, 0, 0);
  GL.push({ x: npx, y: 5.0, z: npz, c: 0xffd45e, s: 5 });
  S.box(npx + 0.65, 3.65, npz, 1.5, 0.46, 0.16, 0x1f6b45, 0.18, 0.02);
  S.box(npx - 0.55, 3.05, npz, 1.4, 0.46, 0.16, 0xc92a3a, -0.22, 0.02);
}

/* ============================== railroad level crossing ============================== */
function buildLevelCrossing() {
  const cz = CROSSING_Z;
  // Timber crossing planks flush just below rail top (rail top = 0.70, road top = 0.08)
  S.box(0, 0.08, cz, 8.6, 0.52, 2.0, 0x6b472b, 0, 0.04);
  for (const sz of [-1, 1]) {
    S.box(0, 0.08, cz + sz * 2.0, 7.6, 0.34, 1.8, 0x7c5a3c, 0, 0.04);
    S.box(0, 0.08, cz + sz * 3.3, 7.2, 0.16, 1.1, 0x9aa6b8, 0, 0.03);
  }

  const sides = [];
  const mkPost = (px, pz, dirX) => {
    // dirX = +1 means gate extends toward +x from west post; -1 extends toward -x from east post
    S.box(px, 0, pz, 0.45, 4.4, 0.45, 0x2f3542, 0, 0.02);
    S.box(px, 0, pz, 0.9, 0.45, 0.9, 0x5c6475, 0, 0.02);

    // Classic white X crossbuck sign facing the road traffic
    const signG = new THREE.Group();
    signG.position.set(px, 3.65, pz + (dirX > 0 ? 0.32 : -0.32));
    const b1 = vox(signG, 0, 0, 0, 2.2, 0.36, 0.14, 0xf6f8fc, true);
    b1.rotation.z = Math.PI / 4;
    const b2 = vox(signG, 0, 0, 0.04, 2.2, 0.36, 0.14, 0xf6f8fc, true);
    b2.rotation.z = -Math.PI / 4;
    vox(signG, 0, 0, 0.08, 0.34, 0.34, 0.16, 0xd7263d, false);
    scene.add(signG);

    // Alternating warning lamps (unique BasicMaterials so intensity/color can flash cleanly)
    const lampMats = [
      new THREE.MeshBasicMaterial({ color: 0x451217 }),
      new THREE.MeshBasicMaterial({ color: 0x451217 }),
    ];
    for (const k of [0, 1]) {
      const lx = px + (k === 0 ? -0.58 : 0.58);
      vox(scene, lx, 2.6, pz, 0.48, 0.48, 0.32, 0x1b1e26, true);
      const faceZ = pz + (dirX > 0 ? 0.18 : -0.18);
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.34, 0.16), lampMats[k]);
      m.position.set(lx, 2.84, faceZ);
      scene.add(m);
      // Rear-facing twin so visible from both camera directions
      const mBack = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.34, 0.16), lampMats[k]);
      mBack.position.set(lx, 2.84, pz + (dirX > 0 ? -0.18 : 0.18));
      scene.add(mBack);
    }

    // Hinged red/white barrier gate arm
    const pivot = new THREE.Group();
    pivot.position.set(px, 1.55, pz);
    const armLen = 8.4;
    const stripes = 8;
    const segLen = armLen / stripes;
    for (let i = 0; i < stripes; i++) {
      const sx = dirX * (i * segLen + segLen / 2);
      vox(pivot, sx, 0, 0, segLen, 0.24, 0.18, i % 2 ? 0xf6f8fc : 0xd7263d, true);
    }
    // Small counterweight tail
    vox(pivot, -dirX * 0.7, 0.02, 0, 1.1, 0.34, 0.26, 0x2f3542, true);
    // Start upright (open)
    pivot.rotation.z = dirX * GATE_OPEN_ANGLE;
    scene.add(pivot);

    sides.push({ pivot, dirX, lampMats });
  };

  mkPost(-4.6, cz - 4.4, 1);
  mkPost(4.6, cz + 4.4, -1);

  crossing = { sides, down: 0 };
}

/* ============================== frozen pond skaters ============================== */
function buildSkaters() {
  skaters.length = 0;
  const specs = [
    { coat: 0xd7263d, hat: 0xf4f4f4, scarf: 0xffd45e, mode: 'oval', rx: 8.1, rz: 4.9, speed: 0.48, phase: 0.0 },
    { coat: 0x2a9d8f, hat: 0xd7263d, scarf: 0xf4f4f4, mode: 'oval', rx: 7.2, rz: 4.3, speed: -0.41, phase: 2.1 },
    { coat: 0x457b9d, hat: 0xffd45e, scarf: 0xff70a6, mode: 'oval', rx: 6.1, rz: 3.6, speed: 0.56, phase: 4.4 },
    { coat: 0x9b5de5, hat: 0x80ed99, scarf: 0xf4f4f4, mode: 'fig8', rx: 5.8, rz: 3.4, speed: 0.44, phase: 0.7 },
    { coat: 0xf4a261, hat: 0x264653, scarf: 0xd7263d, mode: 'fig8', rx: 4.8, rz: 2.9, speed: -0.52, phase: 3.3 },
  ];

  for (const sp of specs) {
    const g = new THREE.Group();
    const tilt = new THREE.Group();
    g.add(tilt);

    // Legs with skate blades
    const legL = new THREE.Group();
    legL.position.set(-0.15, 0.58, 0);
    vox(legL, 0, -0.42, 0, 0.18, 0.44, 0.18, 0x2b3040, true);
    vox(legL, 0, -0.56, 0.05, 0.14, 0.12, 0.34, 0x161922, false);
    tilt.add(legL);

    const legR = new THREE.Group();
    legR.position.set(0.15, 0.58, 0);
    vox(legR, 0, -0.42, 0, 0.18, 0.44, 0.18, 0x2b3040, true);
    vox(legR, 0, -0.56, 0.05, 0.14, 0.12, 0.34, 0x161922, false);
    tilt.add(legR);

    // Winter coat torso
    vox(tilt, 0, 0.56, 0, 0.58, 0.72, 0.38, sp.coat, true);
    // Arms
    const armL = new THREE.Group();
    armL.position.set(-0.36, 1.18, 0);
    vox(armL, 0, -0.45, 0, 0.16, 0.5, 0.16, sp.coat, true);
    vox(armL, 0, -0.54, 0.02, 0.17, 0.16, 0.17, sp.scarf, false);
    tilt.add(armL);

    const armR = new THREE.Group();
    armR.position.set(0.36, 1.18, 0);
    vox(armR, 0, -0.45, 0, 0.16, 0.5, 0.16, sp.coat, true);
    vox(armR, 0, -0.54, 0.02, 0.17, 0.16, 0.17, sp.scarf, false);
    tilt.add(armR);

    // Head + knit hat + pom-pom
    vox(tilt, 0, 1.28, 0, 0.48, 0.46, 0.46, 0xffd1b0, true);
    vox(tilt, 0, 1.66, 0, 0.52, 0.24, 0.52, sp.hat, true);
    vox(tilt, 0, 1.88, 0, 0.18, 0.18, 0.18, 0xffffff, false);

    // Trailing scarf
    const scarf = vox(tilt, 0, 1.18, -0.26, 0.22, 0.14, 0.48, sp.scarf, false);

    // Ice-level resting height: pond top is 0.18
    g.position.set(POND_CX, 0.19, POND_CZ);
    scene.add(g);

    skaters.push({
      ...sp,
      g,
      tilt,
      legL,
      legR,
      armL,
      armR,
      scarf,
      prevAng: 0,
      sprayAcc: Math.random(),
    });
  }
}

function evalSkaterPos(sk, theta) {
  if (sk.mode === 'fig8') {
    return {
      x: POND_CX + Math.sin(theta) * sk.rx,
      z: POND_CZ + Math.sin(theta * 2) * sk.rz * 0.65,
      dx: Math.cos(theta) * sk.rx,
      dz: Math.cos(theta * 2) * sk.rz * 1.3,
    };
  }
  return {
    x: POND_CX + Math.cos(theta) * sk.rx,
    z: POND_CZ + Math.sin(theta) * sk.rz,
    dx: -Math.sin(theta) * sk.rx,
    dz: Math.cos(theta) * sk.rz,
  };
}

/* ============================== track ============================== */
export const TRK = { pts: [], cum: [], len: 0 };

function initTrack() {
  TRK.pts.length = 0;
  TRK.cum.length = 0;
  const N = 900;
  let px = 0;
  let pz = 0;
  let acc = 0;
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * TAU;
    const x = TC.x + Math.cos(a) * TC.rx;
    const z = TC.z + Math.sin(a) * TC.rz;
    if (i > 0) acc += Math.hypot(x - px, z - pz);
    TRK.pts.push([x, z]);
    TRK.cum.push(acc);
    px = x;
    pz = z;
  }
  TRK.len = acc;
}
initTrack();

export function trackAt(d, o) {
  d = ((d % TRK.len) + TRK.len) % TRK.len;
  let lo = 0;
  let hi = TRK.cum.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (TRK.cum[m] <= d) lo = m;
    else hi = m;
  }
  const f = (d - TRK.cum[lo]) / ((TRK.cum[hi] - TRK.cum[lo]) || 1);
  const a = TRK.pts[lo];
  const b = TRK.pts[hi];
  o.x = lerp(a[0], b[0], f);
  o.z = lerp(a[1], b[1], f);
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const l = Math.hypot(dx, dz) || 1;
  o.dx = dx / l;
  o.dz = dz / l;
  return o;
}

/* ============================== placement exclusion ============================== */
export const free = (x, z) => {
  if (x > -27 && x < 31 && z > -27 && z < 20) return false;
  if (x > 17 && x < 52 && z > -9 && z < 32) return false;
  // Road corridor protected all the way past southern lamps (z = 80..120).
  if (Math.abs(x) < 6 && z > 12 && z < 125) return false;
  const r = ellR(x, z);
  if (r > 0.9 && r < 1.12) return false;
  if (Math.abs(z - 14) < 5 && x > 16 && x < 25) return false;
  return true;
};

function clearOfHousesAndPond(x, z, defaultHouseR = 10) {
  if (Math.hypot(x - POND_CX, z - POND_CZ) < POND_EXCLUSION_R) return false;
  for (const h of HOUSES) {
    const hr = h.r || defaultHouseR;
    if (Math.hypot(h.x - x, h.z - z) < hr) return false;
  }
  return true;
}

/* ============================== build world ============================== */
let _built = false;

export function buildWorld() {
  if (_built) return { HOUSES, TRK, trackAt, free, LANDMARKS, CROSSING_Z, updateWorld };
  _built = true;

  // ground & mountains
  S.box(0, -5, 0, 1500, 5, 1500, 0xdce6f5, 0, 0.02);
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * TAU + srnd(-0.1, 0.1);
    mountain(Math.cos(a) * 430 + TC.x, Math.sin(a) * 430 + TC.z, srnd(160, 260), srnd(90, 170), 9);
  }
  for (let i = 0; i < 10; i++) {
    const a = srnd(Math.PI * 1.1, Math.PI * 1.9);
    mountain(Math.cos(a) * 300, Math.sin(a) * 300 - 20, srnd(100, 160), srnd(50, 95), 8);
  }

  // rails
  {
    const step = 1.2;
    const n = Math.floor(TRK.len / step);
    const o = {};
    for (let k = 0; k < n; k++) {
      trackAt(k * step, o);
      const ry = Math.atan2(o.dx, o.dz);
      const nx = o.dz;
      const nz = -o.dx;
      S.box(o.x, 0, o.z, 4.6, 0.22, step * 1.3, 0xc3cfe2, ry, 0.04);
      if (k % 2 === 0) S.box(o.x, 0.22, o.z, 3.7, 0.18, 0.6, 0x5a3b22, ry, 0.1);
      for (const sd of [-1, 1]) {
        S.box(o.x + nx * sd * 1.05, 0.4, o.z + nz * sd * 1.05, 0.3, 0.3, step * 1.35, 0x7d8696, ry, 0.03);
      }
    }
  }

  // village rings
  for (let ring = 0; ring < 2; ring++) {
    const N = ring ? 22 : 18;
    const R = ring ? 1.9 : 1.44;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * TAU + srnd(-0.08, 0.08);
      const r = R + srnd(-0.05, 0.05);
      const x = TC.x + Math.cos(a) * TC.rx * r;
      const z = TC.z + Math.sin(a) * TC.rz * r;
      if (Math.abs(x) < 10 && z > 0) continue;
      if (Math.hypot(x + 30, z - 74) < 18) continue;
      const dx = TC.x - x;
      const dz = TC.z - z;
      const faces = [[0, 1], [1, 0], [0, -1], [-1, 0]];
      let best = 0;
      let bd = -9;
      faces.forEach((f, k) => {
        const d = f[0] * dx + f[1] * dz;
        if (d > bd) {
          bd = d;
          best = k;
        }
      });
      house(x, z, best, srnd(8, 12), srnd(7, 9.5), srnd(5, 6.8), spick(WALLS), spick(ROOFS));
    }
  }

  // church
  {
    const cx = -30;
    const cz = 74;
    house(cx, cz, 0, 12, 16, 8, 0xe9e2d0, 0x4b3a63);
    S.box(cx, 0, cz + 9.5, 5.2, 15, 5.2, 0xe9e2d0);
    S.box(cx, 15, cz + 9.5, 6, 0.8, 6, 0x4b3a63);
    for (let i = 0; i < 5; i++) {
      S.box(cx, 15.8 + i * 1.2, cz + 9.5, 5.2 - i * 1.1, 1.2, 5.2 - i * 1.1, 0x4b3a63);
    }
    S.box(cx, 21.8, cz + 9.5, 0.4, 2.4, 0.4, 0xffd45e);
    S.box(cx, 23.2, cz + 9.5, 1.6, 0.4, 0.4, 0xffd45e);
    G.box(cx, 10.5, cz + 9.5 + 2.65, 1.4, 2.6, 0.2, 0xffc766, 0, 0);
    G.box(cx, 10.5, cz + 9.5 + 2.65, 0.2, 2.6, 0.3, 0xffc766, 0, 0);
    GL.push({ x: cx, y: 11, z: cz + 13, c: 0xffb347, s: 10 });
    HOUSES.push({ x: cx, z: cz + 6 });
  }

  // road, lamps, snowmen
  S.box(0, 0, 46, 7, 0.08, 68, 0xb4c1d8, 0, 0.03);
  S.box(0, 0, 100, 7, 0.08, 40, 0xb4c1d8, 0, 0.03);
  for (let z = 18; z < 100; z += 15) {
    lamp(-5, z);
    lamp(5, z + 7);
  }
  for (const [x, z, s] of [[-9, 22, 1], [10, 34, 1.2], [-12, 46, 0.9], [13, 58, 1], [-9, 70, 1.1], [26, 40, 1], [-24, 30, 1.1]]) {
    snowman(x, z, s);
  }

  // extra North Pole landmarks (kept strictly clear of track, road, pond & sleigh corridor)
  buildSantasCottage(-36, -6);
  buildReindeerStables(-34, 13);
  buildPostOffice(-14, 29);

  // railroad level crossing (x = 0, z ≈ 45.79)
  LANDMARKS.crossing = { x: 0, y: 2.0, z: CROSSING_Z };
  buildLevelCrossing();

  // pond & skaters
  LANDMARKS.skaters = { x: POND_CX, y: 1.5, z: POND_CZ };
  S.box(POND_CX, 0, POND_CZ, 26, 0.14, 18, 0x9fd6f2, 0, 0.03);
  S.box(POND_CX, 0.14, POND_CZ, 22, 0.04, 14, 0xbfe6fa, 0, 0.03);
  for (let k = 0; k < 10; k++) {
    S.box(POND_CX + srnd(-9, 9), 0.18, POND_CZ + srnd(-6, 6), srnd(1, 3), 0.03, 0.15, 0xe9f8ff, srnd(3), 0);
  }
  lamp(-60, 38, 4.5);
  lamp(-36, 48, 4.5);
  buildSkaters();

  // scatter trees and drifts (both respect HOUSES & frozen pond!)
  {
    let placed = 0;
    for (let k = 0; k < 2400 && placed < 330; k++) {
      const a = srnd(TAU);
      const r = srnd(0.12, 2.35);
      const x = TC.x + Math.cos(a) * TC.rx * r;
      const z = TC.z + Math.sin(a) * TC.rz * r;
      if (!free(x, z)) continue;
      if (!clearOfHousesAndPond(x, z, 10)) continue;
      pine(x, z, srnd(0.8, 1.7));
      placed++;
    }
    for (let k = 0; k < 260; k++) {
      const a = srnd(TAU);
      const r = srnd(0.1, 2.4);
      const x = TC.x + Math.cos(a) * TC.rx * r;
      const z = TC.z + Math.sin(a) * TC.rz * r;
      if (!free(x, z)) continue;
      if (!clearOfHousesAndPond(x, z, 10)) continue;
      S.box(x, 0, z, srnd(4, 11), srnd(0.4, 1.3), srnd(4, 11), 0xf2f7ff, srnd(1.5), 0.05);
    }
  }

  return { HOUSES, TRK, trackAt, free, LANDMARKS, CROSSING_Z, updateWorld };
}

/* ============================== world animation updater ============================== */
export function updateWorld(t = 0, dt = 0.016, trainPos = null) {
  const step = clamp(Number.isFinite(dt) ? dt : 0.016, 0, 0.1);

  // 1) Railroad level crossing barrier gates & flashing red warning lamps
  if (crossing) {
    let tx = NaN;
    let tz = NaN;
    if (trainPos) {
      if (Array.isArray(trainPos)) {
        tx = trainPos[0];
        tz = trainPos[2];
      } else if (typeof trainPos === 'object') {
        tx = trainPos.x;
        tz = trainPos.z;
      }
    }
    const approaching = Number.isFinite(tx) && Number.isFinite(tz) && Math.hypot(tx, tz - CROSSING_Z) < CROSSING_WARN_DIST;
    const targetDown = approaching ? 1 : 0;
    const k = 1 - Math.exp(-step * 4.2);
    crossing.down += (targetDown - crossing.down) * k;

    const flashActive = approaching || crossing.down > 0.15;
    const phase = Math.sin(t * 9.5) > 0;
    for (const side of crossing.sides) {
      side.pivot.rotation.z = side.dirX * GATE_OPEN_ANGLE * (1 - crossing.down);
      side.lampMats[0].color.setHex(flashActive && phase ? 0xff2b38 : 0x451217);
      side.lampMats[1].color.setHex(flashActive && !phase ? 0xff2b38 : 0x451217);
    }
  }

  // 2) Frozen pond figure skaters
  for (const sk of skaters) {
    const theta = t * sk.speed + sk.phase;
    const p = evalSkaterPos(sk, theta);
    const dir = sk.speed >= 0 ? 1 : -1;
    const vx = p.dx * dir;
    const vz = p.dz * dir;
    const heading = Math.atan2(vx, vz);

    sk.g.position.set(p.x, 0.19, p.z);
    sk.g.rotation.y = heading;

    // Subtle graceful lean into turns & rhythmic stride
    const dAng = Math.atan2(Math.sin(heading - sk.prevAng), Math.cos(heading - sk.prevAng));
    sk.prevAng = heading;
    const lean = clamp(dAng * 4.5, -0.24, 0.24);
    sk.tilt.rotation.z = lean;
    sk.tilt.rotation.x = 0.08 + Math.sin(t * 5.2 + sk.phase) * 0.03;

    const stride = Math.sin(t * 5.2 + sk.phase) * 0.42;
    sk.legL.rotation.x = stride;
    sk.legR.rotation.x = -stride;
    sk.armL.rotation.x = -stride * 0.7;
    sk.armR.rotation.x = stride * 0.7;
    sk.scarf.rotation.y = Math.sin(t * 7.5 + sk.phase) * 0.35;

    // dt-scaled skate sparkle/snow-spray puffs
    sk.sprayAcc += step * 3.8;
    while (sk.sprayAcc >= 1) {
      sk.sprayAcc -= 1;
      PA.emit(
        p.x + (Math.random() - 0.5) * 0.25,
        0.24,
        p.z + (Math.random() - 0.5) * 0.25,
        (Math.random() - 0.5) * 0.6,
        0.35 + Math.random() * 0.5,
        (Math.random() - 0.5) * 0.6,
        0.48,
        0.16,
        0.04,
        0xeaf8ff,
        1.6,
        0.75,
      );
    }
  }
}
