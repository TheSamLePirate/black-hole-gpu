import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { zipWrite } from "../../src/gis/zip";
import { App, E2E, stopServer } from "./lib/app";
import { encodePng } from "./lib/gis-fixture";
import { readPng } from "./lib/png";

// The GIS viewer's 3D objects (docs/PLAN-GIS-VIEWER-AAA.md G4-3D, first lot) seen in the browser: a witness KMZ at the Plan de
// l'Aiguille (Chamonix, above the trees, no building of the game) holding a COLLADA building of known unequal sides (40 m east,
// 20 m north, 30 m up), each wall its own colour (north red, south blue, east green, west yellow), its roof a picture of the
// archive reached by a relative path (`../images/roof.png`: its top half cyan along the north edge, magenta), placed twice —
// heading 0 and heading 90 —, and an extruded polygon (orange, 40 m over the ground); a glTF cube added alone, put on the ground
// at the view's centre. Seen from the south-south-east: the first building shows its south (blue) and east (green) faces, green
// right of blue (not mirrored), no red nor yellow; the second, turned a quarter clockwise, its east face (green) to the south and
// its north face (red) to the east; the roof's picture its north edge beyond (the turned one's to the east); each where the
// camera's own projection puts its box, its height within its box, its foot on the ground the image draws (the visibility pass's
// distance a few metres before its wall); the colours counted against the same view with the objects hidden (the meadows' own
// greens and yellows taken off); `look()` aiming at the view's centre; the cube at the view's centre; the objects back after a
// reload (the archive kept in IndexedDB). The frames' GPU time with the objects shown then hidden (a glance, not a measure).
// Then the rest of G4-3D's criterion: a KML by URL (a server of the test's own, CORS) whose models are files beside it — the
// box with its roof picture, the box whose picture the server lacks (404), an orange GLB cube —: each read from the server, the
// missing picture said on the source (the served one not: negative witness), the roof and the cube drawn; then the page and its
// Service Worker cut from the network and reloaded: the three drawn from the files kept with the project, nothing asked of the
// server, one picture layer (the missing one takes none).
// Steps: 1 boot · 2 the KMZ and the view · 3 the buildings (faces, north, height, roof, foot) · 4 the extruded polygon ·
// 5 the cube alone · 6 the cost glance · 7 the reload · 8 by URL (remote models, missing picture, GLB) · 8b the scene's shadow on them (December noon in the Aiguille du Midi's shadow; July morning, the negative witness) · 9 offline restart.
// Shots in remote-results/gis-models/. Each failed check is collected (the test goes on) and said at the end.
// Duration: 141 s on kerr-mini (5 Dec 2026, run 20261205-203620).
// Done when: the remote objects drawn offline from their kept files.
afterAll(stopServer);

const OUT = "remote-results/gis-models";
const HASH = "scene=game:artemis";

// the buildings' anchors, the extrusion's square, the camera
const B1 = { lat: 45.905, lon: 6.89 };
const B2 = { lat: 45.905, lon: 6.892 };
const EX = { lat: 45.904, lon: 6.8885, half: 15, h: 40 };
const CAM = { lat: 45.9015, lon: 6.8945, agl: 120 };
const AIM = { lat: 45.905, lon: 6.891, agl: 15 };
const SIDE = { e: 40, n: 20, u: 30 };

/**
 * a COLLADA box (Z_UP, metres) centred on its origin in east/north, its floor at 0; one flat colour a wall, its roof textured
 * with `roof.png` (its picture's top row along the north edge: COLLADA's v up, 1 at the north)
 */
function daeBox(): string {
  const [hx, hy, hz] = [SIDE.e / 2, SIDE.n / 2, SIDE.u];
  const P: number[] = [];
  for (const z of [0, hz]) for (const y of [-hy, hy]) for (const x of [-hx, hx]) P.push(x, y, z);
  // (vertices: 0 (-,-,0) 1 (+,-,0) 2 (-,+,0) 3 (+,+,0), 4–7 the same at the top; each face outward, counter-clockwise)
  const faces: [string, number[], string][] = [
    ["north", [3, 2, 6, 3, 6, 7], "1 0 0 1"],
    ["south", [0, 1, 5, 0, 5, 4], "0 0 1 1"],
    ["east", [1, 3, 7, 1, 7, 5], "0 0.8 0 1"],
    ["west", [2, 0, 4, 2, 4, 6], "1 1 0 1"],
  ];
  const fx =
    faces
      .map(
        ([n, , c]) =>
          `<effect id="fx-${n}"><profile_COMMON><technique sid="c"><lambert><diffuse><color>${c}</color></diffuse></lambert></technique></profile_COMMON></effect>`,
      )
      .join("") +
    `<effect id="fx-roof"><profile_COMMON><newparam sid="surf"><surface type="2D"><init_from>img</init_from></surface></newparam>
<newparam sid="samp"><sampler2D><source>surf</source></sampler2D></newparam>
<technique sid="c"><lambert><diffuse><texture texture="samp" texcoord="UV"/></diffuse></lambert></technique></profile_COMMON></effect>`;
  const mt =
    faces.map(([n]) => `<material id="m-${n}"><instance_effect url="#fx-${n}"/></material>`).join("") +
    `<material id="m-roof"><instance_effect url="#fx-roof"/></material>`;
  // (the roof: top vertices 4 (-,-) 5 (+,-) 7 (+,+) 6 (-,+) with UVs 0 (0,0) 1 (1,0) 2 (1,1) 3 (0,1))
  const tris =
    faces
      .map(
        ([n, ix]) =>
          `<triangles material="s-${n}" count="2"><input semantic="VERTEX" source="#v" offset="0"/><p>${ix.join(" ")}</p></triangles>`,
      )
      .join("") +
    `<triangles material="s-roof" count="2"><input semantic="VERTEX" source="#v" offset="0"/><input semantic="TEXCOORD" source="#t" offset="1" set="0"/><p>4 0 5 1 7 2 4 0 7 2 6 3</p></triangles>`;
  const bind = [...faces.map(([n]) => n), "roof"].map((n) => `<instance_material symbol="s-${n}" target="#m-${n}"/>`).join("");
  return `<?xml version="1.0"?>
<COLLADA xmlns="http://www.collada.org/2005/11/COLLADASchema" version="1.4.1">
<asset><unit meter="1" name="meter"/><up_axis>Z_UP</up_axis></asset>
<library_images><image id="img"><init_from>../images/roof.png</init_from></image></library_images>
<library_effects>${fx}</library_effects><library_materials>${mt}</library_materials>
<library_geometries><geometry id="g"><mesh>
<source id="p"><float_array id="pa" count="24">${P.join(" ")}</float_array><technique_common><accessor source="#pa" count="8" stride="3"/></technique_common></source>
<source id="t"><float_array id="ta" count="8">0 0 1 0 1 1 0 1</float_array><technique_common><accessor source="#ta" count="4" stride="2"/></technique_common></source>
<vertices id="v"><input semantic="POSITION" source="#p"/></vertices>${tris}</mesh></geometry></library_geometries>
<library_visual_scenes><visual_scene id="s"><node id="n"><instance_geometry url="#g"><bind_material><technique_common>${bind}</technique_common></bind_material></instance_geometry></node></visual_scene></library_visual_scenes>
<scene><instance_visual_scene url="#s"/></scene></COLLADA>`;
}

const model = (name: string, at: { lat: number; lon: number }, heading: number) => `<Placemark><name>${name}</name>
<Model><altitudeMode>relativeToGround</altitudeMode><Location><longitude>${at.lon}</longitude><latitude>${at.lat}</latitude><altitude>0</altitude></Location>
<Orientation><heading>${heading}</heading><tilt>0</tilt><roll>0</roll></Orientation><Scale><x>1</x><y>1</y><z>1</z></Scale>
<Link><href>models/bat.dae</href></Link></Model></Placemark>`;

const KM = 1 / 111_320;
const exSquare = () => {
  const dl = EX.half / 111_132,
    dn = (EX.half * KM) / Math.cos((EX.lat * Math.PI) / 180);
  return [
    [EX.lon - dn, EX.lat - dl],
    [EX.lon + dn, EX.lat - dl],
    [EX.lon + dn, EX.lat + dl],
    [EX.lon - dn, EX.lat + dl],
    [EX.lon - dn, EX.lat - dl],
  ];
};
const DOC_KML = () => `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>Témoin 3D</name>
<Style id="ex"><PolyStyle><color>ff0080ff</color></PolyStyle><LineStyle><color>ff0080ff</color></LineStyle></Style>
${model("Bâtiment cap 0", B1, 0)}
${model("Bâtiment cap 90", B2, 90)}
<Placemark><name>Volume extrudé</name><styleUrl>#ex</styleUrl><Polygon><extrude>1</extrude><altitudeMode>relativeToGround</altitudeMode>
<outerBoundaryIs><LinearRing><coordinates>${exSquare()
  .map(([lo, la]) => `${lo},${la},${EX.h}`)
  .join(" ")}</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>
</Document></kml>`;

/** a glTF cube (12 m, cyan unless said), its buffer inline */
function gltfCube(rgb: [number, number, number] = [0, 0.9, 1]): string {
  const s = 6;
  const P: number[] = [];
  for (const z of [-s, s]) for (const y of [0, 2 * s]) for (const x of [-s, s]) P.push(x, y, z);
  const idx = [0, 1, 3, 0, 3, 2, 4, 6, 7, 4, 7, 5, 0, 4, 5, 0, 5, 1, 2, 3, 7, 2, 7, 6, 0, 2, 6, 0, 6, 4, 1, 5, 7, 1, 7, 3];
  const pos = new Float32Array(P),
    ix = new Uint16Array(idx);
  const bin = new Uint8Array(pos.byteLength + ix.byteLength);
  bin.set(new Uint8Array(pos.buffer), 0);
  bin.set(new Uint8Array(ix.buffer), pos.byteLength);
  return JSON.stringify({
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: 0 }] }],
    materials: [{ pbrMetallicRoughness: { baseColorFactor: [...rgb, 1] }, doubleSided: true }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 8, type: "VEC3", min: [-s, 0, -s], max: [s, 2 * s, s] },
      { bufferView: 1, componentType: 5123, count: idx.length, type: "SCALAR" },
    ],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: pos.byteLength },
      { buffer: 0, byteOffset: pos.byteLength, byteLength: ix.byteLength },
    ],
    buffers: [{ byteLength: bin.length, uri: `data:application/octet-stream;base64,${Buffer.from(bin).toString("base64")}` }],
  });
}

/** a glTF (its one buffer inline) as a GLB: the JSON chunk, the buffer's bytes in the BIN chunk */
function glbOf(gltf: string): Uint8Array {
  const j = JSON.parse(gltf);
  const bin = new Uint8Array(Buffer.from(String(j.buffers[0].uri).split(",")[1]!, "base64"));
  delete j.buffers[0].uri;
  const pad = (n: number) => (n + 3) & ~3;
  const js = new TextEncoder().encode(JSON.stringify(j));
  const jl = pad(js.length),
    bl = pad(bin.length);
  const out = new Uint8Array(12 + 8 + jl + 8 + bl);
  const v = new DataView(out.buffer);
  v.setUint32(0, 0x46546c67, true);
  v.setUint32(4, 2, true);
  v.setUint32(8, out.length, true);
  v.setUint32(12, jl, true);
  v.setUint32(16, 0x4e4f534a, true);
  out.fill(0x20, 20, 20 + jl);
  out.set(js, 20);
  v.setUint32(20 + jl, bl, true);
  v.setUint32(24 + jl, 0x004e4942, true);
  out.set(bin, 28 + jl);
  return out;
}

/** The remote site (step 8): a KML by URL whose models are files beside it on the server — the box with its roof picture, the
 *  box whose roof picture the server does not have (404), an orange GLB cube at the aim. */
const remoteKml = () => `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>Témoin 3D distant</name>
${model("Bâtiment distant", B1, 0)}
${model("Bâtiment sans image", B2, 90).replace("models/bat.dae", "models/sans-image.dae")}
${model("Cube GLB", AIM, 0).replace("models/bat.dae", "models/cube.glb")}
</Document></kml>`;

/** a pixel's hue [°], saturation, value */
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
  (lo: number, hi: number): Is =>
  (r, g, b) => {
    const c = hsv(r, g, b);
    if (c.s < 0.4 || c.v < 0.1) return false;
    return lo <= hi ? c.h >= lo && c.h <= hi : c.h >= lo || c.h <= hi;
  };
const RED = hue(345, 12),
  ORANGE = hue(18, 40),
  YELLOW = hue(48, 70),
  GREEN = hue(95, 150),
  CYAN = hue(172, 200),
  BLUE = hue(215, 255),
  MAGENTA = hue(285, 330);

type Rect = { x0: number; y0: number; x1: number; y1: number };
type Pt = { x: number; y: number; fx: number; fy: number; dist: number } | null;

test.skipIf(!E2E)(
  "the GIS viewer's 3D objects (G4-3D): a COLLADA building in a KMZ (faces, north, height, heading), an extruded polygon, a glTF cube put at the view's centre, kept across a reload",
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
      { name: "models/bat.dae", data: enc.encode(daeBox()), deflate: true },
      // (the roof's picture: its top half cyan, its bottom half magenta — beside the model, reached by « ../images/roof.png »)
      {
        name: "images/roof.png",
        data: encodePng(
          64,
          64,
          Uint8Array.from({ length: 64 * 64 * 4 }, (_, i) => {
            const y = Math.floor(i / 256),
              k = i % 4;
            return k === 3 ? 255 : y < 32 ? [0, 255, 255][k]! : [255, 0, 255][k]!;
          }),
        ),
      },
    ]);
    // (the remote site, step 8: the KML and its models' files beside it, CORS; the roof's picture of the second box absent)
    const roofPng = encodePng(
      64,
      64,
      Uint8Array.from({ length: 64 * 64 * 4 }, (_, i) => {
        const y = Math.floor(i / 256),
          k = i % 4;
        return k === 3 ? 255 : y < 32 ? [0, 255, 255][k]! : [255, 0, 255][k]!;
      }),
    );
    const files = new Map<string, [Uint8Array | string, string]>([
      ["doc.kml", [remoteKml(), "application/vnd.google-earth.kml+xml"]],
      ["models/bat.dae", [daeBox(), "model/vnd.collada+xml"]],
      ["models/sans-image.dae", [daeBox().replace("roof.png", "absent.png"), "model/vnd.collada+xml"]],
      ["images/roof.png", [roofPng, "image/png"]],
      ["models/cube.glb", [glbOf(gltfCube([1, 0.45, 0])), "model/gltf-binary"]],
    ]);
    const served = new Map<string, number>();
    const site = Bun.serve({
      port: 0,
      fetch(req) {
        const p = new URL(req.url).pathname.replace(/^\/site\//, "");
        served.set(p, (served.get(p) ?? 0) + 1);
        const f = files.get(p);
        const cors = { "access-control-allow-origin": "*" };
        return f
          ? new Response(f[0] as BodyInit, { headers: { ...cors, "content-type": f[1] } })
          : new Response("not found", { status: 404, headers: cors });
      },
    });
    let remoteId = "";
    const app = await App.boot({ width: 1440, height: 900, hash: HASH, tiles: true, sw: true });
    app.steps([
      "1 · démarrage",
      "2 · le KMZ et la vue",
      "3 · les bâtiments (faces, nord, hauteur, toit, pied)",
      "4 · le polygone extrudé",
      "5 · le cube seul",
      "6 · coup d'œil au coût",
      "7 · rechargement",
      "8 · par URL : modèles distants, image absente, GLB",
      "8b · l'ombre du décor sur les objets",
      "9 · redémarrage hors ligne",
    ]);
    // (a place on screen [CSS px] from the drawn view: the camera's place and axes as the drape gets them; h over the ellipsoid)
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
    /** a building's box on screen: its 8 corners (east/north/up about its anchor, turned by its heading) projected */
    const boxOf = async (at: { lat: number; lon: number; h: number }, heading: number, side = SIDE, centred = true, pad = 4) => {
      const H = (heading * Math.PI) / 180;
      const pts: Pt[] = [];
      for (const e of centred ? [-side.e / 2, side.e / 2] : [0, side.e])
        for (const n of centred ? [-side.n / 2, side.n / 2] : [0, side.n])
          for (const u of [0, side.u]) {
            const E = e * Math.cos(H) + n * Math.sin(H),
              N = -e * Math.sin(H) + n * Math.cos(H);
            pts.push(await toScreen(at.lat + N / 111_132, at.lon + (E * KM) / Math.cos((at.lat * Math.PI) / 180), at.h + u));
          }
      const ok = pts.filter((p): p is NonNullable<Pt> => !!p);
      if (ok.length < 8) return null;
      return {
        x0: Math.min(...ok.map((p) => p.x)) - pad,
        y0: Math.min(...ok.map((p) => p.y)) - pad,
        x1: Math.max(...ok.map((p) => p.x)) + pad,
        y1: Math.max(...ok.map((p) => p.y)) + pad,
      };
    };
    /** pixels of a shot matching a colour inside a CSS rect: count, centroid and extent [CSS px] */
    const count = async (file: string, R: Rect | null, is: Is) => {
      const p = readPng(new Uint8Array(await Bun.file(file).arrayBuffer()));
      const iw = await app.js<number>("innerWidth");
      const s = p.width / iw;
      const B = R ?? { x0: 0, y0: 0, x1: iw, y1: p.height / s };
      let n = 0,
        sx = 0,
        sy = 0,
        y0 = Infinity,
        y1 = -Infinity;
      for (let y = Math.max(0, Math.floor(B.y0 * s)); y < Math.min(p.height, B.y1 * s); y++)
        for (let x = Math.max(0, Math.floor(B.x0 * s)); x < Math.min(p.width, B.x1 * s); x++) {
          const i = (y * p.width + x) * p.channels;
          if (is(p.data[i]!, p.data[i + 1]!, p.data[i + 2]!)) {
            n++;
            sx += x / s;
            sy += y / s;
            y0 = Math.min(y0, y / s);
            y1 = Math.max(y1, y / s);
          }
        }
      return { n, cx: n ? sx / n : Number.NaN, cy: n ? sy / n : Number.NaN, y0, y1 };
    };
    const crop = async (file: string, out: string, R: Rect, k: number) => {
      const p = readPng(new Uint8Array(await Bun.file(file).arrayBuffer()));
      const s = p.width / (await app.js<number>("innerWidth"));
      const half = Math.max(R.x1 - R.x0, R.y1 - R.y0) / 2 + 10;
      const cx = (R.x0 + R.x1) / 2,
        cy = (R.y0 + R.y1) / 2;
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
    /** the objects made and drawn (`n` at least), 20 s at most, counted */
    const drawnIn = async (n: number, of = "") => {
      let m: Models | null = null;
      for (let k = 0; k < 40; k++) {
        m = await models();
        if (m && m.drawn >= n && (!of || m.placed.filter((p) => p.id.startsWith(`${of}/`)).length >= n)) break;
        if (k % 4 === 3) console.log(`  … objects ${m?.made ?? 0} made, ${m?.drawn ?? 0} drawn of ${n} (${(k + 1) / 2} s)`);
        await Bun.sleep(500);
      }
      return m;
    };
    const look = (from: typeof CAM, aim: typeof AIM) =>
      app.js<string | null>(`__bh.gis.look(${JSON.stringify(from)}, ${JSON.stringify(aim)})`);
    let kzId = "";
    try {
      // ---------------------------------------------------------------- 1
      await app.step("1 · démarrage");
      await app.js(`(() => { Object.assign(__bh.settings, { ship: false, earthPipeline: "raster", dof: false, motionBlur: 0 });
        __bh.game.setDate("2026-07-10T10:00:00Z"); __bh.touch(); return 1; })()`);
      const hasLook = await app.js<boolean>("typeof __bh.gis.look === 'function' && typeof __bh.gis.camera === 'function'");
      check(hasLook, "the served bundle has gis.look and gis.camera");
      await app.js(projector);
      check((await app.js<string | null>("__bh.gis.open()")) === null, "open() in the free camera without a craft");
      await app.stepDone(hasLook ? "bundle à jour" : "bundle SANS gis.look", hasLook);

      // ---------------------------------------------------------------- 2
      await app.step("2 · le KMZ et la vue");
      const kz = await app.js<{ id: string; kind: string; state: string; error: string | null; notes: string[] }>(
        `__bh.gis.addFile("temoin-3d.kmz", new Uint8Array(${JSON.stringify([...kmz])}))`,
      );
      kzId = kz.id;
      console.log(`  addFile(kmz) → ${JSON.stringify(kz)}`);
      check(kz.state === "ready", `the KMZ ready (${kz.state}${kz.error ? `: ${kz.error}` : ""})`);
      check(!kz.notes.some((n) => /3D model/.test(n)), `no 3D model noted as not drawn (${kz.notes.join(" | ")})`);
      check((await look(CAM, AIM)) === null, "look() from the south-south-east");
      await groundIn("the Plan de l'Aiguille's ground");
      // (framed again on the ground now loaded — the first heights may be a coarser relief's)
      check((await look(CAM, AIM)) === null, "look() again on the ground loaded");
      await Bun.sleep(800);
      const aimAt = await toScreen(AIM.lat, AIM.lon, (await app.js<number>(`__bh.relief("earth", ${AIM.lat}, ${AIM.lon})`)) + AIM.agl);
      console.log(`  the aim on screen: ${JSON.stringify(aimAt)}`);
      check(
        !!aimAt && Math.abs(aimAt.fx - 0.5) < 0.02 && Math.abs(aimAt.fy - 0.5) < 0.02,
        `look(): the aim at the view's centre (${aimAt?.fx.toFixed(3)}, ${aimAt?.fy.toFixed(3)})`,
      );
      const m2 = await drawnIn(3);
      console.log(`  models: ${JSON.stringify(m2)}`);
      check(!!m2 && m2.made >= 2 && m2.failed === 0, `the objects made (${m2?.made} made, ${m2?.failed} failed)`);
      check(!!m2 && m2.drawn >= 3, `three objects drawn (${m2?.drawn})`);
      check(!!m2 && m2.pictures.used >= 1, `the roof's picture in the pass's array (${JSON.stringify(m2?.pictures)})`);
      await app.js("(__bh.gis.open(false), __bh.freeze(true), true)");
      await Bun.sleep(1500);
      const s2 = `${OUT}/01-objets-vue.png`;
      await app.shot(s2);
      // (the same view, the objects hidden: what the ground itself shows in each colour, taken off the counts)
      const kzRoots = await app.js<string[]>(`__bh.gis.layers(${JSON.stringify(kz.id)}).filter((l) => l.parent === null).map((l) => l.id)`);
      for (const id of kzRoots) await app.js(`(__bh.gis.show(${JSON.stringify(id)}, false), true)`);
      await Bun.sleep(1200);
      const s2b = `${OUT}/01b-sans-objets.png`;
      await app.shot(s2b);
      for (const id of kzRoots) await app.js(`(__bh.gis.show(${JSON.stringify(id)}, true), true)`);
      await app.stepDone(
        `${m2?.made ?? 0} faits, ${m2?.drawn ?? 0} dessinés, visée ${aimAt ? `${aimAt.fx.toFixed(2)},${aimAt.fy.toFixed(2)}` : "?"}`,
        !!m2 && m2.drawn >= 3,
      );

      // ---------------------------------------------------------------- 3
      await app.step("3 · les bâtiments (faces, nord, hauteur, toit, pied)");
      /** a colour's pixels in a rect, those of the view without the objects taken off (count only; centroid of the first) */
      const added = async (R: Rect, is: Is) => {
        const a = await count(s2, R, is),
          b = await count(s2b, R, is);
        return { ...a, n: Math.max(0, a.n - b.n), ground: b.n };
      };
      const near = (p: { lat: number; lon: number }) =>
        m2?.placed.reduce<Models["placed"][number] | null>(
          (b, q) => (!b || Math.hypot(q.lat - p.lat, q.lon - p.lon) < Math.hypot(b.lat - p.lat, b.lon - p.lon) ? q : b),
          null,
        ) ?? null;
      const a1 = near(B1),
        a2 = near(B2);
      const relief1 = a1 ? await app.js<number>(`__bh.relief("earth", ${a1.lat}, ${a1.lon})`) : Number.NaN;
      console.log(`  anchors: B1 ${JSON.stringify(a1)} (relief ${relief1?.toFixed(1)}), B2 ${JSON.stringify(a2)}`);
      check(!!a1 && Math.abs(a1.h - relief1) < 1, `B1 anchored on the ground (h ${a1?.h.toFixed(1)} vs relief ${relief1?.toFixed(1)})`);
      // the ground drawn against the ground the objects stand on (Sam, 5 Dec 2026: « ils doivent être bien placés »): at points about
      // B1 — before its south wall, beside it, farther —, the visibility pass's ground along the pixel's ray (its distance), that point's
      // height over the ellipsoid against the relief there (`__bh.relief`, the world's contact ground the objects read)
      const gapAt = async (lat: number, lon: number) => {
        const h = await app.js<number>(`__bh.relief("earth", ${lat}, ${lon})`);
        const fp = await toScreen(lat, lon, h);
        if (!fp || fp.fx < 0 || fp.fx > 1 || fp.fy < 0 || fp.fy > 1) return null;
        const sf = await app.js<{ ground: number; kind: string; level: number } | null>(`__bh.renderer.surfaceAt(${fp.fx}, ${fp.fy})`);
        const C = await app.js<{ p0: number[] } | null>("__bh.gis.camera()");
        if (!sf || !C || !(sf.ground > 0)) return null;
        const A = 6378137,
          f = 1 / 298.257223563,
          e2 = f * (2 - f),
          D = Math.PI / 180;
        const cart = (la: number, lo: number, hh: number) => {
          const s = Math.sin(la * D),
            c = Math.cos(la * D),
            N = A / Math.sqrt(1 - e2 * s * s);
          return [(N + hh) * c * Math.cos(lo * D), (N + hh) * c * Math.sin(lo * D), (N * (1 - e2) + hh) * s];
        };
        const P = cart(lat, lon, h);
        const d = [0, 1, 2].map((i) => P[i]! - C.p0[i]!);
        const L = Math.hypot(...d);
        const G = [0, 1, 2].map((i) => C.p0[i]! + (d[i]! / L) * sf.ground);
        // (the drawn point's geodetic place: Bowring, then its relief)
        const p = Math.hypot(G[0]!, G[1]!),
          b = A * (1 - f),
          ep2 = (A * A - b * b) / (b * b);
        const th = Math.atan2(G[2]! * A, p * b);
        const la = Math.atan2(G[2]! + ep2 * b * Math.sin(th) ** 3, p - e2 * A * Math.cos(th) ** 3);
        const N = A / Math.sqrt(1 - e2 * Math.sin(la) ** 2);
        const hg = p / Math.cos(la) - N;
        const lg = Math.atan2(G[1]!, G[0]!);
        const rel = await app.js<number>(`__bh.relief("earth", ${la / D}, ${lg / D})`);
        return { dh: hg - rel, along: sf.ground - L, dist: L, kind: sf.kind, level: sf.level };
      };
      if (a1) {
        const kLon = 1 / (111_320 * Math.cos((a1.lat * Math.PI) / 180));
        const pts: [string, number, number][] = [
          ["6 m before its south wall", a1.lat - 16 / 111_132, a1.lon],
          ["25 m south", a1.lat - 35 / 111_132, a1.lon],
          ["30 m east of its east wall", a1.lat, a1.lon + 50 * kLon],
          ["60 m south-west", a1.lat - 45 / 111_132, a1.lon - 45 * kLon],
          ["120 m south", a1.lat - 130 / 111_132, a1.lon],
        ];
        const gaps: number[] = [];
        for (const [name, la, lo] of pts) {
          const g = await gapAt(la, lo);
          console.log(
            `  ground drawn vs relief, ${name}: ${g ? `${g.dh.toFixed(2)} m in height (${g.along.toFixed(1)} m along the ray at ${g.dist.toFixed(0)} m, ${g.kind}, level ${g.level})` : "not seen"}`,
          );
          if (g && g.kind === "ground") gaps.push(g.dh);
        }
        const worst = gaps.length ? Math.max(...gaps.map(Math.abs)) : Number.NaN;
        // (the relief drawn is not the game's to the centimetre — a metre or so, measured 5 Dec —: the objects' walls go 3 m under
        // the ground at their place, the buildings' skirt — model-mesh.ts FOOT_SKIRT_M)
        check(
          gaps.length >= 3 && worst < 3,
          `about B1, the ground drawn within the objects' 3 m skirt of the relief they stand on (worst ${worst.toFixed(2)} m over ${gaps.length})`,
        );
        // the slope under its footprint (40 m east–west, 20 m north–south): its corners' relief
        const kc = KM / Math.cos((a1.lat * Math.PI) / 180);
        const corners: number[] = [];
        for (const e of [-SIDE.e / 2, SIDE.e / 2])
          for (const n of [-SIDE.n / 2, SIDE.n / 2])
            corners.push(await app.js<number>(`__bh.relief("earth", ${a1.lat + n / 111_132}, ${a1.lon + e * kc})`));
        console.log(
          `  relief under B1's corners (SW, NW, SE, NE): ${corners.map((c) => (c - a1.h).toFixed(1)).join(", ")} m about its anchor`,
        );
      }
      const r1 = a1 ? await boxOf(a1, 0) : null,
        r2 = a2 ? await boxOf(a2, 90) : null;
      console.log(`  boxes on screen: B1 ${JSON.stringify(r1)}, B2 ${JSON.stringify(r2)}`);
      if (r1) {
        const c = {
          blue: await added(r1, BLUE),
          green: await added(r1, GREEN),
          red: await added(r1, RED),
          yellow: await added(r1, YELLOW),
          cyan: await added(r1, CYAN),
          magenta: await added(r1, MAGENTA),
        };
        console.log(
          `  B1 (heading 0), the objects' own px (the ground's): ${JSON.stringify(Object.fromEntries(Object.entries(c).map(([k, v]) => [k, `${v.n} (${v.ground})`])))}`,
        );
        const seen = c.blue.n + c.green.n;
        check(c.blue.n > 30, `B1: its south face seen (${c.blue.n} blue px)`);
        check(c.green.n > 30, `B1: its east face seen (${c.green.n} green px)`);
        check(c.red.n + c.yellow.n < 0.05 * seen, `B1: its north and west faces hidden (${c.red.n} red, ${c.yellow.n} yellow px)`);
        check(
          c.green.cx > c.blue.cx,
          `B1: east face right of the south face — not mirrored (${c.green.cx.toFixed(0)} > ${c.blue.cx.toFixed(0)})`,
        );
        check(c.cyan.n > 15 && c.magenta.n > 15, `B1: its roof's picture drawn (${c.cyan.n} cyan, ${c.magenta.n} magenta px)`);
        check(
          c.cyan.cy < c.magenta.cy,
          `B1: the picture's top row along the north edge — cyan beyond magenta (${c.cyan.cy.toFixed(0)} < ${c.magenta.cy.toFixed(0)})`,
        );
        // (its height: the coloured pixels' rows against the box projected — the roof's row to its floor's)
        const top = Math.min(c.blue.y0, c.green.y0, c.cyan.y0, c.magenta.y0),
          bottom = Math.max(c.blue.y1, c.green.y1);
        const tall = bottom - top,
          want = r1.y1 - r1.y0 - 8;
        console.log(`  B1 rows ${top.toFixed(0)}–${bottom.toFixed(0)} (${tall.toFixed(0)} px) for a box of ${want.toFixed(0)} px`);
        check(tall > 0.6 * want && tall < 1.1 * want, `B1: its height within its box (${tall.toFixed(0)} of ${want.toFixed(0)} px)`);
        await crop(s2, `${OUT}/02-batiment-cap0-x3.png`, r1, 3);
      } else check(false, "B1's box on screen");
      if (r2) {
        const c = {
          blue: await added(r2, BLUE),
          green: await added(r2, GREEN),
          red: await added(r2, RED),
          yellow: await added(r2, YELLOW),
          cyan: await added(r2, CYAN),
          magenta: await added(r2, MAGENTA),
        };
        console.log(
          `  B2 (heading 90), the objects' own px (the ground's): ${JSON.stringify(Object.fromEntries(Object.entries(c).map(([k, v]) => [k, `${v.n} (${v.ground})`])))}`,
        );
        check(c.green.n > 30, `B2: its east face turned to the south (${c.green.n} green px)`);
        check(c.red.n > 30, `B2: its north face turned to the east (${c.red.n} red px)`);
        check(
          c.blue.n + c.yellow.n < 0.05 * (c.green.n + c.red.n),
          `B2: its south and west faces hidden (${c.blue.n} blue, ${c.yellow.n} yellow)`,
        );
        check(c.red.cx > c.green.cx, `B2: red right of green — turned clockwise (${c.red.cx.toFixed(0)} > ${c.green.cx.toFixed(0)})`);
        check(
          c.cyan.n > 15 && c.cyan.cx > c.magenta.cx,
          `B2: its roof's north half turned east — cyan right of magenta (${c.cyan.cx.toFixed(0)} > ${c.magenta.cx.toFixed(0)})`,
        );
        await crop(s2, `${OUT}/03-batiment-cap90-x3.png`, r2, 3);
      } else check(false, "B2's box on screen");
      await app.stepDone(`boîtes ${r1 ? "B1" : "-"} ${r2 ? "B2" : "-"}`, !!r1 && !!r2);

      // ---------------------------------------------------------------- 4
      await app.step("4 · le polygone extrudé");
      const exAt = { lat: EX.lat - EX.half / 111_132, lon: EX.lon - (EX.half * KM) / Math.cos((EX.lat * Math.PI) / 180) };
      const exH = await app.js<number>(`__bh.relief("earth", ${EX.lat}, ${EX.lon})`);
      const rx = await boxOf({ ...exAt, h: exH }, 0, { e: 2 * EX.half, n: 2 * EX.half, u: EX.h }, false, 6);
      const ox = rx ? await added(rx, ORANGE) : null;
      console.log(`  extrusion: box ${JSON.stringify(rx)}, orange ${ox?.n} px, rows ${ox?.y0.toFixed(0)}–${ox?.y1.toFixed(0)}`);
      check(!!ox && ox.n > 40, `the extruded polygon drawn (${ox?.n} orange px)`);
      if (rx && ox) {
        const tall = ox.y1 - ox.y0,
          want = rx.y1 - rx.y0 - 12;
        check(tall > 0.5 * want, `the extrusion's walls standing (${tall.toFixed(0)} of ${want.toFixed(0)} px)`);
        await crop(s2, `${OUT}/04-extrusion-x3.png`, rx, 3);
      }
      await app.stepDone(`${ox?.n ?? 0} px orange`, !!ox && ox.n > 40);

      // ---------------------------------------------------------------- 4b
      // (Sam, 5 Dec 2026: « ils doivent être bien placés » — a building's foot on a slope lowered to the skirt under the ground at its
      // own place, not left at its anchor's height. Its lowest corner (the relief there the farthest under its anchor) seen from
      // outside: under the wall's lowest drawn pixel, the ground must be the wall's foot — not ground behind it, seen through a gap)
      await app.step("4b · le pied au coin le plus bas");
      let footOk = false;
      type Corner = { lat: number; lon: number; g: number; below: number; c: { lat: number; lon: number; h: number }; name: string };
      let low: Corner | null = null;
      for (const B of [
        { b: a1, hd: 0, name: "B1" },
        { b: a2, hd: 90, name: "B2" },
      ]) {
        if (!B.b) continue;
        const kc = KM / Math.cos((B.b.lat * Math.PI) / 180);
        const H = (B.hd * Math.PI) / 180;
        for (const e of [-SIDE.e / 2, SIDE.e / 2])
          for (const n of [-SIDE.n / 2, SIDE.n / 2]) {
            const E = e * Math.cos(H) + n * Math.sin(H),
              N = -e * Math.sin(H) + n * Math.cos(H);
            const la = B.b.lat + N / 111_132,
              lo = B.b.lon + E * kc;
            const g = await app.js<number>(`__bh.relief("earth", ${la}, ${lo})`);
            console.log(`  ${B.name} corner ${E.toFixed(0)} m E, ${N.toFixed(0)} m N: relief ${(g - B.b.h).toFixed(1)} m about its anchor`);
            if (!low || g - B.b.h < low.below)
              low = { lat: la, lon: lo, g, below: g - B.b.h, c: B.b, name: `${B.name} (${E.toFixed(0)} m E, ${N.toFixed(0)} m N)` };
          }
      }
      if (low) {
        console.log(
          `  the lowest corner: ${low.name}, ${low.below.toFixed(1)} m about its anchor (a foot left at the anchor: ${Math.max(0, -low.below).toFixed(1)} m over the ground there)`,
        );
        const kc = KM / Math.cos((low.lat * Math.PI) / 180);
        // outward from the building's centre through the corner, 90 m out and 10 m up, aimed at the corner 4 m up
        const oe = (low.lon - low.c.lon) / kc,
          on = (low.lat - low.c.lat) * 111_132;
        const ol = Math.hypot(oe, on) || 1;
        await app.js("(__bh.freeze(false), true)");
        check(
          (await look(
            { lat: low.lat + ((on / ol) * 90) / 111_132, lon: low.lon + (oe / ol) * 90 * kc, agl: 10 },
            { lat: low.lat, lon: low.lon, agl: 4 },
          )) === null,
          "look() at the lowest corner from outside",
        );
        await groundIn("the ground about the corner");
        await app.js("(__bh.freeze(true), true)");
        await Bun.sleep(1500);
        const s4 = `${OUT}/02b-pied-coin-bas.png`;
        await app.shot(s4);
        const foot = await toScreen(low.lat, low.lon, low.g),
          top = await toScreen(low.lat, low.lon, low.g + 12),
          mid = await toScreen(low.c.lat, low.c.lon, low.c.h);
        if (foot && top && mid) {
          // a column just inside the corner (toward the centre): down from 12 m over its ground, the last pixel of the craft's pass,
          // then the first under it — its ground's distance against the corner's
          const fx = foot.fx + 0.12 * (mid.fx - foot.fx);
          const Hpx = foot.y / foot.fy;
          let lastCraft = -1;
          let under: { ground: number; kind: string; y: number } | null = null;
          for (let y = Math.floor(top.y) - 10; y < foot.y + 80; y++) {
            const sf = await app.js<{ craft: number | null; ground: number; kind: string } | null>(
              `__bh.renderer.surfaceAt(${fx}, ${y / Hpx})`,
            );
            if (!sf) continue;
            if (sf.craft !== null && sf.craft !== undefined) {
              lastCraft = y;
              under = null;
            } else if (lastCraft >= 0 && !under) {
              under = { ground: sf.ground, kind: sf.kind, y };
              break;
            }
          }
          console.log(
            `  column ${(fx * 100).toFixed(1)} %: the wall's last row ${lastCraft} (the corner's ground at row ${foot.y.toFixed(0)}, ${foot.dist.toFixed(1)} m), under it ${JSON.stringify(under)}`,
          );
          check(lastCraft >= 0, `the building drawn in the corner's column (last row ${lastCraft})`);
          footOk = !!under && under.kind === "ground" && under.ground < foot.dist + 5;
          check(
            footOk,
            `under the wall's foot, the ground at the wall (${under?.ground.toFixed(1)} m against the corner's ${foot.dist.toFixed(1)} m + 5 — farther: ground seen through a gap)`,
          );
          await crop(s4, `${OUT}/02b-pied-coin-bas-x3.png`, { x0: foot.x - 90, y0: top.y - 40, x1: foot.x + 90, y1: foot.y + 50 }, 3);
        } else check(false, "the lowest corner on screen");
      } else check(false, "B1 and B2 placed");
      // (back to the first view: the cube is put at its centre)
      await app.js("(__bh.freeze(false), true)");
      check((await look(CAM, AIM)) === null, "look() back from the south-south-east");
      await Bun.sleep(800);
      await app.stepDone(footOk ? "le mur touche le sol" : "pied non vérifié", footOk);

      // ---------------------------------------------------------------- 5
      await app.step("5 · le cube seul");
      await app.js("(__bh.freeze(false), true)");
      const cube = await app.js<{ id: string; kind: string; state: string; error: string | null }>(
        `__bh.gis.addFile("cube.gltf", ${JSON.stringify(gltfCube())})`,
      );
      console.log(`  addFile(gltf) → ${JSON.stringify(cube)}`);
      check(
        cube.kind === "model" && cube.state === "ready",
        `the cube a model source, ready (${cube.kind} ${cube.state} ${cube.error ?? ""})`,
      );
      const m5 = await drawnIn(4);
      const placed = m5?.placed.find((p) => p.id.startsWith(`${cube.id}/`)) ?? null;
      const at5 = placed ? await toScreen(placed.lat, placed.lon, placed.h + 6) : null;
      console.log(`  cube placed ${JSON.stringify(placed)} → screen ${JSON.stringify(at5)}`);
      check(
        !!at5 && Math.abs(at5.fx - 0.5) < 0.03 && Math.abs(at5.fy - 0.5) < 0.05,
        `the cube at the view's centre (${at5?.fx.toFixed(3)}, ${at5?.fy.toFixed(3)})`,
      );
      await app.js("(__bh.freeze(true), true)");
      await Bun.sleep(1200);
      const s5 = `${OUT}/05-cube-centre.png`;
      await app.shot(s5);
      const cr = at5 ? { x0: at5.x - 60, y0: at5.y - 60, x1: at5.x + 60, y1: at5.y + 60 } : null;
      const cy = cr ? await count(s5, cr, CYAN) : null;
      console.log(`  cyan near the centre: ${cy?.n} px`);
      check(!!cy && cy.n > 20, `the cube drawn at the centre (${cy?.n} cyan px)`);
      if (cr) await crop(s5, `${OUT}/05b-cube-x3.png`, cr, 3);
      await app.stepDone(`cube ${placed ? "posé" : "absent"}, ${cy?.n ?? 0} px`, !!cy && cy.n > 20);

      // ---------------------------------------------------------------- 6
      await app.step("6 · coup d'œil au coût");
      const frames = async () =>
        app.js<number>(`(async () => { for (let k = 0; k < 60; k++) { __bh.touch(); await new Promise((r) => requestAnimationFrame(r)); }
          const d = [...(__bh.gpu.frames().durationsMs ?? [])].slice(-50).sort((a, b) => a - b); return d.length ? d[d.length >> 1] : NaN; })()`);
      const shown = await frames();
      const roots = await app.js<string[]>(
        `[${JSON.stringify(kz.id)}, ${JSON.stringify(cube.id)}].flatMap((s) => __bh.gis.layers(s).filter((l) => l.parent === null).map((l) => l.id))`,
      );
      for (const id of roots) await app.js(`(__bh.gis.show(${JSON.stringify(id)}, false), true)`);
      const hidden = await frames();
      const m6 = await models();
      for (const id of roots) await app.js(`(__bh.gis.show(${JSON.stringify(id)}, true), true)`);
      console.log(`  GPU frame p50: objects shown ${shown?.toFixed(2)} ms, hidden ${hidden?.toFixed(2)} ms (drawn then ${m6?.drawn})`);
      check(m6?.drawn === 0, `hidden: no object drawn (${m6?.drawn})`);
      await app.stepDone(`image ${shown?.toFixed(1)} / ${hidden?.toFixed(1)} ms (coup d'œil)`, true);

      // ---------------------------------------------------------------- 7
      await app.step("7 · rechargement");
      await app.js("(__bh.freeze(false), __bh.gis.flush())");
      await app.load(HASH);
      await app.waitOptional(`__bh.gis.state().sources.length >= 2`, 15_000);
      await app.js(`(() => { Object.assign(__bh.settings, { ship: false, earthPipeline: "raster", dof: false, motionBlur: 0 });
        __bh.game.setDate("2026-07-10T10:00:00Z"); __bh.touch(); return 1; })()`);
      await app.js(projector);
      const back = await app.js<{ sources: { id: string; state: string }[] }>("__bh.gis.state()");
      check(
        back.sources.find((s) => s.id === kz.id)?.state === "ready" && back.sources.find((s) => s.id === cube.id)?.state === "ready",
        `the KMZ and the cube back after the reload (${JSON.stringify(back.sources.map((s) => s.state))})`,
      );
      check((await look(CAM, AIM)) === null, "look() again");
      await groundIn("the ground after the reload");
      const m7 = await drawnIn(4);
      console.log(`  after the reload: ${JSON.stringify(m7 && { ...m7, placed: m7.placed.length })}`);
      check(!!m7 && m7.drawn >= 4 && m7.failed === 0, `the four objects drawn again (${m7?.drawn}, ${m7?.failed} failed)`);
      await app.js("(__bh.freeze(true), true)");
      await Bun.sleep(1200);
      await app.shot(`${OUT}/06-apres-rechargement.png`);
      await app.stepDone(`${m7?.drawn ?? 0} objets redessinés`, !!m7 && m7.drawn >= 4);

      // ---------------------------------------------------------------- 8
      await app.step("8 · par URL : modèles distants, image absente, GLB");
      // (the KMZ and the cube taken away: the remote site's three objects alone on the same places)
      await app.js(`(__bh.gis.remove(${JSON.stringify(kz.id)}), __bh.gis.remove(${JSON.stringify(cube.id)}), true)`);
      await app.js("(__bh.freeze(false), true)");
      const base = `http://localhost:${site.port}/site/`;
      const rm = await app.js<{ id: string; kind: string; state: string; error: string | null; notes: string[] }>(
        `__bh.gis.add(${JSON.stringify(`${base}doc.kml`)})`,
      );
      remoteId = rm.id;
      console.log(`  addUrl(kml) → ${JSON.stringify(rm)}`);
      check(rm.kind === "kml" && rm.state === "ready", `the remote KML ready (${rm.kind} ${rm.state} ${rm.error ?? ""})`);
      const m8 = await drawnIn(3, rm.id);
      const notes8 = await app.js<string[]>(`__bh.gis.state().sources.find((s) => s.id === ${JSON.stringify(rm.id)})?.notes ?? []`);
      console.log(
        `  objects ${JSON.stringify(m8 && { ...m8, placed: m8.placed.length, masked: undefined })}; notes ${JSON.stringify(notes8)}`,
      );
      console.log(`  served: ${JSON.stringify(Object.fromEntries(served))}`);
      check(!!m8 && m8.drawn >= 3 && m8.failed === 0, `the three remote objects drawn (${m8?.drawn}, ${m8?.failed} failed)`);
      check(
        ["doc.kml", "models/bat.dae", "images/roof.png", "models/sans-image.dae", "models/cube.glb"].every(
          (p) => (served.get(p) ?? 0) >= 1,
        ),
        "the KML, both COLLADA, the roof's picture and the GLB read from the server",
      );
      check(
        notes8.some((n) => /picture .*absent\.png missing/.test(n)),
        `the missing picture said on the source (${notes8.filter((n) => /models/.test(n)).join(" | ")})`,
      );
      check(!notes8.some((n) => /roof\.png missing/.test(n)), "the served picture not said missing (negative witness)");
      await app.js("(__bh.freeze(true), true)");
      await Bun.sleep(1200);
      const s8 = `${OUT}/08-distant-en-ligne.png`;
      await app.shot(s8);
      const at8 = m8?.placed.find((p) => Math.abs(p.lat - B1.lat) < 1e-6 && Math.abs(p.lon - B1.lon) < 1e-6) ?? null;
      const box8 = at8 ? await boxOf(at8, 0) : null;
      const roof8 = { c: await count(s8, box8, CYAN), m: await count(s8, box8, MAGENTA) };
      const aim8 = m8?.placed.find((p) => Math.abs(p.lat - AIM.lat) < 1e-6 && Math.abs(p.lon - AIM.lon) < 1e-6) ?? null;
      const ca8 = aim8 ? await toScreen(aim8.lat, aim8.lon, aim8.h + 6) : null;
      const cubeR = ca8 ? { x0: ca8.x - 60, y0: ca8.y - 60, x1: ca8.x + 60, y1: ca8.y + 60 } : null;
      const or8 = await count(s8, cubeR, ORANGE);
      console.log(`  roof cyan ${roof8.c.n} px, magenta ${roof8.m.n} px; GLB cube orange ${or8.n} px`);
      check(roof8.c.n > 20 && roof8.m.n > 20, `the remote roof's picture drawn (cyan ${roof8.c.n}, magenta ${roof8.m.n} px)`);
      check(or8.n > 20, `the GLB cube drawn at the aim (${or8.n} orange px)`);
      if (box8) await crop(s8, `${OUT}/08b-toit-distant-x3.png`, box8, 3);
      await app.stepDone(
        `${m8?.drawn ?? 0} objets, toit ${roof8.c.n}/${roof8.m.n} px, cube ${or8.n} px`,
        !!m8 && m8.drawn >= 3 && roof8.c.n > 20 && or8.n > 20,
      );

      // ---------------------------------------------------------------- 8b
      await app.step("8b · l'ombre du décor sur les objets");
      // (the 21st of December at noon the Plan de l'Aiguille lies in the Aiguille du Midi's shadow — its top 1 600 m higher 2.9 km south,
      // 29° up, the Sun 21° —: the objects darkened by the scene's map from the Sun, lever on against off — ship.gisSceneShadow —; the
      // 10th of July at 10:00 in the sun: on and off the same — the negative witness)
      const lum = (p: ReturnType<typeof readPng>, i: number) =>
        0.2126 * p.data[i * p.channels]! + 0.7152 * p.data[i * p.channels + 1]! + 0.0722 * p.data[i * p.channels + 2]!;
      const sceneDiff = async (tag: string, date: string) => {
        await app.js(`(__bh.freeze(false), __bh.game.setDate(${JSON.stringify(date)}), __bh.touch(), true)`);
        await app.settled(30_000).catch(() => console.log(`  (not settled in 30 s, ${tag})`));
        await app.js("(__bh.freeze(true), __bh.renderer.ship.gisSceneShadow = true, true)");
        await Bun.sleep(1500);
        const on = `${OUT}/08c-ombre-decor-${tag}.png`,
          off = `${OUT}/08c-ombre-decor-${tag}-sans.png`;
        await app.shot(on);
        await app.js("(__bh.renderer.ship.gisSceneShadow = false, __bh.touch(), true)");
        await Bun.sleep(1500);
        await app.shot(off);
        await app.js("(__bh.renderer.ship.gisSceneShadow = true, __bh.freeze(false), true)");
        const m = await models();
        const at = m?.placed.find((p) => Math.abs(p.lat - B1.lat) < 1e-6 && Math.abs(p.lon - B1.lon) < 1e-6) ?? null;
        const R = at ? await boxOf(at, 0) : null;
        if (!R) return { share: -1, ratio: -1, R };
        const a = readPng(new Uint8Array(await Bun.file(on).arrayBuffer())),
          b = readPng(new Uint8Array(await Bun.file(off).arrayBuffer()));
        const s = a.width / (await app.js<number>("innerWidth"));
        let n = 0,
          all = 0,
          la = 0,
          lb = 0;
        for (let y = Math.max(0, Math.floor(R.y0 * s)); y < Math.min(a.height, R.y1 * s); y++)
          for (let x = Math.max(0, Math.floor(R.x0 * s)); x < Math.min(a.width, R.x1 * s); x++) {
            const i = y * a.width + x;
            const ya = lum(a, i),
              yb = lum(b, i);
            all++;
            la += ya;
            lb += yb;
            if (yb > 12 && ya < 0.8 * yb) n++;
          }
        if (R) await crop(on, `${OUT}/08d-ombre-decor-${tag}-x3.png`, R, 3);
        if (R) await crop(off, `${OUT}/08d-ombre-decor-${tag}-sans-x3.png`, R, 3);
        return { share: n / Math.max(all, 1), ratio: la / Math.max(lb, 1), R };
      };
      const dec = await sceneDiff("decembre", "2026-12-21T11:30:00Z");
      const jul = await sceneDiff("juillet", "2026-07-10T10:00:00Z");
      console.log(`  scene shadow on B1: December ${JSON.stringify(dec)}, July ${JSON.stringify(jul)}`);
      check(
        dec.share > 0.15,
        `December noon: B1 in the Aiguille du Midi's shadow (${(100 * dec.share).toFixed(1)} % of its box darkened, mean ×${dec.ratio.toFixed(2)})`,
      );
      check(
        jul.share >= 0 && jul.share < 0.02,
        `July morning in the sun: nothing darkened (negative witness, ${(100 * jul.share).toFixed(1)} %)`,
      );
      await app.stepDone(
        `décembre ${(100 * dec.share).toFixed(0)} % assombri (×${dec.ratio.toFixed(2)}), juillet ${(100 * jul.share).toFixed(1)} %`,
        dec.share > 0.15 && jul.share < 0.02,
      );

      // ---------------------------------------------------------------- 9
      await app.step("9 · redémarrage hors ligne");
      // (the page and its Service Worker cut from the network — the site's server unreachable as any other —, then reloaded:
      // the KML from the project's store, its models and picture from the bytes kept beside it)
      await app.js("(__bh.freeze(false), __bh.gis.flush())");
      const askedBefore = [...served.values()].reduce((a, b) => a + b, 0);
      await app.offline(true);
      await app.load(HASH);
      await app.offline(true);
      await app.waitOptional(`__bh.gis.state().sources.length >= 1`, 15_000);
      await app.js(`(() => { Object.assign(__bh.settings, { ship: false, earthPipeline: "raster", dof: false, motionBlur: 0 });
        __bh.game.setDate("2026-07-10T10:00:00Z"); __bh.touch(); return 1; })()`);
      await app.js(projector);
      const st9 = await app.js<{ state: string; notes: string[] } | undefined>(
        `__bh.gis.state().sources.find((s) => s.id === ${JSON.stringify(rm.id)})`,
      );
      check(st9?.state === "ready", `the remote KML back offline (${st9?.state})`);
      check((await look(CAM, AIM)) === null, "look() offline");
      // (offline the far relief and pictures do not all come: a while for the near ground, not its tiles' end)
      await app.settled(60_000).catch(() => console.log("  (not settled in 60 s offline)"));
      const m9 = await drawnIn(3, rm.id);
      const askedAfter = [...served.values()].reduce((a, b) => a + b, 0);
      console.log(
        `  offline: ${JSON.stringify(m9 && { made: m9.made, failed: m9.failed, drawn: m9.drawn, pictures: m9.pictures, resourcesKept: (m9 as Models & { resourcesKept?: number }).resourcesKept })}; server asked ${askedAfter - askedBefore} more`,
      );
      const kept = (m9 as (Models & { resourcesKept?: number }) | null)?.resourcesKept ?? 0;
      check(!!m9 && m9.drawn >= 3 && m9.failed === 0, `the three objects drawn offline (${m9?.drawn}, ${m9?.failed} failed)`);
      check(kept >= 4, `the two COLLADA, the GLB and the roof's picture read from the kept bytes (${kept})`);
      check(askedAfter === askedBefore, `nothing reached the server offline (${askedAfter - askedBefore})`);
      check(m9?.pictures.used === 1, `one picture layer (the roof's; the missing one none) (${m9?.pictures.used})`);
      await app.js("(__bh.freeze(true), true)");
      await Bun.sleep(1200);
      const s9 = `${OUT}/09-distant-hors-ligne.png`;
      await app.shot(s9);
      const at9 = m9?.placed.find((p) => Math.abs(p.lat - B1.lat) < 1e-6 && Math.abs(p.lon - B1.lon) < 1e-6) ?? null;
      const box9 = at9 ? await boxOf(at9, 0) : null;
      const roof9 = { c: await count(s9, box9, CYAN), m: await count(s9, box9, MAGENTA) };
      console.log(`  offline roof cyan ${roof9.c.n} px, magenta ${roof9.m.n} px`);
      check(roof9.c.n > 20 && roof9.m.n > 20, `the roof's picture drawn offline (cyan ${roof9.c.n}, magenta ${roof9.m.n} px)`);
      if (box9) await crop(s9, `${OUT}/09b-toit-hors-ligne-x3.png`, box9, 3);
      await app.offline(false);
      await app.stepDone(
        `${m9?.drawn ?? 0} objets hors ligne, ${kept} fichiers gardés, toit ${roof9.c.n}/${roof9.m.n} px`,
        !!m9 && m9.drawn >= 3 && kept >= 4,
      );
      check(app.cdp.errors.length === 0, `no page error (${JSON.stringify(app.cdp.errors).slice(0, 300)})`);
    } finally {
      void kzId;
      void remoteId;
      site.stop(true);
      console.log(`  ${((Date.now() - t0) / 1000).toFixed(0)} s`);
      app.close();
    }
    if (problems.length) console.log(`  ${problems.length} check(s) failed:\n    - ${problems.join("\n    - ")}`);
    expect(problems).toEqual([]);
  },
  480_000,
);
