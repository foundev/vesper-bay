import { G } from './game';
import { clamp } from './math';

/** One shared control state, fed by touch, mouse and keyboard. */
export const inp = { mx: 0, my: 0, lx: 0, ly: 0, fire: false, gas: false, brake: false, hand: false, horn: false, enter: false, swap: false, act: false, arms: false, switch: false, tap: false };
const keys = new Set<string>(), $ = (id: string) => document.getElementById(id)!;
let stickId = -1, lookId = -1, sx = 0, sy = 0, lx = 0, ly = 0, stickX = 0, stickY = 0, touched = false;
const R = 52;

export function releaseAll() { keys.clear(); stickId = lookId = -1; stickX = stickY = 0; Object.assign(inp, { mx: 0, my: 0, lx: 0, ly: 0, fire: false, gas: false, brake: false, hand: false }); held.clear(); document.querySelectorAll('.btn.on').forEach(e => e.classList.remove('on')); $('stick').classList.remove('live'); }
const held = new Set<string>();

export function initInput(onPause: () => void) {
  const pad = $('pad'), stick = $('stick'), knob = $('knob');
  const setKnob = (x: number, y: number) => (knob.style.transform = `translate(${x}px,${y}px)`);
  const look = (dx: number, dy: number, touch: boolean) => { const k = touch ? 0.0062 : 0.004; inp.lx += dx * k; inp.ly += dy * k * 0.75; };

  pad.addEventListener('pointerdown', e => {
    if (e.pointerType === 'touch' && !touched) { touched = true; document.body.classList.add('touch'); }
    e.preventDefault(); try { pad.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
    if (e.pointerType !== 'mouse' && e.clientX < innerWidth * 0.46 && stickId < 0) {
      stickId = e.pointerId; sx = clamp(e.clientX, 70, innerWidth); sy = clamp(e.clientY, 70, innerHeight - 66); stick.style.left = sx + 'px'; stick.style.top = sy + 'px'; stick.classList.add('live'); setKnob(0, 0);
    } else if (lookId < 0) { lookId = e.pointerId; lx = e.clientX; ly = e.clientY; }
  });
  pad.addEventListener('pointermove', e => {
    if (e.pointerId === stickId) {
      let dx = e.clientX - sx, dy = e.clientY - sy; const d = Math.hypot(dx, dy);
      if (d > R * 1.5) { sx += dx * (1 - (R * 1.5) / d); sy += dy * (1 - (R * 1.5) / d); stick.style.left = sx + 'px'; stick.style.top = sy + 'px'; dx = e.clientX - sx; dy = e.clientY - sy; }   // the stick follows a thumb that drifts
      const l = Math.hypot(dx, dy) || 1, k = Math.min(1, l / R); stickX = (dx / l) * k; stickY = (-dy / l) * k; setKnob(stickX * R, -stickY * R);
    } else if (e.pointerId === lookId) { look(e.clientX - lx, e.clientY - ly, e.pointerType !== 'mouse'); lx = e.clientX; ly = e.clientY; }
  });
  const end = (e: PointerEvent) => { if (e.pointerId === stickId) { stickId = -1; stickX = stickY = 0; stick.classList.remove('live'); stick.style.left = stick.style.top = ''; setKnob(0, 0); } if (e.pointerId === lookId) lookId = -1; };
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) pad.addEventListener(t, end);

  // Buttons: held ones also steer the camera when the thumb slides, so you can aim while firing
  for (const b of document.querySelectorAll<HTMLElement>('.btn,.tool')) {
    const k = b.dataset.k!, tap = b.dataset.tap !== undefined; let bx = 0, by = 0, id = -1;
    b.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); if (id >= 0) return; id = e.pointerId; bx = e.clientX; by = e.clientY; try { b.setPointerCapture(id); } catch { /* ignore */ } b.classList.add('on'); if (tap) (inp as unknown as Record<string, boolean>)[k] = true; else held.add(k); });
    b.addEventListener('pointermove', e => { if (e.pointerId !== id || k !== 'fire') return; look(e.clientX - bx, e.clientY - by, true); bx = e.clientX; by = e.clientY; });
    const up = (e: PointerEvent) => { if (e.pointerId !== id) return; id = -1; b.classList.remove('on'); held.delete(k); };
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) b.addEventListener(t, up);
  }
  addEventListener('keydown', e => {
    if (e.repeat || e.metaKey || e.ctrlKey) return; const c = e.code; keys.add(c);
    if (c === 'Escape' || c === 'KeyM' || c === 'KeyP') onPause(); if (G.mode !== 'play') return;
    if (c === 'Space' || c === 'KeyE') inp.tap = true; if (c === 'KeyF') inp.enter = true; if (c === 'KeyE') inp.act = true; if (c === 'KeyT') inp.switch = true; if (c === 'KeyQ') inp.swap = true; if (c === 'KeyH') inp.horn = true;
    if (c === 'Space' || c.startsWith('Arrow')) e.preventDefault();
  });
  addEventListener('keyup', e => keys.delete(e.code)); addEventListener('blur', releaseAll);
  for (const t of ['contextmenu', 'selectstart', 'gesturestart', 'dblclick']) document.addEventListener(t, e => e.preventDefault());
}

export function readInput() {
  const k = (...c: string[]) => c.some(x => keys.has(x)), car = !!G.player.car;
  const kx = (k('KeyD', 'ArrowRight') ? 1 : 0) - (k('KeyA', 'ArrowLeft') ? 1 : 0), ky = (k('KeyW', 'ArrowUp') ? 1 : 0) - (k('KeyS', 'ArrowDown') ? 1 : 0), slow = k('ShiftLeft', 'ShiftRight') ? 0.5 : 1;
  inp.mx = stickX || (kx * (car ? 0.85 : slow)) / (kx && ky && !car ? 1.414 : 1); inp.my = stickY || (ky * slow) / (kx && ky ? 1.414 : 1);
  inp.gas = held.has('gas') || (car && ky > 0); inp.brake = held.has('brake') || (car && ky < 0); inp.hand = held.has('hand') || (car && k('Space')); inp.fire = held.has('fire') || k('KeyJ') || (!car && k('Space'));
}
