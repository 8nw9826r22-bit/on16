## Reading these results

**Coast-down fails, and I have not forced it.** The Road & Track graph shows the car losing speed much more slowly than this model does. That line does not fit the rest of the same test. Near 77 mph it implies about 19 kW of drag power at the wheels. The magazine's own acceleration and coasting figures at 65 mph show the engine putting about 24 kW into the road, so by that line the car should have run well past its measured 78 mph. A tailwind, a slight downhill or a drawing error would explain it, but the page does not say. With every drag input set to the favourable end of its stated uncertainty, the simulator takes 11.8 s from 75 to 60 mph (still 17% off) and its top speed rises to 82.7 mph, which breaks that test instead. The published drag coefficient and top speed were kept.

**Some passes are not independent proof.**
- Brake fade is a calibration: the lining fade rate was fitted to the same Road & Track figure.
- Speed per 1000 rpm is mostly a consistency check, because the tyre rolling radius comes from Road & Track's revs-per-mile figure. The small shortfall is tyre slip under power.
- Peak braking friction is an estimate whose range was chosen knowing the 0.81 g result.
- The road test driver's technique is not published. The test driver here holds 2300 rpm while slipping the clutch and pauses 0.25 s in each gear change. Without that pause, 0-30 and 0-50 mph come out 9% and 8% too quick, while the quarter mile changes by under 2%.

**Road & Track's own figures disagree slightly.** Adding up its speed-against-time figures gives about 1255 ft at 21.7 s, not 1320 ft. No simulator can match both sets exactly.

**Reference car.** The test car was a 1967 model. The 1968 car has the same engine, gearing and rear suspension layout, with different bumpers and slightly different kerb weight. No instrumented test of a 1968 manual 1500 was found.

**Not verified against anything:** cornering grip, understeer amount, ride and roll stiffness, damping, steering effort, lift-off severity and turning circle. The direction of the behaviour agrees with period descriptions; the amounts rest on estimated tyre and suspension data.

**Automatic mode.** The first version stalled in every full-force stop, because it judged engine speed from road speed and kept the clutch engaged when the wheels locked. It had only been tested with moderate braking. The tests above now cover full braking from each gear, slides, spins, handbrake turns, changes between D and R, and a long random drive.

**Ride has no Beetle reference.** No ride, hump or spring-rate measurement of a 1968 Beetle was found. Rear torsion bar and tyre sizes are sourced, but the front spring rate and all damper rates are estimates. The hump figures from TRL are for 1990s cars and are shown only for scale. The road classes and hump shapes are sourced; twist-block shape, pavé stone height, pothole depth and manhole height are chosen from general proving-ground descriptions or estimated, as marked in `car-data.json`.

**Lights.** The circuits follow a 1968-69 wiring diagram. The beam is a shape fitted inside SAE J1383 limits, not a measured Beetle beam. That standard is later than the car. Brightness of the small lamps, road reflectivity and bulb warm-up times are estimates or typical values.
