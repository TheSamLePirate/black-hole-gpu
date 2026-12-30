import { expect, test } from "bun:test";
import { Glob } from "bun";

// No loop of a shader stops on a fractional number alone: `f32(i) < oct` never ends where oct is not a number and the compiler has turned
// the test round (it may: a shader is not promised NaN), and a card held some seconds is lost for the whole browser. The octaves' loops
// were the only ones of the tracer's 116 on the low orbit, where an NVIDIA card was lost (docs/PROBLEMES-A-REGLER.md, « Carte graphique
// perdue sous Linux »): a cause supposed, not proven.

/** the loops' headers whose test compares a fractional number: [line, header] */
export function fractionalLoops(code: string): [number, string][] {
  const out: [number, string][] = [];
  code.split("\n").forEach((line, at) => {
    const words = line.replace(/\/\/.*$/, "");
    for (const m of words.matchAll(/\bfor\s*\(([^;]*);([^;]*);/g)) {
      const [, start = "", stop = ""] = m;
      const fraction = (term: string) => /\bf32\s*\(\s*\w+\s*\)\s*[<>]|[<>]=?\s*f32\s*\(|[<>]=?\s*-?\d*\.\d/.test(term);
      const counter = /\bvar\s+(\w+)/.exec(start)?.[1] ?? "";
      // (`i < n && light > 0.01`: the whole number ends it, whatever the light)
      const ended = !stop.includes("||") && stop.split("&&").some((t) => !fraction(t) && new RegExp(`^\\s*${counter}\\s*[<>]`).test(t));
      if (/=\s*-?\d*\.\d/.test(start) || (fraction(stop) && !ended)) out.push([at + 1, m[0]]);
    }
  });
  return out;
}

test("positive witness: the octaves' old loops are seen", () => {
  expect(fractionalLoops("  for (var i = 0; f32(i) < oct; i++) {")).toHaveLength(1);
  expect(fractionalLoops("fn a() {\n  for (var i = i0 + 1; f32(i) < oct; i++) {")[0]?.[0]).toBe(2);
  expect(fractionalLoops("for (var t = 0.0; t < far; t += 0.1) {")).toHaveLength(1);
});

test("negative witness: a whole number's loop, a comment, a fraction in the body are left alone", () => {
  expect(fractionalLoops("for (var i = 0; i < octaveTurns(oct); i++) { s += f32(i) * 0.5; }")).toEqual([]);
  expect(fractionalLoops("// for (var i = 0; f32(i) < oct; i++) {")).toEqual([]);
  expect(fractionalLoops("for (var i = 0; i < n && trans > 0.012; i++) {")).toEqual([]);
});

test("no shader of the game has one", async () => {
  const found: string[] = [];
  let loops = 0;
  for await (const file of new Glob("src/**/*.{wgsl,ts}").scan(`${import.meta.dir}/..`)) {
    const code = await Bun.file(`${import.meta.dir}/../${file}`).text();
    // (the processor's own loops are not the card's: in a .ts, only those written `var i`, WGSL's word)
    const card = file.endsWith(".wgsl") ? code : code.replace(/for\s*\((let|const)\b/g, "each (");
    loops += card.match(/\bfor\s*\(\s*var\b/g)?.length ?? 0;
    for (const [line, words] of fractionalLoops(card)) found.push(`${file}:${line} ${words}`);
  }
  expect(loops).toBeGreaterThan(300);
  expect(found).toEqual([]);
});

test("the whole number asks for the same turns as the fraction did", () => {
  const turns = (oct: number) => Math.min(Math.max(Math.trunc(Math.ceil(oct)), 0), 16);
  for (let k = -200; k <= 1100; k++) {
    const oct = Math.fround(k / 100);
    let old = 0;
    while (old < oct) old++;
    expect(turns(oct)).toBe(old);
  }
});
