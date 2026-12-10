# Drone test data (docs/PLAN-DRONE-AAA.md)

**Synthetic only** — this repository is public: no real flight, place of life or photo enters it.

- `concorde.kmz` — a kerr-drone v1 package written by the workshop (`drone-black-hole`, `bun tools/package/synth.ts`, commit
  `e207479`): a made-up 125 s flight at Place de la Concorde, Paris, 21 June 2026 18:00 UTC, 10 Hz — take-off 60 m west of the
  obelisk, an orbit of 60 m at 40 m in 60 s, **a gap 75–80 s on purpose**, a 250 m leg north at 40 → 60 m with the camera
  straight down, a descent. Heights over the WGS84 ellipsoid (IGN LiDAR HD ground + EGM2008, the game's convention).
