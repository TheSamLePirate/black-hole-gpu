// A monument of the world's (docs/MONUMENTS.md): what the build needs to make it, set it and say where it comes from.
import type { Mesh } from "./mesh";

export interface MonumentSpec {
  id: string;
  /** its names: English (the KML's), French */
  name: string;
  nameFr: string;
  /** its city and country, English */
  place: string;
  wikidata: string;
  /** the OSM footprint it is set on ("way/123", "relation/45") — absent: `at` */
  osm?: string;
  /** its place without a footprint [deg, WGS84] (and with one: only checked against it, 150 m) */
  at: { lat: number; lon: number };
  /** the heading [deg, clockwise from north] when fixed (a round footprint, a model without a long axis): else from the footprint */
  heading?: number;
  /** the real front's bearing, approached [deg]: picks the half-turn of a heading read on the footprint (the model's front is +y) */
  front?: number;
  /** the model's points that make its footprint: those between these heights [m] (default: all) — the part OSM maps */
  fitZ?: [number, number];
  /** its documented height over its ground [m] — the model's is compared with it */
  height: number;
  /** the documented dimensions the model follows, and where they come from */
  sources: string;
  /** what is approached or left out */
  limits: string;
  /** the buildings under it: masked (default), `off`, or only those under its foot (`foot`) */
  mask?: "off" | "foot";
  /** an open-licence model it is made from (assets/monument-sources/<source>.glb and its .json: title, author, licence) — absent:
   * modelled from its dimensions alone */
  source?: string;
  /** the most triangles it may have (default 60 000) */
  budget?: number;
  build(M: Mesh): void | Promise<void>;
}
