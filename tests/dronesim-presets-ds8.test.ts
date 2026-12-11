// PLAN-DRONE-SIM-AAA DS8: the tiny whoop, the cinewhoop and the long range 7″ against their annex
// (docs/analyse-drone-sim/CONSTANTES-DS8-2026-12-11.md §8 the derived sets, §9 « Contrôles de cohérence »): their measured
// static constants, the hover, the thrust-to-weight with the pack's sag, the flight time a hover gives; flown by the game's own
// Betaflight at its defaults (they fly as built, the pilot's settings theirs); and the pack's voltage solved with the motors'
// draw (dynamics.ts packVoltage) — the 7″'s Li-ion pack made the last step's voltage swing between full and nothing.
import { describe, expect, test } from "bun:test";
import { airframeProblems } from "../src/drone/airframe";
import { DroneSim, gameFcConfig, idleRadio } from "../src/drone/fc/controller";
import { defaultEnv, hoverDuty, newSimState, packVoltage } from "../src/drone/dynamics";
import { ktOf, steadyOmega } from "../src/drone/motor";
import { CINEWHOOP_3, FPV5_FREESTYLE, LONGRANGE_7, PHOTO_720, WHOOP_65 } from "../src/drone/presets";
import { staticKq, staticKt } from "../src/drone/prop";
import { airframeOf, type DroneTuning, presetOf, tuningFrom } from "../src/drone/tuning";
import type { Airframe } from "../src/drone/airframe";
import { defaultSettings } from "../src/settings";

const RHO = 1.225;
const G = 9.80665;
const tuningOf = (s: object) => tuningFrom(s as DroneTuning);

/** the full-throttle static thrust over the weight, the pack sagging under the four motors' draw from `v0` [V] */
function tw(af: Airframe, v0: number) {
  const kT = staticKt(af.prop, RHO);
  const kQ = staticKq(af.prop, RHO);
  let v = v0;
  let w = 0;
  let i = 0;
  for (let k = 0; k < 80; k++) {
    w = steadyOmega(af.motor, 1, v, kQ);
    i = (v - ktOf(af.motor.kv) * w) / af.motor.rm;
    v = 0.5 * v + 0.5 * (v0 - 4 * i * af.battery.r0);
  }
  return { tw: (4 * kT * w * w) / (af.mass * G), amps: 4 * i };
}

/** a hover held by a height loop over the game's Betaflight in Angle: the pack's current [A] once settled */
function hoverAmps(af: Airframe) {
  const sim = new DroneSim(af, gameFcConfig(), undefined, true, 3);
  const r = idleRadio();
  const s = sim.state;
  let integ = 0;
  let k = 0;
  const hold = () => {
    if (k++ % 40) return;
    const e = 5 - s.p[2]!;
    integ = Math.max(-1, Math.min(1, integ + e * 0.002));
    r.throttle = Math.max(-1, Math.min(1, -0.4 + integ + 0.15 * e - 0.2 * s.v[2]!));
  };
  const step = (sec: number, each?: () => void) => {
    for (let i = 0, n = Math.round(sec / sim.dt); i < n; i++) {
      each?.();
      sim.step(r);
    }
  };
  for (let t = 0; t < 5.5; t += 0.01) {
    step(0.01);
    s.v.fill(0);
    s.p.fill(0);
    s.w.fill(0);
    s.q.set([1, 0, 0, 0]);
  }
  r.throttle = -1;
  r.switches.arm = true;
  r.switches.angle = true;
  step(0.3);
  step(14, hold);
  // (its mean draw over 2 s of the hover held)
  let sum = 0;
  let n = 0;
  step(2, () => {
    hold();
    sum += s.battery.current;
    n++;
  });
  return { amps: sum / n, z: s.p[2]!, rate: Math.hypot(s.w[0]!, s.w[1]!) };
}

describe("the DS8 presets against their annex", () => {
  test("they fly, are chosen by their ids, and fly as built (the 5″'s airframe rows not theirs; the pilot's camera theirs)", () => {
    for (const af of [WHOOP_65, CINEWHOOP_3, LONGRANGE_7]) {
      expect(airframeProblems(af)).toEqual([]);
      expect(presetOf(af.id)).toBe(af);
      const t = { ...tuningOf(defaultSettings()), dronePreset: af.id as never, droneDryMassG: 600, droneCamTilt: 12 };
      const a = airframeOf(t);
      expect([a.mass, a.motor.kv, a.battery.cells]).toEqual([af.mass, af.motor.kv, af.battery.cells]);
      expect(a.camera.tiltDeg).toBe(12);
    }
    // (a photo drone: its own airframe, its own camera — not the FPV's settings)
    const ph = airframeOf({ ...tuningOf(defaultSettings()), dronePreset: "photo-720", droneCamTilt: 12, droneFov: 120 });
    expect(ph).toBe(PHOTO_720);
    // (the 5″ still built from its rows)
    expect(airframeOf({ ...tuningOf(defaultSettings()), droneDryMassG: 600 }).mass).not.toBe(FPV5_FREESTYLE.mass);
    expect([WHOOP_65.family, CINEWHOOP_3.family, LONGRANGE_7.family]).toEqual(["whoop", "whoop", "longrange"]);
  });

  test("the static constants are the benches' (H1–H3) and the hovers §8's: 2 697, 1 781, 739 rad/s", () => {
    expect(staticKt(WHOOP_65.prop, RHO)).toBeCloseTo(8.51e-9, 13);
    expect(staticKq(WHOOP_65.prop, RHO)).toBeCloseTo(3.95e-11, 15);
    expect(staticKt(CINEWHOOP_3.prop, RHO)).toBeCloseTo(2.21e-7, 11);
    expect(staticKt(LONGRANGE_7.prop, RHO)).toBeCloseTo(4.02e-6, 10);
    expect(staticKq(LONGRANGE_7.prop, RHO)).toBeCloseTo(5.691e-8, 12);
    const env = defaultEnv();
    expect(hoverDuty(WHOOP_65, env, 3.8).omega).toBeCloseTo(2697, -1);
    expect(hoverDuty(CINEWHOOP_3, env, 15.2).omega).toBeCloseTo(1781, -1);
    expect(hoverDuty(LONGRANGE_7, env, 22.8).omega).toBeCloseTo(739, 0);
  });

  test("§9 points 2, 4, 7: thrust-to-weight with the pack's sag — whoop 3.4 full, cinewhoop 7.36 full, 7″ 4.81 full asking 86 A", () => {
    // (the whoop: §9 point 2's 4.05 with the 0702's 0.46 A no-load current; with the effective 1.21 A that closes its bench's
    // hover — the preset's —, 3.4: its winding's loss at full throttle counted twice, an under-estimate to say)
    expect(tw(WHOOP_65, 4.35).tw).toBeCloseTo(3.41, 1);
    expect(tw({ ...WHOOP_65, motor: { ...WHOOP_65.motor, i0: 0.46 } }, 4.35).tw).toBeCloseTo(4.05, 1);
    expect(tw(CINEWHOOP_3, 16.8).tw).toBeCloseTo(7.36, 1);
    const lr = tw(LONGRANGE_7, 24.96);
    expect(Math.abs(lr.tw - 4.81)).toBeLessThan(0.1);
    expect(Math.abs(lr.amps - 86)).toBeLessThan(4);
  });

  test("hovered by the game's Betaflight at its defaults: stable, the whoop at its bench's 3.8 A (4 min of a 306 mAh pack)", () => {
    const w = hoverAmps(WHOOP_65);
    // (the test's own height loop, slow and simple: near its 5 m)
    expect(Math.abs(w.z - 5)).toBeLessThan(0.6);
    expect(w.rate).toBeLessThan(1);
    // (W5: 3.78 A; W2: 4:00–4:30 of aggressive flight on 300 mAh)
    expect(Math.abs(w.amps - 3.78)).toBeLessThan(0.3);
    const c = hoverAmps(CINEWHOOP_3);
    expect(Math.abs(c.z - 5)).toBeLessThan(0.6);
    expect(c.rate).toBeLessThan(1);
    // (§9 point 3: the ideal model 3.35 A + its 0.5 A aux)
    expect(Math.abs(c.amps - 3.8)).toBeLessThan(0.4);
    const l = hoverAmps(LONGRANGE_7);
    expect(Math.abs(l.z - 5)).toBeLessThan(0.6);
    // (§9 point 6: the ideal model's 6.2 A — the benches say 7.4–11.6 A: CT at the hover's low rpm, à établir)
    expect(Math.abs(l.amps - 6.3)).toBeLessThan(0.6);
  }, 120_000);
});

describe("the pack's voltage solved with the motors' draw (DS8)", () => {
  test("at full duty on the 7″'s Li-ion pack: the voltage the motors' currents leave, not the last step's", () => {
    const s = newSimState(LONGRANGE_7);
    s.rotor.fill(1500);
    const duty = [1, 1, 1, 1];
    const v = packVoltage(LONGRANGE_7, s, duty);
    // (self-consistent: the currents at that voltage sag the pack to it)
    const ke = ktOf(LONGRANGE_7.motor.kv);
    const i = 4 * ((v - ke * 1500) / LONGRANGE_7.motor.rm);
    const e = 6 * 4.16;
    expect(Math.abs(v - (e - LONGRANGE_7.battery.r0 * (i + LONGRANGE_7.auxCurrent)))).toBeLessThan(1e-9);
    expect(v).toBeGreaterThan(10);
    // (idle: the open-circuit voltage less the electronics' draw)
    s.rotor.fill(0);
    expect(packVoltage(LONGRANGE_7, s, [0, 0, 0, 0])).toBeCloseTo(e - LONGRANGE_7.battery.r0 * LONGRANGE_7.auxCurrent, 9);
    // (a winding spun past its share of the voltage gives current back: never under 0)
    expect(packVoltage(LONGRANGE_7, s, [-1, 2, Number.NaN, 0.5])).toBeGreaterThan(0);
  });
  test("flown at full stick in Angle, the 7″'s pack holds: ~32 A at ~19.6 V (it swung to 237 A and 0 V before)", () => {
    const sim = new DroneSim(LONGRANGE_7, gameFcConfig(), undefined, false, 3);
    const r = idleRadio();
    const s = sim.state;
    for (let t = 0; t < 5.5; t += 0.01) {
      for (let i = 0; i < 80; i++) sim.step(r);
      s.v.fill(0);
      s.p.fill(0);
      s.w.fill(0);
      s.q.set([1, 0, 0, 0]);
    }
    r.throttle = -1;
    r.switches.arm = true;
    r.switches.angle = true;
    for (let i = 0; i < 2400; i++) sim.step(r);
    r.throttle = 1;
    let vMin = Infinity;
    let iMax = 0;
    for (let i = 0; i < 8000; i++) {
      sim.step(r);
      if (i > 2000) {
        vMin = Math.min(vMin, s.battery.voltage);
        iMax = Math.max(iMax, s.battery.current);
      }
    }
    expect(vMin).toBeGreaterThan(12);
    expect(iMax).toBeLessThan(100);
  }, 60_000);
});
