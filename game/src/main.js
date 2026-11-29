// Tumbleforge — boot and the one loop: fixed 1/120 s steps, event fan-out (audio, popups,
// slow-mo trigger), HUD refresh and the flat-illustration frame. ?shot=name&seed=N stages a
// screenshot scene, renders it, and sets window.__shotReady instead of running the loop.
import { addBody, addJoint, applyExplosion, bodyAt, contactManifold, stepWorld } from './physics.js';
import { createGame, loadChallenge, setGravityPreset, spawnPreset, PARTS, driveCatapult } from './world.js';
import { checkFeats, updateChallenge, CHALLENGES } from './modes.js';
import { createRenderer, renderFrame } from './render2d.js';
import { attachInput } from './input.js';
import { createAudio } from './audio.js';
import { addPopup, buildMenu, buildUI, refreshChallengePanel, showToast, updateHUD } from './ui.js';
import { stageShot, SHOT_CAMERAS } from './shots.js';

const STEP = 1 / 120;
const MAX_FRAME = 0.25;
const SAVE_KEY = 'tumbleforge-save-v1';

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : 1337;
const stepsParam = Number.parseInt(params.get('steps') ?? '', 10);
const shotSteps = Number.isInteger(stepsParam) ? stepsParam : null;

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
  window.__tfAudio = audio; // probe handle (audio state checks in tests)
  window.__tfGame = game; // probe handle (input/physics checks in tests)
  let view;
  try {
    view = createRenderer(canvas);
    window.__tfView = view; // probe handle (coordinate checks in tests)
  } catch (err) {
    const fb = document.getElementById('fallback');
    if (fb) fb.style.display = 'flex';
    if (status) status.textContent = 'Tumbleforge could not start its canvas.';
    return { game, view: null, error: err };
  }

  // Screen <-> world conversion through the renderer's affine camera.
  function toWorld(px, py) {
    const rect = canvas.getBoundingClientRect();
    const bx = ((px - rect.left) / rect.width) * canvas.width;
    const by = ((py - rect.top) / rect.height) * canvas.height;
    return view.screenToWorld(bx, by);
  }
  function project(x, y) {
    const rect = canvas.getBoundingClientRect();
    const s = view.worldToScreen(x, y);
    return { x: (s.x / canvas.width) * rect.width, y: (s.y / canvas.height) * rect.height };
  }

  // Undo (build edits only): ONE structuredClone of the whole coupled state —
  // bodies, joints, debris, the world clock, the build spend, the truck/rocket
  // references and the challenge progress — captured BEFORE a place/delete/
  // joint and committed only when the edit actually lands (Carbon review,
  // 30 Nov: a partial snapshot boundary is what corrupts vehicles and
  // challenges; the coupled state must travel together). The id counters are
  // deliberately NOT in the snapshot: they stay monotonic, so a part placed
  // after an undo never reuses the id of a part that was undone away, while
  // restored bodies/joints keep their snapshot ids. Queued world events are
  // cleared on restore; the solver keeps no cross-step caches to flush (its
  // Maps are per-step locals). The stack clears whenever a mode (re)loads
  // (see spawnStarter), so a snapshot never spans two trials.
  function captureUndo() {
    try {
      const w = game.world;
      return structuredClone({
        bodies: w.bodies,
        joints: w.joints,
        debris: w.debris ?? 0,
        time: w.time,
        spent: game.spent ?? 0,
        truck: game.truck ?? null,
        rocket: game.rocket ?? null,
        challenge: game.challengeState ?? null,
      });
    } catch { return null; }
  }
  function commitUndo(snap) {
    if (!snap) return;
    (game.undoStack ??= []).push(snap);
    if (game.undoStack.length > 40) game.undoStack.shift();
  }
  function doUndo() {
    const snap = (game.undoStack || []).pop();
    if (!snap) { showToast(game, 'Nothing to undo.'); return; }
    const w = game.world;
    w.bodies = snap.bodies;
    w.joints = snap.joints;
    w.debris = snap.debris;
    w.time = snap.time;
    w.events.length = 0;
    game.spent = snap.spent;
    if (snap.truck) game.truck = snap.truck;
    if (snap.rocket) game.rocket = snap.rocket;
    if (snap.challenge) game.challengeState = snap.challenge;
    audio.play('pop');
    showToast(game, 'Undone.');
  }

  function placePart(part, x, y, angle) {
    const w = game.world;
    // Build economy: every part costs against the challenge budget (Free Play
    // is unlimited). Blocked placements say so instead of silently failing.
    const def = PARTS.find((p) => p.id === part);
    const cost = def ? (def.cost ?? 0) : 0;
    if (Number.isFinite(game.budget) && (game.spent ?? 0) + cost > game.budget) {
      showToast(game, `Out of budget — ${def ? def.name : part} costs $${cost}, $${Math.max(0, game.budget - (game.spent ?? 0))} left. Delete a part to refund it.`);
      return;
    }
    const undoSnap = captureUndo();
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
      if (placed) placed.userData = { part };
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
    if (placed) {
      commitUndo(undoSnap);
      game.spent = (game.spent ?? 0) + cost;
      placed.userData = { ...(placed.userData || {}), cost };
    }
    audio.play('thunk', { volume: 0.5 });
  }

  function doAction(action) {
    const w = game.world;
    if (action === 'go') {
      if (game.challengeState) game.challengeState.started = true;
      w.motorOn = true;
      if (game.challenge === 'catapult') {
        // Rotor launch: the frame loop motor-drives the plank clockwise while
        // _catapultDrive lasts and cuts the boulder's retaining pin at the
        // release angle (see the catapultRig note in world.js).
        game._catapultDrive = 1.4;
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
    } else if (action === 'stress') {
      game.stressView = !game.stressView;
      showToast(game, game.stressView ? 'Stress view ON — strained joints glow.' : 'Stress view OFF');
    } else if (action === 'blueprint') {
      game.blueprintView = !game.blueprintView;
      showToast(game, game.blueprintView ? 'Blueprint view ON' : 'Blueprint view OFF');
    } else if (action === 'undo') {
      doUndo();
    } else if (action === 'reset') {
      loadChallenge(game, game.challenge);
      spawnStarter(game.challenge);
      frameChallenge(game.challenge);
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

  // Live framing per mode: each challenge opens composed on its subject (the
  // staged-shot framing, slightly widened) instead of one generic wide view —
  // the user playtest found whole rigs (the catapult at x −24) off-screen and
  // every mode reading as an empty yard.
  const LIVE_CAMERAS = {
    bridge: { zoom: 1.25, panX: -2.6, panY: -5.6 },
    tower: { zoom: 0.95, panX: 0.4, panY: -3.6 },
    domino: { zoom: 1.24, panX: -3.2, panY: -5.4 },
    catapult: { zoom: 1.05, panX: -3.0, panY: -3.4 },
    derby: { zoom: 1.0, panX: 0, panY: -3.8 },
    rocket: { zoom: 1.1, panX: 0.4, panY: 0.6 },
    free: { zoom: 1.0, panX: 0, panY: -3.5 },
  };
  function frameChallenge(id) {
    const cam = LIVE_CAMERAS[id] || LIVE_CAMERAS.free;
    view.zoom = cam.zoom; view.panX = cam.panX; view.panY = cam.panY;
    view.fitCamera();
  }

  // Every stage opens with a starter rig already standing (jury panels, both:
  // an empty canvas at 0:01 reads as a broken physics demo). The rigs are
  // deliberately INCOMPLETE — the tower stands ~11 m under its 12 m line, the
  // span reaches only mid-gorge, the pad balloons are tethered scenery — so
  // the systems are on show from the first second and every star still has
  // to be earned. Spawned here and on reset, never inside loadChallenge:
  // createGame() also loads 'free', and a preset inside every fresh game
  // world silently wrecked E1/E10/E14 in the test suite.
  function spawnStarter(id) {
    game.undoStack = [];
    if (id === 'tower') spawnPreset(game, 'starterTowerTrial');
    else if (id === 'free') spawnPreset(game, 'starterTower');
    else if (id === 'bridge') spawnPreset(game, 'bridgeStarter');
    else if (id === 'rocket') spawnPreset(game, 'padBalloons');
  }

  buildUI(game, {
    onSelectPart: (id) => {
      game.selectedPart = id;
      if (id === 'rope' || id === 'spring') {
        showToast(game, `${id === 'rope' ? 'Rope' : 'Spring'}: press on one part, drag to another part, release — it ties them together.`);
      }
    },
    onSelectMaterial: (m) => { game.selectedMaterial = m; },
    onSelectGravity: (g) => { setGravityPreset(game, g); showToast(game, `Gravity: ${g}`); },
    onWind: (v) => { game.world.wind = v; game.wind = v; },
    onChallenge: (id) => {
      loadChallenge(game, id);
      // Every mode opens on its starter rig instead of a bare slab (see
      // spawnStarter above for why it lives here, not in loadChallenge).
      spawnStarter(id);
      refreshChallengePanel(game);
      frameChallenge(id);
      // No howto toast on mode enter: the same text already sits in the
      // mission card, and both laptop panels flagged the floating
      // duplicate as covering the sky for nothing.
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
        const undoSnap = captureUndo();
        b.dead = true;
        game.world.debris += 1;
        // Deleting a part you placed refunds its build cost.
        if (b.group === 'player' && b.userData && b.userData.cost) {
          game.spent = Math.max(0, (game.spent ?? 0) - b.userData.cost);
        }
        commitUndo(undoSnap);
        audio.play('pop');
      }
    },
    onJoint: (kind, from, to) => {
      const label = kind === 'rope' ? 'Rope' : 'Spring';
      // Forgiving endpoints: exact hit first, else the nearest body whose
      // shape comes within ~1.3 units of the point. Rope/spring used to
      // demand pixel-perfect drags between two bodies and failed
      // SILENTLY on every miss — they read as broken tools.
      const near = (p) => {
        const exact = bodyAt(game.world, p.x, p.y);
        if (exact) return exact;
        let best = null;
        let bestD = 1.3;
        for (const b of game.world.bodies) {
          if (b.dead) continue;
          const r = b.shape === 'circle' ? b.r : 0.4 * Math.hypot(b.w || 1, b.h || 1);
          const d = Math.hypot(p.x - b.x, p.y - b.y) - r;
          if (d < bestD) { bestD = d; best = b; }
        }
        return best;
      };
      const a = near(from);
      const b = near(to);
      if (!a) { showToast(game, `${label} ties two parts — start the drag ON a part.`); return; }
      if (!b) { showToast(game, `${label}: release ON another part to tie them together.`); return; }
      if (a === b) { showToast(game, `${label}: drag from one part to a DIFFERENT part.`); return; }
      const def = PARTS.find((p) => p.id === kind);
      const cost = def ? (def.cost ?? 0) : 0;
      if (Number.isFinite(game.budget) && (game.spent ?? 0) + cost > game.budget) {
        showToast(game, `Out of budget — ${kind} costs $${cost}.`);
        return;
      }
      const undoSnap = captureUndo();
      addJoint(game.world, { kind, a: a.id, b: b.id });
      game.spent = (game.spent ?? 0) + cost;
      commitUndo(undoSnap);
      audio.play('click');
      showToast(game, `${label} tied — $${cost}.`);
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
      if (ev.type === 'break') { audio.play('snap', { volume: 0.6 }); bigBreak = true; game._maxJointStrain = 1; }
      else if (ev.type === 'explode') {
        audio.play('boom');
        bigBreak = true;
        // In-world event callouts (the pack's SNAP!/BOOM! trick): the physics
        // narrates itself. Rate-limited so a chain blast stays readable.
        if (w.time - (game._calloutAt ?? -9) > 0.45) {
          addPopup(game, ev.x, ev.y + 1.6, 'BOOM!');
          game._calloutAt = w.time;
        }
      }
      else if (ev.type === 'collide' && ev.speed > 10) audio.play('thunk', { volume: 0.4 });
      else if (ev.type === 'land') audio.play('thunk', { volume: 0.25 });
      else if (ev.type === 'score') addPopup(game, ev.x, ev.y, ev.label);
      else if (ev.type === 'snap') {
        audio.play('creak', { volume: 0.4 });
        game._maxJointStrain = 1;
        if (w.time - (game._calloutAt ?? -9) > 0.8) {
          addPopup(game, ev.x, ev.y + 1.2, 'SNAP!');
          game._calloutAt = w.time;
        }
      }
    }
    if (bigBreak && game.slowMo === 1 && w.debris > 0 && game.challenge !== 'bridge') {
      // Collapse Cam: a big break briefly drops into slow motion on its own.
      game.slowMo = 0.25;
      setTimeout(() => { if (game.slowMo < 1) game.slowMo = 1; }, 900);
    }
    const feats = checkFeats(game);
    if (!game.suppressToasts) for (const f of feats) showToast(game, `Feat unlocked: ${f}`);
    // Hand this step's events to the renderer before clearing: renderFrame runs only
    // after the whole step loop, so without the stash it would see an empty queue and
    // normal play would lose every explosion flash, spark and shake. Shot mode stages
    // its own _shotEvents, so the stash is skipped while suppressToasts is set.
    if (!game.suppressToasts && w.events.length) {
      game._shotEvents = (game._shotEvents || []).concat(w.events);
    }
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
        if (game._catapultDrive > 0) driveCatapult(game, STEP);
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
    // Continuous sounds follow the sim: the truck's engine while it
    // drives, the rocket's roar while the thruster burns (and a soft
    // wind hiss while it falls back through the air).
    const chassisB = game.truck && game.world.bodies.find((b) => b.id === game.truck.chassisId);
    audio.setEngine(!!(game.world.motorOn && chassisB && !chassisB.dead), Math.min(1, Math.abs(chassisB?.vx ?? 0) / 6));
    const coreB = game.rocket && game.world.bodies.find((b) => b.id === game.rocket.coreId);
    const burning = !!(coreB && coreB.userData?.thruster && coreB.userData.thruster.until > game.world.time);
    const airLevel = coreB && !coreB.dead && game._rocketLaunched ? Math.min(1, Math.abs(coreB.vy) / 12) : 0;
    audio.setRocket(burning, burning ? 1 : airLevel);
    updateHUD(game);
    renderFrame(view, game, dt);
    if (game.score > game.best) { game.best = game.score; saveBest(game.best); }
  }

  function runShot(name) {
    // Frame the action above the toolbar (see SHOT_CAMERAS in shots.js).
    document.body.classList.add('shot');
    game.suppressToasts = true;
    const cam = SHOT_CAMERAS[name] || SHOT_CAMERAS.build;
    game._shotSteps = shotSteps;
    view.zoom = cam.zoom; view.panX = cam.panX; view.panY = cam.panY;
    view.fitCamera();
    stageShot(game, name, seed, () => {
      // Spawn particles, flashes and shake from final-step events BEFORE consumeEvents
      // clears them to build HUD score popups.
      renderFrame(view, game, 1 / 60);
      consumeEvents();
      // Sync every HUD surface with the staged state so nothing contradicts itself:
      // gravity/material selects follow the game, the challenge panel highlights the
      // staged challenge, and Best never sits below the staged Score.
      const grav = document.getElementById('grav-select');
      if (grav) grav.value = game.gravityPreset;
      const mat = document.getElementById('mat-select');
      if (mat && game.selectedMaterial) mat.value = game.selectedMaterial;
      refreshChallengePanel(game);
      document.querySelectorAll('#part-row button').forEach((b) => {
        b.classList.toggle('active', b.dataset.part === game.selectedPart);
      });
      if (game.score > game.best) game.best = game.score;
      updateHUD(game);
      // Let explosion shockwaves, sparks and trail dust expand into mid-air.
      for (let i = 0; i < 5; i++) renderFrame(view, game, 1 / 75);
      window.__shotReady = true;
    });
  }

  if (shotName) runShot(shotName);
  else {
    if (status) status.textContent = 'Tumbleforge. Build with the toolbar, break it with the wrecking ball.';
    window.addEventListener('resize', () => view.fitCamera());
    // First touch anywhere (menu card, button, canvas) unlocks audio and
    // starts the background music — browsers gate sound behind gestures.
    window.addEventListener('pointerdown', () => audio.unlock());
    // The forge menu fronts the game: the sim waits paused behind the title
    // plate until the player picks a mode (the header Menu button reopens it).
    const menu = buildMenu(game, {
      onPick: (id) => {
        loadChallenge(game, id);
        spawnStarter(id);
        refreshChallengePanel(game);
        frameChallenge(id);
        // No howto toast here either — see onChallenge above.
      },
    });
    menu.open();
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
