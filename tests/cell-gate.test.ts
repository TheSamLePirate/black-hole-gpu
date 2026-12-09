import { afterAll, beforeAll, expect, test } from "bun:test";

// PLAN-REGLAGES-MACHINES M2 — lightSceneryStream (src/system/cell-workers.ts CellGate, CellWorkers with a gate): on a small machine the
// game's cell pools prepare two cells at once in all, the near meshes first; a cancelled job keeps its turn until its worker says it has
// ended (its decode is not aborted); bounded, the workers are made as the jobs come. Unbounded — the standard — nothing waits.
// A stand-in Worker that records what it is sent and answers when told.

type Msg = { id?: number; x?: number; y?: number; kind?: string; cancel?: number; geoid?: unknown };
class FakeWorker {
  static all: FakeWorker[] = [];
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onerror: (() => void) | null = null;
  sent: Msg[] = [];
  terminated = false;
  constructor() {
    FakeWorker.all.push(this);
  }
  postMessage(m: Msg) {
    this.sent.push(m);
  }
  terminate() {
    this.terminated = true;
  }
  /** the jobs it was given (not cancels, not the geoid) */
  jobs() {
    return this.sent.filter((m) => m.id !== undefined);
  }
  answer(data: Record<string, unknown>) {
    this.onmessage?.({ data });
  }
}
const g = globalThis as unknown as { Worker?: unknown; location?: unknown };
const saved = { Worker: g.Worker, location: g.location };
beforeAll(() => {
  g.Worker = FakeWorker;
  g.location ??= { href: "http://localhost/" };
});
afterAll(() => {
  g.Worker = saved.Worker;
  g.location = saved.location;
});
const tick = () => new Promise((r) => setTimeout(r, 0));
const jobsSent = () => FakeWorker.all.reduce((n, w) => n + w.jobs().length, 0);

test("unbounded (the standard): every pool's workers made at once, no job waits", async () => {
  FakeWorker.all = [];
  const { CellGate, CellWorkers } = await import("../src/system/cell-workers");
  const gate = new CellGate();
  const a = new CellWorkers(3, "cell-worker.js", "building", gate, 1);
  const b = new CellWorkers(2, "cell-worker.js", "street", gate, 3);
  expect(FakeWorker.all.length).toBe(5);
  const s = new AbortController().signal;
  for (let i = 0; i < 3; i++) void a.run(i, 0, s).catch(() => {});
  for (let i = 0; i < 2; i++) void b.run(i, 1, s).catch(() => {});
  await tick();
  expect(jobsSent()).toBe(5);
  expect(gate.stats().waited).toBe(0);
  a.dispose();
  b.dispose();
});

test("bounded at 2: a third job waits, and the near meshes' (rank 0) go before the streets' queued earlier", async () => {
  FakeWorker.all = [];
  const { CellGate, CellWorkers } = await import("../src/system/cell-workers");
  const gate = new CellGate();
  gate.setLimit(2);
  const buildings = new CellWorkers(3, "cell-worker.js", "building", gate, 1);
  const streets = new CellWorkers(2, "cell-worker.js", "street", gate, 3);
  const meshes = new CellWorkers(2, "cell-worker.js", "mesh", gate, 0);
  // (bounded at their making: no worker yet)
  expect(FakeWorker.all.length).toBe(0);
  const s = new AbortController().signal;
  const b1 = buildings.run(1, 1, s);
  const b2 = buildings.run(2, 2, s);
  const st = streets.run(3, 3, s);
  const me = meshes.run(4, 4, s);
  await tick();
  expect(jobsSent()).toBe(2);
  expect(gate.stats()).toMatchObject({ used: 2, waiting: 2 });
  // (the first building cell answered: the mesh cell's turn, though the street's was asked first)
  FakeWorker.all[0]!.answer({ id: FakeWorker.all[0]!.jobs()[0]!.id, buf: new ArrayBuffer(8), ms: 3 });
  await expect(b1).resolves.toMatchObject({ ms: 3 });
  await tick();
  const kinds = FakeWorker.all.flatMap((w) => w.jobs().map((j) => j.kind));
  expect(kinds).toEqual(["building", "building", "mesh"]);
  expect(gate.stats()).toMatchObject({ used: 2, waiting: 1 });
  // (the rest answered in turn: the street's last)
  const w1 = FakeWorker.all[1]!;
  w1.answer({ id: w1.jobs()[0]!.id, buf: new ArrayBuffer(8), ms: 1 });
  await b2;
  await tick();
  const wm = FakeWorker.all.find((w) => w.jobs().some((j) => j.kind === "mesh"))!;
  wm.answer({ id: wm.jobs()[0]!.id, buf: new ArrayBuffer(8), ms: 1 });
  await me;
  await tick();
  const ws = FakeWorker.all.find((w) => w.jobs().some((j) => j.kind === "street"))!;
  ws.answer({ id: ws.jobs()[0]!.id, buf: new ArrayBuffer(8), ms: 1 });
  await st;
  expect(gate.stats()).toMatchObject({ used: 0, waiting: 0, waited: 2 });
  for (const p of [buildings, streets, meshes]) p.dispose();
});

test("bounded: a cancelled job fails at once but keeps its turn until its worker has ended it", async () => {
  FakeWorker.all = [];
  const { CellGate, CellWorkers } = await import("../src/system/cell-workers");
  const gate = new CellGate();
  gate.setLimit(1);
  const pool = new CellWorkers(2, "cell-worker.js", "building", gate, 1);
  const abort = new AbortController();
  const first = pool.run(1, 1, abort.signal);
  const second = pool.run(2, 2, new AbortController().signal);
  await tick();
  expect(jobsSent()).toBe(1);
  abort.abort();
  await expect(first).rejects.toThrow("cancelled");
  await tick();
  // (the worker told to cancel; its decode still running: the second still waits)
  const w = FakeWorker.all[0]!;
  expect(w.sent.some((m) => m.cancel !== undefined)).toBe(true);
  expect(jobsSent()).toBe(1);
  expect(gate.stats()).toMatchObject({ used: 1, waiting: 1 });
  // (the worker says it has ended: the turn goes to the second, on the same worker — no new one made)
  w.answer({ id: w.jobs()[0]!.id, cancelled: true });
  await tick();
  expect(jobsSent()).toBe(2);
  expect(FakeWorker.all.length).toBe(1);
  w.answer({ id: w.jobs()[1]!.id, buf: new ArrayBuffer(4), ms: 2 });
  await expect(second).resolves.toMatchObject({ ms: 2 });
  pool.dispose();
});

test("bounded: a job cancelled while it waits leaves the queue, never takes a turn", async () => {
  FakeWorker.all = [];
  const { CellGate, CellWorkers } = await import("../src/system/cell-workers");
  const gate = new CellGate();
  gate.setLimit(1);
  const pool = new CellWorkers(2, "cell-worker.js", "mesh", gate, 0);
  const first = pool.run(1, 1, new AbortController().signal);
  const abort = new AbortController();
  const waiting = pool.run(2, 2, abort.signal);
  await tick();
  abort.abort();
  await expect(waiting).rejects.toThrow("cancelled");
  expect(gate.stats()).toMatchObject({ used: 1, waiting: 0 });
  const w = FakeWorker.all[0]!;
  w.answer({ id: w.jobs()[0]!.id, buf: new ArrayBuffer(4), ms: 1 });
  await first;
  expect(gate.stats().used).toBe(0);
  expect(jobsSent()).toBe(1);
  pool.dispose();
});

test("the bound lifted: those waiting go at once", async () => {
  FakeWorker.all = [];
  const { CellGate, CellWorkers } = await import("../src/system/cell-workers");
  const gate = new CellGate();
  gate.setLimit(1);
  const pool = new CellWorkers(3, "cell-worker.js", "building", gate, 1);
  const s = new AbortController().signal;
  for (let i = 0; i < 3; i++) void pool.run(i, 0, s).catch(() => {});
  await tick();
  expect(jobsSent()).toBe(1);
  gate.setLimit(0);
  expect(gate.bounded).toBe(false);
  await tick();
  expect(jobsSent()).toBe(3);
  pool.dispose();
});

// lightSceneryBuild — the scene's build takes its turn alone: it waits for the cells under way, they wait for it; unbounded otherwise.
test("alone (lightSceneryBuild): the scene's build waits for the cells under way, the cells for it — unbounded otherwise", async () => {
  FakeWorker.all = [];
  const { CellGate, CellWorkers } = await import("../src/system/cell-workers");
  const gate = new CellGate();
  gate.alone = true;
  expect(gate.bounded).toBe(false);
  expect(gate.gated).toBe(true);
  const pool = new CellWorkers(3, "cell-worker.js", "building", gate, 1);
  const s = new AbortController().signal;
  // (two cells under way, unbounded: both at once)
  void pool.run(0, 0, s).catch(() => {});
  void pool.run(1, 0, s).catch(() => {});
  await tick();
  expect(jobsSent()).toBe(2);
  // (the scene asks: it waits for both)
  let built = false;
  void gate.enter(-1, s, true).then(() => (built = true));
  await tick();
  expect(built).toBe(false);
  // (a third cell asked meanwhile: behind the scene)
  void pool.run(2, 0, s).catch(() => {});
  await tick();
  expect(jobsSent()).toBe(2);
  const busy = FakeWorker.all.filter((f) => f.jobs().length === 1);
  const answer = (w: FakeWorker) => w.answer({ id: w.jobs()[0]!.id, buf: new ArrayBuffer(4), ms: 1 });
  answer(busy[0]!);
  await tick();
  expect(built).toBe(false);
  answer(busy[1]!);
  await tick();
  // (the cells done: the scene goes, alone — the third cell still waits)
  expect(built).toBe(true);
  expect(gate.stats().alone).toBe(true);
  expect(jobsSent()).toBe(2);
  gate.leave(true);
  await tick();
  expect(jobsSent()).toBe(3);
  expect(gate.stats().alone).toBe(false);
  pool.dispose();
});

test("alone off (the standard): the cells never take turns, a scene's turn has nothing to wait for", async () => {
  FakeWorker.all = [];
  const { CellGate, CellWorkers } = await import("../src/system/cell-workers");
  const gate = new CellGate();
  expect(gate.gated).toBe(false);
  const pool = new CellWorkers(3, "cell-worker.js", "building", gate, 1);
  const s = new AbortController().signal;
  void pool.run(0, 0, s).catch(() => {});
  await tick();
  expect(gate.stats().entered).toBe(0);
  let built = false;
  void gate.enter(-1, s, true).then(() => (built = true));
  await tick();
  expect(built).toBe(true);
  pool.dispose();
});

// lightCellsFlow (9 Dec 2026, Sam's decision, small machines only): one cell at a time and a pause after each — positive witness: the
// next waits out the pause, then goes; negative: without the pause the next goes as soon as a turn is back.
test("flow (lightCellsFlow): one at a time, the next waits out the pause after a turn is given back", async () => {
  const { CellGate } = await import("../src/system/cell-workers");
  const gate = new CellGate();
  gate.setLimit(1);
  gate.setSpacing(60);
  expect(gate.stats().spacingMs).toBe(60);
  const s = new AbortController().signal;
  await gate.enter(1, s);
  let second = false;
  void gate.enter(1, s).then(() => (second = true));
  await tick();
  expect(second).toBe(false);
  const t0 = performance.now();
  gate.leave();
  await tick();
  expect(second).toBe(false);
  while (!second && performance.now() - t0 < 1000) await new Promise((r) => setTimeout(r, 10));
  expect(second).toBe(true);
  expect(performance.now() - t0).toBeGreaterThanOrEqual(55);
  // (the scene's turn alone is not held by the pause: only the cells' turns are spaced)
  gate.leave();
  let built = false;
  void gate.enter(-1, s, true).then(() => (built = true));
  await tick();
  expect(built).toBe(true);
});

test("flow off: no pause — the next goes as soon as a turn is back", async () => {
  const { CellGate } = await import("../src/system/cell-workers");
  const gate = new CellGate();
  gate.setLimit(1);
  gate.setSpacing(60);
  gate.setSpacing(0);
  const s = new AbortController().signal;
  await gate.enter(1, s);
  let second = false;
  void gate.enter(1, s).then(() => (second = true));
  gate.leave();
  await tick();
  expect(second).toBe(true);
});
