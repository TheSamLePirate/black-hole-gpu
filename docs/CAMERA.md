# The camera — free flight, voyages, views about any craft

(Français : [CAMERA.fr.md](CAMERA.fr.md). The plan and its measures: [PLAN-CAMERA-AAA.md](PLAN-CAMERA-AAA.md).)

## The free camera

- **F3** takes the view out of the craft you fly (it flies on); **F1** back aboard, the look kept (no snap).
- **Speed by the surface**: in free flight the camera's speed is proportional to its height over the nearest
  world — every world counted at once (a soft minimum), so nothing jumps when the nearest one changes. The
  wheel and the camera panel's slider set the factor, one range for both (× 1/16 … × 32).
- The orbit keys about a target ease in and out (a tenth of a second), and the lens zooms on a critically damped
  spring: no zoom starts or stops in a single frame.

## The voyage — G

Pick a target (the map, the target list, a click on a world), then **G** in the free camera. **G** again stops
the voyage where it is, at rest with what it is near. **Space** pauses it like the rest of the world.

- **The relativistic rocket**: a constant proper acceleration up to midway, the same deceleration after. It is
  slowed near any world (speed ≤ k × the height over its surface): relativistic in the void, gentle by a planet.
  The departure and the arrival are eased in and out, never a full stop in one frame.
- **The pace** (camera panel › Voyage): *by the trip* (the default: 10⁵ g capped at 0.999 c — a few % of c to
  the Moon, ~0.93 c to Mars, ~0.99 c to Saturn), or a peak **speed**, a **duration** on your clock τ or on the
  world's clock t, or an **acceleration**.
- **Two clocks**: the world advances by the coordinate time t (the planets have moved on when you arrive); the
  voyage card shows t, your proper time τ, the gap t − τ, β, γ and the acceleration.
- **Playback**: about 20 s on screen (*playback* in the panel): real time by a world, the time warp rising in
  the void so that you cross your own height at the same pace a second all the way.
- **The look is yours**: drag to look around during the voyage — ahead the sky crowds and turns blue, behind it
  thins and reddens (aberration, Doppler, the searchlight effect). The look comes back onto the goal's framing
  over the last two seconds.
- **The path never crosses a world**: it spirals out of the world you leave and into the one you reach; moving
  goals (a moon, the ISS) are met where they will be.
- **Who travels** (panel): the **observer** (the free camera; the craft flies on), or the **craft itself** — its
  crew's clock advances by τ and its mission goes on.

## The cinematic voyage — ⇧G

The same voyage filmed: a low pass over the world you leave (900 m over the ground with the relief anticipated —
250 km over a gas giant —, towards the day side), the voyage, a low pass over the world you reach, then up to its
framing. Two cuts (panel › Voyage › *cinematic*):

- **sequence**: one continuous shot;
- **montage**: cuts — looking back at the world left, then ahead along the speed, then on the goal.

## Through the wormhole

Gargantua's worlds and the hole lie beyond the wormhole. A voyage there from our side goes by itself: a voyage to
our mouth, **down its throat** (a relativistic voyage too, along the throat's own coordinate ℓ, slowed in the throat
itself so the crossing is seen), out of the far mouth, then on to the goal. And back the same way. The **wormhole**
target alone takes you to the mouth on your side.

**An itinerary**: `__bh.tour(["saturn", "wormhole", "hole"])` voyages to each stop in turn, a pause at each — from
the Earth: Saturn, the wormhole, down its throat, Gargantua.

## Your craft's own views (attach points)

V / ⇧V cycle the craft flown's attach points (`cycleMount`; `mountKeys()` — some are one craft's own: the A320's
passenger window, main gear and fin top). At a change of craft (`switchVessel`, a scene, a save loaded, the Endurance
on Gargantua's side) the controller's `craftMounts` sets the new craft's points, and a view that is not one of them —
the A320's gear on the F-35 — goes back to the chase (since 8 Dec 2026, PLAN-VERIFICATION-REELLE V6: it was kept, the
panel saying « Main gear » over the chase's image). Proved by `tests/verify/mount-explore.test.ts` (MNT-1…3, the F-35
and the A320, 112 states at depth 3).

**Never under the ground** (`piloting.ts` `eyeOverGround`; the drone's and the helicopters' chases apart): the eye is swung up round the craft, its distance
kept. The orbit stays 2.5 m over the ground, the chase 1.2 m — over the near sea, above its waves (30 Dec 2026: nose high at the touch, the F-35's chase
went under the water).

**The flown drone's views** (PLAN-DRONE-SIM-AAA DS2d, `controller/droneflight.ts`). A quad rolls and flips through 360°, so its
**chase** and its **orbit** (« Around ») keep the world's horizon whatever its attitude.

- **Chase**: the camera sits 1.3 m behind the drone along its way across the ground and 0.45 m above it, and aims 2.5 m ahead.
  The wheel scales the distance. The drone's way is eased over 0.3 s (`DRONE_CHASE_LAG_S`), and the camera's up is the local
  vertical.
- **Around**: the drag turns the camera about the vertical, starting from behind the drone's way. The wheel sets the distance,
  0.4 m at the least (`aroundMinM`).
- **The fly-by** keeps a fifth of a craft's distances: the camera stands 12 m off at the least.
- **The FPV view** (« Cockpit ») is at the model's lens, tilted up by the airframe's camera angle (`drone/model.ts`). It has the
  airframe's own field, 110° across, rectilinear: 83.5° high at 16:10. That field goes to the view pose's `fov`
  (`camera.droneLens`), and the player's `settings.fov` is kept for the other views. The flight HUD is hidden then, since it
  projects with `settings.fov`. The drone's OSD (`ui/drone-osd.ts`) draws its artificial horizon at the lens's scale.
- **The other mounts** stay on the drone's frame and roll with it.
- These views are set on the drone's pose as drawn, not on its flight's state: paused, the flight is not posed again.
- `camera.droneViewRoll()` gives the camera's roll off the local horizon. Proved by `tests/dronesim-views.test.ts` and by the
  e2e `drone-model`, step 5: banked 60°, the chase and the orbit roll 0.00° and the fixed view 60.0°.

## The camera on any craft

Target a craft — the fleet's, the ISS, an airliner of the traffic, a ship at sea, a wingman, another player's —
and pick its view in the camera panel:

| tile | the view |
|---|---|
| **Around** | the orbit about it (drag, wheel = distance) |
| **Chase** | behind it and a little above, its turns followed with a lag (wheel = distance, drag swings round it) |
| **Cockpit** | at its post — the cockpit, the bridge —, looking along its nose (drag turns the head) |
| **Tower** | set down ahead of its way — on the ground, or in space moving with it —, turning to follow it, the lens drawn in on it; set down again ahead once it is past and far |
| *Group* (scripted, no tile) | the craft followed and others with it in one picture (`camera.subject.group`: ids `wing:k`, `trf:…`, `self`): the eye set back from their middle along the yaw/pitch asked, at the distance their spread needs in the field (× 1.12, the wheel's zoom), eased over half a second, carried at their mean speed; the films' two-shots (PLAN-GUERRE-AAA, 1 Dec 2026) |

Choosing one of these views stops the free camera following your own craft. The craft followed has its ground held by the world
as your own has (PLAN-J2 J2-2, 12 Nov 2026): an airliner of the traffic parked or rolling, seen from 3 km, stands on the same ground as
seen from 60 m (`earthTiles.setAnchors`, `renderer.subjectFocus` — with no craft flown too, since 24 Nov 2026).

## A launch filmed

With the Shuttle on its pad or climbing, **Launch cameras** (the pad's card, the ship's wheel › Launch pad, TARS) gives the director's view to
the launch's own cameras (`src/launch/cameras.ts`). Before the last half minute, a slow round of the vehicle. Then each camera has its moment on
the clock: the water on the deck, under the engines, the stack leaning, the lift-off from the water tower, the tower's top, a long lens on the
roll, a helicopter, the beach five kilometres off, a chase aircraft at Mach 1, the camera on the tank, the boosters let go, the Earth's limb. The
wheel still zooms. A camera that would fly blind inside a closed layer of clouds gives way to the beach's.

**The sound comes late**, as it does there: fourteen seconds from the beach, at once aboard. The picture shakes when it arrives.

## A docking filmed

The Shuttle within reach of the station: **Docking cameras** (the docking panel, the ship's wheel) gives the director's view to the docking's own
cameras (`src/shuttle/rdv-cameras.ts`), cut by the phases: the station's window while the orbiter turns over, beside it, the truss and both from aside
on the way in, the payload bay under seven metres, the port, the ring for the last two. Docked, a slow round of both. The guide's rings and its
scope are left out of the picture. Pressed again: the aft flight deck.

## The robot arm's cameras

The Shuttle's arm carries two mounts of its own (`src/mounts.ts` `armEnd`, `armElbow`; `src/controller/arm.ts` `armCamera`), offered only aboard the
Shuttle: **Arm: hand**, half a metre behind the snare and above it, looking along it — the pin comes to the middle of the picture —, and **Arm:
elbow**, over the forearm, looking at the hand, then at what it holds. They move with the joints. Their pose is read once a frame (`armCams`,
in `stepMount`): the ship's own pose is told from the camera's, so a mount that moved between two readings would turn the ship.

## The traffic about the camera

The real aircraft and ships (and the sea's own life, the carriers) live about the **traffic's focus**
(`src/traffic/focus.ts`, Sam's request of 24 Nov 2026: always on, even in the free camera with no craft): the craft
you fly, else the view's own eye — the free camera with no craft at all, a spectator gone 60 km or more from the craft
(the craft again under 40 km), the camera following an airliner or a ship, a tour, a tripod. They are asked of the relay
about it, flown a minute behind on their paths, drawn, labelled (their lights, their names) from the view and can be
followed with the views above — whether a craft is flown or not.

- **Hysteresis**: the place asked moves only once the focus has gone a quarter of its radius (30 km low down) — a free
  camera flown fast does not ask anew each frame —; a jump of half its radius or more (a teleport, a voyage) is asked at
  once, within the sources' pace (air 10 s, sea 5 s); what lies beyond 1.6 radii is let go.
- **Radius by height**: the air 120 km low down, up to 160 km from 15 km up (the lights then seen as far as 128 km); the
  sea 60 km up to 90 km (the relay serves 250 km at most).
- **Off**: the setting (Settings › Real traffic), the page offline, far from the Earth (the view's own focus above 160 km, on
  again under 140 km), and under the title screen — its scene is no flight and its menus cover the labels; the relay's and
  its sources' quotas are kept for play.
- `__bh.trafficFocus()` — [BH-API.md](BH-API.md).

## The airport view

An airport chosen (the camera panel › Airport, or `__bh.airport.start("KLAX")` or the title screen’s Airport card): its real
arrivals and departures, one after the other, filmed by a director — **Director** (Auto: a landing from the tower, behind it, under
it at the threshold, its touchdown from the runway's side; a take-off from behind the lined-up aircraft, its early roll in chase, its rotation from the runway's side near predicted lift-off, then its
climb-out), or one shot held: Tower, Threshold, Runway side, Rotation, Climb-out, Chase, Cockpit, Drone, Head-on, Main gear, Camera car, Airport wide, Panorama, Stacked finals, Apron, Holding short. The game's HUD and panels
are hidden (the top bar stays, toggled as ever); a panel at the right lists the **arrivals**, the **departures** and the aircraft
**about the airport** — one clicked is followed (clicked again: the director chooses again) and its card shown —; a broadcast
caption at the bottom left names the one filmed, its runway and its seconds to touchdown or lift-off. The game's clock is set to
the moment the live traffic is drawn at: the light is the place's own. **Its radio** (`src/traffic/atc.ts`): the tower and the crews
talk over each movement — the final's call and « cleared to land », « line up and wait », « cleared for takeoff », the hand-offs to Ground
and Departure — in ICAO English, through the radio's band (Settings › Voices on); the last lines on the panel. docs/PLAN-AEROPORT-AAA.md.

**Since 2 Dec 2026 (PLAN-AEROPORT-AAA AAA-2):**
- **New shots.** Eight shots are added, and Cinema uses them in its repertoire:
  - Head-on: the final in a long lens from beyond the runway's end;
  - Main gear: low and tight at the contact;
  - Camera car: alongside the roll, at its pace;
  - Airport wide: from high up, the runway and the aircraft;
  - Panorama: from a terminal's roof, the one filmed and up to five aircraft about it, the field opened to hold those that fit;
  - Stacked finals: a long lens up the approach, two finals one behind the other;
  - Apron: the airport's life, a taxiing aircraft followed from above, the parked ones behind it;
  - Holding short: low behind an aircraft at the hold, the landing beyond it.
- **A cutaway while the subject waits.** A departure stopped on the runway, or an arrival still far out, gives way to another movement
  at its moment, then the director comes back to it, at once when it starts rolling.
- **Placing the ground cameras.**
  - A ground camera's place is tried against the relief before the cut.
  - If it is masked after the cut, it moves 140 m and then 280 m along the runway, and only then is another shot chosen.
  - A subject masked from everywhere, a cloud for instance, never makes the shots flicker: one change every 4 s at most.
  - A departure that disappears into cloud ends its sequence.
- **The camera's feel.** The touchdown jolts the camera, most strongly aboard and beside the aircraft. Fast aircraft are given lead
  room. The long ground lenses take a shallow depth of field focused on the aircraft; the player's setting is given back on exit.

Auto and Cinema keep one aircraft for its complete available sequence: approach, touchdown, braking, then stop or runway exit followed by 12 s of taxi; lineup, waiting, acceleration, rotation and climb (up to 1,200 m AGL or 60 s airborne). Other imminent events wait for this sequence to finish. Next and manual selection override it. At a sequence boundary, an aligned departure takes priority over a distant final. Aborted takeoffs and go-arounds are followed before release. Coverage depends on available observations; a missing beginning is not replayed.

The Canvas airport plan shows runways and, where available, taxiways, holding points and stands. Click an aircraft glyph to pin the same follow action as the lists. Wheel or +/− zooms, drag pans, ⌖ recenters, Ground filters and the arrow folds the plan. The filmed subject is amber, with a recent trace and an offscreen marker. Short displays start with the plan folded. Missing ground networks fall back to runways only.

The flight card shows estimated animated configuration (gear, flaps, reverse) and its last three actions. Phase changes are stabilized; time seeks or gaps over 20 s initialize a new silent journal. These states describe visual reconstruction, not commands received from the crew.

The panel shows real airport weather and its METAR. Airport mode uses that weather for aircraft attitudes
and restores your previous weather selection on exit. Observed flights have priority; inferred segments
are labelled Reconstructed and supplemental aircraft Synthetic. The Supplemental traffic button enables
mapped pushback/taxi/holding/departure activity when a connected route and a free runway are available.
Without a known network, ground routes are not invented. Aircraft hulls and obstacles hide their lamps.

## Keys

| key | in the free camera (F3) |
|---|---|
| G | voyage to the target · again: stop |
| ⇧G | the cinematic voyage |
| F1 / F3 | back aboard / out |
| wheel | the speed (flying), the distance (orbit, chase) |
| drag | look around (also during a voyage) |
| Space | pause |

Aboard a craft, **G** stays the landing gear.

## While the world loads (the wait rail)

When the world cannot be drawn for a while (a tracer kernel compiling, data on their way), the flight is held and the view
shows what is already there: the cockpit forced, the shutters shut in a spacecraft, stage 0's wireframe
([CARTE-CHARGEMENTS](lore/CARTE-CHARGEMENTS.md) §6.5). If the wait is long — the world missing for 2 s, or for 0.6 s
when the predicted wait is past 4 s — the camera turns slowly on its own: the head in the cockpit (the same free look as
the player's), or the free camera about its direction; ±24° of yaw, down to 8° of pitch, its period set on the
predicted wait. When the world is back, the look eases back to where it was (0.7 s). A mouse gesture (drag, wheel)
stops it, and the view stays where the player put it. On foot there is no rail. `src/load/wait-rail.ts` (Sam's D17,
16 Dec 2026), `__bh.loads.waitRail()`, e2e `wait-rail`.

## For tests and tools

- `__bh.goTo(target)`, `__bh.tour(stops, hold?)`, `__bh.touring()`, `__bh.voyage()` (the voyage's figures),
  `__bh.cam` (the smoothness sensor: jumps, snapped aims, fov jumps, speed breaks) — [BH-API.md](BH-API.md).
- e2e: `camera-smooth` (14 situations through the sensor), `camera-voyage`, `camera-subject`, `traffic-free-camera` (the
  traffic about a free camera with no craft) —
  [E2E-CATALOGUE.md](E2E-CATALOGUE.md).
- Films: `bun scripts/camera-video.ts [voyage cine montage subject tour]` — 720p, 30 images a second, frame by
  frame (the game frozen and stepped), encoded by ffmpeg into `remote-results/camera-video/`.

## The code

| file | what |
|---|---|
| `src/camera/voyage.ts` | the relativistic rocket's plan (pure): the bound by the surface, the spirals, the playback |
| `src/camera/voyager.ts` | the voyage played on the controller; the throat's passage (`startThroat`) |
| `src/camera/cinevoyage.ts`, `skim.ts` | the cinematic voyage, the low passes |
| `src/camera/subjectcam.ts` | the views about a craft |
| `src/traffic/focus.ts` | the traffic's focus: the craft, else the view's eye; hysteresis, radii by height |
| `src/camera/speed.ts` | the speed by the surface |
| `src/camera/metrics.ts` | the smoothness sensor |
| `src/ui/voyagehud.ts`, `src/ui/camerapanel.ts` | the voyage card, the camera panel |
| `src/main.ts` (`goTo`, `travelTo`, `mouthGoal`, `tour`) | the goals, the crossing of the wormhole, the itinerary |
