/**
 * Zero-dependency weather & day/twilight/night/blizzard lighting controller.
 *
 * Exports:
 *  - WEATHER_MODES: ['night', 'twilight', 'day', 'blizzard']
 *  - SKY_UNIFORMS_PATCH: optional sky shader patch exposing uHor, uMid, uTop, uAurora
 *  - createWeather(targets): smooth interpolated controller
 */

export const WEATHER_MODES = ['night', 'twilight', 'day', 'blizzard'];

const DEFAULT_CYCLE_DURATION = 180; // seconds for full night -> twilight -> day -> blizzard -> night loop
const DEFAULT_SMOOTH_RATE = 2.6;    // exponential smoothing rate (1/s)

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (t) => {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
};

function srgbToLinear(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function hexToLin(hex) {
  return [
    srgbToLinear(((hex >> 16) & 255) / 255),
    srgbToLinear(((hex >> 8) & 255) / 255),
    srgbToLinear((hex & 255) / 255),
  ];
}

function lerpVec3(out, a, b, t) {
  out[0] = a[0] + (b[0] - a[0]) * t;
  out[1] = a[1] + (b[1] - a[1]) * t;
  out[2] = a[2] + (b[2] - a[2]) * t;
  return out;
}

function copyVec3(out, src) {
  out[0] = src[0];
  out[1] = src[1];
  out[2] = src[2];
  return out;
}

function setColorLike(target, rgb) {
  if (!target) return;
  if (typeof target.setRGB === 'function') {
    target.setRGB(rgb[0], rgb[1], rgb[2]);
  } else if (typeof target.set === 'function' && 'x' in target && 'y' in target && 'z' in target) {
    target.set(rgb[0], rgb[1], rgb[2]);
  } else if ('r' in target && 'g' in target && 'b' in target) {
    target.r = rgb[0];
    target.g = rgb[1];
    target.b = rgb[2];
  } else if (Array.isArray(target) || ArrayBuffer.isView(target)) {
    target[0] = rgb[0];
    target[1] = rgb[1];
    target[2] = rgb[2];
  }
}

function readColorLike(src) {
  if (!src) return null;
  if (typeof src.r === 'number' && typeof src.g === 'number' && typeof src.b === 'number') {
    return [src.r, src.g, src.b];
  }
  if (typeof src.x === 'number' && typeof src.y === 'number' && typeof src.z === 'number') {
    return [src.x, src.y, src.z];
  }
  if ((Array.isArray(src) || ArrayBuffer.isView(src)) && src.length >= 3) {
    return [src[0], src[1], src[2]];
  }
  return null;
}

function setVecLike(target, x, y, z) {
  if (!target) return;
  if (typeof target.set === 'function') {
    target.set(x, y, z);
  } else if ('x' in target && 'y' in target) {
    target.x = x;
    target.y = y;
    if ('z' in target) target.z = z;
  } else if (Array.isArray(target) || ArrayBuffer.isView(target)) {
    target[0] = x;
    if (target.length === 2) {
      target[1] = z;
    } else if (target.length >= 3) {
      target[1] = y;
      target[2] = z;
    }
  }
}

/**
 * Optional drop-in shader patch for the sky dome ShaderMaterial.
 * Keeps exact original night horizon/mid/top/aurora values as defaults.
 */
export const SKY_UNIFORMS_PATCH = {
  defaults: {
    uHor: [0.024, 0.062, 0.125],
    uMid: [0.007, 0.022, 0.065],
    uTop: [0.002, 0.005, 0.026],
    uAurora: 1.0,
  },
  createUniforms(ColorCtor) {
    const mk = (rgb) => {
      if (typeof ColorCtor === 'function') {
        const c = new ColorCtor();
        if (typeof c.setRGB === 'function') c.setRGB(rgb[0], rgb[1], rgb[2]);
        else {
          c.r = rgb[0];
          c.g = rgb[1];
          c.b = rgb[2];
        }
        return c;
      }
      return { r: rgb[0], g: rgb[1], b: rgb[2] };
    };
    const d = this.defaults;
    return {
      uHor: { value: mk(d.uHor) },
      uMid: { value: mk(d.uMid) },
      uTop: { value: mk(d.uTop) },
      uAurora: { value: d.uAurora },
    };
  },
  vertexShader: `varying vec3 vP;void main(){vP=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader: `varying vec3 vP;
uniform vec3 uHor;
uniform vec3 uMid;
uniform vec3 uTop;
uniform float uAurora;
void main(){
  float h=clamp(vP.y,0.,1.);
  vec3 c=mix(uHor,uMid,smoothstep(0.0,0.22,h));
  c=mix(c,uTop,smoothstep(0.2,0.85,h));
  float n=smoothstep(-0.3,0.5,-vP.z)*(1.-h)*0.2;
  c+=vec3(0.02,0.26,0.2)*n*uAurora;
  gl_FragColor=vec4(c,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
};

/**
 * Weather presets in linear RGB space.
 * 'night' matches the original index.html workshop palette exactly.
 */
const PRESETS = {
  night: {
    background: hexToLin(0x050a18),
    fogColor: hexToLin(0x1a2f52),
    fogDensity: 0.003,
    hemiSky: hexToLin(0x78a4ff),
    hemiGround: hexToLin(0x1d2c48),
    hemiIntensity: 1.15,
    moonColor: hexToLin(0xaec6ff),
    moonIntensity: 1.7,
    moonPos: [-46, 82, 52],
    skyHor: [0.024, 0.062, 0.125],
    skyMid: [0.007, 0.022, 0.065],
    skyTop: [0.002, 0.005, 0.026],
    skyAurora: 1.0,
    auroraStrength: 1.0,
    auroraTint: [1.0, 1.0, 1.0],
    auroraTintMix: 0.0,
    starOpacity: 0.9,
    moonOpacity: 1.0,
    moonHaloOpacity: 1.0,
    snowSpeed: 1.0,
    snowSize: 1.0,
    snowDensity: 1.0,
    snowOpacity: 0.9,
    snowColor: hexToLin(0xedf5ff),
    wind: [-0.7, 0.0, 0.0],
    lampScale: 1.0,
    blizzardWeight: 0.0,
  },
  twilight: {
    background: hexToLin(0x281e48),
    fogColor: hexToLin(0x6b4664),
    fogDensity: 0.0034,
    hemiSky: hexToLin(0x9c7bb8),
    hemiGround: hexToLin(0x2e233b),
    hemiIntensity: 1.35,
    moonColor: hexToLin(0xffb48a),
    moonIntensity: 2.05,
    moonPos: [-68, 34, 44],
    skyHor: hexToLin(0xcf7257),
    skyMid: hexToLin(0x463268),
    skyTop: hexToLin(0x13163f),
    skyAurora: 1.25,
    auroraStrength: 1.35,
    auroraTint: [0.35, 1.0, 0.85],
    auroraTintMix: 0.15,
    starOpacity: 0.58,
    moonOpacity: 0.9,
    moonHaloOpacity: 0.78,
    snowSpeed: 0.95,
    snowSize: 1.0,
    snowDensity: 0.9,
    snowOpacity: 0.85,
    snowColor: hexToLin(0xffeef0),
    wind: [-0.95, 0.0, -0.15],
    lampScale: 0.95,
    blizzardWeight: 0.0,
  },
  day: {
    background: hexToLin(0x8ec2e2),
    fogColor: hexToLin(0xc6e2f2),
    fogDensity: 0.0022,
    hemiSky: hexToLin(0xdaf0ff),
    hemiGround: hexToLin(0x6b8aa8),
    hemiIntensity: 1.55,
    moonColor: hexToLin(0xfff1dc),
    moonIntensity: 2.15,
    moonPos: [52, 70, 44],
    skyHor: hexToLin(0xd4ecfa),
    skyMid: hexToLin(0x7bb7e0),
    skyTop: hexToLin(0x366ea8),
    skyAurora: 0.0,
    auroraStrength: 0.0,
    auroraTint: [1.0, 1.0, 1.0],
    auroraTintMix: 0.0,
    starOpacity: 0.0,
    moonOpacity: 0.14,
    moonHaloOpacity: 0.0,
    snowSpeed: 0.78,
    snowSize: 0.9,
    snowDensity: 0.65,
    snowOpacity: 0.62,
    snowColor: hexToLin(0xf8fcff),
    wind: [-0.38, 0.0, 0.08],
    lampScale: 0.58,
    blizzardWeight: 0.0,
  },
  blizzard: {
    background: hexToLin(0x2a3b4e),
    fogColor: hexToLin(0x36495c),
    fogDensity: 0.0088,
    hemiSky: hexToLin(0x7c97b0),
    hemiGround: hexToLin(0x22303e),
    hemiIntensity: 1.35,
    moonColor: hexToLin(0x9cb4c9),
    moonIntensity: 1.05,
    moonPos: [-42, 68, 48],
    skyHor: hexToLin(0x3e546a),
    skyMid: hexToLin(0x223346),
    skyTop: hexToLin(0x121d2b),
    skyAurora: 0.75,
    auroraStrength: 0.68,
    auroraTint: [0.22, 1.0, 0.48],
    auroraTintMix: 0.72,
    starOpacity: 0.12,
    moonOpacity: 0.28,
    moonHaloOpacity: 0.38,
    snowSpeed: 2.85,
    snowSize: 1.45,
    snowDensity: 1.85,
    snowOpacity: 1.0,
    snowColor: hexToLin(0xdbe8f5),
    wind: [-6.8, 0.0, 2.2],
    lampScale: 1.28,
    blizzardWeight: 1.0,
  },
};

const VEC_KEYS = [
  'background',
  'fogColor',
  'hemiSky',
  'hemiGround',
  'moonColor',
  'moonPos',
  'skyHor',
  'skyMid',
  'skyTop',
  'auroraTint',
  'snowColor',
  'wind',
];

const NUM_KEYS = [
  'fogDensity',
  'hemiIntensity',
  'moonIntensity',
  'skyAurora',
  'auroraStrength',
  'auroraTintMix',
  'starOpacity',
  'moonOpacity',
  'moonHaloOpacity',
  'snowSpeed',
  'snowSize',
  'snowDensity',
  'snowOpacity',
  'lampScale',
  'blizzardWeight',
];

function clonePreset(p) {
  const out = {};
  for (const k of VEC_KEYS) out[k] = [p[k][0], p[k][1], p[k][2]];
  for (const k of NUM_KEYS) out[k] = p[k];
  return out;
}

function blendPresets(out, a, b, t) {
  for (const k of VEC_KEYS) lerpVec3(out[k], a[k], b[k], t);
  for (const k of NUM_KEYS) out[k] = lerp(a[k], b[k], t);
  return out;
}

function sampleCycle(out, u) {
  const wrapped = ((u % 1) + 1) % 1;
  const scaled = wrapped * WEATHER_MODES.length;
  const i0 = Math.floor(scaled) % WEATHER_MODES.length;
  const i1 = (i0 + 1) % WEATHER_MODES.length;
  const localT = sstep(scaled - Math.floor(scaled));
  return blendPresets(out, PRESETS[WEATHER_MODES[i0]], PRESETS[WEATHER_MODES[i1]], localT);
}

function nearestMode(u) {
  const wrapped = ((u % 1) + 1) % 1;
  return WEATHER_MODES[Math.round(wrapped * WEATHER_MODES.length) % WEATHER_MODES.length];
}

export function createWeather(opts = {}) {
  const {
    scene,
    hemiLight,
    moonLight,
    skyMat,
    auroras,
    snowMat,
    fog,
    moonMesh,
    moonHalo,
    stars,
    initialMode = 'night',
    cycleDuration = DEFAULT_CYCLE_DURATION,
    smoothRate = DEFAULT_SMOOTH_RATE,
  } = opts;

  const startMode = PRESETS[initialMode] ? initialMode : 'night';
  let mode = startMode;
  let timeOfDay = WEATHER_MODES.indexOf(startMode) / WEATHER_MODES.length;
  let autoCycle = false;
  let useTimeCycle = false;

  const state = clonePreset(PRESETS[startMode]);
  const target = clonePreset(PRESETS[startMode]);

  const auroraBaseColors = new WeakMap();
  const skyAuroraBase = [0.02, 0.26, 0.2];
  const scratchTint = [0, 0, 0];

  // Live dynamic outputs (updated each frame with storm gusts & veil flicker)
  const windOut = { x: state.wind[0], y: state.wind[1], z: state.wind[2] };
  let liveSnowMult = state.snowSpeed;
  let liveSnowSize = state.snowSize;
  let liveAuroraStrength = state.auroraStrength;
  let liveSkyAurora = state.skyAurora;
  let lastT = 0;

  function applyAuroraMaterial(entry, effStrength) {
    if (!entry) return;
    const isMesh = !entry.isMaterial && entry.material;
    const mat = isMesh ? entry.material : entry;
    const visObj = isMesh ? entry : entry;
    if (visObj && 'visible' in visObj) {
      visObj.visible = effStrength > 0.008;
    }
    const u = mat && mat.uniforms;
    if (!u) return;

    let base = auroraBaseColors.get(mat);
    if (!base) {
      base = {
        uA: u.uA ? readColorLike(u.uA.value) : null,
        uB: u.uB ? readColorLike(u.uB.value) : null,
      };
      auroraBaseColors.set(mat, base);
    }

    const hasStrengthUniform = Boolean(u.uStrength || u.uOpacity || u.uAlpha);
    if (u.uStrength) u.uStrength.value = effStrength;
    else if (u.uOpacity) u.uOpacity.value = effStrength;
    else if (u.uAlpha) u.uAlpha.value = effStrength;

    const colorScale = hasStrengthUniform ? 1.0 : effStrength;
    const mixAmt = state.auroraTintMix;
    const tint = state.auroraTint;

    if (u.uA && base.uA) {
      const luma = base.uA[0] * 0.2126 + base.uA[1] * 0.7152 + base.uA[2] * 0.0722;
      const scale = Math.max(luma * 1.15, 0.25);
      scratchTint[0] = lerp(base.uA[0], tint[0] * scale, mixAmt) * colorScale;
      scratchTint[1] = lerp(base.uA[1], tint[1] * scale, mixAmt) * colorScale;
      scratchTint[2] = lerp(base.uA[2], tint[2] * scale, mixAmt) * colorScale;
      setColorLike(u.uA.value, scratchTint);
    }
    if (u.uB && base.uB) {
      const luma = base.uB[0] * 0.2126 + base.uB[1] * 0.7152 + base.uB[2] * 0.0722;
      const scale = Math.max(luma * 1.15, 0.25);
      scratchTint[0] = lerp(base.uB[0], tint[0] * scale, mixAmt) * colorScale;
      scratchTint[1] = lerp(base.uB[1], tint[1] * scale, mixAmt) * colorScale;
      scratchTint[2] = lerp(base.uB[2], tint[2] * scale, mixAmt) * colorScale;
      setColorLike(u.uB.value, scratchTint);
    }
  }

  function applyToScene(t) {
    const bz = state.blizzardWeight;
    const gust =
      1 +
      bz *
        (0.28 * Math.sin(t * 0.95) +
          0.16 * Math.sin(t * 2.3 + 1.1) +
          0.08 * Math.sin(t * 4.7 + 0.4));
    const snowPulse = 1 + bz * (0.22 * Math.sin(t * 1.1 + 0.5) + 0.1 * Math.sin(t * 2.9));
    const veilFlicker =
      1 +
      bz *
        (0.34 * Math.sin(t * 1.9) +
          0.22 * Math.sin(t * 4.3 + 1.7) +
          0.1 * Math.sin(t * 7.1 + 0.6));

    windOut.x = state.wind[0] * gust;
    windOut.y = state.wind[1] * gust;
    windOut.z = state.wind[2] * gust;
    liveSnowMult = Math.max(0.1, state.snowSpeed * snowPulse);
    liveSnowSize = Math.max(0.3, state.snowSize * (1 + bz * 0.09 * Math.sin(t * 1.7 + 0.3)));
    liveAuroraStrength = clamp(state.auroraStrength * veilFlicker, 0, 2.0);
    liveSkyAurora = clamp(state.skyAurora * veilFlicker, 0, 2.0);

    // Sky dome uniforms (if patched) + scene background fallback
    const su = skyMat && skyMat.uniforms;
    const hasSkyUniforms = Boolean(su && (su.uHor || su.uMid || su.uTop));
    if (hasSkyUniforms) {
      if (su.uHor) setColorLike(su.uHor.value, state.skyHor);
      if (su.uMid) setColorLike(su.uMid.value, state.skyMid);
      if (su.uTop) setColorLike(su.uTop.value, state.skyTop);
      if (su.uAurora) {
        if (typeof su.uAurora.value === 'number') {
          su.uAurora.value = liveSkyAurora;
        } else {
          scratchTint[0] = lerp(skyAuroraBase[0], state.auroraTint[0] * 0.25, state.auroraTintMix) * liveSkyAurora;
          scratchTint[1] = lerp(skyAuroraBase[1], state.auroraTint[1] * 0.25, state.auroraTintMix) * liveSkyAurora;
          scratchTint[2] = lerp(skyAuroraBase[2], state.auroraTint[2] * 0.25, state.auroraTintMix) * liveSkyAurora;
          setColorLike(su.uAurora.value, scratchTint);
        }
      }
    }
    if (scene && scene.background) {
      if (hasSkyUniforms) {
        setColorLike(scene.background, state.background);
      } else {
        // Fallback blend when skyMat uniforms are absent
        lerpVec3(scratchTint, state.skyMid, state.background, 0.4);
        setColorLike(scene.background, scratchTint);
      }
    }

    // Fog (supports FogExp2 and linear Fog gracefully)
    const activeFog = fog || (scene && scene.fog);
    if (activeFog) {
      if (activeFog.color) setColorLike(activeFog.color, state.fogColor);
      if ('density' in activeFog) {
        activeFog.density = state.fogDensity;
      } else if ('near' in activeFog && 'far' in activeFog) {
        const scale = 0.003 / Math.max(state.fogDensity, 0.0005);
        activeFog.near = 25 * scale;
        activeFog.far = 360 * scale;
      }
    }

    // Hemisphere fill light
    if (hemiLight) {
      if (hemiLight.color) setColorLike(hemiLight.color, state.hemiSky);
      if (hemiLight.groundColor) setColorLike(hemiLight.groundColor, state.hemiGround);
      if ('intensity' in hemiLight) hemiLight.intensity = state.hemiIntensity;
    }

    // Directional key light (moon / low Arctic winter sun)
    if (moonLight) {
      if (moonLight.color) setColorLike(moonLight.color, state.moonColor);
      if ('intensity' in moonLight) moonLight.intensity = state.moonIntensity;
      if (moonLight.position) {
        setVecLike(moonLight.position, state.moonPos[0], state.moonPos[1], state.moonPos[2]);
      }
    }

    // Aurora curtains
    if (Array.isArray(auroras)) {
      for (let i = 0; i < auroras.length; i++) {
        applyAuroraMaterial(auroras[i], liveAuroraStrength);
      }
    } else if (auroras) {
      applyAuroraMaterial(auroras, liveAuroraStrength);
    }

    // Stars
    if (stars) {
      if ('visible' in stars) stars.visible = state.starOpacity > 0.01;
      if (stars.material && 'opacity' in stars.material) {
        stars.material.opacity = state.starOpacity;
      }
    }

    // Pixel moon mesh
    if (moonMesh) {
      if ('visible' in moonMesh) moonMesh.visible = state.moonOpacity > 0.02;
      const mat = moonMesh.material;
      if (mat && 'opacity' in mat) {
        if (state.moonOpacity < 0.999 && mat.transparent === false) {
          mat.transparent = true;
          if ('depthWrite' in mat) mat.depthWrite = false;
          mat.needsUpdate = true;
        }
        mat.opacity = state.moonOpacity;
      }
    }

    // Moon halo
    if (moonHalo) {
      const mat = moonHalo.material;
      const hu = mat && mat.uniforms;
      if (hu && (hu.uOpacity || hu.uAlpha || hu.uStrength)) {
        if ('visible' in moonHalo) moonHalo.visible = state.moonHaloOpacity > 0.01;
        if (hu.uOpacity) hu.uOpacity.value = state.moonHaloOpacity;
        if (hu.uAlpha) hu.uAlpha.value = state.moonHaloOpacity;
        if (hu.uStrength) hu.uStrength.value = state.moonHaloOpacity;
      } else if ('visible' in moonHalo) {
        moonHalo.visible = state.moonHaloOpacity > 0.05;
      }
    }

    // Optional snow shader uniforms
    const snu = snowMat && snowMat.uniforms;
    if (snu) {
      if (snu.uWind) setVecLike(snu.uWind.value, windOut.x, windOut.y, windOut.z);
      if (snu.uSpeed) snu.uSpeed.value = liveSnowMult;
      if (snu.uSize) snu.uSize.value = liveSnowSize;
      if (snu.uDensity) snu.uDensity.value = state.snowDensity;
      if (snu.uOpacity) snu.uOpacity.value = state.snowOpacity;
      if (snu.uColor) setColorLike(snu.uColor.value, state.snowColor);
    }
  }

  function setMode(nextMode) {
    if (!PRESETS[nextMode]) return false;
    mode = nextMode;
    autoCycle = false;
    useTimeCycle = false;
    timeOfDay = WEATHER_MODES.indexOf(nextMode) / WEATHER_MODES.length;
    for (const k of VEC_KEYS) copyVec3(target[k], PRESETS[nextMode][k]);
    for (const k of NUM_KEYS) target[k] = PRESETS[nextMode][k];
    return true;
  }

  function setAutoCycle(on) {
    autoCycle = Boolean(on);
    if (autoCycle) {
      useTimeCycle = true;
      sampleCycle(target, timeOfDay);
    }
  }

  function setTimeOfDay(u) {
    const num = Number(u);
    if (!Number.isFinite(num)) return;
    timeOfDay = clamp(num, 0, 1);
    useTimeCycle = true;
    mode = nearestMode(timeOfDay);
    sampleCycle(target, timeOfDay);
  }

  function update(t = lastT, dt = 0) {
    if (Number.isFinite(t)) lastT = t;
    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.25) : 0;

    if (autoCycle && safeDt > 0) {
      const dur = Math.max(1, cycleDuration);
      timeOfDay = (timeOfDay + safeDt / dur) % 1;
      useTimeCycle = true;
      mode = nearestMode(timeOfDay);
      sampleCycle(target, timeOfDay);
    } else if (useTimeCycle) {
      sampleCycle(target, timeOfDay);
    }

    if (safeDt > 0) {
      const k = 1 - Math.exp(-safeDt * smoothRate);
      blendPresets(state, state, target, k);
    }

    applyToScene(lastT);
  }

  // Apply initial preset immediately so frame 0 matches night palette exactly.
  applyToScene(0);

  return {
    setMode,
    getMode: () => mode,
    getModes: () => WEATHER_MODES.slice(),
    setAutoCycle,
    getAutoCycle: () => autoCycle,
    setTimeOfDay,
    getTimeOfDay: () => timeOfDay,
    update,
    getSnowMultiplier: () => liveSnowMult,
    getWindVector: () => ({ x: windOut.x, y: windOut.y, z: windOut.z }),
    getAuroraStrength: () => liveAuroraStrength,
    getLampIntensityScale: () => state.lampScale,
    getStarOpacity: () => state.starOpacity,
  };
}
