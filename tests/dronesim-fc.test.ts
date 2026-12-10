// The flown drone's flight controller against Betaflight's own code, bit for bit (PLAN-DRONE-SIM-AAA DS1, DS-S2): its fast
// trigonometry (maths.c, FAST_MATH) and its filters (filter.c). Vectors printed by Betaflight's own maths.c and filter.c
// (master e1187fde5) compiled outside this repository with -ffp-contract=off (~/Documents/DEV/betaflight-sitl/kerr-harness/
// fc_vectors.c, build_fc.sh); only the numbers are here (tests/fixtures/dronesim/betaflight-fc-vectors.json).
import { describe, expect, test } from "bun:test";
import { acosApprox, atan2Approx, cosApprox, sinApprox } from "../src/drone/fc/f32";
import {
  notchQ,
  pt1,
  pt1Apply,
  pt1Gain,
  pt2,
  pt2Apply,
  pt2Gain,
  pt3,
  pt3Apply,
  pt3Gain,
  rpmNotch,
  rpmNotchApply,
  rpmNotchUpdate,
  svfLowpass,
  svfLowpassApply,
  svfNotch,
  svfNotchApply,
  svfNotchUpdate,
} from "../src/drone/fc/filters";
import v from "./fixtures/dronesim/betaflight-fc-vectors.json";

const F = Math.fround;
const mismatches = (rows: number[][], fn: (r: number[]) => number[], from: number) => {
  const bad: string[] = [];
  for (const r of rows) {
    const got = fn(r);
    got.forEach((g, i) => {
      const want = F(r[from + i]!);
      if (!(g === want || (Number.isNaN(g) && Number.isNaN(want))))
        bad.push(`${JSON.stringify(r.slice(0, from))} [${i}] → ${g}, Betaflight ${want}`);
    });
  }
  return bad.slice(0, 10);
};

describe("Betaflight's fast trigonometry, bit for bit", () => {
  test("sin_approx, cos_approx (and sincosf_approx: the same)", () => {
    expect(v.trig.length).toBeGreaterThan(300);
    expect(mismatches(v.trig, (r) => [sinApprox(r[0]!), cosApprox(r[0]!), sinApprox(r[0]!), cosApprox(r[0]!)], 1)).toEqual([]);
  });
  test("atan2_approx", () => {
    expect(mismatches(v.atan2, (r) => [atan2Approx(r[0]!, r[1]!)], 2)).toEqual([]);
  });
  test("acos_approx", () => {
    expect(mismatches(v.acos, (r) => [acosApprox(r[0]!)], 1)).toEqual([]);
  });
});

describe("Betaflight's filters, bit for bit", () => {
  test("PT1, PT2, PT3 gains and the notch's Q", () => {
    expect(
      mismatches(
        v.gains,
        (r) => [pt1Gain(r[0]!, r[1]!), pt2Gain(r[0]!, r[1]!), pt3Gain(r[0]!, r[1]!), notchQ(F(r[0]! * 2 + 10), F(r[0]! + 5))],
        2,
      ),
    ).toEqual([]);
  });
  test("PT1, PT2, PT3, SVF low-pass, SVF notch and the RPM notch on 1 200 samples, retuned mid-run", () => {
    const dT = F(1 / 8000);
    const p1 = pt1(pt1Gain(100, dT));
    const p2 = pt2(pt2Gain(85, dT));
    const p3 = pt3(pt3Gain(35, dT));
    const sl = svfLowpass(150, dT);
    const sn = svfNotch(260, dT, notchQ(260, 160));
    const rn = rpmNotch(333, dT, 5, 0.8);
    const v3 = new Float64Array(3);
    let i = 0;
    const bad = mismatches(
      v.runs,
      (r) => {
        const x = F(r[0]!);
        v3[0] = x;
        v3[1] = F(-x * F(0.5));
        v3[2] = F(x + 3);
        rpmNotchApply(rn, v3);
        if (i === 400) {
          svfNotchUpdate(sn, 400, dT, 3.3);
          rpmNotchUpdate(rn, 500, dT, 5, 1);
          p1.k = pt1Gain(250, dT);
        }
        i++;
        return [pt1Apply(p1, x), pt2Apply(p2, x), pt3Apply(p3, x), svfLowpassApply(sl, x), svfNotchApply(sn, x), v3[0]!, v3[1]!, v3[2]!];
      },
      1,
    );
    expect(v.runs.length).toBe(1200);
    expect(bad).toEqual([]);
  });
});
