import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// journey — The drone on an Xbox pad (PLAN-DRONE-SIM-AAA DS3, Sam 11 Dec 2026: no FPV radio, the drone flown on an Xbox pad):
// a pad in the browser's standard mapping, simulated in the page (navigator.getGamepads: an Xbox controller's id, mapping
// "standard"), flying the drone by its own layout (input/dronepad.ts — mode 2: the left stick yaw, the right stick pitch and roll,
// the throttle on the right trigger; A arms, X the mode, Y relaunches, B the turtle):
//   - the drone taken at Le Bourget; the pad not a radio (__bh.drone.radio() null);
//   - armed by A past Betaflight's boot grace — the pad's buttons the drone's only: the view and the craft unchanged;
//   - lifted by the trigger (a test's thumb in the page: a PI on the height, the trigger only), sent forward by the right stick,
//     turned by the left stick's yaw: its speed and heading;
//   - X through Angle → Horizon → Acro → Angle; set down by the trigger released, disarmed by A; B the turtle on and off; Y relaunched;
//   - (DS13, Sam's layout of 11 Dec) RB its ALT HOLD — engaged in the air (ALTH on the OSD), the trigger let go and the height held,
//     the left stick up climbing —; its tactical map in the OSD's corner, M full screen and back; the D-pad ← → its range, ↑ its
//     camera's tilt; L3 the map hidden and shown; LB the next view; View ⌫ — ALT HOLD cut and said (R3's photo is a download: not
//     pressed here; its toast and its PNG are the game's export, tests/dronesim-althold.test.ts holds its button);
//   - mode 1 (the player's setting): the pitch on the left stick, the right stick's Y no longer the pitch.
// Steps: 1 boot · 2 taken, armed · 3 flown · 3b ALT HOLD, the map · 4 the buttons · 5 mode 1. Shots in remote-results/drone-pad/.
// Duration: ~3 min on this Mac (Le Bourget from the e2e cache). Done when: the six steps' checks said and none failed.
afterAll(stopServer);

const OUT = "remote-results/drone-pad";

// (the pad: 4 axes — LX, LY (down +), RX, RY (down +) —, 17 buttons as the standard mapping has them: 0 A, 1 B, 2 X, 3 Y, 6 LT, 7 RT)
const FAKE = `(() => {
  const pad = { index: 0, id: "Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)", connected: true,
    mapping: "standard", timestamp: 0, axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })), vibrationActuator: null };
  window.__pad = pad;
  window.__btn = (i, on) => { const b = pad.buttons[i]; b.value = on ? 1 : 0; b.pressed = !!on; b.touched = !!on; pad.timestamp = performance.now(); };
  window.__axes = (o) => { for (const [k, v] of Object.entries(o)) pad.axes[Number(k)] = v; pad.timestamp = performance.now(); };
  window.__trigger = (v) => { const b = pad.buttons[7]; b.value = v; b.pressed = v > 0.05; pad.timestamp = performance.now(); };
  navigator.getGamepads = () => [pad];
  return true;
})()`;

interface St {
  flown: boolean;
  armed: boolean;
  mode: string;
  armingDisabled: string[];
  onGround: boolean;
  agl: number | null;
  groundMs: number;
  climbMs: number;
  pitchDeg: number;
  rollDeg: number;
  headingDeg: number;
  armedS: number;
}

test.skipIf(!E2E)(
  "the drone on an Xbox pad: armed by A, lifted by the trigger, flown by its sticks, its modes by X, its turtle by B, relaunched by Y; mode 1",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const problems: string[] = [];
    const check = (ok: boolean, what: string) => {
      console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`);
      if (!ok) problems.push(what);
      return ok;
    };
    const app = await App.boot({ width: 1280, height: 800, hash: "scene=game:artemis", tiles: true });
    app.steps(["1 · démarrage", "2 · pris, armé", "3 · en vol", "3b · ALT HOLD, carte", "4 · les boutons", "5 · mode 1"]);
    const state = () => app.js<St>("(__bh.touch(), __bh.drone.state())");
    const frames = (n = 4) =>
      app.js(
        `new Promise((ok) => { let k = ${n}; const f = () => (--k <= 0 ? ok(true) : requestAnimationFrame(f)); requestAnimationFrame(f); })`,
      );
    /** a button pressed for a few frames, then released (a press: one action) */
    const tap = async (i: number) => {
      await app.js(`(window.__btn(${i}, true), true)`);
      await frames();
      await app.js(`(window.__btn(${i}, false), true)`);
      await frames();
    };
    const sw = () => app.js<Record<string, boolean>>("({ ...__bh.camera.droneRun.radio.switches })");
    try {
      // ---------------------------------------------------------------- 1
      await app.step("1 · démarrage");
      await app.js(`(() => { Object.assign(__bh.settings, { earthPipeline: "raster", dof: false, motionBlur: 0, wind: 0, damage: false,
        droneStickMode: "2", droneThrottle: "trigger" });
      __bh.game.setDate("2026-06-21T10:00:00Z"); __bh.settings.animate = true; __bh.settings.vessel = "f35"; __bh.touch(); return 1; })()`);
      await app.waitFor(`(__bh.touch(), __bh.fleet.active === "f35")`, 20_000);
      await app.js(`(() => { __bh.game.lineUp("Paris – Le Bourget"); __bh.touch(); return 1; })()`);
      await app.js(FAKE);
      await app.dataSettled("Le Bourget's ground", { maxMs: 90_000 });
      await app.stepDone("F-35 aligné au Bourget, manette Xbox branchée");

      // ---------------------------------------------------------------- 2
      await app.step("2 · pris, armé");
      const took = await app.js<string | null>("__bh.drone.fly()");
      check(took === null, `the drone taken (${took ?? "done"})`);
      await app.waitFor(`(__bh.touch(), __bh.fleet.active === "drone")`, 10_000);
      check((await app.js<unknown>("__bh.drone.radio()")) === null, "the Xbox pad is not a radio: __bh.drone.radio() null");
      const booted = await app.waitOptional(`(__bh.touch(), !__bh.drone.state().armingDisabled.includes("BOOTGRACE"))`, 15_000);
      check(booted !== null, "the boot grace over");
      const mount0 = await app.js<string>("__bh.settings.shipMount");
      await tap(0);
      const armed = await app.waitOptional("(__bh.touch(), __bh.drone.state().armed)", 3_000);
      check(armed !== null, `armed by A (${(await state()).armingDisabled.join(", ") || "none"})`);
      // (the pad's buttons the drone's: no aircraft's action besides — the view, the craft as they were)
      check(
        (await app.js<string>("__bh.settings.shipMount")) === mount0 && (await app.js<string>("__bh.fleet.active")) === "drone",
        `A only armed it: the view (${mount0}) and the craft unchanged`,
      );
      await app.stepDone("armé par A", problems.length === 0);

      // ---------------------------------------------------------------- 3
      await app.step("3 · en vol");
      // (the thumb on the trigger: a PI on the height over the ground (4 m), the climb damped — the trigger only, at 50 Hz)
      await app.js(`(() => {
        const T = (window.__th = { target: 4, i: 0, n: 0 });
        clearInterval(window.__thT);
        window.__thT = setInterval(() => {
          const s = __bh.drone.state();
          if (!s || !s.armed) return;
          const e = T.target - (s.agl ?? 0);
          T.i = Math.max(-0.25, Math.min(0.35, T.i + e * 0.002));
          T.n++;
          window.__trigger(Math.max(0, Math.min(1, 0.3 + T.i + 0.06 * e - 0.08 * s.climbMs)));
        }, 20);
        return 1; })()`);
      const up = await app.waitOptional("(__bh.touch(), (__bh.drone.state().agl ?? 0) > 3)", 15_000);
      check(up !== null, `lifted by the right trigger (${(await state()).agl?.toFixed(1)} m)`);
      await app.waitOptional("(__bh.touch(), window.__th.n >= 100)", 10_000);
      // (the right stick forward — its Y up, −: the pitch forward — for 3 s: 150 thumb ticks)
      const s3a = await state();
      const lookOf = () => app.js<number[]>("[__bh.settings.shipLookYaw, __bh.settings.shipLookPitch]");
      const look0 = await lookOf();
      await app.js("(window.__axes({ 3: -0.6 }), true)");
      await app.waitOptional("(__bh.touch(), window.__th.n >= 250)", 10_000);
      const s3b = await state();
      const look1 = await lookOf();
      await app.js("(window.__axes({ 3: 0 }), true)");
      check(
        s3b.groundMs > 4 && s3b.pitchDeg < -10,
        `the right stick forward: ${s3b.groundMs.toFixed(1)} m/s, nose ${s3b.pitchDeg.toFixed(0)}°`,
      );
      // (the stick the drone's, not the pilot's look: before 11 Dec it turned the chase view to the sky)
      check(
        look1.every((v, i) => v === look0[i]),
        `the pilot's look unmoved by it (${look0.map((v) => v.toFixed(1))} → ${look1.map((v) => v.toFixed(1))})`,
      );
      await app.js(`(() => { __bh.settings.shipMount = "chase"; __bh.refresh(); __bh.touch(); return 1; })()`);
      await Bun.sleep(800);
      await app.shot(`${OUT}/en-vol.png`);
      // (the left stick's X right for 2 s: yaw right — its heading turns clockwise)
      await app.waitOptional("(__bh.touch(), window.__th.n >= 300)", 5_000);
      // (its heading read in the page every 50 ms and its steps added: at Betaflight's default rates the stick at 0.7 turns it
      // ~340 °/s — two seconds are nearly two turns, read once modulo 360° it looked turned the wrong way: 11 Dec 2026)
      const h0 = (await state()).headingDeg;
      await app.js(`(() => { const Y = (window.__yaw = { sum: 0, last: __bh.drone.state().headingDeg });
        clearInterval(window.__yawT);
        window.__yawT = setInterval(() => { const h = __bh.drone.state().headingDeg; Y.sum += ((h - Y.last + 540) % 360) - 180; Y.last = h; }, 50);
        return 1; })()`);
      await app.js("(window.__axes({ 0: 0.7 }), true)");
      await app.waitOptional("(__bh.touch(), window.__th.n >= 400)", 10_000);
      await app.js("(window.__axes({ 0: 0 }), true)");
      await Bun.sleep(200);
      const turned = await app.js<number>("(clearInterval(window.__yawT), window.__yaw.sum)");
      check(turned > 30, `the left stick right: its heading turned ${turned.toFixed(0)}° clockwise (from ${h0.toFixed(0)}°)`);
      check(s3a.flown, "flown all along");
      await app.stepDone(`${s3b.groundMs.toFixed(1)} m/s, cap +${turned.toFixed(0)}°`, problems.length === 0);

      // ---------------------------------------------------------------- 3b
      await app.step("3b · ALT HOLD, carte");
      // (up to 8 m by the thumb, then RB: ALT HOLD engaged — the thumb off, the trigger let go: the height its own)
      await app.js("(window.__th.target = 8, true)");
      await app.waitOptional(
        "(__bh.touch(), Math.abs((__bh.drone.state().agl ?? 0) - 8) < 0.8 && Math.abs(__bh.drone.state().climbMs) < 0.5)",
        15_000,
      );
      await app.js(`(() => { __bh.settings.shipMount = "cockpit"; __bh.refresh(); __bh.touch(); return 1; })()`);
      await tap(5);
      const held = await app.waitOptional("(__bh.touch(), __bh.drone.state().altHold?.flying)", 3_000);
      await app.js("(clearInterval(window.__thT), window.__trigger(0), true)");
      const osdMode = await app.js<string>(`document.querySelector('[data-testid="drone-osd-mode"]')?.textContent ?? ""`);
      check(
        held !== null && osdMode.includes("ALTH"),
        `RB: ALT HOLD flying (${JSON.stringify(((await state()) as never as { altHold: unknown }).altHold)}), the OSD « ${osdMode} »`,
      );
      const hA = (await state()).agl ?? 0;
      let lo = hA,
        hi = hA;
      for (let k = 0; k < 20; k++) {
        await Bun.sleep(250);
        const a = (await state()).agl ?? 0;
        lo = Math.min(lo, a);
        hi = Math.max(hi, a);
      }
      check(
        hi - lo < 2 && lo > 4,
        `the trigger let go, 5 s: the height held ${lo.toFixed(1)}–${hi.toFixed(1)} m (engaged at ${hA.toFixed(1)} m)`,
      );
      // (the left stick up — its Y −: the throttle's stick, centred by its spring — for 1.5 s: a climb)
      await app.js("(window.__axes({ 1: -0.9 }), true)");
      await Bun.sleep(1500);
      const climb = (await state()).climbMs;
      await app.js("(window.__axes({ 1: 0 }), true)");
      check(climb > 1.5 && climb < 6, `the left stick up: climbing at ${climb.toFixed(1)} m/s (≤ 5 m/s asked)`);
      // (the map in the OSD's corner — the setting's default —, M full screen and back)
      const mapShown = () =>
        app.js<{ shown: boolean; big: boolean; w: number }>(`(() => { const m = document.querySelector('[data-testid="drone-map"]');
        const r = m?.getBoundingClientRect(); return { shown: !!m && !m.hidden && (r?.width ?? 0) > 0, big: !!m?.classList.contains("big"), w: Math.round(r?.width ?? 0) }; })()`);
      const map0 = await mapShown();
      check(map0.shown && !map0.big, `the tactical map in the OSD's corner (${map0.w} px)`);
      await Bun.sleep(1500);
      await app.shot(`${OUT}/alt-hold-carte.png`);
      await app.press("KeyM", "m");
      await frames();
      const map1 = await mapShown();
      check(map1.shown && map1.big && map1.w > map0.w, `M: full screen (${map1.w} px)`);
      await Bun.sleep(1200);
      await app.shot(`${OUT}/carte-plein-ecran.png`);
      await app.press("KeyM", "m");
      await frames();
      check(!(await mapShown()).big, "M again: back in its corner");
      // (the D-pad: ← zoom − — the range farther —, → zoom + — closer — (Sam's « zoom − / + »); ↑ the FPV camera's tilt +5°)
      const r0 = await app.js<number>("__bh.settings.droneMapRange");
      await tap(14);
      const r1 = await app.js<number>("__bh.settings.droneMapRange");
      await tap(15);
      await tap(15);
      const r2 = await app.js<number>("__bh.settings.droneMapRange");
      check(r0 === 200 && r1 === 500 && r2 === 100, `the D-pad ← → : its range ${r0} → ${r1} → ${r2} m`);
      const t0 = await app.js<number>("__bh.settings.droneCamTilt");
      await tap(12);
      const t1 = await app.js<number>("__bh.settings.droneCamTilt");
      await tap(13);
      check(
        t1 === Math.min(60, t0 + 5) && (await app.js<number>("__bh.settings.droneCamTilt")) === t0,
        `the D-pad ↑ ↓: the camera's tilt ${t0}° → ${t1}° → ${t0}°`,
      );
      // (L3: hidden, shown)
      await tap(10);
      const off = await mapShown();
      await tap(10);
      check(!off.shown && (await mapShown()).shown, "L3: the map hidden, then shown");
      // (LB: the next view)
      const v0 = await app.js<string>("__bh.settings.shipMount");
      await tap(4);
      const v1 = await app.js<string>("__bh.settings.shipMount");
      check(v1 !== v0 && !(await app.js<boolean>("__bh.camera.spectating")), `LB: the view ${v0} → ${v1}`);
      // (View: ⌫ — ALT HOLD cut, said; the thumb back on the trigger for the landing)
      await tap(8);
      check(
        (await sw()).altHold === false && !((await state()) as never as { altHold: { flying: boolean } }).altHold.flying,
        "View (⌫): ALT HOLD cut",
      );
      await app.js(`(() => { window.__th.target = 4; window.__th.i = 0; const T = window.__th;
        window.__thT = setInterval(() => { const s = __bh.drone.state(); if (!s || !s.armed) return; const e = T.target - (s.agl ?? 0);
          T.i = Math.max(-0.25, Math.min(0.35, T.i + e * 0.002)); T.n++; window.__trigger(Math.max(0.01, Math.min(1, 0.3 + T.i + 0.06 * e - 0.08 * s.climbMs))); }, 20);
        return 1; })()`);
      await Bun.sleep(1500);
      await app.js(`(() => { __bh.settings.shipMount = "chase"; __bh.refresh(); __bh.touch(); return 1; })()`);
      await app.stepDone(
        `ALTH ${lo.toFixed(1)}–${hi.toFixed(1)} m, montée ${climb.toFixed(1)} m/s, carte ${r0}→${r2} m`,
        problems.length === 0,
      );

      // ---------------------------------------------------------------- 4
      await app.step("4 · les boutons");
      const modes: string[] = [(await state()).mode];
      for (let k = 0; k < 3; k++) {
        await tap(2);
        modes.push((await state()).mode);
      }
      check(modes.join(" → ") === "angle → horizon → acro → angle", `X: ${modes.join(" → ")}`);
      // (set down: the thumb stopped, the trigger released)
      await app.js("(clearInterval(window.__thT), window.__trigger(0), true)");
      const down = await app.waitOptional("(__bh.touch(), __bh.drone.state().onGround)", 15_000);
      check(down !== null, "set down: the trigger released");
      await tap(0);
      await app.waitOptional("(__bh.touch(), !__bh.drone.state().armed)", 3_000);
      check(!(await state()).armed, "disarmed by A");
      await tap(1);
      check((await sw()).crashflip === true, "B: the turtle on");
      await tap(1);
      check((await sw()).crashflip === false, "B again: off");
      const before = await state();
      await tap(3);
      await Bun.sleep(300);
      const after = await state();
      check(
        !after.armed && after.armedS === 0 && after.onGround,
        `Y: relaunched (armed ${before.armedS.toFixed(1)} s → ${after.armedS} s)`,
      );
      await app.shot(`${OUT}/boutons.png`);
      await app.stepDone("X, A, B, Y", problems.length === 0);

      // ---------------------------------------------------------------- 5
      await app.step("5 · mode 1");
      // (read by the drone as its sticks: the right stick's Y in mode 2 is the pitch; in mode 1 the left stick's)
      const pitchFrom = async (axis: number) => {
        await app.js(`(window.__axes({ ${axis}: -0.8 }), true)`);
        await frames();
        const p = await app.js<number>("__bh.camera.dronePadOut?.pitch ?? NaN");
        await app.js(`(window.__axes({ ${axis}: 0 }), true)`);
        await frames();
        return p;
      };
      const m2 = [await pitchFrom(3), await pitchFrom(1)];
      await app.js(`(() => { __bh.settings.droneStickMode = "1"; __bh.touch(); return 1; })()`);
      await frames();
      const m1 = [await pitchFrom(3), await pitchFrom(1)];
      check(m2[0]! > 0.7 && m2[1] === 0, `mode 2: the right stick forward pitches (${m2[0]!.toFixed(2)}), the left does not (${m2[1]})`);
      check(m1[1]! > 0.7 && m1[0] === 0, `mode 1: the left stick forward pitches (${m1[1]!.toFixed(2)}), the right does not (${m1[0]})`);
      await app.js(`(() => { __bh.settings.droneStickMode = "2"; __bh.touch(); return 1; })()`);
      await app.stepDone("mode 1 lu par le drone", problems.length === 0);
      check(app.cdp.errors.length === 0, `no page errors (${app.cdp.errors.slice(0, 3).join(" | ")})`);
    } finally {
      app.close();
    }
    if (problems.length) console.log(`\n  FAILED:\n  - ${problems.join("\n  - ")}`);
    expect(problems).toEqual([]);
  },
  300_000,
);
