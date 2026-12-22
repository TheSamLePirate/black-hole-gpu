import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { placeLow } from "./lib/place";

// Earth data: network
// probe-perf — U0 of docs/ANALYSE-USINE-DONNEES-2026-12-22.md (Sam, 22 Dec 2026: « fais la mesure U0 »): what the PREPARED cells
// bring. The game in production (https://samlepirate.org, E2E_URL) arrives over Luxembourg-Ville twice WITH its national pack
// (samlepirate.org/data/lux: the building, near-mesh and tree cells made once on the server) and twice WITHOUT it (the page's
// /data/lux/manifest.json answered 404 on the page and its workers: the pack « unpublished », the client makes its cells itself
// from Overture, OSM and the live COG canopy — src/system/lux-manifest.ts), alternating, each boot a fresh Chrome profile (cold
// caches, as a first visit), every tile from the network (U0_EARTH=on: the tiles from the e2e's disk, the client's assembly alone). From the arrival: the time to the scenery ready (lux relief and ortho
// in, scenery ready with buildings — the orthophotos timed apart: the pack does not touch them), then to the scene complete (also the four cell pools idle, the near cells all resident);
// requests and bytes by host (page and its workers, CDP auto-attach); the cell pools' worker time (`counts.ms`) and cells made;
// the page's memory (measureUserAgentSpecificMemory, workers included, else the JS heap). Witnesses: the lever acts (no lux cell
// fetched without the pack and the manifest seen refused, some with it — positive), and each variant run twice (A/A — the noise beside the A/B).
// Steps: per run (pack, sans paquet, pack, sans paquet): boot · placed over Luxembourg-Ville · ready · complete · probe · shot.
// Duration: ~13–20 min headed on M1 Max (four cold arrivals, each: placement ≤ 90 s, then the measure ≤ 240 s).
// Done when: the four runs reach « ready », the lever's witness holds, results.json and the shots are in E2E_SHOTS (default
// remote-results/u0-lux-pack).

const PROD = (process.env.E2E_URL ??= "https://samlepirate.org/");
const SHOTS = process.env.E2E_SHOTS ?? `remote-results/u0-lux-pack${process.env.U0_EARTH === "on" ? "-disk" : ""}`;
const SITE = { label: "Luxembourg-Ville", lat: 49.604, lon: 6.122, alt: 350, hdg: 40 };
const RUNS: ("pack" | "nopack")[] = (process.env.U0_RUNS ?? "pack,nopack,pack,nopack").split(",") as ("pack" | "nopack")[];
// (the measure's cap, counted from the placement's end: placeLow waits up to 90 s for the relief — over Luxembourg with geoportail.lu
// unreachable (22 Dec 2026) it took them all, and a cap counted from its start left 90 s to measure)
const CAP_MS = 240_000;

// (U0_EARTH=on: the e2e's Earth data from the disk — the tiles kept there, the pack's cells still from samlepirate.org: what is left is
// the client's own assembly, beside the network's series; off by default, every tile from the network)
const EARTH: "on" | "off" = process.env.U0_EARTH === "on" ? "on" : "off";
// (the pack refused at its root: /data/lux/manifest.json answered 404 — a host with no pack published — by the Earth cache's Fetch
// interception, set before the page's first navigation on the page AND each of its workers: the cell worker loads the manifest with
// its own fetch (lux-manifest.ts), which a page init script never sees — found by this file's negative witness on 22 Dec 2026: 1 411
// lux cells fetched « without » the pack)
const MANIFEST = "/data/lux/manifest.json";

type Net = { host: string; bytes: number; lux: boolean; cell: boolean; worker: boolean };

describe.skipIf(!E2E)(`U0 — Luxembourg with and without its prepared cells (${PROD})`, () => {
  let app: App | null = null;
  const results: Record<string, unknown>[] = [];

  afterAll(() => {
    app?.close();
    stopServer();
    mkdirSync(SHOTS, { recursive: true });
    writeFileSync(`${SHOTS}/results.json`, JSON.stringify({ site: SITE, prod: PROD, at: new Date().toISOString(), results }, null, 2));
  });

  test(`four cold arrivals over ${SITE.label}: ${RUNS.join(", ")}`, async () => {
    mkdirSync(SHOTS, { recursive: true });
    for (const [i, variant] of RUNS.entries()) {
      const name = `${i + 1}-${variant}`;
      app = await App.boot({
        width: 1600,
        height: 1000,
        hash: "scene=game:artemis",
        sw: false,
        tiles: true,
        earthData: EARTH,
        earthRefuse: variant === "nopack" ? [MANIFEST] : undefined,
      });
      const a = app;
      if (i === 0) a.steps(RUNS.map((v, k) => `${k + 1}. ${v === "pack" ? "avec le paquet" : "sans le paquet"}`));
      await a.scenario(`U0 · ${name}`);
      await a.step(`${i + 1}. ${variant === "pack" ? "avec le paquet" : "sans le paquet"}`);

      // (every response of the page and of its dedicated workers: host, bytes on the wire, lux or not)
      const urls = new Map<string, { url: string; worker: boolean }>();
      const net: Net[] = [];
      const exceptions: string[] = [];
      const key = (p: Record<string, unknown>, sid?: string) => `${sid ?? "page"}:${String(p.requestId)}`;
      a.cdp.on("Network.requestWillBeSent", (p, sid) => {
        urls.set(key(p, sid), { url: (p.request as { url: string }).url, worker: !!sid });
      });
      a.cdp.on("Network.loadingFinished", (p, sid) => {
        const r = urls.get(key(p, sid));
        if (!r || r.url.startsWith("data:") || r.url.startsWith("blob:")) return;
        let host = "other";
        try {
          host = new URL(r.url).hostname;
        } catch {}
        const lux = r.url.includes("/data/lux/");
        net.push({
          host,
          bytes: Number(p.encodedDataLength ?? 0),
          lux,
          cell: lux && /\.(kbc|kbm|kfc|ksc)\b/.test(r.url),
          worker: r.worker,
        });
      });
      a.cdp.on("Target.attachedToTarget", (p) => {
        const sid = String(p.sessionId);
        void a.cdp
          .sendTo(sid, "Network.enable", {})
          .catch(() => {})
          .then(() => a.cdp.sendTo(sid, "Runtime.runIfWaitingForDebugger", {}).catch(() => {}));
      });
      a.cdp.on("Runtime.exceptionThrown", (p, sid) => {
        if (!sid) exceptions.push(JSON.stringify(p).slice(0, 240));
      });
      await a.cdp.send("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: true, flatten: true });
      await a.js(
        `(() => { __bh.settings.vessel = "f35"; Object.assign(__bh.settings, { traffic: false, weather: "fair", earthClouds: 0, dof: false, earthPipeline: "raster", earthOrtho: true, earthIgnRelief: true, f35AutoProtect: false }); __bh.game.setDate("2026-07-10T10:30:00Z"); return 1; })()`,
      );
      await a.waitFor(`__bh.fleet.active === "f35"`, 30_000);
      // (what the boot itself fetched, apart from the arrival's)
      const bootReq = net.length;

      const t0 = Date.now();
      const placed = await placeLow(a, [SITE.lat, SITE.lon, SITE.alt, SITE.hdg, 120], -12);
      const placeS = (Date.now() - t0) / 1000;
      // (ready: the lux relief and ortho in, the scenery ready with buildings; complete: also the four cell pools idle and the near
      // cells all resident — each held 3 s; the times from the arrival's start, the page's clock offset by the placement's)
      const w = await a.js<{
        ready: number | null;
        complete: number | null;
        orthoIn: number | null;
        orthoPending: number;
        diag: string;
      }>(`(async () => {
        const R = __bh.renderer, t = R.earthTiles, sc = R.earthScenery, S = __bh.sys, frame = () => new Promise((q) => requestAnimationFrame(q));
        const t0 = performance.now() - ${Math.round(placeS * 1000)};
        let ready = null, complete = null, orthoIn = null, rc = 0, cc = 0, diag = "";
        const idle = (p) => { const s = p.stats(); return s.queued === 0 && s.running === 0; };
        while (performance.now() - t0 < ${Math.round(placeS * 1000) + CAP_MS}) {
          const st = sc.stats(), nc = R.nearCells?.();
          // (the orthophotos apart: the same in both variants, the pack does not touch them — their time noted on its own)
          const r = t.nationalAt === "lux" && t.pending === 0 && t.finest >= 16 && st.status === "ready" && !st.quick && (st.buildings ?? 0) > 0;
          if (orthoIn === null && t.orthoPending === 0 && t.finest >= 16) orthoIn = (performance.now() - t0) / 1000;
          const pools = [S.cells, S.meshes, S.forests, S.streets].every(idle);
          const c = r && pools && (!nc || nc.missing === 0);
          diag = JSON.stringify({ nat: t.nationalAt, tiles: t.pending, ortho: t.orthoPending, finest: t.finest, status: st.status, quick: st.quick, b: st.buildings,
            cells: S.cells.stats(), meshes: S.meshes.stats(), forests: S.forests.stats(), streets: S.streets.stats(), near: nc && { wanted: nc.wanted, missing: nc.missing } });
          rc = r ? rc || performance.now() : 0;
          cc = c ? cc || performance.now() : 0;
          if (rc && ready === null && performance.now() - rc > 3000) ready = (rc - t0) / 1000;
          if (cc && complete === null && performance.now() - cc > 3000) { complete = (cc - t0) / 1000; break; }
          __bh.touch(); await frame();
        }
        return { ready, complete, orthoIn, orthoPending: t.orthoPending, diag };
      })()`);
      console.log(`  ${name}: placed ${JSON.stringify(placed)} in ${placeS.toFixed(1)} s · ready ${w.ready} s · complete ${w.complete} s`);
      if (w.complete === null) console.log(`  ${name}: not complete ${CAP_MS / 1000} s after the placement — ${w.diag}`);

      const probe = await a.js<Record<string, unknown>>(`(async () => {
        const R = __bh.renderer, st = R.earthScenery.stats(), S = __bh.sys, nc = R.nearCells?.();
        const pool = (p) => { const s = p.stats(); return { prepared: s.prepared, cached: s.cached, failed: s.failed, ms: Math.round(s.ms) }; };
        let mem = null, memKind = "";
        try { if (crossOriginIsolated && performance.measureUserAgentSpecificMemory) { mem = (await performance.measureUserAgentSpecificMemory()).bytes; memKind = "uasm (page + workers)"; } } catch {}
        if (mem === null && performance.memory) { mem = performance.memory.usedJSHeapSize; memKind = "js heap (page)"; }
        return { buildings: st.buildings ?? 0, trees: st.trees ?? 0, near: nc && { cells: nc.cells, buildings: nc.buildings, triangles: nc.triangles },
          pools: { cells: pool(S.cells), meshes: pool(S.meshes), forests: pool(S.forests), streets: pool(S.streets) }, mem, memKind };
      })()`);
      await a.settled(30_000);
      await a.shot(`${SHOTS}/${name}.png`);

      const arrival = net.slice(bootReq);
      const byHost: Record<string, { n: number; mb: number }> = {};
      for (const n of arrival) {
        const h = (byHost[n.host] ??= { n: 0, mb: 0 });
        h.n++;
        h.mb += n.bytes / 2 ** 20;
      }
      for (const h of Object.values(byHost)) h.mb = Math.round(h.mb * 100) / 100;
      const r = {
        run: name,
        variant,
        placeS: Math.round(placeS * 10) / 10,
        readyS: w.ready,
        completeS: w.complete,
        orthoInS: w.orthoIn,
        orthoPendingEnd: w.orthoPending,
        notComplete: w.complete === null ? w.diag : undefined,
        requests: arrival.length,
        mb: Math.round((arrival.reduce((s, n) => s + n.bytes, 0) / 2 ** 20) * 100) / 100,
        luxCells: arrival.filter((n) => n.cell).length,
        luxMb: Math.round((arrival.filter((n) => n.lux).reduce((s, n) => s + n.bytes, 0) / 2 ** 20) * 100) / 100,
        inWorkers: arrival.filter((n) => n.worker).length,
        byHost,
        ...probe,
        earth: EARTH,
        manifestRefused: a.earth?.counts.refused ?? 0,
        fromDisk: a.earth
          ? { hits: a.earth.counts.hits, hitMb: +(a.earth.counts.hitBytes / 1e6).toFixed(1), misses: a.earth.counts.misses }
          : null,
        exceptions,
      };
      results.push(r);
      console.log(`  ${name}:`, JSON.stringify(r));
      // (the lever's witness: the pack's cells fetched with it, none without it)
      await a.stepDone(
        `prêt ${w.ready} s · complet ${w.complete ?? `> ${Math.round(placeS) + CAP_MS / 1000}`} s · ${r.requests} requêtes, ${r.mb} Mo · cellules lux ${r.luxCells}`,
      );
      a.close();
      app = null;
    }
    // (the verdicts at the end: a run not ready does not stop the others — each one's state is in results.json)
    type Run = { run: string; variant: string; luxCells: number; manifestRefused: number; readyS: number | null; exceptions: string[] };
    for (const r of results as Run[]) {
      console.log(`  verdict ${r.run}: lux cells ${r.luxCells}, manifest refused ${r.manifestRefused}×, ready ${r.readyS}`);
      if (r.variant === "pack") expect(r.luxCells).toBeGreaterThan(0);
      else {
        expect(r.manifestRefused).toBeGreaterThan(0);
        expect(r.luxCells).toBe(0);
      }
      expect(r.readyS).not.toBeNull();
      expect(r.exceptions).toEqual([]);
    }
  }, 1_500_000);
});
