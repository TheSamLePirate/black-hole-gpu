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
// and B: ambiguous, nothing coloured); the selection over the joins; the joins taken off, the image as before.
// Steps: 1 boot · 2 Paris · 3 the two buildings · 4 the selection · 5 a click on the neighbour · 6 away and back · 7 let go · 8 the
// joins · 9 errors.
// Shots in remote-results/gis-buildings/. Each failed check is collected (the test goes on) and said at the end.
// One IGN-heavy e2e at a time across the two Macs (Paris's tiles). Duration: 122 s on kerr-mini (first lot, 5 Dec 2026, run 20261205-212139).
// Done when: the nine steps said.
afterAll(stopServer);

const OUT = "remote-results/gis-buildings";
const HASH = "scene=game:artemis";
/** the view: over the 2nd arrondissement's blocks (rue Réaumur), 80 m up, looking north-east down at them */
const FROM = { lat: 48.8668, lon: 2.3405, agl: 80 };
const AIM = { lat: 48.8686, lon: 2.3437, agl: 0 };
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
      "9 · erreurs",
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
      await app.js(`(() => { Object.assign(__bh.settings, { ship: false, earthPipeline: "raster", dof: false, motionBlur: 0,
        weather: "fair", earthClouds: 0 });
        __bh.game.setDate("2026-07-10T10:00:00Z"); __bh.touch(); return 1; })()`);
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
      await app.step("9 · erreurs");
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
