// The flown drone's PID controller against Betaflight's own pidController, bit for bit (PLAN-DRONE-SIM-AAA DS1, DS-S2).
// The reference: Betaflight's flight/pid.c and pid_init.c (master e1187fde5) driven through its own unit-test harness, outside
// this repository (~/Documents/DEV/betaflight-sitl/src/test/unit/kerr_pid_vectors_unittest.cc, -ffp-contract=off), with the
// same deterministic inputs as here (an integer LCG, float32 arithmetic). Per scenario: every 10th loop's 15 terms, and an
// FNV-1a hash of all the loops' float32 bits — a single bit off anywhere fails.
import { describe, expect, test } from "bun:test";
import { defaultPidProfile, type PidAxis, PidController, type PidProfile } from "../src/drone/fc/pid";
import v from "./fixtures/dronesim/betaflight-pid-vectors.json";

const F = Math.fround;
const f32 = new Float32Array(1);
const u32 = new Uint32Array(f32.buffer);

interface Scenario {
  name: string;
  looptime: number;
  loops: number;
  mode: number;
  samples: number[][];
  hash: number;
}

function profileFor(mode: number): PidProfile {
  const p = defaultPidProfile();
  if (mode & 16) {
    Object.assign(p, {
      itermRelax: "rpy_inc",
      itermRelaxType: "gyro",
      tpaMode: "pd",
      dtermLpf1Type: "svf",
      dtermLpf2Type: "pt2",
      dtermNotchHz: 260,
      dtermNotchCutoff: 160,
      yawLowpassHz: 0,
      itermRotation: true,
      rateAccelLimit: 50,
      yawRateAccelLimit: 100,
      dMaxGain: 20,
      antiGravityGain: 120,
      tpaLowAlways: true,
    } satisfies Partial<PidProfile>);
  }
  if (mode & 32) {
    Object.assign(p, {
      dtermLpf1Type: "pt3",
      dtermLpf1DynExpo: 0,
      levelRaceMode: true,
      itermRelax: "rp_inc",
      horizonIgnoreSticks: true,
      horizonDelayMs: 0,
      launchControlMode: "full",
      launchControlAngleLimit: 30,
    } satisfies Partial<PidProfile>);
  }
  if (mode & 8) p.launchControlAngleLimit = 25;
  return p;
}

/** Replays a scenario as the C harness does; returns its samples and hash. */
function replay(s: Scenario): { samples: number[][]; hash: number } {
  const pid = new PidController(profileFor(s.mode), s.looptime);
  const modes = { angle: !!(s.mode & 1), horizon: !!(s.mode & 2), acroTrainer: !!(s.mode & 4), launchControl: !!(s.mode & 8) };
  if (modes.acroTrainer) pid.resetAcroTrainer();
  const setpoint = new Float64Array(3);
  const prev = new Float64Array(3);
  const ff = new Float64Array(3);
  const defl = new Float64Array(3);
  const gyro = new Float64Array(3);
  const attitude = new Int16Array(2);
  const maxRcRate = [670, 670, 670];
  const ang = [0, 0];
  const dT = F(s.looptime * F(1e-6));
  let seed = 12345;
  let hash = 2166136261;
  const hashF = (x: number) => {
    f32[0] = x;
    const b = u32[0]!;
    for (let k = 0; k < 4; k++) {
      hash ^= (b >>> (8 * k)) & 0xff;
      hash = Math.imul(hash, 16777619) >>> 0;
    }
  };
  const samples: number[][] = [];
  for (let i = 0; i < s.loops; i++) {
    for (let a = 0; a < 3; a++) {
      const sp = F(F((((Math.trunc(i / 150) + a) % 4) - 1) * 200) + F(((i % 37) - 18) * F(1.5)));
      prev[a] = setpoint[a]!;
      setpoint[a] = sp;
      defl[a] = F(sp / 670);
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const n = F(F(((seed >>> 8) & 0xffff) / 65536) - F(0.5));
      gyro[a] = F(F(gyro[a]! + F(F(sp - gyro[a]!) * F(0.05))) + F(4 * n));
      if (a < 2) {
        ang[a] = F(ang[a]! + F(gyro[a]! * dT));
        if (ang[a]! > 170) ang[a] = 170;
        if (ang[a]! < -170) ang[a] = -170;
      }
    }
    for (let a = 0; a < 3; a++) ff[a] = F(setpoint[a]! - prev[a]!);
    attitude[0] = Math.trunc(F(ang[0]! * 10));
    attitude[1] = Math.trunc(F(ang[1]! * 10));
    if (s.mode & 64) {
      pid.stabilisationEnabled = Math.trunc(i / 200) % 2 === 0;
      pid.zeroThrottleItermReset = Math.trunc(i / 300) % 2 !== 0;
    }
    const d = pid.step({ setpoint, feedforward: ff, rcDeflection: defl, maxRcRate, gyro, attitude, modes });
    const thr = F(F(0.3) + F(F(0.125) * (Math.trunc(i / 100) % 5)));
    pid.updateThrottle(thr);
    pid.dynLpfDTermUpdate(thr);
    for (const ax of d as PidAxis[]) for (const t of [ax.P, ax.I, ax.D, ax.F, ax.Sum]) hashF(t);
    if (i % 10 === 9) samples.push([i, ...d.flatMap((ax) => [ax.P, ax.I, ax.D, ax.F, ax.Sum])]);
  }
  return { samples, hash };
}

describe("Betaflight's pidController, bit for bit", () => {
  const scenarios = v.scenarios as Scenario[];
  test("the vectors cover acro at 2 and 8 kHz, angle, horizon, acro trainer, launch control, two variant profiles, stabilisation toggles", () => {
    expect(scenarios.map((s) => s.name)).toEqual([
      "acro-2k",
      "acro-8k",
      "angle",
      "horizon",
      "acro-trainer",
      "launch-pitchonly",
      "variant-a",
      "variant-b-horizon-race",
      "variant-b-launch-full",
      "stab-toggles",
    ]);
  });
  for (const s of scenarios) {
    test(s.name, () => {
      const got = replay(s);
      // the first sample that differs, named, before the hash
      const names = ["P", "I", "D", "F", "Sum"];
      let firstBad = "";
      for (let k = 0; k < s.samples.length && !firstBad; k++) {
        const want = s.samples[k]!;
        const have = got.samples[k]!;
        for (let j = 1; j < want.length; j++) {
          if (have[j] !== F(want[j]!)) {
            firstBad = `loop ${want[0]} axis ${Math.floor((j - 1) / 5)} ${names[(j - 1) % 5]}: ${have[j]} vs Betaflight ${want[j]}`;
            break;
          }
        }
      }
      expect(firstBad).toBe("");
      expect(got.hash).toBe(s.hash);
    });
  }
});
