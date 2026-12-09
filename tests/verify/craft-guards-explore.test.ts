import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { fleet } from "../../src/fleet";
import { VESSELS } from "../../src/vessels";
import type { Run } from "../helpers/flight";
import { type ExploreAction, type ExploreSpec, explore } from "./explorer";
import { FLIGHT_ACTIONS, teardownWorld, WORLDS } from "./flight-world";

// The spacecraft's docking, the station's refuelling and the Endurance's ring kept to the spacecraft, on the REAL controller
// (docs/PLAN-VERIFICATION-REELLE.md, V10 lot 12 — the simulation graph's SYS-3 obligation « docking, refuelling at the station and
// the Endurance ring: no explorer yet »). The F-35 in the air and the A320 in the air; the actions the keys, the wheel and TARS take
// for them — the docking autopilot (camera.pilotAutoCmd("dock"), what the key B and TARS's autopilot run), the station keeping, the
// ring's turn asked up and down (⇧] ⇧[, ringSet), the refuelling from a docked craft (refuelFromDocked) —, mixed with Backspace and
// the change of aircraft, in every order up to DEPTH. Judged:
//   DOCK-GUARD  on an aircraft: no docking nor station-keeping autopilot engaged, no docking under way, no ring's turn asked, not
//               docked, its fuel untouched.
// (Combat and the ejection with a spacecraft flown: combat-explore's CMB-2 and CMB-4, the Ranger taken in the fight.)

setDefaultTimeout(300_000);
const DEPTH = Number(process.env.EXPLORE_DEPTH ?? 3);
const pilot = (id: string) => FLIGHT_ACTIONS.find((a) => a.id === id)!;

const ACTIONS: ExploreAction<Run>[] = [
  { id: "dock", run: ({ c }) => c.pilotAutoCmd("dock").said },
  { id: "keep", run: ({ c }) => c.pilotAutoCmd("keep").said },
  { id: "ring+", run: ({ c }) => c.ringSet(1) },
  { id: "ring-", run: ({ c }) => c.ringSet(-1) },
  { id: "refuel", run: ({ c }) => c.refuelFromDocked() },
  pilot("release"),
  pilot("switch:a320"),
  pilot("switch:f35"),
];

const fuel = (r: Run) => JSON.stringify(fleet.spent);

function check(r: Run, before?: { fuel: string }): { id: string; why: string }[] {
  if (fleet.active !== "f35" && fleet.active !== "a320") return [];
  const { c } = r;
  const on = [
    (c.pilot.auto === "dock" || c.pilot.auto === "keep") && `autopilot ${c.pilot.auto}`,
    c.dockAuto && "docking under way",
    c.ringRpm != null && `ring ${c.ringRpm} rpm asked`,
    c.docked && "docked",
    before && fuel(r) !== before.fuel && "fuel moved",
  ].filter(Boolean);
  return on.length ? [{ id: "DOCK-GUARD", why: `${fleet.active}: ${on.join(", ")}` }] : [];
}

const spec = (world: string): ExploreSpec<Run> => ({
  setup: () => WORLDS.find((w) => w.id === world)!.setup(),
  teardown: (r) => teardownWorld(r),
  actions: ACTIONS,
  key: (r) => [fleet.active, r.c.pilot.auto, r.c.ringRpm ?? "-", r.c.dockAuto ? "dockAuto" : "-"].join("|"),
  before: (r) => ({ fuel: fuel(r) }),
  check: (r, _a, b) => check(r, b as { fuel: string } | undefined),
  settle: (r) => void r.fly(1 / 3),
  depth: DEPTH,
});

describe("V10 lot 12 — docking, the station's refuelling and the ring kept to the spacecraft", () => {
  for (const world of ["air-B", "air-A320"])
    test(`${world}: every sequence of the docking, station-keeping, ring and refuelling orders, depth ${DEPTH} (DOCK-GUARD)`, () => {
      const r = explore(spec(world));
      console.log(`  ${world}: ${r.states} states, ${r.transitions} transitions, ${Math.round(r.ms)} ms`);
      expect({
        "DOCK-GUARD": r.counterexamples.map((x) => `${x.why} ← ${x.path.join(" ")}`),
        thrown: r.thrown.map((x) => `${x.error} ← ${x.path.join(" ")}`),
      }).toEqual({ "DOCK-GUARD": [], thrown: [] });
    });

  test("witness: the docking autopilot set without its order's guard (Pilot.setAuto straight) is caught", () => {
    const raw = ACTIONS.map((a) => (a.id === "dock" ? { id: "dock", run: (r: Run) => r.c.pilot.setAuto("dock") } : a));
    const r = explore({ ...spec("air-B"), actions: raw, depth: 1 });
    expect(r.counterexamples.some((x) => x.invariant === "DOCK-GUARD" && x.why.includes("autopilot dock"))).toBe(true);
  });

  test("witness: the F-35 given the Endurance's ring is caught (ringSet's guard is the craft's ring)", () => {
    const f35 = VESSELS.f35 as { ring?: { radius: number } };
    f35.ring = VESSELS.endurance.ring;
    try {
      const r = explore({ ...spec("air-B"), depth: 1 });
      expect(r.counterexamples.some((x) => x.invariant === "DOCK-GUARD" && x.why.includes("ring"))).toBe(true);
    } finally {
      delete f35.ring;
    }
  });
});
