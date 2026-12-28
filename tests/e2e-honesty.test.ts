import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { auditAllE2e } from "../scripts/e2e-taxonomy";
import { budgetOf } from "../scripts/lib/e2e-journal";

// The e2e that verify nothing (audit 2026-11-10, QA-08; wave 3.10), kept from coming back: a file without an `expect(` says
// so in its header (« no assertion »: a measure or a probe, its figures read, not judged); no wait is swallowed in
// silence — `waitFor(…).catch(() => {})` let a missing condition go by unseen (92 of them in 68 files on 13 Nov 2026): a wait
// that may not be met is `app.waitOptional(…)`, which says what was not met. The probes (`zz-`) are not tracked.

const DIR = `${import.meta.dir}/e2e`;
const files = readdirSync(DIR).filter((f) => f.endsWith(".e2e.test.ts") && !f.startsWith("zz-"));
const text = (f: string) => readFileSync(`${DIR}/${f}`, "utf8");
/** the header: the first block of line comments after the imports */
const header = (s: string) => {
  const L = s.split("\n");
  const i = L.findIndex((l) => l.startsWith("// "));
  if (i < 0) return "";
  let j = i;
  while (j < L.length && L[j]!.startsWith("//")) j++;
  return L.slice(i, j).join("\n");
};
/** the session of the rendering's files, its own to change (CLAUDE.md, 13 Nov 2026): their swallowed waits counted, not changed */
const OTHERS = /^(j0-|j2|motion-quality)/;

test("every e2e asserts something, or says in its header that it is a measure (« no assertion »)", () => {
  const silent = files.filter((f) => !/expect\(/.test(text(f)) && !/no assertion/i.test(header(text(f))));
  expect(silent).toEqual([]);
});

test("no wait swallowed in silence: waitFor(…).catch(() => {}) replaced by app.waitOptional", () => {
  const swallowed = (f: string) => (text(f).match(/\.waitFor\([^;]*?\)\.catch\(\(\) => \{\}\)/g) ?? []).length;
  const mine = files.filter((f) => !OTHERS.test(f) && swallowed(f) > 0);
  expect(mine).toEqual([]);
  // (the rendering session's: counted — at most what they had on 13 Nov 2026 —, for it to take up)
  const theirs = files.filter((f) => OTHERS.test(f)).reduce((n, f) => n + swallowed(f), 0);
  expect(theirs).toBeLessThanOrEqual(1);
});

// (17 Dec 2026: a probe's top-level beforeAll booted the page under the CI's plain `bun test` — no E2E=1, no GPU —, « the page's start:
// the page failed », the main revision's build red. A file's own beforeAll — at its top level, not inside a describe.skipIf(!E2E) —
// that boots a page asks for E2E first)
const DEEP = (d: string): string[] =>
  readdirSync(d, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? DEEP(`${d}/${e.name}`) : e.name.endsWith(".e2e.test.ts") ? [`${d}/${e.name}`] : [],
  );
/** the top-level beforeAll blocks that reach App.boot( without an E2E check before it */
export function unguardedBoots(src: string): number {
  let n = 0;
  for (const m of src.matchAll(/^beforeAll\(/gm)) {
    const body = src.slice(m.index!, m.index! + 4000);
    const boot = body.indexOf("App.boot(");
    const end = body.search(/\n\}\)?[,;]?/);
    if (boot < 0 || (end >= 0 && end < boot)) continue;
    if (!/\bE2E\b/.test(body.slice(0, boot))) n++;
  }
  return n;
}
test("a top-level beforeAll boots a page only under E2E=1 (the CI's unit run has no GPU)", () => {
  const bad = DEEP(DIR).filter((f) => unguardedBoots(readFileSync(f, "utf8")) > 0);
  expect(bad.map((f) => f.slice(DIR.length + 1))).toEqual([]);
  // (witnesses: the probe's old block seen, the guarded one and a describe's indented one not)
  expect(unguardedBoots("beforeAll(async () => {\n  app = await App.boot({});\n});\n")).toBe(1);
  expect(unguardedBoots("beforeAll(async () => {\n  if (!E2E) return;\n  app = await App.boot({});\n});\n")).toBe(0);
  expect(unguardedBoots("describe.skipIf(!E2E)('x', () => {\n  beforeAll(async () => {\n    app = await App.boot({});\n  });\n});\n")).toBe(
    0,
  );
});

// (28 Dec 2026, PLAN-VERIFICATION-RAPIDE lot 8: the e2e, films and measures were a third of the sessions' time, and 35 of these files said
// nowhere what they cost)
test("every measure and every film says what it takes, in its header (« Duration: ~4 min »)", () => {
  const { entries } = auditAllE2e();
  const silent = entries.filter((e) => /^(probe-perf|tool-media)$/.test(e.cls) && budgetOf(readFileSync(e.file, "utf8")) === null);
  expect(silent.map((e) => e.file)).toEqual([]);
});
