// A measure of speed holds the whole Mac, its processor too (scripts/lib/calm.ts): the repository's heavy tools wait for its end, and nothing
// else makes them wait. docs/PLAN-ORCHESTRATEUR-E2E.md OR0.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterMeasure } from "../scripts/lib/calm";
import type { Holder } from "../scripts/lib/chrome-lock";

const held = (calm?: boolean): Holder => ({ pid: 1, label: "the shore's cost", cwd: "", host: "", since: Date.now(), calm });
/** The seconds waited, and what was said, over the holders seen turn after turn. */
const waited = async (seen: (Holder | null)[], mine = false) => {
  const said: string[] = [];
  let s = 0;
  let i = 0;
  await afterMeasure("check", {
    now: () => seen[Math.min(i++, seen.length - 1)]!,
    mine: () => mine,
    sleep: async (ms) => void (s += ms / 1000),
    say: (x) => said.push(x),
  });
  return { s, said };
};

test("a measure is waited for, said once a minute; a picture, an e2e, a free Mac, the measure's own tools are not", async () => {
  const long = await waited([...Array(61).fill(held(true)), null]);
  expect([long.s, long.said.length]).toEqual([122, 3]);
  expect(long.said[0]).toContain("waiting — « the shore's cost » measures on this Mac");
  for (const [seen, mine] of [
    [[null], false],
    [[held()], false],
    [[held(true)], true],
  ] as const)
    expect(await waited([...seen], mine)).toEqual({ s: 0, said: [] });
  // (the next in the queue draws only: no longer a measure)
  expect((await waited([held(true), held()])).s).toBe(2);
});

test("told not to wait: it starts, and says what it spoils", async () => {
  process.env.KERR_NOT_CALM = "1";
  try {
    const { s, said } = await waited([held(true)]);
    expect([s, said.length]).toEqual([0, 1]);
    expect(said[0]).toContain("worth nothing");
  } finally {
    delete process.env.KERR_NOT_CALM;
  }
});

test("the heavy tools look before they start", () => {
  for (const f of ["push-tests", "pre-push", "explore", "mutate"])
    expect([f, /await afterMeasure\(/.test(readFileSync(join(import.meta.dir, `../scripts/${f}.ts`), "utf8"))]).toEqual([f, true]);
});
