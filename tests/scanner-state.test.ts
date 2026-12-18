import { expect, test } from "bun:test";
import {
  applyGesture,
  isScanMode,
  SCAN_DOUBLE_MS,
  SCAN_HOLD_IN_MS,
  SCAN_HOLD_KEY_MS,
  SCAN_HOLD_OUT_MS,
  SCAN_MODES,
  SCAN_WAVE_MS,
  ScanGesture,
  Scanner,
  stepGesture,
} from "../src/scanner/state";

// PLAN-SCANNER-AAA SC0 — the scanner's state (scanner/state.ts): the pulse's life, the held scan's easing, the key's gestures. The
// sequences are the explorer's (tests/verify/scanner-explore.test.ts); here, the figures.

test("a pulse: its age over SCAN_WAVE_MS, then forgotten; its mode the one asked (kept for the next)", () => {
  const s = new Scanner();
  s.pulse(1000, "load");
  expect(s.mode).toBe("load");
  expect(s.view(1000).wave).toEqual({ k: 0, mode: "load" });
  expect(s.view(1000 + SCAN_WAVE_MS / 2).wave?.k).toBeCloseTo(0.5, 9);
  expect(s.view(1000 + SCAN_WAVE_MS / 2).active).toBe(true);
  expect(s.view(1000 + SCAN_WAVE_MS).wave).toBeNull();
  expect(s.wave).toBeNull();
  expect(s.view(1000 + SCAN_WAVE_MS).active).toBe(false);
  expect(s.pulses).toBe(1);
});

test("the held scan: eased in over SCAN_HOLD_IN_MS, out over SCAN_HOLD_OUT_MS; switched mid-way, from where it stood", () => {
  const s = new Scanner();
  expect(s.heldLevel(0)).toBe(0);
  s.hold(0, true, "topo");
  expect(s.mode).toBe("topo");
  expect(s.view(0).heldPhase).toBe("in");
  expect(s.heldLevel(SCAN_HOLD_IN_MS / 2)).toBeCloseTo(0.5, 9);
  expect(s.heldLevel(SCAN_HOLD_IN_MS)).toBe(1);
  expect(s.view(SCAN_HOLD_IN_MS).heldPhase).toBe("on");
  s.hold(SCAN_HOLD_IN_MS, false);
  expect(s.view(SCAN_HOLD_IN_MS).heldPhase).toBe("out");
  expect(s.heldLevel(SCAN_HOLD_IN_MS + SCAN_HOLD_OUT_MS / 2)).toBeCloseTo(0.5, 9);
  expect(s.heldLevel(SCAN_HOLD_IN_MS + SCAN_HOLD_OUT_MS)).toBe(0);
  expect(s.view(SCAN_HOLD_IN_MS + SCAN_HOLD_OUT_MS).heldPhase).toBeNull();
  // (on again half-way out: from 0.5, not from 0 — no jump)
  const t = 10_000;
  s.hold(t, true);
  s.hold(t + SCAN_HOLD_IN_MS / 2, false);
  const mid = s.heldLevel(t + SCAN_HOLD_IN_MS / 2);
  expect(mid).toBeCloseTo(0.5, 9);
  s.hold(t + SCAN_HOLD_IN_MS / 2, true);
  expect(s.heldLevel(t + SCAN_HOLD_IN_MS / 2)).toBeCloseTo(mid, 9);
  // (the same state asked twice: nothing restarts)
  s.hold(t + 5000, true);
  expect(s.heldLevel(t + 5000)).toBe(1);
});

test("stop: the wave and the held scan off at once; cycle: the modes in turn, both ways", () => {
  const s = new Scanner();
  s.pulse(0);
  s.hold(0, true);
  s.stop(10);
  expect(s.wave).toBeNull();
  expect(s.held).toBe(false);
  expect(s.cycle()).toBe("load");
  expect(s.cycle(-1)).toBe("structure");
  expect(s.cycle(-1)).toBe("space");
  expect(SCAN_MODES.every(isScanMode)).toBe(true);
  expect(isScanMode("radar")).toBe(false);
});

test("the key: a tap on release; two close taps a double; held past SCAN_HOLD_KEY_MS the wheel, its release on the key's up", () => {
  const g = new ScanGesture();
  expect(g.down(0)).toEqual([]);
  expect(g.down(10)).toEqual([]); // (a repeat: nothing)
  expect(g.tick(SCAN_HOLD_KEY_MS - 1)).toEqual([]);
  expect(g.up(80)).toEqual(["tap"]);
  g.down(80 + SCAN_DOUBLE_MS - 100);
  expect(g.up(80 + SCAN_DOUBLE_MS - 20)).toEqual(["double"]);
  // (a third tap right after: a tap again, not a second double)
  g.down(80 + SCAN_DOUBLE_MS);
  expect(g.up(80 + SCAN_DOUBLE_MS + 40)).toEqual(["tap"]);
  // (held: the wheel at SCAN_HOLD_KEY_MS, once; released with the key)
  g.down(5000);
  expect(g.tick(5000 + SCAN_HOLD_KEY_MS)).toEqual(["wheelOpen"]);
  expect(g.wheelOpen).toBe(true);
  expect(g.tick(5000 + SCAN_HOLD_KEY_MS + 100)).toEqual([]);
  expect(g.up(5600)).toEqual(["wheelRelease"]);
  expect(g.isDown || g.wheelOpen).toBe(false);
  // (held long with no frame between: the wheel opened and released at once)
  g.down(9000);
  expect(g.up(9000 + SCAN_HOLD_KEY_MS + 5)).toEqual(["wheelOpen", "wheelRelease"]);
  // (the key lost with the wheel open: released)
  g.down(12_000);
  g.tick(12_000 + SCAN_HOLD_KEY_MS);
  expect(g.cancel()).toEqual(["wheelRelease"]);
  expect(g.cancel()).toEqual([]);
});

test("the gestures' meaning: a tap pulses, or switches the held scan off; a double after a pulse holds; after an off, stays off", () => {
  const s = new Scanner();
  expect(applyGesture(s, "tap", 0)).toBe("pulse");
  expect(applyGesture(s, "double", 100)).toBe("holdOn");
  expect(s.held).toBe(true);
  expect(applyGesture(s, "tap", 2000)).toBe("holdOff");
  expect(applyGesture(s, "double", 2100)).toBeNull();
  expect(s.held).toBe(false);
  expect(stepGesture(s, ["wheelOpen", "tap", "wheelRelease"], 5000)).toEqual({
    wheelOpen: true,
    wheelRelease: true,
    did: ["pulse"],
  });
});

test("the edges: the hold's and the double's thresholds exact, a key up never down, a wheel or a hold between taps, held twice", () => {
  // (the wheel at exactly SCAN_HOLD_KEY_MS, even from t = 0; released at exactly it: the wheel, not a tap)
  const g = new ScanGesture();
  expect(g.up(100)).toEqual([]); // (up with no down: nothing)
  g.down(0);
  expect(g.tick(SCAN_HOLD_KEY_MS)).toEqual(["wheelOpen"]);
  g.up(SCAN_HOLD_KEY_MS + 1);
  g.down(1000);
  expect(g.up(1000 + SCAN_HOLD_KEY_MS)).toEqual(["wheelOpen", "wheelRelease"]);
  // (a second tap exactly SCAN_DOUBLE_MS after the first: two taps)
  const h = new ScanGesture();
  h.down(0);
  h.up(10);
  h.down(SCAN_DOUBLE_MS);
  expect(h.up(10 + SCAN_DOUBLE_MS)).toEqual(["tap"]);
  // (three quick taps: tap, double, tap — the double consumed the first)
  const k = new ScanGesture();
  for (const [d, u] of [
    [0, 20],
    [100, 120],
  ])
    k.down(d!), k.up(u!);
  k.down(200);
  expect(k.up(220)).toEqual(["tap"]);
  // (a tap, then a long hold, then a tap soon after the first: no double)
  const m = new ScanGesture();
  m.down(0);
  m.up(5);
  m.down(6);
  m.up(6 + SCAN_HOLD_KEY_MS);
  m.down(SCAN_DOUBLE_MS - 30);
  expect(m.up(SCAN_DOUBLE_MS - 20)).toEqual(["tap"]);
  // (the same with the wheel opened by a frame)
  const w = new ScanGesture();
  w.down(0);
  w.up(5);
  w.down(6);
  w.tick(6 + SCAN_HOLD_KEY_MS);
  w.up(7 + SCAN_HOLD_KEY_MS);
  w.down(SCAN_DOUBLE_MS - 30);
  expect(w.up(SCAN_DOUBLE_MS - 20)).toEqual(["tap"]);
  // (held on asked again mid-way: the easing goes on, not restarted)
  const s = new Scanner();
  s.hold(0, true);
  s.hold(SCAN_HOLD_IN_MS / 2, true);
  expect(s.heldLevel((SCAN_HOLD_IN_MS * 3) / 4)).toBeCloseTo(0.84375, 9);
});

test("the gestures' meaning, edges: a tap that switches off (the held scan from __bh) is no pulse for the next double; a double consumes its tap", () => {
  const s = new Scanner();
  applyGesture(s, "tap", 0); // (a pulse)
  s.hold(10, true); // (from __bh or TARS)
  expect(applyGesture(s, "tap", 2000)).toBe("holdOff");
  expect(applyGesture(s, "double", 2100)).toBeNull();
  expect(s.held).toBe(false);
  const r = new Scanner();
  applyGesture(r, "tap", 0);
  expect(applyGesture(r, "double", 100)).toBe("holdOn");
  r.stop(200);
  expect(applyGesture(r, "double", 300)).toBeNull();
});
