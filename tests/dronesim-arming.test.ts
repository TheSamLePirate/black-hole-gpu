// The flown drone's arming and modes against Betaflight's own fc/core.c, fc/rc_controls.c and fc/rc_modes.c (PLAN-DRONE-SIM-AAA
// DS1, DS-S2). The reference: those files through the firmware's arming_prevention unit-test harness, outside this repository
// (kerr_arming_vectors_unittest.cc: USE_DSHOT, USE_LAUNCH_CONTROL, USE_ACRO_TRAINER on; processRx, processRxModes,
// updateArmingStatus each RX frame, as tasks.c runs them). Six scenarios of 9 000 frames at 250 Hz with time jumps: a pilot
// flipping the six switches (arm, angle, horizon, crash flip, launch control, acro trainer), moving the throttle, tipping the
// quad, losing the link; airmode off in one, the crash flip's auto-rearm in another, launch control's trigger reset on the
// even ones. The same generator runs here; every output is compared at every frame where the firmware's changed, and the
// frames between are held equal.
import { describe, expect, test } from "bun:test";
import { ARMING_DISABLED, Arming, defaultArmingConfig, noSwitches, type Switches } from "../src/drone/fc/arming";
import { defaultPidProfile, PidController } from "../src/drone/fc/pid";
import v from "./fixtures/dronesim/betaflight-arming-vectors.json";

const F = Math.fround;
const rcUsToNorm = (us: number) => F(F(F(us - 1500) * 2) / 1000);

/** The harness's generator: lcg = lcg·1664525 + 1013904223 (uint32), the draw lcg >> 8. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s >>> 8;
  };
}

const KEYS: (keyof Switches)[] = ["arm", "angle", "horizon", "crashflip", "launchControl", "acroTrainer"];
const THR_US = [1000, 1000, 1040, 1060, 1200, 1350, 1500, 2000];

function outputs(a: Arming, stab: { resets: number; inits: number }): number[] {
  return [
    a.armed ? 1 : 0,
    a.flags,
    a.throttleRaised ? 1 : 0,
    (a.angleMode ? 1 : 0) | (a.horizonMode ? 2 : 0),
    (a.crashFlip ? 1 : 0) | (a.launchControlActive ? 2 : 0),
    a.stabilisation ? 1 : 0,
    a.itermReset ? 1 : 0,
    stab.resets,
    a.acroTrainer ? 1 : 0,
    stab.inits,
  ];
}

describe("Betaflight's arming and modes, frame by frame", () => {
  for (const sc of v.scenarios) {
    test(`scenario ${sc.k} (airmode ${sc.airmode}, trigger reset ${sc.allowReset}, auto-rearm ${sc.autoRearm})`, () => {
      const cfg = {
        ...defaultArmingConfig(),
        airmode: sc.airmode === 1,
        launchControlAllowTriggerReset: sc.allowReset === 1,
        crashflipAutoRearm: sc.autoRearm === 1,
        rxLossBlocks: false,
      };
      const arming = new Arming(cfg);
      // a PID whose calls are counted: the launch's iTerm reset, the acro trainer's init
      const pid = new PidController(defaultPidProfile(), 500);
      const count = { resets: 0, inits: 0 };
      pid.resetIterm = () => {
        count.resets++;
      };
      pid.resetAcroTrainer = () => {
        count.inits++;
      };
      const next = rng(12345 + 7919 * sc.k);
      const sw = noSwitches();
      let thr = 1000;
      let upright = true;
      let rx = true;
      let t = 0;
      let ci = 0;
      let expected: number[] = [];
      let compared = 0;
      for (let fr = 0; fr < sc.frames; fr++) {
        const r = next() % 1000;
        if (r < 30) {
          // (scenario 5 flips only the arm and launch-control switches: launch control armed and triggered)
          const k = sc.k === 5 ? KEYS[next() % 2 ? 0 : 4]! : KEYS[next() % 6]!;
          sw[k] = !sw[k];
        } else if (r < 60) thr = THR_US[next() % 8]!;
        else if (r < 70) upright = !upright;
        else if (r < 74 && sc.k !== 2) rx = !rx;
        if (fr < 50) rx = fr >= 10;
        let dt = 4000;
        if (next() % 100 === 0) dt = 4000 + (next() % 50) * 1000;
        t += dt;
        arming.onRx({ timeUs: t, receiving: rx, throttle: rcUsToNorm(thr), switches: { ...sw }, cosTilt: upright ? 1 : 0 }, pid);
        const ch = sc.changes[ci];
        if (ch && ch[0] === fr) {
          expected = ch.slice(1);
          ci++;
        }
        const got = outputs(arming, count);
        if (got.join() !== expected.join()) {
          throw new Error(
            `scenario ${sc.k} frame ${fr} (t ${t} thr ${thr} sw ${KEYS.filter((k) => sw[k]).join("+")} upright ${upright} rx ${rx}): ` +
              `firmware ${expected.join()} ours ${got.join()}`,
          );
        }
        compared++;
      }
      expect(ci).toBe(sc.changes.length);
      expect(compared).toBe(sc.frames);
      // the generator is the harness's: its last inputs agree
      expect([t, thr, ...KEYS.map((k) => (sw[k] ? 1 : 0)), upright ? 1 : 0, rx ? 1 : 0]).toEqual(sc.last);
    });
  }

  test("the scenarios cover what they claim: arming, each flag, the modes, the crash flip, launch control", () => {
    const seen = { arms: 0, flags: 0, angle: false, horizon: false, crash: false, launch: false, resets: 0, acro: false };
    for (const sc of v.scenarios) {
      let prevArmed = 0;
      for (const c of sc.changes) {
        if (c[1] === 1 && prevArmed === 0) seen.arms++;
        prevArmed = c[1]!;
        seen.flags |= c[2]!;
        if (c[4]! & 1) seen.angle = true;
        if (c[4]! & 2) seen.horizon = true;
        if (c[5]! & 1) seen.crash = true;
        if (c[5]! & 2) seen.launch = true;
        seen.resets = Math.max(seen.resets, c[8]!);
        if (c[9] === 1) seen.acro = true;
      }
    }
    expect(seen.arms).toBeGreaterThan(10);
    for (const k of ["NOT_DISARMED", "THROTTLE", "ANGLE", "BOOT_GRACE_TIME", "CRASHFLIP", "ARM_SWITCH"] as const)
      expect(seen.flags & ARMING_DISABLED[k]).toBe(ARMING_DISABLED[k]);
    expect(seen).toMatchObject({ angle: true, horizon: true, crash: true, launch: true, acro: true });
    expect(seen.resets).toBeGreaterThan(0);
  });
});

describe("the RXLOSS block (failsafe.c)", () => {
  test("no arming before the link has been up for the recovery period, nor while it is lost", () => {
    const a = new Arming();
    const sw = noSwitches();
    const low = rcUsToNorm(1000);
    let t = 0;
    const frame = (receiving: boolean) => {
      t += 4000;
      a.onRx({ timeUs: t, receiving, throttle: low, switches: { ...sw }, cosTilt: 1 }, null);
    };
    for (let i = 0; i < 1400; i++) frame(i >= 10); // past the boot grace (5.6 s)
    expect(a.reasons()).toEqual([]);
    for (let i = 0; i < 10; i++) frame(false);
    expect(a.reasons()).toEqual(["RX_FAILSAFE"]);
    // back: blocked for 0.5 s of valid frames, then free
    for (let i = 0; i < 120; i++) frame(true);
    expect(a.reasons()).toEqual(["RX_FAILSAFE"]);
    for (let i = 0; i < 10; i++) frame(true);
    expect(a.reasons()).toEqual([]);
    // the switch arms on the next frame (the arm switch is read before the frame's modes are updated)
    sw.arm = true;
    frame(true);
    expect(a.armed).toBe(false);
    frame(true);
    expect(a.armed).toBe(true);
  });
});
