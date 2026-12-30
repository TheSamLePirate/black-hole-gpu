import { expect, test } from "bun:test";
import traceWGSL from "../src/shaders/trace.wgsl" with { type: "text" };
import { edmundsCeil, edmundsMacro, edmundsSample } from "../src/terrain";

// The highest ground a climate of Edmunds can make (terrain.ts edmundsCeil, trace.wgsl): what stops the ground's shadow march (nearShadow), which the
// GPU runs under its pixel's own climate. Under one height of the relief, a mountain's shadow would be lost.
type V3 = [number, number, number];
const somewhere = (k: number): V3 => {
  // (a spiral over the sphere, stepped by the golden angle: no chance in it)
  const z = 1 - (2 * k + 1) / N,
    a = k * 2.399963229728653,
    r = Math.sqrt(1 - z * z);
  return [r * Math.cos(a), r * Math.sin(a), z];
};
const N = 120_000;

test("no ground of Edmunds stands over what its climate allows, and a beach's bound is far under the world's", () => {
  let nearest = Infinity,
    low = 0,
    land = 0,
    highest = 0;
  for (let k = 0; k < N; k++) {
    const q = somewhere(k),
      s = edmundsSample(q),
      top = edmundsCeil(s.macro);
    nearest = Math.min(nearest, top - s.h);
    highest = Math.max(highest, s.h);
    if (s.h > 0 && s.h < 30) {
      land++;
      if (top < 2000) low++;
    }
  }
  expect(nearest).toBeGreaterThan(0);
  // (the witness: heights were met, and the bound bites: under 2 km for the most of the low shores, where the march went to 6)
  expect(highest).toBeGreaterThan(3000);
  expect(land).toBeGreaterThan(200);
  expect(low / land).toBeGreaterThan(0.9);
}, 20_000);

test("the shader's is the same sum", () => {
  const body = traceWGSL.slice(traceWGSL.indexOf("fn edmundsCeil("));
  const expr = body.slice(body.indexOf("return") + 6, body.indexOf(";", body.indexOf("return")));
  const of = new Function("M", "tect", "volc", "max", `return ${expr.replace(/M\[(\d)\]\.(\w)/g, "M[$1].$2")}`);
  for (let k = 0; k < 400; k++) {
    const m = edmundsMacro(somewhere(k * 299));
    const M = [
      { x: m.landRaw, y: m.humid, z: m.tect, w: m.volc },
      { x: m.polar, y: m.erg, z: m.oasis, w: m.mesaZone },
    ];
    expect(of(M, m.tect, m.volc, Math.max)).toBeCloseTo(edmundsCeil(m), 6);
  }
});
