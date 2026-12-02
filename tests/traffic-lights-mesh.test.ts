import { expect, test } from "bun:test";
import { gunzipSync } from "node:zlib";
import { parseA320 } from "../src/a320/rig";
import { ATTACHMENTS } from "../src/traffic/attachments";

// The airliners' lights on their meshes (Sam, 2 Dec 2026: « la lumière rouge des avions est sur le flanc gauche de la carlingue, pas en bout
// de l'aile gauche… make it perfect pour tous les avions, sur toutes les vues »): each light's attachment — the navigation lights at the
// wingtips, the white at the tail, the red beacons, the wing's effects — measured against the mesh drawn, its nearest triangle. A light
// off the skin floats in the air or sinks in the fuselage; a navigation light short of the span sits on the flank seen from aside.

type V = [number, number, number];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** a point's distance to a triangle (Ericson, Real-Time Collision Detection 5.1.5) */
function toTri(p: V, a: V, b: V, c: V): number {
  const ab = sub(b, a),
    ac = sub(c, a),
    ap = sub(p, a);
  const d1 = dot(ab, ap),
    d2 = dot(ac, ap);
  let q: V;
  if (d1 <= 0 && d2 <= 0) q = a;
  else {
    const bp = sub(p, b),
      d3 = dot(ab, bp),
      d4 = dot(ac, bp);
    const cp = sub(p, c),
      d5 = dot(ab, cp),
      d6 = dot(ac, cp);
    const vc = d1 * d4 - d3 * d2,
      vb = d5 * d2 - d1 * d6,
      va = d3 * d6 - d5 * d4;
    if (d3 >= 0 && d4 <= d3) q = b;
    else if (d6 >= 0 && d5 <= d6) q = c;
    else if (vc <= 0 && d1 >= 0 && d3 <= 0) {
      const v = d1 / (d1 - d3);
      q = [a[0] + ab[0] * v, a[1] + ab[1] * v, a[2] + ab[2] * v];
    } else if (vb <= 0 && d2 >= 0 && d6 <= 0) {
      const w = d2 / (d2 - d6);
      q = [a[0] + ac[0] * w, a[1] + ac[1] * w, a[2] + ac[2] * w];
    } else if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
      const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
      q = [b[0] + (c[0] - b[0]) * w, b[1] + (c[1] - b[1]) * w, b[2] + (c[2] - b[2]) * w];
    } else {
      const den = 1 / (va + vb + vc),
        v = vb * den,
        w = vc * den;
      q = [a[0] + ab[0] * v + ac[0] * w, a[1] + ab[1] * v + ac[1] * w, a[2] + ab[2] * v + ac[2] * w];
    }
  }
  return Math.hypot(...sub(p, q));
}

function mesh(id: string): { v: Float32Array; idx: Uint32Array } {
  const path =
    id === "a320"
      ? "assets/a320/a320.bin"
      : `assets/traffic/${["a320t", "crj900"].includes(id) ? (id === "a320t" ? "a320" : id) : `boeing/${id}`}.bin`;
  let u8 = new Uint8Array(require("node:fs").readFileSync(path));
  if (u8[0] === 0x1f) u8 = new Uint8Array(gunzipSync(u8));
  const buf = u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength) as ArrayBuffer;
  if (id === "a320") {
    const m = parseA320(buf);
    return { v: m.verts, idx: m.idx };
  }
  const [, , nv, ni] = new Uint32Array(buf, 0, 4) as unknown as number[];
  return { v: new Float32Array(buf, 40, nv! * 10), idx: new Uint32Array(buf, 40 + nv! * 40, ni!) };
}
function nearest(m: { v: Float32Array; idx: Uint32Array }, p: V): number {
  const at = (i: number): V => [m.v[10 * i]!, m.v[10 * i + 1]!, m.v[10 * i + 2]!];
  let best = Number.POSITIVE_INFINITY;
  for (let t = 0; t < m.idx.length; t += 3) {
    const a = at(m.idx[t]!);
    // (far triangles skipped: none of its vertices within 15 m)
    if (Math.abs(a[0] - p[0]) > 15 || Math.abs(a[2] - p[2]) > 15) continue;
    best = Math.min(best, toTri(p, a, at(m.idx[t + 1]!), at(m.idx[t + 2]!)));
  }
  return best;
}

const MODELS = ["a320t", "crj900", "b738", "b772", "b77w", "b744", "a320"] as const;
const LIGHTS = ["nav", "tail", "beacon", "lower", "tip"] as const;

test("every airliner's lights on its skin — the navigation lights at the wingtips, none short of the span", () => {
  const rows: string[] = [];
  const off: string[] = [];
  for (const id of MODELS) {
    const m = mesh(id);
    let span = 0;
    for (let i = 0; i < m.v.length; i += 10) span = Math.max(span, Math.abs(m.v[i]!));
    const A = ATTACHMENTS[id] as unknown as Record<string, V>;
    const d = LIGHTS.map((k) => nearest(m, A[k]!));
    rows.push(
      `${id}: ${LIGHTS.map((k, i) => `${k} ${d[i]!.toFixed(2)} m`).join(" · ")} · nav at ${((100 * A.nav![0]) / span).toFixed(1)} % of the half-span`,
    );
    LIGHTS.forEach((k, i) => {
      if (d[i]! > 0.45) off.push(`${id}.${k} ${d[i]!.toFixed(2)} m off the skin`);
    });
    if (A.nav![0] < 0.93 * span) off.push(`${id}.nav at ${A.nav![0]} m, the span's tip at ${span.toFixed(2)} m`);
  }
  console.log(rows.join("\n"));
  expect(off).toEqual([]);
});
