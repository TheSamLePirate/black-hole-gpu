import { expect, test } from "bun:test";
import {
  CALIBRATION_MAX,
  CALIBRATION_STORE,
  CALIBRATION_STORE_V1,
  type CalibrationTarget,
  Calibrator,
  calibrationEstimateS,
  calibrationPlan,
  emptyStore,
  fingerprint,
  KEY_READY_S,
  keyCostEta,
  TITLE_MAIN,
  mergeSeen,
  migrateStoreV1,
  parseStore,
  readStore,
  SEEN_TTL_MS,
} from "../src/load/calibration";

// PLAN-REGLAGES-MACHINES B4 (D10) — the calibration (src/load/calibration.ts): the keys a player reached kept with their use, compiled
// again ahead when the tracer's source changed. Witnesses: a changed source asks the most used keys (positive); the same source, or
// nothing kept, asks none (negative).

test("the fingerprint: stable for a text, changed by one character", () => {
  expect(fingerprint("fn main() {}")).toBe(fingerprint("fn main() {}"));
  expect(fingerprint("fn main() {}")).not.toBe(fingerprint("fn main() { }"));
  expect(fingerprint("")).toMatch(/^[0-9a-f]{8}$/);
});

test("the store read back: malformed values dropped, never a throw", () => {
  expect(parseStore(null)).toEqual(emptyStore());
  expect(parseStore("{nope")).toEqual(emptyStore());
  const s = parseStore(JSON.stringify({ calibrated: "ab", keys: [{ key: 5, frames: 3, last: 1 }, { key: -1 }, null, { key: 2.5 }] }));
  expect(s).toEqual({ calibrated: "ab", keys: [{ key: 5, frames: 3, last: 1 }] });
});

test("merged: frames added, most used first, the unseen for 60 days dropped", () => {
  let s = mergeSeen(
    emptyStore(),
    [
      { key: 1, frames: 10 },
      { key: 2, frames: 50 },
    ],
    0,
  );
  s = mergeSeen(s, [{ key: 1, frames: 100 }], 1000);
  expect(s.keys.map((k) => [k.key, k.frames])).toEqual([
    [1, 110],
    [2, 50],
  ]);
  s = mergeSeen(s, [{ key: 1, frames: 1 }], SEEN_TTL_MS + 500);
  expect(s.keys.map((k) => k.key)).toEqual([1]);
});

test("the plan: nothing kept — none; the same shaders — none; changed — the most used, at most 8", () => {
  expect(calibrationPlan(emptyStore(), "aa").reason).toBe("first");
  const keys = Array.from({ length: 12 }, (_, i) => ({ key: i, frames: 100 - i, last: 0 }));
  expect(calibrationPlan({ calibrated: "aa", keys }, "aa")).toEqual({ needed: false, reason: "done", keys: [] });
  const p = calibrationPlan({ calibrated: "aa", keys }, "bb");
  expect(p.needed).toBe(true);
  expect(p.keys).toEqual(keys.slice(0, CALIBRATION_MAX).map((k) => k.key));
});

test("the time announced: the keys left × the session's mean compile; none measured — null", () => {
  expect(calibrationEstimateS(3, [10, 20])).toBe(45);
  expect(calibrationEstimateS(3, [])).toBeNull();
});

test("the time announced by the keys' own times × the machine's factor (B4, kerr-mini's first launch: 39 s said for 195)", () => {
  const costs = new Map([
    [1, 10],
    [2, 40],
    [3, 20],
  ]);
  const left = [
    { key: 2, ranS: 0 },
    { key: 3, ranS: 0 },
  ];
  // positive: a machine twice the reference on key 1 — the big key 2 announced at its own time, not key 1's
  expect(keyCostEta(left, [{ key: 1, seconds: 20 }], null, costs)).toBe(120);
  // before any key in, the title's compile says the factor (3 s against the reference's 1.5: ×2)
  expect(keyCostEta(left, [], 3, costs, 1.5)).toBe(120);
  // the keys in win over the title
  expect(keyCostEta(left, [{ key: 1, seconds: 10 }], 3, costs, 1.5)).toBe(60);
  // the key under way: what it has run taken off, never under 3 s
  expect(keyCostEta([{ key: 2, ranS: 30 }], [{ key: 1, seconds: 20 }], null, costs)).toBe(50);
  expect(keyCostEta([{ key: 2, ranS: 300 }], [{ key: 1, seconds: 20 }], null, costs)).toBe(3);
  // a key not costed: the table's mean
  expect(keyCostEta([{ key: 9, ranS: 0 }], [{ key: 1, seconds: 10 }], null, costs)).toBe(Math.round(70 / 3));
  // negative: nothing says the factor (nothing in, no title, the title out of the browser's cache, keys in with no time) — null
  expect(keyCostEta(left, [], null, costs)).toBeNull();
  expect(keyCostEta(left, [], 0.4, costs)).toBeNull();
  expect(keyCostEta(left, [{ key: 7, seconds: 30 }], null, costs)).toBeNull();
  // the reference measured: the first launch's eight keys, each over the title's compile; kerr-mini's own announce at its start
  // (its title's 4.9 s) is the table's sum
  expect(KEY_READY_S.size).toBeGreaterThanOrEqual(8);
  for (const s of KEY_READY_S.values()) expect(s).toBeGreaterThan(TITLE_MAIN.s);
  const all = [...KEY_READY_S.keys()].map((key) => ({ key, ranS: 0 }));
  const sum = [...KEY_READY_S.values()].reduce((a, b) => a + b, 0);
  expect(keyCostEta(all, [], TITLE_MAIN.s)).toBe(Math.round(sum));
});

function fakeRenderer(print: string, census: { key: number; frames: number }[]) {
  const asked: number[] = [];
  let left = 0;
  let dropped = 0;
  const r: CalibrationTarget & { asked: number[]; finish(): void; stop(): void } = {
    traceFingerprint: print,
    keyCensus: { list: () => census },
    calibrate: (keys) => {
      asked.push(...keys);
      left = keys.length;
      return keys.length;
    },
    calibration: () => ({ total: asked.length, ready: asked.length - left - dropped, left, dropped, estimateS: null }),
    asked,
    finish: () => {
      left = 0;
    },
    stop: () => {
      dropped = left;
      left = 0;
    },
  };
  return r;
}

test("a session after a shader change: the kept keys asked, then marked calibrated once in; the next session asks none", () => {
  const mem = new Map<string, string>();
  const storage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
  // (session 1, shaders "v1": nothing kept — no calibration; the keys seen saved, calibrated for v1)
  const c1 = new Calibrator(() => storage);
  const r1 = fakeRenderer("v1", [
    { key: 11, frames: 500 },
    { key: 22, frames: 20 },
  ]);
  expect(c1.start(r1, 0)).toBe(0);
  c1.save(r1, 1);
  expect(JSON.parse(mem.get(CALIBRATION_STORE)!).calibrated).toBe("v1");
  // (session 2, shaders "v2": the two keys asked, most used first; not calibrated until they are in)
  const c2 = new Calibrator(() => storage);
  const r2 = fakeRenderer("v2", []);
  expect(c2.start(r2, 2)).toBe(2);
  expect(r2.asked).toEqual([11, 22]);
  expect(c2.start(r2, 3)).toBe(0); // (once a session)
  c2.save(r2, 4);
  expect(JSON.parse(mem.get(CALIBRATION_STORE)!).calibrated).toBe("v1");
  r2.finish();
  c2.save(r2, 5);
  expect(JSON.parse(mem.get(CALIBRATION_STORE)!).calibrated).toBe("v2");
  // (session 3, still "v2": nothing asked)
  const c3 = new Calibrator(() => storage);
  const r3 = fakeRenderer("v2", []);
  expect(c3.start(r3, 6)).toBe(0);
  expect(c3.plan?.reason).toBe("done");
});

test("an interrupted calibration (its keys dropped before ready) is not marked done: the next session asks them again", () => {
  const mem = new Map<string, string>();
  const storage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
  mem.set(CALIBRATION_STORE, JSON.stringify({ calibrated: "v1", keys: [{ key: 11, frames: 9, last: 0 }] }));
  const c = new Calibrator(() => storage);
  const r = fakeRenderer("v2", []);
  expect(c.start(r, 1)).toBe(1);
  r.stop();
  c.save(r, 2);
  expect(JSON.parse(mem.get(CALIBRATION_STORE)!).calibrated).toBe("v1");
  const again = new Calibrator(() => storage);
  expect(again.start(fakeRenderer("v2", []), 3)).toBe(1);
});

// EW2's third lot (Sam's D34, 16 Dec 2026): the key's layout changed — the near body's kind 4 bits at 25 —; the v1 store's keys are
// read once in today's layout, those that cannot be told (the old airless kind: the Moon's and Gargantua's worlds' at once) dropped.
test("the v1 store's keys migrated to the new layout, the old airless kind dropped; a v2 store read as it is", () => {
  const mem = new Map<string, string>();
  const storage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
  // (the title — none near, 4 —, the Earth from orbit — 1 —, the Moon then — 3)
  const v1 = {
    calibrated: "old",
    keys: [
      { key: 268435972, frames: 50, last: 1 },
      { key: 67109600, frames: 30, last: 2 },
      { key: 201327328, frames: 90, last: 3 },
    ],
  };
  mem.set(CALIBRATION_STORE_V1, JSON.stringify(v1));
  expect(readStore(storage)).toEqual({
    calibrated: "old",
    keys: [
      { key: 134218244, frames: 50, last: 1 },
      { key: 33555168, frames: 30, last: 2 },
    ],
  });
  expect(migrateStoreV1(parseStore(JSON.stringify(v1))).keys.map((k) => k.key)).toEqual([134218244, 33555168]);
  // (the calibration of the next session asks the migrated keys — the source changed —, and keeps them under v2)
  const c = new Calibrator(() => storage);
  const r = fakeRenderer("new", []);
  expect(c.start(r, 4)).toBe(2);
  expect(r.asked).toEqual([134218244, 33555168]);
  c.save(r, 5);
  expect(JSON.parse(mem.get(CALIBRATION_STORE)!).keys.map((k: { key: number }) => k.key)).toEqual([134218244, 33555168]);
  // (a v2 store: v1 no longer read)
  mem.set(CALIBRATION_STORE_V1, JSON.stringify({ calibrated: "", keys: [{ key: 67109600, frames: 999, last: 9 }] }));
  expect(readStore(storage).keys.map((k) => k.key)).toEqual([134218244, 33555168]);
  expect(readStore(null)).toEqual(emptyStore());
});

// B4's first launch (16 Dec 2026): no key kept — the most likely reachable keys (B1's explorer, load/reachable.ts firstLaunchKeys).
test("the plan at a first launch: the reachable keys given, at most 8; none given — none; these shaders done — none", () => {
  const first = Array.from({ length: 12 }, (_, i) => 100 + i);
  expect(calibrationPlan(emptyStore(), "aa", first)).toEqual({ needed: true, reason: "first", keys: first.slice(0, CALIBRATION_MAX) });
  expect(calibrationPlan(emptyStore(), "aa", [])).toEqual({ needed: false, reason: "first", keys: [] });
  expect(calibrationPlan({ calibrated: "aa", keys: [] }, "aa", first)).toEqual({ needed: false, reason: "done", keys: [] });
  // (keys kept: theirs, not the list's)
  const kept = { calibrated: "", keys: [{ key: 7, frames: 1, last: 0 }] };
  expect(calibrationPlan(kept, "aa", first)).toEqual({ needed: true, reason: "changed", keys: [7] });
});

test("a first launch: the renderer's first keys asked and announced as such, marked done once in; with keys kept, not asked", () => {
  const mem = new Map<string, string>();
  const storage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
  let firstAsked = 0;
  const withFirst = (print: string, census: { key: number; frames: number }[]) =>
    Object.assign(fakeRenderer(print, census), {
      firstKeys: () => {
        firstAsked++;
        return [5, 6, 7];
      },
    });
  const c = new Calibrator(() => storage);
  const r = withFirst("v1", [{ key: 5, frames: 40 }]);
  expect(c.start(r, 0)).toBe(3);
  expect(r.asked).toEqual([5, 6, 7]);
  expect(c.plan?.reason).toBe("first");
  expect(c.notice(r, 1)).toMatchObject({ phase: "running", reason: "first", total: 3, left: 3 });
  c.save(r, 2);
  expect(JSON.parse(mem.get(CALIBRATION_STORE)!).calibrated).toBe("");
  r.finish();
  c.save(r, 3);
  expect(JSON.parse(mem.get(CALIBRATION_STORE)!).calibrated).toBe("v1");
  // (the next session, the shaders changed: its own kept keys — the census's —, the list not even asked)
  firstAsked = 0;
  const next = withFirst("v2", []);
  expect(new Calibrator(() => storage).start(next, 4)).toBe(1);
  expect(next.asked).toEqual([5]);
  expect(firstAsked).toBe(0);
});

test("a v1 store whose every key was dropped by the migration is a first launch again", () => {
  const mem = new Map<string, string>();
  const storage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
  // (the Moon then — the old airless kind 3, ambiguous —: dropped)
  mem.set(CALIBRATION_STORE_V1, JSON.stringify({ calibrated: "old", keys: [{ key: 201327328, frames: 90, last: 3 }] }));
  const r = Object.assign(fakeRenderer("new", []), { firstKeys: () => [42] });
  const c = new Calibrator(() => storage);
  expect(c.start(r, 0)).toBe(1);
  expect(c.plan).toEqual({ needed: true, reason: "first", keys: [42] });
});

test("a census read lower than before (a new renderer after a GPU loss) counts from zero, not negative", () => {
  const mem = new Map<string, string>();
  const storage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
  const c = new Calibrator(() => storage);
  const census = [{ key: 7, frames: 100 }];
  const r = fakeRenderer("v1", census);
  c.save(r, 0);
  census[0]!.frames = 30;
  c.save(r, 1);
  expect(JSON.parse(mem.get(CALIBRATION_STORE)!).keys[0].frames).toBe(130);
});
