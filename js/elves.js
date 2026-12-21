import * as THREE from 'three';
import { rnd, pick, clamp, lerp, angLerp, _tc, V, FY, BOXC, BL, CL } from './utils.js';
import { scene, lam, bas, vox } from './renderer.js';
import { sack, chainItems, beltList } from './production.js';

/* ============================== palettes & scratch ============================== */
const TUN = [0x2e9e4f, 0xd7263d, 0x1f7a8c, 0x7b2cbf, 0xe07a1b, 0x2a6fd1];
const HATC = [0xd7263d, 0x2e9e4f, 0xf2b705, 0x7b2cbf, 0x2a6fd1];
const PANTC = [0xf4f4f4, 0x2b2f3a, 0x7a4a2b, 0xd7263d];
const _a = V(0, 0, 0);
const _h = V(0, 0, 0);

/* ============================== aisle waypoint routing ============================== */
// Workshop belt bands separated by conveyor rows at z = -8, z = -1, z = +6:
//   Band 0: z < -8   (north of Row 0; east corridor at x = 8.1 clears Row 0 & Row 1)
//   Band 1: -8..-1   (north-mid aisle around z = -3.7, clears stacked boxes at (-16.6,-5) & Row 1)
//   Band 2: -1..+6   (south-mid aisle around z = +2.6; west corridor x = -16.4 clears boxG at x=-12)
//   Band 3: z > +6   (south aisle around z = +8.1..10.6; Row 2 runs east out the wall at x = 19)
const EAST_X = 8.1;
const WEST_X = -16.4;
const AISLE_N = -10.3;
const AISLE_M1 = -3.7;
const AISLE_M2 = 2.6;
const AISLE_S = 8.1;

function beltBand(z) {
  if (z < -8) return 0;
  if (z < -1) return 1;
  if (z < 6) return 2;
  return 3;
}

function crossesBoxG(x0, x1) {
  const lo = Math.min(x0, x1);
  const hi = Math.max(x0, x1);
  return lo < -8.6 && hi > -15.4;
}

function buildAislePath(x0, z0, x1, z1) {
  // Only route inside the workshop floor around the belt rows and boxing machine
  if (x0 >= 19 || x1 >= 19) return [[x1, z1]];
  if (Math.hypot(x1 - x0, z1 - z0) < 3.5) return [[x1, z1]];
  const b0 = beltBand(z0);
  const b1 = beltBand(z1);
  if (b0 === b1) {
    // Avoid walking straight through the boxing machine (x in [-15.4,-8.6], z in [0.2,4.8])
    if (b0 === 2 && crossesBoxG(x0, x1)) {
      if (x0 < x1) {
        return [[WEST_X, AISLE_M2], [WEST_X, AISLE_M1], [EAST_X, AISLE_M1], [EAST_X, AISLE_M2], [x1, z1]];
      }
      return [[EAST_X, AISLE_M2], [EAST_X, AISLE_M1], [WEST_X, AISLE_M1], [WEST_X, AISLE_M2], [x1, z1]];
    }
    return [[x1, z1]];
  }

  const pts = [];
  const step = b1 > b0 ? 1 : -1;
  let b = b0;
  let cx = x0;
  while (b !== b1) {
    const crossingSouth = step > 0 ? b : b - 1;
    let corridorX;
    if (crossingSouth === 0) {
      // Cross Row 0 (z = -8, spans x in [-18.5, 7.6]): only east side is open
      corridorX = cx >= EAST_X ? cx : EAST_X;
      if (Math.abs(corridorX - cx) > 0.35) pts.push([corridorX, step > 0 ? AISLE_N : AISLE_M1]);
      pts.push([corridorX, step > 0 ? AISLE_M1 : AISLE_N]);
    } else if (crossingSouth === 1) {
      // Cross Row 1 (z = -1, spans x in [-13.6, 7.6]): east or west open
      const dEast = Math.abs(cx - EAST_X) + Math.abs(x1 - EAST_X);
      const dWest = Math.abs(cx - WEST_X) + Math.abs(x1 - WEST_X);
      corridorX = dWest < dEast ? WEST_X : EAST_X;
      if (Math.abs(corridorX - cx) > 0.35) pts.push([corridorX, step > 0 ? AISLE_M1 : AISLE_M2]);
      pts.push([corridorX, step > 0 ? AISLE_M2 : AISLE_M1]);
    } else {
      // Cross Row 2 (z = 6, spans x in [-13.6, 20]): only west corridor clears Row 2
      corridorX = cx <= WEST_X ? cx : WEST_X;
      if (step > 0 && crossesBoxG(cx, corridorX)) {
        // Detour north of boxing machine via east aisle + north-mid aisle
        pts.push([EAST_X, AISLE_M2], [EAST_X, AISLE_M1], [corridorX, AISLE_M1], [corridorX, AISLE_M2]);
      } else if (Math.abs(corridorX - cx) > 0.35) {
        pts.push([corridorX, step > 0 ? AISLE_M2 : AISLE_S]);
      }
      pts.push([corridorX, step > 0 ? AISLE_S : AISLE_M2]);
    }
    cx = corridorX;
    b += step;
  }
  if (b1 === 2 && crossesBoxG(cx, x1)) {
    pts.push([cx, AISLE_M1], [EAST_X, AISLE_M1], [EAST_X, AISLE_M2]);
  }
  pts.push([x1, z1]);
  // Deduplicate tiny adjacent hops
  const clean = [];
  for (const p of pts) {
    const prev = clean[clean.length - 1];
    if (!prev || Math.hypot(p[0] - prev[0], p[1] - prev[1]) > 0.25) clean.push(p);
  }
  return clean;
}

/* ============================== Elf class ============================== */
export class Elf {
  constructor(o) {
    this.home = { x: o.x, z: o.z, rot: o.rot || 0, anim: o.anim || 'idle', tool: o.tool || null };
    const g = (this.g = new THREE.Group());
    g.rotation.order = 'YXZ';
    this.baseY = FY + (o.y || 0);
    g.position.set(o.x, this.baseY, o.z);
    g.rotation.y = o.rot || 0;
    g.scale.setScalar(0.85);
    scene.add(g);
    this.rot = o.rot || 0;
    this.faceRot = this.rot;
    this.nextRot = this.rot;
    this.anim = this.home.anim;
    this.nextAnim = this.anim;
    this.phase = o.phase !== undefined ? o.phase : Math.random() * 6;
    this.path = [];
    this.speed = 3.6;
    this.run = false;
    this.cb = null;
    this.busy = false;
    this.wt = Math.random() * 6;
    this.chain = !!o.chain;
    this.reach = 0;
    this.reachT = 0;
    this.patrol = o.patrol || null;
    this.pi = 0;
    this.pw = rnd(0.4, 2);
    this.carryWalk = !!o.carry;
    this.cols = {
      tunic: new THREE.Color(o.tunic ?? pick(TUN)),
      hat: new THREE.Color(o.hat ?? pick(HATC)),
      skin: new THREE.Color(0xf3c9a1),
      pants: new THREE.Color(o.pants ?? pick(PANTC)),
    };
    this.m = {};
    for (const k in this.cols) this.m[k] = new THREE.MeshLambertMaterial({ color: this.cols[k].clone() });
    const m = this.m;
    const wh = lam(0xf4f4f4);
    const dk = lam(0x1d1a1a);
    const bt = lam(0x4a2c1a);
    const gold = bas(0xffd23f);
    this.legs = [0, 1].map((i) => {
      const l = new THREE.Group();
      l.position.set(i ? 0.32 : -0.32, 1.0, 0);
      g.add(l);
      vox(l, 0, -1.0, 0, 0.5, 0.4, 0.55, bt, false);
      vox(l, 0, -0.6, 0, 0.5, 0.6, 0.5, m.pants, false);
      vox(l, 0, -1.0, 0.3, 0.4, 0.22, 0.35, bt, false);
      return l;
    });
    vox(g, 0, 1.0, 0, 1.3, 1.1, 0.8, m.tunic);
    vox(g, 0, 1.0, 0, 1.38, 0.14, 0.88, wh, false);
    vox(g, 0, 1.45, 0, 1.36, 0.2, 0.86, dk, false);
    vox(g, 0, 1.43, 0.44, 0.3, 0.24, 0.06, gold, false);
    vox(g, 0, 2.02, 0, 1.0, 0.16, 0.9, wh, false);
    this.arms = [-1, 1].map((sx) => {
      const a = new THREE.Group();
      a.position.set(sx * 0.85, 2.0, 0);
      g.add(a);
      vox(a, 0, -0.95, 0, 0.45, 0.95, 0.45, m.tunic, false);
      vox(a, 0, -1.2, 0, 0.4, 0.3, 0.4, m.skin, false);
      return a;
    });
    this.tools = {};
    const mk = (name, parent, fn) => {
      const t = new THREE.Group();
      t.visible = false;
      t.position.set(0, -1.15, 0.1);
      parent.add(t);
      fn(t);
      this.tools[name] = t;
    };
    mk('mallet', this.arms[1], (t) => {
      vox(t, 0, -0.07, 0, 0.14, 0.14, 1.0, lam(0x9a6b3c), false);
      vox(t, 0, -0.3, 0.85, 0.4, 0.6, 0.4, lam(0x555b66), false);
    });
    mk('wrench', this.arms[1], (t) => {
      vox(t, 0, -0.06, 0, 0.14, 0.12, 1.1, lam(0xaab4c4), false);
      vox(t, 0, -0.18, 1.0, 0.5, 0.36, 0.25, lam(0xaab4c4), false);
    });
    mk('sponge', this.arms[1], (t) => {
      vox(t, 0, -0.25, 0.35, 0.6, 0.35, 0.6, lam(0xf2e04a), false);
    });
    mk('clip', this.arms[0], (t) => {
      vox(t, 0, -0.55, 0.55, 0.9, 1.0, 0.08, lam(0xb98a4e), false);
      vox(t, 0, -0.5, 0.6, 0.75, 0.85, 0.03, lam(0xffffff), false);
    });
    const h = (this.head = new THREE.Group());
    h.position.set(0, 2.15, 0);
    g.add(h);
    vox(h, 0, 0, 0, 1.0, 0.95, 0.95, m.skin);
    vox(h, -0.22, 0.45, 0.48, 0.14, 0.16, 0.04, dk, false);
    vox(h, 0.22, 0.45, 0.48, 0.14, 0.16, 0.04, dk, false);
    vox(h, 0, 0.2, 0.5, 0.18, 0.18, 0.14, lam(0xe58a7a), false);
    vox(h, 0, 0.08, 0.48, 0.3, 0.06, 0.04, dk, false);
    for (const sx of [-1, 1]) {
      vox(h, sx * 0.62, 0.4, 0, 0.3, 0.2, 0.2, m.skin, false);
      vox(h, sx * 0.82, 0.52, 0, 0.25, 0.14, 0.14, m.skin, false);
    }
    vox(h, 0, 0.72, 0, 1.2, 0.25, 1.2, wh, false);
    vox(h, 0, 0.95, 0, 1.0, 0.42, 1.0, m.hat);
    vox(h, 0, 1.35, -0.05, 0.78, 0.42, 0.78, m.hat, false);
    vox(h, 0, 1.75, -0.2, 0.56, 0.42, 0.56, m.hat, false);
    vox(h, 0, 2.1, -0.42, 0.38, 0.38, 0.38, m.hat, false);
    vox(h, 0, 2.0, -0.78, 0.36, 0.36, 0.36, wh, false);
    const cb = (this.cbox = new THREE.Group());
    cb.position.set(0, 1.3, 0.95);
    cb.visible = false;
    g.add(cb);
    const cc = pick(BOXC);
    vox(cb, 0, 0, 0, 1.2, 1.0, 1.2, lam(cc), false);
    vox(cb, 0, 0, 0, 0.22, 1.02, 1.22, lam(0xffd45e), false);
    vox(cb, 0, 0, 0, 1.22, 1.02, 0.22, lam(0xffd45e), false);
    this.setTool(o.tool || null);
  }
  setTool(n) {
    for (const k in this.tools) this.tools[k].visible = k === n;
  }
  setTint(col, amt) {
    if (amt <= 0) {
      for (const k of ['tunic', 'hat', 'skin']) this.m[k].color.copy(this.cols[k]);
      return;
    }
    _tc.set(col);
    for (const k of ['tunic', 'hat', 'skin']) this.m[k].color.copy(this.cols[k]).lerp(_tc, amt * (k === 'skin' ? 0.85 : 0.95));
  }
  hand(out) {
    out.set(this.g.position.x + Math.sin(this.rot) * 0.95, this.g.position.y + 2.35, this.g.position.z + Math.cos(this.rot) * 0.95);
    return out;
  }
  sendTo(x, z, rot, anim, speed, cb) {
    if (this.chain || this.baseY > FY + 0.5) {
      this.path = [[x, z]];
    } else {
      this.path = buildAislePath(this.g.position.x, this.g.position.z, x, z);
    }
    this.nextRot = rot;
    this.nextAnim = anim;
    this.speed = speed || 3.6;
    this.run = this.speed > 5;
    this.cb = cb || null;
  }
  goHome(cb) {
    const H = this.home;
    this.sendTo(H.x, H.z, H.rot, H.anim, 6.2, () => {
      this.busy = false;
      this.setTool(H.tool);
      this.setTint(0, 0);
      if (cb) cb(this);
    });
  }
  arrive() {
    this.faceRot = this.nextRot;
    this.anim = this.nextAnim;
    this.run = false;
    this.speed = 3.6;
    if (this.cb) {
      const c = this.cb;
      this.cb = null;
      c(this);
    }
  }
  update(t, dt) {
    const g = this.g;
    let moving = false;
    if (this.path.length) {
      const p = this.path[0];
      const dx = p[0] - g.position.x;
      const dz = p[1] - g.position.z;
      const d = Math.hypot(dx, dz);
      const st = this.speed * dt;
      if (d <= st) {
        g.position.x = p[0];
        g.position.z = p[1];
        this.path.shift();
        if (!this.path.length) this.arrive();
      } else {
        g.position.x += (dx / d) * st;
        g.position.z += (dz / d) * st;
        this.rot = angLerp(this.rot, Math.atan2(dx, dz), clamp(dt * 10, 0, 1));
        moving = true;
      }
    } else this.rot = angLerp(this.rot, this.faceRot, clamp(dt * 6, 0, 1));
    if (this.patrol && !this.busy && !moving && !this.path.length) {
      this.pw -= dt;
      if (this.pw <= 0) {
        this.pi = (this.pi + 1) % this.patrol.length;
        const p = this.patrol[this.pi];
        this.sendTo(p[0], p[1], Math.atan2(p[0] - g.position.x, p[1] - g.position.z), 'carry', 3.1);
        this.pw = rnd(1.2, 3);
      }
    }
    g.rotation.y = this.rot;
    const carrying = this.carryWalk && !this.busy;
    this.cbox.visible = carrying;
    const ph = t + this.phase;
    let aL = 0;
    let aR = 0;
    let zL = 0;
    let zR = 0;
    let bob = 0;
    let jump = 0;
    let lean = 0;
    let hy = 0;
    let hx = 0;
    const anim = moving ? (this.run ? 'run' : carrying ? 'carry' : 'walk') : this.anim;
    if (moving) this.wt += dt * this.speed * 1.9;
    switch (anim) {
      case 'walk': {
        const w = Math.sin(this.wt);
        aL = w * 0.8;
        aR = -w * 0.8;
        break;
      }
      case 'run': {
        const w = Math.sin(this.wt);
        aL = -0.8 + w * 1.0;
        aR = -0.8 - w * 1.0;
        lean = 0.18;
        break;
      }
      case 'carry':
        aL = aR = -1.2;
        zL = 0.25;
        zR = -0.25;
        break;
      case 'idle':
        aL = Math.sin(ph * 1.5) * 0.08;
        aR = -aL;
        hy = Math.sin(ph * 0.7) * 0.3;
        break;
      case 'hammer': {
        const s = Math.sin(ph * 6.5);
        aR = -2.3 + 1.4 * Math.max(0, s);
        aL = -0.9;
        lean = 0.1 * Math.max(0, s);
        break;
      }
      case 'lever': {
        const s = Math.sin(ph * 2.2);
        aL = aR = -1.15 - 0.55 * s;
        lean = 0.12 * s;
        break;
      }
      case 'watch':
        aR = -2.7;
        aL = -0.2;
        hy = Math.sin(ph * 0.8) * 0.6;
        break;
      case 'feed': {
        const s = 0.5 + 0.5 * Math.sin(ph * 3.2);
        aL = aR = -1.1 - 1.9 * s;
        lean = -0.05 * s;
        break;
      }
      case 'tap': {
        const s = Math.abs(Math.sin(ph * 9));
        aR = -1.5 + 0.7 * s;
        aL = -1.0;
        break;
      }
      case 'wrap':
        aL = -1.2 + 0.5 * Math.sin(ph * 4);
        aR = -1.2 + 0.5 * Math.cos(ph * 4);
        hx = Math.sin(ph * 2) * 0.2;
        break;
      case 'check':
        aL = -1.15;
        zL = 0.3;
        aR = -1.1 + 0.12 * Math.sin(ph * 13);
        hx = 0.25 + 0.15 * Math.sin(ph * 0.9);
        hy = Math.sin(ph * 0.6) * 0.3;
        break;
      case 'reach': {
        const s = 0.5 + 0.5 * Math.sin(ph * 1.6);
        aR = -2.3 - 0.6 * s;
        aL = -0.4 - 0.3 * Math.sin(ph * 1.6 + 2);
        hx = -0.3;
        break;
      }
      case 'look':
        aR = -1.0;
        aL = -0.2;
        hx = -0.55;
        hy = Math.sin(ph * 0.5) * 0.5;
        break;
      case 'celebrate':
        aL = aR = -2.9 + 0.5 * Math.sin(ph * 14);
        jump = Math.abs(Math.sin(ph * 7)) * 0.9;
        break;
      case 'panic':
        aL = -2.4 + Math.sin(ph * 19) * 1.1;
        aR = -2.4 + Math.cos(ph * 17) * 1.1;
        zL = Math.sin(ph * 13) * 0.6;
        zR = Math.cos(ph * 12) * 0.6;
        jump = Math.abs(Math.sin(ph * 9)) * 0.5;
        lean = Math.sin(ph * 15) * 0.15;
        break;
      case 'fix': {
        const s = Math.sin(ph * 5);
        aR = -1.8 + 0.8 * Math.max(0, s);
        aL = -1.2;
        lean = 0.15;
        break;
      }
      case 'scrub':
        aR = -1.4;
        zR = Math.sin(ph * 11) * 0.5;
        aL = -1.0;
        lean = 0.1;
        break;
      case 'wave':
        aR = -2.8;
        zR = 0.4 + Math.sin(ph * 8) * 0.5;
        aL = 0.05;
        break;
      case 'pass': {
        this.reach += (this.reachT - this.reach) * clamp(dt * 10, 0, 1);
        aL = aR = -0.25 - 1.25 * this.reach + Math.sin(ph * 2) * 0.05;
        zL = 0.12;
        zR = -0.12;
        hx = -0.1 * this.reach;
        break;
      }
    }
    if (moving) {
      const w = Math.sin(this.wt) * (this.run ? 1.1 : 0.75);
      this.legs[0].rotation.x = w;
      this.legs[1].rotation.x = -w;
      bob = Math.abs(w) * (this.run ? 0.2 : 0.1);
    } else {
      const legDamp = Math.exp(-dt * 14);
      this.legs[0].rotation.x *= legDamp;
      this.legs[1].rotation.x *= legDamp;
    }
    const k = clamp(dt * (anim === 'panic' || anim === 'hammer' || anim === 'tap' || anim === 'celebrate' ? 26 : 14), 0, 1);
    const A = this.arms;
    A[0].rotation.x += (aL - A[0].rotation.x) * k;
    A[1].rotation.x += (aR - A[1].rotation.x) * k;
    A[0].rotation.z += (zL - A[0].rotation.z) * k;
    A[1].rotation.z += (zR - A[1].rotation.z) * k;
    this.head.rotation.y += (hy - this.head.rotation.y) * k;
    this.head.rotation.x += (hx - this.head.rotation.x) * k;
    g.rotation.x += (lean - g.rotation.x) * k;
    g.position.y = this.baseY + bob + jump;
  }
}

/* ============================== spawn elves ============================== */
export const ELVES = [];
const mkE = (o) => {
  const e = new Elf(o);
  ELVES.push(e);
  return e;
};
const PI = Math.PI;
mkE({ x: -14, z: -10.7, y: 1.0, rot: 0, anim: 'feed' });
mkE({ x: -11, z: -5.0, y: 1.0, rot: PI, anim: 'feed', phase: 1.3 });
mkE({ x: -6.8, z: -5.1, rot: PI, anim: 'lever', phase: 0 });
export const painter = mkE({ x: 1.9, z: -4.3, rot: PI, anim: 'check', tool: 'clip' });
mkE({ x: -1.2, z: -3.4, rot: 0, anim: 'tap', tool: 'mallet' });
mkE({ x: 1.3, z: 1.4, rot: PI, anim: 'tap', tool: 'wrench', phase: 2 });
mkE({ x: -8, z: 1.5, rot: PI, anim: 'check', tool: 'clip' });
mkE({ x: -8.4, z: 2.6, rot: -PI / 2, anim: 'lever', phase: 0 });
mkE({ x: -4.2, z: 8.7, rot: PI, anim: 'wrap' });
mkE({ x: 4, z: 3.3, rot: 0, anim: 'tap', tool: 'wrench', phase: 1 });
mkE({ x: 10.5, z: 8.5, rot: PI, anim: 'check', tool: 'clip' });
mkE({ x: 14, z: 3.4, rot: 0, anim: 'tap', tool: 'mallet', phase: 3 });
mkE({ x: -16.2, z: 3.5, rot: -PI / 2, anim: 'reach' });
mkE({ x: 14.55, z: 0.9, rot: -2.4, anim: 'look' });
mkE({ x: 12.9, z: 10.2, rot: PI / 2, anim: 'reach', phase: 2 });
mkE({ x: 10.5, z: 10.2, rot: -PI / 2, anim: 'carry', carry: true, patrol: [[10.5, 10.2], [-9, 10.6]] });
mkE({ x: -15.5, z: -3.7, rot: PI / 2, anim: 'carry', carry: true, patrol: [[-15.5, -3.7], [-4.5, -3.7]] });
mkE({ x: 8.1, z: -8.5, rot: 0, anim: 'carry', carry: true, patrol: [[8.1, -8.5], [8.1, 2.6], [13.2, 3.4], [8.1, 2.6]] });

export const chainElves = [];
for (let i = 0; i < 5; i++) {
  chainElves.push(mkE({ x: 27.9 + 1.9 * i, z: lerp(5.95, 4.3, i / 4), rot: PI / 2, anim: 'pass', chain: true, phase: i * 0.8 }));
}

/* ============================== tycoon extra elves ============================== */
const BASE_ELF_COUNT = ELVES.length;
const MAX_EXTRA_ELVES = 12;
const EXTRA_ELF_SPECS = [
  { x: -16.4, z: 2.6, rot: 0, anim: 'carry', carry: true, patrol: [[-16.4, 2.6], [-16.4, 7.6], [-16.4, 2.6]] },
  { x: -6.0, z: 2.6, rot: PI / 2, anim: 'carry', carry: true, patrol: [[-6.0, 2.6], [5.8, 2.6]] },
  { x: -9.5, z: -3.7, rot: PI / 2, anim: 'carry', carry: true, patrol: [[-9.5, -3.7], [4.5, -3.7]] },
  { x: 2.0, z: 9.0, rot: -PI / 2, anim: 'carry', carry: true, patrol: [[2.0, 9.0], [-10.0, 9.0]] },
  { x: 8.1, z: -5.5, rot: 0, anim: 'check', tool: 'clip' },
  { x: -3.2, z: -3.7, rot: PI, anim: 'tap', tool: 'wrench' },
  { x: 3.5, z: 2.6, rot: 0, anim: 'tap', tool: 'mallet' },
  { x: -16.4, z: -3.0, rot: 0, anim: 'carry', carry: true, patrol: [[-16.4, -3.0], [-16.4, 5.2]] },
  { x: 7.4, z: 9.5, rot: -PI / 2, anim: 'carry', carry: true, patrol: [[7.4, 9.5], [-4.0, 9.5]] },
  { x: -2.0, z: 2.6, rot: PI, anim: 'check', tool: 'clip' },
  { x: 11.4, z: 3.6, rot: 0, anim: 'wave' },
  { x: 13.0, z: -4.8, rot: -PI / 2, anim: 'carry', carry: true, patrol: [[13.0, -4.8], [8.1, -4.8]] },
];

export function addExtraElf() {
  const extraIdx = ELVES.length - BASE_ELF_COUNT;
  if (extraIdx >= MAX_EXTRA_ELVES) return null;
  const spec = EXTRA_ELF_SPECS[extraIdx];
  const e = mkE({ ...spec, phase: rnd(0, 6) });
  return e;
}

export const getElfCount = () => ELVES.length;
export const getExtraElfCount = () => ELVES.length - BASE_ELF_COUNT;

export function hopPoint(i, out) {
  if (i === 0) out.set(26.45, 1.6, 6);
  else if (i <= 5) chainElves[i - 1].hand(out);
  else out.set(sack.g.position.x, FY + 0.35 + 2.9 * sack.g.scale.x + 0.5, 4);
  return out;
}

export function updateChainElves() {
  chainElves.forEach((e, idx) => {
    let tg = 0;
    for (const it of chainItems) {
      e.hand(_h);
      _a.set(it.g.position.x, it.g.position.y + 0.75, it.g.position.z);
      const d = _h.distanceTo(_a);
      tg = Math.max(tg, clamp(1 - (d - 0.5) / 1.8, 0, 1));
    }
    if (idx === 0 && beltList[0] && beltList[0].s >= BL + CL - 0.5) tg = Math.max(tg, 0.8);
    e.reachT = tg;
  });
}
