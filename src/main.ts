import '@fontsource/shrikhand/latin-400.css';
import '@fontsource/barlow-condensed/latin-500.css';
import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-700.css';
import './style.css';
import { startAudio, suspendAudio } from './audio';
import { drawCars, initCars } from './cars';
import { G, addLots, mirrorView, beginPlay, addCar, addGang, cam, enterCar, explode, freshSave, hurt, hurtCar, markers, joinPartner, loadSave, switchLead, pos, step, titleCamera, writeSave } from './game';
import { camera, drawCash, env, initFx, initGfx, renderer, resize, scene, tuneQuality, updateEnv, updateFx } from './gfx';
import { initInput, inp, readInput } from './input';
import { ACTIVITIES, event, forceEvent, initActivities, resetActivities, updateActivities } from './activities';
import { abandon, inJob, updateJobs } from './jobs';
import { pushOut } from './collide';
import { drawView, enter, leave, rooms } from './rooms';
import { updatePhone } from './phone';
import { MISSIONS, nextMission } from './story';
import { edges, floorY, nodes, surfaceY } from './roads';
import { drawPeople, initPeople, stockUp } from './people';
import * as ui from './ui';
import { reach } from './window';
import { buildCity, updateSignals } from './world';

const $ = (id: string) => document.getElementById(id)!;

function boot() {
  try { initGfx($('view') as HTMLCanvasElement); } catch { $('fail').hidden = false; $('start').hidden = true; return; }
  buildCity(scene); addLots(); initFx(); initPeople(); initCars(); initActivities();
  const saved = loadSave(); if (saved) { G.save = saved; $('go').textContent = 'Continue'; $('fresh').hidden = false; }
  ui.initUi(() => { abandon(); begin(false); }); initInput(() => { if (G.mode === 'play' || G.mode === 'menu') ui.togglePause(); });

  const begin = (resume: boolean) => {
    startAudio(); if (!resume) G.save = freshSave(); resetActivities(); beginPlay(G.save); ui.redrawMap(); $('title').hidden = true; $('hud').hidden = false;
    if (!G.save.jobs.length) ui.say('Dee, by phone', 'Heard you just got off the bus. Come by the diner, I might have something. Follow the red mark on your map.');
  };
  $('go').onclick = () => begin(!!saved); $('fresh').onclick = () => begin(false);
  addEventListener('resize', resize); window.visualViewport?.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', () => { suspendAudio(document.hidden); if (document.hidden) { writeSave(); if (G.mode === 'play') ui.togglePause(); } }); addEventListener('pagehide', writeSave);
  env.t = 0.05; let last = performance.now(), title = 0, saveT = 0;

  const frame = (now: number) => {
    const raw = Math.min((now - last) / 1000, 0.5); last = now; tick(Math.min(raw, 0.05)); tuneQuality(raw); requestAnimationFrame(frame);
  };
  function tick(dt: number) {
    if (G.mode === 'title') { stockUp(); title += dt; titleCamera(title); updateSignals(dt); updateEnv(dt * 0.4, 10, 200, 12); }
    else {
      readInput();
      if (G.mode === 'menu' && G.mirror) { mirrorView(dt); updateEnv(0, G.player.x, G.player.z, G.player.y); const w = G.player.weapon; G.player.weapon = 'fists'; drawPeople([G.player], G.player.x, G.player.z); G.player.weapon = w; }
      if (G.mode !== 'menu') {
        // Long frames are split so fast cars never skip through walls
        if (G.slow) dt *= 0.3; const n = dt > 0.022 ? 2 : 1; for (let i = 0; i < n && (G.mode as string) !== 'menu'; i++) { step(dt / n); updateJobs(dt / n); updateActivities(dt / n); }
        updateSignals(dt); updateFx(dt); updatePhone(dt); ui.updateUi(dt); saveT += dt; if (saveT > 15 && !inJob()) { saveT = 0; writeSave(); }
        const p = pos(); updateEnv(dt, p.x, p.z, p.y); stockUp(); drawPeople(G.people, p.x, p.z, G.scope ? G.player : null); drawCars(G.cars, G.time); drawCash(G.drops, G.time);
      }
    }
    if (G.room) { drawView(); reach(60); } else reach(2600); renderer.render(scene, camera);
  }
  if (import.meta.env.DEV || location.hash === '#test') Object.assign(window, { game: { G, tick, ui, env, renderer, camera, begin, markers, enterCar, hurt, hurtCar, inp, inJob, abandon, rooms, enter, leave, pushOut, gang: addGang, MISSIONS, nextMission, ACTIVITIES, event, forceEvent, switchLead, joinPartner, scene, cam, explode, show: drawPeople, addCar, floorY, edges, nodes, surfaceY } });
  requestAnimationFrame(frame);
}
// Canvas labels need the fonts, so give them a moment (but never block the game on them)
const faces = ['600 20px "Barlow Condensed"', '700 20px "Barlow Condensed"', '20px Shrikhand'].map(f => document.fonts.load(f));
void Promise.race([Promise.allSettled(faces), new Promise(r => setTimeout(r, 1500))]).then(boot);
