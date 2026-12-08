import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { gameTools } from "../../src/ai/game-tools";
import { fleet } from "../../src/fleet";
import { type CrewAck, CrewGate } from "../../src/net/crewcmd";
import { LeverGuard } from "../../src/net/lever-guard";
import { CrewExec, MODE_ON } from "../../src/ui/crew-exec";
import { crewFamilies } from "../../src/ui/crew-feed";
import { flightViolations } from "../../src/verify/flight-invariants";
import { flightKey, guidanceOn, holdsOn } from "../../src/verify/flight-state";
import { GUIDANCE_MACHINE, type GuidanceEvent, type GuidanceState, guidanceStateOf } from "../../src/verify/machines/guidance";
import { overPlace, type Run, TRANQUILITY } from "../helpers/flight";
import { type ExploreAction, type ExploreSpec, exploreAsync } from "./explorer";
import { FLIGHT_ACTIONS, type FlightWorld, teardownWorld, WORLDS } from "./flight-world";

// The crew's orders carried out aboard, explored on the REAL code (docs/PLAN-VERIFICATION-REELLE.md, lot V8): a crew console
// (crew/, a member joined as « instruments ») orders the pilot's game — the real executor (ui/crew-exec.ts CrewExec: its gates,
// its pace, its families), the real game tools TARS runs (ai/game-tools.ts, its host reduced to the controller's own calls,
// as main.ts gives them), the real controller of flight-world.ts. The orders mixed with the pilot's own actions (eject,
// Backspace, a change of craft, a refuelling, an ILS), every sequence up to the depth, judged by:
//   - the flight's invariants (FLT-1…7, src/verify/flight-invariants.ts) and the guidance machine: a crew's order is no back door;
//   - CREW-1…5 below: each order answered once, a repeated one never twice, the pilot's lock holding, a refusal changing
//     nothing, an « ok » meaning it is done.
// Not covered here: the room's routing before the executor (ui/netsession.ts: the inbox, the ground station's light delay, the
// wormhole's cut — tests/crew-actions.test.ts, tests/net-rooms.test.ts) and the console's side (crew/actions.ts).

const DEPTH = Number(process.env.EXPLORE_DEPTH ?? 2);
// (each witness explores — 3 s on the A320 here, about three times as long on the CI's runner: over bun's 5 s default; the
//  fleet's explorer timed out there the same way, run 48169343735)
setDefaultTimeout(120_000);
const PILOT = 1;
const ANN = 2;

interface Crew {
  exec: CrewExec;
  acks: (CrewAck & { kind: string })[];
  net: unknown;
  n: number;
  /** the last order sent (crew:repeat sends it again, its id the same) */
  last: Record<string, unknown> | null;
  /** the id of the order the current action sent */
  sent: string | null;
}
const crews = new WeakMap<Run, Crew>();
/** (a witness's mutant: the settings the executor reads — the pilot's own, unless a witness hands it a stale copy) */
let execSettings: ((c: Run["c"]) => Run["c"]["s"]) | null = null;

/** The pilot's side of a room with one crew screen (Ann, slot 2, « instruments »): the executor on the real controller. */
function crewOf(run: Run): Crew {
  const had = crews.get(run);
  if (had) return had;
  const c = run.c;
  // (main.ts's host for the acts the crew can reach: the controller's own calls — pilotAuto/pilotHold are the thin wrappers
  //  of controller/pilotcmd.ts, releaseControls's flight part is releaseFlight —; the rest of the host is never called here)
  const host = {
    settings: c.s,
    camera: c,
    tools: {},
    log: () => [],
    autoWhy: () => "",
    pilotAuto: (a: never) => c.pilotAutoCmd(a).answer,
    pilotHold: (h: never) => void c.pilotHoldCmd(h),
    releaseControls: () => void c.releaseFlight(),
    key: () => {},
  } as unknown as Parameters<typeof gameTools>[0];
  const tools = gameTools(host);
  const acks: Crew["acks"] = [];
  const net = {
    room: {
      code: "VFY",
      slot: PILOT,
      role: "pilot",
      members: [
        { slot: PILOT, name: "me", role: "pilot", colour: "#ffffff" },
        { slot: ANN, name: "Ann", role: "instruments", colour: "#ff8000" },
      ],
    },
    event: (ev: CrewAck & { kind: string }) => void (ev.kind === "crew-ack" && acks.push(ev)),
  };
  const exec = new CrewExec({
    camera: c,
    settings: execSettings?.(c) ?? c.s,
    tools: () => tools,
    toast: () => {},
    nameOf: (s) => (s === ANN ? "Ann" : "me"),
    families: () => crewFamilies(c),
  });
  const k: Crew = { exec, acks, net, n: 0, last: null, sent: null };
  crews.set(run, k);
  return k;
}

/** An order from Ann's console, as crew/actions.ts sends it. */
function order(run: Run, act: string, args: Record<string, unknown> = {}) {
  const k = crewOf(run);
  const raw = { kind: "crew-cmd", v: 1, id: `o${++k.n}`, to: PILOT, act, args, lang: "en" };
  k.last = raw;
  k.sent = raw.id;
  return k.exec.handle(k.net as never, ANN, raw);
}

/** The crew's orders: those that reach the flight's automations, its lever, and the pilot's lock. */
const CREW_ACTIONS: readonly ExploreAction<Run>[] = [
  { id: "crew:tanker", run: (r) => order(r, "ap.mode", { mode: "tanker" }) },
  { id: "crew:tankerOff", run: (r) => order(r, "ap.mode", { mode: "tankerOff" }) },
  { id: "crew:orbit", run: (r) => order(r, "ap.mode", { mode: "orbit" }) },
  { id: "crew:racetrack", run: (r) => order(r, "ap.mode", { mode: "hold" }) },
  { id: "crew:tf", run: (r) => order(r, "ap.mode", { mode: "tf", aglM: 150 }) },
  { id: "crew:off", run: (r) => order(r, "ap.mode", { mode: "off" }) },
  { id: "crew:ils", run: (r) => order(r, "ap.ils") },
  { id: "crew:arm", run: (r) => order(r, "app.arm") },
  { id: "crew:ap", run: (r) => order(r, "ap.engage", { ap: true }) },
  { id: "crew:lever", run: (r) => order(r, "fly.lever", { pos: 0.5 }) },
  // (a spacecraft's: refused on an aircraft by its family — FLT-7 judges what would get through)
  { id: "crew:hold", run: (r) => order(r, "sp.hold", { direction: "prograde" }) },
  { id: "crew:land", run: (r) => order(r, "sp.auto", { mode: "land" }) },
  { id: "crew:hover", run: (r) => order(r, "sp.auto", { mode: "hover" }) },
  { id: "crew:release", run: (r) => order(r, "sp.release") },
  // (an aircraft's « Release all » — Sam, 9 Dec 2026: the crew had none on an aircraft; ⌫'s release, by the same tool)
  { id: "crew:releaseAll", run: (r) => order(r, "ap.release") },
  {
    id: "crew:repeat",
    run: (r) => {
      const k = crewOf(r);
      k.sent = null;
      // (the same order again — a console's retry across the light's delay —: never carried out twice)
      return k.last ? k.exec.handle(k.net as never, ANN, k.last) : null;
    },
  },
  {
    id: "lock",
    run: (r) => {
      crewOf(r).sent = null;
      r.c.s.netCrewActions = r.c.s.netCrewActions === false;
    },
  },
];
/** a pilot's own action: no order sent */
const pilots = (list: readonly ExploreAction<Run>[]) =>
  list.map((a) => ({
    id: a.id,
    run: (r: Run) => {
      crewOf(r).sent = null;
      return a.run(r);
    },
  }));
const PILOT_IDS = ["tanker", "ils", "eject", "release", "switch:a320", "switch:f35"];
const CREW_JET = CREW_ACTIONS.filter((a) => a.id !== "crew:hover");
const ACTIONS: readonly ExploreAction<Run>[] = [...pilots(FLIGHT_ACTIONS.filter((a) => PILOT_IDS.includes(a.id))), ...CREW_JET];
/** A spacecraft's (the Ranger over the Moon): the crew's holds, autopilots and release mixed with the pilot's. */
const SPACE_CREW = ["crew:hold", "crew:hover", "crew:land", "crew:release", "crew:lever", "crew:repeat", "lock"];
const SPACE_ACTIONS: readonly ExploreAction<Run>[] = [
  ...pilots([
    { id: "release", run: ({ c }) => c.releaseFlight() },
    { id: "pilot:hold", run: ({ c }) => c.pilotHoldCmd("retrograde") },
    { id: "pilot:hover", run: ({ c }) => c.pilotAutoCmd("hover").said },
  ]),
  ...CREW_ACTIONS.filter((a) => SPACE_CREW.includes(a.id)),
];

/** The machine's events each action may be (a crew's order is the pilot's own, by the same function). */
const EVENTS: Record<string, GuidanceEvent[]> = {
  tanker: ["take:aar"],
  ils: ["take:ils"],
  eject: ["eject"],
  release: ["release"],
  "switch:a320": ["switch:a320"],
  "switch:f35": ["switch:f35"],
  "crew:tanker": ["take:aar"],
  "crew:ils": ["take:ils"],
  "crew:arm": ["take:ils"],
  "crew:orbit": ["take:orbit"],
  "crew:racetrack": ["take:hold"],
  "crew:tf": ["other"],
  "crew:tankerOff": ["other"],
  "crew:off": ["other"],
  "crew:ap": ["other"],
  "crew:lever": ["other"],
  "crew:hold": ["other"],
  "crew:land": ["other"],
  "crew:hover": ["other"],
  "pilot:hold": ["other"],
  "pilot:hover": ["other"],
  "crew:release": ["release"],
  "crew:releaseAll": ["release"],
  "crew:repeat": ["other"],
  lock: ["other"],
};

/** What an order answered « ok » must have done (CREW-5); null: nothing to say. */
const DONE: Record<string, (r: Run) => string | null> = {
  "crew:tanker": ({ c }) => (guidanceOn(c).includes("aar") ? null : "no refuelling engaged"),
  "crew:ils": ({ c }) => (guidanceOn(c).includes("ils") ? null : "no approach engaged"),
  "crew:arm": ({ c }) => (guidanceOn(c).includes("ils") ? null : "no approach engaged"),
  "crew:orbit": ({ c }) => (guidanceOn(c).includes("orbit") ? null : "no orbit engaged"),
  "crew:racetrack": ({ c }) => (guidanceOn(c).includes("hold") ? null : "no racetrack engaged"),
  "crew:tf": ({ c }) => (holdsOn(c).includes("terrainFollowing") ? null : "no terrain following"),
  "crew:tankerOff": ({ c }) => (guidanceOn(c).includes("aar") || c.tankerPending != null ? "the refuelling still on" : null),
  "crew:off": ({ c }) => {
    const left = [...guidanceOn(c).filter((g) => g === "orbit" || g === "aar"), ...holdsOn(c).filter((h) => h === "terrainFollowing")];
    return left.length ? `still on: ${left.join(", ")}` : null;
  },
  "crew:release": ({ c }) => {
    const left = [...guidanceOn(c), ...holdsOn(c), ...spaceOn(c)];
    return left.length ? `still on: ${left.join(", ")}` : null;
  },
  "crew:releaseAll": ({ c }) => {
    const left = [...guidanceOn(c), ...holdsOn(c), ...spaceOn(c)];
    return left.length ? `still on: ${left.join(", ")}` : null;
  },
  "crew:hold": ({ c }) => (c.pilot.hold === "prograde" ? null : `hold ${c.pilot.hold}`),
  "crew:hover": ({ c }) => (c.pilot.auto === "hover" ? null : `autopilot ${c.pilot.auto}`),
  "crew:land": ({ c }) => (c.pilot.auto === "land" ? null : `autopilot ${c.pilot.auto}`),
  "crew:lever": ({ c }) => (Math.abs(c.pilot.throttle - 0.5) < 1e-9 ? null : `throttle ${c.pilot.throttle}`),
};

/** a spacecraft's computer autopilot and attitude hold, when on */
const spaceOn = (c: Run["c"]) => [
  ...(c.pilot.auto !== "none" ? [`auto:${c.pilot.auto}`] : []),
  ...(c.pilot.hold !== "none" ? [`hold:${c.pilot.hold}`] : []),
];
/** the automations, holds and computer autopilot — what an order may change */
const engaged = ({ c }: Run) => [...guidanceOn(c), ...holdsOn(c), ...spaceOn(c)].join("+") || "-";

interface Before {
  craft: string;
  gs: string;
  on: string;
  key: string;
  broken: string[];
  acks: number;
  locked: boolean;
  last: string | null;
}

function crewSpec(
  world: Pick<FlightWorld, "id" | "setup">,
  causes: Map<string, string[]>,
  actions: readonly ExploreAction<Run>[] = ACTIONS,
): ExploreSpec<Run> {
  let path: string[] = [];
  const note = (k: string) => void (!causes.has(k) && causes.set(k, [...path]));
  return {
    setup: () => {
      path = [];
      const run = world.setup();
      crewOf(run);
      return run;
    },
    teardown: teardownWorld,
    actions: actions.map((a) => ({ id: a.id, run: (w: Run) => (path.push(a.id), a.run(w)) })),
    key: (w) => `${flightKey(w.c)}|${w.c.pilot.hold}|${w.c.s.netCrewActions === false ? "locked" : "open"}`,
    before: (w): Before => ({
      craft: fleet.active,
      gs: guidanceStateOf(w.c),
      on: engaged(w),
      key: flightKey(w.c),
      broken: flightViolations(w.c, { action: "-" }).map((x) => x.id),
      acks: crewOf(w).acks.length,
      locked: w.c.s.netCrewActions === false,
      last: (crewOf(w).last?.id as string | undefined) ?? null,
    }),
    check: (w, action, before) => {
      const b = before as Before | undefined;
      const act = action.replace(/:settled$/, "");
      const settled = action.endsWith(":settled");
      // (the order's answer — its id's, to Ann; a pilot's action, a repeat or the lock: none)
      const crewAct = act.startsWith("crew:") && act !== "crew:repeat";
      const ack =
        b && crewAct
          ? crewOf(w)
              .acks.slice(b.acks)
              .find((a) => a.id === crewOf(w).sent && a.to === ANN)
          : undefined;
      const refused = crewAct && !ack?.ok;
      // (the crew's release, accepted, is Backspace's: FLT-2 judges it as one)
      const releases = act === "crew:release" || act === "crew:releaseAll";
      const v = flightViolations(w.c, { action: releases && !refused ? "release" : act, craftBefore: b?.craft }).filter(
        (x) => !b?.broken.includes(x.id),
      );
      for (const x of v) note(`${world.id} ${x.id} ${act}`);
      if (!b) return v;
      const k = crewOf(w);
      const out = [...v];
      const fail = (id: string, why: string) => {
        out.push({ id, why: `${act}: ${why}` });
        note(`${world.id} ${id} ${act}`);
      };
      if (!settled && (act.startsWith("crew:") || act === "lock")) {
        const acks = k.acks.slice(b.acks);
        if (act === "crew:repeat") {
          // (CREW-2: the same id again — nothing answered, nothing done)
          if (b.last && acks.length) fail("CREW-2:ONCE", `the repeated order ${b.last} answered again (${acks.length})`);
          if (b.last && engaged(w) !== b.on) fail("CREW-2:ONCE", `the repeated order ${b.last} changed ${b.on} → ${engaged(w)}`);
        } else if (act !== "lock") {
          // (CREW-1: one answer, its id, to Ann)
          const mine = acks.filter((a) => a.id === k.sent && a.to === ANN);
          if (mine.length !== 1 || acks.length !== 1)
            fail("CREW-1:ANSWERED-ONCE", `${mine.length} answer(s) of its id, ${acks.length} in all`);
          if (b.locked && (ack?.ok || engaged(w) !== b.on))
            fail("CREW-3:LOCKED-NOTHING", `under the pilot's lock: ${ack?.ok ? "answered ok" : `${b.on} → ${engaged(w)}`}`);
          if (ack && !ack.ok && engaged(w) !== b.on) fail("CREW-4:REFUSED-NOTHING", `refused (« ${ack.msg} ») but ${b.on} → ${engaged(w)}`);
          const done = ack?.ok ? DONE[act]?.(w) : null;
          if (done) fail("CREW-5:OK-MEANS-DONE", `answered ok (« ${ack!.msg} ») but ${done}`);
        }
      }
      // (the refinement: the real step is an edge of the declared guidance machine — a refused order's step is CREW-4's: nothing)
      if (!refused && (GUIDANCE_MACHINE.states as readonly string[]).includes(b.gs)) {
        const evs = EVENTS[act];
        if (!evs) throw new Error(`no machine event for ${act}`);
        const M = GUIDANCE_MACHINE;
        const now = new Set(evs.flatMap((e) => M.next(b.gs as GuidanceState, e)));
        const can = settled ? new Set([...now].flatMap((m) => M.next(m as GuidanceState, "end"))) : now;
        const gs = guidanceStateOf(w.c) as GuidanceState;
        if (!can.has(gs)) fail("MCH:guidance", `${b.gs} → ${gs}${settled ? " (settled)" : ""}`);
      }
      return out;
    },
    settle: (w) => void w.fly(1 / 3),
    depth: DEPTH,
  };
}

const RANGER = { id: "ranger-moon", setup: () => overPlace("moon", TRANQUILITY.lat, TRANQUILITY.lon, 2, true, "ranger") };
const CREW_WORLDS: [Pick<FlightWorld, "id" | "setup">, readonly ExploreAction<Run>[]][] = [
  ...["air-B", "air-A320"].map((id) => [WORLDS.find((w) => w.id === id)!, ACTIONS] as [FlightWorld, readonly ExploreAction<Run>[]]),
  [RANGER, SPACE_ACTIONS],
];

/** Known defects found by this explorer, dated, each with its path (the ratchet only goes down). */
const CREW_BASELINE: Record<string, string> = {};

describe("V8 — the crew's orders on the real controller", () => {
  for (const [world, actions] of CREW_WORLDS)
    test(`${world.id}: every sequence of the crew's and the pilot's orders up to depth ${DEPTH}`, async () => {
      const causes = new Map<string, string[]>();
      const r = await exploreAsync(crewSpec(world, causes, actions));
      console.log(
        `  ${world.id}: ${r.states} states, ${r.transitions} transitions, ${Math.round(r.ms)} ms; ${causes.size} cause(s)` +
          [...causes].map(([k, p]) => `\n    ${k}  ← ${p.join(" › ")}`).join("") +
          r.counterexamples.map((x) => `\n      [${x.when}] ${x.invariant}: ${x.why}  ← ${x.path.join(" › ")}`).join(""),
      );
      expect(r.thrown).toEqual([]);
      const mine = [...causes.keys()].filter((k) => k.startsWith(`${world.id} `));
      expect(mine.filter((k) => !(k in CREW_BASELINE))).toEqual([]);
      expect(Object.keys(CREW_BASELINE).filter((k) => k.startsWith(`${world.id} `) && !causes.has(k))).toEqual([]);
    }, 600_000);

  // (the witnesses that the orders reach: a crew's order engages from the world's start — else every invariant above would hold
  //  on refusals alone)
  const LIVE: [string, string, string][] = [
    ["air-B", "crew:tanker", "aar"],
    ["air-B", "crew:ils", "ils"],
    ["air-B", "crew:arm", "ils"],
    ["air-B", "crew:orbit", "orbit"],
    ["air-A320", "crew:ils", "ils"],
    ["air-A320", "crew:ap", "a320:ap"],
    ["ranger-moon", "crew:hold", "hold:prograde"],
    ["ranger-moon", "crew:hover", "auto:hover"],
  ];
  // (rule 3's positive witnesses: each invariant sees a mutant of the real code — the executor's gate, the settings it reads, its
  //  table of what a jet mode did —, put back after)
  const witness = async (wid: string, depth: number, mutate: () => () => void, cause: string) => {
    const world = wid === RANGER.id ? RANGER : WORLDS.find((w) => w.id === wid)!;
    const causes = new Map<string, string[]>();
    const undo = mutate();
    try {
      await exploreAsync({ ...crewSpec(world, causes, wid === RANGER.id ? SPACE_ACTIONS : ACTIONS), depth });
    } finally {
      undo();
    }
    expect([...causes.keys()]).toContain(`${wid} ${cause}`);
  };
  const gate = (pass: CrewGate["pass"]) => () => {
    const was = CrewGate.prototype.pass;
    CrewGate.prototype.pass = pass;
    return () => void (CrewGate.prototype.pass = was);
  };
  test("witness CREW-1: the gate taking every order for a repeat — none answered", () =>
    witness(
      "ranger-moon",
      1,
      gate(() => "again"),
      "CREW-1:ANSWERED-ONCE crew:hold",
    ));
  test("witness CREW-2: the gate forgetting the ids — a repeated order carried out and answered again", () =>
    witness(
      "ranger-moon",
      2,
      gate(() => "ok"),
      "CREW-2:ONCE crew:repeat",
    ));
  test("witness CREW-3: the executor reading a stale copy of the settings — the pilot's lock not seen", () =>
    witness(
      "ranger-moon",
      2,
      () => {
        execSettings = (c) => ({ ...c.s });
        return () => void (execSettings = null);
      },
      "CREW-3:LOCKED-NOTHING crew:hold",
    ));
  const modeOn = (k: string, f: (typeof MODE_ON)[string]) => () => {
    const was = MODE_ON[k];
    MODE_ON[k] = f;
    return () => void (MODE_ON[k] = was);
  };
  test("witness CREW-4: the orbit judged off when it is on — answered refused, yet flown", () =>
    witness(
      "air-B",
      1,
      modeOn("orbit", () => false),
      "CREW-4:REFUSED-NOTHING crew:orbit",
    ));
  test("witness CREW-5: the refuelling not judged by what it did — the A320's refusal answered « ✓ » (before V8)", () =>
    witness("air-A320", 1, modeOn("tanker", undefined), "CREW-5:OK-MEANS-DONE crew:tanker"));

  // CREW-6 — the thrust lever (net/lever-guard.ts, CK5: « un seul poste sur un levier, reprise par le pilote prioritaire »): set by
  // Ann, then the pilot's hand on it — Ann's next order refused, the lever where the pilot put it —; another tablet within the hold
  // refused, said who holds it. A sequence in wall-clock time (the guard's 5 s and 10 s), flown on the real executor.
  const leverRun = async () => {
    const world = WORLDS.find((w) => w.id === "air-B")!;
    const run = world.setup();
    try {
      const k = crewOf(run);
      const out: string[] = [];
      await order(run, "fly.lever", { pos: 0.5 });
      const a1 = k.acks.at(-1)!;
      if (!a1.ok || run.c.pilot.throttle !== 0.5) out.push(`"CREW-6:PILOT-FIRST" the first order not carried out (${a1.msg})`);
      // (Bob's tablet, slot 3, within Ann's hold)
      (k.net as { room: { members: unknown[] } }).room.members.push({ slot: 3, name: "Bob", role: "instruments", colour: "#00ff00" });
      const bob = { kind: "crew-cmd", v: 1, id: "b1", to: PILOT, act: "fly.lever", args: { pos: 0.2 }, lang: "en" };
      await k.exec.handle(k.net as never, 3, bob);
      const b1 = k.acks.at(-1)!;
      if (b1.ok || run.c.pilot.throttle !== 0.5) out.push(`"CREW-6:PILOT-FIRST" Bob moved Ann's lever (${b1.msg})`);
      // (the pilot's hand: the lever moved by his keys)
      run.c.pilot.throttle = 0.9;
      await order(run, "fly.lever", { pos: 0.3 });
      const a2 = k.acks.at(-1)!;
      if (a2.ok || run.c.pilot.throttle !== 0.9) out.push(`"CREW-6:PILOT-FIRST" Ann took the lever back from the pilot (${a2.msg})`);
      return out;
    } finally {
      teardownWorld(run);
    }
  };
  test("CREW-6: the pilot first on the thrust lever, one tablet at a time", async () => {
    expect(await leverRun()).toEqual([]);
  });
  test("witness CREW-6: the lever's guard letting every order through — the pilot's hand overridden", async () => {
    const was = LeverGuard.prototype.check;
    LeverGuard.prototype.check = () => ({ ok: true });
    try {
      const out = await leverRun();
      expect(out.some((x) => x.includes("Ann took the lever back"))).toBe(true);
      expect(out.some((x) => x.includes("Bob moved"))).toBe(true);
    } finally {
      LeverGuard.prototype.check = was;
    }
  });
  // (the aircraft's « Release all » accepted and letting everything go — the refuelling, the A320's AP —: not a refusal)
  for (const [wid, engage, owner] of [
    ["air-B", "crew:tanker", "aar"],
    ["air-A320", "crew:ap", "a320:ap"],
  ] as const)
    test(`${wid}: crew:releaseAll after ${engage} — answered ok, ${owner} and everything let go`, async () => {
      const run = WORLDS.find((w) => w.id === wid)!.setup();
      try {
        await CREW_ACTIONS.find((a) => a.id === engage)!.run(run);
        expect([...guidanceOn(run.c), ...holdsOn(run.c)]).toContain(owner);
        await CREW_ACTIONS.find((a) => a.id === "crew:releaseAll")!.run(run);
        expect(crewOf(run).acks.at(-1)).toMatchObject({ ok: true, act: "ap.release" });
        expect([...guidanceOn(run.c), ...holdsOn(run.c), ...spaceOn(run.c)]).toEqual([]);
      } finally {
        teardownWorld(run);
      }
    });
  for (const [wid, act, owner] of LIVE)
    test(`${wid}: ${act} engages ${owner}, answered ok`, async () => {
      const world = wid === RANGER.id ? RANGER : WORLDS.find((w) => w.id === wid)!;
      const run = world.setup();
      try {
        await CREW_ACTIONS.find((a) => a.id === act)!.run(run);
        const ack = crewOf(run).acks.at(-1);
        expect({ ok: ack?.ok, msg: ack?.msg }).toMatchObject({ ok: true });
        expect([...guidanceOn(run.c), ...holdsOn(run.c), ...spaceOn(run.c)]).toContain(owner);
      } finally {
        teardownWorld(run);
      }
    });
});
