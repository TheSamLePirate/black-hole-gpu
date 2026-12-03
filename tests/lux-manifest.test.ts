import { afterEach, expect, test } from "bun:test";
import { CellSource } from "../src/system/building-cells";
import { luxStandInCell } from "../src/system/lux-buildings";
import {
  clearLuxManifestBackoff,
  EMPTY_LUX_MANIFEST,
  fetchLuxCell,
  fetchLuxCellResult,
  getLuxManifest,
  initLuxManifest,
  isLuxManifestLoaded,
  isLuxPackUnpublished,
  LUX_UNPUBLISHED_RETRY_MS,
  LUX_DATA_BASE_DEFAULT,
  luxAirportNetUrl,
  luxCellCurrent,
  luxCellFilename,
  luxCellUrl,
  luxZoneCellUrls,
  resetLuxManifestState,
  setLuxDataBase,
  setLuxManifest,
} from "../src/system/lux-manifest";

const orig = getLuxManifest();
afterEach(() => {
  setLuxDataBase(null);
  resetLuxManifestState();
  setLuxManifest(orig);
});

test("lux-manifest: embedded fallback is empty (0 cells bundled), content-addressed URLs, multi-cell ELLX airportnet in zone (Point B & minor)", async () => {
  // Embedded fallback must contain 0 cells so the national pack (~2400 cells) never enters the JS bundle
  expect(Object.keys(EMPTY_LUX_MANIFEST.buildings).length).toBe(0);
  expect(Object.keys(EMPTY_LUX_MANIFEST.meshes ?? {}).length).toBe(0);
  expect(Object.keys(EMPTY_LUX_MANIFEST.trees).length).toBe(0);

  const file = luxCellFilename(16944, 11194, "A1B2C3D4E5", "kfc");
  expect(file).toBe("16944-11194-a1b2c3d4.kfc");
  setLuxManifest({
    version: 1,
    base: LUX_DATA_BASE_DEFAULT,
    trees: { "16944/11194": { file, hash: "a1b2c3d4", bytes: 42000, count: 1200 } },
    buildings: {},
    structures: {},
    airportNets: {
      ELLX: {
        file: "airportnet-ELLX-199565fc.json",
        cells: ["16948/11165", "16949/11165", "16949/11166", "16950/11164", "16950/11165"],
      },
    },
  });
  expect(luxCellUrl("trees", 16944, 11194)).toBe("https://samlepirate.org/data/lux/trees/16944-11194-a1b2c3d4.kfc");
  expect(luxCellUrl("buildings", 16944, 11194)).toBeNull();
  expect(luxAirportNetUrl("ELLX")).toBe("https://samlepirate.org/data/lux/airportnet-ELLX-199565fc.json");
  setLuxDataBase("http://localhost:4173/data/lux/");
  setLuxManifest(getLuxManifest());
  expect(luxCellUrl("trees", 16944, 11194)).toBe("http://localhost:4173/data/lux/trees/16944-11194-a1b2c3d4.kfc");

  const payload = new Uint8Array([1, 2, 3, 4]).buffer;
  const got = await fetchLuxCell("trees", 16944, 11194, async () => new Response(payload, { status: 200 }));
  expect(got?.byteLength).toBe(4);
  expect(await fetchLuxCell("buildings", 16944, 11194, async () => new Response(null, { status: 404 }))).toBeNull();
  // Zone not covering ELLX: includes cell + manifest.json, NOT airportnet-ELLX
  expect(luxZoneCellUrls([{ x: 16944, y: 11194 }])).toEqual([
    "http://localhost:4173/data/lux/trees/16944-11194-a1b2c3d4.kfc",
    "http://localhost:4173/data/lux/manifest.json",
  ]);
  // Zone covering ANY of ELLX's 5 runway/apron cells (even without 16949/11165): includes airportnet-ELLX-<hash>.json + manifest.json
  expect(luxZoneCellUrls([{ x: 16948, y: 11165 }])).toEqual([
    "http://localhost:4173/data/lux/airportnet-ELLX-199565fc.json",
    "http://localhost:4173/data/lux/manifest.json",
  ]);
});

test("initLuxManifest: retries after failure with backoff, deduplicates concurrent calls, single fetch on success (counter-review #3 blocker #1)", async () => {
  const sampleManifest = {
    version: 1,
    base: LUX_DATA_BASE_DEFAULT,
    trees: {},
    buildings: { "16942/11168": { file: "16942-11168-f5d8d0e1.kbc", hash: "f5d8d0e1", bytes: 4200, count: 100 } },
    structures: {},
  };

  // 1. Positive witness: 1 network failure -> still unloaded; during backoff -> no extra fetch; after backoff -> retries & loads cells
  resetLuxManifestState();
  let calls = 0;
  const flakyFetch = async (url: string) => {
    calls++;
    if (url.endsWith("/manifest.json")) {
      if (calls === 1) throw new TypeError("offline blip");
      return Response.json(sampleManifest);
    }
    return new Response(new Uint8Array([7, 8, 9]).buffer, { status: 200 });
  };
  await initLuxManifest(flakyFetch);
  expect(calls).toBe(1);
  expect(isLuxManifestLoaded()).toBe(false);
  expect(luxCellUrl("buildings", 16942, 11168)).toBeNull();
  // During backoff, another call does not hammer the network
  await initLuxManifest(flakyFetch);
  expect(calls).toBe(1);
  // Once backoff elapses, fetchLuxCell triggers a retry and recovers the cells
  clearLuxManifestBackoff();
  const cellBytes = await fetchLuxCell("buildings", 16942, 11168, flakyFetch);
  expect(isLuxManifestLoaded()).toBe(true);
  expect(cellBytes?.byteLength).toBe(3);
  expect(calls).toBe(3); // 1 failed manifest + 1 recovered manifest + 1 cell fetch

  // 2. Negative witness: success on first try -> only 1 manifest fetch across repeated calls
  resetLuxManifestState();
  let okCalls = 0;
  const okFetch = async () => {
    okCalls++;
    return Response.json(sampleManifest);
  };
  await initLuxManifest(okFetch);
  await initLuxManifest(okFetch);
  await initLuxManifest(okFetch, true);
  expect(okCalls).toBe(1);
  expect(isLuxManifestLoaded()).toBe(true);

  // 3. Concurrent calls -> deduplicated into a single in-flight fetch
  resetLuxManifestState();
  let concurrentCalls = 0;
  const slowFetch = async () => {
    concurrentCalls++;
    await new Promise((r) => setTimeout(r, 15));
    return Response.json(sampleManifest);
  };
  await Promise.all([
    initLuxManifest(slowFetch),
    initLuxManifest(slowFetch),
    initLuxManifest(slowFetch),
    initLuxManifest(slowFetch),
    initLuxManifest(slowFetch),
  ]);
  expect(concurrentCalls).toBe(1);
  expect(isLuxManifestLoaded()).toBe(true);
});

test("fetchLuxCellResult: prevents persistent cache poisoning on transient failures (counter-review #4 blocker #1)", async () => {
  const sampleManifest = {
    version: 1,
    base: LUX_DATA_BASE_DEFAULT,
    trees: {},
    buildings: { "16942/11168": { file: "16942-11168-f5d8d0e1.kbc", hash: "f5d8d0e1", bytes: 4200, count: 100 } },
    structures: {},
  };
  const cache = new Map<string, string>();
  const resolveCell = async (x: number, y: number, fetcher: (u: string, i?: RequestInit) => Promise<Response>) => {
    const k = `${x}/${y}`;
    if (cache.has(k)) return cache.get(k)!;
    const res = await fetchLuxCellResult("buildings", x, y, fetcher);
    if (res.status === "unavailable") throw new Error(res.reason); // must NOT write Overture into cache
    const source = res.status === "ok" ? "LuxBati3D" : "Overture";
    cache.set(k, source);
    return source;
  };

  // Positive witness (+): manifest fails initially -> cell throws "unavailable" (NOT cached as Overture);
  // once manifest recovers, cell resolves to LuxBati3D and cache holds LuxBati3D (never Overture)
  resetLuxManifestState();
  let failManifest = true;
  const flaky = async (url: string) => {
    if (url.endsWith("/manifest.json")) {
      if (failManifest) throw new TypeError("offline");
      return Response.json(sampleManifest);
    }
    return new Response(new Uint8Array([1, 2, 3, 4]).buffer, { status: 200 });
  };
  await expect(resolveCell(16942, 11168, flaky)).rejects.toThrow("manifest not loaded");
  expect(cache.has("16942/11168")).toBe(false);
  // Transient 503 on cell file itself also returns "unavailable" and does NOT poison cache
  failManifest = false;
  clearLuxManifestBackoff();
  const cell503 = async (url: string) =>
    url.endsWith("/manifest.json") ? Response.json(sampleManifest) : new Response("err", { status: 503 });
  await expect(resolveCell(16942, 11168, cell503)).rejects.toThrow("HTTP 503");
  expect(cache.has("16942/11168")).toBe(false);
  // Once cell succeeds, it resolves to LuxBati3D and caches LuxBati3D
  expect(await resolveCell(16942, 11168, flaky)).toBe("LuxBati3D");
  expect(cache.get("16942/11168")).toBe("LuxBati3D");

  // Negative witness (-): manifest IS loaded and cell is NOT published -> returns "absent" and fallback IS cached normally
  expect(await resolveCell(16999, 11199, flaky)).toBe("Overture");
  expect(cache.get("16999/11199")).toBe("Overture");
});

test("pack not published on the host (manifest 404): the other sources stand in, never kept; a 503 is not that; once published, ACT's (3 Dec 2026)", async () => {
  const published = {
    version: 1,
    base: LUX_DATA_BASE_DEFAULT,
    trees: {},
    buildings: { "16942/11168": { file: "16942-11168-f5d8d0e1.kbc", hash: "f5d8d0e1", bytes: 4200, count: 100 } },
    structures: {},
  };
  // (cell-worker.ts's rule, with the real predicate: a building cell kept unless it is a Luxembourg stand-in — luxStandInCell)
  const kept = new Map<string, CellSource>();
  const prepare = async (x: number, y: number, fetcher: (u: string, i?: RequestInit) => Promise<Response>) => {
    const res = await fetchLuxCellResult("buildings", x, y, fetcher);
    if (res.status === "unavailable") throw new Error(res.reason);
    const source = res.status === "ok" ? CellSource.LuxBati3D : CellSource.Overture;
    if (!luxStandInCell(x, y, { source })) kept.set(`${x}/${y}`, source);
    return source;
  };
  let manifestCalls = 0;
  let manifestStatus = 404;
  const host = async (url: string) => {
    if (url.endsWith("/manifest.json")) {
      manifestCalls++;
      return manifestStatus === 200 ? Response.json(published) : new Response("no", { status: manifestStatus });
    }
    return new Response(new Uint8Array([1, 2, 3, 4]).buffer, { status: 200 });
  };

  // (+) 404: unpublished, not a failure — the old town's cell from Overture, shown but NOT kept; a cell in France kept as ever
  resetLuxManifestState();
  await initLuxManifest(host);
  expect(isLuxManifestLoaded()).toBe(false);
  expect(isLuxPackUnpublished()).toBe(true);
  expect((await fetchLuxCellResult("buildings", 16942, 11168, host)).status).toBe("unpublished");
  expect(await prepare(16942, 11168, host)).toBe(CellSource.Overture);
  expect(kept.has("16942/11168")).toBe(false);
  expect(await prepare(16597, 11272, host)).toBe(CellSource.Overture);
  expect(kept.get("16597/11272")).toBe(CellSource.Overture);
  // (not asked again before LUX_UNPUBLISHED_RETRY_MS)
  expect(manifestCalls).toBe(1);
  await initLuxManifest(host);
  expect(manifestCalls).toBe(1);
  expect(LUX_UNPUBLISHED_RETRY_MS).toBeGreaterThanOrEqual(60_000);

  // (+) the pack published later: the next ask loads it, the same cell now ACT's and kept
  manifestStatus = 200;
  clearLuxManifestBackoff();
  expect(await prepare(16942, 11168, host)).toBe(CellSource.LuxBati3D);
  expect(isLuxPackUnpublished()).toBe(false);
  expect(kept.get("16942/11168")).toBe(CellSource.LuxBati3D);

  // (−) a 503 is a failure, not "unpublished": the cell throws (retried by the pool), nothing kept
  resetLuxManifestState();
  kept.clear();
  manifestStatus = 503;
  await initLuxManifest(host);
  expect(isLuxPackUnpublished()).toBe(false);
  await expect(prepare(16942, 11168, host)).rejects.toThrow("manifest not loaded");
  expect(kept.size).toBe(0);

  // the predicate itself: Luxembourg's cell from ACT kept, from another source or unreadable not; abroad always kept
  expect(luxStandInCell(16942, 11168, { source: CellSource.LuxBati3D })).toBe(false);
  expect(luxStandInCell(16942, 11168, { source: CellSource.Overture })).toBe(true);
  expect(luxStandInCell(16942, 11168, null)).toBe(true);
  expect(luxStandInCell(16597, 11272, { source: CellSource.Overture })).toBe(false);
});

test("a cell kept from an earlier pack is not current: its SHA-256 against the manifest's hash (LU-V, 3 Dec 2026)", async () => {
  const bytes = (s: string) => new TextEncoder().encode(s).buffer as ArrayBuffer;
  const sha = async (b: ArrayBuffer) =>
    Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", b)), (v) => v.toString(16).padStart(2, "0")).join("");
  const newer = bytes("KBC1 the pack with its towers"),
    older = bytes("KBC1 the pack before them");
  const h = await sha(newer);
  const entry = { file: `16944-11194-${h.slice(0, 8)}.kbc`, hash: h.slice(0, 16).toUpperCase(), bytes: newer.byteLength };
  // the manifest not loaded (the host down, offline without a zone): the cache stands
  resetLuxManifestState();
  expect(await luxCellCurrent("buildings", 16944, 11194, older)).toBe(true);
  setLuxManifest({ ...EMPTY_LUX_MANIFEST, buildings: { "16944/11194": entry }, meshes: { "16944/11194": entry } });
  // (+) the published file's bytes are current, whatever the hash's case and length
  expect(await luxCellCurrent("buildings", 16944, 11194, newer)).toBe(true);
  expect(await luxCellCurrent("meshes", 16944, 11194, newer)).toBe(true);
  // (−) an earlier pack's bytes under the same key are not
  expect(await luxCellCurrent("buildings", 16944, 11194, older)).toBe(false);
  expect(await luxCellCurrent("meshes", 16944, 11194, older)).toBe(false);
  // a cell the manifest does not hold (a stand-in is never kept; abroad): nothing to compare
  expect(await luxCellCurrent("buildings", 16945, 11194, older)).toBe(true);
  expect(await luxCellCurrent("trees", 16944, 11194, older)).toBe(true);
});
