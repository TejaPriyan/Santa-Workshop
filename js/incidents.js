import * as THREE from 'three';
import { rnd, pick, PAL, V, FY, YB, ST, pathAt } from './utils.js';
import { scene, lam, vox } from './renderer.js';
import { P, PA, burst } from './particles.js';
import { BOOTH, MACH, BEACON, JAMPROP, beaconMat } from './machines.js';
import { jam, beltList } from './production.js';
import { ELVES, painter } from './elves.js';
import { forced, staticShot } from './camera.js';

/* ============================== incidents state ============================== */
export const inc = { cur: null, timer: 13 };
export const splats = new THREE.Group();
scene.add(splats);
splats.visible = false;
for (let i = 0; i < 9; i++) {
  vox(splats, 1.9 + rnd(-2.2, 2.2), FY + 0.015, -4.3 + rnd(-1.5, 1.8), rnd(0.5, 1.4), 0.05, rnd(0.5, 1.4), 0xffffff, false);
}

const PI = Math.PI;
const _po2 = {};
let lastInc = '';
let _onEvent = null;

function emitEvent(name, detail) {
  if (_onEvent) _onEvent(name, detail);
}

export function setEventHandler(fn) {
  _onEvent = typeof fn === 'function' ? fn : null;
}

export function isJamActive() {
  return Boolean(jam.active || (inc.cur && inc.cur.type === 'jam' && inc.cur.phase < 3));
}

export function isPaintActive() {
  return Boolean(inc.cur && inc.cur.type === 'paint' && inc.cur.phase < 5);
}

export function triggerJamNow() {
  if (inc.cur) return false;
  lastInc = 'jam';
  startJam();
  return true;
}

export function triggerPaintNow() {
  if (inc.cur) return false;
  lastInc = 'paint';
  startPaint();
  return true;
}

function completeJam(c, manual) {
  jam.active = false;
  BEACON.visible = false;
  JAMPROP.visible = false;
  c.M.shake = 0;
  for (const it of beltList) {
    if (it.s <= jam.s + 0.01 && it.s >= jam.s - 0.05) it.pop = 0.6;
  }
  for (const e of c.fix) {
    if (manual) {
      e.path = [];
      e.cb = null;
      e.run = false;
    }
    e.anim = 'celebrate';
  }
  burst(c.x + 1, 3, 6, 34, () => pick(PAL), 5, 1.1, 0.4, 0.1, 6);
  c.phase = 3;
  c.t3 = 0;
  emitEvent('jamFixed', { x: c.x, manual });
}

export function fixActiveJam() {
  const c = inc.cur;
  if (!c || c.type !== 'jam' || c.phase >= 3) return false;
  completeJam(c, true);
  return true;
}

/* ============================== incident shots ============================== */
export function jamShot(x) {
  return staticShot('jam', 6.2, V(x - 5, 7, 17), V(x + 3, 6.2, 15.5), V(x, 2.6, 6.5), V(x, 2.6, 6.2), 48, true);
}

export function paintShot() {
  return staticShot('paint', 6.5, V(7.5, 5.2, -0.8), V(5.5, 4.8, 0.2), V(0.8, 2.8, -6.2), V(1.2, 2.9, -5.4), 50, true);
}

/* ============================== jam incident ============================== */
export function startJam() {
  const site = Math.random() < 0.55 ? ST.wrap - 2.6 : ST.bow - 1.5;
  pathAt(site, _po2);
  jam.active = true;
  jam.s = site;
  const M = Math.abs(site - ST.wrap) < Math.abs(site - ST.bow) ? MACH.wrap : MACH.bow;
  M.shake = 1;
  inc.cur = { type: 'jam', t: 0, phase: 0, x: _po2.x, M, fix: [], arr: 0, fixT: 0, home: 0, shot: false, beaconAcc: 0 };
  BEACON.visible = true;
  BEACON.position.set(_po2.x + 3.2, FY, 7.7);
  JAMPROP.visible = true;
  JAMPROP.position.set(_po2.x + 1.3, YB, 6);
  emitEvent('jam', { x: _po2.x, s: site });
}

export function updateJam(c, dt, t) {
  c.t += dt;
  beaconMat.color.setHex(Math.sin(t * 10) > 0 ? 0xff2a2a : 0x400808);
  c.beaconAcc = Math.min((c.beaconAcc || 0) + dt * 10, 4);
  while (c.beaconAcc >= 1) {
    c.beaconAcc -= 1;
    PA.emit(c.x + 3.2, FY + 3.4, 7.7, 0, 0, 0, 0.12, 3.2, 3.6, 0xff2a2a, 0, Math.sin(t * 10) > 0 ? 0.9 : 0.1);
  }
  if (c.phase < 3 && Math.random() < dt * 7) {
    P.emit(c.x + rnd(-0.5, 0.5), 4.8, 6 + rnd(-0.3, 0.3), rnd(-0.2, 0.2), 1.6, rnd(-0.2, 0.2), 1.4, 0.5, 1.5, 0x8a8f99, -0.1, 0.5);
  }
  if (!c.shot && c.t > 1.3) {
    c.shot = true;
    forced.push(jamShot(c.x));
  }
  if (c.phase === 0 && c.t > 1.5) {
    const cand = ELVES.filter((e) => !e.chain && !e.busy && e !== painter)
      .sort((a, b) => Math.hypot(a.g.position.x - c.x, a.g.position.z - 8.4) - Math.hypot(b.g.position.x - c.x, b.g.position.z - 8.4))
      .slice(0, 3);
    cand.forEach((e, i) => {
      e.busy = true;
      c.fix.push(e);
      e.setTool(i === 1 ? 'mallet' : 'wrench');
      e.sendTo(c.x + (i - 1) * 1.9, 8.5, PI, 'fix', 7.5, () => {
        c.arr++;
      });
    });
    c.phase = 1;
  } else if (c.phase === 1 && (c.arr >= c.fix.length || c.t > 12)) {
    c.phase = 2;
    c.fixT = 0;
  } else if (c.phase === 2) {
    c.fixT += dt;
    if (Math.random() < dt * 22) burst(c.x + 1.3, 2.8, 6, 2, 0xffc34d, 2.6, 0.35, 0.25, 0.05, 8);
    if (c.fixT > 6) {
      completeJam(c, false);
    }
  } else if (c.phase === 3) {
    c.t3 += dt;
    if (c.t3 > 1.7) {
      c.phase = 4;
      for (const e of c.fix) e.goHome(() => { c.home++; });
    }
  } else if (c.phase === 4 && (c.home >= c.fix.length || c.t > 60)) {
    inc.cur = null;
    inc.timer = rnd(22, 32);
  }
}

/* ============================== paint spill incident ============================== */
export function startPaint() {
  inc.cur = { type: 'paint', t: 0, phase: 0, col: pick(BOOTH.cols), res: [], arr: 0, wash: 0, home: 0, shot: false, tint: 0 };
  BOOTH.mode = 1;
  for (const m of splats.children) m.material = lam(inc.cur.col);
  emitEvent('paintSpill', { col: inc.cur.col });
}

export function updatePaint(c, dt) {
  c.t += dt;
  if (!c.shot && c.t > 0.9) {
    c.shot = true;
    forced.push(paintShot());
  }
  if (c.phase === 0 && c.t > 1.7) {
    c.phase = 1;
    BOOTH.mode = 2;
  }
  if (c.phase === 1) {
    if (c.t > 2.1) painter.anim = 'panic';
    c.tint = Math.min(1, Math.max(0, (c.t - 1.9) / 1.5));
    painter.setTint(c.col, c.tint);
    splats.visible = c.t > 2.4;
    if (c.t > 4.5) {
      BOOTH.mode = 0;
      c.phase = 2;
    }
  } else if (c.phase === 2 && c.t > 5.2) {
    const cand = ELVES.filter((e) => !e.chain && !e.busy && e !== painter)
      .sort((a, b) => Math.hypot(a.g.position.x - 1.9, a.g.position.z + 3) - Math.hypot(b.g.position.x - 1.9, b.g.position.z + 3))
      .slice(0, 2);
    cand.forEach((e, i) => {
      e.busy = true;
      c.res.push(e);
      e.setTool('sponge');
      const px = 0.7 + i * 2.4;
      const pz = -2.9;
      e.sendTo(px, pz, Math.atan2(1.9 - px, -4.3 - pz), 'scrub', 7.5, () => {
        c.arr++;
      });
    });
    c.phase = 3;
  } else if (c.phase === 3 && (c.arr >= c.res.length || c.t > 16)) {
    c.phase = 4;
    painter.anim = 'idle';
  } else if (c.phase === 4) {
    c.wash += dt;
    c.tint = Math.max(0, 1 - c.wash / 3.2);
    painter.setTint(c.col, c.tint);
    if (Math.random() < dt * 30) {
      P.emit(1.9 + rnd(-0.7, 0.7), FY + rnd(1.5, 4.5), -4.3 + rnd(-0.5, 0.5), rnd(-0.3, 0.3), rnd(0.5, 1.2), rnd(-0.3, 0.3), 1.0, 0.35, 0.55, 0xffffff, 0, 0.8);
    }
    if (c.wash > 3.2) {
      painter.setTint(0, 0);
      splats.visible = false;
      for (const e of c.res) e.anim = 'celebrate';
      painter.anim = 'wave';
      c.phase = 5;
      c.t5 = 0;
      emitEvent('cleanDone', { col: c.col });
    }
  } else if (c.phase === 5) {
    c.t5 += dt;
    if (c.t5 > 1.6) {
      painter.anim = 'check';
      for (const e of c.res) e.goHome(() => { c.home++; });
      c.phase = 6;
    }
  } else if (c.phase === 6 && (c.home >= c.res.length || c.t > 40)) {
    inc.cur = null;
    inc.timer = rnd(22, 32);
    BOOTH.mode = 0;
  }
}

/* ============================== incidents update ============================== */
export function updateIncidents(dt, t) {
  if (inc.cur) {
    if (inc.cur.type === 'jam') updateJam(inc.cur, dt, t);
    else updatePaint(inc.cur, dt, t);
    return;
  }
  inc.timer -= dt;
  if (inc.timer <= 0) {
    let type = Math.random() < 0.5 ? 'jam' : 'paint';
    if (type === lastInc && Math.random() < 0.6) type = type === 'jam' ? 'paint' : 'jam';
    lastInc = type;
    if (type === 'jam') startJam();
    else startPaint();
  }
}
