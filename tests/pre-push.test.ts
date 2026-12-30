import { expect, test } from "bun:test";
import { benchSaid, parsePushLines, redRuns, staleTimes, revisionsToCheck } from "../scripts/pre-push";

// The pre-push gate (audit 2026-11-10, QA-01) reads git's pre-push lines: each pushed revision checked once, a
// deletion skipped, a new branch's binaries counted from origin/main.

const Z = "0".repeat(40);
const A = "a".repeat(40);
const B = "b".repeat(40);
const C = "c".repeat(40);

test("git's pre-push lines read; blank and short lines ignored", () => {
  const refs = parsePushLines(`refs/heads/main ${A} refs/heads/main ${B}\n\n  \nbroken line\n`);
  expect(refs).toEqual([{ localRef: "refs/heads/main", localSha: A, remoteRef: "refs/heads/main", remoteSha: B }]);
});

test("each revision once; a deletion skipped; a new branch against the fallback base", () => {
  const refs = parsePushLines(
    [
      `refs/heads/main ${A} refs/heads/main ${B}`,
      `refs/heads/copy ${A} refs/heads/copy ${C}`,
      `(delete) ${Z} refs/heads/old ${C}`,
      `refs/heads/new ${C} refs/heads/new ${Z}`,
    ].join("\n"),
  );
  expect(revisionsToCheck(refs, "origin")).toEqual([
    { sha: A, base: B },
    { sha: C, base: "origin" },
  ]);
  expect(revisionsToCheck([], "origin")).toEqual([]);
});

test("a workflow left red on main is said, with its age and its run; a green one, or one only cancelled since, is not", () => {
  const at = (h: string) => `2026-12-28T${h}:00Z`;
  const run = (workflowName: string, conclusion: string, id: number, h: string) => ({
    workflowName,
    conclusion,
    url: `https://github.com/a/b/actions/runs/${id}`,
    displayTitle: "T",
    createdAt: at(h),
  });
  const now = Date.parse(at("10:30"));
  const said = redRuns(
    [
      run("Deploy to GitHub Pages", "cancelled", 3, "10:20"),
      run("Deploy to GitHub Pages", "failure", 2, "10:00"),
      run("Proofs", "success", 1, "09:00"),
      run("Proofs", "failure", 0, "08:00"),
    ],
    now,
  );
  expect(said.length).toBe(1);
  expect(said[0]).toContain("MAIN IS RED on the CI");
  expect(said[0]).toContain("30 min ago, « T »");
  expect(said[0]).toEndWith("--log-failed 2");
  expect(redRuns([run("Proofs", "failure", 0, "08:00")], now)[0]).toContain("THE PROOFS ARE RED");
  expect(redRuns([], now)).toEqual([]);
});

test("a red mutation night: every domain in failure named, those judged in jobs of their own too", () => {
  const jobs = [
    { name: "mutate (crew)", conclusion: "failure" },
    { name: "mutate (heli-1)", conclusion: "success" },
    { name: "mutate (pupitre)", conclusion: "failure" },
    { name: "score", conclusion: "failure" },
  ];
  const line = "mutation bench: 1 under their floor — crew 89.3 (100.0) ; 1 without a score — pupitre";
  expect(benchSaid(jobs, ["Node.js 20 is deprecated", line])).toBe(`pre-push:   ${line}`);
  expect(benchSaid(jobs, [])).toBe("pre-push:   mutation bench, the jobs that failed: crew, pupitre, score");
  expect(benchSaid([{ name: "score", conclusion: "success" }], [])).toBeNull();
});

test("the tests' times said old past ten days, not before", () => {
  const now = Date.parse("2026-12-28T12:00:00Z");
  expect(staleTimes("2026-12-18T11:00:00Z", now)).toBeNull();
  expect(staleTimes("2026-12-16T12:00:00Z", now)).toContain("12 days ago");
});
