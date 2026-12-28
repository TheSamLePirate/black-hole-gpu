import { describe, expect, test } from "bun:test";
import { fieldFor, LAUNCH_CAMS, LAUNCH_CUTS, launchCut, type LaunchCamId, launchPose, type LaunchScene, upAt } from "../src/launch/cameras";
import { KICK_SEEN, flameLight, flameShape, kickAt, vapourAt } from "../src/launch/fx";
import { VEHICLE, type V3 } from "../src/launch/layout";
import { VEHICLE_AXES } from "../src/launch/parts";
import { LaunchEar, type LaunchSource, loudAt } from "../src/launch/sound";
import { padGround } from "../src/launch/surface";
import { FakePage } from "./verify/fake-audio";

// A launch filmed and heard, without a screen (docs/PLAN-NAVETTE-HELICOPTERES.md N6e — src/launch/cameras.ts, sound.ts): which camera when,
// that each sees the vehicle and stands in no ground; when a sound reaches an ear, from where, how loud, at what pitch; the cloud at Mach 1,
// the separation motors' second.

const scene = (t: number | null, o: Partial<LaunchScene> = {}): LaunchScene => ({
  t,
  climbing: t !== null && t > 0,
  boosters: true,
  cut: null,
  at: [...VEHICLE],
  ax: VEHICLE_AXES,
  clock: 0,
  ...o,
});
const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
/** a climb like the real one's: up, then leaning towards the north-east */
const climb = (t: number): Partial<LaunchScene> => {
  const h = 4.2 * t * t,
    d = 0.02 * t ** 3;
  const p = Math.atan2(0.06 * t * t, 8.4 * t);
  const nose: V3 = [Math.sin(p) * Math.SQRT1_2, Math.sin(p) * Math.SQRT1_2, Math.cos(p)];
  const left: V3 = [-Math.SQRT1_2, Math.SQRT1_2, 0];
  const top: V3 = [nose[1] * left[2] - nose[2] * left[1], nose[2] * left[0] - nose[0] * left[2], nose[0] * left[1] - nose[1] * left[0]];
  return { at: [d * Math.SQRT1_2, d * Math.SQRT1_2 - 1, VEHICLE[2] + h], ax: [left, top, nose] };
};

describe("the launch's cameras", () => {
  test("cut on the clock: each in its turn, the count's last on the lift-off; a round of the pad before, one of the climb after", () => {
    expect(launchCut(scene(null)).id).toBe("wide");
    expect(launchCut(scene(null, { clock: 17 }))).toEqual({ id: "hatch", age: 1 });
    expect(launchCut(scene(-300, { clock: 50 })).id).toBe("engines");
    for (const [t, id] of [
      [-30, "wide"],
      [-16, "deck"],
      [-9, "nozzles"],
      [-4, "lean"],
      [-1, "cabin"],
      [-0.2, "liftoff"],
      [2, "liftoff"],
      [5, "tower"],
      [48, "sonic"],
      [60, "tank"],
      [124, "apart"],
    ] as const)
      expect(launchCut(scene(t)).id).toBe(id);
    expect(launchCut(scene(200)).id).toBe("tank");
    expect(launchCut(scene(500, { cut: 497 }))).toEqual({ id: "farewell", age: 3 });

    LAUNCH_CUTS.forEach(([t], i) => i && expect(t).toBeGreaterThan(LAUNCH_CUTS[i - 1]![0]));
  });
  test("each sees the vehicle, its eye over the ground, its up across its look, its field a lens's", () => {
    for (let t = -40; t < 150; t += 0.5) {
      const s = scene(t, t > 0 ? climb(t) : { clock: t + 40 });
      const { id, age } = launchCut(s);
      const p = launchPose(id, s, age);
      expect(p.fov).toBeGreaterThanOrEqual(2);
      expect(p.fov).toBeLessThanOrEqual(78);
      const g = padGround(p.eye[0], p.eye[1], p.eye[2] + 0.1);
      if (g && !p.aboard && !p.along) expect(p.eye[2]).toBeGreaterThan(g.u + 1);
      const look = p.aim.map((x, i) => x - p.eye[i]!);
      const l = Math.hypot(...look);
      expect(l).toBeGreaterThan(5);
      expect(Math.abs(dot(look, p.up)) / l).toBeLessThan(0.999);
      // (the vehicle, somewhere of it, within the field — wider than high)
      const seen = [30, 15, 0, -15].some((z) => {
        const v = s.at.map((x, i) => x + s.ax[2]![i]! * z - s.ax[1]![i]! * 4 - p.eye[i]!);
        const c = dot(v, look) / (l * Math.hypot(...v));
        return Math.acos(Math.min(c, 1)) < (p.fov * 0.8 * Math.PI) / 180 || p.aboard;
      });
      expect(seen ? "" : `${id} at ${t}`).toBe("");
    }
  });
  test("one flying with it never leaps round it, the roll not over as it leans: from the belly's way to the nose's little by little", () => {
    // (28 Dec 2026: at T + 17.8 s the helicopter's camera turned by the whole difference between two frames)
    const eyeOf = (t: number) => {
      const lean = 0.06 * (t - 16),
        roll = ((60 - 6 * (t - 16)) * Math.PI) / 180;
      const nose: V3 = [Math.sin(lean), 0, Math.cos(lean)];
      const top: V3 = [Math.cos(lean) * Math.cos(roll), Math.sin(roll), -Math.sin(lean) * Math.cos(roll)];
      const left: V3 = [top[1] * nose[2] - top[2] * nose[1], top[2] * nose[0] - top[0] * nose[2], top[0] * nose[1] - top[1] * nose[0]];
      const p = launchPose("helicopter", scene(t, { ax: [left, top, nose] }), t - 17);
      return p.eye.map((x, i) => (x - p.aim[i]!) / Math.hypot(...p.eye.map((y, k) => y - p.aim[k]!)));
    };
    for (let t = 17; t < 28; t += 1 / 24) {
      const turned = (Math.acos(Math.min(dot(eyeOf(t), eyeOf(t + 1 / 24)), 1)) * 180) / Math.PI;
      expect(turned).toBeLessThan(1.5);
    }
  });
  test("one flying in a closed layer of clouds sees nothing: the beach's instead, until it is out of it; the others as they were", () => {
    const at = (t: number, decks: [number, number][]) => launchCut(scene(t, { ...climb(t), decks })).id;
    const h = launchPose("helicopter", scene(20, climb(20)), 3).eye[2];
    expect(at(20, [])).toBe("helicopter");
    expect(at(20, [[h - 200, h + 600]])).toBe("beach");
    expect(at(20, [[h + 200, h + 600]])).toBe("helicopter");
    expect(at(12, [[0, 9000]])).toBe("roll");
    expect(at(65, [[0, 90_000]])).toBe("tank");
  });
  test("aboard, the camera rides: the same place on the vehicle whatever it does; the ground's do not move", () => {
    const [a, b] = [scene(60, climb(60)), scene(90, climb(90))];
    const own = (s: LaunchScene) => {
      const p = launchPose("tank", s, 0);
      return s.ax.map((x) => dot(x, [p.eye[0] - s.at[0], p.eye[1] - s.at[1], p.eye[2] - s.at[2]]));
    };
    own(a).forEach((x, i) => expect(x).toBeCloseTo(own(b)[i]!, 4));
    for (const id of ["liftoff", "tower", "roll", "beach"] as LaunchCamId[])
      expect(LAUNCH_CAMS[id].pose(a, 0).eye).toEqual(LAUNCH_CAMS[id].pose(b, 0).eye);
  });
  test("a lens: narrower from farther, within its bounds; the vertical a thousand kilometres off leans with the Earth", () => {
    expect(fieldFor(56, 1000, 0.5, 2, 70)).toBeLessThan(fieldFor(56, 300, 0.5, 2, 70));
    expect(fieldFor(56, 1e6, 0.5, 2, 70)).toBe(2);
    expect(fieldFor(56, 5, 0.5, 2, 70)).toBe(70);
    expect(Math.asin(upAt([1_000_000, 0, 0])[0]) * 57.3).toBeCloseTo(9, 0);
  });
});

describe("how it is heard", () => {
  const src = (t: number, at: V3 = [0, 0, 0], srb = 1): LaunchSource => ({ t, at, srb, ssme: 1, air: 1 });
  const run = (to: number, at: (t: number) => V3 = () => [0, 0, 0], lit = 0) => {
    const E = new LaunchEar();
    for (let t = 0; t <= to; t += 0.05) E.step(src(t, at(t), t >= lit ? 1 : 0));
    return E;
  };
  test("late by the way it has to go: 15 s at five kilometres, nothing before", () => {
    const E = run(30, undefined, 5);
    const ear = [5100, 0, 0];
    expect(E.hear(ear, 14)).toBeNull();
    expect(E.hear(ear, 19.8)!.srb).toBe(0);
    const H = E.hear(ear, 20.6)!;
    expect(H.srb).toBeGreaterThan(0.1);
    expect(H.lag).toBeCloseTo(15, 1);
    expect(E.hear([10, 0, 0], 5.2)!.srb).toBeGreaterThan(0.9);
  });
  test("from where it was, not where it is; its pitch lower as it goes away, as it is when it stays", () => {
    const E = run(30, (t) => [0, 0, 150 * t]);
    const H = E.hear([1000, 0, 0], 30)!;
    expect(H.at[2]).toBeLessThan(150 * 30 - 1000);
    expect(H.at[2]).toBeCloseTo(150 * (30 - H.lag), 0);
    expect(H.dop).toBeLessThan(0.8);
    expect(run(10).hear([1000, 0, 0], 10)!.dop).toBeCloseTo(1, 6);
    const N = run(9, (t) => [0, 0, 3000 - 150 * t]).hear([0, 0, 0], 9)!;
    expect(N.dop).toBeGreaterThan(1.5);
  });
  test("a bang once, when it comes; one passed long ago is not heard from another place; aboard, at once", () => {
    const E = run(10);
    E.bang("release", { t: 2, at: [0, 0, 0], air: 1 });
    E.bang("separation", { t: 8, at: [0, 0, 0], air: 1 });
    const ear = [1020, 0, 0];
    expect(E.hear(ear, 4.8)!.bangs).toEqual([]);
    expect(E.hear(ear, 5.1)!.bangs.map((b) => b.kind)).toEqual(["release"]);
    expect(E.hear(ear, 5.2)!.bangs).toEqual([]);
    expect(E.hear([10, 0, 0], 10)!.bangs).toEqual([]);
    E.bang("tank", { t: 10, at: [0, 0, 0], air: 0.001 });
    expect(E.takeAll(10.1)).toEqual(["tank"]);
    expect(E.takeAll(10.1)).toEqual([]);
  });
  test("louder near, nothing without air; a clock gone back forgets the last launch; no more kept than is heard", () => {
    expect(loudAt(0, 1)).toBe(1);
    expect(loudAt(5000, 1)).toBeLessThan(0.25);
    expect(loudAt(5000, 1)).toBeGreaterThan(0.1);
    expect(loudAt(100, 0)).toBe(0);
    const E = run(200);
    expect(E.past.length).toBeLessThan(2000);
    E.step(src(1));
    expect(E.past.length).toBe(1);
    E.clear();
    expect(E.hear([0, 0, 0], 2)).toBeNull();
  });
  test("to the engine's panner: its way only, its loudness told already, its highs lost on the way", async () => {
    // (the sound's modules want a page)
    const page = new FakePage();
    page.enter();
    const { launchSpace } = await import("../src/audio/director");
    const { sound } = await import("../src/audio/engine");
    const L = { dir: [300, 0, 400] as V3, dist: 500, srb: 1, ssme: 1, dop: 0.9, lag: 1.5, aboard: false, water: 0, bangs: [] };
    const s = launchSpace(L);
    expect(Math.hypot(...s.pos)).toBeCloseTo(10, 6);
    expect(s.pos[2]).toBeLessThan(0);
    expect(s.cutoff).toBeLessThan(12_000);
    expect(launchSpace({ ...L, aboard: true }).cutoff).toBe(20_000);
    sound.dispose();
    page.leave();
  });
});

describe("Mach 1, the separation", () => {
  test("the vapour: about the speed of sound, low down only", () => {
    expect(vapourAt(1, 0.45)).toBe(1);
    expect(vapourAt(0.9, 0.45)).toBe(0);
    expect(vapourAt(1.15, 0.45)).toBe(0);
    expect(vapourAt(1, 0.15)).toBe(0);
  });
  test("a separation motor: at full thrust within a thirtieth of a second, out after one; its light a booster's thirtieth", () => {
    expect([-1, 0, 1.1].map(kickAt)).toEqual([0, 0, 0]);
    expect(kickAt(0.3)).toBe(1);
    expect(kickAt(0.9)).toBeGreaterThan(0);
    expect(kickAt(0.9)).toBeLessThan(0.4);
    expect(KICK_SEEN).toBeGreaterThan(1.05);
    const f = { at: [0, 0, 0] as V3, dir: [0, 0, 1] as V3, r: 0.45, level: 1, kind: "sep" as const };
    expect(flameLight({ ...f, kind: "srb" }, 1) / flameLight(f, 1)).toBeGreaterThan(20);
    expect(flameShape(f, 0.002).len).toBeGreaterThan(flameShape(f, 1).len);
  });
});
