#!/usr/bin/env bun
/**
 * The witness of the switches of scripts/orbit-hunt.ts: each of them does cut something in the view the cards were lost on. The world held
 * still, the ground is drawn grey wherever a cut piece was met on the way to its colour (loop-guard.js, SHOW_CUTS): one piece cut at a time,
 * how much of the picture changed; and between two, nothing cut, the picture back as it was. A piece that changes nothing is dead there: the
 * search would take it for innocent.
 * (31 Dec 2026: the first version read an empty canvas, then compared pictures 250 km apart — 23 switches taken for proven that were not.)
 *   bun scripts/orbit-switches.ts [--out remote-results/orbit-switches] [--wait-ms 700]
 */
import { mkdirSync } from "node:fs";
import { type Pixels, readPng } from "../tests/e2e/lib/png";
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
  await c.send("Page.addScriptToEvaluateOnNewDocument", { source: await guardPage(arg, (k) => k === "switches" || k === "show-cuts") });
  await c.game(here.url, "Earth: the Himalaya from orbit · aboard", "true");
  await c.until(
    "the tracer",
    `[...__loops.seen].some(([k, v]) => /^trace main/.test(k) && v.run > 0) && !__bh.renderer.compilesPending`,
    120_000,
  );
  await c.js(
    `(__bh.camera.viewReset(), __bh.freeze(true), document.body.classList.add("hide-ui"), setInterval(() => __bh.touch(), 16), 1)`,
  );
  console.log("refused:", JSON.stringify(await c.js("__loops.failed")));
  const look = async (cut: string[], name = ""): Promise<Pixels> => {
    // (a still view gathers its images: the last cut's thrown away, or the grey stays)
    await c.js(`(__loops.setCut(${JSON.stringify(cut)}), __bh.renderer.resetTemporal(), __bh.touch(), 1)`);
    await Bun.sleep(150);
    await c.js("(__bh.renderer.resetTemporal(), __bh.touch(), 1)");
    await Bun.sleep(Number(arg("wait-ms", "700")));
    const r = (await c.send("Page.captureScreenshot", { format: "png" }, 15_000)) as { data: string };
    const bytes = new Uint8Array(Buffer.from(r.data, "base64"));
    if (name) await Bun.write(`${OUT}/${name}.png`, bytes);
    return readPng(bytes);
  };
  /** the share of the picture's points that differ by over 24 levels */
  const changed = (a: Pixels, b: Pixels) => {
    let n = 0,
      of = 0;
    for (let i = 0; i < a.data.length; i += a.channels * 7) {
      of++;
      if (Math.abs(a.data[i]! - b.data[i]!) + Math.abs(a.data[i + 2]! - b.data[i + 2]!) > 48) n++;
    }
    return n / of;
  };
  await Bun.sleep(3000);
  const intact = await look([], "00-intact");
  const dead: string[] = [];
  for (const [i, p] of [...PIECES, GROUND].entries()) {
    const cut = changed(intact, await look([p], `${String(i + 1).padStart(2, "0")}-${p}`));
    const back = changed(intact, await look([]));
    const alive = cut > 0.05 && cut > 5 * back;
    if (!alive) dead.push(p);
    console.log(
      `${p.padEnd(18)} cut ${(100 * cut).toFixed(1).padStart(5)} %  back ${(100 * back).toFixed(1).padStart(5)} %  ${alive ? "alive" : "DEAD"}`,
    );
  }
  console.log(dead.length ? `DEAD: ${dead.join(", ")}` : "all alive");
  bad = dead.length ? 1 : 0;
} catch (e) {
  bad = 1;
  console.log((e as Error).message);
} finally {
  await c.close();
  await here.stop();
}
process.exit(bad);
