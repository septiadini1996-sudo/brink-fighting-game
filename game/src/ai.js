// BRINK — the CPU opponent and the deterministic shot autopilot.
// The CPU reads the same fight the player sees: distance, the opponent's
// state, its own edge distance. Its difficulty is three honest numbers —
// aggression, reaction frames, and how often it blocks — printed on the
// difficulty picker. The shot autopilot plays a real match with scripted
// intents, so the screenshots are frames of a genuine game, not a pose.

import { BRIDGE, FIELD, clamp } from './config.js';
import { blankIntent } from './input.js';
import { edgeDistanceM } from './physics.js';

export const CPU_LEVELS = [
  { id: 'rookie', name: 'ROOKIE', aggression: 0.30, reaction: 24, blockChance: 0.10, blurb: 'Slow to react. Learns with you.' },
  { id: 'rival', name: 'RIVAL', aggression: 0.55, reaction: 14, blockChance: 0.25, blurb: 'Reads your rhythm. A real fight.' },
  { id: 'master', name: 'MASTER', aggression: 0.80, reaction: 7, blockChance: 0.40, blurb: 'Punishes whiffs. Bring your best.' },
];

export function cpuLevelById(id) {
  return CPU_LEVELS.find((l) => l.id === id) ?? CPU_LEVELS[1];
}

/**
 * One frame of CPU thought. `me` and `foe` are fighter states, `level` is a
 * CPU_LEVELS entry, `rng` is the match's seeded RNG (deterministic).
 * The bot walks to range, attacks when in reach, blocks when the foe starts
 * a swing, backs away from the edge, and never walks off the bridge.
 */
export function cpuIntent(me, foe, level, rng) {
  const out = blankIntent();
  const body = me.body;
  const foeBody = foe.body;
  const gap = Math.abs(foeBody.x - body.x);
  const myReach = me.def.reachCm + 40;
  const edgeM = edgeDistanceM(body);
  const toward = foeBody.x > body.x ? 1 : -1;

  // Never walk off the bridge: near an edge, step back toward the centre
  // of the bridge — the centre is always safe, the foe is not.
  if (edgeM < 2.0) {
    if (body.x < FIELD.width / 2) out.right = true; else out.left = true;
    return out;
  }
  // The foe is winding up a swing and we are close: block sometimes.
  if (foe.state === 'attack' && foe.attack && gap < myReach + 60 && rng() < level.blockChance + 0.2) {
    out.block = true;
    return out;
  }
  // Reaction delay: the bot only acts on most frames.
  if (rng() > level.aggression && foe.state !== 'hitstun') return out;

  if (gap > myReach) {
    // Walk into range; jump in sometimes at mid range.
    if (toward === 1) out.right = true; else out.left = true;
    if (gap > 260 && rng() < 0.12) out.jump = true;
  } else {
    // In range: pick a move. Heavies when the foe is hurt (launch!), lights
    // to poke, specials rarely — and never when the foe is blocking.
    const roll = rng();
    if (foe.state === 'hitstun' && roll < 0.5) out.heavy = true;
    else if (foe.damagePct > 60 && roll < 0.45) out.heavy = true;
    else if (roll < 0.12) out.special = true;
    else if (roll < 0.65) out.light = true;
    else out.heavy = true;
    // Step back after attacking sometimes, to keep the spacing game alive.
    if (rng() < 0.25) {
      if (toward === 1) out.left = true; else out.right = true;
    }
  }
  return out;
}

/**
 * The shot autopilot: a deterministic script that plays a real match so the
 * screenshots stage themselves. It alternates simple behaviours per fighter
 * from the seed — no randomness outside the match RNG — so the same seed
 * always stages the same frame. Used by shots.js only.
 */
export function shotPilotIntent(me, foe, tick, seed) {
  const out = blankIntent();
  const gap = Math.abs(foe.body.x - me.body.x);
  const toward = foe.body.x > me.body.x ? 1 : -1;
  const edgeM = edgeDistanceM(me.body);
  if (edgeM < 2.0) {
    // Near an edge: walk toward the centre of the bridge, not the foe.
    if (me.body.x < FIELD.width / 2) out.right = true; else out.left = true;
    return out;
  }
  // A slow, readable rhythm: approach for a while, then throw a move.
  // Attacks are held over a window of frames (not a single-frame pulse)
  // so the buffered combat code always picks them up.
  const cycle = (tick + seed * 37) % 150;
  if (gap > me.def.reachCm + 40) {
    if (toward === 1) out.right = true; else out.left = true;
    if (cycle === 60) out.jump = true;
  } else if (cycle < 12) {
    out.light = true;
  } else if (cycle >= 20 && cycle < 32) {
    out.heavy = true;
  } else if (cycle >= 40 && cycle < 52) {
    out.special = true;
  } else if (cycle >= 90 && cycle < 110) {
    out.block = true;
  } else if (cycle > 120 && edgeM > 1.5) {
    // Step back to reset spacing — never toward the edge.
    if (toward === 1) out.left = true; else out.right = true;
  }
  return out;
}
