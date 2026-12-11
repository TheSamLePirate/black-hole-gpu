// PLAN-DRONE-SIM-AAA DS6a: the drone's settings table (src/drone/tuning.ts) — its defaults are the game's controller and the 5″
// exactly; each setting reaches the number it names and comes back; its ranges are Betaflight's CLI's; a rates value past its
// kind's limit is clamped as Betaflight's validation does (the curve shown is the one flown); the airframe's scaling laws; what
// changes when (rates and gains in flight, the craft at the next relaunch, the camera at once).
import { describe, expect, test } from "bun:test";
import { airframeProblems } from "../src/drone/airframe";
import { gameFcConfig } from "../src/drone/fc/controller";
import { maxRate } from "../src/drone/fc/rates";
import { FPV5_FREESTYLE as af5 } from "../src/drone/presets";
import {
  airframeOf,
  clampTuning,
  type DroneTuning,
  fcConfigOf,
  TUNING_BY_KEY,
  TUNING_DEFAULTS,
  TUNING_NUMBER_KEYS,
  TUNING_NUMBERS,
  tuningChanges,
  tuningOf,
} from "../src/drone/tuning";

const fresh = (): DroneTuning => ({ ...TUNING_DEFAULTS });

describe("the defaults", () => {
  test("the controller they fly is the game's own (Betaflight's defaults, its crash flip at 30) — to the last field", () => {
    expect(fcConfigOf(fresh())).toEqual(gameFcConfig());
  });
  test("the airframe they fly is the 5″ preset — every number within a part in 10¹²", () => {
    const a = airframeOf(fresh());
    const flat = (o: unknown, p = ""): [string, unknown][] =>
      o && typeof o === "object" ? Object.entries(o as Record<string, unknown>).flatMap(([k, v]) => flat(v, `${p}.${k}`)) : [[p, o]];
    const want = new Map(flat(af5));
    const got = flat(a);
    expect(got.length).toBe(want.size);
    for (const [k, v] of got) {
      const w = want.get(k);
      if (typeof v === "number") expect(Math.abs(v - (w as number))).toBeLessThanOrEqual(1e-12 * Math.max(1, Math.abs(w as number)));
      else expect(v).toEqual(w);
    }
  });
  test("each default inside its range, on its step; the table's keys all there, once", () => {
    expect(TUNING_NUMBERS.map((t) => t.key).sort()).toEqual([...TUNING_NUMBER_KEYS].sort());
    for (const t of TUNING_NUMBERS) {
      const d = TUNING_DEFAULTS[t.key];
      expect(d).toBeGreaterThanOrEqual(t.min);
      expect(d).toBeLessThanOrEqual(t.max);
      expect(clampTuning(t.key, d)).toBe(d);
    }
  });
});

describe("Betaflight's ranges (cli/settings.c, rc_controls.h, pid.h at e1187fde5)", () => {
  test("rates, throttle curve, PIDs, feedforward, levels, TPA, anti-gravity, I-term relax, filters", () => {
    const want: Record<string, [string, number, number]> = {
      droneRollRcRate: ["roll_rc_rate", 1, 255],
      droneYawRate: ["yaw_srate", 0, 255],
      dronePitchExpo: ["pitch_expo", 0, 100],
      droneThrMid: ["thr_mid", 0, 100],
      droneThrExpo: ["thr_expo", 0, 100],
      droneRollP: ["p_roll", 0, 250],
      dronePitchI: ["i_pitch", 0, 250],
      droneYawD: ["d_yaw", 0, 250],
      droneRollF: ["f_roll", 0, 1000],
      droneRollDMax: ["d_max_roll", 0, 250],
      droneAngleStrength: ["angle_p_gain", 0, 200],
      droneHorizonStrength: ["horizon_level_strength", 0, 100],
      droneAngleLimit: ["angle_limit", 10, 80],
      droneTrainerLimit: ["acro_trainer_angle_limit", 10, 80],
      droneTpaRate: ["tpa_rate", 0, 100],
      droneTpaBreakpoint: ["tpa_breakpoint", 1000, 2000],
      droneAntiGravity: ["anti_gravity_gain", 0, 250],
      droneItermRelaxCutoff: ["iterm_relax_cutoff", 1, 50],
      droneGyroLpfHz: ["gyro_lpf1_dyn_min_hz", 0, 1000],
      droneDtermLpfHz: ["dterm_lpf1_dyn_min_hz", 0, 1000],
    };
    for (const [k, [bf, lo, hi]] of Object.entries(want)) {
      const t = TUNING_BY_KEY.get(k)!;
      expect([t.bf, t.min, t.max]).toEqual([bf, lo, hi]);
    }
    // (the airframe's and the camera's are not Betaflight's)
    for (const k of ["droneDryMassG", "droneCells", "droneCapacityMah", "droneMotorKv", "droneCamTilt", "droneFov"])
      expect(TUNING_BY_KEY.get(k)!.bf).toBe(null);
  });
  test("a value typed or stored out of range, off its step, or not a number: clamped, rounded, the default — never refused", () => {
    expect(clampTuning("droneRollP", 300)).toBe(250);
    expect(clampTuning("droneRollP", -4)).toBe(0);
    expect(clampTuning("droneRollP", 44.6)).toBe(45);
    expect(clampTuning("droneDryMassG", 443.4)).toBe(443);
    expect(clampTuning("droneCapacityMah", 1320)).toBe(1300);
    expect(clampTuning("droneAngleLimit", 5)).toBe(10);
    expect(clampTuning("droneRollP", Number.NaN)).toBe(TUNING_DEFAULTS.droneRollP);
  });
});

describe("each setting reaches its number", () => {
  test("set to another value in range, read back from the controller and the airframe it builds: the same", () => {
    for (const t of TUNING_NUMBERS) {
      const s = fresh();
      // (a value away from the default, in range, on the step)
      const v = clampTuning(t.key, s[t.key] === t.max ? t.min + t.step : t.max - t.step);
      s[t.key] = v;
      // (Actual's limits: rc_rate and srate ≤ 200 — a value past them is clamped below; here a kind that takes 255)
      if (t.part === "rates") s.droneRatesType = "betaflight";
      const back = tuningOf(fcConfigOf(s), airframeOf(s));
      const lim = t.key.endsWith("Rate") && !t.key.endsWith("RcRate") ? 100 : 255;
      const want = t.part === "rates" && t.key.match(/Rate$/) ? Math.min(v, lim) : v;
      expect([t.key, back[t.key]]).toEqual([t.key, want]);
    }
  });
  test("the kind and the loop", () => {
    const s = fresh();
    s.droneRatesType = "kiss";
    s.droneLoopKhz = "4";
    const c = fcConfigOf(s);
    expect(c.rates.type).toBe("kiss");
    expect(c.looptimeUs).toBe(250);
    expect(tuningOf(c).droneLoopKhz).toBe("4");
  });
  test("a rates value past its kind's limit flies clamped (Betaflight's validation): Actual's centre ≤ 200, its max ≤ 200", () => {
    const s = fresh();
    s.droneRollRcRate = 240;
    s.droneRollRate = 250;
    const c = fcConfigOf(s);
    expect(c.rates.axes[0]).toEqual({ rcRate: 200, rate: 200, expo: 0 });
    // (the curve then reads what is flown: Actual's max ×10 °/s)
    expect(maxRate(c.rates, 0)).toBeCloseTo(2000, 0);
  });
  test("the curve's ends: Actual, centre 20, max 80 — 800 °/s at full stick", () => {
    const s = fresh();
    s.droneRollRcRate = 20;
    s.droneRollRate = 80;
    expect(maxRate(fcConfigOf(s).rates, 0)).toBeCloseTo(800, 0);
  });
  test("the filters: a min and twice it as max; 0 turns them off (min, max and static at 0)", () => {
    const s = fresh();
    s.droneGyroLpfHz = 300;
    s.droneDtermLpfHz = 0;
    const c = fcConfigOf(s);
    expect([c.gyro.lpf1DynMinHz, c.gyro.lpf1DynMaxHz, c.gyro.lpf1StaticHz]).toEqual([300, 600, 300]);
    expect([c.pid.dtermLpf1DynMinHz, c.pid.dtermLpf1DynMaxHz, c.pid.dtermLpf1StaticHz]).toEqual([0, 0, 0]);
  });
});

describe("the airframe's scaling laws", () => {
  test("a 4S pack: two thirds of the 6S's mass and resistance, the same capacity; the all-up mass with it", () => {
    const s = fresh();
    s.droneCells = 4;
    const a = airframeOf(s);
    expect(a.battery.cells).toBe(4);
    expect(a.battery.mass).toBeCloseTo((af5.battery.mass * 4) / 6, 12);
    expect(a.battery.r0).toBeCloseTo((af5.battery.r0 * 4) / 6, 12);
    expect(a.battery.capacityAh).toBeCloseTo(af5.battery.capacityAh, 12);
    expect(a.mass).toBeCloseTo(af5.mass - af5.battery.mass / 3, 12);
    // (its polarisation's time constant kept)
    expect(a.battery.r1 * a.battery.c1).toBeCloseTo(af5.battery.r1 * af5.battery.c1, 9);
  });
  test("a 2600 mAh pack: twice the capacity and the mass, half the resistance", () => {
    const s = fresh();
    s.droneCapacityMah = 2600;
    const a = airframeOf(s);
    expect(a.battery.capacityAh).toBeCloseTo(2 * af5.battery.capacityAh, 12);
    expect(a.battery.mass).toBeCloseTo(2 * af5.battery.mass, 12);
    expect(a.battery.r0).toBeCloseTo(af5.battery.r0 / 2, 12);
  });
  test("heavier: its inertia with its mass, its rotors' drag with its root", () => {
    const s = fresh();
    s.droneDryMassG = 882;
    const a = airframeOf(s);
    const m = a.mass / af5.mass;
    expect(a.mass).toBeCloseTo(0.882 + af5.battery.mass, 12);
    expect(a.inertia[2]).toBeCloseTo(af5.inertia[2] * m, 15);
    expect(a.rotorDrag).toBeCloseTo(af5.rotorDrag * Math.sqrt(m), 15);
  });
  test("motors of 2600 KV: the winding's resistance as (1790/2600)², the no-load current as 2600/1790", () => {
    const s = fresh();
    s.droneMotorKv = 2600;
    const a = airframeOf(s);
    expect(a.motor.kv).toBe(2600);
    expect(a.motor.rm).toBeCloseTo(af5.motor.rm * (1790 / 2600) ** 2, 15);
    expect(a.motor.i0).toBeCloseTo((af5.motor.i0 * 2600) / 1790, 15);
  });
  test("every setting at its ends: a valid airframe (airframe.ts's checks), whatever the others", () => {
    for (const t of TUNING_NUMBERS.filter((t) => t.group === "Drone airframe"))
      for (const v of [t.min, t.max]) {
        const s = fresh();
        s[t.key] = v;
        expect([t.key, v, airframeProblems(airframeOf(s))]).toEqual([t.key, v, []]);
      }
  });
});

describe("what changes when (DSIM-6)", () => {
  test("rates in flight, gains at the next loop, the craft at the next relaunch, the camera at once", () => {
    const with_ = (k: keyof DroneTuning, v: unknown) => {
      const s = fresh();
      (s as Record<string, unknown>)[k] = v;
      return [...tuningChanges(fresh(), s)];
    };
    expect(with_("droneRollRate", 80)).toEqual(["rates"]);
    expect(with_("droneThrExpo", 30)).toEqual(["rates"]);
    expect(with_("droneRatesType", "kiss")).toEqual(["rates"]);
    expect(with_("dronePitchP", 60)).toEqual(["gains"]);
    expect(with_("droneAngleLimit", 45)).toEqual(["gains"]);
    expect(with_("droneItermRelaxCutoff", 20)).toEqual(["craft"]);
    expect(with_("droneGyroLpfHz", 300)).toEqual(["craft"]);
    expect(with_("droneLoopKhz", "4")).toEqual(["craft"]);
    expect(with_("droneDryMassG", 500)).toEqual(["craft"]);
    expect(with_("droneFov", 120)).toEqual(["view"]);
    expect(with_("droneCamTilt", 40)).toEqual(["view"]);
    expect(tuningChanges(fresh(), fresh()).size).toBe(0);
  });
});

describe("the curves drawn in Paramètres (ui/settings/drone-curve.ts): the controller's own", () => {
  test("each axis's points are its setpoint through the flown rates; its end the full-stick rate; the throttle's through its table", async () => {
    const { rateCurve, throttleCurve } = await import("../src/ui/settings/drone-curve");
    const { setpointRate, lookupThrottle, throttleTable } = await import("../src/drone/fc/rates");
    const s = fresh();
    s.droneRatesType = "betaflight";
    s.droneRollRcRate = 120;
    s.droneRollRate = 70;
    s.droneRollExpo = 30;
    s.droneThrMid = 40;
    s.droneThrExpo = 60;
    const r = fcConfigOf(s).rates;
    const c = rateCurve(s, 0);
    for (const [x, y] of c.points) expect(y).toBe(setpointRate(r, 0, x));
    expect(c.max).toBe(maxRate(r, 0));
    expect(c.points.at(-1)![1]).toBeCloseTo(c.max, 6);
    // (its centre: a slope, under the end's average slope with expo)
    expect(c.centre).toBeLessThan(c.max);
    const tt = throttleTable(40, 60, 50);
    for (const [x, y] of throttleCurve(s)) expect(y).toBe(lookupThrottle(tt, x));
    // (the witness: another kind, another curve)
    s.droneRatesType = "actual";
    expect(rateCurve(s, 0).max).not.toBeCloseTo(c.max, 0);
  });
});
