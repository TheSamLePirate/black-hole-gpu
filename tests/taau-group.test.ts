import { expect, test } from "bun:test";
import postWGSL from "../src/shaders/post.wgsl" with { type: "text" };

// The temporal upsampling (post.wgsl taau) reads the render pixels round an 8 × 8 group once for its 64 pixels: TAAU_SIDE of them a side.
// Too few, and a pixel of the group would read its neighbours past what was read — the previous group's, or none. Every size the pass
// may run at (renderer.ts taauWanted: the canvas over the render by 1 % at least) has its groups' pixels within it.

const side = Number(postWGSL.match(/const TAAU_SIDE = (\d+);/)?.[1]);
const cells = Number(postWGSL.match(/const TAAU_CELLS = (\d+)u;/)?.[1]);

/** the render pixels a side a group needs, at most, neighbours included — as the pass counts them */
function widest(canvas: number, render: number): number {
  const f = Math.fround;
  let most = 0;
  for (let g = 0; g < canvas; g += 8) {
    const at = (o: number) => Math.min(Math.max(Math.floor(f(f(f(o) / f(canvas)) * f(render))), 0), render - 1);
    most = Math.max(most, at(g + 7.5) + 1 - (at(g + 0.5) - 1) + 1);
  }
  return most;
}

test("a group's render pixels all fit in what it reads once, at every size the pass runs at", () => {
  let most = 0;
  for (const canvas of [720, 844, 1000, 1080, 1169, 1440, 1600, 1800, 1920, 2160, 2560, 3024, 3456, 3840, 5120])
    for (let render = 160; render * 1.01 < canvas; render += 7) most = Math.max(most, widest(canvas, render));
  expect(most).toBe(10);
  expect(side).toBeGreaterThanOrEqual(most);
  // (two of them a thread, 64 threads)
  expect(cells).toBe(side * side);
  expect(cells).toBeLessThanOrEqual(128);
});

test("a render as fine as the canvas or finer would not fit: the pass must not run there", () => {
  expect(widest(1600, 2400)).toBeGreaterThan(side);
});

test("the pass runs only where the canvas is finer than the render", async () => {
  const r = await Bun.file("src/renderer.ts").text();
  const wanted = r.slice(r.indexOf("private taauWanted("), r.indexOf("private encodeTaau("));
  expect(wanted).toContain("cv.width > t.width * 1.01");
  expect(wanted).toContain("cv.height > t.height * 1.01");
});
