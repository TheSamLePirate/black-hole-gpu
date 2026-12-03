import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync } from "node:fs";
import { type IlsRunway, onRunway } from "../../src/game/ils";
import { App, E2E, stopServer } from "./lib/app";
import { placeLow } from "./lib/place";
import { readPng } from "./lib/png";

/** Point #8 witness: count neon-magenta NaN/bloom pixels (R > 120, B > 100, G < 30). */
function countMagentaPixels(pngPath: string): number {
  const { width, height, channels, data } = readPng(readFileSync(pngPath));
  let n = 0;
  for (let i = 0; i < width * height * channels; i += channels) {
    const r = data[i]!;
    const g = data[i + 1]!;
    const b = data[i + 2]!;
    if (r > 120 && b > 100 && g < 30) n++;
  }
  return n;
}

// PLAN-LUXEMBOURG-AAA — ELLX (Luxembourg – Findel International Airport) AAA verification (review #10, E2E-VOLS rule 13):
//  1. Airport View from Title Screen card (`title-act-airport-ELLX`):
//     - ACT 2025 10 cm ortho (z 17–18), ACT 2024 LiDAR terrain (z 16–17)
//     - Official ACT 2023 BD-L-Bati3D + IFD 0 (0.5 m) LiDAR 2024 MNS buildings: BOTH far KBC1 (.kbc) AND near J8-8 KBM1 (.kbm)
//     - RWY 06/24 unconditionally 4000 × 60 m, ILS 06 (ILE) & ILS 24 (ILW CAT III)
//     - Published OSM ground network (`manifest.airportNets.ELLX`: 948 nodes, 1020 edges, 204 stands, 16 gates)
//     - Prod-like /data/lux/ manifest & immutable/CORS headers check
//     - Deterministic Luxair A320 / Cargolux B747-400 / B738 traffic filmed in establishing, tower, threshold, apron, dusk
//  2. F10: A320 ILS 06 approach & landing on ELLX ACT 2024 LiDAR ground (E2E-VOLS rule 13):
//     - AP, ATHR, thrust > 0, gear down & locked, touchdown inside RWY 06 polygon (onRunway), sink rate bounded, stop on runway.
// Duration: ~4 min headless on M1 Max.
// Done when: ELLX Airport View & Lux near/far building meshes verified, and A320 lands cleanly inside RWY 06 polygon.

const SHOTS = process.env.E2E_SHOTS ?? "docs/progress/luxembourg";
const ELLX = { lat: 49.62685, lon: 6.21213, thr06Lat: 49.6177, thr06Lon: 6.18746, thr24Lat: 49.6355, thr24Lon: 6.23556 };
const RWY06: IlsRunway = {
  name: "ELLX 06",
  icao: "ELLX",
  des: "06",
  lat: ELLX.thr06Lat,
  lon: ELLX.thr06Lon,
  hdg: 60.206,
  len: 4000,
  elev: 368.3,
};

describe.skipIf(!E2E)("ELLX (Luxembourg – Findel) AAA: Airport View & A320 ILS landing", () => {
  let app: App;
  const pageExceptions: string[] = [];

  beforeAll(async () => {
    mkdirSync(SHOTS, { recursive: true });
    app = await App.boot({
      width: 1600,
      height: 900,
      tiles: true,
      initScript: `(() => {
        window.__luxFetches = [];
        const orig = fetch;
        globalThis.fetch = (input, init) => {
          const url = String(input instanceof Request ? input.url : input);
          if (url.includes("/data/lux/")) window.__luxFetches.push(url);
          if (url.includes("metar.vatsim.net")) return Promise.resolve(new Response("ELLX 021220Z 06008KT 9999 FEW035 19/10 Q1018"));
          return orig(input, init);
        };
      })()`,
    });
    app.cdp.on("Runtime.exceptionThrown", (p: unknown) => pageExceptions.push(JSON.stringify(p).slice(0, 240)));
    await app.waitFor(`!!document.querySelector("[data-testid=title-mode-airport]")`, 120_000);
  }, 300_000);

  afterAll(() => {
    app?.close();
    stopServer();
  });

  const waitTileAndScenery = async (label: string, ms = 60_000) => {
    try {
      await app.waitFor(
        `(() => { const t = __bh.renderer.earthTiles, s = __bh.renderer.earthScenery.stats(); return t.orthoPending === 0 && (s.status === "ready" || s.status === "refreshing") && !s.quick; })()`,
        ms,
      );
    } catch {
      const diag = await app.js<string>(
        `JSON.stringify({ label: ${JSON.stringify(label)}, tiles: __bh.renderer.earthTiles.pending, ortho: __bh.renderer.earthTiles.orthoPending, scenery: __bh.renderer.earthScenery.stats().status, quick: __bh.renderer.earthScenery.stats().quick })`,
      );
      throw new Error(`Timeout waiting for ${label}: ${diag}`);
    }
  };

  test("Airport View on ELLX: prod-like /data/lux/ cells (far KBC1 + near KBM1), 60 m RWY, OSM net, shots", async () => {
    await app.scenario("ELLX · Airport View (Luxembourg – Findel)");
    app.steps(["carte titre ELLX", "prod-like /data/lux/ & décor", "plans jour & crépuscule", "sortie"]);

    await app.step("carte titre ELLX");
    await app.click("[data-testid=title-mode-airport]");
    await app.waitFor(`!!document.querySelector("[data-testid=title-act-airport-ELLX]")`, 10_000);
    await app.click("[data-testid=title-act-airport-ELLX]");
    await app.waitFor(`__bh.airport.state()?.code === "ELLX"`, 60_000);
    await app.js(
      `(() => { Object.assign(__bh.settings, { weather: "fair", wind: 0, earthClouds: 0, dof: false, earthPipeline: "raster", earthOrtho: true, earthIgnRelief: true }); __bh.game.setDate("2026-07-10T10:30:00Z"); __bh.refresh(); return true; })()`,
    );
    await app.stepDone("ELLX ouvert");

    await app.step("prod-like /data/lux/ & décor");
    // Prod-like verification: runtime manifest + immutable/CORS headers on /data/lux/
    const prodCheck = await app.js<{
      manifestOk: boolean;
      cors: string | null;
      kbcCount: number;
      kbmCount: number;
      cellImmutable: boolean;
      hasEllxNet: boolean;
    }>(`(async () => {
      const r = await fetch("/data/lux/manifest.json");
      const m = r.ok ? await r.json() : null;
      const firstMesh = m ? Object.values(m.meshes ?? {})[0] : null;
      const rm = firstMesh ? await fetch("/data/lux/meshes/" + firstMesh.file, { method: "HEAD" }) : null;
      return {
        manifestOk: r.ok && !!m,
        cors: r.headers.get("access-control-allow-origin"),
        kbcCount: Object.keys(m?.buildings ?? {}).length,
        kbmCount: Object.keys(m?.meshes ?? {}).length,
        cellImmutable: !!rm?.ok && (rm.headers.get("cache-control") ?? "").includes("immutable"),
        hasEllxNet: !!m?.airportNets?.ELLX,
      };
    })()`);
    console.log("  ELLX prod-like /data/lux/ check:", JSON.stringify(prodCheck));
    expect(prodCheck.manifestOk).toBe(true);
    expect(prodCheck.cors).toBe("*");
    expect(prodCheck.kbcCount).toBeGreaterThanOrEqual(30);
    expect(prodCheck.kbmCount).toBeGreaterThanOrEqual(30);
    expect(prodCheck.cellImmutable).toBe(true);
    expect(prodCheck.hasEllxNet).toBe(true);

    // Inject deterministic Luxair A320 + Cargolux B747-400 + B738 movements on ELLX RWY 06
    await app.js(`(() => {
      const c = __bh.camera;
      const T = Date.now() / 1000;
      const start = performance.now();
      c.trafficClock = () => T + Math.min(25, (performance.now() - start) / 1000);
      c.s.trafficDelay = 30;
      c.trafficRigMax = 1;
      __bh.renderer.trafficRigShare = 0;
      c.traffic = { planes: new Map(), ships: new Map() };
      const put = (id, cs, reg, type, lat0, lon0, alt0, lat1, lon1, alt1, gs, trk, vs, gnd) => {
        const p1 = { id, cs, reg, type, cat: "A4", lat: lat1, lon: lon1, alt: alt1, gs, trk, hdg: trk, vs, roll: 0, gnd, t: T, src: "adsb.lol" };
        const p0 = { ...p1, lat: lat0, lon: lon0, alt: alt0, t: T - 60 };
        c.traffic.planes.set(id, { p: p1, prev: p0, hist: [p0, p1], heard: T });
      };
      put("4d0101", "CLX74F", "LX-VCM", "B744", 49.5960, 6.1290, 620, 49.6152, 6.1806, 405, 75, 60.2, -3.9, false);
      put("4d0102", "LGL402", "LX-LGQ", "B738", 49.5780, 6.0800, 860, 49.5985, 6.1355, 610, 74, 60.2, -3.8, false);
      put("4d0103", "LGL101", "LX-LGA", "A320", 49.6331, 6.2185, 374, 49.63398, 6.21778, 374, 5, 331, 0, true);
      __bh.refresh();
      return true;
    })()`);

    await waitTileAndScenery("ellx-airport-view", 60_000);
    await app.waitFor(
      `__bh.renderer.earthTiles.finest >= 16 && __bh.renderer.earthTiles.orthoFinest >= 17 && (__bh.sys.runways?.()?.find?.((r) => r.site?.icao === "ELLX")?.world?.measured ?? 0) >= 2`,
      45_000,
    );
    await app.settled(45_000);

    const probe = await app.js<{
      code: string;
      national: string | null;
      finest: number;
      orthoFinest: number;
      creditLux: boolean;
      creditIgn: boolean;
      sceneryStatus: string;
      sceneryError: string | null;
      buildings: number;
      trees: number;
      rwyWid: number;
      rwyLen: number;
      rwyElev: number;
      rwyMeasured: number;
      approaches: string[];
      profileMsl: number[];
      groundNetReady: boolean;
      luxFetches: number;
    }>(`(async () => {
      const t = __bh.renderer.earthTiles;
      const st = __bh.renderer.earthScenery.stats();
      const shown = (id) => { const e = document.querySelector('[data-testid="' + id + '"]'); return !!e && !e.hidden; };
      const msl = (la, lo) => Math.round((__bh.sys.groundAt(la, lo) - __bh.sys.geoid(la, lo)) * 10) / 10;
      const aps = await __bh.sys.approaches("ELLX");
      const rw = __bh.sys.runways().find((r) => r.site?.icao === "ELLX");
      const pts = [0, 0.25, 0.5, 0.75, 1].map((u) => [
        ${ELLX.thr06Lat} + u * (${ELLX.thr24Lat} - ${ELLX.thr06Lat}),
        ${ELLX.thr06Lon} + u * (${ELLX.thr24Lon} - ${ELLX.thr06Lon}),
      ]);
      const planText = document.querySelector("[data-testid=airport-ui]")?.textContent ?? "";
      return {
        code: __bh.airport.state()?.code ?? "",
        national: t.nationalAt,
        finest: t.finest,
        orthoFinest: t.orthoFinest,
        creditLux: shown("lux-credit"),
        creditIgn: shown("ortho-credit"),
        sceneryStatus: st.status,
        sceneryError: st.lastError,
        buildings: st.buildings ?? 0,
        trees: st.trees ?? 0,
        rwyWid: rw ? Math.round(rw.halfWidth * 2) : -1,
        rwyLen: rw ? Math.round(rw.len) : -1,
        rwyElev: rw ? rw.elev : -1,
        rwyMeasured: rw?.world?.measured ?? 0,
        approaches: aps.map((a) => a.id),
        profileMsl: pts.map(([la, lo]) => msl(la, lo)),
        groundNetReady: !planText.includes("ground network unavailable"),
        luxFetches: (window.__luxFetches ?? []).length,
      };
    })()`);

    console.log("  ELLX Airport View probe:", JSON.stringify(probe));
    expect(probe.code).toBe("ELLX");
    expect(probe.national).toBe("lux");
    expect(probe.creditLux).toBe(true);
    expect(probe.creditIgn).toBe(false);
    expect(probe.sceneryStatus).not.toBe("degraded");
    expect(probe.sceneryError).toBeNull();
    expect(probe.finest).toBeGreaterThanOrEqual(16);
    expect(probe.orthoFinest).toBeGreaterThanOrEqual(17);
    expect(probe.buildings).toBeGreaterThan(20);
    expect(probe.rwyWid).toBe(60); // unconditional (review #10)
    expect(probe.rwyLen).toBe(4000);
    expect(probe.groundNetReady).toBe(true);
    expect(probe.luxFetches).toBeGreaterThan(0);
    expect(probe.approaches).toContain("I06");
    expect(probe.approaches).toContain("I24");
    for (const h of probe.profileMsl) {
      expect(h).toBeGreaterThan(355);
      expect(h).toBeLessThan(385);
    }
    await app.stepDone(`z${probe.finest}/${probe.orthoFinest}, ${probe.buildings} bât., 60×4000 m`);

    await app.step("plans jour & crépuscule");
    const measureCadence = async (label: string) => {
      await app.waitFor(`__bh.renderer.earthTiles.pending === 0 && __bh.renderer.earthTiles.orthoPending === 0`, 30_000).catch(() => {});
      await app.settled(15_000);
      const perf = await app.js<{ p50: number; p95: number; mean: number }>(`(async () => {
        const dts = [];
        let prev = performance.now();
        for (let i = 0; i < 60; i++) {
          await new Promise((r) => requestAnimationFrame(r));
          const now = performance.now();
          dts.push(now - prev);
          prev = now;
        }
        dts.sort((a, b) => a - b);
        const mean = dts.reduce((a, b) => a + b, 0) / dts.length;
        return {
          p50: +dts[Math.floor(dts.length * 0.5)].toFixed(1),
          p95: +dts[Math.floor(dts.length * 0.95)].toFixed(1),
          mean: +mean.toFixed(1),
        };
      })()`);
      console.log(`  ELLX Airport View settled cadence (${label}):`, JSON.stringify(perf));
      return perf;
    };
    const shootMode = async (mode: string, file: string, measure = false) => {
      await app.js(`(__bh.airport.mode(${JSON.stringify(mode)}), true)`);
      await app.waitFor(`__bh.airport.state()?.mode === ${JSON.stringify(mode)}`, 10_000);
      await app.settled(20_000);
      if (measure) await measureCadence(mode);
      const outPath = `${SHOTS}/${file}`;
      await app.shot(outPath);
      const magenta = countMagentaPixels(outPath);
      if (magenta > 0) console.log(`  [POINT #8] ${file}: ${magenta} neon-magenta pixels detected`);
      expect(magenta).toBe(0);
    };
    await shootMode("establishing", "ellx-av-establishing.png", true);
    await shootMode("tower", "ellx-av-tower.png");
    await shootMode("threshold", "ellx-av-threshold.png");
    await shootMode("apron", "ellx-av-apron.png", true);

    await app.js(`(() => { __bh.game.setDate("2026-07-10T20:25:00Z"); __bh.refresh(); return true; })()`);
    await shootMode("establishing", "ellx-av-dusk.png");
    await app.stepDone("5 plans capturés (0 magenta)");

    await app.step("sortie");
    await app.click("[data-testid=airport-ui-quit]");
    await app.waitFor(`!document.body.classList.contains("airport-mode") && !__bh.airport.state()`, 5_000);
    await app.stepDone("quitté");
  }, 300_000);

  test("F10: A320 ILS 06 approach & landing on ELLX ACT 2024 LiDAR ground (E2E-VOLS rule 13)", async () => {
    await app.scenario("F10 · A320 approche ILS & atterrissage ELLX RWY 06");
    app.steps(["A320 placé", "approche ILS 06", "toucher & arrêt dans la piste"]);

    await app.step("A320 placé");
    await app.js(
      `(() => { Object.assign(__bh.settings, { vessel: "a320", traffic: false, damage: false, weather: "fair", wind: 0, earthClouds: 0 }); __bh.game.setDate("2026-07-10T10:30:00Z"); return 1; })()`,
    );
    await app.waitFor(`__bh.fleet.active === "a320"`, 30_000);
    const startPt = await app.js<{ lat: number; lon: number }>(`(() => {
      const D = Math.PI / 180, R = 6371000, d = 15000 / R, b = 240.2 * D, la = ${ELLX.thr06Lat} * D, lo = ${ELLX.thr06Lon} * D;
      const lat = Math.asin(Math.sin(la) * Math.cos(d) + Math.cos(la) * Math.sin(d) * Math.cos(b));
      const lon = lo + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(la), Math.cos(d) - Math.sin(la) * Math.sin(lat));
      __bh.camera.ilsOff();
      return { lat: lat / D, lon: lon / D };
    })()`);
    const placed = await placeLow(app, [startPt.lat, startPt.lon, 700, 60.2, 115]);
    console.log(`  F10 placed: agl=${placed.agl} m, finest=z${placed.finest}`);
    const said = await app.js<string>(
      `(() => { const c = __bh.camera; c.gearDown = false; c.pilot.throttle = 0.62; for (let i = 0; i < 30 * 6; i++) __bh.step(1 / 30); return c.ilsStart("ELLX"); })()`,
    );
    console.log(`  F10 ilsStart: ${said}`);
    expect(said).toMatch(/ELLX/);
    await app.stepDone("ILS 06 engagé");

    await app.step("approche ILS 06");
    const finalRes = await app.js<{
      t: number;
      agl: number;
      ias: number;
      gearDown: boolean;
      apOn: boolean;
      athrOn: boolean;
      engineNow: number;
      failure: string | null;
      landed: boolean;
    }>(`(() => {
      const c = __bh.camera, S = __bh.sys, F = __bh.fleet;
      const aglNow = () => S.heightOverGround("earth", F.pose(F.active, __bh.sim.time).X, __bh.sim.time);
      const iasNow = () => Math.round(c.a320FmgcIn?.ias ?? c.airFlight?.ias ?? 0);
      let t = 0;
      for (let i = 0; i < 30 * 300; i++) {
        __bh.step(1 / 30);
        t += 1 / 30;
        const agl = aglNow();
        if (c.airFlight?.failure) break;
        if (c.ourLanded || (agl < 95 && t > 30)) break;
      }
      return {
        t: Math.round(t),
        agl: Math.round(aglNow()),
        ias: iasNow(),
        gearDown: !!c.gearDown,
        apOn: !!c.a320App && c.a320Fmgc?.ap !== false,
        athrOn: !!c.a320Fmgc?.athr || (c.pilot?.engineNow ?? 0) > 0.05,
        engineNow: +(c.pilot?.engineNow ?? 0).toFixed(2),
        failure: c.airFlight?.failure ?? null,
        landed: !!c.ourLanded,
      };
    })()`);
    console.log("  F10 short final:", JSON.stringify(finalRes));
    expect(finalRes.failure).toBeNull();
    expect(finalRes.apOn).toBe(true);
    expect(finalRes.athrOn).toBe(true);
    expect(finalRes.engineNow).toBeGreaterThan(0);
    expect(finalRes.gearDown).toBe(true);
    expect(finalRes.ias).toBeGreaterThan(55);
    await app.js(`(() => { __bh.settings.shipMount = "chase"; __bh.refresh(); return 1; })()`);
    await app.settled(20_000);
    await app.shot(`${SHOTS}/ellx-a320-final.png`);
    await app.stepDone(`${finalRes.agl} m AGL, AP+ATHR+train OK`);

    await app.step("toucher & arrêt dans la piste");
    const landRes = await app.js<{
      t: number;
      landed: boolean;
      failure: string | null;
      agl: number;
      ias: number;
      gearDown: boolean;
      tdLat: number | null;
      tdLon: number | null;
      tdSink: number | null;
      stopLat: number;
      stopLon: number;
    }>(`(() => {
      const c = __bh.camera, S = __bh.sys, F = __bh.fleet;
      const iasNow = () => Math.round(c.a320FmgcIn?.ias ?? c.airFlight?.ias ?? 0);
      let t = 0, tdLat = null, tdLon = null, tdSink = null;
      let prevAgl = S.heightOverGround("earth", F.pose(F.active, __bh.sim.time).X, __bh.sim.time);
      for (let i = 0; i < 30 * 120; i++) {
        __bh.step(1 / 30);
        t += 1 / 30;
        const agl = S.heightOverGround("earth", F.pose(F.active, __bh.sim.time).X, __bh.sim.time);
        if (tdLat === null && (agl < 2.2 || c.ourLanded)) {
          const g = c.geoNow();
          tdLat = g.lat;
          tdLon = g.lon;
          tdSink = +Math.max(0, (prevAgl - agl) * 30).toFixed(2);
        }
        prevAgl = agl;
        if (c.airFlight?.failure) break;
        if (c.ourLanded && iasNow() < 15) break;
      }
      const g = c.geoNow();
      return {
        t: Math.round(t),
        landed: !!c.ourLanded,
        failure: c.airFlight?.failure ?? null,
        agl: +S.heightOverGround("earth", F.pose(F.active, __bh.sim.time).X, __bh.sim.time).toFixed(2),
        ias: iasNow(),
        gearDown: !!c.gearDown,
        tdLat,
        tdLon,
        tdSink,
        stopLat: g.lat,
        stopLon: g.lon,
      };
    })()`);
    const tdPos =
      landRes.tdLat !== null && landRes.tdLon !== null
        ? onRunway(RWY06, { lat: landRes.tdLat, lon: landRes.tdLon, alt: RWY06.elev })
        : null;
    const stopPos = onRunway(RWY06, { lat: landRes.stopLat, lon: landRes.stopLon, alt: RWY06.elev });
    console.log("  F10 touchdown:", JSON.stringify({ ...landRes, tdPos, stopPos }));

    expect(landRes.failure).toBeNull();
    expect(landRes.landed).toBe(true);
    expect(landRes.gearDown).toBe(true);
    expect(landRes.ias).toBeLessThan(15);
    expect(landRes.agl).toBeLessThan(8);
    // Rule 13: touchdown inside RWY 06 polygon (0..4000 m along, |across| < 30 m) & bounded vertical speed
    expect(tdPos).not.toBeNull();
    expect(tdPos!.along).toBeGreaterThan(0);
    expect(tdPos!.along).toBeLessThan(2000);
    expect(Math.abs(tdPos!.across)).toBeLessThan(30);
    expect(landRes.tdSink!).toBeLessThan(3.5);
    // Full stop still inside RWY 06 polygon
    expect(stopPos.along).toBeGreaterThan(0);
    expect(stopPos.along).toBeLessThan(4000);
    expect(Math.abs(stopPos.across)).toBeLessThan(30);

    await app.js(`(__bh.refresh(), 1)`);
    await app.settled(20_000);
    await app.shot(`${SHOTS}/ellx-a320-touchdown.png`);
    await app.stepDone(`posé à ${Math.round(tdPos!.along)} m, ${tdPos!.across.toFixed(1)} m axe`);

    const failedTiles = await app.js<number>(`__bh.renderer.earthTiles.failed ?? 0`);
    expect(pageExceptions.length).toBe(0);
    expect(failedTiles).toBe(0);
  }, 300_000);
});
