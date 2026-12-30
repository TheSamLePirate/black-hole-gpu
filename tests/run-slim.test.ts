import { afterAll, beforeEach, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { collect, hasCopy, slim } from "../scripts/lib/run-slim";

// A run's copy of the tree let go, never a result with it (scripts/lib/run-slim.ts). The witnesses: a result missing from .job, one
// different there, a folder of its own packages — the copy stays, whole.
const root = mkdtempSync(join(tmpdir(), "kerr-slim-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));
let n = 0;
let run = "";
let since = 0;
beforeEach(async () => {
  run = join(root, String(n++));
  mkdirSync(join(run, ".job"), { recursive: true });
  mkdirSync(join(root, "packages"), { recursive: true });
  writeFileSync(join(root, "packages/kept"), "");
  writeFileSync(join(run, ".job/meta.json"), "{}");
  writeFileSync(join(run, "tree.ts"), "tree");
  symlinkSync(join(root, "packages"), join(run, "node_modules"));
  await Bun.sleep(5);
  since = Date.now();
  await Bun.sleep(5);
  writeFileSync(join(run, "result.json"), "result");
});
const art = (f: string) => join(run, ".job/artifacts", f);

test("collected, then let go: only .job is left, the packages linked to untouched", () => {
  utimesSync(join(run, "result.json"), 1, 1);
  expect(collect(run, since)).toEqual([]);
  expect(slim(run, since)).toBeNull();
  expect(readdirSync(run)).toEqual([".job"]);
  expect(readdirSync(join(run, ".job/artifacts"))).toEqual(["result.json"]);
  expect(readFileSync(art("result.json"), "utf8")).toBe("result");
  expect(existsSync(join(root, "packages/kept"))).toBe(true);
  expect(hasCopy(run)).toBe(false);
});

test("a result not in .job, or another one there of the same size: the copy stays whole", () => {
  expect(slim(run, since)).toContain("result.json");
  mkdirSync(join(run, ".job/artifacts"));
  writeFileSync(art("result.json"), "resulT");
  expect(slim(run, since)).toContain("result.json");
  expect(readdirSync(run).sort()).toEqual([".job", "node_modules", "result.json", "tree.ts"]);
});

test("its own packages, no meta: nothing goes", () => {
  collect(run, since);
  rmSync(join(run, "node_modules"));
  mkdirSync(join(run, "node_modules"));
  expect(slim(run, since)).toContain("node_modules (not a plain file)");
  rmSync(join(run, "node_modules"), { recursive: true });
  rmSync(join(run, ".job/meta.json"));
  expect(slim(run, since)).toBe("no .job/meta.json");
  expect(existsSync(join(run, "tree.ts"))).toBe(true);
});
