// The near sea's water engine (docs/PLAN-MER-PROCHE-AAA.md): the files of Overclock.js (MIT) that its water reads, and the Three.js r187
// it ships, copied into vendor/overclock/ — never edited by hand, made again by this script from a checkout of its repository:
//   bun scripts/vendor-overclock.ts <checkout> [--check]
// Only what the entries below reach is taken. Three's `node_modules` folder becomes `three/` (ours ignores node_modules), the imports
// follow. --check: nothing written, an error where the copy differs.
import { existsSync, readdirSync, rmSync } from "node:fs";
import { dirname, join, normalize, relative } from "node:path";

const from = process.argv[2];
const check = process.argv.includes("--check");
if (!from || !existsSync(join(from, "engine/src/water/water.js")))
  throw new Error("usage: bun scripts/vendor-overclock.ts <checkout of Overclock.js> [--check]");
const OUT = "vendor/overclock";
/** what the near sea calls of it, and the workers those start by their URL */
const ENTRIES = [
  "engine/src/water/water.js",
  "engine/src/water/flood-worker.js",
  "engine/src/water/barrel-worker.js",
  "engine/src/water/sea-worker.js",
  "engine/src/render/three-adapter.js",
];
/** where a file of theirs goes in our copy */
const place = (f: string) => f.replace(/^engine\/node_modules\/three\//, "three/").replace(/^engine\//, "");
const files = new Map<string, string>();
const queue = [...ENTRIES];
while (queue.length) {
  const f = queue.pop()!;
  if (files.has(f)) continue;
  const text = await Bun.file(join(from, f)).text();
  const here = place(f);
  const next = (spec: string) => {
    const target = normalize(join(dirname(f), spec));
    queue.push(target);
    const rel = relative(dirname(here), place(target));
    return rel.startsWith(".") ? rel : `./${rel}`;
  };
  // (Three's own builds: big, and their imports are of one another only)
  files.set(
    f,
    text.replace(
      /(\bfrom\s*|\bimport\s*\(?\s*|new URL\(\s*)(["'])(\.{1,2}\/[^"'\n]+?\.js)\2/g,
      (_, head: string, q: string, spec: string) => `${head}${q}${next(spec)}${q}`,
    ),
  );
}
const want = new Map([...files].map(([f, text]) => [place(f), text]));
want.set("LICENSE", await Bun.file(join(from, "LICENSE")).text());
want.set("three/LICENSE", await Bun.file(join(from, "engine/node_modules/three/LICENSE")).text());
want.set("src/water/LICENSES.md", await Bun.file(join(from, "engine/src/water/LICENSES.md")).text());
want.set("THIRD_PARTY.md", await Bun.file(join(from, "THIRD_PARTY.md")).text());
let wrong = 0;
if (!check && existsSync(OUT)) for (const f of readdirSync(OUT)) if (f !== "README.md") rmSync(join(OUT, f), { recursive: true });
for (const [f, text] of want) {
  const at = join(OUT, f);
  if (!check) await Bun.write(at, text);
  else if (!existsSync(at) || (await Bun.file(at).text()) !== text) {
    console.error(`differs: ${at}`);
    wrong++;
  }
}
const bytes = [...want.values()].reduce((a, t) => a + t.length, 0);
console.log(`${want.size} files, ${(bytes / 1e6).toFixed(2)} MB${check ? `, ${wrong} different` : ` → ${OUT}/`}`);
if (wrong) process.exit(1);
