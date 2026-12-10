import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { readDronePackage } from "../../src/gis/drone-package";
import { makePose, photoFrame, poseOfDronePhoto } from "../../src/gis/photo";
import { unzip, zipWrite } from "../../src/gis/zip";
import { App, E2E, stopServer } from "./lib/app";
import { type Pixels, readPng, writePng } from "./lib/png";

// contract — A drone's photos in the GIS (docs/PLAN-DRONE-AAA.md D3) round the Eiffel Tower — Sam, 10 Dec 2026: « place le drone
// autour de la tour eiffel et fais un e2e parfait ; s'assurer que tout est chargé avant de commencer, avec les détails élevés ».
// The workshop's synthetic package (tests/fixtures/drone/eiffel.kmz: an orbit of the tower, three photos — e1 from the south and e2
// from the north looking at it, e3 straight down) imported over Paris at the high details (the scenery « high », its reach very far,
// the IGN's orthophotos and relief), the game's Eiffel Tower (the GIS example) standing:
//   - everything in before any measure: the relief's and the orthophotos' tiles, the surface, the scenery whole (not its quick
//     first one), the near buildings' cells, the maps' high tier, the kernels; the finest levels said and judged;
//   - the frames: each photo's picture standing 20 m ahead of where it was taken — an A/B of the pass's photo lever on a frozen
//     view: the pixels changed inside the frame's projected corners, nothing outside; the picture the right way round (its test
//     card's red top-left, green top-right, blue bottom band where they should be);
//   - depth: e1's frame put 260 m ahead — behind the tower —, the tower hides part of it (round the tower's column), and 150 m
//     ahead — before the tower — nothing of it hidden (the negative witness);
//   - « voir depuis la photo » by a real click in e2's card: the camera within 5 cm of its pose, its look and up within 0.05°, its
//     field the photo's; the photo over the view in its box (4:3, the window's height), its opacity set;
//   - the alignment's witnesses: the game's view shot at e1's pose made a photo (a KML PhotoOverlay, its pose the KML's — over the
//     sea + N, tilt, ViewVolume —) seen from: the view under it ≈ the picture (A/A); the same picture with its heading 2° off: the
//     view under it visibly not (positive);
//   - one box per object (Sam, 10 Dec: « afficher/cacher chaque objet dans le kmz »): in the explorer, by real clicks, « Toutes ses
//     photos » off — no frame drawn —, one photo's own box on — its frame alone, the kind's box partly on —, all on again;
//   - Escape: the photo off, the player's field back.
// Steps: 1 boot · 2 import · 3 all in · 3b one box per object · 4 the frames · 5 behind the tower · 6 « voir depuis » · 7 alignment ·
// 8 Escape.
// Shots in remote-results/drone-photos/. Each failed check is collected (the test goes on) and said at the end.
// One IGN-heavy e2e at a time across the two Macs (Paris's tiles). Duration: ~5–8 min on this Mac (Paris from the e2e cache).
// Done when: the eight steps' checks said.
afterAll(stopServer);

const OUT = "remote-results/drone-photos";
const HASH = "scene=game:artemis";
const FIX = `${import.meta.dir}/../fixtures/drone/eiffel.kmz`;
/** the real tower's centre (gis-eiffel's) */
const TOWER = { lat: 48.858256, lon: 2.2945 };
const D = Math.PI / 180;
type V3 = [number, number, number];
const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const angle = (a: readonly number[], b: readonly number[]) =>
  Math.acos(Math.max(-1, Math.min(1, dot(a, b) / Math.sqrt(dot(a, a) * dot(b, b))))) / D;
const ecef = (lat: number, lon: number, h: number): V3 => {
  const A = 6378137,
    f = 1 / 298.257223563,
    e2 = f * (2 - f);
  const la = lat * D,
    lo = lon * D,
    s = Math.sin(la),
    c = Math.cos(la),
    N = A / Math.sqrt(1 - e2 * s * s);
  return [(N + h) * c * Math.cos(lo), (N + h) * c * Math.sin(lo), (N * (1 - e2) + h) * s];
};

/** the GIS camera's frame and the canvas, read once a view is still */
type Cam = {
  p0: V3;
  right: V3;
  up: V3;
  fwd: V3;
  fov: number;
  r: { left: number; top: number; width: number; height: number };
  iw: number;
  ih: number;
};
/** a world point on the screen (CSS px), or null behind */
const project = (C: Cam, P: readonly number[]) => {
  const d = [P[0]! - C.p0[0], P[1]! - C.p0[1], P[2]! - C.p0[2]];
  const z = dot(d, C.fwd);
  if (z <= 0) return null;
  const tan = Math.tan((C.fov * D) / 2),
    aspect = C.r.width / C.r.height;
  const fx = 0.5 + dot(d, C.right) / z / (tan * aspect) / 2,
    fy = 0.5 - dot(d, C.up) / z / tan / 2;
  return { x: C.r.left + fx * C.r.width, y: C.r.top + fy * C.r.height };
};
/** inside a convex quad (screen) */
const inQuad = (q: { x: number; y: number }[], x: number, y: number) => {
  let s = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i]!,
      b = q[(i + 1) % 4]!;
    const c = (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x);
    if (c !== 0) {
      if (s === 0) s = Math.sign(c);
      else if (Math.sign(c) !== s) return false;
    }
  }
  return true;
};
const px = (p: Pixels, x: number, y: number): [number, number, number] => {
  const i = (Math.round(y) * p.width + Math.round(x)) * p.channels;
  return [p.data[i]!, p.data[i + 1]!, p.data[i + 2]!];
};
const differs = (a: Pixels, b: Pixels, x: number, y: number, thr = 20) => {
  const i = (y * a.width + x) * a.channels;
  return (
    Math.max(Math.abs(a.data[i]! - b.data[i]!), Math.abs(a.data[i + 1]! - b.data[i + 1]!), Math.abs(a.data[i + 2]! - b.data[i + 2]!)) > thr
  );
};
type Rect = { x: number; y: number; w: number; h: number };
const inRect = (r: Rect | null, x: number, y: number) => !!r && x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;

test.skipIf(!E2E)(
  "a drone's photos round the Eiffel Tower (PLAN-DRONE-AAA D3): all in at high detail, the frames, depth, « voir depuis », alignment",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const problems: string[] = [];
    const check = (ok: boolean, what: string) => {
      console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`);
      if (!ok) problems.push(what);
      return ok;
    };
    const kmz = new Uint8Array(await Bun.file(FIX).arrayBuffer());
    const pkg = readDronePackage(await unzip(kmz));
    const poses = new Map(pkg.manifest.photos.map((m) => [m.id, poseOfDronePhoto(m, m.file)]));
    const app = await App.boot({ width: 1440, height: 900, hash: HASH, tiles: true });
    app.steps([
      "1 · démarrage",
      "2 · l'import",
      "3 · tout chargé",
      "4 · les cadres",
      "5 · derrière la tour",
      "6 · voir depuis",
      "7 · l'alignement",
      "8 · Échap",
    ]);
    const cam = () =>
      app.js<Cam | null>(`(() => { __bh.touch(); const F = __bh.gis.camera(); if (!F) return null;
        const c = [...document.querySelectorAll("canvas")].sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0];
        const r = c.getBoundingClientRect();
        return { p0: F.p0, right: F.right, up: F.up, fwd: F.fwd, fov: __bh.settings.fov,
          r: { left: r.left, top: r.top, width: r.width, height: r.height }, iw: innerWidth, ih: innerHeight }; })()`);
    const levers = (o: { photos?: boolean; segs?: boolean }) =>
      app.js(`(Object.assign(__bh.renderer.gisLines().levers, ${JSON.stringify(o)}), __bh.touch(), 1)`);
    // (everything in: the relief's and the orthophotos' tiles, the surface, the scenery whole — not its quick first one —, the near
    // buildings' cells, the maps' high tier, the kernels; read again after 3 s of calm — `pending` reads 0 just after a move)
    const READY = `(() => { const r = __bh.renderer, t = r.earthTiles, sc = r.earthScenery.stats(), nm = r.nearMeshes?.stats(); __bh.touch();
      return r.earthMaps.tier === "high" && t.pending === 0 && t.orthoPending === 0 && !r.earthSurface.pending
        && sc.status === "ready" && !sc.pending && !sc.quick && (!nm || nm.missing === 0)
        && r.tracerSettled && !r.compilesPending && !(r.compilingNow ?? []).length && !r.hdLoadingName; })()`;
    type Detail = {
      tier: string;
      finest: number;
      orthoFinest: number;
      reach: number;
      quick: boolean;
      buildings: number;
      bdtopo: number;
      trees: number;
      cells: number;
      wanted: number;
      missing: number;
      models: number;
    };
    const detail = () =>
      app.js<Detail>(`(() => { const r = __bh.renderer, t = r.earthTiles, sc = r.earthScenery.stats(), nm = r.nearMeshes?.stats();
        return { tier: r.earthMaps.tier, finest: t.finest, orthoFinest: t.orthoFinest, reach: sc.reach, quick: !!sc.quick,
          buildings: sc.buildings ?? 0, bdtopo: sc.bdtopoBuildings ?? 0, trees: sc.trees ?? 0,
          cells: nm ? nm.cells : -1, wanted: nm ? nm.wanted : -1, missing: nm ? nm.missing : -1,
          models: __bh.gis.state().models?.drawn ?? 0 }; })()`);
    const allIn = async (what: string) => {
      let ok = false;
      for (let k = 0; k < 2; k++) {
        ok = await app.waitProgress(READY, what, { stallMs: 60_000, maxMs: 240_000 }).then(
          () => true,
          (e) => (console.log(`  (not in: ${String(e).slice(0, 400)})`), false),
        );
        if (!ok) break;
        await Bun.sleep(3000);
        if (await app.js<boolean>(READY)) break;
        ok = false;
      }
      const d = await detail();
      console.log(`  ${what}: ${JSON.stringify(d)}`);
      check(ok, `${what}: all in (tiles, orthophotos, surface, scenery whole, near cells, maps, kernels)`);
      check(d.tier === "high" && d.reach === 2 && !d.quick, `${what}: the details high (maps ${d.tier}, reach ×${d.reach})`);
      check(d.orthoFinest >= 17, `${what}: the orthophotos at their finest (z ${d.orthoFinest} ≥ 17)`);
      // (Paris's buildings are the J8 near cells' — the scenery's own count is 0 there —: every cell wanted resident)
      check(
        d.wanted > 0 && d.cells >= d.wanted && d.missing === 0,
        `${what}: the buildings in (near cells ${d.cells} resident of ${d.wanted} wanted, ${d.missing} missing)`,
      );
      check(d.models >= 1, `${what}: the Eiffel Tower drawn (${d.models} GIS object)`);
      return d;
    };
    const freezeShot = async (file: string) => {
      await app.settled(60_000);
      await Bun.sleep(1000);
      await app.js("(__bh.freeze(true), true)");
      await Bun.sleep(1500);
      await app.shot(file);
      await app.js("(__bh.freeze(false), true)");
    };
    const png = async (file: string) => readPng(new Uint8Array(await Bun.file(file).arrayBuffer()));
    const domRects = () =>
      app.js<Rect[]>(`[document.querySelector('[data-testid="gis-panel"]'), document.getElementById("topbar"),
        document.querySelector('[data-testid="photo-view-close"]')?.parentElement]
        .flatMap((e) => { const b = e?.getBoundingClientRect(); return b && b.width && b.height && !e.closest("[hidden]")
          ? [{ x: b.left - 4, y: b.top - 4, w: b.width + 8, h: b.height + 8 }] : []; })`);
    /** the eye placed (its height over the ellipsoid), still, everything in */
    const eyeAt = async (lat: number, lon: number, h: number, yaw: number, pitch: number, fov: number, what: string) => {
      check(
        (await app.js<boolean>(`__bh.film.eye(${lat}, ${lon}, ${h}, ${yaw}, ${pitch}, ${fov}, 0)`)) !== false,
        `${what}: the eye placed`,
      );
      await allIn(what);
    };
    /** A frozen A/B of the photos' lever: in the quad (screen) the share changed, outside it the share changed. */
    const abPhotos = async (tag: string, quad: { x: number; y: number }[]) => {
      await levers({ photos: true, segs: false });
      await freezeShot(`${OUT}/${tag}-on.png`);
      await levers({ photos: false, segs: false });
      await freezeShot(`${OUT}/${tag}-off.png`);
      await levers({ photos: true, segs: true });
      const a = await png(`${OUT}/${tag}-on.png`),
        b = await png(`${OUT}/${tag}-off.png`);
      const C = (await cam())!;
      // (the page's own surfaces over the view — the GIS panel, the top bar, the photo's bar — counted nowhere: unchanged by the
      // lever, they read as a frame hidden)
      const over = await domRects();
      const s = a.width / C.iw;
      let inN = 0,
        inD = 0,
        outN = 0,
        outD = 0,
        sx = 0,
        sy = 0,
        keptN = 0;
      // (the quad's edges, ± 3 px, counted nowhere: the frame's antialiased border)
      const edge = (x: number, y: number) =>
        q4.some((p, i) => {
          const qn = q4[(i + 1) % 4]!;
          const L = Math.hypot(qn.x - p.x, qn.y - p.y) || 1;
          const t = Math.max(0, Math.min(1, ((x - p.x) * (qn.x - p.x) + (y - p.y) * (qn.y - p.y)) / (L * L)));
          return Math.hypot(x - p.x - t * (qn.x - p.x), y - p.y - t * (qn.y - p.y)) < 3;
        });
      const q4 = quad;
      for (let y = 2; y < C.ih - 2; y += 2)
        for (let x = 2; x < C.iw - 2; x += 2) {
          if (edge(x, y) || over.some((r) => inRect(r, x, y))) continue;
          const X = Math.round(x * s),
            Y = Math.round(y * s);
          const ch = differs(a, b, X, Y);
          if (inQuad(q4, x, y)) {
            inN++;
            if (ch) inD++;
            // (hidden: the same pixel with the photo and without — the view frozen, what stands before the frame drawn alike, within
            // 2 levels on the mini —; « changed » keeps its 20 levels. The test card's blue over the sky moved 9–20 levels only on
            // kerr-mini's SDR, 10 Dec 2026: counted hidden at 20, the frame before the tower read 21.6 % hidden though all of it shows)
            if (!differs(a, b, X, Y, 4)) {
              keptN++;
              sx += x;
              sy += y;
            }
          } else {
            outN++;
            if (ch) outD++;
          }
        }
      return {
        inShare: inD / Math.max(1, inN),
        outShare: outD / Math.max(1, outN),
        inN,
        kept: keptN / Math.max(1, inN),
        keptAt: keptN ? { x: sx / keptN, y: sy / keptN } : null,
        a,
        s,
      };
    };
    try {
      // ---------------------------------------------------------------- 1
      await app.step("1 · démarrage");
      // (the high details — Sam: « avec les détails élevés » —; a clear sky, the flight's date)
      await app.js(`(() => { Object.assign(__bh.settings, { ship: false, earthPipeline: "raster", quality: "high", dof: false, motionBlur: 0,
        earthScenery: "high", detailReach: "veryFar", earthSceneryShadows: true, earthOrtho: true, earthIgnRelief: true,
        earthSurface: "satellite", weather: "fair", earthClouds: 0 });
        __bh.game.setDate("2026-06-21T14:00:00Z"); __bh.touch(); return 1; })()`);
      check((await app.js<string | null>("__bh.gis.open()")) === null, "open() in the free camera without a craft");
      const tower = await app.waitOptional('!!__bh.gis.sources().find((s) => s.title === "Tour Eiffel" && s.state === "ready")', 30_000);
      check(tower !== null, "the Eiffel Tower (the GIS's own example) ready");
      // (the cranes' example taken off: their labels, shown and hidden by the declutter as the frames come and go, stood as « drawn
      // outside the frame » — 0.57 % beside e1, run of 10 Dec 2026 —; the tower stays, the photos' scene)
      const cranes = await app.js<string[]>(`__bh.gis.sources().filter((s) => /Cranes of the World/.test(s.title))
        .map((s) => (__bh.gis.remove(s.id), s.title))`);
      console.log(`  examples taken off: ${JSON.stringify(cranes)}`);
      const fov0 = await app.js<number>("__bh.settings.fov");
      await app.stepDone("prêt", problems.length === 0);

      // ---------------------------------------------------------------- 2
      await app.step("2 · l'import");
      const src = await app.js<{ state: string; error: string | null }>(
        `__bh.gis.addFile("eiffel.kmz", Uint8Array.from(atob(${JSON.stringify(Buffer.from(kmz).toString("base64"))}), (c) => c.charCodeAt(0)))`,
      );
      check(src.state === "ready", `the package ready (${src.state}${src.error ? `: ${src.error}` : ""})`);
      await app.waitOptional("__bh.gis.photos.list().length === 3 && __bh.gis.photos.list().every((p) => p.picture)", 20_000);
      type Row = {
        id: string;
        name: string;
        pose: {
          lat: number;
          lon: number;
          h: number;
          yaw: number;
          pitch: number;
          roll: number;
          vfov: number;
          aspect: number;
          source: string;
        } | null;
        frame: number | null;
        picture: boolean;
      };
      const rows = await app.js<Row[]>("__bh.gis.photos.list()");
      check(rows.length === 3, `three photos (${rows.length})`);
      const rowOf = new Map<string, Row>();
      for (const m of pkg.manifest.photos) {
        const r = rows.find((x) => x.name === m.name);
        if (r) rowOf.set(m.id, r);
        const q = r?.pose;
        const dm = q ? Math.hypot((q.lat - m.lat) * 111_132, (q.lon - m.lon) * 111_320 * Math.cos(m.lat * D), q.h - m.h) : -1;
        check(
          !!q && q.source === "package" && dm < 0.02 && Math.abs(q.yaw - m.yaw) < 0.01 && Math.abs(q.pitch - m.pitch) < 0.01,
          `${m.id}: its pose the manifest's (${q?.source}, ${dm.toFixed(3)} m, yaw ${q?.yaw}, pitch ${q?.pitch})`,
        );
        check(!!r?.picture && r.frame === 20, `${m.id}: its picture read, its frame 20 m ahead (${r?.frame})`);
      }
      await app.stepDone("importé", problems.length === 0);

      // ---------------------------------------------------------------- 3
      await app.step("3 · tout chargé");
      // (an overview from the south-east, 300 m up, at the tower's second floor: the three frames and the tower)
      const g0 = await app.js<number>(`__bh.relief("earth", ${TOWER.lat}, ${TOWER.lon})`);
      await eyeAt(48.8538, 2.2998, g0 + 300, 315, -18, 55, "the overview");
      const st3 = await app.js<{ drawn: number }>("__bh.gis.photos.state()");
      check(st3.drawn === 3, `the three frames drawn (${st3.drawn})`);
      await freezeShot(`${OUT}/3-overview.png`);
      await app.stepDone("tout chargé", problems.length === 0);

      // ---------------------------------------------------------------- 3b
      await app.step("3b · une case par objet");
      // (Sam, 10 Dec: « afficher/cacher chaque objet dans le kmz ». In the explorer, by real clicks: the package's layer unfolded,
      // « Toutes ses photos » off — no frame drawn —, e2's own box on — its frame alone —, « Toutes ses photos » on — the three)
      check((await app.js<string | null>("__bh.gis.open()")) === null, "the GIS explorer opened");
      const p2 = rows.find((r) => r.name === pkg.manifest.photos.find((m) => m.id === "e2")?.name)!;
      const lay = await app.js<{ id: string; name: string }>(
        `(() => { const id = __bh.gis.find("", 200).find((f) => f.id === ${JSON.stringify(p2.id)}).layer; const l = __bh.gis.layers().find((x) => x.id === id); return { id: l.id, name: l.name || l.id }; })()`,
      );
      const layerSel = `[data-testid=${JSON.stringify(`gis-layer-${lay.name}`)}]`;
      const srcSel = `[data-testid=${JSON.stringify(`gis-source-${lay.id.split("/")[0]}`)}]`;
      const kindSel = '[data-testid="gis-kind-vis-photos"]';
      const there = (sel: string) => app.js<boolean>(`!!document.querySelector(${JSON.stringify(sel)})`);
      // (the explorer's layers tab, the package's source unfolded, then its layer)
      await app.click('[data-testid="gis-tab-layers"]');
      if (!(await there(layerSel))) await app.click(`${srcSel} .gis-src-head .gis-fold`);
      if (!(await there(kindSel))) await app.click(`${layerSel} .gis-fold`);
      const drawnNow = async (n: number, what: string) => {
        await app.waitOptional(`__bh.gis.photos.state().drawn === ${n}`, 5_000);
        const d = (await app.js<{ drawn: number }>("__bh.gis.photos.state()")).drawn;
        check(d === n, `${what}: ${n} frame(s) drawn (${d})`);
      };
      await app.click(kindSel);
      await drawnNow(0, "« Toutes ses photos » off");
      check(
        (await app.js<string[]>("__bh.gis.hiddenFeatures()")).length === 3,
        "the three photos hidden, said by __bh.gis.hiddenFeatures()",
      );
      await freezeShot(`${OUT}/3b-photos-cachees.png`);
      // (e2's own box: its row found by its name, a real click on its checkbox)
      await app.js(
        `(() => { for (const r of document.querySelectorAll('[data-testid="gis-feature"]')) if (r.textContent.includes(${JSON.stringify(p2.name)})) r.dataset.e2e = "p2"; return 1; })()`,
      );
      await app.click('[data-e2e="p2"] [data-testid="gis-feature-vis"]');
      await drawnNow(1, "e2's own box on");
      const ind = await app.js<boolean>(`document.querySelector('${kindSel}').indeterminate`);
      check(ind, `« Toutes ses photos » partly on (indeterminate ${ind})`);
      await freezeShot(`${OUT}/3b-une-photo.png`);
      await app.click(kindSel);
      await drawnNow(3, "« Toutes ses photos » on");
      check((await app.js<string[]>("__bh.gis.hiddenFeatures()")).length === 0, "none hidden any more");
      // (the explorer left as it was found — open since step 1, the package folded —: the later views' shots and the photo's card
      // count on it; unfolded, it stood taller over the view — the mini, 10 Dec: the frame's depth judged under it)
      await app.click(`${layerSel} .gis-fold`);
      await app.click(`${srcSel} .gis-src-head .gis-fold`);
      check(!(await there(layerSel)), "the package folded again");
      await app.stepDone("une case par objet", problems.length === 0);

      // ---------------------------------------------------------------- 4
      await app.step("4 · les cadres");
      // (each frame seen from 45 m behind its camera, 6 m above, at its centre: an A/B of the photo lever; its test card's corners)
      for (const id of ["e1", "e2", "e3"]) {
        const P = poses.get(id)!;
        const back = (
          P.pitch < -80
            ? [0, 1, 2].map((k) => P.p[k]! - P.ax[2][k]! * 45)
            : [0, 1, 2].map((k) => P.p[k]! - P.ax[2][k]! * 45 + P.ax[1][k]! * 6)
        ) as V3;
        const Q = photoFrame(P, 20);
        const c = [0, 1, 2].map((k) => (Q[0][k]! + Q[2][k]!) / 2) as V3;
        // (the eye's geodetic place and its look at the frame's centre)
        const E = await app.js<{ lat: number; lon: number; h: number }>(`(() => {
          const p = ${JSON.stringify(back)}, A = 6378137, f = 1 / 298.257223563, e2 = f * (2 - f), b = A * (1 - f), ep2 = (A * A - b * b) / (b * b);
          const r = Math.hypot(p[0], p[1]), th = Math.atan2(p[2] * A, r * b);
          const lat = Math.atan2(p[2] + ep2 * b * Math.sin(th) ** 3, r - e2 * A * Math.cos(th) ** 3), lon = Math.atan2(p[1], p[0]);
          const N = A / Math.sqrt(1 - e2 * Math.sin(lat) ** 2);
          return { lat: lat * 180 / Math.PI, lon: lon * 180 / Math.PI, h: r / Math.cos(lat) - N }; })()`);
        const U = [Math.cos(E.lat * D) * Math.cos(E.lon * D), Math.cos(E.lat * D) * Math.sin(E.lon * D), Math.sin(E.lat * D)];
        const Ea = [-Math.sin(E.lon * D), Math.cos(E.lon * D), 0];
        const No = [-Math.sin(E.lat * D) * Math.cos(E.lon * D), -Math.sin(E.lat * D) * Math.sin(E.lon * D), Math.cos(E.lat * D)];
        const v = [0, 1, 2].map((k) => c[k]! - back[k]!);
        const yaw = Math.atan2(dot(v, Ea), dot(v, No)) / D,
          pitch = Math.asin(dot(v, U) / Math.hypot(...v)) / D;
        // (straight down: the look's heading undefined — the photo's own)
        await eyeAt(E.lat, E.lon, E.h, P.pitch < -80 ? P.yaw : yaw, Math.max(-89.5, pitch), 60, `${id}'s frame`);
        const C = (await cam())!;
        const quad = Q.map((p) => project(C, p));
        if (
          !check(
            quad.every((q) => !!q),
            `${id}: its frame ahead of the eye`,
          )
        )
          continue;
        const q = quad as { x: number; y: number }[];
        const ab = await abPhotos(`4-${id}`, q);
        console.log(
          `  ${id}: quad ${q.map((p) => `${p.x.toFixed(0)},${p.y.toFixed(0)}`).join(" ")} · changed in ${(100 * ab.inShare).toFixed(1)} % (${ab.inN} px), out ${(100 * ab.outShare).toFixed(2)} %`,
        );
        check(ab.inN > 2000, `${id}: the frame large on screen (${ab.inN} samples)`);
        // (not all: the card's plain colour can match the scene behind it here and there — e1's is a sky blue)
        check(ab.inShare > 0.8, `${id}: the picture drawn over its whole frame (${(100 * ab.inShare).toFixed(1)} % changed)`);
        check(ab.outShare < 0.005, `${id}: nothing drawn outside its frame (${(100 * ab.outShare).toFixed(2)} %)`);
        // (the test card the right way round: red top-left, green top-right, blue bottom band)
        const at = (u: number, w: number) => {
          const p = [0, 1, 2].map((k) => Q[0][k]! + u * (Q[1][k]! - Q[0][k]!) + w * (Q[3][k]! - Q[0][k]!));
          const s = project(C, p)!;
          return px(ab.a, s.x * ab.s, s.y * ab.s);
        };
        // (each of its colours read on a 6 × 4 grid inside its zone, its share kept: a label over the view — a live aircraft's
        // over e1's green, 10 Dec — covers a point, not the zone)
        const zone = (u0: number, u1: number, w0: number, w1: number, ok: (c: [number, number, number]) => boolean) => {
          let n = 0,
            good = 0;
          for (let i = 0; i < 6; i++)
            for (let j = 0; j < 4; j++) {
              n++;
              if (ok(at(u0 + ((i + 0.5) / 6) * (u1 - u0), w0 + ((j + 0.5) / 4) * (w1 - w0)))) good++;
            }
          return good / n;
        };
        const red = zone(0.07, 0.22, 0.08, 0.27, (c) => c[0] > c[1] + 60 && c[0] > c[2] + 60),
          green = zone(0.78, 0.93, 0.08, 0.27, (c) => c[1] > c[0] + 60 && c[1] > c[2] + 40),
          blue = zone(0.25, 0.75, 0.85, 0.92, (c) => c[2] > c[0] + 60 && c[2] > c[1] + 40);
        console.log(
          `  ${id}: card red ${(100 * red).toFixed(0)} % · green ${(100 * green).toFixed(0)} % · blue ${(100 * blue).toFixed(0)} % of their zones`,
        );
        check(
          red >= 0.75 && green >= 0.75 && blue >= 0.75,
          `${id}: the picture the right way round (red top-left, green top-right, blue bottom)`,
        );
      }
      await app.stepDone("cadres", problems.length === 0);

      // ---------------------------------------------------------------- 5
      await app.step("5 · derrière la tour");
      // (e1 looks north at the tower 207 m off: its frame 260 m ahead stands behind it, 150 m ahead before it — the eye 40 m behind e1)
      const P1 = poses.get("e1")!;
      const back1 = makePose({
        ...P1,
        lat: P1.lat - (40 * Math.cos(P1.yaw * D)) / 111_132,
        lon: P1.lon - (40 * Math.sin(P1.yaw * D)) / (111_320 * Math.cos(P1.lat * D)),
      });
      const towerScreen = async () => {
        const C = (await cam())!;
        const gT = await app.js<number>(`__bh.relief("earth", ${TOWER.lat}, ${TOWER.lon})`);
        return project(C, ecef(TOWER.lat, TOWER.lon, gT + 120));
      };
      const depth: Record<string, { inShare: number; kept: number; keptAt: { x: number; y: number } | null }> = {};
      for (const dist of [150, 260]) {
        check(
          (await app.js<string | null>(`__bh.gis.photos.frame(${JSON.stringify(rowOf.get("e1")?.id)}, ${dist})`)) === null,
          `e1's frame at ${dist} m`,
        );
        await eyeAt(back1.lat, back1.lon, back1.h, P1.yaw, P1.pitch, 60, `behind e1 (frame ${dist} m)`);
        const C = (await cam())!;
        const q = photoFrame(P1, dist).map((p) => project(C, p)) as { x: number; y: number }[];
        const ab = await abPhotos(`5-${dist}`, q);
        depth[dist] = ab;
        const T = await towerScreen();
        console.log(
          `  frame ${dist} m: changed ${(100 * ab.inShare).toFixed(1)} %, kept ${(100 * ab.kept).toFixed(1)} % at ${ab.keptAt ? `${ab.keptAt.x.toFixed(0)},${ab.keptAt.y.toFixed(0)}` : "-"} · the tower at ${T ? `${T.x.toFixed(0)},${T.y.toFixed(0)}` : "-"}`,
        );
        if (dist === 150)
          check(ab.kept < 0.01, `before the tower (150 m): nothing of the frame hidden (${(100 * ab.kept).toFixed(2)} % kept)`);
        else {
          check(ab.kept > 0.02, `behind the tower (260 m): the tower hides part of the frame (${(100 * ab.kept).toFixed(1)} % kept)`);
          check(
            !!T && !!ab.keptAt && Math.abs(ab.keptAt.x - T.x) < 80,
            `the hidden part round the tower's column (x ${ab.keptAt?.x.toFixed(0)} vs ${T?.x.toFixed(0)})`,
          );
        }
      }
      await app.js(`__bh.gis.photos.frame(${JSON.stringify(rowOf.get("e1")?.id)}, 20)`);
      await app.stepDone("profondeur", problems.length === 0);

      // ---------------------------------------------------------------- 6
      await app.step("6 · voir depuis");
      const id2 = rowOf.get("e2")?.id ?? "";
      await app.js(`(__bh.gis.select(${JSON.stringify(id2)}), 1)`);
      const btn = await app.waitOptional(`!!document.querySelector('[data-testid="gis-photo-view"]')`, 10_000);
      check(btn !== null, "the photo's card: « Voir depuis la photo »");
      await app.click('[data-testid="gis-photo-view"]');
      await app.waitOptional(`__bh.gis.photos.state()?.viewing === ${JSON.stringify(id2)}`, 10_000);
      const st6 = await app.js<{ viewing: string | null; opacity: number; box: Rect | null }>("__bh.gis.photos.state()");
      check(st6.viewing === id2, `seen from e2 (${st6.viewing})`);
      await allIn("seen from e2");
      const P2 = poses.get("e2")!;
      const C6 = (await cam())!;
      const aw = C6.r.width / C6.r.height;
      const vf = aw > P2.aspect ? P2.vfov : (2 * Math.atan((Math.tan((P2.vfov * D) / 2) * P2.aspect) / aw)) / D;
      const off6 = Math.hypot(C6.p0[0] - P2.p[0], C6.p0[1] - P2.p[1], C6.p0[2] - P2.p[2]);
      console.log(
        `  e2: eye ${off6.toFixed(3)} m off, look ${angle(C6.fwd, P2.ax[2]).toFixed(4)}°, up ${angle(C6.up, P2.ax[1]).toFixed(4)}°, fov ${C6.fov} (${vf.toFixed(3)})`,
      );
      check(off6 < 0.05, `the camera at e2's pose (${off6.toFixed(3)} m)`);
      check(angle(C6.fwd, P2.ax[2]) < 0.05 && angle(C6.up, P2.ax[1]) < 0.05, "its look and its up e2's (< 0.05°)");
      check(Math.abs(C6.fov - vf) < 0.01, `its field the photo's (${C6.fov} vs ${vf.toFixed(3)})`);
      const box6 = st6.box;
      check(
        !!box6 && Math.abs(box6.w / box6.h - P2.aspect) < 0.01 && Math.abs(box6.h - C6.ih) < 1,
        `the photo in its box, 4:3 over the window's height (${JSON.stringify(box6)})`,
      );
      // (the bar follows a value set elsewhere: 30 % first, its slider read; then 50 %)
      check((await app.js<string | null>("__bh.gis.photos.set({ opacity: 0.3 })")) === null, "its opacity set to 30 %");
      const op3 = await app.js<string>(`document.querySelector('[data-testid="photo-view-opacity"]')?.value ?? ""`);
      check(op3 === "30", `the bar's slider follows (${op3})`);
      check((await app.js<string | null>("__bh.gis.photos.set({ opacity: 0.5 })")) === null, "its opacity set to 50 %");
      const op = await app.js<string>(`document.querySelector('[data-testid="photo-view-opacity"]')?.value ?? ""`);
      check((await app.js<number>("__bh.gis.photos.state().opacity")) === 0.5, `the opacity 50 % (slider ${op})`);
      await freezeShot(`${OUT}/6-voir-depuis-e2.png`);
      await app.stepDone("voir depuis", problems.length === 0);

      // ---------------------------------------------------------------- 7
      await app.step("7 · l'alignement");
      // (the game's view at e1's pose — nothing of the GIS's lines and frames in it —, shot, its photo's box cut out: the picture)
      await app.js("__bh.gis.photos.close()");
      await levers({ photos: false, segs: false });
      const vf1 = aw > P1.aspect ? P1.vfov : (2 * Math.atan((Math.tan((P1.vfov * D) / 2) * P1.aspect) / aw)) / D;
      await eyeAt(P1.lat, P1.lon, P1.h, P1.yaw, P1.pitch, vf1, "at e1's pose");
      await freezeShot(`${OUT}/7-truth.png`);
      const S = await png(`${OUT}/7-truth.png`);
      const s7 = S.width / C6.iw;
      const bw = Math.round(C6.ih * P1.aspect),
        bh = C6.ih,
        bx = Math.round((C6.iw - bw) / 2);
      const rgb = new Uint8Array(bw * bh * 3);
      for (let y = 0; y < bh; y++)
        for (let x = 0; x < bw; x++) {
          const c = px(S, (bx + x + 0.5) * s7 - 0.5, (y + 0.5) * s7 - 0.5);
          rgb.set(c, 3 * (y * bw + x));
        }
      const picture = writePng(bw, bh, rgb);
      await Bun.write(`${OUT}/7-picture.png`, picture);
      // (two KML PhotoOverlays of it: e1's pose — its height over the sea (the fixture's), tilt = pitch + 90, its ViewVolume —, and
      // the same 2° off in heading)
      const kmlAlt = Number(
        new TextDecoder().decode((await unzip(kmz)).get("doc.kml")!).match(/<PhotoOverlay id="e1">[\s\S]*?<altitude>([\d.]+)</)![1],
      );
      const hf = (Math.atan(Math.tan((P1.vfov * D) / 2) * P1.aspect) / D).toFixed(6);
      const overlay = (id: string, heading: number) =>
        `<PhotoOverlay id="${id}"><name>${id}</name><Camera><longitude>${P1.lon}</longitude><latitude>${P1.lat}</latitude><altitude>${kmlAlt}</altitude><heading>${heading}</heading><tilt>${P1.pitch + 90}</tilt><roll>0</roll><altitudeMode>absolute</altitudeMode></Camera><Icon><href>truth.png</href></Icon><ViewVolume><leftFov>-${hf}</leftFov><rightFov>${hf}</rightFov><bottomFov>-${P1.vfov / 2}</bottomFov><topFov>${P1.vfov / 2}</topFov><near>20</near></ViewVolume><Point><coordinates>${P1.lon},${P1.lat},${kmlAlt}</coordinates></Point></PhotoOverlay>`;
      const kml = `<?xml version="1.0" encoding="UTF-8"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>alignment</name>${overlay("align-ok", P1.yaw)}${overlay("align-off", P1.yaw + 2)}</Document></kml>`;
      const zip = await zipWrite([
        { name: "doc.kml", data: new TextEncoder().encode(kml), deflate: true },
        { name: "truth.png", data: picture },
      ]);
      const src7 = await app.js<{ state: string; error: string | null }>(
        `__bh.gis.addFile("alignment.kmz", Uint8Array.from(atob(${JSON.stringify(Buffer.from(zip).toString("base64"))}), (c) => c.charCodeAt(0)))`,
      );
      check(src7.state === "ready", `the alignment's KMZ ready (${src7.state}${src7.error ? `: ${src7.error}` : ""})`);
      await app.waitOptional(
        `__bh.gis.photos.list().filter((p) => p.name.startsWith("align-") && p.picture && p.pose).length === 2`,
        20_000,
      );
      const rows7 = await app.js<Row[]>("__bh.gis.photos.list()");
      const ok7 = rows7.find((r) => r.name === "align-ok"),
        off7 = rows7.find((r) => r.name === "align-off");
      const dh = ok7?.pose ? ok7.pose.h - P1.h : NaN;
      check(!!ok7?.pose && ok7.pose.source === "kml" && Math.abs(dh) < 0.15, `the KML's height + N = the manifest's (${dh.toFixed(3)} m)`);
      check(
        !!ok7?.pose && Math.abs(ok7.pose.vfov - P1.vfov) < 0.01 && Math.abs(ok7.pose.aspect - P1.aspect) < 0.001,
        "the KML's field the photo's",
      );
      /** seen from a photo, its opacity 0: the view under it against the picture in its box (the bar left out) */
      const under = async (row: Row | undefined, tag: string) => {
        if (!row) return { share: 1, mean: 255 };
        check(
          (await app.js<string | null>(`__bh.gis.photos.view(${JSON.stringify(row.id)}, { opacity: 0, wipe: 1 })`)) === null,
          `seen from ${tag}`,
        );
        await allIn(`seen from ${tag}`);
        await freezeShot(`${OUT}/7-${tag}-under.png`);
        const G = await png(`${OUT}/7-${tag}-under.png`);
        const pic = readPng(picture);
        const bar =
          await app.js<Rect | null>(`(() => { const b = document.querySelector('[data-testid="photo-view-close"]')?.parentElement?.getBoundingClientRect();
          return b ? { x: b.left - 4, y: b.top - 4, w: b.width + 8, h: b.height + 8 } : null; })()`);
        const panel =
          await app.js<Rect | null>(`(() => { const b = document.querySelector('[data-testid="gis-panel"]')?.getBoundingClientRect();
          return b && b.width ? { x: b.left, y: b.top, w: b.width, h: b.height } : null; })()`);
        const box = (await app.js<{ box: Rect | null }>("__bh.gis.photos.state()")).box;
        let n = 0,
          d = 0,
          sum = 0;
        for (let y = 2; y < bh - 2; y += 2)
          for (let x = 2; x < bw - 2; x += 2) {
            const X = bx + x,
              Y = y;
            if (inRect(bar, X, Y) || inRect(panel, X, Y)) continue;
            const g = px(G, (X + 0.5) * s7 - 0.5, (Y + 0.5) * s7 - 0.5),
              p = px(pic, x, y);
            const m = Math.max(Math.abs(g[0] - p[0]), Math.abs(g[1] - p[1]), Math.abs(g[2] - p[2]));
            n++;
            sum += m;
            if (m > 40) d++;
          }
        const r = { share: d / Math.max(1, n), mean: sum / Math.max(1, n), box };
        console.log(
          `  ${tag}: the view under the photo against it — ${(100 * r.share).toFixed(2)} % differ, mean ${r.mean.toFixed(1)} (box ${JSON.stringify(box)})`,
        );
        return r;
      };
      // (the camera before the photos seen from: e1's pose, its field — given back at Escape)
      const fovBefore = await app.js<number>("__bh.settings.fov");
      const A = await under(ok7, "align-ok");
      check(
        A.share < 0.03,
        `A/A: seen from the KML photo of the view, the view under it is the picture (${(100 * A.share).toFixed(2)} % differ)`,
      );
      // (the overlay itself: opaque, it shows the picture where the view was)
      await app.js("__bh.gis.photos.set({ opacity: 1 })");
      await freezeShot(`${OUT}/7-align-ok-photo.png`);
      const O = await png(`${OUT}/7-align-ok-photo.png`);
      const pic = readPng(picture);
      const panel7 =
        await app.js<Rect | null>(`(() => { const b = document.querySelector('[data-testid="gis-panel"]')?.getBoundingClientRect();
        return b && b.width ? { x: b.left, y: b.top, w: b.width, h: b.height } : null; })()`);
      let on = 0,
        od = 0;
      for (let y = 20; y < bh - 120; y += 3)
        for (let x = 20; x < bw - 20; x += 3) {
          if (inRect(panel7, bx + x, y)) continue;
          const g = px(O, (bx + x + 0.5) * s7 - 0.5, (y + 0.5) * s7 - 0.5),
            p = px(pic, x, y);
          on++;
          if (Math.max(Math.abs(g[0] - p[0]), Math.abs(g[1] - p[1]), Math.abs(g[2] - p[2])) > 40) od++;
        }
      check(
        od / Math.max(1, on) < 0.03,
        `the photo drawn opaque in its box is the picture (${((100 * od) / Math.max(1, on)).toFixed(2)} % differ)`,
      );
      const B = await under(off7, "align-off");
      check(
        B.share > 0.15,
        `positive witness: the same picture 2° off, the view under it visibly not (${(100 * B.share).toFixed(2)} % differ)`,
      );
      await levers({ photos: true, segs: true });
      await app.stepDone("alignement", problems.length === 0);

      // ---------------------------------------------------------------- 8
      await app.step("8 · Échap");
      await app.js("__bh.gis.photos.set({ opacity: 0.6, wipe: 0.5 })");
      await app.snap(`${OUT}/8-rideau.png`);
      await app.press("Escape");
      await app.waitOptional("__bh.gis.photos.state()?.viewing === null", 5_000);
      const st8 = await app.js<{ viewing: string | null }>("__bh.gis.photos.state()");
      const hidden = await app.js<boolean>(`!!document.querySelector('[data-testid="photo-view"]')?.hidden`);
      const fov8 = await app.js<number>("__bh.settings.fov");
      check(st8.viewing === null && hidden, `Escape: the photo off (${st8.viewing}, hidden ${hidden})`);
      check(Math.abs(fov8 - fovBefore) < 1e-6, `the field before the photos given back (${fov8} vs ${fovBefore}; the player's ${fov0})`);
      const errs = await app.js<string[]>("(__bh.errors?.() ?? []).map(String)").catch(() => [] as string[]);
      check(!errs.length, `no page error (${errs.slice(0, 3).join(" | ")})`);
      await app.stepDone("Échap", problems.length === 0);
    } finally {
      await app.quit();
    }
    expect(problems).toEqual([]);
  },
  1_200_000,
);
