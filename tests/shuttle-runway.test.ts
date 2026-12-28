import { afterEach, describe, expect, test } from "bun:test";
import { sunLevel } from "../src/controller/launchpad";
import { runwayEnd, shuttleRunway } from "../src/controller/shuttlerunway";
import type { CameraController } from "../src/controls";
import { SITES } from "../src/game/sites";
import type { Vec3 } from "../src/math/vec3";
import { BALL, BAR, beamAt, INNER, PAPI_AT, type Place, runwayLights, XENON, xenonAt } from "../src/shuttle/runway-lights";
import { xenonUniform } from "../src/shuttle/xenon-renderer";
import { bodyFixedOf } from "../src/system/our-surface";
import { M_METRES, M_SECONDS } from "../src/units";
import { resetFlights } from "./helpers/flight";
import { glideFrom } from "./helpers/glide";

// The runway lit for the Space Shuttle (docs/PLAN-NAVETTE-HELICOPTERES.md N18): NASA's fact sheet's figures — the path lights under 18 to 20
// degrees, the ball over the bar on 1.5, the xenon lights behind it at night —, the runway and its end found by the flown craft.

afterEach(resetFlights);

const HW = 45;
const D = Math.PI / 180;
const isRed = (c: readonly number[]) => c[0]! > 0 && c[1]! < 0.2 * c[0]!;
const isWhite = (c: readonly number[]) => c[1]! > 0.8 * c[0]!;
/** an eye on a slope of `deg` to a point `at` along the runway, `far` metres before it */
const on = (deg: number, at: number, far: number): Place => [at - far, 0, far * Math.tan(deg * D)];

describe("the runway's lights for the Shuttle", () => {
  test("the path lights: two white and two red between 18 and 20 degrees, all red low, all white high", () => {
    for (const a of PAPI_AT) {
      const whites = (deg: number) =>
        runwayLights(on(deg, a, 5000), HW, 0, 0)
          .filter((l) => l.at[0] === a)
          .map((l) => (isWhite(l.rgb) ? 1 : 0) as number)
          .reduce((x, y) => x + y, 0);
      expect([10, 17, 18, 19, 20, 21, 25].map(whites)).toEqual([0, 1, 2, 2, 2, 3, 4]);
    }
  });

  test("the ball lies on the bar along the inner slope, under it when high, over it when low", () => {
    // (their directions from an eye that comes down to where the line through both meets the ground)
    const gap = (eye: Place) => Math.atan2(BALL.high - eye[2], BALL.at - eye[0]) / D - Math.atan2(BAR.high - eye[2], BAR.at - eye[0]) / D;
    const line = (deg: number, x: number): Place => [BAR.at - x, 0, BAR.high + x * Math.tan(deg * D)];
    expect(Math.abs(gap(line(INNER / D, 2000)))).toBeLessThan(0.001);
    expect(gap(line(2.5, 2000))).toBeLessThan(-0.05);
    expect(gap(line(0.8, 2000))).toBeGreaterThan(0.03);
    const L = runwayLights(line(1.5, 2000), HW, 1, 0);
    expect(L.filter((l) => l.at[0] === BAR.at && isRed(l.rgb)).length).toBe(24);
    expect(L.filter((l) => l.at[0] === BALL.at && isWhite(l.rgb)).length).toBe(3);
    // (off the runway's left edge)
    for (const l of L.filter((q) => q.at[0] > 0)) expect(l.at[1]).toBeLessThan(-HW);
  });

  test("they shine up the approach alone, by day too; the xenon lights at night, blinding down their beam, faint from behind", () => {
    expect(runwayLights([1500, 0, 5], HW, 1, 0)).toEqual([]);
    const X = (eye: Place) => runwayLights(eye, HW, 1, 1).filter((l) => l.at[0] === -XENON.back);
    expect(X([800, 0, 5]).length).toBe(2);
    const ahead = X([800, 0, 5])[0]!.rgb[0],
      behind = X([-900, 0, 60])[0]!.rgb[0];
    expect(ahead).toBeGreaterThan(10 * behind);
    expect(runwayLights([-3000, 0, 300], HW, 0, 0).some((l) => l.at[0] === -XENON.back)).toBe(false);
    const [left, right] = xenonAt(HW);
    expect(left[1]).toBe(-right[1]);
    expect(beamAt(left, [800, 0, 3])).toBeGreaterThan(0.8);
    expect(beamAt(left, [-900, 0, 60])).toBe(0);
    // (the array the shader has room for: ship-lights.ts MAX_GLARES)
    expect(runwayLights([-3000, 0, 1000], HW, 1, 1).length).toBeLessThanOrEqual(48);
  });

  test("what the shader reads: each value where its struct has it, no shadow without the craft", async () => {
    const V = {
      level: 1,
      at: [1, 2, 3],
      along: [4, 5, 6],
      right: [7, 8, 9],
      up: [10, 11, 12],
      len: 4580,
      halfWidth: 45.5,
      lamps: [
        [13, 14, 15],
        [16, 17, 18],
      ],
      onCraft: [1, 1],
      haze: 0.0002,
      fov: 90,
      light: 0.5,
      mPerM: 1476,
      hull: {
        at: [19, 20, 21],
        axes: [
          [1, 0, 0],
          [0, 1, 0],
          [0, 0, 1],
        ],
      },
      depthSize: [960, 540],
    } as unknown as Parameters<typeof xenonUniform>[0];
    const u = xenonUniform(V, 2);
    // (the struct's own fields, in its order: a vec4 each, the arrays' more)
    const wgsl = await Bun.file("src/shaders/runway-flood.wgsl").text();
    const at: Record<string, number> = {};
    let n = 0;
    for (const m of wgsl.slice(wgsl.indexOf("struct U"), wgsl.indexOf("};")).matchAll(/^ {2}(\w+): (?:vec4f|array<vec4f, (\d)>)/gm)) {
      at[m[1]!] = n;
      n += 4 * Number(m[2] ?? 1);
    }
    expect(n).toBe(u.length);
    const f = (k: string, i = 0) => [...u.slice(at[k]! + 4 * i, at[k]! + 4 * i + 4)];
    expect(f("size")[2]).toBeCloseTo(2, 5);
    expect(f("at")).toEqual([1, 2, 3, 1476]);
    expect(f("along")).toEqual([4, 5, 6, 4580]);
    expect(f("right")).toEqual([7, 8, 9, 45.5]);
    expect(f("up")).toEqual([10, 11, 12, 0.5]);
    expect(f("lamps")).toEqual([13, 14, 15, XENON.reach]);
    expect(f("lamps", 1)[3]).toBeCloseTo(0.0002, 8);
    expect(f("hull")).toEqual([19, 20, 21, 1]);
    expect(f("k")[1]!).toBeLessThan(f("k")[2]!);
    expect(
      xenonUniform({ ...V, hull: null }, 2, u)
        .slice(28, 44)
        .every((x) => x === 0),
    ).toBe(true);
  });

  test("the end it comes down to: by its way, held on the ground; none far off or too high", () => {
    const K = SITES.find((s) => s.name.startsWith("Kennedy"))!;
    const h = (K.rwy ?? 0) * D;
    const at = (along: number, up: number) =>
      bodyFixedOf(
        "earth",
        K.lat + (along * Math.cos(h)) / 110_840,
        K.lon + (along * Math.sin(h)) / (111_320 * Math.cos(K.lat * D)),
        up,
      ).map((x) => x * M_METRES) as Vec3;
    const p = at(-3000, 400);
    const q = at(-2000, 400);
    const v = q.map((x, i) => (x - p[i]!) / 10) as Vec3;
    const back = v.map((x) => -x) as Vec3;
    const E = runwayEnd(p, v, false, null)!;
    expect(E.key).toEndWith("|0");
    expect(runwayEnd(at(7500, 400), back, false, null)!.key).toEndWith("|1");
    // (rolling, turned about at its end: the same)
    expect(runwayEnd(at(3000, 0), back, true, E.key)!.key).toBe(E.key);
    expect(runwayEnd(at(3000, 0), [0, 0, 0], false, E.key)!.key).toBe(E.key);
    // (in the air again the other way: the other end)
    expect(runwayEnd(at(7500, 400), back, false, E.key)!.key).toEndWith("|1");
    expect(runwayEnd(at(-60_000, 4000), v, false, null)).toBeNull();
    expect(runwayEnd(at(-3000, 15_000), v, false, null)).toBeNull();
  });

  test("the final's card, its gates and its glide's error on the Shuttle's own slopes: on its profile, not « high »", () => {
    const { c, fly } = glideFrom({ alongKm: -80, acrossKm: 5, hKm: 25, speed: 745, vs: -110, psiDeg: 0 }, "shuttle", "Kennedy");
    const seen: { km: number; dev: string; state: string; papi: number | null; gate: number }[] = [];
    fly(700, () => {
      const app = c.entryRun?.app;
      if (c.ourLanded) return true;
      if (!app?.final || c.rolling) return false;
      const rw = c.runwayView();
      if (!rw?.fix || rw.along > 0 || rw.along < -9000) return false;
      const A = c.glideAssist(rw);
      seen.push({ km: rw.along / 1e3, dev: A.say![0]!, state: A.graph!.state, papi: rw.papi, gate: rw.gates.length });
      return false;
    });
    expect(seen.length).toBeGreaterThan(100);
    // (its autopilot flies the very slope drawn)
    expect(seen.filter((q) => q.state !== "on")).toEqual([]);
    expect(seen.filter((q) => q.papi === 4 || q.papi === 0).length).toBe(0);
    expect(seen.some((q) => q.gate > 0)).toBe(true);
  }, 240_000);

  test("the flown Shuttle's own: its runway ahead, lit by night alone; none for another craft, nor on its way up", () => {
    const from = { alongKm: -6, acrossKm: 0, hKm: 1.6, speed: 170, vs: -58, psiDeg: 0 };
    const { c } = glideFrom(from, "shuttle", "Kennedy");
    const seen = shuttleRunway(c)!;
    expect(c.shuttle!.runway).toStartWith("Kennedy");
    expect(seen.glares.length).toBeGreaterThan(8);
    // (its lamps by the Sun's height there, over a day: full at night, out by day)
    const K = SITES.find((s) => s.name.startsWith("Kennedy"))!;
    const level = [0, 3, 6, 9, 12, 15, 18, 21].map((h) =>
      sunLevel({ nowTime: () => c.nowTime() + (h * 3600) / M_SECONDS } as CameraController, K),
    );
    expect(Math.max(...level)).toBe(1);
    expect(Math.min(...level)).toBe(0);
    expect(seen.flood === null).toBe(level[0] === 0);
    // (the same place as the night has it — the Sun's level apart —: the threshold 6 km down its way, its beams behind the craft's reach)
    const F = shuttleRunway(c, c, 1)!.flood!;
    expect(Math.hypot(...F.at)).toBeWithin(5500, 6800);
    expect(F.len).toBeGreaterThan(4500);
    expect(F.onCraft).toEqual([0, 0]);
    c.ascent = {} as never;
    expect(shuttleRunway(c)).toBeNull();
    resetFlights();
    expect(shuttleRunway(glideFrom(from, "ranger", "Kennedy").c)).toBeNull();
  });
});
