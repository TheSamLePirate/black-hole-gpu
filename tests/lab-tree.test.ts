// What a run played, by its content (scripts/lib/tree.ts), and the same red not played again (scripts/lib/e2e-journal.ts sameRed):
// docs/PLAN-ORCHESTRATEUR-E2E.md OR0. Each refusal has the case next to it that must pass.
import { afterAll, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Line, refused, sameRed, whereNow } from "../scripts/lib/e2e-journal";
import { dropGitEnv } from "../scripts/lib/git-env";
import { closed, firstRules } from "../scripts/lib/lab-policy";
import { askOf, treeOf } from "../scripts/lib/tree";

const made: string[] = [];
const dir = () => {
  const d = mkdtempSync(join(tmpdir(), "kerr-tree-"));
  made.push(d);
  return d;
};
afterAll(() => {
  for (const d of made) rmSync(d, { recursive: true, force: true });
});

// (some forty git commands: 5 s, bun's own limit, were not enough beside tsc on 1 Jan 2027)
test("a tree's fingerprint: one byte, a file added, a file gone change it; a note and a second reading do not", () => {
  const d = dir();
  const env = { ...process.env };
  dropGitEnv(env);
  const git = (...a: string[]) => {
    const p = Bun.spawnSync(["git", "-C", d, "-c", "user.name=t", "-c", "user.email=t@t", "-c", "core.hooksPath=/dev/null", ...a], { env });
    expect([a[0], p.exitCode]).toEqual([a[0], 0]);
  };
  git("init", "-q");
  mkdirSync(join(d, "src"));
  writeFileSync(join(d, "src/a.ts"), "export const a = 1;");
  writeFileSync(join(d, "JOURNAL.md"), "one");
  git("add", "-A");
  git("commit", "-qm", "one");
  const first = treeOf(d);
  expect(first).toMatch(/^[0-9a-f]{12}$/);
  expect(treeOf(join(d, "src"))).toBe(first);
  writeFileSync(join(d, "JOURNAL.md"), "two");
  writeFileSync(join(d, "NOTE.md"), "new");
  expect(treeOf(d)).toBe(first);
  // (the same size: a date or a length would not see it)
  writeFileSync(join(d, "src/a.ts"), "export const a = 2;");
  const second = treeOf(d);
  expect(second).not.toBe(first);
  writeFileSync(join(d, "src/a.ts"), "export const a = 1;");
  expect(treeOf(d)).toBe(first);
  // (added and not told to git: sent to the other Mac all the same)
  writeFileSync(join(d, "src/new b.ts"), "x");
  const third = treeOf(d);
  expect(third).not.toBe(first);
  writeFileSync(join(d, "src/new b.ts"), "y");
  expect(treeOf(d)).not.toBe(third);
  rmSync(join(d, "src/new b.ts"));
  rmSync(join(d, "src/a.ts"));
  expect([first, second, third]).not.toContain(treeOf(d));
  expect(treeOf(dir())).toBe("");
}, 60_000);

test("what is asked: the words, the variables, the script they name; not the shell that asks", () => {
  const d = dir();
  const script = join(d, "one.sh");
  writeFileSync(script, "echo 1");
  const env = { NEAR_SPOT: "envau", CLAUDE_CODE_SESSION_ID: "a", PWD: "/x" };
  const first = askOf([`zsh ${script} --fast`], env);
  expect(askOf([`zsh ${script} --fast`], { ...env, CLAUDE_CODE_SESSION_ID: "b", PWD: "/y", T3CODE_THREAD_ID: "c" })).toBe(first);
  expect(askOf([`zsh ${script} --fast`], { ...env, NEAR_SPOT: "bora" })).not.toBe(first);
  expect(askOf([`zsh ${script}`], env)).not.toBe(first);
  writeFileSync(script, "echo 2");
  expect(askOf([`zsh ${script} --fast`], env)).not.toBe(first);
});

test("a changed copy sent to another Mac is said changed, and by its content (62 of 181 were written clean)", () => {
  expect(whereNow({ KERR_COMMIT: "8aed30d42+", KERR_TREE: "abc" })).toMatchObject({ commit: "8aed30d42", dirty: true, tree: "abc" });
  expect(whereNow({ KERR_COMMIT: "8aed30d42", KERR_TREE: "abc" })).toMatchObject({ commit: "8aed30d42", dirty: false, tree: "abc" });
  // (an older sender says no tree: none is written — never this folder's)
  expect(whereNow({ KERR_COMMIT: "8aed30d42+" }).tree).toBeUndefined();
  expect(whereNow({}).tree).toBe(treeOf());
});

const now = { host: "m1", tree: "t1", ask: "a1" };
let at = 0;
const line = (o: Partial<Line>): Line => ({
  run: `r${++at}`,
  file: "x",
  at,
  commit: "c",
  dirty: false,
  v: "fail",
  why: "expect(received).toBe(expected)",
  ...now,
  ...o,
});

test("the same red is not played again; what changed, passed or is not known is", () => {
  const red = line({});
  expect(sameRed([red], now)?.run).toBe(red.run);
  for (const o of [
    { tree: "t2" },
    { ask: "a2" },
    { host: "mini" },
    { tree: undefined },
    { ask: undefined },
    { v: "pass" as const },
    { v: "none" as const },
  ])
    expect([o, sameRed([line(o)], now)]).toEqual([o, null]);
  expect(sameRed([red], { ...now, tree: "" })).toBeNull();
  expect(sameRed([red], { host: "m1", ask: "a1" })).toBeNull();
  // (green since: two verdicts of one content, the try that tells which is allowed; red, green, red: refused again)
  expect(sameRed([red, line({ v: "pass" })], now)).toBeNull();
  expect(sameRed([red, line({ v: "pass" }), line({})], now)).not.toBeNull();
  // (a run of two files, one red; begun and never judged: nothing known)
  expect(sameRed([line({ run: "two", file: "a", v: "pass" }), line({ run: "two", file: "b" })], now)?.file).toBe("b");
  expect(sameRed([line({ v: "begun" })], now)).toBeNull();
  // (a command of another program: twice)
  expect([sameRed([red], now, 2), sameRed([red, line({})], now, 2) !== null]).toEqual([null, true]);
  expect(refused(red)).toContain("--again");
});

test("a browser that did not start, a network that refused, a run stopped: played once more, then refused", () => {
  for (const why of ["a — Chrome did not start (/x)", "b — HTTP 429", "exit 143", "exit 75"]) {
    expect([why, sameRed([line({ why })], now)]).toEqual([why, null]);
    expect([why, sameRed([line({ why }), line({ why })], now) !== null]).toEqual([why, true]);
  }
  for (const why of ["exit 1", "exit 101", "over 7 min", "waitFor(x): 15000 ms, last false"])
    expect([why, sameRed([line({ why })], now) !== null]).toEqual([why, true]);
});

test("a machine Sam reserves is closed, the others open; a rule that cannot be read closes", () => {
  const f = join(dir(), "politique.json");
  expect(closed("kerr-mini", f)).toBeNull();
  // (none yet: the first rules reserve the mini; written once, never over Sam's)
  expect([firstRules(f), closed("kerr-mini", f) !== null, closed("other", f)]).toEqual([true, true, null]);
  writeFileSync(f, JSON.stringify({ reserved: { "kerr-mini": { for: "a project", said: "pas maintenant" } } }));
  expect(closed("kerr-mini", f)).toContain("reserved for a project");
  expect(closed("other", f)).toBeNull();
  writeFileSync(f, JSON.stringify({ reserved: {} }));
  expect(firstRules(f)).toBe(false);
  expect(closed("kerr-mini", f)).toBeNull();
  writeFileSync(f, "{");
  expect(closed("kerr-mini", f)).toContain("cannot be read");
});
