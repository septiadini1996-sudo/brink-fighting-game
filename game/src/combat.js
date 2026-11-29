// BRINK — combat: the match state machine, hits, blocks, rounds, the timer.
// DAMAGE % is the one number that rules everything: it drains the health bar
// (HP = 100 - DAMAGE %), it scales the launch of the next hit, it prints as
// the flying number of every blow, and it writes the cause of death on the
// result card. Nothing here is cosmetic: the numbers on screen come from
// these fields.

import {
  BRIDGE, FIELD, PX_PER_M, STEP, TIMER_SECONDS, ROUNDS_TO_WIN,
  CHIP_DAMAGE, clamp, r1,
} from './config.js';
import {
  fighterById, moveByKey, moveTable, launchVelocityPx, flightMeters,
  hitstopFrames, healthPct,
} from './fighters.js';
import { makeBody, stepBody, launchBody, jumpBody, walkBody, attackReaches, edgeDistanceM, separateBodies } from './physics.js';

export const PHASE_INTRO = 'intro';
export const PHASE_FIGHT = 'fight';
export const PHASE_ROUND_END = 'roundEnd';
export const PHASE_MATCH_END = 'matchEnd';

/** A fighter's live state inside a match. */
export function makeFighterState(fighterId, x, facing) {
  const def = fighterById(fighterId);
  return {
    def, body: makeBody(x, facing),
    damagePct: 0, roundsWon: 0,
    state: 'idle', // idle | walk | jump | attack | block | hitstun | ko
    stateT: 0, // frames left in the current state
    attack: null, // the move being performed, while attacking
    attackHasHit: false,
    blocking: false,
    facing,
    // Match statistics, all printed on the result card.
    stats: { damageDealt: 0, biggestHitN: 0, longestFlightM: 0, blocks: 0, hits: 0 },
  };
}

/** A full match: two fighters, best-of-3, a 99 s timer, a fight log. */
export function makeMatch(p1Id, p2Id, rng) {
  return {
    rng,
    p1: makeFighterState(p1Id, FIELD.width / 2 - 220, 1),
    p2: makeFighterState(p2Id, FIELD.width / 2 + 220, -1),
    round: 1,
    phase: PHASE_INTRO,
    phaseT: 90, // frames of ROUND 1 — FIGHT!
    timerFrames: TIMER_SECONDS * 60,
    hitstop: 0,
    shake: 0,
    log: [], // last 5 landed blows, newest first
    rounds: [], // per-round results: { round, winner, cause, damagePct, flightM }
    floaters: [], // flying numbers: { x, y, text, color, t }
    winner: null,
    endCause: '',
  };
}

function resetPositions(match) {
  match.p1.body = makeBody(FIELD.width / 2 - 220, 1);
  match.p2.body = makeBody(FIELD.width / 2 + 220, -1);
  for (const f of [match.p1, match.p2]) {
    f.state = 'idle'; f.stateT = 0; f.attack = null; f.blocking = false; f.facing = f === match.p1 ? 1 : -1;
    f.damagePct = 0; // a new round starts both fighters at 0% — health is per round
  }
  match.timerFrames = TIMER_SECONDS * 60;
  match.hitstop = 0;
  match.shake = 0;
  match.floaters = [];
}

function startRound(match) {
  resetPositions(match);
  match.phase = PHASE_INTRO;
  match.phaseT = 90;
}

function endRound(match, winner, cause, flightM) {
  const loser = winner === match.p1 ? match.p2 : match.p1;
  winner.roundsWon += 1;
  match.rounds.push({
    round: match.round,
    winner: winner.def.name,
    cause,
    damagePct: Math.round(loser.damagePct),
    flightM: r1(flightM ?? loser.body.flightMeters),
  });
  loser.state = 'ko';
  // The winner stops where they stand, in a neutral pose; the loser keeps
  // their launch arc only on a ring out — a KO crumples where they stand.
  winner.body.vx = 0;
  winner.state = 'idle';
  winner.attack = null;
  if (cause.startsWith('KO') || cause.startsWith('TIME')) {
    loser.body.vx = 0;
    loser.body.vy = 0;
    loser.body.onGround = true;
  }
  match.phase = PHASE_ROUND_END;
  match.phaseT = 150;
  match.endCause = cause;
  if (winner.roundsWon >= ROUNDS_TO_WIN) {
    match.winner = winner;
  }
}

function endMatch(match) {
  match.phase = PHASE_MATCH_END;
  match.phaseT = 0;
}

/** The timer, in whole seconds, for the HUD. */
export function timerSeconds(match) {
  return Math.max(0, Math.ceil(match.timerFrames / 60));
}

/** Add a line to the fight log (kept to 5, newest first). */
function logHit(match, text) {
  match.log.unshift(text);
  if (match.log.length > 5) match.log.length = 5;
}

function addFloater(match, x, y, text, color) {
  // Stack simultaneous numbers so they never print on top of each other.
  const stack = match.floaters.filter((fl) => Math.abs(fl.x - x) < 120).length;
  match.floaters.push({ x, y: y - stack * 26, text, color, t: 60 });
}

/**
 * Resolve one landed blow. `attacker` hit `victim` with `move`.
 * Blocked: chip damage, no launch, a block is counted. Clean: DAMAGE % rises,
 * the victim is launched by the formula, hitstop freezes the action, and the
 * blow is logged with its real numbers.
 */
export function applyHit(match, attacker, victim, move) {
  const blocked = victim.blocking && victim.state !== 'hitstun' && victim.body.onGround;
  if (blocked) {
    victim.damagePct = Math.min(100, victim.damagePct + CHIP_DAMAGE);
    victim.stats.blocks += 1;
    attacker.stats.hits += 1;
    addFloater(match, victim.body.x, victim.body.y - 150, `BLOCKED ${move.forceN} N · +${CHIP_DAMAGE}%`, '#8b93a3');
    logHit(match, `${attacker.def.name} ${move.name} — BLOCKED · ${move.forceN} N · chip +${CHIP_DAMAGE}%`);
    match.shake = Math.max(match.shake, 3);
    return 'blocked';
  }
  const before = victim.damagePct;
  victim.damagePct = Math.min(100, victim.damagePct + move.damagePct);
  attacker.stats.damageDealt += move.damagePct;
  attacker.stats.hits += 1;
  attacker.stats.biggestHitN = Math.max(attacker.stats.biggestHitN, move.forceN);
  const dir = victim.body.x >= attacker.body.x ? 1 : -1;
  const lvx = launchVelocityPx(move.forceN, victim.damagePct, victim.def.massKg) * dir;
  const lvy = -(400 + move.forceN * 2.2);
  launchBody(victim.body, lvx, lvy);
  const predictedM = r1(flightMeters(lvx, -lvy));
  victim.state = 'hitstun';
  victim.stateT = 10 + Math.round(move.forceN / 40);
  victim.attack = null;
  match.hitstop = hitstopFrames(move.forceN);
  match.shake = Math.max(match.shake, Math.round(move.forceN / 40));
  addFloater(match, victim.body.x, victim.body.y - 160, `${move.forceN} N · +${move.damagePct}% → ${Math.round(victim.damagePct)}% · ~${predictedM} m`, '#f2c94c');
  logHit(match, `${attacker.def.name} ${move.name} · ${move.forceN} N · +${move.damagePct}% → ${Math.round(victim.damagePct)}% · ~${predictedM} m`);
  return 'hit';
}

/** Try to start an attack for a fighter that is free to act. */
function tryAttack(f, intent) {
  if (f.state !== 'idle' && f.state !== 'walk') return;
  const key = intent.special ? 'SPECIAL' : intent.heavy ? 'HEAVY' : intent.light ? 'LIGHT' : null;
  if (!key) return;
  const move = moveByKey(f.def, key);
  f.attack = move;
  f.attackHasHit = false;
  f.state = 'attack';
  f.stateT = move.startup + move.active + move.recovery;
}

/** One fighter's step: movement, block, jump, dash, attack timing, hit test.
 * Returns a pending hit ({ attacker, victim, move }) when an attack is in
 * its active frames and in range — the caller resolves all pending hits
 * AFTER both fighters have stepped, so two swings on the same frame trade
 * instead of the first-stepped fighter always winning. */
function stepFighter(match, f, other, intent) {
  const body = f.body;
  f.facing = other.body.x >= body.x ? 1 : -1;
  f.blocking = false;
  if (f.state === 'ko') return null;
  if (f.state === 'hitstun') {
    if (--f.stateT <= 0) f.state = 'idle';
    return null;
  }
  if (f.state === 'attack') {
    const move = f.attack;
    const elapsed = move.startup + move.active + move.recovery - f.stateT;
    let pending = null;
    if (!f.attackHasHit && elapsed >= move.startup && elapsed < move.startup + move.active) {
      if (attackReaches(f.body, other.body, move.reachCm) && other.state !== 'ko') {
        f.attackHasHit = true;
        pending = { attacker: f, victim: other, move };
      }
    }
    if (--f.stateT <= 0) { f.state = 'idle'; f.attack = null; }
    return pending;
  }
  // Free to act. Airborne fighters keep their launch velocity — a knockback
  // arc is not cancelled by recovering from hitstun mid-air; they only get
  // slight air control. Grounded fighters walk, block, jump and attack.
  if (!body.onGround) {
    if (intent.left) body.vx -= 30;
    if (intent.right) body.vx += 30;
    f.state = 'jump';
    return null;
  }
  if (intent.block) {
    f.state = 'block';
    f.blocking = true;
    body.vx = 0;
    return null;
  }
  if (intent.jump) jumpBody(body, f.def.jumpV);
  if (intent.dash) {
    body.vx = f.facing * f.def.walkSpeed * 2.4;
    body.x += body.vx * STEP;
  } else if (intent.left || intent.right) {
    const dir = intent.left ? -1 : 1;
    walkBody(body, dir, f.def.walkSpeed);
    f.state = 'walk';
  } else {
    body.vx = 0;
    f.state = 'idle';
  }
  tryAttack(f, intent);
  return null;
}

/** One fixed step of the whole match. intents: { p1, p2 } from controllers/AI. */
export function stepMatch(match, intents) {
  // Floating numbers age out.
  for (const fl of match.floaters) fl.t -= 1;
  match.floaters = match.floaters.filter((fl) => fl.t > 0);
  if (match.shake > 0) match.shake -= 1;

  if (match.phase === PHASE_INTRO) {
    if (--match.phaseT <= 0) match.phase = PHASE_FIGHT;
    return;
  }
  if (match.phase === PHASE_ROUND_END) {
    // The loser keeps falling; the winner idles.
    stepBody(match.p1.body);
    stepBody(match.p2.body);
    if (--match.phaseT <= 0) {
      if (match.winner) endMatch(match);
      else { match.round += 1; startRound(match); }
    }
    return;
  }
  if (match.phase === PHASE_MATCH_END) return;

  // Hitstop freezes everything except its own countdown.
  if (match.hitstop > 0) {
    match.hitstop -= 1;
    return;
  }

  match.timerFrames -= 1;
  // Both fighters step first; pending hits resolve after, so a trade is a trade.
  const hit1 = stepFighter(match, match.p1, match.p2, intents.p1);
  const hit2 = stepFighter(match, match.p2, match.p1, intents.p2);
  if (hit1) applyHit(match, hit1.attacker, hit1.victim, hit1.move);
  if (hit2) applyHit(match, hit2.attacker, hit2.victim, hit2.move);
  separateBodies(match.p1.body, match.p2.body);
  const fell1 = stepBody(match.p1.body);
  const fell2 = stepBody(match.p2.body);
  // A landing ends a flight: record the real distance flown.
  for (const f of [match.p1, match.p2]) {
    if (f.body.flightMeters > 0) {
      f.stats.longestFlightM = Math.max(f.stats.longestFlightM, r1(f.body.flightMeters));
    }
  }

  // Ring out beats damage: whoever fell loses the round.
  if (fell1 === 'fell' && fell2 === 'fell') {
    // Both fell: the one with less damage takes it (a draw goes to the less hurt).
    const winner = match.p1.damagePct <= match.p2.damagePct ? match.p1 : match.p2;
    endRound(match, winner, `DOUBLE RING OUT — ${winner.def.name} LESS HURT`, 0);
    return;
  }
  if (fell1 === 'fell') {
    const flight = match.p1.body.flightMeters || r1(Math.abs(match.p1.body.x - (match.p1.body.flightStartX ?? match.p1.body.x)) / PX_PER_M);
    endRound(match, match.p2, `RING OUT AT ${Math.round(match.p1.damagePct)}%`, flight);
    return;
  }
  if (fell2 === 'fell') {
    const flight = match.p2.body.flightMeters || r1(Math.abs(match.p2.body.x - (match.p2.body.flightStartX ?? match.p2.body.x)) / PX_PER_M);
    endRound(match, match.p1, `RING OUT AT ${Math.round(match.p2.damagePct)}%`, flight);
    return;
  }
  // KO at 100% DAMAGE.
  if (match.p1.damagePct >= 100) {
    endRound(match, match.p2, 'KO AT 100%', 0);
    return;
  }
  if (match.p2.damagePct >= 100) {
    endRound(match, match.p1, 'KO AT 100%', 0);
    return;
  }
  // Time: the less damaged fighter takes the round.
  if (match.timerFrames <= 0) {
    if (match.p1.damagePct === match.p2.damagePct) {
      endRound(match, match.p1.damagePct <= match.p2.damagePct ? match.p1 : match.p2, 'TIME — DRAW, LESS HURT WINS', 0);
    } else if (match.p1.damagePct < match.p2.damagePct) {
      endRound(match, match.p1, `TIME — ${Math.round(match.p1.damagePct)}% vs ${Math.round(match.p2.damagePct)}%`, 0);
    } else {
      endRound(match, match.p2, `TIME — ${Math.round(match.p2.damagePct)}% vs ${Math.round(match.p1.damagePct)}%`, 0);
    }
  }
}

/** Rank letter for the match winner, from their real match numbers. */
export function rankLetter(match) {
  const w = match.winner;
  if (!w) return '—';
  const roundsLost = match.rounds.filter((r) => r.winner !== w.def.name).length;
  const dmg = w.stats.damageDealt;
  if (roundsLost === 0 && dmg >= 160) return 'S';
  if (roundsLost === 0) return 'A';
  if (dmg >= 120) return 'B';
  return 'C';
}

export { healthPct, moveTable, edgeDistanceM, BRIDGE };
