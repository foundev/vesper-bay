// All tunable game data lives here: city layout, gangs, weapons, vehicles.

export const COLS = 9;
export const ROWS = 8;
export const WALK = 4.6;        // pavement width
export const SHORE = 27;        // promenade edge, measured out from the outer road centre
export const KERB = 0.15;

/* The city core is a grid with real-world variety: narrow side streets (14 m), ordinary streets,
   four-lane avenues (20-22 m) and two 40 m corridors that carry the elevated freeway. */
export const HX = [9, 7, 7, 11, 7, 7, 20, 7, 8, 9];      // half road width of each north-south line
export const HZ = [9, 7, 8, 7, 20, 7, 10, 7, 9];         // ... and of each east-west line
const BX = [48, 54, 44, 56, 50, 50, 52, 60, 50], BZ = [50, 44, 54, 46, 50, 46, 56, 44];   // block sizes
const lines = (h: number[], b: number[]) => { const o = [0]; b.forEach((v, i) => o.push(o[i] + h[i] + v + h[i + 1])); return o; };
export const X = lines(HX, BX), Z = lines(HZ, BZ);
export const W = X[COLS], D = Z[ROWS];
/** Whole playable world, sea included. */
export const WORLD = { x0: -760, x1: 1120, z0: -1040, z1: 680 };
/** Blocks merged across a street: stadium, park, container terminal. */
export const SUPER = [{ c0: 7, r0: 0, c1: 8, r1: 1, kind: 'stadium' }, { c0: 4, r0: 1, c1: 5, r1: 2, kind: 'park' }, { c0: 7, r0: 6, c1: 8, r1: 7, kind: 'terminal' }] as const;

export type Side = 'n' | 's' | 'e' | 'w';
export interface Spot { x: number; z: number; h: number }
/** Middle of a block's pavement; `h` faces the road. */
export function spot(c: number, r: number, side: Side, along = 0): Spot {
  const x0 = X[c] + HX[c], x1 = X[c + 1] - HX[c + 1], z0 = Z[r] + HZ[r], z1 = Z[r + 1] - HZ[r + 1], cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, o = 2.3;
  if (side === 's') return { x: cx + along, z: z1 - o, h: 0 };
  if (side === 'n') return { x: cx + along, z: z0 + o, h: Math.PI };
  if (side === 'e') return { x: x1 - o, z: cz + along, h: Math.PI / 2 };
  return { x: x0 + o, z: cz + along, h: -Math.PI / 2 };
}
const at = (x: number, z: number, h = 0): Spot => ({ x, z, h });

export interface Gang { name: string; color: number; coat: number }
export const GANGS: Gang[] = [
  { name: 'Your crew', color: 0xff5a3c, coat: 0xc93a22 },
  { name: 'The Vipers', color: 0x9b5de5, coat: 0x5b2f96 },
  { name: 'Tidewater Boys', color: 0x19b5a5, coat: 0x0d6f68 },
  { name: 'The Golden Hand', color: 0xf2b632, coat: 0xa8761a },
  { name: 'Ridge Runners', color: 0xb5753c, coat: 0x6b4426 },
  { name: 'Perla Saints', color: 0x4f8fe8, coat: 0x27549c },
];

export interface District { name: string; gang: number; income: number; strength: number; hq: Spot }
export const DISTRICTS: District[] = [
  { name: 'Crest Hill', gang: 3, income: 260, strength: 7, hq: spot(1, 1, 'e') },
  { name: 'Downtown', gang: 3, income: 220, strength: 6, hq: spot(4, 3, 'w') },
  { name: 'Ironworks', gang: 2, income: 140, strength: 5, hq: spot(7, 2, 's') },
  { name: 'Old Market', gang: 1, income: 80, strength: 3, hq: spot(0, 5, 'e') },
  { name: 'The Strip', gang: 1, income: 160, strength: 4, hq: spot(5, 5, 's') },
  { name: 'The Docks', gang: 2, income: 120, strength: 5, hq: spot(6, 6, 'e') },
  { name: 'Isla Perla', gang: 5, income: 180, strength: 5, hq: at(-418, 342) },
  { name: 'Maple Grove', gang: 4, income: 150, strength: 4, hq: at(207, -548) },
  { name: 'Kestrel Airfield', gang: 5, income: 320, strength: 7, hq: at(655, -374) },
  { name: 'Redwood Ridge', gang: 4, income: 200, strength: 6, hq: at(-330, -806) },
];
export function districtAt(x: number, z: number) {
  if (x < -150 && z > 60) return 6;
  if (z < -120) return x > 480 ? 8 : x < -20 ? 9 : 7;
  return (z < Z[4] ? 0 : 3) + (x < X[3] ? 0 : x < X[6] ? 1 : 2);
}

export type WeaponId = 'fists' | 'knife' | 'bat' | 'pistol' | 'revolver' | 'smg' | 'shotgun' | 'rifle' | 'lmg' | 'sniper' | 'grenade' | 'launcher';
/** `car`: can be fired one-handed out of a window. `mode` picks the firing behaviour. */
export interface Weapon { name: string; mode: 'melee' | 'gun' | 'scope' | 'throw' | 'rocket'; dmg: number; rate: number; range: number; spread: number; pellets: number; melee: boolean; car: boolean; price: number; pack: number; ammoPrice: number; note: string }
const gun = (name: string, dmg: number, rate: number, range: number, spread: number, price: number, pack: number, ammoPrice: number, note: string, o: Partial<Weapon> = {}): Weapon => ({ name, mode: 'gun', dmg, rate, range, spread, pellets: 1, melee: false, car: false, price, pack, ammoPrice, note, ...o });
const hand = (name: string, dmg: number, rate: number, range: number, price: number, note: string): Weapon => gun(name, dmg, rate, range, 0, price, 0, 0, note, { mode: 'melee', melee: true });
export const WEAPONS: Record<WeaponId, Weapon> = {
  fists: hand('Fists', 14, 0.42, 1.9, 0, ''),
  knife: hand('Knife', 30, 0.34, 2, 45, 'Quick and quiet'),
  bat: hand('Bat', 34, 0.6, 2.4, 60, 'Knocks people down'),
  pistol: gun('Pistol', 24, 0.28, 42, 0.018, 250, 36, 40, 'Works from a car', { car: true }),
  revolver: gun('Magnum', 62, 0.62, 52, 0.012, 700, 18, 60, 'Slow, very hard hits. Works from a car', { car: true }),
  smg: gun('SMG', 15, 0.09, 36, 0.045, 1200, 90, 80, 'Sprays. Works from a car', { car: true }),
  shotgun: gun('Shotgun', 15, 0.8, 22, 0.085, 900, 16, 70, 'Best up close', { pellets: 7 }),
  rifle: gun('Assault rifle', 27, 0.125, 70, 0.022, 2600, 90, 140, 'Accurate at long range'),
  lmg: gun('Machine gun', 25, 0.075, 60, 0.05, 5200, 200, 260, 'Doesn’t stop'),
  sniper: gun('Hunting rifle', 170, 1.1, 260, 0, 3400, 12, 150, 'Hold to look through the scope, let go to fire', { mode: 'scope' }),
  grenade: gun('Grenades', 120, 0.9, 30, 0, 300, 4, 300, 'Thrown at your target', { mode: 'throw' }),
  launcher: gun('Rocket launcher', 230, 1.5, 150, 0, 9000, 4, 900, 'One rocket, one car', { mode: 'rocket' }),
};
export const WEAPON_ORDER: WeaponId[] = ['fists', 'knife', 'bat', 'pistol', 'revolver', 'smg', 'shotgun', 'rifle', 'lmg', 'sniper', 'grenade', 'launcher'];
/** Guns lying around the map, for people who explore. */
export const STASHES: { w: WeaponId; n: number; x: number; z: number }[] = [
  { w: 'knife', n: 1, ...spot(1, 7, 'n') }, { w: 'pistol', n: 24, ...spot(0, 4, 's') }, { w: 'revolver', n: 18, x: 268, z: 652 }, { w: 'shotgun', n: 12, ...spot(3, 5, 'e') }, { w: 'smg', n: 90, x: 556, z: 470 },
  { w: 'grenade', n: 4, x: 380, z: 235 }, { w: 'rifle', n: 60, x: -345, z: -826 }, { w: 'sniper', n: 10, x: -446, z: 306 }, { w: 'launcher', n: 2, x: 905, z: -424 }, { w: 'lmg', n: 100, x: 560, z: 66 }, { w: 'grenade', n: 6, x: 300, z: 125 }, { w: 'shotgun', n: 16, x: 420, z: -612 },
];

export type CarType = 'sedan' | 'coupe' | 'sports' | 'van' | 'pickup' | 'taxi' | 'police' | 'hatch' | 'jeep' | 'limo' | 'truck' | 'bus' | 'boat' | 'plane' | 'jet';
export interface CarDef {
  name: string; L: number; W: number; belt: number; roof: number;
  cab: [number, number]; top: [number, number];   // cabin and roof extents along the length (z)
  max: number; acc: number; turn: number; grip: number; hp: number; value: number; paints: number[]; kind?: 'boat' | 'plane';
}
export const CARS: Record<CarType, CarDef> = {
  sedan: { name: 'Corvina', L: 4.7, W: 1.95, belt: 0.92, roof: 1.46, cab: [-1.6, 1.0], top: [-1.15, 0.35], max: 27, acc: 9.5, turn: 2.1, grip: 7, hp: 110, value: 220, paints: [0x8fb8a8, 0xd9c7a0, 0xb4513a, 0x4c6f8c, 0xe6dfd0, 0x7b3b4e] },
  coupe: { name: 'Marauder', L: 4.9, W: 2.0, belt: 0.88, roof: 1.34, cab: [-1.7, 0.6], top: [-1.0, 0.0], max: 34, acc: 13.5, turn: 2.1, grip: 5.2, hp: 110, value: 480, paints: [0xe2572b, 0x1f3d36, 0xf0b429, 0x23202b, 0x8d1f2d] },
  sports: { name: 'Falcone GT', L: 4.4, W: 1.98, belt: 0.74, roof: 1.12, cab: [-1.2, 0.8], top: [-0.7, 0.1], max: 41, acc: 17, turn: 2.35, grip: 8, hp: 90, value: 1100, paints: [0xd81e2c, 0xf5f1e6, 0xffc526, 0x127a8a] },
  van: { name: 'Hauler', L: 5.2, W: 2.1, belt: 1.12, roof: 2.15, cab: [-2.5, 1.9], top: [-2.45, 1.25], max: 23, acc: 7.5, turn: 1.75, grip: 6.5, hp: 160, value: 300, paints: [0xe8e2d2, 0x5e7f8f, 0xc08a4a, 0x6d7a5a] },
  pickup: { name: 'Longhorn', L: 5.1, W: 2.05, belt: 1.02, roof: 1.68, cab: [-0.7, 1.0], top: [-0.45, 0.5], max: 26, acc: 9, turn: 1.9, grip: 6, hp: 150, value: 280, paints: [0xa9432e, 0x4f7a86, 0xdac38f, 0x3c4a3a] },
  taxi: { name: 'City Cab', L: 4.7, W: 1.95, belt: 0.92, roof: 1.46, cab: [-1.6, 1.0], top: [-1.15, 0.35], max: 27, acc: 10, turn: 2.1, grip: 7, hp: 110, value: 200, paints: [0xf7b51b] },
  police: { name: 'Patrol', L: 4.8, W: 1.98, belt: 0.92, roof: 1.46, cab: [-1.6, 1.0], top: [-1.15, 0.35], max: 33, acc: 13.5, turn: 2.25, grip: 7.5, hp: 150, value: 0, paints: [0xf3f3ee] },
  hatch: { name: 'Pepe 5', L: 3.7, W: 1.75, belt: 0.92, roof: 1.5, cab: [-1.65, 0.75], top: [-1.35, 0.2], max: 24, acc: 9, turn: 2.6, grip: 8, hp: 80, value: 160, paints: [0xf0c84a, 0xd9573f, 0x9cc7b0, 0xf2ead8, 0x6f8fb8] },
  jeep: { name: 'Ridgeback', L: 4.2, W: 1.95, belt: 1.1, roof: 1.85, cab: [-1.6, 0.7], top: [-1.5, 0.35], max: 28, acc: 12, turn: 2.2, grip: 8.5, hp: 170, value: 520, paints: [0x5c6b45, 0xb8893f, 0x8a3b2c, 0xd9d2bd] },
  limo: { name: 'Regent', L: 6.6, W: 2.0, belt: 0.95, roof: 1.48, cab: [-2.6, 1.6], top: [-2.1, 0.95], max: 30, acc: 9, turn: 1.7, grip: 7, hp: 160, value: 900, paints: [0x1d1b22, 0xf1ece0] },
  truck: { name: 'Bull 12', L: 8.4, W: 2.4, belt: 1.3, roof: 2.5, cab: [1.7, 4.05], top: [1.8, 3.6], max: 23, acc: 6.5, turn: 1.45, grip: 6.5, hp: 320, value: 650, paints: [0xc94a34, 0x3b7f8c, 0xe8dcc0, 0xd99a2f] },
  boat: { name: 'Wavecutter', kind: 'boat', L: 6.6, W: 2.3, belt: 0.9, roof: 1.5, cab: [0, 1], top: [0, 0.6], max: 31, acc: 11, turn: 1.7, grip: 1.9, hp: 170, value: 700, paints: [0xf4ead8, 0xd94a30, 0x2f8f8f, 0xf0b23a] },
  plane: { name: 'Gull 172', kind: 'plane', L: 7.4, W: 2.2, belt: 1.5, roof: 2.3, cab: [0, 1], top: [0, 0.6], max: 60, acc: 9, turn: 1.3, grip: 9, hp: 120, value: 4000, paints: [0xf4ead8, 0xf0b23a, 0x9fd0c2] },
  jet: { name: 'Kestrel Seven', kind: 'plane', L: 17, W: 3.2, belt: 2.2, roof: 4, cab: [0, 1], top: [0, 0.6], max: 80, acc: 11, turn: 0.9, grip: 9, hp: 700, value: 20000, paints: [0xffffff] },
  bus: { name: 'City Bus', L: 10.4, W: 2.55, belt: 1.35, roof: 2.95, cab: [-5.1, 5.0], top: [-5.05, 4.85], max: 21, acc: 6, turn: 1.4, grip: 7, hp: 380, value: 500, paints: [0x1f9a94, 0xe8553a] },
};

export const RANKS: [number, string][] = [
  [0, 'Nobody'], [60, 'Runner'], [180, 'Earner'], [380, 'Enforcer'], [700, 'Captain'], [1150, 'Underboss'], [1700, 'Boss of the Bay'],
];
export const STAR_HEAT = [15, 70, 150, 260, 400];

export const PLACES = {
  home: spot(1, 6, 's'), diner: spot(2, 5, 'e'), guns: spot(1, 5, 'n'), guns2: spot(6, 3, 'e'), guns3: at(181, -612, -1.57),
  spray: spot(3, 6, 'w'), spray2: spot(6, 2, 's'), spray3: at(520, -303), chop: spot(4, 7, 'n'),
  bank: spot(3, 1, 's'), courier: spot(3, 4, 's'), race: spot(5, 7, 's'), villa: spot(0, 0, 's'),
};

/* ------------------------------------------------------------------ things to do */

export const ZONES = DISTRICTS.map(d => d.name);
export interface Business { name: string; zone: number; at: Spot; price: number; income: number; note: string }
export const BUSINESSES: Business[] = [
  { name: 'Hillside Gallery', zone: 0, at: spot(2, 1, 's'), price: 9000, income: 170, note: 'The paintings are bad. The invoices are excellent' },
  { name: 'Club Undertow', zone: 1, at: spot(5, 0, 's'), price: 14000, income: 260, note: 'Open late, counted early' },
  { name: 'Ironworks Scrap', zone: 2, at: spot(6, 1, 'e'), price: 5000, income: 105, note: 'Things go in as cars and come out as cubes' },
  { name: 'Lantern Noodles', zone: 3, at: spot(1, 4, 'e'), price: 2500, income: 60, note: 'The one honest business on the list' },
  { name: 'Mirador Motel', zone: 4, at: spot(3, 7, 's'), price: 8000, income: 155, note: 'Rooms by the hour, the night or the year' },
  { name: 'Dry Dock Nine', zone: 5, at: spot(6, 5, 's'), price: 7000, income: 140, note: 'Boats leave here lighter than they arrived' },
  { name: 'Tito’s Smokehouse', zone: 6, at: at(-392, 421), price: 6000, income: 125, note: 'Fish at the front, cigarettes at the back' },
  { name: 'Maple Self-Storage', zone: 7, at: at(182, -486), price: 6500, income: 130, note: 'Nobody asks what’s in unit forty' },
  { name: 'Kestrel Air Tours', zone: 8, at: at(812, -374), price: 16000, income: 290, note: 'Scenic routes over very quiet beaches' },
  { name: 'Ridge Lodge', zone: 9, at: at(-222, -626), price: 10000, income: 190, note: 'Six rooms, a fireplace and no phone signal' },
];
/** Shops you can hold up, one or two to a zone. */
export const TILLS: { name: string; zone: number; at: Spot }[] = [
  { name: 'Hill Street Jewellers', zone: 0, at: spot(2, 3, 's') }, { name: 'Central Pharmacy', zone: 1, at: spot(5, 0, 'w') }, { name: 'Foundry Liquor', zone: 2, at: spot(6, 0, 's') }, { name: 'Corner Records', zone: 3, at: spot(2, 4, 's') }, { name: 'Lucky Reef Arcade', zone: 4, at: spot(3, 5, 's') },
  { name: 'Quayside Bait', zone: 5, at: spot(6, 4, 's') }, { name: 'Perla Bakery', zone: 6, at: at(-300, 372) }, { name: 'Maple Market', zone: 7, at: at(181, -624) }, { name: 'Terminal Duty Free', zone: 8, at: at(870, -374) }, { name: 'Coast Road Bait', zone: 9, at: at(-262, -314) },
];
/** Mateo’s tapes: three to a zone. Found in order they tell you how he died. */
export const TAPES: { x: number; z: number }[] = [
  spot(0, 2, 'w'), spot(2, 0, 'n'), spot(1, 3, 'n'), spot(4, 0, 'n'), spot(3, 2, 'w'), spot(5, 3, 'n'), spot(6, 0, 'n'), spot(8, 2, 'e'), spot(6, 2, 'e'), spot(0, 7, 'w'), spot(1, 7, 's'), spot(2, 6, 'w'), { x: 262, z: 632 }, spot(4, 5, 'n'), spot(5, 6, 'e'),
  spot(7, 4, 'n'), spot(8, 5, 'e'), spot(6, 7, 's'), { x: -590, z: 366 }, { x: -470, z: 224 }, { x: -446, z: 346 }, { x: 452, z: -612 }, { x: 58, z: -690 }, { x: 250, z: -654 }, { x: 664, z: -424 }, { x: 990, z: -600 }, { x: 905, z: -372 }, { x: -352, z: -826 }, { x: -588, z: -566 }, { x: -262, z: -556 },
];
/** Plywood and bad intentions. h is the way you drive up them. */
export const RAMPS: { x: number; z: number; h: number; zone: number; rise: number }[] = [
  { x: 120, z: D + 17, h: Math.PI / 2, zone: 4, rise: 2.8 }, { x: 308, z: D + 52, h: -Math.PI / 2, zone: 4, rise: 3.6 }, { x: -16, z: 452, h: Math.PI, zone: 3, rise: 2.8 }, { x: 520, z: -16, h: -Math.PI / 2, zone: 2, rise: 2.8 }, { x: 60, z: -16, h: Math.PI / 2, zone: 0, rise: 2.6 },
  { x: 720, z: -568, h: Math.PI / 2, zone: 8, rise: 3.4 }, { x: 610, z: -470, h: Math.PI / 2, zone: 8, rise: 3 }, { x: W + 13, z: 90, h: 0, zone: 2, rise: 2.8 },
];
/** Little jetties, each with a boat tied up. The last number is which way the boat points. */
export const JETTIES: { x: number; z0: number; z1: number; bx: number; bz: number; h: number }[] = [
  { x: -402, z0: 450, z1: 512, bx: -397, bz: 502, h: 0 }, { x: -40, z0: -196, z1: -128, bx: -35, bz: -138, h: 0 }, { x: 570, z0: -200, z1: -122, bx: 575, bz: -132, h: 0 }, { x: -320, z0: -200, z1: -142, bx: -315, bz: -152, h: 0 },
];
export const MOORINGS = [...JETTIES.map(j => ({ x: j.bx, z: j.bz, h: j.h })), { x: 281, z: D + 112, h: 0 }, { x: W + SHORE + 6, z: 330, h: 0 }, { x: -SHORE - 6, z: 330, h: Math.PI }];
