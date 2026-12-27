import { DISTRICTS, GANGS, PLACES, WEAPONS, WEAPON_ORDER, spot, type WeaponId } from './config';
import { sfx } from './audio';
import type { Car } from './cars';
import { G, addCar, addCash, addChaser, addCrew, addGang, addMarker, addPerson, addRespect, crime, giveWeapon, pos, removeMarker, setRoute, startWar, wanted, writeSave, type Marker } from './game';
import { env } from './gfx';
import { at as along, edges, floorY, gid, nearestLane, nodes } from './roads';
import { dist, money, rnd } from './math';
import { HAIRS, Person, SKINS, civLook } from './people';
import * as ui from './ui';

/* Missions are generators: each `yield` hands one frame back to the game, so a job reads top to bottom like a script. */
type Job = Generator<void, void, number>;
class Fail extends Error {}
interface Opt { goal?: () => { x: number; z: number } | null; fail?: () => string | null | false; clock?: { t: number } }

function* until(text: string, done: () => boolean, o: Opt = {}): Job {
  ui.objective(text);
  while (!done()) {
    G.goal = o.goal?.() ?? null; const dt = yield; const f = o.fail?.(); if (f) throw new Fail(f);
    if (o.clock) { o.clock.t -= dt; ui.timer(o.clock.t); if (o.clock.t <= 0) throw new Fail('Out of time'); }
  }
  G.goal = null;
}
function* goTo(s: { x: number; z: number }, text: string, o: Opt & { r?: number; when?: () => boolean; label?: string } = {}): Job {
  const m = addMarker({ x: s.x, z: s.z, r: o.r ?? 2.6, label: o.label ?? 'Here', verb: '', color: 0xfff3dc, glyph: '', show: () => true, act: () => {} }); temp.push(m);
  yield* until(text, () => { const p = pos(); return dist(p.x, p.z, s.x, s.z) < (o.r ?? 2.6) + (G.player.car ? 3 : 0.8) && (!o.when || o.when()); }, { ...o, goal: o.goal ?? (() => s) }); removeMarker(m); sfx.tap();
}
const temp: Marker[] = []; const say = ui.say;
const guards = (gang: number, s: { x: number; z: number }, n: number, guns: WeaponId[], hostile = false) => Array.from({ length: n }, (_, i) => addGang(gang, s.x + rnd(-6, 6), s.z + rnd(-2, 2), guns[i % guns.length], { mission: true, hostile }));
const nearest = (l: Person[]) => () => { const p = pos(); let b: Person | null = null, d = 1e9; for (const q of l) if (!q.dead) { const e = dist(p.x, p.z, q.x, q.z); if (e < d) { d = e; b = q; } } return b; };
const allDown = (l: Person[]) => () => l.every(q => q.dead);
const missionCar = (c: Car) => { c.mission = true; return c; };

export interface Mission { name: string; who: string; at: { x: number; z: number }; pay: number; respect: number; need?: () => string | null; run: () => Job }
const dee = { x: PLACES.diner.x, z: PLACES.diner.z + 8 }, oskar = { x: PLACES.chop.x + 9, z: PLACES.chop.z };

export const MISSIONS: Mission[] = [
  { name: 'Late payers', who: 'Dee Marrow', at: dee, pay: 200, respect: 45, *run() {
    say('Dee', 'You want work? Good. Three shops on this side owe me, and they’ve all stopped answering the phone.'); say('Dee', 'Take the bat. Mostly just let them look at it.'); giveWeapon('bat', 1);
    const shops = [spot(1, 4, 's'), spot(0, 6, 'n'), spot(2, 7, 'n')], lines = ['Alright, alright. Tell Dee we’re square.', 'I already pay the Vipers! Boys, get out here!', 'Here. It’s all there. Count it.'];
    for (let i = 0; i < 3; i++) {
      const k = addPerson(new Person('civ', shops[i].x, shops[i].z + (i ? 1.4 : -1.4), i ? 0 : Math.PI, civLook(), 60)); k.mission = true; k.hold = true; k.drop = 0;
      yield* goTo(shops[i], `Collect from the shopkeeper (${i + 1} of 3)`, { label: 'Collect', fail: () => k.dead && 'You killed the man who owed the money' }); say('Shopkeeper', lines[i]);
      if (i === 1) { const g = guards(1, { x: shops[i].x + 5, z: shops[i].z }, 2, ['bat', 'fists'], true); yield* until('Deal with the Vipers’ muscle', allDown(g), { goal: nearest(g) }); say('Shopkeeper', 'Okay! Okay. Take it.'); }
      addCash(60); k.hold = false; k.panic = 6; k.foe = G.player; k.mission = false;
    }
    yield* goTo(dee, 'Take the money back to Dee', { label: 'Dee' }); say('Dee', 'All three, before closing. I could get used to you.');
  } },
  { name: 'Borrowed wheels', who: 'Oskar', at: oskar, pay: 500, respect: 60, *run() {
    say('Oskar', 'A buyer wants a red Falcone GT. There’s one on Crest Hill, asleep outside its owner’s house.'); say('Oskar', 'Two men watch it. Take this, and bring the car back pretty.'); giveWeapon('pistol', 48);
    const s = spot(1, 2, 's'), c = missionCar(addCar('sports', s.x, s.z + 4.9, Math.PI / 2, 0xd81e2c)), g = guards(3, s, 2, ['pistol']), dead = () => c.wreck && 'The Falcone is scrap';
    yield* until('Steal the red Falcone GT', () => { if (g.some(q => q.hostile) || (dist(pos().x, pos().z, c.x, c.z) < 7)) g.forEach(q => (q.hostile = true)); return G.player.car === c; }, { goal: () => c, fail: dead });
    say('Oskar', 'Engine sounds healthy. You’ve got two minutes before he reports it.'); const clock = { t: 120 };
    yield* goTo(PLACES.chop, 'Get the Falcone to Oskar’s garage', { r: 4, clock, label: 'Garage', when: () => G.player.car === c, goal: () => (G.player.car === c ? PLACES.chop : c), fail: dead });
    const neat = c.hp > c.def.hp * 0.7; say('Oskar', neat ? 'Not a scratch. There’s extra in it for you.' : 'You drive like you’re late for your own funeral. Still, a Falcone’s a Falcone.'); if (neat) addCash(250); c.locked = true;
  } },
  { name: 'Your name on it', who: 'Dee Marrow', at: dee, pay: 300, respect: 40, *run() {
    say('Dee', 'The Vipers sell on my doorstep. I’m tired of looking at them.'); say('Dee', 'Clear their corner in Old Market. Whoever’s left standing owns it. After that, every corner in the bay works the same way.');
    const h = DISTRICTS[3].hq; if (G.save.turf[3] !== 0) { yield* until('Go to the Vipers’ corner in Old Market', () => dist(pos().x, pos().z, h.x, h.z) < 16 || !!G.war || G.save.turf[3] === 0, { goal: () => h }); if (!G.war && G.save.turf[3] !== 0) startWar(3); yield* until('Beat every wave and take the corner', () => G.save.turf[3] === 0, { fail: () => !G.war && G.save.turf[3] !== 0 && 'You left the corner to them' }); }
    say('Dee', 'I’m sending you a pair of hands. Try not to break them.'); addCrew(); ui.toast('A crew member joined you');
  } },
  { name: 'The bookkeeper', who: 'Dee Marrow', at: dee, pay: 750, respect: 75, *run() {
    say('Dee', 'The Golden Hand’s bookkeeper is leaving town tonight, and the ledger is on his passenger seat.'); say('Dee', 'Stop the car. Any way you like.');
    const l = nearestLane((nodes[gid(3, 3)].x + nodes[gid(4, 3)].x) / 2, nodes[gid(3, 3)].z), c = missionCar(addCar('sedan', l.x, l.z, l.h, 0xf2b632)); c.driver = 'ai'; c.role = 'flee'; c.cruise = 0; c.hp = 320; setRoute(c, l);
    yield* until('Drive to the gold sedan Downtown', () => (!!G.player.car && dist(pos().x, pos().z, c.x, c.z) < 45) || c.hp < 320, { goal: () => c }); c.cruise = 17; say('Bookkeeper', 'No no no no no. Not tonight.');
    yield* until('Wreck the bookkeeper’s car', () => c.wreck, { goal: () => c, fail: () => dist(pos().x, pos().z, c.x, c.z) > 300 && 'He got away' }); const at = { x: c.x + 3, z: c.z };
    yield* goTo(at, 'Grab the ledger', { label: 'Ledger' }); crime(80); say('Dee', 'Every bribe in the city, in his own handwriting. Now lose the police and come home.');
    yield* until('Lose the police', () => wanted() === 0); yield* goTo(dee, 'Bring Dee the ledger', { label: 'Dee' }); say('Dee', 'Oh, this is lovely. This is going to ruin so many dinners.');
  } },
  { name: 'Night freight', who: 'Oskar', at: oskar, pay: 1200, respect: 90, *run() {
    say('Oskar', 'The Tidewater Boys have a van full of guns at the Docks. By morning it’s gone.'); say('Oskar', 'I’d rather it was gone to us.'); if (env.t < 0.3 || env.t > 0.6) env.t = 0.34;
    const s = spot(7, 5, 's'), v = missionCar(addCar('van', s.x + 8, s.z + 5, Math.PI / 2, GANGS[2].coat)); v.locked = true; v.hp = 260; const g = guards(2, s, 5, ['pistol', 'shotgun', 'pistol']), dead = () => v.wreck && 'The van went up with the guns in it';
    yield* until('Clear the crew guarding the van', () => { if (dist(pos().x, pos().z, s.x, s.z) < 18) g.forEach(q => (q.hostile = true)); return allDown(g)(); }, { goal: () => nearest(g)() ?? s, fail: dead }); v.locked = false;
    yield* until('Get in the van', () => G.player.car === v, { goal: () => v, fail: dead }); say('Oskar', 'They’ve noticed. Of course they’ve noticed.'); let t = 0, n = 0;
    yield* goTo(PLACES.chop, 'Drive the van to Oskar’s garage', { r: 4, label: 'Garage', when: () => G.player.car === v, goal: () => (G.player.car === v ? PLACES.chop : v), fail: () => { t += 1 / 60; if (t > 2 && n < 4) { t = -5; const c = addChaser('gang', 2); if (c) { n++; c.mission = true; } } return dead(); } });
    v.locked = true; say('Oskar', 'Beautiful. Help yourself to the top crate.'); giveWeapon('smg', 180); ui.toast('You got an SMG');
  } },
  { name: 'Bay Savings', who: 'Dee Marrow', at: dee, pay: 4000, respect: 160, need: () => (G.save.turf.filter(t => t === 0).length < 2 ? 'Hold 2 districts first' : null), *run() {
    say('Dee', 'The Golden Hand keeps its money at Bay Savings, like respectable people.'); say('Dee', 'Hold the front door while my man drills. Then vanish.'); const b = PLACES.bank;
    yield* goTo(b, 'Go to Bay Savings, Downtown', { label: 'Bank' }); say('Driller', 'Forty seconds. Keep them off me!'); crime(165); const clock = { t: 41 }; let away = 0;
    yield* until('Stay by the doors until the vault opens', () => clock.t <= 1, { clock, goal: () => b, fail: () => { away = dist(pos().x, pos().z, b.x, b.z) > 24 ? away + 1 : 0; return away > 240 && 'You left the driller behind'; } }); ui.timer(null);
    say('Driller', 'It’s open! Go, go, go!'); yield* until('Lose the police', () => wanted() === 0); yield* goTo(PLACES.home, 'Take the money to the safehouse', { label: 'Safehouse' }); say('Dee', 'I counted it twice, for fun.');
  } },
  { name: 'King of the bay', who: 'Dee Marrow', at: dee, pay: 10000, respect: 400, need: () => (G.save.turf.filter(t => t === 0).length < 4 ? 'Hold 4 districts first' : null), *run() {
    say('Dee', 'Silas Crane runs the Golden Hand from the corner villa on Crest Hill. White hat, white tie.'); say('Dee', 'There’s one chair at the top of this town. Go and sit in it.');
    const v = PLACES.villa, g = guards(3, v, 7, ['smg', 'pistol', 'shotgun', 'pistol']), b = addGang(3, v.x + 2, v.z, 'smg', { boss: true, mission: true }); b.name = 'Silas Crane';
    yield* until('Go to Crane’s villa on Crest Hill', () => dist(pos().x, pos().z, v.x, v.z) < 30 || g.some(q => q.hostile), { goal: () => v }); [...g, b].forEach(q => (q.hostile = true)); say('Crane', 'Dee’s errand boy. Somebody show him the garden.'); let called = false;
    yield* until('Take down Silas Crane', () => { if (!called && b.hp < b.max * 0.5) { called = true; addChaser('gang', 3); addChaser('gang', 3); say('Crane', 'Where is everyone?!'); } return b.dead; }, { goal: () => b });
    G.save.won = true; crime(80); say('Dee', 'It’s done? Then good evening, boss.'); yield* until('Lose the police', () => wanted() === 0); say('Dee', 'Funny thing, though. The city’s only half of the bay.');
  } },
  { name: 'The long way down', who: 'Oskar', at: oskar, pay: 5000, respect: 120, *run() {
    say('Oskar', 'The Ridge Runners listen to every police radio in the bay from that mast on Redwood Ridge.'); say('Oskar', 'I’d like their receiver. The road up has opinions about brakes.'); giveWeapon('rifle', 120); const h = DISTRICTS[9].hq, top = { x: h.x + 4, z: h.z };
    const g = guards(4, h, 7, ['rifle', 'shotgun', 'smg', 'revolver']); yield* until('Drive up to the radio mast on Redwood Ridge', () => dist(pos().x, pos().z, h.x, h.z) < 34 || g.some(q => q.hostile), { goal: () => h }); g.forEach(q => (q.hostile = true)); yield* until('Clear the Ridge Runners off the summit', allDown(g), { goal: nearest(g) });
    yield* goTo(top, 'Take the receiver', { label: 'Receiver' }); say('Oskar', 'Lovely. They have more friends at the bottom, by the way. And a few on the way.'); let t = 0, n = 0; const clock = { t: 240 };
    yield* goTo(PLACES.chop, 'Get the receiver to Oskar’s garage', { r: 4, label: 'Garage', clock, fail: () => { t += 1 / 60; if (t > 7 && n < 6) { t = 0; if (addChaser('gang', 4)) n++; } return null; } }); say('Oskar', 'Listen to that. They’re all talking about you.');
  } },
  { name: 'Cargo hold', who: 'Dee Marrow', at: dee, pay: 9000, respect: 160, *run() {
    say('Dee', 'A truck at Kestrel Airfield is being loaded with somebody else’s retirement.'); say('Dee', 'Take the truck. It handles like a church, so plan ahead.'); const v = missionCar(addCar('truck', 700, -440, 0, GANGS[5].coat)); v.locked = true; v.hp = 520; const dead = () => v.wreck && 'The truck burned with the cargo', s = { x: 700, z: -446 }, g = guards(5, s, 8, ['rifle', 'smg', 'shotgun']);
    yield* until('Go to the hangars at Kestrel Airfield', () => dist(pos().x, pos().z, s.x, s.z) < 45 || g.some(q => q.hostile), { goal: () => s, fail: dead }); g.forEach(q => (q.hostile = true)); yield* until('Clear the loading crew', allDown(g), { goal: nearest(g), fail: dead }); v.locked = false; giveWeapon('launcher', 3); ui.toast('There was a rocket launcher in the crates');
    yield* until('Get in the truck', () => G.player.car === v, { goal: () => v, fail: dead }); crime(160); const drop = spot(7, 5, 's'); say('Dee', 'Take the freeway. Everyone gets out of the way of a truck eventually.');
    yield* goTo(drop, 'Bring the truck over the bay to the Docks', { r: 5, label: 'Warehouse', when: () => G.player.car === v, goal: () => (G.player.car === v ? drop : v), fail: dead }); v.locked = true; yield* until('Lose the police', () => wanted() === 0); say('Dee', 'Eleven crates of watches. I now own time.');
  } },
  { name: 'High ground', who: 'Dee Marrow', at: dee, pay: 12000, respect: 220, *run() {
    say('Dee', 'The Perla Saints’ banker takes his coffee in the plaza on Isla Perla. Never alone, never for long.'); say('Dee', 'I’ve sent you something for the distance. Hold your breath, not your nerve.'); giveWeapon('sniper', 16); const pl = DISTRICTS[6].hq;
    const b = addGang(5, pl.x + 3, pl.z + 4, 'revolver', { mission: true }), g = guards(5, pl, 6, ['rifle', 'smg']); b.name = 'The Banker'; b.hp = b.max = 150; b.drop = 1500; Object.assign(b.look, { fit: 'suit', hatS: 'fedora', coat: 0xfff3dc, legs: 0xfff3dc, accent: 0xfff3dc, under: 0x27549c }); yield* until('Cross the causeway to Isla Perla', () => dist(pos().x, pos().z, pl.x, pl.z) < 95, { goal: () => pl }); say('Dee', 'White suit, white hat. Get a clear line on him, then hold the fire button to use the scope.');
    yield* until('Take out the banker in the white suit', () => b.dead, { goal: () => b }); [...g].forEach(q => (q.hostile = true)); crime(160); addChaser('gang', 5); addChaser('gang', 5); say('Dee', 'That’s that. The whole bay, and nobody left to argue with.'); yield* until('Lose the police', () => wanted() === 0); yield* goTo(PLACES.home, 'Go home', { label: 'Safehouse' }); addRespect(100);
  } },
];

/* ---------------------------------------------------------------- side jobs */

const DROPS = [{ x: 208, z: -452 }, { x: -330, z: 262 }, spot(0, 7, 's'), spot(5, 4, 'n'), spot(3, 7, 'e'), spot(1, 3, 'w'), spot(4, 4, 'e'), spot(6, 5, 'w'), spot(2, 2, 's'), spot(5, 1, 'e'), spot(8, 4, 's')];
let runs = 0;
/** One lap of the elevated freeway: up any ramp, once round, both bridges. */
const RING = edges.filter(e => e.kind === 'freeway').slice(0, 6).map(e => along(e, e.len / 2)).map(p => ({ x: p.x, y: p.y, z: p.z }));
function* ringRun(): Job {
  if (!G.player.car) throw new Fail('Bring a car to race'); say('Marshal', 'One lap of the Bayfront Freeway. The clock starts at the first gate.'); let t = 0, go = false; const near = (g: { x: number; z: number }) => dist(pos().x, pos().z, g.x, g.z) < 14 && pos().y > 8; let first = 0, bd = 1e9; RING.forEach((g, i) => { const d = dist(pos().x, pos().z, g.x, g.z); if (d < bd) { bd = d; first = i; } });
  for (let i = 0; i <= RING.length; i++) { const g = RING[(first + i) % RING.length], u = until(i ? `Gate ${i} of ${RING.length}` : 'Get onto the freeway', () => near(g), { goal: () => g, fail: () => !G.player.car && 'You left your car' }); let s = u.next(); while (!s.done) { const dt = yield; if (go) { t += dt; ui.timer(t); } s = u.next(dt); } go = true; sfx.tap(); }
  ui.timer(null); ui.toast(`Lap time ${t.toFixed(1)} s`); addCash(t < 105 ? 1200 : 500);
}
function* courier(): Job {
  const l = [...DROPS].sort(() => Math.random() - 0.5).slice(0, 3); let from = pos() as { x: number; z: number }; const clock = { t: 20 }; for (const d of l) { clock.t += dist(from.x, from.z, d.x, d.z) / 8 + 14; from = d; }
  say('Courier desk', 'Three parcels. Don’t shake them, don’t open them.'); for (let i = 0; i < 3; i++) { yield* goTo(l[i], `Deliver the parcel (${i + 1} of 3)`, { clock, r: 3, label: 'Drop-off' }); addCash(50); } ui.timer(null); runs++; addCash(60 + Math.floor(clock.t) * 3);
}
const LAP = [[5, 8], [8, 8], [8, 6], [8, 4], [6, 4], [3, 4], [3, 3], [1, 4], [1, 7], [5, 7]].map(([i, j]) => nodes[gid(i, j)]);
function* race(): Job {
  if (!G.player.car) throw new Fail('Bring a car to race'); say('Marshal', 'Ten gates around the city. Beat 1:40 and I pay double.'); let t = 0;
  for (let i = 0; i < LAP.length; i++) { const g = goTo(LAP[i], `Gate ${i + 1} of ${LAP.length}`, { r: 8, label: `Gate ${i + 1}`, fail: () => { if (!G.player.car) return 'You left your car'; return null; } }); let s = g.next(); while (!s.done) { const dt = yield; t += dt; ui.timer(t); s = g.next(dt); } }
  ui.timer(null); const b = G.save.bestRace; if (!b || t < b) { G.save.bestRace = t; ui.toast(`New best: ${t.toFixed(1)} s`); } else ui.toast(`${t.toFixed(1)} s, best is ${b.toFixed(1)} s`); addCash(t < 100 ? 500 : 250);
}

/* ---------------------------------------------------------------- runner */

let job: { gen: Job; name: string; pay: number; respect: number; story: boolean; clear: boolean } | null = null;
function start(gen: Job, name: string, pay: number, respect: number, story: boolean) { if (job) return; if (G.war) { ui.toast('Finish the turf fight first'); return; } ui.hush(); job = { gen, name, pay, respect, story, clear: false }; G.mission = true; ui.banner(name, story ? 'Story job' : 'Side job'); }
function tidy() { job = null; G.mission = false; G.goal = null; ui.objective(''); ui.timer(null); for (const m of temp.splice(0)) removeMarker(m); for (const q of G.people) if (q.mission) { q.mission = false; q.hold = false; if (q.side === 'gang') q.hostile = false; } for (const c of G.cars) if (c.mission) { c.mission = false; if (c.role === 'flee') c.role = 'traffic'; } }
export function abandon() { tidy(); ui.hush(); }
export const inJob = () => !!job;
export function updateMissions(dt: number) {
  if (!job) return; if (G.mode === 'down') { const n = job.name; tidy(); ui.hush(); setTimeout(() => ui.toast(`“${n}” failed. Go back to try again`), 3600); return; }
  try {
    const r = job.gen.next(dt); if (!r.done) return; const j = job; tidy(); if (j.pay) addCash(j.pay); addRespect(j.respect); sfx.win(); ui.banner('Job done', j.pay ? `${j.name}: ${money(j.pay)}` : j.name, 3.6);
    if (j.story) { G.save.story++; if (G.save.story === MISSIONS.length) setTimeout(() => ui.banner('Vesper Bay is yours', 'Keep the corners you have, take the ones you don’t', 6), 3800); } writeSave();
  } catch (e) { if (!(e instanceof Fail)) throw e; tidy(); ui.hush(); sfx.fail(); ui.banner('Job failed', e.message); }
}

/* ---------------------------------------------------------------- shops and standing markers */

const free = () => !job && G.mode !== 'down';
function gunShop() {
  ui.openMenu('Pawn & Arms', 'No returns. No questions either.', () => {
    const s = G.save; const rows: ui.Row[] = WEAPON_ORDER.filter(w => w !== 'fists').map(w => { const d = WEAPONS[w], has = s.guns[w] !== undefined; return has && d.melee ? { label: d.name, tag: 'Owned', off: true, go: () => {} } : has ? { label: `${d.name} ammo`, note: `${d.pack} more, you have ${s.guns[w]}`, price: d.ammoPrice, go: () => giveWeapon(w, d.pack, false) } : { label: d.name, note: d.note, price: d.price, go: () => giveWeapon(w, d.melee ? 1 : d.pack) }; });
    rows.push({ label: 'Armour vest', note: s.armor >= 99 ? 'You’re wearing one' : 'Soaks up most of a hit', price: 200, off: s.armor >= 99, go: () => (s.armor = 100) }); return rows;
  });
}
/** Every tap moves one feature on to its next option; the figure on screen updates as you go. */
function wardrobe() {
  const p = G.player, L = p.look, next = <T,>(l: readonly T[], v: T) => l[(l.indexOf(v) + 1) % l.length], cap = (s: string) => s[0].toUpperCase() + s.slice(1), save = () => { G.save.look = { ...L }; };
  const C: [string, number][] = [['Coral', 0xd94a30], ['Teal', 0x2f8f8f], ['Mustard', 0xf0b23a], ['Cream', 0xf2e6cf], ['Black', 0x26232c], ['Navy', 0x2f3f66], ['Plum', 0x7a3a5e], ['Olive', 0x6b7a4a], ['White', 0xffffff], ['Tan', 0xb98a58]], name = (v: number) => C.find(c => c[1] === v)?.[0] ?? 'Classic', col = (v: number) => next(C.map(c => c[1]), v), BUILD = ['Athletic', 'Slim', 'Heavyset'], FIT = { jacket: 'Open jacket', suit: 'Suit and tie', hoodie: 'Hoodie', tee: 'T-shirt', shirt: 'Shirt', tank: 'Vest', dress: 'Dress' } as const, HAIR = { crop: 'Short', swept: 'Swept', long: 'Long', tail: 'Ponytail', bob: 'Bob', afro: 'Afro', buzz: 'Buzz cut', bald: 'Shaved' } as const, nth = (l: number[], v: number) => `${l.indexOf(v) + 1 || 1} of ${l.length}`;
  const home = PLACES.home; p.x = home.x + 6; p.z = home.z + 0.6; p.y = floorY(p.x, p.z); const row = (label: string, tag: string, go: () => void): ui.Row => ({ label, tag, go: () => { go(); save(); } });
  ui.openMenu('Your look', 'Tap to change. It’s free, you own the mirror.', () => [
    row('Build', BUILD[L.build], () => { L.build = ((L.build + 1) % 3) as 0 | 1 | 2; if (L.fit === 'dress' && L.build !== 1) L.fit = 'jacket'; }), row('Clothes', FIT[L.fit as keyof typeof FIT] ?? '', () => { const l = (Object.keys(FIT) as (keyof typeof FIT)[]).filter(f => f !== 'dress' || L.build === 1); L.fit = next(l, L.fit as keyof typeof FIT); }), row('Main colour', name(L.coat), () => { L.coat = col(L.coat); if (L.fit === 'suit') L.legs = L.coat; }),
    ...(L.fit === 'jacket' || L.fit === 'suit' ? [row('Shirt', name(L.under), () => { L.under = col(L.under); })] : []), ...(L.fit === 'dress' ? [] : [row('Trousers', name(L.legs), () => { L.legs = col(L.legs); })]), row('Shoes', name(L.shoes), () => { L.shoes = col(L.shoes); }),
    row('Hair', HAIR[L.hairS], () => { L.hairS = next(Object.keys(HAIR) as (keyof typeof HAIR)[], L.hairS); }), row('Hair colour', nth(HAIRS, L.hair), () => { L.hair = next(HAIRS, L.hair); }), row('Skin', nth(SKINS, L.skin), () => { L.skin = next(SKINS, L.skin); }), row('Facial hair', L.beard ? cap(L.beard) : 'None', () => { L.beard = next([null, 'stubble', 'beard', 'moustache'] as const, L.beard); }), row('Hat', L.hatS ? cap(L.hatS) : 'None', () => { L.hatS = next([null, 'cap', 'beanie', 'fedora'] as const, L.hatS); }), row('Accent', name(L.accent), () => { L.accent = col(L.accent); }),
  ]); G.mirror = true; document.getElementById('sheet')!.classList.add('clear'); document.body.classList.add('mirror');
}
const HIRE = 400;
function home() {
  ui.openMenu('Safehouse', 'The bed is terrible. The door is excellent.', () => { const n = G.people.filter(q => q.crew && !q.dead).length; return [
    { label: 'Rest', note: 'Full health, wake at sunset', go: () => { G.player.hp = 100; env.t = 0; ui.toast('Rested and saved'); }, off: wanted() > 0, keep: false }, { label: 'Lie low until dark', note: 'Full health, wake at night', go: () => { G.player.hp = 100; env.t = 0.4; ui.toast('Rested and saved'); }, off: wanted() > 0, keep: false },
    { label: 'Change your look', note: 'Clothes, hair, build and colours', go: () => wardrobe() },
    { label: 'Hire a crew member', note: `${n} of 3 with you. They follow, ride along and fight`, price: HIRE, off: n >= 3 || G.save.story < 3, tag: G.save.story < 3 ? 'After job 3' : undefined, go: () => { addCrew(); } } ]; });
}
function spray() {
  const c = G.player.car; if (!c) { ui.toast('Drive a car in'); return; }
  ui.openMenu('Spray & Go', 'New colour, new you.', () => [{ label: 'Respray and repair', note: G.seen && wanted() ? 'Not while the police can see you' : wanted() ? 'Also clears your wanted level' : 'Fixes all damage', price: 120, off: G.seen && wanted() > 0, go: () => { c.hp = c.def.hp; c.fire = 0; c.paint = [0xe8553a, 0x2f8f8f, 0xf0b23a, 0x7b3b4e, 0xe6dfd0, 0x4c6f8c][Math.floor(rnd(6))]; G.heat = 0; ui.toast('Good as new'); }, keep: false }]);
}
let chopAt = -99;
function chop() {
  const c = G.player.car; if (!c || c.mission) { ui.toast('Bring Oskar a car to sell'); return; } if (wanted()) { ui.toast('Not with the police behind you'); return; } if (G.time - chopAt < 45) { ui.toast('Oskar’s still busy with the last one'); return; }
  const v = Math.max(40, Math.floor((c.type === 'police' ? 700 : c.def.value) * (0.4 + (0.6 * c.hp) / c.def.hp))); ui.openMenu('Cut-Price Chop', 'Oskar walks around the car twice and says nothing.', () => [{ label: `Sell the ${c.def.name}`, note: `Condition ${Math.round((c.hp / c.def.hp) * 100)}%`, tag: `+${money(v)}`, keep: false, go: () => { G.player.car = null; c.driver = null; c.gone = true; for (const q of G.people) if (q.car === c) { q.car = null; q.z += 1.5; } G.player.x = PLACES.chop.x; G.player.z = PLACES.chop.z; G.player.y = floorY(PLACES.chop.x, PLACES.chop.z); addCash(v); addRespect(5); chopAt = G.time; } }]);
}
function diner() { ui.openMenu('Dee’s Diner', 'Open all night, for obvious reasons.', () => [{ label: 'Coffee and pie', note: 'Full health', price: 12, off: G.player.hp >= 100, go: () => (G.player.hp = 100) }]); }

export function initMarkers() {
  const at = (s: { x: number; z: number }, label: string, verb: string, color: number, glyph: string, act: () => void, show: () => boolean = free, r = 1.8, big = false) => addMarker({ x: s.x, z: s.z, r, label, verb, color, glyph, act, show, big });
  MISSIONS.forEach((m, i) => at(m.at, `${m.who}: ${m.name}`, 'Take the job', 0xff5a3c, '!', () => { const n = m.need?.(); if (n) { ui.toast(n); say(m.who.split(' ')[0], 'Not yet. Get some more of the bay behind you first.'); } else start(m.run(), m.name, m.pay, m.respect, true); }, () => free() && G.save.story === i, 1.8, true));
  at(PLACES.home, 'Safehouse', 'Go in', 0x7fd6c2, 'S', home); at(PLACES.diner, 'Dee’s Diner', 'Eat', 0xffa6b8, 'D', diner); at(PLACES.guns, 'Pawn & Arms', 'Shop', 0xf7c948, 'G', gunShop, () => true); at(PLACES.guns2, 'Pawn & Arms', 'Shop', 0xf7c948, 'G', gunShop, () => true);
  at(PLACES.guns3, 'Pawn & Arms', 'Shop', 0xf7c948, 'G', gunShop, () => true); at(PLACES.spray3, 'Spray & Go', 'Respray', 0x8fc7ff, 'P', spray, () => true, 3.4);
  at({ x: nodes[gid(6, 1)].x - 13, z: nodes[gid(6, 1)].z + 26 }, 'Freeway lap', 'Race', 0xc9f27b, 'F', () => start(ringRun(), 'Freeway lap', 0, 20, false), free, 3.4);
  at(PLACES.spray, 'Spray & Go', 'Respray', 0x8fc7ff, 'P', spray, () => true, 3.4); at(PLACES.spray2, 'Spray & Go', 'Respray', 0x8fc7ff, 'P', spray, () => true, 3.4); at(PLACES.chop, 'Cut-Price Chop', 'Sell car', 0xd9b48f, 'C', chop, free, 3.4);
  at(PLACES.courier, 'Courier run', 'Start', 0xc9f27b, 'J', () => start(courier(), 'Courier run', 0, 8 + Math.min(runs, 6), false));
  at(PLACES.race, 'Bay sprint', 'Race', 0xc9f27b, 'R', () => start(race(), 'Bay sprint', 0, 15, false), free, 3.4);
  DISTRICTS.forEach((d, i) => at(d.hq, `${d.name} corner`, 'Take over', 0xd58bff, 'T', () => startWar(i), () => free() && !G.war && G.save.story >= 3 && G.save.turf[i] !== 0, 2.6));
}
