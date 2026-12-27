import { expect, test } from "bun:test";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";

// The workers built the same for production and for development (audit 2026-11-10, QA-13): their list lived in three places — the
// production build (scripts/build-pages.ts), the dev server's routes (server.ts), and a `build` script missing three of them
// (`bun run build` is now the production build itself). Each worker the site loads by URL: built by the first, served by the second,
// from the same source.

const ROOT = join(import.meta.dir, "..");
const pages = readFileSync(join(ROOT, "scripts/build-pages.ts"), "utf8");
const dev = readFileSync(join(ROOT, "server.ts"), "utf8");

/** production: `bun build ./src/… --outfile _site/X.js` (and the scenery worker's own script) */
const prod = new Map<string, string>();
for (const m of pages.matchAll(/bun build \.\/(\S+\.ts) --outfile _site\/([\w-]+\.js)/g)) prod.set(m[2]!, m[1]!);
if (/build-scenery-worker\.ts _site\/scenery-worker\.js/.test(pages)) prod.set("scenery-worker.js", "src/system/scenery-worker.ts");
/** development: `"/X.js": async () => { const r = await Bun.build({ entrypoints: ["./src/…"]` (on one line or several) */
const ROUTE = /"\/([\w-]+\.js)": async \(\) => \{\s*const r = await Bun\.build\(\{\s*entrypoints: \["\.\/([^"]+)"\]/g;
const served = new Map<string, string>();
for (const m of dev.matchAll(ROUTE)) served.set(m[1]!, m[2]!);

test("every worker of the production build served by the dev server, from the same source — and none only in one", () => {
  console.log(`  production ${prod.size}, development ${served.size}`);
  expect(prod.size).toBeGreaterThan(8);
  expect([...prod.keys()].sort()).toEqual([...served.keys()].sort());
  for (const [name, src] of prod) expect({ name, src: served.get(name) }).toEqual({ name, src });
});

test("`bun run build` is the production build", () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as { scripts: Record<string, string> };
  expect(pkg.scripts.build).toBe("bun scripts/build-pages.ts");
});

// 27 Dec 2026: the flight planner's worker imported the Shuttle's entry law, that controller/util.ts, that the on-board computer's
// console and xterm's style sheet — two outputs under one name, and the site no longer built. Bundled by the production's own command
// (Bun.build called inside `bun test` 1.3.14 does not resolve the files directly under src/ from a test of tests/).
for (const [name, src] of prod)
  test(`${name} bundles to one script: no style sheet, nothing of the page's interface (src/ui/)`, async () => {
    const dir = mkdtempSync(join(tmpdir(), "kerr-entry-"));
    try {
      const meta = join(dir, "meta.json");
      const p = Bun.spawn(
        [process.execPath, "build", `./${src}`, "--outdir", join(dir, "out"), "--minify", "--target", "browser", `--metafile=${meta}`],
        {
          cwd: ROOT,
          stdout: "ignore",
          stderr: "pipe",
        },
      );
      const [err, code] = await Promise.all([new Response(p.stderr).text(), p.exited]);
      expect({ code, err: code ? err : "" }).toEqual({ code: 0, err: "" });
      const inputs = Object.keys((JSON.parse(readFileSync(meta, "utf8")) as { inputs: Record<string, unknown> }).inputs);
      expect(inputs).toContain(src);
      expect(inputs.filter((f) => f.endsWith(".css") || f.startsWith("src/ui/"))).toEqual([]);
      expect(readdirSync(join(dir, "out"))).toEqual([basename(src).replace(/\.ts$/, ".js")]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
