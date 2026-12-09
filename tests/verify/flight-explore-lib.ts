import { setGroundHeights } from "../../src/system/our-surface";
import { VESSELS } from "../../src/vessels";
import { fleet } from "../../src/fleet";
import { edgeKey, explaining } from "../../src/verify/coverage";
import { flightViolations } from "../../src/verify/flight-invariants";
import { flightKey, guidanceOn } from "../../src/verify/flight-state";
import { GUIDANCE_MACHINE, type GuidanceEvent, type GuidanceState, guidanceStateOf } from "../../src/verify/machines/guidance";
import type { Run } from "../helpers/flight";
import type { explore, ExploreSpec } from "./explorer";
import {
  FLIGHT_ACTIONS,
  type FlightWorld,
  fordDeckBack,
  fordDeckGone,
  PROBE_ACTIONS,
  PROBE_WORLDS,
  teardownWorld,
  WORLDS,
} from "./flight-world";

// The aircraft's explorer's worlds of runs, its spec, its ends and probes (9 Dec 2026: out of flight-explore.test.ts, shared by
// it and flight-orders-explore.test.ts — the full run's longest file cut in two, side by side on the 8 cores).

export const DEPTH = Number(process.env.EXPLORE_DEPTH ?? 2);

/** The machine's events each explorer action may be (the formation on an aircraft: its shadowing intercept, or a formation). */
export const EVENTS: Record<string, GuidanceEvent[]> = {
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
export function machineTargets(s: string, act: string, settled: boolean): Set<string> {
  const M = GUIDANCE_MACHINE;
  if (!(M.states as readonly string[]).includes(s)) return new Set();
  const evs = EVENTS[act];
  if (!evs) throw new Error(`no machine event for the explorer's action ${act}`);
  const now = new Set(evs.flatMap((e) => M.next(s as GuidanceState, e)));
  return settled ? new Set([...now].flatMap((m) => M.next(m, "end"))) : now;
}

/** The machine's edges the exploration took (its coverage). */
export const machineSeen = new Set<string>();
/** (V11) the guidance machine's edges the real steps were — the event explaining each (src/verify/coverage.ts) */
export const guidanceEdges = new Set<string>();

export interface Before {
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
export function spec(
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
export const edwardsGround = () => setGroundHeights("earth", () => 702);
export const END_RUNS: {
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

export const ALL_WORLDS = [...WORLDS, ...PROBE_WORLDS];

export function flyToEnd(e: (typeof END_RUNS)[number], causes: Map<string, string[]>) {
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
export interface Probe {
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
export const climbing = (run: Run) => run.c.rwyRun?.phase === "climb";
export const PROBES: Probe[] = [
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
export function probeFrom(p: Probe, causes: Map<string, string[]>) {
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

export const show = (r: ReturnType<typeof explore>, causes: Map<string, string[]>) => {
  console.log(
    `  explored: ${r.states} states, ${r.transitions} transitions, ${r.replays} replays, ${(r.ms / 1000).toFixed(1)} s, depth ${DEPTH}`,
  );
  for (const [k, p] of [...causes].sort()) console.log(`  ✗ ${k}   (e.g. ${p.join(" → ")})`);
  for (const x of r.thrown.slice(0, 5)) console.log(`  ! threw ${x.path.join(" → ")} : ${x.error}`);
};
