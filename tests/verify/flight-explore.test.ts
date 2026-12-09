import { beforeAll, describe, expect, test } from "bun:test";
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
import {
  FLIGHT_ACTIONS,
  type FlightWorld,
  fordDeckBack,
  fordDeckGone,
  loadEdwardsData,
  onEdwardsRocket,
  PROBE_ACTIONS,
  PROBE_WORLDS,
  realClimb,
  teardownWorld,
  WORLDS,
} from "./flight-world";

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
  aarkey: ["take:aar"],
  modesoff: ["other"],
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
  "switch:a320:lineup": ["switch:a320"],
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
const END_RUNS: {
  world: string;
  path: string[];
  max: number;
  before?: () => void;
  prep?: (run: Run) => void;
  /** after the path, before the flight */
  after?: (run: Run) => void;
}[] = [
  { world: "air-B", path: ["break"], max: 60 },
  { world: "air-B", path: ["recover"], max: 60 },
  { world: "air-B", path: ["aero"], max: 180 },
  // (continuous by design — lot 3 flew them 240, 120 and 120 s: they hold —, they end by another order, ⌫, a craft changed, the
  //  ground; and by themselves (V11 lot 5): the intercept its target lost — off the radar, carried on blind 150 s at most —, the
  //  orbit and the hold by the stick's roll — the pilot's hand, the stick's input of the jet's step)
  {
    world: "air-B",
    path: ["icpt"],
    max: 240,
    after: (run) => void run.c.radarSources.delete("vfy"),
  },
  { world: "air-B", path: ["orbit"], max: 30, after: (run) => void (run.c.touchInput.roll = 0.5) },
  { world: "air-B", path: ["hold"], max: 30, after: (run) => void (run.c.touchInput.roll = 0.5) },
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
  // (V11 lot 5: the war autopilot's mission won — its zone reached —, the fight ended with it, the autopilot let go; and its own
  //  landing at sea, the carrier's recovery its mission's objective: the C's wires, the B's deck)
  { world: "war-B", path: ["war"], max: 700 },
  { world: "sea-war-C", path: ["war"], max: 500 },
  { world: "sea-war-B", path: ["war"], max: 700 },
];

const ALL_WORLDS = [...WORLDS, ...PROBE_WORLDS];

function flyToEnd(e: (typeof END_RUNS)[number], causes: Map<string, string[]>) {
  const w = ALL_WORLDS.find((x) => x.id === e.world)!;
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
    e.after?.(run);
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
interface Probe {
  world: string;
  path: string[];
  /** the flight after the path [s] — with `until`, its longest */
  fly: number;
  /** flown until this holds (V11 lot 5: a window of a few seconds — the ILS's rollout, the wires' arrest) */
  until?: (run: Run) => boolean;
  expect: string;
  /** the actions tried (by default all the probes') */
  only?: string[];
  before?: () => void;
  /** after the flight, before the actions (and undone after the probe) */
  prep?: (run: Run) => void;
  undo?: () => void;
}
const climbing = (run: Run) => run.c.rwyRun?.phase === "climb";
const PROBES: Probe[] = [
  { world: "carrier-C", path: ["cat"], fly: 5, expect: "f35:cat" },
  // (off the bow, the catapult's run still engaged: the air's orders and the wires its own now)
  { world: "carrier-C", path: ["cat"], fly: 9, expect: "f35:cat" },
  { world: "deck-B", path: ["sto"], fly: 8, expect: "f35:sto" },
  // (off the deck, the take-off still engaged: the deck's landing its own again)
  { world: "deck-B", path: ["sto"], fly: 14, expect: "f35:sto" },
  { world: "carrier-C", path: ["trap"], fly: 112, expect: "f35:trap" },
  { world: "carrier-B", path: ["deck"], fly: 160, expect: "f35:deck" },
  // (V11 lot 5) the ILS's rollout on Edwards — the jet rolling, the approach still engaged until it stops: the air's orders refused
  {
    world: "air-B",
    path: ["ils"],
    fly: 900,
    until: (r) => !!r.c.rolling && r.c.ilsRun?.phase === "rollout",
    expect: "f35:ils",
    before: edwardsGround,
  },
  // (the wire caught, the jet rolling on the deck, the pass not yet graded: the trap still engaged ~2.5 s)
  { world: "carrier-C", path: ["trap"], fly: 130, until: (r) => !!r.c.rolling && !!r.c.trapRun, expect: "f35:trap" },
  // (the tanker's key given again: the refuelling let go)
  { world: "air-B", path: ["tanker"], fly: 0, expect: "f35:aar", only: ["aarkey", "modesoff"] },
  // (the modes' off: the orbit let go)
  { world: "air-B", path: ["orbit"], fly: 0, expect: "f35:orbit", only: ["modesoff"] },
  // (the ejected pilot takes the A320, the page lining it up)
  { world: "air-B", path: ["eject"], fly: 0, expect: "ejected", only: ["switch:a320:lineup"] },
  // (the coast's sky: a field and a deck in reach — the ILS, the carrier's orders and the war autopilot one after the other)
  { world: "coast-C", path: ["ils"], fly: 0, expect: "f35:ils" },
  { world: "coast-B", path: ["ils"], fly: 0, expect: "f35:ils" },
  { world: "coast-B", path: ["deck"], fly: 0, expect: "f35:deck" },
  { world: "coast-C", path: ["trap"], fly: 0, expect: "f35:trap" },
  { world: "coast-C", path: ["cat"], fly: 9, expect: "f35:cat" },
  { world: "coast-C", path: ["icpt"], fly: 0, expect: "f35:icpt" },
  { world: "coast-C", path: ["war"], fly: 0, expect: "f35:warAuto" },
  { world: "coast-B", path: ["war"], fly: 0, expect: "f35:warAuto" },
  { world: "coast-deck-B", path: ["sto"], fly: 8, expect: "f35:sto" },
  { world: "coast-deck-B", path: ["sto"], fly: 14, expect: "f35:sto" },
  { world: "coast-deck-B", path: ["war"], fly: 0, expect: "f35:warAuto" },
  { world: "coast-ground-C", path: ["rwy"], fly: 40, until: climbing, expect: "f35:rwy" },
  { world: "coast-ground-B", path: ["rwy"], fly: 40, until: climbing, expect: "f35:rwy" },
  { world: "coast-ground-C", path: ["war"], fly: 0, expect: "f35:warAuto" },
  { world: "sea-war-C", path: ["war"], fly: 0, expect: "f35:warAuto" },
  // (the catapult asked under the wires while the deck's map has not come: refused — the page's, until its fetch answers)
  {
    world: "coast-C",
    path: ["trap"],
    fly: 0,
    expect: "f35:trap",
    only: ["cat", "sto"],
    prep: () => fordDeckGone(),
    undo: () => fordDeckBack(),
  },
  // (the A320's room formation at sea: its ILS has no field — refused, the formation flown on)
  { world: "sea-A320", path: ["netform"], fly: 0, expect: "a320:form" },
];

/**
 * Each of the probe's actions tried once from its state. The run is flown to it again only after an action changed the state
 * (its explorer key — flightKey —, or the guidance): an action refused leaves the state as it was, the next one tried from it
 * (V11 lot 5: the ILS's rollout is 817 s of flight, 9 s of the machine, re-flown for each of 35 actions it was 5 min).
 */
function probeFrom(p: Probe, causes: Map<string, string[]>) {
  const w = ALL_WORLDS.find((x) => x.id === p.world)!;
  const tag = `[probe ${p.world}:${p.path.join(",")}+${p.until ? "until" : p.fly}s] `;
  const out: string[] = [];
  const acts = p.only ? PROBE_ACTIONS.filter((a) => p.only!.includes(a.id)) : PROBE_ACTIONS;
  const reach = (): { run: Run; ok: boolean } => {
    p.before?.();
    const run = w.setup();
    for (const id of p.path) PROBE_ACTIONS.find((x) => x.id === id)!.run(run);
    let t = 0;
    if (p.until) for (; t < p.fly && !p.until(run); t += 1 / 3) run.fly(1 / 3);
    else run.fly(p.fly);
    p.prep?.(run);
    return { run, ok: (!p.until || p.until(run)) && guidanceStateOf(run.c) === p.expect };
  };
  let run: Run | null = null;
  let key = "";
  let flights = 0;
  try {
    for (const a of acts) {
      if (!run) {
        const r = reach();
        run = r.run;
        flights++;
        if (!r.ok) {
          // (the probe lost its state — a world or a flight changed: said, not passed over)
          const k = `${tag}not reached: ${guidanceStateOf(run.c)}`;
          if (!causes.has(k)) causes.set(k, p.path);
          out.push(`not reached (${guidanceStateOf(run.c)})`);
          break;
        }
        key = flightKey(run.c);
      }
      const b = guidanceStateOf(run.c);
      const craft = fleet.active;
      a.run(run);
      const now = guidanceStateOf(run.c);
      const ev = explaining(GUIDANCE_MACHINE, b as GuidanceState, EVENTS[a.id]!, now as GuidanceState)[0];
      if (ev) guidanceEdges.add(edgeKey(b, ev, now));
      else if (!causes.has(`${tag}MCH:guidance ${a.id}: ${b} → ${now}`)) causes.set(`${tag}MCH:guidance ${a.id}: ${b} → ${now}`, p.path);
      for (const v of flightViolations(run.c, { action: a.id, craftBefore: craft }))
        if (!causes.has(`${tag}${v.id} ${a.id}`)) causes.set(`${tag}${v.id} ${a.id}`, [...p.path, v.why]);
      if (now !== b) out.push(`${a.id}→${now}`);
      if (now !== b || flightKey(run.c) !== key) {
        teardownWorld(run);
        run = null;
      }
    }
  } finally {
    if (run) teardownWorld(run);
    p.undo?.();
  }
  console.log(
    `  probe ${p.world} ${p.path.join(",")} +${p.until ? "until" : p.fly} s (${p.expect}, ${flights} flights): ${out.join(" · ") || "every action refused"}`,
  );
}

const show = (r: ReturnType<typeof explore>, causes: Map<string, string[]>) => {
  console.log(
    `  explored: ${r.states} states, ${r.transitions} transitions, ${r.replays} replays, ${(r.ms / 1000).toFixed(1)} s, depth ${DEPTH}`,
  );
  for (const [k, p] of [...causes].sort()) console.log(`  ✗ ${k}   (e.g. ${p.join(" → ")})`);
  for (const x of r.thrown.slice(0, 5)) console.log(`  ! threw ${x.path.join(" → ")} : ${x.error}`);
};

// (Edwards' real airfields and approaches, whatever file ran before — flight-world.ts loadEdwardsData)
beforeAll(async () => {
  expect(await loadEdwardsData()).toBeGreaterThan(0);
});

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
  }, 900_000);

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

  test("V11's guards at their states — quick, for the mutation bench (its explorer stops before the probes and the ends)", () => {
    const world = (id: string) => ALL_WORLDS.find((w) => w.id === id)!;
    const act = (id: string) => PROBE_ACTIONS.find((a) => a.id === id)!;
    // (the wires refused on the catapult's shuttle — lot 4)
    let run = world("carrier-C").setup();
    try {
      act("cat").run(run);
      run.fly(5);
      expect(guidanceStateOf(run.c)).toBe("f35:cat");
      act("trap").run(run);
      expect(guidanceStateOf(run.c)).toBe("f35:cat");
    } finally {
      teardownWorld(run);
    }
    // (the deck landing and the runway's run refused on the deck — lot 4; the deck take-off there taken: the world is right)
    run = world("deck-B").setup();
    try {
      act("deck").run(run);
      expect(guidanceStateOf(run.c)).toBe("f35:idle");
      act("rwy").run(run);
      expect(guidanceStateOf(run.c)).toBe("f35:idle");
      act("sto").run(run);
      expect(guidanceStateOf(run.c)).toBe("f35:sto");
    } finally {
      teardownWorld(run);
    }
    // (the starts from the ground let go what flies there — the bench's survivors of 9 Dec, their arbiter call taken out: only the
    //  probes saw it. The runway's run on the ILS's rollout lets the approach go; the deck take-off, the war autopilot)
    edwardsGround();
    run = world("air-B").setup();
    try {
      act("ils").run(run);
      for (let t = 0; t < 900 && !(run.c.rolling && run.c.ilsRun?.phase === "rollout"); t += 1 / 3) run.fly(1 / 3);
      expect(guidanceStateOf(run.c)).toBe("f35:ils");
      // (an air-only order refused while it rolls — the arbiter's « in the air », FLT-8: the bench's explorer never rolls a jet)
      act("orbit").run(run);
      act("tanker").run(run);
      expect(guidanceStateOf(run.c)).toBe("f35:ils");
      act("rwy").run(run);
      expect(guidanceStateOf(run.c)).toBe("f35:rwy");
    } finally {
      teardownWorld(run);
    }
    run = world("coast-deck-B").setup();
    try {
      act("war").run(run);
      expect(guidanceStateOf(run.c)).toBe("f35:warAuto");
      act("sto").run(run);
      expect(guidanceStateOf(run.c)).toBe("f35:sto");
    } finally {
      teardownWorld(run);
    }
    // (the orbit: held without the stick, let go by its roll — lot 5)
    run = world("air-B").setup();
    try {
      act("orbit").run(run);
      run.fly(2);
      expect(guidanceStateOf(run.c)).toBe("f35:orbit");
      run.c.touchInput.roll = 0.5;
      run.fly(0.5);
      expect(guidanceStateOf(run.c)).toBe("f35:idle");
    } finally {
      teardownWorld(run);
    }
  }, 120_000);

  test("the war autopilot's landing refused is asked again: the B too heavy over the deck, then light enough (V11 lot 5)", () => {
    // (before: asked once, the refusal left it flying on for ever — controller/warauto.ts; checked failing on that code, 9 Dec)
    const run = ALL_WORLDS.find((w) => w.id === "sea-war-B")!.setup();
    try {
      fleet.fuel.f35 = 1800;
      expect(run.c.warAutoSet()).toContain("War autopilot on");
      run.fly(2);
      expect(run.c.warAuto?.task ?? "").toContain("too heavy");
      expect(run.c.deckRun ?? null).toBeNull();
      fleet.fuel.f35 = 1000;
      run.fly(6);
      expect(run.c.deckRun ?? null).not.toBeNull();
      expect(guidanceStateOf(run.c)).toBe("f35:deck");
    } finally {
      teardownWorld(run);
    }
  });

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
