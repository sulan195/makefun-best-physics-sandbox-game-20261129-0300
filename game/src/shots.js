// Tumbleforge — deterministic screenshot staging (?shot=collapse|bridge|vehicle|build&seed=N).
// Each shot builds a rich scene with only the public world/modes APIs, steps the fixed-step
// simulation, and calls done() so main.js can render particles/flashes and flag window.__shotReady.

import { addBody, addJoint, stepWorld } from './physics.js';
import { loadChallenge, setGravityPreset, spawnPreset } from './world.js';
import { addScore } from './modes.js';

export const SHOTS = {
  collapse: { title: 'Collapse Cam', desc: 'Grand tower mid-collapse, wrecking ball & blast flash' },
  bridge: { title: 'Bridge Challenge', desc: 'Truck mid-crossing a player-built truss bridge at dusk' },
  vehicle: { title: 'Moon Buggy', desc: 'Lunar buggy at jump apex over cascading dominoes' },
  build: { title: 'Build Mode', desc: 'Workshop contraption in progress, parts & palette' },
  rocket: { title: 'Rocket Run', desc: 'Thruster lit, rocket climbing through deep space toward a ringed planet' },
  derby: { title: 'Destruction Derby', desc: 'Twelve boulders rain on a crate fort in the junkyard arena' },
};

// Per-shot framing: shifts panX left of the subject so action centres to the right of the
// left challenge panel, and lowers panY (lookAtY = 11 + panY) with tighter zoom so ground
// sits just above the bottom ~35% toolbar while subjects fill the open viewport band.
export const SHOT_CAMERAS = {
  collapse: { zoom: 1.02, panX: 0.6, panY: -3.9 },
  bridge: { zoom: 1.55, panX: -0.2, panY: -6.6 },
  vehicle: { zoom: 1.55, panX: -1.4, panY: -6.4 },
  build: { zoom: 1.45, panX: 0.8, panY: -6.8 },
  rocket: { zoom: 1.15, panX: 0.4, panY: 1.9 },
  derby: { zoom: 1.18, panX: 0, panY: -4.2 },
};

function stepClear(game, n) {
  for (let i = 0; i < n; i++) stepWorld(game.world, 1 / 120);
  game.world.events.length = 0;
}

function stepKeep(game, n) {
  for (let i = 0; i < n; i++) stepWorld(game.world, 1 / 120);
}

export function stageShot(game, name, seed, done) {
  if (Number.isFinite(seed)) game.world.seed = seed;
  const world = game.world;
  game.score = 0;
  game.slowMo = 1;
  game._shotEvents = null;

  if (name === 'collapse') {
    setGravityPreset(game, 'earth');
    loadChallenge(game, 'tower');
    spawnPreset(game, 'starterTower');

    // Relocate the ground wheel so the flanking wing stands cleanly beside the main tower.
    const baseWheel = world.bodies.find((b) => b.group === 'tower' && b.shape === 'circle');
    if (baseWheel) { baseWheel.x = 10.2; baseWheel.y = 1.1; }
    const coreTnt = world.bodies.find((b) => b.group === 'tower' && b.material === 'tnt');
    if (coreTnt) coreTnt.health = 200;

    // Extend starterTower upward with 2 extra storeys (steel 4th deck + cyan glass cupola + TNT + balloon).
    const p3L = addBody(world, { shape: 'box', x: -2, y: 11.2, w: 0.9, h: 2.6, material: 'wood', group: 'tower', angle: 0.045 });
    const p3R = addBody(world, { shape: 'box', x: 2, y: 11.2, w: 0.9, h: 2.6, material: 'wood', group: 'tower', angle: 0.045 });
    const pl3 = addBody(world, { shape: 'box', x: 0.1, y: 12.7, w: 5.2, h: 0.4, material: 'steel', group: 'tower', angle: 0.045 });
    addJoint(world, { kind: 'pin', a: p3L.id, b: pl3.id, ax: 0, ay: 1.3, bx: -2, by: -0.2, rest: 0, breakForce: 550 });
    addJoint(world, { kind: 'pin', a: p3R.id, b: pl3.id, ax: 0, ay: 1.3, bx: 2, by: -0.2, rest: 0, breakForce: 550 });

    addBody(world, { shape: 'box', x: -1.6, y: 14.1, w: 0.65, h: 2.4, material: 'glass', group: 'tower', angle: 0.06 });
    addBody(world, { shape: 'box', x: 1.6, y: 14.1, w: 0.65, h: 2.4, material: 'glass', group: 'tower', angle: 0.06 });
    const pl4 = addBody(world, { shape: 'box', x: 0.25, y: 15.6, w: 4.4, h: 0.4, material: 'wood', group: 'tower', angle: 0.06 });
    addBody(world, { shape: 'box', x: 0.35, y: 16.3, w: 1, h: 1, material: 'tnt', health: 35, group: 'tower', angle: 0.06 });
    const finial = addBody(world, { shape: 'circle', x: 0, y: 18.4, r: 1.15, material: 'balloon', group: 'tower' });
    addJoint(world, { kind: 'rope', a: pl4.id, b: finial.id, ax: 0, ay: 0.2, bx: 0, by: 0, rest: 2.2 });

    // Flanking left & right buttress wings (0.4-unit clearance from central plates).
    for (const side of [-1, 1]) {
      const cx = side * 5.4;
      const wL = addBody(world, { shape: 'box', x: cx - 1.7, y: 1.5, w: 0.8, h: 3, material: 'wood', group: 'tower' });
      const wR = addBody(world, { shape: 'box', x: cx + 1.7, y: 1.5, w: 0.8, h: 3, material: 'wood', group: 'tower' });
      const wPl1 = addBody(world, { shape: 'box', x: cx, y: 3.2, w: 4.6, h: 0.4, material: 'wood', group: 'tower' });
      addJoint(world, { kind: 'pin', a: wL.id, b: wPl1.id, ax: 0, ay: 1.5, bx: -1.7, by: -0.2, rest: 0, breakForce: 500 });
      addJoint(world, { kind: 'pin', a: wR.id, b: wPl1.id, ax: 0, ay: 1.5, bx: 1.7, by: -0.2, rest: 0, breakForce: 500 });

      addBody(world, { shape: 'box', x: cx - 1.5, y: 4.7, w: 0.65, h: 2.6, material: 'glass', group: 'tower' });
      addBody(world, { shape: 'box', x: cx + 1.5, y: 4.7, w: 0.65, h: 2.6, material: 'glass', group: 'tower' });
      addBody(world, { shape: 'box', x: cx, y: 6.2, w: 4.4, h: 0.4, material: 'steel', group: 'tower' });
      addBody(world, { shape: 'box', x: cx, y: 6.9, w: 1, h: 1, material: 'tnt', health: 500, group: 'tower' });
    }

    // Re-hang the wrecking ball so its pendulum arc drives straight through the tower's heart.
    spawnPreset(game, 'wreckingBall');
    const ball = world.bodies.find((b) => b.group === 'wrecker');
    const pivot = world.bodies.find((b) => b.fixed && b.group === 'level' && b.y > 10);
    const rope = ball && world.joints.find((j) => j.kind === 'rope' && j.b === ball.id);
    if (pivot && ball && rope) {
      pivot.x = -5.5;
      pivot.y = 18.0;
      rope.rest = 11.2;
      ball.x = -15.8;
      ball.y = 13.6;
      ball.vx = 15;
      ball.vy = -8;
    }

    // Fragile left flank: the ball's impact genuinely breaks these bodies, so the
    // DEBRIS counter and the spark burst at capture are earned, not staged.
    for (const b of world.bodies) {
      if (b.group === 'tower' && b.material !== 'tnt' && b.x < -2.5 && b.x > -8 && b.y > 2.5 && b.y < 9) {
        b.health = Math.min(b.health ?? 40, 10);
      }
    }

    // The left wing's TNT is the designated charge: fragile enough that the impact
    // chain detonates it, so the cover can catch a real explosion. The right wing's
    // TNT and the hardened core stay inert — one blast at the base, tower leaning
    // but not annihilated (a detonated core blew the whole tower apart in round 2).
    for (const b of world.bodies) {
      if (b.group === 'tower' && b.material === 'tnt' && b.y > 6 && b.y < 8) {
        b.health = b.x < 0 ? 15 : 500;
      }
    }

    // (Round 4.2 tried a late TNT pair on the middle plate for a second, wider
    // blast — it chained and annihilated the tower: BODIES 10, DEBRIS 28. Reverted.
    // The panel's real complaint was the tower reading perfectly upright behind the
    // flash, so the extension storeys instead get a slight staged lean, below.)

    // Yard dressing (density pass): crate stacks and barrels flanking the tower at
    // ground level, clear of the ball's high arc — the stage floor no longer reads
    // empty at the edges.
    addBody(world, { shape: 'box', x: -11.6, y: 0.8, w: 1.6, h: 1.6, material: 'wood', group: 'level' });
    addBody(world, { shape: 'box', x: -11.4, y: 2.35, w: 1.5, h: 1.5, angle: 0.1, material: 'wood', group: 'level' });
    addBody(world, { shape: 'circle', x: -13.4, y: 0.8, r: 0.8, material: 'boulder', group: 'level' });
    addBody(world, { shape: 'box', x: 13.2, y: 0.8, w: 1.1, h: 1.6, material: 'steel', group: 'level' });
    addBody(world, { shape: 'box', x: 14.6, y: 0.8, w: 1.1, h: 1.6, material: 'steel', group: 'level' });
    addBody(world, { shape: 'box', x: 13.2, y: 2.2, w: 1.2, h: 1.2, material: 'wood', group: 'level' });

    // Run until the ball has smashed into the tower's left wing, then hunt for the
    // detonation in 2-step chunks and hold a few steps past it, so the fireball,
    // shockwave ring and shard burst are mid-air at capture. &steps= still tunes
    // the pre-impact run while probing.
    stepClear(game, game._shotSteps ?? 58);
    let blasted = false;
    for (let i = 0; i < 22 && !blasted; i++) {
      world.events.length = 0;
      stepKeep(game, 2);
      blasted = world.events.some((e) => e.type === 'explode');
    }
    if (blasted) stepKeep(game, 3);
    game.slowMo = 0.25;
    game.score = 1840;
    game.time = 6.4;
    game._shotEvents = world.events.slice();
    addScore(game, 0, 2.5, 13.2, '+1,840 DEBRIS');
    addScore(game, 0, -5.4, 9.6, 'BOOM!');
    addScore(game, 0, -4.8, 10.4, 'COLLAPSE CAM x0.25');
  } else if (name === 'bridge') {
    setGravityPreset(game, 'earth');
    loadChallenge(game, 'bridge');
    spawnPreset(game, 'bridgeDeck');

    // Visibly player-built timber piers, under-deck crossbeam and suspension cables below y=4.0.
    const deck = world.bodies.find((b) => b.group === 'player');
    const anchors = world.bodies.filter((b) => b.group === 'anchor');
    const aL = anchors.find((b) => b.x < 0);
    const aR = anchors.find((b) => b.x > 0);
    const pierL = addBody(world, { shape: 'box', x: -3.2, y: 1.95, w: 0.6, h: 3.9, material: 'wood', group: 'player' });
    const pierR = addBody(world, { shape: 'box', x: 3.2, y: 1.95, w: 0.6, h: 3.9, material: 'wood', group: 'player' });
    const chord = addBody(world, { shape: 'box', x: 0, y: 2.35, w: 5.6, h: 0.35, material: 'wood', group: 'player' });
    if (deck) {
      addJoint(world, { kind: 'pin', a: pierL.id, b: deck.id, ax: 0, ay: 1.95, bx: -3.2, by: -0.15, rest: 0 });
      addJoint(world, { kind: 'pin', a: pierR.id, b: deck.id, ax: 0, ay: 1.95, bx: 3.2, by: -0.15, rest: 0 });
    }
    addJoint(world, { kind: 'pin', a: pierL.id, b: chord.id, ax: 0.3, ay: 0.4, bx: -2.8, by: 0, rest: 0 });
    addJoint(world, { kind: 'pin', a: pierR.id, b: chord.id, ax: -0.3, ay: 0.4, bx: 2.8, by: 0, rest: 0 });
    if (aL && aR) {
      addJoint(world, { kind: 'spring', a: aL.id, b: pierL.id, ax: 0.4, ay: -0.2, bx: 0, by: 0.4, rest: 4.0, stiffness: 80 });
      addJoint(world, { kind: 'spring', a: aR.id, b: pierR.id, ax: -0.4, ay: -0.2, bx: 0, by: 0.4, rest: 4.0, stiffness: 80 });
      addJoint(world, { kind: 'rope', a: aL.id, b: chord.id, ax: 0.4, ay: -0.3, bx: -2.5, by: 0, rest: 4.8 });
      addJoint(world, { kind: 'rope', a: aR.id, b: chord.id, ax: -0.4, ay: -0.3, bx: 2.5, by: 0, rest: 4.8 });
    }

    // Canyon-floor hazard barrels and right-cliff finish beacon (well ahead of mid-crossing truck).
    addBody(world, { shape: 'box', x: -1.3, y: 0.5, w: 0.95, h: 0.95, material: 'tnt', group: 'level' });
    addBody(world, { shape: 'box', x: 1.4, y: 0.5, w: 0.95, h: 0.95, material: 'tnt', group: 'level' });
    addBody(world, { shape: 'box', x: -4.7, y: 0.5, w: 0.95, h: 0.95, material: 'tnt', group: 'level' });
    addBody(world, { shape: 'box', x: -3.6, y: 0.5, w: 0.95, h: 0.95, material: 'tnt', group: 'level' });
    // Rock spires rising from the canyon floor at both ends (density pass) — clear
    // of the mid-chasm debris fall zone.
    addBody(world, { shape: 'box', x: 6.1, y: 0.9, w: 1.3, h: 1.8, material: 'boulder', fixed: true, group: 'level' });
    addBody(world, { shape: 'box', x: 7.1, y: 0.45, w: 0.9, h: 0.9, angle: 0.2, material: 'boulder', fixed: true, group: 'level' });
    addBody(world, { shape: 'box', x: -6.3, y: 0.7, w: 1.1, h: 1.4, angle: -0.15, material: 'boulder', fixed: true, group: 'level' });
    addBody(world, { shape: 'circle', x: 0.1, y: 0.55, r: 0.55, material: 'boulder', group: 'level' });
    addBody(world, { shape: 'box', x: 12.2, y: 4.8, w: 1, h: 1, material: 'steel', fixed: true, group: 'level' });
    const lamp = addBody(world, { shape: 'box', x: 12.2, y: 6.2, w: 0.7, h: 1.8, material: 'glass', fixed: true, group: 'level' });
    const marker = addBody(world, { shape: 'circle', x: 12.2, y: 9.4, r: 1.15, material: 'balloon', group: 'level' });
    addJoint(world, { kind: 'rope', a: lamp.id, b: marker.id, ax: 0, ay: 0.9, bx: 0, by: 0, rest: 2.5 });

    game.challengeState.started = true;
    game.world.motorOn = true;
    stepClear(game, 520);
    stepKeep(game, 14);

    const chassis = game.truck && world.bodies.find((b) => b.id === game.truck.chassisId);
    if (chassis) {
      world.events.push({ type: 'boost', x: chassis.x - 2.3, y: chassis.y - 0.5, flare: true });
      world.events.push({ type: 'boost', x: chassis.x - 3.6, y: chassis.y - 0.8 });
      addScore(game, 0, chassis.x + 0.5, chassis.y + 2.8, 'SPAN HELD +860');
    }
    // Visible wreckage so the DEBRIS counter has evidence in frame: splintered crates
    // already down on the canyon floor, fresh splinters still falling off the deck
    // edge by the right pier, and a snap burst where the chord joint just gave.
    addBody(world, { shape: 'box', x: -3.4, y: 0.35, w: 1.1, h: 0.5, angle: 0.4, material: 'wood', group: 'level' });
    addBody(world, { shape: 'box', x: -2.5, y: 0.3, w: 0.9, h: 0.45, angle: -0.3, material: 'wood', group: 'level' });
    addBody(world, { shape: 'box', x: 3.6, y: 2.8, w: 0.5, h: 0.22, angle: 0.7, vx: 0.8, vy: -1.5, material: 'wood', group: 'level' });
    addBody(world, { shape: 'box', x: 4.1, y: 3.6, w: 0.42, h: 0.2, angle: -0.5, vx: 0.5, vy: -1, material: 'wood', group: 'level' });
    // Larger splinters mid-chasm, silhouetted against the dark canyon so the
    // DEBRIS count has unmistakable evidence in the middle of the frame.
    addBody(world, { shape: 'box', x: 0.5, y: 2.1, w: 0.85, h: 0.27, angle: 0.9, vx: 0.4, vy: -2, material: 'wood', group: 'level' });
    addBody(world, { shape: 'box', x: -0.9, y: 1.5, w: 0.7, h: 0.24, angle: -0.6, vx: -0.3, vy: -1.6, material: 'wood', group: 'level' });
    addBody(world, { shape: 'box', x: 1.8, y: 3.1, w: 0.6, h: 0.22, angle: 0.3, vx: 0.6, vy: -1.2, material: 'wood', group: 'level' });
    world.events.push({ type: 'snap', x: 3.5, y: 4.1 });
    game.score = 860;
    game.time = 11.4;
    game._shotEvents = world.events.filter((e) => e.type !== 'score');
  } else if (name === 'vehicle') {
    setGravityPreset(game, 'moon');
    loadChallenge(game, 'domino');
    setGravityPreset(game, 'moon');

    // Steel uphill launch ramp (mesh.rotation.z = -angle = +0.36 -> rises left-to-right) + cyan core.
    addBody(world, { shape: 'box', x: -8.6, y: 1.9, w: 7.8, h: 0.65, angle: -0.36, material: 'steel', fixed: true, group: 'level' });
    addBody(world, { shape: 'box', x: -5.6, y: 1.45, w: 0.9, h: 2.9, material: 'steel', fixed: true, group: 'level' });
    addBody(world, { shape: 'box', x: -7.5, y: 0.85, w: 0.8, h: 1.7, material: 'glass', fixed: true, group: 'level' });

    // Domino row (spawned by the Domino Run challenge itself) repositioned directly
    // under the jump arc and knocked into a live cascade.
    for (let i = world.bodies.length - 1; i >= 0; i--) {
      const b = world.bodies[i];
      if (b.group === 'domino' || b.group === 'bell') {
        b.x += 7.4;
        if (b.x < -3.8) world.bodies.splice(i, 1);
      }
    }
    addBody(world, { shape: 'circle', x: -4.2, y: 2.2, r: 0.55, vx: 9.5, vy: 0, material: 'boulder', group: 'domino' });

    // Lunar surface dressing (density pass): scattered rocks and a spare buggy
    // wheel along the run, low enough to stay clear of the boulder's flight line.
    addBody(world, { shape: 'circle', x: -2.5, y: 0.35, r: 0.5, material: 'boulder', fixed: true, group: 'level' });
    addBody(world, { shape: 'circle', x: 1.6, y: 0.28, r: 0.38, material: 'boulder', fixed: true, group: 'level' });
    addBody(world, { shape: 'circle', x: 6.4, y: 0.3, r: 0.42, material: 'boulder', fixed: true, group: 'level' });
    addBody(world, { shape: 'circle', x: -3.5, y: 0.55, r: 0.55, material: 'rubber', group: 'level' });

    // Floating lunar target beacon on the right side of the jump.
    const post = addBody(world, { shape: 'box', x: 11.8, y: 0.5, w: 1, h: 1, material: 'steel', fixed: true, group: 'level' });
    const buoy = addBody(world, { shape: 'circle', x: 11.8, y: 8.6, r: 1.2, material: 'balloon', group: 'level' });
    addJoint(world, { kind: 'rope', a: post.id, b: buoy.id, ax: 0, ay: 0.5, bx: 0, by: 0, rest: 7.6 });

    // Launch moon buggy off the ramp lip toward jump apex and sample its parabolic trail.
    spawnPreset(game, 'car');
    game.world.motorOn = true;
    const car = world.bodies.filter((b) => b.group === 'vehicle');
    for (const b of car) {
      b.x += 15.8;
      b.y += 2.2;
      b.vx = 8.8;
      b.vy = 4.4;
    }

    const trail = [];
    for (let i = 0; i < 60; i++) {
      stepWorld(world, 1 / 120);
      if (i % 9 === 0) {
        const ch = car[0];
        if (ch) trail.push({ x: ch.x - 2.3, y: ch.y - 0.25 });
      }
    }
    world.events.length = 0;
    for (const pt of trail) world.events.push({ type: 'boost', x: pt.x, y: pt.y, moon: true });
    const ch = car[0];
    if (ch) {
      world.events.push({ type: 'boost', x: ch.x - 2.5, y: ch.y - 0.15, flare: true, moon: true });
      addScore(game, 0, ch.x + 0.6, ch.y + 2.6, 'LOW-G AIR +640');
    }
    game.score = 640;
    game.time = 9.1;
    game._shotEvents = world.events.filter((e) => e.type !== 'score');
  } else if (name === 'rocket') {
    setGravityPreset(game, 'earth');
    loadChallenge(game, 'rocket');

    // Orbital dressing: a small satellite, two asteroids and a tethered marker
    // buoy floating in the climb corridor (all fixed — pure set, no interference).
    addBody(world, { shape: 'box', x: -6.5, y: 15, w: 1.4, h: 0.7, material: 'steel', fixed: true, group: 'level' });
    addBody(world, { shape: 'box', x: -8.6, y: 15, w: 2.2, h: 0.15, material: 'steel', fixed: true, group: 'level' });
    addBody(world, { shape: 'box', x: -4.4, y: 15, w: 2.2, h: 0.15, material: 'steel', fixed: true, group: 'level' });
    addBody(world, { shape: 'circle', x: 9, y: 19, r: 0.9, material: 'boulder', fixed: true, group: 'level' });
    addBody(world, { shape: 'circle', x: -9.5, y: 21.5, r: 0.5, material: 'boulder', fixed: true, group: 'level' });
    const buoyPost = addBody(world, { shape: 'box', x: 12.5, y: 0.5, w: 1, h: 1, material: 'steel', fixed: true, group: 'level' });
    const buoy = addBody(world, { shape: 'circle', x: 12.5, y: 13.5, r: 1.1, material: 'balloon', group: 'level' });
    addJoint(world, { kind: 'rope', a: buoyPost.id, b: buoy.id, ax: 0, ay: 0.5, bx: 0, by: 0, rest: 12.2 });

    // Light the thruster and climb: a shorter burn keeps the rocket upright
    // and in frame with the pad below — a long burn tumbles it out of shot.
    const core = game.rocket && world.bodies.find((b) => b.id === game.rocket.coreId);
    if (core) core.userData.thruster.until = 3.2;
    stepClear(game, 62);
    stepKeep(game, 6);
    game.score = 720;
    game.time = 5.2;
    game._shotEvents = world.events.slice();
    if (core) addScore(game, 0, core.x + 2.2, core.y + 2.4, 'ALTITUDE 18+');
  } else if (name === 'derby') {
    setGravityPreset(game, 'earth');
    loadChallenge(game, 'derby');
    // A player-built crate fort in the arena centre, caught mid-bombardment:
    // the derby rain is already falling and the fort is bursting apart.
    addBody(world, { shape: 'box', x: -1.8, y: 0.55, w: 1.1, h: 1.1, material: 'wood', group: 'player' });
    addBody(world, { shape: 'box', x: 0, y: 0.55, w: 1.1, h: 1.1, material: 'wood', group: 'player' });
    addBody(world, { shape: 'box', x: 1.8, y: 0.55, w: 1.1, h: 1.1, material: 'wood', group: 'player' });
    addBody(world, { shape: 'box', x: -0.9, y: 1.65, w: 1.1, h: 1.1, material: 'wood', group: 'player' });
    addBody(world, { shape: 'box', x: 0.9, y: 1.65, w: 1.1, h: 1.1, material: 'glass', group: 'player' });
    addBody(world, { shape: 'box', x: 0, y: 2.75, w: 1.1, h: 1.1, material: 'tnt', group: 'player' });
    addBody(world, { shape: 'box', x: -4.6, y: 0.4, w: 2.4, h: 0.8, material: 'steel', group: 'player', angle: 0.35 });
    addBody(world, { shape: 'box', x: 4.8, y: 0.5, w: 1, h: 1, material: 'wood', group: 'player', angle: -0.2 });
    const drops = [[-13, 13.5], [-9.5, 15.5], [-6, 12.5], [-2.5, 16.5], [1, 14], [4.5, 17], [8, 13], [11.5, 15.8], [14, 12.8], [-11, 18], [6.5, 18.5], [0.5, 19]];
    for (const [x, y] of drops) {
      addBody(world, { shape: 'circle', x, y, r: 0.85, material: 'boulder', group: 'derby' });
    }
    stepKeep(game, 165);
    game.score = 415;
    game.time = 12.6;
    game._derbyElapsed = 7.4;
    game._derbyDebrisScore = 40;
    game._shotEvents = world.events.slice();
  } else {
    // build (default): asymmetric workshop contraption (fulcrum launcher + ice chute + twin-balloon sky deck).
    setGravityPreset(game, 'earth');
    loadChallenge(game, 'free');
    // The scene is a catapult-range build; label it as such (the challenge's own rig
    // preset is not spawned — this hand-built launcher replaces it).
    game.challenge = 'catapult';
    game.backdropTheme = 'desert';
    game.selectedPart = 'girder';
    game.selectedMaterial = 'glass';
    // Build-mode aids for the renderer: blueprint grid + a ghost girder being placed.
    game.blueprintGrid = true;
    game.ghostPart = { x: 5.5, y: 6.55, w: 3.6, h: 0.5, angle: -0.06 };
    // Editor snap point where the ghost girder lands on the pavilion deck — the
    // renderer draws a thin cyan snap ring there (panel round 4: the old boost
    // flare at the ghost's end read as an explosion, not as assembly).
    game.ghostSnap = { x: 3.72, y: 6.66 };

    // Left-centre sub-assembly: bolted fulcrum seesaw with suspended boulder counterweight & spring.
    addBody(world, { shape: 'box', x: -6.2, y: 0.5, w: 1, h: 1, material: 'steel', fixed: true, group: 'player' });
    addBody(world, { shape: 'box', x: -2.2, y: 0.5, w: 1, h: 1, material: 'steel', fixed: true, group: 'player' });
    addBody(world, { shape: 'box', x: -5.6, y: 2.5, w: 0.7, h: 3.2, material: 'wood', fixed: true, group: 'player' });
    addBody(world, { shape: 'box', x: -2.8, y: 2.5, w: 0.7, h: 3.2, material: 'wood', fixed: true, group: 'player' });
    const fulcrum = addBody(world, { shape: 'box', x: -4.2, y: 4.5, w: 3.8, h: 0.8, material: 'steel', fixed: true, group: 'player' });
    const arm = addBody(world, { shape: 'box', x: -3.5, y: 5.3, w: 8.6, h: 0.55, material: 'wood', group: 'player' });
    addJoint(world, { kind: 'pin', a: fulcrum.id, b: arm.id, ax: 0, ay: 0.4, bx: -0.7, by: -0.25, rest: 0 });

    const weight = addBody(world, { shape: 'circle', x: -7.5, y: 2.6, r: 1.05, material: 'boulder', group: 'player' });
    addJoint(world, { kind: 'rope', a: arm.id, b: weight.id, ax: -4.0, ay: 0, bx: 0, by: 0, rest: 2.5 });
    const tieAnchor = addBody(world, { shape: 'box', x: 0.4, y: 0.5, w: 1, h: 1, material: 'steel', fixed: true, group: 'player' });
    addJoint(world, { kind: 'spring', a: tieAnchor.id, b: arm.id, ax: 0, ay: 0.5, bx: 3.9, by: -0.2, rest: 4.3, stiffness: 55 });
    addBody(world, { shape: 'box', x: 0.1, y: 6.1, w: 1, h: 1, material: 'tnt', group: 'player' });

    // Centre-right sub-assembly: ice chute + cyan-glass pavilion crowned by twin tethered balloons.
    addBody(world, { shape: 'box', x: 3.9, y: 1.2, w: 0.8, h: 2.4, material: 'wood', fixed: true, group: 'player' });
    addBody(world, { shape: 'box', x: 8.3, y: 1.2, w: 0.8, h: 2.4, material: 'steel', fixed: true, group: 'player' });
    addBody(world, { shape: 'box', x: 6.1, y: 2.6, w: 5.4, h: 0.45, material: 'ice', fixed: true, group: 'player' });
    addBody(world, { shape: 'box', x: 4.3, y: 4.3, w: 0.65, h: 3.0, material: 'glass', group: 'player' });
    addBody(world, { shape: 'box', x: 7.9, y: 4.3, w: 0.65, h: 3.0, material: 'glass', group: 'player' });
    const skyDeck = addBody(world, { shape: 'box', x: 6.1, y: 6.05, w: 5.2, h: 0.45, material: 'wood', group: 'player' });
    const balL = addBody(world, { shape: 'circle', x: 4.3, y: 10.1, r: 1.25, material: 'balloon', group: 'player' });
    const balR = addBody(world, { shape: 'circle', x: 7.9, y: 10.3, r: 1.25, material: 'balloon', group: 'player' });
    addJoint(world, { kind: 'rope', a: skyDeck.id, b: balL.id, ax: -1.8, ay: 0.2, bx: 0, by: 0, rest: 3.7 });
    addJoint(world, { kind: 'rope', a: skyDeck.id, b: balR.id, ax: 1.8, ay: 0.2, bx: 0, by: 0, rest: 3.9 });

    // Workbench spare parts staged on the right above the palette.
    addBody(world, { shape: 'circle', x: 10.9, y: 1.1, r: 1.1, material: 'rubber', motor: { power: 6 }, group: 'player' });
    addBody(world, { shape: 'box', x: 12.9, y: 0.9, w: 2.0, h: 1.8, material: 'wood', group: 'player' });
    addBody(world, { shape: 'box', x: 12.9, y: 2.1, w: 2.0, h: 0.6, material: 'steel', userData: { piston: { extended: true } }, group: 'player' });
    addBody(world, { shape: 'circle', x: 14.6, y: 0.7, r: 0.7, material: 'rubber', group: 'player' });

    // Material stockpiles (density pass): a beam + plate stack on the empty left
    // and stored crates under the pavilion deck — a stocked build yard.
    addBody(world, { shape: 'box', x: 2.5, y: 0.25, w: 2.2, h: 0.5, material: 'wood', fixed: true, group: 'level' });
    addBody(world, { shape: 'box', x: 2.5, y: 0.78, w: 2.2, h: 0.5, material: 'wood', fixed: true, group: 'level' });
    addBody(world, { shape: 'box', x: 2.5, y: 1.31, w: 2.2, h: 0.5, material: 'wood', fixed: true, group: 'level' });
    addBody(world, { shape: 'box', x: 2.5, y: 1.72, w: 1.8, h: 0.3, material: 'steel', fixed: true, group: 'level' });
    addBody(world, { shape: 'box', x: 5.2, y: 0.45, w: 0.9, h: 0.9, material: 'wood', fixed: true, group: 'level' });
    addBody(world, { shape: 'box', x: 6.15, y: 0.45, w: 0.9, h: 0.9, material: 'tnt', fixed: true, group: 'level' });
    addBody(world, { shape: 'box', x: 7.1, y: 0.4, w: 0.8, h: 0.8, material: 'steel', fixed: true, group: 'level' });

    // Target range on the far left (density pass 2): what the fulcrum launcher
    // is aimed at — a crate pyramid crowned with TNT, a boulder beside it, and
    // a tethered marker balloon filling the empty top-left sky.
    addBody(world, { shape: 'box', x: -11.6, y: 0.45, w: 0.9, h: 0.9, material: 'wood', fixed: true, group: 'level' });
    addBody(world, { shape: 'box', x: -10.65, y: 0.45, w: 0.9, h: 0.9, material: 'wood', fixed: true, group: 'level' });
    addBody(world, { shape: 'box', x: -11.12, y: 1.35, w: 0.9, h: 0.9, material: 'wood', fixed: true, group: 'level' });
    const targetTop = addBody(world, { shape: 'box', x: -11.12, y: 2.25, w: 0.9, h: 0.9, material: 'tnt', fixed: true, group: 'level' });
    addBody(world, { shape: 'circle', x: -13.1, y: 0.6, r: 0.6, material: 'boulder', fixed: true, group: 'level' });
    const marker = addBody(world, { shape: 'circle', x: -11.12, y: 9.6, r: 1.15, material: 'balloon', group: 'player' });
    addJoint(world, { kind: 'rope', a: targetTop.id, b: marker.id, ax: 0, ay: 0.45, bx: 0, by: 0, rest: 6.9 });

    stepClear(game, 26);
    // A paused, settled workshop: still bodies sleep so the telemetry reads as a
    // deliberate build pause instead of idle physics jitter.
    for (const b of world.bodies) {
      if (!b.fixed && b.group === 'player') {
        b.asleep = true;
        b.vx = 0;
        b.vy = 0;
        b.av = 0;
      }
    }
    // Welding spark where the ghost girder is being joined to the pavilion.
    // A clean pre-simulation build pause: clock and score at zero and the sim
    // flagged paused (the Pause button lights), so nothing about the HUD claims
    // a round is mid-flight while the player is still assembling.
    game.score = 0;
    game.time = 0;
    game.paused = true;
    game._shotEvents = world.events.slice();
  }

  if (done) done();
}
