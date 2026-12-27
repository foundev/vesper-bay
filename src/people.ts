import * as THREE from 'three';
import { ARM, BONES, CHEST, FOOT, FORE, HAND, HEAD, PELVIS, SHIN, THIGH, bodyMesh, hairMesh, hatMesh, pivots, type Build, type HairStyle, type HatStyle, type Outfit } from './body';
import { type WeaponId } from './config';
import type { Car } from './cars';
import { Geo } from './geo';
import { camera, scene } from './gfx';
import { angDiff, clamp, ease, lerp, pick, rnd } from './math';

export type Side = 'player' | 'civ' | 'gang' | 'cop';
export interface Look { build: Build; fit: Outfit; hairS: HairStyle; hatS: HatStyle | null; beard: 'beard' | 'stubble' | 'moustache' | null; coat: number; under: number; legs: number; shoes: number; skin: number; hair: number; accent: number; big: number }

export class Person {
  y = 0; vy = 0; vx = 0; vz = 0; speed = 0; phase = rnd(6);
  hp: number; max: number;
  dead = false; deadT = 0; down = 0; fall = 0;            // `down`: seconds left on the ground
  weapon: WeaponId = 'fists'; cool = 0; swing = 0; aim = 0;
  pitch = 0; kick = 0; aimK = 0; lean = 0; face = Math.random() < 0.35 ? 1 : -1; punch = 1; seed = rnd(100);   // pose state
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

/* ------------------------------------------------------------------ who people are */

export const SKINS = [0xf2cbaa, 0xe3ae85, 0xc98d62, 0xa56b45, 0x7a4a30, 0x55331f, 0xecbd98], HAIRS = [0x1d1517, 0x33211b, 0x5a3622, 0x8c5a30, 0xc99a55, 0x9a3f22, 0x9b979a];
const TOPS = [0xf2e6cf, 0xe8553a, 0x2f8f8f, 0xf0b23a, 0x9a4f6e, 0x5b7fa8, 0x7d9a5a, 0xf7a68c, 0xffffff, 0x3b4a5c, 0xb86b4a], PANTS = [0x3d4a63, 0x2c3850, 0x5a4636, 0xb9a27c, 0x2c2a33, 0x7a5a4a, 0x7d8a99], SUITS = [0x2f3447, 0x55504e, 0x6b4a3a, 0x7d8590, 0x3a4a42, 0xc9b894], SHOE = [0xf4ead8, 0x2f2626, 0xffffff, 0x7a4a2a, 0xc94a34];
const MEN: HairStyle[] = ['crop', 'crop', 'swept', 'swept', 'buzz', 'afro', 'bald', 'long'], WOMEN: HairStyle[] = ['long', 'long', 'tail', 'tail', 'bob', 'bob', 'afro', 'swept'], R = () => Math.random();
const someone = (): Pick<Look, 'build' | 'hairS' | 'beard' | 'skin' | 'hair' | 'big'> => { const w = R() < 0.48, b: Build = w ? 1 : R() < 0.24 ? 2 : 0; return { build: b, hairS: pick(w ? WOMEN : MEN), beard: w || R() < 0.5 ? null : pick(['beard', 'stubble', 'stubble', 'moustache'] as const), skin: pick(SKINS), hair: pick(HAIRS), big: w ? rnd(0.92, 0.98) : rnd(0.97, 1.05) }; };
export const civLook = (): Look => { const p = someone(), f: Outfit = p.build === 1 ? pick(['dress', 'dress', 'tee', 'tank', 'jacket', 'shirt', 'hoodie']) : pick(['tee', 'tee', 'shirt', 'jacket', 'suit', 'hoodie', 'tank']); return { ...p, fit: f, hatS: R() < 0.13 && p.hairS !== 'afro' ? pick(['cap', 'beanie', 'fedora'] as const) : null, coat: f === 'suit' ? pick(SUITS) : pick(TOPS), under: pick([0xffffff, 0xf2e6cf, 0x2f2b33, 0x9fc0d0]), legs: 0, shoes: f === 'suit' ? 0x2a1d1a : pick(SHOE), accent: pick([0xb5302c, 0x2f6f8c, 0xf0b23a, 0x5a2f4a, 0x2f2b33]), ...(f === 'suit' ? {} : { legs: pick(PANTS) }) }; };
/** Gang members share a colour, never a uniform: jackets, hoodies and vests in the crew's shade. */
export const gangLook = (coat: number, boss = false): Look => { const p = someone(); if (boss) return { ...p, build: 2, hairS: 'swept', beard: 'moustache', fit: 'suit', hatS: 'fedora', coat: 0xf4ead8, legs: 0xf4ead8, under: 0x3a1420, accent: 0xf4ead8, shoes: 0x3a2018, big: 1.1 }; const f = pick(['jacket', 'jacket', 'hoodie', 'tank', 'shirt'] as Outfit[]), hat = R() < 0.45 && p.hairS !== 'afro' ? pick(['cap', 'beanie'] as const) : null; return { ...p, fit: f, hatS: hat, coat, under: pick([0x1f1c22, 0xf4ead8, 0x4a4650]), legs: pick([0x2a2530, 0x34384a, 0x3f352f]), shoes: pick([0x1e1a1e, 0xf4ead8]), accent: coat, big: p.big + 0.02 }; };
export const copLook = (): Look => ({ ...someone(), fit: 'cop', hatS: R() < 0.8 ? 'police' : null, coat: 0x4a6a9c, under: 0xffffff, legs: 0x222c46, shoes: 0x141418, accent: 0x1b2540, big: rnd(0.98, 1.04) });

/* ------------------------------------------------------------------ drawing: every person shares one bone texture

   Each figure is a skinned mesh, but all figures wearing the same thing are drawn in one call.
   A row of the texture holds one person's 15 bone matrices and their colours. */

const ROWS = 96, COLS = BONES * 3 + 8, data = new Float32Array(ROWS * COLS * 4), rigTex = new THREE.DataTexture(data, COLS, ROWS, THREE.RGBAFormat, THREE.FloatType);
const HEADER = `attribute vec3 tint; attribute vec4 rig; attribute float who; uniform highp sampler2D bones;
mat4 boneAt(float b){ int x = int(b+.5)*3, y = int(who+.5); vec4 p = texelFetch(bones, ivec2(x,y),0), q = texelFetch(bones, ivec2(x+1,y),0), r = texelFetch(bones, ivec2(x+2,y),0); return transpose(mat4(p,q,r,vec4(0.,0.,0.,1.))); }
`, SETUP = `void main() { mat4 rigM = boneAt(rig.x); if (rig.z > .001) rigM = rigM*(1.-rig.z) + boneAt(rig.y)*rig.z;`;
function patch(m: THREE.Material, lit: boolean) {
  m.onBeforeCompile = s => {
    s.uniforms.bones = { value: rigTex }; s.vertexShader = HEADER + s.vertexShader.replace('void main() {', SETUP).replace('#include <begin_vertex>', 'vec3 transformed = (rigM*vec4(position,1.)).xyz;');
    if (lit) { s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal = mat3(rigM)*normal;').replace('void main() {', 'varying vec3 cloth; void main() { cloth = tint*texelFetch(bones, ivec2(' + BONES * 3 + ' + int(rig.w+.5), int(who+.5)),0).rgb;'); s.fragmentShader = 'varying vec3 cloth;\n' + s.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb *= cloth;').replace('#include <opaque_fragment>', 'float edge = 1.-abs(dot(normalize(vViewPosition), normal)); outgoingLight += (outgoingLight*.55 + diffuseColor.rgb*.05)*edge*edge*edge;\n#include <opaque_fragment>'); }
  }; m.customProgramCacheKey = () => (lit ? 'person' : 'person-shadow'); return m;
}
let skinMat: THREE.Material, shadowMat: THREE.Material;
interface Piece { mesh: THREE.Mesh; who: THREE.InstancedBufferAttribute; n: number }
const pieces = new Map<string, Piece>();
function piece(kind: string, hi: boolean): Piece {
  const key = kind + (hi ? '+' : '-'); let p = pieces.get(key); if (p) return p; const [t, a, b] = kind.split(':'), g = (t === 'body' ? bodyMesh(+a as Build, b as Outfit, hi) : t === 'hair' ? hairMesh(a as HairStyle, hi) : hatMesh(a as HatStyle, hi)) as THREE.InstancedBufferGeometry;
  const who = new THREE.InstancedBufferAttribute(new Float32Array(ROWS), 1); who.setUsage(THREE.DynamicDrawUsage); g.setAttribute('who', who); g.instanceCount = 0; const mesh = new THREE.Mesh(g, skinMat); mesh.customDepthMaterial = shadowMat; mesh.frustumCulled = false; mesh.castShadow = true; mesh.receiveShadow = false; mesh.matrixAutoUpdate = false; scene.add(mesh); p = { mesh, who, n: 0 }; pieces.set(key, p); return p;
}
const wear = (kind: string, hi: boolean, row: number) => { const p = piece(kind, hi); if (p.n < ROWS) p.who.array[p.n++] = row; };

/* ------------------------------------------------------------------ guns: modelled along +z with the grip at the origin */

const INK = 0x26242c, DARK = 0x17161b, WOOD = 0x8a5532, STEEL = 0x8b9099, OLIVE = 0x4f5a3c, guns = {} as Partial<Record<WeaponId, THREE.InstancedMesh>>;
/** Where the off hand goes, and how the weapon is carried. */
const HOLD: Partial<Record<WeaponId, { left: [number, number, number]; two: boolean }>> = { pistol: { left: [0.012, -0.035, -0.012], two: false }, revolver: { left: [0.012, -0.035, -0.012], two: false }, smg: { left: [0.01, -0.03, 0.2], two: true }, shotgun: { left: [0, -0.01, 0.36], two: true }, rifle: { left: [0, -0.005, 0.31], two: true }, lmg: { left: [0.01, 0, 0.34], two: true }, sniper: { left: [0, -0.005, 0.33], two: true }, launcher: { left: [0, 0.01, 0.27], two: true } };
function buildGuns() {
  const make = (w: WeaponId, f: (g: Geo, barrel: (y: number, z0: number, z1: number, r: number, c: number, x?: number) => void, block: (y: number, z: number, w: number, h: number, d: number, c: number, tilt?: number) => void) => void) => {
    const g = new Geo(); f(g, (y, z0, z1, r, c, x = 0) => g.add(new THREE.CylinderGeometry(r, r, z1 - z0, 9).rotateX(Math.PI / 2), c, x, y, (z0 + z1) / 2), (y, z, bw, h, d, c, tilt = 0) => g.add(new THREE.BoxGeometry(bw, h, d), c, 0, y, z, tilt)); const m = new THREE.InstancedMesh(g.build(), new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 60, specular: 0x555560 }), 48); m.frustumCulled = false; m.castShadow = true; m.count = 0; guns[w] = m; scene.add(m);
  };
  make('pistol', (_, bar, box) => { box(0.052, 0.055, 0.026, 0.03, 0.18, INK); box(0.034, 0.05, 0.024, 0.016, 0.15, DARK); box(-0.008, -0.012, 0.026, 0.095, 0.042, DARK, 0.22); bar(0.054, 0.14, 0.152, 0.008, DARK); box(0.012, 0.042, 0.008, 0.006, 0.045, DARK); box(0.07, 0.135, 0.005, 0.008, 0.008, STEEL); });
  make('revolver', (g, bar, box) => { bar(0.058, 0.05, 0.235, 0.0105, STEEL); box(0.042, 0.13, 0.013, 0.014, 0.15, STEEL); g.add(new THREE.CylinderGeometry(0.0235, 0.0235, 0.05, 8).rotateX(Math.PI / 2), 0xa4a9b2, 0, 0.047, 0.03); box(0.045, 0.005, 0.02, 0.048, 0.05, STEEL); box(-0.012, -0.022, 0.028, 0.1, 0.042, WOOD, 0.32); box(0.075, 0.225, 0.005, 0.012, 0.012, DARK); });
  make('smg', (_, bar, box) => { box(0.05, 0.09, 0.036, 0.06, 0.28, INK); bar(0.052, 0.22, 0.33, 0.012, DARK); box(-0.012, 0, 0.028, 0.1, 0.044, DARK, 0.18); box(-0.055, 0.115, 0.024, 0.19, 0.036, DARK, -0.08); box(0.085, 0.09, 0.014, 0.014, 0.2, DARK); box(0.045, -0.13, 0.012, 0.018, 0.17, STEEL); box(0.01, -0.21, 0.02, 0.095, 0.014, STEEL); });
  make('shotgun', (_, bar, box) => { bar(0.058, 0.1, 0.74, 0.0135, INK); bar(0.03, 0.1, 0.62, 0.012, INK); box(0.045, 0.05, 0.034, 0.062, 0.2, STEEL); box(0.027, 0.37, 0.042, 0.042, 0.19, WOOD); box(0.012, -0.09, 0.03, 0.05, 0.13, WOOD, -0.35); box(-0.02, -0.24, 0.034, 0.1, 0.22, WOOD, -0.14); });
  make('rifle', (_, bar, box) => { box(0.05, 0.06, 0.036, 0.066, 0.26, INK); box(0.05, 0.3, 0.042, 0.048, 0.23, WOOD); bar(0.054, 0.4, 0.66, 0.0105, DARK); bar(0.085, 0.2, 0.44, 0.008, DARK); box(0.082, 0.62, 0.008, 0.05, 0.012, DARK); box(-0.015, -0.02, 0.028, 0.1, 0.042, WOOD, 0.3); box(-0.055, 0.135, 0.026, 0.12, 0.052, DARK, -0.22); box(-0.125, 0.168, 0.026, 0.08, 0.05, DARK, -0.5); box(0.02, -0.2, 0.034, 0.085, 0.24, WOOD, -0.1); });
  make('lmg', (g, bar, box) => { box(0.05, 0.1, 0.05, 0.085, 0.36, OLIVE); bar(0.055, 0.28, 0.78, 0.0145, INK); g.add(new THREE.CylinderGeometry(0.024, 0.024, 0.2, 8).rotateX(Math.PI / 2), DARK, 0, 0.055, 0.4); box(-0.055, 0.13, 0.1, 0.13, 0.14, OLIVE); box(-0.012, -0.03, 0.03, 0.1, 0.044, DARK, 0.2); box(0.035, -0.21, 0.04, 0.11, 0.24, DARK, -0.06); box(0.115, 0.12, 0.012, 0.03, 0.12, DARK); for (const d of [-1, 1]) g.beam(d * 0.012, 0.03, 0.62, d * 0.05, -0.12, 0.6, 0.011, STEEL); });
  make('sniper', (g, bar, box) => { box(0.022, 0.12, 0.038, 0.055, 0.56, WOOD); bar(0.056, 0.12, 0.92, 0.011, INK); box(0.052, 0.02, 0.034, 0.036, 0.22, STEEL); box(-0.02, -0.02, 0.03, 0.09, 0.045, WOOD, 0.4); box(-0.005, -0.22, 0.036, 0.1, 0.24, WOOD, -0.08); bar(0.108, -0.06, 0.2, 0.016, DARK); g.add(new THREE.CylinderGeometry(0.024, 0.017, 0.07, 10).rotateX(Math.PI / 2), DARK, 0, 0.108, 0.225); box(0.082, 0.0, 0.012, 0.03, 0.02, DARK); box(0.082, 0.14, 0.012, 0.03, 0.02, DARK); });
  make('launcher', (g, bar, box) => { bar(0.1, -0.5, 0.5, 0.048, OLIVE); g.add(new THREE.CylinderGeometry(0.05, 0.075, 0.14, 12, 1, true).rotateX(-Math.PI / 2), DARK, 0, 0.1, -0.55); g.add(new THREE.ConeGeometry(0.06, 0.2, 10).rotateX(Math.PI / 2), 0x9a4a30, 0, 0.1, 0.6); g.add(new THREE.CylinderGeometry(0.06, 0.04, 0.09, 10).rotateX(Math.PI / 2), 0x9a4a30, 0, 0.1, 0.46); box(-0.005, 0, 0.03, 0.1, 0.04, DARK, 0.2); box(0.02, 0.26, 0.03, 0.1, 0.035, WOOD, 0.1); g.box(0.055, 0.12, 0.05, 0.02, 0.09, 0.06, DARK); });
  make('knife', (g, _, box) => { box(0, 0.0, 0.022, 0.028, 0.11, DARK); box(0, 0.06, 0.014, 0.05, 0.014, STEEL); g.prism(0, -0.016, 0.155, 0.008, 0.18, 0.003, 0.11, 0.034, 0xd9dde2, { dz: -0.03 }); });
  make('bat', (g, bar) => { g.add(new THREE.CylinderGeometry(0.036, 0.017, 0.62, 10).rotateX(Math.PI / 2), 0xc79255, 0, 0, 0.42); bar(0, -0.09, 0.13, 0.0175, 0x3a2620); bar(0, -0.105, -0.085, 0.025, 0xc79255); g.add(new THREE.SphereGeometry(0.036, 10, 5), 0xc79255, 0, 0, 0.73); });
  make('grenade', (g, _, box) => { g.add(new THREE.SphereGeometry(0.036, 9, 7).scale(1, 1.25, 1), OLIVE, 0, 0, 0.03); box(0.05, 0.03, 0.022, 0.025, 0.022, STEEL); box(0.03, 0.062, 0.012, 0.06, 0.008, STEEL); });
}

export function initPeople() {
  rigTex.magFilter = rigTex.minFilter = THREE.NearestFilter; skinMat = patch(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), true); shadowMat = patch(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }), false); buildGuns();
}
/** Builds outfits a few at a time while nothing else is happening, so new faces never cause a hitch. */
const stock: [string, boolean][] = []; for (const hi of [false, true]) { for (const f of ['tee', 'jacket', 'suit', 'hoodie', 'shirt', 'tank', 'cop'] as Outfit[]) for (const b of [0, 1, 2]) stock.push([`body:${b}:${f}`, hi]); stock.push(['body:1:dress', hi]); for (const h of ['crop', 'swept', 'long', 'tail', 'afro', 'buzz', 'bob', 'beard', 'stubble', 'moustache']) stock.push([`hair:${h}`, hi]); for (const h of ['cap', 'fedora', 'police', 'beanie']) stock.push([`hat:${h}`, hi]); }
export function stockUp(n = 1) { for (let i = 0; i < n && stock.length; i++) { const [k, hi] = stock.shift()!; piece(k, hi); } return stock.length; }

/* ------------------------------------------------------------------ movement */

export function animatePerson(p: Person, dt: number) {
  p.phase += dt * (p.speed < 0.15 ? 2.2 : 2.9 + p.speed * 1.62); p.swing = Math.max(0, p.swing - dt * 3.2); if (p.swing === 0 && p.cool <= 0) p.punch = p.punch > 0 ? p.punch : 1; p.aim = Math.max(0, p.aim - dt); p.kick = Math.max(0, p.kick - dt * 7); p.aimK = lerp(p.aimK, p.aim > 0 ? 1 : 0, ease(p.aim > 0 ? 22 : 7, dt)); if (p.aim <= 0) p.pitch *= 1 - ease(5, dt);
  let d = p.speed > 0.6 ? angDiff(p.h, Math.atan2(p.vx, p.vz)) : 0; if (Math.abs(d) > 1.9) d -= Math.sign(d) * Math.PI; p.lean = lerp(p.lean, clamp(d, -1.3, 1.3), ease(9, dt));
  const t = p.dead || p.down > 0 ? 1 : 0; p.fall += clamp(t - p.fall, -dt * 1.7, dt * 3.6);
}

const M4 = () => new THREE.Matrix4(), V = () => new THREE.Vector3(), B = Array.from({ length: BONES }, M4), root = M4(), tmp = M4(), gunM = M4(), e = new THREE.Euler(), PIV = ([0, 1, 2] as Build[]).map(pivots), col = new THREE.Color(), camPos = V();
const a1 = V(), a2 = V(), a3 = V(), a4 = V(), nx = V(), ny = V(), nz = V(), wr = V(), wl = V();
/** Attaches bone `b` to its parent at the rest offset, turned by the given angles. */
function hang(b: number, parent: number, P: [number, number, number][], rx: number, ry = 0, rz = 0, order: THREE.EulerOrder = 'YXZ') { const o = P[b], q = P[parent]; tmp.makeRotationFromEuler(e.set(rx, ry, rz, order)).setPosition(o[0] - q[0], o[1] - q[1], o[2] - q[2]); B[b].multiplyMatrices(B[parent], tmp); }
function aimBone(b: number, from: THREE.Vector3, to: THREE.Vector3, n: THREE.Vector3) { ny.copy(from).sub(to).normalize(); nx.copy(n).addScaledVector(ny, -n.dot(ny)).normalize(); nz.crossVectors(nx, ny); B[b].makeBasis(nx, ny, nz).setPosition(from); }
/** Two-bone reach: puts the wrist of arm `q` at `goal`, elbow falling towards the pole direction. */
function reach(q: number, goal: THREE.Vector3, P: [number, number, number][], k: number, px: number, py: number, pz: number) {
  const up = ARM + q, fo = FORE + q, ha = HAND + q, S0 = a1.setFromMatrixPosition(B[up]), W0 = a2.setFromMatrixPosition(B[ha]).lerp(goal, k), l1 = P[up][1] - P[fo][1], l2 = P[fo][1] - P[ha][1], d = a3.copy(W0).sub(S0), len = clamp(d.length(), 0.12, l1 + l2 - 0.004); d.normalize(); const c = clamp((l1 * l1 + len * len - l2 * l2) / (2 * l1 * len), -1, 1), pole = a4.set(px, py, pz); pole.addScaledVector(d, -pole.dot(d)).normalize();
  const n = new THREE.Vector3().crossVectors(d, pole).normalize(), E = new THREE.Vector3().copy(S0).addScaledVector(d, c * l1).addScaledVector(pole, Math.sqrt(1 - c * c) * l1), W = new THREE.Vector3().copy(S0).addScaledVector(d, len); aimBone(up, S0.clone(), E, n); aimBone(fo, E, W, n); B[ha].copy(B[fo]).setPosition(W);
}

/** Works out the whole pose in the person's own space, then writes it to their row. */
function pose(p: Person, row: number) {
  const L = p.look, P = PIV[L.build], f = p.fall, sp = p.speed, run = clamp((sp - 2.6) / 3.4, 0, 1), go = clamp(sp / 0.9, 0, 1), alive = 1 - f, t = p.phase, br = Math.sin(t * 0.55 + p.seed) * (1 - go), w = p.weapon, H = HOLD[w], gun = !!H, two = !!H?.two, ak = gun ? p.aimK * alive : 0, melee = p.swing > 0 && !gun, fem = L.build === 1;
  /* legs: stride length is derived from speed so feet don't skate */
  const cyc = (sp * 6.283) / (2.9 + sp * 1.62), A = Math.min(0.68, Math.asin(clamp(cyc / 3.5, 0, 0.95))) * go, stance = Math.max(ak, melee ? 0.8 : 0) * (1 - go), ang: number[][] = []; let hip = 0;
  for (const q of [0, 1]) { const th = t + q * Math.PI, sn = Math.sin(th), cs = Math.cos(th), lift = Math.max(0, Math.cos(th + 0.3)); const thigh = A * sn * (sn > 0 ? 1.05 + run * 0.25 : 0.92) + go * (0.05 + run * 0.12) + stance * (q ? -0.3 : 0.34) + (1 - go) * (q ? 0.02 : -0.015), knee = 0.05 + go * (0.08 + lift ** 1.4 * (0.75 + run * 0.95)) + stance * 0.32 + run * (0.14 + 0.22 * Math.max(0, sn)), foot = go * (sn < -0.35 && cs < 0.35 ? -(0.55 + run * 0.25) * clamp((-sn - 0.35) * 1.6, 0, 1) : sn > 0.6 && cs < 0.5 ? 0.22 : 0); ang.push([thigh, knee, foot]); hip = Math.max(hip, 0.42 * Math.cos(thigh) + 0.415 * Math.cos(thigh - knee) + (foot < 0 ? Math.sin(-foot) * 0.07 : 0)); }
  hip += 0.085 + run * 0.045 * Math.abs(Math.sin(t + 0.6)); const sway = Math.sin(t) * go, yaw = p.lean * 0.8;
  const punchT = melee ? Math.sin(Math.min(1, (1 - p.swing) * 1.5) * Math.PI) : 0, twist = melee ? p.punch * punchT * 0.65 : 0;
  tmp.makeRotationFromEuler(e.set(run * 0.1 * alive, yaw + sway * (0.1 + run * 0.08), Math.cos(t) * go * (fem ? 0.055 : 0.03) + (1 - go) * 0.02, 'YXZ')).setPosition(Math.cos(t) * go * 0.012 + (1 - go) * 0.012 * Math.sin(t * 0.21 + p.seed), hip + 0.04, 0); B[PELVIS].copy(tmp);
  hang(CHEST, PELVIS, P, (run * 0.16 + go * 0.03 + stance * 0.08 - ak * p.pitch * 0.35 + br * 0.012) * alive, -yaw - sway * (0.2 + run * 0.16) + twist + ak * (two ? -0.32 : 0), -Math.cos(t) * go * 0.03);
  const look = Math.sin(t * 0.13 + p.seed) * 0.35 * (1 - go) * (1 - ak); hang(HEAD, CHEST, P, (-run * 0.2 - ak * p.pitch * 0.5 + (two ? ak * 0.12 : 0)) * alive - f * 0.1, sway * 0.12 - twist * 0.8 + look + ak * (two ? 0.3 : 0), two ? ak * 0.12 : f * 0.35 * p.face);
  for (const q of [0, 1]) { const [th, kn, ft] = ang[q], d = q ? -1 : 1, limp = f * (q ? 0.35 : 0.12); hang(THIGH + q, PELVIS, P, lerp(-th - run * 0.1 * alive, -limp * (p.face > 0 ? 0.4 : 1), f), 0, d * (0.02 + f * 0.16 + stance * 0.07) - (fem ? d * 0.03 * go : 0)); hang(SHIN + q, THIGH + q, P, lerp(kn, limp * 1.7, f)); hang(FOOT + q, SHIN + q, P, lerp(th - kn - ft, 0.6, f), d * 0.1); }
  /* arms: relaxed swing first, then reach for whatever the hands are doing */
  const panic = p.panic > 0 && p.side === 'civ' && !p.dead ? alive : 0;
  for (const q of [0, 1]) { const d = q ? -1 : 1, s = Math.sin(t + (q ? 0 : Math.PI)); let rx = -s * A * (0.75 + run * 0.35) + 0.04 + br * 0.01, el = 0.2 + go * 0.12 + run * (1.15 + s * 0.25) - 0.05 * s, out = 0.09 + run * 0.06 + (L.build === 2 ? 0.09 : 0) + br * 0.006, ry = run * -d * 0.15; if (panic) { rx = -2.35 + s * 0.25; el = 1.3; out = 0.3; } rx = lerp(rx, q ? -0.5 : 0.15, f); el = lerp(el, q ? 0.9 : 0.35, f); out = lerp(out, q ? 0.75 : 1.05, f); hang(ARM + q, CHEST, P, rx, ry, d * out, 'XYZ'); hang(FORE + q, ARM + q, P, -el); hang(HAND + q, FORE + q, P, -0.12, d * 0.25); }
  let show = false; const inHand = (rx: number, y = -0.055, z = 0.005) => { tmp.makeRotationFromEuler(e.set(rx, 0, 0)).setPosition(0, y, z); gunM.multiplyMatrices(B[HAND + 1], tmp); show = true; };
  if (H && f < 0.6) {
    const kick = p.kick * (w === 'shotgun' || w === 'sniper' || w === 'revolver' ? 1 : 0.45), up = p.pitch, rocket = w === 'launcher';
    if (two) {                                                          // carried low across the body, shouldered to fire
      const lowX = -0.115 - run * 0.01, gx = lerp(lowX, rocket ? -0.155 : -0.085, ak), gy = lerp(1.03 + Math.abs(sway) * run * 0.03 + br * 0.004, rocket ? 1.42 : 1.375, ak) + hip - 0.92, gz = lerp(0.2, 0.235 - kick * 0.05, ak) + run * 0.05, m = tmp.makeRotationFromEuler(e.set(lerp(0.5, -up - kick * 0.05, ak), lerp(0.85, 0, ak), lerp(-0.25, 0, ak), 'YXZ')).setPosition(gx, gy, gz); gunM.copy(m); wr.set(-0.012, -0.03, -0.065).applyMatrix4(gunM); wl.set(H.left[0] + 0.012, H.left[1] - 0.045, H.left[2] - 0.05).applyMatrix4(gunM); reach(1, wr, P, alive, -0.75, -1, -0.15); reach(0, wl, P, alive, 0.55, -1, 0); show = true;
    } else if (ak > 0.02) { const m = gunM.makeRotationFromEuler(e.set(-up - kick * 0.32, 0, 0)).setPosition(-0.035, 1.425 + hip - 0.92 + up * 0.45 + kick * 0.03, 0.5 - kick * 0.045); wr.set(-0.006, -0.022, -0.075).applyMatrix4(m); wl.set(0.03, -0.045, -0.07).applyMatrix4(m); reach(1, wr, P, ak, -0.6, -1, -0.1); reach(0, wl, P, sp > 4 ? 0 : ak, 0.6, -1, -0.1); if (ak < 0.55) inHand(1.45); else show = true; } else inHand(1.45);
  } else if (!gun && w !== 'fists' && f < 0.6) {
    if (melee && w !== 'knife') { const k = 1 - p.swing, a = w === 'grenade' ? lerp(-0.6, 2.4, k) : 0; if (w === 'grenade') { wr.set(-0.25, 1.5 + Math.cos(a - 0.7) * 0.36, -Math.cos(a) * 0.45); reach(1, wr, P, 1, -1, -0.3, -0.4); } else { const s = smoothstep(k * 1.35), x = lerp(-0.42, 0.34, s), z = 0.12 + Math.sin(s * Math.PI) * 0.36, y = lerp(1.52, 1.12, s) + hip - 0.92; wr.set(x, y, z); wl.set(x + 0.05, y - 0.05, z + 0.02); reach(1, wr, P, 1, -0.6, -1, -0.3); reach(0, wl, P, 1, 0.6, -1, -0.2); gunM.makeRotationFromEuler(e.set(lerp(-0.9, 0.1, s), lerp(-2.1, 1.25, s), 0, 'YXZ')).setPosition(x, y, z + 0.03); show = true; } }
    if (!show && !(w === 'grenade' && melee && p.swing < 0.5)) inHand(w === 'bat' ? 1.05 : w === 'knife' && melee ? 0.1 : 0.7, -0.06, 0.012);
  }
  if (melee && (w === 'fists' || w === 'knife')) { const hit = w === 'knife' || p.punch > 0 ? 1 : 0, d = hit ? -1 : 1; wr.set(lerp(d * 0.13, d * 0.02, punchT), 1.36 + hip - 0.92 + punchT * 0.06, lerp(0.24, 0.56, punchT)); wl.set(-d * 0.11, 1.38 + hip - 0.92, 0.23); reach(hit, wr, P, 1, d * 0.5, -1, -0.2); reach(1 - hit, wl, P, 1, -d * 0.5, -1, -0.1); if (w === 'knife') inHand(1.2, -0.06, 0.02); }
  /* place in the world, falling flat when down */
  const s = L.big; root.makeRotationY(p.h).setPosition(p.x, p.y + Math.sin(f * Math.PI * 0.5) * 0.135 * s, p.z); tmp.makeScale(s, s, s); root.multiply(tmp); if (f > 0) { const g = f * f * (3 - 2 * f); tmp.makeRotationFromEuler(e.set((p.face * g * Math.PI) / 2, 0, 0)).setPosition(0, 0, -p.face * g * 0.75); root.multiply(tmp); }
  let o = row * COLS * 4; for (let b = 0; b < BONES; b++) { const v = P[b], m = tmp.multiplyMatrices(root, B[b]).elements; for (let r = 0; r < 3; r++) { const x = m[r], y = m[4 + r], z = m[8 + r]; data[o++] = x; data[o++] = y; data[o++] = z; data[o++] = m[12 + r] - x * v[0] - y * v[1] - z * v[2]; } }
  for (const c of [L.skin, L.coat, L.under, L.legs || L.coat, L.shoes, L.hair, L.accent, 0xffffff]) { col.set(c); data[o++] = col.r; data[o++] = col.g; data[o++] = col.b; data[o++] = 1; }
  if (show) { const m = guns[w]; if (m && m.count < 48) m.setMatrixAt(m.count++, tmp.multiplyMatrices(root, gunM)); }
}
const smoothstep = (v: number) => { v = clamp(v, 0, 1); return v * v * (3 - 2 * v); };

export function drawPeople(list: Person[], cx: number, cz: number, skip: Person | null = null) {
  for (const p of pieces.values()) p.n = 0; for (const m of Object.values(guns)) m!.count = 0; camPos.copy(camera.position); let row = 0; const near = list.filter(p => !p.car && p !== skip && Math.abs(p.x - cx) < 125 && Math.abs(p.z - cz) < 125);
  for (const p of near) {
    if (row >= ROWS) break; pose(p, row); const L = p.look, hi = Math.hypot(p.x - camPos.x, p.z - camPos.z) < 17, tall = L.hatS === 'fedora' || L.hatS === 'police' || L.hatS === 'cap' || L.hatS === 'beanie';
    wear(`body:${L.build}:${L.fit === 'dress' && L.build !== 1 ? 'tee' : L.fit}`, hi, row); if (L.hairS !== 'bald') wear(`hair:${tall && (L.hairS === 'swept' || L.hairS === 'afro') ? 'buzz' : L.hairS}`, hi, row); if (L.beard) wear(`hair:${L.beard}`, hi, row); if (L.hatS) wear(`hat:${L.hatS}`, hi, row); row++;
  }
  rigTex.needsUpdate = true; for (const p of pieces.values()) { (p.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = p.n; p.mesh.visible = p.n > 0; p.who.needsUpdate = p.n > 0; } for (const m of Object.values(guns)) { m!.visible = m!.count > 0; m!.instanceMatrix.needsUpdate = true; }
}
