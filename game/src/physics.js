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
  wood:    { density: 0.6,  friction: 0.7,  restitution: 0.15, breakForce: 900,   color: 0xe29b4c, name: 'Wood' },
  steel:   { density: 2.2,  friction: 0.4,  restitution: 0.1,  breakForce: 4000,  color: 0xa8c0d8, name: 'Steel' },
  rubber:  { density: 0.9,  friction: 1.0,  restitution: 0.75, breakForce: 1200,  color: 0x6a5a8c, name: 'Rubber' },
  glass:   { density: 0.5,  friction: 0.2,  restitution: 0.3,  breakForce: 160,   color: 0x42e8ff, name: 'Glass' },
  ice:     { density: 0.55, friction: 0.05, restitution: 0.2,  breakForce: 400,   color: 0xe8faff, name: 'Ice' },
  boulder: { density: 3.0,  friction: 0.9,  restitution: 0.05, breakForce: 99999, color: 0x9c9084, name: 'Boulder' },
  tnt:     { density: 0.7,  friction: 0.6,  restitution: 0.1,  breakForce: 150,   color: 0xff3b2f, name: 'TNT' },
  balloon: { density: 0.08, friction: 0.3,  restitution: 0.5,  breakForce: 120,   color: 0xff4d94, name: 'Balloon' },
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
    seed: opts.seed ?? 1337,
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

function wake(body, world = null) {
  if (!body) return;
  if (!body.fixed && !body.dead) {
    body.asleep = false;
    body.sleepSteps = 0;
    body._sleepRef = undefined;
  }
  if (!world) return;
  // Island wake: a body that wakes can no longer support or hang from its sleeping
  // neighbours, so everything touching it (AABB overlap, padded) or jointed to it
  // wakes too, transitively. Without this, stacks float when a support is removed
  // and jointed sleepers hang in mid-air.
  const q = [body];
  const seen = new Set([body.id]);
  const pad = 0.15;
  while (q.length > 0) {
    const cur = q.shift();
    const box = bodyAABB(cur);
    for (const other of world.bodies) {
      if (other.dead || other.fixed || seen.has(other.id)) continue;
      const ob = bodyAABB(other);
      if (
        ob.maxX + pad >= box.minX &&
        ob.minX - pad <= box.maxX &&
        ob.maxY + pad >= box.minY &&
        ob.minY - pad <= box.maxY
      ) {
        other.asleep = false;
        other.sleepSteps = 0;
        other._sleepRef = undefined;
        seen.add(other.id);
        q.push(other);
      }
    }
    for (const j of world.joints) {
      if (j.dead || (j.a !== cur.id && j.b !== cur.id)) continue;
      const otherId = j.a === cur.id ? j.b : j.a;
      if (seen.has(otherId)) continue;
      const other = findBody(world, otherId);
      if (other && !other.fixed) {
        other.asleep = false;
        other.sleepSteps = 0;
        other._sleepRef = undefined;
        seen.add(other.id);
        q.push(other);
      }
    }
  }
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
  const removed = world.bodies[i];
  wake(removed, world);
  removed.dead = true;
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
  const j = world.joints[i];
  const a = findBody(world, j.a), b = findBody(world, j.b);
  world.joints.splice(i, 1);
  if (a && !a.fixed) wake(a, world);
  if (b && !b.fixed) wake(b, world);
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
      // The contact point sits ON that face (offset by the centre's tangential
      // position), never at the box centre — a centre point has zero torque arm, so
      // the box would take the ejection impulse without reacting rotationally.
      const ox = hw - Math.abs(lx), oy = hh - Math.abs(ly);
      let ilx, ily, fx, fy;
      if (ox < oy) {
        const sign = lx >= 0 ? 1 : -1;
        ilx = -sign; ily = 0; depth = circle.r + ox;
        fx = sign * hw; fy = ly;
      } else {
        const sign = ly >= 0 ? 1 : -1;
        ilx = 0; ily = -sign; depth = circle.r + oy;
        fx = lx; fy = sign * hh;
      }
      nx = ilx * c - ily * s; ny = ilx * s + ily * c;
      px = box.x + fx * c - fy * s; py = box.y + fx * s + fy * c;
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
  // A sleeping body behaves as infinite mass until a significant impact wakes it
  // (the wake gate lives in stepWorld's pair loop): resting stacks must be able to
  // settle ON a sleeper instead of endlessly pushing against it.
  const invA = A.fixed || A.asleep ? 0 : A.invMass;
  const invB = B.fixed || B.asleep ? 0 : B.invMass;
  const invInertiaA = A.fixed || A.asleep ? 0 : A.invInertia;
  const invInertiaB = B.fixed || B.asleep ? 0 : B.invInertia;
  const totalInv = invA + invB;
  if (totalInv === 0) return;
  const rvA = pointVelocity(A, px, py), rvB = pointVelocity(B, px, py);
  const rvx = rvB.x - rvA.x, rvy = rvB.y - rvA.y;
  const vn = rvx * nx + rvy * ny;
  // Restitution only on a real impact; a resting contact must not bounce.
  const e = -vn > 0.5 ? Math.min(A.restitution, B.restitution) : 0;
  // Positional correction (split by inverse mass, no jitter).
  // share = 1 / (points in this manifold): each point carries its fraction of the
  // correction, otherwise two points apply the full impulse twice and launch bodies.
  const percent = 0.8, slop = 0.01;
  const corr = (Math.max(depth - slop, 0) / totalInv) * percent * share;
  if (invA > 0) { A.x -= nx * corr * invA; A.y -= ny * corr * invA; }
  if (invB > 0) { B.x += nx * corr * invB; B.y += ny * corr * invB; }
  // Velocity impulse on every solver iteration, with the FULL effective mass
  // (linear + rotational): dividing by the linear sum alone while applyImpulse
  // applies the torque term pumped energy into tip-first hits (KE x2.85 in the
  // audit). No manifold share on the velocity impulse — each contact point
  // carries its own; the share applies to the positional correction only.
  if (vn < 0) {
    const rAx = px - A.x, rAy = py - A.y;
    const rBx = px - B.x, rBy = py - B.y;
    const rnA = rAx * ny - rAy * nx;
    const rnB = rBx * ny - rBy * nx;
    const kn = totalInv + invInertiaA * rnA * rnA + invInertiaB * rnB * rnB;
    const jn = -(1 + e) * vn / kn;
    if (invA > 0) applyImpulse(A, px, py, -nx * jn, -ny * jn);
    if (invB > 0) applyImpulse(B, px, py, nx * jn, ny * jn);
    // Friction, re-evaluated AFTER the normal impulse with the same full
    // effective mass along the tangent (the old code reused the pre-impulse
    // relative velocity and the linear mass only).
    const tx = -ny, ty = nx;
    const tvA = pointVelocity(A, px, py), tvB = pointVelocity(B, px, py);
    const vt = (tvB.x - tvA.x) * tx + (tvB.y - tvA.y) * ty;
    const rtA = rAx * ty - rAy * tx;
    const rtB = rBx * ty - rBy * tx;
    const kt = totalInv + invInertiaA * rtA * rtA + invInertiaB * rtB * rtB;
    const mu = Math.sqrt(A.friction * B.friction);
    const jt = Math.max(-mu * jn, Math.min(mu * jn, -vt / kt));
    if (invA > 0) applyImpulse(A, px, py, -tx * jt, -ty * jt);
    if (invB > 0) applyImpulse(B, px, py, tx * jt, ty * jt);
    if (-vn > 3) {
      world.events.push({ type: 'collide', x: px, y: py, speed: -vn, a: A.id, b: B.id });
    }
    // NOTE: no damage here. Impact damage is assessed once per body per step in
    // stepWorld at the body's peak approach speed; charging it per contact point
    // per solver iteration multiplied it ~5x (a flat vn~13 hit took 411 health
    // off a glass box instead of ~78).
  }
}

function damageBody(world, body, amount, x, y) {
  if (body.fixed || body.dead || body.material === 'boulder') return;
  body.health -= amount;
  wake(body, world);
  if (body.health <= 0) destroyBody(world, body);
}

function destroyBody(world, body) {
  if (body.dead || body.fixed) return;
  wake(body, world);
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
    // Distance from the blast centre to the body's SURFACE, exact for circles and
    // rotated boxes. The old centre-minus-approximate-extent estimate damaged and
    // shoved bodies whose surface was well outside the radius (phantom hits),
    // and its damage bypassed damageBody entirely, so boulders lost health.
    let surf;
    if (b.shape === 'circle') {
      surf = Math.max(0, Math.hypot(dx, dy) - b.r);
    } else {
      const c = Math.cos(b.angle), s = Math.sin(b.angle);
      const ox = Math.max(0, Math.abs(dx * c + dy * s) - b.w / 2);
      const oy = Math.max(0, Math.abs(-dx * s + dy * c) - b.h / 2);
      surf = Math.hypot(ox, oy);
    }
    if (surf > radius) continue;
    const falloff = radius > 0 ? Math.max(0, 1 - surf / radius) : 0;
    const atten = falloff * (0.55 + 0.45 * falloff);
    const d = Math.hypot(dx, dy) || 0.0001;
    let nx = dx / d, ny = dy / d + 0.22;
    const nl = Math.hypot(nx, ny);
    nx /= nl; ny /= nl;
    wake(b, world);
    const impulse = power * 0.045 * atten;
    b.vx += nx * impulse * b.invMass;
    b.vy += ny * impulse * b.invMass;
    b.av += ((dx * ny - dy * nx) * 0.18) * impulse * b.invInertia;
    // Damage through damageBody with the SAME attenuation as the impulse:
    // boulders are immune to the damage but still get pushed; TNT still chains.
    const dmg = power * 1.45 * atten;
    if (dmg > 0) damageBody(world, b, dmg, b.x, b.y);
  }
  // Blast breaks weak joints near the centre.
  for (const j of world.joints) {
    if (j.dead) continue;
    const a = findBody(world, j.a), b = findBody(world, j.b);
    if (!a || !b) continue;
    const wa = localToWorld(a, j.ax, j.ay), wb = localToWorld(b, j.bx, j.by);
    const mx = (wa.x + wb.x) / 2, my = (wa.y + wb.y) / 2;
    const dist = Math.hypot(mx - x, my - y);
    if (dist <= radius && radius > 0 && power * 2.2 * (1 - dist / radius) > j.breakForce) {
      j.dead = true;
      if (!a.fixed) wake(a, world);
      if (!b.fixed) wake(b, world);
      world.events.push({ type: 'snap', x: mx, y: my, jointId: j.id });
    }
  }
  world._inExplosion -= 1;
}

// ---- joints ------------------------------------------------------------------

function solveJoint(world, j, dt = 1 / 120) {
  const a = findBody(world, j.a), b = findBody(world, j.b);
  if (!a || !b || a.dead || b.dead) {
    if (!j.dead) {
      j.dead = true;
      if (a && !a.fixed) wake(a, world);
      if (b && !b.fixed) wake(b, world);
    }
    return;
  }
  // A joint between two immovable (fixed or sleeping) bodies does nothing; this is
  // what lets jointed structures sleep as one island.
  if ((a.fixed || a.asleep) && (b.fixed || b.asleep)) return;
  const wa = localToWorld(a, j.ax, j.ay), wb = localToWorld(b, j.bx, j.by);
  const rx = wb.x - wa.x, ry = wb.y - wa.y;
  const dist = Math.hypot(rx, ry);
  const err = dist - j.rest;
  if (j.kind === 'rope' && err <= 0) return; // slack rope does nothing

  const rvA = pointVelocity(a, wa.x, wa.y), rvB = pointVelocity(b, wb.x, wb.y);
  const rvx = rvB.x - rvA.x, rvy = rvB.y - rvA.y;
  if (a.asleep || b.asleep) {
    // A sleeper is only disturbed by a joint under real stress: a fast-moving
    // partner, or a fresh constraint error pulling on it.
    const awake = a.asleep ? b : a;
    const relSpeed = Math.hypot(rvx, rvy);
    if (relSpeed > 0.15 || (awake.sleepSteps === 0 && (relSpeed > 0.05 || Math.abs(err) > 0.02))) {
      if (a.asleep) wake(a, world);
      if (b.asleep) wake(b, world);
    }
  }

  const invMassA = a.fixed || a.asleep ? 0 : a.invMass;
  const invMassB = b.fixed || b.asleep ? 0 : b.invMass;
  const invInertiaA = a.fixed || a.asleep ? 0 : a.invInertia;
  const invInertiaB = b.fixed || b.asleep ? 0 : b.invInertia;
  const totalInv = invMassA + invMassB;
  if (totalInv === 0) return;

  // Radial axis between the anchors; deterministic fallback when they coincide.
  const dx = dist > 1e-6 ? rx / dist : 1;
  const dy = dist > 1e-6 ? ry / dist : 0;
  if (j.kind === 'spring') {
    // Hooke + damping along the line. solveJoint runs 9x per step, so the spring
    // force integrates over the real dt split evenly across those solves (the old
    // hardcoded 0.016 * 0.5 per solve over-applied it ~4.3x).
    const rel = rvx * dx + rvy * dy;
    const f = -j.stiffness * err - 8 * rel;
    const impulse = f * (dt / 9);
    if (invMassA > 0) applyImpulse(a, wa.x, wa.y, -dx * impulse, -dy * impulse);
    if (invMassB > 0) applyImpulse(b, wb.x, wb.y, dx * impulse, dy * impulse);
    if (Math.abs(f) > j.breakForce) {
      j.dead = true;
      if (!a.fixed) wake(a, world);
      if (!b.fixed) wake(b, world);
      world.events.push({ type: 'snap', x: (wa.x + wb.x) / 2, y: (wa.y + wb.y) / 2, jointId: j.id });
    }
    return;
  }

  const rAx = wa.x - a.x, rAy = wa.y - a.y, rBx = wb.x - b.x, rBy = wb.y - b.y;
  if (j.kind === 'pin' && j.rest <= 1e-4) {
    // Revolute hinge: the anchors coincide, so the constraint is genuinely 2-DOF —
    // it binds the anchor POINT, not a distance. Wheels, tower posts and the
    // catapult fulcrum all ride on this branch; a radial-only hinge would let the
    // wheel slide off its hub. Velocity still damps the relative velocity AT THE
    // ANCHOR POINTS with per-axis rotational effective mass (the catapult lesson:
    // damping the centres instead freezes rotation about the pin).
    const corr = 0.2 / totalInv;
    if (invMassA > 0) { a.x += rx * corr * invMassA; a.y += ry * corr * invMassA; }
    if (invMassB > 0) { b.x -= rx * corr * invMassB; b.y -= ry * corr * invMassB; }
    const kx = invMassA + invMassB + invInertiaA * rAy * rAy + invInertiaB * rBy * rBy;
    const ky = invMassA + invMassB + invInertiaA * rAx * rAx + invInertiaB * rBx * rBx;
    if (kx > 0) {
      const jx = (-rvx * 0.3) / kx;
      if (invMassA > 0) applyImpulse(a, a.x + rAx, a.y + rAy, -jx, 0);
      if (invMassB > 0) applyImpulse(b, b.x + rBx, b.y + rBy, jx, 0);
    }
    if (ky > 0) {
      const jy = (-rvy * 0.3) / ky;
      if (invMassA > 0) applyImpulse(a, a.x + rAx, a.y + rAy, 0, -jy);
      if (invMassB > 0) applyImpulse(b, b.x + rBx, b.y + rBy, 0, jy);
    }
  } else {
    // Distance constraint (pin rod / taut rope): positional correction 0.2 per
    // iteration (9 solves/step) along the radial axis only, and the velocity solve
    // binds ONLY the radial component of the anchor-relative velocity. The
    // tangential component IS the swing — damping it (the old per-axis anchor
    // damping applied to distance joints too) froze the wrecking ball mid-arc.
    const corr = (err / totalInv) * 0.2;
    if (invMassA > 0) { a.x += dx * corr * invMassA; a.y += dy * corr * invMassA; }
    if (invMassB > 0) { b.x -= dx * corr * invMassB; b.y -= dy * corr * invMassB; }
    const vn = rvx * dx + rvy * dy;
    if (j.kind !== 'rope' || vn > 0) {
      const rnA = rAx * dy - rAy * dx;
      const rnB = rBx * dy - rBy * dx;
      const kn = invMassA + invMassB + invInertiaA * rnA * rnA + invInertiaB * rnB * rnB;
      if (kn > 0) {
        const jn = -vn / kn;
        if (invMassA > 0) applyImpulse(a, a.x + rAx, a.y + rAy, -dx * jn, -dy * jn);
        if (invMassB > 0) applyImpulse(b, b.x + rBx, b.y + rBy, dx * jn, dy * jn);
      }
    }
  }

  if (Math.abs(err) * j.stiffness > j.breakForce) {
    j.dead = true;
    if (!a.fixed) wake(a, world);
    if (!b.fixed) wake(b, world);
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
  // FNV-1a over canonical IEEE-754 float64 live-body state (determinism test
  // oracle). The old rounded mix (v*1000, two bytes) collided for 0, NaN and
  // 65.536 — they all folded to the same byte pair. Hashing the raw float64
  // bytes keeps every distinct state distinct; NaN is canonicalised to the
  // standard quiet-NaN pattern and -0 to +0 so equivalent states hash equal.
  let h = 0x811c9dc5;
  const buf = new ArrayBuffer(8);
  const view = new DataView(buf);
  const bytes = new Uint8Array(buf);
  const mix = (v) => {
    const x = Number(v);
    if (Number.isNaN(x)) {
      view.setUint32(0, 0x00000000, true);
      view.setUint32(4, 0x7ff80000, true);
    } else {
      view.setFloat64(0, x === 0 ? 0 : x, true);
    }
    for (let i = 0; i < 8; i++) {
      h ^= bytes[i];
      h = Math.imul(h, 0x01000193) >>> 0;
    }
  };
  const live = world.bodies.filter((b) => !b.dead).sort((a, b) => a.id - b.id);
  for (const b of live) {
    mix(b.x); mix(b.y); mix(b.vx); mix(b.vy); mix(b.angle); mix(b.av);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

// ---- main step -----------------------------------------------------------------

export function stepWorld(world, dt) {
  // Sanitize non-finite body state at step start: a single Infinity/NaN in a
  // body's pose or dimensions explodes the broadphase grid (cell indices run
  // away), and NaN velocities poison every contact they touch. Such a body is
  // removed as debris, deterministically, before anything else runs.
  let removedInvalid = false;
  for (const b of world.bodies) {
    if (b.dead) continue;
    const finiteDim = b.shape === 'circle'
      ? Number.isFinite(b.r)
      : (Number.isFinite(b.w) && Number.isFinite(b.h));
    if (
      !finiteDim ||
      !Number.isFinite(b.x) || !Number.isFinite(b.y) ||
      !Number.isFinite(b.vx) || !Number.isFinite(b.vy) ||
      !Number.isFinite(b.angle) || !Number.isFinite(b.av) ||
      !Number.isFinite(b.invMass) || !Number.isFinite(b.invInertia)
    ) {
      wake(b, world);
      b.dead = true;
      world.debris += 1;
      removedInvalid = true;
    }
  }
  if (removedInvalid) {
    for (const j of world.joints) {
      if (j.dead) continue;
      const a = findBody(world, j.a), b = findBody(world, j.b);
      if (!a || !b) {
        j.dead = true;
        if (a && !a.fixed) wake(a, world);
        if (b && !b.fixed) wake(b, world);
      }
    }
    world.bodies = world.bodies.filter((b) => !b.dead);
    world.joints = world.joints.filter((j) => !j.dead);
  }
  if (!Number.isFinite(dt) || dt < 0) return;

  const g = world.gravity;
  const prevPose = new Map();

  // Actuation comes BEFORE the sleep skip and before substep sizing: a sleeping
  // motor wheel or a due piston must wake up and act, not sleep through its own
  // trigger.
  for (const b of world.bodies) {
    if (b.dead || b.fixed) continue;
    const motorActive = !!(b.motor && world.motorOn && (b.motor.power ?? 16) !== 0);
    const pistonDue = !!(b.userData?.piston && !b.userData.piston.extended && world.time > (b.userData.piston.at ?? 0));
    const thrusterActive = !!(b.userData?.thruster && world.time < (b.userData.thruster.until ?? 0));
    if (motorActive || thrusterActive) {
      if (b.asleep) wake(b, world);
      else b.sleepSteps = 0;
    }
    if (thrusterActive && world.step % 6 === 0) {
      // Exhaust puffs while the thruster burns (renderer turns boost events into
      // flame + particles); a bigger flare every fifth puff.
      world.events.push({
        type: 'boost',
        x: b.x - b.vx * 0.03,
        y: b.y - (b.shape === 'circle' ? b.r : b.h / 2) - 0.5,
        flare: world.step % 30 === 0,
      });
    }
    if (pistonDue) {
      // Piston: extends once, then holds.
      b.userData.piston.extended = true;
      b.w = b.userData.piston.extW ?? b.w * 1.9;
      massProps(b);
      wake(b, world);
    }
  }

  // Peak approach speed per body across this step's substeps & solver iterations;
  // impact damage is charged once per body per step from this peak (see tail).
  const peakImpact = new Map();

  // Adaptive substepping: a fast small body can cross a thin wall inside one
  // fixed step and never generate a manifold (measured: an r=0.05 projectile at
  // speed 60 through a 0.05-thick wall). When an awake body's predicted
  // displacement exceeds 40% of its smallest dimension, the step is split —
  // capped at 32 substeps so a pathological scene stays bounded. Ordinary
  // scenes never split: at dt=1/120 a body must outrun 0.4*minDim per step.
  const MAX_SUBSTEPS = 32;
  let remDt = dt;
  let subCount = 0;
  do {
    let splits = 1;
    if (remDt > 0) {
      const budget = MAX_SUBSTEPS - subCount;
      for (const b of world.bodies) {
        if (b.dead || b.fixed || b.asleep) continue;
        let fx = g.x + world.wind * 0.4;
        let fy = g.y;
        if (b.material === 'balloon') {
          fy = -g.y * 2.5 + g.y * 0.2;
          fx += world.wind * 1.2;
        }
        const vx0 = Math.max(-MAX_SPEED, Math.min(MAX_SPEED, b.vx));
        const vy0 = Math.max(-MAX_SPEED, Math.min(MAX_SPEED, b.vy));
        const vx1 = Math.max(-MAX_SPEED, Math.min(MAX_SPEED, b.vx + fx * remDt * (b.invMass > 0 ? 1 : 0)));
        const vy1 = Math.max(-MAX_SPEED, Math.min(MAX_SPEED, b.vy + fy * remDt));
        const disp = Math.hypot(Math.max(Math.abs(vx0), Math.abs(vx1)), Math.max(Math.abs(vy0), Math.abs(vy1))) * remDt;
        const minDim = Math.max(0.01, b.shape === 'circle' ? b.r * 2 : Math.min(b.w, b.h));
        const safe = minDim * 0.4;
        if (disp > safe) {
          const need = Math.ceil(disp / safe);
          if (need > splits) splits = need;
        }
      }
      if (splits > budget) splits = budget;
    }
    const fullStep = subCount === 0 && splits <= 1;
    const subDt = splits <= 1 ? remDt : remDt / splits;
    remDt = splits <= 1 ? 0 : remDt - subDt;
    const stepFrac = fullStep || dt <= 0 ? 1 : subDt / dt;
    // Per-substep rates scale with the fraction so a split step applies the same
    // total motor gain and angular damping as an unsplit one.
    const angDamp = fullStep ? 0.995 : Math.pow(0.995, stepFrac);
    subCount += 1;

    // Forces + integration.
    for (const b of world.bodies) {
      if (b.dead || b.fixed || b.asleep) continue;
      if (!prevPose.has(b.id)) prevPose.set(b.id, { x: b.x, y: b.y, angle: b.angle });
      let fx = g.x + world.wind * 0.4;
      let fy = g.y;
      if (b.material === 'balloon') {
        // Buoyancy: rises against gravity, plus a gentle wind drift.
        fy = -g.y * 2.5 + g.y * 0.2;
        fx += world.wind * 1.2;
      }
      if (b.userData?.thruster && world.time < (b.userData.thruster.until ?? 0)) {
        // Rocket thruster: constant upward thrust along the body's local up axis
        // (angle-aware, so a tipping rocket arcs instead of hovering straight).
        const tp = b.userData.thruster.power ?? 58;
        fx += -Math.sin(b.angle) * tp;
        fy += Math.cos(b.angle) * tp;
      }
      b.vx += fx * subDt * (b.invMass > 0 ? 1 : 0);
      b.vy += fy * subDt;
      // Motor wheels: drive toward a target angular velocity while motorOn.
      // dir=+1 means drive toward +x (right): rolling right is clockwise, i.e. negative av.
      if (b.motor && world.motorOn) {
        const target = -(b.motor.dir ?? 1) * b.motor.power * 0.55;
        if (fullStep) {
          b.av += Math.max(-3, Math.min(3, (target - b.av) * 0.35));
        } else {
          const maxDelta = 3 * stepFrac;
          const gain = 1 - Math.pow(1 - 0.35, stepFrac);
          b.av += Math.max(-maxDelta, Math.min(maxDelta, (target - b.av) * gain));
        }
      }
      b.vx = Math.max(-MAX_SPEED, Math.min(MAX_SPEED, b.vx));
      b.vy = Math.max(-MAX_SPEED, Math.min(MAX_SPEED, b.vy));
      b.av = Math.max(-MAX_AV, Math.min(MAX_AV, b.av));
      b.x += b.vx * subDt;
      b.y += b.vy * subDt;
      b.angle += b.av * subDt;
      // Angular damping: kills the slow tilt growth of resting stacks (sequential impulse
      // resolution feeds a tiny unbalanced torque into plates each step; without damping
      // the 3-floor tower shears and breaks at ~step 330). 0.995/step halves angular
      // velocity every ~0.6 s — barely felt in play, decisive for stability.
      b.av *= angDamp;
      // NOTE: there is deliberately NO hard ground plane here. The ground is a real body
      // (groundSlab in world.js) and resting contacts are resolved by the pair solver, which
      // is the only way boxes get the restoring torque that keeps them upright. An earlier
      // hard plane snapped bodies to exact touch before the solver ran, so slab contacts
      // never formed, posts had no rotational grounding, and towers toppled by themselves.
      // Bodies that fall out of the arena are swept below.
      // NOTE: sleep is NOT evaluated here. Measured pre-solver, the per-step gravity
      // increment (vy ~ -0.183 at dt=1/120) always exceeded the stillness threshold, so
      // nothing ever slept. Sleep is evaluated after the solver, from net step motion.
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
    // A sleeper wakes only on a significant interaction: an approaching impact faster
    // than the per-step gravity feed, a tangential drag its friction cannot hold, or a
    // deep overlap (something is being pushed into it). Resting contact alone must NOT
    // wake — the old unconditional wake(A)/wake(B) here was half of why sleep never held.
    const wakeSpeed = Math.max(0.5, 2.2 * Math.hypot(g.x, g.y) * subDt);
    for (let iter = 0; iter < 3; iter++) {
      for (const [A, B] of pairs) {
        if (A.dead || B.dead) continue;
        if ((A.fixed || A.asleep) && (B.fixed || B.asleep)) continue;
        const ms = collide(A, B);
        if (ms) {
          if (A.asleep || B.asleep) {
            const mu = Math.sqrt(A.friction * B.friction);
            let significant = false;
            for (const m of ms) {
              const rvA = pointVelocity(A, m.px, m.py), rvB = pointVelocity(B, m.px, m.py);
              const rvx = rvB.x - rvA.x, rvy = rvB.y - rvA.y;
              const vn = rvx * m.nx + rvy * m.ny;
              const vt = Math.abs(-rvx * m.ny + rvy * m.nx);
              if (-vn > wakeSpeed || vt * mu > wakeSpeed || m.depth > 0.1) {
                significant = true;
                break;
              }
            }
            if (significant) {
              if (A.asleep) wake(A, world);
              if (B.asleep) wake(B, world);
            }
          }
          const invA = A.fixed || A.asleep ? 0 : A.invMass;
          const invB = B.fixed || B.asleep ? 0 : B.invMass;
          if (invA + invB > 0) {
            let maxApproach = 0;
            let hitX = ms[0].px, hitY = ms[0].py;
            for (const m of ms) {
              const rvA = pointVelocity(A, m.px, m.py), rvB = pointVelocity(B, m.px, m.py);
              const approach = -((rvB.x - rvA.x) * m.nx + (rvB.y - rvA.y) * m.ny);
              if (approach > maxApproach) {
                maxApproach = approach;
                hitX = m.px;
                hitY = m.py;
              }
            }
            // Threshold 10: a firm knock. The domino finale strikes the primed TNT
            // at ~11.6 — it must register, or the chain can never set it off.
            if (maxApproach > 10) {
              const prevA = peakImpact.get(A.id);
              if (!prevA || maxApproach > prevA.speed) peakImpact.set(A.id, { speed: maxApproach, x: hitX, y: hitY });
              const prevB = peakImpact.get(B.id);
              if (!prevB || maxApproach > prevB.speed) peakImpact.set(B.id, { speed: maxApproach, x: hitX, y: hitY });
            }
          }
          const share = 1 / ms.length;
          for (const m of ms) resolveContact(world, A, B, m, share);
        }
      }
      // Joints are solved 3x per contact iteration (9x per step): a chain of soft pin joints
      // sags like a catenary otherwise — the bridge deck dropped a full unit in the first
      // second under its own weight and the truck fell through. More iterations stiffen
      // the constraint without raising the per-iteration gain (which pumps energy).
      for (let ji = 0; ji < 3; ji++) {
        for (const j of world.joints) {
          if (!j.dead) solveJoint(world, j, subDt);
        }
      }
    }
  } while (remDt > 0);

  // Impact damage, once per body per step at its peak approach speed, in
  // deterministic body order.
  if (peakImpact.size > 0) {
    for (const b of world.bodies) {
      const hit = peakImpact.get(b.id);
      if (hit) damageBody(world, b, hit.speed * 6, hit.x, hit.y);
    }
  }

  // Sleep evaluation, post-solver: judge stillness by NET motion over the whole step
  // (displacement + rotation), which the solver has already had its chance to cancel,
  // plus a loose instantaneous-speed cap so a body merely passing through a slow
  // instant (pendulum apex) does not freeze mid-flight. 60 steps = 0.5 s of stillness.
  if (dt > 0) {
    for (const b of world.bodies) {
      if (b.dead || b.fixed || b.asleep) continue;
      if (b.motor && world.motorOn && (b.motor.power ?? 16) !== 0) {
        b.sleepSteps = 0;
        continue;
      }
      const prev = prevPose.get(b.id);
      if (!prev) {
        b.sleepSteps = 0;
        continue;
      }
      // Judge stillness by NET motion over a trailing 30-step window, not per-step
      // speed: this solver's resting contacts jitter at ~0.09 speed units with a
      // one-step angular spike every ~10 steps, so every per-step metric stays
      // permanently over any honest gate. Net motion cancels the oscillation: a
      // jittering resting body nets ~0.07, a body genuinely creeping at 0.12 stays
      // awake, and a pendulum at its apex still nets ~1.4 (it was somewhere else
      // 30 steps ago), so the apex cannot freeze mid-swing. Two consecutive quiet
      // windows (60 steps = 0.5 s) put the body to sleep.
      if (!b._sleepRef) b._sleepRef = { x: prev.x, y: prev.y, angle: prev.angle, step: world.step };
      const ref = b._sleepRef;
      const instSpeed = Math.hypot(b.vx, b.vy) + Math.abs(b.av) * 0.5;
      if (world.step - ref.step >= 30) {
        const span = (world.step - ref.step) * dt;
        const netSpeed = Math.hypot(b.x - ref.x, b.y - ref.y) / span + Math.abs(b.angle - ref.angle) / span * 0.5;
        if (netSpeed < 0.1 && instSpeed < 0.5) {
          b.sleepSteps += world.step - ref.step;
          if (b.sleepSteps >= 60) {
            b.asleep = true;
            b.vx = 0;
            b.vy = 0;
            b.av = 0;
          }
        } else {
          b.sleepSteps = 0;
        }
        b._sleepRef = { x: b.x, y: b.y, angle: b.angle, step: world.step };
      }
    }
  }

  // Out-of-bounds sweep. Bodies that left the arena are removed (they fell off
  // the world). Fixed bodies are NEVER swept: scenery placed outside the play
  // bounds is still scenery. The sweep first wakes whatever the body rested on
  // or hung from — at BOTH its current pose and its start-of-step pose, because
  // a fast body may have left its island behind inside this one step — then
  // kills the joints it leaves behind in this same step, so no orphan joint
  // keeps solving against a body that no longer exists.
  const swept = [];
  for (const b of world.bodies) {
    if (!b.dead && !b.fixed && (b.y < -8 || Math.abs(b.x) > world.bounds.w)) {
      swept.push(b);
    }
  }
  if (swept.length > 0) {
    for (const b of swept) {
      wake(b, world);
      const prev = prevPose.get(b.id);
      if (prev && (prev.x !== b.x || prev.y !== b.y || prev.angle !== b.angle)) {
        const cx = b.x, cy = b.y, ca = b.angle;
        b.x = prev.x; b.y = prev.y; b.angle = prev.angle;
        wake(b, world);
        b.x = cx; b.y = cy; b.angle = ca;
      }
    }
    for (const b of swept) {
      b.dead = true;
      world.debris += 1;
    }
  }
  for (const j of world.joints) {
    if (j.dead) continue;
    const a = findBody(world, j.a), b = findBody(world, j.b);
    if (!a || !b) {
      j.dead = true;
      if (a && !a.fixed) wake(a, world);
      if (b && !b.fixed) wake(b, world);
    }
  }
  // Sweep dead bodies/joints out (renderer + later steps skip them anyway).
  world.bodies = world.bodies.filter((b) => !b.dead);
  world.joints = world.joints.filter((j) => !j.dead);
  world.time += dt;
  world.step += 1;
}
