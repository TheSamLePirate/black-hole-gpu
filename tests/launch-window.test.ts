import { describe, expect, test } from "bun:test";
import { AHEAD, LOOK, launchWindow, launchWindows, type V3, waitRate, type WindowWorld } from "../src/launch/window";

// The launch window to a station (src/launch/window.ts): on a made-up Earth — a pad at a latitude turning once a sidereal day, a station on
// a circular orbit whose plane drifts —, the instants found against the geometry itself.

const D = Math.PI / 180;
const DAY = 86_164;
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** a station `inc`° tilted, `period` s a turn, its node going west 5° a day, `u0`° along at 0 */
function world(lat: number, inc: number, u0 = 0, period = 5570): WindowWorld {
  return {
    pole: [0, 0, 1],
    pad: (s) => {
      const a = (2 * Math.PI * s) / DAY;
      return [Math.cos(lat * D) * Math.cos(a), Math.cos(lat * D) * Math.sin(a), Math.sin(lat * D)];
    },
    station: (s) => {
      const u = u0 * D + (2 * Math.PI * s) / period,
        o = (-5 * D * s) / 86_400;
      const n: V3 = [Math.cos(o), Math.sin(o), 0],
        m: V3 = [-Math.sin(o) * Math.cos(inc * D), Math.cos(o) * Math.cos(inc * D), Math.sin(inc * D)];
      const at = (c: number, k: number) => [0, 1, 2].map((i) => c * n[i]! + k * m[i]!) as V3;
      return { x: at(Math.cos(u), Math.sin(u)), v: at(-Math.sin(u), Math.cos(u)) };
    },
  };
}

describe("the launch window", () => {
  test("once a day, the pad in the orbit's plane, on the way north-east", () => {
    const w = world(28.6, 51.6);
    const all = launchWindows(w, 600);
    expect(all.length).toBeWithin(5, 8);
    for (const q of all) {
      const st = w.station(q.in)!,
        N = cross(st.x, st.v),
        up = w.pad(q.in);
      expect(Math.abs(dot(up, N))).toBeLessThan(1e-4);
      expect(cross(N, up)[2]).toBeGreaterThan(0);
      expect(q.in).toBeWithin(600, 600 + LOOK + 600);
      // (the station's angle ahead, by its own place)
      const a = (Math.atan2(dot(st.x, cross(N, up)), dot(st.x, up)) / D + 360) % 360;
      expect(q.ahead).toBeCloseTo(a, 6);
    }
    // (a sidereal day apart, less the plane's drift: some twenty minutes)
    for (let i = 1; i < all.length; i++) expect(all[i]!.in - all[i - 1]!.in).toBeWithin(84_500, 85_500);
  });
  test("the first with the station within reach ahead, whatever its place at the start", () => {
    for (let u0 = 0; u0 < 360; u0 += 30) {
      const w = world(28.6, 51.6, u0);
      const q = launchWindow(w, 540)!;
      expect(q.ahead).toBeWithin(AHEAD[0], AHEAD[1] + 1e-9);
      const before = launchWindows(w, 540).filter((x) => x.in < q.in);
      expect(before.every((x) => x.ahead < AHEAD[0] || x.ahead > AHEAD[1])).toBe(true);
    }
  });
  test("none within reach: the least far ahead; a plane that never passes over the pad, a station not known: none", () => {
    // (a station turning with the days: the same angle ahead at each window)
    const locked = world(28.6, 51.6, 0);
    const all = launchWindows(locked, 0);
    const still: WindowWorld = {
      ...locked,
      station: (s) => {
        const st = locked.station(s)!;
        const N = cross(st.x, st.v),
          up = locked.pad(s);
        const f = cross(N, up),
          l = Math.hypot(...f);
        const way = f.map((x) => x / l) as V3;
        const k = cross(way, N);
        const a = 200 * D;
        const x = [0, 1, 2].map((i) => Math.cos(a) * k[i]! + Math.sin(a) * way[i]!) as V3;
        return { x, v: cross(N, x) };
      },
    };
    expect(launchWindow(still, 0)!.ahead).toBeCloseTo(200, 0);
    expect(all.length).toBeGreaterThan(0);
    expect(launchWindow(world(60, 51.6), 0)).toBeNull();
    expect(launchWindow({ ...locked, station: () => null }, 0)).toBeNull();
    // (known every ten minutes only: its window to within them)
    const now_and_then = launchWindows({ ...locked, station: (s) => (s % 600 ? null : locked.station(s)) }, 0);
    expect(now_and_then.length).toBe(all.length);
    now_and_then.forEach((q, i) => expect(q.in - all[i]!.in).toBeWithin(0, 600));
  });
  test("the wait's pace: real time at its end, a day in ten seconds at most", () => {
    expect(waitRate(0)).toBe(1);
    expect(waitRate(2)).toBe(1);
    expect(waitRate(300)).toBe(100);
    expect(waitRate(1e6)).toBe(8640);
  });
});
