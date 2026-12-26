// Automated tests. Run with:  node tests.js        (writes test-report.md)
// The same physics.js and car-data.json as the browser version; no graphics.
import fs from 'fs';
import { fileURLToPath } from 'url';
import { Car as Beetle, DT, DEG, RPM, clamp, quatToMat } from './physics.js';
import { AutoDriver } from './driver.js';
import { Road } from './road.js';
import { Lights, beam } from './lights.js';
const here = f => fileURLToPath(new URL(f, import.meta.url));
const data = JSON.parse(fs.readFileSync(here('car-data.json'), 'utf8'));
const REF = data.references, RT = REF.RT67, MPH = 0.44704, FT = 0.3048, G = 9.80665;
const rows = [], extra = [];
const quiet = process.argv.includes('--quick');

function make(o = {}) { return new Beetle(o.data || data, { wallHalf: 1e7, ...o }); }
const base = make();
const ballast = RT.testWeight_kg - base.mass; // R&T tested at 2168 lb with crew and equipment
const heavy = (o = {}) => make({ payload: [{ mass: ballast, pos: [-1.30, -0.27, 0.60] }], ...o });
const yawOf = c => { const R = quatToMat(c.q); return Math.atan2(R[3], R[0]); };
// a test driver's hands: hold a straight line
function straight(c) { const v = Math.max(c.speed, 3), yr = c.om[2]; c.controls.steer = clamp(-(0.02 * c.pos[1] + 1.0 * yawOf(c) + 0.15 * yr) * 1.6 / Math.max(1, v / 12), -0.5, 0.5); }
function test(name, got, ref, unit, src, dp = 1, tol = 5) {
  const err = (got / ref - 1) * 100, ok = Math.abs(err) <= tol;
  rows.push({ name, got: got.toFixed(dp) + ' ' + unit, ref: ref + ' ' + unit, err: (err >= 0 ? '+' : '') + err.toFixed(1) + '%', res: ok ? 'PASS' : 'FAIL', src });
}
function info(name, got, why) { rows.push({ name, got, ref: 'none', err: '-', res: 'NO REF', src: why }); }
function check(name, ok, got, want) { rows.push({ name, got, ref: want, err: '-', res: ok ? 'PASS' : 'FAIL', src: 'Behaviour or numerical check, not a car figure' }); }

// ---------- acceleration ----------
function accel(car, opts, maxT = 60) {
  const d = new AutoDriver(car, opts), r = { t: {}, d: {} }; d.select('D');
  for (let i = 0; i < 1500; i++) { d.update(0, 1, DT); car.step(); } // sit with the clutch down, first gear
  // revs up, clutch still down, then go: the clock starts when the car moves off
  const t0 = car.time, x0 = car.pos[0]; let started = null; let gears = [];
  const marks = [30, 40, 50, 60, 70], dm = [100, 250, 500, 1000, 1320]; let g0 = 1;
  while (car.time - t0 < maxT) {
    d.update(1, 0, DT); straight(car); car.step();
    const x = car.pos[0] - x0, v = car.speed / MPH;
    if (started === null && x > 0.02) started = car.time;
    if (started === null) continue; const t = car.time - started;
    if (car.gear > g0) { gears.push([car.gear, +v.toFixed(1), +t.toFixed(1)]); g0 = car.gear; }
    for (const m of marks) if (r.t[m] === undefined && v >= m) r.t[m] = t;
    for (const m of dm) if (r.d[m] === undefined && x >= m * FT) { r.d[m] = t; r['v' + m] = v; }
    if (r.t[70] && r.d[1320]) break;
  }
  r.gears = gears; return r;
}
const RTdrive = { shiftSpeeds: RT.shift_mph.map(v => v * MPH), launchRpm: 2300, releaseRate: 0.9, shiftPause: 0.25 };
const a = accel(heavy(), RTdrive), src = 'R&T Feb 1967';
test('0-30 mph', a.t[30], RT.t30, 's', src); test('0-40 mph', a.t[40], RT.t40, 's', src);
test('0-50 mph', a.t[50], RT.t50, 's', src); test('0-60 mph', a.t[60], RT.t60, 's', src); test('0-70 mph', a.t[70], RT.t70, 's', src);
test('Quarter mile', a.d[1320], RT.quarter_s, 's', src); test('Quarter mile exit speed', a.v1320, RT.quarter_mph, 'mph', src);
const al = accel(make(), { ...RTdrive, launchRpm: 3200, releaseRate: 1.6, shiftPause: 0 });
extra.push(`Driver only (${base.mass.toFixed(0)} kg, the load used in the simulator), brisker start: 0-50 in ${al.t[50].toFixed(1)} s, 0-60 in ${al.t[60].toFixed(1)} s, quarter mile ${al.d[1320].toFixed(1)} s at ${al.v1320.toFixed(0)} mph. Car and Driver's quoted 17.4 s to 60 mph in the 1967 car is much quicker than R&T's 22.5 s; its load and driving method are not known, so it is shown for context only.`);

// ---------- top speed ----------
function top(car) { car.reset({ speed: 30 }); car.setSpeed(30, 4); let last = 0; for (let i = 0; i < 200000; i++) { car.controls.throttle = 1; straight(car); car.step(); if (i % 10000 === 0) { if (Math.abs(car.speed - last) < 0.003) break; last = car.speed; } } return car; }
const tc = top(heavy());
test('Top speed', tc.speed / MPH, RT.top_mph, 'mph', src + '; German listings give 128 km/h (79.5 mph)');
extra.push(`At top speed the engine turns ${tc.rpm.toFixed(0)} rpm. Lift there is ${(0.5 * 1.2 * base.P.aero.area * (base.P.aero.clFront + base.P.aero.clRear) * tc.speed ** 2).toFixed(0)} N.`);

// ---------- speed in the gears ----------
for (const g of [1, 2, 3, 4]) {
  const c = heavy(), v = 3000 * RPM / c.ratio(g) * base.P.tyre.rollingRadius; c.setSpeed(v, g);
  for (let i = 0; i < 4000; i++) { c.controls.throttle = clamp(0.3 + (3000 - c.rpm) / 200, 0, 1); straight(c); c.step(); }
  const ref = 19.8 * 0.89 / base.P.drive.gears[g - 1]; // R&T: 19.8 mph per 1000 rpm in 4th
  test(`Road speed per 1000 rpm under power, gear ${g}`, c.speed / MPH / c.rpm * 1000, +ref.toFixed(2), 'mph', g === 4 ? src : 'R&T 4th-gear figure and gear ratios', 2);
}

{ const at4 = g => 4000 * RPM / base.ratio(g) * base.P.tyre.rollingRadius / MPH; extra.push('Speeds at the 4000 rpm power peak in 1st to 4th: ' + [1, 2, 3, 4].map(g => at4(g).toFixed(0)).join(', ') + ' mph. R&T changed up at 20, 38 and 58 mph and calls 58 mph the useful limit in third.'); }

// ---------- braking ----------
function stop(v0, pedal, car = heavy()) {
  car.reset({ speed: v0 }); car.setSpeed(v0, 0); car.controls.gear = 0; car.controls.clutch = 1;
  for (let i = 0; i < 300; i++) { straight(car); car.step(); }
  const x0 = car.pos[0], vi = car.speed; let lock = 0, n = 0;
  while (car.speed > 0.15 && n < 30000) { car.controls.brake = pedal; straight(car); car.step(); n++; if (car.speed > 3) for (let i = 0; i < 4; i++) if (car.ws[i] * 0.309 < 0.3 * car.speed) lock |= 1 << i; }
  const d = car.pos[0] - x0; return { d, a: vi * vi / 2 / d / G, lock, vi, y: car.pos[1] };
}
// a skilled test driver: squeezes the pedal and eases off when a wheel is about to lock
function limitStop(v0, car) {
  car.reset({ speed: v0 }); car.setSpeed(v0, 0); car.controls.gear = 0; car.controls.clutch = 1;
  for (let i = 0; i < 300; i++) { straight(car); car.step(); }
  const x0 = car.pos[0], vi = car.speed; let ped = 0, pk = 0, lock = 0, peak = 0, n = 0, m1 = null, m2 = null;
  while (car.speed > 0.15 && n++ < 30000) {
    let sl = 0; for (let i = 0; i < 4; i++) sl = Math.max(sl, 1 - car.ws[i] * base.P.tyre.rollingRadius / car.speed);
    ped = clamp(ped + (sl < 0.06 && ped < 0.55 ? 4 : clamp((0.14 - sl) * 12, -4, 2)) * DT, 0, 1); car.controls.brake = ped; pk = Math.max(pk, ped); straight(car); car.step();
    if (!m1 && car.speed < vi * 0.88) m1 = [car.time, car.speed]; if (!m2 && car.speed < vi * 0.12) m2 = [car.time, car.speed];
    if (car.speed > 3) { if (sl > 0.7) lock++; peak = Math.max(peak, -car.tel.acc[0]); }
  }
  const d = car.pos[0] - x0; return { d, a: vi * vi / 2 / d / G, lock, vi, p: pk, peak, sus: (m1[1] - m2[1]) / (m2[0] - m1[0]) / G };
}
const best = limitStop(80 * MPH, heavy());
test('Stop from 80 mph, sustained deceleration once braking', best.sus, RT.brake_g, 'g', src + ' panic stop, "deceleration rate" (measuring method not stated)', 2);
const slam = stop(80 * MPH, 1), s60 = limitStop(60 * MPH, make());
extra.push(`Braking: R&T gives a rate, not a distance. Counting the time it takes to press the pedal, the simulator averages ${best.a.toFixed(2)} g and needs ${(best.d / FT).toFixed(0)} ft from 80 mph. The limit stop used up to ${(best.p * base.P.brake.pedalForceMax).toFixed(0)} N on the pedal and peaked at ${best.peak.toFixed(2)} g. Standing on the pedal (${base.P.brake.pedalForceMax} N) locks ${[0, 1, 2, 3].filter(i => slam.lock >> i & 1).length} wheels and averages ${slam.a.toFixed(2)} g from 80 mph. From 60 mph with the driver only: ${(s60.d / FT).toFixed(0)} ft (${s60.d.toFixed(1)} m). For comparison, NHTSA's report shows 0.63 g and 0.77 g labels for its 1962 VW in steady-turn braking.`);
{ // fade: six 0.5 g stops from 60 mph
  const c = heavy(); let first, lastF; c.reset({ speed: 27 }); c.setSpeed(60 * MPH, 0);
  for (let k = 0; k < 6; k++) {
    c.vel = [60 * MPH, 0, 0]; c.ws = c.ws.map(() => 60 * MPH / 0.3092); c.controls.brake = 0; let ped = 0.3, sum = 0, n = 0;
    while (c.speed > 1.5) { const dec = -c.tel.acc[0]; ped = clamp(ped + (0.5 - dec) * 0.004, 0, 2); c.controls.brake = Math.min(ped, 1); straight(c); c.step(); if (c.speed < 24 && c.speed > 6) { sum += ped; n++; } }
    const f = sum / n; if (!k) first = f; lastF = f;
    if (k < 5) { c.controls.brake = 0; for (let j = 0; j < 4; j++) { const C = (j < 2 ? 5.5 : 6) * 500; c.Tdrum[j] = 294.15 + (c.Tdrum[j] - 294.15) * Math.exp(-(c.P.brake.coolA + c.P.brake.coolB * 15) * 30 / C); } }
  }
  test('Brake fade: extra pedal effort after six 0.5 g stops', (lastF / first - 1) * 100, RT.fade_pct, '%', src + '. Calibrated to this figure, 30 s between stops assumed', 0, 15);
  extra.push(`Front drums reach ${(c.Tdrum[0] - 273).toFixed(0)} °C at the end of the fade test.`);
}

// ---------- coast-down ----------
{
  const c = heavy(); c.reset({ speed: 40 }); c.setSpeed(82 * MPH, 0); while (c.speed / MPH > RT.coast[0][1]) { straight(c); c.step(); }
  const t0 = c.time, got = []; for (const [t] of RT.coast) { while (c.time - t0 < t) { straight(c); c.step(); } got.push(c.speed / MPH); }
  const tTo = (arr, v) => { for (let i = 1; i < arr.length; i++) if (arr[i][1] <= v) return arr[i - 1][0] + (arr[i - 1][1] - v) / (arr[i - 1][1] - arr[i][1]) * (arr[i][0] - arr[i - 1][0]); };
  const mine = RT.coast.map(([t], i) => [t, got[i]]);
  test('Coast-down 75 to 60 mph, neutral', tTo(mine, 60) - tTo(mine, 75), +(tTo(RT.coast, 60) - tTo(RT.coast, 75)).toFixed(1), 's', 'R&T Feb 1967 graph, digitised');
  test('Coast-down 60 to 45 mph, neutral', tTo(mine, 45) - tTo(mine, 60), +(tTo(RT.coast, 45) - tTo(RT.coast, 60)).toFixed(1), 's', 'R&T Feb 1967 graph, digitised');
  extra.push('Coast-down speeds every 5 s, simulator: ' + got.map(v => v.toFixed(1)).join(', ') + ' mph. R&T graph: ' + RT.coast.map(x => x[1]).join(', ') + ' mph.');
}

// ---------- turning circle ----------
{
  const c = make(); c.setSpeed(2.2, 1); let xs = [], n = 0;
  for (let i = 0; i < 40000; i++) { c.controls.steer = Math.min(1, i / 3000); c.controls.throttle = clamp(0.05 + (2.2 - c.speed) * 0.5, 0, 0.4); c.step(); if (i > 12000 && i % 20 === 0) xs.push([c.tel.hubs[1][0], c.tel.hubs[1][1], c.pos[0], c.pos[1]]); }
  const cx = (Math.max(...xs.map(p => p[0])) + Math.min(...xs.map(p => p[0]))) / 2, cy = (Math.max(...xs.map(p => p[1])) + Math.min(...xs.map(p => p[1]))) / 2;
  const rad = xs.reduce((s, p) => s + Math.hypot(p[0] - cx, p[1] - cy), 0) / xs.length, dia = 2 * (rad + 0.0525);
  info('Turning circle, kerb to kerb', `${dia.toFixed(1)} m (${(dia / FT).toFixed(1)} ft)`, 'The owner\'s manual should give this but no readable copy could be opened. The author recalls about 11 m (36 ft), unverified');
}

// ---------- cornering ----------
// hold a circle of given radius while speed rises slowly; report the highest steady lateral g
function circle(R, opt = {}) {
  const c = make(opt); c.setSpeed(6, 2); let steer = 0.15, res = { max: 0, pts: [] }, int = 0, v = 6;
  for (let i = 0; i < 90000; i++) {
    v += 0.00022; const k = c.om[2] / Math.max(c.speed, 1), e = 1 / R - k; int += e * DT; int = clamp(int, -0.2, 0.2);
    c.controls.steer = clamp(2.4 / R / (31 * DEG) * 1.05 + e * 4 + int * 5, 0, 1);
    const e2 = v - c.speed; c.controls.throttle = clamp(0.12 + e2 * 0.8, 0, 1); c.step();
    const ay = c.speed * c.om[2] / G, beta = Math.atan2(-c.vel[0] * Math.sin(yawOf(c)) + c.vel[1] * Math.cos(yawOf(c)), c.speed);
    if (i > 5000 && i % 50 === 0) {
      if (Math.abs(k * R - 1) < 0.05) { if (ay > res.max) { res.max = ay; res.v = c.speed; res.st = c.st; res.beta = beta; res.cam = c.tel.camber.slice(); res.Fz = c.tel.Fz.slice(); } }
      res.pts.push([ay, c.st / DEG, beta / DEG, c.speed, c.tel.camber[3], c.up]);
      if (Math.abs(beta) > 0.6 || c.up < 0.7 || (e2 > 2.5)) break;
    }
  }
  return res;
}
const sk = circle(30.48);
info('Skidpad, 100 ft radius', `${sk.max.toFixed(2)} g`, 'No period skidpad figure for a stock 1500 on crossplies was found. NHTSA 1972 put the approximate limit of control of its six cars near 0.6 g');
const lin = sk.pts.filter(p => p[0] > 0.1 && p[0] < 0.35), fit = (x, y) => { const n = x.length, mx = x.reduce((a, b) => a + b) / n, my = y.reduce((a, b) => a + b) / n; let sxy = 0, sxx = 0; for (let i = 0; i < n; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; } return sxy / sxx; };
const us = fit(lin.map(p => p[0]), lin.map(p => p[1]));
check('Balance below 0.35 g is understeer (R&T: "initial understeer")', us > 0, `${us.toFixed(1)} deg/g at the road wheels`, 'greater than 0');
extra.push(`At the skidpad limit: front outer camber ${sk.cam[1].toFixed(1)}°, rear outer camber ${sk.cam[3].toFixed(1)}°, rear inner ${sk.cam[2].toFixed(1)}° (positive = top outward), wheel loads FL/FR/RL/RR ${sk.Fz.map(x => x.toFixed(0)).join('/')} N, body slip ${(sk.beta / DEG).toFixed(1)}°.`);
// build speed slowly round a 60 m radius to a chosen lateral g, then lift off with the steering wheel held still
function liftOff(target, gear = 2) {
  const R = 60, c = make(); c.setSpeed(9, gear); let int = 0, v = 9, ay = 0;
  for (let i = 0; i < 90000 && ay < target; i++) { v += 0.0005; const k = c.om[2] / Math.max(c.speed, 1), e = 1 / R - k; ay = c.speed * c.om[2] / G; int = clamp(int + e * DT, -0.2, 0.2); c.controls.steer = clamp(2.4 / R / (31 * DEG) * 1.05 + e * 4 + int * 5, 0, 1); c.controls.throttle = clamp(0.12 + (v - c.speed) * 0.8, 0, 1); c.step(); }
  const k0 = c.om[2] / c.speed, cam0 = c.tel.camber[3], hand = c.handAngle / c.handMax; let at1 = 0, bmax = 0, cam = cam0, up = 1;
  for (let i = 0; i < 3000; i++) { c.controls.throttle = 0; c.controls.steer = hand; c.step(); if (i === 1000) at1 = c.om[2] / c.speed; up = Math.min(up, c.up); cam = Math.max(cam, c.tel.camber[3]); const yw = yawOf(c); bmax = Math.max(bmax, Math.abs(Math.atan2(-c.vel[0] * Math.sin(yw) + c.vel[1] * Math.cos(yw), Math.max(c.speed, 0.1)))); }
  return { ay, tight: (at1 / k0 - 1) * 100, bmax: bmax / DEG, spin: bmax > 0.6, cam0, cam, up };
}
const lo = [0.2, 0.3, 0.4, 0.5].map(x => liftOff(x));
check('Lift-off in a corner tightens the line', lo.every(l => l.tight > 0), lo.map(l => `${l.ay.toFixed(2)} g: ${l.tight.toFixed(0)}% after 1 s${l.spin ? ', then spins' : ''}`).join('; '), 'tightens. No numbers published; R&T report final oversteer');
extra.push('Lift-off, 60 m radius, 2nd gear, steering held: ' + lo.map(l => `${l.ay.toFixed(2)} g: rear outer camber ${l.cam0.toFixed(1)}° to ${l.cam.toFixed(1)}°, greatest slide angle ${l.bmax.toFixed(0)}°`).join('; ') + '. The rear rises on its axles and the outer wheel tucks under. Nothing in the code scripts this; it comes from the swing-axle geometry.');
{ // NHTSA-style reverse steer at 40 mph
  const out = []; for (const ang of [180, 270, 360]) { const c = make(); c.setSpeed(40 * MPH, 3); let up = 1, lift = 0; for (let i = 0; i < 5000; i++) { const t = i * DT; c.controls.steer = (t < 0.8 ? Math.min(1, t / 0.3) * ang : ang - Math.min(2 * ang, (t - 0.8) * 700)) / 495; c.step(); up = Math.min(up, c.up); if (c.tel.Fz[0] + c.tel.Fz[2] < 1 || c.tel.Fz[1] + c.tel.Fz[3] < 1) lift++; } out.push(`±${ang}° at the wheel: ${up < 0.5 ? 'rolls over' : lift > 50 ? 'two wheels lift' : 'stays down'}`); }
  extra.push('Reverse-steer at 40 mph, dry road, driver only: ' + out.join('; ') + ". NHTSA's fully loaded 1962 VW put its outriggers down in this kind of manoeuvre at 40 mph, but that car had the older rear suspension, so this is context and not a target.");
}

// ---------- numerical and behavioural checks ----------
{ const r = [500, 1000, 2000].map(hz => { const c = heavy(); c.setSpeed(20, 3); for (let i = 0; i < 8 * hz; i++) { const t = i / hz; c.controls.throttle = 0.6; c.controls.steer = 0.08 * Math.sin(t); c.controls.brake = t > 6 ? 0.4 : 0; c.step(1 / hz); } return c; });
  const e = Math.hypot(r[0].pos[0] - r[2].pos[0], r[0].pos[1] - r[2].pos[1]), e1 = Math.hypot(r[1].pos[0] - r[2].pos[0], r[1].pos[1] - r[2].pos[1]);
  check('Step size: same 8 s drive at 500, 1000 and 2000 Hz', e < 0.5 && e1 < 0.25, `ends ${(e * 100).toFixed(0)} cm and ${(e1 * 100).toFixed(0)} cm from the 2000 Hz run`, 'under 50 cm and 25 cm'); }
{ const c = make(); c.controls.handbrake = 1; for (let i = 0; i < 5000; i++) c.step(); const p = c.pos.slice(); let mx = 0; for (let i = 0; i < 60000; i++) { c.step(); mx = Math.max(mx, Math.hypot(...c.vel)); } const d = Math.hypot(...p.map((x, i) => x - c.pos[i])); check('Parked for 60 s, engine idling: no creep or jitter', d < 1e-4 && mx < 1e-3, `moved ${(d * 1e6).toFixed(1)} µm, peak speed ${(mx * 1000).toFixed(4)} mm/s`, 'under 0.1 mm and 1 mm/s'); }
{ const c = make(); c.reset({ running: false }); c.controls.clutch = 1; let ts = null; for (let i = 0; i < 6000; i++) { c.controls.starter = ts === null; c.step(); if (ts === null && c.rpm > 600) ts = i * DT; } check('Starter fires the engine and it idles', ts !== null && Math.abs(c.rpm - 850) < 60, `fires in ${ts?.toFixed(1)} s, idles at ${c.rpm.toFixed(0)} rpm`, '850 ± 60 rpm');
  c.controls.gear = 1; for (let i = 0; i < 1500; i++) c.step(); c.controls.brake = 1; c.controls.clutch = 0; for (let i = 0; i < 3000; i++) c.step(); check('Dropping the clutch at idle with the brakes on stalls it', c.rpm < 5, `${c.rpm.toFixed(0)} rpm after 3 s`, '0 rpm'); }
{ const c = make(); c.controls.clutch = 1; c.controls.gear = 1; for (let i = 0; i < 1500; i++) c.step(); let lo = 9999, p = c.P.drive.clutchBiteStart; for (let i = 0; i < 25000; i++) { p = clamp(p + (c.rpm > 740 ? -0.06 : 0.12) * DT, 0, 1); c.controls.clutch = p; c.step(); lo = Math.min(lo, c.rpm); } check('Feathering the clutch at idle, no throttle, moves the car off', lo > 400 && c.speed > 1, `${(c.speed / MPH).toFixed(1)} mph in first, lowest ${lo.toFixed(0)} rpm`, 'moves, does not stall'); }
{ const c = make({ wallHalf: 1500 }); c.reset({ x: 1400, y: 0, speed: 30 }); c.setSpeed(30, 4); c.controls.throttle = 1; let far = 0; for (let i = 0; i < 9000; i++) { c.step(); far = Math.max(far, c.pos[0]); } const ok = c.pos.every(Number.isFinite) && c.speed < 1 && c.pos[0] < 1500; check('Hitting the wall at 67 mph stops the car', ok, `final speed ${(Math.abs(c.speed) / MPH).toFixed(1)} mph, inside the wall`, 'stops, no numerical failure'); }

{ const c = make(); c.setSpeed(12, 3); for (let i = 0; i < 2000; i++) { c.controls.steer = 0.2; c.controls.throttle = 0.2; c.step(); } const a0 = c.handAngle / DEG; c.controls.hands = false; for (let i = 0; i < 4000; i++) c.step(); check('Letting go of the steering wheel at 27 mph centres it', Math.abs(c.handAngle / DEG) < 0.15 * a0, `${a0.toFixed(0)}° falls to ${Math.abs(c.handAngle / DEG).toFixed(0)}° in 4 s`, 'returns by tyre forces alone'); }
{ let seed = 12345, bad = 0; const r = () => (seed = seed * 16807 % 2147483647) / 2147483647, c = make({ wallHalf: 200 }); for (let i = 0; i < 300000; i++) {
  if (i % 15000 === 0) { c.reset({ x: r() * 300 - 150, y: r() * 300 - 150, yaw: r() * 6 }); c.setSpeed(r() * 34, 3); }
  if (i % 400 === 0) Object.assign(c.controls, { throttle: r() > 0.3 ? r() : 0, brake: r() > 0.7 ? r() : 0, steer: r() * 2 - 1, hands: r() > 0.3, clutch: r() > 0.6 ? r() : 0, gear: Math.floor(r() * 6) - 1, handbrake: r() > 0.85 ? 1 : 0, starter: r() > 0.6 });
  c.step(); if (!c.pos.every(Number.isFinite) || Math.max(Math.abs(c.pos[0]), Math.abs(c.pos[1])) > 201 || c.pos[2] > 5) { bad = i; break; } }
  check('Five minutes of random inputs, spins and wall hits', !bad, bad ? `failed at step ${bad}` : 'no numerical failure, never leaves the walls', 'no failure'); }

// ---------- automatic mode: every way of driving that could stall it ----------
{
  const drive = (prog, o = {}) => { const c = make(o), d = new AutoDriver(c); d.select('D'); let t = 0, b = 0, h = 0, stalls = 0, moved = 0; if (o.at) c.reset(o.at);
    for (const [T, th, br, sel, st = 0, hb = 0] of prog) { if (sel) d.select(sel); for (let i = 0; i < T * 1000; i++) { t += clamp(th - t, -0.004, 0.0017); b += clamp(br - b, -0.004, 0.0015); h = hb; d.update(t, b, DT); Object.assign(c.controls, { steer: st, hands: true, handbrake: h }); const was = c.running; c.step(); if (was && !c.running) stalls++; moved = Math.max(moved, Math.abs(c.speed)); } } return { stalls, c, d }; };
  const cases = { 'full brake from 1st to 4th': [[1, 0, 1], [4, 1, 0], [4, 0, 1], [8, 1, 0], [5, 0, 1], [14, 1, 0], [5, 0, 1], [26, 1, 0], [6, 0, 1]], 'gentle stop': [[14, 1, 0], [14, 0, 0.25]], 'coast to rest and pull away': [[14, 1, 0], [55, 0, 0], [5, 0.3, 0]], 'both pedals': [[10, 1, 0], [8, 0.4, 0.8], [5, 1, 0]], 'stabbing the brake': [[14, 1, 0], [0.8, 0, 1], [2, 1, 0], [0.8, 0, 1], [2, 1, 0], [3, 0, 1]], 'handbrake turn': [[8, 1, 0], [4, 0, 0, null, 0.6, 1], [6, 0.5, 0]], 'spin and recover': [[14, 1, 0], [5, 0, 0, null, 1], [8, 0.5, 0]], 'reverse, stop, forward': [[1, 0, 1, 'R'], [6, 1, 0], [3, 0, 1], [6, 1, 0, 'D'], [3, 0, 1, 'R'], [4, 0.5, 0], [3, 0, 1]], 'D to R while moving': [[8, 1, 0], [6, 0, 0.4, 'R'], [5, 0.4, 0]] };
  const bad = []; for (const k in cases) { const r = drive(cases[k]); if (r.stalls) bad.push(`${k} (${r.stalls})`); }
  check(`Automatic: ${Object.keys(cases).length} ways of stopping, sliding and changing direction`, !bad.length, bad.length ? 'stalls in: ' + bad.join(', ') : 'no stalls', 'no stalls');
  let seed = 99; const r = () => (seed = seed * 16807 % 2147483647) / 2147483647, prog = []; for (let i = 0; i < 700; i++) prog.push([0.4 + r() * 4, r() > 0.4 ? r() ** 0.5 : 0, r() > 0.65 ? r() ** 0.5 : 0, r() > 0.95 ? (r() > 0.4 ? 'D' : 'R') : null, (r() * 2 - 1) * (r() > 0.7 ? 0.7 : 0.08), r() > 0.96 ? 1 : 0]);
  const L = drive(prog, { wallHalf: 1e7 }); check(`Automatic: ${(L.c.time / 60).toFixed(0)} minutes of random pedals, steering, handbrake and selector`, L.stalls === 0, `${L.stalls} stalls`, '0 stalls');
  const w = drive([[6, 1, 0], [12, 1, 0], [3, 0, 1]], { wallHalf: 60 }); check('Automatic: driving into a wall at full throttle leaves the engine running', w.c.running, `${w.c.running ? 'running' : 'stopped'}, ${w.d.starts} restarts`, 'running');
  const c = make(); c.reset({ running: false }); const d = new AutoDriver(c); d.select('D'); for (let i = 0; i < 6000; i++) { d.update(Math.min(1, i / 600), 0, DT); c.step(); } check('Automatic: pressing the throttle with the engine off starts it and drives away', c.speed > 3, `${(c.speed / MPH).toFixed(0)} mph after 6 s, ${d.starts} start`, 'moves off');
}

// ---------- suspension test lanes ----------
const road = new Road(data);
{ // the generated roads must have the roughness the standard asks for
  const out = []; let ok = true; const target = base.P.track.isoGd;
  road.lanes.slice(0, 4).forEach((l, q) => { const z = [...l.profile.left].slice(0, 4000), N = z.length, dx = l.profile.step; let num = 0, k = 0;
    for (let m = 6; m <= 300; m++) { const n = m / (N * dx); let a = 0, b = 0; for (let i = 0; i < N; i++) { const w = 0.5 * (1 - Math.cos(2 * Math.PI * i / N)), t = 2 * Math.PI * m * i / N; a += z[i] * w * Math.cos(t); b += z[i] * w * Math.sin(t); } const G = 2 * (a * a + b * b) * dx / N / 0.375; num += G * (n / 0.1) ** 2; k++; }
    const g = num / k; out.push((g * 1e6).toFixed(0)); if (g < target[q] / 1.41 || g > target[q] * 1.41) ok = false; });
  check('Road classes A-D have the ISO 8608 roughness', ok, `Gd(0.1) = ${out.join(', ')} x 10^-6 m^3`, '16, 64, 256, 1024 (each within its class band)'); }
const seat = [-1.3, -0.27, 0.45], vSeat = c => { const R = quatToMat(c.q), d = seat.map((p, i) => p - c.cg[i]), r = [0, 1, 2].map(i => R[i * 3] * d[0] + R[i * 3 + 1] * d[1] + R[i * 3 + 2] * d[2]); return c.vel[2] + c.om[0] * r[1] - c.om[1] * r[0]; };
function lane(l, mph, xs, xe, hz = 1000) { // steady speed along a lane; upward g at the passenger's seat, 30 Hz filter
  const c = make({ road }), v = mph * MPH, dt = 1 / hz; c.reset({ x: l.x0 + xs, y: l.y }); c.setSpeed(v, v < 3 ? 1 : v < 8 ? 2 : v < 16 ? 3 : 4); let w = vSeat(c), f1 = 0, f2 = 0, up = 0, down = 0, sum = 0, n = 0, air = 0, stop = 0; const k = 1 - Math.exp(-2 * Math.PI * 30 * dt);
  while (c.pos[0] < l.x0 + xe && n < 90000 * hz / 1000) { c.controls.throttle = clamp(0.1 + (v - c.speed) * 0.6, 0, 1); c.controls.steer = clamp(-(0.02 * (c.pos[1] - l.y) + Math.atan2(c.vel[1], Math.max(c.vel[0], 0.5))) * 1.2, -0.3, 0.3); c.step(dt); const z = vSeat(c), a = (z - w) / dt / G; w = z; f1 += (a - f1) * k; f2 += (f1 - f2) * k; up = Math.max(up, f2); down = Math.min(down, f2); sum += f2 * f2; n++; for (let i = 0; i < 4; i++) { if (c.tel.Fz[i] < 1) air++; stop = Math.max(stop, Math.abs(c.tel.travel[i])); } }
  return { up, down, rms: Math.sqrt(sum / n), air: air / n / 4 * 100, c, done: c.pos[0] >= l.x0 + xe && Number.isFinite(c.pos[2]) && c.up > 0.9, y: c.pos[1] - l.y, stop };
}
{ const R = road.lanes.map(l => ({ l, r: lane(l, l.mph, -10, l.len + 6) })); check('All 11 test lanes driven at their suggested speed', R.every(q => q.r.done), R.filter(q => !q.r.done).map(q => q.l.name).join(', ') || 'completed upright, on line', 'completed');
  extra.push('Ride on each lane (peak up / peak down / rms g at the passenger seat, share of time a tyre is off the ground): ' + R.map(({ l, r }) => `${l.name} at ${l.mph} mph ${r.up.toFixed(2)} / ${r.down.toFixed(2)} / ${r.rms.toFixed(2)}, ${r.air.toFixed(1)}%`).join('; ') + '.');
  const H = road.lanes[4], a = lane(H, 20, 0, 40, 500), b = lane(H, 20, 0, 40, 1000), c = lane(H, 20, 0, 40, 2000); check('Speed hump at 500, 1000 and 2000 steps a second', Math.abs(a.up / c.up - 1) < 0.08 && Math.abs(b.up / c.up - 1) < 0.04, `peaks ${a.up.toFixed(3)}, ${b.up.toFixed(3)}, ${c.up.toFixed(3)} g`, 'agree within 8% and 4%'); 
  const K = REF.TRL417, tab = (x, ref, n) => `${n}: simulator ${K.mph.map(m => lane(H, m, x - 15, x + 22).up.toFixed(2)).join(', ')} g; TRL cars ${ref.map(v => v.toFixed(2)).join(', ')} g`;
  info('Ride over TRL speed humps', 'see below', 'TRL 417 measured three 1990s cars, not a Beetle. Shown for comparison only');
  extra.push(`75 mm humps at ${K.mph.join(', ')} mph, peak upward g. ` + [tab(65, K.roundTop, 'Round top'), tab(110, K.sinusoidal, 'Sinusoidal'), tab(155, K.flatTop, 'Flat top')].join('. ') + '. The Beetle model reads lower, as expected from softer springs, but how much lower depends on estimated spring and damper rates.');
  extra.push(`Watts 100 mm hump at 20 mph: ${lane(H, 20, 5, 42).up.toFixed(2)} g. A secondary source quotes 0.93 g measured by Watts in 1973 in a stiff small car (a Mini) at 32 km/h.`); }
{ // free bounce: push the body down, let go, count
  const c = make(); c.pos[2] -= 0.04; const z = [[], []]; const R0 = c.cg; for (let i = 0; i < 4000; i++) { c.controls.clutch = 1; c.step(); z[0].push((c.tel.travel[0] + c.tel.travel[1]) / 2); z[1].push((c.tel.travel[2] + c.tel.travel[3]) / 2); }
  const an = a => { const e = a.slice(-500).reduce((s, v) => s + v, 0) / 500, pk = []; for (let i = 300; i < a.length - 5; i++) if (Math.abs(a[i] - e) > 4e-4 && ((a[i] - e) - (a[i - 1] - e)) * ((a[i + 1] - e) - (a[i] - e)) <= 0 && (!pk.length || i - pk[pk.length - 1][0] > 120)) pk.push([i, Math.abs(a[i] - e)]); return pk.length > 1 ? { f: 1000 / (2 * (pk[1][0] - pk[0][0])), z: (() => { const d = Math.log(pk[0][1] / pk[1][1]) / Math.PI; return d / Math.sqrt(1 + d * d); })() } : { f: 0, z: 1 }; };
  const f = an(z[0]), r = an(z[1]); info('Bounce frequency, front and rear', `${f.f.toFixed(2)} and ${r.f.toFixed(2)} Hz, damping ${(f.z * 100).toFixed(0)}% and ${(r.z * 100).toFixed(0)}% of critical`, 'No measured ride frequency for this car was found'); }

// ---------- lights ----------
{ const L = new Lights(data), J = REF.J1383; for (const k of ['low', 'high']) { const lobes = L.L[k + 'Beam'], miss = J[k].filter(([u, r, lo, hi]) => { const v = beam(lobes, u, r); return v < lo || (hi && v > hi); }); let pk = 0; for (let u = -5; u < 3; u += 0.1) for (let r = -5; r < 8; r += 0.1) pk = Math.max(pk, beam(lobes, u, r)); check(`${k === 'low' ? 'Low' : 'High'} beam lies inside the sealed-beam limits`, !miss.length, miss.length ? `${miss.length} points outside` : `all ${J[k].length} points, peak ${(pk / 1000).toFixed(1)} thousand cd`, 'SAE J1383 tables (later standard than 1968)'); }
  const c = make(), on = (set, n = 600) => { Object.assign(L, { knob: 0, high: false, stalk: 0, hazard: false, ignition: true }, set); for (let i = 0; i < n; i++) L.update(DT, c); const o = L.out; return Object.keys(o).filter(k => o[k] > 0.3).sort().join(); }, res = [];
  const want = [[{ knob: 1 }, 'dash,park,plate,tail'], [{ knob: 2 }, 'dash,low,park,plate,tail'], [{ knob: 2, high: true }, 'dash,high,park,plate,tail'], [{ knob: 2, ignition: false }, 'dash,low,park,plate,tail']]; for (const [s, w] of want) { const g = on(s); if (g !== w) res.push(JSON.stringify(s) + ' gives ' + g); }
  c.controls.brake = 0.5; for (let i = 0; i < 400; i++) c.step(); if (on({}) !== 'stop') res.push('brake lights'); if (on({ ignition: false }) !== '') res.push('brake lights with ignition off'); c.controls.brake = 0; for (let i = 0; i < 400; i++) c.step();
  c.controls.clutch = 1; c.controls.gear = -1; for (let i = 0; i < 1500; i++) c.step(); if (on({}) !== 'reverse') res.push('reversing lights');
  let fl = 0, was = false; Object.assign(L, { stalk: 1, hazard: false, phase: 0 }); for (let i = 0; i < 60000; i++) { L.update(DT, c); const x = L.out.turnL > 0.3; if (x && !was) fl++; was = x; if (L.out.turnR > 0.01) res.push('wrong side'); if (res.length > 9) break; }
  check('Light circuits follow the 1968-69 wiring diagram', !res.length, res.length ? res.slice(0, 4).join('; ') : `8 switch positions correct, ${fl} flashes a minute`, 'right lamps lit, 60-120 flashes a minute'); }

// ---------- report ----------
const n = k => rows.filter(r => r.res === k).length;
let md = `# Test report\n\nRun ${new Date().toISOString().slice(0, 10)} with \`node tests.js\` at ${1 / DT} steps per second. ${n('PASS')} pass, ${n('FAIL')} fail, ${n('NO REF')} have no usable reference.\n\nRoad-test comparisons run at Road & Track's own test weight, ${RT.testWeight_kg} kg (2168 lb), and change gear at the speeds on its graph (20, 38 and 58 mph). The tolerance is 5% except where stated.\n\n| Test | Simulator | Reference | Difference | Result | Reference source |\n|---|---|---|---|---|---|\n`;
for (const r of rows) md += `| ${r.name} | ${r.got} | ${r.ref} | ${r.err} | ${r.res} | ${r.src} |\n`;
md += '\n## Further results\n\n' + extra.map(x => '- ' + x).join('\n') + '\n';
const notes = here('test-notes.md'); if (fs.existsSync(notes)) md += '\n' + fs.readFileSync(notes, 'utf8');
fs.writeFileSync(here('test-report.md'), md);
for (const r of rows) console.log(r.res.padEnd(7), r.name.padEnd(62), r.got.padEnd(16), r.ref.padEnd(16), r.err);
for (const e of extra) console.log('-', e);
console.log('gear changes', JSON.stringify(a.gears), 'distances', JSON.stringify(a.d));
