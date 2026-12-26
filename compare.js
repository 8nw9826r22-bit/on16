// node compare.js: puts both cars through the same procedures and writes results.json, which compare.html shows.
import { readFileSync, writeFileSync } from 'node:fs';
import { Car } from './physics.js';
import * as F from './figures.js';
const out = {};
for (const [id, file, o] of [['beetle', 'car-data.json', { shift: [4600, 4500, 4350], launch: 3200, release: 1.6, pause: 0.05, feather: 3, gears: 4, from: 32, circle: 2 }], ['huayra', 'huayra-data.json', { mode: 2, gears: 4, from: 95, top: 6, circle: 3 }]]) {
  const data = JSON.parse(readFileSync(new URL('./' + file, import.meta.url))), make = () => new Car(data, { wallHalf: 1e9 }), r = [], add = (l, v, u, d = 1) => r.push([l, v === undefined ? null : Number(v.toFixed(d)), u]);
  const a = F.accelerate(make(), o), top = F.topSpeed(make(), o.from, o.top), s = F.stop(make, 60, o.gears), c = F.circle(make(), 30.48, o.circle), p = F.parkingEffort(make());
  add('0-30 mph', a.t[30], 's'); add('0-60 mph', a.t[60], 's'); add('0-100 mph', a.t[100], 's'); add('Standing quarter mile', a.quarter, 's'); add('Speed at the quarter mile', a.trap, 'mph'); add('Standing kilometre', a.km, 's'); add('Top speed', top.mph, 'mph'); add('Engine speed at top speed', top.rpm, 'rpm', 0);
  add('60-0 mph, best stop', s.d, 'm'); add('Average deceleration in that stop', s.g, 'g', 2); add('Pedal force for it', s.force, 'N', 0); add('Cornering limit, 100 ft radius', c.max, 'g', 2); add('Understeer, 0.1 to 0.35 g', c.understeer, 'deg/g at the road wheels'); add('Body roll', c.roll, 'deg/g'); add('Turning circle, kerb to kerb', F.turningCircle(make()), 'm');
  add('Steering effort when parked', p.torque, 'N m at the rim', 0); add('Change in turn after lifting off at 0.4 g', F.liftOff(make(), 60, 0.4, o.circle) * 100, '%', 0); add('Change in turn after lifting off at 0.6 g', id === 'beetle' ? undefined : F.liftOff(make(), 60, 0.6, o.circle) * 100, '%', 0); add('100 mm speed hump at 20 mph, peak at the seat', F.hump(data, 20), 'g', 2);
  out[id] = { statics: F.statics(data), dynamics: r };
}
writeFileSync(new URL('./results.json', import.meta.url), JSON.stringify(out, null, 1));
for (const k of ['statics', 'dynamics']) out.beetle[k].forEach((q, i) => console.log(q[0].padEnd(48), String(q[1]).padStart(9), String(out.huayra[k][i][1]).padStart(9), q[2]));
