// The Space Shuttle's flight deck's lamps (src/shuttle/decklights.ts, N32): each flood on its own switch and its own knob, each zone of legends
// on its own; the shader's lamps as many as the levels written for them.
import { describe, expect, test } from "bun:test";
import type { Props } from "../src/a320/rig";
import { DECK_LIGHT, DECK_LIGHTS, deckLights, figureLevels, LIGHTS_AT_START, lampLevels, legendLevels } from "../src/shuttle/decklights";

const L = "fdm/jsbsim/systems/light/";
const lit = (o: Record<string, number> = {}): Props => ({
  ...LIGHTS_AT_START,
  ...Object.fromEntries(Object.entries(o).map(([k, v]) => [L + k, v])),
});
/** the lamps a change moves, from all lit */
const moved = (f: (P: Props) => number[], o: Record<string, number>, from: Record<string, number> = {}) => {
  const a = f(lit(from));
  return f(lit({ ...from, ...o })).flatMap((v, i) => (v !== a[i] ? [i] : []));
};

describe("the floods", () => {
  test("as a flight begins: all lit but the seats', whose lamps light the console", () => {
    expect(lampLevels(lit())).toEqual([1, 1, 1, 1, 0, 0, 1, 1, 1, 1, 1, 1, 1]);
  });
  test("each on its own knob", () => {
    const own: [string, number[]][] = [
      ["cabinlight1r-intensity", [0, 1]],
      ["cabinlight2r-intensity", [2, 3]],
      ["cabinlight36r-intensity", [6]],
      ["cabinlight47r-intensity", [7]],
      ["cabinlight5-intensity", [8]],
      ["cabinlight8-intensity", [9]],
      ["cabinlight10r-intensity", [10]],
      ["cabinlight9r-intensity", [11]],
      ["cabinlight11r-intensity", [12]],
    ];
    for (const [k, i] of own) expect([k, moved(lampLevels, { [k]: 0.4 })]).toEqual([k, i]);
  });
  test("an overhead lamp goes from the console to its seat, or out", () => {
    expect(lampLevels(lit({ "cabinlight6-mode": 2 })).slice(4, 8)).toEqual([1, 0, 0, 1]);
    expect(lampLevels(lit({ "cabinlight6-mode": 1 })).slice(4, 8)).toEqual([0, 0, 0, 1]);
    expect(lampLevels(lit({ "cabinlight8-mode": 2 })).slice(4, 8)).toEqual([0, 1, 1, 0]);
  });
  test("a glareshield's: BRIGHT whatever its knob, OFF whatever its knob", () => {
    expect(lampLevels(lit({ "cabinlight1-mode": 2, "cabinlight1r-intensity": 0.1 })).slice(0, 4)).toEqual([1.3, 1.3, 1, 1]);
    expect(lampLevels(lit({ "cabinlight1-mode": 0 })).slice(0, 4)).toEqual([0, 0, 1, 1]);
  });
  test("a knob out of its range gives no more than full, no less than none", () => {
    expect(lampLevels(lit({ "cabinlight5-intensity": 7 }))[8]).toBe(1);
    expect(lampLevels(lit({ "cabinlight5-intensity": -1 }))[8]).toBe(0);
  });
});

describe("the legends and the counters", () => {
  test("each zone on its own knob, the left consoles on the cabin's alone", () => {
    const zones = ["panel-right", "overhead-left", "overhead-right", "instrument-overhead", "inst-left", "instrument-right"];
    [...zones, "aft-panel-center", "aft-panel-right"].forEach((k, i) =>
      expect([k, moved(legendLevels, { [`console-eff-norm-${k}`]: 0 })]).toEqual([k, [i + 1]]),
    );
    expect(legendLevels(lit())[0]).toBe(1);
  });
  test("the figures: the front's and the aft station's apart", () => {
    expect(figureLevels(lit({ "console-eff-numeric-intensity": 0.2 }))).toEqual({ fwd: 0.2, aft: 1 });
    expect(figureLevels(lit({ "console-eff-aft-numeric-norm": 0.5, "console-eff-norm-aft-instrument-center": 0.5 }))).toEqual({
      fwd: 1,
      aft: 0.25,
    });
  });
});

describe("what the shader reads", () => {
  test("its lamps are those written, its legends after them", async () => {
    const wgsl = await Bun.file(new URL("../src/shaders/ship.wgsl", import.meta.url).pathname).text();
    const lamps = wgsl.match(/const DECK_LAMPS = array<vec4f, (\d+)>\(([\s\S]*?)\);/)!;
    expect(Number(lamps[1])).toBe(lampLevels(lit()).length);
    expect(lamps[2]!.match(/vec4f\(/g)!.length).toBe(lampLevels(lit()).length);
    const words = Number(wgsl.match(/deckL: array<vec4f, (\d+)>/)![1]) * 4;
    const out = deckLights(lit());
    expect(out.length).toBe(words);
    expect(out.length).toBe(DECK_LIGHTS + 4);
    expect([...out.slice(16, 25)]).toEqual(legendLevels(lit()));
  });
  test("every property it starts with is one of its controls' (DECK_LIGHT)", () => {
    for (const k of Object.keys(LIGHTS_AT_START)) expect([k, DECK_LIGHT.test(k)]).toEqual([k, true]);
  });
});
