import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { assertInGame } from "./lib/ui";

// journey — The photo drone in the real page (PLAN-DRONE-SIM-AAA DS7), by the player's own entries on an Xbox pad (DS-S20):
//   - « Drone » set to « Photo drone 720 g » in Paramètres › Commandes (the → key on its row), the drone taken at Le Bourget: its
//     airframe the 720 g's, its pilot there (__bh.drone.state().photo), the pad not a radio;
//   - armed by A; the left stick up (a centred throttle: a climb asked) lifts it at its normal mode's 6 m/s, let go it holds its
//     height; the right stick forward: 15 m/s (its owner's flights, J17), its camera on its gimbal tilted down by RT — the view's
//     horizon level while the drone leans into its way —; let go, it brakes and holds the place where it stopped;
//   - X: its modes in turn (Sport), ⌫: its holds let go, its mode kept; Y: set down again, disarmed.
// Steps: 1 boot · 2 the photo drone chosen, taken, armed · 3 climbed, held · 4 flown, the gimbal, stopped · 5 the buttons.
// Shots in remote-results/drone-photo/. Duration: ~2 min on this Mac (Le Bourget from the e2e cache). Done when: the five steps'
// checks said and none failed.
afterAll(stopServer);

const OUT = "remote-results/drone-photo";

// (the pad: 4 axes — LX, LY (down +), RX, RY (down +) —, 17 buttons as the standard mapping has them: 0 A, 1 B, 2 X, 3 Y, 6 LT, 7 RT)
const FAKE = `(() => {
  const pad = { index: 0, id: "Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)", connected: true,
    mapping: "standard", timestamp: 0, axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })), vibrationActuator: null };
  window.__pad = pad;
  window.__btn = (i, v) => { const b = pad.buttons[i]; b.value = +v; b.pressed = v > 0.5; b.touched = v > 0; pad.timestamp = performance.now(); };
  window.__axes = (o) => { for (const [k, v] of Object.entries(o)) pad.axes[Number(k)] = v; pad.timestamp = performance.now(); };
  navigator.getGamepads = () => [pad];
  return true;
})()`;

interface St {
  armed: boolean;
  onGround: boolean;
  agl: number | null;
  groundMs: number;
  climbMs: number;
  pitchDeg: number;
  airframe: { id: string; family: string };
  photo: { mode: string; gimbalDeg: number; holdingPlace: boolean; holdingHeight: boolean; homeM: number } | null;
}

test.skipIf(!E2E)(
  "the photo drone on an Xbox pad: chosen in Paramètres, a centred throttle, its speeds, its holds, its gimbal's level view, its modes",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const problems: string[] = [];
    const check = (ok: boolean, what: string) => {
      console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`);
      if (!ok) problems.push(what);
      return ok;
    };
    const app = await App.boot({ width: 1280, height: 800, hash: "scene=game:artemis", tiles: true });
    app.steps(["1 · démarrage", "2 · choisi, pris, armé", "3 · monté, tenu", "4 · en vol, nacelle, arrêt", "5 · les boutons"]);
    const state = () => app.js<St>("(__bh.touch(), __bh.drone.state())");
    const frames = (n = 4) =>
      app.js(
        `new Promise((ok) => { let k = ${n}; const f = () => (--k <= 0 ? ok(true) : requestAnimationFrame(f)); requestAnimationFrame(f); })`,
      );
    const tap = async (i: number) => {
      await app.js(`(window.__btn(${i}, 1), true)`);
      await frames();
      await app.js(`(window.__btn(${i}, 0), true)`);
      await frames();
    };
    /** the game's own seconds (its clock: the frames as they come) */
    const seconds = (s: number) => app.js(`new Promise((ok) => setTimeout(() => ok(true), ${Math.round(s * 1000)}))`);
    try {
      // ---------------------------------------------------------------- 1
      await app.step("1 · démarrage");
      await app.js(`(() => { Object.assign(__bh.settings, { earthPipeline: "raster", dof: false, motionBlur: 0, wind: 0,
        weather: "fair", damage: false, droneStickMode: "2", droneThrottle: "trigger", dronePreset: "fpv5-freestyle" });
      __bh.game.setDate("2026-06-21T10:00:00Z"); __bh.settings.animate = true; __bh.settings.vessel = "f35"; __bh.touch(); return 1; })()`);
      await app.waitFor(`(__bh.touch(), __bh.fleet.active === "f35")`, 20_000);
      await app.js(`(() => { __bh.game.lineUp("Paris – Le Bourget"); __bh.touch(); return 1; })()`);
      await app.js(FAKE);
      await app.dataSettled("Le Bourget's ground", { maxMs: 90_000 });
      await app.stepDone("F-35 aligné au Bourget, manette Xbox branchée");

      // ---------------------------------------------------------------- 2
      await app.step("2 · choisi, pris, armé");
      await assertInGame(app, "before Paramètres");
      const r = await app.js<{ ok: boolean; refused?: string }>(
        `(() => { const r = __bh.ui.open("player-settings"); return { ok: r.ok, refused: r.refused }; })()`,
      );
      check(r.ok, `Paramètres opened (${r.refused ?? "ok"})`);
      await app.waitFor(`!!document.querySelector("[data-testid=settings]")`, 10_000);
      await app.click("[data-testid=settings-tab-controls]");
      const row = `[data-testid=settings] [data-key="dronePreset"]`;
      await app.waitFor(`!!document.querySelector(${JSON.stringify(row)})`, 5_000);
      await app.js(`(document.querySelector(${JSON.stringify(row)}).focus(), true)`);
      await app.press("ArrowRight");
      await app.press("ArrowRight");
      await frames();
      const preset = await app.js<string>("__bh.settings.dronePreset");
      check(preset === "photo-720", `« Drone » → ×2: ${preset}`);
      await app.shot(`${OUT}/parametres-drone.png`);
      for (let i = 0; i < 4 && (await app.js<boolean>(`!!document.querySelector("[data-testid=settings]")`)); i++)
        await app.press("Escape");
      await app.waitFor(`!document.querySelector("[data-testid=settings]")`, 5_000);
      const took = await app.js<string | null>("__bh.drone.fly()");
      check(took === null, `the drone taken (${took ?? "done"})`);
      await app.waitFor(`(__bh.touch(), __bh.fleet.active === "drone")`, 10_000);
      const s2 = await state();
      check(s2.airframe.id === "photo-720" && !!s2.photo, `the 720 g photo drone, its pilot there (mode ${s2.photo?.mode})`);
      check((await app.js<unknown>("__bh.drone.radio()")) === null, "the Xbox pad is not a radio");
      const booted = await app.waitOptional(`(__bh.touch(), !__bh.drone.state().armingDisabled.includes("BOOTGRACE"))`, 15_000);
      check(booted !== null, "the boot grace over");
      await tap(0);
      const armed = await app.waitOptional("(__bh.touch(), __bh.drone.state().armed)", 3_000);
      check(armed !== null, "armed by A");
      await seconds(1);
      check((await state()).onGround, "armed, nothing asked up: it stays on the ground");
      await app.stepDone("drone photo 720 g choisi, pris, armé", problems.length === 0);

      // ---------------------------------------------------------------- 3
      await app.step("3 · monté, tenu");
      // (the left stick up — its Y −1: a climb asked at full)
      await app.js("(window.__axes({ 1: -1 }), true)");
      await seconds(4);
      const s3 = await state();
      check(s3.climbMs > 5.3 && s3.climbMs < 6.7, `the left stick up: ${s3.climbMs.toFixed(2)} m/s up (its normal mode's 6)`);
      await app.js("(window.__axes({ 1: 0 }), true)");
      await seconds(2.5);
      const h0 = (await state()).agl ?? 0;
      await seconds(3);
      const s3b = await state();
      check(h0 > 15, `climbed to ${h0.toFixed(1)} m`);
      check(Math.abs((s3b.agl ?? 0) - h0) < 0.6, `let go: its height held (${h0.toFixed(2)} → ${(s3b.agl ?? 0).toFixed(2)} m)`);
      check(!!s3b.photo?.holdingHeight && !!s3b.photo?.holdingPlace, "holding its place and its height");
      await app.stepDone(`monté à ${h0.toFixed(0)} m, tenu`, problems.length === 0);

      // ---------------------------------------------------------------- 4
      await app.step("4 · en vol, nacelle, arrêt");
      await app.js(`(() => { __bh.settings.shipMount = "cockpit"; __bh.touch(); return 1; })()`);
      // (the right trigger: the gimbal down, 0.3 s → ~−30°)
      await app.js("(window.__btn(7, 1), true)");
      await seconds(0.3);
      await app.js("(window.__btn(7, 0), true)");
      const g = (await state()).photo?.gimbalDeg ?? 0;
      check(g < -15 && g > -60, `RT tilted the gimbal down: ${g.toFixed(0)}°`);
      await app.js("(window.__axes({ 3: -1 }), true)");
      await seconds(9);
      const s4 = await state();
      check(s4.groundMs > 14 && s4.groundMs < 15.8, `the right stick forward: ${s4.groundMs.toFixed(2)} m/s (its owner's 14.7–15.0)`);
      const roll = await app.js<number | null>("__bh.camera.droneViewRoll()");
      check(
        Math.abs(s4.pitchDeg) > 10 && roll !== null && roll < 0.5,
        `leaning ${s4.pitchDeg.toFixed(0)}° into its way, the view level (roll ${roll?.toFixed(2)}°)`,
      );
      await app.shot(`${OUT}/nacelle-en-vol.png`);
      await app.js("(window.__axes({ 3: 0 }), true)");
      await seconds(3.5);
      const s4b = await state();
      check(s4b.groundMs < 0.5, `let go: stopped (${s4b.groundMs.toFixed(2)} m/s)`);
      const far = s4b.photo?.homeM ?? 0;
      await seconds(4);
      const s4c = await state();
      check(
        Math.abs((s4c.photo?.homeM ?? 0) - far) < 1.5,
        `the place held: ${far.toFixed(1)} → ${(s4c.photo?.homeM ?? 0).toFixed(1)} m from its take-off`,
      );
      await app.js(`(() => { __bh.settings.shipMount = "chase"; __bh.refresh(); __bh.touch(); return 1; })()`);
      // (the views' blend from the nacelle's to the chase — the settings' time —: after 20 frames the eye was still 0.3 m from it)
      await seconds(1.5);
      // (the chase at the drone's own view distance — its wheel's —, not the craft left's: the 720 g a metre or so behind)
      const chase = await app.js<{ dist: number; eyeM: number }>(
        `(() => { const c = __bh.camera, p = c.lastPose; return { dist: c.outside.dist, eyeM: p ? Math.hypot(...p.eye) : -1 }; })()`,
      );
      check(
        chase.eyeM > 0.5 && chase.eyeM < 6,
        `the chase near the drone: the eye ${chase.eyeM.toFixed(1)} m from it (wheel ${chase.dist.toFixed(1)} m)`,
      );
      await app.shot(`${OUT}/poursuite.png`);
      await app.stepDone(`${s4.groundMs.toFixed(1)} m/s, arrêté à ${far.toFixed(0)} m`, problems.length === 0);

      // ---------------------------------------------------------------- 5
      await app.step("5 · les boutons");
      await tap(2);
      const m5 = (await state()).photo?.mode;
      check(m5 === "sport", `X: its next mode (${m5})`);
      await app.press("Backspace");
      await frames(4);
      const m5b = (await state()).photo?.mode;
      check(m5b === "sport", `⌫: its holds let go, its mode kept (${m5b})`);
      await tap(3);
      const back = await app.waitOptional("(__bh.touch(), __bh.drone.state().onGround && !__bh.drone.state().armed)", 5_000);
      check(back !== null, "Y: set down again where it took off, disarmed");
      await app.stepDone("modes, ⌫, relance", problems.length === 0);
    } finally {
      try {
        await app.js(`(() => { window.__axes({ 0: 0, 1: 0, 2: 0, 3: 0 }); __bh.settings.dronePreset = "fpv5-freestyle"; return 1; })()`);
      } catch {}
      app.close();
    }
    if (problems.length) console.log(`\n  FAILED:\n  - ${problems.join("\n  - ")}`);
    expect(problems).toEqual([]);
  },
  300_000,
);
