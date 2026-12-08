import { afterAll, describe, expect, test } from "bun:test";
import { fleet } from "../../src/fleet";
import type { Auto, Hold } from "../../src/pilot";
import { M_METRES } from "../../src/units";
import type { VesselId } from "../../src/vessels";
import { overPlace, resetFlights, type Run, TRANQUILITY } from "../helpers/flight";
import { type ExploreAction, explore } from "./explorer";

// The spacecraft — the Ranger, the Lander, the Endurance — over the REAL controller (docs/PLAN-VERIFICATION-REELLE.md V6; CLAUDE.md:
// every craft's state always reachable, bounded, reversible — Backspace cuts 100 % of the automations). Each world a craft over the
// Moon; the actions the keys, the wheel, TARS and the lessons call: each autopilot mode (Pilot.setAuto — what pilotAuto, the
// lessons and TARS run), each hold (Pilot.setHold), the recovery (recoverStart), Backspace's flight part (releaseFlight — main.ts's
// releaseControls calls it) and the craft changed (switchVessel). Flown a third of a second after each.

const AUTOS: Exclude<Auto, "none">[] = [
  "hover",
  "circularize",
  "approach",
  "orbit",
  "node",
  "transfer",
  "land",
  "takeoff",
  "dock",
  "entry",
  "burns",
  "keep",
];
const HOLDS: Exclude<Hold, "none">[] = [
  "prograde",
  "retrograde",
  "radialOut",
  "radialIn",
  "normal",
  "antinormal",
  "target",
  "antiTarget",
  "maneuver",
];
const VESSELS: VesselId[] = ["ranger", "lander", "endurance"];

/** What flies the spacecraft now: its autopilot, its hold, its recoveries (empty: nothing — the pilot's hands). */
export function vesselOn(r: Run): string[] {
  const c = r.c;
  const out: string[] = [];
  if (c.pilot.auto !== "none") out.push(`auto:${c.pilot.auto}`);
  if (c.pilot.hold !== "none") out.push(`hold:${c.pilot.hold}`);
  if (c.spaceRecover) out.push("spaceRecover");
  if (c.recovering) out.push("recovering");
  return out;
}

interface W {
  run: Run;
  start: VesselId;
}

const WORLDS: { id: string; setup: () => Run }[] = [
  { id: "ranger-moon", setup: () => overPlace("moon", TRANQUILITY.lat, TRANQUILITY.lon, 2, true, "ranger") },
  { id: "lander-moon", setup: () => overPlace("moon", TRANQUILITY.lat, TRANQUILITY.lon, 1, true, "lander") },
  { id: "endurance-moon", setup: () => overPlace("moon", TRANQUILITY.lat, TRANQUILITY.lon, 60, false, "endurance") },
];

const ACTIONS: ExploreAction<W>[] = [
  ...AUTOS.map((a) => ({ id: `auto:${a}`, run: (w: W) => w.run.c.pilot.setAuto(a) })),
  ...HOLDS.map((h) => ({ id: `hold:${h}`, run: (w: W) => w.run.c.pilot.setHold(h) })),
  { id: "recover", run: (w: W) => w.run.c.recoverStart() },
  { id: "release", run: (w: W) => w.run.c.releaseFlight() },
  ...VESSELS.map((v) => ({ id: `switch:${v}`, run: (w: W) => w.run.c.switchVessel(v) })),
];
const AUTO_SET = new Set<string>(["none", ...AUTOS]);
const HOLD_SET = new Set<string>(["none", ...HOLDS]);

interface Before {
  craft: string;
}

function check(w: W, step: string, b?: unknown): { id: string; why: string }[] {
  const v: { id: string; why: string }[] = [];
  const action = step.replace(/:settled$/, "");
  const c = w.run.c;
  const on = vesselOn(w.run);
  // VSL-1: Backspace's flight part leaves nothing flying the craft
  if (action === "release" && on.length) v.push({ id: "VSL-1:RELEASE-ALL", why: `after release: ${on}` });
  // VSL-2: a craft taken: nothing of the one left flies it
  const bf = b as Before | undefined;
  // (judged at the switch itself: a moment later a protection may take its own autopilot — the keep-out sphere's station
  //  keeping, the ground's hover: game/spaceguard.ts, `guardTook` — as the GCAS does on an aircraft; that is not carried)
  if (step === action && action.startsWith("switch:") && bf && bf.craft !== fleet.active && on.length)
    v.push({ id: "VSL-2:SWITCH-CLEAN", why: `${bf.craft} → ${action.slice(7)}: ${on}` });
  // VSL-3: the state stays bounded — a known autopilot and hold, the throttle in [0, 1], the craft somewhere finite
  if (!AUTO_SET.has(c.pilot.auto)) v.push({ id: "VSL-3:BOUNDED", why: `auto ${c.pilot.auto}` });
  if (!HOLD_SET.has(c.pilot.hold)) v.push({ id: "VSL-3:BOUNDED", why: `hold ${c.pilot.hold}` });
  if (!(c.pilot.throttle >= 0 && c.pilot.throttle <= 1)) v.push({ id: "VSL-3:BOUNDED", why: `throttle ${c.pilot.throttle}` });
  const X = c.activePoseNow()?.X;
  if (!X || !X.every(Number.isFinite)) v.push({ id: "VSL-3:BOUNDED", why: `pose ${X}` });
  return v;
}

/** The two other spacecraft put beside the flown one (3 km to its side — out of the keep-out sphere, whose guard would take station keeping: game/spaceguard.ts —, the same motion): a craft to take. */
function crewBeside(run: Run) {
  const me = run.c.activePoseNow()!;
  const t = run.c.nowTime();
  for (const v of VESSELS)
    if (v !== fleet.active) {
      const side = me.ax[0]!;
      const X = me.X.map((x, i) => x + side[i]! * (3000 / M_METRES)) as typeof me.X;
      fleet.setFree(v, { ...me, X }, t);
    }
}

const spec = (world: (typeof WORLDS)[number], depth: number) => ({
  setup: (): W => {
    const run = world.setup();
    run.fly(0.5);
    crewBeside(run);
    return { run, start: fleet.active as VesselId };
  },
  teardown: () => resetFlights(),
  actions: ACTIONS,
  key: (w: W) => JSON.stringify({ v: fleet.active, on: vesselOn(w.run) }),
  before: (): Before => ({ craft: fleet.active }),
  check,
  settle: (w: W) => {
    w.run.fly(1 / 3);
  },
  depth,
});

/** The automations a sequence starts from: each autopilot, each hold, the recovery. */
const ENGAGE = ACTIONS.filter((a) => /^(auto|hold):|^recover$/.test(a.id));

describe("the spacecraft's automations, explored on the real controller", () => {
  afterAll(() => resetFlights());

  test("every automation engaged from each world keeps the state bounded and throws nothing (depth 1)", () => {
    const all: string[] = [];
    for (const w of WORLDS) {
      const r = explore(spec(w, Number(process.env.EXPLORE_DEPTH ?? 1)));
      console.log(`  ${w.id}: ${r.states} states, ${r.transitions} transitions, ${Math.round(r.ms)} ms`);
      for (const c of r.counterexamples) all.push(`[${w.id}] ${c.invariant}: ${c.why} — ${c.path.join(" → ")}`);
      for (const t of r.thrown) all.push(`[${w.id}] threw: ${t.error} — ${t.path.join(" → ")}`);
    }
    for (const x of all) console.log(`  ✗ ${x}`);
    expect(all).toEqual([]);
  }, 600_000);

  test("after each automation: Backspace lets everything go, and a craft taken flies nothing of the one left", () => {
    const bad: string[] = [];
    let n = 0;
    for (const w of WORLDS)
      for (const e of ENGAGE)
        for (const then of ["release", ...VESSELS.map((v) => `switch:${v}`)]) {
          const s = spec(w, 2);
          const world = s.setup();
          try {
            e.run(world);
            s.settle(world);
            const before = { craft: fleet.active };
            if (then.endsWith(`:${before.craft}`)) continue;
            ACTIONS.find((a) => a.id === then)!.run(world);
            n++;
            for (const v of s.check(world, then, before)) bad.push(`[${w.id}] ${e.id} → ${then}: ${v.id} ${v.why}`);
          } finally {
            s.teardown();
          }
        }
    console.log(`  ${n} sequences (an automation, then ⌫ or another craft), ${bad.length} wrong`);
    for (const x of bad.slice(0, 20)) console.log(`  ✗ ${x}`);
    expect(bad).toEqual([]);
  }, 600_000);

  test("positive witness: the craft switch carrying the autopilot again (as before V6) is caught", () => {
    const w = WORLDS[0]!;
    const s = spec(w, 2);
    const world = s.setup();
    try {
      world.run.c.pilot.setAuto("hover");
      const before = { craft: fleet.active };
      world.run.c.switchVessel("lander");
      // (what the game did before V6: the autopilot left in place by the switch)
      world.run.c.pilot.auto = "hover";
      expect(s.check(world, "switch:lander", before).map((v) => v.id)).toContain("VSL-2:SWITCH-CLEAN");
    } finally {
      s.teardown();
    }
  });
});
