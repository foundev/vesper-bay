// What you can do inside: rob the shops, train, gamble, eat, burgle, and crack the bank.
import { PLACES, TILLS } from './config';
import { sfx } from './audio';
import { G, addCash, addMarker, addPerson, addRespect, bondLevel, crime, maxHp, other, wanted } from './game';
import { burst } from './gfx';
import { Fail, say, start, temp, timing, until, wait, type Job } from './jobs';
import { clamp, dist, lerp, money, pick, rnd } from './math';
import { Person, gangLook } from './people';
import { post } from './phone';
import { addRoom, alarmed, along, holdingGun, indoors, raid, riot, room, rooms, swing, work, type Room } from './rooms';
import { diner, free, gunShop, hire, rest, wardrobe } from './shops';
import * as ui from './ui';

const me = () => G.player, near = (r: Room, x: number, z: number) => { const o = r.world(x, z); return dist(me().x, me().z, o.x, o.z); };
/** Leads you to a door and waits until you've gone through it. */
export function* byDoor(r: Room, text: string, enter: (r: Room) => void): Job { const m = addMarker({ x: r.at.x, z: r.at.z, r: 1.8, label: r.name, verb: 'Go in', color: 0xfff3dc, glyph: '', show: () => !G.room, act: () => enter(r) }); temp.push(m); yield* until(text, () => indoors(r), { goal: () => (G.room ? null : r.at) }); }

/* ------------------------------------------------------------------ shops, and robbing them */

interface Shop { till: boolean; door: boolean; safe: number; took: boolean; back: number; want: '' | 'till' | 'door' | 'safe' | 'stash'; on: boolean }
const shops: Shop[] = TILLS.map(() => ({ till: false, door: false, safe: 0, took: false, back: 0, want: '', on: false }));
const PLEA = ['It’s not even my shop!', 'Okay. Okay. Slowly. I’m being slow.', 'Third time this month. Do you people have a rota?', 'Take it. Take the mints too.'];
function restock(r: Room, s: Shop) { Object.assign(s, { till: false, door: false, safe: 0, took: false, want: '' }); swing(r, 'door', 0); r.part.safe.rotation.y = 0; r.part.stash.visible = true; r.part.drawer.position.z = 6.62; }
function ask(r: Room, s: Shop, i: number, what: Shop['want']) { if (s.on) { s.want = what; return; } if (free()) start(rob(r, s, i, what), holdingGun() ? 'Hold-up' : 'Hands in the till', { respect: 8, key: `Till ${i}`, kind: holdingGun() ? r.name : 'With no gun out, they won’t wait long' }); }
function* rob(r: Room, s: Shop, i: number, first: Shop['want']): Job {
  s.on = true; s.want = first; const clerk = r.who('Clerk'), gun = holdingGun(), fast = bondLevel() >= 3 && G.partner ? 2 : G.partner ? 1.35 : 1; let t = 0, rang = false, noise = 0, took = 0;
  const ring = (line: string) => { rang = true; crime(80); alarmed(17); if (clerk && !clerk.dead) say('Clerk', line); else say(G.partner ? other() : 'Alarm', G.partner ? 'That’s the alarm. We should be somewhere else.' : 'Somebody outside has called it in.'); post('VesperAlerts', `Alarm at ${r.name}. Shoppers advised to shop elsewhere.`); };
  if (clerk && !clerk.dead) { if (gun) { clerk.act = 'hands'; say('Clerk', pick(PLEA)); riot(r, false); me().aim = 1.2; me().h = Math.atan2(clerk.x - me().x, clerk.z - me().z); } else say('Clerk', 'Hey! Staff only back here!'); }
  const side = (dt: number) => { t += dt; G.unseen = 0; if (!clerk || clerk.dead) { if (clerk) clerk.act = ''; if (!rang && t + noise * 5 > 26) ring(''); } else if (!rang && t + noise * 5 > (gun ? 19 : 5)) ring(gun ? 'I pressed the button. I’m sorry. It’s policy.' : 'I’m calling the police! I’m actually doing it!'); if (clerk && !clerk.dead && gun) clerk.h = Math.atan2(me().x - clerk.x, me().z - clerk.z); };
  try {
    while (G.room === r) {
      const w = s.want; s.want = '';
      if (w === 'till') { let n = 0; const ok = yield* along(work('Emptying the till', 2.4 / fast, k => { r.part.drawer.position.z = 6.62 + Math.min(0.3, k * 2); if (k * 4 > n + 1) { n++; const v = Math.round(rnd(45, 85) * (1 + i * 0.04)); took += v; addCash(v); } }), side); if (ok || n > 2) s.till = true; }
      else if (w === 'door') { let n = 0; const ok = yield* along(work('Forcing the door', 2.4, k => { me().h = 0; if (k * 3 > n) { n++; me().swing = 1; sfx.punch(); G.shake = 0.25; const o = r.world(3.6, 8.8); burst(o.x, r.y + 1.1, o.z, 0x8a5a3a, 6, 3, 0.05, 0.4); } }), side); if (ok) { s.door = true; swing(r, 'door', -1.9); sfx.crash(9); noise++; } }
      else if (w === 'safe') { yield* along(pry(r, s, () => noise++), side); }
      else if (w === 'stash') { let n = 0; const ok = yield* along(work('Bagging the money', 2.6 / fast, k => { if (k * 5 > n + 1) { n++; const v = Math.round(rnd(150, 270) * (1 + i * 0.05)); took += v; addCash(v); } }), side); if (ok || n > 3) { s.took = true; r.part.stash.visible = false; } }
      const todo = !s.till ? 'Empty the till, behind the counter' : !s.door ? 'There’s a back room. Force the door, or leave' : s.safe < 4 ? 'Force the safe open' : !s.took ? 'Take the money from the safe' : 'Get out'; ui.objective(rang ? `${todo}. Alarm’s ringing` : todo); const spot = !s.till ? r.world(-0.2, 7.5) : !s.door ? r.world(3.6, 8.2) : !s.took ? r.world(-3.4, 11.8) : r.at; G.goal = spot; side(yield);
    }
  } finally { s.on = false; s.want = ''; if (clerk && !clerk.dead) clerk.act = ''; }
  G.goal = null; if (!took) { if (rang) crime(10); throw new Fail(''); } s.back = G.time + 300; if (!rang) crime(45); post('VesperAlerts', `Hold-up at ${r.name}. ${G.partner ? 'Two people, one of them polite' : 'One person, in a hurry'}. ${money(took)} missing.`); yield* until('Lose the police', () => wanted() === 0);
}
/** Four good heaves on a crowbar. Every bad one is heard. */
function* pry(r: Room, s: { safe: number }, slip: () => void, z = 12.33): Job {
  me().h = 0; while (s.safe < 4) { const g = timing(['Set the bar', 'Heave', 'Again', 'Put your back in it'][s.safe], 2.2 + s.safe * 0.45, 0.3 - s.safe * 0.03); let q = -1; while (q < 0) { const dt = yield, n = g.next(dt); if (n.done) q = n.value; else if (G.hurtT < 0.3 || !G.room) { ui.meter('', 0, 0, 0); return; } }
    me().swing = 0.8; const o = r.world(r.part.safe.position.x + 0.5, z); if (q) { s.safe++; sfx.crash(7); G.shake = 0.2; burst(o.x, r.y + 0.8, o.z, 0xffdf90, 7, 4, 0.04, 0.4); let k = 0; const a = r.part.safe.rotation.y, b = s.safe < 4 ? s.safe * 0.05 : 2; while (k < 1) { k = Math.min(1, k + (yield) * (s.safe < 4 ? 6 : 2.2)); r.part.safe.rotation.y = lerp(a, b, k); } if (s.safe === 4) { sfx.win(); ui.toast('It’s open'); } } else { sfx.deny(); slip(); ui.toast('It slipped. Somebody heard that'); yield* wait(0.5); } }
}
function shopRoom(r: Room, i: number) {
  const s = shops[i], ready = () => G.time > s.back, can = () => (s.on || free()) && ready();
  r.onEnter = () => { if (ready() && (s.till || s.door || s.safe)) restock(r, s); if (!ready()) say('Clerk', 'You! There’s nothing left. You took it. I counted.'); };
  r.spot({ x: -2.1, z: 5.75, label: 'Counter', verb: 'Buy something', show: () => !s.on && free() && !!r.who('Clerk') && !r.who('Clerk')!.dead, act: () => ui.openMenu(r.name, 'Everything’s fresh. Define fresh.', () => [{ label: 'Something to eat', note: '30 health back', price: 8, off: me().hp >= maxHp(), go: () => { me().hp = Math.min(maxHp(), me().hp + 30); } }, { label: 'First-aid kit', note: 'Full health', price: 45, off: me().hp >= maxHp(), go: () => { me().hp = maxHp(); } }]) });
  r.spot({ x: -0.2, z: 7.5, label: 'Till', verb: 'Empty the till', r: 0.6, show: () => can() && !s.till, act: () => ask(r, s, i, 'till') });
  r.spot({ x: 3.6, z: 8.2, label: 'Back room', verb: 'Force the door', show: () => can() && !s.door, act: () => ask(r, s, i, 'door') });
  r.spot({ x: -3.4, z: 11.8, label: 'Safe', verb: 'Force the safe', show: () => can() && s.door && s.safe < 4, act: () => ask(r, s, i, 'safe') });
  r.spot({ x: -3.4, z: 11.8, label: 'Safe', verb: 'Take the money', show: () => can() && s.safe >= 4 && !s.took, act: () => ask(r, s, i, 'stash') });
}

/* ------------------------------------------------------------------ the gym */

const place = (r: Room, x: number, z: number, h: number) => { const o = r.world(x, z), p = me(); p.x = o.x; p.z = o.z; p.h = h; p.vx = p.vz = 0; };
const fitter = (n: number) => { if (G.save.fit < 50) { G.save.fit = Math.min(50, G.save.fit + n); me().hp = maxHp(); ui.toast(`Fitter. Maximum health is now ${maxHp()}`); } else ui.toast('You’re as fit as you’ll ever be'); };
function* bag(r: Room): Job {
  const p = me(), b = r.part.bag; place(r, 3.4, 3.25, 0); G.freeze = true; let good = 0, sw = 0, sv = 0; const w = p.weapon; p.weapon = 'fists'; say('Coach', pick(['Hands up. Higher. That’s your face you’re protecting.', 'The bag never hits back. Enjoy it.'])); const side = (dt: number) => { sv += (-sw * 26 - sv * 1.6) * dt; sw += sv * dt; b.rotation.x = -sw; p.cool = 0; };
  try { for (let i = 0; i < 8; i++) { ui.objective(`Heavy bag, ${i + 1} of 8`); const q = yield* along(timing(i % 2 ? 'Left' : 'Right', 3 + i * 0.35, 0.3 - i * 0.012), side); p.punch = i % 2 ? -1 : 1; p.swing = 1; yield* along(wait(0.13), side); if (q) { good++; sv += 1.7 + q; sfx.punch(); G.shake = 0.12; } else sfx.whoosh(); yield* along(wait(0.16), side); } yield* along(wait(0.8), side); } finally { p.weapon = w; b.rotation.x = 0; G.freeze = false; }
  if (good >= 6) fitter(4); else ui.toast(`${good} of 8 landed. Come back angrier`);
}
function* lift(r: Room): Job {
  const p = me(), bar = r.part.bar, home = bar.position.clone(); place(r, 4, 8.6, 0); G.freeze = true; p.act = 'press'; p.actK = 0; let good = 0; say('Coach', 'Breathe out on the way up. Breathe in when I say you can.'); const hold = () => { bar.position.set(4, 1.4 + p.actK * 0.72, 8.6 + 0.24 - p.actK * 0.16); };
  try { for (let i = 0; i < 6; i++) { ui.objective(`Rep ${i + 1} of 6`); hold(); const q = yield* along(timing('Push', 2 + i * 0.4, 0.32 - i * 0.028), hold), top = q ? 1 : 0.35; if (q) good++; let k = 0; while (k < 1) { k += (yield) * (q ? 1.7 : 2.4); p.actK = top * clamp(k, 0, 1); hold(); } if (q) sfx.ping(); else sfx.deny(); yield* wait(0.2); while (p.actK > 0) { p.actK = Math.max(0, p.actK - (yield) * 1.8); hold(); } } } finally { bar.position.copy(home); p.act = ''; G.freeze = false; }
  if (good >= 5) fitter(4); else ui.toast(`${good} clean reps of 6`);
}
const RIVALS: [string, number][] = [['Slow Eddie', 0x5b7fa8], ['Marta Knuckles', 0x9a4f6e], ['The Postman', 0xb5302c], ['Big Lyle', 0x4a4650], ['Nobody’s Cousin', 0x7d9a5a]];
/** A real fight, with fists, inside the ropes. */
function* spar(r: Room): Job {
  const p = me(), n = Math.min(RIVALS.length - 1, G.save.done.Bouts ?? 0), [who, coat] = RIVALS[n], o = r.world(-2.9, 10.6), hp0 = p.hp, armor = G.save.armor, w = p.weapon; place(r, -2.9, 8.3, 0); p.weapon = 'fists'; p.hp = maxHp(); G.save.armor = 0;
  const q = addPersonAt(new Person('gang', o.x, o.z, Math.PI, { ...gangLook(coat), fit: 'tank', build: n === 3 ? 2 : who.startsWith('Marta') ? 1 : 0, hairS: who.startsWith('Marta') ? 'tail' : 'crop', hatS: null, beard: null }, 130 + n * 45), r.y); q.name = who; q.gang = -3; q.mission = true; q.weapon = 'fists'; G.freeze = true; say('Coach', `In the far corner: ${who}. Clean fight. Cleanish.`); for (const c of ['3', '2', '1']) { ui.banner(c, '', 0.8); sfx.tap(); yield* wait(0.7); } G.freeze = false; ui.banner('Fight', '', 0.8); q.hostile = true; const floor = q.max * 0.25;
  try { for (;;) { ui.objective(`Knock down ${who}`); G.goal = q; ui.progress(who, clamp((q.hp - floor) / (q.max - floor), 0, 1)); yield; p.weapon = 'fists'; if (q.hp <= floor) break; if (p.hp < maxHp() * 0.2) { throw new Fail('Coach threw in the towel'); } const l = r.local(q); if (Math.abs(l.x + 2.9) > 2.35 || Math.abs(l.z - 9.4) > 2.35) { const c = r.world(-2.9 + clamp(l.x + 2.9, -2.3, 2.3), 9.4 + clamp(l.z - 9.4, -2.3, 2.3)); q.x = c.x; q.z = c.z; } if (near(r, -2.9, 9.4) > 4.6) throw new Fail('You left the ring'); } }
  finally { q.hostile = false; q.down = 3; q.gone = false; setTimeout(() => { q.gone = true; }, 3500); p.weapon = w; p.hp = Math.max(p.hp, hp0); G.save.armor = armor; ui.progress('', 0); G.goal = null; }
  G.save.done.Bouts = (G.save.done.Bouts ?? 0) + 1; addCash(150 + n * 100); addRespect(8); sfx.win(); fitter(5);
}
const addPersonAt = (q: Person, y: number) => { q.y = y; return addPerson(q); };
function gymRoom(r: Room) {
  const go = (g: () => Job, name: string, note: string) => () => start(g(), name, { key: 'Boxing gym', kind: note }); r.onEnter = () => { if (!G.save.done['Boxing gym']) say('Coach', 'Door was open, was it? Bag, bar or ring. Pick one and stop dripping.'); };
  r.spot({ x: 3.4, z: 3.1, label: 'Heavy bag', verb: 'Hit the bag', show: free, act: go(() => bag(r), 'Heavy bag', 'Six good punches makes you fitter') }); r.spot({ x: 4, z: 8.4, label: 'Barbell', verb: 'Lift', show: free, act: go(() => lift(r), 'Overhead press', 'Five clean reps makes you fitter') }); r.spot({ x: 0.9, z: 9.4, label: 'Ring', verb: 'Spar', r: 0.9, show: free, act: go(() => spar(r), 'Sparring', 'Fists only, for cash. They get better') });
}

/* ------------------------------------------------------------------ the casino */

function* cards(): Job {
  const bets = [50, 250, 1000], names = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'Jack', 'Queen', 'King', 'Ace']; let bet = -1, net = 0; for (;;) { bet = -1; let out = false; ui.openMenu('High card', `The house keeps ties. ${net ? `You’re ${net > 0 ? 'up' : 'down'} ${money(Math.abs(net))}` : 'Chips are cash, cash is chips'}`, () => [...bets.map((b, i): ui.Row => ({ label: `Bet ${money(b)}`, off: G.save.cash < b, keep: false, go: () => { bet = i; } })), { label: 'Leave the table', keep: false, go: () => { out = true; } }], true); yield; if (out) return; if (bet < 0) continue; const b = bets[bet], a = Math.floor(rnd(13)), c = Math.floor(rnd(13)), win = a > c; ui.banner(`${names[a]} against ${names[c]}`, win ? `You win ${money(b)}` : 'House wins', 1.7); addCash(win ? b : -b); net += win ? b : -b; if (!win) sfx.deny(); yield* wait(1.8); }
}
function* slots(r: Room): Job {
  if (G.save.cash < 20) throw new Fail('Twenty dollars a pull'); addCash(-20); place(r, 6.55, 5.65, Math.PI / 2); G.freeze = true; const S = ['Cherry', 'Bell', 'Star', 'Seven'], l = [0, 1, 2].map(() => Math.floor(Math.pow(Math.random(), 0.8) * 4)); if (Math.random() < 0.22) l[1] = l[2] = l[0]; for (let i = 0; i < 3; i++) { yield* wait(0.45); sfx.tap(); ui.banner(l.slice(0, i + 1).map(k => S[k]).join(' · '), '', 1.6); } const same = l[0] === l[1] && l[1] === l[2], pair = !same && (l[0] === l[1] || l[1] === l[2]), v = same ? [120, 200, 400, 1500][l[0]] : pair ? 25 : 0; ui.banner(l.map(k => S[k]).join(' · '), v ? `Pays ${money(v)}` : 'Nothing', 1.8); if (v) addCash(v); else sfx.deny(); yield* wait(0.9); G.freeze = false;
}
function casinoRoom(r: Room) { r.onEnter = () => { if (!G.save.done['Casino Orla']) say('Dealer', 'Welcome to the Orla. The exits are clearly marked and rarely used.'); }; r.spot({ x: -3.4, z: 4.6, label: 'High card', verb: 'Sit in', show: () => free() && staffed(r, 'Dealer')(), act: () => start(cards(), 'High card', { key: 'Casino Orla', kind: 'Fifty, two-fifty or a thousand a hand' }) }); r.spot({ x: 6.4, z: 5.65, label: 'Slots', verb: 'Pull ($20)', show: free, act: () => start(slots(r), 'Slots', { key: 'Casino Orla', kind: '' }) }); }

/* ------------------------------------------------------------------ burglary */

const LOOT: [number, number, string][] = [[-3.4, 1.75, 'The hi-fi'], [5.2, 2.6, 'Good silver'], [-5.45, 9.7, 'First editions'], [-1.2, 12.7, 'Travel money'], [1.85, 11.4, 'A jewellery box'], [5.35, 9, 'Coat pockets, all of them']];
let picks: boolean[] = [], reachFor = -1;
export function* burgle(r: Room, enter: (r: Room) => void): Job {
  picks = LOOT.map(() => false); reachFor = -1; if (dist(me().x, me().z, r.at.x, r.at.z) < 5 && !me().car) enter(r); if (!indoors(r)) yield* byDoor(r, 'Slip in by the door', enter); let noise = 0, awake = false, worth = 0; const owner = r.who('Owner'); if (G.partner) say(other(), 'Slowly. Every board in this place has an opinion.');
  const wake = (l: string) => { awake = true; ui.progress('', 0); crime(80); alarmed(18); if (owner && !owner.dead) { owner.fix = null; owner.act = ''; owner.lift = 0; const o = r.world(3.4, 12); owner.x = o.x; owner.z = o.z; owner.act = 'hands'; say('Owner', l); } post('MapleWatch', 'Lights on at number twelve. Somebody call somebody.'); };
  const side = (dt: number) => { G.unseen = 0; if (awake) return; const v = me().speed, close = near(r, 4.6, 12.6) < 5 ? 1.7 : 1; noise = clamp(noise + (v > 3.3 ? 0.5 * close : v > 2.3 ? 0.1 * close : -0.07) * dt, 0, 1); if (holdingGun() && me().aim > 0) noise = 1; if (noise >= 1 || (owner && (owner.dead || owner.hp < owner.max))) wake('Who’s there?! I’ve got a… I’ve got a lamp!'); };
  while (G.room === r) { if (reachFor >= 0) { const i = reachFor, ok = yield* along(work('Quietly, now', 1.5), side); reachFor = -1; if (ok) { picks[i] = true; const v = Math.round(rnd(140, 290) * (1 + r.tone * 0.25)); worth += v; ui.toast(`${LOOT[i][2]}, worth ${money(v)}`); sfx.tap(); if (!awake) noise = Math.min(1, noise + rnd(0.02, 0.12)); } } const left = picks.filter(k => !k).length; ui.objective(awake ? 'They’re awake. Get out' : left ? `Take what you can carry. ${left} things left. Walk, don’t run` : 'That’s everything. Out the way you came in'); if (!awake) ui.progress('Noise', noise); side(yield); }
  ui.progress('', 0); if (!worth) throw new Fail(awake ? 'They woke up, and you left with nothing' : ''); addCash(worth); ui.toast(`Sold it all on for ${money(worth)}`); if (awake) yield* until('Lose the police', () => wanted() === 0);
}
function houseRoom(r: Room) { LOOT.forEach(([x, z, n], i) => r.spot({ x, z, label: n, verb: 'Take it', show: () => !picks[i] && reachFor < 0 && !free(), act: () => { reachFor = i; } })); }

/* ------------------------------------------------------------------ story rooms */

/** The show home's safe, for “Open house”. */
export function* crackShowHome(enter: (r: Room) => void): Job {
  const r = room('show'), s = { safe: 0 }; let miss = 0, go = false; yield* byDoor(r, 'Let yourself into the show home', enter); r.part.safe.rotation.y = 0; const o = r.world(-1.2, 12.4), m = addMarker({ ...o, y: r.y, r: 0.7, label: 'Safe', verb: 'Force the safe', color: 0xfff3dc, glyph: '', show: () => G.room === r && s.safe < 4, act: () => { go = true; } }); temp.push(m);
  yield* until('Find the safe in the study', () => go, { goal: () => o, fail: () => !G.room && 'You left without the plans' }); while (s.safe < 4) { if (!go) { yield; if (!G.room) throw new Fail('You left without the plans'); continue; } go = false; yield* pry(r, s, () => { if (++miss > 3) { crime(80); throw new Fail('The alarm went off'); } }, 13); }
}
/** Forty seconds of drilling with the police coming through the front door. */
export function* bankJob(enter: (r: Room) => void): Job {
  const r = room('bank'); yield* byDoor(r, 'Go in and be polite. Briefly', enter); r.part.vault.rotation.y = 0; swing(r, 'vault', 0); const cash = [0, 1, 2].map(i => r.part['cash' + i]), got = [false, false, false]; cash.forEach(c => (c.visible = true)); let go = false;
  const o = r.world(0, 11.3), m = addMarker({ ...o, y: r.y, r: 0.9, label: 'Vault', verb: 'Set the drill', color: 0xfff3dc, glyph: '', show: () => G.room === r && !go, act: () => { go = true; } }); temp.push(m); yield* until('Set the drill on the vault', () => go, { goal: () => o, fail: () => !G.room && 'You walked out of your own robbery' });
  riot(r, false); r.part.drill.visible = true; say(G.partner ? other() : 'Dee, by radio', 'Everybody stay exactly as frightened as you are. Forty seconds!'); crime(170); alarmed(999); let t = 40, next = 5, k = 0;
  try { while (t > 0) { const dt = yield; t -= dt; G.unseen = 0; alarmed(999); ui.objective('Hold the bank until the vault opens'); ui.progress(`Drilling, ${Math.ceil(t)} s`, 1 - t / 40); G.goal = o; if (!G.room) throw new Fail('You left the vault behind'); if (Math.random() < 0.3) burst(o.x, r.y + 1, o.z + 1, 0xffdf90, 2, 4, 0.03, 0.3); if ((next -= dt) <= 0 && k < 4) { next = 9; k++; raid(r, k > 2 ? 3 : 2, k > 2 ? ['shotgun', 'smg'] : ['pistol']); } } } finally { ui.progress('', 0); }
  r.part.drill.visible = false; swing(r, 'vault', -1.9); sfx.crash(14); G.shake = 0.6; say(G.partner ? other() : 'Dee, by radio', 'It’s open! Take the tables, leave the furniture.');
  while (got.some(g => !g)) { const i = got.findIndex((g, j) => !g && near(r, -3.2 + j * 3.2, 15.6) < 1.6); ui.objective(`Bag the cash. ${got.filter(g => !g).length} tables left`); const n = got.findIndex(g => !g); G.goal = r.world(-3.2 + n * 3.2, 15.6); G.unseen = 0; if (i >= 0) { const ok = yield* work('Bagging the money', 1.4); if (ok) { got[i] = true; cash[i].visible = false; addCash(500); } } else yield; if (!G.room) break; }
  yield* until('Get out of the bank', () => !G.room, { goal: () => r.at }); alarmed(20); yield* until('Lose the police', () => wanted() === 0); yield* until('Take the money to the safehouse', () => dist(me().x, me().z, PLACES.home.x, PLACES.home.z) < 5, { goal: () => PLACES.home });
}

/* ------------------------------------------------------------------ the quiet rooms, and hooking it all up */

/** Tills outside the ten little shops: walk round the counter and help yourself. */
const TILL: Record<string, [number, number, number, number]> = { diner: [3.8, 7.45, 180, 320], guns: [1.9, 6.45, 300, 520], casino: [2.6, 14.05, 900, 1600], bank: [-2.6, 10.45, 800, 1400] };
function* grab(r: Room): Job { const [, , a, b] = TILL[r.kind], d = r.part.drawer, z = d.position.z; riot(r); let n = 0; const ok = yield* work('Emptying the till', 2.6, k => { d.position.z = z + Math.min(0.3, k * 2); if (k * 4 > n + 1) { n++; addCash(Math.round(rnd(a, b) / 4)); } }); if (!n) { d.position.z = z; throw new Fail(''); } if (ok) addCash(Math.round(rnd(a, b) / 4)); r.empty = G.time + 300; crime(30); post('VesperAlerts', `Till emptied at ${r.name}. Staff described the thief as “right there”.`); yield* until('Lose the police', () => wanted() === 0); }
function tillSpot(r: Room) { const t = TILL[r.kind]; if (t) r.spot({ x: t[0], z: t[1], label: 'Till', verb: 'Empty the till', r: 0.6, show: () => free() && G.time > r.empty, act: () => { r.part.drawer.position.z = r.part.till.position.z; start(grab(r), 'Hold-up', { respect: 8, key: `Till ${r.id}`, kind: r.name }); } }); }
const staffed = (r: Room, name: string) => () => { const q = r.who(name); return !r.riot && !!q && !q.dead; };
function quiet(r: Room) {
  if (r.kind === 'guns') { r.onEnter = () => { if (Math.random() < 0.4) say('Broker', pick(['No returns. No questions either.', 'That one’s mine. That one too. The rest have prices.'])); }; r.spot({ x: -0.9, z: 4.8, label: 'Counter', verb: 'Shop', r: 1.2, show: staffed(r, 'Broker'), act: gunShop }); }
  if (r.kind === 'diner') { r.spot({ x: 0.4, z: 5, label: 'Counter', verb: 'Order', r: 1, show: staffed(r, 'Cook'), act: diner }); r.onEnter = () => { if (Math.random() < 0.5) say('Cook', pick(['Sit anywhere that isn’t sticky.', 'Pie’s cherry. It’s always cherry.'])); }; }
  if (r.kind === 'home') { r.spot({ x: 2.4, z: 9, label: 'Bed', verb: 'Sleep', act: rest }); r.spot({ x: 4.1, z: 2.6, label: 'Wardrobe', verb: 'Get changed', act: () => { const o = r.world(2.9, 2.6); wardrobe(o.x, o.z, r.y); } }); r.spot({ x: 0.6, z: 8.2, label: 'Table', verb: 'Hire crew', r: 0.6, act: hire }); }
}
export function initIndoors(villa: { x: number; z: number }, call: { x: number; z: number }, gym: { x: number; z: number; h: number }, casino: { x: number; z: number; h: number }) {
  const h = (o: { x: number; z: number }) => ({ h: 0, ...o }); addRoom('gym', 'gym', 'Boxing gym', gym); addRoom('casino', 'casino', 'Casino Orla', casino); addRoom('villa', 'house', 'Crest Hill villa', h(villa), 1); addRoom('call', 'house', 'Maple Grove house', h(call), 0); addRoom('show', 'house', 'Kestrel show home', h({ x: 352, z: -604 }), 2);
  for (const r of rooms) { tillSpot(r); const i = r.id.startsWith('till') ? +r.id.slice(4) : -1; if (i >= 0) shopRoom(r, i); else if (r.kind === 'gym') gymRoom(r); else if (r.kind === 'casino') casinoRoom(r); else if (r.kind === 'house' && r.id !== 'show') houseRoom(r); else quiet(r); }
}
export const resetIndoors = () => { for (const s of shops) s.back = 0; };
