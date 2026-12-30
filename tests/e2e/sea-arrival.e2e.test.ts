// probe-perf — the coast reached in flight while its relief comes in (docs/PLAN-MER-OPTIM.md §5): the F-35 held at 120 m, 110 m/s, over the sea towards a
// shore nobody has been to, then the same line again with everything in; two coasts, the second once the first has had its kernels compiled. For each pass,
// the time between images finished by the GPU: median, mean of the worst twentieth, longest; the same for the images drawn while tiles were awaited.
// What a pass teaches: the four lines are flown whole, on height, no craft lost at any moment of the test nor a screen over the picture, no GPU error, and the water never runs ahead under an eye that is carried
// along; the figures are said, none is a threshold. To be passed before any merge that touches the near sea.
// Then the same way in over Edmunds' surf beach, the free camera carried (its craft hover, none flies as fast there): two lines.
// Duration: ~3.5 min and ~1.5 min; ARRIVAL=bormes: one coast, ARRIVAL=edmunds: that one. The Earth's data come from the disk (their network is not measured). ARRIVAL_OUT: the images and arrival.json.
import { afterAll, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

afterAll(stopServer);
const OUT = process.env.ARRIVAL_OUT ?? "remote-results/sea-arrival";
const SECONDS = 30;
const wanted = process.env.ARRIVAL?.split(",");
/** Edmunds' surf beach (settings.ts « Edmunds: the surf beach »): its water's edge, and the way in from the sea [°] */
const SURF = { lat: 35.34287, lon: 158.99147, in: 137.5 };
/** page code: the free camera carried from 2 km out at sea to 1.3 km inland, 110 m/s, 120 m up, or 60 over what stands higher */
const CARRIED = `(() => { const D = Math.PI / 180, R = 6371e3, t0 = performance.now(), own = (window.__carry = {}); const step = () => { if (window.__carry !== own) return; const m = -2000 + 110 * (performance.now() - t0) / 1000;
  const lat = ${SURF.lat} + (m * Math.cos(${SURF.in} * D)) / R / D, lon = ${SURF.lon} + (m * Math.sin(${SURF.in} * D)) / (R * Math.cos(${SURF.lat} * D)) / D;
  __bh.film.eye(lat, lon, Math.max(120, __bh.relief("edmunds", lat, lon) + 60), ${SURF.in}, -12, 60, 0, "edmunds"); __bh.touch(); requestAnimationFrame(step); }; step(); return 1; })()`;
/** page code: since when the water's runs ahead are counted (vendor/overclock water.js runAhead: seconds of its past worked out at once, 0.9 s of
 *  kerr-mini's card), and how many since */
const RUNS = `performance.getEntriesByName("water: running ahead").filter((e) => e.startTime > window.__since).length`;
/** off the shore, towards it: the Almanarre, then the Cap Bénat and the bay of Bormes */
const COASTS = { almanarre: { lat: 43.05, lon: 6.09, hdg: 62 }, bormes: { lat: 43.06, lon: 6.4, hdg: 340 } } as const;

/** page code, once: a craft lost, at any moment of the test — its screen, or what the flight model says —, kept: read by `whole` */
const GUARD = `(() => { const told = (window.__lost = []); const look = () => { const e = document.querySelector(".craft-lost"), f = __bh.camera.airFlight.failure; if (e && !e.__told) { e.__told = 1; told.push("screen: " + e.innerText.replace(/\\s+/g, " ").slice(0, 120)); }
  if (f && told.at(-1) !== f) told.push(f); }; new MutationObserver(look).observe(document.body, { childList: true }); setInterval(look, 50); return 1; })()`;
/** page code, once: what goes on in the page, to say what fills a long image: its long frames and their scripts, the pipelines asked for and come, what
 *  is sent to the card */
const NOTES = `(() => { const notes = (window.__notes = []), P = GPUDevice.prototype, Q = GPUQueue.prototype;
  new PerformanceObserver((l) => { for (const e of l.getEntries()) notes.push({ from: e.startTime, to: e.startTime + e.duration, busy: e.blockingDuration,
    scripts: e.scripts.map((s) => [Math.round(s.duration), s.sourceFunctionName || s.invoker]).sort((a, b) => b[0] - a[0]).slice(0, 3) }); }).observe({ type: "long-animation-frame" });
  for (const kind of ["createComputePipelineAsync", "createRenderPipelineAsync"]) { const own = P[kind]; P[kind] = function (d) { const n = { from: performance.now(), to: Infinity, pipeline: d.label ?? "?" }; notes.push(n);
    const made = own.call(this, d); made.finally(() => (n.to = performance.now())).catch(() => {}); return made; }; }
  for (const kind of ["createComputePipeline", "createRenderPipeline"]) { const own = P[kind]; P[kind] = function (d) { const t = performance.now(); notes.push({ from: t, to: t, atOnce: d.label ?? "?" }); return own.call(this, d); }; }
  const size = (x) => x?.byteLength ?? 0; for (const [kind, i] of [["writeTexture", 1], ["writeBuffer", 2]]) { const own = Q[kind]; Q[kind] = function (...a) { const t = performance.now(), n = notes.at(-1);
    const g = a[3], z = a[3], bytes = kind === "writeTexture" ? Math.min(size(a[1]), (a[2]?.bytesPerRow ?? size(a[1])) * (z.height ?? z[1] ?? 1) * (z.depthOrArrayLayers ?? z[2] ?? 1)) : ArrayBuffer.isView(a[2]) ? (a[4] ?? a[2].length - (g ?? 0)) * (a[2].BYTES_PER_ELEMENT ?? 1) : (a[4] ?? size(a[2]) - (g ?? 0)), what = (a[0].texture ?? a[0]).label || "?";
    if (n?.sent !== undefined && t - n.from < 4) { n.sent += bytes; n.to = t; } else notes.push({ from: t, to: t, sent: bytes, by: {} }); const by = notes.at(-1).by; by[what] = (by[what] ?? 0) + bytes; return own.apply(this, a); }; } return 1; })()`;
/** page code: what went on during an image that ended then [ms of the page's clock], and took so long */
const WHY = (
  end: number,
  ms: number,
) => `(() => { const a = ${end - ms}, b = ${end}, on = window.__notes.filter((n) => n.to > a && n.from < b), said = {};
  const cpu = on.filter((n) => n.scripts).map((n) => [Math.round(n.to - n.from), ...n.scripts.map((s) => s.join(" "))]); if (cpu.length) said.cpu = cpu;
  const come = on.filter((n) => n.pipeline && n.to <= b).map((n) => n.pipeline + " " + Math.round(n.to - n.from)); if (come.length) said.come = come;
  const made = on.filter((n) => n.pipeline && n.to > b).length; if (made) said.compiling = made; const once = on.filter((n) => n.atOnce).map((n) => n.atOnce); if (once.length) said.atOnce = once;
  said.sentMiB = +(on.reduce((s, n) => s + (n.sent ?? 0), 0) / 1048576).toFixed(1); const by = {}; for (const n of on) for (const [k, v] of Object.entries(n.by ?? {})) by[k] = (by[k] ?? 0) + v;
  said.most = Object.entries(by).sort((x, y) => y[1] - x[1]).slice(0, 4).filter((e) => e[1] > 2e5).map(([k, v]) => k + " " + (v / 1048576).toFixed(1)); return said; })()`;
/** nothing lost since the beginning, nothing over the picture: a veil is drawn with every image measured (30 Dec 2026, a whole day's figures) */
async function whole(app: App, when: string) {
  expect(await app.js<string[]>("window.__lost"), `${when}: a craft lost`).toEqual([]);
  expect(await app.js<boolean>(`!!document.querySelector(".craft-lost, .k-modal")`), `${when}: a screen over the picture`).toBe(false);
}
/** between two passes: out of the relief's reach, on the same line, the time on [m over the sea; the Maures: 780] */
const ALOFT = 1500;
/** page code: the pilot's hand held to a height and a speed, its wings level */
const HOLD = `(() => { const c = __bh.camera, clamp = (x, a, b) => Math.min(Math.max(x, a), b); c.gearDown = false; c.airFlight.cfg.flaps = 0; c.__own ??= c.pilotInput; let trim = 0, last = performance.now();
  c.pilotInput = function (pad) { const i = c.__own.call(c, pad), G = c.geoNow(), a = c.attitudeNow(), now = performance.now(), dt = Math.min((now - last) / 1000, 0.1); last = now; if (!G) return i;
    const v = Math.max(c.airFlight.last?.speed ?? 110, 30), off = (clamp(0.12 * ((window.__high ?? 120) - G.alt), -5, 5) - G.vs) / v; trim = clamp(trim + off * 0.35 * dt, -0.1, 0.25);
    c.pilot.throttle = clamp(0.4 + 0.05 * (110 - v), 0, 1);
    return { ...i, pitch: clamp(3.5 * (clamp(0.05 + trim + 0.7 * off, -0.12, 0.24) - (a.pitch ?? 0)), -0.7, 0.7), roll: clamp(-2.2 * (a.bank ?? 0), -0.6, 0.6) }; }; return 1; })()`;
/** page code: every image finished in the time given, and what was awaited then */
const WATCH = `(async () => { const r = __bh.renderer, c = __bh.camera, out = []; let n = r.completedFrames, at = r.lastDoneAt, low = 1e9, high = -1e9, near = 1e9;
  for (const t0 = performance.now(); performance.now() - t0 < ${SECONDS * 1000}; ) { await new Promise((q) => requestAnimationFrame(q)); const alt = c.geoNow()?.alt; if (alt !== undefined && performance.now() - t0 > 8000) { low = Math.min(low, alt); high = Math.max(high, alt); const X = __bh.fleet.pose(__bh.fleet.active, __bh.sim.time)?.X; if (X) near = Math.min(near, __bh.sys.heightOverGround("earth", X, __bh.sim.time)); }
    if (r.completedFrames !== n) { const k = r.completedFrames - n, ms = (r.lastDoneAt - at) / k; for (let i = 0; i < k; i++) out.push([+ms.toFixed(2), r.earthTiles.pending + r.earthTiles.orthoPending, r.compilesPending ? 1 : 0, +((performance.now() - t0) / 1000).toFixed(1), Math.round(r.lastDoneAt), Math.round(r.lastGpuMs)]); n = r.completedFrames; at = r.lastDoneAt; } }
  const ran = ${RUNS};
  // (the time held at once: the hills are a few seconds on, and what waits for the test to answer flew into them. The water then runs ahead, for an eye
  // that has stopped, as it must: counted before)
  if (!window.__on) __bh.settings.animate = false;
  return { frames: out, ran, low, high, near, lost: c.airFlight.failure ?? null, sea: r.nearSea?.state ?? null }; })()`;
interface Seen {
  /** the water's runs ahead, from the fourth second on */
  ran: number;
  frames: [ms: number, awaited: number, compiling: number, at: number, done: number, gpu: number][];
  low: number;
  high: number;
  /** the least height over the ground [m] */
  near: number;
  lost: unknown;
  sea: string | null;
}
const figures = (ms: number[]) => {
  const s = [...ms].sort((a, b) => a - b),
    worst = s.slice(Math.floor(0.95 * s.length));
  return {
    n: s.length,
    median: +(s[s.length >> 1] ?? 0).toFixed(1),
    worst5: +(worst.reduce((a, b) => a + b, 0) / Math.max(worst.length, 1)).toFixed(1),
    longest: +(s.at(-1) ?? 0).toFixed(0),
  };
};

test.skipIf(!E2E || (!!wanted && !wanted.some((w) => w in COASTS)))(
  "the coast reached in flight, its relief coming in",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const all: Record<string, unknown> = {},
      runs: Record<string, number> = {};
    const app = await App.boot({ width: 1440, height: 810, hash: "scene=game:artemis", tiles: true });
    try {
      await app.js(`(() => { Object.assign(__bh.settings, { traffic: false, autosave: false, sound: false, weather: "fair", wind: 0, tide: "mean", dynamicResolution: false, animate: true, fpsCap: 120,
        flightMode: "plane", f35AutoProtect: false, vessel: "f35" }); __bh.game.setDate("2026-07-10T15:30:00Z");
        __bh.renderer.seaOverride = { wind: { hs: 0.3, tp: 3, to: 1.2 }, swell: { hs: 0.7, tp: 8, to: 1.2 }, source: "marine" }; return 1; })()`);
      await app.waitFor(`__bh.fleet.active === "f35"`, 60_000);
      await app.js(GUARD);
      await app.js(NOTES);
      for (const [coast, P] of Object.entries(COASTS).filter(([k]) => !wanted || wanted.includes(k)))
        for (const pass of ["first", "again"]) {
          const name = `${coast}-${pass}`;
          if (pass === "again") await app.dataSettled(name, { maxMs: 60_000 }).catch((e) => console.log(String(e).slice(0, 120)));
          await whole(app, `before ${name}`);
          await app.js(`(window.__high = 120, __bh.game.flyAt(${P.lat}, ${P.lon}, 120, ${P.hdg}, 110), __bh.camera.pilot.throttle = 0.5, __bh.settings.animate = true, __bh.settings.flightMode = "plane",
            __bh.settings.shipMount = "chase", __bh.refresh(), __bh.camera.viewReset?.(), ${HOLD}, 1)`);
          await app.js(
            `(window.__since = performance.now() + 4000, window.__seen = null, void ${WATCH}.then((s) => (window.__seen = s)), 1)`,
          );
          await Bun.sleep(SECONDS * 1000);
          await app.waitFor("window.__seen !== null", 30_000);
          const seen = await app.js<Seen>("window.__seen");
          await app.shot(`${OUT}/${name}.png`);
          await whole(app, name);
          await app.js(
            `(window.__high = ${ALOFT}, __bh.game.flyAt(${P.lat}, ${P.lon}, ${ALOFT}, ${P.hdg}, 110), __bh.camera.pilot.throttle = 0.5, __bh.settings.animate = true, __bh.refresh(), 1)`,
          );
          const awaited = seen.frames.filter((f) => f[1] > 0 && !f[2]),
            compiling = seen.frames.filter((f) => f[2]);
          const said = {
            whole: figures(seen.frames.map((f) => f[0])),
            awaited: figures(awaited.map((f) => f[0])),
            compiling: figures(compiling.map((f) => f[0])),
            calm: figures(seen.frames.filter((f) => !f[1] && !f[2]).map((f) => f[0])),
            worstAt: [...seen.frames].sort((a, b) => b[0] - a[0]).slice(0, 6),
            height: [Math.round(seen.low), Math.round(seen.high)],
            overGround: Math.round(seen.near),
            sea: seen.sea,
            ranAhead: seen.ran,
          };
          // (what filled its three longest images)
          const why: unknown[] = [];
          for (const [ms, , , at, done, gpu] of said.worstAt.slice(0, 3))
            why.push({ at, ms, gpu, ...(await app.js<object>(WHY(done, ms))) });
          all[name] = { ...said, why, frames: seen.frames };
          console.log(`${name}: ${JSON.stringify(said)}`);
          for (const w of why) console.log(`  ${name}, a long image: ${JSON.stringify(w)}`);
          writeFileSync(`${OUT}/arrival.json`, JSON.stringify(all));
          runs[name] = said.ranAhead;
          // (a near sea that failed to be made costs nothing: its figures are not a sea's)
          expect(seen.sea, name).toBe("drawn");
          expect(seen.lost, name).toBeNull();
          expect(seen.low, `${name}: held`).toBeGreaterThan(60);
          expect(seen.high, `${name}: held`).toBeLessThan(260);
          expect(seen.near, `${name}: over the ground`).toBeGreaterThan(15);
        }
      await whole(app, "at the end");
      // (carried over the water, an eye does not make it run ahead: once a second off Bormes until 30 Dec 2026. Judged once every line is flown:
      // the first one is mostly kernels being compiled, the second is where it showed)
      for (const [name, n] of Object.entries(runs)) expect(n, `${name}: the water's runs ahead in flight`).toBe(0);
      expect(await app.js<number>("__bh.renderer.gpuErrors")).toBe(0);
    } finally {
      app.close();
    }
  },
  900_000,
);

test.skipIf(!E2E || (!!wanted && !wanted.includes("edmunds")))(
  "Edmunds' surf beach reached at the same speed",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const all: Record<string, unknown> = {},
      runs: Record<string, number> = {};
    const app = await App.boot({ width: 1440, height: 810, hash: `scene=${encodeURIComponent("Edmunds: the surf beach")}` });
    try {
      await app.js(
        `(Object.assign(__bh.settings, { traffic: false, autosave: false, sound: false, dynamicResolution: false, animate: true, fpsCap: 120, ship: false }), __bh.renderer.debugSkipShip = true, window.__on = true, 1)`,
      );
      await app.waitFor(`(__bh.touch(), __bh.renderer.nearSea?.state === "drawn")`, 90_000);
      for (const pass of ["first", "again"]) {
        const name = `edmunds-${pass}`;
        await app.js(
          `(window.__since = performance.now() + 4000, window.__seen = null, ${CARRIED}, void ${WATCH}.then((s) => (window.__seen = s)), 1)`,
        );
        // (over the breakers, 18 s from its beginning)
        await Bun.sleep(4000);
        const drawn: (string | null)[] = [];
        for (let k = 0; k < 5; k++) {
          await Bun.sleep(3000);
          drawn.push(await app.js<string | null>(`__bh.renderer.nearSea?.state ?? null`));
        }
        await app.waitFor("window.__seen !== null", 30_000);
        const seen = await app.js<Seen>("window.__seen");
        const said = {
          whole: figures(seen.frames.map((f) => f[0])),
          compiling: figures(seen.frames.filter((f) => f[2]).map((f) => f[0])),
          worstAt: [...seen.frames].sort((a, b) => b[0] - a[0]).slice(0, 6),
          drawn,
          ranAhead: seen.ran,
          // (all of them, by their second in the pass: the leap to its beginning has its own)
          ranAt: await app.js<number[]>(
            `performance.getEntriesByName("water: running ahead").map((e) => +((e.startTime - window.__since) / 1000 + 4).toFixed(2)).filter((s) => s > 0)`,
          ),
        };
        runs[name] = said.ranAhead;
        all[name] = { ...said, frames: seen.frames };
        console.log(`${name}: ${JSON.stringify(said)}`);
        writeFileSync(`${OUT}/arrival-edmunds.json`, JSON.stringify(all));
        expect(drawn, `${name}: the near sea over the way in`).toContain("drawn");
      }
      for (const [name, n] of Object.entries(runs)) expect(n, `${name}: the water's runs ahead in flight`).toBe(0);
      expect(await app.js<number>("__bh.renderer.gpuErrors")).toBe(0);
    } finally {
      app.close();
    }
  },
  400_000,
);
