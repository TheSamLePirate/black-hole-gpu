import { expect, test } from "bun:test";
import { hudShown } from "../src/ui/hud/declutter";
import { type FlightPhase, type PhaseInput, PhaseWatcher, phaseOf } from "../src/game/phase";

const ph = (mode: FlightPhase["mode"], stage: FlightPhase["stage"]): FlightPhase => ({ mode, control: "manual", stage, detail: "" });

test("each phase draws what has meaning there", () => {
  // (no phase yet: nothing withheld)
  expect(Object.values(hudShown(null)).every(Boolean)).toBe(true);
  const orbit = hudShown(ph("flight", "orbit"));
  expect([orbit.markers, orbit.future, orbit.burn, orbit.horizon]).toEqual([true, true, true, true]);
  expect([orbit.bank, orbit.airData]).toEqual([false, false]);
  const fin = hudShown(ph("flight", "approach"));
  expect([fin.runway, fin.airData, fin.horizon, fin.bank]).toEqual([true, true, true, true]);
  expect([fin.markers, fin.future, fin.burn, fin.impact]).toEqual([false, false, false, false]);
  const ground = hudShown(ph("landed", "ground"));
  expect([ground.heading, ground.horizon, ground.markers, ground.impact]).toEqual([true, true, false, false]);
  const docking = hudShown(ph("flight", "docking"));
  expect([docking.dock, docking.markers, docking.horizon, docking.future]).toEqual([true, true, false, false]);
  const hole = hudShown(ph("flight", "kerr"));
  expect([hole.relativity, hole.markers, hole.horizon]).toEqual([true, true, false]);
});

test("docked, the approach over: what is shown where it flies, as undocked — by the hole the clocks, about a world the horizon and the path", () => {
  const x: PhaseInput = {
    ...{ piloting: true, cinematic: null, offline: false, landed: false, docked: true, hold: "none", auto: "none", entry: null },
    ...{ inAir: false, status: "bound" },
  };
  for (const status of ["bound", "orbit", "escape", "suborbital", "throat"]) {
    const [docked, free] = [phaseOf({ ...x, status }), phaseOf({ ...x, status, docked: false })];
    expect(docked).toMatchObject({ mode: "docked", stage: "docking" });
    expect(hudShown(docked)).toEqual(hudShown(free));
  }
  expect(hudShown(phaseOf(x)).relativity).toBe(true);
  // (the autopilot on its way to a port, docked to another already: the port's own sorting)
  expect(hudShown(phaseOf({ ...x, auto: "dock" })).relativity).toBe(false);
  // (carried from the orbit into the hole's: the HUD's phase follows, nothing told)
  const told: string[] = [];
  const W = new PhaseWatcher((_, to) => void told.push(to.stage ?? ""));
  W.update(phaseOf({ ...x, status: "orbit" }), 0);
  const kept = W.current;
  W.update(phaseOf(x), 10);
  expect([told.length, kept === W.current, hudShown(kept).relativity]).toEqual([1, true, true]);
});
