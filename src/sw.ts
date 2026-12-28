// The Service Worker (PLAN-MONDE M1): the application served from its cache — a hot reload instant, the
// last scene playable offline — and the Earth's tiles kept under a budget. Built on its own as sw.js
// (server.ts, scripts/build-pages.ts); registered by src/pwa.ts. The rules are in src/pwa/rules.ts.
//
//   · at install: the shell's core files (precache.json, written by the build: the page, its script and
//     styles, the workers, the WASM) fetched into the build's cache;
//   · hashed assets (textures, meshes, ephemerides…): cache first, forever — a new build has new names;
//   · the page, version.json, docs/: network first, the cache when the network fails;
//   · the relief's and imagery's tiles: cache first under the player's budget (defaultTileBudget until one is chosen: up to
//     10 GB), the least recently served evicted
//     (their index — url, last use, size — in IndexedDB, since the Cache API keeps no dates);
//   · the station's elements: network first, the cache when offline;
//   · the offline zones' tiles (I8a): a second cache, kerr-zones-v1, out of the budget — looked in first —, filled by the
//     page's zones (src/pwa-zones.ts) a batch of URLs at a time (`zone-fetch`), a tile kept while a zone holds it.
// A new build's worker waits until the page tells it to take over (the page shows a toast), then claims
// the open pages and drops its own app's older shells' caches — the site and a preview under it (the
// CI's test/) share the origin's Cache Storage: each worker keeps to its own scope's caches and pages.

/// <reference lib="webworker" />
import {
  classify,
  evictions,
  GEOPF_AGE_MS,
  type GeopfService,
  geopfBudget,
  geopfService,
  geopfClass,
  isAppPage,
  isLegacyShell,
  isOwnShellCache,
  lidarTwinOf,
  networkFirstOfflineOrder,
  ownsLegacyShell,
  SHELL_CACHE,
  TILE_CACHE,
  defaultTileBudget,
  type TileEntry,
  ZONE_CACHE,
  type ZoneRecord,
  zoneRelease,
  type ZoneTile,
  tileKind,
} from "./pwa/rules";
import { COI_COOKIE, coiCarried, coiWanted, withCoi } from "./obc/isolation";
import { decodeRelief, encodeRelief, isReliefGrid, RELIEF_CODEC } from "./pwa/relief-codec";
import {
  OVERTURE_BUCKET,
  OVERTURE_LIST,
  overtureReleases,
  overtureUrl,
  parseOvertureZoneUrl,
  parseRange,
  PmTiles,
  rangeKey,
} from "./system/pmtiles";
import { overtureBaseUrl } from "./system/turbines";
import { type GisTileRule, isGisTile } from "./gis/sw-rules";

declare const self: ServiceWorkerGlobalScope;
/** the build this worker belongs to (the build script substitutes it; dev: the time the worker was built) */
declare const __BUILD__: string;
const BUILD = typeof __BUILD__ === "string" ? __BUILD__ : "dev";
/** the build's top-level directories (scripts/build-pages.ts; the dev server: none — the whole scope) */
declare const __DIRS__: string[];
const DIRS = typeof __DIRS__ === "object" ? __DIRS__ : null;
/** the scope's root: the page whatever its query or hash (a navigation offline falls back on it) */
const ROOT = self.registration.scope;
const SHELL = SHELL_CACHE(ROOT, BUILD);

// ---- the tiles' index (IndexedDB: one store, keyed by URL)
const DB = "kerr-sw",
  STORE = "tiles",
  ZONES = "zones",
  ZONE_TILES = "zone-tiles",
  META = "meta";
let dbp: Promise<IDBDatabase> | null = null;
function db(): Promise<IDBDatabase> {
  dbp ??= new Promise((res, rej) => {
    const q = indexedDB.open(DB, 3);
    q.onupgradeneeded = () => {
      const names = q.result.objectStoreNames;
      if (!names.contains(STORE)) q.result.createObjectStore(STORE, { keyPath: "url" });
      if (!names.contains(ZONES)) q.result.createObjectStore(ZONES, { keyPath: "id" });
      if (!names.contains(ZONE_TILES)) q.result.createObjectStore(ZONE_TILES, { keyPath: "url" });
      // (the worker's own choices, kept across its restarts: the tiles' budget — Settings › Offline, I8b)
      if (!names.contains(META)) q.result.createObjectStore(META, { keyPath: "k" });
    };
    q.onsuccess = () => res(q.result);
    q.onerror = () => rej(q.error);
  });
  return dbp;
}
const req = <T>(r: IDBRequest<T>) =>
  new Promise<T>((res, rej) => {
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
async function indexPut(e: TileEntry) {
  const d = await db();
  await req(d.transaction(STORE, "readwrite").objectStore(STORE).put(e));
}
/** a served tile's last use, written with the others in one transaction half a second later — one transaction a hit made the
 *  warm start's thousands of tiles wait on IndexedDB (2 Nov 2026, T8: ~35 tiles a second from the cache). Only the refreshes:
 *  a new tile's entry (its size, the budget's) is written at once. */
const touched = new Map<string, TileEntry>();
let touchFlush: ReturnType<typeof setTimeout> | null = null;
function indexTouch(e: TileEntry) {
  touched.set(e.url, e);
  touchFlush ??= setTimeout(() => {
    touchFlush = null;
    const list = [...touched.values()];
    touched.clear();
    void db().then((d) => {
      const st = d.transaction(STORE, "readwrite").objectStore(STORE);
      for (const x of list) st.put(x);
    });
  }, 500);
}
/** the two caches kept open (each request opened them again) */
let tileCacheP: Promise<Cache> | null = null,
  zoneCacheP: Promise<Cache> | null = null;
const tileCache = () => (tileCacheP ??= caches.open(TILE_CACHE));
const zoneCache = () => (zoneCacheP ??= caches.open(ZONE_CACHE));
/** whether any offline zone's tile is kept (most players: none — then no lookup in the zones' cache for every tile) */
let zonesHeld: Promise<boolean> | null = null;
const anyZoneTiles = () =>
  (zonesHeld ??= db()
    .then((d) => req(d.transaction(ZONE_TILES, "readonly").objectStore(ZONE_TILES).count()))
    .then((n) => n > 0)
    .catch(() => true));
async function indexAll(): Promise<TileEntry[]> {
  const d = await db();
  return req(d.transaction(STORE, "readonly").objectStore(STORE).getAll());
}
async function indexDelete(urls: string[]) {
  if (!urls.length) return;
  const d = await db();
  const st = d.transaction(STORE, "readwrite").objectStore(STORE);
  for (const u of urls) st.delete(u);
}

// ---- the tiles' budget: the player's (Settings › Offline), defaultTileBudget until one is chosen (the largest of 1, 3, 10 GB within a
// quarter of the site's quota)
let budgetNow: number | null = null;
async function budget(): Promise<number> {
  if (budgetNow === null) {
    const chosen = (await storeGet<{ k: string; v: number }>(META, "tileBudget"))?.v;
    budgetNow = chosen ?? defaultTileBudget((await navigator.storage?.estimate?.().catch(() => undefined))?.quota);
  }
  return budgetNow;
}
/** The tiles' cache's size [bytes], kept as tiles are added (the index read whole only to evict, to list, or once at the start): read at
 *  each new tile, the whole index — some 150 000 entries at 10 GB — kept the worker busy for nothing. null: not known yet. */
let tileTotal: number | null = null;
const tileAdded = (bytes: number) => {
  if (tileTotal !== null) tileTotal += bytes;
};
async function setBudget(bytes: number) {
  budgetNow = Math.max(16 * 1024 * 1024, Math.round(bytes));
  await storePut(META, { k: "tileBudget", v: budgetNow });
  await enforceBudget();
  return { ok: true, tileBudget: budgetNow };
}

// ---- the zones' index
async function storeAll<T>(name: string): Promise<T[]> {
  const d = await db();
  return req(d.transaction(name, "readonly").objectStore(name).getAll()) as Promise<T[]>;
}
async function storeGet<T>(name: string, key: string): Promise<T | undefined> {
  const d = await db();
  return req(d.transaction(name, "readonly").objectStore(name).get(key)) as Promise<T | undefined>;
}
async function storePut(name: string, v: unknown) {
  const d = await db();
  await req(d.transaction(name, "readwrite").objectStore(name).put(v));
}
async function storeDelete(name: string, keys: string[]) {
  if (!keys.length) return;
  const d = await db();
  const st = d.transaction(name, "readwrite").objectStore(name);
  for (const k of keys) st.delete(k);
}

// ---- install: the shell's core
self.addEventListener("install", (ev) => {
  ev.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL);
      let list: string[] = [];
      try {
        const r = await fetch("precache.json", { cache: "no-store" });
        if (r.ok) list = (await r.json()) as string[];
      } catch {
        /* no list (dev): the shell fills as the page loads */
      }
      // (each on its own: one missing file must not fail the install)
      await Promise.all(
        list.map(async (u) => {
          try {
            const r = await fetch(u, { cache: "no-store" });
            if (r.ok) await cache.put(u, r);
          } catch {
            /* offline, or gone: fetched later */
          }
        }),
      );
    })(),
  );
});

// ---- activate: this app's older builds' shells dropped (not another app's), the open pages claimed
self.addEventListener("activate", (ev) => {
  ev.waitUntil(
    (async () => {
      for (const n of await caches.keys()) {
        const urls = async () => (await (await caches.open(n)).keys()).map((r) => r.url);
        const old = isOwnShellCache(n, ROOT) ? n !== SHELL : isLegacyShell(n) && ownsLegacyShell(await urls(), ROOT);
        if (old) await caches.delete(n);
      }
      await self.clients.claim();
    })(),
  );
});

// ---- messages from the page: take over now; the caches' figures (the tests, the settings)
self.addEventListener("message", (ev) => {
  const m = ev.data as {
    type?: string;
    id?: string;
    chains?: string[][];
    zone?: ZoneRecord;
    fresh?: boolean;
    bytes?: number;
    wmsSpacingLifted?: boolean;
    rules?: GisTileRule[];
  } | null;
  const answer = (p: Promise<unknown>) => ev.waitUntil(p.then((v) => ev.ports[0]?.postMessage(v)));
  if (m?.type === "skip-waiting") void self.skipWaiting();
  if (m?.type === "stats") answer(stats());
  if (m?.type === "clear-tiles") answer(clearTiles().then(() => ({ ok: true })));
  if (m?.type === "tile-budget" && typeof m.bytes === "number") answer(setBudget(m.bytes));
  // (the zones: a batch fetched in, a record kept, the list, one dropped)
  if (m?.type === "zone-fetch" && m.id && m.chains) answer(zoneFetch(m.id, m.chains, !!m.fresh, !!m.wmsSpacingLifted));
  if (m?.type === "zone-save" && m.zone) answer(storePut(ZONES, m.zone).then(() => ({ ok: true })));
  if (m?.type === "zones") answer(storeAll<ZoneRecord>(ZONES));
  if (m?.type === "zone-delete" && m.id) answer(zoneDelete(m.id));
  // (the player's GIS services: their tiles' rules — gis/sw-rules.ts, PLAN-GIS-VIEWER-AAA G3 —, kept across the worker's restarts)
  if (m?.type === "gis-rules" && Array.isArray(m.rules)) {
    gisRules = m.rules;
    answer(storePut(META, { k: "gisRules", v: m.rules }).then(() => ({ ok: true, rules: gisRules.length })));
  }
});

/** the player's GIS tiles' rules (G3): the page's last, read back at the worker's start */
let gisRules: GisTileRule[] = [];
void storeGet<{ k: string; v: GisTileRule[] }>(META, "gisRules").then(
  (r) => {
    if (r?.v && !gisRules.length) gisRules = r.v;
  },
  () => {},
);

/** what the tiles were served from since this worker started (the tests: a flight within a zone asks the network nothing),
 *  by kind too (the scenery worker's fetches, out of the page's sight, among them), the last few asked of the network */
const served = { zone: 0, lru: 0, network: 0 };
const servedKinds: Record<string, { zone: number; lru: number; network: number }> = {};
const servedNetwork: string[] = [];
/** uncapped counter & URL set for `/data/lux/` network attempts (counter-review #4 point 2: never truncated at 64) */
let servedLuxNetwork = 0;
const servedLuxNetworkUrls = new Set<string>();
/** the archives' ranges cut before their end (not kept: asked again later) — the last ones */
const rangesCut: string[] = [];
function serving(url: string, from: "zone" | "lru" | "network") {
  served[from]++;
  (servedKinds[tileKind(url)] ??= { zone: 0, lru: 0, network: 0 })[from]++;
  if (from === "network") {
    servedNetwork.push(url.slice(0, 240));
    if (servedNetwork.length > 64) servedNetwork.shift();
    if (url.includes("/data/lux/")) {
      servedLuxNetwork++;
      servedLuxNetworkUrls.add(url);
    }
  }
}
/** the network's zones' requests to the Géoplateforme's WMS-R spaced (its 40 a second shared with the game's: 8 here) */
let wmsNext = 0;
async function gentle(url: string) {
  if (!url.includes("data.geopf.fr/wms-r")) return;
  const now = Date.now(),
    at = Math.max(now, wmsNext);
  wmsNext = at + 125;
  if (at > now) await new Promise((done) => setTimeout(done, at - now));
}
/** the zones' fetches at once (the browser's six an origin; the tiles' hosts several) */
const ZONE_PARALLEL = 16;
/** whether a link of a chain falls short — the next then asked (system/zones.ts ZoneChain): a height grid with holes (the
 *  surface's over a fiftieth, as earth-tiles.ts ignGround), anything else never (a refusal is the caller's) */
function shortOf(url: string, body: ArrayBuffer): boolean {
  if (!url.includes("image/x-bil")) return false;
  const v = new Float32Array(body);
  let holes = 0;
  for (let i = 0; i < v.length; i++) {
    const h = v[i]!;
    if (!Number.isFinite(h) || h < -100 || h > 9000) holes++;
  }
  return url.includes("MNS") ? holes > 0.02 * v.length : holes > 0;
}
// ---- the relief's grids kept small (pwa/relief-codec.ts, I8c): packed as they are kept, unpacked as they are served
/** A tile's response as kept: a relief grid packed (its type and the codec named in its headers), anything else as it came. */
async function keepable(url: string, body: ArrayBuffer, from: Headers): Promise<Response> {
  if (!isReliefGrid(url, body.byteLength)) return new Response(body, { status: 200, headers: from });
  const packed = await encodeRelief(body);
  const headers = new Headers(from);
  headers.set("x-kerr-codec", RELIEF_CODEC);
  headers.set("x-kerr-type", from.get("content-type") ?? "image/x-bil;bits=32");
  headers.set("content-type", "application/octet-stream");
  headers.set("content-length", String(packed.byteLength));
  headers.delete("content-encoding");
  return new Response(packed as BlobPart, { status: 200, headers });
}
/** A kept tile's bytes as the source sent them (a packed grid unpacked; null: a packing not read). */
async function rawOf(kept: Response): Promise<ArrayBuffer | null> {
  const body = await kept.arrayBuffer();
  return kept.headers.get("x-kerr-codec") === RELIEF_CODEC ? decodeRelief(body) : body;
}
/** A kept tile served: its source's bytes and type, `mark` added to its headers (null: a packing not read). */
async function serve(kept: Response, mark?: [string, string]): Promise<Response | null> {
  const packed = kept.headers.get("x-kerr-codec") === RELIEF_CODEC;
  if (!packed && !mark) return kept;
  const headers = new Headers(kept.headers);
  if (mark) headers.set(...mark);
  if (!packed) return new Response(kept.body, { status: kept.status, headers });
  const raw = await decodeRelief(await kept.arrayBuffer());
  if (!raw) return null;
  headers.set("content-type", kept.headers.get("x-kerr-type") ?? "image/x-bil;bits=32");
  headers.set("content-length", String(raw.byteLength));
  return new Response(raw, { status: 200, headers });
}

/**
 * A batch of a zone's chains into the zones' cache, ZONE_PARALLEL at a time (the WMS-R's spaced apart all the same —
 * gentle): a chain's links one after the other while each falls
 * short or is refused (a 404 counted as none); a link already in (another zone's, or this one's before a pause) only
 * marked as this zone's too — its body read again to know whether the next is wanted; `fresh` (an update): every link
 * asked again, the one kept where the network fails. `wmsSpacingLifted`: the e2e harness's (its data from the e2e's disk) — the
 * WMS-R's spacing skipped, ZONE_PARALLEL and the batches as they are. Answers the batch's tally, the chains that failed after every try.
 */
async function zoneFetch(id: string, chains: string[][], fresh = false, wmsSpacingLifted = false) {
  zonesHeld = Promise.resolve(true);
  const cache = await caches.open(ZONE_CACHE);
  const out = { done: 0, bytes: 0, none: 0, failed: [] as string[][], why: [] as string[] };
  const lastError = new Map<string, string>();
  /** a range of an archive into this zone (its key's record marked this zone's too): its bytes */
  const keepRange = async (url: string, offset: number, length: number): Promise<Uint8Array> => {
    const key = rangeKey(url, offset, length);
    const t = await storeGet<ZoneTile>(ZONE_TILES, key);
    const kept = t && !fresh && (await cache.match(key));
    if (t && kept) {
      if (!t.zones.includes(id)) await storePut(ZONE_TILES, { ...t, zones: [...t.zones, id] });
      return new Uint8Array(await kept.arrayBuffer());
    }
    for (let attempt = 0; ; attempt++) {
      try {
        const res = await fetch(url, { headers: { Range: `bytes=${offset}-${offset + length - 1}` } });
        if (res.status !== 206) {
          void res.body?.cancel();
          throw new Error(`HTTP ${res.status}`);
        }
        const body = await res.arrayBuffer();
        if (body.byteLength !== length) throw new Error(`range ${body.byteLength} of ${length}`);
        await cache.put(key, new Response(body.slice(0), { status: 200, headers: { "content-length": String(length) } }));
        await storePut(ZONE_TILES, { url: key, zones: t?.zones.includes(id) ? t.zones : [...(t?.zones ?? []), id], size: length });
        out.bytes += length;
        return new Uint8Array(body);
      } catch (e) {
        if (attempt >= 2) throw e;
        await new Promise((done) => setTimeout(done, 1000 * 2 ** attempt));
      }
    }
  };
  /** Overture's archives this batch reads — its buildings', its base theme's (the infrastructure: turbines, pylons) — the release
   *  the scenery's worker would: the listing's latest that answers */
  const archives: Partial<Record<"buildings" | "base", Promise<PmTiles | null>>> = {};
  const overture = (theme: "buildings" | "base" = "buildings") =>
    (archives[theme] ??= (async () => {
      const list = await listing(new Request(OVERTURE_LIST)).then((r) => r.text());
      for (const r of overtureReleases(list)) {
        const p = new PmTiles(theme === "base" ? overtureBaseUrl(OVERTURE_BUCKET, r) : overtureUrl(r), keepRange);
        try {
          await p.header();
          return p;
        } catch {
          /* gone: the next release */
        }
      }
      return null;
    })());
  /** one link: its body (in, now or before), "none" (404), null (failed after every try) */
  const link = async (url: string): Promise<ArrayBuffer | "none" | null> => {
    // (an Overture tile: its directories' and its bytes' ranges kept, each under its key)
    const ov = parseOvertureZoneUrl(url);
    if (ov)
      try {
        const p = await overture(ov.theme);
        if (!p) return null;
        const b = await p.tile(ov.z, ov.x, ov.y);
        return b ? (b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer) : "none";
      } catch {
        return null;
      }
    const t = await storeGet<ZoneTile>(ZONE_TILES, url);
    const kept = t && (await cache.match(url));
    // (a source's none kept as such — its 404 —: the next link asked, as the first time)
    if (t && kept?.status === 404 && !fresh) {
      if (!t.zones.includes(id)) await storePut(ZONE_TILES, { ...t, zones: [...t.zones, id] });
      return "none";
    }
    // (an update — the sources' new vintage —: asked again, the one kept if the network fails)
    const keptRaw = t && kept?.ok && !fresh ? await rawOf(kept!.clone()) : null;
    if (t && keptRaw) {
      if (!t.zones.includes(id)) await storePut(ZONE_TILES, { ...t, zones: [...t.zones, id] });
      out.bytes += t.size;
      return keptRaw;
    }
    // (three tries, 1 … 4 s apart: the Géoplateforme under a zone's load answers a 400 — over its rate — or a 502 now and then; five
    // tries, to 16 s, were tried (11 Nov 2026): the batches ran past their 120 s, 54 chains failed for 6 to 32, the download 1 530 s
    // for 990 — the chains left are asked again at the end, after a pause, and on a resume)
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        // (the e2e harness's alone — its data from the e2e's disk, not the IGN's —: the WMS-R's spacing lifted, nothing else; a player
        // never has it — pwa-zones.ts wmsSpacingLifted)
        if (!wmsSpacingLifted) await gentle(url);
        // (past the browser's HTTP cache: the zone keeps its own copy; and a gateway's 502 kept there would be served again on every
        // try — suspected, 11 Nov 2026: the same 17 tiles failed for 12 minutes of resumes while the IGN answered them at once)
        const res = await fetch(url, { cache: "no-store" });
        // (none there — out at sea, abroad —, though the IGN's WMTS answers a 404 now and then for a tile it has: asked
        // once more before the chain's next link, or nothing, is taken)
        if (res.status === 404) {
          if (attempt === 0) throw new Error("HTTP 404");
          // (kept too: offline, the game told there is none — as the network tells it — not left asking the network)
          await cache.put(url, new Response(null, { status: 404, headers: { "x-kerr-none": "1" } }));
          const zones = t?.zones.includes(id) ? t.zones : [...(t?.zones ?? []), id];
          await storePut(ZONE_TILES, { url, zones, size: 0 } satisfies ZoneTile);
          return "none";
        }
        // (the WMS-R's 400 for a tile out of a layer's coverage — `LayerNotDefined`, the LiDAR HD's gaps, said every time —: none
        // there, as a 404 — the chain's next link taken —; a zone kept those 17 chains failed for good, 11 Nov 2026)
        if (res.status === 400 && (await res.clone().text()).includes("LayerNotDefined")) {
          await cache.put(url, new Response(null, { status: 404, headers: { "x-kerr-none": "1" } }));
          const zones = t?.zones.includes(id) ? t.zones : [...(t?.zones ?? []), id];
          await storePut(ZONE_TILES, { url, zones, size: 0 } satisfies ZoneTile);
          return "none";
        }
        // (a refusal over the rate — the WMS-R's 400 —, a 5xx: a while, then again)
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const body = await res.arrayBuffer();
        // (kept as small as it can be: a relief grid packed — its size the one kept)
        const keep = await keepable(url, body, res.headers);
        const size = Number(keep.headers.get("content-length")) || body.byteLength;
        await cache.put(url, keep);
        const zones = t?.zones.includes(id) ? t.zones : [...(t?.zones ?? []), id];
        await storePut(ZONE_TILES, { url, zones, size } satisfies ZoneTile);
        out.bytes += size;
        return body;
      } catch (e) {
        lastError.set(url, String(e).slice(0, 120));
        await new Promise((done) => setTimeout(done, 1000 * 2 ** attempt));
      }
    }
    // (an update failing: the tile kept as it was)
    const old = t && kept?.ok ? await rawOf(kept.clone()) : null;
    if (t && old) {
      if (!t.zones.includes(id)) await storePut(ZONE_TILES, { ...t, zones: [...t.zones, id] });
      out.bytes += t.size;
      return old;
    }
    return null;
  };
  const one = async (chain: string[]) => {
    for (const url of chain) {
      const r = await link(url);
      if (r === null) {
        out.failed.push(chain);
        // (why, said: the last try's error — the page keeps a few in the zone's record)
        if (out.why.length < 8) out.why.push(`${lastError.get(url) ?? "?"} — ${url.slice(0, 200)}`);
        return;
      }
      if (r === "none") {
        out.none++;
        continue;
      }
      out.done++;
      if (!shortOf(url, r)) return;
    }
  };
  let next = 0;
  await Promise.all(
    Array.from({ length: ZONE_PARALLEL }, async () => {
      while (next < chains.length) await one(chains[next++]!);
    }),
  );
  return out;
}
/** A zone dropped: its tiles no other zone holds deleted, its record gone. */
async function zoneDelete(id: string) {
  zonesHeld = null;
  const { drop, keep } = zoneRelease(await storeAll<ZoneTile>(ZONE_TILES), id);
  const cache = await caches.open(ZONE_CACHE);
  await Promise.all(drop.map((u) => cache.delete(u)));
  await storeDelete(ZONE_TILES, drop);
  for (const t of keep) await storePut(ZONE_TILES, t);
  await storeDelete(ZONES, [id]);
  return { ok: true, dropped: drop.length };
}

async function stats() {
  const shell = await caches.open(SHELL);
  const tiles = await indexAll();
  let tileBytes = 0;
  for (const e of tiles) tileBytes += e.size;
  tileTotal = tileBytes;
  const zoned = await storeAll<ZoneTile>(ZONE_TILES);
  let zoneBytes = 0;
  for (const t of zoned) zoneBytes += t.size;
  // (by kind: the tiles and their bytes kept — the relief's packed grids' mean measured)
  const kinds: Record<string, { lru: number; lruBytes: number; zone: number; zoneBytes: number }> = {};
  const kind = (url: string) => (kinds[tileKind(url)] ??= { lru: 0, lruBytes: 0, zone: 0, zoneBytes: 0 });
  for (const e of tiles) {
    const k = kind(e.url);
    k.lru++;
    k.lruBytes += e.size;
  }
  for (const t of zoned) {
    const k = kind(t.url);
    k.zone++;
    k.zoneBytes += t.size;
  }
  return {
    build: BUILD,
    shell: (await shell.keys()).length,
    tiles: tiles.length,
    tileBytes,
    tileBudget: await budget(),
    zoneTiles: zoned.length,
    zoneBytes,
    kinds,
    served: {
      ...served,
      kinds: structuredClone(servedKinds),
      recent: [...servedNetwork],
      luxNetwork: servedLuxNetwork,
      luxNetworkUrls: [...servedLuxNetworkUrls],
      rangesCut: [...rangesCut],
      geopf: structuredClone(geopfLog),
    },
  };
}
async function clearTiles() {
  tileCacheP = null;
  await caches.delete(TILE_CACHE);
  await indexDelete((await indexAll()).map((e) => e.url));
  tileTotal = 0;
}

// ---- fetch
self.addEventListener("fetch", (ev) => {
  // (a player's GIS service — its rules sent by the page: a tile under the budget, the zones' first; asked first, the dev server's
  // proxy being on the page's own origin)
  const gisTile = ev.request.method === "GET" && isGisTile(ev.request.url, gisRules);
  const kind = gisTile ? "tile" : classify(ev.request.url, ROOT, ev.request.method, DIRS);
  if (kind === "pass") return;
  if (kind === "immutable") ev.respondWith(cacheFirst(ev.request, SHELL));
  else if (kind === "shell" || kind === "elements") ev.respondWith(networkFirst(ev.request, SHELL));
  else ev.respondWith(tile(ev.request));
});

async function cacheFirst(request: Request, name: string): Promise<Response> {
  const cache = await caches.open(name);
  const hit = await cache.match(request);
  if (hit) return withCoiHeaders(request, hit);
  const res = await fetch(request);
  if (res.ok) void cache.put(request, res.clone());
  return withCoiHeaders(request, res);
}

/**
 * The page's cross-origin isolation (COOP same-origin + COEP credentialless: SharedArrayBuffer for the Linux OBC's
 * multi-CPU — src/obc/isolation.ts): as the player's kerr_coi cookie says, read through the worker's cookieStore — the
 * headers added on GitHub Pages (no headers of its own), removed from a page cached while it was on. Where the worker
 * cannot read the cookie (no cookieStore: Firefox, Safari), the server's answer as it is (nginx decides by the cookie).
 */
async function withCoiHeaders(request: Request, res: Response): Promise<Response> {
  // (the page, and its workers' scripts: without the header on them an isolated page has no worker at all)
  if (!coiCarried(request, isAppPage(request.url, ROOT), new URL(request.url).origin === self.location.origin)) return res;
  if (res.status === 0 || res.type === "opaque" || res.redirected) return res;
  const store = (self as unknown as { cookieStore?: { get(name: string): Promise<{ value?: string } | null> } }).cookieStore;
  if (!store) return res;
  let value: string | undefined;
  try {
    value = (await store.get(COI_COOKIE))?.value;
  } catch {
    return res;
  }
  return withCoi(res, coiWanted(value ? `${COI_COOKIE}=${value}` : null));
}

async function networkFirst(request: Request, name: string): Promise<Response> {
  const cache = await caches.open(name);
  try {
    const res = await fetch(request);
    if (res.ok) {
      void cache.put(request, res.clone());
      if (request.mode === "navigate" && isAppPage(request.url, ROOT)) void cache.put(ROOT, res.clone());
    }
    return withCoiHeaders(request, res);
  } catch (e) {
    if (networkFirstOfflineOrder(request.url) === "zone-then-shell" && (await anyZoneTiles())) {
      const zoned = await (await zoneCache()).match(request);
      if (zoned) {
        serving(request.url, "zone");
        return (await serve(zoned, ["x-kerr-zone", "1"])) ?? zoned;
      }
    }
    const hit =
      (await cache.match(request)) ?? (request.mode === "navigate" && isAppPage(request.url, ROOT) ? await cache.match(ROOT) : undefined);
    if (hit) return withCoiHeaders(request, hit);
    throw e;
  }
}

// ---- the Géoplateforme's budget (data.geopf.fr: the relief's grids, the survey's, the BD TOPO, the orthophotos, the zones'):
// every network request of the page and of its workers through it — GEOPF_PER_S a second, GEOPF_INFLIGHT at once —, a 429
// pausing them all (its Retry-After, else 1.5 s doubling) and the request asked again (twice at most); the cache's answers never
// held. Four gates that knew nothing of each other had drawn 429s, the survey timed out, the scenes degraded.
// (CM2, docs/PLAN-CHARGEMENT-MONDE.md §8: its WMTS — the orthophotos — and TMS — the BD TOPO — in a budget of their own,
// GEOPF_TILES_INFLIGHT at once and no rate. Measured over Paris, cold, A/B interleaved: the imagery in 0.34 s instead of 5, the
// IGN's relief in 8 s instead of 22, the view at 90 % unchanged (6.1 s against 5.8); the 429s came from the WMS-R alone — 6 to
// 22 a pass, either way —, never from the WMTS or the TMS, even 16 at once. false: the one budget as before)
const GEOPF_TILES_APART = true;
const GEOPF = "https://data.geopf.fr/";
const GEOPF_PER_S = 25;
const GEOPF_INFLIGHT = 10;
const GEOPF_TILES_INFLIGHT = 16;
let geopfNext = 0,
  geopfInflight = 0,
  geopfTilesInflight = 0,
  geopfPausedTo = 0;
/**
 * (the network audit, 6 Nov 2026) The requests waiting for the budget, served in order — the ground's heights first (the
 * relief seen near: the LiDAR HD's terrain, RGE ALTI), the orthophotos next, the rest after (the surfaces, the canopy, the BD
 * TOPO, the zones) —, first come first served within a class; one the page gave up (its request's signal) dropped from the
 * queue. They had polled every 15 ms, the first awake served: no order, no priority, the given-up ones still sent.
 */
const geopfWaiting: {
  p: number;
  seq: number;
  at: number;
  tiles: boolean;
  signal: AbortSignal | null;
  go: () => void;
  no: (e: unknown) => void;
}[] = [];
let geopfSeq = 0;
let geopfTimer: ReturnType<typeof setTimeout> | null = null;
/**
 * (CM2, ST-02) The Géoplateforme's answers by service since this worker started — which one answers 429 (the budget's pause
 * had been put on all of them, the cause never written down): requests sent, 429s, other refusals by status, the requests
 * asked again after a 429, the 429s left to the page (three in a row), the wait in the budget before sending (total, longest
 * [ms]), the most Géoplateforme requests in flight (both budgets) when one of its own was sent.
 */
type GeopfLog = {
  sent: number;
  limited: number;
  refused: Record<string, number>;
  retried: number;
  gaveUp: number;
  waitMs: number;
  waitMax: number;
  inflightMax: number;
};
const geopfLog: Partial<Record<GeopfService, GeopfLog>> = {};
let geopfLogInflight = 0;
const geopfLogOf = (url: string): GeopfLog =>
  (geopfLog[geopfService(url)] ??= { sent: 0, limited: 0, refused: {}, retried: 0, gaveUp: 0, waitMs: 0, waitMax: 0, inflightMax: 0 });
function geopfPump() {
  for (;;) {
    for (let i = geopfWaiting.length - 1; i >= 0; i--)
      if (geopfWaiting[i]!.signal?.aborted) geopfWaiting.splice(i, 1)[0]!.no(new DOMException("aborted", "AbortError"));
    if (!geopfWaiting.length) return;
    const now = Date.now();
    // (each budget open or not: the rate's at its next turn with room in flight, the tiles' with room in flight; a 429's pause
    // holds both — a request ending calls again)
    const wake = (at: number) => {
      if (!geopfTimer)
        geopfTimer = setTimeout(() => {
          geopfTimer = null;
          geopfPump();
        }, at - now);
    };
    if (geopfPausedTo > now) return wake(geopfPausedTo);
    const rateOpen = geopfNext <= now && geopfInflight < GEOPF_INFLIGHT;
    const tilesOpen = geopfTilesInflight < GEOPF_TILES_INFLIGHT;
    // (a class up every GEOPF_AGE_MS waited: the scenery's requests never starved by a flow of the relief's)
    const rank = (w: (typeof geopfWaiting)[number]) => w.p - Math.floor((now - w.at) / GEOPF_AGE_MS);
    let k = -1,
      kr = 0;
    for (let i = 0; i < geopfWaiting.length; i++) {
      const a = geopfWaiting[i]!;
      if (!(a.tiles ? tilesOpen : rateOpen)) continue;
      const r = rank(a);
      if (k < 0 || r < kr || (r === kr && a.seq < geopfWaiting[k]!.seq)) {
        k = i;
        kr = r;
      }
    }
    if (k < 0) {
      // (none may go: the rate's next turn awaited if one of its requests waits for it — else a request ending calls again)
      if (geopfNext > now && geopfInflight < GEOPF_INFLIGHT && geopfWaiting.some((w) => !w.tiles)) wake(geopfNext);
      return;
    }
    const w = geopfWaiting.splice(k, 1)[0]!;
    if (w.tiles) geopfTilesInflight++;
    else {
      geopfNext = now + 1000 / GEOPF_PER_S;
      geopfInflight++;
    }
    w.go();
  }
}
function geopfSlot(url: string, signal: AbortSignal | null): Promise<void> {
  return new Promise((go, no) => {
    geopfWaiting.push({
      p: geopfClass(url),
      seq: geopfSeq++,
      at: Date.now(),
      tiles: GEOPF_TILES_APART && geopfBudget(url) === "tiles",
      signal,
      go,
      no,
    });
    geopfPump();
  });
}
// ---- the lab's Earth data (server/lab-earth.ts — PLAN-REGLAGES-MACHINES M2, Sam 9 Dec 2026): a page served from a lab address
// (a tailnet name, the house's network, this machine) asks its server once whether it serves the lab's tiles (kerr-mini's e2e
// folder, KERR_LAB_EARTH); if so every tile this worker would fetch is asked there first — the iPad then reads the tiles the e2e
// downloaded, as Chrome does through DevTools. Never asked from the published sites (github.io, samlepirate.org).
const LAB_HOST = /\.ts\.net$|^localhost$|^127\.|^10\.|^192\.168\./;
let labEarthP: Promise<boolean> | null = null;
function labEarthOn(): Promise<boolean> {
  labEarthP ??= LAB_HOST.test(self.location.hostname)
    ? fetch(`${ROOT}lab/earth/on`, { cache: "no-store" }).then(
        (r) => r.ok,
        () => false,
      )
    : Promise.resolve(false);
  return labEarthP;
}
/** A tile from the lab's folder (or fetched once by the lab's server and kept there), null when there is none to ask. */
async function fromLab(request: Request): Promise<Response | null> {
  if (!(await labEarthOn())) return null;
  const headers = new Headers();
  const range = request.headers.get("range");
  if (range) headers.set("range", range);
  try {
    const res = await fetch(`${ROOT}lab/earth?u=${encodeURIComponent(request.url)}`, { headers, signal: request.signal });
    // (refused — not a kept kind — or the server's own fetch failed: the network as ever)
    if (res.status !== 400 && res.status !== 502) return res;
  } catch {}
  return null;
}

async function networkFetch(request: Request): Promise<Response> {
  const lab = await fromLab(request);
  if (lab) return lab;
  if (!request.url.startsWith(GEOPF)) return fetch(request);
  const log = geopfLogOf(request.url);
  const tiles = GEOPF_TILES_APART && geopfBudget(request.url) === "tiles";
  for (let k = 0; ; k++) {
    const t0 = Date.now();
    await geopfSlot(request.url, request.signal ?? null);
    const waited = Date.now() - t0;
    log.sent++;
    log.waitMs += waited;
    log.waitMax = Math.max(log.waitMax, waited);
    log.inflightMax = Math.max(log.inflightMax, ++geopfLogInflight);
    let res: Response;
    try {
      res = await fetch(request);
    } finally {
      geopfLogInflight--;
      if (tiles) geopfTilesInflight--;
      else geopfInflight--;
      geopfPump();
    }
    if (res.status === 429) log.limited++;
    else if (!res.ok) log.refused[res.status] = (log.refused[res.status] ?? 0) + 1;
    if (res.status === 429 && k >= 2) log.gaveUp++;
    if (res.status !== 429 || k >= 2) return res;
    log.retried++;
    const after = Number(res.headers.get("retry-after"));
    geopfPausedTo = Math.max(geopfPausedTo, Date.now() + (Number.isFinite(after) && after > 0 ? after * 1000 : 1500 * 2 ** k));
  }
}

/** A tile: from the cache (its last use refreshed), else fetched and kept — the budget enforced after. */
let evicting: Promise<void> | null = null;
async function tile(request: Request): Promise<Response> {
  // (a byte range of an archive — Overture's —: kept under a key of its own; the releases' listing: network first)
  const range = parseRange(request.headers.get("range"));
  if (range) return rangeTile(request, range.offset, range.length);
  if (request.url === OVERTURE_LIST) return listing(request);
  // (an offline zone's first: kept whatever the budget)
  const zoned = (await anyZoneTiles()) ? await (await zoneCache()).match(request) : undefined;
  // (marked as a zone's: the page — the tests — tells it from the network's)
  const fromZone = zoned && (await serve(zoned, ["x-kerr-zone", "1"]));
  if (fromZone) {
    serving(request.url, "zone");
    return fromZone;
  }
  const cache = await tileCache();
  const hit = await cache.match(request);
  // (marked as the cache's too: the page's network light counts it as no download — net-activity.ts)
  const fromCache = hit && (await serve(hit, ["x-kerr-cache", "lru"]));
  if (hit && fromCache) {
    serving(request.url, "lru");
    indexTouch({ url: request.url, t: Date.now(), size: Number(hit.headers.get("content-length")) || 0 });
    return fromCache;
  }
  // (PLAN-J8 J8-A, the offline relief's rule — agreed between the sessions, 17 Nov 2026: a RGE ALTI grid no zone holds, beside its LiDAR
  // a zone holds — the zone judged the LiDAR enough, away from the coast —: online asked as ever (the game's check of the LiDAR, the
  // Calanques'), offline none at once, a 404 — the game keeps the LiDAR, its tile no longer waiting. A zone on the coast holds both:
  // zones.ts seaCheck)
  const twin = zoned ? null : lidarTwinOf(request.url);
  if (twin && !self.navigator.onLine && (await anyZoneTiles()) && (await (await zoneCache()).match(twin))) {
    serving(request.url, "zone");
    return new Response(null, { status: 404, headers: { "x-kerr-zone": "1", "access-control-allow-origin": "*" } });
  }
  if (twin && (await anyZoneTiles()) && (await (await zoneCache()).match(twin))) {
    try {
      const res = await networkFetch(request);
      serving(request.url, "network");
      return res;
    } catch {
      // (the network cut — the worker's navigator said online —: the zone's answer)
      serving(request.url, "zone");
      return new Response(null, { status: 404, headers: { "x-kerr-zone": "1", "access-control-allow-origin": "*" } });
    }
  }
  serving(request.url, "network");
  const res = await networkFetch(request);
  // (a GIS service's exception sent with HTTP 200 in place of a tile: not kept)
  const gisRefused = !(res.headers.get("content-type") ?? "image/").startsWith("image/") && isGisTile(request.url, gisRules);
  if (res.ok && res.type !== "opaque" && !gisRefused) {
    const copy = res.clone();
    void (async () => {
      const body = await copy.arrayBuffer();
      // (in flight too: a relief grid kept packed — the budget holds four to six times more of them)
      const keep = await keepable(request.url, body, copy.headers);
      await cache.put(request, keep);
      const size = Number(keep.headers.get("content-length")) || body.byteLength;
      await indexPut({ url: request.url, t: Date.now(), size });
      tileAdded(size);
      evicting ??= enforceBudget().finally(() => (evicting = null));
    })();
  }
  return res;
}

/** A range served as a 206 (its key's whole body as kept), `zone` marked. */
function partial(body: ArrayBuffer, offset: number, zone: boolean, lru = false): Response {
  const headers = new Headers({
    "content-type": "application/octet-stream",
    "content-length": String(body.byteLength),
    "content-range": `bytes ${offset}-${offset + body.byteLength - 1}/*`,
  });
  if (zone) headers.set("x-kerr-zone", "1");
  if (lru) headers.set("x-kerr-cache", "lru");
  return new Response(body, { status: 206, headers });
}
/** A byte range of an archive (the Cache API keeps no partial response: each range a whole one under rangeKey): a zone's,
 *  the cache's, else the network's — kept under the budget as any tile. */
async function rangeTile(request: Request, offset: number, length: number): Promise<Response> {
  const key = rangeKey(request.url, offset, length);
  const zoned = await (await caches.open(ZONE_CACHE)).match(key);
  if (zoned) {
    serving(key, "zone");
    return partial(await zoned.arrayBuffer(), offset, true);
  }
  const cache = await caches.open(TILE_CACHE);
  const hit = await cache.match(key);
  if (hit) {
    serving(key, "lru");
    void indexPut({ url: key, t: Date.now(), size: length });
    return partial(await hit.arrayBuffer(), offset, false, true);
  }
  serving(key, "network");
  let body: ArrayBuffer;
  let res: Response;
  try {
    res = (await fromLab(request)) ?? (await fetch(request));
    if (res.status !== 206) return res;
    body = await res.arrayBuffer();
  } catch (e) {
    // (cut before its end — the asker gone, a scene given up —: not kept; said in the stats, the tests' diagnosis)
    rangesCut.push(key.slice(0, 240));
    if (rangesCut.length > 32) rangesCut.shift();
    throw e;
  }
  if (body.byteLength === length) {
    void (async () => {
      await cache.put(key, new Response(body.slice(0), { status: 200, headers: { "content-length": String(length) } }));
      await indexPut({ url: key, t: Date.now(), size: length });
      tileAdded(length);
      evicting ??= enforceBudget().finally(() => (evicting = null));
    })();
  }
  return partial(body, offset, false);
}
/** Overture's releases' listing: the network's (kept), else a zone's or the cache's — a release may have gone since */
async function listing(request: Request): Promise<Response> {
  const cache = await caches.open(TILE_CACHE);
  try {
    const res = await fetch(request, { signal: AbortSignal.timeout(6000) });
    if (res.ok) {
      const body = await res.arrayBuffer();
      void cache.put(request.url, new Response(body.slice(0), { status: 200, headers: res.headers }));
      void indexPut({ url: request.url, t: Date.now(), size: body.byteLength });
      serving(request.url, "network");
      return new Response(body, { status: 200, headers: res.headers });
    }
    throw new Error(`HTTP ${res.status}`);
  } catch (e) {
    const zoned = await (await caches.open(ZONE_CACHE)).match(request.url);
    if (zoned) {
      serving(request.url, "zone");
      return serve(zoned, ["x-kerr-zone", "1"]).then((r) => r ?? zoned);
    }
    const hit = await cache.match(request.url);
    if (hit) {
      serving(request.url, "lru");
      return hit;
    }
    throw e;
  }
}

async function enforceBudget() {
  const b = await budget();
  // (under the budget by the running total: nothing read — a tile fetched twice at once counts twice, the next exact read sets it right)
  if (tileTotal !== null && tileTotal <= b) return;
  const all = await indexAll();
  let total = 0;
  for (const e of all) total += e.size;
  const out = evictions(all, b);
  if (out.length) {
    const cache = await caches.open(TILE_CACHE);
    await Promise.all(out.map((u) => cache.delete(u)));
    await indexDelete(out);
    const gone = new Set(out);
    for (const e of all) if (gone.has(e.url)) total -= e.size;
  }
  tileTotal = total;
}
