import { describe, expect, test } from "bun:test";
import { Fmgc } from "../../src/a320/fmgc/fmgc";
import { GUIDANCE } from "../../src/controller/guidance";
import { setGroundHeights } from "../../src/system/our-surface";
import { VESSELS } from "../../src/vessels";
import { CameraController } from "../../src/controls";
import { fleet } from "../../src/fleet";
import { coverageOf, edgeKey, explaining } from "../../src/verify/coverage";
import { flightViolations } from "../../src/verify/flight-invariants";
import { flightKey, guidanceOn, holdsOn } from "../../src/verify/flight-state";
import { GUIDANCE_MACHINE, type GuidanceEvent, type GuidanceState, guidanceStateOf } from "../../src/verify/machines/guidance";
import type { Run } from "../helpers/flight";
import { explore, type ExploreSpec } from "./explorer";
import { GUIDANCE_HOLES } from "./coverage-baseline";
import { FLIGHT_BASELINE } from "./flight-baseline";
import { FLIGHT_ACTIONS, type FlightWorld, onEdwardsRocket, realClimb, teardownWorld, WORLDS } from "./flight-world";

// The aircraft's automations explored on the REAL controller (docs/PLAN-VERIFICATION-REELLE.md, lots V1 and V4): every sequence
// of the real actions up to EXPLORE_DEPTH (default 2) from each of the worlds of flight-world.ts (in the air, over the carrier in
// each F-35 version, on its deck, on the runway), the invariants of src/verify/flight-invariants.ts checked on the live state
// after each action and after a moment of flight; and each world's `live` orders engaged from its start.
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
  // (the C's deck landing is its wires — deckLand routes it —; the C's take-off from the deck its catapult)
  deck: ["take:deck", "take:trap"],
  cat: ["take:cat"],
  sto: ["take:sto", "take:cat"],
  rwy: ["take:rwy"],
  form: ["take:icpt", "take:form"],
  tform: ["take:form"],
  // (a room's formation on another player: the same owner, « form » — ui/netsession.ts; a toggle on the same player, as the
  //  room panel's button: asked again, it ends — formOnAircraft is not one, so « form » stays out of the machine's TOGGLES)
  netform: ["take:form", "end"],
  war: ["take:warAuto"],
  navto: ["other"],
  a320to: ["other"],
  tf: ["other"],
  ap: ["other"],
  stovl: ["other"],
  // (a spacecraft's functions asked of an aircraft: refused — the guidance untouched; FLT-7 judges them)
  "space:hold": ["other"],
  "space:auto": ["other"],
  "space:rcs": ["other"],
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
/** (V11) the guidance machine's edges the real steps were — the event explaining each (src/verify/coverage.ts) */
const guidanceEdges = new Set<string>();

interface Before {
  craft: string;
  /** the guidance machine's state before the step */
  gs: string;
  on: string[];
  /** the state invariants (not the post-conditions) already broken before the step */
  broken: string[];
  /** (V11) the machine's state right after the action, before the moment flown */
  mid?: string;
}

/** The explorer's spec in `world` (by default the first: V1's), collecting each violation's cause into `causes` (its key prefixed
 *  by `tag`). */
function spec(
  causes: Map<string, string[]>,
  over: Partial<ExploreSpec<Run>> = {},
  world: FlightWorld = WORLDS[0]!,
  tag = "",
): ExploreSpec<Run> {
  let path: string[] = [];
  return {
    setup: () => {
      path = [];
      return world.setup();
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
        for (const k of keys) if (!causes.has(tag + k)) causes.set(tag + k, [...path]);
      }
      // (the refinement: the real step is an edge of the declared machine — src/verify/machines/guidance.ts)
      if (b && (GUIDANCE_MACHINE.states as readonly string[]).includes(b.gs)) {
        const settled = action.endsWith(":settled");
        const now = guidanceStateOf(w.c);
        if (!machineTargets(b.gs, act, settled).has(now)) {
          const k = `${tag}MCH:guidance ${act}${settled ? ":settled" : ""}: ${b.gs} → ${now}`;
          if (!causes.has(k)) causes.set(k, [...path]);
          v.push({ id: "MCH:guidance", why: k });
        } else if (!settled) {
          machineSeen.add(`${b.gs} --${act}--> ${now}`);
          // (V11: the edge it was — the first of the action's events that explains it)
          const e = explaining(GUIDANCE_MACHINE, b.gs as GuidanceState, EVENTS[act]!, now as GuidanceState)[0];
          if (e) guidanceEdges.add(edgeKey(b.gs, e, now));
          b.mid = now;
        } else if (b.mid && GUIDANCE_MACHINE.allows(b.mid as GuidanceState, "end", now as GuidanceState))
          guidanceEdges.add(edgeKey(b.mid, "end", now));
      }
      return v;
    },
    settle: (w) => void w.fly(1 / 3),
    depth: DEPTH,
    ...over,
  };
}

/**
 * (V11 lot 3) The automations flown to their end: an order from its world, then the flight in steps of 1/3 s — each change of the
 * guidance judged against the machine's « end » and each step against the invariants — until it ends or `max` seconds. The
 * explorer's depth-2 moment (1/3 s) never reaches an end: these are the machine's « end » edges, counted in the same coverage.
 */
/** Edwards' ground at its field's height (KEDW, 702 m): the worlds have no relief — the ground on the ellipsoid —, and an
 *  airliner flown down its glideslope to the runway's height found no runway there and went round again, for ever (V11 lot 3:
 *  the A320's ILS; with this ground it lands, 20/20). */
const edwardsGround = () => setGroundHeights("earth", () => 702);
const END_RUNS: { world: string; path: string[]; max: number; before?: () => void; prep?: (run: Run) => void }[] = [
  { world: "air-B", path: ["break"], max: 60 },
  { world: "air-B", path: ["recover"], max: 60 },
  { world: "air-B", path: ["aero"], max: 180 },
  // (continuous by design: they end by another order, ⌫, a craft changed, the ground — flown here to show they hold)
  { world: "air-B", path: ["icpt"], max: 240 },
  { world: "air-B", path: ["orbit"], max: 120 },
  { world: "air-B", path: ["hold"], max: 120 },
  // (the refuelling ends full: the systems fly it all in the « auto » mode — assisted, the pilot pushes the probe in himself)
  {
    world: "air-B",
    path: ["tanker"],
    max: 600,
    prep: (run) => {
      run.c.s.f35AarMode = "auto";
      fleet.fuel.f35 = (VESSELS.f35.fuelKg ?? 6000) - 400;
    },
  },
  { world: "air-B", path: ["ils"], max: 900, before: edwardsGround },
  { world: "air-A320", path: ["ils"], max: 1200, before: edwardsGround },
  { world: "climb-B", path: [], max: 60 },
  { world: "carrier-C", path: ["cat"], max: 60 },
  { world: "deck-B", path: ["sto"], max: 60 },
  { world: "carrier-C", path: ["trap"], max: 400 },
  { world: "carrier-B", path: ["deck"], max: 600 },
  { world: "war-land-B", path: ["war"], max: 900, before: edwardsGround },
];

function flyToEnd(e: (typeof END_RUNS)[number], causes: Map<string, string[]>) {
  const w = WORLDS.find((x) => x.id === e.world)!;
  const act = new Map(FLIGHT_ACTIONS.map((a) => [a.id, a]));
  const tag = `[end ${e.world}:${e.path.join(",") || "-"}] `;
  e.before?.();
  const run = w.setup();
  e.prep?.(run);
  const seen: string[] = [];
  try {
    for (const id of e.path) {
      const b = guidanceStateOf(run.c);
      act.get(id)!.run(run);
      const now = guidanceStateOf(run.c);
      const ev = explaining(GUIDANCE_MACHINE, b as GuidanceState, EVENTS[id]!, now as GuidanceState)[0];
      if (ev) guidanceEdges.add(edgeKey(b, ev, now));
      else if (!causes.has(`${tag}MCH:guidance ${id}: ${b} → ${now}`)) causes.set(`${tag}MCH:guidance ${id}: ${b} → ${now}`, e.path);
    }
    let s = guidanceStateOf(run.c);
    seen.push(s);
    let t = 0;
    for (; t < e.max && !s.endsWith(":idle") && s !== "ejected"; t += 1 / 3) {
      run.fly(1 / 3);
      for (const v of flightViolations(run.c, { action: "end" }))
        if (!causes.has(`${tag}${v.id}`)) causes.set(`${tag}${v.id}`, [...e.path, `${t.toFixed(0)} s: ${v.why}`]);
      const now = guidanceStateOf(run.c);
      if (now === s) continue;
      if (GUIDANCE_MACHINE.allows(s as GuidanceState, "end", now as GuidanceState)) guidanceEdges.add(edgeKey(s, "end", now));
      else if (!causes.has(`${tag}MCH:guidance end: ${s} → ${now}`)) causes.set(`${tag}MCH:guidance end: ${s} → ${now}`, e.path);
      seen.push(`${now} (${t.toFixed(0)} s)`);
      s = now;
    }
    console.log(
      `  end ${e.world} ${e.path.join(",") || "(engaged)"}: ${seen.join(" → ")}${s.endsWith(":idle") ? "" : `  — still after ${e.max} s`}`,
    );
  } finally {
    teardownWorld(run);
  }
}

/**
 * (V11 lot 4) Every action tried once from a state the depth-2 exploration never reaches — an automation part-way through: the
 * catapult just launched, the deck take-off off the deck, the wires caught, the deck landing set down. The run re-flown to it for
 * each action; the step judged as the explorer's (the machine's edge, the invariants).
 */
const PROBES: { world: string; path: string[]; fly: number; expect: string }[] = [
  { world: "carrier-C", path: ["cat"], fly: 5, expect: "f35:cat" },
  // (off the bow, the catapult's run still engaged: the air's orders and the wires its own now)
  { world: "carrier-C", path: ["cat"], fly: 9, expect: "f35:cat" },
  { world: "deck-B", path: ["sto"], fly: 8, expect: "f35:sto" },
  // (off the deck, the take-off still engaged: the deck's landing its own again)
  { world: "deck-B", path: ["sto"], fly: 14, expect: "f35:sto" },
  { world: "carrier-C", path: ["trap"], fly: 112, expect: "f35:trap" },
  { world: "carrier-B", path: ["deck"], fly: 160, expect: "f35:deck" },
];

function probeFrom(p: (typeof PROBES)[number], causes: Map<string, string[]>) {
  const w = WORLDS.find((x) => x.id === p.world)!;
  const tag = `[probe ${p.world}:${p.path.join(",")}+${p.fly}s] `;
  const out: string[] = [];
  for (const a of FLIGHT_ACTIONS) {
    const run = w.setup();
    try {
      for (const id of p.path) FLIGHT_ACTIONS.find((x) => x.id === id)!.run(run);
      run.fly(p.fly);
      const b = guidanceStateOf(run.c);
      if (b !== p.expect) {
        out.push(`${a.id}: not reached (${b})`);
        continue;
      }
      const craft = fleet.active;
      a.run(run);
      const now = guidanceStateOf(run.c);
      const ev = explaining(GUIDANCE_MACHINE, b as GuidanceState, EVENTS[a.id]!, now as GuidanceState)[0];
      if (ev) guidanceEdges.add(edgeKey(b, ev, now));
      else if (!causes.has(`${tag}MCH:guidance ${a.id}: ${b} → ${now}`)) causes.set(`${tag}MCH:guidance ${a.id}: ${b} → ${now}`, p.path);
      for (const v of flightViolations(run.c, { action: a.id, craftBefore: craft }))
        if (!causes.has(`${tag}${v.id} ${a.id}`)) causes.set(`${tag}${v.id} ${a.id}`, [...p.path, v.why]);
      if (now !== b) out.push(`${a.id}→${now}`);
    } finally {
      teardownWorld(run);
    }
  }
  console.log(`  probe ${p.world} ${p.path.join(",")} +${p.fly} s (${p.expect}): ${out.join(" · ") || "every action refused"}`);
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
    const thrown: unknown[] = [];
    for (const w of WORLDS) {
      const r = explore(spec(causes, {}, w, w === WORLDS[0] ? "" : `[${w.id}] `));
      console.log(`  world ${w.id} — ${w.text}`);
      show(r, causes);
      thrown.push(...r.thrown.map((x) => ({ world: w.id, ...x })));
      // (the mutation bench — scripts/mutate.ts — asks only whether a cause is found: the first world with one is enough)
      if (process.env.EXPLORE_BAIL && (causes.size || r.thrown.length)) break;
    }
    if (!process.env.EXPLORE_BAIL) for (const e of END_RUNS) flyToEnd(e, causes);
    if (!process.env.EXPLORE_BAIL) for (const p of PROBES) probeFrom(p, causes);
    console.log(`  machine: ${GUIDANCE_MACHINE.states.length} states, ${machineSeen.size} distinct real steps inside it`);
    // (V11: the machine's edges walked by the real code, the holes listed — all the worlds explored, not a bench's bail)
    if (!process.env.EXPLORE_BAIL) {
      const cov = coverageOf(GUIDANCE_MACHINE, guidanceEdges);
      console.log(`  coverage: ${cov.covered.length}/${cov.total} edges of ${cov.machine} walked; ${cov.holes.length} holes`);
      expect(cov.strays).toEqual([]);
      // (the ratchet, at the default depth: no edge walked before lost, no hole walked now left in the list)
      if (DEPTH === 2) {
        const known = new Set(GUIDANCE_HOLES);
        const lost = cov.holes.filter((h) => !known.has(h));
        const walked = GUIDANCE_HOLES.filter((h) => !cov.holes.includes(h));
        for (const h of lost) console.log(`    lost ${h}`);
        for (const h of walked) console.log(`    walked now ${h}`);
        expect({ lost, walked }).toEqual({ lost: [], walked: [] });
      }
    }
    expect(thrown).toEqual([]);
    const known = new Set(FLIGHT_BASELINE.filter((b) => b.depth <= DEPTH).map((b) => b.cause));
    const fresh = [...causes.keys()].filter((k) => !known.has(k)).sort();
    const fixed = [...known].filter((k) => !causes.has(k)).sort();
    expect({ fresh, fixed }).toEqual({ fresh: [], fixed: [] });
  }, 600_000);

  test("each world's orders engage where they apply (a guard turned too strict is caught too), and ⌫ or the craft changed lets them go", () => {
    const act = new Map(FLIGHT_ACTIONS.map((a) => [a.id, a]));
    const dead: string[] = [];
    const kept: string[] = [];
    for (const w of WORLDS)
      for (const l of w.live) {
        const run = w.setup();
        try {
          let said: unknown;
          for (const id of l.path) {
            said = act.get(id)!.run(run);
            run.fly(1 / 3);
          }
          const on = [...guidanceOn(run.c), ...holdsOn(run.c)] as string[];
          console.log(`  ${w.id}: ${l.path.join(" → ")} → ${l.owner} ${on.includes(l.owner) ? "✓" : "✗"}  (« ${said} »)`);
          if (!on.includes(l.owner)) dead.push(`${w.id}: ${l.path.join(" → ")} did not engage ${l.owner} — « ${said} »`);
          // (then ⌫: everything let go — the bench found the A320's take-off run and FMGC kept by a Backspace nothing checked)
          run.c.releaseAircraft();
          const left = [...guidanceOn(run.c), ...holdsOn(run.c)];
          if (left.length) kept.push(`${w.id}: ${l.path.join(" → ")} → ⌫ kept ${left.join(", ")}`);
        } finally {
          teardownWorld(run);
        }
        // (and the craft changed instead: the one left flies nothing more — clearAircraftModes)
        const run2 = w.setup();
        try {
          for (const id of l.path) {
            act.get(id)!.run(run2);
            run2.fly(1 / 3);
          }
          const other = fleet.active === "a320" ? "f35" : "a320";
          act.get(`switch:${other}`)!.run(run2);
          const left = [...guidanceOn(run2.c), ...holdsOn(run2.c)];
          if (left.length) kept.push(`${w.id}: ${l.path.join(" → ")} → switch:${other} kept ${left.join(", ")}`);
        } finally {
          teardownWorld(run2);
        }
      }
    expect(dead).toEqual([]);
    expect(kept).toEqual([]);
  }, 120_000);

  test("climb-B stands where the real automatic take-off is a second after its lift-off (V11: set, not rolled, for speed)", () => {
    const fig = (run: Run) => {
      const c = run.c;
      const g = c.geoNow()!;
      const R = c.rwyRun;
      return {
        phase: R?.phase,
        gear: c.gearDown,
        ab: !!c.jetModes.ab,
        rolling: !!c.rolling,
        agl: g.alt - (R?.field ?? g.alt),
        V: c.airFlight.last?.speed ?? 0,
        guidance: guidanceStateOf(c),
      };
    };
    const real = realClimb();
    const a = fig(real);
    teardownWorld(real);
    const set = WORLDS.find((w) => w.id === "climb-B")!.setup();
    const b = fig(set);
    teardownWorld(set);
    console.log(`  real ${JSON.stringify(a)}\n  set  ${JSON.stringify(b)}`);
    expect([b.phase, b.gear, b.ab, b.rolling, b.guidance]).toEqual([a.phase, a.gear, a.ab, a.rolling, a.guidance]);
    expect(Math.abs(a.agl - b.agl)).toBeLessThan(10);
    expect(Math.abs(a.V - b.V)).toBeLessThan(15);
  }, 120_000);

  test("a real roll on the ground lets the air's automations go — the jet's step (FLT-8 — V11: an orbit flew on on the ground)", () => {
    const act = new Map(FLIGHT_ACTIONS.map((a) => [a.id, a]));
    const left: string[] = [];
    for (const id of ["orbit", "hold", "aero", "break", "recover", "tanker"]) {
      const run = WORLDS.find((w) => w.id === "climb-B")!.setup();
      try {
        act.get(id)!.run(run);
        const c = run.c;
        // (the wheels on the ground, as the motion sets them at a touchdown — then one step of the jet's)
        c.rolling = { body: "earth" };
        const before = flightViolations(c, { action: id }).map((v) => v.id);
        c.jetStep({ pitch: 0, yaw: 0, roll: 0, tx: 0, ty: 0, tz: 0, throttle: 0 }, 1 / 60);
        const after = flightViolations(c, { action: id }).map((v) => v.id);
        console.log(`  ${id}: before the step ${before.join(",") || "clean"} → after ${after.join(",") || "clean"}`);
        // (the negative witness: the state before the step breaks FLT-8 — the invariant sees it —; the step clears it)
        expect(before).toContain("FLT-8:AIRBORNE-ONLY");
        if (after.includes("FLT-8:AIRBORNE-ONLY")) left.push(id);
      } finally {
        teardownWorld(run);
      }
    }
    expect(left).toEqual([]);
  }, 120_000);

  test("Backspace says what it let go, and only that (V4: the bench found nothing checked it)", () => {
    const act = new Map(FLIGHT_ACTIONS.map((a) => [a.id, a]));
    const cases: [string, string, string][] = [
      ["air-B", "orbit", "orbit"],
      ["air-B", "ils", "approach"],
      ["carrier-C", "trap", "carrier automation"],
      ["war-B", "war", "war autopilot"],
    ];
    for (const [wid, id, label] of cases) {
      const run = WORLDS.find((w) => w.id === wid)!.setup();
      try {
        act.get(id)!.run(run);
        const said = run.c.releaseAircraft();
        console.log(`  ${wid}: ${id} → ⌫ « ${said.join(", ")} »`);
        expect(said).toContain(label);
        // (nothing else of the arbiter's table named: the holds and the autothrottle may follow)
        expect(said.filter((x) => x !== label && !/autopilot and autothrottle|NAV|terrain/.test(x))).toEqual([]);
      } finally {
        teardownWorld(run);
      }
    }
  }, 120_000);

  test("negative witness: the C's wires refused to the B, the B's deck to the C, the F-35's orders to the A320", () => {
    const act = new Map(FLIGHT_ACTIONS.map((a) => [a.id, a]));
    const cases: [string, string[], string][] = [
      ["air-B", ["trap"], "trap"],
      ["air-B", ["cat"], "cat"],
      ["carrier-C", ["switch:a320", "cat"], "cat"],
      ["carrier-C", ["switch:a320", "trap"], "trap"],
      ["air-B", ["switch:a320", "orbit"], "orbit"],
      ["air-B", ["switch:a320", "icpt"], "icpt"],
      // (V11: an air automation asked on the take-off's roll — the run kept, the order refused)
      ["runway-B", ["rwy", "tanker"], "aar"],
      ["runway-B", ["rwy", "aero"], "aero"],
      ["runway-B", ["rwy", "orbit"], "orbit"],
      ["runway-B", ["rwy", "hold"], "hold"],
      ["runway-B", ["rwy", "break"], "break"],
      ["runway-B", ["rwy", "recover"], "recover"],
    ];
    for (const [wid, path, owner] of cases) {
      const w = WORLDS.find((x) => x.id === wid)!;
      const run = w.setup();
      try {
        let said: unknown;
        for (const id of path) said = act.get(id)!.run(run);
        console.log(`  ${wid}: ${path.join(" → ")} → « ${said} »`);
        expect(guidanceOn(run.c)).not.toContain(owner);
      } finally {
        teardownWorld(run);
      }
    }
  }, 120_000);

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
    } finally {
      P.takeGuidance = real;
    }
  }, 600_000);

  test("positive witness: who may start an order made a yes-to-all is caught (ejected, the A320, the other version)", () => {
    const P = CameraController.prototype;
    const real = P.guidanceRefusal;
    P.guidanceRefusal = () => null;
    try {
      const causes = new Map<string, string[]>();
      explore(spec(causes, { depth: 2 }));
      const keys = [...causes.keys()];
      console.log(`  caught ${keys.length}: ${keys.slice(0, 6).join(" · ")} …`);
      // (V2's arbiter refused after an ejection; since V4 the refusal is asked first, before any placing — guidanceRefusal)
      expect(keys).toContain("FLT-5:EJECTED-NOTHING ils: ils engaged");
      expect(keys.some((k) => k.startsWith("FLT-3:CRAFT-GUARD"))).toBe(true);
    } finally {
      P.guidanceRefusal = real;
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

  test("positive witness: the A320's FMGC kept engaged at a change of craft is caught (FLT-3 on the F-35 taken — V10)", () => {
    const P = Fmgc.prototype;
    const real = P.letGo;
    // (the defect V10 found: clearAircraftModes left the FMGC's AP1 and NAV armed — the A320 taken again flew on them)
    P.letGo = () => {};
    try {
      const causes = new Map<string, string[]>();
      explore(
        spec(
          causes,
          { depth: 2 },
          WORLDS.find((w) => w.id === "air-A320"),
        ),
      );
      const fresh = [...causes.keys()].filter((k) => k.startsWith("FLT-3"));
      console.log(`  caught: ${fresh.join(" · ")}`);
      expect(fresh).toContain("FLT-3:CRAFT-GUARD switch:f35");
    } finally {
      P.letGo = real;
    }
  }, 600_000);

  test("positive witness: a spacecraft's hold and autopilot unguarded are caught on the aircraft (FLT-7 — V10)", () => {
    const P = CameraController.prototype;
    const [hold, auto] = [P.pilotHoldCmd, P.pilotAutoCmd];
    // (what the hub's « engage » and the HUD did before V10: straight to the pilot, no craft asked)
    P.pilotHoldCmd = function (this: CameraController, h) {
      this.pilot.setHold(h);
      return "";
    };
    P.pilotAutoCmd = function (this: CameraController, a) {
      this.pilot.setAuto(a);
      return { said: "" };
    };
    try {
      const causes = new Map<string, string[]>();
      explore(spec(causes, { depth: 1 }));
      const fresh = [...causes.keys()].filter((k) => k.includes("FLT-7"));
      console.log(`  caught: ${fresh.join(" · ")}`);
      expect(fresh.some((k) => k.includes("space:hold"))).toBe(true);
      expect(fresh.some((k) => k.includes("space:auto"))).toBe(true);
    } finally {
      [P.pilotHoldCmd, P.pilotAutoCmd] = [hold, auto];
    }
  }, 600_000);

  test("witnesses of FLT-8 on a jet whose own « in the air » checks are blind (a rocket's flight law): the arbiter's rule taken away is caught, kept it holds (V11)", () => {
    // (the start functions read « in the air » from the plane's flight law; a jet under a rocket's — the test helper's default,
    //  never the game's for an aircraft — rolls « in the air » to them: there the arbiter's rule is the only guard left, and
    //  V11's first worlds, in that law, had six air automations take the take-off run on the runway)
    const blind: FlightWorld = { id: "runway-B-rocket", text: "", live: [], setup: onEdwardsRocket };
    const flt8 = () => {
      const causes = new Map<string, string[]>();
      explore(spec(causes, { depth: 2 }, blind));
      return [...causes.keys()].filter((k) => k.startsWith("FLT-8"));
    };
    expect(flt8()).toEqual([]);
    const air = GUIDANCE.filter((g) => g.airborne);
    for (const g of air) (g as { airborne?: true }).airborne = undefined;
    try {
      const fresh = flt8();
      console.log(`  caught: ${fresh.join(" · ")}`);
      expect(fresh).toContain("FLT-8:AIRBORNE-ONLY tanker");
    } finally {
      for (const g of air) (g as { airborne?: true }).airborne = true;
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
      // (in the C's world: the B's would refuse the wires for its version before the craft's guard is asked)
      const causes = new Map<string, string[]>();
      explore(
        spec(
          causes,
          { depth: 2 },
          WORLDS.find((w) => w.id === "carrier-C"),
        ),
      );
      const fresh = [...causes.keys()].filter((k) => k.startsWith("FLT-3"));
      console.log(`  caught: ${fresh.join(" · ")}`);
      expect(fresh).toContain("FLT-3:CRAFT-GUARD trap");
    } finally {
      P.trapLand = real;
    }
  }, 600_000);
});
