// The HUD's view-model: what the instruments show, from the frame's figures — pure, shared by the
// HUD (its tapes, its ball) and the cockpit's screens, tested on its own. The mode decides the speed's
// reference: in the air and on the ground the surface's (or the air's), in space the body's, the
// target's on demand — a craft standing on the pad no longer reads the Earth's turn as its speed.

import type { FlightInfo } from "../../controller/telemetry";
import type { FlightPhase } from "../../game/phase";
import { BODY_NAMES } from "../../targeting";
import { C_MPS } from "../../units";
import { isSpacecraft } from "../../vessels";
import { t, tf } from "../../i18n";

/** The markers' and the speed's frame: the orbit's, the surface's, the target's, the hole's. */
export type HudMode = "ORB" | "SRF" | "TGT" | "KERR";

type ModeInput = Pick<FlightInfo, "speedMode" | "region" | "landed" | "surface" | "air">;

export function hudMode(i: ModeInput, phase?: FlightPhase | null): HudMode {
  if (i.speedMode === "target") return "TGT";
  if (i.region === "hole") return "KERR";
  if (phase) {
    if (phase.mode === "landed") return "SRF";
    if (phase.stage && (["air", "entry", "approach", "ground"] as const).includes(phase.stage as "air")) return "SRF";
    return "ORB";
  }
  // (no phase known — a cockpit screen drawn alone —: from the figures)
  return i.landed || i.surface?.landed || i.air?.inAir ? "SRF" : "ORB";
}

export interface ShownSpeed {
  /** the speed [c] */
  v: number;
  /** what it is relative to, in words */
  ref: string;
  mode: HudMode;
}

/** What the height is read from: the ground's figures, and the orbit's (game/status.ts, added by the page). */
interface HeightInput {
  surface: { alt: number } | null;
  status?: { altKm: number; kerr?: unknown } | null;
}

/**
 * The height shown in figures (the mission strip, the status card): over the ground near it — the altitude scale's own, said
 * « ground » —, else over the body's mean radius. A Ranger 1.3 km over the Moon's ground read −0.6 km on its card, 29 Dec 2026.
 */
export function shownHeight(i: HeightInput & Pick<FlightInfo, "vessel">): { m: number; ground: boolean } {
  const st = i.status;
  const sf = i.surface;
  if (sf && isSpacecraft(i.vessel) && nearGround(i)) return { m: Math.max(sf.alt, 0), ground: true };
  return { m: (st?.altKm ?? Number.NaN) * 1e3, ground: false };
}

/** Near a ground, its figures shown instead of the orbit's (a giant has none: its surface's height infinite). */
export function nearGround(i: HeightInput): boolean {
  const st = i.status;
  return !!i.surface && Number.isFinite(i.surface.alt) && (!st || !!st.kerr || !Number.isFinite(st.altKm) || st.altKm < 50);
}

type SpeedInput = ModeInput & Pick<FlightInfo, "speed" | "target" | "ref">;

export function shownSpeed(i: SpeedInput, phase?: FlightPhase | null): ShownSpeed {
  const mode = hudMode(i, phase);
  const name = (b: string | null) => (b ? ((BODY_NAMES as Record<string, string>)[b] ?? b) : "");
  if (mode === "TGT") return { v: i.speed, ref: tf("rel. {0} (target)", name(i.target)), mode };
  if (mode === "SRF") {
    // (through the air while flying in it; over the ground standing on it — a craft parked in the wind read
    // the wind as its speed —, or below the air)
    const parked = !!(i.landed || i.surface?.landed);
    if (!parked && i.air?.inAir && Number.isFinite(i.air.speed)) return { v: i.air.speed / C_MPS, ref: t("air"), mode };
    const sf = i.surface;
    if (sf && Number.isFinite(sf.vHor)) return { v: Math.hypot(sf.vHor, sf.vVert) / C_MPS, ref: t("ground"), mode };
  }
  return { v: i.speed, ref: i.ref ? tf("rel. {0}", name(i.ref)) : t("rel. ZAMO"), mode };
}
