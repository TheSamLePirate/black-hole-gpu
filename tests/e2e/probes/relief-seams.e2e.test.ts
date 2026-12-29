import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "../lib/app";
import { HELD } from "../lib/held";
import { EARTH_SETTINGS } from "../lib/plan-views";

// probe-perf, by hand — What joining the survey's tiles to their neighbours costs while the relief comes (src/system/tile-seams.ts, 29 Dec
// 2026), told alike on a build with it and one without: the F-35 arriving at Nice and leaving the Mer de Glace, the tiles from the
// disk. Each place: a warm-up (the pipelines, the disk filled), then two passes (the glacier: four), the page's memory of the tiles emptied before each:
//   held   the sim frozen where the flight starts, until the relief is whole: how long, the images' intervals, the bytes sent;
//   flight 25 s flown at 110 m/s from there: the same.
// `joined`, `joinAround`, `writeHeights`: their calls timed (count, total, worst; writeHeights holds the two others).
// Its witnesses: an 80 ms block put in an image is counted (seen > 50 ms); the two passes of a build are each other's A/A.
// Output: remote-results/relief-seams/<PLANCHE>.json. An A/B: the two builds in turn on one quiet machine — before, after, after,
// before. Duration: ~7 min (`-t glacier`: ~5).
const OUT = "remote-results/relief-seams";
const TAG = process.env.PLANCHE ?? "x";
const FLIGHT_MS = 25_000;
/** the glacier's more: its worst image told apart from the machine's (29 Dec 2026) */
const PASSES = { nice: 2, glacier: 4 };
const PLACES = {
  nice: { lat: 43.55, lon: 7.06, agl: 450, hdg: 44 },
  glacier: { lat: 45.895, lon: 6.955, agl: 300, hdg: 317 },
} as const;

interface Pass {
  s: number;
  whole: boolean;
  images: number;
  median: number;
  p95: number;
  worst: number;
  over50: number;
  bytes: number;
  tiles: number;
  pubWorst: number;
  long: { ms: number; at: number; pub: number; req: number; tiles: number }[];
  calls: Record<string, { n: number; ms: number; max: number }>;
}

describe.skipIf(!E2E)("the relief's joins, what they cost", () => {
  let app: App;
  const found: Record<string, unknown> = { tag: TAG };
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: 1600, height: 900, hash: "scene=game:artemis", lang: "fr", tiles: true });
    app.steps(["Nice", "la Mer de Glace"]);
    await app.waitFor("__bh.camera.piloting", 60_000);
    await app.js(
      `(() => { Object.assign(__bh.settings, ${EARTH_SETTINGS}, { vessel: "f35", sound: false }); __bh.game.setDate("2026-07-10T10:00:00Z"); return 1; })()`,
    );
    await app.waitFor(`__bh.fleet.active === "f35"`, 60_000);
    // (its own methods wrapped on the instance: what a build has not is left out)
    await app.js(`(() => {
      const T = __bh.renderer.earthTiles, S = (window.__seams = { calls: {} });
      T.pubProbe = true;
      for (const k of ["joined", "joinAround", "writeHeights"]) {
        if (typeof T[k] !== "function") continue;
        const f = T[k].bind(T), c = (S.calls[k] = { n: 0, ms: 0, max: 0 });
        T[k] = (...a) => { const t = performance.now(); try { return f(...a); } finally { const d = performance.now() - t; c.n++; c.ms += d; if (d > c.max) c.max = d; } };
      }
      S.begin = () => { S.t0 = performance.now(); for (const c of Object.values(S.calls)) Object.assign(c, { n: 0, ms: 0, max: 0 }); };
      S.end = (whole) => {
        const rows = T.pubLog.filter((r) => r.t >= S.t0), d = rows.slice(1).map((r, i) => r.t - rows[i].t).sort((a, b) => a - b);
        const q = (p) => +(d[Math.min(d.length - 1, Math.floor(p * d.length))] ?? 0).toFixed(1), sum = (k) => rows.reduce((a, r) => a + r[k], 0);
        // (the four longest images, each with what the tiles did on the page's thread in it: whose they are)
        const long = rows.slice(1).map((r, i) => ({ ms: +(r.t - rows[i].t).toFixed(1), at: +((r.t - S.t0) / 1000).toFixed(1), pub: +r.pubMs.toFixed(1), req: +r.reqMs.toFixed(1), tiles: r.tiles })).sort((a, b) => b.ms - a.ms).slice(0, 4);
        const calls = Object.fromEntries(Object.entries(S.calls).map(([k, c]) => [k, { n: c.n, ms: +c.ms.toFixed(1), max: +c.max.toFixed(1) }]));
        return { s: +((performance.now() - S.t0) / 1000).toFixed(2), whole, images: rows.length, median: q(0.5), p95: q(0.95), worst: q(1),
          over50: d.filter((x) => x > 50).length, bytes: sum("bytes"), tiles: sum("tiles"), pubWorst: +Math.max(0, ...rows.map((r) => r.pubMs)).toFixed(1), long, calls };
      };
      return 1; })()`);
  }, 300_000);
  afterAll(async () => {
    await Bun.write(`${OUT}/${TAG}.json`, JSON.stringify(found, null, 1));
    app?.close();
    stopServer();
  });

  /** gone far off, the tiles in memory forgotten, back at the place, held; its relief waited for; then flown */
  const pass = async (P: (typeof PLACES)[keyof typeof PLACES]): Promise<{ held: Pass; flight: Pass }> => {
    await app.js(`(__bh.freeze(true), __bh.game.flyAt(34.9, -117.9, 3000, 90, 110), 1)`);
    await Bun.sleep(2500);
    await app.js(`(() => { __bh.renderer.earthTiles.cache.clear();
      __bh.game.flyAt(${P.lat}, ${P.lon}, ${P.agl}, ${P.hdg}, 110); __bh.settings.shipMount = "chase"; __bh.refresh(); __bh.camera.viewReset(); __seams.begin(); return 1; })()`);
    // (whole: nothing pending twice, half a second apart)
    let quiet = 0;
    for (let k = 0; k < 300 && quiet < 3; k++) {
      await Bun.sleep(200);
      quiet = (await app.js<boolean>("(__bh.touch(), __bh.renderer.earthTiles.anyPending)")) ? 0 : quiet + 1;
    }
    const held = await app.js<Pass>(`__seams.end(${quiet >= 3})`);
    await app.js(`(() => { __bh.freeze(false); ${HELD} __seams.begin(); return 1; })()`);
    for (let k = 0; k < FLIGHT_MS / 500; k++) {
      await Bun.sleep(500);
      await app.js("(__bh.touch(), 1)");
    }
    const flight = await app.js<Pass>("__seams.end(true)");
    expect(await app.js<boolean>("!!__bh.camera.ourLanded")).toBe(false);
    return { held, flight };
  };

  for (const [name, P] of Object.entries(PLACES))
    test(`${name}: warmed up, then two passes`, async () => {
      await app.step(name === "nice" ? "Nice" : "la Mer de Glace");
      await pass(P);
      if (name === "nice") {
        // (the witness: a block of 80 ms in one image)
        const seen = await app.js<Pass>(`(async () => { __seams.begin(); await new Promise((r) => setTimeout(r, 400));
          await new Promise((r) => requestAnimationFrame(() => { const t = performance.now(); while (performance.now() - t < 80); r(); }));
          await new Promise((r) => setTimeout(r, 400)); return __seams.end(true); })()`);
        found.witness = { worst: seen.worst, over50: seen.over50 };
        console.log(`  témoin : ${JSON.stringify(found.witness)}`);
        expect(seen.worst).toBeGreaterThan(75);
      }
      const two: Awaited<ReturnType<typeof pass>>[] = [];
      for (let k = 0; k < PASSES[name as keyof typeof PASSES]; k++) two.push(await pass(P));
      found[name] = two;
      for (const p of two)
        for (const [k, v] of Object.entries(p)) {
          const c = Object.entries(v.calls)
            .map(([n, x]) => `${n} ${x.n}× ${x.ms} ms, pire ${x.max}`)
            .join(" · ");
          console.log(
            `  ${TAG} ${name} ${k}: ${v.s} s${v.whole ? "" : " (pas fini)"} · images ${v.images}, méd ${v.median}, p95 ${v.p95}, pire ${v.worst}, >50 ms ${v.over50} · ${(v.bytes / 1e6).toFixed(0)} Mo, ${v.tiles} tuiles, publication pire ${v.pubWorst} ms · ${c} · longues ${v.long.map((q) => `${q.ms} à ${q.at} s (tuiles ${q.pub} + ${q.req} ms)`).join(", ")}`,
          );
        }
      if (name === "glacier") expect(app.cdp.errors).toEqual([]);
    }, 420_000);
});
