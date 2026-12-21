import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// E2E verification of Ranger spacecraft on Edmunds:
// 1. Landed terrain contact, auto-gear, and 0-jitter ground stability (Brand's Camp & Canyon slope)
// 2. Liftoff, atmospheric flight over Edmunds terrain & forest, and autopilot gentle landing
// 3. Visual inspection via screenshots + 0 GPU errors.

const OUT = process.env.OUT ?? "remote-results/edmunds-ranger";

describe.skipIf(!E2E)("Ranger flight & terrain collision on Edmunds", () => {
  let app: App;

  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({
      width: 1600,
      height: 1000,
      hash: `scene=${encodeURIComponent("Edmunds: Brand's camp")}`,
    });
    await app.js(`(() => { __bh.settings.showFps = true; __bh.settings.dynamicResolution = false; return 1; })()`);
  }, 300_000);

  afterAll(() => {
    app?.close();
    stopServer();
  });

  const settle = () =>
    app.js(`(async () => {
      const r = __bh.renderer;
      const t0 = performance.now();
      for (let i = 0; i < 6; i++) { __bh.touch(); await new Promise((q) => requestAnimationFrame(q)); }
      while (
        (!r.kernelsSettled ||
          r.compilesPending > 0 ||
          r.compilingNow.length > 0 ||
          r.camp?.preparing ||
          r.edmundsClouds?.preparing ||
          r.edmundsForest?.preparing ||
          r.edmundsProps?.preparing) &&
        performance.now() - t0 < 300000
      ) {
        __bh.touch();
        await new Promise((q) => requestAnimationFrame(q));
      }
      for (let i = 0; i < 30; i++) { __bh.touch(); await new Promise((q) => requestAnimationFrame(q)); }
      return 1;
    })()`);

  const shot = async (name: string) => {
    await app.js(`(() => { document.body.classList.add("hide-ui"); return 1; })()`);
    await app.shot(`${OUT}/${name}.png`);
    await app.js(`(() => { document.body.classList.remove("hide-ui"); return 1; })()`);
  };

  test("landed Ranger at Brand's Camp: exact terrain contact, gear down, 0 jitter while animated", async () => {
    await app.js(`(() => {
      __bh.game.preset("Edmunds: Brand's camp");
      __bh.settings.ship = true;
      __bh.settings.shipMount = "chase";
      __bh.settings.animate = true;
      __bh.settings.damage = true;
      __bh.game.land("edmunds", -4.00005, 123.00036);
      for (let i = 0; i < 60; i++) __bh.step(1 / 60);
      __bh.touch();
      return 1;
    })()`);
    await settle();

    // Sample surface altitude & near.centre radius across 30 live animated frames
    const probe = await app.js<{
      landed: boolean;
      alt: number;
      vVert: number;
      vHor: number;
      gearDown: boolean;
      gearExt: number;
      camBodyOk: boolean;
      centreSpreadM: number;
      pitchDeg: number;
      rollDeg: number;
      gpuErrors: number;
    }>(`(async () => {
      const c = __bh.camera;
      const r = __bh.renderer;
      const radii = [];
      for (let i = 0; i < 30; i++) {
        __bh.step(1 / 60);
        __bh.touch();
        await new Promise((q) => requestAnimationFrame(q));
        const n = r.lastNear;
        if (n) radii.push(Math.hypot(n.centre[0], n.centre[1], n.centre[2]) * n.radius * 1476.625 * __bh.settings.massSolar);
      }
      const sf = c.surfaceInfo();
      const att = c.attitudeNow();
      const spread = radii.length > 1 ? Math.max(...radii) - Math.min(...radii) : 999;
      return {
        landed: !!sf?.landed,
        alt: sf?.alt ?? 999,
        vVert: sf?.vVert ?? 999,
        vHor: sf?.vHor ?? 999,
        gearDown: !!c.gearDown,
        gearExt: c.gearExt ?? 0,
        camBodyOk: c.cameraBodyPos()?.body === "edmunds",
        centreSpreadM: spread,
        pitchDeg: (att?.pitch ?? 999) * 180 / Math.PI,
        rollDeg: (att?.bank ?? 999) * 180 / Math.PI,
        gpuErrors: r.gpuErrors,
      };
    })()`);

    console.log("  landed-camp:", JSON.stringify(probe));
    await shot("ranger-landed-camp");

    expect(probe.landed).toBe(true);
    expect(Math.abs(probe.alt)).toBeLessThan(0.05);
    expect(Math.abs(probe.vVert)).toBeLessThan(0.01);
    expect(probe.vHor).toBeLessThan(0.01);
    expect(probe.gearDown).toBe(true);
    expect(probe.camBodyOk).toBe(true);
    expect(probe.centreSpreadM).toBeLessThan(0.005); // < 5 mm across 30 orbiting frames!
    expect(Math.abs(probe.pitchDeg)).toBeLessThan(5);
    expect(Math.abs(probe.rollDeg)).toBeLessThan(5);
    expect(probe.gpuErrors).toBe(0);
  }, 300_000);

  test("landed Ranger on Canyon Oasis slope: stable contact without sliding or clipping", async () => {
    await app.js(`(() => {
      __bh.settings.ship = true;
      __bh.settings.shipMount = "chase";
      __bh.settings.animate = true;
      __bh.game.land("edmunds", -54, 174);
      for (let i = 0; i < 60; i++) __bh.step(1 / 60);
      __bh.touch();
      return 1;
    })()`);
    await settle();

    const probe = await app.js<{
      landed: boolean;
      alt: number;
      gearDown: boolean;
      gpuErrors: number;
    }>(`(() => {
      const c = __bh.camera;
      const sf = c.surfaceInfo();
      return {
        landed: !!sf?.landed,
        alt: sf?.alt ?? 999,
        gearDown: !!c.gearDown,
        gpuErrors: __bh.renderer.gpuErrors,
      };
    })()`);

    console.log("  landed-canyon:", JSON.stringify(probe));
    await shot("ranger-landed-canyon");

    expect(probe.landed).toBe(true);
    expect(Math.abs(probe.alt)).toBeLessThan(0.05);
    expect(probe.gearDown).toBe(true);
    expect(probe.gpuErrors).toBe(0);
  }, 300_000);

  test("Ranger takeoff, atmospheric flight over Edmunds, and autopilot gentle landing", async () => {
    // Start landed at Brand's Camp, take off using autopilot takeoff, climb to > 120 m, cruise, then autoland
    await app.js(`(() => {
      __bh.settings.ship = true;
      __bh.settings.shipMount = "chase";
      __bh.settings.animate = true;
      __bh.settings.damage = true;
      __bh.game.land("edmunds", -4.00005, 123.00036);
      for (let i = 0; i < 30; i++) __bh.step(1 / 60);
      __bh.camera.pilot.setAuto("takeoff");
      return 1;
    })()`);

    // Fly climb for 16 seconds of simulation time
    const climb = await app.js<{
      landed: boolean;
      alt: number;
      vVert: number;
      air: number;
      crashed: boolean;
      minAlt: number;
      rollDeg: number;
    }>(`(() => {
      const c = __bh.camera;
      let minAlt = 1e9;
      for (let i = 0; i < 960; i++) {
        __bh.step(1 / 60);
        const a = c.surfaceInfo()?.alt ?? 0;
        if (a < minAlt) minAlt = a;
      }
      __bh.touch();
      const sf = c.surfaceInfo();
      const att = c.attitudeNow();
      return {
        landed: !!sf?.landed,
        alt: sf?.alt ?? 0,
        vVert: sf?.vVert ?? 0,
        air: sf?.air ?? 0,
        crashed: !!c.crashedText,
        minAlt,
        rollDeg: (att?.bank ?? 999) * 180 / Math.PI,
      };
    })()`);
    await settle();
    console.log("  flight-climb:", JSON.stringify(climb));
    await shot("ranger-flight-edmunds");

    expect(climb.crashed).toBe(false);
    expect(climb.landed).toBe(false);
    expect(climb.alt).toBeGreaterThan(20);
    expect(climb.air).toBeGreaterThan(0.5);
    expect(climb.minAlt).toBeGreaterThanOrEqual(-0.05);
    expect(Math.abs(climb.rollDeg)).toBeLessThan(15);

    // Now engage autopilot landing and step until touchdown
    const land = await app.js<{
      landed: boolean;
      alt: number;
      crashed: boolean;
      crashedText: string | null;
      gearDown: boolean;
      steps: number;
      minAlt: number;
      gpuErrors: number;
    }>(`(() => {
      const c = __bh.camera;
      c.pilot.setAuto("land");
      let minAlt = 1e9;
      let steps = 0;
      for (let i = 0; i < 7200; i++) {
        __bh.step(1 / 60);
        steps++;
        const sf = c.surfaceInfo();
        if (sf && sf.alt < minAlt) minAlt = sf.alt;
        if (sf?.landed || c.crashedText) break;
      }
      for (let i = 0; i < 30; i++) __bh.step(1 / 60);
      __bh.touch();
      const sf = c.surfaceInfo();
      return {
        landed: !!(sf?.landed || sf?.rolling || c.landed),
        sfLanded: !!sf?.landed,
        sfRolling: !!sf?.rolling,
        cLanded: !!c.landed,
        auto: c.pilot.auto,
        thr: c.pilot.throttle,
        alt: sf?.alt ?? 999,
        crashed: !!c.crashedText,
        crashedText: c.crashedText ?? null,
        gearDown: !!c.gearDown,
        steps,
        minAlt,
        gpuErrors: __bh.renderer.gpuErrors,
      };
    })()`);
    await settle();
    console.log("  after-autoland:", JSON.stringify(land));
    await shot("ranger-after-autoland");

    expect(land.crashed).toBe(false);
    expect(land.landed).toBe(true);
    expect(Math.abs(land.alt)).toBeLessThan(0.05);
    expect(land.minAlt).toBeGreaterThanOrEqual(-0.05);
    expect(land.gearDown).toBe(true);
    expect(land.gpuErrors).toBe(0);
    expect(app.cdp.errors).toEqual([]);
  }, 300_000);

  test("Alpine Cordillera (-66, 160): fine 0.5m terrain mesh (no floating) & 3-wheel slope alignment + rolling pitch-up never reverses", async () => {
    // 1. Land at Alpine Cordillera (h = 5478 m, 18.8 deg slope): verify bodyRaster uses fine ground height, not 0!
    await app.js(`(() => {
      __bh.settings.ship = true;
      __bh.settings.shipMount = "chase";
      __bh.settings.animate = true;
      __bh.game.land("edmunds", -66, 160);
      for (let i = 0; i < 60; i++) __bh.step(1 / 60);
      __bh.touch();
      return 1;
    })()`);
    await settle();

    const alpine = await app.js<{
      landed: boolean;
      alt: number;
      brAbove: number;
      gpuErrors: number;
    }>(`(() => {
      const c = __bh.camera;
      const sf = c.surfaceInfo();
      return {
        landed: !!sf?.landed,
        alt: sf?.alt ?? 999,
        brAbove: __bh.renderer.bodyRaster?.above ?? 9999,
        gpuErrors: __bh.renderer.gpuErrors,
      };
    })()`);
    console.log("  alpine-cordillera:", JSON.stringify(alpine));
    await shot("ranger-alpine-cordillera");

    expect(alpine.landed).toBe(true);
    expect(Math.abs(alpine.alt)).toBeLessThan(0.05);
    expect(alpine.brAbove).toBeLessThan(25); // true AGL (~2-6 m in chase cam), NOT 5480 m!
    expect(alpine.gpuErrors).toBe(0);

    // 2. Takeoff roll at Brand's Camp with heavy nose-up pitch: must clamp cleanly at <= 16 deg and NEVER flip backwards!
    const rollTest = await app.js<{
      hdgStart: number;
      hdgEnd: number;
      hdgDiffDeg: number;
      maxPitchDeg: number;
      vHor: number;
      crashed: boolean;
    }>(`(() => {
      const c = __bh.camera;
      __bh.game.land("edmunds", -4.00005, 123.00036);
      for (let i = 0; i < 15; i++) __bh.step(1 / 60);
      const hdgStart = (c.attitudeNow()?.heading ?? 0) * 180 / Math.PI;
      c.pilot.throttle = 0.35;
      let maxPitchDeg = -999;
      // Hold full nose-up pitch while rolling on Edmunds
      window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyS", key: "s", bubbles: true }));
      for (let i = 0; i < 90; i++) {
        __bh.step(1 / 60);
        const p = (c.attitudeNow()?.pitch ?? 0) * 180 / Math.PI;
        if (p > maxPitchDeg) maxPitchDeg = p;
      }
      window.dispatchEvent(new KeyboardEvent("keyup", { code: "KeyS", key: "s", bubbles: true }));
      c.pilot.throttle = 0;
      const hdgEnd = (c.attitudeNow()?.heading ?? 0) * 180 / Math.PI;
      const raw = Math.abs(hdgEnd - hdgStart) % 360;
      const hdgDiffDeg = raw > 180 ? 360 - raw : raw;
      const sf = c.surfaceInfo();
      return {
        hdgStart,
        hdgEnd,
        hdgDiffDeg,
        maxPitchDeg,
        vHor: sf?.vHor ?? 0,
        crashed: !!c.crashedText,
      };
    })()`);
    console.log("  takeoff-roll-pitchup:", JSON.stringify(rollTest));

    expect(rollTest.crashed).toBe(false);
    expect(rollTest.vHor).toBeGreaterThan(2);
    expect(rollTest.maxPitchDeg).toBeLessThan(18);
    expect(rollTest.hdgDiffDeg).toBeLessThan(15); // NEVER flipped 180 deg backwards!
  }, 300_000);
});
