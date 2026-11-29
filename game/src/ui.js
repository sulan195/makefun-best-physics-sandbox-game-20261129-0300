// Tumbleforge — HUD, toolbar, challenge panel, score popups and toasts (DOM only, no physics).

import { CHALLENGES, FEATS, starStatus } from './modes.js';
import { PARTS } from './world.js';

const PART_LABELS = {
  beam: 'Beam', plate: 'Plate', girder: 'Girder', wheel: 'Wheel', ball: 'Ball', tnt: 'TNT',
  balloon: 'Balloon', rope: 'Rope', spring: 'Spring', piston: 'Piston', bumper: 'Bumper', anchor: 'Anchor',
};
// Displayed key hints match input.js exactly: 1-9, then 0, -, = for parts 10-12.
const PART_KEY_HINTS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-', '='];
// Material colour chip per part (mirrors MATERIALS in physics.js) so the palette
// reads at a glance, the way rival part bins do.
const PART_CHIPS = {
  beam: '#e29b4c', plate: '#e29b4c', girder: '#a8c0d8', wheel: '#8a76b8', ball: '#9c9084',
  tnt: '#ff3b2f', balloon: '#ff4d94', rope: '#f5d79c', spring: '#62e8ff', piston: '#a8c0d8',
  bumper: '#8a76b8', anchor: '#a8c0d8',
};

// Pictogram per part (Rivet / Foundry & Fulcrum language: the palette is read
// by shape, not by colour chip). Simple stroke/fill glyphs in the part's chip
// colour, drawn in a 24x18 box.
const PART_ICONS = {
  beam: (c) => `<rect x="2" y="7" width="20" height="4.4" rx="1" fill="${c}"/><circle cx="6" cy="9.2" r="0.9" fill="#14100c" opacity="0.55"/><circle cx="18" cy="9.2" r="0.9" fill="#14100c" opacity="0.55"/>`,
  plate: (c) => `<rect x="2" y="9.6" width="20" height="2.8" rx="1" fill="${c}"/><path d="M6 12.4v2.6M18 12.4v2.6" stroke="${c}" stroke-width="1.8" stroke-linecap="round"/>`,
  girder: (c) => `<rect x="3" y="2.8" width="18" height="2.6" fill="${c}"/><rect x="3" y="12.6" width="18" height="2.6" fill="${c}"/><rect x="10.7" y="5.4" width="2.6" height="7.2" fill="${c}"/>`,
  wheel: (c) => `<circle cx="12" cy="9" r="6.3" fill="none" stroke="${c}" stroke-width="2"/><path d="M12 2.7v12.6M5.7 9h12.6M7.5 4.5l9 9M16.5 4.5l-9 9" stroke="${c}" stroke-width="1.3"/><circle cx="12" cy="9" r="1.7" fill="${c}"/>`,
  ball: (c) => `<circle cx="12" cy="9" r="6.6" fill="${c}"/><circle cx="9.4" cy="6.2" r="2.1" fill="#ffffff" opacity="0.38"/>`,
  tnt: (c) => `<rect x="5.6" y="4.6" width="3.6" height="9.8" fill="${c}"/><rect x="10.2" y="3.4" width="3.6" height="11" fill="${c}"/><rect x="14.8" y="4.6" width="3.6" height="9.8" fill="${c}"/><path d="M4.6 9.4h14.8" stroke="#fff6e5" stroke-width="1.7"/><path d="M12 3.4V1.6" stroke="#ffd166" stroke-width="1.4" stroke-linecap="round"/>`,
  balloon: (c) => `<ellipse cx="12" cy="6.6" rx="5.2" ry="5.4" fill="${c}"/><path d="M10.9 11.8h2.2l-1.1 1.8z" fill="${c}"/><path d="M12 13.8c-1.5 1.1 1.5 1.7 0 3" fill="none" stroke="${c}" stroke-width="1.3" stroke-linecap="round"/>`,
  rope: (c) => `<path d="M2.5 11.5c3.2-6.5 6.3 6.5 9.5 0s6.3 6.5 9.5 0" fill="none" stroke="${c}" stroke-width="2" stroke-linecap="round"/>`,
  spring: (c) => `<path d="M2.5 9l3-4.2 3 8.4 3-8.4 3 8.4 3-8.4 2.5 4.2" fill="none" stroke="${c}" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round"/>`,
  piston: (c) => `<rect x="2" y="6.2" width="9" height="5.6" fill="${c}"/><rect x="11" y="7.9" width="6.6" height="2.2" fill="${c}" opacity="0.75"/><path d="M18.6 5.6l3 3.4-3 3.4" fill="none" stroke="${c}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>`,
  bumper: (c) => `<circle cx="12" cy="9" r="6.5" fill="${c}"/><circle cx="12" cy="9" r="3" fill="#14100c" opacity="0.5"/><circle cx="9.6" cy="6.4" r="1.5" fill="#ffffff" opacity="0.35"/>`,
  anchor: (c) => `<circle cx="12" cy="3" r="1.6" fill="none" stroke="${c}" stroke-width="1.7"/><path d="M12 4.6V15M7.6 6.8h8.8M5.4 10.6c.8 3 3.4 4.8 6.6 4.8s5.8-1.8 6.6-4.8M5.4 10.6l-.4 2.6M5.4 10.6l2.5.8M18.6 10.6l.4 2.6M18.6 10.6l-2.5.8" fill="none" stroke="${c}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`,
};

let projectFn = null;
let uiHooks = null;
let lastHud = {};

export function buildUI(game, hooks, project) {
  projectFn = project || null;
  uiHooks = hooks || null;

  const row = document.getElementById('part-row');
  row.innerHTML = '';
  PARTS.forEach((part, i) => {
    const btn = document.createElement('button');
    btn.className = 'part-tile';
    const chip = document.createElement('span');
    chip.className = 'tile-swatch';
    const icon = PART_ICONS[part.id];
    chip.innerHTML = icon
      ? `<svg viewBox="0 0 24 18" aria-hidden="true">${icon(PART_CHIPS[part.id] || '#888')}</svg>`
      : '';
    const lab = document.createElement('span');
    lab.className = 'tile-label';
    lab.textContent = PART_LABELS[part.id] || part.id;
    const price = document.createElement('span');
    price.className = 'tile-price';
    price.textContent = part.cost != null ? `$${part.cost}` : '';
    const key = document.createElement('span');
    key.className = 'tile-key';
    key.textContent = PART_KEY_HINTS[i] || '';
    btn.appendChild(chip);
    btn.appendChild(lab);
    btn.appendChild(price);
    btn.appendChild(key);
    btn.dataset.part = part.id;
    btn.title = part.desc || part.id;
    btn.addEventListener('click', () => {
      if (hooks.onSelectPart) hooks.onSelectPart(part.id);
      markSelected(game);
    });
    row.appendChild(btn);
  });
  markSelected(game);

  const mat = document.getElementById('mat-select');
  if (mat) mat.addEventListener('change', () => hooks.onSelectMaterial && hooks.onSelectMaterial(mat.value));
  const grav = document.getElementById('grav-select');
  if (grav) grav.addEventListener('change', () => hooks.onSelectGravity && hooks.onSelectGravity(grav.value));
  const wind = document.getElementById('wind-range');
  const windVal = document.getElementById('wind-val');
  if (wind) wind.addEventListener('input', () => {
    if (windVal) windVal.textContent = wind.value;
    if (hooks.onWind) hooks.onWind(Number(wind.value));
  });

  const bind = (id, action) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('click', () => hooks.onAction && hooks.onAction(action));
  };
  bind('btn-go', 'go');
  bind('btn-wreck', 'wrecking');
  bind('btn-bomb', 'bomb');
  bind('btn-quake', 'quake');
  bind('btn-slow', 'slowmo');
  bind('btn-stress', 'stress');
  bind('btn-blueprint', 'blueprint');
  bind('btn-undo', 'undo');
  bind('btn-reset', 'reset');
  bind('btn-pause', 'pause');
  bind('btn-mute', 'mute');

  const list = document.getElementById('chal-list');
  if (list) {
    list.innerHTML = '';
    CHALLENGES.forEach((c) => {
      const btn = document.createElement('button');
      btn.className = 'chal';
      btn.dataset.chal = c.id;
      btn.innerHTML = `<span>${c.name}</span><span class="stars"></span>`;
      btn.addEventListener('click', () => hooks.onChallenge && hooks.onChallenge(c.id));
      list.appendChild(btn);
    });
  }
  refreshChallengePanel(game);
}

function markSelected(game) {
  document.querySelectorAll('#part-row button').forEach((b) => {
    b.classList.toggle('active', b.dataset.part === game.selectedPart);
  });
}

const MODE_TAGS = {
  bridge: 'Trial 01 · Through the Gap', rocket: 'Trial 02 · Into the Sky',
  tower: 'Trial 03 · Stand & Fall', free: 'The Open Yard',
};

// In-scene place tags (Rivet Weather's "Test Site — The Copper Divide").
const MODE_PLACES = {
  bridge: 'Test Site — The Dry Divide', rocket: 'Test Site — The Shallows',
  tower: 'Test Site — The Foundry', free: 'The Open Yard',
};

// Title / menu screen: mode cards for every challenge (with the player's stars),
// rising ember motes, and pause/resume plumbing. DOM only — the sim waits paused
// behind the plate until a mode is picked.
export function buildMenu(game, hooks) {
  const menu = document.getElementById('menu');
  if (!menu) return { open() {}, close() {} };
  const cards = document.getElementById('menu-cards');
  const resume = document.getElementById('menu-resume');
  const best = document.getElementById('menu-best');
  let started = false;

  for (let i = 0; i < 16; i++) {
    const e = document.createElement('span');
    e.className = 'ember';
    const size = 3 + Math.random() * 5;
    e.style.width = `${size}px`;
    e.style.height = `${size}px`;
    e.style.left = `${4 + Math.random() * 92}%`;
    e.style.animationDuration = `${7 + Math.random() * 9}s`;
    e.style.animationDelay = `${-Math.random() * 12}s`;
    menu.appendChild(e);
  }

  function renderCards() {
    if (!cards) return;
    cards.innerHTML = '';
    CHALLENGES.forEach((c) => {
      const stars = (game.stars && game.stars[c.id]) || 0;
      const btn = document.createElement('button');
      btn.className = 'mode-card';
      btn.innerHTML = `<span class="mc-tag">${MODE_TAGS[c.id] || ''}</span>`
        + `<span class="mc-name">${c.name}</span>`
        + `<span class="mc-goal">${c.goal}</span>`
        + `<span class="mc-foot"><span class="mc-stars">${'★'.repeat(stars)}${'☆'.repeat(Math.max(0, 3 - stars))}</span><span class="mc-play">▶ PLAY</span></span>`;
      btn.addEventListener('click', () => { started = true; close(); if (hooks.onPick) hooks.onPick(c.id); });
      cards.appendChild(btn);
    });
    // Eighth card fills the 4x2 grid: the feat track (real content, not a mode).
    const featsCard = document.createElement('div');
    featsCard.className = 'mode-card';
    featsCard.style.cursor = 'default';
    featsCard.innerHTML = `<span class="mc-tag">Mastery</span>`
      + `<span class="mc-name">Forge Feats</span>`
      + `<span class="mc-goal">${FEATS.map((f) => f.name).join(' · ')}</span>`
      + `<span class="mc-foot"><span class="mc-stars">${game.feats.size}/${FEATS.length} EARNED</span><span class="mc-play">TRACKED ★</span></span>`;
    cards.appendChild(featsCard);
    if (best) best.textContent = String(game.best || 0);
  }
  function open() {
    renderCards();
    menu.classList.remove('hidden');
    game.paused = true;
    if (resume) resume.style.display = started ? '' : 'none';
  }
  function close() {
    menu.classList.add('hidden');
    game.paused = false;
  }
  if (resume) resume.addEventListener('click', close);
  const menuBtn = document.getElementById('btn-menu');
  if (menuBtn) menuBtn.addEventListener('click', open);
  renderCards();
  return { open, close };
}

// Contextual mission actions: each mode's card carries its own verbs, wired to
// the same action handlers as the workbench buttons.
const CHAL_ACTIONS = {
  bridge: [{ action: 'go', label: 'Drive the Truck', primary: true }],
  rocket: [{ action: 'go', label: 'LAUNCH', primary: true }],
  tower: [{ action: 'wrecking', label: 'Drop the Wrecking Ball', primary: true }],
  free: [{ action: 'wrecking', label: 'Wrecking Ball', primary: true }],
};

export function refreshChallengePanel(game) {  document.querySelectorAll('#chal-list .chal').forEach((btn) => {
    const id = btn.dataset.chal;
    const stars = (game.stars && game.stars[id]) || 0;
    const starEl = btn.querySelector('.stars');
    // Open Yard has no stars by design — showing a star row on its tab
    // contradicts its own mission card ("No stars in the yard").
    if (starEl) starEl.textContent = id === 'free' ? '' : '★'.repeat(stars) + '☆'.repeat(Math.max(0, 3 - stars));
    btn.classList.toggle('active', game.challenge === id);
  });
  const goal = document.getElementById('chal-goal');
  if (goal) {
    const c = CHALLENGES.find((x) => x.id === game.challenge);
    goal.textContent = c ? c.goal : 'Free Play — build anything, break everything.';
    const nameEl = document.getElementById('chal-name');
    if (nameEl) nameEl.textContent = c ? c.name : 'Free Play';
    const kickEl = document.getElementById('chal-kicker');
    if (kickEl) kickEl.textContent = c ? (MODE_TAGS[c.id] || '') : '';
    const tagEl = document.getElementById('stage-tag');
    if (tagEl) tagEl.textContent = c ? (MODE_PLACES[c.id] || '') : '';
    const howEl = document.getElementById('chal-howto');
    if (howEl) howEl.textContent = c ? (c.howto || '') : '';
    const obEl = document.getElementById('chal-obstacle');
    if (obEl) obEl.textContent = c && c.obstacle ? `⚠ ${c.obstacle}` : '';
  }
  const actions = document.getElementById('chal-actions');
  if (actions) {
    actions.innerHTML = '';
    for (const def of CHAL_ACTIONS[game.challenge] || []) {
      const b = document.createElement('button');
      b.className = def.primary ? 'chal-act primary' : 'chal-act';
      b.textContent = def.label;
      b.addEventListener('click', () => uiHooks && uiHooks.onAction && uiHooks.onAction(def.action));
      actions.appendChild(b);
    }
  }
}

function setText(id, value) {
  if (lastHud[id] === value) return;
  lastHud[id] = value;
  const el = document.getElementById(id);
  if (el) el.textContent = value;
}

export function updateHUD(game) {
  setText('hud-score', String(game.score));
  setText('hud-best', String(game.best || 0));
  const c = CHALLENGES.find((x) => x.id === game.challenge);
  setText('hud-chal', c ? c.name : 'Free Play');
  const t = Math.floor(game.time || 0);
  setText('hud-time', `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`);
  setText('hud-debris', String(game.world.debris || 0));
  setText('hud-grav', game.gravityPreset ? game.gravityPreset[0].toUpperCase() + game.gravityPreset.slice(1) : 'Earth');
  // Status strip (labelled columns + stress gauge): real counts from the
  // running simulation — the credibility block rival sandboxes show.
  let bodies = 0;
  let ke = 0;
  for (const b of game.world.bodies) {
    if (b.dead) continue;
    // PARTS counts live, unfixed bodies only: the fixed level slabs (ground,
    // cliffs, pad) are scenery, and counting them made empty modes read
    // "PARTS 1" and the rocket read 12 instead of its 6 stack parts.
    if (!b.fixed) bodies += 1;
    if (!b.fixed) ke += 0.5 * b.mass * (b.vx * b.vx + b.vy * b.vy) + 0.5 * b.inertia * b.av * b.av;
  }
  let joints = 0;
  for (const j of game.world.joints) if (!j.dead) joints += 1;
  setText('tele-parts', String(bodies));
  setText('tele-joints', String(joints));
  setText('tele-ke', `${Math.round(ke).toLocaleString('en-US')} J`);
  const stressPct = Math.min(999, Math.round((game._maxJointStrain ?? 0) * 100));
  setText('tele-stress', `${stressPct}%`);
  // Budget remaining (economy): infinite in Free Play, dollars elsewhere.
  const remaining = (game.budget ?? Infinity) - (game.spent ?? 0);
  setText('tele-budget', Number.isFinite(remaining) ? `$${Math.max(0, remaining)}/$${game.budget}` : '∞');
  const budgetEl = document.getElementById('tele-budget');
  if (budgetEl && Number.isFinite(remaining)) {
    budgetEl.style.color = remaining <= 0 ? '#f87171' : remaining < (game.budget * 0.2) ? '#fbbf24' : '';
  }
  const statusEl = document.getElementById('tele-status');
  const simulating = !game.paused && (game.time || 0) > 0;
  setText('tele-status', game.paused ? 'Paused' : (simulating ? 'Simulating' : 'Ready'));
  if (statusEl) statusEl.className = game.paused ? 'st-paused' : (simulating ? 'st-sim' : 'st-ready');
  const fill = document.getElementById('tele-gauge-fill');
  if (fill) fill.style.width = `${Math.min(100, stressPct)}%`;
  const badge = document.getElementById('slowmo-badge');
  if (badge) badge.classList.toggle('on', game.slowMo < 1);
  const slowBtn = document.getElementById('btn-slow');
  if (slowBtn) slowBtn.classList.toggle('active', game.slowMo < 1);
  const pauseBtn = document.getElementById('btn-pause');
  if (pauseBtn) pauseBtn.classList.toggle('active', !!game.paused);
  const goBtn = document.getElementById('btn-go');
  if (goBtn) goBtn.classList.toggle('active', !game.paused && (game.time || 0) > 0);
  const undoBtn = document.getElementById('btn-undo');
  if (undoBtn) undoBtn.disabled = !(game.undoStack && game.undoStack.length);
  const muteBtn = document.getElementById('btn-mute');
  if (muteBtn) muteBtn.innerHTML = game.muted
    ? '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4z" fill="currentColor" stroke="none"/><path d="M16 9.5l5 5M21 9.5l-5 5"/></svg> Muted'
    : '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4z" fill="currentColor" stroke="none"/><path d="M15.5 9.5a4 4 0 010 5M18 7a7.5 7.5 0 010 10"/></svg> Sound';
  const stressBtn = document.getElementById('btn-stress');
  if (stressBtn) stressBtn.classList.toggle('active', !!game.stressView);
  const bpBtn = document.getElementById('btn-blueprint');
  if (bpBtn) bpBtn.classList.toggle('active', !!game.blueprintView);
  // Mission progress — the one number the mode is about, always visible in
  // the mission card (the pack standard both review panels demanded).
  let prog = '';
  const w = game.world;
  if (game.challenge === 'tower') {
    // Display height spans the starter tower + player parts (the win check in
    // modes.js counts player parts only — display must not lie about either).
    let top = 0;
    for (const b of w.bodies) {
      if (b.dead || (b.group !== 'player' && b.group !== 'tower')) continue;
      const h = b.y + (b.shape === 'circle' ? b.r : b.h / 2);
      if (h > top) top = h;
    }
    prog = `HEIGHT ${top.toFixed(1)} / 12 · HOLD ${(game._towerHold ?? 0).toFixed(1)} / 10s`;
  } else if (game.challenge === 'bridge') {
    const ch = game.truck && w.bodies.find((b) => b.id === game.truck.chassisId);
    const dist = ch ? Math.max(0, Math.min(25, ch.x + 16)) : 0;
    prog = `TRUCK ${dist.toFixed(0)} / 25 m · BREAKS ${game._bridgeBroken ?? 0}`;
  } else if (game.challenge === 'domino') {
    prog = `DOMINOES ${game._dominoFallen ?? 0} / 12`;
  } else if (game.challenge === 'catapult') {
    const boulder = w.bodies.find((b) => b.group === 'catapult' && b.shape === 'circle');
    const targets = w.bodies.filter((b) => b.group === 'target');
    const smashed = targets.length - targets.filter((t) => !t.dead).length;
    // THROW is measured from the boulder's rest position in the cup: the old
    // absolute reading (x + 24) showed "THROW 6 m" before anything launched.
    if (boulder && game._boulderHomeX === undefined) game._boulderHomeX = boulder.x;
    const dist = boulder ? Math.max(0, Math.round(boulder.x - (game._boulderHomeX ?? boulder.x))) : 0;
    prog = `THROW ${dist} m · TARGETS ${smashed} / ${targets.length || 3}`;
  } else if (game.challenge === 'derby') {
    prog = `TIME LEFT ${Math.max(0, Math.ceil(20 - (game._derbyElapsed ?? 0)))}s · DEBRIS PTS ${game._derbyDebrisScore ?? 0}`;
  } else if (game.challenge === 'rocket') {
    const core = game.rocket && w.bodies.find((b) => b.id === game.rocket.coreId);
    const alt = core && !core.dead ? Math.max(0, core.y) : 0;
    const wave = game.challengeState?.waveBroken ? 'WAVE BROKE' : `WAVE ${Math.max(0, Math.ceil(50 - (game.challengeState?.elapsed ?? 0)))}s`;
    prog = `ALT ${alt.toFixed(0)} · PEAK ${Math.max(game._rocketPeak ?? 0, alt).toFixed(0)} / 34 · ${wave}`;
  }
  setText('chal-progress', prog);
  // GOALS list: every star is a named rule with a live state (met/failed/
  // pending) — the clarity the user demanded after the Tidewright card.
  const goalsEl = document.getElementById('chal-goals');
  if (goalsEl) {
    const rows = starStatus(game);
    const html = rows.map((r) => `<div class="goal-row ${r.state}"><span class="gstar">★</span><span class="glabel">${r.label}</span><span class="gstate">${r.state === 'met' ? '✓' : r.state === 'failed' ? '✕' : ''}</span></div>`).join('');
    if (goalsEl._html !== html) { goalsEl._html = html; goalsEl.innerHTML = html; }
  }
  syncResultBanner(game);
}

// Big result banner: shown once per finished challenge with the run's real
// numbers, then dismissed (a new result or a scene reset replaces it).
let bannerKey = null;
let bannerTimer = null;
function syncResultBanner(game) {
  const banner = document.getElementById('result-banner');
  if (!banner) return;
  const r = game.result;
  if (!r) {
    if (bannerKey !== null) {
      bannerKey = null;
      banner.classList.remove('show');
      if (bannerTimer) { clearTimeout(bannerTimer); bannerTimer = null; }
    }
    return;
  }
  const key = `${r.challenge}|${r.stars}|${r.score}|${Math.round(r.time)}`;
  if (key === bannerKey) return;
  bannerKey = key;
  const title = document.getElementById('rb-title');
  const stars = document.getElementById('rb-stars');
  const stats = document.getElementById('rb-stats');
  if (title) title.textContent = `${r.name.toUpperCase()} — COMPLETE!`;
  if (stars) stars.textContent = '★'.repeat(r.stars) + '☆'.repeat(Math.max(0, 3 - r.stars));
  if (stats) {
    const t = Math.floor(r.time || 0);
    const time = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
    const spent = Number.isFinite(game.budget) ? ` · SPENT $${r.spent}` : '';
    stats.textContent = `SCORE ${Number(r.score).toLocaleString('en-US')} · TIME ${time} · PARTS BROKEN ${r.debris}${spent}`;
  }
  banner.classList.add('show');
  if (bannerTimer) clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => { banner.classList.remove('show'); }, 8000);
}

let toastTimer = null;
export function showToast(game, msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.style.display = 'block';
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.style.display = 'none'; }, 3000);
}

export function addPopup(game, x, y, text) {
  const layer = document.getElementById('popups');
  if (!layer) return;
  if (layer.childElementCount >= 8) layer.firstChild.remove();
  const el = document.createElement('div');
  el.className = 'popup';
  el.textContent = text;
  if (projectFn) {
    const p = projectFn(x, y);
    el.style.left = `${p.x}px`;
    el.style.top = `${p.y}px`;
  } else {
    el.style.left = '50%';
    el.style.top = '40%';
  }
  layer.appendChild(el);
  setTimeout(() => el.remove(), 1300);
}
