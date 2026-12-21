import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { srnd, _tc } from './utils.js';

/* ============================== reduced motion & error overlay ============================== */
export const prefersReducedMotion =
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false;

function getErrorElements() {
  return {
    overlay: document.getElementById('webglError'),
    msg: document.getElementById('webglErrorMsg'),
  };
}

export function showErrorOverlay(message) {
  const { overlay, msg } = getErrorElements();
  if (msg && message) msg.textContent = message;
  if (overlay) {
    overlay.hidden = false;
    overlay.style.display = 'flex';
  }
}

export function hideErrorOverlay() {
  const { overlay } = getErrorElements();
  if (overlay) {
    overlay.hidden = true;
    overlay.style.display = 'none';
  }
}

/* ============================== renderer, scene, camera ============================== */
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
} catch (err) {
  showErrorOverlay('WebGL could not be initialized on this device or browser.');
  throw err;
}

renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
document.body.appendChild(renderer.domElement);

export { renderer };

export const scene = new THREE.Scene();
scene.background = new THREE.Color(0x050a18);
scene.fog = new THREE.FogExp2(0x1a2f52, 0.003);

export const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 2800);
export const updaters = [];

/* ============================== WebGL context loss handling ============================== */
let _contextLost = false;
let _contextLostCb = null;
let _contextRestoredCb = null;

export function isContextLost() {
  return _contextLost;
}

export function setContextHandlers({ onLost, onRestored } = {}) {
  _contextLostCb = onLost || null;
  _contextRestoredCb = onRestored || null;
}

renderer.domElement.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  _contextLost = true;
  showErrorOverlay('WebGL graphics context was lost. Waiting to restore…');
  if (_contextLostCb) _contextLostCb(e);
});

renderer.domElement.addEventListener('webglcontextrestored', (e) => {
  _contextLost = false;
  hideErrorOverlay();
  renderer.shadowMap.needsUpdate = true;
  if (_contextRestoredCb) _contextRestoredCb(e);
});

/* ============================== lazy OrbitControls ============================== */
export let controls = null;

export function getOrbitControls() {
  if (!controls) {
    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.target.set(4, 3, 0);
    controls.maxPolarAngle = Math.PI * 0.495;
    controls.minDistance = 4;
    controls.maxDistance = 260;
    controls.enabled = false;
  }
  return controls;
}

/* ============================== optional bloom composer ============================== */
let _composer = null;
let _bloomFailed = false;
let _bloomPromise = null;

export async function createBloomComposer({ strength = 0.2, radius = 0.4, threshold = 0.9 } = {}) {
  if (_composer) return _composer;
  if (_bloomFailed || prefersReducedMotion) return null;
  if (_bloomPromise) return _bloomPromise;
  _bloomPromise = (async () => {
    try {
      const [{ EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }] = await Promise.all([
        import('three/addons/postprocessing/EffectComposer.js'),
        import('three/addons/postprocessing/RenderPass.js'),
        import('three/addons/postprocessing/UnrealBloomPass.js'),
        import('three/addons/postprocessing/OutputPass.js'),
      ]);
      const composer = new EffectComposer(renderer);
      composer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
      composer.setSize(innerWidth, innerHeight);
      composer.addPass(new RenderPass(scene, camera));
      composer.addPass(
        new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), strength, radius, threshold),
      );
      composer.addPass(new OutputPass());
      _composer = composer;
      return composer;
    } catch (err) {
      _bloomFailed = true;
      return null;
    } finally {
      _bloomPromise = null;
    }
  })();
  return _bloomPromise;
}

export function renderFrame(bloomEnabled = false) {
  if (bloomEnabled && !prefersReducedMotion && !_bloomFailed) {
    if (_composer) {
      _composer.render();
      return;
    }
    createBloomComposer();
  }
  renderer.render(scene, camera);
}

export function getParticleScale() {
  const h = renderer.domElement.height || innerHeight || 1;
  const fovRad = (Math.max(5, Math.min(170, camera.fov)) * Math.PI) / 180;
  return h / (2 * Math.tan(fovRad * 0.5));
}

/* ============================== DPI-aware resize ============================== */
export function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
  renderer.setPixelRatio(dpr);
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  if (_composer) {
    _composer.setPixelRatio(dpr);
    _composer.setSize(innerWidth, innerHeight);
  }
}

/* ============================== lights ============================== */
export const hemiLight = new THREE.HemisphereLight(0x78a4ff, 0x1d2c48, 1.15);
scene.add(hemiLight);

export const moonL = new THREE.DirectionalLight(0xaec6ff, 1.7);
moonL.position.set(-46, 82, 52);
moonL.target.position.set(6, 0, 2);
moonL.castShadow = true;
moonL.shadow.mapSize.set(2048, 2048);
{
  const c = moonL.shadow.camera;
  c.left = -95;
  c.right = 95;
  c.top = 95;
  c.bottom = -95;
  c.near = 10;
  c.far = 280;
  c.updateProjectionMatrix();
}
moonL.shadow.bias = -0.0006;
moonL.shadow.normalBias = 0.35;
scene.add(moonL, moonL.target);

export const pointLights = [];

export function plight(x, y, z, col, int, dist) {
  const l = new THREE.PointLight(col, int, dist, 2);
  l.position.set(x, y, z);
  scene.add(l);
  pointLights.push({ light: l, baseIntensity: int });
  return l;
}

plight(-9, 8.5, -4, 0xffb86b, 150, 42);
plight(6, 8.5, 3, 0xffc27a, 150, 42);
plight(-8, 8.5, 9, 0xffb86b, 130, 40);
export const fireLight = plight(12, 3, -9, 0xff7a2a, 110, 30);
plight(36, 9, 6, 0xffc680, 160, 48);

/* ============================== voxel batching ============================== */
const FACE = [
  { n: [1, 0, 0], c: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]] },
  { n: [-1, 0, 0], c: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
  { n: [0, 1, 0], c: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]] },
  { n: [0, -1, 0], c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { n: [0, 0, 1], c: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { n: [0, 0, -1], c: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]] },
];

export class Batch {
  constructor() {
    this.p = [];
    this.n = [];
    this.c = [];
    this.i = [];
    this.v = 0;
  }
  // centre x/z, bottom y
  box(cx, y0, cz, w, h, d, col, ry = 0, jit = 0.07) {
    _tc.set(col);
    const k = 1 + (srnd() - 0.5) * 2 * jit;
    const r = _tc.r * k;
    const g = _tc.g * k;
    const b = _tc.b * k;
    const cs = Math.cos(ry);
    const sn = Math.sin(ry);
    for (const f of FACE) {
      const nx = f.n[0] * cs + f.n[2] * sn;
      const nz = -f.n[0] * sn + f.n[2] * cs;
      for (const q of f.c) {
        const lx = (q[0] - 0.5) * w;
        const lz = (q[2] - 0.5) * d;
        this.p.push(cx + lx * cs + lz * sn, y0 + q[1] * h, cz - lx * sn + lz * cs);
        this.n.push(nx, f.n[1], nz);
        this.c.push(r, g, b);
      }
      const v = this.v;
      this.i.push(v, v + 1, v + 2, v, v + 2, v + 3);
      this.v += 4;
    }
    return this;
  }
  build(mat) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.v > 65000 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1));
    g.computeBoundingSphere();
    return new THREE.Mesh(g, mat);
  }
}

export const S = new Batch();
export const G = new Batch();
export const unitGeo = new THREE.BoxGeometry(1, 1, 1);
unitGeo.translate(0, 0.5, 0);

const _lc = {};
const _bc = {};
export const lam = (c) => _lc[c] || (_lc[c] = new THREE.MeshLambertMaterial({ color: c }));
export const bas = (c) => _bc[c] || (_bc[c] = new THREE.MeshBasicMaterial({ color: c }));

export function vox(parent, x, y, z, w, h, d, col, cast = true) {
  const m = new THREE.Mesh(unitGeo, col && col.isMaterial ? col : lam(col));
  m.position.set(x, y, z);
  m.scale.set(w, h, d);
  m.castShadow = cast;
  parent.add(m);
  return m;
}
