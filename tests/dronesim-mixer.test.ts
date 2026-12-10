// The flown drone's mixer against Betaflight's own mixTable, bit for bit (PLAN-DRONE-SIM-AAA DS1, DS-S2). The reference:
// flight/mixer.c (master e1187fde5, quad X) driven through a unit-test harness outside this repository
// (~/Documents/DEV/betaflight-sitl/src/test/unit/kerr_mixer_vectors_unittest.cc, -ffp-contract=off), with the same deterministic
// inputs as here. Per scenario: every 10th loop's motors and mixer throttle, and an FNV-1a hash of every loop's motors, mixer
// throttle and mix range, and of every throttle the mixer hands the PID (anti-gravity, TPA) and the dynamic low-passes.
import { describe, expect, test } from "bun:test";
import { defaultMixerConfig, lrintf, Mixer, type MixerConfig, type MixerType, dutyOf } from "../src/drone/fc/mixer";
import type { PidAxis, PidController } from "../src/drone/fc/pid";
import v from "./fixtures/dronesim/betaflight-mixer-vectors.json";

const F = Math.fround;
const f32 = new Float32Array(1);
const u32 = new Uint32Array(f32.buffer);

interface Scn {
  name: string;
  type: MixerType;
  airmode: boolean;
  launch: boolean;
  crashflip: boolean;
  armed: boolean;
  dynIdleRpm: number;
  thrustLinear: number;
  thrLim: "off" | "scale" | "clip";
  thrLimPct: number;
  outLimit: number;
  idle: number;
  crashRate: number;
  crashPct: number;
  yawRev: boolean;
}
// the same table as the C harness's
const SCN: Scn[] = [
  ["legacy-airmode", "legacy", true, false, false, true, 0, 0, "off", 100, 100, 550, 0, 0, false],
  ["legacy-no-airmode", "legacy", false, false, false, true, 0, 0, "off", 100, 100, 550, 0, 0, false],
  ["linear-no-airmode", "linear", false, false, false, true, 0, 0, "off", 100, 100, 550, 0, 0, false],
  ["dynamic-airmode", "dynamic", true, false, false, true, 0, 0, "off", 100, 100, 550, 0, 0, false],
  ["ezlanding", "ezlanding", false, false, false, true, 0, 0, "off", 100, 100, 550, 0, 0, false],
  ["dyn-idle", "legacy", true, false, false, true, 30, 0, "off", 100, 100, 550, 0, 0, false],
  ["thrust-linear-limits", "legacy", true, false, false, true, 0, 40, "scale", 80, 90, 700, 0, 0, true],
  ["throttle-clip", "linear", true, false, false, true, 0, 20, "clip", 75, 100, 300, 0, 0, false],
  ["launch-pitchonly", "legacy", false, true, false, true, 0, 0, "off", 100, 100, 550, 0, 0, false],
  ["crashflip", "legacy", true, false, true, true, 0, 0, "off", 100, 100, 550, 30, 20, false],
  ["crashflip-plain", "legacy", true, false, true, true, 0, 0, "off", 100, 100, 550, 0, 0, false],
  ["disarmed", "legacy", true, false, false, false, 0, 0, "off", 100, 100, 550, 0, 0, false],
].map(
  ([
    name,
    type,
    airmode,
    launch,
    crashflip,
    armed,
    dynIdleRpm,
    thrustLinear,
    thrLim,
    thrLimPct,
    outLimit,
    idle,
    crashRate,
    crashPct,
    yawRev,
  ]) => ({
    name,
    type,
    airmode,
    launch,
    crashflip,
    armed,
    dynIdleRpm,
    thrustLinear,
    thrLim,
    thrLimPct,
    outLimit,
    idle,
    crashRate,
    crashPct,
    yawRev,
  }),
) as Scn[];

function replay(s: Scn): { samples: number[][]; hash: number } {
  const cfg: MixerConfig = {
    ...defaultMixerConfig(),
    mixerType: s.type,
    yawMotorsReversed: s.yawRev,
    crashflipRate: s.crashRate,
    crashflipMotorPercent: s.crashPct,
    throttleLimitType: s.thrLim,
    throttleLimitPercent: s.thrLimPct,
    thrustLinearization: s.thrustLinear,
    motorOutputLimit: s.outLimit,
    motorIdle: s.idle,
    dynIdleMinRpm: s.dynIdleRpm,
  };
  const mixer = new Mixer(cfg, 500);
  let hash = 2166136261;
  const hashF = (x: number) => {
    f32[0] = x;
    const b = u32[0]!;
    for (let k = 0; k < 4; k++) {
      hash ^= (b >>> (8 * k)) & 0xff;
      hash = Math.imul(hash, 16777619) >>> 0;
    }
  };
  const pidSpy = {
    updateThrottle: (t: number) => {
      hashF(t);
      hashF(t);
    },
    dynLpfDTermUpdate: (t: number) => hashF(t),
  } as unknown as PidController;
  mixer.onDynLpf = (t) => {
    hashF(t);
    hashF(-1);
  };
  const pid: PidAxis[] = [0, 1, 2].map(() => ({ P: 0, I: 0, D: 0, F: 0, Sum: 0 }));
  const defl = new Float64Array(3);
  const gyro = new Float64Array(3);
  let seed = 777;
  const samples: number[][] = [];
  for (let i = 0; i < 600; i++) {
    const nz: number[] = [];
    for (let k = 0; k < 8; k++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      nz.push(F(F(((seed >>> 8) & 0xffff) / 65536) - F(0.5)));
    }
    for (let a = 0; a < 3; a++) {
      pid[a]!.Sum = F(nz[a]! * 1400);
      defl[a] = F(nz[3 + a]! * F(2.2));
      gyro[a] = F(nz[a]! * 900);
    }
    const thr = F(F(F(Math.trunc(i / 40) % 11) / 10) + F(nz[6]! * F(0.04)));
    const cosTilt = F(1 - F(F(2 * (i % 300)) / 300));
    const minHz = F(F(20 + ((i * 7) % 400)) + nz[7]!);
    const m = mixer.step(
      {
        pid,
        rcThrottle: thr,
        armed: s.armed,
        airmode: s.airmode,
        launchControl: s.launch,
        launchControlPitchOnly: true,
        crashFlip: s.crashflip,
        rcDeflection: defl,
        gyro,
        cosTilt,
        minMotorHz: minHz,
        throttleRaised: true,
        timeUs: i * 500,
      },
      pidSpy,
    );
    for (let k = 0; k < 4; k++) hashF(m[k]!);
    hashF(mixer.mixerThrottle);
    hashF(mixer.motorMixRange);
    if (i % 10 === 9) samples.push([i, m[0]!, m[1]!, m[2]!, m[3]!, mixer.mixerThrottle]);
  }
  return { samples, hash };
}

describe("Betaflight's mixTable, bit for bit", () => {
  const scenarios = v.scenarios as { name: string; samples: number[][]; hash: number }[];
  test("the same scenarios as the harness", () => {
    expect(scenarios.map((s) => s.name)).toEqual(SCN.map((s) => s.name));
  });
  for (const s of SCN) {
    test(s.name, () => {
      const want = scenarios.find((x) => x.name === s.name)!;
      const got = replay(s);
      let firstBad = "";
      for (let k = 0; k < want.samples.length && !firstBad; k++) {
        const w = want.samples[k]!;
        const h = got.samples[k]!;
        for (let j = 1; j < w.length; j++)
          if (!Object.is(h[j], F(w[j]!))) {
            firstBad = `loop ${w[0]} [${j}] ${h[j]} vs Betaflight ${w[j]}`;
            break;
          }
      }
      expect(firstBad).toBe("");
      expect(got.hash).toBe(want.hash);
    });
  }
});

describe("ESC duty and C rounding", () => {
  test("DShot 48 → 0, 2047 → 1, the motor stop → 0", () => {
    expect(dutyOf(0)).toBe(0);
    expect(dutyOf(48)).toBe(0);
    expect(dutyOf(2047)).toBe(1);
    expect(dutyOf(1047.5)).toBeCloseTo(1000 / 1999, 12);
  });
  test("lrintf rounds half to even", () => {
    expect([lrintf(0.5), lrintf(1.5), lrintf(2.5), lrintf(-0.5), lrintf(-1.5), lrintf(2.4), lrintf(2.6)]).toEqual([0, 2, 2, -0, -2, 2, 3]);
  });
});
