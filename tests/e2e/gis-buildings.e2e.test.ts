import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { readPng } from "./lib/png";

// The GIS viewer's game buildings (docs/PLAN-GIS-VIEWER-AAA.md G5, first and second lots): in Paris, two adjoining buildings of the near mesh
// cells — found on a grid of the view's identity (__bh.gis.buildingGrid) —, one selected: its card read from its source (its J8
// record's key against the BD TOPO tile's full cleabs: « ok »), it alone tinted (its pixels changed, its neighbour's and the rest's
// not); a real click on the neighbour moves the selection; the camera taken 3 km away and 1 500 m up looking down at it (2nd lot: its
// near cell evicted, the building drawn by the far layer — its far pixels named back to the same cell and rank, its far record tinted
// alone once selected) and back (its near cell put again: the tint drawn again); let go, the image as before. 3rd lot: a GeoJSON layer
// joined to the buildings — A by its cleabs, B by its RNB id, an unknown cleabs (nothing), coloured by a score (two colours apart) —;
// a hash collision injected (A still itself, the colliding cleabs chosen nowhere); a layer by place (a point on A: A; an area over A
// and B: ambiguous, nothing coloured); the selection over the joins; the joins taken off, the image as before. 4th lot: an area over
// the block draped on the ground (on the ground's points, no longer on the buildings'), then on the roofs (on the buildings' roofs,
// the road and the walls left); at the pont Alexandre-III a line along the Seine on the ground (hidden under the deck) and one along
// its axis on the decks (on the deck alone) — the raster's kind at each point of a 240 × 135 grid (__bh.gis.kindGrid). 5th lot: A
// selected and a layer joined, the page loaded again (both put back from the project), a long goto (Lyon) and « back to the building »
// (A in the view's middle, coloured); the kept selection made older than its cell, loaded again: its card says it stale, its tint
// not drawn.
// Steps: 1 boot · 2 Paris · 3 the two buildings · 4 the selection · 5 a click on the neighbour · 6 away and back · 7 let go · 8 the
// joins · 9 roofs · 10 a two-level crossing · 11 the project kept, a long goto, back · 12 errors.
// Shots in remote-results/gis-buildings/. Each failed check is collected (the test goes on) and said at the end.
// One IGN-heavy e2e at a time across the two Macs (Paris's tiles). Duration: 122 s on kerr-mini (first lot, 5 Dec 2026, run 20261205-212139).
// Done when: the twelve steps said.
afterAll(stopServer);

const OUT = "remote-results/gis-buildings";
const HASH = "scene=game:artemis";
/** the view: over the 2nd arrondissement's blocks (rue Réaumur), 80 m up, looking north-east down at them */
const FROM = { lat: 48.8668, lon: 2.3405, agl: 80 };
const AIM = { lat: 48.8686, lon: 2.3437, agl: 0 };
/** the session's settings (at the start, again after a reload) */
const SETUP = `(() => { Object.assign(__bh.settings, { ship: false, earthPipeline: "raster", dof: false, motionBlur: 0,
  weather: "fair", earthClouds: 0 });
  __bh.game.setDate("2026-07-10T10:00:00Z"); __bh.touch(); return 1; })()`;
const NX = 48,
  NY = 27;

type Cell = { fx: number; fy: number; x: number; y: number; rank: number } | null;
type Row = {
  pick: { x: number; y: number; rank: number; generation: number; source: number };
  read: boolean;
  state: string | null;
  source: string | null;
  cleabs: string | null;
  rnb: string[];
  stale: boolean | null;
  keyed: number[];
  props: number;
  error: string | null;
  at: { lat: number; lon: number } | null;
} | null;

test.skipIf(!E2E)(
  "the GIS viewer's game buildings: one of two adjoining selected, its source's card, it alone tinted, kept through eviction",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const t0 = Date.now();
    const problems: string[] = [];
    const check = (ok: boolean, what: string) => {
      console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`);
      if (!ok) problems.push(what);
      return ok;
    };
    const app = await App.boot({ width: 1440, height: 900, hash: HASH, tiles: true });
    app.steps([
      "1 · démarrage",
      "2 · Paris",
      "3 · deux bâtiments mitoyens",
      "4 · la sélection",
      "5 · un clic sur le voisin",
      "6 · loin puis retour",
      "7 · désélection",
      "8 · jointure",
      "9 · toits",
      "10 · croisement à deux niveaux",
      "11 · projet gardé, long goto, retour",
      "12 · erreurs",
    ]);
    const look = (from: object, aim: object) => app.js<string | null>(`__bh.gis.look(${JSON.stringify(from)}, ${JSON.stringify(aim)})`);
    const ready = `(() => { const r = __bh.renderer, sc = r.earthScenery.stats(), nm = r.nearMeshes?.stats(); __bh.touch();
      return r.earthMaps.tier === "high" && r.earthTiles.pending === 0 && r.earthTiles.orthoPending === 0 && !r.earthSurface.pending
        && (sc.status === "ready" || sc.status === "altitude") && !sc.pending && !!nm && nm.cells > 0 && nm.missing === 0; })()`;
    const groundIn = async (what: string) => {
      const ok = await app.waitProgress(ready, what, { stallMs: 30_000, maxMs: 60_000 }).then(
        () => true,
        (e) => (console.log(`  (not in: ${String(e).slice(0, 300)})`), false),
      );
      check(ok, `${what} in within 60 s`);
      await app.settled(60_000);
    };
    const freezeShot = async (file: string) => {
      await app.settled(30_000);
      await Bun.sleep(1000);
      await app.js("(__bh.freeze(true), true)");
      await Bun.sleep(1500);
      await app.shot(file);
      await app.js("(__bh.freeze(false), true)");
    };
    const building = () => app.js<Row>("(__bh.touch(), __bh.gis.building())");
    const tints = () => app.js<{ kept: number; drawn: number; stale: number; far: number }>("__bh.gis.state().buildingTints");
    const waitTints = async (ok: (t: { kept: number; drawn: number; far: number }) => boolean, what: string, maxS = 40) => {
      let t = await tints();
      for (let k = 0; k < maxS * 2 && !ok(t); k++) {
        if (k % 6 === 5) console.log(`  … ${what}: ${JSON.stringify(t)} (${(k + 1) / 2} s)`);
        await Bun.sleep(500);
        t = await tints();
      }
      return t;
    };
    const waitRead = async (maxS = 20) => {
      let b = await building();
      for (let k = 0; k < maxS * 4 && b && !b.read; k++) {
        await Bun.sleep(250);
        b = await building();
      }
      return b;
    };
    /** the panel's box (fractions of the canvas): the grid's points under it left out of the colour's comparisons */
    const panelBox = async () =>
      app.js<[number, number, number, number] | null>(`(() => {
        const p = document.querySelector('[data-testid="gis-panel"]'); if (!p || p.hidden) return null;
        const c = [...document.querySelectorAll("canvas")].sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0];
        const r = c.getBoundingClientRect(), q = p.getBoundingClientRect();
        return [(q.left - r.left) / r.width, (q.top - r.top) / r.height, (q.right - r.left) / r.width, (q.bottom - r.top) / r.height]; })()`);
    /** the mean change of colour (0…255, a 5 × 5 px patch round each point) between two shots at the given grid points */
    const change = async (a: string, b: string, pts: { fx: number; fy: number }[]) => {
      const A = readPng(new Uint8Array(await Bun.file(a).arrayBuffer())),
        B = readPng(new Uint8Array(await Bun.file(b).arrayBuffer()));
      let s = 0,
        n = 0;
      for (const p of pts) {
        const cx = Math.floor(p.fx * A.width),
          cy = Math.floor(p.fy * A.height);
        for (let dy = -2; dy <= 2; dy++)
          for (let dx = -2; dx <= 2; dx++) {
            const x = Math.min(A.width - 1, Math.max(0, cx + dx)),
              y = Math.min(A.height - 1, Math.max(0, cy + dy));
            const i = (y * A.width + x) * A.channels;
            for (let c = 0; c < 3; c++) s += Math.abs(A.data[i + c]! - B.data[i + c]!);
            n += 3;
          }
      }
      return n ? s / n : 0;
    };
    const same = (c: { x: number; y: number; rank: number } | null | undefined, k: { x: number; y: number; rank: number }) =>
      !!c && c.x === k.x && c.y === k.y && c.rank === k.rank;
    try {
      // ---------------------------------------------------------------- 1
      await app.step("1 · démarrage");
      await app.js(SETUP);
      check((await app.js<string | null>("__bh.gis.open()")) === null, "open() in the free camera without a craft");
      await app.stepDone("prêt", true);

      // ---------------------------------------------------------------- 2
      await app.step("2 · Paris");
      check((await look(FROM, AIM)) === null, "look() over the 2nd arrondissement");
      await groundIn("Paris's ground and near buildings");
      check((await look(FROM, AIM)) === null, "look() again on the ground loaded");
      await Bun.sleep(1500);
      await freezeShot(`${OUT}/00-avant.png`);
      const nm = await app.js<{ cells: number; buildings: number }>("__bh.renderer.nearMeshes.stats()");
      console.log(`  near cells: ${JSON.stringify(nm)}`);
      await app.stepDone(`${nm.cells} cellules proches`, nm.cells > 0);

      // ---------------------------------------------------------------- 3
      await app.step("3 · deux bâtiments mitoyens");
      await app.js("(__bh.freeze(true), true)");
      const grid = await app.js<Cell[]>(`__bh.gis.buildingGrid(${NX}, ${NY})`);
      await app.js("(__bh.freeze(false), true)");
      const panel = await panelBox();
      const free = (c: { fx: number; fy: number }) => !panel || c.fx < panel[0] || c.fx > panel[2] || c.fy < panel[1] || c.fy > panel[3];
      const named = grid.filter((c): c is NonNullable<Cell> => !!c);
      console.log(`  grid ${NX}×${NY}: ${named.length} points on a near cell's building; panel ${JSON.stringify(panel)}`);
      // (A: the building with the most points in the view's middle, off the panel; B: the one most often beside it on the grid)
      const counts = new Map<string, number>();
      const keyOf = (c: NonNullable<Cell>) => `${c.x}/${c.y}/${c.rank}`;
      for (const c of named)
        if (free(c) && c.fx > 0.2 && c.fx < 0.8 && c.fy > 0.2 && c.fy < 0.85) counts.set(keyOf(c), (counts.get(keyOf(c)) ?? 0) + 1);
      const aKey = [...counts].sort((p, q) => q[1] - p[1])[0]?.[0] ?? "";
      const [ax, ay, ar] = aKey.split("/").map(Number) as [number, number, number];
      const A = { x: ax, y: ay, rank: ar };
      const beside = new Map<string, number>();
      for (let j = 0; j < NY; j++)
        for (let i = 0; i < NX; i++) {
          const c = grid[j * NX + i];
          if (!same(c, A)) continue;
          for (const [di, dj] of [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ] as const) {
            const n = grid[(j + dj) * NX + i + di];
            if (i + di < 0 || i + di >= NX || j + dj < 0 || j + dj >= NY || !n || same(n, A)) continue;
            beside.set(keyOf(n), (beside.get(keyOf(n)) ?? 0) + 1);
          }
        }
      const bKey = [...beside].sort((p, q) => q[1] - p[1])[0]?.[0] ?? "";
      const [bx, by, br] = bKey.split("/").map(Number) as [number, number, number];
      const Bk = { x: bx, y: by, rank: br };
      const ptsA = named.filter((c) => same(c, A) && free(c)),
        ptsB = named.filter((c) => same(c, Bk) && free(c)),
        ptsO = grid
          .flatMap((c, k) => (c && (same(c, A) || same(c, Bk)) ? [] : [{ fx: ((k % NX) + 0.5) / NX, fy: (Math.floor(k / NX) + 0.5) / NY }]))
          .filter(free);
      console.log(
        `  A ${aKey}: ${ptsA.length} points · B ${bKey}: ${ptsB.length} points (${beside.get(bKey) ?? 0} sides shared) · others ${ptsO.length}`,
      );
      check(ptsA.length >= 6, `a building in the view's middle (${ptsA.length} points)`);
      check(ptsB.length >= 3 && (beside.get(bKey) ?? 0) >= 1, `an adjoining one beside it (${ptsB.length} points)`);
      await app.stepDone(`A ${ptsA.length} pts, B ${ptsB.length} pts`, ptsA.length >= 6 && ptsB.length >= 3);

      // ---------------------------------------------------------------- 4
      await app.step("4 · la sélection");
      const pickA = await app.js<{ building: { x: number; y: number; rank: number; generation: number; source: number } | null }>(
        `__bh.gis.buildingAt(${ptsA[Math.floor(ptsA.length / 2)]?.fx ?? 0.5}, ${ptsA[Math.floor(ptsA.length / 2)]?.fy ?? 0.5})`,
      );
      check(!!pickA?.building && same(pickA.building, A), `buildingAt names A (${JSON.stringify(pickA?.building)})`);
      const t4 = Date.now();
      await app.js(`__bh.gis.selectBuilding(${JSON.stringify(pickA?.building ?? null)})`);
      const bA = await waitRead();
      console.log(`  A's card (${Date.now() - t4} ms): ${JSON.stringify(bA)}`);
      check(bA?.state === "ok", `its source read, rank and full cleabs agree (${bA?.state}${bA?.error ? `: ${bA.error}` : ""})`);
      check(/^BATIMENT\d+$/.test(bA?.cleabs ?? ""), `its cleabs (${bA?.cleabs})`);
      check((bA?.props ?? 0) >= 5, `its attributes (${bA?.props})`);
      const full = await app.js<Record<string, string>>("__bh.gis.building(true)?.attributes ?? {}");
      await Bun.write(`${OUT}/fiche-A.json`, JSON.stringify({ row: bA, attributes: full }, null, 1));
      console.log(`  RNB ${JSON.stringify(bA?.rnb)} · usage ${full.usage_1} · hauteur ${full.hauteur} · étages ${full.nombre_d_etages}`);
      const tA = await waitTints((t) => t.drawn === 1, "the tint drawn", 10);
      check(tA.kept === 1 && tA.drawn === 1, `its tint kept and drawn (${JSON.stringify(tA)})`);
      await Bun.sleep(1500);
      await freezeShot(`${OUT}/01-selection.png`);
      const dA = await change(`${OUT}/00-avant.png`, `${OUT}/01-selection.png`, ptsA),
        dB = await change(`${OUT}/00-avant.png`, `${OUT}/01-selection.png`, ptsB),
        dO = await change(`${OUT}/00-avant.png`, `${OUT}/01-selection.png`, ptsO);
      console.log(`  colour change: A ${dA.toFixed(1)}, B ${dB.toFixed(1)}, the rest ${dO.toFixed(1)} (0…255)`);
      check(dA > 20, `A tinted (${dA.toFixed(1)})`);
      check(dB < 5, `its neighbour B untouched (${dB.toFixed(1)})`);
      check(dO < 5, `the rest untouched (${dO.toFixed(1)})`);
      const card = await app.js<string>(`document.querySelector('[data-testid="gis-building"]')?.textContent ?? ""`);
      check(!!bA?.cleabs && card.includes(bA.cleabs), `the panel's card shows its cleabs (${card.slice(0, 120)})`);
      await app.stepDone(`A ${dA.toFixed(0)}, B ${dB.toFixed(0)}, reste ${dO.toFixed(0)}`, dA > 20 && dB < 5);

      // ---------------------------------------------------------------- 5
      await app.step("5 · un clic sur le voisin");
      const pB = ptsB.find((c) => c.fx > 0.15 && c.fx < 0.85) ?? ptsB[0];
      let clicked: Row = null;
      if (pB) {
        const pt = await app.js<{ x: number; y: number; top: string }>(`(() => {
          const c = [...document.querySelectorAll("canvas")].sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0];
          const r = c.getBoundingClientRect(), x = r.left + ${pB.fx} * r.width, y = r.top + ${pB.fy} * r.height;
          const e = document.elementFromPoint(x, y); return { x, y, top: e ? e.tagName : "none" }; })()`);
        check(pt.top === "CANVAS", `the canvas under the click (${pt.top})`);
        await app.mouse("move", pt.x, pt.y);
        await app.mouse("down", pt.x, pt.y);
        await Bun.sleep(60);
        await app.mouse("up", pt.x, pt.y);
        for (let k = 0; k < 20; k++) {
          await Bun.sleep(250);
          clicked = await building();
          if (clicked && same(clicked.pick, Bk) && clicked.read) break;
        }
      }
      check(!!clicked && same(clicked.pick, Bk), `the click selected B (${JSON.stringify(clicked?.pick)})`);
      check(clicked?.state === "ok", `B's source read (${clicked?.state})`);
      const tB = await tints();
      check(tB.kept === 1, `one tint kept, A's taken off (${JSON.stringify(tB)})`);
      await Bun.sleep(1500);
      await freezeShot(`${OUT}/02-clic-voisin.png`);
      const cA = await change(`${OUT}/00-avant.png`, `${OUT}/02-clic-voisin.png`, ptsA),
        cB = await change(`${OUT}/00-avant.png`, `${OUT}/02-clic-voisin.png`, ptsB);
      console.log(`  colour change after the click: A ${cA.toFixed(1)}, B ${cB.toFixed(1)}`);
      check(cA < 5 && cB > 20, `B tinted, A back (A ${cA.toFixed(1)}, B ${cB.toFixed(1)})`);
      await app.stepDone(`B ${clicked?.cleabs ?? "?"}`, !!clicked && same(clicked.pick, Bk));

      // ---------------------------------------------------------------- 6
      await app.step("6 · loin puis retour");
      // (2nd lot: A seen from 3 km south-west through a 25° field — past the near meshes' reach, drawn by the far layer —: let go first,
      // the far view shot untinted; its far pixels named back to A (the near/far link); selected again: its far record tinted alone)
      await app.js("__bh.gis.selectBuilding(null)");
      const atA = bA?.at ?? { lat: AIM.lat, lon: AIM.lon };
      const dM = 3000 / Math.SQRT2;
      const FARV = {
        lat: atA.lat - dM / 111_132,
        lon: atA.lon - dM / (111_320 * Math.cos((atA.lat * Math.PI) / 180)),
        agl: 1500,
      };
      // (from 1 500 m up, 3 km away: looking down 27° — at 150 m, run 20261205-214219, the blocks before it hid it at a grazing angle)
      check((await look(FARV, { ...atA, agl: 12 })) === null, "look() at A from 3 km");
      await groundIn("the far view");
      check((await look(FARV, { ...atA, agl: 12 })) === null, "the far view again");
      const tFar0 = await tints();
      check(tFar0.kept === 0, `nothing tinted before (${JSON.stringify(tFar0)})`);
      await freezeShot(`${OUT}/03-loin-sans.png`);
      await app.js("(__bh.freeze(true), true)");
      const FX = 192,
        FY = 108;
      const fgrid = await app.js<((NonNullable<Cell> & { far: boolean }) | null)[]>(`__bh.gis.buildingGrid(${FX}, ${FY})`);
      // (at 3 km A is a few pixels wide — run 20261205-214930: the 10-pixel grid fell on its neighbours 232 and 271 at the centre, never
      // on it —: the view's centre read pixel by pixel, a window of 1/16 × 1/16)
      const W = 1 / 32,
        WX = Math.round(W * 2 * 1920),
        WY = Math.round(W * 2 * 1080);
      const wgrid = await app.js<((NonNullable<Cell> & { far: boolean }) | null)[]>(
        `__bh.gis.buildingGrid(${WX}, ${WY}, [${0.5 - W}, ${0.5 - W}, ${0.5 + W}, ${0.5 + W}])`,
      );
      await app.js("(__bh.freeze(false), true)");
      const farNamed = fgrid.filter((c): c is NonNullable<Cell> & { far: boolean } => !!c && c.far && free(c));
      const ptsAfar = wgrid.filter((c): c is NonNullable<Cell> & { far: boolean } => !!c && c.far && same(c, A)),
        ptsOfar = farNamed.filter((c) => !same(c, A));
      console.log(`  far grid ${FX}×${FY}: ${farNamed.length} points on far buildings; centre ${WX}×${WY} pixels: ${ptsAfar.length} on A`);
      if (ptsAfar.length < 2) {
        // (diagnosis, A not found — runs 20261205-214442…215812 found it 0 times, 215953 144 —: A's cell among the named ones? its ranks there; what the screen's centre names)
        const inA = farNamed.filter((c) => c.x === A.x && c.y === A.y);
        const cells = new Set(farNamed.map((c) => `${c.x}/${c.y}`));
        const near = fgrid.filter((c) => !!c && !c.far).length;
        // (what the window's pixels are where no building is named: their kind, object, generation — a scene's own building?)
        const kinds: Record<string, number> = {};
        for (let j = 0; j < 9; j++)
          for (let i = 0; i < 9; i++) {
            const s = await app.js<{ kind: string; object: number; generation: number; id: number } | null>(
              `__bh.renderer.surfaceAt(${0.5 - W + ((i + 0.5) / 9) * 2 * W}, ${0.5 - W + ((j + 0.5) / 9) * 2 * W})`,
            );
            const k = `${s?.kind}:${s ? (s.id >>> 20 >= 0xffe ? "far" : s.object > 0 ? "leaf" : "0") : "-"}`;
            kinds[k] = (kinds[k] ?? 0) + 1;
          }
        const st = await app.js(
          "JSON.stringify((({meshLeft,cutBuildings,keptReachM,buildings,bdtopoBuildings,quick}) => ({meshLeft,cutBuildings,keptReachM,buildings,bdtopoBuildings,quick}))(__bh.renderer?.earthScenery?.stats?.() ?? {}))",
        );
        console.log(`  far diag kinds at the centre: ${JSON.stringify(kinds)}; scene ${String(st).slice(0, 400)}`);
        const mid = fgrid.slice(Math.floor(FY / 2) * FX + FX / 2 - 3, Math.floor(FY / 2) * FX + FX / 2 + 3);
        console.log(
          `  far diag: ${cells.size} cells named, A's cell ${A.x}/${A.y} ${inA.length} points (ranks ${[...new Set(inA.map((c) => c.rank))].slice(0, 12).join(",")}), A rank ${A.rank}; near-named ${near}; centre ${JSON.stringify(mid.map((c) => (c ? `${c.x}/${c.y}#${c.rank}${c.far ? "f" : "n"}` : null)))}`,
        );
      }
      check(ptsAfar.length >= 2, `A seen in the far layer, named back to its cell and rank (${ptsAfar.length} points)`);
      let farPick: { building: { x: number; y: number; rank: number; leafAt: number } | null } | null = null;
      if (ptsAfar[0]) farPick = await app.js(`__bh.gis.buildingAt(${ptsAfar[0].fx}, ${ptsAfar[0].fy})`);
      check(
        !!farPick?.building && same(farPick.building, A) && farPick.building.leafAt === -1,
        `buildingAt on its far pixel names A, from the far layer (${JSON.stringify(farPick?.building)})`,
      );
      await app.js(`__bh.gis.selectBuilding(${JSON.stringify(pickA?.building ?? null)})`);
      const bFar = await waitRead();
      check(bFar?.state === "ok" && bFar.cleabs === bA?.cleabs, `its card as near (${bFar?.state}, ${bFar?.cleabs})`);
      const tAway = await waitTints((t) => t.far === 1, "its far record tinted", 20);
      check(
        tAway.kept === 1 && tAway.drawn === 0 && tAway.far === 1,
        `away: its near cell evicted (not drawn near), its far record tinted (${JSON.stringify(tAway)})`,
      );
      await Bun.sleep(1500);
      await freezeShot(`${OUT}/03-loin.png`);
      const fA = await change(`${OUT}/03-loin-sans.png`, `${OUT}/03-loin.png`, ptsAfar),
        fO = await change(`${OUT}/03-loin-sans.png`, `${OUT}/03-loin.png`, ptsOfar);
      console.log(`  far colour change: A ${fA.toFixed(1)}, the other far buildings ${fO.toFixed(1)}`);
      check(fA > 20 && fO < 5, `far: A alone tinted (A ${fA.toFixed(1)}, others ${fO.toFixed(1)})`);
      check((await look(FROM, AIM)) === null, "look() back");
      await groundIn("the near buildings again");
      const tBack = await waitTints((t) => t.drawn === 1, "its cell put again", 40);
      check(tBack.drawn === 1, `back: the tint drawn again (${JSON.stringify(tBack)})`);
      check((await look(FROM, AIM)) === null, "the same view");
      await Bun.sleep(1500);
      await freezeShot(`${OUT}/04-retour.png`);
      const rA = await change(`${OUT}/01-selection.png`, `${OUT}/04-retour.png`, ptsA),
        rA0 = await change(`${OUT}/00-avant.png`, `${OUT}/04-retour.png`, ptsA),
        rB = await change(`${OUT}/00-avant.png`, `${OUT}/04-retour.png`, ptsB);
      console.log(
        `  back: A against its first selection ${rA.toFixed(1)}, against before ${rA0.toFixed(1)}; B against before ${rB.toFixed(1)}`,
      );
      check(rA0 > 20 && rA < 8 && rB < 5, `A tinted as before, B untouched (A ${rA.toFixed(1)} / ${rA0.toFixed(1)}, B ${rB.toFixed(1)})`);
      await app.stepDone(`A ${rA.toFixed(0)} de la 1re sélection`, rA0 > 20 && rA < 8);

      // ---------------------------------------------------------------- 7
      await app.step("7 · désélection");
      await app.js("__bh.gis.selectBuilding(null)");
      const tOff = await tints();
      check(tOff.kept === 0, `no tint kept (${JSON.stringify(tOff)})`);
      await Bun.sleep(1500);
      await freezeShot(`${OUT}/05-sans.png`);
      const oA = await change(`${OUT}/00-avant.png`, `${OUT}/05-sans.png`, ptsA);
      check(oA < 5, `A as before (${oA.toFixed(1)})`);
      await app.stepDone(`A ${oA.toFixed(1)}`, oA < 5);

      // ---------------------------------------------------------------- 8
      await app.step("8 · jointure");
      // (3rd lot: a GeoJSON layer naming A by its cleabs, B by its RNB id (else its cleabs) and an unknown cleabs, coloured by a score;
      // a hash collision injected; a layer by place — a point on A, an area over A and B: ambiguous —; the selection over the join)
      type Hit = { feature: string; by: string; state: string; pick: { x: number; y: number; rank: number } | null; keyed: number };
      type Joined = { counts: Record<string, number>; hits: Hit[]; legend: { kind: string }; ms: number } | null;
      const aAt = bA?.at ?? { lat: AIM.lat, lon: AIM.lon },
        bAt = clicked?.at ?? aAt;
      const FAKE = "BATIMENT0000000000000001";
      const pt = (p: { lat: number; lon: number }) => ({ type: "Point", coordinates: [p.lon, p.lat] });
      const ids = {
        type: "FeatureCollection",
        features: [
          { type: "Feature", properties: { name: "A", cleabs: bA?.cleabs ?? "", score: "10" }, geometry: pt(aAt) },
          {
            type: "Feature",
            properties: clicked?.rnb?.[0]
              ? { name: "B", rnb: clicked.rnb[0], score: "90" }
              : { name: "B", cleabs: clicked?.cleabs ?? "", score: "90" },
            geometry: pt(bAt),
          },
          { type: "Feature", properties: { name: "inconnu", cleabs: FAKE, score: "50" }, geometry: pt(aAt) },
        ],
      };
      const addLayer = async (name: string, doc: object) => {
        const s = await app.js<{ id: string; state: string }>(
          `__bh.gis.addFile(${JSON.stringify(name)}, ${JSON.stringify(JSON.stringify(doc))})`,
        );
        const ls = await app.js<{ id: string; features: number | null }[]>(`__bh.gis.layers(${JSON.stringify(s.id)})`);
        const id = ls.find((l) => (l.features ?? 0) > 0)?.id ?? "";
        // (hidden: a join reads its features shown or not — the layer's own outlines draped over the roofs would change their colour,
        // run 20261205-222138: the area's outline over B)
        for (const l of ls) await app.js(`__bh.gis.show(${JSON.stringify(l.id)}, false)`);
        return id;
      };
      const L1 = await addLayer("g5-ids.geojson", ids);
      check(!!L1, `the identities' layer added (${L1})`);
      const j1 = await app.js<Joined>(`__bh.gis.joinBuildings(${JSON.stringify(L1)}, { field: "score" })`);
      console.log(
        `  join by ids (${j1?.ms} ms): ${JSON.stringify(j1?.counts)} · ${JSON.stringify(j1?.hits.map((h) => [h.by, h.state, h.pick?.rank ?? null, h.keyed]))}`,
      );
      const [hA, hB, hF] = j1?.hits ?? [];
      check(
        hA?.by === "cleabs" && hA.state === "ok" && same(hA.pick, A),
        `A joined by its cleabs (${hA?.state}, ${JSON.stringify(hA?.pick)})`,
      );
      check(hB?.state === "ok" && same(hB.pick, Bk), `B joined by its ${hB?.by} (${hB?.state}, ${JSON.stringify(hB?.pick)})`);
      check(hF?.state === "missing" && !hF.pick, `an unknown cleabs colours nothing (${hF?.state})`);
      check(j1?.legend.kind === "ramp", `coloured by the score: a ramp (${j1?.legend.kind})`);
      await waitTints((t) => t.kept === 2 && t.drawn === 2, "the two joined drawn", 10);
      await Bun.sleep(1500);
      await freezeShot(`${OUT}/06-jointure.png`);
      const jA = await change(`${OUT}/00-avant.png`, `${OUT}/06-jointure.png`, ptsA),
        jB = await change(`${OUT}/00-avant.png`, `${OUT}/06-jointure.png`, ptsB),
        jO = await change(`${OUT}/00-avant.png`, `${OUT}/06-jointure.png`, ptsO);
      /** the mean colour at points of a shot */
      const meanAt = async (file: string, pts: { fx: number; fy: number }[]) => {
        const I = readPng(new Uint8Array(await Bun.file(file).arrayBuffer()));
        const s = [0, 0, 0];
        for (const p of pts) {
          const i = (Math.floor(p.fy * I.height) * I.width + Math.floor(p.fx * I.width)) * I.channels;
          for (let c = 0; c < 3; c++) s[c]! += I.data[i + c]!;
        }
        return s.map((v) => v / Math.max(1, pts.length));
      };
      const mA = await meanAt(`${OUT}/06-jointure.png`, ptsA),
        mB = await meanAt(`${OUT}/06-jointure.png`, ptsB);
      const dAB = Math.hypot(mA[0]! - mB[0]!, mA[1]! - mB[1]!, mA[2]! - mB[2]!);
      console.log(
        `  joined: A ${jA.toFixed(1)}, B ${jB.toFixed(1)}, others ${jO.toFixed(1)}; A ${mA.map(Math.round)} vs B ${mB.map(Math.round)} (${dAB.toFixed(0)})`,
      );
      check(
        jA > 20 && jB > 20 && jO < 5,
        `A and B coloured, the rest not (A ${jA.toFixed(1)}, B ${jB.toFixed(1)}, others ${jO.toFixed(1)})`,
      );
      check(dAB > 30, `their scores' colours apart (${dAB.toFixed(0)})`);
      // (the panel: a joined feature's card says its building)
      const featA = hA?.feature ?? "";
      await app.js(`__bh.gis.select(${JSON.stringify(featA)})`);
      await Bun.sleep(300);
      const cardJ = await app.js<string>(`document.querySelector('[data-testid="gis-card-join"]')?.textContent ?? ""`);
      check(!!bA?.cleabs && cardJ.includes(bA.cleabs), `the feature's card names its building (${cardJ.slice(0, 80)})`);
      await app.js("__bh.gis.select(null)");
      // (a hash collision injected: the unknown cleabs given A's key — still found nowhere, A still itself)
      await app.js(`__bh.gis.injectKeyCollision(${JSON.stringify(FAKE)}, ${JSON.stringify(bA?.cleabs ?? "")})`);
      const j2 = await app.js<Joined>(`__bh.gis.joinBuildings(${JSON.stringify(L1)}, { field: "score" })`);
      await app.js("__bh.gis.injectKeyCollision(null)");
      const [kA, , kF] = j2?.hits ?? [];
      console.log(`  collision injected: ${JSON.stringify(j2?.hits.map((h) => [h.state, h.pick?.rank ?? null, h.keyed]))}`);
      check(kA?.state === "ok" && same(kA.pick, A), `A still joined (${kA?.state})`);
      check(
        kF?.state === "missing" && kF.keyed >= 1 && !kF.pick,
        `the colliding cleabs: its key met (${kF?.keyed}), not chosen (${kF?.state})`,
      );
      // (a layer by place: a point on A, an area over A and B — ambiguous, colours nothing)
      const pad = 0.00006;
      const box = {
        w: Math.min(aAt.lon, bAt.lon) - pad,
        e: Math.max(aAt.lon, bAt.lon) + pad,
        s: Math.min(aAt.lat, bAt.lat) - pad,
        n: Math.max(aAt.lat, bAt.lat) + pad,
      };
      const places = {
        type: "FeatureCollection",
        features: [
          { type: "Feature", properties: { name: "sur A" }, geometry: pt(aAt) },
          {
            type: "Feature",
            properties: { name: "sur A et B" },
            geometry: {
              type: "Polygon",
              coordinates: [
                [
                  [box.w, box.s],
                  [box.e, box.s],
                  [box.e, box.n],
                  [box.w, box.n],
                  [box.w, box.s],
                ],
              ],
            },
          },
        ],
      };
      const L2 = await addLayer("g5-places.geojson", places);
      const j3 = await app.js<Joined>(`__bh.gis.joinBuildings(${JSON.stringify(L2)})`);
      const [sA, sAB] = j3?.hits ?? [];
      console.log(`  join by place: ${JSON.stringify(j3?.hits.map((h) => [h.by, h.state, h.pick?.rank ?? null]))}`);
      check(
        sA?.by === "space" && sA.state === "ok" && same(sA.pick, A),
        `a point on A: A by its place (${sA?.state}, ${JSON.stringify(sA?.pick)})`,
      );
      check(sAB?.state === "ambiguous" && !sAB.pick, `an area over A and B: ambiguous, nothing chosen (${sAB?.state})`);
      await Bun.sleep(1500);
      await freezeShot(`${OUT}/07-position.png`);
      const pA = await change(`${OUT}/06-jointure.png`, `${OUT}/07-position.png`, ptsA),
        pB2 = await change(`${OUT}/06-jointure.png`, `${OUT}/07-position.png`, ptsB);
      console.log(`  the place's layer over the ids': A ${pA.toFixed(1)}, B ${pB2.toFixed(1)}`);
      check(
        pA > 20 && pB2 < 5,
        `A takes the later join's colour, B (ambiguous there) keeps its own (A ${pA.toFixed(1)}, B ${pB2.toFixed(1)})`,
      );
      // (the selection over the joins, then let go: the join's colour back)
      await app.js(`__bh.gis.selectBuilding(${JSON.stringify(hB?.pick ?? null)})`);
      await waitRead();
      await app.js("__bh.gis.selectBuilding(null)");
      await Bun.sleep(1500);
      await freezeShot(`${OUT}/08-apres-selection.png`);
      const sB = await change(`${OUT}/07-position.png`, `${OUT}/08-apres-selection.png`, ptsB);
      check(sB < 5, `B selected then let go: its join's colour back (${sB.toFixed(1)})`);
      // (the joins taken off: the image as before)
      await app.js(`(__bh.gis.clearJoin(${JSON.stringify(L1)}), __bh.gis.clearJoin(${JSON.stringify(L2)}), true)`);
      const tJ = await tints();
      check(tJ.kept === 0, `no tint kept once taken off (${JSON.stringify(tJ)})`);
      await Bun.sleep(1500);
      await freezeShot(`${OUT}/09-retires.png`);
      const xA = await change(`${OUT}/00-avant.png`, `${OUT}/09-retires.png`, ptsA),
        xB = await change(`${OUT}/00-avant.png`, `${OUT}/09-retires.png`, ptsB);
      check(xA < 5 && xB < 5, `taken off: A and B as before (${xA.toFixed(1)}, ${xB.toFixed(1)})`);
      await app.stepDone(`A ${jA.toFixed(0)}, B ${jB.toFixed(0)}, écart ${dAB.toFixed(0)}`, jA > 20 && jB > 20 && xA < 5);

      // ---------------------------------------------------------------- 9
      await app.step("9 · toits");
      // (4th lot: an area over A, B and the streets about them — drawn on the ground, then on the roofs: the ground's layer no longer
      // on the buildings, the roofs' on their roofs alone — the road and the walls untouched)
      const KX = 240,
        KY = 135;
      /** the grid's points changed between two shots (a pixel's mean change over 25 — and, given `hue`, its new colour the layer's: a
       *  label of the traffic come between the shots not counted, run 20261205-224152), counted by the raster's kind there */
      const changedBy = async (
        a: string,
        b: string,
        kinds: string[],
        keep: (k: number) => boolean = () => true,
        hue?: (r: number, g: number, b: number) => boolean,
      ) => {
        const I = readPng(new Uint8Array(await Bun.file(a).arrayBuffer())),
          J = readPng(new Uint8Array(await Bun.file(b).arrayBuffer()));
        const by: Record<string, number> = {};
        const pts: number[] = [];
        for (let k = 0; k < KX * KY; k++) {
          const fx = ((k % KX) + 0.5) / KX,
            fy = (Math.floor(k / KX) + 0.5) / KY;
          if (!keep(k) || !free({ fx, fy })) continue;
          const i = (Math.floor(fy * I.height) * I.width + Math.floor(fx * I.width)) * I.channels;
          let s = 0;
          for (let c = 0; c < 3; c++) s += Math.abs(I.data[i + c]! - J.data[i + c]!);
          if (s / 3 <= 25 || (hue && !hue(J.data[i]!, J.data[i + 1]!, J.data[i + 2]!))) continue;
          by[kinds[k] ?? "?"] = (by[kinds[k] ?? "?"] ?? 0) + 1;
          pts.push(k);
        }
        return { by, pts };
      };
      const kindCounts = (kinds: string[]) => kinds.reduce<Record<string, number>>((m, k) => ((m[k] = (m[k] ?? 0) + 1), m), {});
      const addShown = async (name: string, doc: object) => {
        const s = await app.js<{ id: string }>(`__bh.gis.addFile(${JSON.stringify(name)}, ${JSON.stringify(JSON.stringify(doc))})`);
        const ls = await app.js<{ id: string; parent: string | null }[]>(`__bh.gis.layers(${JSON.stringify(s.id)})`);
        return { source: s.id, top: ls.find((l) => l.parent === null)?.id ?? "" };
      };
      const drapeIn = async (target: string, what: string) => {
        // (the target's pictures made and uploaded: the drape's state says it, then the frames)
        for (let k = 0; k < 40; k++) {
          const d = await app.js<{ targets?: string[]; uploads?: number } | null>("(__bh.touch(), __bh.gis.state().drape)");
          if (d?.targets?.includes(target)) break;
          if (k % 8 === 7) console.log(`  … ${what}: ${JSON.stringify(d)} (${(k + 1) / 4} s)`);
          await Bun.sleep(250);
        }
        await Bun.sleep(1500);
      };
      await freezeShot(`${OUT}/10-toits-avant.png`);
      await app.js("(__bh.freeze(true), true)");
      const kRoof = await app.js<string[]>(`__bh.gis.kindGrid(${KX}, ${KY})`);
      await app.js("(__bh.freeze(false), true)");
      console.log(`  kinds: ${JSON.stringify(kindCounts(kRoof))}`);
      const padR = 0.0011;
      const area = {
        type: "FeatureCollection",
        features: [
          {
            type: "Feature",
            properties: { name: "îlot", fill: "#ff00ff", "fill-opacity": 0.85, stroke: "#ff00ff", "stroke-width": 1 },
            geometry: {
              type: "Polygon",
              coordinates: [
                [
                  [box.w - padR, box.s - padR],
                  [box.e + padR, box.s - padR],
                  [box.e + padR, box.n + padR],
                  [box.w - padR, box.n + padR],
                  [box.w - padR, box.s - padR],
                ],
              ],
            },
          },
        ],
      };
      const LA = await addShown("g5-ilot.geojson", area);
      check(!!LA.top, `the area's layer added (${LA.top})`);
      await drapeIn("ground", "the ground's pictures");
      await freezeShot(`${OUT}/11-ilot-sol.png`);
      const onGround = await changedBy(`${OUT}/10-toits-avant.png`, `${OUT}/11-ilot-sol.png`, kRoof);
      const tgt = await app.js<string | null>(`__bh.gis.drapeTarget(${JSON.stringify(LA.top)}, "roofs")`);
      check(tgt === "roofs", `the layer draped on the roofs (${tgt})`);
      await drapeIn("roofs", "the roofs' pictures");
      await freezeShot(`${OUT}/12-ilot-toits.png`);
      const onRoofs = await changedBy(`${OUT}/10-toits-avant.png`, `${OUT}/12-ilot-toits.png`, kRoof);
      // (the buildings' points within the screen's box of what either layer changed: those the roofs' layer left — their walls)
      let x0 = 1,
        y0 = 1,
        x1 = 0,
        y1 = 0;
      for (const k of [...onGround.pts, ...onRoofs.pts]) {
        const fx = (k % KX) / KX,
          fy = Math.floor(k / KX) / KY;
        x0 = Math.min(x0, fx);
        x1 = Math.max(x1, fx);
        y0 = Math.min(y0, fy);
        y1 = Math.max(y1, fy);
      }
      const roofSet = new Set(onRoofs.pts);
      let bIn = 0,
        bLeft = 0;
      for (let k = 0; k < KX * KY; k++) {
        const fx = (k % KX) / KX,
          fy = Math.floor(k / KX) / KY;
        if (kRoof[k] !== "building" || fx < x0 || fx > x1 || fy < y0 || fy > y1 || !free({ fx: fx + 0.5 / KX, fy: fy + 0.5 / KY }))
          continue;
        bIn++;
        if (!roofSet.has(k)) bLeft++;
      }
      const gG = onGround.by.ground ?? 0,
        gB = onGround.by.building ?? 0,
        roofB = onRoofs.by.building ?? 0,
        rG = onRoofs.by.ground ?? 0;
      console.log(
        `  on the ground: ${JSON.stringify(onGround.by)} · on the roofs: ${JSON.stringify(onRoofs.by)} · buildings in the box ${bIn}, left by the roofs' ${bLeft}`,
      );
      check(gG >= 200, `the ground's layer on the ground (${gG} points)`);
      check(gB <= Math.max(5, 0.03 * gG), `the ground's layer no longer on the buildings (${gB} points against ${gG})`);
      check(roofB >= 100, `the roofs' layer on the buildings (${roofB} points)`);
      check(rG <= Math.max(5, 0.03 * roofB), `the roofs' layer leaves the road (${rG} ground points against ${roofB})`);
      check(bLeft >= 0.05 * bIn, `the roofs' layer leaves the walls (${bLeft} building points left of ${bIn})`);
      await app.js(`__bh.gis.remove(${JSON.stringify(LA.source)})`);
      await app.stepDone(`sol ${gG}/${gB} bât. · toits ${roofB}/${rG} sol, murs ${bLeft}`, gB <= Math.max(5, 0.03 * gG) && roofB >= 100);

      // ---------------------------------------------------------------- 10
      await app.step("10 · croisement à deux niveaux");
      // (the pont Alexandre-III over the Seine, seen from the west: a line along the river passing under it — the ground's —, a line
      // along its axis — the decks' —: the first hidden under the deck, the second on the deck alone)
      const BFROM = { lat: 48.8634, lon: 2.3092, agl: 110 },
        BAIM = { lat: 48.8638, lon: 2.3134, agl: 0 };
      check((await look(BFROM, BAIM)) === null, "look() at the pont Alexandre-III");
      await groundIn("the bridge's ground and scenery");
      check((await look(BFROM, BAIM)) === null, "look() again on the ground loaded");
      await Bun.sleep(1500);
      await freezeShot(`${OUT}/13-pont-avant.png`);
      await app.js("(__bh.freeze(true), true)");
      const kBr = await app.js<string[]>(`__bh.gis.kindGrid(${KX}, ${KY})`);
      await app.js("(__bh.freeze(false), true)");
      const kc = kindCounts(kBr);
      console.log(`  kinds: ${JSON.stringify(kc)}`);
      const deckKinds = new Set(["bridgeMesh", "bridge"]);
      const deckPts = (kc.bridgeMesh ?? 0) + (kc.bridge ?? 0);
      check(deckPts >= 100, `the bridge in the view (${deckPts} points)`);
      const line = (name: string, colour: string, c: [number, number][]) => ({
        type: "FeatureCollection",
        features: [
          {
            type: "Feature",
            properties: { name, stroke: colour, "stroke-width": 10 },
            geometry: { type: "LineString", coordinates: c },
          },
        ],
      });
      const LG = await addShown(
        "g5-seine.geojson",
        line("la Seine", "#00ffff", [
          [2.3085, 48.8637],
          [2.3185, 48.864],
        ]),
      );
      await drapeIn("ground", "the river's line");
      await freezeShot(`${OUT}/14-pont-sol.png`);
      const cyan = (r: number, g: number, b: number) => g > 150 && b > 150 && r < g - 40;
      const yellow = (r: number, g: number, b: number) => r > 150 && g > 150 && b < Math.min(r, g) - 60;
      // (a point counted where its four neighbours on the grid are of its kind: at an edge the raster's target, at its own resolution,
      // and the shot may be a texel apart)
      const inner = (k: number) => {
        const i = k % KX,
          j = Math.floor(k / KX);
        if (i < 1 || j < 1 || i >= KX - 1 || j >= KY - 1) return false;
        return [k - 1, k + 1, k - KX, k + KX].every((n) => kBr[n] === kBr[k]);
      };
      const under = await changedBy(`${OUT}/13-pont-avant.png`, `${OUT}/14-pont-sol.png`, kBr, inner, cyan);
      await app.js(`__bh.gis.show(${JSON.stringify(LG.top)}, false)`);
      const LD = await addShown(
        "g5-axe.geojson",
        line("l'axe du pont", "#ffff00", [
          [2.31365, 48.8615],
          [2.31345, 48.866],
        ]),
      );
      check(
        (await app.js<string | null>(`__bh.gis.drapeTarget(${JSON.stringify(LD.top)}, "decks")`)) === "decks",
        "the axis draped on the decks",
      );
      await drapeIn("decks", "the decks' pictures");
      await freezeShot(`${OUT}/15-pont-tablier.png`);
      const over = await changedBy(`${OUT}/13-pont-avant.png`, `${OUT}/15-pont-tablier.png`, kBr, inner, yellow);
      await app.js(`__bh.gis.show(${JSON.stringify(LG.top)}, true)`);
      await drapeIn("ground", "both lines");
      await freezeShot(`${OUT}/16-pont-deux.png`);
      const deckOf = (by: Record<string, number>) => [...deckKinds].reduce((n, k) => n + (by[k] ?? 0), 0);
      const uG = under.by.ground ?? 0,
        uD = deckOf(under.by),
        oD = deckOf(over.by),
        oG = over.by.ground ?? 0;
      console.log(`  the river's line: ${JSON.stringify(under.by)} · the axis: ${JSON.stringify(over.by)}`);
      check(uG >= 40, `the river's line on the ground (${uG} points)`);
      check(uD <= Math.max(3, 0.03 * uG), `the river's line under the deck: not on it (${uD} deck points against ${uG})`);
      check(oD >= 30, `the axis on the deck (${oD} points)`);
      check(oG <= Math.max(3, 0.03 * oD), `the axis not on the ground beyond the deck (${oG} ground points against ${oD})`);
      // (the project kept: a reload of the project's layers keeps the targets — the service's test; here the state says it)
      const ls = await app.js<{ id: string; drape: string }[]>(`__bh.gis.layers(${JSON.stringify(LD.source)})`);
      check(
        ls.every((l) => l.drape === "decks"),
        `the axis's layers all on the decks (${ls.map((l) => l.drape).join(",")})`,
      );
      await app.js(`(__bh.gis.remove(${JSON.stringify(LG.source)}), __bh.gis.remove(${JSON.stringify(LD.source)}), true)`);
      await app.stepDone(`Seine ${uG} sol/${uD} tablier · axe ${oD} tablier/${oG} sol`, uD <= Math.max(3, 0.03 * uG) && oD >= 30);

      // ---------------------------------------------------------------- 11
      await app.step("11 · projet gardé, long goto, retour");
      // (5th lot: A selected and the ids' layer joined, the page loaded again — both put back from the project —; the camera taken to
      // Lyon, 390 km off, then « back to the building »: A in the view's middle, coloured; the kept selection made older than its cell
      // and the page loaded again — its card says it stale, its tint not drawn on a cell of another generation)
      const errs0 = app.cdp.errors.length;
      await app.js(`__bh.gis.selectBuilding(${JSON.stringify(pickA?.building ?? null)})`);
      await waitRead();
      const jK = await app.js<Joined>(`__bh.gis.joinBuildings(${JSON.stringify(L1)}, { field: "score" })`);
      check(jK?.counts.ok === 2, `the ids' layer joined again (${JSON.stringify(jK?.counts)})`);
      type Kept = {
        selected: { x: number; y: number; rank: number; generation: number; at: { lat: number; lon: number } | null } | null;
        joins: { layerId: string }[];
        restored: { selected: boolean; joins: number; failed: number };
      } | null;
      const kept0 = await app.js<Kept>("__bh.gis.state().kept");
      console.log(`  kept: ${JSON.stringify(kept0)}`);
      check(!!kept0?.selected && same(kept0.selected, A) && !!kept0.selected.at, "the selection kept with the project, with its place");
      check(!!kept0?.joins.some((j) => j.layerId === L1), "the join kept with the project");
      const reload = async (what: string) => {
        await app.js("__bh.gis.flush()");
        await app.load(HASH);
        await app.js(SETUP);
        await app.js("__bh.gis.open()");
        const ok = await app.waitOptional(
          `(() => { const k = __bh.gis.state().kept; return !!k && k.restored.selected && k.restored.joins >= 1; })()`,
          30_000,
        );
        check(!!ok, `${what}: the selection and the join put back within 30 s`);
        return app.js<Kept>("__bh.gis.state().kept");
      };
      const kept1 = await reload("reload");
      const b1 = await waitRead();
      const jr = await app.js<{ counts: Record<string, number> }[]>(`__bh.gis.joins(${JSON.stringify(L1)})`);
      console.log(
        `  after the reload: ${JSON.stringify(kept1?.restored)} · building ${b1?.state} ${b1?.cleabs} · join ${JSON.stringify(jr[0]?.counts)}`,
      );
      check(!!b1 && same(b1.pick, A) && b1.state === "ok" && b1.cleabs === bA?.cleabs, `A selected again, its card ok (${b1?.state})`);
      check(jr[0]?.counts.ok === 2, `the join put back: A and B again (${JSON.stringify(jr[0]?.counts)})`);
      // (a long goto: Lyon, then back)
      const tL = Date.now();
      check((await look({ lat: 45.7578, lon: 4.832, agl: 400 }, { lat: 45.764, lon: 4.8357, agl: 0 })) === null, "look() at Lyon");
      // (Lyon's ground not waited for whole — its tiles may not be on the disk yet —: the near scene there, A's cell evicted)
      await app.waitOptional(
        `(() => { const nm = __bh.renderer.nearMeshes?.stats(); __bh.touch(); return !!nm && nm.cells > 0; })()`,
        30_000,
      );
      await Bun.sleep(2000);
      const tLy = await tints();
      console.log(`  at Lyon (${((Date.now() - tL) / 1000).toFixed(0)} s): tints ${JSON.stringify(tLy)}`);
      check(tLy.kept >= 1 && tLy.drawn === 0, `at Lyon: the tints kept, none drawn (${JSON.stringify(tLy)})`);
      const t0Back = Date.now();
      const why = await app.js<string | null>("__bh.gis.buildingBack()");
      check(why === null, `« back to the building » (${why})`);
      await groundIn("A's ground again");
      const tBk = await waitTints((t) => t.drawn >= 1, "the tints drawn again", 30);
      await Bun.sleep(1500);
      await freezeShot(`${OUT}/17-retour-lyon.png`);
      await app.js("(__bh.freeze(true), true)");
      const gBack = await app.js<Cell[]>(`__bh.gis.buildingGrid(32, 18, [0.35, 0.3, 0.65, 0.7])`);
      await app.js("(__bh.freeze(false), true)");
      const backA = gBack.filter((c): c is NonNullable<Cell> => !!c && same(c, A));
      console.log(
        `  back (${((Date.now() - t0Back) / 1000).toFixed(0)} s): tints ${JSON.stringify(tBk)} · A ${backA.length} of ${gBack.length} middle points`,
      );
      check(backA.length >= 20, `back at A: A in the view's middle (${backA.length} points)`);
      // (its colours: the selection's and the join's taken off — the change at its points)
      await app.js(`(__bh.gis.clearJoin(${JSON.stringify(L1)}), __bh.gis.selectBuilding(null), true)`);
      await Bun.sleep(1500);
      await freezeShot(`${OUT}/18-retour-sans.png`);
      const cBack = await change(`${OUT}/17-retour-lyon.png`, `${OUT}/18-retour-sans.png`, backA);
      check(cBack > 20, `back at A: it was coloured (${cBack.toFixed(1)} against its own colours)`);
      // (the data become stale: the kept selection older than its cell, put back after a reload)
      await app.js(`__bh.gis.selectBuilding(${JSON.stringify(pickA?.building ?? null)})`);
      await waitRead();
      await app.js(`__bh.gis.joinBuildings(${JSON.stringify(L1)}, { field: "score" })`);
      check(await app.js<boolean>("__bh.gis.agedKept()"), "the kept selection made older than its cell");
      await reload("reload with the kept selection stale");
      const b2 = await waitRead();
      // (the page starts elsewhere: back to the building — from its kept place —, its cell drawn there)
      const why2 = await app.js<string | null>("__bh.gis.buildingBack()");
      check(why2 === null, `back to the stale building (${why2})`);
      await groundIn("A's ground after the reload");
      const tSt = await tints();
      const cardText = await app.js<string>(`document.querySelector('[data-testid="gis-building"]')?.textContent ?? ""`);
      console.log(`  stale: ${b2?.state}, stale ${b2?.stale}, tints ${JSON.stringify(tSt)} · card « ${cardText.slice(0, 120)} »`);
      check(b2?.stale === true, `the stale selection's card says it (${b2?.stale})`);
      check(/plus ancien|older than/.test(cardText), "the card tells the player");
      check(tSt.stale >= 1, `its tint not drawn on a cell of another generation (${JSON.stringify(tSt)})`);
      await app.js(`(__bh.gis.selectBuilding(null), __bh.gis.clearJoin(${JSON.stringify(L1)}), true)`);
      const errs1 = app.cdp.errors.slice(errs0);
      await app.stepDone(
        `rechargé ${b1?.state}, retour ${backA.length} pts, couleur ${cBack.toFixed(0)}, périmé ${b2?.stale}`,
        backA.length >= 20 && b2?.stale === true && !errs1.length,
      );

      // ---------------------------------------------------------------- 12
      await app.step("12 · erreurs");
      check(app.cdp.errors.length === 0, `no page error (${JSON.stringify(app.cdp.errors).slice(0, 300)})`);
      await app.stepDone(`${problems.length} problème(s)`, !problems.length);
    } finally {
      console.log(`  ${((Date.now() - t0) / 1000).toFixed(0)} s`);
      app.close();
    }
    if (problems.length) console.log(`  ${problems.length} check(s) failed:\n    - ${problems.join("\n    - ")}`);
    expect(problems).toEqual([]);
  },
  600_000,
);
