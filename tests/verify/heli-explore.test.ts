import { HeliFlight } from "../../src/heli/flight";
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { type GameHost, gameTools } from "../../src/ai/game-tools";
import { putDeck } from "../../src/controller/carriers";
import { kindIndex, kindOf } from "../../src/controller/netcraft";
import { fleet } from "../../src/fleet";
import { readDeck } from "../../src/game/carrier";
import { ourGroundPose } from "../../src/game/place";
import { AFCS_MODES, type AfcsMode } from "../../src/heli/afcs";
import { type HeliApi, heliApi } from "../../src/heli/api";
import { heliTaskThings } from "../../src/controller/helitask";
import { HELI_TASKS } from "../../src/heli/tasks";
import type { HeliId } from "../../src/heli/machine";
import { HOIST, HOOK, LOADS } from "../../src/heli/line";
import { hasSwitch, mayRun, SWITCH_IDS, SWITCHES } from "../../src/heli/systems";
import { t } from "../../src/i18n";
import { geoidUnder } from "../../src/system/geoid";
import { setGroundRelief } from "../../src/system/our-surface";
import { setNearBuildingsSolids } from "../../src/system/scenery-contact";
import { flight, resetFlights, type Run } from "../helpers/flight";
import { type ExploreAction, exploreAsync } from "./explorer";

// The flown H145, explored on the REAL code (docs/PLAN-NAVETTE-HELICOPTERES.md H2): the game's controller flown by its frame
// (tests/helpers/flight.ts), an F-35 standing at Edwards on a flat ground (702 m over the ellipsoid) and the helicopter taken from its
// seat, in every order of the pilot's entries up to the depth: `__bh.heli` (its state, taken, its mode, its doors, its engines, set down
// again, put in the air), TARS's `helicopter` tool, the keys' actions (controller/heliflight.ts heliSystem), the sticks and the lever
// held by the keys, the craft's choice (the jet again), ⌫ (releaseFlight), its damage off. Each entry is followed by half a second of its
// flight (240 Hz, the blades' elements). Judged by:
//   HELI-1:BOUNDED — no NaN; its speeds, its rotor's, its engines' torque, its fuel, its doors within their bounds;
//   HELI-2:GROUND — never under its ground; lost, it stays where it struck, its engines off, said once; not lost while its damage is off;
//   HELI-3:BACKSPACE — ⌫ leaves nothing flying for the pilot: no speed, no place, no height held; it is said; the other modes kept;
//   HELI-4:ISOLATION — another craft flown: no state, no sound, no pose moving; every entry says « No helicopter flown » and changes nothing; it waits
//          on the ground where it was left; taken back near enough, there;
//   HELI-5:MODES — the mode is one of the four; the next one follows the list; a mode asked is the mode had;
//   HELI-6:ENGINES — one shut down gives no torque; both, the rotor only slows with the lever up;
//   HELI-7:SAID — the same action through the keys, __bh and TARS says the same words; the state is one, whoever reads it;
//   HELI-8:NET — flown, what the room is sent is its place, its kind read back as the helicopter;
//   HELI-9:AP — its autopilot (H3) holds within its limits, one thing at a time on the lever, never with a flight to a place; on the ground,
//          lost or left it holds nothing; asked in flight it holds what was asked; its height over the ground never under 10 m by itself;
//   HELI-11:SYSTEMS (H4) — its switches within their range; its tanks no fuller than what is aboard, its currents, its gas, its pressures within
//          bounds; no engine turning without its switch, its line, its fuel; a switch moved is where it was put, said the same by all; no control
//          system without current; set down again, every switch at its place;
//   HELI-12:LINE (H5) — what hangs: one line at a time, no longer than it is, its load near its end, never under the ground, a pull never a push;
//          the hook takes a load only in a low still hover, lets it go only armed; set down again, put in the air: nothing hangs;
//   HELI-13:FAIL — a failure takes what it is said to and nothing else; no autopilot on its broken computers; set down again: whole;
//   HELI-14:FLOORS (H6), in two more worlds — a yard with a roof, a wall and a mast; the sea with a carrier under way —: standing, its skids are
//          on what it says it stands on, over nothing; whole, nothing of it is inside a solid, a ship or under the water; what it struck is one
//          of the things there; on a deck it goes with the ship; its floats out only once armed, never folded in flight;
//   HELI-15:TASKS (H7) — an exercise only with the helicopter flown, one at a time, from its first step, the machine whole; its step never goes
//          back; marks only once done, 0 to 100; lost, it is failed; let go or the helicopter left: none, the cabin's weight as before; the one
//          looked for stands there until strapped in, weighs only once aboard;
//   HELI-16:ONE (H8) — the EC130 the same way, the two taken in turn: never a second engine nor anything of one, no hoist's cable; the H145's
//          switches never the EC130's own; from one to the other whole, the new one is where the last was, in the air or on the ground (:PLACE);
//   HELI-17:AIDS (H9) — steadied, home, to the nearest airfield, round a place: each takes the hands-on hover and is said by its state, never two at
//          once, never with an upper mode, none on the ground's side of ⌫, of a hand, of a loss, of the craft left; asked where it cannot be, nothing
//          changes; its protections follow their setting; it flies itself down with no engine carrying it only — none turning, or at idle (29 Dec 2026) —, and then always, protected, the exercise of it aside;
//          a strip is sought in its glide only;
//   HELI-10:HAND — the hand on a stick takes its axis back at once: the flight to a place let go and said, the upper mode of that axis.
// (its widest space: 127 s on the M1 Max eight at a time, 324 on the site's builder)
setDefaultTimeout(1_800_000);
const DEPTH = Math.max(3, Number(process.env.HELI_DEPTH ?? 4));
const EDWARDS = { lat: 34.905, lon: -117.884 };
const GROUND_M = 702;
afterAll(async () => {
  resetFlights();
  setGroundRelief("earth", null);
  setNearBuildingsSolids(null);
});

interface World {
  run: Run;
  api: HeliApi;
  /** the helicopter its « fly » takes */
  kind: HeliId;
  tars(a: Record<string, unknown>): Promise<unknown>;
  /** what the last entry answered */
  said: unknown;
  /** how often it was said lost */
  lost: string[];
  /** where it was left [ECEF m] */
  left: number[] | null;
}
type Broken = (w: World) => void;
const noop = () => {};
/** where it all happens: the flat ground; a yard — a 9 m roof 26 m north, a wall 14 m high 30 m east, a mast west —; the open sea, a carrier */
type Where = "flat" | "yard" | "sea";
/** the helicopter of the worlds made next (HELI-16: the EC130) */
let machine: HeliId = "h145";
const SEA = { lat: 42.6, lon: 6.1 };
const YARD: readonly (readonly number[])[] = [
  [-14, 26, 14, 54, 9],
  [30, -30, 34, 30, 14],
  [-26, -0.2, -25.6, 0.2, 18],
];
let where: Where = "flat";
beforeAll(async () => putDeck("ford", readDeck(await Bun.file("assets/carriers/ford.deck.bin").arrayBuffer())));
function world(broken?: Broken): World {
  resetFlights();
  const sea = where === "sea";
  const AT = sea ? SEA : EDWARDS;
  setGroundRelief("earth", sea ? (q) => geoidUnder(q) : () => GROUND_M);
  const leaves = YARD.map(([x0, y0, x1, y1, h]) => ({
    seg: Float32Array.of(...[x0!, y0!, x1!, y0!], ...[x1!, y0!, x1!, y1!], ...[x1!, y1!, x0!, y1!], ...[x0!, y1!, x0!, y0!]),
    ...{ bottom: GROUND_M - 1, top: GROUND_M + h! },
  }));
  setNearBuildingsSolids(where === "yard" ? () => [{ origin: YARD_AT, leaves }] : null);
  const g = ourGroundPose("earth", AT.lat, AT.lon, 0);
  const run = flight({ ...g, landed: g.landed }, false, "f35");
  run.c.onJetStart = noop;
  const lost: string[] = [];
  run.c.onCraftLost = (why) => void lost.push(why);
  const api = heliApi(run.c);
  const tool = gameTools({ heli: api, log: () => [] } as unknown as GameHost).find((x) => x.name === "helicopter")!;
  const w: World = { run, api, kind: machine, tars: async (a) => tool.run(a, new AbortController().signal), said: null, lost, left: null };
  if (sea) {
    run.c.seaHs = 1.5;
    run.c.carrierSpawn("ford", { lat: SEA.lat + 0.004, lon: SEA.lon, heading: 90, speed: 10, seed: 3 });
  }
  run.fly(0.1);
  broken?.(w);
  return w;
}
/** (set 16 m before the parked jet: the yard about that place) */
const YARD_AT = { lat: EDWARDS.lat + 16 / 111_000, lon: EDWARDS.lon };
const F = (w: World) => w.run.c.flownHeli();
const hold = (w: World, ...codes: string[]) => {
  w.run.c.codes.clear();
  w.run.c.keys.clear();
  for (const k of codes) (k.startsWith("Arrow") ? w.run.c.keys : w.run.c.codes).add(k);
};
const A = (id: string, run: (w: World) => unknown): ExploreAction<World> => ({
  id,
  run: async (w) => {
    w.said = await run(w);
  },
});
const ACTIONS: ExploreAction<World>[] = [
  A("fly", (w) => w.api.fly(w.kind)),
  A("jet", (w) => {
    const p = F(w)?.position();
    if (p) w.left = [...p];
    w.run.s.vessel = "f35";
    return null;
  }),
  A("lever-up", (w) => hold(w, "ArrowUp")),
  A("lever-down", (w) => hold(w, "ArrowDown")),
  A("ahead-right", (w) => hold(w, "KeyW", "KeyE")),
  A("let-go", (w) => hold(w)),
  A("key:mode", (w) => w.run.c.heliSystem("mode")),
  A("bh:gtc", (w) => w.api.mode("gtc")),
  A("tars:off", (w) => w.tars({ action: "mode", mode: "off" })),
  A("doors", (w) => w.api.doors()),
  A("engine1", (w) => w.tars({ action: "engine", engine: 1 })),
  A("engine2", (w) => w.run.c.heliSystem("engine2")),
  A("relaunch", (w) => w.api.relaunch()),
  A("air", (w) => w.api.air({ lat: EDWARDS.lat, lon: EDWARDS.lon, h: 1000, hdg: 90, speed: 45 })),
  A("drop", (w) => w.api.air({ lat: EDWARDS.lat, lon: EDWARDS.lon, h: 706, hdg: 0, speed: 0 })),
  A("release", (w) => w.run.c.releaseFlight()),
  A("ap", (w) => w.run.c.heliSystem("ap")),
  A("tars:ap", (w) => w.tars({ action: "ap", hdg: 200, ias: 45, vs: -5 })),
  A("bh:go", (w) => w.api.go({ lat: EDWARDS.lat + 0.02, lon: EDWARDS.lon, name: "THERE", land: true })),
  A("takeoff", (w) => w.run.c.heliSystem("takeoff")),
  A("land", (w) => w.tars({ action: "land" })),
  A("dark", (w) => ["battery", "generator1", "generator2"].map((k) => w.api.switch(k as "battery", 0))[0]),
  A("idle1", (w) => w.tars({ action: "switch", id: "engine1", at: 1 })),
  A("dry", (w) => {
    for (const k of ["transferAft", "transferFwd"] as const) w.api.switch(k, 0);
    if (F(w)) w.run.c.heliRun!.sys.supply = [0.01, 40];
    return w.api.switch("transferAft", 0);
  }),
  A("fire2", (w) => w.tars({ action: "fire", engine: 2 })),
  A("hook", (w) => w.tars({ action: "hook", load: "crate" })),
  A("unhook", (w) => w.api.drop()),
  A("hoist", (w) => w.api.hoist("out")),
  A("hoist-in", (w) => w.tars({ action: "hoist", order: "in" })),
  A("fail:tail", (w) => w.tars({ action: "fail", id: "tail" })),
  A("fail:computers", (w) => w.api.fail("autopilot")),
];

/** the other worlds' entries: up, down, ahead, aside; by itself; onto the ship; its floats */
const PLACES: ExploreAction<World>[] = [
  ...["fly", "lever-up", "lever-down", "ahead-right", "let-go", "takeoff", "land", "relaunch", "engine1", "release"].map(
    (id) => ACTIONS.find((a) => a.id === id)!,
  ),
  A("ahead", (w) => hold(w, "KeyW")),
  A("left", (w) => hold(w, "KeyQ")),
  A("onto-roof", (w) => w.api.go({ lat: YARD_AT.lat + 40 / 111_000, lon: YARD_AT.lon, name: "ROOF", land: true })),
  A("ship", (w) => w.tars({ action: "ship" })),
  A("deck", (w) => w.run.c.carrierLand("ford")),
  A("arm", (w) => w.api.switch("floats", 1)),
  A("floats", (w) => w.run.c.heliSystem("floats")),
  A("tars:floats", (w) => w.tars({ action: "floats" })),
];

/** (HELI-15) the exercises' entries: begun by each hand, let go, begun again, flown, wrecked */
const TASKS: ExploreAction<World>[] = [
  ...["fly", "jet", "lever-up", "let-go", "takeoff", "relaunch", "air", "release", "engine1", "engine2", "hoist", "hoist-in"].map(
    (id) => ACTIONS.find((a) => a.id === id)!,
  ),
  A("task:hover", (w) => w.api.task("hover")),
  A("task:sling", (w) => w.run.c.heliTaskStart("sling")),
  A("task:autorotation", (w) => w.tars({ action: "task", task: "autorotation" })),
  A("task:mountain", (w) => w.tars({ action: "task", task: "mountain" })),
  A("task:nothing", (w) => w.api.task("nothing" as never)),
  A("task-stop", (w) => w.tars({ action: "task_stop" })),
  A("unhook", (w) => w.api.drop()),
  // (the rescuer by the one waiting: strapped in, as after a hover held there)
  A("strapped", (w) => {
    const X = w.run.c.heliTask;
    if (F(w) && X?.person === "found") X.person = "harnessed";
    return F(w) ? null : t("No helicopter flown");
  }),
];

/** (HELI-17) what makes it easy: each order, by one hand or another, among what may take it back */
const AIDS: ExploreAction<World>[] = [
  ...["fly", "jet", "ahead-right", "let-go", "release", "engine1", "engine2", "relaunch", "air", "takeoff", "bh:go", "ap", "key:mode"].map(
    (id) => ACTIONS.find((a) => a.id === id)!,
  ),
  A("fail:computers", (w) => w.api.fail("autopilot")),
  A("recover", (w) => w.run.c.recoverStart()),
  A("home", (w) => w.tars({ action: "home" })),
  A("field", (w) => w.api.field()),
  A("tour", (w) => w.api.tour({ r: 200 })),
  A("tour-off", (w) => w.api.tour(null)),
  A("guard", (w) => w.run.c.heliGuard()),
  A("setting", (w) => {
    w.run.s.heliAssist = w.run.s.heliAssist === "sas" ? "gtc" : "sas";
    return null;
  }),
];
/** what is wrong with its aids */
function aidsOf(w: World, action: string, b: Before | undefined): string[] {
  const c = w.run.c;
  const R = c.heliRun;
  const f = F(w);
  const out: string[] = [];
  if (!R) return out;
  const S = f ? w.api.state()! : null;
  const A = R.flight.afcs;
  if (!f) return R.tour ? ["left, still going round a place"] : out;
  const upper = Object.values(A.up).some((x) => x !== null);
  if (R.tour && (R.go || upper)) out.push("round a place, and something else held");
  if (!!R.tour !== !!S!.tour) out.push("its state does not say its turn");
  if (R.tour && (A.mode === "off" || A.mode === "sas")) out.push(`round a place in ${A.mode}`);
  if (R.tour && f.lost) out.push("lost, still going round");
  if (R.tour && ["release", "relaunch", "air", "tour-off", "takeoff", "bh:go"].includes(action) && b?.running)
    out.push(`${action}, still going round a place`);
  const able = b?.flown && !b.lost && !b.ground && b.running && !R.sys.failed.autopilot;
  if (["recover", "field", "tour"].includes(action) && b?.flown) {
    const on = action === "tour" ? !!R.tour : !!R.go;
    if (able && (!on || A.mode !== "gtc")) out.push(`${action} in flight: ${JSON.stringify(w.said)}, in ${A.mode}`);
    if (!able && action !== "field" && on !== (action === "tour" ? b.touring : b.going))
      out.push(`${action} refused, yet something changed`);
  }
  if (action === "home" && able && !R.go) out.push("home, not going");
  if (action === "guard" && b?.flown && (w.run.s.heliProtect !== false) === b.guard) out.push("its protections as they were");
  const safe = w.run.s.heliProtect !== false && c.heliTask?.task.id !== "autorotation";
  if (action === "settled" && c.s.animate && !f.lost) {
    if (A.saves !== safe) out.push(`its protections ${A.saves}, asked ${safe}`);
    if (R.assist !== w.run.s.heliAssist) out.push("its help is not its setting's");
    if ((c.keys.size || c.codes.size) && R.tour) out.push("a stick held, still going round");
    if (A.shield && (w.run.s.heliProtect === false || A.guide || A.fall)) out.push("the ground ahead cleared where it should not");
    if (A.fall && (!safe || f.driven || A.mode === "sas" || A.mode === "off"))
      out.push(`down by itself, engines ${f.state.engines}, ${A.mode}, protected ${safe}`);
    if (!A.fall && !f.driven && safe && !f.onGround && (A.mode === "gtc" || A.mode === "att"))
      out.push(`no engine carries it, engines ${f.state.engines} idle ${f.state.idle}, not down by itself`);
    if (A.fall !== "glide" && (R.stands.at.size || R.stands.plan)) out.push("a strip sought, not gliding");
    if (!A.fall && A.strip !== null) out.push("a strip kept, not falling");
  }
  return out;
}

interface Before {
  touring: boolean;
  guard: boolean;
  flown: boolean;
  mode: AfcsMode | null;
  place: number[] | null;
  lost: boolean;
  parked: string | null;
  going: boolean;
  ground: boolean;
  running: boolean;
  emer: boolean;
  line: boolean;
  task: { id: string; step: number; state: string; time: number } | null;
}
/** the parked helicopter's whole state, to see it untouched */
const parkedState = (w: World) => {
  const R = w.run.c.heliRun;
  if (!R || F(w)) return null;
  const s = R.flight.state;
  return JSON.stringify([[...s.p], [...s.v], [...s.q], s.engines, s.fuel, R.flight.afcs.mode, R.asked, R.flight.lost]);
};
const before = (w: World): Before => ({
  touring: !!w.run.c.heliRun?.tour,
  guard: w.run.s.heliProtect !== false,
  flown: !!F(w),
  mode: F(w)?.afcs.mode ?? null,
  place: F(w) ? [...F(w)!.position()] : null,
  lost: !!F(w)?.lost,
  parked: parkedState(w),
  going: !!F(w) && !!w.run.c.heliRun!.go,
  ground: !!F(w)?.onGround,
  running: !!F(w)?.state.engines.some(Boolean),
  emer: !!w.run.c.heliRun?.sys.emer[1],
  line: !!F(w)?.line,
  task: w.run.c.heliTaskState(),
});
/** (HELI-15) what is wrong with the exercise flown */
function tasksOf(w: World, action: string, b: Before | undefined): string[] {
  const out: string[] = [];
  const c = w.run.c;
  const X = c.heliTask;
  const T = c.heliTaskState();
  const f = F(w);
  if (!f) return X || T || heliTaskThings(X).length ? ["an exercise, no helicopter flown"] : [];
  if (!!X !== !!T || JSON.stringify(w.api.state()!.task) !== JSON.stringify(T)) out.push("its state does not say its exercise");
  const load = X?.person === "aboard" ? CABIN + LOADS.survivor.mass - LOADS.rescuer.mass : CABIN;
  if (f.load !== load) out.push(`${f.load} kg in the cabin, not ${load}`);
  const asked = action.startsWith("task:") && action !== "task:nothing" ? action.slice(5) : action === "relaunch" ? b?.task?.id : undefined;
  // (a rescue without a hoist: refused, whatever goes on left as it is)
  const refused = asked === "mountain" && !f.K.hoist;
  if (refused && b?.flown && w.said !== t("A rescue needs a hoist: take the H145")) out.push(`a rescue begun with no hoist: ${w.said}`);
  const began = refused ? undefined : asked;
  if (began && b?.flown) {
    if (T?.id !== began || T.step !== 1 || T.state !== "flown" || T.time !== 0) out.push(`${began} begun: ${JSON.stringify(T)}`);
    if (f.lost || !f.state.engines.slice(0, f.K.engines).every(Boolean) || f.line) out.push(`${began} begun, the machine not whole`);
    const at = HELI_TASKS.find((x) => x.id === began)!.start;
    if (at && Math.hypot(...f.offsetTo(at.lat / DEG, at.lon / DEG)) > 5) out.push(`${began} begun elsewhere`);
  }
  if (action === "task-stop" && T) out.push("let go, still flown");
  if (!T) {
    if (b?.task && b.flown && !["task-stop", "jet", "other"].includes(action)) out.push(`${action} let the exercise go`);
    return out;
  }
  if (!(T.step >= 1 && T.step <= T.steps) || !Number.isFinite(T.time)) out.push(`step ${T.step} of ${T.steps}`);
  if ((T.marks !== null) !== (T.state === "done") || (T.marks !== null && !(T.marks >= 0 && T.marks <= 100)))
    out.push(`${T.state}, ${T.marks} marks`);
  if (action === "settled" && f.lost && T.state === "flown") out.push("lost, still going on");
  if (b?.task?.id === T.id && !began && (T.step < b.task.step || T.time < b.task.time)) out.push("its steps went back");
  const there = heliTaskThings(X).some((x) => x.id === "heli-victim" || x.id === "heli-castaway");
  if (there !== (T.person === "waiting" || T.person === "found")) out.push(`${T.person}, standing there: ${there}`);
  return out;
}
/** the cabin's weight, its crew aside [kg] (controller/helitask.ts) */
const CABIN = 260;
const NOT_FLOWN = () => t("No helicopter flown");
const dist = (a: ArrayLike<number>, b: ArrayLike<number>) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);

function check(w: World, step: string, b0?: unknown): { id: string; why: string }[] {
  // (an action's own post-conditions right after it; the rest again once flown)
  const flownOn = step.endsWith(":settled");
  const action = flownOn ? "settled" : step;
  const b = flownOn ? undefined : (b0 as Before | undefined);
  const out: { id: string; why: string }[] = [];
  const bad = (id: string, why: string) => out.push({ id, why });
  const c = w.run.c;
  const f = F(w);
  const S = w.api.state();
  for (const v of tasksOf(w, action, b)) bad("HELI-15:TASKS", v);
  for (const v of aidsOf(w, action, b)) bad("HELI-17:AIDS", v);
  // ---- not flown
  if (!f) {
    if (S !== null) bad("HELI-4:ISOLATION", "a state, none flown");
    if (c.heliSound() !== null) bad("HELI-4:ISOLATION", "heard, none flown");
    const own = [
      "fly",
      "jet",
      "lever-up",
      "lever-down",
      "ahead-right",
      "let-go",
      "release",
      "ahead",
      "left",
      "deck",
      "other",
      "guard",
      "setting",
      "recover",
    ];
    if (b && !b.flown && !own.includes(action)) {
      const said = typeof w.said === "string" ? w.said : ((w.said as { error?: string } | null)?.error ?? "");
      if (said !== NOT_FLOWN()) bad("HELI-4:ISOLATION", `${action} answered « ${JSON.stringify(w.said)} »`);
      if (parkedState(w) !== b.parked) bad("HELI-4:ISOLATION", `${action} changed the helicopter left`);
    }
    const P = c.heliRun?.flight;
    if (P) {
      const over = (P.overGround() ?? 0) + P.K.skids[0]![2];
      if (Math.abs(over) > 0.1 || Math.hypot(...P.state.v) > 1e-6)
        bad("HELI-4:ISOLATION", `left ${over.toFixed(2)} m over the ground, moving`);
      if (w.left && dist(P.position(), w.left) > 1500) bad("HELI-4:ISOLATION", "left elsewhere");
    }
    return out;
  }
  // ---- flown
  if (fleet.active !== w.kind || f.K.id !== w.kind) bad("HELI-4:ISOLATION", `flown as ${fleet.active}`);
  if (!S) return [...out, { id: "HELI-7:SAID", why: "flown, no state" }];
  const s = f.state;
  const all = [...s.p, ...s.v, ...s.q, ...s.w, S.nr, ...S.torque, s.fuel, S.agl, S.pitch, S.bank, ...S.doors];
  if (!all.every(Number.isFinite)) bad("HELI-1:BOUNDED", "a figure that is not a number");
  if (Math.hypot(...s.v) > 110) bad("HELI-1:BOUNDED", `${Math.hypot(...s.v).toFixed(0)} m/s`);
  if (S.nr < 0 || S.nr > 1.35) bad("HELI-1:BOUNDED", `rotor ${S.nr}`);
  if (S.torque.some((x) => x < 0 || x > f.K.limits.oei30s + 0.3)) bad("HELI-1:BOUNDED", `torque ${S.torque}`);
  if (s.fuel < 0 || s.fuel > f.K.tank + 0.01) bad("HELI-1:BOUNDED", `fuel ${s.fuel}`);
  if (S.doors.some((x) => x < 0 || x > 1)) bad("HELI-1:BOUNDED", `doors ${S.doors}`);
  // ---- the ground
  if (!f.lost && S.agl < (f.wet ? -1.8 : -0.45)) bad("HELI-2:GROUND", `${S.agl.toFixed(2)} m under its ground`);
  for (const v of floors(w, f)) bad("HELI-14:FLOORS", v);
  if (f.lost && s.engines.some(Boolean)) bad("HELI-2:GROUND", "lost, an engine running");
  if (b?.lost && f.lost && b.place && b.flown && dist(f.position(), b.place) > 1e-6) bad("HELI-2:GROUND", "lost, it moves");
  // ---- ⌫
  if (action === "release" && b?.flown) {
    const H = S.holds;
    if (S.mode === "gtc" || H.place || H.height) bad("HELI-3:BACKSPACE", `⌫, still ${S.mode} holding ${JSON.stringify(H)}`);
    if (b.mode === "gtc" && !(w.said as string[]).includes(t("hands-on hover"))) bad("HELI-3:BACKSPACE", "not said");
    if (b.mode !== "gtc" && b.mode !== S.mode) bad("HELI-3:BACKSPACE", `${b.mode} made ${S.mode}`);
  }
  // ---- the modes
  if (!AFCS_MODES.includes(S.mode)) bad("HELI-5:MODES", `mode ${S.mode}`);
  if (b?.flown) {
    const n = AFCS_MODES.length;
    // (its computers failed: between damped and bare only)
    const worn = w.run.c.heliRun!.sys.failed.autopilot;
    if (action === "key:mode" && worn && S.mode !== "sas" && S.mode !== "off") bad("HELI-13:FAIL", `${S.mode} on broken computers`);
    if (action === "key:mode" && !worn && AFCS_MODES.indexOf(S.mode) !== (AFCS_MODES.indexOf(b.mode!) + n - 1) % n)
      bad("HELI-5:MODES", `${b.mode} → ${S.mode}`);
    if (action === "bh:gtc" && S.mode !== (w.run.c.heliRun!.sys.failed.autopilot ? b.mode : "gtc"))
      bad("HELI-5:MODES", `gtc asked, ${S.mode}`);
    if (action === "tars:off" && S.mode !== "off") bad("HELI-5:MODES", `off asked, ${S.mode}`);
    // (what flies itself takes the hands-on hover)
    const itself =
      ["ap", "tars:ap", "bh:go", "takeoff", "land", "onto-roof", "ship", "recover", "home", "field", "tour"].includes(action) &&
      S.mode === "gtc";
    const unfed = !w.api.systems()!.volts.bus.some((v) => v > 20);
    if (
      !itself &&
      !unfed &&
      !w.run.c.heliRun!.sys.failed.autopilot &&
      !["key:mode", "bh:gtc", "tars:off", "release", "other", "setting"].includes(action) &&
      b.mode !== S.mode
    )
      bad("HELI-5:MODES", `${action}: ${b.mode} made ${S.mode}`);
  }
  // ---- its autopilot
  const U = f.afcs.up;
  const upper = Object.values(U).some((x) => x !== null);
  const go = c.heliRun!.go;
  if (["alt", "vs", "crht"].filter((k) => U[k as "alt"] !== null).length > 1) bad("HELI-9:AP", "two things held by the lever");
  if (upper && go) bad("HELI-9:AP", "an upper mode and a flight to a place");
  if ((upper || go) && (S.mode === "off" || S.mode === "sas")) bad("HELI-9:AP", `held in ${S.mode}`);
  if (!!go !== !!S.go || upper !== !!S.ap) bad("HELI-9:AP", "its state does not say what it holds");
  if (f.lost && (upper || go)) bad("HELI-9:AP", "lost, something held");
  if (Object.values(U).some((x) => x !== null && !Number.isFinite(x))) bad("HELI-9:AP", "a held figure that is not a number");
  if (U.hdg !== null && Math.abs(U.hdg) > Math.PI + 1e-9) bad("HELI-9:AP", `heading ${U.hdg}`);
  if (b?.flown && !b.lost) {
    if (action === "tars:ap") {
      const held = U.ias === 45 && U.vs !== null && Math.abs((((U.hdg! * 180) / Math.PI + 360) % 360) - 200) < 1e-6;
      if (held === (b.ground || w.run.c.heliRun!.sys.failed.autopilot))
        bad("HELI-9:AP", b.ground ? "held on the ground" : "asked in flight, not held");
    }
    const fit = b.running && !w.run.c.heliRun!.sys.failed.autopilot;
    if (["bh:go", "takeoff"].includes(action) && !!go !== fit) bad("HELI-9:AP", `${action}, engines ${b.running}: going ${!!go}`);
    if (action === "land" && !!go !== (fit && !b.ground)) bad("HELI-9:AP", `land: going ${!!go}`);
    if (["release", "relaunch", "air", "drop"].includes(action) && (upper || go || f.afcs.guide))
      bad("HELI-3:BACKSPACE", `${action}, still flying itself`);
  }
  // (the hand: judged once flown, at least a step)
  if (flownOn && (c.keys.size || c.codes.size) && !f.lost && c.s.animate) {
    if (go) bad("HELI-10:HAND", "the stick held, still flying to a place");
    if (c.keys.size && (U.alt !== null || U.vs !== null || U.crht !== null)) bad("HELI-10:HAND", "the lever held, still a height");
    if (c.codes.has("KeyW") && U.ias !== null) bad("HELI-10:HAND", "the stick pushed, still a speed");
    if (c.codes.has("KeyE") && U.hdg !== null) bad("HELI-10:HAND", "the stick aside, still a heading");
  }
  // ---- its systems
  const Y = c.heliRun!.sys;
  const sum = Y.supply[0] + Y.supply[1];
  if (!(sum <= s.fuel + 0.2) || Y.supply.some((x) => !(x >= 0 && x <= 47.01))) bad("HELI-11:SYSTEMS", `supply ${Y.supply} of ${s.fuel}`);
  for (const v of [Y.volts.battery, ...Y.volts.gen, ...Y.volts.bus]) if (!(v >= 0 && v < 30)) bad("HELI-11:SYSTEMS", `${v} V`);
  // (a starter draws more than all the rest)
  for (const v of Y.amps) if (!(v >= 0 && v < 400)) bad("HELI-11:SYSTEMS", `${v} A`);
  for (const v of [...Y.n1, ...Y.hyd, ...Y.oilP, Y.mgb.p]) if (!(v >= 0 && v < 200)) bad("HELI-11:SYSTEMS", `a figure of ${v}`);
  for (const v of Y.tot) if (!(v > -60 && v < 1000)) bad("HELI-11:SYSTEMS", `${v} °C`);
  for (const id of SWITCH_IDS)
    if (!(Y.sw[id] >= SWITCHES[id].min && Y.sw[id] <= SWITCHES[id].max)) bad("HELI-11:SYSTEMS", `${id} at ${Y.sw[id]}`);
  if (flownOn) {
    s.engines.forEach((on, k) => {
      if (on && !mayRun(Y, k as 0 | 1)) bad("HELI-11:SYSTEMS", `engine ${k + 1} turning on nothing`);
    });
    if (S.mode !== "off" && !Y.volts.bus.some((v) => v > 20)) bad("HELI-11:SYSTEMS", `${S.mode} without current`);
  }
  // (HELI-16) what one engine has none of
  if (f.K.engines === 1) {
    if (s.engines[1] || S.engines.length !== 1 || S.torque[1]! > 0) bad("HELI-16:ONE", "a second engine");
    if (Y.sw.engine2 || Y.sw.generator2 || Y.volts.gen[1] > 1 || Y.supply[1] > 0 || Y.emer[1])
      bad("HELI-16:ONE", "a second engine's systems");
    if (L0(f) === "hoist") bad("HELI-16:ONE", "a hoist's cable, no hoist");
  } else if (Y.sw.rotorBrake || Y.sw.crank) bad("HELI-16:ONE", "the other craft's switches moved");
  if (action === "idle1" && b?.flown && (Y.sw.engine1 !== 1 || !String(w.said).includes("IDLE"))) bad("HELI-11:SYSTEMS", "not on idle");
  if (action === "fire2" && b?.flown && !b.lost && f.K.engines > 1 && Y.emer[1] === b.emer)
    bad("HELI-11:SYSTEMS", "its emergency switch still");
  if (
    action === "relaunch" &&
    b?.flown &&
    SWITCH_IDS.some((id) => hasSwitch(Y, id) && !["position", "strobe"].includes(id) && Y.sw[id] !== SWITCHES[id].start)
  )
    bad("HELI-11:SYSTEMS", "set down again, a switch elsewhere");
  // ---- what hangs
  const L = f.line;
  if (!!L !== !!S.line) bad("HELI-12:LINE", "its state does not say what hangs");
  if (c.heliRun!.lying.length > 6) bad("HELI-12:LINE", "loads left without end");
  if (L) {
    const sling = L.at !== HOIST.at;
    if (![...L.r, ...L.v, L.pull, L.length].every(Number.isFinite)) bad("HELI-12:LINE", "a figure that is not a number");
    if (L.pull < 0 || (L.free && L.pull > 0)) bad("HELI-12:LINE", `a pull of ${L.pull} N`);
    if (sling ? L.length !== HOOK.line : L.length < HOIST.stowed - 0.01 || L.length > HOIST.cable)
      bad("HELI-12:LINE", `${L.length} m of line`);
    // (made fast some two metres from its middle at the most; a snatch stretches it)
    if (!L.free && Math.hypot(...L.r) > L.length + 5) bad("HELI-12:LINE", `its load ${Math.hypot(...L.r).toFixed(1)} m off`);
    const foot = s.p[2]! + L.r[2] - LOADS[L.kind].foot - f.ground.h;
    if (foot < -0.7) bad("HELI-12:LINE", `its load ${foot.toFixed(2)} m under the ground`);
    if (action === "relaunch" || (["air", "drop"].includes(action) && w.said === null))
      bad("HELI-12:LINE", `${action}, something still hangs`);
  }
  if (b?.flown && action === "hook" && L && !b.line && !b.ground && S.agl > 17) bad("HELI-12:LINE", `hooked ${S.agl.toFixed(0)} m up`);
  if (b?.flown && action === "unhook" && L && !L.free && L.at !== HOIST.at && Y.sw.hook > 0) bad("HELI-12:LINE", "let go, still held");
  // ---- what broke
  if (action === "relaunch" && b?.flown && Object.values(Y.failed).some(Boolean)) bad("HELI-13:FAIL", "set down again, still broken");
  if (action === "fail:tail" && b?.flown && !Y.failed.tail) bad("HELI-13:FAIL", "asked, not broken");
  if (flownOn) {
    if (Y.failed.autopilot && (S.mode === "gtc" || S.mode === "att")) bad("HELI-13:FAIL", `${S.mode} on broken computers`);
    if (!f.lost && (f.fanDriven === 0) !== Y.failed.tail) bad("HELI-13:FAIL", "its tail fan is not as its drive");
    if (Y.cranking.some((x, k) => x && s.engines[k])) bad("HELI-13:FAIL", "a starter on a running engine");
  }
  // ---- the engines
  s.engines.forEach((on, k) => {
    if (!on && S.engines[k]) bad("HELI-6:ENGINES", "said running, shut down");
  });
  if (action === "relaunch" && b?.flown) {
    // (over the sea, no ship to go back to: in a hover; an exercise begun in the air: there)
    const air = (f.wet && S.agl > 5) || !!c.heliTask?.task.air;
    if (f.lost || !s.engines.slice(0, f.K.engines).every(Boolean) || !(f.onGround || air))
      bad("HELI-2:GROUND", "set down again, not whole on the ground");
    if (S.doors.some((x) => x > 0.35)) bad("HELI-1:BOUNDED", "set down again, its doors open");
  }
  if (action === "air" && b?.flown && w.said === null && (f.lost || S.agl < 100)) bad("HELI-2:GROUND", "put in the air, not there");
  // ---- the room
  const own = c.netOwnState();
  if (!own) bad("HELI-8:NET", "flown near the Earth, nothing sent");
  else {
    if (own.frame !== 0 || own.body !== 0) bad("HELI-8:NET", `sent in frame ${own.frame}`);
    // (the sample is the craft's origin: its belly, under its centre of gravity)
    if (dist(own.p, f.position()) > 1.2) bad("HELI-8:NET", `sent ${dist(own.p, f.position()).toFixed(1)} m off`);
    if (kindOf(kindIndex(w.kind)) !== w.kind) bad("HELI-8:NET", "its kind read as another");
  }
  return out;
}
const L0 = (f: NonNullable<ReturnType<typeof F>>) => (!f.line ? null : f.line.at === HOIST.at ? "hoist" : "hook");
/** what is wrong with where it stands, what it is in, what it is said to have struck */
function floors(w: World, f: NonNullable<ReturnType<typeof F>>): string[] {
  const S = w.api.state()!;
  const out: string[] = [];
  if ((S.on !== null) !== S.onGround) out.push(`standing ${S.onGround}, on ${S.on}`);
  if (S.on === "ground" && where === "sea") out.push("the sea taken for a ground");
  if (S.on === "deck" && where !== "sea") out.push("a deck on the land");
  if (S.on === "water" && !(S.floats > 0)) out.push("standing on the water, its floats folded");
  if (S.floats > 0 && !S.armed && !w.run.c.heliRun!.swelling) out.push("floats out by themselves");
  if (S.floats < 0 || S.floats > 1) out.push(`floats ${S.floats}`);
  if (S.on === "roof" && Math.abs(S.h - GROUND_M - 1.33 - 9) > 0.5) out.push(`on a roof ${(S.h - GROUND_M).toFixed(1)} m high`);
  if (S.on === "deck" && !w.run.c.heliRun!.go && Math.hypot(S.ahead, S.right) > 1.5 && S.radar < 0)
    out.push(`sliding on the deck at ${Math.hypot(S.ahead, S.right).toFixed(1)} m/s`);
  if (f.lost) {
    const there = where === "sea" ? ["water", "ship"] : where === "yard" ? ["ground", "structure"] : ["ground"];
    if (!there.includes(f.struck)) out.push(`struck ${f.struck} there`);
    return out;
  }
  // (read again from the world, not from its own surroundings: the yard's blocks against its middle and its disc)
  if (where === "yard") {
    const [e, n] = f.offsetTo(YARD_AT.lat / DEG, YARD_AT.lon / DEG).map((x) => -x) as [number, number];
    const mast = f.sensed().height + f.anchor.h - GROUND_M + 1.75;
    for (const [x0, y0, x1, y1, h] of YARD) {
      const d = Math.hypot(Math.max(x0! - e, 0, e - x1!), Math.max(y0! - n, 0, n - y1!));
      if (d < 5 && mast < h! - 0.6 && S.nr > 0.2) out.push(`its rotor ${(5.4 - d).toFixed(1)} m in a structure`);
    }
  }
  return out;
}
const DEG = 180 / Math.PI;
const key = (w: World) => {
  const f = F(w);
  if (!f) return `${w.kind}:left:${!!w.run.c.heliRun}:${w.run.c.heliRun?.flight.afcs.mode ?? "-"}`;
  const S = w.api.state()!;
  const held = [...w.run.c.keys, ...w.run.c.codes].join("+");
  const bin = (x: number, d: number) => Math.round(x / d);
  const aids = [!!c0(w).tour, f.afcs.fall, w.run.s.heliProtect !== false, w.run.s.heliAssist].join("");
  const own = `${aids}${S.go?.phase ?? "-"}${Object.values(f.afcs.up)
    .map((x) => (x === null ? 0 : 1))
    .join("")}`;
  const Y = w.run.c.heliRun!.sys;
  const hung = !f.line ? 0 : f.line.free ? 1 : f.line.at !== HOIST.at ? 2 : f.line.asked < 2 ? 3 : 4;
  const broken = [Y.failed.tail, Y.failed.autopilot, c0(w).cut, c0(w).lying.length > 0, Y.cranking.some(Boolean)].map(Number).join("");
  const X = w.run.c.heliTask;
  const task = X ? `${X.task.id}${X.run.step}${X.run.state}${X.person}` : "";
  const sys = `${[Y.volts.bus[0] > 20, Y.sw.engine1, Y.emer[1], Y.supply[0] < 1].map(Number).join("")}${hung}${broken}`;
  return [
    w.kind,
    own,
    task,
    sys,
    S.mode,
    S.onGround,
    f.lost,
    s2(S.engines),
    bin(S.agl, 25),
    bin(Math.hypot(S.ahead, S.right), 15),
    S.doors[2]! > 0.5,
    held,
    where === "flat" ? "" : `${S.on}${f.struck}${S.floats > 0}${S.armed}${bin(S.agl, 8)}${bin(S.ahead, 8)}`,
  ].join("|");
};
const c0 = (w: World) => w.run.c.heliRun!;
const s2 = (e: readonly boolean[]) => e.map(Number).join("");
const settle = (w: World) => void w.run.fly(0.5);
const spec = (depth: number, broken?: Broken, actions = ACTIONS) => ({
  ...{ setup: () => world(broken), actions, key, before, check, settle, depth },
});

/** a path played on one world, each step judged */
const along = (path: string[], broken?: Broken) => alongIn(ACTIONS, path, broken);
async function alongIn(actions: ExploreAction<World>[], path: string[], broken?: Broken) {
  const w = world(broken);
  const by = new Map(actions.map((a) => [a.id, a]));
  const found: { invariant: string; why: string; path: string[] }[] = [];
  for (const [k, id] of path.entries()) {
    const [a, n] = id.split("*") as [string, string | undefined];
    const b = before(w);
    await by.get(a)!.run(w);
    const at = path.slice(0, k + 1);
    for (const v of check(w, a, b)) found.push({ invariant: v.id, why: v.why, path: at });
    for (let i = 0; i < Number(n ?? 1); i++) settle(w);
    for (const v of check(w, `${a}:settled`)) found.push({ invariant: v.id, why: v.why, path: at });
  }
  return { w, found };
}

describe("the flown helicopter explored", () => {
  test("HELI-1…8 over every order of its entries", async () => {
    const r = await exploreAsync(spec(DEPTH));
    console.log(`  heli: ${r.states} states, ${r.transitions} transitions, ${(r.ms / 1000).toFixed(1)} s`);
    expect(r.thrown).toEqual([]);
    expect(r.counterexamples).toEqual([]);
    expect(r.states).toBeGreaterThan(DEPTH > 3 ? 90 : 40);
  });
  test("HELI-1…8 along deep paths: a whole flight, an engine lost, both, a crash, left in the air", async () => {
    const paths = [
      [
        "fly",
        "lever-up*8",
        "let-go*12",
        "ahead-right*16",
        "let-go*8",
        "doors",
        "release*2",
        "bh:gtc*8",
        "lever-down*60",
        "let-go*4",
        "jet",
        "fly*2",
      ],
      ["fly", "air*2", "engine1*8", "engine2*4", "key:mode*2", "relaunch*2", "lever-up*4", "let-go*4"],
      ["fly", "air", "tars:off*30", "relaunch", "lever-up*6", "jet*2", "engine1", "doors", "fly*4", "lever-up*4"],
      ["fly", "drop", "engine1", "engine2*10", "release", "relaunch*4", "lever-up*6", "let-go*6"],
    ];
    for (const p of paths) expect((await along(p)).found).toEqual([]);
  });
  test("HELI-9, HELI-10: it flies itself — up, there, down —, a hand takes it back, an upper mode never into the ground", async () => {
    const there = await along(["fly", "bh:go*220"]);
    expect(there.found).toEqual([]);
    const S = there.w.api.state()!;
    expect(S.onGround).toBe(true);
    expect(S.go).toBeNull();
    expect(Math.abs(S.lat - EDWARDS.lat - 0.02) * 111_000).toBeLessThan(4);
    const up = await along(["fly", "takeoff*24", "tars:ap*60", "ahead-right*2", "let-go*2", "land*220"]);
    expect(up.found).toEqual([]);
    expect(up.w.api.state()!.onGround).toBe(true);
    // (sinking at 5 m/s from 1 000 m over the ellipsoid, 298 over the ground: levelled off — by its protections, 30 m up)
    const low = await along(["fly", "air", "tars:ap*180"]);
    expect(low.found).toEqual([]);
    expect(low.w.api.state()!.agl).toBeGreaterThan(9);
    expect(low.w.api.state()!.agl).toBeLessThan(35);
    for (const p of [
      ["fly", "air*2", "ap*20", "bh:go*10", "ahead-right", "ap*4", "release*2"],
      ["fly", "air", "ap", "jet*2", "tars:ap", "bh:go", "fly*4"],
      // (« att »: the autopilot's lever, taken back by the hand)
      ["fly", "air", "tars:ap*4", "key:mode*4", "lever-up*4", "let-go*4", "bh:go*4", "key:mode*2", "lever-down*2"],
      ["fly", "engine1", "bh:go*30", "engine2*4", "relaunch*2", "takeoff*10", "tars:off*2", "relaunch"],
    ])
      expect((await along(p)).found).toEqual([]);
  });
  test("HELI-14: the yard and the sea, in every order; deep: onto the roof, into the wall, the ship ridden, the floats", async () => {
    try {
      for (const at of ["yard", "sea"] as const) {
        where = at;
        // (the sea a step less: 520 states at 4, none broken — 27 Dec 2026 —, but 4 min of them)
        const r = await exploreAsync({
          ...spec(at === "sea" ? Math.min(DEPTH, Math.max(3, DEPTH - 1)) : DEPTH, undefined, PLACES),
          settle: (w: World) => void w.run.fly(2),
        });
        console.log(`  heli, the ${at}: ${r.states} states, ${r.transitions} transitions, ${(r.ms / 1000).toFixed(1)} s`);
        expect(r.thrown).toEqual([]);
        expect(r.counterexamples).toEqual([]);
        expect(r.states).toBeGreaterThan(30);
      }
      where = "yard";
      const roof = await alongIn(PLACES, ["fly", "onto-roof*160", "takeoff*20", "let-go*4"]);
      expect(roof.found).toEqual([]);
      expect(roof.w.api.state()!.lost).toBeNull();
      const wall = await alongIn(PLACES, ["fly", "takeoff*14", "ahead-right*40"]);
      expect(wall.found).toEqual([]);
      where = "sea";
      const deck = await alongIn(PLACES, ["fly", "ship*400", "let-go*20", "takeoff*30", "relaunch*4", "release*2", "engine1*8"]);
      expect(deck.found).toEqual([]);
      expect(deck.w.api.state()).toMatchObject({ lost: null });
      const sunk = await alongIn(PLACES, ["fly", "lever-down*60"]);
      expect(sunk.found).toEqual([]);
      expect(sunk.w.api.state()).toMatchObject({ struck: "water", floats: 0 });
      const afloat = await alongIn(PLACES, ["fly", "arm", "lever-down*60", "let-go*8", "lever-up*8"]);
      expect(afloat.found).toEqual([]);
      expect(afloat.w.api.state()).toMatchObject({ lost: null, floats: 1, onGround: false });
    } finally {
      where = "flat";
    }
  });
  test("HELI-15: the exercises, in every order of their entries", async () => {
    const r = await exploreAsync(spec(DEPTH, undefined, TASKS));
    console.log(`  heli, its exercises: ${r.states} states, ${r.transitions} transitions, ${(r.ms / 1000).toFixed(1)} s`);
    expect(r.thrown).toEqual([]);
    expect(r.counterexamples).toEqual([]);
    expect(r.states).toBeGreaterThan(60);
    for (const p of [
      ["fly", "task:hover", "takeoff*20", "engine1", "engine2*30", "relaunch*4", "takeoff*8", "task-stop*2", "relaunch"],
      ["fly", "task:mountain*2", "takeoff*20", "hoist*8", "strapped*4", "hoist-in*30", "let-go*4", "task:sling*4"],
      ["fly", "task:mountain", "takeoff*20", "hoist*8", "strapped*4", "hoist-in*30", "jet*4", "task-stop", "fly*4"],
      ["fly", "task:autorotation*60", "relaunch*10", "task:nothing", "release*2"],
    ])
      expect((await alongIn(TASKS, p)).found).toEqual([]);
  });
  test("HELI-17: its aids, in every order; deep: steadied, home, round a place, down by itself without engines", async () => {
    const r = await exploreAsync(spec(DEPTH, undefined, AIDS));
    console.log(`  heli, its aids: ${r.states} states, ${r.transitions} transitions, ${(r.ms / 1000).toFixed(1)} s`);
    expect(r.thrown).toEqual([]);
    expect(r.counterexamples).toEqual([]);
    expect(r.states).toBeGreaterThan(60);
    const home = await alongIn(AIDS, ["fly", "takeoff*20", "ahead-right*30", "let-go*2", "recover*60", "tour*80", "home*220"]);
    expect(home.found).toEqual([]);
    expect(home.w.api.state()).toMatchObject({ onGround: true, lost: null });
    expect(Math.abs(home.w.api.state()!.lat - EDWARDS.lat) * 111_000).toBeLessThan(40);
    const down = await alongIn(AIDS, ["fly", "air*4", "engine1*2", "engine2*160"]);
    expect(down.found).toEqual([]);
    expect(down.w.api.state()).toMatchObject({ onGround: true, lost: null });
    for (const p of [
      ["fly", "air*2", "tour*20", "ahead-right*2", "let-go*2", "tour*4", "jet*2", "fly*2"],
      ["fly", "air*2", "field*20", "tour*4", "ap*4", "tour*4", "bh:go*4", "release*2"],
      ["fly", "air*2", "guard", "engine1", "engine2*6", "guard*4", "engine1*20", "recover*20"],
      ["fly", "air*2", "tour*4", "fail:computers*2", "tour*2", "relaunch*2", "setting*2", "takeoff*8", "recover"],
    ])
      expect((await alongIn(AIDS, p)).found).toEqual([]);
    // (the witnesses: a turn kept beside a flight to a place; a strip sought with its engines on)
    const after = (fn: (R: NonNullable<Run["c"]["heliRun"]>) => void) => (w: World) => {
      const fly = w.run.fly;
      w.run.fly = (...a) => {
        const out = fly(...a);
        if (F(w)) fn(w.run.c.heliRun!);
        return out;
      };
    };
    let kept: NonNullable<Run["c"]["heliRun"]>["tour"] = null;
    const two = await alongIn(
      AIDS,
      ["fly", "air*2", "tour*2", "bh:go*2"],
      after((R) => (R.tour = kept ??= R.tour)),
    );
    expect(two.found.some((x) => x.invariant === "HELI-17:AIDS")).toBe(true);
    const lit = await alongIn(
      AIDS,
      ["fly", "air*2"],
      after((R) => (R.flight.afcs.fall = "glide")),
    );
    expect(lit.found.some((x) => x.why.startsWith("down by itself"))).toBe(true);
  });
  test("HELI-16: the EC130, one engine, its rotor the other way, in every order; the two in turn", async () => {
    machine = "ec130";
    const only: ExploreAction<World>[] = [
      ...ACTIONS.filter((a) => !["idle1", "dry", "hoist-in", "tars:off", "bh:gtc", "fail:computers", "drop"].includes(a.id)),
      A("other", (w) => {
        const was = w.api.state();
        w.kind = w.kind === "ec130" ? "h145" : "ec130";
        const out = w.api.fly(w.kind);
        // (HELI-16:PLACE)
        const now = w.api.state();
        if (was && !was.lost && !out && now && (now.onGround !== was.onGround || Math.abs(now.h - was.h) > 3))
          throw new Error(
            `HELI-16:PLACE: ${was.onGround ? "on the ground" : "in the air"} at ${was.h.toFixed(0)} m, then ${now.h.toFixed(0)} m`,
          );
        return out;
      }),
      A("idle1", (w) => w.tars({ action: "switch", id: "engine1", at: 1 })),
      A("brake", (w) => w.api.switch("rotorBrake")),
      A("crank", (w) => w.tars({ action: "switch", id: "crank" })),
      A("task:mountain", (w) => w.api.task("mountain")),
    ];
    try {
      const r = await exploreAsync(spec(Math.max(3, DEPTH - 1), undefined, only));
      console.log(`  heli, the EC130: ${r.states} states, ${r.transitions} transitions, ${(r.ms / 1000).toFixed(1)} s`);
      expect(r.thrown).toEqual([]);
      expect(r.counterexamples).toEqual([]);
      expect(r.states).toBeGreaterThan(60);
      for (const p of [
        // (up, ahead, its engine out: down on its rotor; set down again)
        ["fly", "takeoff*20", "ahead-right*20", "let-go*6", "engine1*20", "relaunch*4", "land"],
        ["fly", "engine1*120", "brake*40", "crank*20", "engine1*60", "lever-up*6", "let-go*6"],
        ["fly", "air", "tars:ap*40", "bh:go*200"],
        ["fly", "takeoff*20", "hook", "hoist", "task:mountain", "other*4", "engine2*4", "other*4", "relaunch*2"],
        ["fly", "air", "other*2", "jet*2", "fly*4", "release*4"],
      ])
        expect((await alongIn(only, p)).found).toEqual([]);
      const back = await alongIn(only, ["fly", "bh:go*220"]);
      expect(back.w.api.state()).toMatchObject({ onGround: true, lost: null, machine: "ec130" });
      // (its grip turned to idle in flight: down by itself, whole — nothing did it before 29 Dec 2026: an idling engine counted as one that
      //  carries it, the witness)
      const grip = await alongIn(only, ["fly", "air*4", "idle1*160"]);
      expect(grip.found).toEqual([]);
      expect(grip.w.api.state()).toMatchObject({ machine: "ec130", onGround: true, lost: null });
      const before = await alongIn(only, ["fly", "air*4", "idle1*4"], (w) => {
        const fly = w.run.fly;
        w.run.fly = (...a) => {
          const R = F(w);
          if (R)
            Object.defineProperty(R, "sensed", {
              value: () => ({ ...HeliFlight.prototype.sensed.call(R), power: true }),
              configurable: true,
            });
          return fly(...a);
        };
      });
      expect(before.found.some((x) => x.why.startsWith("no engine carries it"))).toBe(true);
      // (the witness: a second engine lit where there is none)
      const wrong = await alongIn(only, ["fly", "air*2"], (w) => {
        const fly = w.run.fly;
        w.run.fly = (...a) => {
          const out = fly(...a);
          if (F(w)) w.run.c.heliRun!.flight.state.engines[1] = true;
          return out;
        };
      });
      expect(wrong.found.some((x) => x.invariant === "HELI-16:ONE")).toBe(true);
      // (the witness: the one left set down first, as until 27 Dec 2026)
      const fall = alongIn(only, ["fly", "air", "other"], (w) => {
        const start = w.run.c.heliStart.bind(w.run.c);
        w.run.c.heliStart = () => (w.run.c.heliLeave(), start());
      });
      expect(await fall.then(() => "", String)).toContain("HELI-16:PLACE");
    } finally {
      machine = "h145";
    }
  });
  test("HELI-11: its systems along deep paths: dark, dry, its line cut, set down again whole", async () => {
    for (const p of [
      ["fly", "air*2", "dark*8", "lever-up*2", "let-go*2", "relaunch*3"],
      ["fly", "takeoff*20", "dry*8", "idle1*4", "fire2*8", "relaunch*2", "takeoff*10"],
      ["fly", "bh:go*30", "fire2*6", "idle1*6", "engine1*2", "engine1*4", "land*60"],
      ["fly", "idle1*4", "dark*2", "jet*2", "dark", "fire2", "fly*2", "relaunch*2"],
    ])
      expect((await along(p)).found).toEqual([]);
  });
  test("HELI-6: shut down, an engine gives no torque; both, the rotor slows with the lever up", async () => {
    const one = await along(["fly", "air", "engine1*12"]);
    expect(one.w.api.state()!.torque[0]).toBeLessThan(1e-3);
    expect(one.w.api.state()!.torque[1]).toBeGreaterThan(0.2);
    const none = await along(["fly", "air", "engine1", "engine2*2", "release", "lever-up*3"]);
    expect(none.w.api.state()!.nr).toBeLessThan(0.9);
  });
  test("HELI-7: the keys, __bh and TARS say the same and do the same", async () => {
    const modes = new Set<string>();
    for (const f of [
      (w: World) => w.run.c.heliMode("att"),
      (w: World) => w.api.mode("att"),
      (w: World) => w.tars({ action: "mode", mode: "att" }),
    ]) {
      const { w } = await along(["fly"]);
      modes.add(`${await f(w)}·${w.api.state()!.mode}`);
    }
    expect(modes.size).toBe(1);
    const doors = new Set<string>();
    for (const f of [
      (w: World) => w.run.c.heliSystem("doors"),
      (w: World) => w.api.doors(true),
      (w: World) => w.tars({ action: "doors", on: true }),
    ]) {
      const { w } = await along(["fly"]);
      const said = await f(w);
      w.run.fly(2.5);
      doors.add(`${said}·${w.api.state()!.doors}`);
    }
    expect(doors.size).toBe(1);
    const { w } = await along(["fly"]);
    expect(await w.tars({ action: "state" })).toEqual(w.api.state());
    expect(w.api.doors(false)).toBe(t("Sliding doors closing"));
    expect(w.api.engine(3 as never)).toContain("3");
    expect(w.api.mode("nothing" as never)).toContain("nothing");
    expect(w.api.engine(1, true)).toContain("1");
    expect(w.api.state()!.engines).toEqual([true, true]);
    expect(w.api.modes().map((m) => m.id)).toEqual([...AFCS_MODES]);
    expect(await w.tars({ action: "air", lat: 1 })).toEqual({ error: "lat, lon, h needed" });
    expect(w.api.air({ lat: 34.9, lon: -117.8, h: 16_000 })).toBe(t("The helicopter cannot fly so: too high, or too fast"));
  });
  test("fast, its sliding doors stay shut; its damage off, a crash sets it upright, said, nothing lost", async () => {
    const { w } = await along(["fly", "air"]);
    expect(w.api.doors(true)).toBe(t("The sliding doors: under 110 km/h only"));
    expect(w.run.c.heliRun!.asked[2]).toBe(0);
    for (const damage of [true, false]) {
      const x = (await along(["fly", "drop"])).w;
      Object.defineProperty(x.run.c, "damageOn", { get: () => damage, configurable: true });
      x.run.c.heliRun!.flight.state.v[2] = -20;
      x.run.fly(3);
      expect(x.lost.length).toBe(damage ? 1 : 0);
      expect(x.run.c.heliRun!.flight.lost === null).toBe(!damage);
      if (!damage) expect(x.api.state()!.onGround).toBe(true);
    }
  });
});

test("a HOTAS: its stick banks it, its lever's middle holds the height, up it climbs; in the other ways the lever is the blades' pitch", async () => {
  const { w } = await along(["fly"]);
  const axes = { pitch: 0, roll: 0, yaw: 0, throttle: 0.5 };
  Object.defineProperty(w.run.c.padControls, "last", { get: () => ({ commands: { axes, held: new Set() } }), configurable: true });
  w.run.fly(2);
  expect(w.api.state()!.onGround).toBe(true);
  axes.throttle = 1;
  w.run.fly(4);
  axes.throttle = 0.55;
  w.run.fly(7);
  const h = w.api.state()!.agl;
  // (off the ground gently — heli/afcs.ts height —: some nine metres in four seconds)
  expect(h).toBeGreaterThan(7);
  expect(w.api.state()!.holds.height).toBe(true);
  axes.roll = 0.5;
  w.run.fly(3);
  expect(w.api.state()!.right).toBeGreaterThan(2);
  axes.roll = 0;
  axes.throttle = 0;
  w.run.fly(12);
  expect(w.api.state()!.agl).toBeLessThan(h / 2);
  // (« att »: the lever where the blades are, taken over as it passes there)
  await w.tars({ action: "air", lat: EDWARDS.lat, lon: EDWARDS.lon, h: 1000, speed: 40 });
  w.api.mode("att");
  const was = w.run.c.pilot.throttle;
  axes.throttle = was + 0.01;
  w.run.fly(0.1);
  axes.throttle = was + 0.2;
  w.run.fly(1);
  expect(w.api.state()!.blades.collective).toBeCloseTo(was + 0.2, 2);
});

describe("the explorer's witnesses (rule 3)", () => {
  const seen = async (path: string[], broken: Broken) => new Set((await along(path, broken)).found.map((x) => x.invariant));
  test("each defect injected is seen", async () => {
    // (⌫ that forgets the hover)
    expect(await seen(["fly", "release"], (w) => (w.run.c.releaseFlight = () => []))).toContain("HELI-3:BACKSPACE");
    // (left in the air as it was)
    expect(await seen(["fly", "air", "jet*2"], (w) => (w.run.c.heliLeave = noop))).toContain("HELI-4:ISOLATION");
    // (an answer to a craft not flown)
    expect(await seen(["fly", "jet", "doors"], (w) => (w.run.c.heliSystem = () => "done"))).toContain("HELI-4:ISOLATION");
    // (a mode that jumps two)
    const twice: Broken = (w) => {
      const real = w.run.c.heliSystem.bind(w.run.c);
      w.run.c.heliSystem = (x) => (real(x), real(x));
    };
    expect(await seen(["fly", "key:mode"], twice)).toContain("HELI-5:MODES");
    // (sent from elsewhere)
    const off: Broken = (w) => {
      const real = w.run.c.netOwnState.bind(w.run.c);
      w.run.c.netOwnState = () => {
        const o = real();
        return o && { ...o, p: [o.p[0] + 5, o.p[1], o.p[2]] as never };
      };
    };
    expect(await seen(["fly"], off)).toContain("HELI-8:NET");
    // (the hand not heard; ⌫ that keeps the flight to a place; an autopilot that holds on the ground)
    const deaf: Broken = (w) => {
      const real = w.run.c.pilotInput.bind(w.run.c);
      w.run.c.pilotInput = (p) => ({ ...real(p), pitch: 0, roll: 0 });
    };
    expect(await seen(["fly", "air", "tars:ap", "ahead-right"], deaf)).toContain("HELI-10:HAND");
    const keeps: Broken = (w) => (w.run.c.heliApOff = () => true);
    expect(await seen(["fly", "takeoff*4", "release"], keeps)).toContain("HELI-3:BACKSPACE");
    const early: Broken = (w) =>
      (w.run.c.heliAp = () => ((F(w)!.afcs.up = { hdg: 200 / 57.29577951308232, ias: 45, alt: 9, vs: -5, crht: null }), ""));
    expect(await seen(["fly", "tars:ap"], early)).toContain("HELI-9:AP");
    // (switches that do nothing; tanks that fill by themselves)
    expect(await seen(["fly", "air", "idle1"], (w) => (w.run.c.heliSwitch = () => ""))).toContain("HELI-11:SYSTEMS");
    const more: Broken = (w) => {
      const real = w.run.c.heliStep.bind(w.run.c);
      w.run.c.heliStep = (dt, pad) => {
        real(dt, pad);
        if (w.run.c.heliRun) w.run.c.heliRun.sys.supply = [47, 400];
      };
    };
    expect(await seen(["fly"], more)).toContain("HELI-11:SYSTEMS");
    // (an exercise kept as the helicopter is left; begun again at the step it was; its weight kept)
    const kept: Broken = (w) => (w.run.c.heliTaskStop = () => "done");
    expect((await alongIn(TASKS, ["fly", "task:hover", "jet"], kept)).found.map((x) => x.invariant)).toContain("HELI-15:TASKS");
    const again: Broken = (w) => {
      const real = w.run.c.heliTaskStart.bind(w.run.c);
      w.run.c.heliTaskStart = (id) => {
        const said = real(id);
        if (w.run.c.heliTask) w.run.c.heliTask.run.step = 1;
        return said;
      };
    };
    expect((await alongIn(TASKS, ["fly", "task:hover"], again)).found.map((x) => x.invariant)).toContain("HELI-15:TASKS");
    // (set down again without its engines)
    const dead: Broken = (w) => {
      const real = w.run.c.heliSet.bind(w.run.c);
      w.run.c.heliSet = (p) => {
        real(p);
        w.run.c.heliRun!.flight.state.engines = [false, true];
      };
    };
    expect(await seen(["fly", "relaunch"], dead)).toContain("HELI-2:GROUND");
  });
  test("a quiet flight breaks nothing", async () => {
    expect((await along(["fly*20"])).found).toEqual([]);
  });
});
