// PLAN-REGLAGES-MACHINES B3 (Sam's D36, 16 Dec 2026) — a menu's keys compiled ahead while it is open (renderer.menuAhead): its keys
// asked in the anticipation queue (source « menu »), at most two compiles at a time (one beside a calibration), the next started as
// one is in, those not in dropped when it closes; the compiled ones stay. A renderer with its queue alone (no device).
// Witnesses (rule 3): a menu with keys starts two compiles, then the third once one is in (positive); a key already compiled, the
// live key, a closed menu ask nothing (negative).
import { expect, test } from "bun:test";
import { AnticipationQueue } from "../src/load/anticipation";
import { Renderer } from "../src/renderer";

function bare(o: { calibrating?: boolean } = {}) {
  const started: number[] = [];
  const variants = new Map<number, { rt?: boolean; busy?: boolean; failed?: boolean; rtGivenUp?: boolean }>();
  const state = {
    lost: null,
    featureKey: 5,
    anticipation: new AnticipationQueue(),
    variants,
    calibrationTodo: o.calibrating ? [99] : [],
    menuTodo: [] as number[],
    traceVariant: (_: string, key: number) => {
      started.push(key);
      variants.set(key, { busy: true });
    },
  };
  const r = Object.assign(Object.create(Renderer.prototype), state) as Renderer;
  return { r, started, variants, state };
}

test("positive: a menu's keys — two compiled at a time, the next once one is in; the menu closed, those left dropped", () => {
  const { r, started, variants, state } = bare();
  expect(r.menuAhead([1, 2, 3, 4])).toBe(4);
  expect(started).toEqual([1, 2]);
  // (key 1 in: the pump, at the next frame, starts 3)
  variants.set(1, { rt: true });
  state.anticipation.frame(1, 5, (k) => !!variants.get(k)?.rt);
  (r as unknown as { pumpMenu(): void }).pumpMenu();
  expect(started).toEqual([1, 2, 3]);
  // (closed: 2, 3 and 4 not in — dropped; 1 compiled stays out of it)
  expect(r.menuAheadStop()).toBe(3);
  expect(state.menuTodo).toEqual([]);
  expect(state.anticipation.has(4)).toBe(false);
});

test("beside a calibration: one at a time", () => {
  const { r, started } = bare({ calibrating: true });
  r.menuAhead([1, 2, 3]);
  expect(started).toEqual([1]);
});

test("negative: the live key, a key compiled, a menu reopened with nothing — nothing asked, nothing compiled", () => {
  const { r, started, variants } = bare();
  variants.set(7, { rt: true });
  expect(r.menuAhead([5, 7])).toBe(0);
  expect(started).toEqual([]);
  // (a new menu replaces the last one's keys: those not in dropped)
  r.menuAhead([1, 2]);
  expect(r.menuAhead([])).toBe(0);
  expect(r.menuAheadStop()).toBe(0);
});
