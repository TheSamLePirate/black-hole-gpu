import { afterAll, expect, test } from "bun:test";
import { type EdmundsForestConfig, placeEdmundsFarTrees, placeEdmundsTrees } from "../src/edmunds-placement";
import { OffFramePatch, type Placed } from "../src/off-frame-patch";
import type { Vec3 } from "../src/physics";

// Edmunds' forest placed off the frame (28 Dec 2026): the patches' scheduling (src/off-frame-patch.ts) — the patch in place kept until the
// next is back, one in the making at a time, one no longer awaited dropped —, and the CPU worker's own answer (src/system/cpu-worker.ts,
// run as a worker here): the trees the page would have placed, to the bit.

const MR = 6.371e6;
/** a camera `m` metres north of the equator's meridian point, `alt` over the ground */
const cam = (m: number, alt = 100): Vec3 => [(MR + alt) * Math.cos(m / MR), 0, (MR + alt) * Math.sin(m / MR)];
const turn = () => new Promise<void>((r) => setTimeout(r, 0));

/** a patch whose makings are answered by hand */
function bench() {
  const asks: { name: string; answer: (ok?: boolean) => Promise<void> }[] = [];
  const p = new OffFramePatch<string>(210);
  const frame = (m: number, sig = "a", alt = 100) =>
    p.update(
      cam(m, alt),
      MR,
      sig,
      () =>
        new Promise<Placed<string>>((ok, no) => {
          const name = `${m}${sig}`;
          asks.push({
            name,
            answer: (good = true) => {
              if (good) ok({ patch: name, ms: 1 });
              else no(Error("lost"));
              return turn();
            },
          });
        }),
    )?.patch ?? null;
  return { p, asks, frame };
}

test("the patch in place stays until the next is back; each answer is handed to the frame once", async () => {
  const { p, asks, frame } = bench();
  expect([frame(0), p.patch, p.pending]).toEqual([null, null, true]);
  await asks[0]!.answer();
  // (back, but between two frames: nothing changes under a frame being drawn)
  expect([p.patch, p.pending]).toEqual([null, false]);
  expect([frame(0), p.patch]).toEqual(["0a", "0a"]);
  expect([frame(100), frame(205), asks.length]).toEqual([null, null, 1]);
  expect([frame(215), p.patch, p.pending]).toEqual([null, "0a", true]);
  await asks[1]!.answer();
  expect([frame(230), p.patch, frame(230), asks.length]).toEqual(["215a", "215a", null, 2]);
});

test("one in the making at a time: a fast camera queues nothing, the next is asked from where it is by then", async () => {
  const { p, asks, frame } = bench();
  for (let m = 0; m <= 3000; m += 100) frame(m);
  expect(asks.map((a) => a.name)).toEqual(["0a"]);
  await asks[0]!.answer();
  expect(frame(3100)).toBe("0a");
  expect(asks.map((a) => a.name)).toEqual(["0a", "3100a"]);
  await asks[1]!.answer();
  expect([frame(3100), p.pending]).toEqual(["3100a", false]);
});

test("a setting changed asks at once; climbing over the same ground does not", async () => {
  const { asks, frame } = bench();
  frame(0);
  await asks[0]!.answer();
  frame(0);
  frame(0, "a", 20_000);
  expect(asks.length).toBe(1);
  frame(0, "b");
  expect(asks.map((a) => a.name)).toEqual(["0a", "0b"]);
});

test("cleared: the patch goes, and the answer still on its way is dropped, even once another is asked", async () => {
  const { p, asks, frame } = bench();
  frame(0);
  p.clear();
  expect(p.pending).toBe(false);
  frame(5000);
  await asks[0]!.answer();
  expect([frame(5000), p.patch, p.pending]).toEqual([null, null, true]);
  await asks[1]!.answer();
  expect(frame(5000)).toBe("5000a");
});

test("a making that fails keeps the patch in place and is not asked again each frame, only after the next move", async () => {
  const { p, asks, frame } = bench();
  frame(0);
  await asks[0]!.answer();
  frame(0);
  frame(300);
  const said = console.error;
  console.error = () => {};
  await asks[1]!.answer(false);
  console.error = said;
  for (let i = 0; i < 5; i++) expect(frame(300)).toBeNull();
  expect([p.patch, p.pending, asks.length]).toEqual(["0a", false, 2]);
  frame(600);
  expect(asks.length).toBe(3);
});

test("the CPU worker builds to one file, as the site's build writes it — the flora's codec in it would bring its assets along", async () => {
  const outputs = async (entry: string) => {
    const r = await Bun.build({ entrypoints: [new URL(entry, import.meta.url).pathname], target: "browser", minify: true });
    return r.outputs.length;
  };
  expect(await outputs("../src/system/cpu-worker.ts")).toBe(1);
  expect(await outputs("../src/vegetation/edmunds-flora.ts")).toBeGreaterThan(1);
});

const worker = new Worker(new URL("../src/system/cpu-worker.ts", import.meta.url).href);
afterAll(() => worker.terminate());

test("the CPU worker's forest is the page's, to the bit — the same trees 1 m away are seen as others", async () => {
  const D = Math.PI / 180;
  const eye = (lat: number): Vec3 => [
    (MR + 70) * Math.cos(lat * D) * Math.cos(174 * D),
    (MR + 70) * Math.cos(lat * D) * Math.sin(174 * D),
    (MR + 70) * Math.sin(lat * D),
  ];
  const cfg: Required<EdmundsForestConfig> = { nearDist: 400, lodDist: 120, farDistM: 6000, density: 1 };
  const ask = <T>(id: number, job: string) =>
    new Promise<Placed<T>>((ok, no) => {
      worker.onmessage = (e: MessageEvent) => (e.data.error || e.data.id !== id ? no(Error(String(e.data.error))) : ok(e.data));
      worker.onerror = (e) => no(Error(e.message));
      worker.postMessage({ id, job, cam: eye(-54), mR: MR, cfg });
    });
  const near = await ask<ReturnType<typeof placeEdmundsTrees>>(1, "edmundsTrees");
  const far = await ask<ReturnType<typeof placeEdmundsFarTrees>>(2, "edmundsFarTrees");
  expect(near.patch.total).toBeGreaterThan(200);
  expect(far.patch.count).toBeGreaterThan(200);
  // (Bun.deepEquals strict: typed arrays compared element by element, −0 apart from 0)
  expect(Bun.deepEquals(near.patch, placeEdmundsTrees(eye(-54), MR, cfg), true)).toBe(true);
  expect(Bun.deepEquals(far.patch, placeEdmundsFarTrees(eye(-54), MR, cfg), true)).toBe(true);
  expect(Bun.deepEquals(near.patch, placeEdmundsTrees(eye(-54 + 1 / 111_195), MR, cfg), true)).toBe(false);
}, 30_000);
