// The copies of the tree old runs hold, removed when the lab machine's disk is short (scripts/lib/run-prune.ts): the oldest go, only as many
// as needed (positive witnesses); a run whose copy must stay, one not over, the newest ones and a disk with room are left alone
// (negative ones). Then the real runner, in a folder of its own: never a result removed, nor the node_modules the runs link to.
import { afterAll, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { RUNNER_FILES } from "../scripts/lib/lab-hosts";
import { prunable, pruneRuns, type RunState } from "../scripts/lib/run-prune";

const done = (id: string, copy?: 1): RunState => ({ id, state: "done", copy: !!copy });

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
  test("a run whose copy must stay is left, and the disk still short is said", () => {
    const r = disk(5e9, [done("1"), done("2", 1), done("3")]);
    expect(r.removed).toEqual(["2"]);
    expect(r.said).toContain("WARNING");
  });
  test("a run queued, running or only prepared stays; so do the newest", () => {
    const runs: RunState[] = [{ id: "1" }, { id: "2", state: "queued" }, { id: "3", state: "running" }, done("4", 1), done("5", 1)];
    expect(prunable(runs, 1)).toEqual(["4"]);
    expect(prunable(runs, 10)).toEqual([]);
  });
  test("a copy that cannot go is said, the next one goes", () => {
    const r = disk(35e9, [done("1", 1), done("2", 1), done("3", 1)], { stuck: "1" });
    expect(r.removed).toEqual(["2"]);
    expect(r.said).toContain("1: its copy stays — busy");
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

  // (13 runs: 10 are always left alone, the copies of the three oldest may go — the 2nd was cut, the 3rd holds a result not in its .job)
  const t0 = Date.now() - 60_000;
  for (let i = 1; i <= 13; i++) {
    const id = `run-${String(i).padStart(2, "0")}`;
    seed(id, { state: i === 13 ? "running" : "done", started: i === 1 ? Date.now() + 60_000 : t0, exit: i === 2 ? 143 : 0 });
    writeFileSync(join(runs, id, "found.json"), id);
    writeFileSync(join(runs, id, ".job/log"), id);
  }

  test("fetched marks a run that is over, and only one", () => {
    expect(runner(["state", "run-01"]).stdout.toString().trim()).toBe("done");
    expect(runner(["fetched", "run-01"]).exitCode).toBe(0);
    expect(JSON.parse(readFileSync(meta("run-01"), "utf8"))).toMatchObject({ state: "done", cmd: "true", fetched: expect.any(Number) });
    expect(runner(["fetched", "run-13"]).exitCode).not.toBe(0);
    expect(JSON.parse(readFileSync(meta("run-13"), "utf8")).fetched).toBeUndefined();
  });
  test("a disk with room: prepare removes nothing", () => {
    expect(runner(["prepare", "run-14"], 0).exitCode).toBe(0);
    expect(readdirSync(join(runs, "run-01"))).toContain("found.json");
  });
  test("a disk short: the oldest copy goes, its results stay; a cut run's and one with a result elsewhere stay whole", () => {
    const r = runner(["prepare", "run-15"], 1e9);
    expect(r.exitCode).toBe(0);
    const said = r.stderr.toString();
    expect(said).toContain("the copies of 1 old runs removed, their results kept (run-01)");
    expect(said).toContain("run-03: its copy stays — 1 not in .job as the job left them: found.json");
    expect(said).toContain("WARNING");
    expect(readdirSync(join(runs, "run-01"))).toEqual([".job"]);
    expect(readFileSync(join(runs, "run-01/.job/log"), "utf8")).toBe("run-01");
    for (const id of ["run-02", "run-03", "run-04"]) expect(existsSync(join(runs, id, "found.json"))).toBe(true);
    expect(existsSync(join(runs, "run-15/scripts/remote-runner.ts"))).toBe(true);
    expect(existsSync(join(base, "node_modules/kept"))).toBe(true);
  });

  // (a job really played: the runner's worker, no GPU)
  const play = async (id: string, cmd: string, more: object = {}, during?: () => Promise<void>) => {
    expect(runner(["prepare", id]).exitCode).toBe(0);
    const job = { cmd, gpu: false, headed: false, hold: 0, ...more };
    expect(runner(["start", id, Buffer.from(JSON.stringify(job)).toString("base64")]).exitCode).toBe(0);
    await during?.();
    const over = () => JSON.parse(readFileSync(meta(id), "utf8"));
    for (const until = Date.now() + 20_000; over().state !== "done" && Date.now() < until; ) await Bun.sleep(30);
    return { m: over(), log: readFileSync(join(runs, id, ".job/log"), "utf8"), left: readdirSync(join(runs, id)).sort() };
  };
  const got = (id: string, f: string) => readFileSync(join(runs, id, ".job/artifacts", f), "utf8");

  test("a job over, passed or failed: what it wrote is in .job — even dated before it, or over a file of the tree —, its copy gone", async () => {
    const r = await play(
      "end-1",
      "mkdir -p out/deep; echo a > out/deep/a.txt; echo old > b.txt; touch -t 202001010000 b.txt; echo changed > bun.lock; exit 1",
    );
    expect(r.m).toMatchObject({ state: "done", exit: 1 });
    expect(r.left).toEqual([".job"]);
    expect([got("end-1", "out/deep/a.txt"), got("end-1", "b.txt"), got("end-1", "bun.lock")]).toEqual(["a\n", "old\n", "changed\n"]);
    expect(readFileSync(join(base, "bun.lock"), "utf8")).toBe("lock");
    expect(existsSync(join(base, "node_modules/kept"))).toBe(true);
  }, 30_000);
  test("a doubt, a job cut, a copy asked for: it stays whole, the log says why", async () => {
    const [doubt, cut, kept] = await Promise.all([
      play("end-2", "echo r > r.txt; ln -s r.txt link.txt"),
      play("end-3", "echo half > half.txt; sleep 30", {}, async () => {
        while (!existsSync(join(runs, "end-3/half.txt"))) await Bun.sleep(20);
        runner(["cancel", "end-3"]);
      }),
      play("end-4", "echo k > k.txt", { keepCopy: true }),
    ]);
    expect(doubt.left).toContain("r.txt");
    expect(doubt.log).toContain("link.txt (not a plain file)");
    expect(cut.left).toContain("half.txt");
    expect(cut.log).toContain("the job was cut");
    expect(kept.left).toContain("k.txt");
    expect(kept.log).toContain("--keep-copy");
    expect([got("end-2", "r.txt"), got("end-3", "half.txt"), got("end-4", "k.txt")]).toEqual(["r\n", "half\n", "k\n"]);
  }, 30_000);
});
