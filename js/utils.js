import * as THREE from 'three';

/* ============================== math & RNG helpers ============================== */
export const TAU = Math.PI * 2;
export const rnd = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
export const pick = (a) => a[(Math.random() * a.length) | 0];
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const sstep = (t) => {
  t = clamp(t, 0, 1);
  return t * t * (3 - 2 * t);
};

let _s = 1337;
export const srnd = (a = 1, b) => {
  _s = (_s * 16807) % 2147483647;
  const r = (_s - 1) / 2147483646;
  return b === undefined ? r * a : a + r * (b - a);
};
export const spick = (a) => a[(srnd() * a.length) | 0];
export const angLerp = (a, b, k) => {
  const d = (((b - a + Math.PI) % TAU) + TAU) % TAU - Math.PI;
  return a + d * k;
};

/* ============================== palettes & scratch ============================== */
export const PAL = [
  0xe63946, 0x2a9d8f, 0xf4a261, 0x457b9d, 0xe9c46a,
  0x9b5de5, 0xff70a6, 0x70d6ff, 0x80ed99, 0xff9770,
];
export const _tc = new THREE.Color();
export const V = (x, y, z) => new THREE.Vector3(x, y, z);

/* ============================== workshop & world constants ============================== */
export const FY = 0.25;
export const YB = 1.6;
export const CL = 6.5;
export const BV = 3.0;
export const CAP = 20;

export const TIMBER = 0x6b3f24;
export const PLANK = 0x8a5a35;
export const PLASTER = 0xe8d6b0;
export const STONE = 0x8a8f9c;
export const STEEL = 0x8b97a8;
export const DSTEEL = 0x3b4252;
export const YEL = 0xe0a81b;
export const RED = 0xc92a3a;
export const BLUE = 0x3d6fa8;
export const TEAL = 0x2a9d8f;

export const SNOW = 0xeef4ff;
export const WALLS = [0xe8d9b5, 0xd9a066, 0xb9c7d9, 0xd96c5a, 0x9fc4a0, 0xe6c2d0, 0xcfb28a];
export const ROOFS = [0x8e3b3b, 0x3f5f8a, 0x5b3f7a, 0x2f6f5f, 0x7a4a2b];
export const WINC = [0xffc766, 0xffb347, 0xffd98a, 0xff9f43];
export const BOXC = [0xd7263d, 0x2a9d8f, 0x457b9d, 0x9b5de5, 0xf4a261, 0x4cc76b, 0xff70a6, 0x3a86ff];
export const RIBC = [0xffd45e, 0xf4f4f4, 0xd7263d, 0x2a9d8f, 0x80ffea];

/* ============================== track ellipse ============================== */
export const TC = { x: 6, z: 2, rx: 62, rz: 44 };
export const ellR = (x, z) => {
  const a = (x - TC.x) / TC.rx;
  const b = (z - TC.z) / TC.rz;
  return Math.sqrt(a * a + b * b);
};

/* ============================== conveyor path ============================== */
export const BP = [[-17, -8], [6, -8], [6, -1], [-12, -1], [-12, 6], [20, 6]];
export const BSEG = [];
let _bl = 0;
for (let i = 0; i < BP.length - 1; i++) {
  const [x0, z0] = BP[i];
  const [x1, z1] = BP[i + 1];
  const L = Math.hypot(x1 - x0, z1 - z0);
  BSEG.push({ x0, z0, dx: (x1 - x0) / L, dz: (z1 - z0) / L, L, s0: _bl });
  _bl += L;
}
export const BL = _bl;

export function pathAt(s, o) {
  if (s < 0) s = 0;
  if (s >= BL) {
    const u = Math.min(1, (s - BL) / CL);
    o.x = 20 + u * CL;
    o.z = 6;
    o.y = lerp(YB, 0.62, u);
    o.dx = 1;
    o.dz = 0;
    return o;
  }
  let k = 0;
  while (k < BSEG.length - 1 && s >= BSEG[k + 1].s0) k++;
  const g = BSEG[k];
  const d = s - g.s0;
  o.x = g.x0 + g.dx * d;
  o.z = g.z0 + g.dz * d;
  o.y = YB;
  o.dx = g.dx;
  o.dz = g.dz;
  return o;
}

export function sOf(x, z) {
  let best = 1e9;
  let bs = 0;
  for (const g of BSEG) {
    const t = clamp((x - g.x0) * g.dx + (z - g.z0) * g.dz, 0, g.L);
    const px = g.x0 + g.dx * t;
    const pz = g.z0 + g.dz * t;
    const d = Math.hypot(px - x, pz - z);
    if (d < best) {
      best = d;
      bs = g.s0 + t;
    }
  }
  return bs;
}

export const ST = {
  h1: sOf(-14, -8),
  h2: sOf(-11, -8),
  ham: sOf(-6, -8),
  paint: sOf(0, -8),
  asm: sOf(0, -1),
  qa: sOf(-8, -1),
  box: sOf(-12, 2.5),
  wrap: sOf(-4, 6),
  bow: sOf(4, 6),
};
