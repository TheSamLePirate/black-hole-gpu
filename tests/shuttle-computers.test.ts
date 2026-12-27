import { describe, expect, test } from "bun:test";
import {
  backupCrts,
  breakGpc,
  breakSet,
  checkDps,
  commander,
  disengage,
  type Dps,
  type DpsWorld,
  engage,
  feeds,
  freshDps,
  giveCrt,
  GPC_SWITCHES,
  gpcLight,
  LOAD_S,
  loadDps,
  outputs,
  secure,
  statusMatrix,
  stepDps,
  stringsAlive,
  works,
} from "../src/shuttle/computers";

// The Space Shuttle's five computers (docs/PLAN-NAVETTE-HELICOPTERES.md N27; NASA's TD0292): the set and its strings, the votes on the
// status matrix, the displays crossed out and given again, the backup engaged and given back.

function rig(orbit = false) {
  const D: Dps = freshDps();
  const sw: Record<string, number> = { ...GPC_SWITCHES };
  const burnt = [false, false, false];
  const W: DpsWorld = { at: (k) => sw[k] ?? 0, power: true, burnt: (b) => burnt[b]! };
  const set = (m: Record<string, number>) => void Object.assign(sw, m);
  set(loadDps(D, orbit));
  const step = (dt = 1) => stepDps(D, W, dt);
  step();
  return { D, W, sw, burnt, set, step };
}
const lit = (D: Dps, W: DpsWorld) => statusMatrix(D, W).flatMap((r, i) => r.flatMap((x, j) => (x ? [`${i + 1}${j + 1}`] : [])));

describe("the climb's and the entry's four", () => {
  test("each commands its string, the backup listens", () => {
    const { D, W } = rig();
    expect(D.strings).toEqual([1, 2, 3, 4]);
    expect(stringsAlive(D, W)).toEqual([true, true, true, true]);
    expect([1, 2, 3, 4, 5].map((g) => works(D, W, g))).toEqual([true, true, true, true, true]);
    expect([1, 2, 3, 4, 5].map((g) => outputs(D, W, g))).toEqual([true, true, true, true, false]);
    expect(lit(D, W)).toEqual([]);
    expect(gpcLight(D, W)).toBe(false);
  });
  test("the second lost: voted out by the three others, its string gone, its display crossed out — NASA's own example", () => {
    const { D, W, set, step } = rig();
    breakGpc(D, 2);
    step();
    // (its column: 1, 3, 4 against it, and itself; none of the backup's)
    expect(lit(D, W)).toEqual(["12", "22", "32", "42"]);
    expect(gpcLight(D, W)).toBe(true);
    expect(stringsAlive(D, W)).toEqual([true, false, true, true]);
    expect(feeds(D, W, 2, false, false)).toBeNull();
    expect(feeds(D, W, 1, false, false)).toBe(1);
    // secured: switched off, its row and column dark; its display to another; its string not given again in flight
    set(secure(D, W, 2, false));
    step();
    expect(lit(D, W)).toEqual([]);
    expect(feeds(D, W, 2, false, false)).toBe(3);
    expect(stringsAlive(D, W)).toEqual([true, false, true, true]);
    // on orbit, the strings given to those left
    set(loadDps(D, true));
    step();
    expect(stringsAlive(D, W)).toEqual([true, true, true, true]);
    expect(D.strings).toEqual([1, 3, 1, 3]);
  });
  test("one taken to standby by the crew is voted out as if it had failed", () => {
    const { D, W, sw, step } = rig();
    sw["dps/gpc3-mode-switch"] = 0;
    step();
    expect(lit(D, W)).toEqual(["13", "23", "33", "43"]);
    expect(outputs(D, W, 3)).toBe(false);
  });
  test("its output in TERMINATE: in the set still, its string without a command", () => {
    const { D, W, sw, step } = rig();
    sw["dps/gpc1-bus-switch"] = -1;
    step();
    expect(works(D, W, 1)).toBe(true);
    expect(stringsAlive(D, W)[0]).toBe(false);
    expect(lit(D, W)).toEqual([]);
  });
  test("two left: neither votes the other out", () => {
    const { D, W, step } = rig();
    for (const g of [1, 2, 3]) {
      breakGpc(D, g);
      step();
    }
    expect(D.out).toEqual([true, true, false, false, false]);
    // (the third knows itself lost)
    expect(statusMatrix(D, W)[2]![2]).toBe(true);
    expect(stringsAlive(D, W)).toEqual([false, false, false, true]);
  });
  test("a bay burnt takes its computers: the first and the fourth", () => {
    const { D, W, burnt } = rig();
    burnt[0] = true;
    expect([1, 2, 3, 4, 5].map((g) => works(D, W, g))).toEqual([false, true, true, false, true]);
  });
});

describe("the backup", () => {
  test("the four stopped together: nobody flies until its button", () => {
    const { D, W, step } = rig();
    breakSet(D);
    step();
    expect(stringsAlive(D, W)).toEqual([false, false, false, false]);
    expect(engage(D, W)).toBe(true);
    step();
    expect(stringsAlive(D, W)).toEqual([true, true, true, true]);
    expect(commander(D, 2)).toBe(5);
    // (the four diagonals, the manual's figure 4-26)
    expect(lit(D, W)).toEqual(["11", "22", "33", "44"]);
    expect(outputs(D, W, 5)).toBe(true);
  });
  test("engaged on a set that works: the primaries stop, two displays its own, the others crossed out", () => {
    const { D, W } = rig();
    expect(backupCrts(D, W)).toEqual([3]);
    engage(D, W);
    expect([1, 2, 3, 4].some((g) => works(D, W, g))).toBe(false);
    expect(backupCrts(D, W)).toEqual([3, 1]);
    expect([1, 2, 3, 4].map((c) => feeds(D, W, c, false, false))).toEqual([5, null, 5, null]);
    // (the third one given to it by the keyboard)
    expect(giveCrt(D, 5, 2)).toBe(true);
    expect(feeds(D, W, 2, false, false)).toBe(5);
  });
  test("its display switch off, engaged: the first two; its pair turned: the pair", () => {
    const { D, W, sw } = rig();
    sw["dps/bfs/display-switch"] = 0;
    expect(backupCrts(D, W)).toEqual([]);
    engage(D, W);
    expect(backupCrts(D, W)).toEqual([1, 2]);
    sw["dps/bfs/display-switch"] = 1;
    sw["dps/bfs/crt-select-switch"] = 1;
    expect(backupCrts(D, W)).toEqual([2, 3]);
  });
  test("not without its switch in BACKUP, nor halted, nor dead; in standby, yes", () => {
    for (const [id, v] of [
      ["dps/gpc5-bus-switch", 0],
      ["dps/gpc5-mode-switch", -1],
      ["dps/gpc5-power-switch", 0],
    ] as const) {
      const { D, W, sw } = rig();
      sw[id] = v;
      expect(engage(D, W)).toBe(false);
      expect(D.engaged).toBe(false);
      expect(D.gpcs[0]!.halt).toBe(false);
    }
    const dead = rig();
    breakGpc(dead.D, 5);
    expect(engage(dead.D, dead.W)).toBe(false);
    const { D, W, sw } = rig();
    sw["dps/gpc5-mode-switch"] = 0;
    expect(engage(D, W)).toBe(true);
  });
  test("given back: a primary loaded again in HALT, then in RUN", () => {
    const { D, W, sw, step } = rig();
    engage(D, W);
    step();
    expect(disengage(D, W)).toBe(false);
    expect(D.engaged).toBe(true);
    sw["dps/gpc1-mode-switch"] = -1;
    step();
    expect(D.gpcs[0]!.load).toBe(LOAD_S);
    step(LOAD_S - 1);
    sw["dps/gpc1-mode-switch"] = 1;
    expect(works(D, W, 1)).toBe(false);
    step(1);
    expect(works(D, W, 1)).toBe(true);
    // (the backup's still, until its switch)
    expect(outputs(D, W, 1)).toBe(false);
    expect(disengage(D, W)).toBe(true);
    expect(stringsAlive(D, W)).toEqual([true, false, false, false]);
    expect(disengage(D, W)).toBe(false);
  });
});

describe("on orbit", () => {
  test("two fly, the fourth runs the systems, the third and the backup sleep", () => {
    const { D, W, sw } = rig(true);
    expect([1, 2, 3, 4, 5].map((g) => works(D, W, g))).toEqual([true, true, false, true, false]);
    expect(D.strings).toEqual([1, 2, 1, 2]);
    expect(sw["dps/gpc4-bus-switch"]).toBe(-1);
    expect(sw["dps/gpc5-bus-switch"]).toBe(0);
    expect(feeds(D, W, 1, false, true)).toBe(1);
    expect(feeds(D, W, 1, true, true)).toBe(4);
    expect(engage(D, W)).toBe(false);
  });
  test("one of the two lost: no vote — one against one —, it alone knows itself lost; secured, the one asleep takes its strings", () => {
    const { D, W, set, step } = rig(true);
    breakGpc(D, 1);
    step();
    expect(lit(D, W)).toEqual(["11"]);
    expect(stringsAlive(D, W)).toEqual([false, true, false, true]);
    set(secure(D, W, 1, true));
    step();
    expect(D.strings).toEqual([2, 3, 2, 3]);
    expect(stringsAlive(D, W)).toEqual([true, true, true, true]);
    expect(lit(D, W)).toEqual([]);
  });
  test("the systems' one lost: its pages crossed out, then by the third", () => {
    const { D, W, set, step } = rig(true);
    breakGpc(D, 4);
    step();
    expect(feeds(D, W, 3, true, true)).toBeNull();
    expect(feeds(D, W, 3, false, true)).toBe(1);
    set(secure(D, W, 4, true));
    step();
    expect(D.sm).toBe(3);
    expect(feeds(D, W, 3, true, true)).toBe(3);
  });
  test("one left of the four: it flies, and runs the systems", () => {
    const { D, W, set, step } = rig(true);
    for (const g of [1, 2, 4]) breakGpc(D, g);
    set(loadDps(D, true));
    step();
    expect(stringsAlive(D, W)).toEqual([true, true, true, true]);
    expect(feeds(D, W, 1, true, true)).toBe(3);
  });
});

test("a display processor switched off, or no bus alive: crossed out", () => {
  const { D, W, sw } = rig();
  sw["dps/idp-power-status[1]"] = 0;
  expect(feeds(D, W, 2, false, false)).toBeNull();
  expect(feeds(D, W, 1, false, false)).toBe(1);
  expect(feeds(D, { ...W, power: false }, 1, false, false)).toBeNull();
  expect(stringsAlive(D, { ...W, power: false })).toEqual([false, false, false, false]);
});
test("« GPC/CRT »: a computer and a display that exist", () => {
  const { D } = rig();
  expect([giveCrt(D, 0, 1), giveCrt(D, 6, 1), giveCrt(D, 1, 5), giveCrt(D, 1, 0), giveCrt(D, 1.5, 1)]).toEqual([
    false,
    false,
    false,
    false,
    false,
  ]);
  expect(giveCrt(D, 4, 1)).toBe(true);
  expect(D.crts[0]).toBe(4);
});
test("a save's state judged", () => {
  const good = freshDps();
  expect(checkDps(good)).toBe(true);
  expect(checkDps({ ...good, strings: [1, 2, 3, 5] })).toBe(false);
  expect(checkDps({ ...good, crts: [1, 2, 3, 6] })).toBe(false);
  expect(checkDps({ ...good, sm: 5 })).toBe(false);
  expect(checkDps({ ...good, since: -1 })).toBe(false);
  expect(checkDps({ ...good, gpcs: good.gpcs.map((G) => ({ ...G, load: LOAD_S + 1 })) })).toBe(false);
});
