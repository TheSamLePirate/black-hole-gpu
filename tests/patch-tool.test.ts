// scripts/patch.ts: scripted edits that survive Biome's reformatting and apply all or none.
import { afterAll, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { applyEdits, type Edit, locate, normalize, parsePatch, planEdits } from "../scripts/patch.ts";

const dir = mkdtempSync(join(tmpdir(), "patch-tool-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const path = (name: string) => join(dir, name);
const quiet = { log: () => {}, quiet: true };
let n = 0;
let a = "";
let b = "";
beforeEach(() => {
  n++;
  a = path(`a${n}.ts`);
  b = path(`b${n}.ts`);
});

// What the agent wrote, then what `biome check --write` made of it (lineWidth 140, trailing commas "all").
const WRITTEN = `function go() {
  const r = makeSomething(firstArgument, secondArgument, { alpha: 1, beta: "two", gamma: [3, 4, 5], delta: true }, 'tail');
  return r;
}
`;
const FORMATTED = `function go() {
  const r = makeSomething(
    firstArgument,
    secondArgument,
    {
      alpha: 1,
      beta: "two",
      gamma: [3, 4, 5],
      delta: true,
    },
    "tail",
  );
  return r;
}
`;

test("a snippet reflowed by Biome is still found, and only that span changes", () => {
  writeFileSync(a, FORMATTED);
  const find = `const r = makeSomething(firstArgument, secondArgument, { alpha: 1, beta: "two", gamma: [3, 4, 5], delta: true }, 'tail');`;
  const r = applyEdits([{ file: a, find, replace: "const r = makeOther(firstArgument);" }], quiet);
  expect(r.code).toBe(0);
  expect(r.plan.outcomes[0]!.status).toBe("fuzzy");
  expect(r.plan.outcomes[0]!.lines).toEqual([2]);
  expect(readFileSync(a, "utf8")).toBe("function go() {\n  const r = makeOther(firstArgument);\n  return r;\n}\n");
});

test("the normalisation ignores layout, trailing commas and quote style, not word boundaries", () => {
  expect(normalize(WRITTEN).text).toBe(normalize(FORMATTED).text);
  expect(normalize("return x").text).not.toBe(normalize("returnx").text);
  expect(locate("const max = 1;", "x = 1").mode).toBe("exact"); // exact substring: the Edit tool's rule
  expect(locate("let max  =\n 1;", "x = 1").spans).toEqual([]); // fuzzy: never inside a word
});

test("an ambiguous snippet is refused and nothing is written", () => {
  const text = "f(1);\nf(1);\n";
  writeFileSync(a, text);
  const r = applyEdits([{ file: a, find: "f(1);", replace: "f(2);" }], quiet);
  expect(r.code).toBe(1);
  expect(r.plan.outcomes[0]!.status).toBe("ambiguous");
  expect(r.plan.outcomes[0]!.lines).toEqual([1, 2]);
  expect(readFileSync(a, "utf8")).toBe(text);
  expect(applyEdits([{ file: a, find: "f(1);", replace: "f(2);", all: true }], quiet).code).toBe(0);
  expect(readFileSync(a, "utf8")).toBe("f(2);\nf(2);\n");
});

test("a snippet not found is refused loudly, says where it diverges, and leaves the file untouched", () => {
  writeFileSync(a, FORMATTED);
  const before = statSync(a).mtimeMs;
  const lines: string[] = [];
  const r = applyEdits([{ file: a, find: "const r = makeSomething(firstArgument, otherArgument);", replace: "x" }], {
    log: (l) => lines.push(l),
  });
  expect(r.code).toBe(1);
  expect(r.written).toEqual([]);
  expect(readFileSync(a, "utf8")).toBe(FORMATTED);
  expect(statSync(a).mtimeMs).toBe(before);
  const out = lines.join("\n");
  expect(out).toContain("FAILED (not-found)");
  expect(out).toContain("file line 4:    secondArgument,");
  expect(out).toContain("NO FILE WRITTEN");
});

test("several edits over several files apply all or none", () => {
  writeFileSync(a, "const one = 1;\n");
  writeFileSync(b, "const two = 2;\n");
  const edits: Edit[] = [
    { file: a, find: "const one = 1;", replace: "const one = 11;" },
    { file: b, find: "const two = 2;", replace: "const two = 22;" },
    { file: b, find: "const three = 3;", replace: "const three = 33;" },
  ];
  expect(applyEdits(edits, quiet).code).toBe(1);
  expect(readFileSync(a, "utf8")).toBe("const one = 1;\n");
  expect(readFileSync(b, "utf8")).toBe("const two = 2;\n");
  expect(applyEdits(edits.slice(0, 2), quiet).code).toBe(0);
  expect(readFileSync(a, "utf8")).toBe("const one = 11;\n");
  expect(readFileSync(b, "utf8")).toBe("const two = 22;\n");
});

test("edits to one file apply in order, each on the previous result", () => {
  const plan = planEdits(
    [
      { file: "x", find: "a = 1", replace: "a = 2" },
      { file: "x", find: "a = 2", replace: "a = 3" },
    ],
    () => "let a = 1;\n",
  );
  expect(plan.ok).toBe(true);
  expect(plan.files.get("x")!.after).toBe("let a = 3;\n");
});

test("CRLF line endings and the line's indentation are kept", () => {
  writeFileSync(a, "class C {\r\n    m() {\r\n        call(\r\n            x,\r\n        );\r\n    }\r\n}\r\n");
  const r = applyEdits([{ file: a, find: "  call(x);\n", replace: "  call(x);\n  other(y);\n" }], quiet);
  expect(r.code).toBe(0);
  const out = readFileSync(a, "utf8");
  expect(out).toBe("class C {\r\n    m() {\r\n        call(x);\r\n  other(y);\r\n    }\r\n}\r\n");
  expect(out.replace(/\r\n/g, "")).not.toContain("\n");
});

test("an edit that would empty a file is refused; an unreadable file fails the batch", () => {
  writeFileSync(a, "const only = 1;\n");
  expect(applyEdits([{ file: a, find: "const only = 1;\n", replace: "" }], quiet).code).toBe(1);
  expect(readFileSync(a, "utf8")).toBe("const only = 1;\n");
  const r = applyEdits(
    [
      { file: a, find: "only = 1", replace: "only = 2" },
      { file: path("missing.ts"), find: "x", replace: "y" },
    ],
    quiet,
  );
  expect(r.code).toBe(1);
  expect(readFileSync(a, "utf8")).toBe("const only = 1;\n");
});

test("an edit already applied says so", () => {
  writeFileSync(a, "const v = 2;\n");
  const lines: string[] = [];
  expect(applyEdits([{ file: a, find: "const v = 1;", replace: "const v = 2;" }], { log: (l) => lines.push(l) }).code).toBe(1);
  expect(lines.join("\n")).toContain("applied earlier?");
});

test("the formatter runs on the written files, its failure exits 3, and the final region is printed", () => {
  writeFileSync(a, "export const k = [1, 2, 3];\n");
  const seen: string[][] = [];
  const lines: string[] = [];
  const r = applyEdits([{ file: a, find: "[1, 2, 3]", replace: "[1, 2, 3, 4]" }], {
    log: (l) => lines.push(l),
    format: (files) => {
      seen.push(files);
      return { code: 0, output: "" };
    },
  });
  expect(r.code).toBe(0);
  expect(seen).toEqual([[a]]);
  expect(lines.join("\n")).toContain("     1  export const k = [1, 2, 3, 4];");
  const bad = applyEdits([{ file: a, find: "[1, 2, 3, 4]", replace: "[1, 2," }], {
    ...quiet,
    format: () => ({ code: 1, output: "parse error" }),
  });
  expect(bad.code).toBe(3);
});

test("--dry-run locates without writing", () => {
  writeFileSync(a, "const d = 1;\n");
  expect(applyEdits([{ file: a, find: "d = 1", replace: "d = 2" }], { ...quiet, dryRun: true }).code).toBe(0);
  expect(readFileSync(a, "utf8")).toBe("const d = 1;\n");
});

test("the .patch format parses whole-line markers, with no escaping", () => {
  const edits = parsePatch(
    [
      "@@@ src/one.ts",
      "<<<<<<< FIND",
      'const s = "a\\n";',
      "======= REPLACE",
      "const s = `b`;",
      "====",
      ">>>>>>> END",
      "",
      "@@@ src/two.ts",
      "<<<<<<< FIND all",
      "x",
      "======= REPLACE",
      ">>>>>>> END",
    ].join("\n"),
  );
  expect(edits).toEqual([
    { file: "src/one.ts", find: 'const s = "a\\n";', replace: "const s = `b`;\n====", all: false },
    { file: "src/two.ts", find: "x", replace: "", all: true },
  ]);
  expect(() => parsePatch("@@@ f\n<<<<<<< FIND\nx\n")).toThrow("not closed");
  expect(() => parsePatch("<<<<<<< FIND\nx\n======= REPLACE\ny\n>>>>>>> END")).toThrow("before any");
});

test("the command line: exit 1 and no write on a miss, exit 0 and Biome-free with --no-format", () => {
  writeFileSync(a, FORMATTED);
  const patch = path(`e${n}.patch`);
  writeFileSync(patch, `@@@ ${a}\n<<<<<<< FIND\nmakeSomething(firstArgument, nope)\n======= REPLACE\nx\n>>>>>>> END\n`);
  // Output through a file: under `bun test`, Bun.spawnSync can return an empty child stdout (see tests/e2e procs).
  const log = path(`out${n}.txt`);
  const cli = (...args: string[]) => {
    const r = Bun.spawnSync(["bun", join(import.meta.dir, "../scripts/patch.ts"), ...args], { stdout: Bun.file(log), stderr: "inherit" });
    return { exitCode: r.exitCode, out: readFileSync(log, "utf8") };
  };
  const miss = cli(patch, "--no-format");
  expect(miss.exitCode).toBe(1);
  expect(miss.out).toContain("NO FILE WRITTEN");
  expect(readFileSync(a, "utf8")).toBe(FORMATTED);
  writeFileSync(patch, `@@@ ${a}\n<<<<<<< FIND\nreturn r;\n======= REPLACE\nreturn r ?? null;\n>>>>>>> END\n`);
  const ok = cli(patch, "--no-format");
  expect(ok.exitCode).toBe(0);
  expect(ok.out).toContain("patch: OK — 1 edits applied to 1 files.");
  expect(readFileSync(a, "utf8")).toContain("  return r ?? null;\n");
  expect(cli("--bogus").exitCode).toBe(2);
});
