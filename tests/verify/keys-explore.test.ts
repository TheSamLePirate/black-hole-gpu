import { beforeAll, describe, expect, test } from "bun:test";
import { featureSettings } from "../../scripts/load-inventory";
import { CURRENT_LOAD_GRAPH } from "../../src/load/graph/current";
import type { LoadGraph } from "../../src/load/graph/schema";
import type { ReachableKey } from "../../src/load/reachable";
import { REACHABLE_BY_SETTINGS, REACHABLE_KEYS } from "../../src/load/reachable-keys";
import { Renderer } from "../../src/renderer";
import { defaultSettings, presets, type Settings } from "../../src/settings";
import { composeKernelKey, decodeKernelKey, type KeyInputs } from "../../src/system/kernel-key";
import { nearKindOf } from "../../src/system/scene-bodies";
import {
  FEATURE_RASTER_PRIMARY,
  FEATURE_TERRAIN_CACHE,
  FEATURE_TERRAIN_RASTER,
  NEAR_KIND_MASK,
  NEAR_KIND_SHIFT,
  nearKindOfKey,
  TUNE_MASK,
  TUNE_SHIFT,
} from "../../src/system/tracer-kernels";
import { WEATHER_PRESETS } from "../../src/weather";
import {
  BH_KEYS,
  bandHeightM,
  type Invariants,
  type KeyWorld,
  keyInputsOf,
  newWorld,
  reachableList,
  sceneClass,
  sceneGroups,
  startActions,
  type View,
  weatherGroups,
} from "./key-world";

// PLAN-REGLAGES-MACHINES B1 — the tracer's kernel keys the player can reach, explored (docs/PLAN-REGLAGES-MACHINES.md B1;
// docs/VERIFICATION-FORMELLE.md §4). From the first launch's title, every sequence of the player's actions — the title's launches, the
// scenes, the voyages to each body, the heights, the walker, the latitudes, the satellite ground's zones — in the world of
// tests/verify/key-world.ts (the game's settings, scenes, bodies and weather, writeParams's conditions, composeKernelKey), each state
// judged in every view it can have (the weather, the auroras' activity, the night, an eclipse, a runway near), on a device that takes
// the raster's hint and on one that does not; then one or two of the black hole's settings changed from each start. Invariants:
//   KEY-1  every reachable key composes: an integer under 2³¹, its inputs decoded compose it back
//   KEY-2  its NEAR_KIND is the near body's (nearKindOf; 4 none), one of the eight kinds the tracer knows
//   KEY-3  no key needs a bit the loadings' graph does not know (src/load/graph/current.ts, its key works)
//   KEY-4  the near Earth at the surface is the raster's (Sam, 15 Dec 2026), unless a declared fallback (walking, over 70°, a device
//          without the hint, a relativistic or radio image, no relief)
//   KEY-5  the orbit stays traced (D16): above 102 km no raster bit, no terrain cache, no satellite ground, no scenery
// and the list the game reads (src/load/reachable-keys.ts) is this exploration's, key for key, rank for rank (stale: it fails).

/** a key work's bits as a mask (a number, a constant's name, the near kind's shift — the kind's four bits —; the Lab's two by site) */
function graphMask(g: LoadGraph): number {
  const named: Record<string, number> = {
    FEATURE_TERRAIN_CACHE,
    FEATURE_TERRAIN_RASTER,
    FEATURE_RASTER_PRIMARY,
    NEAR_KIND_SHIFT: NEAR_KIND_MASK << NEAR_KIND_SHIFT,
  };
  let m = 0;
  for (const w of g.works) {
    if (w.family !== "key") continue;
    for (const b of w.bits ?? []) {
      const v = /^\d+$/.test(b) ? Number(b) : named[b];
      if (v === undefined) throw new Error(`${w.id}: a bit « ${b} » the test cannot read`);
      m |= v;
    }
    for (const s of w.keySites ?? []) {
      if (s.startsWith("costViewMode")) m |= 15 << 16;
      if (s.startsWith("tuneKey")) m |= TUNE_MASK << TUNE_SHIFT;
    }
  }
  return m >>> 0;
}
const GRAPH_MASK = graphMask(CURRENT_LOAD_GRAPH);
const RASTER_BITS = FEATURE_RASTER_PRIMARY | FEATURE_TERRAIN_RASTER | FEATURE_TERRAIN_CACHE;

/** the invariants, against a graph's bits (the current graph's: `invariants`) */
const invariantsOf =
  (graphBits: number): Invariants =>
  (w: KeyWorld, _v: View, key: number, i: KeyInputs) => {
    const out: { id: string; why: string }[] = [];
    if (!Number.isInteger(key) || key < 0 || key >= 2 ** 31) out.push({ id: "KEY-1:COMPOSES", why: `${key} is no key under 2³¹` });
    else if (composeKernelKey(decodeKernelKey(key)) !== key)
      out.push({ id: "KEY-1:COMPOSES", why: `${key} does not decode and compose back` });
    const nb = w.near ? w.c.bodies.get(w.near) : undefined;
    const want = nb ? nearKindOf(nb) : 4;
    const nk = nearKindOfKey(key);
    if (nk !== want || nk < 1 || nk > 8) out.push({ id: "KEY-2:NEAR-KIND", why: `${w.near ?? "none"} near: kind ${nk}, its own ${want}` });
    const unknown = (key & ~graphBits) >>> 0;
    if (unknown) out.push({ id: "KEY-3:GRAPH-BITS", why: `${key} sets bits ${unknown} no key work of the loadings' graph owns` });
    const earth = w.near === "earth";
    const h = bandHeightM(w.band);
    const plain = !w.c.bh.polarization && w.c.bh.band === "visible" && w.c.renderMode === "physical" && w.c.earthTerrain;
    if (earth && h < 98_000 && w.hint && plain && !w.walking && w.lat === "mid" && !(key & FEATURE_RASTER_PRIMARY))
      out.push({ id: "KEY-4:RASTER-AT-THE-SURFACE", why: `the Earth at ${h / 1000} km traced (${key})` });
    if (earth && h > 102_000 && (key & RASTER_BITS || i.surface || i.scenery))
      out.push({ id: "KEY-5:ORBIT-TRACED", why: `the Earth at ${h / 1000} km with the raster's or the ground's bits (${key})` });
    return out;
  };
const invariants = invariantsOf(GRAPH_MASK);

/** the generated list against the explored one: keys listed that the exploration does not reach, keys it reaches that are not
 *  listed, keys whose rank, kernel or path moved */
function compareReachable(listed: readonly ReachableKey[], explored: readonly ReachableKey[]) {
  const a = new Map(listed.map((k) => [k.key, k]));
  const b = new Map(explored.map((k) => [k.key, k]));
  return {
    unreachable: [...a.keys()].filter((k) => !b.has(k)),
    missing: [...b.keys()].filter((k) => !a.has(k)),
    moved: [...a.values()].filter((k) => b.has(k.key) && JSON.stringify(b.get(k.key)) !== JSON.stringify(k)).map((k) => k.key),
  };
}

let R: ReturnType<typeof reachableList>;
beforeAll(() => {
  R = reachableList(invariants);
  const kernels = new Set(R.list.map((k) => k.kernel)).size;
  console.log(
    `  ${R.states} states, ${R.list.length} keys the journeys reach (${kernels} kernels), ${R.bySettings.length} more by the black hole's settings`,
  );
  // (≈ 6 s on the M1 Max: two devices, ~620 states, each in every view)
}, 120_000);

describe("the reachable kernel keys (B1), explored from the first launch", () => {
  test("every key composes, its near kind its body's, its bits the graph's; the surface raster, the orbit traced; closed", () => {
    expect(R.thrown).toEqual([]);
    expect(R.violations.slice(0, 10)).toEqual([]);
    // (no new state at the last depth: every state of the world reached, not only those within a bound)
    expect(R.closed).toBe(true);
  }, 60_000);

  test("the list the game reads is this exploration's (bun scripts/reachable-keys.ts --write when it moved)", () => {
    expect(compareReachable(REACHABLE_KEYS, R.list)).toEqual({ unreachable: [], missing: [], moved: [] });
    expect([...REACHABLE_BY_SETTINGS]).toEqual(R.bySettings);
  });

  test("witnesses: a key no action reaches injected is seen; a reachable key taken out is seen; a rank moved is seen", () => {
    const fake = { key: 134218244 | 16384, hint: 0, noHint: 0, kernel: 0, via: "title" };
    expect(compareReachable([...REACHABLE_KEYS, fake], R.list).unreachable).toEqual([fake.key]);
    expect(compareReachable(REACHABLE_KEYS.slice(1), R.list).missing).toEqual([REACHABLE_KEYS[0]!.key]);
    const moved = REACHABLE_KEYS.map((k, i) => (i === 3 ? { ...k, hint: k.hint + 1 } : k));
    expect(compareReachable(moved, R.list).moved).toEqual([REACHABLE_KEYS[3]!.key]);
  });

  test("witnesses of the invariants: a key out of the graph, a wrong kind, the Earth traced low, the raster in orbit", () => {
    const base: View = { weather: "fair", aurora: 0, night: false, eclipse: false, runway: false };
    const flight = newWorld(true);
    startActions()
      .find((a) => a.id === "title:flight")!
      .run(flight);
    const i = keyInputsOf(flight, base);
    const k = composeKernelKey(i);
    expect(invariants(flight, base, k, i)).toEqual([]);
    const ids = (key: number, w = flight) => invariants(w, base, key, decodeKernelKey(key)).map((x) => x.id);
    // (every bit 0–30 is a work's: a graph without K16 — the aurora's — sees the auroras' key as needing a bit it does not know)
    const noAurora = { ...CURRENT_LOAD_GRAPH, works: CURRENT_LOAD_GRAPH.works.filter((x) => x.id !== "K16") };
    const aurora = k | 16384;
    expect(invariantsOf(graphMask(noAurora))(flight, base, aurora, decodeKernelKey(aurora)).map((x) => x.id)).toEqual(["KEY-3:GRAPH-BITS"]);
    expect(ids(aurora)).toEqual([]);
    expect(ids(k | (1 << 31))).toContain("KEY-1:COMPOSES");
    expect(ids((k & ~(NEAR_KIND_MASK << NEAR_KIND_SHIFT)) | (8 << NEAR_KIND_SHIFT))).toContain("KEY-2:NEAR-KIND");
    expect(ids(k & ~FEATURE_RASTER_PRIMARY)).toContain("KEY-4:RASTER-AT-THE-SURFACE");
    const orbit = { ...flight, band: "orbit" as const };
    expect(ids(k, orbit)).toContain("KEY-5:ORBIT-TRACED");
  });

  test("every body kind reached — the Earth, worlds with air, Gargantua's and a star, none, Titan, Venus, the moons, the Moon's kind", () => {
    const kinds = new Set(R.list.map((k) => nearKindOfKey(k.key)));
    expect([...kinds].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    // (the Moon's own kernel — D34 —, landed and from orbit, on a device with the hint)
    expect(R.list.some((k) => nearKindOfKey(k.key) === 8 && k.key & FEATURE_RASTER_PRIMARY && k.hint >= 0)).toBe(true);
  });

  test("every scene of the game and every weather is in the exploration (a representative of the same effect)", () => {
    expect(
      sceneGroups()
        .flatMap((g) => g.names)
        .sort(),
    ).toEqual(Object.keys(presets).sort());
    expect(
      weatherGroups()
        .flatMap((g) => g.names)
        .sort(),
    ).toEqual([...WEATHER_PRESETS].sort());
    expect(sceneClass("Earth: the Blue Marble").bodies.has("earth")).toBe(true);
  });

  test("the keys the real game reached in the walk of 15 Dec 2026 (load-walk, migrated to today's layout) are all reachable", () => {
    // (docs/progress/verification/load-walk-last.json, cold and warm, through migrateKeyV1 — the old airless kind dropped, ambiguous: the
    // title, the Earth flown low before and after its scenery, the Earth from orbit, Gargantua's world off its bodies, the disk alone)
    const seen = [134218244, 1644167904, 1644176096, 33555168, 134218464, 134218304];
    const all = new Set([...R.list.map((k) => k.key), ...R.bySettings]);
    expect(seen.filter((k) => !all.has(k))).toEqual([]);
    // (negative: the title's key with the auroras — no body near the black hole alone has any — is not)
    expect(all.has(134218244 | 16384)).toBe(false);
  });

  test("LOAD-6: the settings the world changes the features by are the ones the renderer's featuresOf reads", async () => {
    const text = await Bun.file(new URL("../../src/renderer.ts", import.meta.url)).text();
    expect(featureSettings(text)).toEqual([...BH_KEYS].sort());
  });

  test("AH1: the Earth flight the title compiles ahead is the flight's key, from the first launch's settings and a returning player's", () => {
    const asked: number[] = [];
    const fake = Object.assign(Object.create(Renderer.prototype), {
      stableProfiles: true,
      rasterHint: true,
      lost: false,
      nearTreeGeometryOn: false,
      nearKinds: true,
      costViewMode: 0,
      variants: new Map(),
      anticipation: { ask: (_s: string, key: number) => asked.push(key) },
      traceVariant: () => null,
    }) as Renderer;
    // (the flight's arrival — title:flight — on a device with the hint: the key with the Earth near (NEAR_KIND 1), the one the flight
    // compiles. A kernel for « any » body covers it — coveringVariant — but carries every near body's path: on louis-pc its material
    // took 60–110 s, the Earth's own 14, and the flight compiled its own key anyway — 22 Dec 2026, probes/earth-first-minutes)
    const w = newWorld(true);
    startActions()
      .find((a) => a.id === "title:flight")!
      .run(w);
    const arrival = composeKernelKey(keyInputsOf(w, { weather: "fair", aurora: 0, night: false, eclipse: false, runway: false }));
    const want = ((arrival & ~(NEAR_KIND_MASK << NEAR_KIND_SHIFT)) | (1 << NEAR_KIND_SHIFT)) >>> 0;
    expect(want).toBe(arrival >>> 0);
    const first = defaultSettings();
    const returning = { ...first, ...presets["Earth: low orbit over the Amazon"] } as Settings;
    for (const s of [first, returning]) {
      asked.length = 0;
      fake.prewarmEarthFlight(s);
      expect(asked).toEqual([want]);
    }
    // (witness: the title's own settings — what it compiled before, 16 Dec 2026 — give another key: the defaults' jet, no wormhole)
    const feat = (Renderer.prototype as unknown as { featuresOf(s: Settings): number }).featuresOf.call(null, first);
    expect((feat | 128 | FEATURE_TERRAIN_RASTER | FEATURE_RASTER_PRIMARY) >>> 0).not.toBe(want);
  });
});
