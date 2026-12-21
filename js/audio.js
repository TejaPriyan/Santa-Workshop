// Procedural Web Audio soundscape & SFX engine for Voxel Santa's Workshop.
// Zero dependencies, lazy AudioContext initialization strictly inside unlock().

const STORAGE_MUTED = 'voxelWorkshop.audio.muted';
const STORAGE_VOLUME = 'voxelWorkshop.audio.volume';

const DEFAULT_VOLUME = 0.7;
const MAX_SFX_VOICES = 24;
const MASTER_CEILING = 0.92;
const NOISE_WHITE_SEC = 3.1;
const NOISE_PINK_SEC = 7.3;
const NOISE_BROWN_SEC = 11.3;

// Per-event cooldowns (seconds) to stop simultaneous belt stations from stacking/clipping.
const EVENT_COOLDOWNS = {
  hammer: 0.085,
  spray: 0.11,
  asm: 0.095,
  qa: 0.14,
  box: 0.09,
  wrap: 0.1,
  bow: 0.14,
  sack: 0.11,
  jam: 0.45,
  jamFixed: 0.3,
  paintSpill: 0.35,
  cleanDone: 0.25,
  sleighTakeoff: 0.8,
  sleighLand: 0.6,
  trainWhistle: 0.9,
  click: 0.035,
  upgrade: 0.18,
  coin: 0.065,
  wish: 0.4,
};

// High-priority cues bypass the ambient SFX voice cap (still respect own cooldown).
const PRIORITY_EVENTS = new Set([
  'jam',
  'jamFixed',
  'paintSpill',
  'cleanDone',
  'sleighTakeoff',
  'sleighLand',
  'trainWhistle',
  'click',
  'upgrade',
  'coin',
  'wish',
]);

// Approximate duration (seconds) for logical cue concurrency tracking.
const EVENT_DURATIONS = {
  hammer: 0.1,
  spray: 0.18,
  asm: 0.08,
  qa: 0.22,
  box: 0.12,
  wrap: 0.17,
  bow: 0.56,
  sack: 0.2,
  jam: 0.5,
  jamFixed: 0.65,
  paintSpill: 0.35,
  cleanDone: 0.72,
  sleighTakeoff: 1.9,
  sleighLand: 0.85,
  trainWhistle: 1.75,
  click: 0.05,
  upgrade: 0.9,
  coin: 0.42,
  wish: 1.4,
};

// Sparse, cozy holiday-inspired music-box phrases (MIDI note numbers; null = rest).
// Two alternating 32-step phrases in warm F major / D minor register (never shrill).
const MELODY_PHRASES = [
  [
    // Bar 1 (Fmaj7)
    72, null, 69, null, 65, null, 72, null,
    // Bar 2 (Dm9)
    74, null, 69, null, 62, null, 76, null,
    // Bar 3 (Bbmaj7)
    77, null, 74, null, 70, null, 74, null,
    // Bar 4 (C9 -> F)
    72, null, 67, null, 69, null, null, null,
  ],
  [
    // Bar 1 (F)
    69, null, 72, null, 77, null, 76, null,
    // Bar 2 (Dm)
    74, null, null, 72, 69, null, null, null,
    // Bar 3 (Gm7)
    70, null, 74, null, 79, null, 77, null,
    // Bar 4 (C7 -> F)
    76, null, 72, null, 65, null, null, null,
  ],
];

// Gentle companion bass/arpeggio notes (one octave+ lower, softer).
const BASS_PHRASES = [
  [
    53, null, null, null, 60, null, null, null,
    50, null, null, null, 57, null, null, null,
    46, null, null, null, 58, null, null, null,
    48, null, null, null, 53, null, null, null,
  ],
  [
    53, null, null, null, 57, null, null, null,
    50, null, null, null, 57, null, null, null,
    55, null, null, null, 58, null, null, null,
    48, null, null, null, 53, null, null, null,
  ],
];

// Weather target parameters (smoothly interpolated in update).
const WEATHER_TARGETS = {
  night:    { windGain: 0.046, lowCut: 185, bandFreq: 420, bandQ: 2.1, hissGain: 0.004, sway: 110 },
  twilight: { windGain: 0.038, lowCut: 165, bandFreq: 380, bandQ: 1.9, hissGain: 0.003, sway: 85 },
  day:      { windGain: 0.030, lowCut: 145, bandFreq: 330, bandQ: 1.6, hissGain: 0.002, sway: 65 },
  blizzard: { windGain: 0.255, lowCut: 470, bandFreq: 860, bandQ: 3.1, hissGain: 0.068, sway: 320 },
};

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function finiteOr(v, fallback) {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function midiToHz(m) {
  return 440 * Math.pow(2, (m - 69) / 12);
}

function readStorage(key, fallback) {
  try {
    if (typeof localStorage === 'undefined' || !localStorage) return fallback;
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : raw;
  } catch {
    return fallback;
  }
}

function writeStorage(key, value) {
  try {
    if (typeof localStorage === 'undefined' || !localStorage) return;
    localStorage.setItem(key, String(value));
  } catch {
    // Ignore storage quota/sandbox errors.
  }
}

function makeSoftClipCurve(samples = 1025) {
  const curve = new Float32Array(samples);
  const k = 1.25;
  const norm = Math.tanh(k);
  for (let i = 0; i < samples; i++) {
    const x = (i / (samples - 1)) * 2 - 1;
    curve[i] = (Math.tanh(k * x) / norm) * MASTER_CEILING;
  }
  return curve;
}

function normalizeAndRemoveDC(data, targetPeak = 0.72) {
  let sum = 0;
  for (let i = 0; i < data.length; i++) sum += data[i];
  const mean = sum / Math.max(1, data.length);
  let peak = 0;
  for (let i = 0; i < data.length; i++) {
    const v = data[i] - mean;
    data[i] = v;
    const a = v < 0 ? -v : v;
    if (a > peak) peak = a;
  }
  if (peak > 1e-6) {
    const scale = targetPeak / peak;
    for (let i = 0; i < data.length; i++) data[i] *= scale;
  }
}

function createNoiseBuffers(ctx) {
  const sr = ctx.sampleRate;
  const makeBuf = (sec) => ctx.createBuffer(1, Math.max(1024, Math.floor(sr * sec)), sr);

  // White noise
  const white = makeBuf(NOISE_WHITE_SEC);
  const wd = white.getChannelData(0);
  for (let i = 0; i < wd.length; i++) wd[i] = Math.random() * 2 - 1;
  normalizeAndRemoveDC(wd, 0.72);

  // Pink noise (Paul Kellet 7-state filter)
  const pink = makeBuf(NOISE_PINK_SEC);
  const pd = pink.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < pd.length; i++) {
    const w = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + w * 0.0555179;
    b1 = 0.99332 * b1 + w * 0.0750759;
    b2 = 0.96900 * b2 + w * 0.1538520;
    b3 = 0.86650 * b3 + w * 0.3104856;
    b4 = 0.55000 * b4 + w * 0.5329522;
    b5 = -0.7616 * b5 - w * 0.0168980;
    pd[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362;
    b6 = w * 0.115926;
  }
  normalizeAndRemoveDC(pd, 0.72);

  // Brown noise (leaky integrator)
  const brown = makeBuf(NOISE_BROWN_SEC);
  const bd = brown.getChannelData(0);
  let last = 0;
  for (let i = 0; i < bd.length; i++) {
    const w = Math.random() * 2 - 1;
    last = (last + 0.024 * w) / 1.024;
    bd[i] = last;
  }
  normalizeAndRemoveDC(bd, 0.72);

  return { white, pink, brown };
}

function parsePos(pos) {
  if (!pos) return null;
  if (Array.isArray(pos) && pos.length >= 3) {
    const x = finiteOr(pos[0], NaN);
    const y = finiteOr(pos[1], NaN);
    const z = finiteOr(pos[2], NaN);
    if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) return { x, y, z };
  } else if (typeof pos === 'object') {
    const x = finiteOr(pos.x, NaN);
    const y = finiteOr(pos.y, NaN);
    const z = finiteOr(pos.z, NaN);
    if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) return { x, y, z };
  }
  return null;
}

export function createAudio() {
  const storedMuted = readStorage(STORAGE_MUTED, null);
  let muted = storedMuted === 'true' || storedMuted === '1';

  const storedVol = parseFloat(readStorage(STORAGE_VOLUME, ''));
  let volume = Number.isFinite(storedVol) ? clamp(storedVol, 0, 1) : DEFAULT_VOLUME;

  let ctx = null;
  let disposed = false;
  let unlocked = false;

  // Graph nodes
  let buses = null;       // { music, musicDuck, ambient, ambientDuck, sfx, sfxDuck, ui, shimmerIn }
  let masterGain = null;
  let glueComp = null;
  let makeupGain = null;
  let limiter = null;
  let softClip = null;
  let noises = null;
  let loopNodes = [];     // Looping ambient sources & nodes to clean up on dispose()

  // Continuous ambient control nodes
  let fireBedGain = null;
  let fireHissFilter = null;
  let windLowGain = null;
  let windLowFilter = null;
  let windBandGain = null;
  let windBandFilter = null;
  let windHissGain = null;
  let convHumGain = null;
  let convOscGain = null;
  let convOsc = null;

  // Continuous state & accumulators
  let clock = 0;
  let lastTriggerTime = new Map();
  let voiceEndTimes = [];
  let musicStep = 0;
  let musicPhrase = 0;
  let musicTimer = 0.6;
  let firePopTimer = 0.4;
  let fireSnapTimer = 2.6;
  let convTickTimer = 0.35;
  let trainChugTimer = 0.25;
  let trainBeat = 0;
  let lastCameraPos = null;
  let windState = { ...WEATHER_TARGETS.night };
  let duckRestoreAt = { music: 0, ambient: 0 };

  function getAudioCtor() {
    if (typeof window === 'undefined' || !window) return null;
    return window.AudioContext || window.webkitAudioContext || null;
  }

  function pruneVoices(now) {
    let write = 0;
    for (let i = 0; i < voiceEndTimes.length; i++) {
      if (voiceEndTimes[i] > now) voiceEndTimes[write++] = voiceEndTimes[i];
    }
    voiceEndTimes.length = write;
  }

  function canPlay(event, now) {
    if (!Object.prototype.hasOwnProperty.call(EVENT_COOLDOWNS, event)) return false;
    const cd = EVENT_COOLDOWNS[event];
    const prev = lastTriggerTime.get(event);
    if (prev !== undefined && now - prev < cd) return false;

    pruneVoices(now);
    if (!PRIORITY_EVENTS.has(event) && voiceEndTimes.length >= MAX_SFX_VOICES) {
      return false;
    }
    lastTriggerTime.set(event, now);
    registerVoice(now + (EVENT_DURATIONS[event] ?? 0.2));
    return true;
  }

  function registerVoice(endTime) {
    if (Number.isFinite(endTime)) voiceEndTimes.push(endTime);
  }

  function connectDest(node, dest, pan) {
    if (pan !== 0 && typeof ctx.createStereoPanner === 'function') {
      const p = ctx.createStereoPanner();
      p.pan.setValueAtTime(clamp(pan, -0.85, 0.85), ctx.currentTime);
      node.connect(p);
      p.connect(dest);
      return p;
    }
    node.connect(dest);
    return node;
  }

  function spatialize(opts) {
    const intensity = clamp(finiteOr(opts?.intensity, 1), 0.1, 2.0);
    const pitchMul = clamp(finiteOr(opts?.pitch, 1), 0.5, 2.0);
    let gain = clamp(intensity, 0.1, 1.45);
    let pan = clamp(finiteOr(opts?.pan, 0), -0.85, 0.85);
    let airCut = 18000;

    const pos = parsePos(opts?.pos);
    if (pos) {
      const ref = lastCameraPos || { x: 0, y: 2.5, z: 0 };
      const dx = pos.x - ref.x;
      const dy = pos.y - ref.y;
      const dz = pos.z - ref.z;
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
      // Gentle inverse-distance rolloff so distant workshop events stay audible.
      const att = 1 / (1 + Math.max(0, dist - 8) * 0.032);
      gain *= clamp(att, 0.22, 1.0);
      airCut = clamp(18000 * Math.exp(-dist / 85), 1400, 18000);
      if (opts?.pan === undefined) {
        pan = clamp(dx / 28, -0.78, 0.78);
      }
    }
    return { gain, pan, airCut, pitchMul };
  }

  function duckBus(which, targetGain, holdSec, releaseSec, leadSec = 0.04) {
    if (!buses || !ctx) return;
    const node = which === 'music' ? buses.musicDuck : buses.ambientDuck;
    if (!node) return;
    const now = ctx.currentTime;
    const g = clamp(targetGain, 0.15, 1.0);
    const param = node.gain;
    const startDrop = now + Math.max(0, leadSec);
    const recoverStart = startDrop + Math.max(0.05, holdSec);
    try {
      param.cancelScheduledValues(now);
      param.setValueAtTime(param.value, now);
      if (leadSec > 0) param.setValueAtTime(param.value, startDrop);
      param.linearRampToValueAtTime(g, startDrop + 0.045);
      param.setValueAtTime(g, recoverStart);
      param.linearRampToValueAtTime(1.0, recoverStart + Math.max(0.15, releaseSec));
      duckRestoreAt[which] = Math.max(duckRestoreAt[which], recoverStart + releaseSec);
    } catch {
      // Defensive guard against Web Audio param automation edge cases.
    }
  }

  function applyMasterGain(immediate = false) {
    if (!masterGain || !ctx) return;
    const now = ctx.currentTime;
    const target = muted ? 0 : clamp(volume, 0, 1);
    const param = masterGain.gain;
    try {
      param.cancelScheduledValues(now);
      if (immediate) {
        param.setValueAtTime(target, now);
      } else {
        param.setValueAtTime(param.value, now);
        param.setTargetAtTime(target, now, 0.032);
      }
    } catch {
      param.value = target;
    }
  }

  function buildNoiseSource(buffer, loopOffsetSec = 0) {
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const offset = buffer.duration > 0 ? Math.abs(loopOffsetSec) % buffer.duration : 0;
    src.start(ctx.currentTime, offset);
    loopNodes.push(src);
    return src;
  }

  function buildGraph() {
    noises = createNoiseBuffers(ctx);

    // Master chain: masterGain -> glueComp -> makeupGain -> limiter -> softClip -> destination
    masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(muted ? 0 : volume, ctx.currentTime);

    glueComp = ctx.createDynamicsCompressor();
    glueComp.threshold.setValueAtTime(-16, ctx.currentTime);
    glueComp.knee.setValueAtTime(16, ctx.currentTime);
    glueComp.ratio.setValueAtTime(3.0, ctx.currentTime);
    glueComp.attack.setValueAtTime(0.012, ctx.currentTime);
    glueComp.release.setValueAtTime(0.18, ctx.currentTime);

    makeupGain = ctx.createGain();
    makeupGain.gain.setValueAtTime(1.12, ctx.currentTime);

    limiter = ctx.createDynamicsCompressor();
    limiter.threshold.setValueAtTime(-2.2, ctx.currentTime);
    limiter.knee.setValueAtTime(0, ctx.currentTime);
    limiter.ratio.setValueAtTime(20, ctx.currentTime);
    limiter.attack.setValueAtTime(0.002, ctx.currentTime);
    limiter.release.setValueAtTime(0.085, ctx.currentTime);

    softClip = ctx.createWaveShaper();
    softClip.curve = makeSoftClipCurve(1025);
    try {
      softClip.oversample = '2x';
    } catch {
      // Ignore if environment doesn't support oversample assignment.
    }

    masterGain.connect(glueComp);
    glueComp.connect(makeupGain);
    makeupGain.connect(limiter);
    limiter.connect(softClip);
    softClip.connect(ctx.destination);

    // Separate buses with independent ducking so volume & duck never fight.
    const music = ctx.createGain();
    music.gain.setValueAtTime(0.46, ctx.currentTime);
    const musicDuck = ctx.createGain();
    musicDuck.gain.setValueAtTime(1.0, ctx.currentTime);
    music.connect(musicDuck);
    musicDuck.connect(masterGain);

    const ambient = ctx.createGain();
    ambient.gain.setValueAtTime(0.68, ctx.currentTime);
    const ambientDuck = ctx.createGain();
    ambientDuck.gain.setValueAtTime(1.0, ctx.currentTime);
    ambient.connect(ambientDuck);
    ambientDuck.connect(masterGain);

    const sfx = ctx.createGain();
    sfx.gain.setValueAtTime(0.84, ctx.currentTime);
    const sfxDuck = ctx.createGain();
    sfxDuck.gain.setValueAtTime(1.0, ctx.currentTime);
    sfx.connect(sfxDuck);
    sfxDuck.connect(masterGain);

    const ui = ctx.createGain();
    ui.gain.setValueAtTime(0.76, ctx.currentTime);
    ui.connect(masterGain);

    // Cozy dual-tap delay shimmer send (music box & wish harp glow, no IR allocation).
    const shimmerIn = ctx.createGain();
    shimmerIn.gain.setValueAtTime(0.28, ctx.currentTime);
    const shFilter = ctx.createBiquadFilter();
    shFilter.type = 'lowpass';
    shFilter.frequency.setValueAtTime(2600, ctx.currentTime);
    shFilter.Q.setValueAtTime(0.6, ctx.currentTime);
    const delayA = ctx.createDelay(1.0);
    delayA.delayTime.setValueAtTime(0.24, ctx.currentTime);
    const delayB = ctx.createDelay(1.0);
    delayB.delayTime.setValueAtTime(0.37, ctx.currentTime);
    const fbA = ctx.createGain();
    fbA.gain.setValueAtTime(0.28, ctx.currentTime);
    const fbB = ctx.createGain();
    fbB.gain.setValueAtTime(0.24, ctx.currentTime);

    shimmerIn.connect(shFilter);
    shFilter.connect(delayA);
    shFilter.connect(delayB);
    delayA.connect(fbA);
    fbA.connect(delayB);
    delayB.connect(fbB);
    fbB.connect(shFilter);

    if (typeof ctx.createStereoPanner === 'function') {
      const pL = ctx.createStereoPanner();
      pL.pan.setValueAtTime(-0.45, ctx.currentTime);
      const pR = ctx.createStereoPanner();
      pR.pan.setValueAtTime(0.45, ctx.currentTime);
      delayA.connect(pL);
      delayB.connect(pR);
      pL.connect(music);
      pR.connect(music);
    } else {
      delayA.connect(music);
      delayB.connect(music);
    }

    buses = { music, musicDuck, ambient, ambientDuck, sfx, sfxDuck, ui, shimmerIn };

    // --- Ambient Bed 2: Warm fireplace base ---
    const fireLowSrc = buildNoiseSource(noises.brown, 1.3);
    const fireLowFilter = ctx.createBiquadFilter();
    fireLowFilter.type = 'lowpass';
    fireLowFilter.frequency.setValueAtTime(170, ctx.currentTime);
    fireLowFilter.Q.setValueAtTime(0.7, ctx.currentTime);

    const fireHissSrc = buildNoiseSource(noises.pink, 2.9);
    fireHissFilter = ctx.createBiquadFilter();
    fireHissFilter.type = 'bandpass';
    fireHissFilter.frequency.setValueAtTime(920, ctx.currentTime);
    fireHissFilter.Q.setValueAtTime(0.95, ctx.currentTime);
    const fireHissSub = ctx.createGain();
    fireHissSub.gain.setValueAtTime(0.32, ctx.currentTime);

    fireBedGain = ctx.createGain();
    fireBedGain.gain.setValueAtTime(0.062, ctx.currentTime);

    fireLowSrc.connect(fireLowFilter);
    fireLowFilter.connect(fireBedGain);
    fireHissSrc.connect(fireHissFilter);
    fireHissFilter.connect(fireHissSub);
    fireHissSub.connect(fireBedGain);
    fireBedGain.connect(buses.ambient);

    // --- Ambient Bed 3: Subtle conveyor hum ---
    const convNoiseSrc = buildNoiseSource(noises.brown, 4.7);
    const convFilter = ctx.createBiquadFilter();
    convFilter.type = 'lowpass';
    convFilter.frequency.setValueAtTime(135, ctx.currentTime);
    convHumGain = ctx.createGain();
    convHumGain.gain.setValueAtTime(0.036, ctx.currentTime);

    convOsc = ctx.createOscillator();
    convOsc.type = 'triangle';
    convOsc.frequency.setValueAtTime(62, ctx.currentTime);
    const convOscLP = ctx.createBiquadFilter();
    convOscLP.type = 'lowpass';
    convOscLP.frequency.setValueAtTime(190, ctx.currentTime);
    convOscGain = ctx.createGain();
    convOscGain.gain.setValueAtTime(0.012, ctx.currentTime);
    convOsc.start(ctx.currentTime);
    loopNodes.push(convOsc);

    convNoiseSrc.connect(convFilter);
    convFilter.connect(convHumGain);
    convOsc.connect(convOscLP);
    convOscLP.connect(convOscGain);
    convOscGain.connect(convHumGain);
    convHumGain.connect(buses.ambient);

    // --- Ambient Bed 4: Blizzard / winter wind bed ---
    const windLowSrc = buildNoiseSource(noises.brown, 6.1);
    windLowFilter = ctx.createBiquadFilter();
    windLowFilter.type = 'lowpass';
    windLowFilter.frequency.setValueAtTime(windState.lowCut, ctx.currentTime);
    windLowGain = ctx.createGain();
    windLowGain.gain.setValueAtTime(windState.windGain * 0.72, ctx.currentTime);
    windLowSrc.connect(windLowFilter);
    windLowFilter.connect(windLowGain);
    windLowGain.connect(buses.ambient);

    const windBandSrc = buildNoiseSource(noises.pink, 0.8);
    windBandFilter = ctx.createBiquadFilter();
    windBandFilter.type = 'bandpass';
    windBandFilter.frequency.setValueAtTime(windState.bandFreq, ctx.currentTime);
    windBandFilter.Q.setValueAtTime(windState.bandQ, ctx.currentTime);
    windBandGain = ctx.createGain();
    windBandGain.gain.setValueAtTime(windState.windGain * 0.55, ctx.currentTime);
    windBandSrc.connect(windBandFilter);
    windBandFilter.connect(windBandGain);
    windBandGain.connect(buses.ambient);

    const windHissSrc = buildNoiseSource(noises.pink, 3.7);
    const windHissFilter = ctx.createBiquadFilter();
    windHissFilter.type = 'highpass';
    windHissFilter.frequency.setValueAtTime(2150, ctx.currentTime);
    const windHissLP = ctx.createBiquadFilter();
    windHissLP.type = 'lowpass';
    windHissLP.frequency.setValueAtTime(5200, ctx.currentTime);
    windHissGain = ctx.createGain();
    windHissGain.gain.setValueAtTime(windState.hissGain, ctx.currentTime);
    windHissSrc.connect(windHissFilter);
    windHissFilter.connect(windHissLP);
    windHissLP.connect(windHissGain);
    windHissGain.connect(buses.ambient);
  }

  // --- Shared synthesis helpers ---
  function playTone(freq, start, dur, {
    type = 'sine',
    gain = 0.12,
    attack = 0.008,
    endFreq = null,
    dest = buses.sfx,
    pan = 0,
    airCut = 18000,
    detune = 0,
    shimmer = 0,
    vibFreq = 0,
    vibDepth = 0,
  } = {}) {
    const osc = ctx.createOscillator();
    osc.type = type;
    const f0 = clamp(finiteOr(freq, 440), 25, 16000);
    osc.frequency.setValueAtTime(f0, start);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(clamp(finiteOr(endFreq, f0), 25, 16000), start + dur);
    }
    if (detune) osc.detune.setValueAtTime(detune, start);

    let lfo = null;
    if (vibFreq > 0 && vibDepth > 0) {
      lfo = ctx.createOscillator();
      lfo.frequency.setValueAtTime(vibFreq, start);
      const lfoG = ctx.createGain();
      lfoG.gain.setValueAtTime(vibDepth, start);
      lfo.connect(lfoG);
      lfoG.connect(osc.frequency);
      lfo.start(start);
      lfo.stop(start + dur + 0.03);
    }

    const env = ctx.createGain();
    const atk = Math.min(attack, dur * 0.45);
    const peak = clamp(gain, 0.0002, 0.65);
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(peak, start + Math.max(0.002, atk));
    env.gain.exponentialRampToValueAtTime(0.0001, start + dur);

    let tail = env;
    if (airCut < 14000) {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(clamp(airCut, 400, 18000), start);
      osc.connect(lp);
      lp.connect(env);
    } else {
      osc.connect(env);
    }

    connectDest(tail, dest, pan);
    if (shimmer > 0 && buses.shimmerIn) {
      const sg = ctx.createGain();
      sg.gain.setValueAtTime(clamp(shimmer, 0, 1), start);
      tail.connect(sg);
      sg.connect(buses.shimmerIn);
    }

    osc.start(start);
    osc.stop(start + dur + 0.03);
  }

  function playNoiseBurst(start, dur, {
    buffer = noises.white,
    filterType = 'bandpass',
    freq = 1200,
    endFreq = null,
    q = 1.2,
    gain = 0.1,
    attack = 0.006,
    dest = buses.sfx,
    pan = 0,
  } = {}) {
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const offset = Math.random() * Math.max(0.1, buffer.duration - dur - 0.15);

    const filt = ctx.createBiquadFilter();
    filt.type = filterType;
    const f0 = clamp(finiteOr(freq, 1000), 60, 16000);
    filt.frequency.setValueAtTime(f0, start);
    if (endFreq !== null) {
      filt.frequency.exponentialRampToValueAtTime(clamp(finiteOr(endFreq, f0), 60, 16000), start + dur);
    }
    filt.Q.setValueAtTime(clamp(q, 0.2, 12), start);

    const env = ctx.createGain();
    const atk = Math.min(attack, dur * 0.45);
    const peak = clamp(gain, 0.0002, 0.6);
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(peak, start + Math.max(0.002, atk));
    env.gain.exponentialRampToValueAtTime(0.0001, start + dur);

    src.connect(filt);
    filt.connect(env);
    connectDest(env, dest, pan);

    src.start(start, offset, dur + 0.05);
    src.stop(start + dur + 0.05);
  }

  function playCelestaNote(midi, start, dur, gain, pan = 0, shimmer = 0.65, dest = buses.music) {
    const hz = midiToHz(midi);
    // Warm fundamental + delicate bell overtone (celesta/music-box character).
    playTone(hz, start, dur, {
      type: 'sine',
      gain,
      attack: 0.006,
      dest,
      pan,
      shimmer,
    });
    playTone(hz * 3.0, start, dur * 0.36, {
      type: 'sine',
      gain: gain * 0.16,
      attack: 0.004,
      dest,
      pan,
      detune: (Math.random() - 0.5) * 6,
    });
  }

  function playSleighBell(start, gain, pan = 0, dest = buses.sfx, airCut = 18000) {
    // Soft metallic cluster + short filtered jingle burst (pleasant, never shrill).
    const base = 2450 + Math.random() * 480;
    playTone(base, start, 0.095, {
      type: 'sine',
      gain: gain * 0.42,
      attack: 0.003,
      dest,
      pan,
      airCut,
    });
    playTone(base * 1.49, start, 0.07, {
      type: 'sine',
      gain: gain * 0.28,
      attack: 0.003,
      dest,
      pan,
      airCut,
    });
    playNoiseBurst(start, 0.085, {
      buffer: noises.white,
      filterType: 'bandpass',
      freq: clamp(Math.min(airCut, 4400 + Math.random() * 1100), 1400, 7500),
      q: 2.8,
      gain: gain * 0.62,
      attack: 0.005,
      dest,
      pan,
    });
  }

  // --- Ambient steppers driven cleanly by update(dt, state) ---
  function stepMusicBox(dt, now) {
    musicTimer -= dt;
    if (musicTimer > 0) return;

    const melody = MELODY_PHRASES[musicPhrase];
    const bass = BASS_PHRASES[musicPhrase];
    const note = melody[musicStep];
    const bassNote = bass[musicStep];
    const start = now + 0.02;

    if (note !== null) {
      const jitter = (Math.random() - 0.5) * 0.012;
      const pan = ((note - 70) / 18) * 0.32;
      playCelestaNote(note, start, 1.45, 0.075 + jitter, pan, 0.72, buses.music);
    }
    if (bassNote !== null) {
      playTone(midiToHz(bassNote), start, 1.65, {
        type: 'sine',
        gain: 0.042,
        attack: 0.018,
        dest: buses.music,
        pan: -0.14,
        shimmer: 0.35,
      });
    }

    musicStep++;
    if (musicStep >= melody.length) {
      musicStep = 0;
      musicPhrase = (musicPhrase + 1) % MELODY_PHRASES.length;
      // Gentle pause between music-box loops so it stays cozy and sparse.
      musicTimer = 2.6;
    } else {
      musicTimer = 0.34 + (musicStep % 8 === 0 ? 0.04 : 0);
    }
  }

  function stepFireplace(dt, now) {
    // Subtle breathing filter drift on the hearth warmth.
    if (fireHissFilter) {
      const f = 880 + Math.sin(clock * 1.1) * 160 + Math.sin(clock * 2.7) * 90;
      fireHissFilter.frequency.setTargetAtTime(clamp(f, 520, 1450), now, 0.12);
    }
    firePopTimer -= dt;
    if (firePopTimer <= 0) {
      const start = now + 0.01;
      playNoiseBurst(start, 0.012 + Math.random() * 0.016, {
        buffer: noises.white,
        filterType: 'bandpass',
        freq: 1450 + Math.random() * 2100,
        q: 2.2 + Math.random() * 2.4,
        gain: 0.024 + Math.random() * 0.028,
        attack: 0.002,
        dest: buses.ambient,
        pan: -0.25 + (Math.random() - 0.5) * 0.18,
      });
      firePopTimer = 0.22 + Math.random() * 0.62;
    }
    fireSnapTimer -= dt;
    if (fireSnapTimer <= 0) {
      const start = now + 0.01;
      // Occasional warm ember pop + soft wood click.
      playNoiseBurst(start, 0.022, {
        buffer: noises.pink,
        filterType: 'bandpass',
        freq: 420 + Math.random() * 240,
        q: 1.8,
        gain: 0.055,
        attack: 0.003,
        dest: buses.ambient,
        pan: -0.22,
      });
      playNoiseBurst(start + 0.004, 0.014, {
        buffer: noises.white,
        filterType: 'bandpass',
        freq: 2600 + Math.random() * 900,
        q: 3.4,
        gain: 0.042,
        attack: 0.002,
        dest: buses.ambient,
        pan: -0.22,
      });
      fireSnapTimer = 2.4 + Math.random() * 3.8;
    }
  }

  function stepConveyor(dt, now, speed, jammed, paused) {
    const targetHum = paused ? 0.006 : jammed ? 0.022 : clamp(0.032 + speed * 0.008, 0.026, 0.052);
    const targetOsc = paused ? 0.002 : jammed ? 0.008 : 0.012;
    const targetHz = paused ? 48 : jammed ? 44 : clamp(56 + speed * 6, 52, 86);
    if (convHumGain) convHumGain.gain.setTargetAtTime(targetHum, now, 0.14);
    if (convOscGain) convOscGain.gain.setTargetAtTime(targetOsc, now, 0.14);
    if (convOsc) convOsc.frequency.setTargetAtTime(targetHz, now, 0.16);

    if (paused || jammed) return;
    convTickTimer -= dt * clamp(speed, 0.35, 2.5);
    if (convTickTimer <= 0) {
      const start = now + 0.01;
      playNoiseBurst(start, 0.026, {
        buffer: noises.brown,
        filterType: 'bandpass',
        freq: 260 + Math.random() * 55,
        q: 2.0,
        gain: 0.028,
        attack: 0.004,
        dest: buses.ambient,
        pan: 0.08,
      });
      convTickTimer = 0.39 + Math.random() * 0.03;
    }
  }

  function stepWind(dt, now, weatherKey) {
    const target = WEATHER_TARGETS[weatherKey] || WEATHER_TARGETS.night;
    const k = clamp(dt * 1.4, 0, 1);
    windState.windGain += (target.windGain - windState.windGain) * k;
    windState.lowCut += (target.lowCut - windState.lowCut) * k;
    windState.bandFreq += (target.bandFreq - windState.bandFreq) * k;
    windState.bandQ += (target.bandQ - windState.bandQ) * k;
    windState.hissGain += (target.hissGain - windState.hissGain) * k;
    windState.sway += (target.sway - windState.sway) * k;

    // Incommensurate slow waves so gusts feel natural and never loop.
    const gust = 0.78 + 0.22 * Math.sin(clock * 0.31) * 0.6 + 0.16 * Math.sin(clock * 0.73 + 1.2);
    const freqMod = Math.sin(clock * 0.43) * windState.sway * 0.6 + Math.sin(clock * 0.19 + 2.1) * windState.sway * 0.4;

    if (windLowGain) windLowGain.gain.setTargetAtTime(windState.windGain * 0.72 * gust, now, 0.16);
    if (windLowFilter) windLowFilter.frequency.setTargetAtTime(clamp(windState.lowCut * (0.85 + 0.2 * gust), 90, 900), now, 0.18);
    if (windBandGain) windBandGain.gain.setTargetAtTime(windState.windGain * 0.55 * gust, now, 0.16);
    if (windBandFilter) {
      windBandFilter.frequency.setTargetAtTime(clamp(windState.bandFreq + freqMod, 180, 1850), now, 0.18);
      windBandFilter.Q.setTargetAtTime(windState.bandQ, now, 0.25);
    }
    if (windHissGain) windHissGain.gain.setTargetAtTime(windState.hissGain * gust, now, 0.18);
  }

  function stepTrain(dt, now, trainDist, speed, paused) {
    if (paused) return;
    const dist = finiteOr(trainDist, NaN);
    if (!Number.isFinite(dist) || dist >= 135) return;

    const d = Math.max(0, dist);
    // Smooth falloff with distance so the train glides gently into hearing and fades away.
    const att = 1 / (1 + (d / 28) * (d / 28));
    if (att < 0.02) return;

    trainChugTimer -= dt * clamp(speed, 0.4, 2.5);
    if (trainChugTimer <= 0) {
      const accent = [1.0, 0.7, 0.86, 0.66][trainBeat & 3];
      trainBeat++;
      const cut = clamp(2100 * Math.exp(-d / 55), 340, 2100);
      const start = now + 0.01;
      const g = 0.15 * att * accent;
      playNoiseBurst(start, 0.105, {
        buffer: noises.pink,
        filterType: 'lowpass',
        freq: cut,
        q: 0.9,
        gain: g,
        attack: 0.014,
        dest: buses.ambient,
        pan: -0.35,
      });
      playNoiseBurst(start, 0.09, {
        buffer: noises.brown,
        filterType: 'lowpass',
        freq: Math.min(cut, 420),
        q: 0.7,
        gain: g * 0.65,
        attack: 0.012,
        dest: buses.ambient,
        pan: -0.35,
      });
      trainChugTimer = 0.21;
    }
  }

  // --- Public API ---
  function unlock() {
    if (disposed) return false;
    try {
      if (!ctx) {
        const AudioCtx = getAudioCtor();
        if (!AudioCtx) return false;
        ctx = new AudioCtx();
        buildGraph();
      }
      if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
        const p = ctx.resume();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      }
      applyMasterGain(true);
      unlocked = true;
      return true;
    } catch {
      return false;
    }
  }

  function setMuted(m) {
    muted = Boolean(m);
    writeStorage(STORAGE_MUTED, muted ? 'true' : 'false');
    if (!disposed) applyMasterGain(false);
  }

  function isMuted() {
    return muted;
  }

  function setVolume(v) {
    const num = finiteOr(Number(v), volume);
    volume = clamp(num, 0, 1);
    writeStorage(STORAGE_VOLUME, volume.toFixed(3));
    if (!disposed && !muted) applyMasterGain(false);
  }

  function update(dt, state = {}) {
    if (disposed || !ctx || !buses) return;
    if (ctx.state !== 'running') return;
    const step = clamp(finiteOr(dt, 0), 0, 0.12);
    if (step <= 0) return;

    clock += step;
    const now = ctx.currentTime;
    pruneVoices(now);

    const s = state && typeof state === 'object' ? state : {};
    const cam = parsePos(s.cameraPos || s.listenerPos);
    if (cam) lastCameraPos = cam;

    const paused = Boolean(s.paused);
    const jammed = Boolean(s.jamActive || s.jam);
    const speed = clamp(finiteOr(s.speed, 1), 0.25, 4);
    const weather = typeof s.weather === 'string' ? s.weather.toLowerCase() : 'night';

    // Always adapt wind & conveyor hum smoothly even when muted so unmuting is seamless.
    stepWind(step, now, weather);
    stepConveyor(step, now, speed, jammed, paused);

    // Skip spawning discrete notes/pops/chugs while muted to save CPU & voices.
    if (muted) return;

    stepFireplace(step, now);
    stepTrain(step, now, s.trainDist, speed, paused);
    if (!paused) {
      stepMusicBox(step, now);
    }
  }

  function trigger(event, opts = {}) {
    if (disposed || !unlocked || !ctx || !buses || muted) return false;
    if (ctx.state !== 'running') return false;
    if (typeof event !== 'string') return false;

    const now = ctx.currentTime;
    if (!canPlay(event, now)) return false;

    const sp = spatialize(opts);
    const g = sp.gain;
    const pan = sp.pan;
    const cut = sp.airCut;
    const pm = sp.pitchMul;
    const t = now + 0.004;

    switch (event) {
      case 'hammer': {
        const j = 0.92 + Math.random() * 0.16;
        // Warm wooden thump + subtle metallic strike tap.
        playTone(195 * j * pm, t, 0.075, {
          type: 'triangle', gain: 0.18 * g, attack: 0.003, endFreq: 88 * j,
          dest: buses.sfx, pan, airCut: cut,
        });
        playTone(1180 * j * pm, t, 0.03, {
          type: 'sine', gain: 0.055 * g, attack: 0.002,
          dest: buses.sfx, pan, airCut: cut,
        });
        playNoiseBurst(t, 0.022, {
          buffer: noises.white, filterType: 'bandpass', freq: Math.min(cut, 1950 * j),
          q: 1.8, gain: 0.08 * g, attack: 0.002, dest: buses.sfx, pan,
        });
        return true;
      }
      case 'spray': {
        playNoiseBurst(t, 0.145, {
          buffer: noises.pink, filterType: 'bandpass',
          freq: Math.min(cut, 1550 * pm), endFreq: Math.min(cut, 2600 * pm),
          q: 1.1, gain: 0.11 * g, attack: 0.014, dest: buses.sfx, pan,
        });
        return true;
      }
      case 'asm': {
        const j = 0.93 + Math.random() * 0.14;
        playTone(1680 * j * pm, t, 0.048, {
          type: 'triangle', gain: 0.09 * g, attack: 0.002, endFreq: 520 * j,
          dest: buses.sfx, pan, airCut: cut,
        });
        playNoiseBurst(t, 0.026, {
          buffer: noises.white, filterType: 'bandpass', freq: Math.min(cut, 3100 * j),
          q: 2.6, gain: 0.065 * g, attack: 0.002, dest: buses.sfx, pan,
        });
        return true;
      }
      case 'qa': {
        playTone(784 * pm, t, 0.085, {
          type: 'sine', gain: 0.11 * g, attack: 0.006, dest: buses.sfx, pan, airCut: cut,
        });
        playTone(1046.5 * pm, t + 0.072, 0.125, {
          type: 'sine', gain: 0.12 * g, attack: 0.006, dest: buses.sfx, pan, airCut: cut,
        });
        return true;
      }
      case 'box': {
        const j = 0.94 + Math.random() * 0.12;
        playTone(142 * j * pm, t, 0.095, {
          type: 'sine', gain: 0.2 * g, attack: 0.004, endFreq: 58 * j,
          dest: buses.sfx, pan, airCut: cut,
        });
        playNoiseBurst(t, 0.058, {
          buffer: noises.pink, filterType: 'bandpass', freq: Math.min(cut, 480 * j),
          q: 1.0, gain: 0.11 * g, attack: 0.006, dest: buses.sfx, pan,
        });
        return true;
      }
      case 'wrap': {
        playNoiseBurst(t, 0.068, {
          buffer: noises.white, filterType: 'bandpass', freq: Math.min(cut, 2100 * pm),
          q: 1.4, gain: 0.075 * g, attack: 0.008, dest: buses.sfx, pan,
        });
        playNoiseBurst(t + 0.052, 0.085, {
          buffer: noises.white, filterType: 'bandpass', freq: Math.min(cut, 2900 * pm),
          q: 1.6, gain: 0.068 * g, attack: 0.008, dest: buses.sfx, pan,
        });
        return true;
      }
      case 'bow': {
        const warm = [79, 84, 88]; // G5, C6, E6 cozy sparkle chime
        for (let i = 0; i < warm.length; i++) {
          playCelestaNote(warm[i], t + i * 0.032, 0.48, 0.085 * g, pan + (i - 1) * 0.1, 0.45, buses.sfx);
        }
        return true;
      }
      case 'sack': {
        playTone(215 * pm, t, 0.095, {
          type: 'sine', gain: 0.16 * g, attack: 0.005, endFreq: 86 * pm,
          dest: buses.sfx, pan, airCut: cut,
        });
        playSleighBell(t + 0.02, 0.09 * g, pan - 0.08, buses.sfx, cut);
        playSleighBell(t + 0.075, 0.065 * g, pan + 0.1, buses.sfx, cut);
        return true;
      }
      case 'jam': {
        duckBus('music', 0.42, 0.55, 0.65, 0.035);
        // Playful retro workshop alert: warm filtered two-tone klaxon boops.
        playTone(455 * pm, t, 0.19, {
          type: 'triangle', gain: 0.19 * g, attack: 0.008, endFreq: 315 * pm,
          dest: buses.sfx, pan, airCut: 1350,
        });
        playTone(515 * pm, t + 0.21, 0.24, {
          type: 'triangle', gain: 0.19 * g, attack: 0.008, endFreq: 335 * pm,
          dest: buses.sfx, pan, airCut: 1350,
        });
        playTone(227 * pm, t, 0.18, {
          type: 'sine', gain: 0.1 * g, attack: 0.008, endFreq: 160 * pm,
          dest: buses.sfx, pan,
        });
        return true;
      }
      case 'jamFixed': {
        const triad = [65, 69, 72, 77]; // F4-A4-C5-F5 cheerful rising triad
        for (let i = 0; i < triad.length; i++) {
          playTone(midiToHz(triad[i]) * pm, t + i * 0.068, 0.42, {
            type: 'triangle', gain: 0.115 * g, attack: 0.008,
            dest: buses.sfx, pan: pan + (i - 1.5) * 0.08, airCut: 4200, shimmer: 0.35,
          });
        }
        return true;
      }
      case 'paintSpill': {
        // Cartoonish wobble bloop + wet filtered splat.
        playTone(355 * pm, t, 0.28, {
          type: 'sine', gain: 0.18 * g, attack: 0.006, endFreq: 128 * pm,
          dest: buses.sfx, pan, vibFreq: 17, vibDepth: 42,
        });
        playNoiseBurst(t, 0.18, {
          buffer: noises.pink, filterType: 'bandpass',
          freq: Math.min(cut, 740 * pm), endFreq: 260, q: 1.5,
          gain: 0.16 * g, attack: 0.006, dest: buses.sfx, pan,
        });
        playTone(290 * pm, t + 0.14, 0.09, {
          type: 'sine', gain: 0.09 * g, attack: 0.004, endFreq: 520 * pm,
          dest: buses.sfx, pan: pan + 0.12,
        });
        return true;
      }
      case 'cleanDone': {
        const pops = [[390, 740], [520, 980], [680, 1280]];
        for (let i = 0; i < pops.length; i++) {
          playTone(pops[i][0] * pm, t + i * 0.062, 0.09, {
            type: 'sine', gain: 0.11 * g, attack: 0.005, endFreq: pops[i][1] * pm,
            dest: buses.sfx, pan: pan + (i - 1) * 0.12,
          });
        }
        playCelestaNote(84, t + 0.17, 0.55, 0.08 * g, pan, 0.55, buses.sfx);
        return true;
      }
      case 'sleighTakeoff': {
        duckBus('music', 0.45, 1.35, 1.1, 0.05);
        duckBus('ambient', 0.55, 1.15, 1.0, 0.05);
        // Rising winter whoosh + magical shimmer chord.
        playNoiseBurst(t, 1.75, {
          buffer: noises.pink, filterType: 'bandpass',
          freq: 260, endFreq: 1650, q: 1.2,
          gain: 0.19 * g, attack: 0.32, dest: buses.sfx, pan,
        });
        const swell = [65, 69, 72, 79]; // Fmaj9 warm lift
        for (let i = 0; i < swell.length; i++) {
          playTone(midiToHz(swell[i]), t + 0.08 + i * 0.06, 1.45, {
            type: 'sine', gain: 0.055 * g, attack: 0.25,
            dest: buses.sfx, pan: (i - 1.5) * 0.18, shimmer: 0.6,
          });
        }
        // Cascading sleigh jingle bells sweeping left -> right.
        const count = 11;
        for (let i = 0; i < count; i++) {
          const dtBell = i * 0.125 + Math.random() * 0.025;
          const bPan = clamp(-0.55 + (i / (count - 1)) * 1.1, -0.75, 0.75);
          const env = i < 4 ? 0.55 + i * 0.12 : 1.0 - (i - 4) * 0.09;
          playSleighBell(t + dtBell, 0.125 * g * env, bPan, buses.sfx, cut);
        }
        return true;
      }
      case 'sleighLand': {
        duckBus('ambient', 0.65, 0.45, 0.7, 0.04);
        // Soft cushiony snow thud + powdery spray + settling bells.
        playTone(98 * pm, t, 0.24, {
          type: 'sine', gain: 0.22 * g, attack: 0.008, endFreq: 40,
          dest: buses.sfx, pan,
        });
        playNoiseBurst(t, 0.28, {
          buffer: noises.brown, filterType: 'lowpass', freq: 310, q: 0.8,
          gain: 0.18 * g, attack: 0.012, dest: buses.sfx, pan,
        });
        playNoiseBurst(t + 0.02, 0.22, {
          buffer: noises.pink, filterType: 'bandpass', freq: 1180, endFreq: 680,
          q: 0.9, gain: 0.095 * g, attack: 0.016, dest: buses.sfx, pan,
        });
        for (let i = 0; i < 5; i++) {
          playSleighBell(t + 0.08 + i * 0.115, (0.11 - i * 0.016) * g, pan + (i - 2) * 0.1, buses.sfx, cut);
        }
        return true;
      }
      case 'trainWhistle': {
        duckBus('music', 0.46, 1.55, 0.95, 0.05);
        duckBus('ambient', 0.62, 1.4, 0.85, 0.05);
        // Classic North Pole twin-chord steam whistle (warm F major 6th / F-A-C chord).
        const chord = [65, 69, 72];
        const blasts = [
          { off: 0.0, dur: 0.56, gain: 0.105 },
          { off: 0.68, dur: 0.98, gain: 0.115 },
        ];
        for (const bl of blasts) {
          for (let i = 0; i < chord.length; i++) {
            const hz = midiToHz(chord[i]) * pm;
            playTone(hz, t + bl.off, bl.dur, {
              type: 'sawtooth', gain: bl.gain * g * (i === 0 ? 1.0 : 0.72),
              attack: 0.065, dest: buses.sfx, pan: pan - 0.18,
              airCut: Math.min(cut, 1280), detune: (i - 1) * 4, shimmer: 0.28,
            });
          }
          // Breathy steam hiss layer around the whistle.
          playNoiseBurst(t + bl.off, bl.dur, {
            buffer: noises.pink, filterType: 'bandpass',
            freq: Math.min(cut, 1480), q: 1.6,
            gain: 0.065 * g, attack: 0.07, dest: buses.sfx, pan: pan - 0.18,
          });
        }
        return true;
      }
      case 'click': {
        playTone(1040 * pm, t, 0.028, {
          type: 'sine', gain: 0.095 * g, attack: 0.002, endFreq: 560 * pm,
          dest: buses.ui, pan: 0,
        });
        return true;
      }
      case 'upgrade': {
        const arp = [65, 69, 72, 76, 77]; // Fmaj7 -> F6 sparkle
        for (let i = 0; i < arp.length; i++) {
          playCelestaNote(arp[i], t + i * 0.056, 0.62, 0.095 * g, (i - 2) * 0.12, 0.45, buses.ui);
        }
        return true;
      }
      case 'coin': {
        playTone(987.77 * pm, t, 0.07, {
          type: 'sine', gain: 0.11 * g, attack: 0.003, dest: buses.ui, pan: 0,
        });
        playTone(1318.51 * pm, t + 0.052, 0.34, {
          type: 'sine', gain: 0.115 * g, attack: 0.003, dest: buses.ui, pan: 0, shimmer: 0.25,
        });
        return true;
      }
      case 'wish': {
        duckBus('music', 0.68, 0.75, 0.9, 0.04);
        // Magical F-Lydian harp glissando ascending gracefully.
        const harp = [65, 67, 69, 71, 72, 74, 76, 77, 79, 81, 84];
        for (let i = 0; i < harp.length; i++) {
          const st = t + i * 0.044;
          const hz = midiToHz(harp[i]) * pm;
          const hPan = clamp(-0.48 + (i / (harp.length - 1)) * 0.96, -0.65, 0.65);
          playTone(hz, st, 0.85, {
            type: 'triangle', gain: 0.072 * g, attack: 0.005,
            dest: buses.sfx, pan: hPan, airCut: 3800, shimmer: 0.72,
          });
        }
        return true;
      }
      default:
        return false;
    }
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    unlocked = false;

    for (const node of loopNodes) {
      try {
        if (typeof node.stop === 'function') node.stop();
      } catch {
        // Already stopped.
      }
      try {
        node.disconnect();
      } catch {
        // Already disconnected.
      }
    }
    loopNodes.length = 0;

    if (buses) {
      for (const node of Object.values(buses)) {
        try { node.disconnect(); } catch {}
      }
      buses = null;
    }
    for (const node of [masterGain, glueComp, makeupGain, limiter, softClip]) {
      if (node) {
        try { node.disconnect(); } catch {}
      }
    }
    masterGain = glueComp = makeupGain = limiter = softClip = null;
    fireBedGain = fireHissFilter = windLowGain = windLowFilter = null;
    windBandGain = windBandFilter = windHissGain = null;
    convHumGain = convOscGain = convOsc = null;
    noises = null;
    voiceEndTimes.length = 0;
    lastTriggerTime.clear();

    if (ctx) {
      const c = ctx;
      ctx = null;
      try {
        if (typeof c.close === 'function') {
          const p = c.close();
          if (p && typeof p.catch === 'function') p.catch(() => {});
        }
      } catch {
        // Ignore close errors.
      }
    }
  }

  return {
    unlock,
    setMuted,
    isMuted,
    setVolume,
    update,
    trigger,
    dispose,
  };
}
