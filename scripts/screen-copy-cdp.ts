#!/usr/bin/env bun
/**
 * The cockpit's displays' copy measured in a Chrome that runs elsewhere (kerr-cloud, through an SSH tunnel), on the game's site: the same
 * page code and the same figures as tests/e2e/probes/screen-copy.e2e.test.ts (docs/ETUDE-COPIE-ECRANS-COCKPIT.md).
 *
 *   bun scripts/screen-copy-cdp.ts [--port 19222] [--url https://samlepirate.org/] [--crafts f35,a320] [--out <dir>] [--rounds 3] [--gpu nvidia] [--arms asis,wait,…]
 *
 * That Chrome is one of its own, on a profile of its own, never a player's: this opens a tab, takes it to the game, changes its settings,
 * then closes the tab — nothing else is touched. Writes in <dir>: cost.json, an image a craft before its figures, and after them.
 * --gpu: the card's vendor expected, checked before and after each measure (kerr-cloud, 30 Dec 2026: a card lost three times, and Chrome
 * draws on the processor without a word): another one, or the device lost, stops everything at once. The game starts on the ground
 * (game:interstellar): that card was lost near a planet seen from orbit.
 * Last, a trace of Chrome's own: does it read the canvas back at each copy (« ReadbackImagePixels »), and for how long?
 */
import { mkdirSync } from "node:fs";
import { type Arm, ARMS, doubts, figures, line, type Row, screenCopyJs, screenCopySameJs } from "../tests/e2e/lib/screen-copy";

const arg = (k: string, d: string) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? (process.argv[i + 1] ?? d) : d;
};
const PORT = arg("port", "19222");
const SITE = arg("url", "https://samlepirate.org/");
const CRAFTS = arg("crafts", "f35,a320").split(",");
const OUT = arg("out", "remote-results/screen-copy/cdp");
const ROUNDS = Number(arg("rounds", "3"));
const GPU = arg("gpu", "");
const WAYS = arg("arms", ARMS.join(",")).split(",") as Arm[];
const WAIT_MS = 12;
const T0 = Date.now();
const say = (s: string) => console.log(`${((Date.now() - T0) / 1000).toFixed(0).padStart(4)} s  ${s}`);

const base = `http://127.0.0.1:${PORT}`;
const tab = (await (await fetch(`${base}/json/new?about:blank`, { method: "PUT" })).json()) as { id: string; webSocketDebuggerUrl: string };
const ws = new WebSocket(tab.webSocketDebuggerUrl);
await new Promise((ok, no) => ((ws.onopen = ok), (ws.onerror = no)));
let id = 0;
type Answer = { result?: Record<string, unknown>; error?: { message: string } };
type Traced = { name: string; ph: string; dur?: number };
let traced: Traced[] = [];
let tracingDone: (() => void) | null = null;
const waiting = new Map<number, (m: Answer) => void>();
ws.onmessage = (e) => {
  const m = JSON.parse(String(e.data)) as Answer & { id?: number; method?: string; params?: { value?: Traced[] } };
  if (m.id !== undefined) waiting.get(m.id)?.(m);
  else if (m.method === "Tracing.dataCollected") traced.push(...(m.params?.value ?? []));
  else if (m.method === "Tracing.tracingComplete") tracingDone?.();
};
const send = (method: string, params: object = {}) =>
  new Promise<Record<string, unknown>>((ok, no) => {
    const n = ++id;
    waiting.set(n, (m) => (waiting.delete(n), m.error ? no(new Error(`${method}: ${m.error.message}`)) : ok(m.result ?? {})));
    ws.send(JSON.stringify({ id: n, method, params }));
  });
async function js<T>(expression: string): Promise<T> {
  const r = (await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true })) as {
    result?: { value?: T };
    exceptionDetails?: { text: string; exception?: { description?: string } };
  };
  if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception?.description ?? r.exceptionDetails.text).slice(0, 400));
  return r.result?.value as T;
}
/** Waits for a condition; what it lacked is said, and the caller goes on or not. */
async function until(what: string, cond: string, ms: number): Promise<boolean> {
  for (const t = Date.now(); Date.now() - t < ms; await Bun.sleep(500))
    if (await js<boolean>(`!!(${cond})`).catch(() => false)) return true;
  say(`NOT MET in ${ms / 1000} s: ${what}`);
  return false;
}
const shot = async (name: string) => {
  const r = (await send("Page.captureScreenshot", { format: "jpeg", quality: 85 })) as { data: string };
  await Bun.write(`${OUT}/${name}.jpg`, Buffer.from(r.data, "base64"));
  say(`image: ${OUT}/${name}.jpg`);
};

/** The card the page draws with: throws when it is not the one expected, or lost. */
async function card(when: string): Promise<void> {
  const c = await js<{
    page: string;
    now: string;
    lost: unknown;
  }>(`(async () => { const i = (a) => a ? [a.vendor, a.architecture, a.description].filter(Boolean).join(" ") : "none";
    const a = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" }); return { page: i(__bh.renderer.adapter), now: i(a?.info), lost: __bh.renderer.lost ?? null }; })()`);
  say(`card, ${when}: ${JSON.stringify(c)}`);
  cards.push({ when, ...c });
  if (c.lost || (GPU && (!c.page.toLowerCase().includes(GPU) || !c.now.toLowerCase().includes(GPU))))
    throw new Error(`the card is not the one expected (${when}): ${JSON.stringify(c)} — stopped, no figure after this is worth anything`);
}
/** What Chrome itself says it read back while `run` went on: how many times, how long in all [ms]. */
async function readbacks(run: () => Promise<unknown>): Promise<{ n: number; ms: number; median: number; events: number }> {
  traced = [];
  await send("Tracing.start", { transferMode: "ReportEvents", traceConfig: { includedCategories: ["gpu"] } });
  await run();
  const end = new Promise<void>((q) => (tracingDone = q));
  await send("Tracing.end");
  await end;
  const d = traced.filter((e) => e.name === "RasterImplementation::ReadbackImagePixels" && e.ph === "X").map((e) => (e.dur ?? 0) / 1000);
  const all = { n: d.length, ms: d.reduce((a, b) => a + b, 0), median: d.sort((a, b) => a - b)[d.length >> 1] ?? 0, events: traced.length };
  traced = [];
  return all;
}

const cards: unknown[] = [];
const out: Record<string, unknown> = { cards };
const write = () => Bun.write(`${OUT}/cost.json`, JSON.stringify(out, null, 1));
mkdirSync(OUT, { recursive: true });
try {
  await send("Page.enable");
  await send("Page.bringToFront");
  await send("Page.addScriptToEvaluateOnNewDocument", {
    source: `try { for (const [k, v] of [["kerr.hint-seen", "1"], ["kerr.lowrate-refused", "1"], ["kerr.lang", "en"], ["kerr.intro.seen", "1"]]) localStorage.setItem(k, v); } catch {}`,
  });
  await send("Page.navigate", { url: `${SITE}?e2e=1#scene=game:interstellar` });
  if (
    !(await until(
      "the game's start",
      `typeof __bh !== "undefined" && __bh.renderer.firstFrameDoneAt > 0 && !document.querySelector("#loading:not(.done)") && __bh.camera.piloting`,
      240_000,
    ))
  ) {
    await shot("start-failed");
    throw new Error("the game did not start");
  }
  await js(
    `(Object.assign(__bh.settings, { autosave: false, dynamicResolution: false, fpsCap: "off", weather: "clear", traffic: false, showFps: true }), 1)`,
  );
  out.machine = await js(
    `(async () => ({ ua: navigator.userAgent, gpu: __bh.renderer.adapter?.description || __bh.renderer.adapter?.vendor, atlas: __bh.renderer.ship.duAtlas, ratio: devicePixelRatio, size: [innerWidth, innerHeight], isolated: crossOriginIsolated, version: await fetch("/version.json").then((r) => r.json()).catch(() => null) }))()`,
  );
  out.at = new Date().toISOString();
  await card("the game started");
  say(`in play: ${JSON.stringify(out.machine)}`);
  for (const craft of CRAFTS) {
    await js(`(__bh.settings.vessel = ${JSON.stringify(craft)}, 1)`);
    await until(`${craft} flown`, `__bh.fleet.active === ${JSON.stringify(craft)}`, 60_000);
    await js(`(__bh.game.setDate("2026-06-21T17:30:00Z"), __bh.game.lineUp("Edwards", 600), 1)`);
    await js(`(__bh.settings.shipMount = "cockpit", __bh.refresh(), __bh.camera.viewReset?.(), 1)`);
    await Bun.sleep(2000);
    const loaded = await until(
      `${craft}: the place loaded`,
      `(() => { const r = __bh.renderer, t = r.earthTiles, s = r.earthScenery?.stats?.(), D = __bh.fleet.active === "a320" ? r.a320Du : 1; return D && (D === 1 || Object.keys(D.cost).length >= 4) && r.tracerSettled && !r.compilesPending && !(r.compilingNow ?? []).length && !t.pending && !t.orthoPending && !(s && (s.status === "loading" || s.status === "refreshing")) && !r.hdLoadingName; })()`,
      180_000,
    );
    await shot(craft);
    await card(`${craft}, before`);
    say(`${craft}: measuring`);
    const rows = await js<Row[]>(await screenCopyJs({ arms: WAYS, rounds: ROUNDS, windowMs: 2300, settleMs: 500, waitMs: WAIT_MS }));
    out[craft] = { loaded, figures: figures(rows), doubts: doubts(rows, WAIT_MS), rows };
    await write();
    for (const f of figures(rows)) say(`${craft} ${line(f)}`);
    say(`${craft} doubts: ${doubts(rows, WAIT_MS).join(" · ") || "none"}`);
    await card(`${craft}, after`);
    // (the displays given back as they were: seen on the image)
    await Bun.sleep(1200);
    await shot(`${craft}-after`);
  }
  // (the trace: two seconds a way on the last craft; its witness, one reading asked for in so many words)
  const way = async (arm: Arm) => js(await screenCopyJs({ arms: [arm], rounds: 1, windowMs: 2000, settleMs: 300, waitMs: WAIT_MS }));
  const trace = {
    craft: CRAFTS.at(-1),
    witness: await readbacks(() =>
      js(
        `(() => { const g = new OffscreenCanvas(64, 64).getContext("2d"); g.fillRect(0, 0, 9, 9); return g.getImageData(0, 0, 64, 64).data[3]; })()`,
      ),
    ),
    skip: await readbacks(() => way("skip")),
    asis: await readbacks(() => way("asis")),
    video: await readbacks(() => way("video")),
    pack: await readbacks(() => way("pack")),
    soft: await readbacks(() => way("soft")),
  };
  out.trace = trace;
  await write();
  for (const [k, v] of Object.entries(trace)) say(`trace ${k}: ${JSON.stringify(v)}`);
  await card("the traces done");
  out.video = await js(await screenCopySameJs());
  await write();
  say(`VideoFrame against the game's own copy: ${JSON.stringify(out.video)}`);
} finally {
  await write();
  ws.close();
  await fetch(`${base}/json/close/${tab.id}`).catch(() => {});
}
say(`done: ${OUT}/cost.json`);
