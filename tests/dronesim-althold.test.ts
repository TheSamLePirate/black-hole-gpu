// PLAN-DRONE-SIM-AAA DS13: Betaflight's ALT HOLD on the FPV drones (drone/fc/althold.ts — its law and numbers read in Betaflight's
// master, alt_hold.c / autopilot.c, nothing copied), fed by the board's barometer (drone/altitude.ts: an α-β estimate of a noisy,
// drifting reading — its figures estimated); its pad stick (Sam's choice: centred by its spring, the height held); the pad's whole
// layout (input/dronepad.ts); the drone list of the settings (one row a preset: the 250 g was listed twice); the tactical map's
// geometry and trace (ui/drone-map.ts); ALT HOLD in the game — the key T, __bh.drone.altHold, TARS — and the map's data.
import { afterAll, afterEach, describe, expect, test } from "bun:test";
import { AltitudeEstimator, GAME_BARO } from "../src/drone/altitude";
import { hasBaro } from "../src/drone/airframe";
import { droneApi } from "../src/drone/api";
import { gameFcConfig, hoverPwmOf, idleRadio, type Radio } from "../src/drone/fc/controller";
import { AltHold, altHoldStickThrottle, defaultAltHoldConfig } from "../src/drone/fc/althold";
import { DroneFlight } from "../src/drone/flight";
import { AIRFRAME_PRESETS, CINEWHOOP_3, FPV5_FREESTYLE, LONGRANGE_7, WHOOP_65 } from "../src/drone/presets";
import { DRONE_PRESET_IDS } from "../src/drone/tuning";
import { ourGroundPose } from "../src/game/place";
import { DRONE_PAD_BUTTONS, DronePad, isDroneAction } from "../src/input/dronepad";
import { setGroundRelief } from "../src/system/our-surface";
import {
  addTracePoint,
  DRONE_MAP_RANGES,
  type DroneTracePoint,
  droneMapAt,
  droneMapScale,
  heightColour,
  mapDistance,
  stepRange,
  TRACE_MAX,
} from "../src/ui/drone-map";
import { osdModel } from "../src/ui/drone-osd";
import { DRONE_PRESET_TEXT, SCHEMA_BY_KEY, type ChoiceDef } from "../src/ui/schema";
import { unitsFor } from "../src/ui/unitsys";
import { flight, resetFlights } from "./helpers/flight";

const DEG = Math.PI / 180;
const M = unitsFor({ units: "metric" } as never);

/** an FPV drone set down at 80 m, in Angle, armed past its boot grace, flown up to 10 m by a hand loop on its throttle */
function upTo10(af = FPV5_FREESTYLE) {
  const d = new DroneFlight(af, () => 80, { lat: 48.85 * DEG, lon: 2.3 * DEG, heading: 0 });
  const r = idleRadio();
  r.switches.angle = true;
  const fly = (s: number) => {
    for (let i = 0; i < s * 60; i++) d.advance(1 / 60, r);
  };
  fly(6);
  r.switches.arm = true;
  fly(0.5);
  let I = 0;
  for (let i = 0; i < 8 * 60; i++) {
    const h = d.heightOverGround() ?? 0;
    const e = 10 - h;
    I = Math.max(-0.3, Math.min(0.3, I + e * 0.002));
    r.throttle = Math.max(-1, Math.min(1, -0.4 + I * 2 + 0.12 * e - 0.15 * d.state.v[2]!));
    d.advance(1 / 60, r);
  }
  return { d, r, fly, hover: r.throttle };
}

const band = (d: DroneFlight, r: Radio, s: number) => {
  let lo = Number.POSITIVE_INFINITY,
    hi = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < s * 60; i++) {
    d.advance(1 / 60, r);
    const h = d.heightOverGround()!;
    lo = Math.min(lo, h);
    hi = Math.max(hi, h);
  }
  return { lo, hi };
};

describe("ALT HOLD in the flight controller (Betaflight's law, the barometer's estimate)", () => {
  for (const af of [FPV5_FREESTYLE, CINEWHOOP_3, LONGRANGE_7]) {
    test(`${af.id}: engaged at 10 m, the hover captured, the height held within ±1 m for 10 s; a full stick climbs at its rate`, () => {
      const { d, r, fly, hover } = upTo10(af);
      expect(d.fc.arming.altHoldMode).toBe(false);
      r.switches.altHold = true;
      fly(1);
      const A = d.fc.altHold;
      expect(d.fc.arming.altHoldMode).toBe(true);
      // (the hover captured from the throttle at engagement, within Betaflight's 1100–1700 µs)
      expect(A.hoverPwm()).toBeGreaterThanOrEqual(1100);
      expect(A.hoverPwm()).toBeLessThanOrEqual(1700);
      const h0 = d.heightOverGround()!;
      // (the barometer's noise and drift — 0.15 m, 0.3 m — in it: Betaflight's own hold is no closer)
      const { lo, hi } = band(d, r, 10);
      expect(lo).toBeGreaterThan(h0 - 1);
      expect(hi).toBeLessThan(h0 + 1);
      expect(hi - lo).toBeLessThan(1.4);
      // (the stick up full: the target climbs at alt_hold_climb_rate, 5 m/s — the drone follows it)
      r.throttle = 1;
      fly(2);
      expect(d.state.v[2]!).toBeGreaterThan(3.5);
      expect(d.state.v[2]!).toBeLessThan(5.8);
      expect(A.targetVelCmS).toBeCloseTo(500, 0);
      // (back to its middle: held again)
      r.throttle = hover;
      fly(3);
      const h1 = d.heightOverGround()!;
      fly(3);
      expect(Math.abs(d.heightOverGround()! - h1)).toBeLessThan(0.6);
    });
  }

  test("the tiny whoop has no barometer: its switch on, ALT HOLD never flies (its controller reads no altitude)", () => {
    expect(hasBaro(WHOOP_65)).toBe(false);
    for (const af of AIRFRAME_PRESETS.filter((a) => a.family !== "photo" && a.id !== WHOOP_65.id)) expect(hasBaro(af)).toBe(true);
    const { d, r, fly } = upTo10(WHOOP_65);
    r.switches.altHold = true;
    fly(1);
    expect(d.fc.altitude).toBeNull();
    expect(d.fc.arming.altHoldMode).toBe(false);
  });

  test("its witnesses: armed with the throttle never raised it waits; the switch off gives the throttle back; it forces Angle", () => {
    const d = new DroneFlight(FPV5_FREESTYLE, () => 80, { lat: 48.85 * DEG, lon: 2.3 * DEG, heading: 0 });
    const r = idleRadio();
    r.switches.angle = true;
    r.switches.altHold = true;
    for (let i = 0; i < 6 * 60; i++) d.advance(1 / 60, r);
    r.switches.arm = true;
    for (let i = 0; i < 30; i++) d.advance(1 / 60, r);
    // (armed, its switch on, the throttle at zero: not engaged — the OSD says to raise it)
    expect(d.fc.arming.armed).toBe(true);
    expect(d.fc.arming.altHoldMode).toBe(false);
    const st = { armed: true, angle: true, altHold: false, altHoldArmed: true } as never;
    expect(osdModel({ ...baseOsd(), ...(st as object) }, M).warning).toBe("ALT HOLD: THROTTLE UP TO ENGAGE");
    // (Acro asked, ALT HOLD on and flying: Angle flown all the same)
    const { d: d2, r: r2, fly } = upTo10();
    r2.switches.angle = false;
    r2.switches.altHold = true;
    fly(0.5);
    expect(d2.fc.arming.altHoldMode).toBe(true);
    expect(d2.fc.arming.angleMode).toBe(true);
    // (the switch off: the mode off, Acro flown, its throttle no longer the mixer's)
    r2.switches.altHold = false;
    fly(0.1);
    expect(d2.fc.arming.altHoldMode).toBe(false);
    expect(d2.fc.arming.angleMode).toBe(false);
    expect(d2.fc.altHold.valid).toBe(false);
  });

  test("the throttle at zero under ALT HOLD moves no target (Betaflight's « throttle low »); the deadband holds", () => {
    const A = new AltHold(defaultAltHoldConfig());
    const inp = { altCm: 1000, velCmS: 0, accCmS2: 0, rcThrottle: 0.275, throttleLow: false, cosTilt: 1, dtS: 0.01 };
    A.update(true, inp);
    expect(A.hoverPwm()).toBe(1275);
    // (within its 20 % deadband about the hover: no climb asked)
    A.update(true, { ...inp, rcThrottle: 0.3 });
    expect(A.targetVelCmS).toBe(0);
    // (below it: a descent)
    A.update(true, { ...inp, rcThrottle: 0.1 });
    expect(A.targetVelCmS).toBeLessThan(0);
    // (the throttle low: nothing moves)
    A.update(true, { ...inp, rcThrottle: 0, throttleLow: true });
    expect(A.targetVelCmS).toBe(0);
    // (off: forgotten)
    A.update(false, inp);
    expect([A.active, A.valid, A.integral, A.throttleOut]).toEqual([false, false, 0, 0]);
  });
});

describe("the pad's stick under ALT HOLD (Sam's choice: centred, the height held)", () => {
  test("let go: the hover; up: past the deadband to full; down: to just over min_check, never « low »", () => {
    const h = 0.275;
    expect(altHoldStickThrottle(0, h, 20, 0)).toBe(h);
    expect(altHoldStickThrottle(1, h, 20, 0)).toBe(1);
    expect(altHoldStickThrottle(-1, h, 20, 0)).toBeCloseTo(0.01, 9);
    const hi = h + 0.2 * (1 - h),
      lo = h - 0.2 * h;
    expect(altHoldStickThrottle(0.01, h, 20, 0)).toBeGreaterThan(hi);
    expect(altHoldStickThrottle(-0.01, h, 20, 0)).toBeLessThan(lo);
    // (monotonic over the stick)
    let last = -1;
    for (let c = -1; c <= 1.0001; c += 0.05) {
      const v = altHoldStickThrottle(c, h, 20, 0);
      expect(v).toBeGreaterThanOrEqual(last);
      last = v;
    }
  });
});

describe("the barometer's estimate (drone/altitude.ts — its figures estimated)", () => {
  test("a still drone: within 3 σ of its height after 30 s; a climb at 2 m/s followed within 0.3 m/s; reset forgets", () => {
    const E = new AltitudeEstimator(GAME_BARO, 3);
    let s = null as ReturnType<AltitudeEstimator["step"]>;
    for (let i = 0; i < 30 * 8000; i += 10) s = E.step(10 / 8000, 100, 0);
    expect(Math.abs(s!.altCm / 100 - 100)).toBeLessThan(3 * Math.hypot(GAME_BARO.driftM, GAME_BARO.noiseM));
    let hgt = 100;
    for (let i = 0; i < 5 * 1000; i++) {
      hgt += 2 / 1000;
      s = E.step(1 / 1000, hgt, 2);
    }
    expect(Math.abs(s!.velCmS / 100 - 2)).toBeLessThan(0.3);
    E.reset();
    expect(E.sample).toBeNull();
    // (a new reading starts from where it stands)
    s = E.step(0.01, 50, 0);
    expect(Math.abs(s!.altCm / 100 - 50)).toBeLessThan(2);
  });
});

describe("the pad's layout (Sam's, 11 Dec 2026)", () => {
  test("every button but the triggers and the Xbox one does something, once; the drone's own go to its radio", () => {
    const want: Record<number, string> = {
      0: "arm",
      1: "turtle",
      2: "mode",
      3: "relaunch",
      4: "view",
      5: "althold",
      8: "release",
      9: "pause",
      10: "map",
      11: "photo",
      12: "tiltUp",
      13: "tiltDown",
      14: "mapOut",
      15: "mapIn",
    };
    expect({ ...DRONE_PAD_BUTTONS }).toEqual(want as never);
    expect(Object.values(DRONE_PAD_BUTTONS).filter(isDroneAction).sort()).toEqual(["althold", "arm", "mode", "relaunch", "turtle"]);
    // (a press seen once, on its edge)
    const P = new DronePad();
    const b = new Array(17).fill(0);
    b[5] = 1;
    expect(P.step([0, 0, 0, 0], b, 2, "trigger").pressed).toEqual(["althold"]);
    expect(P.step([0, 0, 0, 0], b, 2, "trigger").pressed).toEqual([]);
    b[5] = 0;
    b[10] = 1;
    b[15] = 1;
    expect(P.step([0, 0, 0, 0], b, 2, "trigger").pressed.sort()).toEqual(["map", "mapIn"]);
  });
});

describe("the settings' drone list", () => {
  test("one row a preset, in the presets' order, every preset there (the 250 g was listed twice)", () => {
    const def = SCHEMA_BY_KEY.get("dronePreset") as ChoiceDef;
    const values = def.options.map((o) => o.value);
    expect(new Set(values).size).toBe(values.length);
    expect(values).toEqual([...DRONE_PRESET_IDS]);
    expect([...DRONE_PRESET_IDS].sort() as string[]).toEqual(AIRFRAME_PRESETS.map((a) => a.id).sort());
    expect(Object.keys(DRONE_PRESET_TEXT).sort()).toEqual([...DRONE_PRESET_IDS].sort());
    for (const k of ["droneMap", "droneMapRange"]) expect(SCHEMA_BY_KEY.has(k as never)).toBe(true);
    const range = SCHEMA_BY_KEY.get("droneMapRange") as ChoiceDef;
    expect(range.options.map((o) => o.value)).toEqual([...DRONE_MAP_RANGES]);
  });
});

describe("the tactical map's geometry (ui/drone-map.ts)", () => {
  test("its range steps from the nearest, held at the ends; written in the units shown", () => {
    expect(stepRange(200, 1)).toBe(500);
    expect(stepRange(200, -1)).toBe(100);
    expect(stepRange(2000, 1)).toBe(2000);
    expect(stepRange(50, -1)).toBe(50);
    expect(stepRange(180, 0)).toBe(200);
    expect(mapDistance(200, M)).toBe("200M");
    expect(mapDistance(2000, M)).toBe("2.00KM");
  });

  test("heading up: ahead is up, the north turns with the heading, the scale is its range over its half-size", () => {
    const c = { lat: 48.85, lon: 2.3 };
    const S = droneMapScale(100, 100, c.lat);
    const north = { lat: c.lat + 100 / 111_195, lon: c.lon };
    // (heading north: 100 m north is 100 px up)
    const [x0, y0] = droneMapAt(north.lat, north.lon, c, S, 0, 0, 0);
    expect(x0).toBeCloseTo(0, 3);
    expect(y0).toBeCloseTo(-100, 0);
    // (heading west — the map turned by +90°: the north to the right)
    const [x1, y1] = droneMapAt(north.lat, north.lon, c, S, Math.PI / 2, 0, 0);
    expect(x1).toBeCloseTo(100, 0);
    expect(y1).toBeCloseTo(0, 3);
    // (the centre at the centre)
    expect(droneMapAt(c.lat, c.lon, c, S, 1, 7, 9)).toEqual([7, 9]);
  });

  test("the trace: its colour by height (ground, high, below differ); a hover adds nothing; capped", () => {
    const g = heightColour(0),
      hi = heightColour(120),
      below = heightColour(-5);
    expect(new Set([g, hi, below]).size).toBe(3);
    expect(heightColour(500)).toBe(hi);
    const T: DroneTracePoint[] = [];
    expect(addTracePoint(T, { lat: 48, lon: 2, h: 0 })).toBe(true);
    expect(addTracePoint(T, { lat: 48 + 0.1 / 111_195, lon: 2, h: 0.5 })).toBe(false);
    // (a climb in place: its height's colour kept true)
    expect(addTracePoint(T, { lat: 48 + 0.1 / 111_195, lon: 2, h: 3 })).toBe(true);
    expect(addTracePoint(T, { lat: 48 + 1.2 / 111_195, lon: 2, h: 3 })).toBe(true);
    for (let i = 0; i < TRACE_MAX + 10; i++) addTracePoint(T, { lat: 48 + (i * 2) / 111_195, lon: 2.001, h: 1 });
    expect(T.length).toBe(TRACE_MAX);
  });
});

afterEach(() => resetFlights());
afterAll(() => setGroundRelief("earth", null));

function inGame() {
  setGroundRelief("earth", () => 702);
  const g = ourGroundPose("earth", 34.905, -117.884, 0);
  const run = flight({ ...g, landed: g.landed }, false, "f35");
  run.c.s.wind = 0;
  run.c.onJetStart = () => {};
  run.fly(0.2);
  const d = droneApi(run.c);
  d.fly();
  run.fly(5.5);
  return { run, d };
}

describe("ALT HOLD and the map in the game", () => {
  test("T / RB / __bh.drone.altHold / TARS: its switch, said; held in the air; ⌫ cuts it; a photo drone refuses", () => {
    const { run, d } = inGame();
    const R = run.c.droneRun!;
    expect(d.altHold(true)).toBe("ALT HOLD on: the height held once in the air");
    expect(d.altHold(true)).toBe("ALT HOLD on");
    expect(d.state()!.altHold).toMatchObject({ baro: true, switch: true, flying: false, targetH: null });
    // (armed, the throttle up: engaged — the keys' throttle then the stick about its middle)
    run.c.droneArm(true);
    run.fly(0.3);
    run.c.pilot.throttle = 0.6;
    run.fly(1.5);
    const st = d.state()!;
    expect(st.altHold!.flying).toBe(true);
    expect(st.altHold!.targetH).not.toBeNull();
    expect(run.c.droneOsdState()!.altHold).toBe(true);
    // (⌫: off, said)
    const said = run.c.releaseFlight();
    expect(said).toContain("altitude hold");
    expect(R.radio.switches.altHold).toBe(false);
    expect(d.altHold(false)).toBe("ALT HOLD off");
    // (a photo drone: its own height hold)
    run.c.s.dronePreset = "photo-250";
    run.fly(1 / 30);
    d.relaunch();
    run.fly(0.2);
    expect(d.altHold()).toBe("A photo drone holds its height itself: no ALT HOLD switch");
    expect(d.state()!.altHold).toBeNull();
  });

  test("ALT HOLD flown: the throttle left up is no climb, the throttle key is — the lever about its middle", () => {
    const { run, d } = inGame();
    d.altHold(true);
    run.c.droneArm(true);
    run.fly(0.3);
    run.c.pilot.throttle = 0.6;
    run.fly(1.5);
    expect(d.state()!.altHold!.flying).toBe(true);
    run.c.pilot.throttle = 0.95;
    run.fly(4);
    expect(Math.abs(d.state()!.climbMs)).toBeLessThan(0.5);
    run.c.codes.add("ShiftLeft");
    run.fly(2);
    run.c.codes.delete("ShiftLeft");
    expect(d.state()!.climbMs).toBeGreaterThan(1);
  });

  test("the map's data: the drone, its home, its trace growing as it flies and begun again at its relaunch", () => {
    const { run, d } = inGame();
    const R = run.c.droneRun!;
    const m0 = run.c.droneMapData()!;
    expect(m0.lat).toBeCloseTo(34.905, 2);
    expect(m0.home).not.toBeNull();
    run.c.droneArm(true);
    run.fly(0.3);
    run.c.pilot.throttle = 0.7;
    run.fly(2);
    const n = run.c.droneMapData()!.trail.length;
    expect(n).toBeGreaterThan(5);
    const last = run.c.droneMapData()!.trail[n - 1]!;
    expect(last.h).toBeGreaterThan(1);
    d.relaunch();
    run.fly(0.05);
    expect(R.trail!.length).toBeLessThanOrEqual(1);
    // (the jet flown: no map)
    run.c.s.vessel = "f35";
    run.fly(0.1);
    expect(run.c.droneMapData()).toBeNull();
  });
});

function baseOsd() {
  return {
    armed: false,
    angle: true,
    horizon: false,
    airmode: true,
    crashFlip: false,
    reasons: [],
    voltage: 16.8,
    cells: 4,
    usedMah: 0,
    throttle: 0,
    heightM: 0,
    groundMs: 0,
    armedS: 0,
    rollDeg: 0,
    pitchDeg: 0,
    props: [1, 1, 1, 1],
  } as never as Parameters<typeof osdModel>[0];
}

test("the OSD: ALTH while it flies", () => {
  expect(osdModel({ ...baseOsd(), armed: true, altHold: true }, M).mode).toBe("ALTH");
  expect(osdModel({ ...baseOsd(), armed: true, altHold: false }, M).mode).toBe("ANGL");
});

// ------------------------------------------------------------------------------------------------------------------------------
// The mutation bench's witnesses (DS13, 11 Dec 2026: 42 of 119 survived the first run — the law held by its behaviour only, not by
// each of its bounds): each bound, reset and branch pinned where it acts.

const inp0 = { altCm: 1000, velCmS: 0, accCmS2: 0, rcThrottle: 0.275, throttleLow: false, cosTilt: 1, dtS: 0.01 };
const thr01 = (us: number, lo = 1050) => (us - lo) / (2000 - lo);

describe("ALT HOLD's law, bound by bound (mutation witnesses)", () => {
  test("engaged: the integral and the climb asked start at 0; let go: the hover captured forgotten", () => {
    const A = new AltHold({ ...defaultAltHoldConfig(), climbRate: 0 });
    A.integral = 50;
    A.targetVelCmS = 777;
    A.update(true, inp0);
    expect(A.integral).toBe(0);
    expect(A.targetVelCmS).toBe(0);
    const B = new AltHold();
    B.update(true, { ...inp0, rcThrottle: 0.5 });
    expect(B.hoverPwm()).toBe(1500);
    B.update(false, inp0);
    expect(B.hoverPwm()).toBe(1275);
  });

  test("the hover captured within 1100–1700 µs", () => {
    const lo = new AltHold();
    lo.update(true, { ...inp0, rcThrottle: 0.01 });
    expect(lo.hoverPwm()).toBe(1100);
    const hi = new AltHold();
    hi.update(true, { ...inp0, rcThrottle: 0.99 });
    expect(hi.hoverPwm()).toBe(1700);
  });

  test("the integral: relaxed ×0.1 past 2 m, held at ±150 µs", () => {
    const run = (errCm: number, n: number) => {
      const A = new AltHold({ ...defaultAltHoldConfig(), climbRate: 0 });
      A.update(true, inp0);
      for (let i = 0; i < n; i++) A.update(true, { ...inp0, altCm: 1000 - errCm });
      return A.integral;
    };
    // (ki = 30 × 0.005 = 0.15; 10 ms)
    expect(run(100, 1)).toBeCloseTo(100 * 0.15 * 0.01, 9);
    expect(run(300, 1)).toBeCloseTo(300 * 0.15 * 0.1 * 0.01, 9);
    expect(run(1000, 20_000)).toBe(150);
    expect(run(-1000, 20_000)).toBe(-150);
  });

  /** one run of the law from rest at its target (err 0, still), the hover 1275 µs; `c` its configuration's changes */
  const once = (c: Partial<ReturnType<typeof defaultAltHoldConfig>>, i: Partial<typeof inp0>, set?: (A: AltHold) => void) => {
    const A = new AltHold({ ...defaultAltHoldConfig(), climbRate: 0, altitudeI: 0, ...c });
    A.update(true, inp0);
    set?.(A);
    A.update(true, { ...inp0, ...i });
    return A.throttleOut;
  };

  test("P held where D holds the velocity limit (±vmax·kd); without D, not", () => {
    // (climbRate 50: vmax 500 cm/s, kd 0.9: P at most 450 µs — 100 m or 200 m below the target alike)
    const a = once({ climbRate: 50 }, { altCm: 1000 - 10_000 });
    const b = once({ climbRate: 50 }, { altCm: 1000 - 20_000 });
    expect(a).toBeCloseTo(thr01(1000 + 450 + 275), 9);
    expect(b).toBe(a);
    // (D off: P unbounded — saturated at throttle_max)
    expect(once({ climbRate: 50, altitudeD: 0 }, { altCm: 1000 - 10_000 })).toBeCloseTo(thr01(1900), 9);
  });

  test("the climb asked held at the velocity limit; the tilt's compensation at most ×2; the output within throttle_min…max", () => {
    // (climbRate 0: vmax 1500; F 10 → kf 0.2: 5000 asked counts as 1500 → +300 µs)
    expect(once({ altitudeF: 10 }, {}, (A) => (A.targetVelCmS = 5000))).toBeCloseTo(thr01(1000 + 300 + 275), 9);
    // (tilted 84°: cos 0.1, divided by 0.5 only)
    expect(once({}, { cosTilt: 0.1 })).toBeCloseTo(thr01(1000 + 275 / 0.5), 9);
    // (far above with D off: down to throttle_min, 1100 µs)
    expect(once({ altitudeD: 0 }, { altCm: 1000 + 10_000 })).toBeCloseTo(thr01(1100), 9);
    // (min_check under 1000: the scale from 1000 µs)
    expect(once({ mincheck: 900 }, {})).toBeCloseTo((1275 - 1000) / 1000, 9);
    // (throttle_min under min_check: never under 0)
    expect(once({ altitudeD: 0, throttleMin: 1000 }, { altCm: 1000 + 10_000 })).toBe(0);
  });
});

describe("the barometer's estimate, noise-free (mutation witnesses)", () => {
  test("its first reading's speed is the drone's; a constant acceleration followed exactly; its drift seen", () => {
    const quiet = new AltitudeEstimator({ noiseM: 0, driftM: 0, driftTauS: 60 });
    expect(quiet.step(0.01, 10, 3)!.velCmS).toBeCloseTo(300, 9);
    // (20 m/s² for 2 s from 3 m/s: the prediction exact — x + vT + ½aT² — the estimate on the truth)
    let h = 10,
      v = 3,
      worst = 0;
    for (let i = 0; i < 200; i++) {
      v += 20 * 0.01;
      h += (v - 0.1) * 0.01;
      const s = quiet.step(0.01, h, v)!;
      worst = Math.max(worst, Math.abs(s.altCm / 100 - h));
    }
    expect(worst).toBeLessThan(0.01);
    // (its drift alone, no noise: the estimate wanders off the truth)
    const drifting = new AltitudeEstimator({ noiseM: 0, driftM: 0.3, driftTauS: 60 }, 5);
    let off = 0;
    for (let i = 0; i < 12_000; i++) off = Math.max(off, Math.abs(drifting.step(0.01, 50, 0)!.altCm / 100 - 50));
    expect(off).toBeGreaterThan(0.05);
  });

  test("hasBaro: a 50 g whoop has none, a heavier one does", () => {
    expect(hasBaro({ family: "whoop", mass: 0.05 })).toBe(false);
    expect(hasBaro({ family: "whoop", mass: 0.0501 })).toBe(true);
  });
});

describe("the tactical map's bounds (mutation witnesses)", () => {
  test("its range: halfway between two steps, the lower; its words at 1 km and 10 km", () => {
    expect(stepRange(75, 0)).toBe(50);
    expect(mapDistance(999, M)).toBe("999M");
    expect(mapDistance(1000, M)).toBe("1.00KM");
    expect(mapDistance(10_000, M)).toBe("10.0KM");
  });

  test("the trace's colour: blue only under −0.5 m", () => {
    expect(heightColour(-0.5)).not.toBe(heightColour(-5));
    expect(heightColour(-0.51)).toBe(heightColour(-5));
  });

  test("across the antimeridian: the short way; half the world exactly: the east side kept as it lies", () => {
    const S = 1000;
    const [xe] = droneMapAt(0, -179.9, { lat: 0, lon: 179.9 }, S, 0, 0, 0);
    expect(xe).toBeCloseTo((0.2 / 360) * S, 6);
    const [xw] = droneMapAt(0, 179.9, { lat: 0, lon: -179.9 }, S, 0, 0, 0);
    expect(xw).toBeCloseTo((-0.2 / 360) * S, 6);
    expect(droneMapAt(0, 180, { lat: 0, lon: 0 }, S, 0, 0, 0)[0]).toBeCloseTo(S / 2, 9);
    expect(droneMapAt(0, -180, { lat: 0, lon: 0 }, S, 0, 0, 0)[0]).toBeCloseTo(-S / 2, 9);
  });

  test("the trace: a point exactly at its step across or a metre up is added", () => {
    const k = 111_195;
    const q = { lat: 48, lon: 2, h: 0 };
    const p = { lat: 48.001, lon: 2, h: 0 };
    const T = [q];
    expect(addTracePoint(T, p, Math.abs((p.lat - q.lat) * k))).toBe(true);
    expect(addTracePoint([q], { lat: 48, lon: 2, h: 1 })).toBe(true);
  });
});

describe("ALT HOLD's switch in the game (mutation witnesses)", () => {
  test("flipped off, said; a radio's own, refused; none flown, refused; the tiny whoop, refused", () => {
    const { run, d } = inGame();
    const R = run.c.droneRun!;
    d.altHold(true);
    expect(d.altHold()).toBe("ALT HOLD off: the throttle is yours again");
    R.radioOwns = ["altHold"];
    expect(run.c.droneSystem("althold")).toBe("On your radio: its ALT HOLD switch");
    expect(R.radio.switches.altHold).toBe(false);
    R.radioOwns = [];
    run.c.s.dronePreset = "whoop-65";
    run.fly(1 / 30);
    d.relaunch();
    run.fly(0.1);
    expect(d.altHold()).toBe("No barometer on this drone's board: no ALT HOLD");
    expect(R.radio.switches.altHold).toBe(false);
    run.c.s.vessel = "f35";
    run.fly(0.1);
    expect(d.altHold()).toBe("No drone flown");
    // (its switch asked as it already is, parked: still none flown — not « ALT HOLD off »)
    expect(d.altHold(false)).toBe("No drone flown");
  });

  test("the trace: ten points a second of flight at most — its clock set back at each point", () => {
    const { run } = inGame();
    run.c.droneArm(true);
    run.fly(0.3);
    run.c.pilot.throttle = 0.9;
    run.fly(1.5);
    const R = run.c.droneRun!;
    expect(R.traceS!).toBeLessThan(0.1 + 1e-9);
    const n0 = R.trail!.length;
    run.fly(1);
    expect(R.trail!.length - n0).toBeLessThanOrEqual(11);
  });
});

describe("ALT HOLD's hover throttle set for each airframe (the Flypad's centred stick — DS13)", () => {
  test("engaged climbing at 55 % throttle (a centred stick): it overshoots, then comes back to its height and holds it", () => {
    for (const af of [FPV5_FREESTYLE, CINEWHOOP_3, LONGRANGE_7]) {
      const d = new DroneFlight(af, () => 80, { lat: 48.85 * DEG, lon: 2.3 * DEG, heading: 0 });
      const r = idleRadio();
      r.switches.angle = true;
      const fly = (s: number) => {
        for (let i = 0; i < s * 60; i++) d.advance(1 / 60, r);
      };
      fly(6);
      r.switches.arm = true;
      fly(0.3);
      r.throttle = 0.1;
      fly(1.2);
      const h0 = d.heightOverGround()!;
      r.switches.altHold = true;
      fly(0.05);
      // (the stick let go to its centre — the pad's spring: the channel at the hover, as controller/droneflight.ts writes it)
      const m = (gameFcConfig().rx.mincheck - 1500) / 500;
      r.throttle = m + altHoldStickThrottle(0, d.fc.altHold.hover01(), 20, 0) * (1 - m);
      fly(14);
      const { lo, hi } = band(d, r, 4);
      expect(d.fc.arming.altHoldMode).toBe(true);
      expect(lo).toBeGreaterThan(h0 - 2);
      expect(hi).toBeLessThan(h0 + 2);
    }
  });

  test("hoverPwmOf: within ALT HOLD's bounds, heavier higher; DroneFlight sets it only where a barometer is", () => {
    const c = gameFcConfig();
    const h5 = hoverPwmOf(FPV5_FREESTYLE, c);
    expect(h5).toBeGreaterThan(1150);
    expect(h5).toBeLessThan(1500);
    expect(hoverPwmOf({ ...FPV5_FREESTYLE, mass: FPV5_FREESTYLE.mass * 1.3 }, c)).toBeGreaterThan(h5);
    const d = new DroneFlight(FPV5_FREESTYLE, () => 80, { lat: 0, lon: 0, heading: 0 });
    expect(d.fc.altHold.hoverPwm()).toBe(h5);
    expect(d.fc.altHold.c.hoverThrottle).toBe(h5);
    // (a hover throttle given is kept)
    const k = new DroneFlight(
      FPV5_FREESTYLE,
      () => 80,
      { lat: 0, lon: 0, heading: 0 },
      { ...c, altHold: { ...c.altHold, hoverThrottle: 1300 } },
    );
    expect(k.fc.altHold.c.hoverThrottle).toBe(1300);
    const w = new DroneFlight(WHOOP_65, () => 80, { lat: 0, lon: 0, heading: 0 });
    expect(w.fc.altHold.c.hoverThrottle).toBe(0);
  });
});
