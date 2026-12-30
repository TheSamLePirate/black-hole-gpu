import { expect, test } from "bun:test";
import { type Arm, doubts, figures, type Row } from "./e2e/lib/screen-copy";

// The arithmetic of the displays' copy probe (tests/e2e/lib/screen-copy.ts) on made-up windows (no measure here): a way's figures over its
// windows, and what the probe refuses — an injected wait not seen, twice the same found different, a place still loading, no copy at all.

const row = (arm: Arm, copy: number, o: Partial<Row> = {}): Row => ({
  round: 0,
  arm,
  ms: 1000,
  frames: 50,
  images: 40,
  gaps: Array(50).fill(20),
  copies: Array(10).fill(copy),
  second: [],
  sends: 10,
  sendMs: 10 * copy + 1,
  work: 250,
  px: 2_000_000,
  pending: { compiles: 0, tiles: 0 },
  ...o,
});

test("a way's figures: its windows together", () => {
  const [f] = figures([row("asis", 2), row("asis", 4, { round: 1, ms: 3000, frames: 150 })]);
  expect(f).toMatchObject({ arm: "asis", windows: 2, copyMean: 3, copyP50: 4, copiesPerS: 5, mpxPerS: 1, fps: 50, gapP50: 20 });
  // (60 ms of copies in 4 s; over 200 frames)
  expect(f!.share).toBeCloseTo(0.015, 9);
  expect(f!.copyPerFrame).toBeCloseTo(0.3, 9);
  expect(f!.sendPerFrame).toBeCloseTo(0.31, 9);
  expect(f!.work).toBeCloseTo(2.5, 9);
});

test("believed when the wait is seen and the same way twice alike", () => {
  expect(doubts([row("asis", 0.3), row("again", 0.35), row("wait", 12.3)], 12)).toEqual([]);
  expect(doubts([row("asis", 12), row("again", 13), row("wait", 24)], 12)).toEqual([]);
});

test("doubted: a wait unseen, an A/A apart, a place still loading, no copy", () => {
  expect(doubts([row("asis", 0.3), row("again", 0.3), row("wait", 0.3)], 12)).toHaveLength(1);
  expect(doubts([row("asis", 0.3), row("again", 0.6), row("wait", 12.3)], 12)).toHaveLength(1);
  expect(doubts([row("asis", 0.3, { pending: { compiles: 1, tiles: 0 } }), row("again", 0.3), row("wait", 12.3)], 12)).toHaveLength(1);
  expect(doubts([row("asis", 0, { copies: [] }), row("again", 0), row("wait", 12)], 12)).toEqual([
    "no copy seen: the displays are not being drawn",
  ]);
  expect(doubts([row("asis", 0.3)], 12)).toHaveLength(2);
});
