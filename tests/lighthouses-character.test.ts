// PLAN-PHARES-AAA PH1: the lights' notation read into an exact timeline (src/world/lighthouses/character.ts) and the ranges
// (range.ts). Positive witnesses: a light read wrong (a group lost, a period changed, the bearing ignored) fails a test here.
import { describe, expect, test } from "bun:test";
import {
  characterFromFields,
  characterOf,
  dutyOf,
  lampAt,
  lightAt,
  parseCharacter,
  parseColours,
  phaseOf,
  type Character,
} from "../src/world/lighthouses/character";
import {
  geographicRange,
  illuminanceAt,
  intensityOfNominal,
  luminousRange,
  magnitudeOf,
  NMI,
  nominalOfIntensity,
  NOMINAL_VISIBILITY,
} from "../src/world/lighthouses/range";

/** the flashes (lit stretches) in one period */
const flashes = (c: Character) => c.timeline.filter((s) => s.level === 1).length;
const total = (c: Character) => c.timeline.reduce((a, s) => a + s.dur, 0);

describe("notation", () => {
  // real notations (Wikidata P1030, OpenSeaMap): kind, flashes in a period, period
  const corpus: [string, string, number, number][] = [
    ["Fl(2) W 10s", "Fl", 2, 10],
    ["Fl(3) W 15s", "Fl", 3, 15],
    ["Fl(2+1) W 12s", "Fl", 3, 12],
    ["Fl(1+4) W 60s", "Fl", 5, 60],
    ["Fl(4) W 12s", "Fl", 4, 12],
    ["LFl W 10s", "LFl", 1, 10],
    ["Oc WRG 10s", "Oc", 1, 10],
    ["Oc(2) WRG 8s", "Oc", 2, 8],
    ["Iso W 8s", "Iso", 1, 8],
    ["Q WR", "Q", 1, 1],
    ["VQ(9) 10s", "VQ", 9, 10],
    ["Q(6)+LFl 15s", "Q", 7, 15],
    ["Mo(U) W 15s", "Mo", 3, 15],
    ["Al.Fl WR 10s", "Fl", 2, 10],
    ["F R", "F", 1, 1],
    ["Fl(2)W 12s", "Fl", 2, 12],
    ["W Fl 15s", "Fl", 1, 15],
    ["L 0,4 oc 2,1 L 0,4 oc 9,6", "Fl", 2, 12.5],
    ["[(L 0 35 oc 3 22)4 veces]L 0 35 oc 10 37", "Fl", 5, 25],
  ];
  for (const [text, kind, n, period] of corpus)
    test(text, () => {
      const c = parseCharacter(text)!;
      expect(c).not.toBeNull();
      expect(c.kind).toBe(kind as Character["kind"]);
      expect(flashes(c)).toBe(n);
      expect(c.period).toBeCloseTo(period, 6);
      // the timeline fills the period exactly, every stretch positive
      expect(total(c)).toBeCloseTo(c.period, 9);
      expect(c.timeline.every((s) => s.dur > 0)).toBe(true);
    });

  test("the canonical text reads back to the same light (with its sequence when exact)", () => {
    for (const [text] of corpus) {
      const c = parseCharacter(text)!;
      const q = c.assumed.includes("durations (IALA)") ? undefined : c.timeline.map((s) => (s.level ? `${s.dur}` : `(${s.dur})`)).join("+");
      const back = characterOf(c.text, c.timeline.length > 1 && c.timeline.every((s) => s.level === 0 || s.level === 1) ? q : undefined)!;
      expect(back.kind).toBe(c.kind);
      expect(back.period).toBeCloseTo(c.period, 6);
      expect(flashes(back)).toBe(flashes(c));
    }
  });

  test("unreadable notations are refused, not guessed", () => {
    expect(parseCharacter("")).toBeNull();
    expect(parseCharacter("Exting")).toBeNull();
    expect(parseCharacter("0.5-s Flevery 9.5s")).toBeNull();
  });

  test("OpenSeaMap's fields, their sequence taken when it adds up", () => {
    const c = characterFromFields({ character: "Fl", group: "2", colour: "white", period: "10", sequence: "0.3+(1.2)+0.3+(8.2)" })!;
    expect(c.text).toBe("Fl(2) W 10s");
    expect(c.timeline.map((s) => s.dur)).toEqual([0.3, 1.2, 0.3, 8.2]);
    // a sequence that does not add up to the period: the IALA's durations kept, said so
    const bad = characterFromFields({ character: "Fl", colour: "red", period: "5", sequence: "0.5+(9.5)" })!;
    expect(bad.assumed).toContain("sequence not matching the period");
    expect(total(bad)).toBeCloseTo(5, 9);
    expect(characterFromFields({ character: "Al", colour: "white;red", period: "10" })!.text).toBe("Al.F WR 10s");
    expect(characterFromFields({ character: "Q+LFl", group: "6", colour: "white", period: "15" })!.text).toBe("Q(6)+LFl W 15s");
  });

  test("colours: letters, runs and OpenSeaMap's words", () => {
    expect(parseColours("WRG")).toEqual(["W", "R", "G"]);
    expect(parseColours("white;red")).toEqual(["W", "R"]);
    expect(parseColours("Bu")).toEqual(["Bu"]);
  });
});

describe("timeline", () => {
  test("a rotating optic: its flashes seen at the bearing's time (two observers 180° apart, half a period apart)", () => {
    const c = parseCharacter("Fl W 10s")!;
    expect(c.rotating).toBe(true);
    // the flash at t = 0 from bearing 0 is seen at t = −5 s from bearing 180°
    expect(lightAt(c, 0.1, 0).level).toBe(1);
    expect(lightAt(c, 0.1, 180).level).toBe(0);
    expect(lightAt(c, 0.1 - 5, 180).level).toBe(1);
    // a quick light flashes from a lantern: the same for all bearings
    const q = parseCharacter("Q W")!;
    expect(q.rotating).toBe(false);
    expect(lightAt(q, 0.1, 0).level).toBe(lightAt(q, 0.1, 123).level);
  });

  // (Sam, 29 Dec 2026: the lamp and its reflection came on and went out at once while the beam turned with soft edges)
  const biggestStep = (at: (t: number) => number, period: number) => {
    let big = 0;
    for (let t = 0; t < period; t += 1 / 60) big = Math.max(big, Math.abs(at(t + 1 / 60) - at(t)));
    return big;
  };
  test("a turning light rises and falls with its beam: full at its middle, dark between, no step from an image to the next", () => {
    const c = parseCharacter("Fl W 15s")!;
    const dur = c.timeline.find((s) => s.level)!.dur;
    const x0 = c.timeline[0]!.level ? 0 : c.timeline[0]!.dur;
    const mid = x0 + dur / 2;
    expect(lampAt(c, mid).level).toBeCloseTo(1, 9);
    expect(lampAt(c, mid + c.period / 2).level).toBe(0);
    // it only rises before the middle and only falls after it, the same on both sides
    for (let u = 0; u < 1; u += 0.02) {
      expect(lampAt(c, mid + u).level).toBeGreaterThanOrEqual(lampAt(c, mid + u + 0.02).level);
      expect(lampAt(c, mid + u).level).toBeCloseTo(lampAt(c, mid - u).level, 9);
    }
    // read at another bearing: later by the turn
    expect(lampAt(c, mid - c.period / 4, 90).level).toBeCloseTo(1, 9);
    // a fast fade: over a hundredth of its light, longer than the notation's flash and under twice as long
    let shown = 0;
    for (let t = 0; t < c.period; t += 0.01) if (lampAt(c, t).level > 0.01) shown += 0.01;
    expect(shown).toBeGreaterThan(dur);
    expect(shown).toBeLessThan(2 * dur);
    expect(biggestStep((t) => lampAt(c, t).level, c.period)).toBeLessThan(0.35);
    expect(biggestStep((t) => lightAt(c, t).level, c.period)).toBe(1);
  });

  test("a light that does not turn comes on and goes out over a ramp; a fixed one never moves; the period's seam holds", () => {
    for (const n of ["Oc(2) W 6s", "Iso W 4s", "Q W"]) {
      const c = parseCharacter(n)!;
      expect(c.rotating).toBe(false);
      let mean = 0,
        top = 0,
        low = 1;
      const N = 6000;
      for (let i = 0; i < N; i++) {
        const { level } = lampAt(c, (i / N) * c.period);
        mean += level / N;
        top = Math.max(top, level);
        low = Math.min(low, level);
      }
      expect(top).toBeCloseTo(1, 6);
      expect(low).toBeCloseTo(0, 6);
      // (rounded, not shortened: the light keeps its duty)
      expect(mean).toBeCloseTo(dutyOf(c), 2);
      expect(biggestStep((t) => lampAt(c, t).level, c.period)).toBeLessThan(0.35);
    }
    const f = parseCharacter("F R")!;
    for (let t = 0; t < 5; t += 0.1) expect(lampAt(f, t).level).toBeCloseTo(1, 9);
  });

  test("the duty and the alternating colours", () => {
    expect(dutyOf(parseCharacter("Iso W 8s")!)).toBeCloseTo(0.5, 9);
    expect(dutyOf(parseCharacter("F R")!)).toBe(1);
    const al = parseCharacter("Al.Fl WR 10s")!;
    const seen = new Set<number>();
    for (let t = 0; t < 10; t += 0.05) {
      const l = lightAt(al, t);
      if (l.level) seen.add(l.colour);
    }
    expect([...seen].sort()).toEqual([0, 1]);
  });

  test("the phase: stable, in the period, different between lights", () => {
    expect(phaseOf("n123", 10)).toBe(phaseOf("n123", 10));
    expect(phaseOf("n123", 10)).toBeGreaterThanOrEqual(0);
    expect(phaseOf("n123", 10)).toBeLessThan(10);
    expect(phaseOf("n123", 10)).not.toBe(phaseOf("n124", 10));
  });
});

describe("range", () => {
  test("the nominal range: its intensity seen at the threshold at its range in 10 nmi of visibility", () => {
    for (const D of [5, 10, 18, 25, 32]) {
      const I = intensityOfNominal(D);
      expect(nominalOfIntensity(I)).toBeCloseTo(D, 4);
      expect(luminousRange(I, NOMINAL_VISIBILITY) / NMI).toBeCloseTo(D, 2);
    }
    // the IALA's table (E-200-2): 25 nmi ≈ 0.77 Mcd
    expect(intensityOfNominal(25)).toBeGreaterThan(7e5);
    expect(intensityOfNominal(25)).toBeLessThan(8.5e5);
  });

  test("fog shortens it, a clear night lengthens it", () => {
    const I = intensityOfNominal(25);
    expect(luminousRange(I, 2000)).toBeLessThan(10_000);
    expect(luminousRange(I, 50_000)).toBeGreaterThan(25 * NMI);
    expect(illuminanceAt(I, 20_000, 40_000)).toBeGreaterThan(illuminanceAt(I, 20_000, 10_000));
  });

  test("the geographic range: the lists' 2.03 (√H + √h) nmi within 3 %", () => {
    for (const [H, h] of [
      [70, 2],
      [30, 10],
      [10, 300],
    ] as const) {
      const lists = 2.03 * (Math.sqrt(H) + Math.sqrt(h)) * NMI;
      expect(Math.abs(geographicRange(H, h) - lists) / lists).toBeLessThan(0.03);
    }
  });

  test("magnitudes: 1 lux ≈ −14, the threshold ≈ +2.8", () => {
    expect(magnitudeOf(1)).toBeCloseTo(-13.98, 2);
    expect(magnitudeOf(2e-7)).toBeCloseTo(2.77, 1);
  });
});
