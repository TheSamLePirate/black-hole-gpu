# The HUD's piloting aids

Over the view while flying (`src/ui/hud/symbology.ts`, drawn on `canvas.fl-hud` each frame under the
nose symbol and the flight path vector), each aid where it helps, each with its switch in
**Settings › Game › HUD aids**. Directions come from `flightInfo()` in camera coordinates (at infinity:
right from any mount); points (the future path, the runway, the docking gates) with their distances.

- **Views**: full in the pilot's seat and the views on the hull (chase, dorsal…); from outside the ship
  (around, free, fly-by, the port's camera) the markers only. The ² density *clean*: the markers only.
- **Small screens** (under 1000 × 560 CSS px — a phone): the symbology in the view kept; the heading tape,
  the bank scale, the boxes and the scopes left to the HUD's panels.
- **Colours**: the game's palette — cyan the instruments and the predictions, amber the craft and the
  cautions, green what is right (on speed, on the axis, aimed), red the limits; each stroke over a dark
  outline, read on a bright sky.
- **Units** (**Settings › Game › HUD aids › Units**, `ui/unitsys.ts`): metric by default (m, m/s, km),
  imperial as the option (ft, kt, NM, ft/min) — the same for the tapes, the radar, the lock, the gun's range,
  the ILS's distance, the cockpit's displays, the runway's wind and the hover's DRIFT, and the pilot's messages
  (touchdown, autopilots, intercept, go-around, refuelling — audit FX-17; the spacecraft's Δv and orbits stay SI).

## The three HUDs, and what each phase shows

`game/hudkind.ts`, `ui/hud/kindhud.ts`, `ui/hud/declutter.ts`.

- **Three kinds** (setting **The ship's HUD**: automatic, or forced; ⇧² cycles them): **Atmosphere** — the
  fighter's (below); **Space** — in cyan right of the centre, the orbit about the body of the sphere of
  influence (apsides with their heights and times, inclination, eccentricity, period), the next event on the
  path (an impact in red), the target's range and closing rate; **Approach** — in white, the radar altitude
  and the vertical speed large on the right, the runway guidance's deviations, the gear, flaps and air brake
  under the centre (the gear up low in red). Automatic: landed, on the ground, on a final or low and slow →
  Approach; in the air or entering it → Atmosphere; else Space — a change held a moment before it shows.
- **Each phase leaves out what has nothing to say** (one matrix, phase × element): in orbit the bank scale,
  the air data and the runway; on the final the orbital markers, the future and the burn; landed the
  future and the markers; docking the horizon, the heading and the bank; about the hole the horizon, the
  heading and the bank. The switches and the density key (²) apply on top.
- **Where the whole HUD shows** (setting **HUD in the views**): by default the chase and dorsal views; in
  the cockpit the cabin's screens are the instruments and the other views keep only the warnings, the
  autopilot's card and the docking aid (a fight's explosions and missile glows are still drawn). The F-35's
  cockpit is the exception: its pilot's helmet shows the symbology there, as the real one does.

## Everywhere near a world

| Aid | What |
|---|---|
| Pitch ladder (setting `hudHorizon`) | No line across the screen for the horizon (removed 16 Nov 2026 — Sam: « inutile »); rungs every 5° (labelled every 10°), solid above, dashed below, their end ticks to the horizon, curved as the lens draws them; within a central field fading towards its rim; zenith and nadir. In orbit the local horizontal stands above the planet's limb by the horizon's dip (~20° at 400 km). |
| Heading tape | At the top: the view's heading against the world's north (its spin axis), boxed; carets for the nose (amber), the track (green: through the air, or the orbit's) and the target (orange). |
| Bank scale | Fixed to the craft, its pointer to the sky's up; red past 60°. |
| Radial & normal | Radial out / in (cyan), normal / anti-normal (magenta) in the view as on the attitude ball. |
| Arrows at the edge | The prograde, the burn, the docking port off screen: an arrow at the edge of the free frame (clear of the mission bar and the hub), the marker's glyph by it. |

## In the air

| Aid | What |
|---|---|
| Angle of attack | Drawn where it is, along the arc from the flight path vector to the nose in the craft's plane of symmetry: a green bracket on the best lift-to-drag incidence (C_L = √(C_D0 π AR e), ±1.5°), an amber tick at 85 % of the stall, a red bar at the stall; the nose symbol among them shows the margin; α in figures. STALL flashes, AOA past 92 %. Past Mach 2.4 — an entry, 40° held on purpose — no stall is drawn nor told (`STALL_MACH`). |
| Sideslip | A ball under the flight path vector, off centre by β (8° full scale). |
| Energy | A chevron by the flight path's wing: the speed's rate as the flight path angle it would buy, atan(dV/dt / g) — above the wings gaining speed, below losing it. |
| Load | In g when it departs from 1 g, amber at 70 % of the craft's limit, red at 90 %. |
| Flight director | With the sci-fi flight computer: where it wants the flight path (its climb angle, its heading), a magenta cue and a dotted line to it. On an ILS approach (PLAN-APPROCHES AP7b, 15 Nov 2026 — `controller/ils.ts` `flightDirector`, `controller/computer.ts` `fdCue`), flown by the autopilot or by hand: the same cue at the flight path angle the approach asks, off the air's track by a third of the bank still to take (8° at most) — a fly-to guidance cue: the velocity vector put on it flies the join, the intercept and the final as the autopilot would. The crew's PFD shows the same guidance as FD bars. |

## The future

| Aid | What |
|---|---|
| Predicted path | The free fall from the ship's place, in perspective (both universes; on Gargantua's side the lensed tube ⇧Y draws it when on): relative to its body — over the ground as it turns near it and in the air, the orbit as it is higher —, cut where the body stands in front of it. Hidden while a wing carries the craft (the flight path vector tells where it goes). |
| Places to come | +10, +30, +60 s and a quarter of the orbit; about the hole an eighth, a quarter, a half of the prediction (a sample is minutes to hours there). |
| Impact & entry | Where the path meets the ground — the spot as the ground turns now —, the air's top on the way down, Gargantua's horizon; the countdown; off screen an arrow at the edge. |

## Approach & landing

| Aid | What |
|---|---|
| Runway | The entry's own, else the nearest on the world within 80 km below 20 km: its outline (its own length and width as drawn — the game's sites 4.5 km × 60 m), the threshold, the centreline drawn 15 km back; on the final the path's gates, fixed every 1.5 km back from the touchdown. All on the runway's level (the ground drawn at its threshold — on the Earth over WGS84: its height over the sea plus the geoid), the world's curve followed, up WGS84's geodetic normal. |
| Aim point | The steep slope's (19° at most, ~3 km short of the threshold): the direction to it is the glide path — the flight path vector on the diamond, the craft on its glide path. The autopilot then pulls up at 90 m onto a 1.5° slope and flares onto the touchdown, 450 m past the threshold. |
| Runway box | The runway (its published designation — « 27R » — on an approach: PLAN-APPROCHES AP7), the distance to the threshold, the offset across the axis (L / R, ON AXIS), the glide path's error on the final; FLARE below 60 m. |
| All runways | (PLAN-APPROCHES AP7, `hudAllRunways` — on by default, Sam's choice of 15 Nov 2026; toggled from the Labo and the wheel, no key) the airport's other runways toned down — their outlines, their ends' numbers —, the runway landed on drawn over them; helicopter strips and pads left out. |
| Drift scope | Low and slow (under 3 km): the velocity over the ground, heading up, its scale chosen for it; the vertical speed's bar; the height. |
| Stop burn | At full thrust against gravity ((TWR − 1) g): the stopping distance v²/2a and the time until the burn must start — BURN IN …, BURN NOW, TWR < 1. |
| Touchdown spot | Down the height, along the drift for as long as the fall lasts. |

## In space

| Aid | What |
|---|---|
| Burn cue | The plan's next burn: its countdown, Δv, its length at full thrust; the aim — a ring about the manoeuvre marker, green within 2°, amber within 10°, red beyond — and TURN TO THE BURN when it nears with the craft not turned. |
| Docking guide | Gates 5–100 m out along the free port's axis (those still ahead); a scope down the axis — the offset across it, its drift over 10 s —; range, closing (red too fast within 20 m), the lateral offset and rate, the ports' angle. |

## Near Gargantua

| Aid | What |
|---|---|
| Relativity box | dτ/dt and its bar; the speed against the local observer, γ, the sky ahead's Doppler factor; E per unit mass — bound and the margin to escape, or escaping; the radius against the ISCO, the photon orbit and the horizon (red inside, or in the ergosphere); the tide per metre of the craft. The radial-in marker named GARGANTUA. |

## The spacecraft's panels, docking aids and protections

The Ranger, the Lander and the Endurance (PLAN-VAISSEAUX X0–X4, N1; the reference: [VAISSEAUX.md](VAISSEAUX.md)).
Each craft's own panel (`VESSELS.*.space.panel`, `game/craftpanel.ts`, `controller/craftpanel.ts`,
`ui/hud/symbology.ts drawCraftPanel`) is placed by the HUD's layout manager — left, under the top cards (it was
first hidden under the *Target* card).

| Aid | What |
|---|---|
| DESCENT (Lander) | The Apollo LM's: the height H and its rate, the forward · lateral speeds over the ground (`FWD · LAT`), the **hover seconds** left (the tank's Δv over the local gravity: green, amber under 60 s, red under 30 s; "> 1 h" with a scene's fictional engine), the propellant; the calls "Sixty seconds of hover left" and "Thirty seconds of hover left — land or abort". Below 15 km, not landed. |
| The mothership (Endurance, titled ENDURANCE) | The ring (rpm, g), **each port** (free, or the craft docked: "hub, fore: Ranger"), the assembly's MASS, each docked craft's propellant. |
| Ring | "RING 2.4 RPM → 5 · 0.20 G" while it spins up, then "RING 5.0 RPM · 0.84 G"; amber past 7 rpm ("past its structure's comfort"), its explanation (5 rpm = 0.84 g, 1 g = 5.5 rpm; match its turn to dock at the hub). The alerts go **under the docking panel** when it shows. |
| COAS | The last 60 m of a docking: a cross on the craft's port axis, the target port a circle — green within 1°, amber within 5° (in the view looking down the axis: the hatch camera). |
| Docking card | The **zone** — outside, in the **approach ellipsoid** (4 × 2 × 2 km in the target's orbital frame), in the **keep-out sphere** (200 m) —; the closing profile with its WP1 (220 m) and WP2 (20 m) marks; by Gargantua its lines too (range, axis · across, closing, ports' axes, rotation); ports named (hub fore · aft, rear · dorsal hatch). By a docked craft of the fleet: each one's propellant and **REFUEL · n %**. |
| Station keeping | The **KEEP** button in the autopilots' ring (greyed with no craft within 5 km), its card: the offset from the held point, the drift, the frame (orbital LVLH, or the target's own). |
| LPD | During the automatic landing (F7): the designated point, a cross in a circle on the ground, "LPD 2.8 km" — green while the autopilot's, amber once moved by the stick. |
| SAS chip | The assistance level: `SAS`, `MANUAL`, `SAS · ASSISTED`, `SAS · BEGINNER`, `SAS · DRIFT HELD`; `RCS TRANSL.` in the RCS translation mode. |
| Airless worlds | Over a world without air the automatic HUD is Space, and Approach below 5 km (no Atmosphere HUD over the Moon). |

**The protections' alerts** (`game/spaceguard.ts`, `controller/spaceguard.ts`), each with its *why* and *what to do*
(a tooltip; a click opens it), the stick or ⇧X taking back the controls:

- **The ground**: amber `SINK RATE · 105 M/S · STOP 600 M` when the engines can barely still stop the craft above
  the ground; red `AUTO-PROTECTION · GROUND · HOVER · n M/S` while the protection hovers; red too, not armed (Manual:
  the alert only).
- **The keep-out sphere**: amber `CLOSING n M/S · LIMIT n M/S · n M` at 1.5× the limit (0.05 m/s + 0.5 % of the
  range); red `AUTO-PROTECTION · KEEP-OUT · HOLDING · n M/S` when station keeping takes over at 2×. A slow approach
  on a port's axis (≤ 0.5 m/s, off by under 15 % of the range, ports facing within 15°) raises nothing: the docking
  corridor is exempt.
- **The systems** (X3): each failure its alarm — a red warning, then an amber `… · FIXING` during the repair — with
  **WHY / WHAT TO DO** (its checklist's steps); `BATTERY n %`, `BATTERY FLAT · NO THRUSTERS, NO WHEELS`,
  `O₂ n H LEFT`, `NO OXYGEN LEFT`, `CO₂ SCRUBBERS n H`.
- **In a room** (N1): `PROXIMITY — Ben: 180 m, closing 1.5 m/s` under 200 m faster than 1 m/s (or under 1 km and a
  minute from impact), `Traffic — …` under 2 km and 3 min; never between docked craft nor for a passenger.

**The navball**: the HUD keeps its attitude ball and its radial, normal and node markers in the view; the
"AAA" navball (prograde, normal, radial, target and node with the director and the errors in figures) is the crew
console's *Navball* view ([CREW.md](CREW.md)) — on the HUD it is not yet made, nor the spacecraft HUD's colour and
brightness.

## The hub's card

Beside the ring of the autopilots (bottom centre), while one flies: what it does now, its figures, and what
it predicts (`CameraController.hubInfo`, redone four times a second; `FlightHud.drawHubCard`).

| Autopilot | Phase | Figures | Prediction |
|---|---|---|---|
| CIRC | coasting to the apsis (the time sped up), turning to it, burning, trimming | the burn in, Δv, its length; burning, Δv and time left (a bar); trimming, the error and the orbit | → circular at the apsis' height |
| NODE | the same for any planned burn | the same | → the orbit the burn leaves (Pe × Ap) |
| ENTRY | planning; coasting to the deorbit; the burn (a bar); the guided entry; the glide — joining the axis, to the final's start, downwind, the turn, the final (its steep slope, pull-up, shallow slope, flare) | the entry: the site, its range and the heading off it (Δψ), the flow (Mach, q), the height, the bank asked and flown, the load and its peak, the heat, the peaks still ahead; the glide: the distance to the threshold, the height, the speed, the height off the profile | → the deorbit's heat, load and shield; the hand-over's miss; the touchdown 450 m past the threshold and when |
| LAND | killing the sideways speed, descending, the touchdown | height, vertical and sideways speed | → the touchdown in ~… |
| TAKE OFF | through the thick air, the gravity turn | height and apoapsis over the ground's figure, speed against the circular, the path's angle and heading against the command's, q and its peak, the gravity turn and MECO in | → the orbit's height, then CIRC; once above the ground, its Pe × Ap |
| DOCK | to the port's axis, held 10 m out, in along the axis | range, along and across the axis, closing, the ports' axes, the turns apart | → in the corridor (its cone) |
| APPROACH | closing on the target, backing off | the distance to the stand-off, the closing speed | → beside it in ~… |
| HOLD POS | holding the place | the offset, the drift | |

The hub's CIRC stays lit while its own burn is flown as a node. On a phone held upright, the card sits above
the ring. ORBIT (the target's orbit) and DOCK have their buttons on the ring and the map's strip too.

**Its rows, alike for every autopilot** (PLAN-HUB HB2): a value moving shows its trend beside it, **▲** or
**▼** — the HUD's own for every row (`ui/hud/trend.ts`): a single figure with its unit, against itself a
second before, by its last written digit at least, held 1.5 s; times counted down and rows of several
figures have none. A figure past its mark is **amber**, well past it **red with ⚠** (`HubRow`'s third
element, set by the autopilot):

| Row | Amber | Red |
|---|---|---|
| ENTRY · Load | > 2.5 g | > 4 g |
| ENTRY · Heat | > 1.1 × the peak planned | > 1.3 × |
| ENTRY · Profile (final) | off by a fifth of the height (10 m at least) | by half of it (30 m at least) |
| LAND · V/S (under 50 m) | falling > 2 m/s | > 3 m/s |
| LAND · Sideways (under 100 m) | > 1 m/s | > 2 m/s |
| TAKE OFF · Path angle (above 1 km) | 10° off the command's | 20° |
| DOCK · Closing | a quarter over the profile's rate | half over (the graph's "off") |
| DOCK · Ports' axes, turns apart (within 30 m) | > 3°, > 1°/s | > 6°, > 2°/s |

**Its height bounded**: the phase and the prediction take two lines at most; the small graph is 96 px; on a
window too short for the card under the mission's bar (below 620 px the cockpit already shrinks to ×0.72),
the small graph folds away — its title stays — and comes back once there is room (with a margin).

**Its graph opened large** (HB3): a click on the small graph opens it at up to 600 × 300 above the card
and the ball — its title, what it shows (and what to do out of the corridor), its axes named, a legend,
the reading under the pointer (the abscissa, the optimum, the corridor); ✕ or Esc closes it, the autopilot
untouched.

## The flight's telemetry and its report

- **The recorder** (`game/recorder.ts`, `__bh.recorder`): height, the HUD's speed, vertical speed, load, q,
  Mach, heat flux, throttle, Δv spent, propellant — one sample per step of the scene's time, the step
  doubled when the record is full (4 000 samples): the whole flight kept, coarser as it lasts. Started
  again with each flight.
- **The tablet's TELEMETRY page** (M): up to three curves stacked on one time axis, a window of 1 min,
  10 min, 1 h or the whole flight; each curve's last value, its least and its most; **Export CSV**.
- **The flight's report** (`game/report.ts`): at a landing (the gear's verdict) and at a docking (the
  capture), a card graded out of 20, A to F, each figure judged (good, fair, poor) — the sink, the axis or
  the site's distance, the load's peak, the gear; the closing rate, the ring off the axis, the ports'
  axes, the turns apart; the Δv spent and the flight's length. A landing's figures are written in the pilot's units
  (ft/min, kt, ft and NM in imperial — audit FX-17; the marks judged in SI, the Δv and the docking's stay SI). It stays 20 s (✕ or Esc), and the journal
  keeps its line. A landing in weather (PLAN-METEO W8) has its marks widened as a check pilot's are — the
  sink's by up to 0.5 m/s, the axis's by 4 m, by how hard the cross wind, the gusts, a visibility under a
  mile and a tail wind made it (`weatherDifficulty`) — and a **Weather** line says what widened them
  (`cross 8 m/s · gusts +5`).

## The assistants: every autopilot flown by hand

**⇧F4** (or the card's **AUTO / ASSISTED** button) switches all the autopilots at once: assisted, the
autopilot works out what it would do — where the nose and the top go, the throttle, the thrusters' push —
and leaves the ship to the pilot (`FlightComputer.assist`, its commands kept as `director`); back to AUTO, it
flies on from where the ship is. A hold (1 – 7) keeps an assisted autopilot: it is the pilot's way to follow
the ring.

- **The flight director** (over the view): a ring where the nose should point — amber, green within 3° —
  the top's tick, the thrusters' arrow, an arrow on the edge when out of view; under it the autopilot's
  name and the phase's own words (below the master caution's banner and the docking panel): the throttle
  to set or to cut, and per phase:

| Phase | The director says |
|---|---|
| A burn (node, CIRC, Hohmann, plane, rendezvous, intercept, the FC's burns, the deorbit) | IGNITION IN … (large figures over its last 10 s), Δv LEFT and a gauge, CUT THE ENGINE (blinking) — the Δv counted along the burn as the pilot gives it, the burn lit by hand in its last half before its start, done once cut at the cue; the time no faster than real for the ignition's last seconds |
| Take-off | PATH ° · TRK ° (effective ground-relative command), GRAVITY TURN IN, MAX-Q … kPa near it, MECO IN ~ |
| Entry | ENTRY INTERFACE IN, BANK ° LEFT/RIGHT, REVERSAL IN ~ |
| Final | PROFILE ▲▼ ° (height off the profile), FLARE IN; the runway box uses PATH for the flight-path angle error |
| Vertical descent, hold low | DESCENT flown m/s · ASKED target, or DOI BURN during the descent-orbit burn, BURN IN / BURN NOW, DRIFT |
| Approach | CLOSING flown m/s · ASKED signed target, BRAKE IN / BRAKE NOW |
| Docking | CLOSE flown m/s · ASKED signed target, OFFSET · CONE, PORTS °, HOLD AT 10 m — ALIGN or CONTACT IN ~ |

- **The graph** under the hub's card (its title folds it; remembered), the same on the cockpit's PLAN screen:
  one figure against another, the autopilot's optimum (dashed), its corridor (filled), the trace flown, the
  craft's dot — green in the corridor, amber out of it (a line under the graph then says what to do), cyan
  not yet in it or slower than it on the safe side; its title's tooltip says what it shows
  (`src/ui/hud/graph.ts`, data from `hubCompute`).

| Graph | x · y | Optimum · corridor |
|---|---|---|
| Burn | time from the node · Δv left | the burn centred on the node · started up to 15 % of its length early or late |
| Ascent | downrange · height | the take-off's command integrated (`climbProfile`) · 15 % of the downrange, 2 km and a fifth of the height either side; the apoapsis and the height asked as levels |
| Entry corridor | speed · height | the guidance's predicted fall · the lift's top, the heat's and the load's floor at the angle of attack held (`entryCorridor`) |
| Final | distance to the threshold · height | the landing profile · the PAPI's ±1° from the touchdown |
| Vertical descent | descent rate · height | the landing autopilot's braking curve · a quarter to 1.25 ×, never past a 90 % stop |
| Approach | distance to the stand-off · closing rate | the approach's braking curve (60 % thrust) · from a quarter up to a 90 % stop |
| Docking | distance along the axis · closing rate | 8 cm/s + 1.2 cm/s a metre (3 m/s at most) · half to 1.5 ×; the 10 m hold marked |

- **By hand, no autopilot**: on a runway's final (on its axis, heading down it, below 6 km, within 40 km)
  the profile is the one the autopilot would fly from where the final began, frozen there — the PAPI, the
  gates, the aim and the glide's error work as under the autopilot, the card is the runway's; in a
  descent on the engines (below 5 km, slow, falling) the card is the descent's.
- **The runway's wind** (PLAN-METEO W4): the runway box adds the surface wind — `WIND 070°/6–9 m/s` (`… kt` in imperial; the
  gusts as a range) — and its parts on the runway landed, `HEAD 5 · CROSS ←3` (in the wind's units; the arrow the way it
  pushes; the box's distance to the threshold, offset and fixes' heights in m/km, or ft/NM in imperial — audit FX-17): green, amber for a tail wind or past 15 kt across, red past 25 kt across. The hand-flown final's
  card adds the same rows (surface wind, head or tail wind, cross wind marked past 15 and 25 kt). The
  runway named is the one landed into the wind (its far end — `RWY 04` for Edwards's 22 — when the wind
  blows down it; in fair weather the published end).
- **The runway's guidance** (PLAN-AEROPORTS A4, `game/mls.ts`): as the Shuttle's microwave landing system,
  each runway end has an azimuth station past its far end and an elevation station beside its touchdown
  point. On a final in their coverage (±40°, 37 km, under 6 km), two ILS-style scales: the **elevation**'s
  right of the view's centre — the angle above the Ranger's own profile (its steep outer glide, then the
  shallow inner one, not an airliner's 3°), 1° a dot —, the **azimuth**'s under the flight path marker —
  the bearing off the centreline, 1.5° a dot — with the distance to the touchdown point; magenta diamonds
  where the path lies. The cabin's NAV screen shows the same two needles (AZ, EL).
- **The approach's fixes** (PLAN-AEROPORTS A5, `game/procedures.ts`): each runway end and each pad has its
  chart — for a runway, the Ranger's own approach: the entry fix (IAF, 25 km out), the final approach fix
  (FAF, 12 km, ~2 km up), the pull-up (90 m), the decision height (DH, 60 m on the shallow glide), the
  touchdown; for a pad, its high and low gates. On the final, the fixes still ahead are cyan stars in the
  world, named with their height (PULL-UP, DH, TOUCHDOWN); flying the missed approach, its turn (MA) and
  its hold (MAHF). The map's tablet has a **CHARTS** page: the chart in plan and in profile (both on a
  square-root scale), the craft on both, the fixes' table, the minima and the missed approach in words.
- **The go-around**: at the DH the autopilot checks the approach — over 45 m off the axis or 30 m off the
  profile, it goes around (twice at most); full throttle (W on AZERTY) on its approach does the same
  (TOGA). The engines climb it ahead at 10° to 1 500 m, it turns back left, flies out along the reciprocal
  8 km to the side climbing to 3 km, turns in at the hold 20 km out and flies the legs to the final again,
  the engines holding its speed until the final. The hub's card shows "missed approach — climbing out".
- **Alerts explained**: every alert's line has a tooltip, and a click opens why it is on and what to do.
- **The key hints** add ⇧F4 (assisted) and F3 (the free camera: the ship flies on) while an autopilot flies.

## On the cockpit's screens

The same aids on the cabin's screens (`src/ui/cockpitscreens.ts`, redrawn 8 times a second while the cabin
is seen; the switch **Aids on the cockpit's screens**, each aid also by its own switch):

| Screen | What it adds |
|---|---|
| PFD | In the air the flight path marker through the air (red stalled), the angle-of-attack bracket and stall marks above it, the energy chevron, the sideslip ball, the flight director on the rolled ladder; a heading tape over the ball. |
| NAV → APPROACH | A runway in reach (40 km): the runway from above with its centreline, the aim point and the craft (its offset across ×4); the localizer's and the glide path's needles (an ILS's), the distance to the threshold, the offset, the height. |
| DOCKING | The scope oriented down the port's axis: the offset where it is, its drift over 10 s; the closing rate coloured by the range. |
| DOCKING → LANDING | Low and slow with no port in reach: the drift scope (the ship's forward up), the vertical speed's bar, DRIFT, V/S, the stop burn's countdown, TWR. |
| PLAN | The next burn, large: its countdown, Δv, length at full thrust, the aim; the assistant's graph under it (or alone) — the burn's, the ascent's, the entry corridor, the final, the descent, the approach, the docking. |
| ORBIT | About Gargantua: the relativity box — dτ/dt, speed and γ, the sky ahead's Doppler, the energy, r against the ISCO, the photon orbit and the horizon, the tide. |
| CLOCKS | About Gargantua: dτ/dt in place of the local time. |

## Flown as a plane: the fighter's HUD and the F-35's helmet

In the air flown as a plane, from the pilot's seat (setting **Jet HUD**, `ui/hud/jethud.ts`), the ladder,
the heading tape and the bank scale take the jet's green; the F-35's helmet (HMD — it has no head-up glass)
takes the colour and brightness set in **Settings › Game › F-35** (green, amber, cyan, white). An orbit's
markers (prograde, radial, normal, the edge arrows) are a spacecraft's only — never an aircraft's, a helicopter's, a drone's —, and the vertical
landing's scope with its stop burn (« NO STOP ») only for what comes down on its thrust: a spacecraft, the F-35B converted
(`landsOnThrust`). The panels keep clear of each other: the launch scale left of the weapons' list, the traffic alert over the refuelling's
panel, a lesson's panel under the avionics' box whatever its lines (`tests/hud-panels.test.ts`).

| Aid | What |
|---|---|
| Tapes (a jet) | The airspeed left (10 kt ticks, 50 labelled; metric 5 / 25 m/s) and the altitude right (100 ft ticks, 500 labelled; metric 20 / 100 m), each value boxed; the autothrottle's speed and the altitude hold's target as magenta chevrons (at the tape's end when off it). Under the speed: Mach, G and its peak (amber at 70 % of the limit, red at 90 %), α (amber at 85 % of the stall, red past it); under the altitude: the vertical speed, the radar altitude boxed below 1 500 m (amber under 60 m). |
| The helmet (F-35) | No tapes: the airspeed (KCAS or m/s) and the altitude boxed, closer in; under them Mach, G (amber past 5.6, red past 6.65), α (amber past 35°), **DIRECT LAW** in amber when the flight computer is off; the vertical speed and the radar altitude; the fuel in kg bottom right (amber under 20 %); the STOVL state (CONVERT %, STOVL n°, HOVER) and in a hover GS and VZ. |
| Annunciators | Under the heading tape, the modes engaged: `ALT …` or `VNAV …` or `TF 150`, `HDG 070` or `LNAV`, `A/T …`, an order flown (`BRK`, `HOLD`, `ORBIT`); a formation `FORM <LEADER>` with the slot's distance; an intercept `ICPT`, `JOIN`, `SHDW`, `PRE-CONTACT` and the target's name. Under them the flight plan's active waypoint `▸ NAME 12.4 KM` (magenta when NAV flies it). |
| Throttle | Bottom left: `THR %` and its bar, amber with the afterburner, `AB` blinking. |
| Heading tape carets | Besides the nose (amber), the track (green) and the target: the flight plan's waypoint (magenta), a mission's objective (amber — and in the view a ring and a diamond on it, its name and distance, the Earth's curve counted), the beginner's aim ring (cyan, four ticks: the jet flies to it — assistance *Beginner*). |
| Avionics (F-35) | Top left (setting **Avionics status**; never in a Studio film — Sam, 4 Dec 2026 —, nor the other crafts' text panel), "F-35B · AVIONICS": the engine's spool, the throttle and the thrust in kN, AFTERBURNER %; the fuel with its gauge and the bingo's magenta mark (red past it), the flow, the time left, BINGO; GEAR, FLAPS, SPDBRK; the autopilot's ALT HDG A/T LNAV VNAV lit when engaged; G against its limit; STOVL; DAMAGE; the three gravest cautions. |
| Auto-GCAS · Auto-ACAS | Two chevrons closing on the centre as the ground nears (amber), met in red with **AUTO GCAS — FLY UP** when it takes the stick; **AUTO ACAS — <callsign>** for an escape from another aircraft. |
| ILS (3°) | About the view's centre, in green: the glideslope's dots on the right, the localizer's below, magenta diamonds (hollow while not received); the runway, the distance, `AP` under the autopilot and its phase (IAF, HOLD, LOC, LOC GS, FLARE, ROLL, GA). |
| Challenges · aerobatics | A gold banner: the title, the clock, the gates passed, the penalties, each figure's mark; the gates drawn in the world (the next gold, its number and distance; an arrow at the edge when out of view) and on the radar scope; an aerobatic figure's entry window, its cue and its guide (`PULL 4.0 G`, `ROLL ▶`), its score out of 20. |

![The radar's scope, TWS, a drone locked](progress/aviation/c1-radar-hud.jpg)

## The radar and the fight (F-35)

**The radar's scope** (bottom left, setting **Radar scope**, its range set or automatic — **Radar range**):
heading up, the craft white at its centre; rings at a third, two thirds and the range; the scan's ±60° dashed;
the mode bottom left (RWS, TWS, STT), the range bottom right, the beam's line (on the lock in STT); the
relief under it (setting **Relief on the radar**: above our height red, within 300 m below amber, lower
green, the sea dark blue — redrawn twice a second at most). Each track in its IFF's colour (friend blue,
neutral white, unknown yellow, hostile red; a room's player in his own): an aircraft a chevron along its track
with its speed's tick and its height against ours in hundreds of metres, a ground or sea contact a square, a
datalink track a hollow circle, the lock ringed and named; the missiles in flight (theirs red, ours cyan) with
their tracks; a challenge's gates. Automatic range: the smallest of 10, 20, 40, 80, 160 km holding the lock,
else the three nearest. Tab locks the next track — with none yet, "searching", the first one locked as it comes
(within 3 s).

| Aid | What |
|---|---|
| Lock box (out of a fight) | A square on the target in its IFF's colour, `NAME 37.1 KM +240 M/S 4700 M`; out of the view an arrow at the edge. |
| Intercept cues | On a lock: the collision course's steering cue (a circle and its stem, where to fly to meet it) and a line low in the view — `INTC 070  TTI 4:42  AA 35R  LAG 4°  HCA 120`: the heading to fly, the time to the merge, the aspect angle and its side, the pursuit (LEAD, PURE within 3°, LAG), the crossing angle. |
| Targets (a fight) | Aircraft in squares, ground targets in diamonds: green seen, faint unseen, amber locked (red when a shot is good, its ring and `NAME km ±closure`), blue a team-mate, grey `SPLASH` destroyed; far off, a dark dot where the hull is only a few pixels (gone past 20 km or once it is seen large). Locked out of the view: an amber arrow at the edge. |
| Gun | The pipper on the lead (velocity **and** turn over the rounds' flight, `game/gunsight.ts`): green, amber firing, red with a second ring and **GUNS** blinking when on the target in reach; its range arc (a whole turn 2 km, a tick at 1.2 km), the range and `IN RANGE` (150 m – 1.2 km). The funnel (trigger held or the target within 1.5 km): the stream's two edges a wingspan apart, 150 m to 1.6 km — the target filling it is at its range. Tracers: one round in five a streak. |
| Missiles | The allowable steering error's circle about the nose (amber dashed, red solid when the shot is good) and the target's dot in it (60° off the nose at its rim). The launch zone's scale on the right — its least range and its reach, the range now —, **SHOOT** blinking red in range, a store left and the target within 60° of the nose, `IN RANGE · TURN` in amber off the nose. |
| Bomb | **CCIP**: a cross where the bomb would fall. |
| Missile warning | A red ring bottom right, a dot at each missile's bearing (nearer the centre the nearer it is), the nearest's distance; **MISSILE** blinking. |
| Hit marker | Four white ticks about the centre — a hit of ours; thick, larger and red — a kill. |
| The fight's line | Under the annunciators: the fight's name, its clock, the targets left; `DAMAGE %` (red past 60); its result. |
| Weapons panel | On the right (setting **Weapons panel**; a line of counts on a phone): GUN 25MM (a bar of 220), AIM-9X (2), AIM-120C (4), GBU-32 (2), JSM when carried, CMDS (a bar of 30) — the chosen one boxed and arrowed, empty ones red, `ARM · FIRING`, ∞ with infinite ammunition. |
| In the world | The explosions (a flash, a fireball cooling to smoke at its real size), the missiles' motors' glow — in every view, the outside ones too. |

![The intercept's cues on a drone](progress/aviation/c2-icpt-cues.jpg)
![The gun's sight in range](progress/aviation/c3-gun-sight.jpg)

**A match, and the free fight** (`ui/netmatch.ts`): a bar at the top centre — the mode, the time left, the
scores (`Everyone for himself · 3:12 | Ana 2 · Ben 1`, two teams' `Blue 2 — 1 Red`, a race's or a landing
contest's finishers); in a room in the F-35, outside a match, the **free fight** (setting **Free fight in a
room**) shows `Free fight | Ana 2 · Ben 1` with no clock — every craft a target, friendly fire on, shot down
flown again 6 s later. On the right the kill feed (`Ana ✕ Ben · AIM-120`, the last five, 8 s each, in the
shooter's colour); in the middle the big words (`Shot down by Ana — back in 4 s`, the countdown).

**The traffic in the view** (`ui/overlay.ts`): the real airliners' lights at their place and size, a label
within 40 km (callsign · registration · type · altitude); the ships' (name · kind · speed) within 30 km; the
room's players a caret and their name in their colour.

## The radial wheel

**Tab held** 220 ms (a tap stays "next target" — the F-35's radar's next lock, ⇧Tab its intercept —, even if a
slow frame let the wheel open) opens it at the centre (`ui/wheel.ts`): the pointer's direction picks a sector (a
small dead zone in the hub), releasing Tab or a click does it (released on the hub: nothing); a sector marked ▸ opens its own wheel in place (the hub goes back), Esc
closes.

- **Its size**: its ring 44 % of the view's smaller side (a radius of 150 to 400 px: up to 800 px across), its
  hub 36 % of that; its labels 13–20 px, each as wide as its sector (a long word set smaller, 11 px at least).
- **The hub** reads the item pointed at — its name, its key, *engaged*, a line on what it does — or, with
  none, the wheel's title and the path of sub-wheels taken (◂ to go back).
- **The F-35's wheel** (nine sectors, ten in a fight): Autopilot ▸ (altitude & heading, autothrottle, NAV,
  auto take-off) · Afterburner · STOVL · Gear, flaps ▸ · Weapons ▸ (in a fight: next weapon, lock, decoys,
  end the fight) · Radar ▸ (next lock, mode, drop the lock, intercept, formation on the lock) · Flight ▸ (a
  room player's wingman, AI wingmen, rejoin, formation ▸, breaks, combat orders ▸, more orders ▸) ·
  Navigation ▸ (flight plan, ILS approach, autopilot modes ▸ — orbit, hold, terrain following, tanker, fly
  to…, aerobatics —, map, mission map, prepare a flight) · Lessons & challenges ▸ · Camera ▸.
- **The spacecraft's wheel** (`ui/spacewheel.ts`, eleven sectors, built from the craft and its state): SAS ·
  Holds ▸ · Autopilots ▸ · Flight computer ▸ · Systems ▸ (with the Endurance's ring) · Docking ▸ · Fleet ▸ (in a
  room, its orders) · Navigation ▸ · School & challenges ▸ · Camera ▸ · Craft ▸ (the assistance) — the aircraft's
  entries only while the Ranger flies as a plane ([VAISSEAUX.md](VAISSEAUX.md)). On foot or out of a craft, the
  camera's.

![The wheel, 800 px across](progress/aviation/reseau-roue.jpg)

Cost: the symbology is a few hundred canvas strokes a frame; the future path and the runway are
recomputed ten times a second at most (`futureView`, `runwayView`) — the runway's marks projected again at each
call, from their places on it (never left in the camera's axes: `tests/e2e/hud-runway.e2e.test.ts`). Full screen at 1280 × 720 and on a
phone: 16.7 ms a frame (median).
