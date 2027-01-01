#!/usr/bin/env bun
/**
 * Where a card is lost, second by second: the scene « Earth: the Himalaya from orbit » in a Chrome that runs elsewhere (kerr-cloud, 30 Dec
 * 2026: lost after 7 to 11 s of the Kerr Bench's `orbit`, the driver blocked — docs/PROBLEMES-A-REGLER.md).
 *
 *   bun scripts/orbit-cdp.ts [--port 19222] [--url …] [--gpu nvidia] [--out <dir>] [--step-s 20] [--steps still,8,3,auto,bench] [--rehearse]
 *
 * The view the bench plays on cold shaders, straight down (viewReset), whichever this build gives. Then, each `step-s` long:
 *   still       nothing turns, the grain the game's own
 *   8, 3        turned 0.25° an image as the bench turns it, the grain held (one ray for so many pixels; a turn draws one step finer)
 *   auto        turned, the grain the game's own
 *               (each of these from the same attitude; the view's own kept in orbit.jsonl)
 *   bench       the Kerr Bench's own `orbit` (it places the scene again, waits, turns): what the card was lost on
 *   cut:<words> still, the compute passes whose name holds these words not sent: the card kept, one of them held it
 * --guard: a counter in every loop of the tracer's kernel (--only: another module's label) (scripts/lib/loop-guard.js, --limit 2000000 turns a thread): one that never ends is left
 * and told by its line; --own-view: the scene's own look kept (the range, what a player sees since 30 Dec 2026), not straight down; --fix: the octaves' loops of the site stopped by a whole number, as trace.wgsl's are now; --numbers f,g (with --guard): the first of the numbers these functions are given that is not one (turns 1) or is
 * infinite (turns 2) told the same way, --witness giving one of each; --stub f,g: these functions giving back nothing; --no-barriers: its threads no longer waiting for each other;
 * --unless <an earlier run's folder>: not run if it named a loop; --if-kept <folder>: only if it kept the card (scripts/cloud-gpu/orbite-plan.txt). It waits for the tracer to draw (--compile-s 240), else leaves with 4 (--witness: one put there on purpose, to see it told). --rehearse --software: here, on Chrome's processor renderer (slow; --size 960,540).
 * The displays' copy is the plain one, as on the site when the card was lost. Every line is written as it is read (orbit.jsonl): the page
 * may answer no more. The first loss, or no answer for 5 s, ends it: nothing is started again.
 */
import { resolve } from "node:path";
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { guardPage } from "./lib/guard-page";
import { RemoteChrome, rehearsal, say } from "./lib/remote-chrome";

const arg = (k: string, d: string) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? (process.argv[i + 1] ?? d) : d;
};
const has = (k: string) => process.argv.includes(`--${k}`);
mkdirSync(arg("out", "remote-results/orbit-cdp"), { recursive: true });
const here = has("rehearse")
  ? await rehearsal("orbit-cdp", {
      software: has("software"),
      size: arg("size", "1920,1080"),
      log: `${resolve(arg("out", "remote-results/orbit-cdp"))}/chrome.txt`,
    })
  : null;

/** how long the page or the card may stay without a new image [s]: a software renderer takes seconds for one */
const SILENT_S = Number(arg("silent-s", has("software") ? "90" : "5"));
const OUT = arg("out", "remote-results/orbit-cdp");
const STEP_S = Number(arg("step-s", "20"));
const COMPILE_S = Number(arg("compile-s", "240"));
const STEPS = arg("steps", "still,8,3,auto,bench").split(",");
mkdirSync(OUT, { recursive: true });
const LOG = `${OUT}/orbit.jsonl`;
writeFileSync(LOG, "");
writeFileSync(`${OUT}/events.jsonl`, "");
const note = (x: object) => appendFileSync(LOG, `${JSON.stringify({ utc: new Date().toISOString(), ...x })}\n`);

type Read = {
  images: number;
  gpu: number[];
  block: number;
  lost: unknown;
  look: unknown;
  cam: number[];
  attitude: (number | null)[];
  pending: number;
  body: boolean;
  over: unknown;
};
const READ = `(() => { const r = __bh.renderer, f = r.frameTelemetry, C = __bh.camera, l = [C.settings?.shipLookYaw ?? __bh.settings.shipLookYaw, __bh.settings.shipLookPitch], a = C.attitudeNow?.() ?? {}; return { images: f.completedFrames, gpu: f.durationsMs.slice(-40), block: r.realtimeBlockNow, lost: r.lost ?? null, look: l, cam: [__bh.settings.yaw, __bh.settings.pitch, __bh.settings.roll], attitude: [a.pitch, a.bank].map((x) => x === undefined ? null : +((x * 180) / Math.PI).toFixed(1)), pending: r.compilesPending ?? 0, body: document.body.classList.contains("gpu-lost"), over: window.__benchOver ?? null }; })()`;

let c: RemoteChrome | null = null;
const KEPT = "all the steps played, the card kept";
let end = KEPT;
let lost = false;
let tried = true;
class NotTried extends Error {}
// (nothing to do once an earlier run has named a loop)
const UNLESS = arg("unless", "");
const kept = async (dir: string) => (existsSync(`${dir}/orbit.jsonl`) ? await Bun.file(`${dir}/orbit.jsonl`).text() : "");
if (UNLESS && (await kept(UNLESS)).includes("a loop that did not end")) {
  say(`a loop named already (${UNLESS}): not run`);
  process.exit(0);
}
// (a second try, a part of it: only where the first kept the card)
const IF_KEPT = arg("if-kept", "");
if (IF_KEPT && !(await kept(IF_KEPT)).includes(KEPT)) {
  say(`the card not kept by ${IF_KEPT}: not run`);
  process.exit(0);
}
try {
  c = await RemoteChrome.open(here?.port ?? arg("port", "19222"), OUT, arg("gpu", ""));
  await c.send("Page.addScriptToEvaluateOnNewDocument", { source: await guardPage(arg, has) });
  const url = here?.url ?? arg("url", "https://samlepirate.org/");
  note({ what: "opening", url });
  // (--scene "Earth: the Himalaya from orbit": a site of before 31 Dec 2026, where the plain scene had the Ranger)
  await c.game(url, arg("scene", "Earth: the Himalaya from orbit · aboard"), "true").catch(async (e: Error) => {
    throw new Error(
      `${e.message} — ${await c!.js("JSON.stringify([__loops.failed, document.querySelector('#error .sf-cause pre')?.textContent?.slice(0, 600)])", 9000).catch(String)}`,
    );
  });
  // (the scene as it was when the cards were lost: the Ranger on its hull's view, the Sun 11° up — the bench's « aboard » kind, settings.ts
  // aboardScene —; the plain scene has had no craft and another hour since 31 Dec 2026. A site that does not know it is refused)
  const placed = await c.js<{ ship: boolean; vessel: string; mount: string; date: string }>(
    `(() => { const S = __bh.settings; return { ship: S.ship, vessel: S.vessel, mount: S.shipMount, date: __bh.game.date?.() ?? null }; })()`,
  );
  note({ what: "the scene", placed });
  // (its view is read once the tracer draws, below: on cold shaders the game shows the cockpit meanwhile — load/wait-view.ts)
  if (!placed.ship || placed.vessel !== "ranger") throw new NotTried("not the scene that lost the cards");
  // (bounded, as the bench: the card's rest between two images kept; the picture's size held)
  await c.js(
    `(Object.assign(__bh.settings, { fpsCap: 60 }), __bh.renderer.ship.screenCopy = "direct", ${has("own-view") ? "" : "__bh.camera.viewReset(), "}__bh.refresh(), 1)`,
  );
  const machine = await c.machine();
  const settings = await c.js(
    `(() => { const S = __bh.settings, o = {}; for (const k of ["quality", "fpsCap", "dynamicResolution", "renderScale", "realtimeSubsampling", "shipMount", "vessel", "yaw", "pitch"]) o[k] = S[k] ?? null; return o; })()`,
  );
  note({ what: "in play", machine, settings, loads: await c.loads() });
  say(`in play: ${JSON.stringify(machine)}`);
  await c.card("the scene shown");
  // (its own tracer drawing: before, the game shows its waiting picture, and nothing is tried — kerr-cloud, 30 Dec 2026, 40 s for nothing)
  const ready = await c.until(
    "the scene's own tracer drawing",
    `[...__loops.seen].some(([k, v]) => /^trace main/.test(k) && v.run > 0) && !__bh.renderer.compilesPending`,
    COMPILE_S * 1000,
  );
  note({
    what: "compiled",
    ready,
    failed: await c.js("__loops.failed", 5000).catch(String),
    fixed: await c.js("__loops.fixed", 5000).catch(String),
    asBefore: await c.js("__loops.fractional", 5000).catch(String),
  });
  const masked = await c.js<number>("__loops.masked", 5000).catch(() => 0);
  const refused = await c.js<string[]>("__loops.failed", 5000).catch(() => []);
  if (has("switches"))
    note({ what: "switches", masked, word: await c.js(`__loops.word(${JSON.stringify(arg("cut", "").split(","))})`, 5000) });
  if ((has("switches") && !masked) || refused.length)
    throw new NotTried(`the tracer is not the one asked: ${masked} words sent, ${refused.join("; ")}`);
  if (has("fix") && !(await c.js<string[]>("__loops.fixed", 5000)).length)
    throw new NotTried("no loop to fix found: the site has it already, or its words changed");
  if (!ready) throw new NotTried("the tracer was still compiling: nothing tried, nothing learnt");
  // (the shaders' wait over, its cockpit gives the scene's own view back: refused here until 1 Jan 2027, before it could — found by the
  // rehearsal on this Mac, its shaders cold; kerr-mini's were warm)
  const hull = await c.until("the scene's own view given back", `__bh.settings.shipMount === "dorsal"`, 15_000);
  note({ what: "the view", mount: await c.js("__bh.settings.shipMount", 5000).catch(String) });
  if (!hull) throw new NotTried("not the view that lost the cards: still the cockpit, 15 s after the shaders");
  // (straight down all along: the end of the shaders' wait gives the scene's own view back — since 30 Dec 2026)
  if (!has("own-view")) await c.js(`(setInterval(() => __bh.camera.viewReset(), 200), __bh.camera.viewReset(), __bh.refresh(), 1)`, 5000);
  await Bun.sleep(1000);
  // (each step from the same attitude: turning the ship brings the sky, the limb, the Sun into view — whatever loses the card may be there)
  await c.js(`(window.__from = [__bh.settings.yaw, __bh.settings.pitch, __bh.settings.roll], 1)`, 5000);
  /** the loops the guard left, told once each */
  const told = new Set<number>();
  const loops = async () => {
    const f = await c!.js<{ id: number }[]>("__loops.read()", SILENT_S * 1000).catch(() => []);
    for (const x of f) {
      if (told.has(x.id)) continue;
      told.add(x.id);
      note({ what: "a loop that did not end", loop: x });
      say(`A LOOP THAT DID NOT END: ${JSON.stringify(x)}`);
    }
  };
  // (what the card was given, up to its last answer: what comes just before it hangs)
  const events = async () => {
    const e = await c!.js<unknown[]>("__loops.log.splice(0)", SILENT_S * 1000).catch(() => []);
    if (e.length) appendFileSync(`${OUT}/events.jsonl`, `${e.map((x) => JSON.stringify(x)).join("\n")}\n`);
  };
  for (const step of STEPS) {
    const still = step === "still" || step.startsWith("cut:");
    await c.js(`(__loops.cut = ${step.startsWith("cut:") ? `new RegExp(${JSON.stringify(step.slice(4))})` : "null"}, 1)`, 5000);
    await c.js(
      `(() => { const S = __bh.settings; clearInterval(window.__turn); cancelAnimationFrame(window.__turning ?? 0); [S.yaw, S.pitch, S.roll] = window.__from; ${step === "bench" ? `window.__benchOver = null; window.__turn = setInterval(() => __bh.camera.viewReset(), 250); __bh.bench.env("orbit", ${STEP_S}).then((r) => (window.__benchOver = { status: r.status, play: r.play }), (e) => (window.__benchOver = { error: String(e) })); return 1;` : ""} S.realtimeSubsampling = ${step === "8" || step === "3" ? step : `"auto"`};
        if (${!still}) { const go = () => { S.yaw = (S.yaw + 0.25) % 360; __bh.refresh(); window.__turning = requestAnimationFrame(go); }; go(); } return 1; })()`,
      5000,
    );
    say(`step ${step}`);
    note({ what: "step", step });
    let before: { t: number; images: number } | null = null;
    let silent = 0;
    let shown = Date.now();
    let asking = 0;
    for (const t0 = Date.now(); Date.now() - t0 < (step === "bench" ? STEP_S + 60 : STEP_S) * 1000; await Bun.sleep(250)) {
      const asked = Date.now();
      const r = await c.js<Read>(READ, has("software") ? 60_000 : 2500).catch((e: Error) => e);
      const t = +((Date.now() - t0) / 1000).toFixed(2);
      if (r instanceof Error) {
        silent += Date.now() - asked;
        note({ step, t, silent: r.message, crashed: c.crashed });
        say(`${step} ${t} s: NO ANSWER (${r.message})`);
        if (c.crashed || silent >= SILENT_S * 1000)
          throw new Error(`no answer at ${t} s of « ${step} »${c.crashed ? ` (${c.crashed})` : ""}`);
        continue;
      }
      silent = 0;
      const n = before ? r.images - before.images : 0;
      const g = r.gpu.slice(-Math.max(1, Math.min(40, n))).sort((a, b) => a - b);
      const row = {
        step,
        t,
        images: r.images,
        rate: before ? +((1000 * n) / (Date.now() - before.t)).toFixed(1) : null,
        gpuP50: g[g.length >> 1] ?? null,
        gpuMax: g.at(-1) ?? null,
        block: r.block,
        look: r.look,
        cam: r.cam.map((x) => +x.toFixed(1)),
        attitude: r.attitude,
        pending: r.pending,
        answerMs: Date.now() - asked,
        lost: r.lost,
      };
      await events();
      if (n > 0 || !before) shown = Date.now();
      before = { t: Date.now(), images: r.images };
      note(row);
      if (has("guard") && Date.now() - asking > 1000) {
        asking = Date.now();
        await loops();
      }
      if (Date.now() - shown > SILENT_S * 1000) throw new Error(`no new image for ${SILENT_S} s, at ${t} s of « ${step} »`);
      if (Math.round(t * 4) % 4 === 0 || r.lost)
        say(
          `${step} ${t} s: ${row.rate ?? "-"} images/s, GPU ${row.gpuP50?.toFixed(1)} (max ${row.gpuMax?.toFixed(1)}) ms, 1 ray for ${row.block} px, pitch ${row.attitude[0]}°, lost ${JSON.stringify(row.lost)}`,
        );
      if (step === "bench" && r.over) {
        note({ what: "the bench's own", over: r.over });
        break;
      }
      if (r.lost || r.body) throw new Error(`the card lost at ${t} s of « ${step} »: ${JSON.stringify(r.lost)}`);
    }
    note({
      what: "passes",
      step,
      seen: await c.js("Object.fromEntries(__loops.seen)", 15_000).catch(String),
      failed: await c.js("__loops.failed", 15_000).catch(String),
      left: await c.js("__loops.left", 15_000).catch(String),
    });
    await c.shot(step.replace(/\W+/g, "-")).catch((e: Error) => note({ step, shot: e.message }));
    await c.card(`after ${step}`);
  }
} catch (e) {
  end = (e as Error).message;
  tried = !(e instanceof NotTried);
  lost = tried;
} finally {
  note({ what: "end", end, crashed: c?.crashed ?? null, cards: c?.cards });
  await c?.close();
  await here?.stop();
}
say(`end: ${end}`);
// (3: the card lost, another one, or a page that no longer answers — nothing more on this Chrome)
// (4: nothing tried)
process.exit(lost ? 3 : tried ? 0 : 4);
