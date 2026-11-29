// Tumbleforge — Three.js renderer: the 2D physics world drawn as real 3D.
// Bodies are extruded meshes (boxes have depth, wheels are cylinders, balls are spheres),
// lit by a shadow-casting sun over a steel-grid foundry floor. No network, no assets.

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
  if (!geoCache.has(key)) geoCache.set(key, new THREE.CylinderGeometry(r, r, DEPTH + 0.5, 28));
  return geoCache.get(key);
}
function sphGeo(r) {
  const key = `s${r.toFixed(2)}`;
  if (!geoCache.has(key)) geoCache.set(key, new THREE.SphereGeometry(r, 20, 14));
  return geoCache.get(key);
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

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1a1611);
  scene.fog = new THREE.Fog(0x1a1611, 70, 140);

  const hemi = new THREE.HemisphereLight(0xffe6b8, 0x2a2118, 0.9);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1cf, 2.2);
  sun.position.set(18, 34, 26);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -40;
  sun.shadow.camera.right = 40;
  sun.shadow.camera.top = 40;
  sun.shadow.camera.bottom = -20;
  sun.shadow.camera.far = 120;
  scene.add(sun);

  // Foundry floor: dark steel slab with a glowing hazard strip at the front edge.
  const floor = new THREE.Mesh(
    new THREE.BoxGeometry(WORLD_W + 24, 1.2, 26),
    new THREE.MeshStandardMaterial({ color: 0x35302a, roughness: 0.9, metalness: 0.35 }),
  );
  floor.position.set(0, -0.6, -2);
  floor.receiveShadow = true;
  scene.add(floor);
  const strip = new THREE.Mesh(
    new THREE.BoxGeometry(WORLD_W + 24, 0.1, 0.5),
    new THREE.MeshStandardMaterial({ color: 0xf5a623, roughness: 0.5, emissive: 0x664400 }),
  );
  strip.position.set(0, 0.06, 10.2);
  scene.add(strip);

  // Back wall: tall dark panels with faint vertical seams, so the scene reads as a built hall.
  const wall = new THREE.Mesh(
    new THREE.PlaneGeometry(WORLD_W + 30, 44),
    new THREE.MeshStandardMaterial({ color: 0x241d16, roughness: 1, metalness: 0.1 }),
  );
  wall.position.set(0, 20, -7);
  wall.receiveShadow = true;
  scene.add(wall);
  const wallGrid = new THREE.GridHelper(WORLD_W + 30, 24, 0x4a3f33, 0x33291f);
  wallGrid.position.set(0, 0.02, -6.9);
  wallGrid.rotation.x = 0;
  wallGrid.material.transparent = true;
  wallGrid.material.opacity = 0.35;
  scene.add(wallGrid);

  // Height ruler posts on the left (tower challenge reads heights off them).
  const rulerMat = new THREE.MeshStandardMaterial({ color: 0xf5a623, roughness: 0.6 });
  for (let h = 4; h <= 24; h += 4) {
    const tick = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.18, 0.3), rulerMat);
    tick.position.set(-WORLD_W / 2 - 2.5, h, 0);
    scene.add(tick);
  }

  const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 300);
  const view = {
    renderer, scene, camera, meshes: new Map(), jointLines: new Map(),
    particles: [], shake: 0, zoom: 1, panX: 0, panY: 0, pulse: 0,
  };
  view.fitCamera = () => fitCamera(view);
  fitCamera(view);
  return view;
}

export function fitCamera(view) {
  const canvas = view.renderer.domElement;
  const w = canvas.clientWidth || 1280;
  const h = canvas.clientHeight || 480;
  view.renderer.setSize(w, h, false);
  view.camera.aspect = w / h;
  // Frame the whole 64-wide world: distance from horizontal FOV at this aspect.
  const vFov = (view.camera.fov * Math.PI) / 180;
  const hFov = 2 * Math.atan(Math.tan(vFov / 2) * view.camera.aspect);
  const dist = (WORLD_W / 2 + 4) / Math.tan(hFov / 2) / view.zoom;
  view.camera.position.set(view.panX, 13 + view.panY, Math.max(30, dist * 0.96));
  view.camera.lookAt(view.panX, 11 + view.panY, 0);
  view.camera.updateProjectionMatrix();
}

function materialFor(body) {
  const mat = MATERIALS[body.material] || MATERIALS.wood;
  const color = body.color ?? mat.color;
  const rough = body.material === 'glass' ? 0.15 : body.material === 'steel' ? 0.45 : body.material === 'ice' ? 0.2 : 0.85;
  const metal = body.material === 'steel' ? 0.55 : body.material === 'boulder' ? 0.2 : 0.05;
  return new THREE.MeshStandardMaterial({
    color,
    roughness: rough,
    metalness: metal,
    transparent: body.material === 'glass',
    opacity: body.material === 'glass' ? 0.75 : 1,
    emissive: body.material === 'tnt' ? 0x400000 : 0x000000,
  });
}

function meshFor(body) {
  let mesh;
  if (body.shape === 'circle') {
    if (body.material === 'balloon' || body.material === 'boulder') {
      mesh = new THREE.Mesh(sphGeo(body.r), materialFor(body));
    } else {
      mesh = new THREE.Mesh(cylGeo(body.r), materialFor(body));
      mesh.rotation.x = Math.PI / 2;
    }
    // Hub cap so wheels read as wheels.
    if (body.motor) {
      const hub = new THREE.Mesh(
        new THREE.CylinderGeometry(body.r * 0.35, body.r * 0.35, DEPTH + 0.7, 12),
        new THREE.MeshStandardMaterial({ color: 0xd8d2c4, roughness: 0.4, metalness: 0.6 }),
      );
      hub.rotation.x = Math.PI / 2;
      mesh.add(hub);
      const spoke = new THREE.Mesh(
        new THREE.BoxGeometry(body.r * 1.7, body.r * 0.22, 0.2),
        new THREE.MeshStandardMaterial({ color: 0xd8d2c4, roughness: 0.4, metalness: 0.6 }),
      );
      spoke.position.z = DEPTH / 2 + 0.36;
      mesh.add(spoke);
    }
  } else {
    mesh = new THREE.Mesh(boxGeo(body.w, body.h), materialFor(body));
    if (body.material === 'tnt') {
      const band = new THREE.Mesh(
        new THREE.BoxGeometry(body.w + 0.02, body.h * 0.3, DEPTH + 0.02),
        new THREE.MeshStandardMaterial({ color: 0xf5efe4, roughness: 0.7 }),
      );
      mesh.add(band);
    }
  }
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function spawnParticles(view, game, ev) {
  const count = ev.type === 'explode' ? 26 : ev.type === 'break' ? 12 : 6;
  for (let i = 0; i < count; i++) {
    if (view.particles.length >= 400) return;
    const s = 0.14 + game.world.rng() * 0.22;
    const p = new THREE.Mesh(
      new THREE.BoxGeometry(s, s, s),
      new THREE.MeshStandardMaterial({
        color: ev.type === 'explode' ? 0xff7733 : 0x9a6b3f,
        roughness: 0.9,
        emissive: ev.type === 'explode' ? 0x662200 : 0x000000,
      }),
    );
    p.position.set(ev.x, ev.y, (game.world.rng() - 0.5) * 2);
    p.castShadow = false;
    const a = game.world.rng() * Math.PI * 2;
    const sp = 3 + game.world.rng() * (ev.type === 'explode' ? 16 : 6);
    view.scene.add(p);
    view.particles.push({ mesh: p, vx: Math.cos(a) * sp, vy: Math.abs(Math.sin(a)) * sp + 2, vz: (game.world.rng() - 0.5) * 4, life: 0.9 + game.world.rng() * 0.5, spin: (game.world.rng() - 0.5) * 12 });
  }
}

function syncJoints(view, game) {
  const seen = new Set();
  for (const j of game.world.joints) {
    if (j.dead) continue;
    seen.add(j.id);
    const a = game.world.bodies.find((b) => b.id === j.a);
    const b = game.world.bodies.find((b) => b.id === j.b);
    if (!a || !b) continue;
    const ax = a.x + (j.ax || 0);
    const ay = a.y + (j.ay || 0);
    const bx = b.x + (j.bx || 0);
    const by = b.y + (j.by || 0);
    let line = view.jointLines.get(j.id);
    const points = [];
    if (j.kind === 'spring') {
      const segs = 8;
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const off = (i % 2 === 0 ? 0.5 : -0.5) * (i === 0 || i === segs ? 0 : 1);
        points.push(new THREE.Vector3(ax + (bx - ax) * t, ay + (by - ay) * t, 1.1 + off));
      }
    } else if (j.kind === 'rope') {
      const segs = 8;
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const sag = Math.sin(t * Math.PI) * 0.8;
        points.push(new THREE.Vector3(ax + (bx - ax) * t, ay + (by - ay) * t - sag, 1.1));
      }
    } else {
      points.push(new THREE.Vector3(ax, ay, 1.1), new THREE.Vector3(bx, by, 1.1));
    }
    if (!line) {
      const geo = new THREE.BufferGeometry().setFromPoints(points);
      line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: j.kind === 'rope' ? 0xd8c9a3 : 0x8a94a6 }));
      view.scene.add(line);
      view.jointLines.set(j.id, line);
    } else {
      line.geometry.setFromPoints(points);
    }
  }
  for (const [id, line] of view.jointLines) {
    if (!seen.has(id)) {
      view.scene.remove(line);
      line.geometry.dispose();
      view.jointLines.delete(id);
    }
  }
}

export function renderFrame(view, game, dt) {
  const world = game.world;
  view.pulse += dt;
  // Consume events: particles + shake (events are cleared by main.js after this call).
  for (const ev of world.events) {
    if (ev.type === 'explode') { spawnParticles(view, game, ev); view.shake = Math.min(1.2, view.shake + 0.9); }
    else if (ev.type === 'break' || ev.type === 'snap') { spawnParticles(view, game, ev); view.shake = Math.min(1.2, view.shake + 0.25); }
    else if (ev.type === 'collide' && ev.speed > 8) spawnParticles(view, game, ev);
  }

  const seen = new Set();
  for (const body of world.bodies) {
    if (body.dead) continue;
    seen.add(body.id);
    let mesh = view.meshes.get(body.id);
    if (!mesh) {
      mesh = meshFor(body);
      view.meshes.set(body.id, mesh);
      view.scene.add(mesh);
    }
    const z = body.shape === 'circle' && body.motor ? 0.9 : 0;
    mesh.position.set(body.x, body.y, z);
    if (body.shape === 'circle' && body.material !== 'balloon' && body.material !== 'boulder') {
      mesh.rotation.z = -body.angle;
    } else {
      mesh.rotation.z = -body.angle;
    }
    if (body.material === 'tnt') {
      const m = mesh.material;
      if (m.emissive) m.emissive.setHex(0x400000 + Math.floor(0x200000 * (0.5 + 0.5 * Math.sin(view.pulse * 6))));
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

  // Particles: gravity + fade.
  for (let i = view.particles.length - 1; i >= 0; i--) {
    const p = view.particles[i];
    p.life -= dt;
    if (p.life <= 0 || p.mesh.position.y < -2) {
      view.scene.remove(p.mesh);
      view.particles.splice(i, 1);
      continue;
    }
    p.vy -= 22 * dt;
    p.mesh.position.x += p.vx * dt;
    p.mesh.position.y += p.vy * dt;
    p.mesh.position.z += p.vz * dt;
    p.mesh.rotation.x += p.spin * dt;
    p.mesh.rotation.y += p.spin * 0.7 * dt;
    if (p.mesh.position.y < 0.1) { p.mesh.position.y = 0.1; p.vy *= -0.4; p.vx *= 0.7; }
  }

  // Camera: slow-mo dolly-in + shake decay.
  view.shake = Math.max(0, view.shake - dt * 1.8);
  const dolly = game.slowMo < 1 ? 0.92 : 1;
  const shX = view.shake > 0 ? (Math.sin(view.pulse * 47) * 0.35 * view.shake) : 0;
  const shY = view.shake > 0 ? (Math.cos(view.pulse * 39) * 0.3 * view.shake) : 0;
  const base = view.camera.position.clone();
  view.camera.position.x = view.panX + shX;
  view.camera.position.y = 13 + view.panY + shY;
  view.camera.position.z = Math.max(30, base.z * dolly);
  view.camera.lookAt(view.panX + shX, 11 + view.panY + shY, 0);

  view.renderer.render(view.scene, view.camera);
}

export function disposeRenderer(view) {
  try { view.renderer.dispose(); } catch { /* ignore */ }
}
