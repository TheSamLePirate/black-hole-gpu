// Static site for GitHub Pages: the simulator at the root, the "Atlas de Kerr" gallery under docs/
// (its videos come from docs/video). Output: _site/
// KERR_SUBPATH: the directory the site serves this build under (the CI's preview: test) — its storage
// keys kept apart from the root app's on the same origin (src/util/storage.ts); empty: the root.
import { readdirSync, rmSync } from "node:fs";
import { $ } from "bun";
import { NEAR_SEA_PARTS } from "../src/sea/near/parts";
import { pinnedDistroPath } from "./obc-distro";

const subpath = process.env.KERR_SUBPATH ?? "";
await $`rm -rf _site`;
await $`bun build ./index.html --outdir _site --minify --define __KERR_SUBPATH__=${JSON.stringify(subpath)}`;
// Independent shell: assets stay under crew/, outside the simulator's precache.
await $`bun build ./crew/index.html --outdir _site/crew --minify --splitting --define __KERR_SUBPATH__=${JSON.stringify(subpath)}`;
// (the flight planner's worker, loaded by URL next to the page)
await $`bun build ./src/system/plan-worker.ts --outfile _site/plan-worker.js --minify --target browser`;
// (the CPU worker — the hulls' collision trees, the sea's spectrum: PLAN-J7 J7-7, src/system/cpu-worker.ts)
await $`bun build ./src/system/cpu-worker.ts --outfile _site/cpu-worker.js --minify --target browser`;
// (the building cells' workers — PLAN-J8 J8-3, src/system/cell-worker.ts)
await $`bun build ./src/system/cell-worker.ts --outfile _site/cell-worker.js --minify --target browser`;
// (the mirages' tables' worker — R6a-ciel, src/system/mirage-worker.ts)
await $`bun build ./src/system/mirage-worker.ts --outfile _site/mirage-worker.js --minify --target browser`;
// (the network, loaded when the player asks for it — src/net/load.ts)
await $`bun build ./src/net/index.ts --outfile _site/net.js --minify --target browser`;
// (the rocket engine's AudioWorklet — PLAN-AUDIO S2)
await $`bun build ./src/audio/engine-worklet.ts --outfile _site/audio-worklet.js --minify --target browser`;
// (the intro's worker: its background and its loading orb — PLAN-TITRE-AAA E1)
await $`bun build ./src/intro/worker.ts --outfile _site/intro-worker.js --minify --target browser`;
// (the KTX2 transcoder's worker and its WebAssembly)
await $`bun build ./src/system/ktx-worker.ts --outfile _site/ktx-worker.js --minify --target browser`;
await $`bun build ./src/system/earth-surface-worker.ts --outfile _site/earth-surface-worker.js --minify --target browser`;
await $`bun build ./src/system/terrain-mesh-worker.ts --outfile _site/terrain-mesh-worker.js --minify --target browser`;
await $`bun build ./src/system/tile-decode-worker.ts --outfile _site/tile-decode-worker.js --minify --target browser`;
// (the flight's chart: its tiles painted — PLAN-CARTES-AAA C1)
await $`bun build ./src/ui/chart/worker.ts --outfile _site/chart-worker.js --minify --target browser`;
await $`bun build ./src/system/lux-cog-worker.ts --outfile _site/lux-cog-worker.js --minify --target browser`;
// (the GIS viewer's models read and made off the page's thread — src/gis/model-work.ts, G4-3D)
await $`bun build ./src/gis/model-worker.ts --outfile _site/gis-model-worker.js --minify --target browser`;
// (J9: the near trees' geometry fetched and checked off the page's thread — src/vegetation/tree-asset-load.ts)
await $`bun build ./src/vegetation/tree-asset-worker.ts --outfile _site/tree-asset-worker.js --minify --target browser`;
await $`bun build ./src/system/wgsl-specialise-worker.ts --outfile _site/wgsl-specialise-worker.js --minify --target browser`;
await $`bun scripts/build-scenery-worker.ts _site/scenery-worker.js`;
await $`mkdir -p _site/earth-surface && cp -R assets/earth-surface/v1 _site/earth-surface/`;
// (the world's airfields and runways — scripts/build-runways.ts, PLAN-RADAR-AAA RD10 —: the game's and the crew's)
// (the crew's console fetches them from ../runways/: one copy)
await $`mkdir -p _site/runways && cp -R assets/runways/v1 _site/runways/`;
// (the approaches' real data — PLAN-APPROCHES AP0 —, their tiles beside the runways')
await $`mkdir -p _site/approaches && cp -R assets/approaches/v1 _site/approaches/`;
// (the navigation database — radio aids, fixes, airways: PLAN-A320-VOL-AAA N1 —, its tiles beside the runways')
await $`mkdir -p _site/nav && cp -R assets/nav/v1 _site/nav/`;
// (the lighthouses of the world — PLAN-PHARES-AAA PH0 —, their tiles beside the runways')
await $`mkdir -p _site/lighthouses && cp -R assets/lighthouses/v1 _site/lighthouses/`;
await $`cp vendor/basis/basis_transcoder.wasm _site/basis_transcoder.wasm`;
// Embedded Linux OBC assets (docs/PLAN-LINUX-OBC.md): kernel WASM, Alpine & Debian EROFS distros, and project scripts
await $`mkdir -p _site/obc/scripts/lib _site/obc/pilot-kit`;
// (its code — unkernel's SDK; the terminal —, fetched when the player opens it: src/obc/load-kernel.ts; under obc/, out of the precache)
await $`bun build ./src/obc/kernel-module.ts --outfile _site/obc/kernel.js --minify --target browser`;
await $`bun build ./src/obc/term-module.ts --outfile _site/obc/term.js --minify --target browser`;
await $`cp node_modules/unkernel/dist/unkernel.wasm _site/obc/unkernel.wasm`;
// (the near sea — PLAN-MER-PROCHE-AAA —: under near-sea/, out of the precache, fetched near the sea; its licences beside it)
for (const [name, entry] of NEAR_SEA_PARTS) await $`bun build ${entry} --outfile ${`_site/near-sea/${name}`} --minify --target browser`;
await $`cp vendor/overclock/LICENSE _site/near-sea/LICENSE && cp vendor/overclock/THIRD_PARTY.md _site/near-sea/THIRD_PARTY.md`;
await $`cp assets/obc/alpine.erofs assets/obc/distros.json assets/obc/obc-rs _site/obc/`;
{
  // (Debian, not in Git: the pinned unkernel release's image, its size and sha256 checked against assets/obc/distros.json —
  // scripts/obc-distro.ts; a mismatch fails the build)
  const debianPath = await pinnedDistroPath("debian", "assets/obc/debian.erofs", true);
  await $`cp ${debianPath} _site/obc/debian.erofs`;
}
await $`cp scripts/obc/bh scripts/obc/bh-tui scripts/obc/obc-* _site/obc/scripts/ && cp scripts/obc/lib/*.py scripts/obc/lib/*.mjs _site/obc/scripts/lib/ && cp -R scripts/obc/pilot-kit/. _site/obc/pilot-kit/`;
await $`mkdir -p _site/docs/video`;
await $`cp -R gallery/. _site/docs/`;
await $`cp docs/video/*.mp4 _site/docs/video/`;
// (the French pages: how to play, the presentation; their images)
await $`mkdir -p _site/docs/img && cp docs/comment-jouer.html docs/decouvrir.html _site/docs/ && cp -R docs/img/comment-jouer docs/img/marketing _site/docs/img/`;
// (the flying courses — docs/apprendre-*.html, their text docs/VOL-AVIONS.md and VOL-VAISSEAUX.md; their images: img/assist, the
// showcase's, and the progress sheets' below)
await $`cp docs/apprendre-avions.html docs/apprendre-vaisseaux.html _site/docs/ && cp -R docs/img/assist _site/docs/img/`;
// (the craft's guides — docs/guides/, made by scripts/build-guides.ts —: their pages, style, script, fonts and pictures, not their sources)
await $`bun scripts/build-guides.ts --check`;
await $`mkdir -p _site/docs/guides && cp -R docs/guides/fonts docs/guides/img _site/docs/guides/ && cp docs/guides/guide.css docs/guides/guide.js _site/docs/guides/`;
for (const f of new Bun.Glob("*.html").scanSync({ cwd: "docs/guides", onlyFiles: true }))
  await $`cp ${`docs/guides/${f}`} _site/docs/guides/`;
// (the game's presentation — docs/kerr.html — and its pictures, the game's own: scripts/showcase-shots.ts)
await $`cp docs/kerr.html _site/docs/ && cp -R docs/img/showcase _site/docs/img/`;
// (and the progress sheets' captures they show — docs/progress/…, named by their path relative to docs/: each one
// they point at copied there, not the whole folder's 500 images)
{
  const pages = await Promise.all(
    ["docs/comment-jouer.html", "docs/decouvrir.html", "docs/apprendre-avions.html", "docs/apprendre-vaisseaux.html"].map((f) =>
      Bun.file(f).text(),
    ),
  );
  const used = new Set(pages.flatMap((h) => [...h.matchAll(/(?:src|href|poster)="(progress\/[^"#?]+)"/g)].map((m) => m[1]!)));
  for (const rel of used) {
    if (!(await Bun.file(`docs/${rel}`).exists()))
      throw new Error(`build-pages: docs/${rel} (shown by the French pages or the flying courses) is missing`);
    await $`mkdir -p ${`_site/docs/${rel.slice(0, rel.lastIndexOf("/"))}`} && cp ${`docs/${rel}`} ${`_site/docs/${rel}`}`;
  }
}
// (the build's version: the benchmark's report names it)
await Bun.write(
  "_site/version.json",
  JSON.stringify({ sha: (await $`git rev-parse --short HEAD`.text()).trim(), date: new Date().toISOString() }),
);
// the PWA (PLAN-MONDE M1): the manifest and icons; the Service Worker named by the build and told its
// directories (an app deployed under it — the CI's test/ — is not its to serve); the shell's core
// files to precache (the page, its script and styles, the workers, the WASM — not the textures)
const sha = (await $`git rev-parse --short HEAD`.text()).trim();
await $`cp pwa/manifest.webmanifest _site/ && mkdir -p _site/icons && cp pwa/icons/* _site/icons/`;
// (the OAuth callback of "Sign in with OpenRouter" — PLAN-TARS T6: TARS's key, the player's own)
await $`cp pwa/openrouter.html _site/`;
const dirs = readdirSync("_site", { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name)
  .sort();
await $`bun build ./src/sw.ts --outfile _site/sw.js --minify --target browser --define __BUILD__=${JSON.stringify(sha)} --define __DIRS__=${JSON.stringify(dirs)}`;
const core = (await Array.fromAsync(new Bun.Glob("*").scan({ cwd: "_site", onlyFiles: true })))
  .filter((f) => /\.(js|css|wasm|html|json)$/.test(f) && f !== "sw.js" && f !== "precache.json")
  .map((f) => (f === "index.html" ? "./" : f))
  .sort();
await Bun.write("_site/precache.json", JSON.stringify(core));
// (the films no page of the site shows left out — 20 Dec 2026, Sam: the site past its 900 MB guard; the giants' wind films of
// docs/progress/geantes-volume.md among them —, they stay in docs/video)
{
  const pages = await Array.fromAsync(new Bun.Glob("**/*.{html,js}").scan({ cwd: "_site", onlyFiles: true }));
  const text = (await Promise.all(pages.map((f) => Bun.file(`_site/${f}`).text()))).join("\n");
  for (const f of readdirSync("_site/docs/video"))
    if (!text.includes(`video/${f}`)) {
      rmSync(`_site/docs/video/${f}`);
      console.log(`build-pages: docs/video/${f} shown by no page, left out`);
    }
}
await $`touch _site/.nojekyll`;
console.log("site ready in _site/");
