// The Huayra's electronics: gearbox and clutch computer, launch control, ABS with brake-force distribution, traction and
// stability control, locking differential, dampers, ride height and the four aerodynamic flaps.
// They work the way the real units do: they only read sensors (wheel speeds, accelerometer, yaw rate, steering angle, pedals,
// engine speed) and only move real actuators (throttle, spark, clutch, brake valves, flap motors). None of them adds grip.
// Every threshold comes from the car's data file, group "elec".
import { clamp, smooth, DEG, RPM } from './physics.js';

export class Electronics {
  constructor(car) {
    this.car = car; this.E = car.P.elec; this.H = car.P.driver; this.modes = this.E.modes; this.mode = 1; this.top = car.P.drive.gears.length;
    this.sel = 'N'; this.manual = false; this.reset();
  }
  get m() { return this.modes[this.mode]; }
  reset() {
    this.cmd = { throttle: 0, clutch: 0, clutchT: 0, gear: 0, starter: false, cut: 0, idle: 0 };
    this.state = 'open'; this.next = 0; this.T = 0; this.since = 9; this.phase = 0; this.ts = 0; this.lc = 0; this.crank = false; this.starts = 0;
    this.v = this.car.q ? this.car.speed : 0; this.pw = [0, 0, 0, 0]; this.valve = [0, 0, 0, 0]; this.absOn = 0; this.tcInt = 0; this.tcCut = 0; this.escCut = 0; this.escP = [0, 0, 0, 0]; this.beta = 0;
    this.clock = 0; this.flap = [0, 0, 0, 0]; this.lock = 0; this.damp = [1, 1, 1, 1]; this.ride = 0; this.cutNow = 0; this.idleInt = 0; this.shiftLog = 0; this.lim = false; this.escOn = 0; this.tcOn = 0;
  }
  select(s) { this.sel = s; if (s === 'N' && this.car.gear !== 0) this._shift(0); }
  // the car is already rolling in this gear (tests)
  sync(g) { this.cmd.gear = g; this.state = g ? 'closed' : 'open'; this.T = g ? this.car.P.drive.clutchTorque : 0; this.cmd.clutchT = this.T; this.v = this.car.speed; this.sel = g > 0 ? 'D' : g < 0 ? 'R' : 'N'; this.since = 9; }
  _shift(g) { this.state = 'shift'; this.phase = 0; this.next = g; this.ts = 0; }

  update(dt) {
    const car = this.car, c = car.controls, E = this.E, P = car.P, tel = car.tel, g = P.env.g, m = this.m, w = car.ws, re = car.T.map(t => t.rollingRadius), L = P.geom.wheelbase;
    const r = car.yawRate, ay = tel.acc[1] * g, ax = tel.acc[0] * g, thr = clamp(c.throttle, 0, 1), brk = clamp(c.brake, 0, 1), rpm = car.rpm, D = P.drive, H = this.H;
    // ---- road speed: accelerometer, corrected by the wheels that can be trusted
    const vw = w.map((q, i) => q * re[i]), front = (vw[0] + vw[1]) / 2, braking = car.pBrake > 2e5;
    const V0 = Math.abs(this.v); this.v += ax * dt; const best = braking ? Math.max(...vw) : front, tau = braking ? (best > this.v ? 0.03 : 0.12 + 0.04 * V0) : 0.03; this.v += (best - this.v) * Math.min(1, dt / tau); const v = this.v, V = Math.abs(v);
    const drive = (vw[2] + vw[3]) / 2, fast = Math.max(vw[2], vw[3]);

    // ---- traction control: spark first, throttle after
    const over = (0.5 * (drive + fast) - V - Math.max(m.tcSlip * V, this.lc === 2 || this.cmd.gear === 1 && V < 8 ? 1.4 : 0.7)) / Math.max(V, 6);
    if (m.tc && this.cmd.gear > 0 && thr > 0.02) { this.tcInt = clamp(this.tcInt + over * E.tcGain[1] * dt, 0, 0.9); this.tcCut = clamp(over * E.tcGain[0] + this.tcInt, 0, 1); } else { this.tcInt = this.tcCut = 0; }
    this.tcOn = this.tcCut > 0.04 ? 0.2 : Math.max(0, this.tcOn - dt);

    // ---- stability control: compares the turn rate with what the steering asks for
    const st = car.st, lim = E.yawModel[1] * P.tyre.muY * g / Math.max(V, 3); let ref = clamp(v * st / (L + E.yawModel[0] * v * v), -lim, lim); this.escP.fill(0); let cutE = 0;
    if (m.esc && V > 5 && v > 0) {
      const s = Math.sign(r) || 1, err = (r - ref) * s; // + = turning more than asked
      const spin = err > m.yaw && Math.abs(r) > 0.05, push = -err > m.yaw * 2.2 && Math.sign(ref) === s && Math.abs(st) > 0.03;
      if (spin) { const p = Math.min(E.escMax, (err - m.yaw) * E.escGain[0]); this.escP[s > 0 ? 1 : 0] = p; this.escP[s > 0 ? 3 : 2] = p * 0.25; cutE = clamp((err - m.yaw) * 6, 0, 1); }
      else if (push) { const p = Math.min(E.escMax * 0.5, (-err - m.yaw * 2.2) * E.escGain[0] * 0.5); this.escP[s > 0 ? 2 : 3] = p; cutE = clamp((-err - m.yaw * 2.2) * 4, 0, 0.8); }
      if (spin || push) this.escOn = 0.25;
    }
    this.escOn = Math.max(0, this.escOn - dt); this.escCut += (cutE - this.escCut) * Math.min(1, dt / (cutE > this.escCut ? 0.02 : E.escGain[1]));

    this._gearbox(dt, thr, brk, V, v, rpm, drive);
    // ---- engine: idle control, rev limiter, all torque reductions together
    const idle = P.engine.idleRpm, k = P.engine.idleControl; if (car.running && thr < 0.03 && rpm < idle * 1.6) { const e = idle - rpm; this.idleInt = clamp(this.idleInt + e * k[1] * dt, -0.5, 4); this.cmd.idle = clamp(e * k[0] + this.idleInt, -0.7, 6); } else { this.idleInt *= 1 - dt; this.cmd.idle = this.idleInt; }
    const top = this.lc === 1 ? E.launchRpm : P.engine.limiter; this.lim = this.lim ? rpm > top - 40 : rpm > top;
    const keep = clamp((rpm - 1.2 * idle) / (0.7 * idle), 0, 1), cut = Math.max((this.shiftCut || 0) * keep, this.tcCut * keep, this.escCut * keep, this.lim ? 1 : 0); // never strangles the engine near idle
    this.cutNow += (cut - this.cutNow) * Math.min(1, dt / (this.lim ? 0.004 : E.cutLag)); this.cmd.cut = this.cutNow;
    this.cmd.throttle *= 1 - 0.7 * Math.max(this.tcInt, this.escCut);

    // ---- differential lock: more with throttle and wheel speed difference, released while the ABS works
    const want = this.absOn > 0 ? 0 : m.lock * clamp(350 * thr + 130 * Math.max(0, Math.abs(w[2] - w[3]) - 0.6) + (V > 8 ? 900 * Math.max(0, Math.abs(r) - Math.abs(ref) - 0.03) : 0), 0, D.lockMax); this.lock += (want - this.lock) * Math.min(1, dt / 0.04);
    // ---- dampers and front ride height
    const dive = smooth(0.4, 0.9, -tel.acc[0]), roll = smooth(0.3, 0.9, Math.abs(tel.acc[1])); for (let i = 0; i < 4; i++) { const to = m.damper * (1 + 0.35 * roll + (i < 2 ? 0.5 * dive : 0)); this.damp[i] += (to - this.damp[i]) * Math.min(1, dt / 0.015); }
    const rt = V > 8 ? E.rideRaise * dive : 0; this.ride += (rt - this.ride) * Math.min(1, dt / 0.08);
    // ---- flaps, order: front left, front right, rear left, rear right
    const km = V * 3.6, ramp = smooth(E.flapSpeed[0], E.flapSpeed[1], km), low = 1 - 0.9 * smooth(E.flapFast[0], E.flapFast[1], km), ag = tel.acc[1], base = ramp * low * (0.25 + 0.6 * Math.min(1, Math.abs(ag) / 0.6)), air = -tel.acc[0] > E.flapBrake && km > 60 && car.pBrake > 3e5;
    for (let i = 0; i < 4; i++) { const inside = (i & 1 ? -1 : 1) * ag; let to = v < 2 ? 0 : base + smooth(50, 110, km) * E.flapRoll * inside * 0.8; if (air) to = i > 1 ? 1 : Math.max(to, 0.35); const s = dt / E.flapTime; this.flap[i] += clamp(clamp(to, 0, 1) - this.flap[i], -s, s); }
  }

  _gearbox(dt, thr, brk, V, v, rpm, drive) {
    const car = this.car, c = car.controls, D = car.P.drive, H = this.H, E = this.E, m = this.m, k = this.cmd, max = D.clutchTorque, slip = car.we - car.wi, at = q => Math.abs(car.ratio(q) * drive / car.re) / RPM;
    this.since += dt; this.ts += dt; this.shiftCut = 0; k.throttle = thr;
    // starter: one push cranks until the engine runs. In D or R it also starts when you press the throttle, or if it ever stalls
    if (!car.running && (c.starter || (this.sel !== 'N' && !this.manual && (thr > 0.03 || this.ran)))) { if (!this.crank) this.starts++; this.crank = true; } if (car.running && rpm > 600) { this.crank = false; this.ran = true; } k.starter = this.crank; if (this.crank) k.throttle = Math.min(thr, 0.1);
    // which gear?
    let want = k.gear; const cur = k.gear;
    if (this.state !== 'shift') {
      if (this.sel === 'N') want = 0; else if (this.sel === 'R') want = v < 0.8 ? -1 : cur > 0 ? cur : 0; else if (cur <= 0) want = v > -0.8 ? 1 : cur;
      else if (this.manual) { const ask = clamp(c.gear || 1, 1, this.top); want = ask < cur && at(ask) > H.max ? cur : ask; if (want > 1 && at(want) < 850) { want = cur - 1; c.gear = want; } }
      else if (this.since > 0.45 && !this.fixed) {
        const up = m.upBase + m.upThr * thr + 900 * Math.min(1, Math.abs(car.tel.acc[1])) * (thr > 0.2 ? 0 : 1), low = Math.max(H.lowBase, m.low * up + m.brakeLow * smooth(0.02, 0.35, brk)), n = at(cur);
        if (cur < this.top && (n > up || rpm > H.max - 120 && n > up * 0.93) && brk < 0.05 && this.tcCut < 0.5 && at(cur + 1) > low * 1.08) want = cur + 1; else if (cur > 1 && n < low && at(cur - 1) < H.downMax) want = cur - 1;
      } else if (this.fixed && cur < this.top && rpm > this.fixed && this.since > 0.2) want = cur + 1;
      if (want !== cur) this._shift(want);
    }
    const bite = this.lc === 2 ? E.launchRpm - 300 : H.launchBase + H.launchThr * thr; const go = (to, rate) => { this.T += clamp(to - this.T, -rate * dt, rate * dt); };
    // launch control: full throttle against the brake at a standstill holds the revs; letting the brake go releases the clutch
    if (this.lc === 0 && V < 0.3 && brk > 0.25 && thr > 0.9 && k.gear === 1 && this.state !== 'shift') this.lc = 1; else if (this.lc === 1) { if (thr < 0.5) this.lc = 0; else if (brk < 0.1) this.lc = 2; } else if (this.lc === 2 && (this.state === 'closed' || thr < 0.5)) this.lc = 0;
    if (this.state === 'shift') {
      const up = this.next > cur && cur > 0, down = this.next < cur && this.next > 0; this.shiftCut = up ? 1 : 0;
      if (this.phase === 0) { go(0, 6e4); if (this.T <= 20) { k.gear = this.next; this.phase = 1; } }
      if (this.phase >= 1 && down) k.throttle = clamp((at(this.next) - rpm) / 900 + 0.06, 0, 0.8); else if (up) k.throttle = thr; else if (this.phase) k.throttle = 0;
      if (this.phase === 1 && car.gear === this.next && car.leverPhase === 0) { this.phase = 2; this.tc = 0; }
      if (this.phase === 2) { this.tc += dt; if (this.next === 0 || at(this.next) < H.launchBase) { this.state = this.next ? 'slip' : 'open'; this.since = 0; this.log(); }
        else { const span = m.shift * (1.6 - 0.6 * thr); go(clamp(this.tc / span, 0, 1) * (thr > 0.5 ? 1100 : 500) + 150, 3e4); this.shiftCut = up ? 1 - 0.85 * smooth(0.4, 1, this.tc / span) * thr : 0; if (Math.abs(slip) < 6 || this.tc > 1.2) { this.state = 'closed'; this.since = 0; this.log(); } } }
    } else if (k.gear === 0) { this.state = 'open'; go(0, 6e4); }
    else if (this.lc === 1) { this.state = 'slip'; go(0, 6e4); }
    else if (this.state === 'closed') { go(max, 2e4); if (at(k.gear) < 0.92 * H.launchBase || rpm < 850) this.state = 'slip'; }
    else { this.state = 'slip'; const q = car.running && (thr > 0.02 || at(k.gear) > rpm) ? clamp((rpm - bite) * E.clutchSlipGain * (this.lc === 2 ? 0.8 : 1), 0, max * 0.75) : 0; go(q, q > this.T ? 9000 : 5e4); if (q > 0 && Math.abs(slip) < 4 && at(k.gear) > H.launchBase) this.state = 'closed'; }
    k.clutchT = this.T; k.clutch = 1 - clamp(this.T / max, 0, 1);
  }
  log() { this.shiftLog = this.ts; }

  // Brake valves: takes the pressure from the pedal, returns the pressure at each caliper
  brakes(dt, p) {
    const E = this.E, car = this.car, r = car.yawRate, tr = [car.P.geom.trackFront / 2, car.P.geom.trackRear / 2]; this.clock += dt; const tick = this.clock >= E.absCycle; if (tick) this.clock = 0; let any = false;
    for (let i = 0; i < 4; i++) {
      const ask = Math.max(p, this.escP[i]), vi = this.v - (i & 1 ? -1 : 1) * r * tr[i >> 1], re = car.T[i].rollingRadius;
      if (tick) { const s = (vi - car.ws[i] * re - E.absBand) / Math.max(vi, 0.1), hold = E.absSlip[0] * (i > 1 ? 0.8 : 1), dump = E.absSlip[1] * (i > 1 ? 0.75 : 1); this.valve[i] = vi < E.absMinSpeed || ask < 1e5 ? 0 : s > dump ? -1 : s > hold ? (this.valve[i] < 0 ? -0.0 : 0.12) : this.valve[i] !== 0 || this.pw[i] < ask - 2e5 && this.was?.[i] ? 0.6 : 0; if (this.valve[i] === 0 && s > hold) this.valve[i] = 0.12; }
      const k = this.valve[i]; this.was ||= [0, 0, 0, 0];
      if (k === 0) { this.was[i] = 0; this.pw[i] += (ask - this.pw[i]) * Math.min(1, dt / 0.012); }
      else { this.was[i] = 1; this.pw[i] = clamp(this.pw[i] + (k < 0 ? -E.absRates[0] * clamp((1 - car.ws[i] * re / Math.max(vi, 0.1)) / E.absSlip[1] - 0.6, 0.2, 1) : k * E.absRates[1]) * dt, 0, ask); if (k < 0) any = true; }
      if (this.pw[i] >= ask - 1e4 && k > 0) this.valve[i] = 0;
    }
    this.absOn = any ? 0.12 : Math.max(0, this.absOn - dt); return this.pw;
  }
}
