import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { GIS_CATALOGUE } from "../../src/gis/catalogue";
import { App, E2E, stopServer } from "./lib/app";
import { readPng } from "./lib/png";

// The GIS explorer, whole, and its catalogue of real layers from the web (docs/PLAN-GIS-VIEWER-AAA.md; Sam's asks of 6 Dec
// 2026: « cherche des exemples de couches gis, données intéressantes à essayer par url, trouve plein de ressources et e2e
// les », then « l'UI et l'interface GIS parfaite, qui permette de tout faire, explorer, drag-resizable : un full GIS Explorer »).
// Step 2, the explorer driven with the real mouse (CDP): the catalogue's tab, a theme, an entry added by its button (the camera
// over its place); the panel widened by its left edge, moved by its head (free), lowered by its bottom edge, grown by its
// corner — its rectangle measured each time and its geometry kept; a GeoJSON's attribute table sorted by a column both ways, a
// row clicked (its card), the card's height drawn by the bar above it; NASA GIBS's 1 338 layers filtered by name, one's
// information opened; « only shown »; folded; docked again.
// Step 3, every entry of the catalogue (src/gis/catalogue.ts — one list for the panel, TARS and this test) added by
// `__bh.gis.fromCatalogue(id)` as the panel's button does: read, its access (straight, or through the GIS proxy), its layer
// alone, the camera over its place, the drape settled; a shot with the layer, one without: the pixels it changed (at least its
// entry's `minChanged`, 0.5 % by default). Witness (rule 3): the same view without the layer shot twice — nothing changed (the
// grass's wind stopped). Vector sources: their features counted. Each source removed after its turn.
// Groups (GIS_CAT=alps | towns | world | all — default all; one IGN-heavy run at a time across the Macs). Steps: 1 boot ·
// 2 the explorer · 3 the sources · 4 the table. Shots in remote-results/gis-catalogue/; results-<group>.json.
// Each failed check is collected (the test goes on) and said at the end. Duration: about 12 min for all (the network).
afterAll(stopServer);

const OUT = "remote-results/gis-catalogue";
const HASH = "scene=game:artemis";
const GROUP = process.env.GIS_CAT ?? "all";

test.skipIf(!E2E)(
  "the GIS explorer driven by the mouse (catalogue, resized, moved, folded, docked, attribute table, layer filter) and every catalogue layer from the web over its place",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const t0 = Date.now();
    const problems: string[] = [];
    const check = (ok: boolean, what: string) => {
      console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`);
      if (!ok) problems.push(what);
      return ok;
    };
    // (GIS_IDS=a,b: those entries only; GIS_UI=0: the explorer's step skipped)
    const IDS = process.env.GIS_IDS?.split(",").filter(Boolean);
    const list = GIS_CATALOGUE.filter((e) => (IDS ? IDS.includes(e.id) : GROUP === "all" || e.group === GROUP));
    const UI = process.env.GIS_UI !== "0";
    const app = await App.boot({ width: 1440, height: 900, hash: HASH, tiles: true });
    app.steps(["1 · démarrage", "2 · l'explorateur", "3 · les sources", "4 · le tableau"]);
    type Src = { id: string; kind: string; title: string; state: string; error: string | null; access: string; notes: string[] };
    type Rect = { x: number; y: number; w: number; h: number };
    const ready = `(() => { const r = __bh.renderer, sc = r.earthScenery.stats(); __bh.touch();
      return r.earthTiles.pending === 0 && !r.earthSurface.pending && (sc.status === "ready" || sc.status === "altitude") && !sc.pending; })()`;
    const ground = (what: string) => app.waitProgress(ready, what, { stallMs: 15_000, maxMs: 30_000 }).catch(() => null);
    /** the drape's pictures settled: none made for 1.5 s and nothing partial (20 s at most) */
    const drapeSettled = async () => {
      let last = "";
      let still = 0;
      for (let k = 0; k < 40 && still < 3; k++) {
        await Bun.sleep(500);
        const d = await app.js<Record<string, unknown> | null>("(__bh.touch(), __bh.gis.state().drape)");
        const key = JSON.stringify([d?.made, d?.uploads, (d?.tiles as { loaded?: number })?.loaded]);
        still = key === last && !d?.partial ? still + 1 : 0;
        last = key;
      }
      return app.js<{ tiles?: { loaded?: number; failed?: number } } | null>("__bh.gis.state().drape");
    };
    const shot = async (file: string) => {
      await app.js("(__bh.freeze(true), __bh.touch(), true)");
      await Bun.sleep(1200);
      await app.shot(file);
      await app.js("(__bh.freeze(false), true)");
    };
    /** the share of the view's pixels changed between two shots (any channel by more than 24; the top bar's band left out) */
    const changed = async (a: string, b: string) => {
      const A = readPng(new Uint8Array(await Bun.file(a).arrayBuffer())),
        B = readPng(new Uint8Array(await Bun.file(b).arrayBuffer()));
      const y0 = Math.floor(A.height * 0.1);
      let n = 0,
        all = 0;
      for (let y = y0; y < A.height; y++)
        for (let x = 0; x < A.width; x++) {
          const i = (y * A.width + x) * A.channels;
          all++;
          if (
            Math.abs(A.data[i]! - B.data[i]!) > 24 ||
            Math.abs(A.data[i + 1]! - B.data[i + 1]!) > 24 ||
            Math.abs(A.data[i + 2]! - B.data[i + 2]!) > 24
          )
            n++;
        }
      return n / all;
    };
    const rect = () =>
      app.js<Rect>(`(() => { const b = document.querySelector("[data-testid=gis-panel]").getBoundingClientRect();
        return { x: b.left, y: b.top, w: b.width, h: b.height }; })()`);
    /** a real drag (pressed, moved in 6 steps, released) from an element's point: its centre, or its fraction (fx, fy) */
    const drag = async (sel: string, dx: number, dy: number, fx = 0.5, fy = 0.5) => {
      const p = await app.js<{ x: number; y: number } | null>(`(() => { const e = document.querySelector(${JSON.stringify(sel)});
        if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.left + b.width * ${fx}, y: b.top + b.height * ${fy} }; })()`);
      if (!p) return false;
      await app.mouse("move", p.x, p.y);
      await app.mouse("down", p.x, p.y);
      for (let k = 1; k <= 6; k++) await app.mouse("move", p.x + (dx * k) / 6, p.y + (dy * k) / 6);
      await app.mouse("up", p.x + dx, p.y + dy);
      await Bun.sleep(150);
      return true;
    };
    const near = (a: number, b: number, tol = 3) => Math.abs(a - b) <= tol;
    const panelShot = (name: string) => app.shot(`${OUT}/ui-${name}.png`);

    await app.step("1 · démarrage");
    await app.js(`(() => { Object.assign(__bh.settings, { ship: false, earthPipeline: "raster", dof: false, motionBlur: 0,
        weather: "fair", earthClouds: 0, earthGrassWind: 0 });
      __bh.game.setDate("2026-07-10T10:00:00Z"); __bh.touch(); return 1; })()`);
    // (the panel's kept place forgotten: the test starts from the docked default)
    await app.js(`(() => { try { localStorage.removeItem("gis.panel.v1"); } catch {} return 1; })()`);
    check((await app.js<string | null>("__bh.gis.open()")) === null, "open() in the free camera without a craft");
    await app.stepDone(`${list.length} sources (${GROUP})`, true);

    const ui: Record<string, unknown> = {};
    let witnessDone = false;
    type Row = {
      id: string;
      group: string;
      theme: string;
      title: string;
      kind: string;
      state: string;
      access: string;
      error: string | null;
      why: string | null;
      features: number | null;
      tiles: { loaded?: number; failed?: number } | null;
      changed: number | null;
      min: number;
      witness: number | null;
      notes: number;
      ms: number;
    };
    const rows: Row[] = [];
    try {
      // ------------------------------------------------------------------ 2 · the explorer
      await app.step("2 · l'explorateur");
      if (UI) {
        const vw = await app.js<number>("innerWidth");
        const r0 = await rect();
        check(near(r0.x + r0.w, vw - 10) && r0.h > 600, `docked on the right by default (${JSON.stringify(r0)})`);
        await app.click("[data-testid=gis-tab-catalogue]");
        const nCat = await app.js<number>(`document.querySelectorAll(".gis-cat").length`);
        check(nCat === GIS_CATALOGUE.length, `the catalogue tab lists its ${GIS_CATALOGUE.length} entries (${nCat})`);
        // (a theme chosen: only its entries)
        await app.click("[data-testid=gis-cat-themes] [data-theme=history]");
        const nHist = await app.js<number>(`document.querySelectorAll(".gis-cat").length`);
        check(nHist === GIS_CATALOGUE.filter((e) => e.theme === "history").length, `the « history » theme: ${nHist} entries`);
        await app.click("[data-testid=gis-cat-themes] [data-theme='']");
        await app.progress("catalogue", "OpenTopoMap ajouté par son bouton");
        await app.click("[data-testid=gis-cat-opentopomap] [data-testid=gis-cat-add]");
        await app.waitOptional(
          `(() => { const id = __bh.gis.catalogue().find((e) => e.id === "opentopomap")?.sourceId;
          return !!id && __bh.gis.state().sources.some((s) => s.id === id && s.state !== "loading"); })()`,
          20_000,
        );
        await ground("OpenTopoMap: the ground");
        // (« See it »: looked at again, the ground known now)
        await app.click("[data-testid=gis-cat-opentopomap] [data-testid=gis-cat-add]");
        await drapeSettled();
        const added = await app.js<string>(`document.querySelector("[data-testid=gis-cat-opentopomap] .gis-tag-on")?.textContent ?? ""`);
        check(!!added, `OpenTopoMap added by its button, marked added (« ${added} »)`);
        await panelShot("1-catalogue");
        // (the left edge: 200 px wider, still docked)
        await drag("[data-testid=gis-grip-l]", -200, 0);
        const r1 = await rect();
        check(
          near(r1.w, r0.w + 200) && near(r1.x + r1.w, vw - 10),
          `widened by its left edge: ${r0.w.toFixed(0)} → ${r1.w.toFixed(0)} px, docked`,
        );
        // (moved by its head: free)
        await drag(".gis-head h2", -500, -40);
        const r2 = await rect();
        check(
          near(r2.x, r1.x - 500) && near(r2.y, r1.y - 40) && near(r2.w, r1.w),
          `moved by its head (${r2.x.toFixed(0)}, ${r2.y.toFixed(0)})`,
        );
        // (its bottom edge: 200 px higher)
        await drag("[data-testid=gis-grip-b]", 0, -200);
        const r3 = await rect();
        check(near(r3.h, r2.h - 200) && near(r3.y, r2.y), `shortened by its bottom edge: ${r2.h.toFixed(0)} → ${r3.h.toFixed(0)} px`);
        // (its bottom-right corner: both ways)
        await drag("[data-testid=gis-grip-br]", 60, 120);
        const r4 = await rect();
        check(
          near(r4.w, r3.w + 60) && near(r4.h, r3.h + 120) && near(r4.x, r3.x),
          `its corner: ${r4.w.toFixed(0)} × ${r4.h.toFixed(0)} px`,
        );
        const kept = await app.js<{ dock: boolean; w: number; h: number } | null>(
          `(() => { try { return JSON.parse(localStorage.getItem("gis.panel.v1")); } catch { return null; } })()`,
        );
        check(!!kept && !kept.dock && near(kept.w, r4.w) && near(kept.h, r4.h), `its place kept (${JSON.stringify(kept)?.slice(0, 120)})`);
        ui.rects = { r0, r1, r2, r3, r4 };
        await panelShot("2-moved");
        // (the objects: Paris's arrondissements from the catalogue, their table)
        await app.js(`__bh.gis.fromCatalogue("paris-arrondissements").then(() => 1)`);
        await app.click("[data-testid=gis-tab-objects]");
        const nRows = await app.js<number>(`document.querySelectorAll("[data-testid=gis-table-row]").length`);
        check(nRows === 20, `the attribute table: ${nRows} rows`);
        const cols = await app.js<string[]>(`[...document.querySelectorAll("[data-testid=gis-table] th")].map((t) => t.textContent)`);
        // (sorted by a numeric column, then the other way)
        const ci = cols.findIndex((c) => /^c_ar$|^c_arinsee$/.test(c ?? ""));
        const col = ci >= 0 ? ci : 0;
        const colVals = () =>
          app.js<string[]>(`[...document.querySelectorAll("[data-testid=gis-table-row]")].map((r) => r.children[${col}].textContent)`);
        await app.click(`[data-testid=gis-table] th:nth-child(${col + 1})`);
        const up = await colVals();
        await app.click(`[data-testid=gis-table] th:nth-child(${col + 1})`);
        const down = await colVals();
        const cmp = (a: string, b: string) => {
          const x = Number(a),
            y = Number(b);
          return a !== "" && b !== "" && Number.isFinite(x) && Number.isFinite(y)
            ? x - y
            : a.localeCompare(b, undefined, { numeric: true });
        };
        const sortedUp = up.every((v, i, a) => !i || cmp(v, a[i - 1]!) >= 0);
        const sortedDown = down.every((v, i, a) => !i || cmp(v, a[i - 1]!) <= 0);
        check(
          sortedUp && sortedDown && up.join() !== down.join(),
          `sorted by « ${cols[col]} »: ${up.slice(0, 3).join(", ")}… then ${down.slice(0, 3).join(", ")}…`,
        );
        await app.click("[data-testid=gis-table-row]");
        const card = await app.js<string | null>(`document.querySelector("[data-testid=gis-card]:not([hidden])")?.innerText ?? null`);
        check(!!card, `a row clicked: its card (« ${card?.slice(0, 60).replace(/\n/g, " ")} »)`);
        const c0 = await app.js<number>(`document.querySelector("[data-testid=gis-card]").getBoundingClientRect().height`);
        await drag("[data-testid=gis-split]", 0, -80);
        const c1 = await app.js<number>(`document.querySelector("[data-testid=gis-card]").getBoundingClientRect().height`);
        check(near(c1, c0 + 80), `the card's height by the bar above it: ${c0.toFixed(0)} → ${c1.toFixed(0)} px`);
        await panelShot("3-table");
        // (a source of 1 338 layers: filtered by name, one's information)
        await app.click("[data-testid=gis-tab-layers]");
        const gibs = await app.js<Src>(`__bh.gis.add("https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/1.0.0/WMTSCapabilities.xml")`);
        check(gibs.state === "ready", `NASA GIBS read (${gibs.state})`);
        // (its folder opened by its ▸: added by the handle, it came in folded)
        await app.click(`[data-testid="gis-source-${gibs.id}"] .gis-src-head .gis-fold`);
        const nTree = await app.js<number>(`document.querySelectorAll(".gis-tree .gis-layer").length`);
        const focused =
          await app.js<number>(`(() => { const i = document.querySelector('[data-testid="gis-source-${gibs.id}"] [data-testid=gis-layer-filter]');
        if (!i) return 0; i.focus(); return 1; })()`);
        check(focused === 1, "its layer filter offered");
        await app.type("black marble");
        await Bun.sleep(200);
        const hits = await app.js<string[]>(
          `[...document.querySelectorAll('[data-testid="gis-source-${gibs.id}"] .gis-layer > .gis-row')].map((r) => r.dataset.testid)`,
        );
        check(
          hits.length > 0 && hits.length < 12 && hits.includes("gis-layer-VIIRS_Black_Marble"),
          `its layers filtered by « black marble »: ${hits.length} (of ${nTree} rows drawn before)`,
        );
        await app.click(`[data-testid="gis-source-${gibs.id}"] [data-testid=gis-layer-VIIRS_Black_Marble] [data-testid=gis-layer-info]`);
        const about = await app.js<string>(`document.querySelector("[data-testid=gis-layer-about]")?.innerText ?? ""`);
        check(/VIIRS_Black_Marble/.test(about) && /WMTS/.test(about), `its information: « ${about.slice(0, 90).replace(/\n/g, " · ")} »`);
        await panelShot("4-filter");
        // (only the layers shown: GIBS out of the tree, OpenTopoMap and the arrondissements kept)
        await app.click("[data-testid=gis-only-shown]");
        const srcShown = await app.js<string[]>(`[...document.querySelectorAll(".gis-src")].map((s) => s.dataset.testid)`);
        check(
          !srcShown.includes(`gis-source-${gibs.id}`) && srcShown.length === 2,
          `« only shown »: ${srcShown.length} sources left in the tree`,
        );
        await app.click("[data-testid=gis-only-shown]");
        // (folded to its head, then docked again)
        await app.click("[data-testid=gis-fold-panel]");
        const r5 = await rect();
        check(r5.h < 90, `folded to its head: ${r5.h.toFixed(0)} px`);
        await panelShot("5-folded");
        await app.click("[data-testid=gis-dock]");
        const r6 = await rect();
        check(
          near(r6.x + r6.w, vw - 10) && r6.h > 600 && near(r6.w, r4.w),
          `docked again: ${r6.w.toFixed(0)} × ${r6.h.toFixed(0)} px at the right`,
        );
        ui.rects2 = { r5, r6 };
        await app.js(
          `(() => { for (const s of __bh.gis.state().sources) __bh.gis.remove(s.id); __bh.gis.select(null); __bh.gis.open(false); return 1; })()`,
        );
      }
      await app.stepDone(`${problems.length ? `${problems.length} problème(s)` : "tout bon"}`, !problems.length);

      // ------------------------------------------------------------------ 3 · the sources
      await app.step("3 · les sources");
      for (const e of list) {
        const t1 = Date.now();
        await app.progress(e.title, e.why);
        const r = await app
          .js<{ sourceId: string | null; why: string | null }>(`__bh.gis.fromCatalogue(${JSON.stringify(e.id)})`)
          .catch((x) => ({ sourceId: null, why: String(x).slice(0, 200) }));
        const S = await app.js<{ sources: Src[]; visible: { id: string; features?: number }[] }>("__bh.gis.state()");
        const s = S.sources.find((x) => x.id === r.sourceId);
        const row: Row = {
          id: e.id,
          group: e.group,
          theme: e.theme,
          title: e.title,
          kind: s?.kind ?? "?",
          state: s?.state ?? "absent",
          access: s?.access ?? "?",
          error: s?.error ?? null,
          why: r.why,
          features: null,
          tiles: null,
          changed: null,
          min: e.minChanged ?? 0.005,
          witness: null,
          notes: s?.notes.length ?? 0,
          ms: 0,
        };
        rows.push(row);
        console.log(`  ${e.id}: ${row.kind} ${row.state} ${row.access}${row.error ? ` — ${row.error}` : ""}${r.why ? ` — ${r.why}` : ""}`);
        check(row.state === "ready", `${e.title}: read (${row.state}${row.error ? `: ${row.error}` : ""})`);
        check(r.why === null, `${e.title}: added from the catalogue (${r.why ?? "ok"})`);
        if (e.proxy !== undefined)
          check((row.access === "proxy") === e.proxy, `${e.title}: ${e.proxy ? "through the proxy" : "straight"} (${row.access})`);
        if (s?.state !== "ready") continue;
        const mine = S.visible.filter((v) => v.id.startsWith(`${s.id}/`));
        if (e.features !== undefined) {
          row.features = mine.reduce((a, v) => a + (v.features ?? 0), 0);
          check(row.features >= e.features, `${e.title}: ${row.features} features (at least ${e.features})`);
        }
        if (e.view) {
          await ground(`${e.title}: the ground`);
          // (looked at again: the ground under the camera known now)
          await app.js(`__bh.gis.fromCatalogue(${JSON.stringify(e.id)}).then(() => 1)`);
          row.tiles = (await drapeSettled())?.tiles ?? null;
          await shot(`${OUT}/${e.id}-on.png`);
          for (const v of mine) await app.js(`(__bh.gis.show(${JSON.stringify(v.id)}, false), true)`);
          await Bun.sleep(800);
          await shot(`${OUT}/${e.id}-off.png`);
          if (!witnessDone) {
            // (the witness: the same view without the layer, again — nothing changed)
            await shot(`${OUT}/${e.id}-off-2.png`);
            row.witness = await changed(`${OUT}/${e.id}-off.png`, `${OUT}/${e.id}-off-2.png`);
            check(row.witness < 0.002, `witness (A/A, no layer, twice): ${(100 * row.witness).toFixed(2)} % of the view changed`);
            witnessDone = true;
          }
          row.changed = await changed(`${OUT}/${e.id}-on.png`, `${OUT}/${e.id}-off.png`);
          console.log(`    tiles ${JSON.stringify(row.tiles)}; the layer changed ${(100 * row.changed).toFixed(1)} % of the view`);
          check(
            row.changed >= row.min,
            `${e.title}: seen over its place (${(100 * row.changed).toFixed(1)} % of the view changed, at least ${100 * row.min} %)`,
          );
        }
        await app.js(`(__bh.gis.remove(${JSON.stringify(s.id)}), true)`);
        row.ms = Date.now() - t1;
      }
      await app.stepDone(`${rows.filter((r) => r.state === "ready").length}/${rows.length} lues`, true);

      await app.step("4 · le tableau");
      await Bun.write(`${OUT}/results-${GROUP}.json`, JSON.stringify({ ui, rows }, null, 1));
      for (const r of rows)
        console.log(
          `  | ${r.title} | ${r.kind} | ${r.state} | ${r.access} | ${r.features ?? "—"} | ${r.changed === null ? "—" : `${(100 * r.changed).toFixed(1)} %`} | ${(r.ms / 1000).toFixed(0)} s |`,
        );
      check(app.cdp.errors.length === 0, `no page error (${JSON.stringify(app.cdp.errors).slice(0, 300)})`);
      await app.stepDone(`${problems.length} problème(s)`, !problems.length);
    } finally {
      console.log(`  ${((Date.now() - t0) / 1000).toFixed(0)} s; ${problems.length} problems`);
      for (const p of problems) console.log(`  problem: ${p}`);
      await app.js("(__bh.freeze(false), true)").catch(() => {});
      app.close();
    }
    expect(problems).toEqual([]);
  },
  1_200_000,
);
