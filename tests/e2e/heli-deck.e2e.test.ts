import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// contract — The H145's cockpit (docs/PLAN-NAVETTE-HELICOPTERES.md, H4), worked as a pilot works it: the pointer on its controls.
//   1 its mesh, its sheet, its six displays drawn; the pilot's seat, the panel, the overhead, the console: a picture each;
//   2 clicks (real mouse events): an overhead switch flips its system; a display's key turns its page; a navigator's glass, touched, its page;
//     an autopilot's knob, turned then pushed, holds its figure; an engine's main switch stops its engine; the tooltip names what is under it;
//   3 battery and generators off: every display dark but the standby one; the control system lets go;
//   4 by night: the legends lit.
// Shots in remote-results/heli-deck/. Duration: ~2 min on this Mac.
const OUT = "remote-results/heli-deck";

describe.skipIf(!E2E)("the H145's cockpit", () => {
  let app: App;
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: 1600, height: 900, hash: "scene=game:interstellar", tiles: true });
    app.steps(["le poste", "les commandes", "sans courant", "la nuit"]);
    await app.waitFor("__bh.camera.piloting", 60_000);
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });
  // (nobody at its sticks: north-west, away from the massif, over every summit on its way for ten minutes, its height held — at 2 600 m it
  // met the mountain as soon as the machine was slow: seen by Sam, 27 Dec 2026)
  const HIGH = "__bh.heli.air({ lat: 45.905, lon: 6.86, h: 3400, hdg: 330, speed: 45 }), __bh.heli.ap({ alt: 3400 })";
  const whole = async () => expect(await app.js<string | null>("__bh.camera.heliNow().lost")).toBeNull();
  /** the seat's look [°]: right, up; its field */
  const look = async (yaw: number, pitch: number, fov: number) => {
    await app.js(
      `(Object.assign(__bh.settings, { shipMount: "cockpit", shipLookYaw: ${yaw}, shipLookPitch: ${pitch} }), __bh.camera.setFov(${fov}), 1)`,
    );
    await Bun.sleep(900);
  };
  /** The look turned to a control's object, and where the pointer meets it on the page [px]. */
  const place = async (object: string) => {
    await app.js(`(() => {
      const m = __bh.renderer.ship.deckOf("h145"), k = m.objects.indexOf(${JSON.stringify(object)}), p = [0, 0, 0];
      let n = 0;
      for (let t = 0; t < m.triObj.length; t++) if (m.triObj[t] === k) for (let c = 0; c < 3; c++) { const v = 10 * m.idx[3 * t + c]; for (let a = 0; a < 3; a++) p[a] += m.verts[v + a]; n++; }
      const d = [p[0] / n + 0.385, p[1] / n - 1.5, p[2] / n - 2.02], D = 180 / Math.PI;
      __bh.camera.setLook(Math.atan2(-d[0], d[2]) * D, Math.atan2(d[1], Math.hypot(d[0], d[2])) * D + 9);
      __bh.camera.setFov(46);
      return 1;
    })()`);
    await Bun.sleep(900);
    return app.js<{ x: number; y: number } | null>(`(() => {
      const c = __bh.camera.cockpit.input, r = [...document.querySelectorAll("canvas")].sort((a, b) => b.width * b.height - a.width * a.height)[0].getBoundingClientRect();
      let best = null, far = 9;
      for (let j = -24; j <= 24; j++) for (let i = -24; i <= 24; i++) {
        const x = i * 0.0125, y = j * 0.02, t = c.target(x, y);
        const at = Math.hypot(x, y);
        if (t?.kind === "control" && c.lastHit.object === ${JSON.stringify(object)} && at < far) { far = at; best = { x: r.left + (x + 1) / 2 * r.width, y: r.top + (1 - y) / 2 * r.height }; }
      }
      return best;
    })()`);
  };
  /** (the page's own frames, not a time: a slow one under load missed the pointer) */
  const frames = () =>
    app.js("new Promise((done) => { let n = 4; const f = () => (--n ? requestAnimationFrame(f) : done(1)); requestAnimationFrame(f); })");
  const point = async (object: string, dx = 0, dy = 0) => {
    const p = await place(object);
    expect(p, `${object} not in view`).not.toBeNull();
    await app.mouse("move", p!.x + dx, p!.y + dy);
    await frames();
    return { x: p!.x + dx, y: p!.y + dy };
  };
  const click = async (object: string, dx = 0, dy = 0) => {
    const p = await point(object, dx, dy);
    await app.mouse("down", p.x, p.y);
    await app.mouse("up", p.x, p.y);
    await frames();
    await Bun.sleep(150);
  };
  const sys = <T>(js: string) => app.js<T>(`__bh.camera.heliRun.sys.${js}`);

  test("its panel, its displays", async () => {
    await app.step("le poste");
    // (taken once the ground under it is in: refused until then)
    await app.waitFor("(window.__why = __bh.heli.fly()) === null || (console.log(window.__why), false)", 60_000);
    await app.js(`(Object.assign(__bh.settings, { weather: "fair", wind: 0, shipMount: "cockpit" }), __bh.refresh(), 1)`);
    await app.waitFor("!!__bh.camera.flownHeli() && !!__bh.renderer.ship.deckMats && !!__bh.renderer.heliDu", 60_000);
    await app.js(`(__bh.game.setDate("2026-07-10T09:30:00Z"), ${HIGH}, 1)`);
    // (its flight settled: nine seconds of it)
    for (let k = 0; k < 9; k++) await Bun.sleep(1000);
    for (const [name, y, p, f] of [
      ["seat", -14, -8, 66],
      ["panel", -20, -20, 46],
      ["console", -52, -46, 50],
      ["overhead", -45, 62, 62],
      ["left", -75, -12, 66],
    ] as const) {
      await look(y, p, f);
      await app.shot(`${OUT}/${name}.png`);
    }
    for (const n of ["MFD0", "MFD1", "MFD2", "STBY", "GTN0", "GTN1"])
      await app
        .js(
          `(async () => { const c = __bh.renderer.heliDu.canvasOf("${n}"); const b = await c.convertToBlob(); window.__du = await new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); }); return 1; })()`,
        )
        .then(async () => {
          const url = await app.js<string>("window.__du");
          await Bun.write(`${OUT}/du-${n}.png`, Buffer.from(url.split(",")[1]!, "base64"));
        });
    await whole();
    await app.stepDone("5 vues, 6 écrans");
  }, 240_000);

  test("its controls, under the pointer", async () => {
    await app.step("les commandes");
    // (a page turned; the copilot's altimeter setting is the pilot's too)
    await click("mfd0.T4");
    expect(await app.js<string>("__bh.heliDeck.pages.mfd[0].page")).toBe("DMAP");
    await app.shot(`${OUT}/dmap.png`);
    await click("mfd0.T1");
    await click("mfd0.R2");
    expect(await sys<number>("sw.baro")).toBe(1014);
    // (an engine's main switch, its place in its tooltip)
    await point("main1");
    await app.shot(`${OUT}/tip.png`);
    await click("main1");
    expect(await sys<number>("sw.engine1")).toBe(0);
    expect(await app.js<boolean>("__bh.camera.heliNow().engines[0]")).toBe(false);
    await Bun.sleep(1500);
    await app.shot(`${OUT}/one-engine.png`);
    await click("main1");
    await click("main1");
    // (lit again on its starter: some ten seconds)
    await app.waitFor("__bh.camera.heliNow().engines[0]", 30_000);
    // (nobody at its sticks all that while: up again, clear of the relief)
    await app.js(`(${HIGH}, 1)`);
    // (the console: a figure turned on the autopilot's panel, pushed: held; a navigator's glass: its radio)
    const p = await point("hdg");
    for (let k = 0; k < 5; k++) await app.mouse("wheel", p.x, p.y, { deltaY: -100 });
    await Bun.sleep(200);
    const set = await app.js<number>("__bh.heliDeck.set.hdg");
    const was = await app.js<number>("__bh.camera.heliNow().heading");
    expect(Math.abs(((set - was + 540) % 360) - 180)).toBeGreaterThan(2);
    await click("hdg");
    expect(await app.js<number>("__bh.camera.heliNow().ap.hdg")).toBeCloseTo(set, 3);
    await app.shot(`${OUT}/held.png`);
    await click("knob");
    expect(await app.js<unknown>("__bh.camera.heliNow().ap")).toBeNull();
    // (the overhead)
    const light = await sys<number>("sw.cabinLights");
    await click("paxl.sw");
    expect(await sys<number>("sw.cabinLights")).toBe(1 - light);
    await whole();
    await app.stepDone("page, moteur, cap tenu, plafonnier");
    expect(app.cdp.errors).toEqual([]);
  }, 240_000);

  test("without current: the standby instrument alone; the control system lets go", async () => {
    await app.step("sans courant");
    await look(-20, -20, 46);
    await app.js(`(${HIGH}, 1)`);
    await app.js(`(["battery", "generator1", "generator2"].forEach((k) => __bh.heli.switch(k, 0)), 1)`);
    await app.waitFor("__bh.camera.heliNow().mode === 'off'", 20_000);
    await Bun.sleep(700);
    await app.shot(`${OUT}/dark.png`);
    const lit = await app.js<number[]>(
      `["MFD0", "MFD1", "STBY"].map((n) => { const c = __bh.renderer.heliDu.canvasOf(n), d = c.getContext("2d").getImageData(0, 0, 1024, 1024).data; let s = 0; for (let k = 0; k < d.length; k += 64) s += d[k + 2]; return s; })`,
    );
    expect(lit[0]).toBe(0);
    expect(lit[1]).toBe(0);
    expect(lit[2]).toBeGreaterThan(1000);
    await app.js(`(["battery", "generator1", "generator2"].forEach((k) => __bh.heli.switch(k, 1)), __bh.heli.mode("gtc"), ${HIGH}, 1)`);
    await whole();
    await app.stepDone("un seul instrument allumé");
  }, 120_000);

  test("by night: its legends lit", async () => {
    await app.step("la nuit");
    await app.js(`(__bh.game.setDate("2026-07-10T22:30:00Z"), 1)`);
    await look(-20, -20, 46);
    await Bun.sleep(2500);
    await app.shot(`${OUT}/night.png`);
    await look(-45, 62, 62);
    await app.shot(`${OUT}/night-overhead.png`);
    expect(await app.js<number>("__bh.heliDeck.props['heli/light']")).toBeGreaterThan(0.3);
    await whole();
    await app.stepDone("légendes allumées");
    expect(app.cdp.errors).toEqual([]);
  }, 120_000);
});
