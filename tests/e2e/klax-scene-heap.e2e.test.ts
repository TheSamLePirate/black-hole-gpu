import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { placeLow } from "./lib/place";
import { attachWorkers } from "./lib/worker-profile";

// probe-perf — what fills the page's memory when a dense city's scenery arrives (PLAN-REGLAGES-MACHINES M2, 9 Dec 2026): on the iPad
// the page jumped ~+1 GiB in 6 s as Los Angeles's full scene came, neither WebGPU memory nor the cell pools (ipad-klax-probe); iOS
// tells only the whole process. Chrome tells each JavaScript heap: the page's and each dedicated worker's (Runtime.getHeapUsage on its
// own session — the JS heap `usedSize` and the ArrayBuffers' `backingStorageSize`).
//
// The A320 frozen 24 km east of KLAX with the iPad's settings (balanced scenery, normal reach, lightSceneryStream and lightScenery on),
// every heap sampled every ~0.5 s from before the placing to the full scene drawn and 45 s more, with the scene's state and its worker's
// phases. Rule 3: a positive witness — 100 MiB of objects made in the scene's worker must show in its heap — and a negative one — two
// samples of a heap at rest must agree within 5 %.
//
// What it tells: which heap carries the jump (the scene's worker, the cell workers, the page) and its peak against its rest. Pass or
// fail on the witnesses only: the numbers are its output (stdout, and heap.json in E2E_SHOTS).
// Duration: 3–6 min (the boot, Los Angeles's relief and scenery).

const OUT = process.env.E2E_SHOTS ?? "remote-results/klax-scene-heap";
const MiB = 1024 * 1024;

type Heap = { usedSize: number; totalSize: number; backingStorageSize?: number };
interface Sample {
  t: number;
  scene: string;
  heaps: Record<string, { js: number; buf: number }>;
}

describe.skipIf(!E2E)("the heaps when Los Angeles's scenery arrives (probe)", () => {
  let app: App;
  const samples: Sample[] = [];

  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: 1280, height: 800, hash: "scene=game:artemis", tiles: true });
    app.steps(["the iPad's settings, workers attached", "placed east of KLAX, frozen", "sampled to the full scene + 45 s", "witnesses"]);
  }, 600_000);
  afterAll(async () => {
    await Bun.write(`${OUT}/heap.json`, JSON.stringify(samples, null, 1));
    app?.close();
    stopServer();
  });

  test("each heap through the full scene's arrival, the witnesses hold", async () => {
    await app.step("the iPad's settings, workers attached");
    await app.js(`(() => { Object.assign(__bh.settings, { vessel: "a320", traffic: false, damage: false, weather: "fair", wind: 0,
      earthScenery: "balanced", detailReach: "normal", lightSceneryStream: "on", lightScenery: "on" });
      __bh.game.setDate("2026-07-10T19:00:00Z"); return 1; })()`);
    await app.waitFor(`__bh.fleet.active === "a320"`, 30_000);
    // (the scene's worker's allocations sampled from its birth — those the garbage collector took back too: the transient heap —, by
    // the function that made them)
    // (KLAX_HEAP_LIVE=1: only what is still alive, the sampling stopped at the scene worker's first sample over 300 MiB — what fills it
    // at its peak, uncollected garbage included —, not every allocation of the run)
    const LIVE = process.env.KLAX_HEAP_LIVE === "1";
    let heapSid = "";
    let liveDone = false;
    const startSampling = async (sid: string) => {
      heapSid = sid;
      await app.cdp.sendTo(sid, "HeapProfiler.enable");
      await app.cdp.sendTo(sid, "HeapProfiler.startSampling", {
        samplingInterval: 65_536,
        includeObjectsCollectedByMajorGC: !LIVE,
        includeObjectsCollectedByMinorGC: !LIVE,
      });
    };
    type Node = { callFrame: { functionName: string; url: string; lineNumber: number }; selfSize: number; children: Node[] };
    const report = async (title: string) => {
      const prof = await app.cdp
        .sendTo<{ profile: { head: Node } }>(heapSid, "HeapProfiler.stopSampling", {}, 60)
        .catch((e) => (console.log(`  heap sampling: ${String(e).slice(0, 120)}`), null));
      if (!prof) return;
      const by = new Map<string, number>();
      let total = 0;
      const walk = (n: Node) => {
        if (n.selfSize) {
          const f = n.callFrame;
          const k = `${f.functionName || "(anonymous)"} ${f.url.split("/").pop()}:${f.lineNumber + 1}`;
          by.set(k, (by.get(k) ?? 0) + n.selfSize);
          total += n.selfSize;
        }
        for (const c of n.children) walk(c);
      };
      walk(prof.profile.head);
      console.log(`  ALLOC scene worker: ${(total / MiB).toFixed(0)} MiB sampled — ${title}`);
      for (const [k, v] of [...by].sort((a, b) => b[1] - a[1]).slice(0, 25))
        console.log(`  ALLOC ${(v / MiB).toFixed(1).padStart(7)} MiB  ${k}`);
      await Bun.write(
        `${OUT}/scene-alloc${LIVE ? "-live" : ""}.json`,
        JSON.stringify(
          [...by].sort((a, b) => b[1] - a[1]),
          null,
          1,
        ),
      );
    };
    const already = await attachWorkers(app, /worker/, undefined, async (sid, url) => {
      if (/scenery-worker/.test(url)) await startSampling(sid);
    });
    const born = already.filter((w) => /scenery-worker/.test(w.url)).at(-1);
    if (born && !heapSid) await startSampling(born.sessionId);

    // (every dedicated worker attached now or later, by its URL's last part and session)
    const heapsNow = async () => {
      const out: Record<string, { js: number; buf: number }> = {};
      const page = await app.cdp.send<Heap>("Runtime.getHeapUsage").catch(() => null);
      if (page) out.page = { js: page.usedSize / MiB, buf: (page.backingStorageSize ?? 0) / MiB };
      const list = (await attachWorkers(app, /worker/)) ?? [];
      let n = 0;
      for (const w of list) {
        const h = await app.cdp.sendTo<Heap>(w.sessionId, "Runtime.getHeapUsage", {}, 5).catch(() => null);
        if (!h) continue;
        const name = `${w.url.split("/").pop()?.replace(/\?.*$/, "") ?? "worker"}#${n++}`;
        out[name] = { js: h.usedSize / MiB, buf: (h.backingStorageSize ?? 0) / MiB };
      }
      return out;
    };

    await app.step("placed east of KLAX, frozen");
    const KLAX = { lat: 33.9425, lon: -118.4081 };
    const D = Math.PI / 180;
    const d = 24_000 / 6_371_000;
    const b = 70 * D;
    const la = KLAX.lat * D;
    const lat = Math.asin(Math.sin(la) * Math.cos(d) + Math.cos(la) * Math.sin(d) * Math.cos(b)) / D;
    const lon = KLAX.lon + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(la), Math.cos(d) - Math.sin(la) * Math.sin(lat * D)) / D;
    const t0 = Date.now();
    // (sampled from before the placing: on Chrome the full scene is built while the relief settles — 9 Dec, a first run read the
    // scene's worker only after its build)
    let placed = false;
    const placing = placeLow(app, [lat, lon, 900, 250, 120]).then((p) => {
      placed = true;
      return p;
    });

    let fullAt = 0;
    let stepped = false;
    while (Date.now() - t0 < 480_000) {
      if (placed && !stepped) {
        stepped = true;
        await placing;
        await app.step("sampled to the full scene + 45 s");
      }
      const scene = await app
        .js<string>(
          `(() => { const s = __bh.renderer.earthScenery.stats(); return s.status + (s.quick ? "/quick" : "") + " trees " + s.trees + (s.phases ? " " + JSON.stringify(s.phases).slice(0, 200) : ""); })()`,
        )
        .catch((e) => `? ${String(e).slice(0, 80)}`);
      // (each full scene's bytes hashed once — a record, not a proof: two runs of the same code at the same centre gave the same size
      // and different hashes, 9 Dec 2026 — the scene is not built bit for bit the same from one run to the next; the rewrites meant to
      // change nothing are proved by tests/scenery-identical.test.ts)
      const hash = await app
        .js<string | null>(`(async () => { const S = __bh.renderer.earthScenery, c = S.contact, st = S.stats();
          if (!c || st.quick || !/^ready/.test(st.status) || window.__sceneHashed === S.stamp) return null;
          window.__sceneHashed = S.stamp;
          const d = await crypto.subtle.digest("SHA-256", c.f.buffer.slice(0));
          return S.stamp + " " + st.lat.toFixed(4) + "," + st.lon.toFixed(4) + " " + c.f.byteLength + " B " + [...new Uint8Array(d)].slice(0, 12).map((b) => b.toString(16).padStart(2, "0")).join(""); })()`)
        .catch(() => null);
      if (hash) console.log(`  SCENE-HASH ${hash}`);
      const heaps = await heapsNow();
      const t = Math.round((Date.now() - t0) / 100) / 10;
      samples.push({ t, scene, heaps });
      const line = Object.entries(heaps)
        .map(([k, v]) => `${k} ${v.js.toFixed(0)}+${v.buf.toFixed(0)}`)
        .join(" · ");
      console.log(`  ${t.toFixed(1).padStart(6)} s  ${scene.slice(0, 40).padEnd(40)}  ${line}`);
      const sw = Object.entries(heaps).find(([k]) => k.startsWith("scenery-worker"))?.[1];
      if (LIVE && heapSid && !liveDone && sw && sw.js + sw.buf >= 300) {
        liveDone = true;
        await report(
          `alive at ${t.toFixed(1)} s (${(sw.js + sw.buf).toFixed(0)} MiB: JS ${sw.js.toFixed(0)}, buffers ${sw.buf.toFixed(0)})`,
        );
      }
      if (placed && !fullAt && /^ready/.test(scene) && !scene.includes("/quick")) fullAt = Date.now();
      if (fullAt && Date.now() - fullAt > 45_000) break;
      await Bun.sleep(400);
    }
    await placing;
    await app.stepDone(fullAt ? `full scene at ${((fullAt - t0) / 1000).toFixed(0)} s` : "no full scene in 8 min", !!fullAt);

    // (each heap's peak against its last sample)
    const names = new Set(samples.flatMap((s) => Object.keys(s.heaps)));
    for (const k of names) {
      const v = samples.map((s) => s.heaps[k]).filter((x): x is { js: number; buf: number } => !!x);
      const peak = Math.max(...v.map((x) => x.js + x.buf));
      const at = samples.find((s) => s.heaps[k] && s.heaps[k]!.js + s.heaps[k]!.buf === peak)?.t;
      const last = v[v.length - 1]!;
      console.log(`  PEAK ${k}: ${peak.toFixed(0)} MiB at ${at} s (JS + buffers), last ${(last.js + last.buf).toFixed(0)} MiB`);
    }

    // (the scene's worker's sampled allocations, by function: what its builds made, kept or not)
    if (!heapSid) console.log("  heap sampling: the scene's worker never attached");
    else if (!LIVE) await report("in all (kept or collected)");
    else if (!liveDone) await report("alive at the end (the 300 MiB mark never reached)");

    await app.step("witnesses");
    const scenery = (await attachWorkers(app, /scenery-worker/)).at(-1);
    expect(scenery).toBeTruthy();
    const heapOf = async () => {
      const h = await app.cdp.sendTo<Heap>(scenery!.sessionId, "Runtime.getHeapUsage", {}, 5);
      return h.usedSize / MiB;
    };
    await app.cdp.sendTo(scenery!.sessionId, "HeapProfiler.collectGarbage").catch(() => {});
    const a = await heapOf();
    await Bun.sleep(1000);
    const a2 = await heapOf();
    await app.cdp.sendTo(scenery!.sessionId, "Runtime.evaluate", {
      expression: "globalThis.__witness = Array.from({ length: 2_000_000 }, (_, i) => ({ i, s: 'w' + (i % 97), n: i * 1.5 })); 1",
    });
    const w = await heapOf();
    await app.cdp.sendTo(scenery!.sessionId, "Runtime.evaluate", { expression: "globalThis.__witness = null; 1" });
    console.log(
      `  witness: rest ${a.toFixed(1)} / ${a2.toFixed(1)} MiB (A/A), with 2 M objects ${w.toFixed(1)} MiB (+${(w - a2).toFixed(1)})`,
    );
    await app.stepDone(`A/A ${a.toFixed(0)}/${a2.toFixed(0)} MiB · injected +${(w - a2).toFixed(0)} MiB`);
    expect(Math.abs(a2 - a) / Math.max(a, 1)).toBeLessThan(0.05);
    expect(w - a2).toBeGreaterThan(60);
    expect(fullAt).toBeGreaterThan(0);
  }, 900_000);
});
