import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { touchedExplorers } from "../scripts/gate";
import { chosen, deal, testFiles } from "../scripts/test-parts";
import { EXPLORERS } from "../src/verify/explorers";

// What the site waits for, and what is proved beside it (scripts/gate.ts, Sam's D1 and D4 of 28 Dec 2026): no explorer in neither.

const yml = (f: string) => readFileSync(join(import.meta.dir, "../.github/workflows", f), "utf8");
const TWO = [
  { file: "a-explore.test.ts", guards: ["src/law/"] },
  { file: "b-explore.test.ts", guards: [] },
];
const imports: Record<string, string[]> = {
  "tests/verify/a-explore.test.ts": ["tests/verify/world.ts"],
  "tests/verify/b-explore.test.ts": ["src/b.ts"],
  "tests/verify/world.ts": ["src/deep.ts"],
};
const touched = (...changed: string[]) => touchedExplorers(changed, (f) => imports[f] ?? [], TWO).touched;

test("touched: its own file, an import of an import, a guard; not another's", () => {
  expect(touched("tests/verify/b-explore.test.ts")).toEqual(["b-explore.test.ts"]);
  expect(touched("src/deep.ts")).toEqual(["a-explore.test.ts"]);
  expect(touched("src/law/x.ts", "docs/x.png")).toEqual(["a-explore.test.ts"]);
  expect(touched("src/other.ts", "README.md", "scripts/x.ts", ".gitignore")).toEqual([]);
});

test("a file nobody can follow touches them all", () => {
  for (const f of ["assets/f35/f35.bin", "bun.lock", "package.json", "tests/fixtures/x.pbf"])
    expect(touched(f)).toEqual(TWO.map((e) => e.file));
});

test("the real register: the controller touches most of them, the explorer's engine all of them, a document none", () => {
  expect(touchedExplorers(["tests/verify/explorer.ts"]).later.length).toBeLessThan(EXPLORERS.length / 3);
  expect(touchedExplorers(["src/controls.ts"]).touched.length).toBeGreaterThan(EXPLORERS.length / 2);
  expect(touchedExplorers(["docs/README.md"]).touched).toEqual([]);
});

test("every test before the site, but the explorers left for later; each of those in the proofs; nothing else can be left", () => {
  const files = testFiles();
  const later = ["orbiter-explore.test.ts", "launchpad-explore.test.ts"];
  // (a unit test named there is run all the same)
  const before = chosen(files, { later: JSON.stringify([...later, "../i18n.test.ts", "machine-that-is-not.test.ts"]) });
  expect(files.filter((f) => !before.includes(f)).sort()).toEqual(later.map((f) => `tests/verify/${f}`).sort());
  expect(chosen(files, { later: "" })).toEqual(files);
  const proofs = deal(chosen(files, { explorers: true }), {}, 4)
    .flat()
    .sort();
  expect(proofs).toEqual(EXPLORERS.map((e) => `tests/verify/${e.file}`).sort());
});

test("the workflows: the site's tests take the list, the proofs run every explorer on main, one at a time to its end", () => {
  expect(yml("pages.yml")).toContain("TESTS_LATER: ${{ needs.gate.outputs.later }}");
  const p = Bun.YAML.parse(yml("proofs.yml")) as {
    on: { push: { branches: string[] } };
    concurrency: { "cancel-in-progress": boolean };
    jobs: { explorers: { strategy: { matrix: { part: number[] } } } };
  };
  expect(p.on.push.branches).toEqual(["main"]);
  expect(p.concurrency["cancel-in-progress"]).toBe(false);
  const { part } = p.jobs.explorers.strategy.matrix;
  expect(part).toEqual(part.map((_, i) => i + 1));
  expect(yml("proofs.yml")).toContain(`bun scripts/test-parts.ts \${{ matrix.part }}/${part.length} --explorers --parallel`);
});
