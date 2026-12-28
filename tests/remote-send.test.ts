import { expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { manifestOf, misfits, readManifest } from "../scripts/lib/manifest";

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
