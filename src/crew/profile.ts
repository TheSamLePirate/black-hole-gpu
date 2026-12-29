// The console's profile (PLAN-VAISSEAUX K2): the craft followed chooses it — the F-35's tactical console or the
// spacecraft's, a helicopter's, a drone's — its views in their order, its strip's tiles, its theme: each craft's line in craft-table.ts.
// Pure: the snapshot in, the profile out.
import type { InstrumentSnapshot } from "../net/instruments";
import { consoleOf, type CrewProfile, PLAIN, type Strip } from "./craft-table";

export type { CrewProfile } from "./craft-table";

export type CrewView =
  | "air"
  | "dash"
  | "pfd"
  | "nd"
  | "approach"
  | "map"
  | "globe"
  | "radar"
  | "schematic"
  | "plan"
  | "telemetry"
  | "sdash"
  | "orbit"
  | "system"
  | "navball"
  | "dock"
  | "budget"
  | "eecom"
  | "timeline"
  | "rel"
  | "ground"
  | "descent"
  | "obc"
  | "command"
  | "hover"
  | "guide"
  | "launch"
  | "entry"
  | "arm"
  | "osd"
  | "walk"
  | "school"
  | "v3d";

/** The craft's profile: its line of the table (craft-table.ts), else its own word of its kind (a newer pilot's craft), else the
 *  families it opens (an older pilot's snapshot). */
export function profileOf(s: Pick<InstrumentSnapshot, "craft" | "caps" | "sys"> | null | undefined): CrewProfile {
  if (s?.craft) return consoleOf(s.craft.id)?.profile ?? (s.craft.kind === "spacecraft" ? "space" : s.craft.kind);
  if (s?.caps?.fam.includes("weapons") || s?.sys?.engine === "F135") return "jet";
  if (s?.caps?.fam.includes("space")) return "space";
  return "jet";
}

/** The console to show: his snapshot's; none — his craft left, his game paused —: the craft he left's, by its kind, else the one shown
 *  (`was`). Before 29 Dec 2026 it fell back on the F-35's: the Shuttle left for the free camera, its crew had the AP and the STOVL. */
export function profileNow(
  own: { snapshot: Parameters<typeof profileOf>[0]; kind: string } | null | undefined,
  was: CrewProfile | null,
): CrewProfile {
  if (own?.snapshot) return profileOf(own.snapshot);
  return (own && consoleOf(own.kind)?.profile) || was || "jet";
}

/** Each profile's views, in their order. */
export const PROFILE_VIEWS = Object.fromEntries(Object.entries(PLAIN).map(([k, c]) => [k, [...c.views]])) as Record<
  CrewProfile,
  CrewView[]
>;

export type TileKey =
  | "alt"
  | "speed"
  | "vz"
  | "mach"
  | "g"
  | "hdg"
  | "fuel"
  | "agl"
  | "dv"
  | "prop"
  | "pe"
  | "ap"
  | "period"
  | "next"
  | "dtau"
  | "link"
  | "hs"
  | "ring"
  | "gs"
  | "torque"
  | "nr"
  | "pack"
  | "home"
  | "armed"
  | "door"
  | "clock"
  | "tank";

export const PROFILE_TILES = Object.fromEntries(Object.entries(PLAIN).map(([k, c]) => [k, [...c.tiles]])) as Record<CrewProfile, TileKey[]>;

/** A view of another profile asked for (a link, a stored choice): the profile's first. */
export const viewIn = (p: CrewProfile, v: CrewView): CrewView => (PROFILE_VIEWS[p].includes(v) ? v : PROFILE_VIEWS[p][0]!);

type Craft = { id?: string; lands?: boolean; ring?: boolean } | null | undefined;

/** The views of the craft followed: its line of the table (craft-table.ts), else its profile's. */
export const craftViews = (p: CrewProfile, c: Craft): CrewView[] => [...(consoleOf(c?.id)?.views ?? PROFILE_VIEWS[p])];
/** Where the flight is, for its strip: climbing to orbit, in the air (its speed through it known), else as its craft's line says. */
export const stripOf = (s: Pick<InstrumentSnapshot, "sts" | "flight" | "craft"> | null | undefined): Strip | null =>
  s?.sts?.asc ? "climb" : s?.craft?.status !== "landed" && (s?.flight?.tas ?? 0) > 20 ? "air" : null;
/** The strip's tiles of the craft followed, where its flight is. */
export const craftTiles = (p: CrewProfile, c: Craft, at: Strip | null = null): TileKey[] => {
  const line = consoleOf(c?.id);
  return [...((at && line?.strips?.[at]) || line?.tiles || PROFILE_TILES[p])];
};
