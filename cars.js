// How each car looks: where its lamps, wheels, steering wheel and instruments are in its 3D model.
// Nothing here affects how a car drives; that is in physics.js and the car's data file.
import * as THREE from './three.module.min.js';
const V3 = THREE.Vector3;

export function split(geo, keep) { // geometry made of the triangles for which keep(centre x, vertex id, centre y, centre z) is true
  const src = geo.index.array, p = geo.attributes.position, out = [];
  for (let i = 0; i < src.length; i += 3) { const [a, b, c] = [src[i], src[i + 1], src[i + 2]]; if (keep((p.getX(a) + p.getX(b) + p.getX(c)) / 3, a, (p.getY(a) + p.getY(b) + p.getY(c)) / 3, (p.getZ(a) + p.getZ(b) + p.getZ(c)) / 3)) out.push(a, b, c); }
  const g = geo.clone(); g.setIndex(out); return g;
}
function islands(geo) { // label connected pieces, joining vertices at the same place
  const p = geo.attributes.position, n = p.count, par = new Int32Array(n), map = new Map(); const f = x => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
  for (let i = 0; i < n; i++) { par[i] = i; const k = [p.getX(i), p.getY(i), p.getZ(i)].map(v => Math.round(v * 1e4)).join(); if (map.has(k)) par[i] = f(map.get(k)); else map.set(k, i); }
  const t = geo.index.array; for (let i = 0; i < t.length; i += 3) { const a = f(t[i]); par[f(t[i + 1])] = a; par[f(t[i + 2])] = f(a); }
  const box = {}; for (let i = 0; i < n; i++) { const r = f(i), b = box[r] || (box[r] = new THREE.Box3()); b.expandByPoint(new V3().fromBufferAttribute(p, i)); } return { f, box };
}
// chain of transforms from a mesh up to a named node (or the top)
function chain(o, stop) { const M = new THREE.Matrix4(); for (let n = o; n && n.name !== stop; n = n.parent) { n.updateMatrix(); M.premultiply(n.matrix); } return M; }
// column axis: normal of the steering wheel rim, found from its shape (perpendicular to the widest fore-aft spread)
function columnAxis(geo) { const p = geo.attributes.position, id = new Set(geo.index.array); let a = 0, b = 0, c = 0; for (const i of id) { const y = p.getY(i), z = p.getZ(i); if (Math.hypot(p.getX(i), y, z) < 0.15) continue; a += y * y; b += y * z; c += z * z; } const th = 0.5 * Math.atan2(2 * b, a - c); return new V3(0, -Math.sin(th), Math.cos(th)).normalize(); }
function dot(parent, at, normal, colour, r = 0.0034) { const d = new THREE.Mesh(new THREE.CircleGeometry(r, 16), new THREE.MeshBasicMaterial({ color: colour, toneMapped: false })); d.position.copy(at); d.quaternion.setFromUnitVectors(new V3(0, 0, 1), normal); parent.add(d); return d; }
const mesh = (g, m, parent) => { const q = new THREE.Mesh(g, m); q.castShadow = q.receiveShadow = !m.transparent; parent.add(q); return q; };

// ---------------------------------------------------------------- Beetle
// The file is 1/100 scale with y up and the nose along +z. Rims, drums and hubs are separate parts but each axle's
// two tyres are one mesh, so tyres are split left/right here. The steering wheel is cut out of the interior mesh.
const beetle = {
  short: 'Beetle', data: './car-data.json', model: './beetle.glb', chase: { back: 6.4, up: 2.05, look: 0.95, mid: -1.2 }, eye: [0.262, 0.905, 0.02], tilt: 0.055, brake: 'Drum °C', rev: 5500, red: 4600,
  credit: 'Car model: “1968 Volkswagen Beetle” by Ddiaz Design, Sketchfab, CC BY-NC-SA 4.0, adapted here.',
  lamps: {
    head: () => [0.5155, 0.385, 1.77],
    small: [['rearAll', 'red', 0.549, 0.41, -1.61, -1], ['frontAll', 'amber', 0.549, 0.603, 1.49, 1], ['rev', 'bulb', 0.549, 0.347, -1.61, -1]],
    zones: [['head', 'head', 'warm', 0.5155, 0.385, 1.781, 1, 0.0205], ['front', 'frontAll', 'amber', 0.523, 0.603, 1.487, 1, 0.0028], ['turn', 'turn', 'red', 0.549, 0.452, -1.555, -1, 0.0035], ['tail', 'tail', 'red', 0.549, 0.398, -1.60, -1, 0.0052], ['rev', 'rev', 'bulb', 0.549, 0.347, -1.622, -1, 0.0042]]
  },
  build({ gltf, car, lamps, root, wheels }) {
    const WZ = [1.3271, -1.0832], WY = 0.1073, WX = 0.669, MS = car.P.geom.wheelbase / (WZ[0] - WZ[1]), out = { handwheel: null };
    const mats = new Map(), fix = m => { if (mats.has(m)) return mats.get(m); let r = m;
      if (m.name.includes('Glass')) r = new THREE.MeshStandardMaterial({ color: 0x9fb0b4, transparent: true, opacity: 0.16, roughness: 0.05, metalness: 0.2, depthWrite: false, side: THREE.DoubleSide });
      else { if (m.transmission) m.transmission = 0; if (m.name === 'llanta') { m.roughness = 0.95; m.envMapIntensity = 0.3; } } mats.set(m, r); return r; };
    const body = new THREE.Group(); root.add(body); body.scale.setScalar(MS); body.position.set(0, car.hub0[0][2] - WY * MS, -WZ[0] * MS); body.add(lamps.root); out.body = body;
    const list = []; gltf.scene.traverse(o => { if (o.isMesh) list.push(o); });
    for (const o of list) {
      const geo = o.geometry.clone().applyMatrix4(chain(o, 'RootNode')), mat = fix(o.material), nm = o.name + (o.parent ? o.parent.name : ''); geo.computeBoundingBox();
      const c = geo.boundingBox.getCenter(new V3()), add = (g, parent) => mesh(g, mat, parent);
      const taken = this.take(lamps, geo, o.material); if (taken) { for (const [g, m] of taken) body.add(new THREE.Mesh(g, m)); continue; }
      const toWheel = (g, i) => { const sd = i & 1 ? -1 : 1; g.translate(-sd * WX, -WY, -WZ[i >> 1]); g.scale(MS, MS, MS); add(g, wheels[i].spin); };
      if (/llanta/.test(nm)) for (const sd of [0, 1]) toWheel(split(geo, x => sd ? x < 0 : x > 0), (c.z > 0 ? 0 : 2) + sd);
      else if (/SM_(Hub|Disk)/.test(nm)) toWheel(geo, (c.z > 0 ? 0 : 2) + (c.x < 0 ? 1 : 0));
      else if (/Details_INT/.test(nm)) { // instruments: the dial is lit at night
        const C = new V3(0.2625, 0.701, 0.675), near = (x, a, y, z) => Math.hypot(x - C.x, y - C.y) < 0.062 && Math.abs(z - C.z) < 0.06, d = split(geo, near); add(split(geo, (...k) => !near(...k)), body);
        if (d.index.count) { const dm = add(d, body); dm.material = mat.clone(); const p = d.attributes.position, n = new V3(), c = new V3(), t = d.index.array, A = new V3(), B = new V3(), D = new V3(); let w = 0;
          for (let i = 0; i < t.length; i += 3) { A.fromBufferAttribute(p, t[i]); B.fromBufferAttribute(p, t[i + 1]); D.fromBufferAttribute(p, t[i + 2]); const q = B.clone().sub(A).cross(D.clone().sub(A)), ar = q.length(); if (q.z > 0) q.negate(); n.add(q); c.addScaledVector(A.add(B).add(D), ar / 3); w += ar; }
          c.divideScalar(w); n.normalize(); const m = dm.material; m.emissiveMap = m.map; m.emissive = new THREE.Color(0.75, 0.95, 0.72); m.emissiveIntensity = 0; lamps.dash.push([m, 0, 0.55]);
          const up = new V3(0, 1, 0).addScaledVector(n, -n.y).normalize(), right = new V3().crossVectors(up, n).normalize(); // four warning lamps at the bottom of the dial
          [['high', 0x2a5cff], ['oil', 0x18d060], ['turn', 0x18d060], ['gen', 0xff1a08]].forEach(([k, col], i) => { lamps.tells[k] = dot(body, c.clone().addScaledVector(n, 0.004).addScaledVector(up, -0.041 + 0.0025 * Math.abs(i - 1.5)).addScaledVector(right, (i - 1.5) * 0.0098), n, col); }); }
      } else if (/Interior/.test(nm) && /MAT_127/.test(nm)) {
        const { f, box } = islands(geo), hub = new V3(0.2625, 0.673, 0.511), own = new Set();
        for (const k in box) { const b = box[k], q = b.getCenter(new V3()), s = b.getSize(new V3()); if (q.distanceTo(hub) < 0.075 && s.x > 0.2 && s.x < 0.45 && s.z < 0.25) own.add(+k); }
        if (own.size) { const sw = split(geo, (x, a) => own.has(f(a))); add(split(geo, (x, a) => !own.has(f(a))), body); const piv = new THREE.Group(); piv.position.copy(hub); body.add(piv); sw.translate(-hub.x, -hub.y, -hub.z); out.handwheel = add(sw, piv); } else add(geo, body);
      } else add(geo, body);
    }
    if (out.handwheel) out.axis = columnAxis(out.handwheel.geometry);
    return out;
  },
  // Take over a lamp part of the model. Returns the pieces to add to the car, or null if it is not a lamp.
  take(lamps, geo, mat) {
    const n = mat.name, c = geo.boundingBox.getCenter(new V3()), out = [], front = c.z > 0;
    const piece = (keep, zoneName, make) => { const g = split(geo, keep); if (!g.index.count) return; const m = make(lamps.zones[zoneName]); lamps.zones[zoneName].mats.push(m); out.push([g, m]); };
    if (n.includes('Lights')) {
      const make = head => z => { const m = mat.clone(); m.emissiveMap = head ? mat.emissiveMap : mat.map; m.emissive = new THREE.Color(...z.c); m.emissiveIntensity = 0; return m; };
      for (const s of [1, -1]) { const k = s > 0 ? 'L' : 'R', on = x => x * s > 0;
        if (front) { piece((x, a, y) => on(x) && y < 0.5, 'head' + k, make(true)); piece((x, a, y) => on(x) && y >= 0.5, 'front' + k, make(false)); }
        else { piece((x, a, y) => on(x) && y >= 0.425, 'turn' + k, make(false)); piece((x, a, y) => on(x) && y < 0.425 && y >= 0.369, 'tail' + k, make(false)); piece((x, a, y) => on(x) && y < 0.369, 'rev' + k, make(false)); } }
    } else if (/red_glass|orange_glass/.test(n)) {
      const red = n[0] === 'r', make = z => new THREE.MeshStandardMaterial({ color: red ? 0x8c0503 : 0xc25a08, transparent: true, opacity: red ? 0.62 : 0.55, roughness: 0.12, metalness: 0, side: THREE.DoubleSide, depthWrite: false, emissive: new THREE.Color(...z.c), emissiveIntensity: 0 });
      for (const s of [1, -1]) { const k = s > 0 ? 'L' : 'R'; if (red) { piece((x, a, y) => x * s > 0 && y >= 0.425, 'turn' + k, make); piece((x, a, y) => x * s > 0 && y < 0.425, 'tail' + k, make); } else piece(x => x * s > 0, 'front' + k, make); }
    } else return null;
    return out;
  }
};

// ---------------------------------------------------------------- Huayra
// Metres once multiplied by 100. Four wheel meshes with the calipers apart; the four flaps, their hinges, the steering wheel and
// the two big needles are cut out of larger meshes by finding their connected pieces.
const HINGE = [[0.323, 0.4455, 2.241, 1], [0.363, 0.761, -1.7595, -1]]; // front, rear: middle of the flap's front edge; which way its free edge points
const huayra = {
  short: 'Huayra', data: './huayra-data.json', model: './huayra.glb', chase: { back: 6.7, up: 1.8, look: 0.75, mid: -1.4 }, eye: [0.33, 0.89, -0.03], tilt: 0.075, brake: 'Disc °C', rev: 8000, red: 6500,
  credit: 'Car model: “2014 Pagani Huayra” by Ddiaz Design, Sketchfab, CC BY-NC-SA 4.0, adapted here.',
  lamps: {
    head: () => [0.65, 0.613, 1.95],
    small: [['tail', 'red', 0.76, 0.797, -1.95, -1], ['turn', 'amber', 0.833, 0.685, -1.96, -1], ['front', 'amber', 0.754, 0.551, 1.99, 1], ['drl', 'bulb', 0.639, 0.226, 2.24, 1], ['rev', 'bulb', 0.5, 0.45, -2.17, -1], ['fog', 'red', 0, 0.282, -2.16, -1]],
    zones: [['head', 'head', 'warm', 0.65, 0.613, 1.92, 1, 0.0016], ['main', 'main', 'warm', 0.768, 0.628, 1.872, 1, 0.0016], ['front', 'front', 'amber', 0.754, 0.551, 1.977, 1, 0.0018], ['drl', 'drl', 'bulb', 0.639, 0.226, 2.21, 1, 0.0060], ['side', 'side', 'amber', 0.936, 0.493, 0.887, 0, 0.0012], ['tailA', 'tail', 'red', 0.704, 0.789, -1.995, -1, 0.0062], ['tailB', 'tail', 'red', 0.817, 0.805, -1.91, -1, 0.0062], ['turn', 'turn', 'amber', 0.833, 0.685, -1.95, -1, 0.0062], ['fog', 'fog', 'red', 0, 0.282, -2.15, -1, 0.0031]]
  },
  build({ gltf, car, lamps, root, wheels }) {
    const WZ = [1.397, -1.395], WY = [0.3149, 0.3399], WX = [0.8321, 0.8407], MS = car.P.geom.wheelbase / (WZ[0] - WZ[1]), out = { handwheel: null }, mats = new Map();
    const kind = m => m.name.replace(/tempesta|Pagani_Huayra_2014|_|Material\d?/g, '');
    const fix = m => { if (mats.has(m)) return mats.get(m); const n = kind(m); let r;
      if (n === 'Window') r = new THREE.MeshStandardMaterial({ color: 0x4d5658, transparent: true, opacity: 0.22, roughness: 0.03, metalness: 0.2, depthWrite: false, side: THREE.DoubleSide });
      else if (n === 'Paint') r = new THREE.MeshPhysicalMaterial({ color: m.color, map: m.map, roughness: 0.42, metalness: 0.25, envMapIntensity: 0.8, clearcoat: 1, clearcoatRoughness: 0.04, side: THREE.DoubleSide });
      else { r = new THREE.MeshStandardMaterial(); THREE.MeshStandardMaterial.prototype.copy.call(r, m); r.defines = { STANDARD: '' }; if (r.transparent) { r.transparent = false; r.alphaTest = 0.4; r.depthWrite = true; } if (n === 'Carbon1') { r.roughness = 0.35; r.envMapIntensity = 0.7; } if (n !== 'InteriorA') { r.emissive = new THREE.Color(0); r.emissiveMap = null; } }
      r.name = n; mats.set(m, r); return r; };
    const body = new THREE.Group(); root.add(body); body.scale.setScalar(MS); body.position.set(0, car.hub0[0][2] - WY[0] * MS, -WZ[0] * MS); body.add(lamps.root); out.body = body;
    const flaps = [0, 1, 2, 3].map(i => { const h = HINGE[i >> 1], g = new THREE.Group(); g.position.set((i & 1 ? -1 : 1) * h[0], h[1], h[2]); body.add(g); return g; });
    const hub = new V3(0.323, 0.64, 0.565), column = new THREE.Group(); column.position.copy(hub); body.add(column); const needles = [];
    const glow = (zone, base) => { const z = lamps.zones[zone], m = base.clone(); m.emissive = new THREE.Color(...z.c); m.emissiveIntensity = 0; z.mats.push(m); return m; };
    const lens = (zone, colour, opacity) => glow(zone, new THREE.MeshStandardMaterial({ color: colour, transparent: true, opacity, roughness: 0.08, metalness: 0, depthWrite: false, side: THREE.DoubleSide }));
    const lampAt = (x, y, z) => { const X = Math.abs(x); if (z > 2 && y < 0.35) return 'drl'; if (z > 1.7) return X < 0.70 ? (y > 0.576 ? 'head' : 'park0') : (y > 0.59 ? 'main' : 'front'); if (z > 0) return 'side'; if (y < 0.35) return 'fog'; if (y < 0.65) return ''; return y < 0.742 ? 'turn' : X < 0.76 ? 'tailA' : 'tailB'; };
    const S = new THREE.Matrix4().makeScale(100, 100, 100), list = []; gltf.scene.traverse(o => { if (o.isMesh) list.push(o); });
    // take connected pieces out of a mesh: pick(box centre, box size) returns a key or nothing
    const cut = (geo, pick) => { const { f, box } = islands(geo), key = {}, bag = {}; for (const b in box) { const k = pick(box[b].getCenter(new V3()), box[b].getSize(new V3())); if (k !== undefined) { key[b] = k; bag[k] = 1; } } const rest = split(geo, (x, a) => key[f(a)] === undefined); for (const k in bag) bag[k] = split(geo, (x, a) => String(key[f(a)]) === k); return { rest, bag }; };
    for (const o of list) {
      const geo = o.geometry.clone().applyMatrix4(chain(o).premultiply(S)), n = kind(o.material); geo.computeBoundingBox(); const c = geo.boundingBox.getCenter(new V3()), s = c.x > 0 ? 1 : -1, mat = fix(o.material);
      if (/Wheel1D|Calliper|Caliper/.test(n)) { const a = c.z > 0 ? 0 : 1, i = a * 2 + (s > 0 ? 0 : 1); geo.translate(-s * WX[a], -WY[a], -WZ[a]); geo.scale(MS, MS, MS); mesh(geo, mat, /Wheel/.test(n) ? wheels[i].spin : wheels[i].g); continue; }
      if (n === 'Lightglass' || n === 'redglass' || n === 'LightA') { // lamps: every lens, reflector and LED ring in its own circuit
        const seen = {}, p = geo.attributes.position, t = geo.index.array, { f, box } = islands(geo), name = {}; for (const b in box) { const q = box[b].getCenter(new V3()), k = lampAt(q.x, q.y, q.z); name[b] = k ? k + (k === 'fog' ? 'L' : q.x > 0 ? 'L' : 'R') : ''; } for (let i = 0; i < t.length; i += 3) seen[name[f(t[i])]] = 1;
        for (const k in seen) { const g = split(geo, (x, a) => name[f(a)] === k); if (!k || !lamps.zones[k]) { body.add(new THREE.Mesh(g, n === 'LightA' ? mat : new THREE.MeshStandardMaterial({ color: n === 'redglass' ? 0x8c0503 : 0xe4e8e8, transparent: true, opacity: 0.35, roughness: 0.08, depthWrite: false }))); continue; }
          if (n === 'LightA') { const m = glow(k, mat); m.emissiveMap = o.material.emissiveMap || m.map; body.add(new THREE.Mesh(g, m)); } else body.add(new THREE.Mesh(g, lens(k, n === 'redglass' ? 0xa00602 : 0xe4e8e8, n === 'redglass' ? 0.5 : 0.22))); }
        continue; }
      if (/Paint|Coloured/.test(n)) { // the four flaps with their hinge arms
        const big = n === 'Paint', near = (v, a, e) => Math.abs(v - a) < e, r = cut(geo, (q, z) => { const X = Math.abs(q.x), L = q.x > 0 ? 0 : 1; if (big) { if (z.x < 0.6 && z.x > 0.3 && near(X, 0.326, 0.02) && near(q.z, 2.132, 0.03)) return L; if (z.x < 0.5 && z.x > 0.3 && near(X, 0.367, 0.02) && near(q.z, -1.894, 0.03)) return 2 + L; return undefined; }
          if (z.x < 0.04 && q.y > 0.42 && q.y < 0.49 && q.z > 2.12 && (near(X, 0.1, 0.02) || near(X, 0.541, 0.012))) return L; if (z.x < 0.03 && near(q.y, 0.766, 0.02) && near(q.z, -1.785, 0.02) && (near(X, 0.196, 0.012) || near(X, 0.54, 0.012))) return 2 + L; return undefined; });
        mesh(r.rest, mat, body); for (const k in r.bag) { const h = flaps[k].position; r.bag[k].translate(-h.x, -h.y, -h.z); mesh(r.bag[k], mat, flaps[k]); } continue; }
      if (/InteriorA|intColor|Carbon1/.test(n)) { // steering wheel, paddles, needles
        const main = n === 'InteriorA', r = cut(geo, (q, z) => { if (main && q.x > 0.2 && q.x < 0.45 && z.x < 0.02 && z.y < 0.05 && Math.abs(q.y - 0.706) < 0.004 && Math.abs(q.z - 0.714) < 0.006) return q.x > 0.32 ? 'rev' : 'speed'; const d = Math.hypot(q.x - hub.x, q.y - hub.y); return q.z > 0.53 && q.z < 0.652 && d < 0.165 && z.z < 0.16 && z.x < 0.33 && z.y < 0.22 ? 'wheel' : undefined; });
        if (main) { mat.emissive = new THREE.Color(1, 1, 1); mat.emissiveMap = o.material.emissiveMap; lamps.dash.push([mat, 0.8, 0.5]); }
        mesh(r.rest, mat, body); if (r.bag.wheel) { r.bag.wheel.translate(-hub.x, -hub.y, -hub.z); mesh(r.bag.wheel, mat, column); if (n === 'Carbon1') out.axis = columnAxis(r.bag.wheel); }
        for (const k of ['rev', 'speed']) if (r.bag[k]) { const g = r.bag[k], at = new V3(k === 'rev' ? 0.3988 : 0.2478, 0.7230, 0.7175), pv = new THREE.Group(); pv.position.copy(at); body.add(pv); g.translate(-at.x, -at.y, -at.z); mesh(g, new THREE.MeshStandardMaterial({ color: 0xf0f0ea, emissive: 0xffffff, emissiveIntensity: 0.35, roughness: 0.5 }), pv); needles.push([k, pv]); }
        continue; }
      if (n === 'Base') { mat.color.set(0x050505); }
      mesh(geo, mat, body);
    }
    out.handwheel = column; out.axis ||= new V3(0, -0.35, 0.94).normalize();
    // the small screen between the dials shows what the electronics are doing
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 320; const g = cv.getContext('2d'), tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; const sm = new THREE.MeshBasicMaterial({ map: tx, toneMapped: false }), scr = new THREE.Mesh(new THREE.PlaneGeometry(0.052, 0.066), sm); scr.position.set(0.323, 0.7365, 0.7195); scr.rotation.set(0.36, Math.PI, 0, 'YXZ'); body.add(scr); let was = '';
    const N = new V3(0, 0.35, -0.94).normalize(); for (const [k, x, y, c] of [['turn', 0.2235, 0.739, 0x18d060], ['high', 0.4235, 0.739, 0x2a6cff], ['gen', 0.2235, 0.745, 0xff1a08]]) lamps.tells[k] = dot(body, new V3(x, y + 0.028, 0.7115), N, c, 0.0024); lamps.tells.oil = dot(body, new V3(0.4235, 0.773, 0.7115), N, 0xff1a08, 0.0024);
    const Z = new V3(0, -0.34, 0.94).normalize(), ang = { rev: v => (0.0386 * v - 1) / 57.3, speed: v => -(0.672 * v - 1.5) / 57.3 };
    out.update = (car, lights) => { const E = car.ecu, km = Math.abs(car.speed) * 3.6;
      for (const [k, p] of needles) p.quaternion.setFromAxisAngle(Z, k === 'rev' ? ang.rev(Math.max(0, car.rpm)) : ang.speed(Math.max(2, km)));
      flaps.forEach((f, i) => { f.rotation.x = i < 2 ? -0.27 * (1 - E.flap[i]) : -0.40 * (1 - E.flap[i]); });
      const t = [car.gear === 0 ? 'N' : car.gear < 0 ? 'R' : car.gear, Math.round(km), E.m.name, E.absOn ? 'ABS' : '', E.tcOn ? 'TC' : '', E.escOn ? 'ESC' : '', E.lc ? 'LAUNCH' : '', (car.tel.boost || 0).toFixed(1)].join('|');
      if (t !== was) { was = t; const [ge, sp, md, a, b, c, l, bo] = t.split('|'); g.fillStyle = '#0a1626'; g.fillRect(0, 0, 256, 320); g.textAlign = 'center'; g.fillStyle = '#e8f2ff'; g.font = '700 150px Arial,sans-serif'; g.fillText(ge, 128, 138); g.font = '700 52px Arial,sans-serif'; g.fillText(sp, 128, 196); g.font = '400 22px Arial,sans-serif'; g.fillText('km/h', 128, 220); g.fillStyle = '#8fc4ff'; g.font = '700 26px Arial,sans-serif'; g.fillText(l || md, 128, 252); g.fillText(bo + ' bar', 128, 282); g.fillStyle = '#ffb02e'; g.font = '700 22px Arial,sans-serif'; g.fillText([a, b, c].filter(Boolean).join('  '), 128, 310); tx.needsUpdate = true; }
      sm.color.setScalar(lamps.night ? 0.5 : 1); };
    return out;
  }
};
export const CARS = { beetle, huayra };
