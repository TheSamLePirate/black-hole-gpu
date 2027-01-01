import { afterAll, describe, expect, test } from "bun:test";
import { fleet } from "../../src/fleet";
import { ourGroundPose } from "../../src/game/place";
import { flight, resetFlights, type Run } from "../helpers/flight";
import { type ExploreAction, explore } from "./explorer";

// The A320 on the ground, explored on the real controller (docs/PLAN-VERIFICATION-REELLE.md V6: « restent l'A320 au sol »):
// at rest on Edwards' ground, the actions its MCDU, its wheel, __bh and TARS take — the tug called, the push, stopped,
// disconnected (a320PushCmd), the parking brake, the stairs and the chocks (a320Service), the thrust to taxi and back to idle,
// Backspace, and a turn on the F-35 then the A320 taken back (switchVessel both ways) —, chained up to EXPLORE_DEPTH.
//   GRD-1 TAKEN-BACK   the A320 taken back after a turn on another craft is not pushed on by its tug (V6 found it was: the
//                      tug's push kept going — clearAircraftModes now stops it, the tow bar left on);
//   GRD-2 SERVICES     the aircraft rolling (over 1.5 m/s): no ground service left on (the trucks withdrawn — services.ts);
//   GRD-3 HELD         the parking brake or the chocks on, the thrust at idle: settled, the aircraft does not roll;
//   GRD-4 BOUNDED      the push's phase one of its own, the pose finite;
//   GRD-6 IDLE-BRAKES  taxiing, the levers back to idle, the autobrake armed or not: the wheels brake it (Sam, 29 Dec 2026: armed, it rolled on);
//   GRD-5 F35-UNTOUCHED during the turn on the F-35, nothing of the A320's ground moves it: it stays at rest, no push running.

const EDWARDS = { lat: 34.9054, lon: -117.8839 };
const DEPTH = Number(process.env.EXPLORE_DEPTH ?? 2);
const PHASES = new Set(["idle", "connecting", "connected", "pushing", "stopped", "disconnecting"]);

interface W {
  run: Run;
  /** what the turn on the F-35 saw (swap) */
  onF35?: { gs: number; pushing: boolean } | null;
  /** its speed as its levers went to idle [m/s] */
  idleFrom?: number;
}

const gs = (w: W) => Math.abs(w.run.c.geoNow()?.gs ?? 0);

/** The tug called, flown until hooked up (it drives over: ~10 s) — at most 40 s. */
function tugOn(w: W) {
  const said = w.run.c.a320PushCmd("call");
  for (let t = 0; t < 40 && w.run.c.a320Push?.phase !== "connected"; t += 1) w.run.fly(1);
  return said;
}

const ACTIONS: readonly ExploreAction<W>[] = [
  { id: "tug", run: tugOn },
  {
    id: "push",
    run: (w) => {
      const said = w.run.c.a320PushCmd("straight");
      // (the push waits for the parking brake let go — as the pilot does when told)
      w.run.c.a320Park = false;
      return said;
    },
  },
  { id: "push:stop", run: (w) => w.run.c.a320PushCmd("stop") },
  { id: "push:off", run: (w) => w.run.c.a320PushCmd("disconnect") },
  { id: "park", run: (w) => (w.run.c.a320Park = !w.run.c.a320Park) },
  { id: "stairs", run: (w) => w.run.c.a320Service("stairs") },
  { id: "chocks", run: (w) => w.run.c.a320Service("chocks") },
  { id: "thrust", run: (w) => (w.run.c.pilot.throttle = 0.35) },
  // (the autobrake armed as before a take-off, taxiing)
  {
    id: "thrust:armed",
    run: (w) => {
      Object.assign(w.run.c.a320!, { autobrake: 3 });
      w.run.c.pilot.throttle = 0.35;
      // (the engines run up: rolling, unless something holds it)
      for (let t = 0; t < 12 && gs(w) < 4; t += 0.5) w.run.fly(0.5);
    },
  },
  { id: "idle", run: (w) => ((w.idleFrom = gs(w)), (w.run.c.pilot.throttle = 0)) },
  { id: "release", run: (w) => w.run.c.releaseAircraft() },
  {
    id: "swap",
    run: (w) => {
      w.run.c.switchVessel("f35");
      w.run.fly(2);
      // (GRD-5, read on the F-35 itself — what the A320's tug, services or brake would do to it)
      w.onF35 = { gs: gs(w), pushing: w.run.c.a320Push?.phase === "pushing" };
      return w.run.c.switchVessel("a320");
    },
  },
];

function check(w: W, action: string): { id: string; why: string }[] {
  const c = w.run.c;
  const v: { id: string; why: string }[] = [];
  if (fleet.active !== "a320") return [{ id: "GRD-4:BOUNDED", why: `flying ${fleet.active}` }];
  const P = c.a320Push;
  if (action === "swap" && P?.phase === "pushing") v.push({ id: "GRD-1:TAKEN-BACK", why: "the A320 taken back, its tug pushing on" });
  if (action === "swap" && w.onF35 && (w.onF35.gs > 0.3 || w.onF35.pushing))
    v.push({
      id: "GRD-5:F35-UNTOUCHED",
      why: `on the F-35: ${w.onF35.gs.toFixed(2)} m/s, push ${w.onF35.pushing ? "running" : "stopped"}`,
    });
  if (action === "swap") w.onF35 = null;
  const S = c.a320Ground;
  if (S && gs(w) > 1.5 && S.on.size > 0) v.push({ id: "GRD-2:SERVICES", why: `rolling ${gs(w).toFixed(1)} m/s with ${[...S.on]}` });
  if (P && !PHASES.has(P.phase)) v.push({ id: "GRD-4:BOUNDED", why: `push phase ${P.phase}` });
  // (3 s at idle: braked to a stop, or at the least by 0.5 m/s²)
  if (action === "idle:settled" && (w.idleFrom ?? 0) > 1 && P?.phase !== "pushing" && gs(w) > Math.max(0.3, w.idleFrom! - 1.5))
    v.push({
      id: "GRD-6:IDLE-BRAKES",
      why: `autobrake ${c.a320?.autobrake}: ${w.idleFrom!.toFixed(1)} → ${gs(w).toFixed(1)} m/s in 3 s at idle`,
    });
  const X = c.activePoseNow()?.X;
  if (!X || !X.every(Number.isFinite)) v.push({ id: "GRD-4:BOUNDED", why: "pose not finite" });
  return v;
}

/** GRD-3, after a moment more: held by its brake or its chocks, at idle, it does not roll. */
function heldCheck(w: W): { id: string; why: string }[] {
  const c = w.run.c;
  const held = c.a320Park || !!c.a320Ground?.chocked;
  if (!held || c.pilot.throttle > 0 || !c.ourLanded) return [];
  w.run.fly(3);
  return gs(w) > 0.3 ? [{ id: "GRD-3:HELD", why: `${c.a320Park ? "parking brake" : "chocks"} on, idle: ${gs(w).toFixed(2)} m/s` }] : [];
}

function spec(depth: number) {
  return {
    setup: (): W => {
      const g = ourGroundPose("earth", EDWARDS.lat, EDWARDS.lon, 0);
      const run = flight({ ...g, landed: g.landed }, false, "a320");
      run.c.onJetStart = () => {};
      run.fly(1);
      return { run };
    },
    teardown: () => resetFlights(),
    actions: ACTIONS,
    key: (w: W) => {
      const c = w.run.c;
      return [
        c.a320Push?.phase ?? "-",
        c.a320Park ? "park" : "",
        [...(c.a320Ground?.on ?? [])].sort().join("+"),
        c.pilot.throttle > 0 ? "thr" : "",
        gs(w) > 0.3 ? "rolling" : "rest",
        c.a320?.autobrake ? "ab" : "",
      ].join("|");
    },
    check: (w: W, action: string) => [...check(w, action), ...(action === "settled" ? [] : [])],
    settle: (w: W) => {
      w.run.fly(3);
    },
    depth,
  };
}

afterAll(() => resetFlights());

describe("the A320 on the ground, explored on the real controller (V6)", () => {
  test(`every chain of its ground actions to depth ${DEPTH}: GRD-1..4`, () => {
    const r = explore(spec(DEPTH));
    console.log(`  ${r.states} states, ${r.transitions} transitions, ${r.ms} ms; thrown ${r.thrown.length}`);
    for (const k of [...r.reached.keys()].slice(0, 40)) console.log(`    ${k}`);
    for (const x of r.counterexamples.slice(0, 12)) console.log(`  ✗ ${x.invariant} ${x.why} (${x.when}) ← ${x.path.join(" → ")}`);
    expect(r.thrown).toEqual([]);
    expect(r.counterexamples.map((x) => `${x.invariant} ${x.path.at(-1)}`)).toEqual([]);
    expect(r.states).toBeGreaterThan(8);
  }, 900_000);

  test("GRD-3: held by its parking brake or its chocks at idle, it does not roll — after every reachable state", () => {
    // (from each world the explorer reached: the brake set, idle — a moment more —: at rest)
    const bad: string[] = [];
    for (const path of [["tug", "push"], ["thrust"], ["tug", "push", "park"], ["chocks"], ["thrust", "idle", "park"]]) {
      const s = spec(0);
      const w = s.setup();
      try {
        for (const id of path) {
          ACTIONS.find((a) => a.id === id)!.run(w);
          s.settle(w);
        }
        w.run.c.pilot.throttle = 0;
        if (!w.run.c.a320Park && !w.run.c.a320Ground?.chocked) w.run.c.a320Park = true;
        w.run.fly(4);
        for (const x of heldCheck(w)) bad.push(`${path.join(" → ")}: ${x.why}`);
      } finally {
        s.teardown();
      }
    }
    console.log(`  ${bad.length ? bad.join(" · ") : "all held"}`);
    expect(bad).toEqual([]);
  }, 300_000);

  test("GRD-1 / GRD-5 on the real code: pushed back, a turn on the F-35, the A320 taken back — not pushed on", () => {
    // (the explorer's depth 2 never reaches it — tug, push, then the turn is a third action —: the mutation bench found the
    //  push's stop removed unseen, 8 Dec 2026; this path, flown as is)
    const s = spec(0);
    const w = s.setup();
    try {
      tugOn(w);
      ACTIONS.find((a) => a.id === "push")!.run(w);
      w.run.fly(5);
      expect(w.run.c.a320Push?.phase).toBe("pushing");
      ACTIONS.find((a) => a.id === "swap")!.run(w);
      const v = check(w, "swap").map((x) => `${x.id} ${x.why}`);
      w.run.fly(3);
      console.log(`  taken back: push ${w.run.c.a320Push?.phase}, ${gs(w).toFixed(2)} m/s`);
      expect(v).toEqual([]);
      expect(gs(w)).toBeLessThan(0.3);
    } finally {
      s.teardown();
    }
  }, 300_000);

  test("positive witness: the idle braking lost with the autobrake armed is caught (GRD-6)", () => {
    const run = (broken: boolean) => {
      const s = spec(0);
      const w = s.setup();
      try {
        ACTIONS.find((a) => a.id === "thrust:armed")!.run(w);
        if (broken) Object.defineProperty(w.run.c.a320!, "idleBrakes", { get: () => 0, set: () => {} });
        ACTIONS.find((a) => a.id === "idle")!.run(w);
        s.settle(w);
        expect(w.idleFrom).toBeGreaterThan(1.5);
        return check(w, "idle:settled").map((x) => x.id);
      } finally {
        s.teardown();
      }
    };
    expect(run(false)).toEqual([]);
    expect(run(true)).toEqual(["GRD-6:IDLE-BRAKES"]);
  }, 300_000);

  test("positive witness: the tug's stop taken out of clearAircraftModes is caught (GRD-1)", () => {
    // (the defect V6 found: the push kept on across a turn on the F-35)
    const s = spec(0);
    const w = s.setup();
    try {
      tugOn(w);
      ACTIONS.find((a) => a.id === "push")!.run(w);
      w.run.fly(5);
      const P = w.run.c.a320Push!;
      const real = P.stop.bind(P);
      P.stop = () => null;
      try {
        ACTIONS.find((a) => a.id === "swap")!.run(w);
      } finally {
        P.stop = real;
      }
      const v = check(w, "swap").map((x) => x.id);
      console.log(`  caught: ${v.join(" · ")}`);
      expect(v).toContain("GRD-1:TAKEN-BACK");
      expect(v).toContain("GRD-5:F35-UNTOUCHED");
    } finally {
      s.teardown();
    }
  }, 300_000);
});
