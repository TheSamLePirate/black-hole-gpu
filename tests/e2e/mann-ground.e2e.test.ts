import { expect, test } from "bun:test";
import { withGpuPage } from "../../scripts/lib/headless-gpu";
import { planetFrame } from "../../src/landing";
import traceWGSL from "../../src/shaders/trace.wgsl" with { type: "text" };
import { wgslClosure } from "../../src/system/wgsl-library";
import { MANN_CREVASSE_DEPTH, mannBase, mannCrevasse, relief, SURF, type V3 } from "../../src/terrain";

// contract — Mann's ground as it is drawn and as it is touched (Sam, 1 Jan 2027): the tracer's own function (trace.wgsl reliefBase), run on
// the GPU at some thousands of places, against the processor's (terrain.ts relief) at the same ones: the heights, and every crevasse in
// its place to a metre. Witness: the same, the processor's crevasses drawn 20 m off, is refused.
// What it learns: passing, a wheel, a boot stand on the ice that is seen; failing, by how much the two part, and where.
// Duration: ~10 s.
// Done when: the heights and the crevasses agree, the witness refused.
const E2E = !!process.env.E2E;
const F = planetFrame("mann", 5000, 0.998, 1e8);
const mR = F.R * F.mPerM;
const unit = (v: V3): V3 => {
  const l = Math.hypot(...v);
  return [v[0] / l, v[1] / l, v[2] / l];
};

/** the tracer's relief of Mann at `at` (float32 unit directions), its height and its crevasse */
function program() {
  const none = (name: string, args: string, value: string) => [name, `fn ${name}(${args}) -> ${value} { return ${value}(); }`] as const;
  const c = wgslClosure(
    traceWGSL,
    ["reliefBase"],
    new Map([
      // (the other worlds' out of it: their maps, their seas)
      ["gargantuaNear", "fn gargantuaNear() -> bool { return true; }"],
      ["titanKernel", "fn titanKernel() -> bool { return false; }"],
      none("titanRelief", "q: vec3f, foot: f32, mR: f32", "f32"),
      none("craterRelief", "k: u32, q: vec3f, foot: f32, mR: f32", "f32"),
      none("edmundsRelief", "q: vec3f, foot: f32, mR: f32", "f32"),
      none("millerWave", "q: vec3f, foot: f32, mR: f32, tSec: f32", "vec3f"),
    ]),
  );
  return [
    ...c.structs.values(),
    ...c.declarations.values(),
    ...c.functions.values(),
    "fn cost(k: u32) {}",
    `@group(0) @binding(0) var<storage, read> places: array<vec4f>;
     @group(0) @binding(1) var<storage, read_write> out: array<vec2f>;
     @compute @workgroup_size(64) fn probe(@builtin(global_invocation_id) g: vec3u) {
       if (g.x >= arrayLength(&out)) { return; }
       MANN_REST = places[2u * g.x + 1u].xyz;
       let h = reliefBase(1u, places[2u * g.x].xyz, 0.05, ${mR.toFixed(1)}, 0.0);
       out[g.x] = vec2f(h, MANN_CREV);
     }`,
  ].join("\n");
}

test.skipIf(!E2E)(
  "Mann's ground: what is drawn is what is touched",
  async () => {
    // (the places: all over, and as many inside crevasses — exact, as the processor has them)
    const places: V3[] = [];
    let seed = 11;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0, cracked = 0; i < 3_000_000 && (places.length < 2000 || cracked < 2000); i++) {
      const z = 2 * rnd() - 1,
        l = 2 * Math.PI * rnd(),
        c = Math.sqrt(1 - z * z);
      const q = [c * Math.cos(l), c * Math.sin(l), z] as V3;
      const inside = mannCrevasse(q, 0.3, 0.05, mR) > 0.3;
      if (inside ? cracked < 2000 : places.length - cracked < 2000) places.push(q), (cracked += inside ? 1 : 0);
    }
    // (for the GPU, as the mesh's nodes: the direction in float32, and what that left out — body-raster.ts bodyHeights)
    const flat = new Float32Array(places.length * 8);
    for (const [i, q] of places.entries()) {
      flat.set(q, 8 * i);
      flat.set(
        q.map((x) => x - Math.fround(x)),
        8 * i + 4,
      );
    }
    const got = await withGpuPage((evaluate) =>
      evaluate<{ error?: string; out?: number[] }>(`(async () => {
        const device = await (await navigator.gpu.requestAdapter()).requestDevice();
        const module = device.createShaderModule({ code: ${JSON.stringify(program())} });
        const bad = (await module.getCompilationInfo()).messages.filter((m) => m.type === "error");
        if (bad.length) return { error: bad.map((m) => m.lineNum + ": " + m.message).join("; ").slice(0, 600) };
        const data = new Float32Array(${JSON.stringify([...flat])});
        const U = GPUBufferUsage, n = data.length / 8;
        const a = device.createBuffer({ size: data.byteLength, usage: U.STORAGE | U.COPY_DST });
        device.queue.writeBuffer(a, 0, data);
        const b = device.createBuffer({ size: 8 * n, usage: U.STORAGE | U.COPY_SRC });
        const r = device.createBuffer({ size: 8 * n, usage: U.MAP_READ | U.COPY_DST });
        const pipeline = await device.createComputePipelineAsync({ layout: "auto", compute: { module, entryPoint: "probe" } });
        const enc = device.createCommandEncoder(), pass = enc.beginComputePass();
        pass.setPipeline(pipeline);
        pass.setBindGroup(0, device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: a } }, { binding: 1, resource: { buffer: b } }] }));
        pass.dispatchWorkgroups(Math.ceil(n / 64));
        pass.end();
        enc.copyBufferToBuffer(b, 0, r, 0, 8 * n);
        device.queue.submit([enc.finish()]);
        await r.mapAsync(GPUMapMode.READ);
        return { out: [...new Float32Array(r.getMappedRange())] };
      })()`),
    );
    expect(got.error).toBeUndefined();
    const out = got.out!;
    // Each place: the GPU's figure among the processor's within so much of it on the ground [m], to `slack` of height. The place is the
    // same for both, to the millimetre: what is left is the GPU's own rounding, a few centimetres at most.
    // (`of`: the GPU's height whole, or the depth of its crevasses alone)
    const faults = (height: (q: V3) => number, within: number, slack: number, of = (i: number) => out[2 * i]!) => {
      let bad = 0,
        worst = 0;
      for (const [i, q] of places.entries()) {
        const [x] = [Math.abs(q[2]) > 0.9 ? ([1, 0, 0] as V3) : ([0, 0, 1] as V3)];
        const a = unit([q[1] * x[2] - q[2] * x[1], q[2] * x[0] - q[0] * x[2], q[0] * x[1] - q[1] * x[0]]);
        const b: V3 = [q[1] * a[2] - q[2] * a[1], q[2] * a[0] - q[0] * a[2], q[0] * a[1] - q[1] * a[0]];
        let lo = Infinity,
          hi = -Infinity;
        for (let k = 0; k <= 16; k++) {
          const [u, v] = k ? [Math.cos(k * 0.785), Math.sin(k * 0.785)].map((t) => (t * within * (k > 8 ? 0.5 : 1)) / mR) : [0, 0];
          const h = height(unit([q[0] + a[0] * u! + b[0] * v!, q[1] + a[1] * u! + b[1] * v!, q[2] + a[2] * u! + b[2] * v!]));
          lo = Math.min(lo, h);
          hi = Math.max(hi, h);
        }
        const off = Math.max(lo - of(i), of(i) - hi, 0);
        worst = Math.max(worst, off);
        if (off > slack) bad++;
      }
      return { bad, worst };
    };
    const depth = (q: V3) => MANN_CREVASSE_DEPTH * mannCrevasse(q, mannBase(q, mR), 0.05, mR);
    const crack = (i: number) => MANN_CREVASSE_DEPTH * out[2 * i + 1]!;
    for (const w of [0, 0.02, 0.05, 0.1, 0.2, 0.5]) {
      const [c, f] = [faults(depth, w, 0.2, crack), faults((q) => relief(SURF.ice, q, mR), w, 0.2)];
      console.log(
        `  within ${w} m: the crevasses ${c.bad} apart by over 0.2 m, the worst ${c.worst.toFixed(2)} m; the whole ground ${f.bad}, the worst ${f.worst.toFixed(2)} m`,
      );
    }
    const same = faults(depth, 0.1, 0.2, crack);
    const cracked = places.filter((_, i) => out[2 * i + 1]! > 0.3).length;
    console.log(
      `  ${places.length} places, ${cracked} in a crevasse on the GPU; apart: ${same.bad}, the worst by ${same.worst.toFixed(2)} m`,
    );
    expect(cracked).toBeGreaterThan(300);
    // (not one: where a wheel may stand)
    expect(same.bad).toBe(0);
    // (the witness: the processor's ground read half a metre beside — about the rounding the mesh had before)
    const beside = faults((q) => depth(unit([q[0] + 0.5 / mR, q[1], q[2]])), 0.1, 0.2, crack);
    console.log(`  read half a metre beside: ${beside.bad} apart, the worst by ${beside.worst.toFixed(1)} m`);
    expect(beside.bad).toBeGreaterThan(50);
  },
  120_000,
);
