import * as THREE from 'three';
import { CARS, WORLD, type CarType, type CarDef } from './config';
import { env, puff, scene, skidMark } from './gfx';
import { Geo } from './geo';
import { clamp, ease, lerp, pick } from './math';
import type { Person } from './people';
import { hit, pushOut } from './collide';
import { floorY, surfaceY } from './roads';
import { kerbAt } from './terrain';
import { heavy, knock, propsNear } from './world';

export type Role = 'parked' | 'traffic' | 'cop' | 'gang' | 'flee';
export class Car {
  def: CarDef; vx = 0; vz = 0; w = 0; steer = 0; roll = 0; pitch = 0; spin = 0;
  hp: number; wreck = false; burn = 0; paint: number;
  driver: 'player' | 'ai' | null = null; role: Role = 'parked';
  throttle = 0; turn = 0; hand = false;
  y: number; vy = 0; air = false; lift = 0; tiltX = 0; tiltZ = 0;      // height, kerb lift and slope angles
  // lane navigation: which road, which way, how far along, and the road after it
  e = -1; dir: 1 | -1 = 1; s = 0; lane = 0; next: { e: number; dir: 1 | -1 } | null = null; bend = 0;
  stuck = 0; reverse = 0; backTurn = 0.7; ignore = 0; mission = false; locked = false; siren = false; crewOut = false; gone = false; fire = 0; cruise = 10; stolen = false; idle = 0; bump = 0; lastHitBy: 'player' | 'other' = 'other';
  constructor(public type: CarType, public x: number, public z: number, public h: number, paint?: number, y = 1e9) { this.y = surfaceY(x, z, y); this.def = CARS[type]; this.hp = this.def.hp; this.paint = paint ?? pick(this.def.paints); }
  get speed() { return Math.hypot(this.vx, this.vz); }
  get forward() { return this.vx * Math.sin(this.h) + this.vz * Math.cos(this.h); }
}

/* ------------------------------------------------------------------ models */

const CAP = 26, TYPES = Object.keys(CARS) as CarType[];
const paintMesh = {} as Record<CarType, THREE.InstancedMesh>, trimMesh = {} as Record<CarType, THREE.InstancedMesh>;
let wheels: THREE.InstancedMesh, glow: THREE.InstancedMesh, beams: THREE.InstancedMesh;

function model(type: CarType) {
  const d = CARS[type], p = new Geo(), t = new Geo(), hw = d.W / 2, hl = d.L / 2, low = 0.34, axle = hl * 0.63, R = 0.42;
  // Body side profile with wheel arches, extruded across the width
  const s = new THREE.Shape(); s.moveTo(-hl, low + 0.12); s.lineTo(-axle - R, low); s.absarc(-axle, low, R, Math.PI, 0, true); s.lineTo(axle - R, low); s.absarc(axle, low, R, Math.PI, 0, true); s.lineTo(hl - 0.05, low + 0.08);
  s.lineTo(hl, d.belt - 0.26); s.lineTo(hl - 0.14, d.belt - 0.1); s.lineTo(d.cab[1], d.belt); s.lineTo(d.cab[0], d.belt); s.lineTo(-hl + 0.1, d.belt - 0.03); s.lineTo(-hl, d.belt - 0.2); s.closePath();
  const ex = new THREE.ExtrudeGeometry(s, { depth: d.W - 0.12, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.06, bevelSegments: 1, curveSegments: 5 }).translate(0, 0, -(d.W - 0.12) / 2).rotateY(-Math.PI / 2);
  p.add(ex, 0xffffff);
  const cl = d.cab[1] - d.cab[0], cz = (d.cab[1] + d.cab[0]) / 2, tl = d.top[1] - d.top[0], tz = (d.top[1] + d.top[0]) / 2, gh = d.roof - d.belt - 0.06;
  t.prism(0, d.belt - 0.01, cz, d.W * 0.88, cl, d.W * 0.7, tl, gh, 0x25323c, { dz: tz - cz });
  p.prism(0, d.belt + gh - 0.02, tz, d.W * 0.72, tl + 0.06, d.W * 0.66, tl - 0.12, 0.09, 0xffffff);
  for (const q of [-1, 1]) {                             // roof pillars
    const bx = q * d.W * 0.44, tx = q * d.W * 0.355, w = 0.09, z = cz * 0.6 + tz * 0.4 - 0.05, a = q > 0 ? 1 : -1;
    const A = [bx + a * 0.012, d.belt, z - w * a * -1], B = [bx + a * 0.012, d.belt, z + w * a * -1], C = [tx + a * 0.012, d.roof - 0.05, z + w * a * -1], E = [tx + a * 0.012, d.roof - 0.05, z - w * a * -1];
    p.quad(A, B, C, E, 0xffffff);
    t.box(q * (hw + 0.09), d.belt + 0.02, d.cab[1] - 0.45, 0.16, 0.13, 0.1, 0x3a3a40);
    t.box(q * (hw + 0.005), low + 0.16, 0, 0.03, 0.07, axle * 2 - R * 2.4, 0xd9d3c8);
  }
  if (type === 'truck') { p.box(0, d.belt - 0.35, -1.45, d.W * 0.98, 2.5, 5.3, 0xffffff); t.box(0, d.belt - 0.5, 1.5, d.W * 0.5, 0.8, 0.5, 0x333333); for (const q of [-1, 1]) t.cyl(q * 0.95, d.belt, 1.4, 0.08, 0.08, 1.7, 0xd9d3c8, 6); }
  if (type === 'bus') { p.box(0, d.roof - 0.12, 0, d.W * 0.9, 0.25, 9.6, 0xffffff); for (const q of [-1, 1]) for (let i = 0; i < 6; i++) p.box(q * d.W * 0.41, d.belt, -4.1 + i * 1.65, 0.14, d.roof - d.belt, 0.14, 0xffffff); t.box(0, d.roof - 0.42, 4.98, 1.5, 0.3, 0.1, 0xffc83d); t.box(0, 0.75, 0, d.W + 0.02, 0.16, 9.4, 0xf4ead8); }
  if (type === 'limo') { t.box(0, d.belt, -0.55, d.W * 0.86, 0.42, 0.16, 0x1d1b22); for (const q of [-1, 1]) t.box(q * 0.7, d.belt, 3.05, 0.04, 0.3, 0.04, 0xd9d3c8); }
  if (type === 'jeep') { t.cyl(0, 0.85, -hl - 0.16, 0.1, 0.1, 0.1, 0x222222); t.add(new THREE.CylinderGeometry(0.38, 0.38, 0.22, 10).rotateX(Math.PI / 2), 0x201c22, 0, 0.98, -hl - 0.14); for (let i = -2; i < 3; i++) t.box(i * 0.3, d.roof + 0.06, -0.55, 0.05, 0.05, 1.5, 0x2a2a30); for (const q of [-1, 1]) t.box(q * 0.55, d.roof + 0.06, 0.3, 0.26, 0.18, 0.1, 0xfff2c8); }
  if (type === 'van') { p.box(0, d.belt - 0.02, -0.95, d.W * 0.9, d.roof - d.belt - 0.02, 2.95, 0xffffff); }
  if (type === 'pickup') { t.box(0, d.belt - 0.04, -1.62, d.W * 0.78, 0.06, 1.65, 0x3a3230); for (const q of [-1, 1]) p.box(q * d.W * 0.44, d.belt - 0.03, -1.62, 0.1, 0.16, 1.75, 0xffffff); }
  if (type === 'coupe') { p.box(0, d.belt - 0.02, 1.5, 0.62, 0.11, 0.95, 0xffffff); for (const q of [-1, 1]) t.box(q * 0.3, d.belt + 0.005, 0.2, 0.2, 0.012, 0.1, 0xf6ead2); t.box(0, d.belt + 0.1, 1.9, 0.4, 0.03, 0.12, 0x1a1a1a); }
  if (type === 'sports') { p.box(0, d.belt + 0.14, -hl + 0.25, d.W * 0.86, 0.05, 0.34, 0xffffff); for (const q of [-1, 1]) t.box(q * 0.6, d.belt - 0.05, -hl + 0.25, 0.06, 0.2, 0.2, 0x222222); t.box(0, low - 0.02, hl - 0.05, d.W * 0.8, 0.12, 0.2, 0x222222); }
  if (type === 'taxi') { t.box(0, d.roof + 0.02, 0, 0.8, 0.22, 0.3, 0xfff6dc); for (const q of [-1, 1]) for (let i = 0; i < 12; i++) t.box(q * (hw + 0.004), 0.66 + (i % 2) * 0.08, -1.5 + i * 0.26, 0.03, 0.08, 0.13, 0x1d1a1a); }
  if (type === 'police') { for (const q of [-1, 1]) { t.box(q * (hw + 0.004), 0.42, 0.95, 0.03, 0.42, 1.0, 0x1f2c4c); t.box(q * (hw + 0.004), 0.42, -1.2, 0.03, 0.42, 1.2, 0x1f2c4c); } t.box(0, d.belt - 0.05, 1.55, d.W * 0.8, 0.07, 1.1, 0x1f2c4c); t.box(0, d.roof + 0.02, 0, 1.2, 0.05, 0.3, 0x222222); }
  t.box(0, low + 0.02, hl + 0.03, d.W * 0.96, 0.15, 0.14, type === 'sports' ? 0x2a2a30 : 0xd9d3c8); t.box(0, low + 0.05, -hl - 0.03, d.W * 0.96, 0.15, 0.14, type === 'sports' ? 0x2a2a30 : 0xd9d3c8);
  t.box(0, d.belt - 0.36, hl + 0.005, d.W * 0.5, 0.15, 0.04, 0x1c1c20); t.box(0, low - 0.1, 0, d.W * 0.8, 0.2, d.L * 0.86, 0x1b181d); t.box(0, low + 0.2, -hl - 0.1, 0.5, 0.13, 0.02, 0xf3ead6);
  return [p.build(), t.build()];
}

const m = new THREE.Matrix4(), b = new THREE.Matrix4(), k = new THREE.Matrix4(), col = new THREE.Color(), e = new THREE.Euler();
export function initCars() {
  const pm = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 70, specular: 0x55463e }), tm = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 90, specular: 0x6a5a55 });
  for (const t of TYPES) {
    const [p, r] = model(t);
    for (const [store, geo, mat] of [[paintMesh, p, pm], [trimMesh, r, tm]] as const) { const i = new THREE.InstancedMesh(geo, mat, CAP); i.frustumCulled = false; i.castShadow = true; i.receiveShadow = store === paintMesh; i.setColorAt(0, col.set(0xffffff)); store[t] = i; scene.add(i); }
  }
  const w = new Geo(); w.add(new THREE.CylinderGeometry(0.36, 0.36, 0.26, 12), 0x201c22, 0, 0, 0, 0, 0, Math.PI / 2);
  for (const q of [-1, 1]) w.add(new THREE.CylinderGeometry(0.2, 0.2, 0.02, 8), 0xcfc8bc, q * 0.135, 0, 0, 0, 0, Math.PI / 2);
  wheels = new THREE.InstancedMesh(w.build(), new THREE.MeshLambertMaterial({ vertexColors: true }), CAP * 9); wheels.castShadow = true;
  glow = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), CAP * 14); glow.setColorAt(0, col);
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!, a = g.createLinearGradient(0, 64, 0, 0); a.addColorStop(0, 'rgba(255,225,170,.9)'); a.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = a; g.beginPath(); g.moveTo(24, 64); g.lineTo(40, 64); g.lineTo(62, 0); g.lineTo(2, 0); g.fill();
  beams = new THREE.InstancedMesh(new THREE.PlaneGeometry(8, 13).rotateX(-Math.PI / 2).rotateY(Math.PI).translate(0, 0.07, 6.5), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), CAP * 2);
  for (const i of [wheels, glow, beams]) { i.frustumCulled = false; scene.add(i); }
}

export function drawCars(list: Car[], time: number) {
  const n = {} as Record<CarType, number>; for (const t of TYPES) n[t] = 0; let nw = 0, ng = 0, nb = 0; const night = env.night > 0.25;
  const lamp = (x: number, y: number, z: number, sx: number, sy: number, sz: number, c: number) => { k.makeScale(sx, sy, sz).setPosition(x, y, z).premultiply(b); glow.setMatrixAt(ng, k); glow.setColorAt(ng++, col.set(c)); };
  for (const c of list) {
    const d = c.def, i = n[c.type]; if (i >= CAP || ng > CAP * 14 - 6 || nw > CAP * 9 - 4 || nb >= CAP * 2) continue; n[c.type]++;
    b.makeRotationFromEuler(e.set(c.pitch + c.tiltX, c.h, c.roll + c.tiltZ, 'YXZ')).setPosition(c.x, c.y + c.lift, c.z);
    paintMesh[c.type].setMatrixAt(i, b); trimMesh[c.type].setMatrixAt(i, b); col.set(c.wreck ? 0x2a2422 : c.paint); if (!c.wreck && c.hp < d.hp * 0.5) col.multiplyScalar(0.72); paintMesh[c.type].setColorAt(i, col); trimMesh[c.type].setColorAt(i, col.set(c.wreck ? 0x554a48 : 0xffffff));
    const ax = d.L / 2 * 0.63;
    for (const q of [-1, 1]) for (const f of [1, -1]) { m.makeRotationFromEuler(e.set(c.spin, f > 0 ? -c.steer * 0.45 : 0, 0, 'YXZ')).setPosition(q * (d.W / 2 - 0.1), 0.36, f * ax).premultiply(b); wheels.setMatrixAt(nw++, m); }
    if (!c.wreck) {
      const on = c.driver && night, brake = c.driver && c.throttle < -0.1, y = d.belt - 0.29;
      for (const q of [-1, 1]) { lamp(q * d.W * 0.36, y, d.L / 2 - 0.01, 0.34, 0.15, 0.08, on ? 0xfff2c8 : 0xe8e0cc); lamp(q * d.W * 0.37, y, -d.L / 2 + 0.01, 0.36, 0.13, 0.08, brake ? 0xff2a1a : on ? 0xc41f16 : 0x7a1a16); }
      if (c.type === 'police') { const o = c.siren && Math.floor(time * 7) % 2; lamp(-0.32, d.roof + 0.13, 0, 0.5, 0.16, 0.24, c.siren && !o ? 0xff2a2a : 0x7a2020); lamp(0.32, d.roof + 0.13, 0, 0.5, 0.16, 0.24, c.siren && o ? 0x3a8aff : 0x1f3a7a); }
      if (on) { m.makeRotationFromEuler(e.set(c.tiltX, c.h, 0, 'YXZ')).setPosition(c.x + Math.sin(c.h) * d.L / 2, c.y + 0.08 - Math.sin(c.tiltX) * d.L / 2, c.z + Math.cos(c.h) * d.L / 2); beams.setMatrixAt(nb++, m); }
    }
  }
  for (const t of TYPES) for (const s of [paintMesh[t], trimMesh[t]]) { s.count = n[t]; s.instanceMatrix.needsUpdate = true; s.instanceColor!.needsUpdate = true; }
  wheels.count = nw; glow.count = ng; beams.count = nb; wheels.instanceMatrix.needsUpdate = glow.instanceMatrix.needsUpdate = beams.instanceMatrix.needsUpdate = true; glow.instanceColor!.needsUpdate = true;
}

/* ------------------------------------------------------------------ arcade handling */

const pt = { x: 0, z: 0 };
const probeCache = new Map<CarDef, number[]>();
/** Circles along the body, enough of them that long vehicles have no gaps. */
function probes(d: CarDef) { let l = probeCache.get(d); if (!l) { const n = Math.max(3, Math.round(d.L / d.W * 1.1)), e = d.L / 2 - d.W * 0.42; l = Array.from({ length: n }, (_, i) => -e + (2 * e * i) / (n - 1)); probeCache.set(d, l); } return l; }
/** Follows the road surface, leaves it over a crest taken fast enough, and lands again. */
function climb(c: Car, dt: number, onHit: (c: Car, v: number) => void) {
  const g = surfaceY(c.x, c.z, c.y), s = Math.sin(c.h), q = Math.cos(c.h), l = c.def.L * 0.32, w = c.def.W * 0.42;
  if (c.air) { c.vy -= 21 * dt; c.y += c.vy * dt; if (c.y <= g) { c.y = g; c.air = false; if (c.vy < -9) onHit(c, Math.min(9, -c.vy * 0.45)); c.vy = 0; } }
  else { const by = c.y + (c.vy - 21 * dt) * dt; if (by > g + 0.05) { c.air = true; c.y = by; c.vy -= 21 * dt; } else { c.vy = lerp(c.vy, clamp((g - c.y) / dt, -14, 11), ease(14, dt)); c.y = g; } }
  if (!c.air) { const r = c.y + 0.8, f = surfaceY(c.x + s * l, c.z + q * l, r), b = surfaceY(c.x - s * l, c.z - q * l, r), a = surfaceY(c.x + q * w, c.z - s * w, r), o = surfaceY(c.x - q * w, c.z + s * w, r), k = ease(16, dt); c.tiltX = lerp(c.tiltX, clamp(-Math.atan2(f - b, l * 2), -0.6, 0.6), k); c.tiltZ = lerp(c.tiltZ, clamp(Math.atan2(a - o, w * 2), -0.5, 0.5), k); }
  else c.tiltX = lerp(c.tiltX, clamp(-Math.atan2(c.vy, Math.max(6, c.speed)), -0.4, 0.4), ease(1.6, dt));
  c.lift = lerp(c.lift, g > c.y - 0.1 && c.y < 90 ? (surfaceY(c.x, c.z, -99) >= c.y - 0.05 ? kerbAt(c.x, c.z) : 0) : 0, ease(14, dt));
}
/** Moves the car one step. `onHit` receives the impact speed for walls. */
export function driveCar(c: Car, dt: number, onHit: (c: Car, v: number) => void) {
  const d = c.def, live = c.driver && !c.wreck; let th = live ? c.throttle : 0; const st = live ? c.turn : 0, hb = live ? c.hand : false;
  const s = Math.sin(c.h), q = Math.cos(c.h); let vf = c.vx * s + c.vz * q, vl = -c.vx * q + c.vz * s;
  if (c.hp < d.hp * 0.25) th *= 0.65; if (c.air) th = 0;
  if (!c.air && c.speed > 0.4) vf += Math.sin(c.tiltX) * 6.5 * dt;                        // hills slow you going up and pull you down
  let a = 0;
  if (th > 0) a = vf < -0.5 ? 26 : d.acc * 1.25 * th * Math.max(0, 1 - vf / d.max);
  else if (th < 0) a = vf > 0.5 ? -28 : -9 * -th * Math.max(0, 1 + vf / 9);
  vf += a * dt; vf *= Math.exp(-(live ? (th === 0 ? 0.55 : 0.08) : 2.2) * dt); if (hb) vf *= Math.exp(-0.9 * dt);
  vl *= Math.exp(-(hb ? 1.5 : d.grip) * dt);
  c.steer = lerp(c.steer, st, ease(9, dt));
  const rate = c.steer * d.turn * clamp(Math.abs(vf) / 7, 0, 1) * Math.sign(vf) / (1 + Math.abs(vf) * 0.022) * (hb ? 1.45 : 1);
  c.w = lerp(c.w, rate, ease(live ? 11 : 3, dt)); c.h -= c.w * dt;
  const s2 = Math.sin(c.h), q2 = Math.cos(c.h);
  // Keep some momentum pointing the old way so the tail slides
  const keep = 1 - ease(hb ? 1.2 : d.grip * 0.9, dt), ox = c.vx, oz = c.vz;
  c.vx = lerp(s2 * vf - q2 * vl, s * vf - q * vl, keep); c.vz = lerp(q2 * vf + s2 * vl, q * vf + s * vl, keep);
  if (Math.hypot(c.vx, c.vz) < 0.05 && !th) c.vx = c.vz = 0;
  c.x += c.vx * dt; c.z += c.vz * dt; c.spin += vf * dt / 0.36;
  climb(c, dt, onHit);
  const slip = Math.abs(vl), gx = (c.vx - ox) / dt, gz = (c.vz - oz) / dt;
  c.pitch = lerp(c.pitch, clamp(-(gx * s2 + gz * q2) * 0.0028, -0.05, 0.05), ease(8, dt)); c.roll = lerp(c.roll, clamp(-c.w * vf * 0.0035, -0.075, 0.075), ease(7, dt));
  if (live && !c.air && (slip > 3.2 || (hb && c.speed > 6)) && Math.abs(vf) > 3) for (const o of [-1, 1]) {
    const wx = c.x - s2 * d.L * 0.31 - q2 * o * (d.W / 2 - 0.1), wz = c.z - q2 * d.L * 0.31 + s2 * o * (d.W / 2 - 0.1);
    skidMark(wx, floorY(wx, wz, c.y + 0.5), wz, Math.atan2(c.vx, c.vz), Math.max(0.3, c.speed * dt * 1.4), c.tiltX); if (Math.random() < 0.35) puff(wx, c.y + 0.2, wz, 0xd9cdc4, { vy: 0.7, s: 0.15, grow: 0.65, max: 0.6 });
  }
  // Buildings: three circles along the body
  if (c.speed > 0.01 || c.bump > 0) for (const o of probes(d)) {
    pt.x = c.x + Math.sin(c.h) * o; pt.z = c.z + Math.cos(c.h) * o; const bx = pt.x, bz = pt.z;
    if (!pushOut(pt, d.W * 0.5, c.y)) continue;
    c.x += pt.x - bx; c.z += pt.z - bz; const vn = c.vx * hit.nx + c.vz * hit.nz;
    if (vn < 0) { c.vx -= hit.nx * vn * 1.3; c.vz -= hit.nz * vn * 1.3; const f = Math.exp(-2.2 * dt); c.vx *= f; c.vz *= f;
      c.w += clamp((Math.sin(c.h) * hit.nz - Math.cos(c.h) * hit.nx) * o * vn * -0.12, -2, 2); if (vn < -4) onHit(c, -vn); }
  }
  c.x = clamp(c.x, WORLD.x0 + 6, WORLD.x1 - 6); c.z = clamp(c.z, WORLD.z0 + 40, WORLD.z1 - 6);
  c.bump = Math.max(0, c.bump - dt);
  if (c.speed > 2.5) propsNear(c.x + Math.sin(c.h) * d.L * 0.3, c.z + Math.cos(c.h) * d.L * 0.3, d.W * 0.6, p => { if (!p.down && Math.abs(p.y - c.y) < 2) { knock(p, c.vx, c.vz); const f = heavy(p.kind) ? 0.55 : 0.9; c.vx *= f; c.vz *= f; onHit(c, p.kind === 'palm' ? 5 : 1); } });
}

/** Resolves car against car. Returns the closing speed, or 0. */
export function collideCars(a: Car, c: Car): number {
  const dx = c.x - a.x, dz = c.z - a.z; const far = (a.def.L + c.def.L) / 2 + 1; if (dx * dx + dz * dz > far * far || Math.abs(a.y - c.y) > 2.2) return 0; let worst = 0;
  for (const i of probes(a.def)) for (const j of probes(c.def)) {
    const ax = Math.sin(a.h) * i, az = Math.cos(a.h) * i, bx = Math.sin(c.h) * j, bz = Math.cos(c.h) * j;
    let nx = c.x + bx - a.x - ax, nz = c.z + bz - a.z - az; const d = Math.hypot(nx, nz) || 0.01, r = (a.def.W + c.def.W) * 0.5; if (d >= r) continue;
    nx /= d; nz /= d; const o = (r - d) / 2; a.x -= nx * o; a.z -= nz * o; c.x += nx * o; c.z += nz * o; a.bump = c.bump = 0.3;
    const rv = (c.vx - a.vx) * nx + (c.vz - a.vz) * nz; if (rv >= 0) continue;
    const imp = -rv * 0.62; a.vx -= nx * imp; a.vz -= nz * imp; c.vx += nx * imp; c.vz += nz * imp;
    a.w += clamp((ax * nz - az * nx) * imp * 0.1, -1.5, 1.5); c.w -= clamp((bx * nz - bz * nx) * imp * 0.1, -1.5, 1.5); worst = Math.max(worst, -rv);
  }
  return worst;
}
/** Is a person touching this car's body? */
export function touches(c: Car, p: Person, pad = 0.35) {
  if (Math.abs(p.y - c.y) > 2) return null; const dx = p.x - c.x, dz = p.z - c.z, f = dx * Math.sin(c.h) + dz * Math.cos(c.h), l = -dx * Math.cos(c.h) + dz * Math.sin(c.h);
  return Math.abs(f) < c.def.L / 2 + pad && Math.abs(l) < c.def.W / 2 + pad ? { f, l } : null;
}
