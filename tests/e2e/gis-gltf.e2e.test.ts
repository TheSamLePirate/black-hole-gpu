import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { zipWrite } from "../../src/gis/zip";
import { App, E2E, stopServer } from "./lib/app";
import { encodePng } from "./lib/gis-fixture";
import { readPng } from "./lib/png";

// The GIS viewer's glTF reader and drawing (docs/PLAN-GIS-VIEWER-AAA.md G4-3D) against real files, in the browser (Sam, 5 Dec 2026:
// « le gltf, j'suis pas sûr qu'il fonctionne bien »). Five of Khronos's sample models (tests/fixtures/gltf-khronos, licences in
// its README), each made to show a reader's or a renderer's error at a glance, in a KMZ (KML Models → .glb), scaled up and
// hung in a row 20 m over the Plan de l'Aiguille's ground, seen from the north (their front, glTF's +z):
//   NegativeScaleTest — mirrored nodes: green ticks when the winding is turned and the backs culled, red crosses otherwise;
//   TextureSettingsTest — single- and double-sided, the pictures clamped, repeated, mirrored by axis: ticks or crosses too;
//   OrientationTest — node rotations (quaternions, matrices): six coloured arrows, each at its target;
//   TextureCoordinateTest — where UV (0, 0) is; BoxVertexColors — vertex colours (its north face: blue, magenta, cyan, white).
// The colours counted in each model's box against the same view with the objects hidden; crops x2 for the eye.
// Steps: 1 boot · 2 the KMZ and the view · 3 the five models · 4 notes and the drawn count.
// Shots in remote-results/gis-gltf/. Each failed check is collected (the test goes on) and said at the end.
// Duration: 60 s on this Mac (M1 Max, 5 Dec 2026).
// Done when: the five models' checks said.
afterAll(stopServer);

const OUT = "remote-results/gis-gltf";
const HASH = "scene=game:artemis";
const FIX = `${import.meta.dir}/../fixtures/gltf-khronos`;

/** the row: each model's file, its scale, its half-extents once scaled (east, up about its origin) [m], its offset east [m] */
const ROW = [
  { name: "NegativeScaleTest", scale: 2.5, e: 13, dn: 11.2, up: 11.2, at: -76 },
  { name: "TextureSettingsTest", scale: 2.5, e: 13, dn: 14.1, up: 11.2, at: -40 },
  { name: "OrientationTest", scale: 2, e: 10.7, dn: 10.7, up: 10.7, at: -6 },
  { name: "TextureCoordinateTest", scale: 8, e: 9.6, dn: 9.6, up: 9.6, at: 22 },
  { name: "BoxVertexColors", scale: 14, e: 14, dn: 0, up: 14, at: 44 },
] as const;
/** the row's centre, the models' height over the ground at their place (their lowest ~10 m over it) */
const ROW_AT = { lat: 45.905, lon: 6.89 };
const HANG = 22;
const KM = 1 / 111_320;
const lonOf = (east: number) => ROW_AT.lon + (east * KM) / Math.cos((ROW_AT.lat * Math.PI) / 180);

const DOC_KML = () => `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>Khronos glTF</name>
${ROW.map(
  (m) => `<Placemark><name>${m.name}</name>
<Model><altitudeMode>relativeToGround</altitudeMode><Location><longitude>${lonOf(m.at)}</longitude><latitude>${ROW_AT.lat}</latitude><altitude>${HANG}</altitude></Location>
<Orientation><heading>0</heading><tilt>0</tilt><roll>0</roll></Orientation><Scale><x>${m.scale}</x><y>${m.scale}</y><z>${m.scale}</z></Scale>
<Link><href>models/${m.name}.glb</href></Link></Model></Placemark>`,
).join("\n")}
</Document></kml>`;

const hsv = (r: number, g: number, b: number) => {
  const M = Math.max(r, g, b),
    m = Math.min(r, g, b),
    d = M - m;
  let h = 0;
  if (d > 0) h = M === r ? ((g - b) / d) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: (h * 60 + 360) % 360, s: M ? d / M : 0, v: M / 255 };
};
type Is = (r: number, g: number, b: number) => boolean;
const hue =
  (lo: number, hi: number, sMin = 0.4): Is =>
  (r, g, b) => {
    const c = hsv(r, g, b);
    if (c.s < sMin || c.v < 0.1) return false;
    return lo <= hi ? c.h >= lo && c.h <= hi : c.h >= lo || c.h <= hi;
  };
const RED = hue(345, 15, 0.5),
  YELLOW = hue(48, 70),
  GREEN = hue(95, 150, 0.5),
  CYAN = hue(172, 200),
  BLUE = hue(215, 255),
  MAGENTA = hue(285, 330);

type Rect = { x0: number; y0: number; x1: number; y1: number };
type Pt = { x: number; y: number; fx: number; fy: number; dist: number } | null;

test.skipIf(!E2E)(
  "the GIS viewer's glTF on Khronos's sample models (G4-3D): mirrored nodes, two-sided, clamped and mirrored pictures, rotations, UV origin, vertex colours",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const t0 = Date.now();
    const problems: string[] = [];
    const check = (ok: boolean, what: string) => {
      console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`);
      if (!ok) problems.push(what);
      return ok;
    };
    const enc = new TextEncoder();
    const kmz = await zipWrite([
      { name: "doc.kml", data: enc.encode(DOC_KML()), deflate: true },
      ...(await Promise.all(
        ROW.map(async (m) => ({
          name: `models/${m.name}.glb`,
          data: new Uint8Array(await Bun.file(`${FIX}/${m.name}.glb`).arrayBuffer()),
          deflate: true,
        })),
      )),
    ]);
    const app = await App.boot({ width: 1440, height: 900, hash: HASH, tiles: true });
    app.steps(["1 · démarrage", "2 · le KMZ et la vue", "3 · les cinq modèles", "4 · notes et décompte"]);
    const projector = `(() => { window.__gisToScreen = (lat, lon, h) => {
      const F = __bh.gis.camera();
      if (!F) return null;
      const A = 6378137, f = 1 / 298.257223563, e2 = f * (2 - f), D = Math.PI / 180;
      const cart = (la, lo, hh) => { const s = Math.sin(la), c = Math.cos(la), N = A / Math.sqrt(1 - e2 * s * s);
        return [(N + hh) * c * Math.cos(lo), (N + hh) * c * Math.sin(lo), (N * (1 - e2) + hh) * s]; };
      const P = cart(lat * D, lon * D, h);
      const d = [P[0] - F.p0[0], P[1] - F.p0[1], P[2] - F.p0[2]];
      const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      const x = dot(d, F.right), y = dot(d, F.up), z = dot(d, F.fwd);
      if (z <= 0) return null;
      const c = [...document.querySelectorAll("canvas")].sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0];
      const r = c.getBoundingClientRect(), tan = Math.tan((__bh.settings.fov * D) / 2), aspect = c.width / c.height;
      const fx = 0.5 + x / z / (tan * aspect) / 2, fy = 0.5 - y / z / tan / 2;
      return { x: r.left + fx * r.width, y: r.top + fy * r.height, fx, fy, dist: Math.hypot(...d) };
    }; return 1; })()`;
    const toScreen = (lat: number, lon: number, h: number) => app.js<Pt>(`window.__gisToScreen(${lat}, ${lon}, ${h})`);
    /** pixels of a colour in a rect that the objects put there: of that colour in `file`, changed from `without` (the same view,
     *  the objects hidden — the ground they hide may be of that colour too) */
    const addedPx = async (file: string, without: string, R: Rect, is: Is) => {
      const p = readPng(new Uint8Array(await Bun.file(file).arrayBuffer())),
        q = readPng(new Uint8Array(await Bun.file(without).arrayBuffer()));
      const s = p.width / (await app.js<number>("innerWidth"));
      let n = 0;
      for (let y = Math.max(0, Math.floor(R.y0 * s)); y < Math.min(p.height, R.y1 * s); y++)
        for (let x = Math.max(0, Math.floor(R.x0 * s)); x < Math.min(p.width, R.x1 * s); x++) {
          const i = (y * p.width + x) * p.channels,
            j = (y * q.width + x) * q.channels;
          const d =
            Math.abs(p.data[i]! - q.data[j]!) + Math.abs(p.data[i + 1]! - q.data[j + 1]!) + Math.abs(p.data[i + 2]! - q.data[j + 2]!);
          if (d > 60 && is(p.data[i]!, p.data[i + 1]!, p.data[i + 2]!)) n++;
        }
      return n;
    };
    const crop = async (file: string, out: string, R: Rect, k: number) => {
      const p = readPng(new Uint8Array(await Bun.file(file).arrayBuffer()));
      const s = p.width / (await app.js<number>("innerWidth"));
      const x0 = Math.max(0, Math.round(R.x0 * s)),
        y0 = Math.max(0, Math.round(R.y0 * s));
      const w = Math.min(p.width - x0, Math.round((R.x1 - R.x0) * s)),
        h = Math.min(p.height - y0, Math.round((R.y1 - R.y0) * s));
      const W = w * k,
        H = h * k;
      const b = new Uint8Array(W * H * 4);
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
          const i = ((y0 + Math.floor(y / k)) * p.width + x0 + Math.floor(x / k)) * p.channels;
          b.set([p.data[i]!, p.data[i + 1]!, p.data[i + 2]!, 255], (y * W + x) * 4);
        }
      await Bun.write(out, encodePng(W, H, b));
    };
    const ready = `(() => { const r = __bh.renderer, sc = r.earthScenery.stats(); __bh.touch();
      return r.earthMaps.tier === "high" && r.earthTiles.pending === 0 && r.earthTiles.orthoPending === 0 && !r.earthSurface.pending
        && (sc.status === "ready" || sc.status === "altitude") && !sc.pending; })()`;
    const groundIn = async (what: string) => {
      const ok = await app.waitProgress(ready, what, { stallMs: 30_000, maxMs: 60_000 }).then(
        () => true,
        (e) => (console.log(`  (not in: ${String(e).slice(0, 300)})`), false),
      );
      check(ok, `${what} in within 60 s`);
      await app.settled(60_000);
    };
    type Models = {
      made: number;
      failed: number;
      drawn: number;
      pictures: { used: number; layers: number };
      placed: { id: string; lat: number; lon: number; h: number }[];
    };
    const models = () => app.js<Models | null>("(__bh.touch(), __bh.gis.state().models)");
    const relief = (lat: number, lon: number) => app.js<number>(`__bh.relief("earth", ${lat}, ${lon})`);
    /** the camera 150 m north of the row's centre, level with the models' middle, looking south at it */
    const lookAtRow = async () => {
      const g0 = await relief(ROW_AT.lat, ROW_AT.lon);
      const from = { lat: ROW_AT.lat + 150 / 111_132, lon: ROW_AT.lon };
      const gf = await relief(from.lat, from.lon);
      const mid = g0 + HANG;
      return app.js<string | null>(
        `__bh.gis.look(${JSON.stringify({ ...from, agl: Math.max(5, mid - gf) })}, ${JSON.stringify({ ...ROW_AT, agl: HANG })})`,
      );
    };
    let kzId = "";
    try {
      // ---------------------------------------------------------------- 1
      await app.step("1 · démarrage");
      await app.js(`(() => { Object.assign(__bh.settings, { ship: false, earthPipeline: "raster", dof: false, motionBlur: 0 });
        __bh.game.setDate("2026-07-10T10:00:00Z"); __bh.touch(); return 1; })()`);
      await app.js(projector);
      check((await app.js<string | null>("__bh.gis.open()")) === null, "open() in the free camera without a craft");
      await app.stepDone("prêt", true);

      // ---------------------------------------------------------------- 2
      await app.step("2 · le KMZ et la vue");
      const kz = await app.js<{ id: string; kind: string; state: string; error: string | null; notes: string[] }>(
        `__bh.gis.addFile("khronos.kmz", new Uint8Array(${JSON.stringify([...kmz])}))`,
      );
      kzId = kz.id;
      console.log(`  addFile(kmz) → ${JSON.stringify(kz)}`);
      check(kz.state === "ready", `the KMZ ready (${kz.state}${kz.error ? `: ${kz.error}` : ""})`);
      check((await lookAtRow()) === null, "look() at the row from the north");
      await groundIn("the Plan de l'Aiguille's ground");
      check((await lookAtRow()) === null, "look() again on the ground loaded");
      let m: Models | null = null;
      for (let k = 0; k < 40; k++) {
        m = await models();
        if (m && m.drawn >= ROW.length) break;
        if (k % 4 === 3) console.log(`  … objects ${m?.made ?? 0} made, ${m?.drawn ?? 0} drawn of ${ROW.length} (${(k + 1) / 2} s)`);
        await Bun.sleep(500);
      }
      console.log(`  models: ${JSON.stringify(m)}`);
      check(!!m && m.failed === 0, `no model failed (${m?.failed})`);
      check(!!m && m.drawn >= ROW.length, `the five drawn (${m?.drawn})`);
      check(!!m && m.pictures.used >= 4, `their pictures in the pass's array (${JSON.stringify(m?.pictures)})`);
      await app.js("(__bh.gis.open(false), __bh.freeze(true), true)");
      await Bun.sleep(1500);
      const s1 = `${OUT}/01-rangee.png`;
      await app.shot(s1);
      const roots = await app.js<string[]>(`__bh.gis.layers(${JSON.stringify(kz.id)}).filter((l) => l.parent === null).map((l) => l.id)`);
      for (const id of roots) await app.js(`(__bh.gis.show(${JSON.stringify(id)}, false), true)`);
      await Bun.sleep(1200);
      const s1b = `${OUT}/01b-sans.png`;
      await app.shot(s1b);
      for (const id of roots) await app.js(`(__bh.gis.show(${JSON.stringify(id)}, true), true)`);
      await app.stepDone(`${m?.drawn ?? 0} dessinés, ${m?.failed ?? 0} ratés`, !!m && m.drawn >= ROW.length);

      // ---------------------------------------------------------------- 3
      await app.step("3 · les cinq modèles");
      /** a model's box on screen: its extents east and up about its origin (its anchor), facing north */
      const placedOf = (name: string) =>
        m?.placed.find((p) => Math.abs(p.lon - lonOf(ROW.find((r) => r.name === name)!.at)) < 1e-6) ?? null;
      const boxOf = async (name: string) => {
        const r = ROW.find((q) => q.name === name)!;
        const p = placedOf(name);
        if (!p) return null;
        const pts: Pt[] = [];
        for (const e of [-r.e, r.e])
          for (const u of [-r.dn, r.up]) pts.push(await toScreen(p.lat, p.lon + (e * KM) / Math.cos((p.lat * Math.PI) / 180), p.h + u));
        const ok = pts.filter((q): q is NonNullable<Pt> => !!q);
        if (ok.length < 4) return null;
        return {
          x0: Math.min(...ok.map((q) => q.x)) - 4,
          y0: Math.min(...ok.map((q) => q.y)) - 4,
          x1: Math.max(...ok.map((q) => q.x)) + 4,
          y1: Math.max(...ok.map((q) => q.y)) + 4,
        };
      };
      const added = (R: Rect, is: Is) => addedPx(s1, s1b, R, is);
      const seen: Record<string, Record<string, number>> = {};
      for (const r of ROW) {
        const R = await boxOf(r.name);
        if (!R) {
          check(false, `${r.name}: its box on screen`);
          continue;
        }
        const c = {
          red: await added(R, RED),
          green: await added(R, GREEN),
          blue: await added(R, BLUE),
          cyan: await added(R, CYAN),
          magenta: await added(R, MAGENTA),
          yellow: await added(R, YELLOW),
        };
        seen[r.name] = c;
        console.log(
          `  ${r.name}: box ${JSON.stringify(Object.fromEntries(Object.entries(R).map(([k, v]) => [k, Math.round(v)])))} — ${JSON.stringify(c)}`,
        );
        await crop(s1, `${OUT}/02-${r.name}-x2.png`, R, 2);
      }
      const ns = seen.NegativeScaleTest,
        ts = seen.TextureSettingsTest,
        ot = seen.OrientationTest,
        bv = seen.BoxVertexColors;
      if (ns) {
        check(ns.green! > 20, `NegativeScaleTest: its ticks seen (${ns.green} green px)`);
        check(ns.red! < 0.1 * ns.green!, `NegativeScaleTest: no red cross — mirrored fronts shown, backs culled (${ns.red} red px)`);
      }
      if (ts) {
        check(ts.green! > 150, `TextureSettingsTest: its ticks seen (${ts.green} green px)`);
        check(ts.red! < 0.1 * ts.green!, `TextureSettingsTest: no red cross — two-sided, clamped, mirrored (${ts.red} red px)`);
      }
      if (ot) check(ot.blue! > 20, `OrientationTest: its north face's arrow (blue, Z1) seen (${ot.blue} px)`);
      if (bv)
        check(
          bv.blue! + bv.magenta! + bv.cyan! > 80,
          `BoxVertexColors: its vertex colours (${bv.blue} blue, ${bv.magenta} magenta, ${bv.cyan} cyan px)`,
        );
      // OrientationTest's six arrows, two on each axis, on its six faces (read: red west, cyan east, green on top, magenta under,
      // blue north, yellow south): seen from the north-west below — the valley's side — (red, blue, magenta) and from the
      // south-east above (cyan, yellow, green), each view against itself with the objects hidden
      const op = placedOf("OrientationTest");
      if (op) {
        const kc = KM / Math.cos((op.lat * Math.PI) / 180);
        for (const v of [
          { name: "nord-ouest, en dessous", dn: 1, de: -1, dh: -22, want: ["red", "blue", "magenta"] },
          { name: "sud-est, au-dessus", dn: -1, de: 1, dh: 22, want: ["cyan", "yellow", "green"] },
        ]) {
          const from = { lat: op.lat + (v.dn * 36) / 111_132, lon: op.lon + v.de * 36 * kc };
          const gf = await relief(from.lat, from.lon),
            go = await relief(op.lat, op.lon);
          await app.js("(__bh.freeze(false), true)");
          const err = await app.js<string | null>(
            `__bh.gis.look(${JSON.stringify({ ...from, agl: Math.max(2, op.h + v.dh - gf) })}, ${JSON.stringify({ lat: op.lat, lon: op.lon, agl: op.h - go })})`,
          );
          check(err === null, `look() at OrientationTest from the ${v.name} (${err ?? "ok"})`);
          await Bun.sleep(2500);
          await app.js("(__bh.freeze(true), true)");
          await Bun.sleep(1200);
          const sv = `${OUT}/03-OrientationTest-${v.dn > 0 ? "no" : "se"}.png`;
          await app.shot(sv);
          for (const id of roots) await app.js(`(__bh.gis.show(${JSON.stringify(id)}, false), true)`);
          await Bun.sleep(1200);
          const svb = `${OUT}/03-OrientationTest-${v.dn > 0 ? "no" : "se"}-sans.png`;
          await app.shot(svb);
          for (const id of roots) await app.js(`(__bh.gis.show(${JSON.stringify(id)}, true), true)`);
          const c0 = await toScreen(op.lat, op.lon, op.h),
            c1 = await toScreen(op.lat, op.lon, op.h + 18.5);
          if (!c0 || !c1) {
            check(false, `OrientationTest on screen from the ${v.name}`);
            continue;
          }
          const rad = Math.hypot(c1.x - c0.x, c1.y - c0.y) + 6;
          const R = { x0: c0.x - rad, y0: c0.y - rad, x1: c0.x + rad, y1: c0.y + rad };
          const IS: Record<string, Is> = { red: RED, green: GREEN, blue: BLUE, cyan: CYAN, yellow: YELLOW, magenta: MAGENTA };
          const got: Record<string, number> = {};
          for (const k of v.want) got[k] = await addedPx(sv, svb, R, IS[k]!);
          console.log(`  OrientationTest from the ${v.name}: ${JSON.stringify(got)}`);
          for (const k of v.want) check(got[k]! > 8, `OrientationTest from the ${v.name}: its ${k} arrow seen (${got[k]} px)`);
          await crop(sv, `${OUT}/03-OrientationTest-${v.dn > 0 ? "no" : "se"}-x2.png`, R, 2);
        }
      } else check(false, "OrientationTest placed");
      await app.stepDone(`${Object.keys(seen).length} / ${ROW.length} vus`, Object.keys(seen).length === ROW.length);

      // ---------------------------------------------------------------- 4
      await app.step("4 · notes et décompte");
      const notes = await app.js<string[]>(`__bh.gis.state().sources.find((s) => s.id === ${JSON.stringify(kz.id)})?.notes ?? []`);
      console.log(`  the source's notes: ${JSON.stringify(notes)}`);
      check(!notes.some((n) => /not drawn|not read|failed/i.test(n)), "no model noted as not drawn");
      check(app.cdp.errors.length === 0, `no page error (${JSON.stringify(app.cdp.errors).slice(0, 300)})`);
      await app.stepDone(`${problems.length} problème(s)`, !problems.length);
    } finally {
      // (the project emptied: the KMZ not left in the profile's IndexedDB for the next test)
      if (kzId) await app.js(`(__bh.gis.remove(${JSON.stringify(kzId)}), true)`).catch(() => {});
      console.log(`  ${((Date.now() - t0) / 1000).toFixed(0)} s`);
      app.close();
    }
    if (problems.length) console.log(`  ${problems.length} check(s) failed:\n    - ${problems.join("\n    - ")}`);
    expect(problems).toEqual([]);
  },
  600_000,
);
