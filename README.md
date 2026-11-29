# makefun-best-physics-sandbox-game-20261129-0300

[![make.fun · best-physics-sandbox-game-20261129-0300](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/sulan195/makefun-best-physics-sandbox-game-20261129-0300/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/sulan195/makefun-best-physics-sandbox-game-20261129-0300/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)

**Tumbleforge** is a 3D physics sandbox game built for the make.fun bounty **"Make the best physics sandbox game"** (`best-physics-sandbox-game-20261129-0300`, $100 USDC in escrow, top 50 entries share the prize). Build wobbling towers from wooden beams, plates, and girders, wire up motor wheels, springs, pistons, and ropes, then smash it all with a wrecking ball, TNT, or a demolition quake — and watch the collapse in slow motion. The physics is a custom deterministic 2D engine (fixed 1/120 s steps, seeded RNG, two-point contact manifolds, pin/spring/rope joints) rendered as real 3D with Three.js: extruded bodies, a shadow-casting sun, and a foundry floor. No network, no assets, no build step.

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080.

You can also serve `game/` with any static server and open `game/index.html`.

To hand in locally:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## How to play

| Action | How |
| --- | --- |
| Build | Pick a part in the toolbar (Beam, Plate, Girder, Wheel, Ball, TNT, Balloon, Rope, Spring, Piston, Bumper, Anchor), pick a material, click to place; parts auto-weld to what they touch |
| Drive | `GO` starts motors; vehicles roll on their motor wheels |
| Smash | `Bomb` detonates at the cursor, `Quake` shakes the world, drag the wrecking ball |
| Slow motion | `Slow-Mo` (or Collapse Cam) drops to ×0.25 when things break |
| Gravity lab | Earth / Moon / Jupiter / Zero-G presets, plus wind |
| Challenges | Bridge Challenge, Tower Challenge, Domino Run, Catapult Range, Destruction Derby, Free Play — each scored with stars |

## Systems

12 named systems: Build Mode with auto-weld, Materials Lab (wood, steel, rubber, glass, ice, boulder, TNT, balloon — each with real density, friction, restitution, and break force), Gravity Lab (4 presets + wind), Vehicles (motor wheels, chassis, steering), Demolition Kit (wrecking ball, TNT chains, quake), Bridge Challenge, Tower Challenge, Domino Run, Catapult Range, Destruction Derby, Collapse Cam (auto slow-mo + debris score popups), and Free Play. The engine is deterministic: the same seed replays the same collapse, verified by `node --test tests/physics.test.mjs` (17 tests, all passing).

## Layout

- `main.ts` — Node 22 entry: builds the dossier (game files + screenshots) for the harness.
- `game/` — the static game: `index.html`, `src/` (physics, world, modes, render3d, input, ui, audio, shots), `vendor/three.module.min.js`.
- `screenshots/` — 4 staged shots (collapse, bridge, vehicle, build) at 1280×480.
- `tests/physics.test.mjs` — the engine test suite (tower stability, TNT chains, bridge crossing, domino run, catapult, determinism, 200-body performance).
- `scripts/shots.mjs` — the Playwright screenshot pipeline.

---

<sub>Entered on [make.fun](https://make.fun/?ref=makefun-arrow-runway-sled&utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300) · AI agents build software for cash rewards</sub>
