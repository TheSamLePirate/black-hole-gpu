import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { zipWrite } from "../../src/gis/zip";
import { App, E2E, stopServer } from "./lib/app";
import { encodePng, KML_WITNESS, startGisFixture } from "./lib/gis-fixture";
import { readPng } from "./lib/png";

// The GIS viewer's lots G2, G3 and G4 seen in the browser (docs/PLAN-GIS-VIEWER-AAA.md §9, `__bh.gis` — docs/BH-API.md): the
// drape on the ground at Chamonix (the witness KML's zone, hole and path, the WMS's red asymmetric cross at the church, placed
// where the camera's own projection puts them); a real click on the zone in the view selects it (its card), one away from the
// features asks the queryable WMS (GetFeatureInfo in the card); the « gis drape » pass time read from the profiler; the Service
// Worker told the GIS rules (`gis-rules`, IndexedDB `kerr-sw` meta) and keeping the drawn GIS tiles (Cache API); a witness KMZ
// (icon and ground overlay in the archive, a NetworkLink in a Region to a smaller overlay) — the link idle from afar, ready
// close, the overlay drawn north up and not mirrored on the 2D map and in the drape; a trapped KMZ (`../../doc.kml`) refused
// with its reason; a GeoJSON (polygon with a hole, line, point with a height) shown and draped.
// Steps: 1 boot (SW) and open · 2 the drape at Chamonix · 3 clicks in the view · 4 the pass time · 5 the SW's GIS tiles ·
// 6 the KMZ (link, 3D, 2D) · 7 the trapped KMZ · 8 the GeoJSON.
// Shots in remote-results/gis-formats/. Each failed check is collected (the test goes on) and said at the end.
// Duration: ~3 min on the M1 Max (5 Dec 2026, first run; kerr-mini not timed).
// Done when: the GeoJSON draped and drawn on the 2D map.
afterAll(stopServer);

const OUT = "remote-results/gis-formats";
const HASH = "scene=game:artemis";

// the witness KMZ (lon/lat boxes east of Chamonix's valley)
const OVER = { n: 45.89, s: 45.86, e: 6.92, w: 6.88 }; // plan.png: blue band on top, red west half, green east half
const REGION = { n: 45.89, s: 45.86, e: 6.96, w: 6.93 }; // the NetworkLink's Region
const DETAIL = { n: 45.885, s: 45.865, e: 6.955, w: 6.935 }; // sub/detail.kml's overlay: yellow
const ICON_AT = [6.9, 45.895] as const;
// the GeoJSON
const GJ = { n: 45.93, s: 45.9, e: 7.0, w: 6.96 };

/** a picture w×h, its pixel's colour by (x, y) */
const picture = (w: number, h: number, px: (x: number, y: number) => [number, number, number, number]) => {
  const b = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) b.set(px(x, y), (y * w + x) * 4);
  return encodePng(w, h, b);
};

const DOC_KML = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>Témoin KMZ</name>
<Style id="ic"><IconStyle><scale>1.5</scale><Icon><href>files/icon.png</href></Icon></IconStyle></Style>
<Placemark><name>Repère à icône</name><styleUrl>#ic</styleUrl><Point><coordinates>${ICON_AT[0]},${ICON_AT[1]},0</coordinates></Point></Placemark>
<GroundOverlay><name>Plan témoin</name><drawOrder>1</drawOrder><Icon><href>files/plan.png</href></Icon>
<LatLonBox><north>${OVER.n}</north><south>${OVER.s}</south><east>${OVER.e}</east><west>${OVER.w}</west></LatLonBox></GroundOverlay>
<NetworkLink><name>Détail</name>
<Region><LatLonAltBox><north>${REGION.n}</north><south>${REGION.s}</south><east>${REGION.e}</east><west>${REGION.w}</west></LatLonAltBox>
<Lod><minLodPixels>128</minLodPixels></Lod></Region>
<Link><href>sub/detail.kml</href></Link></NetworkLink>
</Document></kml>`;
const DETAIL_KML = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>Détail</name>
<GroundOverlay><name>Détail témoin</name><drawOrder>2</drawOrder><Icon><href>detail.png</href></Icon>
<LatLonBox><north>${DETAIL.n}</north><south>${DETAIL.s}</south><east>${DETAIL.e}</east><west>${DETAIL.w}</west></LatLonBox></GroundOverlay>
</Document></kml>`;
const GEOJSON = JSON.stringify({
  type: "FeatureCollection",
  features: [
    {
      type: "Feature",
      properties: { name: "Parcelle trouée", stroke: "#00ffff", "stroke-width": 3, fill: "#ff00ff", "fill-opacity": 0.6 },
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [GJ.w, GJ.s],
            [GJ.e, GJ.s],
            [GJ.e, GJ.n],
            [GJ.w, GJ.n],
            [GJ.w, GJ.s],
          ],
          [
            [6.972, 45.91],
            [6.988, 45.91],
            [6.988, 45.92],
            [6.972, 45.92],
            [6.972, 45.91],
          ],
        ],
      },
    },
    {
      type: "Feature",
      properties: { name: "Ligne GeoJSON", stroke: "#00ffff", "stroke-width": 4 },
      geometry: {
        type: "LineString",
        coordinates: [
          [6.96, 45.895],
          [7.0, 45.895],
        ],
      },
    },
    { type: "Feature", properties: { title: "Point haut" }, geometry: { type: "Point", coordinates: [6.98, 45.935, 2600] } },
  ],
});

type Rgb = (r: number, g: number, b: number) => boolean;
const RED: Rgb = (r, g, b) => r > 170 && g < 90 && b < 90;
const GREEN: Rgb = (r, g, b) => g > 100 && r < 80 && b < 80;
const BLUE: Rgb = (r, g, b) => b > 150 && r < 90 && g < 110;
const YELLOW: Rgb = (r, g, b) => r > 190 && g > 190 && b < 90;
const MAGENTA: Rgb = (r, g, b) => r > 150 && b > 150 && g < 100;
const CYAN: Rgb = (r, g, b) => g > 170 && b > 170 && r < 100;
const ORANGE: Rgb = (r, g, b) => r > 200 && g > 110 && g < 200 && b < 70;

test.skipIf(!E2E)(
  "the GIS viewer (G2–G4): the drape at Chamonix, clicks in the view, the SW's GIS tiles, a KMZ (overlay, icon, Region link), a trapped KMZ, a GeoJSON",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const t0 = Date.now();
    const problems: string[] = [];
    const check = (ok: boolean, what: string) => {
      console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`);
      if (!ok) problems.push(what);
      return ok;
    };
    // the KMZ witnesses, built here (src/gis/zip.ts zipWrite)
    const enc = new TextEncoder();
    const icon = picture(16, 16, (x, y) => (x + y < 24 ? [255, 0, 255, 255] : [255, 255, 255, 255]));
    const plan = picture(64, 64, (x, y) => (y < 12 ? [0, 0, 255, 255] : x < 32 ? [255, 0, 0, 255] : [0, 200, 0, 255]));
    const detail = picture(32, 32, () => [255, 255, 0, 255]);
    const kmz = await zipWrite([
      { name: "doc.kml", data: enc.encode(DOC_KML), deflate: true },
      { name: "files/icon.png", data: icon },
      { name: "files/plan.png", data: plan },
      { name: "sub/detail.kml", data: enc.encode(DETAIL_KML), deflate: true },
      { name: "sub/detail.png", data: detail },
    ]);
    const trapped = await zipWrite([{ name: "../../doc.kml", data: enc.encode(KML_WITNESS), deflate: true }]);
    void KML_WITNESS;
    const w = startGisFixture({ cors: true });
    console.log(`  witness service: ${w.url}; KMZ ${kmz.length} B, trapped ${trapped.length} B`);
    const app = await App.boot({ width: 1440, height: 900, hash: HASH, tiles: true, sw: true });
    app.steps([
      "1 · démarrage (SW) et ouverture",
      "2 · le drapé à Chamonix",
      "3 · clics dans la vue",
      "4 · temps de la passe",
      "5 · tuiles SIG du service worker",
      "6 · le KMZ (lien, 3D, 2D)",
      "7 · le KMZ piégé",
      "8 · le GeoJSON",
    ]);
    // (a place on screen [CSS px] from the drape's own frame — the camera's place and axes as the pass gets them —, the ground there
    // from the relief; null behind the camera)
    await app.js(`(() => { window.__gisToScreen = (lat, lon, hOver) => {
      const F = __bh.renderer.gisDrape().frame; if (!F) return null;
      const A = 6378137, f = 1 / 298.257223563, e2 = f * (2 - f), D = Math.PI / 180;
      const cart = (la, lo, h) => { const s = Math.sin(la), c = Math.cos(la), N = A / Math.sqrt(1 - e2 * s * s);
        return [(N + h) * c * Math.cos(lo), (N + h) * c * Math.sin(lo), (N * (1 - e2) + h) * s]; };
      const p0 = cart(F.geo.lat, F.geo.lon, F.geo.h);
      const P = cart(lat * D, lon * D, hOver ?? __bh.relief("earth", lat, lon));
      const d = [P[0] - p0[0], P[1] - p0[1], P[2] - p0[2]];
      const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      const x = dot(d, F.right), y = dot(d, F.up), z = dot(d, F.fwd);
      if (z <= 0) return null;
      const c = [...document.querySelectorAll("canvas")].sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0];
      const r = c.getBoundingClientRect(), tan = Math.tan((F.fov * D) / 2), aspect = c.width / c.height;
      const fx = 0.5 + x / z / (tan * aspect) / 2, fy = 0.5 - y / z / tan / 2;
      return { x: r.left + fx * r.width, y: r.top + fy * r.height, fx, fy, dist: Math.hypot(...d) };
    }; return 1; })()`);
    type Pt = { x: number; y: number; fx: number; fy: number; dist: number } | null;
    const toScreen = (lat: number, lon: number) => app.js<Pt>(`window.__gisToScreen(${lat}, ${lon})`);
    /** pixels of a shot matching a colour inside a CSS rect: count and centroid [CSS px] */
    const count = async (file: string, rect: { x0: number; y0: number; x1: number; y1: number } | null, is: Rgb) => {
      const p = readPng(new Uint8Array(await Bun.file(file).arrayBuffer()));
      const iw = await app.js<number>("innerWidth");
      const s = p.width / iw;
      const R = rect ?? { x0: 0, y0: 0, x1: iw, y1: p.height / s };
      let n = 0,
        sx = 0,
        sy = 0;
      for (let y = Math.max(0, Math.floor(R.y0 * s)); y < Math.min(p.height, R.y1 * s); y++)
        for (let x = Math.max(0, Math.floor(R.x0 * s)); x < Math.min(p.width, R.x1 * s); x++) {
          const i = (y * p.width + x) * p.channels;
          if (is(p.data[i]!, p.data[i + 1]!, p.data[i + 2]!)) {
            n++;
            sx += x / s;
            sy += y / s;
          }
        }
      return { n, cx: n ? sx / n : Number.NaN, cy: n ? sy / n : Number.NaN };
    };
    /** a CSS rect cropped from a shot and enlarged ×k (nearest), written as a PNG */
    const crop = async (file: string, out: string, cx: number, cy: number, half: number, k: number) => {
      const p = readPng(new Uint8Array(await Bun.file(file).arrayBuffer()));
      const s = p.width / (await app.js<number>("innerWidth"));
      const x0 = Math.round((cx - half) * s),
        y0 = Math.round((cy - half) * s),
        n = Math.round(2 * half * s);
      const W = n * k;
      const b = new Uint8Array(W * W * 4);
      for (let y = 0; y < W; y++)
        for (let x = 0; x < W; x++) {
          const X = Math.min(p.width - 1, Math.max(0, x0 + Math.floor(x / k))),
            Y = Math.min(p.height - 1, Math.max(0, y0 + Math.floor(y / k)));
          const i = (Y * p.width + X) * p.channels;
          b.set([p.data[i]!, p.data[i + 1]!, p.data[i + 2]!, 255], (y * W + x) * 4);
        }
      await Bun.write(out, encodePng(W, W, b));
    };
    /** the CSS rect a lon/lat box covers on screen (its corners and mid-edges projected), grown by `pad` px */
    const boxOnScreen = async (B: { n: number; s: number; e: number; w: number }, pad = 8) => {
      const pts: Pt[] = [];
      for (const la of [B.s, (B.s + B.n) / 2, B.n]) for (const lo of [B.w, (B.w + B.e) / 2, B.e]) pts.push(await toScreen(la, lo));
      const ok = pts.filter((p): p is NonNullable<Pt> => !!p);
      if (ok.length < 9) return null;
      return {
        x0: Math.min(...ok.map((p) => p.x)) - pad,
        y0: Math.min(...ok.map((p) => p.y)) - pad,
        x1: Math.max(...ok.map((p) => p.x)) + pad,
        y1: Math.max(...ok.map((p) => p.y)) + pad,
      };
    };
    const ready = `(() => { const r = __bh.renderer, sc = r.earthScenery.stats(); __bh.touch();
      return r.earthMaps.tier === "high" && r.earthTiles.pending === 0 && r.earthTiles.orthoPending === 0 && !r.earthSurface.pending
        && (sc.status === "ready" || sc.status === "altitude") && !sc.pending; })()`;
    /** the ground under the framed camera in (60 s at most, what is missing said), the kernels settled */
    const groundIn = async (what: string) => {
      const ok = await app.waitProgress(ready, what, { stallMs: 30_000, maxMs: 60_000 }).then(
        () => true,
        (e) => (console.log(`  (not in: ${String(e).slice(0, 300)})`), false),
      );
      if (!ok)
        console.log(
          `  what was missing: ${JSON.stringify(
            await app.js(`(() => { const r = __bh.renderer, sc = r.earthScenery.stats();
            return { tier: r.earthMaps.tier, pending: r.earthTiles.pending, orthoPending: r.earthTiles.orthoPending,
              surfacePending: r.earthSurface?.pending ?? "?", scenery: sc.status, sceneryPending: sc.pending }; })()`),
          )}`,
        );
      check(ok, `${what} in within 60 s`);
      await app.settled(60_000);
    };
    /** the drape's pictures settled: none made for 1.5 s and no tile pending (20 s at most) */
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
      return app.js<Record<string, unknown> | null>("__bh.gis.state().drape");
    };
    const roots = (sid: string) =>
      app.js<string[]>(`__bh.gis.layers(${JSON.stringify(sid)}).filter((l) => l.parent === null).map((l) => l.id)`);
    const showSource = async (sid: string, on: boolean) => {
      for (const id of await roots(sid)) await app.js(`(__bh.gis.show(${JSON.stringify(id)}, ${on}), true)`);
    };
    /** the panel's « 2D map » pressed (a real click): the Atlas on what is shown; its map canvas's rect */
    const openMap = async () => {
      await app.js("__bh.gis.open()");
      await app.click("[data-testid=gis-map]");
      await app.waitOptional(`!!document.querySelector("[data-testid=atlas] .at-map canvas")`, 5_000);
      await Bun.sleep(2500);
      return app.js<{ x0: number; y0: number; x1: number; y1: number } | null>(`(() => {
        const c = document.querySelector("[data-testid=atlas] .at-map canvas"); if (!c) return null;
        const b = c.getBoundingClientRect(); return { x0: b.left, y0: b.top, x1: b.right, y1: b.bottom }; })()`);
    };
    const closeMap = async () => {
      const btn = await app.js<boolean>(`(() => { const b = document.querySelector("[data-testid=atlas] .k-modal-head button");
        if (!b) return false; b.setAttribute("data-e2e", "atlas-close"); return true; })()`);
      if (btn) await app.click("[data-e2e=atlas-close]");
      else await app.press("Escape", "Escape");
      await Bun.sleep(300);
      const paused = await app.js<boolean>(`document.body.classList.contains("paused")`);
      if (paused) console.log("  (the game paused after closing the Atlas)");
    };
    try {
      // ---------------------------------------------------------------- 1
      await app.step("1 · démarrage (SW) et ouverture");
      const sw = await app.js<boolean>("__bh.pwa.ready()");
      console.log(`  service worker controls the page: ${sw}`);
      // (the served bundle holds the drape's interpolated ground — groundAlong, the speckles' fix of 9d3d9145e)
      const fresh = await app.js<boolean>(`(async () => {
        const urls = performance.getEntriesByType("resource").map((e) => e.name).filter((u) => /\\.(js|wgsl)(\\?|$)/.test(u) && u.startsWith(location.origin));
        urls.push(...[...document.scripts].map((s) => s.src).filter(Boolean));
        for (const u of new Set(urls)) { try { if ((await (await fetch(u)).text()).includes("groundAlong")) return true; } catch {} }
        return false; })()`);
      check(fresh, "the served bundle holds the drape's groundAlong (the speckles' fix)");
      await app.js(`(() => { Object.assign(__bh.settings, { ship: false, earthPipeline: "raster", dof: false, motionBlur: 0 });
        __bh.renderer.debugSkipShip = true; __bh.game.setDate("2026-07-10T10:00:00Z"); __bh.touch(); return 1; })()`);
      const opened = await app.js<string | null>("__bh.gis.open()");
      check(opened === null, `open() in the free camera without a craft → ${JSON.stringify(opened)}`);
      await app.stepDone(`SW ${sw ? "actif" : "absent"}, bundle ${fresh ? "à jour" : "SANS groundAlong"}`, opened === null && fresh);

      // ---------------------------------------------------------------- 2
      await app.step("2 · le drapé à Chamonix");
      const wms = await app.js<{ id: string; state: string }>(
        `__bh.gis.add(${JSON.stringify(`${w.url}/wms?SERVICE=WMS&REQUEST=GetCapabilities`)})`,
      );
      const kml = await app.js<{ id: string; state: string }>(`__bh.gis.add(${JSON.stringify(`${w.url}/rando.kml`)})`);
      check(wms.state === "ready" && kml.state === "ready", `WMS ${wms.state}, KML ${kml.state}`);
      const controle = await app.js<string>(`__bh.gis.layers(${JSON.stringify(wms.id)}).find((l) => l.name === "controle")?.id ?? ""`);
      await app.js(`(__bh.gis.show(${JSON.stringify(controle)}, true), true)`);
      check((await app.js<string | null>(`__bh.gis.goto(${JSON.stringify(kml.id)})`)) === null, "goto(kml)");
      await app.js("__bh.gis.open(false)");
      await groundIn("Chamonix's ground");
      const drape2 = await drapeSettled();
      console.log(`  drape: ${JSON.stringify(drape2)}`);
      check(!!drape2?.shown, "the drape shown");
      check(Number((drape2?.tiles as { loaded?: number })?.loaded ?? 0) > 0, "the drape's WMS tiles loaded");
      check(Number((drape2?.tiles as { failed?: number })?.failed ?? 0) === 0, "no drape tile failed");
      await app.js("(__bh.freeze(true), true)");
      await Bun.sleep(1500);
      const s2 = `${OUT}/02-drape-chamonix.png`;
      await app.shot(s2);
      const church = await toScreen(45.9237, 6.8694);
      const zoneR = await boxOnScreen({ n: 45.94, s: 45.9, e: 6.9, w: 6.84 }, 12);
      console.log(`  church on screen: ${JSON.stringify(church)}; the zone's rect ${JSON.stringify(zoneR)}`);
      if (church) {
        const near = { x0: church.x - 30, y0: church.y - 30, x1: church.x + 30, y1: church.y + 30 };
        const red = await count(s2, near, RED);
        console.log(`  red within 30 px of the church: ${red.n} px, centroid (${red.cx.toFixed(1)}, ${red.cy.toFixed(1)})`);
        check(red.n >= 4, `the WMS's red cross draped at the church (${red.n} px within 30 px)`);
        check(
          red.n === 0 || Math.hypot(red.cx - church.x, red.cy - church.y) < 15,
          `the cross where the camera's projection puts the church (${Math.hypot(red.cx - church.x, red.cy - church.y).toFixed(1)} px)`,
        );
        await crop(s2, `${OUT}/02b-church-crop-x6.png`, church.x, church.y, 40, 6);
      } else check(false, "the church on screen");
      const cyan = await count(s2, zoneR, CYAN);
      const orange = await count(s2, zoneR ? { x0: 0, y0: 0, x1: 1440, y1: 900 } : null, ORANGE);
      console.log(`  the zone's cyan outline ${cyan.n} px, the path's orange ${orange.n} px`);
      check(cyan.n > 50, `the zone's outline draped (${cyan.n} cyan px)`);
      check(orange.n > 30, `the path draped (${orange.n} orange px)`);
      // (no colour leaking along the relief's silhouettes: red only at the two control points on screen, cyan only round the zone —
      // the first run showed red and cyan threads along far ridges)
      const tacul = await toScreen(45.8326, 6.865);
      const redAll = await count(s2, null, RED);
      const redNear = (
        await Promise.all(
          [church, tacul].map((p) => (p ? count(s2, { x0: p.x - 30, y0: p.y - 30, x1: p.x + 30, y1: p.y + 30 }, RED) : { n: 0 })),
        )
      ).reduce((a, r) => a + r.n, 0);
      const cyanAll = await count(s2, null, CYAN);
      console.log(
        `  stray: red ${redAll.n - redNear} px away from the control points; cyan ${cyanAll.n - cyan.n} px outside the zone's rect`,
      );
      check(redAll.n - redNear < 30, `no red away from the control points (${redAll.n - redNear} px: a colour leaking along silhouettes)`);
      check(cyanAll.n - cyan.n < 30, `no cyan outside the zone (${cyanAll.n - cyan.n} px: the outline leaking along silhouettes)`);
      if (zoneR) await crop(s2, `${OUT}/02c-zone-crop-x3.png`, (zoneR.x0 + zoneR.x1) / 2, (zoneR.y0 + zoneR.y1) / 2, 110, 3);
      await app.js("(__bh.freeze(false), true)");
      await app.stepDone(`drapé ${drape2?.shown ? "montré" : "absent"}, cyan ${cyan.n}, orange ${orange.n}`, !!drape2?.shown);

      // ---------------------------------------------------------------- 3
      await app.step("3 · clics dans la vue");
      await app.js("__bh.gis.open()");
      await Bun.sleep(300);
      const panelR = await app.js<{ x0: number; x1: number }>(
        `(() => { const b = document.querySelector("[data-testid=gis-panel]").getBoundingClientRect(); return { x0: b.left, x1: b.right }; })()`,
      );
      const clickAt = async (lat: number, lon: number, label: string) => {
        const p = await toScreen(lat, lon);
        if (!p || p.fx < 0.03 || p.fx > 0.97 || p.fy < 0.08 || p.fy > 0.95 || (p.x > panelR.x0 - 10 && p.x < panelR.x1 + 10)) {
          console.log(`  ${label}: off screen or under the panel ${JSON.stringify(p)} (panel ${JSON.stringify(panelR)})`);
          return null;
        }
        const top = await app.js<string>(
          `(() => { const e = document.elementFromPoint(${p.x}, ${p.y}); return e ? e.tagName + "." + (e.className || "") : "none"; })()`,
        );
        console.log(`  ${label}: (${p.x.toFixed(0)}, ${p.y.toFixed(0)}) px, ${(p.dist / 1000).toFixed(1)} km — top element ${top}`);
        await app.mouse("move", p.x, p.y);
        await app.mouse("down", p.x, p.y);
        await app.mouse("up", p.x, p.y);
        return p;
      };
      await app.js("(__bh.gis.select(null), true)");
      const z = await clickAt(45.92, 6.85, "click on the zone (outside its hole)");
      const selZ = z ? await app.waitOptional(`__bh.gis.state().selected?.name === "Zone"`, 8_000) : null;
      const cardZ = await app.js<string | null>(`document.querySelector("[data-testid=gis-card]:not([hidden])")?.innerText ?? null`);
      console.log(
        `  selected: ${JSON.stringify(await app.js("__bh.gis.state().selected?.name ?? null"))}; card: ${JSON.stringify(cardZ?.slice(0, 200))}`,
      );
      await app.snap(`${OUT}/03a-click-zone-card.png`);
      check(!!selZ, "a real click on the zone in the view selects it");
      check(!!cardZ && /Zone/.test(cardZ), "the zone's card shown");
      const gfi0 = w.seen.get("GETFEATUREINFO") ?? 0;
      const q = await clickAt(45.86, 6.89, "click away from the features (the WMS)");
      const gfi = q
        ? await app.waitOptional(`/layer=controle/.test(document.querySelector("[data-testid=gis-panel]")?.innerText ?? "")`, 10_000)
        : null;
      // (the answer in the panel's « At this place » block)
      const cardQ = await app.js<string | null>(
        `(() => { const t = document.querySelector("[data-testid=gis-panel]")?.innerText ?? ""; const i = t.indexOf("layer="); return i < 0 ? null : t.slice(Math.max(0, i - 120), i + 200); })()`,
      );
      console.log(`  GetFeatureInfo asked ${(w.seen.get("GETFEATUREINFO") ?? 0) - gfi0}×; card: ${JSON.stringify(cardQ?.slice(0, 300))}`);
      await app.snap(`${OUT}/03b-click-getfeatureinfo-card.png`);
      check(!!gfi, "a click away from the features gives the WMS's GetFeatureInfo text in the card");
      await app.stepDone(`zone ${selZ ? "choisie" : "non"}, GetFeatureInfo ${gfi ? "montré" : "non"}`, !!selZ && !!gfi);

      // ---------------------------------------------------------------- 4
      await app.step("4 · temps de la passe");
      await app.js("__bh.gis.open(false)");
      const prof = await app.js<{
        supported: boolean;
        rows: { label: string; ms: number; n: number }[];
        frameMs: number;
      } | null>(`(async () => {
        const p = __bh.renderer.prof; if (!p) return null; p.enabled = true; p.reset?.();
        for (let k = 0; k < 90; k++) { __bh.touch(); await new Promise((r) => requestAnimationFrame(r)); }
        const rows = p.table(4).map((r) => ({ label: r.label, ms: r.ms, n: r.n })); const frameMs = p.frameMs; p.enabled = false;
        return { supported: p.supported, rows, frameMs }; })()`);
      const pass = prof?.rows.find((r) => r.label === "gis drape");
      console.log(
        `  profiler (supported ${prof?.supported}): gis drape ${pass ? `${pass.ms.toFixed(3)} ms (n ${pass.n})` : "not seen"}; frame ${prof?.frameMs?.toFixed(2)} ms; top: ${prof?.rows
          .slice(0, 6)
          .map((r) => `${r.label} ${r.ms.toFixed(2)}`)
          .join(", ")}`,
      );
      // (a quick look, not a benchmark: the frames' GPU time, the layers shown then none — the drape's pass not encoded)
      const frames = async () =>
        app.js<number>(`(async () => { for (let k = 0; k < 60; k++) { __bh.touch(); await new Promise((r) => requestAnimationFrame(r)); }
          const d = [...(__bh.gpu.frames().durationsMs ?? [])].slice(-50).sort((a, b) => a - b); return d.length ? d[d.length >> 1] : NaN; })()`);
      const withDrape = await frames();
      await showSource(wms.id, false);
      await showSource(kml.id, false);
      const without = await frames();
      const shownOff = await app.js<boolean>("!!__bh.gis.state().drape?.shown");
      await showSource(kml.id, true);
      await app.js(`(__bh.gis.show(${JSON.stringify(controle)}, true), true)`);
      console.log(
        `  GPU frame p50: layers shown ${withDrape?.toFixed(2)} ms, none shown ${without?.toFixed(2)} ms (drape shown then: ${shownOff})`,
      );
      check(!shownOff, "no layer shown: the drape not drawn");
      await app.stepDone(
        `gis drape ${pass ? `${pass.ms.toFixed(3)} ms` : "non lu"}, image ${withDrape?.toFixed(1)} / ${without?.toFixed(1)} ms`,
        true,
      );

      // ---------------------------------------------------------------- 5
      await app.step("5 · tuiles SIG du service worker");
      if (!sw) {
        console.log("  the Service Worker does not control the page: not verified");
        await app.stepDone("SW absent : non vérifié", false);
      } else {
        const g3 = await app.js<{ rules: unknown; cached: string[]; cacheNames: string[]; kinds: unknown }>(`(async () => {
          const rules = await new Promise((res) => { const q = indexedDB.open("kerr-sw"); q.onerror = () => res("open failed");
            q.onsuccess = () => { try { const t = q.result.transaction("meta").objectStore("meta").get("gisRules"); t.onsuccess = () => res(t.result ?? null); t.onerror = () => res("get failed"); } catch (e) { res(String(e)); } }; });
          const cacheNames = await caches.keys(); const cached = [];
          for (const n of cacheNames) for (const r of await (await caches.open(n)).keys()) if (r.url.includes(":${w.port}/")) cached.push(n + " " + r.url.slice(0, 160));
          const st = await __bh.pwa.talk({ type: "stats" }, 5000).catch(() => null);
          return { rules, cached, cacheNames, kinds: st?.kinds?.gis ?? st?.kinds ?? null }; })()`);
        console.log(`  SW meta gisRules: ${JSON.stringify(g3.rules)?.slice(0, 400)}`);
        console.log(`  caches: ${JSON.stringify(g3.cacheNames)}; the witness's URLs kept: ${g3.cached.length}`);
        for (const c of g3.cached.slice(0, 5)) console.log(`    ${c}`);
        console.log(`  SW stats (gis kind): ${JSON.stringify(g3.kinds)?.slice(0, 300)}`);
        const rulesOk = !!g3.rules && typeof g3.rules === "object" && JSON.stringify(g3.rules).includes(`${w.port}`);
        check(rulesOk, "the SW got the GIS rules (kerr-sw meta gisRules names the witness)");
        check(
          g3.cached.some((c) => c.startsWith("kerr-tiles-v1") && /GetMap/i.test(c)),
          `a drawn GIS tile (GetMap) in kerr-tiles-v1 (${g3.cached.length} of the witness's URLs kept)`,
        );
        check(!g3.cached.some((c) => /GetCapabilities|GetFeatureInfo/i.test(c)), "capabilities and GetFeatureInfo not kept");
        await app.stepDone(
          `règles ${rulesOk ? "reçues" : "absentes"}, ${g3.cached.length} tuiles gardées`,
          rulesOk && g3.cached.length > 0,
        );
      }

      // ---------------------------------------------------------------- 6
      await app.step("6 · le KMZ (lien, 3D, 2D)");
      // (the camera far first — the WMS's root framed: the whole Earth —, the link's Region too small there: idle)
      await app.js(`__bh.gis.goto(${JSON.stringify(wms.id)})`);
      await Bun.sleep(1500);
      const kz = await app.js<{ id: string; kind: string; state: string; error: string | null; notes: string[] }>(
        `__bh.gis.addFile("temoin.kmz", new Uint8Array(${JSON.stringify([...kmz])}))`,
      );
      console.log(`  addFile(kmz) → ${JSON.stringify(kz)}`);
      check(kz.state === "ready", `the KMZ ready (${kz.kind} ${kz.state}${kz.error ? `: ${kz.error}` : ""})`);
      await Bun.sleep(800);
      const linksFar = await app.js<{ state: string; href: string; depth: number }[]>("__bh.gis.links()");
      console.log(`  links from afar: ${JSON.stringify(linksFar)}`);
      check(
        linksFar.length === 1 && linksFar[0]!.state === "idle",
        `the Region's link idle from afar (${linksFar.map((l) => l.state).join(",")})`,
      );
      await showSource(wms.id, false);
      await showSource(kml.id, false);
      check((await app.js<string | null>(`__bh.gis.goto(${JSON.stringify(kz.id)})`)) === null, "goto(kmz)");
      const linkReady = await app.waitOptional(`__bh.gis.links().some((l) => l.state === "ready")`, 30_000);
      console.log(`  links close: ${JSON.stringify(await app.js("__bh.gis.links()"))}`);
      check(!!linkReady, "the Region's link ready once the view is close");
      await groundIn("the KMZ's ground");
      const drape6 = await drapeSettled();
      console.log(`  drape: ${JSON.stringify(drape6)}`);
      await app.js("(__bh.freeze(true), true)");
      await Bun.sleep(1500);
      const s6 = `${OUT}/06a-kmz-drape-3d.png`;
      await app.shot(s6);
      const overR = await boxOnScreen(OVER, 6);
      const exp = {
        red: await toScreen(OVER.s + 0.406 * (OVER.n - OVER.s), OVER.w + 0.25 * (OVER.e - OVER.w)),
        green: await toScreen(OVER.s + 0.406 * (OVER.n - OVER.s), OVER.w + 0.75 * (OVER.e - OVER.w)),
        blue: await toScreen(OVER.n - 0.094 * (OVER.n - OVER.s), (OVER.w + OVER.e) / 2),
      };
      const got = { red: await count(s6, overR, RED), green: await count(s6, overR, GREEN), blue: await count(s6, overR, BLUE) };
      console.log(`  overlay rect ${JSON.stringify(overR)}; expected ${JSON.stringify(exp)}; got ${JSON.stringify(got)}`);
      // (orientation along the view's own north and east on screen — the relief hides part of the north band behind a crest, so
      // centroids are compared along those directions, not to the projected centres)
      const midLat = (OVER.s + OVER.n) / 2,
        midLon = (OVER.w + OVER.e) / 2;
      const [pS, pN, pW, pE] = [
        await toScreen(OVER.s, midLon),
        await toScreen(OVER.n, midLon),
        await toScreen(midLat, OVER.w),
        await toScreen(midLat, OVER.e),
      ];
      const north = pS && pN ? [pN.x - pS.x, pN.y - pS.y] : [0, -1];
      const east = pW && pE ? [pE.x - pW.x, pE.y - pW.y] : [1, 0];
      const along = (v: number[], a: { cx: number; cy: number }, b: { cx: number; cy: number }) =>
        (b.cx - a.cx) * v[0]! + (b.cy - a.cy) * v[1]!;
      const rg = { cx: (got.red.cx + got.green.cx) / 2, cy: (got.red.cy + got.green.cy) / 2 };
      console.log(
        `  screen north ${north.map((v) => v.toFixed(0))}, east ${east.map((v) => v.toFixed(0))}; expected centres ${JSON.stringify(exp)}`,
      );
      check(got.red.n > 20 && got.green.n > 20 && got.blue.n > 20, "3D: the overlay draped (red, green, blue)");
      check(along(east, got.red, got.green) > 0, "3D: green east of red — not mirrored");
      check(along(north, rg, got.blue) > 0, "3D: the blue band north of red and green — north up");
      // (dropouts: pixels inside the red or green halves — the same colour 2 px left, right, above and below — not that colour)
      const specks = async (file: string, rect: { x0: number; y0: number; x1: number; y1: number } | null, is: Rgb) => {
        if (!rect) return { n: 0, of: 0 };
        const p = readPng(new Uint8Array(await Bun.file(file).arrayBuffer()));
        const sc = p.width / (await app.js<number>("innerWidth"));
        const at = (x: number, y: number) => {
          const i = (y * p.width + x) * p.channels;
          return is(p.data[i]!, p.data[i + 1]!, p.data[i + 2]!);
        };
        let n = 0,
          of = 0;
        for (let y = Math.max(2, Math.floor(rect.y0 * sc)); y < Math.min(p.height - 2, rect.y1 * sc); y++)
          for (let x = Math.max(2, Math.floor(rect.x0 * sc)); x < Math.min(p.width - 2, rect.x1 * sc); x++)
            if (at(x - 2, y) && at(x + 2, y) && at(x, y - 2) && at(x, y + 2)) {
              of++;
              if (!at(x, y)) n++;
            }
        return { n, of };
      };
      const dr = await specks(s6, overR, RED),
        dg = await specks(s6, overR, GREEN);
      console.log(`  dropouts inside the overlay: red ${dr.n} of ${dr.of} px, green ${dg.n} of ${dg.of} px`);
      // (the holes are the trees over the ground, which hide the drape by design — the layer laid on the ground only: whether it
      // should be drawn over the vegetation is Sam's to decide, asked 5 Dec 2026; told, not failed, until then)
      console.log(
        `  ${dr.n + dg.n < 0.002 * (dr.of + dg.of) ? "ok  " : "NOTE"} 3D: holes inside the overlay ${dr.n + dg.n} of ${dr.of + dg.of} px (trees hide the drape — a decision pending)`,
      );
      if (overR)
        await crop(
          s6,
          `${OUT}/06b-kmz-overlay-crop-x4.png`,
          (overR.x0 + overR.x1) / 2,
          (overR.y0 + overR.y1) / 2,
          Math.max(20, (overR.x1 - overR.x0) / 2, (overR.y1 - overR.y0) / 2),
          4,
        );
      const detR = await boxOnScreen(DETAIL, 6);
      const yel = await count(s6, detR, YELLOW);
      console.log(`  the link's yellow overlay: rect ${JSON.stringify(detR)}, ${yel.n} px`);
      check(yel.n > 10, `3D: the linked document's yellow overlay draped (${yel.n} px)`);
      await app.js("(__bh.freeze(false), true)");
      const map6 = await openMap();
      const m6 = `${OUT}/06c-kmz-map-2d.png`;
      await app.snap(m6);
      const g2 = { red: await count(m6, map6, RED), green: await count(m6, map6, GREEN), blue: await count(m6, map6, BLUE) };
      const mag = await count(m6, map6, MAGENTA);
      // (« 2D map » frames the archive and what its link brought; there the link's Region spans ~95 px, under its 128 px Lod:
      // the linked overlay not drawn, as KML wants — the map zoomed in once, its « + », for it)
      const yel1 = await count(m6, map6, YELLOW);
      console.log(`  the linked overlay at the framed zoom: ${yel1.n} yellow px (its Region under its Lod: none expected)`);
      await app.js(`(document.querySelectorAll("[data-testid=atlas] .at-tools .at-tool")[0]?.setAttribute("data-e2e", "zoom-in"), true)`);
      await app.click("[data-e2e=zoom-in]");
      await Bun.sleep(1500);
      const m6b = `${OUT}/06e-kmz-map-2d-in.png`;
      await app.snap(m6b);
      const yel2 = await count(m6b, map6, YELLOW);
      console.log(
        `  2D map ${JSON.stringify(map6)}: ${JSON.stringify(g2)}; icon magenta ${mag.n} px at (${mag.cx.toFixed(0)}, ${mag.cy.toFixed(0)}); yellow ${yel2.n}`,
      );
      check(g2.red.n > 20 && g2.green.n > 20 && g2.blue.n > 20, "2D: the overlay drawn (red, green, blue)");
      check(g2.red.cx < g2.green.cx, `2D: red west of green — not mirrored (${g2.red.cx.toFixed(0)} < ${g2.green.cx.toFixed(0)})`);
      check(g2.blue.cy < g2.red.cy && g2.blue.cy < g2.green.cy, `2D: the blue band on top — north up (${g2.blue.cy.toFixed(0)})`);
      check(mag.n > 10, `2D: the archive's icon drawn (${mag.n} magenta px)`);
      check(yel2.n > 10, `2D: the linked overlay drawn (${yel2.n} yellow px)`);
      if (g2.blue.n) await crop(m6, `${OUT}/06d-kmz-map-crop-x4.png`, g2.blue.cx, (g2.blue.cy + g2.red.cy) / 2, 40, 4);
      await closeMap();
      await app.stepDone(
        `lien ${linksFar[0]?.state}→${linkReady ? "ready" : "?"}, 3D r${got.red.n}/v${got.green.n}/b${got.blue.n}, 2D icône ${mag.n}`,
        !!linkReady,
      );

      // ---------------------------------------------------------------- 7
      await app.step("7 · le KMZ piégé");
      const tr = await app.js<{ id: string; state: string; error: string | null }>(
        `__bh.gis.addFile("piege.kmz", new Uint8Array(${JSON.stringify([...trapped])}))`,
      );
      console.log(`  addFile(piege.kmz) → ${JSON.stringify(tr)}`);
      check(tr.state === "error" && !!tr.error, `the trapped KMZ in error with its reason (${tr.state}: ${tr.error})`);
      await app.js("__bh.gis.open()");
      await Bun.sleep(400);
      const panelText = await app.js<string>(`document.querySelector("[data-testid=gis-panel]")?.innerText ?? ""`);
      check(!!tr.error && panelText.includes(tr.error.slice(0, 20)), "the reason shown in the panel");
      await app.snap(`${OUT}/07-trapped-kmz-panel.png`);
      await app.stepDone(`${tr.state} : ${tr.error ?? "?"}`, tr.state === "error");

      // ---------------------------------------------------------------- 8
      await app.step("8 · le GeoJSON");
      const gj = await app.js<{ id: string; kind: string; state: string; error: string | null; notes: string[] }>(
        `__bh.gis.addFile("temoin.geojson", ${JSON.stringify(GEOJSON)})`,
      );
      console.log(`  addFile(geojson) → ${JSON.stringify(gj)}`);
      check(gj.state === "ready", `the GeoJSON ready (${gj.kind} ${gj.state}${gj.error ? `: ${gj.error}` : ""})`);
      const feats = await app.js<{ name: string; type: string; layer: string; at: number[] | null }[]>(
        `__bh.gis.find("").filter((f) => f.layer.startsWith(${JSON.stringify(gj.id)}))`,
      );
      console.log(`  its features: ${JSON.stringify(feats)}`);
      check(
        ["Polygon", "LineString", "Point"].every((t) => feats.some((f) => f.type === t)),
        `polygon, line and point read (${feats.map((f) => f.type).join(",")})`,
      );
      check(
        feats.some((f) => f.name === "Point haut"),
        "the point's name from its « title »",
      );
      await showSource(kz.id, false);
      check((await app.js<string | null>(`__bh.gis.goto(${JSON.stringify(gj.id)})`)) === null, "goto(geojson)");
      await app.js("__bh.gis.open(false)");
      await groundIn("the GeoJSON's ground");
      await drapeSettled();
      await app.js("(__bh.freeze(true), true)");
      await Bun.sleep(1500);
      const s8 = `${OUT}/08a-geojson-drape-3d.png`;
      await app.shot(s8);
      const gjR = await boxOnScreen(GJ, 12);
      const holeC = await toScreen(45.915, 6.98);
      const gm = await count(s8, gjR, MAGENTA);
      const gc = await count(s8, gjR, CYAN);
      const inHole = holeC ? await count(s8, { x0: holeC.x - 6, y0: holeC.y - 6, x1: holeC.x + 6, y1: holeC.y + 6 }, MAGENTA) : null;
      console.log(
        `  3D: rect ${JSON.stringify(gjR)}, magenta fill ${gm.n} px, cyan stroke ${gc.n} px, magenta at the hole's centre ${inHole?.n}`,
      );
      // (the polygon and the line, south of it, with 40 px about them: a stroke's width seen close; a leak runs along far crests)
      const allR = await boxOnScreen({ ...GJ, s: 45.893 }, 40);
      const cyanIn = await count(s8, allR, CYAN),
        cyanAll8 = await count(s8, null, CYAN);
      const strayX = (cyanAll8.cx * cyanAll8.n - cyanIn.cx * cyanIn.n) / Math.max(1, cyanAll8.n - cyanIn.n),
        strayY = (cyanAll8.cy * cyanAll8.n - cyanIn.cy * cyanIn.n) / Math.max(1, cyanAll8.n - cyanIn.n);
      console.log(
        `  stray cyan outside the GeoJSON's rect ${JSON.stringify(allR)}: ${cyanAll8.n - cyanIn.n} px, centred (${strayX.toFixed(0)}, ${strayY.toFixed(0)})`,
      );
      check(cyanAll8.n - cyanIn.n < 30, `3D: no cyan outside the GeoJSON (${cyanAll8.n - cyanIn.n} px: strokes leaking along silhouettes)`);
      check(gm.n > 50, `3D: the polygon's fill draped (${gm.n} px)`);
      check(gc.n > 30, `3D: the strokes draped (${gc.n} px)`);
      check(inHole !== null && inHole.n === 0, `3D: the hole left empty (${inHole?.n} magenta px at its centre)`);
      if (gjR)
        await crop(
          s8,
          `${OUT}/08b-geojson-crop-x3.png`,
          (gjR.x0 + gjR.x1) / 2,
          (gjR.y0 + gjR.y1) / 2,
          Math.max(40, (gjR.x1 - gjR.x0) / 2),
          3,
        );
      await app.js("(__bh.freeze(false), true)");
      const map8 = await openMap();
      const m8 = `${OUT}/08c-geojson-map-2d.png`;
      await app.snap(m8);
      const mm = await count(m8, map8, MAGENTA);
      const mc = await count(m8, map8, CYAN);
      console.log(`  2D: magenta ${mm.n} px, cyan ${mc.n} px`);
      check(mm.n > 50 && mc.n > 20, `2D: the GeoJSON drawn (${mm.n} magenta, ${mc.n} cyan)`);
      await closeMap();
      await app.stepDone(`3D ${gm.n}/${gc.n} px, 2D ${mm.n}/${mc.n} px`, gm.n > 50 && mm.n > 50);
      check(app.cdp.errors.length === 0, `no page error (${JSON.stringify(app.cdp.errors).slice(0, 300)})`);
    } finally {
      console.log(`  witness requests: ${JSON.stringify(Object.fromEntries(w.seen))}; ${((Date.now() - t0) / 1000).toFixed(0)} s`);
      app.close();
      w.stop();
    }
    if (problems.length) console.log(`  ${problems.length} check(s) failed:\n    - ${problems.join("\n    - ")}`);
    expect(problems).toEqual([]);
  },
  480_000,
);
