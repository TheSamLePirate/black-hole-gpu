// What the F-35's fusion makes of a track (docs/PLAN-GUERRE-AAA.md W14b — the PCD's TRK page): its sources named, a quality from them —
// the more sensors and the fresher, the better —, whether it is identified. Pure: from the picture's bits (radar/picture.ts SENSOR).

import { SENSOR } from "../radar/picture";

/** The sources, as the page names them, in their order. */
export const SOURCES: { bit: number; name: string; weight: number }[] = [
  { bit: SENSOR.RADAR, name: "R", weight: 45 },
  { bit: SENSOR.EOTS, name: "EO", weight: 30 },
  { bit: SENSOR.DAS, name: "DAS", weight: 20 },
  { bit: SENSOR.DATALINK, name: "DL", weight: 30 },
  { bit: SENSOR.TCAS, name: "TC", weight: 15 },
  { bit: SENSOR.AIS, name: "AIS", weight: 15 },
  { bit: SENSOR.BRIEF, name: "BR", weight: 10 },
];

/** A track's sources' names. */
export const sourcesOf = (bits: number) => SOURCES.filter((s) => bits & s.bit).map((s) => s.name);

/**
 * A track's quality, 0…100: its sources' weights summed (capped), a measure carried on (coast) losing half and more with its age (a
 * third each 10 s), a track no sensor of ours holds now — known only by the datalink or a brief — kept lower.
 */
export function trackQuality(bits: number, state: string, age: number | null): number {
  let q = 0;
  for (const s of SOURCES) if (bits & s.bit) q += s.weight;
  q = Math.min(100, q);
  if (state === "coast") q *= 0.5 * 0.67 ** Math.max(0, (age ?? 0) / 10);
  if (!(bits & (SENSOR.RADAR | SENSOR.EOTS | SENSOR.DAS))) q = Math.min(q, 60);
  return Math.round(q);
}

/** Identified: its IFF known otherwise than as unknown (an answer, the datalink, a transponder, a brief). */
export const identified = (iff: string) => iff !== "unknown";
