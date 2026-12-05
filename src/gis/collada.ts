// The GIS viewer's COLLADA reader (docs/PLAN-GIS-VIEWER-AAA.md G4-3D; COLLADA 1.4/1.5, as KML's Model points to it — Google
// Earth's and SketchUp's exports): the scene's node tree (matrix, translate, rotate, scale; instanced nodes), each
// geometry's triangles, polylists and polygons (fans) with their positions, normals and first texture coordinates by their
// inputs' offsets, their materials (an effect's diffuse colour or picture through its sampler and surface; transparency),
// the asset's unit and up axis — turned to east, north, up [m] (Z_UP: x east, y north; Y_UP: x east, −z north). Pictures
// are references resolved by the caller (in the KMZ, or beside it). Lines and other primitives are noted. Pure.

import { det3, type GisMesh, MESH_LIMITS, MeshBuilder, MeshError, normalMatrix } from "./mesh";
import { attr, child, kids, parseXml, text, type XmlNode } from "./xml";

type M4 = number[];
const nums = (s: string) => s.trim().split(/\s+/).filter(Boolean).map(Number);

/** column-major a × b */
function mul(a: M4, b: M4): M4 {
  const o = new Array<number>(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r]! += a[k * 4 + r]! * b[c * 4 + k]!;
  return o;
}
const I: M4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

/** A node's own transform: its elements in order (COLLADA's <matrix> is row-major). */
function nodeMatrix(n: XmlNode): M4 {
  let M = I;
  for (const c of n.children) {
    const v = nums(text(c));
    let T: M4 | null = null;
    if (c.local === "matrix" && v.length === 16)
      T = [v[0]!, v[4]!, v[8]!, v[12]!, v[1]!, v[5]!, v[9]!, v[13]!, v[2]!, v[6]!, v[10]!, v[14]!, v[3]!, v[7]!, v[11]!, v[15]!];
    else if (c.local === "translate" && v.length === 3) T = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, v[0]!, v[1]!, v[2]!, 1];
    else if (c.local === "scale" && v.length === 3) T = [v[0]!, 0, 0, 0, 0, v[1]!, 0, 0, 0, 0, v[2]!, 0, 0, 0, 0, 1];
    else if (c.local === "rotate" && v.length === 4) {
      const l = Math.hypot(v[0]!, v[1]!, v[2]!) || 1;
      const x = v[0]! / l,
        y = v[1]! / l,
        z = v[2]! / l,
        a = (v[3]! * Math.PI) / 180;
      const s = Math.sin(a),
        k = 1 - Math.cos(a),
        co = Math.cos(a);
      T = [
        co + x * x * k,
        y * x * k + z * s,
        z * x * k - y * s,
        0,
        x * y * k - z * s,
        co + y * y * k,
        z * y * k + x * s,
        0,
        x * z * k + y * s,
        y * z * k - x * s,
        co + z * z * k,
        0,
        0,
        0,
        0,
        1,
      ];
    }
    if (T) M = mul(M, T);
  }
  return M;
}

/** A COLLADA document read into a mesh (east, north, up [m]); `resolve` turns a picture's path into a reference. */
export function readCollada(src: string, o: { resolve?: (path: string) => string } = {}): GisMesh {
  const root = parseXml(src, { maxNodes: 4_000_000 });
  if (root.local !== "COLLADA") throw new MeshError(`not a COLLADA document (<${root.name}>)`);
  const B = new MeshBuilder();
  const asset = child(root, "asset");
  const unit = Number(attr(child(asset, "unit"), "meter") ?? 1) || 1;
  const up = text(child(asset, "up_axis")) || "Y_UP";
  if (up === "X_UP") B.notes.add("X_UP axes (read as Y_UP)");
  // the ids
  const ids = new Map<string, XmlNode>();
  const index = (x: XmlNode) => {
    const id = attr(x, "id");
    if (id) ids.set(id, x);
    for (const c of x.children) index(c);
  };
  index(root);
  const ref = (u: string | undefined) => (u ? ids.get(u.replace(/^#/, "")) : undefined);

  // materials: material → effect → diffuse colour / picture
  const matIndex = new Map<string, number>();
  const imageIndex = new Map<string, number>();
  const imageOf = (id: string): number | undefined => {
    if (imageIndex.has(id)) return imageIndex.get(id);
    const im = ids.get(id);
    if (im?.local !== "image") return undefined;
    const from = text(child(im, "init_from")) || text(child(child(im, "init_from"), "ref"));
    if (!from) return undefined;
    const path = decodeURIComponent(from.replace(/^file:\/\/\/?/, ""));
    B.images.push({ ref: o.resolve ? o.resolve(path) : path });
    imageIndex.set(id, B.images.length - 1);
    return B.images.length - 1;
  };
  const material = (id: string | undefined): number => {
    if (!id) return fallback();
    const known = matIndex.get(id);
    if (known !== undefined) return known;
    const m = ref(id);
    const eff = ref(attr(child(m, "instance_effect"), "url"));
    const prof = child(eff, "profile_COMMON");
    const tech = child(prof, "technique");
    const shade = tech?.children.find((c) => ["phong", "lambert", "blinn", "constant"].includes(c.local));
    const diffuse = child(shade, "diffuse") ?? child(shade, "emission");
    const colour = nums(text(child(diffuse, "color")));
    let image: number | undefined;
    const tex = child(diffuse, "texture");
    if (tex) {
      // sampler → surface → image (1.4), or the texture names the image (some exporters)
      const params = new Map<string, XmlNode>();
      for (const np of [...kids(prof, "newparam"), ...kids(eff, "newparam")]) if (attr(np, "sid")) params.set(attr(np, "sid")!, np);
      const name = attr(tex, "texture") ?? "";
      const sampler = params.get(name);
      const surfaceSid = text(child(child(sampler, "sampler2D"), "source"));
      const surface = params.get(surfaceSid);
      const imgId =
        text(child(child(surface, "surface"), "init_from")) ||
        attr(child(child(sampler, "sampler2D"), "instance_image"), "url")?.slice(1) ||
        name;
      image = imageOf(imgId);
    }
    const tr = Number(text(child(child(shade, "transparency"), "float")) || 1);
    const alpha = colour.length === 4 ? colour[3]! : 1;
    B.materials.push({
      colour: colour.length >= 3 ? [colour[0]!, colour[1]!, colour[2]!, alpha * (Number.isFinite(tr) ? tr : 1)] : [1, 1, 1, 1],
      image,
      unlit: shade?.local === "constant",
      twoSided: !!descendant(eff, "double_sided"),
    });
    const i = B.materials.length - 1;
    if (alpha * tr < 0.999) B.materials[i]!.blend = true;
    matIndex.set(id, i);
    return i;
  };
  let fb = -1;
  const fallback = () => {
    if (fb < 0) {
      B.materials.push({ colour: [0.8, 0.8, 0.8, 1] });
      fb = B.materials.length - 1;
    }
    return fb;
  };

  // a source's values and stride
  const source = (id: string | undefined): { v: number[]; stride: number } | null => {
    const s = ref(id);
    if (!s) return null;
    if (s.local === "vertices")
      return source(
        attr(
          kids(s, "input").find((i) => attr(i, "semantic") === "POSITION"),
          "source",
        ),
      );
    const fa = child(s, "float_array");
    const acc = child(child(s, "technique_common"), "accessor");
    return { v: nums(text(fa)), stride: Number(attr(acc, "stride") ?? 3) || 3 };
  };
  // to east, north, up
  const axes = (p: number[]): number[] => (up === "Z_UP" ? [p[0]!, p[1]!, p[2]!] : [p[0]!, -p[2]!, p[1]!]);

  const geometry = (g: XmlNode, M: M4, bind: Map<string, string>) => {
    const N = normalMatrix(M);
    const mesh = child(g, "mesh");
    if (!mesh || !N) {
      if (!mesh) B.notes.add("geometries other than meshes (splines, breps)");
      return;
    }
    // (a node mirrored — a negative scale, SketchUp's flipped components —: its triangles' winding turned)
    B.mirrored = det3(M) < 0;
    for (const prim of mesh.children) {
      if (prim.local === "lines" || prim.local === "linestrips") {
        B.notes.add("lines of models (not drawn)");
        continue;
      }
      if (!["triangles", "polylist", "polygons", "trifans", "tristrips"].includes(prim.local)) continue;
      const inputs = kids(prim, "input");
      let stride = 0;
      type Src = { v: number[]; stride: number } | null;
      let P: Src = null,
        Nn: Src = null,
        T: Src = null;
      let po = 0,
        no = -1,
        to = -1;
      for (const i of inputs) {
        const off = Number(attr(i, "offset") ?? 0);
        stride = Math.max(stride, off + 1);
        const sem = attr(i, "semantic");
        if (sem === "VERTEX") {
          P = source(attr(i, "source"));
          po = off;
          // (normals and texture coordinates given in <vertices>: indexed as the positions)
          const vtx = ref(attr(i, "source"));
          for (const vi of kids(vtx, "input")) {
            if (attr(vi, "semantic") === "NORMAL" && no < 0) {
              Nn = source(attr(vi, "source"));
              no = off;
            }
            if (attr(vi, "semantic") === "TEXCOORD" && to < 0) {
              T = source(attr(vi, "source"));
              to = off;
            }
          }
        } else if (sem === "NORMAL") {
          Nn = source(attr(i, "source"));
          no = off;
        } else if (sem === "TEXCOORD" && (to < 0 || attr(i, "set") === "0")) {
          T = source(attr(i, "source"));
          to = off;
        }
      }
      if (!P) continue;
      const mat = material(bind.get(attr(prim, "material") ?? "") ?? attr(prim, "material"));
      const corner = (idx: number[], k: number): number => {
        const pi = idx[k * stride + po]!;
        const p = [P!.v[pi * P!.stride]! * unit, P!.v[pi * P!.stride + 1]! * unit, P!.v[pi * P!.stride + 2]! * unit];
        if (!p.every(Number.isFinite)) throw new MeshError("an index past its positions");
        const w = [
          M[0]! * p[0]! + M[4]! * p[1]! + M[8]! * p[2]! + M[12]! * unit,
          M[1]! * p[0]! + M[5]! * p[1]! + M[9]! * p[2]! + M[13]! * unit,
          M[2]! * p[0]! + M[6]! * p[1]! + M[10]! * p[2]! + M[14]! * unit,
        ];
        let n: number[] | null = null;
        if (Nn && no >= 0) {
          const ni = idx[k * stride + no]!;
          const a = Nn.v[ni * Nn.stride]!,
            b = Nn.v[ni * Nn.stride + 1]!,
            c = Nn.v[ni * Nn.stride + 2]!;
          if ([a, b, c].every(Number.isFinite))
            n = axes([N[0]! * a + N[1]! * b + N[2]! * c, N[3]! * a + N[4]! * b + N[5]! * c, N[6]! * a + N[7]! * b + N[8]! * c]);
        }
        let t: number[] | null = null;
        if (T && to >= 0) {
          const ti = idx[k * stride + to]!;
          // (COLLADA's v goes up: the pictures' rows go down)
          t = [T.v[ti * T.stride]!, 1 - T.v[ti * T.stride + 1]!];
        }
        return B.vertex(axes(w), n, t);
      };
      const fan = (idx: number[], from: number, count: number) => {
        const vs: number[] = [];
        for (let k = 0; k < count; k++) vs.push(corner(idx, from + k));
        for (let k = 1; k + 1 < vs.length; k++) B.triangle(mat, vs[0]!, vs[k]!, vs[k + 1]!);
      };
      if (prim.local === "triangles") {
        const idx = nums(text(child(prim, "p")));
        if (idx.length > MESH_LIMITS.indices * 4) throw new MeshError("a primitive too large");
        for (let k = 0; k + 2 < idx.length / stride; k += 3) fan(idx, k, 3);
      } else if (prim.local === "polylist") {
        const idx = nums(text(child(prim, "p")));
        let at = 0;
        for (const c of nums(text(child(prim, "vcount")))) {
          fan(idx, at, c);
          at += c;
        }
      } else if (prim.local === "polygons" || prim.local === "trifans") {
        for (const p of kids(prim, "p")) {
          const idx = nums(text(p));
          fan(idx, 0, idx.length / stride);
        }
        if (kids(prim, "ph").length) B.notes.add("polygons with holes in models (their outer ring drawn)");
      } else {
        for (const p of kids(prim, "p")) {
          const idx = nums(text(p));
          const vs: number[] = [];
          for (let k = 0; k < idx.length / stride; k++) vs.push(corner(idx, k));
          for (let k = 0; k + 2 < vs.length; k++)
            k % 2 ? B.triangle(mat, vs[k + 1]!, vs[k]!, vs[k + 2]!) : B.triangle(mat, vs[k]!, vs[k + 1]!, vs[k + 2]!);
        }
      }
    }
  };

  const walk = (n: XmlNode, parent: M4, depth: number) => {
    if (depth > MESH_LIMITS.depth) {
      B.notes.add("a node tree too deep (cut)");
      return;
    }
    const M = mul(parent, nodeMatrix(n));
    for (const c of n.children) {
      if (c.local === "instance_geometry") {
        const bind = new Map<string, string>();
        for (const im of kids(child(child(c, "bind_material"), "technique_common"), "instance_material"))
          if (attr(im, "symbol")) bind.set(attr(im, "symbol")!, attr(im, "target") ?? "");
        const g = ref(attr(c, "url"));
        if (g) geometry(g, M, bind);
      } else if (c.local === "node") walk(c, M, depth + 1);
      else if (c.local === "instance_node") {
        const t = ref(attr(c, "url"));
        if (t) walk(t, M, depth + 1);
      }
    }
  };
  const sceneUrl = attr(child(child(root, "scene"), "instance_visual_scene"), "url");
  const vs = ref(sceneUrl) ?? child(child(root, "library_visual_scenes"), "visual_scene");
  if (!vs) throw new MeshError("a COLLADA document without a scene");
  for (const n of kids(vs, "node")) walk(n, I, 0);
  return B.finish();
}

function descendant(x: XmlNode | undefined, local: string): XmlNode | undefined {
  if (!x) return undefined;
  for (const c of x.children) {
    if (c.local === local) return c;
    const d = descendant(c, local);
    if (d) return d;
  }
  return undefined;
}
