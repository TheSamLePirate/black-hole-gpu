// The crew's console built for the site (docs/CREW.md): its page, its start, its parts apart (--splitting).
//
//   bun scripts/build-crew.ts <outdir> [subpath]
//
// Bun 1.3.14 writes in the page the address of the first script it lists, not always the start's: one part more (30 Dec 2026, the map's) and
// the page asked a shared piece of 2 KB — an empty console, nothing said. The start is known by its kind; the page is made to ask it.
import { join } from "node:path";

const SCRIPT = /(<script[^>]+src="\.\/)([^"]+\.js)(")/g;

/** The page asking the script `entry`, whatever it asked; throws unless it asks one script. */
export function askEntry(html: string, entry: string): string {
  const n = [...html.matchAll(SCRIPT)].length;
  if (n !== 1) throw new Error(`crew/index.html asks ${n} scripts, one expected`);
  return html.replace(SCRIPT, `$1${entry}$3`);
}

export async function buildCrew(outdir: string, subpath = "") {
  const r = await Bun.build({
    entrypoints: ["./crew/index.html"],
    outdir,
    target: "browser",
    minify: true,
    splitting: true,
    // (the command line's names: the start `index-…`, a part its own)
    naming: { entry: "[dir]/[name].[ext]", chunk: "[name]-[hash].[ext]", asset: "[name]-[hash].[ext]" },
    define: { __KERR_SUBPATH__: JSON.stringify(subpath) },
  });
  if (!r.success) throw new Error(r.logs.join("\n"));
  const name = (o: Bun.BuildArtifact) => o.path.split("/").at(-1)!;
  const starts = r.outputs.filter((o) => o.kind === "entry-point" && o.path.endsWith(".js"));
  if (starts.length !== 1) throw new Error(`the console's start: ${starts.length} scripts, one expected`);
  const page = join(outdir, "index.html");
  await Bun.write(page, askEntry(await Bun.file(page).text(), name(starts[0]!)));
  return { outputs: r.outputs, page: await Bun.file(page).text(), start: starts[0]! };
}

if (import.meta.main) {
  const outdir = process.argv[2];
  if (!outdir) throw new Error("usage: bun scripts/build-crew.ts <outdir> [subpath]");
  const { start, outputs } = await buildCrew(outdir, process.argv[3] ?? "");
  console.log(`crew: ${outputs.length} files in ${outdir}, its start ${start.path.split("/").at(-1)} (${start.size} bytes)`);
}
