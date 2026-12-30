import { describe, expect, test } from "bun:test";
import type { PadState } from "../src/gamepad";
import { MapPad } from "../src/input/mappad";

// A gamepad over the full-screen map (docs/PLAN-CARTES-AAA.md C8): what the map takes, what the craft keeps.
const pad = (o: { held?: number[]; look?: [number, number]; actions?: PadState["actions"]; zoom?: number } = {}): PadState => ({
  move: [0.4, -0.2, 0, 0.1],
  look: o.look ?? [0, 0],
  zoom: o.zoom ?? 0,
  fast: false,
  actions: o.actions ?? [],
  active: true,
  id: "test",
  held: Array.from({ length: 17 }, (_, i) => (o.held ?? []).includes(i)),
  values: Array.from({ length: 17 }, (_, i) => ((o.held ?? []).includes(i) ? 1 : 0)),
});

describe("the pad over the map", () => {
  test("the right stick and the cross are the map's; the left stick, the bumpers and the triggers fly on", () => {
    const m = new MapPad();
    const o = m.step(pad({ look: [0.5, -0.3], zoom: 1, held: [4, 7, 12], actions: ["dpadUp", "settings"] }));
    expect(o.pan).toEqual([0.5, -0.3]);
    expect(o.zoom).toBe(1);
    expect(o.rest.look).toEqual([0, 0]);
    expect(o.rest.zoom).toBe(0);
    expect(o.rest.move).toEqual([0.4, -0.2, 0, 0.1]);
    // (LB and RT held for the craft; the cross not; Start still the pause)
    expect([o.rest.held![4], o.rest.held![7], o.rest.held![12]]).toEqual([true, true, false]);
    expect(o.rest.values![7]).toBe(1);
    expect(o.rest.actions).toEqual(["settings"]);
  });

  test("a press is told once; one held as the map opens is not a press", () => {
    const m = new MapPad();
    expect(m.step(pad({ held: [0] })).pressed).toEqual([]);
    expect(m.step(pad({ held: [0] })).pressed).toEqual([]);
    expect(m.step(pad()).pressed).toEqual([]);
    expect(m.step(pad({ held: [0, 15] })).pressed).toEqual(["pick", "next"]);
    expect(m.step(pad({ held: [0, 15] })).pressed).toEqual([]);
    m.reset();
    expect(m.step(pad({ held: [1] })).pressed).toEqual([]);
  });

  test("given to the onboard computer: the cross moves there, zooms nothing, and repeats once held; the map's again, it does not", () => {
    const m = new MapPad();
    m.step(pad());
    m.panel = true;
    const down = () => m.step(pad({ held: [13], zoom: -1, look: [0.2, 0] }), 0.05);
    const first = down();
    expect([first.pressed, first.zoom, first.pan]).toEqual([["down"], 0, [0.2, 0]]);
    let n = 0;
    for (let i = 0; i < 7; i++) n += down().pressed.length;
    expect(n).toBe(0);
    for (let i = 0; i < 20; i++) n += down().pressed.length;
    // (1 s more held: 9 to 12 repeats)
    expect(n).toBeGreaterThanOrEqual(9);
    expect(n).toBeLessThanOrEqual(12);
    m.panel = false;
    for (let i = 0; i < 20; i++) expect(down().pressed).toEqual([]);
    m.panel = true;
    m.reset();
    expect(m.panel).toBe(false);
  });

  test("the craft's button never fires while the map has it: A drops nothing", () => {
    const m = new MapPad();
    m.step(pad());
    const o = m.step(pad({ held: [0, 1, 2, 3], actions: ["focus", "gravity", "auto", "rotation"] }));
    expect(o.pressed).toEqual(["pick", "back", "me", "tablet"]);
    expect(o.rest.actions).toEqual([]);
    expect(o.rest.held!.some(Boolean)).toBe(false);
  });
});
