// Physics core for both cars. No graphics, no DOM: runs in a browser or headless in Node.
// What makes a car a Beetle or a Huayra is its data file: suspension layout, tyres per axle, brakes, gears, turbochargers,
// differential, and whether it has electronics (electronics.js).
// Axes: x forward, y left, z up. SI units. Every number about a car comes from its data file.
//
// Bodies: sprung body (6 degrees of freedom) + 4 suspension links (1 each) + 4 wheel spins
//         + engine + gearbox input shaft + steering. Suspension links are solved together with
//         the body, so swing-axle jacking, tuck-under and camber change come from the geometry.

import { Electronics } from './electronics.js';

const DEG = Math.PI / 180, RPM = Math.PI / 30;
const FLAT = { w: 0, n: [0, 0, 1] };
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const rotate = (v, k, ang) => { // Rodrigues
  const c = Math.cos(ang), s = Math.sin(ang), kv = cross(k, v), kd = dot(k, v) * (1 - c);
  return [v[0] * c + kv[0] * s + k[0] * kd, v[1] * c + kv[1] * s + k[1] * kd, v[2] * c + kv[2] * s + k[2] * kd];
};
const mv = (R, v) => [R[0] * v[0] + R[1] * v[1] + R[2] * v[2], R[3] * v[0] + R[4] * v[1] + R[5] * v[2], R[6] * v[0] + R[7] * v[1] + R[8] * v[2]];
const mtv = (R, v) => [R[0] * v[0] + R[3] * v[1] + R[6] * v[2], R[1] * v[0] + R[4] * v[1] + R[7] * v[2], R[2] * v[0] + R[5] * v[1] + R[8] * v[2]];
function quatToMat(q) {
  const [w, x, y, z] = q;
  return [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y),
    2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x),
    2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)];
}

const rotX = (v, t) => { const c = Math.cos(t), s = Math.sin(t); return [v[0], c * v[1] - s * v[2], s * v[1] + c * v[2]]; };

// Double wishbones seen from the front: solves the linkage through its travel and returns, against wheel travel z,
// polynomials for the sideways movement of the wheel centre and its change of camber (+ = top outward).
function wishbone(A, hub) {
  const [ui, uo, li, lo] = [A.upperInner, A.upperOuter, A.lowerInner, A.lowerOuter], d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const Ll = d(li, lo), Lu = d(ui, uo), Lk = d(lo, uo), p0 = Math.atan2(lo[1] - li[1], lo[0] - li[0]), k0 = Math.atan2(uo[0] - lo[0], uo[1] - lo[1]), S = 0.1, rows = [];
  for (let i = -40; i <= 40; i++) {
    const p = p0 + i * 0.012, l = [li[0] + Ll * Math.cos(p), li[1] + Ll * Math.sin(p)], D = d(ui, l), a = (D * D + Lu * Lu - Lk * Lk) / (2 * D), h2 = Lu * Lu - a * a; if (h2 < 0) continue;
    const e = [(l[0] - ui[0]) / D, (l[1] - ui[1]) / D], h = Math.sqrt(h2), c = [1, -1].map(q => [ui[0] + a * e[0] - q * h * e[1], ui[1] + a * e[1] + q * h * e[0]]).sort((x, y) => y[1] - x[1])[0];
    const lean = Math.atan2(c[0] - l[0], c[1] - l[1]) - k0, r = [hub[0] - lo[0], hub[1] - lo[1]], cs = Math.cos(lean), sn = Math.sin(lean);
    const w = [l[0] + r[0] * cs + r[1] * sn, l[1] - r[0] * sn + r[1] * cs], z = w[1] - hub[1]; if (Math.abs(z) < 0.13) rows.push([z / S, w[0] - hub[0], lean]);
  }
  const fit = k => { const N = 5, M = Array.from({ length: N }, () => new Array(N + 1).fill(0)); // powers 1-5: both are zero at design height
    for (const q of rows) for (let a = 0; a < N; a++) { for (let b = 0; b < N; b++) M[a][b] += q[0] ** (a + b + 2); M[a][N] += q[k] * q[0] ** (a + 1); }
    for (let a = 0; a < N; a++) { let p = a; for (let b = a; b < N; b++) if (Math.abs(M[b][a]) > Math.abs(M[p][a])) p = b; [M[a], M[p]] = [M[p], M[a]]; for (let b = 0; b < N; b++) if (b !== a) { const f = M[b][a] / M[a][a]; for (let c = a; c <= N; c++) M[b][c] -= f * M[a][c]; } }
    return M.map((m, a) => m[N] / m[a] / S ** (a + 1)); };
  const y = fit(1), g = fit(2), ev = (c, z, n) => c.reduce((s, v, a) => { const p = a + 1; return s + v * (n === 0 ? z ** p : n === 1 ? p * z ** (p - 1) : p > 1 ? p * (p - 1) * z ** (p - 2) : 0); }, 0);
  return z => { z = clamp(z, -0.13, 0.13); return { y: ev(y, z, 0), dy: ev(y, z, 1), ddy: ev(y, z, 2), g: ev(g, z, 0), dg: ev(g, z, 1) }; };
}

export function readParams(data) {
  const P = {};
  for (const g in data.parameters) { P[g] = {}; for (const k in data.parameters[g]) P[g][k] = data.parameters[g][k].value; }
  return P;
}

export const DT = 1 / 1000; // fixed physics step, s

export class Car {
  // opts.payload: extra loads [{mass, pos}] used by tests to match a magazine's test weight
  constructor(data, opts = {}) {
    const P = this.P = readParams(data);
    this.T = [0, 1, 2, 3].map(i => i > 1 && P.tyreRear ? { ...P.tyre, ...P.tyreRear } : P.tyre); // tyre data of each wheel
    this.linear = [0, 1, 2, 3].map(i => i < 2 || P.rear.layout === 'wishbone'); // link coordinate: wheel travel, or swing-axle angle
    this.opts = opts;
    this.wallHalf = opts.wallHalf ?? 1500;
    this.road = opts.road || null; // uneven ground; without it the world is flat
    this._setupMass();
    this._setupEngine();
    this.controls = { throttle: 0, brake: 0, clutch: 0, handbrake: 0, steer: 0, hands: true, starter: false, gear: 0 };
    this.obstacles = opts.obstacles || null; // solid round obstacles [{x, y, r}]
    if (P.elec) this.ecu = new Electronics(this);
    this.reset();
  }

  // ---------- one-off set-up ----------
  _setupMass() {
    const P = this.P, M = P.mass, G = P.geom, L = G.wheelbase;
    const fuelOut = M.fuelTank * (1 - M.fuelFill) * M.fuelDensity;
    // inertia here is about each mass point's own set; coordinates: origin on the ground under the front axle
    const parts = [];
    const s = M.kerb / M.inertiaRefMass;
    parts.push({ m: M.kerb, p: [-M.rearFractionKerb * L, 0, M.cgHeight], I: [M.inertiaRoll * s, M.inertiaPitch * s, M.inertiaYaw * s] });
    parts.push({ m: -fuelOut, p: M.fuelPos, I: [0, 0, 0] });
    parts.push({ m: M.driver, p: M.driverPos, I: [4, 4, 1.5] });
    this.designParts = parts.slice();
    const total = ps => {
      let m = 0, c = [0, 0, 0];
      for (const q of ps) { m += q.m; c = add(c, mul(q.p, q.m)); }
      c = mul(c, 1 / m);
      const I = [0, 0, 0, 0, 0, 0]; // xx yy zz xy xz yz
      for (const q of ps) {
        const d = sub(q.p, c);
        I[0] += q.I[0] + q.m * (d[1] * d[1] + d[2] * d[2]); I[1] += q.I[1] + q.m * (d[0] * d[0] + d[2] * d[2]);
        I[2] += q.I[2] + q.m * (d[0] * d[0] + d[1] * d[1]);
        I[3] -= q.m * d[0] * d[1]; I[4] -= q.m * d[0] * d[2]; I[5] -= q.m * d[1] * d[2];
      }
      return { m, c, I };
    };
    const design = total(parts);
    const g = P.env.g;
    // Static wheel loads at the design load (driver, half tank): sets torsion bar preload
    const loads = t => {
      const r = -t.c[0] / L, W = t.m * g, y = t.c[1];
      const F = [];
      for (const [frac, tr] of [[1 - r, G.trackFront], [r, G.trackRear]]) { F.push(W * frac * (0.5 + y / tr)); F.push(W * frac * (0.5 - y / tr)); }
      return F;
    };
    this.designLoads = loads(design);
    for (const e of this.opts.payload || []) parts.push({ m: e.mass, p: e.pos, I: [3, 3, 2] });
    const tot = total(parts);
    this.mass = tot.m; this.cgTotal = tot.c; this.staticLoads = loads(tot); this.inertiaTotal = tot.I;
    // Tyre vertical stiffness and static radii
    const T = this.T;
    this.press = [0, 1, 2, 3].map(i => i < 2 ? P.tyre.pressureFront : P.tyre.pressureRear);
    this.kz = this.press.map((p, i) => T[i].kzBase + T[i].kzSlope * p);
    const avg = i => (this.designLoads[i & 2] + this.designLoads[(i & 2) + 1]) / 2;
    this.Fdes = [0, 1, 2, 3].map(avg);
    this.radStat = [0, 1, 2, 3].map(i => T[i].r0 - this.Fdes[i] / this.kz[i]);
    // Rolling radius = r0 - c * deflection, tied to the measured revs per mile at the rear
    this.reC = T.map((t, i) => (t.r0 - t.rollingRadius) / (t.r0 - this.radStat[P.tyreRear ? i : 2]));
    // Hub design positions, ground-referenced frame
    const cR = P.rear.camber * DEG, cF = P.front.camber * DEG;
    this.hub0 = [
      [0, G.trackFront / 2 + this.radStat[0] * Math.sin(cF), this.radStat[0]],
      [0, -G.trackFront / 2 - this.radStat[1] * Math.sin(cF), this.radStat[1]],
      [-L, G.trackRear / 2 + this.radStat[2] * Math.sin(cR), this.radStat[2]],
      [-L, -G.trackRear / 2 - this.radStat[3] * Math.sin(cR), this.radStat[3]]];
    // Sprung body: remove the unsprung masses from the total
    this.mu = [M.unsprungFront, M.unsprungFront, M.unsprungRear, M.unsprungRear];
    this.Id = M.wheelDiametral;
    const spr = [{ m: tot.m, p: tot.c, I: tot.I }];
    let ms = tot.m, c = mul(tot.c, tot.m);
    for (let i = 0; i < 4; i++) { ms -= this.mu[i]; c = sub(c, mul(this.hub0[i], this.mu[i])); }
    c = mul(c, 1 / ms);
    const I = tot.I.slice(); // about total CG -> remove wheels -> shift to sprung CG
    const shift = (I, m, d, sg) => {
      I[0] += sg * m * (d[1] * d[1] + d[2] * d[2]); I[1] += sg * m * (d[0] * d[0] + d[2] * d[2]); I[2] += sg * m * (d[0] * d[0] + d[1] * d[1]);
      I[3] -= sg * m * d[0] * d[1]; I[4] -= sg * m * d[0] * d[2]; I[5] -= sg * m * d[1] * d[2];
    };
    for (let i = 0; i < 4; i++) { shift(I, this.mu[i], sub(this.hub0[i], tot.c), -1); I[0] -= this.Id; I[1] -= this.Id; I[2] -= this.Id; }
    shift(I, ms, sub(c, tot.c), -1);
    this.ms = ms; this.cg = c; this.Ib = [I[0], I[3], I[4], I[3], I[1], I[5], I[4], I[5], I[2]];
    if (P.front.layout === 'wishbone') this.wbF = wishbone(P.front, this.hub0[0].slice(1));
    if (P.rear.layout === 'wishbone') this.wbR = wishbone(P.rear, this.hub0[2].slice(1));
    // Rear swing axle geometry
    const R = P.rear; this.th0 = 0;
    if (!this.linear[2]) {
    this.swingR = (this.hub0[2][1] - R.pivotY) / Math.cos(cR);
    this.th0 = -cR; // tube angle: + = hub above ball; camber = -angle
    this.ballZ = this.hub0[2][2] - this.swingR * Math.sin(this.th0);
    this.plateZ = this.ballZ + R.plateOnTube * Math.sin(this.th0); // spring plate level at design load
    this.torsionK = R.torsionRate22 * Math.pow(R.torsionDia / R.torsionRateDia, 4) * 0.112985 / DEG; // N m/rad
    }
    // Front steering axis (left side; right is mirrored)
    const F = P.front, kx = -Math.tan(F.caster * DEG), ky = -Math.tan(F.kpi * DEG);
    this.kp = [norm([kx, ky, 1]), norm([kx, -ky, 1])];
    this.kpPoint = [0, 1].map(i => {
      const sd = i ? -1 : 1, gy = this.hub0[i][1] - sd * this.radStat[i] * Math.sin(cF) - sd * F.scrub;
      const gx = this.radStat[i] * Math.tan(F.caster * DEG); // axis passes through the hub in side view
      const t = this.radStat[i] / this.kp[i][2];
      return add([gx, gy, 0], mul(this.kp[i], t));
    });
    // steering linkage: wheel angle = s + k s^2 (inner turns more)
    const S = P.steer, sm = (S.lockInner + S.lockOuter) / 2 * DEG;
    this.sMax = sm; this.sK = ((S.lockInner - S.lockOuter) / 2 * DEG) / (sm * sm);
    this.steerRatio = (S.turns / 2) * 2 * Math.PI / sm; this.handMax = S.turns * Math.PI;
    // torsion preloads from the design load
    this.preF = this.Fdes.map((F, i) => F - this.mu[i] * g);
    if (!this.linear[2]) {
      const k = this._rearGeom(this.th0, 1), C = [0, 0, -this.radStat[2]], Jz = k.J[2] + cross(k.w, C)[2];
      this.preT = (this.Fdes[2] * Jz - this.mu[2] * g * k.J[2]) / k.dphi;
    }
    // body contact points (ground after a rollover, and walls), ground-referenced
    const xf = 0.80, xr = xf - G.length, hw = G.width / 2, h = G.height;
    this.hull = [];
    if (P.body.hull) { for (const [x, y, z] of P.body.hull) for (const sd of y ? [1, -1] : [1]) this.hull.push([x, sd * y, z]); return; }
    for (const sd of [1, -1]) this.hull.push([xf, sd * 0.45, 0.42], [xf - 0.12, sd * 0.74, 0.42], [xr, sd * 0.45, 0.42], [xr + 0.12, sd * 0.74, 0.42],
      [-0.45, sd * hw, 0.45], [-1.9, sd * hw, 0.45], [-0.9, sd * 0.50, h - 0.10], [-2.0, sd * 0.50, h - 0.12], [-1.45, sd * 0.35, h], [-0.45, sd * 0.58, this.P.body.clearance], [-1.2, sd * 0.58, this.P.body.clearance], [-1.95, sd * 0.58, this.P.body.clearance], [-1.2, sd * 0.1, this.P.body.clearance]);
  }

  _setupEngine() {
    const E = this.P.engine, env = this.P.env;
    this.Vd = E.displacement;
    this.Amax = Math.PI / 4 * E.venturiDia * E.venturiDia * E.throttleCd * (E.venturiCount || 1);
    this.tq = E.torqueNet.map(t => t * (E.installed || 1)); this.engAxis = E.axis || [1, 0, 0];
    this.sqrtRT = Math.sqrt(287.05 * env.T0);
    // steady full-throttle manifold pressure for each speed point
    if (E.boost) { const s = E.rpmPoints.map(n => this._turboSteady(Math.max(n, 50) * RPM)); this.pmWot = s.map(q => q.pm); this.p3Wot = s.map(q => q.p3); }
    else this.pmWot = E.rpmPoints.map(n => this._pmSteady(this.Amax, Math.max(n, 50) * RPM));
    this.fmepT = w => { const n = Math.abs(w) / RPM / 1000; return (E.fmep[0] + E.fmep[1] * n + E.fmep[2] * n * n) * this.Vd / (4 * Math.PI) + E.fanTorque4000 * (n / 4) * (n / 4); };
    // idle stop: throttle opening that balances friction at idle speed
    const wi = E.idleRpm * RPM, drag = this.P.drive.spinDrag0 + this.P.drive.spinDrag1 * wi; let a = 0, b = this.Amax;
    for (let i = 0; i < 60; i++) { const m = (a + b) / 2; this._torqueAt(this._pmSteady(m, wi), wi) > drag ? b = m : a = m; }
    this.Aidle = b;
  }
  _flowThrottle(A, pm, p0 = this.P.env.p0) { // p0: pressure in front of the throttle
    const r = clamp(pm / p0, 0, 1), k = 1.4;
    const psi = r < 0.5283 ? 0.6847 : Math.sqrt(2 * k / (k - 1) * Math.max(0, Math.pow(r, 2 / k) - Math.pow(r, (k + 1) / k)));
    return A * p0 / this.sqrtRT * psi;
  }
  _flowEngine(pm, w) { return this.P.engine.volEff * this.Vd / (4 * Math.PI) * Math.max(w, 0) * pm / (this.sqrtRT * this.sqrtRT); }
  // Turbochargers as a power balance on their shaft. Pressure ratio of the compressor from shaft speed, power of the turbine from
  // the exhaust flow and the pressure in front of it (which the pistons must push against), wastegate holding the boost limit.
  _turbine(m) { const E = this.P.engine, pr = 1 + 0.6 * (m / E.turbineFlow) ** 2; return { pr, power: m * 1150 * E.exhaustTemp * E.turboEff[1] * (1 - Math.pow(pr, -0.25)) }; }
  _compressor(m, pr) { return m * 1005 * this.P.env.T0 * (Math.pow(Math.max(pr, 1), 0.2857) - 1) / this.P.engine.turboEff[0]; }
  _turboSteady(w) {
    const p0 = this.P.env.p0, top = 1 + this._interp(this.P.engine.boost, w / RPM), at = pr => { const pm = this._pmSteady(this.Amax, w, p0 * pr), m = this._flowEngine(pm, w); return { pm, pr, m, gain: this._turbine(m * 1.08).power - this._compressor(m, pr) }; };
    let q = at(1); for (let pr = 1; pr <= top + 1e-9; pr += (top - 1) / 60) { const n = at(pr); if (n.gain < 0) break; q = n; }
    let x = 0; if (q.pr > top - 0.02) { let a = 0, b = 0.95; for (let i = 0; i < 30; i++) { x = (a + b) / 2; this._turbine(q.m * 1.08 * (1 - x)).power > this._compressor(q.m, q.pr) ? a = x : b = x; } }
    return { pm: q.pm, pr: q.pr, p3: p0 * this._turbine(q.m * 1.08 * (1 - x)).pr };
  }
  _pmSteady(A, w, up = this.P.env.p0) {
    let a = 0, b = up;
    for (let i = 0; i < 50; i++) { const m = (a + b) / 2; this._flowThrottle(A, m, up) > this._flowEngine(m, w) ? a = m : b = m; }
    return (a + b) / 2;
  }
  _interp(tab, n) {
    const x = this.P.engine.rpmPoints, N = x.length;
    if (n >= x[N - 1]) return tab[N - 1] + (tab[N - 1] - tab[N - 2]) * (n - x[N - 1]) / (x[N - 1] - x[N - 2]);
    let i = 0; while (n > x[i + 1]) i++;
    // monotone-ish cubic (Catmull-Rom) through the points
    const p0 = tab[Math.max(i - 1, 0)], p1 = tab[i], p2 = tab[i + 1], p3 = tab[Math.min(i + 2, N - 1)], t = (n - x[i]) / (x[i + 1] - x[i]);
    return 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);
  }
  _pump(pm, p3 = this.P.env.p0) { return (p3 - pm) * this.Vd / (4 * Math.PI); }
  // gross (gas) torque at a given manifold pressure, before friction and pumping
  _gross(pm, w) {
    const n = Math.max(w / RPM, 0), p0 = this.P.env.p0, pr = this.P.engine.residual * p0, pw = this._interp(this.pmWot, n);
    const full = Math.max(0, this._interp(this.tq, n) + this.fmepT(w) + (this.p3Wot ? this._pump(pw, this._interp(this.p3Wot, n)) : this._pump(pw)));
    return full * Math.max(0, (pm - pr) / (pw - pr));
  }
  _torqueAt(pm, w) { return this._gross(pm, w) - this.fmepT(w) - this._pump(pm); }

  // ---------- state ----------
  reset(pose = {}) {
    const yaw = pose.yaw || 0, x = pose.x || 0, y = pose.y || 0;
    this.q = [Math.cos(yaw / 2), 0, 0, Math.sin(yaw / 2)];
    const R = quatToMat(this.q);
    this.pos = add([x, y, 0], mv(R, this.cg)); // sprung CG, world
    const v = pose.speed || 0;
    this.vel = mv(R, [v, 0, 0]); this.om = [0, 0, 0];
    this.sq = [0, 0, this.linear[2] ? 0 : this.th0, this.linear[2] ? 0 : this.th0]; this.sqd = [0, 0, 0, 0];
    this.ws = this.T.map(t => v / t.rollingRadius);
    this.u = [0, 0, 0, 0]; this.v = [0, 0, 0, 0]; this.tw = [0, 0];
    this.latDef = [0, 0, 0, 0]; this.deflWas = [0, 0, 0, 0];
    this.st = 0; this.sd = 0; // road-wheel mean steer angle and rate
    this.we = pose.running === false ? 0 : this.P.engine.idleRpm * RPM; this.wi = this.we;
    this.pm = this._pmSteady(this.Aidle, this.we || 1); if (!this.we) this.pm = this.P.env.p0;
    this.running = pose.running !== false; this.prime = this.running ? 1 : 0; this.ignition = true;
    this.gear = 0; this.lever = 0; this.leverT = 0; this.leverPhase = 0; this.grind = 0;
    this.pBrake = 0; this.Tdrum = [294.15, 294.15, 294.15, 294.15];
    this.cs = [0, 0, 0, 0]; this.twist = 0; this.turbo = 3000; this.gate = 0; this.p3 = this.P.env.p0; this.plate = 0;
    // tyres: at working temperature unless told otherwise (deg C)
    const warm = i => this.T[i].tempBest; this.Tsurf = [0, 1, 2, 3].map(i => pose.tyres ?? warm(i)); this.Tcore = [0, 1, 2, 3].map(i => pose.tyres ?? warm(i) - 15);
    this.clT = 0; this.time = 0; this.dist = 0; this.wallHit = 0;
    this.tel = { Fz: this.staticLoads.slice(), Fx: [0, 0, 0, 0], Fy: [0, 0, 0, 0], slip: [0, 0, 0, 0], alpha: [0, 0, 0, 0], camber: [0, 0, 0, 0], use: [0, 0, 0, 0], acc: [0, 0, 0], brakeT: [0, 0, 0, 0], handT: 0, clutchCap: 0, engT: 0, travel: [0, 0, 0, 0], hubs: [], axles: [], boost: 0 };
    if (this.ecu) this.ecu.reset();
  }

  // put the car rolling in gear at a steady speed (used by tests)
  setSpeed(v, gear) {
    const R = quatToMat(this.q);
    this.vel = mv(R, [v, 0, 0]); this.ws = this.T.map(t => v / t.rollingRadius);
    this.gear = this.lever = this.controls.gear = gear; this.leverPhase = 0;
    if (gear) { this.we = this.wi = this.ratio(gear) * v / this.re; }
    if (this.ecu) this.ecu.sync(gear);
  }

  ratio(g) { const D = this.P.drive; return g === 0 ? 0 : (g > 0 ? D.gears[g - 1] : -D.reverse) * D.final; }
  get speed() { return dot(this.vel, mv(quatToMat(this.q), [1, 0, 0])); }
  get re() { return this.T[2].rollingRadius; } // rolling radius of the driven wheels
  get yawRate() { const R = quatToMat(this.q); return this.om[0] * R[2] + this.om[1] * R[5] + this.om[2] * R[8]; }
  get rpm() { return this.we / RPM; }
  get handAngle() { return this.st * this.steerRatio; }

  // rear swing axle: hub path, axle direction and their derivatives with tube angle
  _rearGeom(th, sd) {
    const R = this.P.rear, Ra = R.plateOnTube, Lp = R.plateLength;
    const s = Math.sin(th), c = Math.cos(th);
    const sp = clamp((this.ballZ + Ra * s - this.plateZ) / Lp, -0.95, 0.95), cp = Math.sqrt(1 - sp * sp);
    const dphi = Ra * c / (Lp * cp);
    const ox = Lp * (1 - cp) / Ra, dox = Lp * sp * dphi / Ra; // plate swings the hub slightly forward
    const oy = Math.sqrt(1 - ox * ox - s * s), doy = -(ox * dox + s * c) / oy;
    const o = [ox, sd * oy, s], d = [dox, sd * doy, c];
    const a = mul(o, sd), w = cross(o, d), ax = dphi * a[1];
    return { o, a, J: mul(d, this.swingR), w: [w[0] + a[0] * ax, w[1] + a[1] * ax, w[2] + a[2] * ax], phi: Math.asin(sp), dphi };
  }

  // ---------- one fixed step ----------
  step(dt = DT) {
    const P = this.P, g = P.env.g, c = this.controls, tel = this.tel;
    const R = quatToMat(this.q), X = mv(R, [1, 0, 0]), Z = mv(R, [0, 0, 1]);
    const om = this.om;
    if (this.ecu) this.ecu.update(dt);
    this._steerAngles();
    // hydraulics, drum torque capacity
    const Tb = this._brakes(dt);

    let F = [0, 0, -this.ms * g], M = [0, 0, 0]; // on the sprung body, about its CG
    const links = [], cap = [0, 0, 0, 0], drag = [0, 0, 0, 0], Mspin = [0, 0, 0, 0], rrShare = [0, 0, 0, 0];
    const travel = this.sq.map((q, i) => this.linear[i] ? q : this.swingR * (Math.sin(q) - Math.sin(this.th0)));
    let Mkp = 0;

    for (let i = 0; i < 4; i++) {
      const fr = i < 2, sd = i & 1 ? -1 : 1, T = this.T[i], lin = this.linear[i];
      let r, J, Jd, w, a, phi, dphi, kinSteer = 0, kpAxis, kpShift = 0;
      if (fr && this.wbF) {
        // double wishbones: the wheel follows the linkage, and the steering axis leans with it
        const z = this.sq[i], k = this.wbF(z), t = -sd * k.g, del = this.del[i], cm = P.front.camber * DEG, rel = sub(this.hub0[i], this.kpPoint[i]);
        kpAxis = rotX(this.kp[i], t); w = [-sd * k.dg, 0, 0]; kpShift = [0, sd * k.y, z];
        const s = rotX(sub(rotate(rel, this.kp[i], del), rel), t);
        r = sub(add(add(this.hub0[i], s), kpShift), this.cg);
        J = add([0, sd * k.dy, 1], cross(w, s)); Jd = [0, sd * k.ddy, 0];
        a = rotX(rotate([0, Math.cos(cm), -sd * Math.sin(cm)], this.kp[i], del), t);
        kinSteer = this.ddel[i] * this.sd;
      } else if (!fr && this.wbR) {
        const z = this.sq[i], k = this.wbR(z), cm = P.rear.camber * DEG + k.g, toe = -sd * P.rear.toeTotal * DEG / 2 + this.cs[i];
        r = sub(add(this.hub0[i], [0, sd * k.y, z]), this.cg); J = [0, sd * k.dy, 1]; Jd = [0, sd * k.ddy, 0]; w = [-sd * k.dg, 0, 0];
        a = [-Math.sin(toe) * Math.cos(cm), Math.cos(toe) * Math.cos(cm), -sd * Math.sin(cm)];
      } else if (fr) {
        // twin parallel trailing arms: the hub moves on an arc, the knuckle does not tilt
        const La = P.front.armLength, z = clamp(this.sq[i], -0.95 * La, 0.95 * La), root = Math.sqrt(La * La - z * z);
        const dx = z / root, ddx = La * La / (root * root * root);
        kpAxis = this.kp[i];
        const del = this.del[i], rel = sub(this.hub0[i], this.kpPoint[i]);
        const p = add(this.kpPoint[i], rotate(rel, kpAxis, del));
        r = sub([p[0] + (La - root), p[1], p[2] + z], this.cg);
        J = [dx, 0, 1]; Jd = [ddx, 0, 0]; w = [0, 0, 0];
        const cm = P.front.camber * DEG;
        a = rotate([0, Math.cos(cm), -sd * Math.sin(cm)], kpAxis, del);
        kinSteer = this.ddel[i] * this.sd;
      } else {
        const th = this.sq[i], k = this._rearGeom(th, sd), h = 1e-4, k2 = this._rearGeom(th + h, sd);
        const ball = [-P.geom.wheelbase, sd * P.rear.pivotY, this.ballZ];
        r = sub(add(ball, mul(k.o, this.swingR)), this.cg);
        J = k.J; Jd = mul(sub(k2.J, k.J), 1 / h); w = k.w; a = k.a; phi = k.phi; dphi = k.dphi;
      }
      const rW = mv(R, r), JW = mv(R, J), wW = mv(R, w), aW = mv(R, a), qd = this.sqd[i];
      const kW = fr ? mv(R, kpAxis) : null;
      const hub = add(this.pos, rW);
      const vHub = add(add(this.vel, cross(om, rW)), mul(JW, qd));
      let omL = add(om, mul(wW, qd)); if (fr) omL = add(omL, mul(kW, kinSteer));

      // contact patch of a round-shouldered tyre. On the test lanes the tyre first filters the bumps into an
      // equivalent flat plane (height and slopes); everywhere else that plane is simply the level road.
      const el = Math.hypot(aW[0], aW[1]) || 1, hx = aW[1] / el, hy = -aW[0] / el; // level heading of the wheel
      const G0 = this.road && this.road.lane(hub[0], hub[1], 0.6) ? this._envelope(i, hub, hx, hy) : FLAT, N = G0.n;
      const az = dot(aW, N), dn = norm(sub(mul(aW, az), N));
      const sec = add(hub, mul(dn, T.r0 - T.crownRadius));
      const ex = norm(cross(aW, N)), ey = cross(N, ex);
      const ds = (sec[2] - G0.w) * N[2] - (sec[0] - hub[0]) * -N[0] - (sec[1] - hub[1]) * -N[1];
      const defl = T.crownRadius - ds;
      const Cp = [sec[0] - N[0] * ds + ey[0] * this.latDef[i], sec[1] - N[1] * ds + ey[1] * this.latDef[i], sec[2] - N[2] * ds + ey[2] * this.latDef[i]];
      const arm = sub(Cp, hub);
      const vC = add(vHub, cross(omL, arm));
      let Fz = 0, Fx = 0, Fy = 0, Mz = 0, rr = 0;
      const upright = Math.abs(az) < 0.85;
      if (defl > 0 && upright) {
        const rate = G0 === FLAT ? -vC[2] : (defl - this.deflWas[i]) / dt; // on bumps the ground moves under the tyre too
        Fz = Math.max(0, this.kz[i] * defl + T.cz * clamp(rate, -4, 4) + (defl > T.rimGap ? T.rimStiffness * (defl - T.rimGap) : 0));
      }
      this.deflWas[i] = Math.max(defl, 0);
      const Vx = dot(vHub, ex), Vsy = dot(vC, ey), Re = T.r0 - this.reC[i] * clamp(defl, 0, T.rimGap);
      const camber = Math.asin(clamp(az, -1, 1)) * -1; // + : top leans to the left (toward +y) is negative; force follows the lean
      if (Fz > 1) {
        const Vsx = Vx - this.ws[i] * Re, aV = Math.abs(Vx);
        // stiffness with load and pressure
        const ph = this.press[i] / T.p0, xl = Fz / (T.loadPeak * T.Fz0 * ph);
        const aCoef = T.corneringCoeff / Math.sin(2 * Math.atan(1 / T.loadPeak));
        const Cy0 = aCoef * ph * T.Fz0 * Math.sin(2 * Math.atan(xl));
        const hot = T.tempBest !== undefined, kT = hot ? clamp(1 - T.tempSoften * (this.Tcore[i] - T.tempBest + 15), 0.6, 1.35) : 1, gT = hot ? Math.max(0.6, 1 - 0.1 * ((this.Tsurf[i] - T.tempBest) / T.tempWidth) ** 2) : 1;
        const Cx = T.longCoeff * Fz * kT;
        const Cy = Cy0 * kT;
        const sl = Math.sqrt(clamp(Fz / T.Fz0, 0.1, 2)), sgx = T.relaxLong * sl, sgy = T.relaxLat * sl;
        const mf = Math.max(0.3, 1 - T.muLoad * (Fz - T.Fz0) / T.Fz0) / (1 + T.muSpeed * Math.hypot(Vsx, Vsy)) * gT;
        const mx = T.muX * mf, my = T.muY * mf;
        // carcass deflection states: relaxation length at speed, a spring when parked
        this.u[i] = (this.u[i] - Vsx * dt) / (1 + aV * dt / sgx);
        this.v[i] = (this.v[i] - Vsy * dt) / (1 + aV * dt / sgy);
        const camF = T.camberFraction * Cy * -az; // camber thrust toward the lean
        let sx = Cx * this.u[i] / sgx / (mx * Fz), sy = (Cy * this.v[i] / sgy) / (my * Fz);
        const smax = 3 + 12 * Math.min(1, aV / 3), s0 = Math.hypot(sx, sy);
        if (s0 > smax) { const f = smax / s0; this.u[i] *= f; this.v[i] *= f; sx *= f; sy *= f; }
        sy += camF / (my * Fz);
        const s = Math.hypot(sx, sy);
        if (s > 1e-9) {
          const B = 1 / T.shapeC, bs = B * s, f = Math.sin(T.shapeC * Math.atan(bs - T.shapeE * (bs - Math.atan(bs))));
          let nx = sx / s, ny = sy / s;
          const mix = smooth(2, 6, s); // when sliding, friction opposes the actual sliding direction
          if (mix > 0) {
            const kx = this.u[i] / sgx, ky = this.v[i] / sgy, l = Math.hypot(kx, ky) || 1;
            nx += mix * (kx / l - nx); ny += mix * (ky / l - ny); const q = Math.hypot(nx, ny) || 1; nx /= q; ny /= q;
          }
          Fx = mx * Fz * f * nx; Fy = my * Fz * f * ny;
          tel.use[i] = f;
          // self-aligning torque: trail shrinks to nothing as the patch starts to slide
          const half = Fz / this.press[i] / T.treadWidth / 2;
          const tr = T.trailFraction * half * Math.max(0, 1 - s / 3);
          Mz = -tr * (Fy - camF * Math.min(1, 1 / Math.max(1, s)));
          // turning the wheel on the spot: patch twist acts as a limited spring
          if (fr) {
            const lim = T.scrubFactor * my * Fz * half, kt = lim / T.scrubAngle;
            this.tw[i] = (this.tw[i] - (kinSteer + om[2]) * dt) / (1 + aV * dt / (half * 2));
            this.tw[i] = clamp(this.tw[i], -T.scrubAngle, T.scrubAngle);
            Mz += kt * this.tw[i];
          }
          // tyre carcass damping, only significant at walking pace
          const lv = Math.max(0, 1 - aV / 2);
          if (lv > 0) { const cd = 2 * T.carcassDamping * Math.sqrt(Cx / sgx * this.mass / 4) * lv * Math.max(0, 1 - s / 3); Fx -= cd * Vsx; Fy -= cd * Vsy; }
        }
        rr = (T.crr0 + T.crr2 * Vx * Vx) * Math.pow(T.p0 / this.press[i], T.crrPressureExp) * Fz * Re;
        if (hot) { // rubbing heats the tread, flexing heats the carcass; air and road cool the tread
          const air = T.heatAir[0] + T.heatAir[1] * aV, flow = T.heatLink * (this.Tsurf[i] - this.Tcore[i]), amb = P.env.T0 - 273.15;
          this.Tsurf[i] += (0.5 * Math.abs(Fx * Vsx + Fy * Vsy) - flow - air * (this.Tsurf[i] - amb)) * dt / T.heatSurface; this.Tcore[i] += (flow + Math.abs(rr * this.ws[i]) * 0.7) * dt / T.heatCore;
        }
        tel.slip[i] = aV > 0.5 ? -Vsx / aV : 0; tel.alpha[i] = aV > 0.5 ? Math.atan2(-Vsy, aV) / DEG : 0;
      } else { this.u[i] = this.v[i] = 0; tel.use[i] = 0; tel.slip[i] = 0; tel.alpha[i] = 0; }
      const cst = (fr ? P.front : P.rear).compSteer; if (cst) this.cs[i] += (-cst * DEG * Fy / 1000 - this.cs[i]) * Math.min(1, dt / 0.01);
      this.latDef[i] += (clamp(Fy / T.kLat, -0.05, 0.05) - this.latDef[i]) * Math.min(1, dt / 0.02);

      const Fw = add(add(mul(ex, Fx), mul(ey, Fy)), mul(N, Fz));
      const Mt = add(cross(arm, Fw), mul(N, Mz));
      if (fr) { // torque about the steering axis
        const rk = sub(Cp, add(this.pos, mv(R, sub(kpShift ? add(this.kpPoint[i], kpShift) : this.kpPoint[i], this.cg))));
        const kt = dot(add(cross(rk, Fw), mul(N, Mz)), kW);
        Mkp += kt * this.ddel[i];
      }
      Mspin[i] = dot(Mt, aW); cap[i] = Tb[i] + rr; rrShare[i] = rr; if (!fr && P.drive.axleDrag) { drag[i] = (P.drive.axleDrag[0] + P.drive.axleDrag[1] * Math.abs(this.ws[i])) / 2; cap[i] += drag[i]; }
      tel.Fz[i] = Fz; tel.Fx[i] = Fx; tel.Fy[i] = Fy; tel.travel[i] = travel[i];
      tel.camber[i] = sd * Math.asin(clamp(-az, -1, 1)) / DEG; // + = top outward, relative to the road
      tel.hubs[i] = hub; tel.axles[i] = aW;

      // springs, anti-roll bar, equaliser, dampers and stops as a generalised force on this link
      let Q;
      const A = fr ? P.front : P.rear, zt = travel[i], tw = this.twist ? (fr ? -0.25 : 0.25) * sd * this.twist * (fr ? P.geom.trackFront : P.geom.trackRear) : 0, zs = tw || this.ecu ? zt + tw + (this.ecu && fr ? this.ecu.ride : 0) : zt;
      const vz = lin ? qd : J[2] * qd, dsc = this.ecu ? this.ecu.damp[i] : 1, damp = -(vz > 0 ? A.damperBump : A.damperRebound) * dsc * vz / (1 + P.rear.damperDigression * Math.abs(vz));
      let stop = 0; const ks = P.rear.bumpStopRate, over = zt > 0 ? zt - (A.bumpTravel - P.rear.bumpStopLength[0]) : zt + (A.droopTravel - P.rear.bumpStopLength[1]);
      if ((zt > 0 && over > 0) || (zt < 0 && over < 0)) stop = -ks * over * (0.25 + Math.abs(over) / 0.02) - 0.02 * ks * vz * 0.5;
      if (lin) Q = -(this.preF[i] + A.wheelRate * zs) - A.arb * (zt - travel[i ^ 1] + 2 * tw) + damp + stop;
      else {
        const zm = (travel[2] + travel[3]) / 2, eq = zm > A.equalizerClearance ? -A.equalizerRate * (zm - A.equalizerClearance) : 0;
        Q = -(this.preT + this.torsionK * phi) * dphi + (eq + damp + stop) * J[2];
      }
      links.push({ m: this.mu[i], r: rW, J: JW, Jd: mv(R, Jd), w: wW, a: aW, qd, Q, Fw, Mt, omL });
    }

    if (P.geom.torsion && this.linear[2]) { // the body itself twists a little between the axles
      const T = (-(links[0].Q - links[1].Q) * P.geom.trackFront + (links[2].Q - links[3].Q) * P.geom.trackRear) / 4; this.twist += (T / (P.geom.torsion / DEG) - this.twist) * Math.min(1, dt / 0.02);
    }
    // wheel spin, engine, clutch, gearbox
    const dl = this._driveline(dt, Mspin, cap);
    const Jw = [P.tyre.spinInertiaFront, P.tyre.spinInertiaFront, P.tyre.spinInertiaRear, P.tyre.spinInertiaRear];
    M = add(M, mul(mv(R, this.engAxis), -P.engine.inertia * dl.engAcc)); // reaction to the crankshaft speeding up

    // assemble the coupled body + suspension equations
    const Ib = this.Ib, RI = new Array(9), Iw = new Array(9);
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) RI[a * 3 + b] = R[a * 3] * Ib[b] + R[a * 3 + 1] * Ib[3 + b] + R[a * 3 + 2] * Ib[6 + b];
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) Iw[a * 3 + b] = RI[a * 3] * R[b * 3] + RI[a * 3 + 1] * R[b * 3 + 1] + RI[a * 3 + 2] * R[b * 3 + 2];
    const K = new Float64Array(36), rhs = new Float64Array(6);
    let mt = this.ms;
    M = sub(M, cross(om, mv(Iw, om)));
    this._aero(R, X, F0 => { F = add(F, F0); }, M0 => { M = add(M, M0); });
    this._contacts(R, (f, rc) => { F = add(F, f); M = add(M, cross(rc, f)); });
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) K[(a + 3) * 6 + b + 3] = Iw[a * 3 + b];
    const elim = [];
    for (let i = 0; i < 4; i++) {
      const L = links[i], m = L.m, r = L.r;
      const share = cap[i] > 0 ? rrShare[i] / cap[i] : 0, brakeT = dl.fric[i] * (1 - share);
      tel.brakeT[i] = drag[i] ? dl.fric[i] * (1 - (rrShare[i] + drag[i]) / cap[i]) : brakeT;
      // the wheel bearing passes everything except torque about the axle; that goes via drive or brake
      const Tdrive = Jw[i] * dl.acc[i] - dl.fric[i] - Mspin[i];
      let Ml = add(L.Mt, mul(L.a, -Mspin[i] - brakeT));
      Ml = sub(Ml, mul(cross(L.omL, L.a), Jw[i] * this.ws[i])); // gyroscopic
      const bias = add(add(cross(om, cross(om, r)), mul(cross(om, L.J), 2 * L.qd)), mul(L.Jd, L.qd * L.qd));
      const Fl = [L.Fw[0] - m * bias[0], L.Fw[1] - m * bias[1], L.Fw[2] - m * bias[2] - m * g];
      F = add(F, Fl); M = add(M, add(cross(r, Fl), Ml));
      if (i > 1) M = sub(M, mul(L.a, Tdrive));
      const q = L.Q + dot(L.J, Fl) + dot(L.w, Ml);
      mt += m;
      const rr2 = dot(r, r);
      const sk = [0, r[2], -r[1], -r[2], 0, r[0], r[1], -r[0], 0]; // -[r]x
      for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) {
        K[a * 6 + b + 3] += m * sk[a * 3 + b]; K[(b + 3) * 6 + a] += m * sk[a * 3 + b];
        K[(a + 3) * 6 + b + 3] += m * ((a === b ? rr2 : 0) - r[a] * r[b]) + (a === b ? this.Id : 0);
      }
      const cm = cross(r, L.J), col = [m * L.J[0], m * L.J[1], m * L.J[2], m * cm[0] + this.Id * L.w[0], m * cm[1] + this.Id * L.w[1], m * cm[2] + this.Id * L.w[2]];
      const d = m * dot(L.J, L.J) + this.Id * dot(L.w, L.w);
      elim.push({ col, d, q });
    }
    for (let a = 0; a < 3; a++) K[a * 7] += mt;
    for (let a = 0; a < 3; a++) { rhs[a] = F[a]; rhs[a + 3] = M[a]; }
    for (const e of elim) for (let a = 0; a < 6; a++) { const f = e.col[a] / e.d; rhs[a] -= f * e.q; for (let b = 0; b < 6; b++) K[a * 6 + b] -= f * e.col[b]; }
    const x = solve6(K, rhs);
    const acc = [x[0], x[1], x[2]], al = [x[3], x[4], x[5]];

    // integrate (semi-implicit Euler)
    this.vel = add(this.vel, mul(acc, dt)); this.om = add(om, mul(al, dt));
    for (let i = 0; i < 4; i++) {
      const e = elim[i]; let s = e.q; for (let a = 0; a < 6; a++) s -= e.col[a] * x[a];
      this.sqd[i] += s / e.d * dt; this.sq[i] += this.sqd[i] * dt;
      if (!this.linear[i]) this.sq[i] = clamp(this.sq[i], -0.6, 0.6);
    }
    this.pos = add(this.pos, mul(this.vel, dt));
    const [w0, x0, y0, z0] = this.q, o = this.om, h = dt / 2;
    let q = [w0 - h * (o[0] * x0 + o[1] * y0 + o[2] * z0), x0 + h * (o[0] * w0 + o[1] * z0 - o[2] * y0), y0 + h * (o[1] * w0 + o[2] * x0 - o[0] * z0), z0 + h * (o[2] * w0 + o[0] * y0 - o[1] * x0)];
    const ql = Math.hypot(...q); this.q = q.map(v => v / ql);
    this._steering(dt, Mkp);
    // heat into the drums or discs
    const B = P.brake, sp = Math.hypot(this.vel[0], this.vel[1]);
    for (let i = 0; i < 4; i++) {
      const pw = Math.abs(tel.brakeT[i] * this.ws[i]), C = (i < 2 ? B.discMassFront || B.drumMassFront : B.discMassRear || B.drumMassRear) * B.drumCp;
      this.Tdrum[i] += (pw - (B.coolA + B.coolB * sp) * (this.Tdrum[i] - P.env.T0)) / C * dt;
    }
    // accelerometer at the sprung CG, body axes, in g (gravity removed)
    const ab = mtv(R, acc), f = Math.min(1, dt / 0.03);
    for (let a = 0; a < 3; a++) tel.acc[a] += (ab[a] / g - tel.acc[a]) * f;
    this.dist += sp * dt; this.time += dt; this.up = Z[2];
  }

  _steerAngles() {
    const s = this.st, k = this.sK, tf = this.P.front.toeTotal * DEG / 2;
    // left wheel is the inner one for a left (+) turn; the right wheel is the mirror image
    this.del = [s + k * s * s - tf + this.cs[0], s - k * s * s + tf + this.cs[1]];
    this.ddel = [1 + 2 * k * s, 1 - 2 * k * s];
  }
  _steering(dt, Mkp) {
    const S = this.P.steer, c = this.controls, n = this.steerRatio;
    const J = 2 * S.knuckleInertia + S.wheelInertia * n * n;
    let hand = 0;
    if (c.hands) { // the driver's arms: a spring and damper toward the wanted wheel angle, limited to human strength
      const want = clamp(c.steer, -1, 1) * this.handMax, e = want - this.handAngle;
      hand = clamp(S.armStiffness * e - S.armDamping * this.sd * n, -S.armTorque, S.armTorque);
    }
    this.tel.handT = hand;
    let sd = this.sd + (Mkp + hand * n * (1 + (S.assist || 0)) - S.damping * n * n * this.sd) / J * dt;
    const fr = S.friction * n / J * dt; sd = Math.abs(sd) <= fr ? 0 : sd - Math.sign(sd) * fr;
    this.sd = sd; this.st += sd * dt;
    if (Math.abs(this.st) > this.sMax) { this.st = Math.sign(this.st) * this.sMax; this.sd = 0; }
  }

  _brakes(dt) {
    const B = this.P.brake, c = this.controls;
    const Am = Math.PI / 4 * B.masterDia ** 2;
    const pT = clamp(c.brake, 0, 1) * B.pedalForceMax * B.pedalRatio * B.hydraulicEff * (B.servo || 1) / Am;
    this.pBrake += (pT - this.pBrake) * Math.min(1, dt / B.lag);
    const out = [], pw = this.ecu ? this.ecu.brakes(dt, this.pBrake) : null;
    for (let i = 0; i < 4; i++) {
      if (B.type === 'disc') { // two pads per disc; a valve holds back part of the rear pressure in hard stops
        const mu = B.mu0 / (1 + B.fadePerK * Math.max(0, this.Tdrum[i] - this.P.env.T0)), p = pw ? pw[i] : i < 2 ? this.pBrake : Math.min(this.pBrake, B.limiterPressure + B.limiterSlope * (this.pBrake - B.limiterPressure));
        out.push(2 * mu * p * (i < 2 ? B.pistonAreaFront : B.pistonAreaRear) * (i < 2 ? B.radiusFront : B.radiusRear) + (i > 1 ? clamp(c.handbrake, 0, 1) * B.handbrakeTorque * mu / B.mu0 : 0)); continue;
      }
      const d = i < 2 ? B.cylFront : B.cylRear, mu = B.mu0 / (1 + B.fadePerK * Math.max(0, this.Tdrum[i] - this.P.env.T0));
      const sf = B.shoeB * (mu / (1 - B.shoeA * mu) + mu / (1 + B.shoeA * mu));
      let t = this.pBrake * Math.PI / 4 * d * d * sf * B.drumRadius;
      if (i > 1) t += clamp(c.handbrake, 0, 1) * B.handbrakeTorque * mu / B.mu0;
      out.push(t);
    }
    return out;
  }

  clutchCapacity(pedal) {
    if (this.ecu) return this.ecu.cmd.clutchT;
    const D = this.P.drive, x = clamp((D.clutchBiteStart - pedal) / (D.clutchBiteStart - D.clutchBiteEnd), 0, 1);
    return D.clutchTorque * Math.pow(x, D.clutchCurve);
  }

  _driveline(dt, Mspin, cap) {
    const P = this.P, E = P.engine, D = P.drive, T = P.tyre, c = this.ecu ? this.ecu.cmd : this.controls;
    const acc = [0, 0, 0, 0], fric = [0, 0, 0, 0];
    for (let i = 0; i < 2; i++) { // undriven front wheels
      const J = T.spinInertiaFront, w = this.ws[i] + Mspin[i] * dt / J, lim = cap[i] * dt / J, f = clamp(-w, -lim, lim);
      acc[i] = (w + f - this.ws[i]) / dt; fric[i] = f * J / dt; this.ws[i] = w + f;
    }
    this._gearLever(dt);
    // engine gas torque
    const a0 = E.throttleClosed, lagT = E.throttleLag; if (lagT) this.plate += (clamp(c.throttle, 0, 1) - this.plate) * Math.min(1, dt / lagT);
    const ang = a0 + (lagT ? this.plate : clamp(c.throttle, 0, 1)) * (Math.PI / 2 - a0), turbo = !!E.boost;
    let up = P.env.p0;
    if (turbo) { // boost in front of the throttle
      const p0 = P.env.p0, pr = 1 + (this.turbo / (E.turboSpeed * RPM)) ** 2, flow = this._flowEngine(this.pm, this.we), hotGas = flow * 1.08, limit = this._interp(E.boost, Math.max(this.we / RPM, 0));
      this.gate = clamp(this.gate + ((pr - 1 - limit) * 40 - this.gate * 0.0) * dt * 4, 0, 0.9); const x = clamp(this.gate + (pr - 1 - limit) * 4, 0, 0.92), t = this._turbine(hotGas * (1 - x));
      this.p3 = p0 * t.pr; this.turbo = Math.max(1500, this.turbo + (t.power - this._compressor(flow, pr) - 3e-6 * this.turbo * this.turbo) / (E.turboInertia * this.turbo) * dt); up = p0 * pr; this.tel.boost = pr - 1;
    }
    const A = this.Aidle * (this.ecu ? 1 + c.idle : 1) + (this.Amax - this.Aidle) * (1 - Math.cos(ang) / Math.cos(a0));
    const w = this.we, n = w / RPM;
    const ns = E.venturiCount > 1 ? 8 : 1; // separate throttles close to each cylinder fill in well under a millisecond
    for (let k = 0; k < ns; k++) this.pm = clamp(this.pm + (this._flowThrottle(A, this.pm, up) - this._flowEngine(this.pm, w)) * this.sqrtRT * this.sqrtRT / E.manifoldVolume * dt / ns, 5000, up);
    const cranking = c.starter && this.ignition && n < 500;
    if (cranking) this.prime = Math.min(1, this.prime + Math.max(w, 0) * dt / (2 * Math.PI) / E.primeTurns);
    let fire = this.ignition && this.prime >= 1 ? smooth(E.fireLow, E.fireFull, n) : 0;
    if (cranking && this.prime >= 1 && n > 60) fire = Math.max(fire, E.crankFire);
    if (n < 120 && !cranking) this.prime = 0; // stalled
    this.running = fire > 0.05;
    let Te = this._gross(this.pm, w) * fire; if (this.ecu) Te *= 1 - c.cut;
    if (cranking) Te += E.starterStall * Math.max(0, 1 - n / E.starterFree);
    const engFric = n > 100 ? this.fmepT(w) + this._pump(this.pm, this.p3) : E.breakaway;
    this.tel.engT = Te - engFric; this.tel.cranking = cranking;

    // solve engine, clutch, synchro and brakes together with friction limits (true stick and slip)
    const G = this.ratio(this.gear), Jr = T.spinInertiaRear, Ji = D.inputInertia, Je = E.inertia;
    const locked = this.gear !== 0;
    let we = this.we + Te * dt / Je, wl, wr, wi;
    let mLL, mLR; // inverse inertia of the two rear wheels
    if (locked) {
      const a = Ji * G * G / 4, d = Jr * Jr + 2 * Jr * a;
      mLL = (Jr + a) / d; mLR = -a / d;
      const mean = (this.ws[2] + this.ws[3]) / 2; this.wi = G * mean;
      wl = this.ws[2] + (mLL * Mspin[2] + mLR * Mspin[3]) * dt; wr = this.ws[3] + (mLR * Mspin[2] + mLL * Mspin[3]) * dt;
      wi = G * (wl + wr) / 2;
    } else { mLL = 1 / Jr; mLR = 0; wl = this.ws[2] + Mspin[2] * dt / Jr; wr = this.ws[3] + Mspin[3] * dt / Jr; wi = this.wi; }
    const eff = locked ? D.meshEff[Math.max(this.gear, 1) - 1] : 1;
    const capCl = this.clutchCapacity(c.clutch) * dt, capDrag = (D.spinDrag0 + D.spinDrag1 * Math.abs(this.wi) + (1 - eff) * Math.abs(this.clT)) * dt;
    const syn = this.leverPhase === 3 && this.lever > 0, Gs = this.ratio(this.lever), capSyn = syn ? D.synchroTorque * dt : 0;
    const gi = G / 2, kIn = locked ? gi * gi * 2 * (mLL + mLR) : 1 / Ji;
    // limited-slip differential: clutch packs resist a speed difference between the rear wheels, harder the more torque passes through
    const zf = !!D.lsdPreload, axT = Math.abs(this.clT * G), kX = mLL - mLR;
    const capX = zf ? (D.lsdPreload + (this.clT * G > 0 ? D.lsdPower : D.lsdCoast) * axT + (this.ecu ? this.ecu.lock : 0)) * dt / 2 : 0; let lX = 0;
    let lE = 0, lC = 0, lD = 0, lL = 0, lR = 0, lS = 0; const cE = engFric * dt, cL = cap[2] * dt, cR = cap[3] * dt;
    const pushIn = imp => { if (locked) { const k = gi * (mLL + mLR) * imp; wl += k; wr += k; wi = G * (wl + wr) / 2; } else wi += imp / Ji; };
    for (let it = 0; it < 24; it++) {
      let o = lL; lL = clamp(lL - wl / mLL, -cL, cL); o = lL - o; wl += mLL * o; wr += mLR * o; if (locked) wi = G * (wl + wr) / 2;
      o = lR; lR = clamp(lR - wr / mLL, -cR, cR); o = lR - o; wr += mLL * o; wl += mLR * o; if (locked) wi = G * (wl + wr) / 2;
      if (zf) { o = lX; lX = clamp(lX - (wl - wr) / (2 * kX), -capX, capX); o = lX - o; wl += kX * o; wr -= kX * o; }
      o = lE; lE = clamp(lE - we * Je, -cE, cE); we += (lE - o) / Je;
      o = lD; lD = clamp(lD - wi / kIn, -capDrag, capDrag); pushIn(lD - o);
      o = lC; lC = clamp(lC + (we - wi) / (1 / Je + kIn), -capCl, capCl); o = lC - o; we -= o / Je; pushIn(o);
      if (syn) {
        o = lS; const k = 1 / Ji + Gs * Gs / 4 * 2 / Jr;
        lS = clamp(lS + (Gs * (wl + wr) / 2 - wi) / k, -capSyn, capSyn); o = lS - o; wi += o / Ji; wl -= Gs / 2 * o / Jr; wr -= Gs / 2 * o / Jr;
      }
    }
    this.clT = lC / dt; this.tel.lock = 2 * lX / dt; this.tel.clutchCap = capCl / dt; this.tel.clutchT = this.clT; this.tel.clutchSlip = we - wi;
    acc[2] = (wl - this.ws[2]) / dt; acc[3] = (wr - this.ws[3]) / dt; fric[2] = lL / dt; fric[3] = lR / dt;
    const engAcc = (we - this.we) / dt;
    this.we = we; this.wi = wi; this.ws[2] = wl; this.ws[3] = wr;
    return { acc, fric, engAcc };
  }

  // lever: 0 = at rest, 1 = coming out of gear, 2 = crossing the gate, 3 = baulk ring matching speeds
  _gearLever(dt) {
    const D = this.P.drive, want = (this.ecu ? this.ecu.cmd : this.controls).gear;
    this.grind = Math.max(0, this.grind - dt);
    if (want !== this.lever) { this.lever = want; this.leverPhase = this.gear !== 0 ? 1 : 2; this.leverT = 0; }
    if (!this.leverPhase) return;
    this.leverT += dt;
    if (this.leverPhase === 1 && this.leverT >= D.leverOut) { this.gear = 0; this.leverPhase = 2; this.leverT = 0; }
    if (this.leverPhase === 2 && this.leverT >= D.leverAcross) { this.leverPhase = this.lever === 0 ? 0 : 3; this.leverT = 0; }
    if (this.leverPhase === 3) {
      const d = this.wi - this.ratio(this.lever) * (this.ws[2] + this.ws[3]) / 2;
      if (Math.abs(d) < (this.lever > 0 ? 1.5 : D.crashSpeed)) { this.gear = this.lever; this.leverPhase = 0; }
      else if (this.lever < 0 || this.leverT > 0.7) this.grind = 0.2; // gears crunch until the clutch is pressed or speeds match
    }
  }

  // Tyre enveloping: two elliptical cams one behind the other, on the left and right edges of the tread, roll over
  // the true profile. Their mean height is the effective road height and their differences give its slopes.
  // Sample points stay fixed on the road, so a sharp edge is met smoothly instead of in steps.
  _envelope(i, hub, hx, hy) {
    const T = this.T[i], ae = T.camLength * T.r0, be = T.camHeight * T.r0, half = clamp(this.tel.Fz[i] / this.press[i] / T.treadWidth / 2, 0.02, 0.15), ls = T.camSpacing * 2 * half, ds = 0.02, lw = T.treadWidth * 0.8;
    const key = i > 1 && this.P.tyreRear ? 'camR' : 'camF'; if (!this[key]) { const n = Math.floor(0.8 * ae / 0.001); const tb = this[key] = new Float64Array(n + 2); for (let k = 0; k < n + 2; k++) tb[k] = be * (1 - Math.pow(1 - Math.pow(Math.min(1, k * 0.001 / ae), T.camPower), 1 / T.camPower)); }
    const tab = this[key], reach = 0.55 * ae, road = this.road, s0 = hub[0] * hx + hub[1] * hy; const H = [0, 0, 0, 0];
    for (let c = 0; c < 4; c++) {
      const off = (c & 1 ? -0.5 : 0.5) * ls, lat = (c & 2 ? -0.5 : 0.5) * lw, bx = hub[0] - hy * lat, by = hub[1] + hx * lat, sc = s0 + off;
      let best = road.height(bx + hx * off, by + hy * off);
      for (let k = Math.ceil((sc - reach) / ds); k * ds <= sc + reach; k++) { const u = k * ds - sc, q = off + u, t = Math.abs(u) * 1000, j = t | 0, h = road.height(bx + hx * q, by + hy * q) - (tab[j] + (tab[j + 1] - tab[j]) * (t - j)); if (h > best) best = h; }
      H[c] = best;
    }
    const w = (H[0] + H[1] + H[2] + H[3]) / 4, sf = (H[0] + H[2] - H[1] - H[3]) / 2 / ls, sl = (H[0] + H[1] - H[2] - H[3]) / 2 / lw;
    return { w, n: norm([-hx * sf + hy * sl, -hy * sf - hx * sl, 1]) };
  }

  _aero(R, X, addF, addM) {
    const A = this.P.aero, L = this.P.geom.wheelbase, v = this.vel, V2 = dot(v, v); if (V2 < 0.01) return;
    const vb = mtv(R, v), q = 0.5 * this.P.env.rho * A.area * V2, V = Math.sqrt(V2);
    const be = Math.atan2(vb[1], Math.abs(vb[0]) + 1e-6), sb = Math.sin(be), fwd = clamp(vb[0] / V, -1, 1), f2 = fwd * fwd;
    // drag along the airflow; side force, lift and yawing moment from the air slip angle
    const mid = -L / 2, clF = A.clFront;
    const fl = this.ecu ? this.ecu.flap : null, cd = fl ? A.cd + A.flapDrag * (A.flapDragFront * (fl[0] + fl[1]) + (1 - A.flapDragFront) * (fl[2] + fl[3])) / 2 : A.cd;
    let F = [-q * cd * fwd, -q * (cd * vb[1] / V * (1 - Math.abs(sb)) + A.cySlope * 0.5 * Math.sin(2 * be) * Math.abs(fwd) + A.crossflow * sb * Math.abs(sb)), q * (clF + A.clRear) * f2];
    let M = [0, 0, 0];
    const at = (p, f) => { M = add(M, cross(sub(p, this.cg), f)); };
    at([mid, 0, A.centreHeight], [F[0], 0, 0]); at([mid, 0, 0.0], [0, F[1], 0]);
    at([0, 0, 0], [0, 0, q * clF * f2]); at([-L, 0, 0], [0, 0, q * A.clRear * f2]);
    if (fl) for (let i = 0; i < 4; i++) { const f = q * (i < 2 ? A.flapLiftFront : A.flapLiftRear) / 2 * fl[i] * f2; F[2] += f; at([i < 2 ? 0.1 : -L, (i & 1 ? -1 : 1) * A.flapArm[i >> 1], 0.5], [0, 0, f]); }
    M[0] += q * L * A.clRoll * sb; // side force acts above the road
    M[2] += -q * L * A.cnSlope * 0.5 * Math.sin(2 * be) * Math.sign(vb[0] || 1); // turns the nose away from the wind
    addF(mv(R, F)); addM(mv(R, M));
  }

  _contacts(R, push) {
    const S = this.P.body, H = this.wallHalf, sx = Math.abs(this.pos[0]), sy = Math.abs(this.pos[1]);
    const nearWall = Math.max(sx, sy) > H - 4, rough = this.road && this.road.lane(this.pos[0], this.pos[1], 3), near = this.obstacles ? this.obstacles.filter(o => Math.hypot(o.x - this.pos[0], o.y - this.pos[1]) < o.r + 4.5) : [], low = rough || near.length || R[8] < 0.8 || this.pos[2] < 0.35;
    if (!nearWall && !low) return;
    const hit = (rc, v, pen, n, k) => {
      const vn = dot(v, n), fn = Math.max(0, k * pen * (vn > 0 ? 1 - (1 - S.rebound) * Math.min(1, vn / 0.05) : 1 + 0.9 * Math.min(1, -vn))); if (!fn) return;
      const vt = sub(v, mul(n, vn)), l = Math.hypot(...vt), fr = S.friction * fn / Math.max(l, 0.15);
      push(sub(mul(n, fn), mul(vt, fr)), rc);
    };
    for (const p of this.hull) {
      const rc = mv(R, sub(p, this.cg)), w = add(this.pos, rc), v = add(this.vel, cross(this.om, rc));
      const gz = rough ? this.road.height(w[0], w[1]) : 0; if (w[2] < gz) hit(rc, v, gz - w[2], [0, 0, 1], S.roadStiffness);
      for (const o of near) { const dx = w[0] - o.x, dy = w[1] - o.y, d = Math.hypot(dx, dy); if (d < o.r && w[2] < 1.3) { hit(rc, v, o.r - d, [dx / (d || 1), dy / (d || 1), 0], S.wallStiffness); this.wallHit = this.time; this.hits = (this.hits || 0) + 1; } }
      for (let a = 0; a < 2; a++) if (Math.abs(w[a]) > H) {
        const n = [0, 0, 0]; n[a] = -Math.sign(w[a]); hit(rc, v, Math.abs(w[a]) - H, n, S.wallStiffness); this.wallHit = this.time;
      }
    }
  }
}

function solve6(K, b) { // symmetric positive definite: Cholesky
  const L = new Float64Array(36), y = new Float64Array(6), x = new Float64Array(6);
  for (let i = 0; i < 6; i++) for (let j = 0; j <= i; j++) {
    let s = K[i * 6 + j]; for (let k = 0; k < j; k++) s -= L[i * 6 + k] * L[j * 6 + k];
    L[i * 6 + j] = i === j ? Math.sqrt(s) : s / L[j * 6 + j];
  }
  for (let i = 0; i < 6; i++) { let s = b[i]; for (let k = 0; k < i; k++) s -= L[i * 6 + k] * y[k]; y[i] = s / L[i * 7]; }
  for (let i = 5; i >= 0; i--) { let s = y[i]; for (let k = i + 1; k < 6; k++) s -= L[k * 6 + i] * x[k]; x[i] = s / L[i * 7]; }
  return x;
}
export { clamp, smooth, quatToMat, wishbone, DEG, RPM };
