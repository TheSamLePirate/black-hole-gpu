import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { gpuTimes, showView } from "./lib/bridge-views";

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
/** the 35 mm equivalent focal [mm] → a 4:3 frame's vertical field [°] (the 43.27 mm diagonal at 4:3: 25.96 mm high) */
const vfov = (f35: number) => (2 * Math.atan(25.96 / 2 / f35) * 180) / Math.PI;

const REFS = [
  {
    key: "a-corniche-sud",
    label: "A · Corniche → Grund et Alzette vers le sud (Chabe01, 2026-09-27)",
    fix: [49.6107, 6.134758333] as [number, number],
    gps: [49.6107, 6.134758333] as [number, number],
    gpsAltMsl: 280.4 as number | null,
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
    fix: [49.610283333, 6.135472222] as [number, number],
    gps: [49.61009, 6.134728] as [number, number],
    gpsAltMsl: 268 as number | null,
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
      const fov = vfov(r.f35);
      // (the place's data, the free camera about the GPS fix — aimed 300 m along the heading)
      const D = Math.PI / 180;
      const ahead: [number, number] = [
        r.gps[0] + (300 * Math.cos(r.heading * D)) / 111132,
        r.gps[1] + (300 * Math.sin(r.heading * D)) / (111320 * Math.cos(r.gps[0] * D)),
      ];
      await showView(app, { key: r.key, at: r.gps, aglM: 1.5, look: ahead, fov, holds: "(sc.buildings ?? 0) > 0", dataMs: 60_000 });
      // (the stand: the nearest free point to the fix whose ground is within 4 m of the GPS altitude; else — the photographer on a
      // terrace or a wall the relief does not hold (B: the fix's ground 243 m, the phone's altitude 262 m) — the eye at the GPS
      // altitude over the fix itself, when it is in the open air over the ground: said by `mode`)
      const stand = await app.js<{
        ok: boolean;
        mode: "ground" | "gps-altitude" | "none";
        at: [number, number];
        msl: number;
        eyeM: number;
        movedM: number;
        fixMsl: number;
        tried: number;
      }>(`(() => {
        const c = __bh.renderer.earthScenery.contact, D = Math.PI / 180, A = 6378137, F = 1 / 298.257223563, E2 = F * (2 - F);
        const cart = (lat, lon, h) => { const a = lat * D, b = lon * D, N = A / Math.sqrt(1 - E2 * Math.sin(a) ** 2);
          return [(N + h) * Math.cos(a) * Math.cos(b), (N + h) * Math.cos(a) * Math.sin(b), (N * (1 - E2) + h) * Math.sin(a)]; };
        const msl = (lat, lon) => __bh.sys.groundAt(lat, lon) - __bh.sys.geoid(lat, lon);
        const free = (lat, lon) => !!c && !c.at(cart(lat, lon, __bh.sys.groundAt(lat, lon) + 0.05), 0.3, 1.7, 0.25).blocked;
        const g = ${JSON.stringify(r.gps)}, want = ${r.gpsAltMsl ?? "msl(g[0], g[1])"};
        let tried = 0;
        for (let ring = 0; ring <= ${r.reachM}; ring++) {
          const n = Math.max(1, Math.round(2 * Math.PI * ring));
          let best = null;
          for (let k = 0; k < n; k++) {
            const a = (k / n) * 2 * Math.PI, lat = g[0] + (ring * Math.cos(a)) / 111132, lon = g[1] + (ring * Math.sin(a)) / (111320 * Math.cos(g[0] * D));
            const h = msl(lat, lon); tried++;
            if (Math.abs(h - want) <= ${r.altTolM} && free(lat, lon) && (!best || Math.abs(h - want) < Math.abs(best[2] - want))) best = [lat, lon, h];
          }
          if (best) return { ok: true, mode: "ground", at: [+best[0].toFixed(7), +best[1].toFixed(7)], msl: +best[2].toFixed(1),
            eyeM: +(__bh.sys.groundAt(best[0], best[1]) + 1.5).toFixed(1), movedM: ring, fixMsl: +msl(g[0], g[1]).toFixed(1), tried };
        }
        const eye = want + __bh.sys.geoid(g[0], g[1]), ground = __bh.sys.groundAt(g[0], g[1]);
        const open = eye > ground + 1.5 && !!c && !c.at(cart(g[0], g[1], eye - 1.6), 0.3, 1.7, 0.25).blocked;
        return { ok: open, mode: open ? "gps-altitude" : "none", at: g, msl: +msl(g[0], g[1]).toFixed(1), eyeM: +eye.toFixed(1), movedM: 0,
          fixMsl: +msl(g[0], g[1]).toFixed(1), tried };
      })()`);
      console.log(`  ${r.key} stand:`, JSON.stringify(stand));
      if (!stand.ok)
        throw new Error(
          `${r.key}: no stand — none free within 15 m at the GPS altitude ± 4 m, nor the open air at the GPS altitude over the fix — ${JSON.stringify(stand)}`,
        );
      // (the photograph's camera: its stand, a 1.5 m eye, its heading, the estimated pitch, its field; its time)
      const pose = await app.js<{ why: string | null; altM: number }>(`(() => {
        __bh.game.setDate(${JSON.stringify(r.utc)});
        const at = ${JSON.stringify(stand.at)}, altM = ${stand.eyeM};
        const why = __bh.viewAt(at[0], at[1], { altM, heading: ${r.heading}, pitch: ${r.pitch}, fov: ${fov} });
        const vc = __bh.camera.viewController();
        if (!why) { vc.s.fov = ${fov}; vc.fovTarget = null; }
        Object.assign(__bh.settings, { dynamicResolution: false, earthRasterShading: "every", earthRasterScale: 1 });
        __bh.refresh(); __bh.touch();
        return { why, altM: +altM.toFixed(1) };
      })()`);
      if (pose.why) throw new Error(`${r.key}: the view refused — ${pose.why}`);
      await app.waitOptional(
        `(() => { const s = __bh.renderer.earthScenery.stats(); return (s.status === "ready" || s.status === "refreshing") && !s.quick && (__bh.renderer.earthScenery.stats().streetMissing ?? 0) === 0; })()`,
        45_000,
      );
      // (the relief, the surface pages, the scenery and the near mesh cells all in — the frozen world touched each frame —, 60 s at most)
      const settledIn = await app.js<{ ok: boolean; s: number; why: string }>(`(async () => {
        const R = __bh.renderer, frame = () => new Promise((q) => requestAnimationFrame(q)), t0 = performance.now();
        let why = "";
        while (performance.now() - t0 < 60000) {
          const nc = R.nearCells?.();
          why = JSON.stringify({ earthSettled: R.earthSettled, tiles: R.earthTiles.pending, nearMissing: nc?.missing ?? null });
          if (R.earthSettled && R.earthTiles.pending === 0 && (nc?.missing ?? 0) === 0) return { ok: true, s: Math.round((performance.now() - t0) / 1000), why };
          __bh.touch(); await frame();
        }
        return { ok: false, s: 60, why };
      })()`);
      console.log(`  ${r.key} settled:`, JSON.stringify(settledIn));
      await app.settled(60_000);
      const probe = await app.js<{ nat: string | null; buildings: number; fov: number }>(`(() => {
        const s = __bh.renderer.earthScenery.stats();
        return { nat: __bh.renderer.earthTiles.nationalAt, buildings: s.buildings ?? 0, fov: +__bh.camera.viewController().s.fov.toFixed(1) };
      })()`);
      const gpu = await gpuTimes(app);
      await app.shot(`${OUT}/${r.key}.png`);
      console.log(
        `  ${r.key}:`,
        JSON.stringify({ ...probe, eyeM: pose.altM, heading: r.heading, pitch: r.pitch, fovAsked: +fov.toFixed(1), gpu }),
      );
      await app.stepDone(
        `${stand.mode === "ground" ? `point à ${stand.movedM} m du GPS` : "œil à l'altitude GPS"} · ${probe.buildings} bâtiments · champ ${probe.fov}°`,
      );
      expect(settledIn.ok).toBe(true);
      expect(probe.nat).toBe("lux");
      expect(probe.buildings).toBeGreaterThan(0);
      expect(Math.abs(probe.fov - fov)).toBeLessThan(1);
      expect(exceptions).toEqual([]);
    }, 400_000);
  }
});
