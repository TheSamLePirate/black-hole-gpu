// PLAN-DRONE-SIM-AAA DS3: the FPV radio (input/radio.ts) and its calibration (input/radio-cal.ts), the drone on a game pad
// (input/dronepad.ts). An EdgeTX transmitter is known by its USB ids, its channels AETR, its switches read as Betaflight's mode
// ranges; the wizard learns a radio whatever its channels' order and directions; the pad's four stick modes.
import { afterAll, afterEach, describe, expect, test } from "bun:test";
import { droneApi } from "../src/drone/api";
import { ourGroundPose } from "../src/game/place";
import type { DeviceSnapshot } from "../src/input/axes";
import { DronePad } from "../src/input/dronepad";
import { setLang } from "../src/i18n";
import { isRadio, radioChannels, radioPreset, readRadio, stickValue, throttleValue, toUs } from "../src/input/radio";
import { RadioCalibration } from "../src/input/radio-cal";
import { RadioControls, storedRadios } from "../src/input/radios";
import { setGroundRelief } from "../src/system/our-surface";
import { channelText, seenText } from "../src/ui/radio-panel";
import { flight, resetFlights } from "./helpers/flight";

const dev = (axes: number[], model = "1209:4f54", name = "EdgeTX RadioMaster TX16S Joystick"): DeviceSnapshot => ({
  model,
  name,
  standard: false,
  axes,
  buttons: [],
});

describe("an EdgeTX radio", () => {
  test("known by its ids (Chrome, Firefox) or its name (Safari); a HOTAS or a pad is not one", () => {
    expect(isRadio({ model: "1209:4f54", name: "Joystick" })).toBe(true);
    expect(isRadio({ model: "name:radiomaster boxer", name: "RadioMaster Boxer" })).toBe(true);
    expect(isRadio({ model: "044f:b10a", name: "T.16000M" })).toBe(false);
    expect(isRadio({ model: "045e:028e", name: "Xbox 360 Controller" })).toBe(false);
  });

  test("its preset: AETR, AUX1 high arms, AUX2 low Angle · middle Horizon · high Acro, AUX3 high the turtle", () => {
    const p = radioPreset(dev([]));
    // (roll full right, pitch half forward, throttle at its middle, yaw a quarter left; AUX1 high, AUX2 middle, AUX3 low)
    const r = readRadio(dev([1, 0.5, 0, -0.25, 1, 0, -1, -1]), p);
    expect(r.roll).toBeCloseTo(1, 9);
    expect(r.pitch).toBeCloseTo(0.5, 9);
    expect(r.throttle).toBeCloseTo(0.5, 9);
    expect(r.yaw).toBeCloseTo(-0.25, 9);
    expect(r.switches).toEqual({ arm: true, angle: false, horizon: true, crashflip: false });
    // (AUX2 low: Angle; high: neither — Acro; AUX1 low: disarmed; AUX3 high: the turtle)
    expect(readRadio(dev([0, 0, -1, 0, -1, -1, 1, 0]), p).switches).toEqual({ arm: false, angle: true, horizon: false, crashflip: true });
    expect(readRadio(dev([0, 0, -1, 0, -1, 1, -1, 0]), p).switches).toMatchObject({ angle: false, horizon: false });
    // (the throttle down: 0)
    expect(readRadio(dev([0, 0, -1, 0]), p).throttle).toBe(0);
  });

  test("its channels as µs (EdgeTX ±100 % = 1000…2000) and Betaflight's range edges: 1700 is in [1700, 2100), 1699 not", () => {
    expect(toUs(-1)).toBe(1000);
    expect(toUs(1)).toBe(2000);
    const p = radioPreset(dev([]));
    expect(readRadio(dev([0, 0, -1, 0, 0.4]), p).switches.arm).toBe(true);
    expect(readRadio(dev([0, 0, -1, 0, 0.398]), p).switches.arm).toBe(false);
  });

  test("a stick off centre at rest reads 0 there and its ends ±1; a reversed throttle reads 0 at its rest", () => {
    const c = { axis: 0, lo: -0.9, mid: 0.06, hi: 0.95, invert: false };
    expect(stickValue(0.06, c)).toBe(0);
    expect(stickValue(0.95, c)).toBe(1);
    expect(stickValue(-0.9, c)).toBe(-1);
    expect(stickValue(1.2, c)).toBe(1);
    const t = { axis: 2, lo: -0.98, mid: 0, hi: 0.97, invert: true };
    expect(throttleValue(0.97, t)).toBeCloseTo(0, 9);
    expect(throttleValue(-0.98, t)).toBeCloseTo(1, 9);
  });
});

/** A radio whose channels are TAER and whose pitch and throttle are reversed (an order and directions the preset gets wrong). */
function walk(cal: RadioCalibration, frames: number[][]) {
  for (const f of frames) cal.observe(dev(f));
}
// (TAER: CH1 throttle — reversed: down reads +0.97 —, CH2 aileron, CH3 elevator — reversed —, CH4 rudder; CH5 arm low→high; CH6 a
// three-position mode switch; CH7 the turtle, high→low)
const REST = [0.97, 0.02, -0.03, 0, -1, -1, 1, 0];

describe("the calibration wizard", () => {
  test("a TAER radio, its pitch and throttle reversed: learnt — each stick its channel and direction, the switches their ranges", () => {
    const cal = new RadioCalibration("1209:4f54", "EdgeTX");
    expect(cal.canNext()).toBe(false);
    walk(cal, [REST]);
    expect(cal.next()).toBe(true);
    // (sweep: both sticks round their ends)
    walk(cal, [[-0.98, -0.95, -0.97, -1, -1, -1, 1, 0], [0.97, 0.96, 0.98, 1, -1, -1, 1, 0], REST]);
    expect(cal.step).toBe("sweep");
    expect(cal.next()).toBe(true);
    // (the throttle up: CH1 down to −0.98 — reversed)
    walk(cal, [[-0.98, 0.02, -0.03, 0, -1, -1, 1, 0]]);
    expect(cal.next()).toBe(true);
    expect(cal.why).toBe("throttle: CH1 (reversed)");
    // (rolled right: CH2 up)
    walk(cal, [[0.97, 0.96, -0.03, 0, -1, -1, 1, 0]]);
    expect(cal.next()).toBe(true);
    expect(cal.why).toBe("roll: CH2");
    // (pitched forward: CH3 down — reversed)
    walk(cal, [[0.97, 0.02, -0.97, 0, -1, -1, 1, 0]]);
    expect(cal.next()).toBe(true);
    expect(cal.why).toBe("pitch: CH3 (reversed)");
    // (nothing moved: it waits, says so)
    walk(cal, [REST]);
    expect(cal.next()).toBe(false);
    expect(cal.why).toBe("nothing seen yet");
    walk(cal, [[0.97, 0.02, -0.03, 1, -1, -1, 1, 0]]);
    expect(cal.next()).toBe(true);
    // (the arm switch flipped high)
    walk(cal, [[0.97, 0.02, -0.03, 0, 1, -1, 1, 0]]);
    expect(cal.next()).toBe(true);
    expect(cal.why).toBe("arm: AUX CH5 high");
    // (the mode switch through its three positions)
    walk(cal, [
      [0.97, 0.02, -0.03, 0, 1, 0, 1, 0],
      [0.97, 0.02, -0.03, 0, 1, 1, 1, 0],
    ]);
    expect(cal.next()).toBe(true);
    expect(cal.why).toBe("mode: AUX CH6, 3 positions");
    // (the turtle: CH7 flipped low)
    walk(cal, [[0.97, 0.02, -0.03, 0, 1, 1, -1, 0]]);
    expect(cal.next()).toBe(true);
    expect(cal.step).toBe("done");
    const p = cal.profile()!;
    // (read through it: the throttle at rest 0, raised full; roll right, pitch forward, yaw right all +; armed, Horizon, the turtle)
    expect(readRadio(dev(REST), p)).toMatchObject({ throttle: 0, roll: 0, pitch: 0, yaw: 0 });
    const r = readRadio(dev([-0.98, 0.96, -0.97, 1, 1, 0, -1, 0]), p);
    expect(r.throttle).toBeCloseTo(1, 6);
    expect([r.roll, r.pitch, r.yaw].map((x) => Math.round(x * 100) / 100)).toEqual([1, 1, 1]);
    expect(r.switches).toEqual({ arm: true, angle: false, horizon: true, crashflip: true });
    expect(readRadio(dev(REST), p).switches).toEqual({ arm: false, angle: true, horizon: false, crashflip: false });
    // (the witness: the preset reads this radio wrong — its throttle at rest full, its roll on the throttle's channel)
    const wrong = readRadio(dev(REST), radioPreset(dev([])));
    expect(wrong.roll).not.toBe(0);
  });

  test("the optional steps skipped; the required ones not; a two-position mode switch: Angle and Acro", () => {
    const cal = new RadioCalibration("m", "n");
    expect(cal.skip()).toBe(false);
    walk(cal, [REST]);
    cal.next();
    walk(cal, [
      [-0.98, -0.95, -0.97, -1, -1, -1, 1, 0],
      [0.97, 0.96, 0.98, 1, -1, -1, 1, 0],
    ]);
    cal.next();
    for (const f of [
      [-0.98, 0.02, -0.03, 0, -1, -1, 1, 0],
      [0.97, 0.96, -0.03, 0, -1, -1, 1, 0],
      [0.97, 0.02, -0.97, 0, -1, -1, 1, 0],
      [0.97, 0.02, -0.03, 1, -1, -1, 1, 0],
      [0.97, 0.02, -0.03, 0, 1, -1, 1, 0],
    ]) {
      walk(cal, [f]);
      expect(cal.next()).toBe(true);
    }
    expect(cal.step).toBe("mode");
    walk(cal, [[0.97, 0.02, -0.03, 0, 1, 1, 1, 0]]);
    expect(cal.next()).toBe(true);
    expect(cal.step).toBe("turtle");
    expect(cal.skip()).toBe(true);
    const p = cal.profile()!;
    expect(p.aux.map((a) => a.fn)).toEqual(["arm", "angle"]);
    // (its high position: Acro — no Angle; no Horizon bound at all, the keys' then)
    expect(readRadio(dev([0.97, 0, 0, 0, 1, 1, 1, 0]), p).switches).toEqual({ arm: true, angle: false });
  });
});

describe("the drone on a game pad", () => {
  // (standard mapping: 0 LX, 1 LY (down +), 2 RX, 3 RY; buttons 6 LT, 7 RT)
  const axes = [0.5, -0.8, 0.3, -0.6];
  test("mode 2: left throttle · yaw, right pitch · roll; the throttle on the trigger by default, or on its stick", () => {
    const P = new DronePad();
    const o = P.step(axes, [0, 0, 0, 0, 0, 0, 0, 0.75], 2, "trigger");
    expect([o.yaw, o.pitch, o.roll].map((x) => +x.toFixed(4))).toEqual([0.4737, 0.5789, 0.2632]);
    expect(o.throttle).toBe(0.75);
    // (the stick: up 0.8 → 0.9)
    expect(P.step(axes, [], 2, "stick").throttle).toBeCloseTo(0.9, 9);
  });

  test("modes 1, 3, 4 put each function on its stick (the witness: one mode's sticks are not another's)", () => {
    const P = new DronePad();
    const m1 = P.step(axes, [], 1, "stick");
    const m3 = P.step(axes, [], 3, "stick");
    const m4 = P.step(axes, [], 4, "stick");
    // (mode 1: left Y pitch, left X yaw, right Y throttle, right X roll)
    expect(m1.pitch).toBeCloseTo(0.7895, 3);
    expect(m1.throttle).toBeCloseTo(0.8, 9);
    // (mode 3: left X roll, right X yaw)
    expect(m3.roll).toBeCloseTo(0.4737, 3);
    expect(m3.yaw).toBeCloseTo(0.2632, 3);
    // (mode 4: left Y throttle, right Y pitch, right X yaw)
    expect(m4.throttle).toBeCloseTo(0.9, 9);
    expect(m4.pitch).toBeCloseTo(0.5789, 3);
    expect(m1).not.toEqual(m4);
  });

  test("its drift taken out; A arms, X the mode, Y relaunches — once a press", () => {
    const P = new DronePad();
    expect(P.step([0.04, -0.03, 0.02, 0.05], [], 2, "trigger")).toMatchObject({ roll: 0, pitch: 0, yaw: 0, throttle: 0 });
    expect(P.step([], [1, 0, 1, 0], 2, "trigger").pressed).toEqual(["arm", "mode"]);
    expect(P.step([], [1, 0, 1, 1], 2, "trigger").pressed).toEqual(["relaunch"]);
  });
});

// ---------------------------------------------------------------- on the real controller (tests/helpers/flight.ts)
afterEach(() => resetFlights());
afterAll(() => setGroundRelief("earth", null));

function droneWithRadio() {
  setGroundRelief("earth", () => 702);
  const g = ourGroundPose("earth", 34.905, -117.884, 0);
  const run = flight({ ...g, landed: g.landed }, false, "f35");
  run.c.onJetStart = () => {};
  run.fly(0.2);
  const d = droneApi(run.c);
  d.fly();
  // (the radio's channels now, as the page's RadioControls reads them: AETR, AUX1 arm, AUX2 mode, AUX3 turtle)
  const ch = [0, 0, -1, 0, -1, -1, -1, -1];
  const profile = radioPreset(dev([]));
  run.c.radioRead = () => readRadio(dev(ch), profile);
  return { run, d, ch };
}

describe("the radio flies the drone (DS3)", () => {
  test("its AUX arms (past the boot grace), its throttle lifts it; U and F say they are the radio's", () => {
    const { run, d, ch } = droneWithRadio();
    run.fly(5.2);
    expect(d.state()!.mode).toBe("angle");
    ch[4] = 1;
    run.fly(0.3);
    expect(d.state()!.armed).toBe(true);
    expect(run.c.droneSystem("arm")).toBe("On your radio: its arm switch");
    expect(run.c.droneSystem("mode")).toBe("On your radio: its flight mode switch");
    expect(d.state()!.armed).toBe(true);
    // (AUX2 high: Acro)
    ch[5] = 1;
    ch[2] = 0.4;
    run.fly(1);
    expect(d.state()).toMatchObject({ mode: "acro", onGround: false });
    expect(run.c.pilot.throttle).toBeCloseTo(0.7, 6);
    // (AUX1 low: disarmed by the radio)
    ch[4] = -1;
    run.fly(0.3);
    expect(d.state()!.armed).toBe(false);
  });

  test("relaunched with its arm switch left on: not armed again until the switch is off, then on (Betaflight's ARMSWITCH)", () => {
    const { run, d, ch } = droneWithRadio();
    run.fly(5.2);
    ch[4] = 1;
    run.fly(0.3);
    expect(d.state()!.armed).toBe(true);
    run.c.droneRelaunch();
    run.fly(1);
    expect(d.state()!.armed).toBe(false);
    expect(d.state()!.armingDisabled).toContain("ARMSWITCH");
    ch[4] = -1;
    run.fly(0.2);
    ch[4] = 1;
    run.fly(0.3);
    expect(d.state()!.armed).toBe(true);
  });

  test("parked with its arm switch on, taken back: not armed until the switch is cycled", () => {
    const { run, d, ch } = droneWithRadio();
    run.fly(5.2);
    ch[4] = 1;
    run.fly(0.3);
    run.c.s.vessel = "f35";
    run.fly(0.2);
    expect(d.fly()).toBe(null);
    run.fly(1);
    expect(d.state()!.armed).toBe(false);
  });
});

describe("the pad flies the drone (DS3)", () => {
  test("its sticks and its trigger's throttle reach Betaflight's radio; let go, the keys have the throttle again", () => {
    setGroundRelief("earth", () => 702);
    const g = ourGroundPose("earth", 34.905, -117.884, 0);
    const run = flight({ ...g, landed: g.landed }, false, "f35");
    run.c.onJetStart = () => {};
    run.fly(0.2);
    droneApi(run.c).fly();
    run.c.dronePadOut = { roll: 0.5, pitch: 0.25, yaw: -0.5, throttle: 0.6, climb: 0, gimbal: 0, pressed: [] };
    run.fly(0.1);
    const r = run.c.droneRun!.radio;
    expect([r.roll, r.pitch, r.yaw]).toEqual([0.5, 0.25, -0.5]);
    expect(run.c.pilot.throttle).toBeCloseTo(0.6, 9);
    // (released: 0, then the keys' own)
    run.c.dronePadOut = { roll: 0, pitch: 0, yaw: 0, throttle: 0, climb: 0, gimbal: 0, pressed: [] };
    run.fly(0.1);
    expect(run.c.pilot.throttle).toBe(0);
    run.c.pilot.throttle = 0.3;
    run.fly(0.1);
    expect(run.c.pilot.throttle).toBeCloseTo(0.3, 9);
  });
});

describe("the pad's right stick on the drone (DS-S20, 11 Dec 2026)", () => {
  /** an Xbox pad's frame (gamepad.ts PadState): its right stick pushed forward */
  const frame = (ry: number) => ({
    move: [0, 0, 0, 0] as [number, number, number, number],
    look: [0, -ry] as [number, number],
    zoom: 0,
    fast: false,
    actions: [],
    active: true,
    id: "Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)",
    held: Array(17).fill(false),
    axes: [0, 0, 0, ry],
    values: Array(17).fill(0),
  });
  test("its pitch and roll only, never the pilot's look (the chase view turned to the sky, drone-pad); witness — free, it turns the view", () => {
    setGroundRelief("earth", () => 702);
    const g = ourGroundPose("earth", 34.905, -117.884, 0);
    const run = flight({ ...g, landed: g.landed }, false, "f35");
    run.c.onJetStart = () => {};
    run.fly(0.2);
    droneApi(run.c).fly();
    run.fly(0.1);
    const s = run.c.s;
    const look0 = [s.shipLookYaw, s.shipLookPitch];
    run.c.padFrame = frame(-0.8) as never;
    for (let i = 0; i < 30; i++) run.c.update(1 / 60, 0);
    expect(run.c.dronePadOut?.pitch).toBeGreaterThan(0.7);
    expect([s.shipLookYaw, s.shipLookPitch]).toEqual(look0);
    // (the witness: the drone's pad off — its view set free, the pad the camera's — the same stick turns the look)
    s.shipMount = "free";
    for (let i = 0; i < 30; i++) run.c.update(1 / 60, 0);
    expect(run.c.dronePadOut).toBe(null);
    expect([s.shipLookYaw, s.shipLookPitch]).not.toEqual(look0);
  });
});

describe("the radios the page reads (input/radios.ts)", () => {
  const pad = (id: string, axes: number[]) =>
    ({ id, mapping: "", axes, buttons: [] as GamepadButton[], connected: true, index: 0, timestamp: 0 }) as unknown as Gamepad;

  test("the radio plugged in is read by its preset, then by the player's calibration once kept, and by its preset again once forgotten", () => {
    const mem = new Map<string, string>();
    const was = (globalThis as { localStorage?: unknown }).localStorage;
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
      removeItem: (k: string) => void mem.delete(k),
    };
    try {
      const list: Gamepad[] = [];
      const rc = new RadioControls(() => list);
      // (no radio: null; a HOTAS plugged in is not one)
      expect(rc.read()).toBe(null);
      list.push(pad("T.16000M (Vendor: 044f Product: b10a)", [0, 0, 0, 0]));
      expect(rc.find()).toBe(null);
      list.push(pad("EdgeTX RadioMaster TX16S Joystick (Vendor: 1209 Product: 4f54)", [1, 0, -1, 0, 1, -1, -1, 0]));
      expect(rc.find()!.p.calibrated).toBe(false);
      expect(rc.read()!.roll).toBeCloseTo(1, 9);
      expect(rc.read()!.switches.arm).toBe(true);
      // (a calibration with the roll reversed: kept, read, and kept across a new page)
      const p = radioPreset(dev([]));
      const mine = { ...p, calibrated: true, sticks: { ...p.sticks, roll: { ...p.sticks.roll, invert: true } } };
      rc.save(mine);
      expect(rc.read()!.roll).toBeCloseTo(-1, 9);
      expect(new RadioControls(() => list).read()!.roll).toBeCloseTo(-1, 9);
      expect(storedRadios().get("1209:4f54")!.calibrated).toBe(true);
      rc.forget("1209:4f54");
      expect(rc.read()!.roll).toBeCloseTo(1, 9);
      expect(storedRadios().size).toBe(0);
      // (a store spoilt: nothing, no throw)
      mem.set("kerr.radios", "{not json");
      expect(storedRadios().size).toBe(0);
    } finally {
      (globalThis as { localStorage?: unknown }).localStorage = was;
    }
  });
});

describe("the radio in the controllers' screen and on __bh (DS3c)", () => {
  test("its channels as the drone reads them: each function's channel and µs; a switch's range lit when on; a reversed stick said", () => {
    const p = radioPreset(dev([]));
    const rows = radioChannels(dev([1, 0, -1, 0, 1, 0, -1, 0]), p);
    expect(rows.map((r) => [r.fn, r.axis, r.us])).toEqual([
      ["roll", 0, 2000],
      ["pitch", 1, 1500],
      ["throttle", 2, 1000],
      ["yaw", 3, 1500],
      ["arm", 4, 2000],
      ["angle", 5, 1500],
      ["horizon", 5, 1500],
      ["turtle", 6, 1000],
    ]);
    expect(rows.filter((r) => r.on).map((r) => r.fn)).toEqual(["arm", "horizon"]);
    setLang("en");
    expect(channelText(rows[4]!)).toBe("Arm · CH5 · 2000 µs [1700–2100]");
    expect(channelText({ fn: "pitch", axis: 2, us: 1500, invert: true })).toBe("Pitch · CH3 · 1500 µs · reversed");
  });

  test("the wizard says what each step took, in the player's words (French and English)", () => {
    const cal = new RadioCalibration("1209:4f54", "EdgeTX");
    expect(seenText(cal)).toBe("");
    walk(cal, [REST]);
    cal.next();
    setLang("fr");
    expect(seenText(cal)).toBe("8 voies au repos");
    walk(cal, [[-0.98, -0.95, -0.97, -1, -1, -1, 1, 0], [0.97, 0.96, 0.98, 1, -1, -1, 1, 0], REST]);
    cal.next();
    walk(cal, [[-0.98, 0.02, -0.03, 0, -1, -1, 1, 0]]);
    cal.next();
    expect(seenText(cal)).toBe("Gaz : CH1 (inversée)");
    setLang("en");
    expect(seenText(cal)).toBe("Throttle : CH1 (reversed)");
    walk(cal, [[0.97, 0.96, -0.03, 0, -1, -1, 1, 0]]);
    cal.next();
    expect(seenText(cal)).toBe("Roll : CH2");
    walk(cal, [[0.97, 0.02, -0.97, 0, -1, -1, 1, 0]]);
    cal.next();
    walk(cal, [[0.97, 0.02, -0.03, 0.98, -1, -1, 1, 0]]);
    cal.next();
    walk(cal, [[0.97, 0.02, -0.03, 0, 1, -1, 1, 0]]);
    cal.next();
    expect(seenText(cal)).toBe("Arm : CH5 high");
    walk(cal, [
      [0.97, 0.02, -0.03, 0, 1, 0, 1, 0],
      [0.97, 0.02, -0.03, 0, 1, 1, 1, 0],
    ]);
    cal.next();
    expect(seenText(cal)).toBe("Mode : CH6, 3 positions");
    // (skipped: nothing said)
    cal.skip();
    expect(cal.step).toBe("done");
    expect(seenText(cal)).toBe("");
  });

  test("__bh.drone.radio(): none, then the radio plugged in (its preset, read), then calibrated; suspended while its screen is open", () => {
    const list: Gamepad[] = [];
    const rc = new RadioControls(() => list);
    const d = droneApi({} as never, () => {}, rc);
    expect(d.radio()).toBe(null);
    list.push({
      id: "EdgeTX RadioMaster TX16S Joystick (Vendor: 1209 Product: 4f54)",
      mapping: "",
      axes: [0.5, 0, -1, 0, 1, -1, -1, 0],
      buttons: [],
    } as unknown as Gamepad);
    const r = d.radio()!;
    expect(r.calibrated).toBe(false);
    expect(r.model).toBe("1209:4f54");
    expect(r.read.roll).toBeCloseTo(0.5, 9);
    expect(r.read.throttle).toBe(0);
    expect(r.read.switches).toEqual({ arm: true, angle: true, horizon: false, crashflip: false });
    expect(r.channels.find((c) => c.fn === "arm")!.on).toBe(true);
    // (its screen open: the drone reads nothing from it — the radio being set flies nothing —; the state still shown)
    rc.suspended = true;
    expect(rc.read()).toBe(null);
    expect(d.radio()!.channels.length).toBe(8);
    rc.suspended = false;
    expect(rc.read()!.switches.arm).toBe(true);
  });
});

// ---------------------------------------------------------------- the mutation bench's witnesses (scripts/mutate.ts, domain drone, DS3)
describe("the radio's edges (DS3, the mutation bench's witnesses)", () => {
  test("a switch range is [lo, hi): a mode switch exactly at 1700 µs is not Horizon, exactly at 1300 µs is Horizon, not Angle", () => {
    const p = radioPreset(dev([]));
    // (raw ±0.4: 1700 and 1300 µs)
    expect(readRadio(dev([0, 0, -1, 0, -1, 0.4, -1, 0]), p).switches).toMatchObject({ angle: false, horizon: false });
    expect(readRadio(dev([0, 0, -1, 0, -1, -0.4, -1, 0]), p).switches).toMatchObject({ angle: false, horizon: true });
    // (the screen's table says the same at the edges)
    const at = (raw: number, fn: string) => radioChannels(dev([0, 0, -1, 0, -1, raw, -1, 0]), p).find((c) => c.fn === fn)!.on;
    expect(at(0.4, "horizon")).toBe(false);
    expect(at(-0.4, "horizon")).toBe(true);
    expect(at(-0.4, "angle")).toBe(false);
  });

  test("its sticks reach Betaflight's radio: roll, pitch (forward +, the flight's pitch down), yaw", () => {
    const { run, ch } = droneWithRadio();
    ch[0] = 0.5;
    ch[1] = 0.25;
    ch[3] = -0.5;
    run.fly(0.1);
    const r = run.c.droneRun!.radio;
    expect([r.roll, r.pitch, r.yaw]).toEqual([0.5, 0.25, -0.5]);
  });

  test("relaunched on the keys: one U arms it again (the switch put back off by the relaunch, not left on)", () => {
    const { run, d } = droneWithRadio();
    run.c.radioRead = () => null;
    run.fly(5.2);
    run.c.droneSystem("arm");
    run.fly(0.3);
    expect(d.state()!.armed).toBe(true);
    run.c.droneRelaunch();
    run.fly(0.3);
    expect(d.state()!.armed).toBe(false);
    run.c.droneSystem("arm");
    run.fly(0.3);
    expect(d.state()!.armed).toBe(true);
  });
});

describe("the wizard's edges (DS3, the mutation bench's witnesses)", () => {
  /** rest, sweep of the first four channels */
  function started(rest: number[]) {
    const cal = new RadioCalibration("m", "n");
    walk(cal, [rest]);
    cal.next();
    const lo = rest.map((v, i) => (i < 4 ? -0.97 : v));
    const hi = rest.map((v, i) => (i < 4 ? 0.97 : v));
    walk(cal, [lo, hi, rest]);
    expect(cal.next()).toBe(true);
    setLang("en");
    expect(seenText(cal)).toBe("the ends learnt");
    return cal;
  }

  test("a four-channel radio (no switch) goes on from its rest; its profile only once done", () => {
    const cal = new RadioCalibration("m", "n");
    walk(cal, [[0.97, 0, 0, 0]]);
    expect(cal.canNext()).toBe(true);
    expect(cal.profile()).toBe(null);
  });

  test("the throttle held up while rolling: the roll still its own channel (a stick's channel taken once learnt)", () => {
    const rest = [-0.97, 0, 0, 0, -1, -1, -1, 0];
    const cal = started(rest);
    walk(cal, [[0.97, 0, 0, 0, -1, -1, -1, 0]]);
    cal.next();
    // (rolled right with the throttle still full: CH2, not CH1)
    walk(cal, [[0.97, 0.9, 0, 0, -1, -1, -1, 0]]);
    cal.next();
    expect(cal.why).toBe("roll: CH2");
  });

  test("the mode step: nothing moved yet waits without failing; a mode switch on CH1 is learnt (its channel kept, its positions)", () => {
    // (sticks on CH2–CH5, the arm switch on CH6, the mode switch on CH1)
    const rest = [-1, 0, 0, -0.97, 0, -1, -1, 0];
    const cal = new RadioCalibration("m", "n");
    walk(cal, [rest]);
    cal.next();
    walk(cal, [[-1, -0.97, -0.97, -0.97, -0.97, -1, -1, 0], [-1, 0.97, 0.97, 0.97, 0.97, -1, -1, 0], rest]);
    cal.next();
    for (const f of [
      [-1, 0, 0, 0.97, 0, -1, -1, 0],
      [-1, 0.97, 0, -0.97, 0, -1, -1, 0],
      [-1, 0, 0.97, -0.97, 0, -1, -1, 0],
      [-1, 0, 0, -0.97, 0.97, -1, -1, 0],
      [-1, 0, 0, -0.97, 0, 1, -1, 0],
    ]) {
      walk(cal, [f]);
      expect(cal.next()).toBe(true);
    }
    expect(cal.step).toBe("mode");
    expect(() => walk(cal, [[-1, 0, 0, -0.97, 0, 1, -1, 0]])).not.toThrow();
    expect(cal.canNext()).toBe(false);
    walk(cal, [
      [0, 0, 0, -0.97, 0, 1, -1, 0],
      [1, 0, 0, -0.97, 0, 1, -1, 0],
    ]);
    expect(cal.next()).toBe(true);
    expect(cal.why).toBe("mode: AUX CH1, 3 positions");
  });
});
