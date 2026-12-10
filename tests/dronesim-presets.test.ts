// The flown drone's presets against their sources (PLAN-DRONE-SIM-AAA §6, DS0): the 5″ freestyle's numbers, put through the
// game's own motor, prop and battery models, must give back what the constants' annex measured or derived
// (docs/analyse-drone-sim/CONSTANTES-5POUCES-2026-12-10.md §7, « Contrôles de cohérence »): the bench's full-throttle point, the
// hover, the thrust-to-weight with the pack's sag, the spool-up's ramp, the thrust lost with the advance ratio.
import { describe, expect, test } from "bun:test";
import { airframeProblems } from "../src/drone/airframe";
import { cellOcv } from "../src/drone/battery";
import { defaultEnv, hoverDuty } from "../src/drone/dynamics";
import { ktOf, type MotorOut, stepMotor, steadyOmega } from "../src/drone/motor";
import { AIRFRAME_PRESETS, FPV5_FREESTYLE as A, resampleOcv } from "../src/drone/presets";
import { type PropOut, propForces, staticKq, staticKt } from "../src/drone/prop";

const RHO = 1.225;
const G = 9.80665;
const RPM = 60 / (2 * Math.PI);

describe("presets", () => {
  test("every preset flies, names its sources, carries no brand", () => {
    for (const p of AIRFRAME_PRESETS) {
      expect(airframeProblems(p)).toEqual([]);
      expect(Object.keys(p.sources).length).toBeGreaterThan(8);
      expect(JSON.stringify(p)).not.toMatch(/tattu|t-motor|hglrc|dji|lumenier|rdq|azure|velox|apex|hqprop/i);
    }
  });
  test("the OCV table resamples the per-cell curve (4.20 V full, 3.00 V empty, rising)", () => {
    expect(cellOcv(A.battery, 1)).toBeCloseTo(4.2, 10);
    expect(cellOcv(A.battery, 0)).toBeCloseTo(3.0, 10);
    expect(cellOcv(A.battery, 0.52)).toBeCloseTo(3.8, 2); // resampled every 5 %: 3.8007 V
    expect(
      resampleOcv(
        [
          [0, 1],
          [100, 2],
        ],
        3,
      ),
    ).toEqual([1, 1.5, 2]);
  });
});

describe("the 5″ freestyle against the annex's checks", () => {
  const kT = staticKt(A.prop, RHO);
  const kQ = staticKq(A.prop, RHO);
  test("the static constants are the measured ones (k_T P3, k_Q P11)", () => {
    expect(kT).toBeCloseTo(1.324e-6, 12);
    expect(kQ).toBeCloseTo(1.42e-8, 14);
  });
  test("check 1, the bench's full-throttle point at 23.43 V: 35 195 rpm, 1 834 g, 37.3 A (measured 35 197 rpm, 1 822 g, 37.1 A)", () => {
    const w = steadyOmega(A.motor, 1, 23.43, kQ);
    expect(w * RPM).toBeCloseTo(35195, -1);
    expect(((kT * w * w) / G) * 1000).toBeCloseTo(1834, -1);
    const i = (23.43 - ktOf(A.motor.kv) * w) / A.motor.rm;
    expect(i).toBeCloseTo(37.3, 0);
  });
  test("check 2, the hover: 1 097 rad/s, duty 0.25 on 25.2 V and 0.28 on 22.8 V", () => {
    const env = defaultEnv();
    const h = hoverDuty(A, env, 25.2);
    expect(h.omega).toBeCloseTo(1097, 0);
    expect(h.duty).toBeCloseTo(0.25, 2);
    expect(hoverDuty(A, env, 22.8).duty).toBeCloseTo(0.276, 2);
  });
  test("check 4, thrust-to-weight: 11.3 without sag (the model's 1 834 g; the bench's measured 1 822 g gives 11.2), 9.1 on a full pack with its 36.6 mΩ, 7.8 at 3.8 V/cell", () => {
    const tw = (v0: number, rPack: number) => {
      let v = v0;
      let w = 0;
      for (let k = 0; k < 50; k++) {
        w = steadyOmega(A.motor, 1, v, kQ);
        const i = (v - ktOf(A.motor.kv) * w) / A.motor.rm;
        v = v0 - 4 * i * rPack;
      }
      return (4 * kT * w * w) / (A.mass * G);
    };
    expect(tw(23.43, 0)).toBeCloseTo(11.29, 1);
    expect(tw(25.2, A.battery.r0)).toBeCloseTo(9.1, 1);
    expect(tw(22.8, A.battery.r0)).toBeCloseTo(7.8, 1);
  });
  test("the spool-up idle → full (6 329 → 35 182 rpm on the bench's 23.4 V): the ESC's ramp, 10 %/63 %/90 % after the command", () => {
    const out: MotorOut = { omega: 0, current: 0, torque: 0 };
    const p: PropOut = { thrust: 0, torque: 0, dqdw: 0, j: 0 };
    const dt = 0.0005;
    const w0 = 6329 / RPM;
    const w1 = steadyOmega(A.motor, 1, 23.43, kQ);
    // hold the idle, then step to full duty
    let w = w0;
    const t: Record<string, number> = {};
    for (let k = 0; k < 400; k++) {
      propForces(A.prop, w, 0, RHO, p);
      w = stepMotor(A.motor, w, 1, 23.43, p.torque, p.dqdw, dt, out).omega;
      const frac = (w - w0) / (w1 - w0);
      for (const [name, lvl] of [
        ["t10", 0.1],
        ["t63", 0.63],
        ["t90", 0.9],
      ] as const)
        if (t[name] === undefined && frac >= lvl) t[name] = (k + 1) * dt * 1000;
    }
    // The bench (M14): t10 27.5, t63 54.5, t90 73.6 ms from its announced command, its fit a dead time of 33.5 ms (M15) the model
    // leaves out (motor.ts). Without it the bench's ramp is t63 − 33.5 = 21 ms and t90 − 33.5 = 40 ms.
    expect(t.t63!).toBeGreaterThan(15);
    expect(t.t63!).toBeLessThan(30);
    expect(t.t90!).toBeGreaterThan(25);
    expect(t.t90!).toBeLessThan(45);
    expect(t.t10!).toBeLessThan(t.t63!);
  });
  test("the thrust lost with the advance ratio follows the UIUC data it was fitted on (P23, J stretched to the 5×4.3), ±0.03", () => {
    const J = [0.163, 0.245, 0.325, 0.406, 0.489, 0.571, 0.655, 0.732].map((j) => (j * 0.82) / 0.732);
    const ratio = [0.93, 0.85, 0.74, 0.62, 0.47, 0.32, 0.16, 0.0];
    const p: PropOut = { thrust: 0, torque: 0, dqdw: 0, j: 0 };
    const w = 3000;
    const t0 = propForces(A.prop, w, 0, RHO, p).thrust;
    J.forEach((j, k) => {
      const v = j * (w / (2 * Math.PI)) * A.prop.diameter;
      expect(Math.abs(propForces(A.prop, w, v, RHO, p).thrust / t0 - ratio[k]!)).toBeLessThan(0.03);
    });
  });
});
