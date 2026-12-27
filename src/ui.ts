import { DISTRICTS, GANGS, WEAPONS } from './config';
import { audio, setAudio, sfx } from './audio';
import { G, cam, freshSave, income, maxHp, other, markers, owned, pickWeapon, pos, rank, wanted, writeSave } from './game';
import { camera, quality, resize, setShadows } from './gfx';
import { inp, releaseAll } from './input';
import { field, gps, type Field } from './roads';
import { clamp, dist, money } from './math';
import { RANKS } from './config';
import { MAP, drawMap } from './world';
import { openPhone, unread } from './phone';
import * as THREE from 'three';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');
const cache = new Map<string, string>();
/** Writes to the page only when the text really changed. */
function set(id: string, text: string) { if (cache.get(id) !== text) { cache.set(id, text); $(id).textContent = text; } }
function show(id: string, on: boolean) { const k = '#' + id, v = on ? '1' : '0'; if (cache.get(k) !== v) { cache.set(k, v); $(id).hidden = !on; } }

/* ---------------------------------------------------------------- messages */

let toastT = 0, bannerT = 0, placeT = 0, popT = 0; const talk: { who: string; text: string; t: number }[] = [];
export function toast(t: string) { set('toast', t); show('toast', true); toastT = 2.8; }
export function banner(a: string, b: string, t = 3) { set('bannerA', a); set('bannerB', b); show('banner', true); bannerT = t; }
export function place(name: string, gang: number) { set('placeA', name); set('placeB', gang === 0 ? 'Your turf' : `${GANGS[gang].name}`); $('placeB').style.color = `color-mix(in srgb, ${hex(GANGS[gang].color)} 45%, white)`; $('place').classList.add('in'); placeT = 3; }
export function carName(n: string) { toast(n); }
export function cashPop(n: number) { if (!n) return; set('pop', (n > 0 ? '+' : '−') + money(Math.abs(n))); $('pop').className = n > 0 ? 'up' : 'dn'; popT = 1.6; }
export function objective(t: string) { set('goalText', t); show('goal', !!t); }
export function timer(s: number | null) { show('clock', s !== null); if (s !== null) { const v = Math.max(0, Math.ceil(s)); set('clock', `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}`); $('clock').classList.toggle('hot', v <= 10); } }
export function war(t: string) { set('war', t); show('war', !!t); }
export function say(who: string, text: string) { talk.push({ who, text, t: clamp(1.4 + text.length * 0.05, 2.4, 6) }); }
export const talking = () => talk.length > 0;
/** Letterbox for scenes; everything but the subtitles goes away. */
export function film(on: boolean) { document.body.classList.toggle('film', on); }
/** The timing bar: v is the needle, c the centre of the bright part. */
export function meter(label: string, v: number, c: number, size: number) { show('meter', !!label); if (!label) return; set('meterText', label); $('needle').style.left = v * 100 + '%'; const z = $('zone'); z.style.left = (c - size / 2) * 100 + '%'; z.style.width = size * 100 + '%'; }
export function progress(label: string, k: number) { show('prog', !!label); if (label) { set('progText', label); $('progBar').style.transform = `scaleX(${clamp(k, 0, 1)})`; } }
export function hush() { talk.length = 0; show('talk', false); }
export function flash() { $('hurt').animate([{ opacity: 0.75 }, { opacity: 0 }], { duration: 380 }); }
/** A quick cut to black and back, for walking through a door. */
export function blink(on: boolean) { $('fade').className = on ? 'black quick' : 'quick'; }
export function fade(on: boolean, black = false) { $('fade').className = on ? (black ? 'black' : 'dim') : ''; }

/* ---------------------------------------------------------------- radar and map */

let map: HTMLCanvasElement; const radar = () => $<HTMLCanvasElement>('radar');
export function redrawMap() { map = drawMap(G.save.turf); }
let way: Field | null = null, line: number[][] = [], lineT = -9;
/** GPS line along real roads, recalculated about once a second. */
function route(to: { x: number; z: number }, now = false) { if (!way || Math.hypot(way.x - to.x, way.z - to.z) > 6) { way = field(to.x, to.z); lineT = -9; } if (now || performance.now() - lineT > 700) { const p = pos(); lineT = performance.now(); line = gps(p.x, p.y, p.z, way); } const p = pos(); if (line.length) line[0] = [p.x, p.z]; return line; }
function dot(c: CanvasRenderingContext2D, x: number, y: number, r: number, col: string, glyph = '') { c.beginPath(); c.arc(x, y, r, 0, 7); c.fillStyle = col; c.fill(); c.lineWidth = Math.max(1, r * 0.2); c.strokeStyle = '#2b0f1e'; c.stroke(); if (glyph) { c.fillStyle = '#2b0f1e'; c.font = `bold ${r * 1.5}px "Barlow Condensed",sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(glyph, x, y + r * 0.08); } }
const goalNow = () => G.goal ?? G.waypoint;
function drawRadar() {
  const el = radar(), c = el.getContext('2d')!, S = el.width, h = S / 2, p = pos(), zoom = G.player.car ? clamp(1.25 - G.player.car.speed * 0.014, 0.75, 1.25) : 1.75, rot = -Math.PI / 2 - Math.atan2(Math.cos(cam.yaw), Math.sin(cam.yaw)), cs = Math.cos(rot), sn = Math.sin(rot);
  const at = (x: number, z: number) => { const dx = (x - p.x) * zoom, dz = (z - p.z) * zoom; return [h + dx * cs - dz * sn, h + dx * sn + dz * cs]; };
  c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#1f7f8c'; c.fillRect(0, 0, S, S); c.save(); c.translate(h, h); c.rotate(rot); c.scale(zoom, zoom); c.translate(-p.x, -p.z);
  c.drawImage(map, MAP.x, MAP.z, MAP.w, MAP.d); const g = goalNow();
  if (g) { c.beginPath(); route(g).forEach(([x, z], i) => (i ? c.lineTo(x, z) : c.moveTo(x, z))); c.strokeStyle = '#fff3dc'; c.lineWidth = 6 / zoom; c.lineJoin = 'round'; c.stroke(); } c.restore();
  const edge = (x: number, z: number, r: number, col: string, gl = '') => { let [a, b] = at(x, z); const d = Math.hypot(a - h, b - h), m = h - r - 5; if (d > m) { a = h + ((a - h) / d) * m; b = h + ((b - h) / d) * m; } dot(c, a, b, r, col, gl); };
  for (const m of markers) if (m.show() && (m.big || dist(m.x, m.z, p.x, p.z) < h / zoom - 6)) edge(m.x, m.z, 13, hex(m.color), m.glyph);
  const blink = Math.floor(G.time * 5) % 2; for (const q of G.cars) if (q.driver === 'ai' && (q.role === 'cop' || q.role === 'gang') && dist(q.x, q.z, p.x, p.z) < h / zoom) { const [a, b] = at(q.x, q.z); dot(c, a, b, 7, q.role === 'cop' ? (blink ? '#ff3b2f' : '#3a8aff') : hex(GANGS[1].color)); }
  for (const q of G.people) if (!q.dead && !q.car && q !== G.player && (q.hostile || q.crew || q.side === 'cop') && dist(q.x, q.z, p.x, p.z) < h / zoom) { const [a, b] = at(q.x, q.z); dot(c, a, b, 5.5, q.side === 'cop' ? '#3a8aff' : q.crew ? '#ff5a3c' : '#ff2222'); }
  if (g) edge(g.x, g.z, 11, '#fff3dc');
  const fh = (G.player.car ?? G.player).h - cam.yaw; c.save(); c.translate(h, h); c.rotate(-fh); c.beginPath(); c.moveTo(0, -15); c.lineTo(10, 11); c.lineTo(0, 5); c.lineTo(-10, 11); c.closePath(); c.fillStyle = '#fff'; c.fill(); c.lineWidth = 3; c.strokeStyle = '#2b0f1e'; c.stroke(); c.restore();
}
const view = { x: 300, z: 270, span: 800 };
function drawBigMap() {
  const el = $<HTMLCanvasElement>('map'), k = Math.min(devicePixelRatio, 2), b = el.getBoundingClientRect(); el.width = Math.max(10, b.width * k); el.height = Math.max(10, b.height * k); const c = el.getContext('2d')!, z = el.width / view.span, g = goalNow(), p = pos(), R = 15 * k, at = (x: number, y: number) => [(x - view.x) * z + el.width / 2, (y - view.z) * z + el.height / 2];
  c.fillStyle = '#1f7f8c'; c.fillRect(0, 0, el.width, el.height); c.save(); c.translate(el.width / 2, el.height / 2); c.scale(z, z); c.translate(-view.x, -view.z); c.drawImage(map, MAP.x, MAP.z, MAP.w, MAP.d); if (g) { c.beginPath(); route(g, true).forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.strokeStyle = '#fff'; c.lineWidth = (5 * k) / z; c.lineJoin = 'round'; c.stroke(); } c.restore();
  if (g) { const [a, d] = at(g.x, g.z); dot(c, a, d, R * 0.6, '#fff3dc'); } for (const m of markers) if (m.show()) { const [a, d] = at(m.x, m.z); dot(c, a, d, R * 0.72, hex(m.color), m.glyph); }
  const [a, d] = at(p.x, p.z); c.save(); c.translate(a, d); c.scale(k * 0.95, k * 0.95); c.rotate(Math.PI - (G.player.car ?? G.player).h); c.beginPath(); c.moveTo(0, -15); c.lineTo(10, 11); c.lineTo(0, 5); c.lineTo(-10, 11); c.closePath(); c.fillStyle = '#fff'; c.fill(); c.lineWidth = 3; c.strokeStyle = '#2b0f1e'; c.stroke(); c.restore();
}
function zoomMap(f: number) { view.span = clamp(view.span * f, 260, 1900); drawBigMap(); }
function mapInput() {
  const el = $('map'), pts = new Map<number, [number, number]>(); let moved = 0, pinch = 0; const gap = () => { const [a, b] = [...pts.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
  el.addEventListener('pointerdown', e => { el.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); if (pts.size === 1) moved = 0; if (pts.size === 2) { pinch = gap(); moved = 99; } });
  el.addEventListener('pointermove', e => { const o = pts.get(e.pointerId); if (!o) return; const m = view.span / el.clientWidth; if (pts.size === 1) { const dx = e.clientX - o[0], dy = e.clientY - o[1]; moved += Math.abs(dx) + Math.abs(dy); if (moved > 7) { view.x = clamp(view.x - dx * m, MAP.x, MAP.x + MAP.w); view.z = clamp(view.z - dy * m, MAP.z, MAP.z + MAP.d); } } pts.set(e.pointerId, [e.clientX, e.clientY]); if (pts.size === 2) { const g = gap(); view.span = clamp((view.span * pinch) / g, 260, 1900); pinch = g; } if (moved > 7) drawBigMap(); });
  el.addEventListener('pointerup', e => { if (pts.size === 1 && moved <= 7) { const r = el.getBoundingClientRect(), m = view.span / r.width, x = view.x + (e.clientX - r.left - r.width / 2) * m, z = view.z + (e.clientY - r.top - r.height / 2) * m; G.waypoint = G.waypoint && dist(x, z, G.waypoint.x, G.waypoint.z) < 28 ? null : { x, z }; sfx.tap(); drawBigMap(); } pts.delete(e.pointerId); }); el.addEventListener('pointercancel', e => pts.delete(e.pointerId));
  el.addEventListener('wheel', e => { e.preventDefault(); zoomMap(e.deltaY > 0 ? 1.15 : 0.87); }, { passive: false }); $('zIn').onclick = () => zoomMap(0.65); $('zOut').onclick = () => zoomMap(1.5);
}

/* ---------------------------------------------------------------- weapon picker: time slows while it's open */

function arms(open: boolean) {
  G.slow = open; show('arms', open); if (!open) return; $('arms').replaceChildren(...owned().map(w => { const b = document.createElement('button'), d = WEAPONS[w]; b.textContent = d.name; b.className = w === G.player.weapon ? 'sel' : ''; if (!d.melee) { const s = document.createElement('small'); s.textContent = String(G.save.guns[w]); b.append(s); } b.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); pickWeapon(w); arms(false); }); return b; }));
}

/* ---------------------------------------------------------------- menus */

export interface Row { label: string; note?: string; price?: number; tag?: string; off?: boolean; go: () => void; keep?: boolean; plain?: boolean }
let menuNo = 0; const box0 = () => $('rows').closest('.panel') as HTMLElement;
export function openMenu(title: string, note: string, rows: () => Row[], lock = false) {
  const me = ++menuNo; $('sheetX').hidden = lock; box0().scrollTop = 0;
  releaseAll(); arms(false); G.mode = 'menu'; show('sheet', true); set('sheetA', title); set('sheetB', note); const box = $('rows');
  const draw = () => {
    set('sheetCash', money(G.save.cash)); box.replaceChildren(...rows().map(r => {
      const b = document.createElement('button'), poor = r.price !== undefined && r.price > G.save.cash; b.className = r.plain ? 'row plain' : 'row'; if (r.plain) { b.tabIndex = -1; } b.disabled = !!r.off || poor;
      const l = document.createElement('span'), s = document.createElement('small'), v = document.createElement('b'); l.textContent = r.label; s.textContent = r.note ?? ''; if (r.note) l.append(s); v.textContent = r.tag ?? (r.price !== undefined ? money(r.price) : ''); b.append(l, v);
      b.onclick = () => { if (r.plain) return; if (r.price) G.save.cash -= r.price; r.go(); if (r.price) sfx.cash(); else sfx.tap(); if (menuNo !== me) return; if (r.keep === false) closeMenu(); else { const y = box.closest('.panel')!.scrollTop; draw(); box.closest('.panel')!.scrollTop = y; } }; return b;
    }));
  }; draw();
}
export function closeMenu() { if (G.mode !== 'menu') return; show('sheet', false); show('pause', false); G.mirror = false; $('sheet').classList.remove('clear'); document.body.classList.remove('mirror'); G.mode = 'play'; releaseAll(); writeSave(); }
let sure = false;
export function togglePause() { if (G.mode === 'play') { releaseAll(); G.mode = 'menu'; sure = false; show('pause', true); const p = pos(); view.x = p.x; view.z = p.z; view.span = 760; drawPause(); } else if (G.mode === 'menu') closeMenu(); }
const gfxName = () => (quality.auto ? 'Auto' : quality.shadows ? 'High' : 'Low');
function drawPause() {
  drawBigMap(); const s = G.save, r = rank(), nxt = RANKS[r + 1]; set('stRank', RANKS[r][1]); set('stNext', nxt ? `${nxt[0] - s.respect} respect to ${nxt[1]}` : 'Nobody left to impress'); $('stBar').style.width = (nxt ? clamp((s.respect - RANKS[r][0]) / (nxt[0] - RANKS[r][0]), 0, 1) : 1) * 100 + '%';
  const own = s.turf.filter(t => t === 0).length; set('stCash', money(s.cash)); set('stTurf', `${own} of ${DISTRICTS.length}`); set('stPay', money(income()) + ' / min'); set('stCrew', String(G.people.filter(q => q.crew && !q.dead).length));
  set('optSound', audio.sound ? 'Sound on' : 'Sound off'); set('optMusic', audio.music ? 'Music on' : 'Music off'); set('optGfx', 'Graphics: ' + gfxName()); set('optNew', sure ? 'Tap again to erase' : 'New game');
}
export function initUi(onNew: () => void) {
  redrawMap(); $('mapBtn').onclick = togglePause; $('resume').onclick = closeMenu; $('sheetX').onclick = closeMenu;
  $('optSound').onclick = () => { audio.sound = !audio.sound; setAudio(); drawPause(); }; $('optMusic').onclick = () => { audio.music = !audio.music; setAudio(); drawPause(); };
  $('optGfx').onclick = () => { if (quality.auto) { quality.auto = false; quality.ratio = quality.max; setShadows(true); } else if (quality.shadows) { quality.ratio = Math.min(1, quality.max); setShadows(false); } else { quality.auto = true; quality.ratio = Math.min(1.5, quality.max); setShadows(true); } resize(); drawPause(); };
  $('optNew').onclick = () => { if (!sure) { sure = true; drawPause(); return; } G.save = freshSave(); closeMenu(); onNew(); };
  mapInput(); $('bPhone').onclick = () => { if (G.mode === 'play' && !G.cut && !G.freeze && !G.seat && !G.dive && !G.perch) openPhone(); };
  for (const id of ['meter', 'filmTap']) $(id).addEventListener('pointerdown', e => { e.preventDefault(); inp.tap = true; });
}

/* ---------------------------------------------------------------- per frame */

const SHORT: Partial<Record<string, string>> = { rifle: 'Rifle', lmg: 'MG', sniper: 'Scoped', launcher: 'Rocket', grenade: 'Grenade' };
let frame = 0; const v = new THREE.Vector3();
export function updateUi(dt: number) {
  frame++; if (toastT > 0 && (toastT -= dt) <= 0) show('toast', false); if (bannerT > 0 && (bannerT -= dt) <= 0) show('banner', false); if (placeT > 0 && (placeT -= dt) <= 0) $('place').classList.remove('in'); if (popT > 0 && (popT -= dt) <= 0) $('pop').className = '';
  if (talk.length && (bannerT <= 0 || document.body.classList.contains('film') || !$('talk').hidden)) { const t = talk[0]; set('who', t.who); set('line', t.text); show('talk', true); if ((t.t -= dt) <= 0) { talk.shift(); if (!talk.length) show('talk', false); } }
  const p = G.player, w = wanted(), s = G.save, gun = WEAPONS[p.weapon], hot = G.unseen > 0 && Math.floor(G.time * 3) % 2 === 0;
  set('cash', money(s.cash)); $('hp').style.transform = `scaleX(${clamp(p.hp / maxHp(), 0, 1)})`; $('ar').style.transform = `scaleX(${clamp(s.armor / 100, 0, 1)})`; show('arBar', s.armor > 0);
  const st = w + (hot ? 'h' : ''); if (cache.get('stars') !== st) { cache.set('stars', st); [...$('stars').children].forEach((e, i) => (e.className = i < w ? (hot ? 'dim' : 'lit') : '')); $('stars').hidden = !w; }
  const car = !!p.car, m = car ? 'car' : 'foot'; if (cache.get('mode') !== m) { cache.set('mode', m); document.body.dataset.mode = m; }
  set('gunName', SHORT[p.weapon] ?? gun.name); set('gunAmmo', gun.melee ? '' : String(s.guns[p.weapon] ?? 0)); show('bSwap', Object.keys(s.guns).length > 1); show('bFire', !car || !gun.melee); $('bFire').classList.toggle('melee', gun.melee);
  show('bEnter', (car || !!G.nearCar || !!G.perch?.leave) && !G.dive); set('enterText', G.perch ? G.perch.leave : car ? (p.car!.def.kind === 'plane' && p.car!.air ? 'Jump' : 'Get out') : G.nearCar?.def.kind === 'plane' ? 'Fly' : G.nearCar?.def.kind === 'boat' ? 'Board' : G.nearCar?.driver === 'ai' ? 'Jack' : 'Drive'); show('bAct', !!G.near?.verb && G.mode === 'play' && !G.perch && !!$('meter').hidden); if (G.near) set('actText', G.near.verb);
  show('bSwitch', !!G.partner && G.mode === 'play' && !G.dive && !G.perch && !p.act); if (G.partner) set('switchText', other()[0]); show('dot', unread > 0); set('desc', w && G.desc ? `Looking for: ${G.desc}` : ''); $('desc').classList.toggle('shed', G.unseen > 0 && w > 0);
  show('bDive', (!!G.dive && !G.dive.open) || !!G.perch?.ok); set('bDive', G.dive ? 'Open' : G.perch?.label ?? ''); $('hud').classList.toggle('perch', !!G.perch); $('hud').classList.toggle('still', !!(G.freeze || G.seat || G.perch)); if (car) document.body.dataset.kind = p.car!.def.kind ?? ''; else document.body.dataset.kind = '';
  show('bustWarn', G.bust > 0.25 && G.mode === 'play'); if (G.bust > 0.25) $('bustBar').style.transform = `scaleX(${clamp(G.bust / 2.2, 0, 1)})`;
  if (inp.arms) { inp.arms = false; if (Object.keys(s.guns).length > 1) arms(!G.slow); } show('scope', G.scope && G.mode === 'play');
  const g = goalNow(), o = pos(); { const d = g ? dist(o.x, o.z, g.x, g.z) : 0; set('dist', !g ? '' : d < 950 ? `${Math.round(d)} m` : `${(d / 1000).toFixed(1)} km`); };
  const t = G.target, r = $('aim'); let on = false; if (t && G.mode === 'play') { v.set(t.x, t.y + ('def' in t ? 0.9 : 1.25), t.z).project(camera); if (v.z < 1) { on = true; r.style.transform = `translate(${((v.x + 1) / 2) * innerWidth}px,${((1 - v.y) / 2) * innerHeight}px)`; $('aimHp').style.transform = `scaleX(${clamp('def' in t ? t.hp / t.def.hp : t.hp / t.max, 0, 1)})`; } } show('aim', on && !G.scope);
  if (frame % 2 === 0) drawRadar();
}
