import { afterAll, beforeAll, expect, test } from "bun:test";
import type { KtxReply, KtxRequest } from "../src/system/ktx-worker";

// The transcoder's queue (src/system/ktx2.ts, PLAN-REGLAGES-MACHINES M2, 9 Dec 2026): one file at a time in the worker, the lowest
// rank first — the Earth's faces before the planets' maps asked earlier (on the iPad the Earth's maps came at 148 s, each face behind
// every planet's) —, in their order within a rank (the negative witness: same rank, first asked first done).
// A stand-in worker that answers only when told.

class HeldWorker {
  static made: HeldWorker[] = [];
  onmessage: ((e: { data: KtxReply }) => void) | null = null;
  onerror: (() => void) | null = null;
  sent: KtxRequest[] = [];
  constructor() {
    HeldWorker.made.push(this);
  }
  postMessage(q: KtxRequest) {
    this.sent.push(q);
  }
  terminate() {}
  answerNext() {
    const q = this.sent[this.answered++]!;
    this.onmessage?.({ data: { id: q.id, width: 4, height: 4, levels: [new Uint8Array(16)] } });
  }
  answered = 0;
}
const g = globalThis as unknown as { Worker: unknown; location: unknown };
const saved = { Worker: g.Worker, location: g.location };
beforeAll(() => {
  g.Worker = HeldWorker;
  g.location = { href: "https://example.test/app/" };
});
afterAll(async () => {
  (await import("../src/system/ktx2")).ktxReset();
  g.Worker = saved.Worker;
  g.location = saved.location;
});
const tick = () => new Promise((r) => setTimeout(r, 0));
const names = (w: HeldWorker) => w.sent.map((q) => q.url.split("/").pop());

test("one file at a time; the Earth's faces jump the planets asked before them; FIFO within a rank", async () => {
  const { KTX_PRIORITY, ktxLevels, ktxReset } = await import("../src/system/ktx2");
  ktxReset();
  const all = [
    ktxLevels("mars.ktx2", "bc7", KTX_PRIORITY.planets),
    ktxLevels("jupiter.ktx2", "bc7", KTX_PRIORITY.planets),
    ktxLevels("saturn.ktx2", "bc7", KTX_PRIORITY.planets),
  ];
  await tick();
  const w = HeldWorker.made.at(-1)!;
  // (one in the worker, the rest waiting on the page)
  expect(names(w)).toEqual(["mars.ktx2"]);
  all.push(ktxLevels("earth-rt.ktx2", "bc7", KTX_PRIORITY.earth), ktxLevels("earth-lf.ktx2", "bc7", KTX_PRIORITY.earth));
  all.push(ktxLevels("a320.ktx2", "bc7"));
  for (let i = 0; i < 6; i++) {
    w.answerNext();
    await tick();
  }
  await Promise.all(all);
  expect(names(w)).toEqual(["mars.ktx2", "earth-rt.ktx2", "earth-lf.ktx2", "a320.ktx2", "jupiter.ktx2", "saturn.ktx2"]);
});
