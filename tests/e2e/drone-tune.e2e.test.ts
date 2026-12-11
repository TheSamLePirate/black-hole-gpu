import { afterAll, expect, test } from "bun:test";
import { mkdirSync, readFileSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { assertInGame } from "./lib/ui";

// journey — The drone's settings in the real page (PLAN-DRONE-SIM-AAA DS6, DSIM-6), by the player's own entries:
//   - the drone taken at Le Bourget, armed; Paramètres opened on its Controls tab (the game held while it is up — its own rule:
//     the flight takes a setting at its next step, once the screen is closed);
//   - « Roll: Rate / max » stepped up by the → key on its row: the curve drawn in the explanation changes; the screen closed, the
//     drone flies that curve — its full-stick rate, `__bh.drone.state().tuning`, the one drawn —, armed still;
//   - the rates' kind stepped on its row: drawn, then flown, the same;
//   - the dry mass stepped: pending (an airframe's number), still the 5″'s mass flown, taken by the relaunch;
//   - the profiles' screen: the settings kept under a typed name; a real `diff all` printed by Betaflight's SITL pasted and
//     taken — its PIDs, rates, kind, gyro filter the drone's, the airframe kept, what the game does not model said (debug_mode)
//     and kept on screen —; written back as a diff; flown once the screen is closed (850 °/s); back to the defaults (pressed
//     twice); the profile taken back.
// Steps: 1 boot · 2 rates · 3 airframe · 4 profiles and diff. Shots in remote-results/drone-tune/.
// Duration: ~2 min on this Mac (Le Bourget from the e2e cache). Done when: the four steps' checks said and none failed.
afterAll(stopServer);

const OUT = "remote-results/drone-tune";
const DIFF = readFileSync("tests/fixtures/dronesim/betaflight-diff-all.txt", "utf8");

interface St {
  armed: boolean;
  tuning: { ratesType: string; maxRateDps: number[]; loopKhz: number; massG: number };
  tuningPending: boolean;
}

test.skipIf(!E2E)(
  "the drone's settings by the player: a rate stepped, its curve drawn then flown, an airframe's number at the relaunch, a profile kept, Betaflight's diff pasted",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const problems: string[] = [];
    const check = (ok: boolean, what: string) => {
      console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`);
      if (!ok) problems.push(what);
      return ok;
    };
    const app = await App.boot({ width: 1280, height: 800, hash: "scene=game:artemis", tiles: true });
    app.steps(["1 · démarrage", "2 · rates", "3 · châssis", "4 · profils et diff"]);
    const state = () => app.js<St>("(__bh.touch(), __bh.drone.state())");
    const S = (k: string) => app.js<unknown>(`__bh.settings[${JSON.stringify(k)}]`);
    const frames = (n = 4) =>
      app.js(
        `new Promise((ok) => { let k = ${n}; const f = () => (--k <= 0 ? ok(true) : requestAnimationFrame(f)); requestAnimationFrame(f); })`,
      );
    const row = (key: string) => `[data-testid=settings] [data-key="${key}"]`;
    /** a row focused and stepped by the → key `n` times */
    const step = async (key: string, n = 1) => {
      await app.js(`(document.querySelector(${JSON.stringify(row(key))}).focus(), true)`);
      for (let i = 0; i < n; i++) await app.press("ArrowRight");
      await frames();
    };
    const curveMax = () =>
      app.js<number[]>(
        `(document.querySelector("[data-testid=drone-rates-curve]")?.dataset.max ?? "").split(",").filter(Boolean).map(Number)`,
      );
    /** Paramètres opened on its Controls tab */
    const openControls = async () => {
      await assertInGame(app, "before Paramètres");
      const r = await app.js<{ ok: boolean; refused?: string }>(
        `(() => { const r = __bh.ui.open("player-settings"); return { ok: r.ok, refused: r.refused }; })()`,
      );
      check(r.ok, `Paramètres opened (${r.refused ?? "ok"})`);
      await app.waitFor(`!!document.querySelector("[data-testid=settings]")`, 10_000);
      await app.click("[data-testid=settings-tab-controls]");
      await app.waitFor(`!!document.querySelector(${JSON.stringify(row("droneRollRate"))})`, 5_000);
    };
    /** the screen closed by Escape (back to the root, then out), the game running again a few frames */
    const close = async () => {
      for (let i = 0; i < 4 && (await app.js<boolean>(`!!document.querySelector("[data-testid=settings]")`)); i++)
        await app.press("Escape");
      await app.waitFor(`!document.querySelector("[data-testid=settings]")`, 5_000);
      await frames(10);
    };
    try {
      // ---------------------------------------------------------------- 1
      await app.step("1 · démarrage");
      await app.js(`(() => { Object.assign(__bh.settings, { earthPipeline: "raster", dof: false, motionBlur: 0, wind: 0,
        weather: "fair", damage: false });
      __bh.drone.resetTuning();
      __bh.game.setDate("2026-06-21T10:00:00Z"); __bh.settings.animate = true; __bh.settings.vessel = "f35"; __bh.touch(); return 1; })()`);
      await app.waitFor(`(__bh.touch(), __bh.fleet.active === "f35")`, 20_000);
      await app.js(`(() => { __bh.game.lineUp("Paris – Le Bourget"); __bh.touch(); return 1; })()`);
      await app.dataSettled("Le Bourget's ground", { maxMs: 90_000 });
      const took = await app.js<string | null>("__bh.drone.fly()");
      check(took === null, `the drone taken (${took ?? "done"})`);
      await app.waitFor(`(__bh.touch(), __bh.fleet.active === "drone")`, 10_000);
      await app.waitOptional(`(__bh.touch(), !__bh.drone.state().armingDisabled.includes("BOOTGRACE"))`, 15_000);
      await app.js("(__bh.drone.arm(true), true)");
      const armed = await app.waitOptional("(__bh.touch(), __bh.drone.state().armed)", 3_000);
      check(armed !== null, "armed");
      await app.stepDone("drone pris et armé au Bourget");

      // ---------------------------------------------------------------- 2
      await app.step("2 · rates");
      const r0 = (await state()).tuning.maxRateDps[0]!;
      await openControls();
      await step("droneRollRate", 3);
      const set = (await S("droneRollRate")) as number;
      const drawn = (await curveMax())[0] ?? Number.NaN;
      check(set > 67, `→ ×3 on « Roll: Rate / max »: 67 → ${set}`);
      check(Math.abs(drawn - 10 * set) < 0.5, `its curve drawn at once: ${drawn} °/s at full stick (Actual: max ×10)`);
      await app.shot(`${OUT}/rates-courbe.png`);
      await close();
      const flown = (await state()).tuning.maxRateDps[0]!;
      check(Math.abs(flown - drawn) < 0.06 && r0 < 680, `flown once closed, the curve drawn: ${r0.toFixed(0)} → ${flown.toFixed(1)} °/s`);
      check((await state()).armed, "armed all along (taken in flight, nothing reset)");
      // (the kind: Actual → the next — drawn, then flown)
      await openControls();
      await step("droneRatesType");
      const kind = await S("droneRatesType");
      const drawn2 = (await curveMax())[0] ?? Number.NaN;
      await close();
      const st2 = await state();
      check(kind !== "actual" && st2.tuning.ratesType === kind, `the kind changed: ${kind}, flown ${st2.tuning.ratesType}`);
      check(
        Math.abs(drawn2 - st2.tuning.maxRateDps[0]!) < 0.06,
        `its curve the flown one (${drawn2} / ${st2.tuning.maxRateDps[0]!.toFixed(1)} °/s)`,
      );
      await app.stepDone(`roulis ${flown.toFixed(0)} °/s, courbe = vol`, problems.length === 0);

      // ---------------------------------------------------------------- 3
      await app.step("3 · châssis");
      await openControls();
      await step("droneDryMassG", 2);
      const m = (await S("droneDryMassG")) as number;
      const st3 = await state();
      check(
        m > 441 && st3.tuningPending && st3.tuning.massG === 650,
        `the mass set (${m} g dry): pending, still ${st3.tuning.massG} g flown`,
      );
      await app.js("(__bh.drone.relaunch(), true)");
      await frames();
      const st3b = await state();
      check(!st3b.tuningPending && st3b.tuning.massG === m + 209, `relaunched: ${st3b.tuning.massG} g, nothing pending`);
      await app.stepDone(`masse ${st3b.tuning.massG} g à la relance`, problems.length === 0);

      // ---------------------------------------------------------------- 4
      await app.step("4 · profils et diff");
      await app.click("[data-testid=settings-drone-profiles]");
      await app.waitFor(`!!document.querySelector("[data-testid=drone-profiles]")`, 5_000);
      await app.js(`(document.querySelector("[data-testid=drone-profiles-name]").focus(), true)`);
      await app.type("Mon freestyle");
      await app.click("[data-testid=drone-profiles-save]");
      await frames();
      const names = await app.js<string[]>("__bh.drone.profiles()");
      check(names.includes("Mon freestyle"), `the profile kept: ${names.join(", ")}`);
      check(await app.js<boolean>(`!!document.querySelector('[data-testid="drone-profiles-take-Mon freestyle"]')`), "listed on the screen");
      // (Betaflight's own diff all, pasted)
      await app.js(`(document.querySelector("[data-testid=drone-profiles-diff]").focus(), true)`);
      await app.type(DIFF);
      await app.click("[data-testid=drone-profiles-diff-take]");
      await frames();
      const got = await app.js<Record<string, unknown>>(
        `({ p: __bh.settings.droneRollP, d: __bh.settings.droneRollD, f: __bh.settings.dronePitchF, rate: __bh.settings.droneRollRate, rc: __bh.settings.droneRollRcRate, kind: __bh.settings.droneRatesType, gyro: __bh.settings.droneGyroLpfHz, mass: __bh.settings.droneDryMassG })`,
      );
      check(
        got.p === 52 && got.d === 38 && got.f === 140 && got.rate === 85 && got.rc === 12 && got.kind === "actual" && got.gyro === 300,
        `the SITL's diff taken: ${JSON.stringify(got)}`,
      );
      check(got.mass === m, "the airframe kept (not Betaflight's)");
      const report = await app.js<string>(`document.querySelector("[data-testid=drone-profiles-report]")?.textContent ?? ""`);
      check(/debug_mode/.test(report), `what the game does not model said and kept on screen (« ${report.slice(0, 80)} »)`);
      await app.shot(`${OUT}/diff-pris.png`);
      await app.click("[data-testid=drone-profiles-diff-export]");
      await frames();
      const out = await app.js<string>(`document.querySelector("[data-testid=drone-profiles-diff-out]")?.textContent ?? ""`);
      check(
        /set p_roll = 52/.test(out) && /set roll_srate = 85/.test(out),
        "written back as a diff (set p_roll = 52, set roll_srate = 85)",
      );
      await close();
      const st4 = await state();
      check(Math.abs(st4.tuning.maxRateDps[0]! - 850) < 0.5, `flown once closed: roll ${st4.tuning.maxRateDps[0]!.toFixed(1)} °/s`);
      // (back to the defaults: twice; the profile taken back)
      await openControls();
      await app.click("[data-testid=settings-drone-profiles]");
      await app.waitFor(`!!document.querySelector("[data-testid=drone-profiles]")`, 5_000);
      await app.click("[data-testid=drone-profiles-reset]");
      await app.click("[data-testid=drone-profiles-reset]");
      await frames();
      check((await S("droneRollP")) === 45 && (await S("droneRollRate")) === 67, "back to the defaults (pressed twice)");
      await app.click('[data-testid="drone-profiles-take-Mon freestyle"]');
      await frames();
      check((await S("droneRollRate")) === set && (await S("droneDryMassG")) === m, `the profile taken back: its roll rate ${set}, ${m} g`);
      await close();
      check(app.cdp.errors.length === 0, `no page errors (${app.cdp.errors.slice(0, 3).join(" | ")})`);
      await app.stepDone("profil gardé, diff du SITL pris", problems.length === 0);
    } finally {
      try {
        await app.js("(__bh.drone.resetTuning(), true)");
      } catch {}
      app.close();
    }
    if (problems.length) console.log(`\n  FAILED:\n  - ${problems.join("\n  - ")}`);
    expect(problems).toEqual([]);
  },
  300_000,
);
