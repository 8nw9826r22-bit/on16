// Lighting circuits. The feeds are those of the US 1968 Beetle, from the 1968-69 wiring diagram (see car-data.json). No Huayra
// diagram was found, so it uses the same feeds with its own lamps: xenon arcs that need seconds to reach full light, a shutter
// that turns the dipped beam into main beam, LEDs that switch at once, daytime running lights and a rear fog lamp.
//   Battery (terminal 30): light switch, headlights, side, tail and number-plate lights, hazard flasher
//   Ignition (terminal 15): indicators, brake lights, reversing lights
import { clamp, RPM } from './physics.js';

// Luminous intensity in candela at an angle from the lamp axis, from the lobes in the data file
// cut = [dip of the edge, slope on the right, softness, light above]: the European low beam with its sharp upper edge
export function beam(lobes, up, right, cut) {
  let s = 0; for (const [A, v, h, su, sd, sl, sr] of lobes) { const a = (up - v) / (up > v ? su : sd), b = (right - h) / (right > h ? sr : sl); s += A * Math.exp(-0.5 * (a * a + b * b)); }
  if (cut) { const edge = -cut[0] + (right > 0 ? right * Math.tan(cut[1] / 57.2958) : 0); s *= cut[3] + (1 - cut[3]) / (1 + Math.exp(clamp((up - edge) / cut[2], -50, 50))); }
  return s;
}
// Colour of a glowing filament, linear RGB, as seen by an eye partly adapted to the lamp's own colour
export function filament(T, white = 4300) {
  const bb = t => { t /= 100; const lin = v => { v = clamp(v / 255, 0, 1); return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return [lin(255), lin(99.4708 * Math.log(t) - 161.1196), lin(138.5177 * Math.log(t - 10) - 305.0448)]; };
  const a = bb(T), w = bb(white), c = a.map((v, i) => v / w[i]), m = Math.max(...c); return c.map(v => v / m);
}

export class Lights {
  constructor(data) {
    const L = {}; for (const k in data.parameters.lights) L[k] = data.parameters.lights[k].value; this.L = L;
    this.knob = 0;        // 0 off, 1 side lights, 2 headlights
    this.high = false;    // main beam, by pulling the indicator lever
    this.stalk = 0;       // 1 left, -1 right
    this.hazard = false; this.ignition = true;
    this.arc = 0; this.heat = 0; this.heat0 = 0; this.shutter = 0; this.fog = false; // xenon: seconds alight, warmth left in the burner, 0 dip to 1 main
    this.phase = 0; this.armed = false; this.volts = L.systemVoltage[1];
    this.out = { low: 0, high: 0, tail: 0, stop: 0, turnL: 0, turnR: 0, park: 0, reverse: 0, plate: 0, dash: 0, drl: 0, fog: 0 }; // 1 = rated brightness
    this.tell = { high: false, turn: false, gen: true, oil: true };
  }
  cycle() { this.knob = (this.knob + 1) % 3; }
  indicate(s) { this.stalk = this.stalk === s ? 0 : s; this.armed = false; }
  update(dt, car) {
    const L = this.L, [v1, v0, vc] = L.systemVoltage, n = car.rpm;
    // the dynamo only carries the load above idle, so the lamps dim at tick-over and sag while cranking
    const charge = car.running ? clamp((n - L.chargeRpm[0]) / (L.chargeRpm[1] - L.chargeRpm[0]), 0, 1) : 0;
    this.volts += ((car.tel.cranking ? vc : v0 + (v1 - v0) * charge) - this.volts) * Math.min(1, dt / 0.06);
    const bright = (this.volts / L.designVoltage) ** L.voltPower, ign = this.ignition;
    // indicator lever is knocked back by the steering wheel after the turn
    if (this.stalk) { const a = car.handAngle * 57.2958 * this.stalk; if (a > L.cancelAngle) this.armed = true; else if (this.armed && a < L.cancelAngle * 0.35) { this.stalk = 0; this.armed = false; } }
    const flashing = this.hazard || (this.stalk && ign); this.phase = flashing ? (this.phase + dt * L.flashRate / 60) % 1 : 0;
    const lit = flashing && this.phase < L.flashOn, left = lit && (this.hazard || this.stalk > 0), right = lit && (this.hazard || this.stalk < 0);
    const on = { low: this.knob === 2 && !this.high, high: this.knob === 2 && this.high, tail: this.knob > 0, park: this.knob > 0, plate: this.knob > 0, dash: this.knob > 0,
      stop: ign && car.pBrake > L.stopPressure, turnL: left, turnR: right, reverse: ign && car.gear === -1, drl: !!L.drl && ign && car.running && this.knob === 0, fog: !!L.fog && this.fog && this.knob > 0 };
    if (L.headKind === 'xenon') { // the arc starts at part power, builds up over seconds, and restarts brighter if still warm
      const lit = this.knob === 2, [s0, t25, t80] = L.strike; if (lit) this.arc += dt; else this.arc = 0;
      this.heat = clamp(this.heat + (lit ? dt / 8 : -dt / 40), 0, 1); const t = this.arc, cold = t < t25 ? s0 : t < t80 ? s0 + (0.8 - s0) * (t - t25) / (t80 - t25) : 1 - 0.2 * Math.exp(-(t - t80) / 3), to = lit ? Math.max(cold, 0.9 * this.heat0, Math.min(1, t / 8)) : 0; if (!lit) this.heat0 = this.heat;
      const now = this.out.low + this.out.high; this.shutter += clamp((this.high ? 1 : 0) - this.shutter, -dt / L.shutter, dt / L.shutter); const lev = now + (to - now) * Math.min(1, dt / 0.01);
      this.out.low = lev * (1 - this.shutter); this.out.high = lev * this.shutter; if (lev < 1e-3) this.out.low = this.out.high = 0; delete on.low; on.lowBeam = this.knob === 2 && !this.high;
    }
    const bulbs = L.headKind === 'xenon' ? Object.keys(on).filter(k => k !== 'high' && k !== 'lowBeam') : Object.keys(on);
    for (const k of bulbs) { // tungsten filaments take a moment to heat and cool
      const big = k === 'low' || k === 'high' ? 0 : 1, to = on[k] ? bright : 0, tau = to > this.out[k] ? L.filamentRise[big] : L.filamentFall[big];
      this.out[k] += (to - this.out[k]) * Math.min(1, dt / tau); if (this.out[k] < 1e-3) this.out[k] = 0;
    }
    this.tell = { high: on.high, turn: !!lit, gen: ign && (!car.running || n < 700), oil: ign && n < 350 };
  }
}
