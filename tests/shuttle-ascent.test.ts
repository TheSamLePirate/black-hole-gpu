import { describe, expect, test } from "bun:test";
import {
  BOOST_S,
  boosters,
  cutoffFor,
  firstStage,
  flyAhead,
  G_LIMIT,
  mainEngines,
  stackDrag,
  type State,
  type Steer,
  steer,
  throttle,
  us76,
} from "../src/shuttle/ascent";

// The Space Shuttle's ascent (docs/PLAN-NAVETTE-HELICOPTERES.md N6a — src/shuttle/ascent.ts) flown against NASA's reference trajectory
// (scripts/shuttle/ascent-1977.txt: due east from Kennedy, the engines at 109 %), then to other orbits and with an engine lost.

const REF = (await Bun.file(`${import.meta.dir}/../scripts/shuttle/ascent-1977.txt`).text())
  .split("\n")
  .filter((l) => l.trim() && !l.startsWith("#"))
  .map((l) => l.trim().split(/\s+/).map(Number) as [number, number, number, number, number, number, number, number, number]);
/** the Earth under Kennedy: its radius, its turning's speed there [m, m/s] */
const RE = 6_373_300,
  VE = 408;

interface Flown {
  log: { t: number; m: number; v: number; h: number; path: number; q: number; g: number }[];
  end: State;
  t: number;
  steer: Steer;
}
function fly(o: { power?: number; m0?: number; drop?: number; to: ReturnType<typeof cutoffFor>; lost?: number; dt?: number }): Flown {
  const { power = 109, m0 = 2030e3, drop = 158e3, to, lost = Infinity, dt = 0.05 } = o;
  const s: State = { r: RE + 56, vr: 0, vt: VE, m: m0 };
  let g: Steer = { a: 0.5, b: -0.001, left: 0 },
    next = 0,
    dropped = false,
    t = 0.3;
  const log: Flown["log"] = [];
  for (; t < 900; t += dt) {
    const h = s.r - RE,
      air = us76(h),
      vx = s.vt - VE,
      v = Math.hypot(vx, s.vr),
      path = Math.atan2(s.vr, vx);
    const n = t > lost ? 2 : 3;
    const pc = throttle(t, s.m, power, n);
    const B = boosters(t, air.p),
      E = mainEngines(pc, air.p, n);
    let th: number;
    if (t < BOOST_S) th = firstStage(v, path);
    else {
      if (!dropped) (dropped = true), (s.m -= drop);
      if (t >= next) (g = steer(s, to, g, { power, n })), (next = t + 2);
      th = Math.atan(g.a);
      g = { ...g, a: g.a + g.b * dt, left: g.left - dt };
      if (s.vt >= to.vt) break;
    }
    const F = B.F + E.F,
      D = v > 0.5 ? stackDrag(v, air) / v : 0;
    const ar = (F * Math.sin(th) - D * s.vr) / s.m - 3.986004418e14 / s.r ** 2 + s.vt ** 2 / s.r,
      at = (F * Math.cos(th) - D * vx) / s.m - (s.vr * s.vt) / s.r;
    log.push({ t, m: s.m, v, h, path: (path * 180) / Math.PI, q: 0.5 * air.rho * v * v, g: F / s.m / 9.80665 });
    s.vr += ar * dt;
    s.vt += at * dt;
    s.r += s.vr * dt;
    s.m -= (B.flow + E.flow) * dt;
  }
  return { log, end: s, t, steer: g };
}
const near = (log: Flown["log"], t: number) => log.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a));
/** the reference's cut-off: 115.7 km, 7.408 km/s over the ground half a degree up */
const last = REF.at(-1)!;
const toRef = {
  r: RE + last[3] * 1000,
  vr: last[2] * 1000 * Math.sin((last[4] * Math.PI) / 180),
  vt: last[2] * 1000 * Math.cos((last[4] * Math.PI) / 180) + VE,
};

describe("the Shuttle's ascent", () => {
  const f = fly({ to: toRef });
  test("under the boosters: NASA's reference ascent, instant by instant", () => {
    let dh = 0,
      dv = 0,
      dm = 0,
      dp = 0;
    for (const r of REF.filter((x) => x[0] >= 10 && x[0] <= 120)) {
      const a = near(f.log, r[0]);
      dm = Math.max(dm, Math.abs(a.m / 1000 - r[1]));
      dv = Math.max(dv, Math.abs(a.v - r[2] * 1000));
      dh = Math.max(dh, Math.abs(a.h / 1000 - r[3]));
      dp = Math.max(dp, Math.abs(a.path - r[4]));
    }
    console.log(`    boosters: ±${dm.toFixed(1)} t, ±${dv.toFixed(0)} m/s, ±${dh.toFixed(2)} km, ±${dp.toFixed(1)}°`);
    expect(dm).toBeLessThan(3);
    expect(dv).toBeLessThan(20);
    expect(dh).toBeLessThan(1);
    expect(dp).toBeLessThan(2);
  });
  test("the greatest dynamic pressure where the report has it", () => {
    const q = f.log.reduce((a, b) => (b.q > a.q ? b : a));
    console.log(`    max q ${(q.q / 1000).toFixed(1)} kPa at ${q.t.toFixed(0)} s`);
    expect(q.q / 1000).toBeGreaterThan(29);
    expect(q.q / 1000).toBeLessThan(33);
    expect(Math.abs(q.t - 60.8)).toBeLessThan(15);
  });
  test("to the cut-off: the height, the climb and the speed wanted, at NASA's time and with its mass", () => {
    console.log(
      `    cut-off ${f.t.toFixed(1)} s, ${(f.end.m / 1000).toFixed(1)} t, ${((f.end.r - RE) / 1000).toFixed(2)} km, climb ${f.end.vr.toFixed(1)} (${toRef.vr.toFixed(1)}) m/s`,
    );
    expect(Math.abs(f.t - 478.2)).toBeLessThan(5);
    expect(Math.abs(f.end.m / 1000 - 156)).toBeLessThan(4);
    expect(Math.abs(f.end.r - toRef.r)).toBeLessThan(200);
    expect(Math.abs(f.end.vr - toRef.vr)).toBeLessThan(1);
    expect(Math.abs(f.end.vt - toRef.vt)).toBeLessThan(2);
  });
  test("never over 3 g", () => {
    const g = Math.max(...f.log.map((x) => x.g));
    expect(g).toBeLessThan(3.02);
    expect(g).toBeGreaterThan(2.95);
  });
  test("other orbits, the usual 104.5 %: each met", () => {
    for (const [apo, peri] of [
      [230, 60],
      [350, 57],
      [560, 60],
    ] as const) {
      const to = cutoffFor(RE + 110e3, RE + apo * 1e3, RE + peri * 1e3);
      const r = fly({ power: 104.5, to });
      console.log(
        `    ${apo} × ${peri} km: ${r.t.toFixed(0)} s, ${(r.end.m / 1000).toFixed(1)} t, ${((r.end.r - RE) / 1000).toFixed(2)} km, climb off ${(r.end.vr - to.vr).toFixed(2)} m/s`,
      );
      expect(Math.abs(r.end.r - to.r)).toBeLessThan(300);
      expect(Math.abs(r.end.vr - to.vr)).toBeLessThan(1);
    }
  });
  test("an engine lost late: the other two still reach the cut-off; lost early, the mass left tells it cannot", () => {
    const to = cutoffFor(RE + 110e3, RE + 230e3, RE + 60e3);
    const late = fly({ power: 104.5, to, lost: 330 });
    console.log(
      `    lost at 330 s: ${late.t.toFixed(0)} s, ${(late.end.m / 1000).toFixed(1)} t, ${((late.end.r - RE) / 1000).toFixed(2)} km`,
    );
    expect(Math.abs(late.end.r - to.r)).toBeLessThan(500);
    expect(Math.abs(late.end.vr - to.vr)).toBeLessThan(2);
    const early = fly({ power: 104.5, to, lost: 130 });
    expect(early.end.m).toBeLessThan(late.end.m);
  });
  test("the steering's own forecast is what is then flown", () => {
    const to = cutoffFor(RE + 110e3, RE + 230e3, RE + 60e3);
    const s: State = { r: RE + 60e3, vr: 600, vt: 1900, m: 640e3 };
    const g = steer(s, to, { a: 0.5, b: -0.001, left: 0 }, { power: 104.5, n: 3 });
    const o = flyAhead(s, g.a, g.b, to.vt, { power: 104.5, n: 3 });
    expect(Math.abs(o.end.r - to.r)).toBeLessThan(20);
    expect(Math.abs(o.end.vr - to.vr)).toBeLessThan(0.2);
    expect(o.end.vt).toBeCloseTo(to.vt, 1);
    expect(o.left).toBeCloseTo(g.left, 1);
  });
  test("the engines at their limits: the bucket, the 3 g, the least power; the boosters out after their time", () => {
    expect(throttle(10, 2e6, 104.5)).toBe(104.5);
    expect(throttle(50, 1.46e6, 104.5)).toBe(71);
    expect(throttle(80, 1.1e6, 104.5)).toBe(104.5);
    expect(throttle(300, 400e3, 104.5)).toBe(104.5);
    const m = 180e3;
    expect(mainEngines(throttle(460, m, 104.5), 0).F / m).toBeCloseTo(G_LIMIT, 6);
    expect(throttle(500, 100e3, 104.5)).toBe(67);
    expect(boosters(-1, 0).F).toBe(0);
    expect(boosters(BOOST_S, 0).F).toBe(0);
    expect(mainEngines(0, 0)).toEqual({ F: 0, flow: 0 });
    // (at the sea's level, an engine's nozzle loses a fifth of its thrust)
    expect(mainEngines(100, 101325).F / mainEngines(100, 0).F).toBeCloseTo(0.798, 2);
  });
});
