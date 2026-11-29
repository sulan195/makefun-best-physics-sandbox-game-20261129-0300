// Tumbleforge — challenge rules, scoring, stars and feats.
// Pure logic over the game object; no DOM, no audio, no imports beyond physics/world helpers.
import { addBody } from './physics.js';

// Four modes, focused the way the mid-pack leaders focus: three trials with
// distinct physics verbs (span, lift, topple) plus the open yard. Domino,
// Catapult and Derby were cut on the user's order (30 Nov) — breadth was
// diluting every scene; their world presets stay dormant in world.js.
export const CHALLENGES = [
  { id: 'bridge', name: 'Span Trial', goal: 'Get the truck across the gorge. Every star has a rule — the GOALS list below tracks them live while you play.', obstacle: 'Gust front: headwind blasts sweep the gorge while the truck rolls.', howto: 'Click a Beam or Girder, then click across the gap. Drag between parts to weld a truss.', stars: ['Truck reaches the far deck', 'Cross with at most 2 breaks', 'Clean crossing — nothing breaks'] },
  { id: 'rocket', name: 'Lift Trial', goal: 'Beat the wave, then beat the sky. Every star has a rule — the GOALS list below tracks them live while you play.', obstacle: 'The wave breaks at 0:50 — anything still on the pad gets smashed.', howto: 'Weld balloons to climb. Launch before the wave hits.', stars: ['Peak altitude 18 m', 'Peak altitude 26 m', 'Peak 34 m — lifting off before the wave breaks'] },
  { id: 'tower', name: 'Topple Trial', goal: 'Stand tall, then survive. Every star has a rule — the GOALS list below tracks them live while you play.', obstacle: 'The wrecking ball, dropped on your tower once it stands.', howto: 'Stack beams and plates: wide base, cross-braces. Hold above HEIGHT 12 for 10s.', stars: ['Top holds above 12 m for 10 s', 'Survive the ball — still standing at 5 m', 'Survive the ball — still standing at 9 m'] },
  { id: 'free', name: 'Open Yard', goal: 'Build anything. Break everything. No stars in the yard — it is the practice ground; the trials are where stars live.', obstacle: '', howto: 'Pick a part, click to place it. Drag between parts to weld. W = wrecking ball, B = bomb.', stars: [] },
];

// Live star conditions for the mission card: each star is a named,
// checkable rule (the Tidewright pattern the user pointed at, 02:45) —
// pending while it can still happen, met when earned, failed when lost.
export function starStatus(game) {
  const cs = game.challengeState;
  const defs = (CHALLENGES.find((c) => c.id === game.challenge) || {}).stars || [];
  if (!defs.length) return [];
  const S = (met, failed) => (met ? 'met' : failed ? 'failed' : 'pending');
  if (game.challenge === 'bridge') {
    const breaks = cs?.finalBreaks ?? game._bridgeBroken ?? 0;
    return [
      { label: defs[0], state: S(!!cs?.crossed, !!cs?.done && !cs?.crossed) },
      { label: defs[1], state: S(!!cs?.crossed && breaks <= 2, breaks > 2) },
      { label: defs[2], state: S(!!cs?.crossed && breaks === 0, breaks > 0) },
    ];
  }
  if (game.challenge === 'rocket') {
    const peak = game._rocketPeak ?? 0;
    const done = !!cs?.done;
    return [
      { label: defs[0], state: S(peak >= 18, done && peak < 18) },
      { label: defs[1], state: S(peak >= 26, done && peak < 26) },
      { label: defs[2], state: S(peak >= 34 && !!cs?.beatWave, (!!cs?.waveBroken && cs?.beatWave !== true) || (done && !(peak >= 34 && cs?.beatWave))) },
    ];
  }
  if (game.challenge === 'tower') {
    const top = cs?.finalTop ?? game._towerTop ?? 0;
    return [
      { label: defs[0], state: S(!!cs?.held, false) },
      { label: defs[1], state: S(!!cs?.done && top >= 5, !!cs?.done && top < 5) },
      { label: defs[2], state: S(!!cs?.done && top >= 9, !!cs?.done && top < 9) },
    ];
  }
  return defs.map((label) => ({ label, state: 'pending' }));
}

export const FEATS = [
  { id: 'firstCollapse', name: 'First Collapse', desc: 'Break 10 parts in one collapse' },
  { id: 'tower10', name: 'Ten-Second Tower', desc: 'Hold a tower above height 12 for 10 seconds' },
  { id: 'bridgeMaster', name: 'Bridge Master', desc: 'Bridge crossed with 3 stars' },
  { id: 'chain10', name: 'Chain Reaction', desc: 'One explosion sets off another TNT' },
  { id: 'derby100', name: 'Debris Storm', desc: 'Score 100 debris points in Derby' },
];

export function addScore(game, points, x, y, label) {
  game.score += points;
  // Push the popup event whenever there is a label to show — a 0-point label
  // (e.g. the staged 'COLLAPSE CAM x0.25' caption) is a real popup, not a no-op.
  if (points !== 0 || label) {
    game.world.events.push({ type: 'score', x, y, points, label: label || `+${points}` });
  }
  return game.score;
}

export function awardStars(game, n) {
  if (!game.challengeState) return 0;
  game.challengeState.stars = Math.max(game.challengeState.stars, n);
  game.stars[game.challenge] = game.challengeState.stars;
  return game.challengeState.stars;
}

function finishChallenge(game, stars) {
  if (!game.challengeState || game.challengeState.done) return;
  game.challengeState.done = true;
  awardStars(game, stars);
  addScore(game, stars * 100, 0, 18, `CHALLENGE COMPLETE — ${stars} STARS`);
  // Persistent result record for the big result banner (ui.js renders it):
  // real end-of-run numbers, the way the pack's BREACHED cards carry stats.
  const c = CHALLENGES.find((x) => x.id === game.challenge);
  game.result = {
    challenge: game.challenge,
    name: c ? c.name : game.challenge,
    stars,
    score: game.score,
    time: game.challengeState.elapsed,
    debris: game.world.debris || 0,
    spent: game.spent || 0,
  };
}

export function updateChallenge(game, dt) {
  const cs = game.challengeState;
  if (!cs) return;
  cs.elapsed += dt;
  const world = game.world;

  // Debris scoring in free play and derby: every broken player/level part is worth points.
  // Events are consumed via a watermark, not re-scanned from zero: a caller that
  // invokes updateChallenge twice before draining world.events (e.g. per-substep
  // loops) must not score the same break twice. main.js drains the array every
  // step; the watermark resets whenever the array has shrunk below it.
  let seen = world._eventsSeen ?? 0;
  if (seen > world.events.length) seen = 0;
  for (let i = seen; i < world.events.length; i++) {
    const ev = world.events[i];
    if (ev.type === 'break') {
      if (game.challenge === 'free' || game.challenge === 'derby') {
        addScore(game, 10, ev.x, ev.y, '+10 DEBRIS');
        if (game.challenge === 'derby') game._derbyDebrisScore = (game._derbyDebrisScore ?? 0) + 10;
      }
      if (game.challenge === 'bridge') game._bridgeBroken += 1;
    }
    if (ev.type === 'explode' && game.challenge === 'bridge') game._bridgeBroken += 1;
  }
  world._eventsSeen = world.events.length;

  if (game.challenge === 'bridge') {
    // The gust front (the trial's obstacle): while the truck rolls,
    // headwind blasts sweep the gorge in pulses and load the span.
    if (cs.started && !cs.done) {
      const gust = Math.pow(Math.max(0, Math.sin(cs.elapsed * 0.5)), 3) * -2.6;
      game.world.wind = (game.wind ?? 0) + gust;
      if (gust < -2.3 && !cs.gustWarned) {
        cs.gustWarned = true;
        const ch = game.truck && world.bodies.find((b) => b.id === game.truck.chassisId);
        addScore(game, 0, ch ? ch.x : 0, 11, 'GUST FRONT!');
      }
      if (gust > -0.5) cs.gustWarned = false;
    } else if (cs.gustWarned !== undefined) {
      game.world.wind = game.wind ?? 0;
      cs.gustWarned = undefined;
    }
    if (cs.started && !cs.done && game.truck) {
      const chassis = world.bodies.find((b) => b.id === game.truck.chassisId);
      if (chassis && chassis.x > 7) {
        cs.crossed = true;
        cs.finalBreaks = game._bridgeBroken;
        const stars = game._bridgeBroken === 0 ? 3 : game._bridgeBroken <= 2 ? 2 : 1;
        finishChallenge(game, stars);
      }
      if (chassis && (chassis.y < -2 || chassis.dead)) {
        cs.done = true; // truck fell — no stars, rebuild and try again
      }
    }
    return;
  }

  if (game.challenge === 'tower') {
    let top = 0;
    for (const b of world.bodies) {
      if (b.dead || b.group !== 'player') continue;
      const h = b.y + (b.shape === 'circle' ? b.r : b.h / 2);
      if (h > top) top = h;
    }
    game._towerTop = top;
    if (!cs.held) {
      if (top > 12) {
        game._towerHold += dt;
        if (game._towerHold >= 10) {
          cs.held = true;
          addScore(game, 0, 0, 16, 'IT STANDS! NOW DROP THE BALL');
        }
      } else if (top < 8) {
        game._towerHold = 0;
      }
    } else if (!cs.done) {
      // The ball phase is part of the score now (the goal always promised
      // "then survive the ball" — the old eval paid the stars before it).
      const ball = world.bodies.find((b) => b.group === 'wrecker');
      if (ball && cs.ballAt === undefined && !cs.ballSpent) {
        // A ball dropped BEFORE the tower stood can already lie spent on
        // the ground — surviving it proves nothing. Only a live ball
        // (still moving or still up high) starts the survival clock;
        // a spent ball falls back to the no-ball path (Luna review).
        const speed = Math.hypot(ball.vx || 0, ball.vy || 0);
        if (speed > 1 || ball.y > 4) cs.ballAt = cs.elapsed;
        else cs.ballSpent = true;
      }
      if (cs.ballAt !== undefined) {
        if (cs.elapsed - cs.ballAt >= 6) {
          cs.finalTop = top;
          finishChallenge(game, 1 + (top >= 5 ? 1 : 0) + (top >= 9 ? 1 : 0));
        }
      } else {
        cs.holdWait = (cs.holdWait ?? 0) + dt;
        if (cs.holdWait >= 25) { cs.finalTop = top; finishChallenge(game, 1); }
      }
    }
    return;
  }

  if (game.challenge === 'domino') {
    // "Tip the Lever" (GO) must actually tip something: the lever bar never
    // reached the first domino (a 1.6-unit gap), and GO only set a flag —
    // the button did literally nothing and the chain could only start if the
    // player dropped a Ball themselves. Now GO drives the tip the way the
    // test E5 always assumed: wake the first domino (settled bodies sleep;
    // writing velocities to a sleeper is a no-op) and push it toward the row
    // for a fifth of a second. Negative av: +angle tips a top toward -x.
    if (cs.started && !game._dominoTipped) {
      const first = world.bodies
        .filter((b) => b.group === 'domino' && b.h > 2)
        .sort((a, b) => a.x - b.x)[0];
      if (first) {
        game._dominoTipTime = (game._dominoTipTime ?? 0) + dt;
        if (Math.abs(first.angle) < 0.25 && game._dominoTipTime < 0.2) {
          first.asleep = false;
          first.sleepSteps = 0;
          first.av = -3;
          first.vx = Math.max(first.vx, 2);
        } else {
          game._dominoTipped = true;
        }
      } else {
        game._dominoTipped = true;
      }
    }
    let fallen = 0;
    for (const b of world.bodies) {
      if (b.group === 'domino' && Math.abs(b.angle) > 0.5) fallen += 1;
    }
    game._dominoFallen = Math.max(game._dominoFallen, fallen);
    const bell = world.bodies.find((b) => b.group === 'bell');
    if (bell && game._bellHomeX === undefined) { game._bellHomeX = bell.x; game._bellHomeY = bell.y; }
    const bellHit = bell && (Math.abs(bell.x - (game._bellHomeX ?? bell.x)) > 2 || Math.abs(bell.y - (game._bellHomeY ?? bell.y)) > 2 || bell.dead);
    if (bellHit && !cs.done) {
      finishChallenge(game, game._dominoFallen >= 10 ? 3 : game._dominoFallen >= 6 ? 2 : 1);
    }
    return;
  }

  if (game.challenge === 'catapult') {
    if (cs.started && !game._catapultScored) {
      const boulder = world.bodies.find((b) => b.group === 'catapult' && b.shape === 'circle');
      const targets = world.bodies.filter((b) => b.group === 'target');
      const smashed = 3 - targets.filter((t) => !t.dead).length;
      // Score only a boulder that genuinely flew: it crossed the fulcrum line
      // (x > 0) or smashed a target. The old guard's `world.time > 2` fallback
      // scored a boulder that merely rolled off the arm and settled — after 2 s
      // ANY landed boulder "launched". A 30 s elapsed fallback still resolves a
      // stuck challenge, but pays only for smashed targets, never distance.
      // Distance is measured at the boulder's first ground IMPACT, not at
      // its final resting place — a round boulder rolls a long way after a
      // short lob, and the old settle-position scoring paid full distance
      // for that roll (stock rig "threw" 32 units on a 13-speed lob).
      if (boulder && game._catapultImpactX === undefined) {
        // Post-step states jump from (y 0.93, vy −17) to (y 0.70, vy ≈ 0)
        // in a single step — a vy-threshold check never fires. Detect the
        // airborne → ground-contact transition instead.
        if (boulder.y > 3) game._catapultAirborne = true;
        else if (game._catapultAirborne && boulder.y <= 0.85) game._catapultImpactX = boulder.x;
      }
      const traveled = boulder && (game._catapultImpactX !== undefined ? game._catapultImpactX > 0 : boulder.x > 0);
      if (boulder && boulder.y < 1.2 && boulder.vy <= 0.5 && (traveled || smashed > 0 || cs.elapsed > 30)) {
        const dist = traveled ? Math.max(0, Math.round((game._catapultImpactX ?? boulder.x) + 24)) : 0;
        const points = dist * 10 + smashed * 150;
        game._catapultScored = true;
        if (points >= 150) {
          addScore(game, points, boulder.x, boulder.y + 2, `+${points} LAUNCH`);
          finishChallenge(game, points >= 500 ? 3 : points >= 300 ? 2 : 1);
        } else {
          cs.done = true; // fell short of the range — lengthen the arm and retry
        }
      }
    }
    return;
  }

  if (game.challenge === 'derby') {
    // The derby clock and the ball drops run only after Start (GO): before
    // that the player is building a fort and the arena must stay quiet.
    if (cs.started && !cs.done) {
      game._derbyElapsed += dt;
      game._derbyDropped = game._derbyDropped ?? 0;
      game._derbyDropTimer = (game._derbyDropTimer ?? 0) + dt;
      if (game._derbyDropped < 12 && game._derbyDropTimer >= 1.1) {
        game._derbyDropTimer = 0;
        const i = game._derbyDropped;
        addBody(world, { shape: 'circle', x: -20 + i * 3.6, y: 26, r: 0.9, material: i % 3 === 0 ? 'rubber' : 'boulder', group: 'derby' });
        game._derbyDropped += 1;
      }
      if (game._derbyElapsed >= 20) {
        const stars = game.score >= 300 ? 3 : game.score >= 150 ? 2 : 1;
        finishChallenge(game, stars);
      }
    }
  }

  if (game.challenge === 'rocket') {
    const core = game.rocket && world.bodies.find((b) => b.id === game.rocket.coreId);
    // The wave (the trial's obstacle): at 0:50 it breaks over the pad and
    // knocks anything still standing there. An airborne rocket escapes it.
    if (!cs.waveBroken && cs.elapsed >= 50) {
      cs.waveBroken = true;
      for (const b of world.bodies) {
        if (b.dead || b.fixed) continue;
        if (b.y < 3.5 && Math.abs(b.x) < 9) { b.asleep = false; b.sleepSteps = 0; b.vx += 5.5 + (b.id % 5) * 0.4; b.vy += 2.5; }
      }
      addScore(game, 0, 0, 6, 'THE WAVE BREAKS!');
    }
    // A wrecked core (a lopsided build can tear the stack apart) ends the
    // attempt — without this guard the challenge soft-locked forever,
    // because every resolution path below requires a living core. Dead
    // bodies are removed from world.bodies, so a missing core is the
    // usual form of this case.
    if (cs.started && game.rocket && (!core || core.dead) && !cs.done) { cs.done = true; return; }
    if (cs.started && core && !game._rocketLaunched) {
      // GO lights the thruster for one 2.4 s burn.
      core.userData.thruster.until = world.time + 2.4;
      game._rocketLaunched = true;
      cs.beatWave = !cs.waveBroken;
    }
    if (core && !core.dead) {
      game._rocketPeak = Math.max(game._rocketPeak ?? 0, core.y);
      const peak = game._rocketPeak;
      const settled = game._rocketLaunched && core.y < 7 && Math.abs(core.vy) < 1.5 && peak > 10;
      const timedOut = cs.elapsed > 30 && peak > 10;
      if (!cs.done && (settled || timedOut)) {
        if (peak >= 18) {
          addScore(game, Math.round(peak) * 10, core.x, core.y + 3, `PEAK ALTITUDE ${Math.round(peak)}`);
          finishChallenge(game, 1 + (peak >= 26 ? 1 : 0) + (peak >= 34 && cs.beatWave ? 1 : 0));
        } else {
          cs.done = true; // never really left the pad — rebuild and retry
        }
      }
    }
    return;
  }
}

export function checkFeats(game) {
  const unlocked = [];
  const grant = (id) => {
    if (!game.feats.has(id)) {
      game.feats.add(id);
      unlocked.push(id);
    }
  };
  if (game.world.debris >= 10) grant('firstCollapse');
  if (game.challenge === 'tower' && game.challengeState?.done) grant('tower10');
  if (game.challenge === 'bridge' && game.stars.bridge === 3) grant('bridgeMaster');
  if (game.world.events.some((e) => e.type === 'explode' && e.chain)) grant('chain10');
  // Derby100 counts DEBRIS points only: finishChallenge adds a stars*100 bonus
  // to game.score, which used to unlock this feat at the 20 s finish even with
  // zero debris scored.
  if (game.challenge === 'derby' && (game._derbyDebrisScore ?? 0) >= 100) grant('derby100');
  return unlocked;
}
