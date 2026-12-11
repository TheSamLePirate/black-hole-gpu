import { beforeAll, describe, expect, test } from "bun:test";
import { coverageOf } from "../../src/verify/coverage";
import { GUIDANCE_MACHINE } from "../../src/verify/machines/guidance";
import { explore } from "./explorer";
import { GUIDANCE_HOLES } from "./coverage-baseline";
import { FLIGHT_BASELINE } from "./flight-baseline";
import { loadEdwardsData, WORLDS } from "./flight-world";
import { DEPTH, machineSeen, guidanceEdges, spec, END_RUNS, flyToEnd, PROBES, probeFrom, show } from "./flight-explore-lib";

// The aircraft's automations explored on the REAL controller (docs/PLAN-VERIFICATION-REELLE.md, lots V1 and V4): every sequence
// of the real actions up to EXPLORE_DEPTH (default 2) from each of the worlds of flight-world.ts (in the air, over the carrier in
// each F-35 version, on its deck, on the runway), the invariants of src/verify/flight-invariants.ts checked on the live state
// after each action and after a moment of flight; and each world's `live` orders engaged from its start.
//
// Each violation is reduced to its cause — "action A left automation B engaged" (FLT-1, FLT-5), "invariant I after action A"
// otherwise — and compared with the dated baseline (flight-baseline.ts): a cause not in it fails (a regression), a cause in it
// no longer found fails too (fixed: take it out — the ratchet only goes down).

// (its orders, its witnesses: flight-orders-explore.test.ts — the same worlds, side by side with this one)

// (Edwards' real airfields and approaches, whatever file ran before — flight-world.ts loadEdwardsData)
beforeAll(async () => {
  expect(await loadEdwardsData()).toBeGreaterThan(0);
});

describe("aircraft automations, explored on the real controller", () => {
  test("no cause beyond the dated baseline, none of the baseline gone unnoticed", () => {
    const causes = new Map<string, string[]>();
    const thrown: unknown[] = [];
    for (const w of WORLDS) {
      const r = explore(spec(causes, {}, w, w === WORLDS[0] ? "" : `[${w.id}] `));
      console.log(`  world ${w.id} — ${w.text}`);
      show(r, causes);
      thrown.push(...r.thrown.map((x) => ({ world: w.id, ...x })));
      // (the mutation bench — scripts/mutate.ts — asks only whether a cause is found: the first world with one is enough)
      if (process.env.EXPLORE_BAIL && (causes.size || r.thrown.length)) break;
    }
    if (!process.env.EXPLORE_BAIL) for (const e of END_RUNS) flyToEnd(e, causes);
    if (!process.env.EXPLORE_BAIL) for (const p of PROBES) probeFrom(p, causes);
    console.log(`  machine: ${GUIDANCE_MACHINE.states.length} states, ${machineSeen.size} distinct real steps inside it`);
    // (V11: the machine's edges walked by the real code, the holes listed — all the worlds explored, not a bench's bail)
    if (!process.env.EXPLORE_BAIL) {
      const cov = coverageOf(GUIDANCE_MACHINE, guidanceEdges);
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
    // (its time: ≈ 544 s here among 8 workers; on the CI's runner 801 s and 813 s (9–10 Dec), then 1 156 s the day another
    // explorer (track-play) joined the parallel suite — 10 Dec, run 48558735914, timed out at 900 s. The limit is a guard
    // against a hang, not a budget: 1 800 s. The cure is to share its worlds between files, its coverage ratchet summed.)
  }, 1_800_000);
});
