import { describe, expect, test } from "bun:test";
import { CameraController } from "../../src/controls";
import { fleet } from "../../src/fleet";
import { flightViolations } from "../../src/verify/flight-invariants";
import { flightKey, guidanceOn } from "../../src/verify/flight-state";
import { GUIDANCE_MACHINE, type GuidanceEvent, type GuidanceState, guidanceStateOf } from "../../src/verify/machines/guidance";
import type { Run } from "../helpers/flight";
import { explore, type ExploreSpec } from "./explorer";
import { FLIGHT_BASELINE } from "./flight-baseline";
import { f35World, FLIGHT_ACTIONS, teardownWorld } from "./flight-world";

// The aircraft's automations explored on the REAL controller (docs/PLAN-VERIFICATION-REELLE.md, lot V1): every sequence of
// the real actions up to EXPLORE_DEPTH (default 2: ~4 s; 3: ~20 s) from an F-35 in the air, the invariants of
// src/verify/flight-invariants.ts checked on the live state after each action and after a moment of flight.
//
// Each violation is reduced to its cause — "action A left automation B engaged" (FLT-1, FLT-5), "invariant I after action A"
// otherwise — and compared with the dated baseline (flight-baseline.ts): a cause not in it fails (a regression), a cause in it
// no longer found fails too (fixed: take it out — the ratchet only goes down).

const DEPTH = Number(process.env.EXPLORE_DEPTH ?? 2);

/** The machine's events each explorer action may be (the formation on an aircraft: its shadowing intercept, or a formation). */
const EVENTS: Record<string, GuidanceEvent[]> = {
  tanker: ["take:aar"],
  ils: ["take:ils"],
  icpt: ["take:icpt"],
  aero: ["take:aero"],
  orbit: ["take:orbit"],
  hold: ["take:hold"],
  break: ["take:break"],
  recover: ["take:recover"],
  trap: ["take:trap"],
  deck: ["take:deck"],
  form: ["take:icpt", "take:form"],
  tf: ["other"],
  ap: ["other"],
  stovl: ["other"],
  eject: ["eject"],
  release: ["release"],
  "switch:a320": ["switch:a320"],
  "switch:f35": ["switch:f35"],
};

/** The machine's states the real step may reach from `s` by `act` (then, settled, a moment of flight more). */
function machineTargets(s: string, act: string, settled: boolean): Set<string> {
  const M = GUIDANCE_MACHINE;
  if (!(M.states as readonly string[]).includes(s)) return new Set();
  const evs = EVENTS[act];
  if (!evs) throw new Error(`no machine event for the explorer's action ${act}`);
  const now = new Set(evs.flatMap((e) => M.next(s as GuidanceState, e)));
  return settled ? new Set([...now].flatMap((m) => M.next(m, "end"))) : now;
}

/** The machine's edges the exploration took (its coverage). */
const machineSeen = new Set<string>();

interface Before {
  craft: string;
  /** the guidance machine's state before the step */
  gs: string;
  on: string[];
  /** the state invariants (not the post-conditions) already broken before the step */
  broken: string[];
}

/** The explorer's spec, collecting each violation's cause into `causes`. */
function spec(causes: Map<string, string[]>, over: Partial<ExploreSpec<Run>> = {}): ExploreSpec<Run> {
  let path: string[] = [];
  return {
    setup: () => {
      path = [];
      return f35World();
    },
    teardown: teardownWorld,
    actions: FLIGHT_ACTIONS.map((a) => ({ id: a.id, run: (w: Run) => (path.push(a.id), a.run(w)) })),
    key: (w) => flightKey(w.c),
    before: (w): Before => ({
      craft: fleet.active,
      gs: guidanceStateOf(w.c),
      on: guidanceOn(w.c),
      broken: flightViolations(w.c, { action: "-" }).map((x) => x.id),
    }),
    check: (w, action, before) => {
      const b = before as Before | undefined;
      const act = action.replace(/:settled$/, "");
      const v = flightViolations(w.c, { action: act, craftBefore: b?.craft });
      // (a cause is the step that FIRST breaks an invariant — from a state where it held; once broken, every later step
      // inherits the fault and says nothing new)
      const heldBefore = (id: string) => !b?.broken.includes(id);
      for (const x of v) {
        if (!heldBefore(x.id)) continue;
        let keys: string[];
        const now = guidanceOn(w.c);
        const engaged = b ? now.filter((o) => !b.on.includes(o)) : [];
        const kept = b ? now.filter((o) => b.on.includes(o)) : [];
        if (x.id === "FLT-1:ONE-GUIDANCE" && engaged.length && kept.length)
          keys = engaged.flatMap((e) => kept.map((k) => `${x.id} ${act}: ${e} engaged over ${k}`));
        else if (x.id === "FLT-5:EJECTED-NOTHING" && engaged.length) keys = engaged.map((e) => `${x.id} ${act}: ${e} engaged`);
        else keys = [`${x.id} ${act}`];
        for (const k of keys) if (!causes.has(k)) causes.set(k, [...path]);
      }
      // (the refinement: the real step is an edge of the declared machine — src/verify/machines/guidance.ts)
      if (b && (GUIDANCE_MACHINE.states as readonly string[]).includes(b.gs)) {
        const settled = action.endsWith(":settled");
        const now = guidanceStateOf(w.c);
        if (!machineTargets(b.gs, act, settled).has(now)) {
          const k = `MCH:guidance ${act}${settled ? ":settled" : ""}: ${b.gs} → ${now}`;
          if (!causes.has(k)) causes.set(k, [...path]);
          v.push({ id: "MCH:guidance", why: k });
        } else if (!settled) machineSeen.add(`${b.gs} --${act}--> ${now}`);
      }
      return v;
    },
    settle: (w) => void w.fly(1 / 3),
    depth: DEPTH,
    ...over,
  };
}

const show = (r: ReturnType<typeof explore>, causes: Map<string, string[]>) => {
  console.log(
    `  explored: ${r.states} states, ${r.transitions} transitions, ${r.replays} replays, ${(r.ms / 1000).toFixed(1)} s, depth ${DEPTH}`,
  );
  for (const [k, p] of [...causes].sort()) console.log(`  ✗ ${k}   (e.g. ${p.join(" → ")})`);
  for (const x of r.thrown.slice(0, 5)) console.log(`  ! threw ${x.path.join(" → ")} : ${x.error}`);
};

describe("aircraft automations, explored on the real controller", () => {
  test("no cause beyond the dated baseline, none of the baseline gone unnoticed", () => {
    const causes = new Map<string, string[]>();
    const r = explore(spec(causes));
    show(r, causes);
    console.log(`  machine: ${GUIDANCE_MACHINE.states.length} states, ${machineSeen.size} distinct real steps inside it`);
    expect(r.thrown).toEqual([]);
    const known = new Set(FLIGHT_BASELINE.filter((b) => b.depth <= DEPTH).map((b) => b.cause));
    const fresh = [...causes.keys()].filter((k) => !known.has(k)).sort();
    const fixed = [...known].filter((k) => !causes.has(k)).sort();
    expect({ fresh, fixed }).toEqual({ fresh: [], fixed: [] });
  }, 600_000);

  test("positive witness: aarOff() made a no-op is caught (the mutation the 7 Dec proofs let through)", () => {
    const P = CameraController.prototype;
    const real = P.aarOff;
    P.aarOff = () => {};
    try {
      const causes = new Map<string, string[]>();
      explore(spec(causes, { depth: 2 }));
      const known = new Set(FLIGHT_BASELINE.map((b) => b.cause));
      const fresh = [...causes.keys()].filter((k) => !known.has(k));
      console.log(`  caught: ${fresh.join(" · ")}`);
      expect(fresh).toContain("FLT-2:RELEASE-ALL release");
    } finally {
      P.aarOff = real;
    }
  }, 600_000);

  test("positive witness: the guidance arbiter made a no-op is caught (the 51 V1 causes come back)", () => {
    const P = CameraController.prototype;
    const real = P.takeGuidance;
    P.takeGuidance = () => null;
    try {
      const causes = new Map<string, string[]>();
      explore(spec(causes, { depth: 2 }));
      const keys = [...causes.keys()];
      console.log(`  caught ${keys.length}: ${keys.slice(0, 6).join(" · ")} …`);
      expect(keys).toContain("FLT-1:ONE-GUIDANCE break: break engaged over ils");
      expect(keys).toContain("FLT-5:EJECTED-NOTHING ils: ils engaged");
    } finally {
      P.takeGuidance = real;
    }
  }, 600_000);

  test("positive witness: an order refused after letting the others go leaves the declared machine (caught by refinement only)", () => {
    const P = CameraController.prototype;
    const real = P.orbitStart;
    // (a start that hands the jet over, then refuses: the flying automation lost for nothing — no invariant FLT-1..6 sees it)
    P.orbitStart = function (this: CameraController) {
      this.takeGuidance("orbit");
      return "Orbit: refused";
    };
    try {
      const causes = new Map<string, string[]>();
      explore(spec(causes, { depth: 2 }));
      const keys = [...causes.keys()];
      console.log(`  caught: ${keys.join(" · ")}`);
      expect(keys.some((k) => k.startsWith("FLT-"))).toBe(false);
      expect(keys).toContain("MCH:guidance orbit: f35:ils → f35:idle");
    } finally {
      P.orbitStart = real;
    }
  }, 600_000);

  test("positive witness: the F-35 guard of trapLand taken away is caught on the A320", () => {
    const P = CameraController.prototype;
    const real = P.trapLand;
    // (the guard's effect taken away: the A320 asked for a trap is answered as the F-35 would be)
    P.trapLand = function (this: CameraController, ...a: Parameters<typeof real>) {
      const was = fleet.active;
      if (was === "a320") fleet.active = "f35";
      try {
        return real.apply(this, a);
      } finally {
        fleet.active = was;
      }
    };
    try {
      const causes = new Map<string, string[]>();
      explore(spec(causes, { depth: 2 }));
      const fresh = [...causes.keys()].filter((k) => k.startsWith("FLT-3"));
      console.log(`  caught: ${fresh.join(" · ")}`);
      expect(fresh).toContain("FLT-3:CRAFT-GUARD trap");
    } finally {
      P.trapLand = real;
    }
  }, 600_000);
});
