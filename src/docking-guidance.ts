import { t, tf } from "./i18n";

/** An approach's closing speed: at the contact [m/s], more a metre out [1/s], at most [m/s]. The Shuttle's 100 t: 3 cm/s at the contact. */
export const DOCK_PROFILE = { any: { v0: 0.08, k: 0.012, max: 3 }, shuttle: { v0: 0.03, k: 0.009, max: 0.6 } } as const;
export const dockProfile = (own?: string) => (own === "shuttle" ? DOCK_PROFILE.shuttle : DOCK_PROFILE.any);

/** Nominal axial docking profile [m/s], before the hold and alignment corrections. */
export function nominalDockClosing(along: number, own?: string): number {
  const P = dockProfile(own);
  return Math.min(P.max, P.v0 + P.k * Math.max(along, 0));
}

/** The time to the contact along the profile from `along` metres out [s]. */
export function dockContactIn(along: number, own?: string): number {
  const P = dockProfile(own);
  const knee = (P.max - P.v0) / P.k;
  const x = Math.max(along, 0);
  return Math.log1p((P.k * Math.min(x, knee)) / P.v0) / P.k + Math.max(x - knee, 0) / P.max;
}

/** The docking autopilot's phase (controller/docking.ts: the English words are its names) in the page's language. */
export function dockPhaseWords(ph: string): string {
  if (ph.endsWith(" · HOLD")) return `${t(ph.slice(0, -7))} · ${t("HOLD")}`;
  if (ph.startsWith("AROUND THE ") && ph !== "AROUND THE STATION") return tf("AROUND THE {0}", ph.slice(11));
  return ph ? t(ph) : "";
}

/** Excess closing rate against the signed command: the hub and cockpit share these limits. */
export function dockClosingMark(closing: number, asked: number): "warn" | "bad" | null {
  const excess = closing - asked;
  const speed = Math.abs(asked);
  return excess > speed * 0.5 + 0.02 ? "bad" : excess > speed * 0.25 + 0.01 ? "warn" : null;
}

/**
 * The approach's waypoints, as a visiting craft holds them on its way to the station (Dragon's Waypoint 1 at 220 m, its
 * Waypoint 2 at 20 m): the distance along the port's axis [m] and the hold there [s of the scene's time] — the crew's
 * go for the approach, then for the capture. Each only when the approach began beyond it.
 */
export const DOCK_WAYPOINTS: { along: number; hold: number; name: string }[] = [
  { along: 220, hold: 30, name: "WAYPOINT 1" },
  { along: 20, hold: 20, name: "WAYPOINT 2" },
];
