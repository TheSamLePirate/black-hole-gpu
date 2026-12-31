import { afterAll, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { asked, quiet } from "../scripts/lab-run";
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
  ])
    expect(typeof asked(bad)).toBe("string");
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
