// Tumbleforge — Three.js renderer: the 2D physics world drawn as real 3D.
// Bodies are extruded meshes (boxes have depth, wheels are cylinders, balls are spheres),
// lit by warm key + cool rim lights against a procedural dusk-foundry or starry moon stage.

import * as THREE from 'three';
import { MATERIALS } from './physics.js';

const WORLD_W = 64;
const WORLD_H = 36;
const DEPTH = 1.6;

const geoCache = new Map();
function boxGeo(w, h) {
  const key = `b${w.toFixed(2)}x${h.toFixed(2)}`;
  if (!geoCache.has(key)) geoCache.set(key, new THREE.BoxGeometry(w, h, DEPTH));
  return geoCache.get(key);
}
function cylGeo(r) {
  const key = `c${r.toFixed(2)}`;
  if (!geoCache.has(key)) {
    // Bake the axis into the geometry (cylinder Y-axis -> Z) so the per-frame
    // rotation.z spin rolls the wheel in-plane. Setting rotation.x on the mesh
    // instead composed with rotation.z and the wheels spun SIDEWAYS (user
    // playtest catch, 29 Nov 23:55).
    const g = new THREE.CylinderGeometry(r, r, DEPTH + 0.5, 28);
    g.rotateX(Math.PI / 2);
    geoCache.set(key, g);
  }
  return geoCache.get(key);
}
function sphGeo(r) {
  const key = `s${r.toFixed(2)}`;
  if (!geoCache.has(key)) geoCache.set(key, new THREE.SphereGeometry(r, 20, 14));
  return geoCache.get(key);
}

// Shared particle/effect primitives (zero per-spawn geometry/material allocations).
const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const UNIT_SPH = new THREE.SphereGeometry(1, 14, 10);
const RING_GEO = new THREE.TorusGeometry(1, 0.08, 8, 32);

const PARTICLE_MATS = {
  gold: new THREE.MeshBasicMaterial({ color: 0xfff0a8 }),
  ember: new THREE.MeshBasicMaterial({ color: 0xff6a1a }),
  crimson: new THREE.MeshBasicMaterial({ color: 0xff2e12 }),
  cyan: new THREE.MeshBasicMaterial({ color: 0x6ef0ff }),
  wood: new THREE.MeshStandardMaterial({ color: 0xe29b4c, roughness: 0.75 }),
  dust: new THREE.MeshStandardMaterial({ color: 0xb89e8c, roughness: 0.95 }),
  lunarDust: new THREE.MeshBasicMaterial({ color: 0x9ad8ff }),
};

function lerpRgb(stops, t) {
  const clamped = Math.max(0, Math.min(1, t));
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i];
    const b = stops[i + 1];
    if (clamped <= b.t) {
      const u = (clamped - a.t) / Math.max(1e-5, b.t - a.t);
      return [
        a.r + (b.r - a.r) * u,
        a.g + (b.g - a.g) * u,
        a.b + (b.b - a.b) * u,
      ];
    }
  }
  const last = stops[stops.length - 1];
  return [last.r, last.g, last.b];
}

function buildSkyPlane(stops, glowRgb, glowStrength) {
  const geo = new THREE.PlaneGeometry(420, 240, 28, 36);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i) + 32; // plane will sit at y = 32, z = -44
    const t = Math.max(0, Math.min(1, (vy + 12) / 48));
    const [r0, g0, b0] = lerpRgb(stops, t);
    const radial = Math.exp(-((vx / 70) ** 2) - (((vy + 4) / 18) ** 2)) * glowStrength;
    const r = Math.min(1, r0 + glowRgb[0] * radial);
    const g = Math.min(1, g0 + glowRgb[1] * radial);
    const b = Math.min(1, b0 + glowRgb[2] * radial);
    c.setRGB(r, g, b, THREE.SRGBColorSpace);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, depthWrite: false }),
  );
  mesh.position.set(0, 32, -44);
  mesh.renderOrder = -10;
  return mesh;
}

function buildSilhouettes() {
  const group = new THREE.Group();
  const silMat = new THREE.MeshStandardMaterial({ color: 0x131020, roughness: 0.95, metalness: 0.15 });
  const midMat = new THREE.MeshStandardMaterial({ color: 0x201a36, roughness: 0.9, metalness: 0.2 });
  const trimMat = new THREE.MeshBasicMaterial({ color: 0xff7b24, fog: false });
  const winMat = new THREE.MeshBasicMaterial({ color: 0xffa638, fog: false });

  const addBlock = (x, y, z, w, h, d = 1.2, rotZ = 0, mat = silMat) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.rotation.z = rotZ;
    group.add(m);
    return m;
  };
  const addCyl = (x, y, z, r, h, mat = midMat, rotX = 0) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 14), mat);
    m.position.set(x, y, z);
    m.rotation.x = rotX;
    group.add(m);
    return m;
  };

  // Left foundry smelter complex & twin smokestacks (leaves central x=-8..8 valley open for sunset glow).
  addBlock(-24, 1.5, -19, 24, 8, 2);
  addBlock(-14, 3.2, -18.5, 9, 9.5, 2);
  addBlock(-17.8, 7.5, -19, 1.5, 16, 1.5);
  addBlock(-13.4, 6.2, -19, 1.3, 13.5, 1.3);
  addBlock(-17.8, 15.7, -18.8, 0.45, 0.35, 0.5, 0, trimMat);
  addBlock(-13.4, 13.1, -18.8, 0.4, 0.3, 0.5, 0, trimMat);
  // Warm furnace slit windows on distant left smelter.
  for (let i = 0; i < 3; i++) {
    addBlock(-15.8 + i * 1.4, 4.4, -17.4, 0.65, 1.5, 0.1, 0, winMat);
  }

  // Right foundry hall, silo & angled lattice jib crane sweeping into upper-right sky.
  addBlock(23, 1.4, -19, 24, 7.5, 2);
  addBlock(13.5, 2.6, -18.5, 7.5, 8.8, 2);
  // Crane mast + angled boom + counterweight + hanging hook block.
  addBlock(15.2, 6.8, -18, 1.1, 17.5, 1.1);
  addBlock(9.4, 16.3, -18, 14.5, 0.55, 0.7, -0.24);
  addBlock(9.6, 17.0, -18, 13.8, 0.25, 0.4, -0.20);
  addBlock(17.4, 14.3, -18, 2.4, 1.4, 1.2);
  addBlock(3.8, 14.4, -18, 0.14, 6.2, 0.14);
  addBlock(3.8, 11.1, -18, 0.9, 0.9, 0.7);
  addBlock(15.2, 15.8, -17.3, 0.45, 0.4, 0.4, 0, trimMat);

  // High overhead foundry gantry truss framing the upper sky.
  addBlock(0, 20.5, -16.5, 88, 0.45, 0.8);
  addBlock(0, 19.2, -16.5, 88, 0.32, 0.6);
  for (let x = -36; x <= 36; x += 6) {
    addBlock(x, 19.85, -16.5, 0.22, 1.3, 0.4);
    addBlock(x + 3, 19.85, -16.5, 0.18, 3.1, 0.3, 0.98);
  }
  addBlock(-28, 9, -16.5, 1.2, 22, 1.2);
  addBlock(28, 9, -16.5, 1.2, 22, 1.2);

  // ---- Density pass (user + panels: the yard read empty at the edges) ----
  // Mid-ground yard layer at z=-7: crate stacks, barrel clusters, a scaffold and
  // a yard cart between the far silhouettes and the play plane, so the frame has
  // three depth tiers instead of two.
  addBlock(-18.5, 1.1, -7, 2.2, 2.2, 1.6, 0, midMat);
  addBlock(-18.5, 3.3, -7, 2.2, 2.2, 1.6, 0, midMat);
  addBlock(-16.1, 1.1, -7, 2.2, 2.2, 1.6, 0.12, midMat);
  addBlock(-20.9, 1.0, -7, 2.0, 2.0, 1.6, -0.08, midMat);
  addCyl(-13.6, 1.1, -7, 0.85, 2.2);
  addCyl(-11.9, 1.1, -7, 0.85, 2.2);
  addCyl(-12.75, 3.3, -7, 0.85, 2.2);
  addBlock(16.5, 3.4, -7, 0.5, 6.8, 0.5, 0, midMat);
  addBlock(19.5, 3.4, -7, 0.5, 6.8, 0.5, 0, midMat);
  addBlock(18, 6.9, -7, 4.2, 0.5, 0.6, 0, midMat);
  addBlock(18, 4.4, -7, 3.4, 0.35, 0.5, 0.5, midMat);
  addCyl(22.3, 3.5, -7, 1.6, 7, midMat);
  addBlock(-9.5, 0.9, -7, 3.6, 0.35, 1.4, 0, midMat);
  addCyl(-10.6, 0.55, -6.2, 0.55, 0.3, midMat, Math.PI / 2);
  addCyl(-8.4, 0.55, -6.2, 0.55, 0.3, midMat, Math.PI / 2);
  addBlock(-9.5, 1.35, -7, 1.4, 0.6, 1.0, 0.2, midMat);

  // Ground-edge dressing just behind the play plane (z=-2.5, |x|>=13 keeps every
  // staged lane clear): stacked crates left, barrels + a leaning spare wheel right.
  addBlock(-15.5, 1.0, -2.5, 2.0, 2.0, 1.4, 0, midMat);
  addBlock(-15.3, 2.9, -2.5, 1.7, 1.7, 1.3, 0.18, midMat);
  addBlock(-13.2, 0.8, -2.5, 1.5, 1.6, 1.2, 0, midMat);
  addCyl(14.6, 1.1, -2.5, 0.85, 2.2);
  addCyl(16.3, 1.1, -2.5, 0.85, 2.2);
  addCyl(15.45, 3.25, -2.5, 0.85, 2.1);
  addCyl(18.6, 1.05, -2.5, 1.05, 0.42, midMat, Math.PI / 2);

  // Hanging work lamps under the gantry truss + a chain hoist near centre-left.
  for (const lx of [-12, 0, 12]) {
    addBlock(lx, 18.1, -16.5, 0.07, 2.2, 0.07, 0, silMat);
    addBlock(lx, 16.9, -16.5, 0.85, 0.3, 0.5, 0, silMat);
    addBlock(lx, 16.7, -16.5, 0.6, 0.14, 0.4, 0, winMat);
  }
  addBlock(-7.5, 16.1, -8, 0.09, 6.2, 0.09, 0, midMat);
  addBlock(-7.5, 12.8, -8, 0.7, 0.8, 0.5, 0, midMat);
  addBlock(-7.5, 12.2, -8, 0.28, 0.5, 0.3, 0.6, midMat);

  // THE FORGE POUR — the dusk scene's single hero (Carbon pass): a giant
  // tilted ladle pouring a pillar of molten metal into a crucible, left of
  // the build lane. The scene's nine small glow points (slit windows, lamp
  // strips, trims) used to split focus; this one monumental pour now owns
  // the eye and carries the game's name. Backdrop only (z=-16).
  const ladle = new THREE.Mesh(
    new THREE.CylinderGeometry(3.2, 2.5, 5.2, 20),
    new THREE.MeshStandardMaterial({ color: 0x0d0a16, roughness: 0.9, metalness: 0.3 }),
  );
  ladle.position.set(-13.5, 13.8, -16);
  ladle.rotation.z = -0.65;
  group.add(ladle);
  // Support arm from the smelter block so the ladle hangs off the plant
  // instead of floating in the sky.
  addBlock(-16.8, 13.4, -16.2, 5.5, 0.7, 0.8, -0.18, silMat);
  // The mouth is an ELLIPSE (the molten surface seen at an angle) at the
  // ladle's lip, where the stream emerges — a camera-facing circle read as
  // a white coin/moon floating in the sky.
  const ladleMouth = new THREE.Mesh(
    new THREE.CircleGeometry(2.7, 24),
    new THREE.MeshBasicMaterial({ color: 0xfff4d4, fog: false }),
  );
  ladleMouth.position.set(-11.9, 15.55, -16);
  ladleMouth.scale.set(1.15, 0.48, 1);
  ladleMouth.rotation.x = -0.3;
  group.add(ladleMouth);
  const pourStream = new THREE.Mesh(
    new THREE.CylinderGeometry(0.55, 0.85, 13.5, 14),
    new THREE.MeshBasicMaterial({ color: 0xfff7df, fog: false }),
  );
  pourStream.position.set(-11.2, 7.4, -16);
  group.add(pourStream);
  const pourHalo = new THREE.Mesh(
    new THREE.CylinderGeometry(1.7, 3.0, 13.8, 14),
    new THREE.MeshBasicMaterial({ color: 0xff7b24, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
  );
  pourHalo.position.set(-11.2, 7.4, -16.2);
  group.add(pourHalo);
  const crucible = new THREE.Mesh(
    new THREE.CylinderGeometry(2.6, 1.9, 2.6, 16),
    new THREE.MeshStandardMaterial({ color: 0x0d0a16, roughness: 0.9, metalness: 0.3 }),
  );
  crucible.position.set(-11.2, 1.3, -16);
  group.add(crucible);
  const pourBloom = new THREE.Mesh(
    new THREE.SphereGeometry(5.2, 20, 14),
    new THREE.MeshBasicMaterial({ color: 0xff6a1a, transparent: true, opacity: 0.26, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
  );
  pourBloom.position.set(-11.2, 1.0, -15.6);
  pourBloom.scale.y = 0.45;
  group.add(pourBloom);

  // Smoke puffs drifting off the smokestacks (soft dark discs, staggered).
  const smokeMat = new THREE.MeshBasicMaterial({ color: 0x241c30, transparent: true, opacity: 0.38, fog: false, depthWrite: false });
  for (const [sx, sy, sr] of [[-17.8, 17.6, 1.7], [-16.9, 19.6, 2.3], [-15.6, 21.8, 3.1], [-13.4, 15.2, 1.4], [-12.6, 17.0, 2.0]]) {
    const puff = new THREE.Mesh(new THREE.CircleGeometry(sr, 22), smokeMat);
    puff.position.set(sx, sy, -18.6);
    group.add(puff);
  }

  // Ambient ember motes across the yard (deterministic LCG; renderFrame drifts
  // the whole field slowly — atmosphere, never physics).
  let es = 777001;
  const erand = () => { es = (es * 1664525 + 1013904223) >>> 0; return es / 4294967296; };
  const emberCount = 90;
  const epos = new Float32Array(emberCount * 3);
  const ecol = new Float32Array(emberCount * 3);
  const ec = new THREE.Color();
  for (let i = 0; i < emberCount; i++) {
    epos[i * 3] = (erand() - 0.5) * 68;
    epos[i * 3 + 1] = 0.5 + erand() * 16.5;
    epos[i * 3 + 2] = -6 + erand() * 5;
    ec.setHex(erand() < 0.6 ? 0xffa638 : 0xff6a1a);
    ecol[i * 3] = ec.r; ecol[i * 3 + 1] = ec.g; ecol[i * 3 + 2] = ec.b;
  }
  const egeo = new THREE.BufferGeometry();
  egeo.setAttribute('position', new THREE.BufferAttribute(epos, 3));
  egeo.setAttribute('color', new THREE.BufferAttribute(ecol, 3));
  const embers = new THREE.Points(egeo, new THREE.PointsMaterial({
    size: 1.7, sizeAttenuation: false, vertexColors: true, transparent: true, opacity: 0.75,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
  }));
  group.add(embers);
  group.userData.embers = embers;

  // Foreground framing (pack study: every strong entry fills its frame edge to
  // edge — our wide strip left dead sky at both sides). Near-camera silhouettes
  // at z +7.5, darker than everything behind them: two gantry columns, hanging
  // chains at the edges, and yard clutter in the bottom corners. They intrude
  // only at wide zooms; tight shots crop them out entirely.
  const fgMat = new THREE.MeshStandardMaterial({ color: 0x05040a, roughness: 1, metalness: 0 });
  addBlock(-20.6, 9, 7.5, 3.4, 26, 2.2, 0, fgMat);
  addBlock(20.6, 9, 7.5, 3.4, 26, 2.2, 0, fgMat);
  addBlock(-17.9, 17.5, 7.5, 0.1, 7, 0.1, 0, fgMat);
  addBlock(-17.9, 13.6, 7.5, 0.85, 0.9, 0.55, 0.15, fgMat);
  addBlock(17.9, 17.5, 7.5, 0.1, 7, 0.1, 0, fgMat);
  addBlock(17.9, 13.6, 7.5, 0.85, 0.9, 0.55, -0.15, fgMat);
  addBlock(-17.6, 1.15, 7.5, 2.5, 2.3, 1.8, 0, fgMat);
  addBlock(-17.4, 3.2, 7.5, 2.1, 1.9, 1.6, 0.22, fgMat);
  addCyl(17.4, 1.15, 7.5, 0.92, 2.3, fgMat);
  addCyl(19.2, 1.15, 7.5, 0.92, 2.3, fgMat);
  addCyl(18.3, 3.3, 7.5, 0.92, 2.25, fgMat);

  return group;
}

// ---- Themed scene sets ----------------------------------------------------
// Each mode gets a PLACE, not just a sky (user directive 29 Nov 23:16): the
// bridge is a daytime highway over a river, dominoes run across a room, the
// catapult sits in a desert, the derby wrecks in a junkyard, and the rocket
// launches from an ocean pad like the pack's Tidewright. Tower + Free Play
// keep the dusk foundry. Every set = gradient sky plane + props group; the
// theme registry in createRenderer also restyles floor/grid/strip/ruler and
// the light rig per theme.

function makeCloud(x, y, z, s, opacity = 0.92, tint = 0xffffff) {
  const g = new THREE.Group();
  const m = new THREE.MeshBasicMaterial({ color: tint, transparent: true, opacity, fog: false });
  for (const [dx, dy, r] of [[0, 0, 2.6], [-2.2, -0.4, 1.9], [2.3, -0.3, 2.1], [0.4, 0.8, 1.8]]) {
    const b = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), m);
    b.position.set(dx * s, dy * s, 0);
    b.scale.set(s, s * 0.45, s * 0.5);
    g.add(b);
  }
  g.position.set(x, y, z);
  return g;
}

function makeTree(x, z, s, trunkMat, leafMat) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.32 * s, 0.45 * s, 3.2 * s, 8), trunkMat);
  trunk.position.y = 1.6 * s;
  g.add(trunk);
  for (const [dx, dy, r] of [[0, 4.6, 2.2], [-1.4, 3.8, 1.6], [1.5, 3.9, 1.7]]) {
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(r * s, 12, 9), leafMat);
    leaf.position.set(dx * s, dy * s, 0);
    g.add(leaf);
  }
  g.position.set(x, 0, z);
  return g;
}

function buildHighwayScene() {
  const stops = [
    { t: 0.0, r: 0.98, g: 0.85, b: 0.62 },
    { t: 0.25, r: 0.62, g: 0.78, b: 0.95 },
    { t: 0.6, r: 0.36, g: 0.58, b: 0.88 },
    { t: 1.0, r: 0.20, g: 0.42, b: 0.78 },
  ];
  const sky = buildSkyPlane(stops, [0.30, 0.24, 0.10], 0.5);
  const props = new THREE.Group();
  const hillFar = new THREE.MeshStandardMaterial({ color: 0x3d6b35, roughness: 1, flatShading: true });
  const hillNear = new THREE.MeshStandardMaterial({ color: 0x4d7d3c, roughness: 1, flatShading: true });
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2c, roughness: 1 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x3f7a34, roughness: 1, flatShading: true });
  const leafMat2 = new THREE.MeshStandardMaterial({ color: 0x548c3e, roughness: 1, flatShading: true });
  for (const [x, r] of [[-30, 19], [2, 23], [32, 17]]) {
    const hill = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 12), hillFar);
    hill.position.set(x, -r * 0.72, -26);
    hill.scale.y = 0.34;
    props.add(hill);
  }
  const band = new THREE.Mesh(new THREE.BoxGeometry(150, 2.2, 2), hillNear);
  band.position.set(0, 0.4, -14);
  props.add(band);
  const treeSpots = [[-27, -9, 1.25], [-20.5, -8, 0.95], [19, -8.5, 1.15], [25.5, -9, 0.9], [31, -8, 1.3], [-31, -6, 0.8], [14.5, -6.5, 0.75]];
  treeSpots.forEach(([x, z, s], i) => props.add(makeTree(x, z, s, trunkMat, i % 2 ? leafMat2 : leafMat)));
  // The river under the span: a bright water strip laid across the floor top
  // beneath the gap, with pale foam edges.
  const river = new THREE.Mesh(
    new THREE.PlaneGeometry(21, 6.4),
    new THREE.MeshBasicMaterial({ color: 0x86c9ee, transparent: true, opacity: 0.95 }),
  );
  river.rotation.x = -Math.PI / 2;
  river.position.set(0, 0.04, -3.2);
  props.add(river);
  for (const dz of [-6.2, -0.2]) {
    const foam = new THREE.Mesh(
      new THREE.PlaneGeometry(21, 0.5),
      new THREE.MeshBasicMaterial({ color: 0xeaf7ff, transparent: true, opacity: 0.55 }),
    );
    foam.rotation.x = -Math.PI / 2;
    foam.position.set(0, 0.05, dz);
    props.add(foam);
  }
  // The waterfall behind the gap (Carbon pass): the flat river strip gave
  // the chasm no depth or danger. A glowing fall drops BEHIND the hill band
  // (z=-15, band at -14 occludes its base) so it emerges from the hills —
  // the first pass sat in front of the band as a hard white billboard.
  const fallCore = new THREE.Mesh(
    new THREE.PlaneGeometry(6, 22),
    new THREE.MeshBasicMaterial({ color: 0xdffaff, transparent: true, opacity: 0.5, fog: false }),
  );
  fallCore.position.set(0, 0, -15);
  props.add(fallCore);
  const fallInner = new THREE.Mesh(
    new THREE.PlaneGeometry(2.4, 22),
    new THREE.MeshBasicMaterial({ color: 0xf2feff, transparent: true, opacity: 0.7, fog: false }),
  );
  fallInner.position.set(0, 0, -14.9);
  props.add(fallInner);
  const fallHalo = new THREE.Mesh(
    new THREE.PlaneGeometry(11, 22.5),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
  );
  fallHalo.position.set(0, 0, -15.2);
  props.add(fallHalo);
  const fallMist = new THREE.Mesh(
    new THREE.CircleGeometry(8.5, 24),
    new THREE.MeshBasicMaterial({ color: 0xa8f5ff, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
  );
  fallMist.rotation.x = -Math.PI / 2;
  fallMist.position.set(0, 0.12, -8);
  props.add(fallMist);
  // Highway sign gantry board on the right shoulder.
  const signMat = new THREE.MeshStandardMaterial({ color: 0x1e6b34, roughness: 0.6 });
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x8a8f96, roughness: 0.5, metalness: 0.6 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 6.4, 8), poleMat);
  pole.position.set(23.5, 3.2, -6);
  props.add(pole);
  const board = new THREE.Mesh(new THREE.BoxGeometry(4.6, 2.0, 0.18), signMat);
  board.position.set(23.5, 6.2, -6);
  props.add(board);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.28, 0.2), new THREE.MeshBasicMaterial({ color: 0xf5f9e8 }));
  stripe.position.set(23.5, 6.55, -6);
  props.add(stripe);
  const sunDisc = new THREE.Mesh(new THREE.CircleGeometry(3.4, 30), new THREE.MeshBasicMaterial({ color: 0xfff6d8, fog: false }));
  sunDisc.position.set(-25, 19.5, -38);
  props.add(sunDisc);
  props.add(makeCloud(-12, 17, -34, 1.15));
  props.add(makeCloud(9, 20, -36, 1.5));
  props.add(makeCloud(26, 15.5, -33, 0.9));
  return { sky, props };
}

function buildRoomScene() {
  // The wall is its own close backdrop (not the sky plane): plaster gradient
  // via two stacked planes + wainscot, then furniture silhouettes on it.
  const sky = new THREE.Group();
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x6b4e33, roughness: 0.95 });
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(180, 85), wallMat);
  wall.position.set(0, 27, -30);
  sky.add(wall);
  const wains = new THREE.Mesh(new THREE.BoxGeometry(180, 7.5, 0.3), new THREE.MeshStandardMaterial({ color: 0x6e5136, roughness: 0.9 }));
  wains.position.set(0, 3.75, -29.7);
  sky.add(wains);
  const crown = new THREE.Mesh(new THREE.BoxGeometry(180, 1.1, 0.3), new THREE.MeshStandardMaterial({ color: 0x8a6c44, roughness: 0.9 }));
  crown.position.set(0, 24.5, -29.7);
  sky.add(crown);
  const props = new THREE.Group();
  const woodDark = new THREE.MeshStandardMaterial({ color: 0x5f4630, roughness: 0.85 });
  const woodMid = new THREE.MeshStandardMaterial({ color: 0x7a5a38, roughness: 0.85 });
  // Window with daylight panes + curtains (right wall).
  const frame = new THREE.Mesh(new THREE.BoxGeometry(10.6, 12.6, 0.4), woodDark);
  frame.position.set(19, 13, -29.4);
  props.add(frame);
  const panes = new THREE.Mesh(new THREE.PlaneGeometry(9.2, 11.2), new THREE.MeshBasicMaterial({ color: 0xb8d4ea, fog: false }));
  panes.position.set(19, 13, -29.1);
  props.add(panes);
  const mullV = new THREE.Mesh(new THREE.BoxGeometry(0.35, 11.2, 0.2), woodDark);
  mullV.position.set(19, 13, -29.0);
  props.add(mullV);
  const mullH = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.35, 0.2), woodDark);
  mullH.position.set(19, 13, -29.0);
  props.add(mullH);
  const curtainMat = new THREE.MeshStandardMaterial({ color: 0x5d2a24, roughness: 1 });
  for (const cx of [13.2, 24.8]) {
    const cur = new THREE.Mesh(new THREE.BoxGeometry(1.7, 12.6, 0.5), curtainMat);
    cur.position.set(cx, 13, -29.2);
    props.add(cur);
  }
  // Door (left wall) with knob.
  const door = new THREE.Mesh(new THREE.BoxGeometry(5.6, 11.6, 0.35), woodDark);
  door.position.set(-23, 5.8, -29.4);
  props.add(door);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), new THREE.MeshStandardMaterial({ color: 0xd8b25a, roughness: 0.35, metalness: 0.7 }));
  knob.position.set(-20.9, 5.6, -29.1);
  props.add(knob);
  // Picture frames.
  const frameMat = new THREE.MeshStandardMaterial({ color: 0xa87c2a, roughness: 0.5, metalness: 0.4 });
  const art1 = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 3.2), new THREE.MeshBasicMaterial({ color: 0x3d4a55 }));
  const fr1 = new THREE.Mesh(new THREE.BoxGeometry(5, 4, 0.3), frameMat);
  fr1.position.set(-8, 13.5, -29.4);
  art1.position.set(-8, 13.5, -29.2);
  props.add(fr1); props.add(art1);
  const art2 = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 2.1), new THREE.MeshBasicMaterial({ color: 0x6e3a30 }));
  const fr2 = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.8, 0.3), frameMat);
  fr2.position.set(-1.2, 15, -29.4);
  art2.position.set(-1.2, 15, -29.2);
  props.add(fr2); props.add(art2);
  // Bookshelf: shelf board + coloured book spines + a vase.
  const shelf = new THREE.Mesh(new THREE.BoxGeometry(9.5, 0.5, 1.1), woodMid);
  shelf.position.set(-13.5, 8.2, -29.2);
  props.add(shelf);
  // Muted archive tones + ONE amber accent spine: the rainbow book row was
  // the room's worst palette leak (Carbon pass) and fought the ivory dominoes.
  const bookCols = [0x74553a, 0x4a3b2c, 0x8a6a42, 0x5d4a33, 0x6e5136, 0xffb84d];
  bookCols.forEach((col, i) => {
    const bk = new THREE.Mesh(
      new THREE.BoxGeometry(0.85, 1.7 + (i % 3) * 0.35, 0.8),
      new THREE.MeshStandardMaterial({ color: col, roughness: 0.9 }),
    );
    bk.position.set(-17.2 + i * 1.25, 9.3 + ((i % 3) * 0.35) / 2, -29.2);
    props.add(bk);
  });
  const vase = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.6, 1.5, 10), new THREE.MeshStandardMaterial({ color: 0x8a6a42, roughness: 0.4 }));
  vase.position.set(-9.6, 9.2, -29.2);
  props.add(vase);
  // Pendant lamp over the lane: cord, shade, warm glow disc.
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 5, 6), woodDark);
  cord.position.set(0, 23.5, -12);
  props.add(cord);
  const shade = new THREE.Mesh(new THREE.ConeGeometry(1.7, 1.5, 18, 1, true), new THREE.MeshStandardMaterial({ color: 0x1f1a14, roughness: 0.5, metalness: 0.3, side: THREE.DoubleSide }));
  shade.position.set(0, 20.6, -12);
  props.add(shade);
  const glow = new THREE.Mesh(new THREE.CircleGeometry(1.05, 18), new THREE.MeshBasicMaterial({ color: 0xffd9a0, fog: false }));
  glow.position.set(0, 19.9, -12);
  props.add(glow);
  // Corner plant + a rug laid in front of the lane.
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.6, 1.3, 10), new THREE.MeshStandardMaterial({ color: 0xa85a32, roughness: 0.9 }));
  pot.position.set(27.5, 0.65, -8);
  props.add(pot);
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x2c4a26, roughness: 1 });
  for (const [dx, dy, r] of [[0, 2.4, 1.1], [-0.8, 1.9, 0.8], [0.8, 2.0, 0.85]]) {
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), leafMat);
    leaf.position.set(27.5 + dx, dy, -8);
    props.add(leaf);
  }
  const rug = new THREE.Mesh(
    new THREE.PlaneGeometry(17, 4.6),
    new THREE.MeshStandardMaterial({ color: 0x6e2f30, roughness: 1 }),
  );
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(-6, 0.03, 3.6);
  props.add(rug);
  return { sky, props };
}

function buildDesertScene() {
  // Copper-obsidian dusk (Carbon pass): the old pale blue-noon sky washed
  // the whole scene out and the boulder's arc vanished against it. A dark
  // plum top + amber horizon makes the flight path read, and the low giant
  // sun is the scene's single hero — the boulder crosses it mid-flight.
  const stops = [
    { t: 0.0, r: 0.96, g: 0.48, b: 0.18 },
    { t: 0.3, r: 0.72, g: 0.30, b: 0.16 },
    { t: 0.65, r: 0.40, g: 0.15, b: 0.18 },
    { t: 1.0, r: 0.09, g: 0.06, b: 0.13 },
  ];
  const sky = buildSkyPlane(stops, [1.0, 0.62, 0.22], 0.72);
  const props = new THREE.Group();
  const sunDisc = new THREE.Mesh(new THREE.CircleGeometry(8.5, 36), new THREE.MeshBasicMaterial({ color: 0xfff2c6, fog: false }));
  sunDisc.position.set(16, 7.0, -38);
  props.add(sunDisc);
  const sunHalo = new THREE.Mesh(new THREE.CircleGeometry(15, 36), new THREE.MeshBasicMaterial({
    color: 0xff9a3c, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, fog: false, depthWrite: false,
  }));
  sunHalo.position.set(16, 7.0, -38.1);
  props.add(sunHalo);
  const duneFar = new THREE.MeshStandardMaterial({ color: 0x6a3423, roughness: 1 });
  const duneMid = new THREE.MeshStandardMaterial({ color: 0x7d4028, roughness: 1 });
  for (const [x, r, mat, z] of [[-20, 19, duneFar, -23], [15, 23, duneFar, -24], [-27, 12, duneMid, -11], [27, 13, duneMid, -11]]) {
    const dune = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 12), mat);
    dune.position.set(x, -r * 0.8, z);
    dune.scale.y = 0.17;
    props.add(dune);
  }
  const rockMats = [0x3a2020, 0x2e1a1c].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 1 }));
  const rockSpots = [[-16, -5, 1.6], [-14.2, -4.6, 1.0], [17, -4.5, 1.9], [19.2, -5.2, 1.1], [24.5, -7, 2.3], [-24, -8, 2.0], [12.8, -3.8, 0.8]];
  rockSpots.forEach(([x, z, s], i) => {
    const rock = new THREE.Mesh(new THREE.SphereGeometry(s, 10, 8), rockMats[i % 2]);
    rock.position.set(x, s * 0.35, z);
    rock.scale.y = 0.62;
    rock.rotation.y = i * 1.3;
    props.add(rock);
  });
  const cactusMat = new THREE.MeshStandardMaterial({ color: 0x1e2b16, roughness: 0.9 });
  const makeCactus = (x, z, s) => {
    const g = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.42 * s, 0.5 * s, 3.6 * s, 10), cactusMat);
    trunk.position.y = 1.8 * s;
    g.add(trunk);
    const armL = new THREE.Mesh(new THREE.CylinderGeometry(0.26 * s, 0.26 * s, 1.5 * s, 8), cactusMat);
    armL.rotation.z = Math.PI / 2;
    armL.position.set(-0.85 * s, 2.2 * s, 0);
    g.add(armL);
    const armL2 = new THREE.Mesh(new THREE.CylinderGeometry(0.26 * s, 0.26 * s, 1.3 * s, 8), cactusMat);
    armL2.position.set(-1.55 * s, 2.8 * s, 0);
    g.add(armL2);
    const armR = new THREE.Mesh(new THREE.CylinderGeometry(0.24 * s, 0.24 * s, 1.1 * s, 8), cactusMat);
    armR.rotation.z = Math.PI / 2;
    armR.position.set(0.75 * s, 1.6 * s, 0);
    g.add(armR);
    const armR2 = new THREE.Mesh(new THREE.CylinderGeometry(0.24 * s, 0.24 * s, 1.0 * s, 8), cactusMat);
    armR2.position.set(1.3 * s, 2.05 * s, 0);
    g.add(armR2);
    g.position.set(x, 0, z);
    return g;
  };
  props.add(makeCactus(-20.5, -6.5, 1.2));
  props.add(makeCactus(21.5, -7, 0.95));
  props.add(makeCactus(27.5, -5, 0.7));
  const scrubMat = new THREE.MeshStandardMaterial({ color: 0x2a2018, roughness: 1 });
  for (const [x, z] of [[-27, -4], [-9, -3.4], [7, -4.2], [14, -3.6], [29, -3.8], [-4, -5.5], [24, -4.4]]) {
    const scrub = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.9, 8), scrubMat);
    scrub.position.set(x, 0.4, z);
    props.add(scrub);
  }
  props.add(makeCloud(-14, 18, -35, 1.0, 0.35, 0x2a1420));
  props.add(makeCloud(4, 21, -36, 1.3, 0.3, 0x2a1420));
  return { sky, props };
}

function buildJunkScene() {
  const stops = [
    { t: 0.0, r: 0.98, g: 0.55, b: 0.22 },
    { t: 0.3, r: 0.72, g: 0.30, b: 0.28 },
    { t: 0.65, r: 0.30, g: 0.16, b: 0.32 },
    { t: 1.0, r: 0.10, g: 0.07, b: 0.20 },
  ];
  const sky = buildSkyPlane(stops, [0.38, 0.20, 0.05], 0.6);
  const props = new THREE.Group();
  const rust = new THREE.MeshStandardMaterial({ color: 0x7a4a30, roughness: 0.95 });
  const tyreMat = new THREE.MeshStandardMaterial({ color: 0x1c1c22, roughness: 1 });
  const metal = new THREE.MeshStandardMaterial({ color: 0x5a5f6e, roughness: 0.6, metalness: 0.5 });
  // Chain-link fence line: posts + two rails across the back.
  for (let x = -33; x <= 33; x += 6) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 5.2, 0.18), metal);
    post.position.set(x, 2.6, -14);
    props.add(post);
  }
  for (const ry of [4.9, 2.5]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(68, 0.13, 0.1), metal);
    rail.position.set(0, ry, -14);
    props.add(rail);
  }
  // Tire stacks.
  const tireGeo = new THREE.TorusGeometry(0.95, 0.34, 10, 20);
  const stackTires = (x, z, n) => {
    for (let i = 0; i < n; i++) {
      const t = new THREE.Mesh(tireGeo, tyreMat);
      t.rotation.x = Math.PI / 2;
      t.position.set(x, 0.36 + i * 0.68, z);
      props.add(t);
    }
  };
  stackTires(-19, -6, 4);
  stackTires(23, -6.5, 3);
  stackTires(-21.5, -5.2, 2);
  // Crushed cars: body + cabin, one stacked and tilted.
  const carCols = [0x8a4a3a, 0x3f6076, 0x6a6a55];
  const makeCar = (x, z, col, y = 0, rot = 0) => {
    const mat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.8, metalness: 0.25 });
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(4.6, 1.05, 2), mat);
    body.position.y = 0.75;
    g.add(body);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.75, 1.8), mat);
    cabin.position.set(-0.3, 1.6, 0);
    g.add(cabin);
    g.position.set(x, y, z);
    g.rotation.z = rot;
    return g;
  };
  props.add(makeCar(-12.5, -7, carCols[0]));
  props.add(makeCar(-12.8, -7, carCols[2], 1.85, 0.1));
  props.add(makeCar(16.5, -7.5, carCols[1], 0, -0.05));
  // Magnet crane: mast, jib, cable, magnet + hanging crushed cube.
  const mast = new THREE.Mesh(new THREE.BoxGeometry(1, 15, 1), rust);
  mast.position.set(26, 7.5, -12);
  props.add(mast);
  const jib = new THREE.Mesh(new THREE.BoxGeometry(13, 0.8, 0.8), rust);
  jib.position.set(20.5, 14.4, -12);
  jib.rotation.z = -0.16;
  props.add(jib);
  const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 5, 6), metal);
  cable.position.set(15.6, 11.2, -12);
  props.add(cable);
  const magnet = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 0.5, 14), tyreMat);
  magnet.position.set(15.6, 8.5, -12);
  props.add(magnet);
  // The magnet GLOWS cyan — the junkyard's one electric accent (KINETIQ
  // discipline): coil ring + a soft field disc under the magnet face.
  const magRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.22, 0.1, 8, 28),
    new THREE.MeshBasicMaterial({ color: 0x00f0ff, fog: false }),
  );
  magRing.rotation.x = Math.PI / 2;
  magRing.position.set(15.6, 8.42, -12);
  props.add(magRing);
  const magField = new THREE.Mesh(
    new THREE.CircleGeometry(1.6, 24),
    new THREE.MeshBasicMaterial({ color: 0x38f2ff, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
  );
  magField.rotation.x = Math.PI / 2;
  magField.position.set(15.6, 8.2, -12);
  props.add(magField);
  const hangCube = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.4, 1.5), new THREE.MeshStandardMaterial({ color: carCols[1], roughness: 0.85 }));
  hangCube.position.set(15.6, 7.4, -12);
  hangCube.rotation.z = 0.2;
  props.add(hangCube);
  // Floodlight towers with warm glow cones.
  const makeFlood = (x, z, tilt) => {
    const g = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 11, 8), metal);
    pole.position.y = 5.5;
    g.add(pole);
    const head = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.95, 0.4), tyreMat);
    head.position.y = 11.1;
    g.add(head);
    const lens = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.75), new THREE.MeshBasicMaterial({ color: 0xffe2a8, fog: false }));
    lens.position.set(0, 11.1, 0.25);
    g.add(lens);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(3.0, 8.5, 18, 1, true), new THREE.MeshBasicMaterial({
      color: 0xffc37a, transparent: true, opacity: 0.09, blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide, depthWrite: false, fog: false,
    }));
    cone.position.set(tilt * 2.2, 7.2, 0.8);
    cone.rotation.z = tilt;
    g.add(cone);
    g.position.set(x, 0, z);
    return g;
  };
  props.add(makeFlood(-27, -10, 0.5));
  props.add(makeFlood(7, -11, -0.45));
  // Barrels, one tipped.
  const barrelMat = new THREE.MeshStandardMaterial({ color: 0x9a6a24, roughness: 0.8 });
  for (const [x, z] of [[-24, -5], [-22.6, -4.6], [-23.4, -6.2]]) {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 2.2, 12), barrelMat);
    b.position.set(x, 1.1, z);
    props.add(b);
  }
  const tipped = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 2.2, 12), barrelMat);
  tipped.rotation.z = Math.PI / 2;
  tipped.position.set(-20.2, 0.85, -4.4);
  props.add(tipped);
  // Pennant string between two poles.
  // Pennant string: amber/ivory only (the 7-colour rainbow row was the
  // junkyard's worst palette leak — Carbon pass).
  const flagCols = [0xf5a623, 0xf5e9d0, 0xf5a623, 0xf5e9d0, 0xf5a623, 0xf5e9d0, 0xf5a623];
  flagCols.forEach((col, i) => {
    const t = i / (flagCols.length - 1);
    const flag = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.55, 0.06), new THREE.MeshBasicMaterial({ color: col }));
    flag.position.set(-9 + t * 18, 9.6 - Math.sin(t * Math.PI) * 1.1, -12);
    props.add(flag);
  });
  for (const px of [-9.6, 9.6]) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 10, 6), metal);
    p.position.set(px, 5, -12);
    props.add(p);
  }
  return { sky, props };
}

function buildCoastScene() {
  const stops = [
    { t: 0.0, r: 0.85, g: 0.68, b: 0.48 },
    { t: 0.28, r: 0.55, g: 0.72, b: 0.72 },
    { t: 0.6, r: 0.16, g: 0.45, b: 0.55 },
    { t: 1.0, r: 0.05, g: 0.22, b: 0.34 },
  ];
  const sky = buildSkyPlane(stops, [0.34, 0.24, 0.08], 0.55);
  const props = new THREE.Group();
  // Low sun over the water (right) + halo.
  const sunDisc = new THREE.Mesh(new THREE.CircleGeometry(3.6, 30), new THREE.MeshBasicMaterial({ color: 0xffdf9e, fog: false }));
  sunDisc.position.set(21, 6.5, -38);
  props.add(sunDisc);
  const sunHalo = new THREE.Mesh(new THREE.CircleGeometry(6.8, 30), new THREE.MeshBasicMaterial({
    color: 0xffc37a, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, fog: false, depthWrite: false,
  }));
  sunHalo.position.set(21, 6.5, -38.1);
  props.add(sunHalo);
  // Distant island with a palm (left). Island tops must break the waterline
  // (sphere centre y + r*scaleY > 0) or the palm floats on open sea.
  const islandMat = new THREE.MeshStandardMaterial({ color: 0x14424e, roughness: 1, flatShading: true });
  for (const [x, r, z] of [[-25, 9.5, -21], [-31.5, 5, -19]]) {
    const isl = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 10), islandMat);
    isl.position.set(x, -r * 0.15, z);
    isl.scale.y = 0.24;
    props.add(isl);
  }
  const palmTrunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 3.6, 8), new THREE.MeshStandardMaterial({ color: 0x5f4630, roughness: 1 }));
  palmTrunk.position.set(-24.2, 2.6, -20);
  palmTrunk.rotation.z = 0.28;
  props.add(palmTrunk);
  const frondMat = new THREE.MeshStandardMaterial({ color: 0x14503c, roughness: 1 });
  for (let i = 0; i < 5; i++) {
    const frond = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.16, 0.5), frondMat);
    const a = -0.5 + i * 0.38;
    frond.position.set(-23.7 + Math.sin(a) * 1.1, 4.6 - Math.abs(a) * 0.5, -20);
    frond.rotation.z = a + 0.5;
    props.add(frond);
  }
  // The Tidewright wave: a big curling torus arc on the right + foam crest.
  const wave = new THREE.Mesh(
    new THREE.TorusGeometry(6.5, 2.0, 12, 26, 2.4),
    new THREE.MeshStandardMaterial({ color: 0x1d7a94, roughness: 0.55, flatShading: true }),
  );
  wave.position.set(27.5, 2.2, -9);
  wave.rotation.z = -0.5;
  wave.rotation.y = 0.25;
  props.add(wave);
  const foamMat = new THREE.MeshBasicMaterial({ color: 0xeafcff, transparent: true, opacity: 0.85, fog: false });
  for (const [dx, dy, r] of [[-3.4, 5.6, 0.8], [-1.4, 6.9, 1.0], [0.9, 7.3, 0.85], [3.2, 6.8, 0.7], [5.2, 5.5, 0.6]]) {
    const foam = new THREE.Mesh(new THREE.CircleGeometry(r, 12), foamMat);
    foam.position.set(27.5 + dx, 2.2 + dy, -8.2);
    props.add(foam);
  }
  // Foam flecks scattered on the water surface.
  const fleckMat = new THREE.MeshBasicMaterial({ color: 0xbfeaf5, transparent: true, opacity: 0.4 });
  for (const [x, z, r] of [[-18, -3, 0.8], [-7, -5.5, 0.6], [4, -3.4, 0.9], [13, -6, 0.7], [20, -3, 0.55], [-24, -6.5, 0.7], [9, -7.5, 0.5]]) {
    const fleck = new THREE.Mesh(new THREE.CircleGeometry(r, 10), fleckMat);
    fleck.rotation.x = -Math.PI / 2;
    fleck.position.set(x, 0.05, z);
    props.add(fleck);
  }
  // Pier posts under the pad + a buoy.
  const postMat = new THREE.MeshStandardMaterial({ color: 0x4a3626, roughness: 1 });
  for (let x = -7; x <= 7; x += 3.5) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 3.4, 8), postMat);
    post.position.set(x, -1.2, -4.5);
    props.add(post);
  }
  const buoy = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.7, 1.1, 10), new THREE.MeshStandardMaterial({ color: 0xff7a1a, roughness: 0.6 }));
  buoy.position.set(-14, 0.35, -3);
  props.add(buoy);
  const buoyTip = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  buoyTip.position.set(-14, 1.1, -3);
  props.add(buoyTip);
  props.add(makeCloud(-16, 15, -34, 1.1, 0.8));
  props.add(makeCloud(6, 18.5, -36, 1.4, 0.75));
  props.add(makeCloud(24, 13, -33, 0.85, 0.8));
  return { sky, props };
}

export function createRenderer(canvas) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  } catch {
    throw new Error('WebGL unavailable');
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // ACES filmic tone mapping: without it the renderer clips saturated colours
  // to harsh primaries (the "raw 3D" look the playtest flagged). ACES rolls
  // highlights off like film, which is half of the flat-illustration feel of
  // the pack references (Tidewright) — the other half is the gentler rig below.
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x120e24);
  scene.fog = new THREE.Fog(0x281832, 48, 118);

  // Dusk-foundry gradient sky + space/moon sky group.
  const duskStops = [
    { t: 0.0, r: 0.96, g: 0.50, b: 0.16 },
    { t: 0.22, r: 0.82, g: 0.27, b: 0.24 },
    { t: 0.46, r: 0.42, g: 0.14, b: 0.34 },
    { t: 0.74, r: 0.13, g: 0.10, b: 0.26 },
    { t: 1.0, r: 0.05, g: 0.06, b: 0.15 },
  ];
  const duskSky = buildSkyPlane(duskStops, [0.35, 0.24, 0.06], 0.65);
  scene.add(duskSky);
  const silhouettes = buildSilhouettes();
  scene.add(silhouettes);
  // Themed places per mode (see the builders above): each adds its sky +
  // props to the scene; the registry below toggles them and restyles the
  // floor, grid, hazard strip, ruler and light rig to match.
  const highwayScene = buildHighwayScene();
  const roomScene = buildRoomScene();
  const desertScene = buildDesertScene();
  const junkScene = buildJunkScene();
  const coastScene = buildCoastScene();
  for (const s of [highwayScene, roomScene, desertScene, junkScene, coastScene]) {
    scene.add(s.sky);
    scene.add(s.props);
  }
  const themes = {
    dusk: { sky: duskSky, props: silhouettes, bg: 0x120e24, fog: 0x281832, sun: 0xffe1b5, hearth: 0xff7828, floor: 0x2b2938, grid: true, strip: true, ruler: true },
    highway: { ...highwayScene, bg: 0x87b5dd, fog: 0xa8c8e8, sun: 0xfff2d8, hearth: 0xffd9a0, floor: 0x46683c, grid: false, strip: false, ruler: true },
    room: { ...roomScene, bg: 0x2a1f16, fog: 0x3a2a1c, sun: 0xffd9a8, hearth: 0xff9a3c, floor: 0x77572f, grid: false, strip: false, ruler: false },
    desert: { ...desertScene, bg: 0xd8b878, fog: 0xe6cf9a, sun: 0xfff3da, hearth: 0xffc37a, floor: 0x8a5a30, grid: false, strip: false, ruler: true },
    junk: { ...junkScene, bg: 0x1a0f1e, fog: 0x33202c, sun: 0xffc9a0, hearth: 0xff8a3c, floor: 0x4a382c, grid: false, strip: true, ruler: true },
    coast: { ...coastScene, bg: 0x0b3542, fog: 0x155263, sun: 0xffe3b0, hearth: 0x2fa8c8, floor: 0x0e5a74, grid: false, strip: false, ruler: true },
  };
  for (const [name, t] of Object.entries(themes)) {
    const on = name === 'dusk';
    if (t.sky) t.sky.visible = on;
    if (t.props) t.props.visible = on;
  }

  // Warm key + cool cyan rim + warm horizon bounce + pre-allocated blast light.
  // Rebalanced for the rebuild: the old 2.55 sun blew out every top face to
  // white-orange; a hemisphere-dominant rig (1.15 hemi / 1.55 sun / 0.75 rim)
  // keeps shapes readable as flat colour masses instead of lit 3D objects.
  const hemi = new THREE.HemisphereLight(0xffd6a6, 0x24284a, 1.15);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe1b5, 1.55);
  sun.position.set(20, 34, 25);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -40;
  sun.shadow.camera.right = 40;
  sun.shadow.camera.top = 40;
  sun.shadow.camera.bottom = -20;
  sun.shadow.camera.far = 120;
  scene.add(sun);

  const rim = new THREE.DirectionalLight(0x52ccff, 0.75);
  rim.position.set(-26, 22, -14);
  scene.add(rim);

  const hearth = new THREE.DirectionalLight(0xff7828, 0.55);
  hearth.position.set(0, 3, -18);
  scene.add(hearth);

  const blastLight = new THREE.PointLight(0xff8a24, 0, 32, 1.4);
  blastLight.position.set(0, 8, 3.5);
  scene.add(blastLight);

  // Foundry floor: higher-contrast forged-steel slab, crisp deck grid, glowing amber hazard strip.
  const floor = new THREE.Mesh(
    new THREE.BoxGeometry(WORLD_W + 28, 1.2, 26),
    new THREE.MeshStandardMaterial({ color: 0x2b2938, roughness: 0.92, metalness: 0.08 }),
  );
  floor.position.set(0, -0.6, -2);
  floor.receiveShadow = true;
  floor.userData.flatSingle = true; // theme code restyles floor.material.color
  scene.add(floor);

  const floorGrid = new THREE.GridHelper(WORLD_W + 26, 28, 0x635b78, 0x3b364c);
  floorGrid.position.set(0, 0.02, -2);
  floorGrid.material.transparent = true;
  floorGrid.material.opacity = 0.48;
  scene.add(floorGrid);

  const strip = new THREE.Mesh(
    new THREE.BoxGeometry(WORLD_W + 28, 0.12, 0.55),
    new THREE.MeshStandardMaterial({ color: 0xffb424, roughness: 0.35, emissive: 0xb85e00 }),
  );
  strip.position.set(0, 0.06, 10.2);
  scene.add(strip);

  // Height ruler stanchion & glowing amber ticks on the left (grouped so
  // themes that make no sense with it — the room — can hide it whole).
  const rulerGroup = new THREE.Group();
  const rulerPost = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 25, 0.28),
    new THREE.MeshStandardMaterial({ color: 0x4b5268, roughness: 0.5, metalness: 0.6 }),
  );
  rulerPost.position.set(-WORLD_W / 2 - 3.1, 12.5, 0);
  rulerGroup.add(rulerPost);

  const rulerMat = new THREE.MeshStandardMaterial({ color: 0xffb020, roughness: 0.45, emissive: 0x552a00 });
  for (let h = 4; h <= 24; h += 4) {
    const tick = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.2, 0.32), rulerMat);
    tick.position.set(-WORLD_W / 2 - 2.5, h, 0);
    rulerGroup.add(tick);
  }
  scene.add(rulerGroup);

  // Flat-illustration pass: convert every lit surface in the static scene
  // (themed props, silhouettes, floor, strip, ruler) to unlit flat colour.
  // Body meshes are converted at creation in renderFrame.
  flattenObject(scene);

  const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 300);
  const view = {
    renderer, scene, camera, meshes: new Map(), jointLines: new Map(),
    particles: [], flashes: [], shake: 0, zoom: 1, panX: 0, panY: 0, pulse: 0,
    baseZ: 40, themes, floor, floorGrid, strip, rulerGroup, sun, rim, hearth, blastLight, blastFlash: 0,
    silhouettes,
    embers: silhouettes.userData.embers || null,
    _skyMode: 'dusk', _seenBodies: new Set(), _seenJoints: new Set(),
  };
  view.fitCamera = () => fitCamera(view);
  fitCamera(view);
  return view;
}

function computeBaseZ(view) {
  const vFov = (view.camera.fov * Math.PI) / 180;
  const tanH = Math.max(0.2, Math.tan(vFov / 2) * view.camera.aspect);
  const fitDist = Math.max(30, ((WORLD_W / 2 + 4) / tanH) * 0.96);
  return Math.max(12, fitDist / Math.max(0.25, view.zoom));
}

export function fitCamera(view) {
  const canvas = view.renderer.domElement;
  const w = canvas.clientWidth || 1280;
  const h = canvas.clientHeight || 480;
  view.renderer.setSize(w, h, false);
  view.camera.aspect = w / h;
  view.baseZ = computeBaseZ(view);
  view.camera.position.set(view.panX, 13 + view.panY, view.baseZ);
  view.camera.lookAt(view.panX, 11 + view.panY, 0);
  view.camera.updateProjectionMatrix();
}

function materialFor(body) {
  const mat = MATERIALS[body.material] || MATERIALS.wood;
  const color = body.color ?? mat.color;
  const rough = body.material === 'glass' ? 0.12
    : body.material === 'steel' ? 0.42
    : body.material === 'ice' ? 0.18
    : body.material === 'balloon' ? 0.28
    : 0.85;
  const metal = body.material === 'steel' ? 0.35 : body.material === 'boulder' ? 0.15 : 0.04;
  const emissive = body.material === 'tnt' ? 0x551000
    : body.material === 'glass' ? 0x0a3848
    : body.material === 'ice' ? 0x102838
    : body.material === 'balloon' ? 0x36081a
    : 0x000000;
  return new THREE.MeshStandardMaterial({
    color,
    roughness: rough,
    metalness: metal,
    transparent: body.material === 'glass',
    opacity: body.material === 'glass' ? 0.78 : 1,
    emissive,
  });
}

// The rocket is five pin-jointed box bodies (core, nose, two tanks, two fins);
// rendered as generic steel boxes it read as a black tripod doll in playtests.
// Give each body its real rocket part: white hull + porthole + nozzle for the
// core, a cone for the nose, orange cylinders for the tanks, red fins.
function rocketMeshFor(body) {
  const white = new THREE.MeshStandardMaterial({ color: 0xe9edf4, roughness: 0.35, metalness: 0.3 });
  const orange = new THREE.MeshStandardMaterial({ color: 0xe8722a, roughness: 0.5, metalness: 0.2 });
  if (body.userData && body.userData.thruster) {
    const g = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.72, body.h, 18), white);
    g.add(hull);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.55, 18), orange);
    band.position.y = -1.15;
    g.add(band);
    const port = new THREE.Mesh(new THREE.CircleGeometry(0.27, 16), new THREE.MeshBasicMaterial({ color: 0x62f2ff }));
    port.position.set(0, 0.72, 0.7);
    g.add(port);
    const nozzle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.3, 0.52, 0.65, 14),
      new THREE.MeshStandardMaterial({ color: 0x3a3f47, roughness: 0.5, metalness: 0.6 }),
    );
    nozzle.position.y = -body.h / 2 - 0.28;
    g.add(nozzle);
    return g;
  }
  if (Math.abs(body.angle) > 0.7) {
    // Nose body (a diamond-rotated box): a cone counter-rotated so it points up.
    const g = new THREE.Group();
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.72, 1.5, 18),
      new THREE.MeshStandardMaterial({ color: 0xd84f26, roughness: 0.45, metalness: 0.2 }));
    cone.rotation.z = Math.PI / 4;
    cone.position.y = 0.1;
    g.add(cone);
    return g;
  }
  if (body.h > 2) {
    const g = new THREE.Group();
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.37, 0.37, body.h, 14), orange);
    g.add(tank);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.37, 12, 8), orange);
    cap.position.y = body.h / 2;
    g.add(cap);
    return g;
  }
  return new THREE.Mesh(new THREE.BoxGeometry(body.w, body.h, 0.55),
    new THREE.MeshStandardMaterial({ color: 0xc23b22, roughness: 0.55, metalness: 0.2 }));
}

function meshFor(body) {
  let mesh;
  if (body.shape === 'circle') {
    if (body.material === 'balloon' || body.material === 'boulder') {
      mesh = new THREE.Mesh(sphGeo(body.r), materialFor(body));
      if (body.material === 'boulder' && body.r >= 1.8) {
        const band = new THREE.Mesh(
          new THREE.TorusGeometry(body.r * 0.98, 0.12, 8, 24),
          new THREE.MeshStandardMaterial({ color: 0xd0dce8, roughness: 0.35, metalness: 0.75 }),
        );
        mesh.add(band);
      }
    } else {
      mesh = new THREE.Mesh(cylGeo(body.r), materialFor(body));
    }
    if (body.group === 'bell') {
      // The domino bell must read as a BELL: brass, not a brown wood barrel
      // (the jury sim called it "a big brown cylinder"). Brass dome + knob.
      // Low metalness + a warm emissive: with no env map, high metalness
      // renders near-black indoors — the first brass pass came out bronze-dark.
      mesh.material = new THREE.MeshStandardMaterial({ color: 0xe0aa3e, roughness: 0.38, metalness: 0.3, emissive: 0x3a2400 });
      const knobGeo = new THREE.SphereGeometry(body.r * 0.22, 10, 8);
      const knob = new THREE.Mesh(knobGeo, mesh.material);
      knob.position.y = body.r * 0.95;
      mesh.add(knob);
    }
    if (body.motor) {
      // A driven wheel must read as a TYRE: near-black rubber with a bright
      // hub and spoke. It used to render in the raw rubber material colour
      // (purple 0x6a5a8c) — a plain purple disc, the "roda muter kesamping"
      // eyesore from the user's playtest.
      mesh.material = new THREE.MeshStandardMaterial({ color: 0x23242a, roughness: 0.92, metalness: 0.05 });
      const hubMat = new THREE.MeshStandardMaterial({ color: 0xe6eef8, roughness: 0.32, metalness: 0.7 });
      const hubGeo = new THREE.CylinderGeometry(body.r * 0.38, body.r * 0.38, DEPTH + 0.7, 14);
      hubGeo.rotateX(Math.PI / 2);
      const hub = new THREE.Mesh(hubGeo, hubMat);
      mesh.add(hub);
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(body.r * 1.72, body.r * 0.22, 0.22), hubMat);
      spoke.position.z = DEPTH / 2 + 0.36;
      mesh.add(spoke);
    }
  } else if (body.group === 'rocket') {
    mesh = rocketMeshFor(body);
  } else {
    mesh = new THREE.Mesh(boxGeo(body.w, body.h), materialFor(body));
    if (body.material === 'tnt') {
      // Saturated TNT red: the raw material colour washed out to pale pink
      // under the room lights (the jury read it as a gift box, not TNT).
      mesh.material = new THREE.MeshStandardMaterial({ color: 0xd92313, roughness: 0.55, metalness: 0.02 });
      const band = new THREE.Mesh(
        new THREE.BoxGeometry(body.w + 0.03, body.h * 0.32, DEPTH + 0.03),
        new THREE.MeshStandardMaterial({ color: 0xfff6e5, roughness: 0.5, emissive: 0x221400 }),
      );
      mesh.add(band);
    } else if (body.group === 'domino' && body.h > 2) {
      // Dominoes read as dominoes: ivory slab + dark centre line. They used
      // to render as plain orange wood beams — the chain looked like falling
      // planks, not a domino run.
      mesh.material = new THREE.MeshStandardMaterial({ color: 0xf2ede2, roughness: 0.5, metalness: 0.02 });
      const line = new THREE.Mesh(
        new THREE.BoxGeometry(body.w + 0.04, 0.14, DEPTH + 0.04),
        new THREE.MeshStandardMaterial({ color: 0x2b2b33, roughness: 0.6 }),
      );
      mesh.add(line);
      const pip = new THREE.Mesh(
        new THREE.CylinderGeometry(0.13, 0.13, DEPTH + 0.05, 10),
        new THREE.MeshStandardMaterial({ color: 0x2b2b33, roughness: 0.6 }),
      );
      pip.geometry.rotateX(Math.PI / 2);
      pip.position.y = body.h * 0.26;
      mesh.add(pip);
    } else if (body.group === 'vehicle' || body.group === 'truck') {
      // Vehicle dressing: painted chassis (the raw wood/steel slab read as a
      // crate, not a vehicle), cab at the FRONT (+x = direction of travel),
      // cyan windshield, warm headlight + beam cone, red taillight. The truck
      // also gets a wooden cargo bed at the rear.
      const isTruck = body.group === 'truck';
      mesh.material = new THREE.MeshStandardMaterial({
        color: isTruck ? 0x2e3138 : 0x1f8a80, roughness: 0.45, metalness: 0.3,
      });
      if (isTruck) {
        const bed = new THREE.Mesh(
          new THREE.BoxGeometry(body.w * 0.52, body.h * 0.8, DEPTH * 0.92),
          new THREE.MeshStandardMaterial({ color: 0x9a6a38, roughness: 0.8, metalness: 0.02 }),
        );
        bed.position.set(-body.w * 0.22, body.h * 0.85, 0);
        bed.castShadow = true;
        mesh.add(bed);
      }
      const cabColor = isTruck ? 0xf0a848 : 0x2fbfae;
      const cab = new THREE.Mesh(
        new THREE.BoxGeometry(body.w * 0.34, body.h * 0.95, DEPTH * 0.88),
        new THREE.MeshStandardMaterial({ color: cabColor, roughness: 0.4, metalness: 0.45 }),
      );
      cab.position.set(body.w * 0.3, body.h * 0.9, 0);
      cab.castShadow = true;
      mesh.add(cab);

      const glass = new THREE.Mesh(
        new THREE.BoxGeometry(body.w * 0.1, body.h * 0.6, DEPTH * 0.9),
        new THREE.MeshBasicMaterial({ color: 0x62f2ff }),
      );
      glass.position.set(body.w * 0.44, body.h * 0.95, 0);
      mesh.add(glass);

      const headLamp = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, body.h * 0.42, DEPTH * 0.7),
        new THREE.MeshBasicMaterial({ color: 0xfff6c4 }),
      );
      headLamp.position.set(body.w / 2 + 0.05, body.h * 0.1, 0);
      mesh.add(headLamp);

      const beamCone = new THREE.Mesh(
        new THREE.ConeGeometry(0.85, 3.0, 16, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0xffe49c, transparent: true, opacity: 0.11,
          blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false,
        }),
      );
      beamCone.rotation.z = Math.PI / 2;
      beamCone.position.set(body.w / 2 + 1.55, body.h * 0.05, 0);
      mesh.add(beamCone);

      const tailLamp = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, body.h * 0.36, DEPTH * 0.68),
        new THREE.MeshBasicMaterial({ color: 0xff3b1f }),
      );
      tailLamp.position.set(-body.w / 2 - 0.05, body.h * 0.12, 0);
      mesh.add(tailLamp);
    }
  }
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function addFlash(view, x, y, scale = 1, colorHex = 0xff7a1a) {
  if (view.flashes.length >= 8) return;
  const core = new THREE.Mesh(
    UNIT_SPH,
    new THREE.MeshBasicMaterial({
      color: 0xfff8d6, transparent: true, opacity: 0.95,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }),
  );
  core.position.set(x, y, 0.9);

  const halo = new THREE.Mesh(
    UNIT_SPH,
    new THREE.MeshBasicMaterial({
      color: colorHex, transparent: true, opacity: 0.65,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }),
  );
  halo.position.set(x, y, 0.6);

  const ring = new THREE.Mesh(
    RING_GEO,
    new THREE.MeshBasicMaterial({
      color: 0xffb844, transparent: true, opacity: 0.85,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }),
  );
  ring.position.set(x, y, 1.0);

  view.scene.add(core);
  view.scene.add(halo);
  view.scene.add(ring);
  view.flashes.push({ core, halo, ring, age: 0, maxAge: 0.42, scale });
}

function spawnParticles(view, game, ev) {
  const rng = game.world.rng;
  if (ev.type === 'explode') {
    addFlash(view, ev.x, ev.y, 0.9, 0xff6e14);
    view.blastLight.position.set(ev.x, ev.y, 3.8);
    view.blastFlash = 1.0;
  } else if (ev.type === 'boost' && ev.flare) {
    addFlash(view, ev.x, ev.y, 0.55, ev.moon ? 0x44d8ff : 0xff8822);
  }

  const count = ev.type === 'explode' ? 46
    : ev.type === 'boost' ? (ev.flare ? 16 : 7)
    : ev.type === 'break' || ev.type === 'snap' ? 16
    : 8;

  for (let i = 0; i < count; i++) {
    if (view.particles.length >= 450) return;
    const r1 = rng();
    const r2 = rng();
    const r3 = rng();
    let mat;
    let geo = UNIT_BOX;
    let grav = 20;
    if (ev.type === 'explode') {
      if (i % 5 === 0) { mat = PARTICLE_MATS.dust; geo = UNIT_SPH; grav = 4; }
      else if (r1 < 0.38) mat = PARTICLE_MATS.gold;
      else if (r1 < 0.78) mat = PARTICLE_MATS.ember;
      else mat = PARTICLE_MATS.crimson;
    } else if (ev.type === 'boost') {
      geo = UNIT_SPH;
      grav = ev.moon ? 1.5 : 6;
      mat = r1 < 0.45 ? PARTICLE_MATS.gold : ev.moon ? PARTICLE_MATS.lunarDust : PARTICLE_MATS.ember;
    } else if (ev.type === 'break' || ev.type === 'snap') {
      mat = r1 < 0.4 ? PARTICLE_MATS.gold : r1 < 0.8 ? PARTICLE_MATS.wood : PARTICLE_MATS.dust;
    } else {
      mat = r1 < 0.55 ? PARTICLE_MATS.gold : PARTICLE_MATS.ember;
    }

    const s = ev.type === 'explode' ? (0.16 + r2 * 0.34) : (0.13 + r2 * 0.22);
    const p = new THREE.Mesh(geo, mat);
    p.scale.set(s, s, s);
    p.position.set(ev.x + (r1 - 0.5) * 0.5, ev.y + (r2 - 0.5) * 0.5, (r3 - 0.5) * 2.2);

    const a = rng() * Math.PI * 2;
    const sp = ev.type === 'explode' ? (4 + rng() * 19)
      : ev.type === 'boost' ? (1.2 + rng() * (ev.flare ? 7 : 3.2))
      : (2.5 + rng() * 7.5);
    const vx = ev.type === 'boost' ? (-Math.abs(Math.cos(a)) * sp - 1.5) : Math.cos(a) * sp;
    const vy = ev.type === 'boost' ? (Math.sin(a) * sp * 0.5 + 0.6) : (Math.abs(Math.sin(a)) * sp + 2.2);
    const life = ev.type === 'boost' ? (0.55 + rng() * 0.45) : (0.85 + rng() * 0.55);

    view.scene.add(p);
    view.particles.push({
      mesh: p, vx, vy, vz: (rng() - 0.5) * 4,
      life, maxLife: life, baseScale: s, grav, spin: (rng() - 0.5) * 14,
    });
  }
}

const STRESS_HOT = new THREE.Color(0xff3b30);
const STRESS_DIM = new THREE.Color(0x2c3444);
const BP_NAVY = 0x0d2b4d;

// ---- View modes (Stress / Blueprint) -------------------------------------
// Toggle-time material restyle, never per-frame: each material's original
// look is captured once into userData._orig and restored verbatim on exit.
// ---- Flat-illustration conversion ----------------------------------------
// The Tidewright discipline the rebuild targets is FLAT ILLUSTRATION, not lit
// 3D: no light rig, no specular, no shadow shading. Every lit
// (MeshStandardMaterial) surface is therefore converted to unlit flat colour.
// Box faces get fixed paper shades (top lightest, underside darkest) so
// stacked parts stay readable without lights; emissive is folded into the
// base colour (basic materials have no emissive channel). Applied once to
// the static scene in createRenderer and to every body mesh at creation.
// Meshes flagged userData.flatSingle keep ONE material (the floor's colour
// is restyled per theme via material.color, which an array would break).
const FACE_SHADE = [0.92, 0.84, 1.2, 0.58, 1.0, 0.8]; // +x, -x, +y, -y, +z, -z
function flatMat(mat, shade = 1) {
  const c = mat.color.clone();
  if (mat.emissive) c.add(mat.emissive);
  c.multiplyScalar(shade);
  const out = new THREE.MeshBasicMaterial({
    color: c,
    transparent: mat.transparent,
    opacity: mat.opacity,
    blending: mat.blending,
    side: mat.side,
    depthWrite: mat.depthWrite,
    fog: mat.fog,
  });
  out.userData._flatBase = out.color.getHex();
  return out;
}
function flattenObject(root) {
  root.traverse((m) => {
    if (!m.isMesh || !m.material || Array.isArray(m.material)) return;
    const mat = m.material;
    if (!mat.isMeshStandardMaterial) return;
    if (!m.userData.flatSingle && m.geometry && m.geometry.type === 'BoxGeometry' && m.geometry.groups.length === 6) {
      m.material = FACE_SHADE.map((s) => flatMat(mat, s));
    } else {
      m.material = flatMat(mat);
    }
    m.castShadow = false;
    m.receiveShadow = false;
  });
}

function captureMat(mat) {
  if (mat.userData._orig || !mat.color) return;
  mat.userData._orig = {
    color: mat.color.getHex(),
    emissive: mat.emissive ? mat.emissive.getHex() : 0,
    roughness: mat.roughness ?? 1,
    metalness: mat.metalness ?? 0,
  };
}

function styleMeshForMode(mesh, mode) {
  mesh.traverse((m) => {
    if (!m.isMesh || !m.material) return;
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    for (const mat of mats) {
      if (!mat || !mat.color) continue;
      captureMat(mat);
      const o = mat.userData._orig;
      if (!o) continue;
      if (mode === 'blueprint') {
        if (mat.isMeshStandardMaterial) {
          mat.color.setHex(0x2e5f8f).lerp(new THREE.Color(o.color), 0.16);
          if (mat.emissive) mat.emissive.setHex(0x0a2038);
          mat.roughness = 1;
          mat.metalness = 0;
        } else {
          mat.color.setHex(0x9fc6ee);
        }
      } else if (mode === 'stress') {
        mat.color.setHex(o.color).lerp(STRESS_DIM, 0.68);
        if (mat.emissive) mat.emissive.setHex(0x000000);
      } else {
        mat.color.setHex(o.color);
        if (mat.emissive) mat.emissive.setHex(o.emissive);
        if (mat.isMeshStandardMaterial) {
          mat.roughness = o.roughness;
          mat.metalness = o.metalness;
        }
      }
    }
  });
}

function buildBpGrid() {
  const pos = [];
  for (let gx = -32; gx <= 32; gx += 2) pos.push(gx, 0, -1.7, gx, 30, -1.7);
  for (let gy = 0; gy <= 30; gy += 2) pos.push(-32, gy, -1.7, 32, gy, -1.7);
  const gg = new THREE.BufferGeometry();
  gg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  return new THREE.LineSegments(gg, new THREE.LineBasicMaterial({
    color: 0x7fb8e8, transparent: true, opacity: 0.32,
  }));
}

function applyViewMode(view, game, mode) {
  for (const mesh of view.meshes.values()) styleMeshForMode(mesh, mode);
  if (mode === 'blueprint') {
    for (const t of Object.values(view.themes)) {
      if (t.sky) t.sky.visible = false;
      if (t.props) t.props.visible = false;
    }
    view.scene.background.setHex(BP_NAVY);
    view.scene.fog.color.setHex(BP_NAVY);
    if (!view.bpGrid) {
      view.bpGrid = buildBpGrid();
      view.scene.add(view.bpGrid);
    }
    view.bpGrid.visible = true;
  } else {
    if (view.bpGrid) view.bpGrid.visible = false;
    // Force the theme block to re-apply backdrop visibility + bg/fog/light
    // colours next frame (it only runs when the theme key changes).
    view._theme = '__viewmode__';
  }
}

// ---- In-world mission zone markers ---------------------------------------
function makeZoneLabel(text) {
  const fs = 44;
  const pad = 26;
  const cv = document.createElement('canvas');
  const measure = cv.getContext('2d');
  measure.font = `800 ${fs}px "Segoe UI", system-ui, sans-serif`;
  cv.width = Math.ceil(measure.measureText(text).width) + pad * 2;
  cv.height = 72;
  const g = cv.getContext('2d');
  g.font = `800 ${fs}px "Segoe UI", system-ui, sans-serif`;
  g.textBaseline = 'middle';
  g.lineWidth = 7;
  g.strokeStyle = 'rgba(10,6,2,0.85)';
  g.strokeText(text, pad, 38);
  g.fillStyle = '#ffc65c';
  g.fillText(text, pad, 38);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  const h = 1.15;
  spr.scale.set((h * cv.width) / cv.height, h, 1);
  spr.renderOrder = 6;
  return spr;
}

function buildZoneGroup(zones) {
  const grp = new THREE.Group();
  const Z = 1.9;
  const addLine = (pts) => {
    const geo = new THREE.BufferGeometry().setFromPoints(
      pts.map(([x, y]) => new THREE.Vector3(x, y, Z)),
    );
    const line = new THREE.Line(geo, new THREE.LineDashedMaterial({
      color: 0xffc65c, dashSize: 0.85, gapSize: 0.5, transparent: true, opacity: 0.8,
    }));
    line.computeLineDistances();
    grp.add(line);
  };
  for (const z of zones) {
    if (z.kind === 'hline') {
      addLine([[z.x0, z.y], [z.x1, z.y]]);
      const spr = makeZoneLabel(z.label);
      spr.position.set((z.x0 + z.x1) / 2, z.y + 1.05, Z);
      grp.add(spr);
    } else if (z.kind === 'vline') {
      addLine([[z.x, z.y0], [z.x, z.y1]]);
      const spr = makeZoneLabel(z.label);
      spr.position.set(z.x + spr.scale.x / 2 + 0.4, z.y1 - 0.7, Z);
      grp.add(spr);
    } else if (z.kind === 'box') {
      addLine([[z.x0, z.y0], [z.x1, z.y0], [z.x1, z.y1], [z.x0, z.y1], [z.x0, z.y0]]);
      const spr = makeZoneLabel(z.label);
      // Keep the label clear of the left parts rail: wide zones starting at
      // x=-30 (derby ARENA) had their label's first letters behind the rail.
      spr.position.set(Math.max(z.x0 + spr.scale.x / 2 + 0.3, -20.5), z.y1 - 0.85, Z);
      grp.add(spr);
    }
  }
  return grp;
}

function syncZones(view, game) {
  const zones = game.zones || [];
  const key = zones.length ? `${game.challenge}:${zones.length}` : '';
  if (view._zoneKey === key) return;
  view._zoneKey = key;
  if (view.zoneGroup) {
    view.scene.remove(view.zoneGroup);
    view.zoneGroup.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        if (o.material.map) o.material.map.dispose();
        o.material.dispose();
      }
    });
    view.zoneGroup = null;
  }
  if (key) {
    view.zoneGroup = buildZoneGroup(zones);
    view.scene.add(view.zoneGroup);
  }
}

function syncJoints(view, game) {
  const seen = view._seenJoints;
  seen.clear();
  game._maxJointStrain = 0;
  for (const j of game.world.joints) {
    if (j.dead) continue;
    // Weld-grade pins are internal structure (rocket stack welds, catapult
    // lip + retaining pin): never draw them. As lines they read as stray
    // wires/seams across the hero meshes — the jury read the catapult's as
    // damage. Skipping them here also drops any line entry via the sweep.
    if (j.kind === 'pin' && (j.stiffness ?? 0) >= 6000) continue;
    seen.add(j.id);
    const a = game.world.bodies.find((b) => b.id === j.a);
    const b = game.world.bodies.find((b) => b.id === j.b);
    if (!a || !b) continue;
    const ax = a.x + (j.ax || 0);
    const ay = a.y + (j.ay || 0);
    const bx = b.x + (j.bx || 0);
    const by = b.y + (j.by || 0);
    const segs = j.kind === 'spring' ? 12 : j.kind === 'rope' ? 8 : 1;
    let entry = view.jointLines.get(j.id);
    if (!entry || entry.segs !== segs) {
      if (entry) {
        view.scene.remove(entry.line);
        entry.line.geometry.dispose();
        entry.line.material.dispose();
      }
      const arr = new Float32Array((segs + 1) * 3);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
      const color = j.kind === 'rope' ? 0xf5d79c : j.kind === 'spring' ? 0x62e8ff : 0xa8bdd4;
      const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color }));
      view.scene.add(line);
      entry = { line, arr, segs, baseColor: new THREE.Color(color) };
      view.jointLines.set(j.id, entry);
    }

    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy) || 1;
    // Live joint stress: how far the anchors have been dragged from their rest
    // geometry. Ropes/springs strain against their rest length; pins strain by
    // raw anchor separation. The line colour ramps toward hot red as strain
    // grows — a truss under load visibly glows (the pack's stress-panel trick,
    // done as light instead of numbers).
    const rest = j.rest ?? 0;
    // Pin strain divisor 1.9 (was 1.1): a loaded drivetrain/suspension pin
    // sags ~0.35 at rest, which read as a false 34% "pre-damaged" PEAK
    // STRESS on the parked truck. 1.9 keeps genuine overload visible.
    const strain = j.kind === 'pin'
      ? Math.min(1, len / 1.9)
      : Math.min(1, Math.abs(len - rest) / Math.max(0.6, rest * 0.55));
    // Weld-grade pins (stiffness >= 6000: rocket stack, catapult lip and
    // retaining pin, rotor axle) are structural, not stress members — their
    // solver separation is constant and read as a permanent false 100%
    // PEAK STRESS at rest. They neither feed the gauge nor heat up.
    const weld = j.kind === 'pin' && (j.stiffness ?? 0) >= 6000;
    if (!weld && strain > (game._maxJointStrain ?? 0)) game._maxJointStrain = strain;
    if (entry) {
      const heat = weld ? 0 : Math.max(0, (strain - 0.18) / 0.82);
      entry.line.material.color.copy(entry.baseColor).lerp(STRESS_HOT, heat * heat);
    }
    const nx = -dy / len;
    const ny = dx / len;
    const arr = entry.arr;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      let px = ax + dx * t;
      let py = ay + dy * t;
      if (j.kind === 'spring' && i > 0 && i < segs) {
        const off = (i % 2 === 0 ? 0.28 : -0.28);
        px += nx * off;
        py += ny * off;
      } else if (j.kind === 'rope') {
        py -= Math.sin(t * Math.PI) * 0.45;
      }
      arr[i * 3] = px;
      arr[i * 3 + 1] = py;
      arr[i * 3 + 2] = 1.12;
    }
    entry.line.geometry.attributes.position.needsUpdate = true;
  }
  for (const [id, entry] of view.jointLines) {
    if (!seen.has(id)) {
      view.scene.remove(entry.line);
      entry.line.geometry.dispose();
      entry.line.material.dispose();
      view.jointLines.delete(id);
    }
  }
}

export function renderFrame(view, game, dt) {
  const world = game.world;
  view.pulse += dt;
  // Ambient ember motes drift slowly across the yard (atmosphere only).
  if (view.embers) {
    view.embers.position.y = Math.sin(view.pulse * 0.33) * 0.45;
    view.embers.position.x = Math.sin(view.pulse * 0.11) * 0.9;
  }

  // Themed place follows the mode (world.js sets game.backdropTheme per
  // challenge): sky + props groups swap, and the floor, grid, hazard strip,
  // ruler and light rig restyle to match the place.
  const themeName = game.backdropTheme || 'dusk';
  if (view._theme !== themeName) {
    view._theme = themeName;
    const th = view.themes[themeName] || view.themes.dusk;
    for (const t of Object.values(view.themes)) {
      const on = t === th && !game.blueprintView;
      if (t.sky) t.sky.visible = on;
      if (t.props) t.props.visible = on;
    }
    view.scene.background.setHex(th.bg);
    view.scene.fog.color.setHex(th.fog);
    view.sun.color.setHex(th.sun);
    view.hearth.color.setHex(th.hearth);
    view.floor.material.color.setHex(th.floor);
    view.floorGrid.visible = th.grid;
    view.strip.visible = th.strip;
    view.rulerGroup.visible = th.ruler;
  }

  // View modes (Stress / Blueprint) restyle on toggle transitions only.
  const modeKey = game.blueprintView ? 'blueprint' : game.stressView ? 'stress' : 'normal';
  if (view._modeKey !== modeKey) {
    view._modeKey = modeKey;
    applyViewMode(view, game, modeKey);
  }

  // Consume physics events (with staged _shotEvents fallback if consumeEvents ran earlier).
  const evs = world.events.length ? world.events : (game._shotEvents || world.events);
  game._shotEvents = null;
  for (const ev of evs) {
    if (ev.type === 'explode') {
      spawnParticles(view, game, ev);
      view.shake = Math.min(1.2, view.shake + 0.85);
    } else if (ev.type === 'break' || ev.type === 'snap') {
      spawnParticles(view, game, ev);
      view.shake = Math.min(1.2, view.shake + 0.25);
    } else if (ev.type === 'boost') {
      spawnParticles(view, game, ev);
      if (ev.flare) view.shake = Math.min(0.6, view.shake + 0.14);
    } else if (ev.type === 'collide' && ev.speed > 7.5) {
      spawnParticles(view, game, ev);
    }
  }

  // World reset (challenge load / reset button): body ids restart at 1, so
  // every cached mesh and joint line from the previous world is stale —
  // drop them all or the new bodies render wearing the old world's geometry.
  if (view._worldGen !== world.generation) {
    view._worldGen = world.generation;
    for (const mesh of view.meshes.values()) view.scene.remove(mesh);
    view.meshes.clear();
    for (const entry of view.jointLines.values()) {
      view.scene.remove(entry.line);
      entry.line.geometry.dispose();
      entry.line.material.dispose();
    }
    view.jointLines.clear();
  }

  const seen = view._seenBodies;
  seen.clear();
  for (const body of world.bodies) {
    if (body.dead) continue;
    seen.add(body.id);
    let mesh = view.meshes.get(body.id);
    if (!mesh) {
      mesh = meshFor(body);
      flattenObject(mesh);
      view.meshes.set(body.id, mesh);
      view.scene.add(mesh);
      if (view._modeKey && view._modeKey !== 'normal') styleMeshForMode(mesh, view._modeKey);
    }
    const z = body.shape === 'circle' && body.motor ? 0.9 : 0;
    mesh.position.set(body.x, body.y, z);
    mesh.rotation.z = -body.angle;
    if (body.material === 'tnt' && !game.stressView && !game.blueprintView) {
      // TNT pulse: flat materials have no emissive — breathe the front
      // face's brightness around its captured flat base colour instead.
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const front = mats[mats.length === 6 ? 4 : 0];
      if (front && front.userData._flatBase !== undefined) {
        const f = 0.8 + 0.4 * (0.5 + 0.5 * Math.sin(view.pulse * 7));
        front.color.setHex(front.userData._flatBase).multiplyScalar(f);
      } else if (front && front.emissive) {
        front.emissive.setHex(0x551000 + Math.floor(0x300800 * (0.5 + 0.5 * Math.sin(view.pulse * 7))));
      }
    }
    if (body.userData && body.userData.piston) {
      mesh.scale.x = body.userData.piston.extended ? 1.6 : 1;
    }
  }
  for (const [id, mesh] of view.meshes) {
    if (!seen.has(id)) {
      view.scene.remove(mesh);
      view.meshes.delete(id);
    }
  }

  syncJoints(view, game);
  syncZones(view, game);

  // Expanding fireball & shockwave flashes.
  view.blastFlash = Math.max(0, view.blastFlash - dt * 3.2);
  view.blastLight.intensity = view.blastFlash * 26;
  for (let i = view.flashes.length - 1; i >= 0; i--) {
    const f = view.flashes[i];
    f.age += dt;
    const u = f.age / f.maxAge;
    if (u >= 1) {
      view.scene.remove(f.core);
      view.scene.remove(f.halo);
      view.scene.remove(f.ring);
      f.core.material.dispose();
      f.halo.material.dispose();
      f.ring.material.dispose();
      view.flashes.splice(i, 1);
      continue;
    }
    const cs = f.scale * (0.7 + u * 2.1) * (1 - u * 0.45);
    const hs = f.scale * (1.2 + u * 2.6);
    const rs = f.scale * (0.8 + u * 3.2);
    f.core.scale.set(cs, cs, cs);
    f.halo.scale.set(hs, hs, hs);
    f.ring.scale.set(rs, rs, 1);
    f.core.material.opacity = 0.95 * (1 - u);
    f.halo.material.opacity = 0.65 * (1 - u) * (1 - u);
    f.ring.material.opacity = 0.85 * (1 - u);
  }

  // Particles: gravity + scale taper.
  for (let i = view.particles.length - 1; i >= 0; i--) {
    const p = view.particles[i];
    p.life -= dt;
    if (p.life <= 0 || p.mesh.position.y < -2) {
      view.scene.remove(p.mesh);
      view.particles.splice(i, 1);
      continue;
    }
    p.vy -= p.grav * dt;
    p.mesh.position.x += p.vx * dt;
    p.mesh.position.y += p.vy * dt;
    p.mesh.position.z += p.vz * dt;
    p.mesh.rotation.x += p.spin * dt;
    p.mesh.rotation.y += p.spin * 0.7 * dt;
    const s = p.baseScale * Math.max(0.2, p.life / p.maxLife);
    p.mesh.scale.set(s, s, s);
    if (p.mesh.position.y < 0.1) {
      p.mesh.position.y = 0.1;
      p.vy *= -0.4;
      p.vx *= 0.72;
    }
  }

  // Build-mode aids (staged shots set game.blueprintGrid / game.ghostPart): a blueprint
  // graph grid on the back plane plus a translucent ghost of the part being placed, so
  // a build scene reads as build mode at thumbnail size.
  if (game.blueprintGrid) {
    if (!view.blueprint) {
      const grp = new THREE.Group();
      const pos = [];
      for (let gx = -16; gx <= 18; gx += 2) pos.push(gx, 0, -1.7, gx, 15, -1.7);
      for (let gy = 0; gy <= 15; gy += 2) pos.push(-16, gy, -1.7, 18, gy, -1.7);
      const gg = new THREE.BufferGeometry();
      gg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
      grp.add(new THREE.LineSegments(gg, new THREE.LineBasicMaterial({
        color: 0x62e8ff, transparent: true, opacity: 0.15,
      })));
      const ghost = new THREE.Mesh(UNIT_BOX, new THREE.MeshBasicMaterial({
        color: 0x62e8ff, transparent: true, opacity: 0.30, depthWrite: false,
      }));
      const ghostEdge = new THREE.Mesh(UNIT_BOX, new THREE.MeshBasicMaterial({
        color: 0xbdf3ff, wireframe: true, transparent: true, opacity: 0.85,
      }));
      grp.add(ghost);
      grp.add(ghostEdge);
      // Editor snap marker: a thin cyan ring + centre dot at the point where the
      // ghost part lands on the existing structure — pure editor language, no glow
      // that could be mistaken for an explosion flash.
      const snapRing = new THREE.Mesh(new THREE.RingGeometry(0.30, 0.42, 40), new THREE.MeshBasicMaterial({
        color: 0x62e8ff, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false,
      }));
      const snapDot = new THREE.Mesh(new THREE.CircleGeometry(0.07, 20), new THREE.MeshBasicMaterial({
        color: 0xbdf3ff, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false,
      }));
      grp.add(snapRing);
      grp.add(snapDot);
      view.scene.add(grp);
      view.blueprint = { grp, ghost, ghostEdge, snapRing, snapDot };
    }
    const bp = view.blueprint;
    bp.grp.visible = true;
    const gp = game.ghostPart;
    for (const m of [bp.ghost, bp.ghostEdge]) {
      m.visible = !!gp;
      if (gp) {
        m.position.set(gp.x, gp.y, 0.25);
        m.scale.set(gp.w, gp.h, 0.6);
        m.rotation.z = -(gp.angle || 0);
      }
    }
    const gs = game.ghostSnap;
    for (const m of [bp.snapRing, bp.snapDot]) {
      if (!m) continue;
      m.visible = !!gs;
      if (gs) m.position.set(gs.x, gs.y, 0.3);
    }
  } else if (view.blueprint) {
    view.blueprint.grp.visible = false;
  }

  // Camera: unlocked zoom distance + slow-mo dolly-in + shake decay.
  view.shake = Math.max(0, view.shake - dt * 1.8);
  const baseZ = computeBaseZ(view);
  const dolly = game.slowMo < 1 ? 0.92 : 1;
  const shX = view.shake > 0 ? Math.sin(view.pulse * 47) * 0.36 * view.shake : 0;
  const shY = view.shake > 0 ? Math.cos(view.pulse * 39) * 0.30 * view.shake : 0;
  view.camera.position.set(view.panX + shX, 13 + view.panY + shY, Math.max(11, baseZ * dolly));
  view.camera.lookAt(view.panX + shX, 11 + view.panY + shY, 0);

  view.renderer.render(view.scene, view.camera);
}

export function disposeRenderer(view) {
  try { view.renderer.dispose(); } catch { /* ignore */ }
}
