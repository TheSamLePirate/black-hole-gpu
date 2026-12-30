# The map (3D)

The minimap (bottom right while flying) and the full-screen map (**M**) are one 3D view: a camera
orbiting a focus, its angles measured in a reference plane, float64 throughout — from a low Earth orbit
to the edge of the solar system. Two layers with one projection: the **GPU** (WebGPU, the tracer's own
device and maps — `gpu.ts`, `shaders/map.wgsl`) draws the bodies, the orbits and the paths, the
reference plane's grid and the marks (apsides, nodes, AN / DN, the ship, the closest approaches, the
spheres of influence — `paint.ts`, drawn there or on the canvas alike); a Canvas 2D overlay the text
(labels, the node's card, the footer) and the nodes' handle glyphs. The points are projected on the CPU in float64 (the log scale's
warp included) and handed over in pixels with their view depth. Without WebGPU, or if its pipelines are
refused, the canvas draws everything itself (`src/ui/map3d/`: `camera.ts` the eased orbit camera, `scene.ts` what each universe holds,
`map3d.ts` the drawing, gestures and bar). The flight HUD's map panel (`src/ui/flighthud.ts`) puts
it with three other views — **3D**, **Globe**, **Planisphere** (see *The ground track* below), **Tactical** (see *The flight's chart*). The Earth's flat maps — the
flight plan, the mission map and the mission editor — are at the end (*The Earth's flat maps*).

## Wormhole crossings

The map remains populated throughout the Dneg region, including its flares. The physical cylinder
has proper length `whLength * whRho` and extends from `-a` to `+a`, where
`a = whLength * whRho / 2`. Its inset shows intrinsic progress and the length converted using the
current black-hole mass. Both map mouths use `whRho` as their radius. The larger gluing sphere
connects Dneg to Kerr; leaving the cylinder and leaving that sphere are different events.

Inside the cylinder, the map keeps the entry universe until the ship exits at the opposite end.
The cylinder projects to a sphere in Cartesian map coordinates, so its longitudinal motion is shown
in the inset. Saved games retain the entry universe, even when the ship is stopped at the centre.
Free-flight predictions carry explicit times and universes, with entrance, centre, exit and gluing
events. Paths never connect Cartesian points in different universes. The timeline announces when
its preview reaches the other universe, a computation limit or a prediction failure.

A change of universe or physical domain resets previews, trails and asynchronous path caches.
Inapplicable manoeuvres are suspended with an explanation; their nodes retain their original
universe. Wormhole arrival missions keep their traversal behavior. The existing warp restoration
at the end of the Dneg region respects a warp value manually changed by the pilot.

## Gestures

| | |
|---|---|
| Drag | turn the view around the focus |
| Right-drag · ⇧-drag | pan |
| Wheel | zoom towards the pointer |
| Click a body | target it |
| Double-click a body | centre it (eased); on empty space: back to the automatic view |
| Click on a path | a manoeuvre node there; drag a node along the path, pull its handles (Δv), right-click / Delete: remove it |
| Hover a body | its card: distance from the ship, radius, distance from its primary, period, sphere of influence |

## Full screen

**M** opens the map over the whole screen; the flight HUD's instruments are hidden but for the top bar, and the scene behind it is
drawn four times a second only (the flight goes on). The **Tablet** button shows or puts away the onboard computer — at first shown aboard a
spacecraft, put away aboard an aircraft or a helicopter. On the left the tablet: a rail of its pages, the flight computer's programs one line each (its sign,
its lamp; one open at a time), figures set on a graduated tape; on the right the analysis: the orbit drawn in its plane (a low orbit's heights enlarged, the
factor written on the planet), the target's phase on a dial, the Δv gauge, the plan. A compact **strip**
along the bottom — the orbit's state, altitude, speed, periapsis and apoapsis (r in M about Gargantua),
the hub's actions (HOLD POS, CIRC, APPROACH, LAND, TAKE OFF, ENTRY: the flight computer's own operations).
The map frames itself in the free middle (its bar, its timeline, its footer there; nothing over anything,
from 1280×720 to 2560×1440); the strip sheds its state, then the buttons' names, then the apsides as it
narrows.

## The bar

Full screen (**M**), the whole bar across the top. On the minimap, a rail of icon buttons down its
right edge: the **plane** and the **view** each one button cycling (the plane's short name under its
icon: Sys / Eq / Orb / Tgt), then multi-scale, frame, CoM / Hole, full screen — the focus menu and the
segmented buttons only in full screen. Names and what each does in the HUD's tooltips (no keys); what
cannot apply is dimmed, with why (the *Target* plane when the target has no orbit).

- **Focus** — the body at the centre, with the breadcrumb of its primaries (Sun › Saturn › Titan, a
  click on one centres it) and a searchable tree of every body (moons under their planet), the ship
  (followed), the target. *auto*: the ship's primary (the Earth for a flight to the Moon). Our side
  also holds the ISS (under the Earth) and the fleet's craft not flown — targets like the bodies.
- **Plane** — the reference plane the grid lies in and the angles are measured in: the **system**'s
  (the ecliptic; the hole's equator), the focus body's **equator**, the ship's **orbit**, the
  **target**'s orbit. Changing it turns the camera (eased) — the view keeps its angles to the plane.
- **View** — ⊤ from above the plane, ◿ 30° above it, ⟂ edge-on (in the plane).
- **Log** — the distance from the focus as r₀ ln(1 + r/r₀), directions kept (the whole system and a
  low orbit on one map); **Legend** — what each line and mark is, for the universe shown (remembered);
  **Fit** — back to the automatic framing; **CoM / Hole** (Gargantua's side with a massive companion
  star) — the frame; **⛶** — full screen.

## The timeline

Under the breadcrumb (full screen) or at the bottom of the minimap: where everything will be.

- Drag the handle (or click the track): the bodies at that time, the ship where its path takes it —
  the free fall, or the plan once past its first node (to the end of the prediction, then held
  there). Faint rings mark where the ship and the nearby bodies are now; the bodies' arcs until
  then are drawn. The paths are shown in the focus body's frame at that time.
- The marks: manoeuvre nodes (blue), the closest approach to the target (orange), entering another
  body's sphere of influence (violet), periapsis / apoapsis, the arrival, an impact or the horizon
  (red) — a click jumps there, the handle snaps to a mark within 6 px.
- Hand-made nodes: the path through them (n-body) reaches a turn of the orbit after the last burn —
  days to the Moon and back — computed in the planner's worker and kept while the nodes stay as
  they are (refreshed every 2 s); a node just made or pulled first shows a short path (to the last
  node and half an hour on), continued by the conics until the far one comes (well under a second).
- Beyond the prediction (our side): **patched Kepler conics** from the path's end (`src/system/our-extend.ts`,
  `src/game/kepler.ts` — universal variables): a conic around the body of the sphere of influence;
  entering a moon's or a planet's sphere, a conic around it; leaving, around its primary; stopped at a
  surface. Drawn dotted (“conics ▸”), with the lowest point in each sphere crossed, an impact, and their
  marks on the timeline (“(conics)”); the preview's ship follows them. Computed in the planner's worker
  (~20 ms, a few times a second at most, the frame loop untouched). A picture, not the flight: near the
  edge of a sphere of influence patched conics are sensitive (an apogee at the Earth's sphere may or
  may not meet the Moon on the way back); the planner's n-body paths stay the reference.
- Gargantua's side: the same, beyond the geodesic prediction (the plan's path once it has nodes, else
  the free fall): Newtonian conics around Gargantua (GM = 1 M, stopped at its horizon), patched into
  the Hill spheres of Miller, Mann, Edmunds' star and Edmunds, and of a massive companion star
  (`src/system/their-extend.ts`; the engine is shared: `src/system/patched.ts`). Their periapsides
  (r around the hole), the spheres entered, the closest approach to the target, the horizon hit.
  Computed here (~4 ms, twice a second at most). Far from the hole a fair sketch; within ~20 M,
  Kerr's orbits precess and plunge where a conic would not — the geodesic prediction stays the
  reference. The steps never stride over a sphere (Miller's Hill sphere is ~41 000 km).
- ▶ plays it (the span in 8 s); **Now** comes back; the wheel on the track makes the span longer or
  shorter (automatic: as far as the predicted paths reach, or to the encounter with the target along
  the conics). The label: the date and T+.

## What it shows

- The reference plane's grid (rings labelled in km / AU / M, spokes every 30°, the vernal equinox ♈).
- Bodies as true spheres on the GPU (each a quad whose pixels' rays meet the sphere: right in
  perspective, a planet filling the view as well as a dot), textured on their own axes with the
  tracer's maps — the planets' and moons' images, the Earth's day, clouds, city lights and the sea's
  glint —, lit by their star (the terminator, the air's rim), their limbs anti-aliased; Saturn's rings
  in front of and behind it with the planet's shadow; the Sun and the star glowing; Gargantua's horizon,
  its disk (brighter on the approaching side) and photon ring; its worlds drawn as the tracer draws them
  (Miller's water, Mann's ice, Edmunds' plateaus); a field of stars behind. Lit in linear light and
  encoded for the screen (sRGB): the maps' own colours. The grid is hidden behind them by the same depth
  as the lines.
- **The marks on the GPU**: discs, polygons (up to four corners: diamonds, triangles, the ship's
  chevron), short screen lines and soft discs (a sphere of influence's faint fill), as signed distance
  fields — anti-aliased at any size, filled and stroked, a disc's rim dashed. They are drawn over the
  lines, always seen, under the canvas's labels.
- **The lines on the GPU**: every orbit and path (the free fall, the plan, the preview, the conics, the
  entry, the bodies' arcs in the preview) anti-aliased at any width, round at their joints and ends,
  dashed by their length on the screen, faded with depth. The opaque bodies are drawn into a depth
  buffer first (the view depth's logarithm, near to 10¹² × near: a low orbit and the whole system in
  one buffer). The lines are tested against it, so an orbit passing behind a planet, a star or
  Gargantua's horizon is cut exactly at the limb, pixel by pixel.
- Each body's orbit (a turn around its primary; moons once they spread on the screen), dimmed with
  depth and where a body hides it; spheres of influence (the ship's own, the focus's, the target's —
  all with Settings › Game › *Spheres of influence*).
- The ISS (its SGP4 place and a turn of its orbit) and the fleet's craft not flown (a turn of their
  Kepler orbit around the Earth; none drawn once unbound) — a click targets them, the closest
  approach and the plan's arrival are drawn against them.
- Stems from the ship and the target down to the plane (solid above it, dashed below).
- The ship's paths: free fall (cyan), through the nodes (orange), apsides, where they cross the plane
  (**AN** / **DN**), impacts, the closest approach to the target, the target where the plan meets it;
  Gargantua's side: time ticks, the companion star's arc, the ship's track.
- **The preview** (violet, long dashes): an operation or a mission asked of the flight computer is
  drawn before it is flown — its burns, its path, its arrival, its marks on the timeline, the globe
  and the planisphere — then *TO THE PLAN* adopts it, *DISCARD* (or another tab) drops it. Our side:
  the planner's n-body path; about the hole: the geodesics; about Gargantua's worlds: their orbit in
  their own frame (Kepler), carried on the map as the world moves.
- **The entry**: the guidance's predicted fall to the site (orange, dashed) and the site.
- The labels are placed, the most important first, where they fit: each tried where it was asked, then
  round what it names (the other side, above, below, the corners), off the bodies' discs and the ship's
  mark; one that fits nowhere is left out unless it matters (the focus, the target, the preview, an
  impact). An apsis a few pixels from its body (an orbit too small on the screen) goes unlabelled; the
  same apsis named by the prediction and by the conics, once.

Through the wormhole the ship, the target, the scene and the paths are not all on one side: a target
on the other side (the wormhole's mouth as seen from ours, a body of Gargantua's) gets no closest
approach or arrival mark along the conics, rather than a wrong one.

## The ground track

The **Globe** and **Planisphere** tabs (`src/ui/groundtrack.ts`): the world the ship orbits — only
inside a planet's or a moon's sphere of influence (ours; Miller, Mann, Edmunds on Gargantua's side);
elsewhere the tabs are dimmed and the 3D map shows, the tab chosen kept (remembered in
`localStorage` `kerr.map-tab`).

- **Globe** — on the GPU (the map's renderer: the world's map at the screen's resolution, the Earth's
  clouds and city lights, the night side faintly lit to stay readable, an atmosphere's rim; without
  WebGPU a CPU raster), turning under the ship, centred on it.
  Drag turns it (the ship no longer followed), the wheel zooms (×1–8), a double-click follows the
  ship again.
- **Planisphere** — equirectangular, on the GPU: each pixel the surface straight below, lit as the
  globe lights it (the terminator, the night faint, the Earth's city lights and clouds; Gargantua's
  worlds procedural) at the screen's resolution. Without WebGPU, the map's image with a night mask.
- On both: the graticule, the track left (fading; recorded whatever the tab), the free-fall path ahead
  and the planned one through the nodes (each point on the world's axes at its own time: the world
  turns under it), periapsis / apoapsis with their heights, the horizon the ship sees, the point under
  the Sun, the ship's chevron; the ISS and the fleet's craft where they are, their ground track an orbit
  ahead (brighter when targeted). The readout: latitude, longitude, altitude, Pe · Ap · i.
- Gargantua's worlds: procedural, as the tracer draws them, in their own frame (x away from the hole).
- The sites (spaceports, runways, Gargantua's camps), the preview's path, the entry's fall.
- The same drawing picks a place in F2 › Place: a click on the globe or the planisphere — where to land,
  or the orbit passing over it.

On the GPU the tracks over the globe and the planisphere are GPU lines too (anti-aliased, faded along,
broken across the planisphere's edge), drawn at 15 Hz (every frame while dragged).

**The weather layer** (PLAN-METEO W2b — `src/ui/weather-map.ts`): a **Weather** button beside the three tabs
(remembered, `kerr.map-weather`; turned on, it shows the planisphere) lays the weather over the Earth as a
weather service draws it — the rain as a radar shows it (teal to green, yellow, orange, red, a storm's core
magenta; the fog a pale veil), computed once a day into a small image; the wind as a few hundred drifting
particles coloured by its force; each landing site a station marker (its flight category's dot, its name,
the category and the visibility; hovered, its whole report: wind, gusts, visibility, ceiling, precipitation);
a legend. With the real weather, the satellites' mosaic of the day lies under it and each station shows its
own real weather.

Cost: ~1 ms a frame on the main thread (the orbits cached and re-sampled a few a frame as time goes by);
on the GPU, four draw calls (the stars, the bodies' depth, the bodies, the lines — a few thousand
segments) and a fifth for the marks. Full screen at 1600×900 holds 60 frames a second (16.7 ms median and
95th percentile, Earth or the whole system in view).

Both zoom and are dragged (the wheel, a pinch, the rail's buttons; a double click: the ship again). Zoomed to their end over the Earth,
the flight's chart opens at that place; the chart zoomed out to its end gives the globe back.

## The flight's chart

The **Tactical** view (`src/ui/jetmap.ts`, its ground `src/ui/chart/` — [PLAN-CARTES-AAA](PLAN-CARTES-AAA.md)): over the Earth, flying, rolling,
parked or in orbit (up to 3 000 km). The ground is painted by the game from OpenStreetMap's vector tiles (OpenFreeMap) and Terrarium's
heights: relief, seas by depth, towns, roads, airports; its names always upright. Three grounds: **Night**, **Relief**, **Satellite**.

| | |
|---|---|
| Wheel, pinch, + and − | closer, farther (continuous) |
| Drag | looks elsewhere; the round button calls the map back to the craft |
| Needle | heading up or north up |
| AUTO (the panel) | the range follows the speed; the wheel takes it back |
| Click a track, an airfield, an approach | its card and its actions |
| Click a place (full screen), right-click or hold (anywhere) | its height, bearing, distance and time; **Fly to**, **Add to the plan** |
| Drag a point of the plan (full screen) | moves it |
| Layers | the ground; terrain warning, names, airfields, civil traffic, trails, range rings |
| Profile | the terrain ahead under the craft's way; an approach's profile when one is chosen |

The terrain warning lights in red the ground that reaches the craft's height, in amber the ground up to 300 m under it; near the ground that
margin shrinks to 0.6 of the height, so a flat field stays dark on the way to its runway. Heights are over the sea on both sides. It is an aid
of the game, not a certified ground proximity system.

Full screen, the plan and the mission's objectives stand at the left, a search at the top (an airport's code, a navigation aid, a place,
coordinates), the flight's figures and what lies under the pointer at the foot. What matters off the map — the next point, the selected or
locked track, the craft — is an arrow at its edge with its distance. In orbit: the ground track ahead, the plan's, the landing sites, the
station and the fleet's craft. A spacecraft's place clicked offers **Land here**: the entry aims at it, the computer's LAND page opens. TARS: `interface` with `mapTab: "tac"`, `mapBase`, `mapRange`, `mapLat` and `mapLon`, `mapFollow`.

**The weather** (`src/ui/chart/weather.ts`; its button, or Layers): the rain as a radar shows it with the drawn weather, the satellites' clouds of
the day with the real one; the wind in barbs (a flag 50 kt, a long stroke 10, a short one 5); each airfield ringed by its flight category, with
what limits it. The airfield's card says its wind, visibility, ceiling and rain. It is the weather the game flies.

**The Moon and Mars** (`src/chart/planets.ts`): the same chart from NASA's Trek mosaics (Moon: LRO WAC; Mars: Viking), shaded close in by the
measured relief (LOLA; HRSC and MOLA); the seas, craters, mountains and landing sites named; the terrain warning and its profile. No flight plan,
no weather, no airfields there.

**With a gamepad**, the full-screen map open (`src/input/mappad.ts`): the craft flies on under the left stick, the bumpers and the triggers; the
right stick moves the map (turns the globe, the 3D view); the cross zooms (▲ ▼) and changes the view (◀ ▶); A picks what is under the sight at
the middle, then the first action of its card; B closes the card, then the map; X calls the map back to the craft; Y gives the pad to the onboard
computer: the cross goes from key to key (▲ ▼ in a column, ◀ ▶ to the next one, or to set the figure it is on; held, it repeats), A presses, B
gives the pad back to the map, Y puts the computer away; the craft flies on all the while. Not the drone's: both its sticks fly it.

## The onboard computer

At the left of the full-screen maps, by the **Tablet** button. Aboard a spacecraft: its programs, one line each, one open at a time (what serves now
first: the launch closes the list once in orbit); at the right — folded to its edge on a window under 1,300 px wide, until opened — the
analysis — what comes next and when, the orbit drawn in its plane with the one a planned operation would make (violet), the target's phase, the Δv.
Aboard an aircraft or a helicopter: its automatisms (`src/ui/fc/air.ts`), each lit while it flies, with the figures it holds. The craft, its systems,
the telemetry, the charts, the camera, the sky and the log are pages of the same tablet, in the same hand (`src/ui/fc/onboard.css`).

## The Earth's flat maps

The Atlas's map (`src/ui/mapview.ts`) — the Earth on Web Mercator from its imagery's tiles (NASA GIBS's Blue
Marble to level 8, EOX's Sentinel-2 cloudless beyond, to 13; the parent tile shown while one comes), the Moon
and Mars on the plate carrée — dragged, zoomed about the pointer by the wheel or a pinch, a double click
closer, a click picking a place, an object dragged by its owner; drawn on demand. The mission editor is built
on it:

- **The flight plan and the mission** (⇧O, the wheel's *Mission map*, the objectives' **Map** button): the full-screen chart above, with the
  plan and the objectives at its left (`src/ui/chart/plan.ts`; before 30 Dec 2026 two windows of their own). On it the mission's zones (amber;
  the one under way solid), the SAMs' reach (red, dashed), its units, the carriers at sea, the civil traffic, the plan, the craft.
- **The mission editor** (`src/ui/missioneditor.ts`, `game/missionedit.ts` — *Create a mission* in
  *Challenges, fights, missions*, or *Edit* on a mission, a copy): a tool, a click places it — the start, a
  place to reach, an escort's destination, an airfield to land at, a SAM, a truck, a bunker, a ship, a
  drone, a fighter, an airliner, a real flight (by its callsign), a carrier —; what is placed is dragged,
  a click selects it. Beside: the title and the briefing, the start's altitude, heading and speed, the
  F-35's variant and stores, the local hour and the weather, the time allowed, the objectives one after the
  other or all together; each unit's name, side, altitude and heading, its objectives (destroy, identify,
  escort, protect, land aboard), when it appears, a bonus; each place's name and radius; the messages on the
  way. **Fly it**, **Copy the link** (`#mission=…`, the whole mission in base64url: opened, the game goes
  straight to its briefing), **Keep** (my missions, 50 at most, in this browser), **Export JSON**, **Paste
  JSON**.

**The Atlas's lighthouses** (PLAN-PHARES-AAA PH7, `src/ui/atlas-lighthouses.ts`; the Atlas's **Lighthouses** button, on by
default): from afar the world's ~20 000 lighthouses as dots (the names' index, `names.json`); in a view under 12° of longitude
wide a nautical chart's picture from their tiles — each sector an arc on the light's side in its colour (the lists of lights give
bearings from seaward: the arc stands at those + 180°; white drawn pale yellow), its limits dashed from the light, an obscured
sector grey and dashed, an all-round light's magenta flare, a lit tower a dot of its colour, an unlit one grey; under 2.5°, each
named with its character and range (« Fl(2) W 10s 32M »). A click within 8 px picks one: the Atlas's card with **Its card** (the
lighthouse's card in the GIS panel, `__bh.lighthouses.card`) and **Look at it from the sea** (`__bh.lighthouses.look`). The map's
`data-lighthouses` gives the last draw's counts (dots/lights/sectors/named). Tests: `tests/lighthouses-atlas.test.ts`.

**Miller, Mann, Edmunds** (`src/chart/worlds.ts`): no file read — the tracer's own ground (`src/terrain.ts`) asked at each pixel, in the chart's
worker. Edmunds by its biomes, its seas and rivers; Mann by its ice; contours close in. On Miller, the walls of water where they stand at the
scene's clock, the way they go, and at the foot the **next wave**: when, how high, from where, how far.

**On foot** (the Earth, the Moon, Mars, Miller, Mann, Edmunds): the same chart, the walker at its middle with the way they look, the streets named from level 15, the
way walked, the craft left. The minimap (`src/ui/foothud.ts`) draws it heading up; **M** opens it whole. A place clicked: **Walk there** — the goal,
on the compass, the place's card, the minimap and the chart, let go within 5 m of it —, **Stand there** — at once —, **Forget the goal**. The
Moon's and Mars's pictures are some 100 m a pixel: their walker's range starts at 8 km. TARS: `interface` with `walkTo`, `mapLat`, `mapLon`.
On the other worlds, the ground's own picture (`src/ui/local-ground-map.ts`).

**On the crew's console and under the drone**: the same chart (`src/crew/draw/basemap.ts`, [CREW.md](CREW.md); `src/ui/drone-map.ts`,
[VOL-DRONES](VOL-DRONES.md)). A wide map shows its airfields spread, the great ones first (`spreadFields`, `src/world/runwaydraw.ts`).
