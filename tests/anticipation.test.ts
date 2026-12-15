import { expect, test } from "bun:test";
import { AnticipationQueue } from "../src/load/anticipation";

// PLAN-REGLAGES-MACHINES B3 — the kernels' anticipation queue (src/load/anticipation.ts): each key asked ahead, by whom, and what
// became of it — in time, late, wasted. Witnesses: each outcome seen when it happens (positive), nothing counted on a queue left
// alone (negative).

test("negative: nothing asked — nothing counted, nothing wanted", () => {
  const q = new AnticipationQueue();
  for (let t = 0; t < 1000; t += 16) q.frame(t, 42, () => true);
  const r = q.report();
  expect([r.asked, r.inTime, r.late, r.wasted, r.wanted]).toEqual([0, 0, 0, 0, 0]);
});

test("in time: asked, ready at 5 s, the camera's at 20 s — its head start 15 s; it leaves the queue", () => {
  const q = new AnticipationQueue();
  expect(q.ask("voyage", 7, 0)).toBe(true);
  expect(q.ask("title", 7, 10)).toBe(false); // (one entry a key)
  expect(q.has(7)).toBe(true);
  let ready = false;
  for (let t = 0; t <= 20_000; t += 100) {
    if (t === 5000) ready = true;
    q.frame(t, t >= 20_000 ? 7 : 1, () => ready);
  }
  const r = q.report();
  expect(r.inTime).toBe(1);
  expect(r.headStartMs).toBe(15_000);
  expect(r.bySource.voyage).toEqual({ asked: 1, inTime: 1, late: 0, wasted: 0 });
  expect(q.has(7)).toBe(false);
});

test("late: the camera reached the key before its kernel — counted late", () => {
  const q = new AnticipationQueue();
  q.ask("ahead", 9, 0);
  q.frame(100, 9, () => false);
  const r = q.report();
  expect([r.inTime, r.late, r.wasted]).toEqual([0, 1, 0]);
});

test("wasted: ready, then dropped unused — a compile for nothing; dropped before ready — not counted wasted", () => {
  const q = new AnticipationQueue();
  q.ask("title", 1, 0);
  q.ask("title", 2, 0);
  q.ask("voyage", 3, 0);
  q.frame(100, 0, (k) => k === 1);
  q.drop("title", 200);
  const r = q.report();
  expect(r.wasted).toBe(1);
  expect(r.wanted).toBe(1);
  expect(q.has(3)).toBe(true);
  expect(q.has(1) || q.has(2)).toBe(false);
  q.drop("all", 300);
  expect(q.report().wanted).toBe(0);
});

test("drop keeps the key in use (`except`)", () => {
  const q = new AnticipationQueue();
  q.ask("calibration", 5, 0);
  q.ask("calibration", 6, 0);
  q.drop("calibration", 10, 5);
  expect(q.keys()).toEqual([5]);
});
