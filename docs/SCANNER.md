# The scanner

*[Version française](SCANNER.fr.md)* — *up to date on 2026-12-18*

Every craft carries a scanner: the F-35B/C, the A320, the Ranger, the Lander, the Endurance and the drone, and it works on foot too.
A wave leaves the craft and sweeps over the view. The scanner shows what the ship knows of the world: its grid, what it has rebuilt of
the Earth and what it still waits for, the relief, the objects, and the physics of space. It reads the world but never flies:
it changes nothing of the flight.

## 1. The gestures

| Gesture | Effect |
|---|---|
| ⇧@ tap (⇧< > on a PC keyboard) | **A wave** in the current mode. It leaves the craft, reveals the view, then fades in about 4 s. If the held scan is on, the tap turns it off with its fading effect |
| ⇧@ two quick taps (< 350 ms) | **The held scan**: the mode stays over the view, at low strength, until the next tap |
| ⇧@ held (> 300 ms) | **The modes' wheel** (structure, loading, relief, identification, space, and "held"). Releasing it sends a wave in the mode chosen |
| ⌫ Backspace | Cuts every automatism, and the held scan with them |
| Gamepad / HOTAS | The bindable action `scanner` (Settings › Controls) |

@ alone stays the F-35's flares.

## 2. The five modes

Each mode has its colour, its wave sound (pitched by mode) and its strip. The strip is the line at the top of the view: the mode, the
legend, then the facts.

### Structure: the world's grid
- The graticule on the body's figure (WGS84 for the Earth), the coasts and borders, the ground's true mesh, and the outlines of
  buildings, bridges and trees.
- **The aimed point ⌖**: a reticle on the ground at the centre of the view, or on the first ground below it. It gives:
  - its latitude and longitude;
  - its distance and height;
  - the level of its tiles (« relief z13 · imagery z17 »). ↓ means a coarser tile stands in; … means a tile is still on its way.

### Loading: what the ship has rebuilt
- Each relief and imagery tile of the Earth is coloured by its state: **drawn** (green), **stand-in** (yellow: a coarser tile in its
  place), **waiting**, **on its way**, **in error** (e.g. the IGN's 404s at sea). A tile that has just arrived shines for 1.5 s.
- The strip counts the tiles of each state. Its facts give:
  - the buildings' cells (resident/wanted) and the forest (its trees, ready or loading);
  - the data's sources (IGN, swisstopo, ACT, USGS, Mapterhorn, or Terrarium/SRTM);
  - the rate in tiles per second, and the time left (« all in » when nothing is missing).

### Relief: topography
- Heights over the sea (EGM2008 geoid) in hypsometric tints under a cartographer's hillshade.
- Contours with a step that follows the altitude, the index contours brighter.
- Slopes over 15° hatched, and the ground above the craft in red, the way a TAWS shows it.
- **Landing ground**: green crosses on firm, open, bare ground within 3 km with a slope under 2.5°. Water, buildings and objects are
  left out.
- **Summits ▲**: local high points of the view, labelled with their height (up to 6). The strip gives the ground under the craft and
  the craft's height.

### Identification: what is there
- The raster's classes in colour: buildings, bridges, pylons, turbines, walls/fences/hedges (periwinkle) and pools (aqua) — told
  from the turbines by the visibility's leaf, as `surface-id.ts` does (PLAN-CLOTURES-PISCINES-AAA, 19 Dec 2026) —, trees, water.
- Up to a dozen labels, with distance in your units, set as the fronts pass:
  - traffic, ships and map objects;
  - **buildings ↕** with their height over the ground around them.
  - **lighthouses** (PHARE) within 40 km whose lantern stands over your horizon, with their light as the lists of lights write it
    (« Phare du Créac'h · Fl(2) W 10s 32M »), by day as by night.
- The F-35 radar's tracks: the **locked** track is tagged in red, the **designated** one in amber, and these come first.

### Space: the physics
- The orbit flown about the nearest body (the HUD's conic), the prograde, and the sphere of influence.
- About a planet, **the field's lines**: chevrons falling inward, and dashed equipotentials at 1.5, 2 and 3 radii.
- About the black hole:
  - the shadow, the ISCO, and the 10 M and 20 M rings, aberrated;
  - **the ergosphere** (dashed magenta) and **the horizon**;
  - **the light's paths**: the sky's grid bent by the lens.
- Each trace has a dark edge so it stays readable over the disc.
- The strip's facts give the orbit's figures as the HUD reckons them: the speed about the body, the periapsis and apoapsis heights
  (none when unbound), and near the hole the proper time's rate dτ/dt.

## 3. Settings (Settings › Scanner)

| Setting | Default | |
|---|---|---|
| Mode | structure | The mode of the next waves (also chosen with the wheel) |
| Strength | 0.8 | 0.2 … 1, the scanner's weight over the image |
| Labels | on | The labels and the strip |
| Sound | on | The wave and the held scan's hum |

## 4. TARS and automation

- Ask TARS: « scan the relief », « hold the loading scan », « what does the scanner see? ». Its tool `scanner` takes `pulse`,
  `hold_on`, `hold_off`, `mode`, `stop` and `status`.
- `__bh.scanner` does the same: `pulse(mode?)`, `hold(on, mode?)`, `mode(m)`, `stop()`, `state()`. `state()` returns:
  - the aim;
  - the summits and buildings seen;
  - the strip's facts.

  See [BH-API](BH-API.md).

## 5. What it is, and its limits

The scanner draws over the finished image after the light is measured, so it never changes the exposure. The craft is never covered.
Switched off, it costs nothing. Its cost while on was measured at J0 on 18 Dec. 2026:
- the pass itself: 0.3–0.4 ms on an M1 Max and 0.7–0.9 ms on a Mac mini M1;
- the structure mode also redraws the ground's mesh, which costs more (up to ≈ 4.7 ms on the mini).

Limits, said plainly:
- Its labels and summits come from a 48 × 27 grid of the view, read a few times a second. A summit's height is the sampled point's,
  within one grid cell of the true top.
- The landing ground is a reading of the slope and of what covers the ground. It is not a certified landing area.
- The ergosphere and the horizon about the hole are a schematic drawn without the lens. The bent grid follows the weak-field
  deflection to second order. It is faithful far from the hole and only indicative near the shadow.
- Near the ground the scanner relies on the raster (the traced mode is not used there).

Code reference: [PLAN-SCANNER-AAA](PLAN-SCANNER-AAA.md), [GRAPHICS-PIPELINE](GRAPHICS-PIPELINE.md) E21.
