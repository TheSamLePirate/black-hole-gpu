import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// journey — The Endurance from 800 km over the Earth, by the flight computer's own window: to the Moon at 200 km (the window's own), then to JWST. Each planned
// by the buttons a player presses, its price read, flown whole — the burn of twenty minutes, the corrections, the arrival — and looked at
// (docs/PROBLEMES-A-REGLER.md, 29 Dec 2026: 8.18 km/s asked for the Moon, 7.7 for JWST, for 3.1 and 3.2).
// The page frozen and stepped by hand, so that weeks go by in a minute. Shots in remote-results/endurance-moon/.
// Duration: ~3 min on kerr-mini. Done when: in orbit about the Moon near 200 km, then beside JWST and holding; both prices as planned.
const OUT = "remote-results/endurance-moon";
const C = 299792458;

describe.skipIf(!E2E)("the Endurance to the Moon and to JWST, planned and flown in the game", () => {
  let app: App;
  const shot = (n: string) => app.shot(`${OUT}/${n}.png`);
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: 1920, height: 1080, hash: "scene=game:artemis", tiles: true, lang: "fr" });
    app.steps(["Lune : le plan", "Lune : le départ", "Lune : l'orbite", "JWST : le plan", "JWST : l'arrivée"]);
    await app.waitFor("__bh.camera.piloting", 120_000);
    await app.js(
      `(Object.assign(__bh.settings, { sound: false, traffic: false, dynamicResolution: false, showFps: false, spaceFailures: "off", autosave: false }), 1)`,
    );
  }, 400_000);
  afterAll(async () => {
    await app?.close();
    stopServer();
  });

  const look = async (n: string) => {
    await app.js("(__bh.touch(), 1)");
    await app.settled(40_000).catch(() => {});
    await Bun.sleep(1200);
    await shot(n);
  };
  const map = async (on: boolean) => {
    if ((await app.js<boolean>(`!!document.querySelector(".fc-root") && !document.querySelector(".fc-root").hidden`)) !== on)
      await app.press("KeyM");
    await Bun.sleep(1200);
  };
  const inOrbit = async () => {
    await app.js(
      `(__bh.freeze(false), Object.assign(__bh.settings, { vessel: "endurance", shipMount: "around", engine: "crew", crewG: 2 }), __bh.refresh(), 1)`,
    );
    await app.waitFor(`__bh.fleet.active === "endurance"`, 30_000);
    await app.js(`(__bh.game.orbit("earth", { altKm: 800, inc: 51.6 }), 1)`);
    await Bun.sleep(1500);
    await app.js("(__bh.freeze(true), 1)");
  };
  /** the mission planned by the window's buttons: what it says, and its departure's price [m/s] */
  const plan = async (dest: string, title: string) => {
    await app.js("(__bh.freeze(false), 1)");
    await map(true);
    await app.js(`(document.querySelectorAll(".fc-tabs button")[3].click(), 1)`);
    await Bun.sleep(400);
    await app.js(`(() => { const l = [...document.querySelectorAll(".fc-dest")], b = l.find((e) => /${dest}/i.test(e.textContent.trim()));
      if (!b) throw new Error("no destination: " + l.map((e) => e.textContent.trim()).join(" | ")); b.click(); return 1; })()`);
    await Bun.sleep(500);
    await app.js(`(() => { const r = [...document.querySelectorAll(".fc-op")].find((e) => e.querySelector(".fc-op-t")?.textContent.startsWith(${JSON.stringify(title)}));
      if (!r) throw new Error("no operation: " + [...document.querySelectorAll(".fc-op-t")].map((e) => e.textContent).join(" | ")); r.querySelector(".fc-go").click(); return 1; })()`);
    await app.waitFor(`!!document.querySelector(".fc-result .fc-card, .fc-result .fc-err")`, 60_000);
    await Bun.sleep(1500);
    const said = await app.js<string>(`document.querySelector(".fc-result").textContent.replace(/\\s+/g, " ").slice(0, 500)`);
    console.log(`  the plan: ${said}`);
    await look(`${dest.toLowerCase()}-plan`);
    await app.js(
      `([...document.querySelectorAll(".fc-result .fc-go")].find((b) => /PLAN/.test(b.textContent) && !/PLANIF/.test(b.textContent)).click(), 1)`,
    );
    await Bun.sleep(1500);
    await look(`${dest.toLowerCase()}-carte`);
    await map(false);
    return app.js<number>(`Math.hypot(...__bh.camera.plan.nodes[0].dv) * ${C}`);
  };
  /** flown on until a condition, the page's own frames in between (the planner's answers); where it got to */
  const fly = async (until: string, seconds: number) => {
    const end = Date.now() + seconds * 1000;
    let said = 0;
    for (;;) {
      const s = await app.js<{
        done: boolean;
        left: number;
        spent: number;
        auto: string;
      }>(`(async () => { const c = __bh.camera; const yes = () => !!(${until});
        for (let k = 0; k < 12 && !yes(); k++) { for (let i = 0; i < 10 && !yes(); i++) __bh.step(1 / 30); await new Promise((r) => setTimeout(r)); }
        return { done: yes(), left: c.plan.nodes.length, spent: Math.round(c.spent * ${C}), auto: c.pilot.auto }; })()`);
      if (s.done) return s;
      if (Date.now() > said) {
        said = Date.now() + 10_000;
        console.log(`    ${JSON.stringify(s)}`);
      }
      if (Date.now() > end) throw new Error(`not in ${seconds} s: ${until} — ${JSON.stringify(s)}`);
    }
  };
  /** on to the side of the orbit the Sun lights, the outside view turned until the Moon stands low behind the craft */
  const sunlit = async () => {
    await app.js("(__bh.camera.clearPlan(), 1)");
    const el = () =>
      app.js<number>(`(() => { const t = __bh.time(), M = __bh.sys.bodyState("moon", t).pos, S = __bh.sys.bodyState("sun", t).pos, X = __bh.fleet.pose("endurance", t).X;
        const a = X.map((x, i) => x - M[i]), b = S.map((x, i) => x - M[i]); return a.reduce((q, x, i) => q + x * b[i], 0) / Math.hypot(...a) / Math.hypot(...b); })()`);
    for (let k = 0; k < 60 && (await el()) < 0.6; k++)
      await app.js("((() => { __bh.settings.timeSpeed = 20; for (let i = 0; i < 30; i++) __bh.step(1 / 30); })(), 1)");
    console.log(`  the Sun over it: ${(await el()).toFixed(2)}`);
    await app.js(`(async () => { __bh.settings.fov = 50; const o = __bh.camera.outside; let best = { yaw: 0, pitch: 0, e: 1e9 };
      for (let pitch = -60; pitch <= 60; pitch += 20) for (let yaw = 0; yaw < 360; yaw += 20) {
        Object.assign(o, { yaw, pitch, dist: 170 }); __bh.step(1e-4); __bh.touch(); await new Promise((r) => requestAnimationFrame(r));
        const d = __bh.camera.flightInfo().dirs.radialIn; if (!d || d[2] <= 0.2) continue;
        const e = Math.hypot(d[0] / d[2], d[1] / d[2] + 0.55); if (e < best.e) best = { yaw, pitch, e }; }
      Object.assign(o, { yaw: best.yaw, pitch: best.pitch }); __bh.step(1e-4); return 1; })()`);
  };
  const spent = () => app.js<number>(`__bh.camera.spent * ${C}`);
  const go = async () => expect(await app.js<string | null>("(__bh.freeze(true), __bh.camera.fcExecute())")).toBeNull();

  test("to the Moon: some 3.1 km/s asked, that much burnt, in orbit at the height asked", async () => {
    await app.step("Lune : le plan");
    await inOrbit();
    const asked = await plan("Lune", "Vers ");
    expect(asked).toBeLessThan(3250);
    const s0 = await spent();
    await app.step("Lune : le départ");
    await go();
    await app.js(`(Object.assign(__bh.camera.outside, { yaw: 150, pitch: 12, dist: 190 }), 1)`);
    await fly(`c.nodeBurning && c.nodeDone * ${C} > 1500`, 120);
    await look("lune-depart");
    await fly(`!c.plan.nodes.some((n) => n.role === "depart")`, 60);
    const left = (await spent()) - s0;
    await app.step("Lune : l'orbite");
    await fly(`!c.plan.nodes.length`, 200);
    const h = await app.js<number>(
      `(() => { const t = __bh.time(); return __bh.sys.heightOverGround("moon", __bh.fleet.pose("endurance", t).X, t) / 1000; })()`,
    );
    await sunlit();
    await look("lune-orbite");
    const all = (await spent()) - s0;
    console.log(`  asked ${asked.toFixed(0)} m/s, burnt ${left.toFixed(0)} to leave, ${all.toFixed(0)} in all; ${h.toFixed(0)} km up`);
    expect(left).toBeLessThan(asked + 120);
    expect(all).toBeLessThan(4200);
    expect(Math.abs(h - 200)).toBeLessThan(30);
  }, 600_000);

  test("to JWST: the right day waited for, 3.2 km/s, beside it and holding", async () => {
    await app.step("JWST : le plan");
    await inOrbit();
    const asked = await plan("JWST", "Vers ");
    expect(asked).toBeLessThan(3300);
    const s0 = await spent();
    await go();
    await app.step("JWST : l'arrivée");
    await fly(`!c.plan.nodes.some((n) => n.role === "depart")`, 150);
    const left = (await spent()) - s0;
    await fly(`!c.plan.nodes.length`, 200);
    const end = await app.js<{ auto: string; target: string }>(`({ auto: __bh.camera.pilot.auto, target: String(__bh.settings.target) })`);
    console.log(
      `  asked ${asked.toFixed(0)} m/s, burnt ${left.toFixed(0)} to leave, ${((await spent()) - s0).toFixed(0)} in all; ${JSON.stringify(end)}`,
    );
    await look("jwst-arrivee");
    expect(left).toBeLessThan(asked + 120);
    expect(end.auto).toBe("keep");
  }, 600_000);
});
