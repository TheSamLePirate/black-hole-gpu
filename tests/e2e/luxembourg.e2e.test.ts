import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { readPng } from "./lib/png";

// PLAN-LUXEMBOURG-AAA LU-F (counter-review blockers #3/#4 + points #5/#6/#7):
//  - F1/F2: nationalAt === "lux", lux-credit shown, ortho-credit (IGN) hidden, no 0 m ground
//  - F3: ACT 2025 10 cm orthophotos (ortho_latest, z 16–18), 0 failed tiles
//  - F4: ACT 2024 LiDAR quantized-mesh relief (finest >= 16), Pétrusse/Alzette cliffs, Old Town & Bock heights
//  - F6/F9: scenery active (canopy/forests, buildings with IFD 0 MNS slope50 roofs, OSM-aligned arched viaducts)
//  - Point #5: long-task probe positive witness (injected 100 ms busy-wait detected) + live flyover long tasks & p50/p95
//  - Point #6 (LU-8): exact same frozen forest view in summer vs winter — waits for ortho_2025_winter publication and asserts
//    measurable pixel colour shift (lower green excess in winter vs summer)
//  - Blocker #4 (F11): real small Luxembourg-Ville zone download, LRU cleared, CDP Network offline (page + SW), page reload,
//    asserts x-kerr-zone responses > 0, 0 failed tiles, real LiDAR ground, 0 exceptions
// Duration: ~5 min headless on M1 Max.
// Done when: day/night/Old Town/summer+winter forest + real offline zone shots & all witnesses pass.

const OLD_TOWN = { lat: 49.6117, lon: 6.1319 };
const FOREST = { lat: 49.644, lon: 6.192 }; // Grünewald deciduous forest
const LUX_ZONE = { name: "Luxembourg-Ville (e2e)", lat: OLD_TOWN.lat, lon: OLD_TOWN.lon, radiusKm: 0.4, profile: "valley" };
const SHOTS = process.env.E2E_SHOTS ?? "docs/progress/luxembourg";

function meanRgbRegion(pngPath: string, x0Frac = 0.2, x1Frac = 0.8, y0Frac = 0.45, y1Frac = 0.85) {
  const { width, height, channels, data } = readPng(readFileSync(pngPath));
  const x0 = Math.floor(width * x0Frac);
  const x1 = Math.floor(width * x1Frac);
  const y0 = Math.floor(height * y0Frac);
  const y1 = Math.floor(height * y1Frac);
  let r = 0,
    g = 0,
    b = 0,
    n = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = (y * width + x) * channels;
      r += data[i]!;
      g += data[i + 1]!;
      b += data[i + 2]!;
      n++;
    }
  }
  const mr = r / n;
  const mg = g / n;
  const mb = b / n;
  return {
    r: +mr.toFixed(1),
    g: +mg.toFixed(1),
    b: +mb.toFixed(1),
    greenExcess: +(mg - 0.5 * (mr + mb)).toFixed(2),
  };
}

describe.skipIf(!E2E)("Luxembourg AAA (LU-F + LU-8 winter + F11 offline + perf)", () => {
  let app: App;
  const pageExceptions: string[] = [];

  beforeAll(async () => {
    mkdirSync(SHOTS, { recursive: true });
    app = await App.boot({
      width: 1600,
      height: 1000,
      hash: "scene=game:artemis",
      sw: true,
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
    await app.waitFor(`!!__bh.pwa?.zones`, 30_000);
    // Clean any leftover e2e zone from an earlier interrupted run so its background download does not contend with scenery
    await app.js(
      `(async () => { for (const z of await __bh.pwa.zones.list()) if (z.name === ${JSON.stringify(LUX_ZONE.name)}) await __bh.pwa.zones.remove(z.id); return 1; })()`,
    );
  }, 300_000);

  afterAll(() => {
    app?.close();
    stopServer();
  });

  const waitLoaded = async (label: string, ms = 120_000) => {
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
    app.steps([
      "été jour + sonde perf (témoin positif)",
      "nuit",
      "hiver LU-8 (forêt été vs hiver)",
      "F11 hors-ligne réel (zone + CDP offline)",
    ]);

    await app.step("été jour + sonde perf (témoin positif)");
    // Rule 3 positive witness: inject a 105 ms synchronous busy-wait in a real browser macrotask (setTimeout) and verify
    // PerformanceObserver("longtask") detects it (>= 80 ms)
    const witness = await app.js<{ supported: boolean; longTasks: number; maxLongTask: number }>(`(async () => {
      const supported = typeof PerformanceObserver !== "undefined" && (PerformanceObserver.supportedEntryTypes ?? []).includes("longtask");
      window.__longTasks = [];
      await new Promise((r) => setTimeout(() => {
        const t0 = performance.now();
        while (performance.now() - t0 < 105) {}
        r(1);
      }, 10));
      await new Promise((r) => setTimeout(r, 120));
      const lt = window.__longTasks ?? [];
      return { supported, longTasks: lt.length, maxLongTask: lt.length ? Math.max(...lt) : 0 };
    })()`);
    console.log("  LU-F longtask probe positive witness (105 ms macrotask):", JSON.stringify(witness));
    expect(witness.supported).toBe(true);
    expect(witness.longTasks).toBeGreaterThanOrEqual(1);
    expect(witness.maxLongTask).toBeGreaterThanOrEqual(80);

    await app.js(`(() => { __bh.game.setDate("2026-07-10T10:30:00Z"); return 1; })()`);
    await app.js(
      `(() => { __bh.freeze(false); __bh.game.flyAt(49.604, 6.122, 420, 40, 120); __bh.freeze(true); __bh.settings.shipMount = "chase"; return 1; })()`,
    );
    await app.waitFor(`__bh.renderer.earthTiles.nationalAt === "lux"`, 30_000);
    await waitLoaded("old-town-day", 120_000);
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

    // Old Town close-up: Cathédrale Notre-Dame + Palais grand-ducal (Blocker #3 pitched slate roofs)
    await app.js(
      `(() => { __bh.freeze(false); __bh.game.flyAt(49.6085, 6.1300, 220, 22, 100); __bh.settings.shipMount = "chase"; return 1; })()`,
    );
    await app.js(`(__bh.freeze(true), 1)`);
    await waitLoaded("old-town-roofs", 60_000);
    await snap("luf-oldtown-roofs.png");
    await app.stepDone(`p50=${perf.p50}ms p95=${perf.p95}ms LT=${perf.longTasks}`);

    await app.step("nuit");
    await app.js(
      `(() => { __bh.freeze(false); __bh.game.flyAt(49.604, 6.122, 420, 40, 120); __bh.game.setDate("2026-07-10T22:30:00Z"); __bh.refresh(); return 1; })()`,
    );
    await app.js(`(__bh.freeze(true), 1)`);
    await waitLoaded("old-town-night", 60_000);
    await snap("luf-luxembourg-ville-night.png");
    await app.stepDone("nuit capturée");

    // LU-8 (point #6): exact same frozen forest view in summer vs winter — verify ortho_2025_winter publication + pixel colour shift
    await app.step("hiver LU-8 (forêt été vs hiver)");
    await app.js(
      `(() => { __bh.game.setDate("2026-07-10T10:30:00Z"); __bh.freeze(false); __bh.game.flyAt(${FOREST.lat}, ${FOREST.lon}, 350, 25, 110); __bh.settings.shipMount = "chase"; return 1; })()`,
    );
    await app.js(`(__bh.freeze(true), 1)`);
    await waitLoaded("forest-summer", 60_000);
    await app.waitFor(`__bh.renderer.earthTiles.orthoFinest >= 16 && __bh.renderer.earthTiles.orthoPending === 0`, 45_000);
    await snap("lu-8-forest-summer.png");
    const summerRgb = meanRgbRegion(`${SHOTS}/lu-8-forest-summer.png`);

    await app.js(`(() => { window.__winterUrls = []; __bh.game.setDate("2026-01-15T10:30:00Z"); __bh.refresh(); return 1; })()`);
    await app.waitFor(`(window.__winterUrls?.length ?? 0) > 0`, 30_000);
    await waitLoaded("forest-winter", 60_000);
    await app.waitFor(`__bh.renderer.earthTiles.orthoFinest >= 16 && __bh.renderer.earthTiles.orthoPending === 0`, 45_000);
    const winterCount = await app.js<number>(`window.__winterUrls.length`);
    await snap("lu-8-forest-winter.png");
    const winterRgb = meanRgbRegion(`${SHOTS}/lu-8-forest-winter.png`);
    const deltaRgb = Math.hypot(winterRgb.r - summerRgb.r, winterRgb.g - summerRgb.g, winterRgb.b - summerRgb.b);
    console.log(
      `  LU-8 forest (${winterCount} ortho_2025_winter fetches): summer=${JSON.stringify(summerRgb)}, winter=${JSON.stringify(winterRgb)}, ΔRGB=${deltaRgb.toFixed(1)}`,
    );
    expect(winterCount).toBeGreaterThan(0);
    expect(deltaRgb).toBeGreaterThan(4.0);
    expect(winterRgb.greenExcess).toBeLessThan(summerRgb.greenExcess);
    await app.stepDone(`${winterCount} tuiles, ΔG=${(winterRgb.greenExcess - summerRgb.greenExcess).toFixed(1)}`);

    // Blocker #4 (F11): real small Luxembourg-Ville offline zone download + CDP offline cut (page & SW) + reload + x-kerr-zone verification
    await app.step("F11 hors-ligne réel (zone + CDP offline)");
    await app.js(
      `(() => { window.__e2eWmsSpacingLifted = true; __bh.game.setDate("2026-07-10T10:30:00Z"); Object.assign(__bh.settings, { detailReach: "normal", earthSurface: "off", earthScenery: "low" }); __bh.game.pause(true); return 1; })()`,
    );
    // Clean any leftover test zone
    await app.js(
      `(async () => { for (const z of await __bh.pwa.zones.list()) if (z.name === ${JSON.stringify(LUX_ZONE.name)}) await __bh.pwa.zones.remove(z.id); return 1; })()`,
    );
    const zoneId = await app.js<string | null>(`__bh.pwa.zones.add(${JSON.stringify(LUX_ZONE)})`);
    expect(zoneId).toBeTruthy();
    try {
      const dlStart = Date.now();
      for (let k = 0; ; k++) {
        const z = await app.js<{ state: string; cursor: number; total: number; done: number; failed: number; bytes: number } | null>(
          `(async () => { const z = (await __bh.pwa.zones.list()).find((z) => z.id === ${JSON.stringify(zoneId)}); return z && { state: z.state, cursor: z.cursor, total: z.total, done: z.done, failed: z.failed, bytes: z.bytes }; })()`,
        );
        if (z && (z.state === "ready" || (z.state === "paused" && z.cursor >= z.total))) {
          console.log(`  F11 zone ready in ${((Date.now() - dlStart) / 1000).toFixed(1)} s:`, JSON.stringify(z));
          expect(z.failed).toBe(0);
          break;
        }
        if (Date.now() - dlStart > 240_000) throw new Error(`F11 zone download timeout: ${JSON.stringify(z)}`);
        if (k % 5 === 0) console.log(`  F11 downloading [${((Date.now() - dlStart) / 1000).toFixed(0)} s]:`, JSON.stringify(z));
        await Bun.sleep(2000);
      }

      // Record every `/data/lux/` URL stored in ZONE_CACHE so we can prove exhaustively that none of them ever hits the network
      const zoneLuxUrls = await app.js<string[]>(`(async () => {
        const c = await caches.open("kerr-zones-v1");
        const keys = await c.keys();
        return keys.map((r) => r.url).filter((u) => u.includes("/data/lux/"));
      })()`);
      console.log(`  F11 zone /data/lux/ URLs cached: ${zoneLuxUrls.length}`);
      expect(zoneLuxUrls.length).toBeGreaterThan(0);

      // Clear automatic LRU tile cache AND evict /data/lux/manifest.json from all SHELL caches (simulating a new app BUILD)
      // so ONLY the downloaded offline zone (ZONE_CACHE) can serve manifest.json and the Lux cells offline (Point B)
      await app.js(`__bh.pwa.clearTiles()`);
      await app.js(`(async () => {
        for (const name of await caches.keys()) {
          if (!name.startsWith("kerr-shell:")) continue;
          const c = await caches.open(name);
          for (const req of await c.keys()) {
            if (req.url.includes("/data/lux/manifest.json")) await c.delete(req);
          }
        }
        return 1;
      })()`);
      await app.cdp.send("Page.addScriptToEvaluateOnNewDocument", {
        source: `(() => {
          const hosts = ["s3.amazonaws.com", "gibs.earthdata.nasa.gov", "tiles.maps.eox.at", "wmts.geoportail.lu", "3dtiles.geoportail.lu", "samlepirate.org", "/data/lux/"];
          const f = window.fetch.bind(window);
          window.__f11 = { zone: 0, luxZone: 0, other: 0, failed: 0, others: [] };
          window.fetch = async (input, init) => {
            const url = String(input instanceof Request ? input.url : input);
            const tracked = hosts.some((h) => url.includes(h));
            try {
              const r = await f(input, init);
              if (tracked) {
                if (r.headers.get("x-kerr-zone") === "1") {
                  window.__f11.zone++;
                  if (url.includes("/data/lux/")) window.__f11.luxZone++;
                } else {
                  window.__f11.other++;
                  if (window.__f11.others.length < 10) window.__f11.others.push(r.status + " " + url.slice(0, 180));
                }
              }
              return r;
            } catch (e) {
              if (tracked) {
                window.__f11.failed++;
                if (window.__f11.others.length < 10) window.__f11.others.push("failed " + url.slice(0, 180));
              }
              throw e;
            }
          };
        })()`,
      });

      // Cut network for BOTH page and Service Worker, then reload
      await app.offline(true);
      await app.load("scene=game:artemis");
      await app.offline(true);
      await app.js(
        `(() => { __bh.settings.vessel = "f35"; Object.assign(__bh.settings, { traffic: false, weather: "fair", earthClouds: 0, dof: false, earthPipeline: "raster", earthOrtho: true, earthIgnRelief: true, detailReach: "normal", earthSurface: "off", earthScenery: "low", f35AutoProtect: false }); return 1; })()`,
      );
      await app.waitFor(`__bh.fleet.active === "f35"`, 60_000);
      // Wait for Artemis's out-of-zone startup fetches to finish failing before jumping into the downloaded Luxembourg zone,
      // then reset the counter & snapshot SW served stats (same pattern as zones-scenery.e2e.test.ts)
      await app.waitOptional(`__bh.renderer.earthTiles.pending === 0 && __bh.renderer.earthTiles.orthoPending === 0`, 15_000);
      const swBefore = await app.js<{
        zone: number;
        lru: number;
        network: number;
        luxNetwork?: number;
        luxNetworkUrls?: string[];
        kinds?: Record<string, { zone: number; lru: number; network: number }>;
      }>(`(async () => (await __bh.pwa.stats()).served)()`);
      await app.js(`(() => { window.__f11 = { zone: 0, luxZone: 0, other: 0, failed: 0, others: [] }; return 1; })()`);
      await app.js(
        `(() => { __bh.game.setDate("2026-07-10T10:30:00Z"); __bh.freeze(false); __bh.game.flyAt(49.6085, 6.1300, 260, 22, 100); __bh.freeze(true); __bh.settings.shipMount = "chase"; return 1; })()`,
      );
      await app.waitFor(`__bh.renderer.earthTiles.nationalAt === "lux"`, 30_000);
      await app.waitOptional(`__bh.renderer.earthTiles.pending === 0 && __bh.renderer.earthTiles.orthoPending === 0`, 30_000);
      await app.waitFor(`__bh.renderer.earthTiles.orthoPending === 0 && __bh.renderer.earthTiles.finest >= 15`, 30_000);
      await app.waitOptional(`(__bh.renderer.earthScenery.stats().buildings ?? 0) > 0`, 30_000);
      await app.settled(20_000);
      await snap("luf-luxembourg-ville-offline.png");

      // Verify manifest.json itself is served from ZONE_CACHE (x-kerr-zone === "1") even after SHELL eviction
      const manifestCheck = await app.js<{ ok: boolean; fromZone: boolean; cells: number }>(`(async () => {
        const r = await fetch(location.origin + "/data/lux/manifest.json");
        const j = r.ok ? await r.json() : null;
        return { ok: r.ok, fromZone: r.headers.get("x-kerr-zone") === "1", cells: Object.keys(j?.buildings ?? {}).length };
      })()`);
      const swAfter = await app.js<{
        zone: number;
        lru: number;
        network: number;
        luxNetwork?: number;
        luxNetworkUrls?: string[];
        kinds?: Record<string, { zone: number; lru: number; network: number }>;
        recent?: string[];
      }>(`(async () => (await __bh.pwa.stats()).served)()`);
      const kindsDelta: Record<string, { zone: number; lru: number; network: number }> = {};
      for (const [k, v] of Object.entries(swAfter.kinds ?? {})) {
        const b = swBefore.kinds?.[k] ?? { zone: 0, lru: 0, network: 0 };
        const d = { zone: v.zone - b.zone, lru: v.lru - b.lru, network: v.network - b.network };
        if (d.zone || d.lru || d.network) kindsDelta[k] = d;
      }
      const beforeLuxSet = new Set(swBefore.luxNetworkUrls ?? []);
      const zoneLuxSet = new Set(zoneLuxUrls);
      const newLuxNetUrls = (swAfter.luxNetworkUrls ?? []).filter((u) => !beforeLuxSet.has(u));
      const inZoneLuxNet = newLuxNetUrls.filter((u) => zoneLuxSet.has(u));
      const outOfZoneLuxNet = newLuxNetUrls.filter((u) => !zoneLuxSet.has(u));
      const recentHosts: Record<string, number> = {};
      for (const u of swAfter.recent ?? []) {
        try {
          const h = new URL(u).host;
          recentHosts[h] = (recentHosts[h] ?? 0) + 1;
        } catch {}
      }
      const swDelta = {
        zone: swAfter.zone - swBefore.zone,
        lru: swAfter.lru - swBefore.lru,
        network: swAfter.network - swBefore.network,
        luxNetworkDelta: (swAfter.luxNetwork ?? 0) - (swBefore.luxNetwork ?? 0),
        inZoneLuxNet,
        outOfZoneLuxNet,
        kindsDelta,
        recentHosts,
      };
      const f11 = await app.js<{
        zone: number;
        luxZone: number;
        other: number;
        failed: number;
        others: string[];
        oldTownMsl: number;
        finest: number;
        orthoFinest: number;
        buildings: number;
      }>(`(() => ({
        ...window.__f11,
        oldTownMsl: +(__bh.sys.groundAt(${OLD_TOWN.lat}, ${OLD_TOWN.lon}) - __bh.sys.geoid(${OLD_TOWN.lat}, ${OLD_TOWN.lon})).toFixed(1),
        finest: __bh.renderer.earthTiles.finest,
        orthoFinest: __bh.renderer.earthTiles.orthoFinest,
        buildings: __bh.renderer.earthScenery.stats().buildings ?? 0,
      }))()`);
      console.log("  F11 real offline result:", JSON.stringify({ ...f11, manifestCheck, swDelta }));
      expect(manifestCheck.ok).toBe(true);
      expect(manifestCheck.fromZone).toBe(true);
      expect(manifestCheck.cells).toBeGreaterThan(0);
      expect(f11.zone).toBeGreaterThan(0);
      expect(f11.luxZone).toBeGreaterThan(0);
      expect(f11.other).toBe(0);
      expect(f11.failed).toBe(0);
      expect(f11.oldTownMsl).toBeGreaterThan(220);
      expect(f11.buildings).toBeGreaterThan(0);
      expect(swDelta.zone).toBeGreaterThan(200);
      // Exhaustive uncapped assertion (counter-review #4 point 2): zero `/data/lux/` URLs stored in the zone ever attempted on network
      expect(swDelta.inZoneLuxNet).toEqual([]);
      await app.stepDone(
        `F11 réel OK (${f11.zone} page + ${swDelta.zone} SW x-kerr-zone, ${f11.buildings} bât., 0 /data/lux/ zone au réseau)`,
      );
    } finally {
      await app.offline(false).catch(() => {});
      if (zoneId) await app.js(`__bh.pwa.zones.remove(${JSON.stringify(zoneId)})`).catch(() => {});
    }

    if (pageExceptions.length) console.log("  LU-F exceptions:", pageExceptions);
    expect(pageExceptions.length).toBe(0);
  }, 420_000);
});
