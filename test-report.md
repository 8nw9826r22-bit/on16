# Test report

Run 2026-12-26 with `node tests.js` at 1000 steps per second. 34 pass, 2 fail, 4 have no usable reference.

Road-test comparisons run at Road & Track's own test weight, 983.3 kg (2168 lb), and change gear at the speeds on its graph (20, 38 and 58 mph). The tolerance is 5% except where stated.

| Test | Simulator | Reference | Difference | Result | Reference source |
|---|---|---|---|---|---|
| 0-30 mph | 5.5 s | 5.7 s | -3.5% | PASS | R&T Feb 1967 |
| 0-40 mph | 9.8 s | 9.4 s | +4.2% | PASS | R&T Feb 1967 |
| 0-50 mph | 14.3 s | 14.8 s | -3.1% | PASS | R&T Feb 1967 |
| 0-60 mph | 23.0 s | 22.5 s | +2.0% | PASS | R&T Feb 1967 |
| 0-70 mph | 35.7 s | 35.5 s | +0.6% | PASS | R&T Feb 1967 |
| Quarter mile | 22.2 s | 21.7 s | +2.4% | PASS | R&T Feb 1967 |
| Quarter mile exit speed | 59.2 mph | 59 mph | +0.4% | PASS | R&T Feb 1967 |
| Top speed | 78.9 mph | 78 mph | +1.2% | PASS | R&T Feb 1967; German listings give 128 km/h (79.5 mph) |
| Road speed per 1000 rpm under power, gear 1 | 4.59 mph | 4.64 mph | -1.1% | PASS | R&T 4th-gear figure and gear ratios |
| Road speed per 1000 rpm under power, gear 2 | 8.46 mph | 8.55 mph | -1.0% | PASS | R&T 4th-gear figure and gear ratios |
| Road speed per 1000 rpm under power, gear 3 | 13.82 mph | 13.99 mph | -1.2% | PASS | R&T 4th-gear figure and gear ratios |
| Road speed per 1000 rpm under power, gear 4 | 19.53 mph | 19.8 mph | -1.4% | PASS | R&T Feb 1967 |
| Stop from 80 mph, sustained deceleration once braking | 0.81 g | 0.81 g | -0.5% | PASS | R&T Feb 1967 panic stop, "deceleration rate" (measuring method not stated) |
| Brake fade: extra pedal effort after six 0.5 g stops | 39 % | 40 % | -2.6% | PASS | R&T Feb 1967. Calibrated to this figure, 30 s between stops assumed |
| Coast-down 75 to 60 mph, neutral | 10.3 s | 14.2 s | -27.5% | FAIL | R&T Feb 1967 graph, digitised |
| Coast-down 60 to 45 mph, neutral | 14.5 s | 16.9 s | -14.1% | FAIL | R&T Feb 1967 graph, digitised |
| Turning circle, kerb to kerb | 10.8 m (35.6 ft) | none | - | NO REF | The owner's manual should give this but no readable copy could be opened. The author recalls about 11 m (36 ft), unverified |
| Skidpad, 100 ft radius | 0.63 g | none | - | NO REF | No period skidpad figure for a stock 1500 on crossplies was found. NHTSA 1972 put the approximate limit of control of its six cars near 0.6 g |
| Balance below 0.35 g is understeer (R&T: "initial understeer") | 2.1 deg/g at the road wheels | greater than 0 | - | PASS | Behaviour or numerical check, not a car figure |
| Lift-off in a corner tightens the line | 0.20 g: 8% after 1 s; 0.30 g: 19% after 1 s; 0.40 g: 57% after 1 s; 0.50 g: 135% after 1 s, then spins | tightens. No numbers published; R&T report final oversteer | - | PASS | Behaviour or numerical check, not a car figure |
| Step size: same 8 s drive at 500, 1000 and 2000 Hz | ends 1 cm and 0 cm from the 2000 Hz run | under 50 cm and 25 cm | - | PASS | Behaviour or numerical check, not a car figure |
| Parked for 60 s, engine idling: no creep or jitter | moved 4.7 µm, peak speed 0.0202 mm/s | under 0.1 mm and 1 mm/s | - | PASS | Behaviour or numerical check, not a car figure |
| Starter fires the engine and it idles | fires in 0.8 s, idles at 879 rpm | 850 ± 60 rpm | - | PASS | Behaviour or numerical check, not a car figure |
| Dropping the clutch at idle with the brakes on stalls it | 0 rpm after 3 s | 0 rpm | - | PASS | Behaviour or numerical check, not a car figure |
| Feathering the clutch at idle, no throttle, moves the car off | 3.6 mph in first, lowest 726 rpm | moves, does not stall | - | PASS | Behaviour or numerical check, not a car figure |
| Hitting the wall at 67 mph stops the car | final speed 0.0 mph, inside the wall | stops, no numerical failure | - | PASS | Behaviour or numerical check, not a car figure |
| Letting go of the steering wheel at 27 mph centres it | 97° falls to 8° in 4 s | returns by tyre forces alone | - | PASS | Behaviour or numerical check, not a car figure |
| Five minutes of random inputs, spins and wall hits | no numerical failure, never leaves the walls | no failure | - | PASS | Behaviour or numerical check, not a car figure |
| Automatic: 9 ways of stopping, sliding and changing direction | no stalls | no stalls | - | PASS | Behaviour or numerical check, not a car figure |
| Automatic: 28 minutes of random pedals, steering, handbrake and selector | 0 stalls | 0 stalls | - | PASS | Behaviour or numerical check, not a car figure |
| Automatic: driving into a wall at full throttle leaves the engine running | running, 0 restarts | running | - | PASS | Behaviour or numerical check, not a car figure |
| Automatic: pressing the throttle with the engine off starts it and drives away | 30 mph after 6 s, 1 start | moves off | - | PASS | Behaviour or numerical check, not a car figure |
| Road classes A-D have the ISO 8608 roughness | Gd(0.1) = 16, 66, 248, 1025 x 10^-6 m^3 | 16, 64, 256, 1024 (each within its class band) | - | PASS | Behaviour or numerical check, not a car figure |
| All 11 test lanes driven at their suggested speed | completed upright, on line | completed | - | PASS | Behaviour or numerical check, not a car figure |
| Speed hump at 500, 1000 and 2000 steps a second | peaks 0.420, 0.417, 0.415 g | agree within 8% and 4% | - | PASS | Behaviour or numerical check, not a car figure |
| Ride over TRL speed humps | see below | none | - | NO REF | TRL 417 measured three 1990s cars, not a Beetle. Shown for comparison only |
| Bounce frequency, front and rear | 1.25 and 1.58 Hz, damping 17% and 23% of critical | none | - | NO REF | No measured ride frequency for this car was found |
| Low beam lies inside the sealed-beam limits | all 24 points, peak 16.2 thousand cd | SAE J1383 tables (later standard than 1968) | - | PASS | Behaviour or numerical check, not a car figure |
| High beam lies inside the sealed-beam limits | all 19 points, peak 21.1 thousand cd | SAE J1383 tables (later standard than 1968) | - | PASS | Behaviour or numerical check, not a car figure |
| Light circuits follow the 1968-69 wiring diagram | 8 switch positions correct, 90 flashes a minute | right lamps lit, 60-120 flashes a minute | - | PASS | Behaviour or numerical check, not a car figure |

## Further results

- Driver only (872 kg, the load used in the simulator), brisker start: 0-50 in 12.1 s, 0-60 in 19.1 s, quarter mile 21.0 s at 62 mph. Car and Driver's quoted 17.4 s to 60 mph in the 1967 car is much quicker than R&T's 22.5 s; its load and driving method are not known, so it is shown for context only.
- At top speed the engine turns 4059 rpm. Lift there is 739 N.
- Speeds at the 4000 rpm power peak in 1st to 4th: 18, 34, 56, 79 mph. R&T changed up at 20, 38 and 58 mph and calls 58 mph the useful limit in third.
- Braking: R&T gives a rate, not a distance. Counting the time it takes to press the pedal, the simulator averages 0.76 g and needs 277 ft from 80 mph. The limit stop used up to 598 N on the pedal and peaked at 0.85 g. Standing on the pedal (700 N) locks 4 wheels and averages 0.79 g from 80 mph. From 60 mph with the driver only: 168 ft (51.1 m). For comparison, NHTSA's report shows 0.63 g and 0.77 g labels for its 1962 VW in steady-turn braking.
- Front drums reach 154 °C at the end of the fade test.
- Coast-down speeds every 5 s, simulator: 79.7, 71.1, 63.8, 57.5, 52.0, 47.2, 42.9, 39.0, 35.4 mph. R&T graph: 79.7, 73.6, 68, 62.9, 58.2, 53.7, 49.5, 45, 40.7 mph.
- At the skidpad limit: front outer camber 4.2°, rear outer camber 5.7°, rear inner 5.2° (positive = top outward), wheel loads FL/FR/RL/RR 884/2337/1074/4146 N, body slip -7.1°.
- Lift-off, 60 m radius, 2nd gear, steering held: 0.20 g: rear outer camber 0.3° to 2.1°, greatest slide angle 1°; 0.30 g: rear outer camber 0.7° to 3.0°, greatest slide angle 2°; 0.40 g: rear outer camber 1.5° to 6.2°, greatest slide angle 5°; 0.50 g: rear outer camber 2.8° to 13.6°, greatest slide angle 76°. The rear rises on its axles and the outer wheel tucks under. Nothing in the code scripts this; it comes from the swing-axle geometry.
- Reverse-steer at 40 mph, dry road, driver only: ±180° at the wheel: stays down; ±270° at the wheel: stays down; ±360° at the wheel: stays down. NHTSA's fully loaded 1962 VW put its outriggers down in this kind of manoeuvre at 40 mph, but that car had the older rear suspension, so this is context and not a target.
- Ride on each lane (peak up / peak down / rms g at the passenger seat, share of time a tyre is off the ground): Road class A (very good) at 60 mph 0.09 / -0.10 / 0.03, 0.0%; Road class B (good) at 50 mph 0.13 / -0.18 / 0.05, 0.0%; Road class C (average) at 40 mph 0.19 / -0.18 / 0.07, 0.0%; Road class D (poor) at 25 mph 0.28 / -0.34 / 0.09, 0.7%; Speed humps at 20 mph 0.42 / -0.39 / 0.06, 0.2%; Washboard, both wheels at 22 mph 0.30 / -0.34 / 0.10, 6.3%; Washboard, left and right opposed at 22 mph 0.23 / -0.25 / 0.07, 4.9%; Potholes at 15 mph 1.50 / -0.87 / 0.13, 2.4%; Twist blocks at 3 mph 0.09 / -0.08 / 0.01, 0.1%; Belgian pavé at 20 mph 0.18 / -0.18 / 0.05, 0.5%; Manhole covers at 16 mph 0.10 / -0.12 / 0.02, 0.0%.
- 75 mm humps at 10, 15, 20, 25, 30 mph, peak upward g. Round top: simulator 0.10, 0.14, 0.17, 0.20, 0.24 g; TRL cars 0.20, 0.23, 0.40, 0.40, 0.46 g. Sinusoidal: simulator 0.12, 0.13, 0.16, 0.20, 0.24 g; TRL cars 0.23, 0.24, 0.35, 0.41, 0.46 g. Flat top: simulator 0.14, 0.18, 0.20, 0.28, 0.43 g; TRL cars 0.27, 0.35, 0.45, 0.63, 0.86 g. The Beetle model reads lower, as expected from softer springs, but how much lower depends on estimated spring and damper rates.
- Watts 100 mm hump at 20 mph: 0.42 g. A secondary source quotes 0.93 g measured by Watts in 1973 in a stiff small car (a Mini) at 32 km/h.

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
