// The proofs' map read on the repository (src/verify/proof-map.ts): every file of src/ and what proves it — an explorer's guard, a
// unit test's import, the map's entry —, the files not in the map, the debts. Shared by tests/verify-proof-map.test.ts, the
// dashboard's Proofs view and the pre-push.
//
//   bun scripts/proof-map.ts            the summary by kind and by folder, the debts
//   bun scripts/proof-map.ts --check    fails when a file is not in the map or the debt grew (≈ 0.3 s)
//   bun scripts/proof-map.ts --json     the whole classification
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, normalize, resolve } from "node:path";
import { EXPLORERS, guardMatches } from "../src/verify/explorers";
import { type Classified, classify, DEBT_FILES, PROOF_MAP, type ProofKind } from "../src/verify/proof-map";

const ROOT = resolve(import.meta.dir, "..");

export interface ProofMapReport {
  files: number;
  byKind: Record<ProofKind, number>;
  /** files with no proof named: an error */
  unmapped: string[];
  debts: Classified[];
  /** an entry's proof that does not exist (an e2e renamed, a test removed) */
  missing: { prefix: string; by: string }[];
  /** entries nothing falls in any more */
  dead: string[];
  classified: Classified[];
}

const tr = new Bun.Transpiler({ loader: "ts" });

/** The unit tests (tests/**\/*.test.ts but the e2e's) and the src files each imports directly. */
function unitImports(): Map<string, string[]> {
  const by = new Map<string, string[]>();
  for (const t of new Bun.Glob("tests/**/*.test.ts").scanSync(ROOT)) {
    if (t.includes("/e2e/")) continue;
    let imps: { path: string }[] = [];
    try {
      imps = tr.scanImports(readFileSync(join(ROOT, t), "utf8"));
    } catch {
      continue;
    }
    for (const i of imps) {
      if (!i.path.startsWith(".")) continue;
      let p = normalize(join(dirname(t), i.path));
      if (!p.endsWith(".ts")) p += existsSync(join(ROOT, `${p}.ts`)) ? ".ts" : "/index.ts";
      if (!p.startsWith("src/")) continue;
      const l = by.get(p) ?? [];
      l.push(t);
      by.set(p, l);
    }
  }
  return by;
}

/** The map's proof file: an e2e by its name, else a path. */
export const proofPath = (by: string) =>
  by.includes("/")
    ? by
    : existsSync(join(ROOT, `tests/e2e/${by}.e2e.test.ts`))
      ? `tests/e2e/${by}.e2e.test.ts`
      : `tests/e2e/probes/${by}.e2e.test.ts`;

export function proofMap(): ProofMapReport {
  const files = [...new Bun.Glob("src/**/*.ts").scanSync(ROOT)].filter((f) => !f.endsWith(".d.ts")).sort();
  const units = unitImports();
  const all = classify(
    files,
    (f) => EXPLORERS.filter((e) => e.guards.some((g) => guardMatches(g, f))).map((e) => e.file),
    (f) => units.get(f) ?? [],
  );
  const classified = all.filter((c): c is Classified => c.kind !== null);
  const byKind = { explorer: 0, unit: 0, e2e: 0, data: 0, inventory: 0, debt: 0 } as Record<ProofKind, number>;
  for (const c of classified) byKind[c.kind]++;
  const used = new Set(classified.map((c) => c.entry?.prefix).filter(Boolean));
  return {
    files: files.length,
    byKind,
    unmapped: all.filter((c) => c.kind === null).map((c) => c.file),
    debts: classified.filter((c) => c.kind === "debt"),
    missing: PROOF_MAP.flatMap((e) => e.by.filter((b) => !existsSync(join(ROOT, proofPath(b)))).map((b) => ({ prefix: e.prefix, by: b }))),
    dead: PROOF_MAP.filter((e) => !used.has(e.prefix)).map((e) => e.prefix),
    classified,
  };
}

/** What is wrong with the map now (empty: it holds). */
export function mapProblems(r: ProofMapReport): string[] {
  return [
    ...r.unmapped.map((f) => `${f}: no proof named — an explorer's guard, a unit test, or an entry of src/verify/proof-map.ts`),
    ...r.missing.map((m) => `${m.prefix}: its proof ${m.by} does not exist`),
    ...r.dead.map((p) => `${p}: an entry no file falls in (remove it)`),
    ...(r.debts.length > DEBT_FILES
      ? [`${r.debts.length} files in debt, the ratchet allows ${DEBT_FILES}: prove one, do not add one`]
      : []),
    ...(r.debts.length < DEBT_FILES ? [`${r.debts.length} files in debt, fewer than the ratchet's ${DEBT_FILES}: lower DEBT_FILES`] : []),
  ];
}

if (import.meta.main) {
  const r = proofMap();
  if (process.argv.includes("--json")) console.log(JSON.stringify(r, null, 1));
  else {
    const pct = (n: number) => `${((n / r.files) * 100).toFixed(0)} %`;
    console.log(`proof map: ${r.files} files of src/`);
    for (const [k, n] of Object.entries(r.byKind)) console.log(`  ${k.padEnd(10)} ${String(n).padStart(4)}  ${pct(n)}`);
    if (r.debts.length) {
      console.log(`debts (${r.debts.length}, ratchet ${DEBT_FILES}):`);
      for (const d of r.debts) console.log(`  ${d.file} — ${d.entry?.why}\n    next: ${d.entry?.next}`);
    }
  }
  const problems = mapProblems(r);
  for (const p of problems) console.log(`✗ ${p}`);
  if (process.argv.includes("--check")) process.exit(problems.length ? 1 : 0);
}
