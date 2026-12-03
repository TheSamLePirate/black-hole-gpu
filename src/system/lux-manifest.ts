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

export interface LuxManifest {
  version: number;
  base: string;
  trees: Record<string, LuxCellEntry>;
  buildings: Record<string, LuxCellEntry>;
  meshes?: Record<string, LuxCellEntry>;
  structures: Record<string, LuxCellEntry>;
  /** Published offline airport ground networks (ICAO -> filename under data/lux/) */
  airportNets?: Record<string, string>;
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

/** z 15 cell coordinates of Luxembourg airports that ship a published ground network in `manifest.airportNets`. */
export const LUX_AIRPORT_CELLS: Record<string, { x: number; y: number }> = {
  ELLX: { x: 16949, y: 11165 },
};

let customBase: string | null = null;
let activeManifest: LuxManifest = EMPTY_LUX_MANIFEST;
let manifestLoadP: Promise<LuxManifest> | null = null;

/** Override the data host base URL (e.g. local dev server or e2e fixture server). */
export function setLuxDataBase(base: string | null): void {
  customBase = base ? base.replace(/\/+$/, "") : null;
  manifestLoadP = null;
}
/** Override the manifest in memory (tests, local builds). */
export function setLuxManifest(manifest: LuxManifest): void {
  activeManifest = manifest;
  manifestLoadP = Promise.resolve(manifest);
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

/** Load the published runtime manifest from `${luxDataBase()}/manifest.json` once (bundled manifest is fallback). */
export function initLuxManifest(
  fetcher: (url: string, init?: RequestInit) => Promise<Response> = (u, i) => fetch(u, i),
): Promise<LuxManifest> {
  if (manifestLoadP) return manifestLoadP;
  manifestLoadP = (async () => {
    try {
      const url = `${luxDataBase().replace(/\/+$/, "")}/manifest.json`;
      const r = await fetcher(url, { signal: AbortSignal.timeout(5_000) });
      if (r.ok) {
        const j = (await r.json()) as LuxManifest;
        if (j && typeof j === "object" && typeof j.version === "number") {
          activeManifest = j;
        }
      }
    } catch {
      /* offline or unreachable -> keep bundled fallback manifest */
    }
    return activeManifest;
  })();
  return manifestLoadP;
}

/** Content-addressed URL for a cell in the manifest (null if the cell has not been published). */
export function luxCellUrl(kind: LuxCellKind, x: number, y: number, manifest = activeManifest, base = luxDataBase()): string | null {
  const entry = manifest[kind]?.[`${x}/${y}`];
  if (!entry) return null;
  return `${base.replace(/\/+$/, "")}/${kind}/${entry.file}`;
}

/** Published airport ground network URL for an ICAO code (null if none published in manifest). */
export function luxAirportNetUrl(code: string, manifest = activeManifest, base = luxDataBase()): string | null {
  const file = manifest.airportNets?.[code.toUpperCase()];
  if (!file) return null;
  return `${base.replace(/\/+$/, "")}/${file}`;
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
 *  Includes the airport ground network (`airportnet-ELLX-<hash>.json`) when the zone covers ELLX, plus `manifest.json`
 *  so the Service Worker can serve the matching manifest from ZONE_CACHE offline even after a new app BUILD clears SHELL. */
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
  for (const [icao, c] of Object.entries(LUX_AIRPORT_CELLS)) {
    if (!cellSet.has(`${c.x}/${c.y}`)) continue;
    const netUrl = luxAirportNetUrl(icao, manifest, base);
    if (netUrl) out.push(netUrl);
  }
  if (out.length > 0) {
    out.push(`${base.replace(/\/+$/, "")}/manifest.json`);
  }
  return out;
}
