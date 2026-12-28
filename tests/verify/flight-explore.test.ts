import { beforeAll, describe, expect, test } from "bun:test";
import { coverageOf } from "../../src/verify/coverage";
import { GUIDANCE_MACHINE } from "../../src/verify/machines/guidance";
import { GUIDANCE_HOLES } from "./coverage-baseline";
import { FLIGHT_BASELINE } from "./flight-baseline";
import { loadEdwardsData, WORLDS } from "./flight-world";
import { DEPTH } from "./flight-explore-lib";
import { exploreAll, exploreWorld } from "./flight-explore-parts";

// The aircraft's automations explored on the REAL controller (docs/PLAN-VERIFICATION-REELLE.md, lots V1 and V4): every sequence
// of the real actions up to EXPLORE_DEPTH (default 2) from each of the worlds of flight-world.ts (in the air, over the carrier in
// each F-35 version, on its deck, on the runway), the invariants of src/verify/flight-invariants.ts checked on the live state
// after each action and after a moment of flight; and each world's `live` orders engaged from its start.
//
// Each violation is reduced to its cause — "action A left automation B engaged" (FLT-1, FLT-5), "invariant I after action A"
// otherwise — and compared with the dated baseline (flight-baseline.ts): a cause not in it fails (a regression), a cause in it
// no longer found fails too (fixed: take it out — the ratchet only goes down).

// The worlds, the flights to their end and the probes are shared between four processes (flight-explore-parts.ts).
//
// (its orders, its witnesses: flight-orders-explore.test.ts — the same worlds, side by side with this one)

// (Edwards' real airfields and approaches, whatever file ran before — flight-world.ts loadEdwardsData)
beforeAll(async () => {
  expect(await loadEdwardsData()).toBeGreaterThan(0);
});

describe("aircraft automations, explored on the real controller", () => {
  test("no cause beyond the dated baseline, none of the baseline gone unnoticed", async () => {
    const causes = new Map<string, string[]>();
    const thrown: unknown[] = [];
    if (process.env.EXPLORE_BAIL) {
      // (the mutation bench — scripts/mutate.ts — asks only whether a cause is found: the first world with one is enough)
      for (const w of WORLDS) {
        thrown.push(...exploreWorld(w, causes));
        if (causes.size || thrown.length) break;
      }
    } else {
      const all = await exploreAll();
      for (const [k, path] of all.causes) causes.set(k, path);
      thrown.push(...all.thrown);
      console.log(`  machine: ${GUIDANCE_MACHINE.states.length} states, ${all.seen.size} distinct real steps inside it`);
      // (V11: the machine's edges walked by the real code, the holes listed — all the worlds explored, not a bench's bail)
      const cov = coverageOf(GUIDANCE_MACHINE, all.edges);
      console.log(`  coverage: ${cov.covered.length}/${cov.total} edges of ${cov.machine} walked; ${cov.holes.length} holes`);
      expect(cov.strays).toEqual([]);
      // (the ratchet, at the default depth: no edge walked before lost, no hole walked now left in the list)
      if (DEPTH === 2) {
        const known = new Set(GUIDANCE_HOLES);
        const lost = cov.holes.filter((h) => !known.has(h));
        const walked = GUIDANCE_HOLES.filter((h) => !cov.holes.includes(h));
        for (const h of lost) console.log(`    lost ${h}`);
        for (const h of walked) console.log(`    walked now ${h}`);
        expect({ lost, walked }).toEqual({ lost: [], walked: [] });
      }
    }
    expect(thrown).toEqual([]);
    const known = new Set(FLIGHT_BASELINE.filter((b) => b.depth <= DEPTH).map((b) => b.cause));
    const fresh = [...causes.keys()].filter((k) => !known.has(k)).sort();
    const fixed = [...known].filter((k) => !causes.has(k)).sort();
    expect({ fresh, fixed }).toEqual({ fresh: [], fixed: [] });
    // (its time: in one process ≈ 544 to 775 s here among 8 workers, 801 to 2 087 s on the CI's runner — past this limit on
    // 27 Dec 2026, run 52132394882, nothing found. The limit is a guard against a hang, not a budget.)
  }, 1_800_000);
});
