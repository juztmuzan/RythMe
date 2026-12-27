// Springs for the liquid glass, and the one frame loop they share. The numbers and the movements of the controls are adapted from
// Glasmio (Copyright 2026 NEORUAA) and AndroidLiquidGlass (Kyant), both Apache License 2.0; made calmer and rewritten for this app.

/** Solved exactly for every step, so 60 and 144 frames a second give the same movement. */
export class Spring {
  constructor(value, damping, stiffness) { this.x = this.to = value; this.v = 0; this.tune(damping, stiffness); }
  tune(damping, stiffness) { this.z = damping; this.w = Math.sqrt(stiffness); return this; }
  go(to, damping, stiffness) { if (damping) this.tune(damping, stiffness); this.to = to; return this; }
  set(x) { this.x = this.to = x; this.v = 0; }
  step(t) {
    const { z, w } = this, d = this.x - this.to;
    if (z >= .9999) {
      const b = this.v + w * d, e = Math.exp(-w * t);
      this.x = this.to + (d + b * t) * e; this.v = (this.v - w * b * t) * e;
    } else {
      const q = w * Math.sqrt(1 - z * z), e = Math.exp(-z * w * t), c = Math.cos(q * t), s = Math.sin(q * t), k = (z * w * d + this.v) / q;
      const y = e * (d * c + k * s);
      this.v = e * (q * (k * c - d * s)) - z * w * y; this.x = this.to + y;
    }
    if (this.still) { this.x = this.to; this.v = 0; }
  }
  get still() { return Math.abs(this.x - this.to) < 5e-4 && Math.abs(this.v) < 5e-3; }
}
/** Damping and response in seconds → [damping, stiffness]. */
export const response = (damping, seconds) => [damping, (2 * Math.PI / seconds) ** 2];

const live = new Set();
let before = 0, asked = 0;
function tick(now) {
  asked = 0;
  const dt = Math.min(.05, before ? (now - before) / 1000 : 1 / 60);
  before = now;
  for (const part of [...live]) if (!part(dt)) live.delete(part);
  if (live.size) asked = requestAnimationFrame(tick); else before = 0;
}
/** Calls part(seconds) for every frame until it returns false. Nothing runs while everything stands still. */
export function wake(part) { live.add(part); asked ||= requestAnimationFrame(tick); }
