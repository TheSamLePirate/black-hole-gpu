import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// journey — The tiny whoop, the cinewhoop and the long range 7″ in the real page (PLAN-DRONE-SIM-AAA DS8), on an Xbox pad
// (DS-S20), at Le Bourget:
//   - each chosen by « Drone » (__bh.settings.dronePreset) and taken at the relaunch (the pad's Y): its airframe, its mass; armed
//     by A in Angle; held 3 m up by the right trigger — the pilot's throttle (a height loop in the page plays the pilot's finger) —:
//     airborne, level; its chase at its own size (a whoop seen from a third of a 5″'s distances, a 7″ from 1.34×), shot;
//   - the 7″ flown 7 s forward, then turned: its OSD's way home (an arrow, a distance; Betaflight's home direction and distance)
//     shown and following, in its FPV view, shot; the whoops have no GPS: none.
// Steps: 1 boot · 2 the whoop · 3 the cinewhoop · 4 the 7″ · 5 the 7″ away, its way home.
// Shots in remote-results/drone-families/. Duration: ~3 min on this Mac (Le Bourget from the e2e cache). Done when: the steps'
// checks said and none failed.
afterAll(stopServer);

const OUT = "remote-results/drone-families";

// (the pad: 4 axes — LX, LY (down +), RX, RY (down +) —, 17 buttons: 0 A, 1 B, 2 X, 3 Y, 6 LT, 7 RT)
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

// (the pilot's finger on RT: a height loop — its hover throttle `base`, the height asked `__h` [m over the ground] —, 30 ms)
const HOLD = (base: number) => `(() => {
  clearInterval(window.__hold); window.__h = 3; window.__i = 0;
  const cl = (x, a, b) => Math.max(a, Math.min(b, x));
  window.__hold = setInterval(() => { const s = __bh.drone.state(); if (!s || !s.armed) return;
    const e = window.__h - (s.agl ?? 0); window.__i = cl(window.__i + e * 0.0015, -0.25, 0.25);
    window.__btn(7, cl(${base} + window.__i + 0.05 * e - 0.06 * s.climbMs, 0.02, 1)); }, 30);
  return true; })()`;

interface St {
  armed: boolean;
  onGround: boolean;
  agl: number | null;
  groundMs: number;
  climbMs: number;
  rollDeg: number;
  pitchDeg: number;
  armingDisabled: string[];
  airframe: { id: string; family: string; massKg: number };
  home: { distM: number; relDeg: number } | null;
}

test.skipIf(!E2E)(
  "the whoop, the cinewhoop and the 7″ on an Xbox pad: chosen, relaunched, armed, held up, chased at their size; the 7″'s way home",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const problems: string[] = [];
    const check = (ok: boolean, what: string) => {
      console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`);
      if (!ok) problems.push(what);
      return ok;
    };
    const app = await App.boot({ width: 1280, height: 800, hash: "scene=game:artemis", tiles: true });
    app.steps(["1 · démarrage", "2 · whoop", "3 · cinewhoop", "4 · 7 pouces", "5 · 7 pouces au loin, le retour"]);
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
    const seconds = (s: number) => app.js(`new Promise((ok) => setTimeout(() => ok(true), ${Math.round(s * 1000)}))`);
    const mount = async (m: string) => {
      await app.js(`(() => { __bh.settings.shipMount = "${m}"; __bh.refresh(); __bh.touch(); return 1; })()`);
      // (the views' blend: E2E-VOLS §7)
      await seconds(1.5);
    };

    /** a preset chosen, taken at the relaunch, armed in Angle, held 3 m up; its chase shot */
    const family = async (id: string, fam: string, massG: number, hoverThr: number, scale: number, shot: string) => {
      await app.js(
        `(() => { clearInterval(window.__hold); window.__btn(7, 0); __bh.settings.dronePreset = "${id}"; __bh.touch(); return 1; })()`,
      );
      await frames(4);
      await tap(3);
      await app.waitFor(`(__bh.touch(), __bh.drone.state().airframe.id === "${id}")`, 10_000);
      const s0 = await state();
      check(
        s0.airframe.family === fam && Math.abs(s0.airframe.massKg * 1000 - massG) < 1,
        `Y relaunched it as the ${id}: ${s0.airframe.family}, ${Math.round(s0.airframe.massKg * 1000)} g`,
      );
      const booted = await app.waitOptional(`(__bh.touch(), !__bh.drone.state().armingDisabled.includes("BOOTGRACE"))`, 15_000);
      check(booted !== null, "its boot grace over");
      await app.js(`(__bh.drone.mode("angle"), true)`);
      await tap(0);
      const armed = await app.waitOptional("(__bh.touch(), __bh.drone.state().armed)", 3_000);
      check(armed !== null, `armed by A (${(await state()).armingDisabled.join(" ") || "—"})`);
      await app.js(HOLD(hoverThr));
      await seconds(7);
      const s1 = await state();
      check(!s1.onGround && Math.abs((s1.agl ?? 0) - 3) < 1.2, `held up by RT: ${(s1.agl ?? 0).toFixed(1)} m over the ground`);
      check(Math.abs(s1.rollDeg) < 8 && Math.abs(s1.pitchDeg) < 8, `level in Angle: ${s1.rollDeg.toFixed(1)}°, ${s1.pitchDeg.toFixed(1)}°`);
      check((s1.home === null) === (fam !== "longrange"), `the way home ${s1.home ? "given (its GPS)" : "none (no GPS)"}`);
      // (away from the F-35 it was taken from — set down 3 m before its seat: the chase behind it looked through the jet's hull —,
      // forward along the runway, then let go: Angle levels it)
      await app.js("(window.__axes({ 3: -0.45 }), true)");
      await seconds(2.5);
      await app.js("(window.__axes({ 3: 0 }), true)");
      await seconds(3);
      await mount("chase");
      const eye = await app.js<number>(`(() => { const p = __bh.camera.lastPose; return p ? Math.hypot(...p.eye) : -1; })()`);
      const want = Math.hypot(1.3, 0.45) * scale;
      check(Math.abs(eye - want) < 0.25 * want, `its chase at its size: the eye ${eye.toFixed(2)} m from it (${want.toFixed(2)})`);
      await app.shot(`${OUT}/${shot}.png`);
      return s1;
    };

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
      const took = await app.js<string | null>("__bh.drone.fly()");
      check(took === null, `the drone taken (${took ?? "done"})`);
      await app.waitFor(`(__bh.touch(), __bh.fleet.active === "drone")`, 10_000);
      await app.stepDone("drone 5″ pris au Bourget, manette Xbox branchée", problems.length === 0);

      // ---------------------------------------------------------------- 2
      await app.step("2 · whoop");
      const w = await family("whoop-65", "whoop", 25, 0.44, 1 / 3, "whoop-poursuite");
      await app.stepDone(`whoop tenu à ${(w.agl ?? 0).toFixed(1)} m`, problems.length === 0);

      // ---------------------------------------------------------------- 3
      await app.step("3 · cinewhoop");
      const c = await family("cinewhoop-3", "whoop", 286, 0.3, 0.105 / 0.176, "cinewhoop-poursuite");
      await app.stepDone(`cinewhoop tenu à ${(c.agl ?? 0).toFixed(1)} m`, problems.length === 0);

      // ---------------------------------------------------------------- 4
      await app.step("4 · 7 pouces");
      const l = await family("longrange-7", "longrange", 895, 0.26, 0.236 / 0.176, "7pouces-poursuite");
      await app.stepDone(`7″ tenu à ${(l.agl ?? 0).toFixed(1)} m`, problems.length === 0);

      // ---------------------------------------------------------------- 5
      await app.step("5 · 7 pouces au loin, le retour");
      await app.js("(window.__h = 12, true)");
      await seconds(3);
      // (the right stick half forward: Angle's tilt, its way along the runway)
      await app.js("(window.__axes({ 3: -0.5 }), true)");
      await seconds(7);
      await app.js("(window.__axes({ 3: 0, 2: 0.6 }), true)");
      await seconds(1.2);
      await app.js("(window.__axes({ 2: 0 }), true)");
      await seconds(2);
      const s5 = await state();
      check(
        !!s5.home && s5.home.distM > 40,
        `flown away: home ${s5.home?.distM.toFixed(0)} m, ${s5.home?.relDeg.toFixed(0)}° from its nose`,
      );
      await mount("cockpit");
      const osd = await app.js<{ shown: boolean; text: string; turn: string }>(`(() => {
        const e = document.querySelector("[data-testid=drone-osd-home]"); const a = e?.querySelector(".dosd-arrow");
        return { shown: !!e && !e.hidden && getComputedStyle(e).display !== "none", text: e?.textContent ?? "", turn: a?.style.transform ?? "" };
      })()`);
      check(osd.shown && /\d+M/.test(osd.text), `its OSD's way home shown: « ${osd.text} » ${osd.turn}`);
      const rel = s5.home?.relDeg ?? 0;
      const turn = Number(/rotate\((-?\d+)deg\)/.exec(osd.turn)?.[1] ?? Number.NaN);
      check(Math.abs(turn - rel) < 15, `its arrow turned to home: ${turn}° (home ${rel.toFixed(0)}° from the nose)`);
      await app.shot(`${OUT}/7pouces-osd-retour.png`);
      await app.stepDone(`7″ à ${s5.home?.distM.toFixed(0)} m, flèche à ${turn}°`, problems.length === 0);
    } finally {
      try {
        await app.js(`(() => { clearInterval(window.__hold); window.__axes({ 0: 0, 1: 0, 2: 0, 3: 0 }); window.__btn(7, 0);
          __bh.settings.dronePreset = "fpv5-freestyle"; return 1; })()`);
      } catch {}
      app.close();
    }
    if (problems.length) console.log(`\n  FAILED:\n  - ${problems.join("\n  - ")}`);
    expect(problems).toEqual([]);
  },
  360_000,
);
