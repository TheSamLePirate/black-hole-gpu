// Formal data model for the Unified Simulation Systems Graph (Step S0):
// Covers 4 coupled domains:
//   1. Aircraft (F-35B/C, A320-214)
//   2. Spacecraft (Ranger, Lander, Endurance)
//   3. Cameras & Camera Modes (Ship mounts, Free, Spectator, Foot, Telescope, Photo, Airport, ISS, Replay, Studio)
//   4. Cross-Cutting Systems (Combat/War/Fleet/Eject, On-Foot/EVA, Network/Crew, Audio/TARS/OBC, Session/Studio/Replay)
// Pure TypeScript, zero DOM dependencies: verified statically in Bun and grounded against src/.

export type SimDomain = "aircraft" | "spacecraft" | "camera" | "crosscutting";

export type SimInvariantId =
  | "SYS-1:GRAPH-INTEGRITY"
  | "SYS-2:RELEASE-COMPLETENESS"
  | "SYS-3:VESSEL-ISOLATION"
  | "SYS-4:DOCKING-AND-PHYSICS-SAFETY"
  | "SYS-5:SPECTATOR-VIEW-AUTHORITY"
  | "SYS-6:AIRPORT-AND-ISS-LIFECYCLE"
  | "SYS-7:COMBAT-EJECT-POSSESS-SAFETY"
  | "SYS-8:CHARACTER-EVA-SAFETY"
  | "SYS-9:SESSION-AND-ROOM-CLOCK"
  | "SYS-10:OBC-AND-AUDIO-INTEGRITY"
  | "SYS-11:WHEEL-AND-HUB-PARITY"
  | "SYS-12:TARS-100PCT-COVERAGE";

export type CraftKind = "f35b" | "f35c" | "a320" | "ranger" | "lander" | "endurance";

/**
 * A property proved on the real code: the explorer `test` that runs the game's own controller and the invariant id it
 * checks, read in `definedIn` when the invariant is written there (grounding.ts checks the file, the id and that the test
 * imports it). Until V10 (docs/PLAN-VERIFICATION-REELLE.md §5 terdecies) these were booleans the graph set to true itself:
 * a check that could only fail if someone wrote `false`.
 */
export interface ProofRef {
  test: string;
  invariant: string;
  definedIn?: string;
}
/** Proved, or honestly not yet — with what is missing; the verifier counts an unproved obligation as a violation. */
export type Proof = ProofRef | { unproved: string };

export function isProved(p: Proof | undefined): p is ProofRef {
  return !!p && "test" in p;
}

export interface SimMachine {
  id: string;
  domain: SimDomain;
  label: string;
  file: string;
  /** Real symbol / anchor verified in `file` by grounding.ts. */
  anchor: string;
  states: readonly string[];
  crafts: readonly CraftKind[] | "all" | "none";
  /** Whether Backspace / unified release must clear this automation when active. */
  mustClearOnRelease: boolean;
  /** What proves it on the real code (required when `mustClearOnRelease`). */
  release?: Proof;
  /** Whether switchVessel() / newFlight() must reset this machine's state. */
  mustResetOnVesselSwitch: boolean;
  /** What proves it on the real code (required when `mustResetOnVesselSwitch`). */
  vesselSwitch?: Proof;
  /** What proves the machine never runs on a craft outside `crafts` (required when `crafts` is a list). */
  guard?: Proof;
  tarsReachable: boolean;
  bhReachable: boolean;
  note?: string;
}

export interface SimContractDefect {
  id: string;
  invariant: SimInvariantId;
  domain: SimDomain;
  severity: "error" | "warn";
  file: string;
  anchor: string;
  detail: string;
  counterexample: string;
}

export interface SimGraph {
  version: string;
  capturedAt: string;
  machines: SimMachine[];
  /** Explicit open contract defects grounded in real source files (ratcheted 57 -> 0 across S1..S5). */
  defects: SimContractDefect[];
}
