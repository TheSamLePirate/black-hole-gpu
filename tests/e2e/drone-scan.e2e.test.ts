import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { readDronePackage } from "../../src/gis/drone-package";
import { unzip } from "../../src/gis/zip";
import { axisOf, enuOf, photoRange, scanMesh } from "./lib/scan-ray";
import { App, E2E, stopServer } from "./lib/app";
import { alignGrids, type Grid, gridOf } from "./lib/photo-align";
import { type Pixels, readPng, writePng } from "./lib/png";

// contract — A drone's scan in the GIS (docs/PLAN-DRONE-AAA.md D4): a kerr-drone package's scan — by default the workshop's synthetic
// one (tests/fixtures/drone/eiffel-scan.kmz: the BD TOPO's building 337 m east of the Eiffel Tower rebuilt as a scanned mesh, its
// KTX2 picture 2048², an orange cross on its roof's middle); with DRONE_SCAN_KMZ, a real one the workshop made from OpenDroneMap
// (T4: scan-odm.ts — someone's place: its package stays in the workshop, nothing of its place is printed here, its shots stay in
// remote-results/, ignored by git) — imported at the high details, everything loaded before each view:
//   - posed: the model made and drawn, its pictures in the GPU-compressed array (BC7 or ASTC, within the scan's 64 MiB); from above,
//     an A/B of its layer — the pixels changed inside its footprint's projection, not outside it; (synthetic) its roof's orange cross
//     where the manifest's origin and the building's box put it;
//   - masking: the game's buildings under its footprint left out (its own, from its manifest's footprint), back with it hidden;
//   - its foot: a grazing view of its walls' foot, held, 60 frames: the band where it meets the ground no noisier in time than its wall
//     above (no z-fighting with the game's ground);
//   - its cost: the frame's GPU time with it and without (its layer hidden — the buildings it replaces back: a net cost), its pictures'
//     and the ship's bytes.
//   - its photos, when its package has some (a real one: the reconstruction's own pictures, posed by it — the workshop's
//     photo-odm.ts): « voir depuis la photo » on the scan; the photo against the view under it, their gradients' correlation over
//     every shift (lib/photo-align.ts, its witnesses in tests/photo-align.test.ts): the best shift, in degrees, is the
//     misalignment of the photo's pose, the scan's place and the game's datum together.
// Steps: 1 boot · 2 import · 3 all in · 4 posed · 5 masking · 6 its foot · 7 cost · 8 photos · 9 errors.
// Shots in remote-results/drone-scan/. Each failed check is collected (the test goes on) and said at the end.
// One IGN-heavy e2e at a time across the two Macs. Duration: ~6–10 min on this Mac.
// Done when: the eight steps said.
afterAll(stopServer);

const OUT = "remote-results/drone-scan";
const HASH = "scene=game:artemis";
const FIX = process.env.DRONE_SCAN_KMZ ?? `${import.meta.dir}/../fixtures/drone/eiffel-scan.kmz`;
const D = Math.PI / 180;
type Rect = { x: number; y: number; w: number; h: number };
type Cam = {
  p0: number[];
  right: number[];
  up: number[];
  fwd: number[];
  fov: number;
  r: { left: number; top: number; width: number; height: number };
  iw: number;
  ih: number;
};
const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const ecef = (lat: number, lon: number, h: number) => {
  const A = 6378137,
    f = 1 / 298.257223563,
    e2 = f * (2 - f);
  const s = Math.sin(lat * D),
    c = Math.cos(lat * D),
    N = A / Math.sqrt(1 - e2 * s * s);
  return [(N + h) * c * Math.cos(lon * D), (N + h) * c * Math.sin(lon * D), (N * (1 - e2) + h) * s];
};
const project = (C: Cam, P: number[]) => {
  const d = [P[0]! - C.p0[0]!, P[1]! - C.p0[1]!, P[2]! - C.p0[2]!];
  const z = dot(d, C.fwd);
  if (z <= 0) return null;
  const tan = Math.tan((C.fov * D) / 2),
    asp = C.r.width / C.r.height;
  return {
    x: C.r.left + (0.5 + dot(d, C.right) / z / (tan * asp) / 2) * C.r.width,
    y: C.r.top + (0.5 - dot(d, C.up) / z / tan / 2) * C.r.height,
  };
};
const inPoly = (q: { x: number; y: number }[], x: number, y: number) => {
  let c = false;
  for (let i = 0, j = q.length - 1; i < q.length; j = i++)
    if (q[i]!.y > y !== q[j]!.y > y && x < ((q[j]!.x - q[i]!.x) * (y - q[i]!.y)) / (q[j]!.y - q[i]!.y) + q[i]!.x) c = !c;
  return c;
};
const px = (p: Pixels, x: number, y: number): [number, number, number] => {
  const i = (Math.round(y) * p.width + Math.round(x)) * p.channels;
  return [p.data[i]!, p.data[i + 1]!, p.data[i + 2]!];
};
const inRect = (r: Rect, x: number, y: number) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;

test.skipIf(!E2E)(
  "a drone's scan in the GIS (PLAN-DRONE-AAA D4): posed, compressed pictures, the game's buildings masked, its foot steady, its cost",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const problems: string[] = [];
    const check = (ok: boolean, what: string) => {
      console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`);
      if (!ok) problems.push(what);
      return ok;
    };
    const kmz = new Uint8Array(await Bun.file(FIX).arrayBuffer());
    const files = await unzip(kmz);
    const pkg = readDronePackage(files);
    const S = pkg.manifest.scans[0]!;
    const synthetic = !process.env.DRONE_SCAN_KMZ;
    const fp = JSON.parse(new TextDecoder().decode(files.get(S.footprint!)!)) as {
      features: { geometry: { type: string; coordinates: number[][][] | number[][][][] } }[];
    };
    const g0 = fp.features[0]!.geometry;
    const rings = (g0.type === "Polygon" ? [g0.coordinates] : g0.coordinates) as number[][][][];
    const outer = rings.map((p) => p[0]!);
    // (a place by its east, north [m] from the scan's origin — the logs say offsets, never places)
    const mLat = 111_132.954 - 559.822 * Math.cos(2 * S.origin.lat * D),
      mLon = 111_319.49 * Math.cos(S.origin.lat * D);
    const at = (e: number, n: number) => ({ lat: S.origin.lat + n / mLat, lon: S.origin.lon + e / mLon });
    const en = outer.flat().map((p) => [(p[0]! - S.origin.lon) * mLon, (p[1]! - S.origin.lat) * mLat]);
    const box = {
      e0: Math.min(...en.map((p) => p[0]!)),
      e1: Math.max(...en.map((p) => p[0]!)),
      n0: Math.min(...en.map((p) => p[1]!)),
      n1: Math.max(...en.map((p) => p[1]!)),
    };
    const span = Math.max(box.e1 - box.e0, box.n1 - box.n0);
    console.log(
      `  scan: ${synthetic ? "synthetic" : "a real one (its place not said)"} — ${S.lods.length} levels, ${S.triangles} triangles, ` +
        `footprint ${outer.length} piece(s) over ${span.toFixed(0)} m`,
    );
    const app = await App.boot({ width: 1440, height: 900, hash: HASH, tiles: true });
    app.steps([
      "1 · démarrage",
      "2 · l'import",
      "3 · tout chargé",
      "4 · posé",
      "5 · masquage",
      "6 · son pied",
      "7 · coût",
      "8 · les photos",
      "9 · erreurs",
    ]);
    const cam = () =>
      app.js<Cam>(`(() => { __bh.touch(); const F = __bh.gis.camera();
        const c = [...document.querySelectorAll("canvas")].sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0];
        const r = c.getBoundingClientRect();
        return { p0: F.p0, right: F.right, up: F.up, fwd: F.fwd, fov: __bh.settings.fov,
          r: { left: r.left, top: r.top, width: r.width, height: r.height }, iw: innerWidth, ih: innerHeight }; })()`);
    const READY = `(() => { const r = __bh.renderer, t = r.earthTiles, sc = r.earthScenery.stats(), nm = r.nearMeshes?.stats(); __bh.touch();
      return r.earthMaps.tier === "high" && t.pending === 0 && t.orthoPending === 0 && !r.earthSurface.pending
        && sc.status === "ready" && !sc.pending && !sc.quick && (!nm || nm.missing === 0)
        && r.tracerSettled && !r.compilesPending && !(r.compilingNow ?? []).length && !r.hdLoadingName; })()`;
    const allIn = async (what: string) => {
      let ok = false;
      // (three settled waits: the scan is made once its ground is in, and its footprint's masks then make the scenery again — its
      //  trees and buildings out —: a ready scene 3 s later rebuilding is that, not a stall; 12 Dec 2026, a real scan: ready, then
      //  « scenery forest … pack » again at 109–123 s, twice in four runs)
      for (let k = 0; k < 3; k++) {
        ok = await app.waitProgress(READY, what, { stallMs: 60_000, maxMs: 300_000 }).then(
          () => true,
          (e) => (console.log(`  (not in: ${String(e).slice(0, 400)})`), false),
        );
        if (!ok) break;
        await Bun.sleep(3000);
        if (await app.js<boolean>(READY)) break;
        ok = false;
      }
      const d = await app.js<{ tier: string; ortho: number; reach: number; cells: number; wanted: number; missing: number }>(`(() => {
        const r = __bh.renderer, sc = r.earthScenery.stats(), nm = r.nearMeshes?.stats();
        return { tier: r.earthMaps.tier, ortho: r.earthTiles.orthoFinest, reach: sc.reach, cells: nm ? nm.cells : -1, wanted: nm ? nm.wanted : -1, missing: nm ? nm.missing : -1 }; })()`);
      console.log(`  ${what}: ${JSON.stringify(d)}`);
      check(ok, `${what}: all in (tiles, orthophotos, surface, scenery whole, near cells, maps, kernels)`);
      check(
        d.tier === "high" && d.reach === 2 && d.ortho >= 17 && d.missing === 0,
        `${what}: the details high (z ${d.ortho}, reach ×${d.reach}, cells ${d.cells}/${d.wanted})`,
      );
    };
    const freezeShot = async (file: string) => {
      await app.settled(60_000);
      await Bun.sleep(1000);
      await app.js("(__bh.freeze(true), true)");
      await Bun.sleep(1500);
      await app.shot(file);
      await app.js("(__bh.freeze(false), true)");
    };
    const png = async (f: string) => readPng(new Uint8Array(await Bun.file(f).arrayBuffer()));
    const eye = async (e: number, n: number, hOverOrigin: number, yaw: number, pitch: number, fov: number, what: string) => {
      const p = at(e, n);
      check(
        (await app.js<boolean>(`__bh.film.eye(${p.lat}, ${p.lon}, ${S.origin.h + hOverOrigin}, ${yaw}, ${pitch}, ${fov}, 0)`)) !== false,
        `${what}: the eye placed`,
      );
      await allIn(what);
    };
    type Models = { made: number; failed: number; drawn: number; masks: number; masked: { near: number; far: number; trees?: number } };
    // (its places — `placed` — left out: a real scan's place is never printed)
    const models = () => app.js<Models | null>("(__bh.touch(), (({ placed, ...m }) => m)(__bh.gis.state().models ?? { placed: null }))");
    const waitModels = async (ok: (m: Models | null) => boolean, what: string, maxS = 60) => {
      let m: Models | null = null;
      for (let k = 0; k < maxS * 2; k++) {
        m = await models();
        if (ok(m)) break;
        if (k % 10 === 9) console.log(`  … ${what}: ${JSON.stringify(m)} (${(k + 1) / 2} s)`);
        await Bun.sleep(500);
      }
      return m;
    };
    const domRects = () =>
      app.js<Rect[]>(`[document.querySelector('[data-testid="gis-panel"]'), document.getElementById("topbar")]
        .flatMap((e) => { const b = e?.getBoundingClientRect(); return b && b.width ? [{ x: b.left - 4, y: b.top - 4, w: b.width + 8, h: b.height + 8 }] : []; })`);
    let layerIds: string[] = [];
    const showScan = (on: boolean) => app.js(`(${JSON.stringify(layerIds)}.forEach((id) => __bh.gis.show(id, ${on})), __bh.touch(), 1)`);
    try {
      // ---------------------------------------------------------------- 1
      await app.step("1 · démarrage");
      await app.js(`(() => { Object.assign(__bh.settings, { ship: false, earthPipeline: "raster", quality: "high", dof: false, motionBlur: 0,
        earthScenery: "high", detailReach: "veryFar", earthSceneryShadows: true, earthOrtho: true, earthIgnRelief: true,
        earthSurface: "satellite", weather: "fair", earthClouds: 0 });
        __bh.game.setDate("2026-06-21T12:00:00Z"); __bh.touch(); return 1; })()`);
      check((await app.js<string | null>("__bh.gis.open()")) === null, "open() in the free camera without a craft");
      // (the GIS's own examples taken off — the Eiffel Tower masks four buildings of its own, the cranes theirs —: the masks counted
      // are the scan's alone)
      await app.waitOptional('__bh.gis.sources().some((s) => s.title === "Tour Eiffel" && s.state === "ready")', 30_000);
      const removed = await app.js<string[]>(`__bh.gis.sources().filter((s) => /Tour Eiffel|Cranes of the World/.test(s.title))
        .map((s) => (__bh.gis.remove(s.id), s.title))`);
      console.log(`  examples taken off: ${JSON.stringify(removed)}`);
      const m1 = await app.js<{ masks: number } | null>("__bh.gis.state().models");
      check(!m1 || m1.masks === 0, `no other object's masks (${m1?.masks})`);
      await app.stepDone("prêt", problems.length === 0);

      // ---------------------------------------------------------------- 2
      await app.step("2 · l'import");
      const t2 = Date.now();
      const src = await app.js<{ id: string; state: string; error: string | null; notes: string[] }>(
        `__bh.gis.addFile("scan.kmz", Uint8Array.from(atob(${JSON.stringify(Buffer.from(kmz).toString("base64"))}), (c) => c.charCodeAt(0)))`,
      );
      check(src.state === "ready", `the package ready (${src.state}${src.error ? `: ${src.error}` : ""})`);
      layerIds = await app.js<string[]>(`__bh.gis.layers(${JSON.stringify(src.id)}).map((l) => l.id)`);
      // (the scan's place first: its model is made once its ground is in)
      await eye(-1.2 * span - 40, -1.2 * span - 40, 25 + span * 0.6, 45, -14, 55, "the scan from the south-west");
      const m2 = await waitModels((m) => !!m && m.drawn >= 1 && m.failed === 0, "the scan made", 90);
      console.log(`  models ${JSON.stringify(m2)} (${((Date.now() - t2) / 1000).toFixed(1)} s from the import)`);
      check(!!m2 && m2.made >= 1 && m2.drawn >= 1 && m2.failed === 0, `the scan made and drawn (${JSON.stringify(m2)})`);
      const pics = await app.js<{
        used: number;
        layers: number;
        ktx: { used: number; layers: number; bytes: number; format: string | null };
      }>("__bh.renderer.ship.gisPictureStats");
      const notes = await app.js<string[]>(`__bh.gis.state().sources.find((s) => s.id === ${JSON.stringify(src.id)})?.notes ?? []`);
      console.log(`  pictures ${JSON.stringify(pics)} · notes ${JSON.stringify(notes)}`);
      check(
        pics.ktx.used >= 1 && /bc7|astc/.test(pics.ktx.format ?? ""),
        `its pictures GPU-compressed (${pics.ktx.used} layers, ${pics.ktx.format})`,
      );
      check(pics.ktx.bytes <= 64 * 2 ** 20, `within the scan's 64 MiB (${(pics.ktx.bytes / 2 ** 20).toFixed(1)} MiB)`);
      check(!notes.some((n) => /missing|not read/.test(n)), "no picture missing, nothing unread");
      await freezeShot(`${OUT}/2-sud-ouest.png`);
      await app.stepDone("importé", problems.length === 0);

      // ---------------------------------------------------------------- 3
      await app.step("3 · tout chargé");
      // (from above: the whole footprint in the view, north up)
      const above = Math.max(60, span * 1.6);
      await eye((box.e0 + box.e1) / 2, (box.n0 + box.n1) / 2, above, 0, -89.5, 50, "from above");
      await freezeShot(`${OUT}/3-dessus.png`);
      await app.stepDone("tout chargé", problems.length === 0);

      // ---------------------------------------------------------------- 4
      await app.step("4 · posé");
      const C4 = await cam();
      const quads = outer.map(
        (ring) => ring.map((p) => project(C4, ecef(p[1]!, p[0]!, S.origin.h + 1))).filter((q) => !!q) as { x: number; y: number }[],
      );
      const A = await png(`${OUT}/3-dessus.png`);
      // (B: the craft's pass left out — the scan not drawn, its masks kept: the same game behind it in both. Hidden instead, the
      // game's building came back under it at its own pace — its grey roof like the scan's from above: 87.6 % changed on the M1
      // Max, 16.9 % on kerr-mini, 10 Dec 2026)
      await app.js("(__bh.renderer.debugSkipShip = true, __bh.touch(), 1)");
      await Bun.sleep(1500);
      await freezeShot(`${OUT}/4-sans.png`);
      await app.js("(__bh.renderer.debugSkipShip = false, __bh.touch(), 1)");
      const B = await png(`${OUT}/4-sans.png`);
      const s = A.width / C4.iw;
      const over = await domRects();
      let inN = 0,
        inD = 0,
        outN = 0,
        outD = 0;
      // (outside: farther than 15 m from every piece — its neighbours' masks reach past its outline)
      const pxPerM = C4.r.height / (2 * above * Math.tan((C4.fov * D) / 2));
      const far = (x: number, y: number) =>
        quads.every(
          (q) =>
            q.every((p, i) => {
              const r = q[(i + 1) % q.length]!;
              const L = Math.hypot(r.x - p.x, r.y - p.y) || 1;
              const t = Math.max(0, Math.min(1, ((x - p.x) * (r.x - p.x) + (y - p.y) * (r.y - p.y)) / (L * L)));
              return Math.hypot(x - p.x - t * (r.x - p.x), y - p.y - t * (r.y - p.y)) > 15 * pxPerM;
            }) && !inPoly(q, x, y),
        );
      for (let y = 2; y < C4.ih - 2; y += 3)
        for (let x = 2; x < C4.iw - 2; x += 3) {
          if (over.some((r) => inRect(r, x, y))) continue;
          const a = px(A, x * s, y * s),
            b = px(B, x * s, y * s);
          const ch = Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2])) > 20;
          if (quads.some((q) => inPoly(q, x, y))) {
            inN++;
            if (ch) inD++;
          } else if (far(x, y)) {
            outN++;
            if (ch) outD++;
          }
        }
      console.log(
        `  from above: inside its footprint ${((100 * inD) / Math.max(1, inN)).toFixed(1)} % changed (${inN} samples), outside ${((100 * outD) / Math.max(1, outN)).toFixed(2)} %`,
      );
      check(inN > 300, `its footprint large on the screen (${inN} samples)`);
      // (a real scan's footprint is what stands, grown by a metre; its ground band trimmed — the game's own ground shows there —, its
      // trees over the orthophoto's: half of it changed, measured 49.7 % on a real one, 10 Dec 2026. The synthetic one is a roof.
      // A real scan recalé on the LiDAR HD sits on the game's ground and looks like its orthophoto: fewer pixels change — the same
      // house, 12 Dec 2026: 30.3–32.3 % before its recalage, 23.6–24.1 % after; outside 0.06–0.10 % (the floor: 15 %, a hundred
      // times what changes outside))
      const inFloor = synthetic ? 0.5 : 0.15;
      check(
        inD / Math.max(1, inN) > inFloor,
        `the scan drawn over its footprint (${((100 * inD) / Math.max(1, inN)).toFixed(1)} % changed, > ${100 * inFloor} %)`,
      );
      check(outD / Math.max(1, outN) < 0.02, `nothing changed beyond it (${((100 * outD) / Math.max(1, outN)).toFixed(2)} %)`);
      if (synthetic) {
        // (the roof's cross: the middle of the footprint's box, 20.4 m up)
        const c = project(
          C4,
          (() => {
            const p = at((box.e0 + box.e1) / 2, (box.n0 + box.n1) / 2);
            return ecef(p.lat, p.lon, S.origin.h + 20.4);
          })(),
        )!;
        let best = { d: Infinity, x: 0, y: 0 };
        for (let y = Math.round(c.y - 40); y <= c.y + 40; y++)
          for (let x = Math.round(c.x - 40); x <= c.x + 40; x++) {
            const q = px(A, x * s, y * s);
            if (q[0] > 170 && q[1] > 60 && q[1] < 170 && q[2] < 90) {
              const d = Math.hypot(x - c.x, y - c.y);
              if (d < best.d) best = { d, x, y };
            }
          }
        console.log(
          `  the roof's cross: expected at ${c.x.toFixed(0)},${c.y.toFixed(0)}, nearest orange ${best.d.toFixed(1)} px off (${(best.d / pxPerM).toFixed(2)} m)`,
        );
        check(best.d / pxPerM < 0.6, `its roof's cross where its origin puts it (${(best.d / pxPerM).toFixed(2)} m)`);
      }
      await app.stepDone("posé", problems.length === 0);

      // ---------------------------------------------------------------- 5
      await app.step("5 · masquage");
      // (the cells under the masks let go and put again: some seconds — a real scan waited for too, its count said)
      const shown = await waitModels((m) => !!m && m.masks >= 1 && m.masked.near >= 1, "its masks", synthetic ? 30 : 40);
      console.log(`  shown: ${JSON.stringify(shown)}`);
      check(!!shown && shown.masks >= outer.length, `its footprint's ${outer.length} piece(s) as masks (${shown?.masks})`);
      if (synthetic) check(!!shown && shown.masked.near >= 1, `the game's building under it left out (${shown?.masked.near} near)`);
      else console.log(`  (a real scan: ${shown?.masked.near} of the game's near buildings left out under it — said, not judged)`);
      // (12 Dec 2026: the game's trees under it too — a real scan holds its own: the scene made again with the masks, ~30 s; the
      //  synthetic one stands in a Paris street, no forest under it: said)
      const treesIn = synthetic ? shown : await waitModels((m) => !!m && (m.masked.trees ?? 0) >= 1, "its trees left out", 60);
      if (synthetic) console.log(`  (the synthetic scan: ${shown?.masked.trees ?? 0} of the game's trees under it)`);
      else check(!!treesIn && (treesIn.masked.trees ?? 0) >= 1, `the game's trees under it left out (${treesIn?.masked.trees})`);
      await showScan(false);
      const hidden = await waitModels((m) => !!m && m.masked.near === 0 && m.masked.far === 0 && (m.masked.trees ?? 0) === 0, "hidden", 60);
      check(!!hidden && hidden.masked.near === 0, `hidden, the game's buildings back (${JSON.stringify(hidden?.masked)})`);
      check(!!hidden && (hidden.masked.trees ?? 0) === 0, `hidden, the game's trees back (${hidden?.masked.trees ?? 0})`);
      await showScan(true);
      await waitModels((m) => !!m && m.drawn >= 1, "shown again", 30);
      await app.stepDone("masquage", problems.length === 0);

      // ---------------------------------------------------------------- 6
      await app.step("6 · son pied");
      // (the package's tracks and its photos' frusta hidden here too: thin lines drawn across the foot's band, jittered each frame,
      // moved its pixels — 12 Dec 2026, two flights round one house: 5.89 under a game's tree, 4.07 with the lines, the wall 1.6–2.2)
      const footTracks = await app.js<string[]>("[...__bh.gis.track.list().map((r) => r.id), ...__bh.gis.photos.list().map((r) => r.id)]");
      await app.js(`(${JSON.stringify(footTracks)}.forEach((id) => __bh.gis.show(id, false)), __bh.touch(), 1)`);
      // (a grazing view of its south side's foot — 1.7 m up, 25 m off —, held: 60 frames, each pixel's spread in time; its foot's band
      // against its wall's above it)
      const footN = box.n0,
        footE = (box.e0 + box.e1) / 2;
      await eye(footE, footN - 25, 1.7, 0, -1, 50, "its foot, grazing");
      const C6 = await cam();
      const p0 = (() => {
        const p = at(footE, footN);
        return project(C6, ecef(p.lat, p.lon, S.origin.h));
      })()!;
      const p3 = (() => {
        const p = at(footE, footN);
        return project(C6, ecef(p.lat, p.lon, S.origin.h + 3));
      })()!;
      await freezeShot(`${OUT}/6-pied.png`);
      let frames: Pixels[] = [];
      const hold = async () => {
        const out: Pixels[] = [];
        for (let k = 0; k < 60; k++) {
          await app.snap(`${OUT}/6-f.png`);
          out.push(await png(`${OUT}/6-f.png`));
        }
        return out;
      };
      // (the render scale free first — the governor's, as a player has it —, said; then held at 1 for the judged hold: its
      //  changes resample every pixel, a scan's photo foliage the most — 12 Dec 2026, 15 images a second under a load)
      const framesFree = await hold();
      await app.js("(__bh.forceScale(1), true)");
      await app.settled(30_000);
      await Bun.sleep(1500);
      frames = await hold();
      const s6 = frames[0]!.width / C6.iw;
      const band = (yc: number) => {
        let sum = 0,
          n = 0;
        for (let y = yc - 6; y <= yc + 6; y += 2)
          for (let x = p0.x - 120; x <= p0.x + 120; x += 3) {
            const v = frames.map((f) => {
              const c = px(f, x * s6, y * s6);
              return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
            });
            const m = v.reduce((a, b) => a + b, 0) / v.length;
            sum += Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length);
            n++;
          }
        return sum / Math.max(1, n);
      };
      const foot = band(Math.round(p0.y)),
        wall = band(Math.round(p3.y));
      {
        const held = frames;
        frames = framesFree;
        console.log(
          `  (the render scale free: its foot's band ${band(Math.round(p0.y)).toFixed(2)}, its wall ${band(Math.round(p3.y)).toFixed(2)})`,
        );
        frames = held;
      }
      // (where it moves: each pixel's spread in time ×16 as grey, the two bands' boxes in red (foot) and green (wall) — 6-bruit.png)
      {
        const F0 = frames[0]!,
          W = F0.width,
          H = F0.height;
        const rgb = new Uint8Array(W * H * 3);
        for (let y = 0; y + 1 < H; y += 2)
          for (let x = 0; x + 1 < W; x += 2) {
            const v = frames.map((fr) => {
              const c = px(fr, x, y);
              return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
            });
            const m = v.reduce((a, b) => a + b, 0) / v.length;
            const sd = Math.min(255, 16 * Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length));
            for (const [dx, dy] of [
              [0, 0],
              [1, 0],
              [0, 1],
              [1, 1],
            ] as const)
              rgb.set([sd, sd, sd], ((y + dy) * W + x + dx) * 3);
          }
        const box = (yc: number, col: [number, number, number]) => {
          const x0 = Math.round((p0.x - 120) * s6),
            x1 = Math.round((p0.x + 120) * s6),
            y0 = Math.round((yc - 6) * s6),
            y1 = Math.round((yc + 6) * s6);
          for (let x = Math.max(0, x0); x <= Math.min(W - 1, x1); x++)
            for (const y of [y0, y1]) if (y >= 0 && y < H) rgb.set(col, (y * W + x) * 3);
          for (let y = Math.max(0, y0); y <= Math.min(H - 1, y1); y++)
            for (const x of [x0, x1]) if (x >= 0 && x < W) rgb.set(col, (y * W + x) * 3);
        };
        box(Math.round(p0.y), [255, 0, 0]);
        box(Math.round(p3.y), [0, 255, 0]);
        await Bun.write(`${OUT}/6-bruit.png`, writePng(W, H, rgb));
      }
      console.log(
        `  over 60 frames held: its foot's band ${foot.toFixed(2)}, its wall 3 m up ${wall.toFixed(2)} (mean spread in time, 8-bit luminance)`,
      );
      // (where the foot's band moves, the GIS objects' shadow levers off in turn, said not judged — 12 Dec 2026: on a real scan
      //  the band crossed the scan's own tree, its lit leaves moving frame to frame, the game's ground beside them still)
      if (!synthetic && (foot >= 4 || foot >= 2 * wall + 1)) {
        const keep = frames;
        for (const [lever, label] of [
          ["gisSceneShadow", "without the scene's shadow on it"],
          ["gisCast", "without its own shadows"],
        ] as const) {
          await app.js(`(__bh.renderer.ship.${lever} = false, __bh.touch(), 1)`);
          await Bun.sleep(1500);
          frames = await hold();
          console.log(`  (${label}: its foot's band ${band(Math.round(p0.y)).toFixed(2)}, its wall ${band(Math.round(p3.y)).toFixed(2)})`);
          await app.js(`(__bh.renderer.ship.${lever} = true, __bh.touch(), 1)`);
        }
        frames = keep;
      }
      await app.js("(__bh.forceScale(null), true)");
      check(foot < 4, `its foot steady in time (${foot.toFixed(2)} < 4)`);
      check(foot < 2 * wall + 1, `its foot no noisier than its wall (${foot.toFixed(2)} vs ${wall.toFixed(2)})`);
      await app.js(`(${JSON.stringify(footTracks)}.forEach((id) => __bh.gis.show(id, true)), __bh.touch(), 1)`);
      await app.stepDone("pied", problems.length === 0);

      // ---------------------------------------------------------------- 7
      await app.step("7 · coût");
      await eye(-1.2 * span - 40, -1.2 * span - 40, 25 + span * 0.6, 45, -14, 55, "the cost's view");
      await app.js("(()=>{__bh.renderer.prof.enabled=false;return 1;})()");
      const measure = async () => {
        const f0 = await app.js<number>("__bh.renderer.completedFrames");
        await app.waitFor(`(__bh.touch(), __bh.renderer.completedFrames >= ${f0 + 80})`, 60_000);
        const d = await app.js<number[]>("__bh.renderer.frameTelemetry.durationsMs.slice(-60)");
        return [...d].sort((x, y) => x - y)[30]!;
      };
      const runs: { with: number[]; without: number[] } = { with: [], without: [] };
      for (let k = 0; k < 4; k++) {
        await showScan(true);
        await waitModels((m) => !!m && m.drawn >= 1, "with", 20);
        await Bun.sleep(1500);
        runs.with.push(await measure());
        await showScan(false);
        await waitModels((m) => !!m && m.masked.near === 0, "without", 20);
        await Bun.sleep(1500);
        runs.without.push(await measure());
      }
      await showScan(true);
      await waitModels((m) => !!m && m.drawn >= 1, "shown for its draws", 20);
      await app.waitFor(`(__bh.touch(), (__bh.renderer.ship.lastDraws ?? []).some((d) => d.id.startsWith("gis:")))`, 20_000);
      const med = (v: number[]) => [...v].sort((x, y) => x - y)[v.length >> 1]!;
      const dScan = med(runs.with.map((x, i) => x - runs.without[i]!));
      const draws = await app.js<{ id: string; tris: number }[]>(
        `(__bh.renderer.ship.lastDraws ?? []).filter((d) => d.id.startsWith("gis:"))`,
      );
      console.log(
        `  frame GPU, profiler off (median of 60 frames, 4 alternations): with ${med(runs.with).toFixed(2)} ms, without ${med(runs.without).toFixed(2)} ms → ` +
          `the scan net of the buildings it replaces ${dScan.toFixed(2)} ms; drawn ${JSON.stringify(draws)}; its pictures ${(pics.ktx.bytes / 2 ** 20).toFixed(1)} MiB`,
      );
      await Bun.write(`${OUT}/cost.json`, JSON.stringify({ runs, dScan, draws, pictures: pics }, null, 1));
      check(Number.isFinite(dScan), "its cost measured");
      check(draws.length === 1, `the scan alone among the GIS objects drawn (${draws.length})`);
      await app.stepDone(`net ${dScan.toFixed(2)} ms`, problems.length === 0);

      // ---------------------------------------------------------------- 8
      await app.step("8 · les photos");
      const shots8: {
        name: string;
        source: string;
        dx: number;
        dy: number;
        deg: number;
        r: number;
        r0: number;
        cross?: number;
        range: number;
        limit: number;
      }[] = [];
      // (what a photo looks at: the range along its axis to the scan's finest mesh — tests/e2e/lib/scan-ray.ts —; its axis missing
      // the scan, or meeting it within NEAR_M, not compared: there its place weighs more than its angles, and the scan's texels are
      // larger than the photo's — run of 10 Dec 2026: photos 6 and 7 of a descent to a roof, 7.4 and 5.2 m from it, correlated
      // 0.07 and 0.04 against 0.3–0.4 from 12–18 m)
      const NEAR_M = 8;
      const mesh = pkg.manifest.photos.length ? await scanMesh(files, S) : null;
      const grids8: { a: Grid; b: Grid; M: (typeof pkg.manifest.photos)[number] }[] = [];
      if (!pkg.manifest.photos.length) console.log("  (no photo in this package: the step passed by)");
      else {
        type Row = { id: string; name: string; pose: { vfov: number } | null; picture: boolean };
        const rows = await app.js<Row[]>("__bh.gis.photos.list()");
        check(rows.length === pkg.manifest.photos.length, `its ${pkg.manifest.photos.length} photos listed (${rows.length})`);
        // (the package's tracks hidden while the photos are compared: the photo is against the scan, not against the flights'
        // lines drawn across it — 12 Dec 2026, a package of two flights round one house: its tracks over every view, 0.03–0.10)
        const tracks = await app.js<string[]>("__bh.gis.track.list().map((r) => r.id)");
        await app.js(`(${JSON.stringify(tracks)}.forEach((id) => __bh.gis.show(id, false)), __bh.touch(), 1)`);
        console.log(`  (its ${tracks.length} track(s) hidden for the photos)`);
        for (const [i, row] of rows.entries()) {
          const tag = `photo ${i + 1}`;
          const M = pkg.manifest.photos.find((p) => p.name === row.name);
          if (!M || !mesh) {
            check(false, `${tag}: its manifest's photo (${row.name})`);
            continue;
          }
          // (a photo of the flight looking elsewhere — the valley, the sky —, or too near: said, not compared with the scan)
          const range = photoRange(mesh, S, M);
          if (range === null || range < NEAR_M) {
            console.log(
              `  ${tag} (${M.source}): ${range === null ? "its axis misses the scan" : `the scan ${range.toFixed(1)} m ahead, within ${NEAR_M} m`} — not compared`,
            );
            continue;
          }
          check(
            (await app.js<string | null>(`__bh.gis.photos.view(${JSON.stringify(row.id)}, { opacity: 0, wipe: 1 })`)) === null,
            `seen from ${tag}`,
          );
          await allIn(`seen from ${tag}`);
          await freezeShot(`${OUT}/8-${i + 1}-rendu.png`);
          await app.js("__bh.gis.photos.set({ opacity: 1 })");
          await freezeShot(`${OUT}/8-${i + 1}-photo.png`);
          await app.js("__bh.gis.photos.set({ opacity: 1, wipe: 0.5 })");
          await freezeShot(`${OUT}/8-${i + 1}-rideau.png`);
          const box = (await app.js<{ box: Rect | null }>("__bh.gis.photos.state()")).box;
          const bar =
            await app.js<Rect | null>(`(() => { const b = document.querySelector('[data-testid="photo-view-close"]')?.parentElement?.getBoundingClientRect();
            return b ? { x: b.left - 4, y: b.top - 4, w: b.width + 8, h: b.height + 8 } : null; })()`);
          const over = [...(await domRects()), ...(bar ? [bar] : [])];
          const Rn = await png(`${OUT}/8-${i + 1}-rendu.png`),
            Ph = await png(`${OUT}/8-${i + 1}-photo.png`);
          const iw = await app.js<number>("innerWidth");
          if (!box || !row.pose) {
            check(false, `${tag}: its box on the screen and its pose (${JSON.stringify(box)})`);
            continue;
          }
          const step = 4;
          const skip = (x: number, y: number) => over.some((r) => inRect(r, x, y));
          const a = gridOf(Ph, box, Ph.width / iw, step, skip),
            b = gridOf(Rn, box, Rn.width / iw, step, skip);
          const al = alignGrids(a, b, 15);
          grids8.push({ a, b, M });
          const deg = (Math.hypot(al.dx, al.dy) * step * row.pose.vfov) / box.h;
          const source = M.source;
          // (posed by the reconstruction the scan came from: within 1°; by the flight's telemetry — GNSS, barometer, gimbal —: its
          // angles' uncertainty and its place's seen from the scan's range, together — the manifest's uncertaintyDeg and uncertaintyM
          // (10 Dec 2026: 1.3 m in height, the June scan's own against the track, is 6° at 12 m))
          const limit = source === "telemetry" ? Math.hypot(M.uncertaintyDeg ?? 3, Math.atan((M.uncertaintyM ?? 0) / range) / D) : 1;
          shots8.push({ name: row.name, source, dx: al.dx * step, dy: al.dy * step, deg, r: al.r, r0: al.r0, range, limit });
          console.log(
            `  ${tag} (${source}, the scan ${range.toFixed(1)} m ahead): the view under it against the photo — best shift ${al.dx * step}, ${al.dy * step} px (${deg.toFixed(2)}°), correlation ${al.r.toFixed(3)} there, ${al.r0.toFixed(3)} unshifted`,
          );
          // (a real photo against a mesh's render correlates low — its gravel, leaves and light the mesh has not: 0.13–0.23 on a
          // real scan, 10 Dec 2026 —; the witness that it means something is the next check, against the other poses' views)
          check(al.r > 0.1, `${tag}: the view under it like the photo (correlation ${al.r.toFixed(3)})`);
          check(deg < limit, `${tag}: within ${limit.toFixed(2)}° of it (${deg.toFixed(2)}°)`);
          await app.js("__bh.gis.photos.close()");
        }
        await app.js(`(${JSON.stringify(tracks)}.forEach((id) => __bh.gis.show(id, true)), __bh.touch(), 1)`);
        // (the negative witness on the real data: each photo against the views under the other photos — the same place, other
        // poses: more than 5 m away or their axes 15° apart; two shots of one descent, 3.6 m apart on one axis, are one view —:
        // less alike than against its own)
        const apart = (p: (typeof grids8)[number]["M"], q: (typeof grids8)[number]["M"]) => {
          const d = enuOf(p, q);
          const u = axisOf(p.yaw, p.pitch),
            v = axisOf(q.yaw, q.pitch);
          const cos = u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
          return Math.hypot(...d) > 5 || Math.acos(Math.min(1, cos)) / D > 15;
        };
        for (const [i, g] of grids8.entries()) {
          const others = grids8.filter((o, j) => j !== i && apart(g.M, o.M));
          if (!others.length) continue;
          const rs = others.map((o) => ({ name: o.M.name, r: alignGrids(g.a, o.b, 15).r }));
          const top = rs.reduce((x, y) => (y.r > x.r ? y : x));
          shots8[i]!.cross = top.r;
          check(
            shots8[i]!.r > top.r,
            `${shots8[i]!.name}: more like the view under it than the others' (${shots8[i]!.r.toFixed(3)} > ${top.r.toFixed(3)}, ${top.name}'s)`,
          );
        }
      }
      await Bun.write(`${OUT}/photos.json`, JSON.stringify(shots8, null, 1));
      await app.stepDone(`${shots8.length} photo(s)`, problems.length === 0);

      // ---------------------------------------------------------------- 9
      await app.step("9 · erreurs");
      const errs = await app.js<string[]>("(__bh.errors?.() ?? []).map(String)").catch(() => [] as string[]);
      check(!errs.length, `no page error (${errs.slice(0, 3).join(" | ")})`);
      await app.stepDone("fin", problems.length === 0);
    } finally {
      await app.quit();
    }
    expect(problems).toEqual([]);
  },
  1_800_000,
);
