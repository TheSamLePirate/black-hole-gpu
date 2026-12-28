// The lab machine's old runs removed when its disk is short (scripts/lib/run-prune.ts): the oldest fetched ones go, only as many as
// needed (positive witnesses); a run never fetched, one not over, the newest ones and a disk with room are left alone (negative
// ones). Then the real runner, in a folder of its own: prepare removes them, and never the node_modules they link to.
import { afterAll, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { RUNNER_FILES } from "../scripts/lib/lab-hosts";
import { prunable, pruneRuns, type RunState } from "../scripts/lib/run-prune";

const done = (id: string, fetched?: number): RunState => ({ id, state: "done", fetched });

/** A disk where each run removed gives 10 GB back. */
function disk(free: number, runs: RunState[], o: { keep?: number; stuck?: string } = {}) {
  const said: string[] = [];
  const removed = pruneRuns({
    runs,
    free: () => free,
    remove: (id) => {
      if (id === o.stuck) throw new Error("busy");
      free += 10e9;
    },
    say: (s) => said.push(s),
    floor: 40e9,
    keep: o.keep ?? 1,
  });
  return { removed, said: said.join("\n") };
}

describe("the rule", () => {
  test("room enough: nothing goes, nothing said", () => {
    expect(disk(40e9, [done("1", 1), done("2", 1)])).toEqual({ removed: [], said: "" });
  });
  test("the oldest go first, only as many as needed", () => {
    const r = disk(25e9, [done("4", 1), done("2", 1), done("1", 1), done("3", 1)]);
    expect(r.removed).toEqual(["1", "2"]);
    expect(r.said).not.toContain("WARNING");
  });
  test("a run not fetched stays, and is said when the disk remains short", () => {
    const r = disk(5e9, [done("1"), done("2", 1), done("3")]);
    expect(r.removed).toEqual(["2"]);
    expect(r.said).toContain("WARNING");
    expect(r.said).toContain("2 finished runs were never fetched");
  });
  test("a run queued, running or only prepared stays; so do the newest", () => {
    const runs: RunState[] = [{ id: "1" }, { id: "2", state: "queued" }, { id: "3", state: "running" }, done("4", 1), done("5", 1)];
    expect(prunable(runs, 1)).toEqual(["4"]);
    expect(prunable(runs, 10)).toEqual([]);
  });
  test("a run that cannot be removed is said, the next one goes", () => {
    const r = disk(35e9, [done("1", 1), done("2", 1), done("3", 1)], { stuck: "1" });
    expect(r.removed).toEqual(["2"]);
    expect(r.said).toContain("1 not removed: busy");
  });
});

// (cp -c, APFS's clones: the runner's Mac half)
describe.skipIf(process.platform !== "darwin")("the real runner", () => {
  const dir = mkdtempSync(join(tmpdir(), "kerr-run-prune-"));
  const base = join(dir, "base");
  const runs = join(dir, "runs");
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  for (const f of RUNNER_FILES) {
    mkdirSync(dirname(join(base, f)), { recursive: true });
    cpSync(f, join(base, f));
  }
  writeFileSync(join(base, "bun.lock"), "lock");
  writeFileSync(join(dir, "bun.lock.sha256"), createHash("sha256").update("lock").digest("hex"));
  mkdirSync(join(base, "node_modules"));
  writeFileSync(join(base, "node_modules/kept"), "");
  const meta = (id: string) => join(runs, id, ".job/meta.json");
  const seed = (id: string, m: object) => {
    mkdirSync(dirname(meta(id)), { recursive: true });
    writeFileSync(meta(id), JSON.stringify({ id, cmd: "true", ...m }));
    symlinkSync(join(base, "node_modules"), join(runs, id, "node_modules"));
  };
  const runner = (args: string[], freeGB = 0) =>
    Bun.spawnSync([process.execPath, join(base, "scripts/remote-runner.ts"), ...args], {
      stdin: new TextEncoder().encode([...RUNNER_FILES, "bun.lock"].join("\0")),
      env: { ...process.env, KERR_RUNS_FREE_GB: String(freeGB) },
    });

  // (12 runs: 10 are always kept, the two oldest may go — one fetched, one not)
  for (let i = 1; i <= 12; i++) seed(`run-${String(i).padStart(2, "0")}`, { state: i === 12 ? "running" : "done" });

  test("fetched marks a run that is over, and only one", () => {
    expect(runner(["state", "run-01"]).stdout.toString().trim()).toBe("done");
    expect(runner(["fetched", "run-01"]).exitCode).toBe(0);
    expect(JSON.parse(readFileSync(meta("run-01"), "utf8"))).toMatchObject({ state: "done", cmd: "true", fetched: expect.any(Number) });
    expect(runner(["fetched", "run-12"]).exitCode).not.toBe(0);
    expect(JSON.parse(readFileSync(meta("run-12"), "utf8")).fetched).toBeUndefined();
  });
  test("a disk with room: prepare removes nothing", () => {
    expect(runner(["prepare", "run-13"], 0).exitCode).toBe(0);
    expect(readdirSync(runs)).toHaveLength(13);
  });
  test("a disk short: the fetched one goes, the other stays, the run is prepared all the same", () => {
    const r = runner(["prepare", "run-14"], 1e9);
    expect(r.exitCode).toBe(0);
    expect(r.stderr.toString()).toContain("1 old fetched runs removed (run-01)");
    expect(r.stderr.toString()).toContain("WARNING");
    expect(existsSync(join(runs, "run-01"))).toBe(false);
    expect(existsSync(join(runs, "run-02"))).toBe(true);
    expect(existsSync(join(runs, "run-14/scripts/remote-runner.ts"))).toBe(true);
    expect(existsSync(join(base, "node_modules/kept"))).toBe(true);
  });
});
