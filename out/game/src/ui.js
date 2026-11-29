// Tumbleforge — HUD, toolbar, challenge panel, score popups and toasts (DOM only, no physics).

import { CHALLENGES } from './modes.js';
import { PARTS } from './world.js';

const PART_LABELS = {
  beam: 'Beam', plate: 'Plate', girder: 'Girder', wheel: 'Wheel', ball: 'Ball', tnt: 'TNT',
  balloon: 'Balloon', rope: 'Rope', spring: 'Spring', piston: 'Piston', bumper: 'Bumper', anchor: 'Anchor',
};

let projectFn = null;
let lastHud = {};

export function buildUI(game, hooks, project) {
  projectFn = project || null;

  const row = document.getElementById('part-row');
  row.innerHTML = '';
  PARTS.forEach((part, i) => {
    const btn = document.createElement('button');
    btn.textContent = `${PART_LABELS[part.id] || part.id} [${(i + 1) % 10}]`;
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

export function refreshChallengePanel(game) {
  document.querySelectorAll('#chal-list .chal').forEach((btn) => {
    const id = btn.dataset.chal;
    const stars = (game.stars && game.stars[id]) || 0;
    const starEl = btn.querySelector('.stars');
    if (starEl) starEl.textContent = '★'.repeat(stars) + '☆'.repeat(Math.max(0, 3 - stars));
    btn.classList.toggle('active', game.challenge === id);
  });
  const goal = document.getElementById('chal-goal');
  if (goal) {
    const c = CHALLENGES.find((x) => x.id === game.challenge);
    goal.textContent = c ? `${c.name} — ${c.goal}` : 'Free Play — build anything, break everything.';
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
  setText('hud-fps', String(game.fps || 60));
  const badge = document.getElementById('slowmo-badge');
  if (badge) badge.classList.toggle('on', game.slowMo < 1);
  const muteBtn = document.getElementById('btn-mute');
  if (muteBtn) muteBtn.textContent = game.muted ? '🔇 Muted' : '🔊 Sound';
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
