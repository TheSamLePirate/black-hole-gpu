import { expect, test } from "bun:test";
import { barHeight, cardHtml, graph } from "../scripts/promo-cut";

// The trailer's montage (PV5): its joins, its look, its cards (scripts/promo-cut.ts).

test("letterbox bars: 2.2 at 720p, none for a ratio at or under the frame's", () => {
  expect(barHeight(1280, 720, 2.2)).toBe(70);
  expect(barHeight(1280, 720, 16 / 9)).toBe(0);
  expect(barHeight(1280, 720)).toBe(0);
});

test("each piece's own join: its transition and length, the clock kept", () => {
  const g = graph([{ dur: 5 }, { dur: 4, fade: 0.04 }, { dur: 3, transition: "fadeblack", fade: 1 }], [], 0.6);
  expect(g.filter).toContain("xfade=transition=fade:duration=0.040:offset=4.960");
  expect(g.filter).toContain("xfade=transition=fadeblack:duration=1.000:offset=7.960");
  expect(g.length).toBeCloseTo(10.96, 6);
});

test("the look: vignette, bars, fades from and to black on image and sound", () => {
  const g = graph([{ dur: 10 }], [], 0.6, { w: 1280, h: 720, letterbox: 2.2, vignette: true, fadeIn: 1, fadeOut: 2 });
  expect(g.filter).toContain("vignette");
  expect(g.filter).toContain("drawbox=x=0:y=ih-70:w=iw:h=70");
  expect(g.filter).toContain("fade=t=out:st=8.000:d=2");
  expect(g.filter).toContain("afade=t=in:st=0:d=1");
  expect(g.v).toBe("[vl]");
  expect(g.a).toBe("[al]");
});

test("a tag card sits above the bars, its text escaped", () => {
  const h = cardHtml({ at: 0, dur: 3, title: "A & B", kind: "tag" }, 1280, 720, 70);
  expect(h).toContain("bottom: 128px");
  expect(h).toContain("A &amp; B");
});
