// The jet's guidance arbiter (docs/PLAN-VERIFICATION-REELLE.md, V2 — decision D1 of Sam, 8 Dec 2026).
//
// One table of the automations that each fly the jet's path — how to read each one, how to let it go — executed by the game
// (takeGuidance: an automation engaged lets every other go; the last order wins) and read by the verification
// (src/verify/flight-state.ts, the real-code explorer). Before it, each start function cleared by hand the others it thought
// of: on 8 Dec the explorer found 51 pairs left engaged together and automations engaged on a jet abandoned by ejection.
//
// Since V4 (8 Dec 2026, the mutation bench — scripts/mutate.ts) the table is also the one authority of WHO may fly each
// automation (guidanceRefusal: the F-35's; the B's deck, the C's wires and catapult — before, each start function said it again
// in its own way, and catLaunch did not: an A320 near a carrier was set on its catapult before being refused) and of what
// Backspace and a change of craft let go (releaseGuidance — before, release.ts listed them again, twice).
//
// Two compositions are by design, and only these:
//   - the refuelling's rendezvous IS an intercept — of its own tanker, to its observation slot (controller/jetmodes.ts);
//   - the war autopilot flies its own landing: the approach it engages (controller/warauto.ts, `landing`) keeps it.
import type { CameraController } from "../controls";
import { f35Variant } from "../f35/variant";
import { fleet } from "../fleet";
import { t, tf } from "../i18n";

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
  /** the F-35's version it is for: the B's deck (a hover), the C's wires and catapult */
  variant?: "B" | "C";
  /** it flies only a jet in the air: refused while the jet rolls on the ground (V11 — the explorer's coverage found the take-off
   *  run handed to a tanker's rendezvous, a loop, an orbit, a hold, a break or a recovery at a few m/s on the runway) */
  airborne?: true;
  /** what Backspace says it let go */
  label(): string;
  /** the refusal on another craft than the F-35, in the order's own words (f35Only) */
  refusal?(): string;
}

export const GUIDANCE: readonly GuidanceOwner[] = [
  {
    // (the A320's approach too — its FMGC's APPR, a320App: let go by the same ilsOff)
    id: "ils",
    on: (c) => !!c.ilsRun || !!c.a320App,
    off: (c) => c.ilsOff(),
    f35Only: false,
    label: () => t("approach"),
  },
  {
    id: "deck",
    on: (c) => !!c.deckRun,
    off: (c) => c.deckOff(),
    f35Only: true,
    variant: "B",
    label: () => t("deck approach"),
    refusal: () => t("Deck landing: the F-35B's"),
  },
  {
    id: "trap",
    on: (c) => !!c.trapRun,
    off: (c) => void (c.trapRun = null),
    f35Only: true,
    variant: "C",
    label: () => t("carrier automation"),
    refusal: () => t("Deck landing: the F-35's"),
  },
  {
    id: "cat",
    on: (c) => !!c.catRun,
    off: (c) => void (c.catRun = null),
    f35Only: true,
    variant: "C",
    label: () => t("carrier automation"),
    refusal: () => t("Catapult: the F-35C's"),
  },
  {
    id: "sto",
    on: (c) => !!c.stoRun,
    off: (c) => void (c.stoRun = null),
    f35Only: true,
    variant: "B",
    label: () => t("carrier automation"),
    refusal: () => t("Take-off from the deck: the F-35B's"),
  },
  {
    // (the A320's take-off is its own — a320To, controller/a320assist.ts —, not this run)
    id: "rwy",
    on: (c) => !!c.rwyRun,
    off: (c) => void (c.rwyRun = null),
    f35Only: true,
    label: () => t("take-off run"),
    refusal: () => t("Automatic take-off: the F-35's — the A320's by its own take-off"),
  },
  {
    // (the refuelling, its rendezvous pending as much as under way)
    id: "aar",
    on: (c) => !!c.aar || c.tankerPending != null,
    off: (c) => {
      c.aarOff();
      c.tankerPending = null;
    },
    f35Only: true,
    airborne: true,
    label: () => t("refuelling"),
    refusal: () => t("Tanker: the F-35's"),
  },
  // (a room's formation flies on any craft that flies — ui/netsession.ts —; the radar's, the F-35's, gated by its radar)
  { id: "form", on: (c) => !!c.form, off: (c) => c.formOff(), f35Only: false, label: () => t("formation") },
  {
    id: "icpt",
    on: (c) => !!c.icpt,
    off: (c) => c.icptOff(),
    f35Only: true,
    airborne: true,
    label: () => t("intercept"),
    refusal: () => t("The radar: in the F-35, in the air"),
  },
  {
    id: "warAuto",
    on: (c) => !!c.warAuto,
    off: (c) => void c.warAutoSet(false),
    f35Only: true,
    label: () => t("war autopilot"),
    refusal: () => t("War autopilot: the F-35's"),
  },
  {
    id: "aero",
    on: (c) => !!c.aero,
    off: (c) => c.aeroStop(),
    f35Only: true,
    airborne: true,
    label: () => t("aerobatics"),
    refusal: () => t("The figures: in the F-35, in the air"),
  },
  {
    id: "orbit",
    on: (c) => !!c.orbitMode,
    off: (c) => void (c.orbitMode = null),
    f35Only: true,
    airborne: true,
    label: () => t("orbit"),
    refusal: () => t("Orbit: the F-35's — the A320 turns by its FCU (a heading), or holds before an approach (the wheel, Approach)"),
  },
  {
    id: "hold",
    on: (c) => !!c.holdPat,
    off: (c) => void (c.holdPat = null),
    f35Only: true,
    airborne: true,
    label: () => t("tactical order"),
    refusal: () => t("Hold here: the F-35's — the A320 holds before an approach (the wheel, Approach: hold)"),
  },
  {
    id: "break",
    on: (c) => !!c.brk,
    off: (c) => void (c.brk = null),
    f35Only: true,
    airborne: true,
    label: () => t("tactical order"),
    refusal: () => t("Break: F-35 only"),
  },
  {
    id: "recover",
    on: (c) => !!c.recovering,
    off: (c) => {
      c.recovering = null;
      c.aimRing = null;
    },
    f35Only: true,
    airborne: true,
    label: () => t("recovery"),
    refusal: () => t("Recovery: A320 is protected by Airbus flight laws"),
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
    guidanceRefusal: typeof guidanceRefusal;
  }
}

/**
 * The jet abandoned by ejection: no automation starts on it any more (D1) — the guidance's orders (guidanceRefusal) and the holds
 * under them (the autopilot's keys, NAV, the terrain following: V4's explorer found them engaging on the empty jet). Null: not ejected.
 */
export function ejectedRefusal(c: CameraController): string | null {
  return c.ejection ? t("Ejected: the jet abandoned flies nothing more for you") : null;
}

/**
 * May `id` start at all — not on a jet abandoned by ejection, on the craft and the version it is for? Null: yes; else the refusal
 * to say. Asked FIRST by each start function, before it reads, places or changes anything: V4's explorer found the catapult
 * setting an ejected pilot's jet back on its shuttle (a new flight) before the arbiter could refuse it.
 */
function guidanceRefusal(this: CameraController, id: GuidanceId): string | null {
  const ej = ejectedRefusal(this);
  if (ej) return ej;
  const g = GUIDANCE.find((x) => x.id === id);
  if (!g) return null;
  if (g.f35Only) {
    if (fleet.active !== "f35") return g.refusal?.() ?? t("The F-35's — not the A320's");
    if (g.variant && f35Variant() !== g.variant) return tf("{0}: the F-35{1}'s", g.label(), g.variant);
  }
  // (an air automation on a jet rolling on the ground — the take-off's roll, a landing's: refused, the run it would let go kept)
  if (g.airborne && this.rolling) return tf("In the air only, not rolling on the ground: {0}", g.label());
  return null;
}

/**
 * `id` about to fly the jet: every other automation let go (the last order wins — D1), the war autopilot kept when it is the one
 * landing. Called once the start's own conditions hold (who may start it at all is guidanceRefusal's, asked first). Null: go on.
 */
function takeGuidance(this: CameraController, id: GuidanceId): string | null {
  for (const g of GUIDANCE) {
    if (g.id === id || !g.on(this)) continue;
    if (g.id === "warAuto" && this.warAuto?.landing && WAR_LANDING.includes(id)) continue;
    g.off(this);
  }
  return null;
}

/** The automations that fly only in the air (`airborne`) let go — the jet rolls on the ground (controller/jet.ts, each step of a
 *  real roll): what was let go, each said once. Before V11 (9 Dec 2026) only the formation, the intercept and the refuelling were;
 *  the orbit, the hold, the figures, the break and the recovery flew on — FLT-8, found by the fleet's explorer. */
export function releaseAirborne(c: CameraController): string[] {
  const said = new Set<string>();
  for (const g of GUIDANCE) {
    if (!g.airborne || !g.on(c)) continue;
    g.off(c);
    said.add(g.label());
  }
  return [...said];
}

/** Every automation flying the jet let go (Backspace, a change of craft, an ejection); what was let go, each said once. */
export function releaseGuidance(c: CameraController): string[] {
  const said = new Set<string>();
  for (const g of GUIDANCE) {
    if (!g.on(c)) continue;
    g.off(c);
    said.add(g.label());
  }
  return [...said];
}

export function installGuidance(C: { prototype: CameraController }) {
  Object.assign(C.prototype, { takeGuidance, guidanceRefusal });
}
