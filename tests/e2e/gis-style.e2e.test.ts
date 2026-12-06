import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { readPng } from "./lib/png";

// E2 of docs/PLAN-GIS-VIEWER-AAA.md §10 — a vector layer's look, set in its form (🎨 in the Layers tab) with the real mouse and
// keyboard (CDP): a GeoJSON of two areas — « forest » west (pop 100), « lake » east (pop 900) — split at 6.87° E down the middle of
// the view (the camera over Chamonix looking north), and unnamed points. The colours inside each area say what the drape draws;
// the Atlas's 2D map is read too.
// Steps: 1 boot (the bare view) · 2 the form opened by its button, the fill set to magenta and its opacity to 100 % by its slider
// (both areas magenta) · 3 colour by « kind » (classes: each area its class colour, in the view and on the 2D map; the legend) ·
// 4 labels by « pop » (the labels drawn: the 2D map's white text grows) · 5 a filter typed « pop > 500 » (the west area gone from
// the view; the table and the picker without it) · 6 its own look again. Witness: the bare view is the GIS hidden.
// The native colour picker and the selects' popups cannot be driven by CDP: their values are set as a pick would set them and
// their change sent; the sliders, buttons, the filter's text and Enter are real input.
// Shots in remote-results/gis-style/; results.json. Duration: about 2 min.
afterAll(stopServer);

const OUT = "remote-results/gis-style";
const HASH = "scene=game:artemis";
const FROM = { lat: 45.9, lon: 6.87, agl: 2500 };
const AIM = { lat: 45.935, lon: 6.87, agl: 0 };
const box = (w: number, e: number) => [
  [
    [w, 45.8],
    [e, 45.8],
    [e, 46.2],
    [w, 46.2],
    [w, 45.8],
  ],
];
const DOC = {
  type: "FeatureCollection",
  features: [
    { type: "Feature", properties: { kind: "forest", pop: 100 }, geometry: { type: "Polygon", coordinates: box(6.4, 6.87) } },
    { type: "Feature", properties: { kind: "lake", pop: 900 }, geometry: { type: "Polygon", coordinates: box(6.87, 7.3) } },
    { type: "Feature", properties: { kind: "forest", pop: 100 }, geometry: { type: "Point", coordinates: [6.85, 45.93] } },
    { type: "Feature", properties: { kind: "lake", pop: 900 }, geometry: { type: "Point", coordinates: [6.89, 45.93] } },
  ],
};
// (Tableau 10's first two: « forest » and « lake » tie at 2 features, by their text)
const FOREST: [number, number, number] = [78, 121, 167];
const LAKE: [number, number, number] = [242, 142, 43];
const MAGENTA: [number, number, number] = [255, 0, 255];
const near = (a: number[], b: number[], tol = 40) => a.every((v, i) => Math.abs(v - b[i]!) <= tol);

test.skipIf(!E2E)(
  "GIS vector look (E2): fill, colour by an attribute, labels, a filter — the view, the 2D map, the table, the picker",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const problems: string[] = [];
    const check = (ok: boolean, what: string) => {
      console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`);
      if (!ok) problems.push(what);
      return ok;
    };
    const app = await App.boot({ width: 1440, height: 900, hash: HASH, tiles: true });
    app.steps(["1 · démarrage", "2 · remplissage", "3 · couleur par attribut", "4 · étiquettes", "5 · filtre", "6 · son aspect propre"]);
    const results: Record<string, unknown> = {};
    const ready = `(() => { const r = __bh.renderer, sc = r.earthScenery.stats(); __bh.touch();
    return r.earthTiles.pending === 0 && !r.earthSurface.pending && (sc.status === "ready" || sc.status === "altitude") && !sc.pending; })()`;
    const ground = (what: string) => app.waitProgress(ready, what, { stallMs: 15_000, maxMs: 30_000 }).catch(() => null);
    const drapeSettled = async () => {
      let last = "";
      let still = 0;
      for (let k = 0; k < 40 && still < 3; k++) {
        await Bun.sleep(400);
        const d = await app.js<Record<string, unknown> | null>("(__bh.touch(), __bh.gis.state().drape)");
        const key = JSON.stringify([d?.made, d?.uploads, (d?.tiles as { loaded?: number })?.loaded]);
        still = key === last && !d?.partial ? still + 1 : 0;
        last = key;
      }
    };
    const look = () => app.js<string | null>(`__bh.gis.look(${JSON.stringify(FROM)}, ${JSON.stringify(AIM)})`);
    let shots = 0;
    /** the settled view shot; the mean colours west (inside « forest ») and east (inside « lake ») */
    const see = async (name: string) => {
      await drapeSettled();
      await app.js("(__bh.freeze(true), __bh.touch(), true)");
      await Bun.sleep(900);
      const file = `${OUT}/${String(++shots).padStart(2, "0")}-${name}.png`;
      await app.shot(file);
      await app.js("(__bh.freeze(false), true)");
      const P = readPng(new Uint8Array(await Bun.file(file).arrayBuffer()));
      const mean = (fx: number, fy: number) => {
        const cx = Math.round(P.width * fx),
          cy = Math.round(P.height * fy);
        const s = [0, 0, 0];
        let n = 0;
        for (let y = cy - 30; y < cy + 30; y++)
          for (let x = cx - 30; x < cx + 30; x++) {
            const i = (y * P.width + x) * P.channels;
            for (let c = 0; c < 3; c++) s[c]! += P.data[i + c]!;
            n++;
          }
        return s.map((v) => Math.round(v / n)) as [number, number, number];
      };
      const r = { file, west: mean(0.2, 0.75), east: mean(0.6, 0.75) };
      console.log(`  ${name}: west ${r.west.join(",")} · east ${r.east.join(",")}`);
      return r;
    };
    /** a select's or colour field's value set as a pick sets it, its change sent */
    const setValue = (sel: string, v: string) =>
      app.js<boolean>(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false;
      e.value = ${JSON.stringify(v)}; e.dispatchEvent(new Event("change", { bubbles: true })); return true; })()`);
    /** a real click at a slider's fraction */
    const slide = async (sel: string, f: number) => {
      const b = await app.js<{ x: number; y: number; w: number } | null>(`(() => { const e = document.querySelector(${JSON.stringify(sel)});
      if (!e) return null; e.scrollIntoView({ block: "center" }); const r = e.getBoundingClientRect(); return { x: r.left, y: r.top + r.height / 2, w: r.width }; })()`);
      if (!b) return false;
      const x = b.x + 2 + (b.w - 4) * f;
      await app.mouse("move", x, b.y);
      await app.mouse("down", x, b.y);
      await app.mouse("up", x, b.y);
      await Bun.sleep(250);
      return true;
    };
    /** the Atlas's 2D map opened from the panel, shot; the pixels near each colour and the white (labels) on its canvas */
    const map2d = async (name: string) => {
      await app.click("[data-testid=gis-map]");
      await app.waitOptional(`!!document.querySelector("[data-testid=atlas] .at-map canvas")`, 5_000);
      await Bun.sleep(2500);
      const r = await app.js<{ x: number; y: number; w: number; h: number; iw: number } | null>(`(() => {
      const c = document.querySelector("[data-testid=atlas] .at-map canvas"); if (!c) return null;
      const b = c.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height, iw: innerWidth }; })()`);
      const file = `${OUT}/${String(++shots).padStart(2, "0")}-${name}.png`;
      await app.snap(file);
      const out = { file, forest: 0, lake: 0, magenta: 0, white: 0 };
      if (r) {
        const p = readPng(new Uint8Array(await Bun.file(file).arrayBuffer()));
        const s = p.width / r.iw;
        for (let y = Math.floor(r.y * s); y < Math.min(p.height, (r.y + r.h) * s); y++)
          for (let x = Math.floor(r.x * s); x < Math.min(p.width, (r.x + r.w) * s); x++) {
            const i = (y * p.width + x) * p.channels;
            const c = [p.data[i]!, p.data[i + 1]!, p.data[i + 2]!];
            if (near(c, FOREST, 30)) out.forest++;
            if (near(c, LAKE, 30)) out.lake++;
            if (near(c, MAGENTA, 50)) out.magenta++;
            if (c[0]! > 245 && c[1]! > 245 && c[2]! > 245) out.white++;
          }
      }
      console.log(`  ${name}: forest ${out.forest} px, lake ${out.lake}, magenta ${out.magenta}, white ${out.white}`);
      // (closed by its head's button — Escape went to the GIS panel first —, as gis-formats does)
      const btn = await app.js<boolean>(`(() => { const b = document.querySelector("[data-testid=atlas] .k-modal-head button");
      if (!b) return false; b.setAttribute("data-e2e", "atlas-close"); return true; })()`);
      if (btn) await app.click("[data-e2e=atlas-close]");
      else await app.press("Escape", "Escape");
      await Bun.sleep(300);
      check(!(await app.js<boolean>(`!!document.querySelector("[data-testid=atlas]:not([hidden])")`)), "the 2D map closed");
      await app.js("__bh.gis.open()");
      return out;
    };
    const form = "[data-testid=gis-style]";

    try {
      await app.step("1 · démarrage");
      await app.js(`(() => { Object.assign(__bh.settings, { ship: false, earthPipeline: "raster", dof: false, motionBlur: 0,
        weather: "fair", earthClouds: 0, earthGrassWind: 0 });
      __bh.game.setDate("2026-07-10T10:00:00Z"); __bh.touch(); return 1; })()`);
      await app.js(`(() => { try { localStorage.removeItem("gis.panel.v1"); } catch {} return 1; })()`);
      await app.js(`(() => { for (const s of __bh.gis.state().sources) __bh.gis.remove(s.id); __bh.gis.globalOpacity(1); return 1; })()`);
      check((await app.js<string | null>("__bh.gis.open()")) === null, "the GIS opened");
      check((await look()) === null, "the camera over Chamonix, looking north");
      await ground("Chamonix's ground");
      await look();
      await ground("Chamonix's ground (again)");
      const bare = await see("sans-sig");
      await app.stepDone(`${bare.west.join(",")} / ${bare.east.join(",")}`, true);

      await app.step("2 · remplissage");
      const src = await app.js<{ id: string; state: string }>(`__bh.gis.addFile("zones.geojson", ${JSON.stringify(JSON.stringify(DOC))})`);
      check(src.state === "ready", `the GeoJSON read (${src.state})`);
      const root = (await app.js<{ id: string; parent: string | null }[]>(`__bh.gis.layers(${JSON.stringify(src.id)})`)).find(
        (l) => !l.parent,
      )!.id;
      await app.click("[data-testid=gis-tab-layers]");
      // (added by the handle, its source comes folded: opened by its ▸)
      if (!(await app.js<boolean>(`!!document.querySelector("[data-testid=gis-style-btn]")`)))
        await app.click(`[data-testid="gis-source-${src.id}"] .gis-src-head .gis-fold`);
      await app.click(`[data-testid=gis-style-btn]`);
      check(await app.js<boolean>(`!!document.querySelector(${JSON.stringify(form)})`), "the look form opened by its 🎨 button");
      const own = await see("aspect-propre");
      check(await setValue(`${form} [data-testid=gis-style-fill]`, "#ff00ff"), "the fill colour picked: magenta");
      await Bun.sleep(200);
      await slide(`${form} [data-testid=gis-style-fill-op]`, 1);
      const st2 = await app.js<{ style: { fill?: string; fillOpacity?: number } }>(`__bh.gis.style(${JSON.stringify(root)})`);
      check(
        st2.style.fill === "#ff00ff" && (st2.style.fillOpacity ?? 0) >= 0.99,
        `kept: fill ${st2.style.fill}, opacity ${st2.style.fillOpacity}`,
      );
      const s2 = await see("magenta");
      check(near(s2.west, MAGENTA, 60) && near(s2.east, MAGENTA, 60), `both areas magenta: ${s2.west.join(",")} / ${s2.east.join(",")}`);
      await app.stepDone(`${s2.west.join(",")}`, near(s2.west, MAGENTA, 60));

      await app.step("3 · couleur par attribut");
      await setValue(`${form} [data-testid=gis-style-by]`, "kind");
      await Bun.sleep(300);
      const st3 = await app.js<{ legend: { classes: { value: string; colour: string; count: number }[] } | null }>(
        `__bh.gis.style(${JSON.stringify(root)})`,
      );
      const legendRows = await app.js<string[]>(
        `[...document.querySelectorAll("${form} [data-testid=gis-style-legend] .gis-chip")].map((c) => c.textContent)`,
      );
      check(legendRows.length === 2, `the legend in the form: ${legendRows.join(" · ")}`);
      console.log(`  legend: ${JSON.stringify(st3.legend?.classes)}`);
      const s3 = await see("par-genre");
      check(near(s3.west, FOREST) && near(s3.east, LAKE), `forest ${s3.west.join(",")} ≈ ${FOREST}, lake ${s3.east.join(",")} ≈ ${LAKE}`);
      const m3 = await map2d("carte-2d-genre");
      check(m3.forest > 500 && m3.lake > 500, `the 2D map coloured the same: forest ${m3.forest} px, lake ${m3.lake} px`);
      results.map3 = m3;
      await app.stepDone(`vue ${near(s3.west, FOREST) && near(s3.east, LAKE)} · carte ${m3.forest}/${m3.lake}`, near(s3.west, FOREST));

      await app.step("4 · étiquettes");
      const before = await app.js<{ labels: string[] }>(`__bh.gis.style(${JSON.stringify(root)})`);
      await app.click("[data-testid=gis-tab-layers]");
      if (!(await app.js<boolean>(`!!document.querySelector(${JSON.stringify(form)})`))) await app.click(`[data-testid=gis-style-btn]`);
      await setValue(`${form} [data-testid=gis-style-label]`, "pop");
      await Bun.sleep(300);
      const after = await app.js<{ labels: string[] }>(`__bh.gis.style(${JSON.stringify(root)})`);
      check(
        after.labels.includes("100") && after.labels.includes("900"),
        `labels by « pop »: ${JSON.stringify(before.labels)} → ${JSON.stringify(after.labels)}`,
      );
      const m4 = await map2d("carte-2d-etiquettes");
      check(m4.white > m3.white + 20, `the 2D map's white text grew: ${m3.white} → ${m4.white} px`);
      const s4 = await see("etiquettes");
      await app.stepDone(`blanc ${m3.white} → ${m4.white}`, m4.white > m3.white + 20);
      results.s4 = s4;

      await app.step("5 · filtre");
      await app.click("[data-testid=gis-tab-layers]");
      if (!(await app.js<boolean>(`!!document.querySelector(${JSON.stringify(form)})`))) await app.click(`[data-testid=gis-style-btn]`);
      await setValue(`${form} [data-testid=gis-style-ffield]`, "pop");
      await setValue(`${form} [data-testid=gis-style-fop]`, ">");
      await app.click(`${form} [data-testid=gis-style-fval]`);
      await app.type("500");
      await app.press("Enter", "Enter");
      await Bun.sleep(300);
      const st5 = await app.js<{ style: { filter?: unknown }; kept: number; features: number }>(`__bh.gis.style(${JSON.stringify(root)})`);
      check(
        st5.kept === 2 && st5.features === 4,
        `the filter typed « pop > 500 »: ${st5.kept} of ${st5.features} kept (${JSON.stringify(st5.style.filter)})`,
      );
      const keptNote = await app.js<string>(`document.querySelector("${form} .gis-note")?.textContent ?? ""`);
      check(/2/.test(keptNote) && /4/.test(keptNote), `the form says so: « ${keptNote} »`);
      const s5 = await see("filtre");
      const dW = Math.max(...s5.west.map((v, i) => Math.abs(v - bare.west[i]!)));
      check(dW <= 12 && near(s5.east, LAKE), `west area gone (as bare within ${dW}), east still lake ${s5.east.join(",")}`);
      // (the table and the picker)
      await app.click("[data-testid=gis-tab-objects]");
      await setValue("[data-testid=gis-obj-layer]", root);
      await Bun.sleep(200);
      const nRows = await app.js<number>(`document.querySelectorAll("[data-testid=gis-table-row]").length`);
      check(nRows === 2, `the attribute table: ${nRows} rows`);
      const pickW = await app.js<{ name: string }[]>("__bh.gis.pick(45.93, 6.85, 300)");
      const pickE = await app.js<{ name: string }[]>("__bh.gis.pick(45.93, 6.89, 300)");
      check(pickW.length === 0 && pickE.length > 0, `the picker: ${pickW.length} west, ${pickE.length} east`);
      await app.stepDone(`ouest ≈ sol nu (${dW}), table ${nRows}, pick ${pickW.length}/${pickE.length}`, dW <= 12 && nRows === 2);

      await app.step("6 · son aspect propre");
      await app.click("[data-testid=gis-tab-layers]");
      if (!(await app.js<boolean>(`!!document.querySelector(${JSON.stringify(form)})`))) await app.click(`[data-testid=gis-style-btn]`);
      await app.click(`${form} [data-testid=gis-style-reset]`);
      const st6 = await app.js<{ style: unknown; kept: number }>(`__bh.gis.style(${JSON.stringify(root)})`);
      check(st6.style === null && st6.kept === 4, `its own look again (${JSON.stringify(st6.style)}, ${st6.kept} kept)`);
      const s6 = await see("aspect-propre-encore");
      const d6 = Math.max(...s6.west.map((v, i) => Math.abs(v - own.west[i]!)), ...s6.east.map((v, i) => Math.abs(v - own.east[i]!)));
      check(d6 <= 8, `the view as at first (within ${d6})`);
      results.colours = { bare, own, s2, s3, s5, s6 };
      await app.stepDone(`écart ${d6}`, d6 <= 8);
      await app.js(`(() => { for (const s of __bh.gis.state().sources) __bh.gis.remove(s.id); return 1; })()`);
    } finally {
      results.problems = problems;
      await Bun.write(`${OUT}/results.json`, JSON.stringify(results, null, 1));
      app.close();
    }
    console.log(problems.length ? `\n${problems.length} problem(s):\n  ${problems.join("\n  ")}` : "\nall good");
    expect(problems).toEqual([]);
  },
  600_000,
);
