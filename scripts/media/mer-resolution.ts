// The near sea's own image at two sizes, one beside the other (docs/PLAN-MER-OPTIM.md — Sam's choice for small machines, 31 Dec 2026), from the frames
// promo-mer.e2e.test.ts filmed (PROMO_MER_SIZES): <name>-cote-a-cote.mp4, the same middle half of the picture at each size, pixel for pixel, a white line
// between; <name>-crete.mp4, the same small part about a crest four times larger, its pixels as they are; each one's share of the size written in it.
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

export interface Mark {
  name: string;
  frames: [number, number, number];
  clocks?: number[][];
}
/** the two shots' same moments: how far their clocks lay apart, at the start and at the end [s] */
export function apart(a: Mark, b: Mark): number {
  const A = a.clocks ?? [],
    B = b.clocks ?? [];
  if (A.length !== 2 || B.length !== 2) return Number.POSITIVE_INFINITY;
  return Math.max(...A.map((x, k) => Math.abs(x[1]! - B[k]![1]!)));
}
const W = 1440,
  H = 810;
/** ffmpeg's filter: [0] and [1] the two shots, [2] and [3] their labels */
export function filterOf(kind: "side" | "crest", crest: [number, number]): string {
  const w = W / 2,
    cw = w / 4,
    ch = Math.round(H / 4 / 2) * 2;
  const x = Math.round(Math.min(Math.max(crest[0] * W - cw / 2, 0), W - cw)),
    y = Math.round(Math.min(Math.max(crest[1] * H - ch / 2, 0), H - ch));
  const part =
    kind === "side" ? `crop=${w}:${H}:${w / 2}:0` : `crop=${cw}:${ch}:${x}:${y},scale=${w}:-2:flags=neighbor,crop=${w}:${H - 10}`;
  return [
    `[0:v]${part},setsar=1[a]`,
    `[1:v]${part},setsar=1[b]`,
    "[a][2:v]overlay=24:24[p]",
    "[b][3:v]overlay=24:24[q]",
    `[p][q]hstack=inputs=2,drawbox=x=${w - 1}:y=0:w=2:h=ih:color=white:t=fill,format=yuv420p[v]`,
  ].join(";");
}

export async function sideBySide(o: {
  dir: string;
  name: string;
  crest: [number, number];
  labels: Record<number, string>;
  fps: number;
  marks: Mark[];
  wrong: string[];
}) {
  const of = o.marks.filter((m) => m.name.startsWith(`${o.name}-`));
  if (of.length !== 2) {
    o.wrong.push(`${o.name}: ${of.length} sizes filmed, two are laid side by side`);
    return;
  }
  const d = apart(of[0]!, of[1]!);
  if (!(d < 0.005)) o.wrong.push(`${o.name}: the two waters ${d} s apart`);
  mkdirSync(join(o.dir, "labels"), { recursive: true });
  const label = of.map((m) => {
    const size = Number(m.name.split("-")[1]) / 100,
      p = join(o.dir, "labels", `${size}.png`);
    writeFileSync(p, Buffer.from(o.labels[size]!, "base64"));
    return p;
  });
  const n = Math.min(...of.map((m) => m.frames[2] - m.frames[0] + 1));
  const ff = Bun.which("ffmpeg") ?? "/opt/homebrew/bin/ffmpeg";
  const frames = (m: Mark) => [
    "-framerate",
    String(o.fps),
    "-start_number",
    String(m.frames[0]),
    "-i",
    resolve(o.dir, "frames", "%05d.png"),
  ];
  for (const [kind, file] of [
    ["side", "cote-a-cote"],
    ["crest", "crete"],
  ] as const) {
    const out = join(o.dir, `${o.name}-${file}.mp4`);
    const r = Bun.spawnSync([
      ...[ff, "-y", "-loglevel", "error", ...frames(of[0]!), ...frames(of[1]!), "-i", label[0]!, "-i", label[1]!],
      ...["-filter_complex", filterOf(kind, o.crest), "-map", "[v]", "-frames:v", String(n), "-c:v", "libx264", "-preset", "slow"],
      ...["-crf", "12", "-movflags", "+faststart", out],
    ]);
    if (r.exitCode !== 0) o.wrong.push(`${o.name} ${kind}: ffmpeg ${r.stderr.toString().slice(0, 300)}`);
    else console.log(`  ${out}: ${n} frames`);
  }
}
