// BRINK — the screenshot scenes behind ?shot=title|versus|fight|end.
// Each scene plays the real rules forward from a fresh match for a fixed
// number of steps, steered by the shot autopilot (ai.js), so the frame is
// what a short game really looks like and the same seed always gives the
// same frame. No pose is faked: the mid-fight frame is a real hitstop, the
// end frame is a real finished match.

import { STEP, makeRng } from './config.js';
import { FIGHTERS } from './fighters.js';
import { makeMatch, stepMatch, PHASE_MATCH_END } from './combat.js';
import { shotPilotIntent } from './ai.js';
import { blankIntent } from './input.js';

export const SHOT_NAMES = ['title', 'versus', 'fight', 'end'];

/** The fighters each shot uses, picked from the seed. */
export function shotFighters(seed) {
  const a = FIGHTERS[seed % FIGHTERS.length];
  const b = FIGHTERS[(seed + 1) % FIGHTERS.length];
  return [a.id, b.id];
}

/**
 * Stage a shot: build the app state for the named scene. Returns
 * { screen, match, ui } in the same shape main.js uses, so the renderer
 * draws exactly what a player would see.
 */
export function stageShot(name, seed) {
  const rng = makeRng(seed * 7919 + 13);
  const [p1, p2] = shotFighters(seed);
  if (name === 'versus') {
    return {
      screen: 'versus',
      match: null,
      ui: {
        mode: 'versus', arenaId: 'day', cpuLevel: 'rival', ladder: 2,
        p1Pick: seed % FIGHTERS.length, p2Pick: (seed + 1) % FIGHTERS.length,
        hotButton: -1, rosterHover: -1, showTouchPad: false,
      },
    };
  }
  if (name === 'title') {
    return {
      screen: 'menu',
      match: null,
      ui: {
        mode: 'versus', arenaId: 'day', cpuLevel: 'rival', ladder: 2,
        p1Pick: 0, p2Pick: 1, hotButton: 0, rosterHover: 0, showTouchPad: false,
      },
    };
  }
  // fight / end: play a real match with the autopilot on both sides.
  const match = makeMatch(p1, p2, rng);
  let tick = 0;
  const maxTicks = name === 'end' ? 60 * 600 : 60 * 26;
  let lastHitTick = -1;
  for (; tick < maxTicks; tick += 1) {
    if (match.phase === PHASE_MATCH_END) break;
    const i1 = shotPilotIntent(match.p1, match.p2, tick, seed);
    const i2 = shotPilotIntent(match.p2, match.p1, tick + 60, seed + 5);
    // The fight shot wants a visible hit: freeze the frame right inside a
    // hitstop, shortly after a HEAVY or SPECIAL landed — the big numbers.
    if (name === 'fight' && match.hitstop > 0 && match.phase === 'fight'
      && match.log.length > 0 && /HEAVY|SPECIAL/.test(match.log[0])) {
      lastHitTick = tick;
      break;
    }
    stepMatch(match, { p1: i1, p2: i2 });
  }
  if (name === 'fight') {
    // If no hitstop was caught (a quiet match), force one more exchange:
    // step until a hit lands, then stop inside its hitstop.
    if (lastHitTick < 0) {
      for (let extra = 0; extra < 60 * 60; extra += 1) {
        const i1 = shotPilotIntent(match.p1, match.p2, tick + extra, seed);
        const i2 = shotPilotIntent(match.p2, match.p1, tick + extra + 60, seed + 5);
        stepMatch(match, { p1: i1, p2: i2 });
        if (match.hitstop > 0 && match.phase === 'fight' && match.log.length > 0
          && /HEAVY|SPECIAL/.test(match.log[0])) break;
        if (match.phase === PHASE_MATCH_END) break;
      }
    }
  }
  return {
    screen: match.phase === PHASE_MATCH_END ? 'end' : 'fight',
    match,
    ui: {
      mode: 'versus', arenaId: 'day', cpuLevel: 'rival', ladder: 2,
      p1Pick: 0, p2Pick: 1, hotButton: -1, rosterHover: -1, showTouchPad: false,
    },
  };
}
