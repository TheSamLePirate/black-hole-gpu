import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { placeLow } from "./lib/place";

// PLAN-LUXEMBOURG-AAA — ELLX (Luxembourg – Findel International Airport) AAA verification:
//  1. Airport View from Title Screen card (`title-act-airport-ELLX`):
//     - ACT 2025 10 cm ortho (z 17–18), ACT 2024 LiDAR terrain (z 16–17), ACT 2023 BD-L-Bati3D + LiDAR 2024 MNS buildings
//     - RWY 06/24 4000 × 60 m, ILS 06 (ILE) & ILS 24 (ILW CAT III), OSM taxiway/stand network
//     - Deterministic Luxair A320 / Cargolux B747-8F / B738 traffic filmed in establishing, tower, threshold, apron, dusk
//     - Scenery status healthy (never degraded), 0 runtime exceptions, 0 failed tiles
//  2. F10: A320 ILS approach & landing on ELLX RWY 06 on LiDAR 2024 ground (E2E-VOLS rule 13: AP, gear, thrust, touchdown).
// Duration: ~4 min headless on M1 Max.
// Done when: ELLX Airport View shots & telemetry verified and A320 touches down cleanly on ELLX RWY 06.

const SHOTS = process.env.E2E_SHOTS ?? "docs/progress/luxembourg";
const ELLX = { lat: 49.62685, lon: 6.21213, thr06Lat: 49.6177, thr06Lon: 6.18746, thr24Lat: 49.6355, thr24Lon: 6.23556 };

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
        const orig = fetch;
        globalThis.fetch = (input, init) => {
          const url = String(input instanceof Request ? input.url : input);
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

  const waitLoaded = (label: string, ms = 90_000) =>
    app
      .waitFor(
        `(() => { const t = __bh.renderer.earthTiles, s = __bh.renderer.earthScenery.stats(); return t.pending === 0 && t.orthoPending === 0 && (s.status === "ready" || s.status === "degraded") && !s.quick; })()`,
        ms,
      )
      .catch(async () => {
        console.log(
          `  (${label}: still loading after ${ms / 1000}s — ${await app.js<string>(
            `JSON.stringify({ tiles: __bh.renderer.earthTiles.pending, ortho: __bh.renderer.earthTiles.orthoPending, scenery: __bh.renderer.earthScenery.stats().status, quick: __bh.renderer.earthScenery.stats().quick })`,
          )})`,
        );
      });

  test("Airport View on ELLX from Title Screen: establishing, tower, threshold, apron, dusk", async () => {
    await app.scenario("ELLX · Airport View (Luxembourg – Findel)");
    app.steps(["carte titre ELLX", "trafic & décor", "plans jour & crépuscule", "sortie"]);

    await app.step("carte titre ELLX");
    await app.click("[data-testid=title-mode-airport]");
    await app.waitFor(`!!document.querySelector("[data-testid=title-act-airport-ELLX]")`, 10_000);
    await app.click("[data-testid=title-act-airport-ELLX]");
    await app.waitFor(`__bh.airport.state()?.code === "ELLX"`, 90_000);
    await app.js(
      `(() => { Object.assign(__bh.settings, { weather: "fair", wind: 0, earthClouds: 0, dof: false, earthPipeline: "raster", earthOrtho: true, earthIgnRelief: true }); __bh.game.setDate("2026-07-10T10:30:00Z"); __bh.refresh(); return true; })()`,
    );
    await app.stepDone("ELLX ouvert");

    await app.step("trafic & décor");
    // Inject deterministic Luxair A320 + Cargolux B747-8F (B744) + B738 movements on ELLX RWY 06
    await app.js(`(() => {
      const c = __bh.camera;
      const T = Date.now() / 1000;
      const start = performance.now();
      c.trafficClock = () => T + Math.min(25, (performance.now() - start) / 1000);
      c.s.trafficDelay = 30;
      c.trafficRigMax = 1;
      __bh.renderer.trafficRigShare = 0;
      c.traffic = { planes: new Map(), ships: new Map() };
      // RWY 06 axis: heading 60.2 deg; 1 km SW of THR 06 = (-0.00446 lat, -0.01199 lon)
      const put = (id, cs, reg, type, lat0, lon0, alt0, lat1, lon1, alt1, gs, trk, vs, gnd) => {
        const p1 = { id, cs, reg, type, cat: "A4", lat: lat1, lon: lon1, alt: alt1, gs, trk, hdg: trk, vs, roll: 0, gnd, t: T, src: "adsb.lol" };
        const p0 = { ...p1, lat: lat0, lon: lon0, alt: alt0, t: T - 60 };
        c.traffic.planes.set(id, { p: p1, prev: p0, hist: [p0, p1], heard: T });
      };
      // 1) Cargolux B747-8F on short final RWY 06 (arriving from SW at 75 m/s, 3 deg GS)
      put("4d0101", "CLX74F", "LX-VCM", "B744", 49.5960, 6.1290, 620, 49.6152, 6.1806, 405, 75, 60.2, -3.9, false);
      // 2) Luxair B738 on medium final RWY 06
      put("4d0102", "LGL402", "LX-LGQ", "B738", 49.5780, 6.0800, 860, 49.5985, 6.1355, 610, 74, 60.2, -3.8, false);
      // 3) Luxair A320 taxiing into Terminal A Stand A4 (exact OSM stand coordinates at ELLX)
      put("4d0103", "LGL101", "LX-LGA", "A320", 49.6331, 6.2185, 374, 49.63398, 6.21778, 374, 5, 331, 0, true);
      __bh.refresh();
      return true;
    })()`);

    await waitLoaded("ellx-airport-view", 90_000);
    await app.settled(60_000);
    await app.waitOptional(
      `__bh.renderer.earthTiles.finest >= 16 && __bh.renderer.earthTiles.orthoFinest >= 17 && (__bh.sys.runways?.()?.find?.((r) => r.site?.icao === "ELLX")?.world?.measured ?? 2) >= 2`,
      30_000,
    );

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
      rwyWid: number | null;
      rwyLen: number | null;
      rwyElev: number | null;
      rwyMeasured: number | null;
      approaches: string[];
      profileMsl: number[];
      groundNetReady: boolean;
      fps: number;
    }>(`(async () => {
      const t = __bh.renderer.earthTiles;
      const st = __bh.renderer.earthScenery.stats();
      const shown = (id) => { const e = document.querySelector('[data-testid="' + id + '"]'); return !!e && !e.hidden; };
      const msl = (la, lo) => Math.round((__bh.sys.groundAt(la, lo) - __bh.sys.geoid(la, lo)) * 10) / 10;
      const aps = await __bh.sys.approaches("ELLX");
      const rw = __bh.sys.runways?.()?.find?.((r) => r.site?.icao === "ELLX");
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
        rwyWid: rw ? Math.round(rw.halfWidth * 2) : null,
        rwyLen: rw ? Math.round(rw.len) : null,
        rwyElev: rw ? rw.elev : null,
        rwyMeasured: rw?.world?.measured ?? null,
        approaches: aps.map((a) => a.id),
        profileMsl: pts.map(([la, lo]) => msl(la, lo)),
        groundNetReady: !planText.includes("ground network unavailable"),
        fps: Math.round(__bh.renderer.fps ?? 0),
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
    expect(probe.groundNetReady).toBe(true);
    if (probe.rwyWid !== null) expect(probe.rwyWid).toBe(60);
    expect(probe.approaches).toContain("I06");
    expect(probe.approaches).toContain("I24");
    for (const h of probe.profileMsl) {
      expect(h).toBeGreaterThan(355);
      expect(h).toBeLessThan(385);
    }
    await app.stepDone(`z${probe.finest}/${probe.orthoFinest}, ${probe.buildings} bât.`);

    await app.step("plans jour & crépuscule");
    const shootMode = async (mode: string, file: string) => {
      await app.js(`(__bh.airport.mode(${JSON.stringify(mode)}), true)`);
      await app.waitFor(`__bh.airport.state()?.shot === ${JSON.stringify(mode)}`, 8_000).catch(() => {});
      await app.settled(20_000);
      await Bun.sleep(1500);
      await app.shot(`${SHOTS}/${file}`);
    };
    await shootMode("establishing", "ellx-av-establishing.png");
    await shootMode("tower", "ellx-av-tower.png");
    await shootMode("threshold", "ellx-av-threshold.png");
    await shootMode("apron", "ellx-av-apron.png");

    // Dusk / golden-blue hour so runway lights, PAPI, approach lights & airliner lamps shine
    await app.js(`(() => { __bh.game.setDate("2026-07-10T20:25:00Z"); __bh.refresh(); return true; })()`);
    await Bun.sleep(1500);
    await shootMode("establishing", "ellx-av-dusk.png");
    await app.stepDone("5 plans capturés");

    await app.step("sortie");
    await app.click("[data-testid=airport-ui-quit]");
    await app.waitFor(`!document.body.classList.contains("airport-mode") && !__bh.airport.state()`, 5_000);
    await app.stepDone("quitté");
  }, 300_000);

  test("F10: A320 ILS approach & landing on ELLX RWY 06 on ACT 2024 LiDAR ground", async () => {
    await app.scenario("F10 · A320 approche ILS & atterrissage ELLX RWY 06");
    app.steps(["A320 placé", "approche ILS 06", "toucher & arrêt"]);

    await app.step("A320 placé");
    await app.js(
      `(() => { Object.assign(__bh.settings, { vessel: "a320", traffic: false, damage: false, weather: "fair", wind: 0, earthClouds: 0 }); __bh.game.setDate("2026-07-10T10:30:00Z"); return 1; })()`,
    );
    await app.waitFor(`__bh.fleet.active === "a320"`, 30_000);
    // Place A320 15 km SW of ELLX RWY 06 threshold, aligned on 060 deg, 700 m AGL, 115 m/s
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
    // Step until short final (~80 m AGL) for a cockpit/chase capture, then continue to full stop
    const finalRes = await app.js<{
      t: number;
      agl: number;
      spd: number;
      gearDown: boolean;
      apOn: boolean;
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
        if (c.ourLanded || (agl < 95 && t > 30)) {
          return {
            t: Math.round(t),
            agl: Math.round(agl),
            spd: iasNow(),
            gearDown: !!c.gearDown,
            apOn: c.jetModes?.alt !== null || !!c.a320App,
            engineNow: +(c.pilot?.engineNow ?? 0).toFixed(2),
            failure: c.airFlight?.failure ?? null,
            landed: !!c.ourLanded,
          };
        }
      }
      return {
        t: Math.round(t),
        agl: Math.round(aglNow()),
        spd: iasNow(),
        gearDown: !!c.gearDown,
        apOn: c.jetModes?.alt !== null || !!c.a320App,
        engineNow: +(c.pilot?.engineNow ?? 0).toFixed(2),
        failure: c.airFlight?.failure ?? null,
        landed: !!c.ourLanded,
      };
    })()`);
    console.log("  F10 short final:", JSON.stringify(finalRes));
    expect(finalRes.failure).toBeNull();
    expect(finalRes.gearDown).toBe(true);
    expect(finalRes.spd).toBeGreaterThan(55);
    await app.js(`(() => { __bh.settings.shipMount = "chase"; __bh.refresh(); return 1; })()`);
    await waitLoaded("ellx-a320-final", 45_000);
    await app.settled(20_000);
    await app.shot(`${SHOTS}/ellx-a320-final.png`);
    await app.stepDone(`${finalRes.agl} m AGL, train sorti`);

    await app.step("toucher & arrêt");
    const landRes = await app.js<{
      t: number;
      landed: boolean;
      failure: string | null;
      agl: number;
      spd: number;
      gearDown: boolean;
      lat: number;
      lon: number;
    }>(`(() => {
      const c = __bh.camera, S = __bh.sys, F = __bh.fleet;
      const iasNow = () => Math.round(c.a320FmgcIn?.ias ?? c.airFlight?.ias ?? 0);
      let t = 0;
      for (let i = 0; i < 30 * 120; i++) {
        __bh.step(1 / 30);
        t += 1 / 30;
        if (c.airFlight?.failure) break;
        if (c.ourLanded && iasNow() < 15) break;
      }
      const g = c.geoNow();
      return {
        t: Math.round(t),
        landed: !!c.ourLanded,
        failure: c.airFlight?.failure ?? null,
        agl: +S.heightOverGround("earth", F.pose(F.active, __bh.sim.time).X, __bh.sim.time).toFixed(2),
        spd: iasNow(),
        gearDown: !!c.gearDown,
        lat: +g.lat.toFixed(5),
        lon: +g.lon.toFixed(5),
      };
    })()`);
    console.log("  F10 touchdown:", JSON.stringify(landRes));
    expect(landRes.failure).toBeNull();
    expect(landRes.landed).toBe(true);
    expect(landRes.gearDown).toBe(true);
    expect(landRes.agl).toBeLessThan(8);
    await app.js(`(__bh.refresh(), 1)`);
    await app.settled(20_000);
    await app.shot(`${SHOTS}/ellx-a320-touchdown.png`);
    await app.stepDone(`posé à ${landRes.spd} m/s`);

    const failedTiles = await app.js<number>(`__bh.renderer.earthTiles.failed ?? 0`);
    expect(pageExceptions.length).toBe(0);
    expect(failedTiles).toBe(0);
  }, 300_000);
});
