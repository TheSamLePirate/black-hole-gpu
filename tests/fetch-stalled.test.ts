import { afterAll, expect, test } from "bun:test";
import { fetchStalled } from "../src/system/fetch-stalled";

// A slow file that keeps coming (positive: longer in all than the limit, kept) and one that stops (negative: given up) — the
// iPad, 9 Dec 2026: a planet map still arriving was aborted at 30 s.
const server = Bun.serve({
  port: 0,
  fetch(req) {
    const stop = new URL(req.url).pathname === "/stop";
    let k = 0;
    return new Response(
      new ReadableStream({
        async pull(c) {
          if (stop && k === 2) return new Promise(() => {});
          if (k === 6) return c.close();
          await Bun.sleep(40);
          c.enqueue(new Uint8Array([k++]));
        },
      }),
    );
  },
});
afterAll(() => server.stop(true));

test("a slow download that keeps coming is kept past the limit", async () => {
  const t = performance.now();
  const b = await fetchStalled(`http://localhost:${server.port}/slow`, 120);
  expect(performance.now() - t).toBeGreaterThan(120);
  expect([...b]).toEqual([0, 1, 2, 3, 4, 5]);
});

test("a stalled download is given up", async () => {
  await expect(fetchStalled(`http://localhost:${server.port}/stop`, 120)).rejects.toThrow("stalled");
});
