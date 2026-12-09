// Real-state verification of the aircraft's automations (docs/PLAN-VERIFICATION-REELLE.md, lot V1).
//
// Nothing here is a model: every predicate reads the live CameraController the game flies. The explorer
// (tests/verify/flight-explore.test.ts) drives the real controller through sequences of real actions and checks these
// invariants after each one; the same functions can run in the page (a later lot: __bh.verify, every e2e).
import { GUIDANCE, type GuidanceOwner, guidanceComposed, guidanceOn } from "../controller/guidance";
import { lessonFlying } from "../controller/course";
import type { CameraController } from "../controls";
import { fleet } from "../fleet";

export type { GuidanceOwner };
export { guidanceComposed, guidanceOn };

/**
 * The automations that each take the jet's flight path (jet.ts jetStep's chain and the runs beside it) — the game's own
 * arbiter table (controller/guidance.ts, V2): the graph the verification reads IS the code the game runs. Two at once is the
 * bug the 7 Dec fixes chased by hand: which one flies the jet then depends on the chain's order, not on the pilot's last order.
 */
export const GUIDANCE_OWNERS: readonly GuidanceOwner[] = GUIDANCE;

/** Everything a release (Backspace) must leave off, beyond the guidance owners. */
export function holdsOn(c: CameraController): string[] {
  const out: string[] = [];
  const m = c.jetModes;
  if (m.alt !== null) out.push("hold:alt");
  if (m.hdg !== null) out.push("hold:hdg");
  if (m.spd !== null) out.push("hold:spd");
  if (m.ab) out.push("afterburner");
  // (the break's hard bank limit, left after it: the next turn of the holds banked as a break — V4)
  if (m.bankMax !== undefined) out.push("hold:bankMax");
  if (c.nav.on.l || c.nav.on.v) out.push("nav");
  if (c.tankerPending != null) out.push("tankerPending");
  if (c.tfAgl != null) out.push("terrainFollowing");
  if (c.a320To) out.push("a320To");
  if (c.a320Taxi) out.push("a320Taxi");
  // (a lesson TARS flies: its own law and the holds it sets again each step — V10)
  if (lessonFlying(c)) out.push("lesson:tars");
  // (the A320's autopilot and autothrottle are its FMGC's, not the F-35's holds — PLAN-A320-VOL-AAA G1)
  const F = fleet.active === "a320" ? c.a320Fmgc : null;
  if (F?.ap1 || F?.ap2) out.push("a320:ap");
  if (F?.athr) out.push("a320:athr");
  if (F?.lat === "NAV") out.push("a320:nav");
  // (armed: NAV, the LOC or the approach waiting to capture — they engage on their own: as much an automation as engaged ones,
  //  V6 found ⌫ leaving an armed NAV that took the A320 back a moment later)
  if (F && (F.latArmed === "NAV" || F.apprArm || F.locArm)) out.push("a320:armed");
  return out;
}

/**
 * The controller's state reduced to what the invariants speak of — the explorer's key: two paths reaching the same key are one
 * state (the abstraction is stated here, in one place, and is the proof's only assumption besides the depth).
 */
export function flightKey(c: CameraController): string {
  return [
    fleet.active,
    guidanceOn(c).join("+") || "-",
    holdsOn(c).join("+") || "-",
    c.pilot.auto,
    c.ejection ? "ejected" : "seat",
    c.stovl.on ? "stovl" : "conv",
  ].join("|");
}
