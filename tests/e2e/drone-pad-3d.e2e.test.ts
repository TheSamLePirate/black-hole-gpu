import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// journey — The FPV drone in 3D on an Xbox pad (21 Dec 2026, Sam: « la manette des gaz relâchée, à 50 %, du vrai zéro ; vers le
// bas, inverser »): the pad's throttle « centre » (settings.droneThrottle, the default — input/dronepad.ts), its flight controller
// in Betaflight's 3D (fc/mixer.ts set3d), a pad simulated in the page as tests/e2e/drone-pad does (mode 2: the left stick's Y the
// throttle, up −):
//   - the drone taken at Le Bourget: its controller in 3D, the OSD's « 3D THR »;
//   - the stick pulled down, A refused (Betaflight's THROTTLE: in 3D its middle is « low »); let go, A arms — and, let go, the
//     drone stays on the ground (no thrust: the « real zero »);
//   - the stick pushed up by a test's thumb (a PI on the height, the stick only): lifted to 10 m;
//   - pulled down 0.25 s in the air: its motors braked, then reversed (`flight.state.reversed`), the drone pushed down faster
//     than it falls; pushed up again: forwards, the height held again;
//   - set down by the thumb, disarmed by A; the setting « trigger » while disarmed: 3D off.
// Steps: 1 boot · 2 taken, armed in the middle · 3 lifted · 4 reversed · 5 set down, 3D off. Shots in remote-results/drone-pad-3d/.
// Duration: ~2 min on this Mac (Le Bourget from the e2e cache). Done when: the five steps' checks said and none failed.
afterAll(stopServer);

const OUT = "remote-results/drone-pad-3d";

// (the pad: 4 axes — LX, LY (down +), RX, RY (down +) —, 17 buttons as the standard mapping has them: 0 A)
const FAKE = `(() => {
  const pad = { index: 0, id: "Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)", connected: true,
    mapping: "standard", timestamp: 0, axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })), vibrationActuator: null };
  window.__pad = pad;
  window.__btn = (i, on) => { const b = pad.buttons[i]; b.value = on ? 1 : 0; b.pressed = !!on; b.touched = !!on; pad.timestamp = performance.now(); };
  window.__axes = (o) => { for (const [k, v] of Object.entries(o)) pad.axes[Number(k)] = v; pad.timestamp = performance.now(); };
  navigator.getGamepads = () => [pad];
  return true;
})()`;

interface St {
  flown: boolean;
  armed: boolean;
  armingDisabled: string[];
  onGround: boolean;
  agl: number | null;
  climbMs: number;
}

test.skipIf(!E2E)(
  "the FPV drone in 3D on an Xbox pad: the stick let go no thrust, armed there, lifted, pulled down reversed, set down",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const problems: string[] = [];
    const check = (ok: boolean, what: string) => {
      console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`);
      if (!ok) problems.push(what);
      return ok;
    };
    const app = await App.boot({ width: 1280, height: 800, hash: "scene=game:artemis", tiles: true });
    app.steps(["1 · démarrage", "2 · pris, armé au centre", "3 · en vol", "4 · inversé", "5 · posé, 3D coupé"]);
    const state = () => app.js<St>("(__bh.touch(), __bh.drone.state())");
    const fc3d = () => app.js<boolean>("!!__bh.camera.droneRun?.flight.fc.feature3d");
    const frames = (n = 4) =>
      app.js(
        `new Promise((ok) => { let k = ${n}; const f = () => (--k <= 0 ? ok(true) : requestAnimationFrame(f)); requestAnimationFrame(f); })`,
      );
    const tap = async (i: number) => {
      await app.js(`(window.__btn(${i}, true), true)`);
      await frames();
      await app.js(`(window.__btn(${i}, false), true)`);
      await frames();
    };
    /** the thumb on the throttle stick: a PI on the height over the ground (the stick only, at 50 Hz); null: let go */
    const thumb = (target: number | null) =>
      app.js(`(() => {
        clearInterval(window.__thT);
        if (${target === null}) { window.__axes({ 1: 0 }); return 1; }
        const T = (window.__th = { target: ${target}, i: 0, n: 0 });
        window.__thT = setInterval(() => {
          const s = __bh.drone.state();
          if (!s || !s.armed) return;
          const e = T.target - (s.agl ?? 0);
          T.i = Math.max(-0.2, Math.min(0.3, T.i + e * 0.002));
          T.n++;
          // (the stick's up: −; the hover ≈ a third of its upper half)
          const up = Math.max(0, Math.min(1, 0.4 + T.i + 0.05 * e - 0.08 * s.climbMs));
          window.__axes({ 1: -up });
        }, 20);
        return 1; })()`);
    try {
      // ---------------------------------------------------------------- 1
      await app.step("1 · démarrage");
      await app.js(`(() => { Object.assign(__bh.settings, { earthPipeline: "raster", dof: false, motionBlur: 0, wind: 0, damage: false,
        droneStickMode: "2", droneThrottle: "centre", dronePreset: "fpv5-freestyle" });
      __bh.game.setDate("2026-06-21T10:00:00Z"); __bh.settings.animate = true; __bh.settings.vessel = "f35"; __bh.touch(); return 1; })()`);
      await app.waitFor(`(__bh.touch(), __bh.fleet.active === "f35")`, 20_000);
      await app.js(`(() => { __bh.game.lineUp("Paris – Le Bourget"); __bh.touch(); return 1; })()`);
      await app.js(FAKE);
      // (the ground's relief and the compiles — not the scenery's forest: the drone flies over the runway, its contact the relief's;
      // 21 Dec 2026, dataSettled waited 90 s on « scenery forest » at Le Bourget)
      await app.waitProgress(
        `(() => { const r = __bh.renderer, t = r.earthTiles; return r.tracerSettled && !r.compilesPending && !(r.compilingNow ?? []).length && !t.pending; })()`,
        "Le Bourget's ground",
        { maxMs: 90_000 },
      );
      await app.stepDone("F-35 aligné au Bourget, manette Xbox branchée, gaz « manche centré (3D) »");

      // ---------------------------------------------------------------- 2
      await app.step("2 · pris, armé au centre");
      const took = await app.js<string | null>("__bh.drone.fly()");
      check(took === null, `the drone taken (${took ?? "done"})`);
      await app.waitFor(`(__bh.touch(), __bh.fleet.active === "drone")`, 10_000);
      const in3d = await app.waitOptional("(__bh.touch(), !!__bh.camera.droneRun?.flight.fc.feature3d)", 5_000);
      check(in3d !== null, "its flight controller in 3D (the pad's « centre »)");
      const osd = await app.js<{ throttle3d?: boolean } | null>("__bh.camera.droneOsdState()");
      check(osd?.throttle3d === true, "the OSD says 3D");
      const booted = await app.waitOptional(`(__bh.touch(), !__bh.drone.state().armingDisabled.includes("BOOTGRACE"))`, 15_000);
      check(booted !== null, "the boot grace over");
      // (the stick pulled down: Betaflight's THROTTLE — in 3D its middle is « low »)
      await app.js("(window.__axes({ 1: 0.8 }), true)");
      await frames(6);
      await tap(0);
      await frames(10);
      const refused = await state();
      check(
        !refused.armed && refused.armingDisabled.includes("THROTTLE"),
        `pulled down, A refused (${refused.armingDisabled.join(", ") || "none"})`,
      );
      // (the switch lowered again — A flipped it on —, the stick let go, A once more)
      await tap(0);
      await app.js("(window.__axes({ 1: 0 }), true)");
      await frames(10);
      await tap(0);
      const armed = await app.waitOptional("(__bh.touch(), __bh.drone.state().armed)", 3_000);
      check(armed !== null, `let go, armed by A (${(await state()).armingDisabled.join(", ") || "none"})`);
      // (let go, armed: no thrust — it stays on the ground, its motors idling)
      await app.js("new Promise((ok) => setTimeout(() => ok(1), 1500))");
      const idle = await state();
      check(idle.onGround && (idle.agl ?? 0) < 0.3, `let go: no thrust, still on the ground (${(idle.agl ?? 0).toFixed(2)} m)`);
      await app.shot(`${OUT}/arme-au-centre.png`);
      await app.stepDone("armé manche lâché, reste au sol", problems.length === 0);

      // ---------------------------------------------------------------- 3
      await app.step("3 · en vol");
      await thumb(10);
      const up = await app.waitOptional("(__bh.touch(), (__bh.drone.state().agl ?? 0) > 8)", 15_000);
      check(up !== null, `pushed up: lifted (${(await state()).agl?.toFixed(1)} m)`);
      await app.waitOptional("(__bh.touch(), window.__th.n >= 200)", 10_000);
      const held = await state();
      check(Math.abs((held.agl ?? 0) - 10) < 2.5, `held near 10 m (${held.agl?.toFixed(1)} m)`);
      await app.shot(`${OUT}/en-vol.png`);
      await app.stepDone(`${held.agl?.toFixed(1)} m`, problems.length === 0);

      // ---------------------------------------------------------------- 4
      await app.step("4 · inversé");
      // (a watcher in the page every 5 ms: the ESCs' sense, the climb — the thumb off, the stick pulled down 0.25 s)
      await app.js(`(() => { window.__rev = { reversed: false, braking: false, minClimb: 0, at: null };
        clearInterval(window.__revT);
        window.__revT = setInterval(() => {
          const F = __bh.camera.droneRun?.flight; const s = __bh.drone.state();
          if (!F || !s) return;
          if (F.state.reversed) window.__rev.reversed = true;
          if (F.fc.reversed && !F.state.reversed) window.__rev.braking = true;
          window.__rev.minClimb = Math.min(window.__rev.minClimb, s.climbMs);
        }, 5);
        return 1; })()`);
      await thumb(null);
      await app.js("(window.__axes({ 1: 0.7 }), true)");
      await app.js("new Promise((ok) => setTimeout(() => ok(1), 250))");
      await app.js("(window.__axes({ 1: -0.7 }), true)");
      await app.js("new Promise((ok) => setTimeout(() => ok(1), 250))");
      await thumb(10);
      await app.js("new Promise((ok) => setTimeout(() => ok(1), 3000))");
      const rev = await app.js<{ reversed: boolean; braking: boolean; minClimb: number }>("(clearInterval(window.__revT), window.__rev)");
      const after = await state();
      const rotorsFwd = await app.js<boolean>("!__bh.camera.droneRun.flight.state.reversed");
      check(rev.braking, "pulled down: the rotors braked before turning the other way");
      check(rev.reversed, "then the motors reversed");
      check(rev.minClimb < -3, `pushed down: ${rev.minClimb.toFixed(1)} m/s at most`);
      check(rotorsFwd && after.armed && !after.onGround, `pushed up again: forwards, in the air (${after.agl?.toFixed(1)} m)`);
      await app.shot(`${OUT}/apres-inversion.png`);
      await app.stepDone(`descente ${rev.minClimb.toFixed(1)} m/s, puis tenu`, problems.length === 0);

      // ---------------------------------------------------------------- 5
      await app.step("5 · posé, 3D coupé");
      await thumb(0);
      const down = await app.waitOptional("(__bh.touch(), __bh.drone.state().onGround)", 20_000);
      check(down !== null, "set down by the thumb");
      await thumb(null);
      await frames(10);
      await tap(0);
      const disarmed = await app.waitOptional("(__bh.touch(), !__bh.drone.state().armed)", 3_000);
      check(disarmed !== null, "disarmed by A");
      await app.js(`(() => { __bh.settings.droneThrottle = "trigger"; __bh.touch(); return 1; })()`);
      await frames(10);
      check(!(await fc3d()), "the setting « trigger », disarmed: 3D off");
      const osd2 = await app.js<{ throttle3d?: boolean } | null>("__bh.camera.droneOsdState()");
      check(osd2?.throttle3d === false, "the OSD no longer says 3D");
      check(app.cdp.errors.length === 0, `no page errors (${app.cdp.errors.slice(0, 3).join(" | ")})`);
      await app.stepDone("posé, désarmé, 3D coupé", problems.length === 0);
    } finally {
      app.close();
    }
    if (problems.length) console.log(`\n  FAILED:\n  - ${problems.join("\n  - ")}`);
    expect(problems).toEqual([]);
  },
  300_000,
);
