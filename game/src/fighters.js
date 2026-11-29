// BRINK — the four fighters and their move tables.
// Every number here is printed somewhere on screen (roster cards, the versus
// move tables, the fight log), and every number is what the combat code uses:
// nothing on screen is a pasted label. Mass enters the launch formula for real,
// so a light fighter really does fly farther per newton than a heavy one.

import { clamp } from './config.js';

/**
 * A fighter definition. reachCm is the fighter's arm+weapon reach; the moves
 * below scale from it. walkSpeed is px/s; jumpV is px/s of launch velocity.
 */
export const FIGHTERS = [
  {
    id: 'mira', name: 'MIRA', title: 'Dockworker',
    massKg: 92, reachCm: 118, walkSpeed: 300, jumpV: 980,
    color: '#e5534b', dark: '#8e2f2a', accent: '#f2c94c',
    blurb: 'Slow, heavy, hits like a crane hook.',
    // Silhouette: broad shoulders, flat cap, heavy coat.
    build: 'heavy',
  },
  {
    id: 'jin', name: 'JIN', title: 'Kite Monk',
    massKg: 54, reachCm: 96, walkSpeed: 460, jumpV: 1120,
    color: '#3fc1c9', dark: '#1d6f76', accent: '#f5efe0',
    blurb: 'Fast, light, floats — and flies far.',
    build: 'slim',
  },
  {
    id: 'bruno', name: 'BRUNO', title: 'Welder',
    massKg: 110, reachCm: 108, walkSpeed: 260, jumpV: 900,
    color: '#f2994a', dark: '#8a4d16', accent: '#3fc1c9',
    blurb: 'The anvil. Almost impossible to launch.',
    build: 'brute',
  },
  {
    id: 'sable', name: 'SABLE', title: 'Knife Dancer',
    massKg: 63, reachCm: 104, walkSpeed: 420, jumpV: 1060,
    color: '#9b7ede', dark: '#543d8f', accent: '#f2c94c',
    blurb: 'Quick slashes, long dancer\'s reach.',
    build: 'dancer',
  },
];

export function fighterById(id) {
  return FIGHTERS.find((f) => f.id === id) ?? FIGHTERS[0];
}

/**
 * The three attacks every fighter owns. damagePct is added to the victim's
 * DAMAGE %; forceN is the launch force in newtons; reachCm is the strike's
 * range; startup/recovery are frames at 60 fps. A fighter's own reach and a
 * per-move multiplier shape each row, so the printed table and the hit test
 * always agree.
 */
export function moveTable(fighter) {
  const r = fighter.reachCm;
  return [
    {
      key: 'LIGHT', name: 'LIGHT', damagePct: 4, forceN: 120,
      reachCm: Math.round(r * 0.85), startup: 5, active: 3, recovery: 9,
      note: 'Quick jab. Safe.',
    },
    {
      key: 'HEAVY', name: 'HEAVY', damagePct: 9, forceN: 214,
      reachCm: Math.round(r * 1.0), startup: 11, active: 4, recovery: 18,
      note: 'Big swing. Launches.',
    },
    {
      key: 'SPECIAL', name: 'SPECIAL', damagePct: 14, forceN: 320,
      reachCm: Math.round(r * 1.15), startup: 18, active: 5, recovery: 28,
      note: 'Signature blow. Huge launch.',
    },
  ];
}

export function moveByKey(fighter, key) {
  return moveTable(fighter).find((m) => m.key === key);
}

/**
 * THE launch formula, the soul of BRINK. A hit's knockback velocity in px/s:
 * force scales with the victim's DAMAGE % (more damage = flies farther) and
 * divides by the victim's mass (heavier = flies less far). The constant is
 * tuned so a 214 N heavy at 120% on a 92 kg fighter flies about 6.4 m.
 */
export function launchVelocityPx(forceN, victimDamagePct, victimMassKg) {
  return forceN * (1 + victimDamagePct / 100) / victimMassKg * 95;
}

/** Predicted flight distance in metres from a launch velocity and jump arc. */
export function flightMeters(launchVx, launchVy) {
  // Air time of the knockback arc under gravity, then horizontal travel.
  const airTime = launchVy > 0 ? (2 * launchVy) / 2600 : 0.45;
  return (Math.abs(launchVx) * airTime) / 100;
}

/**
 * How many times farther fighter A flies than fighter B from the same newton:
 * the matchup note printed on the versus screen, computed from real masses.
 */
export function flightRatio(a, b) {
  return Math.round((b.massKg / a.massKg) * 10) / 10;
}

/** Hitstop frames for a hit, scaled by force: heavy hits freeze the action. */
export function hitstopFrames(forceN) {
  return clamp(Math.round(forceN / 55), 3, 6);
}

/** Damage % left as health: HP = 100 - DAMAGE %. KO at 100%. */
export function healthPct(damagePct) {
  return Math.max(0, 100 - damagePct);
}
