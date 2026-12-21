import * as THREE from 'three';
import { rnd, pick, V, SNOW, BOXC } from './utils.js';
import { scene, bas, vox } from './renderer.js';
import { P, PA } from './particles.js';
import { trackAt } from './world.js';

/* ============================== train state ============================== */
export const TRAIN = { d: rnd(0, 300), parts: [], loco: null };

const _tt = {};
const _nv = V(0, 0, 0);
let headAcc = 0;
let _onEvent = null;

export function setEventHandler(fn) {
  _onEvent = typeof fn === 'function' ? fn : null;
}

export function getTrainPosition(out) {
  const p = TRAIN.loco ? TRAIN.loco.g.position : null;
  const x = p ? p.x : 0;
  const y = p ? p.y : 0;
  const z = p ? p.z : 0;
  if (out) {
    out.x = x;
    out.y = y;
    out.z = z;
    return out;
  }
  return { x, y, z };
}

export function triggerWhistle() {
  const L = TRAIN.loco;
  if (!L || !L.smoke) return false;
  L.smoke.getWorldPosition(_nv);
  for (let i = 0; i < 16; i++) {
    const k = i / 15;
    P.emit(
      _nv.x + rnd(-0.35, 0.35),
      _nv.y + k * 0.6,
      _nv.z + rnd(-0.35, 0.35),
      rnd(-0.9, 0.9),
      2.6 + rnd(1.0, 2.8),
      rnd(-0.9, 0.9),
      2.2 + rnd(0.8, 1.8),
      0.9,
      4.2,
      0xf5f9ff,
      -0.25,
      0.78,
    );
  }
  if (_onEvent) _onEvent('trainWhistle', getTrainPosition());
  return true;
}

/* ============================== train builders ============================== */
export function makeWheels(g, zs, r = 1.0) {
  for (const sx of [-1, 1]) {
    for (const z of zs) {
      vox(g, sx * 1.28, -0.05, z, 0.35, r + 0.2, r + 0.2, 0x222428, false);
      vox(g, sx * 1.42, 0.2, z, 0.1, 0.4, 0.4, 0xd9a21b, false);
    }
  }
}

export function trainLoco() {
  const g = new THREE.Group();
  scene.add(g);
  vox(g, 0, 0.3, 0.4, 2.2, 0.6, 6.6, 0x333640);
  vox(g, 0, 0.9, 0.9, 2.3, 2.0, 4.2, 0x23262d);
  vox(g, 0, 0.9, 3.2, 2.4, 2.1, 0.4, 0x14161a);
  vox(g, 0, 1.6, 0.9, 2.34, 0.25, 4.2, 0xd9a21b, false);
  vox(g, 0, 2.0, 3.5, 0.6, 0.6, 0.25, bas(0xfff2a8), false);
  vox(g, 0, 2.9, 2.5, 0.8, 1.4, 0.8, 0x14161a);
  vox(g, 0, 4.3, 2.5, 1.3, 0.35, 1.3, 0xd9a21b, false);
  vox(g, 0, 0.9, -2.2, 2.8, 3.4, 2.4, 0xc1121f);
  vox(g, 0, 4.3, -2.2, 3.3, 0.35, 2.9, 0x7a0f18);
  vox(g, 0, 4.65, -2.2, 3.3, 0.25, 2.9, SNOW, false);
  for (const sx of [-1, 1]) vox(g, sx * 1.42, 2.4, -2.2, 0.1, 1.0, 1.1, bas(0xffd27a), false);
  vox(g, 0, 0.2, 3.7, 2.0, 0.5, 0.6, 0xd9a21b, false);
  makeWheels(g, [2.4, 0.7, -0.9], 1.0);
  makeWheels(g, [-2.6], 0.8);
  const smoke = new THREE.Object3D();
  smoke.position.set(0, 4.8, 2.5);
  g.add(smoke);
  const head = new THREE.Object3D();
  head.position.set(0, 2.2, 4.2);
  g.add(head);
  return { g, off: 0, smoke, head };
}

export function trainCar(type, off) {
  const g = new THREE.Group();
  scene.add(g);
  vox(g, 0, 0.3, 0, 2.4, 0.5, 4.0, 0x333640);
  makeWheels(g, [-1.3, 1.3], 0.9);
  if (type === 0) {
    vox(g, 0, 0.8, 0, 2.2, 1.2, 3.0, 0x2a2a2f);
    vox(g, 0, 2.0, 0, 2.0, 0.8, 2.4, 0x111114, false);
  } else if (type === 1) {
    const c = pick([0xc1121f, 0x2a6fd1, 0x2e9e4f]);
    vox(g, 0, 0.8, 0, 2.5, 2.4, 3.8, c);
    vox(g, 0, 3.2, 0, 2.7, 0.3, 4.0, 0xf4f4f4);
    vox(g, 0, 3.5, 0, 2.7, 0.25, 4.0, SNOW, false);
    vox(g, 0, 1.6, 0, 2.56, 0.3, 3.0, 0xffd45e, false);
  } else if (type === 2) {
    vox(g, 0, 0.8, 0, 2.5, 0.3, 3.8, 0x7a4a2b);
    for (let i = 0; i < 7; i++) {
      const c = pick(BOXC);
      vox(g, rnd(-0.7, 0.7), 1.1 + (i > 4 ? 1.0 : 0), rnd(-1.2, 1.2), rnd(0.9, 1.3), rnd(0.9, 1.1), rnd(0.9, 1.3), c, false);
    }
  } else if (type === 3) {
    vox(g, 0, 0.8, 0, 2.2, 2.2, 3.4, 0x2a9d8f);
    for (const z of [-1.2, 0, 1.2]) vox(g, 0, 0.8, z, 2.34, 2.2, 0.25, 0xf4f4f4, false);
    vox(g, 0, 3.0, 0, 1.2, 0.3, 3.0, 0xf4f4f4, false);
  } else {
    vox(g, 0, 0.8, 0, 2.5, 2.6, 3.6, 0xc1121f);
    vox(g, 0, 3.4, 0, 2.8, 0.3, 3.9, 0x7a0f18);
    vox(g, 0, 3.7, 0, 2.8, 0.25, 3.9, SNOW, false);
    for (const sx of [-1, 1]) vox(g, sx * 1.27, 1.9, 0, 0.1, 0.9, 1.0, bas(0xffd27a), false);
    vox(g, 0, 2.4, -1.85, 0.5, 0.6, 0.2, bas(0xff3030), false);
    vox(g, 0, 1.0, 1.85, 1.0, 2.2, 0.12, 0x7a0f18, false);
  }
  return { g, off };
}

{
  const loco = trainLoco();
  loco.off = 0;
  TRAIN.parts.push(loco);
  TRAIN.loco = loco;
  [[0, 6.3], [1, 11.0], [2, 15.7], [3, 20.4], [4, 25.1]].forEach(([ty, o]) => TRAIN.parts.push(trainCar(ty, o)));
}

/* ============================== train update ============================== */
export function updateTrain(dt) {
  TRAIN.d += dt * 7.5;
  for (const p of TRAIN.parts) {
    trackAt(TRAIN.d - p.off, _tt);
    p.g.position.set(_tt.x, 0.66, _tt.z);
    p.g.rotation.y = Math.atan2(_tt.dx, _tt.dz);
  }
  const L = TRAIN.loco;
  if (Math.random() < dt * 16) {
    L.smoke.getWorldPosition(_nv);
    P.emit(_nv.x, _nv.y, _nv.z, rnd(-0.4, 0.4) + 0.8, 2.4, rnd(-0.4, 0.4), 3.0, 0.8, 3.4, 0xdfe6f0, -0.15, 0.6);
  }
  if (Math.random() < dt * 10) {
    L.smoke.getWorldPosition(_nv);
    PA.emit(_nv.x, _nv.y - 0.3, _nv.z, rnd(-1, 1), rnd(1, 3), rnd(-1, 1), 0.5, 0.2, 0.04, 0xffb347, 5, 0.9);
  }
  headAcc = Math.min(headAcc + dt * 60, 6);
  if (headAcc >= 1) {
    L.head.getWorldPosition(_nv);
    while (headAcc >= 1) {
      headAcc -= 1;
      PA.emit(_nv.x, _nv.y, _nv.z, 0, 0, 0, 0.09, 3.0, 3.2, 0xfff0b0, 0, 0.8);
    }
  }
}
