import { afterAll, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// journey — The photo drone keeps its heading through sideways travellings (Sam, 13 Dec 2026: « 720 g, Sport, vue cockpit, 100 %
// à droite pendant 3 s : 11° de cap au plus fort ; une deuxième fois, 5° à la fin », the left stick untouched). Before the fix this
// e2e saw 7.6° then 13.7° in Sport and 2.9° then 4.9° in Normal at a heading of 248°, the yaw asked nought on every frame: the photo
// pilot ramped its acceleration on east and north apart (the drone pitched under a sideways stick, and that pitch, rolled, turned
// its nose) and held no heading. Now, by a fake Xbox pad in the real page at Le Bourget, the cockpit view: twice 3 s of full right
// stick then 4 s let go, in Sport then Normal — the heading within 1° all along, `__bh.drone.state().photo.holdingHeading` once
// stopped, the yaw asked by the pad nought on every frame. Each frame's figures in remote-results/drone-photo-yaw/trace-*.json.
// Steps: 1 boot · 2 the photo drone taken, armed, climbed · 3 Sport: 2 × 3 s right · 4 Normal: 2 × 3 s right.
// Duration: ~2 min on kerr-mini (Le Bourget from the e2e cache). Done when: both modes' travellings are judged and none failed.
afterAll(stopServer);

const OUT = "remote-results/drone-photo-yaw";
/** the heading's largest gap allowed through a travelling [°] (the fix: 0.25° off-game; before it, 7.6–13.7°) */
const MAX_TURN_DEG = 1;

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

// (each frame: what the game handed the drone's flight, and what it did)
const LOGGER = `(() => {
  window.__yawLog = [];
  let last = performance.now();
  const D = 180 / Math.PI;
  const f = () => {
    const now = performance.now();
    const c = __bh.camera, R = c.droneRun;
    if (R && window.__yawOn) {
      const F = R.flight, s = __bh.drone.state(), P = c.dronePadOut, n = F.navRadio;
      window.__yawLog.push({ t: +(now - window.__yawT0).toFixed(1), dt: +(now - last).toFixed(1),
        hdg: s.headingDeg, roll: s.rollDeg, pitch: s.pitchDeg, v: s.groundMs, mode: s.photo && s.photo.mode,
        holding: !!(s.photo && s.photo.holdingHeading), padRoll: P ? P.roll : null, padYaw: P ? P.yaw : null,
        navYaw: n ? n.yaw : null, wz: F.state.w[2] * D, wind: Array.from(F.env.wind), mount: __bh.settings.shipMount });
    }
    last = now;
    requestAnimationFrame(f);
  };
  requestAnimationFrame(f);
  return true;
})()`;

interface St {
  armed: boolean;
  agl: number | null;
  groundMs: number;
  headingDeg: number;
  airframe: { id: string };
  photo: { mode: string; holdingHeading: boolean } | null;
}

test.skipIf(!E2E)(
  "the photo drone keeps its heading through sideways travellings, Sport then Normal, by an Xbox pad",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const problems: string[] = [];
    const check = (ok: boolean, what: string) => {
      console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`);
      if (!ok) problems.push(what);
      return ok;
    };
    const app = await App.boot({ width: 1280, height: 800, hash: "scene=game:artemis", tiles: true });
    app.steps(["1 · démarrage", "2 · pris, armé, monté", "3 · Sport : 2 × 3 s à droite", "4 · Normal : 2 × 3 s à droite"]);
    const state = () => app.js<St>("(__bh.touch(), __bh.drone.state())");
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
    // ---------------------------------------------------------------- 1
    await app.step("1 · démarrage");
    await app.js(`(() => { Object.assign(__bh.settings, { earthPipeline: "raster", dof: false, motionBlur: 0, wind: 0,
    weather: "fair", damage: false, droneStickMode: "2", droneThrottle: "trigger", dronePreset: "photo-720" });
    __bh.game.setDate("2026-06-21T10:00:00Z"); __bh.settings.animate = true; __bh.settings.vessel = "f35"; __bh.touch(); return 1; })()`);
    await app.waitFor(`(__bh.touch(), __bh.fleet.active === "f35")`, 20_000);
    await app.js(`(() => { __bh.game.lineUp("Paris – Le Bourget"); __bh.touch(); return 1; })()`);
    await app.js(FAKE);
    await app.dataSettled("Le Bourget's ground", { maxMs: 90_000 });
    await app.stepDone("F-35 aligné au Bourget, manette Xbox simulée");

    // ---------------------------------------------------------------- 2
    await app.step("2 · pris, armé, monté");
    const took = await app.js<string | null>("__bh.drone.fly()");
    check(took === null, `the drone taken (${took ?? "done"})`);
    await app.waitFor(`(__bh.touch(), __bh.fleet.active === "drone")`, 10_000);
    const s2 = await state();
    if (!check(s2.airframe.id === "photo-720" && !!s2.photo, `the 720 g photo drone, its pilot there (${s2.airframe.id})`))
      throw new Error(problems.join("; "));
    const booted = await app.waitOptional(`(__bh.touch(), !__bh.drone.state().armingDisabled.includes("BOOTGRACE"))`, 15_000);
    check(booted !== null, "the boot grace over");
    await tap(0);
    check((await app.waitOptional("(__bh.touch(), __bh.drone.state().armed)", 3_000)) !== null, "armed by A");
    await app.js("(window.__axes({ 1: -1 }), true)");
    await seconds(4);
    await app.js("(window.__axes({ 1: 0 }), true)");
    await seconds(3);
    const s2b = await state();
    if (!check((s2b.agl ?? 0) > 10, `climbed to ${(s2b.agl ?? 0).toFixed(1)} m, heading ${s2b.headingDeg.toFixed(1)}°`))
      throw new Error(problems.join("; "));
    check(!!s2b.photo?.holdingHeading, "hovering, its heading held");
    await app.js(`(() => { __bh.settings.shipMount = "cockpit"; __bh.touch(); return 1; })()`);
    await app.js(LOGGER);
    const mount = await app.js<string>("__bh.settings.shipMount");
    check(mount === "cockpit", `the view: ${mount}`);
    await app.stepDone(`à ${(s2b.agl ?? 0).toFixed(0)} m, vue ${mount}`, problems.length === 0);

    const fly = async (mode: string, step: string) => {
      await app.step(step);
      console.log(`  mode: ${await app.js<string>(`__bh.drone.mode(${JSON.stringify(mode)})`)}`);
      await seconds(2);
      check((await state()).photo?.mode === mode, `its mode: ${(await state()).photo?.mode}`);
      await app.js("(window.__yawLog = [], window.__yawT0 = performance.now(), window.__yawOn = true, true)");
      const h0 = (await state()).headingDeg;
      const dh = (h: number) => ((h - h0 + 540) % 360) - 180;
      const legs: string[] = [];
      for (let k = 1; k <= 2; k++) {
        await app.js("(window.__axes({ 2: 1 }), true)");
        await seconds(3);
        const mid = await state();
        await app.js("(window.__axes({ 2: 0 }), true)");
        await seconds(4);
        const end = await state();
        const log = await app.js<{ hdg: number }[]>("window.__yawLog");
        const max = Math.max(...log.map((x) => Math.abs(dh(x.hdg))));
        legs.push(`${max.toFixed(2)}°`);
        check(mid.groundMs > 5, `${mode} travelling ${k}: ${mid.groundMs.toFixed(1)} m/s sideways at the end of the push`);
        check(
          max < MAX_TURN_DEG,
          `${mode} travelling ${k}: the heading within ${max.toFixed(2)}° (< ${MAX_TURN_DEG}°), after ${dh(end.headingDeg).toFixed(2)}°`,
        );
        check(!!end.photo?.holdingHeading, `${mode} travelling ${k}: stopped, its heading held`);
      }
      await app.js("(window.__yawOn = false, true)");
      const log = await app.js<Record<string, unknown>[]>("window.__yawLog");
      writeFileSync(`${OUT}/trace-${mode}.json`, JSON.stringify(log));
      const padYaw = log.filter((x) => typeof x.padYaw === "number" && x.padYaw !== 0).length;
      check(padYaw === 0, `${log.length} frames, the pad's yaw nought on all (${padYaw} not)`);
      const dts = log.map((x) => x.dt as number).sort((a, b) => a - b);
      console.log(
        `  frame dt median ${dts[dts.length >> 1]} ms, p95 ${dts[Math.floor(dts.length * 0.95)]} ms; wind max ${Math.max(...log.map((x) => Math.hypot(...(x.wind as number[])))).toFixed(2)} m/s`,
      );
      await app.shot(`${OUT}/after-${mode}.png`);
      await app.stepDone(`${mode} : cap à ${legs.join(" / ")} au plus`, problems.length === 0);
    };
    // ---------------------------------------------------------------- 3, 4
    await fly("sport", "3 · Sport : 2 × 3 s à droite");
    await fly("normal", "4 · Normal : 2 × 3 s à droite");
    expect(problems).toEqual([]);
  },
  600_000,
);
