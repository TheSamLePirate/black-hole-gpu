import { describe, expect, test } from "bun:test";
import { Fmgc, type FmgcIn } from "../../src/a320/fmgc/fmgc";
import { coverageOf, edgeKey } from "../../src/verify/coverage";
import { A320_PHASES, type A320Phase, type A320PhaseEvent } from "../../src/verify/machines/a320-phases";
import { type ExploreAction, explore } from "./explorer";

// The A320's flight phases explored on the real FMGC (docs/PLAN-VERIFICATION-REELLE.md, V10 lot 10). The A320 avionics pillar
// had a six-line BFS of phases written by hand (A320-5): it walked its own list. Here the real `Fmgc` (src/a320/fmgc/fmgc.ts) is
// stepped frame by frame through what an aircraft does and what its crew asks — the levers at FLX or TOGA on the ground, the
// lift-off, the acceleration height, an altitude reached, a descent or a climb pulled on the FCU, the flaps, APPR armed down to
// LAND on the ILS, NAV flown to the DECEL point, the wheels on the runway, slowed — chained in every order up to DEPTH. The
// aircraft's motion is the world's (its altitude, speed, on the ground or not, set by each event); the modes and the phase are the
// FMGC's own, frame by frame.
//   A320-PHASES          every phase change the FMGC makes is an edge of the declared machine (src/verify/machines/a320-phases.ts);
//   A320-PHASES-COVERED  every edge of it is made (no phase, no change, the code never takes);
//   A320-GO-AROUND       TOGA in the approach, in the air: the go-around at once, SRS and GA TRK (the FMGC's goAround).

const DEPTH = Number(process.env.EXPLORE_DEPTH ?? 11);
const DT = 0.25;

interface Env {
  ground: boolean;
  /** the altitude over the field [ft] (the field at 0) */
  alt: number;
  vs: number;
  gs: number;
  detent: number;
  flap: number;
  ils: boolean;
  lnav: boolean;
  decel: number | null;
}

interface Change {
  from: A320Phase;
  to: A320Phase;
  ev: A320PhaseEvent;
  lat: string;
  vert: string;
  apprArm: boolean;
  athr: boolean;
}

/** the FMGC right after its goAround (spied on the instance: the real method run, its outcome read before the frame goes on) */
interface GoAround {
  phase: string;
  lat: string;
  vert: string;
  vertArmed: string[];
  armed: boolean;
  athr: boolean;
  detent: number;
}

interface W {
  F: Fmgc;
  e: Env;
  /** the event being flown, the changes it made */
  ev: A320PhaseEvent | null;
  changes: Change[];
  /** the changes made while the world was held as it was, after the action's 5 s (none: the phase settles) */
  held: Change[];
  /** the go-arounds the action made */
  ga: GoAround[];
  /** the witness's: the go-around taken away */
  noGoAround?: boolean;
}

function input(w: W): FmgcIn {
  const { e } = w;
  const air = !e.ground;
  const ias = air ? 250 : e.gs;
  return {
    dt: DT,
    ias,
    mach: ias / 600,
    tas: ias,
    alt: e.alt,
    vs: e.vs,
    ra: air ? (e.alt < 2500 ? e.alt : null) : 0,
    hdg: 90,
    trk: 90,
    gs: e.gs,
    fpa: 0,
    onGround: e.ground,
    lever: e.detent / 6,
    detent: e.detent,
    flex: true,
    flapLever: e.flap,
    gearDown: e.ground || e.alt < 2000,
    vls: 130,
    vmax: 340,
    greenDot: 210,
    s: 180,
    f: 150,
    v2: 140,
    alphaFloor: false,
    n1: { idle: 20, clb: 85, mct: 90, flex: 88, toga: 95, now: 50 },
    ils: e.ils ? { loc: 0, gs: 0, course: 90, dme: 3, across: 0 } : null,
    lnav: e.lnav ? { hdg: 90, active: "WPT" } : null,
    cstr: null,
    vprof: e.decel !== null ? { td: null, decel: e.decel, vdev: null } : null,
    stick: [0, 0],
    rwyHdg: 90,
    accelAgl: 1500,
    gw: 64000,
    elev: 0,
  };
}

/** The world flown `s` seconds as it is, each phase change recorded under the event flown. */
function fly(w: W, s: number) {
  for (let t = 0; t < s; t += DT) {
    const from = w.F.phase;
    w.F.step(input(w));
    if (w.F.phase !== from && w.ev)
      w.changes.push({ from, to: w.F.phase, ev: w.ev, lat: w.F.lat, vert: w.F.vert, apprArm: w.F.apprArm || w.F.locArm, athr: w.F.athr });
  }
}

const air = (w: W, alt: number, vs: number) => Object.assign(w.e, { ground: false, alt, vs, gs: 250 });
/** LAND, FLARE: the autoland is only left by a go-around (TOGA) or on the runway — no climb nor level-off flown out of it */
const landing = (w: W) => w.F.vert === "LAND" || w.F.vert === "FLARE";

// (each event only where an aircraft can do it: the ground's on the ground, the lift-off from the take-off's roll, the
// acceleration height and the touchdown from low — no jump from the cruise to the runway)
const ACTION: Record<A320PhaseEvent, (w: W) => void> = {
  // (at the gate, before the first flight: the flight placed in the air — the game's newFlight in the air)
  place: (w) => {
    if (w.F.phase === "preflight" && w.e.ground && w.e.gs === 0) Object.assign(air(w, 10000, 0), { detent: 2 });
  },
  ground: (w) => {
    if (w.e.ground) Object.assign(w.e, { vs: 0, gs: 10, detent: 0, ils: false, decel: null });
  },
  flx: (w) => {
    if (w.e.ground) Object.assign(w.e, { vs: 0, gs: 60, detent: 4, ils: false, decel: null });
  },
  toga: (w) => Object.assign(w.e, { detent: 6, vs: w.e.ground ? 0 : 1500, gs: w.e.ground ? 60 : 250 }),
  lift: (w) => {
    if (w.e.ground && w.e.detent >= 4) air(w, 300, 1500); // (the levers where the take-off set them)
  },
  accel: (w) => {
    // (a climb: not with a descent's mode engaged)
    if (!w.e.ground && w.e.alt < 1500 && !landing(w) && !/DES/.test(w.F.vert))
      Object.assign(air(w, 3000, 1500), { detent: 2, flap: 0, ils: false });
  },
  level: (w) => {
    if (w.e.ground || landing(w)) return;
    Object.assign(air(w, w.F.alt, 0), { detent: 2, ils: false });
  },
  des: (w) => {
    if (w.e.ground || landing(w)) return;
    Object.assign(w.e, { vs: -1500, ils: false });
    w.F.alt = Math.max(Math.round(w.e.alt / 100) * 100 - 3000, 100);
    w.F.altPull(input(w));
  },
  clb: (w) => {
    if (w.e.ground || landing(w)) return;
    Object.assign(w.e, { vs: 1500, ils: false });
    w.F.alt = Math.min(Math.round(w.e.alt / 100) * 100 + 3000, 39000);
    w.F.altPull(input(w));
  },
  flaps: (w) => {
    w.e.flap = w.e.flap ? 0 : 1;
  },
  ils: (w) => {
    if (w.e.ground) return;
    Object.assign(air(w, 300, -700), { detent: 2, ils: true });
    if (!w.F.apprArm && w.F.lat !== "LOC*" && w.F.lat !== "LOC" && w.F.lat !== "LAND") w.F.apprToggle();
  },
  // (a step of 300 ft down pulled — a level change, not a descent: the FMGC's phase wants the FCU 500 ft below)
  step: (w) => {
    if (w.e.ground || landing(w) || w.e.alt < 1000) return;
    w.F.alt = Math.round(w.e.alt / 100) * 100 - 300;
    w.F.altPull(input(w));
  },
  // (the flight plan flown: NAV, its DECEL point 20 NM ahead)
  nav: (w) => {
    if (w.e.ground) return;
    Object.assign(w.e, { lnav: true, decel: 20 });
    w.F.lnavNow(true);
    w.F.hdgPush();
  },
  // (a heading pulled: NAV left)
  hdg: (w) => {
    if (!w.e.ground) w.F.hdgPull(input(w));
  },
  // (the plan's DECEL point reached — NAV flown or not)
  decel: (w) => {
    if (!w.e.ground && w.e.lnav) w.e.decel = 0;
  },
  // (APPR pressed, no ILS received yet: armed — or disarmed)
  appr: (w) => {
    if (!w.e.ground) w.F.apprToggle();
  },
  touch: (w) => {
    if (!w.e.ground && w.e.alt < 1500) Object.assign(w.e, { ground: true, alt: 0, vs: 0, gs: 120, detent: 0 });
  },
};

const ACTIONS: readonly ExploreAction<W>[] = (Object.keys(ACTION) as A320PhaseEvent[]).map((ev) => ({
  id: ev,
  run: (w: W) => {
    w.ev = ev;
    w.changes = [];
    w.held = [];
    w.ga = [];
    ACTION[ev](w);
    fly(w, 5);
  },
}));

type Spied = { goAround(i: FmgcIn): void };
const build = (noGoAround = false): W => {
  const F = new Fmgc();
  const w: W = {
    F,
    e: { ground: true, alt: 0, vs: 0, gs: 0, detent: 0, flap: 0, ils: false, lnav: false, decel: null },
    ev: null,
    changes: [],
    held: [],
    ga: [],
    noGoAround,
  };
  const real = (F as unknown as Spied).goAround.bind(F);
  (F as unknown as Spied).goAround = (i: FmgcIn) => {
    // (the witness: TOGA not heard)
    if (noGoAround) return;
    real(i);
    w.ga.push({
      phase: F.phase,
      lat: F.lat,
      vert: F.vert,
      vertArmed: [...F.vertArmed],
      armed: F.apprArm || F.locArm,
      athr: F.athr,
      detent: i.detent,
    });
  };
  return w;
};

/** what the phases' future depends on: the phase, the modes, the aircraft's state and the FCU's altitude against it */
const key = (w: W) => {
  const { F, e } = w;
  const fcu = Math.sign(Math.round((F.alt - e.alt) / 250));
  return [
    F.phase,
    F.lat,
    F.vert,
    F.apprArm ? "appr" : "",
    e.ground ? `g${e.gs >= 30 ? "fast" : e.gs > 0 ? "slow" : "gate"}` : `a${e.alt < 1500 ? "low" : e.alt < 2000 ? "mid" : "high"}`,
    `d${e.detent}`,
    `f${e.flap}`,
    e.ils ? "ils" : "",
    e.lnav ? `lnav${e.decel}` : "",
    `fcu${fcu}`,
    // (TOGA set on the runway and not yet flown — the FMGC's latch: a touch-and-go's)
    (F as unknown as { togaSet: boolean }).togaSet ? "togaSet" : "",
  ].join("|");
};

const seen = new Set<string>();
function check(w: W, action: string, before?: unknown): { id: string; why: string }[] {
  const v: { id: string; why: string }[] = [];
  for (const c of w.changes) {
    seen.add(edgeKey(c.from, c.ev, c.to));
    if (!A320_PHASES.allows(c.from, c.ev, c.to)) v.push({ id: "A320-PHASES", why: `${c.from} --${c.ev}--> ${c.to}` });
  }
  if (w.held.length)
    v.push({ id: "A320-SETTLED", why: `held still, the phase changes again: ${w.held.map((c) => `${c.from} → ${c.to}`).join(", ")}` });
  const b = before as { phase: A320Phase; ground: boolean; detent: number; lat: string } | undefined;
  // (TOGA SET in the air in the approach or LAND flown — in any phase —, or set on the runway in the approach — a touch-and-go —,
  // flown at the lift-off: the go-around, once — SRS, GA TRK, CLB armed, APPR disarmed, the A/THR engaged)
  const must =
    (action === "toga" && b && !b.ground && b.detent < 6 && (b.phase === "approach" || b.lat === "LAND")) ||
    (action === "lift" && b?.phase === "approach" && b.ground && b.detent >= 6);
  const ga = w.ga[0];
  if (must && !ga) v.push({ id: "A320-GO-AROUND", why: `TOGA set (${b?.phase}, ${b?.lat}): no go-around` });
  if (ga && (ga.phase !== "go around" || ga.lat !== "GA TRK" || ga.vert !== "SRS" || !ga.vertArmed.includes("CLB") || ga.armed || !ga.athr))
    v.push({ id: "A320-GO-AROUND", why: `the go-around's modes: ${JSON.stringify(ga)}` });
  // (never without TOGA, never twice for one TOGA)
  if (w.ga.some((g) => g.detent < 6)) v.push({ id: "A320-GO-AROUND", why: "a go-around with the levers below TOGA" });
  if (w.ga.length > 1) v.push({ id: "A320-GO-AROUND", why: `${w.ga.length} go-arounds for one TOGA` });
  return v;
}

const spec = (noGoAround = false) => ({
  setup: () => build(noGoAround),
  actions: ACTIONS,
  key,
  before: (w: W) => ({ phase: w.F.phase, ground: w.e.ground, detent: w.e.detent, lat: w.F.lat }),
  check,
  settle: (w: W) => {
    const n = w.changes.length;
    fly(w, 1);
    w.held = w.changes.slice(n);
  },
  depth: DEPTH,
});

describe("V10 lot 10 — the A320's flight phases on the real FMGC", () => {
  test("A320-PHASES / A320-PHASES-COVERED / A320-GO-AROUND: every change an edge, every edge made, TOGA goes around", () => {
    seen.clear();
    const r = explore(spec());
    const cov = coverageOf(A320_PHASES, seen);
    // (the phase changes the machine counts: its edges that change the phase — the "=" ones are the events that leave it)
    const changing = cov.holes.filter((k) => {
      const [from, rest] = k.split(" --");
      return !rest!.endsWith(`> ${from}`);
    });
    console.log(
      `a320-phases: ${r.states} states, ${r.transitions} transitions, ${r.replays} replays, ${r.ms} ms; ` +
        `phase changes seen ${[...seen].length}: ${[...seen].sort().join(" · ")}`,
    );
    expect(A320_PHASES.problems()).toEqual([]);
    expect({
      "A320-PHASES": r.counterexamples.filter((c) => c.invariant === "A320-PHASES").map((c) => `${c.why} ← ${c.path.join(" ")}`),
      "A320-GO-AROUND": r.counterexamples.filter((c) => c.invariant === "A320-GO-AROUND").map((c) => `${c.why} ← ${c.path.join(" ")}`),
      "A320-SETTLED": r.counterexamples.filter((c) => c.invariant === "A320-SETTLED").map((c) => `${c.why} ← ${c.path.join(" ")}`),
      "A320-PHASES-COVERED": changing,
      thrown: r.thrown.map((x) => `${x.error} ← ${x.path.join(" ")}`),
    }).toEqual({ "A320-PHASES": [], "A320-GO-AROUND": [], "A320-SETTLED": [], "A320-PHASES-COVERED": [], thrown: [] });
  }, 120_000);

  /** a path of events flown on a fresh world */
  const walk = (...path: A320PhaseEvent[]) => {
    const w = build();
    for (const ev of path) ACTIONS.find((a) => a.id === ev)!.run(w);
    return w;
  };

  test("the go-around is the levers SET to TOGA: left there, levelled with the flaps out, it does not go around again", () => {
    // (placed at 10 000 ft, down to the FCU's 5000 ft, the flaps out — the approach —, TOGA: around, levelled at once at 5000 ft
    // — the climb, the cruise, the approach again with the flaps out. Before 9 Dec 2026 the levers still at TOGA went around again
    // every frame: SRS re-engaged, the altitude never held)
    const w = walk("place", "level", "flaps", "toga");
    expect(w.F.phase).toBe("approach");
    const n = w.changes.length;
    fly(w, 5);
    expect({ changes: w.changes.slice(n).map((c) => `${c.from} → ${c.to}`), vert: w.F.vert }).toEqual({ changes: [], vert: "ALT" });
  });

  test("landed from the descent, no approach phase: the flight done, the next take-off one", () => {
    // (a descent flown to the runway without the flaps nor the ILS: before 9 Dec 2026 the phase stayed « descent » on the ground,
    // the FLX take-off never a TAKEOFF phase)
    const w = walk("flx", "lift", "accel", "des", "level", "touch", "ground");
    expect(w.F.phase).toBe("done");
    ACTIONS.find((a) => a.id === "flx")!.run(w);
    expect(w.F.phase).toBe("takeoff");
  });

  test("a touch-and-go: TOGA set on the runway in the approach goes around at the lift-off", () => {
    const w = walk("place", "ils", "touch", "toga", "lift");
    expect([w.F.phase, w.F.lat, w.F.vert]).toEqual(["go around", "GA TRK", "SRS"]);
  });

  test("witness: TOGA in the approach not heard is caught (A320-GO-AROUND)", () => {
    seen.clear();
    const r = explore({ ...spec(true), depth: Math.min(DEPTH, 9) });
    expect(r.counterexamples.some((c) => c.invariant === "A320-GO-AROUND")).toBe(true);
  }, 120_000);
});
