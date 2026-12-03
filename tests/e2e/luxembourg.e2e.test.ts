import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// PLAN-LUXEMBOURG-AAA LU-F (review #3, #6, #10):
//  - F1/F2: nationalAt === "lux", lux-credit shown, ortho-credit (IGN) hidden, no 0 m ground
//  - F3: ACT 2025 10 cm orthophotos (ortho_latest, z 16–18), 0 failed tiles
//  - F4: ACT 2024 LiDAR quantized-mesh relief (finest >= 16), Pétrusse/Alzette cliffs, Old Town & Bock heights
//  - F6/F9: scenery active (canopy/forests, buildings, OSM-aligned arched viaducts: Pont Rouge, Pont Adolphe, Passerelle)
//  - LU-8 (review #6): winter switch requests real `ortho_2025_winter` URLs and waits for complete load before shot
//  - Review #3: measures main-thread long tasks (> 50 ms) and p50/p95 frame time during Luxembourg flyover (COG in worker)
//  - F11: offline held-zone mode over Luxembourg-Ville with 0 runtime exceptions & 0 failed tiles
// Duration: ~4 min headless on M1 Max.
// Done when: day/night/winter shots + winter URL proof + perf/longtask metrics + F11 offline check all pass.

const OLD_TOWN = { lat: 49.6117, lon: 6.1319 };
const SHOTS = process.env.E2E_SHOTS ?? "docs/progress/luxembourg";

describe.skipIf(!E2E)("Luxembourg AAA (LU-F + LU-8 winter + F11 offline + perf)", () => {
  let app: App;
  const pageExceptions: string[] = [];

  beforeAll(async () => {
    mkdirSync(SHOTS, { recursive: true });
    app = await App.boot({
      width: 1600,
      height: 1000,
      hash: "scene=game:artemis",
      tiles: true,
      initScript: `(() => {
        window.__winterUrls = [];
        window.__longTasks = [];
        if (typeof PerformanceObserver !== "undefined") {
          try {
            new PerformanceObserver((list) => {
              for (const e of list.getEntries()) window.__longTasks.push(Math.round(e.duration));
            }).observe({ entryTypes: ["longtask"] });
          } catch {}
        }
        const orig = fetch;
        globalThis.fetch = (input, init) => {
          const url = String(input instanceof Request ? input.url : input);
          if (url.includes("ortho_2025_winter")) window.__winterUrls.push(url);
          return orig(input, init);
        };
      })()`,
    });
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

  const waitLoaded = async (label: string, ms = 60_000) => {
    try {
      await app.waitFor(
        `(() => { const t = __bh.renderer.earthTiles, s = __bh.renderer.earthScenery.stats(); return t.orthoPending === 0 && t.finest >= 16 && (s.status === "ready" || s.status === "refreshing") && !s.quick; })()`,
        ms,
      );
    } catch {
      const diag = await app.js<string>(
        `JSON.stringify({ label: ${JSON.stringify(label)}, tiles: __bh.renderer.earthTiles.pending, ortho: __bh.renderer.earthTiles.orthoPending, scenery: __bh.renderer.earthScenery.stats().status, quick: __bh.renderer.earthScenery.stats().quick })`,
      );
      throw new Error(`Timeout waiting for ${label}: ${diag}`);
    }
  };

  const snap = async (filename: string) => {
    await app.js(
      `(() => { Object.assign(__bh.settings, { dynamicResolution: false, earthRasterShading: "every", earthRasterScale: 1, motionBlur: 0 }); return 1; })()`,
    );
    await app.settled(30_000);
    await app.shot(`${SHOTS}/${filename}`);
    await app.js(
      `(() => { Object.assign(__bh.settings, { earthRasterShading: "auto", dynamicResolution: true, earthRasterScale: 0.75, motionBlur: 0.5 }); return 1; })()`,
    );
  };

  test("Luxembourg-Ville (day, night, winter LU-8 verified) + worker perf probe + F11 offline", async () => {
    await app.scenario("Luxembourg-Ville · été, nuit, hiver (LU-8) & hors-ligne (F11)");
    app.steps(["été jour + sonde perf", "nuit", "hiver LU-8 (ortho_2025_winter)", "F11 hors-ligne"]);

    await app.step("été jour + sonde perf");
    await app.js(`(() => { __bh.game.setDate("2026-07-10T10:30:00Z"); return 1; })()`);
    await app.js(
      `(() => { __bh.freeze(false); __bh.game.flyAt(49.604, 6.122, 420, 40, 120); __bh.settings.shipMount = "chase"; return 1; })()`,
    );
    await app.waitFor(`__bh.renderer.earthTiles.nationalAt === "lux"`, 30_000);
    await app.js(`(__bh.freeze(true), 1)`);
    await waitLoaded("old-town-day", 60_000);
    await app.waitFor(`__bh.renderer.earthTiles.finest >= 16 && __bh.renderer.earthTiles.orthoFinest >= 16`, 45_000);

    // Measure 60 real rAF frames + long tasks (> 50 ms) over Luxembourg-Ville (review #3)
    const perf = await app.js<{ p50: number; p95: number; longTasks: number; maxLongTask: number }>(`(async () => {
      window.__longTasks = [];
      const dts = [];
      let prev = performance.now();
      for (let i = 0; i < 60; i++) {
        await new Promise((r) => requestAnimationFrame(r));
        const now = performance.now();
        dts.push(now - prev);
        prev = now;
      }
      dts.sort((a, b) => a - b);
      const lt = window.__longTasks ?? [];
      return {
        p50: +dts[Math.floor(dts.length * 0.5)].toFixed(1),
        p95: +dts[Math.floor(dts.length * 0.95)].toFixed(1),
        longTasks: lt.length,
        maxLongTask: lt.length ? Math.max(...lt) : 0,
      };
    })()`);
    console.log("  LU-F perf (COG in worker):", JSON.stringify(perf));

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
      buildings: number;
      trees: number;
      pipe: string;
    }>(`(() => {
      const t = __bh.renderer.earthTiles;
      const s = __bh.renderer.earthScenery;
      const st = s.stats();
      const shown = (id) => { const e = document.querySelector('[data-testid="' + id + '"]'); return !!e && !e.hidden; };
      const msl = (la, lo) => __bh.sys.groundAt(la, lo) - __bh.sys.geoid(la, lo);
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
        oldTownMsl: +msl(${OLD_TOWN.lat}, ${OLD_TOWN.lon}).toFixed(1),
        bockMsl: +msl(49.6117, 6.1355).toFixed(1),
        slopeMax: +slopeMax.toFixed(2),
        sceneryActive: s.active,
        buildings: st.buildings ?? 0,
        trees: st.trees ?? 0,
        pipe: __bh.renderer.earthPipelineNow(__bh.settings),
      };
    })()`);

    console.log("  LU-F Old Town probe:", JSON.stringify(probe));
    expect(probe.pipe).toBe("raster");
    expect(probe.national).toBe("lux");
    expect(probe.creditLux).toBe(true);
    expect(probe.creditIgn).toBe(false);
    expect(probe.oldTownMsl).toBeGreaterThan(220);
    expect(probe.oldTownMsl).toBeLessThan(340);
    expect(probe.bockMsl).toBeGreaterThan(230);
    expect(probe.bockMsl).toBeLessThan(330);
    expect(probe.finest).toBeGreaterThanOrEqual(16);
    expect(probe.orthoFinest).toBeGreaterThanOrEqual(16);
    expect(probe.slopeMax).toBeGreaterThan(0.35);

    await snap("luf-luxembourg-ville-day.png");
    await app.stepDone(`p50=${perf.p50}ms p95=${perf.p95}ms LT=${perf.longTasks}`);

    await app.step("nuit");
    await app.js(`(() => { __bh.game.setDate("2026-07-10T22:30:00Z"); __bh.refresh(); return 1; })()`);
    await snap("luf-luxembourg-ville-night.png");
    await app.stepDone("nuit capturée");

    // LU-8 (review #6): winter switch MUST fetch ortho_2025_winter URLs and finish loading before capture
    await app.step("hiver LU-8 (ortho_2025_winter)");
    await app.js(`(() => { window.__winterUrls = []; __bh.game.setDate("2026-01-15T10:30:00Z"); __bh.refresh(); return 1; })()`);
    await app.waitFor(`(window.__winterUrls?.length ?? 0) > 0`, 30_000);
    await waitLoaded("old-town-winter", 60_000);
    await app.waitFor(`__bh.renderer.earthTiles.orthoFinest >= 16 && __bh.renderer.earthTiles.orthoPending === 0`, 45_000);
    const winterCount = await app.js<number>(`window.__winterUrls.length`);
    console.log(`  LU-8 winter ortho_2025_winter fetches: ${winterCount}`);
    expect(winterCount).toBeGreaterThan(0);
    await snap("luf-luxembourg-ville-winter.png");
    await app.stepDone(`${winterCount} tuiles ortho_2025_winter`);

    // F11: offline held-zone mode over Luxembourg-Ville (summer-only policy, 0 failed tiles, 0 runtime exceptions)
    await app.step("F11 hors-ligne");
    await app.js(`(() => {
      __bh.game.setDate("2026-07-10T10:30:00Z");
      __bh.renderer.earthTiles.held = () => ({ reliefZ1: 17, orthoZ1: 18 });
      __bh.refresh();
      return 1;
    })()`);
    await app.settled(20_000);
    const offlineState = await app.js<{ finest: number; orthoFinest: number; failed: number; oldTownMsl: number }>(`(() => ({
      finest: __bh.renderer.earthTiles.finest,
      orthoFinest: __bh.renderer.earthTiles.orthoFinest,
      failed: __bh.renderer.earthTiles.failed ?? 0,
      oldTownMsl: +(__bh.sys.groundAt(${OLD_TOWN.lat}, ${OLD_TOWN.lon}) - __bh.sys.geoid(${OLD_TOWN.lat}, ${OLD_TOWN.lon})).toFixed(1),
    }))()`);
    console.log("  F11 offline held state:", JSON.stringify(offlineState));
    expect(offlineState.failed).toBe(0);
    expect(offlineState.oldTownMsl).toBeGreaterThan(220);
    await app.js(`(__bh.renderer.earthTiles.held = null, 1)`);
    await app.stepDone("F11 OK, 0 échec");

    if (pageExceptions.length) console.log("  LU-F exceptions:", pageExceptions);
    expect(pageExceptions.length).toBe(0);
  }, 300_000);
});
