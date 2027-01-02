import { afterAll, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  deniedLine,
  denies,
  earthCache,
  fetchKeep,
  hostKind,
  hostStats,
  keptUrl,
  keyFiles,
  overtureGone,
  overtureGoneLine,
  readKept,
  tooManyAsked,
  ttlOf,
  wantsNetwork,
} from "./e2e/lib/earth-cache";

// PLAN-J8 J8-T — the e2e's Earth data on disk (tests/e2e/lib/earth-cache.ts), its pure parts: what is kept (the PWA's tiles — the BD TOPO's
// buildings, OpenFreeMap's, Overture's ranges, WorldCover's COGs —, never the live data nor OpenStreetMap's map tiles), how long, under
// which key (a byte range its own), written whole and read back (a 206 with its Content-Range, a 404 kept), the header that keeps the
// network.

const dir = mkdtempSync(join(tmpdir(), "kerr-earth-test-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

test("what is kept: the tiles and the buildings; never the live data, never OpenStreetMap's map tiles", () => {
  expect(keptUrl("https://data.geopf.fr/tms/1.0.0/BDTOPO/15/16941/12025.pbf")).toBe(true);
  expect(keptUrl("https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&LAYER=ORTHO")).toBe(true);
  expect(keptUrl("https://tiles.openfreemap.org/planet/20251015_001001_pt/14/8500/5900.pbf")).toBe(true);
  expect(keptUrl("https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com/2025-10-22/buildings.pmtiles")).toBe(true);
  expect(keptUrl("https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N42E003_Map.tif")).toBe(
    true,
  );
  expect(keptUrl("https://s3.amazonaws.com/elevation-tiles-prod/terrarium/12/2100/1490.png")).toBe(true);
  // (OpenStreetMap's own: its policy — Sam's decision, 16 Nov 2026)
  expect(keptUrl("https://tile.openstreetmap.org/12/2100/1490.png")).toBe(false);
  // (the live data: the weather, the METARs, the traffic, the solar wind)
  expect(keptUrl("https://api.open-meteo.com/v1/forecast?latitude=43&longitude=6")).toBe(false);
  expect(keptUrl("https://aviationweather.gov/api/data/metar?ids=LFTH")).toBe(false);
  expect(keptUrl("https://services.swpc.noaa.gov/products/solar-wind/plasma-1-day.json")).toBe(false);
  expect(keptUrl("https://overpass-api.de/api/interpreter")).toBe(false);
});

test("how long: OpenFreeMap's latest and Overture's releases 30 days, a versioned tile for good", () => {
  expect(ttlOf("https://tiles.openfreemap.org/planet")).toBe(30 * 864e5);
  expect(ttlOf("https://tiles.openfreemap.org/planet/20251015_001001_pt/14/8500/5900.pbf")).toBe(Number.POSITIVE_INFINITY);
  expect(ttlOf("https://data.geopf.fr/tms/1.0.0/BDTOPO/15/1/2.pbf")).toBe(Number.POSITIVE_INFINITY);
});

test("a retired Overture release is said: no building there — the relief's 404s, a release that answers are not", () => {
  const u = (r: string) => `https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com/tiles/${r}/buildings.pmtiles`;
  expect(overtureGone(u("2026-10-21.0"), 404)).toBe("2026-10-21.0");
  expect(overtureGone(u("2026-10-21.0"), 206)).toBeNull();
  expect(overtureGone("https://tiles.mapterhorn.com/12/1/2.webp", 404)).toBeNull();
  expect(overtureGoneLine({})).toBe("");
  expect(overtureGoneLine({ "2026-10-21.0": 12 })).toContain("AUCUN BÂTIMENT");
  expect(overtureGoneLine({ "2026-10-21.0": 12 })).toContain("12 morceaux");
});

// (a 429 put in the provider's mouth, through the real cache: a page and Chrome's protocol played by a stand-in)
const play = async (status: number) => {
  const real = globalThis.fetch,
    sent: string[] = [],
    replies: { method: string; responseCode?: number }[] = [];
  let pause: (p: Record<string, unknown>) => void = () => {};
  const cdp = {
    on: (name: string, f: (p: Record<string, unknown>) => void) => {
      if (name === "Fetch.requestPaused") pause = f;
      return () => {};
    },
    send: async (method: string, q: { responseCode?: number }) => {
      if (method.startsWith("Fetch.") && method !== "Fetch.enable") replies.push({ method, responseCode: q.responseCode });
      return {};
    },
    sendTo: async () => ({}),
  };
  // (the lab's other Macs not asked: the provider alone)
  const peers = process.env.E2E_EARTH_PEERS;
  process.env.E2E_EARTH_PEERS = "off";
  globalThis.fetch = (async (u: string) => {
    sent.push(u);
    return new Response(status === 200 ? "tile" : "no", { status });
  }) as unknown as typeof fetch;
  try {
    const c = await earthCache(cdp as never, { tiles: true, mode: "on", dir: join(dir, `play-${status}`) });
    for (let i = 0; i < 3; i++) {
      const url = `https://data.geopf.fr/tms/1.0.0/BDTOPO/15/${status}/${i}.pbf`;
      pause({ requestId: `${i}`, request: { url, method: "GET", headers: {} } });
      for (let k = 0; k < 200 && replies.length <= i; k++) await Bun.sleep(2);
    }
    return { sent: sent.length, codes: replies.map((r) => r.responseCode), counts: c.counts };
  } finally {
    globalThis.fetch = real;
    if (peers === undefined) delete process.env.E2E_EARTH_PEERS;
    else process.env.E2E_EARTH_PEERS = peers;
  }
};
test("a provider's 429 fails the run, and nothing more is asked of it; 200s, a 404 and a 503 do not", async () => {
  const many = await play(429);
  expect(many.sent).toBe(1);
  expect(many.codes).toEqual([429, 429, 429]);
  expect(many.counts.misses).toBe(0);
  expect(tooManyAsked(many.counts.denied)).toContain("data.geopf.fr 429 × 1");
  const fine = await play(200);
  expect(fine.sent).toBe(3);
  expect(fine.counts.misses).toBe(3);
  expect(fine.counts.denied).toEqual({});
  const none = await play(404);
  expect(none.counts.denied).toEqual({});
  const busy = await play(503);
  expect(busy.sent).toBe(3);
  expect(tooManyAsked(busy.counts.denied)).toBeNull();
  expect(deniedLine(busy.counts.denied)).toBe("data.geopf.fr 503 × 3");
  // (a retired Overture release has its own line)
  expect(denies("https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com/tiles/2026-10-21.0/buildings.pmtiles", 403)).toBe(false);
});

test("the key: per host, a byte range its own answer", () => {
  const u = "https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com/x.pmtiles";
  const a = keyFiles(dir, u, "bytes=0-16383"),
    b = keyFiles(dir, u, "bytes=16384-32767"),
    c = keyFiles(dir, u, null);
  expect(a.bin).not.toBe(b.bin);
  expect(a.bin).not.toBe(c.bin);
  expect(a.bin.startsWith(join(dir, "overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com"))).toBe(true);
});

test("fetched once, kept whole, read back: a 200, a 206 with its range, a 404 kept, a 500 not", async () => {
  const body = new Uint8Array(4096).map((_, i) => i % 251);
  const srv = Bun.serve({
    port: 0,
    fetch(req) {
      const p = new URL(req.url).pathname;
      if (p === "/none") return new Response("no tile", { status: 404 });
      if (p === "/err") return new Response("busy", { status: 500 });
      const r = req.headers.get("range");
      if (r) {
        const [s, e] = r.replace("bytes=", "").split("-").map(Number);
        return new Response(body.slice(s, e! + 1), { status: 206, headers: { "content-range": `bytes ${s}-${e}/4096` } });
      }
      return new Response(body, { headers: { "content-type": "application/x-protobuf" } });
    },
  });
  const base = `http://localhost:${srv.port}`;
  try {
    const whole = await fetchKeep(dir, `${base}/tile`, null);
    expect(whole.meta.status).toBe(200);
    const back = readKept(dir, `${base}/tile`, null)!;
    expect(back.meta.type).toBe("application/x-protobuf");
    expect(Buffer.compare(Buffer.from(back.body), Buffer.from(body))).toBe(0);
    const part = await fetchKeep(dir, `${base}/tile`, "bytes=100-199");
    expect(part.meta.status).toBe(206);
    const pb = readKept(dir, `${base}/tile`, "bytes=100-199")!;
    expect(pb.meta.contentRange).toBe("bytes 100-199/4096");
    expect(Buffer.compare(Buffer.from(pb.body), Buffer.from(body.slice(100, 200)))).toBe(0);
    await fetchKeep(dir, `${base}/none`, null);
    expect(readKept(dir, `${base}/none`, null)?.meta.status).toBe(404);
    await fetchKeep(dir, `${base}/err`, null);
    expect(readKept(dir, `${base}/err`, null)).toBeNull();
    // (written whole: no temporary file left behind)
    const host = readdirSync(dir).find((d) => d.startsWith("localhost"))!;
    expect(readdirSync(join(dir, host)).filter((f) => f.endsWith(".tmp"))).toEqual([]);
    expect(existsSync(keyFiles(dir, `${base}/tile`, null).bin)).toBe(true);
  } finally {
    srv.stop(true);
  }
});

test("the header that keeps the network: `// Earth data: network` in the file's first comments", () => {
  expect(
    wantsNetwork(`import { x } from "y";\n// What it proves.\n// Earth data: network (it measures)\n// Duration: ~1 min.\ntest();`),
  ).toBe(true);
  expect(wantsNetwork(`// What it proves.\n// Duration: ~1 min.\ntest();\n// Earth data: network`)).toBe(false);
});

test("each host's rate over the whole run, the disk's apart (J8-9 (3): the log alone stopped at 20 000 requests)", () => {
  expect(hostKind("https://data.geopf.fr/wms-r?SERVICE=WMS&LAYERS=ELEVATION")).toBe("geopf WMS-R");
  expect(hostKind("https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile")).toBe("geopf WMTS");
  expect(hostKind("https://data.geopf.fr/tms/1.0.0/BDTOPO/15/1/2.pbf")).toBe("geopf BD TOPO");
  expect(hostKind("https://tiles.openfreemap.org/planet/x/14/1/2.pbf")).toBe("tiles.openfreemap.org");
  // (30 000 fetched over 3 000 s, past the log's 20 000; 10 from the disk)
  const timing = Array.from({ length: 30_000 }, (_, i) => ({ host: "geopf WMS-R", hit: false, at: i * 100, ms: i % 2 ? 400 : 200 }));
  for (let i = 0; i < 10; i++) timing.push({ host: "geopf WMS-R", hit: true, at: 5, ms: 0 });
  const [h] = hostStats({ timing });
  expect(h).toMatchObject({ host: "geopf WMS-R", n: 30_000, disk: 10, spanS: 3000, perS: 10, p50ms: 400, p95ms: 400 });
  // (a host only on the disk: no rate)
  expect(hostStats({ timing: [{ host: "eox", hit: true, at: 1, ms: 0 }] })[0]).toMatchObject({ n: 0, disk: 1, perS: 0 });
});
