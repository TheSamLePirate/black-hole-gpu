import { expect, test } from "bun:test";
import { AsyncResource, CompileQueue } from "../src/util/async-resource";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

test("LUT failure cannot suppress an independently successful quality pipeline", async () => {
  const q = deferred<string>();
  const lut = deferred<string>();
  const quality = new AsyncResource(() => q.promise);
  const optional = new AsyncResource(() => lut.promise);
  const ready = quality.start();
  const failed = optional.start();
  expect(quality.start()).toBe(ready);
  lut.reject(new Error("LUT rejected"));
  q.resolve("quality");
  await Promise.all([ready, failed]);
  expect(quality.state).toBe("ready");
  expect(quality.value).toBe("quality");
  expect(optional.state).toBe("failed");
  expect(optional.error).toBe("LUT rejected");
});

test("a stuck compile terminates waiting and ignores its late result", async () => {
  const q = deferred<string>();
  let changes = 0;
  const quality = new AsyncResource(
    () => q.promise,
    () => {
      changes++;
    },
    10,
  );
  await quality.start();
  expect(quality.state).toBe("failed");
  expect(quality.error).toContain("timed out");
  q.resolve("late");
  await Bun.sleep(0);
  expect(quality.value).toBeNull();
  expect(changes).toBe(1);
});

test("a timed-out optional compile still wanted is taken when it lands late (audit M7)", async () => {
  const q = deferred<string>();
  let wanted = true;
  let changes = 0;
  const quality = new AsyncResource(
    () => q.promise,
    () => {
      changes++;
    },
    10,
    () => wanted,
  );
  await quality.start();
  expect(quality.state).toBe("failed");
  q.resolve("late");
  await Bun.sleep(0);
  expect(quality.state).toBe("ready");
  expect(quality.value).toBe("late");
  expect(quality.error).toBeNull();
  expect(changes).toBe(2);
  // (no longer wanted — the device lost: the late result ignored)
  const stale = deferred<string>();
  const unwanted = new AsyncResource(
    () => stale.promise,
    undefined,
    10,
    () => wanted,
  );
  await unwanted.start();
  wanted = false;
  stale.resolve("late");
  await Bun.sleep(0);
  expect(unwanted.state).toBe("failed");
  expect(unwanted.value).toBeNull();
});

test("a hung specialised compile releases the queue after its stall limit, its late result still delivered", async () => {
  const queue = new CompileQueue(200);
  const hung = deferred<string>();
  let stalled = 0;
  const a = queue.run(
    () => true,
    () => hung.promise,
    () => stalled++,
  );
  const b = queue.run(
    () => true,
    async () => "B",
  );
  await Bun.sleep(5);
  expect(queue.pending).toBe(2);
  expect(await b).toBe("B");
  expect(stalled).toBe(1);
  expect(queue.pending).toBe(0);
  hung.resolve("A");
  expect(await a).toBe("A");
  expect(queue.pending).toBe(0);
  expect(stalled).toBe(1);
});

test("specialised compiles stay serial and obsolete queued work never starts", async () => {
  const queue = new CompileQueue();
  const first = deferred<string>();
  const calls: string[] = [];
  let obsolete = false;
  const a = queue.run(
    () => true,
    () => {
      calls.push("A");
      return first.promise;
    },
  );
  const b = queue.run(
    () => !obsolete,
    async () => {
      calls.push("B");
      return "B";
    },
  );
  const c = queue.run(
    () => true,
    async () => {
      calls.push("C");
      return "C";
    },
  );
  await Bun.sleep(0);
  expect(calls).toEqual(["A"]);
  obsolete = true;
  first.resolve("A");
  expect(await Promise.all([a, b, c])).toEqual(["A", null, "C"]);
  expect(calls).toEqual(["A", "C"]);
  expect(queue.pending).toBe(0);
});

test("a rejected compile releases the serial queue for subsequent scenes", async () => {
  const queue = new CompileQueue();
  const failure = queue
    .run(
      () => true,
      async () => {
        throw new Error("failed");
      },
    )
    .catch((e: Error) => e.message);
  const next = queue.run(
    () => true,
    async () => "next",
  );
  expect(await failure).toBe("failed");
  expect(await next).toBe("next");
});

test("optional resources do no work before demand and compile once for concurrent callers", async () => {
  let calls = 0;
  const resource = new AsyncResource(async () => {
    calls++;
    return "ready";
  });
  await Bun.sleep(0);
  expect(resource.state).toBe("idle");
  expect(calls).toBe(0);
  await Promise.all([resource.start(), resource.start()]);
  expect(calls).toBe(1);
  expect(resource.value).toBe("ready");
});

test("synchronous and empty-message failures still provide a terminal error", async () => {
  const resource = new AsyncResource<string>(() => {
    throw new Error("");
  });
  await resource.start();
  expect(resource.state).toBe("failed");
  expect(resource.error).toBe("Compilation failed");
});

test("a learning queue never stalls before a first compile has completed", async () => {
  const queue = new CompileQueue(20, true);
  const first = deferred<string>();
  let stalled = 0;
  const a = queue.run(
    () => true,
    () => first.promise,
    () => stalled++,
  );
  let ranB = false;
  const b = queue.run(
    () => true,
    async () => ((ranB = true), "B"),
  );
  await Bun.sleep(120);
  expect(stalled).toBe(0);
  expect(ranB).toBe(false);
  expect(queue.stallLimit).toBe(Number.POSITIVE_INFINITY);
  first.resolve("A");
  expect(await a).toBe("A");
  expect(await b).toBe("B");
});

test("a learning queue's stall limit follows the longest compile seen", async () => {
  const queue = new CompileQueue(20, true, 0);
  expect(
    await queue.run(
      () => true,
      () => Bun.sleep(60).then(() => "slow"),
    ),
  ).toBe("slow");
  // (the limit learnt from the compile actually measured: 3 × ≥ 60 ms — more on a loaded runner, where the 60 ms sleep
  // lasts longer; the test waits for that limit, not for a fixed 300 ms that a slow CI machine overran, 24 Nov 2026)
  const limit = queue.stallLimit;
  expect(limit).toBeGreaterThanOrEqual(180);
  const hung = deferred<string>();
  let stalledAt = 0;
  const t0 = performance.now();
  void queue.run(
    () => true,
    () => hung.promise,
    () => (stalledAt = performance.now() - t0),
  );
  await Bun.sleep(100);
  // (a 20 ms limit would have stalled long ago: 3 × 60 ms holds it)
  expect(stalledAt).toBe(0);
  const deadline = t0 + limit + 3000;
  while (stalledAt === 0 && performance.now() < deadline) await Bun.sleep(10);
  expect(stalledAt).toBeGreaterThanOrEqual(Math.min(180, limit) - 5);
  expect(stalledAt).toBeGreaterThan(0);
  hung.resolve("late");
});

test("an urgent compile starts ahead of the ones queued before it, after the running one", async () => {
  const queue = new CompileQueue();
  const first = deferred<string>();
  const calls: string[] = [];
  const job = (name: string) => async () => (calls.push(name), name);
  const a = queue.run(
    () => true,
    () => (calls.push("A"), first.promise),
  );
  await Bun.sleep(0);
  const q = queue.run(() => true, job("quality"));
  const s = queue.run(() => true, job("shade"), undefined, true);
  await Bun.sleep(0);
  expect(calls).toEqual(["A"]);
  first.resolve("A");
  expect(await Promise.all([a, q, s])).toEqual(["A", "quality", "shade"]);
  expect(calls).toEqual(["A", "shade", "quality"]);
  expect(queue.pending).toBe(0);
});

test("a compile out of the browser's cache teaches a learning queue nothing", async () => {
  // (its 0.2 s the limit's floor: the next real compile taken for hung, others started beside it)
  const queue = new CompileQueue(20, true, 50);
  expect(
    await queue.run(
      () => true,
      async () => "cached",
    ),
  ).toBe("cached");
  expect(queue.stallLimit).toBe(Number.POSITIVE_INFINITY);
  const slow = deferred<string>();
  let stalled = 0;
  let began = Number.NaN;
  const a = queue.run(
    () => true,
    () => ((began = performance.now()), slow.promise),
    () => stalled++,
  );
  await Bun.sleep(120);
  expect(stalled).toBe(0);
  // (the compile as long as it truly was: a timer may wake a tenth of a millisecond early — 359.6 for 360, on the CI, 2 Jan 2027)
  const took = performance.now() - began;
  slow.resolve("real");
  expect(await a).toBe("real");
  expect(took).toBeGreaterThan(100);
  expect(queue.stallLimit).toBeGreaterThanOrEqual(3 * took);
});

test("the camera's tracer takes a second slot beside a running compile that is not urgent, not beside an urgent one", async () => {
  const queue = new CompileQueue();
  const lut = deferred<string>();
  const calls: string[] = [];
  let idle = 0;
  queue.onIdle = () => idle++;
  // (another key's LUT running — not urgent —: the camera's main passes it, in a second slot)
  const a = queue.run(
    () => true,
    () => (calls.push("lut"), lut.promise),
  );
  await Bun.sleep(0);
  const main = deferred<string>();
  const m = queue.run(
    () => true,
    () => (calls.push("main"), main.promise),
    undefined,
    true,
    true,
  );
  await Bun.sleep(0);
  expect(calls).toEqual(["lut", "main"]);
  expect(queue.urgentPending).toBe(true);
  // (an urgent preempting job does not take a third slot, nor a second beside an urgent one)
  const env = queue.run(
    () => true,
    async () => (calls.push("env"), "env"),
    undefined,
    true,
    true,
  );
  await Bun.sleep(0);
  expect(calls).toEqual(["lut", "main"]);
  const idleBefore = idle;
  main.resolve("main");
  expect(await m).toBe("main");
  expect(await env).toBe("env");
  lut.resolve("lut");
  expect(await a).toBe("lut");
  // (the slot is given after a task: the idle hook told then)
  await Bun.sleep(5);
  expect(queue.pending).toBe(0);
  expect(idle).toBeGreaterThan(idleBefore);
});

test("a compile that may not preempt waits for the slot", async () => {
  const queue = new CompileQueue();
  const lut = deferred<string>();
  const calls: string[] = [];
  const a = queue.run(
    () => true,
    () => (calls.push("lut"), lut.promise),
  );
  await Bun.sleep(0);
  const b = queue.run(
    () => true,
    async () => (calls.push("shade"), "shade"),
    undefined,
    true,
  );
  await Bun.sleep(0);
  expect(calls).toEqual(["lut"]);
  lut.resolve("lut");
  expect(await Promise.all([a, b])).toEqual(["lut", "shade"]);
});

// Sam's D38 (16 Dec 2026, B3/J7-7): a compile ahead starts only at a quiet moment — a pipeline's start froze the image 58–91 ms on an
// M1 Max (tests/e2e/probes/anticipation-hitch). Positive: not quiet, the compile ahead waits (counted), and starts once quiet;
// negative: an urgent one — the frame's own — starts at once, quiet or not.
test("D38: a compile that is not urgent waits for a quiet moment; an urgent one does not", async () => {
  const queue = new CompileQueue();
  let quiet = false;
  queue.quiet = () => quiet;
  const calls: string[] = [];
  const job = (name: string) => async () => (calls.push(name), name);
  const ahead = queue.run(() => true, job("ahead"));
  await Bun.sleep(300);
  expect(calls).toEqual([]);
  expect(queue.heldForQuiet).toBe(1);
  const own = queue.run(() => true, job("own"), undefined, true);
  expect(await own).toBe("own");
  expect(calls).toEqual(["own"]);
  await Bun.sleep(300);
  expect(calls).toEqual(["own"]);
  quiet = true;
  expect(await ahead).toBe("ahead");
  expect(calls).toEqual(["own", "ahead"]);
  expect(queue.pending).toBe(0);
});

// 22 Dec 2026 (louis-pc, earth-first-minutes): on a machine that compiles slowly the frame's own kernels run side by side —
// `parallel` (Renderer.compileParallel). Positive: with 3, three urgent compiles start together, a fourth waits for a free slot, and
// a running one not urgent leaves them their three; negative: with 1 (the default), one at a time as before.
test("parallel: the frame's own compiles side by side up to the queue's parallel, one at a time by default", async () => {
  const run = async (parallel: number) => {
    const queue = new CompileQueue();
    queue.parallel = () => parallel;
    const calls: string[] = [];
    const ahead = deferred<string>();
    // (a compile not urgent already running — a key compiled ahead, the title's)
    const a = queue.run(
      () => true,
      () => (calls.push("ahead"), ahead.promise),
    );
    await Bun.sleep(0);
    const gates = ["main", "env", "shade", "discs"].map((name) => ({ name, d: deferred<string>() }));
    const jobs = gates.map((g) =>
      queue.run(
        () => true,
        () => (calls.push(g.name), g.d.promise),
        undefined,
        true,
        true,
      ),
    );
    await Bun.sleep(0);
    const startedTogether = [...calls];
    gates[0]!.d.resolve("main");
    await jobs[0];
    await Bun.sleep(5);
    const afterMain = [...calls];
    for (const g of gates) g.d.resolve(g.name);
    ahead.resolve("ahead");
    expect(await Promise.all(jobs)).toEqual(["main", "env", "shade", "discs"]);
    expect(await a).toBe("ahead");
    await Bun.sleep(5);
    expect(queue.pending).toBe(0);
    return { startedTogether, afterMain };
  };
  const three = await run(3);
  expect(three.startedTogether).toEqual(["ahead", "main", "env", "shade"]);
  expect(three.afterMain).toEqual(["ahead", "main", "env", "shade", "discs"]);
  const one = await run(1);
  expect(one.startedTogether).toEqual(["ahead", "main"]);
  expect(one.afterMain).toEqual(["ahead", "main", "env"]);
});

test("longestMs: the longest real compile seen, the browser cache's left out", async () => {
  const queue = new CompileQueue(60_000, true, 20);
  expect(queue.longestMs).toBe(0);
  await queue.run(
    () => true,
    async () => "cached",
  );
  expect(queue.longestMs).toBe(0);
  await queue.run(
    () => true,
    () => Bun.sleep(40).then(() => "real"),
  );
  expect(queue.longestMs).toBeGreaterThanOrEqual(30);
});
