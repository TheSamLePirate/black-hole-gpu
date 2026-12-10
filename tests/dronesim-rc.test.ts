// The flown drone's stick processing against Betaflight's own fc/rc.c, bit for bit (PLAN-DRONE-SIM-AAA DS1, DS-S2): the link's
// measured rate, the deadbands and the yaw's sign, the throttle curve, the rates, the RC smoothing and the feedforward. The
// reference: rc.c (master e1187fde5) through its unit-test harness outside this repository (kerr_rc_vectors_unittest.cc,
// -ffp-contract=off), fed the same radio packets as here (60 Hz with and without jitter, 250 and 500 Hz, held sticks, a rate
// change). Per scenario: every 20th loop sampled, every loop's setpoints, feedforwards, deflections, throttle and link rate hashed.
import { describe, expect, test } from "bun:test";
import { defaultFeedforwardConfig, defaultRxConfig, type FeedforwardAveraging, RcProcessor } from "../src/drone/fc/rc";
import { defaultRatesProfile, type RatesType } from "../src/drone/fc/rates";
import v from "./fixtures/dronesim/betaflight-rc-vectors.json";

const F = Math.fround;
const f32 = new Float32Array(1);
const u32 = new Uint32Array(f32.buffer);
const rcUsToNorm = (us: number) => F(F(F(us - 1500) * 2) / 1000);

type Scn = [
  string,
  RatesType,
  number,
  number,
  number,
  number,
  number,
  number,
  boolean,
  boolean,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  boolean,
];
// the C harness's table
const SCN: Scn[] = [
  ["60hz-crsf-actual", "actual", 7, 0, 67, 50, 0, 50, true, true, 1, 0, 0, 0, 16667, 16667, 0, 0, false],
  ["60hz-jitter-interp-bf-expo", "betaflight", 120, 30, 75, 50, 30, 50, true, false, 2, 30, 0, 0, 16667, 16667, 2000, 0, false],
  ["250hz-nosmoothing-horizon-deadbands", "actual", 20, 54, 67, 40, 60, 35, false, true, 1, 0, 5, 10, 4000, 4000, 0, 0, true],
  ["500hz-duplicates-interp", "kiss", 150, 40, 60, 50, 0, 50, true, false, 3, 0, 0, 0, 2000, 2000, 0, 3, true],
  ["rate-change-quick", "quick", 120, 30, 75, 50, 0, 50, true, true, 0, 0, 0, 0, 16667, 4000, 300, 0, false],
];
const AVG: FeedforwardAveraging[] = ["off", "2_point", "3_point", "4_point"];

function replay(s: Scn): { samples: number[][]; hash: number } {
  const [
    ,
    type,
    rc,
    ex,
    ra,
    thrMid,
    thrExpo,
    thrHover,
    smoothing,
    crsf,
    averaging,
    transition,
    deadband,
    yawDeadband,
    p1,
    p2,
    jitterUs,
    hold,
    horizon,
  ] = s;
  const rates = { ...defaultRatesProfile(), type, quickRcExpo: true, thrMid, thrExpo, thrHover };
  rates.axes = [0, 1, 2].map(() => ({ rcRate: rc, expo: ex, rate: ra })) as typeof rates.axes;
  const p = new RcProcessor(
    rates,
    { ...defaultRxConfig(), rcSmoothing: smoothing, crsf, deadband, yawDeadband },
    { ...defaultFeedforwardConfig(), averaging: AVG[averaging]!, transition },
    500,
  );
  let hash = 2166136261;
  const hashF = (x: number) => {
    f32[0] = x;
    const b = u32[0]!;
    for (let k = 0; k < 4; k++) {
      hash ^= (b >>> (8 * k)) & 0xff;
      hash = Math.imul(hash, 16777619) >>> 0;
    }
  };
  let seed = 99;
  const next = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0);
  let nextPacketUs = 0;
  let packet = 0;
  const us = [1500, 1500, 1500, 1000];
  const samples: number[][] = [];
  for (let i = 0; i < 4000; i++) {
    const t = i * 500;
    if (t >= nextPacketUs) {
      const period = i < 2000 ? p1 : p2;
      next();
      const jit = jitterUs ? ((seed >>> 8) % (2 * jitterUs + 1)) - jitterUs : 0;
      nextPacketUs = t + period + jit;
      if (!hold || packet % (hold + 1) === 0) {
        for (let c = 0; c < 4; c++) {
          next();
          const step = ((seed >>> 8) % 61) - 30;
          us[c]! += step + (Math.trunc(packet / 40) % 2 ? 6 : -6) * (c === 3 ? 1 : 2);
          us[c] = Math.max(988, Math.min(2012, us[c]!));
        }
      }
      p.onPacket(t, rcUsToNorm(us[0]!), rcUsToNorm(us[1]!), rcUsToNorm(us[2]!), rcUsToNorm(us[3]!));
      packet++;
    }
    p.process(horizon);
    for (let a = 0; a < 3; a++) {
      hashF(p.setpoint[a]!);
      hashF(p.feedforward[a]!);
      hashF(p.deflection(a));
    }
    hashF(p.rcCommand[3]!);
    hashF(p.smoothedRxRateHz);
    if (i % 20 === 19)
      samples.push([
        i,
        p.setpoint[0]!,
        p.setpoint[2]!,
        p.feedforward[0]!,
        p.feedforward[2]!,
        p.deflection(1),
        p.rcCommand[3]!,
        p.smoothedRxRateHz,
      ]);
  }
  return { samples, hash };
}

describe("Betaflight's stick processing (rc.c), bit for bit", () => {
  const scenarios = v.scenarios as { name: string; samples: number[][]; hash: number }[];
  test("the same scenarios as the harness", () => expect(scenarios.map((s) => s.name)).toEqual(SCN.map((s) => s[0])));
  for (const s of SCN) {
    test(s[0], () => {
      const want = scenarios.find((x) => x.name === s[0])!;
      const got = replay(s);
      let bad = "";
      const names = ["sp roll", "sp yaw", "ff roll", "ff yaw", "defl pitch", "throttle", "rx Hz"];
      for (let k = 0; k < want.samples.length && !bad; k++) {
        const w = want.samples[k]!;
        for (let j = 1; j < w.length; j++)
          if (!Object.is(got.samples[k]![j], F(w[j]!))) {
            bad = `loop ${w[0]} ${names[j - 1]}: ${got.samples[k]![j]} vs Betaflight ${w[j]}`;
            break;
          }
      }
      expect(bad).toBe("");
      expect(got.hash).toBe(want.hash);
    });
  }
});
