// Which panel of orders stands under a view (docs/PLAN-CREW-TOUS-APPAREILS.md L1): the craft's own — an aeroplane's autopilot (the A320's
// FCU), its systems', the F-35's weapons', a spacecraft's computer —, never another craft's: before 28 Dec 2026 a helicopter had a
// spacecraft's, the Shuttle climbing the F-35's. Pure (tests/crew-coverage.test.ts).
import type { InstrumentSnapshot } from "../net/instruments";
import { consoleFor } from "./craft-table";
import type { CrewProfile, CrewView } from "./profile";

export type PanelKind = "jet" | "a320" | "jsys" | "arms" | "space" | "craft";

/** the views an aeroplane's autopilot is flown from */
const FLOWN: readonly CrewView[] = ["pfd", "dash", "nd", "approach", "guide"];

export function panelOf(
  profile: CrewProfile | null,
  view: CrewView,
  s: Pick<InstrumentSnapshot, "caps" | "fcu" | "craft"> | null | undefined,
): PanelKind | null {
  const fam = s?.caps?.fam ?? [];
  if (view === "command" || view === "obc") return null;
  // (the exercises: of every craft, a part of its own — craft/school.ts)
  if (view === "school") return "craft";
  // (a craft with a part of its own — craft/ —: its panel, under the views it has one for)
  if (profile && consoleFor(profile, s?.craft?.id).own?.includes(view)) return "craft";
  if (profile === "jet") {
    if (view === "schematic") return "jsys";
    // (the radar's: the weapons', in the F-35 only)
    if (view === "radar" || view === "air") return fam.includes("weapons") ? "arms" : null;
    return FLOWN.includes(view) ? (s?.fcu ? "a320" : "jet") : null;
  }
  // (a Ranger flying on its wings: an aeroplane's holds under its flight's views)
  if (profile === "space") return fam.includes("jet") && FLOWN.includes(view) ? "jet" : "space";
  return null;
}
