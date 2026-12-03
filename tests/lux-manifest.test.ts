import { afterEach, expect, test } from "bun:test";
import {
  clearLuxManifestBackoff,
  EMPTY_LUX_MANIFEST,
  fetchLuxCell,
  getLuxManifest,
  initLuxManifest,
  isLuxManifestLoaded,
  LUX_DATA_BASE_DEFAULT,
  luxAirportNetUrl,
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
