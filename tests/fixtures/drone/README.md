# Drone test data (docs/PLAN-DRONE-AAA.md)

**Synthetic only** — this repository is public: no real flight, place of life or photo enters it.

- `concorde.kmz` — a kerr-drone v1 package written by the workshop (`drone-black-hole`, `bun tools/package/synth.ts`, commit
  `e207479`): a made-up 125 s flight at Place de la Concorde, Paris, 21 June 2026 18:00 UTC, 10 Hz — take-off 60 m west of the
  obelisk, an orbit of 60 m at 40 m in 60 s, **a gap 75–80 s on purpose**, a 250 m leg north at 40 → 60 m with the camera
  straight down, a descent. Heights over the WGS84 ellipsoid (IGN LiDAR HD ground + EGM2008, the game's convention).
- `eiffel.kmz` — the same at the Eiffel Tower (`synth.ts eiffel`, commit `9a5da39`): 170 s, an orbit of 220 m at 130 m, a gap
  120–125 s, three photos posed as the gimbal (test cards 640 × 480: e1 south and e2 north looking at the tower, e3 straight down).
- `eiffel-scan.kmz` — a synthetic scan (`bun tools/package/scan.ts`, commit `cd36d4a`, PLAN-DRONE-AAA T4/D4): the IGN BD TOPO's
  building BATIMENT0000000241925404 (avenue de La Bourdonnais side of the Champ-de-Mars; footprint and 20.4 m height, public data)
  rebuilt as a scanned mesh — walls, a flat roof, four chimneys, every vertex nudged 4 cm —, three levels (56 304, 3 853, 25
  triangles; errors 0, 0.04, 1.5 m), one KTX2 picture 2048² (UASTC, sRGB, mips: a facade, a zinc roof, an orange cross on the roof's
  middle), its footprint, a KML Model. Its origin on the IGN LiDAR HD ground + EGM2008.
