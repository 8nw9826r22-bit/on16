// Engine, turbocharger, tyre and wind sound, worked out sample by sample from what the physics reports. No recordings.
// Each cylinder fires at its real crank angle. A firing puts a pressure pulse into the exhaust of its bank; the pipe echoes it.
class CarSound extends AudioWorkletProcessor {
  constructor(o) {
    super(); const c = o.processorOptions; this.c = c; this.p = { rpm: 0, load: 0, fire: 0, boost: 0, cut: 0, slide: 0, roll: 0, v: 0, gain: 0, inside: 0, whine: 0 }; this.t = { ...this.p }; this.angle = 0;
    this.last = new Float64Array(c.fire.length).fill(-1); this.env = new Float64Array(c.fire.length); this.age = new Float64Array(c.fire.length).fill(1e9); this.amp = new Float64Array(c.fire.length).map((_, i) => 1 + 0.07 * Math.sin(i * 2.4)); // cylinders are never quite equal
    this.lines = c.pipes.map(l => ({ b: new Float64Array(4096), n: Math.round(l / 480 * 2 * sampleRate), i: 0, lp: 0 })); this.s = { a: 0, b: 0, dc: 0, dcx: 0, n1: 0, n2: 0, w1: 0, w2: 0, sq: 0, sq1: 0, sq2: 0, i1: 0, i2: 0, t: 0, g: 0, out: 0 }; this.seed = 1; this.port.onmessage = e => Object.assign(this.t, e.data);
  }
  noise() { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 1073741824 - 1; }
  process(_, outs) {
    const out = outs[0], N = out[0].length, p = this.p, t = this.t, c = this.c, s = this.s, sr = sampleRate, K = 1 - Math.exp(-1 / (0.012 * sr));
    for (let k = 0; k < N; k++) {
      for (const q in p) p[q] += (t[q] - p[q]) * K; const w = p.rpm / 60 / sr; this.angle = (this.angle + w / 2) % 1; let bank0 = 0, bank1 = 0; // one cycle = two turns
      for (let i = 0; i < c.fire.length; i++) {
        const d = (this.angle - c.fire[i] + 1) % 1; if (d < this.last[i] - 0.5 || this.last[i] < 0) { this.age[i] = 0; this.env[i] = p.fire * (1 - p.cut) * (0.16 + 0.84 * p.load) * (0.7 + p.rpm * c.rise) * this.amp[i] * (1 + 0.05 * this.noise()); } this.last[i] = d;
        const a = this.age[i]++ / sr, T = 0.0016 + 0.10 / Math.max(p.rpm, 300) * 1.0, x = a / T; if (x < 8) { const y = this.env[i] * x * Math.exp(1 - x) * (1 - 0.35 * x); if (c.bank[i]) bank1 += y; else bank0 += y; } // valve opens: quick rise, slower fall, then suction
      }
      let ex = 0; [bank0, bank1].forEach((b, j) => { const L = this.lines[j % this.lines.length], r = L.b[(L.i - L.n + 4096) & 4095]; L.lp += (r - L.lp) * c.damp; const y = b - 0.62 * L.lp; L.b[L.i] = y; L.i = (L.i + 1) & 4095; ex += y; });
      const n = this.noise(); s.n1 += (n - s.n1) * 0.25; const rasp = ex * (1 + 0.5 * s.n1 * p.load); s.a += (rasp - s.a) * c.muffle; s.b += (s.a - s.b) * (c.muffle * 1.4);
      const mech = Math.sin(this.angle * 2 * Math.PI * c.tick) * n * 0.05 * Math.min(1, p.rpm / 3000);
      // turbo: whistle at blade-passing pitch folded down into hearing, and the rush of air
      s.t += (2200 + 5200 * p.boost) / sr; if (s.t > 1) s.t -= 1; const turbo = c.turbo ? p.boost * (0.010 * Math.sin(2 * Math.PI * s.t) + 0.05 * (s.n1 - s.n2) * p.load) : 0; s.n2 += (s.n1 - s.n2) * 0.05;
      s.g += p.whine / sr; if (s.g > 1) s.g -= 1; const gear = (Math.sin(2 * Math.PI * s.g) + 0.4 * Math.sin(4 * Math.PI * s.g)) * c.gear * Math.min(1, p.whine / 800);
      // tyres: a narrow band of noise that rises with sliding; rolling and wind are broad noise
      const f = 2 * Math.sin(Math.PI * (640 + 260 * Math.min(1, p.slide)) / sr); s.sq1 += f * s.sq2; s.sq2 += f * (n - s.sq1 - 0.06 * s.sq2); const squeal = s.sq2 * 0.10 * Math.max(0, p.slide) ** 1.5;
      s.w1 += (n - s.w1) * 0.02; s.w2 += (n - s.w2) * (0.015 + 0.0015 * p.v); const road = s.w1 * p.roll * 0.35, wind = s.w2 * (p.v / 60) ** 2 * 0.22;
      let y = s.b * c.level + mech + turbo + gear + squeal + road + wind; if (p.inside > 0.01) { s.i1 += (y - s.i1) * 0.10; y = y * (1 - 0.75 * p.inside) + s.i1 * 0.75 * p.inside; }
      s.dc = y - s.dcx + 0.996 * s.dc; s.dcx = y; const z = Math.tanh(s.dc * 1.3) * 0.8 * p.gain; for (const ch of out) ch[k] = z;
    } return true;
  }
}
registerProcessor('car-sound', CarSound);
