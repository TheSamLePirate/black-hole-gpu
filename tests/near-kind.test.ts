import { expect, test } from "bun:test";
import { specialiseWgsl } from "../scripts/lib/wgsl-inline";
import { defaultSettings } from "../src/settings";
import forestWGSL from "../src/shaders/forest.wgsl" with { type: "text" };
import traceWGSL from "../src/shaders/trace.wgsl" with { type: "text" };
import { AIR_SURFACES, bodyHasAir, nearKindOf, sceneBodies } from "../src/system/scene-bodies";
import {
  FEATURE_RASTER_PRIMARY,
  FEATURE_TERRAIN_RASTER,
  NEAR_KIND_MASK,
  NEAR_KIND_SHIFT,
  nearKindOfKey,
  strippedBits,
  TUNE_MASK,
  TUNE_SHIFT,
  tracerConstants,
  tracerEntryPoint,
} from "../src/system/tracer-kernels";
import { composeTracer, FULL_TRACER_LIMITS } from "../src/system/tracer-source";

test("the renderer's 'has air' is the tracer's (airOf's list)", () => {
  const m = /fn airOf\(m: u32\) -> bool \{ return ([^;]+); \}/.exec(traceWGSL);
  expect(m).not.toBeNull();
  const list = [...m![1]!.matchAll(/m == (\d+)u/g)].map((x) => Number(x[1]));
  expect([...list].sort((a, b) => a - b)).toEqual([...AIR_SURFACES].sort((a, b) => a - b));
  expect(bodyHasAir(1, 4)).toBe(true);
  expect(bodyHasAir(1, 5)).toBe(false);
  expect(bodyHasAir(0, 4)).toBe(false);
});

test("NEAR_KIND from the key, for the camera's kernels only", () => {
  const key = 128 | (3 << NEAR_KIND_SHIFT);
  expect(tracerConstants(key, "main").NEAR_KIND).toBe(3);
  expect(tracerConstants(key, "discs").NEAR_KIND).toBe(3);
  expect(tracerConstants(key, "env").NEAR_KIND).toBe(0);
  expect(tracerConstants(128, "main").NEAR_KIND).toBe(0);
  // (EW2's third lot: 4 bits — the Moon's 8 read whole, not 0 with the raster's profile bit)
  expect(tracerConstants(128 | (8 << NEAR_KIND_SHIFT), "main").NEAR_KIND).toBe(8);
  expect(tracerConstants(128 | (8 << NEAR_KIND_SHIFT), "shadeLite").NEAR_KIND).toBe(8);
});

test("the key's layout: the kind 4 bits at 25, the tune 5 at 20, owning no other bit (EW2's third lot, D34)", () => {
  const kind = NEAR_KIND_MASK << NEAR_KIND_SHIFT;
  const tune = TUNE_MASK << TUNE_SHIFT;
  // (the features 0–14, the terrain cache 15, the cost view 16–19, the raster's profile 29 and hints 30)
  const others = 0x7fff | (1 << 15) | (15 << 16) | FEATURE_RASTER_PRIMARY | FEATURE_TERRAIN_RASTER;
  expect(kind & tune).toBe(0);
  expect(kind & others).toBe(0);
  expect(tune & others).toBe(0);
  expect((kind | tune | others) >>> 0).toBe(2 ** 31 - 1);
  for (let k = 0; k <= NEAR_KIND_MASK; k++) expect(nearKindOfKey((k << NEAR_KIND_SHIFT) | others | tune)).toBe(k);
});

// Every body of the game's universe and the kernel its nearness takes (scene-bodies.ts nearKindOf): 8 — the Moon's, EW2's third
// lot — for the airless worlds of ours drawn from their map, 3 for those not (Gargantua's worlds, a star, a world with no map yet:
// their surface code 0–2 is a Gargantua world's, which the kernel without them could not draw)
test("each body near: its kind", () => {
  const s = { ...defaultSettings(), system: "gargantua" as const, wormhole: true, sun: true };
  const kinds = Object.fromEntries(sceneBodies(s, 0).map((b) => [b.id, nearKindOf(b)]));
  expect(kinds).toEqual({
    star: 3,
    miller: 3,
    mann: 3,
    k2: 3,
    edmunds: 3,
    sun: 3,
    mercury: 8,
    venus: 6,
    earth: 1,
    mars: 2,
    ceres: 8,
    jupiter: 2,
    saturn: 2,
    uranus: 2,
    neptune: 2,
    pluto: 2,
    moon: 8,
    phobos: 8,
    deimos: 8,
    io: 7,
    europa: 7,
    ganymede: 7,
    callisto: 8,
    mimas: 8,
    enceladus: 7,
    tethys: 8,
    dione: 8,
    rhea: 8,
    titan: 5,
    iapetus: 3,
    triton: 3,
    charon: 3,
  });
});

// The Moon's kernel (NEAR_KIND 8) is the airless one (3) with Gargantua's worlds out — nothing else: every test of the near body's
// kind treats 8 as 3 but gargantuaNear. Specialised as the renderer does (wgsl-specialise.ts), kind 3 with gargantuaNear made false
// gives kind 8's text exactly. Witness: a test that forgot the 8 (nearEarth as before the lot) is seen.
test("the Moon's kernel is the airless one without Gargantua's worlds (and the witness: a forgotten 8 is seen)", () => {
  const GN = /fn gargantuaNear\(\) -> bool \{ return [^;]+; \}/;
  expect(GN.test(traceWGSL)).toBe(true);
  const strip = (s: string) => s.replace(/fn gargantuaNear\(\) -> bool \{[^}]*\}/, "");
  const same = (trace: string) => {
    const src = composeTracer(trace, forestWGSL, FULL_TRACER_LIMITS);
    const noG = composeTracer(trace.replace(GN, "fn gargantuaNear() -> bool { return NEAR_KIND == 99u; }"), forestWGSL, FULL_TRACER_LIMITS);
    const out: boolean[] = [];
    // (the game's universe from space and under the body raster's profile)
    for (const base of [512 | 64 | 32 | 128, 512 | 64 | 32 | 128 | FEATURE_RASTER_PRIMARY | FEATURE_TERRAIN_RASTER])
      for (const entry of ["main", "discs", "shadeLite"] as const) {
        const ep = tracerEntryPoint(entry);
        const a = specialiseWgsl(noG, tracerConstants(base | (3 << NEAR_KIND_SHIFT), entry), ep);
        const b = specialiseWgsl(src, tracerConstants(base | (8 << NEAR_KIND_SHIFT), entry), ep);
        out.push(strip(a) === strip(b));
      }
    return out;
  };
  expect(same(traceWGSL)).toEqual([true, true, true, true, true, true]);
  // (the near world's air path, nearMarch's — as an airless world it has none —, the 8 forgotten)
  const forgot = "if (NEAR_KIND != 3u && NEAR_KIND != 8u && NEAR_KIND != 7u && air) {";
  expect(traceWGSL.includes(forgot)).toBe(true);
  expect(same(traceWGSL.replace(forgot, forgot.replace(" && NEAR_KIND != 8u", "")))).toContain(false);
}, 60_000);

test("the Earth near compiles the other universe's hole out — and says so (strippedBits)", () => {
  // (the Earth flight's key: the wormhole's world, Gargantua's metric and thick disk in the key, the Earth near)
  const earth = 32 | 64 | 128 | 512 | (1 << NEAR_KIND_SHIFT);
  // (Miller near, the same bits: its probe needs the hole)
  const miller = 32 | 64 | 128 | 512 | (3 << NEAR_KIND_SHIFT);
  expect(strippedBits(earth)).toBe(64 | 512);
  expect(tracerConstants(earth, "env").HAS_KERR).toBe(0);
  expect(strippedBits(earth, { otherUniverse: true })).toBe(0);
  expect(strippedBits(earth, { quality: true })).toBe(0);
  expect(strippedBits(miller)).toBe(0);
  expect(tracerConstants(miller, "env").HAS_KERR).toBe(1);
  // (so the Earth's kernel does not cover Miller's need: the renderer's test, coveringVariant)
  expect(strippedBits(earth) & (miller & ~strippedBits(miller))).not.toBe(0);
});
