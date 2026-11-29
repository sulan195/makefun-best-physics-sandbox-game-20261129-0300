// Tumbleforge — game state, part palette, gravity presets, challenges and spawn presets.
// Pure data + world building over physics.js; no DOM, no audio, no imports beyond physics.js.

import { addBody, addJoint, createWorld } from './physics.js';

export const GRAVITY_PRESETS = {
  earth: { x: 0, y: -22 },
  moon: { x: 0, y: -4 },
  zero: { x: 0, y: 0 },
  jupiter: { x: 0, y: -55 },
};

export const PARTS = [
  { id: 'beam', name: 'Beam', shape: 'box', w: 4, h: 0.6, material: 'wood', desc: 'Long wooden beam — the tower builder.' },
  { id: 'plate', name: 'Plate', shape: 'box', w: 3, h: 0.3, material: 'wood', desc: 'Flat wooden plate — floors and roofs.' },
  { id: 'girder', name: 'Girder', shape: 'box', w: 5, h: 0.5, material: 'steel', desc: 'Steel girder — strong, heavy, hard to break.' },
  { id: 'wheel', name: 'Wheel', shape: 'circle', r: 1.1, material: 'rubber', motor: true, desc: 'Motor wheel — drives with A/D.' },
  { id: 'ball', name: 'Ball', shape: 'circle', r: 0.9, material: 'boulder', desc: 'Heavy boulder ball — wrecking ammo.' },
  { id: 'tnt', name: 'TNT', shape: 'box', w: 1, h: 1, material: 'tnt', desc: 'Explodes on hard impact or when broken.' },
  { id: 'balloon', name: 'Balloon', shape: 'circle', r: 1.2, material: 'balloon', desc: 'Floats up — lift for crazy builds.' },
  { id: 'rope', name: 'Rope', shape: 'joint', desc: 'Drag between two bodies to tie them with rope.' },
  { id: 'spring', name: 'Spring', shape: 'joint', desc: 'Drag between two bodies to link them with a spring.' },
  { id: 'piston', name: 'Piston', shape: 'box', w: 2, h: 0.6, material: 'steel', desc: 'Extends once — push things apart.' },
  { id: 'bumper', name: 'Bumper', shape: 'circle', r: 0.7, material: 'rubber', desc: 'Super-bouncy bumper ball.' },
  { id: 'anchor', name: 'Anchor', shape: 'box', w: 1, h: 1, material: 'steel', fixed: true, desc: 'Bolted to the world — build from it.' },
];

export const CHALLENGE_NAMES = ['bridge', 'tower', 'domino', 'catapult', 'derby', 'free'];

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
  game.world.events.length = 0;
  game.world.time = 0;
  game.world.step = 0;
  game.world.debris = 0;
  game.world.motorOn = false;
  game.time = 0;
  game._towerHold = 0;
  game._dominoFallen = 0;
  game._derbyElapsed = 0;
  game._catapultScored = false;
  game._bridgeBroken = 0;
  game._bellHomeX = undefined;
  game._bellHomeY = undefined;
  game.truck = null;
}

function groundSlab(world, x, y, w, h, material = 'steel') {
  return addBody(world, { shape: 'box', x, y, w, h, material, fixed: true, group: 'level' });
}

export function loadChallenge(game, name) {
  if (!CHALLENGE_NAMES.includes(name)) name = 'free';
  resetWorld(game);
  game.challenge = name;
  game.challengeState = { started: false, done: false, stars: 0, elapsed: 0 };
  game.score = 0;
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
    for (let i = 0; i < 12; i++) {
      const x = -20 + i * 3.6;
      addBody(w, { shape: 'circle', x, y: 24 + (i % 3) * 3, r: 0.9, material: i % 3 === 0 ? 'rubber' : 'boulder', group: 'derby' });
    }
  } else {
    groundSlab(w, 0, -0.5, 64, 1);
  }
  return game.challengeState;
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
  if (name === 'wreckingBall') {
    const pivot = addBody(w, { shape: 'box', x: -14, y: 26, w: 1, h: 1, material: 'steel', fixed: true, group: 'level' });
    const ball = addBody(w, { shape: 'circle', x: -6, y: 18, r: 2.2, material: 'boulder', group: 'wrecker' });
    addJoint(w, { kind: 'rope', a: pivot.id, b: ball.id, ax: 0, ay: 0, bx: 0, by: 0, rest: 10, breakForce: 99999 });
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
    const chassis = addBody(w, { shape: 'box', x: -24, y: 5.7, w: 4.4, h: 0.9, material: 'wood', group: 'truck' });
    const w1 = addBody(w, { shape: 'circle', x: -25.6, y: 5.3, r: 1, material: 'rubber', motor: { power: 12, dir: 1 }, group: 'truck' });
    const w2 = addBody(w, { shape: 'circle', x: -22.4, y: 5.3, r: 1, material: 'rubber', motor: { power: 12, dir: 1 }, group: 'truck' });
    addJoint(w, { kind: 'pin', a: chassis.id, b: w1.id, ax: -1.6, ay: -0.4, bx: 0, by: 0, rest: 0 });
    addJoint(w, { kind: 'pin', a: chassis.id, b: w2.id, ax: 1.6, ay: -0.4, bx: 0, by: 0, rest: 0 });
    game.truck = { chassisId: chassis.id, wheelIds: [w1.id, w2.id] };
    return true;
  }
  if (name === 'dominoRow') {
    for (let i = 0; i < 12; i++) {
      addBody(w, { shape: 'box', x: -24 + i * 2.6, y: 1.6, w: 0.5, h: 3.2, material: 'wood', group: 'domino' });
    }
    // Trigger lever + TNT + bell target at the end. The last domino (x=4.6) falls 3.2
    // forward, so the TNT must sit within its reach (x=7); the bell sits inside the
    // blast radius (x=12). The domino-run TNT is primed (health 40) so one falling
    // domino sets it off — otherwise the chain stalls in front of it.
    addBody(w, { shape: 'box', x: -27, y: 1, w: 2.4, h: 0.5, angle: 0.5, material: 'steel', group: 'domino' });
    addBody(w, { shape: 'box', x: 7, y: 1, w: 1, h: 1, material: 'tnt', health: 40, group: 'domino' });
    // Light wooden bell: the blast must fling it >2 units to ring.
    addBody(w, { shape: 'circle', x: 10.5, y: 1.4, r: 1.4, material: 'wood', group: 'bell' });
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
    // A lever on a NARROW fulcrum at its left end: the arm rests cocked with its right
    // end on the ground, and GO spins it counter-clockwise to fling the boulder. A wide
    // base under the arm blocks that rotation (the arm's left end digs into it, and the
    // contact impulse kills av=14 on step 1). Pin anchors coincide at the fulcrum top.
    const fulcrum = addBody(w, { shape: 'box', x: -24, y: 1, w: 1, h: 2, material: 'steel', fixed: true, group: 'level' });
    const arm = addBody(w, { shape: 'box', x: -20.5, y: 2.25, w: 7, h: 0.5, material: 'steel', group: 'catapult' });
    addJoint(w, { kind: 'pin', a: fulcrum.id, b: arm.id, ax: 0, ay: 1, bx: -3.5, by: -0.25, rest: 0 });
    // Lip at the arm's right end: a cup wall that keeps the boulder from rolling off
    // while the arm tips cocked during settling; the launch flings it over the lip.
    const lip = addBody(w, { shape: 'box', x: -17.1, y: 2.75, w: 0.3, h: 1, material: 'steel', group: 'catapult' });
    addJoint(w, { kind: 'pin', a: arm.id, b: lip.id, ax: 3.4, ay: 0.5, bx: 0, by: 0, rest: 0 });
    addBody(w, { shape: 'circle', x: -18, y: 3.4, r: 0.9, material: 'boulder', group: 'catapult' });
    // Three targets at increasing distance.
    for (let i = 0; i < 3; i++) {
      addBody(w, { shape: 'box', x: 4 + i * 7, y: 1.5 + i, w: 1.2, h: 3, material: 'glass', group: 'target' });
    }
    return true;
  }
  return false;
}
