// The odd frames of a film: one or two, alone, unlike those before and after them, which are alike — a sky not drawn that frame, the last
// view's left in it (« ATLANTIS », 27 Dec 2026: five frames of 3 400, unseen at one frame a second). this-is-earth-montage.ts shows the
// frame before in their place. Not a cut (the frames either side differ), nor a light that changes and stays.
//
//   bun scripts/media/film-mend.ts <film.mp4>…     each film's odd frames, from 1

const W = 64,
  H = 36;

/** the frames' pictures (small, RGB): the odd ones, from 0. `least`: how unlike [levels of 255], `times`: how many times more than the
 *  frames either side are from each other */
export function oddFrames(pics: readonly Uint8Array[], least = 1.5, times = 3): number[] {
  const d = (a: Uint8Array, b: Uint8Array) => {
    let s = 0;
    for (let i = 0; i < a.length; i++) s += Math.abs(a[i]! - b[i]!);
    return s / a.length;
  };
  const out: number[] = [];
  // (at a cut: a frame like neither the shot before it nor its own)
  const step = pics.slice(1).map((p, i) => d(pics[i]!, p)); // (step[i]: from i to i + 1)
  const neither = (n: number) => {
    const near = [step[n - 2], step[n + 1], step[n + 2]].filter((x) => x !== undefined);
    const unlike = Math.min(step[n - 1] ?? 255, step[n] ?? 0);
    return near.length > 1 && unlike > 2 * least && unlike > times * Math.max(...near) + least;
  };
  if (neither(0)) out.push(0);
  for (let n = 1; n < pics.length - 1; n++) {
    if (neither(n)) {
      out.push(n);
      continue;
    }
    for (const g of [1, 2]) {
      const after = pics[n + g];
      if (!after) break;
      const calm = d(pics[n - 1]!, after);
      const unlike = Math.min(d(pics[n - 1]!, pics[n]!), d(pics[n + g - 1]!, after));
      if (unlike > least && unlike > times * calm + least / 2) {
        for (let k = 0; k < g; k++) out.push(n + k);
        n += g;
        break;
      }
    }
  }
  return out;
}

/** a film's odd frames, from 0 (one frame in memory a small picture: a minute of film read in a few seconds) */
export async function oddFramesOf(film: string): Promise<number[]> {
  const p = Bun.spawn(
    ["ffmpeg", "-v", "error", "-i", film, "-an", "-vf", `scale=${W}:${H}:flags=area`, "-pix_fmt", "rgb24", "-f", "rawvideo", "-"],
    { stdout: "pipe", stderr: "inherit" },
  );
  const all = new Uint8Array(await new Response(p.stdout).arrayBuffer());
  if ((await p.exited) !== 0) throw Error(`${film}: not read`);
  const n = W * H * 3;
  return oddFrames(Array.from({ length: Math.floor(all.length / n) }, (_, i) => all.subarray(i * n, (i + 1) * n)));
}

/** ffmpeg's filter showing the frame before in place of these (from 0; the film's very first: the next): "" for none */
export const mendFilter = (odd: readonly number[], fps: number) =>
  odd.length ? `select='not(${odd.map((n) => `eq(n\\,${n})`).join("+")})',fps=${fps}:start_time=0` : "";

if (import.meta.main)
  await Promise.all(
    process.argv.slice(2).map(async (f) => console.log(`${f}: ${(await oddFramesOf(f)).map((n) => n + 1).join(", ") || "none"}`)),
  );
