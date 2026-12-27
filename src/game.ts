import { BUSINESSES, DISTRICTS, MOORINGS, RAMPS, GANGS, PLACES, RANKS, STAR_HEAT, STASHES, WALK, WEAPONS, WEAPON_ORDER, WORLD, districtAt, type CarType, type WeaponId } from './config';
import { audio, loops, sfx } from './audio';
import { Car, collideCars, driveCar, touches } from './cars';
import { burst, camera, dropBeacon, env, makeBeacon, puff, shotLine, type Beacon } from './gfx';
import { inp } from './input';
import { angDiff, clamp, dist, ease, headingTo, lerp, money, pick, rnd, seeded } from './math';
import { Person, animatePerson, civLook, copLook, gangLook, type Look } from './people';
import * as ui from './ui';
import { pushOut } from './collide';
import { at, best, edges, field, floorY, nearestLane, nodes, onRoad, project, slotsAround, surfaceY, type Edge, type Field, type Slot } from './roads';
import { SEA, blockNear, blocks, inCity, landH } from './terrain';
import { castRay, clearLine, cullFrom, lotsForCars, signal, updateProps } from './world';

/* ------------------------------------------------------------------ state and saving */

export interface SaveData {
  v: 1; cash: number; respect: number; guns: Partial<Record<WeaponId, number>>; weapon: WeaponId; armor: number; hp: number;
  turf: number[]; story: number; crew: number; x: number; z: number; t: number; bestRace: number; kills: number; won: boolean; map: number; found: number[]; look: Look | null;
  who: 0 | 1; met: boolean; together: boolean; bond: number; looks: (Look | null)[]; jobs: string[]; done: Record<string, number>; tapes: number[]; jumps: number[]; owned: number[]; fit: number; flags: Record<string, string>;
}
export const freshSave = (): SaveData => ({ v: 1, cash: 40, respect: 0, guns: { fists: 0, pistol: 48 }, weapon: 'pistol', armor: 0, hp: 100, turf: DISTRICTS.map(d => d.gang), story: 0, crew: 0, x: PLACES.home.x + 6, z: PLACES.home.z, t: 0, bestRace: 0, kills: 0, won: false, map: 2, found: [], look: null, who: 0, met: false, together: false, bond: 0, looks: [null, null], jobs: [], done: {}, tapes: [], jumps: [], owned: [], fit: 0, flags: {} });
/** The story used to be a plain counter over ten jobs; now jobs are remembered by name. */
const OLD_JOBS = ['Late payers', 'Borrowed wheels', 'Your name on it', 'The bookkeeper', 'Night freight', 'Bay Savings', 'King of the bay', 'The long way down', 'Cargo hold', 'High ground'];
const KEY = 'vesper-bay-save';
export function loadSave(): SaveData | null { try { const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as SaveData | null; if (!s || s.v !== 1) return null; const n = { ...freshSave(), ...s };
  if (s.map !== 2) { const f = freshSave(); Object.assign(n, { map: 2, x: f.x, z: f.z, found: [] }); n.guns = { ...s.guns, pistol: (s.guns.pistol ?? 0) + 48 }; }   // saves from the first, smaller map keep everything but their position
  if (!s.jobs) { n.jobs = OLD_JOBS.slice(0, s.story); n.looks = [s.look, null]; }
  n.turf = DISTRICTS.map((d, i) => s.turf[i] ?? d.gang); return n; } catch { return null; } }
export function writeSave() { if (!G.ready) return; const p = G.player, s = G.save; const o0 = G.room ? G.room.at : p.car ?? p; s.x = o0.x; s.z = o0.z; s.hp = Math.max(30, p.hp); s.weapon = p.weapon; s.t = env.t; s.crew = G.people.filter(q => q.crew && !q.dead && q !== G.partner).length; s.story = s.jobs.length; try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private browsing: play on without saving */ } }

export const YOU: Look = { build: 0, fit: 'jacket', hairS: 'swept', hatS: null, beard: 'stubble', coat: 0xd94a30, under: 0xf4ead8, legs: 0x2f3548, shoes: 0xf4ead8, skin: 0xd9a074, hair: 0x2a1a18, accent: 0x2f2b33, big: 1.03 };
export const INES: Look = { build: 1, fit: 'jacket', hairS: 'tail', hatS: null, beard: null, coat: 0x2f8f8f, under: 0x26232c, legs: 0x26232c, shoes: 0xd94a30, skin: 0xa56b45, hair: 0x1d1517, accent: 0xf0b23a, big: 0.98 };
export const NAMES = ['Theo', 'Ines'] as const;
export const G = {
  mode: 'title' as 'title' | 'play' | 'menu' | 'down', ready: false, time: 0,
  save: freshSave(), player: new Person('player', 0, 0, 0, YOU, 100),
  people: [] as Person[], cars: [] as Car[], drops: [] as { x: number; z: number; y: number; v: number; life: number; gun?: WeaponId; stash?: number }[],
  heat: 0, unseen: 0, seen: false, bust: 0, hurtT: 9, target: null as Person | Car | null,
  waypoint: null as { x: number; z: number } | null, goal: null as { x: number; z: number } | null,
  war: null as { d: number; wave: number; foes: Person[]; t: number } | null,
  shake: 0, mission: false, shells: [] as Shell[], scope: false, slow: false, mirror: false, dry: { x: 0, z: 0 }, partner: null as Person | null, cut: null as Cut | null, dive: null as Dive | null, perch: null as Perch | null, room: null as { at: { x: number; z: number }; y: number } | null, engine: 0, freeze: false, speaker: '', range: false, seat: null as (() => { x: number; y: number; z: number }) | null, saved: -999, desc: '', descKey: '', jumpT: 0, jump: -1, near: null as Marker | null, nearCar: null as Car | null, district: -1, downT: 0,
};
/** A staged shot: the camera sits at (x, y, z) looking at (tx, ty, tz) while people talk. */
export interface Cut { x: number; y: number; z: number; tx: number; ty: number; tz: number; fov?: number }
/** Somewhere high up that you're about to step off: a mast, or an aeroplane's door. */
export interface Perch { x: number; y: number; z: number; ok: boolean; label: string; leave: string; go: boolean; quit: boolean; cam?: { x: number; y: number; z: number } }
export interface Dive { open: boolean; t: number; vy: number }
interface Shell { x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number; rocket: boolean; by: Person; dmg: number }
export const cam = { yaw: 0, pitch: 0.22, dist: 5, idle: 9, x: 0, y: 5, z: 0, ground: 0 };
export const wanted = () => { let n = 0; for (const h of STAR_HEAT) if (G.heat >= h) n++; return n; };
export const rank = () => { let r = 0; RANKS.forEach(([v], i) => { if (G.save.respect >= v) r = i; }); return r; };
export const pos = () => G.player.car ?? G.player;
export const maxHp = () => 100 + G.save.fit;
export const lead = () => NAMES[G.save.who], other = () => NAMES[1 - G.save.who];

export function addCash(n: number, quiet = false) { G.save.cash = Math.max(0, G.save.cash + n); if (n > 0 && !quiet) sfx.cash(); ui.cashPop(n); }
export function addRespect(n: number) { const r = rank(); G.save.respect += n; if (rank() > r) { ui.banner(RANKS[rank()][1], 'You moved up a rank'); sfx.win(); } }
export function crime(n: number, cap = 9) { const before = wanted(); if (cap <= before) return; G.heat = Math.min(G.heat + n, cap < 5 ? STAR_HEAT[cap] - 1 : 480); G.unseen = 0; if (wanted() > before) sfx.star(); }

/* ------------------------------------------------------------------ markers */

export interface Marker { x: number; z: number; r: number; label: string; verb: string; color: number; glyph: string; show: () => boolean; act: () => void; beacon: Beacon | null; big?: boolean; silent?: boolean; y?: number }
export const markers: Marker[] = [];
export function addMarker(m: Omit<Marker, 'beacon'>): Marker { const k = { ...m, beacon: null }; markers.push(k); return k; }
export function removeMarker(m: Marker) { if (m.beacon) dropBeacon(m.beacon); m.beacon = null; const i = markers.indexOf(m); if (i >= 0) markers.splice(i, 1); }
function updateMarkers() {
  const p = pos(); G.near = null; let best = 1e9;
  for (const m of markers) {
    const on = m.show(), d = dist(p.x, p.z, m.x, m.z);
    if (on && d < 130 && !m.silent) { m.beacon ??= makeBeacon(m.color, m.r, m.label); const b = m.beacon; b.group.visible = true; b.group.position.set(m.x, m.y ?? floorY(m.x, m.z), m.z); b.ring.scale.y = 1 + Math.sin(G.time * 3) * 0.15; const s = m.y !== undefined ? 0.36 : clamp(d / 14, 0.75, 3.2); b.label.scale.set(4.2 * s, 0.79 * s, 1); b.label.position.y = m.y !== undefined ? 1.95 : 2.5 + s * 0.7; b.label.visible = d < 90 && (m.y === undefined || Math.hypot(cam.x - m.x, cam.z - m.z) > 2.6); }
    else if (m.beacon) { dropBeacon(m.beacon); m.beacon = null; }
    if (on && d < m.r + (G.player.car ? 3.2 : 0.7) && d < best && Math.abs(p.y - (m.y ?? floorY(m.x, m.z))) < 3) { best = d; G.near = m; }
  }
}

/* ------------------------------------------------------------------ spawning */

export function addPerson(p: Person) { p.y = floorY(p.x, p.z, p.y || 1e9); G.people.push(p); return p; }
export function addGang(gang: number, x: number, z: number, weapon: WeaponId, o: { boss?: boolean; hostile?: boolean; mission?: boolean } = {}) {
  const pt = { x, z }; pushOut(pt, 0.5, floorY(x, z)); const p = new Person(gang === 0 ? 'player' : 'gang', pt.x, pt.z, rnd(6), gangLook(GANGS[gang].coat, o.boss), o.boss ? 420 : 70);
  p.gang = gang; p.weapon = weapon; p.boss = !!o.boss; p.hostile = !!o.hostile; p.mission = !!o.mission; p.home = { x: pt.x, z: pt.z }; p.drop = o.boss ? 900 : Math.floor(rnd(15, 60)); return addPerson(p);
}
export function addCar(type: CarType, x: number, z: number, h: number, paint?: number, y = 1e9) { const c = new Car(type, x, z, h, paint, y); if (c.def.kind === 'boat') c.y = SEA + 0.18; G.cars.push(c); return c; }
export function addCrew() { const p = G.player, a = rnd(6), q = addGang(0, p.x + Math.sin(a) * 1.2, p.z + Math.cos(a) * 1.2, G.save.story >= 5 ? 'smg' : 'pistol'); q.crew = true; q.home = null; q.hp = q.max = 130; q.drop = 0; if (G.room) q.y = p.y; return q; }
/* ------------------------------------------------------------------ the two of you */

const lookOf = (w: number): Look => ({ ...(w ? INES : YOU), ...G.save.looks[w] });
/** What time together is worth. Each step makes your partner tougher and sharper. */
export const BOND: [number, string, string][] = [[0, 'Strangers', 'They watch your back'], [6, 'Partners', 'They pull you up once when you go down'], [16, 'Close', 'They shoot straighter and take more hits'], [32, 'Inseparable', 'Hold-ups go twice as fast'], [55, 'Family', 'They get you up every time']];
export const bondLevel = () => { let l = 0; BOND.forEach(([n], i) => { if (G.save.bond >= n) l = i; }); return l; };
export function addBond(n: number) { if (!G.partner || !G.save.met) return; const l = bondLevel(); G.save.bond += n; if (bondLevel() > l) { ui.banner(BOND[bondLevel()][1], `You and ${other()}: ${BOND[bondLevel()][2].toLowerCase()}`); sfx.win(); } }
export function joinPartner() {
  if (G.partner || !G.save.met) return; const p = G.player, q = new Person('player', p.x + 1.4, p.z - 1.2, p.h, lookOf(1 - G.save.who), 160 + bondLevel() * 40); q.y = p.y; q.gang = 0; q.crew = true; q.name = other(); q.weapon = G.save.story >= 6 ? 'rifle' : 'smg'; pushOut(q, 0.4, q.y); G.people.push(q); G.partner = q; G.save.together = true; if (p.car) q.car = p.car;
}
/** Quick trip between places you own. */
export function travel(x: number, z: number) { const p = G.player; G.room = null; p.act = ''; if (p.car) { p.car.driver = null; p.car = null; } for (const q of G.people) q.car = q.car && !q.crew ? q.car : null; p.x = x; p.z = z; p.y = floorY(x, z); p.vy = 0; pushOut(p, 0.5, p.y); cam.ground = p.y; for (const q of G.people) if (q.crew) { q.x = p.x + rnd(-2, 2); q.z = p.z + rnd(1, 2); q.y = p.y; q.vy = 0; } G.cars = G.cars.filter(c => c.mission); G.people = G.people.filter(q => q === p || q.crew || q.mission); G.time += 0; for (const q of slots) { q.car = null; q.wait = 0; } for (let i = 0; i < 60; i++) { popT = 0; populate(0.2); } }
export function needPlane() { if (!plane || plane.gone || plane.wreck || dist(plane.x, plane.z, HANGAR.x, HANGAR.z) > 30) plane = addCar('plane', HANGAR.x, HANGAR.z, Math.PI / 2); }
export function splitUp() { if (!G.partner) return; G.partner.gone = true; G.partner = null; G.save.together = false; }
/** Swaps who you're playing. You trade places, so the camera cuts to wherever the other one is standing. */
export function switchLead() {
  const p = G.player, q = G.partner; if (!q || G.mode !== 'play' || G.cut || G.dive || G.seat || G.perch || q.fix || p.act) return; if (q.down > 0 || p.down > 0) { ui.toast('Not while someone’s on the floor'); return; }
  if (!p.car && !q.car) { for (const k of ['x', 'y', 'z', 'h'] as const) { const t = p[k]; p[k] = q[k]; q[k] = t; } cam.yaw = p.h; cam.ground = p.y; } const hp = p.hp / maxHp(); p.hp = clamp((q.hp / q.max) * maxHp(), 20, maxHp()); q.hp = clamp(hp * q.max, 20, q.max); const l = p.look; p.look = q.look; q.look = l; G.save.who = (1 - G.save.who) as 0 | 1; q.name = other(); p.name = lead(); sfx.swap(); ui.place(lead(), 0);
}
function updatePartner(dt: number) {
  const q = G.partner; if (!q) { if (G.save.together && G.save.met) joinPartner(); return; } if (q.gone || q.dead) { G.partner = null; return; } if (q.hp < q.max && q.down <= 0) q.hp = Math.min(q.max, q.hp + dt * 4);
  if (q.car && q.car === G.player.car) {                    // riding with you: they handle the shooting
    q.cool -= dt; if (q.cool <= 0) { q.cool = 0.22 - bondLevel() * 0.015; let b: Person | Car | null = null, bd = 42; for (const e of G.people) if (!e.car && hostileTo(q, e)) { const d = dist(q.x, q.z, e.x, e.z); if (d < bd && Math.abs(e.y - q.y) < 6) { bd = d; b = e; } } for (const c of G.cars) if (c.driver === 'ai' && !c.wreck && (c.role === 'gang' || (c.role === 'cop' && wanted() >= 2) || (c.role === 'flee' && c.mission && c.cruise > 0))) { const d = dist(q.x, q.z, c.x, c.z); if (d < bd && Math.abs(c.y - q.y) < 6) { bd = d; b = c; } }
      if (b && clearLine(q, b)) { const w = q.weapon; q.weapon = 'smg'; q.accuracy = 1.5 - bondLevel() * 0.25; shoot(q, headingTo(q.x, q.z, b.x, b.z), (b.y - q.y - 0.3) / Math.max(4, bd)); q.weapon = w; } else q.cool = 0.4; }
  }
}
const inView = (x: number, z: number) => { const dx = x - cam.x, dz = z - cam.z; return dx * Math.sin(cam.yaw) + dz * Math.cos(cam.yaw) > -4; };
const cornersOf = (b: number) => { const q = blocks[b], w = WALK / 2; return [[q.x0 + w, q.z0 + w], [q.x1 - w, q.z0 + w], [q.x1 - w, q.z1 - w], [q.x0 + w, q.z1 - w]]; };
const footways = edges.filter(e => (e.kind === 'road' && e.hw <= 7) || e.kind === 'lane' || e.name === 'Perla Causeway');

/* Parked cars: kerbside in town, on driveways and verges elsewhere, and in the car parks. */
const slots: { x: number; y: number; z: number; h: number; type: CarType; car: Car | null; wait: number }[] = [];
{ const r = seeded(5), kinds: CarType[][] = [['sports', 'coupe', 'limo', 'sports', 'jeep'], ['sedan', 'coupe', 'hatch', 'taxi', 'limo'], ['van', 'pickup', 'truck', 'sedan'], ['hatch', 'sedan', 'pickup', 'coupe', 'van'], ['coupe', 'sports', 'sedan', 'hatch', 'limo'], ['van', 'pickup', 'truck', 'jeep'], ['hatch', 'hatch', 'jeep', 'van'], ['sedan', 'pickup', 'hatch', 'jeep', 'sedan'], ['van', 'truck', 'sedan', 'limo'], ['jeep', 'pickup', 'jeep']];
  const add = (x: number, z: number, h: number, y = 1e9) => { if (!Object.values(PLACES).some(p => dist(p.x, p.z, x, z) < 9)) slots.push({ x, y, z, h, type: pick(kinds[districtAt(x, z)], r), car: null, wait: 0 }); };
  for (const e of edges) { const verge = e.kind === 'road' && e.hw <= 6; if (!e.park && !verge) continue; for (const s of [1, -1]) for (let k = e.ra + 7; k < e.len - e.rb - 5; k += e.park ? 13 : 34) { if (r() > (e.park ? 0.5 : 0.45)) continue; const p = at(e, k), o = e.park || e.hw + 1.6, x = p.x - p.dz * s * o, z = p.z + p.dx * s * o; if (inCity(x, z) && !blockNear(x, z)) continue; if (verge && onRoad(x, z, 1, e)) continue; add(x, z, Math.atan2(p.dx * s, p.dz * s)); } }
}
/** Car parks are laid out while the city is built, so they join the list afterwards. */
export function addLots() { for (const l of lotsForCars) slots.push({ x: l.x, y: 1e9, z: l.z, h: l.h, type: pick(['sedan', 'hatch', 'coupe', 'jeep', 'van'] as const), car: null, wait: 0 }); }

const moored: (Car | null)[] = [], moorT: number[] = []; let plane: Car | null = null; export const HANGAR = { x: 612, z: -548 };
let popT = 0;
function populate(dt: number) {
  const p = pos(); popT -= dt; if (popT > 0) return; popT = 0.18; const far = (o: { x: number; z: number }, d: number) => dist(o.x, o.z, p.x, p.z) > d, fast = (G.player.car?.speed ?? 0) > 18;
  for (const s of slots) {
    if (s.car && (s.car.gone || s.car.driver || far(s, 170) || dist(s.car.x, s.car.z, s.x, s.z) > 8)) { if (far(s.car, 160) && !s.car.driver && !s.car.mission) s.car.gone = true; s.car = null; s.wait = G.time + 60; }
    if (!s.car && G.time > s.wait && G.cars.length < 34 && !far(s, 120) && (far(s, 55) || !inView(s.x, s.z) || G.time < 2) && !G.cars.some(c => dist(c.x, c.z, s.x, s.z) < 6)) { s.car = addCar(s.type, s.x, s.z, s.h, undefined, s.y); s.car.idle = 1; }
  }
  MOORINGS.forEach((m, i) => { const c = moored[i]; if (c && !c.gone && !c.wreck && (c.driver || dist(c.x, c.z, m.x, m.z) < 12)) return; if (c && c.driver === 'player') return; if (!far(m, 210) && far(m, 26) && G.time > (moorT[i] ?? 0) || G.time < 2 && !far(m, 210)) { moorT[i] = G.time + 50; moored[i] = addCar('boat', m.x, m.z, m.h); } });
  if (!far(HANGAR, 260) && (!plane || plane.gone || plane.wreck || (!plane.driver && dist(plane.x, plane.z, HANGAR.x, HANGAR.z) > 30)) && far(HANGAR, 24)) plane = addCar('plane', HANGAR.x, HANGAR.z, Math.PI / 2);
  if (p.y - landH(p.x, p.z) > 55) return;                  // nobody spawns traffic for people in aeroplanes
  const traffic = G.cars.filter(c => c.role === 'traffic' && c.driver === 'ai').length;
  if (traffic < 17 && G.cars.length < 42) for (const s of [pick(slotsAround(p.x, p.z, 36, fast ? 230 : 170)), pick(slotsAround(p.x, p.z, 36, 170))]) {
    if (!s || !(far(s, 105) || (!inView(s.x, s.z) && far(s, 40)) || G.time < 2) || G.cars.some(c => dist(c.x, c.z, s.x, s.z) < 15 && Math.abs(c.y - s.y) < 4)) continue;
    const e = edges[s.e], big = e.kind === 'freeway' || e.hw >= 9, c = addCar(pick(big ? (['sedan', 'taxi', 'coupe', 'van', 'truck', 'bus', 'hatch', 'sports', 'pickup', 'limo'] as const) : (['sedan', 'sedan', 'taxi', 'coupe', 'van', 'pickup', 'hatch', 'hatch', 'sports', 'jeep'] as const)), s.x, s.z, s.h, undefined, s.y + 0.5);
    c.driver = 'ai'; c.role = 'traffic'; c.cruise = rnd(0.85, 1.12); setRoute(c, s); const v = e.v * 0.8; c.vx = Math.sin(s.h) * v; c.vz = Math.cos(s.h) * v;
  }
  if (G.people.filter(q => q.side === 'civ' && !q.mission).length < 26) {
    let q: Person | null = null; const ok = (x: number, z: number) => far({ x, z }, 14) && !far({ x, z }, 115) && (!inView(x, z) || far({ x, z }, 52) || G.time < 2);
    if (inCity(p.x, p.z)) { const b = pick(blocks.map((o, i) => [o, i] as const).filter(([o]) => dist((o.x0 + o.x1) / 2, (o.z0 + o.z1) / 2, p.x, p.z) < 125)); if (b) { const i = Math.floor(rnd(4)), c = cornersOf(b[1]), m = c[i], n = c[(i + 1) % 4], k = rnd(), x = lerp(m[0], n[0], k), z = lerp(m[1], n[1], k); if (ok(x, z)) { q = new Person('civ', x, z, 0, civLook(), 55); q.blk = b[1]; q.cw = Math.random() < 0.5 ? 1 : -1; q.corner = q.cw > 0 ? (i + 1) % 4 : i; } } }
    else { const e = pick(footways), k = rnd(e.len), o = at(e, k), s = Math.random() < 0.5 ? 1 : -1, x = o.x - o.dz * s * (e.hw + 1.5), z = o.z + o.dx * s * (e.hw + 1.5); if (ok(x, z)) { q = new Person('civ', x, z, 0, civLook(), 55); q.we = e.id; q.ws = k; q.wd = Math.random() < 0.5 ? 1 : -1; q.side2 = s; } }
    if (q) { addPerson(q); q.drop = Math.random() < 0.6 ? Math.floor(rnd(4, 26)) : 0; }
  }
  DISTRICTS.forEach((d, i) => {                          // Crews hold their corners; yours do too once you own them
    if (far(d.hq, 110) || G.war?.d === i || G.people.some(q => q.district === i && !q.dead) || G.time < (hqWait[i] ?? 0) || (!far(d.hq, 30) && G.time > 3)) return;
    const own = G.save.turf[i], n = own === 0 ? 2 : Math.min(6, d.strength); for (let k = 0; k < n; k++) { const q = addGang(own, d.hq.x + rnd(-6, 6), d.hq.z + rnd(-1.5, 1.5), own === 0 ? 'smg' : guardGun(i, k)); q.district = i; }
  });
  STASHES.forEach((t, i) => { if (!G.save.found.includes(i) && !far(t, 120) && !G.drops.some(d => d.stash === i)) G.drops.push({ x: t.x, z: t.z, y: floorY(t.x, t.z), v: t.n, life: 1e9, gun: t.w, stash: i }); });
  for (const q of G.people) if (q !== G.player && !q.crew && !q.mission && !q.car && far(q, q.side === 'cop' ? 90 : 135)) q.gone = true;
  for (const c of G.cars) if (c.def.kind) { if (!c.mission && !c.driver && far(c, 260)) c.gone = true; } else if (!c.mission && c.driver !== 'player' && !slots.some(s => s.car === c) && (far(c, 190) || (c.wreck && far(c, 70)) || (!c.driver && c.role !== 'parked' && far(c, 90)) || (c.role === 'traffic' && far(c, fast ? 240 : 180)))) c.gone = true;
}
const hqWait: number[] = [];
const guardGun = (d: number, k: number): WeaponId => { const s = DISTRICTS[d].strength; return s <= 3 ? (k ? 'bat' : 'pistol') : s <= 5 ? pick(['pistol', 'shotgun', 'revolver', 'smg'] as const) : k % 3 === 0 ? 'rifle' : k % 3 === 1 ? 'smg' : 'revolver'; };

/* ------------------------------------------------------------------ combat */

export function hostileTo(a: Person, b: Person) {
  if (a === b || b.dead) return false;
  if (b.gang === -3 && a !== G.player) return false; if (a.side === 'player') return (b.side === 'gang' && b.hostile) || (b.side === 'cop' && wanted() >= 2);
  if (a.side === 'gang') return a.hostile && b.side === 'player';
  if (a.side === 'cop') return wanted() > 0 && (b === G.player || (b.crew && wanted() >= 2)) || (b.side === 'gang' && b.hostile);
  return false;
}
export function rouse(gang: number, x: number, z: number, r = 40) { for (const q of G.people) if (q.side === 'gang' && q.gang === gang && dist(q.x, q.z, x, z) < r) q.hostile = true; }
function scare(x: number, z: number, r: number, who: Person) { for (const q of G.people) if (q.side === 'civ' && !q.dead && dist(q.x, q.z, x, z) < r) { q.panic = rnd(5, 9); q.foe = who; } }

export function hurt(p: Person, dmg: number, by: Person | null) {
  if (p.dead) return; const mine = !!by && by.side === 'player';
  if (p.cast) return; if (p.dummy) { p.dead = true; p.gone = true; sfx.ping(); burst(p.x, p.y + 1.2, p.z, 0xf4ead8, 8, 5, 0.06, 0.4); return; }
  if (p === G.partner && p.hp - dmg <= 0) { p.hp = p.max * 0.35; p.down = 7; ui.toast(`${p.name} is down. Give them a moment`); return; }
  if (p === G.player) {
    if (G.mode !== 'play' || G.cut || G.freeze || G.perch) return; G.hurtT = 0; ui.flash(); G.shake = Math.max(G.shake, 0.25);
    const a = Math.min(G.save.armor, dmg * 0.7); G.save.armor -= a; p.hp -= dmg - a; if (p.hp <= 0 && G.partner && G.partner.down <= 0 && bondLevel() >= 1 && (bondLevel() >= 4 || G.time - G.saved > 90) && dist(G.partner.x, G.partner.z, p.x, p.z) < 45 && !p.car) { G.saved = G.time; p.hp = maxHp() * 0.45; p.down = 2; ui.toast(`${G.partner.name} drags you back up`); return; } if (p.hp <= 0) { p.hp = 0; p.dead = true; goDown('Lights out', 'Patched up at the safehouse'); } return;
  }
  p.hp -= dmg;
  if (p.side === 'civ') { p.panic = 8; p.foe = by; if (by === G.player) crime(8); }
  if (p.side === 'cop' && by === G.player) crime(22);
  if (p.side === 'gang' && mine) { rouse(p.gang, p.x, p.z); p.hostile = true; if (p.district >= 0 && !G.war && G.save.story >= 2 && by === G.player) startWar(p.district); }
  if (p.hp > 0) return;
  p.dead = true; p.hp = 0; p.deadT = 0; p.panic = 0; if (p.drop) G.drops.push({ x: p.x, z: p.z, y: p.y, v: p.drop, life: 45 });
  if (p !== G.player && !p.crew && p.side !== 'civ' && !WEAPONS[p.weapon].melee && Math.random() < 0.7) G.drops.push({ x: p.x + rnd(-1, 1), z: p.z + rnd(-1, 1), y: p.y, v: Math.ceil(WEAPONS[p.weapon].pack / 3), life: 40, gun: p.weapon });
  if (by === G.player) { G.save.kills++; if (p.side === 'civ') { crime(26); addRespect(-2); } if (p.side === 'cop') crime(42); if (p.side === 'gang') { crime(4, 1); addRespect(p.boss ? 60 : 4); } }
  if (p.crew) ui.toast('One of your crew is down');
}
function meleeHit(a: Person) {
  const w = WEAPONS[a.weapon]; a.swing = 1; a.punch = -a.punch; sfx.whoosh();
  for (const q of G.people) { if (q === a || q.dead || q.car || (a !== G.player && !hostileTo(a, q))) continue; if (a === G.player && q.side === 'player') continue;
    const d = dist(a.x, a.z, q.x, q.z); if (d > w.range || Math.abs(q.y - a.y) > 1.8 || Math.abs(angDiff(a.h, headingTo(a.x, a.z, q.x, q.z))) > 1) continue;
    sfx.punch(); burst(q.x, q.y + 1.4, q.z, 0xfff0d0, 5, 4, 0.06, 0.3); q.vx += Math.sin(a.h) * 3; q.vz += Math.cos(a.h) * 3; hurt(q, w.dmg * (a === G.player ? 1 : 0.45), a); if (a.weapon === 'bat' && Math.random() < 0.4) q.down = Math.max(q.down, 1.2); return; }
  if (a !== G.player) return;
  for (const c of G.cars) if (touches(c, a, 1)) { sfx.crash(6); hurtCar(c, w.dmg * 0.3, a); burst(a.x + Math.sin(a.h), a.y + 1, a.z + Math.cos(a.h), 0xffe0a0, 4, 4, 0.05); return; }
}
export function shoot(a: Person, h: number, slope = 0) {
  const w = WEAPONS[a.weapon]; if (w.mode === 'throw' || w.mode === 'rocket') { launch(a, h, slope, w.mode === 'rocket'); return; }
  const own = a.car, ox = (own ?? a).x + Math.sin(h) * 0.7, oz = (own ?? a).z + Math.cos(h) * 0.7, oy = (own ? own.y + 1.15 : a.y + 1.38); a.aim = 0.6; a.kick = 1; a.pitch = Math.atan(slope);
  const reach = w.range / Math.hypot(1, slope), p = pos(); sfx.shot(a.weapon, dist(p.x, p.z, ox, oz)); puff(ox + Math.sin(h) * 0.5, oy, oz + Math.cos(h) * 0.5, 0xffd98a, { vy: 0, s: 0.2, grow: 0.1, max: 0.06 });
  const mul = a === G.player ? 1 : a.side === 'player' ? 0.7 : 0.34;
  for (let i = 0; i < w.pellets; i++) {
    const spread = w.spread + (a === G.player ? 0 : 0.045 * a.accuracy), hh = h + rnd(-spread, spread), dx = Math.sin(hh), dz = Math.cos(hh), dy = slope + rnd(-spread, spread) * 0.5;
    let t = castRay(ox, oy, oz, ox + dx * reach, oy + dy * reach, oz + dz * reach) * reach, wall = t < reach - 0.01; let who: Person | null = null, car: Car | null = null;
    for (const q of G.people) { if (q === a || q.dead || q.car || (q.side === a.side && a.side !== 'civ')) continue; const f = (q.x - ox) * dx + (q.z - oz) * dz; if (f < 0 || f > t) continue; const hy = oy + dy * f; if (hy < q.y - 0.1 || hy > q.y + 2.1) continue; if (Math.abs((q.x - ox) * dz - (q.z - oz) * dx) < 0.48) { t = f; who = q; } }
    for (const c of G.cars) { if (c === own) continue; const f = (c.x - ox) * dx + (c.z - oz) * dz - 1; if (f < 0 || f > t) continue; const hy = oy + dy * f; if (hy < c.y - 0.3 || hy > c.y + c.def.roof + 0.4) continue; if (Math.abs((c.x - ox) * dz - (c.z - oz) * dx) < (c.def.L > 6 ? 2.2 : 1.25)) { t = f; car = c; who = null; } }
    const ex = ox + dx * t, ey = oy + dy * t, ez = oz + dz * t; shotLine(ox, oy, oz, ex, ey, ez);
    if (who) { hurt(who, w.dmg * mul, a); burst(ex, ey, ez, 0xfff0d0, 4, 3.5, 0.055, 0.3); }
    else if (car) { hurtCar(car, w.dmg * mul * 0.55, a); burst(ex, ey, ez, 0xffdf90, 4, 5, 0.045, 0.3); if (car.driver === 'player' && a.side !== 'player') hurt(G.player, w.dmg * mul * 0.45, a); }
    else if (wall) burst(ex, ey, ez, 0xe5d3bd, 3, 3, 0.06, 0.4);
  }
  if (a === G.player) { G.shake = Math.max(G.shake, a.weapon === 'shotgun' ? 0.22 : 0.08); scare(ox, oz, 32, a); if (G.time - lastShot > 2 && !G.range) { crime(5, 2); lastShot = G.time; } }
}
let lastShot = 0;
export function hurtCar(c: Car, dmg: number, by: Person | null) {
  if (c.wreck) return; c.hp -= dmg; if (c.role === 'derby' && by === G.player) c.bump = 0.3; const mine = !!by && by.side === 'player'; if (mine) c.lastHitBy = 'player';
  if (mine && c.driver === 'ai') { if (c.role === 'cop') crime(6); else if (c.role === 'traffic') { c.role = 'flee'; c.cruise = 20; crime(3, 2); } }
  if (c.hp <= 0) { c.hp = 0; c.fire = Math.max(c.fire, 0.01); }
}
/** Rockets fly straight; grenades arc, bounce and go off on a fuse. */
function launch(a: Person, h: number, slope: number, rocket: boolean) {
  const s = Math.sin(h), q = Math.cos(h), t = a === G.player ? G.target : a.foe, o = pos(), y = a.y + 1.5; if (rocket) { sfx.rocket(); G.shells.push({ x: a.x + s, y, z: a.z + q, vx: s * 46, vy: slope * 46, vz: q * 46, t: 4, rocket, by: a, dmg: WEAPONS.launcher.dmg }); a.aim = 0.8; a.kick = 1; a.pitch = Math.atan(slope); }
  else { const d = clamp(t ? dist(a.x, a.z, t.x, t.z) : 16, 4, 30), T = 0.55 + d * 0.028; a.swing = 1; sfx.whoosh(); G.shells.push({ x: a.x + s * 0.5, y, z: a.z + q * 0.5, vx: (s * d) / T, vy: 8.5 * T - (t ? 0 : 0) + ((t ? t.y : a.y) - y) / T, vz: (q * d) / T, t: T + 0.75, rocket, by: a, dmg: WEAPONS.grenade.dmg }); }
  if (a === G.player) { crime(rocket ? 30 : 12, 3); scare(o.x, o.z, 40, a); }
}
function updateShells(dt: number) {
  for (const b of G.shells) {
    b.t -= dt; const ox = b.x, oy = b.y, oz = b.z; if (!b.rocket) b.vy -= 17 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; let boom = b.t <= 0;
    if (castRay(ox, oy, oz, b.x, b.y, b.z) < 1) { if (b.rocket) boom = true; else { b.x = ox; b.z = oz; b.vx *= -0.35; b.vz *= -0.35; } } const g = surfaceY(b.x, b.z, oy); if (b.y < g + 0.1) { if (b.rocket) boom = true; else { b.y = g + 0.1; b.vy = Math.abs(b.vy) * 0.38; b.vx *= 0.6; b.vz *= 0.6; } }
    if (b.rocket) { puff(b.x, b.y, b.z, pick([0xffd98a, 0xd9cdc4, 0xffa04a]), { vy: 0.4, s: 0.22, grow: 0.7, max: 0.7 }); if (G.cars.some(c => c !== b.by.car && !c.wreck && Math.abs(b.y - c.y - 0.8) < 1.8 && dist(b.x, b.z, c.x, c.z) < 2.3) || G.people.some(q => q !== b.by && !q.dead && !q.car && Math.abs(b.y - q.y - 1) < 1.6 && dist(b.x, b.z, q.x, q.z) < 1.2)) boom = true; } else puff(b.x, b.y, b.z, 0x4d5a3a, { vy: 0, s: 0.11, grow: 0, max: 0.05 });
    if (boom) { b.t = -1; blast(b.x, b.y, b.z, b.rocket ? 7.5 : 7, b.dmg, b.by); }
  } G.shells = G.shells.filter(b => b.t > 0);
}
function blast(x: number, y: number, z: number, R: number, dmg: number, by: Person | null, skip?: Car) {
  const p = pos(); sfx.boom(); G.shake = Math.max(G.shake, clamp(20 / (dist(x, z, p.x, p.z) + 4), 0, 1)); for (let i = 0; i < 24; i++) puff(x + rnd(-1, 1), y + 0.8, z + rnd(-1, 1), pick([0xffc04a, 0xff6a2a, 0x4a3a3a, 0xffe9a8]), { vx: rnd(-5, 5), vy: rnd(2, 7), vz: rnd(-5, 5), s: 0.5, grow: 1.3, max: rnd(0.5, 1.2) });
  for (const q of [...G.people]) { if (q.car || q.dead) continue; const d = Math.hypot(q.x - x, q.y - y, q.z - z); if (d < R) { q.down = 1.6; q.vx += ((q.x - x) / (d + 0.3)) * 8; q.vz += ((q.z - z) / (d + 0.3)) * 8; hurt(q, dmg * (1 - d / (R * 1.15)) * (q === G.player ? 0.55 : 1), by); } }
  for (const o of G.cars) if (o !== skip && !o.wreck && Math.abs(o.y - y) < 4 && dist(o.x, o.z, x, z) < R) { hurtCar(o, dmg * 0.95 * (1 - dist(o.x, o.z, x, z) / (R * 1.3)), by); if (!o.driver) { o.vx += (o.x - x) * 0.6; o.vz += (o.z - z) * 0.6; } if (o.driver === 'player' && by !== G.player) hurt(G.player, dmg * 0.2, by); } scare(x, z, 45, G.player);
}
export function explode(c: Car) {
  c.wreck = true; c.fire = 0; c.siren = false; c.w = rnd(-3, 3); if (c.def.kind !== 'boat') { c.vy = Math.max(c.vy, c.def.kind ? 0 : 5); c.air = true; } if (c.def.kind === 'boat') c.gone = true;
  const by = c.lastHitBy === 'player' ? G.player : null, driver = c.driver;
  for (const q of G.people) if (q.car === c && q !== G.player) { q.car = null; q.x = c.x; q.z = c.z; hurt(q, 200, null); }
  if (driver === 'player') { G.player.x = c.x; G.player.z = c.z; G.player.car = null; c.driver = null; G.save.armor = 0; hurt(G.player, 500, null); }
  else if (driver === 'ai') { c.driver = null; if (by) { if (c.role === 'cop') crime(45); else if (c.role === 'traffic') crime(28); else addRespect(6); } }
  blast(c.x, c.y, c.z, 6.5, 100, by, c);
}

/* ------------------------------------------------------------------ player */

export const armed = () => !WEAPONS[G.player.weapon].melee;
export const owned = () => WEAPON_ORDER.filter(w => G.save.guns[w] !== undefined && (WEAPONS[w].melee || G.save.guns[w]! > 0));
export function pickWeapon(w: WeaponId) { G.player.weapon = w; G.player.aim = 0; sfx.tap(); }
export function cycleWeapon(dir = 1) { const have = owned(), i = Math.max(0, have.indexOf(G.player.weapon)); G.player.weapon = have[(i + dir + have.length) % have.length]; G.player.aim = 0; sfx.tap(); }
export function giveWeapon(w: WeaponId, ammo: number, equip = true) { G.save.guns[w] = (G.save.guns[w] ?? 0) + ammo; if (equip) G.player.weapon = w; }

function findTarget() {
  const p = G.player, o = pos(), rng = Math.min(80, WEAPONS[p.weapon].range) + (p.car ? 6 : 2); let best: Person | Car | null = null, bs = 1e9;
  const test = (t: Person | Car, bias: number) => { const d = dist(o.x, o.z, t.x, t.z); if (d > rng || Math.abs(t.y - o.y) > Math.max(5, d * 0.5)) return; const a = Math.abs(angDiff(cam.yaw, headingTo(o.x, o.z, t.x, t.z))); if (a > (p.car ? 1.5 : d < 6 ? 1.6 : 0.85)) return; const s = d * 0.05 + a * 1.6 + bias - (t === G.target ? 0.5 : 0); if (s < bs && clearLine(o, t)) { bs = s; best = t; } };
  for (const q of G.people) if (q !== p && !q.dead && !q.car && !q.cast && q.side !== 'player') test(q, hostileTo(p, q) ? 0 : q.side === 'gang' ? 1.4 : inp.fire ? 2.4 : 9);
  for (const c of G.cars) if (c !== p.car && !c.wreck && c.driver === 'ai' && (c.role === 'gang' || c.role === 'cop' || (c.role === 'flee' && c.mission))) test(c, c.role === 'cop' && wanted() < 2 ? 3 : 0.15);
  G.target = best;
}

export function enterCar(c: Car) {
  const p = G.player; if (c.wreck || c.locked) return; c.gps = null; c.to = null;
  if (c.driver === 'ai') {
    if (c.role === 'cop') { const q = addPerson(new Person('cop', c.x - Math.cos(c.h) * 1.9, c.z + Math.sin(c.h) * 1.9, c.h, copLook(), 90)); q.weapon = 'pistol'; q.down = 1; crime(40); }
    else if (c.role === 'gang') { addGang(1, c.x + 2, c.z, 'pistol', { hostile: true }).down = 1; }
    else { const q = addPerson(new Person('civ', c.x + Math.cos(c.h) * 1.9, c.z - Math.sin(c.h) * 1.9, c.h, civLook(), 55)); q.panic = 9; q.foe = p; q.down = 0.9; crime(10); }
  } else if (c.role === 'cop' || c.type === 'police') crime(30); else if (!c.stolen && c.role === 'parked' && G.people.some(q => q.side === 'cop' && dist(q.x, q.z, c.x, c.z) < 30)) crime(16);
  c.driver = 'player'; c.stolen = true; c.role = 'parked'; c.siren = false; p.car = c; p.speed = 0; sfx.door(); cam.idle = 9; ui.carName(c.def.name); let seats = 3;
  for (const q of G.people) if (q.crew && !q.dead && !q.car && dist(q.x, q.z, c.x, c.z) < (q === G.partner ? 60 : 22) && seats-- > 0) q.car = c;
}
export function exitCar(c: Car, tumble = true) {
  if (c.def.kind === 'boat' && !c.gone) {                   // step onto whatever's in reach; otherwise stay aboard
    let b: { x: number; z: number; y: number } | null = null, bd = 11.5; for (let a = 0; a < 16; a++) for (let d = 2.5; d < 11.5; d += 1) { const x = c.x + Math.sin(a * 0.3927) * d, z = c.z + Math.cos(a * 0.3927) * d, y = floorY(x, z, SEA + 3); if (y > SEA + 0.6 && y < SEA + 3.4 && d < bd) { bd = d; b = { x, z, y }; } } if (!b) { ui.toast('Bring the boat closer to land'); return; }
    const p = G.player; p.car = null; c.driver = null; c.throttle = 0; for (const o of [p, ...G.people.filter(q => q.car === c)]) { o.car = null; o.x = b.x; o.z = b.z; o.y = b.y; o.vy = 0; pushOut(o, 0.4, o.y); } sfx.door(); return;
  }
  if (c.def.kind === 'plane' && c.air && !c.gone) { const p = G.player; p.car = null; c.driver = null; p.x = c.x; p.z = c.z; p.y = c.y - 2; p.vy = 0; p.h = c.h; for (const o of G.people) if (o.car === c) o.car = null; G.dive = { open: false, t: 0, vy: Math.min(0, c.vy) }; sfx.door(); return; }
  const p = G.player, s = Math.sin(c.h), q = Math.cos(c.h); p.car = null; c.driver = null; c.throttle = 0; c.hand = false; p.x = c.x + q * (c.def.W / 2 + 0.6); p.z = c.z - s * (c.def.W / 2 + 0.6); p.y = c.y; p.vy = 0; p.h = c.h; pushOut(p, 0.36, p.y); sfx.door();
  let k = 0; for (const o of G.people) if (o.car === c) { o.car = null; k++; o.x = c.x - q * 1.7 - s * k; o.z = c.z + s * 1.7 - q * k; o.y = c.y; pushOut(o, 0.36, o.y); }
  if (tumble && c.speed > 9) { p.down = 0.9; p.vx = c.vx * 0.6; p.vz = c.vz * 0.6; hurt(p, 8, null); }
}

function updatePlayer(dt: number) {
  const p = G.player, c = p.car; if (G.cut || G.freeze || G.seat) { inp.swap = inp.enter = inp.act = inp.switch = false; if (G.seat) { const s = G.seat(); p.x = s.x; p.y = s.y; p.z = s.z; p.vx = p.vz = p.vy = p.speed = 0; } else if (c) { c.throttle = c.forward > 1 ? -1 : 0; c.turn = 0; } else { p.vx = p.vz = p.speed = 0; } p.aim = 0; return; }
  if (G.perch) { const k = G.perch; if (inp.act && k.ok) k.go = true; if (inp.enter) k.quit = true; inp.swap = inp.enter = inp.act = inp.switch = false; p.x = k.x; p.y = k.y; p.z = k.z; p.vx = p.vz = p.vy = p.speed = p.aim = 0; if (!k.cam) p.h += angDiff(p.h, cam.yaw) * ease(6, dt); return; }
  if (inp.switch) { inp.switch = false; switchLead(); } if (G.dive) { fall(p, dt); return; }
  p.cool -= dt; G.hurtT += dt; if (G.hurtT > 7 && p.hp < 60) p.hp = Math.min(60, p.hp + dt * 5);
  if (!p.car && p.y < SEA - 0.4 && !G.room) { rescue(); ui.toast('You swam to the nearest road'); }
  if (inp.swap) cycleWeapon();
  if (inp.enter) { if (c) exitCar(c); else if (G.nearCar) enterCar(G.nearCar); }
  G.scope = false;
  if (!p.car && p.vy < -8 && p.y - floorY(p.x, p.z, p.y) > 7) { G.dive = { open: false, t: 0, vy: p.vy }; }
  if (inp.act && G.near) G.near.act();
  inp.swap = inp.enter = inp.act = false;
  const w = WEAPONS[p.weapon]; if (w.melee && c) G.target = null; else if (armed()) findTarget(); else G.target = null;
  if (p.car) {
    const k = p.car; k.throttle = inp.gas ? 1 : inp.brake ? -1 : 0; k.turn = clamp(inp.mx * 1.15, -1, 1); k.hand = inp.hand; k.up = k.def.kind === 'plane' ? inp.my : 0; if (k.def.kind === 'plane' && k.air) k.throttle = inp.gas ? 1 : inp.brake ? -1 : 0; p.x = k.x; p.z = k.z; p.y = k.y;
    if (inp.horn) { inp.horn = false; sfx.horn(); }
  } else if (p.down <= 0) {
    const m = Math.min(1, Math.hypot(inp.mx, inp.my)), s = Math.sin(cam.yaw), q = Math.cos(cam.yaw), run = m > 0.82, sp = m < 0.12 ? 0 : run ? 6.4 : 1.4 + m * 2; let tx = 0, tz = 0;
    if (sp) { const ix = inp.mx / (m || 1), iy = inp.my / (m || 1); tx = (s * iy - q * ix) * sp; tz = (q * iy + s * ix) * sp; }
    const k = ease(13, dt); p.vx = lerp(p.vx, tx, k); p.vz = lerp(p.vz, tz, k); p.speed = Math.hypot(p.vx, p.vz);
    if (p.aim > 0 && G.target) p.h += angDiff(p.h, headingTo(p.x, p.z, G.target.x, G.target.z)) * ease(18, dt); else if (p.aim > 0 && inp.fire) p.h += angDiff(p.h, cam.yaw) * ease(16, dt); else if (sp) p.h += angDiff(p.h, Math.atan2(tx, tz)) * ease(13, dt);
    move(p, dt);
  }
  if (w.mode === 'scope' && !p.car && p.down <= 0 && (G.save.guns.sniper ?? 0) > 0) {           // hold to aim down the scope, release to fire
    if (inp.fire && p.cool <= 0) { G.scope = true; scoped = true; p.h = cam.yaw; p.aim = 0.5; p.vx *= 0.8; p.vz *= 0.8; }
    else if (scoped) { scoped = false; if (p.cool <= 0) { p.cool = w.rate; G.save.guns.sniper!--; snipe(p); if (!G.save.guns.sniper) cycleWeapon(-1); } }
  } else if (inp.fire && p.cool <= 0 && p.down <= 0) {
    if (w.melee) { if (!p.car) { p.cool = w.rate; let b: Person | null = null, bd = 3.2; for (const q of G.people) if (q !== p && !q.dead && !q.car && q.side !== 'player') { const d = dist(p.x, p.z, q.x, q.z); if (d < bd) { bd = d; b = q; } } if (b) { p.h = headingTo(p.x, p.z, b.x, b.z); if (bd > 1.4) { p.vx += Math.sin(p.h) * 4; p.vz += Math.cos(p.h) * 4; } } meleeHit(p); } }
    else if (p.car && !w.car) { ui.toast('Needs two hands. Swap to a pistol, magnum or SMG'); p.cool = 1.5; }
    else if ((G.save.guns[p.weapon] ?? 0) > 0) { p.cool = w.rate; G.save.guns[p.weapon]!--; const t = G.target, o = pos(); let h = cam.yaw, lead = 0; if (t) { h = headingTo(o.x, o.z, t.x, t.z); lead = (t.y + ('def' in t ? 0.8 : 1.2) - o.y - (p.car ? 1.15 : 1.38)) / Math.max(3, dist(o.x, o.z, t.x, t.z)); } else { lead = clamp(-Math.tan(cam.pitch - 0.2), -0.5, 0.6); } if (!p.car) p.h = h; shoot(p, h, lead); if (!G.save.guns[p.weapon]) { ui.toast(`Out of ${w.name.toLowerCase()} ammo`); cycleWeapon(-1); } }
  }
  G.nearCar = null; if (!p.car) { let b = 3.6; for (const k of G.cars) { if (k.wreck || k.locked) continue; const d = dist(p.x, p.z, k.x, k.z) - (k.def.kind === 'boat' ? 6.4 : k.def.L > 6 ? k.def.L * 0.4 : 0.9); if (d < b && k.speed < 9 && Math.abs(k.y - p.y) < (k.def.kind === 'boat' ? 4 : 2)) { b = d; G.nearCar = k; } } }
  const o = pos(); for (const d of G.drops) { d.life -= dt; if (Math.abs(d.y - o.y) < 2.5 && dist(o.x, o.z, d.x, d.z) < (p.car && !d.gun ? 2.6 : 1.5) && !(p.car && d.gun)) { if (d.gun) { const fresh = G.save.guns[d.gun] === undefined, g = WEAPONS[d.gun]; giveWeapon(d.gun, d.v, fresh); sfx.door(); ui.toast(fresh ? `Picked up: ${g.name}` : g.melee ? g.name : `${g.name} +${d.v}`); if (d.stash !== undefined) G.save.found.push(d.stash); } else addCash(d.v); d.life = 0; } } G.drops = G.drops.filter(d => d.life > 0);
}

/** Free fall, then a canopy you steer with the stick. Forward dives, back flares. */
function fall(p: Person, dt: number) {
  const d = G.dive!; d.t += dt; const g = Math.max(SEA, floorY(p.x, p.z, p.y)), high = p.y - g; if (!d.open && (inp.act || (high < 45 && d.t > 0.5) || (high < 70 && d.t > 3))) { d.open = true; sfx.whoosh(); } inp.act = inp.enter = inp.swap = false;
  p.h -= inp.mx * (d.open ? 1.35 : 0.9) * dt; const sp = d.open ? 11.5 + Math.max(0, inp.my) * 4 - Math.max(0, -inp.my) * 6 : 15; d.vy = lerp(d.vy, d.open ? (high > 60 ? -9 : -6) - Math.max(0, inp.my) * 4 + Math.max(0, -inp.my) * 3 : -40, ease(d.open ? 3 : 0.7, dt)); p.vx = Math.sin(p.h) * sp; p.vz = Math.cos(p.h) * sp; p.x += p.vx * dt; p.z += p.vz * dt; p.y += d.vy * dt; if (pushOut(p, 0.6, p.y)) d.vy = Math.min(d.vy, -4);
  cam.yaw += angDiff(cam.yaw, p.h) * ease(2, dt); cam.pitch = lerp(cam.pitch, d.open ? 0.62 : 0.8, ease(1.6, dt)); p.speed = 0; p.vy = 0; if (p.y <= g + 0.05) { p.y = g; G.dive = null; p.vx = p.vz = 0; if (g <= SEA + 0.05) { rescue(); ui.toast('Wet landing. You swam to the nearest road'); } else if (!d.open && d.vy < -16) hurt(p, 400, null); else { p.down = d.open ? 0 : 0.8; sfx.door(); } }
}
let scoped = false;
/** One precise shot along the centre of the view, with a little help near a target. */
function snipe(a: Person) {
  const cp = Math.cos(cam.pitch), dx = Math.sin(cam.yaw) * cp, dy = -Math.sin(cam.pitch), dz = Math.cos(cam.yaw) * cp, ox = a.x, oy = a.y + 1.62, oz = a.z, w = WEAPONS.sniper; let t = castRay(ox, oy, oz, ox + dx * w.range, oy + dy * w.range, oz + dz * w.range) * w.range, who: Person | null = null, car: Car | null = null; sfx.shot('sniper', 0);
  for (const q of G.people) { if (q === a || q.dead || q.car || q.side === 'player') continue; const f = (q.x - ox) * dx + (q.z - oz) * dz + (q.y + 1.1 - oy) * dy; if (f < 1 || f > t) continue; const ex = ox + dx * f - q.x, ey = oy + dy * f - q.y - 1.1, ez = oz + dz * f - q.z, pad = 0.38 + f * 0.004; if (Math.hypot(ex, ez) < pad && Math.abs(ey) < 0.95 + f * 0.004) { t = f; who = q; } }
  for (const c of G.cars) { if (c.wreck) continue; const f = (c.x - ox) * dx + (c.z - oz) * dz + (c.y + 0.8 - oy) * dy; if (f < 1 || f > t) continue; if (Math.hypot(ox + dx * f - c.x, oz + dz * f - c.z) < 1.5 && Math.abs(oy + dy * f - c.y - 0.8) < 1) { t = f; car = c; who = null; } }
  shotLine(ox, oy - 0.15, oz, ox + dx * t, oy + dy * t, oz + dz * t); if (who) { burst(who.x, who.y + 1.3, who.z, 0xfff0d0, 7, 5, 0.06, 0.4); hurt(who, w.dmg, a); } else if (car) { burst(ox + dx * t, oy + dy * t, oz + dz * t, 0xffdf90, 8, 6, 0.05, 0.4); hurtCar(car, w.dmg * 0.55, a); } G.shake = 0.3; scare(ox, oz, 30, a); crime(6, 2);
}

/* ------------------------------------------------------------------ people on foot */

/** Moves someone, keeps them out of walls and water, and lets them fall off ledges. */
function move(p: Person, dt: number) {
  const ox = p.x, oz = p.z; p.x += p.vx * dt; p.z += p.vz * dt; pushOut(p, 0.36, p.y); if (p.y < 1 && p.y > -30 && surfaceY(p.x, p.z, p.y + 0.6) < SEA + 0.35) { p.x = ox; p.z = oz; }
}
function settle(p: Person, dt: number) { const g = floorY(p.x, p.z, p.y); if (p.y > g + 0.5 || p.vy < -0.1) { p.vy -= 20 * dt; p.y += p.vy * dt; if (p.y <= g) { p.y = g; if (p.vy < -11) { p.down = 1.4; hurt(p, (-p.vy - 10) * 7, null); } p.vy = 0; } } else p.y = lerp(p.y, g, ease(18, dt)); }

function walk(p: Person, tx: number, tz: number, sp: number, dt: number) {
  let h = headingTo(p.x, p.z, tx, tz); if (p.dodge > 0) { p.dodge -= dt; h += 1.45 * p.dodgeDir; }
  p.h += angDiff(p.h, h) * ease(9, dt); const k = ease(9, dt); p.vx = lerp(p.vx, Math.sin(h) * sp, k); p.vz = lerp(p.vz, Math.cos(h) * sp, k);
  const ox = p.x, oz = p.z; move(p, dt);
  if (p.dodge <= 0 && sp > 1 && Math.hypot(p.x - ox, p.z - oz) < sp * dt * 0.35) { p.gx += dt; if (p.gx > 0.25) { p.gx = 0; p.dodge = rnd(0.7, 1.8); p.dodgeDir = Math.random() < 0.5 ? 1 : -1; } } else p.gx = 0;
  p.speed = Math.hypot(p.vx, p.vz);
}
function stand(p: Person, dt: number) { const k = ease(8, dt); p.vx = lerp(p.vx, 0, k); p.vz = lerp(p.vz, 0, k); move(p, dt); p.speed = Math.hypot(p.vx, p.vz); }

function fight(p: Person, dt: number): boolean {
  p.think -= dt; p.cool -= dt;
  if (p.think <= 0) { p.think = rnd(0.25, 0.45); let b: Person | null = null, bd = p.side === 'cop' ? 70 : p.hostile ? 65 : 38; for (const q of G.people) if (hostileTo(p, q)) { const o = q.car ?? q, d = dist(p.x, p.z, o.x, o.z) + Math.abs(o.y - p.y) * 2; if (d < bd) { bd = d; b = q; } } p.foe = b; if (b) { const o = b.car ?? b; p.hold = clearLine(p, o); } }
  const f = p.foe; if (!f || f.dead) { p.foe = null; return false; }
  const o = f.car ?? f; if (Math.abs(o.y - p.y) > 30) { p.foe = null; return false; } const d = dist(p.x, p.z, o.x, o.z), w = WEAPONS[p.weapon], polite = p.side === 'cop' && wanted() < 2, want = w.melee || polite ? 1.2 + (f.car ? 1.6 : 0) : Math.min(w.range * 0.5, 13);
  if (d > want || (!p.hold && !w.melee)) walk(p, o.x, o.z, p.boss ? 3.6 : polite ? 5.6 : 4.9, dt); else { stand(p, dt); p.h += angDiff(p.h, headingTo(p.x, p.z, o.x, o.z)) * ease(10, dt); }
  if (polite) return true;
  if (w.melee) { if (d < w.range && p.cool <= 0) { p.cool = w.rate * 2; p.h = headingTo(p.x, p.z, o.x, o.z); meleeHit(p); } }
  else if (p.hold && d < w.range && p.cool <= 0) { p.cool = p.weapon === 'smg' || p.weapon === 'rifle' || p.weapon === 'lmg' ? (Math.random() < 0.2 ? 1.3 : 0.14) : w.rate * 2 + rnd(0.25, 0.9); p.h = headingTo(p.x, p.z, o.x, o.z); p.accuracy = 1 + f.speed * 0.18 + (f.car ? f.car.speed * 0.09 : 0); shoot(p, p.h, (o.y - p.y - (f.car ? 0.5 : 0.15)) / Math.max(3, d)); } else if (p.hold && d < w.range) p.aim = 0.4;
  return true;
}
function updatePerson(p: Person, dt: number) {
  animatePerson(p, dt); if (p.fix && !p.dead) { const s = p.fix(); p.x = s.x; p.y = s.y; p.z = s.z; p.h = s.h; p.vx = p.vz = p.vy = p.speed = 0; return; } p.x = clamp(p.x, WORLD.x0 + 6, WORLD.x1 - 6); p.z = clamp(p.z, WORLD.z0 + 40, WORLD.z1 - 6); if (!p.car && !(p === G.player && (G.dive || G.perch)) && !(G.seat && (p === G.player || p === G.partner))) settle(p, dt);
  if (p.dead) { p.deadT += dt; const f = Math.exp(-4 * dt); p.vx *= f; p.vz *= f; move(p, dt); if (p !== G.player && p.deadT > 14) p.gone = true; return; }
  if (p.car) { p.x = p.car.x; p.z = p.car.z; p.y = p.car.y; return; }
  if (p.down > 0) { p.down -= dt; const f = Math.exp(-3 * dt); p.vx *= f; p.vz *= f; move(p, dt); p.speed = 0; return; }
  if (p === G.player) return; if (p.dummy) { p.vx = p.vz = p.speed = 0; return; }
  if (p.cast) { stand(p, dt); const o = pos(); if (dist(o.x, o.z, p.x, p.z) < 9) p.h += angDiff(p.h, headingTo(p.x, p.z, o.x, o.z)) * ease(5, dt); return; }
  if (p.side === 'civ') {
    if (p.goal) { walk(p, p.goal.x, p.goal.z, 5.2, dt); if (dist(p.x, p.z, p.goal.x, p.goal.z) < 0.9) p.gone = true; return; }
    if (p.hold && p.mission) { stand(p, dt); if (p.greets && dist(p.x, p.z, G.player.x, G.player.z) < 5) p.h += angDiff(p.h, headingTo(p.x, p.z, G.player.x, G.player.z)) * ease(5, dt); return; }
    if (p.panic > 0) { p.panic -= dt; const f = p.foe ? (p.foe.car ?? p.foe) : p, a = headingTo(f.x, f.z, p.x, p.z); walk(p, p.x + Math.sin(a) * 10, p.z + Math.cos(a) * 10, 5.6, dt); return; }
    if (p.we >= 0) { const e = edges[p.we]; p.ws += p.wd * 1.45 * dt; if (p.ws > e.len - e.rb || p.ws < e.ra) { p.wd = p.ws < e.ra ? 1 : -1; p.ws = clamp(p.ws, e.ra, e.len - e.rb); } const o = at(e, p.ws + p.wd * 1.5), w = e.kind === 'bridge' ? e.hw - 0.9 : e.hw + 1.5; if (dist(p.x, p.z, o.x, o.z) > 26) p.gone = true; walk(p, o.x - o.dz * p.side2 * w, o.z + o.dx * p.side2 * w, 1.5, dt); return; }
    if (p.blk < 0) { stand(p, dt); return; } const [cx, cz] = cornersOf(p.blk)[p.corner]; walk(p, cx, cz, 1.45, dt);
    if (dist(p.x, p.z, cx, cz) < 1.1) { const sx = p.corner === 1 || p.corner === 2 ? 1 : -1, sz = p.corner > 1 ? 1 : -1; if (Math.random() < 0.4) { const X = Math.random() < 0.5, b = blockNear(cx + (X ? sx * 24 : 0), cz + (X ? 0 : sz * 24)), i = b ? blocks.indexOf(b) : -1; if (i >= 0 && i !== p.blk) { const l = cornersOf(i); let k = 0, bd = 1e9; l.forEach((q, n) => { const d = dist(q[0], q[1], cx, cz); if (d < bd) { bd = d; k = n; } }); if (bd < 60) { p.blk = i; p.corner = k; return; } } } p.corner = (p.corner + p.cw + 4) % 4; }
    return;
  }
  if (fight(p, dt)) return;
  if (p.crew) { const o = pos(), d = dist(p.x, p.z, o.x, o.z); if (G.dive || G.seat || G.perch) { stand(p, dt); return; } if (d > 70 || Math.abs(o.y - p.y) > 14) { if (G.player.car?.def.kind) { p.car = p === G.partner ? G.player.car : null; if (!p.car) stand(p, dt); return; } p.x = o.x + rnd(-3, 3); p.z = o.z + rnd(-3, 3); p.y = floorY(p.x, p.z, o.y + 0.5); pushOut(p, 0.4, p.y); } else if (d > 3.4) walk(p, o.x, o.z, d > 7 ? 6.6 : 3, dt); else stand(p, dt); return; }
  if (p.home && dist(p.x, p.z, p.home.x, p.home.z) > 2.5) walk(p, p.home.x, p.home.z, 2, dt); else { stand(p, dt); if (Math.random() < dt * 0.3) p.gz = rnd(6.28); p.h += angDiff(p.h, p.gz) * ease(2, dt); }
}

/* ------------------------------------------------------------------ driving AI */

export function setRoute(c: Car, s: Slot) { c.e = s.e; c.dir = s.dir; c.s = s.s; c.lane = Math.floor(Math.random() * edges[s.e].lanes.length); c.next = pickNext(c, null); }
function joinRoad(c: Car, to: Field | null) { setRoute(c, nearestLane(c.x, c.z, c.y, c.h)); if (to) c.next = pickNext(c, to); }
const endOf = (e: Edge, dir: number) => (dir > 0 ? e.b : e.a);
function pickNext(c: Car, to: Field | null): { e: number; dir: 1 | -1 } {
  const n = endOf(edges[c.e], c.dir), all = nodes[n].out; if (to) return best(n, to, c.e); let o = all.filter(q => q.e !== c.e); if (!o.length) o = all;
  if (edges[c.e].kind === 'freeway') { const stay = o.find(q => edges[q.e].kind === 'freeway'); if (stay && Math.random() < 0.7) return stay; }
  if (c.def.L > 6) { const wide = o.filter(q => edges[q.e].hw >= 7); if (wide.length) o = wide; } return pick(o);
}
const A = { x: 0, y: 0, z: 0, dx: 0, dz: 1 }, B = { x: 0, y: 0, z: 0, dx: 0, dz: 1 };
/** Steers along the current road and through the crossing at its end; returns the speed to hold. */
function lane(c: Car, top: number, obey: boolean, to: Field | null) {
  let e = edges[c.e]; const v = c.speed; if (!c.next) c.next = pickNext(c, to); const along = project(e, c.x, c.z, c.dir > 0 ? c.s : e.len - c.s); c.s = c.dir > 0 ? along : e.len - along;
  let start = c.dir > 0 ? e.ra : e.rb, end = e.len - (c.dir > 0 ? e.rb : e.ra);
  if (c.s > end - 0.6) { const n = c.next; at(e, c.dir > 0 ? e.len : 0, A); at(edges[n.e], n.dir > 0 ? 0 : edges[n.e].len, B); c.bend = Math.acos(clamp((A.dx * B.dx + A.dz * B.dz) * c.dir * n.dir, -1, 1)); c.e = n.e; c.dir = n.dir; c.s = 0; e = edges[c.e]; c.next = pickNext(c, to); start = c.dir > 0 ? e.ra : e.rb; end = e.len - (c.dir > 0 ? e.rb : e.ra); }
  if (c.lane >= e.lanes.length) c.lane = e.lanes.length - 1; const off = e.lanes[c.lane], look = 5 + v * 0.42; let s = Math.max(c.s + look, start + 1); if (s > end) { const n = c.next, q = edges[n.e], r0 = n.dir > 0 ? q.ra : q.rb; if (c.s > end - 3 || !r0) { const k = r0 + Math.max(0.5, s - end), o = q.lanes[Math.min(c.lane, q.lanes.length - 1)]; at(q, n.dir > 0 ? k : q.len - k, A); steerTo(c, A.x - A.dz * n.dir * o, A.z + A.dx * n.dir * o); s = -1; } else s = end; }
  if (s >= 0) { at(e, c.dir > 0 ? s : e.len - s, A); const gx = A.x - A.dz * c.dir * off, gz = A.z + A.dx * c.dir * off; if (dist(c.x, c.z, gx, gz) > look + 34) { joinRoad(c, to); return top; } steerTo(c, gx, gz); }
  let t = top; const n = c.next, q = edges[n.e]; at(e, c.dir > 0 ? e.len : 0, A); at(q, n.dir > 0 ? 0 : q.len, B); const bend = Math.acos(clamp((A.dx * B.dx + A.dz * B.dz) * c.dir * n.dir, -1, 1)), left = end - c.s;
  if (bend > 0.5 && left < 8 + v * 1.1) t = Math.min(t, obey ? 6.5 : 10); if (c.s < start + 1 && c.bend > 0.5) t = Math.min(t, obey ? 6 : 10); if (Math.abs(c.turn) > 0.35) t = Math.min(t, obey ? 9 : 15);
  if (obey) { const N = nodes[endOf(e, c.dir)]; if (N.sig && left > -0.4 && left < 3 + v * 0.95) { const g = Math.abs(A.dz) > Math.abs(A.dx) ? signal.ns : signal.ew; if (g !== 'g' && (g === 'r' || left > v * 0.5)) t = left < 1.2 ? 0 : Math.min(t, left * 0.9); } }
  return t;
}
function steerTo(c: Car, x: number, z: number) { c.turn = clamp(-angDiff(c.h, headingTo(c.x, c.z, x, z)) * 2.3, -1, 1); }
function hold(c: Car, t: number) { const v = c.forward; c.throttle = clamp((t - v) * 0.5, -1, 1); if (t < 0.4 && v < 1) { c.throttle = 0; c.vx *= 0.85; c.vz *= 0.85; } }

let hunt: Field | null = null, huntT = -9;
/** Shared route map to the player, refreshed twice a second while anyone is chasing. */
function chase() { const p = pos(); if (!hunt || G.time - huntT > 0.5) { hunt = field(p.x, p.z, p.y); huntT = G.time; } return hunt; }
function aiCar(c: Car, dt: number) {
  const p = pos(), v = c.speed; c.hand = false;
  if (c.fire > 0 || c.hp < c.def.hp * 0.18) { if (c.role === 'traffic' || c.role === 'flee') { if (!c.mission) { bail(c); return; } } }
  if (c.role === 'scripted') return;
  if (c.def.kind === 'boat') { const d = dist(c.x, c.z, p.x, p.z); steerTo(c, p.x + p.vx * 0.6, p.z + p.vz * 0.6); c.throttle = d > 13 ? 1 : 0.35; if (d < 34) { c.burn -= dt; if (c.burn <= 0) { c.burn = rnd(0.5, 1.1); const g = shooterFor(c); g.accuracy = 1.6 + p.speed * 0.04; if (clearLine(c, p)) shoot(g, headingTo(c.x, c.z, p.x, p.z), 0); } } return; }
  if (c.reverse > 0) { c.reverse -= dt; c.throttle = -1; c.turn = c.backTurn; return; }
  if (c.role === 'racer') { if (c.to) { steerTo(c, c.to.x, c.to.z); hold(c, c.cruise); if (Math.abs(c.turn) > 0.9 && v > 12) c.throttle = -0.3; } else { if (c.e < 0) joinRoad(c, c.gps); hold(c, lane(c, c.cruise, false, c.gps)); } }
  else if (c.role === 'derby') { let t: { x: number; z: number } = p, b = dist(c.x, c.z, p.x, p.z) * 0.8; for (const o of G.cars) if (o !== c && o.role === 'derby' && !o.wreck) { const d = dist(c.x, c.z, o.x, o.z); if (d < b) { b = d; t = o; } } steerTo(c, t.x, t.z); hold(c, 15); }
  else if (c.role === 'traffic') {
    if (c.e < 0) joinRoad(c, null); let t = lane(c, Math.min(c.def.max * 0.9, edges[c.e].v * c.cruise), true, null); if (c.ignore > 0) c.ignore -= dt;
    else {
      const s = Math.sin(c.h), q = Math.cos(c.h), reach = c.def.L / 2 + 2.6 + v * 0.95; let block = false;
      const see = (x: number, y: number, z: number, pad: number) => { if (Math.abs(y - c.y) > 2.5) return false; const dx = x - c.x, dz = z - c.z, f = dx * s + dz * q; return f > 0 && f < reach + pad && Math.abs(-dx * q + dz * s) < 1.45 + pad * 0.12; };
      for (const o of G.cars) if (o !== c && see(o.x, o.y, o.z, o.def.L * 0.45)) { block = true; if (o.driver === 'player' && v < 1 && c.idle > 2 && Math.random() < dt * 0.7) sfx.horn(0.6); break; }
      if (!block) for (const o of G.people) if (!o.car && !o.dead && see(o.x, o.y, o.z, 0)) { block = true; break; }
      if (block) { t = 0; c.idle += dt; if (c.idle > 9) { c.ignore = 2.5; c.idle = 0; } } else c.idle = 0;
    }
    hold(c, t);
  } else if (c.role === 'flee') { if (c.e < 0) joinRoad(c, null); hold(c, lane(c, c.cruise, false, null)); if (!c.mission && Math.random() < dt * 0.04) { c.role = 'traffic'; c.cruise = 1; } }
  else {
    const d = dist(c.x, c.z, p.x, p.z) + Math.abs(c.y - p.y) * 3, pv = G.player.car?.speed ?? 0;
    if (c.role === 'cop' && wanted() === 0) { c.siren = false; c.role = 'traffic'; c.cruise = 1; joinRoad(c, null); return; }
    if (d < 46 && clearLine(c, p)) {
      const lead = clamp(d / 30, 0, 0.7), car = G.player.car; steerTo(c, p.x + (car ? car.vx * lead : 0), p.z + (car ? car.vz * lead : 0)); c.e = -1;
      if (pv < 3.5 && d < 15) { hold(c, 0); if (v < 1.6) deploy(c); } else { hold(c, d > 9 ? c.def.max * 0.95 : pv + 5); if (Math.abs(c.turn) > 0.9 && v > 13) c.throttle = -0.4; }
    } else { if (c.e < 0) joinRoad(c, chase()); hold(c, lane(c, Math.max(21, edges[c.e].v + 6) + wanted(), false, chase())); }
    if ((c.role === 'gang' || wanted() >= 3) && d < 24) { c.burn -= dt; if (c.burn <= 0) { c.burn = rnd(0.5, 1.3); const g = shooterFor(c); g.accuracy = 1.5 + pv * 0.05; if (clearLine(c, p)) shoot(g, headingTo(c.x, c.z, p.x, p.z), (p.y - c.y) / Math.max(4, d)); } }
  }
  if (Math.abs(c.throttle) > 0.35 && v < 0.9) { c.stuck += dt; if (c.stuck > 1.3) { c.stuck = 0; c.reverse = 1.1; c.backTurn = c.turn > 0 ? -0.8 : 0.8; if (c.role !== 'traffic') c.e = -1; } } else c.stuck = Math.max(0, c.stuck - dt * 2);
  if (c.role === 'traffic' && c.e < 0) joinRoad(c, null);
}
const ghost = { cop: new Person('cop', 0, 0, 0, copLook(), 1), gang: new Person('gang', 0, 0, 0, copLook(), 1) };
function shooterFor(c: Car) { const g = c.role === 'cop' ? ghost.cop : ghost.gang; g.weapon = 'pistol'; g.car = c; g.hostile = true; return g; }
function bail(c: Car) { c.driver = null; c.role = 'parked'; c.throttle = 0; const q = addPerson(new Person('civ', c.x + Math.cos(c.h) * 1.9, c.z - Math.sin(c.h) * 1.9, c.h, civLook(), 55)); q.panic = 10; q.foe = G.player; }
function deploy(c: Car) {
  c.driver = null; c.throttle = 0; const cop = c.role === 'cop'; if (!cop) c.role = 'parked';
  for (const s of [-1, 1]) { const x = c.x + Math.cos(c.h) * 1.8 * s, z = c.z - Math.sin(c.h) * 1.8 * s; if (cop) { const q = new Person('cop', x, z, c.h, copLook(), 80 + wanted() * 10); q.y = c.y; addPerson(q); q.weapon = wanted() >= 4 ? (s > 0 ? 'rifle' : 'smg') : wanted() === 3 && s > 0 ? 'shotgun' : 'pistol'; q.drop = 20; pushOut(q, 0.4, q.y); } else addGang(Math.max(1, GANGS.findIndex(g => g.coat === c.paint)), x, z, 'pistol', { hostile: true, mission: c.mission }); }
}

/** A car that hunts the player. Spawns on a road out of sight. */
export function addChaser(role: 'cop' | 'gang', gang = 1) {
  const p = pos(), l = slotsAround(p.x, p.z, 65, 170).filter(s => Math.abs(s.y - p.y) < 30); for (let k = 0; k < 14 && l.length; k++) {
    const s = pick(l); if ((inView(s.x, s.z) && dist(s.x, s.z, p.x, p.z) < 95) || G.cars.some(c => dist(c.x, c.z, s.x, s.z) < 10)) continue;
    const c = role === 'cop' ? addCar('police', s.x, s.z, s.h, undefined, s.y + 0.5) : addCar(gang === 4 ? 'jeep' : 'coupe', s.x, s.z, s.h, GANGS[gang].coat, s.y + 0.5); c.driver = 'ai'; c.role = role; c.siren = role === 'cop'; c.e = -1; return c;
  } return null;
}

/** Into the water: the car is lost and you climb out at the nearest road. */
function rescue() { const p = G.player, s = nearestLane(p.x, p.z); p.x = s.x; p.z = s.z; p.y = floorY(s.x, s.z, s.y + 0.5); p.vx = p.vz = p.vy = 0; p.down = 0; for (const q of G.people) if (q.crew && !q.car) { q.x = s.x + rnd(-2, 2); q.z = s.z + rnd(-2, 2); q.y = p.y; } }
function sink(c: Car) { for (let i = 0; i < 14; i++) puff(c.x + rnd(-2, 2), SEA, c.z + rnd(-2, 2), 0xe9f6f4, { vy: rnd(2, 6), s: 0.3, grow: 0.9, max: 0.9 }); c.gone = true; if (c.driver === 'player') { exitCar(c, false); rescue(); ui.toast('That car belongs to the bay now'); } }
function updateCars(dt: number) {
  const pc = G.player.car;
  for (const c of G.cars) {
    if (c.y < SEA + 0.1 && c.def.kind !== 'boat') { sink(c); continue; }
    if (c.driver === 'ai') aiCar(c, dt);
    // Sleeping cars cost nothing until something touches them
    if (c.driver || c.speed > 0.02 || c.bump > 0 || c.air) driveCar(c, dt, (k, v) => { if (v >= 60) { k.lastHitBy = 'other'; explode(k); return; } sfx.crash(k === pc ? v : v * 0.3); if (v > 5) { hurtCar(k, (v - 4) * (k === pc ? 1.7 : 1), null); burst(k.x + Math.sin(k.h) * 2, k.y + 0.7, k.z + Math.cos(k.h) * 2, 0xffd890, 6, 6, 0.05, 0.35); } if (k === pc) { G.shake = Math.max(G.shake, clamp(v * 0.03, 0, 0.6)); if (v > 15) hurt(G.player, (v - 14) * 1.3, null); } });
    if (c.fire > 0 && !c.wreck) { c.fire += dt; if (Math.random() < dt * 26) puff(c.x + Math.sin(c.h) * 1.5, c.y + 1, c.z + Math.cos(c.h) * 1.5, pick([0xffb03a, 0xff6a2a, 0x3a3030]), { vy: 3, s: 0.3, grow: 0.5, max: 0.6 }); if (c === pc && c.fire < 0.1) ui.toast('Engine’s on fire. Get out!'); if (c.fire > 3.6) explode(c); }
    else if (!c.wreck && c.hp < c.def.hp * 0.4 && Math.random() < dt * 8) puff(c.x + Math.sin(c.h) * 1.7, c.y + 1, c.z + Math.cos(c.h) * 1.7, 0x8a8088, { vy: 1.6, s: 0.2, grow: 0.8, max: 1 }); else if (c.wreck && Math.random() < dt * 4 && c.idle < 20) { c.idle += 0.2; puff(c.x, c.y + 1.2, c.z, 0x4a4044, { vy: 2, s: 0.3, grow: 1.1, max: 1.4 }); }
  }
  for (let i = 0; i < G.cars.length; i++) for (let j = i + 1; j < G.cars.length; j++) {
    const a = G.cars[i], b = G.cars[j]; if (a.speed + b.speed < 0.02) continue; const v = collideCars(a, b); if (v < 2.5) continue; const mine = a === pc || b === pc, o = a === pc ? b : a; sfx.crash(mine ? v : v * 0.3); burst((a.x + b.x) / 2, a.y + 0.8, (a.z + b.z) / 2, 0xffd890, 5, 6, 0.05, 0.35);
    if (v > 4 && (a.role === 'derby' || b.role === 'derby')) { hurtCar(a, (v - 3) * 2.6, null); hurtCar(b, (v - 3) * 2.6, null); if (mine) o.lastHitBy = 'player'; } else if (v > 4) { hurtCar(a, (v - 3) * (a === pc ? 1.1 : 2), b === pc ? G.player : null); hurtCar(b, (v - 3) * (b === pc ? 1.1 : 2), a === pc ? G.player : null); }
    if (mine) { G.shake = Math.max(G.shake, clamp(v * 0.03, 0, 0.6)); if (v > 7 && o.role === 'traffic') crime(4, 1); if (v > 5 && o.role === 'cop') crime(8); }
  }
  for (const c of G.cars) for (const p of G.people) {
    if (p.car || Math.abs(p.x - c.x) > 4 || Math.abs(p.z - c.z) > 4) continue; const t = touches(c, p); if (!t) continue; if (p.dead) continue; const s = Math.sin(c.h), q = Math.cos(c.h), f = p.x - c.x, g = p.z - c.z, d = Math.hypot(f, g) || 1, into = (c.vx * f + c.vz * g) / d;
    if (into > 3.6 && p.down <= 0) { if (p.crew && c.driver === 'player') { p.x -= q * Math.sign(t.l) * 1.2; p.z += s * Math.sign(t.l) * 1.2; continue; } p.down = 1.8; p.vx = c.vx * 0.9; p.vz = c.vz * 0.9; sfx.punch(); burst(p.x, p.y + 1, p.z, 0xfff0d0, 6, 5, 0.06, 0.4); hurt(p, into * (p === G.player ? 2.6 : 4.8), c.driver === 'player' ? G.player : null); c.vx *= 0.93; c.vz *= 0.93; if (c.driver === 'player') scare(p.x, p.z, 25, G.player); }
    else if (p.down <= 0) { const ex = c.def.W / 2 + 0.36 - Math.abs(t.l), ef = c.def.L / 2 + 0.36 - Math.abs(t.f), k = Math.sign(t.l) || 1, n = Math.sign(t.f) || 1; if (ex < ef) { p.x -= q * k * ex; p.z += s * k * ex; } else { p.x += s * n * ef; p.z += q * n * ef; } pushOut(p, 0.36, p.y); }
  }
}

/* ------------------------------------------------------------------ law, turf, income */

/** Plain name for a paint colour, for the police description. */
function hue(c: number) { const L: [string, number][] = [['red', 0xc93a2a], ['orange', 0xe8783a], ['yellow', 0xf0b83a], ['green', 0x4a7a4a], ['teal', 0x2f8f8f], ['blue', 0x4a6a9c], ['purple', 0x7a4a8a], ['white', 0xf4efe4], ['black', 0x26232c], ['grey', 0x8a8a8a], ['brown', 0x7a5238], ['cream', 0xdcc8a0]]; let b = 1e9, n = ''; for (const [k, v] of L) { const d = Math.abs((c >> 16) - (v >> 16)) + Math.abs(((c >> 8) & 255) - ((v >> 8) & 255)) + Math.abs((c & 255) - (v & 255)); if (d < b) { b = d; n = k; } } return n; }
let lawT = 0, spawnT = 0, payT = 0;
function updateLaw(dt: number) {
  const w = wanted(), p = pos(); lawT -= dt; spawnT -= dt; if (!w) { G.descKey = G.desc = ''; G.unseen = 0; G.bust = 0; if (G.heat > 0) G.heat = Math.max(0, G.heat - dt * 1.2); return; }
  if (lawT <= 0) { lawT = 0.35; G.seen = G.people.some(q => q.side === 'cop' && !q.dead && dist(q.x, q.z, p.x, p.z) < 50 && clearLine(q, p)) || G.cars.some(c => c.role === 'cop' && c.driver === 'ai' && dist(c.x, c.z, p.x, p.z) < 65 && clearLine(c, p)); }
  const pc = G.player.car, L = G.player.look, k = pc ? `${pc.type}${pc.paint}` : `${G.save.who}${L.fit}${L.coat}`; if (G.seen || !G.descKey) { G.descKey = k; G.desc = pc ? `${hue(pc.paint)} ${pc.def.name}` : `${G.save.who ? 'woman' : 'man'} in ${hue(L.coat)}`; }
  G.unseen = G.seen ? 0 : G.unseen + dt * (k !== G.descKey ? 3 : 1); if (G.unseen > 8 + w * 3) { G.heat = 0; G.unseen = 0; ui.toast('You lost them'); addRespect(w * 3); return; }
  if (spawnT <= 0) { spawnT = 3.5; const n = G.cars.filter(c => c.role === 'cop' && c.driver === 'ai').length, foot = G.people.filter(q => q.side === 'cop' && !q.dead).length; if (n + foot / 2 < [0, 1, 2, 3, 5, 6][w] && G.unseen < 6) addChaser('cop'); }
  const near = G.people.some(q => q.side === 'cop' && !q.dead && q.down <= 0 && Math.abs(q.y - p.y) < 2 && dist(q.x, q.z, p.x, p.z) < (G.player.car ? 3.2 : 1.9)), slow = G.player.car ? G.player.car.speed < 1.5 : G.player.speed < 2.2 || G.player.down > 0;
  G.bust = near && slow && w <= 2 ? G.bust + dt : Math.max(0, G.bust - dt * 2); if (G.bust > 2.2) goDown('Booked', 'The desk sergeant kept a cut');
}
export const income = () => DISTRICTS.reduce((a, d, i) => a + (G.save.turf[i] === 0 ? d.income : 0), 0) + G.save.owned.reduce((a, i) => a + BUSINESSES[i].income, 0);
export function startWar(d: number) { if (G.war || G.save.turf[d] === 0) return; const foes = G.people.filter(q => q.district === d && !q.dead); foes.forEach(q => (q.hostile = true)); G.war = { d, wave: 1, foes, t: 0 }; ui.banner(`Fight for ${DISTRICTS[d].name}`, `${GANGS[G.save.turf[d]].name} won’t give it up easily`); }
function endWar(msg: string) { const w = G.war!; w.foes.forEach(q => { if (!q.dead) q.hostile = false; }); G.war = null; hqWait[w.d] = G.time + 40; ui.war(''); if (msg) ui.toast(msg); }
function updateTurf(dt: number) {
  const w = G.war, p = pos();
  if (w) {
    const d = DISTRICTS[w.d], left = w.foes.filter(q => !q.dead && !q.gone).length, waves = d.strength > 4 ? 3 : 2; w.t -= dt; ui.war(`${d.name}: wave ${w.wave} of ${waves}, ${left} left`);
    if (dist(p.x, p.z, d.hq.x, d.hq.z) > 95) endWar('You left the fight. The turf stays theirs');
    else if (!left) {
      if (w.wave >= waves) { G.save.turf[w.d] = 0; endWar(''); addCash(150 + d.strength * 60); addRespect(60); ui.banner(`${d.name} is yours`, `Pays ${money(d.income)} a minute`); sfx.win(); ui.redrawMap(); writeSave(); }
      else { w.wave++; const g = G.save.turf[w.d], n = Math.min(7, d.strength - 1 + w.wave); for (let k = 0; k < n; k++) { const a = rnd(6.28), r = rnd(30, 42), q = addGang(g, d.hq.x + Math.sin(a) * r, d.hq.z + Math.cos(a) * r, guardGun(w.d, k), { hostile: true }); q.home = { x: d.hq.x, z: d.hq.z }; w.foes.push(q); } ui.toast('More of them coming in'); }
    }
  }
  payT += dt; if (payT > 60) { payT = 0; const sum = income(); if (sum) { addCash(sum); ui.toast(`Your places paid ${money(sum)}`); } writeSave(); }
}

export function goDown(title: string, sub: string) { if (G.mode !== 'play') return; G.mode = 'down'; G.downT = 3.4; if (G.war) endWar(''); ui.banner(title, sub, 3.2); ui.fade(true); sfx.fail(); }
function getUp() {
  const p = G.player, h = PLACES.home; if (p.car) { p.car.driver = null; p.car = null; } p.dead = false; p.down = 0; p.fall = 0; p.hp = maxHp(); G.cut = null; G.freeze = false; G.seat = null; G.dive = null; G.perch = null; G.room = null; p.act = ''; p.vx = p.vz = 0; p.x = h.x + 5; p.z = h.z; p.y = floorY(p.x, p.z); p.vy = 0; p.h = cam.yaw = Math.PI / 2; G.heat = 0; G.bust = 0; const lost = Math.floor(G.save.cash * 0.1); if (lost) addCash(-lost);
  for (const q of G.people) { if (q.side === 'cop' || (q.side === 'gang' && !q.mission)) q.gone = true; if (q.car) q.car = null; if (q.crew) { q.x = h.x + rnd(-3, 3); q.z = h.z + 1; q.y = p.y; } } for (const c of G.cars) if (c.role === 'cop' || c.role === 'gang') c.gone = true; G.mode = 'play'; ui.fade(false); writeSave();
}

/* ------------------------------------------------------------------ camera and frame */

function updateCamera(dt: number) {
  if (G.cut) { const k = G.cut; cam.x = k.x; cam.y = k.y; cam.z = k.z; camera.position.set(k.x + Math.sin(G.time * 0.5) * 0.03, k.y + Math.sin(G.time * 0.7) * 0.02, k.z); camera.lookAt(k.tx, k.ty, k.tz); const f = k.fov ?? (camera.aspect < 1 ? 48 : 34); if (camera.fov !== f) { camera.fov = f; camera.updateProjectionMatrix(); } inp.lx = inp.ly = 0; return; }
  const p = G.player, c = p.car, o = pos(); cam.idle += dt; const inside = !!G.room;
  if (inp.lx || inp.ly) { const fine = G.scope ? 0.22 : 1; cam.yaw -= inp.lx * fine; cam.pitch = clamp(cam.pitch + inp.ly * fine, G.scope ? -0.9 : -0.35, 1.1); cam.idle = 0; inp.lx = inp.ly = 0; }
  if (c) { if (cam.idle > 1.1 && c.speed > 2) { const back = c.forward < -2; cam.yaw += angDiff(cam.yaw, back ? c.h + Math.PI : c.h) * ease(back ? 1.5 : 3.4, dt); cam.pitch = lerp(cam.pitch, 0.2, ease(2, dt)); } }
  else { if (cam.idle > 0.6 && p.speed > 2) cam.yaw -= inp.mx * dt * 1.15; if (cam.idle > 1.5 && G.target && inp.fire) cam.yaw += angDiff(cam.yaw, headingTo(p.x, p.z, G.target.x, G.target.z)) * ease(2.5, dt); }
  const s = Math.sin(cam.yaw), q = Math.cos(cam.yaw), sh = c ? 0 : 0.45, tx = o.x - q * sh, tz = o.z + s * sh, base = (cam.ground = lerp(cam.ground, o.y, Math.abs(cam.ground - o.y) > 6 ? 1 : ease(16, dt))), ty = base + (c ? 1.35 + c.def.roof * 0.25 : p.dead ? 0.8 : 1.62), want = c ? 5.4 + c.def.L * (c.def.kind === 'plane' ? 1.05 : 0.55) + c.speed * 0.055 : G.dive ? 9.5 : G.seat ? 0.1 : inside ? 3.5 : 4.6, hill = c && !c.air ? clamp(-c.tiltX, -0.35, 0.35) * Math.cos(angDiff(cam.yaw, c.h)) : 0, pt = clamp(cam.pitch - hill * 0.8, -0.35, 1.2), cp = Math.cos(pt), sp = Math.sin(pt);
  let d = want; const t = castRay(tx, ty, tz, tx - s * cp * (want + 0.4), ty + sp * (want + 0.4), tz - q * cp * (want + 0.4)); if (t < 1) d = Math.max(0.7, t * (want + 0.4) - 0.4);
  cam.dist = d < cam.dist ? lerp(cam.dist, d, ease(25, dt)) : lerp(cam.dist, d, ease(4, dt)); G.shake = Math.max(0, G.shake - dt * 1.6); const k = G.shake * G.shake * 0.7;
  cam.x = tx - s * cp * cam.dist; cam.z = tz - q * cp * cam.dist; cam.y = Math.max(surfaceY(cam.x, cam.z, o.y + 2.4) + 0.5, inside ? -999 : SEA + 0.6, ty + sp * cam.dist); camera.position.set(cam.x + rnd(-k, k), cam.y + rnd(-k, k), cam.z + rnd(-k, k)); camera.lookAt(tx, ty, tz);
  if (G.perch?.cam) { const k = G.perch.cam, f = Math.cos(cam.pitch); cam.x = k.x; cam.y = k.y; cam.z = k.z; camera.position.set(k.x + rnd(-1, 1) * 0.004, k.y + rnd(-1, 1) * 0.004, k.z); camera.lookAt(k.x + s * f, k.y - Math.sin(cam.pitch), k.z + q * f); }
  if (G.scope) { const f = Math.cos(cam.pitch); camera.position.set(p.x + Math.sin(cam.yaw) * 0.4, p.y + 1.62, p.z + Math.cos(cam.yaw) * 0.4); camera.lookAt(p.x + s * 50 * f, p.y + 1.62 - Math.sin(cam.pitch) * 50, p.z + q * 50 * f); }
  const wide = G.scope ? 15 : camera.aspect < 1 ? 74 : 60, fov = wide + (c ? clamp(c.speed / 40, 0, 1) * 10 : 0); if (Math.abs(camera.fov - fov) > 0.05) { camera.fov = lerp(camera.fov, fov, ease(G.scope || camera.fov < 40 ? 18 : 4, dt)); camera.updateProjectionMatrix(); }
}
/** Stunt ramps: leave the ground just after one, stay up long enough, land on your wheels. */
function updateJumps(dt: number) {
  const c = G.player.car; if (!c || c.def.kind) { G.jump = -1; return; } if (c.air) { if (G.jump < 0) { G.jump = RAMPS.findIndex(r => dist(c.x, c.z, r.x + Math.sin(r.h) * 15, r.z + Math.cos(r.h) * 15) < 7); G.jumpT = 0; } G.jumpT += dt; }
  else if (G.jump >= 0) { const j = G.jump; G.jump = -1; if (G.jumpT > 0.75 && !c.wreck) { const fresh = !G.save.jumps.includes(j); if (fresh) { G.save.jumps.push(j); addCash(250); addRespect(8); ui.banner('Stunt jump', `${G.save.jumps.length} of ${RAMPS.length} landed, ${G.jumpT.toFixed(1)} s in the air`); } else ui.toast(`${G.jumpT.toFixed(1)} s in the air`); } }
}
export function titleCamera(t: number) { camera.position.set(28 + Math.sin(t * 0.06) * 14, 40 + Math.sin(t * 0.08) * 5, 232 + Math.sin(t * 0.05) * 12); camera.lookAt(-190, 34, -70); cullFrom(camera.position.x, camera.position.z); cam.x = camera.position.x; cam.z = camera.position.z; }

export function step(dt: number) {
  G.time += dt; const p = G.player;
  if (G.mode === 'down') { G.downT -= dt; if (G.downT < 1.2 && G.downT + dt >= 1.2) ui.fade(true, true); if (G.downT <= 0) getUp(); } else updatePlayer(dt);
  populate(dt); updatePartner(dt); updateJumps(dt); for (const q of G.people) updatePerson(q, dt); updateCars(dt); updateShells(dt);
  for (let i = 0; i < G.people.length; i++) { const a = G.people[i]; if (a.dead || a.car) continue; for (let j = i + 1; j < G.people.length; j++) { const b = G.people[j]; if (b.dead || b.car) continue; if (Math.abs(a.y - b.y) > 1.5) continue; const dx = b.x - a.x, dz = b.z - a.z, d2 = dx * dx + dz * dz; if (d2 > 0.42 || d2 < 1e-6) continue; const d = Math.sqrt(d2), o = (0.65 - d) / 2 / d; if (a !== p) { a.x -= dx * o; a.z -= dz * o; } if (b !== p) { b.x += dx * o; b.z += dz * o; } } }
  if (G.mode === 'play') { updateLaw(dt); updateTurf(dt); } updateMarkers(); const o = pos(); updateProps(dt, o.x, o.z, cam.x, cam.z);
  const lost = G.people.some(q => q.gone) || G.cars.some(c => c.gone); if (lost) { G.people = G.people.filter(q => !q.gone); G.cars = G.cars.filter(c => !c.gone && (Number.isFinite(c.x + c.z + c.h) || c === G.player.car)); }
  const di = districtAt(o.x, o.z); if (di !== G.district) { G.district = di; ui.place(DISTRICTS[di].name, G.save.turf[di]); }
  if (G.waypoint && dist(o.x, o.z, G.waypoint.x, G.waypoint.z) < 9) G.waypoint = null;
  updateCamera(dt); const c = p.car; let sv = 0; if (audio.sound) for (const k of G.cars) if (k.siren && k.driver) sv = Math.max(sv, 1 - dist(k.x, k.z, o.x, o.z) / 110);
  const slip = c ? Math.abs(-c.vx * Math.cos(c.h) + c.vz * Math.sin(c.h)) : 0; loops(!!c && !c.wreck || G.engine > 0, G.engine || (c?.speed ?? 0), c?.def.max ?? 60, G.engine ? 0.7 : c?.throttle ?? 0, sv, slip > 3 ? (slip - 3) * 0.05 : 0);
}

/** Dressing-room view: you turn slowly on the pavement while the menu is open. */
export function mirrorView(dt: number) {
  const p = G.player; p.speed = p.vx = p.vz = 0; p.aim = p.aimK = p.swing = 0; for (const m of markers) if (m.beacon) m.beacon.group.visible = false; animatePerson(p, dt); p.h = Math.sin(G.time * 0.6) * 0.55; G.time += dt; const tall = camera.aspect < 1, d = tall ? 4.6 : 3.7; cam.x = p.x + (tall ? 0 : d * 0.32); cam.z = p.z + d; cam.y = p.y + 1.45; camera.position.set(cam.x, cam.y, cam.z); camera.lookAt(p.x + (tall ? 0 : d * 0.3), p.y + (tall ? 0.18 : 0.95), p.z); if (camera.fov !== 42) { camera.fov = 42; camera.updateProjectionMatrix(); }
}
export function beginPlay(s: SaveData) {
  G.save = s; const p = G.player; p.look = lookOf(s.who); p.name = lead(); G.partner = null; G.cut = null; G.freeze = false; G.seat = null; G.dive = null; G.perch = null; G.room = null; p.act = ''; G.saved = -999; plane = null; moored.length = moorT.length = 0; p.x = s.x; p.z = s.z; p.y = floorY(p.x, p.z); if (p.y < 0 && landH(p.x, p.z) < SEA) { const f = freshSave(); p.x = f.x; p.z = f.z; p.y = floorY(p.x, p.z); } pushOut(p, 0.5, p.y); p.vy = 0; cam.ground = p.y; G.shells = []; G.drops = []; p.hp = s.hp; p.weapon = s.weapon; p.h = Math.PI / 2; cam.yaw = Math.PI / 2; env.t = s.t; G.people = [p]; G.cars = []; G.time = 0; G.heat = 0; G.war = null; for (const q of slots) { q.car = null; q.wait = 0; }
  for (let i = 0; i < 90; i++) { popT = 0; populate(0.2); } for (let i = 0; i < s.crew; i++) addCrew(); if (s.together) joinPartner(); G.mode = 'play'; G.ready = true;
}
