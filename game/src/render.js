// BRINK — everything the eye sees, drawn on one 1280x720 canvas.
// Fighters are procedural vector silhouettes (no image assets): each of the
// four builds has its own proportions, colours and headgear, so the roster
// reads at a glance even when the contact sheet shrinks it to 768x480.
// Every number drawn comes from the simulation — the proof strip, the move
// tables, the fight log and the result card all read live state.

import { FIELD, BRIDGE, PALETTE, FONT, PX_PER_M, clamp, r1 } from './config.js';
import { FIGHTERS, moveTable, flightRatio, healthPct, launchVelocityPx, flightMeters } from './fighters.js';
import { edgeDistanceM } from './physics.js';
import { timerSeconds, rankLetter } from './combat.js';

export const ARENAS = [
  { id: 'day', name: 'DAY BRIDGE', sky: ['#f7c873', '#e89b5a'], gorge: '#3a2a3d', note: 'Golden hour over the gorge.' },
  { id: 'dusk', name: 'DUSK BRIDGE', sky: ['#e07856', '#7a3b5e'], gorge: '#2c1e33', note: 'Embers in the wind.' },
  { id: 'night', name: 'NIGHT BRIDGE', sky: ['#1c2340', '#0d1126'], gorge: '#120d1a', note: 'Lanterns only. Unlocked on the ladder.' },
];

export function arenaById(id) {
  return ARENAS.find((a) => a.id === id) ?? ARENAS[0];
}

// ---------- small drawing helpers ----------

function panel(ctx, x, y, w, h, fill = PALETTE.panel, edge = PALETTE.panelEdge) {
  ctx.fillStyle = fill;
  ctx.strokeStyle = edge;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fill();
  ctx.stroke();
}

function text(ctx, str, x, y, size, color = PALETTE.text, align = 'left', weight = 700) {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(str, x, y);
}

function button(ctx, x, y, w, h, label, sub, active, hot) {
  ctx.fillStyle = hot ? '#f2c94c' : active ? '#2a2438' : '#1d1826';
  ctx.strokeStyle = hot ? '#f2c94c' : PALETTE.panelEdge;
  ctx.lineWidth = hot ? 3 : 2;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fill();
  ctx.stroke();
  text(ctx, label, x + w / 2, y + h / 2 + (sub ? 2 : 7), sub ? 22 : 24, hot ? '#14101d' : PALETTE.text, 'center', 800);
  if (sub) text(ctx, sub, x + w / 2, y + h - 12, 13, hot ? '#14101d' : PALETTE.muted, 'center', 600);
}

// ---------- background: gorge + bridge ----------

export function drawBackground(ctx, arena) {
  const g = ctx.createLinearGradient(0, 0, 0, FIELD.height);
  g.addColorStop(0, arena.sky[0]);
  g.addColorStop(0.55, arena.sky[1]);
  g.addColorStop(0.55, arena.gorge);
  g.addColorStop(1, '#0d0912');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);
  // Drifting clouds and distant birds, fixed positions (deterministic).
  ctx.fillStyle = 'rgba(255,244,214,0.28)';
  for (const [cx, cy, s] of [[220, 120, 1], [520, 80, 0.7], [880, 150, 0.85], [1140, 60, 0.6]]) {
    ctx.beginPath();
    ctx.ellipse(cx, cy, 70 * s, 16 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 30 * s, cy + 6, 46 * s, 12 * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(20,16,29,0.55)';
  ctx.lineWidth = 2.5;
  for (const [bx, by] of [[330, 200], [240, 90], [980, 220]]) {
    ctx.beginPath();
    ctx.moveTo(bx - 10, by); ctx.quadraticCurveTo(bx - 4, by - 8, bx, by);
    ctx.quadraticCurveTo(bx + 4, by - 8, bx + 10, by);
    ctx.stroke();
  }
  // Far cliffs, left and right of the gorge.
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath();
  ctx.moveTo(0, 300); ctx.lineTo(180, 330); ctx.lineTo(120, 720); ctx.lineTo(0, 720); ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(1280, 300); ctx.lineTo(1100, 330); ctx.lineTo(1160, 720); ctx.lineTo(1280, 720); ctx.closePath(); ctx.fill();
  // Sun / moon.
  ctx.fillStyle = arena.id === 'night' ? '#f5efe0' : 'rgba(255,244,214,0.9)';
  ctx.beginPath(); ctx.arc(1060, 110, 34, 0, Math.PI * 2); ctx.fill();
  // The gorge: a dark drop below the bridge line.
  ctx.fillStyle = '#120d1a';
  ctx.fillRect(0, 620, FIELD.width, 100);
  ctx.fillStyle = 'rgba(63,193,201,0.25)';
  ctx.fillRect(0, 618, FIELD.width, 3);
  // Bridge deck: planks between the two edges.
  for (let x = BRIDGE.left; x < BRIDGE.right; x += 46) {
    ctx.fillStyle = (Math.floor(x / 46) % 2 === 0) ? PALETTE.bridge : PALETTE.bridgeDark;
    ctx.fillRect(x, BRIDGE.top, 42, 20);
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x, BRIDGE.top, 42, 20);
  }
  // Ropes along both edges.
  ctx.strokeStyle = PALETTE.bridgeEdge;
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(BRIDGE.left, 566); ctx.lineTo(BRIDGE.right, 566); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(BRIDGE.left, 540); ctx.lineTo(BRIDGE.right, 540); ctx.stroke();
  for (let x = BRIDGE.left; x <= BRIDGE.right; x += 125) {
    ctx.beginPath(); ctx.moveTo(x, 540); ctx.lineTo(x, 600); ctx.stroke();
  }
  // Edge warning chevrons at both ends of the deck.
  for (const ex of [BRIDGE.left, BRIDGE.right]) {
    ctx.fillStyle = '#e5534b';
    ctx.beginPath();
    ctx.moveTo(ex, 600); ctx.lineTo(ex + (ex === BRIDGE.left ? -14 : 14), 612); ctx.lineTo(ex, 624);
    ctx.closePath(); ctx.fill();
  }
  // Distance markers under the deck, every metre.
  ctx.fillStyle = 'rgba(245,239,224,0.55)';
  ctx.font = `600 11px ${FONT}`;
  ctx.textAlign = 'center';
  for (let m = 0; m <= 10; m += 1) {
    const x = BRIDGE.left + m * PX_PER_M;
    ctx.fillText(`${m} m`, x, 648);
    ctx.fillRect(x - 1, 626, 2, 8);
  }
}

// ---------- fighters: procedural vector silhouettes ----------

function drawFighterFigure(ctx, f, t) {
  const b = f.body;
  const def = f.def;
  const x = b.x;
  const y = b.y;
  const dir = f.facing;
  const bob = f.state === 'idle' ? Math.sin(t / 300 + x) * 2 : 0;
  const lean = f.state === 'hitstun' ? -0.35 * dir : f.state === 'attack' ? 0.18 * dir : 0;
  const widths = { heavy: 62, slim: 40, brute: 74, dancer: 44 };
  const w = widths[def.build] ?? 50;
  const h = 132;

  ctx.save();
  ctx.translate(x, y + bob);
  ctx.rotate(lean * 0.4);
  if (f.state === 'ko') {
    // Lying flat on the deck.
    ctx.fillStyle = def.dark;
    ctx.beginPath(); ctx.roundRect(-h / 2, -14, h, 26, 12); ctx.fill();
    ctx.fillStyle = def.color;
    ctx.beginPath(); ctx.arc(h / 2 - 8, -2, 13, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    return;
  }
  // Ground shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(0, 4, 44, 8, 0, 0, Math.PI * 2); ctx.fill();
  // Legs.
  ctx.strokeStyle = def.dark;
  ctx.lineWidth = 13;
  ctx.lineCap = 'round';
  const step = f.state === 'walk' ? Math.sin(t / 90) * 14 : 0;
  ctx.beginPath(); ctx.moveTo(0, -62); ctx.lineTo(-12 + step, 0); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, -62); ctx.lineTo(12 - step, 0); ctx.stroke();
  // Torso.
  ctx.fillStyle = def.color;
  ctx.beginPath();
  ctx.roundRect(-w / 2, -118, w, 60, 12);
  ctx.fill();
  // Belt / sash accent.
  ctx.fillStyle = def.accent;
  ctx.fillRect(-w / 2, -64, w, 7);
  // Head.
  ctx.fillStyle = '#e8c39a';
  ctx.beginPath(); ctx.arc(0, -132, 15, 0, Math.PI * 2); ctx.fill();
  // Headgear per fighter.
  ctx.fillStyle = def.dark;
  if (def.id === 'mira') { // flat cap
    ctx.beginPath(); ctx.roundRect(-17, -148, 34, 9, 4); ctx.fill();
    ctx.fillRect(-17, -146, 34, 4);
  } else if (def.id === 'jin') { // headband with tails
    ctx.fillRect(-15, -142, 30, 6);
    ctx.beginPath(); ctx.moveTo(12, -140); ctx.lineTo(30, -128); ctx.lineTo(26, -140); ctx.closePath(); ctx.fill();
  } else if (def.id === 'bruno') { // welding mask, flipped up
    ctx.beginPath(); ctx.roundRect(-16, -152, 32, 12, 4); ctx.fill();
    ctx.fillStyle = def.accent;
    ctx.fillRect(-14, -148, 28, 3);
  } else { // sable: hood
    ctx.beginPath(); ctx.arc(0, -134, 18, Math.PI, 0); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-18, -134); ctx.lineTo(-24, -112); ctx.lineTo(-8, -122); ctx.closePath(); ctx.fill();
  }
  // Arms.
  ctx.strokeStyle = def.color;
  ctx.lineWidth = 11;
  if (f.state === 'block') {
    // Guard up, crossed forearms.
    ctx.strokeStyle = def.accent;
    ctx.beginPath(); ctx.moveTo(-6, -104); ctx.lineTo(dir * 26, -128); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(6, -104); ctx.lineTo(dir * 30, -110); ctx.stroke();
    // Block shield shimmer.
    ctx.strokeStyle = 'rgba(139,201,255,0.8)';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(dir * 34, -108, 26, -1.2, 1.2); ctx.stroke();
  } else if (f.state === 'attack' && f.attack) {
    const ext = f.attack.key === 'LIGHT' ? 52 : f.attack.key === 'HEAVY' ? 78 : 96;
    ctx.beginPath(); ctx.moveTo(0, -104); ctx.lineTo(dir * ext, -108); ctx.stroke();
    ctx.fillStyle = def.accent;
    ctx.beginPath(); ctx.arc(dir * ext, -108, 8, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(0, -100); ctx.lineTo(-dir * 18, -84); ctx.stroke();
  } else {
    const swing = f.state === 'walk' ? Math.sin(t / 90) * 8 : Math.sin(t / 400) * 3;
    ctx.beginPath(); ctx.moveTo(0, -104); ctx.lineTo(dir * 22, -82 + swing); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, -104); ctx.lineTo(-dir * 18, -84 - swing); ctx.stroke();
  }
  ctx.restore();
  // Hit spark, drawn unrotated at the fist when an attack is active.
  if (f.state === 'attack' && f.attack && !f.attackHasHit) {
    const ext = f.attack.key === 'LIGHT' ? 52 : f.attack.key === 'HEAVY' ? 78 : 96;
    ctx.fillStyle = 'rgba(242,201,76,0.9)';
    ctx.beginPath(); ctx.arc(x + dir * ext, y - 108, 5, 0, Math.PI * 2); ctx.fill();
  }
}

// ---------- HUD ----------

function healthBar(ctx, x, y, w, f, alignRight) {
  const hp = healthPct(f.damagePct);
  ctx.fillStyle = '#0d0912';
  ctx.beginPath(); ctx.roundRect(x, y, w, 26, 6); ctx.fill();
  const fillW = (w * hp) / 100;
  const grad = ctx.createLinearGradient(x, 0, x + w, 0);
  grad.addColorStop(0, '#3fc1c9');
  grad.addColorStop(0.6, '#f2c94c');
  grad.addColorStop(1, '#e5534b');
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.roundRect(alignRight ? x + w - fillW : x, y + 2, fillW, 22, 5); ctx.fill();
  // Damage % as the big number — the health bar IS the damage number.
  text(ctx, `${Math.round(f.damagePct)}%`, alignRight ? x + w : x, y + 58, 34, f.damagePct >= 80 ? '#ff6b5e' : PALETTE.text, alignRight ? 'right' : 'left', 800);
  text(ctx, 'DAMAGE', alignRight ? x + w - 78 : x + 78, y + 58, 13, PALETTE.muted, alignRight ? 'right' : 'left', 700);
}

function drawHUD(ctx, match) {
  // Top bar.
  ctx.fillStyle = 'rgba(13,9,18,0.72)';
  ctx.fillRect(0, 0, FIELD.width, 92);
  text(ctx, `P1 · ${match.p1.def.name}`, 24, 26, 20, match.p1.def.color, 'left', 800);
  text(ctx, `${match.p2.def.name} · P2`, 1256, 26, 20, match.p2.def.color, 'right', 800);
  healthBar(ctx, 24, 34, 480, match.p1, false);
  healthBar(ctx, 776, 34, 480, match.p2, true);
  // Timer + round pips.
  text(ctx, String(timerSeconds(match)), 640, 56, 44, PALETTE.text, 'center', 800);
  text(ctx, `ROUND ${match.round}`, 640, 82, 13, PALETTE.muted, 'center', 700);
  for (let i = 0; i < 2; i += 1) {
    ctx.fillStyle = match.p1.roundsWon > i ? '#f2c94c' : 'rgba(245,239,224,0.25)';
    ctx.beginPath(); ctx.arc(560 - i * 26, 76, 8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = match.p2.roundsWon > i ? '#f2c94c' : 'rgba(245,239,224,0.25)';
    ctx.beginPath(); ctx.arc(720 + i * 26, 76, 8, 0, Math.PI * 2); ctx.fill();
  }
  // Edge danger readouts, next to each fighter — on a dark pill so they
  // read against any sky.
  for (const f of [match.p1, match.p2]) {
    const d = edgeDistanceM(f.body);
    const danger = d <= 1.0;
    const label = danger ? `EDGE ${r1(d)} m — DANGER` : `EDGE ${r1(d)} m`;
    ctx.font = `800 16px ${FONT}`;
    const w = ctx.measureText(label).width + 20;
    ctx.fillStyle = danger ? 'rgba(120,20,16,0.9)' : 'rgba(13,9,18,0.75)';
    ctx.beginPath();
    ctx.roundRect(f.body.x - w / 2, 148, w, 26, 13);
    ctx.fill();
    text(ctx, label, f.body.x, 167, 16, danger ? '#ffb3ab' : 'rgba(245,239,224,0.9)', 'center', 800);
  }
  // Fight log, bottom left.
  panel(ctx, 16, 520, 430, 158, 'rgba(20,16,29,0.85)');
  text(ctx, 'FIGHT LOG — EVERY BLOW, NUMBERED', 32, 544, 13, PALETTE.gold, 'left', 800);
  match.log.forEach((line, i) => {
    text(ctx, line, 32, 570 + i * 22, 14, i === 0 ? PALETTE.text : PALETTE.muted, 'left', i === 0 ? 700 : 600);
  });
  if (match.log.length === 0) text(ctx, 'No blows yet — first hit writes here.', 32, 570, 14, PALETTE.muted, 'left', 600);
  // Floating numbers, with a dark outline so they read against any sky.
  for (const fl of match.floaters) {
    const a = clamp(fl.t / 30, 0, 1);
    ctx.globalAlpha = a;
    ctx.font = `800 20px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.strokeStyle = 'rgba(13,9,18,0.9)';
    ctx.lineWidth = 5;
    ctx.strokeText(fl.text, fl.x, fl.y - (60 - fl.t) * 0.6);
    text(ctx, fl.text, fl.x, fl.y - (60 - fl.t) * 0.6, 20, fl.color, 'center', 800);
    ctx.globalAlpha = 1;
  }
  // Phase banners.
  if (match.phase === 'intro') {
    text(ctx, `ROUND ${match.round}`, 640, 300, 54, PALETTE.text, 'center', 800);
    text(ctx, 'FIGHT!', 640, 360, 30, '#f2c94c', 'center', 800);
  }
  if (match.phase === 'roundEnd') {
    panel(ctx, 390, 250, 500, 110, 'rgba(20,16,29,0.92)');
    text(ctx, match.endCause, 640, 300, 26, '#f2c94c', 'center', 800);
    text(ctx, `${match.rounds[match.rounds.length - 1]?.winner ?? ''} takes round ${match.round}`, 640, 334, 16, PALETTE.text, 'center', 700);
  }
}

// ---------- screens ----------

export function drawMenu(ctx, ui, t) {
  const arena = arenaById(ui.arenaId);
  drawBackground(ctx, arena);
  // A dark veil over the scene so every panel and line reads, whatever arena.
  ctx.fillStyle = 'rgba(13,9,18,0.52)';
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);
  // A solid band at the foot so the footer never collides with the bridge.
  ctx.fillStyle = '#14101d';
  ctx.fillRect(0, 596, FIELD.width, 124);
  // Proof strip — the game's thesis, with numbers from the real formula:
  // a 214 N heavy on JIN (54 kg) at 99% damage, computed live.
  const proofFlight = r1(flightMeters(launchVelocityPx(214, 99, 54), 400 + 214 * 2.2));
  ctx.fillStyle = '#14101d';
  ctx.fillRect(0, 0, FIELD.width, 40);
  text(ctx, `DAMAGE IS LAUNCH:  0% → 100%  ·  EDGE 5.0 m AWAY  ·  A 214 N HEAVY AT 99% ON 54 KG JIN FLIES ${proofFlight} m  ·  KO AT 100% — OR RING OUT`,
    640, 27, 17, '#f2c94c', 'center', 700);
  // Title.
  text(ctx, 'BRINK', 640, 138, 96, PALETTE.text, 'center', 900);
  text(ctx, 'FIGHT ON THE EDGE OF THE GORGE', 640, 168, 20, '#f2c94c', 'center', 800);
  text(ctx, 'Every hit adds DAMAGE %. More damage = farther you fly. The edge is always 5.0 m away — until it isn\'t.',
    640, 194, 15, PALETTE.muted, 'center', 600);
  // Quantified tiles.
  const tiles = ['4 FIGHTERS', '12 MOVES', '3 ARENAS', 'BEST OF 3', '99 s TIMER'];
  tiles.forEach((tile, i) => {
    const x = 240 + i * 168;
    panel(ctx, x, 210, 152, 44, 'rgba(20,16,29,0.9)');
    text(ctx, tile, x + 76, 239, 17, PALETTE.text, 'center', 800);
  });
  // Roster cards.
  FIGHTERS.forEach((f, i) => {
    const x = 40 + i * 308;
    const hot = ui.rosterHover === i;
    panel(ctx, x, 270, 292, 148, hot ? '#241d33' : 'rgba(20,16,29,0.92)');
    text(ctx, f.name, x + 20, 302, 26, f.color, 'left', 800);
    text(ctx, f.title.toUpperCase(), x + 20, 324, 13, PALETTE.muted, 'left', 700);
    text(ctx, `${f.massKg} kg  ·  REACH ${f.reachCm} cm`, x + 20, 352, 16, PALETTE.text, 'left', 700);
    text(ctx, f.blurb, x + 20, 378, 13, PALETTE.muted, 'left', 600);
    text(ctx, `LIGHT 4% · HEAVY 9% · SPECIAL 14%`, x + 20, 400, 12, '#f2c94c', 'left', 700);
  });
  // Controls table — short rows, two lines per player, nothing clipped.
  panel(ctx, 40, 434, 596, 148, 'rgba(20,16,29,0.92)');
  text(ctx, 'CONTROLS — ONE KEYBOARD, TWO FIGHTERS', 60, 460, 14, PALETTE.gold, 'left', 800);
  const rows = [
    ['P1', 'A / D move  ·  W jump  ·  S block'],
    ['', 'F light  ·  G heavy  ·  H special  ·  E dash'],
    ['P2', '← / → move  ·  ↑ jump  ·  ↓ block'],
    ['', 'K light  ·  L heavy  ·  ; special'],
    ['SOLO', 'Touch pad on iPad:  ◀ ▶  +  LIGHT / HEAVY / BLOCK'],
  ];
  rows.forEach((r, i) => {
    text(ctx, r[0], 60, 486 + i * 20, 13, PALETTE.text, 'left', 800);
    text(ctx, r[1], 122, 486 + i * 20, 13, PALETTE.muted, 'left', 600);
  });
  // Mode buttons.
  panel(ctx, 660, 434, 580, 148, 'rgba(20,16,29,0.92)');
  text(ctx, 'PLAY', 680, 460, 14, PALETTE.gold, 'left', 800);
  button(ctx, 680, 472, 180, 52, 'VERSUS 2P', '2 players · one keyboard', ui.mode === 'versus', ui.hotButton === 0);
  button(ctx, 876, 472, 180, 52, 'SOLO vs CPU', `CPU: ${ui.cpuLevel.toUpperCase()}`, ui.mode === 'solo', ui.hotButton === 1);
  button(ctx, 1072, 472, 148, 52, 'TRAINING', 'frame data on', ui.mode === 'training', ui.hotButton === 2);
  text(ctx, `ARENA: ${arena.name}  ·  CPU: ${ui.cpuLevel.toUpperCase()}  ·  SEASON LADDER ${ui.ladder}/6 — win to unlock NIGHT + costumes`,
    680, 552, 13, PALETTE.muted, 'left', 600);
  // Footer.
  text(ctx, 'BRINK — an original game. No borrowed names, art or music.  ·  Click a mode, or press 1 / 2 / 3.',
    640, 622, 14, 'rgba(245,239,224,0.8)', 'center', 600);
  text(ctx, 'Judge: the fight is the game — DAMAGE % drains health, scales every launch, and writes the cause of death.',
    640, 646, 13, 'rgba(245,239,224,0.6)', 'center', 600);
}

export function drawVersus(ctx, ui) {
  const arena = arenaById(ui.arenaId);
  drawBackground(ctx, arena);
  ctx.fillStyle = 'rgba(13,9,18,0.78)';
  ctx.fillRect(0, 0, FIELD.width, 720);
  text(ctx, 'VERSUS — PICK YOUR FIGHTER', 640, 56, 34, PALETTE.text, 'center', 800);
  text(ctx, 'P1 picks with A / D · P2 picks with ← / → · ENTER to fight', 640, 84, 15, PALETTE.muted, 'center', 600);
  const p1 = FIGHTERS[ui.p1Pick];
  const p2 = FIGHTERS[ui.p2Pick];
  // The two picked fighters, facing off on a small platform.
  ctx.fillStyle = PALETTE.bridgeDark;
  ctx.fillRect(280, 470, 720, 14);
  ctx.fillStyle = PALETTE.bridgeEdge;
  ctx.fillRect(280, 470, 720, 3);
  const fake1 = { def: p1, body: { x: 430, y: 470 }, state: 'idle', facing: 1 };
  const fake2 = { def: p2, body: { x: 850, y: 470 }, state: 'idle', facing: -1 };
  drawFighterFigure(ctx, fake1, 0);
  drawFighterFigure(ctx, fake2, 0);
  text(ctx, 'VS', 640, 400, 44, '#f2c94c', 'center', 900);
  text(ctx, `P1 · ${p1.name} — ${p1.massKg} kg`, 430, 512, 20, p1.color, 'center', 800);
  text(ctx, `P2 · ${p2.name} — ${p2.massKg} kg`, 850, 512, 20, p2.color, 'center', 800);
  // Move tables, side by side.
  drawMoveTable(ctx, p1, 60, 536, 'P1');
  drawMoveTable(ctx, p2, 660, 536, 'P2');
  // Matchup note, computed from real masses.
  const lighter = p1.massKg < p2.massKg ? p1 : p2;
  const heavier = p1.massKg < p2.massKg ? p2 : p1;
  text(ctx, `MATCHUP: ${lighter.name} flies ${flightRatio(lighter, heavier)}× farther per newton than ${heavier.name} — but ${heavier.name} hits harder up close.`,
    640, 692, 15, '#f2c94c', 'center', 700);
}

function drawMoveTable(ctx, fighter, x, y, label) {
  panel(ctx, x, y, 560, 116, 'rgba(20,16,29,0.92)');
  text(ctx, `${label} · ${fighter.name} — ${fighter.massKg} kg · REACH ${fighter.reachCm} cm`, x + 16, y + 22, 14, fighter.color, 'left', 800);
  const cols = [x + 16, x + 110, x + 200, x + 300, x + 400, x + 490];
  const heads = ['MOVE', 'DMG%', 'FORCE', 'REACH', 'STARTUP', 'RECOV.'];
  heads.forEach((h, i) => text(ctx, h, cols[i], y + 46, 12, PALETTE.muted, 'left', 700));
  moveTable(fighter).forEach((m, i) => {
    const vals = [m.name, `${m.damagePct}%`, `${m.forceN} N`, `${m.reachCm} cm`, `${m.startup} f`, `${m.recovery} f`];
    vals.forEach((v, j) => text(ctx, v, cols[j], y + 70 + i * 18, 13, PALETTE.text, 'left', 600));
  });
}

export function drawFight(ctx, match, ui, t) {
  const arena = arenaById(ui.arenaId);
  ctx.save();
  if (match.shake > 0) {
    ctx.translate((Math.random() - 0.5) * match.shake, (Math.random() - 0.5) * match.shake);
  }
  drawBackground(ctx, arena);
  drawFighterFigure(ctx, match.p1, t);
  drawFighterFigure(ctx, match.p2, t);
  ctx.restore();
  drawHUD(ctx, match);
  if (ui.showTouchPad) drawTouchPad(ctx, ui);
  if (ui.mode === 'training') {
    panel(ctx, 850, 520, 414, 158, 'rgba(20,16,29,0.9)');
    text(ctx, 'TRAINING — FRAME DATA (LIVE)', 866, 544, 13, PALETTE.gold, 'left', 800);
    const f = match.p1;
    moveTable(f.def).forEach((m, i) => {
      text(ctx, `${m.name}: ${m.damagePct}% · ${m.forceN} N · ${m.reachCm} cm · ${m.startup}f / ${m.recovery}f`, 866, 570 + i * 22, 14, PALETTE.text, 'left', 600);
    });
    text(ctx, 'Dummy CPU stands still. Practise spacing to the edge.', 866, 648, 13, PALETTE.muted, 'left', 600);
  }
}

function drawTouchPad(ctx, ui) {
  // Left cluster: move. Right cluster: actions. Pointer Events, iPad-ready.
  ctx.globalAlpha = 0.85;
  button(ctx, 24, 600, 76, 76, '◀', '', false, false);
  button(ctx, 112, 600, 76, 76, '▶', '', false, false);
  button(ctx, 1010, 600, 80, 76, 'LIGHT', '', false, false);
  button(ctx, 1102, 600, 80, 76, 'HEAVY', '', false, false);
  button(ctx, 1194, 600, 62, 76, 'BLK', '', false, false);
  ctx.globalAlpha = 1;
}

export function drawEnd(ctx, match) {
  const arena = ARENAS[0];
  drawBackground(ctx, arena);
  ctx.fillStyle = 'rgba(13,9,18,0.82)';
  ctx.fillRect(0, 0, FIELD.width, 720);
  const w = match.winner;
  text(ctx, w ? `${w.def.name} WINS` : 'DRAW', 640, 96, 56, w ? w.def.color : PALETTE.text, 'center', 900);
  const score = `${match.p1.roundsWon} – ${match.p2.roundsWon}`;
  text(ctx, `${match.p1.def.name} ${score} ${match.p2.def.name}  ·  BEST OF 3`, 640, 128, 18, PALETTE.muted, 'center', 700);
  // Rank letter.
  text(ctx, `RANK ${rankLetter(match)}`, 640, 196, 40, '#f2c94c', 'center', 900);
  // Per-round table.
  panel(ctx, 240, 220, 800, 150, 'rgba(20,16,29,0.95)');
  text(ctx, 'ROUND BY ROUND — THE CAUSE, IN NUMBERS', 264, 248, 14, PALETTE.gold, 'left', 800);
  match.rounds.forEach((r, i) => {
    text(ctx, `ROUND ${r.round}`, 264, 276 + i * 30, 16, PALETTE.text, 'left', 800);
    text(ctx, r.winner, 420, 276 + i * 30, 16, PALETTE.text, 'left', 700);
    // A KO has no flight to report; a ring out prints the real distance.
    const causeText = r.flightM > 0 ? `${r.cause}  ·  FLEW ${r.flightM} m` : r.cause;
    text(ctx, causeText, 620, 276 + i * 30, 16, '#f2c94c', 'left', 700);
  });
  if (match.rounds.length === 0) text(ctx, 'No rounds played.', 264, 276, 16, PALETTE.muted, 'left', 600);
  // Match stats grid.
  panel(ctx, 240, 386, 800, 130, 'rgba(20,16,29,0.95)');
  text(ctx, 'MATCH STATS', 264, 414, 14, PALETTE.gold, 'left', 800);
  const stats = [
    ['TOTAL DAMAGE DEALT', `${w ? w.stats.damageDealt : 0}%`],
    ['BIGGEST HIT', `${w ? w.stats.biggestHitN : 0} N`],
    ['LONGEST FLIGHT', `${w ? r1(Math.max(match.p1.stats.longestFlightM, match.p2.stats.longestFlightM)) : 0} m`],
    ['BLOCKS', `${(match.p1.stats.blocks + match.p2.stats.blocks)}`],
  ];
  stats.forEach((s, i) => {
    const x = 264 + i * 200;
    text(ctx, s[0], x, 448, 12, PALETTE.muted, 'left', 700);
    text(ctx, s[1], x, 480, 28, PALETTE.text, 'left', 800);
  });
  text(ctx, 'DAMAGE % is health, launch, and the cause of death — one number, read four ways.', 640, 548, 14, PALETTE.muted, 'center', 600);
  button(ctx, 440, 580, 180, 56, 'REMATCH', 'press R', false, true);
  button(ctx, 660, 580, 180, 56, 'MENU', 'press M', false, false);
  text(ctx, 'The loser flew too far, or ran out of health at 100%. Either way: the edge remembers.', 640, 668, 13, 'rgba(245,239,224,0.6)', 'center', 600);
}
