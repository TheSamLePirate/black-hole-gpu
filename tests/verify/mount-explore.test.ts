import { afterAll, describe, expect, test } from "bun:test";
import { CameraController } from "../../src/controls";
import { fleet } from "../../src/fleet";
import { MOUNTS, type Mount, mountKeys, setMountVessel } from "../../src/mounts";
import type { Run } from "../helpers/flight";
import { resetFlights } from "../helpers/flight";
import { type ExploreAction, explore } from "./explorer";
import { FLIGHT_ACTIONS, teardownWorld, WORLDS } from "./flight-world";

// The camera's attach points, explored on the real controller (docs/PLAN-VERIFICATION-REELLE.md V6: « les montures de
// caméra »): a view chosen as setMount does (the cockpit, the chase, the A320's own gear view), the next and the previous
// (V and ⇧V — cycleMount), the camera reset (resetShipView), a change of craft both ways, the ejection — from the F-35 and
// from the A320 in the air, chained to EXPLORE_DEPTH.
//   MNT-1 THE-CRAFT'S  the view kept and the hull's last one are the flown craft's own (mountKeys): never another craft's —
//                      V6 found the A320's gear view kept on the F-35 (the panel said « Main gear », the image was the chase);
//   MNT-2 KNOWN        the view is one of the table's (MOUNTS) — what the panel shows has its label;
//   MNT-3 FINITE       the camera's place on the ship (shipPose) is finite.

const DEPTH = Number(process.env.EXPLORE_DEPTH ?? 2);

/** A view chosen as main.ts setMount does it: the view, afresh. */
const choose = (m: Mount) => (run: Run) => {
  run.c.s.shipMount = m;
  run.c.viewReset();
  return m;
};

const flightAct = (id: string) => FLIGHT_ACTIONS.find((a) => a.id === id)!;

const ACTIONS: readonly ExploreAction<Run>[] = [
  { id: "view:cockpit", run: choose("cockpit") },
  { id: "view:chase", run: choose("chase") },
  // (the A320's own: offered on the A320 only — chosen there, then the craft changed)
  { id: "view:gear", run: (run) => (mountKeys().includes("gear") ? choose("gear")(run) : null) },
  { id: "next", run: (run) => run.c.cycleMount(1) },
  { id: "prev", run: (run) => run.c.cycleMount(-1) },
  { id: "reset", run: (run) => run.c.resetShipView() },
  { id: "switch:a320", run: flightAct("switch:a320").run },
  { id: "switch:f35", run: flightAct("switch:f35").run },
  { id: "eject", run: flightAct("eject").run },
];

function check(run: Run): { id: string; why: string }[] {
  const c = run.c;
  const v: { id: string; why: string }[] = [];
  const keys = mountKeys();
  const m = c.s.shipMount as Mount;
  if (!(m in MOUNTS)) v.push({ id: "MNT-2:KNOWN", why: `view « ${m} »` });
  if (!keys.includes(m)) v.push({ id: "MNT-1:THE-CRAFT'S", why: `${fleet.active} keeps « ${m} »` });
  if (!keys.includes(c.hullMount)) v.push({ id: "MNT-1:THE-CRAFT'S", why: `${fleet.active}'s hull view « ${c.hullMount} »` });
  const p = c.shipPose();
  if (![...p.eye, ...p.aim].every(Number.isFinite)) v.push({ id: "MNT-3:FINITE", why: "the camera's place" });
  return v;
}

const spec = (world: string, depth: number) => ({
  setup: () => WORLDS.find((w) => w.id === world)!.setup(),
  teardown: (run: Run) => teardownWorld(run),
  actions: ACTIONS,
  key: (run: Run) => `${fleet.active}|${run.c.s.shipMount}|${run.c.hullMount}|${run.c.ejection ? "out" : "in"}`,
  check: (run: Run) => check(run),
  settle: (run: Run) => {
    run.fly(0.5);
  },
  depth,
});

afterAll(() => resetFlights());

describe("the camera's attach points, explored on the real controller (V6)", () => {
  for (const world of ["air-B", "air-A320"])
    test(`${world}: every chain of view changes to depth ${DEPTH} — MNT-1..3`, () => {
      const r = explore(spec(world, DEPTH));
      console.log(`  ${world}: ${r.states} states, ${r.transitions} transitions, ${r.ms.toFixed(0)} ms`);
      for (const x of r.counterexamples.slice(0, 10)) console.log(`  ✗ ${x.invariant} ${x.why} ← ${x.path.join(" → ")}`);
      expect(r.thrown).toEqual([]);
      expect(r.counterexamples.map((x) => `${x.invariant} ${x.why}`)).toEqual([]);
      expect(r.states).toBeGreaterThan(5);
    }, 600_000);

  test("positive witness: the change of craft without its views' check is caught (MNT-1)", () => {
    const P = CameraController.prototype;
    const real = P.craftMounts;
    // (what the craft changes did before V6's fix: the attach points set, the view kept whatever it was)
    P.craftMounts = (id) => setMountVessel(id);
    try {
      const r = explore(spec("air-A320", 2));
      const ids = r.counterexamples.map((x) => `${x.invariant} ${x.path.join(" → ")}`);
      console.log(`  caught: ${ids.slice(0, 3).join(" · ")}`);
      expect(ids.some((x) => x.startsWith("MNT-1") && x.includes("view:gear → switch:f35"))).toBe(true);
    } finally {
      P.craftMounts = real;
    }
  }, 600_000);
});
