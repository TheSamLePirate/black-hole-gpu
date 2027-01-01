// The lab's queue for a project that is not the game (docs/FILE-LABO.md): the installed copy alone, from another git repository, around a small
// program it builds and git ignores. Each rule of the page has its case, and the neighbour that must not be held.
import { afterAll, beforeAll, expect, test } from "bun:test";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { hostname, tmpdir } from "node:os";
import { join } from "node:path";
import { asked } from "../scripts/lab-run";
import { dropGitEnv } from "../scripts/lib/git-env";
import { LIVE_DIR } from "./e2e/lib/live";

const TREE = join(import.meta.dir, "..");
const made: string[] = [];
const dir = () => {
  const d = mkdtempSync(join(tmpdir(), "kerr-projects-"));
  made.push(d);
  return d;
};
const env = (home: string, more: Record<string, string> = {}) => {
  const e: Record<string, string | undefined> = { ...process.env, HOME: home, KERR_CALM_LOAD: "1e9", ...more };
  for (const k of ["KERR_LAB_RUN", "KERR_CHROME_LOCK", "KERR_VERDICTS", "KERR_NOT_CALM"]) if (!(k in more)) delete e[k];
  dropGitEnv(e);
  return e;
};
let copy = "";
const install = (home: string) =>
  Bun.spawn(["bun", "scripts/lab-run.ts", "--install"], { cwd: TREE, env: env(home), stdout: "ignore", stderr: "ignore" }).exited;
/** A Mac with the tool installed, and nothing of the game. */
const mac = () => {
  const home = dir();
  mkdirSync(join(home, ".bun/bin"), { recursive: true });
  symlinkSync(process.execPath, join(home, ".bun/bin/bun"));
  if (copy) {
    mkdirSync(join(home, ".kerr-lab"), { recursive: true });
    Bun.spawnSync(["cp", "-R", copy, join(home, ".kerr-lab/bin")]);
  }
  return home;
};
beforeAll(async () => {
  const home = mac();
  expect(await install(home)).toBe(0);
  copy = join(home, ".kerr-lab/bin");
}, 60_000);
afterAll(() => {
  for (const d of made) rmSync(d, { recursive: true, force: true });
});

const labo = (home: string, cwd: string, args: string[], more: Record<string, string> = {}) =>
  Bun.spawn([join(home, ".kerr-lab/bin/file-labo"), ...args], { cwd, env: env(home, more), stdout: "pipe", stderr: "pipe" });
/** Another project: its own git, a program built where git does not look. */
const project = (home: string, program: string, withGit = true) => {
  const p = join(home, "project");
  mkdirSync(join(p, "build"), { recursive: true });
  writeFileSync(join(p, ".gitignore"), "build/\n");
  build(p, program);
  if (withGit)
    for (const a of [
      ["init", "-q"],
      ["add", "-A"],
      ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "core.hooksPath=/dev/null", "commit", "-qm", "one"],
    ])
      expect(Bun.spawnSync(["git", ...a], { cwd: p, env: env(home) }).exitCode).toBe(0);
  return p;
};
const build = (p: string, program: string) => {
  writeFileSync(join(p, "build/prog"), `#!/bin/sh\n${program}\n`);
  chmodSync(join(p, "build/prog"), 0o755);
};
const until = async (ok: () => boolean) => {
  for (let i = 0; i < 400 && !ok(); i++) await Bun.sleep(50);
  expect(ok()).toBe(true);
};
const lines = (f: string) => (existsSync(f) ? readFileSync(f, "utf8").trim().split("\n") : []);

test("installed: the tool, its copy, the page and the reservations; never under a run", async () => {
  const home = mac();
  const bin = join(home, ".kerr-lab/bin");
  expect(readdirSync(copy).sort()).toEqual(["FILE-LABO.md", "file-labo", "lab-run.js"]);
  expect(statSync(join(copy, "file-labo")).mode & 0o111).toBeGreaterThan(0);
  expect(readFileSync(join(copy, "FILE-LABO.md"), "utf8")).toBe(readFileSync(join(TREE, "docs/FILE-LABO.md"), "utf8"));
  // (the other Mac's way: the file sent puts itself in place, its page with it)
  rmSync(join(bin, "FILE-LABO.md"));
  const sent = join(home, "sent.js");
  writeFileSync(sent, readFileSync(join(copy, "lab-run.js")));
  const settle = () => Bun.spawn(["bun", sent, "--settle"], { env: env(home), stdout: "ignore", stderr: "ignore" }).exited;
  expect(await settle()).toBe(0);
  expect(readdirSync(bin).sort()).toEqual(["FILE-LABO.md", "file-labo", "lab-run.js", "lab-run.previous.js"]);
  expect(readFileSync(join(home, ".kerr-lab/politique.json"), "utf8")).toContain("kerr-mini");
  const p = project(home, "touch started; sleep 3");
  const held = labo(home, p, ["--label", "a", "--", "build/prog"]);
  await until(() => existsSync(join(p, "started")));
  expect(await settle()).toBe(75);
  expect(await held.exited).toBe(0);
  expect(await settle()).toBe(0);
}, 60_000);

test("a Mac reserved refuses what comes from another, never what is started on it", async () => {
  const home = mac();
  const me = hostname().split(".")[0]!;
  writeFileSync(
    join(home, ".kerr-lab/politique.json"),
    JSON.stringify({ reserved: { [me]: { for: "a project" }, "kerr-mini": { for: "a project" } } }),
  );
  const p = project(home, "exit 0");
  expect(await labo(home, p, ["--label", "a", "--", "build/prog"]).exited).toBe(0);
  expect(await labo(home, p, ["--label", "a", "--host", "kerr-mini", "--", "build/prog"]).exited).toBe(77);
}, 30_000);

test("the same failure: refused the third time; the program built again, a source changed, no git: played", async () => {
  const home = mac();
  const p = project(home, "echo x >> played; exit 4");
  writeFileSync(join(p, ".gitignore"), "build/\nplayed\n");
  const go = (...more: string[]) => labo(home, p, ["--label", "a", ...more, "--", "build/prog play --seconds 20"]).exited;
  expect([await go(), await go(), await go()]).toEqual([4, 4, 77]);
  // (git sees nothing of it: only the program's own bytes changed)
  build(p, "echo x >> played; exit 5");
  expect([await go(), await go(), await go()]).toEqual([5, 5, 77]);
  writeFileSync(join(p, "source.metal"), "new");
  expect(await go()).toBe(5);
  expect(await go("--again", "another scene file")).toBe(5);
  expect(lines(join(p, "played"))).toHaveLength(6);
  const bare = mac();
  const q = project(bare, "exit 4", false);
  const free = () => labo(bare, q, ["--label", "a", "--", "build/prog"]).exited;
  expect([await free(), await free(), await free()]).toEqual([4, 4, 4]);
}, 90_000);

test("heavy work after a measure: waits for its end; beside an ordinary run it does not; it holds nothing", async () => {
  for (const calm of [true, false]) {
    const home = mac();
    const p = project(home, "touch started; sleep 4; echo drawn >> order");
    const held = labo(home, p, ["--label", "a", ...(calm ? ["--calm"] : []), "--", "build/prog"]);
    await until(() => existsSync(join(p, "started")));
    const work = labo(home, p, [
      "--after-measure",
      "--",
      "sh",
      "-c",
      `ls ${home}/.kerr-lab/wait | wc -l >> waiters; echo built >> order; exit 3`,
    ]);
    expect([await work.exited, await held.exited]).toEqual([3, 0]);
    expect(lines(join(p, "order"))).toEqual(calm ? ["drawn", "built"] : ["built", "drawn"]);
    expect(lines(join(p, "waiters")).map(Number)).toEqual([0]);
  }
}, 60_000);

test("in front of someone: at once beside a measure, which ends spoiled and is no red; the others wait for its end", async () => {
  const home = mac();
  const p = project(home, 'echo "$1 in" >> order; sleep $2; echo "$1 out" >> order');
  const measure = () => labo(home, p, ["--label", "m", "--calm", "--", "build/prog measure 5"]);
  const first = measure();
  await until(() => lines(join(p, "order")).length === 1);
  const shown = labo(home, p, ["--label", "s", "--now", "Sam joue", "--", "build/prog shown 8"]);
  await until(() => lines(join(p, "order")).includes("shown in"));
  const next = labo(home, p, ["--label", "n", "--", "build/prog next 0"]);
  expect(await first.exited).toBe(78);
  expect([await shown.exited, await next.exited]).toEqual([0, 0]);
  expect(lines(join(p, "order"))).toEqual(["measure in", "shown in", "measure out", "shown out", "next in", "next out"]);
  expect(await new Response(shown.stderr).text()).toContain("marked spoiled");
  // (spoiled twice more: still not a failure of its own)
  const verdicts = lines(join(home, ".kerr-lab/e2e-verdicts.jsonl")).map((l) => JSON.parse(l) as { file: string; why?: string });
  expect(verdicts.find((v) => v.file === "m")!.why).toBe("spoiled by s (Sam joue)");
  const journal = join(home, ".kerr-lab/e2e-verdicts.jsonl");
  const line = lines(journal).find((l) => l.includes('"m"'))!;
  for (const run of ["x", "y"]) writeFileSync(journal, `${readFileSync(journal, "utf8")}${JSON.stringify({ ...JSON.parse(line), run })}\n`);
  expect(await measure().exited).toBe(0);
}, 90_000);

test("in front of someone on a free Mac: the others wait, what it starts itself does not, nothing stays behind", async () => {
  const home = mac();
  const inner = `${join(home, ".kerr-lab/bin/file-labo")} --label inner -- true`;
  const p = project(home, `touch started; ${inner} && echo inner >> order; sleep 3; echo shown >> order`);
  const shown = labo(home, p, ["--label", "s", "--now", "Sam joue", "--", "build/prog"]);
  await until(() => existsSync(join(p, "started")));
  const next = labo(home, p, ["--label", "n", "--", "echo next >> order"]);
  expect([await shown.exited, await next.exited]).toEqual([0, 0]);
  expect(lines(join(p, "order"))).toEqual(["inner", "shown", "next"]);
  // (what waits is told who holds the Mac, in words that fit a program without a browser)
  const said = await new Response(next.stderr).text();
  expect(said).toMatch(/file-labo: waiting — .*\bs \(Sam joue\)/);
  expect(said).not.toContain("Chrome");
  expect([readdirSync(join(home, ".kerr-lab/shown")), existsSync(join(home, ".kerr-lab/chrome.lock"))]).toEqual([[], false]);
}, 60_000);

// (1 Jan 2027, seen on the real folders just before the first install: the registry of --now had the name of the one where each e2e writes its
// state — every e2e under way would have held the queue, and the state of each one ended been erased)
test("what the e2e write of themselves holds nobody, and stays", async () => {
  const home = mac();
  const at = join(home, ".kerr-lab", LIVE_DIR.split("/").pop()!);
  mkdirSync(at);
  writeFileSync(join(at, "e2e-1.json"), JSON.stringify({ kind: "e2e", pid: process.pid, at: Date.now() }));
  writeFileSync(join(at, "e2e-2.json"), JSON.stringify({ kind: "e2e", pid: 2 ** 22 + 1, at: Date.now() }));
  const p = project(home, "exit 0");
  for (const how of [[], ["--now", "Sam joue"]]) expect(await labo(home, p, ["--label", "a", ...how, "--", "build/prog"]).exited).toBe(0);
  expect(readdirSync(at).sort()).toEqual(["e2e-1.json", "e2e-2.json"]);
}, 20_000);

test("told not to wait by the variable, heavy work spoils the measure too", async () => {
  const home = mac();
  const p = project(home, "touch started; sleep 4");
  const held = labo(home, p, ["--label", "m", "--calm", "--", "build/prog"]);
  await until(() => existsSync(join(p, "started")));
  expect(await labo(home, p, ["--after-measure", "--", "true"], { KERR_NOT_CALM: "1" }).exited).toBe(0);
  expect(await held.exited).toBe(78);
}, 30_000);

test("the page says every option and every code; its examples are read by the tool", () => {
  const page = readFileSync(join(TREE, "docs/FILE-LABO.md"), "utf8");
  for (const word of ["--label", "--max", "--calm", "--after-measure", "--now", "--again", "`75`", "`76`", "`77`", "`78`", "`124`"])
    expect(page).toContain(word);
  const examples = page.match(/^file-labo .*$/gm)!;
  expect(examples).toHaveLength(5);
  for (const e of examples) {
    const words = [...e.replace(/\s+#.*$/, "").matchAll(/"([^"]*)"|(\S+)/g)].map((m) => m[1] ?? m[2]!).slice(1);
    expect([e, typeof asked(words)]).toEqual([e, "object"]);
  }
  for (const bad of [
    ["--after-measure", "--calm", "--", "x"],
    ["--after-measure", "--max", "2", "--", "x"],
    ["--label", "a", "--now", "--", "x"],
    ["--label", "a", "--now", "Sam", "--calm", "--", "x"],
  ])
    expect(typeof asked(bad)).toBe("string");
});
