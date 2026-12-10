// The flown drone's gyro chain against Betaflight (PLAN-DRONE-SIM-AAA DS1, DS-S2): the RPM filter (flight/rpm_filter.c) and the
// motors' frequencies (drivers/dshot.c: eRPM → Hz through a PT1), bit for bit, against vectors printed by Betaflight's own code
// through a unit-test harness outside this repository (kerr_rpm_vectors_unittest.cc); the gyro's int16 reading, its low-passes
// and the dynamic low-pass's retuning (the PT filters are themselves bit-exact: dronesim-fc.test.ts).
import { describe, expect, test } from "bun:test";
import { defaultGyroConfig, Gyro, GYRO_LSB_PER_DPS } from "../src/drone/fc/gyro";
import { pt1, pt1Apply, pt1Gain } from "../src/drone/fc/filters";
import v from "./fixtures/dronesim/betaflight-rpm-vectors.json";

const F = Math.fround;
const f32 = new Float32Array(1);
const u32 = new Uint32Array(f32.buffer);

describe("Betaflight's RPM filter and motor frequencies, bit for bit", () => {
  for (const s of v.scenarios as { looptime: number; harmonics: number; w1: number; w2: number; samples: number[][]; hash: number }[]) {
    test(`${s.looptime} µs, ${s.harmonics} harmonics, weights 100/${s.w1}/${s.w2}`, () => {
      const g = new Gyro(
        {
          ...defaultGyroConfig(),
          lpf1StaticHz: 0,
          lpf1DynMinHz: 0,
          lpf2StaticHz: 0,
          rpmHarmonics: s.harmonics,
          rpmWeights: [100, s.w1, s.w2],
        },
        s.looptime,
      );
      let seed = 4242;
      let hash = 2166136261;
      const hashF = (x: number) => {
        f32[0] = x;
        const b = u32[0]!;
        for (let k = 0; k < 4; k++) {
          hash ^= (b >>> (8 * k)) & 0xff;
          hash = Math.imul(hash, 16777619) >>> 0;
        }
      };
      const rotor = new Float64Array(4);
      const rates = new Float64Array(3);
      const samples: number[][] = [];
      for (let i = 0; i < 2000; i++) {
        for (let m = 0; m < 4; m++) {
          const erpm = 60 + ((i * (m + 3)) % 1700) + m * 37;
          rotor[m] = ((((erpm * 100) / 7) * 2 * Math.PI) / 60) as number;
        }
        g.updateMotors(rotor);
        for (let m = 0; m < 4; m++) hashF(g.motorHz[m]!);
        for (let a = 0; a < 3; a++) {
          seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
          rates[a] = (((seed >>> 12) & 0x3fff) - 8192) / GYRO_LSB_PER_DPS;
        }
        const out = g.step(rates);
        for (let a = 0; a < 3; a++) hashF(out[a]!);
        if (i % 20 === 19) samples.push([i, g.motorHz[0]!, out[0]!, out[1]!, out[2]!]);
      }
      let bad = "";
      s.samples.forEach((w, k) => {
        if (bad) return;
        for (let j = 1; j < w.length; j++)
          if (!Object.is(samples[k]![j], F(w[j]!))) bad = `loop ${w[0]} [${j}] ${samples[k]![j]} vs ${w[j]}`;
      });
      expect(bad).toBe("");
      expect(hash).toBe(s.hash);
    });
  }
});

describe("the gyro's reading and low-passes", () => {
  test("int16 at 16.4 LSB/°/s: saturates at ±1998 °/s and says so", () => {
    const g = new Gyro({ ...defaultGyroConfig(), lpf1StaticHz: 0, lpf1DynMinHz: 0, lpf2StaticHz: 0, rpmHarmonics: 0 }, 500);
    g.step([100, -2500, 1997]);
    expect(g.gyroADC[0]).toBeCloseTo(100, 1);
    expect(g.gyroADC[1]).toBeCloseTo(-32767 / 16.4, 3);
    expect(g.saturated).toBe(true);
    g.step([0, 0, Number.NaN]);
    expect(g.gyroADC.every(Number.isFinite)).toBe(true);
  });
  test("lpf2 then lpf1, PT1s at their cutoffs; the dynamic lpf1 retunes between 250 and 500 Hz with the throttle", () => {
    const dt = F(500 * F(1e-6));
    const g = new Gyro({ ...defaultGyroConfig(), rpmHarmonics: 0 }, 500);
    const a = pt1(pt1Gain(500, dt));
    const b = pt1(pt1Gain(250, dt));
    for (let i = 0; i < 50; i++) {
      const x = F(Math.round((i % 7) * 30 * 16.4) * F(1 / F(16.4)));
      const out = g.step([(i % 7) * 30, 0, 0]);
      expect(out[0]).toBe(pt1Apply(b, pt1Apply(a, x)));
    }
    g.dynLpfGyroUpdate(1);
    const c = pt1(pt1Gain(500, dt));
    c.state = b.state;
    const x = F(Math.round(90 * 16.4) * F(1 / F(16.4)));
    expect(g.step([90, 0, 0])[0]).toBe(pt1Apply(c, pt1Apply(a, x)));
  });
});
