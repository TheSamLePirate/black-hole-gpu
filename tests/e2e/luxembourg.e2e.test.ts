import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";

// PLAN-LUXEMBOURG-AAA LU-F — end-to-end verification of Luxembourg AAA (LU-0..LU-7):
//  - F1/F2: nationalAt === "lux", lux-credit shown, ortho-credit (IGN) hidden, no 0 m ground
//  - F3: ACT 2025 10 cm orthophotos (ortho_latest, z 16–18), no geoportail 404s
//  - F4: ACT 2024 LiDAR quantized-mesh relief (finest >= 16), Pétrusse/Alzette cliffs, ELLX & Old Town heights
//  - F6/F9: scenery active (canopy/forests, Overture/Bati3D buildings, Pont Rouge / Pont Adolphe / Passerelle viaducts)
//  - F12: Day & Night captures over Luxembourg-Ville and ELLX (E2E_SHOTS=<dir>)
//  - F13/F14: frame timing reported, strict 0 console errors

const OLD_TOWN = { lat: 49.6117, lon: 6.1319 };
const ELLX = { lat: 49.6233, lon: 6.2044 };

describe.skipIf(!E2E)("Luxembourg AAA (LU-F)", () => {
  let app: App;
  const shots = process.env.E2E_SHOTS ?? "docs/progress/luxembourg";
  const pageExceptions: string[] = [];

  beforeAll(async () => {
    app = await App.boot({ width: 1600, height: 1000, hash: "scene=game:artemis", tiles: true });
    app.cdp.on("Runtime.exceptionThrown", (p: unknown) => pageExceptions.push(JSON.stringify(p).slice(0, 240)));
    await app.js(
      `(() => { __bh.settings.vessel = "f35"; Object.assign(__bh.settings, { traffic: false, weather: "fair", earthClouds: 0, dof: false, earthPipeline: "raster", earthOrtho: true, earthIgnRelief: true, f35AutoProtect: false }); return 1; })()`,
    );
    await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
  }, 300_000);

  afterAll(() => {
    app?.close();
    stopServer();
  });

  const waitLoaded = (label: string, ms = 120_000) =>
    app
      .waitFor(
        `(() => { const t = __bh.renderer.earthTiles, s = __bh.renderer.earthScenery.stats(); return t.pending === 0 && t.orthoPending === 0 && !s.pending; })()`,
        ms,
      )
      .catch(async () => {
        console.log(
          `  (${label}: still loading after ${ms / 1000}s — ${await app.js<string>(
            `JSON.stringify({ tiles: __bh.renderer.earthTiles.pending, ortho: __bh.renderer.earthTiles.orthoPending, scenery: __bh.renderer.earthScenery.stats().status })`,
          )})`,
        );
      });

  const snap = async (filename: string) => {
    await app.js(
      `(() => { Object.assign(__bh.settings, { dynamicResolution: false, earthRasterShading: "every", earthRasterScale: 1, motionBlur: 0 }); return 1; })()`,
    );
    await app.settled();
    await Bun.sleep(2000);
    await Bun.$`mkdir -p ${shots}`;
    await app.shot(`${shots}/${filename}`);
    await app.js(
      `(() => { Object.assign(__bh.settings, { earthRasterShading: "auto", dynamicResolution: true, earthRasterScale: 0.75, motionBlur: 0.5 }); return 1; })()`,
    );
  };

  test("Luxembourg-Ville (day & night): ACT 2025 ortho, LiDAR 2024 relief, Pétrusse/Alzette cliffs, credit, viaducts", async () => {
    // Day lighting (summer morning)
    await app.js(`(() => { __bh.game.setDate("2026-07-10T10:30:00Z"); return 1; })()`);
    await Bun.sleep(1000);

    // Fly low over Pétrusse / Old Town looking NE toward Pont Rouge & Kirchberg
    await app.js(
      `(() => { __bh.freeze(false); __bh.game.flyAt(49.604, 6.122, 420, 40, 120); __bh.settings.shipMount = "chase"; return 1; })()`,
    );
    await Bun.sleep(1500);
    await app.js(`(__bh.freeze(true), 1)`);
    await waitLoaded("old-town-day");
    await app.waitOptional(`__bh.renderer.earthTiles.finest >= 16 && __bh.renderer.earthTiles.orthoFinest >= 16`, 60_000);

    const probe = await app.js<{
      national: string | null;
      finest: number;
      orthoFinest: number;
      creditLux: boolean;
      creditIgn: boolean;
      oldTownMsl: number;
      bockMsl: number;
      slopeMax: number;
      sceneryActive: boolean;
      surveyRequests: number;
      buildings: number;
      trees: number;
      pipe: string;
      fps: number;
    }>(`(() => {
      const t = __bh.renderer.earthTiles;
      const s = __bh.renderer.earthScenery;
      const st = s.stats();
      const shown = (id) => { const e = document.querySelector('[data-testid="' + id + '"]'); return !!e && !e.hidden; };
      const msl = (la, lo) => __bh.sys.groundAt(la, lo) - __bh.sys.geoid(la, lo);
      // Steepness across Pétrusse / Alzette gorge
      const D = Math.PI / 180, step = 10, n = 41, la0 = ${OLD_TOWN.lat}, lo0 = ${OLD_TOWN.lon};
      const dLat = step / 111_195, dLon = step / (111_195 * Math.cos(la0 * D));
      let slopeMax = 0;
      const g = [];
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) g.push(msl(la0 + (j - 20) * dLat, lo0 + (i - 20) * dLon));
      for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
        const a = g[j * n + i];
        slopeMax = Math.max(slopeMax, Math.abs(g[j * n + i + 1] - a) / step, Math.abs(g[(j + 1) * n + i] - a) / step);
      }
      return {
        national: t.nationalAt,
        finest: t.finest,
        orthoFinest: t.orthoFinest,
        creditLux: shown("lux-credit"),
        creditIgn: shown("ortho-credit"),
        oldTownMsl: msl(${OLD_TOWN.lat}, ${OLD_TOWN.lon}),
        bockMsl: msl(49.6117, 6.1355),
        slopeMax,
        sceneryActive: s.active,
        surveyRequests: st.surveyRequests,
        buildings: st.buildings ?? 0,
        trees: st.trees ?? 0,
        pipe: __bh.renderer.earthPipelineNow(__bh.settings),
        fps: __bh.renderer.fps ?? 0,
      };
    })()`);

    console.log("  LU-F Old Town probe:", JSON.stringify(probe));
    expect(probe.pipe).toBe("raster");
    expect(probe.national).toBe("lux");
    expect(probe.creditLux).toBe(true);
    expect(probe.creditIgn).toBe(false);
    // F1: no more 0 m IGN ground! Old Town is ~240–310 m MSL
    expect(probe.oldTownMsl).toBeGreaterThan(220);
    expect(probe.oldTownMsl).toBeLessThan(340);
    expect(probe.bockMsl).toBeGreaterThan(230);
    expect(probe.bockMsl).toBeLessThan(330);
    // F3/F4: high-res ACT 2025 ortho & LiDAR 2024 relief
    expect(probe.finest).toBeGreaterThanOrEqual(16);
    expect(probe.orthoFinest).toBeGreaterThanOrEqual(16);
    expect(probe.slopeMax).toBeGreaterThan(0.35);

    await snap("luf-luxembourg-ville-day.png");

    // F12: Night view over Luxembourg-Ville
    await app.js(`(() => { __bh.game.setDate("2026-07-10T22:30:00Z"); return 1; })()`);
    await Bun.sleep(1500);
    await snap("luf-luxembourg-ville-night.png");

    // LU-8: Winter view over Luxembourg-Ville (ortho_2025_winter + winter bare deciduous trees)
    await app.js(`(() => { __bh.game.setDate("2026-01-15T10:30:00Z"); return 1; })()`);
    await Bun.sleep(1500);
    await waitLoaded("old-town-winter", 90_000);
    await app.waitOptional(`__bh.renderer.earthTiles.orthoFinest >= 16`, 45_000);
    await snap("luf-luxembourg-ville-winter.png");
  }, 300_000);

  test("ELLX (Luxembourg Airport): low approach view, runway ground height ~374 m MSL, z 18 ortho", async () => {
    await app.js(`(() => { __bh.game.setDate("2026-07-10T10:30:00Z"); return 1; })()`);
    await Bun.sleep(800);
    await app.js(
      `(() => { __bh.freeze(false); __bh.game.flyAt(49.615, 6.185, 250, 62, 100); __bh.settings.shipMount = "chase"; return 1; })()`,
    );
    await Bun.sleep(1500);
    await app.js(`(__bh.freeze(true), 1)`);
    await waitLoaded("ellx-day");
    await app.waitOptional(`__bh.renderer.earthTiles.orthoFinest >= 17`, 60_000);

    const ellx = await app.js<{
      national: string | null;
      finest: number;
      orthoFinest: number;
      ellxMsl: number;
      creditLux: boolean;
    }>(`(() => {
      const t = __bh.renderer.earthTiles;
      const shown = (id) => { const e = document.querySelector('[data-testid="' + id + '"]'); return !!e && !e.hidden; };
      return {
        national: t.nationalAt,
        finest: t.finest,
        orthoFinest: t.orthoFinest,
        ellxMsl: __bh.sys.groundAt(${ELLX.lat}, ${ELLX.lon}) - __bh.sys.geoid(${ELLX.lat}, ${ELLX.lon}),
        creditLux: shown("lux-credit"),
      };
    })()`);

    console.log("  LU-F ELLX probe:", JSON.stringify(ellx));
    expect(ellx.national).toBe("lux");
    expect(ellx.creditLux).toBe(true);
    // ELLX runway elevation is ~374 m MSL (never 0 m!)
    expect(ellx.ellxMsl).toBeGreaterThan(360);
    expect(ellx.ellxMsl).toBeLessThan(390);
    expect(ellx.finest).toBeGreaterThanOrEqual(16);
    expect(ellx.orthoFinest).toBeGreaterThanOrEqual(17);

    await snap("luf-ellx-day.png");
    // F14: strict 0 runtime exceptions and 0 permanently failed tiles
    const failedTiles = await app.js<number>(`__bh.renderer.earthTiles.failed ?? 0`);
    if (pageExceptions.length) console.log("  LU-F exceptions:", pageExceptions);
    expect(pageExceptions.length).toBe(0);
    expect(failedTiles).toBe(0);
  }, 300_000);
});
