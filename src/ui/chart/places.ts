// The Moon's and Mars's names on the chart (docs/PLAN-CARTES-AAA.md C7): their files carry none. The wide places from afar, the small ones
// close in, the landing sites from a continent's view. Without the simulator's dictionaries: the crew's console writes them too.
import { mercX, mercY } from "../../chart/mercator";
import type { ChartLabel } from "../../chart/paint";
import { planetaryNames } from "../../gis/planetary-places";

export const placesOf = (body: "moon" | "mars"): ChartLabel[] =>
  planetaryNames(body).map((p) => ({
    k: p.kind === "landing" ? "town" : p.diamKm > 700 ? "country" : p.diamKm > 250 ? "state" : "village",
    text: p.name,
    x: mercX(p.lon),
    y: mercY(p.lat),
    rank: p.kind === "landing" ? 62 : Math.max(0, 110 - 14 * Math.log2(Math.max(p.diamKm, 1) + 1)),
  }));
