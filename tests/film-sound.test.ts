import { expect, test } from "bun:test";
import { FilmTape, levelOf, tapeCalls, tapeStops, wavOf } from "../src/audio/film-sound";

// A film's sound taped frame by frame (docs/PLAN-VIDEOS-PROMO.md PV3): only the pass after a captured frame's step tapes, the
// continuous calls one state a frame, the beeps and alerts left out; the offline render's stops on its quantum; the WAV written.

test("the tape: a captured frame's pass alone, one state a frame, the game's own sounds only", () => {
  const T = new FilmTape();
  // (before any step: the loop's passes tape nothing)
  T.pass();
  T.rec("update", [{ throttle: 0.1 }]);
  expect(T.recs).toHaveLength(0);
  // (a pre-roll's step: played unseen, not taped)
  T.stepped(false);
  T.pass();
  T.rec("update", [{ throttle: 0.2 }]);
  expect(T.recs).toHaveLength(0);
  // (a captured frame: its pass tapes — the last update of the pass kept, the events each, the beeps out, the gun without its warning)
  T.stepped(true);
  T.pass();
  const s = { throttle: 0.5 };
  T.rec("update", [s]);
  s.throttle = 0.9; // (copied when taped: the caller's object changed after)
  T.rec("update", [{ throttle: 0.6 }]);
  T.rec("play", ["sas-on", 0]);
  T.rec("play", ["transonic", 0]);
  T.rec("boomAt", [0.8, 0.1]);
  T.rec("combatFrame", [true, true]);
  expect(T.taken).toBe(1);
  expect(T.recs.map((r) => [r.f, r.m])).toEqual([
    [0, "update"],
    [0, "play"],
    [0, "boomAt"],
    [0, "combatFrame"],
  ]);
  expect(T.recs[0]!.a[0]).toEqual({ throttle: 0.6 });
  expect(T.recs[1]!.a[0]).toBe("transonic");
  expect(T.recs[3]!.a).toEqual([true, false]);
  // (the passes the film holds after it, and a frame drawn again over the same step: nothing more)
  T.pass();
  T.rec("update", [{ throttle: 0.7 }]);
  T.pass();
  expect(T.recs).toHaveLength(4);
  // (the next captured frame: index 1)
  T.stepped(true);
  T.pass();
  T.rec("update", [{ throttle: 0.8 }]);
  expect(T.taken).toBe(2);
  expect([...T.frames().keys()]).toEqual([0, 1]);
  // (a call that cannot be copied — a function in it — dropped, not thrown)
  T.rec("craftFrame", [null, { toEar: () => 0 }, 0.04]);
  expect(T.recs).toHaveLength(5);
});

test("RM12 — a film whose rate changes shot to shot: each frame at its own time, the length its frames' summed", () => {
  // (two frames at 24 i/s, a pre-roll, then three at 32 i/s — the game's rate measured at the next shot —, one sub-image (RV6) taped
  // into its frame: no time of its own)
  const T = new FilmTape();
  for (const dt of [1 / 24, 1 / 24]) {
    T.stepped(true, false, dt);
    T.pass();
    T.rec("update", [{ f: T.taken }]);
  }
  T.stepped(false, false, 1 / 32);
  T.pass();
  for (const dt of [1 / 32, 1 / 32, 1 / 32]) {
    T.stepped(true, false, dt);
    T.pass();
    T.rec("update", [{ f: T.taken }]);
  }
  T.stepped(true, true, 1 / 64);
  T.pass();
  expect(T.taken).toBe(5);
  const at = tapeCalls(T, 24).map((c) => c.t);
  expect(at.map((t) => Math.round(t * 1e6) / 1e6)).toEqual(
    [0, 1 / 24, 2 / 24, 2 / 24 + 1 / 32, 2 / 24 + 2 / 32].map((t) => Math.round(t * 1e6) / 1e6),
  );
  expect(T.seconds(24)).toBeCloseTo(2 / 24 + 3 / 32, 9);
  // (negative witness: steps that do not say their length — a recording's, the Studio's — keep the index's time at the film's rate)
  const U = new FilmTape();
  for (let k = 0; k < 3; k++) {
    U.stepped(true);
    U.pass();
    U.rec("update", [{ k }]);
  }
  expect(tapeCalls(U, 25).map((c) => c.t)).toEqual([0, 1 / 25, 2 / 25]);
  expect(U.seconds(25)).toBeCloseTo(3 / 25, 9);
});

test("the offline render's stops: each frame's time on the 128-sample quantum", () => {
  const S = tapeStops([0, 1, 2, 24], 24, 48000);
  const times = [...S.keys()];
  expect(times[0]).toBe(0);
  // (1/24 s = 2000 samples → 15.625 quanta: rounded to 16, 2048 samples)
  expect(times[1]! * 48000).toBeCloseTo(2048, 6);
  expect(times[3]! * 48000).toBeCloseTo(48000, 0);
  for (const t of times) expect(Math.abs(t * 48000 - Math.round((t * 48000) / 128) * 128)).toBeLessThan(1e-6);
  // (two frames within one quantum — 1 000 i/s at 48 kHz, 48 samples apart — share a stop)
  const fast = tapeStops([0, 1], 1000, 48000);
  expect([...fast.values()]).toEqual([[0, 1]]);
});

test("the WAV: 16-bit PCM, its channels interleaved, clipped; its levels", () => {
  const L = new Float32Array([0, 0.5, -1, 2]);
  const R = new Float32Array([0, -0.5, 1, -2]);
  const w = wavOf([L, R], 48000);
  const b = new DataView(w.buffer);
  expect(String.fromCharCode(...w.subarray(0, 4))).toBe("RIFF");
  expect(String.fromCharCode(...w.subarray(8, 12))).toBe("WAVE");
  expect(b.getUint16(22, true)).toBe(2);
  expect(b.getUint32(24, true)).toBe(48000);
  expect(b.getUint32(40, true)).toBe(4 * 2 * 2);
  expect(w.length).toBe(44 + 16);
  expect(b.getInt16(44 + 4, true)).toBe(16383);
  expect(b.getInt16(44 + 6, true)).toBe(-16384);
  expect(b.getInt16(44 + 12, true)).toBe(0x7fff);
  expect(b.getInt16(44 + 14, true)).toBe(-0x8000);
  const lv = levelOf([L, R]);
  expect(lv.peakDb).toBeCloseTo(20 * Math.log10(2), 6);
  expect(levelOf([new Float32Array(8)]).peakDb).toBe(-Infinity);
});
