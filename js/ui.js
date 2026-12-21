/* Santa's Voxel Workshop — Frosted Voxel HUD & Control Drawer */

const WISH_COLORS = [
  { hex: '#e63946', name: 'Crimson' },
  { hex: '#2a9d8f', name: 'Pine Teal' },
  { hex: '#ffd45e', name: 'Gold' },
  { hex: '#4cc9f0', name: 'Ice Blue' },
  { hex: '#9b5de5', name: 'Plum' },
  { hex: '#ff70a6', name: 'Berry' },
  { hex: '#80ed99', name: 'Mint' },
  { hex: '#f4a261', name: 'Amber' }
];

const SPEEDS = [0.5, 1, 2, 4];

const WEATHERS = [
  { id: 'night', label: 'Night' },
  { id: 'twilight', label: 'Twilight' },
  { id: 'day', label: 'Day' },
  { id: 'blizzard', label: 'Blizzard' }
];

const DEFAULT_UPGRADES = [
  { id: 'conveyor', name: 'Conveyor Speed', baseCost: 100 },
  { id: 'hopper', name: 'Hopper Rate', baseCost: 120 },
  { id: 'paintWrap', name: 'Paint & Wrap', baseCost: 150, aliases: ['finish', 'paint', 'wrap'] },
  { id: 'sleigh', name: 'Sleigh Capacity', baseCost: 200, aliases: ['sleighcapacity'] }
];

const TABS = [
  { id: 'director', label: 'Director' },
  { id: 'events', label: 'Events' },
  { id: 'wish', label: 'Wish' },
  { id: 'tycoon', label: 'Tycoon' },
  { id: 'capture', label: 'Capture' }
];

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

function el(tag, attrs, ...children) {
  const node = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'className') node.className = v;
      else if (k === 'dataset') Object.assign(node.dataset, v);
      else if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
      else if (k === 'hidden') node.hidden = Boolean(v);
      else if (k === 'disabled') node.disabled = Boolean(v);
      else if (k === 'value') node.value = String(v);
      else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
      else node.setAttribute(k, v === true ? '' : String(v));
    }
  }
  for (const child of children) {
    if (child === undefined || child === null || child === false) continue;
    node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
  }
  return node;
}

function formatNum(n) {
  const v = Number(n);
  return Number.isFinite(v) ? Math.floor(v).toLocaleString('en-US') : '0';
}

function formatShotLabel(item) {
  const raw = typeof item === 'string' ? item : (item?.label || item?.name || '');
  return String(raw).replace(/[_-]+/g, ' ').trim();
}

function getShotName(item) {
  return typeof item === 'string' ? item : String(item?.name || item?.id || item?.label || '');
}

function normalizeUpgrades(raw) {
  if (Array.isArray(raw) && raw.length > 0) {
    return raw.map((u, idx) => ({
      id: String(u.id ?? DEFAULT_UPGRADES[idx]?.id ?? `u${idx}`),
      name: String(u.name || u.label || DEFAULT_UPGRADES[idx]?.name || u.id || 'Upgrade'),
      level: Number(u.level ?? 0),
      cost: u.cost !== undefined ? Number(u.cost) : null,
      maxLevel: u.maxLevel !== undefined ? Number(u.maxLevel) : null,
      maxed: Boolean(u.maxed || (u.maxLevel !== undefined && Number(u.level) >= Number(u.maxLevel)))
    }));
  }
  if (raw && typeof raw === 'object' && Object.keys(raw).length > 0) {
    return Object.entries(raw).map(([key, val]) => {
      const lk = key.toLowerCase().replace(/[_-]/g, '');
      const def = DEFAULT_UPGRADES.find(
        d => d.id.toLowerCase() === lk || (d.aliases && d.aliases.includes(lk))
      );
      if (val && typeof val === 'object') {
        const level = Number(val.level ?? val.lv ?? 0);
        const maxLevel = val.maxLevel !== undefined ? Number(val.maxLevel) : (val.max !== undefined ? Number(val.max) : null);
        return {
          id: String(val.id ?? key),
          name: String(val.name || val.label || def?.name || key.replace(/[_-]+/g, ' ')),
          level,
          cost: val.cost !== undefined ? Number(val.cost) : null,
          maxLevel,
          maxed: Boolean(val.maxed || (maxLevel !== null && level >= maxLevel))
        };
      }
      const level = Number(val) || 0;
      const base = def?.baseCost ?? 100;
      return {
        id: key,
        name: def?.name || key.replace(/[_-]+/g, ' '),
        level,
        cost: Math.round(base * Math.pow(1.6, Math.max(0, level - 1))),
        maxLevel: null,
        maxed: false
      };
    });
  }
  return DEFAULT_UPGRADES.map(d => ({
    id: d.id,
    name: d.name,
    level: 1,
    cost: d.baseCost,
    maxLevel: null,
    maxed: false
  }));
}

function isTypingTarget(target) {
  if (!target || typeof target !== 'object') return false;
  const tag = (target.tagName || '').toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || Boolean(target.isContentEditable);
}

function detectOverlayQuery() {
  try {
    if (typeof window === 'undefined' || !window.location) return false;
    const params = new URLSearchParams(window.location.search);
    return params.get('mode') === 'overlay';
  } catch {
    return false;
  }
}

function noopController() {
  return {
    update() {},
    setOverlay() {},
    showToast() {},
    dispose() {}
  };
}

export function createUI(api = {}) {
  if (typeof document === 'undefined') {
    return noopController();
  }

  const safeApi = api && typeof api === 'object' ? api : {};
  const call = (name, ...args) => {
    const fn = safeApi[name];
    if (typeof fn === 'function') {
      try {
        return fn.apply(safeApi, args);
      } catch (err) {
        console.warn(`[UI] api.${name} failed:`, err);
      }
    }
    return undefined;
  };
  const readState = () => {
    const s = call('getState');
    return s && typeof s === 'object' ? s : {};
  };

  let disposed = false;
  let panelOpen = false;
  let activeTab = 'director';
  let overlayOn = false;
  let hudHidden = false;
  let selectedWishColor = WISH_COLORS[0].hex;
  let isScrubbingTime = false;
  let isScrubbingVol = false;
  let recStartTime = 0;
  let wasRecording = false;
  let pollAcc = 0;
  let lastShotKey = '';
  let lastUpgradeKey = '';
  let lastJamActive = false;
  let lastPaintActive = false;
  const toastTimers = new Set();
  const cleanups = [];

  /* -------------------- HUD Extension Elements -------------------- */
  const hudRoot = document.getElementById('hud');
  const elMade = document.getElementById('hMade');
  const elLoad = document.getElementById('hLoad');
  const elCount = document.getElementById('hCount');

  const hudTycoonCoins = el('b', null, '0');
  const hudTycoonQuota = el('b', null, '0/0');
  const hudTycoonLevel = el('b', null, '1');
  const hudTycoonBarFill = el('div', { className: 'sw-hud-quota-fill' });
  const hudTycoonWrap = el(
    'div',
    { className: 'sw-hud-tycoon', hidden: true },
    el('div', { className: 'r' }, el('span', null, el('i', { className: 'sw', style: { background: '#ffd45e' } }), 'COINS'), hudTycoonCoins),
    el('div', { className: 'r' }, el('span', null, el('i', { className: 'sw', style: { background: '#b185ff' } }), 'QUOTA'), hudTycoonQuota),
    el('div', { className: 'r' }, el('span', null, el('i', { className: 'sw', style: { background: '#80ed99' } }), 'LEVEL'), hudTycoonLevel),
    el('div', { className: 'sw-hud-quota-bar' }, hudTycoonBarFill)
  );
  const hudChips = el('div', { className: 'sw-hud-chips', 'aria-live': 'polite' });

  const hudChipJam = el('span', { className: 'sw-chip sw-chip--jam', hidden: true }, 'JAM');
  const hudChipPaint = el('span', { className: 'sw-chip sw-chip--paint', hidden: true }, 'PAINT SPILL');
  const hudChipSleigh = el('span', { className: 'sw-chip sw-chip--sleigh', hidden: true }, 'SLEIGH');
  const hudChipPaused = el('span', { className: 'sw-chip sw-chip--paused', hidden: true }, 'PAUSED');
  const hudChipRec = el('span', { className: 'sw-chip sw-chip--rec', hidden: true }, 'REC');
  hudChips.append(hudChipJam, hudChipPaint, hudChipSleigh, hudChipPaused, hudChipRec);

  if (hudRoot) {
    hudRoot.append(hudTycoonWrap, hudChips);
  }

  /* -------------------- Toasts -------------------- */
  const toastStack = el('div', {
    className: 'sw-toasts',
    role: 'status',
    'aria-live': 'polite',
    'aria-atomic': 'false'
  });

  function showToast(msg, kind = 'info') {
    if (disposed || !msg) return;
    while (toastStack.children.length >= 4) {
      toastStack.firstElementChild?.remove();
    }
    const safeKind = String(kind || 'info').replace(/[^a-z0-9_-]/gi, '') || 'info';
    const toast = el('div', { className: `sw-toast sw-toast--${safeKind}` }, String(msg));
    toastStack.appendChild(toast);
    const life = safeKind === 'alert' || safeKind === 'error' ? 4200 : 3000;
    const t1 = setTimeout(() => {
      toastTimers.delete(t1);
      toast.classList.add('is-leaving');
      const t2 = setTimeout(() => {
        toastTimers.delete(t2);
        toast.remove();
      }, 240);
      toastTimers.add(t2);
    }, life);
    toastTimers.add(t1);
  }

  /* -------------------- Toggle Pill & Drawer -------------------- */
  const pillDot = el('span', { className: 'sw-pill-dot', 'aria-hidden': 'true' });
  const pillCaret = el('span', { className: 'sw-pill-caret', 'aria-hidden': 'true' }, '▾');
  const pillBtn = el(
    'button',
    {
      type: 'button',
      className: 'sw-pill',
      'aria-expanded': 'false',
      'aria-controls': 'swDrawer',
      'aria-label': 'Toggle workshop controls panel (Shortcut: ?)',
      onClick: () => togglePanel()
    },
    pillDot,
    el('span', null, 'Controls'),
    el('span', { className: 'sw-kbd', 'aria-hidden': 'true' }, '?'),
    pillCaret
  );

  const hudRestoreBtn = el(
    'button',
    {
      type: 'button',
      className: 'sw-hud-restore',
      'aria-label': 'Show HUD (Shortcut: H)',
      onClick: () => setHudHiddenState(false, true)
    },
    'Show HUD [H]'
  );

  const tabButtons = new Map();
  const tabPanels = new Map();

  const tabBar = el('div', { className: 'sw-tabs', role: 'tablist', 'aria-label': 'Workshop control sections' });
  const drawerBody = el('div', { className: 'sw-body' });

  for (const t of TABS) {
    const btn = el(
      'button',
      {
        type: 'button',
        id: `sw-tab-${t.id}`,
        className: 'sw-tab',
        role: 'tab',
        'aria-selected': t.id === activeTab ? 'true' : 'false',
        'aria-controls': `sw-panel-${t.id}`,
        tabindex: t.id === activeTab ? '0' : '-1',
        onClick: () => selectTab(t.id),
        onKeydown: (e) => onTabKeydown(e, t.id)
      },
      t.label
    );
    tabButtons.set(t.id, btn);
    tabBar.appendChild(btn);

    const panel = el('div', {
      id: `sw-panel-${t.id}`,
      className: 'sw-panel',
      role: 'tabpanel',
      'aria-labelledby': `sw-tab-${t.id}`,
      hidden: t.id !== activeTab
    });
    tabPanels.set(t.id, panel);
    drawerBody.appendChild(panel);
  }

  function selectTab(id) {
    activeTab = id;
    for (const [k, btn] of tabButtons) {
      const sel = k === id;
      btn.setAttribute('aria-selected', sel ? 'true' : 'false');
      btn.setAttribute('tabindex', sel ? '0' : '-1');
    }
    for (const [k, panel] of tabPanels) {
      panel.hidden = k !== id;
    }
  }

  function onTabKeydown(e, currentId) {
    const idx = TABS.findIndex(t => t.id === currentId);
    let next = idx;
    if (e.key === 'ArrowRight') next = (idx + 1) % TABS.length;
    else if (e.key === 'ArrowLeft') next = (idx - 1 + TABS.length) % TABS.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = TABS.length - 1;
    else return;
    e.preventDefault();
    const target = TABS[next].id;
    selectTab(target);
    tabButtons.get(target)?.focus();
  }

  const drawer = el(
    'aside',
    {
      id: 'swDrawer',
      className: 'sw-drawer',
      role: 'region',
      'aria-label': 'Workshop Controls',
      hidden: true
    },
    tabBar,
    drawerBody
  );

  function togglePanel(force) {
    panelOpen = typeof force === 'boolean' ? force : !panelOpen;
    drawer.hidden = !panelOpen;
    pillBtn.setAttribute('aria-expanded', panelOpen ? 'true' : 'false');
    pillCaret.textContent = panelOpen ? '▴' : '▾';
    if (panelOpen) syncFromState(readState(), true);
  }

  function setHudHiddenState(next, notify = false) {
    hudHidden = Boolean(next);
    document.body.classList.toggle('sw-hud-hidden', hudHidden);
    call('setHudHidden', hudHidden);
    btnHideHud.textContent = hudHidden ? 'Show HUD' : 'Hide HUD';
    btnHideHud.classList.toggle('is-active', hudHidden);
    if (hudHidden) {
      togglePanel(false);
      if (notify) showToast('HUD hidden — press H to restore', 'info');
    } else if (notify) {
      showToast('HUD restored', 'info');
    }
  }

  function setOverlay(on) {
    overlayOn = Boolean(on);
    document.body.classList.toggle('sw-overlay-mode', overlayOn);
    btnOverlay.classList.toggle('is-active', overlayOn);
    btnOverlay.setAttribute('aria-pressed', overlayOn ? 'true' : 'false');
    btnOverlay.textContent = overlayOn ? 'Overlay: ON' : 'Overlay: OFF';
    call('setOverlay', overlayOn);
  }

  /* ==================== Director Tab ==================== */
  const btnPause = el(
    'button',
    {
      type: 'button',
      className: 'sw-btn',
      'aria-label': 'Play or pause simulation (Shortcut: Space)',
      onClick: () => {
        const s = readState();
        const next = !s.paused;
        call('setPaused', next);
        showToast(next ? 'Simulation paused' : 'Simulation resumed', 'info');
        syncFromState(readState(), true);
      }
    },
    'Pause'
  );

  const speedButtons = SPEEDS.map(sp => {
    const label = `${sp}×`;
    return {
      value: sp,
      btn: el(
        'button',
        {
          type: 'button',
          className: 'sw-btn',
          'aria-label': `Set simulation speed to ${label}`,
          'aria-pressed': 'false',
          onClick: () => {
            call('setSpeed', sp);
            showToast(`Speed set to ${label}`, 'info');
            syncFromState(readState(), true);
          }
        },
        label
      )
    };
  });

  const btnCamDirector = el(
    'button',
    {
      type: 'button',
      className: 'sw-btn',
      'aria-label': 'Switch to Director camera mode (Shortcut: F)',
      onClick: () => {
        call('setCameraMode', 'director');
        showToast('Director camera active', 'info');
        syncFromState(readState(), true);
      }
    },
    'Director'
  );

  const btnCamOrbit = el(
    'button',
    {
      type: 'button',
      className: 'sw-btn',
      'aria-label': 'Switch to Free-Cam orbit mode (Shortcut: F)',
      onClick: () => {
        call('setCameraMode', 'orbit');
        showToast('Free-Cam enabled — drag to orbit', 'info');
        syncFromState(readState(), true);
      }
    },
    'Free-Cam'
  );

  const btnResetView = el(
    'button',
    {
      type: 'button',
      className: 'sw-btn sw-btn--full',
      'aria-label': 'Reset camera view (Shortcut: R)',
      onClick: () => {
        call('resetOrbit');
        showToast('Camera view reset', 'info');
      }
    },
    'Reset View',
    el('span', { className: 'sw-kbd', 'aria-hidden': 'true' }, 'R')
  );

  const shotGrid = el('div', { className: 'sw-shots', role: 'group', 'aria-label': 'Camera shots' });
  const shotBadge = el('span', { className: 'sw-sec-val' }, '—');
  const shotButtons = new Map();

  const weatherButtons = WEATHERS.map(w => ({
    id: w.id,
    btn: el(
      'button',
      {
        type: 'button',
        className: 'sw-btn',
        'aria-label': `Set weather to ${w.label}`,
        'aria-pressed': 'false',
        onClick: () => {
          call('setWeather', w.id);
          call('setWeatherAuto', false);
          showToast(`Weather: ${w.label}`, 'info');
          syncFromState(readState(), true);
        }
      },
      w.label
    )
  }));

  const btnWeatherAuto = el(
    'button',
    {
      type: 'button',
      className: 'sw-btn sw-btn--full',
      'aria-pressed': 'false',
      'aria-label': 'Toggle automatic weather cycle',
      onClick: () => {
        const s = readState();
        const next = !s.weatherAuto;
        call('setWeatherAuto', next);
        showToast(next ? 'Auto weather cycle enabled' : 'Auto weather cycle paused', 'info');
        syncFromState(readState(), true);
      }
    },
    'Auto Cycle: OFF'
  );

  const todVal = el('span', null, '0%');
  const todSlider = el('input', {
    type: 'range',
    className: 'sw-range',
    min: '0',
    max: '1',
    step: '0.005',
    value: '0',
    'aria-label': 'Time of day cycle position',
    onPointerdown: () => { isScrubbingTime = true; },
    onPointerup: () => { isScrubbingTime = false; },
    onPointercancel: () => { isScrubbingTime = false; },
    onBlur: () => { isScrubbingTime = false; },
    onChange: () => { isScrubbingTime = false; },
    onInput: () => {
      const v = clamp(parseFloat(todSlider.value) || 0, 0, 1);
      todVal.textContent = `${Math.round(v * 100)}%`;
      call('setWeatherAuto', false);
      call('setTimeOfDay', v);
    }
  });

  const btnMute = el(
    'button',
    {
      type: 'button',
      className: 'sw-btn',
      'aria-pressed': 'false',
      'aria-label': 'Toggle audio mute (Shortcut: M)',
      onClick: () => {
        const s = readState();
        const next = !s.muted;
        call('setMuted', next);
        showToast(next ? 'Audio muted' : 'Audio unmuted', 'info');
        syncFromState(readState(), true);
      }
    },
    'Mute'
  );

  const btnHideHud = el(
    'button',
    {
      type: 'button',
      className: 'sw-btn',
      'aria-label': 'Hide HUD (Shortcut: H)',
      onClick: () => setHudHiddenState(!hudHidden, true)
    },
    'Hide HUD'
  );

  const volVal = el('span', null, '60%');
  const volSlider = el('input', {
    type: 'range',
    className: 'sw-range',
    min: '0',
    max: '1',
    step: '0.01',
    value: '0.6',
    'aria-label': 'Master audio volume',
    onPointerdown: () => { isScrubbingVol = true; },
    onPointerup: () => { isScrubbingVol = false; },
    onPointercancel: () => { isScrubbingVol = false; },
    onBlur: () => { isScrubbingVol = false; },
    onChange: () => { isScrubbingVol = false; },
    onInput: () => {
      const v = clamp(parseFloat(volSlider.value) || 0, 0, 1);
      volVal.textContent = `${Math.round(v * 100)}%`;
      call('setVolume', v);
    }
  });

  tabPanels.get('director').append(
    el(
      'div',
      { className: 'sw-section' },
      el('div', { className: 'sw-sec-head' }, el('span', null, 'Playback')),
      el('div', { className: 'sw-row' }, btnPause, el('div', { className: 'sw-grid-4', style: { flex: '1' } }, ...speedButtons.map(s => s.btn)))
    ),
    el(
      'div',
      { className: 'sw-section' },
      el('div', { className: 'sw-sec-head' }, el('span', null, 'Camera'), shotBadge),
      el('div', { className: 'sw-grid-2' }, btnCamDirector, btnCamOrbit),
      btnResetView,
      shotGrid
    ),
    el(
      'div',
      { className: 'sw-section' },
      el('div', { className: 'sw-sec-head' }, el('span', null, 'Weather & Sky')),
      el('div', { className: 'sw-grid-4' }, ...weatherButtons.map(w => w.btn)),
      btnWeatherAuto,
      el('div', { className: 'sw-slider-wrap' }, el('div', { className: 'sw-slider-label' }, el('span', null, 'Time of Day'), todVal), todSlider)
    ),
    el(
      'div',
      { className: 'sw-section' },
      el('div', { className: 'sw-sec-head' }, el('span', null, 'Audio & View')),
      el('div', { className: 'sw-slider-wrap' }, el('div', { className: 'sw-slider-label' }, el('span', null, 'Volume'), volVal), volSlider),
      el('div', { className: 'sw-grid-2' }, btnMute, btnHideHud)
    )
  );

  /* ==================== Events Tab ==================== */
  const jamBadge = el('span', { className: 'sw-live-tag' }, 'J');
  const btnJam = el(
    'button',
    {
      type: 'button',
      className: 'sw-btn sw-btn--danger sw-btn--full sw-btn--event',
      'aria-label': 'Trigger conveyor jam (Shortcut: J)',
      onClick: () => {
        const res = call('triggerJam');
        if (res === false) showToast('An incident is already active!', 'warn');
        else showToast('Conveyor jam triggered!', 'alert');
        syncFromState(readState(), true);
      }
    },
    el('span', null, 'Trigger Jam'),
    jamBadge
  );

  const paintBadge = el('span', { className: 'sw-live-tag' }, 'P');
  const btnPaint = el(
    'button',
    {
      type: 'button',
      className: 'sw-btn sw-btn--accent sw-btn--full sw-btn--event',
      'aria-label': 'Trigger paint spill (Shortcut: P)',
      onClick: () => {
        const res = call('triggerPaint');
        if (res === false) showToast('An incident is already active!', 'warn');
        else showToast('Paint booth spill triggered!', 'warn');
        syncFromState(readState(), true);
      }
    },
    el('span', null, 'Paint Spill'),
    paintBadge
  );

  const sleighBadge = el('span', { className: 'sw-live-tag' }, 'L');
  const btnSleigh = el(
    'button',
    {
      type: 'button',
      className: 'sw-btn sw-btn--mint sw-btn--full sw-btn--event',
      'aria-label': 'Launch Santa sleigh (Shortcut: L)',
      onClick: () => {
        const res = call('launchSleigh');
        if (res === false) showToast('Sleigh is already away or loading!', 'info');
        else showToast('Sleigh cleared for takeoff!', 'success');
        syncFromState(readState(), true);
      }
    },
    el('span', null, 'Launch Sleigh'),
    sleighBadge
  );

  const btnWhistle = el(
    'button',
    {
      type: 'button',
      className: 'sw-btn sw-btn--full sw-btn--event',
      'aria-label': 'Sound North Pole train whistle (Shortcut: W)',
      onClick: () => {
        const res = call('whistleTrain');
        if (res !== false) showToast('All aboard! Choo-choo!', 'info');
      }
    },
    el('span', null, 'Train Whistle'),
    el('span', { className: 'sw-kbd', 'aria-hidden': 'true' }, 'W')
  );

  tabPanels.get('events').append(
    el(
      'div',
      { className: 'sw-section' },
      el('div', { className: 'sw-sec-head' }, el('span', null, 'Live Workshop Events')),
      btnJam,
      btnPaint,
      btnSleigh,
      btnWhistle
    ),
    el(
      'div',
      { className: 'sw-section' },
      el('p', { className: 'sw-hint' }, 'Trigger playful factory hiccups or launch the sleigh immediately. Active incidents glow above and on the HUD.')
    )
  );

  /* ==================== Wish Tab ==================== */
  const wishCount = el('span', { className: 'sw-sec-val' }, '0/18');
  const wishInput = el('input', {
    type: 'text',
    className: 'sw-input',
    maxlength: '18',
    placeholder: 'e.g. Maya',
    autocomplete: 'off',
    'aria-label': 'Gift recipient name (max 18 characters)',
    onInput: () => {
      wishCount.textContent = `${wishInput.value.length}/18`;
    }
  });

  const swatchButtons = WISH_COLORS.map((c, idx) => {
    const sw = el('button', {
      type: 'button',
      className: 'sw-swatch',
      role: 'radio',
      'aria-checked': idx === 0 ? 'true' : 'false',
      tabindex: idx === 0 ? '0' : '-1',
      'aria-label': `${c.name} wrap color`,
      title: c.name,
      style: { backgroundColor: c.hex },
      onClick: () => selectWishColor(c.hex),
      onKeydown: (e) => {
        let next = idx;
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (idx + 1) % WISH_COLORS.length;
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (idx - 1 + WISH_COLORS.length) % WISH_COLORS.length;
        else if (e.key === 'Home') next = 0;
        else if (e.key === 'End') next = WISH_COLORS.length - 1;
        else return;
        e.preventDefault();
        selectWishColor(WISH_COLORS[next].hex);
        swatchButtons[next].btn.focus();
      }
    });
    return { hex: c.hex, btn: sw };
  });

  function selectWishColor(hex) {
    selectedWishColor = hex;
    for (const s of swatchButtons) {
      const checked = s.hex === hex;
      s.btn.setAttribute('aria-checked', checked ? 'true' : 'false');
      s.btn.setAttribute('tabindex', checked ? '0' : '-1');
    }
  }

  const wishSwatches = el('div', { className: 'sw-swatches', role: 'radiogroup', 'aria-label': 'Gift wrap color' }, ...swatchButtons.map(s => s.btn));

  const wishForm = el(
    'form',
    {
      className: 'sw-section',
      onSubmit: (e) => {
        e.preventDefault();
        const name = wishInput.value.trim().slice(0, 18);
        if (!name) {
          showToast('Enter a recipient name for the gift tag!', 'warn');
          wishInput.focus();
          return;
        }
        call('spawnWish', name, selectedWishColor);
        showToast(`Gift for "${name}" sent to the belt!`, 'wish');
        wishInput.value = '';
        wishCount.textContent = '0/18';
      }
    },
    el('div', { className: 'sw-sec-head' }, el('span', null, 'Gift Label'), wishCount),
    wishInput,
    el('div', { className: 'sw-sec-head', style: { marginTop: '4px' } }, el('span', null, 'Wrap Color')),
    wishSwatches,
    el('button', { type: 'submit', className: 'sw-btn sw-btn--mint sw-btn--full', style: { marginTop: '4px' } }, 'Send Gift')
  );

  tabPanels.get('wish').append(
    wishForm,
    el(
      'div',
      { className: 'sw-section' },
      el('p', { className: 'sw-hint' }, 'Spawns a labeled present right onto the workshop conveyor line to be painted, boxed, wrapped, and loaded.')
    )
  );

  /* ==================== Tycoon Tab ==================== */
  const btnTycoonToggle = el(
    'button',
    {
      type: 'button',
      className: 'sw-btn sw-btn--full',
      'aria-pressed': 'false',
      'aria-label': 'Toggle Tycoon Mode',
      onClick: () => {
        const s = readState();
        const next = !s.tycoon;
        call('setTycoonMode', next);
        showToast(next ? 'Tycoon Mode enabled!' : 'Tycoon Mode disabled', next ? 'success' : 'info');
        syncFromState(readState(), true);
      }
    },
    'Enable Tycoon'
  );

  const tyCoinsVal = el('div', { className: 'sw-stat-val' }, '0');
  const tyLevelVal = el('div', { className: 'sw-stat-val sw-stat-val--cyan' }, '1');
  const tyElvesVal = el('div', { className: 'sw-stat-val sw-stat-val--mint' }, '0');
  const tyQuotaLabel = el('span', { className: 'sw-sec-val' }, '0 / 0');
  const tyQuotaFill = el('div', { className: 'sw-progress-fill' });
  const tyQuotaBar = el(
    'div',
    {
      className: 'sw-progress',
      role: 'progressbar',
      'aria-label': 'Delivery quota progress',
      'aria-valuemin': '0',
      'aria-valuemax': '100',
      'aria-valuenow': '0'
    },
    tyQuotaFill
  );

  const btnFixJam = el(
    'button',
    {
      type: 'button',
      className: 'sw-btn sw-btn--danger sw-btn--full',
      disabled: true,
      title: 'Click when a jam is active, or click the jammed beacon in 3D',
      onClick: () => {
        if (typeof safeApi.fixJam === 'function') {
          const res = call('fixJam');
          if (res !== false) showToast('Jam cleared!', 'success');
        } else if (typeof safeApi.clearJam === 'function') {
          const res = call('clearJam');
          if (res !== false) showToast('Jam cleared!', 'success');
        } else {
          showToast('Click the glowing red beacon in 3D to fix the jam', 'warn');
        }
        syncFromState(readState(), true);
      }
    },
    'Fix Active Jam'
  );

  const btnBuyElf = el(
    'button',
    {
      type: 'button',
      className: 'sw-btn sw-btn--mint sw-btn--full',
      onClick: () => {
        const res = call('buyElf');
        if (res === undefined) showToast('New elf hired for the floor!', 'success');
        syncFromState(readState(), true);
      }
    },
    'Hire Elf'
  );

  const upgradesWrap = el('div', { className: 'sw-upgrades is-locked' });
  const upgradeCards = new Map();

  const tycoonHint = el('p', { className: 'sw-hint' }, 'Enable Tycoon Mode to earn coins per delivery, complete quotas, hire elves, and upgrade stations.');

  tabPanels.get('tycoon').append(
    el('div', { className: 'sw-section' }, btnTycoonToggle),
    el(
      'div',
      { className: 'sw-section' },
      el(
        'div',
        { className: 'sw-tycoon-stats' },
        el('div', { className: 'sw-stat-box' }, el('div', { className: 'sw-stat-lbl' }, 'Coins'), tyCoinsVal),
        el('div', { className: 'sw-stat-box' }, el('div', { className: 'sw-stat-lbl' }, 'Level'), tyLevelVal),
        el('div', { className: 'sw-stat-box' }, el('div', { className: 'sw-stat-lbl' }, 'Elves'), tyElvesVal)
      ),
      el('div', { className: 'sw-sec-head', style: { marginTop: '4px' } }, el('span', null, 'Delivery Quota'), tyQuotaLabel),
      tyQuotaBar
    ),
    el('div', { className: 'sw-section' }, el('div', { className: 'sw-grid-2' }, btnFixJam, btnBuyElf)),
    el(
      'div',
      { className: 'sw-section' },
      el('div', { className: 'sw-sec-head' }, el('span', null, 'Station Upgrades')),
      upgradesWrap,
      tycoonHint
    )
  );

  /* ==================== Capture Tab ==================== */
  const btnScreenshot = el(
    'button',
    {
      type: 'button',
      className: 'sw-btn sw-btn--accent sw-btn--full',
      'aria-label': 'Capture 4K screenshot',
      onClick: () => {
        const res = call('captureScreenshot');
        if (res && typeof res.then === 'function') {
          res.then(
            () => showToast('4K screenshot saved!', 'success'),
            () => showToast('Screenshot capture failed', 'error')
          );
        } else {
          showToast('4K screenshot captured!', 'success');
        }
      }
    },
    '4K Screenshot'
  );

  const btnRecord = el(
    'button',
    {
      type: 'button',
      className: 'sw-btn sw-btn--danger sw-btn--full',
      'aria-pressed': 'false',
      'aria-label': 'Start or stop recording video clip',
      onClick: () => {
        const s = readState();
        if (s.recording || wasRecording) {
          const res = call('stopRecording');
          if (res !== false) showToast('Recording stopped — clip saved!', 'success');
        } else {
          const res = call('startRecording');
          if (res !== false) showToast('Recording started...', 'warn');
        }
        syncFromState(readState(), true);
      }
    },
    'Record Clip'
  );

  const btnOverlay = el(
    'button',
    {
      type: 'button',
      className: 'sw-btn sw-btn--full',
      'aria-pressed': 'false',
      'aria-label': 'Toggle minimal overlay mode for OBS or Wallpaper Engine',
      onClick: () => {
        setOverlay(!overlayOn);
        showToast(overlayOn ? 'Overlay mode ON (minimal HUD)' : 'Overlay mode OFF', 'info');
      }
    },
    'Overlay: OFF'
  );

  const shortcuts = [
    ['Space', 'Pause'],
    ['M', 'Mute'],
    ['H', 'Hide HUD'],
    ['F', 'Free-Cam'],
    ['J', 'Jam'],
    ['P', 'Paint Spill'],
    ['L', 'Sleigh'],
    ['W', 'Whistle'],
    ['R', 'Reset View'],
    ['1–9', 'Shots'],
    ['?', 'Panel'],
    ['Esc', 'Close']
  ];
  const shortcutGrid = el(
    'div',
    { className: 'sw-shortcuts' },
    ...shortcuts.map(([k, desc]) => el('div', { className: 'sw-sc-item' }, el('span', { className: 'sw-kbd' }, k), el('span', null, desc)))
  );

  tabPanels.get('capture').append(
    el(
      'div',
      { className: 'sw-section' },
      el('div', { className: 'sw-sec-head' }, el('span', null, 'Capture & Stream')),
      btnScreenshot,
      btnRecord,
      btnOverlay,
      el('p', { className: 'sw-hint' }, 'Tip: open with ?mode=overlay for a clean OBS or Wallpaper Engine HUD.')
    ),
    el(
      'div',
      { className: 'sw-section' },
      el('div', { className: 'sw-sec-head' }, el('span', null, 'Keyboard Shortcuts')),
      shortcutGrid
    ),
    el(
      'div',
      { className: 'sw-section' },
      el(
        'a',
        {
          className: 'sw-btn sw-btn--full sw-doc-link',
          href: './about.html',
          target: '_blank',
          rel: 'noopener',
          'aria-label': 'Open workshop Guide and FAQ in a new tab'
        },
        'Guide & FAQ ↗'
      )
    )
  );

  /* -------------------- Dynamic Builders -------------------- */
  function rebuildShots(shotList) {
    const list = Array.isArray(shotList) ? shotList : [];
    const key = list.map(s => `${getShotName(s)}:${formatShotLabel(s)}`).join('|');
    if (key === lastShotKey) return;
    lastShotKey = key;
    shotGrid.textContent = '';
    shotButtons.clear();
    if (!list.length) {
      shotGrid.appendChild(el('div', { className: 'sw-empty', style: { gridColumn: '1 / -1' } }, 'No camera shots loaded'));
      return;
    }
    list.forEach((item, idx) => {
      const name = getShotName(item);
      const label = formatShotLabel(item) || `Shot ${idx + 1}`;
      const numBadge = idx < 9 ? el('span', { className: 'sw-kbd', 'aria-hidden': 'true' }, String(idx + 1)) : null;
      const btn = el(
        'button',
        {
          type: 'button',
          className: 'sw-btn sw-shot',
          title: label,
          'aria-label': `Jump to camera shot ${label}`,
          onClick: () => {
            call('setShot', name);
            syncFromState(readState(), true);
          }
        },
        el('span', { className: 'sw-shot-name' }, label),
        numBadge
      );
      shotButtons.set(name, btn);
      shotGrid.appendChild(btn);
    });
  }

  function rebuildUpgrades(upgrades) {
    const key = upgrades.map(u => `${u.id}:${u.name}`).join('|');
    if (key === lastUpgradeKey) return;
    lastUpgradeKey = key;
    upgradesWrap.textContent = '';
    upgradeCards.clear();
    for (const u of upgrades) {
      const lvlEl = el('div', { className: 'sw-upgrade-lvl' }, `LV ${u.level}`);
      const buyBtn = el(
        'button',
        {
          type: 'button',
          className: 'sw-btn sw-btn--accent sw-upgrade-buy',
          'aria-label': `Upgrade ${u.name}`,
          onClick: () => {
            const res = call('upgradeStation', u.id);
            if (res === undefined) showToast(`Upgraded ${u.name}!`, 'success');
            syncFromState(readState(), true);
          }
        },
        u.cost !== null ? `${formatNum(u.cost)}c` : 'Buy'
      );
      const card = el(
        'div',
        { className: 'sw-upgrade-card' },
        el('div', { className: 'sw-upgrade-info' }, el('div', { className: 'sw-upgrade-name' }, u.name), lvlEl),
        buyBtn
      );
      upgradeCards.set(u.id, { lvlEl, buyBtn, name: u.name });
      upgradesWrap.appendChild(card);
    }
  }

  /* -------------------- State Sync -------------------- */
  function syncFromState(s, force = false) {
    if (disposed) return;

    // Top-left HUD
    if (elMade && s.made !== undefined) elMade.textContent = formatNum(s.made);
    if (elLoad && s.loaded !== undefined) elLoad.textContent = formatNum(s.loaded);
    if (elCount && s.countdown !== undefined) elCount.textContent = String(s.countdown);

    const jamActive = Boolean(s.jamActive);
    const paintActive = Boolean(s.paintActive);
    const paused = Boolean(s.paused);
    const recording = Boolean(s.recording);
    const sleighRaw = s.sleighState ? String(s.sleighState) : '';
    const sleighLow = sleighRaw.toLowerCase();
    const sleighActive = sleighLow !== '' && sleighLow !== 'idle' && sleighLow !== 'wait';

    // Detect incident transitions for ambient toasts (only after initial tick or when changed)
    if (!force && jamActive && !lastJamActive) showToast('Conveyor jam! Click the red beacon in 3D or Fix Jam.', 'alert');
    if (!force && paintActive && !lastPaintActive) showToast('Paint booth spill in progress!', 'warn');
    lastJamActive = jamActive;
    lastPaintActive = paintActive;

    hudChipJam.hidden = !jamActive;
    hudChipPaint.hidden = !paintActive;
    hudChipPaused.hidden = !paused;
    hudChipRec.hidden = !recording;
    if (sleighActive) {
      hudChipSleigh.hidden = false;
      hudChipSleigh.textContent = `SLEIGH ${sleighRaw.toUpperCase()}`;
    } else {
      hudChipSleigh.hidden = true;
    }

    // Pill live indicator dot
    if (recording) pillDot.dataset.state = 'rec';
    else if (jamActive) pillDot.dataset.state = 'alert';
    else if (paused) pillDot.dataset.state = 'paused';
    else pillDot.dataset.state = 'ok';

    // Sync overlay / hudHidden if driven externally
    if (typeof s.overlay === 'boolean' && s.overlay !== overlayOn) {
      overlayOn = s.overlay;
      document.body.classList.toggle('sw-overlay-mode', overlayOn);
      btnOverlay.classList.toggle('is-active', overlayOn);
      btnOverlay.setAttribute('aria-pressed', overlayOn ? 'true' : 'false');
      btnOverlay.textContent = overlayOn ? 'Overlay: ON' : 'Overlay: OFF';
    }
    if (typeof s.hudHidden === 'boolean' && s.hudHidden !== hudHidden) {
      hudHidden = s.hudHidden;
      document.body.classList.toggle('sw-hud-hidden', hudHidden);
      btnHideHud.textContent = hudHidden ? 'Show HUD' : 'Hide HUD';
      btnHideHud.classList.toggle('is-active', hudHidden);
    }

    // Tycoon HUD strip
    const tycoon = Boolean(s.tycoon);
    const coins = Number(s.coins ?? 0);
    const quota = Math.max(0, Number(s.quota ?? 0));
    const quotaLeft = Math.max(0, Number(s.quotaLeft ?? quota));
    const delivered = quota > 0 ? clamp(quota - quotaLeft, 0, quota) : 0;
    const pct = quota > 0 ? clamp((delivered / quota) * 100, 0, 100) : 0;
    const level = Number(s.level ?? 1);
    const elfCount = Number(s.elfCount ?? 0);

    hudTycoonWrap.hidden = !tycoon;
    if (tycoon) {
      hudTycoonCoins.textContent = formatNum(coins);
      hudTycoonQuota.textContent = quota > 0 ? `${formatNum(delivered)}/${formatNum(quota)}` : '—';
      hudTycoonLevel.textContent = formatNum(level);
      hudTycoonBarFill.style.width = `${pct.toFixed(1)}%`;
    }

    // Recording timer
    if (recording && !wasRecording) recStartTime = Date.now();
    wasRecording = recording;

    if (!panelOpen && !force) return;

    // Director controls
    btnPause.textContent = paused ? 'Resume' : 'Pause';
    btnPause.classList.toggle('is-active', paused);
    btnPause.setAttribute('aria-pressed', paused ? 'true' : 'false');

    const speed = Number(s.speed ?? 1);
    for (const item of speedButtons) {
      const act = Math.abs(item.value - speed) < 0.01;
      item.btn.classList.toggle('is-active', act);
      item.btn.setAttribute('aria-pressed', act ? 'true' : 'false');
    }

    const camMode = s.cameraMode === 'orbit' ? 'orbit' : 'director';
    btnCamDirector.classList.toggle('is-active', camMode === 'director');
    btnCamDirector.setAttribute('aria-pressed', camMode === 'director' ? 'true' : 'false');
    btnCamOrbit.classList.toggle('is-active', camMode === 'orbit');
    btnCamOrbit.setAttribute('aria-pressed', camMode === 'orbit' ? 'true' : 'false');

    rebuildShots(s.shotList);
    const shotName = s.shotName ? String(s.shotName) : '';
    shotBadge.textContent = shotName ? formatShotLabel(shotName).toUpperCase() : '—';
    for (const [name, btn] of shotButtons) {
      btn.classList.toggle('is-active', name === shotName);
    }

    const weather = String(s.weather || 'night').toLowerCase();
    for (const w of weatherButtons) {
      const act = w.id === weather;
      w.btn.classList.toggle('is-active', act);
      w.btn.setAttribute('aria-pressed', act ? 'true' : 'false');
    }

    const wAuto = Boolean(s.weatherAuto);
    btnWeatherAuto.textContent = wAuto ? 'Auto Cycle: ON' : 'Auto Cycle: OFF';
    btnWeatherAuto.classList.toggle('is-active', wAuto);
    btnWeatherAuto.setAttribute('aria-pressed', wAuto ? 'true' : 'false');

    if (!isScrubbingTime && s.timeOfDay !== undefined && Number.isFinite(Number(s.timeOfDay))) {
      const u = clamp(Number(s.timeOfDay), 0, 1);
      todSlider.value = String(u);
      todVal.textContent = `${Math.round(u * 100)}%`;
    }

    const muted = Boolean(s.muted);
    btnMute.textContent = muted ? 'Unmute' : 'Mute';
    btnMute.classList.toggle('is-active', muted);
    btnMute.setAttribute('aria-pressed', muted ? 'true' : 'false');

    if (!isScrubbingVol && s.volume !== undefined && Number.isFinite(Number(s.volume))) {
      const v = clamp(Number(s.volume), 0, 1);
      volSlider.value = String(v);
      volVal.textContent = `${Math.round(v * 100)}%`;
    }

    // Events controls
    btnJam.classList.toggle('is-active', jamActive);
    jamBadge.textContent = jamActive ? 'ACTIVE' : 'J';

    btnPaint.classList.toggle('is-active', paintActive);
    paintBadge.textContent = paintActive ? 'ACTIVE' : 'P';

    btnSleigh.classList.toggle('is-active', sleighActive);
    sleighBadge.textContent = sleighActive ? sleighRaw.toUpperCase() : 'L';

    // Tycoon controls
    btnTycoonToggle.textContent = tycoon ? 'Disable Tycoon' : 'Enable Tycoon';
    btnTycoonToggle.classList.toggle('is-active', tycoon);
    btnTycoonToggle.setAttribute('aria-pressed', tycoon ? 'true' : 'false');

    tyCoinsVal.textContent = formatNum(coins);
    tyLevelVal.textContent = formatNum(level);
    tyElvesVal.textContent = formatNum(elfCount);
    tyQuotaLabel.textContent = quota > 0 ? `${formatNum(delivered)} / ${formatNum(quota)}` : '—';
    tyQuotaFill.style.width = `${pct.toFixed(1)}%`;
    tyQuotaBar.setAttribute('aria-valuenow', String(Math.round(pct)));

    btnFixJam.disabled = !jamActive;
    btnFixJam.classList.toggle('is-active', jamActive);

    const elfCost = s.elfCost !== undefined ? Number(s.elfCost) : (s.nextElfCost !== undefined ? Number(s.nextElfCost) : null);
    btnBuyElf.textContent = elfCost !== null ? `Hire Elf (${formatNum(elfCost)}c)` : 'Hire Elf';
    btnBuyElf.disabled = !tycoon || (elfCost !== null && coins < elfCost);

    upgradesWrap.classList.toggle('is-locked', !tycoon);
    const upgrades = normalizeUpgrades(s.upgrades);
    rebuildUpgrades(upgrades);
    for (const u of upgrades) {
      const card = upgradeCards.get(u.id);
      if (!card) continue;
      card.lvlEl.textContent = u.maxLevel !== null ? `LV ${u.level}/${u.maxLevel}` : `LV ${u.level}`;
      if (u.maxed) {
        card.buyBtn.textContent = 'MAX';
        card.buyBtn.disabled = true;
      } else {
        card.buyBtn.textContent = u.cost !== null ? `${formatNum(u.cost)}c` : 'Upgrade';
        card.buyBtn.disabled = !tycoon || (u.cost !== null && coins < u.cost);
      }
    }
    tycoonHint.hidden = tycoon;

    // Capture controls
    btnRecord.classList.toggle('is-active', recording);
    btnRecord.setAttribute('aria-pressed', recording ? 'true' : 'false');
    if (recording) {
      const secs = Math.max(0, Math.floor((Date.now() - recStartTime) / 1000));
      const mm = String(Math.floor(secs / 60)).padStart(2, '0');
      const ss = String(secs % 60).padStart(2, '0');
      btnRecord.textContent = `Stop (${mm}:${ss})`;
    } else {
      btnRecord.textContent = 'Record Clip';
    }
  }

  /* -------------------- Mount DOM -------------------- */
  const dock = el('div', { className: 'sw-dock' }, pillBtn, drawer);
  document.body.append(dock, hudRestoreBtn, toastStack);

  /* -------------------- Keyboard Shortcuts -------------------- */
  function onKeydown(e) {
    if (disposed || e.defaultPrevented) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (isTypingTarget(e.target)) return;

    const k = e.key;
    const low = k.toLowerCase();

    if (k === 'Escape') {
      if (panelOpen) {
        e.preventDefault();
        togglePanel(false);
        pillBtn.focus();
      }
      return;
    }

    if (k === '?' || (k === '/' && e.shiftKey)) {
      e.preventDefault();
      if (hudHidden) setHudHiddenState(false, false);
      togglePanel();
      return;
    }

    if (e.code === 'Space' || k === ' ') {
      e.preventDefault();
      const s = readState();
      const next = !s.paused;
      call('setPaused', next);
      showToast(next ? 'Simulation paused' : 'Simulation resumed', 'info');
      syncFromState(readState(), true);
      return;
    }

    if (low === 'm') {
      const s = readState();
      const next = !s.muted;
      call('setMuted', next);
      showToast(next ? 'Audio muted' : 'Audio unmuted', 'info');
      syncFromState(readState(), true);
    } else if (low === 'h') {
      setHudHiddenState(!hudHidden, true);
    } else if (low === 'f') {
      const s = readState();
      const next = s.cameraMode === 'orbit' ? 'director' : 'orbit';
      call('setCameraMode', next);
      showToast(next === 'orbit' ? 'Free-Cam enabled' : 'Director camera active', 'info');
      syncFromState(readState(), true);
    } else if (low === 'j') {
      const res = call('triggerJam');
      if (res === false) showToast('An incident is already active!', 'warn');
      else showToast('Conveyor jam triggered!', 'alert');
      syncFromState(readState(), true);
    } else if (low === 'p') {
      const res = call('triggerPaint');
      if (res === false) showToast('An incident is already active!', 'warn');
      else showToast('Paint booth spill triggered!', 'warn');
      syncFromState(readState(), true);
    } else if (low === 'l') {
      const res = call('launchSleigh');
      if (res === false) showToast('Sleigh is already away or loading!', 'info');
      else showToast('Sleigh cleared for takeoff!', 'success');
      syncFromState(readState(), true);
    } else if (low === 'w') {
      const res = call('whistleTrain');
      if (res !== false) showToast('All aboard! Choo-choo!', 'info');
    } else if (low === 'r') {
      call('resetOrbit');
      showToast('Camera view reset', 'info');
    } else if (k >= '1' && k <= '9') {
      const s = readState();
      const list = Array.isArray(s.shotList) ? s.shotList : [];
      const item = list[Number(k) - 1];
      if (item !== undefined) {
        const name = getShotName(item);
        call('setShot', name);
        showToast(`Shot ${k}: ${formatShotLabel(item)}`, 'info');
        syncFromState(readState(), true);
      }
    }
  }

  window.addEventListener('keydown', onKeydown);
  cleanups.push(() => window.removeEventListener('keydown', onKeydown));

  /* -------------------- Initial Sync -------------------- */
  if (detectOverlayQuery()) {
    setOverlay(true);
  }
  const initState = readState();
  lastJamActive = Boolean(initState.jamActive);
  lastPaintActive = Boolean(initState.paintActive);
  syncFromState(initState, true);

  function update(dt = 0.016) {
    if (disposed) return;
    pollAcc += Number.isFinite(dt) ? dt : 0.016;
    if (pollAcc < 0.1) return;
    pollAcc = 0;
    syncFromState(readState(), false);
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const fn of cleanups) fn();
    cleanups.length = 0;
    for (const t of toastTimers) clearTimeout(t);
    toastTimers.clear();
    dock.remove();
    hudRestoreBtn.remove();
    toastStack.remove();
    hudTycoonWrap.remove();
    hudChips.remove();
    document.body.classList.remove('sw-hud-hidden', 'sw-overlay-mode');
  }

  return {
    update,
    setOverlay,
    showToast,
    dispose
  };
}
