import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// journey — The FPV radio (PLAN-DRONE-SIM-AAA DS3d): an EdgeTX transmitter plugged in by USB, simulated in the page (navigator.
// getGamepads: its USB ids 1209:4f54, no "standard" mapping, as the hotas e2e does), wired TAER with its throttle and its pitch
// reversed — an order and directions its preset (AETR) reads wrong —, calibrated by the player's clicks, then flying the drone:
//   - the radio listed in the controllers' screen as an FPV radio, its channels read by its preset: wrong (the witness — the
//     throttle's channel read as the roll);
//   - the wizard walked by real clicks: Next refused until the move is seen, each stick to its end, the arm switch, the mode switch
//     through its three positions, the turtle's; its profile kept for the model (localStorage) and read from now: each function
//     on its channel, reversed where it is; Escape stops a second calibration before it closes the screen;
//   - the drone taken, armed by the radio's AUX1 past Betaflight's boot grace (U then says it is the radio's: nothing changes),
//     put in Acro by its AUX2;
//   - flown in Acro by the radio's sticks (a test's thumb in the page: a PD on the pitch angle through the rate stick, the roll held
//     level, a PI on the height with the tilt's feed-forward — the channels only, as a pilot's thumbs) at about 30 m/s some 6 m over
//     the runway: its speed, its height kept, the frames' rate and the Earth's tiles pending at that speed (DS2's criterion);
//   - slowed, back in Angle by the AUX2, set down and disarmed by the AUX1.
// Steps: 1 boot · 2 the radio listed · 3 calibrated · 4 armed, Acro · 5 at 30 m/s · 6 landed. Shots in remote-results/drone-radio/.
// Duration: ~3 min on this Mac (Le Bourget from the e2e cache). Done when: the six steps' checks said and none failed; the speed, the
// height, the frames and the tiles printed.
afterAll(stopServer);

const OUT = "remote-results/drone-radio";

// (the radio: TAER — CH1 throttle reversed (down reads +0.98), CH2 aileron, CH3 elevator reversed, CH4 rudder —, CH5 the arm switch
// (low −1 · high +1), CH6 a three-position mode switch (−1 Angle · 0 Horizon · +1 Acro), CH7 the turtle's (low −1); at rest)
const FAKE = `(() => {
  const REST = [0.98, 0, 0, 0, -1, -1, -1, 0];
  const pad = { index: 0, id: "EdgeTX RadioMaster TX16S Joystick (Vendor: 1209 Product: 4f54)", connected: true, mapping: "",
    timestamp: 0, axes: REST.slice(), buttons: Array.from({ length: 8 }, () => ({ pressed: false, touched: false, value: 0 })),
    vibrationActuator: null };
  window.__radio = pad;
  window.__REST = REST;
  // (the sticks and switches as a pilot moves them: roll right +, pitch forward +, yaw right + (−1…1), the throttle 0…1)
  window.__sticks = (o) => {
    const a = pad.axes;
    if (o.throttle !== undefined) a[0] = 0.98 - 1.96 * o.throttle;
    if (o.roll !== undefined) a[1] = 0.97 * o.roll;
    if (o.pitch !== undefined) a[2] = -0.97 * o.pitch;
    if (o.yaw !== undefined) a[3] = 0.97 * o.yaw;
    if (o.arm !== undefined) a[4] = o.arm ? 1 : -1;
    if (o.mode !== undefined) a[5] = { angle: -1, horizon: 0, acro: 1 }[o.mode];
    if (o.turtle !== undefined) a[6] = o.turtle ? 1 : -1;
    pad.timestamp = performance.now();
  };
  navigator.getGamepads = () => [pad];
  return true;
})()`;

interface Radio {
  name: string;
  model: string;
  calibrated: boolean;
  channels: { fn: string; axis: number; us: number; range?: [number, number]; on?: boolean; invert?: boolean }[];
  read: { roll: number; pitch: number; yaw: number; throttle: number; switches: Record<string, boolean> };
}

interface St {
  flown: boolean;
  armed: boolean;
  mode: string;
  flying: string;
  armingDisabled: string[];
  onGround: boolean;
  agl: number | null;
  groundMs: number;
  pitchDeg: number;
  rollDeg: number;
}

test.skipIf(!E2E)(
  "the FPV radio: listed, calibrated by clicks (TAER, reversed channels), arming and switching modes by its AUX, flying Acro at 30 m/s",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const problems: string[] = [];
    const check = (ok: boolean, what: string) => {
      console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`);
      if (!ok) problems.push(what);
      return ok;
    };
    const app = await App.boot({ width: 1280, height: 800, hash: "scene=game:artemis", tiles: true });
    app.steps(["1 · démarrage", "2 · la radio", "3 · calibrée", "4 · armée, Acro", "5 · à 30 m/s", "6 · posé"]);
    const radio = () => app.js<Radio | null>("(__bh.touch(), __bh.drone.radio())");
    const state = () => app.js<St | null>("(__bh.touch(), __bh.drone.state())");
    const frames = (n = 3) =>
      app.js(
        `new Promise((ok) => { let k = ${n}; const f = () => (--k <= 0 ? ok(true) : requestAnimationFrame(f)); requestAnimationFrame(f); })`,
      );
    const set = async (o: Record<string, unknown>) => {
      await app.js(`(window.__sticks(${JSON.stringify(o)}), true)`);
      await frames();
    };
    const rest = async () => {
      await app.js("(window.__radio.axes = window.__REST.slice(), true)");
      await frames();
    };
    const step = () => app.js<string>(`document.querySelector("[data-testid=radio-wizard]")?.dataset.step ?? "none"`);
    const nextOk = () => app.js<boolean>(`!document.querySelector("[data-testid=radio-cal-next]")?.disabled`);
    try {
      // ---------------------------------------------------------------- 1
      await app.step("1 · démarrage");
      await app.js(`(() => { Object.assign(__bh.settings, { earthPipeline: "raster", dof: false, motionBlur: 0, wind: 0, damage: false });
      __bh.game.setDate("2026-06-21T10:00:00Z"); __bh.settings.animate = true; __bh.settings.vessel = "f35"; __bh.touch(); return 1; })()`);
      await app.waitFor(`(__bh.touch(), __bh.fleet.active === "f35")`, 20_000);
      await app.js(`(() => { __bh.game.lineUp("Paris – Le Bourget"); __bh.touch(); return 1; })()`);
      await app.js(FAKE);
      // (no stored calibration from an earlier run: the radio as it comes)
      await app.js(`(Object.keys(localStorage).filter((k) => k.endsWith("kerr.radios")).forEach((k) => localStorage.removeItem(k)), true)`);
      await app.dataSettled("Le Bourget's ground", { maxMs: 90_000 });
      await app.stepDone("F-35 aligné au Bourget, radio branchée");

      // ---------------------------------------------------------------- 2
      await app.step("2 · la radio");
      const r0 = await radio();
      check(!!r0 && r0.model === "1209:4f54" && !r0.calibrated, `seen by __bh.drone.radio(): ${r0?.name} (${r0?.model}), not calibrated`);
      // (the witness: read by its preset (AETR), this TAER radio at rest has its throttle channel as the roll, the elevator as the
      // throttle)
      check(
        !!r0 && r0.read.roll > 0.9 && Math.abs(r0.read.throttle - 0.5) < 0.05,
        `its preset reads it wrong: roll ${r0?.read.roll.toFixed(2)}, throttle ${r0?.read.throttle.toFixed(2)} at rest`,
      );
      await app.press("Escape");
      await app.waitFor(`!!document.querySelector("[data-testid=pause-group-settings]")`, 5000);
      await app.click("[data-testid=pause-group-settings]");
      await app.click("[data-testid=pause-controls]");
      await app.waitFor(`!!document.querySelector("[data-testid=controls]")`);
      await app.click("[data-testid=controls-pads]");
      await app.waitFor(`!!document.querySelector("[data-testid=pads]")`);
      await app.waitFor(`!!document.querySelector('[data-testid="pads-dev-1209:4f54"]')`, 5000);
      const tag = await app.js<string>(`document.querySelector('[data-testid="pads-dev-1209:4f54"]').textContent`);
      check(/radio FPV|FPV radio/.test(tag), `listed as an FPV radio: « ${tag} »`);
      await app.click('[data-testid="pads-dev-1209:4f54"]');
      await app.waitFor(`!!document.querySelector("[data-testid=radio-calibrate]")`, 5000);
      const table0 = await app.js<string[]>(
        `[...document.querySelectorAll("[data-testid=radio-channels] .ps-ch")].map((e) => e.textContent)`,
      );
      check(table0.length === 8, `its channels shown: ${table0.join(" | ")}`);
      await app.shot(`${OUT}/radio-listee.png`);
      await app.stepDone("radio listée, lue par son profil d'origine", problems.length === 0);

      // ---------------------------------------------------------------- 3
      await app.step("3 · calibrée");
      await app.click("[data-testid=radio-calibrate]");
      await app.waitFor(`!!document.querySelector("[data-testid=radio-wizard]")`, 5000);
      await rest();
      check((await step()) === "rest" && (await nextOk()), "step 1: at rest, Next lit");
      await app.click("[data-testid=radio-cal-next]");
      // (the sweep: both sticks round their ends, a few times)
      check((await step()) === "sweep" && !(await nextOk()), "step 2: the sweep — Next refused before the sticks moved");
      for (let k = 0; k < 3; k++) {
        await app.js("(window.__radio.axes.splice(0, 4, -0.98, -0.97, -0.97, -0.97), true)");
        await frames();
        await app.js("(window.__radio.axes.splice(0, 4, 0.98, 0.97, 0.97, 0.97), true)");
        await frames();
      }
      await rest();
      check(await nextOk(), "the sweep seen: Next lit");
      await app.click("[data-testid=radio-cal-next]");
      const sticks: [string, Record<string, unknown>][] = [
        ["throttle", { throttle: 1 }],
        ["roll", { roll: 1 }],
        ["pitch", { pitch: 1 }],
        ["yaw", { yaw: 1 }],
        ["arm", { arm: true }],
      ];
      for (const [name, move] of sticks) {
        const s = await step();
        const before = await nextOk();
        await set(move);
        const after = await nextOk();
        check(s === name && !before && after, `step « ${name} »: Next refused until moved (${before} → ${after})`);
        await app.click("[data-testid=radio-cal-next]");
        const seen = await app.js<string>(`document.querySelector(".ps-seen")?.textContent ?? ""`);
        console.log(`    ${seen}`);
        await rest();
      }
      // (the mode switch through its three positions — the arm switch kept down from here)
      check((await step()) === "mode", "step « mode »");
      await set({ mode: "horizon" });
      await set({ mode: "acro" });
      await app.click("[data-testid=radio-cal-next]");
      await rest();
      check((await step()) === "turtle", "step « turtle » (Skip offered)");
      await set({ turtle: true });
      await app.shot(`${OUT}/assistant.png`);
      await app.click("[data-testid=radio-cal-next]");
      await rest();
      await app.waitFor(`!document.querySelector("[data-testid=radio-wizard]")`, 5000);
      const r1 = (await radio())!;
      const ch = (fn: string) => r1.channels.find((c) => c.fn === fn);
      check(r1.calibrated, "calibrated: its profile kept and read");
      check(
        ch("throttle")?.axis === 0 &&
          ch("throttle")?.invert === true &&
          ch("roll")?.axis === 1 &&
          ch("pitch")?.axis === 2 &&
          ch("pitch")?.invert === true &&
          ch("yaw")?.axis === 3,
        `each stick on its channel: ${r1.channels
          .slice(0, 4)
          .map((c) => `${c.fn} CH${c.axis + 1}${c.invert ? " inv" : ""}`)
          .join(", ")}`,
      );
      check(
        ch("arm")?.axis === 4 && ch("angle")?.axis === 5 && ch("horizon")?.axis === 5 && ch("turtle")?.axis === 6,
        `the switches: ${r1.channels
          .slice(4)
          .map((c) => `${c.fn} CH${c.axis + 1} [${c.range?.join("–")}]`)
          .join(", ")}`,
      );
      check(
        Math.abs(r1.read.roll) < 0.02 && r1.read.throttle < 0.02 && !r1.read.switches.arm && r1.read.switches.angle === true,
        `read right at rest: roll ${r1.read.roll.toFixed(2)}, throttle ${r1.read.throttle.toFixed(2)}, disarmed, Angle`,
      );
      const kept = await app.js<boolean>(
        `(() => { const k = Object.keys(localStorage).find((x) => x.endsWith("kerr.radios")); return !!k && JSON.parse(localStorage.getItem(k))[0].calibrated; })()`,
      );
      check(kept, "kept in the browser for its model");
      const tag1 = await app.js<string>(`document.querySelector(".ps-head .ps-tag")?.textContent ?? ""`);
      check(/calibrée|calibrated/.test(tag1), `the screen says so: « ${tag1} »`);
      await app.shot(`${OUT}/calibree.png`);
      // (Escape stops a calibration under way before it closes the screen)
      await app.click("[data-testid=radio-calibrate]");
      await app.waitFor(`!!document.querySelector("[data-testid=radio-wizard]")`, 5000);
      await app.press("Escape");
      await app.waitFor(`!document.querySelector("[data-testid=radio-wizard]")`, 5000);
      check(
        await app.js<boolean>(`!!document.querySelector("[data-testid=pads]")`),
        "Escape: the calibration stopped, the screen still open",
      );
      check((await radio())!.calibrated, "the profile kept through it");
      await app.click("[data-testid=pads-back]");
      await app.waitFor(`!!document.querySelector("[data-testid=controls]")`);
      await app.press("Escape");
      await app.press("Escape");
      await app.waitFor(`!document.querySelector(".k-modal")`, 5000);
      await app.stepDone("TAER, gaz et tangage inversés, appris", problems.length === 0);

      // ---------------------------------------------------------------- 4
      await app.step("4 · armée, Acro");
      const took = await app.js<string | null>("__bh.drone.fly()");
      check(took === null, `the drone taken (${took ?? "done"})`);
      await app.waitFor(`(__bh.touch(), __bh.fleet.active === "drone")`, 10_000);
      const booted = await app.waitOptional(`(__bh.touch(), !__bh.drone.state().armingDisabled.includes("BOOTGRACE"))`, 15_000);
      check(booted !== null, "the boot grace over");
      await set({ arm: true });
      const armed = await app.waitOptional(`(__bh.touch(), __bh.drone.state().armed)`, 5_000);
      check(armed !== null, "armed by the radio's AUX1");
      await app.press("KeyU", "u");
      await Bun.sleep(300);
      check((await state())!.armed, "U does not disarm it: the arm switch is the radio's");
      await set({ mode: "acro" });
      await Bun.sleep(200);
      const s4 = (await state())!;
      check(s4.mode === "acro", `Acro by the radio's AUX2 (${s4.mode})`);
      await app.stepDone("armée par AUX1, Acro par AUX2", problems.length === 0);

      // ---------------------------------------------------------------- 5
      await app.step("5 · à 30 m/s");
      // (the thumbs: the throttle a PI on the height over the ground with the tilt's feed-forward (thrust ~ throttle², so
      // 1/√cos), the climb damped; the pitch a PD on the pitch angle through Acro's rate stick; the roll held level — the
      // channels only, at 50 Hz. Its samples kept: speed, height, the tiles pending, the frames)
      await app.js(`(() => {
        const R = (window.__thumb = { target: 6, theta: 0, i: 0, on: true, last: null, t: performance.now(),
          n: 0, vMax: 0, hMin: 1e9, hMax: -1e9, fast: 0, pend: [], ortho: [], gaps: [] });
        clearInterval(window.__thumbT);
        window.__thumbT = setInterval(() => {
          const s = __bh.drone.state();
          const now = performance.now(), dt = Math.max(0.005, (now - R.t) / 1000);
          R.t = now;
          if (!s || !R.on) return;
          const h = s.agl ?? s.heightOverHomeM, e = R.target - h;
          R.i = Math.max(-0.4, Math.min(0.4, R.i + e * 0.05 * dt));
          const tilt = Math.abs(s.pitchDeg) * Math.PI / 180;
          const ff = 0.3 / Math.sqrt(Math.max(Math.cos(tilt), 0.15));
          const q = R.last === null ? 0 : (s.pitchDeg - R.last) / dt;
          R.last = s.pitchDeg;
          window.__sticks({
            throttle: Math.max(0, Math.min(1, ff + R.i + 0.08 * e - 0.1 * s.climbMs)),
            pitch: Math.max(-1, Math.min(1, 0.02 * (s.pitchDeg - R.theta) + 0.002 * q)),
            roll: Math.max(-1, Math.min(1, -0.02 * s.rollDeg)),
          });
          if (R.sample) {
            const t = __bh.renderer.earthTiles;
            R.n++; R.vMax = Math.max(R.vMax, s.groundMs); R.hMin = Math.min(R.hMin, h); R.hMax = Math.max(R.hMax, h);
            if (s.groundMs > 25) { R.fast++; R.pend.push(t.pending ?? 0); R.ortho.push(t.orthoPending ?? 0); }
          }
        }, 20);
        // (the frames' intervals, by rAF)
        let last = performance.now();
        const f = (now) => { if (R.sample) R.gaps.push(now - last); last = now; if (R.on) requestAnimationFrame(f); };
        requestAnimationFrame(f);
        return 1; })()`);
      const up = await app.waitOptional(`(__bh.touch(), (__bh.drone.state().agl ?? 0) > 4.5)`, 15_000);
      check(up !== null, "lifted to its 6 m in Acro");
      await Bun.sleep(2500);
      // (the run: the nose brought down to 79° over 4 s, held)
      await app.js(`(() => { const R = window.__thumb; R.sample = true; const t0 = performance.now();
        clearInterval(window.__rampT); window.__rampT = setInterval(() => {
          R.theta = -79 * Math.min(1, (performance.now() - t0) / 4000); }, 20); return 1; })()`);
      await app.js(`(() => { __bh.settings.shipMount = "chase"; __bh.refresh(); __bh.touch(); return 1; })()`);
      // (over 25 m/s for 5 s — 250 samples at 50 Hz —, then 10 s: the run measured)
      const fastOn = await app.waitOptional("(__bh.touch(), window.__thumb.fast >= 250)", 20_000);
      check(fastOn !== null, "over 25 m/s for 5 s");
      await app.shot(`${OUT}/acro-30ms.png`);
      await app.waitOptional("(__bh.touch(), window.__thumb.fast >= 425)", 10_000);
      await app.js(`(() => { __bh.settings.shipMount = "cockpit"; __bh.refresh(); __bh.touch(); return 1; })()`);
      await Bun.sleep(1500);
      await app.shot(`${OUT}/acro-30ms-fpv.png`);
      const run = await app.js<{
        n: number;
        vMax: number;
        hMin: number;
        hMax: number;
        fast: number;
        pend: number[];
        ortho: number[];
        gaps: number[];
      }>(`(() => { const R = window.__thumb; R.sample = false; clearInterval(window.__rampT);
        return { n: R.n, vMax: R.vMax, hMin: R.hMin, hMax: R.hMax, fast: R.fast, pend: R.pend, ortho: R.ortho, gaps: R.gaps }; })()`);
      const sorted = [...run.gaps].sort((a, b) => a - b);
      const q = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] ?? 0;
      const fast = {
        vMax: run.vMax,
        hMin: run.hMin,
        hMax: run.hMax,
        fastS: run.fast * 0.02,
        frameP50: q(0.5),
        frameP95: q(0.95),
        fps: 1000 / (q(0.5) || 1),
        pendMax: Math.max(0, ...run.pend),
        pendMean: run.pend.reduce((a, b) => a + b, 0) / Math.max(1, run.pend.length),
        pendShare: run.pend.filter((x) => x > 0).length / Math.max(1, run.pend.length),
        orthoMax: Math.max(0, ...run.ortho),
      };
      console.log(`  FAST ${JSON.stringify(fast)}`);
      await Bun.write(`${OUT}/fast.json`, JSON.stringify({ ...fast, gaps: run.gaps, pend: run.pend, ortho: run.ortho }, null, 1));
      check(run.vMax > 27, `Acro at about 30 m/s: ${run.vMax.toFixed(1)} m/s at most, ${fast.fastS.toFixed(1)} s over 25 m/s`);
      check(run.hMin > 1.5 && run.hMax < 14, `low over the ground all along: ${run.hMin.toFixed(1)}–${run.hMax.toFixed(1)} m`);
      check(run.gaps.length > 100, `the frames at that speed: ${fast.frameP50.toFixed(1)} ms median, ${fast.frameP95.toFixed(1)} ms p95`);
      console.log(
        `  tiles pending at > 25 m/s: max ${fast.pendMax}, mean ${fast.pendMean.toFixed(1)}, ${(fast.pendShare * 100).toFixed(0)} % of samples; ortho max ${fast.orthoMax}`,
      );
      await app.stepDone(`${run.vMax.toFixed(0)} m/s à ${run.hMin.toFixed(0)}–${run.hMax.toFixed(0)} m`, problems.length === 0);

      // ---------------------------------------------------------------- 6
      await app.step("6 · posé");
      // (the nose up to brake, then level; Angle by the AUX2; the height brought to the ground)
      await app.js("(window.__thumb.theta = 35, 1)");
      await app.waitOptional("(__bh.touch(), __bh.drone.state().groundMs < 6)", 10_000);
      await app.js("(window.__thumb.theta = 0, 1)");
      await set({ mode: "angle" });
      await Bun.sleep(300);
      check((await state())!.mode === "angle", "back in Angle by the AUX2");
      await app.js(`(() => { window.__thumb.on = false; clearInterval(window.__thumbT); window.__sticks({ pitch: 0, roll: 0 });
        const R = { target: (__bh.drone.state().agl ?? 6), i: 0 };
        clearInterval(window.__down); window.__down = setInterval(() => {
          const s = __bh.drone.state(); if (!s) return;
          R.target = Math.max(-1, R.target - 0.03);
          const h = s.agl ?? 0, e = R.target - h;
          R.i = Math.max(-0.25, Math.min(0.35, R.i + e * 0.0015));
          window.__sticks({ throttle: s.onGround ? 0 : Math.max(0, Math.min(1, 0.3 + R.i + 0.035 * e - 0.05 * s.climbMs)) });
        }, 20); return 1; })()`);
      const down = await app.waitOptional("(__bh.touch(), __bh.drone.state().onGround)", 25_000);
      check(down !== null, "set down on the ground under it");
      await app.js("(clearInterval(window.__down), window.__sticks({ throttle: 0 }), 1)");
      await Bun.sleep(400);
      await set({ arm: false });
      const off = await app.waitOptional("(__bh.touch(), !__bh.drone.state().armed)", 5_000);
      check(off !== null, "disarmed by the radio's AUX1");
      await app.shot(`${OUT}/pose.png`);
      await app.stepDone("posé, désarmé par AUX1", problems.length === 0);
      check(app.cdp.errors.length === 0, `no page errors (${app.cdp.errors.slice(0, 3).join(" | ")})`);
    } finally {
      app.close();
    }
    if (problems.length) console.log(`\n  FAILED:\n  - ${problems.join("\n  - ")}`);
    expect(problems).toEqual([]);
  },
  600_000,
);
