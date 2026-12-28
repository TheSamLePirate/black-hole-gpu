// A film's shots read frame by frame (docs/VIDEOS-PROMO.md §14): how bright each one opens and closes, and every frame where the picture
// changes far more than about it — a cut of the game's own director within a shot, a camera that leaps, a light that beats, a start
// still coming sharp. What it lists is to be looked at: a wanted cut and a fault read alike. (film-mend.ts finds the lone bad frames.)
//   bun scripts/media/film-jumps.ts <a chapter's folder: film-sdr-apercu.mp4 or film.mp4, shots.json>…
import { existsSync } from "node:fs";
import { join } from "node:path";

const W = 192,
  H = 108,
  N = W * H;

for (const dir of process.argv.slice(2)) {
  const film = ["film-sdr-apercu.mp4", "film.mp4"].map((f) => join(dir, f)).find(existsSync);
  if (!film) throw Error(`${dir}: no film`);
  const shots = (await Bun.file(join(dir, "shots.json")).json()).shots as { name: string; frames: [number, number, number] }[];
  const p = Bun.spawn(["ffmpeg", "-v", "error", "-i", film, "-vf", `scale=${W}:${H}:flags=area,format=gray`, "-f", "rawvideo", "-"], {
    stdin: "ignore",
    stdout: "pipe",
    stderr: "inherit",
  });
  const b = new Uint8Array(await new Response(p.stdout).arrayBuffer());
  const n = Math.floor(b.length / N);
  const mean = new Float64Array(n),
    diff = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let m = 0,
      d = 0;
    for (let k = i * N; k < (i + 1) * N; k++) {
      m += b[k]!;
      if (i) d += Math.abs(b[k]! - b[k - N]!);
    }
    mean[i] = m / N;
    diff[i] = d / N;
  }
  console.log(film);
  for (const s of shots) {
    const a = s.frames[0] - 1,
      z = Math.min(s.frames[2], n);
    const jumps: string[] = [];
    for (let i = a + 1; i < z; i++) {
      const about = [...diff.slice(Math.max(a + 1, i - 8), i), ...diff.slice(i + 1, Math.min(z, i + 9))].sort((x, y) => x - y);
      const usual = about[about.length >> 1] ?? 0;
      if (diff[i]! > 0.35 && diff[i]! > 2.2 * usual) jumps.push(`${i - a} (${diff[i]!.toFixed(1)} for ${usual.toFixed(1)})`);
    }
    const light = [0, 1, 2, 4, 8, 16, 32, z - a - 1].filter((i) => a + i < z).map((i) => mean[a + i]!.toFixed(0));
    console.log(`  ${s.name.padEnd(12)}${z - a} frames · light ${light.join(" ")}${jumps.length ? ` · jumps at ${jumps.join(", ")}` : ""}`);
  }
}
