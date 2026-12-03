import { expect, test } from "bun:test";
import {
  IGN,
  LUX,
  MAPTERHORN_EUROPE,
  NATIONAL,
  NATIONAL_BOX,
  nationalBoxNear,
  ORTHO_FIT,
  orthoColour,
  USA,
} from "../src/system/earth-tiles";
import { inIgnBox } from "../src/system/ign-canopy";
import {
  insideOutline,
  inTileRanges,
  isLuxWinterDate,
  LUX_FIT,
  LUX_WINTER_FIT,
  luxOrthoUrl,
  luxTerrainLevel,
  luxTerrainUrl,
  meshSuspect,
  SWISS_FIT,
  SWISSTOPO,
  setLuxWinter,
  sourceAt,
  sourcesBox,
  swissTerrainLevel,
  swissimageUrl,
  tileSource,
} from "../src/system/national";
import { LIECHTENSTEIN, SWITZERLAND } from "../src/system/national-borders";
import { decodeQuantizedMesh, drawMeshes, geodeticTileBox, geodeticTilesOver } from "../src/system/quantized-mesh";

/** a quantized-mesh tile's bytes (the header's heights' range, the vertices zig-zag delta coded, 16-bit HWM indices) */
function encodeMesh(u: number[], v: number[], h: number[], minH: number, maxH: number, tri: number[]): ArrayBuffer {
  const n = u.length;
  const buf = new ArrayBuffer(92 + 6 * n + 4 + 2 * tri.length);
  const dv = new DataView(buf);
  dv.setFloat32(24, minH, true);
  dv.setFloat32(28, maxH, true);
  dv.setUint32(88, n, true);
  let o = 92;
  for (const arr of [u, v, h.map((x) => Math.round(((x - minH) / (maxH - minH)) * 32767))]) {
    let prev = 0;
    for (const a of arr) {
      const d = a - prev;
      prev = a;
      dv.setUint16(o, ((d << 1) ^ (d >> 31)) & 0xffff, true);
      o += 2;
    }
  }
  dv.setUint32(o, tri.length / 3, true);
  o += 4;
  let top = 0;
  for (const i of tri) {
    const code = top - i;
    dv.setUint16(o, code, true);
    o += 2;
    if (code === 0) top++;
  }
  return buf;
}

test("geodetic tiles: level g's 180 / 2^g degrees, row 0 the south; a box's tiles", () => {
  expect(geodeticTileBox(0, 0, 0)).toEqual([-180, -90, 0, 90]);
  expect(geodeticTileBox(0, 1, 0)).toEqual([0, -90, 180, 90]);
  const [x, y] = [Math.floor(((7.9625 + 180) / 360) * 2 ** 17), Math.floor(((46.5367 + 90) / 180) * 2 ** 16)];
  expect(geodeticTilesOver(16, 7.9625, 46.5367, 7.9625001, 46.5367001)).toEqual([[x, y]]);
  // (a Web Mercator z 16 tile at 46.5°: one or two of level 15 under it — its terrain level)
  expect(swissTerrainLevel(16)).toBe(15);
  expect(swissTerrainLevel(18)).toBe(17);
  // (its longitudes the same boundaries: one across, one or two down)
  const n = 2 ** 16,
    mx = Math.floor(((7.9625 + 180) / 360) * n),
    my = Math.floor(((1 - Math.asinh(Math.tan(46.5367 * (Math.PI / 180))) / Math.PI) / 2) * n);
  const lat = (t: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * t) / n))) * 180) / Math.PI;
  const t = geodeticTilesOver(15, (mx / n) * 360 - 180, lat(my + 1), ((mx + 1) / n) * 360 - 180, lat(my));
  expect(new Set(t.map((v) => v[0])).size).toBe(1);
  expect(t.length).toBeGreaterThanOrEqual(1);
  expect(t.length).toBeLessThanOrEqual(2);
});

test("a quantized mesh decoded: its vertices on its box, its heights in their range, its triangles' indices", () => {
  const box: [number, number, number, number] = [7, 46, 7.01, 46.01];
  // (two corners, the middle, the other two corners — first used in that order, as the indices' high-water mark wants —;
  // four triangles round the middle)
  const u = [0, 32767, 16384, 32767, 0],
    v = [0, 0, 16384, 32767, 32767],
    h = [1000, 1100, 1300, 1200, 1100];
  const tri = [0, 1, 2, 1, 3, 2, 3, 4, 2, 4, 0, 2];
  const m = decodeQuantizedMesh(encodeMesh(u, v, h, 1000, 1300, tri), box);
  expect(m.lon[1]).toBeCloseTo(7.01, 9);
  expect(m.lat[3]).toBeCloseTo(46.01, 9);
  expect(m.lon[2]).toBeCloseTo(7.005, 6);
  expect(m.h[2]).toBeCloseTo(1300, 1);
  expect(m.h[3]).toBeCloseTo(1200, 1);
  expect(Array.from(m.tri)).toEqual(tri);
});

test("meshes drawn into a grid: each cell its triangle's height at its centre — a plane exact, a peak's top, no hole", () => {
  const box: [number, number, number, number] = [7, 46, 7.01, 46.01];
  // (a plane: h = 1000 + 100 u′ + 200 v′ over the box's fractions)
  const plane = (fu: number, fv: number) => 1000 + 100 * fu + 200 * fv;
  const u = [0, 32767, 16384, 32767, 0],
    v = [0, 0, 16384, 32767, 32767];
  const h = u.map((a, i) => plane(a / 32767, v[i]! / 32767));
  const m = decodeQuantizedMesh(encodeMesh(u, v, h, 1000, 1300, [0, 1, 2, 1, 3, 2, 3, 4, 2, 4, 0, 2]), box);
  const n = 16;
  // (row 0 the north)
  const cell = (lon: number, lat: number): [number, number] => [((lon - box[0]) / 0.01) * n, ((box[3] - lat) / 0.01) * n];
  const g = drawMeshes([m], n, cell);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const fu = (i + 0.5) / n,
        fv = 1 - (j + 0.5) / n;
      expect(g[j * n + i]).toBeCloseTo(plane(fu, fv), 0);
    }
});

test("the national sources: Switzerland swisstopo's though the IGN's box holds it, France the IGN's, the rest none", () => {
  expect(sourceAt(NATIONAL, 46.5367, 7.9625)?.id).toBe("swisstopo"); // the Jungfrau
  expect(sourceAt(NATIONAL, 46.2, 6.15)?.id).toBe("swisstopo"); // Geneva
  expect(sourceAt(NATIONAL, 47.14, 9.52)?.id).toBe("swisstopo"); // Vaduz
  expect(sourceAt(NATIONAL, 45.9237, 6.8694)?.id).toBe("ign"); // Chamonix
  expect(sourceAt(NATIONAL, 48.85, 2.35)?.id).toBe("ign"); // Paris
  // (elsewhere in Europe, Japan, New Zealand: Mapterhorn's relief alone — lot E —, no orthophotos)
  expect(sourceAt(NATIONAL, 52.37, 4.9)?.id).toBe("mapterhorn"); // Amsterdam
  expect(sourceAt(NATIONAL, 52.37, 4.9)?.orthoUrl).toBeNull();
  expect(sourceAt(NATIONAL, 35.36, 138.73)?.id).toBe("mapterhorn"); // Fuji
  expect(sourceAt(NATIONAL, -43.6, 170.14)?.id).toBe("mapterhorn"); // Aoraki
  expect(sourceAt(NATIONAL, -3.07, 37.35)).toBeNull(); // Kilimanjaro: the global data's
  // (the photographs' box: the sources with orthophotos only — not all Europe)
  expect(nationalBoxNear(52.37, 4.9, true)?.west).toBe(IGN.box.west);
  expect(nationalBoxNear(60.0, 25.0, true)).toBeNull(); // Helsinki
  expect(insideOutline(46.95, 7.45, SWITZERLAND)).toBe(true);
  expect(insideOutline(47.75, 7.34, SWITZERLAND)).toBe(false); // Mulhouse
  expect(insideOutline(47.14, 9.52, LIECHTENSTEIN)).toBe(true);
  // (a tile by its centre's)
  const z = 14,
    n = 2 ** z,
    D = Math.PI / 180;
  const x = Math.floor(((7.45 + 180) / 360) * n),
    y = Math.floor(((1 - Math.asinh(Math.tan(46.95 * D)) / Math.PI) / 2) * n);
  expect(tileSource(NATIONAL, n, x, y)?.id).toBe("swisstopo");
  // (their boxes as one: the tracer's)
  expect(NATIONAL_BOX).toEqual(sourcesBox(NATIONAL));
  expect(NATIONAL_BOX.east).toBe(179); // (New Zealand's Mapterhorn box)
  expect(NATIONAL_BOX.west).toBe(USA.box.west);
  // (the tracer's box: the sources near the camera only — not California to Switzerland)
  expect(nationalBoxNear(48.85, 2.35, true)?.west).toBe(IGN.box.west);
  expect(nationalBoxNear(48.85, 2.35)?.west).toBe(MAPTERHORN_EUROPE.box.west);
  expect(nationalBoxNear(40, -105)?.east).toBe(USA.box.east);
  expect(nationalBoxNear(30, -40)).toBeNull();
  // (the USA: the contiguous states, not Canada nor Mexico)
  expect(sourceAt(NATIONAL, 40.015, -105.27)?.id).toBe("usa"); // Boulder
  expect(sourceAt(NATIONAL, 36.1, -112.11)?.id).toBe("usa"); // the Grand Canyon
  expect(sourceAt(NATIONAL, 43.65, -79.38)).toBeNull(); // Toronto
  expect(sourceAt(NATIONAL, 31.69, -106.42)).toBeNull(); // Ciudad Juárez
  expect(sourceAt(NATIONAL, 49.28, -123.12)).toBeNull(); // Vancouver
  // (the scenery's IGN survey — its canopy, the BD TOPO — not asked over Switzerland or Luxembourg)
  expect(inIgnBox(45.92, 6.87)).toBe(true);
  expect(inIgnBox(46.95, 7.45)).toBe(false);
  expect(inIgnBox(49.6117, 6.1319)).toBe(false); // Luxembourg-Ville
  expect(inIgnBox(50.0547, 6.0314)).toBe(false); // Clervaux
  expect(inIgnBox(49.3579, 6.1681)).toBe(true); // Thionville
  // (Luxembourg: its own national source before IGN — PLAN-LUXEMBOURG-AAA LU-0)
  expect(sourceAt(NATIONAL, 49.6117, 6.1319)?.id).toBe("lux"); // Luxembourg-Ville
  expect(sourceAt(NATIONAL, 49.6233, 6.2044)?.id).toBe("lux"); // ELLX
  expect(sourceAt(NATIONAL, 50.0547, 6.0314)?.id).toBe("lux"); // Clervaux
  expect(sourceAt(NATIONAL, 49.4958, 5.9806)?.id).toBe("lux"); // Esch-sur-Alzette
  expect(sourceAt(NATIONAL, 49.4706, 6.3653)?.id).toBe("lux"); // Schengen
  expect(sourceAt(NATIONAL, 49.3579, 6.1681)?.id).toBe("ign"); // Thionville (FR)
  expect(sourceAt(NATIONAL, 49.1193, 6.1757)?.id).toBe("ign"); // Metz (FR)
  expect(sourceAt(NATIONAL, 49.4733, 5.9553)?.id).toBe("ign"); // Audun-le-Tiche (FR)
});

test("SWISSIMAGE: its WMTS in Web Mercator; its colours fitted as the IGN's, near them", () => {
  expect(swissimageUrl(17, 68434, 46289)).toBe(
    "https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.swissimage/default/current/3857/17/68434/46289.jpeg",
  );
  expect(SWISSTOPO.fit).toBe(SWISS_FIT);
  // (a field, a white roof: graded within a few levels of the IGN's)
  for (const [r, g, bl] of [
    [90, 120, 60],
    [255, 255, 255],
  ]) {
    const a = orthoColour(r!, g!, bl!, SWISS_FIT),
      b = orthoColour(r!, g!, bl!, ORTHO_FIT);
    for (let c = 0; c < 3; c++) expect(Math.abs(a[c]! - b[c]!)).toBeLessThan(12);
  }
});

test("ACT Luxembourg ortho_latest & seasonal ortho_2025_winter (LU-1 / LU-8)", () => {
  setLuxWinter(false);
  expect(luxOrthoUrl(18, 135539, 89552)).toBe(
    "https://wmts1.geoportail.lu/opendata/wmts/ortho_latest/GLOBAL_WEBMERCATOR_4_V3/18/135539/89552.jpeg",
  );
  expect(LUX.orthoUrl?.(18, 135539, 89552)).toBe(luxOrthoUrl(18, 135539, 89552, false));
  expect(LUX.fit).toBe(LUX_FIT);
  expect(LUX.orthoZ1).toBe(18);
  expect(isLuxWinterDate(new Date("2026-07-10T10:30:00Z"))).toBe(false);
  expect(isLuxWinterDate(new Date("2026-01-15T10:30:00Z"))).toBe(true);
  expect(isLuxWinterDate(new Date("2026-12-20T10:30:00Z"))).toBe(true);
  setLuxWinter(true);
  expect(LUX.orthoUrl?.(18, 135539, 89552)).toBe(
    "https://wmts1.geoportail.lu/opendata/wmts/ortho_2025_winter/GLOBAL_WEBMERCATOR_4_V3/18/135539/89552.jpeg",
  );
  expect(LUX.fit).toBe(LUX_WINTER_FIT);
  setLuxWinter(false);
  const [wr, wg, wb] = orthoColour(255, 255, 255, LUX_FIT);
  expect(wr).toBeGreaterThan(220);
  expect(wg).toBeGreaterThan(220);
  expect(wb).toBeGreaterThan(220);
});

test("ACT Luxembourg LiDAR 2024 quantized-mesh: level mapping, available ranges, sanity guard, heightUrls (LU-2)", () => {
  expect(luxTerrainLevel(11)).toBe(11);
  expect(luxTerrainLevel(15)).toBe(15);
  expect(luxTerrainLevel(17)).toBe(17);
  expect(luxTerrainLevel(18)).toBe(17);
  expect(luxTerrainUrl(15, 33889, 25410, "1.test")).toBe(
    "https://acts3.geoportail.lu/3d-data/3d-tiles/ACT2024_LiDAR_Terrain/15/33889/25410.terrain?v=1.test",
  );
  const avail = [[], [{ startX: 2, endX: 2, startY: 1, endY: 1 }]];
  expect(inTileRanges(avail, 1, 2, 1)).toBe(true);
  expect(inTileRanges(avail, 1, 3, 1)).toBe(false);
  expect(inTileRanges(avail, 2, 0, 0)).toBe(false);
  expect(inTileRanges(null, 15, 0, 0)).toBe(true);
  // (sanity guard: clean mesh matches coarse, aberrant mesh > 60 m off is rejected)
  const goodH = new Float32Array(256 * 256).fill(300);
  const badH = new Float32Array(256 * 256).fill(0);
  const coarse = new Float32Array(16 * 16).fill(295);
  expect(meshSuspect(goodH, coarse)).toBe(false);
  expect(meshSuspect(badH, coarse)).toBe(true);
  // (heightUrls includes both ACT .terrain meshes and Mapterhorn fallback)
  const urls = LUX.heightUrls(15, 16944, 11194, false);
  expect(urls.some((u) => u.includes("ACT2024_LiDAR_Terrain") && u.endsWith(".terrain?v=" + u.split("?v=")[1]))).toBe(true);
  expect(urls.some((u) => u.includes("tiles.mapterhorn.com"))).toBe(true);
});

test("the USGS imagery's colours: its table per channel brings its typical ground to EOX's (usa-colour.ts)", async () => {
  const { USA_FIT } = await import("../src/system/earth-tiles");
  expect(USA_FIT.lut?.length).toBe(768);
  // (monotone per channel, a white still bright)
  for (let c = 0; c < 3; c++)
    for (let v = 1; v < 256; v++) expect(USA_FIT.lut![c * 256 + v]!).toBeGreaterThanOrEqual(USA_FIT.lut![c * 256 + v - 1]!);
  // (a USGS field's mid green — ~ (106, 112, 98) — darker and greener, as EOX's: ~ (69, 68, 39) on average)
  const [r, g, b] = orthoColour(106, 112, 98, USA_FIT);
  expect(g).toBeGreaterThan(b);
  expect(r).toBeLessThan(95);
  expect(b).toBeLessThan(r);
  expect(orthoColour(250, 250, 250, USA_FIT)[1]).toBeGreaterThan(180);
});

test("ACT Luxembourg LiDAR terrain resilience: tile abort never disables source; transient layer.json failure retries (review #2)", async () => {
  const { MeshTerrain, loadLuxLayerJson, resetLuxLayerState } = await import("../src/system/national");
  // Positive witness 1: first tile aborts -> ready() is NOT aborted and source stays enabled
  let readyCalls = 0;
  const terrain = new MeshTerrain({
    url: () => null,
    level: (z) => z,
    ready: async () => {
      readyCalls++;
      return true;
    },
    maxFailures: 3,
  });
  const ac = new AbortController();
  ac.abort();
  expect(await terrain.heights(15, 16944, 11194, ac.signal)).toBeNull();
  expect(terrain.disabled).toBe(false);
  expect(readyCalls).toBe(0);

  // Positive witness 2: transient ready() failures do not disable until maxFailures consecutive refusals
  let attempt = 0;
  const flaky = new MeshTerrain({
    url: () => null,
    level: (z) => z,
    ready: async () => ++attempt >= 3,
    maxFailures: 3,
  });
  const okAc = new AbortController();
  expect(await flaky.heights(15, 16944, 11194, okAc.signal)).toBeNull();
  expect(flaky.disabled).toBe(false);
  expect(await flaky.heights(15, 16944, 11194, okAc.signal)).toBeNull();
  expect(flaky.disabled).toBe(false);
  // 3rd call succeeds in ready() -> source stays active
  await flaky.heights(15, 16944, 11194, okAc.signal);
  expect(flaky.disabled).toBe(false);

  // Positive witness 3: loadLuxLayerJson retries after a transient failure and succeeds once server responds
  resetLuxLayerState();
  let calls = 0;
  const mockFetch = (async () => {
    calls++;
    if (calls === 1) return new Response("err", { status: 503 });
    return Response.json({ version: "1.retry-ok", available: [] });
  }) as unknown as typeof fetch;
  expect(await loadLuxLayerJson(mockFetch)).toBe(false);
  resetLuxLayerState(); // clear backoff window for instant unit test
  expect(await loadLuxLayerJson(mockFetch)).toBe(true);
  resetLuxLayerState();
});

test("ACT Luxembourg LiDAR terrain backoff & refusal circuit-breaker (counter-review blocker #1)", async () => {
  const { MeshTerrain, clearLuxLayerBackoff, loadLuxLayerJson, luxLayerRefused, resetLuxLayerState } = await import(
    "../src/system/national"
  );
  resetLuxLayerState();

  // Positive witness: 1 network blip + 12 concurrent tile bursts during backoff -> only 1 layer.json fetch, source stays active
  let blipFetches = 0;
  const blipFetch = (async () => {
    blipFetches++;
    throw new TypeError("blip");
  }) as unknown as typeof fetch;
  const tBlip = new MeshTerrain({
    url: () => null,
    level: (z) => z,
    ready: () => loadLuxLayerJson(blipFetch),
    isRefused: luxLayerRefused,
    maxFailures: 6,
  });
  await Promise.all(Array.from({ length: 12 }, (_, i) => tBlip.heights(15, 17000 + i, 11200, new AbortController().signal)));
  expect(blipFetches).toBe(1);
  expect(tBlip.disabled).toBe(false);
  expect(luxLayerRefused()).toBe(false);

  // Even 10 repeated network blips never permanently disable the source
  for (let k = 0; k < 10; k++) {
    clearLuxLayerBackoff();
    await tBlip.heights(15, 17000 + k, 11200, new AbortController().signal);
  }
  expect(tBlip.disabled).toBe(false);

  // 6 repeated HTTP 503 transient outages back off (up to 5 min) but NEVER permanently disable the source
  resetLuxLayerState();
  const outageFetch = (async () => new Response("unavailable", { status: 503 })) as unknown as typeof fetch;
  const tOutage = new MeshTerrain({
    url: () => null,
    level: (z) => z,
    ready: () => loadLuxLayerJson(outageFetch),
    isRefused: luxLayerRefused,
    maxFailures: 6,
  });
  for (let k = 0; k < 6; k++) {
    clearLuxLayerBackoff();
    await tOutage.heights(15, 17000 + k, 11200, new AbortController().signal);
  }
  expect(tOutage.disabled).toBe(false);
  expect(luxLayerRefused()).toBe(false);
  expect(luxLayerRefused()).toBe(false);

  // Negative witness: 6 real HTTP refusals (403/503) DO disable the source
  resetLuxLayerState();
  let httpFetches = 0;
  const refuseFetch = (async () => {
    httpFetches++;
    return new Response("forbidden", { status: 403 });
  }) as unknown as typeof fetch;
  const tRefuse = new MeshTerrain({
    url: () => null,
    level: (z) => z,
    ready: () => loadLuxLayerJson(refuseFetch),
    isRefused: luxLayerRefused,
    maxFailures: 6,
  });
  for (let k = 0; k < 5; k++) {
    clearLuxLayerBackoff();
    await tRefuse.heights(15, 17000 + k, 11200, new AbortController().signal);
    expect(tRefuse.disabled).toBe(false);
  }
  clearLuxLayerBackoff();
  await tRefuse.heights(15, 17005, 11200, new AbortController().signal);
  expect(httpFetches).toBe(6);
  expect(luxLayerRefused()).toBe(true);
  expect(tRefuse.disabled).toBe(true);
  resetLuxLayerState();
});
