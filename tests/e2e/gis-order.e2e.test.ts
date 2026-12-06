import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { startGisFixture } from "./lib/gis-fixture";
import { readPng } from "./lib/png";

// E1 of docs/PLAN-GIS-VIEWER-AAA.md §10 — the GIS's order and transparency, driven by the real mouse and keyboard (CDP). Two
// XYZ layers of one colour each (red, blue: the witness service tests/e2e/lib/gis-fixture.ts, on this machine) and a green
// GeoJSON area over the west half of the view; the camera over Chamonix looking north, the area's edge (6.87° E) down the
// middle. The colour seen inside the area (left) and outside (right) says which layer is on top.
// Steps: 1 boot · 2 three layers, the « Order » tab (top first: green, blue, red; witness A/A: the same view twice) · 3 red
// dragged by its grip to the top (red on both sides) · 4 Alt+↓ on its row (green inside, red outside) · 5 the green area's
// opacity at half by its slider (inside: red and green mixed) · 6 the whole GIS's opacity at 0 (the view as without the GIS),
// back to 100 · 7 red's eye off (blue outside), blue alone (◎), blue taken out (✕), the others shown again · 8 the page
// reloaded: the same order, the same colours. Done when the order and the colours come back after the reload.
// Shots in remote-results/gis-order/; results.json. Duration: about 2 min.
afterAll(stopServer);

const OUT = "remote-results/gis-order";
const HASH = "scene=game:artemis";
const FROM = { lat: 45.9, lon: 6.87, agl: 2500 };
const AIM = { lat: 45.935, lon: 6.87, agl: 0 };
const AREA = {
  type: "FeatureCollection",
  features: [
    {
      type: "Feature",
      properties: { name: "Zone verte", fill: "#22cc44", "fill-opacity": 1, stroke: "#22cc44", "stroke-width": 1 },
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [6.4, 45.8],
            [6.87, 45.8],
            [6.87, 46.2],
            [6.4, 46.2],
            [6.4, 45.8],
          ],
        ],
      },
    },
  ],
};

type Colour = "red" | "green" | "blue" | "mixed-rg" | "other";

test.skipIf(!E2E)(
  "GIS order and transparency (E1): dragged, by keyboard, opacities, eye, solo, removed, kept after a reload",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const problems: string[] = [];
    const check = (ok: boolean, what: string) => {
      console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`);
      if (!ok) problems.push(what);
      return ok;
    };
    const w = startGisFixture({ cors: true });
    const app = await App.boot({ width: 1440, height: 900, hash: HASH, tiles: true });
    app.steps([
      "1 · démarrage",
      "2 · trois couches, l'onglet Ordre",
      "3 · rouge glissé en haut",
      "4 · Alt+↓",
      "5 · opacité de la zone",
      "6 · opacité du SIG",
      "7 · œil, solo, retrait",
      "8 · rechargement",
    ]);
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
    /** a shot of the settled view; the colours inside the area (left) and outside (right), each a 60 px box's mean */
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
            s[0]! += P.data[i]!;
            s[1]! += P.data[i + 1]!;
            s[2]! += P.data[i + 2]!;
            n++;
          }
        return s.map((v) => Math.round(v / n)) as [number, number, number];
      };
      const inside = mean(0.2, 0.75),
        outside = mean(0.6, 0.75);
      const r = { file, inside, outside, ci: classify(inside), co: classify(outside) };
      console.log(`  ${name}: inside ${r.ci} ${inside.join(",")} · outside ${r.co} ${outside.join(",")}`);
      return r;
    };
    const order = () => app.js<{ id: string; shown: boolean; opacity: number }[]>("__bh.gis.order()");
    const rowsTop = () => app.js<string[]>(`[...document.querySelectorAll("[data-testid=gis-panel] .gis-ord")].map((r) => r.dataset.id)`);
    const pt = (sel: string, fx = 0.5, fy = 0.5) =>
      app.js<{ x: number; y: number } | null>(`(() => { const e = document.querySelector(${JSON.stringify(sel)});
      if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.left + b.width * ${fx}, y: b.top + b.height * ${fy} }; })()`);
    /** a real drag from a point to another, in 8 steps */
    const drag = async (a: { x: number; y: number }, b: { x: number; y: number }) => {
      await app.mouse("move", a.x, a.y);
      await app.mouse("down", a.x, a.y);
      for (let k = 1; k <= 8; k++) await app.mouse("move", a.x + ((b.x - a.x) * k) / 8, a.y + ((b.y - a.y) * k) / 8);
      await app.mouse("up", b.x, b.y);
      await Bun.sleep(200);
    };
    /** a real click at a slider's fraction */
    const slide = async (sel: string, f: number) => {
      const b = await app.js<{ x: number; y: number; w: number } | null>(`(() => { const e = document.querySelector(${JSON.stringify(sel)});
      if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left, y: r.top + r.height / 2, w: r.width }; })()`);
      if (!b) return false;
      const x = b.x + 2 + (b.w - 4) * f;
      await app.mouse("move", x, b.y);
      await app.mouse("down", x, b.y);
      await app.mouse("up", x, b.y);
      await Bun.sleep(200);
      return true;
    };
    const row = (id: string) => `[data-testid=gis-panel] .gis-ord[data-id="${id}"]`;

    try {
      await app.step("1 · démarrage");
      await app.js(`(() => { Object.assign(__bh.settings, { ship: false, earthPipeline: "raster", dof: false, motionBlur: 0,
        weather: "fair", earthClouds: 0, earthGrassWind: 0 });
      __bh.game.setDate("2026-07-10T10:00:00Z"); __bh.touch(); return 1; })()`);
      await app.js(`(() => { try { localStorage.removeItem("gis.panel.v1"); } catch {} return 1; })()`);
      // (a project left by another run: emptied)
      await app.js(`(() => { for (const s of __bh.gis.state().sources) __bh.gis.remove(s.id); __bh.gis.globalOpacity(1); return 1; })()`);
      check((await app.js<string | null>("__bh.gis.open()")) === null, "the GIS opened in the free camera");
      check((await look()) === null, "the camera over Chamonix, looking north");
      await ground("Chamonix's ground");
      await look();
      await ground("Chamonix's ground (again)");
      const bare = await see("sans-sig");
      await app.stepDone(`sol ${bare.ci}/${bare.co}`, true);

      await app.step("2 · trois couches, l'onglet Ordre");
      const red = await app.js<{ id: string; state: string }>(`__bh.gis.add(${JSON.stringify(`${w.url}/xyz/230,40,40/{z}/{x}/{y}.png`)})`);
      const blue = await app.js<{ id: string; state: string }>(`__bh.gis.add(${JSON.stringify(`${w.url}/xyz/40,70,230/{z}/{x}/{y}.png`)})`);
      const green = await app.js<{ id: string; state: string }>(
        `__bh.gis.addFile("zone-verte.geojson", ${JSON.stringify(JSON.stringify(AREA))})`,
      );
      check(
        red.state === "ready" && blue.state === "ready" && green.state === "ready",
        `three sources read (${red.state}, ${blue.state}, ${green.state})`,
      );
      const L =
        await app.js<{ id: string; sourceId?: string; image: boolean; features: number | null; parent: string | null }[]>(
          "__bh.gis.layers()",
        );
      const layerOf = (sid: string) => L.find((l) => l.id.startsWith(`${sid}/`) && l.parent === null)!.id;
      const R = layerOf(red.id),
        B = layerOf(blue.id),
        G = layerOf(green.id);
      await app.click("[data-testid=gis-tab-order]");
      const r0 = await rowsTop();
      check(JSON.stringify(r0) === JSON.stringify([G, B, R]), `the « Order » tab lists green, blue, red top first (${r0.length} rows)`);
      await look();
      const s2 = await see("vert-bleu-rouge");
      check(s2.ci === "green" && s2.co === "blue", `green over blue over red: inside ${s2.ci}, outside ${s2.co}`);
      // (witness A/A: the same view again — the same colours, the means within 6)
      const s2b = await see("temoin-AA");
      const dAA = Math.max(
        ...s2.inside.map((v, i) => Math.abs(v - s2b.inside[i]!)),
        ...s2.outside.map((v, i) => Math.abs(v - s2b.outside[i]!)),
      );
      check(dAA <= 6, `witness A/A: the same view twice differs by ${dAA} at most`);
      results.aa = dAA;
      await app.stepDone(`${s2.ci}/${s2.co}, A/A ${dAA}`, s2.ci === "green" && s2.co === "blue");

      await app.step("3 · rouge glissé en haut");
      const gripR = await pt(`${row(R)} [data-testid=gis-ord-grip]`);
      const topG = await pt(row(G), 0.5, 0.15);
      if (gripR && topG) await drag(gripR, { x: gripR.x, y: topG.y - 2 });
      const o3 = (await order()).map((x) => x.id);
      check(
        JSON.stringify(o3) === JSON.stringify([R, G, B]),
        `red dragged to the top: ${o3.map((id) => (id === R ? "red" : id === G ? "green" : "blue")).join(", ")}`,
      );
      const s3 = await see("rouge-en-haut");
      check(s3.ci === "red" && s3.co === "red", `red on top: inside ${s3.ci}, outside ${s3.co}`);
      await app.stepDone(`${s3.ci}/${s3.co}`, s3.ci === "red" && s3.co === "red");

      await app.step("4 · Alt+↓");
      await app.click(`${row(R)} .gis-name`);
      const focused = await app.js<string | null>(`document.activeElement?.dataset?.id ?? null`);
      check(focused === R, `red's row focused by a click (${focused === R})`);
      await app.press("ArrowDown", "ArrowDown", { alt: true });
      await Bun.sleep(200);
      const o4 = (await order()).map((x) => x.id);
      check(JSON.stringify(o4) === JSON.stringify([G, R, B]), `Alt+↓: green, red, blue (${o4.length})`);
      const stillFocused = await app.js<string | null>(`document.activeElement?.dataset?.id ?? null`);
      check(stillFocused === R, "its row keeps the focus once moved");
      const s4 = await see("alt-bas");
      check(s4.ci === "green" && s4.co === "red", `inside ${s4.ci}, outside ${s4.co}`);
      await app.stepDone(`${s4.ci}/${s4.co}`, s4.ci === "green" && s4.co === "red");

      await app.step("5 · opacité de la zone");
      await slide(`${row(G)} [data-testid=gis-ord-op]`, 0.5);
      const opG = (await order()).find((x) => x.id === G)?.opacity ?? -1;
      check(Math.abs(opG - 0.5) <= 0.06, `the green area's opacity by its slider: ${opG.toFixed(2)}`);
      const s5 = await see("zone-50");
      check(s5.ci === "mixed-rg" && s5.co === "red", `inside red and green mixed (${s5.inside.join(",")}), outside ${s5.co}`);
      await slide(`${row(G)} [data-testid=gis-ord-op]`, 1);
      await app.stepDone(`${s5.ci} ${s5.inside.join(",")}`, s5.ci === "mixed-rg");

      await app.step("6 · opacité du SIG");
      await slide("[data-testid=gis-global-op]", 0);
      const g0 = await app.js<number>("__bh.gis.globalOpacity()");
      check(g0 <= 0.02, `the whole GIS's opacity by its slider: ${g0.toFixed(2)}`);
      const s6 = await see("sig-0");
      const dBare = Math.max(
        ...s6.inside.map((v, i) => Math.abs(v - bare.inside[i]!)),
        ...s6.outside.map((v, i) => Math.abs(v - bare.outside[i]!)),
      );
      check(dBare <= 10, `at 0 the view is the one without the GIS (means within ${dBare})`);
      await slide("[data-testid=gis-global-op]", 1);
      check((await app.js<number>("__bh.gis.globalOpacity()")) >= 0.98, "back to 100 %");
      await app.stepDone(`écart au sol nu ${dBare}`, dBare <= 10);

      await app.step("7 · œil, solo, retrait");
      await app.click(`${row(R)} [data-testid=gis-ord-eye]`);
      const s7a = await see("rouge-cache");
      check(s7a.ci === "green" && s7a.co === "blue", `red's eye off: inside ${s7a.ci}, outside ${s7a.co}`);
      check((await rowsTop()).includes(R), "red stays in the list, hidden (its place kept)");
      await app.click(`${row(B)} [data-testid=gis-ord-solo]`);
      const s7b = await see("bleu-seul");
      check(s7b.ci === "blue" && s7b.co === "blue", `blue alone: inside ${s7b.ci}, outside ${s7b.co}`);
      await app.click(`${row(B)} [data-testid=gis-ord-remove]`);
      const r7 = await rowsTop();
      check(!r7.includes(B) && r7.length === 2, `blue taken out of the list (${r7.length} rows left), its source kept`);
      await app.click(`${row(G)} [data-testid=gis-ord-eye]`);
      await app.click(`${row(R)} [data-testid=gis-ord-eye]`);
      // (blue shown again by the Layers' API: on top, then down twice by the keyboard)
      await app.js(`(__bh.gis.show(${JSON.stringify(B)}, true), true)`);
      await app.click(`${row(B)} .gis-name`);
      await app.press("ArrowDown", "ArrowDown", { alt: true });
      await app.press("ArrowDown", "ArrowDown", { alt: true });
      const o7 = (await order()).map((x) => x.id);
      check(JSON.stringify(o7) === JSON.stringify([G, R, B]), `back to green, red, blue (${o7.length})`);
      const s7c = await see("retour");
      check(s7c.ci === "green" && s7c.co === "red", `inside ${s7c.ci}, outside ${s7c.co}`);
      await app.js("(__bh.gis.globalOpacity(0.9), true)");
      await app.stepDone(`${s7a.co} · ${s7b.co} · ${s7c.ci}/${s7c.co}`, s7c.ci === "green" && s7c.co === "red");

      await app.step("8 · rechargement");
      await app.js("__bh.gis.flush()");
      await app.load(HASH);
      await app.waitOptional(`__bh.gis.state().sources.filter((s) => s.state === "ready").length >= 3`, 15_000);
      await app.js(`(() => { Object.assign(__bh.settings, { ship: false, earthPipeline: "raster", dof: false, motionBlur: 0,
        weather: "fair", earthClouds: 0, earthGrassWind: 0 });
      __bh.game.setDate("2026-07-10T10:00:00Z"); __bh.touch(); return 1; })()`);
      await app.js("__bh.gis.open()");
      await look();
      await ground("Chamonix after the reload");
      await look();
      const o8 = (await order()).map((x) => x.id);
      check(JSON.stringify(o8) === JSON.stringify([G, R, B]), `the order kept after the reload: green, red, blue (${o8.length})`);
      const g8 = await app.js<number>("__bh.gis.globalOpacity()");
      check(Math.abs(g8 - 0.9) < 0.001, `the whole GIS's opacity kept (${g8})`);
      await app.click("[data-testid=gis-tab-order]");
      const r8 = await rowsTop();
      check(JSON.stringify(r8) === JSON.stringify([G, R, B]), "the « Order » tab lists them so");
      const s8 = await see("apres-rechargement");
      check(s8.ci === "green" && s8.co === "red", `after the reload: inside ${s8.ci}, outside ${s8.co}`);
      results.colours = { bare, s2, s3, s4, s5, s6, s7a, s7b, s7c, s8 };
      await app.stepDone(`${s8.ci}/${s8.co}`, s8.ci === "green" && s8.co === "red");
      await app.js(`(() => { for (const s of __bh.gis.state().sources) __bh.gis.remove(s.id); __bh.gis.globalOpacity(1); return 1; })()`);
    } finally {
      results.problems = problems;
      results.xyzTiles = w.seen.get("XYZ") ?? 0;
      await Bun.write(`${OUT}/results.json`, JSON.stringify(results, null, 1));
      w.stop();
      app.close();
    }
    console.log(problems.length ? `\n${problems.length} problem(s):\n  ${problems.join("\n  ")}` : "\nall good");
    expect(problems).toEqual([]);
  },
  600_000,
);

/** a box's mean colour named: one channel well over the others, red and green both over blue (a half-faded green over red) */
function classify([r, g, b]: [number, number, number]): Colour {
  const m = Math.max(r, g, b);
  if (m < 30) return "other";
  if (r > 1.6 * Math.max(g, b)) return "red";
  if (g > 1.4 * Math.max(r, b)) return "green";
  if (b > 1.6 * Math.max(r, g)) return "blue";
  if (Math.min(r, g) > 1.6 * b && Math.abs(r - g) < 0.45 * m) return "mixed-rg";
  return "other";
}
