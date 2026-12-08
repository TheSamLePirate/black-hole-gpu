// The explorer's worlds for the aircraft (docs/PLAN-VERIFICATION-REELLE.md, lots V1 and V4): the game's own controller, and the
// real actions the pilot's keys, the wheels, __bh and TARS call.
//
// V1 had one world (an F-35 at 3 000 m over Edwards). V4's mutation bench (scripts/mutate.ts) showed what it could not see: the
// deck, the catapult, the short take-off and the runway's run were never engaged there (their arbiter call could be taken away
// unnoticed), the radar had no track (the intercept never engaged) and the C's wires and the B's deck are each one version's. So
// the explorer now walks each of these worlds, and each world says the orders that MUST engage in it (`live`): a guard turned
// too strict is caught as surely as one turned too lax.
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
import { C_MPS, M_METRES } from "../../src/units";
import { flight, resetFlights, type Run } from "../helpers/flight";
import type { ExploreAction } from "./explorer";

export const EDWARDS = { lat: 34.905, lon: -117.884 };
/** Over the Atlantic, west of Portugal (as tests/helpers/envelope.ts cruise): the carrier's sea. */
const SEA = { lat: 40, lon: -35 };
const D = Math.PI / 180;

/** The Ford's deck map (the page fetches it; here read from the assets once): deckLand flies only on a deck it knows. Since V4 —
 *  before, the explorer's « deck » was always refused (« the deck's map still loading ») and never reached the arbiter. */
const FORD_DECK = readDeck(await Bun.file(`${import.meta.dir}/../../assets/carriers/ford.deck.bin`).arrayBuffer());

/** An F-35 (version `v`) `h` m over `at`, on the ground pose's heading at `speed` m/s, gear up, flown 1 s. (ourGroundPose's
 *  last argument is a time, not a heading: V1's world passed 90 there, its « east » was the pose 90 s later.) */
function airborne(at: { lat: number; lon: number }, h: number, speed: number, v: "B" | "C"): Run {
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
  run.fly(1);
  // (the deck's map: put from the assets — the page's fetch never answers here)
  setDeckGetter(() => new Promise(() => {}));
  putDeck("ford", FORD_DECK);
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
    setup: () => {
      applyF35Variant("B");
      const g = ourGroundPose("earth", EDWARDS.lat, EDWARDS.lon, 0);
      const run = flight({ ...g, landed: g.landed }, false, "f35");
      run.c.onJetStart = () => {};
      run.fly(1);
      return run;
    },
    live: [
      { path: ["rwy"], owner: "rwy" },
      // (the A320's own easy take-off, on the same ground)
      { path: ["switch:a320", "a320to"], owner: "a320To" },
    ],
  },
];

/** The first world (V1's): the witnesses and the runtime monitor's tests fly it. */
export const f35World = (): Run => WORLDS[0]!.setup();

export function teardownWorld(run: Run) {
  if (run.c.mission) run.c.missionAbort();
  run.c.carrierClear?.();
  setPlatforms("earth", []);
  delete (fleet.fuel as Record<string, number>).f35;
  applyF35Variant("B");
  resetFlights();
  gcasForget();
}

const here = (c: CameraController) => {
  const g = c.geoNow()!;
  return { lat: g.lat, lon: g.lon };
};

/** The aircraft's actions, as the keys, the wheels, __bh and TARS call them. */
export const FLIGHT_ACTIONS: readonly ExploreAction<Run>[] = [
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
