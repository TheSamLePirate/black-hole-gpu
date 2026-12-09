// The specification of who may fly each of the jet's automations — declared HERE, apart from the game's arbiter table
// (controller/guidance.ts), on purpose (docs/PLAN-VERIFICATION-REELLE.md, V4).
//
// V4's mutation bench flipped the table's `f35Only` flags one by one: most survived, because the invariant (FLT-3) read the very
// flag it was meant to check — a flipped flag changed the code and its specification together. Two keys now: this list is the
// specification (PLAN-A320-VOL-AAA G1 — the A320 flies by its FMGC; the carrier's automations each one F-35 version's), FLT-3
// judges the live state by it, and tests/verify/flight-spec.test.ts checks the table implements it.
import type { GuidanceId } from "../controller/guidance";

export interface GuidanceSpec {
  /** only the F-35 may fly it */
  f35Only: boolean;
  /** the F-35's version it is for */
  variant?: "B" | "C";
  /** it flies only a jet in the air — never one rolling on the ground (V11: on the automatic take-off's roll, six of them took
   *  the jet from its run) */
  airborne?: true;
}

export const GUIDANCE_SPEC: Readonly<Record<GuidanceId, GuidanceSpec>> = {
  // (the A320's approach is its FMGC's APPR, read by the same owner — `a320App`)
  ils: { f35Only: false },
  // (the B's vertical landing on the deck and its short take-off; the C's wires and catapult)
  deck: { f35Only: true, variant: "B" },
  sto: { f35Only: true, variant: "B" },
  trap: { f35Only: true, variant: "C" },
  cat: { f35Only: true, variant: "C" },
  // (the F-35's automatic take-off run — the A320 has its own, a320To)
  rwy: { f35Only: true },
  aar: { f35Only: true, airborne: true },
  // (a room's formation flies on any craft that flies)
  form: { f35Only: false },
  icpt: { f35Only: true, airborne: true },
  warAuto: { f35Only: true },
  aero: { f35Only: true, airborne: true },
  orbit: { f35Only: true, airborne: true },
  hold: { f35Only: true, airborne: true },
  break: { f35Only: true, airborne: true },
  recover: { f35Only: true, airborne: true },
};
