import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { deckHand } from "./lib/shuttle-deck";

// The Space Shuttle's systems on its flight deck (docs/PLAN-NAVETTE-HELICOPTERES.md N10; their figures and their failures: the unit tests):
// what only the page shows. On orbit, an auxiliary power unit started by the mouse on panel R2, its pressure on the displays; a fuel cell
// lost: its bus's displays dark, the caution and warning lights, the master alarm's button lit then pressed, the alert in the head-up
// display; the bus tied on panel R1: the displays back. The systems computer's pages. In the glide, two hydraulic systems lost: the alert.
// SYS_OUT (remote-results/shuttle-systems). Duration: ~2 min on the M1 Max.
// Done when: every click has its effect, the dead bus's displays are black and come back, the pages carry their figures, no page error.

const OUT = process.env.SYS_OUT ?? "remote-results/shuttle-systems";

describe.skipIf(!E2E)("the Shuttle's systems", () => {
  let app: App;
  const S = "fdm/jsbsim/systems/";
  const prop = (k: string) => app.js<number>(`Number(__bh.shuttleDeck.props["${S}${k}"] ?? 0)`);
  const info = () => app.js<{ hydraulics: number; lights: string[]; alarm: boolean; mainVolts: number[] }>(`__bh.camera.orbiterInfo()`);
  /** the middle of a panel seen from a place of the cabin */
  const look = async (eye: number[], what: string, name: string, fov = 45) => {
    await app.js(`(() => { __bh.settings.fov = ${fov}; __bh.camera.cabinCam.eye = ${JSON.stringify(eye)}; __bh.refresh(); return 1; })()`);
    await Bun.sleep(150);
    await app.js(`(() => { const p = __bh.a320DeckAt("${what}").p, e = ${JSON.stringify(eye)}, d = p.map((x, k) => x - e[k]);
      __bh.camera.setLook(Math.atan2(-d[0], d[2]) * 180 / Math.PI, Math.atan2(d[1], Math.hypot(d[0], d[2])) * 180 / Math.PI); return 1; })()`);
    await Bun.sleep(700);
    await app.shot(`${OUT}/${name}.png`);
  };
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ hash: "scene=game:artemis", lang: "fr", width: 1440, height: 810, tiles: true });
    app.steps([
      "la navette en orbite",
      "un APU démarré à la souris",
      "une pile en panne",
      "les pages des systèmes",
      "recalée sur les étoiles",
      "en vol plané",
    ]);
    await app.step("la navette en orbite");
    await app.waitFor("__bh.camera.piloting", 30_000);
    await app.js(
      `(() => { Object.assign(__bh.settings, { vessel: "shuttle", dof: false, motionBlur: 0, dynamicResolution: false, pixelRatio: 1.5, cabinLight: 1 }); return 1; })()`,
    );
    await app.waitFor(`__bh.fleet.active === "shuttle" && !!__bh.renderer.ship.shuttle && !!__bh.renderer.ship.shuttleMaps`, 60_000);
    await app.js(`(() => { __bh.game.setDate("2026-06-21T17:00:00Z"); __bh.game.orbit("earth", { altKm: 340, inc: 28.5, nu: 0 });
      __bh.settings.shipMount = "cabin"; __bh.settings.fov = 60; __bh.refresh(); return 1; })()`);
    await app.waitFor(`!!__bh.renderer.ship.deckMats && !!__bh.renderer.shuttleDu && !__bh.camera.mountAnim`, 60_000);
    await app.settled(120_000);
    await app.stepDone("poste ouvert");
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("an auxiliary power unit started by the mouse: ready, running, its pressure on the display and to the surfaces", async () => {
    await app.step("un APU démarré à la souris");
    const { go } = deckHand(app, OUT);
    const right = [-0.55, 5.1, 11.75];
    expect((await info()).lights).toEqual([]);
    for (const k of ["boiler-n2-supply-1", "boiler-cntrl-pwr-1", "apu-ctrl-pwr-1", "apu-fuel-tk-vlv-1"]) await go(k, right);
    await app.waitFor(`Number(__bh.shuttleDeck.props["${S}apu/apu/apu-ready-to-start"]) === 1`, 4000);
    await go("apu-operate-1", right);
    // (its lever: OFF, START/RUN, INJECTOR COOL — turned to START/RUN)
    if ((await prop("apu/apu/apu-operate")) !== 1) await app.js(`(__bh.camera.orbiterSwitch("apu/apu/apu-operate", 1), 1)`);
    await go("hyd-main-pump-press-1", right);
    await app.waitFor(`__bh.camera.orbiterInfo().hydraulics === 1`, 30_000);
    await look(right, "apu-operate-1", "1-r2");
    await app.js(`(() => { __bh.shuttleDeck.pages.mdu.R1.show = "hyd"; return 1; })()`);
    await Bun.sleep(600);
    await look([-0.6, 5.15, 11.85], "R1-disp-pwr", "1-hyd", 60);
    expect((await info()).lights).toEqual([]);
    await app.stepDone("3 050 psi");
  }, 120_000);

  test("a fuel cell lost: its bus's displays dark, the lights, the alarm silenced on its button; the bus tied: they come back", async () => {
    await app.step("une pile en panne");
    const { go, displays } = deckHand(app, OUT);
    const mid = [0, 5.05, 11.7];
    // (its unit held to the first: the displays of main bus A — C1, C5, R1)
    await app.js(
      `(() => { const c = __bh.camera; c.systemsFail("fuelCell"); const f = c.systemsOf("shuttle").failures.at(-1); return 1; })()`,
    );
    await app.waitFor(`__bh.camera.orbiterInfo().lights.length > 0`, 4000);
    const unit = await app.js<number>(`__bh.camera.systemsOf("shuttle").failures.at(-1).unit`);
    const volts = (await info()).mainVolts;
    expect(volts[unit]).toBe(0);
    expect(volts.filter((v) => v > 26).length).toBe(2);
    await app.waitFor(`Number(__bh.shuttleDeck.props["${S}cws/master-alarm-cdr-on"]) === 1`, 4000);
    await look(mid, "button_master-alarm_cmd", "2-alarm", 60);
    await displays("2-displays-dark");
    const dark = [
      ["C1", "C5", "R1"],
      ["L2", "C2", "C4"],
      ["L1", "C3", "R2", "R11", "A6"],
    ][unit]!;
    /** the brightest point of a display's picture */
    const lit = (n: string) =>
      app.js<number>(`(() => { const c = __bh.renderer.shuttleDu.canvasOf("${n}"), o = document.createElement("canvas"); o.width = o.height = 64;
        const x = o.getContext("2d"); x.drawImage(c, 0, 0, 64, 64); const d = x.getImageData(0, 0, 64, 64).data; let m = 0;
        for (let i = 0; i < d.length; i += 4) m = Math.max(m, d[i], d[i + 1], d[i + 2]); return m; })()`);
    for (const n of dark) expect([n, (await lit(n)) < 20]).toEqual([n, true]);
    // (the alert in the head-up display: the failure's name)
    expect(await app.js<string>(`document.body.innerText`)).toMatch(/PILE À COMBUSTIBLE/i);
    await go("button_master-alarm_cmd", [0.6, 5.1, 11.9]);
    await app.waitFor(`!__bh.camera.orbiterInfo().alarm && Number(__bh.shuttleDeck.props["${S}cws/master-alarm-cdr-on"]) === 0`, 4000);
    // ---- panel R1, the ties: the dead bus with the next one
    const right = [-0.55, 5.1, 11.75];
    await go(`tie${unit}-switch`, right);
    await go(`tie${(unit + 1) % 3}-switch`, right);
    await app.waitFor(`__bh.camera.orbiterInfo().mainVolts.every((v) => v > 26)`, 5000);
    await go(`fc${unit}-valve`, right);
    await app.waitFor(`__bh.camera.systemsInfo().failures.length === 0`, 5000);
    await look(right, `tie${unit}-switch`, "2-r1");
    for (const n of dark)
      await app.waitFor(
        `(() => { const c = __bh.renderer.shuttleDu.canvasOf("${n}"), o = document.createElement("canvas"); o.width = o.height = 64;
        const x = o.getContext("2d"); x.drawImage(c, 0, 0, 64, 64); return x.getImageData(0, 0, 64, 64).data.some((v, i) => i % 4 < 3 && v > 60); })()`,
        5000,
      );
    await app.stepDone(`pile ${unit + 1}, bus couplé`);
  }, 120_000);

  test("the systems computer's seven pages", async () => {
    await app.step("les pages des systèmes");
    const { displays } = deckHand(app, OUT);
    await app.js(`(() => { const p = __bh.shuttleDeck.pages; for (const k of ["L1", "L2", "C1", "C3", "C4", "R2", "A6"]) p.mdu[k] = { show: "dps", menu: "dps" };
      ["66", "67", "68", "86"].forEach((s, i) => { p.key(i + 1, "SPEC"); for (const c of s) p.key(i + 1, c); p.key(i + 1, "PRO"); }); return 1; })()`);
    await Bun.sleep(900);
    await displays("3-pages-a");
    await app.js(`(() => { const p = __bh.shuttleDeck.pages; ["78", "79", "88", "23"].forEach((s, i) => { p.key(i + 1, "SPEC"); for (const c of s) p.key(i + 1, c);
      p.key(i + 1, "PRO"); }); return 1; })()`);
    await Bun.sleep(900);
    await displays("3-pages-b");
    expect(await app.js<string[]>(`__bh.shuttleDeck.pages.dps.map((d) => d.page)`)).toEqual(["sm", "sm2", "therm", "rcs"]);
    expect(app.cdp.errors).toEqual([]);
    await app.stepDone("sept pages");
  }, 60_000);

  test("its inertial units set right by the stars, from the wheel's order; the four pages of N34 as drawn", async () => {
    await app.step("recalée sur les étoiles");
    const { displays } = deckHand(app, OUT);
    await app.js(`(() => { const p = __bh.shuttleDeck.pages; for (const k of ["L1", "L2", "C1", "C3", "C4", "R2", "A6"]) p.mdu[k] = { show: "dps", menu: "dps" };
      ["21", "22", "94", "169"].forEach((s, i) => { p.key(i + 1, "SPEC"); for (const c of s) p.key(i + 1, c); p.key(i + 1, "PRO"); });
      p.key(3, "ITEM"); for (const c of "18-1200") p.key(3, c); p.key(3, "EXEC"); return 1; })()`);
    expect(await app.js<string[]>(`__bh.shuttleDeck.pages.dps.map((d) => d.page + d.message)`)).toEqual(["imu", "trk", "pdrs", "rms"]);
    expect(await app.js<number>(`__bh.game.arm().opr.end[0]`)).toBe(-1200);
    const said = await app.js<{ said: string; looking: boolean }>(`__bh.game.stars(true)`);
    expect(said.said).toMatch(/se tourne vers deux étoiles/);
    // (the ship turns there on its thrusters, a minute or two; stepped, not waited)
    const turned = await app.js<{ turning: number; table: string[] }>(`(async () => { __bh.freeze(true); const A = () => __bh.game.stars();
      for (let i = 0; i < 400 * 30 && !A().turning; i++) { __bh.step(1 / 30); if (i % 90 === 89) await new Promise((r) => requestAnimationFrame(r)); }
      const a = A(); __bh.freeze(false); return a; })()`);
    expect(turned.turning).toBeGreaterThan(0);
    expect(turned.table.length).toBeGreaterThanOrEqual(2);
    await Bun.sleep(900);
    await displays("3-pages-c");
    expect(app.cdp.errors).toEqual([]);
    await app.stepDone(turned.table.join(", "));
  }, 90_000);

  test("in the glide: three systems at once; two lost, the surfaces weaker, the alert said", async () => {
    await app.step("en vol plané");
    await app.js(`(() => { __bh.game.setDate("2026-06-21T17:30:00Z"); __bh.settings.shipMount = "cockpit"; __bh.settings.fov = 60;
      __bh.game.glideTo("Edwards", 40, 12, 300); __bh.refresh(); __bh.camera.viewReset?.(); return 1; })()`);
    await app.waitFor(`__bh.camera.orbiterInfo()?.phase === "entry" && __bh.camera.orbiterInfo().hydraulics === 3`, 20_000);
    await app.js(`(() => { for (const k of ["", "[1]"]) __bh.camera.orbiterSwitch("apu/apu" + k + "/apu-operate", 0); return 1; })()`);
    await app.waitFor(`__bh.camera.orbiter.effects.surfaces < 0.6 && __bh.camera.orbiterInfo().lights.includes("hyd-press")`, 30_000);
    await app.waitFor(`/PRESSION HYDRAULIQUE/i.test(document.body.innerText)`, 5000);
    await app.shot(`${OUT}/4-glide.png`);
    expect(app.cdp.errors).toEqual([]);
    await app.stepDone("un circuit sur trois");
  }, 90_000);
});
