// A movement's status as the airport view's interface tells it (PLAN-AEROPORT-AAA AAA-3, Sam, 2 Dec 2026: « une super manière de montrer
// les infos des vols, avions, leur status »): the step of its arrival or departure — approach, final, touchdown, rollout, vacating; lined
// up, take-off roll, rotation, initial climb —, its countdown to its event and the event's name, a colour family for its chip. Pure (no
// DOM): the broadcast strap, the board's rows and the 3D tags read the same words.

import type { Arrival } from "../controller/airportview";
import type { TrafficCraft } from "../controller/traffic";
import { tr } from "../i18n";

/** a chip's colour family: on final, rolling, waiting, done, about the airport */
export type StatusTone = "final" | "roll" | "wait" | "done" | "other";

export interface MovementStatus {
  /** the step's short name, upper case (« FINALE », « ALIGNÉ ») */
  label: string;
  tone: StatusTone;
  /** the steps of its movement and the one it is at (none: not in a movement) */
  steps: string[];
  step: number;
  /** its event in words and its seconds (> 0: to come; < 0: since) — none: no number to give (lined up, waiting) */
  event: string;
  eta: number | null;
}

const mmss = (s: number) => {
  const x = Math.max(0, Math.round(Math.abs(s)));
  return `${Math.floor(x / 60)}:${String(x % 60).padStart(2, "0")}`;
};

const PHASE: Record<string, { fr: string; en: string }> = {
  parked: { fr: "AU PARKING", en: "PARKED" },
  taxi: { fr: "ROULAGE", en: "TAXIING" },
  takeoff: { fr: "DÉCOLLAGE", en: "TAKE-OFF" },
  landing: { fr: "ATTERRISSAGE", en: "LANDING" },
  approach: { fr: "APPROCHE", en: "APPROACH" },
  climb: { fr: "MONTÉE", en: "CLIMB" },
  cruise: { fr: "CROISIÈRE", en: "CRUISE" },
  descent: { fr: "DESCENTE", en: "DESCENT" },
  rotor: { fr: "HÉLICOPTÈRE", en: "ROTORCRAFT" },
};

/** The status of `c` — in a movement `q` (else from its own phase). */
export function movementStatus(c: TrafficCraft, q: Arrival | null): MovementStatus {
  const speed = Math.hypot(...c.v);
  if (!q || q.free) {
    const label = tr(PHASE[c.phase] ?? { fr: c.phase.toUpperCase(), en: c.phase.toUpperCase() });
    const tone: StatusTone = c.phase === "parked" ? "done" : c.phase === "taxi" ? "wait" : "other";
    return { label, tone, steps: [], step: -1, event: "", eta: null };
  }
  if (q.dep) {
    const steps = [
      tr({ fr: "Alignement", en: "Line-up" }),
      tr({ fr: "Roulage", en: "Roll" }),
      tr({ fr: "Rotation", en: "Rotation" }),
      tr({ fr: "Montée", en: "Climb" }),
    ];
    // (lined up or creeping: its roll begins with its phase's — the board's countdown is then a guess, none shown)
    if (c.gnd && c.phase !== "takeoff" && speed < 25)
      return {
        label: tr({ fr: "ALIGNÉ", en: "LINED UP" }),
        tone: "wait",
        steps,
        step: 0,
        event: tr({ fr: "Attend l’autorisation", en: "Awaiting clearance" }),
        eta: null,
      };
    if (c.gnd)
      return {
        label: tr({ fr: "DÉCOLLAGE", en: "TAKE-OFF ROLL" }),
        tone: "roll",
        steps,
        step: 1,
        event: tr({ fr: "Rotation dans", en: "Rotation in" }),
        eta: Math.max(0, q.eta),
      };
    return {
      label: tr({ fr: "MONTÉE INITIALE", en: "INITIAL CLIMB" }),
      tone: "done",
      steps,
      step: c.over < 35 ? 2 : 3,
      event: tr({ fr: "Décollé il y a", en: "Airborne for" }),
      eta: Math.min(0, q.eta),
    };
  }
  const steps = [
    tr({ fr: "Approche", en: "Approach" }),
    tr({ fr: "Finale", en: "Final" }),
    tr({ fr: "Toucher", en: "Touchdown" }),
    tr({ fr: "Freinage", en: "Rollout" }),
    tr({ fr: "Dégagement", en: "Vacate" }),
  ];
  // (in the air past its touchdown's time: no « FINAL 0:00 » held — its touchdown not seen yet, or a go-around)
  if (!c.gnd && q.eta < -5) return { label: tr({ fr: "EN L’AIR", en: "AIRBORNE" }), tone: "other", steps, step: 1, event: "", eta: null };
  if (!c.gnd)
    return q.eta > 60
      ? {
          label: tr({ fr: "APPROCHE", en: "APPROACH" }),
          tone: "other",
          steps,
          step: 0,
          event: tr({ fr: "Toucher dans", en: "Touchdown in" }),
          eta: q.eta,
        }
      : {
          label: tr({ fr: "FINALE", en: "FINAL" }),
          tone: "final",
          steps,
          step: q.eta > 3 ? 1 : 2,
          event: tr({ fr: "Toucher dans", en: "Touchdown in" }),
          eta: Math.max(0, q.eta),
        };
  return {
    label: speed > 20 ? tr({ fr: "ATTERRI", en: "LANDED" }) : tr({ fr: "DÉGAGEMENT", en: "VACATING" }),
    tone: speed > 20 ? "roll" : "done",
    steps,
    step: q.eta > -3 ? 2 : speed > 20 ? 3 : 4,
    event: tr({ fr: "Posé il y a", en: "Landed" }),
    eta: Math.min(0, q.eta),
  };
}

/** its countdown as shown: « 0:17 », « −0:12 » (since); none: « — » */
export const countdown = (s: MovementStatus) => (s.eta === null ? "—" : `${s.eta < 0 ? "−" : ""}${mmss(s.eta)}`);

/** The airport view's tag over an aircraft in the scene: its callsign, its type and status, its tone — the one filmed apart. */
export interface AirportTag {
  title: string;
  sub: string;
  tone: StatusTone | "filmed";
  /** its airline's colour (its fin's), sRGB 0…255 */
  colour: readonly [number, number, number];
}
