// PLAN-RENDU-VIDEO-AAA RV7 — a recording's frames (studio/recording.ts): the settings kept as their changes, the clock, the cursor
// that plays them at a film's rate, the poses interpolated between two frames (angles the short way, none across a change of place).
import { expect, test } from "bun:test";
import { REC_MAX_S, Recorder, RecordingCursor, settingsBetween } from "../src/studio/recording";
import type { Settings } from "../src/settings";

const S = (o: Record<string, unknown>) => o as unknown as Settings;

function record(frames: { dt: number; s: Record<string, unknown> }[]) {
  const R = new Recorder<number, null>();
  R.start({ craft: "f35", place: "Toulon" });
  frames.forEach((f, k) => R.push(f.dt, { settings: S(f.s), time: k * 10, r: k, info: null, trail: null }));
  return R.stop("test")!;
}

test("the first frame keeps every setting, the next only their changes (functions left out)", () => {
  const rec = record([
    { dt: 0, s: { yaw: 10, fov: 60, anchor: "earth", target: { a: 1 }, fn: () => 1 } },
    { dt: 0.1, s: { yaw: 20, fov: 60, anchor: "earth", target: { a: 1 }, fn: () => 1 } },
    { dt: 0.1, s: { yaw: 20, fov: 50, anchor: "earth", target: { a: 2 }, fn: () => 1 } },
  ]);
  expect(Object.keys(rec.frames[0]!.set).sort()).toEqual(["anchor", "fov", "target", "yaw"]);
  expect(rec.frames[1]!.set).toEqual({ yaw: 20 } as Partial<Settings>);
  expect(rec.frames[2]!.set).toEqual({ fov: 50, target: { a: 2 } } as unknown as Partial<Settings>);
  expect(rec.seconds).toBeCloseTo(0.2, 9);
  expect(rec.name).toBe("test");
  expect(rec.craft).toBe("f35");
});

test("a setting's object changed in place after the frame is still seen as changed (the recorder keeps its own copy)", () => {
  const R = new Recorder<number, null>();
  R.start({ craft: null, place: "" });
  const target = { a: 1 };
  R.push(0, { settings: S({ target }), time: 0, r: 0, info: null, trail: null });
  target.a = 2;
  R.push(0.1, { settings: S({ target }), time: 0, r: 1, info: null, trail: null });
  const rec = R.stop()!;
  expect((rec.frames[0]!.set as Record<string, { a: number }>).target!.a).toBe(1);
  expect((rec.frames[1]!.set as Record<string, { a: number }>).target!.a).toBe(2);
});

test("too short is nothing; a long pause counts a second at most; ten minutes at most", () => {
  const R = new Recorder<number, null>();
  R.start({ craft: null, place: "" });
  R.push(0, { settings: S({}), time: 0, r: 0, info: null, trail: null });
  expect(R.stop()).toBeNull();
  R.start({ craft: null, place: "" });
  R.push(0, { settings: S({}), time: 0, r: 0, info: null, trail: null });
  R.push(30, { settings: S({}), time: 0, r: 0, info: null, trail: null });
  expect(R.seconds).toBe(1);
  let ok = true;
  for (let k = 0; k < REC_MAX_S + 5 && ok; k++) ok = R.push(1, { settings: S({}), time: 0, r: 0, info: null, trail: null });
  expect(ok).toBe(false);
  expect(R.full).toBe(true);
});

test("the cursor: the frames about a time, how far between, the settings in full at both — forward and back", () => {
  const rec = record([
    { dt: 0, s: { yaw: 0, fov: 60 } },
    { dt: 0.1, s: { yaw: 10, fov: 60 } },
    { dt: 0.1, s: { yaw: 20, fov: 40 } },
  ]);
  const c = new RecordingCursor(rec);
  let at = c.at(0.05);
  expect(at.i).toBe(0);
  expect(at.u).toBeCloseTo(0.5, 9);
  expect(at.sa).toEqual({ yaw: 0, fov: 60 } as Partial<Settings>);
  expect(at.sb).toEqual({ yaw: 10, fov: 60 } as Partial<Settings>);
  at = c.at(0.15);
  expect(at.i).toBe(1);
  expect(at.sb).toEqual({ yaw: 20, fov: 40 } as Partial<Settings>);
  // (back: begun again from the first frame)
  at = c.at(0);
  expect(at.sa).toEqual({ yaw: 0, fov: 60 } as Partial<Settings>);
  // (past the end: the last frame, still)
  at = c.at(9);
  expect(at.i).toBe(2);
  expect(at.u).toBe(0);
  expect(at.sa.fov).toBe(40);
});

test("between two frames: the numbers placing the view interpolated, the angles the short way, nothing across a change of place", () => {
  const keys = ["yaw", "r", "fov"];
  const a = { anchor: "earth", shipMount: "cockpit", yaw: 350, r: 100, fov: 60 } as unknown as Partial<Settings>;
  const b = { anchor: "earth", shipMount: "cockpit", yaw: 10, r: 200, fov: 40 } as unknown as Partial<Settings>;
  const m = settingsBetween(a, b, 0.5, keys) as Record<string, number>;
  expect(((m.yaw! % 360) + 360) % 360).toBeCloseTo(0, 9);
  expect(m.r).toBeCloseTo(150, 9);
  expect(m.fov).toBeCloseTo(50, 9);
  // (a key not listed: the first frame's)
  expect((settingsBetween(a, b, 0.5, ["yaw"]) as Record<string, number>).r).toBe(100);
  // (the mount changed between them: the first frame as it was, no view half-way between two mounts)
  const c = { ...b, shipMount: "chase" } as Partial<Settings>;
  expect(settingsBetween(a, c, 0.5, keys)).toBe(a);
  const e = { ...b, anchor: "moon" } as unknown as Partial<Settings>;
  expect(settingsBetween(a, e, 0.5, keys)).toBe(a);
});

test("whL is a place along the wormhole: interpolated on one side, never across the throat (the film's jitter, 4 Dec)", () => {
  // (our universe: the anchor the wormhole, ℓ changing every frame of a flight — the probe's recording at Chamonix)
  const a = { anchor: "wormhole", whL: -9.349323522896867, motion: "geodesic", rotation: "free", shipMount: "cockpit", azimuth: -170.1 };
  const b = { ...a, whL: -9.349323518686809, azimuth: -170.0 };
  const m = settingsBetween(a as never, b as never, 0.5, ["whL", "azimuth"]) as Record<string, number>;
  expect(m.whL).toBeCloseTo(-9.349323520791838, 14);
  expect(m.azimuth).toBeCloseTo(-170.05, 9);
  // (across the throat: no view between the two sides)
  const c = { ...b, whL: 0.5 };
  expect(settingsBetween(a as never, c as never, 0.5, ["whL", "azimuth"])).toBe(a as never);
});

test("a whL of NaN (far from the wormhole) is the same place in both frames: the view interpolated (the film's jitter, 4 Dec)", () => {
  const a = { anchor: "hole", whL: Number.NaN, shipMount: "cockpit", azimuth: -170.1, distance: 100 } as unknown as Partial<Settings>;
  const b = { ...a, azimuth: -170.0, distance: 102 } as unknown as Partial<Settings>;
  const m = settingsBetween(a, b, 0.5, ["azimuth", "distance", "whL"]) as Record<string, number>;
  expect(m.azimuth).toBeCloseTo(-170.05, 9);
  expect(m.distance).toBeCloseTo(101, 9);
  expect(Number.isNaN(m.whL)).toBe(true);
});
