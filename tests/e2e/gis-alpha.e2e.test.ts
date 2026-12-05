import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { zipWrite } from "../../src/gis/zip";
import { App, E2E, stopServer } from "./lib/app";
import { encodePng } from "./lib/gis-fixture";
import { readPng } from "./lib/png";

// The GIS objects' cut-out and faded materials (docs/PLAN-GIS-VIEWER-AAA.md G4-3D, transparency): glTF MASK cut where its picture's
// alpha is under the cut-off — in the shading and in the depth pre-pass (what is behind seen through the holes) —, glTF BLEND faded
// by an ordered dither the scene's history averages. A witness GLB made here, in a KMZ, hung 22 m over the Plan de l'Aiguille's
// ground, facing south (KML heading 180), seen from the south: a yellow quad OPAQUE with a picture half transparent (its alpha
// ignored: whole), a magenta one MASK 0.5 with the same picture (half of it) over a cyan plate 2 m behind (seen through the cut half),
// a red one BLEND at alpha 0.5 over a blue plate (half and half); then Khronos's AlphaBlendModeTest (tests/fixtures/gltf-khronos, CC
// BY 4.0) beside them for the eye. The witness: the cut pipelines left out (ship debugSkip "gis-cut"): the pre-pass writes the cut
// half, the cyan plate hidden there.
// Steps: 1 boot · 2 the KMZ and the view · 3 cut and faded · 4 the witness without the cut pipelines · 5 notes.
// Shots in remote-results/gis-alpha/. Each failed check is collected (the test goes on) and said at the end.
// Duration: about 70 s.
// Done when: the quads' colours counted with and without the cut pipelines, Khronos's model shot.
afterAll(stopServer);

const OUT = "remote-results/gis-alpha";
const HASH = "scene=game:artemis";
const FIX = `${import.meta.dir}/../fixtures/gltf-khronos`;
const AT = { lat: 45.905, lon: 6.89 };
const HANG = 22;
const KM = 1 / 111_320;
const lonOf = (east: number) => AT.lon + (east * KM) / Math.cos((AT.lat * Math.PI) / 180);

/** A GLB of upright quads (glTF: x, y up, z front) — [x0, x1, y0, y1, z, material] —, a picture (RGBA PNG) for the materials that
 *  name it. */
function glbQuads(quads: number[][], materials: Record<string, unknown>[], png: Uint8Array): Uint8Array {
  const P: number[] = [],
    N: number[] = [],
    T: number[] = [];
  const prims: { idx: number[]; material: number }[] = [];
  for (const [x0, x1, y0, y1, z, m] of quads as [number, number, number, number, number, number][]) {
    const b = P.length / 3;
    P.push(x0, y0, z, x1, y0, z, x1, y1, z, x0, y1, z);
    N.push(0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1);
    T.push(0, 1, 1, 1, 1, 0, 0, 0);
    prims.push({ idx: [b, b + 1, b + 2, b, b + 2, b + 3], material: m });
  }
  const pos = new Float32Array(P),
    nrm = new Float32Array(N),
    uv = new Float32Array(T),
    ix = new Uint16Array(prims.flatMap((p) => p.idx));
  const pad = (n: number) => (n + 3) & ~3;
  const parts = [new Uint8Array(pos.buffer), new Uint8Array(nrm.buffer), new Uint8Array(uv.buffer), new Uint8Array(ix.buffer), png];
  const offs: number[] = [];
  let len = 0;
  for (const p of parts) {
    offs.push(len);
    len += pad(p.length);
  }
  const bin = new Uint8Array(len);
  parts.forEach((p, i) => bin.set(p, offs[i]!));
  const n = pos.length / 3;
  const json = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [
      {
        primitives: prims.map((p, i) => ({
          attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 },
          indices: 3 + i,
          material: p.material,
        })),
      },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: n, type: "VEC3", min: [-30, -2, -3], max: [30, 10, 1] },
      { bufferView: 1, componentType: 5126, count: n, type: "VEC3" },
      { bufferView: 2, componentType: 5126, count: n, type: "VEC2" },
      ...prims.map((_, i) => ({ bufferView: 3, byteOffset: i * 12, componentType: 5123, count: 6, type: "SCALAR" })),
    ],
    bufferViews: parts.map((p, i) => ({ buffer: 0, byteOffset: offs[i]!, byteLength: p.length })),
    buffers: [{ byteLength: len }],
    images: [{ bufferView: 4, mimeType: "image/png" }],
    textures: [{ source: 0 }],
    materials,
  };
  const j = new TextEncoder().encode(JSON.stringify(json));
  const jl = pad(j.length);
  const out = new Uint8Array(12 + 8 + jl + 8 + len);
  const d = new DataView(out.buffer);
  d.setUint32(0, 0x46546c67, true);
  d.setUint32(4, 2, true);
  d.setUint32(8, out.length, true);
  d.setUint32(12, jl, true);
  d.setUint32(16, 0x4e4f534a, true);
  out.fill(0x20, 20, 20 + jl);
  out.set(j, 20);
  d.setUint32(20 + jl, len, true);
  d.setUint32(24 + jl, 0x004e4942, true);
  out.set(bin, 28 + jl);
  return out;
}

/** the picture: white, transparent on its left half (u < 0.5), opaque on its right */
function halfPicture(): Uint8Array {
  const W = 32;
  const b = new Uint8Array(W * W * 4).fill(255);
  for (let y = 0; y < W; y++) for (let x = 0; x < W / 2; x++) b[(y * W + x) * 4 + 3] = 0;
  return encodePng(W, W, b);
}

const pbr = (c: number[], tex: boolean) => ({ baseColorFactor: c, ...(tex ? { baseColorTexture: { index: 0 } } : {}) });
/** the witness: the materials, then its quads (a yellow opaque one, a magenta masked one over a cyan plate, a red faded one over a
 *  blue plate) */
const WITNESS = glbQuads(
  [
    [-16, -8, 0, 8, 0, 0],
    [-4, 4, 0, 8, 0, 1],
    [-5, 5, -1, 9, -2, 2],
    [8, 16, 0, 8, 0, 3],
    [7, 17, -1, 9, -2, 4],
  ],
  [
    { pbrMetallicRoughness: pbr([1, 1, 0, 1], true) },
    { pbrMetallicRoughness: pbr([1, 0, 1, 1], true), alphaMode: "MASK", alphaCutoff: 0.5 },
    { pbrMetallicRoughness: pbr([0, 1, 1, 1], false) },
    { pbrMetallicRoughness: pbr([1, 0, 0, 0.5], false), alphaMode: "BLEND" },
    { pbrMetallicRoughness: pbr([0, 0, 1, 1], false) },
  ],
  halfPicture(),
);

const placemark = (name: string, east: number, scale: number) => `<Placemark><name>${name}</name>
<Model><altitudeMode>relativeToGround</altitudeMode><Location><longitude>${lonOf(east)}</longitude><latitude>${AT.lat}</latitude><altitude>${HANG}</altitude></Location>
<Orientation><heading>180</heading><tilt>0</tilt><roll>0</roll></Orientation><Scale><x>${scale}</x><y>${scale}</y><z>${scale}</z></Scale>
<Link><href>models/${name}.glb</href></Link></Model></Placemark>`;
const DOC_KML = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>Alpha</name>
${placemark("AlphaWitness", 0, 1)}
${placemark("AlphaBlendModeTest", 52, 3)}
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
  (lo: number, hi: number, sMin = 0.45): Is =>
  (r, g, b) => {
    const c = hsv(r, g, b);
    if (c.s < sMin || c.v < 0.1) return false;
    return lo <= hi ? c.h >= lo && c.h <= hi : c.h >= lo || c.h <= hi;
  };
const COLOURS: Record<string, Is> = {
  yellow: hue(45, 70),
  magenta: hue(285, 330),
  cyan: hue(172, 200),
  red: hue(345, 15),
  blue: hue(215, 255),
};
type Rect = { x0: number; y0: number; x1: number; y1: number };
const toScreenOf = (app: App) => (lat: number, lon: number, h: number) =>
  app.js<{ x: number; y: number } | null>(`window.__gisToScreen(${lat}, ${lon}, ${h})`);

test.skipIf(!E2E)(
  "the GIS objects' cut-out and faded materials (G4-3D): MASK cut in the shading and the pre-pass, BLEND faded, the witness without the cut pipelines",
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
      { name: "doc.kml", data: enc.encode(DOC_KML), deflate: true },
      { name: "models/AlphaWitness.glb", data: WITNESS, deflate: true },
      {
        name: "models/AlphaBlendModeTest.glb",
        data: new Uint8Array(await Bun.file(`${FIX}/AlphaBlendModeTest.glb`).arrayBuffer()),
        deflate: true,
      },
    ]);
    const app = await App.boot({ width: 1440, height: 900, hash: HASH, tiles: true });
    app.steps(["1 · démarrage", "2 · le KMZ et la vue", "3 · découpe et fondu", "4 · témoin sans les pipelines de découpe", "5 · notes"]);
    /** pixels of each colour the objects put in a rect: of that colour in `file`, changed from `without` (the objects hidden) */
    const counts = async (file: string, without: string, R: Rect | null) => {
      const p = readPng(new Uint8Array(await Bun.file(file).arrayBuffer())),
        q = readPng(new Uint8Array(await Bun.file(without).arrayBuffer()));
      const s = p.width / (await app.js<number>("innerWidth"));
      const B = R
        ? { x0: Math.floor(R.x0 * s), y0: Math.floor(R.y0 * s), x1: Math.ceil(R.x1 * s), y1: Math.ceil(R.y1 * s) }
        : { x0: 0, y0: 0, x1: p.width, y1: p.height };
      const n: Record<string, number> = Object.fromEntries(Object.keys(COLOURS).map((k) => [k, 0]));
      const box: Record<string, Rect> = {};
      let sumR = 0,
        sumB = 0,
        total = 0,
        changed = 0;
      for (let y = Math.max(0, B.y0); y < Math.min(p.height, B.y1); y++)
        for (let x = Math.max(0, B.x0); x < Math.min(p.width, B.x1); x++) {
          const i = (y * p.width + x) * p.channels,
            j = (y * q.width + x) * q.channels;
          const r = p.data[i]!,
            g = p.data[i + 1]!,
            b = p.data[i + 2]!;
          sumR += r;
          sumB += b;
          total++;
          const d = Math.abs(r - q.data[j]!) + Math.abs(g - q.data[j + 1]!) + Math.abs(b - q.data[j + 2]!);
          if (d <= 60) continue;
          changed++;
          for (const [k, is] of Object.entries(COLOURS))
            if (is(r, g, b)) {
              n[k]!++;
              const o = (box[k] ??= { x0: x, y0: y, x1: x, y1: y });
              o.x0 = Math.min(o.x0, x);
              o.y0 = Math.min(o.y0, y);
              o.x1 = Math.max(o.x1, x);
              o.y1 = Math.max(o.y1, y);
            }
        }
      // (boxes back in CSS pixels)
      for (const o of Object.values(box)) Object.assign(o, { x0: o.x0 / s, y0: o.y0 / s, x1: o.x1 / s, y1: o.y1 / s });
      const f = (k: string) => n[k]! / Math.max(total, 1);
      return { n, box, red: sumR, blue: sumB, total, changed: changed / Math.max(total, 1), f };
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
    const relief = (lat: number, lon: number) => app.js<number>(`__bh.relief("earth", ${lat}, ${lon})`);
    /** the camera 75 m south of the witness, level with its middle, looking north at it — Khronos's model on the right */
    const lookAt = async (east: number, back: number) => {
      const at = { lat: AT.lat, lon: lonOf(east) };
      const g0 = await relief(at.lat, at.lon);
      const from = { lat: AT.lat - back / 111_132, lon: at.lon };
      const gf = await relief(from.lat, from.lon);
      return app.js<string | null>(
        `__bh.gis.look(${JSON.stringify({ ...from, agl: Math.max(5, g0 + HANG + 4 - gf) })}, ${JSON.stringify({ ...at, agl: HANG + 4 })})`,
      );
    };
    const toScreen = toScreenOf(app);
    let kzId = "";
    let roots: string[] = [];
    const showAll = async (on: boolean) => {
      for (const id of roots) await app.js(`(__bh.gis.show(${JSON.stringify(id)}, ${on}), true)`);
    };
    /** a shot with the objects, then without (the same frame of time) */
    const pair = async (name: string) => {
      await app.js("(__bh.freeze(false), true)");
      await Bun.sleep(1500);
      await app.js("(__bh.freeze(true), true)");
      await Bun.sleep(1000);
      const a = `${OUT}/${name}.png`;
      await app.shot(a);
      await showAll(false);
      await Bun.sleep(1200);
      const b = `${OUT}/${name}-sans.png`;
      await app.shot(b);
      await showAll(true);
      return [a, b] as const;
    };
    try {
      // ---------------------------------------------------------------- 1
      await app.step("1 · démarrage");
      await app.js(`(() => { Object.assign(__bh.settings, { ship: false, earthPipeline: "raster", dof: false, motionBlur: 0 });
        __bh.game.setDate("2026-07-10T10:00:00Z"); __bh.touch(); return 1; })()`);
      check((await app.js<string | null>("__bh.gis.open()")) === null, "open() in the free camera without a craft");
      await app.stepDone("prêt", true);

      // ---------------------------------------------------------------- 2
      await app.step("2 · le KMZ et la vue");
      const kz = await app.js<{ id: string; state: string; error: string | null }>(
        `__bh.gis.addFile("alpha.kmz", new Uint8Array(${JSON.stringify([...kmz])}))`,
      );
      kzId = kz.id;
      check(kz.state === "ready", `the KMZ ready (${kz.state}${kz.error ? `: ${kz.error}` : ""})`);
      check((await lookAt(0, 75)) === null, "look() at the witness from the south");
      const groundOk = await app.waitProgress(ready, "the Plan de l'Aiguille's ground", { stallMs: 30_000, maxMs: 60_000 }).then(
        () => true,
        (e) => (console.log(`  (not in: ${String(e).slice(0, 300)})`), false),
      );
      check(groundOk, "the ground in within 60 s");
      await app.settled(60_000);
      check((await lookAt(0, 75)) === null, "look() again on the ground loaded");
      let drawn = 0,
        cut = false;
      for (let k = 0; k < 40; k++) {
        drawn = (await app.js<{ drawn: number } | null>("(__bh.touch(), __bh.gis.state().models)"))?.drawn ?? 0;
        cut = await app.js<boolean>("!!__bh.renderer.ship.cutPipes");
        if (drawn >= 2 && cut) break;
        if (k % 4 === 3) console.log(`  … ${drawn} / 2 drawn, cut pipelines ${cut ? "compiled" : "not yet"} (${(k + 1) / 2} s)`);
        await Bun.sleep(500);
      }
      check(drawn >= 2, `the two models drawn (${drawn})`);
      check(cut, "the cut pipelines compiled (a mesh with a cut-out or faded material)");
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
        return { x: r.left + (0.5 + x / z / (tan * aspect) / 2) * r.width, y: r.top + (0.5 - y / z / tan / 2) * r.height };
      }; return 1; })()`);
      roots = await app.js<string[]>(`__bh.gis.layers(${JSON.stringify(kz.id)}).filter((l) => l.parent === null).map((l) => l.id)`);
      await app.js("(__bh.gis.open(false), true)");
      await app.stepDone(`${drawn} dessinés, découpe ${cut ? "compilée" : "absente"}`, drawn >= 2 && cut);

      // ---------------------------------------------------------------- 3
      await app.step("3 · découpe et fondu");
      const [s1, s1b] = await pair("01-temoin");
      const c1 = await counts(s1, s1b, null);
      console.log(`  colours over the image: ${JSON.stringify(c1.n)}`);
      // the quads' boxes on screen from the two plates (10 m, the quads 8 m inside them, 1 m in): the masked quad in the cyan plate,
      // the faded one in the blue, the opaque one as far from the masked on the other side (glTF x −12, 0, +12)
      // the quads' boxes on screen: the witness's anchor projected, each quad's corners east and up of it (heading 180: glTF's x the
      // east, its y the up), 0.3 m in from each edge (the edges' filtering)
      let mk = Number.NaN,
        cy = Number.NaN,
        fade = Number.NaN;
      type Quads = { O: Rect; M: Rect; B: Rect; plateM: Rect; plateB: Rect };
      let Q: Quads | null = null;
      const placed = await app.js<{ lat: number; lon: number; h: number }[]>("(__bh.touch(), __bh.gis.state().models?.placed ?? [])");
      const anchor = placed.find((p) => Math.abs(p.lon - lonOf(0)) < 1e-6) ?? null;
      const rectOf = async (x0: number, x1: number, y0: number, y1: number, m = 0.3) => {
        if (!anchor) return null;
        const kc = KM / Math.cos((anchor.lat * Math.PI) / 180);
        const a = await toScreen(anchor.lat, anchor.lon + (x0 + m) * kc, anchor.h + y1 - m),
          b = await toScreen(anchor.lat, anchor.lon + (x1 - m) * kc, anchor.h + y0 + m);
        return a && b ? { x0: Math.min(a.x, b.x), y0: Math.min(a.y, b.y), x1: Math.max(a.x, b.x), y1: Math.max(a.y, b.y) } : null;
      };
      const rO = await rectOf(-16, -8, 0, 8),
        rM = await rectOf(-4, 4, 0, 8),
        rB = await rectOf(8, 16, 0, 8),
        rPM = await rectOf(-5, 5, -1, 9, -0.2),
        rPB = await rectOf(7, 17, -1, 9, -0.2);
      console.log(`  the witness's anchor ${JSON.stringify(anchor)}; the masked quad's box ${JSON.stringify(rM)}`);
      if (check(!!(rO && rM && rB && rPM && rPB), "the quads on screen")) {
        Q = { O: rO!, M: rM!, B: rB!, plateM: rPM!, plateB: rPB! };
        const o = await counts(s1, s1b, Q.O),
          m = await counts(s1, s1b, Q.M),
          b = await counts(s1, s1b, Q.B);
        console.log(
          `  opaque: ${JSON.stringify(o.n)} changed ${(o.changed * 100).toFixed(0)} %; masked: ${JSON.stringify(m.n)}; faded: ${JSON.stringify(b.n)}`,
        );
        // (its picture's transparent half drawn too, dark — the picture's colour there, premultiplied to black)
        check(o.changed > 0.85, `OPAQUE: the whole quad drawn, its picture's alpha ignored (${(o.changed * 100).toFixed(0)} % of its box)`);
        check(o.f("yellow") > 0.35 && o.f("yellow") < 0.65, `OPAQUE: its opaque half yellow (${(o.f("yellow") * 100).toFixed(0)} %)`);
        mk = m.f("magenta");
        cy = m.f("cyan");
        check(mk > 0.35 && mk < 0.65, `MASK: half of the magenta quad kept (${(mk * 100).toFixed(0)} % of its box)`);
        check(cy > 0.3, `MASK: the cyan plate seen through the cut half (${(cy * 100).toFixed(0)} % of its box)`);
        fade = b.red / Math.max(b.red + b.blue, 1);
        check(fade > 0.3 && fade < 0.7, `BLEND 0.5: the faded quad over the blue plate half red, half blue (red share ${fade.toFixed(2)})`);
        await crop(s1, `${OUT}/02-decoupe-x3.png`, Q.plateM, 3);
        await crop(s1, `${OUT}/02-fondu-x3.png`, Q.plateB, 3);
      }
      // Khronos's model, beside — for the eye
      check((await lookAt(52, 60)) === null, "look() at AlphaBlendModeTest");
      await pair("03-khronos");
      await lookAt(0, 75);
      await app.stepDone(
        `masque ${(mk * 100).toFixed(0)} %, à travers ${(cy * 100).toFixed(0)} %, fondu ${fade.toFixed(2)}`,
        mk > 0.35 && mk < 0.65 && cy > 0.3,
      );

      // ---------------------------------------------------------------- 4
      await app.step("4 · témoin sans les pipelines de découpe");
      await app.js(`(__bh.renderer.ship.debugSkip.add("gis-cut"), true)`);
      const [s2, s2b] = await pair("04-temoin-sans-decoupe");
      await app.js(`(__bh.renderer.ship.debugSkip.delete("gis-cut"), true)`);
      let cy2 = Number.NaN;
      if (Q) {
        const m2 = await counts(s2, s2b, Q.M);
        cy2 = m2.f("cyan");
        console.log(`  masked quad without the cut pipelines: ${JSON.stringify(m2.n)}`);
        check(cy2 < 0.1, `witness: without the cut pipelines the cyan plate hidden behind the cut half (${(cy2 * 100).toFixed(0)} %)`);
        check(m2.f("magenta") > 0.35, `witness: the kept half still drawn (${(m2.f("magenta") * 100).toFixed(0)} %)`);
        await crop(s2, `${OUT}/04-decoupe-sans-x3.png`, Q.plateM, 3);
      } else check(false, "witness: the quads' boxes from step 3");
      await app.stepDone(`à travers ${(cy2 * 100).toFixed(0)} % sans, ${(cy * 100).toFixed(0)} % avec`, cy2 < 0.1);

      // ---------------------------------------------------------------- 5
      await app.step("5 · notes");
      const notes = await app.js<string[]>(`__bh.gis.state().sources.find((s) => s.id === ${JSON.stringify(kz.id)})?.notes ?? []`);
      console.log(`  the source's notes: ${JSON.stringify(notes)}`);
      check(!notes.some((n) => /opaque|not drawn/i.test(n)), "no material noted as drawn opaque, no model not drawn");
      check(app.cdp.errors.length === 0, `no page error (${JSON.stringify(app.cdp.errors).slice(0, 300)})`);
      await app.stepDone(`${problems.length} problème(s)`, !problems.length);
    } finally {
      if (kzId) await app.js(`(__bh.gis.remove(${JSON.stringify(kzId)}), true)`).catch(() => {});
      console.log(`  ${((Date.now() - t0) / 1000).toFixed(0)} s`);
      app.close();
    }
    if (problems.length) console.log(`  ${problems.length} check(s) failed:\n    - ${problems.join("\n    - ")}`);
    expect(problems).toEqual([]);
  },
  600_000,
);
