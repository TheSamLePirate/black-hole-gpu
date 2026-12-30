// The chart's tiles made off the page's thread (docs/PLAN-CARTES-AAA.md C1): fetched, painted, handed over. Built on its own (server.ts,
// scripts/build-pages.ts) as chart-worker.js. What it reads lives here, out of src/ui/: a worker takes nothing of the page's interface
// (tests/build-entries.test.ts).
import { type ChartDone, type ChartJob, makeTile } from "./load";

const g = globalThis as unknown as {
  onmessage: ((e: MessageEvent<ChartJob>) => void) | null;
  postMessage(m: ChartDone, transfer: Transferable[]): void;
};
g.onmessage = async (e) => {
  const { id } = e.data;
  try {
    const r = await makeTile(e.data);
    g.postMessage({ id, ...r }, [r.bitmap!, ...(r.heights ? [r.heights.buffer] : [])]);
  } catch (err) {
    g.postMessage({ id, error: String(err) }, []);
  }
};
