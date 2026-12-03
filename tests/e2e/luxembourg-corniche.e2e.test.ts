import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { gpuTimes, sceneStats, showView } from "./lib/bridge-views";
import { readPng } from "./lib/png";

// Luxembourg's iconic view from the ground (PLAN-LUXEMBOURG-AAA): from the Chemin de la Corniche — « le plus beau balcon d'Europe »,
// on the old town's rampart — down over the Grund, the Alzette and the Neumünster abbey with Saint-Jean, the Rham plateau beyond. A
// standing person's eye (1.7 m over the rampart's ground), a 60° lens, noon on the 21st of June, the raster pipeline, the national
// pack served by this machine's server (LUX_DATA_DIR, else assets/lux — the whole country's pack is the view's: its cells about the
// Grund are not in the 38 of assets/lux). Steps: 1. the view placed, its scene, data and street cells waited (capped, said when not met)
// · 2. asserted: nationalAt "lux", the ACT buildings drawn, the camera on the plateau and the abbey at least 20 m under it in the
// valley — the balcony over the Grund, not a guess; the stand free of the drawn buildings (its witness inside the houses blocked) —, the Luxembourg mesh cells about it served by /data/lux; GPU p50/p95,
// the magenta pixels (BAT-EMISSIF) counted · 3. the shot.
// Duration: ~2 min headless on M1 Max (the Earth data on disk).
// Done when: the view is shot over the Grund with its buildings, its figures logged, no page error.

const OUT = process.env.E2E_SHOTS ?? "remote-results/luxembourg-corniche";
// (OpenStreetMap — Nominatim, 3 Dec 2026 —: the Chemin de la Corniche, its northern way's point 49.61077 N 6.13474 E; the abbey 49.6103 N 6.1365 E)
const CORNICHE: [number, number] = [49.610768, 6.134736];
// (inside the houses beside the street: the first run's camera, 3 Dec 2026 — the stand probe's positive witness)
const WITNESS: [number, number] = [49.61005, 6.13425];
const ABBEY: [number, number] = [49.6101, 6.1366];

describe.skipIf(!E2E)("Luxembourg from the ground: the Corniche over the Grund", () => {
  let app: App;
  const exceptions: string[] = [];
  const lux: { url: string; status: number }[] = [];

  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: 1600, height: 1000, hash: `scene=${encodeURIComponent("Earth: the Blue Marble")}`, tiles: true });
    app.cdp.on("Runtime.exceptionThrown", (p, sid) => {
      if (!sid) exceptions.push(JSON.stringify(p).slice(0, 240));
    });
    // (the building cells come from the cell worker: its own target's network — CDP auto-attach, Network on each session)
    app.cdp.on("Network.responseReceived", (p) => {
      const r = p.response as { url: string; status: number };
      if (r.url.includes("/data/lux/")) lux.push({ url: r.url, status: r.status });
    });
    app.cdp.on("Target.attachedToTarget", (p) => {
      const sid = String(p.sessionId);
      void app.cdp
        .sendTo(sid, "Network.enable", {})
        .catch(() => {})
        .then(() => app.cdp.sendTo(sid, "Runtime.runIfWaitingForDebugger", {}).catch(() => {}));
    });
    await app.cdp.send("Network.enable", {});
    await app.cdp.send("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: true, flatten: true });
    await app.js(`(() => { Object.assign(__bh.settings, { earthPipeline: "raster", traffic: false }); return 1; })()`);
    app.steps(["la vue posée, ses données", "contrôles (lux, bâtiments, balcon, GPU)", "capture"]);
  }, 120_000);

  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("the Corniche: the Grund and Neumünster from the rampart, at a standing eye", async () => {
    await app.scenario("Luxembourg · Chemin de la Corniche → Grund, Neumünster");
    await app.step("la vue posée, ses données");
    const view = (at: [number, number]) =>
      showView(app, {
        key: "corniche",
        at,
        aglM: 1.7,
        look: ABBEY,
        lookAglM: 8,
        fov: 60,
        holds: "(sc.buildings ?? 0) > 0",
        dataMs: 60_000,
      });
    // (the place's data first, from the street's own point)
    await view(CORNICHE);
    // (a person's stand there: from the street's point toward the abbey every metre, the furthest one still on the walk — its ground within 3 m of the street's: past the parapet the rampart drops to the Alzette (a 270 m floor let the first stand slide down to the river, 3 Dec 2026) — where the
    // walker's capsule (0.3 m, 1.7 m) is free of the drawn buildings — scenery-contact.ts `at`, the Luxembourg mesh cells included —;
    // its witness: a point inside the houses beside the street (the first run's camera, 3 Dec 2026), which must be blocked)
    const stand = await app.js<{
      ok: boolean;
      at: [number, number];
      msl: number;
      freeCount: number;
      witnessBlocked: boolean | null;
      why?: string;
    }>(`(() => {
      const c = __bh.renderer.earthScenery.contact;
      if (!c) return { ok: false, at: [0, 0], msl: 0, freeCount: 0, witnessBlocked: null, why: "no contact copy" };
      const D = Math.PI / 180, A = 6378137, F = 1 / 298.257223563, E2 = F * (2 - F);
      const cart = (lat, lon, h) => { const a = lat * D, b = lon * D, N = A / Math.sqrt(1 - E2 * Math.sin(a) ** 2);
        return [(N + h) * Math.cos(a) * Math.cos(b), (N + h) * Math.cos(a) * Math.sin(b), (N * (1 - E2) + h) * Math.sin(a)]; };
      const free = (lat, lon) => !c.at(cart(lat, lon, __bh.sys.groundAt(lat, lon) + 0.05), 0.3, 1.7, 0.25).blocked;
      const msl = (lat, lon) => __bh.sys.groundAt(lat, lon) - __bh.sys.geoid(lat, lon);
      const s = ${JSON.stringify(CORNICHE)}, e = ${JSON.stringify(ABBEY)};
      const n = (e[0] - s[0]) * 111132, ea = (e[1] - s[1]) * 111320 * Math.cos(s[0] * D), len = Math.hypot(n, ea);
      let best = null, freeCount = 0; const street = msl(s[0], s[1]);
      for (let m = 0; m <= 40; m++) {
        const lat = s[0] + (n / len) * m / 111132, lon = s[1] + (ea / len) * m / (111320 * Math.cos(s[0] * D));
        const h = msl(lat, lon);
        if (h < street - 3) break;
        if (free(lat, lon)) { freeCount++; best = [lat, lon, h]; }
      }
      const witnessBlocked = !free(${WITNESS[0]}, ${WITNESS[1]});
      if (!best) return { ok: false, at: s, msl: msl(s[0], s[1]), freeCount, witnessBlocked, why: "no free stand on the plateau" };
      return { ok: true, at: [+best[0].toFixed(6), +best[1].toFixed(6)], msl: +best[2].toFixed(1), freeCount, witnessBlocked };
    })()`);
    console.log("  stand:", JSON.stringify(stand));
    if (!stand.ok) throw new Error(`the Corniche: ${stand.why}`);
    const v = await view(stand.at);
    await app.stepDone(`caméra ${v.altM} m, cap ${v.heading}°, ${v.ready ? "scène prête" : "scène PAS prête"}`);

    await app.step("contrôles (lux, bâtiments, balcon, GPU)");
    await app.js(
      `(() => { Object.assign(__bh.settings, { dynamicResolution: false, earthRasterShading: "every", earthRasterScale: 1 }); __bh.touch(); return 1; })()`,
    );
    await app.settled(30_000);
    const probe = await app.js<{ nat: string | null; buildings: number; plateauMsl: number; grundMsl: number; finest: number }>(`(() => {
      const t = __bh.renderer.earthTiles, s = __bh.renderer.earthScenery.stats();
      const msl = (la, lo) => __bh.sys.groundAt(la, lo) - __bh.sys.geoid(la, lo);
      return { nat: t.nationalAt, buildings: s.buildings ?? 0, finest: t.finest,
        plateauMsl: +msl(${stand.at[0]}, ${stand.at[1]}).toFixed(1), grundMsl: +msl(${ABBEY[0]}, ${ABBEY[1]}).toFixed(1) };
    })()`);
    const gpu = await gpuTimes(app);
    const sc = await sceneStats(app);
    console.log("  probe:", JSON.stringify(probe), "gpu:", JSON.stringify(gpu), "scene:", JSON.stringify(sc));
    const meshes = lux.filter((h) => /\.kbm\b/.test(h.url));
    console.log(
      `  /data/lux: ${lux.length} responses, ${meshes.length} meshes (KBM1), non-200: ${lux.filter((h) => h.status !== 200).length}`,
    );
    await app.stepDone(`${probe.buildings} bâtiments · plateau ${probe.plateauMsl} m · Grund ${probe.grundMsl} m · GPU p50 ${gpu.p50} ms`);

    await app.step("capture");
    const shot = `${OUT}/corniche-grund.png`;
    await app.shot(shot);
    const { width, height, channels, data } = readPng(new Uint8Array(readFileSync(shot)));
    let magenta = 0;
    for (let i = 0; i < width * height; i++) {
      const r = data[i * channels]!,
        g = data[i * channels + 1]!,
        b = data[i * channels + 2]!;
      if (r > 200 && b > 200 && g < 80) magenta++;
    }
    console.log(`  shot ${shot}: ${width}×${height}, magenta pixels ${magenta} (BAT-EMISSIF, measured, not asserted)`);
    await app.stepDone(`capture · magenta ${magenta} px`);

    expect(v.ready).toBe(true);
    expect(stand.witnessBlocked).toBe(true);
    expect(stand.ok).toBe(true);
    expect(probe.nat).toBe("lux");
    expect(probe.buildings).toBeGreaterThan(0);
    // (the balcony: the walk on the old town's plateau, the abbey down in the Grund at least 20 m under it — broad bounds, the ACT
    // LiDAR 2024 relief as drawn: 281 m and 256 m over the sea on 3 Dec 2026)
    expect(probe.plateauMsl).toBeGreaterThan(265);
    expect(probe.plateauMsl).toBeLessThan(310);
    expect(probe.grundMsl).toBeGreaterThan(220);
    expect(probe.plateauMsl - probe.grundMsl).toBeGreaterThan(20);
    expect(meshes.length).toBeGreaterThan(0);
    expect(lux.filter((h) => h.status !== 200)).toEqual([]);
    expect(exceptions).toEqual([]);
  }, 600_000);
});
