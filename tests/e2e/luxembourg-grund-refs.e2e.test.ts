import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { type PhotoRef, remakePhoto } from "./lib/photo-refs";

// The Grund of Luxembourg against geotagged reference photographs (Wikimedia Commons, docs/progress/luxembourg/refs/CREDITS.md): each
// photograph's camera remade in the game — its GPS place (WGS84) and altitude (over the sea), its true compass heading, its lens (the
// EXIF 35 mm equivalent → the vertical field of a 4:3 frame), its UTC time (the sun) — on a 4:3 page, the raster pipeline, the
// national pack served by this machine's server (LUX_DATA_DIR). The pitch is not in the EXIF: estimated from each photograph's horizon
// (said so). Steps, for each photograph: 1. the place's data (lib/bridge-views.ts showView) · 2. the stand — the nearest point to the
// GPS fix (rings of 1 m out to 15 m) whose ground is within 4 m of the GPS altitude — else the eye at the GPS altitude over the fix in the open air (a terrace the relief lacks) — where a person stands free of the drawn
// buildings (the walker's capsule, the lux mesh cells included) · 3. the camera set there (1.5 m eye, heading, pitch, field) at the
// photograph's time, settled · 4. asserted: nationalAt lux, buildings drawn, the stand found within 15 m · 5. the shot, beside the
// photograph in the report.
// Duration: ~3 min headless on M1 Max (the Earth data on disk).
// Done when: both photographs' views are shot from their stands at their times, their figures logged, no page error.

const OUT = process.env.E2E_SHOTS ?? "remote-results/luxembourg-grund-refs";

const REFS: PhotoRef[] = [
  {
    key: "a-corniche-sud",
    label: "A · Corniche → Grund et Alzette vers le sud (Chabe01, 2026-09-27)",
    fix: [49.6107, 6.134758333],
    gps: [49.6107, 6.134758333],
    gpsAltMsl: 280.4,
    altTolM: 4,
    reachM: 15,
    heading: 173.23,
    f35: 24,
    utc: "2026-09-27T09:01:05Z",
    pitch: -17,
  },
  {
    key: "b-bock-saint-jean",
    label: "B · Corniche → Saint-Jean du Grund et le Bock (BiiJii, 2020-11-20)",
    // (its EXIF fix, 49.610283 N 6.135472 E at 262 m, is wrong: there the ground is 243 m, by the church, and the view faces a long
    // building — the first run, 3 Dec 2026. Placed again by resection: the spire's bearing (≈ 77.5°: 4.7° right of the 72.85° heading
    // through the 29 mm lens) and the nave's apparent length (≈ 30 m over ≈ 18°: ≈ 95 m) put the camera ≈ 95 m WSW of the church, on
    // the Corniche — where two other Commons photographs titled « view to the Saint-Jean church » have their GPS (RG72, 2015:
    // 49.61009 N 6.134728 E) — but its ground is 254 m, at the foot of the walk's wall, against a house (the second run): the walk is a
    // wall top and a fix a few metres east falls under it. The eye's height read from the photograph — the nave's ridge well under
    // the horizon, the spire's tip just over it — is ≈ 270 m over the sea (the phone said 262 m): the stand searched within 30 m of
    // that point, its ground 268 ± 6 m. `fix` keeps the EXIF's.)
    fix: [49.610283333, 6.135472222],
    gps: [49.61009, 6.134728],
    gpsAltMsl: 268,
    altTolM: 6,
    reachM: 30,
    heading: 72.85,
    f35: 29,
    utc: "2020-11-20T09:28:24Z",
    pitch: -14,
  },
];

describe.skipIf(!E2E)("the Grund of Luxembourg against geotagged photographs", () => {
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
