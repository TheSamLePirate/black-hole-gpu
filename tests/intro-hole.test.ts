import { expect, test } from "bun:test";
import { B_CRIT, bendTable, betaOf, cameraPhase, columnOf, NB, NV, ray } from "../src/intro/geodesic-table";
import { SequenceClock } from "../src/intro/painter";
import { type HolePose, holePose, IDLE_S, lean, pace, SLOW_S, titlePose, travelling } from "../src/intro/path";

// The intro's black hole (docs/PLAN-AVANT-JEU-AAA.md): its light paths against what general relativity says of them, its camera's path
// (no jump, whatever the moment the title takes it over), its clock when the player passes the sequence.

test("a ray far from the hole: Einstein's deflection, 4M/b, and its next term", () => {
  for (const b of [200, 1000]) {
    const bend = ray(b, 0.002).end - Math.PI;
    const exact = 4 / b + (15 * Math.PI) / (4 * b * b);
    expect(Math.abs(bend / exact - 1)).toBeLessThan(b === 1000 ? 0.002 : 0.004);
  }
});

test("the critical impact parameter, 3√3 M: just under it the ray falls in, just over it it comes out, after more and more turns", () => {
  const last = (b: number) => ray(b).u.at(-1);
  expect(last(B_CRIT * 0.9999)).toBe(0.5);
  expect(last(B_CRIT * 1.0001)).toBe(0);
  expect(ray(B_CRIT * 1.000001).end).toBeGreaterThan(ray(B_CRIT * 1.001).end + 3);
  // (witness: a Newtonian ray, u″ = −u, would sweep π exactly)
  expect(ray(B_CRIT * 1.5).end).toBeGreaterThan(Math.PI + 0.9);
});

test("the table: a column and back, every ray from infinity to its end, the camera's place on it", () => {
  for (const x of [0.02, 0.3, 0.499, 0.501, 0.7, 0.98]) expect(columnOf(betaOf(x))).toBeCloseTo(x, 6);
  const T = bendTable();
  for (const i of [0, 100, 255, 256, 400, NB - 1]) {
    expect(T.u[i]).toBe(0);
    expect(T.u[(NV - 1) * NB + i]).toBeCloseTo(i < NB / 2 ? 0.5 : 0, 5);
  }
  const rc = 40;
  const ph = cameraPhase(T, rc);
  for (const i of [30, 200, 300, 420]) {
    const v = (ph[i]! / T.end[i]!) * (NV - 1);
    const j = Math.floor(v);
    const u = T.u[j * NB + i]! + (T.u[(j + 1) * NB + i]! - T.u[j * NB + i]!) * (v - j);
    expect(1 / u).toBeCloseTo(rc, 1);
  }
});

const far = (a: HolePose, b: HolePose) =>
  Math.max(
    Math.abs(a.r - b.r) / 40,
    Math.abs(a.incl - b.incl) / 10,
    Math.abs(a.roll - b.roll) / 10,
    Math.abs(a.x - b.x),
    Math.abs(a.y - b.y),
    // (a brightness: up to 3 as the line opens)
    Math.abs(a.gain - b.gain) / 3,
    Math.abs(a.arc - b.arc),
    Math.abs(a.sky - b.sky),
  );

test("the camera: no jump from one image to the next, the title taking it over whenever it does", () => {
  for (const version of ["full", "short"] as const)
    for (const dockAt of [1.5, 6.4, 20])
      for (const aspect of [0.46, 1.6, 2.37]) {
        const at = (t: number) => holePose(t, version, t < dockAt ? null : t - dockAt, aspect);
        let worst = 0;
        for (let t = version === "short" ? 0.4 : 0; t < 26; t += 1 / 60) worst = Math.max(worst, far(at(t), at(t + 1 / 60)));
        expect(worst).toBeLessThan(0.045);
        // (arrived: the title's place, but for its slow breath)
        expect(far(at(25), titlePose(aspect))).toBeLessThan(0.16);
      }
});

test("the studio's line: at first the disk by its edge, none of the bent light; the hole whole when the name comes", () => {
  const line = holePose(1.8, "full", null, 1.6);
  expect(line.arc).toBe(0);
  expect(line.incl).toBeLessThan(1);
  const hole = holePose(6.4, "full", null, 1.6);
  expect(hole.arc).toBe(1);
  expect(hole.sky).toBe(1);
  expect(travelling(3, "full", null)).toBe(true);
  expect(travelling(30, "full", 20)).toBe(false);
  // (reduced motion: nothing travels, nothing breathes)
  expect(travelling(1, "still", 0.5)).toBe(false);
  expect(holePose(30, "still", 1, 1.6)).toEqual(holePose(90, "still", 1, 1.6));
});

test("the sequence passed: its clock hurries to the end, never backwards, and does not jump", () => {
  for (const passed of [300, 1500, 5900, 9000]) {
    const c = new SequenceClock(0, "full");
    let last = 0;
    for (let ms = 0; ms < 14_000; ms += 16) {
      if (ms >= passed) c.pass(ms);
      const t = c.at(ms);
      expect(t).toBeGreaterThanOrEqual(last);
      expect(t - last).toBeLessThan(0.16);
      last = t;
    }
    const d = new SequenceClock(0, "full");
    d.pass(passed);
    expect(d.at(passed + 1000)).toBeGreaterThanOrEqual(6);
  }
});

test("the pointer leans the camera a little, never far; none in the middle", () => {
  const p = holePose(30, "full", 20, 1.6);
  expect(lean(p, 0, 0)).toEqual(p);
  for (const [x, y] of [
    [1, 1],
    [-1, -1],
  ] as const)
    expect(far(lean(p, x, y), p)).toBeLessThan(0.2);
});

test("nobody there: its time slows to a stop and stays there; a move, and it runs again", () => {
  expect(pace(0)).toBe(1);
  expect(pace(IDLE_S)).toBe(1);
  expect(pace(IDLE_S + SLOW_S / 2)).toBeCloseTo(0.5, 5);
  expect(pace(IDLE_S + SLOW_S)).toBe(0);
  expect(pace(3600)).toBe(0);
});
