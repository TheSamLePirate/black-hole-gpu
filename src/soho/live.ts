// SOHO's picture at any date of its life, from the Helioviewer Project's API (https://api.helioviewer.org — ESA/NASA; images courtesy
// of the SOHO/EIT, SOHO/LASCO and SOHO/MDI consortia): the address of the picture nearest a date. The page shows it as an image — its
// answers carry no CORS header, so its own instant cannot be read: the page says « nearest ».
import type { SohoLayer } from "./images";

export interface LiveLayer {
  id: SohoLayer;
  /** Helioviewer's source */
  source: number;
  /** its side on the sky [arcsec] */
  field: number;
  /** its first and last pictures (null: still taken) [UTC ms] */
  from: number;
  to: number | null;
}
const EIT = { field: 2700, from: Date.UTC(1996, 0, 15, 20), to: null };
export const LIVE_LAYERS: readonly LiveLayer[] = [
  { id: "mdiInt", source: 7, field: 2200, from: Date.UTC(1996, 4, 1), to: Date.UTC(2011, 3, 12) },
  { id: "mdiMag", source: 6, field: 2200, from: Date.UTC(1996, 4, 1), to: Date.UTC(2011, 3, 12) },
  { id: "eit304", source: 3, ...EIT },
  { id: "eit171", source: 0, ...EIT },
  { id: "eit195", source: 1, ...EIT },
  { id: "eit284", source: 2, ...EIT },
  { id: "c2", source: 4, field: 12186, from: Date.UTC(1996, 3, 1), to: null },
  { id: "c3", source: 5, field: 57344, from: Date.UTC(1996, 3, 1), to: null },
];
export const liveLayer = (id: string): LiveLayer | null => LIVE_LAYERS.find((l) => l.id === id) ?? null;

/** While it was lost its instruments were off, and on their way back: 25 June – 13 October 1998; 21 December 1998 – 2 February 1999 */
const OFF: readonly [number, number][] = [
  [Date.UTC(1998, 5, 25, 4), Date.UTC(1998, 9, 13)],
  [Date.UTC(1998, 11, 21), Date.UTC(1999, 1, 2)],
];
/** Why there is no picture of a layer then: before it began, after it ended, while it was off — or null: there is one. */
export function noPicture(l: LiveLayer, ms: number): "before" | "after" | "off" | null {
  if (ms < l.from) return "before";
  if (l.to !== null && ms > l.to) return "after";
  return OFF.some(([a, b]) => ms > a && ms < b) ? "off" : null;
}
/** The hour a picture is asked for: one picture for every date within it (the page asks again only past it) */
export const liveHour = (ms: number) => Math.round(ms / 3600e3) * 3600e3;
const PX = 1024;
/** The picture nearest a date: its address (null: none then) */
export function liveUrl(l: LiveLayer, ms: number): string | null {
  if (noPicture(l, ms)) return null;
  const date = `${new Date(liveHour(ms)).toISOString().slice(0, 19)}Z`;
  return (
    `https://api.helioviewer.org/v2/takeScreenshot/?imageScale=${(l.field / PX).toFixed(4)}&layers=[${l.source},1,100]&date=${date}` +
    `&x0=0&y0=0&width=${PX}&height=${PX}&display=true&watermark=false`
  );
}
