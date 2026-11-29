// Tumbleforge — game state, part palette, gravity presets, challenges and spawn presets.
// Pure data + world building over physics.js; no DOM, no audio, no imports beyond physics.js.

import { addBody, addJoint, createWorld, mulberry32 } from './physics.js';

export const GRAVITY_PRESETS = {
  earth: { x: 0, y: -22 },
  moon: { x: 0, y: -4 },
  zero: { x: 0, y: 0 },
  jupiter: { x: 0, y: -55 },
};

export const PARTS = [
  { id: 'beam', name: 'Beam', shape: 'box', w: 4, h: 0.6, material: 'wood', cost: 15, desc: 'Long wooden beam — the tower builder.' },
  { id: 'plate', name: 'Plate', shape: 'box', w: 3, h: 0.3, material: 'wood', cost: 10, desc: 'Flat wooden plate — floors and roofs.' },
  { id: 'girder', name: 'Girder', shape: 'box', w: 5, h: 0.5, material: 'steel', cost: 40, desc: 'Steel girder — strong, heavy, hard to break.' },
  { id: 'wheel', name: 'Wheel', shape: 'circle', r: 1.1, material: 'rubber', motor: true, cost: 35, desc: 'Motor wheel — drives with A/D.' },
  { id: 'ball', name: 'Ball', shape: 'circle', r: 0.9, material: 'boulder', cost: 12, desc: 'Heavy boulder ball — wrecking ammo.' },
  { id: 'tnt', name: 'TNT', shape: 'box', w: 1, h: 1, material: 'tnt', cost: 30, desc: 'Explodes on hard impact or when broken.' },
  { id: 'balloon', name: 'Balloon', shape: 'circle', r: 1.2, material: 'balloon', cost: 20, desc: 'Floats up — lift for crazy builds.' },
  { id: 'rope', name: 'Rope', shape: 'joint', cost: 8, desc: 'Drag between two bodies to tie them with rope.' },
  { id: 'spring', name: 'Spring', shape: 'joint', cost: 14, desc: 'Drag between two bodies to link them with a spring.' },
  { id: 'piston', name: 'Piston', shape: 'box', w: 2, h: 0.6, material: 'steel', cost: 45, desc: 'Extends once — push things apart.' },
  { id: 'bumper', name: 'Bumper', shape: 'circle', r: 0.7, material: 'rubber', cost: 16, desc: 'Super-bouncy bumper ball.' },
  { id: 'anchor', name: 'Anchor', shape: 'box', w: 1, h: 1, material: 'steel', fixed: true, cost: 25, desc: 'Bolted to the world — build from it.' },
];

// Build budget per challenge (Foundry-of-Force economy: parts cost, the pool is
// finite, deleting a placed part refunds it). Free Play is the open sandbox.
export const CHALLENGE_BUDGETS = {
  bridge: 600, tower: 800, domino: 500, catapult: 500, derby: 700, rocket: 700, free: Infinity,
};

// In-world mission markers (the pack's dashed-zone language): the goal made
// visible inside the scene, not just described in the side card.
export const CHALLENGE_ZONES = {
  bridge: [{ kind: 'vline', x: 7, y0: 4.3, y1: 8.2, label: 'FINISH →' }],
  tower: [{ kind: 'hline', y: 12, x0: -24, x1: 24, label: 'HEIGHT 12 — HOLD THE TOP ABOVE' }],
  domino: [{ kind: 'box', x0: -25.5, y0: 0, x1: 11, y1: 6.5, label: 'CHAIN ZONE' }],
  catapult: [{ kind: 'box', x0: 2.5, y0: 0, x1: 20, y1: 7, label: 'TARGET RANGE' }],
  derby: [{ kind: 'box', x0: -30, y0: 0, x1: 30, y1: 20, label: 'DERBY ARENA' }],
  rocket: [
    { kind: 'hline', y: 18, x0: -14, x1: 14, label: '★ ALTITUDE 18' },
    { kind: 'hline', y: 34, x0: -14, x1: 14, label: '★★★ ALTITUDE 34' },
  ],
  free: [],
};

export const CHALLENGE_NAMES = ['bridge', 'tower', 'domino', 'catapult', 'derby', 'rocket', 'free'];

export function createGame(opts = {}) {
  const game = {
    world: createWorld({ seed: opts.seed ?? 1337, gravity: GRAVITY_PRESETS.earth }),
    mode: 'sandbox',
    score: 0,
    best: 0,
    stars: {},
    feats: new Set(),
    challenge: 'free',
    challengeState: null,
    budget: Infinity,
    spent: 0,
    zones: [],
    result: null,
    stressView: false,
    blueprintView: false,
    selectedMaterial: 'wood',
    selectedPart: 'beam',
    gravityPreset: 'earth',
    wind: 0,
    slowMo: 1,
    muted: false,
    time: 0,
    fps: 60,
    cursor: null,
    paused: false,
    truck: null,
    _towerHold: 0,
    _dominoFallen: 0,
    _derbyElapsed: 0,
    _catapultScored: false,
    _catapultDrive: 0,
    _bridgeBroken: 0,
  };
  loadChallenge(game, 'free');
  return game;
}

export function setGravityPreset(game, name) {
  const preset = GRAVITY_PRESETS[name];
  if (!preset) return false;
  game.gravityPreset = name;
  game.world.gravity.x = preset.x;
  game.world.gravity.y = preset.y;
  return true;
}

export function resetWorld(game) {
  game.world.bodies.length = 0;
  game.world.joints.length = 0;
  // World generation: the renderer keys meshes by body id, and the id
  // counters restart at 1 below — without a generation bump the view kept
  // the boot world's meshes (starter-tower beams, the wrecking ball) and
  // draped them over the challenge bodies reusing those ids. That stale-
  // mesh bug is what made the live rocket render as a jumble of wood and a
  // purple disc while the physics sat perfectly still (user playtest
  // 29 Nov: "roketnya gk kek lazim"). The renderer clears its maps when
  // this changes.
  game.world.generation = (game.world.generation ?? 0) + 1;
  game.world.events.length = 0;
  game.world.time = 0;
  game.world.step = 0;
  game.world.debris = 0;
  game.world.score = 0;
  game.world.motorOn = false;
  // Full reset means the id counters and the rng restart too: leaving them
  // running made a reloaded challenge diverge from a fresh one (ids kept
  // climbing, particle rng kept advancing) — the audit flagged all three.
  game.world._nextBodyId = 1;
  game.world._nextJointId = 1;
  game.world.rng = mulberry32(game.world.seed ?? 1337);
  game.world._eventsSeen = 0;
  game.score = 0;
  game.time = 0;
  game.spent = 0;
  game.result = null;
  game._towerHold = 0;
  game._dominoFallen = 0;
  game._dominoTipped = false;
  game._dominoTipTime = 0;
  game._derbyElapsed = 0;
  game._derbyDropped = 0;
  game._derbyDropTimer = 0;
  game._derbyDebrisScore = 0;
  game._catapultScored = false;
  game._catapultDrive = 0;
  game._catapultPower = undefined;
  game._catapultImpactX = undefined;
  game._catapultAirborne = false;
  game._bridgeBroken = 0;
  game._bellHomeX = undefined;
  game._bellHomeY = undefined;
  game._boulderHomeX = undefined;
  game.truck = null;
}

function groundSlab(world, x, y, w, h, material = 'steel') {
  return addBody(world, { shape: 'box', x, y, w, h, material, fixed: true, group: 'level' });
}

export function loadChallenge(game, name) {
  if (!CHALLENGE_NAMES.includes(name)) name = 'free';
  resetWorld(game);
  game.challenge = name;
  // Each mode flies its own sky: the renderer keys its backdrop off this theme
  // (highway day, dusk foundry, room interior, desert noon, junkyard sunset,
  // ocean coast) instead of one shared set.
  game.backdropTheme = {
    bridge: 'highway', tower: 'dusk', domino: 'room', catapult: 'desert',
    derby: 'junk', rocket: 'coast', free: 'junk',
  }[name] || 'dusk';
  game.challengeState = { started: false, done: false, stars: 0, elapsed: 0 };
  game.budget = CHALLENGE_BUDGETS[name] ?? Infinity;
  game.zones = CHALLENGE_ZONES[name] || [];
  game.score = 0;
  game.rocket = null;
  game._rocketLaunched = false;
  game._rocketPeak = 0;
  const w = game.world;
  if (name === 'bridge') {
    // Two cliffs with a 14-unit gap; the truck must cross on a player-built bridge.
    // Approach roads (thin slabs) sit on the cliff tops so the deck top (4.3) is flush
    // with the road the truck drives on — no step for the wheels to climb.
    groundSlab(w, -20, 2, 26, 4);
    groundSlab(w, 20, 2, 26, 4);
    groundSlab(w, -20, 4.15, 26, 0.3);
    groundSlab(w, 20, 4.15, 26, 0.3);
    addBody(w, { shape: 'box', x: -7, y: 3.5, w: 1, h: 1, material: 'steel', fixed: true, group: 'anchor' });
    addBody(w, { shape: 'box', x: 7, y: 3.5, w: 1, h: 1, material: 'steel', fixed: true, group: 'anchor' });
    spawnPreset(game, 'bridgeTruck');
  } else if (name === 'tower') {
    groundSlab(w, 0, -0.5, 64, 1);
  } else if (name === 'domino') {
    groundSlab(w, 0, -0.5, 64, 1);
    spawnPreset(game, 'dominoRow');
  } else if (name === 'catapult') {
    groundSlab(w, 0, -0.5, 64, 1);
    spawnPreset(game, 'catapultRig');
  } else if (name === 'derby') {
    groundSlab(w, 0, -0.5, 64, 1);
    groundSlab(w, -31, 10, 2, 20);
    groundSlab(w, 31, 10, 2, 20);
    // The 12 derby balls are NOT pre-spawned: they used to hang at y 24-30
    // from the moment the mode loaded (raining on the player while the
    // howto still said "build your fort first", and the 20 s derby clock
    // ran out before Start was ever pressed). modes.js now drops them one
    // by one after Start, and the clock only runs from Start.
  } else if (name === 'rocket') {
    groundSlab(w, 0, -0.5, 64, 1);
    spawnPreset(game, 'rocketPad');
  } else {
    groundSlab(w, 0, -0.5, 64, 1);
  }
  return game.challengeState;
}

// Weld-grade pins between the same pair of bodies, anchored at WORLD points
// (converted to each body's local frame at spawn, so anchors coincide exactly
// — no pre-stress pop). Two or more pins make a rigid weld; a single pin is a
// hinge. Stacked assemblies (rocket, catapult lip) need welds: on single soft
// pins they splayed, flopped and toppled within seconds of live play. Weld
// pins run far stiffer and stronger than the default pin (1200 / 4200) — a
// rolling boulder shrugged the default pair off the catapult lip.
function pinPair(w, a, b, ...points) {
  const local = (body, x, y) => {
    const dx = x - body.x, dy = y - body.y;
    const c = Math.cos(body.angle), s = Math.sin(body.angle);
    return [dx * c + dy * s, -dx * s + dy * c];
  };
  for (const [x, y] of points) {
    const [ax, ay] = local(a, x, y);
    const [bx, by] = local(b, x, y);
    addJoint(w, { kind: 'pin', a: a.id, b: b.id, ax, ay, bx, by, rest: 0, stiffness: 6000, breakForce: 30000 });
  }
}

// One physics step of the catapult launch drive — called from main.js's
// frame loop while game._catapultDrive > 0, and from the E8 test. Motor-
// drives the plank clockwise; at the release angle it cuts the boulder's
// retaining pin and applies the torsion impulse along the tangent (the
// flight itself is plain ballistics; see the catapultRig note).
export function driveCatapult(game, dt) {
  if (game._catapultDrive <= 0) return;
  game._catapultDrive -= dt;
  const w = game.world;
  const arm = w.bodies.find((b) => b.group === 'catapult' && b.shape === 'box' && b.w > 5);
  if (!arm) return;
  // The drive turns the arm KINEMATICALLY (angle set directly, av matched).
  // Sim evidence (30 Nov): with a heavy player assembly bolted on, the pin
  // solver ate the motor's av entirely (av pinned at ≈0, arm never reached
  // the release angle) — a loaded machine must still turn. The boulder's
  // flight comes from the release impulse either way; the arm's rotation is
  // the machine motion + release timing.
  arm.angle -= 1.9 * dt;
  arm.av = -1.9;
  if (game._catapultPower === undefined) {
    // Throw power is gauged from the load at the moment FIRE is pressed:
    // the total mass of PLAYER bodies jointed into the arm assembly (the
    // preset rig itself doesn't count). Bolted-on weight is something this
    // engine transmits honestly — welded length is not (soft pin pairs
    // rotate under load, verified by sim). Bare arm = weak lob, short of
    // the range; every girder bolted on throws harder.
    const byId = new Map(w.bodies.map((b) => [b.id, b]));
    const adj = new Map();
    for (const j of w.joints) {
      if (!adj.has(j.a)) adj.set(j.a, []);
      if (!adj.has(j.b)) adj.set(j.b, []);
      adj.get(j.a).push(j.b);
      adj.get(j.b).push(j.a);
    }
    const seen = new Set([arm.id]);
    const stack = [arm];
    let addedMass = 0;
    while (stack.length) {
      const b = stack.pop();
      if (b.group === 'player' && b.invMass > 0) addedMass += 1 / b.invMass;
      for (const nid of adj.get(b.id) || []) {
        const nb = byId.get(nid);
        if (nb && !seen.has(nid) && !nb.fixed && nb.group !== 'level') { seen.add(nid); stack.push(nb); }
      }
    }
    game._catapultPower = Math.max(9, Math.min(27, 10.5 + addedMass * 0.55));
  }
  if (arm.angle <= 1.80) {
    const boulder = w.bodies.find((b) => b.group === 'catapult' && b.shape === 'circle');
    const ji = w.joints.findIndex((j) => boulder && (j.a === boulder.id || j.b === boulder.id));
    if (boulder && ji >= 0) {
      w.joints.splice(ji, 1);
      const v = game._catapultPower;
      // Launch tangent ≈20° above horizontal: a flatter release (the old
      // arm.angle − 1.76 ≈ 2°) dropped the boulder almost vertically onto
      // the first target, dumping all its momentum into the ground.
      const dir = arm.angle - 1.45;
      boulder.vx = v * Math.cos(dir);
      boulder.vy = v * Math.sin(dir);
      game._catapultDrive = 0;
    }
  }
}

export function spawnPreset(game, name) {
  const w = game.world;
  if (name === 'starterTower') {
    // A 3-storey tower: posts stand exactly on the ground/plate below them, PIN-JOINTED to
    // the plates so the dry stack stands until the wrecking ball breaks it apart.
    // Posts are 1.0 wide (not 0.6): the wider foot gives the contact manifold a bigger
    // restoring lever, so the loaded tower stops shearing under the TNT on top.
    const floors = [1.5, 4.9, 8.3];
    for (let f = 0; f < 3; f++) {
      const y = floors[f];
      const postL = addBody(w, { shape: 'box', x: -2, y, w: 1, h: 3, material: 'wood', group: 'tower' });
      const postR = addBody(w, { shape: 'box', x: 2, y, w: 1, h: 3, material: 'wood', group: 'tower' });
      const plate = addBody(w, { shape: 'box', x: 0, y: y + 1.7, w: 5.4, h: 0.4, material: 'wood', group: 'tower' });
      addJoint(w, { kind: 'pin', a: postL.id, b: plate.id, ax: 0, ay: 1.5, bx: -2, by: -0.2, rest: 0 });
      addJoint(w, { kind: 'pin', a: postR.id, b: plate.id, ax: 0, ay: 1.5, bx: 2, by: -0.2, rest: 0 });
    }
    addBody(w, { shape: 'box', x: 0, y: 10.7, w: 1, h: 1, material: 'tnt', group: 'tower' });
    addBody(w, { shape: 'circle', x: -4.5, y: 1.2, r: 1.1, material: 'rubber', motor: { power: 6 }, group: 'tower' });
    return true;
  }
  if (name === 'starterTowerTrial') {
    // Topple Trial variant of the starter tower: the same 3-storey pin-jointed
    // frame, but the TNT cap becomes a plain wood crate (a survival objective
    // should not open with explosives on its own roof) and the loose motor
    // wheel becomes a base ballast block between the posts. Same footprint,
    // same 11 parts / 6 joints, same 11.2 m top — just under the 12 m line.
    const floors = [1.5, 4.9, 8.3];
    for (let f = 0; f < 3; f++) {
      const y = floors[f];
      const postL = addBody(w, { shape: 'box', x: -2, y, w: 1, h: 3, material: 'wood', group: 'tower' });
      const postR = addBody(w, { shape: 'box', x: 2, y, w: 1, h: 3, material: 'wood', group: 'tower' });
      const plate = addBody(w, { shape: 'box', x: 0, y: y + 1.7, w: 5.4, h: 0.4, material: 'wood', group: 'tower' });
      addJoint(w, { kind: 'pin', a: postL.id, b: plate.id, ax: 0, ay: 1.5, bx: -2, by: -0.2, rest: 0 });
      addJoint(w, { kind: 'pin', a: postR.id, b: plate.id, ax: 0, ay: 1.5, bx: 2, by: -0.2, rest: 0 });
    }
    addBody(w, { shape: 'box', x: 0, y: 10.7, w: 1, h: 1, material: 'wood', group: 'tower' });
    addBody(w, { shape: 'box', x: 0, y: 0.45, w: 2, h: 0.9, material: 'wood', group: 'tower' });
    return true;
  }
  if (name === 'wreckingBall') {
    // Geometry recalibrated (audit): the old pivot at (-14, 26) with a 10-rope
    // kept the ball's centre at y >= 16 — it swung OVER the ~11-tall tower and
    // its right edge never got past x -6.8, so it could not touch the tower at
    // all. Pivot (-11, 15) + rope 9: the ball hangs at tower mid-height (y 6)
    // and its swing carries it through the tower's left posts and plates.
    const pivot = addBody(w, { shape: 'box', x: -11, y: 15, w: 1, h: 1, material: 'steel', fixed: true, group: 'level' });
    const ball = addBody(w, { shape: 'circle', x: -17.9, y: 9.2, r: 2.2, material: 'boulder', group: 'wrecker' });
    addJoint(w, { kind: 'rope', a: pivot.id, b: ball.id, ax: 0, ay: 0, bx: 0, by: 0, rest: 9, breakForce: 99999 });
    ball.vx = 6;
    return true;
  }
  if (name === 'car') {
    // Wheels rest on the ground (centre = radius above y=0); chassis sits on the wheel hubs.
    const chassis = addBody(w, { shape: 'box', x: -20, y: 1.5, w: 5, h: 1, material: 'steel', group: 'vehicle' });
    const w1 = addBody(w, { shape: 'circle', x: -21.8, y: 1.1, r: 1.1, material: 'rubber', motor: { power: 10, dir: 1 }, group: 'vehicle' });
    const w2 = addBody(w, { shape: 'circle', x: -18.2, y: 1.1, r: 1.1, material: 'rubber', motor: { power: 10, dir: 1 }, group: 'vehicle' });
    addJoint(w, { kind: 'pin', a: chassis.id, b: w1.id, ax: -1.8, ay: -0.4, bx: 0, by: 0, rest: 0 });
    addJoint(w, { kind: 'pin', a: chassis.id, b: w2.id, ax: 1.8, ay: -0.4, bx: 0, by: 0, rest: 0 });
    return true;
  }
  if (name === 'bridgeTruck') {
    // Road top is at y=4.3: wheels (r=1) rest at y=5.3, chassis hubs at y=5.3.
    // Wooden chassis (not steel): a 38-mass steel truck hammers the deck apart; the
    // light truck still drives fine and the bridge survives it.
    const chassis = addBody(w, { shape: 'box', x: -19.5, y: 5.7, w: 4.4, h: 0.9, material: 'wood', group: 'truck' });
    const w1 = addBody(w, { shape: 'circle', x: -21.1, y: 5.3, r: 1, material: 'rubber', motor: { power: 12, dir: 1 }, group: 'truck' });
    const w2 = addBody(w, { shape: 'circle', x: -17.9, y: 5.3, r: 1, material: 'rubber', motor: { power: 12, dir: 1 }, group: 'truck' });
    addJoint(w, { kind: 'pin', a: chassis.id, b: w1.id, ax: -1.6, ay: -0.4, bx: 0, by: 0, rest: 0 });
    addJoint(w, { kind: 'pin', a: chassis.id, b: w2.id, ax: 1.6, ay: -0.4, bx: 0, by: 0, rest: 0 });
    game.truck = { chassisId: chassis.id, wheelIds: [w1.id, w2.id] };
    return true;
  }
  if (name === 'dominoRow') {
    // The whole row sits +3 right of its first layout: at the old x the
    // lever (-27) and the first dominoes hid behind the left parts rail in
    // the live camera. Relative geometry is unchanged (chain tuning intact).
    for (let i = 0; i < 12; i++) {
      addBody(w, { shape: 'box', x: -21 + i * 2.15, y: 1.6, w: 0.5, h: 3.2, material: 'wood', group: 'domino' });
    }
    // Trigger lever + TNT + bell target at the end. Spacing 2.15 (was 2.6): with
    // the honest contact solver a falling domino's base can slide back ~0.4, and
    // at 2.6 spacing its tip only grazed the next domino — the chain stalled after
    // the first fall. The last domino (x=2.65) falls 3.2 forward, so the TNT sits
    // within its reach (x=5.9); the bell sits inside the blast radius (x=9.4). The
    // domino-run TNT is primed (health 40) so one falling domino sets it off.
    addBody(w, { shape: 'box', x: -24, y: 1, w: 2.4, h: 0.5, angle: 0.5, material: 'steel', group: 'domino' });
    addBody(w, { shape: 'box', x: 5.9, y: 1, w: 1, h: 1, material: 'tnt', health: 40, group: 'domino' });
    // Light wooden bell: the blast must fling it >2 units to ring.
    addBody(w, { shape: 'circle', x: 9.4, y: 1.4, r: 1.4, material: 'wood', group: 'bell' });
    return true;
  }
  if (name === 'rocketPad') {
    // Launch pad: twin fixed towers + crossbar the rocket rests on. The rocket is
    // a pin-jointed stack (fins, core, side tanks, diamond nose) whose core carries
    // a disarmed thruster — modes.js lights it (until = now + burn) when GO is hit.
    addBody(w, { shape: 'box', x: -2.4, y: 2, w: 0.7, h: 4, material: 'steel', fixed: true, group: 'level' });
    addBody(w, { shape: 'box', x: 2.4, y: 2, w: 0.7, h: 4, material: 'steel', fixed: true, group: 'level' });
    addBody(w, { shape: 'box', x: 0, y: 4.15, w: 5.6, h: 0.35, material: 'steel', fixed: true, group: 'level' });
    addBody(w, { shape: 'box', x: -2.4, y: 4.9, w: 0.5, h: 1.1, material: 'glass', fixed: true, group: 'level' });
    addBody(w, { shape: 'box', x: 2.4, y: 4.9, w: 0.5, h: 1.1, material: 'glass', fixed: true, group: 'level' });
    const core = addBody(w, {
      shape: 'box', x: 0, y: 6.3, w: 1.3, h: 3.8, material: 'steel', group: 'rocket',
      userData: { thruster: { power: 48, until: -1 } },
    });
    const nose = addBody(w, { shape: 'box', x: 0, y: 8.75, w: 1.0, h: 1.0, angle: Math.PI / 4, material: 'steel', group: 'rocket' });
    const finL = addBody(w, { shape: 'box', x: -1.0, y: 5.2, w: 0.5, h: 1.5, angle: 0.3, material: 'wood', group: 'rocket' });
    const finR = addBody(w, { shape: 'box', x: 1.0, y: 5.2, w: 0.5, h: 1.5, angle: -0.3, material: 'wood', group: 'rocket' });
    const tankL = addBody(w, { shape: 'box', x: -1.05, y: 6.4, w: 0.7, h: 2.4, material: 'steel', group: 'rocket' });
    const tankR = addBody(w, { shape: 'box', x: 1.05, y: 6.4, w: 0.7, h: 2.4, material: 'steel', group: 'rocket' });
    pinPair(w, core, nose, [-0.55, 8.1], [0.55, 8.1], [0, 8.55]);
    pinPair(w, core, finL, [-0.8, 5.6], [-1.15, 4.9]);
    pinPair(w, core, finR, [0.8, 5.6], [1.15, 4.9]);
    pinPair(w, core, tankL, [-0.85, 6.9], [-0.85, 5.9]);
    pinPair(w, core, tankR, [0.85, 6.9], [0.85, 5.9]);
    game.rocket = { coreId: core.id };
    return true;
  }
  if (name === 'bridgeDeck') {
    // A player-built bridge, ready to drive on: ONE rigid steel beam spanning the gap,
    // its ends resting on the cliffs (tops at 4.0) and the anchor blocks. A chain of
    // pin-jointed plates cannot carry the truck — a single pin per joint is a hinge, and
    // even two pins buckle under the rolling load (the plates' corners collide and the
    // deck waves apart). A real player bridge needs a truss or piers; the preset is the
    // rigid reference deck. The beam's top (4.3) sits flush with the approach roads.
    // NOTE: no girders/posts on the deck — they would stand in the truck's path
    // (chassis bottom y=5.25) and the truck would smash them off the bridge.
    // 14 long (x −7..7): it must NOT overlap the approach roads (which occupy y 4.0..4.3
    // over the cliffs) — a 17-long beam interpenetrated them and was shoved into the gap.
    // The beam rests on the two anchor blocks (tops at 4.0), flush with the roads (4.3).
    addBody(w, { shape: 'box', x: 0, y: 4.15, w: 14, h: 0.3, material: 'steel', group: 'player' });
    return true;
  }
  if (name === 'catapultRig') {
    // ROTOR catapult, rebuilt 30 Nov after the user playtest found the mode
    // dead. Three launch designs died in this solver first (all verified by
    // headless sim): (1) an end-pinned arm spun by instant av — the fulcrum
    // pin is a soft anchor, the spin tore the arm off its orbit and bled out
    // in one step; (2) the same arm motor-ramped — the pin solver levitates
    // the arm instead of rotating it about the anchor; (3) a cocked-back arm
    // with a welded cup — the cup welds creep and the boulder squirts out
    // during settle. What this engine does honestly: CENTRE pins (derby
    // wheels), contacts, springs, and direct impulses (rocket thruster,
    // bombs). So: the throwing plank is pinned at its CENTRE to a tower, the
    // boulder is held in its cup by a retaining pin, GO motor-drives the
    // plank clockwise, and at the release angle main.js cuts the pin and
    // applies the torsion impulse along the tangent — the flight itself is
    // plain ballistics, tuned in sim to land in the target range.
    const tower = addBody(w, { shape: 'box', x: -14.6, y: 2.8, w: 1, h: 5.6, material: 'steel', fixed: true, group: 'level' });
    // Rest trestle under the cocked plank's cup end.
    addBody(w, { shape: 'box', x: -18.8, y: 4.9, w: 0.8, h: 9.8, material: 'wood', fixed: true, group: 'level' });
    const TH = 2.44, C = { x: -14.6, y: 6.5 };
    const arm = addBody(w, { shape: 'box', x: C.x, y: C.y, w: 11, h: 0.5, angle: TH, material: 'wood', group: 'catapult' });
    addJoint(w, { kind: 'pin', a: tower.id, b: arm.id, ax: 0, ay: 3.7, bx: 0, by: 0, rest: 0, stiffness: 20000, breakForce: 100000 });
    const loc = (lx, ly) => [C.x + Math.cos(TH) * lx - Math.sin(TH) * ly, C.y + Math.sin(TH) * lx + Math.cos(TH) * ly];
    // Cup lip at the plank's far end, EMBEDDED into the plank so contact
    // carries the load; welds only keep it seated. (At 140 deg the plank's
    // local -y edge is the one facing up — lip and boulder live on it.)
    const [lipX, lipY] = loc(5.75, -0.2);
    const lip = addBody(w, { shape: 'box', x: lipX, y: lipY, w: 0.3, h: 1.3, angle: TH - Math.PI / 2, material: 'wood', group: 'catapult' });
    pinPair(w, arm, lip, loc(5.6, 0.1), loc(5.9, -0.5), loc(5.75, -0.2));
    const [bX, bY] = loc(4.9, -0.95);
    const boulder = addBody(w, { shape: 'circle', x: bX, y: bY, r: 0.7, material: 'boulder', group: 'catapult' });
    // Retaining pin: unbreakable in practice (soft pins never reach their
    // breakForce under smooth load) — main.js removes it at the release
    // angle. It guarantees a jitter-free settle: boulder rest velocity 0.35.
    addJoint(w, { kind: 'pin', a: arm.id, b: boulder.id, ax: 4.9, ay: -0.95, bx: 0, by: 0, rest: 0, stiffness: 6000, breakForce: 100000 });
    // Three targets at increasing distance, on stone plinths of rising height
    // (they used to spawn floating at y 1.5+i and two of them fell at load).
    for (let i = 0; i < 3; i++) {
      const px = 4 + i * 7, ph = i * 1.2;
      if (ph > 0) addBody(w, { shape: 'box', x: px, y: ph / 2, w: 1.6, h: ph, material: 'steel', fixed: true, group: 'level' });
      addBody(w, { shape: 'box', x: px, y: ph + 1.5, w: 1.2, h: 3, material: 'glass', group: 'target' });
    }
    return true;
  }
  if (name === 'bridgeStarter') {
    // A starter span from the left cliff: a rigid deck reaching mid-gorge,
    // bolted to the left anchor block and resting on a fixed rock pinnacle
    // (the gorge is a real pit — nothing stands on its floor, so the deck
    // needs the pinnacle the way bridgeDeck needs both anchor blocks), and
    // a rope slung from the right anchor to the deck's end. The build
    // systems are on show
    // from the first second — but the far half of the crossing is still the
    // player's to build, so no star comes free.
    const beam = addBody(w, { shape: 'box', x: -3.5, y: 4.15, w: 7, h: 0.3, material: 'steel', group: 'player' });
    addBody(w, { shape: 'box', x: -1.5, y: 1, w: 2.2, h: 2, material: 'boulder', fixed: true, group: 'level' });
    addBody(w, { shape: 'box', x: -1.5, y: 3, w: 1.4, h: 2, material: 'boulder', fixed: true, group: 'level' });
    const anchors = w.bodies.filter((b) => b.group === 'anchor');
    const aL = anchors.find((b) => b.x < 0);
    const aR = anchors.find((b) => b.x > 0);
    if (aL) addJoint(w, { kind: 'pin', a: aL.id, b: beam.id, ax: 0, ay: 0.5, bx: -3.5, by: -0.15, rest: 0, breakForce: 100000 });
    if (aR) addJoint(w, { kind: 'rope', a: aR.id, b: beam.id, ax: -0.4, ay: -0.3, bx: 3.5, by: 0, rest: 7.4 });
    return true;
  }
  if (name === 'padBalloons') {
    // Two tethered balloons bobbing beside the launch pad: the lift system on
    // show from the first second, roped to fixed bollards so they hand the
    // player no altitude — scenery that breathes, not a head start.
    for (const side of [-1, 1]) {
      const post = addBody(w, { shape: 'box', x: side * 4.6, y: 0.4, w: 0.8, h: 0.8, material: 'steel', fixed: true, group: 'level' });
      const bal = addBody(w, { shape: 'circle', x: side * 4.6, y: 4.4, r: 1.15, material: 'balloon', group: 'player' });
      addJoint(w, { kind: 'rope', a: post.id, b: bal.id, ax: 0, ay: 0.4, bx: 0, by: 0, rest: 2.9 });
    }
    return true;
  }
  return false;
}
