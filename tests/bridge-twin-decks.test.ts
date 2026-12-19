import { describe, expect, test } from "bun:test";
import { followTwin, type TwinDeck, twinDecks } from "../src/system/bridge-ports";
import { BridgeKind } from "../src/system/street-cells";

// (19 Dec 2026 — the Golden Gate's approaches) Twin decks: OpenMapTiles draws a bridge's two carriageways as oneway lines 9 m apart, each
// at its class's width (18 m): their decks overlap, and an inner parapet of one stood in the other's roadway (the walker blocked 4.5 m off
// the axis, e2e bridges-joints); a footway drawn within a road's deck was a second slab on its own profile through the road's.
const line = (x: number, half: number, kind = BridgeKind.Road, layer = 1, len = 300, angleDeg = 0): TwinDeck => {
  const a = (angleDeg * Math.PI) / 180;
  return {
    pts: [
      [x, 0],
      [x + Math.sin(a) * len, Math.cos(a) * len],
    ],
    half,
    layer,
    kind,
  };
};

describe("twin decks: a bridge's carriageways and its sidewalks", () => {
  test("a parapet's place inside the other carriageway's roadway is seen; its outer side is not", () => {
    const t = twinDecks([line(-4.5, 9), line(4.5, 9)]);
    // deck 0 (x −13.5…4.5): its inner parapet near x = 4 stands in deck 1 (x −4.5…13.5)
    expect(t.inside(0, 4, 100, 0, 1, 0.5)).toBe(true);
    expect(t.inside(1, -4, 100, 0, 1, 0.5)).toBe(true);
    // the outer parapets stand clear of the other deck
    expect(t.inside(0, -13, 100, 0, 1, 0.5)).toBe(false);
    expect(t.inside(1, 13, 100, 0, 1, 0.5)).toBe(false);
  });

  test("negative: a crossing, another layer, two decks apart, or the deck itself are no twin", () => {
    // a road crossing at right angles over the same place
    const cross = twinDecks([
      line(0, 9),
      {
        pts: [
          [-150, 100],
          [150, 100],
        ],
        half: 9,
        layer: 1,
        kind: BridgeKind.Road,
      },
    ]);
    expect(cross.inside(0, 4, 100, 0, 1, 0.5)).toBe(false);
    // the other carriageway on another layer (a deck over a deck)
    const layered = twinDecks([line(-4.5, 9, BridgeKind.Road, 1), line(4.5, 9, BridgeKind.Road, 2)]);
    expect(layered.inside(0, 4, 100, 0, 1, 0.5)).toBe(false);
    // two carriageways 30 m apart: nothing overlaps
    const apart = twinDecks([line(-15, 9), line(15, 9)]);
    expect(apart.inside(0, -6.5, 100, 0, 1, 0.5)).toBe(false);
    // alone
    expect(twinDecks([line(0, 9)]).inside(0, 0, 100, 0, 1, 0.5)).toBe(false);
    // 25° off parallel: a slip road leaving, no twin
    const slip = twinDecks([line(0, 9), line(0, 9, BridgeKind.Road, 1, 300, 25)]);
    expect(slip.inside(0, 4, 100, 0, 1, 0.5)).toBe(false);
  });

  test("a footway inside a road's deck is its sidewalk; one beside it, or across it, is not", () => {
    const t = twinDecks([line(0, 9), line(6, 1.5, BridgeKind.Foot)]);
    expect(t.sidewalk(1)).toBe(true);
    expect(t.sidewalk(0)).toBe(false); // a road is never a sidewalk
    // 12 m off the axis: its own footbridge beside the road (the Golden Gate's cycleways)
    expect(twinDecks([line(0, 9), line(12, 1.5, BridgeKind.Foot)]).sidewalk(1)).toBe(false);
    // inside for only 100 m of its 300 m
    const part = twinDecks([line(0, 9, BridgeKind.Road, 1, 100), line(6, 1.5, BridgeKind.Foot)]);
    expect(part.sidewalk(1)).toBe(false);
    // inside another footway only: two footways are no road and its sidewalk
    expect(twinDecks([line(0, 9, BridgeKind.Foot), line(6, 1.5, BridgeKind.Foot)]).sidewalk(1)).toBe(false);
    // on another layer
    expect(twinDecks([line(0, 9, BridgeKind.Road, 1), line(6, 1.5, BridgeKind.Foot, 2)]).sidewalk(1)).toBe(false);
  });

  test("a footway overlapping a road's deck follows that road (its sidewalk on its own line: the Golden Gate's cycleways)", () => {
    // the road 27.4 m wide; the cycleway 12 m off its axis, 4 m wide: 3.7 m of it on the road's deck
    const h = twinDecks([line(0, 13.7), line(12, 2, BridgeKind.Foot)]).twinAt(1, 12, 100, 0, 1);
    expect(h?.j).toBe(0);
    expect(h!.s).toBeCloseTo(100, 6);
  });

  test("a carriageway's twin found along it, its abscissa on the twin's axis", () => {
    const t = twinDecks([line(-4.5, 9), line(4.5, 9)]);
    const h = t.twinAt(1, 4.5, 120, 0, 1);
    expect(h?.j).toBe(0);
    expect(h!.s).toBeCloseTo(120, 6);
    // past the twin's end: none
    expect(t.twinAt(1, 4.5, 320, 0, 1)).toBeNull();
  });

  test("negative: no twin across a crossing, another layer or kind, a footway, two decks apart", () => {
    const cross = twinDecks([
      line(0, 9),
      {
        pts: [
          [-150, 100],
          [150, 100],
        ],
        half: 9,
        layer: 1,
        kind: BridgeKind.Road,
      },
    ]);
    expect(cross.twinAt(1, 0, 100, 1, 0)).toBeNull();
    expect(twinDecks([line(-4.5, 9, BridgeKind.Road, 1), line(4.5, 9, BridgeKind.Road, 2)]).twinAt(1, 4.5, 100, 0, 1)).toBeNull();
    expect(twinDecks([line(-4.5, 9, BridgeKind.Rail), line(4.5, 9)]).twinAt(1, 4.5, 100, 0, 1)).toBeNull();
    // a footway beside the road, clear of its deck (2 m wide, 13 m off a 18 m deck's axis): its own profile
    expect(twinDecks([line(0, 9), line(13, 1, BridgeKind.Foot)]).twinAt(1, 13, 100, 0, 1)).toBeNull();
    // a road never follows a footway, a footway never another
    expect(twinDecks([line(12, 2, BridgeKind.Foot), line(0, 13.7)]).twinAt(1, 0, 100, 0, 1)).toBeNull();
    expect(twinDecks([line(0, 2, BridgeKind.Foot), line(1, 2, BridgeKind.Foot)]).twinAt(1, 1, 100, 0, 1)).toBeNull();
    // 18 m wide each, 18 m apart: they only touch — two bridges side by side, each its own
    expect(twinDecks([line(-9, 9), line(9, 9)]).twinAt(1, 9, 100, 0, 1)).toBeNull();
  });
});

describe("a twin carriageway's profile: one roadway across the two", () => {
  test("its heights the twin's where they overlap, its own faded into them elsewhere — no step where they part", () => {
    const span = [0, 20, 40, 60, 80, 100, 160, 220];
    const own = [64, 63.6, 63.2, 62.8, 62.4, 62, 61, 60];
    const twin = [64, 63.3, 62.6, 61.9, 61.2, undefined, undefined, undefined];
    const m = followTwin(own, span, twin, 60)!;
    expect(m.slice(0, 5)).toEqual([64, 63.3, 62.6, 61.9, 61.2]);
    // 20 m past the twin's last point: 2/3 of its −1.2 m kept, 80 m: none
    expect(m[5]).toBeCloseTo(62 - 1.2 * (1 - 20 / 60), 9);
    expect(m[6]).toBe(61);
    expect(m[7]).toBe(60);
  });

  test("negative: no twin anywhere — nothing to follow", () => {
    expect(followTwin([1, 2], [0, 10], [undefined, undefined])).toBeNull();
    expect(followTwin([1, 2], [0, 10], [Number.NaN, undefined])).toBeNull();
  });
});
