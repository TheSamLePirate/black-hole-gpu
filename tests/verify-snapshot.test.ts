import { expect, test } from "bun:test";
import { type ExploreSpec, explore } from "./verify/explorer";
import { differences, snapshot } from "./verify/snapshot";

// The explorers' snapshots (tests/verify/snapshot.ts): a world put back is the world kept, and an exploration that forgets a module's
// variable does not pass.

test("every kind of content is put back in the same objects, their fields in their order", () => {
  const inner = { n: 1 };
  const w: Record<string, unknown> = {
    n: -0,
    inner,
    list: [inner, 2, [3]],
    map: new Map<unknown, unknown>([["k", inner]]),
    set: new Set([1, 2]),
    table: new Float32Array([1, 2, 3]),
    gone: true,
  };
  w.self = w;
  const s = snapshot([w]);
  const { list, map, set, table } = w as { list: unknown[]; map: Map<unknown, unknown>; set: Set<number>; table: Float32Array };
  inner.n = 9;
  w.n = 0;
  delete w.gone;
  w.come = 1;
  list.push(4);
  (list[2] as number[])[0] = 8;
  map.set("k", 0).set("j", 1);
  set.delete(1);
  table[1] = 7;
  s.restore();
  expect(Object.keys(w)).toEqual(["n", "inner", "list", "map", "set", "table", "gone", "self"]);
  expect(Object.is(w.n, -0)).toBe(true);
  expect(inner.n).toBe(1);
  expect(w.list).toBe(list);
  expect(list).toEqual([inner, 2, [3]]);
  expect([...map]).toEqual([["k", inner]]);
  expect([...set]).toEqual([1, 2]);
  expect([...table]).toEqual([1, 2, 3]);
});

test("two worlds compared: where they differ, a last digit apart being the same", () => {
  const a = { x: 1, deep: { list: [1, { y: 2 }] }, only: 1 };
  const b = { x: 1 + 1e-15, deep: { list: [1, { y: 3 }] } };
  expect([...differences(a, b).keys()]).toEqual([".only", ".deep.list.1.y"]);
  expect(differences(a, a).size).toBe(0);
});

// (a world with a clock of its module, as frameclock.ts: every action moves it, the state depends on it)
let clock = 0;
const spec = (held: ExploreSpec<{ n: number; at: number }>["held"]): ExploreSpec<{ n: number; at: number }> => ({
  setup: () => {
    clock = 0;
    return { n: 0, at: 0 };
  },
  actions: [1, 2, 3, 4].map((k) => ({ id: `+${k}`, run: (w) => void ((w.n = (w.n * 5 + k) % 997), (clock += k)) })),
  key: (w) => `${w.n}|${w.at}`,
  check: (w) => (w.at > 14 ? [{ id: "LATE", why: "too late" }] : []),
  settle: (w) => void (w.at = clock),
  held,
  depth: 4,
});
const save = () => {
  const c = clock;
  return () => void (clock = c);
};

test("negative witness: put back whole, the exploration finds what the replay finds, by the same paths", () => {
  const replayed = explore(spec(undefined));
  const held = explore(spec({ save }));
  expect([...held.reached]).toEqual([...replayed.reached]);
  expect(held.counterexamples).toEqual(replayed.counterexamples);
  expect(held.counterexamples.length).toBe(1);
  expect(held.replays).toBeLessThan(replayed.replays / 3);
});

test("positive witness: the module's clock forgotten, the exploration refuses to conclude", () => {
  expect(() => explore(spec({}))).toThrow(/the world put back is not the world replayed.*a module's variable to name/);
});
