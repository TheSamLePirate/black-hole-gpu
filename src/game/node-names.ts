// What a planned burn is for, in the player's language: one table for the flight computer, the mission plan, the maps and the cockpit's
// screens (the roles' own names — « depart », « mcc » — were written on the map until 29 Dec 2026).
import { t } from "../i18n";

/** A node's role (system/our-plan.ts, system/iss-plan.ts) as said to the player; null: a role without a name of its own. */
export function nodeName(role: string | undefined | null): string | null {
  switch (role) {
    case "depart":
      return t("Departure");
    case "circ":
      return t("Circularization");
    case "mcc":
      return t("Course correction");
    case "capture":
      return t("Capture");
    case "mccReturn":
      return t("Return correction");
    case "captureHome":
      return t("Capture home");
    case "arrive":
      return t("Arrival");
    case "deorbit":
      return t("Deorbit burn");
    case "brake":
      return t("Braking");
    default:
      return null;
  }
}
