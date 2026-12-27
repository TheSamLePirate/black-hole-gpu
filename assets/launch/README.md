# Launch Complex 39

The pad the Space Shuttle left from (39A, 39B), drawn for the game: `bun scripts/build-launch-pad.ts` writes these files from
`src/launch/layout.ts` (the figures) with the kit `scripts/launch/kit.ts` (steelwork, concrete, pipes, spheres — made for any pad). **No
model, texture or drawing of anyone's is in them.** The dimensions are NASA's published ones (public domain: the KSC fact sheets on Launch
Complex 39 and its transporters, the 1993 facilities appendix); the mound's plan and slopes, the flame trench's ends were read on the USGS
3DEP lidar, the propellant spheres' and the water tower's places on USGS photographs (public domain both).

| File | What |
|---|---|
| `lc39-base.bin` | the mound, the hardstand, the flame trench and its deflectors, the launcher's pedestals, the pad's piping |
| `lc39-field.bin` | the oxygen and hydrogen spheres and their lines, the water tower, the floodlights, the slidewires' landing |
| `lc39-mlp.bin` | the mobile launcher platform |
| `lc39-fss.bin` | the fixed service structure, its crane, its lightning mast and its wire |
| `lc39-rss.bin` | the rotating service structure |
| `lc39-oaa.bin`, `lc39-gox.bin`, `lc39-hood.bin`, `lc39-vent.bin`, `lc39-line.bin` | the crew's access arm, the oxygen vent's arm and hood, the hydrogen vent's arm and line |

# Launch Complex 36, pad B

Where SOHO left the Earth on 2 December 1995: `bun scripts/build-lc36.ts [part…]` writes `lc36-*.bin` from `src/soho/pad36.ts` with the same kit.
Dimensions: the Atlas Mission Planner's Guide, rev. 3 (DTIC ADA258845, public) fig. 5-8 to 5-13; looks: NASA's photographs of that launch (public
domain). The launch and service building and its bucket (`base`), the site (`field`), the umbilical tower (`tower`), its two arms (`boom`), its wind
damper (`damper`), the fairing's air duct (`duct`), the mobile service tower rolled back (`mst`). Made up plainly, no source showing them: the bucket's
inside, the cabinets, the stores' exact sizes, the light masts' places.

# LC-39: what has no figure

Drawn from photographs, with no figure behind them: the cabins, cabinets, cameras and railings, the stairs' runs, the crane, the
bracing's pattern. Format: « TRFC » (see `src/ship.ts` `loadTraffic`), gzip.
