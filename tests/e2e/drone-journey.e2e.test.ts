import { afterAll, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// journey — the flown drone's reference journey (PLAN-DRONE-SIM-AAA §10, DS12), end to end in one page at the Champ-de-Mars, on an
// Xbox pad simulated in the page (Sam, DS-S20: no FPV radio) — each of §10's steps by the player's own entries:
//   1. the F-35 over the Champ-de-Mars, the 5″ freestyle chosen, the pad plugged in (not a radio: its own layout, mode 2);
//   2. taken; A with the throttle up refused and said (Betaflight's THROTTLE), down then A: armed; lifted by the trigger without a jolt;
//   3. Acro by X; its roll rate changed in flight: flown at once (`state().tuning`), armed still, no jump in its attitude; Angle again;
//   4. the propwash: climbed to 40 m, straight down at 7 m/s — its body rates' RMS several times the climb's —, caught again;
//   5. a tree: set down 7 m before a trunk, run at it by the right stick — struck, a prop damaged, said on the OSD —; ⇧X new props;
//      then upside down on the lawn: A refused, B (turtle) and A, the roll stick levers it over; B off;
//   6. three laps of the Champ-de-Mars by the demonstration (the pad unplugged: its sticks would take the hand back), timed to the
//      hundredth, the ghost on the drone's line from lap 2;
//   7. the photo drone (720 g) chosen and taken at the relaunch (Y); climbed, the gimbal down (RT); a wind: in its normal mode it
//      holds its place; ⌫ lets its holds go and says so, its mode kept; X to ATTI: it drifts with the wind;
//   8. the budgets of §10, measured (objectives, not gates): `droneStep` per frame (≤ 0.5 ms M1 Max, ≤ 1 ms kerr-mini) and the
//      frames' intervals at low height and in the race.
// Steps: 1 boot · 2 armed · 3 acro · 4 propwash · 5 tree, turtle · 6 race · 7 photo · 8 budgets. Shots and `journey.json` in
// remote-results/drone-journey/.
// Duration: ~9 min on kerr-mini (estimated; 6 min headed on the M1 Max, run 20261211-154448 — Paris from the e2e cache, the race 2 min).
// Done when: every step's checks said and none failed.
afterAll(stopServer);

const OUT = "remote-results/drone-journey";
const FIELD = { lat: 48.8556, lon: 2.298 };

// (the pad: 4 axes — LX, LY (down +), RX, RY (down +) —, 17 buttons as the standard mapping has them: 0 A, 1 B, 2 X, 3 Y, 7 RT)
const FAKE = `(() => {
  const pad = { index: 0, id: "Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)", connected: true,
    mapping: "standard", timestamp: 0, axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })), vibrationActuator: null };
  window.__pad = pad;
  window.__btn = (i, v) => { const b = pad.buttons[i]; b.value = +v; b.pressed = v > 0.5; b.touched = v > 0; pad.timestamp = performance.now(); };
  window.__axes = (o) => { for (const [k, v] of Object.entries(o)) pad.axes[Number(k)] = v; pad.timestamp = performance.now(); };
  window.__trigger = (v) => { const b = pad.buttons[7]; b.value = v; b.pressed = v > 0.05; b.touched = v > 0; pad.timestamp = performance.now(); };
  window.__plug = (on) => { navigator.getGamepads = on ? () => [pad] : () => []; return on; };
  window.__plug(true);
  return true;
})()`;

// (the thumb on the trigger, every 20 ms: a PI on the height over the ground — mode "h", its target approached at 1 m/s — or on
// the climb rate — mode "v"; off: the trigger left alone)
const THUMB = `(() => {
  const T = (window.__th = { mode: "off", target: 0, want: null, i: 0, n: 0 });
  clearInterval(window.__thT);
  window.__thT = setInterval(() => {
    const s = __bh.drone.state();
    if (T.mode === "off" || !s || !s.armed) return;
    let u;
    if (T.mode === "h") {
      const h = s.agl ?? 0;
      T.want ??= h;
      T.want += Math.max(-0.02, Math.min(0.02, T.target - T.want));
      const e = T.want - h;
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

// (in the page, each frame: the body rates' squares and the frames' intervals by phase; the drone set down at an offset; droneStep
// timed)
const HELPERS = `(() => {
  const S = (window.__smp = { n: 0, w2: 0, reset() { this.n = 0; this.w2 = 0; } });
  const F = (window.__ft = { phase: "", last: 0, by: {} });
  const f = (t) => {
    const D = __bh.camera.droneRun?.flight;
    if (D) { const w = D.state.w; S.n++; S.w2 += w[0] * w[0] + w[1] * w[1]; }
    if (F.phase && F.last) (F.by[F.phase] ??= []).push(t - F.last);
    F.last = t;
    requestAnimationFrame(f);
  };
  requestAnimationFrame(f);
  window.__put = (east, north, hdg) => {
    const s = __bh.drone.state();
    const lat = s.lat + north / 111132, lon = s.lon + east / (111320 * Math.cos(s.lat * Math.PI / 180));
    const R = __bh.camera.droneRun;
    R.flight.place({ lat: lat * Math.PI / 180, lon: lon * Math.PI / 180, heading: hdg * Math.PI / 180 });
    R.home = R.flight.home; R.homeH = R.flight.geodetic().h;
    return 1;
  };
  const P = Object.getPrototypeOf(__bh.camera);
  if (!P.__droneStep0) P.__droneStep0 = P.droneStep;
  const ms = (window.__dms = []);
  const by = (window.__dmsBy = {});
  P.droneStep = function (...a) { const t = performance.now(); const r = P.__droneStep0.apply(this, a); const d = performance.now() - t;
    ms.push(d); (by[F.phase || "ground"] ??= []).push(d); return r; };
  return 1; })()`;

interface Solid {
  kind: string;
  east: number;
  north: number;
  bottom: number;
  top: number;
  width: number;
  depth: number;
  dist: number;
}
interface St {
  flown: boolean;
  armed: boolean;
  mode: string;
  armingDisabled: string[];
  onGround: boolean;
  agl: number | null;
  lat: number;
  lon: number;
  h: number;
  groundMs: number;
  climbMs: number;
  pitchDeg: number;
  rollDeg: number;
  props: number[];
  hits: { count: number; byMat: Record<string, number> };
  airframe: { id: string; family: string };
  tuning: { ratesType: string; maxRateDps: number[] };
  photo: { mode: string; gimbalDeg: number; holdingPlace: boolean; holdingHeight: boolean; homeM: number } | null;
  race: { status: string; ready: boolean; demo: boolean; lapTimes: number[]; clock: number; ghost: number[] | null } | null;
}

const quant = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const q = (p: number) => s[Math.min(s.length - 1, Math.floor(p * s.length))] ?? 0;
  return { n: s.length, p50: q(0.5), p95: q(0.95), max: s.at(-1) ?? 0 };
};

test.skipIf(!E2E)(
  "the drone's journey (§10): pad, armed, acro and its rates in flight, the propwash, a tree and the turtle, three laps with the ghost, the photo drone in the wind, ⌫",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const problems: string[] = [];
    const check = (ok: boolean, what: string) => {
      console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`);
      if (!ok) problems.push(what);
      return ok;
    };
    const out: Record<string, unknown> = {};
    const app = await App.boot({ width: 1280, height: 800, hash: "scene=game:artemis", tiles: true });
    app.steps([
      "1 · démarrage",
      "2 · armé, décollé",
      "3 · acro, rates en vol",
      "4 · le propwash",
      "5 · un arbre, la tortue",
      "6 · trois tours, le fantôme",
      "7 · le drone photo au vent, ⌫",
      "8 · les budgets",
    ]);
    const state = () => app.js<St>("(__bh.touch(), __bh.drone.state())");
    const solids = (reach: number) => app.js<Solid[]>(`(__bh.touch(), __bh.drone.solids(${reach}))`);
    const frames = (n = 4) =>
      app.js(
        `new Promise((ok) => { let k = ${n}; const f = () => (--k <= 0 ? ok(true) : requestAnimationFrame(f)); requestAnimationFrame(f); })`,
      );
    const seconds = (s: number) => app.js(`new Promise((ok) => setTimeout(() => ok(true), ${Math.round(s * 1000)}))`);
    const tap = async (i: number) => {
      await app.js(`(window.__btn(${i}, 1), true)`);
      await frames();
      await app.js(`(window.__btn(${i}, 0), true)`);
      await frames();
    };
    const thumb = (mode: "h" | "v" | "off", target = 0) =>
      app.js(
        `(Object.assign(window.__th, { mode: "${mode}", target: ${target}, want: null }), ${mode === "off" ? "window.__trigger(0), " : ""}true)`,
      );
    const ticks = async (n: number, maxMs = 20_000) => {
      const n0 = await app.js<number>("window.__th.n");
      return app.waitOptional(`(__bh.touch(), window.__th.n >= ${n0 + n})`, maxMs);
    };
    const rms = async (n: number) => {
      await app.js("(window.__smp.reset(), true)");
      await ticks(n);
      const s = await app.js<{ n: number; w2: number }>("({ ...window.__smp })");
      return Math.sqrt(s.w2 / Math.max(1, s.n));
    };
    const phase = (p: string) => app.js(`(window.__ft.phase = ${JSON.stringify(p)}, true)`);
    const mount = async (m: string) => {
      await app.js(`(() => { __bh.settings.shipMount = "${m}"; __bh.refresh(); __bh.touch(); return 1; })()`);
      await seconds(1.5);
    };
    const warn = () =>
      app.js<string>(
        `(() => { const w = document.querySelector("[data-testid=drone-osd-warn]"); return w && !w.hidden ? w.textContent : ""; })()`,
      );
    const toasts = () => app.js<string>(`[...document.querySelectorAll(".sp-toast")].map((e) => e.textContent).join(" | ")`);
    const settle = (what: string, maxMs = 90_000) =>
      app.dataSettled(what, { maxMs }).catch((e) => console.log(`  (note: ${String((e as Error).message ?? e)})`));

    try {
      // ---------------------------------------------------------------- 1
      await app.step("1 · démarrage");
      await app.js(`(() => { Object.assign(__bh.settings, { earthPipeline: "raster", dof: false, motionBlur: 0, wind: 0,
        weather: "fair", damage: false, droneStickMode: "2", droneThrottle: "trigger", dronePreset: "fpv5-freestyle" });
      __bh.game.setDate("2026-06-21T10:00:00Z"); __bh.settings.animate = true; __bh.settings.vessel = "f35"; __bh.touch(); return 1; })()`);
      await app.waitFor(`(__bh.touch(), __bh.fleet.active === "f35")`, 20_000);
      // (the F-35 at 120 m over the Champ de Mars, its throttle set — it does not glide at idle while the drone is taken from it)
      await app.js(
        `(() => { __bh.game.flyAt(${FIELD.lat}, ${FIELD.lon}, 120, 320, 90); __bh.camera.pilot.throttle = 0.8; __bh.touch(); return 1; })()`,
      );
      await app.js(FAKE);
      // (the drone taken at once, as drone-crash does: the jet flies on at 90 m/s — waited for first, 11 Dec 2026, it had flown 10 km
      // away and the drone was set down far from the park's trees; set down before its ground is known, it waits for it — DS12)
      const took = await app.js<string | null>("__bh.drone.fly()");
      await app.waitFor(`(__bh.touch(), __bh.fleet.active === "drone")`, 10_000);
      await settle("the Champ de Mars' ground", 120_000);
      await app.stepDone("F-35 au-dessus du Champ-de-Mars, drone pris, manette Xbox branchée");

      // ---------------------------------------------------------------- 2
      await app.step("2 · armé, décollé");
      check(took === null, `the 5″ freestyle taken over the Champ-de-Mars (${took ?? "done"})`);
      const at = await state();
      const off = Math.hypot((at.lat - FIELD.lat) * 111_132, (at.lon - FIELD.lon) * 111_320 * Math.cos((FIELD.lat * Math.PI) / 180));
      check(off < 400, `set down in the park: ${off.toFixed(0)} m from its centre`);
      await app.js(HELPERS);
      await app.js(THUMB);
      const s2a = await state();
      check(s2a.airframe.id === "fpv5-freestyle" && s2a.onGround && !s2a.armed, `on the lawn, disarmed (${s2a.airframe.id})`);
      check((await app.js<unknown>("__bh.drone.radio()")) === null, "the Xbox pad: its own layout, not a radio");
      const booted = await app.waitOptional(`(__bh.touch(), !__bh.drone.state().armingDisabled.includes("BOOTGRACE"))`, 15_000);
      check(booted !== null, "Betaflight's boot grace over");
      // (the throttle up, then A: refused, the reason said)
      await app.js("(window.__trigger(0.5), true)");
      await frames(6);
      await tap(0);
      await frames(6);
      const s2b = await state();
      check(
        !s2b.armed && s2b.armingDisabled.includes("THROTTLE"),
        `A with the throttle up: refused (${s2b.armingDisabled.join(", ")} · OSD « ${await warn()} »)`,
      );
      await tap(0);
      await app.js("(window.__trigger(0), true)");
      await frames(6);
      await tap(0);
      const armed = await app.waitOptional("(__bh.touch(), __bh.drone.state().armed)", 3_000);
      check(armed !== null, `the throttle down, A: armed (${(await state()).armingDisabled.join(", ") || "none"})`);
      // (lifted to 4 m: its climb sampled every 50 ms — no jolt: no climb over 3 m/s, no step in it over 1 m/s)
      await phase("low");
      await app.js(`(() => { const L = (window.__lift = []); clearInterval(window.__liftT);
        window.__liftT = setInterval(() => L.push(__bh.drone.state().climbMs), 50); return 1; })()`);
      await thumb("h", 4);
      const up = await app.waitOptional("(__bh.touch(), (__bh.drone.state().agl ?? 0) > 3.5)", 15_000);
      await ticks(100);
      const lift = await app.js<number[]>("(clearInterval(window.__liftT), window.__lift)");
      const jump = Math.max(0, ...lift.slice(1).map((v, i) => Math.abs(v - lift[i]!)));
      check(up !== null, `lifted by the trigger to ${(await state()).agl?.toFixed(1)} m`);
      check(
        Math.max(...lift) < 3 && jump < 1,
        `without a jolt: climb ≤ ${Math.max(...lift).toFixed(2)} m/s, its largest step ${jump.toFixed(2)} m/s per 50 ms`,
      );
      await mount("chase");
      await app.shot(`${OUT}/1-decolle.png`);
      await app.stepDone(`armé, décollé à 4 m`, problems.length === 0);

      // ---------------------------------------------------------------- 3
      await app.step("3 · acro, rates en vol");
      await tap(2);
      await tap(2);
      check((await state()).mode === "acro", `X twice: ${(await state()).mode}`);
      await ticks(50);
      const r0 = (await state()).tuning.maxRateDps[0]!;
      const set0 = await app.js<number>("__bh.settings.droneRollRate");
      const att0 = await state();
      await app.js(`(() => { __bh.settings.droneRollRate = ${set0} + 3; __bh.touch(); return 1; })()`);
      await frames(2);
      const s3 = await state();
      const r1 = s3.tuning.maxRateDps[0]!;
      check(r1 > r0 + 10, `its roll rate raised in flight: flown at once, ${r0.toFixed(0)} → ${r1.toFixed(0)} °/s at full stick`);
      check(
        s3.armed && Math.abs(s3.rollDeg - att0.rollDeg) < 3 && Math.abs(s3.pitchDeg - att0.pitchDeg) < 3,
        `no jump: armed, its attitude ${att0.rollDeg.toFixed(1)}/${att0.pitchDeg.toFixed(1)}° → ${s3.rollDeg.toFixed(1)}/${s3.pitchDeg.toFixed(1)}°`,
      );
      // (a roll asked in Acro — the right stick half over for 0.4 s, then back: the drone rolls, its rate the stick's)
      const roll0 = (await state()).rollDeg;
      await app.js("(window.__axes({ 2: 0.25 }), true)");
      await seconds(0.25);
      const rolling = await app.js<number>("Math.hypot(...__bh.camera.droneRun.flight.state.w) * 180 / Math.PI");
      await app.js("(window.__axes({ 2: -0.25 }), true)");
      await seconds(0.25);
      await app.js("(window.__axes({ 2: 0 }), true)");
      check(rolling > 20, `Acro: the stick asks a rate (${rolling.toFixed(0)} °/s at a quarter stick, from roll ${roll0.toFixed(0)}°)`);
      await app.js(`(() => { __bh.settings.droneRollRate = ${set0}; __bh.touch(); return 1; })()`);
      await tap(2);
      await ticks(100);
      const s3b = await state();
      check(s3b.mode === "angle" && Math.abs(s3b.rollDeg) < 10, `X: back to Angle, level (roll ${s3b.rollDeg.toFixed(1)}°)`);
      out.rates = { before: r0, after: r1, rolling };
      await app.stepDone(`rate ${r0.toFixed(0)} → ${r1.toFixed(0)} °/s en vol`, problems.length === 0);

      // ---------------------------------------------------------------- 4
      await app.step("4 · le propwash");
      await phase("air");
      await thumb("v", 5);
      await app.waitOptional("(__bh.touch(), __bh.drone.state().climbMs > 4)", 8_000);
      const climb = await rms(100);
      await thumb("h", 40);
      const high = await app.waitOptional("(__bh.touch(), (__bh.drone.state().agl ?? 0) > 37)", 30_000);
      check(high !== null, `climbed to 40 m (${(await state()).agl?.toFixed(1)} m)`);
      await ticks(100);
      await thumb("v", -7);
      await app.waitOptional("(__bh.touch(), __bh.drone.state().climbMs < -5.5)", 10_000);
      const down = await rms(80);
      const s4 = await state();
      await thumb("h", 4);
      await app.waitOptional("(__bh.touch(), Math.abs((__bh.drone.state().agl ?? 0) - 4) < 1.5)", 25_000);
      check(s4.climbMs < -5, `straight down at ${s4.climbMs.toFixed(1)} m/s`);
      check(
        down > 2 * climb,
        `the propwash felt going down, not up: body rates RMS ${down.toFixed(3)} rad/s down, ${climb.toFixed(3)} climbing (×${(down / climb).toFixed(1)})`,
      );
      check(!(await state()).onGround, "caught again in the air");
      out.propwash = { climb, down, descent: s4.climbMs };
      await app.stepDone(`propwash ×${(down / climb).toFixed(1)} en descente`, problems.length === 0);

      // ---------------------------------------------------------------- 5
      await app.step("5 · un arbre, la tortue");
      await thumb("v", -1);
      await app.waitOptional("(__bh.touch(), __bh.drone.state().onGround)", 15_000);
      await thumb("off");
      await tap(0);
      await app.waitOptional("(__bh.touch(), !__bh.drone.state().armed)", 3_000);
      const S5 = await solids(70);
      const trunk = S5.filter((s) => s.kind === "trunk")[0];
      if (check(!!trunk, `a tree near (${trunk ? `${trunk.dist.toFixed(0)} m` : "none"})`)) {
        await app.js(`window.__put(${trunk!.east}, ${trunk!.north - 7}, 0)`);
        await frames(10);
        await tap(0);
        await app.waitOptional("(__bh.touch(), __bh.drone.state().armed)", 3_000);
        await phase("low");
        await thumb("h", 1.5);
        await app.waitOptional("(__bh.touch(), (__bh.drone.state().agl ?? 0) > 1.2)", 8_000);
        const clean = await rms(60);
        await app.js("(window.__axes({ 3: -0.6 }), true)");
        await seconds(3);
        await app.js("(window.__axes({ 3: 0 }), true)");
        await seconds(1);
        const s5 = await state();
        check((s5.hits.byMat.wood ?? 0) + (s5.hits.byMat.foliage ?? 0) > 0, `struck the tree: ${JSON.stringify(s5.hits.byMat)}`);
        check(
          s5.props.some((h) => h < 1),
          `a prop damaged: ${s5.props.map((h) => h.toFixed(2)).join(" ")}`,
        );
        const w5 = await warn();
        check(/PROP|HÉLICE/.test(w5), `said on its OSD: « ${w5} »`);
        await mount("chase");
        await app.shot(`${OUT}/2-arbre.png`);
        // (felt: the body rates' RMS still airborne with it, against the clean hover's — noted, the wobble small at 1.5 m)
        if (!s5.onGround && s5.armed) out.felt = { clean, damaged: await rms(60) };
        console.log(`  felt: ${JSON.stringify(out.felt ?? "on the ground after the strike")}`);
        await thumb("off");
        await app.waitOptional("(__bh.touch(), __bh.drone.state().onGround)", 10_000);
        if ((await state()).armed) await tap(0);
      }
      // (⇧X: new props, set down where it was set down)
      // (twice: in flight the first only cuts the throttle)
      for (let k = 0; k < 2; k++) await app.press("KeyX", "X", { shift: true });
      await frames(6);
      check(
        (await state()).props.every((h) => h === 1),
        "⇧X: new props",
      );
      // (upside down on the nearest clear spot of the lawn — 4 m from every solid's box)
      const S6 = await solids(70);
      const gap = (e: number, n: number) =>
        Math.min(99, ...S6.map((s) => Math.max(Math.abs(e - s.east) - s.width / 2, Math.abs(n - s.north) - s.depth / 2)));
      let spot: [number, number] | null = null;
      for (let r = 0; r <= 48 && !spot; r += 4)
        for (let a = 0; a < 360 && !spot; a += 15) {
          const e = r * Math.sin((a * Math.PI) / 180),
            n = r * Math.cos((a * Math.PI) / 180);
          if (gap(e, n) > 4) spot = [e, n];
        }
      if (spot) await app.js(`window.__put(${spot[0]}, ${spot[1]}, 0)`);
      await frames(10);
      await app.js(`(() => { const F = __bh.camera.droneRun.flight; F.state.q.set([0, 1, 0, 0]); F.state.p[2] += 0.08; return 1; })()`);
      await seconds(1.5);
      const s5a = await state();
      check(Math.abs(s5a.rollDeg) > 150 && s5a.onGround, `on its back (roll ${s5a.rollDeg.toFixed(0)}°)`);
      await tap(0);
      await frames(6);
      check(!(await state()).armed, `A: it will not arm upside down (${(await state()).armingDisabled.join(", ")})`);
      await tap(0);
      await tap(1);
      await tap(0);
      const turtle = await app.waitOptional("(__bh.touch(), __bh.drone.state().armed)", 5_000);
      check(turtle !== null, "B then A: armed in turtle");
      await app.shot(`${OUT}/3-tortue-avant.png`);
      await app.js("(window.__axes({ 2: 1 }), true)");
      await seconds(2);
      await app.js("(window.__axes({ 2: 0 }), true)");
      await seconds(1);
      const s5b = await state();
      check(Math.abs(s5b.rollDeg) < 20, `the roll stick held 2 s: levered upright (roll ${s5b.rollDeg.toFixed(0)}°)`);
      await tap(1);
      await app.waitOptional("(__bh.touch(), !__bh.drone.state().armed)", 3_000);
      await seconds(0.8);
      const s5c = await state();
      check(!s5c.armed && s5c.onGround && Math.abs(s5c.rollDeg) < 15, `B off: disarmed, on its feet (roll ${s5c.rollDeg.toFixed(0)}°)`);
      await app.shot(`${OUT}/4-tortue-apres.png`);
      await phase("");
      await app.stepDone("arbre touché, hélice dite, retourné par la tortue", problems.length === 0);

      // ---------------------------------------------------------------- 6
      await app.step("6 · trois tours, le fantôme");
      // (the pad unplugged: the demonstration flies through the sticks, and any of the pad's would take the hand back)
      await app.js("window.__plug(false)");
      const r6 = await app.js<string>(`__bh.drone.race("champ-de-mars")`);
      check(/start gate|porte de départ/i.test(r6), `the Champ-de-Mars begun: ${r6}`);
      // (the course's scene loaded before the demonstration flies it — 11 Dec 2026, first run: still 246 relief tiles coming)
      await settle("the course's scene", 120_000);
      await app.waitFor(`(__bh.touch(), __bh.drone.state().race?.ready)`, 30_000);
      await app.js(`__bh.drone.relaunch()`);
      await app.js(`__bh.drone.demo(true)`);
      await phase("race");
      const started = await app.waitOptional(`(__bh.touch(), __bh.drone.state().race.status === "run")`, 40_000);
      check(started !== null, "through the start gate: the clock runs");
      await mount("cockpit");
      await seconds(4);
      await app.shot(`${OUT}/5-course-fpv.png`);
      const lap1 = await app.waitOptional(`(__bh.touch(), __bh.drone.state().race.lapTimes.length >= 1)`, 120_000);
      check(lap1 !== null, `lap 1: ${(await state()).race?.lapTimes[0]?.toFixed(2)} s`);
      await mount("chase");
      await app.js(`(() => {
        const R = (window.__gh = { n: 0, max: 0, sum: 0 });
        clearInterval(window.__ghT);
        window.__ghT = setInterval(() => { const s = __bh.drone.state(); const r = s?.race;
          if (!r || r.status !== "run" || !r.ghost || r.clock < 0.5 || r.lapTimes.length !== 1) return;
          const g = r.ghost, D = Math.PI / 180, a = 6378137, f = 1 / 298.257223563, e2 = f * (2 - f);
          const la = s.lat * D, lo = s.lon * D, N = a / Math.sqrt(1 - e2 * Math.sin(la) ** 2);
          const p = [(N + s.h) * Math.cos(la) * Math.cos(lo), (N + s.h) * Math.cos(la) * Math.sin(lo), (N * (1 - e2) + s.h) * Math.sin(la)];
          const d = Math.hypot(g[0] - p[0], g[1] - p[1], g[2] - p[2]);
          R.n++; R.sum += d; R.max = Math.max(R.max, d); }, 100);
        return 1; })()`);
      await seconds(8);
      await app.shot(`${OUT}/6-fantome.png`);
      const lap2 = await app.waitOptional(`(__bh.touch(), __bh.drone.state().race.lapTimes.length >= 2)`, 120_000);
      const gh = await app.js<{ n: number; max: number; sum: number }>("(clearInterval(window.__ghT), window.__gh)");
      check(lap2 !== null, "lap 2 flown");
      check(
        gh.n > 100 && gh.max < 4,
        `the ghost on its line through lap 2: ${(gh.sum / Math.max(gh.n, 1)).toFixed(2)} m on average, ${gh.max.toFixed(2)} m at most (${gh.n} samples)`,
      );
      const done = await app.waitOptional(`(__bh.touch(), __bh.drone.state().race.status === "done")`, 120_000);
      const s6 = await state();
      const L = s6.race?.lapTimes ?? [];
      check(done !== null && L.length === 3, `three laps: ${L.map((x) => x.toFixed(2)).join(" · ")} s`);
      // (the judge times the crossing between two steps — 8 kHz —, not a rounded clock: the laps alike, as drone-race checks)
      check(
        L.length === 3 && Math.max(...L) - Math.min(...L) < 2,
        `the same line each lap (within 2 s): ${L.map((x) => x.toFixed(2)).join(" · ")}`,
      );
      check(s6.hits.count === 0, `nothing struck (${s6.hits.count})`);
      await phase("");
      out.race = { laps: L, ghostMax: gh.max, ghostMean: gh.sum / Math.max(gh.n, 1) };
      await app.js(`(() => { __bh.drone.demo(false); __bh.drone.race(null); return 1; })()`);
      await app.stepDone(`3 tours ${L.map((x) => x.toFixed(2)).join(" / ")} s, fantôme ≤ ${gh.max.toFixed(2)} m`, problems.length === 0);

      // ---------------------------------------------------------------- 7
      await app.step("7 · le drone photo au vent, ⌫");
      await phase("photo");
      await app.js(`(() => { __bh.settings.dronePreset = "photo-720"; __bh.touch(); return window.__plug(true); })()`);
      await frames(6);
      await tap(3);
      await app.waitOptional(`(__bh.touch(), __bh.drone.state().airframe.id === "photo-720")`, 5_000);
      const s7 = await state();
      check(s7.airframe.id === "photo-720" && !!s7.photo, `Y: the 720 g photo drone taken at the relaunch (mode ${s7.photo?.mode})`);
      await app.waitOptional(`(__bh.touch(), !__bh.drone.state().armingDisabled.includes("BOOTGRACE"))`, 15_000);
      await tap(0);
      check((await app.waitOptional("(__bh.touch(), __bh.drone.state().armed)", 3_000)) !== null, "armed by A");
      // (the left stick up 6 s: ~35 m, over the alleys' trees)
      await app.js("(window.__axes({ 1: -1 }), true)");
      await seconds(6);
      await app.js("(window.__axes({ 1: 0 }), true)");
      await seconds(2.5);
      await app.js("(window.__btn(7, 1), true)");
      await seconds(0.3);
      await app.js("(window.__btn(7, 0), true)");
      const s7a = await state();
      check((s7a.agl ?? 0) > 25, `climbed to ${(s7a.agl ?? 0).toFixed(0)} m`);
      check((s7a.photo?.gimbalDeg ?? 0) < -15, `RT: the gimbal down (${s7a.photo?.gimbalDeg.toFixed(0)}°)`);
      // (a moderate wind: in its normal mode it holds its place — GNSS —)
      await app.js(`(() => { __bh.settings.wind = 2; __bh.touch(); return 1; })()`);
      await seconds(3);
      const wind = await app.js<{ speed: number; from: number } | null>("__bh.camera.windNow");
      const pos = () => app.js<number[]>("[...__bh.camera.droneRun.flight.state.p]");
      const p0 = await pos();
      await seconds(5);
      const p1 = await pos();
      const held = Math.hypot(p1[0]! - p0[0]!, p1[1]! - p0[1]!);
      check(wind !== null && wind.speed > 3, `the wind said: ${wind?.speed.toFixed(1)} m/s from ${wind?.from.toFixed(0)}°`);
      check(held < 2, `normal mode in the wind: its place held (${held.toFixed(2)} m in 5 s)`);
      await mount("cockpit");
      await app.shot(`${OUT}/7-nacelle-vent.png`);
      // (⌫: its holds let go and said, its mode kept)
      const h7 = (await state()).photo!;
      check(h7.holdingPlace && h7.holdingHeight, "holding its place and its height");
      await app.press("Backspace", "Backspace");
      await frames(3);
      const t7 = await toasts();
      const m7 = (await state()).photo?.mode;
      check(/tenue de position|position hold/i.test(t7), `⌫: its holds let go, said (« ${t7} »)`);
      check(m7 === "normal", `⌫: its mode kept (${m7})`);
      // (X twice: sport, ATTI — level, its height held, drifting with the wind)
      await tap(2);
      await tap(2);
      check((await state()).photo?.mode === "atti", `X twice: ${(await state()).photo?.mode}`);
      await seconds(2);
      const q0 = await pos();
      await seconds(5);
      const q1 = await pos();
      const drift = Math.hypot(q1[0]! - q0[0]!, q1[1]! - q0[1]!);
      check(
        wind !== null && drift / 5 > 0.5 * wind.speed,
        `ATTI: carried by the wind, ${drift.toFixed(1)} m in 5 s (${(drift / 5).toFixed(1)} m/s)`,
      );
      await mount("chase");
      await app.shot(`${OUT}/8-atti.png`);
      out.photo = { wind, held, drift };
      await app.js(`(() => { __bh.settings.wind = 0; __bh.touch(); return 1; })()`);
      await tap(3);
      await app.waitOptional("(__bh.touch(), __bh.drone.state().onGround && !__bh.drone.state().armed)", 5_000);
      await app.stepDone(`tenu ${held.toFixed(1)} m au vent, ATTI ${drift.toFixed(0)} m en 5 s`, problems.length === 0);

      // ---------------------------------------------------------------- 8
      await app.step("8 · les budgets");
      const ms = await app.js<number[]>(
        `(() => { const P = Object.getPrototypeOf(__bh.camera); P.droneStep = P.__droneStep0; return window.__dms; })()`,
      );
      const ft = await app.js<Record<string, number[]>>("window.__ft.by");
      const cost = quant(ms);
      const low = quant(ft.low ?? []);
      const race = quant(ft.race ?? []);
      // (by phase: on the ground, at low height and in the trees, in the open air, in the race — its gates solid —, the photo drone)
      const byPhase = await app.js<Record<string, number[]>>("window.__dmsBy");
      const stepBy = Object.fromEntries(Object.entries(byPhase).map(([k, v]) => [k, quant(v)]));
      const framesBy = Object.fromEntries(Object.entries(ft).map(([k, v]) => [k, quant(v)]));
      for (const [k, q] of Object.entries(stepBy))
        console.log(`  BUDGET droneStep ${k}: ${q.p50.toFixed(2)} ms median, ${q.p95.toFixed(2)} p95 over ${q.n} frames`);
      for (const [k, q] of Object.entries(framesBy))
        console.log(`  BUDGET frames ${k}: ${q.p50.toFixed(1)} ms median, ${q.p95.toFixed(1)} p95 over ${q.n}`);
      console.log(`  BUDGET droneStep ${JSON.stringify(cost)}`);
      out.budget = { droneStep: cost, stepBy, framesBy };
      check(
        cost.n > 1000 && cost.p95 < 5,
        `droneStep measured over ${cost.n} frames: ${cost.p50.toFixed(2)} ms median, ${cost.p95.toFixed(2)} ms p95 (objective ≤ 0.5 ms M1 Max, ≤ 1 ms kerr-mini)`,
      );
      check(
        low.n > 100 && race.n > 100,
        `frames sampled: ${low.n} low, ${race.n} in the race (median ${low.p50.toFixed(1)} / ${race.p50.toFixed(1)} ms)`,
      );
      await app.stepDone(
        `droneStep ${cost.p50.toFixed(2)} ms ; images ${low.p50.toFixed(1)} ms au ras du sol, ${race.p50.toFixed(1)} ms en course`,
        problems.length === 0,
      );
      check(app.cdp.errors.length === 0, `no page errors (${app.cdp.errors.slice(0, 3).join(" | ")})`);
    } finally {
      writeFileSync(`${OUT}/journey.json`, JSON.stringify(out, null, 1));
      try {
        await app.js(`(() => { clearInterval(window.__thT); clearInterval(window.__ghT); __bh.drone.demo(false); __bh.drone.race(null);
          __bh.settings.dronePreset = "fpv5-freestyle"; __bh.settings.wind = 0; return 1; })()`);
      } catch {}
      app.close();
    }
    if (problems.length) console.log(`\n  FAILED:\n  - ${problems.join("\n  - ")}`);
    expect(problems).toEqual([]);
  },
  1_200_000,
);
