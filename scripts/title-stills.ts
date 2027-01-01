// The pictures behind the title's pages (docs/PLAN-AVANT-JEU-AAA.md): the gallery's scenes they show large as the game draws them, 1280 × 720,
// converged, the interface hidden → remote-results/stills/<slug>.webp; then `python3 scripts/build-title-stills.py` makes
// assets/far/far-stage-<slug>.webp and src/ui/title/stage-art.ts. (The gallery's small pictures, 640 × 360: scripts/scene-thumbs.ts.)
//
//   bun scripts/title-stills.ts [part/of | "name|name…"]   e.g. 1/2 — the first half; "Moon: Earthrise|Saturn: backlit"
//   bun scripts/remote.ts run --headless --detach -- bun scripts/title-stills.ts
// FRESH=1: those already there made again; MAX=5: that many, then let the machine go (run again for the rest).
import { existsSync, mkdirSync } from "node:fs";
import { presets } from "../src/settings";
import { App, stopServer } from "../tests/e2e/lib/app";
import { sceneSlug } from "./scene-slug";

const OUT = "remote-results/stills";
mkdirSync(OUT, { recursive: true });
const arg = process.argv.slice(2).join(" ");
/** The scenes shown large: By ship's destinations and missions, More…'s, and of the free camera's gallery the ones that open a tab or
 *  gain most by it — about 60 KB each, against the site's 900 MB (docs/ASSETS.md). The others: the gallery's small picture. (Not
 *  SOHO's visit: a film of its own, it takes the screen over.) */
const LARGE = [
  "Kerr a=0.94, near edge-on",
  "Cinematic: volumetric disk + jet",
  "Interstellar (no shifts)",
  "Interstellar: along the disk (the film's close pass)",
  "Interstellar: the Endurance before Gargantua",
  "Gargantua: the Ranger by the Endurance",
  "Ranger: approaching Gargantua",
  "Interstellar: wormhole to Gargantua",
  "Gargantua system (10⁸ M☉, a* = 0.998)",
  "Gargantua under the distant galaxy",
  "Luminet 1979 (bolometric)",
  "Earth: the Blue Marble",
  "Earth: sunset from orbit",
  "Earth: low orbit over the Amazon",
  "Earth: the night side, Japan's lights",
  "Earth: the Himalaya from orbit",
  "Earth: Mont Blanc from the Lac Blanc",
  "Earth: the Matterhorn from the Riffelsee",
  "Moon: an afternoon on the plains",
  "Mars: from orbit",
  "Jupiter: from orbit",
  "Saturn: the rings from above",
  "Saturn: backlit",
  "Miller: Gargantua over the sea",
  "Earth: the Lander, 500 km up",
  "Earth: the Endurance, 800 km up",
  "Earth: the Space Shuttle, 340 km up",
  "Earth: the Space Shuttle and Hubble",
  "Kennedy: the Space Shuttle on launch pad 39A",
];
const all = LARGE;
const part = /^(\d+)\/(\d+)$/.exec(arg);
const names = (part ? all.filter((_, i) => i % Number(part[2]) === Number(part[1]) - 1) : arg ? arg.split("|").map((x) => x.trim()) : all)
  .filter((n) => {
    if (!presets[n]) console.log(`  no such scene: ${n}`);
    return presets[n] && (process.env.FRESH || !existsSync(`${OUT}/${sceneSlug(n)}.webp`));
  })
  .slice(0, Number(process.env.MAX ?? 999));

// (as the gallery's small pictures are made — __bh.captureScenes: from a first visit's settings, the scene's own view, converged —, one
// scene a call; the page a fresh one after a scene that takes the screen over)
const boot = () =>
  App.boot({
    width: 1280,
    height: 720,
    dpr: 1,
    lang: "fr",
    hash: "scene=game:artemis",
    tiles: true,
    telemetry: false,
    ...(process.env.REFUSE ? { earthRefuse: process.env.REFUSE.split(",") } : {}),
  });
let app = await boot();
let k = 0;
for (const name of names) {
  const t0 = performance.now();
  k++;
  try {
    const [b64] = await app.js<string[]>(`__bh.captureScenes([${JSON.stringify(name)}], 20000, [1280, 720])`);
    await Bun.write(`${OUT}/${sceneSlug(name)}.webp`, Buffer.from(b64!, "base64"));
    console.log(`  ${k}/${names.length} ${name}: ${Math.round((performance.now() - t0) / 1000)} s`);
  } catch (e) {
    console.log(`  ${k}/${names.length} ${name}: FAILED ${String(e).slice(0, 200)}`);
    app.close();
    app = await boot();
  }
}
app.close();
stopServer();
process.exit(0);
