import { expect, test } from "bun:test";

// The loops' guard (scripts/lib/loop-guard.js), its words on a shader: each loop counted, its line told, the comments' loops left alone,
// the tracer's entry called by one that writes the loop's number. (A true shader compiled: scripts/orbit-cdp.ts --rehearse --guard.)
const code = (await Bun.file(`${import.meta.dir}/../scripts/lib/loop-guard.js`).text())
  .replace("__LIMIT__", "1000")
  .replace("__GUARD__", "true")
  .replace("__SWITCHES__", "false")
  .replace("__SHOW_CUTS__", "true")
  .replace("__CUT__", "[]")
  .replace("__GUARD_IN__", "null")
  .replace("__FIX__", "true")
  .replace("__WITNESS__", "false")
  .replace("const ONLY = __ONLY__", 'const ONLY = "trace"')
  .replace("const STUB = __STUB__", 'const STUB = ["a", "nowhere"]')
  .replace("const NUMBERS = __NUMBERS__", "const NUMBERS = []")
  .replace("const NO_BARRIER = __NO_BARRIER__", "const NO_BARRIER = true");
const proto = () => ({
  prototype: { createShaderModule() {}, createComputePipeline() {}, createComputePipelineAsync() {}, setPipeline() {} },
});
const page: {
  __loops?: {
    failed: string[];
    stubbed(c: string): string;
    instrument(c: string, l: string): string;
    loops: ({ line: number; words: string } | null)[];
  };
} = {};
new Function("window", "GPUDevice", "GPUComputePassEncoder", code)(page, proto(), proto());

const SHADER = `@group(0) @binding(1) var<storage, read_write> accum: array<vec4f>;
// for (a comment) {
fn a(n: u32) -> u32 {
  var i = 0u;
  while (i < n) { i++; }
  for (var k = 0u; k < min(n, 4u); k++) { if (k == 2u) { continue; } }
  loop { if (i == 0u) { break; } i--; }
  return i;
}
@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid: vec3u, @builtin(local_invocation_id) lid: vec3u,
        @builtin(local_invocation_index) li: u32) {
  if (gid.x > 4u) { return; }
  accum[gid.x] = vec4f(f32(a(li)));
}`;

test("each loop has its counter and its line; a comment's none; the entry tells the loop's number after its body", () => {
  const G = page.__loops!;
  const out = G.instrument(SHADER, "trace");
  expect(G.loops.slice(1).map((l) => l!.line)).toEqual([5, 6, 7]);
  expect(out.match(/gdN \+= 1u;/g)!.length).toBe(3);
  expect(out).toContain("while (i < n) { if (gdN > 1000u) { if (gdWho == 0u) { gdWho = 1u; } break; } gdN += 1u;  i++; }");
  expect(out).toContain("fn gd_main( gid: vec3u,  lid: vec3u,");
  expect(out).toContain("gd_main(gid, lid, li); if (gdWho != 0u) { accum[gdWho] =");
  expect(out.match(/@compute/g)!.length).toBe(1);
  expect(G.instrument("fn b() {}", "none")).toBe("fn b() {}");
  // (a barrier in the function: its loops left as they are)
  const barrier = "fn c() { for (var i = 0u; i < 3u; i++) { workgroupBarrier(); } }";
  expect(G.instrument(barrier, "fft")).toBe(barrier);
});

test("a function that gives back nothing of its own type; a name not found told; the barriers out", () => {
  const G = page.__loops!;
  const out = G.stubbed(`${SHADER}\nfn d() { workgroupBarrier(); }`);
  expect(out).toContain("fn a(n: u32) -> u32 { return u32(); ");
  expect(out).not.toContain("workgroupBarrier");
  expect(G.failed).toEqual(["stub: no function nowhere"]);
});

// (31 Dec 2026: 23 switches were taken for proven on an empty canvas; their witness turns the ground grey where a cut piece was met)
test("the switches' witness: a cut piece marks the ground's colour, the whole ground's cut does not need to", () => {
  const G = page.__loops!;
  const out = (G as unknown as { switched: (s: string) => string }).switched(
    "fn earthRelief(q: vec3f) -> vec4f { return vec4f(q, 1.0); }\nfn earthGround(q: vec3f, hG: f32) -> vec3f { return earthRelief(q).xyz * hG; }",
  );
  expect(out).toContain("fn earthRelief(q: vec3f) -> vec4f { if ((gdCuts() & 1u) != 0u) { gdHit = 1u; return vec4f(0.5, 0.5, 0.0, 0.0); }");
  expect(out).toContain("fn earthGroundCut(q: vec3f, hG: f32) -> vec3f { if ((gdCuts() & 134217728u) != 0u) { return vec3f(0.02); }");
  expect(out).toContain(
    "fn earthGround(q: vec3f, hG: f32) -> vec3f { let c = earthGroundCut(q, hG); return select(c, vec3f(0.02), gdHit != 0u); }",
  );
});
