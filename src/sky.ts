// June's jump plane: board it on the apron, ride up in the back with the door open, and step out when you like.
import * as THREE from 'three';
import { sfx } from './audio';
import { addSolid, solids, type Solid } from './collide';
import { G, addCash, addMarker, addPerson, addRespect, cam, markers, other, removeMarker } from './game';
import { scene as world3d } from './gfx';
import { Geo } from './geo';
import { Fail, away, choose, say, wait, type Job, type XZ } from './jobs';
import { angDiff, clamp, dist, headingTo, lerp } from './math';
import { Person } from './people';
import { post } from './phone';
import { floorY } from './roads';
import { SEA } from './terrain';
import { inp } from './input';
import * as ui from './ui';
import { CAST } from './story';

/** Where she's parked, and the cabin floor's height above the ground. */
export const PARK = { x: 640, z: -540, h: Math.PI / 2 }; const FLOOR = 1;
const fly = { x: PARK.x, y: 0, z: PARK.z, h: PARK.h, v: 0, pitch: 0, on: false, left: 0 }; let plane: THREE.Group, props: THREE.Mesh[] = [], body: Solid;
/** A point in the plane's own space (x to the left wing, z to the nose) out in the world. */
const at = (x: number, y: number, z: number) => { const s = Math.sin(fly.h), c = Math.cos(fly.h); return { x: fly.x + x * c + z * s, y: fly.y + y, z: fly.z - x * s + z * c }; };

export function initSky() {
  const g = new Geo(), W = 1.08, F = FLOOR, T = F + 2.15, CREAM = 0xf4ead8, RED = 0xd94a30, IN = 0xcfc4b4, DARK = 0x26242c, GLASS = 0x9fc7d0;
  g.box(0, F - 0.14, -0.8, W * 2, 0.14, 7.2, 0x8d8378); g.box(0, T, -0.8, W * 2 + 0.1, 0.1, 7.2, CREAM);
  const wall = (s: number, z0: number, z1: number, solid = false) => { const z = (z0 + z1) / 2, l = z1 - z0; g.box(s * W, F - 0.1, z, 0.08, solid ? 2.3 : 0.95, l, CREAM); if (!solid) { g.box(s * W, F + 1.5, z, 0.08, 0.7, l, CREAM); for (let k = z0; k <= z1 + 0.01; k += l / Math.max(1, Math.round(l / 1.1))) g.box(s * W, F + 0.8, k, 0.08, 0.75, 0.14, CREAM); } g.box(s * (W + 0.045), F + 0.42, z, 0.02, 0.26, l, RED); };
  wall(-1, -4.4, 2.8); wall(1, 0.35, 2.8); wall(1, -4.4, -1.5); g.box(W, F + 1.98, -0.57, 0.08, 0.22, 1.9, CREAM); for (const z of [-1.5, 0.35]) g.box(W, F, z, 0.12, 2, 0.08, 0xf0b23a);
  g.box(0, F - 0.1, -4.4, W * 2, 2.3, 0.08, IN); g.prism(0, F, 0, 0, 0, 0, 0, 0, CREAM); const tail = new THREE.CylinderGeometry(0.24, 1.42, 5, 4, 1).rotateY(Math.PI / 4).rotateX(-Math.PI / 2); g.add(tail, CREAM, 0, F + 1.22, -6.9);
  g.prism(0, F + 1.7, -8.4, 0.16, 2, 0.16, 1.1, 2.5, RED, { dz: -0.4 }); g.box(0, F + 1.5, -8.7, 5.4, 0.12, 1.2, CREAM);
  g.prism(0, F - 0.14, 3.6, W * 2, 1.6, W * 1.7, 1.2, 1.05, CREAM, { dz: -0.2 }); g.prism(0, F - 0.05, 4.7, W * 1.6, 0.9, W, 0.4, 0.75, CREAM, { dz: -0.25 }); g.quad([-0.92, F + 0.9, 4], [0.92, F + 0.9, 4], [1.02, T, 2.85], [-1.02, T, 2.85], GLASS); g.quad([0.92, F + 0.9, 3.98], [-0.92, F + 0.9, 3.98], [-1.02, T, 2.83], [1.02, T, 2.83], 0xd6e6e6); g.box(0, F + 0.75, 3.75, 1.8, 0.24, 0.5, DARK); for (const s of [-1, 1]) { g.beam(s * 0.5, F + 0.5, 3.6, s * 0.5, F + 0.78, 3.2, 0.05, DARK); g.box(s * 0.5, F, 2.55, 0.56, 0.42, 0.56, 0x5a3a34); g.box(s * 0.5, F + 0.4, 2.3, 0.56, 0.65, 0.1, 0x5a3a34); }
  g.box(-0.82, F, -1.6, 0.46, 0.42, 4.4, 0xb5402f); g.box(0.82, F, -3, 0.46, 0.42, 2.4, 0xb5402f); g.beam(-0.55, F + 2, -4.2, -0.55, F + 2, 1.8, 0.03, 0xf0b23a); g.box(0.98, F + 1.75, 0.55, 0.06, 0.16, 0.16, 0x4fd07a);
  g.box(0, T + 0.1, 0.5, 15.5, 0.2, 1.9, CREAM); for (const s of [-1, 1]) { g.box(s * 6.9, T + 0.11, 0.5, 1.6, 0.21, 1.92, RED); g.add(new THREE.CylinderGeometry(0.44, 0.36, 2.4, 10).rotateX(Math.PI / 2), CREAM, s * 3, T + 0.05, 1.3); g.add(new THREE.ConeGeometry(0.2, 0.4, 8).rotateX(Math.PI / 2), RED, s * 3, T + 0.05, 2.7); g.beam(s * 1.1, F + 0.1, 0.4, s * 3.4, T + 0.1, 0.5, 0.1, STRUT); g.beam(s * 0.9, F, -0.4, s * 1.5, 0.45, -0.4, 0.13, STRUT); g.add(new THREE.CylinderGeometry(0.45, 0.45, 0.26, 14).rotateZ(Math.PI / 2), 0x201c22, s * 1.55, 0.45, -0.4); } g.beam(0, F, 3.9, 0, 0.35, 4, 0.12, STRUT); g.add(new THREE.CylinderGeometry(0.35, 0.35, 0.2, 12).rotateZ(Math.PI / 2), 0x201c22, 0, 0.35, 4);
  plane = new THREE.Group(); const m = new THREE.Mesh(g.build(), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })); m.castShadow = true; plane.add(m); const b = new Geo(); b.box(0, -1.15, 0, 0.16, 2.3, 0.05, DARK); b.box(0, -0.08, 0, 2.3, 0.16, 0.05, DARK); for (const s of [-1, 1]) { const q = new THREE.Mesh(b.build(), m.material); q.position.set(s * 3, T + 0.05, 2.6); plane.add(q); props.push(q); } plane.rotation.order = 'YXZ'; world3d.add(plane); addSolid(PARK.x, PARK.z, 2.4, 10, 0, 40, PARK.h); body = solids[solids.length - 1]; park();
}
const STRUT = 0x8b9099;
function park() { Object.assign(fly, { x: PARK.x, z: PARK.z, h: PARK.h, y: floorY(PARK.x, PARK.z), v: 0, pitch: 0, on: false, left: 0 }); body.y0 = fly.y; body.y1 = fly.y + 4; }
/** Keeps the propellers turning, and lets her fly off by herself once you've jumped. */
export function updateSky(dt: number) { if (fly.left > 0) { fly.left -= dt; advance(dt, fly.v); if (fly.left <= 0) park(); } if (fly.on || fly.left > 0) for (const p of props) p.rotation.z += dt * 38; else for (const p of props) p.rotation.z = 0.5; plane.visible = fly.on || fly.left > 0 || dist(G.player.x, G.player.z, PARK.x, PARK.z) < 420; plane.position.set(fly.x, fly.y, fly.z); plane.rotation.set(-fly.pitch, fly.h, 0); }
function advance(dt: number, v: number) { fly.v = v; fly.x += Math.sin(fly.h) * v * dt; fly.z += Math.cos(fly.h) * v * dt; }

const DROPS: { name: string; note: string; x: number; z: number }[] = [{ name: 'The airfield', note: 'Wide, flat and forgiving', x: 800, z: -520 }, { name: 'The beach on the Strip', note: 'Sand on one side, sea on the other', x: 330, z: 588 }, { name: 'The park Downtown', note: 'Between the towers. Bring nerve', x: 368, z: 125 }];
const LINES = [['June', 'Welcome aboard. The exits are that one.'], ['June', 'I bought her at auction. She still smells of parcels.'], ['June', 'Light goes green, you go. Or don’t. I’ll keep going round until the fuel says otherwise.']];
export function* skydive(): Job {
  const p = G.player, k = yield* choose('June’s jump plane', '$50 a head. Where do you want to land?', [...DROPS.map(d => [d.name, d.note] as [string, string]), ['Not today', 'Keep your feet on the ground']]); if (k > 2) throw new Fail(''); if (G.save.cash < 50) { ui.toast('June wants the fare first'); throw new Fail(''); } addCash(-50); const to = DROPS[k];
  /* everybody aboard */
  G.freeze = true; ui.blink(true); sfx.door(); yield* wait(0.3); const crew: Person[] = [], seat = (q: Person, x: number, y: number, z: number, h: number, act: Person['act'] = 'sit') => { q.act = act; q.fix = () => ({ ...at(x, y, z), h: fly.h + h }); crew.push(q); }; const cast = CAST.find(c => c.name === 'June')!, june = addPerson(new Person('civ', PARK.x, PARK.z, 0, cast.look, 900)); june.name = 'June'; june.mission = june.hold = true; for (const q of G.people) if (q.cast && q.name === 'June') q.gone = true; seat(june, 0.5, FLOOR, 2.6, 0); const mate = G.partner && !G.partner.car && dist(G.partner.x, G.partner.z, p.x, p.z) < 40 ? G.partner : null; if (mate) seat(mate, -0.78, FLOOR, 0.1, Math.PI / 2);
  body.y0 = body.y1 = 9e5; Object.assign(fly, { x: 604, z: -585, h: Math.PI / 2, y: floorY(604, -585), v: 0, pitch: 0, on: true, left: 0 }); const sit = at(0.5, FLOOR, -0.55); G.perch = { ...sit, ok: false, label: 'Jump', leave: '', go: false, quit: false }; const ride = (out: number) => { const s = at(out, FLOOR, -0.6); Object.assign(G.perch!, s); p.x = s.x; p.y = s.y; p.z = s.z; p.h = fly.h + Math.PI / 2; };
  let m: ReturnType<typeof addMarker> | null = null; const end = () => { for (const q of crew) { q.fix = null; q.act = ''; } june.gone = true; G.engine = 0; G.perch = null; ui.film(false); };
  try {
    /* take-off, seen from the grass */
    ride(0.3); ui.blink(false); ui.film(true); inp.tap = false; let t = 0; const g0 = fly.y; say('June', LINES[0][1]);
    while (t < 9.5 && !inp.tap) { const dt = yield; t += dt; advance(dt, Math.min(44, fly.v + 6.6 * dt)); if (fly.v > 29) { fly.pitch = lerp(fly.pitch, 0.2, dt * 1.4); fly.y += Math.max(0, fly.v - 29) * 0.62 * dt; } G.engine = 14 + fly.v; ride(0.3); const a = clamp(t / 9.5, 0, 1); G.cut = t < 4.6 ? { x: 628 + t * 9, y: g0 + 2.1, z: -572, tx: fly.x, ty: fly.y + 1.6, tz: fly.z, fov: 46 } : { x: fly.x - 17 + a * 4, y: fly.y + 4.5 - a, z: fly.z + 13, tx: fly.x + 5, ty: fly.y + 1.4, tz: fly.z, fov: 50 }; }
    /* in the back */
    G.cut = null; ui.film(false); ui.hush(); ui.blink(true); yield* wait(0.22); fly.y = Math.max(fly.y, 130); fly.pitch = 0; cam.yaw = fly.h + 0.62; cam.pitch = 0.26; ui.blink(false); G.freeze = false; m = addMarker({ x: to.x, z: to.z, r: 12, label: 'Landing zone', verb: '', color: 0xf7c948, glyph: '', show: () => true, act: () => {} }); say('June', LINES[1][1]); if (mate) say(other(), 'If you scream, scream away from me.'); say('June', LINES[2][1]); let turn = 0, lit = false; t = 0; const pc = G.perch!; pc.leave = 'Stay in';
    for (;;) {
      const dt = yield; t += dt; const d = dist(fly.x, fly.z, to.x, to.z), want = headingTo(fly.x, fly.z, to.x, to.z), off = angDiff(fly.h, want); fly.y = Math.min(390, fly.y + 15 * dt); turn = lerp(turn, d > 330 ? clamp(off * 1.6, -0.42, 0.42) : 0, dt * 2); const y0 = fly.h; fly.h += turn * dt; cam.yaw += fly.h - y0; advance(dt, 46); G.engine = 52;
      const high = fly.y - Math.max(SEA, floorY(fly.x, fly.z)), good = Math.abs(off) < 0.5 && d < 300 && d > 95 && high > 220; pc.ok = high > 120; pc.label = 'Jump'; ride(good ? 0.86 : 0.62); pc.cam = at(-0.62, FLOOR + 1.72, -2.7); G.goal = to; if (good && !lit) { sfx.ping(); if (t > 6) say('June', 'Green light!'); } lit = good; ui.objective(good ? 'Green light. Jump now' : high < 120 ? `Climbing, ${Math.round(high)} m` : `${Math.round(high)} m up, ${to.name.toLowerCase()} is ${d < 950 ? Math.round(d / 10) * 10 + ' m' : (d / 1000).toFixed(1) + ' km'} away`);
      if (pc.go) break; if (pc.quit) { ui.blink(true); yield* wait(0.3); end(); park(); p.x = PARK.x + 4; p.z = PARK.z + 8; p.y = floorY(p.x, p.z); p.vy = 0; if (mate) { mate.x = p.x + 1; mate.z = p.z + 1; mate.y = p.y; } cam.ground = p.y; ui.blink(false); say('June', 'No shame in it. Fifty dollars is fifty dollars.'); throw new Fail(''); }
    }
    /* out of the door */
    const s = at(1.7, FLOOR, -0.6); end(); fly.left = 9; fly.on = false; Object.assign(p, s); p.h = cam.yaw = fly.h; p.vy = 0; G.dive = { open: false, t: 0, vy: -1 }; sfx.whoosh(); yield* land(to); if (mate && !mate.gone) { mate.x = p.x + 3; mate.z = p.z + 2; mate.y = floorY(mate.x, mate.z, p.y + 1); say(mate.name, 'I went out the other side. Don’t ask.'); }
  } finally { if (G.perch) end(); if (fly.left <= 0) park(); if (m && markers.includes(m)) removeMarker(m); }
}
/** The way down, and what a good landing's worth. */
export function* land(to: XZ): Job {
  const p = G.player; ui.toast('Steer with the stick. Tap Open, or the canopy opens itself'); while (G.dive) { yield; G.goal = to; ui.objective(`${Math.max(0, Math.round(p.y - Math.max(SEA, floorY(p.x, p.z, p.y))))} m up, ${Math.round(away(to))} m to go`); } G.goal = null; const d = away(to); if (p.hp <= 0) return;
  addCash(d < 4 ? 800 : d < 12 ? 400 : d < 40 ? 120 : 0); addRespect(d < 12 ? 12 : 2); ui.banner(d < 4 ? 'Dead centre' : d < 12 ? 'In the ring' : `${Math.round(d)} m out`, d < 12 ? 'Somebody claps' : 'You’ll walk it off'); if (d < 12) post('KestrelAirTours', 'Another satisfied customer, and this one kept both shoes.');
}
/** Up the radio mast by the ladder. You decide when to step off, or whether to. */
export function* mast(base: XZ, to: XZ): Job {
  const p = G.player, y = floorY(base.x, base.z) + 52; G.freeze = true; ui.blink(true); yield* wait(0.35); const m = addMarker({ x: to.x, z: to.z, r: 12, label: 'Landing zone', verb: '', color: 0xf7c948, glyph: '', show: () => true, act: () => {} }); const k = (G.perch = { x: base.x, y, z: base.z, ok: true, label: 'Jump', leave: 'Climb down', go: false, quit: false }); p.y = y; p.h = cam.yaw = headingTo(base.x, base.z, to.x, to.z); cam.pitch = 0.3; cam.ground = y; G.freeze = false; ui.blink(false);
  try { while (!k.go && !k.quit) { yield; G.goal = to; ui.objective('Pick your moment. You’ll jump the way you’re looking'); } if (k.quit) { ui.blink(true); yield* wait(0.3); G.perch = null; p.x = base.x + 3; p.z = base.z; p.y = floorY(p.x, p.z); p.vy = 0; cam.ground = p.y; ui.blink(false); throw new Fail(''); } p.h = cam.yaw; p.x += Math.sin(p.h) * 1.6; p.z += Math.cos(p.h) * 1.6; G.perch = null; G.dive = { open: false, t: 0, vy: 2 }; yield* land(to); } finally { G.perch = null; removeMarker(m); }
}
export const resetSky = () => park();
