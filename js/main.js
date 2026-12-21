import * as THREE from 'three';
import { rnd, clamp, CAP, V } from './utils.js';
import {
  renderer, scene, camera, S, G, updaters, resize,
  hemiLight, moonL, fireLight, pointLights,
  isContextLost, getParticleScale, renderFrame, showErrorOverlay,
} from './renderer.js';
import { P, PA, smokers, glowMat, snowMat, buildGlowPoints, updateSnow } from './particles.js';
import { sky, skyMat, stars, moon, moonHalo, auroras } from './sky.js';
import { buildWorld, LANDMARKS, updateWorld } from './world.js';
import { buildWorkshop, buildStaticGeometry } from './workshop.js';
import { BEACON, setSpeedMultiplier } from './machines.js';
import {
  prefill, updateItems, updateFallers, updateChain,
  getMade, getLoaded, spawnWish,
  setConveyorMultiplier, setHopperRateMultiplier, setFinishMultiplier,
  setCap, setEventHandler as setProdEventHandler,
} from './production.js';
import { ELVES, updateChainElves, addExtraElf, getElfCount } from './elves.js';
import {
  initStarterSack, updateCycle, triggerLaunch,
  setSleighCap, getSleighState, setEventHandler as setSleighEventHandler,
} from './sleigh.js';
import {
  updateTrain, triggerWhistle, getTrainPosition,
  setEventHandler as setTrainEventHandler,
} from './train.js';
import {
  updateIncidents, triggerJamNow, triggerPaintNow, fixActiveJam,
  isJamActive, isPaintActive, setEventHandler as setIncEventHandler,
} from './incidents.js';
import {
  updateCamera, getShotList, getCurrentShotName, getCameraMode,
  setCameraMode, setShotByName, resetOrbit, registerLandmarkShots,
} from './camera.js';
import { createWeather } from './weather.js';
import { createAudio } from './audio.js';
import { createUI } from './ui.js';

/* ============================== scene bootstrap ============================== */
try {
  buildWorld();
  buildWorkshop();
  buildStaticGeometry(S, G);
  buildGlowPoints();
  registerLandmarkShots(LANDMARKS);
  initStarterSack();
  prefill();
} catch (err) {
  console.error('[boot] Scene setup failed:', err);
  showErrorOverlay((err && err.message) || 'Failed to build workshop scene.');
  throw err;
}

/* ============================== audio & weather ============================== */
const audio = createAudio();
const weather = createWeather({
  scene,
  hemiLight,
  moonLight: moonL,
  skyMat,
  auroras,
  snowMat,
  fog: scene.fog,
  moonMesh: moon,
  moonHalo,
  stars,
});

/* ============================== playback & overlay state ============================== */
let paused = false;
let speed = 1;
let volume = 0.6;
let hudHidden = false;
let overlayMode = false;
let recording = false;
let recorder = null;
let recChunks = [];
let recStream = null;
let ui = null;

try {
  const savedVol = parseFloat(window.localStorage?.getItem('voxelWorkshop.audio.volume') ?? '');
  if (Number.isFinite(savedVol)) volume = clamp(savedVol, 0, 1);
} catch {
  // Ignore storage errors.
}

try {
  const params = new URLSearchParams(window.location.search);
  if (params.get('mode') === 'overlay') overlayMode = true;
} catch {
  // Ignore invalid URL contexts.
}

/* ============================== tycoon state (persisted) ============================== */
const TYCOON_KEY = 'voxelWorkshop.tycoon.v1';
const UPGRADE_DEFS = [
  { id: 'conveyor', name: 'Conveyor Speed', baseCost: 100, maxLevel: 5 },
  { id: 'hopper', name: 'Hopper Rate', baseCost: 120, maxLevel: 5 },
  { id: 'paintWrap', name: 'Paint & Wrap', baseCost: 150, maxLevel: 5 },
  { id: 'sleigh', name: 'Sleigh Capacity', baseCost: 200, maxLevel: 5 },
];

const DEFAULT_TYCOON = () => ({
  enabled: false,
  coins: 150,
  level: 1,
  quota: 25,
  quotaProgress: 0,
  extraElves: 0,
  upgrades: {
    conveyor: 1,
    hopper: 1,
    paintWrap: 1,
    sleigh: 1,
  },
});

function loadTycoon() {
  const base = DEFAULT_TYCOON();
  try {
    const raw = window.localStorage?.getItem(TYCOON_KEY);
    if (!raw) return base;
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object') return base;
    base.enabled = Boolean(data.enabled);
    base.coins = Number.isFinite(data.coins) ? Math.max(0, Math.floor(data.coins)) : base.coins;
    base.level = Number.isFinite(data.level) ? Math.max(1, Math.floor(data.level)) : base.level;
    base.quota = Number.isFinite(data.quota) ? Math.max(10, Math.floor(data.quota)) : base.quota;
    base.quotaProgress = Number.isFinite(data.quotaProgress) ? Math.max(0, Math.floor(data.quotaProgress)) : 0;
    base.extraElves = Number.isFinite(data.extraElves) ? clamp(Math.floor(data.extraElves), 0, 12) : 0;
    if (data.upgrades && typeof data.upgrades === 'object') {
      for (const def of UPGRADE_DEFS) {
        const v = Number(data.upgrades[def.id]);
        if (Number.isFinite(v)) base.upgrades[def.id] = clamp(Math.floor(v), 1, def.maxLevel);
      }
    }
  } catch {
    // Ignore storage errors (private mode, quotas, etc.).
  }
  return base;
}

const tycoon = loadTycoon();

function saveTycoon() {
  try {
    window.localStorage?.setItem(TYCOON_KEY, JSON.stringify(tycoon));
  } catch {
    // Ignore storage errors.
  }
}

function getUpgradeCost(def, level) {
  return Math.round(def.baseCost * Math.pow(1.65, Math.max(0, level - 1)));
}

function getUpgradeList() {
  return UPGRADE_DEFS.map((def) => {
    const level = tycoon.upgrades[def.id] || 1;
    const maxed = level >= def.maxLevel;
    return {
      id: def.id,
      name: def.name,
      level,
      maxLevel: def.maxLevel,
      maxed,
      cost: maxed ? null : getUpgradeCost(def, level),
    };
  });
}

function applyTycoonEffects() {
  if (!tycoon.enabled) {
    setConveyorMultiplier(1);
    setHopperRateMultiplier(1);
    setFinishMultiplier(1);
    setSpeedMultiplier(1);
    setCap(CAP);
    setSleighCap(CAP);
    return;
  }
  const convLv = tycoon.upgrades.conveyor || 1;
  const hopLv = tycoon.upgrades.hopper || 1;
  const wrapLv = tycoon.upgrades.paintWrap || 1;
  const sleighLv = tycoon.upgrades.sleigh || 1;
  const convMult = 1 + (convLv - 1) * 0.22;
  const hopMult = 1 + (hopLv - 1) * 0.25;
  const wrapMult = 1 + (wrapLv - 1) * 0.25;
  const cap = CAP + (sleighLv - 1) * 6;
  setConveyorMultiplier(convMult);
  setHopperRateMultiplier(hopMult);
  setFinishMultiplier(wrapMult);
  setSpeedMultiplier(Math.max(convMult, wrapMult));
  setCap(cap);
  setSleighCap(cap);
}

for (let i = 0; i < tycoon.extraElves; i++) addExtraElf();
applyTycoonEffects();

function awardCoins(amount) {
  if (!tycoon.enabled || amount <= 0) return;
  tycoon.coins += Math.floor(amount);
  saveTycoon();
}

function advanceQuota(amount = 1) {
  if (!tycoon.enabled) return;
  tycoon.quotaProgress += amount;
  if (tycoon.quotaProgress >= tycoon.quota) {
    tycoon.quotaProgress -= tycoon.quota;
    tycoon.level += 1;
    tycoon.quota = Math.round(tycoon.quota * 1.35 + 5);
    const bonus = 75 + tycoon.level * 25;
    tycoon.coins += bonus;
    audio.trigger('upgrade');
    ui?.showToast(`Level ${tycoon.level}! +${bonus} bonus coins`, 'success');
  }
  saveTycoon();
}

/* ============================== simulation events -> audio + tycoon ============================== */
function onSimEvent(event, opts) {
  audio.trigger(event, opts);
  if (event === 'made') {
    awardCoins(4 + ((tycoon.upgrades.paintWrap || 1) - 1));
  } else if (event === 'sack') {
    awardCoins(10 + ((tycoon.upgrades.paintWrap || 1) - 1) * 2);
    advanceQuota(1);
  } else if (event === 'wish') {
    awardCoins(12);
  } else if (event === 'jamFixed') {
    awardCoins(35);
    if (tycoon.enabled) audio.trigger('coin');
  } else if (event === 'sleighTakeoff') {
    awardCoins(25);
  }
}

/* ============================== countdown ============================== */
function countdown(now = new Date()) {
  const y = now.getFullYear();
  const xmasEve = new Date(y, 11, 24, 0, 0, 0);
  const xmasDay = new Date(y, 11, 25, 0, 0, 0);
  const boxingDay = new Date(y, 11, 26, 0, 0, 0);
  if (now >= xmasEve && now < xmasDay) return 'TONIGHT!';
  if (now >= xmasDay && now < boxingDay) return 'MERRY XMAS!';
  const tgt = now < xmasEve ? xmasEve : new Date(y + 1, 11, 24, 0, 0, 0);
  const diff = tgt - now;
  const d = Math.floor(diff / 864e5);
  const h = Math.floor(diff / 36e5) % 24;
  const m = Math.floor(diff / 6e4) % 60;
  const s = Math.floor(diff / 1e3) % 60;
  const p = (v) => String(v).padStart(2, '0');
  return `${d}d ${p(h)}:${p(m)}:${p(s)}`;
}

/* ============================== capture & recording ============================== */
function stampName(prefix, ext) {
  const d = new Date();
  const p = (v) => String(v).padStart(2, '0');
  return `${prefix}-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.${ext}`;
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function captureScreenshot() {
  const prevDpr = renderer.getPixelRatio();
  const w = Math.max(1, window.innerWidth);
  const h = Math.max(1, window.innerHeight);
  const maxDim = Math.max(1, renderer.capabilities?.maxTextureSize || 4096);
  const safeDpr = Math.max(prevDpr, Math.min(3840 / w, 2160 / h, maxDim / w, maxDim / h));

  try {
    renderer.setPixelRatio(safeDpr);
    renderer.setSize(w, h, false);
    const sc = getParticleScale();
    P.mat.uniforms.uScale.value =
      PA.mat.uniforms.uScale.value =
      glowMat.uniforms.uScale.value =
      snowMat.uniforms.uScale.value =
        sc;
    renderer.render(scene, camera);

    const filename = stampName('santas-workshop', 'png');
    return new Promise((resolve, reject) => {
      if (typeof renderer.domElement.toBlob === 'function') {
        renderer.domElement.toBlob(
          (blob) => {
            if (!blob) return reject(new Error('PNG export returned empty blob'));
            downloadBlob(blob, filename);
            resolve(filename);
          },
          'image/png',
        );
      } else {
        const dataUrl = renderer.domElement.toDataURL('image/png');
        const a = document.createElement('a');
        a.href = dataUrl;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        resolve(filename);
      }
    });
  } finally {
    renderer.setPixelRatio(prevDpr);
    resize();
    const sc = getParticleScale();
    P.mat.uniforms.uScale.value =
      PA.mat.uniforms.uScale.value =
      glowMat.uniforms.uScale.value =
      snowMat.uniforms.uScale.value =
        sc;
    renderer.render(scene, camera);
  }
}

function getElfCost() {
  return 140 + tycoon.extraElves * 55;
}

function startRecording() {
  if (recording) return false;
  if (typeof renderer.domElement.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
    ui?.showToast('Video recording is not supported in this browser', 'error');
    return false;
  }
  const candidates = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  const mimeType = candidates.find((m) => MediaRecorder.isTypeSupported?.(m)) || '';
  try {
    recStream = renderer.domElement.captureStream(30);
    recChunks = [];
    recorder = mimeType ? new MediaRecorder(recStream, { mimeType }) : new MediaRecorder(recStream);
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) recChunks.push(ev.data);
    };
    recorder.onstop = () => {
      const blob = new Blob(recChunks, { type: mimeType || 'video/webm' });
      if (blob.size > 0) downloadBlob(blob, stampName('santas-workshop-clip', 'webm'));
      recChunks = [];
      if (recStream) {
        recStream.getTracks().forEach((tr) => tr.stop());
        recStream = null;
      }
      recorder = null;
      recording = false;
    };
    recorder.start(250);
    recording = true;
    return true;
  } catch (err) {
    console.warn('[capture] startRecording failed:', err);
    recording = false;
    recorder = null;
    ui?.showToast('Could not start clip recording', 'error');
    return false;
  }
}

function stopRecording() {
  if (!recording || !recorder) return false;
  try {
    if (recorder.state !== 'inactive') {
      recorder.stop();
      return true;
    }
    return false;
  } catch {
    recording = false;
    recorder = null;
    return false;
  }
}

/* ============================== raycast click-to-fix beacon ============================== */
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();

function hitBeacon(clientX, clientY) {
  if (!isJamActive() || !BEACON.visible) return false;
  const rect = renderer.domElement.getBoundingClientRect();
  if (!rect.width || !rect.height) return false;
  pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObject(BEACON, true);
  return hits.some((h) => {
    let obj = h.object;
    while (obj) {
      if (obj.userData?.clickable === 'jamBeacon') return true;
      obj = obj.parent;
    }
    return false;
  });
}

renderer.domElement.addEventListener('pointermove', (e) => {
  if (!isJamActive()) {
    if (renderer.domElement.style.cursor) renderer.domElement.style.cursor = '';
    return;
  }
  renderer.domElement.style.cursor = hitBeacon(e.clientX, e.clientY) ? 'pointer' : '';
});

renderer.domElement.addEventListener('pointerdown', (e) => {
  audio.unlock();
  if (e.target !== renderer.domElement) return;
  if (hitBeacon(e.clientX, e.clientY)) {
    if (fixActiveJam()) {
      renderer.domElement.style.cursor = '';
      ui?.showToast(tycoon.enabled ? 'Jam cleared! +35 coins' : 'Jam cleared!', 'success');
    }
  }
});

window.addEventListener(
  'keydown',
  () => {
    audio.unlock();
  },
  { passive: true },
);

/* ============================== UI wiring ============================== */
const uiApi = {
  getState() {
    return {
      made: getMade(),
      loaded: getLoaded(),
      countdown: countdown(),
      paused,
      speed,
      cameraMode: getCameraMode(),
      shotName: getCurrentShotName(),
      shotList: getShotList(),
      weather: weather.getMode(),
      weatherAuto: weather.getAutoCycle(),
      timeOfDay: weather.getTimeOfDay(),
      muted: audio.isMuted(),
      volume: audio.getVolume ? audio.getVolume() : volume,
      hudHidden,
      overlay: overlayMode,
      tycoon: tycoon.enabled,
      coins: tycoon.coins,
      quota: tycoon.quota,
      quotaLeft: Math.max(0, tycoon.quota - tycoon.quotaProgress),
      level: tycoon.level,
      upgrades: getUpgradeList(),
      elfCount: getElfCount(),
      elfCost: getElfCost(),
      jamActive: isJamActive(),
      paintActive: isPaintActive(),
      sleighState: getSleighState(),
      recording,
    };
  },
  setPaused(p) {
    paused = Boolean(p);
  },
  setSpeed(s) {
    const v = Number(s);
    if (Number.isFinite(v) && v > 0) speed = clamp(v, 0.25, 4);
  },
  setCameraMode(mode) {
    setCameraMode(mode);
  },
  setShot(name) {
    setShotByName(name);
  },
  resetOrbit() {
    resetOrbit();
  },
  setWeather(mode) {
    weather.setMode(mode);
  },
  setWeatherAuto(on) {
    weather.setAutoCycle(Boolean(on));
  },
  setTimeOfDay(u) {
    weather.setTimeOfDay(u);
  },
  setMuted(m) {
    audio.unlock();
    audio.setMuted(Boolean(m));
  },
  setVolume(v) {
    const num = Number(v);
    if (Number.isFinite(num)) volume = clamp(num, 0, 1);
    audio.unlock();
    audio.setVolume(volume);
  },
  triggerJam() {
    audio.unlock();
    return triggerJamNow();
  },
  triggerPaint() {
    audio.unlock();
    return triggerPaintNow();
  },
  fixJam() {
    audio.unlock();
    return fixActiveJam();
  },
  launchSleigh() {
    audio.unlock();
    return triggerLaunch();
  },
  whistleTrain() {
    audio.unlock();
    return triggerWhistle();
  },
  spawnWish(name, color) {
    audio.unlock();
    spawnWish(name, color);
  },
  setHudHidden(h) {
    hudHidden = Boolean(h);
  },
  setTycoonMode(on) {
    tycoon.enabled = Boolean(on);
    applyTycoonEffects();
    saveTycoon();
  },
  upgradeStation(id) {
    if (!tycoon.enabled) return false;
    const norm = id === 'finish' || id === 'paint' ? 'paintWrap' : id;
    const def = UPGRADE_DEFS.find((d) => d.id === norm);
    if (!def) return false;
    const level = tycoon.upgrades[def.id] || 1;
    if (level >= def.maxLevel) return false;
    const cost = getUpgradeCost(def, level);
    if (tycoon.coins < cost) {
      ui?.showToast(`Need ${cost} coins for ${def.name}`, 'warn');
      return false;
    }
    tycoon.coins -= cost;
    tycoon.upgrades[def.id] = level + 1;
    applyTycoonEffects();
    saveTycoon();
    audio.trigger('upgrade');
    ui?.showToast(`${def.name} upgraded to Lv.${level + 1}!`, 'success');
    return true;
  },
  buyElf() {
    if (!tycoon.enabled) return false;
    const cost = getElfCost();
    if (tycoon.coins < cost) {
      ui?.showToast(`Need ${cost} coins to hire an elf`, 'warn');
      return false;
    }
    const added = addExtraElf();
    if (!added) {
      ui?.showToast('Workshop floor is at max extra elf capacity', 'info');
      return false;
    }
    tycoon.coins -= cost;
    tycoon.extraElves += 1;
    saveTycoon();
    audio.trigger('coin');
    ui?.showToast(`Hired elf! (${getElfCount()} on floor)`, 'success');
    return true;
  },
  captureScreenshot,
  startRecording,
  stopRecording,
};

ui = createUI(uiApi);
if (overlayMode) ui.setOverlay(true);

/* ============================== simulation loop ============================== */
const _trainPos = V(0, 0, 0);

function simulate(t, dt) {
  for (const u of updaters) u(t, dt);
  updateIncidents(dt, t);
  updateItems(dt, t);
  updateFallers(dt);
  updateChain(dt);
  updateChainElves();
  for (const e of ELVES) e.update(t, dt);
  updateCycle(dt, t);
  updateTrain(dt, t);
  getTrainPosition(_trainPos);
  updateWorld(t, dt, _trainPos);
  for (const s of smokers) {
    s.acc += dt * s.rate;
    while (s.acc > 1) {
      s.acc -= 1;
      P.emit(
        s.x + rnd(-0.3, 0.3),
        s.y,
        s.z + rnd(-0.3, 0.3),
        0.9 + rnd(0.5),
        1.5 + rnd(0.5),
        rnd(-0.2, 0.2),
        5 + rnd(2),
        0.8,
        3.4,
        0xc4cedd,
        -0.05,
        0.42,
      );
    }
  }
}

addEventListener('resize', resize);
resize();

let last = performance.now();
let simT = 0;
let wallT = 0;
let frame = 0;

// Warm-up so the first frame is already busy (before wiring live audio/tycoon event handlers).
for (let i = 0; i < 40; i++) {
  simT += 0.05;
  simulate(simT, 0.05);
  P.update(0.05);
  PA.update(0.05);
}

setProdEventHandler(onSimEvent);
setSleighEventHandler(onSimEvent);
setTrainEventHandler(onSimEvent);
setIncEventHandler(onSimEvent);

// Register service worker only over HTTP(S).
if ('serviceWorker' in navigator && (location.protocol === 'http:' || location.protocol === 'https:')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

let fatalError = false;

function loop(now) {
  if (fatalError) return;
  try {
    if (!isContextLost()) {
      const wallDt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      wallT += wallDt;
      frame++;

      const simDt = paused ? 0 : wallDt * speed;
      if (simDt > 0) {
        simT += simDt;
        simulate(simT, simDt);
        P.update(simDt);
        PA.update(simDt);
      }

      weather.update(wallT, wallDt);
      const lampScale = weather.getLampIntensityScale();
      for (const pl of pointLights) {
        if (pl.light === fireLight) {
          // Preserve fireplace flicker computed during simulate() without compounding across paused frames.
          const flick = 105 + Math.sin(simT * 13) * 20 + Math.sin(simT * 5.3) * 15;
          pl.light.intensity = flick * lampScale;
        } else {
          pl.light.intensity = pl.baseIntensity * lampScale;
        }
      }

      updateCamera(wallDt, wallT);
      sky.position.copy(camera.position);

      const sc = getParticleScale();
      P.mat.uniforms.uScale.value =
        PA.mat.uniforms.uScale.value =
        glowMat.uniforms.uScale.value =
        snowMat.uniforms.uScale.value =
          sc;
      updateSnow(simT, simDt, camera.position);

      getTrainPosition(_trainPos);
      const trainDist = camera.position.distanceTo(_trainPos);
      audio.update(wallDt, {
        paused,
        speed,
        weather: weather.getMode(),
        jamActive: isJamActive(),
        paintActive: isPaintActive(),
        trainDist,
      });

      ui.update(wallDt);

      if (frame < 3 || frame % 2 === 0) renderer.shadowMap.needsUpdate = true;
      renderFrame(false);
    }
    requestAnimationFrame(loop);
  } catch (err) {
    fatalError = true;
    console.error('[loop] Fatal render/simulation error:', err);
    showErrorOverlay((err && err.message) || 'Simulation encountered a runtime error.');
  }
}

requestAnimationFrame(loop);
