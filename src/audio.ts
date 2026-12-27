// Everything you hear is synthesised, so there are no audio files to download.
let ac: AudioContext | null = null, master: GainNode, noise: AudioBuffer, musicBus: GainNode;
let eng: { o: OscillatorNode; o2: OscillatorNode; f: BiquadFilterNode; g: GainNode } | null = null, siren: { o: OscillatorNode; g: GainNode } | null = null, skid: GainNode;
export const audio = { sound: true, music: true };

/** Must be called from a tap: browsers keep audio locked until then. */
export function startAudio() {
  try {
    if (ac) { void ac.resume(); return; }
    ac = new AudioContext(); void ac.resume();
    const comp = ac.createDynamicsCompressor(); master = ac.createGain(); master.gain.value = audio.sound ? 0.8 : 0; master.connect(comp).connect(ac.destination);
    noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 200; f.Q.value = 0.3; const g = ac.createGain(); g.gain.value = 0; f.connect(g).connect(master);
    const o = ac.createOscillator(), o2 = ac.createOscillator(); o.type = 'triangle'; o2.type = 'sine'; o.connect(f); o2.connect(f);   // soft waves: a hum, not a buzz
    o.start(); o2.start(); eng = { o, o2, f, g };
    const s = ac.createOscillator(), sg = ac.createGain(); s.type = 'triangle'; sg.gain.value = 0; s.connect(sg).connect(master); s.start(); siren = { o: s, g: sg };
    const n = ac.createBufferSource(); n.buffer = noise; n.loop = true; const nf = ac.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 1500; nf.Q.value = 3; skid = ac.createGain(); skid.gain.value = 0; n.connect(nf).connect(skid).connect(master); n.start();
    musicBus = ac.createGain(); musicBus.gain.value = audio.music ? 0.3 : 0; musicBus.connect(master); next = ac.currentTime + 0.1; window.setInterval(schedule, 120);
  } catch { ac = null; }
}
export function setAudio() { if (!ac) return; master.gain.value = audio.sound ? 0.8 : 0; musicBus.gain.value = audio.music ? 0.3 : 0; }
export function suspendAudio(off: boolean) { if (ac) void (off ? ac.suspend() : ac.resume()); }

function tone(f0: number, f1: number, dur: number, vol: number, type: OscillatorType = 'square', at = 0, bus: AudioNode = master) {
  if (!ac) return; const t = at || ac.currentTime, o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur); o.connect(g).connect(bus); o.start(t); o.stop(t + dur);
}
function hiss(freq: number, dur: number, vol: number, type: BiquadFilterType = 'lowpass', at = 0, bus: AudioNode = master) {
  if (!ac) return; const t = at || ac.currentTime, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noise; f.type = type; f.frequency.value = freq;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur); s.connect(f).connect(g).connect(bus); s.start(t, Math.random() * 0.5); s.stop(t + dur);
}
let lastCrash = 0;
export const sfx = {
  shot(w: string, d: number) { const v = 1 / (1 + d * 0.05); if (w === 'shotgun') { hiss(1400, 0.4, 0.9 * v); tone(130, 40, 0.22, 0.5 * v); } else if (w === 'smg') { hiss(2600, 0.1, 0.5 * v); tone(210, 70, 0.07, 0.25 * v); } else if (w === 'rifle' || w === 'lmg') { hiss(1900, 0.14, 0.55 * v); tone(150, 48, 0.1, 0.35 * v, 'triangle'); } else if (w === 'sniper' || w === 'revolver') { hiss(1500, 0.5, 0.8 * v); tone(120, 34, 0.26, 0.5 * v, 'triangle'); } else { hiss(2100, 0.2, 0.65 * v); tone(180, 50, 0.12, 0.35 * v); } },
  punch() { hiss(500, 0.12, 0.8); tone(120, 50, 0.1, 0.4, 'sine'); }, whoosh() { hiss(900, 0.14, 0.14, 'bandpass'); },
  crash(v: number) { if (!ac || !Number.isFinite(v) || ac.currentTime - lastCrash < 0.12) return; lastCrash = ac.currentTime; const k = Math.min(1, v / 18); hiss(900 + k * 1400, 0.15 + k * 0.35, 0.25 + k * 0.6); tone(90, 35, 0.2, 0.4 * k, 'triangle'); },
  rocket() { hiss(700, 0.9, 0.6, 'bandpass'); tone(200, 60, 0.4, 0.25, 'triangle'); },
  boom() { hiss(600, 1.3, 1.1); tone(90, 25, 0.9, 0.9, 'sine'); }, cash() { tone(880, 880, 0.07, 0.12); if (ac) tone(1318, 1318, 0.16, 0.12, 'square', ac.currentTime + 0.07); },
  tap() { tone(520, 420, 0.05, 0.08, 'triangle'); }, deny() { tone(160, 120, 0.16, 0.14); }, door() { hiss(420, 0.12, 0.5); }, horn(v = 1) { tone(392, 390, 0.32, 0.08 * v, 'sawtooth'); tone(494, 492, 0.32, 0.08 * v, 'sawtooth'); },
  win() { if (!ac) return; [523, 659, 784, 1046].forEach((f, i) => tone(f, f, 0.32, 0.13, 'triangle', ac!.currentTime + i * 0.11)); }, fail() { if (!ac) return; [330, 277, 220].forEach((f, i) => tone(f, f * 0.98, 0.4, 0.15, 'triangle', ac!.currentTime + i * 0.17)); },
  swap() { hiss(1200, 0.16, 0.16, 'bandpass'); tone(330, 660, 0.14, 0.08, 'triangle'); }, ping() { tone(1450, 1380, 0.3, 0.14, 'triangle'); hiss(3000, 0.05, 0.2); }, splash() { hiss(900, 0.6, 0.4); },
  star() { tone(700, 980, 0.18, 0.12); },
};
export function loops(engineOn: boolean, speed: number, max: number, throttle: number, sirenVol: number, slip: number) {
  if (!ac || !eng || !siren) return; const t = ac.currentTime, k = Math.min(1, speed / max), gear = k * 3.99;
  // Pitch climbs gently with speed and dips a little at each gear change; slow glides keep it from warbling
  const f = engineOn ? 52 + k * 46 + (gear % 1) * 12 : 45, load = Math.max(0, throttle);
  eng.o.frequency.setTargetAtTime(f, t, 0.16); eng.o2.frequency.setTargetAtTime(f * 2, t, 0.16); eng.f.frequency.setTargetAtTime(170 + k * 130 + load * 60, t, 0.2); eng.g.gain.setTargetAtTime(engineOn ? 0.05 + load * 0.025 : 0, t, 0.2);
  siren.o.frequency.setTargetAtTime(720 + Math.sin(t * 5.2) * 260, t, 0.02); siren.g.gain.setTargetAtTime(sirenVol * 0.09, t, 0.15); skid.gain.setTargetAtTime(Math.min(0.32, slip), t, 0.05);
}

/* A slow funk loop that fades up on its own bus: bass, drums and electric-piano chords. */
let next = 0, step = 0; const BPM = 98, S = 60 / BPM / 4, hz = (n: number) => 440 * 2 ** ((n - 69) / 12);
const CH = [[33, [57, 60, 64, 67]], [38, [57, 60, 65, 69]], [31, [55, 59, 62, 65]], [36, [55, 59, 64, 67]], [33, [57, 60, 64, 67]], [29, [53, 57, 60, 64]], [28, [56, 59, 62, 64]], [28, [56, 59, 62, 67]]] as [number, number[]][];
const BASS = [0, -1, -1, 12, -1, 0, -1, 7, -1, 10, 0, -1, 12, -1, 7, -1];
function schedule() {
  if (!ac || ac.state !== 'running') return; if (next < ac.currentTime) next = ac.currentTime + 0.05;
  while (next < ac.currentTime + 0.3) {
    if (audio.music) {
      const bar = Math.floor(step / 16), i = step % 16, [r, ch] = CH[bar % CH.length], t = next + (i % 2 ? S * 0.14 : 0);
      if (BASS[i] >= 0) tone(hz(r + BASS[i]), hz(r + BASS[i]) * 0.99, 0.19, 0.55, 'triangle', t, musicBus);
      if (i === 0 || i === 7 || i === 10) { tone(130, 42, 0.17, 0.9, 'sine', t, musicBus); } if (i === 4 || i === 12) hiss(1800, 0.15, 0.5, 'bandpass', t, musicBus);
      hiss(8000, i % 4 === 2 ? 0.1 : 0.03, i % 2 ? 0.07 : 0.13, 'highpass', t, musicBus);
      if (i === 0 || i === 6 || i === 11) for (const n of ch) tone(hz(n), hz(n), i ? 0.16 : 0.7, 0.09, 'triangle', t, musicBus);
      if (bar % 8 > 3 && i % 3 === 0) tone(hz(ch[(i / 3) % 4 | 0] + 12), hz(ch[(i / 3) % 4 | 0] + 12), 0.2, 0.05, 'square', t, musicBus);
    }
    next += S; step++;
  }
}
