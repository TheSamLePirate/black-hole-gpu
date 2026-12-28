import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// Contract — the Circuit Playground panel in the real page (docs/PLAN-PUPITRE-CPX.md), a board of its own code on a false serial port:
//   1 without a board nothing runs; the browser is asked for a port by a real click alone, on the panel's screen (Settings › Controls);
//   2 that screen: the board drawn, its lights lit; each craft's pages looked at, turned by a real click on B, nothing asked of the game;
//   3 in flight (the Ranger): A puts the SAS on and off as T does, the switch on « I watch » stops it, A5 A6 set the throttle, a long A lets
//     the hold go as Backspace; tilted under a finger on A7, it is a stick; the picture on the board follows the figures;
//   4 the cable out with a finger on it: the throttle stops there; back: taken up again by itself, its setting on.
// It passes: a player's hand on the board commands the craft by the keys' own ways, and nothing else does. It fails: the panel is cut from
// the game, or commands it without a hand.
// Shots in remote-results/pupitre/.
// Duration: ~40 s on this Mac.
// Done when: the four steps are done.
const OUT = "remote-results/pupitre";

describe.skipIf(!E2E)("the Circuit Playground panel in the page", () => {
  let app: App;
  const P = "__bh.pupitre";
  const phase = () => app.js<string>(`${P}.status().phase`);
  const said = () => app.js<{ act: string; how: string } | null>(`${P}.status().state?.said ?? null`);
  const press = async (c: string, ms = 120) => {
    await app.js(`(__cpx.finger("${c}", true), 1)`);
    await Bun.sleep(ms);
    await app.js(`(__cpx.finger("${c}", false), 1)`);
    await Bun.sleep(150);
  };
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    const b = await Bun.build({ entrypoints: [`${import.meta.dir}/lib/fake-cpx.ts`], target: "browser", format: "iife" });
    if (!b.success) throw new Error(b.logs.join("\n"));
    app = await App.boot({ hash: "scene=game:artemis", lang: "fr", width: 1440, height: 810, initScript: await b.outputs[0]!.text() });
    app.steps(["la carte demandée d'un clic", "l'écran, les appareils", "en vol", "le câble"]);
    await app.waitFor("__bh.camera.piloting", 30_000);
  }, 300_000);
  afterAll(async () => {
    await app?.close();
    stopServer();
  });

  test("nothing without a board; a click on its screen asks for one", async () => {
    app.step("la carte demandée d'un clic");
    expect(await app.js<unknown>(`[${P}.status().phase, ${P}.status().state, ${P}.test(), __cpx.asked()]`)).toEqual([
      "off",
      null,
      false,
      0,
    ]);
    const open = async (id: string) => {
      await app.waitFor(`!!document.querySelector("[data-testid=${id}]")`, 5_000);
      await Bun.sleep(350);
      await app.click(`[data-testid=${id}]`);
    };
    await app.press("Escape");
    await open("pause-group-settings");
    await open("pause-settings");
    await open("settings-tab-controls");
    await open("settings-pupitre");
    await app.waitFor(`!!document.querySelector("[data-testid=pupitre] .cpx")`, 5_000);
    // (the board drawn is there, the real one is not)
    expect(await phase()).toBe("off");
    await open("pupitre-connect");
    await app.waitFor(`${P}.status().phase === "live"`, 5_000);
    expect(
      await app.js<unknown>(
        `[__cpx.asked(), ${P}.status().board.version, document.querySelector("[data-testid=pupitre-status]").dataset.phase]`,
      ),
    ).toEqual([1, "1.0.0", "live"]);
    await app.shot(`${OUT}/connected.png`);
    // (a cold machine compiles behind the first keys)
  }, 120_000);

  test("each craft's pages on the board drawn, turned by a click; the game asked nothing", async () => {
    app.step("l'écran, les appareils");
    const text = (id: string) => app.js<string>(`document.querySelector("[data-testid=${id}]").textContent`);
    const ids = await app.js<string[]>(
      `[...document.querySelector("[data-testid=pupitre-show]").options].map((o) => o.value).filter(Boolean)`,
    );
    expect(ids.length).toBe(10);
    const before = await app.js<string>(`JSON.stringify([__bh.camera.pilot.sas, __bh.camera.pilot.throttle, __bh.camera.gearDown])`);
    const pages = new Set<string>();
    for (const id of ids) {
      await app.js(
        `((s) => { s.value = "${id}"; s.dispatchEvent(new Event("change")); return 1; })(document.querySelector("[data-testid=pupitre-show]"))`,
      );
      await Bun.sleep(250);
      pages.add(`${id} ${await text("pupitre-page")}`);
      const lit = await app.js<number>(
        `[...document.querySelectorAll(".cpx-led")].filter((l) => /[1-9]/.test(l.style.getPropertyValue("--led"))).length`,
      );
      expect([id, lit > 3]).toEqual([id, true]);
    }
    const was = await text("pupitre-page");
    await app.click(`[data-testid=pupitre] [data-contact="B"]`);
    await app.waitFor(`document.querySelector("[data-testid=pupitre-page]").textContent !== ${JSON.stringify(was)}`, 3_000);
    await Bun.sleep(900);
    await app.shot(`${OUT}/drone.png`);
    expect(pages.size).toBe(10);
    expect(await app.js<unknown>(`JSON.stringify([__bh.camera.pilot.sas, __bh.camera.pilot.throttle, __bh.camera.gearDown])`)).toBe(before);
  }, 40_000);

  test("in flight, the board's hand is the keys'", async () => {
    app.step("en vol");
    // (the panel's screen, the settings, the pause: back one at a time)
    for (const id of ["pupitre", "settings", "pause"]) {
      await app.press("Escape");
      await app.waitFor(`!document.querySelector("[data-testid=${id}]")`, 5_000);
      await Bun.sleep(350);
    }
    await app.waitFor(`${P}.status().state?.mode === "cruise"`, 5_000);
    expect(await app.js<unknown>(`${P}.status().phase`)).toBe("live");
    await app.js(`(${P}.page("attitude"), 1)`);
    const sas = () => app.js<boolean>("__bh.camera.pilot.sas");
    const s0 = await sas();
    await press("A");
    expect([await sas(), await said()]).toEqual([!s0, { act: "SAS", how: "taken" }]);
    await app.js("(__cpx.board.fingers.left = true, 1)");
    await Bun.sleep(150);
    await press("A");
    expect([await sas(), (await said())!.how]).toEqual([!s0, "watching"]);
    await app.js("(__cpx.board.fingers.left = false, 1)");
    await Bun.sleep(150);
    // (the throttle by A6, held)
    await app.js(`(__bh.camera.pilot.throttle = 0, ${P}.page("thrust"), 1)`);
    await press("A6", 1000);
    const th = await app.js<number>("__bh.camera.pilot.throttle");
    expect(th).toBeGreaterThan(0.1);
    // (its left half, the thrust, lit from the bottom: LED 4 brighter than LED 0)
    await Bun.sleep(900);
    const ring = await app.js<number[]>("__cpx.look()");
    expect(ring[4 * 3]!).toBeGreaterThan(ring[0]! + 60);
    await app.js(`(__bh.camera.pilot.hold = "prograde", __bh.camera.pilot.throttle = 0, 1)`);
    await press("A", 750);
    expect(await app.js<unknown>(`__bh.camera.pilot.hold`)).toBe("none");
    // (at rest: while an answer is waited for, every beat reads the whole)
    await Bun.sleep(4000);
    console.log(`panel: ${(await app.js<number>(`${P}.status().costMs`)).toFixed(3)} ms a beat, twenty a second`);
    // (the board tilted, its option on: a stick among the player's own, only under the finger)
    const roll = () => app.js<number>("__bh.camera.padControls.last?.commands.axes.roll ?? 0");
    await app.js(`(__bh.game.set("pupitreTilt", true), __cpx.finger("A7", true), 1)`);
    await Bun.sleep(300);
    await app.js("(__cpx.board.fingers.ax = -45, 1)");
    await Bun.sleep(300);
    expect(await roll()).toBeGreaterThan(0.4);
    await app.js(`(__cpx.finger("A7", false), 1)`);
    await Bun.sleep(250);
    expect(await roll()).toBe(0);
    await app.js(`(__bh.game.set("pupitreTilt", false), (__cpx.board.fingers.ax = 0), 1)`);
    await app.shot(`${OUT}/flight.png`);
  }, 40_000);

  test("the cable out under a finger, then back", async () => {
    app.step("le câble");
    const T = () => app.js<number>("__bh.camera.pilot.throttle");
    await app.js(`(${P}.page("thrust"), __cpx.finger("A6", true), 1)`);
    await Bun.sleep(700);
    await app.js("(__cpx.pull(), 1)");
    await app.waitFor(`${P}.status().phase === "off"`, 3_000);
    const t = await T();
    await Bun.sleep(800);
    expect(await T()).toBe(t);
    // (the finger still there when it comes back: it orders nothing until it is lifted)
    await app.js(`(__bh.game.set("pupitre", true), __cpx.plugged(), 1)`);
    await app.waitFor(`${P}.status().phase === "live"`, 4_000);
    await Bun.sleep(800);
    expect(await T()).toBe(t);
    await app.js(`(__cpx.finger("A6", false), 1)`);
    await press("A5", 120);
    expect(await T()).toBeLessThan(t);
    await app.js(`(__bh.camera.pilot.throttle = 0, __bh.game.set("pupitre", false), 1)`);
  }, 30_000);
});
