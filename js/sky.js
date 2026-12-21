import * as THREE from 'three';
import { TAU, rnd } from './utils.js';
import { scene, camera, Batch, updaters } from './renderer.js';
import { SKY_UNIFORMS_PATCH } from './weather.js';

/* ============================== sky dome ============================== */
export const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide,
  depthWrite: false,
  fog: false,
  uniforms: SKY_UNIFORMS_PATCH.createUniforms(THREE.Color),
  vertexShader: SKY_UNIFORMS_PATCH.vertexShader,
  fragmentShader: SKY_UNIFORMS_PATCH.fragmentShader,
});

export const sky = new THREE.Mesh(new THREE.SphereGeometry(1500, 32, 16), skyMat);
sky.renderOrder = -10;
sky.frustumCulled = false;
scene.add(sky);

/* ============================== stars ============================== */
export const stars = (() => {
  const n = 1800;
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const a = rnd(TAU);
    const e = Math.asin(rnd(0.02, 1));
    const r = 1300;
    pos[i * 3] = Math.cos(a) * Math.cos(e) * r;
    pos[i * 3 + 1] = Math.sin(e) * r;
    pos[i * 3 + 2] = Math.sin(a) * Math.cos(e) * r;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const pts = new THREE.Points(
    g,
    new THREE.PointsMaterial({
      color: 0xdfe9ff,
      size: 2.2,
      sizeAttenuation: false,
      fog: false,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    }),
  );
  pts.frustumCulled = false;
  pts.renderOrder = -9;
  scene.add(pts);
  updaters.push(() => pts.position.copy(camera.position));
  return pts;
})();

/* ============================== pixel moon & halo ============================== */
export const moon = (() => {
  const mb = new Batch();
  const R = 9;
  for (let i = -R; i <= R; i++) {
    for (let j = -R; j <= R; j++) {
      const r = Math.hypot(i, j);
      if (r > R) continue;
      let c = 0xf6f1d6;
      if (r > R - 1.5) c = 0xe7dfb8;
      const cr = ((i * 7 + j * 13) % 11 === 0 && r < R - 2) || (i === -3 && j === 2) || (i === 4 && j === -3);
      if (cr) c = 0xcfc7a0;
      mb.box(i * 8, j * 8, 0, 8, 8, 4, c, 0, 0.02);
    }
  }
  const mm = mb.build(
    new THREE.MeshBasicMaterial({
      vertexColors: true,
      fog: false,
      transparent: true,
      opacity: 1.0,
      depthWrite: false,
    }),
  );
  mm.position.set(-520, 520, -820);
  mm.lookAt(0, 0, 0);
  mm.renderOrder = -7;
  scene.add(mm);
  return mm;
})();

export const moonHalo = (() => {
  const hg = new THREE.Mesh(
    new THREE.PlaneGeometry(900, 900),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uOpacity: { value: 1.0 },
        uColor: { value: new THREE.Color().setRGB(0.55, 0.7, 1.0) },
      },
      vertexShader: `varying vec2 vU;void main(){vU=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 vU;uniform float uOpacity;uniform vec3 uColor;
        void main(){float d=length(vU-.5)*2.;float a=pow(max(0.,1.-d),2.5)*.35*uOpacity;gl_FragColor=vec4(uColor,a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    }),
  );
  hg.position.copy(moon.position).multiplyScalar(0.99);
  hg.lookAt(0, 0, 0);
  hg.renderOrder = -8;
  scene.add(hg);
  return hg;
})();

/* ============================== aurora curtains ============================== */
export const auroras = [];

export function makeAurora(zc, colA, colB, off, yb, hh, wid) {
  const geo = new THREE.PlaneGeometry(1, 1, 160, 1);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    fog: false,
    uniforms: {
      uTime: { value: 0 },
      uA: { value: new THREE.Color(colA) },
      uB: { value: new THREE.Color(colB) },
      uOff: { value: off },
      uY: { value: yb },
      uH: { value: hh },
      uW: { value: wid },
      uStrength: { value: 1.0 },
    },
    vertexShader: `varying vec2 vUv;uniform float uTime,uOff,uY,uH,uW;
      void main(){vUv=uv;vec3 p=position;float X=p.x*uW;float Y=p.y+0.5;
        float wob=sin(X*0.011+uTime*0.22+uOff)*55.+sin(X*0.029-uTime*0.37+uOff*2.)*18.;
        vec3 w=vec3(X,uY+Y*uH+sin(X*0.018+uTime*0.3+uOff)*9.*Y,wob);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(w,1.);}`,
    fragmentShader: `varying vec2 vUv;uniform float uTime,uOff,uStrength;uniform vec3 uA,uB;
      void main(){
        float s1=0.5+0.5*sin(vUv.x*210.+sin(vUv.x*23.+uTime*0.6+uOff)*4.+uTime*0.8);
        float s2=0.5+0.5*sin(vUv.x*67.-uTime*0.5+uOff);
        float h=vUv.y;float fade=smoothstep(0.0,0.1,h)*pow(1.-h,1.5);
        float a=fade*(0.2+0.8*s1*s2)*(0.5+0.5*sin(vUv.x*6.+uTime*0.3+uOff));
        vec3 col=mix(uA,uB,pow(h,0.7));
        gl_FragColor=vec4(col*1.25,a*0.85*clamp(uStrength,0.,2.));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(geo, mat);
  m.position.set(0, 0, zc);
  m.frustumCulled = false;
  m.renderOrder = -5;
  scene.add(m);
  auroras.push(mat);
  return m;
}

makeAurora(-330, 0x1bff8a, 0x6a4dff, 0, 45, 150, 1200);
makeAurora(-420, 0x2bffd0, 0xff4fd8, 2.3, 65, 170, 1500);
makeAurora(-260, 0x58ff7a, 0x1aa7ff, 4.6, 40, 110, 1000);
updaters.push((t) => {
  for (const m of auroras) m.uniforms.uTime.value = t;
});
