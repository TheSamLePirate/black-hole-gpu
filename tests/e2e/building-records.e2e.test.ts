import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { type BridgeView, showView } from "./lib/bridge-views";
import { readPng } from "./lib/png";

// BAT-EMISSIF (docs/PROBLEMES-A-REGLER.md): buildings glowing green, magenta, yellow or blue by day — each building of the near cells must
// read its own record whole. A cell's records lie in blocks of 1024 vec4s, side by side in a fresh pool, scattered once cells have come
// and gone; the shader reads a leaf's record straight through (trace.wgsl buildingFaceAt): one lying across two blocks that are not
// neighbours took its walls' or its roof's colour from another cell's numbers.
// The eye goes along Toulouse, cells let go and put on the way, back over Blagnac; every resident leaf's record is then checked against
// the blocks it lies in, and the places where a wrong one would show (its colour, read there, past any paint) photographed.
// Class: contract. Done when: cells were let go on the way (the pool mixed), no leaf's record broken, no vivid pixel, no GPU error.
// BR_START=lat,lon: the same way from another place. Output: remote-results/building-records/ (BR_OUT): broken.json, the views. Duration: ~2 min on an M1.
const OUT = process.env.BR_OUT ?? "remote-results/building-records";
/** the way: the flight that showed it four times of four (28 Dec 2026) — west over the town, then 340° over Blagnac —, by steps of
 *  600 m: a cell or two let go and put at each, as in flight (a jump empties the pool, its blocks side by side again) */
const STEP_KM = 0.6;
const [LAT, LON] = (process.env.BR_START ?? "43.597,1.49").split(",").map(Number) as [number, number];
const KM_LON = 111.32 * Math.cos((LAT * Math.PI) / 180);
const WAY: [number, number][] = [...Array(9).keys()].map((k): [number, number] => [LAT, LON - (k * STEP_KM) / KM_LON]);
for (let k = 1; k <= 8; k++) {
  const [lat, lon] = WAY[8]!;
  WAY.push([lat + (k * STEP_KM * Math.cos((20 * Math.PI) / 180)) / 111.1, lon - (k * STEP_KM * Math.sin((20 * Math.PI) / 180)) / KM_LON]);
}

interface Broken {
  lat: number;
  lon: number;
  top: number;
  wall: number[] | null;
  roof: number[] | null;
}
/** the resident leaves whose record does not follow itself in the pool, and the colours read in its place */
const BROKEN = `(() => {
  const N = __bh.renderer.nearMeshes, B = 1024, owner = new Map(), out = [];
  const place = (r, o) => { if (r.cuts) { let b = r.cuts.length - 2; while (r.cuts[b] > o) b--; return r.rec[b] * B + o - r.cuts[b]; } return r.rec[Math.floor(o / B)] * B + (o % B); };
  const at = new Map();
  for (const r of N.residents.values()) { if (!r.recs) continue; const n = r.recs.length / 4; for (let o = 0; o < n; o++) at.set(place(r, o), [r, o]); }
  const read = (p) => { const q = at.get(p); return q ? [...q[0].recs.slice(4 * q[1], 4 * q[1] + 3)].map((x) => +x.toFixed(2)) : null; };
  let leaves = 0, across = 0;
  for (const r of N.residents.values()) {
    if (!r.recs || !r.spans || !r.set) continue;
    for (let b = 0; b < r.spans.firsts.length; b++) {
      let o = r.spans.firsts[b];
      for (let l = 0; l < r.spans.leaves[b] && 4 * o < r.recs.length; l++) {
        const count = Math.round(r.recs[4 * o + 2]), np = (Math.floor(r.recs[4 * (o + 2) + 3]) >> 14) & 15, len = 4 + count + np;
        const p = place(r, o); leaves++;
        if (Math.floor(p / B) !== Math.floor((p + len - 1) / B)) across++;
        let whole = true;
        for (let k = 1; k < len && whole; k++) whole = place(r, o + k) === p + k;
        if (!whole) {
          const e = (r.recs[4 * (o + 3)] + r.recs[4 * (o + 3) + 2]) / 2, n = (r.recs[4 * (o + 3) + 1] + r.recs[4 * (o + 3) + 3]) / 2;
          const D = Math.PI / 180;
          out.push({ lat: r.set.origin.lat + n / 111132, lon: r.set.origin.lon + e / (111320 * Math.cos(r.set.origin.lat * D)), top: r.recs[4 * o + 1],
            wall: read(p + 2), roof: read(p + 3 + Math.round((read(p) ?? [0, 0, 0])[2])) });
        }
        o += len;
      }
    }
  }
  return { leaves, across, broken: out, stats: N.stats() };
})()`;

/** the pixels of a colour no paint has by day: one channel full, another near none */
function vivid(file: string) {
  const p = readPng(new Uint8Array(readFileSync(file)));
  let n = 0;
  // (the page's state light, top left, left out)
  for (let i = 40 * p.width; i < p.width * p.height; i++) {
    const [r, g, b] = [p.data[i * p.channels]!, p.data[i * p.channels + 1]!, p.data[i * p.channels + 2]!];
    if (Math.max(r, g, b) >= 225 && Math.min(r, g, b) <= 70) n++;
  }
  return n;
}

describe.skipIf(!E2E)("the near buildings' records", () => {
  let app: App;
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ hash: `scene=${encodeURIComponent("Earth: the Blue Marble")}`, width: 1280, height: 720, tiles: true });
    await app.js(`(Object.assign(__bh.settings, { dynamicResolution: false, damage: false, earthPipeline: "raster" }), 1)`);
  }, 200_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("each read whole after cells have come and gone", async () => {
    const view = (key: string, at: [number, number], look: [number, number], aglM: number): BridgeView => ({
      key,
      at,
      look,
      aglM,
      fov: 45,
      holds: "true",
    });
    await showView(app, view("start", WAY[0]!, WAY[1]!, 300));
    for (const [i, [lat, lon]] of WAY.entries()) {
      await app.step(`place ${i + 1} / ${WAY.length}`);
      await app.js(
        `(() => { const g = __bh.sys.groundAt(${lat}, ${lon}); __bh.viewAt(${lat}, ${lon}, { altM: g + 300, heading: 340, pitch: -20, fov: 45 }); __bh.touch(); return 1; })()`,
      );
      // (the time a flight takes over it, at least: the wanted cells are asked again now and then, « none missing » is true before)
      await app.js(
        `(async () => { const t = performance.now(); while (performance.now() - t < 2500) { __bh.touch(); await new Promise(requestAnimationFrame); } return 1; })()`,
      );
      await app.waitOptional(`(__bh.touch(), __bh.renderer.nearMeshes.stats().missing === 0)`, 20_000);
    }
    const R = await app.js<{ leaves: number; across: number; broken: Broken[]; stats: Record<string, number> }>(BROKEN);
    const loud = (c: number[] | null) => !!c && Math.max(...c) > 1.5;
    const glow = R.broken.filter((b) => loud(b.wall) || loud(b.roof));
    console.log(
      `  ${R.leaves} leaves, ${R.across} over a block's end, ${R.broken.length} broken, ${glow.length} read a colour past any paint; ${JSON.stringify(R.stats)}`,
    );
    // (the nearest three to the eye, each from 250 m to its south; with none broken, the view as it is)
    const [lat, lon] = WAY.at(-1)!;
    const near = [...glow].sort((a, b) => Math.hypot(a.lat - lat, a.lon - lon) - Math.hypot(b.lat - lat, b.lon - lon)).slice(0, 3);
    const shots: Record<string, number> = {};
    for (const [i, at] of [...near, { lat: lat + 0.004, lon }].entries()) {
      await app.js(
        `(() => { const la = ${at.lat} - 0.0021, g = __bh.sys.groundAt(${at.lat}, ${at.lon}); __bh.viewAt(la, ${at.lon}, { altM: g + 130, heading: 0, pitch: -26, fov: 40 }); __bh.touch(); return 1; })()`,
      );
      await app.waitOptional(`(__bh.touch(), __bh.renderer.nearMeshes.stats().missing === 0)`, 20_000);
      await app.settled(60_000);
      const file = `${OUT}/${i < near.length ? `broken-${i + 1}` : "end"}.png`;
      await app.shot(file);
      shots[file.split("/").at(-1)!] = vivid(file);
    }
    writeFileSync(`${OUT}/broken.json`, `${JSON.stringify({ ...R, near, shots }, null, 1)}\n`);
    console.log(`  aimed at ${JSON.stringify(near)}`);
    console.log(`  vivid pixels: ${JSON.stringify(shots)}`);
    expect(R.stats.evicted, "cells let go on the way").toBeGreaterThan(5);
    expect(R.leaves).toBeGreaterThan(1000);
    expect(await app.js<number>("__bh.renderer.gpuErrors")).toBe(0);
    expect(R.broken.length, "leaves whose record is broken").toBe(0);
    for (const [f, n] of Object.entries(shots)) expect(n, `vivid pixels in ${f}`).toBeLessThan(5);
  }, 600_000);
});
