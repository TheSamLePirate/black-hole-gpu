import { expect, test } from "bun:test";
import { Glob } from "bun";

// Every e2e waits for its campaign: it is skipped unless E2E=1 (tests/e2e/lib/app.ts). `bun test` in the CI reads them all: one without its
// guard opens a page there, on a machine without a GPU, and stops the site's deployment (27 Dec 2026: two probes, tests/e2e/probes/).
const guarded = (src: string) => /\bskipIf\(\s*[^)]*(E2E|PROMO|[A-Z]{3,})/.test(src);

test("the witnesses: a bare test seen, a guarded one not", () => {
  expect(guarded(`test("vab", async () => {});`)).toBe(false);
  expect(guarded(`test.skipIf(!E2E)("vab", async () => {});`)).toBe(true);
});

test("no e2e without its guard", async () => {
  const bare: string[] = [];
  for (const dir of ["tests/e2e", "scripts/media"])
    for await (const f of new Glob("**/*.e2e.test.ts").scan(dir))
      if (!f.includes("zz-") && !guarded(await Bun.file(`${dir}/${f}`).text())) bare.push(`${dir}/${f}`);
  expect(bare).toEqual([]);
});
