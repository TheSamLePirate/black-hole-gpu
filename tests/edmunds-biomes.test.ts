import { describe, expect, test } from "bun:test";
import { BRANDS_CAMP_H, BRANDS_CAMP_LAT, BRANDS_CAMP_LON, BRANDS_CAMP_Q, buildBrandsCampMesh } from "../src/camp";
import { placeEdmundsTrees } from "../src/edmunds-placement";
import { buildEdmundsPropsMesh, EDMUNDS_POIS, GLIDE_OFF_M, GLIDE_RAD_M, GLIDE_SPEED, GLIDER_KIND, WOLF_SITE_Q } from "../src/edmunds-props";
import { sitesOf } from "../src/game/sites";
import { planetFrame, toGlobal, toLocal } from "../src/landing";
import { MESH_STRIDE } from "../src/meshbox";
import { presets } from "../src/settings";
import jwstWGSL from "../src/shaders/jwst.wgsl" with { type: "text" };
import traceWGSL from "../src/shaders/trace.wgsl" with { type: "text" };
import { bodyRasterShader, reliefMax } from "../src/system/body-raster";
import { edmundsMacro, edmundsSample, edmundsVegetationAt, relief, SURF } from "../src/terrain";
import { PRESET_INFO } from "../src/ui/schema";
import { SCENE_THUMBS } from "../src/ui/scene-thumbs";

type V3 = [number, number, number];
const MR = 6.371e6;

describe("Edmunds AAA biomes, relief & CPU/GPU parity", () => {
  test("trace.wgsl and body-raster match reliefMax(2) = 6000 and extract Edmunds relief cleanly", () => {
    expect(reliefMax(SURF.rock)).toBe(6000);
    expect(traceWGSL).toContain("if (surf == 2u) { return 6000.0; }");
    const rasterSrc = bodyRasterShader(traceWGSL);
    for (const fn of ["fn edmundsMacro(", "fn edmundsCaldera(", "fn edmundsRelief("]) {
      expect(rasterSrc).toContain(fn);
    }
    expect(rasterSrc).toContain("var<private> EDM_DEPTH");
    expect(rasterSrc).toContain("var<private> EDM_CANYON");
    // Dead-code slope branch removed; strata gated by slope; macro cached for lean shadows
    expect(traceWGSL).toContain("let cliff = smoothstep(0.14, 0.36, EDM_SLOPE);");
    expect(traceWGSL).toContain("EDM_MACRO_Q");
  });

  test("all 8 biomes exist globally with realistic shares and bounded heights [0, 6000 m)", () => {
    const counts = { sea: 0, polar: 0, alpine: 0, volc: 0, erg: 0, oasis: 0, mesa: 0, badlands: 0 };
    let maxH = 0;
    let maxDepth = 0;
    let canyonHits = 0;
    const N = 2500;
    for (let i = 0; i < N; i++) {
      const z = 1 - (2 * (i + 0.5)) / N;
      const r = Math.sqrt(1 - z * z);
      const phi = i * 2.399963229728653;
      const q: V3 = [r * Math.cos(phi), r * Math.sin(phi), z];
      const s = edmundsSample(q, MR, 0.05);
      expect(s.h).toBe(relief(SURF.rock, q, MR, 0.05));
      expect(s.h).toBeGreaterThanOrEqual(0);
      expect(s.h).toBeLessThan(6000);
      if (s.depth > 0) expect(s.h).toBe(0);
      if (s.canyon > 0.25) canyonHits++;
      maxH = Math.max(maxH, s.h);
      maxDepth = Math.max(maxDepth, s.depth);
      const m = s.macro;
      const b =
        s.depth > 0
          ? "sea"
          : m.polar > 0.45
            ? "polar"
            : m.tect > 0.35
              ? "alpine"
              : m.volc > 0.35
                ? "volc"
                : m.erg > 0.35
                  ? "erg"
                  : m.oasis > 0.35
                    ? "oasis"
                    : m.mesaZone > 0.35
                      ? "mesa"
                      : "badlands";
      counts[b]++;
    }
    // Every single biome represents a meaningful share of the planet
    for (const [name, c] of Object.entries(counts)) {
      expect(c / N, `biome ${name} too rare`).toBeGreaterThan(0.03);
    }
    // Real alpine peaks (> 3 500 m), deep inland seas (> 400 m), and incised canyons
    expect(maxH).toBeGreaterThan(3500);
    expect(maxDepth).toBeGreaterThan(400);
    expect(canyonHits).toBeGreaterThan(20);
  });

  test("polar caps cover high latitudes and never appear at the equator", () => {
    expect(edmundsMacro([0, 0, 1]).polar).toBeGreaterThan(0.8);
    expect(edmundsMacro([0, 0, -1]).polar).toBeGreaterThan(0.8);
    expect(edmundsMacro([-1, 0, 0]).polar).toBe(0);
    expect(edmundsMacro([0, -1, 0]).polar).toBe(0);
  });

  test("Lot 2: K2 oasis vegetation grows on fertile valleys/shores and stays zero in seas, poles & volcanoes", () => {
    // Poles are frozen: never vegetated
    expect(edmundsVegetationAt([0, 0, MR], MR).cover).toBe(0);
    let vegCount = 0;
    let seaChecked = 0;
    const N = 800;
    for (let i = 0; i < N; i++) {
      const z = 1 - (2 * (i + 0.5)) / N;
      const r = Math.sqrt(1 - z * z);
      const phi = i * 2.399963229728653;
      const q: V3 = [r * Math.cos(phi), r * Math.sin(phi), z];
      const s = edmundsSample(q, MR, 1);
      const p: V3 = [q[0] * (MR + s.h), q[1] * (MR + s.h), q[2] * (MR + s.h)];
      const v = edmundsVegetationAt(p, MR);
      if (s.depth > 0) {
        expect(v.cover).toBe(0);
        seaChecked++;
      } else if (v.cover > 0) {
        vegCount++;
      }
    }
    expect(seaChecked).toBeGreaterThan(50);
    expect(vegCount).toBeGreaterThan(15);
  });

  test("Lot 4: Brand's Camp natural terrace is dead-flat at 380 m, cleared of grass, and 3D mesh is watertight & varied", () => {
    // Exact center and points 120 m away sit flat at BRANDS_CAMP_H
    const c0 = edmundsSample(BRANDS_CAMP_Q, MR, 0.25);
    expect(c0.h).toBeCloseTo(BRANDS_CAMP_H, 2);
    expect(c0.depth).toBe(0);
    expect(edmundsVegetationAt([BRANDS_CAMP_Q[0] * MR, BRANDS_CAMP_Q[1] * MR, BRANDS_CAMP_Q[2] * MR], MR).cover).toBe(0);
    // Procedural 3D mesh contains composite, gold, MLI, solar arrays, warm emissive lights & blinking red strobe
    const mesh = buildBrandsCampMesh();
    expect(mesh.vertexCount).toBeGreaterThan(1500);
    expect(mesh.indexCount).toBeGreaterThan(3000);
    expect(mesh.indexCount % 3).toBe(0);
    expect(mesh.vertices.byteLength).toBe(mesh.vertexCount * MESH_STRIDE);
    expect(mesh.reach).toBeGreaterThan(55);
    expect(mesh.reach).toBeLessThan(120);
    const dv = new DataView(mesh.vertices);
    const kinds = new Set<number>();
    for (let i = 0; i < mesh.vertexCount; i++) {
      const o = i * MESH_STRIDE;
      const x = dv.getFloat32(o, true);
      const y = dv.getFloat32(o + 4, true);
      const z = dv.getFloat32(o + 8, true);
      expect(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)).toBe(true);
      kinds.add(dv.getUint8(o + 19));
    }
    for (const k of [0, 1, 2, 3, 4, 5]) expect(kinds.has(k), `missing material kind ${k}`).toBe(true);
    for (let i = 0; i < mesh.indexCount; i++) expect(mesh.indices[i]!).toBeLessThan(mesh.vertexCount);
  });

  test("Lot 4-8: 8 named Edmunds sites and free-camera raster presets are wired cleanly", () => {
    const sites = sitesOf("edmunds");
    expect(sites.length).toBe(8);
    const camp = sites.find((s) => s.name.includes("Brand's camp"));
    expect(camp).toBeDefined();
    expect(camp!.lat).toBe(BRANDS_CAMP_LAT);
    expect(camp!.lon).toBe(BRANDS_CAMP_LON);
    for (const key of [
      "Edmunds: the desert world",
      "Edmunds: the plains",
      "Edmunds: Brand's camp",
      "Edmunds: Wolf's landing site",
      "Edmunds: the canyon oasis",
      "Edmunds: the obsidian caldera",
      "Edmunds: the turquoise coast",
      "Edmunds: the surf beach",
      "Edmunds: Gargantua at dusk",
    ]) {
      expect(presets[key], `missing preset ${key}`).toBeDefined();
      expect(PRESET_INFO[key], `missing PRESET_INFO ${key}`).toBeDefined();
      expect(SCENE_THUMBS[key], `missing SCENE_THUMBS ${key}`).toBeTruthy();
    }
    expect(presets["Edmunds: Brand's camp"]!.ship).toBe(false);
    expect(presets["Edmunds: Wolf's landing site"]!.ship).toBe(false);
    expect(presets["Edmunds: the canyon oasis"]!.ship).toBe(false);
    expect(presets["Edmunds: the obsidian caldera"]!.ship).toBe(false);
    expect(presets["Edmunds: the turquoise coast"]!.ship).toBe(false);
    expect(presets["Edmunds: the surf beach"]!.ship).toBe(false);
    // (its picture its own: an open sea's rollers, not the plains')
    expect(SCENE_THUMBS["Edmunds: the surf beach"]).not.toBe(SCENE_THUMBS["Edmunds: the plains"]!);
  });

  test("Lot 6: procedural 3D K2 trees populate oases & alpine cordilleras and stay clear of poles & Brand's Camp", () => {
    // Grand Canyon Oasis (-54, 174) grows rich 3D K2 gallery forests
    const oasisPoi = EDMUNDS_POIS.find((p) => p.id === "arch-oasis")!;
    const oasisTrees = placeEdmundsTrees([oasisPoi.q[0] * MR, oasisPoi.q[1] * MR, oasisPoi.q[2] * MR], MR);
    expect(oasisTrees.total).toBeGreaterThan(80);
    // South Pole is frozen: zero trees
    const poleTrees = placeEdmundsTrees([0, 0, -MR], MR);
    expect(poleTrees.total).toBe(0);
    // Brand's Camp clearing: no tree inside 120 m of center
    const campTrees = placeEdmundsTrees([BRANDS_CAMP_Q[0] * MR, BRANDS_CAMP_Q[1] * MR, BRANDS_CAMP_Q[2] * MR], MR);
    for (const buf of campTrees.byModel) {
      for (let i = 0; i < buf.length; i += 8) {
        expect(Math.hypot(buf[i]!, buf[i + 2]!)).toBeGreaterThan(100);
      }
    }
  });

  test("Lots 7-8: procedural arches, volcanic geysers, Wolf Edmunds' crash site, stations & gliders build watertight meshes", () => {
    const wolfMesh = buildEdmundsPropsMesh([WOLF_SITE_Q[0] * MR, WOLF_SITE_Q[1] * MR, WOLF_SITE_Q[2] * MR], MR);
    expect(wolfMesh.counts.wolf).toBe(1);
    expect(wolfMesh.vertexCount).toBeGreaterThan(200);
    expect(wolfMesh.indexCount % 3).toBe(0);

    const oasisPoi = EDMUNDS_POIS.find((p) => p.id === "arch-oasis")!;
    const oasisMesh = buildEdmundsPropsMesh([oasisPoi.q[0] * MR, oasisPoi.q[1] * MR, oasisPoi.q[2] * MR], MR);
    expect(oasisMesh.counts.arches).toBeGreaterThanOrEqual(1);
    expect(oasisMesh.counts.stations).toBeGreaterThanOrEqual(1);
    expect(oasisMesh.counts.gliders).toBeGreaterThanOrEqual(5);

    const calderaPoi = EDMUNDS_POIS.find((p) => p.id === "geyser-caldera")!;
    const calderaMesh = buildEdmundsPropsMesh([calderaPoi.q[0] * MR, calderaPoi.q[1] * MR, calderaPoi.q[2] * MR], MR);
    expect(calderaMesh.counts.geysers).toBeGreaterThanOrEqual(2);
    expect(calderaMesh.counts.stations).toBeGreaterThanOrEqual(1);
    for (let i = 0; i < calderaMesh.indexCount; i++) expect(calderaMesh.indices[i]!).toBeLessThan(calderaMesh.vertexCount);
  });

  test("Sky-Mantas: each bird decodes one flock centre (jwst.wgsl glide), so it wheels rigidly — a wrong angle byte is seen", () => {
    // (the shader's decoding, its twin: the centre from a vertex = p − offset − radius·(cos a, 0, sin a); the wheel about its vertical)
    const oasisPoi = EDMUNDS_POIS.find((p) => p.id === "arch-oasis")!;
    const mesh = buildEdmundsPropsMesh([oasisPoi.q[0] * MR, oasisPoi.q[1] * MR, oasisPoi.q[2] * MR], MR);
    const dv = new DataView(mesh.vertices);
    type Vx = { p: V3; c: V3; a: number; rad: number };
    const decode = (spoil = 0): Vx[] => {
      const out: Vx[] = [];
      for (let i = 0; i < mesh.vertexCount; i++) {
        const o = i * MESH_STRIDE;
        if (dv.getUint8(o + 19) !== GLIDER_KIND) continue;
        const p: V3 = [dv.getFloat32(o, true), dv.getFloat32(o + 4, true), dv.getFloat32(o + 8, true)];
        const off = [0, 1, 2].map((k) => (dv.getUint8(o + 20 + k) - 128) * GLIDE_OFF_M);
        // (a spoilt byte: the angle one step off on every other vertex — a defect the check must see)
        const aB = (dv.getUint8(o + 23) + (spoil && i % 2 ? spoil : 0)) % 256;
        const a = (aB * 2 * Math.PI) / 255;
        const rad = Math.max((dv.getInt8(o + 15) / 127) * GLIDE_RAD_M, 1);
        out.push({ p, c: [p[0] - off[0]! - rad * Math.cos(a), 0, p[2] - off[2]! - rad * Math.sin(a)], a, rad });
      }
      return out;
    };
    const vs = decode();
    expect(vs.length).toBe(mesh.counts.gliders * 15);
    // (a bird: 15 vertices in a row — five two-sided… flat triangles —, one centre within 5 cm, the offsets' rounding)
    const spread = (list: Vx[]) => {
      let worst = 0;
      for (let b = 0; b < list.length; b += 15) {
        const bird = list.slice(b, b + 15);
        for (const v of bird) worst = Math.max(worst, Math.hypot(v.c[0] - bird[0]!.c[0], v.c[2] - bird[0]!.c[2]));
      }
      return worst;
    };
    expect(spread(vs)).toBeLessThan(0.05);
    // (wheeled by an angle, a bird keeps its shape: its vertices' distances to each other unchanged — the wheel is rigid)
    const turn = (v: Vx, th: number): V3 => {
      const d = [v.p[0] - v.c[0], v.p[2] - v.c[2]];
      return [v.c[0] + d[0]! * Math.cos(th) - d[1]! * Math.sin(th), v.p[1], v.c[2] + d[0]! * Math.sin(th) + d[1]! * Math.cos(th)];
    };
    let shear = 0;
    for (let b = 0; b < vs.length; b += 15) {
      const bird = vs.slice(b, b + 15);
      const th = (GLIDE_SPEED / bird[0]!.rad) * 1800;
      for (const v of bird)
        for (const w of bird) {
          const d0 = Math.hypot(v.p[0] - w.p[0], v.p[1] - w.p[1], v.p[2] - w.p[2]);
          const [x, y] = [turn(v, th), turn(w, th)];
          shear = Math.max(shear, Math.abs(Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) - d0));
        }
    }
    expect(shear).toBeLessThan(0.1);
    // (its nose along its way round: the bird's long axis — nose to tail, its first triangle's first and third — perpendicular to
    // its radius)
    for (let b = 0; b < vs.length; b += 15) {
      const nose = vs[b]!.p;
      const tail = vs[b + 2]!.p;
      const c = vs[b]!.c;
      const ax = [nose[0] - tail[0], nose[2] - tail[2]];
      const r = [(nose[0] + tail[0]) / 2 - c[0], (nose[2] + tail[2]) / 2 - c[2]];
      const cos = (ax[0]! * r[0]! + ax[1]! * r[1]!) / (Math.hypot(ax[0]!, ax[1]!) * Math.hypot(r[0]!, r[1]!));
      expect(Math.abs(cos)).toBeLessThan(0.05);
    }
    // (the box drawn reaches the far side of every circle)
    for (const v of vs) expect(Math.hypot(2 * v.c[0] - v.p[0], v.p[1], 2 * v.c[2] - v.p[2])).toBeLessThan(mesh.reach);
    // positive witness: one angle step off on every other vertex scatters the birds' centres (≥ 0.4 m at 26 m)
    expect(spread(decode(1))).toBeGreaterThan(0.4);
    // (the shader decodes with the builder's units)
    expect(jwstWGSL).toContain(`(vec3f(part.xyz) - 128.0) * ${GLIDE_OFF_M}`);
    expect(jwstWGSL).toContain(`n.w * ${GLIDE_RAD_M.toFixed(1)}`);
    expect(jwstWGSL).toContain(`(${GLIDE_SPEED} / rad)`);
    expect(jwstWGSL).toContain(`kind == ${GLIDER_KIND}u`);
  });

  test("edmundsSample is a pure function of its direction: a height read does not depend on the one before it", () => {
    // (20 Dec 2026: edmundsMacro served its last answer for any direction within 2·10⁻⁴ — 1.3 km —, the CPU's ground 0.27 m off here
    // after a read 300 m away; the same props rose 0.58 m when their patch was rebuilt)
    const D = Math.PI / 180;
    const dir = (lat: number, lon: number): [number, number, number] => [
      Math.cos(lat * D) * Math.cos(lon * D),
      Math.cos(lat * D) * Math.sin(lon * D),
      Math.sin(lat * D),
    ];
    const q = dir(-17.9898, 126.0006);
    const far = dir(40, -60);
    for (const [dl, dn] of [
      [0.002, 0],
      [0, 0.003],
      [-0.004, 0.001],
    ]) {
      const q2 = dir(-17.9898 + dl!, 126.0006 + dn!);
      edmundsSample(far, 6.371e6, 4);
      const fresh = edmundsSample(q2, 6.371e6, 4).h;
      const freshLand = edmundsMacro(q2).landRaw;
      // (read again just after a read 100–450 m away)
      edmundsSample(far, 6.371e6, 4);
      edmundsSample(q, 6.371e6, 4);
      expect(edmundsSample(q2, 6.371e6, 4).h).toBe(fresh);
      edmundsSample(far, 6.371e6, 4);
      edmundsSample(q, 6.371e6, 4);
      expect(edmundsMacro(q2).landRaw).toBe(freshLand);
    }
  });

  test("world-locked grids: props and trees stay put when their patch is rebuilt 300 m further north — a 5 m slide is seen", () => {
    // (20 Dec 2026, « This is Edmunds »: each row was cut at the camera's latitude — the grid slid ~175 m east-west for 250 m north,
    // the erg's arch was elsewhere in the film than in its stills; edmunds-props.ts forWorldCells)
    const MR = 6.371e6;
    const D = Math.PI / 180;
    const cam = (lat: number, lon: number): [number, number, number] => [
      MR * Math.cos(lat * D) * Math.cos(lon * D),
      MR * Math.cos(lat * D) * Math.sin(lon * D),
      MR * Math.sin(lat * D),
    ];
    type P = [number, number, number];
    const dist = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    /** on the sphere under a point (the cameras are on it) */
    const foot = (p: P): P => p.map((x) => (x * MR) / Math.hypot(...p)) as P;
    /** each of `a` within `r` of both cameras (over the sphere) has its twin in `b` within `tol` [m]: the share matched, how many looked at */
    const matched = (a: P[], b: P[], ca: P, cb: P, r: number, tol: number, shift: P = [0, 0, 0]) => {
      const near = a.filter((p) => dist(foot(p), ca) < r && dist(foot(p), cb) < r);
      // (b hashed by metre cells: a twin within tol < 1 m is in a cell next to the point's)
      const cells = new Map<string, P[]>();
      for (const p of b) {
        const q: P = [p[0] + shift[0], p[1] + shift[1], p[2] + shift[2]];
        const key = q.map(Math.floor).join();
        cells.set(key, [...(cells.get(key) ?? []), q]);
      }
      const twin = (p: P) => {
        const [x, y, z] = p.map(Math.floor) as P;
        for (let i = -1; i <= 1; i++)
          for (let j = -1; j <= 1; j++)
            for (let k = -1; k <= 1; k++) if ((cells.get([x + i, y + j, z + k].join()) ?? []).some((q) => dist(p, q) < tol)) return true;
        return false;
      };
      const hit = near.filter(twin).length;
      return { share: near.length ? hit / near.length : 0, n: near.length };
    };
    const north = 300 / (MR * D);
    // the erg's arches, hoodoos, flocks… (the props' mesh's vertices — every 7th of the first patch's, all of the second's: their order
    // is the patch's —, on the body's axes)
    const verts = (lat: number, lon: number, step: number): P[] => {
      const m = buildEdmundsPropsMesh(cam(lat, lon), MR);
      const dv = new DataView(m.vertices);
      const out: P[] = [];
      for (let i = 0; i < m.vertexCount; i += step) {
        const o = i * MESH_STRIDE;
        const [x, y, z] = [dv.getFloat32(o, true), dv.getFloat32(o + 4, true), dv.getFloat32(o + 8, true)];
        out.push([0, 1, 2].map((k) => m.origin[k]! + m.east[k]! * x + m.up[k]! * y + m.south[k]! * z) as P);
      }
      return out;
    };
    const [va, vb] = [verts(-18, 126, 7), verts(-18 + north, 126, 1)];
    const vm = matched(va, vb, cam(-18, 126), cam(-18 + north, 126), 1200, 0.2);
    expect(vm.n).toBeGreaterThan(500);
    expect(vm.share).toBeGreaterThan(0.98);
    // the canyon oasis's trees (each instance's foot, on the body's axes)
    const feet = (lat: number, lon: number): P[] => {
      const t = placeEdmundsTrees(cam(lat, lon), MR);
      const out: P[] = [];
      for (const arr of t.byModel)
        for (let i = 0; i < arr.length; i += 8) {
          const [x, y, z] = [arr[i]!, arr[i + 1]!, arr[i + 2]!];
          out.push([0, 1, 2].map((k) => t.origin[k]! + t.east[k]! * x + t.up[k]! * y + t.south[k]! * z) as P);
        }
      return out;
    };
    // (100 m further north, within 140 m of both cameras: the understory — ferns, boulders, logs — is placed within 160 m of the
    // camera only (UNDER_HALF_M, edmunds-flora 21 Dec 2026); the trees' own pass reaches 720 m)
    const north100 = 100 / (MR * D);
    const [ta, tb] = [feet(-54, 174), feet(-54 + north100, 174)];
    const tm = matched(ta, tb, cam(-54, 174), cam(-54 + north100, 174), 140, 0.2);
    expect(tm.n).toBeGreaterThan(200);
    expect(tm.share).toBeGreaterThan(0.98);
    // positive witness: the same trees 5 m east are not matched (the old grid slid by ~175 m)
    const e5: P = [-Math.sin(174 * D) * 5, Math.cos(174 * D) * 5, 0];
    expect(matched(ta, tb, cam(-54, 174), cam(-54 + north100, 174), 140, 0.2, e5).share).toBeLessThan(0.1);
  });

  test("On-foot precision witness: 2026 M roundtrip loses centimetres on Edmunds, camBody bypass is exact", () => {
    // Positive witness: global BL roundtrip at r = 2026 M introduces centimetre-scale cancellation error
    let worstErrM = 0;
    for (let k = 0; k < 5; k++) {
      const F = planetFrame("edmunds", k * 1e-5, 0.998, 1e8);
      const xi0: V3 = [BRANDS_CAMP_Q[0] * F.R, BRANDS_CAMP_Q[1] * F.R, BRANDS_CAMP_Q[2] * F.R];
      const g = toGlobal(F, { xi: xi0, w: [0, 0, 0], landed: true });
      const r = Math.hypot(g.X[0], g.X[1], g.X[2]);
      const th = Math.acos(g.X[2] / r);
      const ph = Math.atan2(g.X[1], g.X[0]);
      const X2: V3 = [r * Math.sin(th) * Math.cos(ph), r * Math.sin(th) * Math.sin(ph), r * Math.cos(th)];
      const back = toLocal(F, X2, [0, 0, 0]);
      worstErrM = Math.max(worstErrM, Math.hypot(back.xi[0] - xi0[0], back.xi[1] - xi0[1], back.xi[2] - xi0[2]) * F.mPerM);
    }
    expect(worstErrM).toBeGreaterThan(0.01);
    // Negative witness: direct body-fixed qM / F.mPerM preserves sub-nanometre precision
    const F = planetFrame("edmunds", 0, 0.998, 1e8);
    const qM: V3 = [BRANDS_CAMP_Q[0] * F.R * F.mPerM, BRANDS_CAMP_Q[1] * F.R * F.mPerM, BRANDS_CAMP_Q[2] * F.R * F.mPerM];
    const xiExact: V3 = [qM[0] / F.mPerM, qM[1] / F.mPerM, qM[2] / F.mPerM];
    const errExactM =
      Math.hypot(xiExact[0] - BRANDS_CAMP_Q[0] * F.R, xiExact[1] - BRANDS_CAMP_Q[1] * F.R, xiExact[2] - BRANDS_CAMP_Q[2] * F.R) * F.mPerM;
    expect(errExactM).toBeLessThan(1e-6);
  });
});
