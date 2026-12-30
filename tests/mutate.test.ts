import { describe, expect, test } from "bun:test";
import { lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  changedLines,
  type Domain,
  DOMAINS,
  equivalentsOf,
  goesThrough,
  judgedBy,
  leastOf,
  linesOf,
  makeCopy,
  mergeParts,
  type Mutant,
  NIGHT_SAID,
  nightlyJobs,
  nightSaid,
  onChanged,
  type Part,
  perFile,
  perTest,
  raisedFloors,
  readFloors,
  shardOf,
} from "../scripts/mutate";
import { GUIDANCE } from "../src/controller/guidance";

// The mutation bench's mutants (scripts/mutate.ts, PLAN-VERIFICATION-REELLE V4): what it would run, checked without running it.
// A bench that silently generates fewer mutants scores itself higher — this keeps every operator and every site in it.

const ROOT = join(import.meta.dir, "..");
const read = (f: string) => readFileSync(join(ROOT, f), "utf8");

describe("the mutation bench's guidance domain", () => {
  const D = DOMAINS.find((d) => d.id === "guidance")!;
  const ms = D.mutants(read);

  test("every operator present, every mutant a real change at its place", () => {
    const ops = new Set(ms.map((m) => m.op));
    for (const op of [
      "arbiter-call-removed",
      "owner-off-noop",
      "craft-flag-flipped",
      "variant-flipped",
      "guard-disabled",
      "statement-removed",
    ])
      expect(ops).toContain(op as never);
    for (const m of ms) {
      expect(m.before).not.toBe(m.after);
      expect(read(m.file).slice(m.start, m.end)).toBe(m.before);
    }
    expect(new Set(ms.map((m) => m.id)).size).toBe(ms.length);
  });

  test("each owner of the arbiter's table has its « let go » mutated; each start's two calls are taken out", () => {
    for (const g of GUIDANCE) expect(ms.some((m) => m.op === "owner-off-noop" && m.id.endsWith(`:${g.id}`))).toBe(true);
    // (the starts: every call site in the game's code, both the « who may » and the « take »)
    const calls = (name: string) =>
      [...new Bun.Glob("src/{controller,ui}/**/*.ts").scanSync({ cwd: ROOT })]
        .filter((f) => f !== "src/controller/guidance.ts")
        .reduce((n, f) => n + (read(f).match(new RegExp(`\\.${name}\\(`, "g"))?.length ?? 0), 0);
    const removed = ms.filter((m) => m.op === "arbiter-call-removed" && !m.id.includes("releaseGuidance"));
    expect(removed.filter((m) => m.id.includes(":may:")).length).toBe(calls("guidanceRefusal"));
    expect(removed.filter((m) => !m.id.includes(":may:")).length).toBe(calls("takeGuidance"));
    console.log(
      `  ${ms.length} mutants: ${[...new Set(ms.map((m) => m.op))].map((o) => `${o} ${ms.filter((m) => m.op === o).length}`).join(", ")}`,
    );
  });
});

describe("the mutation bench's escape domain", () => {
  const D = DOMAINS.find((d) => d.id === "escape")!;
  const ms = D.mutants(read);

  test("every rule of the table disabled once, every surface that gives its element has it taken away, each a real change", () => {
    for (const op of ["rule-disabled", "comparison-flipped", "guard-disabled", "statement-removed", "escape-element-removed"])
      expect(new Set(ms.map((m) => m.op))).toContain(op as never);
    for (const m of ms) {
      expect(m.before).not.toBe(m.after);
      expect(read(m.file).slice(m.start, m.end)).toBe(m.before);
    }
    // (the six rules of ESCAPE_RULES)
    expect(ms.filter((m) => m.op === "rule-disabled").length).toBe(6);
    expect(new Set(ms.map((m) => m.id)).size).toBe(ms.length);
  });
});

// A `covered` domain runs on a mutant only the tests that go through its line (27 Dec 2026): a test left out by mistake would make a
// survivor of a defect that is seen.
test("a copy has all of the tree's root: the code its own, the rest linked, a folder added tomorrow too", () => {
  const root = mkdtempSync(join(tmpdir(), "copy-of-"));
  for (const p of ["src", "devices", "written-tomorrow", ".git", "remote-results"]) mkdirSync(join(root, p));
  const dir = makeCopy(root);
  try {
    expect(readdirSync(dir).sort()).toEqual(["devices", "src", "written-tomorrow"]);
    expect(["devices", "src"].map((p) => lstatSync(join(dir, p)).isSymbolicLink())).toEqual([true, false]);
  } finally {
    for (const d of [dir, root]) rmSync(d, { recursive: true, force: true });
  }
});

test("every choice of tests by name (« -t ») names one of its files' tests: a name changed is no test left out in silence", () => {
  const lost: string[] = [];
  for (const d of DOMAINS)
    for (const c of d.verify) {
      const t = c.indexOf("-t");
      if (t < 0) continue;
      const files = c.filter((a) => a.endsWith(".test.ts")).map(read);
      // (the titles as written: « ${…} » any text)
      const titles = files.flatMap((f) =>
        [...f.matchAll(/\b(?:test|describe)\w*(?:\.\w+(?:\([^)]*\))?)*\(\s*(["'`])((?:\\.|(?!\1).)*)\1/gs)].map((m) => m[2]!),
      );
      for (const one of c[t + 1]!.split("|")) if (!titles.some((x) => new RegExp(one).test(x))) lost.push(`${d.id}: « ${one} »`);
    }
  expect(lost).toEqual([]);
});

describe("the tests a mutant is judged by", () => {
  const u = { lines: linesOf("SF:src/a.ts\nDA:3,0\nDA:4,2\nDA:9,0\nend_of_record\nSF:src/b.ts\nDA:1,1\nend_of_record\n") };
  test("those that go through one of its lines; all that load its file when none of them is counted", () => {
    expect(goesThrough(u, "src/a.ts", 4, 4)).toBe(true);
    expect(goesThrough(u, "src/a.ts", 3, 4)).toBe(true);
    expect(goesThrough(u, "src/a.ts", 9, 11)).toBe(false);
    expect(goesThrough(u, "src/a.ts", 5, 7)).toBe(true);
    expect(goesThrough(u, "src/c.ts", 4, 4)).toBe(false);
  });
  test("a line counted 0 is no proof it was not run: the tests that load its file judge it too, after the others", () => {
    const other = { lines: linesOf("SF:src/a.ts\nDA:3,5\nend_of_record\n") };
    const none = { lines: linesOf("SF:src/b.ts\nDA:1,1\nend_of_record\n") };
    expect(judgedBy([u, none, other], "src/a.ts", 3, 3)).toEqual({ first: [other], then: [u] });
    expect(judgedBy([u, none], "src/c.ts", 3, 3)).toEqual({ first: [], then: [] });
  });
  test("a file a command; a long test alone, every other in what is left — one added later too", () => {
    const cmd = ["env", "D=3", "bun", "test", "--bail", "tests/a.test.ts"];
    expect(perFile([[...cmd, "tests/b.test.ts"], cmd])).toEqual([cmd, [...cmd.slice(0, 5), "tests/b.test.ts"], cmd]);
    const names = ["HELI-1…8 (all)", "HELI-14: the yard", "quick", "quicker"];
    const cut = perTest(
      cmd,
      names.map((name, k) => ({ name, ms: k < 2 ? 9000 : 10 })),
    );
    expect(cut.length).toBe(3);
    const taken = (name: string) => cut.filter((c) => new RegExp(c.at(-1)!).test(`the suite ${name}`)).length;
    for (const name of [...names, "written tomorrow"]) expect([name, taken(name)]).toEqual([name, 1]);
    // (nothing long, or already a choice of tests: left whole; a name inside another's: not taken alone)
    expect(perTest(cmd, [{ name: "x", ms: 9 }])).toEqual([cmd]);
    expect(
      perTest(
        [...cmd, "-t", "x"],
        [
          { name: "x", ms: 9000 },
          { name: "y", ms: 9 },
        ],
      ).length,
    ).toBe(1);
    expect(
      perTest(cmd, [
        { name: "a", ms: 9000 },
        { name: "a b", ms: 9 },
      ]),
    ).toEqual([cmd]);
  });
});

// Each explorer is proved by the bench (9 Dec 2026, the proof map's lot 4): a domain whose verification runs it, or a reason.
describe("every explorer has its mutation domain or a stated reason", () => {
  const { EXPLORERS } = require("../src/verify/explorers") as typeof import("../src/verify/explorers");
  const { NO_MUTATION, domainsOf } = require("../scripts/mutate") as typeof import("../scripts/mutate");
  const holes = (exp: readonly { file: string }[], no: Record<string, string>) =>
    exp.filter((e) => !domainsOf(e.file).length && !no[e.file]).map((e) => e.file);

  test("none without either; no reason for an explorer a domain proves; no reason for an explorer gone", () => {
    expect(holes(EXPLORERS, NO_MUTATION)).toEqual([]);
    expect(Object.keys(NO_MUTATION).filter((f) => domainsOf(f).length)).toEqual([]);
    expect(Object.keys(NO_MUTATION).filter((f) => !EXPLORERS.some((e) => e.file === f))).toEqual([]);
  });

  test("witnesses: an explorer added without a domain is seen; the register as it is is clean", () => {
    expect(holes([...EXPLORERS, { file: "new-explore.test.ts" }], NO_MUTATION)).toEqual(["new-explore.test.ts"]);
    const { "settings-parity.test.ts": _, ...rest } = NO_MUTATION;
    expect(holes(EXPLORERS, rest)).toEqual(["settings-parity.test.ts"]);
  });

  test("each claim of equivalence names a mutant of today's code, and no line number: the code moves, the claim stays", () => {
    for (const d of DOMAINS) {
      expect([d.id, equivalentsOf(d, d.mutants(read)).lost]).toEqual([d.id, []]);
      expect(Object.keys(d.equivalent ?? {}).filter((k) => /\.ts:\d/.test(k))).toEqual([]);
    }
  });

  test("witnesses: a claim holds when its line moves, names the one it says of two alike, is told lost once its text is gone", () => {
    const at = (line: number, text: string) => ({ id: `statement-removed:a.ts:${line}:f:${text}` }) as Mutant;
    const of = (key: string, ms: Mutant[]) => {
      const r = equivalentsOf({ equivalent: { [key]: "why" } } as unknown as Domain, ms);
      return [[...r.of.keys()].map((m) => m.id), r.lost.length];
    };
    const two = [at(3, "x = 0;"), at(9, "x = 0;")];
    expect(of("a.ts:f:x = 0;", [two[1]!])).toEqual([[two[1]!.id], 0]);
    expect(of("a.ts:f:x = 0;", two)).toEqual([two.map((m) => m.id), 0]);
    expect(of("a.ts:f:x = 0; #2", two)).toEqual([[two[1]!.id], 0]);
    expect(of("a.ts:f:x = 0; #2", [two[0]!])).toEqual([[], 1]);
    expect(of("a.ts:f:x = 1;", two)).toEqual([[], 1]);
  });

  test("each new domain's mutants are real changes at their place, each id once", () => {
    for (const d of DOMAINS) {
      const ms = d.mutants(read);
      expect(ms.length).toBeGreaterThan(0);
      for (const m of ms) expect(read(m.file).slice(m.start, m.end)).toBe(m.before);
      expect(new Set(ms.map((m) => m.id)).size).toBe(ms.length);
    }
  });
});

// (27 Dec 2026: drone and aar-law stopped at GitHub's 350 min, no score for days)
describe("the nightly's shards", () => {
  const part = (ran: number[], survived: number[] = [], commit = "a"): Part => ({ domain: "x", commit, ran, survived });

  test("every mutant of every domain in exactly one job", () => {
    for (const d of DOMAINS) {
      const n = d.mutants(read).length;
      const jobs = nightlyJobs().filter((j) => j.domain === d.id);
      const ran = jobs.flatMap((j) => shardOf(n, ...(j.shard.split("/").map(Number) as [number, number])));
      expect(ran.sort((a, b) => a - b)).toEqual(Array.from({ length: n }, (_, k) => k));
    }
    const names = nightlyJobs().map((j) => j.name);
    expect(new Set(names).size).toBe(names.length);
  });

  test("the parts together give the survivors; a part missing, twice, too far or of another commit gives no score", () => {
    const [a, b] = [part(shardOf(5, 1, 2), [4]), part(shardOf(5, 2, 2), [1])];
    expect(mergeParts(5, [a, b])).toEqual({ survived: [1, 4], wrong: [] });
    expect(mergeParts(5, []).wrong).toEqual(["5 of 5 mutants judged by no part"]);
    expect(mergeParts(5, [a]).wrong).toEqual(["2 of 5 mutants judged by no part"]);
    expect(mergeParts(5, [a, b, b]).wrong).toEqual(["mutants judged by two parts"]);
    expect(mergeParts(4, [a, b]).wrong).toEqual(["mutants the domain does not have"]);
    expect(mergeParts(5, [a, { ...b, commit: "c" }]).wrong).toEqual(["parts of several commits"]);
  });
});

describe("a lot's own mutants (--base): those on the lines it changes", () => {
  const lines = changedLines(
    "--- a/src/x.ts\n+++ b/src/x.ts\n@@ -3 +3,2 @@ f\n-a\n+b\n+c\n@@ -9,2 +10,0 @@\n-d\n-e\n--- a/src/y.ts\n+++ b/src/y.ts\n@@ -1 +1 @@\n",
  );
  test("the diff read: lines added, rewritten, taken out, file by file", () => {
    expect([...lines]).toEqual([
      [
        "src/x.ts",
        [
          [3, 4],
          [10, 10],
        ],
      ],
      ["src/y.ts", [[1, 1]]],
    ]);
  });
  test("a mutant of several lines counts for each; one beside, or in another file, does not", () => {
    const m = (file: string, line: number, before = "x") => onChanged({ file, line, before }, lines);
    expect([m("src/x.ts", 4), m("src/x.ts", 1, "a\nb\nc"), m("src/x.ts", 10)]).toEqual([true, true, true]);
    expect([m("src/x.ts", 2), m("src/x.ts", 5), m("src/z.ts", 3)]).toEqual([false, false, false]);
  });
});

describe("the floors (Sam, 28 Dec 2026): a domain never under its best score", () => {
  const f = { a: { score: 0.4, from: "x" }, b: { score: 0.95, from: "x" } };
  test("the floor holds a domain; the goal, one that has none", () => {
    expect([leastOf({ id: "a", threshold: 0.9 }, f), leastOf({ id: "c", threshold: 0.9 }, f)]).toEqual([0.4, 0.9]);
  });
  test("a better night raises it, a worse one changes nothing, the goal reached gives a first one", () => {
    const n = (domain: string, score: number) => ({ domain, score, threshold: 0.9 });
    const next = raisedFloors(f, [n("a", 0.5), n("b", 0.91), n("c", 0.9), n("d", 0.8)], "night");
    expect(next).toEqual({ a: { score: 0.5, from: "night" }, b: f.b, c: { score: 0.9, from: "night" } });
  });
  test("a night said whole: under its floor or its goal, without a score; nothing when all hold", () => {
    const ds = ["a", "b", "c", "d"].map((id) => ({ id, threshold: 0.9 }));
    const f = { a: { score: 1, from: "x" }, b: { score: 0.5, from: "x" } };
    const s = (domain: string, score: number) => ({ domain, score });
    const all = nightSaid(ds, [s("a", 0.79), s("b", 0.5), s("c", 0.222)], f);
    expect(all.failed).toBe(`${NIGHT_SAID}2 under their floor — c 22.2 (90.0), a 79.0 (100.0) ; 1 without a score — d`);
    expect(all.table.length).toBe(6);
    expect(nightSaid(ds, [s("a", 1), s("b", 0.6), s("c", 0.9), s("d", 0.95)], f).failed).toBeNull();
  });
  test("every floor kept is a domain's, and a score", () => {
    const kept = readFloors();
    expect(Object.keys(kept).filter((k) => !DOMAINS.some((d) => d.id === k))).toEqual([]);
    expect(Object.values(kept).every((x) => x.score > 0 && x.score <= 1 && !!x.from)).toBe(true);
  });
});
