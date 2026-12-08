import { expect, test } from "bun:test";
import ts from "typescript";

// The tests' helper modules never await at their top level (8 Dec 2026). Under `bun test --parallel` — the CI's — a module
// awaiting at its top left its exports uninitialised for the files importing it: tests/verify/flight-world.ts read the
// Ford's deck with `await Bun.file(…)`, and WORLDS / FLIGHT_ACTIONS were « accessed before initialization » in 12 to 19 tests
// of every main push from 840a03ab3 to e97d030b9 — no deploy for five hours; locally, without --parallel, all passed.

/** The top-level awaits of a module's text: an `await` (or `for await`) with no function around it. */
export function topLevelAwaits(file: string, text: string): string[] {
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const out: string[] = [];
  const visit = (n: ts.Node, inFn: boolean) => {
    const fn = inFn || ts.isFunctionLike(n) || ts.isClassStaticBlockDeclaration(n);
    const awaited = ts.isAwaitExpression(n) || (ts.isForOfStatement(n) && !!n.awaitModifier);
    if (awaited && !inFn) out.push(`${file}:${sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1}`);
    n.forEachChild((c) => visit(c, fn));
  };
  visit(sf, false);
  return out;
}

test("no helper module of the tests awaits at its top level", async () => {
  const found: string[] = [];
  // (the unit suite's helpers — what `bun test --parallel` loads; tests/e2e/lib's run in the e2e, one file a Chrome)
  for (const dir of ["tests/verify", "tests/helpers"]) {
    for (const f of new Bun.Glob(`${dir}/*.ts`).scanSync()) {
      if (/\.test\.ts$/.test(f)) continue;
      found.push(...topLevelAwaits(f, await Bun.file(f).text()));
    }
  }
  expect(found).toEqual([]);
});

test("witnesses: a top-level await is seen, one inside a function is not", () => {
  expect(topLevelAwaits("a.ts", "const x = await fetch('u');")).toEqual(["a.ts:1"]);
  expect(topLevelAwaits("b.ts", "for await (const x of y) {}")).toEqual(["b.ts:1"]);
  expect(topLevelAwaits("c.ts", "async function f() { return await g(); }\nconst h = async () => await g();")).toEqual([]);
  expect(topLevelAwaits("d.ts", "class K { static { } m = async () => { await 1; } }")).toEqual([]);
});
