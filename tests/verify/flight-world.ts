// The explorer's world for the aircraft (docs/PLAN-VERIFICATION-REELLE.md, lot V1): the game's own controller, an F-35 in the
// air over Edwards (a runway for the ILS within reach), a carrier spawned ahead (deck and trap), and the real actions the
// pilot's keys, the wheels, __bh and TARS call.
import { setDeckGetter } from "../../src/controller/carriers";
import { gcasForget } from "../../src/controller/gcas";
import type { CameraController } from "../../src/controls";
import { ourGroundPose } from "../../src/game/place";
import { add, scale } from "../../src/math/vec3";
import { C_MPS, M_METRES } from "../../src/units";
import { flight, resetFlights, type Run } from "../helpers/flight";
import type { ExploreAction } from "./explorer";

export const EDWARDS = { lat: 34.905, lon: -117.884 };

/** An F-35 3 000 m over Edwards, east at 200 m/s, gear up, throttle 0.7, flown 1 s; a Ford carrier spawned ahead. */
export function f35World(): Run {
  const g = ourGroundPose("earth", EDWARDS.lat, EDWARDS.lon, 0);
  const east = ourGroundPose("earth", EDWARDS.lat, EDWARDS.lon, 90);
  const X = add(g.X, scale(g.up, 3000 / M_METRES));
  const run = flight({ ...g, fwd: east.fwd, X, vel: add(g.vel, scale(east.fwd, 200 / C_MPS)), landed: undefined }, false, "f35");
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
  // (the deck's map is a picture fetched by the page: never here — the carrier without it)
  setDeckGetter(() => new Promise(() => {}));
  c.carrierSpawn("ford");
  return run;
}

export function teardownWorld(run: Run) {
  run.c.carrierClear?.();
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
  { id: "form", run: ({ c }) => c.formOnAircraft("TEXACO 11") },
  { id: "ap", run: ({ c }) => c.jetToggle("ap") },
  { id: "stovl", run: ({ c }) => c.stovlToggle() },
  { id: "eject", run: ({ c }) => c.eject() },
  { id: "release", run: ({ c }) => c.releaseAircraft() },
  { id: "switch:a320", run: ({ c }) => c.switchVessel("a320") },
  { id: "switch:f35", run: ({ c }) => c.switchVessel("f35") },
];
