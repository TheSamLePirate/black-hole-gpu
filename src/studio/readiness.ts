// PLAN-RENDU-VIDEO-AAA RV1 — whether the world's data for the view are in: one owner for what the films, the e2e (J8-A, the promo
// director) and the Studio wait for before a frame. Moved whole from automation.ts's `__bh.sys.flightReady` (PLAN-J8 §0), which now
// calls it: the ground's tiles and orthophotos, the Moon's or Mars's, the near scene complete (not the quick one), the building, mesh,
// forest and street cells' pools idle, the far layer's wanted cells resident; with a track, what the whole flight will ask. `why` names
// what is not yet; `notes` what is said without holding.

import type { Renderer } from "../renderer";
import type { ZoneRecord } from "../pwa/rules";
import { cellPool, forestPoolMade, meshPoolMade, streetPoolMade, zoneCellsIO } from "../system/cell-workers";
import type { StudioPrep } from "./studio";
import { FOREST_CACHE } from "../system/forest-cells";
import { CELL_CACHE } from "../system/cell-pool";
import { STREET_CACHE } from "../system/street-cells";
import { FOREST_NEAR_M, MESH_NEAR_M } from "../system/building-cells";
import { MESH_CACHE, MESH_RECIPE } from "../system/mesh-cells";
import { corridorDistance } from "../system/zones";
import { tilesWithin } from "../system/ign-canopy";
import { routeCells } from "./route";

/** the reach of the cells made first about a film's first near centre and its eye [m]: the near scene reads its street cells in a
 *  square of the roads' reach about each (scenery-worker.ts CELL_ROAD_REACH_M, ±2.5 km) — its corners at 3.54 km —, and a margin.
 *  (3.2 km left the corners out: the first full scene was made again for them, studio-rv8 5 Dec 2026) */
const NEAR_FIRST_M = 3700;

/** PLAN-J8 J8-A (c), Sam's decision of 17 Nov 2026: the far layer's cells refused for its budget no nearer than this [m] do not hold
 *  the readiness — counted apart in its notes (none refused nearer over Paris's track: 17.9 km at the nearest, j8-far-track) */
export const FAR_BUDGET_NEAR_M = 12_000;

/**
 * PLAN-RENDU-VIDEO-AAA RV8 — a film's route made before its first frame: the cells its frames will wait for (routeCells — the selection
 * the readiness checks along a track), prepared into the caches the game's pools read — the building cells first (the forests' and
 * meshes' read their headers), then the streets' and meshes' together, on workers of their own (the film is not played: the machine is
 * its). The far layer's within its whole reach (ZONE_FAR_REACH_M, 20 km — routeCells' default): within 12 km only, the cells from 12
 * to 17.9 km over Paris — accepted by its budget, so holding a frame — were made during the film, 98.5 s of its 152.9 s of waits
 * (studio-rv8, 4 Dec 2026). Not the forests: 112 s to prepare for 13–26 s of the film's waits (studio-rv8): made as the film asks.
 * Those already made are found in the caches. `tell` says how far; `signal` stops it (those made kept).
 */
export async function prepareRoute(
  points: readonly (readonly [number, number])[],
  tell: (what: string) => void,
  signal: AbortSignal,
  /** the near scene's first centre [° WGS84] (the film's first stretch, studio.ts): its cells made first, then `made` told */
  near?: { at: readonly [number, number]; made: () => void },
): Promise<StudioPrep> {
  const t0 = performance.now();
  const want = routeCells(points);
  const cores = navigator.hardwareConcurrency ?? 4;
  const cells: StudioPrep["cells"] = {};
  const one = async (
    name: string,
    tiles: { x: number; y: number }[],
    run: typeof zoneCellsIO.prepare,
    workers: number,
    shown: Record<string, string>,
  ) => {
    const t = performance.now();
    shown[name] = `0/${tiles.length}`;
    const say = () =>
      tell(
        `route: ${Object.entries(shown)
          .map(([k, v]) => `${k} ${v}`)
          .join(", ")}`,
      );
    say();
    const r = await run(tiles, {
      workers,
      signal,
      progress: (done, total) => {
        shown[name] = `${done}/${total}`;
        say();
      },
    });
    cells[name] = { wanted: tiles.length, made: r.count, failed: r.failed, ms: Math.round(performance.now() - t) };
  };
  // (RV8, 5 Dec 2026: the cells the near scene reads about its first centre — the street cells within its roads' reach and the
  // building cells under them, those before: a street cell made without them is incomplete, made again — first; the scene asked
  // then (`near.made`). Made without them, the first full scene was made again once they came, ≈ 20 s more at the first frame,
  // studio-rv8 over Luxembourg-ville)
  if (near && !signal.aborted) {
    const t = performance.now();
    const seen = new Map<string, { x: number; y: number }>();
    for (const [la, lo] of [near.at, points[0]].filter((p) => !!p) as (readonly [number, number])[])
      for (const { x, y } of tilesWithin(15, la, lo, NEAR_FIRST_M)) seen.set(`${x}/${y}`, { x, y });
    const around = [...seen.values()];
    tell(`route: near ${around.length} cells`);
    const b = await zoneCellsIO.prepare(around, { workers: Math.max(2, Math.min(6, cores - 4)), signal });
    const s = signal.aborted ? null : await zoneCellsIO.prepareStreets(around, { workers: Math.max(2, Math.min(6, cores - 4)), signal });
    cells.near = {
      wanted: around.length * 2,
      made: b.count + (s?.count ?? 0),
      failed: b.failed + (s?.failed ?? 0),
      ms: Math.round(performance.now() - t),
    };
  }
  near?.made();
  if (!signal.aborted) await one("buildings", want.far, zoneCellsIO.prepare, Math.max(2, Math.min(6, cores - 4)), {});
  if (!signal.aborted) {
    const shown: Record<string, string> = {};
    const w = Math.max(1, Math.min(2, Math.floor((cores - 4) / 3)));
    await Promise.all([
      one("streets", want.street, zoneCellsIO.prepareStreets, w, shown),
      one("meshes", want.mesh, zoneCellsIO.prepareMeshes, w, shown),
    ]);
  }
  return { route: points.length, ms: Math.round(performance.now() - t0), cells };
}

export interface ReadinessDeps {
  renderer: Renderer;
  /** the offline zones (pwa.zones.list): a track's corridor */
  zones: () => Promise<ZoneRecord[]>;
}

export async function worldReadiness(d: ReadinessDeps, o?: { track?: { points: readonly (readonly [number, number, number?])[] } }) {
  const why: string[] = [];
  const t = d.renderer.earthTiles;
  if (t.pending > 0 || t.orthoPending > 0) why.push(`tiles ${t.pending} + orthophotos ${t.orthoPending} pending`);
  // (a tile whose load failed is no longer « pending » — offline, one missing from a zone — but drawn from its parent: missing)
  if (t.standIns > 0) why.push(`${t.standIns} tiles failed, drawn from their parent's`);
  // (the Moon's or Mars's own tiles — their relief and imagery, system/moon-tiles.ts — drawn there and still coming: without
  // them the ground is the global map's alone; the promo films down to the Moon and into Valles Marineris wait for them, PV5,
  // 3 Dec 2026)
  const mt = d.renderer.moonTiles;
  if (mt.active && mt.enabled && mt.pending > 0) why.push(`${mt.world} tiles ${mt.pending} pending`);
  const s = d.renderer.earthScenery?.stats?.() as { status?: string; quick?: boolean } | undefined;
  // (no near scene wanted here — over 12 km, off the Earth, past 84°, off —: nothing to wait for; a promo film's eye in space
  // waited 120 s at its first frame for « near scene altitude », PV5, 3 Dec 2026)
  const none = ["altitude", "away-from-earth", "polar-limit", "off", "unsupported-storage-limit"];
  if (s && !none.includes(String(s.status)) && (s.status !== "ready" || s.quick))
    why.push(`near scene ${s.status}${s.quick ? " (quick)" : ""}`);
  if (d.renderer.earthScenery?.pending) why.push(`near scene pending: ${d.renderer.earthScenery.pendingWhy()}`);
  // (no near scene — the same reasons —: its box is none (scenery.ts drawnBox), so neither the far layer nor the street, mesh and
  // forest cells are drawn, and the cells cannot hold a frame — said in the notes. From orbit the pools' gauges and the far layer's
  // last wanted set never empty: the sky film's two orbit shots waited 3.7 s a frame for 2 477 building cells « past the bound »,
  // 26 of its 86 min, PV5, 5 Dec 2026)
  const sceneless = !!s && none.includes(String(s.status));
  const cellWhy: string[] = [];
  const p = cellPool().stats();
  if (p.queued || p.running || p.beyond) cellWhy.push(`cells: ${p.queued} queued, ${p.running} running, ${p.beyond} past the bound`);
  // (the streets' cells — J8-L —, when asked)
  const st = streetPoolMade()?.stats();
  const mp = meshPoolMade()?.stats();
  if (mp && (mp.queued || mp.running || mp.beyond))
    cellWhy.push(`mesh cells: ${mp.queued} queued, ${mp.running} running, ${mp.beyond} past the bound`);
  const fp = forestPoolMade()?.stats();
  if (fp && (fp.queued || fp.running || fp.beyond))
    cellWhy.push(`forest cells: ${fp.queued} queued, ${fp.running} running, ${fp.beyond} past the bound`);
  if (st && (st.queued || st.running || st.beyond))
    cellWhy.push(`street cells: ${st.queued} queued, ${st.running} running, ${st.beyond} past the bound`);
  const far = d.renderer.farBuildingsOn
    ? ((await d.renderer.farBuildings()).layer as {
        missing?: number;
        refused?: number;
        missingRefused?: number;
        missingNearestM?: number | null;
      } | null)
    : null;
  // (Sam's decision, 17 Nov 2026 — the reserve kept at 72 MiB: the cells its budget refuses past FAR_BUDGET_NEAR_M — the farthest,
  // 17.9 km and more over Paris — counted apart, said, not holding the flight; a cell still pending, or a refused one nearer, holds it)
  let pastBudget: { cells: number; nearestM: number } | null = null;
  if (far?.missing) {
    const refused = far.missingRefused ?? 0;
    const nearest = far.missingNearestM ?? 0;
    if (refused === far.missing && nearest >= FAR_BUDGET_NEAR_M) pastBudget = { cells: refused, nearestM: Math.round(nearest) };
    else cellWhy.push(`far layer: ${far.missing} wanted cells not resident`);
  }
  why.push(...(sceneless ? [] : cellWhy));
  // (a track — J8-A: the flight's points —: what the whole flight will ask, not only the view at the start — a ready zone whose
  // corridor covers every point, its building and street cells prepared; and every far cell within the far layer's reach of the
  // track, every street cell within the lamps', in the prepared caches; J8-8: every mesh cell within MESH_NEAR_M of it — the BD
  // TOPO's, in the IGN's box: elsewhere its meshes are a later step)
  let track: {
    zone: string | null;
    farMissing: number;
    streetMissing: number;
    meshMissing: number;
    forestMissing: number;
  } | null = null;
  if (o?.track?.points.length) {
    const pts = o.track.points.map((q) => [q[0], q[1]] as [number, number]);
    const zones = await d.zones();
    const zone = zones.find(
      (z) =>
        z.state === "ready" &&
        !!z.corridor &&
        pts.every((q) => corridorDistance(z.lat, z.lon, z.corridor!, q[0], q[1]) <= z.corridor!.halfWidthM),
    );
    if (!zone) why.push("no ready zone's corridor covers the track");
    else {
      if (!zone.cells) why.push("the zone's building cells not prepared");
      if (!zone.streets) why.push("the zone's street cells not prepared");
      if (!zone.meshes) why.push("the zone's mesh cells not prepared");
      if (!zone.forests) why.push("the zone's forest cells not prepared");
    }
    // (the cells the track wants — studio/route.ts, the selection the Studio prepares too)
    const want = routeCells(pts);
    // (a prepared cache's keys, KEYS_WAIT_MS at most: a key listing waiting behind a zone's writes — 17 Nov 2026, the big e2e's
    // count of the caches left unanswered 300 s while Toulon's cells were made after Paris — holds the flight, said, instead of
    // the check itself)
    const KEYS_WAIT_MS = 15_000;
    const keysOf = async (name: string): Promise<readonly Request[]> => {
      let late: ReturnType<typeof setTimeout> | undefined;
      try {
        return await Promise.race([
          (async () => await (await caches.open(name)).keys())(),
          new Promise<never>((_, no) => {
            late = setTimeout(() => no(new Error("late")), KEYS_WAIT_MS);
          }),
        ]);
      } catch (e) {
        if ((e as Error).message === "late") why.push(`the prepared cache ${name} did not list its keys in ${KEYS_WAIT_MS / 1000} s`);
        return [];
      } finally {
        clearTimeout(late);
      }
    };
    const have = async (name: string) =>
      new Set(
        (await keysOf(name)).map((r) =>
          r.url
            .split("/")
            .slice(-2)
            .join("/")
            .replace(/\.[a-z]+$/, ""),
        ),
      );
    const farHave = await have(CELL_CACHE),
      streetHave = await have(STREET_CACHE);
    // (a mesh cell's key: …/x/y.kmc?g=…&c=… — its generation and canopy in the query)
    const meshHave = new Set<string>();
    for (const r of await keysOf(MESH_CACHE)) {
      const url = new URL(r.url);
      if (url.searchParams.get("r") !== String(MESH_RECIPE)) continue;
      const m = /\/(\d+)\/(\d+)\.kmc/.exec(url.pathname);
      if (m) meshHave.add(`${m[1]}/${m[2]}`);
    }
    // (the zone's own selection — zone-cells.ts cellsAlong: they had disagreed by 8 cells over Paris)
    const meshMissing = want.mesh.filter((t) => !meshHave.has(`${t.x}/${t.y}`)).length;
    if (meshMissing) why.push(`${meshMissing} mesh cells within ${MESH_NEAR_M} m of the track not prepared`);
    // (J8-8b: the forest cells on the same selection — every source's, the BD TOPO's box or not)
    const forestHave = new Set<string>();
    for (const r of await keysOf(FOREST_CACHE)) {
      const m = /\/(\d+)\/(\d+)\.kfc/.exec(new URL(r.url).pathname);
      if (m) forestHave.add(`${m[1]}/${m[2]}`);
    }
    const forestMissing = want.forest.filter((t) => !forestHave.has(`${t.x}/${t.y}`)).length;
    if (forestMissing) why.push(`${forestMissing} forest cells within ${FOREST_NEAR_M} m of the track not prepared`);
    const farMissing = want.far.filter((t) => !farHave.has(`${t.x}/${t.y}`)).length;
    const streetMissing = want.street.filter((t) => !streetHave.has(`${t.x}/${t.y}`)).length;
    if (farMissing) why.push(`${farMissing} far cells within reach of the track not prepared`);
    if (streetMissing) why.push(`${streetMissing} street cells within reach of the track not prepared`);
    track = { zone: zone?.id ?? null, farMissing, streetMissing, meshMissing, forestMissing };
  }
  // (said, not holding: « far layer: N past the budget, nearest X km »)
  const notes = pastBudget ? [`far layer: ${pastBudget.cells} past the budget, nearest ${(pastBudget.nearestM / 1000).toFixed(1)} km`] : [];
  if (sceneless && cellWhy.length) notes.push(`no near scene (${s?.status}), not waited for: ${cellWhy.join("; ")}`);
  return { ready: why.length === 0, why, notes, cells: p, far, track };
}
