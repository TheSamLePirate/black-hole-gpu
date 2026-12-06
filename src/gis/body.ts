// The GIS viewer's planetary bodies (docs/PLAN-GIS-LUNE-MARS-AAA.md LM0): one authority for each body's figure (equatorial
// radius [m] and flattening), read from solar.ts and ellipsoid.ts — the exact sphere or ellipsoid the renderer draws and
// `bodyFixedOf` places on, so the drape, 3D models, marks, framing and geodesic measures agree to the millimetre. Pure.

import { flatteningOf } from "../system/ellipsoid";
import { M_METRES, solarBody } from "../system/solar";

export type GisBody = "earth" | "moon" | "mars";
export const GIS_BODIES: readonly GisBody[] = ["earth", "moon", "mars"];

export const isGisBody = (v: unknown): v is GisBody => v === "earth" || v === "moon" || v === "mars";

export interface BodyFigure {
  id: GisBody;
  /** equatorial radius [m] */
  a: number;
  /** flattening (0 for a sphere) */
  f: number;
}

const FIGURES: Record<GisBody, BodyFigure> = {
  earth: { id: "earth", a: solarBody("earth")!.radius * M_METRES, f: flatteningOf("earth") },
  moon: { id: "moon", a: solarBody("moon")!.radius * M_METRES, f: flatteningOf("moon") },
  mars: { id: "mars", a: solarBody("mars")!.radius * M_METRES, f: flatteningOf("mars") },
};

/** The body's figure [m, flattening] as the renderer and geodesy use it (Earth by default). */
export function bodyFigure(body: GisBody = "earth"): BodyFigure {
  return FIGURES[body] ?? FIGURES.earth;
}

/** The authalic sphere's radius [m] (same surface area as the ellipsoid; equals `a` for a sphere). */
export function authalicRadius(fig: BodyFigure): number {
  if (fig.f === 0) return fig.a;
  const e2 = fig.f * (2 - fig.f);
  const e = Math.sqrt(e2);
  return fig.a * Math.sqrt((1 + ((1 - e2) / (2 * e)) * Math.log((1 + e) / (1 - e))) / 2);
}

/** Sketch source id for a body: `"sketch"` on Earth (backwards-compatible with saved projects), `"sketch:<bodyId>"` elsewhere. */
export const sketchSourceOf = (body: GisBody = "earth") => (body === "earth" ? "sketch" : `sketch:${body}`);
