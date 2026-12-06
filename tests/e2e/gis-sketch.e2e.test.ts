import { afterAll, expect, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { geodesicDistance } from "../../src/gis/measure";
import { App, E2E, stopServer } from "./lib/app";

// E5 of docs/PLAN-GIS-VIEWER-AAA.md §10 — « Mes croquis » by the real mouse and keyboard (CDP), over Chamonix: a point, a line and
// an area drawn on the ground (each vertex where the click's ground is), a draft's vertex taken back; an area's vertex grabbed
// and moved; a sketch's attributes edited in its card; ⟲ undoing; a sketch deleted and brought back; the layer exported by its
// ⤓ (two real downloads: GeoJSON and KML), the files read here — the same WGS84 vertices to 1 cm — and chosen again in the panel
// (their features' vertices to 1 cm); the page reloaded: the sketches back as they were.
// Steps: 1 boot · 2 a point · 3 a line · 4 an area · 5 a vertex moved · 6 attributes · 7 undo, delete · 8 export, read back ·
// 9 reload. Shots in remote-results/gis-sketch/; results.json. Duration: about 2 min (estimate, first run).
afterAll(stopServer);

const OUT = "remote-results/gis-sketch";
const HASH = "scene=game:artemis";
const FROM = { lat: 45.9, lon: 6.87, agl: 2500 };
const AIM = { lat: 45.935, lon: 6.87, agl: 0 };
type Pt = { x: number; y: number; fx: number; fy: number; dist: number } | null;
type Sk = {
  items: { i: number; id: string; kind: string; pts: number[][]; props: Record<string, string> }[];
  draw: { mode: string | null; pts: number };
  vertexMode: boolean;
  grab: { item: number; vertex: number } | null;
};
const P = { lat: 45.925, lon: 6.86 };
const LINE = [
  { lat: 45.92, lon: 6.85 },
  { lat: 45.928, lon: 6.865 },
  { lat: 45.932, lon: 6.885 },
];
const AREA = [
  { lat: 45.936, lon: 6.873 },
  { lat: 45.936, lon: 6.893 },
  { lat: 45.946, lon: 6.893 },
  { lat: 45.942, lon: 6.858 }, // (taken back by ↶)
];
const MOVE_TO = { lat: 45.931, lon: 6.878 };

/** every vertex of a GeoJSON's features, in order, [lon, lat] (an area's ring without its closing vertex) */
const gjVertices = (text: string): number[][] =>
  (JSON.parse(text).features as { geometry: { type: string; coordinates: unknown } }[]).flatMap((f) => {
    const g = f.geometry;
    if (g.type === "Point") return [g.coordinates as number[]];
    if (g.type === "LineString") return g.coordinates as number[][];
    return (g.coordinates as number[][][])[0]!.slice(0, -1);
  });
/** a KML's vertices, in order (its coordinates read as text; an outer ring without its closing vertex) */
const kmlVertices = (text: string): number[][] => {
  const out: number[][] = [];
  for (const m of text.matchAll(/<(Point|LineString|Polygon)>([\s\S]*?)<\/\1>/g)) {
    const c = /<coordinates>([^<]*)<\/coordinates>/
      .exec(m[2]!)![1]!
      .trim()
      .split(/\s+/)
      .map((q) => q.split(",").map(Number));
    out.push(...(m[1] === "Polygon" ? c.slice(0, -1) : c));
  }
  return out;
};
/** the worst gap [m] between two vertex lists (Infinity when they differ in length) */
const worstGap = (a: number[][], b: number[][]) =>
  a.length !== b.length || !a.length ? Infinity : Math.max(...a.map((p, i) => geodesicDistance(p[1]!, p[0]!, b[i]![1]!, b[i]![0]!)));

test.skipIf(!E2E)(
  "GIS sketches (E5): a point, a line, an area drawn by the mouse; a vertex moved; attributes edited; undo, delete; exported (GeoJSON, KML) and read back to 1 cm; kept across a reload",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const DL = resolve(OUT, "downloads");
    rmSync(DL, { recursive: true, force: true });
    mkdirSync(DL, { recursive: true });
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
      "2 · un point",
      "3 · une ligne",
      "4 · une surface",
      "5 · un sommet déplacé",
      "6 · attributs",
      "7 · annuler, supprimer",
      "8 · export, relecture",
      "9 · rechargement",
    ]);
    const results: Record<string, unknown> = {};
    const ready = `(() => { const r = __bh.renderer, sc = r.earthScenery.stats(); __bh.touch();
    return r.earthTiles.pending === 0 && !r.earthSurface.pending && (sc.status === "ready" || sc.status === "altitude") && !sc.pending; })()`;
    const ground = (what: string) => app.waitProgress(ready, what, { stallMs: 15_000, maxMs: 30_000 }).catch(() => null);
    const SETUP = `(() => { Object.assign(__bh.settings, { ship: false, earthPipeline: "raster", dof: false, motionBlur: 0,
      weather: "fair", earthClouds: 0, earthGrassWind: 0 });
      __bh.game.setDate("2026-07-10T10:00:00Z"); __bh.touch();
      window.__gisToScreen = (lat, lon) => {
        const F = __bh.gis.camera(); if (!F) return null;
        const A = 6378137, f = 1 / 298.257223563, e2 = f * (2 - f), D = Math.PI / 180;
        const cart = (la, lo, h) => { const s = Math.sin(la), c = Math.cos(la), N = A / Math.sqrt(1 - e2 * s * s);
          return [(N + h) * c * Math.cos(lo), (N + h) * c * Math.sin(lo), (N * (1 - e2) + h) * s]; };
        const p0 = F.p0;
        const P = cart(lat * D, lon * D, __bh.relief("earth", lat, lon));
        const d = [P[0] - p0[0], P[1] - p0[1], P[2] - p0[2]];
        const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
        const x = dot(d, F.right), y = dot(d, F.up), z = dot(d, F.fwd);
        if (z <= 0) return null;
        const c = [...document.querySelectorAll("canvas")].sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0];
        const r = c.getBoundingClientRect(), tan = Math.tan((__bh.settings.fov * D) / 2), aspect = c.width / c.height;
        const fx = 0.5 + x / z / (tan * aspect) / 2, fy = 0.5 - y / z / tan / 2;
        return { x: r.left + fx * r.width, y: r.top + fy * r.height, fx, fy, dist: Math.hypot(...d) };
      };
      return 1; })()`;
    const toScreen = async (p: { lat: number; lon: number }) => {
      await app.js("(__bh.touch(), 1)");
      await Bun.sleep(250);
      return app.js<Pt>(`window.__gisToScreen(${p.lat}, ${p.lon})`);
    };
    /** a real click on the view at a place; where it was on screen */
    const clickAt = async (p: { lat: number; lon: number }) => {
      const s = await toScreen(p);
      // (a place off the view: said, not clicked — the test's own fault)
      if (!s || s.fx < 0.02 || s.fx > 0.72 || s.fy < 0.08 || s.fy > 0.98) {
        check(
          false,
          `the place ${p.lat}, ${p.lon} in the view, left of the panel (${s ? `${s.fx.toFixed(2)}, ${s.fy.toFixed(2)}` : "behind"})`,
        );
        return null;
      }
      await app.mouse("move", s.x, s.y);
      await app.mouse("down", s.x, s.y);
      await app.mouse("up", s.x, s.y);
      await Bun.sleep(600);
      return s;
    };
    const sk = () => app.js<Sk>("__bh.gis.sketch()");
    /** how far [m] a vertex [lon, lat] is from a place; the tolerance: 1.5 % of the click's distance (a pixel's ground) + 5 m */
    const gap = (v: number[] | undefined, p: { lat: number; lon: number }) => (v ? geodesicDistance(v[1]!, v[0]!, p.lat, p.lon) : Infinity);
    const tol = (s: Pt) => (s ? s.dist * 0.015 + 5 : 0);
    let shots = 0;
    const shot = async (name: string) => {
      await app.js("(__bh.touch(), 1)");
      await Bun.sleep(700);
      const file = `${OUT}/${String(++shots).padStart(2, "0")}-${name}.png`;
      await app.shot(file);
      return file;
    };
    const fill = async (sel: string, text: string) => {
      await app.js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); e.value = ""; return 1; })()`);
      await app.click(sel);
      if (text) await app.type(text);
    };

    try {
      await app.step("1 · démarrage");
      await app.js(SETUP);
      await app.js(`(() => { try { localStorage.removeItem("gis.panel.v1"); } catch {} return 1; })()`);
      await app.js(`(() => { for (const s of __bh.gis.state().sources) __bh.gis.remove(s.id); return 1; })()`);
      check((await app.js<string | null>("__bh.gis.open()")) === null, "the GIS opened");
      await app.js(`__bh.gis.look(${JSON.stringify(FROM)}, ${JSON.stringify(AIM)})`);
      await ground("Chamonix vue du sud");
      await app.stepDone("panneau ouvert, Chamonix vue du sud");

      // 2 — a point: ✎•, a click
      await app.step("2 · un point");
      await app.click("[data-testid=gis-draw-point]");
      const sp = await clickAt(P);
      let s = await sk();
      check(s.items.length === 1 && s.items[0]!.kind === "point", `a point made by one click (${s.items.length})`);
      check(
        gap(s.items[0]?.pts[0], P) < tol(sp),
        `the point where the click's ground is (${gap(s.items[0]?.pts[0], P).toFixed(1)} m, ≤ ${tol(sp).toFixed(0)})`,
      );
      await app.click("[data-testid=gis-draw-point]");

      // 3 — a line: ✎〰, three clicks, ✓
      await app.step("3 · une ligne");
      await app.click("[data-testid=gis-draw-line]");
      const sl: Pt[] = [];
      for (const p of LINE) sl.push(await clickAt(p));
      const draft = await sk();
      check(draft.draw.mode === "line" && draft.draw.pts === 3, `three vertices in the draft (${draft.draw.pts})`);
      await app.click("[data-testid=gis-draw-end]");
      s = await sk();
      const line = s.items.find((x) => x.kind === "line");
      const lineGaps = LINE.map((p, i) => gap(line?.pts[i], p));
      check(
        !!line && line.pts.length === 3 && lineGaps.every((g, i) => g < tol(sl[i]!)),
        `the line made by ✓, its vertices where clicked (${lineGaps.map((g) => g.toFixed(1)).join(", ")} m)`,
      );
      await shot("point-line");

      // 4 — an area: ✎▱, four clicks, ↶, ✓
      await app.step("4 · une surface");
      await app.click("[data-testid=gis-draw-area]");
      const sa: Pt[] = [];
      for (const p of AREA) sa.push(await clickAt(p));
      await app.click("[data-testid=gis-draw-undo]");
      check((await sk()).draw.pts === 3, "↶: the fourth vertex taken back (3 left)");
      await app.click("[data-testid=gis-draw-end]");
      await app.click("[data-testid=gis-draw-area]");
      s = await sk();
      const area = s.items.find((x) => x.kind === "area");
      check(!!area && area.pts.length === 3, `the area made with three vertices (${area?.pts.length})`);
      results.drawn = s.items;
      await shot("area");

      // 5 — a vertex moved: ✥, a click on the area's first vertex, a click on its new place
      await app.step("5 · un sommet déplacé");
      await app.js(`__bh.gis.select(${JSON.stringify(area?.id ?? "")})`);
      await app.click("[data-testid=gis-vertex]");
      const v0 = area?.pts[0] ?? [0, 0];
      await clickAt({ lat: v0[1]!, lon: v0[0]! });
      const grabbed = (await sk()).grab;
      check(grabbed?.item === area?.i && grabbed?.vertex === 0, `its first vertex grabbed by a click on it (${JSON.stringify(grabbed)})`);
      await shot("vertex-grabbed");
      const sm = await clickAt(MOVE_TO);
      s = await sk();
      const moved = s.items[area?.i ?? 0]!;
      check(gap(moved.pts[0], MOVE_TO) < tol(sm), `moved where clicked (${gap(moved.pts[0], MOVE_TO).toFixed(1)} m)`);
      check(moved.pts[1]![0] === area!.pts[1]![0] && moved.pts[2]![1] === area!.pts[2]![1], "its other vertices unchanged");
      await app.click("[data-testid=gis-vertex]");

      // 6 — attributes in its card: its name, one more attribute, kept
      await app.step("6 · attributs");
      await app.js(`__bh.gis.select(${JSON.stringify(area?.id ?? "")})`);
      await app.waitFor(`document.querySelector("[data-testid=gis-sketch-form]") ? 1 : 0`, 5000).catch(() => null);
      const n = await app.js<number>(`document.querySelectorAll("[data-testid=gis-sketch-val]").length`);
      await app.js(`(() => { const v = document.querySelectorAll("[data-testid=gis-sketch-val]"); v[0].setAttribute("data-e2e", "v0");
        const k = document.querySelectorAll("[data-testid=gis-sketch-key]"); k[k.length - 1].setAttribute("data-e2e", "klast");
        v[v.length - 1].setAttribute("data-e2e", "vlast"); return 1; })()`);
      await fill("[data-e2e=v0]", "Alpage des Chéserys");
      await fill("[data-e2e=klast]", "usage");
      await fill("[data-e2e=vlast]", "pâture d'été");
      await app.click("[data-testid=gis-sketch-keep]");
      s = await sk();
      const props = s.items[area?.i ?? 0]?.props;
      check(
        props?.name === "Alpage des Chéserys" && props.usage === "pâture d'été",
        `its attributes kept from the card (${n} rows; ${JSON.stringify(props)})`,
      );
      const cardName = await app.js<string>(`document.querySelector("[data-testid=gis-card] h3")?.textContent ?? ""`);
      check(cardName === "Alpage des Chéserys", `its card titled by its new name (« ${cardName} »)`);
      await shot("attributes");

      // 7 — undo; delete the point; undo again
      await app.step("7 · annuler, supprimer");
      await app.click("[data-testid=gis-sketch-undo]");
      s = await sk();
      check(s.items[area?.i ?? 0]?.props.usage === undefined, "⟲: the attributes back as they were");
      await app.click("[data-testid=gis-sketch-undo]");
      s = await sk();
      check(
        s.items.length === 3 && gap(s.items[area?.i ?? 0]?.pts[0], { lat: v0[1]!, lon: v0[0]! }) < 0.001,
        "⟲ again: the vertex back where it was (the change before)",
      );
      // (the point selected by a click on it, then deleted by its card)
      await clickAt(P);
      const pointSel = await app.js<string | null>("__bh.gis.state().selected?.id ?? null");
      check(pointSel === "sketch/g#0", `the point selected by a click on it (${pointSel})`);
      await app.click("[data-testid=gis-sketch-delete]");
      check((await sk()).items.length === 2, "deleted from its card (2 left)");
      await app.click("[data-testid=gis-sketch-undo]");
      s = await sk();
      check(s.items.length === 3 && s.items[0]!.kind === "point", "⟲: the point back");
      // (the final sketches: the area's vertex moved and attributes set again, through the handle — the card was seen above)
      await app.js(`__bh.gis.moveVertex(${area?.i ?? 2}, 0, ${MOVE_TO.lat}, ${MOVE_TO.lon})`);
      await app.js(`__bh.gis.sketchProps(${area?.i ?? 2}, { name: "Alpage des Chéserys", usage: "pâture d'été" })`);
      s = await sk();
      results.final = s.items;

      // 8 — exported by ⤓ (two downloads), read here; chosen again in the panel
      await app.step("8 · export, relecture");
      await app.cdp.send("Page.setDownloadBehavior", { behavior: "allow", downloadPath: DL });
      const tagged = await app.js<boolean>(`(() => { const r = document.querySelector('[data-testid="gis-layer-Mes croquis"]');
        const b = r?.closest(".gis-layer")?.querySelector("[data-testid=gis-export-btn]"); b?.setAttribute("data-e2e", "export"); return !!b; })()`);
      check(tagged, "« Mes croquis » listed with its ⤓");
      await app.click("[data-e2e=export]");
      await app.click("[data-testid=gis-export-geojson]");
      await app.click("[data-testid=gis-export-kml]");
      const files = { gj: resolve(DL, "Mes croquis.geojson"), kml: resolve(DL, "Mes croquis.kml") };
      for (let i = 0; i < 50 && !(existsSync(files.gj) && existsSync(files.kml)); i++) await Bun.sleep(200);
      check(existsSync(files.gj) && existsSync(files.kml), "two files downloaded: Mes croquis.geojson and .kml");
      const mine = s.items.flatMap((x) => x.pts);
      const gjText = existsSync(files.gj) ? readFileSync(files.gj, "utf8") : "{}";
      const kmlText = existsSync(files.kml) ? readFileSync(files.kml, "utf8") : "";
      const gGj = worstGap(gjVertices(gjText), mine);
      const gKml = worstGap(kmlVertices(kmlText), mine);
      check(
        gGj < 0.01 && gKml < 0.01,
        `their vertices those drawn (GeoJSON ${gGj.toExponential(1)} m, KML ${gKml.toExponential(1)} m; ≤ 1 cm)`,
      );
      check(gjText.includes("pâture d'été") && kmlText.includes("pâture d'été"), "the attributes in both files");
      results.export = { geojsonBytes: gjText.length, kmlBytes: kmlText.length, gapGeojsonM: gGj, gapKmlM: gKml };
      const doc = await app.cdp.send<{ root: { nodeId: number } }>("DOM.getDocument", { depth: 0 });
      const { nodeId } = await app.cdp.send<{ nodeId: number }>("DOM.querySelector", {
        nodeId: doc.root.nodeId,
        selector: "[data-testid=gis-file]",
      });
      await app.cdp.send("DOM.setFileInputFiles", { nodeId, files: [files.gj, files.kml] });
      await app
        .waitFor(`(__bh.gis.sources().filter((s) => s.id !== "sketch" && s.state === "ready").length >= 2 ? 1 : 0)`, 15_000)
        .catch(() => null);
      const back = await app.js<{ title: string; kind: string; text: string }[]>(
        `__bh.gis.sources().filter((s) => s.id !== "sketch").map((s) => ({ title: s.title, kind: s.kind,
          text: __bh.gis.exportLayer(__bh.gis.layers(s.id).find((l) => l.features)?.id ?? "", "geojson")?.text ?? "{}" }))`,
      );
      for (const b of back) {
        const gb = worstGap(gjVertices(b.text), mine);
        check(
          gb < 0.01,
          `« ${b.title} » chosen again in the panel (${b.kind}): its features' vertices those drawn (${gb.toExponential(1)} m)`,
        );
      }
      check(back.length === 2, `both files read back (${back.length})`);
      await shot("exported-read-back");

      // 9 — reloaded: the sketches back
      await app.step("9 · rechargement");
      await app.js("__bh.gis.flush()");
      await app.load(HASH);
      await app.js(`(() => { Object.assign(__bh.settings, { ship: false, earthPipeline: "raster" }); return 1; })()`);
      await app.waitFor(`(__bh.gis.sketch().items.length >= 3 ? 1 : 0)`, 20_000).catch(() => null);
      const again = await sk();
      const gR = worstGap(
        again.items.flatMap((x) => x.pts),
        mine,
      );
      check(
        again.items.length === 3 && gR === 0 && again.items[2]?.props.usage === "pâture d'été",
        `the sketches back after the reload (${again.items.length}, gap ${gR} m, attributes kept)`,
      );
      await app.js("__bh.gis.open()");
      await app.js(SETUP);
      await app.js(`__bh.gis.look(${JSON.stringify(FROM)}, ${JSON.stringify(AIM)})`);
      await ground("après rechargement");
      await shot("reloaded");
    } finally {
      results.problems = problems;
      results.seconds = Math.round((Date.now() - t0) / 1000);
      await Bun.write(`${OUT}/results.json`, JSON.stringify(results, null, 2));
      await app.quit();
    }
    console.log(`  ${problems.length ? `${problems.length} FAILED` : "all ok"} in ${Math.round((Date.now() - t0) / 1000)} s`);
    expect(problems).toEqual([]);
  },
  600_000,
);
