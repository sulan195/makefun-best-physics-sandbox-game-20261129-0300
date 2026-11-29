// Tumbleforge — boot and the one loop: fixed 1/120 s steps, event fan-out (audio, popups,
// slow-mo trigger), HUD refresh and the Three.js frame. ?shot=name&seed=N stages a screenshot
// scene, renders it, and sets window.__shotReady instead of running the loop.
import * as THREE from 'three';
import { addBody, addJoint, applyExplosion, bodyAt, contactManifold, stepWorld } from './physics.js';
import { createGame, loadChallenge, setGravityPreset, spawnPreset } from './world.js';
import { checkFeats, updateChallenge } from './modes.js';
import { createRenderer, renderFrame } from './render3d.js';
import { attachInput } from './input.js';
import { createAudio } from './audio.js';
import { addPopup, buildUI, refreshChallengePanel, showToast, updateHUD } from './ui.js';
import { stageShot, SHOT_CAMERAS } from './shots.js';

const STEP = 1 / 120;
const MAX_FRAME = 0.25;
const SAVE_KEY = 'tumbleforge-save-v1';

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : 1337;

const canvas = document.getElementById('game');
const status = document.getElementById('status');

function readBest() {
  try { return Number.parseInt(window.localStorage.getItem(SAVE_KEY) ?? '0', 10) || 0; } catch { return 0; }
}
function saveBest(value) {
  try { window.localStorage.setItem(SAVE_KEY, String(value)); } catch { /* private mode: best lasts the visit */ }
}

export function createApp(opts = {}) {
  const game = createGame({ seed: opts.seed ?? seed });
  game.best = readBest();
  const audio = createAudio();
  let view;
  try {
    view = createRenderer(canvas);
  } catch (err) {
    const fb = document.getElementById('fallback');
    if (fb) fb.style.display = 'flex';
    if (status) status.textContent = 'Tumbleforge needs WebGL.';
    return { game, view: null, error: err };
  }

  // Screen <-> world conversion through the renderer's camera (ray onto the z=0 plane).
  const raycaster = new THREE.Raycaster();
  function toWorld(px, py) {
    const rect = canvas.getBoundingClientRect();
    const nx = ((px - rect.left) / rect.width) * 2 - 1;
    const ny = -((py - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(new THREE.Vector2(nx, ny), view.camera);
    const origin = raycaster.ray.origin;
    const dir = raycaster.ray.direction;
    if (Math.abs(dir.z) < 1e-6) return { x: 0, y: 10 };
    const t = -origin.z / dir.z;
    return { x: origin.x + dir.x * t, y: origin.y + dir.y * t };
  }
  const vec = new THREE.Vector3();
  function project(x, y) {
    vec.set(x, y, 0).project(view.camera);
    const rect = canvas.getBoundingClientRect();
    return { x: ((vec.x + 1) / 2) * rect.width, y: ((1 - vec.y) / 2) * rect.height };
  }

  function placePart(part, x, y, angle) {
    const w = game.world;
    const snap = (v) => Math.round(v * 2) / 2;
    const sx = Math.max(-30, Math.min(30, snap(x)));
    const sy = Math.max(1, Math.min(34, snap(y)));
    let placed = null;
    if (part === 'anchor') {
      placed = addBody(w, { shape: 'box', x: sx, y: sy, w: 1, h: 1, material: 'steel', fixed: true, group: 'player' });
    } else if (part === 'beam' || part === 'plate' || part === 'girder') {
      const dims = part === 'beam' ? [4, 0.6] : part === 'plate' ? [3, 0.3] : [5, 0.5];
      const mat = part === 'girder' ? 'steel' : game.selectedMaterial;
      placed = addBody(w, { shape: 'box', x: sx, y: sy, w: dims[0], h: dims[1], angle, material: mat, group: 'player' });
    } else if (part === 'wheel') {
      placed = addBody(w, { shape: 'circle', x: sx, y: sy, r: 1.1, material: 'rubber', motor: { power: 10 }, group: 'player' });
    } else if (part === 'ball') {
      placed = addBody(w, { shape: 'circle', x: sx, y: sy, r: 0.9, material: 'boulder', group: 'player' });
    } else if (part === 'tnt') {
      placed = addBody(w, { shape: 'box', x: sx, y: sy, w: 1, h: 1, material: 'tnt', group: 'player' });
    } else if (part === 'balloon') {
      placed = addBody(w, { shape: 'circle', x: sx, y: sy, r: 1.2, material: 'balloon', group: 'player' });
    } else if (part === 'bumper') {
      placed = addBody(w, { shape: 'circle', x: sx, y: sy, r: 0.7, material: 'rubber', restitution: 0.95, group: 'player' });
    } else if (part === 'piston') {
      placed = addBody(w, { shape: 'box', x: sx, y: sy, w: 2, h: 0.6, angle, material: 'steel', group: 'player',
        userData: { piston: { extended: false, baseW: 2, extW: 3.8, at: w.time + 0.5 } } });
    }
    // Auto-weld: a placed part pin-joints to every player part / anchor it touches, at
    // the contact point — otherwise bridges are loose plates that scatter under a truck.
    // Ground slabs (group 'level') are excluded, so balls and wheels stay free to roll.
    if (placed && !placed.fixed) {
      const toLocal = (b, px, py) => {
        const dx = px - b.x, dy = py - b.y;
        const c = Math.cos(b.angle), s = Math.sin(b.angle);
        return { x: dx * c + dy * s, y: -dx * s + dy * c };
      };
      for (const other of [...w.bodies]) {
        if (other === placed || other.dead) continue;
        if (other.group !== 'player' && other.group !== 'anchor') continue;
        const ms = contactManifold(placed, other);
        if (!ms || ms.length === 0) continue;
        const p = ms[0];
        const la = toLocal(placed, p.px, p.py), lb = toLocal(other, p.px, p.py);
        addJoint(w, { kind: 'pin', a: placed.id, b: other.id, ax: la.x, ay: la.y, bx: lb.x, by: lb.y, rest: 0 });
      }
    }
    audio.play('thunk', { volume: 0.5 });
  }

  function doAction(action) {
    const w = game.world;
    if (action === 'go') {
      if (game.challengeState) game.challengeState.started = true;
      w.motorOn = true;
      if (game.challenge === 'catapult') {
        const arm = w.bodies.find((b) => b.group === 'catapult' && b.shape === 'box');
        if (arm) { arm.av = 14; }
      }
      audio.play('whoosh');
    } else if (action === 'wrecking') {
      spawnPreset(game, 'wreckingBall');
      showToast(game, 'Wrecking ball dropped!');
      audio.play('whoosh');
    } else if (action === 'bomb') {
      const c = game.cursor || { x: 0, y: 12 };
      applyExplosion(w, c.x, c.y, 6, 900);
      audio.play('boom');
    } else if (action === 'quake') {
      for (let i = 0; i < 3; i++) {
        applyExplosion(w, -18 + i * 18, 2, 8, 500);
      }
      audio.play('boom', { volume: 0.7 });
      showToast(game, 'Earthquake!');
    } else if (action === 'slowmo') {
      game.slowMo = game.slowMo < 1 ? 1 : 0.25;
      showToast(game, game.slowMo < 1 ? 'Collapse Cam: slow-motion ON' : 'Slow-motion OFF');
    } else if (action === 'reset') {
      loadChallenge(game, game.challenge);
      showToast(game, 'Scene reset.');
    } else if (action === 'pause') {
      game.paused = !game.paused;
      showToast(game, game.paused ? 'Paused.' : 'Playing.');
    } else if (action === 'mute') {
      game.muted = !game.muted;
      audio.setMuted(game.muted);
    } else if (action === 'gravityCycle') {
      const order = ['earth', 'moon', 'zero', 'jupiter'];
      const next = order[(order.indexOf(game.gravityPreset) + 1) % order.length];
      setGravityPreset(game, next);
      const grav = document.getElementById('grav-select');
      if (grav) grav.value = next;
      showToast(game, `Gravity: ${next[0].toUpperCase() + next.slice(1)}`);
    } else if (action === 'rotate') {
      // Ghost rotation is tracked in input.js; nothing to do here.
    }
  }

  buildUI(game, {
    onSelectPart: (id) => { game.selectedPart = id; },
    onSelectMaterial: (m) => { game.selectedMaterial = m; },
    onSelectGravity: (g) => { setGravityPreset(game, g); showToast(game, `Gravity: ${g}`); },
    onWind: (v) => { game.world.wind = v; game.wind = v; },
    onChallenge: (id) => {
      loadChallenge(game, id);
      refreshChallengePanel(game);
      showToast(game, `${id[0].toUpperCase() + id.slice(1)} loaded — build, then press GO.`);
    },
    onAction: (a) => doAction(a),
    onMute: () => doAction('mute'),
  }, project);

  attachInput(canvas, game, {
    audioUnlock: () => audio.unlock(),
    onPlace: (part, x, y, angle) => placePart(part, x, y, angle),
    onDelete: (x, y) => {
      const b = bodyAt(game.world, x, y);
      if (b && !b.fixed) {
        b.dead = true;
        game.world.debris += 1;
        audio.play('pop');
      }
    },
    onJoint: (kind, from, to) => {
      const a = bodyAt(game.world, from.x, from.y);
      const b = bodyAt(game.world, to.x, to.y);
      if (a && b && a !== b) {
        addJoint(game.world, { kind, a: a.id, b: b.id });
        audio.play('click');
      }
    },
    onDrive: (dir) => {
      game.world.motorOn = dir !== 0;
      for (const b of game.world.bodies) {
        if (b.motor) b.motor.dir = dir === 0 ? 1 : dir;
      }
    },
    onKey: (action) => doAction(action),
    onZoom: (factor) => { view.zoom = Math.max(0.6, Math.min(1.8, view.zoom * factor)); view.fitCamera(); },
    onPan: (dx, dy) => {
      view.panX = Math.max(-12, Math.min(12, view.panX - dx * 0.03));
      view.panY = Math.max(-6, Math.min(8, view.panY + dy * 0.03));
      view.fitCamera();
    },
  }, toWorld);

  // Title screen backdrop: a starter tower + wrecking ball, already mid-life.
  spawnPreset(game, 'starterTower');
  spawnPreset(game, 'wreckingBall');

  function consumeEvents() {
    const w = game.world;
    let bigBreak = false;
    for (const ev of w.events) {
      if (ev.type === 'break') { audio.play('snap', { volume: 0.6 }); bigBreak = true; }
      else if (ev.type === 'explode') { audio.play('boom'); bigBreak = true; }
      else if (ev.type === 'collide' && ev.speed > 10) audio.play('thunk', { volume: 0.4 });
      else if (ev.type === 'land') audio.play('thunk', { volume: 0.25 });
      else if (ev.type === 'score') addPopup(game, ev.x, ev.y, ev.label);
      else if (ev.type === 'snap') audio.play('creak', { volume: 0.4 });
    }
    if (bigBreak && game.slowMo === 1 && w.debris > 0 && game.challenge !== 'bridge') {
      // Collapse Cam: a big break briefly drops into slow motion on its own.
      game.slowMo = 0.25;
      setTimeout(() => { if (game.slowMo < 1) game.slowMo = 1; }, 900);
    }
    const feats = checkFeats(game);
    for (const f of feats) showToast(game, `Feat unlocked: ${f}`);
    w.events.length = 0;
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - (frame._last ?? now)) / 1000, MAX_FRAME);
    frame._last = now;
    if (!game.paused) {
      let acc = (frame._acc ?? 0) + dt * game.slowMo;
      let n = 0;
      while (acc >= STEP && n < 8) {
        stepWorld(game.world, STEP);
        updateChallenge(game, STEP);
        // Consume events EVERY step: updateChallenge scores each 'break' event, so
        // leaving them in world.events until after the loop re-scores the same break
        // once per step in the frame (2–8x score inflation, bridge stars deflated).
        consumeEvents();
        acc -= STEP;
        n += 1;
      }
      frame._acc = acc;
      game.time += dt;
    }
    game.fps = dt > 0 ? Math.round(1 / Math.max(dt, 1 / 240)) : 60;
    updateHUD(game);
    renderFrame(view, game, dt);
    if (game.score > game.best) { game.best = game.score; saveBest(game.best); }
  }

  function runShot(name) {
    // Frame the action above the toolbar (see SHOT_CAMERAS in shots.js).
    const cam = SHOT_CAMERAS[name] || SHOT_CAMERAS.build;
    view.zoom = cam.zoom; view.panX = cam.panX; view.panY = cam.panY;
    view.fitCamera();
    stageShot(game, name, seed, () => {
      // Turn staged score events into visible popups (addPopup lives in consumeEvents;
      // the shot path never runs the live frame loop, so nothing else consumes them).
      consumeEvents();
      updateHUD(game);
      renderFrame(view, game, 1 / 60);
      renderFrame(view, game, 1 / 60);
      window.__shotReady = true;
    });
  }

  if (shotName) runShot(shotName);
  else {
    if (status) status.textContent = 'Tumbleforge. Build with the toolbar, break it with the wrecking ball.';
    window.addEventListener('resize', () => view.fitCamera());
    requestAnimationFrame(frame);
  }
  return { game, view };
}

export function boot() {
  return createApp({});
}

if (typeof window !== 'undefined' && !window.__tumbleforgeBooted) {
  window.__tumbleforgeBooted = true;
  boot();
}
