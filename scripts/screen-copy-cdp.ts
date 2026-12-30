#!/usr/bin/env bun
/**
 * The cockpit's displays' copy measured in a Chrome that runs elsewhere (kerr-cloud, through an SSH tunnel): the same page code and the
 * same figures as tests/e2e/probes/screen-copy.e2e.test.ts (docs/ETUDE-COPIE-ECRANS-COCKPIT.md).
 *
 *   bun scripts/screen-copy-cdp.ts [--port 19222] [--url https://samlepirate.org/] [--crafts ranger,f35,a320,h145,ec130,shuttle] [--out <dir>]
 *     [--rounds 3] [--gpu nvidia] [--arms asis,wait,…] [--trace f35,a320] [--load-s 75] [--stop-s 900] [--expect frame|direct|none] [--rehearse] | --page-code <file>
 *
 * That Chrome is one of its own, on a profile of its own, never a player's: this opens a tab, takes it to the game, changes its settings,
 * then closes the tab — nothing else is touched. Writes in <dir>: cost.json, an image a craft before its figures, and after them.
 * --gpu: the card's vendor expected, checked before and after each measure (kerr-cloud, 30 Dec 2026: a card lost three times, and Chrome
 * draws on the processor without a word): another one, or the device lost, stops everything at once. The game starts on the ground
 * (game:interstellar, the Ranger on its pad: measured there): that card was lost near a planet seen from orbit.
 * --trace: the crafts whose copy Chrome's own trace is read on (« ReadbackImagePixels »: does it read the canvas back, for how long?).
 * --expect: the way the page's own code copies (ship.screenCopy; none: a build without the choice): another one stops it before any figure.
 * --stop-s: no craft begun after it (a machine billed by the minute). --rehearse: the whole chain here first, its server and its Chrome.
 */
import { existsSync, mkdirSync } from "node:fs";
import {
  type Arm,
  ARMS,
  doubts,
  figures,
  line,
  type Options,
  type Row,
  screenCopySameJs,
  screenCopyText,
} from "../tests/e2e/lib/screen-copy";
import { CardError, RemoteChrome, rehearsal, say, seconds } from "./lib/remote-chrome";

const arg = (k: string, d: string) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? (process.argv[i + 1] ?? d) : d;
};
// (away from the repository — one file built by `bun build` —, the page's code beside it: written here first by --page-code <file>)
const KEPT = `${import.meta.dir}/page-code.json`;
const pageCode = existsSync(KEPT)
  ? ((await Bun.file(KEPT).json()) as { copy: string; same: string })
  : { copy: await screenCopyText(), same: await screenCopySameJs() };
if (arg("page-code", "")) {
  await Bun.write(arg("page-code", ""), JSON.stringify(pageCode));
  process.exit(0);
}
const screenCopyJs = (o: Options) => `(${pageCode.copy})(${JSON.stringify(o)})`;
const here = process.argv.includes("--rehearse") ? await rehearsal("screen-copy-cdp") : null;
const CRAFTS = arg("crafts", "f35,a320").split(",");
const OUT = arg("out", "remote-results/screen-copy/cdp");
const ROUNDS = Number(arg("rounds", "3"));
const WAYS = arg("arms", ARMS.join(",")).split(",") as Arm[];
const TRACE = arg("trace", CRAFTS.at(-1)!).split(",");
const LOAD_MS = 1000 * Number(arg("load-s", "75"));
const STOP_S = Number(arg("stop-s", "900"));
const WAIT_MS = 12;

/** each craft's displays drawn at least once (another's, or none, would be measured else) */
const DRAWN: Record<string, string> = { a320: "a320Du", h145: "heliDu", ec130: "heliDu", shuttle: "shuttleDu" };

mkdirSync(OUT, { recursive: true });
const out: Record<string, unknown> = {};
const write = () => Bun.write(`${OUT}/cost.json`, JSON.stringify(out, null, 1));
let c: RemoteChrome | null = null;
let code = 0;
try {
  c = await RemoteChrome.open(here?.port ?? arg("port", "19222"), OUT, arg("gpu", ""));
  out.cards = c.cards;
  await c.game(here?.url ?? arg("url", "https://samlepirate.org/"), "game:interstellar", "__bh.camera.piloting");
  out.machine = await c.machine();
  const copy = (out.machine as { copy?: string }).copy ?? "none";
  if (arg("expect", copy) !== copy) throw new Error(`the page copies « ${copy} », « ${arg("expect", "")} » expected: not the build meant`);
  out.loads = await c.loads();
  out.at = new Date().toISOString();
  say(`in play: ${JSON.stringify(out.machine)}`);
  say(`loaded: ${JSON.stringify(out.loads)}`);
  await c.card("the game started");
  const traces: Record<string, unknown> = (out.traces = {});
  for (const craft of CRAFTS) {
    if (seconds() > STOP_S) {
      say(`${craft}: not begun, ${STOP_S} s gone`);
      out[craft] = { skipped: `not begun, ${STOP_S} s gone` };
      continue;
    }
    if (craft !== "ranger") {
      await c.js(`(__bh.settings.vessel = ${JSON.stringify(craft)}, 1)`);
      await c.until(`${craft} flown`, `__bh.fleet.active === ${JSON.stringify(craft)}`, 60_000);
      await c.js(`(__bh.game.setDate("2026-06-21T17:30:00Z"), __bh.game.lineUp("Edwards", 600), 1)`);
    }
    await c.js(`(__bh.settings.shipMount = "cockpit", __bh.refresh(), __bh.camera.viewReset?.(), 1)`);
    await Bun.sleep(2000);
    const du = DRAWN[craft];
    const loaded = await c.until(
      `${craft}: the place loaded`,
      `(() => { const r = __bh.renderer, t = r.earthTiles, s = r.earthScenery?.stats?.(), D = ${du ? `r.${du}` : "null"}; return ${du ? "D && Object.keys(D.cost).length >= 2 &&" : ""} r.tracerSettled && !r.compilesPending && !(r.compilingNow ?? []).length && !t.pending && !t.orthoPending && !(s && (s.status === "loading" || s.status === "refreshing")) && !r.hdLoadingName; })()`,
      LOAD_MS,
    );
    await c.shot(craft);
    await c.card(`${craft}, before`);
    say(`${craft}: measuring`);
    const rows = await c.js<Row[]>(screenCopyJs({ arms: WAYS, rounds: ROUNDS, windowMs: 2300, settleMs: 500, waitMs: WAIT_MS }), 180_000);
    out[craft] = { loaded, figures: figures(rows), doubts: doubts(rows, WAIT_MS), rows };
    await write();
    for (const f of figures(rows)) say(`${craft} ${line(f)}`);
    say(`${craft} doubts: ${doubts(rows, WAIT_MS).join(" · ") || "none"}`);
    await c.card(`${craft}, after`);
    // (the displays given back as they were: seen on the image)
    await Bun.sleep(1200);
    await c.shot(`${craft}-after`);
    if (!TRACE.includes(craft)) continue;
    // (the trace: two seconds a way; its witness, one reading asked for in so many words)
    const way = async (arm: Arm) => c!.js(screenCopyJs({ arms: [arm], rounds: 1, windowMs: 2000, settleMs: 300, waitMs: WAIT_MS }), 60_000);
    const t: Record<string, unknown> = (traces[craft] = {});
    t.witness = await c.readbacks(() =>
      c!.js(
        `(() => { const g = new OffscreenCanvas(64, 64).getContext("2d"); g.fillRect(0, 0, 9, 9); return g.getImageData(0, 0, 64, 64).data[3]; })()`,
      ),
    );
    for (const arm of ["skip", "plain", "linux"] as Arm[]) t[arm] = await c.readbacks(() => way(arm));
    await write();
    for (const [k, v] of Object.entries(t)) say(`trace ${craft} ${k}: ${JSON.stringify(v)}`);
  }
  await c.card("the measures done");
  out.video = await c.js(pageCode.same, 60_000);
  await write();
  say(`VideoFrame against the game's own copy: ${JSON.stringify(out.video)}`);
} catch (e) {
  out.stopped = (e as Error).message;
  say(`STOPPED: ${(e as Error).message}`);
  // (3: the card lost or another one, or a page that no longer answers — nothing more on this Chrome)
  code = e instanceof CardError || c?.crashed || (e as Error).message.includes("no answer") ? 3 : 1;
} finally {
  await write();
  await c?.close();
  await here?.stop();
}
say(`done: ${OUT}/cost.json`);
process.exit(code);
