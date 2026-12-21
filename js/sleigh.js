import * as THREE from 'three';
import { TAU, rnd, pick, clamp, V, FY, CAP, BOXC } from './utils.js';
import { scene, lam, bas, vox } from './renderer.js';
import { P, PA, burst } from './particles.js';
import { hookO } from './machines.js';
import * as PROD from './production.js';
import { sack, setSack, newSack } from './production.js';
import { forced, craneShot, takeoffShot, landShot } from './camera.js';

/* ============================== constants & scratch ============================== */
export const PADX = 41;
export const PADZ = 5;
export const T_FLY = 11;

const _a = V(0, 0, 0);
const _b = V(0, 0, 0);
const _dir = V(0, 0, 0);
const _nv = V(0, 0, 0);

let sleighCap = CAP;
let _capOverride = false;
let _onEvent = null;
let depSparkAcc = 0;
let arrSparkAcc = 0;

function emitEvent(name, detail) {
  if (_onEvent) _onEvent(name, detail);
}

export function setEventHandler(fn) {
  _onEvent = typeof fn === 'function' ? fn : null;
}

export function setSleighCap(c) {
  const n = Math.max(1, Math.round(Number(c) || CAP));
  sleighCap = n;
  _capOverride = true;
  return sleighCap;
}

export function getSleighCap() {
  if (!_capOverride && typeof PROD.getCap === 'function') return PROD.getCap();
  return sleighCap;
}

export function getSleighState() {
  return cyc.state;
}

/* ============================== reindeer & sleigh builders ============================== */
export function makeReindeer(rud) {
  const g = new THREE.Group();
  const br = lam(0x8a5a2e);
  const lt = lam(0xe9d6b4);
  const dk = lam(0x3a2412);
  const tan = lam(0xc9b087);
  const ha = lam(0xc1121f);
  vox(g, 0, 1.9, 0, 1.2, 1.25, 2.4, br);
  vox(g, 0, 1.75, 0, 1.0, 0.3, 2.0, lt, false);
  vox(g, 0, 2.9, 1.3, 0.8, 1.5, 0.8, br);
  const h = new THREE.Group();
  h.position.set(0, 3.8, 1.65);
  g.add(h);
  vox(h, 0, 0, 0, 0.8, 0.8, 1.1, br);
  vox(h, 0, -0.1, 0.65, 0.55, 0.5, 0.4, lt, false);
  const nose = vox(h, 0, 0.0, 0.88, 0.28, 0.28, 0.18, rud ? bas(0xff2a2a) : dk, false);
  for (const sx of [-1, 1]) {
    vox(h, sx * 0.3, 0.45, 0.35, 0.12, 0.14, 0.05, dk, false);
    vox(h, sx * 0.5, 0.55, -0.05, 0.28, 0.25, 0.15, br, false);
    vox(h, sx * 0.25, 0.8, -0.2, 0.15, 1.2, 0.15, tan, false);
    vox(h, sx * 0.5, 1.35, -0.2, 0.5, 0.15, 0.15, tan, false);
    vox(h, sx * 0.72, 1.45, -0.2, 0.15, 0.55, 0.15, tan, false);
    vox(h, sx * 0.35, 1.55, 0.1, 0.15, 0.15, 0.5, tan, false);
  }
  vox(g, 0, 2.9, -1.3, 0.4, 0.4, 0.3, lam(0xffffff), false);
  const legs = [];
  for (const [x, z] of [[-0.38, 0.85], [0.38, 0.85], [-0.38, -0.85], [0.38, -0.85]]) {
    const l = new THREE.Group();
    l.position.set(x, 1.9, z);
    g.add(l);
    vox(l, 0, -1.9, 0, 0.35, 1.9, 0.35, br, false);
    vox(l, 0, -1.9, 0, 0.42, 0.25, 0.42, dk, false);
    legs.push(l);
  }
  vox(g, 0, 1.85, 1.0, 1.3, 1.4, 0.25, ha, false);
  vox(g, 0, 1.6, 1.2, 0.3, 0.3, 0.3, bas(0xffd23f), false);
  g.scale.setScalar(0.85);
  return { g, legs, head: h, nose, rud };
}

export function makeSleigh() {
  const root = new THREE.Group();
  scene.add(root);
  const GOLD = 0xd9a21b;
  const R2 = 0xb3202c;
  for (const sx of [-1, 1]) {
    vox(root, sx * 1.3, 0, 0, 0.3, 0.3, 5.2, GOLD);
    vox(root, sx * 1.3, 0.2, 2.8, 0.3, 0.9, 0.5, GOLD);
    vox(root, sx * 1.3, 0.3, 1.2, 0.25, 0.7, 0.25, GOLD);
    vox(root, sx * 1.3, 0.3, -1.2, 0.25, 0.7, 0.25, GOLD);
    vox(root, sx * 1.5, 1.2, -0.2, 0.3, 1.2, 4.2, R2);
    vox(root, sx * 1.5, 2.35, -0.2, 0.38, 0.2, 4.5, GOLD, false);
  }
  vox(root, 0, 0.9, 0, 3.0, 0.3, 4.6, 0x8f1b25);
  vox(root, 0, 1.2, -2.3, 3.0, 1.8, 0.3, R2);
  vox(root, 0, 2.9, -2.3, 3.3, 0.25, 0.4, GOLD, false);
  vox(root, 0, 1.2, 2.2, 3.0, 1.0, 0.35, R2);
  vox(root, 0, 2.1, 2.4, 3.0, 0.5, 0.3, GOLD, false);
  vox(root, 0, 1.2, 0.6, 2.4, 0.6, 1.3, 0x7a1620);
  vox(root, 0, 1.8, 0.45, 1.5, 1.5, 1.1, 0xd7263d);
  vox(root, 0, 2.3, 0.45, 1.56, 0.25, 1.16, 0x1a1a1a, false);
  vox(root, 0, 2.28, 1.03, 0.4, 0.3, 0.06, bas(0xffd23f), false);
  vox(root, 0, 3.3, 0.5, 1.0, 0.9, 0.95, lam(0xf3c9a1));
  vox(root, 0, 3.0, 0.95, 1.0, 0.8, 0.25, lam(0xffffff), false);
  vox(root, 0, 3.15, 0.95, 0.2, 0.2, 0.1, lam(0xe58a7a), false);
  vox(root, -0.22, 3.6, 0.98, 0.14, 0.14, 0.05, lam(0x111111), false);
  vox(root, 0.22, 3.6, 0.98, 0.14, 0.14, 0.05, lam(0x111111), false);
  vox(root, 0, 4.15, 0.45, 1.15, 0.55, 1.1, 0xd7263d);
  vox(root, 0, 4.7, 0.35, 0.8, 0.5, 0.8, 0xd7263d, false);
  vox(root, 0, 5.2, 0.1, 0.5, 0.4, 0.5, lam(0xffffff), false);
  vox(root, 0, 4.1, 0.5, 1.25, 0.2, 1.25, lam(0xffffff), false);
  const armL = new THREE.Group();
  armL.position.set(-0.95, 3.1, 0.5);
  root.add(armL);
  vox(armL, 0, -0.9, 0, 0.4, 0.9, 0.4, 0xd7263d, false);
  armL.rotation.x = -1.0;
  const armR = new THREE.Group();
  armR.position.set(0.95, 3.1, 0.5);
  root.add(armR);
  vox(armR, 0, -0.9, 0, 0.4, 0.9, 0.4, 0xd7263d, false);
  vox(armR, 0, -1.1, 0, 0.36, 0.3, 0.36, lam(0xffffff), false);
  for (const sx of [-1, 1]) {
    vox(root, sx * 1.1, 2.0, 9.5, 0.14, 0.14, 14.4, 0x5b3a1e, false);
    vox(root, sx * 0.55, 2.9, 3.5, 0.07, 0.07, 3.8, 0x7a1620, false);
  }
  const deer = [];
  for (let i = 0; i < 4; i++) {
    for (const sx of [-1, 1]) {
      const r = makeReindeer(i === 3 && sx > 0);
      r.g.position.set(sx * 1.15, 0, 6.4 + 3.4 * i);
      root.add(r.g);
      deer.push(r);
    }
  }
  return { root, deer, armR, ph: 0, sack: null, rudAcc: 0 };
}

export const sleighs = [makeSleigh(), makeSleigh()];
sleighs[0].root.position.set(PADX, FY, PADZ);
sleighs[1].root.visible = false;

export function animSleigh(Sl, dt, t, gallop, paw) {
  if (!Sl.root.visible) return;
  Sl.ph += dt * (3 + gallop * 9);
  Sl.deer.forEach((d, i) => {
    const a = Math.sin(Sl.ph + i * 0.45) * 0.9 * gallop;
    const b = Math.sin(Sl.ph + i * 0.45 + 1.3) * 0.9 * gallop;
    const pawA = paw > 0 ? Math.max(0, Math.sin(t * 6 + i * 1.7)) * 0.9 * paw * (i % 2 ? 0.5 : 1) : 0;
    d.legs[0].rotation.x = a - pawA;
    d.legs[1].rotation.x = a * (gallop > 0 ? 1 : 0);
    d.legs[2].rotation.x = b;
    d.legs[3].rotation.x = b;
    const graze = gallop < 0.1 && Math.sin(t * 0.4 + i * 2.1) > 0.75 ? 0.55 : 0;
    d.head.rotation.x += (0.12 + graze + Math.sin(Sl.ph * 0.7 + i) * 0.1 * (0.3 + gallop) - d.head.rotation.x) * Math.min(1, dt * 4);
    if (d.rud) {
      Sl.rudAcc = Math.min(Sl.rudAcc + dt * 60, 6);
      if (Sl.rudAcc >= 1) {
        d.nose.getWorldPosition(_nv);
        while (Sl.rudAcc >= 1) {
          Sl.rudAcc -= 1;
          PA.emit(_nv.x, _nv.y, _nv.z, 0, 0, 0, 0.09, 1.5, 1.8, 0xff3030, 0, 0.9);
        }
      }
    } else if (gallop < 0.2 && Math.random() < dt * 0.5) {
      d.nose.getWorldPosition(_nv);
      P.emit(_nv.x, _nv.y, _nv.z, rnd(-0.2, 0.2), 0.5, rnd(0.5, 1), 1.0, 0.3, 1.0, 0xe8f0ff, -0.1, 0.5);
    }
  });
  Sl.armR.rotation.z = 1.2 + Math.sin(t * 5) * 0.45;
}

/* ============================== starter sack & flight cycle ============================== */
export function initStarterSack() {
  if (sack) return sack;
  const s = newSack();
  s.count = 9;
  s.g.scale.setScalar(0.7 + (0.45 * 9) / getSleighCap());
  for (let i = 0; i < 9; i++) {
    const m = vox(s.top, rnd(-0.55, 0.55), rnd(-0.3, 0.35), rnd(-0.4, 0.4), 0.55, 0.5, 0.55, lam(pick(BOXC)), false);
    m.rotation.y = rnd(TAU);
  }
  setSack(s);
  return s;
}
initStarterSack();

export const cyc = { state: 'wait', t: 0, ft: 0, cur: 0, dep: null, arr: null };

export function startCrane() {
  const old = sack;
  old.state = 'lifting';
  const sl = sleighs[cyc.cur];
  forced.push(craneShot());
  const H = old.H * old.g.scale.x;
  const hold = 0.85 + H;
  hookO
    .add({ k: 'move', x: 37, z: 4, sp: 5 })
    .add({ k: 'y', y: FY + 0.35 + hold, sp: 3.5 })
    .add({ k: 'wait', t: 0.6 })
    .add({
      k: 'fn',
      f: () => {
        hookO.g.add(old.g);
        old.g.position.set(0, -hold, 0);
        setSack(newSack());
      },
    })
    .add({ k: 'y', y: 7.5, sp: 3.5 })
    .add({ k: 'move', x: PADX, z: 4, sp: 5 })
    .add({ k: 'y', y: FY + 1.2 + hold, sp: 2.5 })
    .add({ k: 'wait', t: 0.6 })
    .add({
      k: 'fn',
      f: () => {
        sl.root.add(old.g);
        old.g.position.set(0, 1.2, -1.0);
        cyc.state = 'ready';
        cyc.t = 0;
        sl.sack = old;
      },
    })
    .add({ k: 'y', y: 11.5, sp: 4 })
    .add({ k: 'move', x: 39, z: 4, sp: 5 });
}

export function triggerLaunch() {
  if (cyc.state !== 'wait') return false;
  if (sack && sack.state === 'fill') {
    cyc.state = 'crane';
    startCrane();
  } else {
    cyc.state = 'ready';
    cyc.t = 0;
  }
  return true;
}

export function takeoffPos(u, o) {
  o.x = PADX + 45 * u * u * u;
  o.z = PADZ + 150 * u * u;
  const k = Math.max(0, (u - 0.2) / 0.8);
  o.y = FY + 90 * k * k;
}

export function landPos(v, o) {
  const w = 1 - v;
  o.x = PADX - 70 * w * w;
  o.z = PADZ - 190 * w * w;
  // Glide slope w^1.8 keeps full sleigh + reindeer footprint >3m above z=-4 railing (top 2.85)
  // while staying >3.2m below the gantry crane beam (y=12.5)
  o.y = FY + 95 * Math.pow(w, 1.8);
}

export function updateCycle(dt, t) {
  const cur = sleighs[cyc.cur];
  if (cyc.state === 'wait') {
    if (sack && sack.count >= getSleighCap() && sack.res === 0 && sack.state === 'fill') {
      cyc.state = 'crane';
      startCrane();
    }
    animSleigh(cur, dt, t, 0, 0);
  } else if (cyc.state === 'crane') {
    animSleigh(cur, dt, t, 0, 0);
  } else if (cyc.state === 'ready') {
    cyc.t += dt;
    animSleigh(cur, dt, t, 0, Math.min(1, cyc.t / 1.0));
    if (cyc.t > 2.0) {
      cyc.state = 'fly';
      cyc.ft = 0;
      depSparkAcc = 0;
      arrSparkAcc = 0;
      cyc.dep = cur;
      cyc.arr = sleighs[1 - cyc.cur];
      cyc.arr.root.visible = true;
      cyc.arr.sack = null;
      forced.push(takeoffShot(), landShot());
      emitEvent('sleighTakeoff', { sleighIndex: cyc.cur });
    }
  } else if (cyc.state === 'fly') {
    cyc.ft += dt;
    const u = Math.min(1, cyc.ft / T_FLY);
    const dep = cyc.dep;
    const arr = cyc.arr;
    takeoffPos(u, _a);
    dep.root.position.set(_a.x, _a.y, _a.z);
    if (u < 0.999) {
      takeoffPos(Math.min(1, u + 0.012), _b);
      _dir.subVectors(_b, _a);
    } else {
      takeoffPos(Math.max(0, u - 0.012), _b);
      _dir.subVectors(_a, _b);
    }
    dep.root.lookAt(_a.x + _dir.x, _a.y + _dir.y, _a.z + _dir.z);
    dep.root.rotateZ(-0.18 * u);
    const gal = Math.min(1, u * 5);
    animSleigh(dep, dt, t, gal, 0);
    if (u > 0.12 && _dir.lengthSq() > 1e-8) {
      _dir.normalize().negate();
      depSparkAcc = Math.min(depSparkAcc + dt * 180, 12);
      while (depSparkAcc >= 1) {
        depSparkAcc -= 1;
        const sp = rnd(3, 8);
        PA.emit(
          _a.x + _dir.x * 3 + rnd(-1, 1),
          _a.y + _dir.y * 3 + rnd(1, 3),
          _a.z + _dir.z * 3 + rnd(-1, 1),
          _dir.x * sp + rnd(-1, 1),
          _dir.y * sp + rnd(-1, 1),
          _dir.z * sp + rnd(-1, 1),
          1.1,
          0.5,
          0.1,
          pick([0xffd45e, 0xffffff, 0x80ffea, 0xff9ad6]),
          0,
          1,
        );
      }
    }
    landPos(u, _a);
    arr.root.position.set(_a.x, _a.y, _a.z);
    if (u > 0.001) {
      landPos(Math.max(0, u - 0.012), _b);
      _dir.subVectors(_a, _b);
    } else {
      landPos(Math.min(1, u + 0.012), _b);
      _dir.subVectors(_b, _a);
    }
    if (u < 0.985) {
      arr.root.lookAt(_a.x + _dir.x, _a.y + _dir.y, _a.z + _dir.z);
    } else arr.root.rotation.set(0, 0, 0);
    animSleigh(arr, dt, t, u < 0.88 ? 1 : clamp((1 - u) / 0.12, 0, 1), 0);
    if (u < 0.9 && _dir.lengthSq() > 1e-8) {
      _dir.normalize().negate();
      arrSparkAcc = Math.min(arrSparkAcc + dt * 120, 12);
      while (arrSparkAcc >= 1) {
        arrSparkAcc -= 1;
        const sp = rnd(2, 6);
        PA.emit(
          _a.x + _dir.x * 3 + rnd(-1, 1),
          _a.y + _dir.y * 3 + rnd(0.8, 2.6),
          _a.z + _dir.z * 3 + rnd(-1, 1),
          _dir.x * sp + rnd(-1, 1),
          _dir.y * sp + rnd(-1, 1),
          _dir.z * sp + rnd(-1, 1),
          1.0,
          0.5,
          0.1,
          pick([0xffd45e, 0xffffff, 0x80ffea]),
          0,
          1,
        );
      }
    }
    if (u >= 1) {
      dep.root.visible = false;
      if (dep.sack) {
        dep.root.remove(dep.sack.g);
        dep.sack = null;
      }
      arr.root.position.set(PADX, FY, PADZ);
      arr.root.rotation.set(0, 0, 0);
      cyc.cur = 1 - cyc.cur;
      cyc.state = 'wait';
      depSparkAcc = 0;
      arrSparkAcc = 0;
      burst(PADX, FY + 0.5, PADZ + 3, 24, 0xffffff, 4, 1.2, 0.8, 0.1, 1, P);
      emitEvent('sleighLand', { sleighIndex: cyc.cur });
    }
  }
}
