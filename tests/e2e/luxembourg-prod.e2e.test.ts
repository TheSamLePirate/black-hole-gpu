import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { placeLow } from "./lib/place";

// Earth data: network
// The game IN PRODUCTION over Luxembourg (PLAN-LUXEMBOURG-AAA LU-H): the page served by https://samlepirate.org (E2E_URL, the
// default here), the national pack from its /data/lux/ (the manifest's 3 205 building cells), every tile from the network — no disk
// cache. Over Luxembourg-Ville, Esch-sur-Alzette and Clervaux: `nationalAt === "lux"`, the ACT credit shown (IGN's hidden), the
// raster pipeline's scenery ready with buildings, the building cells (far KBC1, near KBM1) fetched from samlepirate.org/data/lux in
// the page AND its dedicated workers (CDP auto-attach, Network on each session), all 200, none failed, 0 page exception. Shots.
// Steps: 1. the manifest served (200, no-cache, 3 205 cells) · 2–4. each site: placed, frozen, tiles + scenery ready, lux cells
// counted, probe, shot.
// Duration: ~3 min headless on M1 Max (the network's tiles).
// Done when: the three sites pass with lux cells from production and their shots are in E2E_SHOTS (default
// remote-results/luxembourg-prod).

const PROD = (process.env.E2E_URL ??= "https://samlepirate.org/");
const SHOTS = process.env.E2E_SHOTS ?? "remote-results/luxembourg-prod";
const SITES = [
  { key: "ville", label: "Luxembourg-Ville", lat: 49.604, lon: 6.122, alt: 350, hdg: 40 },
  { key: "esch", label: "Esch-sur-Alzette", lat: 49.4958, lon: 5.9806, alt: 300, hdg: 300 },
  { key: "clervaux", label: "Clervaux", lat: 50.0585, lon: 6.0335, alt: 250, hdg: 200 },
];

type LuxHit = { url: string; status: number; where: string; cache: string };

describe.skipIf(!E2E)(`Luxembourg in production (${PROD})`, () => {
  let app: App;
  const exceptions: string[] = [];
  const hits: LuxHit[] = [];
  const failed: string[] = [];
  const lux = (u: string) => u.includes("/data/lux/");
  const kind = (u: string) =>
    /\.kbc\b/.test(u) ? "kbc" : /\.kbm\b/.test(u) ? "kbm" : /\.kfc\b/.test(u) ? "kfc" : /manifest/.test(u) ? "manifest" : "other";

  beforeAll(async () => {
    mkdirSync(SHOTS, { recursive: true });
    app = await App.boot({ width: 1600, height: 1000, hash: "scene=game:artemis", sw: false, tiles: true, earthData: "off" });
    // (the page's requests, and each dedicated worker's — the cell worker fetches the building cells: its own target's network)
    const requests = new Map<string, string>();
    const onResponse = (p: Record<string, unknown>, sid?: string) => {
      const r = p.response as { url: string; status: number; headers: Record<string, string> };
      if (!lux(r.url)) return;
      const h = Object.fromEntries(Object.entries(r.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
      hits.push({ url: r.url, status: r.status, where: sid ? "worker" : "page", cache: h["cache-control"] ?? "" });
    };
    app.cdp.on("Network.requestWillBeSent", (p) => {
      const q = p.request as { url: string };
      if (lux(q.url)) requests.set(String(p.requestId), q.url);
    });
    app.cdp.on("Network.responseReceived", onResponse);
    app.cdp.on("Network.loadingFailed", (p) => {
      const u = requests.get(String(p.requestId));
      if (u && !p.canceled) failed.push(`${u} ${p.errorText}`);
    });
    app.cdp.on("Target.attachedToTarget", (p, _sid) => {
      const sid = String(p.sessionId);
      void app.cdp
        .sendTo(sid, "Network.enable", {})
        .catch(() => {})
        .then(() => app.cdp.sendTo(sid, "Runtime.runIfWaitingForDebugger", {}).catch(() => {}));
    });
    app.cdp.on("Runtime.exceptionThrown", (p, sid) => {
      if (!sid) exceptions.push(JSON.stringify(p).slice(0, 240));
    });
    await app.cdp.send("Network.enable", {});
    await app.cdp.send("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: true, flatten: true });
    await app.js(
      `(() => { __bh.settings.vessel = "f35"; Object.assign(__bh.settings, { traffic: false, weather: "fair", earthClouds: 0, dof: false, earthPipeline: "raster", earthOrtho: true, earthIgnRelief: true, f35AutoProtect: false }); __bh.game.setDate("2026-07-10T10:30:00Z"); return 1; })()`,
    );
    await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
  }, 120_000);

  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("the production pack, then Luxembourg-Ville, Esch and Clervaux from samlepirate.org", async () => {
    app.steps(["manifeste servi", ...SITES.map((s) => s.label)]);

    await app.step("manifeste servi");
    const res = await fetch(new URL("data/lux/manifest.json", PROD));
    const m = (await res.json()) as { base: string; buildings: object; meshes: object; trees: object };
    const manifest = {
      status: res.status,
      cache: res.headers.get("cache-control"),
      base: m.base,
      buildings: Object.keys(m.buildings).length,
      meshes: Object.keys(m.meshes).length,
      trees: Object.keys(m.trees).length,
    };
    console.log("  manifest:", JSON.stringify(manifest));
    expect(manifest.status).toBe(200);
    expect(manifest.cache).toContain("no-cache");
    expect(manifest.base).toBe(new URL("data/lux", PROD).href);
    expect(manifest.buildings).toBe(3205);
    expect(manifest.meshes).toBe(3205);
    await app.stepDone(`${manifest.buildings} cellules bâtiments, ${manifest.trees} arbres`);

    const results: Record<string, unknown>[] = [];
    for (const s of SITES) {
      await app.scenario(`Luxembourg en production · ${s.label}`);
      await app.step(s.label);
      const before = hits.length;
      // (placed and frozen, the relief's fine tiles awaited, placed again on them, level and at its height — lib/place.ts; the frozen
      // renderer advances only touched: the waits below touch it each frame)
      const placed = await placeLow(app, [s.lat, s.lon, s.alt, s.hdg, 120], -12);
      // (the Luxembourg tiles and the scenery's buildings, 90 s at most, what is missing said)
      const ready = await app.js<{ ok: boolean; s: number; diag: string }>(`(async () => {
        const t = __bh.renderer.earthTiles, sc = __bh.renderer.earthScenery, frame = () => new Promise((q) => requestAnimationFrame(q));
        const t0 = performance.now(); let calm = 0, diag = "";
        while (performance.now() - t0 < 90000) {
          const st = sc.stats();
          const ok = t.nationalAt === "lux" && t.orthoPending === 0 && t.finest >= 16 && (st.status === "ready" || st.status === "refreshing") && !st.quick && (st.buildings ?? 0) > 0;
          diag = JSON.stringify({ nat: t.nationalAt, tiles: t.pending, ortho: t.orthoPending, finest: t.finest, status: st.status, quick: st.quick, buildings: st.buildings });
          calm = ok ? calm || performance.now() : 0;
          if (calm && performance.now() - calm > 3000) break;
          __bh.touch(); await frame();
        }
        return { ok: calm > 0, s: Math.round((performance.now() - t0) / 1000), diag };
      })()`);
      console.log(`  ${s.label} placed ${JSON.stringify(placed)} · ready ${ready.ok} in ${ready.s} s ${ready.diag}`);
      if (!ready.ok) throw new Error(`${s.label}: Luxembourg tiles/scenery not ready in 90 s — ${ready.diag}`);
      const probe = await app.js<Record<string, unknown>>(`(() => {
        const t = __bh.renderer.earthTiles, st = __bh.renderer.earthScenery.stats();
        const shown = (id) => { const e = document.querySelector('[data-testid="' + id + '"]'); return !!e && !e.hidden && e.getClientRects().length > 0; };
        return { national: t.nationalAt, finest: t.finest, orthoFinest: t.orthoFinest, creditLux: shown("lux-credit"), creditIgn: shown("ortho-credit"),
          buildings: st.buildings ?? 0, trees: st.trees ?? 0, pipe: __bh.renderer.earthPipelineNow(__bh.settings) };
      })()`);
      await app.js(
        `(() => { Object.assign(__bh.settings, { dynamicResolution: false, earthRasterShading: "every", earthRasterScale: 1, motionBlur: 0 }); return 1; })()`,
      );
      await app.settled(30_000);
      await app.shot(`${SHOTS}/prod-${s.key}.png`);
      await app.js(
        `(() => { Object.assign(__bh.settings, { earthRasterShading: "auto", dynamicResolution: true, earthRasterScale: 0.75, motionBlur: 0.5 }); return 1; })()`,
      );
      const mine = hits.slice(before);
      const byKind: Record<string, number> = {};
      for (const h of mine) byKind[kind(h.url)] = (byKind[kind(h.url)] ?? 0) + 1;
      const r = {
        site: s.label,
        ...probe,
        luxHits: mine.length,
        byKind,
        fromProd: mine.filter((h) => h.url.startsWith(new URL("data/lux/", PROD).href)).length,
        inWorker: mine.filter((h) => h.where === "worker").length,
        non200: mine.filter((h) => h.status !== 200).map((h) => `${h.status} ${h.url}`),
        notImmutable: mine.filter((h) => kind(h.url) !== "manifest" && !h.cache.includes("immutable")).length,
      };
      results.push(r);
      console.log(`  ${s.label}:`, JSON.stringify(r));
      expect(probe.pipe).toBe("raster");
      expect(probe.national).toBe("lux");
      expect(probe.creditLux).toBe(true);
      expect(probe.creditIgn).toBe(false);
      expect(probe.buildings as number).toBeGreaterThan(0);
      await app.stepDone(`${probe.buildings} bâtiments · ${mine.length} fichiers lux (${JSON.stringify(byKind)})`);
    }

    const all = {
      luxHits: hits.length,
      kbc: hits.filter((h) => kind(h.url) === "kbc").length,
      kbm: hits.filter((h) => kind(h.url) === "kbm").length,
      foreign: hits.filter((h) => !h.url.startsWith(new URL("data/lux/", PROD).href)).map((h) => h.url),
      non200: hits.filter((h) => h.status !== 200).map((h) => `${h.status} ${h.url}`),
      failed,
      exceptions,
    };
    console.log("  overall:", JSON.stringify(all));
    expect(all.kbc).toBeGreaterThan(0);
    expect(all.kbm).toBeGreaterThan(0);
    expect(all.foreign).toEqual([]);
    expect(all.non200).toEqual([]);
    expect(all.failed).toEqual([]);
    expect(all.exceptions).toEqual([]);
  }, 600_000);
});
