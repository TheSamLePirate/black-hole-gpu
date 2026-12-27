import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { barHeight, cardHtml, graph, pqOf, sdrPqCube } from "../scripts/promo-cut";
import { pqDecode, x265Hdr10Params } from "../src/hdr10";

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

test("HDR10: the SDR → PQ LUT puts white at 203 cd/m², black at 0, a grey neutral", () => {
  const rows = sdrPqCube(3)
    .trim()
    .split("\n")
    .filter((l) => /^[\d.]+ [\d.]+ [\d.]+$/.test(l))
    .map((l) => l.split(" ").map(Number));
  expect(rows.length).toBe(27);
  // (PQ's zero: 7e-7, written 0.000001)
  for (const c of rows[0]!) expect(c).toBeCloseTo(0, 5);
  const white = rows[26]!;
  for (const c of white) expect(pqDecode(c)).toBeCloseTo(203, 0);
  // (the middle — sRGB 0.5 on all three — stays grey: BT.709 → BT.2020 keeps D65's white)
  const mid = rows[13]!;
  expect(Math.max(...mid) - Math.min(...mid)).toBeLessThan(1e-5);
});

test("HDR10: the cards faded in PQ's YUV with their alpha", () => {
  const g = graph([{ dur: 4 }], [{ at: 1, dur: 2, title: "K" }], 0.6, { cardFormat: "yuva444p10le" });
  expect(g.filter).toContain("format=yuva444p10le,fade=t=in");
});

test.skipIf(!Bun.which("ffmpeg") || !Bun.which("ffprobe"))(
  "a film in PQ is known as such, HDR10's metadata on it or not; an SDR one is not",
  async () => {
    const dir = mkdtempSync(join(tmpdir(), "pq-"));
    try {
      const make = async (name: string, trc: string, params: string) => {
        const f = join(dir, name);
        await Bun.$`ffmpeg -v error -y -f lavfi -i color=gray:s=64x64:r=24 -frames:v 2 -pix_fmt yuv420p10le -c:v libx265 -x265-params ${params} -color_trc ${trc} ${f}`.quiet();
        return f;
      };
      expect(await pqOf(await make("hdr10.mp4", "smpte2084", `log-level=error:${x265Hdr10Params(812)}`))).toBe(true);
      expect(await pqOf(await make("pq.mp4", "smpte2084", "log-level=error:transfer=smpte2084"))).toBe(true);
      expect(await pqOf(await make("sdr.mp4", "bt709", "log-level=error:transfer=bt709"))).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  },
);
