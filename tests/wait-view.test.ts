// PLAN-REGLAGES-MACHINES C3 (D8): the view while the world cannot be shown — src/load/wait-view.ts
import { expect, test } from "bun:test";
import {
  COCKPIT,
  craftClass,
  ENTER_MS,
  FREE,
  LEAVE_MS,
  type WaitViewInputs,
  type WaitViewState,
  waitViewStep,
} from "../src/load/wait-view";

const run = (frames: Partial<WaitViewInputs>[], s: WaitViewState = FREE) => {
  const out: { mount: string | null; state: WaitViewState }[] = [];
  let mount = "chase";
  for (const f of frames) {
    const i: WaitViewInputs = { now: 0, worldMissing: false, flying: true, craft: "spacecraft", mount, view: "a", ...f };
    const r = waitViewStep(i, s);
    s = r.state;
    if (r.setMount) mount = r.setMount;
    out.push({ mount: r.setMount, state: s });
  }
  return { out, s, mount: () => mount };
};

test("the crafts' classes: spacecraft shuttered, aircraft not", () => {
  expect(["ranger", "lander", "endurance"].map(craftClass)).toEqual(["spacecraft", "spacecraft", "spacecraft"]);
  expect(["f35", "a320", "drone"].map(craftClass)).toEqual(["aircraft", "aircraft", "aircraft"]);
});

test("a spacecraft: the cockpit taken and the shutters shut past ENTER_MS; the view given back past LEAVE_MS", () => {
  const { out } = run([
    { now: 0, worldMissing: true },
    { now: ENTER_MS - 1, worldMissing: true },
    { now: ENTER_MS, worldMissing: true },
    { now: 2000, worldMissing: true, mount: COCKPIT },
    { now: 2100, worldMissing: false, mount: COCKPIT },
    { now: 2100 + LEAVE_MS, worldMissing: false, mount: COCKPIT },
  ]);
  expect(out.map((o) => o.mount)).toEqual([null, null, COCKPIT, null, null, "chase"]);
  expect(out.map((o) => o.state.shutters)).toEqual([0, 0, 1, 1, 1, 0]);
  expect(out.at(-1)!.state.phase).toBe("free");
});

test("a hitch shorter than ENTER_MS changes nothing", () => {
  const { out } = run([
    { now: 0, worldMissing: true },
    { now: 200, worldMissing: true },
    { now: 300, worldMissing: false },
    { now: 900, worldMissing: false },
  ]);
  expect(out.every((o) => o.mount === null && o.state.shutters === 0 && o.state.phase === "free")).toBe(true);
});

test("an aircraft: the cockpit taken, no shutters (stage 0 draws its sky and ground)", () => {
  const { out } = run([
    { now: 0, worldMissing: true, craft: "aircraft" },
    { now: 500, worldMissing: true, craft: "aircraft" },
  ]);
  expect(out[1]!.mount).toBe(COCKPIT);
  expect(out[1]!.state.shutters).toBe(0);
});

test("the player's own view meanwhile wins: shutters open, nothing forced again until this wait ends, nothing given back", () => {
  const { out } = run([
    { now: 0, worldMissing: true },
    { now: 500, worldMissing: true },
    { now: 800, worldMissing: true, mount: "around" },
    { now: 1500, worldMissing: true, mount: "around" },
    { now: 1600, worldMissing: false, mount: "around" },
    { now: 2000, worldMissing: false, mount: "around" },
  ]);
  expect(out.map((o) => o.mount)).toEqual([null, COCKPIT, null, null, null, null]);
  expect(out.map((o) => o.state.phase)).toEqual(["free", "forced", "yielded", "yielded", "yielded", "free"]);
  expect(out[2]!.state.shutters).toBe(0);
});

test("already in the cockpit: kept, nothing to give back", () => {
  const { out } = run([
    { now: 0, worldMissing: true, mount: COCKPIT },
    { now: 500, worldMissing: true, mount: COCKPIT },
    { now: 600, worldMissing: false, mount: COCKPIT },
    { now: 1000, worldMissing: false, mount: COCKPIT },
  ]);
  expect(out.map((o) => o.mount)).toEqual([null, null, null, null]);
  expect(out[1]!.state.shutters).toBe(1);
  expect(out[3]!.state.shutters).toBe(0);
});

test("nothing flown (free camera, spectator): nothing forced, a forced state let go", () => {
  const { out } = run([
    { now: 0, worldMissing: true, flying: false },
    { now: 600, worldMissing: true, flying: false },
  ]);
  expect(out.every((o) => o.mount === null && o.state.shutters === 0)).toBe(true);
  const forced = run([
    { now: 0, worldMissing: true },
    { now: 500, worldMissing: true },
    { now: 600, worldMissing: true, flying: false },
  ]);
  expect(forced.out[2]!.state).toMatchObject({ phase: "free", shutters: 0, before: null });
});
