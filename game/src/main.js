// BRINK — the app: screens, the fixed-step loop, keyboard, touch, shots.
// Screens: menu → versus (fighter pick) → fight → end. A ?shot= query
// stages a deterministic screenshot scene instead of starting the loop, and
// sets window.__shotReady when the frame is drawn. The game runs on a fixed
// 1/60 step whatever the display's rate, so a match plays the same on every
// machine; two runs of the same seed are byte-identical in outcome.

import { FIELD, STEP, makeRng } from './config.js';
import { FIGHTERS } from './fighters.js';
import { makeMatch, stepMatch, PHASE_MATCH_END } from './combat.js';
import { makeVersusControllers, TouchController, isTouchDevice, blankIntent } from './input.js';
import { cpuIntent, cpuLevelById } from './ai.js';
import { drawMenu, drawVersus, drawFight, drawEnd, arenaById } from './render.js';
import { unlockAudio, sfxSelect, sfxMove, sfxHit, sfxBlock, sfxRoundEnd } from './audio.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');

/** Scale the 1280x720 playfield to the window, letterboxed. */
function fitCanvas() {
  const scale = Math.min(window.innerWidth / FIELD.width, window.innerHeight / FIELD.height);
  canvas.width = FIELD.width;
  canvas.height = FIELD.height;
  canvas.style.width = `${Math.floor(FIELD.width * scale)}px`;
  canvas.style.height = `${Math.floor(FIELD.height * scale)}px`;
}
window.addEventListener('resize', fitCanvas);
fitCanvas();

/** The app state: one screen at a time, plus the live match when fighting. */
const app = {
  screen: 'menu', // menu | versus | fight | end
  match: null,
  ui: {
    mode: 'versus', arenaId: 'day', cpuLevel: 'rival', ladder: 2,
    p1Pick: 0, p2Pick: 1, hotButton: 0, rosterHover: -1,
    showTouchPad: false,
  },
  seed: 20261129,
};

const versusKeys = makeVersusControllers();
const touch = new TouchController();
let cpuRng = makeRng(app.seed);
let lastLogLength = 0;
let lastPhase = null;

function setStatus(text) {
  if (statusEl) statusEl.textContent = text;
}

/** Start a match: versus (2P keyboard), solo vs CPU, or training dummy. */
function startMatch() {
  const p1 = FIGHTERS[app.ui.p1Pick].id;
  const p2 = FIGHTERS[app.ui.p2Pick].id;
  cpuRng = makeRng(app.seed + app.ui.p1Pick * 31 + app.ui.p2Pick * 17);
  app.match = makeMatch(p1, p2, cpuRng);
  app.screen = 'fight';
  lastLogLength = 0;
  lastPhase = null;
  app.ui.showTouchPad = isTouchDevice() && app.ui.mode !== 'versus';
  setStatus(`Fight! ${FIGHTERS[app.ui.p1Pick].name} versus ${FIGHTERS[app.ui.p2Pick].name}. Best of 3, 99 seconds.`);
  sfxSelect();
}

/** Back to the menu. */
function toMenu() {
  app.screen = 'menu';
  app.match = null;
  app.ui.showTouchPad = false;
  setStatus('BRINK menu. Choose a mode.');
}

/** One frame of the live game: read intents, step the match, play sounds. */
function frame(now) {
  if (app.screen !== 'fight' || !app.match) return;
  const match = app.match;
  let i1;
  let i2;
  if (app.ui.mode === 'versus') {
    i1 = versusKeys.p1.read();
    i2 = versusKeys.p2.read();
  } else if (app.ui.mode === 'solo') {
    i1 = app.ui.showTouchPad ? touch.read() : versusKeys.p1.read();
    i2 = cpuIntent(match.p2, match.p1, cpuLevelById(app.ui.cpuLevel), cpuRng);
  } else {
    // Training: the dummy stands still; P1 practises with frame data on.
    i1 = app.ui.showTouchPad ? touch.read() : versusKeys.p1.read();
    i2 = blankIntent();
  }
  const beforeLog = match.log.length;
  const beforePhase = match.phase;
  stepMatch(match, { p1: i1, p2: i2 });
  // Sounds for what just happened: a new log line is a landed blow.
  if (match.log.length > beforeLog) {
    const line = match.log[0];
    if (line.includes('BLOCKED')) sfxBlock();
    else {
      const m = line.match(/(\d+) N/);
      sfxHit(m ? Number(m[1]) : 120);
    }
  }
  if (beforePhase !== 'roundEnd' && match.phase === 'roundEnd') sfxRoundEnd();
  if (match.phase === PHASE_MATCH_END && app.screen === 'fight') {
    app.screen = 'end';
    setStatus(`${match.winner ? match.winner.def.name : 'Nobody'} wins the match.`);
  }
  lastLogLength = match.log.length;
  lastPhase = match.phase;
}

// ---------- rendering ----------

function draw(now) {
  ctx.clearRect(0, 0, FIELD.width, FIELD.height);
  if (app.screen === 'menu') drawMenu(ctx, app.ui, now);
  else if (app.screen === 'versus') drawVersus(ctx, app.ui);
  else if (app.screen === 'fight' && app.match) drawFight(ctx, app.match, app.ui, now);
  else if (app.screen === 'end' && app.match) drawEnd(ctx, app.match);
}

// ---------- the loop: fixed steps, render each animation frame ----------

let last = 0;
let acc = 0;
function loop(now) {
  if (app.screen === 'fight') {
    if (last === 0) last = now;
    acc += Math.min(100, now - last);
    last = now;
    while (acc >= STEP * 1000) {
      frame(now);
      acc -= STEP * 1000;
    }
  }
  draw(now);
  requestAnimationFrame(loop);
}

// ---------- keyboard ----------

window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  unlockAudio();
  const inVersusKeys = versusKeys.p1.onKeyDown(e.code) || versusKeys.p2.onKeyDown(e.code);
  if (inVersusKeys && app.screen === 'fight') e.preventDefault();
  if (app.screen === 'menu') {
    if (e.code === 'Digit1') { app.ui.mode = 'versus'; app.screen = 'versus'; sfxMove(); }
    else if (e.code === 'Digit2') { app.ui.mode = 'solo'; app.screen = 'versus'; sfxMove(); }
    else if (e.code === 'Digit3') { app.ui.mode = 'training'; app.screen = 'versus'; sfxMove(); }
    else if (e.code === 'KeyA' || e.code === 'ArrowLeft') { app.ui.arenaId = cycleArena(-1); sfxMove(); }
    else if (e.code === 'KeyD' || e.code === 'ArrowRight') { app.ui.arenaId = cycleArena(1); sfxMove(); }
  } else if (app.screen === 'versus') {
    if (e.code === 'KeyA') { app.ui.p1Pick = (app.ui.p1Pick + FIGHTERS.length - 1) % FIGHTERS.length; sfxMove(); }
    else if (e.code === 'KeyD') { app.ui.p1Pick = (app.ui.p1Pick + 1) % FIGHTERS.length; sfxMove(); }
    else if (e.code === 'ArrowLeft') { app.ui.p2Pick = (app.ui.p2Pick + FIGHTERS.length - 1) % FIGHTERS.length; sfxMove(); }
    else if (e.code === 'ArrowRight') { app.ui.p2Pick = (app.ui.p2Pick + 1) % FIGHTERS.length; sfxMove(); }
    else if (e.code === 'Enter') startMatch();
    else if (e.code === 'Escape') toMenu();
  } else if (app.screen === 'end') {
    if (e.code === 'KeyR') startMatch();
    else if (e.code === 'KeyM' || e.code === 'Escape') toMenu();
  }
});

window.addEventListener('keyup', (e) => {
  versusKeys.p1.onKeyUp(e.code);
  versusKeys.p2.onKeyUp(e.code);
});

function cycleArena(dir) {
  const ids = ['day', 'dusk', 'night'];
  const i = ids.indexOf(app.ui.arenaId);
  return ids[(i + dir + ids.length) % ids.length];
}

// ---------- mouse: menu buttons and fighter picks ----------

function canvasPos(e) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (e.clientX - rect.left) * (FIELD.width / rect.width),
    y: (e.clientY - rect.top) * (FIELD.height / rect.height),
  };
}

canvas.addEventListener('click', (e) => {
  unlockAudio();
  const p = canvasPos(e);
  if (app.screen === 'menu') {
    // Mode buttons row.
    if (p.y >= 472 && p.y <= 524) {
      if (p.x >= 680 && p.x <= 860) { app.ui.mode = 'versus'; app.screen = 'versus'; }
      else if (p.x >= 876 && p.x <= 1056) { app.ui.mode = 'solo'; app.screen = 'versus'; }
      else if (p.x >= 1072 && p.x <= 1220) { app.ui.mode = 'training'; app.screen = 'versus'; }
      sfxSelect();
      return;
    }
    // Roster cards: click to preview that fighter as P1.
    if (p.y >= 270 && p.y <= 418) {
      const i = Math.floor((p.x - 40) / 308);
      if (i >= 0 && i < 4) { app.ui.p1Pick = i; app.ui.rosterHover = i; sfxMove(); }
    }
  } else if (app.screen === 'versus') {
    if (p.y >= 536) { startMatch(); return; }
  } else if (app.screen === 'end') {
    if (p.y >= 580 && p.y <= 636) {
      if (p.x >= 440 && p.x <= 620) startMatch();
      else if (p.x >= 660 && p.x <= 840) toMenu();
    }
  }
});

// ---------- touch pad: Pointer Events on the drawn buttons ----------

const PAD_BUTTONS = [
  { intent: 'left', x: 24, y: 600, w: 76, h: 76 },
  { intent: 'right', x: 112, y: 600, w: 76, h: 76 },
  { intent: 'light', x: 1010, y: 600, w: 80, h: 76 },
  { intent: 'heavy', x: 1102, y: 600, w: 80, h: 76 },
  { intent: 'block', x: 1194, y: 600, w: 62, h: 76 },
];

function padButtonAt(p) {
  return PAD_BUTTONS.find((b) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h);
}

canvas.addEventListener('pointerdown', (e) => {
  unlockAudio();
  if (app.screen !== 'fight' || !app.ui.showTouchPad) return;
  const b = padButtonAt(canvasPos(e));
  if (b) {
    e.preventDefault();
    touch.press(b.intent);
    canvas.setPointerCapture?.(e.pointerId);
  }
});
canvas.addEventListener('pointerup', (e) => {
  if (app.screen !== 'fight' || !app.ui.showTouchPad) return;
  const b = padButtonAt(canvasPos(e));
  if (b) touch.release(b.intent);
});
canvas.addEventListener('pointercancel', () => touch.clear());

// ---------- boot: shot staging or the live game ----------

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seed = Number(params.get('seed') ?? '7') || 7;

if (shot) {
  // Deterministic screenshot scene: stage it, draw once, signal readiness.
  const staged = stageShot(shot, seed);
  app.screen = staged.screen;
  app.match = staged.match;
  app.ui = { ...app.ui, ...staged.ui };
  draw(0);
  window.__shotReady = true;
  setStatus(`BRINK screenshot scene: ${shot}, seed ${seed}.`);
} else {
  app.ui.showTouchPad = isTouchDevice();
  requestAnimationFrame(loop);
}
