// DS1's loop-rate lever (PLAN-DRONE-SIM-AAA §4.2, Q4): the flight controller and the physics at 1, 2, 4 and 8 kHz — what one
// simulated second costs on this machine's CPU, and what the rate does to the step responses (a half-stick step on each axis
// from a hover, the 5-inch freestyle preset). The physics steps at the loop's rate (DroneSim).
//
//   bun scripts/drone-loop-bench.ts [--reps 7] [--out drone-loop-bench.json]
//
// Cost: a 10 s flight (hover, sticks swept), timed whole, the median of --reps runs after a warm-up; one game frame at 60 fps
// needs 1/60 s of flight. A busy machine raises the numbers: the load average is printed with them.

import { cpus, loadavg } from "node:os";
import { DroneSim, defaultFcConfig, idleRadio } from "../src/drone/fc/controller";
import { FPV5_FREESTYLE as af } from "../src/drone/presets";

const arg = (k: string, d: string) => {
  const i = process.argv.indexOf(k);
  return i > 0 ? process.argv[i + 1]! : d;
};
const REPS = Number(arg("--reps", "7"));
const OUT = arg("--out", "drone-loop-bench.json");
const HOVER = -0.535;

function hovering(looptimeUs: number, sensors: boolean) {
  const cfg = defaultFcConfig();
  cfg.looptimeUs = looptimeUs;
  const s = new DroneSim(af, cfg, undefined, sensors);
  s.env.extForce = Float64Array.of(0, 0, af.mass * s.env.g);
  const r = idleRadio();
  s.run(5.2, r);
  r.switches.arm = true;
  s.run(0.1, r);
  r.throttle = HOVER;
  s.run(0.3, r);
  s.env.extForce = undefined;
  s.run(0.5, r);
  return { s, r };
}

// (the steps: the controller's own response, the gyro noiseless; the cost: with the gyro's noise and vibration, as flown)
function step(looptimeUs: number, axis: 0 | 1 | 2) {
  const { s, r } = hovering(looptimeUs, false);
  r[(["roll", "pitch", "yaw"] as const)[axis]] = 0.5;
  const n = Math.round(0.3 / s.dt);
  const y: number[] = [];
  for (let i = 0; i < n; i++) {
    s.step(r);
    y.push(s.fc.gyro.gyroADCf[axis]!);
  }
  const target = s.fc.rc.setpoint[axis]!;
  const sg = Math.sign(target);
  const T = Math.abs(target);
  const v = y.map((x) => x * sg);
  const i10 = v.findIndex((x) => x >= 0.1 * T);
  const i90 = v.findIndex((x) => x >= 0.9 * T);
  let last = 0;
  for (let i = 0; i < v.length; i++) if (Math.abs(v[i]! - T) > 0.05 * T) last = i;
  const ms = (i: number) => +(i * s.dt * 1000).toFixed(2);
  // the trace every ms, for the page's curves
  const every = Math.max(1, Math.round(0.001 / s.dt));
  return {
    rise: ms(i90 - i10),
    overshoot: +(100 * (Math.max(...v) / T - 1)).toFixed(1),
    settle: ms(last),
    trace: v.filter((_, i) => i % every === 0).map((x) => +x.toFixed(1)),
  };
}

function cost(looptimeUs: number): { usPerSimSecond: number; usPer60fpsFrame: number; usPerLoop: number } {
  const runs: number[] = [];
  for (let k = 0; k < REPS + 1; k++) {
    const { s, r } = hovering(looptimeUs, true);
    const n = Math.round(10 / s.dt);
    const t0 = performance.now();
    for (let i = 0; i < n; i++) {
      const ph = (i * s.dt) % 2;
      r.roll = ph < 0.5 ? 0.6 : ph < 1 ? -0.6 : 0;
      r.pitch = ph > 1 && ph < 1.5 ? 0.4 : 0;
      r.yaw = ph > 1.5 ? 0.3 : 0;
      s.step(r);
    }
    if (k > 0) runs.push(((performance.now() - t0) * 1000) / 10);
  }
  runs.sort((a, b) => a - b);
  const med = runs[runs.length >> 1]!;
  return {
    usPerSimSecond: +med.toFixed(0),
    usPer60fpsFrame: +(med / 60).toFixed(1),
    usPerLoop: +(med / (1e6 / looptimeUs)).toFixed(3),
  };
}

const rates = [1000, 500, 250, 125];
const out = {
  machine: `${cpus()[0]?.model ?? "?"} ×${cpus().length}`,
  loadavg: loadavg().map((x) => +x.toFixed(2)),
  bun: Bun.version,
  date: new Date().toISOString(),
  rates: rates.map((lt) => ({
    kHz: 1000 / lt,
    looptimeUs: lt,
    cost: cost(lt),
    steps: { roll: step(lt, 0), pitch: step(lt, 1), yaw: step(lt, 2) },
  })),
};
await Bun.write(OUT, JSON.stringify(out));
for (const r of out.rates)
  console.log(
    `${r.kHz} kHz: ${r.cost.usPerSimSecond} µs per simulated s (${r.cost.usPer60fpsFrame} µs per 60 fps frame, ${r.cost.usPerLoop} µs per loop); ` +
      `roll rise ${r.steps.roll.rise} ms overshoot ${r.steps.roll.overshoot} % settle ${r.steps.roll.settle} ms; ` +
      `pitch ${r.steps.pitch.overshoot} %; yaw ${r.steps.yaw.overshoot} % settle ${r.steps.yaw.settle} ms`,
  );
console.log(`machine ${out.machine}, load ${out.loadavg.join(" ")} → ${OUT}`);
