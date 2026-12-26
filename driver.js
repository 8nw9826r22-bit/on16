// The "driver" for Automatic mode. It has no special access to the car: it only moves the same
// throttle, clutch pedal, gear lever and starter key that you use in Manual mode, at human speeds.
import { clamp, RPM } from './physics.js';

// Engine speeds the simulated driver aims for. A car's data file can replace these (group "driver").
const HABITS = { upBase: 2300, upThr: 2000, lowBase: 1350, lowThr: 780, downMax: 4100, pick: 1550, launchBase: 1250, launchThr: 1500, bite: 1300, crank: 620, save: 700, saveOff: 820, least: 900, blip: 1700, max: 1e9 };

export class AutoDriver {
  constructor(car, opts = {}) {
    this.h = { ...HABITS, ...car.P.driver }; this.top = car.P.drive.gears.length;
    this.car = car; this.sel = 'N'; this.gear = car.gear; this.ped = car.controls.clutch; this.state = 'down'; this.next = 0;
    this.shiftSpeeds = opts.shiftSpeeds || null;   // m/s, fixed change-up speeds for road-test runs
    this.launchRpm = opts.launchRpm || null;       // revs held while the clutch slips
    this.releaseRate = opts.releaseRate || 1.4;    // pedal travel per second when letting the clutch up
    this.feather = opts.feather || 0;              // test driver only: eases off when the driven wheels run this much faster than the road, m/s
    this.shiftPause = opts.shiftPause || 0;        // s, hesitation after the lever goes home (test driver only)
    this.sinceShift = 9; this.lastRpm = car.rpm; this.trend = 0; this.crank = 0; this.starts = 0; this.panic = false;
  }
  select(s) { this.sel = s; }

  // thr, brk: what the person asks for with the pedals
  update(thr, brk, dt) {
    const car = this.car, c = car.controls, D = car.P.drive, v = car.speed, rpm = car.rpm, re = car.re, H = this.h;
    const rpmAt = g => Math.abs(car.ratio(g)) * Math.abs(v) / re / RPM; // engine speed in gear g if the tyres grip
    const axle = (car.ws[2] + car.ws[3]) / 2 * re;                       // what the driven wheels are really doing
    const turning = Math.abs(car.ratio(this.gear) * axle / re) / RPM;    // engine speed the driven wheels would impose
    this.sinceShift += dt; c.brake = brk; let throttle = thr;
    this.trend += ((rpm - this.lastRpm) / dt - this.trend) * Math.min(1, dt / 0.03); this.lastRpm = rpm;
    const move = (to, rate) => { this.ped += clamp(to - this.ped, -rate * dt, rate * dt); };

    // --- the engine has stopped: clutch down and turn the key, unless parked in neutral
    c.starter = false;
    if ((!car.running && this.sel !== 'N') || (this.crank > 0 && rpm < H.crank && this.crank < 8)) { if (this.crank === 0) this.starts++; this.crank += dt; if (this.ped > 0.9 || car.gear === 0) c.starter = true; throttle = Math.min(thr, 0.15); }
    else this.crank = 0;

    // --- which gear should be in?
    const go = thr > 0.03 && brk < 0.08 && c.handbrake < 0.3;
    let want = this.gear;
    if (this.sel === 'N') want = 0;
    else if (this.sel === 'R') want = v < 0.5 ? -1 : this.gear > 0 ? 0 : this.gear;
    else if (v < -0.6) want = this.gear < 0 ? 0 : this.gear || 0;
    else if (this.gear <= 0 || this.state === 'down') { // clutch is down: pick the gear that suits the road speed
      want = 1; for (let g = this.top; g > 1; g--) if (rpmAt(g) > H.pick) { want = g; break; }
      if (this.shiftSpeeds && this.gear > 0) want = this.gear;
    } else if (this.shiftSpeeds) { if (this.gear < this.top && v > this.shiftSpeeds[this.gear - 1]) want = this.gear + 1; }
    else if (this.sinceShift > 0.9) {
      const up = H.upBase + H.upThr * thr, low = H.lowBase + H.lowThr * thr * thr;
      if (this.gear < this.top && rpmAt(this.gear) > up && brk < 0.05 && rpmAt(this.gear + 1) > low * 1.08) want = this.gear + 1;
      else if (this.gear > 1 && rpmAt(this.gear) < low && rpmAt(this.gear - 1) < H.downMax) want = this.gear - 1;
    }
    if (want !== this.gear && this.state !== 'shift') { this.state = 'shift'; this.next = want; }

    // --- when must the clutch go down to save the engine?
    const V = Math.hypot(car.vel[0], car.vel[1]), slip = Math.abs(axle - v);
    if (brk > 0.5 || c.handbrake > 0.3) this.panic = true;                              // emergency stop or handbrake: both feet in
    else if (brk < 0.4 && slip < 0.15 * V + 0.6) this.panic = false;
    const spin = V > 3 && Math.abs(v) < 0.75 * V, wrong = this.gear * v < 0 && Math.abs(v) > 0.6; // sliding sideways or rolling the wrong way
    const dying = this.gear !== 0 && this.ped < D.clutchBiteStart && rpm + Math.min(0, this.trend) * 0.10 < (go ? H.save : H.saveOff);
    const tooSlow = this.gear !== 0 && !go && Math.min(turning, rpmAt(this.gear)) < H.least;
    const down = !car.running || this.crank > 0 || this.panic || spin || wrong || dying || tooSlow;

    if (this.state === 'shift') {
      move(1, down ? 14 : 9);
      const drop = this.next > 0 && this.next < this.gear && !this.panic && brk < 0.4 && car.running;
      if (car.running) throttle = drop ? clamp(0.10 + (rpmAt(this.next) - rpm) / 2500, 0, 0.6) : 0; // match revs going down, lift off going up
      if (this.ped > 0.9) { c.gear = this.next; if (car.gear === this.next && car.leverPhase === 0) { this.gear = this.next; this.sinceShift = 0; this.state = 'release'; } }
    } else if (this.gear === 0) { this.state = 'drive'; move(0, 3); }
    else if (down) { this.state = 'down'; move(1, 14); if (car.running) throttle = Math.min(thr, clamp((H.blip - rpm) / 1500, 0, 0.3)); }
    else {
      if (this.state === 'down') this.state = 'release';
      if (this.state === 'release') {
        const target = this.launchRpm || (H.launchBase + H.launchThr * thr), pause = this.gear > 1 && this.sinceShift < this.shiftPause;
        if (pause) throttle = 0;
        else if (rpmAt(this.gear) < Math.min(H.bite, target * 0.95) || turning < H.least) {
          // moving off: feel for the bite, let the pedal up while revs are high and dip it if they sag
          if (this.ped > D.clutchBiteStart) move(D.clutchBiteStart, 4);
          else this.ped = clamp(this.ped - clamp((rpm - target) / 500, -3, 1) * this.releaseRate * 0.5 * dt, 0, D.clutchBiteStart);
        } else {
          const gap = turning - rpm, s = this.sinceShift - this.shiftPause; // matching speeds
          if (gap > 150 && !this.shiftSpeeds && this.ped > 0.4) throttle = Math.max(thr, clamp(gap / 2500, 0, 0.5));
          move(0, Math.abs(gap) < 60 ? 5 : this.releaseRate * 1.6); if (s < 0.25) throttle = Math.min(throttle, Math.max(0, s * 4));
        }
        if (this.ped <= 0) this.state = 'drive';
      }
      if (this.state === 'drive') this.ped = 0;
    }
    if (this.feather) throttle *= clamp(1 - (Math.abs(axle) - Math.abs(v) * 1.08 - this.feather) / 2, 0.15, 1);
    throttle *= clamp((H.max - rpm) / 350, 0, 1); // lifts off before over-revving the engine
    c.clutch = this.ped; c.throttle = throttle;
  }
}

// Cars whose gearbox computer works the clutch: the driver only has two pedals and the selector
export class TwoPedals {
  constructor(car) { this.car = car; this.sel = 'N'; this.ped = 0; }
  select(s) { this.sel = s; this.car.ecu.select(s); }
  update(thr, brk) { const c = this.car.controls; c.throttle = thr; c.brake = brk; }
  get crank() { return this.car.ecu.crank ? 1 : 0; }
  get starts() { return this.car.ecu.starts; }
}
export const makeDriver = (car, opts) => car.ecu ? new TwoPedals(car) : new AutoDriver(car, opts);
