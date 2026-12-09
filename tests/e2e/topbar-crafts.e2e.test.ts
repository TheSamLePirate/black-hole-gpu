import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { assertInGame } from "./lib/ui";

// One group per craft in the top bar (docs/PLAN-MENU-HAUT.md MH4; Sam's decision M1 of 9 Dec 2026) — class: contract.
// The F-35 placed in flight over the Alps (frozen, stepped by hand — E2E-VOLS: the craft switched and waited before it is
// placed), its bar's own chips clicked for real: AP engages the heading and altitude holds and lets them go, A/THR the
// speed, GEAR the gear. Each one's state is read from the craft (c.jetModes, c.gearDown), the chip lit with it. The
// spacecraft's HUD kind, SAS and relativistic clocks are not on its bar. Then the Ranger: its own group back, the
// aircraft's chips gone.
// What it learns: passing, the aircraft's chips act on the aircraft as their keys do and the bar shows each craft's own
// group; failing, which chip did nothing, or which piece of the other craft's group shows.
// Done when: the steps pass, 0 JS error. Duration: ~1 min.

const OUT = "remote-results/topbar-crafts";

describe.skipIf(!E2E)("topbar-crafts: one group per craft, the aircraft's chips act (MH4)", () => {
  let app: App;
  const log: Record<string, unknown> = {};
  const step = (n = 20) => app.js(`(() => { for (let i = 0; i < ${n}; i++) __bh.step(1 / 30); return 1; })()`);
  /** which chips and clocks the bar shows (drawn, not hidden) */
  const group = () =>
    app.js<Record<string, boolean>>(`(() => {
      const vis = (sel) => { const e = document.querySelector(sel); if (!e) return false; const r = e.getBoundingClientRect();
        return !e.hidden && !e.closest("[hidden]") && (r.width > 0 || e.classList.contains("tb-over")); };
      const o = {};
      for (const k of ["ap", "athr", "gear", "nav", "sas", "hudk", "hold", "auto"]) o[k] = vis("[data-testid=tb-chip-" + k + "]");
      o.tau = vis("#tb-clock-tau");
      return o; })()`);
  /** whether the chip lights (or goes out) within 3 s: the HUD redraws its text ten times a second, in real time — not
   *  on __bh.step —, so a reading taken at once sees the previous state */
  const lit = (k: string, on = true) =>
    app.waitFor(`${on ? "" : "!"}document.querySelector("[data-testid=tb-chip-${k}]")?.classList.contains("on")`, 3_000).then(
      () => on,
      () => !on,
    );
  /** the group once it settled (≤ 1 s: a craft changed, its pieces shown again at once — MH5's vacant groups refit then) */
  const groupSoon = async (ok: (g: Record<string, boolean>) => boolean) => {
    const until = Date.now() + 1_000;
    let g = await group();
    while (!ok(g) && Date.now() < until) {
      await Bun.sleep(100);
      g = await group();
    }
    return g;
  };
  const jet = () =>
    app.js<{ alt: number | null; hdg: number | null; spd: number | null; gear: boolean; airborne: boolean }>(
      `(() => { const c = __bh.camera; return { alt: c.jetModes.alt, hdg: c.jetModes.hdg, spd: c.jetModes.spd, gear: !!c.gearDown, airborne: !!c.airFlight.inAir }; })()`,
    );

  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: 1440, height: 900, hash: "scene=game:artemis", tiles: false });
    app.steps(["F-35 en vol au-dessus des Alpes", "Ses puces : AP, A/THR, TRAIN", "Le Ranger : son groupe à lui"]);
    app.estimate(70);
    await app.waitFor("__bh.camera.piloting && !__bh.menu.state().entry", 60_000);
    await assertInGame(app, "setup");
  }, 180_000);

  afterAll(() => {
    writeFileSync(`${OUT}/report.json`, JSON.stringify({ log, errors: app?.cdp.errors ?? [] }, null, 1));
    app?.close();
    stopServer();
  });

  test("1. the F-35 in flight: its own group on the bar", async () => {
    await app.step("F-35 en vol au-dessus des Alpes");
    await app.js(`(() => { __bh.freeze(true); __bh.settings.vessel = "f35"; __bh.settings.flightMode = "plane"; return 1; })()`);
    await step(5);
    await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
    await app.js(`(() => { __bh.game.flyAt(45.72, 6.5, 4800, 55, 180); return 1; })()`);
    await step(20);
    const j = await jet();
    const g = await groupSoon((x) => !!(x.ap && x.athr && x.gear && x.nav && !x.sas));
    log.f35 = { jet: j, group: g };
    await app.shot(`${OUT}/f35-bar.png`);
    expect(j.airborne).toBe(true);
    expect([g.ap, g.athr, g.gear, g.nav]).toEqual([true, true, true, true]);
    expect([g.sas, g.hudk, g.hold, g.auto, g.tau]).toEqual([false, false, false, false, false]);
    await app.stepDone(`en l'air, AP/A-THR/TRAIN/NAV montrés, SAS/HUD/horloges cachés`);
  }, 90_000);

  test("2. its chips act as their keys: AP, A/THR, GEAR", async () => {
    await app.step("Ses puces : AP, A/THR, TRAIN");
    const before = await jet();
    await app.click("[data-testid=tb-chip-ap]");
    await step();
    const apOn = await jet();
    const apLit = await lit("ap");
    await app.click("[data-testid=tb-chip-ap]");
    await step();
    const apOff = await jet();
    await app.click("[data-testid=tb-chip-athr]");
    await step();
    const athr = await jet();
    const athrLit = await lit("athr");
    await app.click("[data-testid=tb-chip-athr]");
    await step();
    const gear0 = (await jet()).gear;
    await app.click("[data-testid=tb-chip-gear]");
    await step();
    const gear1 = (await jet()).gear;
    log.chips = { before, apOn, apLit, apOff, athr, athrLit, gear0, gear1 };
    await app.shot(`${OUT}/f35-chips.png`);
    expect(apOn.alt !== null || apOn.hdg !== null).toBe(true);
    expect(apLit).toBe(true);
    expect(apOff.alt === null && apOff.hdg === null).toBe(true);
    expect(athr.spd).not.toBeNull();
    expect(athrLit).toBe(true);
    expect(gear1).toBe(!gear0);
    await app.stepDone(
      `AP ${apOn.alt ?? "—"} m · A/THR ${athr.spd ?? "—"} m/s · train ${gear0 ? "sorti" : "rentré"} → ${gear1 ? "sorti" : "rentré"}`,
    );
  }, 60_000);

  test("3. the Ranger: its own group back; no JS error", async () => {
    await app.step("Le Ranger : son groupe à lui");
    await app.js(`(() => { __bh.settings.vessel = "ranger"; return 1; })()`);
    await step(5);
    await app.waitFor(`__bh.fleet.active === "ranger"`, 30_000);
    await step(10);
    const g = await groupSoon((x) => !!(x.sas && x.hudk && x.tau && !x.ap));
    log.ranger = g;
    await app.shot(`${OUT}/ranger-bar.png`);
    expect([g.sas, g.hudk, g.tau]).toEqual([true, true, true]);
    expect([g.ap, g.athr, g.gear, g.nav]).toEqual([false, false, false, false]);
    expect(app.cdp.errors).toEqual([]);
    await app.stepDone("SAS, HUD, horloges ; plus d'AP/A-THR/TRAIN/NAV");
  }, 60_000);
});
