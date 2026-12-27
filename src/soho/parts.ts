// SOHO's parts: one table read by the model's builder (scripts/build-soho-model.ts), its renderer (soho/renderer.ts) and the visit
// (labels, exploded view, close-ups). In the probe's own frame, metres: x to the Sun, z its upright, y along its arrays; the
// origin near its centre of mass (the service module's floor at x = FLOOR).
//
// Where each instrument sits: the labelled drawing of ISSI SR-002 (2002) p. vi and the exploded view of ESA Bulletin 84 (1995), set
// against the photographs of its integration (seen from the Sun, clockwise: UVCS, LASCO, SUMER, MDI, star trackers, CDS). Which
// of its ±z sides is CDS's is not settled by them: +z here.

import type { Vec3 } from "../physics";

/** the service module's floor [m] */
export const FLOOR = -1.35;

export const SOHO_PARTS = [
  "svm",
  "plm",
  "osr",
  "uvcs",
  "eit",
  "cds",
  "lasco",
  "sumer",
  "mdi",
  "golf",
  "virgo",
  "celias",
  "costep",
  "erne",
  "swanP",
  "swanM",
  "startrackers",
  "thrusters",
  "hgaBase",
  "hga",
  "yokeP",
  "innerP",
  "outerP",
  "yokeM",
  "innerM",
  "outerM",
  "lga",
  "adapter",
  "centaur",
] as const;
export type SohoPart = (typeof SOHO_PARTS)[number];
export const partIndex = (p: SohoPart) => SOHO_PARTS.indexOf(p);

/** Each part's centre — its label's place — and the way it leaves in the exploded view [m]. */
export const SOHO_LAYOUT: Record<SohoPart, { at: Vec3; out: Vec3 }> = {
  svm: { at: [FLOOR + 0.5, 0, 1.3], out: [0, 0, 0] },
  plm: { at: [FLOOR + 1.9, 0, 0], out: [1.1, 0, 0] },
  osr: { at: [FLOOR + 3.12, -0.3, -0.35], out: [3.0, 0, 0] },
  uvcs: { at: [FLOOR + 2.4, 1.18, -0.1], out: [1.4, 1.7, -0.1] },
  eit: { at: [FLOOR + 2.9, 0.98, 0.52], out: [1.5, 1.1, 0.9] },
  cds: { at: [FLOOR + 2.2, 0.0, 1.14], out: [1.3, 0.15, 1.8] },
  lasco: { at: [FLOOR + 2.3, 0.42, -1.08], out: [1.4, 0.55, -1.8] },
  sumer: { at: [FLOOR + 2.3, -0.5, -1.08], out: [1.3, -0.75, -1.8] },
  mdi: { at: [FLOOR + 2.35, -1.06, 0.12], out: [1.3, -1.8, 0.15] },
  golf: { at: [FLOOR + 2.45, -1.04, -0.36], out: [1.5, -1.6, -0.75] },
  virgo: { at: [FLOOR + 3.13, 0.05, 0.06], out: [3.6, 0, 0] },
  celias: { at: [FLOOR + 2.8, 0.62, 0.95], out: [2.0, 0.85, 1.3] },
  costep: { at: [FLOOR + 2.82, -0.95, 0.56], out: [2.1, -1.3, 0.85] },
  erne: { at: [FLOOR + 2.45, -0.72, 0.92], out: [1.6, -1.0, 1.35] },
  swanP: { at: [FLOOR + 1.28, 0.86, 1.28], out: [0.7, 0.75, 1.15] },
  swanM: { at: [FLOOR + 1.28, -0.86, -1.28], out: [0.7, -0.75, -1.15] },
  startrackers: { at: [FLOOR + 1.98, -0.66, 1.12], out: [0.9, -0.95, 1.2] },
  thrusters: { at: [FLOOR + 1.45, 1.0, 1.05], out: [0.45, 0, 0] },
  hgaBase: { at: [FLOOR - 0.2, 0, 0], out: [-0.8, 0, 0] },
  hga: { at: [FLOOR - 0.42, 0, 0], out: [-1.3, 0, 0] },
  yokeP: { at: [FLOOR + 0.1, 1.68, 0], out: [0, 0.5, 0] },
  innerP: { at: [FLOOR + 0.1, 2.6, 0], out: [0, 0.8, 0] },
  outerP: { at: [FLOOR + 0.1, 4.0, 0], out: [0, 1.2, 0] },
  yokeM: { at: [FLOOR + 0.1, -1.68, 0], out: [0, -0.5, 0] },
  innerM: { at: [FLOOR + 0.1, -2.6, 0], out: [0, -0.8, 0] },
  outerM: { at: [FLOOR + 0.1, -4.0, 0], out: [0, -1.2, 0] },
  lga: { at: [FLOOR + 0.12, 0.35, 1.8], out: [0, 0, 0.6] },
  adapter: { at: [FLOOR - 0.12, 0.6, 0], out: [-0.4, 0, 0] },
  centaur: { at: [FLOOR - 4.6, 0, 0], out: [-4, 0, 0] },
};

/** How far the Centaur's engines reach from the origin [m] */
export const CENTAUR_REACH = 12.6;
/** The arrays' hinges: along z, on each side at y = ±(yoke, inner, outer) [m] */
export const ARRAY = { x: FLOOR + 0.1, yoke: 1.36, inner: 1.86, outer: 3.33, tip: 4.75, halfZ: 1.32 };
/** Its antenna's pivot (the dish turns about it), the dish's radius [m] */
export const HGA = { pivot: [FLOOR - 0.34, 0, 0] as Vec3, r: 0.4 };

/** The surfaces the shader knows (soho.wgsl) */
export const KIND = {
  blackMli: 0,
  copperMli: 1,
  silverMli: 2,
  osr: 3,
  cells: 4,
  arrayBack: 5,
  aluminium: 6,
  white: 7,
  black: 8,
  glass: 9,
  gold: 10,
  titanium: 11,
  cable: 12,
  alodine: 13,
  foam: 14,
  bell: 15,
  /** the launcher's: thin steel, frosted where the oxygen is; painted corrugations */
  steel: 16,
  ribbed: 17,
} as const;
