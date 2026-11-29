// Tumbleforge — deterministic screenshot staging (?shot=collapse|bridge|vehicle|build&seed=N).
// Each shot builds a rich scene with only the public world/modes APIs, steps the fixed-step
// simulation, and calls done() so main.js can render once and flag window.__shotReady.

import { addBody, stepWorld } from './physics.js';
import { loadChallenge, setGravityPreset, spawnPreset } from './world.js';
import { addScore } from './modes.js';

export const SHOTS = {
  collapse: { title: 'Collapse Cam', desc: 'Tower mid-collapse, wrecking ball swinging in' },
  bridge: { title: 'Bridge Challenge', desc: 'Truck crossing a player-built bridge' },
  vehicle: { title: 'Moon Buggy', desc: 'Motor vehicle mid-flight over a ramp' },
  build: { title: 'Build Mode', desc: 'Half-built tower, toolbar and parts palette' },
};

// Per-shot camera: the toolbar covers the bottom ~35% of the frame, so the camera
// pans down (lookAt near the ground) and zooms in — otherwise the tower/bridge sit
// behind the toolbar and the frame is mostly empty sky. zoom 1.5 frames ~24 world
// units vertically; panY = lookAtY − 11.
export const SHOT_CAMERAS = {
  collapse: { zoom: 1.5, panX: 0, panY: -8 },
  bridge: { zoom: 1.5, panX: 0, panY: -8 },
  vehicle: { zoom: 1.5, panX: 0, panY: -6 },
  build: { zoom: 1.3, panX: 0, panY: -7 },
};

function stepN(game, n) {
  for (let i = 0; i < n; i++) stepWorld(game.world, 1 / 120);
  game.world.events.length = 0;
}

export function stageShot(game, name, seed, done) {
  const world = game.world;
  game.score = 0;
  game.slowMo = 1;
  if (name === 'collapse') {
    loadChallenge(game, 'free');
    spawnPreset(game, 'starterTower');
    spawnPreset(game, 'wreckingBall');
    // A few boulders mid-air for motion.
    addBody(world, { shape: 'circle', x: -14, y: 20, r: 0.9, material: 'boulder', group: 'debris' });
    addBody(world, { shape: 'circle', x: 10, y: 24, r: 0.7, material: 'rubber', group: 'debris' });
    stepN(game, 200); // 1.67 s: the wrecking ball has hit and the tower is coming apart
    game.slowMo = 0.25;
    game.score = 1240;
    addScore(game, 0, 2, 16, '+1.240 DEBRIS');
    addScore(game, 0, -6, 12, 'COLLAPSE CAM x0.25');
  } else if (name === 'bridge') {
    loadChallenge(game, 'bridge'); // spawns the truck on the left cliff
    spawnPreset(game, 'bridgeDeck'); // welded deck, flush with the approach roads
    game.challengeState.started = true;
    game.world.motorOn = true;
    stepN(game, 420); // 3.5 s: the truck is mid-bridge when the shutter falls
    game.score = 860;
  } else if (name === 'vehicle') {
    setGravityPreset(game, 'moon');
    loadChallenge(game, 'free');
    // Ramp + car mid-flight.
    addBody(world, { shape: 'box', x: -16, y: 1.5, w: 10, h: 3, angle: 0.5, material: 'steel', fixed: true, group: 'level' });
    spawnPreset(game, 'car');
    const car = world.bodies.filter((b) => b.group === 'vehicle');
    for (const b of car) { b.vx = 14; b.vy = 9; b.x += 8; b.y += 6; }
    spawnPreset(game, 'dominoRow');
    stepN(game, 45);
    game.score = 430;
  } else {
    // build (default)
    loadChallenge(game, 'free');
    spawnPreset(game, 'starterTower');
    addBody(world, { shape: 'box', x: 12, y: 1, w: 4, h: 0.6, material: 'wood', group: 'player' });
    addBody(world, { shape: 'box', x: 12, y: 2, w: 0.6, h: 2, material: 'wood', group: 'player' });
    addBody(world, { shape: 'circle', x: 16, y: 1.2, r: 1.1, material: 'rubber', motor: { power: 6 }, group: 'player' });
    addBody(world, { shape: 'box', x: 16, y: 3.2, w: 1, h: 1, material: 'tnt', group: 'player' });
    stepN(game, 30);
    game.score = 120;
  }
  if (done) done();
}
