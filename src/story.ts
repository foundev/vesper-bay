// The story: nineteen jobs in five chapters. Everything here is original to Vesper Bay.
import { DISTRICTS, GANGS, PLACES, spot, type WeaponId } from './config';
import { G, INES, addCar, addCash, addChaser, addCrew, addGang, addPerson, addRespect, crime, giveWeapon, joinPartner, lead, other, pos, setRoute, startWar, wanted } from './game';
import { env, puff } from './gfx';
import { Fail, actor, allDown, away, choose, goTo, guards, hold, missionCar, nearest, say, scene, timing, until, wait, type Job, type XZ } from './jobs';
import { dist, rnd } from './math';
import { Person, civLook, type Look } from './people';
import { edges, field, floorY, gid, nearestLane, node, nodes } from './roads';
import * as ui from './ui';
import { wheel } from './world';

/* ------------------------------------------------------------------ people you meet */

const look = (o: Partial<Look>): Look => ({ build: 0, fit: 'shirt', hairS: 'crop', hatS: null, beard: null, coat: 0xf2e6cf, under: 0xffffff, legs: 0x2c2a33, shoes: 0x2f2626, skin: 0xd9a074, hair: 0x2a1a18, accent: 0x2f2b33, big: 1, ...o });
const dee = { x: PLACES.diner.x, z: PLACES.diner.z + 8 }, oskar = { x: PLACES.chop.x + 9, z: PLACES.chop.z }, tito = { x: -402, z: 453 }, wren = { x: -322, z: -818 }, walt = { x: 214, z: -640 }, home = { x: PLACES.home.x + 9, z: PLACES.home.z }, june = { x: 640, z: -376 };
export interface Cast { name: string; at: XZ; h: number; look: Look; show?: () => boolean }
export const CAST: Cast[] = [
  { name: 'Dee', at: dee, h: Math.PI / 2, look: look({ build: 2, fit: 'dress', hairS: 'bob', coat: 0xc22f2f, skin: 0x7a4a30, hair: 0x9b979a, accent: 0xf4ead8, big: 0.97 }) },
  { name: 'Oskar', at: oskar, h: Math.PI, look: look({ build: 2, fit: 'tank', hairS: 'bald', beard: 'beard', coat: 0x5b7fa8, skin: 0xf2cbaa, hair: 0x9b979a, legs: 0x3d4a63, big: 1.06 }), show: () => G.save.flags.oskar !== 'paid' },
  { name: 'Tito', at: tito, h: 0, look: look({ build: 0, fit: 'tank', hairS: 'long', hatS: 'cap', beard: 'beard', coat: 0xf4ead8, legs: 0xb9a27c, skin: 0x7a4a30, hair: 0x9b979a, accent: 0x27549c }) },
  { name: 'Wren', at: wren, h: 0.6, look: look({ build: 1, fit: 'hoodie', hairS: 'afro', coat: 0x7a3a5e, legs: 0x3d4a63, skin: 0x55331f, shoes: 0xf4ead8, big: 0.95 }) },
  { name: 'Walt', at: walt, h: -Math.PI / 2, look: look({ build: 2, fit: 'suit', hairS: 'crop', beard: 'moustache', coat: 0xc9b894, legs: 0xc9b894, skin: 0xf2cbaa, hair: 0x9b979a, accent: 0x7a3a5e, big: 0.96 }) },
  { name: 'June', at: june, h: 0, look: look({ build: 1, fit: 'jacket', hairS: 'swept', coat: 0xb98a58, legs: 0x6b7a4a, skin: 0xe3ae85, hair: 0xc99a55, big: 1 }) },
];

export interface Mission { name: string; chapter: number; who: string; at: XZ; pay: number; respect: number; need?: () => string | null; intro: () => [string, string][]; run: () => Job }
export const CHAPTERS = ['Arrivals', 'The ledger', 'King of the bay', 'The people upstairs', 'Everything must go'];
const own = (n: number) => () => (G.save.turf.filter(t => t === 0).length < n ? `Hold ${n} districts first` : null);
const T = 'Theo', I = 'Ines', me = () => lead(), you = () => other();
const lose = (after = 'Lose the police') => until(after, () => wanted() === 0);

const WRITTEN: Omit<Mission, 'chapter' | 'intro'>[] = [
  { name: 'Late payers', who: 'Dee Marrow', at: dee, pay: 200, respect: 45, *run() {
    giveWeapon('bat', 1);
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
    giveWeapon('pistol', 48);
    const s = spot(1, 2, 's'), c = missionCar(addCar('sports', s.x, s.z + 4.9, Math.PI / 2, 0xd81e2c)), g = guards(3, s, 2, ['pistol']), dead = () => c.wreck && 'The Falcone is scrap';
    yield* until('Steal the red Falcone GT', () => { if (g.some(q => q.hostile) || (dist(pos().x, pos().z, c.x, c.z) < 7)) g.forEach(q => (q.hostile = true)); return G.player.car === c; }, { goal: () => c, fail: dead });
    say('Oskar', 'Engine sounds healthy. You’ve got two minutes before he reports it.'); const clock = { t: 120 };
    yield* goTo(PLACES.chop, 'Get the Falcone to Oskar’s garage', { r: 4, clock, label: 'Garage', when: () => G.player.car === c, goal: () => (G.player.car === c ? PLACES.chop : c), fail: dead });
    const neat = c.hp > c.def.hp * 0.7; say('Oskar', neat ? 'Not a scratch. There’s extra in it for you.' : 'You drive like you’re late for your own funeral. Still, a Falcone’s a Falcone.'); if (neat) addCash(250); c.locked = true;
  } },
  { name: 'Your name on it', who: 'Dee Marrow', at: dee, pay: 300, respect: 40, *run() {
    const h = DISTRICTS[3].hq; if (G.save.turf[3] !== 0) { yield* until('Go to the Vipers’ corner in Old Market', () => dist(pos().x, pos().z, h.x, h.z) < 16 || !!G.war || G.save.turf[3] === 0, { goal: () => h }); if (!G.war && G.save.turf[3] !== 0) startWar(3); yield* until('Beat every wave and take the corner', () => G.save.turf[3] === 0, { fail: () => !G.war && G.save.turf[3] !== 0 && 'You left the corner to them' }); }
    say('Dee', 'I’m sending you a pair of hands. Try not to break them.'); addCrew(); ui.toast('A crew member joined you');
  } },
  { name: 'The bookkeeper', who: 'Dee Marrow', at: dee, pay: 750, respect: 75, *run() {
    const l = nearestLane((nodes[gid(3, 3)].x + nodes[gid(4, 3)].x) / 2, nodes[gid(3, 3)].z), c = missionCar(addCar('sedan', l.x, l.z, l.h, 0xf2b632)); c.driver = 'ai'; c.role = 'flee'; c.cruise = 0; c.hp = 320; setRoute(c, l);
    yield* until('Drive to the gold sedan Downtown', () => (!!G.player.car && dist(pos().x, pos().z, c.x, c.z) < 45) || c.hp < 320, { goal: () => c }); c.cruise = 17; say('Bookkeeper', 'No no no no no. Not tonight.');
    yield* until('Wreck the bookkeeper’s car', () => c.wreck, { goal: () => c, fail: () => dist(pos().x, pos().z, c.x, c.z) > 300 && 'He got away' }); const at = { x: c.x + 3, z: c.z };
    yield* goTo(at, 'Grab the ledger', { label: 'Ledger' }); crime(80); say('Dee', 'Every bribe in the city, in his own handwriting. Now lose the police and come home.');
    yield* until('Lose the police', () => wanted() === 0); yield* goTo(dee, 'Bring Dee the ledger', { label: 'Dee' }); say('Dee', 'Oh, this is lovely. This is going to ruin so many dinners.');
  } },
  { name: 'Night freight', who: 'Oskar', at: oskar, pay: 1200, respect: 90, *run() {
    if (env.t < 0.3 || env.t > 0.6) env.t = 0.34;
    const s = spot(7, 5, 's'), v = missionCar(addCar('van', s.x + 8, s.z + 5, Math.PI / 2, GANGS[2].coat)); v.locked = true; v.hp = 260; const g = guards(2, s, 5, ['pistol', 'shotgun', 'pistol']), dead = () => v.wreck && 'The van went up with the guns in it';
    yield* until('Clear the crew guarding the van', () => { if (dist(pos().x, pos().z, s.x, s.z) < 18) g.forEach(q => (q.hostile = true)); return allDown(g)(); }, { goal: () => nearest(g)() ?? s, fail: dead }); v.locked = false;
    yield* until('Get in the van', () => G.player.car === v, { goal: () => v, fail: dead }); say('Oskar', 'They’ve noticed. Of course they’ve noticed.'); let t = 0, n = 0;
    yield* goTo(PLACES.chop, 'Drive the van to Oskar’s garage', { r: 4, label: 'Garage', when: () => G.player.car === v, goal: () => (G.player.car === v ? PLACES.chop : v), fail: () => { t += 1 / 60; if (t > 2 && n < 4) { t = -5; const c = addChaser('gang', 2); if (c) { n++; c.mission = true; } } return dead(); } });
    v.locked = true; say('Oskar', 'Beautiful. Help yourself to the top crate.'); giveWeapon('smg', 180); ui.toast('You got an SMG');
  } },
  { name: 'Bay Savings', who: 'Dee Marrow', at: dee, pay: 4000, respect: 160, need: own(2), *run() {
    const b = PLACES.bank;
    yield* goTo(b, 'Go to Bay Savings, Downtown', { label: 'Bank' }); say('Driller', 'Forty seconds. Keep them off me!'); crime(165); const clock = { t: 41 }; let away = 0;
    yield* until('Stay by the doors until the vault opens', () => clock.t <= 1, { clock, goal: () => b, fail: () => { away = dist(pos().x, pos().z, b.x, b.z) > 24 ? away + 1 : 0; return away > 240 && 'You left the driller behind'; } }); ui.timer(null);
    say('Driller', 'It’s open! Go, go, go!'); yield* until('Lose the police', () => wanted() === 0); yield* goTo(PLACES.home, 'Take the money to the safehouse', { label: 'Safehouse' }); say('Dee', 'I counted it twice, for fun.');
  } },
  { name: 'King of the bay', who: 'Dee Marrow', at: dee, pay: 10000, respect: 400, need: own(4), *run() {
    const v = PLACES.villa, g = guards(3, v, 7, ['smg', 'pistol', 'shotgun', 'pistol']), b = addGang(3, v.x + 2, v.z, 'smg', { boss: true, mission: true }); b.name = 'Silas Crane';
    yield* until('Go to Crane’s villa on Crest Hill', () => dist(pos().x, pos().z, v.x, v.z) < 30 || g.some(q => q.hostile), { goal: () => v }); [...g, b].forEach(q => (q.hostile = true)); say('Crane', 'Dee’s errand boy. Somebody show him the garden.'); let called = false;
    yield* until('Take down Silas Crane', () => { if (!called && b.hp < b.max * 0.5) { called = true; addChaser('gang', 3); addChaser('gang', 3); say('Crane', 'Where is everyone?!'); } return b.dead; }, { goal: () => b });
    G.save.won = true; crime(80); say('Dee', 'It’s done? Then good evening, boss.'); yield* until('Lose the police', () => wanted() === 0); say('Dee', 'Funny thing, though. Somebody’s been paying Crane’s rent.');
  } },
  { name: 'The long way down', who: 'Oskar', at: oskar, pay: 5000, respect: 120, *run() {
    giveWeapon('rifle', 120); const h = DISTRICTS[9].hq, top = { x: h.x + 4, z: h.z };
    const g = guards(4, h, 7, ['rifle', 'shotgun', 'smg', 'revolver']); yield* until('Drive up to the radio mast on Redwood Ridge', () => dist(pos().x, pos().z, h.x, h.z) < 34 || g.some(q => q.hostile), { goal: () => h }); g.forEach(q => (q.hostile = true)); yield* until('Clear the Ridge Runners off the summit', allDown(g), { goal: nearest(g) });
    yield* goTo(top, 'Take the receiver', { label: 'Receiver' }); say('Oskar', 'Lovely. They have more friends at the bottom, by the way. And a few on the way.'); let t = 0, n = 0; const clock = { t: 240 };
    yield* goTo(PLACES.chop, 'Get the receiver to Oskar’s garage', { r: 4, label: 'Garage', clock, fail: () => { t += 1 / 60; if (t > 7 && n < 6) { t = 0; if (addChaser('gang', 4)) n++; } return null; } }); say('Oskar', 'Listen to that. They’re all talking about you.');
  } },
  { name: 'Cargo hold', who: 'Dee Marrow', at: dee, pay: 9000, respect: 160, *run() {
    const v = missionCar(addCar('truck', 700, -440, 0, GANGS[5].coat)); v.locked = true; v.hp = 520; const dead = () => v.wreck && 'The truck burned with the cargo', s = { x: 700, z: -446 }, g = guards(5, s, 8, ['rifle', 'smg', 'shotgun']);
    yield* until('Go to the hangars at Kestrel Airfield', () => dist(pos().x, pos().z, s.x, s.z) < 45 || g.some(q => q.hostile), { goal: () => s, fail: dead }); g.forEach(q => (q.hostile = true)); yield* until('Clear the loading crew', allDown(g), { goal: nearest(g), fail: dead }); v.locked = false; giveWeapon('launcher', 3); ui.toast('There was a rocket launcher in the crates');
    yield* until('Get in the truck', () => G.player.car === v, { goal: () => v, fail: dead }); crime(160); const drop = spot(7, 5, 's'); say('Dee', 'Take the freeway. Everyone gets out of the way of a truck eventually.');
    yield* goTo(drop, 'Bring the truck over the bay to the Docks', { r: 5, label: 'Warehouse', when: () => G.player.car === v, goal: () => (G.player.car === v ? drop : v), fail: dead }); v.locked = true; yield* until('Lose the police', () => wanted() === 0); say('Dee', 'Eleven crates of watches. I now own time.');
  } },
  { name: 'High ground', who: 'Dee Marrow', at: dee, pay: 12000, respect: 220, *run() {
    giveWeapon('sniper', 16); const pl = DISTRICTS[6].hq;
    const b = addGang(5, pl.x + 3, pl.z + 4, 'revolver', { mission: true }), g = guards(5, pl, 6, ['rifle', 'smg']); b.name = 'The Banker'; b.hp = b.max = 150; b.drop = 1500; Object.assign(b.look, { fit: 'suit', hatS: 'fedora', coat: 0xfff3dc, legs: 0xfff3dc, accent: 0xfff3dc, under: 0x27549c }); yield* until('Cross the causeway to Isla Perla', () => dist(pos().x, pos().z, pl.x, pl.z) < 95, { goal: () => pl }); say('Dee', 'White suit, white hat. Get a clear line on him, then hold the fire button to use the scope.');
    yield* until('Take out the banker in the white suit', () => b.dead, { goal: () => b }); [...g].forEach(q => (q.hostile = true)); crime(160); addChaser('gang', 5); addChaser('gang', 5); say('Dee', 'That’s her money gone quiet. Now she’ll start to run.'); yield* until('Lose the police', () => wanted() === 0); yield* goTo(PLACES.home, 'Go home', { label: 'Safehouse' }); addRespect(100);
  } },

];
const NEW: Omit<Mission, 'chapter' | 'intro'>[] = [
  { name: 'Room for two', who: 'Dee Marrow', at: dee, pay: 350, respect: 60, *run() {
    const s = { x: 268, z: 652 }, gate = { x: 268, z: 560 }; yield* until('Get a car', () => !!G.player.car); yield* goTo(gate, 'Drive to the pleasure pier', { r: 6, label: 'Pier' });
    const q = addPerson(new Person('player', s.x, s.z, Math.PI, { ...INES }, 400)); q.name = I; q.mission = true; q.home = { x: s.x, z: s.z }; q.weapon = 'pistol'; q.gang = 0; const g = guards(1, { x: 268, z: 622 }, 5, ['pistol', 'bat', 'smg'], true, 7);
    say(I, 'Are you the help? You’re late! And you’re one person!'); yield* until('Get the Vipers off her', allDown(g), { goal: nearest(g), fail: () => q.dead && 'They got to her first' });
    q.hold = true; yield* until('Go to the woman at the end of the pier', () => away(q) < 3.2 && !G.player.car, { goal: () => q, fail: () => q.dead && 'She was the one you came to save' }); yield* scene(q, [[I, 'You shoot like you’re apologising.'], [T, 'You’re welcome. What did you take off them?'], [I, 'Nothing. I asked a question about my brother in the wrong bar.'], [I, 'Can you drive better than you shoot?'], [T, 'We’re about to find out.']]);
    q.gone = true; G.save.met = true; joinPartner(); crime(80); addChaser('gang', 1); yield* until('Get back in a car', () => !!G.player.car); say(I, 'You drive, I’ll shoot. That’s the arrangement.'); yield* lose('Lose the police and the Vipers'); yield* goTo(PLACES.home, 'Take Ines to the safehouse', { label: 'Safehouse' });
    if (!G.player.car) yield* scene(G.partner, [[I, 'You live here? On purpose?'], [T, 'It has a door.'], [I, 'My brother’s name was Mateo Calder. He surveyed land for the city. They say he drowned.'], [I, 'He was a very good swimmer, Theo.']]); ui.toast('You can now switch between Theo and Ines');
  } },
  { name: 'Page forty-one', who: 'Dee Marrow', at: dee, pay: 1100, respect: 85, *run() {
    const l = nearestLane(nodes[gid(4, 0)].x + 22, nodes[gid(4, 0)].z), c = missionCar(addCar('limo', l.x, l.z, l.h, 0x1d1b22)), end = node('m2'); c.locked = true; c.driver = 'ai'; c.role = 'racer'; c.cruise = 0; c.hp = 900; setRoute(c, l); c.gps = field(end.x, end.z);
    yield* until('Find the black limousine Downtown', () => !!G.player.car && away(c) < 60, { goal: () => c }); c.cruise = 14; say(you(), 'That’s it. Not too close. He’s a policeman, he checks his mirrors.'); let hot = 0;
    yield* until('Follow the limousine without being noticed', () => dist(c.x, c.z, end.x, end.z) < 26, { goal: () => c, fail: () => { const d = away(c); hot = d < 15 ? hot + 1 / 60 : Math.max(0, hot - 1 / 120); ui.progress(hot > 0.4 ? 'Too close. Drop back' : '', hot / 4); return hot > 4 ? 'He spotted you' : c.wreck ? 'The limousine is wrecked' : d > 190 ? 'You lost him' : null; } });
    ui.progress('', 0); c.cruise = 0; c.role = 'parked'; c.driver = null; c.throttle = 0; const spotA = { x: c.x + 5, z: c.z }, h = addPerson(new Person('civ', spotA.x, spotA.z, 1.5, look({ fit: 'suit', coat: 0x2f3447, legs: 0x2f3447, hair: 0x9b979a, big: 1.04 }), 200)), v = addPerson(new Person('civ', spotA.x + 1.6, spotA.z, -1.5, look({ build: 1, fit: 'suit', hairS: 'bob', coat: 0xf4ead8, legs: 0xf4ead8, hair: 0xc99a55 }), 200)); for (const q of [h, v]) { q.cast = true; q.mission = true; } h.name = 'Hale'; v.name = 'Locke';
    yield* hold('Get close enough to listen, on foot', 7, () => !G.player.car && away(h) < 24, { goal: () => h, fail: () => (away(h) < 7 ? 'They saw you' : null) }); yield* scene(h, [['Hale', 'The ledger is out there with my initials in it, Vivian.'], ['Locke', 'Then win the election before anyone learns to read.'], ['Hale', 'And the Calder boy? His sister’s asking questions.'], ['Locke', 'People drown, Commissioner. It’s a bay.']], false);
    h.gone = v.gone = true; say(I, 'That’s them. Hale and Locke. That’s who killed him.'); yield* goTo(dee, 'Take it back to Dee', { label: 'Dee' });
  } },
  { name: 'Open house', who: 'Walt Pim', at: walt, pay: 1800, respect: 90, *run() {
    const s = { x: 352, z: -604 }; yield* goTo(s, 'Go to Kestrel’s show home in Maple Grove', { label: 'Show home' }); G.freeze = true; let miss = 0; for (let i = 0; i < 3; i++) { ui.objective(`Crack the safe: number ${i + 1} of 3`); while (!(yield* timing('Feel for the click', 2.1 + i * 0.7, 0.26 - i * 0.04))) { if (++miss > 3) { G.freeze = false; crime(75); throw new Fail('The alarm went off'); } ui.toast(`Too heavy. ${4 - miss} tries left`); } } G.freeze = false;
    say(me(), 'Blueprints. Old Market, levelled. A motorway straight through the diner.'); say(you(), 'Theo. There are headlights outside.'); const g = guards(5, { x: s.x, z: s.z + 26 }, 5, ['smg', 'pistol', 'shotgun'], true); addChaser('gang', 5); yield* until('Fight your way out', allDown(g), { goal: nearest(g) }); yield* goTo(dee, 'Show Dee the plans', { label: 'Dee' });
  } },
  { name: 'The ferryman', who: 'Tito Vale', at: tito, pay: 2400, respect: 110, *run() {
    yield* until('Take Tito’s boat', () => G.player.car?.def.kind === 'boat', { goal: () => ({ x: -397, z: 502 }) }); const b = G.player.car!; b.mission = true; const route: XZ[] = [{ x: -330, z: 610 }, { x: -60, z: 640 }, { x: 250, z: 664 }, { x: 560, z: 636 }, { x: 676, z: 560 }, { x: 672, z: 350 }], bad = () => (b.wreck || b.gone) && 'The boat went down', chase: ReturnType<typeof addCar>[] = [];
    for (let i = 0; i < route.length; i++) { if (i === 1 || i === 3) { say(i === 1 ? 'Tito, on the radio' : you(), i === 1 ? 'Two boats behind you. They are not fishing.' : 'Another one! How do they afford all these boats?'); const n = i === 1 ? 2 : 1; for (let k = 0; k < n; k++) { const c = missionCar(addCar('boat', pos().x - 90 - k * 14, Math.max(pos().z, 600) + 20 + k * 12, Math.PI / 2, GANGS[5].coat)); c.driver = 'ai'; c.role = 'gang'; c.hp = 90; chase.push(c); } } yield* until(i < 5 ? 'Follow the channel to the Docks' : 'Bring the boat in at the Docks', () => away(route[i]) < 24, { goal: () => route[i], fail: bad }); }
    for (const c of chase) c.gone = true; yield* until('Pull up to the quay and step ashore', () => !G.player.car, { goal: () => ({ x: 656, z: 350 }), fail: bad }); say('Tito, on the radio', 'Every crate dry. You are a sailor now. It is not a compliment.');
  } },
  { name: 'Dead air', who: 'Wren', at: wren, pay: 5200, respect: 130, *run() {
    say('Wren', 'Two minutes to read forty-one pages. Keep them off my mast.'); const c = { x: wren.x + 6, z: wren.z + 14 }, all: Person[] = []; let t = 96, next = 0, n = 0; ui.objective('Defend the mast while Wren broadcasts the ledger');
    while (t > 0) { const dt = yield; t -= dt; ui.timer(t); if (away(wren) > 85) throw new Fail('You left Wren alone up there'); if (t < 96 - next && n < 4) { n++; next += 24; for (let k = 0; k < 4 + (n > 2 ? 1 : 0); k++) { const a = rnd(-0.6, 1.8), q = addGang(n % 2 ? 4 : 5, c.x + Math.sin(a) * rnd(34, 46), c.z + Math.cos(a) * rnd(34, 46), (['rifle', 'smg', 'shotgun', 'revolver'] as WeaponId[])[k % 4], { hostile: true, mission: true }); q.home = c; all.push(q); } say('Wren', ['“Page one. Harbour office, eleven thousand, A. Hale.”', '“Page nine. Kestrel Holdings, for the silence of one coroner.”', '“Page thirty. I can’t say this one on air. I’m saying it on air.”', '“Page forty-one. Mateo Calder. He was twenty-six.”'][n - 1]); } G.goal = nearest(all)(); }
    ui.timer(null); yield* until('Finish off whoever’s left', allDown(all), { goal: nearest(all) }); say('Wren', 'That’s the whole bay listening. You should probably leave the mountain.');
  } },
  { name: 'Dog day', who: 'Dee Marrow', at: dee, pay: 7500, respect: 170, *run() {
    const fw = edges.filter(e => e.kind === 'freeway'), e = fw[2], a = e.p[Math.floor(e.p.length / 2)], l = nearestLane(a.x, a.z, a.y), c = missionCar(addCar('truck', l.x, l.z, l.h, 0x27354f, l.y + 0.5)); c.driver = 'ai'; c.role = 'flee'; c.cruise = 0; c.hp = 620; setRoute(c, l); giveWeapon('launcher', 2);
    yield* until('Get up on the freeway and find Rusk’s truck', () => !!G.player.car && away(c) < 70 && pos().y > 7, { goal: () => c }); c.cruise = 17; crime(170); say('Rusk, on the radio', 'All units. It’s the bus-ticket boy and the Calder girl. Nobody bring them in.'); yield* until('Stop Captain Rusk’s truck', () => c.wreck, { goal: () => c, fail: () => away(c) > 420 && 'Rusk got away' });
    const at = { x: c.x + 2, z: c.z }; say(I, 'Evidence boxes. He was going to burn the lot.'); yield* until('Pick up Mateo’s case file', () => away(at) < 6, { goal: () => at }); yield* lose(); yield* goTo(PLACES.home, 'Get the file home', { label: 'Safehouse' }); say(me(), 'There’s a statement in here. Somebody told Hale where Mateo would be that night.'); say(me(), 'It’s signed Oskar.');
  } },
  { name: 'Paid in full', who: 'Oskar', at: oskar, pay: 0, respect: 200, *run() {
    const s = { x: oskar.x - 6, z: oskar.z - 9 }; say(me(), 'He knew we were coming.'); const g = [...guards(3, s, 4, ['smg', 'rifle']), ...guards(5, { x: s.x + 14, z: s.z - 4 }, 4, ['shotgun', 'rifle', 'smg'])]; g.forEach(q => (q.hostile = true)); yield* until('Survive the ambush at the garage', allDown(g), { goal: nearest(g) });
    yield* goTo(oskar, 'Face Oskar', { label: 'Oskar' }); yield* scene(actor('Oskar'), [['Oskar', 'Four years ago I gave them you, Theo. They let me keep the garage.'], ['Oskar', 'Then they asked where the surveyor worked late. I told myself it was only a conversation.'], [I, 'He brought you coffee. He told me about you.'], ['Oskar', 'I know. I know he did.']]);
    const r = yield* choose('Oskar', 'He isn’t running. There’s nowhere he’d go.', [['Let him live with it', 'He keeps the garage and owes you for ever. Better prices on stolen cars'], ['Run him out of town', 'He leaves tonight, and his safe stays. You take $15,000']]);
    if (r) { G.save.flags.oskar = 'paid'; addCash(15000); say('Oskar', 'The garage is yours. The coffee machine sticks. You have to hit it.'); } else { G.save.flags.oskar = 'spared'; say(I, 'You’re going to fix cars for us until you’re ninety. And every morning you’ll make him a coffee.'); }
  } },
  { name: 'Last flight', who: 'June', at: june, pay: 20000, respect: 300, *run() {
    const j = missionCar(addCar('jet', 610, -585, Math.PI / 2)); j.role = 'scripted'; j.driver = 'ai'; j.locked = true; j.hp = 760; giveWeapon('launcher', 3); const g = guards(5, { x: 690, z: -470 }, 8, ['rifle', 'smg', 'lmg', 'shotgun'], false, 16);
    yield* until('Cross the airfield to Locke’s jet', () => away({ x: 690, z: -470 }) < 48 || g.some(q => q.hostile) || j.hp < 760, { goal: () => j }); g.forEach(q => (q.hostile = true)); say('Locke, on the tannoy', 'You two are the most expensive bus ticket this city ever sold.'); let t = 0;
    yield* until('Stop the jet before it takes off', () => { t += 1 / 60; const v = t < 14 ? 0 : Math.min(16, (t - 14) * 0.42); j.x += v / 60; j.vx = 0; if (Math.random() < 0.3 && t > 8) puff(j.x - 9, 3, j.z + rnd(-2, 2), 0xd9cdc4, { vx: -6, vy: 0.4, s: 0.3, grow: 1, max: 0.7 }); return j.wreck; }, { goal: () => j, fail: () => j.x > 1026 && 'Locke is halfway to somewhere without extradition' });
    yield* wait(2); say(I, 'That’s for the coroner. That’s for the tide tables. That’s for Mateo.'); yield* until('Lose the police', () => wanted() === 0); const r = yield* choose('The ledger', 'Hale is still Commissioner until somebody prints this.', [['Give it to Wren', 'She reads it on every frequency. Hale resigns by breakfast. The bay remembers'], ['Sell it back to Hale', '$60,000, and he owes you favours. Wanted levels fade faster from now on']]);
    if (r) { G.save.flags.ledger = 'sold'; addCash(60000); say('Hale, by phone', 'A pleasure. We never met.'); say(you(), 'I didn’t say I agreed. I said I’d live with it.'); } else { G.save.flags.ledger = 'printed'; addRespect(400); say('Wren, on the radio', 'Good morning, Vesper Bay. Are you sitting down?'); }
  } },
  { name: 'Sunset', who: 'Ines', at: home, pay: 0, respect: 100, *run() {
    env.t = 0.09; const w = { x: 268, z: 640 }; yield* goTo(w, 'Go to the pier', { label: 'Ferris wheel' }); if (G.player.car) yield* until('Get out and walk', () => !G.player.car); yield* ride(70, [[you(), 'Do you remember what you had when I met you?'], [me(), 'Forty dollars. Then I bought a coffee.'], [you(), 'Mateo used to say you could see the whole mistake from up here.'], [me(), 'Which one?'], [you(), 'He never said. I think he just liked the view.'], [me(), 'We could leave. Tonight. There’s a boat.'], [you(), 'We could.'], [you(), 'Or we could go round again.']]);
    say(you(), 'Again, then.');
  } },
];
/** Once round on the big wheel, with something to talk about. */
export function* ride(secs: number, lines: [string, string][]): Job {
  let t = 0, k = 0; const p = G.player, slot = 3.1; const seat = () => { const a = -Math.PI / 2 - (t / secs) * Math.PI * 2; wheel.o!.rotation.x = Math.PI / 8 - a; wheel.cabin!.position.set(wheel.x, wheel.y + Math.sin(a) * wheel.r, wheel.z + Math.cos(a) * wheel.r); return { x: wheel.x - 0.45, y: wheel.y + Math.sin(a) * wheel.r - 2.0, z: wheel.z + Math.cos(a) * wheel.r }; }; G.seat = seat; wheel.cabin!.visible = true; try { ui.film(true); ui.objective(''); const q = G.partner;
  while (t < secs) { const dt = yield; t += dt; const s = seat(); if (q) { q.x = s.x + 0.9; q.y = s.y; q.z = s.z; q.vx = q.vz = q.vy = 0; q.h = -Math.PI / 2 * 0; } p.h = 0.15; const u = t / secs; G.cut = { x: s.x + 0.45 + 4.6 * Math.cos(u * 2.6), y: s.y + 2.1, z: s.z + 5.6 - u, tx: s.x + 0.45, ty: s.y + 1.35, tz: s.z, fov: 44 }; if (k < lines.length && t > 2 + k * slot * 2 && !ui.talking()) { G.speaker = lines[k][0]; ui.say(...lines[k++]); } }
  G.cut = null; G.seat = null; G.speaker = ''; ui.film(false); p.x = wheel.x; p.z = wheel.z - 14; p.y = floorY(p.x, p.z); if (q) { q.x = p.x + 1.4; q.z = p.z; q.y = p.y; } } finally { wheel.cabin!.visible = false; }
}

/* ------------------------------------------------------------------ running order, and the scene that opens each job */

const ORDER: [number, string, () => [string, string][]][] = [
  [0, 'Late payers', () => [['Dee', 'You’re the one off the bus. You look like your photograph, only sorrier.'], [T, 'Oskar said you might have work.'], ['Dee', 'Three shops owe me money and have forgotten how telephones work. Go and remind them.'], ['Dee', 'Take the bat. Mostly just let them look at it.']]],
  [0, 'Borrowed wheels', () => [['Oskar', 'Theo! Four years. You got thin. You want a sandwich?'], [T, 'I want a job, Oskar.'], ['Oskar', 'A buyer wants a red Falcone GT. One lives on Crest Hill, with two men who watch it sleep.'], ['Oskar', 'Bring it back pretty.']]],
  [0, 'Room for two', () => [['Dee', 'There’s a woman at the end of the pleasure pier with five Vipers at the other end.'], [T, 'Friend of yours?'], ['Dee', 'She asked for a coffee and tipped twenty. That’s nearly family. Take a car.']]],
  [0, 'Your name on it', () => [['Dee', 'The Vipers sell on my doorstep. I’m tired of looking at them.'], [you(), 'How many?'], ['Dee', 'Fewer, by tonight. Whoever’s left standing on that corner owns it. That’s how every corner in the bay works.']]],
  [1, 'The bookkeeper', () => [['Dee', 'The Golden Hand’s bookkeeper leaves town tonight, with the ledger on his passenger seat.'], [I, 'A ledger with names in it?'], ['Dee', 'With everybody in it, love. Stop the car. Any way you like.']]],
  [1, 'Page forty-one', () => [['Dee', 'I’ve been reading. Page forty-one: “M. Calder, survey. Closed.” And the initials A.H.'], [I, 'Adrian Hale. The police commissioner.'], ['Dee', 'He takes a drive to Maple Grove every week in a car he can’t afford. Go and see who he’s visiting.'], [T, 'And if he sees us?'], ['Dee', 'Then you’ll have met the commissioner. Lots of people want to.']]],
  [1, 'Night freight', () => [['Oskar', 'The Tidewater Boys have a van full of guns at the Docks. By morning it’s gone.'], [you(), 'Gone where?'], ['Oskar', 'I’d rather it was gone to us.']]],
  [1, 'Open house', () => [['Walt', 'I did Vivian Locke’s accounts for eleven years. I have a rash.'], [I, 'What’s she building, Walt?'], ['Walt', 'She buys streets after they’ve gone bad, and she pays people to make them go bad. The plans are in the show home. In a safe.'], ['Walt', 'I’d go myself, but I’d honestly rather not.']]],
  [2, 'Bay Savings', () => [['Dee', 'Crane keeps the Golden Hand’s money at Bay Savings, like respectable people.'], [T, 'You want us to rob a bank.'], ['Dee', 'I want you to stand outside one, loudly, while my man drills.']]],
  [2, 'The ferryman', () => [['Tito', 'You are the two from the radio. Good. You have hands.'], ['Tito', 'My nephew’s cargo goes to the Docks. The Perla Saints say it goes to them.'], [I, 'Did you know Mateo Calder?'], ['Tito', 'He measured my jetty. He said the numbers in the city’s book were a lie. Take the boat. We’ll talk when you’re back.']]],
  [2, 'King of the bay', () => [['Dee', 'Silas Crane runs the Golden Hand from the corner villa on Crest Hill. White hat, white tie.'], [T, 'And after him?'], ['Dee', 'After him there’s a chair. Somebody has to sit in it, and I’ve got a diner to run.']]],
  [3, 'The long way down', () => [['Oskar', 'You think Crane was the top? Crane paid rent.'], [I, 'To Locke.'], ['Oskar', 'The Ridge Runners listen to every police radio from that mast on Redwood Ridge. Bring me the receiver and we’ll hear who she calls.'], ['Oskar', 'The road up has opinions about brakes.']]],
  [3, 'Dead air', () => [['Wren', 'You took my landlords’ receiver. I’ve never been so happy to be robbed.'], [I, 'You’re the one who plays jazz at four in the morning.'], ['Wren', 'Someone has to. You’ve got a ledger, I’ve got a transmitter that reaches the shipping lanes.'], ['Wren', 'They’ll come up here the moment I say the first name. Ready?']]],
  [3, 'Cargo hold', () => [['Dee', 'Locke’s moving money. There’s a truck at Kestrel Airfield being loaded with somebody else’s retirement.'], [T, 'Whose?'], ['Dee', 'Old Market’s. She sold them the pensions, then she sold the pensions. Take the truck. It handles like a church.']]],
  [3, 'Dog day', () => [['Dee', 'Hale has a dog. Captain Rusk. He’s got everything they ever had on Mateo in the back of a truck.'], [I, 'Where?'], ['Dee', 'Going round and round the freeway until the incinerator opens. Men like that can’t sit still.']]],
  [3, 'High ground', () => [['Dee', 'Without Rusk she needs her banker. He takes his coffee in the plaza on Isla Perla. Never alone, never for long.'], [you(), 'Then we don’t get close.'], ['Dee', 'I’ve sent you something for the distance. Hold your breath, not your nerve.']]],
  [4, 'Paid in full', () => [['Oskar', 'You found the statement.'], [I, 'Say his name.'], ['Oskar', 'I didn’t have a choice. They’re outside now, you understand? They’re always outside.']]],
  [4, 'Last flight', () => [['June', 'Locke’s jet is fuelled. No flight plan, eleven suitcases, and she told me to wave.'], [T, 'How long?'], ['June', 'She’s doing her lipstick. Two minutes? I left you something loud in the crates.']]],
  [4, 'Sunset', () => [[you(), 'I’ve been thinking about the pier.'], [me(), 'Last time we were there somebody shot at us.'], [you(), 'Then we’re owed a nice evening. Come on. It’s nearly the good light.']]],
];
export const MISSIONS: Mission[] = ORDER.map(([chapter, name, intro]) => ({ ...[...WRITTEN, ...NEW].find(m => m.name === name)!, chapter, intro }));
export const nextMission = () => MISSIONS.find(m => !G.save.jobs.includes(m.name)) ?? null;
