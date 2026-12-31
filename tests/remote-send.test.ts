import { expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FROM, leaveFrom, manifestOf, misfits, notSent, readManifest, sendTree, takeFrom } from "../scripts/lib/manifest";

// The tree sent to kerr-mini (scripts/remote.ts): one session at a time, and the run's copy is that session's tree (28 Dec 2026: two
// sessions sent at once, a run was played on another branch's code, another showed a blank page).
const dir = () => mkdtempSync(join(tmpdir(), "kerr-send-"));

test("eight processes at once: never two inside, a killed holder leaves nothing behind", async () => {
  const d = dir();
  const lib = join(import.meta.dir, "../scripts/lib/held-lock.ts");
  // (each writes its entry and its exit; the first is killed while it holds the lock)
  const code = (n: number) => `
    const { whileHeld } = await import(${JSON.stringify(lib)});
    const { appendFileSync } = await import("node:fs");
    const say = (w) => appendFileSync(${JSON.stringify(join(d, "log"))}, w + "${n}\\n");
    await whileHeld(${JSON.stringify(join(d, "lock.sqlite"))}, async () => {
      say("+"); if (${n} === 0) await Bun.sleep(60000); await Bun.sleep(15); say("-");
    }, undefined, 5);`;
  const run = (n: number) => Bun.spawn([process.execPath, "-e", code(n)], { stderr: "inherit" });
  const first = run(0);
  const log = () => Bun.file(join(d, "log")).text();
  while (!(await Bun.file(join(d, "log")).exists())) await Bun.sleep(10);
  const rest = Array.from({ length: 8 }, (_, i) => run(i + 1));
  await Bun.sleep(150);
  expect(await log()).toBe("+0\n");
  first.kill(9);
  for (const p of rest) expect(await p.exited).toBe(0);
  const lines = (await log()).trim().split("\n").slice(1);
  expect(lines.length).toBe(16);
  for (let i = 0; i < 16; i += 2) expect(lines[i + 1]).toBe(lines[i]!.replace("+", "-"));
  rmSync(d, { recursive: true, force: true });
}, 60_000);

// (the runs share the base's files on the mini's disk, as long as the base keeps them: written again for a date, each worktree's send left the
// runs before it with a whole copy of their own — 46 of them, some 80 GB, on 30 Dec 2026)
test.skipIf(!Bun.which("rsync"))(
  "two worktrees sent one after the other: a file the same in both is not written again, whatever its date",
  () => {
    const d = dir();
    const [a, b, base] = ["a", "b", "base"].map((x) => join(d, x)) as [string, string, string];
    for (const x of [a, b, base]) mkdirSync(x);
    const put = (root: string, f: string, text: string, day: number) => {
      writeFileSync(join(root, f), text);
      utimesSync(join(root, f), day * 86_400, day * 86_400);
    };
    put(a, "same", "x".repeat(100_000), 20_000);
    put(b, "same", "x".repeat(100_000), 20_100);
    // (another text of the same length and date: sent all the same — by size and date alone it was not)
    put(a, "other", "one", 20_000);
    put(b, "other", "two", 20_000);
    const send = (args: readonly string[]) =>
      ([a, b] as const).map((from) => {
        const r = Bun.spawnSync(["rsync", ...args, ".", `${base}/`], { cwd: from, stdin: new TextEncoder().encode("same\0other") });
        expect(r.exitCode).toBe(0);
        return statSync(join(base, "same")).ino;
      });
    const [first, second] = send(sendTree(false));
    expect(second).toBe(first!);
    expect(readFileSync(join(base, "other"), "utf8")).toBe("two");
    // (the witness: taken for the same worktree's, by dates, the file is another one)
    const [one, two] = send(sendTree(true));
    expect(two).not.toBe(one!);
    rmSync(d, { recursive: true, force: true });
  },
);

// (30 Dec 2026: Overclock's worktree of an older main, its own remote.ts, between two sends of another one)
test("whose tree the base holds: said once, and no more after a send that does not know the name", () => {
  const d = dir();
  const sh = (c: string) => Bun.spawnSync(["sh", "-c", c]).stdout.toString();
  expect(sh(takeFrom(d))).toBe("");
  sh(leaveFrom(d, "mac:/a b"));
  // (the same worktree again: by dates; taken, so a send cut short leaves none)
  expect(sh(takeFrom(d))).toBe("mac:/a b");
  expect(sh(takeFrom(d))).toBe("");
  sh(leaveFrom(d, "mac:/a b"));
  // (what every version of `prepare` does: the base rid of what the tree sent lacks)
  const tree = new Set(["a.ts"]);
  for (const f of readdirSync(join(d, "base"))) if (!tree.has(f)) rmSync(join(d, "base", f));
  expect(existsSync(join(d, "base", FROM))).toBe(false);
  expect(sh(takeFrom(d))).toBe("");
  rmSync(d, { recursive: true, force: true });
});

test("a script git ignores named in a command: said before anything is sent; the others, a folder for results, a word that is no file: not", () => {
  const d = dir();
  Bun.spawnSync(["git", "init", "-q", d]);
  mkdirSync(join(d, "e2e/out"), { recursive: true });
  for (const f of ["e2e/zz-look.test.ts", "e2e/new.test.ts"]) writeFileSync(join(d, f), "");
  writeFileSync(join(d, ".gitignore"), "e2e/zz-*\nout\n");
  const words = ["E2E=1", "bun", "test", "./e2e/new.test.ts", "'e2e/zz-look.test.ts'", "e2e/gone.test.ts", "--out", "e2e/out"];
  expect(notSent(words, d)).toEqual(["e2e/zz-look.test.ts"]);
  expect(notSent(words.slice(0, 4), d)).toEqual([]);
  rmSync(d, { recursive: true, force: true });
});

test("a run's copy held against the tree sent: a file missing, another version of one, seen; the same tree, none", () => {
  const here = dir(),
    there = dir();
  for (const [root, files] of [
    [here, { "a.ts": "one", "b c.ts": "two", "é.ts": "" }],
    [there, { "a.ts": "one", "b c.ts": "two", "é.ts": "" }],
  ] as const)
    for (const [f, t] of Object.entries(files)) writeFileSync(join(root, f), t);
  const want = readManifest(manifestOf(["a.ts", "b c.ts", "é.ts"], here));
  expect(want.map((w) => w.size)).toEqual([3, 3, 0]);
  expect(misfits(want, there)).toEqual([]);
  writeFileSync(join(there, "b c.ts"), "another's");
  rmSync(join(there, "é.ts"));
  expect(misfits(want, there)).toEqual(["b c.ts", "é.ts"]);
  for (const d of [here, there]) rmSync(d, { recursive: true, force: true });
});
