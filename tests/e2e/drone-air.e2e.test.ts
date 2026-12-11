import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// journey — The air on the flown drone (PLAN-DRONE-SIM-AAA DS5, src/drone/air.ts): in the real page, at Le Bourget, the drone flown
// on a simulated Xbox pad (its trigger held by a test's thumb in the page — a PI on the height or on the climb rate):
//   - on the ground, each rotor's height over the surface along its axis (flight.gap) a few centimetres; at 10 m, about 10 m;
//   - calm air (wind 0, fair weather): hovering 10 m up it holds its place, no wind said (__bh.camera.windNow null), its body rates
//     quiet;
//   - a vertical descent at 7 m/s — about its rotors' own induced velocity —: their vortex-ring factor below 1 (flight.state.air)
//     and its body rates shaking (the propwash: their RMS several times the hover's), then caught again at 10 m;
//   - a moderate wind (the game's setting): it drifts downwind at about the air's speed, the wind said (speed, bearing);
//   - set down, disarmed; the flight's cost per frame (droneStep timed in the page: Betaflight's loop, the physics, the air).
// Steps: 1 boot · 2 taken, armed · 3 calm hover · 4 the descent · 5 the wind · 6 down. Shots in remote-results/drone-air/.
// Duration: ~3 min on this Mac (Le Bourget from the e2e cache). Done when: the six steps' checks said and none failed; the cost
// printed.
afterAll(stopServer);

const OUT = "remote-results/drone-air";

// (the pad: as drone-pad's — 4 axes, 17 buttons, the standard mapping: 0 A, 7 RT)
const FAKE = `(() => {
  const pad = { index: 0, id: "Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)", connected: true,
    mapping: "standard", timestamp: 0, axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })), vibrationActuator: null };
  window.__btn = (i, on) => { const b = pad.buttons[i]; b.value = on ? 1 : 0; b.pressed = !!on; b.touched = !!on; pad.timestamp = performance.now(); };
  window.__trigger = (v) => { const b = pad.buttons[7]; b.value = v; b.pressed = v > 0.05; pad.timestamp = performance.now(); };
  navigator.getGamepads = () => [pad];
  return true;
})()`;

// (the thumb: every 20 ms, a PI on the height over the ground — mode "h" — or on the climb rate — mode "v" —, the trigger only)
const THUMB = `(() => {
  const T = (window.__th = { mode: "h", target: 10, i: 0, n: 0 });
  clearInterval(window.__thT);
  window.__thT = setInterval(() => {
    const s = __bh.drone.state();
    if (!s || !s.armed) return;
    let u;
    if (T.mode === "h") {
      const e = T.target - (s.agl ?? 0);
      T.i = Math.max(-0.25, Math.min(0.35, T.i + e * 0.002));
      u = 0.3 + T.i + 0.06 * e - 0.08 * s.climbMs;
    } else {
      const e = T.target - s.climbMs;
      T.i = Math.max(-0.25, Math.min(0.35, T.i + e * 0.004));
      u = 0.3 + T.i + 0.04 * e;
    }
    T.n++;
    window.__trigger(Math.max(0, Math.min(1, u)));
  }, 20);
  return 1; })()`;

// (a sampler on each frame: the body rates' squares, the lowest ring factor, the anchor-frame position — reset by __smp.reset())
const SAMPLER = `(() => {
  const S = (window.__smp = { n: 0, w2: 0, ring: 1, reset() { this.n = 0; this.w2 = 0; this.ring = 1; } });
  const f = () => {
    const F = __bh.camera.droneRun?.flight;
    if (F) {
      const w = F.state.w;
      S.n++;
      S.w2 += w[0] * w[0] + w[1] * w[1];
      for (const r of F.state.air.ring) S.ring = Math.min(S.ring, r);
    }
    requestAnimationFrame(f);
  };
  requestAnimationFrame(f);
  return 1; })()`;

interface St {
  armed: boolean;
  armingDisabled: string[];
  onGround: boolean;
  agl: number | null;
  groundMs: number;
  climbMs: number;
}

test.skipIf(!E2E)(
  "the air on the drone: its rotors' gaps, calm hover, the vortex ring and the propwash in a vertical descent, the wind's drift",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const problems: string[] = [];
    const check = (ok: boolean, what: string) => {
      console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`);
      if (!ok) problems.push(what);
      return ok;
    };
    const app = await App.boot({ width: 1280, height: 800, hash: "scene=game:artemis", tiles: true });
    app.steps(["1 · démarrage", "2 · pris, armé", "3 · air calme", "4 · la descente", "5 · le vent", "6 · posé"]);
    const state = () => app.js<St>("(__bh.touch(), __bh.drone.state())");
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
    const gaps = () => app.js<number[]>("[...__bh.camera.droneRun.flight.gap]");
    const pos = () => app.js<number[]>("[...__bh.camera.droneRun.flight.state.p]");
    const thumb = (mode: "h" | "v", target: number) => app.js(`(Object.assign(window.__th, { mode: "${mode}", target: ${target} }), true)`);
    /** the thumb's ticks: n more of them (20 ms each, the page's own time) */
    const ticks = async (n: number, maxMs = 20_000) => {
      const n0 = await app.js<number>("window.__th.n");
      return app.waitOptional(`(__bh.touch(), window.__th.n >= ${n0 + n})`, maxMs);
    };
    /** the body rates' RMS [rad/s] and the lowest ring factor over `n` ticks */
    const sample = async (n: number) => {
      await app.js("(window.__smp.reset(), true)");
      await ticks(n);
      const s = await app.js<{ n: number; w2: number; ring: number }>("({ ...window.__smp })");
      return { frames: s.n, rms: Math.sqrt(s.w2 / Math.max(1, s.n)), ring: s.ring };
    };
    try {
      // ---------------------------------------------------------------- 1
      await app.step("1 · démarrage");
      await app.js(`(() => { Object.assign(__bh.settings, { earthPipeline: "raster", dof: false, motionBlur: 0, wind: 0,
        weather: "fair", damage: false, droneStickMode: "2", droneThrottle: "trigger" });
      __bh.game.setDate("2026-06-21T10:00:00Z"); __bh.settings.animate = true; __bh.settings.vessel = "f35"; __bh.touch(); return 1; })()`);
      await app.waitFor(`(__bh.touch(), __bh.fleet.active === "f35")`, 20_000);
      await app.js(`(() => { __bh.game.lineUp("Paris – Le Bourget"); __bh.touch(); return 1; })()`);
      await app.js(FAKE);
      await app.dataSettled("Le Bourget's ground", { maxMs: 90_000 });
      await app.stepDone("F-35 aligné au Bourget, air calme, manette branchée");

      // ---------------------------------------------------------------- 2
      await app.step("2 · pris, armé");
      const took = await app.js<string | null>("__bh.drone.fly()");
      check(took === null, `the drone taken (${took ?? "done"})`);
      await app.waitFor(`(__bh.touch(), __bh.fleet.active === "drone")`, 10_000);
      await app.waitOptional(`(__bh.touch(), !__bh.drone.state().armingDisabled.includes("BOOTGRACE"))`, 15_000);
      const g0 = await gaps();
      check(
        g0.length === 4 && g0.every((g) => g >= 0 && g < 0.1),
        `on the ground: each rotor ${g0.map((g) => (g * 100).toFixed(1)).join(" / ")} cm over it along its axis`,
      );
      await tap(0);
      const armed = await app.waitOptional("(__bh.touch(), __bh.drone.state().armed)", 3_000);
      check(armed !== null, `armed by A (${(await state()).armingDisabled.join(", ") || "none"})`);
      // (the flight's cost from here: droneStep timed in the page, each frame)
      await app.js(`(() => {
        const P = Object.getPrototypeOf(__bh.camera);
        if (!P.__droneStep0) P.__droneStep0 = P.droneStep;
        const ms = (window.__dms = []);
        P.droneStep = function (...a) { const t = performance.now(); const r = P.__droneStep0.apply(this, a); ms.push(performance.now() - t); return r; };
        return 1; })()`);
      await app.js(THUMB);
      await app.js(SAMPLER);
      await app.stepDone("armé par A", problems.length === 0);

      // ---------------------------------------------------------------- 3
      await app.step("3 · air calme");
      const up = await app.waitOptional("(__bh.touch(), (__bh.drone.state().agl ?? 0) > 8)", 20_000);
      check(up !== null, `lifted to 10 m (${(await state()).agl?.toFixed(1)} m)`);
      await ticks(200);
      const p0 = await pos();
      const hover = await sample(250);
      const p1 = await pos();
      const s3 = await state();
      const g3 = await gaps();
      const calmDrift = Math.hypot(p1[0]! - p0[0]!, p1[1]! - p0[1]!);
      check(calmDrift < 2, `calm air: it held its place — ${calmDrift.toFixed(2)} m in 5 s`);
      check((await app.js<unknown>("__bh.camera.windNow")) === null, "calm air: no wind said (windNow null)");
      check(
        g3.every((g) => Math.abs(g - (s3.agl ?? 0)) < 0.5),
        `10 m up: each rotor's gap its height (${g3.map((g) => g.toFixed(2)).join(" / ")} m; agl ${s3.agl?.toFixed(2)} m)`,
      );
      check(hover.ring > 0.999, `hovering: no vortex ring (lowest factor ${hover.ring.toFixed(3)})`);
      console.log(`  hover: body rates RMS ${hover.rms.toFixed(3)} rad/s over ${hover.frames} frames`);
      await app.js(`(() => { __bh.settings.shipMount = "chase"; __bh.refresh(); __bh.touch(); return 1; })()`);
      await Bun.sleep(600);
      await app.shot(`${OUT}/air-calme.png`);
      await app.stepDone(`tenu à ${calmDrift.toFixed(2)} m près`, problems.length === 0);

      // ---------------------------------------------------------------- 4
      await app.step("4 · la descente");
      await thumb("h", 45);
      const high = await app.waitOptional("(__bh.touch(), (__bh.drone.state().agl ?? 0) > 42)", 30_000);
      check(high !== null, `climbed to 45 m (${(await state()).agl?.toFixed(1)} m)`);
      await ticks(150);
      // (straight down at 7 m/s — about its rotors' own induced velocity in hover, 7,2 m/s: the ring's core)
      await thumb("v", -7);
      await app.waitOptional("(__bh.touch(), __bh.drone.state().climbMs < -5.5)", 10_000);
      const down = await sample(100);
      const s4 = await state();
      await thumb("h", 10);
      await app.waitOptional("(__bh.touch(), Math.abs((__bh.drone.state().agl ?? 0) - 10) < 2)", 20_000);
      console.log(
        `  descent at ${s4.climbMs.toFixed(1)} m/s: body rates RMS ${down.rms.toFixed(3)} rad/s (×${(down.rms / hover.rms).toFixed(1)} the hover's), ring ${down.ring.toFixed(3)}`,
      );
      check(s4.climbMs < -5, `descending at ${s4.climbMs.toFixed(1)} m/s`);
      check(down.ring < 0.95, `the vortex ring: its rotors' lowest factor ${down.ring.toFixed(3)} (≤ 0,80 at its core)`);
      check(
        down.rms > 3 * hover.rms,
        `the propwash: body rates RMS ${down.rms.toFixed(3)} rad/s, ×${(down.rms / hover.rms).toFixed(1)} the hover's`,
      );
      check(!(await state()).onGround, "caught again in the air");
      await app.stepDone(`propwash ×${(down.rms / hover.rms).toFixed(1)}, anneau ${down.ring.toFixed(2)}`, problems.length === 0);

      // ---------------------------------------------------------------- 5
      await app.step("5 · le vent");
      await app.js(`(() => { __bh.settings.wind = 2; __bh.touch(); return 1; })()`);
      await ticks(150);
      const q0 = await pos();
      await ticks(300);
      const q1 = await pos();
      const wind = await app.js<{ speed: number; from: number } | null>("__bh.camera.windNow");
      const d = Math.hypot(q1[0]! - q0[0]!, q1[1]! - q0[1]!);
      check(wind !== null && wind.speed > 3, `a moderate wind said: ${wind?.speed.toFixed(1)} m/s from ${wind?.from.toFixed(0)}°`);
      check(wind !== null && d / 6 > 0.5 * wind.speed, `carried downwind: ${d.toFixed(1)} m in 6 s (${(d / 6).toFixed(1)} m/s)`);
      await app.shot(`${OUT}/vent.png`);
      await app.js(`(() => { __bh.settings.wind = 0; __bh.touch(); return 1; })()`);
      await frames(10);
      check((await app.js<unknown>("__bh.camera.windNow")) === null, "the wind set back to calm: none said");
      await app.stepDone(`${d.toFixed(0)} m en 6 s dans ${wind?.speed.toFixed(1)} m/s`, problems.length === 0);

      // ---------------------------------------------------------------- 6
      await app.step("6 · posé");
      await thumb("v", -1);
      const landed = await app.waitOptional("(__bh.touch(), __bh.drone.state().onGround)", 30_000);
      await app.js("(clearInterval(window.__thT), window.__trigger(0), true)");
      check(landed !== null, "set down");
      await frames(10);
      await tap(0);
      await app.waitOptional("(__bh.touch(), !__bh.drone.state().armed)", 3_000);
      check(!(await state()).armed, "disarmed by A");
      const ms = await app.js<number[]>(
        `(() => { const P = Object.getPrototypeOf(__bh.camera); P.droneStep = P.__droneStep0; return window.__dms; })()`,
      );
      const sorted = [...ms].sort((a, b) => a - b);
      const q = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] ?? 0;
      const cost = { frames: ms.length, p50: q(0.5), p95: q(0.95), max: sorted.at(-1) ?? 0 };
      console.log(`  COST ${JSON.stringify(cost)}`);
      await Bun.write(
        `${OUT}/air.json`,
        JSON.stringify({ cost, hover, down, calmDrift, windDrift: d, wind, descent: s4.climbMs, ms }, null, 1),
      );
      check(
        ms.length > 100 && cost.p95 < 16,
        `its flight's cost with the air: ${cost.p50.toFixed(2)} ms median, ${cost.p95.toFixed(2)} ms p95`,
      );
      check(app.cdp.errors.length === 0, `no page errors (${app.cdp.errors.slice(0, 3).join(" | ")})`);
      await app.stepDone(`coût ${cost.p50.toFixed(2)} / ${cost.p95.toFixed(2)} ms`, problems.length === 0);
    } finally {
      app.close();
    }
    if (problems.length) console.log(`\n  FAILED:\n  - ${problems.join("\n  - ")}`);
    expect(problems).toEqual([]);
  },
  400_000,
);
