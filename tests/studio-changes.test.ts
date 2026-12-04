// PLAN-RENDU-VIDEO-AAA RV7 — records kept by their changes (studio/changes.ts): the A320's moving parts and deck, the displays' data, the
// PCD's pages. A frame keeps the keys that moved; the film's reader rebuilds each record at a frame, its revision telling a change.
import { expect, test } from "bun:test";
import { type Changes, ChangesReader, ChangesWriter } from "../src/studio/changes";

test("only what moved is kept; the record rebuilt at each frame, forward and after a step back", () => {
  const W = new ChangesWriter();
  const live = { flap: 0, gear: 1, light: "on", fn: () => 1 } as Record<string, unknown>;
  const frames: (Record<string, Changes> | undefined)[] = [];
  frames.push(W.take({ a320: live, pcd: null }));
  // (the live record changed in place: the writer kept copies)
  live.flap = 0.5;
  frames.push(W.take({ a320: live, pcd: null }));
  frames.push(W.take({ a320: live, pcd: null }));
  delete live.light;
  frames.push(W.take({ a320: live, pcd: { pages: ["TSD", "FCR"] } }));
  frames.push(W.take({ a320: null, pcd: { pages: ["TSD", "FCR"] } }));
  expect(frames[0]).toEqual({ a320: { flap: 0, gear: 1, light: "on" }, pcd: null });
  expect(frames[1]).toEqual({ a320: { flap: 0.5 } });
  expect(frames[2]).toBeUndefined();
  expect(frames[3]!.a320).toEqual({ light: undefined });
  expect(frames[4]).toEqual({ a320: null });
  const R = new ChangesReader((i) => frames[i]);
  expect(R.to(0).get("a320")).toEqual({ flap: 0, gear: 1, light: "on" });
  expect(R.to(2).get("a320")).toEqual({ flap: 0.5, gear: 1, light: "on" });
  expect(R.rev("a320")).toBe(1);
  expect(R.rev("pcd")).toBe(0);
  expect(R.to(3).get("a320")).toEqual({ flap: 0.5, gear: 1 });
  expect(R.get("pcd")).toEqual({ pages: ["TSD", "FCR"] });
  expect(R.rev("pcd")).toBe(3);
  expect(R.to(4).get("a320")).toBeNull();
  // (a step back: begun again from the first)
  expect(R.to(1).get("a320")).toEqual({ flap: 0.5, gear: 1, light: "on" });
  expect(R.get("pcd")).toBeNull();
});

test("a small object changed inside: kept whole, a copy (the live one changed later leaves the recording as it was)", () => {
  const W = new ChangesWriter();
  const eots = { fov: "W", zoom: 30 };
  const a = W.take({ pcdView: { eots, range: 20 } })!;
  eots.zoom = 10;
  const b = W.take({ pcdView: { eots, range: 20 } })!;
  expect(a.pcdView).toEqual({ eots: { fov: "W", zoom: 30 }, range: 20 });
  expect(b.pcdView).toEqual({ eots: { fov: "W", zoom: 10 } });
  eots.zoom = 2;
  expect((b.pcdView as { eots: { zoom: number } }).eots.zoom).toBe(10);
});
