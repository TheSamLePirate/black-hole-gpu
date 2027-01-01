import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { PROFILES, profileConstants, tracerSource } from "../scripts/lib/kernel-profiles";
import { InlineModel } from "../scripts/lib/wgsl-inline";
import { tracerEntryPoint } from "../src/system/tracer-kernels";
import { withLiteDeferred } from "../src/system/tracer-source";

// The tracer's kernels once every call is inlined (what D3D12 compiles: its compile time follows this size, about
// linearly — docs/progress/kernels/BASELINE.md), per reference scene, under a budget: a change that copies a large
// function again (a new call site of the ground, of a noise in an unrolled loop, of ourSegment) fails here, before a
// Windows player waits minutes for it. docs/PLAN-LEAN-TRACER-KERNELS.md P10.
//
// The budgets: tests/kernel-budget.json, each the size measured when it was set plus 10 %. After a change that
// legitimately grows a kernel (or shrinks one: tighten it), rewrite them:
//   KB_WRITE=1 bun test tests/kernel-budget.test.ts
// The sizes themselves: bun scripts/wgsl-inline-size.ts [profile entry].

const FILE = new URL("./kernel-budget.json", import.meta.url).pathname;
const MARGIN = 1.1;

const src = tracerSource();
// (each kernel's model made once: its size, then each guard's copies — 92 s of this file's 93 were the same models made again)
const models = new Map<string, InlineModel>();
const modelOf = (source: string, p: (typeof PROFILES)[number], entry: (typeof PROFILES)[number]["entries"][number]) => {
  if (source !== src) return new InlineModel(source, profileConstants(p, entry));
  const id = `${p.id} ${entry} ${!!p.quality}`;
  let m = models.get(id);
  if (!m) models.set(id, (m = new InlineModel(src, profileConstants(p, entry))));
  return m;
};
const sizes = PROFILES.flatMap((p) =>
  p.entries.map((entry) => {
    const m = modelOf(src, p, entry);
    return { id: `${p.id} ${entry}`, inlined: m.size(tracerEntryPoint(entry)).inlined };
  }),
);

if (process.env.KB_WRITE === "1") {
  const out = Object.fromEntries(sizes.map((s) => [s.id, Math.ceil((s.inlined * MARGIN) / 1000) * 1000]));
  writeFileSync(FILE, `${JSON.stringify(out, null, 1)}\n`);
}

describe("the tracer's inlined kernels stay under their budgets", () => {
  const budget: Record<string, number> = existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : {};
  for (const s of sizes)
    test(s.id, () => {
      const b = budget[s.id];
      expect(b, `no budget for ${s.id}: KB_WRITE=1 bun test tests/kernel-budget.test.ts`).toBeDefined();
      if (s.inlined > b!)
        throw new Error(
          `${s.id}: ${s.inlined} inlined lines, over its budget of ${b} — what grew: bun scripts/wgsl-inline-size.ts ${s.id}`,
        );
    });
});

// ourSegment (our bodies along a straight piece: the kernel's largest function) has one call site, traceLook's — the Dneg
// run pauses for its pieces (dnegRun). DXC's loop passes grow faster than the code: its second copy, inside the Dneg
// loop, was two thirds of game-space main's DXC time (150 → 51 s at the proxy, kerr-mini, 16 Dec 2026 —
// docs/PLAN-REGLAGES-MACHINES.md EW2). A budget's 10 % would not see it come back in a small kernel; this does.
const copiesOf = (source: string, fn: string, only?: string) =>
  PROFILES.filter((p) => !only || p.id === only).flatMap((p) =>
    p.entries
      .filter((e) => !only || e === "main")
      .map((entry) => {
        const m = modelOf(source, p, entry);
        return { id: `${p.id} ${entry}`, copies: m.multipliers(tracerEntryPoint(entry)).find((x) => x.name === fn)?.copies ?? 0 };
      }),
  );

describe("ourSegment: one copy in every kernel", () => {
  const ours = copiesOf(src, "ourSegment");
  test("the game's kernels have it (the guard sees something)", () => {
    expect(ours.filter((c) => c.copies > 0).length).toBeGreaterThan(10);
  });
  for (const c of ours) test(c.id, () => expect(c.copies, `${c.id}: ourSegment inlined ${c.copies} times`).toBeLessThanOrEqual(1));
  test("witness: a second call site, inside the Dneg run as before EW2, is seen", () => {
    const pause = "        if (lL > 0.0) {\n          // (the piece to traceLook's look at our bodies";
    expect(src.includes(pause)).toBe(true);
    const twice = src.replace(
      pause,
      `        if (lL > 0.0 && ourSegment(q0, L / lL, lL, &out, 1.0, segTravel, true)) { out.side = -1.0; break; }\n${pause}`,
    );
    expect(copiesOf(twice, "ourSegment", "game-space")[0]?.copies).toBe(2);
  }, 30_000);
});

// EW2, second lot (docs/PLAN-REGLAGES-MACHINES.md): what the near body cannot be, compiled out of its kernels. Each is a
// branch the specialiser folds by NEAR_KIND (trace.wgsl) — a runtime test of the near body's kind kept it whole, every copy
// of it built by D3D12's compiler for nothing:
// - the Earth's own ground (earthGround) in earthLook, earthNear's: in the kernels of another world with air near (Mars's,
//   Titan's, Venus's) the near body is never the Earth — its ground there a second copy of earthLookFar's, a fifth of `main`;
// - Gargantua's worlds (Miller, Mann, Edmunds: their relief, their shading by a light probe) and a star's surface: out of the
//   kernels whose near body is a world of ours drawn from its map (gargantuaNear) — a quarter of the moons' `main`; the Moon's
//   and Mercury's too since the third lot (their own NEAR_KIND, 8 — Sam's D34: their kernel was the one of Gargantua's worlds).
const copiesIn = (source: string, fn: string, ids: string[], entries: string[]) =>
  PROFILES.filter((p) => ids.includes(p.id)).flatMap((p) =>
    p.entries
      .filter((e) => entries.includes(e))
      .map((entry) => {
        const m = modelOf(source, p, entry);
        return { id: `${p.id} ${entry}`, copies: m.multipliers(tracerEntryPoint(entry)).find((x) => x.name === fn)?.copies ?? 0 };
      }),
  );

describe("the Earth's ground: one copy in every game kernel", () => {
  // (the camera's kernels, which know the near body's kind; the general kernel — any near body, on demand — and the light probe
  // — env: the near body seen from elsewhere, its kind not in its constants — keep both, the Earth near and the Earth far)
  const ids = PROFILES.map((p) => p.id).filter((id) => id !== "general");
  const ground = copiesIn(src, "earthGround", ids, ["main", "discs", "shadeLite"]);
  test("the game's kernels have it (the guard sees something)", () => {
    expect(ground.filter((c) => c.copies > 0).length).toBeGreaterThan(10);
  });
  for (const c of ground) test(c.id, () => expect(c.copies, `${c.id}: earthGround inlined ${c.copies} times`).toBeLessThanOrEqual(1));
  test("witness: earthLook's ground for any near body, as before EW2's second lot, is seen twice in Mars's kernel", () => {
    const gate = "} else if (NEAR_KIND != 2u && NEAR_KIND != 5u && NEAR_KIND != 6u && s.earth) {";
    expect(src.includes(gate)).toBe(true);
    const back = src.replace(gate, "} else if (s.earth) {");
    expect(copiesIn(back, "earthGround", ["mars"], ["main"])[0]?.copies).toBe(2);
  }, 30_000);
});

describe("Gargantua's worlds: out of the kernels whose near body is ours", () => {
  // (their relief and their shading by a light probe — Mann's crevasses, Edmunds's, Miller's waves; Edmunds's colours and a
  // star's granulation stay: the far bodies' too)
  const FNS = ["shadeNearProbe", "edmundsRelief", "mannCrevasse", "millerWave"];
  const OURS = ["moon", "moons", "mars", "titan", "venus"];
  for (const fn of FNS) {
    test(`${fn}: in the kernel of Gargantua's worlds (the guard sees something)`, () => {
      expect(copiesIn(src, fn, ["gargantua-worlds"], ["main"])[0]?.copies ?? 0).toBeGreaterThan(0);
    });
    for (const c of copiesIn(src, fn, OURS, ["main", "shadeLite"]))
      test(`${fn}: ${c.id}`, () => expect(c.copies, `${c.id}: ${fn} inlined ${c.copies} times`).toBe(0));
  }
  test("witness: Edmunds's relief for any near body, as before EW2's second lot, is seen in the moons' kernel", () => {
    const gate = "  if (gargantuaNear() && surf == 2u) { return edmundsRelief(q, foot, mR); }";
    expect(src.includes(gate)).toBe(true);
    const back = src.replace(gate, "  if (surf == 2u) { return edmundsRelief(q, foot, mR); }");
    expect(copiesIn(back, "edmundsRelief", ["moons"], ["main"])[0]?.copies ?? 0).toBeGreaterThan(0);
  }, 30_000);
  test("witness: the Moon's kind sharing Gargantua's worlds' kernel, as before EW2's third lot, is seen in the Moon's kernel", () => {
    const gate = "NEAR_KIND != 6u && NEAR_KIND != 7u && NEAR_KIND != 8u; }";
    expect(src.includes(`fn gargantuaNear() -> bool { return NEAR_KIND != 1u && NEAR_KIND != 2u && NEAR_KIND != 5u && ${gate}`)).toBe(true);
    const back = src.replace(gate, "NEAR_KIND != 6u && NEAR_KIND != 7u; }");
    for (const fn of ["shadeNearProbe", "edmundsRelief"])
      expect(copiesIn(back, fn, ["moon"], ["main"])[0]?.copies ?? 0, fn).toBeGreaterThan(0);
  }, 30_000);
});

// EW2, fourth lot — the Earth (docs/PLAN-REGLAGES-MACHINES.md, 22 Dec 2026): the Earth's kernels without what they cannot run,
// and with one call site of what they ran twice. Each guard has its witness: the old shape put back is seen.
const copiesWith = (source: string, fn: string, id: string, entry: string, over: Record<string, number> = {}) => {
  const p = PROFILES.find((x) => x.id === id)!;
  const m = new InlineModel(source, { ...profileConstants(p, entry as never), ...over });
  return m.multipliers(tracerEntryPoint(entry as never)).find((x) => x.name === fn)?.copies ?? 0;
};
const EARTH = ["earth-raster", "earth-raster-wx", "earth-orbit"];

describe("the Earth's light probe: the Earth's own (env, NEAR_KIND 1 — tracer-kernels.ts envNearKind)", () => {
  // (the Earth near in the wormhole's world: its probe kernel the Earth's alone already — the hole stripped —, now its near body
  // too: the far Earth's ground, the airless worlds' relief and ground out of it)
  for (const id of EARTH) {
    test(`${id} env: one copy of the Earth's ground, none of the airless worlds' relief`, () => {
      expect(copiesWith(src, "earthGround", id, "env")).toBe(1);
      expect(copiesWith(src, "nearShadow", id, "env")).toBe(0);
    });
    test(`${id} env: one copy of the clouds' march, none for the key light (the transmittance table's)`, () => {
      expect(copiesWith(src, "earthClouds", id, "env")).toBe(1);
      expect(copiesWith(src, "earthLookNoGround", id, "env")).toBe(0);
    });
  }
  test("witness: the key light's own march for any near body, as before the light shaders' lot, is a second copy", () => {
    const gate = "    if (NEAR_KIND != 1u) {\n      if (csT >= 0.0) { CLOUDS_BUFFERED";
    expect(src.includes(gate)).toBe(true);
    const back = src.replace(gate, "    if (csT < 9.0) {\n      if (csT >= 0.0) { CLOUDS_BUFFERED");
    expect(copiesWith(back, "earthClouds", "earth-raster", "env")).toBe(2);
  }, 30_000);
  test("the other worlds' probe keeps any near body (one kernel for them all, as before)", () => {
    expect(copiesWith(src, "nearShadow", "moon", "env")).toBe(1);
    expect(copiesWith(src, "earthGround", "moon", "env")).toBe(2);
  });
  test("witness: the Earth's probe for any near body, as before the fourth lot, carries both", () => {
    expect(copiesWith(src, "earthGround", "earth-raster", "env", { NEAR_KIND: 0 })).toBe(2);
    expect(copiesWith(src, "nearShadow", "earth-raster", "env", { NEAR_KIND: 0 })).toBe(1);
  });
});

// The light shaders' lot (23 Dec 2026): the Earth-raster profile's `main` draws the sky alone — the far ground a mesh of the
// raster (terrain-raster.ts farVs), NEAR_GROUND 0 —, and the Earth's kernels leave Gargantua's worlds' colours out.
describe("the Earth-raster profile's main: the sky alone", () => {
  for (const id of ["earth-raster", "earth-raster-wx"])
    test(`${id} main: neither the relief's march nor the ground's shading`, () => {
      expect(copiesWith(src, "earthMarchFrom", id, "main")).toBe(0);
      expect(copiesWith(src, "earthGround", id, "main")).toBe(0);
    });
  for (const id of ["earth-raster", "earth-raster-wx"])
    test(`${id} main: no clouds' march, the cloud pass's read — the probe's kept`, () => {
      expect(copiesWith(src, "earthClouds", id, "main")).toBe(0);
      expect(copiesWith(src, "cloudsBuffered", id, "main")).toBeGreaterThan(0);
      expect(copiesWith(src, "earthClouds", id, "env")).toBe(1);
    });
  test("witness: CLOUD_MARCH on — a device without the cloud pass — is seen", () =>
    expect(copiesWith(src, "earthClouds", "earth-raster", "main", { CLOUD_MARCH: 1 })).toBe(1));
  test("over the raster's ceiling the same main keeps both", () => {
    expect(copiesWith(src, "earthMarchFrom", "earth-orbit", "main")).toBe(1);
    expect(copiesWith(src, "earthGround", "earth-orbit", "main")).toBe(1);
  });
  test("witness: NEAR_GROUND on, as before, is seen", () => {
    expect(copiesWith(src, "earthMarchFrom", "earth-raster", "main", { NEAR_GROUND: 1 })).toBe(1);
    expect(copiesWith(src, "earthGround", "earth-raster", "main", { NEAR_GROUND: 1 })).toBe(1);
  });
});

describe("the bare ground's material: none of what stands on it (LITE_TILES 2, system/lite-tiles.ts)", () => {
  const STANDING = ["sceneryTreeLite", "sceneryTreeGeometry", "sceneryDeckBefore", "rasterBuilding", "barrierLook", "runwayPave"];
  for (const fn of STANDING) {
    test(`no ${fn}`, () => expect(copiesWith(src, fn, "earth-raster", "shadeLiteBare")).toBe(0));
    test(`the whole kernel keeps ${fn} (the guard sees something)`, () =>
      expect(copiesWith(src, fn, "earth-raster", "shadeLite")).toBeGreaterThan(0));
  }
  // (the map's roads, the water, the ground's own: both)
  for (const fn of ["roadPavement", "liteWater", "groundDetail"])
    test(`${fn} in both`, () => {
      expect(copiesWith(src, fn, "earth-raster", "shadeLiteBare")).toBeGreaterThan(0);
      expect(copiesWith(src, fn, "earth-raster", "shadeLite")).toBeGreaterThan(0);
    });
});

describe("the ground under the near sea: its way out alone (LITE_TILES 3, system/lite-tiles.ts)", () => {
  for (const fn of ["liteMaterial", "groundDetail", "roadPavement", "sceneryTreeLite", "runwayPave"]) {
    test(`no ${fn}`, () => expect(copiesWith(src, fn, "earth-raster", "shadeLiteUnder")).toBe(0));
    test(`the whole kernel keeps ${fn} (the guard sees something)`, () =>
      expect(copiesWith(src, fn, "earth-raster", "shadeLite")).toBeGreaterThan(0));
  }
  test("the water that decides it is there", () =>
    expect(copiesWith(src, "liteWater", "earth-raster", "shadeLiteUnder")).toBeGreaterThan(0));
});

describe("the land behind a shore's triangle (shoreBehind, 1 Jan 2027)", () => {
  test("in the ground's kernels, not in the near sea's", () => {
    for (const entry of ["shadeLite", "shadeLiteBare"] as const) expect(copiesWith(src, "shoreBehind", "earth-raster", entry)).toBe(1);
    expect(copiesWith(src, "shoreBehind", "earth-raster", "shadeLiteUnder")).toBe(0);
  });
  // (the material in a kernel of its own — withLiteDeferred, every Mac's — writes its own call: it read the sea's place under the rock's
  // pixel while every other guard passed)
  const raw = readFileSync(new URL("../src/shaders/trace.wgsl", import.meta.url).pathname, "utf8");
  const reads = (s: string) => /liteMaterial\(gqS,[^;]*\bhS\b/.test(s);
  test("its place is the one the material reads, whole or in its own kernel", () => {
    expect(raw).toMatch(/liteSurface\(gqS,[^;]*\bhS\b/);
    expect(reads(withLiteDeferred(raw, true))).toBe(true);
  });
  test("witness: the triangle's own place is seen", () =>
    expect(reads(withLiteDeferred(raw, true).replace("liteMaterial(gqS,", "liteMaterial(gq,"))).toBe(false));
});

describe("Gargantua's worlds' colours out of the Earth's kernels (planetAlbedo, NEAR_KIND 1)", () => {
  for (const id of EARTH)
    for (const entry of ["main", "env"])
      test(`${id} ${entry}: no worldAlbedo`, () => expect(copiesWith(src, "worldAlbedo", id, entry)).toBe(0));
  test("the space's kernels keep them (the guard sees something)", () =>
    expect(copiesWith(src, "worldAlbedo", "game-space", "main")).toBeGreaterThan(0));
  test("witness: the Earth's kernel for any near body carries them", () =>
    expect(copiesWith(src, "worldAlbedo", "earth-raster", "main", { NEAR_KIND: 0 })).toBeGreaterThan(0));
});

describe("the far worlds' air without the Earth's clouds in the Earth's kernels (earthLookFar, NEAR_KIND 1)", () => {
  // (none where the cloud pass draws them all: the profile's main — CLOUD_MARCH)
  for (const id of EARTH)
    for (const entry of ["main", "discs"].filter((e) => PROFILES.find((p) => p.id === id)!.entries.includes(e as never)))
      test(`${id} ${entry}: one copy of earthClouds at most, CLOUD_MARCH on`, () =>
        expect(copiesWith(src, "earthClouds", id, entry, { CLOUD_MARCH: 1 })).toBe(1));
  test("witness: earthLookFar's sky as before the fourth lot (earthLookSky for any world) is a second copy", () => {
    const gate = "  if (NEAR_KIND == 1u) { s = earthLookSkyNotEarth(k, ro, rd, tHit, Ls, E, jit); }";
    expect(src.includes(gate)).toBe(true);
    const back = src
      .replace(gate, "")
      .replace(
        "  if (NEAR_KIND != 1u) { s = earthLookSky(k, ro, rd, tHit, Ls, E, gx, gy, fp0, fpK, jit, volume); }",
        "  s = earthLookSky(k, ro, rd, tHit, Ls, E, gx, gy, fp0, fpK, jit, volume);",
      );
    expect(copiesWith(back, "earthClouds", "earth-raster", "main", { CLOUD_MARCH: 1 })).toBe(2);
  }, 30_000);
});

// (the falls' slope read from the relief's data — earthReliefStepG —: the procedural detail, faded to nothing at their 25 m, was
// 38 % of shadeWater; Iguazú's falls the same image, 23 Dec 2026)
describe("the water without the relief's procedural detail", () => {
  for (const id of ["earth-raster", "earth-raster-wx"])
    for (const entry of ["shadeWater", "shadeWaterOpen"])
      test(`${id} ${entry}: no earthDetail`, () => expect(copiesWith(src, "earthDetail", id, entry)).toBe(0));
  test("shadeWater keeps its falls' reads, the open sea has none", () => {
    expect(copiesWith(src, "earthReliefStepG", "earth-raster", "shadeWater")).toBe(1);
    expect(copiesWith(src, "earthReliefStepG", "earth-raster", "shadeWaterOpen")).toBe(0);
  });
  test("witness: the falls read through earthHeightStepG, as before, are seen", () => {
    const now = "hs[i] = earthReliefStepG(";
    expect(src.includes(now)).toBe(true);
    expect(copiesWith(src.replace(now, "hs[i] = earthHeightStepG("), "earthDetail", "earth-raster", "shadeWater")).toBeGreaterThan(0);
  });
});

describe("one call site: shadeBody in traceLook, earthMarchFrom in earthNear, the forest's walk in worldScenery", () => {
  // (traceLook's two — a body as a glow, the body hit — one, in the bodies' loop; farPoints' the second copy)
  for (const id of ["earth-raster", "earth-orbit", "game-space", "moon", "kerr-jet"])
    test(`${id} main: shadeBody twice at most`, () => expect(copiesWith(src, "shadeBody", id, "main")).toBeLessThanOrEqual(2));
  for (const [id, entry] of [
    ["earth-trace", "main"],
    ["earth-orbit", "main"],
  ] as const)
    test(`${id} ${entry}: earthMarchFrom once`, () => expect(copiesWith(src, "earthMarchFrom", id, entry)).toBe(1));
  test("earth-trace main: the forest's walk five times at most (worldScenery once, the shadows' and the reflections')", () =>
    expect(copiesWith(src, "forestQueryFrom", "earth-trace", "main")).toBeLessThanOrEqual(5));
  test("witness: traceLook's glow and hit at their own call sites, as before, are three copies", () => {
    const one = "          let F = shadeBody(sk, sX, sC, bodyShift(sk, n, L, E0), sDW, sT);";
    expect(src.includes(one)).toBe(true);
    const back = src.replace(one, `${one}\n          col += 0.0 * shadeBody(sk, sX, sC, bodyShift(sk, n, L, E0), sDW, sT);`);
    expect(copiesWith(back, "shadeBody", "earth-raster", "main")).toBe(3);
  }, 30_000);
  test("witness: the whole march's own call, as before, is a second copy", () => {
    const one = "      t = earthMarchFrom(ro, rd, pixFoot(), tFrom);";
    expect(src.includes(one)).toBe(true);
    const back = src.replace(one, `${one}\n      if (t < -9.0) { t = earthMarchFrom(ro, rd, pixFoot(), 0.0); }`);
    expect(copiesWith(back, "earthMarchFrom", "earth-orbit", "main")).toBe(2);
  }, 30_000);
  test("witness: the walk at a second site in worldScenery is one more copy", () => {
    const one = "  let tree=forestQuery(o,d,hit.t,false,TUNE_FOREST_DETAIL);";
    expect(src.includes(one)).toBe(true);
    const back = src.replace(one, `${one}\n  if(tree.t>9e8){WS_T=forestQuery(o,d,hit.t*0.5,false,TUNE_FOREST_DETAIL).n;}`);
    const now = copiesWith(src, "forestQueryFrom", "earth-trace", "main");
    expect(copiesWith(back, "forestQueryFrom", "earth-trace", "main")).toBe(now + 1);
  }, 30_000);
});

describe("what a kernel's constants make dead, out of its source", () => {
  test("the Earth from orbit (HAS_SCENERY off): none of the scenery's code", () => {
    for (const fn of ["worldSceneryOn", "sceneryShadowOn", "forestQueryFrom", "windsockShade"])
      expect(copiesWith(src, fn, "earth-orbit", "main"), fn).toBe(0);
  });
  test("the scenery's kernels keep it (the guard sees something)", () => {
    expect(copiesWith(src, "worldSceneryOn", "earth-trace", "main")).toBe(1);
  });
  test("witness: the scenery's early return alone, as before the fourth lot, leaves its body in the orbit's kernel", () => {
    const one = "  if (HAS_SCENERY) { return worldSceneryOn(dW,tMax,rnd); }";
    expect(src.includes(one)).toBe(true);
    const back = src.replace(one, "  return worldSceneryOn(dW,tMax,rnd);");
    expect(copiesWith(back, "worldSceneryOn", "earth-orbit", "main")).toBe(1);
  }, 30_000);
  test("the rays' kernel over the raster (shade, retired on 23 Dec 2026: a third of the profile's code for no pixel) is not back", () => {
    expect(src).not.toMatch(/^fn shade\(/m);
    expect(PROFILES.flatMap((p) => p.entries as string[])).not.toContain("shade");
  });
});
