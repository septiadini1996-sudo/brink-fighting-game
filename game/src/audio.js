// BRINK — sound, synthesized with WebAudio. No audio files, no network.
// Every effect is a short oscillator/noise burst built at runtime. Audio
// starts only after a user gesture (the browser's rule); in a headless
// screenshot run it stays silent and never throws.

let ctx = null;
let enabled = true;

/** Call from a user gesture (click/key) to unlock audio. Safe to call anytime. */
export function unlockAudio() {
  try {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') void ctx.resume();
  } catch {
    ctx = null;
  }
}

/** Mute/unmute. Returns the new state. */
export function toggleSound() {
  enabled = !enabled;
  return enabled;
}

export function soundEnabled() {
  return enabled;
}

function tone(freq, dur, type, gain, slideTo) {
  if (!enabled || !ctx) return;
  try {
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  } catch { /* audio is decoration; never break the game */ }
}

function noiseBurst(dur, gain, filterFreq) {
  if (!enabled || !ctx) return;
  try {
    const t = ctx.currentTime;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = filterFreq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filter).connect(g).connect(ctx.destination);
    src.start(t);
  } catch { /* audio is decoration */ }
}

/** A hit lands: thump scaled by the force in newtons. */
export function sfxHit(forceN) {
  tone(160 + forceN * 0.4, 0.12, 'sine', 0.5, 60);
  noiseBurst(0.08, Math.min(0.5, forceN / 600), 900 + forceN * 2);
}

/** A blocked hit: a higher metallic tick, clearly different from a clean hit. */
export function sfxBlock() {
  tone(880, 0.07, 'square', 0.18, 660);
  noiseBurst(0.05, 0.2, 3200);
}

/** A round ends: a two-note fall. */
export function sfxRoundEnd() {
  tone(392, 0.16, 'triangle', 0.35);
  setTimeout(() => tone(262, 0.3, 'triangle', 0.35), 150);
}

/** Menu move / select blips. */
export function sfxSelect() {
  tone(660, 0.06, 'triangle', 0.25);
}
export function sfxMove() {
  tone(440, 0.04, 'triangle', 0.15);
}
