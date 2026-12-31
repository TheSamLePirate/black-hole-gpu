#!/usr/bin/env bun
/**
 * The switches of scripts/orbit-hunt.ts looked at, in one page of a Chrome of this machine: the ground with nothing cut, each piece cut in
 * turn, all of them, the whole ground — a picture each, and how far it is from the intact one (nothing: the switch is dead, or the piece
 * is not seen from there; a black ground: the piece's word for nothing is wrong).
 *   bun scripts/orbit-switches.ts [--out remote-results/orbit-switches] [--wait-ms 900]
 */
import { mkdirSync } from "node:fs";
import { guardPage } from "./lib/guard-page";
import { GROUND, PIECES } from "./lib/orbit-search";
import { rehearsal, RemoteChrome } from "./lib/remote-chrome";

const arg = (k: string, d: string) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? (process.argv[i + 1] ?? d) : d;
};
const OUT = arg("out", "remote-results/orbit-switches");
mkdirSync(OUT, { recursive: true });
const here = await rehearsal("orbit-switches");
const c = await RemoteChrome.open(here.port, OUT, "apple");
let bad = 0;
try {
  await c.send("Page.addScriptToEvaluateOnNewDocument", { source: await guardPage(arg, (k) => k === "switches") });
  await c.game(here.url, "Earth: the Himalaya from orbit · aboard", "true");
  await c.until(
    "the tracer",
    `[...__loops.seen].some(([k, v]) => /^trace main/.test(k) && v.run > 0) && !__bh.renderer.compilesPending`,
    120_000,
  );
  // (the clock held: what changes is the cut's; the interface off the picture)
  await c.js(`(__bh.settings.paused = true, setInterval(() => (__bh.camera.viewReset(), __bh.refresh()), 100), 1)`);
  console.log("refused:", JSON.stringify(await c.js("__loops.failed")));
  // the canvas in small, its colours: read in the page
  const LOOK = `(async () => { const v = document.querySelector("canvas"), s = new OffscreenCanvas(96, 54), x = s.getContext("2d"); await new Promise((r) => requestAnimationFrame(r)); x.drawImage(v, 0, 0, 96, 54); return [...x.getImageData(0, 0, 96, 54).data]; })()`;
  const look = async (cut: string[], name: string) => {
    await c.js(`__loops.setCut(${JSON.stringify(cut)})`);
    await Bun.sleep(Number(arg("wait-ms", "900")));
    await c.shot(name);
    return c.js<number[]>(LOOK);
  };
  await Bun.sleep(3000);
  const intact = await look([], "00-intact");
  const again = await look([], "00-intact-again");
  const far = (a: number[], b: number[]) => Math.sqrt(a.reduce((n, v, i) => n + (v - b[i]!) ** 2, 0) / a.length);
  const light = (a: number[]) => a.reduce((n, v, i) => n + (i % 4 === 3 ? 0 : v), 0) / (0.75 * a.length);
  console.log(`intact: light ${light(intact).toFixed(1)}; again: off by ${far(intact, again).toFixed(2)}`);
  for (const [i, p] of [...PIECES, "every-piece", GROUND].entries()) {
    const a = await look(p === "every-piece" ? [...PIECES] : [p], `${String(i + 1).padStart(2, "0")}-${p}`);
    console.log(`${p.padEnd(18)} off by ${far(intact, a).toFixed(2).padStart(6)}  light ${light(a).toFixed(1)}`);
  }
} catch (e) {
  bad = 1;
  console.log((e as Error).message);
} finally {
  await c.close();
  await here.stop();
}
process.exit(bad);
