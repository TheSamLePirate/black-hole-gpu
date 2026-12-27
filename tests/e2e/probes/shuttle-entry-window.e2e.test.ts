import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "../lib/app";
import { readPng } from "../lib/png";

// The Space Shuttle's night entry seen from its seats: the plasma swept up before the windshield, its light in the flight deck, in gusts —
// and the same moment from outside. The entry flown by its own autopilot from orbit to Mach 24.6, then Mach 21.
// Images: remote-results/shuttle-entry-window. Duration: ~2 min on the M1 Max.
// Done when: the windows' mean light at Mach 21 over three times the same view's with the plasma off (the witness), no page error.
const OUT = "remote-results/shuttle-entry-window";

describe.skipIf(!E2E)("the entry from the seats", () => {
  let app: App;
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ hash: "scene=game:artemis", width: 1280, height: 720, tiles: true });
    app.steps(["en orbite", "Mach 24,6", "Mach 21"]);
    await app.waitFor("__bh.camera.piloting", 60_000);
  }, 200_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });
  const until = async (mach: number) => {
    for (let k = 0; k < 80; k++) {
      const done = await app.js<boolean>(`(async () => { const c = __bh.camera; const done = () => c.entryRun?.phase === "entry" &&
        (c.airFlight.last?.out.mach ?? 99) < ${mach} && (c.airFlight.last?.h ?? 1e9) < 82e3;
        for (let i = 0; i < 600 && !done(); i++) { __bh.step(1 / 30); if (i % 60 === 59) await new Promise(requestAnimationFrame); } return done(); })()`);
      if (done) return;
    }
    throw new Error(`Mach ${mach} never reached`);
  };

  const steps = (n: number) =>
    app.js(`(async () => { for (let i = 0; i < ${n}; i++) { __bh.step(1 / 30); await new Promise(requestAnimationFrame); } return 1; })()`);
  /** the mean red of the forward window behind the head-up display, looking up (« haut ») */
  const windows = async () => {
    const file = `${OUT}/window.png`;
    await app.shot(file);
    const P = readPng(new Uint8Array(await Bun.file(file).arrayBuffer()));
    let sum = 0,
      n = 0;
    for (let y = Math.round(P.height * 0.78); y < P.height * 0.94; y += 2)
      for (let x = Math.round(P.width * 0.34); x < P.width * 0.44; x += 2, n++) sum += P.data[(y * P.width + x) * P.channels]!;
    return sum / n;
  };
  const seen: number[] = [];

  test("the plasma at the windows", async () => {
    await app.step("en orbite");
    await app.js(`(() => { __bh.setDate(Date.parse("2011-07-21T04:30:00Z")); Object.assign(__bh.settings, { damage: false, weather: "fair", sound: false, traffic: false });
      __bh.game.preset("Earth: the Space Shuttle, 340 km up"); return 1; })()`);
    await app.waitFor(`!!__bh.renderer.ship.meshes.shuttle`, 60_000);
    await app.settled(120_000);
    await app.js(`(() => { const c = __bh.camera; c.shuttleBay = false; __bh.settings.wind = 0; __bh.game.setDate("2011-07-21T04:00:00Z"); __bh.game.glideTo("Kennedy");
      const site = c.entrySite; c.pilot.setAuto("none"); __bh.game.orbit("earth", { altKm: 340, inc: 51.6, raan: 0, nu: 90 }); c.entrySite = site;
      c.setWarpAuthority?.(true); c.pilot.setAuto("entry"); return 1; })()`);
    await app.waitFor(`__bh.camera.entryRun?.phase === "wait"`, 30_000);
    await app.js(`(__bh.freeze(true), 1)`);
    for (const [k, mach] of [24.6, 21].entries()) {
      await app.step(k ? "Mach 21" : "Mach 24,6");
      await until(mach);
      await app.js(
        `(__bh.camera.setWarpAuthority?.(false), __bh.game.warp(1), __bh.settings.shipMount = "cockpit", __bh.refresh(), __bh.camera.viewReset?.(), 1)`,
      );
      for (const [n, yaw, pitch] of [
        ["avant", 12, -4],
        ["large", 20, 8],
        ["haut", 10, 30],
      ] as const) {
        await app.js(`(__bh.camera.setLook(${yaw}, ${pitch}), 1)`);
        await steps(n === "avant" ? 90 : 20);
        await app.shot(`${OUT}/${mach}-${n}.png`);
      }
      // (the same instant without the flames' image: what the windows show then — the witness)
      const lit = await windows();
      await app.js(`(__bh.renderer.ship.debugSkip.add("plume"), 1)`);
      await steps(3);
      const dark = await windows();
      await app.js(`(__bh.renderer.ship.debugSkip.delete("plume"), 1)`);
      console.log(`  Mach ${mach}: the windows ${lit.toFixed(1)}, without the plasma ${dark.toFixed(1)} (of 255)`);
      seen.push(lit / Math.max(dark, 1));
      await app.js(`(__bh.settings.shipMount = "around", __bh.refresh(), 1)`);
      await steps(10);
      console.log(`  outside: ${await app.js(`JSON.stringify([__bh.camera.outside, __bh.camera.s.viewDist, __bh.settings.shipMount])`)}`);
      await app.js(`(Object.assign(__bh.camera.outside, { yaw: 40, pitch: 8 }), 1)`);
      await steps(30);
      await app.shot(`${OUT}/${mach}-dehors.png`);
    }
    for (const r of seen) expect(r).toBeGreaterThan(3);
    expect(app.cdp.errors).toEqual([]);
  }, 400_000);
});
