// Menus you can walk into: guns, the safehouse, respray, the chop shop, the diner.
import { PLACES, WEAPONS, WEAPON_ORDER } from './config';
import { G, addBond, addCash, addCrew, addRespect, giveWeapon, maxHp, wanted } from './game';
import { env } from './gfx';
import { inJob } from './jobs';
import { money, rnd } from './math';
import { HAIRS, SKINS } from './people';
import { floorY } from './roads';
import * as ui from './ui';

export const free = () => !inJob() && G.mode !== 'down';
export function gunShop() {
  ui.openMenu('Pawn & Arms', 'No returns. No questions either.', () => {
    const s = G.save; const rows: ui.Row[] = WEAPON_ORDER.filter(w => w !== 'fists').map(w => { const d = WEAPONS[w], has = s.guns[w] !== undefined; return has && d.melee ? { label: d.name, tag: 'Owned', off: true, go: () => {} } : has ? { label: `${d.name} ammo`, note: `${d.pack} more, you have ${s.guns[w]}`, price: d.ammoPrice, go: () => giveWeapon(w, d.pack, false) } : { label: d.name, note: d.note, price: d.price, go: () => giveWeapon(w, d.melee ? 1 : d.pack) }; });
    rows.push({ label: 'Armour vest', note: s.armor >= 99 ? 'You’re wearing one' : 'Soaks up most of a hit', price: 200, off: s.armor >= 99, go: () => (s.armor = 100) }); return rows;
  });
}
/** Every tap moves one feature on to its next option; the figure on screen updates as you go. */
function wardrobe() {
  const p = G.player, L = p.look, next = <T,>(l: readonly T[], v: T) => l[(l.indexOf(v) + 1) % l.length], cap = (s: string) => s[0].toUpperCase() + s.slice(1), save = () => { G.save.looks[G.save.who] = { ...L }; };
  const C: [string, number][] = [['Coral', 0xd94a30], ['Teal', 0x2f8f8f], ['Mustard', 0xf0b23a], ['Cream', 0xf2e6cf], ['Black', 0x26232c], ['Navy', 0x2f3f66], ['Plum', 0x7a3a5e], ['Olive', 0x6b7a4a], ['White', 0xffffff], ['Tan', 0xb98a58]], name = (v: number) => C.find(c => c[1] === v)?.[0] ?? 'Classic', col = (v: number) => next(C.map(c => c[1]), v), BUILD = ['Athletic', 'Slim', 'Heavyset'], FIT = { jacket: 'Open jacket', suit: 'Suit and tie', hoodie: 'Hoodie', tee: 'T-shirt', shirt: 'Shirt', tank: 'Vest', dress: 'Dress' } as const, HAIR = { crop: 'Short', swept: 'Swept', long: 'Long', tail: 'Ponytail', bob: 'Bob', afro: 'Afro', buzz: 'Buzz cut', bald: 'Shaved' } as const, nth = (l: number[], v: number) => `${l.indexOf(v) + 1 || 1} of ${l.length}`;
  const home = PLACES.home; p.x = home.x + 6; p.z = home.z + 0.6; p.y = floorY(p.x, p.z); const row = (label: string, tag: string, go: () => void): ui.Row => ({ label, tag, go: () => { go(); save(); } });
  ui.openMenu('Your look', 'Tap to change. It’s free, you own the mirror.', () => [
    row('Build', BUILD[L.build], () => { L.build = ((L.build + 1) % 3) as 0 | 1 | 2; if (L.fit === 'dress' && L.build !== 1) L.fit = 'jacket'; }), row('Clothes', FIT[L.fit as keyof typeof FIT] ?? '', () => { const l = (Object.keys(FIT) as (keyof typeof FIT)[]).filter(f => f !== 'dress' || L.build === 1); L.fit = next(l, L.fit as keyof typeof FIT); }), row('Main colour', name(L.coat), () => { L.coat = col(L.coat); if (L.fit === 'suit') L.legs = L.coat; }),
    ...(L.fit === 'jacket' || L.fit === 'suit' ? [row('Shirt', name(L.under), () => { L.under = col(L.under); })] : []), ...(L.fit === 'dress' ? [] : [row('Trousers', name(L.legs), () => { L.legs = col(L.legs); })]), row('Shoes', name(L.shoes), () => { L.shoes = col(L.shoes); }),
    row('Hair', HAIR[L.hairS], () => { L.hairS = next(Object.keys(HAIR) as (keyof typeof HAIR)[], L.hairS); }), row('Hair colour', nth(HAIRS, L.hair), () => { L.hair = next(HAIRS, L.hair); }), row('Skin', nth(SKINS, L.skin), () => { L.skin = next(SKINS, L.skin); }), row('Facial hair', L.beard ? cap(L.beard) : 'None', () => { L.beard = next([null, 'stubble', 'beard', 'moustache'] as const, L.beard); }), row('Hat', L.hatS ? cap(L.hatS) : 'None', () => { L.hatS = next([null, 'cap', 'beanie', 'fedora'] as const, L.hatS); }), row('Accent', name(L.accent), () => { L.accent = col(L.accent); }),
  ]); G.mirror = true; document.getElementById('sheet')!.classList.add('clear'); document.body.classList.add('mirror');
}
const HIRE = 400;
export function home() {
  ui.openMenu('Safehouse', 'The bed is terrible. The door is excellent.', () => { const n = G.people.filter(q => q.crew && !q.dead && q !== G.partner).length; return [
    { label: 'Rest', note: 'Full health, wake at sunset', go: () => { G.player.hp = maxHp(); env.t = 0; ui.toast('Rested and saved'); }, off: wanted() > 0, keep: false }, { label: 'Lie low until dark', note: 'Full health, wake at night', go: () => { G.player.hp = maxHp(); env.t = 0.4; ui.toast('Rested and saved'); }, off: wanted() > 0, keep: false },
    { label: 'Change your look', note: 'Clothes, hair, build and colours', go: () => wardrobe() },
    { label: 'Hire a crew member', note: `${n} of 3 with you. They follow, ride along and fight`, price: HIRE, off: n >= 3 || G.save.story < 3, tag: G.save.story < 3 ? 'After job 3' : undefined, go: () => { addCrew(); } } ]; });
}
export function spray() {
  const c = G.player.car; if (!c) { ui.toast('Drive a car in'); return; }
  ui.openMenu('Spray & Go', 'New colour, new you.', () => [{ label: 'Respray and repair', note: G.seen && wanted() ? 'Not while the police can see you' : wanted() ? 'Also clears your wanted level' : 'Fixes all damage', price: 120, off: G.seen && wanted() > 0, go: () => { c.hp = c.def.hp; c.fire = 0; c.paint = [0xe8553a, 0x2f8f8f, 0xf0b23a, 0x7b3b4e, 0xe6dfd0, 0x4c6f8c][Math.floor(rnd(6))]; G.heat = 0; ui.toast('Good as new'); }, keep: false }]);
}
let chopAt = -99;
export function chop() {
  const c = G.player.car; if (!c || c.mission || c.def.kind) { ui.toast('Bring Oskar a car to sell'); return; } if (wanted()) { ui.toast('Not with the police behind you'); return; } if (G.time - chopAt < 45) { ui.toast('Oskar’s still busy with the last one'); return; }
  const v = Math.max(40, Math.floor((c.type === 'police' ? 700 : c.def.value) * (0.4 + (0.6 * c.hp) / c.def.hp) * (G.save.flags.oskar === 'spared' ? 1.3 : 1))); ui.openMenu('Cut-Price Chop', 'Oskar walks around the car twice and says nothing.', () => [{ label: `Sell the ${c.def.name}`, note: `Condition ${Math.round((c.hp / c.def.hp) * 100)}%`, tag: `+${money(v)}`, keep: false, go: () => { G.player.car = null; c.driver = null; c.gone = true; for (const q of G.people) if (q.car === c) { q.car = null; q.z += 1.5; } G.player.x = PLACES.chop.x; G.player.z = PLACES.chop.z; G.player.y = floorY(PLACES.chop.x, PLACES.chop.z); addCash(v); addRespect(5); chopAt = G.time; } }]);
}
let ateAt = -999;
export function diner() { ui.openMenu('Dee’s Diner', 'Open all night, for obvious reasons.', () => [{ label: 'Coffee and pie', note: 'Full health', price: 12, off: G.player.hp >= maxHp(), go: () => { G.player.hp = maxHp(); } }, ...(G.partner ? [{ label: `Sit down with ${G.partner.name}`, note: 'Pie, two forks', price: 24, off: G.time - ateAt < 240, go: () => { ateAt = G.time; G.player.hp = maxHp(); addBond(3); ui.toast('Best table in the house'); } }] : [])]); }

