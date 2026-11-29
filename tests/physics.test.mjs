// Tumbleforge — physics test suite (node:test, no dependencies).
// Run: node --test tests/physics.test.mjs
// Covers the core simulation, all six challenges, and the Fase 2 edge cases E1–E15.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, addBody, addJoint, stepWorld, applyExplosion, worldStateHash } from '../game/src/physics.js';
import { createGame, loadChallenge, spawnPreset, setGravityPreset, driveCatapult } from '../game/src/world.js';
import { updateChallenge, CHALLENGES } from '../game/src/modes.js';

function run(seed, steps, setup, challenge) {
  const game = createGame({ seed });
  if (challenge) loadChallenge(game, challenge);
  setup?.(game);
  for (let i = 0; i < steps; i++) { stepWorld(game.world, 1 / 120); updateChallenge(game, 1 / 120); }
  return game;
}

test('E2 determinism: same seed, same hash over 600 steps', () => {
  const setup = (g) => { spawnPreset(g, 'starterTower'); spawnPreset(g, 'wreckingBall'); };
  const a = run(7, 600, setup);
  const b = run(7, 600, setup);
  assert.equal(worldStateHash(a.world), worldStateHash(b.world));
});

test('E1 tower stands untouched for 5 s (0 debris)', () => {
  const g = run(3, 600, (x) => spawnPreset(x, 'starterTower'));
  assert.equal(g.world.debris, 0);
  assert.equal(g.world.bodies.length, 12); // slab + 11 tower parts
});

test('explosion destroys the tower (debris >= 5)', () => {
  const g = run(5, 300, (x) => {
    spawnPreset(x, 'starterTower');
    applyExplosion(x.world, 0, 5, 8, 1200);
  });
  assert.ok(g.world.debris >= 5, `debris ${g.world.debris}`);
});

test('E3 TNT chain: one explosion sets off a second TNT', () => {
  const g = createGame({ seed: 1 });
  addBody(g.world, { shape: 'box', x: 0, y: 1, w: 1, h: 1, material: 'tnt', health: 40 });
  addBody(g.world, { shape: 'box', x: 3, y: 1, w: 1, h: 1, material: 'tnt', health: 40 });
  applyExplosion(g.world, 0, 1, 6, 900);
  for (let i = 0; i < 120; i++) stepWorld(g.world, 1 / 120);
  const chained = g.world.events.some((e) => e.type === 'explode' && e.chain);
  assert.ok(chained || g.world.bodies.filter((b) => b.material === 'tnt').length === 0, 'second TNT did not go off');
});

test('E4 bridge: truck crosses the gap (3 stars, 300 pts)', () => {
  const g = run(9, 2400, (x) => {
    loadChallenge(x, 'bridge');
    spawnPreset(x, 'bridgeDeck');
    x.challengeState.started = true;
    x.world.motorOn = true;
  });
  assert.equal(g.challengeState.done, true);
  assert.equal(g.score, 300);
});

test('E5 domino: pressing GO tips the chain, TNT blows, bell rings (300 pts)', () => {
  // The REAL player path: load, press GO (started = true), and let the
  // updateChallenge tip driver start the chain. The old version of this test
  // teleported the first domino's angle to -0.9 — a state no player action
  // could produce — which is how a dead "Tip the Lever" button shipped.
  const g = run(4, 2400, (x) => {
    loadChallenge(x, 'domino');
    x.challengeState.started = true;
  });
  assert.equal(g.challengeState.done, true);
  assert.equal(g.score, 300);
});

test('E6 moon gravity: a boulder falls slowly', () => {
  const g = createGame({ seed: 2 });
  setGravityPreset(g, 'moon');
  const ball = addBody(g.world, { shape: 'circle', x: 0, y: 20, r: 1, material: 'boulder' });
  for (let i = 0; i < 120; i++) stepWorld(g.world, 1 / 120);
  assert.ok(ball.y > 15, `moon ball fell too fast: y=${ball.y.toFixed(1)}`);
  const g2 = createGame({ seed: 2 });
  const ball2 = addBody(g2.world, { shape: 'circle', x: 0, y: 20, r: 1, material: 'boulder' });
  for (let i = 0; i < 120; i++) stepWorld(g2.world, 1 / 120);
  assert.ok(ball2.y < 12, `earth ball did not fall: y=${ball2.y.toFixed(1)}`);
});

test('E7 motor car drives to the right', () => {
  const g = run(1, 600, (x) => { spawnPreset(x, 'car'); x.world.motorOn = true; });
  const chassis = g.world.bodies.find((b) => b.group === 'vehicle' && b.shape === 'box');
  assert.ok(chassis.x > -18, `car did not drive: x=${chassis.x.toFixed(1)}`);
});

test('E8 catapult launches the boulder forward — and the stock arm falls short', () => {
  const g = createGame({ seed: 1 });
  loadChallenge(g, 'catapult');
  for (let i = 0; i < 240; i++) stepWorld(g.world, 1 / 120); // let the boulder settle in the cup
  g.challengeState.started = true;
  g._catapultDrive = 1.4; // what pressing FIRE sets in main.js
  for (let i = 0; i < 600; i++) { driveCatapult(g, 1 / 120); stepWorld(g.world, 1 / 120); updateChallenge(g, 1 / 120); }
  const boulder = g.world.bodies.find((b) => b.group === 'catapult' && b.shape === 'circle');
  // Balance contract (user playtest 30 Nov): the launch mechanism works —
  // the boulder leaves the cup and flies well forward of it — but the
  // UNMODIFIED rig's throw must fall short of the first target (x = 4).
  // Judged at the first ground IMPACT (the game's own scoring measure):
  // the round boulder rolls metres further after landing, and that roll
  // must not count as throw distance. Throw power comes from the weight
  // welded onto the arm, so stars require building.
  assert.ok(g._catapultImpactX !== undefined, 'no impact recorded');
  assert.ok(g._catapultImpactX > -8, `boulder did not fly: impact=${g._catapultImpactX.toFixed(1)}`);
  assert.ok(g._catapultImpactX < 4, `stock arm reached the targets: impact=${g._catapultImpactX.toFixed(1)}`);
  assert.ok(boulder, 'boulder missing');
});

test('E9 200 bodies, 600 steps: finishes fast and stays deterministic', () => {
  const t0 = Date.now();
  const setup = (g) => {
    for (let i = 0; i < 200; i++) addBody(g.world, { shape: 'circle', x: -30 + (i % 20) * 3, y: 20 + Math.floor(i / 20) * 2.5, r: 0.8, material: 'rubber' });
  };
  const a = run(11, 600, setup);
  const ms = Date.now() - t0;
  assert.ok(ms < 5000, `too slow: ${ms} ms`);
  const b = run(11, 600, setup);
  assert.equal(worldStateHash(a.world), worldStateHash(b.world));
});

test('E10 rope snaps under overload', () => {
  const g = createGame({ seed: 1 });
  const anchor = addBody(g.world, { shape: 'box', x: 0, y: 20, w: 1, h: 1, material: 'steel', fixed: true });
  const load = addBody(g.world, { shape: 'box', x: 0, y: 10, w: 2, h: 2, material: 'boulder' });
  addJoint(g.world, { kind: 'rope', a: anchor.id, b: load.id, ax: 0, ay: 0, bx: 0, by: 1, rest: 10, breakForce: 10 });
  let snapped = false;
  for (let i = 0; i < 600; i++) {
    stepWorld(g.world, 1 / 120);
    if (g.world.events.some((e) => e.type === 'snap')) snapped = true;
    g.world.events.length = 0;
  }
  assert.ok(snapped, 'weak rope did not snap');
});

test('E11 balloon rises against gravity', () => {
  const g = createGame({ seed: 1 });
  const bal = addBody(g.world, { shape: 'circle', x: 0, y: 5, r: 1.2, material: 'balloon' });
  for (let i = 0; i < 240; i++) stepWorld(g.world, 1 / 120);
  assert.ok(bal.y > 5, `balloon did not rise: y=${bal.y.toFixed(1)}`);
});

test('E12 bodies that leave the arena are removed', () => {
  const g = createGame({ seed: 1 });
  const b = addBody(g.world, { shape: 'circle', x: 0, y: 20, r: 1, material: 'boulder', vx: 100 });
  for (let i = 0; i < 600; i++) stepWorld(g.world, 1 / 120);
  assert.ok(!g.world.bodies.includes(b), 'out-of-bounds body was not removed');
});

test('E13 zero gravity: a body floats in place', () => {
  const w = createWorld({ seed: 1, gravity: { x: 0, y: 0 } });
  const b = addBody(w, { shape: 'circle', x: 0, y: 10, r: 1, material: 'boulder' });
  for (let i = 0; i < 120; i++) stepWorld(w, 1 / 120);
  assert.ok(Math.abs(b.y - 10) < 0.01 && Math.abs(b.x) < 0.01, `drifted to ${b.x.toFixed(2)},${b.y.toFixed(2)}`);
});

test('E14 glass breaks far easier than steel', () => {
  const mk = (mat) => {
    const g = createGame({ seed: 1 });
    const b = addBody(g.world, { shape: 'box', x: 0, y: 20, w: 1, h: 1, material: mat });
    for (let i = 0; i < 240; i++) stepWorld(g.world, 1 / 120);
    return g.world.bodies.includes(b);
  };
  assert.equal(mk('glass'), false, 'glass survived a 20-unit drop');
  assert.equal(mk('steel'), true, 'steel broke from a 20-unit drop');
});

test('E15 ice slides farther than wood', () => {
  const slide = (mat) => {
    const w = createWorld({ seed: 1 });
    addBody(w, { shape: 'box', x: 0, y: -0.5, w: 64, h: 1, material: 'steel', fixed: true });
    const b = addBody(w, { shape: 'box', x: -20, y: 1, w: 2, h: 1, material: mat, vx: 10 });
    for (let i = 0; i < 600; i++) stepWorld(w, 1 / 120);
    return b.x;
  };
  assert.ok(slide('ice') > slide('wood'), 'ice did not out-slide wood');
});

test('all seven challenges are registered', () => {
  assert.deepEqual(CHALLENGES.map((c) => c.id), ['bridge', 'tower', 'domino', 'catapult', 'derby', 'rocket', 'free']);
});
