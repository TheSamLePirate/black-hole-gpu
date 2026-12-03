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

/** Override the data host base URL (e.g. local dev server or e2e fixture server). */
export function setLuxDataBase(base: string | null): void {
  customBase = base ? base.replace(/\/+$/, "") : null;
  manifestLoaded = false;
  manifestInflight = null;
  manifestFailures = 0;
  manifestRetryAt = 0;
}
/** Override the manifest in memory (tests, local builds). */
export function setLuxManifest(manifest: LuxManifest): void {
  activeManifest = manifest;
  manifestLoaded = true;
  manifestInflight = null;
  manifestFailures = 0;
  manifestRetryAt = 0;
}
/** Reset runtime manifest load state (unit tests). */
export function resetLuxManifestState(): void {
  activeManifest = EMPTY_LUX_MANIFEST;
  manifestLoaded = false;
  manifestInflight = null;
  manifestFailures = 0;
  manifestRetryAt = 0;
}
/** Clear only the retry backoff timer (unit tests simulating elapsed backoff). */
export function clearLuxManifestBackoff(): void {
  manifestRetryAt = 0;
}
/** Whether a real runtime manifest has been loaded (true) or we are still on the empty fallback (false). */
export function isLuxManifestLoaded(): boolean {
  return manifestLoaded;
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
          return activeManifest;
        }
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

/** Fetch a prepared Luxembourg cell from its content-addressed URL (null if absent or failed). */
export async function fetchLuxCell(
  kind: LuxCellKind,
  x: number,
  y: number,
  fetcher: (url: string, init?: RequestInit) => Promise<Response> = (u, i) => fetch(u, i),
  signal?: AbortSignal,
): Promise<ArrayBuffer | null> {
  await initLuxManifest(fetcher);
  const url = luxCellUrl(kind, x, y);
  if (!url) return null;
  try {
    const r = await fetcher(url, signal ? { signal } : undefined);
    if (!r.ok) return null;
    return await r.arrayBuffer();
  } catch {
    return null;
  }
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
