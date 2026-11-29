// BRINK — keyboard and touch input, with a 6-frame input buffer.
// P1 (left): A/D move, W jump, S block, F light, G heavy, H special.
// P2 (right): arrows move/jump/block, K light, L heavy, ; (semicolon) special.
// On touch devices the solo-mode pad (Pointer Events) feeds the same intents.

import { INPUT_BUFFER_FRAMES } from './config.js';

/** The intents a controller can express in one frame. */
export function blankIntent() {
  return { left: false, right: false, jump: false, block: false, light: false, heavy: false, special: false, dash: false };
}

const P1_KEYS = {
  KeyA: 'left', KeyD: 'right', KeyW: 'jump', KeyS: 'block',
  KeyF: 'light', KeyG: 'heavy', KeyH: 'special', KeyE: 'dash',
};
const P2_KEYS = {
  ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'jump', ArrowDown: 'block',
  KeyK: 'light', KeyL: 'heavy', Semicolon: 'special', Quote: 'dash',
};

/**
 * A keyboard controller for one player. Tracks held keys and a short buffer of
 * freshly pressed attack buttons, so an attack pressed a few frames early
 * still comes out when the fighter recovers (input buffer, 6 frames).
 */
export class KeyboardController {
  constructor(keyMap) {
    this.keyMap = keyMap;
    this.held = new Set();
    this.buffer = []; // { intent, framesLeft }
  }
  onKeyDown(code) {
    const intent = this.keyMap[code];
    if (!intent) return false;
    if (!this.held.has(code)) {
      this.held.add(code);
      if (intent === 'light' || intent === 'heavy' || intent === 'special' || intent === 'jump' || intent === 'dash') {
        this.buffer.push({ intent, framesLeft: INPUT_BUFFER_FRAMES });
      }
    }
    return true;
  }
  onKeyUp(code) {
    this.held.delete(code);
  }
  /** Read this frame's intent and age the buffer. */
  read() {
    const out = blankIntent();
    for (const code of this.held) {
      const intent = this.keyMap[code];
      if (intent) out[intent] = true;
    }
    for (const b of this.buffer) {
      if (b.framesLeft > 0) out[b.intent] = true;
    }
    this.buffer = this.buffer.filter((b) => --b.framesLeft > 0);
    return out;
  }
  /** Clear the buffer (round start, mode change). */
  clear() {
    this.buffer = [];
  }
}

/**
 * A touch pad controller (Pointer Events) for solo mode on iPad: left side
 * ◀ ▶ move, right side LIGHT / HEAVY / BLOCK buttons. Buttons feed the same
 * intents as the keyboard, so one combat path serves both.
 */
export class TouchController {
  constructor() {
    this.held = new Set();
    this.buffer = [];
  }
  press(intent) {
    this.held.add(intent);
    if (intent === 'light' || intent === 'heavy' || intent === 'special' || intent === 'jump') {
      this.buffer.push({ intent, framesLeft: INPUT_BUFFER_FRAMES });
    }
  }
  release(intent) {
    this.held.delete(intent);
  }
  read() {
    const out = blankIntent();
    for (const intent of this.held) out[intent] = true;
    for (const b of this.buffer) {
      if (b.framesLeft > 0) out[b.intent] = true;
    }
    this.buffer = this.buffer.filter((b) => --b.framesLeft > 0);
    return out;
  }
  clear() {
    this.buffer = [];
    this.held.clear();
  }
}

/** Build the two keyboard controllers for versus mode. */
export function makeVersusControllers() {
  return { p1: new KeyboardController(P1_KEYS), p2: new KeyboardController(P2_KEYS) };
}

/** True when this device has a coarse (touch) pointer: show the touch pad. */
export function isTouchDevice() {
  if (typeof window === 'undefined') return false;
  return window.matchMedia?.('(pointer: coarse)').matches || 'ontouchstart' in window;
}
