// PH7 — the lighthouse's card (src/ui/lighthouse-card.ts) from the shipped base: the Créac'h's light in notation and in words, its
// range in nautical miles and km, its tower modelled from its sources; a sectored light's sectors, the obscured one named;
// witnesses: a light without sectors lists none, a lighthouse without a light says so, an unknown range is not invented.

import { describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { characterWords, lighthouseCardView } from "../src/ui/lighthouse-card";
import { summary } from "../src/world/lighthouses/api";
import { characterOf } from "../src/world/lighthouses/character";
import type { LighthouseRec } from "../src/world/lighthouses/format";
import { readLighthouse } from "../src/world/lighthouses/tiles";

const DIR = `${import.meta.dir}/../assets/lighthouses/v1/`;
const base: LighthouseRec[] = [];
for (const f of readdirSync(DIR)) if (/^t-?\d+_-?\d+\.json$/.test(f)) base.push(...(await Bun.file(DIR + f).json()).items);
const row = (v: ReturnType<typeof lighthouseCardView>, k: string) => v.rows.find((r) => r[0] === k)?.[1];

describe("PH7 the lighthouse's card", () => {
  test("a light's character in words", () => {
    expect(characterWords(characterOf("Fl(2) W 10s")!)).toBe("Flashing, groups of 2, white, every 10 s");
    expect(characterWords(characterOf("F R")!)).toBe("Fixed, red");
    const oc = characterWords(characterOf("Oc(3) WRG 12s")!);
    expect(oc).toContain("Occulting");
    expect(oc).toContain("groups of 3");
    expect(oc).toContain("every 12 s");
  });

  test("the Créac'h: its light, its range in nmi and km, its focal height, its tower modelled from its sources, its links", () => {
    const v = lighthouseCardView(summary(readLighthouse(base.find((r) => r.w === "Q1272235")!)));
    expect(v.title).toBe("Phare du Créac'h");
    expect(row(v, "Light character")).toBe("Fl(2) W 10s — Flashing, groups of 2, white, every 10 s");
    expect(row(v, "Nominal range")).toBe("32 M (59 km)");
    expect(row(v, "Tower")).toMatch(/^1863, modelled from its sources$/);
    expect(v.heritage.length).toBeGreaterThan(0);
    expect(v.links.some((l) => l.url === "https://www.wikidata.org/wiki/Q1272235")).toBe(true);
    expect(v.attribution).toContain("ODbL");
  });

  test("a sectored light lists its sectors, the obscured one named; one without sectors lists none", () => {
    const rec = base.find((r) => (r.L?.length ?? 0) >= 3 && r.L!.some((x) => x.x) && r.L!.some((x) => x.a && !x.x))!;
    const v = lighthouseCardView(summary(readLighthouse(rec)));
    expect(v.sectors.length).toBe(rec.L!.filter((x) => x.a).length);
    expect(v.sectors.some((s) => s.startsWith("obscured "))).toBe(true);
    expect(v.sectors.every((s) => /\d{3}°–\d{3}°$/.test(s))).toBe(true);
    const plain = base.find((r) => r.L?.length === 1 && !r.L[0]!.a)!;
    expect(lighthouseCardView(summary(readLighthouse(plain))).sectors).toEqual([]);
  });

  test("witnesses: no light known is said; an unknown range is not invented", () => {
    const dark = lighthouseCardView(summary(readLighthouse(base.find((r) => !r.L?.length && r.n)!)));
    expect(row(dark, "Light character")).toBe("none known");
    expect(row(dark, "Nominal range")).toBeUndefined();
    const noRange = lighthouseCardView(
      summary(readLighthouse(base.find((r) => r.L?.length && r.L.every((x) => x.r === undefined && !x.x))!)),
    );
    expect(row(noRange, "Nominal range")).toBe("unknown (assumed from the light)");
  });
});
