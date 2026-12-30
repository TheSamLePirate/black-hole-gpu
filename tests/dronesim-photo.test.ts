// PLAN-DRONE-SIM-AAA DS7: the photo drone's pilot (drone/photo.ts) flying the game's physics and its Betaflight controller in
// Angle, held to the laws measured on the owner's 720 g camera drone over 104 flights (docs/analyse-drone-sim/
// CONSTANTES-PHOTO-2026-12-11.md §3: J4 limits, J17–J22 the sticks' curves, the braking and the acceleration — aggregates of
// private logs, only the numbers here). Each band below is that measure's range widened by the logs' own spread; its gap to the
// game is printed (the « écarts chiffrés » of the plan). Also: the sticks' curves, the modes, the height held, the place held
// against the wind and ATTI's drift with it, the 250 g's sheets (C0-12–C0-14), the photo controller's own settings.
import { describe, expect, test } from "bun:test";
import { DroneSim, idleRadio, type Radio } from "../src/drone/fc/controller";
import {
  headingError,
  PHOTO_ANGLE_LIMIT,
  PHOTO_LAWS,
  PHOTO_LOOPTIME_US,
  PHOTO_MODES,
  PHOTO_NAV_HZ,
  type PhotoLaws,
  type PhotoMode,
  PhotoPilot,
  photoFcConfig,
  stepToward,
  stickCurve,
} from "../src/drone/photo";
import { edgewiseInflow } from "../src/drone/prop";
import { PHOTO_250, PHOTO_720 } from "../src/drone/presets";
import type { Airframe } from "../src/drone/airframe";

const DEG = Math.PI / 180;

/** A photo drone in the air (no ground: armed on a « ground » flag, then let go), its pilot at PHOTO_NAV_HZ. */
function photoSim(
  af: Airframe,
  mode: PhotoMode = "normal",
  wind: [number, number] = [0, 0],
  headingDeg = 90,
  laws: PhotoLaws = PHOTO_LAWS[af.id]!,
) {
  // (its nose's heading clockwise from north: 90 east, as its model is set; 0 north)
  const yaw = ((90 - headingDeg) * Math.PI) / 180;
  const q0 = [Math.cos(yaw / 2), 0, 0, Math.sin(yaw / 2)];
  const sim = new DroneSim(af, photoFcConfig(), undefined, false, 3);
  const P = new PhotoPilot(laws, 11);
  P.mode = mode;
  const sticks: Radio = idleRadio();
  sticks.throttle = 0;
  const out: Radio = idleRadio();
  const s = sim.state;
  const navN = Math.round(1 / PHOTO_NAV_HZ / sim.dt);
  const sense = { onGround: true, agl: 50 as number | null };
  let k = 0;
  const fly = (sec: number, each?: (t: number) => void) => {
    const n = Math.round(sec / sim.dt);
    for (let i = 0; i < n; i++) {
      if (k++ % navN === 0) {
        P.update(navN * sim.dt, s, sense, sticks, out);
        out.switches.arm = sticks.switches.arm;
        each?.((i * sim.dt) as number);
      }
      sim.step(out);
    }
  };
  // (booted held still — Betaflight's 5 s grace —, armed as on the ground, then flying)
  for (let t = 0; t < 5.6; t += 0.01) {
    fly(0.01);
    s.v.fill(0);
    s.p.fill(0);
    s.w.fill(0);
    s.q.set(q0);
  }
  sticks.switches.arm = true;
  fly(0.3);
  sense.onGround = false;
  sim.env.wind[0] = wind[0];
  sim.env.wind[1] = wind[1];
  fly(3);
  const hs = () => Math.hypot(s.v[0]!, s.v[1]!);
  const tilt = () => Math.acos(Math.min(1, 1 - 2 * (s.q[1]! ** 2 + s.q[2]! ** 2))) / DEG;
  return { sim, P, s, sticks, out, fly, hs, tilt, sense };
}

/** full stick forward from a hover: the speed at 1 s, the times to 63 % and 90 % of the final, the final, the peak tilt */
function accelerate(af: Airframe, mode: PhotoMode, seconds = 12) {
  const d = photoSim(af, mode);
  d.sticks.pitch = 1;
  const vs: number[] = [];
  let peak = 0;
  d.fly(seconds, () => {
    vs.push(d.hs());
    peak = Math.max(peak, d.tilt());
  });
  const dt = 1 / PHOTO_NAV_HZ;
  const vf = vs[vs.length - 1]!;
  const at = (share: number) => vs.findIndex((v) => v > share * vf) * dt;
  return { v1: vs[Math.round(1 / dt)]!, t63: at(0.63), t90: at(0.9), vf, peak, d };
}

/** full stick for `pushS` then let go: the speed at release, the stop's time (< 0.3 m/s) and distance, its peak deceleration
 *  and tilt (J20's filter) */
function brake(af: Airframe, mode: PhotoMode, pushS: number) {
  const d = photoSim(af, mode);
  d.sticks.pitch = 1;
  d.fly(pushS);
  d.sticks.pitch = 0;
  const v0 = d.hs();
  let dist = 0;
  let tStop = Number.NaN;
  let peakDec = 0;
  let peakTilt = 0;
  let last = v0;
  const dt = 1 / PHOTO_NAV_HZ;
  let t = 0;
  d.fly(6, () => {
    const h = d.hs();
    if (Number.isNaN(tStop)) {
      dist += h * dt;
      peakDec = Math.max(peakDec, (last - h) / dt);
      peakTilt = Math.max(peakTilt, d.tilt());
      if (h < 0.3) tStop = t;
    }
    last = h;
    t += dt;
  });
  return { v0, tStop, dist, peakDec, peakTilt };
}

const gap = (what: string, game: number, real: string) => console.log(`  ${what}: game ${game.toFixed(2)} — flights ${real}`);

test("a speed already the one asked, no time gone by: left as it is, never NaN", () => {
  const v = Float64Array.from([3, -2]);
  stepToward(v, 3, -2, 0);
  expect([...v]).toEqual([3, -2]);
});

describe("the 720 g against its owner's flights (J4, J17–J22)", () => {
  test("normal, full stick from a hover: 3.3–3.8 m/s at 1 s, 63 % at 2.3–2.8 s, 90 % at 4.1–6.1 s, 14.7–15.0 m/s, 30° (J21, J22)", () => {
    const a = accelerate(PHOTO_720, "normal");
    gap("speed at 1 s", a.v1, "3.3–3.8 m/s");
    gap("t63", a.t63, "2.3–2.8 s");
    gap("t90", a.t90, "4.1–6.1 s");
    gap("final", a.vf, "14.7–15.0 m/s");
    gap("peak tilt", a.peak, "30–31°");
    expect(a.v1).toBeGreaterThan(3.0);
    expect(a.v1).toBeLessThan(4.2);
    expect(a.t63).toBeGreaterThan(2.0);
    expect(a.t63).toBeLessThan(3.1);
    expect(a.t90).toBeGreaterThan(3.6);
    expect(a.t90).toBeLessThan(6.5);
    expect(a.vf).toBeGreaterThan(14.3);
    expect(a.vf).toBeLessThan(15.4);
    expect(a.peak).toBeGreaterThan(28);
    expect(a.peak).toBeLessThan(31);
    // (forward: along its nose — east, its heading at rest)
    expect(a.d.s.v[0]!).toBeGreaterThan(14);
  }, 60_000);
  test("normal, let go from ~9 m/s: stopped in 1.8–2.3 s over 9–13 m, 7.1–7.3 m/s² at most, 31° (J20)", () => {
    const b = brake(PHOTO_720, "normal", 2.35);
    gap("released at", b.v0, "8.9 m/s (median)");
    gap("stop time", b.tStop, "1.8–2.3 s");
    gap("stop distance", b.dist, "9–13 m");
    gap("peak deceleration", b.peakDec, "7.1–7.3 m/s²");
    gap("peak tilt", b.peakTilt, "31°");
    expect(b.v0).toBeGreaterThan(8);
    expect(b.v0).toBeLessThan(10.5);
    expect(b.tStop).toBeGreaterThan(1.4);
    expect(b.tStop).toBeLessThan(2.9);
    expect(b.dist).toBeGreaterThan(6);
    expect(b.dist).toBeLessThan(15);
    expect(b.peakDec).toBeGreaterThan(5.5);
    expect(b.peakDec).toBeLessThan(9.5);
    expect(b.peakTilt).toBeLessThan(31);
  }, 60_000);
  test("sport: 18.1–18.5 m/s at 36° at most (J4, J17); let go from ~16 m/s: 2.5 s, 23 m, 8.6 m/s² (J20)", () => {
    const a = accelerate(PHOTO_720, "sport", 14);
    gap("sport final", a.vf, "18.1–18.5 m/s");
    gap("sport peak tilt", a.peak, "36–37.5°");
    expect(a.vf).toBeGreaterThan(17.5);
    expect(a.vf).toBeLessThan(19.3);
    expect(a.peak).toBeLessThan(37);
    const b = brake(PHOTO_720, "sport", 3.9);
    gap("sport released at", b.v0, "15.9 m/s (median)");
    gap("sport stop time", b.tStop, "2.5 s");
    gap("sport stop distance", b.dist, "23 m");
    gap("sport peak deceleration", b.peakDec, "8.6 m/s²");
    expect(b.v0).toBeGreaterThan(14.5);
    expect(b.tStop).toBeGreaterThan(1.8);
    expect(b.tStop).toBeLessThan(3.6);
    expect(b.dist).toBeGreaterThan(16);
    expect(b.dist).toBeLessThan(32);
    expect(b.peakDec).toBeGreaterThan(6.5);
    expect(b.peakDec).toBeLessThan(11.5);
  }, 120_000);
  test("climb, descent, turn, sideways at full stick, each mode (J4, J17–J19): 3/6/10 m/s, 25/60/100 °/s, 9.4 m/s sideways", () => {
    const rows: [PhotoMode, number, number, number][] = [
      ["slow", 3, 3, 25],
      ["normal", 6, 6, 60],
      ["sport", 10, 10, 100],
    ];
    for (const [mode, up, down, yaw] of rows) {
      const d = photoSim(PHOTO_720, mode);
      d.sticks.throttle = 1;
      d.fly(5);
      const climb = d.s.v[2]!;
      d.sticks.throttle = -1;
      d.fly(6);
      const descent = -d.s.v[2]!;
      d.sticks.throttle = 0;
      d.fly(3);
      d.sticks.yaw = 1;
      d.fly(2);
      const turn = -d.s.w[2]! / DEG;
      gap(`${mode} climb`, climb, `${up} m/s`);
      gap(`${mode} descent`, descent, `${down} m/s`);
      gap(`${mode} turn`, turn, `${yaw} °/s`);
      expect(Math.abs(climb - up)).toBeLessThan(0.1 * up + 0.2);
      expect(Math.abs(descent - down)).toBeLessThan(0.12 * down + 0.3);
      // (yaw right: clockwise seen from above — ω along −z)
      expect(Math.abs(turn - yaw)).toBeLessThan(0.05 * yaw);
    }
    const d = photoSim(PHOTO_720, "normal");
    d.sticks.roll = 1;
    d.fly(10);
    gap("sideways", d.hs(), "9.4 m/s");
    expect(Math.abs(d.hs() - 9.4)).toBeLessThan(0.6);
    // (to its right: south when it faces east)
    expect(d.s.v[1]!).toBeLessThan(-9);
  }, 120_000);
  test("the sticks' curves: half forward ~4.2 m/s, 0.8 ~10.4 m/s (J17); half throttle ~1.3 m/s (J18) — within the logs' spread", () => {
    const L = PHOTO_LAWS["photo-720"]!;
    const v = (s: number) => stickCurve(s, L.deadband, L.speedPow) * L.limits.normal.speed;
    expect(v(0.5)).toBeCloseTo(4.2, 0);
    expect(Math.abs(v(0.8) - 10.4)).toBeLessThan(0.8);
    expect(Math.abs(stickCurve(0.5, L.thrDeadband, L.thrPow) * 6 - 1.35)).toBeLessThan(0.25);
    expect(stickCurve(0.04, L.deadband, L.speedPow)).toBe(0);
    expect(stickCurve(-1, L.deadband, L.speedPow)).toBe(-1);
    expect(stickCurve(Number.NaN, L.deadband, L.speedPow)).toBe(0);
  });
});

describe("its place and height held; ATTI", () => {
  test("let go, it holds its place within its sensors' wander (±0.5 m GNSS, 95 %) and its height", () => {
    const d = photoSim(PHOTO_720);
    d.fly(3);
    const p0 = [d.s.p[0]!, d.s.p[1]!, d.s.p[2]!];
    let far = 0;
    let dh = 0;
    d.fly(30, () => {
      far = Math.max(far, Math.hypot(d.s.p[0]! - p0[0]!, d.s.p[1]! - p0[1]!));
      dh = Math.max(dh, Math.abs(d.s.p[2]! - p0[2]!));
    });
    gap("hold wander (30 s)", far, "±0.5 m (95 %)");
    expect(far).toBeLessThan(1.2);
    expect(far).toBeGreaterThan(0.02);
    expect(dh).toBeLessThan(0.6);
  }, 60_000);
  test("in a 6 m/s wind: position mode holds its place; ATTI drifts with it — the same drone, the same wind", () => {
    const pos = photoSim(PHOTO_720, "normal", [6, 0]);
    pos.fly(4);
    const p0 = pos.s.p[0]!;
    pos.fly(10);
    const held = Math.abs(pos.s.p[0]! - p0);
    const atti = photoSim(PHOTO_720, "atti", [6, 0]);
    atti.fly(4);
    const a0 = atti.s.p[0]!;
    atti.fly(10);
    const drift = atti.s.p[0]! - a0;
    gap("held in 6 m/s wind (10 s)", held, "its place");
    gap("ATTI's drift in 6 m/s wind (10 s)", drift, "with the wind");
    expect(held).toBeLessThan(1.5);
    expect(drift).toBeGreaterThan(20);
    // (held where it was, not downwind of it: its speed loop's integral takes the wind's push — its mean offset over 3 s)
    let sum = 0;
    let n = 0;
    pos.fly(3, () => {
      sum += pos.s.p[0]! - p0;
      n++;
    });
    gap("mean offset downwind (3 s)", sum / n, "0");
    expect(Math.abs(sum / n)).toBeLessThan(0.45);
    // (ATTI still holds its height)
    expect(Math.abs(atti.s.v[2]!)).toBeLessThan(0.5);
  }, 60_000);
  test("ATTI: a stick asks a tilt (normal's 30° at full), not a speed — it keeps speeding up", () => {
    const d = photoSim(PHOTO_720, "atti");
    d.sticks.pitch = 0.5;
    d.fly(3);
    const t = d.tilt();
    const v3 = d.hs();
    d.fly(3);
    expect(Math.abs(t - 15)).toBeLessThan(2.5);
    expect(d.hs()).toBeGreaterThan(v3);
  }, 60_000);
  test("release (⌫): its place, height and loops let go — the mode kept; the next update holds again where it is", () => {
    const d = photoSim(PHOTO_720, "sport");
    d.fly(2);
    expect(d.P.hold).not.toBe(null);
    expect(d.P.holdPsi).not.toBe(null);
    d.P.release();
    expect([d.P.hold, d.P.holdH, d.P.holdPsi, [...d.P.integ], [...d.P.acc]]).toEqual([null, null, null, [0, 0], [0, 0]]);
    expect(d.P.mode).toBe("sport");
    d.fly(1);
    expect(d.P.hold).not.toBe(null);
    expect(d.P.holdPsi).not.toBe(null);
  }, 60_000);
  test("on the ground, nothing asked up: its motors at idle (throttle −1), no tilt asked", () => {
    const d = photoSim(PHOTO_720);
    d.sense.onGround = true;
    d.sticks.pitch = 1;
    d.fly(0.2);
    expect(d.out.throttle).toBe(-1);
    expect(d.out.pitch).toBe(0);
    d.sticks.throttle = 1;
    d.fly(0.05);
    expect(d.out.throttle).toBeGreaterThan(-1);
  }, 60_000);
});

describe("its laws in every heading, its holds' bounds (the mutation bench's witnesses)", () => {
  test("facing north: forward goes north at 15 m/s within its 30°; the stick right goes east", () => {
    const d = photoSim(PHOTO_720, "normal", [0, 0], 0);
    d.sticks.pitch = 1;
    let peak = 0;
    d.fly(10, () => {
      peak = Math.max(peak, d.tilt());
    });
    gap("north, forward", d.s.v[1]!, "15 m/s north");
    expect(d.s.v[1]!).toBeGreaterThan(14.3);
    expect(Math.abs(d.s.v[0]!)).toBeLessThan(0.5);
    expect(peak).toBeLessThan(31);
    d.sticks.pitch = 0;
    d.fly(5);
    d.sticks.roll = 1;
    d.fly(8);
    expect(d.s.v[0]!).toBeGreaterThan(9);
    expect(Math.abs(d.s.v[1]!)).toBeLessThan(0.5);
  }, 60_000);
  test("climbed, let go: the new height held (not the one before the climb)", () => {
    const d = photoSim(PHOTO_720);
    const h0 = d.s.p[2]!;
    d.sticks.throttle = 1;
    d.fly(3);
    d.sticks.throttle = 0;
    d.fly(1.5);
    const h1 = d.s.p[2]!;
    d.fly(4);
    expect(h1 - h0).toBeGreaterThan(10);
    expect(Math.abs(d.s.p[2]! - h1)).toBeLessThan(0.4);
  }, 60_000);
  test("pushed 2 m down while holding: back to its height; pushed 10 m aside: back, at its hold's 2 m/s at most", () => {
    const d = photoSim(PHOTO_720);
    d.fly(2);
    const h = d.P.holdH!;
    d.s.p[2] = d.s.p[2]! - 2;
    d.fly(6);
    expect(Math.abs(d.s.p[2]! - h)).toBeLessThan(0.3);
    const x0 = d.P.hold![0];
    d.s.p[0] = d.s.p[0]! + 10;
    let top = 0;
    d.fly(12, () => {
      top = Math.max(top, d.hs());
    });
    gap("the hold's return speed", top, "≤ 2 m/s");
    expect(top).toBeLessThan(2.3);
    expect(Math.abs(d.s.p[0]! - x0)).toBeLessThan(1);
    // (pushed 10 m north: the same bound on its north return — each axis of the hold's speed scaled, not one)
    const y0 = d.P.hold![1];
    d.s.p[1] = d.s.p[1]! + 10;
    top = 0;
    d.fly(12, () => {
      top = Math.max(top, d.hs());
    });
    expect(top).toBeLessThan(2.3);
    expect(Math.abs(d.s.p[1]! - y0)).toBeLessThan(1);
  }, 60_000);
  test("its speed loop's integral grows only off the ground and near the speed asked, on each axis", () => {
    const d = photoSim(PHOTO_720);
    const L = PHOTO_LAWS["photo-720"]!;
    const v = L.limits.normal.speed;
    const once = (pitch: number, roll: number, onGround: boolean) => {
      d.s.v.fill(0);
      const before = [...d.P.integ];
      d.sticks.pitch = pitch;
      d.sticks.roll = roll;
      d.P.update(0.01, d.s, { onGround, agl: onGround ? 0 : 50 }, d.sticks, d.out);
      return [d.P.integ[0]! - before[0]!, d.P.integ[1]! - before[1]!];
    };
    // (a small ask, ~1 m/s forward and right — unsaturated, within the band: both axes integrate, the way of the error)
    const small = 0.243;
    expect(stickCurve(small, L.deadband, L.speedPow) * v).toBeGreaterThan(0.6);
    expect(stickCurve(small, L.deadband, L.speedPow) * v).toBeLessThan(1.2);
    const [gx, gy] = once(small, small, false);
    // (heading east: forward east (+x), right south (−y))
    expect(gx).toBeGreaterThan(0.003);
    expect(gy).toBeLessThan(-0.002);
    // (the same ask on the ground: nothing integrated)
    expect(once(small, small, true)).toEqual([0, 0]);
    // (~2.2 m/s asked from still: unsaturated but past the band — nothing integrated)
    const far = 0.357;
    expect(stickCurve(far, L.deadband, L.speedPow) * v).toBeGreaterThan(1.7);
    expect(once(far, 0, false)).toEqual([0, 0]);
  }, 60_000);
  test("ATTI: the roll stick tilts it; no hold, no speed loop kept; back to normal, it holds where it is then", () => {
    // (held first in the wind — a place, an integral, a tilt into it —, then ATTI: all three let go)
    const d = photoSim(PHOTO_720, "normal", [4, 0]);
    d.fly(8);
    expect(d.P.hold).not.toBeNull();
    expect(Math.abs(d.P.integ[0]!)).toBeGreaterThan(0.05);
    expect(Math.abs(d.P.acc[0]!)).toBeGreaterThan(0.05);
    d.P.mode = "atti";
    d.sticks.roll = 0.5;
    d.fly(1.5);
    // (half a stick past its deadband: 30° × (0.5 − 0.05)/0.95)
    expect(d.out.roll * PHOTO_ANGLE_LIMIT).toBeCloseTo(30 * stickCurve(0.5, 0.05, 1), 9);
    d.sticks.roll = 0;
    d.fly(6);
    expect([d.P.hold, [...d.P.integ], [...d.P.acc]]).toEqual([null, [0, 0], [0, 0]]);
    d.sim.env.wind[0] = 0;
    d.P.mode = "normal";
    d.fly(6);
    const here = d.s.p[0]!;
    d.fly(4);
    expect(Math.abs(d.s.p[0]! - here)).toBeLessThan(1);
  }, 60_000);
  test("the link passed through (Betaflight's failsafe on a lost link); its throttle not over-raised past 60° of tilt", () => {
    const d = photoSim(PHOTO_720);
    d.sticks.link = false;
    d.fly(0.05);
    expect(d.out.link).toBe(false);
    d.sticks.link = true;
    // (tilted 80°: the throttle split by cos 80° would be 5.8× the hover's; held at its 0.5 floor, twice)
    const P = new PhotoPilot(PHOTO_LAWS["photo-720"]!);
    const s = new DroneSim(PHOTO_720, photoFcConfig(), undefined, false, 3).state;
    const a = (80 * Math.PI) / 180;
    s.q.set([Math.cos(a / 2), Math.sin(a / 2), 0, 0]);
    const sticks = idleRadio();
    sticks.throttle = 0;
    const out = idleRadio();
    P.update(0.01, s, { onGround: false, agl: 30 }, sticks, out);
    expect(out.throttle).toBeLessThan(0.85);
    expect(out.throttle).toBeGreaterThan(0.5);
    // (tilted 30°: its hover throttle over cos 30° — not the floor's 0.5 — : (2 · 0.43/0.866) − 1 ≈ 0)
    const P2 = new PhotoPilot(PHOTO_LAWS["photo-720"]!);
    const b = (30 * Math.PI) / 180;
    s.q.set([Math.cos(b / 2), Math.sin(b / 2), 0, 0]);
    P2.update(0.01, s, { onGround: false, agl: 30 }, sticks, out);
    expect(Math.abs(out.throttle - (2 * P2.hover) / Math.cos(b) + 1)).toBeLessThan(0.02);
  }, 60_000);
});

describe("the 250 g against its sheets (C0-12–C0-14)", () => {
  test("normal 12 m/s at 30°, sport 16 m/s at 35°, 5 m/s up and down", () => {
    const n = accelerate(PHOTO_250, "normal", 10);
    const s = accelerate(PHOTO_250, "sport", 12);
    gap("250 g normal", n.vf, "12 m/s");
    gap("250 g sport", s.vf, "16 m/s");
    expect(Math.abs(n.vf - 12)).toBeLessThan(0.6);
    expect(n.peak).toBeLessThan(31);
    expect(Math.abs(s.vf - 16)).toBeLessThan(0.8);
    expect(s.peak).toBeLessThan(36);
    const d = photoSim(PHOTO_250, "normal");
    d.sticks.throttle = 1;
    d.fly(4);
    expect(Math.abs(d.s.v[2]! - 5)).toBeLessThan(0.5);
  }, 120_000);
});

describe("its controller and its physics", () => {
  test("its controller: 4 kHz, Angle limited to 45°, yaw linear to 150 °/s — a 1 stick asks the limit", () => {
    const c = photoFcConfig();
    expect(c.looptimeUs).toBe(PHOTO_LOOPTIME_US);
    expect(c.pid.angleLimit).toBe(PHOTO_ANGLE_LIMIT);
    expect(c.rates.axes[2]).toEqual({ rcRate: 15, rate: 15, expo: 0 });
    // (the throttle curve Betaflight's: thr_mid 50 % — a percentage, the mistake once made here)
    expect(c.rates.thrMid).toBe(50);
  });
  test("Glauert's edgewise inflow: none edgewise, unchanged; far edgewise, the hover's induced speed given back; never NaN", () => {
    expect(edgewiseInflow(3, 0, 4)).toBe(3);
    expect(edgewiseInflow(3, 5, 0)).toBe(3);
    // (v_i = v_h²/√(V_e² + v_i²): at V_e = v_h, v_i = v_h·√((√5 − 1)/2))
    expect(edgewiseInflow(0, 4, 4)).toBeCloseTo(-(4 - 4 * Math.sqrt((Math.sqrt(5) - 1) / 2)), 9);
    expect(edgewiseInflow(2, 400, 4)).toBeCloseTo(2 - 4 + (4 * 4) / 400, 3);
    expect(Number.isNaN(edgewiseInflow(1, Number.NaN, 4))).toBe(false);
  });
});

// The heading through a travelling (13 Dec 2026 — Sam: « 720 g, Sport, 100 % à droite 3 s : 11° de cap, une deuxième fois 5° »;
// e2e drone-photo-yaw: 7.6° then 13.7° in Sport at a heading of 248°, the yaw asked nought on every frame). Two causes, two
// invariants: the speed loop's acceleration ramped on east and north apart (its direction turned with the heading, the drone
// pitched −6…+9° under a sideways stick, and that pitch, rolled 36°, turned its nose); the heading itself not held (a yaw rate held
// at nought lets the heading go whenever the frame pitches while rolled). Each has its positive and negative witness.
const headingOf = (s: { q: Float64Array }) => {
  const q = s.q;
  return Math.atan2(2 * (q[1]! * q[2]! + q[0]! * q[3]!), 1 - 2 * (q[2]! ** 2 + q[3]! ** 2));
};
/** two sideways travellings (right `pushS` s, left `pushS` s), then let go `restS` s: the heading's largest and last gaps [°] */
function travelling(d: ReturnType<typeof photoSim>, pushS = 3, restS = 3) {
  const h0 = headingOf(d.s);
  let max = 0;
  const gapDeg = () => Math.abs(headingError(headingOf(d.s), h0)) / DEG;
  for (const roll of [1, -1]) {
    d.sticks.roll = roll;
    d.fly(pushS, () => (max = Math.max(max, gapDeg())));
  }
  d.sticks.roll = 0;
  d.fly(restS, () => (max = Math.max(max, gapDeg())));
  return { max, end: gapDeg() };
}

describe("its heading through a travelling, in every heading and mode (13 Dec 2026, e2e drone-photo-yaw)", () => {
  test("both photo drones, every mode, three headings: sideways and back, the heading kept within 0.6° (0.2° once stopped)", () => {
    const rows: string[] = [];
    for (const af of [PHOTO_720, PHOTO_250])
      for (const mode of PHOTO_MODES)
        for (const h of [0, 112.5, 247.8]) {
          const r = travelling(photoSim(af, mode, [0, 0], h));
          rows.push(`${af.id} ${mode} ${h}°: max ${r.max.toFixed(2)}°, end ${r.end.toFixed(2)}°`);
          expect(r.max).toBeLessThan(0.6);
          expect(r.end).toBeLessThan(0.2);
        }
    console.log(`  ${rows.join("\n  ")}`);
  }, 180_000);

  test("the speed loop is the same in every heading: a sideways stick at 0° and at 247.8° — the same speed, no pitch (A)", () => {
    const side = (h: number) => {
      const d = photoSim(PHOTO_720, "sport", [0, 0], h);
      let pitch = 0;
      d.sticks.roll = 1;
      d.fly(1.5, () => {
        // (the nose's elevation: its forward axis's up part)
        const q = d.s.q;
        pitch = Math.max(pitch, Math.abs(Math.asin(2 * (q[1]! * q[3]! - q[0]! * q[2]!))) / DEG);
      });
      return { v: d.hs(), pitch };
    };
    const a = side(0);
    const b = side(247.8);
    console.log(`  sideways 1.5 s: ${a.v.toFixed(2)} / ${b.v.toFixed(2)} m/s, pitch ${a.pitch.toFixed(2)} / ${b.pitch.toFixed(2)}°`);
    expect(Math.abs(a.v - b.v)).toBeLessThan(0.1);
    expect(a.pitch).toBeLessThan(1.5);
    expect(b.pitch).toBeLessThan(1.5);
  }, 60_000);

  test("stepToward keeps the request's direction (A's witnesses: the old law, each axis bounded apart, turns it; along an axis both agree)", () => {
    // (the law before 13 Dec 2026, kept here as the defect injected)
    const perAxis = (v: Float64Array, tx: number, ty: number, j: number) => {
      v[0] = v[0]! + Math.max(-j, Math.min(j, tx - v[0]!));
      v[1] = v[1]! + Math.max(-j, Math.min(j, ty - v[1]!));
    };
    const turn = (step: typeof stepToward, tx: number, ty: number) => {
      const v = new Float64Array(2);
      step(v, tx, ty, 0.2);
      return Math.abs(Math.atan2(v[1]!, v[0]!) - Math.atan2(ty, tx)) / DEG;
    };
    // (sideways at a heading of 247.8°: right is (cos, −sin) of it — both components, unequal)
    const r = [Math.cos(247.8 * DEG), -Math.sin(247.8 * DEG)] as const;
    expect(turn(stepToward, 4 * r[0], 4 * r[1])).toBeLessThan(1e-9);
    // (positive witness: the defect injected is seen — the request's direction turned by tens of degrees)
    expect(turn(perAxis, 4 * r[0], 4 * r[1])).toBeGreaterThan(10);
    // (negative witness: along an axis, the two laws agree — the check is not a difference of laws)
    expect(turn(perAxis, 4, 0)).toBeLessThan(1e-9);
    // (its length bounded by the step; short of it, reached)
    const v = new Float64Array(2);
    stepToward(v, 3, 4, 0.5);
    expect(Math.hypot(v[0]!, v[1]!)).toBeCloseTo(0.5, 12);
    stepToward(v, 0.6, 0.7, 5);
    expect([...v]).toEqual([0.6, 0.7]);
  });

  test("a yaw knock (a gust's torque) put back: within 0.3° — the heading held; without its loop (kpsi 0), left 3° off or more (B)", () => {
    const knock = (laws: PhotoLaws, mode: PhotoMode) => {
      const d = photoSim(PHOTO_720, mode, [0, 0], 247.8, laws);
      const h0 = headingOf(d.s);
      // (0.2 N·m for 0.5 s: past what Betaflight's own yaw integral puts back — 0.1 N·m knocks it 4.6° and its I-term alone brings
      // it back to 0.03°; 0.2 N·m saturates it, 18° left at 14° without the heading's loop)
      d.sim.env.extTorque = Float64Array.of(0, 0, 0.2);
      d.fly(0.5);
      d.sim.env.extTorque = undefined;
      const off = Math.abs(headingError(headingOf(d.s), h0)) / DEG;
      d.fly(3);
      return { off, end: Math.abs(headingError(headingOf(d.s), h0)) / DEG };
    };
    const L = PHOTO_LAWS["photo-720"]!;
    for (const mode of ["normal", "atti"] as PhotoMode[]) {
      const held = knock(L, mode);
      const free = knock({ ...L, kpsi: 0 }, mode);
      console.log(
        `  ${mode}: knocked ${held.off.toFixed(2)}° → ${held.end.toFixed(2)}° held; ${free.off.toFixed(2)}° → ${free.end.toFixed(2)}° unheld`,
      );
      // (the knock is seen: it turned it)
      expect(held.off).toBeGreaterThan(2);
      expect(held.end).toBeLessThan(0.3);
      // (positive witness: the loop taken away, the same knock leaves it off)
      expect(free.end).toBeGreaterThan(3);
    }
  }, 60_000);

  test("the yaw stick still turns it at its rate; let go, held where the turn stopped (no swing back); none held on the ground", () => {
    const d = photoSim(PHOTO_720, "normal");
    d.sticks.yaw = 1;
    d.fly(1.5);
    expect(d.P.holdPsi).toBe(null);
    expect(Math.abs(-d.s.w[2]! / DEG - 60)).toBeLessThan(3);
    d.sticks.yaw = 0;
    d.fly(0.6);
    const stopped = headingOf(d.s);
    expect(d.P.holdPsi).not.toBe(null);
    d.fly(3);
    const back = Math.abs(headingError(headingOf(d.s), stopped)) / DEG;
    console.log(`  after the turn: ${back.toFixed(2)}° from where it stopped`);
    expect(back).toBeLessThan(1);
    // (on the ground: no heading held, no yaw asked)
    d.sense.onGround = true;
    d.fly(0.05);
    expect(d.P.holdPsi).toBe(null);
    expect(d.out.yaw).toBe(0);
  }, 60_000);
});
