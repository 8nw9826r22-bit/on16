# Beetle and Huayra driving simulator

A physics-based driving simulator that runs in a browser from static files. There is no build step. Two cars share one physics core:

- **2014 Pagani Huayra**: 6.0 L twin-turbo V12, 7-speed single-clutch automated gearbox, active flaps, ABS, traction and stability control, carbon-ceramic brakes, xenon and LED lamps.
- **1968 VW Beetle 1500**, US market: 1493 cc, 4 speeds, swing-axle rear, drum brakes, crossply tyres, and no electronics at all.

Press **O** or the button with the car's name to change car. `?car=beetle` or `?car=huayra` at the end of the address opens that car directly.

## Put it on GitHub Pages

1. Unzip the file. Everything is at the top level; keep it that way.
2. On GitHub, create a repository, choose **Add file > Upload files**, drag in all the unzipped files and commit. If you are replacing an older version, delete the old files first, so nothing from the Miura is left behind.
3. Open **Settings > Pages**. Under "Build and deployment" choose **Deploy from a branch**, then branch **main** and folder **/ (root)**, and save.
4. After a minute or two the address shown on that page is live. Open it on a computer or an iPhone (sideways).

Opening `index.html` by double-clicking will not work, because browsers block modules and data files on `file://`. To try it on your own computer, run `python3 -m http.server` in the folder and open `http://localhost:8000`.

## First drive

The car starts in Automatic with D selected. Press **W**: the engine starts, the handbrake comes off and the car pulls away. The tyres start cold (25 °C) and grip less until they warm up.

## Keyboard

| Key | Action |
|---|---|
| W or Up | Throttle |
| S or Down | Brake |
| A, D or Left, Right | Steer. Let go and your hands bring the wheel back to straight |
| H | Handbrake on or off |
| F | Hold to turn the starter |
| M | Manual or automatic |
| E, Q | Gear up, down (automatic: R, N, D). These are the Huayra's paddles |
| 1 to 7 (1 to 4 in the Beetle), N or 0, R | Choose a gear, neutral, reverse |
| Space, Z | Beetle in manual: clutch down, bring the clutch up faster |
| U | Huayra: Comfort, Sport, Race, ESC off |
| S and W together | Huayra: launch control. Hold both at a standstill, then let go of S |
| Y | Autodrive on or off |
| V | Next camera |
| L, B | Light switch, dipped or main beam |
| , and . | Left and right indicator |
| J | Hazard flashers |
| C | Day or night |
| G | Suspension test lanes |
| P | Data: g meter, wheel loads, slip, temperatures |
| T | Hide or show the readout |
| I | Sound on or off |
| Drag, right-drag, mouse wheel | Turn, slide and zoom the camera |
| Backspace | Back to the middle |
| O, K | Change car, key list |

## Autodrive

Press **Y** or **Autodrive**. The car goes to a 9.1 km circuit with 18 solid drums on it. It plans the line with the least bending that clears every drum, works out the fastest speed for each point from the car's own data, and then drives it with the same steering wheel, throttle and brake you use. The green, yellow and red line on the road is its plan: accelerate, hold, brake. **V** steps through five cameras: chase, driver, trackside, helicopter and wheel. Press any driving key, or touch a pedal or the steering, to take over. "Move the drums" gives it a new problem.

The drums are always there and always solid, so you can hit them too.

## Phone

Hold the phone sideways. Throttle, brake and (in the Beetle) clutch are sliding pads. The steering strip works from wherever you touch it; let go and the wheel returns to straight. **Hide** removes the readout and leaves the driving controls. Sound starts after your first touch; check the phone's silent switch.

## Free camera

Drag anywhere on the picture. The camera stays where you leave it for 15 seconds after your last touch, then glides back over the next 15. On a phone, use one finger to turn, two to slide, and pinch to zoom.

## Steering wheel, pedals, controller

Connect it and press any of its buttons. A standard game controller works at once: left stick, triggers, shoulder buttons for gears. For a steering wheel open **Setup** and choose **Set up a steering wheel**. Controllers that support it vibrate when the ABS works or a tyre slides. Browsers cannot send steering forces to a wheel, so there is no true force feedback. This part was tested with a simulated controller only, not with a real wheel.

## Recording

**Setup > Start recording** stores 50 readings a second. **Save as CSV** gives a file you can open in a spreadsheet, or compare with a phone log from a real car.

## The Huayra's systems

- **Gearbox computer**: works the clutch, cuts the spark for a change up, blips for a change down, refuses changes that would over-rev the engine.
- **ABS and brake-force distribution**: each wheel has its own valve and its own slip control.
- **Traction control** cuts spark first, then throttle. **Stability control** brakes single wheels when the car turns more or less than you asked.
- **Four flaps**: they rise with speed, the inside pair rises in corners, and the rear pair stands up as an air brake. You can see them move, and each one adds its own downforce and drag.
- **Locking differential, dampers and front ride height** are controlled as well.

These read only what sensors could read and move only what real actuators could move. **ABS**, **TC** and **ESC** light up at the top when they work.

**Lamps.** The headlamps are xenon arcs, not halogen bulbs: whiter, about twice the light, with a sharp upper edge. They need several seconds to reach full brightness, and restart faster when warm. One arc serves both beams; a shutter moves for main beam. The running lights, tail lamps and brake lamps are treated as LEDs and switch at once. Which lamp does which job was read off the car model. Side lights, reversing lamp position and brightness figures are estimates. The Beetle keeps its dim, warm sealed beams.

## Suspension test area

Press **G** or **Tests** and pick one of 11 lanes: four ISO 8608 road classes, speed humps, two washboards, potholes, twist blocks, Belgian pavé and manhole covers.

## What is modelled

Physics runs at a fixed 1000 steps per second, whatever the frame rate. The body has six degrees of freedom, and each wheel has its own mass, suspension movement and spin, solved together with the body. The path of the power is modelled piece by piece: throttle, manifold pressure, turbochargers with their own shaft speed and wastegate, combustion, friction, flywheel, clutch, gears, differential, tyres. New in this version: tyre temperature in both cars, bush flex and body twist in the Huayra, turbocharging, and sound worked out from the firing order.

There are no speed caps and no hidden help. The keyboard turns the wheel more slowly at speed, as a person would, and the driver's arms are limited to 30 N m.

`car-data.json` (Beetle) and `huayra-data.json` hold every figure about the cars, with unit, source, status and uncertainty. `compare.html` shows them side by side. The physics reads them when it starts, so you can edit a value and reload.

## What is still unrealistic

1. **Tyres.** No tyre-rig data for the Pirelli tyres is public. Grip, stiffness and temperature behaviour are estimates fitted to a sister car. Fix: a licensed tyre data set.
2. **Suspension figures.** Spring, damper and bar rates, and the wishbone positions, are guesses. Fix: measurements from a car or the workshop manual.
3. **Aerodynamics.** Only drag is published. Flap downforce is an estimate, and it ignores ride height, pitch and hot air from the radiators. Fix: wind-tunnel or computed airflow data.
4. **Control software.** The real ABS, traction and stability settings are secret. Fix: a data log from a real car.
5. **The middle five gear ratios** are estimates. Fix: one phone video of the rev counter and speedometer in each gear.
6. **Steering feel.** A keyboard or phone gives none. Fix: a desktop version that can drive a force-feedback wheel.
7. **No weather, wear or fuel use.** The road is dry, the tyres never wear out and fuel weight stays constant.
8. **Crashes.** Walls and drums stop the car, but nothing bends and drums do not move.
9. **Sound** is computed, not recorded, and has only been checked by measurement, not against a real car.

## Tests

With Node.js 18 or later: `node tests.js` (Beetle) and `node tests-huayra.js`. They run the same physics without graphics and rewrite the two test reports. `node compare.js` repeats the like-for-like measurements shown in `compare.html`.

## Files

- Pages: `index.html`, `style.css`, `compare.html`
- Screen: `main.js` (controls, cameras, scenery), `cars.js` (each car's model and lamps), `lamps.js` (how lights are drawn), `trackview.js` (circuit and autodrive cameras)
- Behaviour: `physics.js`, `electronics.js` (the Huayra's systems), `driver.js` (automatic mode), `autopilot.js` (autodrive), `road.js` (test lanes), `lights.js` (circuits and beams)
- Sound and controllers: `sound.js`, `sound-worklet.js`, `pads.js`
- Data: `car-data.json`, `huayra-data.json`, `results.json`
- Tests: `tests.js`, `tests-huayra.js`, `figures.js`, `compare.js`, the two `test-report` files and the notes they include
- Models: `beetle.glb`, `huayra.glb` (12 MB; GitHub's upload page takes files up to 25 MB)
- Library: `three.module.min.js`, `GLTFLoader.js`, `BufferGeometryUtils.js` (three.js 0.170.0, import paths changed for this flat layout), `three-LICENSE.txt`, `package.json`

## Credits and licence

Car model: "2014 Pagani Huayra" by Ddiaz Design, https://sketchfab.com/3d-models/2014-pagani-huayra-11ea97c4f4394088a7cbb7f022c8c9f1, licensed CC BY-NC-SA 4.0 (http://creativecommons.org/licenses/by-nc-sa/4.0/).
Car model: "1968 Volkswagen Beetle" by Ddiaz Design, https://sketchfab.com/3d-models/1968-volkswagen-beetle-969a477451ee40bb8e715ec0907d187e, same licence.

The licence requires this credit, does not allow commercial use, and applies the same licence to adapted versions. The files are unchanged; when they load, the simulator scales them and separates wheels, lamps, flaps, needles and steering wheel. This is a hobby project with no connection to Pagani or Volkswagen.

three.js: MIT licence, see `three-LICENSE.txt`.
