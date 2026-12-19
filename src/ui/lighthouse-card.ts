// The lighthouse's card (docs/PLAN-PHARES-AAA.md PH7): what the GIS panel shows when a lighthouse's tower is clicked in the view,
// when __bh.lighthouses.card or TARS opens it — its lights in notation and in words, their ranges, its tower, from the eye, its
// sources and their licence. Pure: a summary (world/lighthouses/api.ts) in, the card's lines out; the panel draws them.

import { t, tf } from "../i18n";
import { type Character, characterOf, type LightColour, type LightKind } from "../world/lighthouses/character";
import { LIGHTHOUSES_ATTRIBUTION } from "../world/lighthouses/format";
import type { LighthouseInfo } from "../world/lighthouses/api";

/** what __bh.lighthouses.info gives: the summary, and from the eye */
export type LighthouseCardInfo = LighthouseInfo;

export interface LighthouseCardView {
  id: string;
  title: string;
  rows: [string, string][];
  /** each sector: its colour and bearings (from seaward, as the lists of lights give them) */
  sectors: string[];
  /** (PH6) a heritage tower's sources */
  heritage: string[];
  /** where each field comes from */
  sources: string;
  links: { label: string; url: string }[];
  attribution: string;
}

const KIND: Record<LightKind, string> = {
  F: "fixed",
  Fl: "flashing",
  LFl: "long-flashing",
  Q: "quick",
  VQ: "very quick",
  UQ: "ultra-quick",
  IQ: "interrupted quick",
  IVQ: "interrupted very quick",
  IUQ: "interrupted ultra-quick",
  Iso: "isophase",
  Oc: "occulting",
  Mo: "Morse",
  FFl: "fixed and flashing",
  Dark: "dark",
};
const COLOUR: Record<LightColour, string> = {
  W: "white",
  R: "red",
  G: "green",
  Y: "yellow",
  Bu: "blue",
  Vi: "violet",
  Or: "orange",
  Am: "amber",
};

const colourWord = (c: LightColour) => t(COLOUR[c]);

/** A light's character in words: « Flashing, groups of 2, white, every 10 s ». */
export function characterWords(c: Character): string {
  const parts: string[] = [];
  let kind = t(KIND[c.kind]);
  if (c.then) kind = `${kind} + ${t(KIND[c.then])}`;
  parts.push(kind.charAt(0).toUpperCase() + kind.slice(1));
  if (c.groups.length > 1 || (c.groups[0] ?? 1) > 1) parts.push(tf("groups of {0}", c.groups.join("+")));
  if (c.morse) parts.push(tf("letter {0}", c.morse));
  if (c.colours.length) parts.push(c.colours.map(colourWord).join(c.alternating ? ` ${t("alternating with")} ` : ", "));
  if (c.kind !== "F" && c.kind !== "Dark" && c.period > 0) parts.push(tf("every {0} s", +c.period.toFixed(2)));
  return parts.join(", ");
}

const deg = (x: number) => `${String(Math.round(((x % 360) + 360) % 360)).padStart(3, "0")}°`;
const nmiKm = (nmi: number) => `${nmi} M (${(nmi * 1.852).toFixed(0)} km)`;

/** The card's lines of a lighthouse. */
export function lighthouseCardView(s: LighthouseCardInfo): LighthouseCardView {
  const rows: [string, string][] = [];
  const seen = new Set<string>();
  for (const L of s.lights) {
    if (seen.has(L.character)) continue;
    seen.add(L.character);
    const c = characterOf(L.character);
    rows.push([t("Light character"), c ? `${L.character} — ${characterWords(c)}` : L.character]);
  }
  if (!s.lights.length) rows.push([t("Light character"), t("none known")]);
  const ranges = [...new Set(s.lights.map((L) => L.range).filter((r): r is number => r != null))].sort((a, b) => b - a);
  if (ranges.length) rows.push([t("Nominal range"), ranges.map(nmiKm).join(", ")]);
  else if (s.lights.length) rows.push([t("Nominal range"), t("unknown (assumed from the light)")]);
  rows.push([t("Focal height"), `${s.focal} m ${t("above the sea")}${s.focalKnown ? "" : ` (${t("estimated")})`}`]);
  rows.push([t("Tower height"), `${s.height} m`]);
  rows.push([t("State"), s.lit ? t("in service") : t("out of service (or no light known)")]);
  if (s.heritage) rows.push([t("Tower"), tf("{0}, modelled from its sources", s.heritage.year)]);
  else if (s.year) rows.push([t("Year"), String(s.year)]);
  if (s.shape) rows.push([t("Shape"), s.shape]);
  if (s.colours) rows.push([t("Tower colours"), s.colours.replace(/;/g, ", ")]);
  if (s.fromEye) {
    const E = s.fromEye;
    rows.push([t("From here"), `${(E.d / 1000).toFixed(E.d < 10_000 ? 1 : 0)} km`]);
    if (E.facing) rows.push([t("Light facing here"), E.facing]);
    rows.push([t("Over the horizon up to"), `${E.geographicKm} km`]);
    if (E.luminousKm != null) rows.push([t("Its light seen, in this visibility, up to"), `${E.luminousKm} km`]);
  }
  const sectors: string[] = [];
  for (const L of s.lights) {
    if (!L.sector) continue;
    const cols = [...L.colours.matchAll(/Bu|Vi|Or|Am|[WRGY]/g)].map((m) => colourWord(m[0] as LightColour)).join("/");
    sectors.push(`${L.obscured ? t("obscured") : cols} ${deg(L.sector[0])}–${deg(L.sector[1])}`);
  }
  const links: { label: string; url: string }[] = [];
  if (s.osm) links.push({ label: "OpenStreetMap", url: s.osm });
  if (s.wikidata) links.push({ label: `Wikidata ${s.wikidata}`, url: `https://www.wikidata.org/wiki/${s.wikidata}` });
  return {
    id: s.id,
    title: s.name || t("Lighthouse"),
    rows,
    sectors,
    heritage: s.heritage?.sources ?? [],
    sources: tf(
      "Position: {0} · light: {1} · height: {2} · focal: {3}",
      s.sources.position,
      s.sources.light,
      s.sources.height,
      s.sources.focal,
    ),
    links,
    attribution: LIGHTHOUSES_ATTRIBUTION,
  };
}
