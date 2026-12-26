import * as THREE from 'three';
import { type WeaponId } from './config';
import type { Car } from './cars';
import { scene } from './gfx';
import { clamp, pick, rnd } from './math';

export type Side = 'player' | 'civ' | 'gang' | 'cop';
export interface Look { skirt?: boolean; long?: boolean; coat: number; legs: number; skin: number; hair: number; hat: number; shoes: number; tie: number; big: number }

export class Person {
  y = 0; vy = 0; vx = 0; vz = 0; speed = 0; phase = rnd(6);
  hp: number; max: number;
  dead = false; deadT = 0; down = 0; fall = 0;            // `down`: seconds left on the ground
  weapon: WeaponId = 'fists'; cool = 0; swing = 0; aim = 0;
  hostile = false;                                       // fights the player's side on sight
  panic = 0; foe: Person | null = null;
  car: Car | null = null;
  gang = -1; district = -1; mission = false; boss = false; crew = false;
  home: { x: number; z: number } | null = null;
  // walking / navigation scratch state
  blk = -1; we = -1; ws = 0; wd = 1; side2 = 1; corner = 0; cw = 1; think = 0; dodge = 0; dodgeDir = 1; gx = 0; gz = 0; hold = false;
  drop = 0; name = ''; gone = false; accuracy = 1;
  constructor(public side: Side, public x: number, public z: number, public h: number, public look: Look, hp = 60) { this.hp = this.max = hp; }
}

const SKIN = [0xf0c6a0, 0xd9a074, 0xb67c52, 0x8a5a3c, 0x633f2b, 0xe8b48c], HAIR = [0x241a1a, 0x4a2f22, 0x7a4a2a, 0xb9813f, 0x8a8a8a, 0x2f2330];
const SHIRTS = [0xf2e6cf, 0xe8553a, 0x2f8f8f, 0xf0b23a, 0x9a4f6e, 0x5b7fa8, 0x7d9a5a, 0xf7a68c, 0xffffff], LEGS = [0x3d4a63, 0x5a4636, 0xc9b48f, 0x2c2a33, 0x7a5a4a, 0x8f9aa8];
export const civLook = (): Look => ({ coat: pick(SHIRTS), legs: pick(LEGS), skin: pick(SKIN), hair: pick(HAIR), hat: Math.random() < 0.15 ? pick(SHIRTS) : 0, shoes: pick([0x2f2626, 0xf4ead8, 0x7a4a2a]), tie: Math.random() < 0.15 ? 0x7a2f3a : 0, big: rnd(0.9, 1.06), skirt: Math.random() < 0.3, long: Math.random() < 0.4 });
export const gangLook = (coat: number, boss = false): Look => ({ coat, legs: 0x2a2530, skin: pick(SKIN), hair: pick(HAIR), hat: boss ? 0xf4ead8 : Math.random() < 0.5 ? coat : 0, shoes: 0x1e1a1e, tie: boss ? 0xffffff : 0, big: boss ? 1.14 : rnd(1, 1.07) });
export const copLook = (): Look => ({ coat: 0x35507c, legs: 0x22304c, skin: pick(SKIN), hair: pick(HAIR), hat: 0x22304c, shoes: 0x17171c, tie: 0x141c2c, big: 1.03 });

/* Every body part of every person is one instance of a shared mesh, so a crowd is five draw calls. */
type Part = 'limb' | 'box' | 'torso' | 'head' | 'hair';
const CAP: Record<Part, number> = { limb: 860, box: 620, torso: 150, head: 90, hair: 190 };
/** Gun shapes as boxes along the forearm: [distance, drop, width, length, height, colour]. */
const INK = 0x24222a, WOOD = 0x8a5a3a, STEEL = 0x6f737c;
const MODEL: Partial<Record<WeaponId, number[][]>> = {
  knife: [[0.12, 0, 0.03, 0.24, 0.05, 0xd5d8dc]], pistol: [[0.12, 0.05, 0.05, 0.24, 0.075, INK], [0.02, -0.03, 0.045, 0.07, 0.14, INK]], revolver: [[0.17, 0.05, 0.045, 0.34, 0.06, STEEL], [0.06, 0.04, 0.09, 0.1, 0.09, STEEL], [0.02, -0.04, 0.05, 0.08, 0.15, WOOD]],
  smg: [[0.18, 0.05, 0.06, 0.42, 0.09, INK], [0.16, -0.1, 0.05, 0.07, 0.26, INK], [0.02, -0.04, 0.045, 0.07, 0.14, INK]], shotgun: [[0.4, 0.05, 0.05, 0.78, 0.06, INK], [0.36, -0.01, 0.07, 0.26, 0.07, WOOD], [-0.1, 0, 0.055, 0.26, 0.11, WOOD]],
  rifle: [[0.34, 0.05, 0.055, 0.74, 0.07, INK], [0.3, 0.02, 0.07, 0.24, 0.1, WOOD], [0.16, -0.12, 0.05, 0.1, 0.26, INK], [-0.12, 0.01, 0.055, 0.26, 0.12, WOOD], [0.1, 0.12, 0.03, 0.16, 0.04, INK]],
  lmg: [[0.45, 0.05, 0.06, 0.95, 0.07, INK], [0.2, 0.04, 0.12, 0.4, 0.13, 0x3d4238], [0.22, -0.14, 0.16, 0.18, 0.2, 0x4d5a3a], [-0.12, 0, 0.07, 0.28, 0.13, INK]], sniper: [[0.52, 0.05, 0.04, 1.1, 0.045, INK], [0.1, 0.01, 0.06, 0.56, 0.09, WOOD], [0.16, 0.14, 0.06, 0.3, 0.06, INK]],
  grenade: [[0.04, 0, 0.12, 0.13, 0.12, 0x4d5a3a]], launcher: [[0.2, 0.14, 0.15, 1.25, 0.15, 0x4d5a3a], [0.84, 0.14, 0.2, 0.14, 0.2, 0x8a4a34], [0.05, 0, 0.05, 0.08, 0.16, INK]],
};
const mesh = {} as Record<Part, THREE.InstancedMesh>, count: Record<Part, number> = { limb: 0, box: 0, torso: 0, head: 0, hair: 0 };
const col = new THREE.Color(), e = new THREE.Euler(), sc = new THREE.Matrix4();
const root = new THREE.Matrix4(), body = new THREE.Matrix4(), j1 = new THREE.Matrix4(), j2 = new THREE.Matrix4(), j3 = new THREE.Matrix4();

export function initPeople() {
  const torso = new THREE.CylinderGeometry(0.5, 0.39, 1, 8).translate(0, 0.5, 0);
  const g: Record<Part, THREE.BufferGeometry> = {
    limb: new THREE.CylinderGeometry(0.5, 0.4, 1, 7).translate(0, -0.5, 0), box: new THREE.BoxGeometry(1, 1, 1), torso,
    head: new THREE.IcosahedronGeometry(0.5, 1), hair: new THREE.SphereGeometry(0.5, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.55),
  };
  for (const k of Object.keys(g) as Part[]) {
    const m = new THREE.InstancedMesh(g[k], new THREE.MeshLambertMaterial(), CAP[k]); m.frustumCulled = false; m.castShadow = true; m.setColorAt(0, col); mesh[k] = m; scene.add(m);
  }
}
const joint = (out: THREE.Matrix4, parent: THREE.Matrix4, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => { sc.makeRotationFromEuler(e.set(rx, ry, rz)).setPosition(x, y, z); return out.multiplyMatrices(parent, sc); };
function put(k: Part, parent: THREE.Matrix4, x: number, y: number, z: number, sx: number, sy: number, sz: number, c: number) {
  const i = count[k]; if (i >= CAP[k]) return; count[k]++;
  sc.makeScale(sx, sy, sz).setPosition(x, y, z).premultiply(parent); mesh[k].setMatrixAt(i, sc); mesh[k].setColorAt(i, col.set(c));
}

export function animatePerson(p: Person, dt: number) {
  p.phase += dt * (2.5 + p.speed * 1.75); p.swing = Math.max(0, p.swing - dt * 3.2); p.aim = Math.max(0, p.aim - dt);
  const t = p.dead || p.down > 0 ? 1 : 0; p.fall += clamp(t - p.fall, -dt * 2.2, dt * 4.5);
}

function draw(p: Person) {
  const L = p.look, f = p.fall, s = L.big; e.set(0, 0, 0);
  root.makeRotationY(p.h).setPosition(p.x, p.y + f * 0.17, p.z); sc.makeScale(s, s, s); root.multiply(sc);
  if (f > 0) { sc.makeRotationX(-f * Math.PI / 2); root.multiply(sc); }
  const run = clamp(p.speed / 6, 0, 1), amp = Math.min(0.95, p.speed * 0.2), sw = Math.sin(p.phase) * amp, bob = Math.abs(Math.cos(p.phase)) * 0.05 * run + Math.sin(p.phase * 0.4) * 0.006;
  joint(body, root, 0, 0.92 + bob, 0, run * 0.22);
  for (const d of [-1, 1]) {
    const a = sw * d, knee = Math.max(0, -Math.cos(p.phase) * d) * amp * 1.25 + 0.05;
    joint(j1, root, d * 0.1, 0.94 + bob, 0, -a); put('limb', j1, 0, 0, 0, 0.185, 0.47, 0.19, L.legs);
    joint(j2, j1, 0, -0.44, 0, knee); put('limb', j2, 0, 0, 0, 0.15, 0.44, 0.155, L.legs); put('box', j2, 0, -0.45, 0.05, 0.12, 0.09, 0.28, L.shoes);
  }
  put('torso', body, 0, -0.05, 0, 0.47, 0.6, 0.29, L.coat); put('box', body, 0, -0.03, 0, 0.35, 0.13, 0.23, L.legs);
  if (L.tie) put('box', body, 0, 0.36, 0.115, 0.07, 0.3, 0.05, L.tie);
  joint(j3, body, 0, 0.72, 0.02, -run * 0.15); put('limb', body, 0, 0.62, 0, 0.13, 0.12, 0.13, L.skin); put('head', j3, 0, 0.02, 0, 0.27, 0.32, 0.3, L.skin); put('hair', j3, 0, 0.055, -0.025, 0.31, 0.3, 0.33, L.hair);
  if (L.hat) { put('hair', j3, 0, 0.1, 0, 0.35, 0.26, 0.37, L.hat); put('box', j3, 0, 0.12, 0.17, 0.28, 0.025, 0.2, L.hat); }
  if (L.skirt) put('hair', body, 0, -0.3, 0, 0.6, 0.84, 0.46, L.coat); if (L.long) put('hair', j3, 0, -0.05, -0.07, 0.36, 0.42, 0.3, L.hair);
  const armed = p.weapon !== 'fists', gun = armed && p.weapon !== 'bat' && p.weapon !== 'knife' && p.weapon !== 'grenade', short = p.weapon === 'pistol' || p.weapon === 'revolver', aiming = p.aim > 0 && gun && !p.dead;
  for (const d of [-1, 1]) {                             // d = 1 is the left side of the model
    let up = -sw * -d * 0.9, fore = -0.35 - run * 0.9, out = d * 0.1, yaw = 0; const right = d === -1;
    if (aiming) { if (right) { up = -1.5; fore = -0.06; out = 0; } else if (!short) { up = -1.15; fore = -0.5; yaw = 0; out = -0.5; } }
    else if (p.swing > 0 && right) { const k = Math.sin(p.swing * Math.PI); if (p.weapon === 'bat' || p.weapon === 'grenade') { up = -2.6 + (1 - p.swing) * 2.3; fore = -0.4; } else { up = -1.45 * k - 0.2; fore = -1.5 * (1 - k); } }
    if (p.panic > 0 && p.side === 'civ' && !p.dead) { up = -2.7; fore = -0.4; }
    joint(j1, body, d * 0.27, 0.49, 0, up, yaw, out); put('limb', j1, 0, 0, 0, 0.145, 0.33, 0.15, L.coat);
    joint(j2, j1, 0, -0.3, 0, fore); put('limb', j2, 0, 0, 0, 0.12, 0.27, 0.12, L.coat); put('box', j2, 0, -0.31, 0, 0.09, 0.11, 0.1, L.skin);
    if (right && armed && !(p.dead && f > 0.9)) {
      if (p.weapon === 'bat') put('box', j2, 0, -0.34, 0.36, 0.06, 0.06, 0.85, 0xc79255);
      else for (const [a, b, w, l, h, c] of MODEL[p.weapon] ?? []) put('box', j2, 0, -0.32 - a, b, w, l, h, c);
    }
  }
}

export function drawPeople(list: Person[], cx: number, cz: number) {
  for (const k of Object.keys(count) as Part[]) count[k] = 0;
  for (const p of list) if (!p.car && Math.abs(p.x - cx) < 125 && Math.abs(p.z - cz) < 125) draw(p);
  for (const k of Object.keys(count) as Part[]) { const m = mesh[k]; m.count = count[k]; m.instanceMatrix.needsUpdate = true; m.instanceColor!.needsUpdate = true; }
}
