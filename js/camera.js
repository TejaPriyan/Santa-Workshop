import { TAU, rnd, pick, clamp, V } from './utils.js';
import { camera, getOrbitControls } from './renderer.js';
import { PA } from './particles.js';
import { TRAIN } from './train.js';
import { ITEMS } from './production.js';
import { cyc } from './sleigh.js';

const PI = Math.PI;
const _a = V(0, 0, 0);
const _b = V(0, 0, 0);

/* ============================== camera targets & queues ============================== */
export const camPos = V(-48, 30, 58);
export const camLook = V(4, 3, 0);
export const forced = [];

let cameraMode = 'director'; // 'director' | 'orbit'

export function staticShot(name, dur, p0, p1, l0, l1, fov = 50, isForced = false) {
  return {
    name,
    dur,
    fov,
    forcedShot: isForced,
    init() {},
    run(u) {
      camPos.lerpVectors(p0, p1, u);
      camLook.lerpVectors(l0, l1, u);
    },
  };
}

export const WIDE = [
  () => staticShot('wide-front', 6.2, V(-50, 30, 60), V(-30, 25, 66), V(4, 3, 0), V(6, 4, 0), 50),
  () => staticShot('wide-bay', 6.2, V(80, 24, 50), V(70, 27, 40), V(24, 3, 6), V(22, 3, 4), 50),
  () => staticShot('aerial', 6.2, V(2, 72, 52), V(14, 64, 44), V(6, 0, 2), V(8, 0, 0), 46),
  () => staticShot('clock-night', 6.4, V(-28, 8, 52), V(24, 11, 54), V(0, 27, -15), V(0, 26, -15), 55),
  () => staticShot('low-front', 6.0, V(24, 4.5, 42), V(8, 5.5, 34), V(0, 5, 0), V(2, 5, -2), 52),
  () => staticShot('village', 6.4, V(-44, 9, 64), V(-30, 12, 60), V(-52, 7, 30), V(-40, 7, 36), 52),
];

export const ELVSH = [
  () => staticShot('pass-hoppers', 5.4, V(-17, 5.5, -3.3), V(-2, 5.2, -3.3), V(-10, 2.8, -8), V(1, 2.8, -8), 50),
  () => staticShot('pass-wrap', 5.4, V(15, 5.6, 10.6), V(-5, 5.4, 10.6), V(11, 2.8, 6), V(-8, 2.8, 6), 50),
  () => staticShot('pass-assembly', 5.4, V(3.5, 6.4, 4.3), V(-9, 6, 4.3), V(1, 2.6, -1), V(-12, 2.6, 1), 50),
  () => staticShot('over-hoppers', 5.4, V(-18, 9, -3.5), V(-4, 9.4, -4), V(-14, 1.8, -8), V(-4, 1.8, -8), 48),
  () => staticShot('fireplace-crane', 5.4, V(8, 5, -2), V(10.5, 6, 2), V(15, 3.2, -8), V(15, 3.5, -6), 50),
  () => staticShot('boxer', 5.4, V(-5, 6.6, 9), V(-8.5, 5.6, 4.8), V(-12, 3, 2), V(-12, 3, 1.5), 50),
  () => staticShot('belt-exit', 5.4, V(31, 5, 11), V(23, 4.2, 9), V(15, 2.4, 6), V(19, 2.2, 6), 52),
  () => staticShot('chain', 5.6, V(25, 4.6, 12), V(30, 3.8, 10.8), V(31, 2.6, 4.8), V(36, 2.6, 4), 50),
];

export const MISC = [
  () => staticShot('dock', 6, V(52, 8, 18), V(47, 10, 23), V(36, 2.8, 5), V(39, 3, 5), 50),
  () => staticShot('clock-close', 5.6, V(6, 17, 40), V(10, 23, 36), V(0, 22, -13), V(0, 22, -13), 48),
  () => ({
    name: 'train',
    dur: 6,
    fov: 48,
    init() {
      this.first = true;
      this.a = rnd(TAU);
    },
    run(u, dt) {
      const q = TRAIN.loco.g.position;
      const a = this.a + u * 0.6;
      _a.set(q.x + Math.cos(a) * 17, 5.5 + u * 3, q.z + Math.sin(a) * 17);
      _b.set(q.x, q.y + 2.5, q.z);
      if (this.first) {
        camPos.copy(_a);
        camLook.copy(_b);
        this.first = false;
      } else {
        camPos.lerp(_a, 1 - Math.exp(-dt * 3));
        camLook.lerp(_b, 1 - Math.exp(-dt * 8));
      }
    },
  }),
];

let star = null;
function pickStar() {
  let best = null;
  for (const it of ITEMS) {
    if (it.active && it.state === 0 && it.s < 26 && (!best || it.s < best.s)) best = it;
  }
  if (!best) {
    for (const it of ITEMS) {
      if (it.active && it.state === 0 && (!best || it.s < best.s)) best = it;
    }
  }
  return best;
}

function formatLabel(name) {
  return String(name)
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

const SHOT_LABELS = {
  'wide-front': 'Wide Front',
  'wide-bay': 'Wide Bay',
  aerial: 'Aerial',
  'clock-night': 'Clock Tower',
  'low-front': 'Low Front',
  village: 'Village & Pond',
  'pass-hoppers': 'Hoppers Pass',
  'pass-wrap': 'Wrap Line',
  'pass-assembly': 'Assembly Line',
  'over-hoppers': 'Over Hoppers',
  'fireplace-crane': 'Fireplace Crane',
  boxer: 'Boxer',
  'belt-exit': 'Belt Exit',
  chain: 'Elf Chain',
  dock: 'Sleigh Dock',
  'clock-close': 'Clock Close-Up',
  train: 'Toy Train',
  follow: 'Follow Gift',
  crossing: 'Rail Crossing',
  skaters: 'Ice Skaters',
  cottage: "Santa's Cottage",
  stables: 'Reindeer Stables',
  'post-office': 'Post Office',
};

export function followShot() {
  const side = Math.random() < 0.5 ? -1 : 1;
  const fwd = pick([-1, 1]) * rnd(3.5, 6);
  const h = rnd(2.4, 4.6);
  const sd = rnd(3, 5.2) * side;
  return {
    name: 'follow',
    dur: 6.2,
    fov: 46,
    sparkAcc: 0,
    init() {
      if (!star || !star.active) star = pickStar();
      this.first = true;
      this.sparkAcc = 0;
    },
    run(u, dt) {
      if (!star || !star.active) {
        star = pickStar();
        if (!star) return false;
        this.first = true;
      }
      const P0 = star.g.position;
      let dx = 1;
      let dz = 0;
      if (star.state === 0) {
        dx = Math.sin(star.g.rotation.y - star.jit);
        dz = Math.cos(star.g.rotation.y - star.jit);
      }
      const ox = -dx * fwd + dz * sd;
      const oz = -dz * fwd - dx * sd;
      const ang = (u - 0.5) * 0.8;
      const c = Math.cos(ang);
      const s = Math.sin(ang);
      const rx = ox * c + oz * s;
      const rz = -ox * s + oz * c;
      _a.set(P0.x + rx, Math.max(1.6, P0.y + h), P0.z + rz);
      _b.set(P0.x, P0.y + 0.9, P0.z);
      if (this.first) {
        camPos.copy(_a);
        camLook.copy(_b);
        this.first = false;
      } else {
        camPos.lerp(_a, 1 - Math.exp(-dt * 2.6));
        camLook.lerp(_b, 1 - Math.exp(-dt * 7));
      }
      this.sparkAcc += dt * 45;
      while (this.sparkAcc >= 1) {
        this.sparkAcc -= 1;
        PA.emit(P0.x + rnd(-0.7, 0.7), P0.y + rnd(0.3, 2), P0.z + rnd(-0.7, 0.7), 0, 0.6, 0, 0.7, 0.3, 0.05, 0xffe27a, 0, 1);
      }
    },
  };
}

export function takeoffShot() {
  return {
    name: 'takeoff',
    dur: 5.6,
    fov: 52,
    forcedShot: true,
    init() {
      this.first = true;
    },
    run(u, dt) {
      const p = cyc.dep.root.position;
      camPos.set(29, 3.5 + u * 3, 15);
      _b.set(p.x, p.y + 2.5, p.z);
      if (this.first) {
        camLook.copy(_b);
        this.first = false;
      } else camLook.lerp(_b, 1 - Math.exp(-dt * 5));
    },
  };
}

export function landShot() {
  return {
    name: 'landing',
    dur: 5.4,
    fov: 50,
    forcedShot: true,
    init() {
      this.first = true;
    },
    run(u, dt) {
      const p = cyc.arr.root.position;
      camPos.set(64, 5, -10);
      _b.set(p.x, p.y + 2, p.z);
      if (this.first) {
        camLook.copy(_b);
        this.first = false;
      } else camLook.lerp(_b, 1 - Math.exp(-dt * 4));
    },
  };
}

export function craneShot() {
  return staticShot('crane', 6, V(48, 9, 17), V(45, 12, 13), V(38, 5, 4), V(39, 6, 4), 48, true);
}

/* ============================== director sequencer ============================== */
const PATTERN = ['wide', 'follow', 'elves', 'follow', 'misc', 'follow', 'wide', 'elves', 'follow', 'follow', 'misc', 'elves'];
const GROUPS = { wide: WIDE, elves: ELVSH, misc: MISC };
const SHOT_FACTORIES = {};
for (const factory of [...WIDE, ...ELVSH, ...MISC]) {
  SHOT_FACTORIES[factory().name] = factory;
}
SHOT_FACTORIES.follow = followShot;

export function registerLandmarkShots(landmarks) {
  if (!landmarks || typeof landmarks !== 'object') return;
  const defs = [
    ['crossing', landmarks.crossing, 6.0, V(-15, 7, 17), V(15, 6.5, 16), V(0, 0.2, 0), V(0, 0.2, 0), 50],
    ['skaters', landmarks.skaters || landmarks.pond || { x: -48, y: 1.5, z: 42 }, 6.0, V(-22, 7.2, 19), V(20, 8.2, 20), V(0, -0.5, 0), V(0, -0.5, 0), 48],
    ['cottage', landmarks.cottage, 6.2, V(-24, 6.0, 24), V(16, 7.0, 26), V(0, 1.0, 0), V(0, 1.0, 0), 50],
    ['stables', landmarks.stables, 6.2, V(-22, 6.2, 23), V(18, 6.8, 22), V(0, 1.0, 0), V(0, 1.0, 0), 50],
    ['post-office', landmarks.postOffice || landmarks['post-office'], 6.2, V(18, 5.5, 22), V(-18, 6.5, 24), V(0, 1.2, 0), V(0, 1.2, 0), 50],
  ];
  for (const [name, lm, dur, p0o, p1o, l0o, l1o, fov] of defs) {
    if (!lm || typeof lm.x !== 'number' || typeof lm.z !== 'number') continue;
    if (SHOT_FACTORIES[name]) continue;
    const bx = lm.x;
    const by = typeof lm.y === 'number' ? lm.y : 0;
    const bz = lm.z;
    const factory = () =>
      staticShot(
        name,
        dur,
        V(bx + p0o.x, by + p0o.y, bz + p0o.z),
        V(bx + p1o.x, by + p1o.y, bz + p1o.z),
        V(bx + l0o.x, by + l0o.y, bz + l0o.z),
        V(bx + l1o.x, by + l1o.y, bz + l1o.z),
        fov,
      );
    SHOT_FACTORIES[name] = factory;
    MISC.push(factory);
  }
}

let pidx = 0;
let lastName = '';
let curShot = null;
let curT = 0;
let camFov = 50;

export function getShotList() {
  return Object.keys(SHOT_FACTORIES).map((name) => ({
    name,
    label: SHOT_LABELS[name] || formatLabel(name),
  }));
}

export function getCurrentShotName() {
  return curShot ? curShot.name : '';
}

export function getCameraMode() {
  return cameraMode;
}

export function setCameraMode(mode) {
  const next = mode === 'orbit' ? 'orbit' : 'director';
  if (next === cameraMode) return;
  cameraMode = next;
  const ctrl = getOrbitControls();
  if (cameraMode === 'orbit') {
    if (camera.position.lengthSq() < 0.001) camera.position.copy(camPos);
    ctrl.target.copy(camLook);
    ctrl.enabled = true;
    ctrl.update();
    camPos.copy(camera.position);
  } else {
    camPos.copy(camera.position);
    camLook.copy(ctrl.target);
    ctrl.enabled = false;
  }
}

export function resetOrbit() {
  camPos.set(-48, 30, 58);
  camLook.set(4, 3, 0);
  if (cameraMode === 'director') {
    startShot(WIDE[0]());
    camera.position.copy(camPos);
    camera.lookAt(camLook);
    return;
  }
  const ctrl = getOrbitControls();
  camera.position.copy(camPos);
  ctrl.target.copy(camLook);
  ctrl.update();
}

export function setShotByName(name) {
  const factory = SHOT_FACTORIES[name];
  if (!factory) return false;
  if (cameraMode !== 'director') setCameraMode('director');
  startShot(factory());
  return true;
}

export function nextShot() {
  if (forced.length) return forced.shift();
  const k = PATTERN[pidx++ % PATTERN.length];
  if (k === 'follow') return followShot();
  let s;
  for (let i = 0; i < 6; i++) {
    s = pick(GROUPS[k])();
    if (s.name !== lastName) break;
  }
  return s;
}

export function startShot(s) {
  curShot = s;
  curT = 0;
  lastName = s.name;
  s.init && s.init();
}

startShot(WIDE[0]());

export function updateCamera(dt, t) {
  if (cameraMode === 'orbit') {
    const ctrl = getOrbitControls();
    ctrl.update();
    camPos.copy(camera.position);
    camLook.copy(ctrl.target);
    return;
  }
  curT += dt;
  if (forced.length && curT > 1.8 && !curShot.forcedShot) startShot(forced.shift());
  else if (curT >= curShot.dur) startShot(nextShot());
  const u = clamp(curT / curShot.dur, 0, 1);
  if (curShot.run(u, dt, curT) === false) curT = curShot.dur;
  const asp = camera.aspect;
  const pull = asp < 1.5 ? 1 + (1.5 - asp) * 0.45 : 1;
  _a.copy(camPos).sub(camLook).multiplyScalar(pull).add(camLook);
  _a.x += Math.sin(t * 0.9) * 0.05;
  _a.y += Math.sin(t * 1.3) * 0.04;
  _a.z += Math.cos(t * 0.7) * 0.05;
  camera.position.copy(_a);
  camera.lookAt(camLook);
  const base = curShot.fov || 50;
  camFov += (base - camFov) * (1 - Math.exp(-dt * 8));
  const vf = 2 * Math.atan(Math.tan((camFov * PI) / 360) * clamp(1.6 / asp, 1, 1.8));
  const nf = (vf * 180) / PI;
  if (Math.abs(nf - camera.fov) > 0.01) {
    camera.fov = nf;
    camera.updateProjectionMatrix();
  }
}
