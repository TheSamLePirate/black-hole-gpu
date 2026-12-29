// What the HUD shows in each phase of the flight: one matrix, phase × element. In orbit the bank
// scale and the air data have nothing to say; on the final approach the orbital marks, the future and
// the burn clutter the runway; on the ground or docking the horizon and the future are noise. The
// player's switches (Settings › HUD aids) and the density key (²) still apply on top: an element is
// drawn when the phase, the switch and the data all allow it.

import type { HudKind } from "../../game/hudkind";
import type { FlightPhase, Stage } from "../../game/phase";

export type HudItem =
  | "horizon"
  | "heading"
  | "bank"
  | "markers"
  | "edge"
  | "future"
  | "path"
  | "impact"
  | "runway"
  | "hover"
  | "relativity"
  | "burn"
  | "dock"
  | "airData";

const ALL: HudItem[] = [
  "horizon",
  "heading",
  "bank",
  "markers",
  "edge",
  "future",
  "path",
  "impact",
  "runway",
  "hover",
  "relativity",
  "burn",
  "dock",
  "airData",
];

/** The elements each stage leaves out (everything else may show). */
const OUT: Record<Stage, HudItem[]> = {
  // (a craft in space about a world: no bank, no air data, no runway)
  orbit: ["bank", "airData", "runway", "hover", "relativity"],
  suborbital: ["bank", "airData", "hover", "relativity"],
  escape: ["bank", "airData", "runway", "hover", "relativity"],
  space: ["bank", "airData", "runway", "hover", "relativity"],
  // (in the air, entering it: the flight's own — the orbit's burns and the hole's clocks aside)
  air: ["relativity", "burn", "dock"],
  entry: ["relativity", "burn", "dock", "hover"],
  // (the final: the runway, the path vector, the air — nothing of the orbit)
  approach: ["markers", "future", "path", "impact", "relativity", "burn", "dock", "hover"],
  // (landed: where one is and which way one faces)
  ground: ["bank", "markers", "future", "path", "impact", "relativity", "burn", "airData", "dock"],
  // (docking, its autopilot flying it to the port: the port, the drift — no horizon, no future)
  docking: ["horizon", "heading", "bank", "future", "path", "impact", "runway", "hover", "relativity", "airData", "burn"],
  // (about the hole, in the throat: no world, so no horizon, heading, bank or air)
  kerr: ["horizon", "heading", "bank", "runway", "hover", "airData", "dock"],
  throat: ["horizon", "heading", "bank", "runway", "hover", "airData", "dock"],
};

/** Every element shown (no phase known yet: nothing withheld). */
const EVERYTHING = Object.fromEntries(ALL.map((k) => [k, true])) as Record<HudItem, boolean>;

/** The elements the phase lets the HUD draw. */
export function hudShown(p: FlightPhase | null): Record<HudItem, boolean> {
  // (docked: flown as before, the assembly with it — the approach of the port is over. Until 29 Dec 2026 the docking's own sorting stayed: the
  // Endurance, a Ranger at its port nearly always, had no RELATIVITY box by Gargantua, no horizon nor path about a world)
  const stage = p?.mode === "docked" ? (p.at ?? "docking") : p?.mode === "landed" ? "ground" : p?.stage;
  if (!stage) return EVERYTHING;
  const out = new Set(OUT[stage]);
  return Object.fromEntries(ALL.map((k) => [k, !out.has(k)])) as Record<HudItem, boolean>;
}

/** What each of the three HUDs leaves out (game/hudkind.ts): the atmosphere's the orbit's and the hole's, the
 *  space's the air and the ground, the approach's the orbit's. */
const KIND_OUT: Record<HudKind, HudItem[]> = {
  atmo: ["relativity", "burn", "dock", "hover"],
  space: ["airData", "runway", "hover", "bank"],
  approach: ["markers", "future", "path", "burn", "relativity", "dock"],
};

/** The elements the phase and the HUD's kind both let it draw. */
export function hudShownFor(p: FlightPhase | null, kind: HudKind | null): Record<HudItem, boolean> {
  const shown = hudShown(p);
  if (!kind) return shown;
  const out = new Set(KIND_OUT[kind]);
  return Object.fromEntries(ALL.map((k) => [k, shown[k] && !out.has(k)])) as Record<HudItem, boolean>;
}
