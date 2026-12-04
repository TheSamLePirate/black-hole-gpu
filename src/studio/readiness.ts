// PLAN-RENDU-VIDEO-AAA RV1 — whether the world's data for the view are in: one owner for what the films, the e2e (J8-A, the promo
// director) and the Studio wait for before a frame. Moved whole from automation.ts's `__bh.sys.flightReady` (PLAN-J8 §0), which now
// calls it: the ground's tiles and orthophotos, the Moon's or Mars's, the near scene complete (not the quick one), the building, mesh,
// forest and street cells' pools idle, the far layer's wanted cells resident; with a track, what the whole flight will ask. `why` names
// what is not yet; `notes` what is said without holding.

import type { Renderer } from "../renderer";
import type { ZoneRecord } from "../pwa/rules";
import { cellPool, forestPoolMade, meshPoolMade, streetPoolMade } from "../system/cell-workers";
import { FOREST_CACHE } from "../system/forest-cells";
import { CELL_CACHE } from "../system/cell-pool";
import { tilesWithin } from "../system/ign-canopy";
import { STREET_CACHE } from "../system/street-cells";
import { FOREST_NEAR_M, MESH_NEAR_M } from "../system/building-cells";
import { inBdtopoBox } from "../system/bdtopo";
import { MESH_CACHE } from "../system/mesh-cells";
import { cellsAlong } from "../system/zone-cells";
import { corridorDistance, ZONE_FAR_REACH_M, ZONE_STREET_REACH_M } from "../system/zones";

/** PLAN-J8 J8-A (c), Sam's decision of 17 Nov 2026: the far layer's cells refused for its budget no nearer than this [m] do not hold
 *  the readiness — counted apart in its notes (none refused nearer over Paris's track: 17.9 km at the nearest, j8-far-track) */
export const FAR_BUDGET_NEAR_M = 12_000;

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
  const p = cellPool().stats();
  if (p.queued || p.running || p.beyond) why.push(`cells: ${p.queued} queued, ${p.running} running, ${p.beyond} past the bound`);
  // (the streets' cells — J8-L —, when asked)
  const st = streetPoolMade()?.stats();
  const mp = meshPoolMade()?.stats();
  if (mp && (mp.queued || mp.running || mp.beyond))
    why.push(`mesh cells: ${mp.queued} queued, ${mp.running} running, ${mp.beyond} past the bound`);
  const fp = forestPoolMade()?.stats();
  if (fp && (fp.queued || fp.running || fp.beyond))
    why.push(`forest cells: ${fp.queued} queued, ${fp.running} running, ${fp.beyond} past the bound`);
  if (st && (st.queued || st.running || st.beyond))
    why.push(`street cells: ${st.queued} queued, ${st.running} running, ${st.beyond} past the bound`);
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
    else why.push(`far layer: ${far.missing} wanted cells not resident`);
  }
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
    // (the track sampled every 2 km: the cells within reach of each)
    const samples: [number, number][] = [];
    for (let k = 0; k < pts.length; k++) {
      const [a, b] = [pts[k]!, pts[Math.min(k + 1, pts.length - 1)]!];
      const km = Math.hypot((b[0] - a[0]) * 111.2, (b[1] - a[1]) * 111.2 * Math.cos((a[0] * Math.PI) / 180));
      const n = Math.max(1, Math.ceil(km / 2));
      for (let i = 0; i < n; i++) samples.push([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]);
    }
    samples.push(pts[pts.length - 1]!);
    const wanted = (reach: number) => {
      const set = new Set<string>();
      for (const [la, lo] of samples) for (const t of tilesWithin(15, la, lo, reach)) set.add(`${t.x}/${t.y}`);
      return set;
    };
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
      const m = /\/(\d+)\/(\d+)\.kmc/.exec(new URL(r.url).pathname);
      if (m) meshHave.add(`${m[1]}/${m[2]}`);
    }
    // (the zone's own selection — zone-cells.ts cellsAlong: they had disagreed by 8 cells over Paris)
    const meshMissing = cellsAlong(pts, MESH_NEAR_M).filter((t) => inBdtopoBox(t.x, t.y) && !meshHave.has(`${t.x}/${t.y}`)).length;
    if (meshMissing) why.push(`${meshMissing} mesh cells within ${MESH_NEAR_M} m of the track not prepared`);
    // (J8-8b: the forest cells on the same selection — every source's, the BD TOPO's box or not)
    const forestHave = new Set<string>();
    for (const r of await keysOf(FOREST_CACHE)) {
      const m = /\/(\d+)\/(\d+)\.kfc/.exec(new URL(r.url).pathname);
      if (m) forestHave.add(`${m[1]}/${m[2]}`);
    }
    const forestMissing = cellsAlong(pts, FOREST_NEAR_M).filter((t) => !forestHave.has(`${t.x}/${t.y}`)).length;
    if (forestMissing) why.push(`${forestMissing} forest cells within ${FOREST_NEAR_M} m of the track not prepared`);
    const farMissing = [...wanted(ZONE_FAR_REACH_M)].filter((k) => !farHave.has(k)).length;
    const streetMissing = [...wanted(ZONE_STREET_REACH_M)].filter((k) => !streetHave.has(k)).length;
    if (farMissing) why.push(`${farMissing} far cells within reach of the track not prepared`);
    if (streetMissing) why.push(`${streetMissing} street cells within reach of the track not prepared`);
    track = { zone: zone?.id ?? null, farMissing, streetMissing, meshMissing, forestMissing };
  }
  // (said, not holding: « far layer: N past the budget, nearest X km »)
  const notes = pastBudget ? [`far layer: ${pastBudget.cells} past the budget, nearest ${(pastBudget.nearestM / 1000).toFixed(1)} km`] : [];
  return { ready: why.length === 0, why, notes, cells: p, far, track };
}
