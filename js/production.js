import * as THREE from 'three';
import {
  TAU, rnd, pick, clamp, lerp, sstep,
  PAL, V, FY, YB, CL, BV, CAP, BOXC, RIBC, BL, pathAt, ST,
} from './utils.js';
import { scene, lam, vox } from './renderer.js';
import { P, PA, burst } from './particles.js';
import { HOPPERS, makeSack } from './machines.js';
import { hopPoint } from './elves.js';

/* ============================== scratch & counters ============================== */
const _a = V(0, 0, 0);
const _b = V(0, 0, 0);
const _po = {};

let made = 24960 + ((Math.random() * 600) | 0);
let loaded = made - 31;
let conveyorMult = 1;
let hopperRateMult = 1;
let finishMult = 1;
let sleighCap = CAP;
let eventHandler = null;

const emitEvent = (name, opts) => {
  if (typeof eventHandler === 'function') eventHandler(name, opts);
};

export const getMade = () => made;
export const getLoaded = () => loaded;
export function setCounters(newMade, newLoaded) {
  if (typeof newMade === 'number') made = newMade;
  if (typeof newLoaded === 'number') loaded = newLoaded;
}
export function setConveyorMultiplier(m) {
  const v = Number(m);
  if (Number.isFinite(v)) conveyorMult = clamp(v, 0.25, 6);
}
export const getConveyorMultiplier = () => conveyorMult;
export function setHopperRateMultiplier(m) {
  const v = Number(m);
  if (Number.isFinite(v)) hopperRateMult = clamp(v, 0.25, 6);
}
export const getHopperRateMultiplier = () => hopperRateMult;
export function setFinishMultiplier(m) {
  const v = Number(m);
  if (Number.isFinite(v)) finishMult = clamp(v, 0.25, 6);
}
export const getFinishMultiplier = () => finishMult;
export const getCap = () => sleighCap;
export function setCap(c) {
  const v = Number(c);
  if (Number.isFinite(v)) sleighCap = clamp(Math.round(v), 5, 100);
}
export function setEventHandler(fn) {
  eventHandler = typeof fn === 'function' ? fn : null;
}

function normalizeWishColor(c) {
  if (typeof c === 'number' && Number.isFinite(c)) return c & 0xffffff;
  if (typeof c === 'string') {
    const clean = c.trim().replace(/^#/, '');
    if (/^[0-9a-f]{6}$/i.test(clean)) return parseInt(clean, 16);
    if (/^[0-9a-f]{3}$/i.test(clean)) {
      return parseInt(clean.split('').map((ch) => ch + ch).join(''), 16);
    }
  }
  return pick(PAL);
}

function makeWishBadge(label) {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext && canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  // Frosted dark-navy card with voxel gold border
  ctx.fillStyle = 'rgba(6, 12, 28, 0.9)';
  ctx.fillRect(10, 14, 492, 100);
  ctx.strokeStyle = '#ffd45e';
  ctx.lineWidth = 8;
  ctx.strokeRect(14, 18, 484, 92);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.lineWidth = 2;
  ctx.strokeRect(24, 28, 464, 72);

  // Corner voxel dots
  ctx.fillStyle = '#ff6b6b';
  for (const [cx, cy] of [[24, 28], [482, 28], [24, 94], [482, 94]]) {
    ctx.fillRect(cx, cy, 6, 6);
  }

  ctx.font = '800 42px ui-monospace, "Cascadia Mono", Consolas, "Courier New", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#000000';
  ctx.fillText(label, 258, 67);
  ctx.fillStyle = '#ffd45e';
  ctx.fillText(label, 256, 64);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  if ('colorSpace' in tex && THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(3.2, 0.8, 1);
  sprite.position.set(0, 2.35, 0);
  sprite.renderOrder = 10;
  return sprite;
}

/* ============================== production items ============================== */
export const ITEMS = [];

export function prox(st, w) {
  let m = 0;
  for (const it of ITEMS) {
    if (it.active && it.state === 0) {
      const d = Math.abs(it.s - st);
      if (d < w) {
        const v = 1 - d / w;
        if (v > m) m = v;
      }
    }
  }
  return m;
}

export function nearD(st, w) {
  let best = 99;
  for (const it of ITEMS) {
    if (it.active && it.state === 0) {
      const d = it.s - st;
      if (Math.abs(d) < Math.abs(best) && Math.abs(d) < w) best = d;
    }
  }
  return best;
}

export class Item {
  constructor() {
    const g = (this.g = new THREE.Group());
    g.visible = false;
    scene.add(g);
    const M = (c) => new THREE.MeshLambertMaterial({ color: c });
    this.mBody = M(0xd2a56b);
    this.mHead = M(0xd2a56b);
    this.mAcc = M(0xffffff);
    this.mBox = M(0xffffff);
    this.mLid = M(0xffffff);
    this.mRib = M(0xd7263d);
    const toy = (this.toy = new THREE.Group());
    g.add(toy);
    this.body = vox(toy, 0, 0, 0, 0.95, 0.8, 0.7, this.mBody, false);
    this.head = vox(toy, 0, 0.8, 0, 0.65, 0.55, 0.6, this.mHead, false);
    this.ex = [];
    let e = new THREE.Group();
    toy.add(e);
    vox(e, 0, 1.35, 0, 0.1, 0.4, 0.1, this.mAcc, false);
    vox(e, 0, 1.7, 0, 0.2, 0.2, 0.2, this.mAcc, false);
    vox(e, -0.62, 0.25, 0, 0.25, 0.5, 0.25, this.mAcc, false);
    vox(e, 0.62, 0.25, 0, 0.25, 0.5, 0.25, this.mAcc, false);
    this.ex.push(e);
    e = new THREE.Group();
    toy.add(e);
    vox(e, -0.3, 1.35, 0, 0.25, 0.25, 0.25, this.mAcc, false);
    vox(e, 0.3, 1.35, 0, 0.25, 0.25, 0.25, this.mAcc, false);
    vox(e, -0.62, 0.3, 0.05, 0.28, 0.45, 0.28, this.mAcc, false);
    vox(e, 0.62, 0.3, 0.05, 0.28, 0.45, 0.28, this.mAcc, false);
    vox(e, 0, 0.15, 0.36, 0.5, 0.45, 0.1, this.mHead, false);
    this.ex.push(e);
    e = new THREE.Group();
    toy.add(e);
    vox(e, 0.25, 0.8, -0.1, 0.3, 0.45, 0.3, this.mAcc, false);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) vox(e, sx * 0.52, -0.12, sz * 0.28, 0.2, 0.3, 0.3, 0x222222, false);
    }
    this.ex.push(e);
    // kind 3: rocket (nose cone + 4 fins + thruster base)
    e = new THREE.Group();
    toy.add(e);
    vox(e, 0, 1.35, 0, 0.52, 0.3, 0.52, this.mAcc, false);
    vox(e, 0, 1.65, 0, 0.32, 0.28, 0.32, this.mAcc, false);
    vox(e, 0, 1.93, 0, 0.14, 0.24, 0.14, lam(0xffd45e), false);
    for (const sx of [-1, 1]) {
      vox(e, sx * 0.58, 0.02, 0, 0.32, 0.56, 0.16, this.mAcc, false);
    }
    for (const sz of [-1, 1]) {
      vox(e, 0, 0.02, sz * 0.45, 0.16, 0.56, 0.28, this.mAcc, false);
    }
    vox(e, 0, -0.12, 0, 0.42, 0.14, 0.42, 0x2b2f3a, false);
    this.ex.push(e);
    // kind 4: mini-train (cab, roof, smokestack, cowcatcher, 4 wheels)
    e = new THREE.Group();
    toy.add(e);
    vox(e, 0, 0.8, -0.32, 0.72, 0.65, 0.42, this.mAcc, false);
    vox(e, 0, 1.45, -0.32, 0.86, 0.12, 0.54, this.mHead, false);
    vox(e, 0, 1.35, 0.24, 0.22, 0.42, 0.22, 0x2b2f3a, false);
    vox(e, 0, 1.72, 0.24, 0.3, 0.12, 0.3, 0x3b4252, false);
    vox(e, 0, 0.04, 0.46, 0.7, 0.28, 0.22, this.mAcc, false);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) vox(e, sx * 0.5, -0.1, sz * 0.24, 0.16, 0.3, 0.3, 0x222222, false);
    }
    this.ex.push(e);
    const box = (this.box = new THREE.Group());
    g.add(box);
    vox(box, 0, 0, 0, 1.7, 1.25, 1.7, this.mBox, false);
    vox(box, 0, 1.25, 0, 1.85, 0.3, 1.85, this.mLid, false);
    const rib = (this.rib = new THREE.Group());
    g.add(rib);
    vox(rib, 0, 0, 0, 0.38, 1.28, 1.74, this.mRib, false);
    vox(rib, 0, 1.25, 0, 0.38, 0.34, 1.9, this.mRib, false);
    vox(rib, 0, 0, 0, 1.74, 1.28, 0.38, this.mRib, false);
    vox(rib, 0, 1.25, 0, 1.9, 0.34, 0.38, this.mRib, false);
    const bow = (this.bow = new THREE.Group());
    bow.position.y = 1.59;
    g.add(bow);
    vox(bow, -0.34, 0, 0, 0.55, 0.38, 0.34, this.mRib, false).rotation.y = 0.5;
    vox(bow, 0.34, 0, 0, 0.55, 0.38, 0.34, this.mRib, false).rotation.y = -0.5;
    vox(bow, 0, 0, 0, 0.28, 0.45, 0.28, lam(0xffd45e), false);
    this.active = false;
    this.state = 0;
    this.s = 0;
    this.wishBadge = null;
    this.isWish = false;
    this.wishName = '';
  }
  disposeWishBadge() {
    if (!this.wishBadge) return;
    const sp = this.wishBadge;
    this.g.remove(sp);
    if (sp.material) {
      if (sp.material.map && typeof sp.material.map.dispose === 'function') sp.material.map.dispose();
      if (typeof sp.material.dispose === 'function') sp.material.dispose();
    }
    this.wishBadge = null;
    this.isWish = false;
    this.wishName = '';
  }
  init(s, wishOpts) {
    this.disposeWishBadge();
    this.s = s;
    this.state = 0;
    this.active = true;
    this.d1 = this.d2 = this.l1 = this.l2 = this.hit = this.pnt = this.asm = this.qa = this.bx = this.rb = this.bw = this.mk = 0;
    this.sq = 0;
    this.yo = 0;
    this.pop = 0;
    this.jit = 0;
    this.jit0 = rnd(-0.4, 0.4);
    this.hop = 0;
    this.hopT = 0;
    this.kind = (Math.random() * 5) | 0;
    const isWish = Boolean(wishOpts);
    const chosenCol = isWish ? normalizeWishColor(wishOpts.color) : pick(PAL);
    this.col = chosenCol;
    this.mBody.color.setHex(0xd2a56b);
    this.mHead.color.setHex(0xdcb27a);
    this.mAcc.color.setHex(0xffffff);
    const bc = isWish ? chosenCol : pick(BOXC);
    this.mBox.color.setHex(bc);
    this.mLid.color.setHex(bc);
    this.mLid.color.offsetHSL(0, 0, 0.07);
    let rc = isWish ? 0xffd45e : pick(RIBC);
    while (!isWish && rc === bc) rc = pick(RIBC);
    if (isWish && rc === bc) rc = 0xf4f4f4;
    this.mRib.color.setHex(rc);
    this.boxCol = bc;
    if (isWish) {
      this.isWish = true;
      this.wishName = wishOpts.name;
      const badge = makeWishBadge(wishOpts.name);
      if (badge) {
        this.wishBadge = badge;
        this.g.add(badge);
      }
      this.pop = 0.6;
    }
    this.toy.scale.set(1, 1, 1);
    this.g.scale.set(1, 1, 1);
    this.g.rotation.set(0, 0, 0);
    this.g.visible = true;
    this.refresh();
  }
  paint() {
    this.mBody.color.setHex(this.col);
    this.mHead.color.setHex(this.col);
    this.mHead.color.offsetHSL(0, 0, 0.12);
    this.mAcc.color.setHex(this.col);
    this.mAcc.color.offsetHSL(0.5, 0, 0.05);
  }
  refresh() {
    this.toy.visible = !this.bx;
    this.body.visible = !!this.l1;
    this.head.visible = !!this.l2;
    this.ex.forEach((e, i) => {
      e.visible = !!this.asm && i === this.kind;
    });
    this.box.visible = !!this.bx;
    this.rib.visible = !!this.rb;
    this.bow.visible = !!this.bw;
    if (this.wishBadge) {
      this.wishBadge.position.y = this.bx ? (this.bw ? 2.68 : 2.38) : 2.32;
    }
  }
  ff(s) {
    // fast-forward flags for prefill
    this.s = s;
    this.d1 = s >= ST.h1 - 1.26 ? 1 : 0;
    this.d2 = s >= ST.h2 - 1.26 ? 1 : 0;
    this.l1 = s >= ST.h1 ? 1 : 0;
    this.l2 = s >= ST.h2 ? 1 : 0;
    this.hit = s >= ST.ham ? 1 : 0;
    this.pnt = s >= ST.paint ? 1 : 0;
    this.asm = s >= ST.asm ? 1 : 0;
    this.qa = s >= ST.qa ? 1 : 0;
    this.bx = s >= ST.box ? 1 : 0;
    this.rb = s >= ST.wrap ? 1 : 0;
    this.bw = s >= ST.bow ? 1 : 0;
    this.mk = s >= BL ? 1 : 0;
    if (this.pnt) this.paint();
    this.refresh();
  }
}

/* ============================== falling parts ============================== */
export const fallPool = [];
export const fallers = [];

export function dropPart(it, k) {
  HOPPERS[k]?.pulse?.();
  let m = fallPool.pop();
  if (!m) m = vox(scene, 0, 0, 0, 1, 1, 1, lam(0xd2a56b), false);
  m.visible = true;
  m.scale.set(k ? 0.65 : 0.95, k ? 0.55 : 0.8, k ? 0.6 : 0.7);
  const ty = YB + (k ? 0.8 : 0);
  const sy = ty + 1.94;
  m.position.set(k ? -11 : -14, sy, -8);
  fallers.push({ m, it, k, vy: 0, ty });
}

export function updateFallers(dt) {
  const grav = 22 * Math.max(1, conveyorMult * conveyorMult);
  for (let i = fallers.length - 1; i >= 0; i--) {
    const f = fallers[i];
    f.vy -= grav * dt;
    f.m.position.y += f.vy * dt;
    if (f.m.position.y <= f.ty) {
      if (f.k) f.it.l2 = 1;
      else f.it.l1 = 1;
      f.it.refresh();
      f.it.sq = 0.6;
      burst(f.m.position.x, f.ty, -8, 5, 0xffe2a8, 1.6, 0.3, 0.25, 0.05, 5);
      f.m.visible = false;
      fallPool.push(f.m);
      fallers.splice(i, 1);
    }
  }
}

/* ============================== conveyor state & updates ============================== */
export const jam = { active: false, s: 0 };
export const beltList = [];
let spawnT = 0.5;
let chainCool = 0;

export function spawnItem() {
  let it = ITEMS.find((i) => !i.active);
  if (!it && ITEMS.length < 70) {
    it = new Item();
    ITEMS.push(it);
  }
  if (it) it.init(0);
  return it || null;
}

export function spawnWish(name, color) {
  const cleanName = String(name ?? '').trim().slice(0, 18) || 'Friend';
  const wishCol = normalizeWishColor(color);
  let it = ITEMS.find((i) => !i.active);
  if (!it && ITEMS.length < 80) {
    it = new Item();
    ITEMS.push(it);
  }
  if (it) {
    it.init(0, { name: cleanName, color: wishCol });
  }
  pathAt(0, _po);
  burst(_po.x, _po.y + 1.2, _po.z, 18, () => pick([0xffd45e, wishCol, 0xffffff, 0x80ffea]), 3.0, 0.75, 0.38, 0.05, 4);
  emitEvent('wish', {
    name: cleanName,
    color: `#${wishCol.toString(16).padStart(6, '0')}`,
    pos: { x: _po.x, y: _po.y, z: _po.z },
  });
  return it || null;
}

export function stageEvents(it) {
  const s = it.s;
  let ch = false;
  if (!it.d1 && s >= ST.h1 - 1.26) {
    it.d1 = 1;
    dropPart(it, 0);
  }
  if (!it.d2 && s >= ST.h2 - 1.26) {
    it.d2 = 1;
    dropPart(it, 1);
  }
  if (!it.hit && s >= ST.ham) {
    it.hit = 1;
    it.sq = 1;
    pathAt(s, _po);
    burst(_po.x, 2.6, _po.z, 12, 0xffc34d, 3.2, 0.45, 0.3, 0.05, 8);
    burst(_po.x, 2.6, _po.z, 4, 0xffffff, 2, 0.5, 0.45, 0.1, 2, P);
    emitEvent('hammer', { pos: { x: _po.x, y: _po.y, z: _po.z } });
  }
  if (!it.pnt && s >= ST.paint) {
    it.pnt = 1;
    it.paint();
    pathAt(s, _po);
    emitEvent('spray', { pos: { x: _po.x, y: _po.y, z: _po.z } });
  }
  if (!it.asm && s >= ST.asm) {
    it.asm = 1;
    ch = true;
    pathAt(s, _po);
    burst(_po.x, 2.8, _po.z, 10, 0xbfe8ff, 2.6, 0.35, 0.25, 0.05, 6);
    emitEvent('asm', { pos: { x: _po.x, y: _po.y, z: _po.z } });
  }
  if (!it.qa && s >= ST.qa) {
    it.qa = 1;
    pathAt(s, _po);
    for (let i = 0; i < 5; i++) {
      PA.emit(_po.x + rnd(-0.3, 0.3), 3.6, _po.z + rnd(-0.3, 0.3), 0, 1.6, 0, 0.9, 0.4, 0.15, 0x66ff99, 0, 1);
    }
    emitEvent('qa', { pos: { x: _po.x, y: _po.y, z: _po.z } });
  }
  if (!it.bx && s >= ST.box) {
    it.bx = 1;
    ch = true;
    pathAt(s, _po);
    burst(_po.x, 3.4, _po.z, 6, 0xffffff, 1.4, 0.7, 0.8, 1.6, -0.5, P);
    emitEvent('box', { pos: { x: _po.x, y: _po.y, z: _po.z } });
  }
  if (!it.rb && s >= ST.wrap) {
    it.rb = 1;
    ch = true;
    pathAt(s, _po);
    burst(_po.x, 3.2, _po.z, finishMult > 1 ? 12 : 8, 0xff5470, 2, 0.4, 0.25, 0.05, 5);
    emitEvent('wrap', { pos: { x: _po.x, y: _po.y, z: _po.z }, intensity: Math.min(1.5, finishMult) });
  }
  if (!it.bw && s >= ST.bow) {
    it.bw = 1;
    ch = true;
    pathAt(s, _po);
    burst(_po.x, 3.4, _po.z, finishMult > 1 ? 14 : 10, 0xffe27a, 2.4, 0.4, 0.28, 0.05, 5);
    emitEvent('bow', { pos: { x: _po.x, y: _po.y, z: _po.z }, intensity: Math.min(1.5, finishMult) });
  }
  if (!it.mk && s >= BL) {
    it.mk = 1;
    made++;
    pathAt(s, _po);
    emitEvent('made', { pos: { x: _po.x, y: _po.y, z: _po.z }, isWish: it.isWish, wishName: it.wishName });
  }
  if (ch) it.refresh();
}

export let sack = null;
export function setSack(s) {
  sack = s;
}

export function newSack() {
  const s = makeSack();
  s.g.position.set(37, FY + 0.35, 4);
  s.g.scale.setScalar(0.7);
  s.state = 'fill';
  scene.add(s.g);
  return s;
}

export function sackAdd(it) {
  sack.count++;
  sack.res = Math.max(0, sack.res - 1);
  loaded++;
  sack.g.scale.setScalar(0.7 + 0.45 * Math.min(1, sack.count / sleighCap));
  if (sack.top.children.length < 14) {
    const m = vox(sack.top, rnd(-0.55, 0.55), rnd(-0.3, 0.35), rnd(-0.4, 0.4), 0.55, 0.5, 0.55, lam(it.boxCol), false);
    m.rotation.y = rnd(TAU);
  }
  const p = sack.g.position;
  burst(
    p.x,
    FY + 0.35 + 2.9 * sack.g.scale.x + 0.3,
    p.z,
    10,
    () => pick([0xffd45e, 0xffffff, 0x80ffea, 0xff70a6]),
    2.4,
    0.6,
    0.35,
    0.05,
    4,
  );
  emitEvent('sack', { pos: { x: p.x, y: p.y, z: p.z }, isWish: it.isWish, wishName: it.wishName });
  it.disposeWishBadge();
  it.active = false;
  it.g.visible = false;
}

export function updateItems(dt, t) {
  spawnT -= dt;
  chainCool -= dt;
  beltList.length = 0;
  let minS = 1e9;
  for (const it of ITEMS) {
    if (it.active && it.state === 0) {
      beltList.push(it);
      if (it.s < minS) minS = it.s;
    }
  }
  const minGap = hopperRateMult > 1.2 ? 2.2 : 2.4;
  if (spawnT <= 0 && minS > minGap) {
    spawnT = Math.max(0.35, rnd(1.3, 1.65) / hopperRateMult);
    spawnItem();
  }
  beltList.length = 0;
  for (const it of ITEMS) {
    if (it.active && it.state === 0) beltList.push(it);
  }
  beltList.sort((a, b) => b.s - a.s);
  const END = BL + CL;
  let kq = 0;
  for (let k = 0; k < beltList.length; k++) {
    const it = beltList[k];
    const prev = k > 0 ? beltList[k - 1] : null;
    let target = END;
    let stacked = 0;
    let inQ = false;
    if (jam.active && it.s <= jam.s + 0.01) {
      target = jam.s - 2.0 * (kq >> 1);
      stacked = kq & 1;
      kq++;
      inQ = true;
    } else if (prev) {
      target = Math.min(END, prev.s - 2.0);
    }
    const mv = BV * conveyorMult * dt * (it.s >= BL ? 1.5 * finishMult : 1);
    if (it.s < target) it.s = Math.min(target, it.s + mv);
    const yy = stacked ? 1.45 * sstep(1 - (target - it.s) / 1.8) : 0;
    it.yo = yy > it.yo ? yy : Math.max(yy, it.yo - dt * 6);
    it.jit += ((inQ ? it.jit0 : 0) - it.jit) * Math.min(1, dt * 5);
    stageEvents(it);
    if (it.sq > 0) it.sq = Math.max(0, it.sq - dt * 4.5);
    it.toy.scale.set(1 + 0.25 * it.sq, 1 - 0.45 * it.sq, 1 + 0.25 * it.sq);
    let pop = 0;
    if (it.pop > 0) {
      it.pop -= dt;
      pop = Math.sin(clamp(1 - it.pop / 0.6, 0, 1) * Math.PI) * 1.3;
    }
    pathAt(it.s, _po);
    it.g.position.set(_po.x, _po.y + it.yo + pop, _po.z);
    it.g.rotation.y = Math.atan2(_po.dx, _po.dz) + it.jit;
    const blocked = inQ && it.s >= target - 0.001 && kq === 1;
    it.g.rotation.z = blocked ? Math.sin(t * 34) * 0.06 : inQ ? Math.sin(t * 3 + it.jit0 * 9) * 0.03 : 0;
  }
  const head = beltList[0];
  if (head && head.s >= END - 0.03 && chainCool <= 0 && sack && sack.state === 'fill' && sack.count + sack.res < sleighCap) {
    head.state = 2;
    head.hop = 0;
    head.hopT = 0;
    head.g.rotation.set(0, Math.PI / 2, 0);
    head.g.position.y = 0.6;
    sack.res++;
    chainCool = 0.55 / finishMult;
  }
}

export const chainItems = [];

export function updateChain(dt) {
  chainItems.length = 0;
  for (const it of ITEMS) {
    if (!it.active || it.state !== 2) continue;
    it.hopT += (dt * finishMult) / 0.5;
    const u = Math.min(1, it.hopT);
    hopPoint(it.hop, _a);
    hopPoint(it.hop + 1, _b);
    it.g.position.set(
      lerp(_a.x, _b.x, u),
      lerp(_a.y, _b.y, u) + Math.sin(u * Math.PI) * 0.9 - 0.75,
      lerp(_a.z, _b.z, u),
    );
    it.g.rotation.y += dt * 5;
    it.g.rotation.z = 0;
    const sc = it.hop >= 5 ? 1 - 0.45 * u : 1;
    it.g.scale.set(sc, sc, sc);
    chainItems.push(it);
    if (it.hopT >= 1) {
      it.hop++;
      it.hopT = 0;
      if (it.hop >= 6) sackAdd(it);
    }
  }
}

export function prefill() {
  for (let s = 2; s < BL + CL - 1; s += 4.1 + rnd(0.2, 0.6)) {
    const it = new Item();
    ITEMS.push(it);
    it.init(s);
    it.ff(s);
  }
}
