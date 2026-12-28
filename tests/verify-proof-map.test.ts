// The proofs' map holds (src/verify/proof-map.ts, scripts/proof-map.ts): every file of src/ has its proof named — an explorer, a
// unit test, an e2e, data, an inventory —, or is a dated debt, and the debts never grow. Witnesses (rule 3): a file outside the
// map, a debt more, a proof renamed are each seen.
import { expect, test } from "bun:test";
import { mapProblems, proofMap } from "../scripts/proof-map";
import { classify, DEBT_FILES, entryOf, PROOF_MAP } from "../src/verify/proof-map";

const report = proofMap();

test("every file of src/ has its proof named; every proof named exists; the debts within the ratchet", () => {
  expect(mapProblems(report)).toEqual([]);
  expect(report.debts.length).toBe(DEBT_FILES);
  // (each debt dated, its reason and its way out said)
  for (const d of report.debts) {
    expect(d.entry?.since).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(d.entry?.why.length).toBeGreaterThan(20);
    expect(d.entry?.next?.length).toBeGreaterThan(10);
  }
});

test("the longest prefix wins: a file of a folder proved by e2e can be a debt of its own", () => {
  expect(entryOf("src/studio/film-clock.ts")?.kind).toBe("debt");
  expect(entryOf("src/studio/other.ts")?.kind).toBe("e2e");
  expect(entryOf("src/nowhere/x.ts")).toBeNull();
});

test("witness: a file no explorer, unit test nor entry takes is reported", () => {
  const c = classify(
    ["src/nowhere/new.ts"],
    () => [],
    () => [],
  );
  expect(c[0]!.kind).toBeNull();
  expect(mapProblems({ ...report, unmapped: ["src/nowhere/new.ts"] })).toEqual([expect.stringContaining("src/nowhere/new.ts")]);
});

test("witness: a debt more fails the ratchet, a debt less asks to lower it", () => {
  const extra = { ...report, debts: [...report.debts, { ...report.debts[0]!, file: "src/x.ts" }] };
  expect(mapProblems(extra)).toEqual([expect.stringContaining("the ratchet allows")]);
  const fewer = { ...report, debts: report.debts.slice(1) };
  expect(mapProblems(fewer)).toEqual([expect.stringContaining("lower DEBT_FILES")]);
});

test("witness: a proof renamed or an entry nothing falls in is seen", () => {
  expect(mapProblems({ ...report, missing: [{ prefix: "src/gis/", by: "gis-renamed" }] })).toEqual([
    expect.stringContaining("gis-renamed"),
  ]);
  expect(mapProblems({ ...report, dead: ["src/gone/"] })).toEqual([expect.stringContaining("src/gone/")]);
  // (the real map has no dead entry: every prefix takes a file)
  expect(report.dead).toEqual([]);
  expect(PROOF_MAP.length).toBeGreaterThan(30);
});
