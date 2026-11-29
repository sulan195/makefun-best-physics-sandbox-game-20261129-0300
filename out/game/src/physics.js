// Tumbleforge — deterministic 2D physics engine (circles + rotated boxes, joints, materials).
// Fixed-step friendly: stepWorld(world, dt) advances exactly dt. No Math.random() inside the
// simulation — all randomness comes from world.rng (mulberry32, seeded). No Date.now().

export function mulberry32(seed = 1) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const MATERIALS = {
  wood:    { density: 0.6,  friction: 0.7,  restitution: 0.15, breakForce: 900,   color: 0x9a6b3f, name: 'Wood' },
  steel:   { density: 2.2,  friction: 0.4,  restitution: 0.1,  breakForce: 4000,  color: 0x8a94a6, name: 'Steel' },
  rubber:  { density: 0.9,  friction: 1.0,  restitution: 0.75, breakForce: 1200,  color: 0x2e2a33, name: 'Rubber' },
  glass:   { density: 0.5,  friction: 0.2,  restitution: 0.3,  breakForce: 250,   color: 0x9fd8e8, name: 'Glass' },
  ice:     { density: 0.55, friction: 0.05, restitution: 0.2,  breakForce: 400,   color: 0xcfeef5, name: 'Ice' },
  boulder: { density: 3.0,  friction: 0.9,  restitution: 0.05, breakForce: 99999, color: 0x6b6f75, name: 'Boulder' },
  tnt:     { density: 0.7,  friction: 0.6,  restitution: 0.1,  breakForce: 150,   color: 0xc22e2e, name: 'TNT' },
  balloon: { density: 0.08, friction: 0.3,  restitution: 0.5,  breakForce: 120,   color: 0xe84a7a, name: 'Balloon' },
};

const MAX_SPEED = 60;
const MAX_AV = 40;
const CELL = 4;

export function createWorld(opts = {}) {
  return {
    bodies: [],
    joints: [],
    gravity: { x: opts.gravity?.x ?? 0, y: opts.gravity?.y ?? -22 },
    wind: opts.wind ?? 0,
    time: 0,
    step: 0,
    bounds: { w: opts.bounds?.w ?? 64, h: opts.bounds?.h ?? 36 },
    events: [],
    rng: opts.rng ?? mulberry32(opts.seed ?? 1337),
    score: 0,
    debris: 0,
    motorOn: !!opts.motorOn,
    ground: opts.ground !== false,
    _nextBodyId: 1,
    _nextJointId: 1,
  };
}

function massProps(body) {
  if (body.fixed) { body.mass = 0; body.invMass = 0; body.inertia = 0; body.invInertia = 0; return; }
  const d = Math.max(0.01, body.density);
  let mass, inertia;
  if (body.shape === 'circle') {
    mass = Math.PI * body.r * body.r * d;
    inertia = 0.5 * mass * body.r * body.r;
  } else {
    mass = body.w * body.h * d;
    inertia = (mass * (body.w * body.w + body.h * body.h)) / 12;
  }
  body.mass = mass;
  body.invMass = mass > 0 ? 1 / mass : 0;
  body.inertia = inertia;
  body.invInertia = inertia > 0 ? 1 / inertia : 0;
}

function wake(body) {
  if (body && !body.fixed && !body.dead) { body.asleep = false; body.sleepSteps = 0; }
}

export function addBody(world, spec = {}) {
  const matKey = MATERIALS[spec.material] ? spec.material : 'wood';
  const mat = MATERIALS[matKey];
  const shape = spec.shape === 'circle' ? 'circle' : 'box';
  const body = {
    id: world._nextBodyId++,
    shape,
    x: Number(spec.x) || 0,
    y: Number(spec.y) || 0,
    vx: Number(spec.vx) || 0,
    vy: Number(spec.vy) || 0,
    angle: Number(spec.angle) || 0,
    av: Number(spec.av) || 0,
    w: shape === 'box' ? Math.max(0.05, Number(spec.w) || 1) : 0,
    h: shape === 'box' ? Math.max(0.05, Number(spec.h) || 1) : 0,
    r: shape === 'circle' ? Math.max(0.05, Number(spec.r) || 0.5) : 0,
    material: matKey,
    fixed: !!spec.fixed,
    density: spec.density ?? mat.density,
    friction: spec.friction ?? mat.friction,
    restitution: spec.restitution ?? mat.restitution,
    breakForce: spec.breakForce ?? mat.breakForce,
    health: spec.health ?? mat.breakForce,
    dead: false,
    group: spec.group ?? 'world',
    label: spec.label ?? '',
    color: spec.color ?? mat.color,
    userData: spec.userData ?? null,
    motor: spec.motor ? { power: spec.motor.power ?? 16, dir: spec.motor.dir ?? 1 } : null,
    asleep: false,
    sleepSteps: 0,
    mass: 0, invMass: 0, inertia: 0, invInertia: 0,
  };
  massProps(body);
  world.bodies.push(body);
  // A new body nearby wakes sleepers (a placed beam must settle the stack it lands on).
  for (const other of world.bodies) {
    if (other !== body && other.asleep && !other.dead) {
      const dx = other.x - body.x, dy = other.y - body.y;
      if (dx * dx + dy * dy < 36) wake(other);
    }
  }
  return body;
}

export function removeBody(world, id) {
  const i = world.bodies.findIndex((b) => b.id === id);
  if (i < 0) return false;
  world.bodies[i].dead = true;
  world.bodies.splice(i, 1);
  for (let j = world.joints.length - 1; j >= 0; j--) {
    if (world.joints[j].a === id || world.joints[j].b === id) world.joints.splice(j, 1);
  }
  return true;
}

function findBody(world, id) {
  return world.bodies.find((b) => b.id === id && !b.dead) || null;
}

function localToWorld(body, lx, ly) {
  const c = Math.cos(body.angle), s = Math.sin(body.angle);
  return { x: body.x + lx * c - ly * s, y: body.y + lx * s + ly * c };
}

export function addJoint(world, spec = {}) {
  const a = findBody(world, Number(spec.a));
  const b = findBody(world, Number(spec.b));
  const kind = spec.kind === 'spring' || spec.kind === 'rope' ? spec.kind : 'pin';
  const ax = Number(spec.ax) || 0, ay = Number(spec.ay) || 0;
  const bx = Number(spec.bx) || 0, by = Number(spec.by) || 0;
  let rest = spec.rest ?? -1;
  if (rest < 0 && a && b) {
    const wa = localToWorld(a, ax, ay), wb = localToWorld(b, bx, by);
    rest = Math.hypot(wb.x - wa.x, wb.y - wa.y);
  }
  if (rest < 0) rest = kind === 'pin' ? 0 : 2;
  const joint = {
    id: world._nextJointId++,
    kind,
    a: Number(spec.a), b: Number(spec.b),
    ax, ay, bx, by,
    rest,
    stiffness: spec.stiffness ?? (kind === 'spring' ? 180 : 1200),
    breakForce: spec.breakForce ?? (kind === 'rope' ? 2400 : kind === 'spring' ? 2800 : 4200),
    dead: false,
  };
  if (a) wake(a);
  if (b) wake(b);
  world.joints.push(joint);
  return joint;
}

export function removeJoint(world, id) {
  const i = world.joints.findIndex((j) => j.id === id);
  if (i < 0) return false;
  world.joints.splice(i, 1);
  return true;
}

// ---- collision helpers -------------------------------------------------------

function bodyAABB(b) {
  if (b.shape === 'circle') return { minX: b.x - b.r, maxX: b.x + b.r, minY: b.y - b.r, maxY: b.y + b.r };
  const c = Math.abs(Math.cos(b.angle)), s = Math.abs(Math.sin(b.angle));
  const ex = (b.w / 2) * c + (b.h / 2) * s, ey = (b.w / 2) * s + (b.h / 2) * c;
  return { minX: b.x - ex, maxX: b.x + ex, minY: b.y - ey, maxY: b.y + ey };
}

// Returns {nx, ny, depth, px, py} (normal points from A to B) or null.
function collide(A, B) {
  if (A.shape === 'circle' && B.shape === 'circle') {
    const dx = B.x - A.x, dy = B.y - A.y, rad = A.r + B.r;
    const d2 = dx * dx + dy * dy;
    if (d2 >= rad * rad) return null;
    const d = Math.sqrt(d2) || 0.0001;
    return [{ nx: dx / d, ny: dy / d, depth: rad - d, px: A.x + (dx / d) * A.r, py: A.y + (dy / d) * A.r }];
  }
  if (A.shape === 'circle' || B.shape === 'circle') {
    const circle = A.shape === 'circle' ? A : B;
    const box = A.shape === 'circle' ? B : A;
    const flip = A.shape === 'circle';
    const c = Math.cos(box.angle), s = Math.sin(box.angle);
    const dx = circle.x - box.x, dy = circle.y - box.y;
    const lx = dx * c + dy * s, ly = -dx * s + dy * c; // circle in box frame
    const hw = box.w / 2, hh = box.h / 2;
    const cx = Math.max(-hw, Math.min(hw, lx)), cy = Math.max(-hh, Math.min(hh, ly));
    let nx, ny, depth, px, py;
    if (lx !== cx || ly !== cy) {
      const ddx = lx - cx, ddy = ly - cy;
      const d = Math.hypot(ddx, ddy);
      if (d >= circle.r) return null;
      const ilx = -ddx / (d || 0.0001), ily = -ddy / (d || 0.0001);
      nx = ilx * c - ily * s; ny = ilx * s + ily * c;
      depth = circle.r - d;
      px = box.x + cx * c - cy * s; py = box.y + cx * s + cy * c;
    } else {
      // Circle centre inside the box: push out along the smallest penetration axis.
      const ox = hw - Math.abs(lx), oy = hh - Math.abs(ly);
      let ilx, ily;
      if (ox < oy) { ilx = lx >= 0 ? -1 : 1; ily = 0; depth = circle.r + ox; px = box.x + (lx >= 0 ? hw : -hw) * c; py = box.y + (lx >= 0 ? hw : -hw) * s; }
      else { ilx = 0; ily = ly >= 0 ? -1 : 1; depth = circle.r + oy; px = box.x; py = box.y; }
      nx = ilx * c - ily * s; ny = ilx * s + ily * c;
    }
    // il points from the circle toward the box. The contact normal must point from A to B:
    // when A is the circle, that IS il; when A is the box, it is -il.
    if (!flip) { nx = -nx; ny = -ny; }
    return [{ nx, ny, depth, px, py }];
  }
  // Box-box via SAT; contact point = midpoint of the deepest face overlap.
  const axes = [];
  for (const b of [A, B]) {
    const c = Math.cos(b.angle), s = Math.sin(b.angle);
    axes.push([c, s], [-s, c]);
  }
  const dx = B.x - A.x, dy = B.y - A.y;
  let minOverlap = Infinity, bx = 0, by = 1;
  for (const [ax, ay] of axes) {
    const projA = (A.w / 2) * Math.abs(ax * Math.cos(A.angle) + ay * Math.sin(A.angle))
      + (A.h / 2) * Math.abs(ax * -Math.sin(A.angle) + ay * Math.cos(A.angle));
    const projB = (B.w / 2) * Math.abs(ax * Math.cos(B.angle) + ay * Math.sin(B.angle))
      + (B.h / 2) * Math.abs(ax * -Math.sin(B.angle) + ay * Math.cos(B.angle));
    const dist = Math.abs(dx * ax + dy * ay);
    const overlap = projA + projB - dist;
    if (overlap <= 0) return null;
    if (overlap < minOverlap) { minOverlap = overlap; bx = ax; by = ay; }
  }
  if (dx * bx + dy * by < 0) { bx = -bx; by = -by; }
  // Box-box manifold: contact points at the ends of the overlap interval along the
  // tangent, each with its OWN penetration depth interpolated from the facing faces.
  // A single shared SAT depth is wrong for a tilted box: its high corner is not touching,
  // yet it would receive a full impulse that cancels the restoring torque — the box then
  // stays tilted (or spins). Per-point depth gives the low corner the only impulse, so
  // resting stacks settle flat instead of rocking apart.
  const tx = -by, ty = bx;
  const corners = (b) => {
    const c = Math.cos(b.angle), s = Math.sin(b.angle);
    const ux = c * b.w / 2, uy = s * b.w / 2, vx = -s * b.h / 2, vy = c * b.h / 2;
    return [
      { x: b.x + ux + vx, y: b.y + uy + vy },
      { x: b.x + ux - vx, y: b.y + uy - vy },
      { x: b.x - ux + vx, y: b.y - uy + vy },
      { x: b.x - ux - vx, y: b.y - uy - vy },
    ];
  };
  const face = (b, wantMax) => {
    const cs = corners(b).map((p) => ({ t: p.x * tx + p.y * ty, s: p.x * bx + p.y * by }));
    cs.sort((p, q) => (wantMax ? q.s - p.s : p.s - q.s));
    return [cs[0], cs[1]];
  };
  const fA = face(A, true);   // A's face toward B (largest s)
  const fB = face(B, false);  // B's face toward A (smallest s)
  const lo = Math.max(Math.min(fA[0].t, fA[1].t), Math.min(fB[0].t, fB[1].t));
  const hi = Math.min(Math.max(fA[0].t, fA[1].t), Math.max(fB[0].t, fB[1].t));
  const interpS = (f, t) => {
    const [p, q] = f;
    if (Math.abs(q.t - p.t) < 1e-9) return (p.s + q.s) / 2;
    const k = Math.max(0, Math.min(1, (t - p.t) / (q.t - p.t)));
    return p.s + (q.s - p.s) * k;
  };
  if (lo > hi) {
    // Edge-on contact: fall back to a single clamped point with the SAT depth.
    const mt = (A.x * tx + A.y * ty + B.x * tx + B.y * ty) / 2;
    const ms = (A.x * bx + A.y * by + B.x * bx + B.y * by) / 2;
    return [{ nx: bx, ny: by, depth: minOverlap, px: bx * ms + tx * mt, py: by * ms + ty * mt }];
  }
  const pts = [];
  for (const t of hi - lo < 0.05 ? [(lo + hi) / 2] : [lo, hi]) {
    const sA = interpS(fA, t), sB = interpS(fB, t);
    const depth = sA - sB;
    if (depth < -1e-9) continue; // this corner is genuinely in the air
    // Include points at exact touch (depth ~0): dropping them collapses the contact to
    // a single centre point with no restoring torque (TNT rocked up on a free plate).
    // But never include a corner that is actually airborne — its impulse feeds tall stacks.
    const sm = (sA + sB) / 2;
    pts.push({ nx: bx, ny: by, depth, px: bx * sm + tx * t, py: by * sm + ty * t });
  }
  if (pts.length === 0) {
    // No corner penetrates (numerical edge): one point at the interval middle.
    const t = (lo + hi) / 2;
    const sA = interpS(fA, t), sB = interpS(fB, t);
    const sm = (sA + sB) / 2;
    pts.push({ nx: bx, ny: by, depth: Math.max(minOverlap, 0.001), px: bx * sm + tx * t, py: by * sm + ty * t });
  }
  return pts;
}

/** Contact manifold between two bodies (null when apart) — used by the build mode to
 *  weld a freshly placed part to whatever it touches. */
export function contactManifold(A, B) {
  return collide(A, B);
}

function pointVelocity(body, px, py) {
  const rx = px - body.x, ry = py - body.y;
  return { x: body.vx - body.av * ry, y: body.vy + body.av * rx };
}

function applyImpulse(body, px, py, jx, jy) {
  if (body.fixed || body.invMass === 0) return;
  const rx = px - body.x, ry = py - body.y;
  body.vx += jx * body.invMass;
  body.vy += jy * body.invMass;
  body.av += body.invInertia * (rx * jy - ry * jx);
}

function resolveContact(world, A, B, m, share = 1) {
  const { nx, ny, depth, px, py } = m;
  const rvA = pointVelocity(A, px, py), rvB = pointVelocity(B, px, py);
  const rvx = rvB.x - rvA.x, rvy = rvB.y - rvA.y;
  const vn = rvx * nx + rvy * ny;
  const e = Math.min(A.restitution, B.restitution);
  const totalInv = A.invMass + B.invMass;
  if (totalInv === 0) return;
  // Positional correction (split by inverse mass, no jitter).
  // share = 1 / (points in this manifold): each point carries its fraction of the
  // correction, otherwise two points apply the full impulse twice and launch bodies.
  const percent = 0.8, slop = 0.01;
  const corr = (Math.max(depth - slop, 0) / totalInv) * percent * share;
  if (!A.fixed) { A.x -= nx * corr * A.invMass; A.y -= ny * corr * A.invMass; }
  if (!B.fixed) { B.x += nx * corr * B.invMass; B.y += ny * corr * B.invMass; }
  // Velocity impulse on every solver iteration: the re-computed impulse damps the
  // rocking rotation; restricting it to iteration 0 made even two stacked boxes explode.
  if (vn < 0) {
    const jn = -(1 + e) * vn / totalInv * share;
    applyImpulse(A, px, py, -nx * jn, -ny * jn);
    applyImpulse(B, px, py, nx * jn, ny * jn);
    // Friction.
    const tx = -ny, ty = nx;
    const vt = rvx * tx + rvy * ty;
    const mu = Math.sqrt(A.friction * B.friction);
    const jt = Math.max(-mu * jn, Math.min(mu * jn, -vt / totalInv * share));
    applyImpulse(A, px, py, -tx * jt, -ty * jt);
    applyImpulse(B, px, py, tx * jt, ty * jt);
    if (-vn > 3) {
      world.events.push({ type: 'collide', x: px, y: py, speed: -vn, a: A.id, b: B.id });
      if (-vn > 12) damageBody(world, A, -vn * 6, px, py);
      if (-vn > 12) damageBody(world, B, -vn * 6, px, py);
    }
  }
}

function damageBody(world, body, amount, x, y) {
  if (body.fixed || body.dead || body.material === 'boulder') return;
  body.health -= amount;
  wake(body);
  if (body.health <= 0) destroyBody(world, body);
}

function destroyBody(world, body) {
  if (body.dead || body.fixed) return;
  body.dead = true;
  world.debris += 1;
  world.events.push({ type: 'break', x: body.x, y: body.y, bodyId: body.id });
  for (const j of world.joints) {
    if (!j.dead && (j.a === body.id || j.b === body.id)) {
      j.dead = true;
      world.events.push({ type: 'snap', x: body.x, y: body.y, jointId: j.id });
    }
  }
  if (body.material === 'tnt') {
    applyExplosion(world, body.x, body.y, 6.5, 950);
  }
}

export function applyExplosion(world, x, y, radius = 6, power = 900) {
  // A secondary explosion (one TNT setting off another) is flagged `chain`, so the
  // Chain Reaction feat can see it. _inExplosion counts nested applyExplosion calls:
  // destroyBody on a TNT inside the blast calls applyExplosion again.
  world.events.push({ type: 'explode', x, y, radius, chain: (world._inExplosion | 0) > 0 });
  world._inExplosion = (world._inExplosion | 0) + 1;
  for (const b of world.bodies) {
    if (b.dead || b.fixed) continue;
    const dx = b.x - x, dy = b.y - y;
    const extent = b.shape === 'circle' ? b.r : 0.4 * Math.hypot(b.w, b.h);
    const surf = Math.max(0, Math.hypot(dx, dy) - extent);
    if (surf > radius) continue;
    const falloff = Math.max(0, 1 - surf / radius);
    const d = Math.hypot(dx, dy) || 0.0001;
    let nx = dx / d, ny = dy / d + 0.22;
    const nl = Math.hypot(nx, ny);
    nx /= nl; ny /= nl;
    wake(b);
    const impulse = power * 0.045 * falloff * (0.55 + 0.45 * falloff);
    b.vx += nx * impulse * b.invMass;
    b.vy += ny * impulse * b.invMass;
    b.av += ((dx * ny - dy * nx) * 0.18) * impulse * b.invInertia;
    b.health -= power * 1.45 * falloff * falloff;
    if (b.health <= 0) destroyBody(world, b);
  }
  // Blast breaks weak joints near the centre.
  for (const j of world.joints) {
    if (j.dead) continue;
    const a = findBody(world, j.a), b = findBody(world, j.b);
    if (!a || !b) continue;
    const wa = localToWorld(a, j.ax, j.ay), wb = localToWorld(b, j.bx, j.by);
    const mx = (wa.x + wb.x) / 2, my = (wa.y + wb.y) / 2;
    const dist = Math.hypot(mx - x, my - y);
    if (dist <= radius && power * 2.2 * (1 - dist / radius) > j.breakForce) {
      j.dead = true;
      world.events.push({ type: 'snap', x: mx, y: my, jointId: j.id });
    }
  }
  world._inExplosion -= 1;
}

// ---- joints ------------------------------------------------------------------

function solveJoint(world, j) {
  const a = findBody(world, j.a), b = findBody(world, j.b);
  if (!a || !b || a.dead || b.dead) { j.dead = true; return; }
  const wa = localToWorld(a, j.ax, j.ay), wb = localToWorld(b, j.bx, j.by);
  let dx = wb.x - wa.x, dy = wb.y - wa.y;
  const dist = Math.hypot(dx, dy) || 0.0001;
  dx /= dist; dy /= dist;
  const err = dist - j.rest;
  if (j.kind === 'rope' && err <= 0) return; // slack rope does nothing
  const totalInv = a.invMass + b.invMass;
  if (totalInv === 0) return;
  if (j.kind === 'spring') {
    // Hooke + damping along the line.
    const rvA = pointVelocity(a, wa.x, wa.y), rvB = pointVelocity(b, wb.x, wb.y);
    const rel = (rvB.x - rvA.x) * dx + (rvB.y - rvA.y) * dy;
    const f = -j.stiffness * err - 8 * rel;
    const impulse = f * 0.016 * 0.5;
    applyImpulse(a, wa.x, wa.y, -dx * impulse, -dy * impulse);
    applyImpulse(b, wb.x, wb.y, dx * impulse, dy * impulse);
    if (Math.abs(f) > j.breakForce) {
      j.dead = true;
      world.events.push({ type: 'snap', x: (wa.x + wb.x) / 2, y: (wa.y + wb.y) / 2, jointId: j.id });
    }
    return;
  }
  // Pin (and taut rope): positional correction 0.2 per iteration (9 solves/step).
  // 0.1 was too soft to hold a loaded bridge deck level; 0.2 with the corrected
  // velocity damping and angular damping keeps the tower stable too (verified).
  const corr = (err / totalInv) * 0.2;
  if (!a.fixed) { a.x += dx * corr * a.invMass; a.y += dy * corr * a.invMass; }
  if (!b.fixed) { b.x -= dx * corr * b.invMass; b.y -= dy * corr * b.invMass; }
  // Velocity: damp the relative velocity AT THE ANCHOR POINTS, with the correct effective
  // mass per axis (linear + rotational). Damping the centres instead freezes rotation
  // about the pin — the catapult arm could not swing (boulder never launched). Damping
  // at the anchors with the naive 0.3/totalInv ignores the rotational term and explodes,
  // so each axis uses k = invMassA + invMassB + invInertia·(r×n)².
  const rvA = pointVelocity(a, wa.x, wa.y), rvB = pointVelocity(b, wb.x, wb.y);
  const rvx = rvB.x - rvA.x, rvy = rvB.y - rvA.y;
  const rAx = wa.x - a.x, rAy = wa.y - a.y, rBx = wb.x - b.x, rBy = wb.y - b.y;
  const kx = a.invMass + b.invMass + a.invInertia * rAy * rAy + b.invInertia * rBy * rBy;
  const ky = a.invMass + b.invMass + a.invInertia * rAx * rAx + b.invInertia * rBx * rBx;
  if (kx > 0) {
    const jx = (-rvx * 0.3) / kx;
    applyImpulse(a, wa.x, wa.y, -jx, 0);
    applyImpulse(b, wb.x, wb.y, jx, 0);
  }
  if (ky > 0) {
    const jy = (-rvy * 0.3) / ky;
    applyImpulse(a, wa.x, wa.y, 0, -jy);
    applyImpulse(b, wb.x, wb.y, 0, jy);
  }
  if (Math.abs(err) * j.stiffness > j.breakForce) {
    j.dead = true;
    world.events.push({ type: 'snap', x: (wa.x + wb.x) / 2, y: (wa.y + wb.y) / 2, jointId: j.id });
  }
}

// ---- queries -------------------------------------------------------------------

export function bodyAt(world, x, y) {
  for (let i = world.bodies.length - 1; i >= 0; i--) {
    const b = world.bodies[i];
    if (b.dead || b.fixed) continue;
    if (b.shape === 'circle') {
      if ((x - b.x) ** 2 + (y - b.y) ** 2 <= b.r * b.r) return b;
    } else {
      const c = Math.cos(-b.angle), s = Math.sin(-b.angle);
      const lx = (x - b.x) * c - (y - b.y) * s, ly = (x - b.x) * s + (y - b.y) * c;
      if (Math.abs(lx) <= b.w / 2 && Math.abs(ly) <= b.h / 2) return b;
    }
  }
  return null;
}

export function raycastBodies(world, x0, y0, x1, y1) {
  const hits = [];
  const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 0.5);
  for (let i = 0; i <= steps; i++) {
    const t = steps === 0 ? 0 : i / steps;
    const b = bodyAt(world, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t);
    if (b && !hits.includes(b)) hits.push(b);
  }
  return hits;
}

export function worldStateHash(world) {
  // FNV-1a over rounded live-body state (determinism test oracle).
  let h = 0x811c9dc5;
  const mix = (v) => {
    const n = Math.round(v * 1000);
    h ^= n & 0xff; h = Math.imul(h, 0x01000193) >>> 0;
    h ^= (n >> 8) & 0xff; h = Math.imul(h, 0x01000193) >>> 0;
  };
  const live = world.bodies.filter((b) => !b.dead).sort((a, b) => a.id - b.id);
  for (const b of live) {
    mix(b.x); mix(b.y); mix(b.vx); mix(b.vy); mix(b.angle); mix(b.av);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

// ---- main step -----------------------------------------------------------------

export function stepWorld(world, dt) {
  const g = world.gravity;
  // Forces + integration.
  for (const b of world.bodies) {
    if (b.dead || b.fixed) continue;
    if (b.asleep) continue;
    let fx = g.x + world.wind * 0.4;
    let fy = g.y;
    if (b.material === 'balloon') {
      // Buoyancy: rises against gravity, plus a gentle wind drift.
      fy = -g.y * 1.6 + g.y * 0.2;
      fx += world.wind * 1.2;
    }
    b.vx += fx * dt * (b.invMass > 0 ? 1 : 0);
    b.vy += fy * dt;
    // Motor wheels: drive toward a target angular velocity while motorOn.
    // dir=+1 means drive toward +x (right): rolling right is clockwise, i.e. negative av.
    if (b.motor && world.motorOn) {
      const target = -(b.motor.dir ?? 1) * b.motor.power * 0.55;
      b.av += Math.max(-3, Math.min(3, (target - b.av) * 0.35));
    }
    // Piston: extends once, then holds.
    if (b.userData?.piston && !b.userData.piston.extended && world.time > (b.userData.piston.at ?? 0)) {
      b.userData.piston.extended = true;
      b.w = b.userData.piston.extW ?? b.w * 1.9;
      massProps(b);
    }
    b.vx = Math.max(-MAX_SPEED, Math.min(MAX_SPEED, b.vx));
    b.vy = Math.max(-MAX_SPEED, Math.min(MAX_SPEED, b.vy));
    b.av = Math.max(-MAX_AV, Math.min(MAX_AV, b.av));
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.angle += b.av * dt;
    // Angular damping: kills the slow tilt growth of resting stacks (sequential impulse
    // resolution feeds a tiny unbalanced torque into plates each step; without damping
    // the 3-floor tower shears and breaks at ~step 330). 0.995/step halves angular
    // velocity every ~0.6 s — barely felt in play, decisive for stability.
    b.av *= 0.995;
    // NOTE: there is deliberately NO hard ground plane here. The ground is a real body
    // (groundSlab in world.js) and resting contacts are resolved by the pair solver, which
    // is the only way boxes get the restoring torque that keeps them upright. An earlier
    // hard plane snapped bodies to exact touch before the solver ran, so slab contacts
    // never formed, posts had no rotational grounding, and towers toppled by themselves.
    // Bodies that fall out of the arena are swept below.
    // Sleep: still bodies rest.
    const speed = Math.hypot(b.vx, b.vy) + Math.abs(b.av) * 0.5;
    if (speed < 0.05 && b.y > 0.05) {
      b.sleepSteps += 1;
      if (b.sleepSteps >= 60) { b.asleep = true; b.vx = 0; b.vy = 0; b.av = 0; }
    } else {
      b.sleepSteps = 0;
    }
  }

  // Broadphase: uniform grid, then narrowphase with solver iterations.
  const grid = new Map();
  const key = (cx, cy) => `${cx},${cy}`;
  for (const b of world.bodies) {
    if (b.dead) continue;
    const box = bodyAABB(b);
    const x0 = Math.floor(box.minX / CELL), x1 = Math.floor(box.maxX / CELL);
    const y0 = Math.floor(box.minY / CELL), y1 = Math.floor(box.maxY / CELL);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        const k = key(cx, cy);
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(b);
      }
    }
  }
  const seen = new Set();
  const pairs = [];
  for (const cell of grid.values()) {
    for (let i = 0; i < cell.length; i++) {
      for (let j = i + 1; j < cell.length; j++) {
        const A = cell[i], B = cell[j];
        if (A.dead || B.dead || (A.fixed && B.fixed)) continue;
        const id = A.id < B.id ? `${A.id}:${B.id}` : `${B.id}:${A.id}`;
        if (seen.has(id)) continue;
        seen.add(id);
        pairs.push([A, B]);
      }
    }
  }
  for (let iter = 0; iter < 3; iter++) {
    for (const [A, B] of pairs) {
      if (A.dead || B.dead) continue;
      const ms = collide(A, B);
      if (ms) {
        const share = 1 / ms.length;
        for (const m of ms) resolveContact(world, A, B, m, share);
        wake(A); wake(B);
      }
    }
    // Joints are solved 3x per contact iteration (9x per step): a chain of soft pin joints
    // sags like a catenary otherwise — the bridge deck dropped a full unit in the first
    // second under its own weight and the truck fell through. More iterations stiffen
    // the constraint without raising the per-iteration gain (which pumps energy).
    for (let ji = 0; ji < 3; ji++) {
      for (const j of world.joints) {
        if (!j.dead) solveJoint(world, j);
      }
    }
  }

  // Sweep dead bodies/joints out (renderer + later steps skip them anyway).
  world.bodies = world.bodies.filter((b) => !b.dead || b._keepDead);
  world.joints = world.joints.filter((j) => !j.dead);
  // Bodies that left the arena sideways are removed (they fell off the world).
  for (const b of world.bodies) {
    if (!b.dead && (b.y < -8 || Math.abs(b.x) > world.bounds.w)) {
      b.dead = true;
      world.debris += 1;
    }
  }
  world.bodies = world.bodies.filter((b) => !b.dead);
  world.time += dt;
  world.step += 1;
}
