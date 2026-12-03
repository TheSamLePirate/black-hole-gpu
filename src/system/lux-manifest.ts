// PLAN-LUXEMBOURG-AAA LU-H — content-addressed manifest and client for Luxembourg's prepared data cells
// (trees LU-4, LOD2 far buildings & J8-8 near meshes LU-5, bridges & power lines LU-6, ELLX ground net)
// hosted on Sam's server (samlepirate.org/data/lux/).
// Rules (docs/ASSETS.md D13): every file is named by its content hash, immutable forever, served with CORS `*`
// and `Cache-Control: public, max-age=31536000, immutable`; missing cells return null and fall back cleanly
// to live COG canopy (LU-3) and Overture buildings.
// The runtime manifest is fetched from `${luxDataBase()}/manifest.json` at startup (network-first online,
// ZONE_CACHE -> SHELL offline) so the JS bundle never embeds the national cell list (~447 KB for ~2,400 cells).

export type LuxCellKind = "trees" | "buildings" | "meshes" | "structures";

export interface LuxCellEntry {
  /** content-addressed filename, e.g. "16944-11194-a1b2c3d4.kfc" */
  file: string;
  /** 8+ hex chars of SHA-256 */
  hash: string;
  /** payload size in bytes */
  bytes: number;
  /** optional item count (trees, buildings, spans) */
  count?: number;
}

export type LuxAirportNetEntry = string | { file: string; cells: string[] };

export interface LuxManifest {
  version: number;
  base: string;
  trees: Record<string, LuxCellEntry>;
  buildings: Record<string, LuxCellEntry>;
  meshes?: Record<string, LuxCellEntry>;
  structures: Record<string, LuxCellEntry>;
  /** Published offline airport ground networks (ICAO -> filename or `{ file, cells }` under data/lux/) */
  airportNets?: Record<string, LuxAirportNetEntry>;
}

export const LUX_DATA_BASE_DEFAULT = "https://samlepirate.org/data/lux";

/** Empty in-bundle fallback: zero cells bundled in JS; runtime always fetches `${luxDataBase()}/manifest.json`. */
export const EMPTY_LUX_MANIFEST: LuxManifest = {
  version: 1,
  base: LUX_DATA_BASE_DEFAULT,
  trees: {},
  buildings: {},
  meshes: {},
  structures: {},
  airportNets: {},
};

/** Fallback z 15 cell coordinates for legacy string-only `airportNets` entries without explicit `cells`. */
export const LUX_AIRPORT_CELLS: Record<string, { x: number; y: number }> = {
  ELLX: { x: 16949, y: 11165 },
};

let customBase: string | null = null;
let activeManifest: LuxManifest = EMPTY_LUX_MANIFEST;
let manifestLoaded = false;
let manifestInflight: Promise<LuxManifest> | null = null;
let manifestFailures = 0;
let manifestRetryAt = 0;
/** (3 Dec 2026) the host answered 404 for the manifest: no pack published there — the other sources stand in, asked again later */
let manifestUnpublished = false;
/** how long a 404 manifest waits before it is asked again [ms] (a pack is published rarely) */
export const LUX_UNPUBLISHED_RETRY_MS = 300_000;

/** Override the data host base URL (e.g. local dev server or e2e fixture server). */
export function setLuxDataBase(base: string | null): void {
  customBase = base ? base.replace(/\/+$/, "") : null;
  manifestLoaded = false;
  manifestInflight = null;
  manifestFailures = 0;
  manifestRetryAt = 0;
  manifestUnpublished = false;
}
/** Override the manifest in memory (tests, local builds). */
export function setLuxManifest(manifest: LuxManifest): void {
  activeManifest = manifest;
  manifestLoaded = true;
  manifestInflight = null;
  manifestFailures = 0;
  manifestRetryAt = 0;
  manifestUnpublished = false;
}
/** Reset runtime manifest load state (unit tests). */
export function resetLuxManifestState(): void {
  activeManifest = EMPTY_LUX_MANIFEST;
  manifestLoaded = false;
  manifestInflight = null;
  manifestFailures = 0;
  manifestRetryAt = 0;
  manifestUnpublished = false;
}
/** Clear only the retry backoff timer (unit tests simulating elapsed backoff). */
export function clearLuxManifestBackoff(): void {
  manifestRetryAt = 0;
}
/** Whether a real runtime manifest has been loaded (true) or we are still on the empty fallback (false). */
export function isLuxManifestLoaded(): boolean {
  return manifestLoaded;
}
/** Whether the host said it has no Luxembourg pack (HTTP 404 for the manifest) — not a failure: the other sources stand in. */
export function isLuxPackUnpublished(): boolean {
  return !manifestLoaded && manifestUnpublished;
}
export function getLuxManifest(): LuxManifest {
  return activeManifest;
}
export function luxDataBase(): string {
  if (customBase) return customBase;
  const loc =
    typeof globalThis !== "undefined" ? (globalThis as { location?: { hostname?: string; origin?: string } }).location : undefined;
  if (loc?.origin && (loc.hostname === "localhost" || loc.hostname === "127.0.0.1")) {
    return `${loc.origin}/data/lux`;
  }
  return activeManifest.base ?? LUX_DATA_BASE_DEFAULT;
}

/** Load the published runtime manifest from `${luxDataBase()}/manifest.json`.
 *  Deduplicates concurrent calls; never caches a failed load — retries with exponential backoff (1s .. 60s)
 *  once the backoff window elapses, or immediately when `force` is true (e.g. before creating an offline zone). */
export function initLuxManifest(
  fetcher: (url: string, init?: RequestInit) => Promise<Response> = (u, i) => fetch(u, i),
  force = false,
): Promise<LuxManifest> {
  if (manifestLoaded) return Promise.resolve(activeManifest);
  if (manifestInflight) return manifestInflight;
  if (!force && manifestRetryAt > Date.now()) return Promise.resolve(activeManifest);
  const p = (async () => {
    try {
      const url = `${luxDataBase().replace(/\/+$/, "")}/manifest.json`;
      const init = typeof AbortSignal !== "undefined" && "timeout" in AbortSignal ? { signal: AbortSignal.timeout(5_000) } : undefined;
      const r = await fetcher(url, init);
      if (r.ok) {
        const j = (await r.json()) as LuxManifest;
        if (j && typeof j === "object" && typeof j.version === "number") {
          activeManifest = j;
          manifestLoaded = true;
          manifestFailures = 0;
          manifestRetryAt = 0;
          manifestUnpublished = false;
          return activeManifest;
        }
      }
      if (r.status === 404) {
        manifestUnpublished = true;
        manifestFailures = 0;
        manifestRetryAt = Date.now() + LUX_UNPUBLISHED_RETRY_MS;
        return activeManifest;
      }
      manifestFailures++;
      manifestRetryAt = Date.now() + Math.min(60_000, 1000 * 2 ** Math.min(6, manifestFailures - 1));
    } catch {
      manifestFailures++;
      manifestRetryAt = Date.now() + Math.min(60_000, 1000 * 2 ** Math.min(6, manifestFailures - 1));
    } finally {
      manifestInflight = null;
    }
    return activeManifest;
  })();
  manifestInflight = p;
  return p;
}

/** Content-addressed URL for a cell in the manifest (null if the cell has not been published). */
export function luxCellUrl(kind: LuxCellKind, x: number, y: number, manifest = activeManifest, base = luxDataBase()): string | null {
  const entry = manifest[kind]?.[`${x}/${y}`];
  if (!entry) return null;
  return `${base.replace(/\/+$/, "")}/${kind}/${entry.file}`;
}

/** (LU-V, 3 Dec 2026) Whether bytes kept for a Luxembourg cell are still the published pack's. The prepared caches' keys carry no
 *  pack — CELL_CACHE by x/y, MESH_CACHE by a generation the builds keep (20240101) —: a player who came with an earlier pack kept its
 *  buildings and meshes for good, a new pack's towers and corrected heights never seen. False only when the manifest is loaded, holds
 *  the cell, and the bytes' SHA-256 does not begin with its hash (a border cell merged with Overture is never the file: prepared again
 *  once a session); true when the manifest is not loaded (the host down, offline without a zone: the cache stands) or has no entry. */
export async function luxCellCurrent(
  kind: LuxCellKind,
  x: number,
  y: number,
  buf: ArrayBuffer,
  manifest = activeManifest,
  loaded = manifestLoaded,
): Promise<boolean> {
  if (!loaded) return true;
  const entry = manifest[kind]?.[`${x}/${y}`];
  if (!entry?.hash) return true;
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", buf));
  let hex = "";
  for (const b of d) hex += b.toString(16).padStart(2, "0");
  return hex.startsWith(entry.hash.toLowerCase());
}

/** Published airport ground network URL for an ICAO code (null if none published in manifest). */
export function luxAirportNetUrl(code: string, manifest = activeManifest, base = luxDataBase()): string | null {
  const entry = manifest.airportNets?.[code.toUpperCase()];
  if (!entry) return null;
  const file = typeof entry === "string" ? entry : entry.file;
  return file ? `${base.replace(/\/+$/, "")}/${file}` : null;
}

/** Content-addressed filename helper for build scripts (scripts/build-lux-*.ts). */
export function luxCellFilename(x: number, y: number, hash8: string, ext: string): string {
  return `${x}-${y}-${hash8.slice(0, 8).toLowerCase()}.${ext}`;
}

/** Result of fetching a prepared Luxembourg cell:
 *  - `ok`: cell fetched from `/data/lux/` and ready to use/cache
 *  - `absent`: runtime manifest IS loaded and this cell is not published (or HTTP 404) -> the other sources' stand-in
 *  - `unpublished`: the host answers 404 for the manifest itself — no Luxembourg pack published there (yet) -> the other sources'
 *    stand-in, as before the pack existed (cell-worker.ts never keeps a stand-in for a Luxembourg cell: its caches' keys have no source)
 *  - `unavailable`: manifest not loaded, network error, timeout, or transient HTTP status -> MUST NOT poison persistent cell caches */
export type LuxCellFetchResult =
  | { status: "ok"; data: ArrayBuffer }
  | { status: "absent" }
  | { status: "unpublished" }
  | { status: "unavailable"; reason: string };

/** Fetch a prepared Luxembourg cell with explicit absent-vs-unavailable status (prevents transient cache poisoning in cell-worker.ts). */
export async function fetchLuxCellResult(
  kind: LuxCellKind,
  x: number,
  y: number,
  fetcher: (url: string, init?: RequestInit) => Promise<Response> = (u, i) => fetch(u, i),
  signal?: AbortSignal,
): Promise<LuxCellFetchResult> {
  await initLuxManifest(fetcher);
  if (!manifestLoaded) return manifestUnpublished ? { status: "unpublished" } : { status: "unavailable", reason: "manifest not loaded" };
  const url = luxCellUrl(kind, x, y);
  if (!url) return { status: "absent" };
  try {
    const r = await fetcher(url, signal ? { signal } : undefined);
    if (r.ok) return { status: "ok", data: await r.arrayBuffer() };
    if (r.status === 404) return { status: "absent" };
    return { status: "unavailable", reason: `HTTP ${r.status}` };
  } catch (e) {
    return { status: "unavailable", reason: String(e) };
  }
}

/** Fetch a prepared Luxembourg cell from its content-addressed URL (null if absent or unavailable). */
export async function fetchLuxCell(
  kind: LuxCellKind,
  x: number,
  y: number,
  fetcher: (url: string, init?: RequestInit) => Promise<Response> = (u, i) => fetch(u, i),
  signal?: AbortSignal,
): Promise<ArrayBuffer | null> {
  const res = await fetchLuxCellResult(kind, x, y, fetcher, signal);
  return res.status === "ok" ? res.data : null;
}

/** All content-addressed URLs in the manifest within a set of z 15 cell keys (for offline zones — LU-7).
 *  Includes the airport ground network (`airportnet-ELLX-<hash>.json`) when the zone intersects any of the airport's cells,
 *  plus `manifest.json` so the Service Worker can serve the matching manifest from ZONE_CACHE offline even after a new app BUILD. */
export function luxZoneCellUrls(cells: readonly { x: number; y: number }[], manifest = activeManifest, base = luxDataBase()): string[] {
  const out: string[] = [];
  const cellSet = new Set<string>();
  for (const { x, y } of cells) {
    cellSet.add(`${x}/${y}`);
    for (const kind of ["trees", "buildings", "meshes", "structures"] as const) {
      const u = luxCellUrl(kind, x, y, manifest, base);
      if (u) out.push(u);
    }
  }
  for (const [icao, entry] of Object.entries(manifest.airportNets ?? {})) {
    const airportCells =
      typeof entry === "string"
        ? LUX_AIRPORT_CELLS[icao]
          ? [`${LUX_AIRPORT_CELLS[icao]!.x}/${LUX_AIRPORT_CELLS[icao]!.y}`]
          : []
        : entry.cells;
    if (!airportCells.some((c) => cellSet.has(c))) continue;
    const netUrl = luxAirportNetUrl(icao, manifest, base);
    if (netUrl) out.push(netUrl);
  }
  if (out.length > 0) {
    out.push(`${base.replace(/\/+$/, "")}/manifest.json`);
  }
  return out;
}
