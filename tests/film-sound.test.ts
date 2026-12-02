import { expect, test } from "bun:test";
import { FilmTape, levelOf, tapeStops, wavOf } from "../src/audio/film-sound";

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
