import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { deckHand } from "./lib/shuttle-deck";

// The Space Shuttle's five computers on its flight deck (docs/PLAN-NAVETTE-HELICOPTERES.md N27; their rules, their flights: the unit tests and
// the explorer) — class: contract. In the glide, the second one lost: its column lit on the status matrix (panel O1), the GPC light, its
// display crossed out; switched off by a mouse on panel O6, its display given to another on the keyboard. Then the four lost together: the
// alert, no display left but the backup's; its button clicked on the commander's hand controller: it flies, the instruments are back. On orbit,
// the flight given back to the primaries. What it learns: passing, the crew sees which computer is lost and can save the craft by hand;
// failing, a lamp, a display, a switch or the button.
// GPC_OUT (remote-results/shuttle-computers). Steps: 1 un calculateur perdu · 2 éteint à la main · 3 les quatre perdus · 4 le secours engagé ·
// 5 rendu en orbite. Duration: ~1 min 30 on the M1 Max.

const OUT = process.env.GPC_OUT ?? "remote-results/shuttle-computers";

describe.skipIf(!E2E)("the Shuttle's computers", () => {
  let app: App;
  const S = "fdm/jsbsim/systems/";
  const lamps = (re: string) =>
    app.js<string[]>(
      `Object.entries(__bh.shuttleDeck.props).filter(([k, v]) => /${re}/.test(k) && v === 1).map(([k]) => k.split("/").at(-1)).sort()`,
    );
  const five = () =>
    app.js<{ running: number[]; backup: boolean; fly: boolean; displays: (number | null)[]; votes: string[] }>(`__bh.game.backup()`);
  /** how much of a display's picture lies on its two diagonals' green: a big X, or not */
  const crossed = (n: string) =>
    app.js<number>(`(() => { const c = __bh.renderer.shuttleDu.canvasOf("${n}"), o = document.createElement("canvas"); o.width = o.height = 256;
      const x = o.getContext("2d"); x.drawImage(c, 0, 0, 256, 256); const d = x.getImageData(0, 0, 256, 256).data; let on = 0, all = 0;
      for (let k = 0; k <= 40; k++) { const t = k / 40; for (const X of [10 + 236 * t, 246 - 236 * t]) { const Y = 10 + 202.5 * t; all++; let m = 0;
        for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const q = 4 * ((Math.round(Y) + j) * 256 + Math.round(X) + i); m = Math.max(m, d[q + 1] - d[q]); }
        if (m > 60) on++; } } return on / all; })()`);
  const look = async (eye: number[], p: number[], name: string, fov: number) => {
    const d = p.map((x, k) => x - eye[k]!);
    await app.js(`(() => { __bh.settings.fov = ${fov}; __bh.camera.cabinCam.eye = ${JSON.stringify(eye)}; __bh.refresh(); return 1; })()`);
    await Bun.sleep(150);
    await app.js(
      `(__bh.camera.setLook(${(Math.atan2(-d[0]!, d[2]!) * 180) / Math.PI}, ${(Math.atan2(d[1]!, Math.hypot(d[0]!, d[2]!)) * 180) / Math.PI}), 1)`,
    );
    await Bun.sleep(700);
    await app.shot(`${OUT}/${name}.png`);
  };
  /** the hand controller's button from the seat; the overhead panel's switches */
  const SEAT = [0.45, 5.05, 11.9];
  const UNDER = [0.3, 4.95, 11.85];
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ hash: "scene=game:artemis", lang: "fr", width: 1440, height: 810, tiles: true });
    app.steps(["un calculateur perdu", "éteint à la main", "les quatre perdus", "le secours engagé", "rendu en orbite"]);
    await app.waitFor("__bh.camera.piloting", 30_000);
    await app.js(
      `(() => { Object.assign(__bh.settings, { vessel: "shuttle", dof: false, motionBlur: 0, dynamicResolution: false, pixelRatio: 1.5, cabinLight: 1 }); return 1; })()`,
    );
    await app.waitFor(`__bh.fleet.active === "shuttle" && !!__bh.renderer.ship.shuttle && !!__bh.renderer.ship.shuttleMaps`, 60_000);
    await app.js(
      `(() => { __bh.game.setDate("2026-06-21T17:30:00Z"); __bh.game.glideTo("Edwards", 60, 24, 420); __bh.settings.shipMount = "cabin"; __bh.refresh(); return 1; })()`,
    );
    await app.waitFor(`!!__bh.renderer.ship.deckMats && !!__bh.renderer.shuttleDu && !__bh.camera.mountAnim`, 60_000);
    await app.waitFor(`__bh.camera.orbiterInfo()?.phase === "entry"`, 20_000);
    await app.settled(60_000).catch(() => {});
    // (every display on the computers' pages: a processor each)
    await app.js(
      `(() => { const p = __bh.shuttleDeck.pages; for (const k of ["C1", "C3", "C4"]) p.mdu[k] = { show: "dps", menu: "dps" }; return 1; })()`,
    );
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("the second lost: its column lit, the GPC light, its display crossed out", async () => {
    await app.step("un calculateur perdu");
    const { displays } = deckHand(app, OUT);
    expect((await five()).running).toEqual([1, 2, 3, 4, 5]);
    expect(await lamps("cam-\\d")).toEqual([]);
    expect(await crossed("C4")).toBeLessThan(0.4);
    await app.js(
      `(() => { const c = __bh.camera, S = c.systemsOf("shuttle"); c.systemsFail("gpc"); const f = S.failures.at(-1); f.unit = 1; c.orbiter.state.dps.gpcs[1].dead = true; return 1; })()`,
    );
    await app.waitFor(`__bh.shuttleDeck.props["${S}cws/gpc-hardware-fault"] === 1`, 4000);
    expect(await lamps("cam-\\d")).toEqual(["cam-1-2", "cam-2-2", "cam-3-2", "cam-4-2"]);
    await Bun.sleep(600);
    expect(await crossed("C4")).toBeGreaterThan(0.95);
    expect(await crossed("C1")).toBeLessThan(0.4);
    await displays("1-ecrans");
    await look(UNDER, [0.475, 5.37, 12.41], "1-matrice", 24);
    await look([0, 5.05, 11.5], [-0.012, 4.84, 12.477], "1-poste", 60);
    expect(await app.js<string>(`document.body.innerText`)).toMatch(/CALCULATEUR EN PANNE/i);
    await app.stepDone("colonne 2 allumée");
  }, 90_000);

  test("switched off by the mouse on panel O6: its lamps out; its display given to another on the keyboard", async () => {
    await app.step("éteint à la main");
    const { go } = deckHand(app, OUT);
    await app.js(`(__bh.settings.fov = 45, __bh.refresh(), 1)`);
    await go("gpc-pwr2-cvr", UNDER);
    await go("gpc-pwr2", UNDER);
    await app.waitFor(`__bh.camera.systemsInfo().failures.length === 0`, 5000);
    expect(await lamps("cam-\\d")).toEqual([]);
    await app.waitFor(`!__bh.camera.orbiterInfo().lights.includes("gpc-hardware-fault")`, 3000);
    expect(await crossed("C4")).toBeGreaterThan(0.95);
    await app.js(`(() => { for (const k of ["GPC/CRT", "1", "2", "EXEC"]) __bh.shuttleDeck.pages.key(2, k); return 1; })()`);
    await Bun.sleep(600);
    expect(await crossed("C4")).toBeLessThan(0.4);
    // (its string stays lost until the orbit: nobody gives strings again in the air)
    expect(await app.js<boolean[]>(`__bh.game.backup().strings`)).toEqual([true, false, true, true]);
    await app.stepDone("éteint, écran rendu");
  }, 90_000);

  test("the four lost together: nothing flies, said; the backup's button on the hand controller: it does", async () => {
    await app.step("les quatre perdus");
    const { go, displays } = deckHand(app, OUT);
    await app.js(`(__bh.camera.systemsFail("gpcSet"), 1)`);
    await app.waitFor(`!__bh.game.backup().fly`, 3000);
    await app.waitFor(`/PLUS DE CALCULATEUR DE VOL/i.test(document.body.innerText)`, 3000);
    await Bun.sleep(400);
    await displays("3-ecrans");
    expect(await crossed("C1")).toBeGreaterThan(0.95);
    expect(await crossed("L1")).toBeGreaterThan(0.95);
    // (the backup's own)
    expect(await crossed("C3")).toBeLessThan(0.4);
    await app.shot(`${OUT}/3-perdus.png`);
    await app.stepDone("plus rien ne répond");
    await app.step("le secours engagé");
    await go("seat-cmd-joystick-button", SEAT);
    await app.waitFor(`__bh.game.backup().fly && __bh.game.backup().backup`, 3000);
    const F = await five();
    expect(F.running).toEqual([5]);
    expect(F.displays).toEqual([5, null, 5, null]);
    await Bun.sleep(600);
    expect(await crossed("L1")).toBeLessThan(0.4);
    expect(await crossed("C1")).toBeLessThan(0.4);
    expect(await lamps("bfc-light")).toEqual(["bfc-light-status"]);
    await displays("4-ecrans");
    await look([0, 5.05, 11.5], [-0.012, 4.84, 12.477], "4-secours", 60);
    expect(await app.js<number>(`__bh.camera.orbiter.effects.surfaces`)).toBe(1);
    await app.stepDone("calculateur 5 aux commandes");
  }, 90_000);

  test("on orbit, the engineer gives the flight back to the primaries", async () => {
    await app.step("rendu en orbite");
    await app.js(`(() => { __bh.game.orbit("earth", { altKm: 340, inc: 28.5, nu: 0 }); __bh.refresh(); return 1; })()`);
    // (its first step made: until then, a fresh orbiter of no phase yet)
    await app.waitFor(`__bh.camera.orbiter.state.phase === "orbit"`, 20_000);
    // (a new flight: its computers whole; the backup engaged again, by __bh)
    expect((await five()).running).toEqual([1, 2, 4]);
    await app.js(
      `(() => { for (const [k, v] of [["bus", 1], ["mode", 1]]) __bh.camera.orbiterSwitch("dps/gpc5-" + k + "-switch", v); return 1; })()`,
    );
    await Bun.sleep(300);
    expect(await app.js<boolean>(`__bh.game.backup(true).backup`)).toBe(true);
    await app.js(
      `(() => { const c = __bh.camera, S = c.systemsOf("shuttle"); for (let i = 0; i < 260; i++) c.orbiterStep(S, 1); return 1; })()`,
    );
    const F = await five();
    expect(F.backup).toBe(false);
    expect(F.running).toEqual([1, 2, 4]);
    expect(app.cdp.errors).toEqual([]);
    await app.stepDone("primaires rechargés");
  }, 60_000);
});
