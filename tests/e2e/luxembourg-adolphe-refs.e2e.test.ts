import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { type PhotoRef, remakePhoto } from "./lib/photo-refs";

// The Pont Adolphe (Luxembourg) against geotagged reference photographs (Wikimedia Commons, docs/progress/luxembourg/refs/CREDITS.md),
// as luxembourg-grund-refs.e2e: each photograph's camera remade by lib/photo-refs.ts — its GPS place and altitude, its true compass
// heading, its lens (EXIF 35 mm equivalent, its crop) → the 4:3 page's field, its UTC time — the raster pipeline, the national pack
// served by this machine's server (LUX_DATA_DIR). The pitch is estimated from each photograph's horizon (said in each reference).
// Steps, for each photograph: 1. the place's data · 2. the stand (the nearest free point to the GPS fix at its GPS altitude) · 3. the
// camera at the photograph's time, everything in (60 s at most) · 4. asserted: settled, nationalAt lux, buildings drawn, the field
// within 1° · 5. the shot, beside the photograph in the report.
// Duration: ~3 min headless on M1 Max (the Earth data on disk).
// Done when: both photographs' views are shot from their stands at their times, their figures logged, no page error.

const OUT = process.env.E2E_SHOTS ?? "remote-results/luxembourg-adolphe-refs";

const REFS: PhotoRef[] = [
  {
    key: "c-adolphe-petrusse",
    label: "C · Parc de la Pétrusse → pont Adolphe et Spuerkeess (CAPTAIN RAJU, 2019-09-04)",
    // (iPhone 6s Plus, 29 mm eq., 4:3, uncropped; GPS 49.608697 N 6.125542 E, 282.2 m; heading 98.3° true; 16:50:55 UTC. Pitch: the
    // deck's top 8° over the frame's centre, the deck ≈ 2° over the eye (≈ 5 m higher at ≈ 130 m) → ≈ −6°.)
    fix: [49.608697, 6.125542],
    gps: [49.608697, 6.125542],
    gpsAltMsl: 282.2,
    altTolM: 5,
    reachM: 15,
    heading: 98.27,
    f35: 29,
    utc: "2019-09-04T16:50:55Z",
    pitch: -6,
  },
  {
    key: "d-adolphe-grand-angle",
    label: "D · Parc de la Pétrusse → pont Adolphe, grand-angle (Yuliia Koval, 2026-09-17)",
    // (iPhone 16 Pro Max, 14 mm eq. — the 0.5× lens —, published 3650 × 2451: cropped, assumed from its 4032-wide frame (0.905 of
    // the width kept — an estimate); GPS 49.608789 N 6.125589 E, 286.6 m; heading 115.2° true; 14:28:56 UTC. Pitch: the deck's
    // line 12° under the frame's centre, ≈ 2° over the eye → ≈ +13°, aimed up at the sky.)
    fix: [49.608789, 6.125589],
    gps: [49.608789, 6.125589],
    gpsAltMsl: 286.6,
    altTolM: 5,
    reachM: 15,
    heading: 115.18,
    f35: 14,
    widthKept: 0.905,
    utc: "2026-09-17T14:28:56Z",
    pitch: 13,
  },
];

describe.skipIf(!E2E)("the Pont Adolphe against geotagged photographs", () => {
  let app: App;
  const exceptions: string[] = [];

  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: 1600, height: 1200, hash: `scene=${encodeURIComponent("Earth: the Blue Marble")}`, tiles: true });
    app.cdp.on("Runtime.exceptionThrown", (p, sid) => {
      if (!sid) exceptions.push(JSON.stringify(p).slice(0, 240));
    });
    await app.js(`(() => { Object.assign(__bh.settings, { earthPipeline: "raster", traffic: false }); return 1; })()`);
    app.steps(REFS.map((r) => r.label));
  }, 120_000);

  afterAll(() => {
    app?.close();
    stopServer();
  });

  for (const r of REFS) {
    test(r.label, async () => {
      await app.scenario(`Luxembourg · photo de référence ${r.label}`);
      await app.step(r.label);
      const v = await remakePhoto(app, r, OUT);
      await app.stepDone(
        `${v.stand.mode === "ground" ? `point à ${v.stand.movedM} m du GPS` : "œil à l'altitude GPS"} · ${v.probe.buildings} bâtiments · champ ${v.probe.fov}°`,
      );
      expect(v.settled.ok).toBe(true);
      expect(v.probe.nat).toBe("lux");
      expect(v.probe.buildings).toBeGreaterThan(0);
      expect(Math.abs(v.probe.fov - v.fov)).toBeLessThan(1);
      expect(exceptions).toEqual([]);
    }, 400_000);
  }
});
