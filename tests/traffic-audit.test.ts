import { expect, test } from "bun:test";
import { TrafficAudit } from "../src/traffic/audit";

test("audit disabled witness and one accepted sample per aircraft/second", () => {
  const a = new TrafficAudit();
  expect(a.wants("A", 10)).toBe(false);
  expect(a.drain().frames).toEqual([]);
  a.toggle(true);
  expect(a.wants("A", 10.1)).toBe(true);
  a.publish({ id: "A", phase: "injected-wrong-departure" });
  expect(a.wants("A", 10.9)).toBe(false);
  expect(a.wants("B", 10.9)).toBe(true);
  expect(a.wants("A", 11)).toBe(true);
  expect(a.drain().frames).toEqual([{ id: "A", phase: "injected-wrong-departure" }]);
  expect(a.drain().frames).toEqual([]);
  a.toggle(false);
  expect(a.wants("A", 12)).toBe(false);
});

test("audit bounded queue reports loss and reset clears it", () => {
  const a = new TrafficAudit();
  a.toggle(true);
  for (let i = 0; i < 4100; i++) a.publish(i);
  const r = a.drain();
  expect(r.dropped).toBe(4);
  expect(r.frames.length).toBe(4096);
  expect(r.frames[0]).toBe(4);
  a.toggle(true);
  expect(a.drain().dropped).toBe(0);
});

test("departure phase survives a level vertical-rate report after rotation", async () => {
  const { phaseOf } = await import("../src/traffic/runway-phase");
  const state = { gnd: false, over: 5, vu: 0, gs: 80, acc: 0, rwy: null, onAxis: 0 };
  expect(phaseOf(state, "takeoff")).toBe("climb");
  expect(phaseOf(state, "climb")).toBe("climb");
  expect(phaseOf({ ...state, vu: -3 }, "climb")).toBe("approach");
});
