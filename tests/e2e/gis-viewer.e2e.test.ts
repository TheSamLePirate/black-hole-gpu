import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { startGisFixture } from "./lib/gis-fixture";
import { readPng } from "./lib/png";

// The GIS viewer's lot G1 seen in the browser (docs/PLAN-GIS-VIEWER-AAA.md §9, `__bh.gis` — docs/BH-API.md): refused with a
// craft out, opened in the free camera once it is stowed; the witness WMS (tests/e2e/lib/gis-fixture.ts) read directly (CORS),
// its Lambert-93 layer said not drawable; the Chamonix KML read, its church found and selected in the SIG panel (tree, card);
// « Aller à » frames the free camera over Chamonix above the relief, the KML's points drawn as 3D marks; the Atlas's 2D map
// draws the WMS's red asymmetric crosses and the KML's orange path; the project survives a reload (IndexedDB); the WMS's
// GetFeatureInfo answers. Steps: 1 refusal then open · 2 WMS · 3 KML + panel · 4 « Aller à » · 5 Atlas 2D · 6 reload · 7 info.
// Shots in remote-results/gis-viewer/. Each failed check is collected (the test goes on) and said at the end.
// Duration: ~1.5 min on the M1 Max (5 Dec 2026: 74 s; kerr-mini not timed).
// Done when: the WMS's GetFeatureInfo read after the reload.
afterAll(stopServer);

const OUT = "remote-results/gis-viewer";
const HASH = "scene=game:artemis";
const CHAMONIX = { lat: 45.885, lon: 6.87 };

test.skipIf(!E2E)(
  "the GIS viewer (G1): WMS and KML added, panel, « Aller à » over Chamonix, the Atlas's 2D map, kept across a reload, GetFeatureInfo",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const problems: string[] = [];
    const check = (ok: boolean, what: string) => {
      console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`);
      if (!ok) problems.push(what);
      return ok;
    };
    const w = startGisFixture({ cors: true });
    console.log(`  witness service: ${w.url}`);
    const app = await App.boot({ width: 1440, height: 900, hash: HASH, tiles: true });
    app.steps([
      "1 · refusé avec un appareil, ouvert sans",
      "2 · le WMS témoin",
      "3 · le KML et le panneau SIG",
      "4 · « Aller à » Chamonix",
      "5 · la carte 2D de l'Atlas",
      "6 · rechargement (IndexedDB)",
      "7 · GetFeatureInfo",
    ]);
    try {
      // ---------------------------------------------------------------- 1
      await app.step("1 · refusé avec un appareil, ouvert sans");
      const ship0 = await app.js<boolean>("!!__bh.settings.ship");
      if (!ship0) await app.js("(__bh.settings.ship = true, __bh.touch(), true)");
      const refusal = await app.js<string | null>("__bh.gis.open()");
      console.log(`  craft out (ship at boot ${ship0}): open() → ${JSON.stringify(refusal)}`);
      check(typeof refusal === "string" && /K/.test(refusal), "open() refused with a craft out, naming K");
      await app.js(`(() => { Object.assign(__bh.settings, { ship: false, earthPipeline: "raster", dof: false, motionBlur: 0 });
        __bh.renderer.debugSkipShip = true; __bh.game.setDate("2026-07-10T10:00:00Z"); __bh.touch(); return 1; })()`);
      const opened = await app.js<string | null>("__bh.gis.open()");
      check(opened === null, `open() in the free camera without a craft → ${JSON.stringify(opened)}`);
      check(await app.js<boolean>(`!!document.querySelector("[data-testid=gis-panel]:not([hidden])")`), "the SIG panel shown");
      await app.stepDone(`refus ${refusal ? "dit" : "absent"}, ouvert ${opened === null}`, !!refusal && opened === null);

      // ---------------------------------------------------------------- 2
      await app.step("2 · le WMS témoin");
      const wms = await app.js<{ id: string; kind: string; state: string; access: string; error: string | null; notes: string[] }>(
        `__bh.gis.add(${JSON.stringify(`${w.url}/wms?SERVICE=WMS&REQUEST=GetCapabilities`)})`,
      );
      console.log(`  add(wms) → ${JSON.stringify(wms)}`);
      check(wms.state === "ready", `WMS state ready (${wms.state}${wms.error ? `: ${wms.error}` : ""})`);
      check(wms.access === "direct", `WMS read directly (${wms.access})`);
      check(
        wms.notes.some((n) => /lambert/i.test(n)),
        `the Lambert-93 layer said not drawable in the notes (${JSON.stringify(wms.notes)})`,
      );
      const wmsLayers = await app.js<{ id: string; name: string; image: boolean; queryable: boolean; visible: boolean }[]>(
        `__bh.gis.layers(${JSON.stringify(wms.id)})`,
      );
      console.log(
        `  layers: ${wmsLayers.map((l) => `${l.name || "(group)"}[${l.image ? "img" : "-"}${l.queryable ? ",q" : ""}${l.visible ? ",on" : ""}]`).join(" ")}`,
      );
      const controle = wmsLayers.find((l) => l.name === "controle");
      check(!!controle?.image && !!controle.queryable, "« controle » drawable and queryable");
      check(!!wmsLayers.find((l) => l.name === "geo")?.image, "« geo » (EPSG:4326 only) drawable");
      check(wmsLayers.find((l) => l.name === "lambert")?.image === false, "« lambert » not drawable");
      await app.stepDone(`${wms.state}, ${wms.access}, ${wmsLayers.length} couches`, wms.state === "ready");

      // ---------------------------------------------------------------- 3
      await app.step("3 · le KML et le panneau SIG");
      const kml = await app.js<{ id: string; kind: string; state: string; error: string | null; notes: string[] }>(
        `__bh.gis.add(${JSON.stringify(`${w.url}/rando.kml`)})`,
      );
      console.log(`  add(kml) → ${JSON.stringify(kml)}`);
      check(kml.state === "ready" && kml.kind === "kml", `KML ready (${kml.kind} ${kml.state}${kml.error ? `: ${kml.error}` : ""})`);
      const found = await app.js<{ id: string; name: string; type: string; at: [number, number] | null }[]>(`__bh.gis.find("église")`);
      console.log(`  find("église") → ${JSON.stringify(found)}`);
      const church = found.find((f) => /Église de Chamonix/.test(f.name));
      check(
        !!church &&
          church.type === "Point" &&
          !!church.at &&
          Math.abs(church.at[0] - 45.9237) < 1e-4 &&
          Math.abs(church.at[1] - 6.8694) < 1e-4,
        "the church found, a Point at 45.9237, 6.8694",
      );
      const all = await app.js<{ name: string; type: string }[]>(`__bh.gis.find("")`);
      console.log(`  every feature: ${all.map((f) => `${f.name}(${f.type})`).join(", ")}`);
      check(all.length >= 4, `the KML's 4 placemarks found (${all.length})`);
      // the panel: both sources unfolded down to the features (real clicks on its ▸)
      for (const sid of [wms.id, kml.id])
        for (let k = 0; k < 5; k++) {
          const marked = await app.js<boolean>(`(() => {
            document.querySelectorAll("[data-e2e=fold]").forEach((e) => e.removeAttribute("data-e2e"));
            const b = [...document.querySelectorAll('[data-testid="gis-source-${sid}"] .gis-fold')].find((e) => e.textContent.trim() === "▸");
            if (!b) return false; b.setAttribute("data-e2e", "fold"); return true; })()`);
          if (!marked) break;
          await app.click("[data-e2e=fold]");
          await Bun.sleep(150);
        }
      const tree = await app.js<{ sources: number; layers: number; features: number; notes: string }>(`(() => ({
        sources: document.querySelectorAll("[data-testid^=gis-source-]:not([data-testid=gis-source-vis])").length,
        layers: document.querySelectorAll("[data-testid^=gis-layer-]").length,
        features: document.querySelectorAll("[data-testid=gis-feature]").length,
        notes: document.querySelector(".gis-notes summary")?.textContent ?? "" }))()`);
      console.log(`  panel tree: ${JSON.stringify(tree)}`);
      check(tree.sources === 2, `two sources in the tree (${tree.sources})`);
      check(tree.features >= 4, `the KML's features listed in the tree (${tree.features})`);
      await app.snap(`${OUT}/03a-panel-tree.png`);
      // the filter, then a real click on the church's row → its card
      await app.js(
        `(() => { const i = document.querySelector("[data-testid=gis-filter]"); i.value = "église"; i.dispatchEvent(new Event("input", { bubbles: true })); return 1; })()`,
      );
      await Bun.sleep(200);
      const rows = await app.js<number>(`document.querySelectorAll("[data-testid=gis-feature]").length`);
      check(rows === 1, `the filter « église » lists one row (${rows})`);
      if (rows >= 1) await app.click("[data-testid=gis-feature] .gis-pick");
      else if (church) await app.js(`__bh.gis.select(${JSON.stringify(church.id)})`);
      await Bun.sleep(200);
      const card = await app.js<string | null>(`document.querySelector("[data-testid=gis-card]:not([hidden])")?.innerText ?? null`);
      console.log(`  card: ${JSON.stringify(card)}`);
      check(!!card && /Église de Chamonix/.test(card) && /CP1/.test(card), "the card shows the church, its ref CP1");
      const sel = await app.js<{ name: string } | null>(`__bh.gis.state().selected`);
      check(sel?.name === "Église de Chamonix", `state().selected is the church (${sel?.name})`);
      await app.snap(`${OUT}/03b-panel-card.png`);
      await app.js(
        `(() => { const i = document.querySelector("[data-testid=gis-filter]"); i.value = ""; i.dispatchEvent(new Event("input", { bubbles: true })); return 1; })()`,
      );
      await app.stepDone(`${all.length} objets, église ${church ? "trouvée" : "absente"}, fiche ${card ? "montrée" : "absente"}`, !!card);

      // ---------------------------------------------------------------- 4
      await app.step("4 · « Aller à » Chamonix");
      const go = await app.js<string | null>(`__bh.gis.goto(${JSON.stringify(kml.id)})`);
      check(go === null, `goto(kml) → ${JSON.stringify(go)}`);
      // (the panel closed for the view's shot: its layers stay shown)
      await app.js("__bh.gis.open(false)");
      const ready = `(() => { const r = __bh.renderer, sc = r.earthScenery.stats(); __bh.touch();
        return r.earthMaps.tier === "high" && r.earthTiles.pending === 0 && r.earthTiles.orthoPending === 0 && !r.earthSurface.pending
          && (sc.status === "ready" || sc.status === "altitude") && !sc.pending; })()`;
      // (the scenery's « altitude »: none built so high — the framing puts the camera some 10 km over the valley)
      const inData = await app.waitProgress(ready, "Chamonix's ground under the framed camera", { stallMs: 30_000, maxMs: 60_000 }).then(
        () => true,
        (e) => (console.log(`  (not in: ${String(e).slice(0, 300)})`), false),
      );
      if (!inData)
        console.log(
          `  what was missing: ${JSON.stringify(
            await app.js(`(() => { const r = __bh.renderer, sc = r.earthScenery.stats();
            return { tier: r.earthMaps.tier, pending: r.earthTiles.pending, orthoPending: r.earthTiles.orthoPending,
              surfacePending: r.earthSurface?.pending ?? "?", scenery: sc.status, sceneryPending: sc.pending }; })()`),
          )}`,
        );
      check(inData, "Chamonix's tiles and scenery in within 60 s");
      await app.settled(60_000);
      await app.js("(__bh.freeze(true), true)");
      await Bun.sleep(3000);
      const cam = await app.js<{
        geo: { lat: number; lon: number; alt: number } | null;
        relief: number | null;
        marks: number;
        mount: string;
        pipe: string;
      }>(`(() => {
        const g = __bh.camera.viewController().geoNow();
        return { geo: g && { lat: g.lat, lon: g.lon, alt: g.alt }, relief: g ? __bh.relief("earth", g.lat, g.lon) : null,
          marks: __bh.gis.state().marks, mount: __bh.settings.shipMount, pipe: __bh.renderer.earthPipelineNow?.(__bh.settings) ?? "?" }; })()`);
      const km = cam.geo
        ? Math.hypot(
            (cam.geo.lat - CHAMONIX.lat) * 111.32,
            (cam.geo.lon - CHAMONIX.lon) * 111.32 * Math.cos((CHAMONIX.lat * Math.PI) / 180),
          )
        : null;
      // (geoNow's alt is over the sea; the relief over the ellipsoid; N ≈ +51 m at Chamonix — EGM2008)
      const agl = cam.geo && cam.relief !== null ? cam.geo.alt + 51 - cam.relief : null;
      console.log(
        `  camera: ${JSON.stringify(cam)} — ${km?.toFixed(1)} km from Chamonix's box centre, ~${agl?.toFixed(0)} m over the relief under it`,
      );
      check(km !== null && km < 15, `the camera within 15 km of Chamonix (${km?.toFixed(1)} km)`);
      check(agl !== null && agl > 100, `the camera above the relief (~${agl?.toFixed(0)} m)`);
      check(cam.marks >= 2, `the KML's points drawn as 3D marks (${cam.marks})`);
      await app.shot(`${OUT}/04-goto-chamonix-3d.png`);
      await app.js("(__bh.freeze(false), true)");
      await app.stepDone(
        `${km?.toFixed(1)} km, ~${agl?.toFixed(0)} m sol, ${cam.marks} marques`,
        km !== null && km < 15 && (agl ?? 0) > 100,
      );

      // ---------------------------------------------------------------- 5
      await app.step("5 · la carte 2D de l'Atlas");
      await app.js(`(__bh.gis.show(${JSON.stringify(controle?.id ?? "")}, true), true)`);
      const shown = await app.js<{ id: string; kind: string }[]>("__bh.gis.state().visible");
      console.log(`  shown: ${JSON.stringify(shown)}`);
      check(
        shown.some((v) => v.id === controle?.id),
        "« controle » shown",
      );
      await app.js("__bh.gis.open()");
      const getMap0 = w.seen.get("GETMAP") ?? 0;
      await app.click("[data-testid=gis-map]");
      await app.waitOptional(`!!document.querySelector("[data-testid=atlas]")`, 5_000);
      check(await app.js<boolean>(`!!document.querySelector("[data-testid=atlas]")`), "« 2D map » opened the Atlas");
      const tilesIn = async (label: string) => {
        // (the WMS's GetMap requests settled: none new for 1.5 s, 20 s at most)
        let last = -1,
          still = 0;
        for (let k = 0; k < 40 && still < 3; k++) {
          await Bun.sleep(500);
          const n = w.seen.get("GETMAP") ?? 0;
          still = n === last ? still + 1 : 0;
          last = n;
        }
        console.log(`  ${label}: ${last - getMap0} GetMap asked of the witness so far`);
        return last - getMap0;
      };
      await tilesIn("2D map from the panel");
      const inks = async (file: string) => {
        const r = await app.js<{ x: number; y: number; w: number; h: number; iw: number } | null>(`(() => {
          const c = document.querySelector("[data-testid=atlas] .at-map canvas"); if (!c) return null;
          const b = c.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height, iw: innerWidth }; })()`);
        await app.snap(file);
        if (!r) return { red: 0, orange: 0, eastArm: 0 };
        const p = readPng(new Uint8Array(await Bun.file(file).arrayBuffer()));
        let red = 0,
          orange = 0,
          eastArm = 0;
        const s = p.width / r.iw;
        // (the longest red run along a row: the cross's long arm east — 9 px past its 1 px west —, its orientation's witness)
        for (let y = Math.floor(r.y * s); y < Math.min(p.height, (r.y + r.h) * s); y++) {
          let runLen = 0;
          for (let x = Math.floor(r.x * s); x < Math.min(p.width, (r.x + r.w) * s); x++) {
            const i = (y * p.width + x) * p.channels;
            const R = p.data[i]!,
              G = p.data[i + 1]!,
              B = p.data[i + 2]!;
            if (R > 200 && G < 70 && B < 70) {
              red++;
              eastArm = Math.max(eastArm, ++runLen);
            } else runLen = 0;
            if (R > 220 && G > 130 && G < 195 && B < 60) orange++;
          }
        }
        console.log(
          `  ${file}: map ${Math.round(r.w)}×${Math.round(r.h)} px — red (the crosses) ${red} px, longest red row ${eastArm} px, orange (the path) ${orange} px`,
        );
        return { red, orange, eastArm };
      };
      const fromPanel = await inks(`${OUT}/05a-atlas-from-panel.png`);
      // (the « 2D map » frames what is drawn — the KML over Chamonix, the WMS's « controle » —, not the WMS's world-wide root group
      // (9d3d9145e, service.ts shownBox): the path seen at once)
      check(fromPanel.orange > 20, `« 2D map » frames Chamonix: the KML's path seen at once (${fromPanel.orange} orange px)`);
      // (the same Atlas brought on the camera's place — Chamonix — by its « ◎ Where I am » (z 8 at least), then its « + »)
      await app.click("[data-testid=atlas-here]");
      await Bun.sleep(2000);
      await app.js(`(document.querySelector("[data-testid=atlas] .at-tools .at-tool")?.setAttribute("data-e2e", "zoom-in"), true)`);
      for (let k = 0; k < 4; k++) {
        await app.click("[data-e2e=zoom-in]");
        await Bun.sleep(400);
      }
      await tilesIn("2D map zoomed on Chamonix");
      const zoomed0 = await inks(`${OUT}/05b-atlas-chamonix-zoomed.png`);
      // (the KML's points sit on the WMS's control points — its summit's marker and label over the cross, the Atlas's own Mont Blanc
      // too: the KML hidden for the crosses' count, the camera framed on the church — CP1 — and the Atlas brought there; the KML
      // shown again after)
      const kmlRoot = await app.js<string>(`__bh.gis.layers(${JSON.stringify(kml.id)}).find((l) => l.parent === null)?.id ?? ""`);
      await app.js(`(__bh.gis.show(${JSON.stringify(kmlRoot)}, false), true)`);
      const go2 = church ? await app.js<string | null>(`__bh.gis.goto(${JSON.stringify(church.id)})`) : "no church";
      console.log(`  goto(church) → ${JSON.stringify(go2)}`);
      await Bun.sleep(800);
      await app.click("[data-testid=atlas-here]");
      await Bun.sleep(1500);
      await tilesIn("2D map on the church");
      const bare = await inks(`${OUT}/05c-atlas-chamonix-wms-alone.png`);
      await app.js(`(__bh.gis.show(${JSON.stringify(kmlRoot)}, true), true)`);
      const zoomed = { red: Math.max(zoomed0.red, bare.red), orange: zoomed0.orange };
      check(Math.max(fromPanel.red, zoomed.red) >= 8, `the WMS's red crosses drawn on the 2D map (${fromPanel.red} / ${zoomed.red} px)`);
      check(bare.eastArm >= 8, `the church's cross with its long arm along a row (east-west: axes not swapped) — ${bare.eastArm} px`);
      check(
        Math.max(fromPanel.orange, zoomed.orange) > 20,
        `the KML's orange path drawn on the 2D map (${fromPanel.orange} / ${zoomed.orange} px)`,
      );
      check((w.seen.get("GETMAP") ?? 0) > getMap0, `the 2D map asked the witness for tiles (${(w.seen.get("GETMAP") ?? 0) - getMap0})`);
      await app.press("Escape", "Escape");
      await app.stepDone(`rouge ${fromPanel.red}/${zoomed.red} px, orange ${fromPanel.orange}/${zoomed.orange} px`, bare.eastArm >= 8);

      // ---------------------------------------------------------------- 6
      await app.step("6 · rechargement (IndexedDB)");
      await app.js("__bh.gis.flush()");
      await app.load(HASH);
      // (the project read back asynchronously at the start: waited on, 15 s at most)
      await app.waitOptional(`__bh.gis.state().sources.length >= 2`, 15_000);
      const after = await app.js<{ sources: { id: string; kind: string; state: string; error?: string }[]; visible: { id: string }[] }>(
        "__bh.gis.state()",
      );
      console.log(`  after the reload: ${JSON.stringify({ sources: after.sources, visible: after.visible })}`);
      const back = (id: string) => after.sources.find((s) => s.id === id);
      check(back(wms.id)?.state === "ready", `the WMS back after the reload (${back(wms.id)?.state ?? "absent"})`);
      check(
        back(kml.id)?.state === "ready",
        `the KML back after the reload (${back(kml.id)?.state ?? "absent"}${back(kml.id)?.error ? `: ${back(kml.id)?.error}` : ""})`,
      );
      check(
        after.visible.some((v) => v.id === controle?.id),
        "« controle » still shown after the reload",
      );
      const n2 = await app.js<number>(`__bh.gis.find("").length`);
      check(n2 >= 4, `the KML's features parsed again (${n2})`);
      await app.stepDone(`${after.sources.length} sources, ${n2} objets`, after.sources.length >= 2);

      // ---------------------------------------------------------------- 7
      await app.step("7 · GetFeatureInfo");
      const info = await app
        .js<string>(`__bh.gis.info(${JSON.stringify(controle?.id ?? "")}, 45.9237, 6.8694)`)
        .catch((e) => `ERROR ${String(e).slice(0, 200)}`);
      console.log(`  info(controle, church) → ${JSON.stringify(info)}`);
      check(/layer=controle/.test(info) && /pixel=/.test(info), "GetFeatureInfo answered by the witness");
      await app.stepDone(info.split("\n")[0] ?? "", /layer=controle/.test(info));
    } finally {
      console.log(`  witness requests: ${JSON.stringify(Object.fromEntries(w.seen))}`);
      app.close();
      w.stop();
    }
    if (problems.length) console.log(`  ${problems.length} check(s) failed:\n    - ${problems.join("\n    - ")}`);
    expect(problems).toEqual([]);
  },
  420_000,
);
