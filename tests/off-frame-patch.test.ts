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
  // (`now` held: a camera with no speed, asked for at 210 m sharp)
  const frame = (m: number, sig = "a", alt = 100, now = 0) =>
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
      now,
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

test("a fast camera asks ahead: the next patch is in place by 210 m whatever the speed; on a held clock (the witness) it comes late", async () => {
  // (a frame each 16 ms, each making back 8 to 10 frames later — 150 ms, the worker's on a Mac mini M1)
  const fly = async (mps: number, clock = true) => {
    const { p, asks, frame } = bench();
    frame(0);
    await asks[0]!.answer();
    let worst = 0;
    let due = Number.POSITIVE_INFINITY;
    let seen = 1;
    // (held 20 frames first: one making timed, as when a place is reached)
    for (let k = 1; k < 1500; k++) {
      const m = Math.max(0, k - 20) * 0.016 * mps;
      if (k === 2) frame(m, "b", 100, clock ? k * 16 : 0);
      if (k === due) await asks.at(-1)!.answer();
      frame(m, k < 2 ? "a" : "b", 100, clock ? k * 16 : 0);
      if (asks.length > seen) {
        seen = asks.length;
        due = k + 8 + (seen % 3);
      }
      worst = Math.max(worst, m - Number.parseFloat(p.patch!));
    }
    return { worst, asked: asks.length };
  };
  for (const v of [60, 150, 300, 600]) expect((await fly(v)).worst).toBeLessThan(210 + 0.016 * v);
  expect((await fly(300, false)).worst).toBeGreaterThan(240);
  // (standing still, or drifting, nothing more is asked)
  expect((await fly(0)).asked).toBe(2);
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
