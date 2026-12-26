// Feeds the sound generator (sound-worklet.js) with the state of the car. Phones only allow sound after a touch, so it starts then.
import { clamp } from './physics.js';
// firing order as a share of the two-turn cycle, which exhaust bank each cylinder uses, pipe lengths in metres
const V12 = [1, 12, 5, 8, 3, 10, 6, 7, 2, 11, 4, 9], VOICE = {
  beetle: { fire: [0, 0.25, 0.5, 0.75], bank: [0, 1, 1, 0], pipes: [0.55, 0.66], damp: 0.35, muffle: 0.16, level: 0.55, rise: 0.0001, tick: 8, turbo: false, gear: 0.012 }, // flat four, air-cooled: valve clatter and a short pipe
  huayra: { fire: V12.map((_, i) => i / 12), bank: V12.map(c => c > 6 ? 1 : 0), pipes: [1.35, 1.41], damp: 0.30, muffle: 0.24, level: 0.60, rise: 0.0003, tick: 24, turbo: true, gear: 0.016 } };
export class Sound {
  constructor(id) { this.voice = VOICE[id]; this.on = true; this.volume = 0.7; this.ready = false; this.t = 0; }
  async start() { // call from a key press or a touch
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; } const A = window.AudioContext || window.webkitAudioContext; if (!A || !window.AudioWorkletNode) { this.failed = true; return; }
    try { this.ctx = new A(); await this.ctx.audioWorklet.addModule('./sound-worklet.js'); this.node = new AudioWorkletNode(this.ctx, 'car-sound', { numberOfInputs: 0, outputChannelCount: [2], processorOptions: this.voice }); this.node.connect(this.ctx.destination); this.ready = true; if (this.ctx.state === 'suspended') this.ctx.resume(); } catch (e) { console.warn('Sound is off:', e.message); this.failed = true; }
  }
  update(dt, car, view, hidden) {
    if (!this.ready || (this.t += dt) < 0.016) return; this.t = 0; const T = car.tel, use = [0, 1, 2, 3].map(i => T.Fz[i] > 200 ? Math.max(0, Math.hypot(T.slip[i] * 9, T.alpha[i] / 9) - 0.75) * Math.min(1, T.Fz[i] / 3000) : 0), v = Math.hypot(car.vel[0], car.vel[1]), pr = car.pm / car.P.env.p0;
    this.node.port.postMessage({ rpm: Math.max(0, car.rpm), load: clamp((pr - 0.2) / (car.pmWot[8] / car.P.env.p0 - 0.2), 0, 1), fire: car.running || T.cranking ? 1 : 0, cut: car.ecu ? car.ecu.cutNow : 0, boost: T.boost || 0, slide: v > 1.5 ? clamp(Math.max(...use) * 0.7, 0, 1.2) : 0, roll: clamp(v / 50, 0, 1), v, whine: car.gear ? Math.abs(car.wi) / 6.283 * 21 : 0, inside: view === 1 ? 1 : 0, gain: this.on && !hidden ? this.volume : 0 });
  }
}
