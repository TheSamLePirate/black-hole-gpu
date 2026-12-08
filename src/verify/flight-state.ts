// Real-state verification of the aircraft's automations (docs/PLAN-VERIFICATION-REELLE.md, lot V1).
//
// Nothing here is a model: every predicate reads the live CameraController the game flies. The explorer
// (tests/verify/flight-explore.test.ts) drives the real controller through sequences of real actions and checks these
// invariants after each one; the same functions can run in the page (a later lot: __bh.verify, every e2e).
import type { CameraController } from "../controls";
import { fleet } from "../fleet";

/** One automation that flies the aircraft's path: its name and whether it is engaged now, read from the controller. */
export interface GuidanceOwner {
  id: string;
  on(c: CameraController): boolean;
  /** only the F-35 has it (the A320 flies by its FMGC — PLAN-A320-VOL-AAA G1) */
  f35Only: boolean;
}

/**
 * The automations that each take the jet's flight path (jet.ts jetStep's chain and the runs beside it). Two at once is the
 * bug the 7 Dec fixes chased by hand: which one flies the jet then depends on the chain's order, not on the pilot's last order.
 */
export const GUIDANCE_OWNERS: readonly GuidanceOwner[] = [
  { id: "ils", on: (c) => !!c.ilsRun, f35Only: false },
  { id: "deck", on: (c) => !!c.deckRun, f35Only: true },
  { id: "trap", on: (c) => !!c.trapRun, f35Only: true },
  { id: "cat", on: (c) => !!c.catRun, f35Only: true },
  { id: "sto", on: (c) => !!c.stoRun, f35Only: true },
  { id: "rwy", on: (c) => !!c.rwyRun, f35Only: false },
  { id: "aar", on: (c) => !!c.aar, f35Only: true },
  { id: "form", on: (c) => !!c.form, f35Only: true },
  { id: "icpt", on: (c) => !!c.icpt, f35Only: true },
  { id: "warAuto", on: (c) => !!c.warAuto, f35Only: true },
  { id: "aero", on: (c) => !!c.aero, f35Only: true },
  { id: "orbit", on: (c) => !!c.orbitMode, f35Only: true },
  { id: "hold", on: (c) => !!c.holdPat, f35Only: true },
  { id: "break", on: (c) => !!c.brk, f35Only: true },
  { id: "recover", on: (c) => !!c.recovering, f35Only: true },
];

/** The engaged guidance owners now. */
export function guidanceOn(c: CameraController): string[] {
  return GUIDANCE_OWNERS.filter((g) => g.on(c)).map((g) => g.id);
}

/** Everything a release (Backspace) must leave off, beyond the guidance owners. */
export function holdsOn(c: CameraController): string[] {
  const out: string[] = [];
  const m = c.jetModes;
  if (m.alt !== null) out.push("hold:alt");
  if (m.hdg !== null) out.push("hold:hdg");
  if (m.spd !== null) out.push("hold:spd");
  if (m.ab) out.push("afterburner");
  if (c.nav.on.l || c.nav.on.v) out.push("nav");
  if (c.tankerPending != null) out.push("tankerPending");
  if (c.tfAgl != null) out.push("terrainFollowing");
  if (c.a320To) out.push("a320To");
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
