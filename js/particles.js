import * as THREE from 'three';
import { TAU, rnd, _tc } from './utils.js';
import { scene } from './renderer.js';

function markAttrRange(attr, startSlot, countSlots) {
  const itemSize = attr.itemSize || 1;
  const start = startSlot * itemSize;
  const count = countSlots * itemSize;
  if (typeof attr.clearUpdateRanges === 'function' && typeof attr.addUpdateRange === 'function') {
    attr.clearUpdateRanges();
    attr.addUpdateRange(start, count);
  } else if (attr.updateRange) {
    attr.updateRange.offset = start;
    attr.updateRange.count = count;
  }
  attr.needsUpdate = true;
}

/* ============================== particle system ============================== */
export class Particles {
  constructor(n, additive) {
    this.n = n;
    this.k = 0;
    this.minDirty = Infinity;
    this.maxDirty = -1;
    this.minColDirty = Infinity;
    this.maxColDirty = -1;
    this.pos = new Float32Array(n * 3);
    this.col = new Float32Array(n * 3);
    this.size = new Float32Array(n);
    this.alpha = new Float32Array(n);
    this.vel = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    this.max = new Float32Array(n).fill(1);
    this.s0 = new Float32Array(n);
    this.s1 = new Float32Array(n);
    this.gr = new Float32Array(n);
    this.a0 = new Float32Array(n);
    for (let i = 0; i < n; i++) this.pos[i * 3 + 1] = -1000;
    const g = new THREE.BufferGeometry();
    this.aP = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.aC = new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage);
    this.aS = new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage);
    this.aA = new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.aP);
    g.setAttribute('pcol', this.aC);
    g.setAttribute('size', this.aS);
    g.setAttribute('alpha', this.aA);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 700 } },
      vertexShader: `attribute vec3 pcol;attribute float size;attribute float alpha;uniform float uScale;varying vec3 vC;varying float vA;
        void main(){vC=pcol;vA=alpha;vec4 mv=modelViewMatrix*vec4(position,1.);gl_PointSize=size*uScale/max(-mv.z,0.1);gl_Position=projectionMatrix*mv;}`,
      fragmentShader: `varying vec3 vC;varying float vA;
        void main(){gl_FragColor=vec4(vC,vA);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }
  emit(x, y, z, vx, vy, vz, life, s0, s1, color, gr = 0, a0 = 0.8) {
    const i = this.k;
    this.k = (this.k + 1) % this.n;
    const j = i * 3;
    this.pos[j] = x;
    this.pos[j + 1] = y;
    this.pos[j + 2] = z;
    this.vel[j] = vx;
    this.vel[j + 1] = vy;
    this.vel[j + 2] = vz;
    this.life[i] = life;
    this.max[i] = life;
    this.s0[i] = s0;
    this.s1[i] = s1;
    this.gr[i] = gr;
    this.a0[i] = a0;
    _tc.set(color);
    this.col[j] = _tc.r;
    this.col[j + 1] = _tc.g;
    this.col[j + 2] = _tc.b;
    this.size[i] = s0;
    this.alpha[i] = a0;
    if (i < this.minDirty) this.minDirty = i;
    if (i > this.maxDirty) this.maxDirty = i;
    if (i < this.minColDirty) this.minColDirty = i;
    if (i > this.maxColDirty) this.maxColDirty = i;
  }
  update(dt) {
    const n = this.n;
    let minD = this.minDirty;
    let maxD = this.maxDirty;
    if (dt > 0) {
      for (let i = 0; i < n; i++) {
        if (this.life[i] <= 0) continue;
        this.life[i] -= dt;
        const j = i * 3;
        if (this.life[i] <= 0) {
          this.alpha[i] = 0;
          this.size[i] = 0;
          this.pos[j + 1] = -1000;
        } else {
          const u = 1 - this.life[i] / this.max[i];
          this.vel[j + 1] -= this.gr[i] * dt;
          this.pos[j] += this.vel[j] * dt;
          this.pos[j + 1] += this.vel[j + 1] * dt;
          this.pos[j + 2] += this.vel[j + 2] * dt;
          this.size[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * u;
          this.alpha[i] = this.a0[i] * (1 - u) * Math.min(1, u * 10);
        }
        if (i < minD) minD = i;
        if (i > maxD) maxD = i;
      }
    }
    if (maxD >= minD) {
      const count = maxD - minD + 1;
      markAttrRange(this.aP, minD, count);
      markAttrRange(this.aS, minD, count);
      markAttrRange(this.aA, minD, count);
    }
    if (this.maxColDirty >= this.minColDirty) {
      markAttrRange(this.aC, this.minColDirty, this.maxColDirty - this.minColDirty + 1);
    }
    this.minDirty = Infinity;
    this.maxDirty = -1;
    this.minColDirty = Infinity;
    this.maxColDirty = -1;
  }
}

export const P = new Particles(4200, false);   // smoke, paint, steam
export const PA = new Particles(2200, true);   // sparks, glow, magic

export function burst(x, y, z, n, col, sp = 3, life = 0.5, s0 = 0.3, s1 = 0.05, gr = 6, pool = PA) {
  for (let i = 0; i < n; i++) {
    const a = rnd(TAU);
    pool.emit(
      x,
      y,
      z,
      Math.cos(a) * sp * rnd(0.3, 1),
      rnd(0.5, 1.4) * sp,
      Math.sin(a) * sp * rnd(0.3, 1),
      life * rnd(0.7, 1.2),
      s0,
      s1,
      typeof col === 'function' ? col() : col,
      gr,
      1,
    );
  }
}

export const smokers = [];
export const GL = [];

/* ============================== glow points ============================== */
export const glowMat = new THREE.ShaderMaterial({
  uniforms: { uScale: { value: 700 } },
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  vertexShader: `attribute float size;attribute vec3 pcol;uniform float uScale;varying vec3 vC;varying float vF;
    void main(){vC=pcol;vec4 mv=modelViewMatrix*vec4(position,1.);float d=max(-mv.z,0.1);gl_PointSize=min(size*uScale/d,170.);vF=smoothstep(3.,16.,d);gl_Position=projectionMatrix*mv;}`,
  fragmentShader: `varying vec3 vC;varying float vF;void main(){float r=length(gl_PointCoord-0.5)*2.;float a=pow(max(0.,1.-r),2.2)*vF*0.7;gl_FragColor=vec4(vC,a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`,
});

export let glowPoints = null;

export function buildGlowPoints() {
  if (glowPoints) {
    scene.remove(glowPoints);
    glowPoints.geometry.dispose();
  }
  const n = GL.length;
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  const sz = new Float32Array(n);
  GL.forEach((g, i) => {
    pos[i * 3] = g.x;
    pos[i * 3 + 1] = g.y;
    pos[i * 3 + 2] = g.z;
    _tc.set(g.c);
    col[i * 3] = _tc.r;
    col[i * 3 + 1] = _tc.g;
    col[i * 3 + 2] = _tc.b;
    sz[i] = g.s;
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('pcol', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('size', new THREE.BufferAttribute(sz, 1));
  glowPoints = new THREE.Points(geo, glowMat);
  glowPoints.frustumCulled = false;
  scene.add(glowPoints);
  return glowPoints;
}

/* ============================== falling snow ============================== */
export const snowMat = new THREE.ShaderMaterial({
  uniforms: {
    uTime: { value: 0 },
    uCam: { value: new THREE.Vector3() },
    uScale: { value: 700 },
    uWind: { value: new THREE.Vector3(-0.7, 0.0, 0.0) },
    uSpeed: { value: 1.0 },
    uSize: { value: 1.0 },
    uDensity: { value: 1.0 },
    uOpacity: { value: 0.9 },
    uColor: { value: new THREE.Color().setRGB(0.93, 0.96, 1.0) },
    uFall: { value: 0.0 },
    uDrift: { value: new THREE.Vector3() },
    uIntegrated: { value: 0.0 },
  },
  transparent: true,
  depthWrite: false,
  vertexShader: `attribute float rnd;
    uniform float uTime, uScale, uSpeed, uSize, uDensity, uFall, uIntegrated;
    uniform vec3 uCam, uWind, uDrift;
    varying float vA;
    void main(){
      vec3 p = position;
      float sp = 2.2 + rnd * 2.4;
      float fall = mix(uTime * uSpeed, uFall, uIntegrated);
      vec3 drift = mix(uWind * uTime, uDrift, uIntegrated);
      float swayAmp = 1.2 + max(uSpeed - 1.0, 0.0) * 0.65;
      p.y = mod(p.y - fall * sp, 60.0);
      p.x += sin(uTime * (0.6 + max(uSpeed - 1.0, 0.0) * 0.25) + rnd * 40.0) * swayAmp + drift.x;
      p.z += cos(uTime * 0.45 + rnd * 31.0) * 0.45 + drift.z;
      p.x = mod(p.x - uCam.x + 70.0, 140.0) + uCam.x - 70.0;
      p.z = mod(p.z - uCam.z + 70.0, 140.0) + uCam.z - 70.0;
      vec4 mv = viewMatrix * vec4(p, 1.0);
      float d = -mv.z;
      float sizePx = clamp(0.26 * uSize * uScale / max(d, 0.1), 1.5, 18.0);
      gl_PointSize = sizePx;
      float densFrac = clamp(uDensity / 1.7, 0.0, 1.0);
      float keep = fract(rnd * 17.31);
      float densVis = 1.0 - smoothstep(densFrac - 0.06, densFrac + 0.06, keep);
      float distFade = clamp(1.0 - d / 110.0, 0.0, 1.0) * step(0.0, d);
      float ix = 1.0 - smoothstep(18.0, 20.6, abs(p.x));
      float iz = 1.0 - smoothstep(12.0, 14.6, abs(p.z));
      float iy = 1.0 - smoothstep(9.0, 11.4, p.y);
      float outWorkshop = 1.0 - ix * iz * iy;
      vA = distFade * densVis * outWorkshop;
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: `varying float vA;uniform vec3 uColor;uniform float uOpacity;
    void main(){
      if(vA <= 0.002) discard;
      gl_FragColor = vec4(uColor, vA * uOpacity);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
});

export function updateSnow(t, dt, camPos) {
  const u = snowMat.uniforms;
  u.uIntegrated.value = 1.0;
  u.uTime.value = t;
  if (camPos && u.uCam.value.copy) u.uCam.value.copy(camPos);
  if (dt > 0) {
    u.uFall.value += dt * u.uSpeed.value;
    u.uDrift.value.x = (((u.uDrift.value.x + dt * u.uWind.value.x) % 140) + 140) % 140;
    u.uDrift.value.z = (((u.uDrift.value.z + dt * u.uWind.value.z) % 140) + 140) % 140;
  }
}

export const snowPoints = (() => {
  const n = 11000;
  const pos = new Float32Array(n * 3);
  const r = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    pos[i * 3] = rnd(140);
    pos[i * 3 + 1] = rnd(60);
    pos[i * 3 + 2] = rnd(140);
    r[i] = Math.random();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('rnd', new THREE.BufferAttribute(r, 1));
  const pts = new THREE.Points(g, snowMat);
  pts.frustumCulled = false;
  scene.add(pts);
  return pts;
})();
