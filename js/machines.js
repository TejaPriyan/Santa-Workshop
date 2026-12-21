import * as THREE from 'three';
import {
  TAU, rnd, pick, srnd, spick, clamp, lerp, sstep,
  PAL, _tc, FY, STEEL, DSTEEL, YEL, RED, BLUE, TEAL, ST,
} from './utils.js';
import { scene, lam, bas, vox, updaters } from './renderer.js';
import { P, PA } from './particles.js';
import { ITEMS, prox, nearD } from './production.js';

/* ============================== helpers ============================== */
export const MG = (x, z, ry = 0) => {
  const g = new THREE.Group();
  g.position.set(x, FY, z);
  g.rotation.y = ry;
  scene.add(g);
  return g;
};

/* ============================== shared machine materials & speed ============================== */
export const matLiq = new THREE.MeshLambertMaterial({ color: 0xe63946 });
export const matLampG = new THREE.MeshBasicMaterial({ color: 0x44ff88 });
export const matLampB = new THREE.MeshBasicMaterial({ color: 0xffb347 });

let speedMult = 1;
let leverPhase = 0;
let qaPhase = 0;
let boxPhase = 0;
let reelPhase = 0;

export function setSpeedMultiplier(m) {
  const v = Number(m);
  if (Number.isFinite(v)) speedMult = clamp(v, 0.25, 6);
}
export const getSpeedMultiplier = () => speedMult;

/* ============================== hoppers ============================== */
export const HOPPERS = [];

export function hopper(x) {
  const g = MG(x, -8);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) vox(g, sx * 1.9, 0, sz * 2.3, 0.5, 5.4, 0.5, YEL);
  }
  for (const sz of [-1, 1]) vox(g, 0, 5.0, sz * 2.3, 4.3, 0.4, 0.4, YEL, false);
  vox(g, 0, 2.9, 0, 0.8, 0.9, 0.8, DSTEEL);
  const f = new THREE.Group();
  g.add(f);
  [1.6, 2.5, 3.4, 4.3].forEach((w, i) => {
    vox(f, 0, 3.8 + i * 0.8, 0, w, 0.8, w, BLUE);
  });
  vox(f, 0, 6.95, 0, 4.5, 0.2, 4.5, 0x7fb0e6, false);
  for (let i = 0; i < 12; i++) {
    vox(f, srnd(-1.5, 1.5), 7.0 + (i > 7 ? 0.5 : 0), srnd(-1.5, 1.5), 0.6, 0.55, 0.6, spick(PAL), false);
  }
  const o = {
    g,
    f,
    shake: 0,
    x,
    pulse() {
      this.shake = 0.35;
    },
  };
  HOPPERS.push(o);
  updaters.push((t, dt) => {
    o.shake = Math.max(0, o.shake - dt);
    g.position.x = x + (o.shake > 0 ? Math.sin(t * 70) * 0.06 : 0);
  });
  return o;
}
hopper(-14);
hopper(-11);

/* ============================== hammer press ============================== */
export const pressG = MG(-6, -8);
for (const sz of [-1, 1]) vox(pressG, 0, 0, sz * 1.9, 0.8, 6.2, 0.8, DSTEEL);
vox(pressG, 0, 6.0, 0, 1.6, 0.8, 4.7, YEL);
vox(pressG, 0, 5.0, 0, 1.2, 1.0, 1.2, 0x59627a);
export const ram = new THREE.Group();
ram.position.y = 4.4;
pressG.add(ram);
vox(ram, 0, 0, 0, 1.9, 0.8, 1.9, 0x2b2f3a);
vox(ram, 0, 0.55, 0, 1.95, 0.2, 1.95, YEL, false);
vox(ram, 0, 0.8, 0, 0.45, 1.5, 0.45, STEEL, false);
export const leverG = new THREE.Group();
leverG.position.set(1.4, 3.0, 2.7);
pressG.add(leverG);
vox(leverG, 0, 0, 0, 0.25, 1.5, 0.25, RED, false);
vox(leverG, 0, 1.4, 0, 0.55, 0.4, 0.55, RED, false);
vox(pressG, 1.4, 2.6, 2.7, 0.5, 0.8, 0.5, DSTEEL, false);
updaters.push((t, dt) => {
  leverPhase += dt * 2.2 * speedMult;
  const d = nearD(ST.ham, 1.1);
  const f = d === 99 ? 0 : Math.pow(clamp(1 - Math.abs(d) / 1.0, 0, 1), 0.6);
  ram.position.y = lerp(4.4, 2.72, f);
  leverG.rotation.x = Math.sin(leverPhase) * 0.5;
});

/* ============================== paint booth ============================== */
export const BOOTH = { g: MG(0, -8), mode: 0, target: new THREE.Vector3(1.9, 2.6, -4.3) };
{
  const g = BOOTH.g;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) vox(g, sx * 2.0, 0, sz * 1.7, 0.45, 5.0, 0.45, RED);
  }
  vox(g, 0, 5.0, 0, 4.8, 0.5, 4.2, RED);
  vox(g, 0, 5.5, 0, 4.9, 0.1, 1.0, 0xffffff, false);
  for (const sz of [-1, 1]) {
    vox(g, 0, 3.9, sz * 1.75, 4.4, 1.1, 0.2, 0xfafafa);
    for (const x of [-1.4, 0, 1.4]) vox(g, x, 3.9, sz * 1.86, 0.5, 1.1, 0.06, 0xd7263d, false);
  }
  vox(g, 0, 4.45, 0, 3.6, 0.25, 0.3, DSTEEL, false);
  for (const x of [-1, 0, 1]) vox(g, x, 4.05, 0, 0.3, 0.4, 0.3, 0xe0e0e0, false);
  vox(
    g,
    0,
    5.5,
    0,
    2.0,
    2.0,
    2.0,
    new THREE.MeshLambertMaterial({ color: 0xcfe3f2, transparent: true, opacity: 0.3, depthWrite: false }),
    false,
  );
  BOOTH.liq = vox(g, 0, 5.6, 0, 1.7, 1.3, 1.7, matLiq, false);
  vox(g, 0, 7.5, 0, 2.2, 0.25, 2.2, DSTEEL, false);
  vox(g, 1.6, 2.4, 1.95, 0.6, 0.8, 0.5, DSTEEL, false);
  vox(g, 1.6, 3.3, 1.95, 0.9, 0.15, 0.15, RED, false);
  const h1 = new THREE.Group();
  h1.position.set(1.6, 2.7, 2.2);
  g.add(h1);
  vox(h1, 0, -0.15, 0, 0.3, 0.3, 1.0, 0x1d1d22, false);
  const h2 = new THREE.Group();
  h2.position.z = 1.0;
  h1.add(h2);
  vox(h2, 0, -0.15, 0, 0.3, 0.3, 1.0, 0x1d1d22, false);
  const h3 = new THREE.Group();
  h3.position.z = 1.0;
  h2.add(h3);
  vox(h3, 0, -0.15, 0, 0.3, 0.3, 0.8, 0x1d1d22, false);
  vox(h3, 0, -0.22, 0.8, 0.5, 0.5, 0.35, 0xe0e0e0, false);
  const tip = new THREE.Object3D();
  tip.position.set(0, 0, 1.2);
  h3.add(tip);
  BOOTH.h1 = h1;
  BOOTH.h2 = h2;
  BOOTH.h3 = h3;
  BOOTH.tip = tip;
  const _tp = new THREE.Vector3();
  const _dir = new THREE.Vector3();
  let lastCol = 0xe63946;
  let boothSprayAcc = 0;
  let boothSpillAcc = 0;
  updaters.push((t, dt) => {
    // normal spray
    let best = null;
    let bd = 1.9;
    for (const it of ITEMS) {
      if (it.active && it.state === 0) {
        const d = Math.abs(it.s - ST.paint);
        if (d < bd) {
          bd = d;
          best = it;
        }
      }
    }
    if (best) {
      lastCol = best.col;
      _tc.set(lastCol);
      matLiq.color.copy(_tc);
      boothSprayAcc = Math.min(boothSprayAcc + dt * 60 * speedMult, 6);
      while (boothSprayAcc >= 1) {
        boothSprayAcc -= 1;
        for (const x of [-1, 0, 1]) {
          P.emit(x + rnd(-0.12, 0.12), FY + 4.0, -8 + rnd(-0.12, 0.12), rnd(-0.4, 0.4), -5, rnd(-0.4, 0.4), 0.4, 0.3, 0.6, best.col, 6, 0.75);
        }
      }
    } else {
      boothSprayAcc = 0;
    }
    // accident
    const m = BOOTH.mode;
    if (m === 0) {
      boothSpillAcc = 0;
      h1.rotation.set(1.3, 0, 0);
      h2.rotation.set(0.3, 0, 0);
      h3.rotation.set(0.2, 0, 0);
      g.position.x = 0;
    } else if (m === 1) {
      boothSpillAcc = 0;
      g.position.x = Math.sin(t * 50) * 0.08;
      h1.rotation.set(1.3 + Math.sin(t * 30) * 0.2, 0, 0);
    } else if (m === 2) {
      g.position.x = Math.sin(t * 40) * 0.05;
      h1.rotation.set(-0.1 + Math.sin(t * 9) * 0.45, Math.sin(t * 7.3) * 0.5, 0);
      h2.rotation.set(Math.sin(t * 11) * 0.5, Math.cos(t * 8) * 0.5, 0);
      h3.rotation.set(Math.sin(t * 13) * 0.5, Math.sin(t * 9.5) * 0.6, 0);
      tip.getWorldPosition(_tp);
      _dir.copy(BOOTH.target).sub(_tp);
      const L = _dir.length() || 1;
      _dir.multiplyScalar(1 / L);
      boothSpillAcc = Math.min(boothSpillAcc + dt * 420 * speedMult, 28);
      while (boothSpillAcc >= 1) {
        boothSpillAcc -= 1;
        const c = BOOTH.cols[(Math.random() * BOOTH.cols.length) | 0];
        P.emit(
          _tp.x,
          _tp.y,
          _tp.z,
          _dir.x * 9 + rnd(-1.2, 1.2),
          _dir.y * 9 + rnd(-0.6, 1.4),
          _dir.z * 9 + rnd(-1.2, 1.2),
          0.8,
          0.35,
          0.75,
          c,
          3,
          0.85,
        );
      }
    } else {
      boothSpillAcc = 0;
    }
  });
  BOOTH.cols = [0xe63946, 0x2a9d8f, 0xe9c46a, 0x9b5de5];
}

/* ============================== assembly gantry ============================== */
export const asmG = MG(0, -1);
for (const sz of [-1, 1]) vox(asmG, 0, 0, sz * 2.1, 0.6, 6.0, 0.6, TEAL);
vox(asmG, 0, 5.7, 0, 1.1, 0.8, 4.8, TEAL);
export const asmArm = new THREE.Group();
asmArm.position.y = 5.0;
asmG.add(asmArm);
vox(asmArm, 0, -0.1, 0, 0.7, 0.5, 0.7, DSTEEL);
export const fL = vox(asmArm, -0.3, -0.7, 0, 0.18, 0.65, 0.45, YEL, false);
export const fR = vox(asmArm, 0.3, -0.7, 0, 0.18, 0.65, 0.45, YEL, false);
export const asmRod = vox(asmG, 0, 5.3, 0, 0.4, 0.6, 0.4, STEEL, false);
vox(asmG, 1.7, 0, -2.9, 1.4, 1.3, 1.4, 0x59627a);
vox(asmG, 1.7, 1.3, -2.9, 0.7, 2.2, 0.7, 0x59627a);
vox(asmG, 2.3, 3.4, -2.7, 0.3, 0.3, 0.3, 0xffb347, false);
let asmSparkAcc = 0;
updaters.push((t, dt) => {
  const f = sstep(prox(ST.asm, 1.3) * 1.3);
  asmArm.position.y = lerp(5.0, 3.5, f);
  const op = 1 - f * 0.55;
  fL.position.x = -0.3 - 0.28 * op;
  fR.position.x = 0.3 + 0.28 * op;
  asmRod.position.y = asmArm.position.y + 0.3;
  asmRod.scale.y = Math.max(0.2, 5.7 - asmRod.position.y);
  if (f > 0.85) {
    asmSparkAcc = Math.min(asmSparkAcc + dt * 120 * speedMult, 12);
    while (asmSparkAcc >= 1) {
      asmSparkAcc -= 1;
      PA.emit(rnd(-0.4, 0.4), FY + 3.0, -1 + rnd(-0.4, 0.4), rnd(-2, 2), rnd(1, 3), rnd(-2, 2), 0.3, 0.25, 0.05, 0xbfe8ff, 6, 1);
    }
  } else {
    asmSparkAcc = 0;
  }
});

/* ============================== QA arch ============================== */
export const qaG = MG(-8, -1);
for (const sz of [-1, 1]) vox(qaG, 0, 0, sz * 1.9, 0.5, 5.0, 0.5, 0x4a4f63);
vox(qaG, 0, 4.6, 0, 0.9, 0.7, 4.3, 0x4a4f63);
vox(qaG, 0, 5.3, 0, 0.6, 0.5, 0.6, matLampG, false);
export const scanL = vox(qaG, 0, 2, 0, 0.08, 0.08, 3.3, bas(0x4dff88), false);
updaters.push((t, dt) => {
  qaPhase += dt * 14 * speedMult;
  const p = prox(ST.qa, 1.0);
  scanL.visible = p > 0.05;
  scanL.position.y = 1.7 + (0.5 + 0.5 * Math.sin(qaPhase)) * 1.5;
  matLampG.color.setHex(p > 0.05 ? 0xffffff : 0x44ff88);
  if (p > 0.05) matLampG.color.setHex(0xb8ffcf);
});

/* ============================== boxing machine ============================== */
export const boxG = MG(-12, 2.5);
for (const sx of [-1, 1]) {
  vox(boxG, sx * 2.2, 1.0, 0, 0.5, 4.4, 4.6, TEAL);
  vox(boxG, sx * 2.48, 2.0, 0, 0.1, 1.4, 3.6, YEL, false);
  vox(boxG, sx * 2.9, 2.4, 0, 0.9, 0.9, 1.2, DSTEEL);
}
vox(boxG, 0, 5.0, 0, 4.9, 0.7, 4.6, TEAL);
for (let i = 0; i < 4; i++) vox(boxG, (i % 2) * 0.2, 5.7 + i * 0.35, 0, 2.5, 0.35, 2.1, 0xc9a06a, false);
export const pistons = [-1, 1].map((sx) => vox(boxG, sx * 2.55, 2.55, 0, 0.7, 0.6, 0.6, STEEL, false));
vox(boxG, 1.6, 5.7, -1.4, 0.8, 1.8, 0.8, DSTEEL);
vox(boxG, -1.6, 5.7, 1.6, 0.5, 0.5, 0.5, matLampB, false);
updaters.push((t, dt) => {
  boxPhase += dt * 16 * speedMult;
  const p = prox(ST.box, 2.2);
  const ext = p > 0.05 ? (0.5 + 0.5 * Math.sin(boxPhase)) * 0.55 * p : 0;
  pistons[0].position.x = -2.55 + ext;
  pistons[1].position.x = 2.55 - ext;
  if (p > 0.3 && Math.random() < dt * 14 * speedMult) {
    P.emit(-12 + 1.6, FY + 7.5, 2.5 - 1.4, rnd(-0.3, 0.3), 2.2, rnd(-0.3, 0.3), 1.2, 0.5, 1.7, 0xe8eef8, -0.2, 0.5);
  }
});

/* ============================== wrapper & bow machines ============================== */
export const MACH = {
  wrap: { g: MG(-4, 6), bx: -4, shake: 0 },
  bow: { g: MG(4, 6), bx: 4, shake: 0 },
};

export const wrapG = MACH.wrap.g;
for (const sx of [-1, 1]) {
  for (const sz of [-1, 1]) vox(wrapG, sx * 1.9, 0, sz * 1.75, 0.45, 4.8, 0.45, 0xf4f4f4);
}
for (const sz of [-1, 1]) {
  vox(wrapG, 0, 3.5, sz * 1.75, 3.8, 1.3, 0.35, RED);
  for (const x of [-1.2, 0, 1.2]) vox(wrapG, x, 3.5, sz * 1.95, 0.5, 1.3, 0.06, 0xffffff, false);
}
vox(wrapG, 0, 4.8, 0, 4.1, 0.6, 4.1, RED);
export const reel = new THREE.Group();
reel.position.set(0, 6.5, 0);
wrapG.add(reel);
for (const z of [-0.9, 0.9]) vox(reel, 0, -1.5, z, 3.0, 3.0, 0.25, 0xf4f4f4, false);
vox(reel, 0, -0.9, 0, 1.8, 1.8, 1.4, 0xd7263d, false);
vox(wrapG, 0, 5.4, 0, 0.4, 1.6, 0.4, DSTEEL, false);
export const flaps = [1, -1].map((sd) => {
  const f = new THREE.Group();
  f.position.set(0, 3.6, sd * 1.4);
  wrapG.add(f);
  vox(f, 0, -1.4, 0, 2.4, 1.4, 0.12, 0xd7263d, false);
  return f;
});
updaters.push((t, dt) => {
  const p = prox(ST.wrap, 1.8);
  reelPhase += dt * (1.2 + p * 4) * speedMult;
  reel.rotation.z = reelPhase;
  flaps[0].rotation.x = 0.95 * sstep(p * 1.4);
  flaps[1].rotation.x = -0.95 * sstep(p * 1.4);
  const M = MACH.wrap;
  M.g.position.x = M.bx + (M.shake > 0 ? (Math.random() - 0.5) * 0.14 : 0);
});

export const bowG = MACH.bow.g;
vox(bowG, 0, 0, -2.6, 0.9, 6.0, 0.9, 0x7b3fa0);
export const bowArm = new THREE.Group();
bowArm.position.set(0, 5.2, -2.2);
bowG.add(bowArm);
vox(bowArm, 0, 0, 1.3, 0.7, 0.5, 2.7, 0x9b5de5);
vox(bowArm, 0, -1.0, 2.3, 0.95, 1.0, 0.95, 0xffd45e, false);
vox(bowArm, 0, 0.5, 2.3, 0.6, 0.6, 1.3, 0xd7263d, false);
vox(bowG, -1.6, 0, -2.8, 1.4, 0.9, 1.4, 0xc58b4a);
vox(bowG, -1.6, 0.9, -2.8, 0.9, 0.9, 0.9, 0xd7263d, false);
let bowSparkAcc = 0;
updaters.push((t, dt) => {
  const f = sstep(prox(ST.bow, 1.0) * 1.3);
  bowArm.position.y = lerp(5.2, 4.3, f);
  const M = MACH.bow;
  M.g.position.x = M.bx + (M.shake > 0 ? (Math.random() - 0.5) * 0.14 : 0);
  if (f > 0.9) {
    bowSparkAcc = Math.min(bowSparkAcc + dt * 120 * speedMult, 12);
    while (bowSparkAcc >= 1) {
      bowSparkAcc -= 1;
      PA.emit(4 + rnd(-0.3, 0.3), FY + 3.2, 6 + rnd(-0.3, 0.3), rnd(-1.5, 1.5), rnd(1, 3), rnd(-1.5, 1.5), 0.4, 0.25, 0.05, 0xffe27a, 5, 1);
    }
  } else {
    bowSparkAcc = 0;
  }
});

/* ============================== alarm beacon + jam prop ============================== */
export const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff2020 });
export const BEACON = new THREE.Group();
scene.add(BEACON);
BEACON.visible = false;
BEACON.userData.clickable = 'jamBeacon';
const beaconPole = vox(BEACON, 0, 0, 0, 0.3, 3.0, 0.3, DSTEEL);
beaconPole.userData.clickable = 'jamBeacon';
const beaconLamp = vox(BEACON, 0, 3.0, 0, 0.8, 0.8, 0.8, beaconMat, false);
beaconLamp.userData.clickable = 'jamBeacon';

export const JAMPROP = new THREE.Group();
scene.add(JAMPROP);
JAMPROP.visible = false;
for (let i = 0; i < 9; i++) {
  vox(
    JAMPROP,
    rnd(-0.7, 0.7),
    rnd(0, 1.1),
    rnd(-0.6, 0.6),
    rnd(0.15, 0.3),
    rnd(0.15, 0.4),
    rnd(0.8, 1.6),
    pick([0xd7263d, 0xffd45e, 0xf4f4f4, 0x2a9d8f]),
    false,
  ).rotation.set(rnd(-0.6, 0.6), rnd(TAU), rnd(-0.6, 0.6));
}

/* ============================== cranes & sacks ============================== */
export class Hook {
  constructor(x, y, z) {
    this.x = x;
    this.y = y;
    this.z = z;
    this.q = [];
    this.g = new THREE.Group();
    scene.add(this.g);
    vox(this.g, 0, -0.55, 0, 0.7, 0.55, 0.7, YEL);
    vox(this.g, 0, -0.85, 0, 0.18, 0.35, 0.18, DSTEEL, false);
    this.g.position.set(x, y, z);
  }
  add(s) {
    this.q.push(s);
    return this;
  }
  update(dt) {
    const c = this.q[0];
    if (c) {
      let done = false;
      if (c.k === 'move') {
        const dx = c.x - this.x;
        const dz = c.z - this.z;
        const d = Math.hypot(dx, dz);
        const sp = (c.sp || 4) * Math.min(1, 0.25 + d / 2);
        const st = sp * dt;
        if (d <= st) {
          this.x = c.x;
          this.z = c.z;
          done = true;
        } else {
          this.x += (dx / d) * st;
          this.z += (dz / d) * st;
        }
      } else if (c.k === 'y') {
        const d = c.y - this.y;
        const sp = (c.sp || 3) * Math.min(1, 0.3 + Math.abs(d) / 1.2);
        const st = sp * dt;
        if (Math.abs(d) <= st) {
          this.y = c.y;
          done = true;
        } else this.y += Math.sign(d) * st;
      } else if (c.k === 'wait') {
        c.t -= dt;
        if (c.t <= 0) done = true;
      } else if (c.k === 'fn') {
        c.f();
        done = true;
      }
      if (done) this.q.shift();
    }
    this.g.position.set(this.x, this.y, this.z);
  }
}

export function makeSack() {
  const g = new THREE.Group();
  const m = lam(0xa3733f);
  const m2 = lam(0x8a5f30);
  vox(g, 0, 0, 0, 2.0, 2.3, 1.7, m);
  vox(g, 0, 2.3, 0, 1.5, 0.5, 1.3, m2);
  vox(g, 0, 2.75, 0, 1.1, 0.4, 0.9, m);
  vox(g, 0, 2.25, 0, 1.65, 0.18, 1.45, lam(0xc1121f), false);
  vox(g, 0, 0.8, 0.86, 0.9, 0.9, 0.06, lam(0xf4f4f4), false);
  vox(g, 0, 1.05, 0.9, 0.4, 0.4, 0.05, lam(0xd7263d), false);
  const top = new THREE.Group();
  top.position.y = 2.9;
  g.add(top);
  return { g, top, H: 3.0, count: 0, res: 0 };
}

// indoor gantry crane
export const indoorCrane = (() => {
  const palA = { x: 15.5, z: -6.5 };
  const palB = { x: -14.5, z: 10 };
  const CS = 0.55;
  const br = new THREE.Group();
  scene.add(br);
  vox(br, 0, 8.4, 0, 0.9, 0.8, 24.6, YEL);
  for (const z of [-12.2, 12.2]) vox(br, 0, 8.1, z, 1.8, 0.9, 1.2, DSTEEL);
  const tr = new THREE.Group();
  br.add(tr);
  vox(tr, 0, 7.5, 0, 1.8, 0.9, 1.6, 0xe07a1b);
  const hk = new Hook(palA.x, 7.2, palA.z);
  const cable = vox(scene, 0, 0, 0, 0.12, 1, 0.12, DSTEEL, false);
  const sk = makeSack();
  sk.g.scale.setScalar(CS);
  scene.add(sk.g);
  sk.g.position.set(palA.x, FY + 0.3, palA.z);
  let at = 'A';
  const HOLD = 0.85 + sk.H * CS;
  const PICK = FY + 0.3 + HOLD;
  function job() {
    const src = at === 'A' ? palA : palB;
    const dst = at === 'A' ? palB : palA;
    hk.add({ k: 'move', x: src.x, z: src.z, sp: 4 })
      .add({ k: 'y', y: PICK })
      .add({ k: 'wait', t: 0.7 })
      .add({
        k: 'fn',
        f: () => {
          hk.g.add(sk.g);
          sk.g.position.set(0, -HOLD, 0);
        },
      })
      .add({ k: 'y', y: 7.2 })
      .add({ k: 'move', x: 12, z: 9.8, sp: 4.5 })
      .add({ k: 'move', x: dst.x, z: dst.z, sp: 4.5 })
      .add({ k: 'y', y: PICK })
      .add({ k: 'wait', t: 0.6 })
      .add({
        k: 'fn',
        f: () => {
          scene.add(sk.g);
          sk.g.position.set(dst.x, FY + 0.3, dst.z);
          at = at === 'A' ? 'B' : 'A';
        },
      })
      .add({ k: 'y', y: 7.2 })
      .add({ k: 'wait', t: 3.5 })
      .add({ k: 'fn', f: job });
  }
  hk.add({ k: 'wait', t: 1.5 }).add({ k: 'fn', f: job });
  updaters.push((t, dt) => {
    hk.update(dt);
    br.position.x = hk.x;
    tr.position.z = hk.z;
    cable.position.set(hk.x, hk.y, hk.z);
    cable.scale.y = Math.max(0.1, 7.5 - hk.y);
  });
  return { br, tr, hk, cable, sk };
})();

// outdoor dock crane
export const hookO = new Hook(39, 11.5, 4);
{
  const tr = new THREE.Group();
  scene.add(tr);
  vox(tr, 0, 11.7, 0, 1.8, 0.8, 1.6, 0xe07a1b);
  const cable = vox(scene, 0, 0, 0, 0.14, 1, 0.14, DSTEEL, false);
  updaters.push((t, dt) => {
    hookO.update(dt);
    tr.position.set(hookO.x, 0, 4);
    cable.position.set(hookO.x, hookO.y, 4);
    cable.scale.y = Math.max(0.1, 11.7 - hookO.y);
  });
}
