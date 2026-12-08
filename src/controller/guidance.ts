// The jet's guidance arbiter (docs/PLAN-VERIFICATION-REELLE.md, V2 — decision D1 of Sam, 8 Dec 2026).
//
// One table of the automations that each fly the jet's path — how to read each one, how to let it go — executed by the game
// (takeGuidance: an automation engaged lets every other go; the last order wins) and read by the verification
// (src/verify/flight-state.ts, the real-code explorer). Before it, each start function cleared by hand the others it thought
// of: on 8 Dec the explorer found 51 pairs left engaged together and automations engaged on a jet abandoned by ejection.
//
// Two compositions are by design, and only these:
//   - the refuelling's rendezvous IS an intercept — of its own tanker, to its observation slot (controller/jetmodes.ts);
//   - the war autopilot flies its own landing: the approach it engages (controller/warauto.ts, `landing`) keeps it.
import type { CameraController } from "../controls";
import { fleet } from "../fleet";
import { t } from "../i18n";

export type GuidanceId =
  | "ils"
  | "deck"
  | "trap"
  | "cat"
  | "sto"
  | "rwy"
  | "aar"
  | "form"
  | "icpt"
  | "warAuto"
  | "aero"
  | "orbit"
  | "hold"
  | "break"
  | "recover";

export interface GuidanceOwner {
  id: GuidanceId;
  /** engaged now (read from the controller) */
  on(c: CameraController): boolean;
  /** let it go, quietly (the order that takes over says what it does) */
  off(c: CameraController): void;
  /** only the F-35 has it (the A320 flies by its FMGC — PLAN-A320-VOL-AAA G1) */
  f35Only: boolean;
}

export const GUIDANCE: readonly GuidanceOwner[] = [
  { id: "ils", on: (c) => !!c.ilsRun, off: (c) => c.ilsOff(), f35Only: false },
  { id: "deck", on: (c) => !!c.deckRun, off: (c) => c.deckOff(), f35Only: true },
  { id: "trap", on: (c) => !!c.trapRun, off: (c) => void (c.trapRun = null), f35Only: true },
  { id: "cat", on: (c) => !!c.catRun, off: (c) => void (c.catRun = null), f35Only: true },
  { id: "sto", on: (c) => !!c.stoRun, off: (c) => void (c.stoRun = null), f35Only: true },
  { id: "rwy", on: (c) => !!c.rwyRun, off: (c) => void (c.rwyRun = null), f35Only: false },
  {
    // (the refuelling, its rendezvous pending as much as under way)
    id: "aar",
    on: (c) => !!c.aar || c.tankerPending != null,
    off: (c) => {
      c.aarOff();
      c.tankerPending = null;
    },
    f35Only: true,
  },
  // (a room's formation flies on any craft that flies — ui/netsession.ts —; the radar's, the F-35's, gated by its radar)
  { id: "form", on: (c) => !!c.form, off: (c) => c.formOff(), f35Only: false },
  { id: "icpt", on: (c) => !!c.icpt, off: (c) => c.icptOff(), f35Only: true },
  { id: "warAuto", on: (c) => !!c.warAuto, off: (c) => void c.warAutoSet(false), f35Only: true },
  { id: "aero", on: (c) => !!c.aero, off: (c) => c.aeroStop(), f35Only: true },
  { id: "orbit", on: (c) => !!c.orbitMode, off: (c) => void (c.orbitMode = null), f35Only: true },
  { id: "hold", on: (c) => !!c.holdPat, off: (c) => void (c.holdPat = null), f35Only: true },
  { id: "break", on: (c) => !!c.brk, off: (c) => void (c.brk = null), f35Only: true },
  {
    id: "recover",
    on: (c) => !!c.recovering,
    off: (c) => {
      c.recovering = null;
      c.aimRing = null;
    },
    f35Only: true,
  },
];

/** The engaged guidance owners now. */
export function guidanceOn(c: CameraController): GuidanceId[] {
  return GUIDANCE.filter((g) => g.on(c)).map((g) => g.id);
}

/** The compositions by design (see the header): `id` may stay engaged beside the others now. */
export function guidanceComposed(c: CameraController, id: GuidanceId): boolean {
  if (id === "icpt") return !!c.aar && !!c.icpt?.slot && c.icpt.id === `cmb:${c.aar.tanker}`;
  if (id === "warAuto") return !!c.warAuto?.landing && (!!c.ilsRun || !!c.trapRun || !!c.deckRun);
  return false;
}

/** The approaches the war autopilot engages for its own landing (they keep it). */
const WAR_LANDING: readonly GuidanceId[] = ["ils", "trap", "deck"];

declare module "../controls" {
  interface CameraController {
    takeGuidance: typeof takeGuidance;
  }
}

/**
 * `id` about to fly the jet: every other automation let go (the last order wins — D1), the war autopilot kept when it is the one
 * landing; refused on a jet abandoned by ejection. Null: go on; else the refusal to say.
 */
function takeGuidance(this: CameraController, id: GuidanceId): string | null {
  if (this.ejection) return t("Ejected: the jet abandoned flies nothing more for you");
  if (fleet.active === "a320" && GUIDANCE.find((g) => g.id === id)?.f35Only) return t("The F-35's — not the A320's");
  for (const g of GUIDANCE) {
    if (g.id === id || !g.on(this)) continue;
    if (g.id === "warAuto" && this.warAuto?.landing && WAR_LANDING.includes(id)) continue;
    g.off(this);
  }
  return null;
}

export function installGuidance(C: { prototype: CameraController }) {
  Object.assign(C.prototype, { takeGuidance });
}
