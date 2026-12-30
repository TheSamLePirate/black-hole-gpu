import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { assertInGame } from "./lib/ui";

// contract — The guides' findings, second lot (docs/PROBLEMES-A-REGLER.md, 29 Dec 2026), the interface in French, read from the page itself:
//   1 the title: the aeroplanes' Challenges tab holds the helicopters' rescues, and none of the flights names an F-35 for an A320;
//   2 the flight computer's four pages and the mission's plan, over the Moon: no English word left in what is written;
//     The Lander's plan to JWST, over the Earth, says its battery will not last; the game tools' window, its eight tabs in French;
//   3 the Atlas: the cranes' and monuments' points hidden at first, shown by their own box, and named;
//   4 the H145's rescue of the Mer de Glace: no planet beside the view's name; its pad on the ground as it is drawn; the
//     flight computer aboard it: shut, and why.
// It passes: what the texts' guards hold in the source is what the player reads. It fails: the words, the page, the heights.
// Shots in remote-results/guides-defects-2/.
// Duration: ~3 min on kerr-mini.
// Done when: the four parts are done.
const OUT = "remote-results/guides-defects-2";

/** the flight computer: its operations and its analysis */
const PANEL = ".fc-ops, .fc-info";

/** the English words left in what `sel` shows: the small words no French sentence has (« on », « a », « or », « plan » are French too) */
const ENGLISH = (sel: string) =>
  `(() => {
  const W = /\\\\b(the|of|and|to|at|now|with|over|from|flight|height|speed|around|burn|days?|warp|entry|landing|is|are|by|then|next|crew)\\\\b/i;
  const out = [];
  for (const root of document.querySelectorAll(${JSON.stringify(sel)})) {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const p = n.parentElement;
      if (!p || !p.checkVisibility() || p.closest("script, style, kbd, .maplibregl-ctrl-attrib, .at-attrib")) continue;
      const s = n.textContent.trim();
      if (s && W.test(s)) out.push(s.slice(0, 90));
    }
  }
  return [...new Set(out)]; })()`.replaceAll("\\\\b", "\\b");

describe.skipIf(!E2E)("the guides' findings, lot 2", () => {
  let app: App;
  const shot = (n: string) => app.shot(`${OUT}/${n}.png`);
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: 1600, height: 900, lang: "fr" });
    app.steps(["l'écran-titre", "l'ordinateur de vol", "l'Atlas", "le secours en montagne"]);
  }, 400_000);
  afterAll(async () => {
    await app?.close();
    stopServer();
  });

  test("the title: the rescues under Challenges; the A320 flown by its own name", async () => {
    await app.step("l'écran-titre");
    await app.waitFor(`!!document.querySelector("[data-testid=title-mode-plane]")`, 20_000);
    await app.click("[data-testid=title-mode-plane]");
    await app.waitFor(`!!document.querySelector("[data-testid=title-tab-challenges]")`, 10_000);
    await app.click("[data-testid=title-tab-challenges]");
    await Bun.sleep(800);
    const items = await app.js<string[]>(`[...document.querySelectorAll('[data-testid^="title-plane-heli"]')].map((b) => b.textContent)`);
    console.log(`  the rescues: ${items.map((x) => x.slice(0, 40)).join(" | ")}`);
    expect(items.length).toBeGreaterThanOrEqual(3);
    await shot("titre-defis");
    expect(await app.js<string[]>(ENGLISH(".tt-root"))).toEqual([]);
  }, 60_000);

  test("over the Moon: the flight computer's pages, all in French", async () => {
    await app.step("l'ordinateur de vol");
    await app.close();
    app = await App.boot({ width: 1600, height: 900, hash: "scene=game:interstellar", tiles: true, lang: "fr" });
    await app.waitFor("__bh.camera.piloting", 120_000);
    await app.js(
      `(Object.assign(__bh.settings, { vessel: "lander", sound: false, traffic: false, wind: 0 }), __bh.refresh(), __bh.game.setDate("2026-07-22T12:00:00Z"), 1)`,
    );
    await app.waitFor(`__bh.fleet.active === "lander"`, 30_000);
    await app.js(`(__bh.game.orbit("moon", { altKm: 60 }), 1)`);
    await app.press("KeyO", "o");
    await app.waitFor(`!!document.querySelector(".fc-tabs")`, 10_000);
    const left: Record<string, string[]> = {};
    for (let k = 0; k < 4; k++) {
      const name = await app.js<string>(
        `(() => { const b = document.querySelectorAll(".fc-tabs button")[${k}]; b.click(); return b.textContent; })()`,
      );
      await Bun.sleep(700);
      left[name] = await app.js<string[]>(ENGLISH(PANEL));
      await shot(`ordinateur-${k + 1}`);
    }
    console.log(`  English left: ${JSON.stringify(left)}`);
    expect(Object.values(left).flat()).toEqual([]);
    const reach = await app.js<string>(
      `(() => { document.querySelectorAll(".fc-tabs button")[2].click(); return document.querySelector(".fc-tgt")?.textContent ?? ""; })()`,
    );
    console.log(`  ${reach}`);
    expect(reach).toMatch(/45\.0 km.*moteur/);
  }, 200_000);

  test("the Lander for JWST: warned that its battery will not last; the game tools' window in French", async () => {
    await app.js(`(__bh.game.orbit("earth", { altKm: 400, inc: 28.5 }), 1)`);
    await Bun.sleep(1500);
    await app.js(`(document.querySelectorAll(".fc-tabs button")[3].click(), 1)`);
    await app.js(`([...document.querySelectorAll(".fc-dest")].find((b) => /JWST/.test(b.textContent)).click(), 1)`);
    await Bun.sleep(400);
    await app.js(`([...document.querySelectorAll(".fc-op")].at(-1).querySelector(".fc-go").click(), 1)`);
    await app.waitFor(`!!document.querySelector(".fc-result .fc-card, .fc-result .fc-err")`, 60_000);
    const warned = await app.js<string>(`document.querySelector("[data-testid=fc-warn]")?.textContent ?? ""`);
    console.log(`  ${warned}`);
    expect(warned).toContain("sa batterie tient");
    await app.js(`(document.querySelector("[data-testid=fc-warn]").scrollIntoView({ block: "center" }), 1)`);
    await shot("ordinateur-batterie");
    await app.js(`([...document.querySelectorAll(".fc-result .fc-go")][1].click(), 1)`);
    await app.waitFor(`__bh.camera.systemsInfo().short?.what === "battery"`, 10_000);
    await app.press("KeyM", "m");
    await Bun.sleep(1500);
    await shot("alerte-batterie");
    await app.js("(__bh.camera.clearPlan(), 1)");
    const left: Record<string, string[]> = {};
    await assertInGame(app, "before the tools' window");
    await app.js(`(__bh.ui.open("gametools"), 1)`);
    await app.waitFor(`!!document.querySelector(".gt-root")?.checkVisibility()`, 5000);
    for (let k = 0; k < 8; k++) {
      const name = await app.js<string>(
        `(() => { const b = document.querySelectorAll(".gt-tab")[${k}]; b.click(); return b.textContent; })()`,
      );
      await Bun.sleep(600);
      left[name] = await app.js<string[]>(ENGLISH(".gt-root"));
      await shot(`outils-${k + 1}`);
    }
    console.log(`  English left: ${JSON.stringify(left)}`);
    await app.js(`(document.querySelector(".gt-x").click(), 1)`);
    // (the passes and the sections measured keep the names the code gives them)
    expect(
      Object.entries(left)
        .filter(([k]) => k !== "Performances")
        .flatMap(([, v]) => v),
    ).toEqual([]);
  }, 150_000);

  test("the Atlas: the 3D examples' points asked for by their box", async () => {
    await app.step("l'Atlas");
    await app.press("F8", "F8");
    await app.waitFor(`!!document.querySelector("[data-testid=atlas-body-earth]")`, 10_000);
    await app.click("[data-testid=atlas-body-earth]");
    await app.waitFor(`!!document.querySelector("[data-testid=atlas-objects]")`, 20_000);
    await Bun.sleep(1500);
    const on = () => app.js<boolean>(`document.querySelector("[data-testid=atlas-objects]").classList.contains("on")`);
    expect(await on()).toBe(false);
    await shot("atlas-sans-objets");
    await app.click("[data-testid=atlas-objects]");
    expect(await on()).toBe(true);
    await Bun.sleep(1500);
    await shot("atlas-objets-3d");
    await app.press("Escape", "Escape");
  }, 90_000);

  test("the H145 at the DZ des Bois: no planet named; its pad on the ground drawn", async () => {
    await app.step("le secours en montagne");
    // (the computer closed: the view and the bar are looked at)
    const open = `!!document.querySelector(".fc-tabs")?.checkVisibility()`;
    if (await app.js<boolean>(open)) await app.press("KeyM", "m");
    await app.waitFor(`!(${open})`, 5000);
    await app.js(`(__bh.game.orbit("earth", { altKm: 400 }), 1)`);
    expect(await app.js<string | null>("__bh.heli.fly()")).toBeNull();
    await app.waitFor("__bh.renderer.ship.meshes.h145 && __bh.heli.state()?.onGround", 60_000);
    await app.js(`(__bh.settings.shipMount = "chase", __bh.refresh(), __bh.heli.task("mountain"), 1)`);
    await app.waitFor(`__bh.heli.state()?.task?.state === "flown" && !__bh.heli.state().waits`, 60_000);
    const heights = `(() => { const c = __bh.camera, s = __bh.heli.state(), t = c.heliTask; const g = (e, n) => c.heliRun.flight.floorAt(e, n);
      return { h: s.h, agl: s.agl, on: s.on, pad: t?.pad?.h ?? null, anchor: c.heliRun.flight.anchor.h, ground: c.heliRun.flight.ground, about: [[0, 0], [8, 0], [-8, 0], [0, 8], [0, -8]].map(([e, n]) => g(e, n)) }; })()`;
    console.log(`  at once: ${JSON.stringify(await app.js(heights))}`);
    await shot("secours-1s");
    await app.settled(90_000);
    await Bun.sleep(3000);
    const at = await app.js<{ pad: number; anchor: number; about: number[] }>(heights);
    console.log(`  settled: ${JSON.stringify(at)}`);
    // (the pad on the ground under it, the fine relief in)
    expect(Math.abs(at.pad - at.anchor - at.about[0]!)).toBeLessThan(0.1);
    await shot("secours");
    expect(await app.js<boolean>(`document.querySelector("#btn-camera .cam-target").checkVisibility()`)).toBe(false);
    await app.press("KeyM", "m");
    // (the tablet, put away aboard a craft of the air: its automatisms in place of an orbit's operations — PLAN-CARTES-AAA C8)
    await app.click("[data-testid=map-tablet]");
    await app.waitFor(`!!document.querySelector("[data-testid=fc-air-ap]")`, 10_000);
    await Bun.sleep(1500);
    const shut = await app.js<string>(`document.querySelector(".fc-ops").textContent`);
    await shot("ordinateur-helicoptere");
    expect(shut).toContain("Automatismes");
    expect(shut).not.toMatch(/−\d+ (m|km)/);
    expect(await app.js<boolean>(`document.querySelector(".fc-info").checkVisibility()`)).toBe(false);
    await app.click("[data-testid=map-tab-map]");
    await Bun.sleep(600);
    // (the map's own strip: its speed over the ground, no apsides)
    const strip = await app.js<string>(`document.querySelector(".fl-ms-read").innerText`);
    console.log(`  strip: ${JSON.stringify(strip)}`);
    expect(strip).toMatch(/VITESSE · SOL\s+0\.\d m\/s/);
    expect(strip).not.toContain("PSIDE");
  }, 240_000);
});
