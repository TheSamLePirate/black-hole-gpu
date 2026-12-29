// The pictures behind the title's pages (docs/PLAN-AVANT-JEU-AAA.md): every scene of the gallery as the game draws it, 1920 × 1080,
// converged, the interface hidden → remote-results/stills/<slug>.png; then `python3 scripts/build-title-stills.py` makes
// assets/stage/<slug>.webp and src/ui/title/stage-art.ts. (The gallery's small pictures, 640 × 360: scripts/scene-thumbs.ts.)
//
//   bun scripts/title-stills.ts [part/of | name,name…]     e.g. 1/2 — the first half; "Moon: Earthrise,Saturn: backlit"
//   bun scripts/remote.ts run --headless --detach -- bun scripts/title-stills.ts
// FRESH=1: those already there made again.
import { existsSync, mkdirSync } from "node:fs";
import { presets } from "../src/settings";
import { App, stopServer } from "../tests/e2e/lib/app";
import { sceneSlug } from "./scene-slug";

const OUT = "remote-results/stills";
mkdirSync(OUT, { recursive: true });
const arg = process.argv.slice(2).join(" ");
const all = Object.keys(presets);
const part = /^(\d+)\/(\d+)$/.exec(arg);
const names = (
  part ? all.filter((_, i) => i % Number(part[2]) === Number(part[1]) - 1) : arg ? arg.split(",").map((x) => x.trim()) : all
).filter((n) => {
  if (!presets[n]) console.log(`  no such scene: ${n}`);
  return presets[n] && (process.env.FRESH || !existsSync(`${OUT}/${sceneSlug(n)}.png`));
});

const HIDE = `(() => { __bh.settings.showFps = false; __bh.settings.keyHints = false; __bh.settings.subtitles = false;
  document.body.classList.add("hide-ui", "benching");
  document.querySelectorAll("canvas.fl-hud, #overlay, .sp-toasts, .fps-meter, .ph-bar, .compile-meter, .scenery-credit, .msn-hud, .asset-pill").forEach((e) => (e.style.visibility = "hidden"));
  return 1; })()`;
/** the tiles, the scenery, the kernels in, calm 3 s — at most ms */
const READY = (ms: number) => `(async () => { const r = __bh.renderer, frame = () => new Promise((q) => requestAnimationFrame(q));
  const t0 = performance.now(); let calm = 0;
  while (performance.now() - t0 < ${ms}) { const sc = r.earthScenery?.stats?.();
    const ok = r.earthTiles.pending === 0 && r.compilingNow.length === 0 && !!r.variantReady && !(sc && (sc.pending || sc.status === "loading"));
    calm = ok ? calm || performance.now() : 0; if (calm && performance.now() - calm > 3000) break; __bh.touch(); await frame(); }
  return Math.round((performance.now() - t0) / 1000); })()`;

const boot = () => App.boot({ width: 1920, height: 1080, lang: "fr", hash: "scene=game:artemis", tiles: true, telemetry: false });
let app = await boot();
const setUp = () =>
  app.js(`(() => { Object.assign(__bh.settings, { traffic: false, autosave: false, dynamicResolution: false, earthScenery: "high",
    detailReach: "veryFar", earthSceneryShadows: true }); __bh.game.quality("realtime"); return 1; })()`);
await setUp();
let k = 0;
for (const name of names) {
  const t0 = performance.now();
  k++;
  try {
    await app.js(`(() => { if (__bh.mode.get() === "photo") __bh.mode.set("ship"); document.body.classList.remove("hide-ui", "benching");
      __bh.freeze(false); __bh.settings.animate = true; __bh.preset(${JSON.stringify(name)}); return 1; })()`);
    await Bun.sleep(3000);
    const waited = await app.js<number>(READY(120_000));
    await app.js(`(() => { __bh.freeze(true); __bh.mode.set("photo"); return 1; })()`);
    await app.js(HIDE);
    await app.js(READY(45_000));
    const phase = await app.js<string>(`(async () => { const r = __bh.renderer, frame = () => new Promise((q) => requestAnimationFrame(q));
      const t0 = performance.now(); while (performance.now() - t0 < 60000 && r.lastPhase !== "converged") await frame();
      for (let i = 0; i < 20; i++) await frame(); return r.lastPhase; })()`);
    await app.js(HIDE);
    await app.snap(`${OUT}/${sceneSlug(name)}.png`);
    console.log(`  ${k}/${names.length} ${name}: ${Math.round((performance.now() - t0) / 1000)} s (ready in ${waited} s, ${phase})`);
  } catch (e) {
    console.log(`  ${k}/${names.length} ${name}: FAILED ${String(e).slice(0, 200)}`);
    // (a page lost: a fresh one for the rest)
    app.close();
    app = await boot();
    await setUp();
  }
}
app.close();
stopServer();
process.exit(0);
