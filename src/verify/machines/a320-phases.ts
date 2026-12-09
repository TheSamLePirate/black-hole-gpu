// The A320's flight phases as a declared machine (docs/PLAN-VERIFICATION-REELLE.md, V10 lot 10). The phase is the FMGC's
// (src/a320/fmgc/fmgc.ts `Fmgc.phase`, set in `step` and `goAround`): it chooses the managed speed (the take-off's V2 + 10, the
// climb's 250 kt below FL100 then ECON, the cruise's Mach, the descent's, the approach's VAPP) and what the MCDU's PERF page
// shows. Its events are what the aircraft does and what the crew asks — the thrust levers, the lift-off, the acceleration
// height, an altitude reached or a descent pulled, the flaps, the approach armed, the DECEL point, the wheels on the runway,
// slowed down. The real-code explorer (tests/verify/a320-phases-explore.test.ts) drives the real Fmgc through them and checks
// every phase change it makes is an edge here, and that every edge here is made.
import { defineMachine, type Transition } from "../machine";

export type A320Phase = "preflight" | "takeoff" | "climb" | "cruise" | "descent" | "approach" | "go around" | "done";
export type A320PhaseEvent =
  /** at the gate, the flight placed in the air (the game's new flight in the air) */
  | "place"
  /** on the ground, slowed to a taxi, the levers at idle */
  | "ground"
  /** on the ground, the levers at FLX/MCT */
  | "flx"
  /** the levers at TOGA (on the ground or in the air) */
  | "toga"
  /** the lift-off, below the acceleration height */
  | "lift"
  /** past the acceleration height, the flaps up */
  | "accel"
  /** the FCU's altitude reached, captured and held */
  | "level"
  /** a lower FCU altitude pulled (OP DES) */
  | "des"
  /** a higher FCU altitude pulled (OP CLB) */
  | "clb"
  /** the flaps lever out of 0 in the air */
  | "flaps"
  /** APPR armed, the ILS captured down to LAND */
  | "ils"
  /** a step of 300 ft down pulled (a level change, not a descent) */
  | "step"
  /** the flight plan flown: NAV, its DECEL point ahead */
  | "nav"
  /** a heading pulled: NAV left */
  | "hdg"
  /** the plan's DECEL point reached (NAV flown or not) */
  | "decel"
  /** APPR pressed, no ILS received yet */
  | "appr"
  /** the wheels on the runway at landing speed */
  | "touch";

const PHASES: A320Phase[] = ["preflight", "takeoff", "climb", "cruise", "descent", "approach", "go around", "done"];
const EVENTS: A320PhaseEvent[] = [
  "place",
  "ground",
  "flx",
  "toga",
  "lift",
  "accel",
  "level",
  "des",
  "clb",
  "flaps",
  "ils",
  "step",
  "nav",
  "hdg",
  "decel",
  "appr",
  "touch",
];

const T: Transition<A320Phase, A320PhaseEvent>[] = [];
const on = (from: A320Phase | "*", event: A320PhaseEvent, to: readonly (A320Phase | "=")[], note?: string) =>
  T.push({ from, event, to, note });

// (every event, by default, leaves the phase as it is)
for (const e of EVENTS) on("*", e, ["="]);

// ---- the ground: the take-off's levers (FLX/MCT or TOGA) begin it — before the first flight and after a landing
for (const e of ["flx", "toga"] as const) {
  on("preflight", e, ["takeoff"]);
  on("done", e, ["takeoff"]);
}
// ---- a flight placed in the air (preflight, airborne): the cruise, or the approach with the flaps out
on("preflight", "place", ["cruise", "approach"], "placed in the air: the cruise, the approach with the flaps out");
// ---- the take-off: the climb at the acceleration height (passed on the way to the FCU's altitude too)
on("takeoff", "accel", ["climb"]);
on("takeoff", "level", ["climb"]);
// (an ILS flown down to LAND without the approach phase — a circuit, the flaps' approach not begun —: TOGA goes around)
on("takeoff", "toga", ["go around", "="]);
// ---- the climb: the cruise when the FCU's altitude is held — the approach at once if the flaps are still out —; the descent
// when a lower one is pulled
on("climb", "level", ["cruise", "approach", "="], "the altitude held: the cruise; the flaps still out: the approach");
on("climb", "des", ["descent", "approach"], "a lower altitude pulled: the descent; levelling there with the flaps out: the approach");
on("climb", "toga", ["go around", "cruise", "approach", "="], "TOGA with LAND flown goes around; set out of a go-around: levelling");
// ---- the cruise: the descent pulled; the approach by the flaps, APPR armed below 8000 ft, or the DECEL point
on("cruise", "des", ["descent"]);
for (const e of ["flaps", "ils"] as const) {
  on("cruise", e, ["approach"]);
  on("descent", e, ["approach"]);
}
// (the DECEL point sequences the approach with NAV flown only; APPR armed, below 8000 ft only — pressed there, or flown down there)
for (const e of ["decel", "appr", "level"] as const) {
  on("cruise", e, ["approach", "="]);
  on("descent", e, ["approach", "="]);
}
// (a touch-and-go flown out of the descent — no approach phase begun —: NAV engaged again at the lift-off, the DECEL point passed)
on("cruise", "lift", ["approach", "="]);
on("descent", "lift", ["approach", "="]);
// ---- the approach: TOGA set goes around (and past the acceleration height + 500 ft, climbs) — set on the runway (a
// touch-and-go), at the lift-off
on("approach", "toga", ["go around", "climb"], "the go-around, climbing at once when it is already high");
on("approach", "lift", ["go around"], "a touch-and-go: TOGA set on the runway, the go-around at the lift-off");
// ---- the go-around: the climb past the acceleration height + 500 ft
for (const e of ["accel", "level"] as const) on("go around", e, ["climb", "="]);
// ---- the landing: the wheels on the runway, slowed — from whatever phase it was flown in (the take-off's own: the autoland's
// ROLL OUT only; a take-off rejected stays one)
for (const p of ["takeoff", "climb", "cruise", "descent", "approach", "go around"] as const) on(p, "ground", ["done", "="]);

export const A320_PHASES = defineMachine<A320Phase, A320PhaseEvent>({
  id: "a320-phases",
  text: "The A320's FMGC flight phases (src/a320/fmgc/fmgc.ts Fmgc.step, goAround): what the managed speed and the MCDU's PERF follow",
  initial: "preflight",
  states: PHASES,
  events: EVENTS,
  transitions: T,
});
