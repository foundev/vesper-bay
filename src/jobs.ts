// The job runner, and the small vocabulary every mission and activity is written in.
import type { WeaponId } from './config';
import { sfx } from './audio';
import type { Car } from './cars';
import { castRay } from './world';
import { G, addBond, addCash, addGang, addMarker, addRespect, lead, pos, removeMarker, writeSave, type Marker } from './game';
import { inp } from './input';
import { floorY } from './roads';
import { dist, money, rnd } from './math';
import { Person } from './people';
import * as ui from './ui';

/* Jobs are generators: each `yield` hands one frame back to the game, so a job reads top to bottom like a script. */
export type Job = Generator<void, void, number>;
export type XZ = { x: number; z: number };
export class Fail extends Error {}
export interface Opt { goal?: () => XZ | null; fail?: () => string | null | false; clock?: { t: number } }

export function* until(text: string, done: () => boolean, o: Opt = {}): Job {
  ui.objective(text);
  while (!done()) {
    G.goal = o.goal?.() ?? null; const dt = yield; const f = o.fail?.(); if (f) throw new Fail(f); const lost = G.goal as { def?: unknown; gone?: boolean; wreck?: boolean } | null; if (lost?.def && lost.gone && !lost.wreck) throw new Fail('That car’s at the bottom of the bay');
    if (o.clock) { o.clock.t -= dt; ui.timer(o.clock.t); if (o.clock.t <= 0) throw new Fail('Out of time'); }
  }
  G.goal = null;
}
export function* wait(t: number): Job { while (t > 0) t -= yield; }
export const temp: Marker[] = [];
export function* goTo(s: XZ, text: string, o: Opt & { r?: number; when?: () => boolean; label?: string } = {}): Job {
  const m = addMarker({ x: s.x, z: s.z, r: o.r ?? 2.6, label: o.label ?? 'Here', verb: '', color: 0xfff3dc, glyph: '', show: () => true, act: () => {} }); temp.push(m);
  yield* until(text, () => { const p = pos(); return dist(p.x, p.z, s.x, s.z) < (o.r ?? 2.6) + (G.player.car ? 3 : 0.8) && (!o.when || o.when()); }, { ...o, goal: o.goal ?? (() => s) }); removeMarker(m); sfx.tap();
}
export const say = ui.say;
export const guards = (gang: number, s: XZ, n: number, guns: WeaponId[], hostile = false, wide = 6) => Array.from({ length: n }, (_, i) => addGang(gang, s.x + rnd(-wide, wide), s.z + rnd(-wide / 3, wide / 3), guns[i % guns.length], { mission: true, hostile }));
export const nearest = (l: Person[]) => () => { const p = pos(); let b: Person | null = null, d = 1e9; for (const q of l) if (!q.dead) { const e = dist(p.x, p.z, q.x, q.z); if (e < d) { d = e; b = q; } } return b; };
export const allDown = (l: Person[]) => () => l.every(q => q.dead || q.gone);
export const missionCar = (c: Car) => { c.mission = true; return c; };
export const away = (s: XZ) => dist(pos().x, pos().z, s.x, s.z);
export const actor = (name: string) => G.people.find(q => q.name === name && !q.gone) ?? null;

/** Plays queued lines as a scene: the camera cuts between whoever's talking and whoever's listening. Tap to skip. */
export function* scene(who: Person | null, lines: [string, string][], face = true): Job {
  const p = G.player; if (!who || G.player.car) { for (const [a, b] of lines) say(a, b); return; } inp.tap = false; ui.hush(); ui.film(true); p.aim = 0; const partner = G.partner; let k = 0;
  const a0 = Math.atan2(who.x - p.x, who.z - p.z); if (face) { p.h = a0; who.h = a0 + Math.PI; }
  for (const [name, text] of lines) {
    const t = name === lead() ? p : name === partner?.name ? partner : (actor(name) ?? who), o = t === p ? who : t === who || face ? p : who, dx = t.x - o.x, dz = t.z - o.z, l = Math.hypot(dx, dz) || 1, ux = dx / l, uz = dz / l, side = k++ % 2 ? 0.75 : -0.75; G.speaker = name; ui.say(name, text);
    let bx = 0, bz = 0, best = -1; for (const [f, s] of [[2.6, side], [2.6, -side], [2.0, side * 1.6], [1.8, -side * 1.6], [1.5, side * 0.4]]) { const x = t.x - ux * f - uz * s, z = t.z - uz * f + ux * s, c = castRay(t.x, t.y + 1.6, t.z, x, t.y + 1.65, z); if (c > best) { best = c; bx = x; bz = z; } if (c >= 1) break; } if (best < 1) { bx = t.x + (bx - t.x) * Math.max(0.35, best - 0.1); bz = t.z + (bz - t.z) * Math.max(0.35, best - 0.1); }
    G.cut = { x: bx, y: Math.max(t.y + 1.62, floorY(bx, bz, t.y + 1) + 1.1), z: bz, tx: t.x, ty: t.y + 1.52, tz: t.z }; inp.tap = false; while (ui.talking()) { yield; if (inp.tap) { inp.tap = false; ui.hush(); } }
  }
  G.cut = null; G.speaker = ''; ui.film(false);
}
/** Puts a question on screen and waits for the answer. */
export function* choose(title: string, note: string, options: [string, string][]): Generator<void, number, number> { let r = -1; while (r < 0) { ui.openMenu(title, note, () => options.map(([label, n], i) => ({ label, note: n, keep: false, go: () => { r = i; } })), true); yield; } return r; }
/** A needle sweeps the bar; tap while it's in the bright part. Returns how close to dead centre you were, 0 for a miss. */
export function* timing(label: string, speed: number, size: number): Generator<void, number, number> {
  let t = rnd(6), n = 0; const c = rnd(0.35, 0.75); inp.tap = false; for (;;) { const dt = yield; t += dt * speed; n += dt; const v = Math.sin(t) * 0.5 + 0.5; ui.meter(label, v, c, size); if (inp.tap && n > 0.25) { inp.tap = false; ui.meter('', 0, 0, 0); const d = Math.abs(v - c) / (size / 2); sfx.tap(); return d > 1 ? 0 : 1 - d * 0.6; } if (n > 9) { ui.meter('', 0, 0, 0); return 0; } }
}
/** Stand still for a while, holding a position; the bar empties if you wander off. */
export function* hold(label: string, secs: number, ok: () => boolean, o: Opt = {}): Job { let t = 0; ui.objective(label); while (t < secs) { G.goal = o.goal?.() ?? null; const dt = yield; const f = o.fail?.(); if (f) { ui.progress('', 0); throw new Fail(f); } t = ok() ? t + dt : Math.max(0, t - dt * 1.5); ui.progress(label, t / secs); } ui.progress('', 0); G.goal = null; }

let job: { gen: Job; name: string; pay: number; respect: number; story: boolean; key: string } | null = null;
export function start(gen: Job, name: string, o: { pay?: number; respect?: number; story?: boolean; key?: string; kind?: string } = {}) { if (job) return; if (G.war) { ui.toast('Finish the turf fight first'); return; } ui.hush(); job = { gen, name, pay: o.pay ?? 0, respect: o.respect ?? 0, story: !!o.story, key: o.key ?? name }; G.mission = true; if (o.kind !== '') ui.banner(name, o.kind ?? (o.story ? 'Story job' : 'Side job')); }
export function tidy() {
  job = null; G.mission = false; G.goal = null; G.cut = null; G.freeze = false; G.seat = null; G.speaker = ''; G.range = false; G.perch = null; G.player.act = ''; ui.film(false); ui.meter('', 0, 0, 0); ui.progress('', 0); ui.objective(''); ui.timer(null); for (const m of temp.splice(0)) removeMarker(m);
  for (const q of G.people) { if (q.dummy) q.gone = true; if (q.mission) { q.mission = false; q.hold = false; if (q.side === 'gang') q.hostile = false; } } for (const c of G.cars) if (c.mission) { c.mission = false; if (c.role === 'flee' || c.role === 'racer') { c.role = 'traffic'; c.cruise = 1; c.e = -1; c.gps = null; c.to = null; } if (c.role === 'derby' || c.role === 'scripted') c.gone = true; }
}
export function abandon() { tidy(); ui.hush(); }
export const inJob = () => !!job;
export const onJobDone: ((key: string, story: boolean) => void)[] = [];
export function updateJobs(dt: number) {
  if (!job) return; if (G.mode === 'down') { const n = job.name; tidy(); ui.hush(); setTimeout(() => ui.toast(`“${n}” failed. Go back to try again`), 3600); return; }
  try {
    const r = job.gen.next(dt); if (!r.done) return; const j = job; tidy(); if (j.pay) addCash(j.pay); addRespect(j.respect); addBond(j.story ? 3 : 1); sfx.win(); ui.banner(j.story ? 'Job done' : j.name, j.pay ? `${j.story ? j.name + ': ' : ''}${money(j.pay)}` : j.story ? j.name : 'Done', 3.2);
    if (j.story) { if (!G.save.jobs.includes(j.key)) G.save.jobs.push(j.key); G.save.story = G.save.jobs.length; } else G.save.done[j.key] = (G.save.done[j.key] ?? 0) + 1; for (const f of onJobDone) f(j.key, j.story); writeSave();
  } catch (e) { if (!(e instanceof Fail)) throw e; tidy(); ui.hush(); if (e.message) { sfx.fail(); ui.banner('Failed', e.message); } }
}
