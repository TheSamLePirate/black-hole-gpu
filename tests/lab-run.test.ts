import { afterAll, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { asked, quiet } from "../scripts/lab-run";
import { startedBy } from "../scripts/lib/chrome-lock";
import { alive } from "../scripts/lib/procs";

// Another program in the lab's queue (scripts/lab-run.ts): its run and a test Chrome's never overlap, the Mac is let go however it ends.

const TOOL = join(import.meta.dir, "../scripts/lab-run.ts");
const LIB = join(import.meta.dir, "../scripts/lib/chrome-lock");
const made: string[] = [];
const dir = () => {
  const d = mkdtempSync(join(tmpdir(), "kerr-lab-run-"));
  made.push(d);
  return d;
};
afterAll(() => {
  for (const d of made) rmSync(d, { recursive: true, force: true });
});
const env = (home: string) => {
  const e: Record<string, string | undefined> = { ...process.env, HOME: home };
  for (const k of ["KERR_LAB_RUN", "KERR_CHROME_LOCK", "KERR_VERDICTS"]) delete e[k];
  return e;
};
const run = (home: string, ...args: string[]) => Bun.spawn(["bun", TOOL, ...args], { env: env(home), stdout: "ignore", stderr: "ignore" });
const now = `bun -e 'process.stdout.write(String(Date.now()))'`;
const until = async (ok: () => boolean) => {
  for (let i = 0; i < 200 && !ok(); i++) await Bun.sleep(50);
  expect(ok()).toBe(true);
};

test("what is asked is read, and a mistake is said", () => {
  expect(asked(["--host", "kerr-mini", "--label", "kerr: a", "--max", "5", "--", "cd x && ./kerr"])).toEqual({
    host: "kerr-mini",
    label: "kerr: a",
    maxMin: 5,
    detach: false,
    calm: false,
    cmd: "cd x && ./kerr",
  });
  expect((asked(["--label", "a", "--", "echo", "two words"]) as { cmd: string }).cmd).toBe("echo 'two words'");
  for (const bad of [
    ["--label", "a"],
    ["--", "x"],
    ["--label", "a", "--max", "0", "--", "x"],
    ["--label", "a", "--detach", "--", "x"],
    ["--label", "a", "--again", "--", "x"],
  ])
    expect(typeof asked(bad)).toBe("string");
  expect(asked(["--label", "a", "--again", "the tiles had not come", "--", "x"])).toMatchObject({
    again: "the tiles had not come",
    cmd: "x",
  });
});

test("a run waits for the test Chrome, holds the Mac under its label, and the next waits for it", async () => {
  const home = dir();
  const out = join(home, "chrome.json");
  const chrome = Bun.spawn(
    [
      "bun",
      "-e",
      `const { chromeLock } = await import(${JSON.stringify(LIB)}); const free = await chromeLock("e2e"); const a = Date.now(); await Bun.sleep(700); const b = Date.now(); free(); await Bun.write(${JSON.stringify(out)}, JSON.stringify([a, b]));`,
    ],
    { env: env(home), stderr: "inherit" },
  );
  const lock = join(home, ".kerr-lab/chrome.lock/owner.json");
  await until(() => existsSync(lock));
  const one = run(
    home,
    "--label",
    "kerr-rust: one",
    "--",
    `${now} > ${home}/a; cp ${lock} ${home}/held.json; sleep 0.5; ${now} > ${home}/b`,
  );
  expect(await one.exited).toBe(0);
  expect(await chrome.exited).toBe(0);
  const n = (f: string) => Number(readFileSync(join(home, f), "utf8"));
  expect(n("a")).toBeGreaterThanOrEqual((JSON.parse(readFileSync(out, "utf8")) as [number, number])[1]);
  expect(JSON.parse(readFileSync(join(home, "held.json"), "utf8")).label).toBe("kerr-rust: one");
  expect(existsSync(lock)).toBe(false);
  const said = JSON.parse(readFileSync(join(home, ".kerr-lab/e2e-verdicts.jsonl"), "utf8").trim());
  expect([said.file, said.v]).toEqual(["kerr-rust: one", "pass"]);
}, 60_000);

test("its exit code passes through, and a run inside a run does not wait for its parent", async () => {
  const home = dir();
  expect(await run(home, "--label", "out", "--", `bun ${TOOL} --label in -- 'exit 7'`).exited).toBe(7);
  expect(existsSync(join(home, ".kerr-lab/chrome.lock"))).toBe(false);
}, 60_000);

// (a test Chrome's own way in: the lock asked, `got` written once it is through, kept until `go` is there, let go, `end` written)
const tool = (home: string, name: string) =>
  `const { existsSync, writeFileSync } = await import("node:fs"); const { chromeLock } = await import(${JSON.stringify(LIB)}); ` +
  `const at = (x) => ${JSON.stringify(`${home}/${name}.`)} + x; writeFileSync(at("up"), ""); while (!existsSync(at("ask"))) await Bun.sleep(20); ` +
  `const free = await chromeLock(${JSON.stringify(name)}); writeFileSync(at("got"), ""); while (!existsSync(at("go"))) await Bun.sleep(20); ` +
  `free(); writeFileSync(at("end"), "");`;
const put = (home: string, f: string) => writeFileSync(join(home, f), "");
const there = (home: string, f: string) => until(() => existsSync(join(home, f)));
const owner = (home: string) =>
  JSON.parse(readFileSync(join(home, ".kerr-lab/chrome.lock/owner.json"), "utf8")) as { pid: number; label: string };

test("a tool of this repository inside a run that holds the Mac goes through, and leaves the lock to it", async () => {
  const home = dir();
  for (const f of ["in.ask", "in.go"]) put(home, f);
  writeFileSync(join(home, "in.ts"), tool(home, "in"));
  // (a shell between them, as in a packet's script)
  const p = run(
    home,
    "--label",
    "packet",
    "--max",
    "0.3",
    "--",
    `sh -c 'bun ${home}/in.ts; true'; cp ${home}/.kerr-lab/chrome.lock/owner.json ${home}/after.json`,
  );
  expect(await p.exited).toBe(0);
  expect(existsSync(join(home, "in.end"))).toBe(true);
  expect(JSON.parse(readFileSync(join(home, "after.json"), "utf8")).label).toBe("packet");
  expect(existsSync(join(home, ".kerr-lab/chrome.lock"))).toBe(false);
}, 30_000);

test("the run's name alone opens nothing: a stranger to it waits its turn", async () => {
  const home = dir();
  put(home, "other.ask");
  const p = run(home, "--label", "packet", "--", `touch ${home}/on; while [ ! -f ${home}/off ]; do sleep 0.05; done`);
  await there(home, "on");
  const pid = owner(home).pid;
  const other = Bun.spawn(["bun", "-e", tool(home, "other")], {
    env: { ...env(home), KERR_LAB_RUN: String(pid) },
    stdout: "ignore",
    stderr: "ignore",
  });
  await there(home, "other.up");
  await Bun.sleep(1200);
  expect([existsSync(join(home, "other.got")), owner(home).label]).toEqual([false, "packet"]);
  put(home, "off");
  await there(home, "other.got");
  expect(owner(home).label).toBe("other");
  put(home, "other.go");
  expect([await p.exited, await other.exited]).toEqual([0, 0]);
}, 30_000);

test("its run dead, what it left behind waits like any other", async () => {
  const home = dir();
  writeFileSync(join(home, "left.ts"), tool(home, "left"));
  const p = run(home, "--label", "packet", "--", `bun ${home}/left.ts; true`);
  await there(home, "left.up");
  p.kill("SIGKILL");
  await p.exited;
  const next = run(home, "--label", "next", "--", `touch ${home}/on; while [ ! -f ${home}/off ]; do sleep 0.05; done`);
  await there(home, "on");
  put(home, "left.ask");
  await Bun.sleep(1200);
  expect([existsSync(join(home, "left.got")), owner(home).label]).toEqual([false, "next"]);
  put(home, "off");
  expect(await next.exited).toBe(0);
  await there(home, "left.got");
  expect(owner(home).label).toBe("left");
  put(home, "left.go");
  await there(home, "left.end");
}, 30_000);

// (1 Jan 2027: 41 min of the Mac in four packets, each until its --max — the trees of the sessions were older than the fix)
test("a tool of an older tree that waits for its own packet's lock: ended in seconds, said; another program's waiter is left alone", async () => {
  const home = dir();
  // (what an older chrome-lock.ts does: its place in the queue written, and no look at who holds the lock)
  const old = (name: string) =>
    `const { mkdirSync, writeFileSync } = await import("node:fs"); mkdirSync("${home}/.kerr-lab/wait", { recursive: true }); ` +
    `writeFileSync("${home}/.kerr-lab/wait/${name}.json", JSON.stringify({ pid: process.pid, label: "${name}", cwd: "", host: "", since: 1 })); await Bun.sleep(30000);`;
  writeFileSync(join(home, "old.ts"), old("old"));
  const stranger = Bun.spawn(["bun", "-e", old("stranger")], { env: env(home), stdout: "ignore", stderr: "ignore" });
  await there(home, ".kerr-lab/wait/stranger.json");
  // (the stranger is before it in the queue: a run that lasts longer than the watch's turn, and nothing wrong)
  const t0 = Date.now();
  stranger.kill("SIGKILL");
  await stranger.exited;
  const stuck = run(home, "--label", "packet", "--max", "1", "--", `sh -c 'bun ${home}/old.ts; true'`);
  expect(await stuck.exited).toBe(76);
  expect(Date.now() - t0).toBeLessThan(15_000);
  expect(existsSync(join(home, ".kerr-lab/chrome.lock"))).toBe(false);
  const said = readFileSync(join(home, ".kerr-lab/e2e-verdicts.jsonl"), "utf8").trim().split("\n").at(-1)!;
  expect(JSON.parse(said)).toMatchObject({ file: "packet", v: "fail" });
  expect(JSON.parse(said).why).toContain("waits for the lock this packet holds");
  const fine = run(home, "--label", "fine", "--", `touch ${home}/on; sleep 7`);
  await there(home, "on");
  const other = Bun.spawn(["bun", "-e", old("other")], { env: env(home), stdout: "ignore", stderr: "ignore" });
  expect(await fine.exited).toBe(0);
  other.kill("SIGKILL");
}, 60_000);

test("the same command, the same files, red twice: refused before the queue; a reason, or a change, and it is played", async () => {
  const home = dir();
  const script = join(home, "s.sh");
  writeFileSync(script, `echo x >> ${home}/played; exit 3`);
  const played = () => (existsSync(join(home, "played")) ? readFileSync(join(home, "played"), "utf8").trim().split("\n").length : 0);
  const again = (...more: string[]) => run(home, "--label", "a", ...more, "--", `sh ${script}`).exited;
  expect([await again(), await again(), await again(), played()]).toEqual([3, 3, 77, 2]);
  expect([await again("--again", "the disk was full"), played()]).toEqual([3, 3]);
  expect(await again()).toBe(77);
  writeFileSync(script, `echo x >> ${home}/played; exit 0`);
  expect([await again(), await again(), played()]).toEqual([0, 0, 5]);
}, 60_000);

test("a machine Sam reserves: nothing is sent to it", async () => {
  const home = dir();
  mkdirSync(join(home, ".kerr-lab"));
  writeFileSync(join(home, ".kerr-lab/politique.json"), JSON.stringify({ reserved: { "kerr-mini": { for: "a project" } } }));
  expect(await run(home, "--host", "kerr-mini", "--label", "a", "--", "true").exited).toBe(77);
}, 20_000);

test("the copy other repositories call: made in one go, the one before kept, its commit said", async () => {
  const home = dir();
  const bin = join(home, ".kerr-lab/bin");
  for (let i = 0; i < 2; i++) expect(await run(home, "--install").exited).toBe(0);
  expect(readdirSync(bin).sort()).toEqual(["FILE-LABO.md", "file-labo", "lab-run.js", "lab-run.previous.js"]);
  // (no rules there before: the mini is held from the first install on)
  expect(await run(home, "--host", "kerr-mini", "--label", "a", "--", "true").exited).toBe(77);
  const p = Bun.spawn(["bun", join(bin, "lab-run.js"), "--version"], { env: env(home), cwd: home, stdout: "pipe", stderr: "ignore" });
  expect((await new Response(p.stdout).text()).trim()).toMatch(/^[0-9a-f]{9}\+?$/);
  expect(
    await Bun.spawn(["bun", join(bin, "lab-run.js"), "--label", "x", "--", "exit 5"], { env: env(home), cwd: home, stderr: "ignore" })
      .exited,
  ).toBe(5);
}, 60_000);

// (the page's own way: the test asks for the lock as tests/e2e/lib/cdp.ts does, its limit far under the wait)
test("an e2e's time limit does not run while it waits for the Mac, and what it starts goes through; without the preload, it does", async () => {
  for (const withIt of [true, false]) {
    const home = dir();
    const at = join(home, "t");
    mkdirSync(at);
    writeFileSync(
      join(at, "bunfig.toml"),
      withIt ? `[test]\npreload = [${JSON.stringify(join(import.meta.dir, "e2e/lib/live-preload.ts"))}]\n` : "",
    );
    writeFileSync(
      join(at, "a.e2e.test.ts"),
      `import { expect, test } from "bun:test";
const child = () => Bun.spawn(["bun", "-e", ${JSON.stringify(`const { chromeLock } = await import(${JSON.stringify(LIB)}); (await chromeLock("child"))();`)}]).exited;
for (const n of ["first", "second"]) test(n, async () => {
  const { chromeLock } = await import(${JSON.stringify(LIB)});
  const free = await chromeLock();
  expect(await child()).toBe(0);
  free();
}, 2500);`,
    );
    const first = run(home, "--label", "before", "--", `touch ${home}/on; sleep 5`);
    await there(home, "on");
    const p = Bun.spawn(["bun", "test", "./a.e2e.test.ts"], {
      cwd: at,
      env: { ...env(home), E2E: "1", E2E_LIVE: "0" },
      stdout: "ignore",
      stderr: "pipe",
    });
    const out = await new Response(p.stderr).text();
    expect([withIt, await p.exited, /timed out after 2500/.test(out)]).toEqual([withIt, withIt ? 0 : 1, !withIt]);
    expect(await first.exited).toBe(0);
  }
}, 90_000);

test("started by: a parent, a parent's parent; not a brother, not one gone between, not for ever", () => {
  const all = [
    { pid: 10, ppid: 1 },
    { pid: 20, ppid: 10 },
    { pid: 30, ppid: 20 },
    { pid: 21, ppid: 10 },
    { pid: 40, ppid: 39 },
    { pid: 50, ppid: 51 },
    { pid: 51, ppid: 50 },
  ];
  expect([startedBy(20, 10, all), startedBy(30, 10, all)]).toEqual([true, true]);
  for (const [pid, of] of [
    [30, 21],
    [10, 10],
    [40, 10],
    [50, 10],
    [99, 10],
    [20, 1],
  ] as const)
    expect([pid, startedBy(pid, of, all)]).toEqual([pid, false]);
});

test("over its time or stopped, all it started is ended and the Mac is free", async () => {
  for (const stop of [false, true]) {
    const home = dir();
    const p = run(home, "--label", "hung", "--max", stop ? "5" : "0.03", "--", `(sleep 60 & echo $! > ${home}/pid; wait); true`);
    const at = join(home, "pid");
    await until(() => existsSync(at) && readFileSync(at, "utf8").trim() !== "");
    const window = Number(readFileSync(at, "utf8"));
    if (stop) p.kill("SIGTERM");
    expect(await p.exited).toBe(stop ? 143 : 124);
    await until(() => !alive(window));
    expect(existsSync(join(home, ".kerr-lab/chrome.lock"))).toBe(false);
  }
}, 60_000);

test("a measure waits for a quiet machine, and gives up rather than measure a busy one", async () => {
  let load = 9;
  expect(
    await quiet(
      () => load,
      async () => void (load -= 2),
    ),
  ).toBe(true);
  expect(load).toBe(3);
  expect(
    await quiet(
      () => 9,
      async () => {},
    ),
  ).toBe(false);
});
