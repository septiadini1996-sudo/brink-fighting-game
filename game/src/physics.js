// BRINK — physics: positions, gravity, knockback arcs, and the edge.
// The bridge is 10 m wide (100 px = 1 m). A fighter whose centre passes a
// bridge end falls into the gorge: a ring out. Everything here is in the
// simulation's units; render.js only draws what this module decides.

import { BRIDGE, FIELD, GRAVITY, PX_PER_M, STEP, clamp } from './config.js';

/** A fighter's body in the world. x/y is the centre of the feet. */
export function makeBody(x, facing) {
  return {
    x, y: FIELD.groundY, vx: 0, vy: 0,
    width: 64, height: 132,
    facing, // 1 = faces right, -1 = faces left
    onGround: true, airborne: false,
    flightStartX: null, flightMeters: 0,
  };
}

/** Distance in metres from a body to its nearest bridge edge. */
export function edgeDistanceM(body) {
  const toLeft = (body.x - BRIDGE.left) / PX_PER_M;
  const toRight = (BRIDGE.right - body.x) / PX_PER_M;
  return Math.max(0, Math.min(toLeft, toRight));
}

/** True when the body is within 1 m of falling off the bridge. */
export function edgeDanger(body) {
  return edgeDistanceM(body) <= 1.0;
}

/**
 * Step one body one fixed step: apply velocity, gravity while airborne,
 * land on the bridge deck. Returns 'fell' when the body passed a bridge end
 * while at/below deck level — a ring out.
 */
export function stepBody(body) {
  body.x += body.vx * STEP;
  body.y += body.vy * STEP;
  if (!body.onGround) {
    body.vy += GRAVITY * STEP;
    if (body.y >= FIELD.groundY) {
      body.y = FIELD.groundY;
      body.vy = 0;
      body.onGround = true;
      if (body.flightStartX !== null) {
        body.flightMeters = Math.abs(body.x - body.flightStartX) / PX_PER_M;
        body.flightStartX = null;
      }
    }
  }
  if (body.onGround) {
    // Friction on the deck bleeds horizontal speed.
    body.vx *= Math.pow(0.02, STEP);
    if (Math.abs(body.vx) < 4) body.vx = 0;
  }
  // Past the end of the bridge at deck level: the gorge takes them. A body
  // that walks or slides past an end leaves the deck and falls.
  if (body.onGround && (body.x < BRIDGE.left || body.x > BRIDGE.right)) {
    body.onGround = false;
  }
  if (!body.onGround && body.y >= FIELD.groundY - 1 && (body.x < BRIDGE.left || body.x > BRIDGE.right)) {
    return 'fell';
  }
  return 'ok';
}

/** Launch a body into a knockback arc. Records where the flight began. */
export function launchBody(body, vx, vy) {
  body.vx = vx;
  body.vy = vy;
  body.onGround = false;
  body.airborne = true;
  body.flightStartX = body.x;
  body.flightMeters = 0;
}

/** A jump: straight up from the deck. */
export function jumpBody(body, jumpV) {
  if (!body.onGround) return false;
  body.vy = -jumpV;
  body.onGround = false;
  body.airborne = true;
  return true;
}

/** Walk toward a direction at a speed, only while on the ground and free. */
export function walkBody(body, dir, speed) {
  body.vx = clamp(dir * speed, -speed, speed);
  body.x = clamp(body.x, BRIDGE.left - 220, BRIDGE.right + 220);
}

/** Axis-aligned overlap test between two bodies, in pixels. */
export function bodiesOverlap(a, b) {
  return Math.abs(a.x - b.x) < (a.width + b.width) / 2
    && Math.abs((a.y - a.height / 2) - (b.y - b.height / 2)) < (a.height + b.height) / 2;
}

/**
 * Push two overlapping bodies apart so fighters can never walk through each
 * other. The push respects the bridge: a fighter already at the edge does
 * not move — the other one takes the whole push — so nobody is ever walked
 * off the bridge, only launched off it by a hit.
 */
export function separateBodies(a, b) {
  if (!bodiesOverlap(a, b)) return;
  const overlap = (a.width + b.width) / 2 - Math.abs(a.x - b.x);
  if (overlap <= 0) return;
  const dir = a.x < b.x ? -1 : 1;
  const aAtEdge = a.x - overlap <= BRIDGE.left || a.x + overlap >= BRIDGE.right;
  const bAtEdge = b.x - overlap <= BRIDGE.left || b.x + overlap >= BRIDGE.right;
  if (aAtEdge && !bAtEdge) {
    b.x -= dir * overlap;
  } else if (bAtEdge && !aAtEdge) {
    a.x += dir * overlap;
  } else {
    a.x += dir * (overlap / 2);
    b.x -= dir * (overlap / 2);
  }
}

/**
 * Does an attack from `attacker` reach `victim`? The strike's range is the
 * move's reach in cm converted to px (1 cm = 1 px at this scale: the reach
 * numbers on screen are the hit test), plus the fighters' half-widths.
 */
export function attackReaches(attacker, victim, reachCm) {
  const gap = Math.abs(victim.x - attacker.x) - (attacker.width + victim.width) / 2;
  return gap <= reachCm && Math.abs(victim.y - attacker.y) < 140;
}
