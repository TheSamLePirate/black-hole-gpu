import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type * as Net from "../src/net/index";
import { type CraftSample, emptyVisual, H145, SHUTTLE } from "../src/net/proto";

// The page's network as it is built — net.js, a module of its own (server.ts, scripts/build-pages.ts) with its own copy of net/proto.ts —:
// what a sample shows of its craft goes through it whole. The game's sources imported together cannot see it missing (28 Dec 2026: every unit
// test green, no helicopter's load, no Shuttle's bay, no light on a page).
const sample = (kind: number, vis: Partial<CraftSample["vis"]>): CraftSample => ({
  ...{ slot: 1, seq: 1, t: 10, frame: 0, body: 0, kind, flags: 4 },
  ...{ p: [4.2e6, 1e5, 4.7e6], v: [0, 0, 0], q: [0, 0, 0, 1], w: [0, 0, 0], a: [0, 0, 0] },
  vis: { ...emptyVisual(), ...vis },
});
test("net.js, built as the page's: a helicopter's load and lights, a Shuttle's bay, written, read, eased", async () => {
  const dir = mkdtempSync(join(tmpdir(), "net-module-"));
  const r = await Bun.build({ entrypoints: [join(import.meta.dir, "../src/net/index.ts")], target: "browser", minify: true, outdir: dir });
  expect(r.success).toBe(true);
  try {
    const N = (await import(join(dir, "index.js"))) as typeof Net;
    const over = (s: CraftSample) => N.proto.decodeCraft(N.proto.encodeCraft(s))!.vis;
    const heli = { load: "crate", hoist: false, free: false, down: false, to: [0, 0, -10], floats: 0 } as const;
    const lamps = { landing: true, strobes: true, search: [0, -0.6, 0.8] as [number, number, number] };
    const v = over(sample(H145, { heli: { ...heli, to: [0, 0, -10] }, lamps }));
    expect(v.heli?.load).toBe("crate");
    expect(v.lamps).toMatchObject({ landing: true, strobes: true });
    expect(v.lamps!.search![1]).toBeCloseTo(-0.6, 1);
    const S = {
      bay: 0.6,
      elevon: [0, 0] as [number, number],
      flap: 0,
      tank: true,
      boosters: false,
      main: [1, 1, 1] as [number, number, number],
      srb: 0,
    };
    const more = { ku: false, ring: false, probes: [false, false] as [boolean, boolean], gone: { arm: false, ku: false }, chute: null };
    expect(over(sample(SHUTTLE, { shuttle: { ...S, ...more } })).shuttle).toMatchObject({ tank: true, boosters: false });
    const T = new N.RemoteTrack(1);
    for (const [k, bay] of [0, 1].entries()) T.push({ ...sample(SHUTTLE, { shuttle: { ...S, ...more, bay } }), t: 10 + k / 10, seq: k });
    expect(T.at(10.05)!.vis.shuttle!.bay).toBeCloseTo(0.5, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
