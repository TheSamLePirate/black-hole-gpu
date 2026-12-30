#!/usr/bin/env bun
/**
 * The whole Kerr Bench in a Chrome driven from here (kerr-cloud, docs/PROBLEMES-A-REGLER.md « Carte graphique perdue sous Linux »): the
 * bench's own page clicked as a player clicks it, its places followed one by one, the card looked at all along.
 *
 *   bun scripts/bench-cdp.ts [--port 9222] [--url http://localhost:3078/] [--gpu nvidia] [--depth quick|standard|complete] [--envs orbit,…]
 *       [--fix] [--if-kept <folder>] [--out folder] [--rehearse]
 *
 * --fix: the octaves' loops stopped by a whole number (scripts/lib/loop-guard.js); --if-kept: only where that run kept the card. Every line
 * is written as it is read (bench.jsonl), the report as the game builds it (report.json). Leaves with 0 the bench ended, 3 the card lost.
 */
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { guardPage } from "./lib/guard-page";
import { rehearsal, RemoteChrome, say } from "./lib/remote-chrome";

const arg = (k: string, d: string) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? (process.argv[i + 1] ?? d) : d;
};
const has = (k: string) => process.argv.includes(`--${k}`);
const OUT = arg("out", "remote-results/bench-cdp");
const IF_KEPT = arg("if-kept", "");
if (IF_KEPT && !(existsSync(`${IF_KEPT}/orbit.jsonl`) && (await Bun.file(`${IF_KEPT}/orbit.jsonl`).text()).includes("the card kept"))) {
  say(`the card not kept by ${IF_KEPT}: not run`);
  process.exit(0);
}
mkdirSync(OUT, { recursive: true });
writeFileSync(`${OUT}/bench.jsonl`, "");
const note = (x: object) => appendFileSync(`${OUT}/bench.jsonl`, `${JSON.stringify({ utc: new Date().toISOString(), ...x })}\n`);

const here = has("rehearse") ? await rehearsal("bench-cdp") : null;
let c: RemoteChrome | null = null;
let end = "the bench ended, the card kept";
let lost = false;
try {
  c = await RemoteChrome.open(here?.port ?? arg("port", "19222"), OUT, arg("gpu", ""));
  await c.send("Page.addScriptToEvaluateOnNewDocument", { source: await guardPage(arg, has) });
  await c.send("Page.navigate", { url: `${here?.url ?? arg("url", "https://samlepirate.org/")}?e2e=1#bench` });
  if (!(await c.until("the bench's page", `!!document.querySelector("[data-testid=kb-intro]")`, 240_000))) throw new Error("no bench page");
  await c.js(`(__bh.settings.autosave = false, 1)`);
  await c.card("the bench's page");
  if (arg("envs", "")) await c.js(`(__bh.bench.limit(${JSON.stringify({ envs: arg("envs", "").split(",") })}), 1)`);
  const click = (id: string) => c!.js(`(document.querySelector("[data-testid=${id}]").click(), 1)`, 5000);
  note({
    what: "the site's shaders",
    asBefore: await c.js("__loops.fractional", 5000).catch(String),
    fixed: await c.js("__loops.fixed", 5000).catch(String),
  });
  await click(`kb-depth-${arg("depth", "standard")}`);
  await click("kb-go");
  const said = new Map<string, string>();
  for (let silent = 0; ; await Bun.sleep(1000)) {
    const st = await c
      .js<{ done: boolean; lost: unknown; rows: [string, string][]; body: boolean }>(
        `({ done: !!document.querySelector("[data-testid=kb-results]") || !__bh.bench.running, lost: __bh.renderer.lost ?? null, body: document.body.classList.contains("gpu-lost"),
          rows: [...document.querySelectorAll("[data-testid^=kb-env-]")].filter((r) => r.dataset.state).map((r) => [r.dataset.testid.slice(7), r.dataset.state]) })`,
        5000,
      )
      .catch(() => null);
    if (!st) {
      // (a page that compiles may answer late: three times in a row, it no longer answers)
      if (++silent >= 3 || c.crashed) throw new Error(`the page no longer answers (${c.crashed ?? "silent"})`);
      continue;
    }
    silent = 0;
    for (const [id, s] of st.rows)
      if (said.get(id) !== s) {
        said.set(id, s);
        note({ place: id, state: s });
        if (s !== "pending") say(`${id}: ${s}`);
      }
    if (st.lost || st.body) throw new Error(`the card lost: ${JSON.stringify(st.lost)}`);
    if (st.done) break;
  }
  await c.card("the bench ended");
  const report = await c.js("__bh.bench.last()", 15_000);
  if (!report) throw new Error("no report: the bench ended without one");
  await Bun.write(`${OUT}/report.json`, JSON.stringify(report, null, 1));
  note({ what: "fixed", fixed: await c.js("__loops.fixed", 5000).catch(String) });
  await c.shot("results");
} catch (e) {
  end = (e as Error).message;
  lost = true;
} finally {
  note({ what: "end", end, crashed: c?.crashed ?? null, cards: c?.cards });
  await c?.close();
  await here?.stop();
}
say(`end: ${end}`);
process.exit(lost ? 3 : 0);
