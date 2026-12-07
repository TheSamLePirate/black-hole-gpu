import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { gpuTimes, passesJs } from "./lib/bridge-views";
import { readPng } from "./lib/png";

// The GIS viewer's first example, the Eiffel Tower (docs/PLAN-GIS-VIEWER-AAA.md G4-3D, fourth lot — Sam, 5 Dec 2026: « des objets
// 3D cool de bonne qualité, comme la tour Eiffel »): the panel's « Examples » adds it (scripts/build-gis-samples.ts: CC BY 4.0 model,
// placed on the BD TOPO's footprint of its base), the game's buildings under it left out (system/building-masks.ts), a real click
// on it selects it, « Aller à » frames it whole, hiding its layer gives the game's buildings back; its cost against them. Its
// shadows (Sam, 5 Dec 2026: « les objets 3D sont-ils ombrés et éclairés correctement ? »): on the ground from above, on itself
// framed — each against the same frozen view with `ship.gisCast` off (the negative witness: no shadow then).
// Steps: 1 boot · 2 Paris without it · 3 the example · 4 its place from above (its shadow on the ground) · 5 a click · 6 the
// framing (its shadow on itself) · 7 its layer hidden · 8 its cost · 9 errors.
// Shots in remote-results/gis-eiffel/. Each failed check is collected (the test goes on) and said at the end.
// One IGN-heavy e2e at a time across the two Macs (Paris's tiles). Duration: 302 s on kerr-mini (5 Dec 2026, run 20261205-210018).
// Done when: the nine steps said.
afterAll(stopServer);

const OUT = "remote-results/gis-eiffel";
const HASH = "scene=game:artemis";
const C = { lat: 48.858256, lon: 2.2945 };
/** the example's view (gis/samples.ts): from the Trocadéro, 60 m up, at the tower's second floor */
const FROM = { lat: 48.8636, lon: 2.2868, agl: 60 };
const AIM = { ...C, agl: 115 };
const KM = 1 / 111_320;
const lonAt = (east: number) => C.lon + (east * KM) / Math.cos((C.lat * Math.PI) / 180);
const latAt = (north: number) => C.lat + north / 111_132;

type Pt = { x: number; y: number; fx: number; fy: number; dist: number } | null;
type Models = {
  made: number;
  failed: number;
  drawn: number;
  masks: number;
  masked: { near: number; far: number };
  overgroundRemasked?: number;
  overgroundCutWrites?: number;
  placed: { id: string; lat: number; lon: number; h: number }[];
};

test.skipIf(!E2E)(
  "the GIS viewer's Eiffel Tower example: placed on its footprint, the game's buildings under it left out, clicked, framed, hidden, its cost",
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
      "2 · Paris sans la tour",
      "3 · l'exemple",
      "4 · sa place vue d'au-dessus",
      "5 · un clic",
      "6 · le cadrage",
      "7 · la couche masquée",
      "8 · son coût",
      "8b · le fil principal à son chargement",
      "9 · erreurs",
    ]);
    await app.js(`(() => { window.__gisToScreen = (lat, lon, h) => {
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
    }; return 1; })()`);
    const toScreen = (lat: number, lon: number, h: number) => app.js<Pt>(`window.__gisToScreen(${lat}, ${lon}, ${h})`);
    const models = () => app.js<Models | null>("(__bh.touch(), __bh.gis.state().models)");
    const relief = (lat: number, lon: number) => app.js<number>(`__bh.relief("earth", ${lat}, ${lon})`);
    const look = (from: object, aim: object) => app.js<string | null>(`__bh.gis.look(${JSON.stringify(from)}, ${JSON.stringify(aim)})`);
    // (the ground, the scene and the near buildings' cells in)
    const ready = `(() => { const r = __bh.renderer, sc = r.earthScenery.stats(), nm = r.nearMeshes?.stats(); __bh.touch();
      return r.earthMaps.tier === "high" && r.earthTiles.pending === 0 && r.earthTiles.orthoPending === 0 && !r.earthSurface.pending
        && (sc.status === "ready" || sc.status === "altitude") && !sc.pending && (!nm || nm.missing === 0); })()`;
    const groundIn = async (what: string) => {
      const ok = await app.waitProgress(ready, what, { stallMs: 30_000, maxMs: 60_000 }).then(
        () => true,
        (e) => (console.log(`  (not in: ${String(e).slice(0, 300)})`), false),
      );
      check(ok, `${what} in within 60 s`);
      await app.settled(60_000);
    };
    /** the tower's triangles drawn at the last frame (the craft's pass's draws: its level of detail) */
    const towerTris = () =>
      app.js<number>(`(__bh.renderer.ship.lastDraws ?? []).filter((d) => d.id.startsWith("gis:")).reduce((s, d) => s + d.tris, 0)`);
    /** The frozen view shot again with the GIS objects' shadows off (ship.gisCast): the pixels the shadows darkened — darker by more
     *  than 12 % with them, in a box [fx0, fy0, fx1, fy1] of the frame — counted, their centroid [frame fractions]. */
    const castDiff = async (on: string, off: string, box: [number, number, number, number]) => {
      await app.js("(__bh.freeze(true), __bh.renderer.ship.gisCast = false, true)");
      await Bun.sleep(1500);
      await app.shot(off);
      await app.js("(__bh.renderer.ship.gisCast = true, true)");
      const a = readPng(new Uint8Array(await Bun.file(on).arrayBuffer())),
        b = readPng(new Uint8Array(await Bun.file(off).arrayBuffer()));
      const lum = (p: typeof a, i: number) =>
        0.2126 * p.data[i * p.channels]! + 0.7152 * p.data[i * p.channels + 1]! + 0.0722 * p.data[i * p.channels + 2]!;
      let n = 0,
        sx = 0,
        sy = 0,
        all = 0;
      for (let y = Math.floor(box[1] * a.height); y < box[3] * a.height; y++)
        for (let x = Math.floor(box[0] * a.width); x < box[2] * a.width; x++) {
          const i = y * a.width + x;
          const la = lum(a, i),
            lb = lum(b, i);
          all++;
          if (lb > 12 && la < 0.88 * lb) {
            n++;
            sx += x / a.width;
            sy += y / a.height;
          }
        }
      return { share: n / Math.max(all, 1), n, cx: n ? sx / n : -1, cy: n ? sy / n : -1 };
    };
    const freezeShot = async (file: string) => {
      // (the image settled first: the scene, the cells, the temporal history — a shot at 3 fps after a move showed a ghost)
      await app.settled(30_000);
      await Bun.sleep(1000);
      await app.js("(__bh.freeze(true), true)");
      await Bun.sleep(1500);
      await app.shot(file);
      await app.js("(__bh.freeze(false), true)");
    };
    /** waits (≤ maxS, a count each 2 s) for the objects' state to satisfy `ok` */
    const waitModels = async (ok: (m: Models | null) => boolean, what: string, maxS = 30) => {
      let m: Models | null = null;
      for (let k = 0; k < maxS * 2; k++) {
        m = await models();
        if (ok(m)) break;
        if (k % 4 === 3)
          console.log(
            `  … ${what}: ${m?.made ?? 0} made, ${m?.drawn ?? 0} drawn, masks ${m?.masks ?? 0}, masked ${JSON.stringify(m?.masked)} (${(k + 1) / 2} s)`,
          );
        await Bun.sleep(500);
      }
      return m;
    };
    let sid = "";
    try {
      // ---------------------------------------------------------------- 1
      await app.step("1 · démarrage");
      // (a clear sky — Sam, 5 Dec: « règle weather fair et couverture nuageuse à 0 » —: the Sun's light whole, the shadows judged)
      await app.js(`(() => { Object.assign(__bh.settings, { ship: false, earthPipeline: "raster", dof: false, motionBlur: 0,
        weather: "fair", earthClouds: 0 });
        __bh.game.setDate("2026-07-10T08:00:00Z"); __bh.touch(); return 1; })()`);
      check((await app.js<string | null>("__bh.gis.open()")) === null, "open() in the free camera without a craft");
      const ex = await app.js<{ id: string; title: string; credit: string }[]>("__bh.gis.examples()");
      check(
        ex.some((e) => e.id === "tour-eiffel"),
        `the examples list the Eiffel Tower (${JSON.stringify(ex.map((e) => e.id))})`,
      );
      await app.stepDone("prêt", true);

      // ---------------------------------------------------------------- 2
      await app.step("2 · Paris sans la tour");
      const defaultTower = '__bh.gis.sources().find((s) => s.title === "Tour Eiffel" && s.state === "ready")';
      await app.waitProgress(`!!(${defaultTower})`, "la Tour Eiffel active par défaut", { maxMs: 30_000 });
      await app.js(`__bh.gis.remove((${defaultTower}).id)`);
      check((await look(FROM, AIM)) === null, "look() from the Trocadéro");
      await groundIn("Paris's ground and buildings");
      check((await look(FROM, AIM)) === null, "look() again on the ground loaded");
      await Bun.sleep(1500);
      await freezeShot(`${OUT}/00-sans.png`);
      const m0 = await models();
      check(!m0 || (m0.masked.near === 0 && m0.masked.far === 0), `no building masked before (${JSON.stringify(m0?.masked)})`);
      await app.stepDone("Paris chargé", true);

      // ---------------------------------------------------------------- 3
      await app.step("3 · l'exemple");
      const t3 = Date.now();
      sid = (await app.js<string | null>(`__bh.gis.example("tour-eiffel")`)) ?? "";
      const src = await app.js<{ state: string; error: string | null; notes: string[] } | null>(
        `__bh.gis.state().sources.find((s) => s.id === ${JSON.stringify(sid)}) ?? null`,
      );
      console.log(`  example → ${sid} ${JSON.stringify(src)} (${Date.now() - t3} ms)`);
      check(src?.state === "ready", `the example ready (${src?.state}${src?.error ? `: ${src.error}` : ""})`);
      const m1 = await waitModels((m) => !!m && m.drawn >= 1 && m.masks >= 1 && m.masked.near >= 3, "the tower drawn and its masks", 40);
      console.log(`  models: ${JSON.stringify({ ...m1, placed: m1?.placed })} (${((Date.now() - t3) / 1000).toFixed(1)} s from the click)`);
      check(!!m1 && m1.failed === 0, `the tower not failed (${m1?.failed})`);
      check(!!m1 && m1.drawn >= 1, `the tower drawn (${m1?.drawn})`);
      // (the BD TOPO's four « Tour, donjon » under it — 162699, 162158, 162159, 162160 —; the kiosk by the north pillar kept)
      check(!!m1 && m1.masked.near >= 3 && m1.masked.near <= 6, `the game's tower buildings left out (${m1?.masked.near} near)`);
      // (the far levels' overground — the IGN's surface model, the real tower's lattice in it — cut under it: its tiles put again;
      // 5 Dec, without it, a dark block of it round the second floor from the Trocadéro once the J8 boxes went)
      // (the scene made again under the mask — its street lamps and wind turbines there left out: Sam, 5 Dec, « ya 2 lampadaires au
      // milieu de la tour … ou alors c'est des éoliennes »; OSM's two turbines of its second floor stood on the ground)
      {
        let st: { status: string; lampsMasked: number; turbinesMasked: number } | null = null;
        for (let k = 0; k < 20; k++) {
          st = await app.js(
            "(() => { const s = __bh.renderer.earthScenery.stats(); return { status: s.status, lampsMasked: s.lampsMasked, turbinesMasked: s.turbinesMasked }; })()",
          );
          if (st?.status === "ready" && (st.lampsMasked > 0 || st.turbinesMasked > 0)) break;
          if (k % 3 === 0) console.log(`  … the scene under the mask: ${k * 1.5} s — ${JSON.stringify(st)}`);
          await Bun.sleep(1500);
        }
        const mk = await models();
        console.log(`  under the tower: scene ${JSON.stringify(st)} · far lamps ${JSON.stringify(mk?.masked)}`);
        check(
          (st?.lampsMasked ?? 0) + (st?.turbinesMasked ?? 0) > 0,
          `the street lamps or wind turbines under it left out (${st?.lampsMasked} lamps, ${st?.turbinesMasked} turbines)`,
        );
      }
      // (put again when drawn already, or cut as they are written when they come after the mask — 5 Dec, a run had none put again)
      const m1c = await waitModels((m) => (m?.overgroundCutWrites ?? 0) > 0, "a relief tile written with its overground cut", 20);
      check(
        (m1c?.overgroundCutWrites ?? 0) > 0,
        `the relief's tiles written with their overground cut (${m1c?.overgroundCutWrites}; ${m1c?.overgroundRemasked} put again)`,
      );
      const fid = await app.js<string | null>(`__bh.gis.find("Tour Eiffel", 5).find((f) => f.type === "Point")?.id ?? null`);
      const ext = fid
        ? await app.js<{ rings: number[][][]; hLow: number; hHigh: number } | null>(`__bh.gis.extent(${JSON.stringify(fid)})`)
        : null;
      const g0 = await relief(C.lat, C.lon);
      console.log(
        `  extent: ${ext ? `${ext.rings[0]!.length} corners, ${ext.hLow.toFixed(1)}…${ext.hHigh.toFixed(1)} m` : "none"}; ground ${g0.toFixed(1)} m`,
      );
      check(!!ext && Math.abs(ext.hHigh - g0 - 303.5) < 4, `its top 303.5 m over the ground (${ext ? (ext.hHigh - g0).toFixed(1) : "?"})`);
      check((await look(FROM, AIM)) === null, "the example's view");
      await Bun.sleep(2500);
      await freezeShot(`${OUT}/01-tour.png`);
      // (its levels of detail made in the CPU worker meanwhile: from the Trocadéro, 1 km, a coarser one than its 559 000 triangles)
      let lodTris = await towerTris();
      for (let k = 0; k < 20 && lodTris >= 559_000; k++) {
        await Bun.sleep(500);
        lodTris = await towerTris();
      }
      console.log(`  the tower drawn with ${lodTris} triangles from the Trocadéro`);
      check(lodTris > 0 && lodTris < 559_000, `a level of detail drawn from 1 km (${lodTris} triangles, whole 559 000)`);
      await app.stepDone(`${m1?.masked.near ?? 0} bâtiments retirés`, !!m1 && m1.drawn >= 1);

      // ---------------------------------------------------------------- 4
      await app.step("4 · sa place vue d'au-dessus");
      // (from 700 m over a point 60 m south, the tower's base: its plinths at the four tips — N, E, S, W 86 m from the centre, the
      // BD TOPO's — inside at 76 m, the ground outside at 98 m)
      const gs = await relief(latAt(-60), C.lon);
      check((await look({ lat: latAt(-60), lon: C.lon, agl: 700 + g0 - gs }, { ...C, agl: 0 })) === null, "look() down at the base");
      await Bun.sleep(3000);
      await app.js("(__bh.freeze(true), true)");
      await Bun.sleep(1500);
      await app.shot(`${OUT}/02-dessus.png`);
      const dirs = [
        { k: "N", e: 0, n: 1 },
        { k: "E", e: 1, n: 0 },
        { k: "S", e: 0, n: -1 },
        { k: "W", e: -1, n: 0 },
      ];
      // (the leg is a lattice: one pixel may fall between two beams — 5 Dec, E at 76 m read the ground through it; inside, one of four
      // points 70…79 m on the tower; outside, none of two at 98 and 104 m)
      const hits: string[] = [];
      for (const d of dirs)
        for (const [rs, want] of [
          [[70, 73, 76, 79], true],
          [[98, 104], false],
        ] as const) {
          const got: string[] = [];
          for (const r of rs) {
            const p = await toScreen(latAt(d.n * r), lonAt(d.e * r), g0 + 1.5);
            if (!p) {
              check(false, `the ${d.k} tip at ${r} m on screen`);
              continue;
            }
            const s = await app.js<{ craft: number | null; ground: number } | null>(
              `__bh.renderer.surfaceAt(${p.fx}, ${p.fy}).then((s) => s && { craft: s.craft, ground: s.ground })`,
            );
            got.push(`${r}${s?.craft != null ? "T" : "s"}`);
          }
          const isTower = got.some((g) => g.endsWith("T"));
          hits.push(`${d.k}:${got.join(",")}`);
          check(isTower === want, `${d.k} at ${rs.join("/")} m: ${want ? "the tower's plinth" : "the ground"} (${got.join(" ")})`);
        }
      console.log(`  probes: ${hits.join(" ")}`);
      // (its shadow on the ground: the view from above against it with the objects' shadows off — 10 h in Paris, the Sun to the
      // south-east: a shadow to the north-west of the base)
      {
        const base = await toScreen(C.lat, C.lon, g0);
        const d = await castDiff(`${OUT}/02-dessus.png`, `${OUT}/02-dessus-sans-ombre.png`, [0, 0.06, 0.78, 1]);
        console.log(`  shadow from above: ${JSON.stringify(d)} — base at ${base ? `${base.fx.toFixed(3)}, ${base.fy.toFixed(3)}` : "?"}`);
        check(d.share > 0.003, `its shadow on the ground from above (${(100 * d.share).toFixed(2)} % of the view darkened)`);
      }
      await app.js("(__bh.freeze(false), true)");
      await app.stepDone(hits.join(" "), true);

      // ---------------------------------------------------------------- 5
      await app.step("5 · un clic");
      check((await look(FROM, AIM)) === null, "back to the Trocadéro");
      await Bun.sleep(2500);
      await app.js("(__bh.gis.select(null), true)");
      // (on the tower: the first of its points seen there — `surfaceAt` the craft pass's instance —, along its axis from its first
      // floor up, then its legs: the first floor is a ring round a void, a lattice is mostly air — 5 Dec, a click at its centre's
      // 60 m met the ground through the void)
      let pc: Pt = null;
      for (const [e, n, h] of [
        [0, 0, 57],
        [0, 0, 62],
        [0, 0, 120],
        [0, 0, 160],
        [0, 0, 200],
        [-30, 30, 30],
        [30, 30, 30],
        [-30, -30, 30],
        [30, -30, 30],
      ] as const) {
        const p = await toScreen(latAt(n), lonAt(e), g0 + h);
        if (!p) continue;
        const s = await app.js<{ craft: number | null } | null>(
          `__bh.renderer.surfaceAt(${p.fx}, ${p.fy}).then((s) => s && { craft: s.craft })`,
        );
        if (s?.craft != null) {
          pc = p;
          console.log(`  the click on the tower at ${e} E ${n} N ${h} m`);
          break;
        }
      }
      let picked: string | null = null;
      if (pc) {
        const top = await app.js<string>(
          `(() => { const e = document.elementFromPoint(${pc.x}, ${pc.y}); return e ? e.tagName + "." + e.className : "none"; })()`,
        );
        check(top.startsWith("CANVAS"), `the canvas under the click (${top})`);
        await app.mouse("move", pc.x, pc.y);
        await app.mouse("down", pc.x, pc.y);
        await Bun.sleep(60);
        await app.mouse("up", pc.x, pc.y);
        for (let k = 0; k < 10 && !picked; k++) {
          await Bun.sleep(200);
          picked = await app.js<string | null>("__bh.gis.state().selected?.id ?? null");
        }
      }
      check(!!fid && picked === fid, `the click selected the tower (${picked} — want ${fid})`);
      await Bun.sleep(1500);
      await freezeShot(`${OUT}/03-clic.png`);
      await app.stepDone(picked === fid ? "sélectionnée" : "non", picked === fid);

      // ---------------------------------------------------------------- 6
      await app.step("6 · le cadrage");
      const why = fid ? await app.js<string | null>(`__bh.gis.goto(${JSON.stringify(fid)})`) : "no feature";
      check(why === null, `« Aller à » the tower (${why ?? "ok"})`);
      await Bun.sleep(3000);
      const foot = await toScreen(C.lat, C.lon, g0 + 2),
        tip = await toScreen(C.lat, C.lon, (ext?.hHigh ?? g0 + 303) - 1);
      const inside = (p: Pt) => !!p && p.fx > 0.02 && p.fx < 0.98 && p.fy > 0.02 && p.fy < 0.98;
      console.log(`  framed: foot ${JSON.stringify(foot)} tip ${JSON.stringify(tip)}`);
      check(inside(foot) && inside(tip), "its foot and its tip in the frame");
      check(
        !!foot && !!tip && Math.abs(foot.fy - tip.fy) > 0.35,
        `the tower over a third of the frame's height (${foot && tip ? Math.abs(foot.fy - tip.fy).toFixed(2) : "?"})`,
      );
      await freezeShot(`${OUT}/04-cadre.png`);
      // (its shadow on itself — the lattice on its floors and legs —: framed, against the same view with the shadows off)
      if (foot && tip) {
        const d = await castDiff(`${OUT}/04-cadre.png`, `${OUT}/04-cadre-sans-ombre.png`, [
          Math.max(0, foot.fx - 0.22),
          Math.max(0.06, tip.fy),
          Math.min(0.78, foot.fx + 0.22),
          Math.min(1, foot.fy + 0.05),
        ]);
        console.log(`  shadow framed: ${JSON.stringify(d)}`);
        check(d.share > 0.01, `its shadow on itself framed (${(100 * d.share).toFixed(2)} % of its box darkened)`);
      }
      await app.js("(__bh.freeze(false), true)");
      await app.stepDone("cadrée", inside(foot) && inside(tip));

      // ---------------------------------------------------------------- 7
      await app.step("7 · la couche masquée");
      check((await look(FROM, AIM)) === null, "back to the Trocadéro");
      const roots = await app.js<string[]>(`__bh.gis.layers(${JSON.stringify(sid)}).filter((l) => l.parent === null).map((l) => l.id)`);
      for (const id of roots) await app.js(`(__bh.gis.show(${JSON.stringify(id)}, false), true)`);
      const m7 = await waitModels((m) => !!m && m.masked.near === 0 && m.masked.far === 0, "the game's buildings back", 20);
      check(!!m7 && m7.masked.near === 0 && m7.masked.far === 0, `none left out once hidden (${JSON.stringify(m7?.masked)})`);
      await Bun.sleep(2000);
      await freezeShot(`${OUT}/05-couche-masquee.png`);
      for (const id of roots) await app.js(`(__bh.gis.show(${JSON.stringify(id)}, true), true)`);
      const m7b = await waitModels((m) => !!m && m.drawn >= 1 && m.masked.near >= 3, "the tower back", 20);
      check(!!m7b && m7b.masked.near >= 3, `left out again once shown (${JSON.stringify(m7b?.masked)})`);
      await app.stepDone(`${JSON.stringify(m7?.masked)} → ${JSON.stringify(m7b?.masked)}`, true);

      // ---------------------------------------------------------------- 8
      await app.step("8 · son coût");
      // (the same view frozen, five states in a mirrored order, 30 frames each; the ship pass's own lines and the GPU's frame:
      // « sel » the tower shown and selected — the drape drawing its outline —, « tour » shown and not selected — no drape —,
      // « tourS » without the scene's shadow on it (ship.gisSceneShadow off — G4-3D 7th lot: the map from the Sun read on its pixels),
      // « tour0 » the same without its own shadows either (ship.gisCast off), « sans » the layer hidden — the game's buildings back)
      await Bun.sleep(2500);
      await app.js("(__bh.freeze(true), true)");
      await Bun.sleep(1500);
      type Prof = { frames: number; sum: number; passes: Record<string, number>; w: number; h: number };
      const runs: { side: string; p50: number; p95: number; ship: number; near: number }[] = [];
      for (const side of ["sel", "tour", "tourS", "tour0", "sans", "sans", "tour0", "tourS", "tour", "sel"]) {
        const shown = side !== "sans";
        for (const id of roots) await app.js(`(__bh.gis.show(${JSON.stringify(id)}, ${shown}), true)`);
        await app.js(`(__bh.gis.select(${side === "sel" && fid ? JSON.stringify(fid) : "null"}), true)`);
        await app.js(`(__bh.renderer.ship.gisCast = ${side !== "tour0"}, true)`);
        await app.js(`(__bh.renderer.ship.gisSceneShadow = ${side !== "tour0" && side !== "tourS"}, true)`);
        await app.js("(__bh.freeze(false), true)");
        await waitModels((m) => !!m && (shown ? m.drawn >= 1 && m.masked.near >= 3 : m.masked.near === 0), `the ${side} side`, 20);
        await Bun.sleep(2000);
        await app.js("(__bh.freeze(true), true)");
        await Bun.sleep(1500);
        const gpu = await gpuTimes(app);
        const prof = await app.js<Prof>(passesJs(30));
        const sum = (re: RegExp) =>
          +Object.entries(prof.passes)
            .filter(([k]) => re.test(k))
            .reduce((s, [, v]) => s + v, 0)
            .toFixed(2);
        const drapeOn = await app.js<boolean>("__bh.renderer.gisDrapeShown");
        const r = {
          side,
          p50: gpu.p50,
          p95: gpu.p95,
          ship: sum(/^ship/),
          drape: sum(/^gis drape/),
          drapeOn,
          near: sum(/near/i),
          tris: await towerTris(),
        };
        runs.push(r);
        console.log(`  ${side}: ${JSON.stringify(r)} — passes ${JSON.stringify(prof.passes)}`);
      }
      await app.js("(__bh.renderer.ship.gisCast = true, __bh.renderer.ship.gisSceneShadow = true, true)");
      const med = (s: string) => {
        const v = runs.filter((r) => r.side === s).map((r) => r.p50);
        return v.reduce((a, b) => a + b, 0) / Math.max(v.length, 1);
      };
      console.log(
        `  p50 means: sel ${med("sel").toFixed(1)} · tour ${med("tour").toFixed(1)} · tourS ${med("tourS").toFixed(1)} · tour0 ${med("tour0").toFixed(1)} · sans ${med("sans").toFixed(1)} ms` +
          ` — drape ${(med("sel") - med("tour")).toFixed(1)}, scene's shadow ${(med("tour") - med("tourS")).toFixed(1)}, own shadows ${(med("tourS") - med("tour0")).toFixed(1)}, tower ${(med("tour0") - med("sans")).toFixed(1)} ms`,
      );
      await Bun.write(`${OUT}/cost.json`, JSON.stringify(runs, null, 1));
      await app.js("(__bh.freeze(false), true)");
      await app.stepDone(runs.map((r) => `${r.side} ${r.p50}`).join(" · "), true);

      // ---------------------------------------------------------------- 8b
      await app.step("8b · le fil principal à son chargement");
      // (G4-3D, 8th lot: its file read and its vertices made in their worker — gis/model-work.ts — or on the page's thread
      // (__bh.gis.modelsWorker false, as before): the tower taken away and shown again four times, thread, worker, worker, thread,
      // warm — its file in the project's store —; the page's long tasks — PerformanceObserver « longtask », over 50 ms — from the ask
      // to the tower drawn, the same masks and scene made again each time)
      const longTasks = `(() => { window.__lt = []; window.__ltObs?.disconnect();
        window.__ltObs = new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push(Math.round(e.duration)); });
        window.__ltObs.observe({ entryTypes: ["longtask"] }); return 1; })()`;
      const again = async (worker: boolean) => {
        await app.js("(__bh.freeze(false), true)");
        await app.js(`(__bh.gis.remove(${JSON.stringify(sid)}), true)`);
        await waitModels((m) => !!m && m.drawn === 0, "the tower gone", 10);
        await Bun.sleep(2000);
        await app.js(`(__bh.gis.modelsWorker(${worker}), true)`);
        await app.js(longTasks);
        const t = Date.now();
        sid = (await app.js<string | null>(`__bh.gis.example("tour-eiffel")`)) ?? sid;
        const m = await waitModels((q) => !!q && q.drawn >= 1 && q.masks >= 1, `the tower (${worker ? "worker" : "thread"})`, 40);
        const ms = Date.now() - t;
        await Bun.sleep(1000);
        const lt = await app.js<number[]>("(window.__ltObs.disconnect(), window.__lt)");
        return { worker, ms, max: Math.max(0, ...lt), sum: lt.reduce((a, b) => a + b, 0), n: lt.length, drawn: m?.drawn ?? 0 };
      };
      const loads: Awaited<ReturnType<typeof again>>[] = [];
      for (const w of [false, true, true, false]) {
        const r = await again(w);
        loads.push(r);
        console.log(`  ${w ? "worker" : "thread"}: ${JSON.stringify(r)}`);
      }
      await app.js("(__bh.gis.modelsWorker(true), true)");
      const work = await app.js<{ worker: number; inline: number } | null>("__bh.gis.state().models?.work ?? null");
      const avg = (w: boolean, k: "max" | "sum") => {
        const v = loads.filter((r) => r.worker === w).map((r) => r[k]);
        return v.reduce((a, b) => a + b, 0) / Math.max(v.length, 1);
      };
      console.log(
        `  long tasks: thread max ${avg(false, "max").toFixed(0)} ms (sum ${avg(false, "sum").toFixed(0)}), worker max ${avg(true, "max").toFixed(0)} ms (sum ${avg(true, "sum").toFixed(0)}); jobs ${JSON.stringify(work)}`,
      );
      await Bun.write(`${OUT}/load.json`, JSON.stringify(loads, null, 1));
      check(
        loads.every((r) => r.drawn >= 1),
        "the tower drawn each time",
      );
      check(!!work && work.worker >= 4, `its jobs done in the worker (${JSON.stringify(work)})`);
      check(
        avg(true, "max") < avg(false, "max"),
        `the page's longest task shorter with the worker (${avg(true, "max").toFixed(0)} against ${avg(false, "max").toFixed(0)} ms)`,
      );
      await app.stepDone(`plus longue tâche : fil ${avg(false, "max").toFixed(0)} ms, worker ${avg(true, "max").toFixed(0)} ms`, true);

      // ---------------------------------------------------------------- 9
      await app.step("9 · erreurs");
      const notes = await app.js<string[]>(`__bh.gis.state().sources.find((s) => s.id === ${JSON.stringify(sid)})?.notes ?? []`);
      console.log(`  the source's notes: ${JSON.stringify(notes)}`);
      check(!notes.some((n) => /not drawn|not read|failed/i.test(n)), "the tower not noted as not drawn");
      check(app.cdp.errors.length === 0, `no page error (${JSON.stringify(app.cdp.errors).slice(0, 300)})`);
      await app.stepDone(`${problems.length} problème(s)`, !problems.length);
    } finally {
      // (the project emptied: the example not left in the profile's IndexedDB for the next test)
      if (sid) await app.js(`(__bh.gis.remove(${JSON.stringify(sid)}), true)`).catch(() => {});
      console.log(`  ${((Date.now() - t0) / 1000).toFixed(0)} s`);
      app.close();
    }
    if (problems.length) console.log(`  ${problems.length} check(s) failed:\n    - ${problems.join("\n    - ")}`);
    expect(problems).toEqual([]);
  },
  600_000,
);
