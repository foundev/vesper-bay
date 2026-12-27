// The insides of buildings. Each room is built the first time you open its door, directly beneath that door,
// so everything that asks where you are (police, radar, saving) keeps working while you're indoors.
import * as THREE from 'three';
import { PLACES, TILLS, WEAPONS, type WeaponId } from './config';
import { sfx } from './audio';
import { addSolid, pushOut, solids, type Solid } from './collide';
import { G, addCash, addMarker, addPerson, cam, crime, hostileTo, wanted, type Marker } from './game';
import { env, scene as world3d } from './gfx';
import { Geo } from './geo';
import { type Job, type XZ } from './jobs';
import { clamp, dist, pick, rnd } from './math';
import { Person, civLook, copLook, type Look } from './people';
import { DEEP, floorY } from './roads';
import * as ui from './ui';
import { drawStreet, glass } from './window';
import { castRay } from './world';

export type Kind = 'shop' | 'gym' | 'casino' | 'diner' | 'guns' | 'home' | 'house' | 'bank';
type Npc = { name: string; x: number; z: number; h: number; look?: Look; act?: Person['act']; lift?: number; /** Staff freeze when it goes wrong; guards fight; everyone else might run. */ staff?: boolean; guard?: WeaponId };
/** Something in a room you can walk up to and use. */
export interface Spot { x: number; z: number; label: string; verb: string; r?: number; show?: () => boolean; act: () => void }

const mat = new THREE.MeshLambertMaterial({ vertexColors: true }), CREAM = 0xf4ead8, INK = 0x2b2430, WOOD = 0x8a5a3a, OAK = 0xb98d62, STEEL = 0x8b9099, CORAL = 0xd94a30, TEAL = 0x2f8f8f, MUSTARD = 0xf0b23a, PLUM = 0x7a3a5e;
const mesh = (g: Geo, m: THREE.Material = mat) => { const o = new THREE.Mesh(g.build(), m); o.castShadow = o.receiveShadow = true; return o; };

export class Room {
  y: number; group = new THREE.Group(); built = false; npcs: Npc[] = []; people: Person[] = []; w = 11; d = 13; tall = 3.5; shell = new Geo(); fit = new Geo();
  /** Pieces that move: doors, bags, bars, cash. */
  part: Record<string, THREE.Object3D> = {}; block: Record<string, Solid> = {};
  onEnter: (() => void) | null = null; panes: THREE.Mesh[] = []; out = { x: 0, y: 0, z: 0, h: 0 }; glazed = true;
  /** Trouble: has it kicked off, for how long, and who's been told. */
  riot = false; riotT = 0; call = false; shut = 0; empty = 0;
  constructor(public id: string, public kind: Kind, public name: string, public at: { x: number; z: number; h: number }, level: number, public tone = 0) { this.y = DEEP - level * 10; }
  world(x: number, z: number) { return { x: this.at.x + x, z: this.at.z + z }; }
  local(p: XZ) { return { x: p.x - this.at.x, z: p.z - this.at.z }; }
  solid(x: number, z: number, w: number, d: number, h: number, y0 = 0, thin = false) { addSolid(this.at.x + x, this.at.z + z, w, d, this.y + y0, this.y + y0 + h, 0, thin); return solids[solids.length - 1]; }
  /** Furniture: drawn and solid. */
  box(x: number, z: number, w: number, d: number, h: number, c: number, y0 = 0, hard = true) { this.fit.box(x, y0, z, w, h, d, c); if (hard) this.solid(x, z, w, d, h, y0); }
  wall(x0: number, z0: number, x1: number, z1: number, c: number, y0 = 0, h = this.tall - y0) { const w = Math.abs(x1 - x0) + 0.2, d = Math.abs(z1 - z0) + 0.2; this.shell.box((x0 + x1) / 2, y0, (z0 + z1) / 2, w, h, d, c); if (y0 < 1.9) this.solid((x0 + x1) / 2, (z0 + z1) / 2, w, d, h, y0); else this.solid((x0 + x1) / 2, (z0 + z1) / 2, w, d, h, y0); }
  /** A wall along x with one doorway in it. */
  divide(z: number, x0: number, x1: number, gap: number, c: number, wide = 1.3) { this.wall(x0, z, gap - wide / 2, z, c); this.wall(gap + wide / 2, z, x1, z, c); this.wall(gap - wide / 2, z, gap + wide / 2, z, c, 2.3); }
  divideZ(x: number, z0: number, z1: number, gap: number, c: number, wide = 1.3) { this.wall(x, z0, x, gap - wide / 2, c); this.wall(x, gap + wide / 2, x, z1, c); this.wall(x, gap - wide / 2, x, gap + wide / 2, c, 2.3); }
  move(name: string, g: Geo, x: number, y: number, z: number) { const o = mesh(g); o.position.set(x, y, z); this.part[name] = o; this.group.add(o); return o; }
  spot(s: Spot) { const o = this.world(s.x, s.z); addMarker({ ...o, y: this.y, r: s.r ?? 0.75, label: s.label, verb: s.verb, color: 0xc9f27b, glyph: '', act: s.act, show: () => G.room === this && !moving && (!s.show || s.show()) }); }
  sign(text: string, x: number, y: number, z: number, w: number, bg: string, fg: string, turn = Math.PI) {
    const c = document.createElement('canvas'); c.width = 512; c.height = 128; const k = c.getContext('2d')!; k.fillStyle = bg; k.fillRect(0, 0, 512, 128); k.strokeStyle = fg; k.lineWidth = 5; k.strokeRect(9, 9, 494, 110); k.fillStyle = fg; k.textAlign = 'center'; k.textBaseline = 'middle'; k.font = '64px Shrikhand, Georgia, serif'; k.fillText(text, 256, 70, 460);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w / 4), new THREE.MeshLambertMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.35 })); m.position.set(x, y, z); m.rotation.y = turn; this.group.add(m);
  }
  build() {
    if (this.built) return; this.built = true; this.look(); this.group.position.set(this.at.x, this.y, this.at.z); LAYOUT[this.kind](this);
    const { w, d, tall, shell } = this, hw = w / 2, wallC = this.paint, floorC = this.floor; shell.quad([-hw, 0, d], [hw, 0, d], [hw, 0, 0], [-hw, 0, 0], floorC); shell.quad([-hw, tall, 0], [hw, tall, 0], [hw, tall, d], [-hw, tall, d], this.ceiling); this.solid(0, d / 2, w + 1, d + 1, 1, tall);
    if (this.check) for (let i = 0; i < w - 0.01; i++) for (let j = 0; j < d - 0.01; j++) if ((i + j) % 2) shell.quad([-hw + i, 0.006, Math.min(d, j + 1)], [Math.min(hw, -hw + i + 1), 0.006, Math.min(d, j + 1)], [Math.min(hw, -hw + i + 1), 0.006, j], [-hw + i, 0.006, j], this.check);
    this.wall(-hw - 0.1, 0, -hw - 0.1, d, wallC); this.wall(hw + 0.1, 0, hw + 0.1, d, wallC); this.wall(-hw, d + 0.1, hw, d + 0.1, wallC); this.front(hw, wallC);
    for (const s of [-1, 1]) shell.box(s * (hw - 0.03), 0, d / 2, 0.06, 0.16, d, this.trim); shell.box(0, 0, d - 0.03, w, 0.16, 0.06, this.trim);
    shell.box(0, 0, 0.03, 1.7, 2.5, 0.08, this.trim); this.pane(0, 1.2, 0.09, 1.42, 2.36); for (const s of [-0.7, 0, 0.7]) shell.box(s, 0, 0.1, 0.07, 2.4, 0.06, this.trim); shell.box(0, 1.05, 0.1, 1.4, 0.07, 0.06, this.trim); shell.box(0, 0.004, 1, 1.7, 0.02, 1, 0x4a3a40);
    for (let z = 2; z < d - 0.5; z += 3.6) for (const s of w > 9 ? [-w / 4, w / 4] : [0]) shell.box(s, tall - 0.09, z, 1.5, 0.07, 0.3, 0xfffbe8);
    const a = new THREE.Mesh(shell.build(), mat); a.receiveShadow = true; this.group.add(a, mesh(this.fit)); this.group.visible = false; world3d.add(this.group);
    this.spot({ x: 0, z: 0.75, label: 'Street', verb: 'Leave', r: 0.6, show: () => !G.freeze, act: leave });
  }
  pane(x: number, y: number, z: number, w: number, h: number) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), glass); m.position.set(x, y, z); m.castShadow = m.receiveShadow = false; this.panes.push(m); this.group.add(m); }
  /** The street wall: a door in the middle and shop windows either side. */
  front(hw: number, c: number) {
    const s = this.shell, top = Math.min(2.75, this.tall - 0.6), low = this.kind === 'house' || this.kind === 'home' ? 0.95 : this.kind === 'gym' ? 1.25 : 0.5; this.solid(0, -0.1, hw * 2, 0.2, this.tall); if (!this.glazed) { s.box(-(hw + 0.8) / 2, 0, -0.1, hw - 0.8, this.tall, 0.2, c); s.box((hw + 0.8) / 2, 0, -0.1, hw - 0.8, this.tall, 0.2, c); s.box(0, 2.45, -0.1, 1.7, this.tall - 2.45, 0.2, c); return; }
    s.box(0, top, -0.1, hw * 2, this.tall - top, 0.2, c); for (const k of [-1, 1]) { const x0 = 1.2, x1 = hw - 0.45, w = x1 - x0, x = k * (x0 + x1) / 2; s.box(x, 0, -0.1, w, low, 0.2, c); s.box(k * 1, 0, -0.1, 0.4, top, 0.2, c); s.box(k * (hw - 0.22), 0, -0.1, 0.46, top, 0.2, c); this.pane(x, (low + top) / 2, -0.12, w, top - low); s.box(x, low, 0.02, w + 0.1, 0.07, 0.3, this.trim); s.box(x, top - 0.07, 0, w, 0.07, 0.14, this.trim); const n = Math.max(1, Math.round(w / 1.7)); for (let i = 0; i <= n; i++) s.box(k * (x0 + (w * i) / n), low, -0.05, 0.07, top - low, 0.1, this.trim); }
    s.box(0, 2.45, -0.1, 1.7, top - 2.45, 0.2, c);
    /* face the way the street actually lies */
  }
  /** Which way the street is from the real front door. */
  look() { const y = floorY(this.at.x, this.at.z), clear = (h: number) => castRay(this.at.x, y + 1.5, this.at.z, this.at.x + Math.sin(h) * 26, y + 1.5, this.at.z + Math.cos(h) * 26); let h = this.at.h, b = clear(h); if (b < 0.4) for (let i = 0; i < 8; i++) { const c = clear((i * Math.PI) / 4); if (c > b + 0.05) { b = c; h = (i * Math.PI) / 4; } } this.at.h = h; this.out = { x: this.at.x, y, z: this.at.z, h }; }
  paint = 0xefd9bd; floor = 0xb98d62; trim = 0x5a3a34; ceiling = 0xf4ead8; check = 0;
  who(name: string) { return this.people.find(p => p.name === name && !p.gone) ?? null; }
}

/* ------------------------------------------------------------------ furniture */

const GOODS = [CORAL, TEAL, MUSTARD, CREAM, PLUM, 0x7d9a5a, 0x5b7fa8, 0xf7a68c];
/** A two-sided run of shelving along z, stocked. */
function shelf(r: Room, x: number, z: number, len: number, sides = [-1, 1]) {
  const deep = sides.length * 0.36; r.solid(x, z, deep + 0.1, len, 1.5); r.fit.box(x, 0, z, deep, 0.14, len, INK); r.fit.box(x, 0, z, 0.06, 1.55, len, 0xd8cdbc);
  for (const lv of [0.14, 0.6, 1.06]) { if (lv > 0.2) r.fit.box(x, lv - 0.04, z, deep, 0.04, len, 0xd8cdbc); for (const s of sides) for (let k = -len / 2 + 0.2; k < len / 2 - 0.1; k += 0.4) { if (Math.random() < 0.1) continue; const h = rnd(0.2, 0.36), c = GOODS[(Math.floor((k + 9) / 1.2) + Math.round(lv * 5) + r.tone) % GOODS.length]; r.fit.box(x + s * 0.18, lv, z + k, 0.22, h, 0.3, c); } }
}
function rack(r: Room, x: number, z: number, len: number, along: 'x' | 'z', back: 1 | -1) {   // against a wall, facing away from it
  const X = along === 'x'; r.solid(x, z, X ? len : 0.5, X ? 0.5 : len, 2.1); r.fit.box(x + (X ? 0 : back * 0.22), 0, z + (X ? back * 0.22 : 0), X ? len : 0.05, 2.1, X ? 0.05 : len, 0xcdbfae);
  for (const lv of [0.1, 0.6, 1.1, 1.6]) { r.fit.box(x, lv - 0.04, z, X ? len : 0.46, 0.04, X ? 0.46 : len, 0xe3d6c4); for (let k = -len / 2 + 0.22; k < len / 2 - 0.1; k += 0.42) { if (Math.random() < 0.08) continue; r.fit.box(x + (X ? k : 0), lv, z + (X ? 0 : k), X ? 0.3 : 0.26, rnd(0.2, 0.4), X ? 0.26 : 0.3, GOODS[(Math.floor((k + 9) / 1.3) + Math.round(lv * 3) + r.tone * 2) % GOODS.length]); } }
}
function counter(r: Room, x: number, z: number, len: number, c = OAK, top = CREAM) { r.box(x, z, len, 0.7, 1.02, c); r.fit.box(x, 1.02, z, len + 0.12, 0.06, 0.82, top); }
function till(r: Room, x: number, z: number) { const g = new Geo(); g.box(0, 0, 0, 0.46, 0.2, 0.42, INK); g.prism(0, 0.2, 0.05, 0.42, 0.24, 0.42, 0.08, 0.24, 0x4a4650, { dz: 0.06 }); r.move('till', g, x, 1.08, z); const d = new Geo(); d.box(0, 0, 0, 0.4, 0.08, 0.36, STEEL); for (const [i, c] of [0x8fb07a, 0xc9d9a8, 0x8fb07a].entries()) d.box(-0.12 + i * 0.12, 0.05, 0, 0.09, 0.05, 0.26, c); r.move('drawer', d, x, 1.11, z); }
/** The safe, with a door that swings and money behind it. */
function safe(r: Room, x: number, z: number) {
  const f = r.fit; r.solid(x, z, 1.1, 0.9, 1.4); f.box(x, 0, z + 0.4, 1.1, 1.4, 0.1, 0x4d5a5e); for (const s of [-1, 1]) f.box(x + s * 0.5, 0, z, 0.1, 1.4, 0.9, 0x4d5a5e); f.box(x, 0, z, 1.1, 0.1, 0.9, 0x4d5a5e); f.box(x, 1.3, z, 1.1, 0.1, 0.9, 0x4d5a5e); f.box(x, 0.66, z + 0.05, 0.9, 0.04, 0.7, STEEL);
  const g = new Geo(); g.box(0.5, 0, 0, 1, 1.24, 0.12, 0x5d6d72); g.add(new THREE.CylinderGeometry(0.13, 0.13, 0.1, 14).rotateX(Math.PI / 2), STEEL, 0.42, 0.72, -0.1); g.add(new THREE.TorusGeometry(0.17, 0.025, 6, 14), 0xc9ccd2, 0.72, 0.66, -0.13); g.box(0.72, 0.64, -0.13, 0.34, 0.03, 0.03, 0xc9ccd2); g.box(0.72, 0.49, -0.13, 0.03, 0.34, 0.03, 0xc9ccd2); r.move('safe', g, x - 0.5, 0.08, z - 0.42);
  const c = new Geo(); for (let i = 0; i < 10; i++) c.box(-0.3 + (i % 4) * 0.2, (i > 5 ? 0.58 : 0) + Math.floor((i % 6) / 4) * 0.09, 0, 0.17, 0.08, 0.34, i % 3 ? 0x8fb07a : 0xc9d9a8); r.move('stash', c, x, 0.12, z);
}
function door(r: Room, name: string, x: number, z: number, c = WOOD) { const g = new Geo(); g.box(0.62, 0, 0, 1.24, 2.26, 0.08, c); g.box(0.62, 1.2, 0, 0.9, 0.8, 0.11, 0x74492e); g.box(0.62, 0.2, 0, 0.9, 0.8, 0.11, 0x74492e); g.box(1.1, 1.02, 0, 0.1, 0.06, 0.24, MUSTARD); r.move(name, g, x - 0.62, 0, z); r.block[name] = r.solid(x, z, 1.3, 0.2, 2.4); }
export function swing(r: Room, name: string, open: number) { const o = r.part[name]; if (o) o.rotation.y = open; const b = r.block[name]; if (b) { b.y0 = open ? 9e5 : r.y; b.y1 = open ? 9e5 : r.y + 2.4; } }
const plant = (r: Room, x: number, z: number) => { r.fit.cyl(x, 0, z, 0.2, 0.26, 0.42, 0xb86b4a, 9); for (let i = 0; i < 6; i++) { const a = i * 1.05; r.fit.beam(x, 0.4, z, x + Math.cos(a) * 0.42, 1.15 + (i % 3) * 0.16, z + Math.sin(a) * 0.42, 0.09, i % 2 ? 0x4f7a4a : 0x6b8f52); } r.solid(x, z, 0.4, 0.4, 1); };
const chair = (r: Room, x: number, z: number, h: number, c = CORAL) => { const s = Math.sin(h), q = Math.cos(h); r.fit.box(x, 0.4, z, 0.46, 0.07, 0.46, c); r.fit.box(x - s * 0.21, 0.45, z - q * 0.21, Math.abs(q) * 0.42 + 0.05, 0.55, Math.abs(s) * 0.42 + 0.05, c); for (const a of [-0.18, 0.18]) for (const b of [-0.18, 0.18]) r.fit.box(x + a, 0, z + b, 0.05, 0.4, 0.05, INK); };
const table = (r: Room, x: number, z: number, w: number, d: number, c = OAK) => { r.fit.box(x, 0.7, z, w, 0.07, d, c); r.fit.box(x, 0, z, 0.14, 0.7, 0.14, INK); r.solid(x, z, w, d, 0.8); };
const rug = (r: Room, x: number, z: number, w: number, d: number, c: number, e: number) => { r.fit.box(x, 0, z, w, 0.018, d, e); r.fit.box(x, 0, z, w - 0.3, 0.024, d - 0.3, c); };
const lamp = (r: Room, x: number, z: number) => { r.fit.cyl(x, 0, z, 0.16, 0.16, 0.04, INK); r.fit.box(x, 0, z, 0.04, 1.5, 0.04, INK); r.fit.cyl(x, 1.45, z, 0.24, 0.14, 0.3, 0xffe3b0); };
const picture = (r: Room, x: number, y: number, z: number, w: number, h: number, c: number, c2: number, side: 'x' | 'z' = 'z') => { const X = side === 'x'; r.fit.box(x, y, z, X ? 0.06 : w, h, X ? w : 0.06, 0x5a3a34); r.fit.box(x, y + 0.07, z, X ? 0.08 : w - 0.14, h - 0.14, X ? w - 0.14 : 0.08, c); r.fit.box(x, y + 0.07, z, X ? 0.09 : w - 0.14, (h - 0.14) * 0.4, X ? w - 0.14 : 0.09, c2); };
const bed = (r: Room, x: number, z: number, c: number) => { r.box(x, z, 1.7, 2.2, 0.34, WOOD); r.fit.box(x, 0.34, z, 1.6, 0.2, 2.1, CREAM); r.fit.box(x, 0.36, z - 0.35, 1.66, 0.22, 1.45, c); r.fit.box(x, 0, z + 1.08, 1.7, 1.05, 0.08, WOOD); for (const s of [-0.4, 0.4]) r.fit.box(x + s, 0.54, z + 0.75, 0.62, 0.12, 0.4, 0xffffff); };
const sofa = (r: Room, x: number, z: number, w: number, c: number, s: 1 | -1) => { r.box(x, z, w, 0.85, 0.42, c); r.fit.box(x, 0.42, z + s * 0.33, w, 0.5, 0.2, c); for (const k of [-1, 1]) r.fit.box(x + k * (w / 2 - 0.1), 0.3, z, 0.2, 0.36, 0.85, c); };

/* ------------------------------------------------------------------ layouts: the door is at the origin, and the room runs along +z */

const TONES: [number, number, number, number][] = [[0xe9dcc8, 0x6f4a3a, 0, PLUM], [0xe3eee6, 0xd9e6df, 0xb9d0c4, 0x2f6f57], [0xd9c39c, 0x6b4a36, 0, 0x2f5b46], [0xf0c9a0, 0x8a5a3a, 0, 0xb5302c], [0xf3c6bb, 0xf4ead8, 0xd9574a, PLUM], [0xbfd4d6, 0x7a6a58, 0, 0x20566e], [0xf6d9a8, 0xe8c79a, 0xc98d5a, 0x8a4a2a], [0xe6e2c4, 0xefe6d2, 0xc4d0a8, 0xb0502c], [0xd6e2ee, 0xe9ecf0, 0xb4c3d6, 0x1f5fa8], [0xcfd8c4, 0x8a6a4a, 0, 0x3f6f5a]];
const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');
const LAYOUT: Record<Kind, (r: Room) => void> = {
  shop(r) {
    const [wall, floor, check, trim] = TONES[r.tone % 10]; Object.assign(r, { w: 10.4, d: 13.4, paint: wall, floor, check, trim }); const z = 6.6;
    shelf(r, -2.7, 3.7, 3); shelf(r, -0.3, 3.7, 3); if (r.tone % 2) shelf(r, 2.1, 3.7, 3); else { table(r, 2.4, 3.6, 1.4, 1.6, OAK); for (let i = 0; i < 9; i++) r.fit.box(1.95 + (i % 3) * 0.42, 0.77, 3.1 + Math.floor(i / 3) * 0.45, 0.3, rnd(0.15, 0.4), 0.3, GOODS[(i + r.tone) % 8]); }
    rack(r, -4.92, 3.7, 4.6, 'z', -1); rack(r, 4.92, 3.4, 3.8, 'z', 1);
    counter(r, -1.6, z, 6.2, trim, 0xf4ead8); till(r, -0.2, z + 0.02); for (let i = 0; i < 5; i++) r.fit.box(-3.9 + i * 0.36, 1.08, z - 0.12, 0.24, rnd(0.14, 0.3), 0.24, GOODS[(i * 3 + r.tone) % 8]);
    r.divide(8.9, -5.2, 5.2, 3.6, wall); door(r, 'door', 3.6, 8.9); rack(r, -1.8, 8.5, 4.4, 'x', 1); r.sign(r.name, -1.2, 2.85, 8.77, 3.4, hex(trim), '#fff1d6');
    safe(r, -3.4, 12.75); for (const [x, y, q, c] of [[4.4, 0, 12.6, OAK], [4.4, 0.72, 12.6, 0xa97a50], [3.5, 0, 12.7, 0xa97a50], [4.5, 0, 11.6, OAK], [-4.6, 0, 9.8, OAK], [-4.6, 0.72, 9.9, 0xa97a50]] as const) r.box(x, q, 0.8, 0.8, 0.7, c, y); table(r, 0.6, 12.5, 1.8, 0.8); chair(r, 0.6, 11.6, 0, 0x4a4650); r.fit.box(0.3, 0.77, 12.5, 0.4, 0.03, 0.3, 0xffffff); picture(r, 0.6, 1.5, 13.32, 1, 0.7, 0xf4ead8, 0x5b7fa8);
    r.npcs.push({ name: 'Clerk', x: -0.9, z: 7.5, h: Math.PI, staff: true }, { name: 'Shopper', x: -1.5, z: 3.4, h: Math.PI / 2 }); if (r.tone % 2) r.npcs.push({ name: 'Shopper 2', x: 4, z: 4.4, h: Math.PI / 2 });
  },
  gym(r) {
    Object.assign(r, { w: 14, d: 15, tall: 4.2, paint: 0xb9584a, floor: 0x5b5560, trim: 0x2b2430, ceiling: 0x6a5a5e }); const f = r.fit, cx = -2.9, cz = 9.4, R = 2.7;
    f.box(cx, 0, cz, R * 2 + 0.5, 0.05, R * 2 + 0.5, 0x2f5b8a); f.box(cx, 0, cz, R * 2 - 0.1, 0.06, R * 2 - 0.1, 0xe3d6c4); f.add(new THREE.CylinderGeometry(0.8, 0.8, 0.07, 24), CORAL, cx, 0.035, cz);
    for (const a of [-1, 1]) for (const b of [-1, 1]) { f.box(cx + a * R, 0, cz + b * R, 0.16, 1.5, 0.16, a * b > 0 ? CORAL : 0x2f5b8a); r.solid(cx + a * R, cz + b * R, 0.2, 0.2, 1.5); }
    for (const y of [0.5, 0.9, 1.3]) { const c = y === 0.9 ? 0xffffff : CORAL; f.beam(cx - R, y, cz - R, cx + R, y, cz - R, 0.05, c); f.beam(cx - R, y, cz + R, cx + R, y, cz + R, 0.05, c); f.beam(cx - R, y, cz - R, cx - R, y, cz + R, 0.05, c); f.beam(cx + R, y, cz + 0.8, cx + R, y, cz + R, 0.05, c); f.beam(cx + R, y, cz - R, cx + R, y, cz - 0.8, 0.05, c); }
    r.solid(cx, cz - R, R * 2, 0.1, 1.4, 0, true); r.solid(cx, cz + R, R * 2, 0.1, 1.4, 0, true); r.solid(cx - R, cz, 0.1, R * 2, 1.4, 0, true); r.solid(cx + R, cz + 1.75, 0.1, 1.9, 1.4, 0, true); r.solid(cx + R, cz - 1.75, 0.1, 1.9, 1.4, 0, true);
    for (const [n, x, z] of [['bag', 3.4, 4.2], ['bag2', 5.4, 4.2]] as const) { const g = new Geo(); g.beam(0, 0, 0, 0, -0.9, 0, 0.05, STEEL); g.add(new THREE.CylinderGeometry(0.24, 0.24, 1.35, 14), n === 'bag' ? 0x9a3f22 : INK, 0, -1.55, 0); g.add(new THREE.CylinderGeometry(0.245, 0.245, 0.1, 14), CREAM, 0, -1.2, 0); g.add(new THREE.CylinderGeometry(0.245, 0.245, 0.1, 14), CREAM, 0, -1.9, 0); r.move(n, g, x, 3.3, z); r.solid(x, z, 0.4, 0.4, 2.2); f.box(x, 3.25, z, 1.2, 0.1, 0.1, STEEL); f.box(x, 3.3, z, 0.1, 0.9, 0.1, STEEL); }
    for (const s of [-1, 1]) { f.box(4 + s * 0.62, 0, 9.6, 0.1, 1.7, 0.1, STEEL); f.box(4 + s * 0.62, 0, 9.6, 0.12, 0.06, 0.8, STEEL); r.solid(4 + s * 0.62, 9.6, 0.15, 0.3, 1.7); } f.box(4, 0, 8.5, 2.2, 0.04, 1.6, INK); const b = new Geo(); b.add(new THREE.CylinderGeometry(0.022, 0.022, 1.9, 8).rotateZ(Math.PI / 2), 0xc9ccd2); for (const s of [-1, 1]) for (const [q, w, c] of [[0.78, 0.24, CORAL], [0.86, 0.19, INK]] as const) b.add(new THREE.CylinderGeometry(w, w, 0.06, 16).rotateZ(Math.PI / 2), c, s * q); r.move('bar', b, 4, 1.45, 9.45);
    r.box(6.3, 11.5, 0.9, 3, 0.5, INK); for (let i = 0; i < 6; i++) { for (const s of [-0.16, 0.16]) f.add(new THREE.SphereGeometry(0.1, 8, 6), STEEL, 6.3 + s, 0.6, 10.3 + i * 0.48); f.box(6.3, 0.57, 10.3 + i * 0.48, 0.3, 0.05, 0.05, STEEL); }
    for (let i = 0; i < 6; i++) { r.fit.box(-6.7, 0, 2 + i * 0.62, 0.5, 2, 0.58, i % 2 ? 0x3f6f7a : 0x35606a); } r.solid(-6.7, 3.55, 0.5, 3.8, 2); r.box(-5.4, 3.5, 0.45, 2.6, 0.45, OAK); r.fit.box(0.6, 0, 14.4, 5, 2.4, 0.06, 0xbfe0e6); picture(r, -2.9, 1.9, 14.95, 1.6, 1.3, MUSTARD, CORAL); r.sign('Boxing', -3, 3.45, 14.85, 3.2, '#2b2430', '#ffbf3f');
    r.npcs.push({ name: 'Coach', x: 0.6, z: 4.6, h: Math.PI, staff: true, look: { build: 2, fit: 'hoodie', hairS: 'buzz', hatS: 'cap', beard: 'moustache', coat: 0x4a4650, under: 0xffffff, legs: 0x2c2a33, shoes: 0xf4ead8, skin: 0x7a4a30, hair: 0x9b979a, accent: CORAL, big: 1 } }, { name: 'Boxer', x: 5.4, z: 5.2, h: Math.PI }, { name: 'Regular', x: -5.35, z: 3.2, h: Math.PI / 2, act: 'sit' });
  },
  casino(r) {
    Object.assign(r, { w: 16, d: 15, tall: 4, paint: 0x6b1f4f, floor: 0x8a2f3f, check: 0x7a2538, trim: 0xd9a441, ceiling: 0x3a1a34, glazed: false }); till(r, 2.6, 13.4); const felt = (x: number, z: number, h: number) => { r.fit.add(new THREE.CylinderGeometry(1.35, 1.35, 0.1, 28), 0x1f6b4a, x, 0.94, z); r.fit.add(new THREE.CylinderGeometry(1.45, 1.4, 0.12, 28), WOOD, x, 0.87, z); r.fit.cyl(x, 0, z, 0.35, 0.35, 0.85, INK); r.solid(x, z, 2.2, 2.2, 1); for (let i = 0; i < 4; i++) { const a = h + (i - 1.5) * 0.7; r.fit.box(x + Math.sin(a) * 0.7, 1, z + Math.cos(a) * 0.7, 0.16, 0.012, 0.24, 0xffffff); r.fit.cyl(x + Math.sin(a) * 1.05, 0.99, z + Math.cos(a) * 1.05, 0.07, 0.07, 0.1, GOODS[i]); } };
    felt(-3.4, 6.4, Math.PI); felt(3.4, 6.4, Math.PI); felt(-3.4, 10.6, Math.PI);
    r.fit.add(new THREE.CylinderGeometry(1.1, 0.9, 0.3, 26), WOOD, 3.4, 0.95, 10.6); r.fit.add(new THREE.CylinderGeometry(0.85, 0.85, 0.02, 26), 0x1f2a24, 3.4, 1.12, 10.6); r.fit.cyl(3.4, 0, 10.6, 0.4, 0.4, 0.8, INK); r.solid(3.4, 10.6, 1.9, 1.9, 1.2); for (let i = 0; i < 18; i++) r.fit.box(3.4 + Math.cos(i * 0.349) * 0.72, 1.12, 10.6 + Math.sin(i * 0.349) * 0.72, 0.13, 0.03, 0.13, i % 2 ? CORAL : INK);
    for (const s of [-1, 1]) for (let i = 0; i < 5; i++) { const x = s * 7.5, z = 2.2 + i * 1.15, f = r.fit; f.box(x, 0, z, 0.8, 1.9, 0.9, [CORAL, TEAL, MUSTARD, PLUM, 0x5b7fa8][i]); f.box(x - s * 0.41, 1.05, z, 0.05, 0.5, 0.66, 0xfff3dc); for (const k of [-0.2, 0, 0.2]) f.box(x - s * 0.44, 1.18, z + k, 0.03, 0.22, 0.15, [CORAL, MUSTARD, TEAL][(i + Math.round(k * 5) + 3) % 3]); f.box(x - s * 0.45, 0.8, z, 0.2, 0.08, 0.7, INK); f.box(x, 1.9, z, 0.6, 0.22, 0.7, 0xffe3b0); f.beam(x - s * 0.2, 1.2, z + 0.5, x - s * 0.3, 1.65, z + 0.54, 0.05, STEEL); } for (const s of [-1, 1]) r.solid(s * 7.5, 4.5, 0.9, 5.7, 2);
    counter(r, 0, 13.4, 8, 0x4a1a34, 0xd9a441); rack(r, 0, 14.7, 7.4, 'x', 1); for (let i = 0; i < 5; i++) { r.fit.cyl(-3 + i * 1.5, 0, 12.5, 0.18, 0.18, 0.7, INK); r.fit.cyl(-3 + i * 1.5, 0.7, 12.5, 0.2, 0.2, 0.08, CORAL); } plant(r, -7.3, 13.5); plant(r, 7.3, 13.5); plant(r, -2.2, 0.8); plant(r, 2.2, 0.8); r.sign('Casino Orla', 0, 3.25, 14.85, 4.2, '#6b1f4f', '#ffd36b');
    const suit: Look = { build: 1, fit: 'suit', hairS: 'tail', hatS: null, beard: null, coat: 0x26232c, under: 0xffffff, legs: 0x26232c, shoes: 0x1e1a1e, skin: 0xc98d62, hair: 0x1d1517, accent: CORAL, big: 0.97 };
    r.npcs.push({ name: 'Dealer', x: -3.4, z: 8.15, h: Math.PI, look: suit, staff: true }, { name: 'Dealer 2', x: 3.4, z: 8.15, h: Math.PI, look: { ...suit, build: 0, hairS: 'crop', skin: 0x7a4a30 }, staff: true }, { name: 'Croupier', x: 3.4, z: 12, h: Math.PI, look: { ...suit, hairS: 'bob', hair: 0x9a3f22, skin: 0xf2cbaa }, staff: true }, { name: 'Barman', x: 0.5, z: 14.1, h: Math.PI, look: { ...suit, build: 2, hairS: 'bald', beard: 'beard' }, staff: true }, { name: 'Doorman', x: -1.7, z: 2.2, h: Math.PI, guard: 'pistol', look: { ...suit, build: 2, hairS: 'buzz', skin: 0xecbd98 } }, { name: 'Pit boss', x: 0.4, z: 9.2, h: Math.PI, guard: 'smg', look: { ...suit, build: 0, hairS: 'swept', beard: 'moustache' } }, { name: 'Gambler', x: 6.6, z: 3.35, h: Math.PI / 2 }, { name: 'Gambler 2', x: -6.6, z: 5.65, h: -Math.PI / 2 }, { name: 'Gambler 3', x: 3.3, z: 4.7, h: 0 });
  },
  diner(r) {
    Object.assign(r, { w: 13, d: 9.6, paint: 0xf7c9b8, floor: CREAM, check: 0xb5302c, trim: 0xb5302c }); counter(r, 0.5, 6.7, 8.4, 0xb5302c, 0xd9dde2); for (let i = 0; i < 6; i++) { r.fit.cyl(-3 + i * 1.4, 0, 5.75, 0.06, 0.06, 0.68, STEEL); r.fit.cyl(-3 + i * 1.4, 0.66, 5.75, 0.2, 0.2, 0.09, TEAL); } r.box(0.5, 9.2, 8, 0.7, 0.95, STEEL); for (let i = 0; i < 4; i++) r.fit.cyl(-2 + i * 1.2, 0.95, 9.2, 0.18, 0.18, 0.22, i % 2 ? INK : 0xd9dde2); till(r, 3.8, 6.7);
    for (let i = 0; i < 3; i++) for (const s of [-1, 1]) { if (s > 0 && i === 2) continue; const x = s * 5.2, z = 1.7 + i * 2.3; table(r, x, z, 1.9, 0.8, CREAM); for (const k of [-1, 1]) { r.fit.box(x, 0, z + k * 0.78, 1.9, 0.45, 0.5, TEAL); r.fit.box(x, 0.45, z + k * 0.98, 1.9, 0.6, 0.12, TEAL); r.solid(x, z + k * 0.98, 1.9, 0.14, 1.05); } r.fit.cyl(x + 0.5, 0.77, z, 0.05, 0.04, 0.18, CORAL); }
    for (let i = 0; i < 4; i++) { const x = -2.6 + i * 2.1; r.fit.box(x, 2.6, 6.2, 0.03, 0.9, 0.03, INK); r.fit.cyl(x, 2.36, 6.2, 0.3, 0.1, 0.24, i % 2 ? TEAL : CORAL, 12); r.fit.cyl(x, 2.32, 6.2, 0.16, 0.2, 0.05, 0xfff3c8, 10); } r.fit.box(-2.7, 1.55, 9.5, 2.6, 1.15, 0.08, INK); for (let i = 0; i < 6; i++) r.fit.box(-3.3 + (i % 2) * 1.2, 2.42 - Math.floor(i / 2) * 0.3, 9.44, 0.95, 0.07, 0.03, i % 3 ? CREAM : MUSTARD);
    { const x = 5.6, z = 6.9; r.box(x, z, 1, 0.6, 1.3, 0xb5402f); r.fit.add(new THREE.CylinderGeometry(0.5, 0.5, 0.58, 18, 1, false, 0, Math.PI).rotateX(Math.PI / 2).rotateZ(Math.PI / 2), MUSTARD, x, 1.3, z); r.fit.box(x, 0.75, z - 0.31, 0.7, 0.4, 0.04, 0xfff3c8); r.fit.box(x, 0.2, z - 0.31, 0.7, 0.42, 0.04, TEAL); } r.fit.box(-0.1, 1.08, 6.75, 0.8, 0.42, 0.4, 0xcfe3e6); for (const k of [-0.2, 0.2]) r.fit.cyl(-0.1 + k, 1.12, 6.72, 0.15, 0.15, 0.09, 0xc98d5a);
    r.fit.box(1.2, 1.08, 6.7, 0.34, 0.1, 0.34, 0xc98d5a); r.fit.box(-1.4, 1.08, 6.7, 0.34, 0.1, 0.34, 0xb5302c); r.sign('Dee’s Diner', 0.5, 2.8, 9.5, 3.6, '#c22f2f', '#fff1d6');
    r.npcs.push({ name: 'Cook', x: 0.2, z: 8, h: Math.PI, staff: true, look: { build: 0, fit: 'tee', hairS: 'buzz', hatS: 'cap', beard: 'stubble', coat: 0xffffff, under: 0xffffff, legs: 0x3d4a63, shoes: INK, skin: 0xc98d62, hair: 0x33211b, accent: 0xb5302c, big: 1 } }, { name: 'Waitress', x: -3.1, z: 3, h: -Math.PI / 2, staff: true, look: { build: 1, fit: 'dress', hairS: 'tail', hatS: null, beard: null, coat: 0x2f8f8f, under: 0xffffff, legs: 0, shoes: 0xf4ead8, skin: 0xe3ae85, hair: 0x9a3f22, accent: 0xffffff, big: 0.96 } }, { name: 'Diner 3', x: 1.2, z: 5.72, h: 0, act: 'sit', lift: 0.28 }, { name: 'Diner 4', x: -5.2, z: 0.92, h: 0, act: 'sit' }, { name: 'Diner 5', x: 5.2, z: 4.78, h: Math.PI, act: 'sit' }, { name: 'Diner', x: 5.2, z: 0.92, h: 0, act: 'sit' }, { name: 'Diner 2', x: -5.2, z: 4.78, h: Math.PI, act: 'sit' });
  },
  guns(r) {
    Object.assign(r, { w: 9.6, d: 9, paint: 0x5a5148, floor: 0x7a5a42, trim: 0x2d2433, ceiling: 0x4a433c }); counter(r, -0.9, 5.6, 6.6, 0x3a2f3a, 0x9fc0c9); for (let i = 0; i < 6; i++) r.fit.box(-3.6 + i * 1.05, 1.085, 5.6, 0.5, 0.03, 0.16, i % 2 ? INK : STEEL); till(r, 1.9, 5.62); r.fit.box(-0.9, 0.7, 8.9, 7.4, 2, 0.08, 0x6b4a36); for (let i = 0; i < 14; i++) { const x = -4 + (i % 7) * 1.05, y = 1.1 + Math.floor(i / 7) * 0.75; r.fit.box(x, y, 8.8, 0.8, 0.07, 0.06, INK); r.fit.box(x - 0.28, y - 0.12, 8.8, 0.24, 0.14, 0.06, WOOD); r.fit.box(x + 0.02, y - 0.13, 8.8, 0.06, 0.14, 0.05, INK); }
    rack(r, -4.5, 2.7, 3.4, 'z', -1); r.box(3.6, 2, 1.1, 1.1, 0.8, 0x4f5a3c); r.box(3.6, 3.2, 1.1, 0.9, 0.6, OAK); r.fit.box(3.6, 0.8, 2, 0.5, 0.6, 0.35, 0x26232c); r.sign('Pawn & Arms', -0.9, 3.05, 8.82, 2.6, '#2d2433', '#ffbf3f');
    r.npcs.push({ name: 'Broker', x: -0.9, z: 6.6, h: Math.PI, guard: 'shotgun', look: { build: 2, fit: 'shirt', hairS: 'bald', hatS: null, beard: 'beard', coat: 0x6b7a4a, under: 0, legs: 0x2c2a33, shoes: INK, skin: 0xecbd98, hair: 0x9b979a, accent: MUSTARD, big: 1.04 } });
  },
  home(r) {
    Object.assign(r, { w: 11, d: 11, paint: 0xb9c4b0, floor: 0x9a6a48, trim: 0x5a3a34 }); rug(r, -1.8, 4.6, 3.6, 2.8, 0xb5402f, MUSTARD); sofa(r, -1.8, 6.4, 2.6, 0x3f6f7a, 1); table(r, -1.8, 4.7, 1.2, 0.7); r.box(-1.8, 2.4, 1.6, 0.4, 0.5, WOOD); r.fit.box(-1.8, 0.5, 2.4, 1.1, 0.65, 0.25, INK); r.fit.box(-1.8, 0.56, 2.54, 0.95, 0.52, 0.02, 0x7fb0bd);
    bed(r, 3.9, 9.4, 0x7a3a5e); lamp(r, 2.6, 10.4); r.box(5.1, 2.6, 0.6, 2.2, 2.2, WOOD); r.fit.box(4.78, 0.3, 2.6, 0.04, 1.8, 1.1, 0xcfe3e6); counter(r, -4, 10.4, 2.8, 0xb98d62, 0xe3d6c4); r.fit.box(-4.6, 1.08, 10.4, 0.5, 0.34, 0.36, CORAL); r.box(-2, 10.4, 0.8, 0.75, 1.9, 0xe9e2d6); table(r, 0.6, 9.6, 1.5, 1, OAK); chair(r, 0.6, 8.7, 0); r.fit.box(0.6, 0.77, 9.6, 1, 0.015, 0.7, 0x9fc0d0); r.fit.box(0.35, 0.785, 9.5, 0.3, 0.012, 0.2, CORAL); picture(r, 0.6, 1.4, 10.92, 1.8, 1.2, 0xd9c39c, 0x7fb0bd); plant(r, -4.9, 1.2); picture(r, -5.42, 1.5, 5.2, 1.4, 1, MUSTARD, 0x2f3f66, 'x');
  },
  house(r) {
    const t = [[0xdfe6dc, 0x7f8f7a, 0x5b7fa8], [0xeadfd2, PLUM, 0xb5402f], [0xe6ecf0, TEAL, MUSTARD]][r.tone % 3]; Object.assign(r, { w: 13, d: 14, paint: t[0], floor: 0xb08058, trim: 0xfaf4e8, ceiling: 0xfaf4e8 });
    r.divide(7, -6.5, 0.6, -2, t[0], 1.5); r.divide(7, 0.6, 6.5, 3.6, t[0], 1.4); r.divideZ(0.6, 7, 14, 9, t[0], 1.4);
    rug(r, -3.3, 3.6, 4, 3, t[1], CREAM); sofa(r, -3.4, 5.6, 2.8, t[2], 1); table(r, -3.4, 3.9, 1.3, 0.8); r.box(-3.4, 1, 2.4, 0.45, 0.55, WOOD); r.fit.box(-3.4, 0.55, 1, 1.5, 0.85, 0.08, INK); plant(r, -6, 0.9); picture(r, -6.42, 1.5, 3.6, 1.6, 1.1, 0x7fb0bd, 0x4f7a4a, 'x');
    counter(r, 5, 6.3, 2.8, 0xfaf4e8, 0x5b5560); r.box(6.05, 4, 0.8, 0.9, 2, 0xe3e6ea); r.box(6.1, 2.6, 0.7, 1.7, 0.95, 0xfaf4e8); table(r, 3, 3.2, 1.3, 1.6, OAK); chair(r, 3, 2, 0, t[2]); chair(r, 3, 4.4, Math.PI, t[2]);
    table(r, -4.6, 12.6, 2, 0.9, 0x74492e); chair(r, -4.6, 11.7, 0, INK); rack(r, -6.2, 9.6, 2.6, 'z', -1); rug(r, -3, 10.4, 3, 2.4, t[2], CREAM); if (r.id === 'show') safe(r, -1.2, 13.4); else { r.box(-1.2, 13.5, 1.6, 0.6, 1, WOOD); } picture(r, -3, 1.5, 13.92, 1.3, 0.9, MUSTARD, CORAL);
    bed(r, 4.6, 12.6, t[1]); r.box(2.9, 13.4, 0.6, 0.6, 0.55, WOOD); r.fit.cyl(2.9, 0.55, 13.4, 0.08, 0.14, 0.35, 0xffe3b0); r.box(6.1, 9, 0.6, 1.9, 2.1, 0xfaf4e8); r.box(1.1, 11.4, 0.55, 1.4, 0.85, WOOD);
    if (r.id !== 'show') r.npcs.push({ name: 'Owner', x: 4.6, z: 12.95, h: Math.PI, act: 'lie', lift: 0.38 });
  },
  bank(r) {
    Object.assign(r, { w: 15, d: 18, tall: 4.4, paint: 0xe8dcc0, floor: 0xd9cdb8, check: 0xc4b49a, trim: 0x5a2230 }); for (const s of [-1, 1]) for (const z of [3.4, 7]) { r.fit.cyl(s * 4.6, 0, z, 0.36, 0.32, 4.4, 0xfaf4e8, 14); r.fit.box(s * 4.6, 0, z, 0.9, 0.3, 0.9, 0xc4b49a); r.solid(s * 4.6, z, 0.75, 0.75, 4.4); } r.npcs.push({ name: 'Guard', x: 4.4, z: 9, h: Math.PI, guard: 'pistol', look: { build: 0, fit: 'cop', hairS: 'crop', hatS: 'police', beard: null, coat: 0x6b6256, under: 0xffffff, legs: 0x33302c, shoes: 0x141418, skin: 0xc98d62, hair: 0x33211b, accent: 0x2b2430, big: 1.02 } }); rug(r, 0, 4.4, 3, 5.6, 0x5a2230, 0xd9a441);
    counter(r, -2.6, 9.6, 9.4, 0x74492e, 0xe8dcc0); for (let i = 0; i < 5; i++) { r.fit.box(-7 + i * 2.2, 1.08, 9.6, 0.07, 1.1, 0.07, 0xd9a441); } r.fit.box(-2.6, 2.1, 9.6, 9.2, 0.08, 0.08, 0xd9a441); till(r, -2.6, 9.7); for (const s of [-1, 1]) { r.box(s * 6.6, 1.8, 0.8, 2.2, 0.45, 0x5a2230); }
    r.divide(12.6, -7.5, 7.5, 0, 0xcfc2a6, 2.2); const g = new Geo(); g.add(new THREE.CylinderGeometry(1.2, 1.2, 0.4, 28).rotateX(Math.PI / 2), 0x8b9099, 1.15, 1.2, 0); g.add(new THREE.CylinderGeometry(0.95, 0.95, 0.1, 28).rotateX(Math.PI / 2), 0xa9aeb6, 1.15, 1.2, -0.24); g.add(new THREE.TorusGeometry(0.4, 0.05, 8, 20), 0xd9a441, 1.15, 1.2, -0.36); for (let i = 0; i < 3; i++) g.beam(1.15 - Math.cos(i * 1.047) * 0.4, 1.2 - Math.sin(i * 1.047) * 0.4, -0.36, 1.15 + Math.cos(i * 1.047) * 0.4, 1.2 + Math.sin(i * 1.047) * 0.4, -0.36, 0.05, 0xd9a441); r.move('vault', g, -1.15, 0, 12.6); r.block.vault = r.solid(0, 12.6, 2.3, 0.4, 2.4);
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { r.fit.box(s * 7.2, 0, 13.6 + i * 1.1, 0.5, 2.6, 1.04, i % 2 ? 0xa9aeb6 : 0x8b9099); for (let k = 0; k < 4; k++) r.fit.box(s * 6.93, 0.4 + k * 0.6, 13.6 + i * 1.1, 0.05, 0.05, 0.3, 0xd9a441); } for (const s of [-1, 1]) r.solid(s * 7.2, 15.2, 0.6, 4.6, 2.6);
    for (const [i, x] of [-3.2, 0, 3.2].entries()) { table(r, x, 16.4, 1.5, 0.9, STEEL); const c = new Geo(); for (let k = 0; k < 15; k++) c.box(-0.5 + (k % 5) * 0.25, Math.floor(k / 5) * 0.1, 0, 0.21, 0.09, 0.45, k % 3 ? 0x8fb07a : 0xc9d9a8); r.move('cash' + i, c, x, 0.77, 16.4); }
    const drill = new Geo(); drill.box(0, 0.7, 0, 0.5, 0.5, 0.5, MUSTARD); drill.add(new THREE.CylinderGeometry(0.05, 0.02, 0.9, 8).rotateX(Math.PI / 2), STEEL, 0, 0.95, 0.6); for (const s of [-1, 1]) drill.beam(s * 0.1, 0.75, 0, s * 0.45, 0, -0.35, 0.06, INK); drill.beam(0, 0.75, 0, 0, 0, 0.3, 0.06, INK); r.move('drill', drill, 0, 0, 11.6).visible = false; r.sign('Bay Savings', -2.6, 3.4, 12.46, 4, '#e8dcc0', '#5a2230');
    for (const [i, x] of [-5.4, -2.9, -0.6].entries()) r.npcs.push({ name: 'Teller ' + (i + 1), x, z: 10.5, h: Math.PI, staff: true }); r.npcs.push({ name: 'Customer', x: 1.6, z: 5.6, h: 0 }, { name: 'Customer 2', x: -2.2, z: 7.6, h: 0 });
  },
};

/* ------------------------------------------------------------------ which doors there are */

export const rooms: Room[] = []; const add = (id: string, kind: Kind, name: string, at: { x: number; z: number; h: number }, tone = 0) => { const r = new Room(id, kind, name, at, rooms.length, tone); rooms.push(r); return r; };
TILLS.forEach((t, i) => add('till' + i, 'shop', t.name, t.at, i));
add('home', 'home', 'Safehouse', PLACES.home); add('diner', 'diner', 'Dee’s Diner', PLACES.diner); [PLACES.guns, PLACES.guns2, PLACES.guns3].forEach((g, i) => add('guns' + i, 'guns', 'Pawn & Arms', g)); add('bank', 'bank', 'Bay Savings', PLACES.bank);
export const addRoom = add, room = (id: string) => rooms.find(r => r.id === id)!;

/* ------------------------------------------------------------------ going in and out */

let moving: { t: number; go: () => void; done: boolean } | null = null, now: Room | null = null, cops = 0, seenIn = 0, chase: Person[] = [];
const through = (go: () => void) => { if (moving) return; G.freeze = true; sfx.door(); ui.blink(true); moving = { t: 0, go, done: false }; };
/** Close enough, and angry enough, to stop you doing anything calm. */
export const underFire = () => G.people.some(q => !q.dead && !q.gone && q.down <= 0 && q.side !== 'player' && hostileTo(q, G.player) && Math.abs(q.y - G.player.y) < 12 && dist(q.x, q.z, G.player.x, G.player.z) < 55) || G.cars.some(c => c.driver === 'ai' && (c.role === 'gang' || (c.role === 'cop' && wanted() > 0)) && dist(c.x, c.z, G.player.x, G.player.z) < 60);
export function enter(r: Room) {
  const p = G.player; if (p.car) { ui.toast('Get out of the car first'); return; } if (moving || G.room || p.down > 0) return;
  through(() => {
    r.build(); chase = G.people.filter(q => q.side === 'gang' && q.hostile && !q.dead && Math.abs(q.y - p.y) < 6 && dist(q.x, q.z, p.x, p.z) < 26).slice(0, 2); seenIn = 0; now = r; G.room = r; r.group.visible = true; env.inside = true; p.x = r.at.x; p.z = r.at.z + 2; p.y = r.y; p.h = cam.yaw = 0; cam.pitch = 0.24; cam.ground = p.y; cam.dist = 2.5; settleCrew(0.5); cops = wanted() ? (G.seen ? 8 : 18) : 20;
    ui.hush(); r.riot = r.call = false; r.riotT = 0; r.people = (G.time < r.shut ? [] : r.npcs).map(n => { const w = r.world(n.x, n.z), q = new Person('civ', w.x, w.z, n.h, n.look ?? civLook(), 70); q.y = r.y; q.name = n.name; q.act = n.act ?? ''; q.lift = n.lift ?? 0; if (n.act === 'lie') q.face = -1; q.mission = q.hold = true; q.greets = !!n.staff; q.drop = Math.floor(rnd(15, 90)); if (n.act) q.fix = () => ({ ...w, y: r.y, h: n.h }); addPerson(q); return q; }); if (G.time < r.shut) ui.toast('Everybody’s cleared out. Give it a couple of minutes'); else r.onEnter?.(); ui.place(r.name, Math.max(0, G.save.turf[G.district] ?? 0));
  });
}
const settleCrew = (dz: number) => { let i = 0; for (const q of G.people) if (q.crew && !q.car && !q.dead) { const s = i++ % 2 ? 1 : -1; q.x = G.player.x + s * (1.5 + (i >> 1) * 0.5); q.z = G.player.z + dz; q.y = G.player.y; q.vy = q.vx = q.vz = 0; pushOut(q, 0.36, q.y); } };
export function leave() { const r = now; if (!r) return; through(() => { const p = G.player; clear(); p.x = r.at.x; p.z = r.at.z; p.y = floorY(p.x, p.z); p.vy = 0; pushOut(p, 0.4, p.y); p.h = cam.yaw = r.at.h; cam.pitch = 0.22; cam.ground = p.y; cam.dist = 4; settleCrew(0); }); }
/** Tidies the room away, however you left it. */
function clear() { const r = now; now = null; G.room = null; env.inside = false; if (!r) return; if (r.riot && r.kind !== 'house') r.shut = G.time + 120; r.riot = false; r.group.visible = false; r.people = []; for (const q of G.people) if (q !== G.player && !q.crew && q.y < -40) q.gone = true; G.drops = G.drops.filter(d => d.y > -40); }
export const indoors = (r: Room) => now === r && !moving;
export const crossing = () => !!moving;
/** The view from the windows of wherever you are. */
export function drawView() { if (now?.built) drawStreet({ x: now.at.x, y: now.y, z: now.at.z, out: now.out, group: now.group, panes: now.panes }); }
export function* goIn(r: Room): Job { enter(r); while (!indoors(r)) yield; }
/** Brings trouble through the front door. */
export function raid(r: Room, n: number, guns: WeaponId[], side: 'cop' | 'gang' = 'cop', look = copLook) { for (let i = 0; i < n; i++) { const w = r.world((i % 2 ? 1 : -1) * 0.5, 0.9 + i * 0.3), q = new Person(side, w.x, w.z, 0, look(), side === 'cop' ? 80 + wanted() * 10 : 70); q.y = r.y; q.weapon = pick(guns); q.drop = 20; q.hostile = side === 'gang'; addPerson(q); } sfx.door(); }
export function updateRooms(dt: number) {
  if (moving) { moving.t += dt; if (!moving.done && moving.t > 0.26) { moving.done = true; moving.go(); ui.blink(false); G.freeze = false; } if (moving.t > 0.42) moving = null; }
  if (!now) return; const p = G.player; if (G.room !== now || p.y > -40 || G.mode === 'down' && G.downT < 0.6) { clear(); return; }
  if (G.mode !== 'play') return; seenIn += dt; if (chase.length && seenIn > 3) { for (const q of chase) if (!q.dead && !q.gone) { const w = now.world(rnd(-0.6, 0.6), 1); q.x = w.x; q.z = w.z; q.y = now.y; q.vy = 0; q.home = null; q.think = 0; } chase = []; sfx.door(); ui.toast('They’ve followed you in'); }
  trouble(now, dt);
  if (wanted() > 0) { cops -= dt; if (cops <= 0) { cops = 20; if (G.people.filter(q => q.side === 'cop' && !q.dead && q.y < -40).length < 3) { raid(now, wanted() > 2 ? 3 : 2, wanted() > 2 ? ['shotgun', 'smg'] : ['pistol']); ui.toast('Police at the door'); } } } else cops = Math.max(cops, 14);
}
export const resetRooms = () => { clear(); moving = null; for (const r of rooms) r.shut = r.empty = 0; };
/** It kicks off: guards draw, staff freeze, and customers freeze or run for the door. `call` means somebody rings the police. */
export function riot(r: Room, call = true) {
  if (r.riot) return; r.riot = true; r.riotT = 0; r.call = call; const p = G.player, way = r.world(0, 0.7); let n = 0;
  for (const q of r.people) { const s = r.npcs.find(k => k.name === q.name)!; if (q.dead || q.gone) continue; q.panic = 0; q.fix = null; q.lift = 0; q.act = ''; if (s.guard) { q.side = 'gang'; q.gang = -2; q.hostile = true; q.weapon = s.guard; q.hp = q.max = 95; q.hold = false; q.home = null; q.think = 0; } else if (s.staff || dist(q.x, q.z, p.x, p.z) < 3.2 || n++ % 2) q.act = 'hands'; else q.goal = way; }
  const t = r.people.find(q => !q.dead && q.act === 'hands'); if (t && call) ui.say(t.name.replace(/ \d$/, ''), pick(['Don’t shoot! I’ve got a cat!', 'Whatever you want! Not the shoes!', 'I didn’t see anything. I’m not seeing it now.', 'Oh, not on a Sunday.']));
}
let prey: Person | null = null, purse: Marker | null = null;
/** Takes what someone's carrying. */
function rob(q: Person) { const r = now!; if (!r.riot) riot(r); if (q.dead || q.took) return; q.took = true; q.act = q.side === 'gang' ? '' : 'hands'; q.goal = null; addCash(q.drop); q.drop = 0; sfx.tap(); if (Math.random() < 0.4) ui.say(q.name.replace(/ \d$/, ''), pick(['That’s everything. There’s a loyalty card in there.', 'It’s mostly receipts.', 'My husband’s going to be furious. Finally.'])); }
function trouble(r: Room, dt: number) {
  const p = G.player; purse ??= addMarker({ x: 0, z: 0, y: 0, r: 1.3, label: '', verb: '', color: 0, glyph: '', silent: true, show: () => !!prey && !!G.room && !moving, act: () => prey && rob(prey) }); prey = null;
  if (r.kind !== 'house' && !r.riot && r.people.some(q => q.dead || q.panic > 0 || q.hp < q.max)) riot(r); if (r.riot) { r.riotT += dt; if (r.call && r.riotT > 13) { r.call = false; crime(60); cops = Math.min(cops, 15); ui.toast('Somebody’s called the police'); } }
  let b = 1.9; for (const q of r.people) { if (!r.riot && !q.dead && !q.gone) q.mission = q.hold = true; if (q.dead || q.gone || q.took || q.goal || q.side !== 'civ' || r.kind === 'house' || !(q.act === 'hands' || holdingGun())) continue; const d = dist(q.x, q.z, p.x, p.z); if (d < b) { b = d; prey = q; } }
  if (prey) { purse.x = prey.x; purse.z = prey.z; purse.y = r.y; purse.verb = prey.act === 'hands' ? 'Take their wallet' : 'Rob them'; }
}
export const alarmed = (t: number) => { cops = Math.min(cops, t); };

/* ------------------------------------------------------------------ doing things with your hands */

/** Runs a job while something else keeps ticking alongside it. */
export function* along<T>(g: Generator<void, T, number>, side: (dt: number) => void): Generator<void, T, number> { let dt = 0; for (;;) { const s = g.next(dt); if (s.done) return s.value; dt = yield; side(dt); } }
/** Stay put and keep at it. False if you walk away or get hit. */
export function* work(label: string, secs: number, each?: (k: number) => void): Generator<void, boolean, number> { const p = G.player, x = p.x, z = p.z; let t = 0; while (t < secs) { const dt = yield; if (dist(p.x, p.z, x, z) > 0.9 || p.down > 0 || p.dead || !G.room) { ui.progress('', 0); return false; } t += dt; ui.progress(label, t / secs); each?.(clamp(t / secs, 0, 1)); } ui.progress('', 0); return true; }
export const holdingGun = () => !WEAPONS[G.player.weapon].melee;
