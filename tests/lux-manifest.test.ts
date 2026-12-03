import { afterEach, expect, test } from "bun:test";
import {
  EMPTY_LUX_MANIFEST,
  fetchLuxCell,
  getLuxManifest,
  LUX_AIRPORT_CELLS,
  LUX_DATA_BASE_DEFAULT,
  luxCellFilename,
  luxCellUrl,
  luxZoneCellUrls,
  setLuxDataBase,
  setLuxManifest,
} from "../src/system/lux-manifest";

const orig = getLuxManifest();
afterEach(() => {
  setLuxDataBase(null);
  setLuxManifest(orig);
});

test("lux-manifest: embedded fallback is empty (0 cells bundled), content-addressed URLs, ELLX airportnet in zone (Point B)", async () => {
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
    airportNets: { ELLX: "airportnet-ELLX-199565fc.json" },
  });
  expect(luxCellUrl("trees", 16944, 11194)).toBe("https://samlepirate.org/data/lux/trees/16944-11194-a1b2c3d4.kfc");
  expect(luxCellUrl("buildings", 16944, 11194)).toBeNull();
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
  // Zone covering ELLX: includes airportnet-ELLX-<hash>.json + manifest.json
  expect(luxZoneCellUrls([LUX_AIRPORT_CELLS.ELLX!])).toEqual([
    "http://localhost:4173/data/lux/airportnet-ELLX-199565fc.json",
    "http://localhost:4173/data/lux/manifest.json",
  ]);
});
