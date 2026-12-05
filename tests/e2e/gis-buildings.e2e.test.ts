import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { readPng } from "./lib/png";

// The GIS viewer's game buildings (docs/PLAN-GIS-VIEWER-AAA.md G5, first lot): in Paris, two adjoining buildings of the near mesh
// cells — found on a grid of the view's identity (__bh.gis.buildingGrid) —, one selected: its card read from its source (its J8
// record's key against the BD TOPO tile's full cleabs: « ok »), it alone tinted (its pixels changed, its neighbour's and the rest's
// not); a real click on the neighbour moves the selection; the camera taken 6 km away (its cell evicted: the tint kept, not drawn)
// and back (its cell put again: the tint drawn again); let go, the image as before.
// Steps: 1 boot · 2 Paris · 3 the two buildings · 4 the selection · 5 a click on the neighbour · 6 away and back · 7 let go · 8 errors.
// Shots in remote-results/gis-buildings/. Each failed check is collected (the test goes on) and said at the end.
// One IGN-heavy e2e at a time across the two Macs (Paris's tiles). Duration: not yet measured.
// Done when: the eight steps said.
afterAll(stopServer);

const OUT = "remote-results/gis-buildings";
const HASH = "scene=game:artemis";
/** the view: over the 2nd arrondissement's blocks (rue Réaumur), 80 m up, looking north-east down at them */
const FROM = { lat: 48.8668, lon: 2.3405, agl: 80 };
const AIM = { lat: 48.8686, lon: 2.3437, agl: 0 };
/** 6 km west: past the near meshes' reach (1.5 km) */
const AWAY = { lat: 48.8668, lon: 2.258, agl: 120 };
const AWAY_AIM = { lat: 48.8686, lon: 2.25, agl: 0 };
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
      "8 · erreurs",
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
    const tints = () => app.js<{ kept: number; drawn: number; stale: number }>("__bh.gis.state().buildingTints");
    const waitTints = async (ok: (t: { kept: number; drawn: number }) => boolean, what: string, maxS = 40) => {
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
      await app.js(`__bh.gis.selectBuilding(${JSON.stringify(pickA?.building ?? null)})`);
      await waitRead();
      check((await look(AWAY, AWAY_AIM)) === null, "look() 6 km away");
      const tAway = await waitTints((t) => t.drawn === 0, "its cell evicted", 40);
      check(tAway.kept === 1 && tAway.drawn === 0, `away: the tint kept, not drawn (its cell evicted: ${JSON.stringify(tAway)})`);
      await app.settled(30_000);
      await app.shot(`${OUT}/03-loin.png`);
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
      await app.step("8 · erreurs");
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
