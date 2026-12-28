// The explorer's worlds for the aircraft (docs/PLAN-VERIFICATION-REELLE.md, lots V1 and V4): the game's own controller, and the
// real actions the pilot's keys, the wheels, __bh and TARS call.
//
// V1 had one world (an F-35 at 3 000 m over Edwards). V4's mutation bench (scripts/mutate.ts) showed what it could not see: the
// deck, the catapult, the short take-off and the runway's run were never engaged there (their arbiter call could be taken away
// unnoticed), the radar had no track (the intercept never engaged) and the C's wires and the B's deck are each one version's. So
// the explorer now walks each of these worlds, and each world says the orders that MUST engage in it (`live`): a guard turned
// too strict is caught as surely as one turned too lax.
import { readFileSync } from "node:fs";
import { roomPace } from "../../src/clock";
import { putDeck, setDeckGetter } from "../../src/controller/carriers";
import { gcasForget } from "../../src/controller/gcas";
import type { GuidanceId } from "../../src/controller/guidance";
import type { CameraController } from "../../src/controls";
import { applyF35Variant } from "../../src/f35/variant";
import { fleet } from "../../src/fleet";
import { CARRIER, readDeck } from "../../src/game/carrier";
import { STO_LANE } from "../../src/game/deckland";
import { ourGroundPose } from "../../src/game/place";
import { add, scale } from "../../src/math/vec3";
import { setPlatforms } from "../../src/system/our-surface";
import type { Plane, TrafficFeed } from "../../src/traffic/feed";
import { C_MPS, M_METRES, M_SECONDS } from "../../src/units";
import { flight, resetFlights, type Run } from "../helpers/flight";
import type { ExploreAction } from "./explorer";

export const EDWARDS = { lat: 34.905, lon: -117.884 };
/** Over the Atlantic, west of Portugal (as tests/helpers/envelope.ts cruise): the carrier's sea. */
const SEA = { lat: 40, lon: -35 };
const D = Math.PI / 180;

/** The Ford's deck map (the page fetches it; here read from the assets once): deckLand flies only on a deck it knows. Since V4 —
 *  before, the explorer's « deck » was always refused (« the deck's map still loading ») and never reached the arbiter. */
// (read synchronously, once, when a world needs it — never a top-level await: under `bun test --parallel`, the CI's, a module
//  awaiting at its top left its exports uninitialised for its importers — WORLDS « before initialization », 12 to 19 tests
//  failed on every main push from 840a03ab3 to e97d030b9, 8 Dec 2026)
let fordDeck: ReturnType<typeof readDeck> | null = null;
const FORD_DECK = () =>
  (fordDeck ??= readDeck(new Uint8Array(readFileSync(`${import.meta.dir}/../../assets/carriers/ford.deck.bin`)).buffer));

/**
 * (V11 lot 5) Edwards' airfields and approaches as the game has them — the repository's tiles (assets/runways, assets/approaches),
 * served by a fetch stood in for the load alone. Without them the ILS built its runway from the game's own sites; with them — left
 * in the modules' caches by a file before (a320-published-arrival loads California's) — it flew Edwards' published approach: the
 * same END_RUNS ended at 508 s instead of 841, the full suite's order changed what the explorer walked. Loaded here, always.
 */
export async function loadEdwardsData() {
  const { fieldsNearAsync, runwaysRetry } = await import("../../src/world/runways");
  const { approachesRetry, loadApproachTile } = await import("../../src/world/approaches");
  const real = globalThis.fetch;
  globalThis.fetch = (async (u: string | URL | Request) => {
    const url = String(u instanceof Request ? u.url : u);
    const m = /(runways|approaches)\/v1\/(.+\.json)$/.exec(url);
    if (!m) return new Response("", { status: 404 });
    const f = Bun.file(`${import.meta.dir}/../../assets/${m[1]}/v1/${m[2]}`);
    return (await f.exists()) ? new Response(f) : new Response("", { status: 404 });
  }) as typeof fetch;
  try {
    runwaysRetry();
    approachesRetry();
    const near = await fieldsNearAsync(EDWARDS.lat, EDWARDS.lon, 150_000);
    await loadApproachTile(EDWARDS.lat, EDWARDS.lon);
    return near.length;
  } finally {
    globalThis.fetch = real;
  }
}

/** (V11 lot 5) The Ford's deck map gone — as the page's before its fetch answers (« the deck's map still loading ») — and put back. */
export const fordDeckGone = () => putDeck("ford", undefined as never);
export const fordDeckBack = () => putDeck("ford", FORD_DECK());

/** An F-35B standing on Edwards' ground, in plane mode — the game's for an aircraft (controller/fleet.ts; F forces it): the test
 *  helper's default, a rocket's, is a state the game never reaches — V11 found the automatic take-off never rotating in it, to
 *  226 m/s on the ground. */
function onEdwards(v: "B" | "C" = "B"): Run {
  cleanFleet();
  applyF35Variant(v);
  const g = ourGroundPose("earth", EDWARDS.lat, EDWARDS.lon, 0);
  const run = flight({ ...g, landed: g.landed }, false, "f35");
  run.c.onJetStart = () => {};
  run.c.s.flightMode = "plane";
  run.c.s.wind = 0;
  edwardsField(run.c);
  run.fly(1);
  return run;
}

/** Edwards selected for the approach (the wheel's « Airfield », approachSelect): with the real tiles (loadEdwardsData) the nearest
 *  ahead is Victorville, 876 m — over the worlds' ground at Edwards' 702 m, the F-35 fell 170 m at its flare, the gear broken, and the
 *  A320 never found its runway (V11 lot 5). */
function edwardsField(c: CameraController) {
  c.approachSelect({ field: "KEDW" });
}

/** An F-35 (version `v`) `h` m over `at`, on the ground pose's heading at `speed` m/s, gear up, flown 1 s. (ourGroundPose's
 *  last argument is a time, not a heading: V1's world passed 90 there, its « east » was the pose 90 s later.) */
function airborne(at: { lat: number; lon: number }, h: number, speed: number, v: "B" | "C"): Run {
  cleanFleet();
  applyF35Variant(v);
  const g = ourGroundPose("earth", at.lat, at.lon, 0);
  const X = add(g.X, scale(g.up, h / M_METRES));
  const run = flight({ ...g, X, vel: add(g.vel, scale(g.fwd, speed / C_MPS)), landed: undefined }, false, "f35");
  const { c } = run;
  c.s.flightMode = "plane";
  c.s.wind = 0;
  c.pilot.throttle = 0.7;
  c.pilot.engineNow = 0.7;
  c.gearDown = false;
  c.gearExt = 0;
  c.gearInit = true;
  // (the page's hook puts a craft chosen where it is not on a runway — main.ts lineUp —; here it stays where it is)
  c.onJetStart = () => {};
  if (at === EDWARDS) edwardsField(c);
  run.fly(1);
  // (the deck's map: put from the assets — the page's fetch never answers here)
  setDeckGetter(() => new Promise(() => {}));
  putDeck("ford", FORD_DECK());
  return run;
}

/** The Ford `ahead` m on our track, steaming 40° off it (tests/trap.test.ts): its wires, its deck, its catapults. */
function fordAhead(c: CameraController, ahead: number) {
  const g = c.geoNow()!;
  c.carrierSpawn("ford", {
    lat: g.lat + (ahead * Math.cos(g.track)) / 111_195,
    lon: g.lon + (ahead * Math.sin(g.track)) / (111_195 * Math.cos(g.lat * D)),
    heading: g.track / D + 40,
    speed: CARRIER.ford.speed,
  });
  c.carrierStep();
}

/** A neutral airliner 6 km on our nose, flying with us, on the radar — what the intercept locks (V4: before it, none). */
function radarTarget(run: Run) {
  const { c } = run;
  // (placed in the radar's own frame — east, north, up about us — on our nose)
  c.radarSources.set("vfy", (fix) => {
    const { fwd, right, v } = fix.own;
    const r = [0, 1, 2].map((k) => 6000 * fwd[k]! + 800 * right[k]!) as [number, number, number];
    return [{ id: "vfy:1", r, v: [...v] as [number, number, number], rcs: 60, kind: "air", iff: "neutral", name: "VFY001", squawk: true }];
  });
  // (swept at once, as a fight's briefed targets — combat.ts)
  c.radarSweep = true;
  run.fly(1);
}

/** A real flight's airliner (an ADS-B report, as tests/traffic-sky.test.ts feeds it) 8 km on our track at our height, the clock
 *  stopped at its report: what the formation on the lock flies (V4: before it, trafficForm was never reached). */
function trafficAhead(run: Run) {
  const { c } = run;
  const g = c.geoNow()!;
  const t0 = 1_800_000_000;
  const p: Plane = {
    id: "vfy0a1",
    cs: "VFY321",
    reg: "F-VRFY",
    type: "A320",
    cat: "A3",
    lat: g.lat + (8000 * Math.cos(g.track)) / 111_195,
    lon: g.lon + (8000 * Math.sin(g.track)) / (111_195 * Math.cos(g.lat * D)),
    alt: g.alt,
    gs: 150,
    trk: g.track / D,
    hdg: null,
    vs: 0,
    roll: null,
    gnd: false,
    t: t0,
    src: "adsb.lol",
  };
  const planes = new Map([[p.id, { p, prev: null, hist: [p], heard: t0 }]]);
  c.traffic = { planes, ships: new Map(), status: "live", credit: {}, attribution: [] } as unknown as TrafficFeed;
  c.trafficClock = () => t0;
  c.s.trafficDelay = 0;
  c.radarSweep = true;
  run.fly(1);
}

export interface FlightWorld {
  id: string;
  text: string;
  setup(): Run;
  /** the orders that must engage from the world's start (a path of actions, the owner — or the hold, flight-state.ts holdsOn — its
   *  last one engages) */
  live: { path: string[]; owner: GuidanceId | string }[];
}

export const WORLDS: readonly FlightWorld[] = [
  {
    id: "air-B",
    text: "an F-35B at 3 000 m over Edwards (a runway for the ILS), the Ford ahead, an airliner on the radar",
    setup: () => {
      const run = airborne(EDWARDS, 3000, 200, "B");
      fordAhead(run.c, 20_000);
      radarTarget(run);
      trafficAhead(run);
      return run;
    },
    live: [
      { path: ["tform"], owner: "form" },
      { path: ["navto"], owner: "nav" },
      { path: ["ils"], owner: "ils" },
      { path: ["icpt"], owner: "icpt" },
      { path: ["aero"], owner: "aero" },
      { path: ["orbit"], owner: "orbit" },
      { path: ["hold"], owner: "hold" },
      { path: ["break"], owner: "break" },
      { path: ["recover"], owner: "recover" },
      { path: ["tanker"], owner: "aar" },
      // (the A320's approach: the same ILS order, its FMGC's APPR)
      { path: ["switch:a320", "ils"], owner: "ils" },
    ],
  },
  {
    id: "air-A320",
    text: "the A320 at 3 000 m over Edwards, flown 6 s (its AP1 engages 5 s after the lift-off): its FMGC — AP1, NAV, the APPR",
    setup: () => {
      const run = airborne(EDWARDS, 3000, 200, "B");
      run.c.switchVessel("a320");
      run.c.pilot.throttle = 0.6;
      run.fly(6);
      return run;
    },
    live: [
      { path: ["ap"], owner: "a320:ap" },
      // (a direct-to from no plan: NAV armed, engaged at the next step — V6: it armed nothing, the A320 held its heading)
      { path: ["navto"], owner: "a320:nav" },
      { path: ["ils"], owner: "ils" },
    ],
  },
  {
    id: "war-B",
    text: "an F-35B at 3 000 m over Edwards in a mission (its fight's world): the war autopilot",
    setup: () => {
      const run = airborne(EDWARDS, 3000, 200, "B");
      const { c } = run;
      const g = c.geoNow()!;
      // (a mission of one objective a degree north — not reached while explored: the mission and its fight stay on)
      c.missionStart({
        v: 1,
        id: "vfy",
        title: "VFY",
        brief: "",
        start: { lat: g.lat, lon: g.lon, alt: 3000, hdg: g.track / D, speed: 200 },
        units: [],
        objectives: [{ id: "o1", text: "north", kind: "reach", at: { lat: g.lat + 1, lon: g.lon, radius: 500 } }],
      });
      run.fly(1);
      return run;
    },
    live: [{ path: ["war"], owner: "warAuto" }],
  },
  {
    id: "war-land-B",
    text: "an F-35B at 3 000 m over Edwards in a mission whose objective is to land: the war autopilot's own landing (V7)",
    setup: () => {
      const run = airborne(EDWARDS, 3000, 200, "B");
      const { c } = run;
      const g = c.geoNow()!;
      // (the war autopilot, given this objective, engages the ILS and keeps flying the mission — the composition WAR_LANDING of
      //  controller/guidance.ts: before V7 no world reached it, its guard survived the mutation bench)
      c.missionStart({
        v: 1,
        id: "vfy-land",
        title: "VFY land",
        brief: "",
        start: { lat: g.lat, lon: g.lon, alt: 3000, hdg: g.track / D, speed: 200 },
        units: [],
        objectives: [{ id: "o1", text: "land", kind: "land" }],
      });
      run.fly(1);
      return run;
    },
    live: [
      { path: ["war"], owner: "warAuto" },
      { path: ["war"], owner: "ils" },
    ],
  },
  {
    id: "carrier-C",
    text: "an F-35C at 300 m over the sea, the Ford 9 km ahead: its wires, its catapults",
    setup: () => {
      const run = airborne(SEA, 300, 140, "C");
      fordAhead(run.c, 9000);
      run.fly(1);
      return run;
    },
    live: [
      { path: ["trap"], owner: "trap" },
      { path: ["cat"], owner: "cat" },
    ],
  },
  {
    id: "carrier-B",
    text: "an F-35B at 300 m over the sea with 1.8 t of fuel (light enough to hover), the Ford 9 km ahead: its deck",
    setup: () => {
      const run = airborne(SEA, 300, 140, "B");
      fordAhead(run.c, 9000);
      fleet.fuel.f35 = 1800;
      run.fly(1);
      return run;
    },
    live: [{ path: ["deck"], owner: "deck" }],
  },
  {
    id: "deck-B",
    text: "an F-35B set down on the Ford's take-off lane, 1.8 t of fuel",
    setup: () => {
      const run = airborne(SEA, 300, 140, "B");
      const { c } = run;
      const g = c.geoNow()!;
      c.carrierSpawn("ford", { lat: g.lat, lon: g.lon, heading: 30, speed: CARRIER.ford.speed });
      c.carrierStep();
      const [x, z] = STO_LANE.ford;
      c.carrierLand("ford", { x, z });
      fleet.fuel.f35 = 1800;
      run.fly(1);
      return run;
    },
    live: [{ path: ["sto"], owner: "sto" }],
  },
  {
    id: "runway-B",
    text: "an F-35B standing on Edwards' ground",
    setup: onEdwards,
    live: [
      { path: ["rwy"], owner: "rwy" },
      // (the A320's own easy take-off, on the same ground)
      { path: ["switch:a320", "a320to"], owner: "a320To" },
    ],
  },
  {
    id: "climb-B",
    text: "an F-35B on its automatic take-off from Edwards, just off the ground: the run still flying, the air orders now its own (V11)",
    // (set in the state the real take-off reaches a second after its lift-off — realClimb, measured: its climb phase 11.5 s into
    //  the run, ~5 m up at ~82 m/s, gear down, full power and reheat — rather than rolled each time: the explorer rebuilds its
    //  world for each of its ~440 steps, and the roll made it 175 s; flight-explore.test.ts holds the two states together)
    setup: () => {
      const run = airborne(EDWARDS, 6, 82, "B");
      const { c } = run;
      const g = c.geoNow()!;
      c.gearDown = true;
      c.gearExt = 1;
      c.pilot.throttle = 1;
      c.pilot.engineNow = 1;
      if (!c.jetModes.ab) c.jetToggle("ab");
      c.rwyRun = { phase: "climb", t: 11.5, off: 10.4, hdg: g.track, field: g.alt - 6 };
      radarTarget(run);
      return run;
    },
    // (V11: before the arbiter's « in the air », these were taken on the roll itself — now only once the jet flies)
    live: [
      { path: ["tanker"], owner: "aar" },
      { path: ["aero"], owner: "aero" },
      { path: ["orbit"], owner: "orbit" },
      { path: ["hold"], owner: "hold" },
      { path: ["break"], owner: "break" },
      { path: ["recover"], owner: "recover" },
    ],
  },
];

/** The real automatic take-off from Edwards, flown from the ground to a second after its lift-off (what climb-B stands for). */
export function realClimb(): Run {
  const run = onEdwards();
  run.c.runwayTakeoff();
  // (standing, the jet is `landed`, not `rolling`: the run's own phase says when the wheels left the ground — 60 s at most)
  for (let t = 0; t < 60 && run.c.rwyRun?.phase !== "climb"; t += 0.5) run.fly(0.5);
  run.fly(1);
  return run;
}

/** A jet standing on Edwards as the test helper builds it by default — a rocket's flight law, never the game's for an aircraft:
 *  the start functions' own « in the air » checks are blind there (FLT-8's witnesses). */
export function onEdwardsRocket(): Run {
  cleanFleet();
  applyF35Variant("B");
  const g = ourGroundPose("earth", EDWARDS.lat, EDWARDS.lon, 0);
  const run = flight({ ...g, landed: g.landed }, false, "f35");
  run.c.onJetStart = () => {};
  run.fly(1);
  return run;
}

/** The first world (V1's): the witnesses and the runtime monitor's tests fly it. */
export const f35World = (): Run => WORLDS[0]!.setup();

/** The globals a world must not inherit (V11: by the order `bun test tests/verify/` ran the files in, flight-explore's jets flew
 *  differently): the F-35's fuel and its stores' mass (combat.ts sets `payload` — left by combat-explore), and the room's pace
 *  (clock.ts `roomPace` — a room's session gives it back at its next frame out of the room; the room explorers close theirs
 *  without one, and the next files' time ran at the room's pace: the take-off lifted at 7.6 s instead of 10.4). */
function cleanFleet() {
  delete (fleet.fuel as Record<string, number>).f35;
  delete (fleet.payload as Record<string, number>).f35;
  roomPace.cap = Infinity;
  roomPace.ease = 1;
  roomPace.note = "";
}

/** A mission with the Ford, `ahead` m on our track (steaming 40° off it; `ahead` 0: under us, on `heading`) — its objective to land
 *  aboard (`land`: the war autopilot's own landing — the carrier's recovery, ils.ts) or a zone a degree north (not reached while
 *  probed: set on the catapult or the deck, the jet has « landed aboard », a landing objective won at once, the mission over)
 *  (V11 lot 5). The deck's map put from the assets, as `airborne` does. */
function missionFord(run: Run, ahead: number, land: boolean, heading?: number) {
  const { c } = run;
  const g = c.geoNow()!;
  setDeckGetter(() => new Promise(() => {}));
  putDeck("ford", FORD_DECK());
  c.missionStart({
    v: 1,
    id: "vfy-cv",
    title: "VFY CV",
    brief: "",
    start: { lat: g.lat, lon: g.lon, alt: Math.max(g.alt, 0), hdg: g.track / D, speed: 140 },
    units: [
      {
        id: "ford",
        kind: "carrier",
        carrier: "ford",
        at: {
          lat: g.lat + (ahead * Math.cos(g.track)) / 111_195,
          lon: g.lon + (ahead * Math.sin(g.track)) / (111_195 * Math.cos(g.lat * D)),
        },
        hdg: heading ?? g.track / D + 40,
      },
    ],
    objectives: land
      ? [{ id: "home", kind: "land", carrier: "ford", text: "home" }]
      : [{ id: "north", kind: "reach", text: "north", at: { lat: g.lat + 1, lon: g.lon, radius: 500 } }],
  });
  c.carrierStep();
}

/** The coast's sky: the mission's Ford 9 km ahead (`land`: its objective to land aboard), an airliner on the radar, flown 1 s. */
function coast(run: Run, fuel?: number, land = false): Run {
  missionFord(run, 9000, land);
  radarTarget(run);
  if (fuel !== undefined) fleet.fuel.f35 = fuel;
  run.fly(1);
  return run;
}

/**
 * (V11 lot 5) Worlds only probed — each action tried from a state reached in them (flight-explore.test.ts PROBES) —, not explored
 * to depth 2 (each world there is ~440 steps): the Ford 9 km off Edwards (a field for the ILS and a deck for the carrier's orders in
 * the same sky — the explorer's worlds have one or the other), a mission (the war autopilot's; at sea, its objective to land aboard:
 * its own landing), an airliner on the radar. The coverage found the orders between the ILS, the carrier and the war autopilot
 * never tried, for want of such a sky. The B carries 1 t of fuel: with the mission's air-to-air stores, 1.8 t was 585 kg too heavy
 * to hover over the deck — its deck landing refused.
 */
export const PROBE_WORLDS: readonly FlightWorld[] = [
  {
    id: "coast-C",
    text: "an F-35C at 300 m over Edwards, the mission's Ford 9 km ahead (its objective: land aboard), an airliner on the radar",
    setup: () => coast(airborne(EDWARDS, 300, 140, "C")),
    live: [],
  },
  {
    id: "coast-B",
    text: "an F-35B at 300 m over Edwards with 1 t of fuel, the mission's Ford 9 km ahead, an airliner on the radar",
    setup: () => coast(airborne(EDWARDS, 300, 140, "B"), 1000),
    live: [],
  },
  {
    id: "coast-deck-B",
    text: "an F-35B on the take-off lane of the mission's Ford, off Edwards, 1.8 t of fuel, an airliner on the radar",
    setup: () => {
      const run = airborne(EDWARDS, 300, 140, "B");
      missionFord(run, 0, false, 30);
      const [x, z] = STO_LANE.ford;
      run.c.carrierLand("ford", { x, z });
      radarTarget(run);
      fleet.fuel.f35 = 1800;
      run.fly(1);
      return run;
    },
    live: [],
  },
  {
    id: "coast-ground-C",
    text: "an F-35C standing on Edwards' ground, the mission's Ford 9 km ahead, an airliner on the radar",
    setup: () => coast(onEdwards("C")),
    live: [],
  },
  {
    id: "coast-ground-B",
    text: "an F-35B standing on Edwards' ground with 1 t of fuel, the mission's Ford 9 km ahead",
    setup: () => coast(onEdwards("B"), 1000),
    live: [],
  },
  {
    id: "sea-war-C",
    text: "an F-35C at 300 m over the sea, the mission's Ford 9 km ahead — its objective to land aboard —, an airliner on the radar",
    setup: () => coast(airborne(SEA, 300, 140, "C"), undefined, true),
    live: [],
  },
  {
    id: "sea-A320",
    text: "the A320 at 3 000 m over the sea, flown 6 s (no field for its ILS within 150 km)",
    setup: () => {
      const run = airborne(SEA, 3000, 200, "B");
      run.c.switchVessel("a320");
      run.c.pilot.throttle = 0.6;
      run.fly(6);
      return run;
    },
    live: [],
  },
  {
    id: "sea-war-B",
    text: "an F-35B at 300 m over the sea with 1 t of fuel, the mission's Ford 9 km ahead — its objective to land aboard",
    setup: () => coast(airborne(SEA, 300, 140, "B"), 1000, true),
    live: [],
  },
];

export function teardownWorld(run: Run) {
  if (run.c.mission) run.c.missionAbort();
  run.c.carrierClear?.();
  setPlatforms("earth", []);
  cleanFleet();
  applyF35Variant("B");
  resetFlights();
  gcasForget();
}

const here = (c: CameraController) => {
  const g = c.geoNow()!;
  return { lat: g.lat, lon: g.lon };
};

/**
 * A room's formation on another player (ui/netsession.ts formation — the room panel's, TARS's `room` tool): the real
 * NetSession over a room of two — us and « Bob », a remote track flying our path 300 m ahead (V8, 8 Dec 2026: the guidance
 * domain's two survivors were its arbiter calls, no test flew it). The module needs a page to load (its audio engine is
 * made on import): a document stood in for the import alone, taken back at once (docs/E2E.md, test-state leaks).
 */
type NetSessionT = import("../../src/ui/netsession").NetSession;
const rooms = new WeakMap<Run, NetSessionT>();
function roomOf(run: Run): NetSessionT | null {
  const have = rooms.get(run);
  if (have) return have;
  const c = run.c;
  const own = c.netOwn();
  if (!own) return null;
  const G = globalThis as unknown as Record<string, unknown>;
  const stood = ["document", "addEventListener"].filter((k) => !(k in G));
  G.document ??= { hidden: false, addEventListener: () => {} };
  G.addEventListener ??= () => {};
  let NetSession: typeof import("../../src/ui/netsession").NetSession;
  let axesQuat: typeof import("../../src/controller/netcraft").axesQuat;
  try {
    ({ NetSession } = require("../../src/ui/netsession"));
    ({ axesQuat } = require("../../src/controller/netcraft"));
  } finally {
    for (const k of stood) delete G[k];
  }
  // (in seconds, as main.ts gives it — in M until 28 Dec 2026: Bob, his speed told, stood all but still where he began)
  const sceneTime = () => c.nowTime() * M_SECONDS;
  const t0 = sceneTime();
  const q = axesQuat(own.fwd, own.up, own.right);
  const fwd = own.v.map((x) => x / (Math.hypot(...own.v) || 1));
  const bob = (t: number) => ({
    slot: 2,
    t,
    frame: 0,
    body: 0,
    kind: 3,
    flags: 0,
    p: own.p.map((x, k) => x + fwd[k]! * 300 + own.v[k]! * (t - t0)),
    v: own.v,
    q,
    w: [0, 0, 0],
    vis: {},
    ahead: 0,
    ghost: false,
  });
  const net = {
    room: {
      code: "VFY",
      slot: 1,
      members: [
        { slot: 1, name: "me", colour: "#ffffff" },
        { slot: 2, name: "Bob", colour: "#ff8000" },
      ],
    },
    remotes: { track: (slot: number) => (slot === 2 ? { at: bob, raw: () => null } : null) },
    clock: { synced: true },
  };
  const deps = { camera: c, settings: c.s, panel: { net }, tools: { placings: 0 }, renderer: {}, toast: () => {} };
  const ns = new NetSession({ ...deps, jetIn: () => null, sceneTime, onCollide: () => {} } as never);
  rooms.set(run, ns);
  return ns;
}

/** The aircraft's actions, as the keys, the wheels, __bh and TARS call them. */
export const FLIGHT_ACTIONS: readonly ExploreAction<Run>[] = [
  // (a room's formation on Bob — the netsession's start: its own arbiter calls)
  { id: "netform", run: (run) => roomOf(run)?.formation(2) ?? null },
  { id: "tanker", run: ({ c }) => c.tankerStart({ near: true }) },
  { id: "ils", run: ({ c }) => c.ilsStart() },
  { id: "icpt", run: ({ c }) => c.icptStart() },
  { id: "aero", run: ({ c }) => c.aeroStart("loop", "demo") },
  { id: "orbit", run: ({ c }) => c.orbitStart() },
  { id: "tf", run: ({ c }) => c.tfStart(150) },
  { id: "hold", run: ({ c }) => c.holdStart(here(c), 90) },
  { id: "break", run: ({ c }) => c.breakStart("breakL") },
  { id: "recover", run: ({ c }) => c.recoverStart() },
  { id: "trap", run: ({ c }) => c.trapLand() },
  { id: "deck", run: ({ c }) => c.deckLand() },
  // (the catapult as the C's key and TARS call it — deckTakeoff routes the C there —; the B's take-off from the deck; the runway's)
  { id: "cat", run: ({ c }) => c.catLaunch(0) },
  { id: "sto", run: ({ c }) => c.deckTakeoff() },
  { id: "rwy", run: ({ c }) => c.runwayTakeoff() },
  { id: "form", run: ({ c }) => c.formOnAircraft("VFY001") },
  // (Tab on the real flight's airliner, then the formation on the lock — controller/traffic.ts trafficForm)
  {
    id: "tform",
    run: ({ c }) => {
      c.radar.lockOn("trf:vfy0a1");
      return c.trafficForm();
    },
  },
  // (a direct-to on the flight plan — TARS's « fly to », the map's —: NAV engaged, its holds under it)
  {
    id: "navto",
    run: ({ c }) => {
      const g = c.geoNow();
      return g ? c.routeFlyTo("VFYWP", g.lat + 0.3, g.lon) : null;
    },
  },
  // (the A320's easy take-off — the wheel's — lined up)
  { id: "a320to", run: ({ c }) => c.a320EasyTakeoff() },
  // (the war autopilot's key — a toggle — in a mission's fight)
  { id: "war", run: ({ c }) => c.warAutoSet() },
  { id: "ap", run: ({ c }) => c.jetToggle("ap") },
  { id: "stovl", run: ({ c }) => c.stovlToggle() },
  // (a spacecraft's functions asked of an aircraft — the hub's « engage », the HUD, the wheel, TARS: the controller's commands,
  //  controller/pilotcmd.ts; ⇧9's RCS mode — V10, the sim graph's spacecraft guards)
  { id: "space:hold", run: ({ c }) => c.pilotHoldCmd("prograde") },
  { id: "space:auto", run: ({ c }) => c.pilotAutoCmd("hover").said },
  { id: "space:rcs", run: ({ c }) => c.rcsModeToggle() },
  { id: "eject", run: ({ c }) => c.eject() },
  { id: "release", run: ({ c }) => c.releaseAircraft() },
  { id: "switch:a320", run: ({ c }) => c.switchVessel("a320") },
  { id: "switch:f35", run: ({ c }) => c.switchVessel("f35") },
];

/** (V11 lot 5) Actions only the probes try: the tanker's key — a toggle, without the practice's options (the explorer's « tanker »
 *  asks the near practice tanker, joined again when given twice: the refuelling's « off » was never asked). */
export const PROBE_ACTIONS: readonly ExploreAction<Run>[] = [
  ...FLIGHT_ACTIONS,
  { id: "aarkey", run: ({ c }) => c.tankerStart() },
  // (the modes let go — the menu's « Modes off », TARS's jet_mode off, the crew's: jetmodes.ts modesOff)
  { id: "modesoff", run: ({ c }) => c.modesOff() },
  // (the A320 taken as the page takes it: its hook lines it up on a runway — main.ts onJetStart, tools.lineUp —, a placement, so a
  //  new flight, which ends an ejection — piloting.ts newFlight. The worlds' hook leaves the craft where it is: the ejected pilot's
  //  « another craft of the fleet » was never taken there)
  {
    id: "switch:a320:lineup",
    run: ({ c }) => {
      const hook = c.onJetStart;
      c.onJetStart = () => c.newFlight();
      try {
        return c.switchVessel("a320");
      } finally {
        c.onJetStart = hook;
      }
    },
  },
];
