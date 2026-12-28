// A crew console's post on an aircraft (docs/PLAN-CREW-COCKPIT.md CK1 — Sam: « plusieurs tablettes », « une interface secondaire voire
// tertiaire »): each tablet one post — pilot 2, navigator, systems, weapons, fleet, radio —, its own views first, and the view its
// flight's phase calls for (on the ground, the take-off, the cruise, a fight, the approach), proposed by itself and changed when the phase
// changes (the crew's own choice kept until then). Pure: the snapshot in, the phase and the views out.

import type { InstrumentSnapshot } from "../net/instruments";
import { unpackBits } from "../net/picture";
import type { CrewView } from "./profile";
import type { StationId } from "./station";

export type FlightPhase = "ground" | "takeoff" | "cruise" | "combat" | "approach";

export interface JetPost {
  /** its first views, in their order — the craft's others after them (Sam, 28 Dec 2026: a post changes the welcome and the order only) */
  views: CrewView[];
  /** the view each phase calls for */
  phase: Record<FlightPhase, CrewView>;
}

/** The aircraft's posts: what each looks at, by phase. A ground station (FLIGHT, CAPCOM…) on an aircraft: every view, the air picture. */
export const JET_POSTS: Partial<Record<StationId, JetPost>> = {
  copilot: {
    views: ["pfd", "nd", "approach", "v3d", "plan", "air", "map", "dash", "command"],
    phase: { ground: "dash", takeoff: "pfd", cruise: "nd", combat: "air", approach: "approach" },
  },
  nav: {
    views: ["plan", "nd", "map", "approach", "globe", "air"],
    phase: { ground: "plan", takeoff: "nd", cruise: "plan", combat: "map", approach: "approach" },
  },
  engineer: {
    views: ["schematic", "dash", "telemetry", "pfd", "obc"],
    phase: { ground: "schematic", takeoff: "dash", cruise: "schematic", combat: "schematic", approach: "dash" },
  },
  weapons: {
    views: ["air", "radar", "map", "command", "nd"],
    phase: { ground: "radar", takeoff: "radar", cruise: "radar", combat: "air", approach: "radar" },
  },
  fleet: {
    views: ["command", "map", "air", "v3d", "radar", "plan"],
    phase: { ground: "command", takeoff: "command", cruise: "command", combat: "air", approach: "map" },
  },
  radio: {
    views: ["map", "nd", "command", "approach"],
    phase: { ground: "map", takeoff: "map", cruise: "map", combat: "map", approach: "approach" },
  },
};

/**
 * The flight's phase from the pilot's snapshot: on the ground (under 3 m over it, slow), a fight (the weapons live, a hostile known), the approach (an ILS
 * flown, or under 1 500 m over the ground coming down gear out), the take-off (under 600 m over the ground climbing gear out, or just off
 * the ground), else the cruise.
 */
export function phaseOf(
  s: Pick<InstrumentSnapshot, "flight" | "metrics" | "arms" | "ils" | "sys" | "radar" | "tracks" | "pic"> | null | undefined,
): FlightPhase {
  if (!s) return "cruise";
  const agl = s.flight?.agl ?? Number.POSITIVE_INFINITY;
  const spd = s.metrics.speed ?? 0;
  const vz = s.metrics.vz ?? 0;
  const gear = s.sys?.gearDown ?? false;
  if (agl < 3 && spd < 40) return "ground";
  // (a fight: the weapons live and a hostile known — a room's free fight with no foe about is no fight)
  // (the hostiles: the radar's, the fight's tracks, the tactical picture's rows — whichever the snapshot carries)
  const hostile =
    (s.radar?.contacts ?? []).some((k) => k.iff === "hostile") ||
    (s.tracks ?? []).some((t) => t.side === "hostile") ||
    (s.pic?.r ?? []).some((row) => unpackBits(row[8] ?? 0).side === "hostile");
  if (s.arms?.live && hostile) return "combat";
  if ((s.ils?.phase && s.ils.phase !== "off" && s.ils.phase !== "idle") || (agl < 1500 && gear && vz < -1)) return "approach";
  if (agl < 600 && (gear || agl < 30) && vz >= -1) return "takeoff";
  return "cruise";
}

/** Every view the console has, the post's own first, in its order (an unknown post: as they are). */
export function postViews(id: StationId, have: CrewView[]): CrewView[] {
  const first = (JET_POSTS[id]?.views ?? []).filter((v) => have.includes(v));
  return [...first, ...have.filter((v) => !first.includes(v))];
}

/** The view a post's phase calls for (null: an unknown post — the console's own choice). */
export function phaseView(id: StationId, phase: FlightPhase): CrewView | null {
  return JET_POSTS[id]?.phase[phase] ?? null;
}
