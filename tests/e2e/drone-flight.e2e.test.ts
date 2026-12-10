import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// journey — The flown drone's milestone (PLAN-DRONE-SIM-AAA DS2f): a real flight, in real time, on the Earth's real relief at
// Le Bourget, through the player's entries — no scripted state:
//   - taken from the F-35's seat (__bh.drone.fly(), as TARS's « prends le drone »), set down on the runway, disarmed, its OSD shown;
//   - armed by the real key U past Betaflight's boot grace, lifted and held about 15 m over the ground by the throttle (a test's
//     regulator in the page, in place of the pilot's thumb: the throttle only — the sticks are the real keys);
//   - flown forward by the real key W (pitch down: Angle's 60° at most) for 8 s, as fast as Angle lets it (~17.5 m/s: its drag —
//     the rotors' linear 0.4 s⁻¹ and the frame's quadratic, CONSTANTES-5POUCES — equals the 60° tilt's 1.73 g there): its speed, its
//     height kept over the ground, its flight's cost per frame (the controller's droneStep timed in the page: Betaflight's loop at
//     8 kHz and its physics) and the frames' rate;
//   - a drone's flight played again by the GIS (tests/fixtures/drone/concorde.kmz) at the same time: both fly, neither touches the
//     other (the piloted one still flown, armed, its camera; the replayed one playing);
//   - set down by the throttle on the ground under it, disarmed by U: landed, its OSD « DISARMED »;
//   - left for the F-35 and taken back: parked where it stood, its pack kept.
// Steps: 1 boot · 2 taken · 3 armed, lifted · 4 forward · 5 the GIS's drone too · 6 landed · 7 parked, taken back.
// Shots in remote-results/drone-flight/. Duration: ~3 min on this Mac (Le Bourget from the e2e cache).
// Done when: the seven steps' checks said and none failed; the cost and the speeds printed.
afterAll(stopServer);

const OUT = "remote-results/drone-flight";
const FIX = `${import.meta.dir}/../fixtures/drone/concorde.kmz`;

interface St {
  flown: boolean;
  armed: boolean;
  mode: string;
  armingDisabled: string[];
  onGround: boolean;
  agl: number | null;
  heightOverHomeM: number;
  groundMs: number;
  climbMs: number;
  pitchDeg: number;
  battery: { voltage: number; usedMah: number };
  armedS: number;
  lat: number;
  lon: number;
  h: number;
}

test.skipIf(!E2E)(
  "the flown drone's milestone: taken, armed, flown forward over the real relief, landed, parked — the GIS's drone flying too",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const problems: string[] = [];
    const check = (ok: boolean, what: string) => {
      console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`);
      if (!ok) problems.push(what);
      return ok;
    };
    const app = await App.boot({ width: 1280, height: 800, hash: "scene=game:artemis", tiles: true });
    app.steps([
      "1 · démarrage",
      "2 · le drone pris",
      "3 · armé, décollé",
      "4 · en avant",
      "5 · le drone du SIG aussi",
      "6 · posé",
      "7 · garé, repris",
    ]);
    const state = () => app.js<St | null>("(__bh.touch(), __bh.drone.state())");
    const warn = () =>
      app.js<string>(
        `(() => { const w = document.querySelector("[data-testid=drone-osd-warn]"); return w && !w.hidden ? w.textContent : ""; })()`,
      );
    try {
      // ---------------------------------------------------------------- 1
      await app.step("1 · démarrage");
      await app.js(`(() => { Object.assign(__bh.settings, { earthPipeline: "raster", dof: false, motionBlur: 0, wind: 0, damage: false });
      __bh.game.setDate("2026-06-21T10:00:00Z"); __bh.settings.animate = true; __bh.settings.vessel = "f35"; __bh.touch(); return 1; })()`);
      await app.waitFor(`(__bh.touch(), __bh.fleet.active === "f35")`, 20_000);
      await app.js(`(() => { __bh.game.lineUp("Paris – Le Bourget"); __bh.touch(); return 1; })()`);
      await app.dataSettled("Le Bourget's ground", { maxMs: 90_000 });
      await app.stepDone("F-35 aligné au Bourget");

      // ---------------------------------------------------------------- 2
      await app.step("2 · le drone pris");
      const took = await app.js<string | null>("(window.__askedAt = __bh.voice.asked.length, __bh.drone.fly())");
      check(took === null, `taken from the seat (${took ?? "done"})`);
      await app.waitFor(`(__bh.touch(), __bh.fleet.active === "drone")`, 10_000);
      const s0 = (await state())!;
      console.log(`  ${JSON.stringify(s0)}`);
      check(s0.flown && !s0.armed && s0.onGround, "flown, disarmed, on the ground");
      check(s0.mode === "angle", `Angle by default (${s0.mode})`);
      check(s0.agl !== null && s0.agl > 0.015 && s0.agl < 0.045, `on its frame: ${((s0.agl ?? 0) * 100).toFixed(1)} cm over the ground`);
      await app.shot(`${OUT}/pris.png`);
      await app.stepDone("posé sur la piste", problems.length === 0);

      // ---------------------------------------------------------------- 3
      await app.step("3 · armé, décollé");
      // (Betaflight's boot grace: 5 s of the drone's own time — real time here, the game running)
      const booted = await app.waitOptional(`(__bh.touch(), !__bh.drone.state().armingDisabled.includes("BOOTGRACE"))`, 15_000);
      check(booted !== null, "the boot grace over");
      await app.press("KeyU", "u");
      const armed = await app.waitOptional(`(__bh.touch(), __bh.drone.state().armed)`, 5_000);
      check(armed !== null, `armed by U (${await warn()})`);
      // (the test's regulator: the throttle only, as a thumb would hold a height — a PI on the height over the ground, the climb
      // damped; the samples of its flight kept for the steps below)
      await app.js(`(() => {
        const R = (window.__reg = { target: 15, i: 0, on: true, n: 0, hMin: 1e9, hMax: -1e9, vMax: 0, pitchMin: 0 });
        clearInterval(window.__regT);
        window.__regT = setInterval(() => {
          const s = __bh.drone.state();
          if (!s || !R.on || !s.armed) return;
          const h = s.agl ?? s.heightOverHomeM, e = R.target - h;
          R.i = Math.max(-0.25, Math.min(0.35, R.i + e * 0.0015));
          __bh.camera.pilot.throttle = Math.max(0, Math.min(1, 0.3 + R.i + 0.035 * e - 0.05 * s.climbMs));
          if (R.sample) { R.n++; R.hMin = Math.min(R.hMin, h); R.hMax = Math.max(R.hMax, h); R.vMax = Math.max(R.vMax, s.groundMs);
            R.pitchMin = Math.min(R.pitchMin, s.pitchDeg); }
        }, 20);
        return 1; })()`);
      const up = await app.waitOptional(`(__bh.touch(), (__bh.drone.state().agl ?? 0) > 12)`, 15_000);
      const s1 = (await state())!;
      check(up !== null, `lifted: ${(s1.agl ?? 0).toFixed(1)} m over the ground`);
      check(!s1.onGround, "off the ground");
      await Bun.sleep(2500);
      const s1b = (await state())!;
      check(Math.abs((s1b.agl ?? 0) - 15) < 3, `held near 15 m: ${(s1b.agl ?? 0).toFixed(1)} m`);
      await app.js(`(() => { __bh.settings.shipMount = "chase"; __bh.refresh(); __bh.touch(); return 1; })()`);
      await Bun.sleep(1500);
      await app.shot(`${OUT}/stationnaire.png`);
      await app.stepDone("15 m au-dessus de la piste", problems.length === 0);

      // ---------------------------------------------------------------- 4
      await app.step("4 · en avant");
      // (the flight's cost: the controller's droneStep timed in the page, each frame — Betaflight's loop and the physics at 8 kHz
      // for that frame's time —, and the frames counted)
      await app.js(`(() => {
        const P = Object.getPrototypeOf(__bh.camera);
        if (!P.__droneStep0) P.__droneStep0 = P.droneStep;
        const ms = (window.__dms = []);
        P.droneStep = function (...a) { const t = performance.now(); const r = P.__droneStep0.apply(this, a); ms.push(performance.now() - t); return r; };
        window.__f0 = __bh.renderer.completedFrames; window.__t0 = performance.now();
        window.__reg.sample = true; return 1; })()`);
      const from = (await state())!;
      // (the real key W held: pitch down — in Angle, the drone tilts to 60° at most and runs forward)
      await app.hold("KeyW", 8000);
      const run = await app.js<{
        n: number;
        hMin: number;
        hMax: number;
        vMax: number;
        pitchMin: number;
        frames: number;
        s: number;
        ms: number[];
      }>(`(() => { const R = window.__reg; R.sample = false;
        const P = Object.getPrototypeOf(__bh.camera); P.droneStep = P.__droneStep0;
        return { n: R.n, hMin: R.hMin, hMax: R.hMax, vMax: R.vMax, pitchMin: R.pitchMin,
          frames: __bh.renderer.completedFrames - window.__f0, s: (performance.now() - window.__t0) / 1000, ms: window.__dms }; })()`);
      const to = (await state())!;
      const sorted = [...run.ms].sort((a, b) => a - b);
      const q = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] ?? 0;
      const metres = (() => {
        const r = Math.PI / 180;
        const dn = (to.lat - from.lat) * r * 6_371_000,
          de = (to.lon - from.lon) * r * 6_371_000 * Math.cos(from.lat * r);
        return Math.hypot(dn, de);
      })();
      const cost = {
        frames: run.frames,
        fps: run.frames / run.s,
        stepP50: q(0.5),
        stepP95: q(0.95),
        stepMax: sorted.at(-1) ?? 0,
        steps: run.ms.length,
        vMax: run.vMax,
        metres,
        hMin: run.hMin,
        hMax: run.hMax,
        pitchMin: run.pitchMin,
      };
      console.log(`  COST ${JSON.stringify(cost)}`);
      await Bun.write(`${OUT}/cost.json`, JSON.stringify({ ...cost, ms: run.ms }, null, 1));
      // (Angle's terminal speed at 60°, height held: ~17.5 m/s by the model's sourced drag — the first run's 17.49 m/s, 10 Dec)
      check(run.vMax > 15, `ran forward: ${run.vMax.toFixed(1)} m/s at most, ${metres.toFixed(0)} m flown`);
      check(run.pitchMin < -20 && run.pitchMin > -65, `tilted forward within Angle's 60°: ${run.pitchMin.toFixed(1)}°`);
      check(run.hMin > 2, `never touched the ground: ${run.hMin.toFixed(1)}–${run.hMax.toFixed(1)} m over it`);
      check(
        run.ms.length > 100 && cost.stepP95 < 16,
        `its flight's cost: ${cost.stepP50.toFixed(2)} ms median, ${cost.stepP95.toFixed(2)} ms p95 a frame`,
      );
      await app.shot(`${OUT}/en-avant.png`);
      await app.stepDone(`${run.vMax.toFixed(0)} m/s, ${cost.stepP50.toFixed(2)} ms/image`, problems.length === 0);

      // ---------------------------------------------------------------- 5
      await app.step("5 · le drone du SIG aussi");
      const kmz = new Uint8Array(await Bun.file(FIX).arrayBuffer());
      await app.js(
        `(async () => { __bh.gis.flight(true); await __bh.gis.addFile("concorde.kmz", new Uint8Array(${JSON.stringify([...kmz])})); return 1; })()`,
      );
      await app.js(`(__bh.gis.track.play(), 1)`);
      const playing = await app.waitOptional("(__bh.touch(), __bh.gis.track.active()?.state === 'playing')", 60_000);
      check(playing !== null, "the GIS's drone playing while the drone is flown");
      const t1 = await app.js<number>("__bh.gis.track.active()?.t ?? -1");
      await Bun.sleep(2000);
      const both = await app.js<{
        t: number;
        active: string;
        armed: boolean;
        mount: string;
      }>(`(() => ({ t: __bh.gis.track.active()?.t ?? -1,
        active: __bh.fleet.active, armed: __bh.drone.state().armed, mount: __bh.settings.shipMount }))()`);
      check(both.t > t1, `its time runs (${t1.toFixed(1)} → ${both.t.toFixed(1)} s)`);
      check(both.active === "drone" && both.armed && both.mount === "chase", `the flown drone untouched: ${JSON.stringify(both)}`);
      await app.js("(__bh.gis.track.stop(), 1)");
      await app.stepDone("les deux drones volent", problems.length === 0);

      // ---------------------------------------------------------------- 6
      await app.step("6 · posé");
      // (down by the throttle: the target height brought to the ground at 1.5 m/s)
      await app.js(`(() => { clearInterval(window.__down); window.__down = setInterval(() => {
        window.__reg.target = Math.max(-1, window.__reg.target - 0.03); }, 20); return 1; })()`);
      const down = await app.waitOptional("(__bh.touch(), __bh.drone.state().onGround)", 25_000);
      check(down !== null, "set down on the ground under it");
      await app.js(`(() => { clearInterval(window.__down); clearInterval(window.__regT); __bh.camera.pilot.throttle = 0; return 1; })()`);
      await Bun.sleep(400);
      await app.press("KeyU", "u");
      const off = await app.waitOptional("(__bh.touch(), !__bh.drone.state().armed)", 5_000);
      check(off !== null, "disarmed by U");
      await Bun.sleep(400);
      const s6 = (await state())!;
      check(s6.onGround && s6.agl !== null && s6.agl < 0.1, `landed: ${((s6.agl ?? 0) * 100).toFixed(1)} cm over the ground`);
      check(/DISARMED|DÉSARMÉ/.test(await warn()), "its OSD says DISARMED");
      check(s6.battery.usedMah > 5, `its pack used: ${s6.battery.usedMah.toFixed(0)} mAh`);
      // (an aircraft's voice never on it — the radio heights, the warnings, minimums: the first run heard « Ten » climbing off; TARS's
      // own word on its real lift-off is his, not an aircraft's)
      const lines = await app.js<string[]>(
        "__bh.voice.asked.slice(window.__askedAt ?? 0).filter((l) => l.speaker === 'callout').map((l) => l.id ?? l.text)",
      );
      check(lines.length === 0, `no aircraft's callout through the flight (${lines.join(" | ") || "none"})`);
      await app.shot(`${OUT}/pose.png`);
      await app.stepDone("posé, désarmé", problems.length === 0);

      // ---------------------------------------------------------------- 7
      await app.step("7 · garé, repris");
      await app.js("(__bh.settings.vessel = 'f35', __bh.touch(), 1)");
      await app.waitFor(`(__bh.touch(), __bh.fleet.active === "f35")`, 10_000);
      const parked = (await state())!;
      check(!parked.flown && !parked.armed && parked.onGround, "parked: not flown, disarmed, on the ground");
      const osdShown = await app.js<boolean>(
        `(() => { const r = document.querySelector("[data-testid=drone-osd]"); return !r.hidden && getComputedStyle(r).display !== "none"; })()`,
      );
      check(!osdShown, "its OSD gone with it");
      const back = await app.js<string | null>("__bh.drone.fly()");
      await app.waitFor(`(__bh.touch(), __bh.fleet.active === "drone")`, 10_000);
      const again = (await state())!;
      const r = Math.PI / 180;
      const moved = Math.hypot(
        (again.lat - parked.lat) * r * 6_371_000,
        (again.lon - parked.lon) * r * 6_371_000 * Math.cos(parked.lat * r),
      );
      check(back === null && moved < 0.1, `taken back where it stood (${moved.toFixed(3)} m)`);
      check(Math.abs(again.battery.usedMah - parked.battery.usedMah) < 1, `its pack kept (${again.battery.usedMah.toFixed(0)} mAh used)`);
      await app.stepDone("repris là où il était", problems.length === 0);
      check(app.cdp.errors.length === 0, `no page errors (${app.cdp.errors.slice(0, 3).join(" | ")})`);
    } finally {
      app.close();
    }
    if (problems.length) console.log(`\n  FAILED:\n  - ${problems.join("\n  - ")}`);
    expect(problems).toEqual([]);
  },
  600_000,
);
