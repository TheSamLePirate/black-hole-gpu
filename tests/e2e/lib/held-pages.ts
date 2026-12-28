// Two builds' pages open at once, one drawing at a time, a constant load before each frame (probes water-cost, sun-cost)
// (the page's frames held or let go, touched while they go; the load before the frame's first submission)
export const HOLD = `(() => { const raf = window.requestAnimationFrame.bind(window); let kept = []; const w = (window.__wc = { held: false, load: null, fresh: false });
  window.requestAnimationFrame = (f) => (w.held ? (kept.push(f), 0) : raf(f));
  w.go = () => { w.held = false; const k = kept; kept = []; for (const f of k) raf(f); }; })()`;
export const LOAD = (loops: number) => `(async () => { const d = __bh.renderer.device, q = d.queue, w = window.__wc;
  const m = d.createShaderModule({ code: \`@group(0) @binding(0) var<storage, read_write> o: array<f32>;
    @compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) { var x = f32(g.x) * 1e-6 + 0.5;
      for (var i = 0u; i < ${loops}u; i++) { x = fract(sin(x * 12.9898) * 43758.5453) + 0.1; } o[g.x] = x; }\` });
  const p = d.createComputePipeline({ layout: "auto", compute: { module: m, entryPoint: "main" } });
  const b = d.createBuffer({ size: 4 * 65536, usage: 128 }), g = d.createBindGroup({ layout: p.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: b } }] });
  const own = q.submit.bind(q);
  w.load = () => { const e = d.createCommandEncoder(), c = e.beginComputePass(); c.setPipeline(p); c.setBindGroup(0, g); c.dispatchWorkgroups(1024); c.end(); own([e.finish()]); };
  // (its time with the GPU busy: forty in a row, the clock up — one alone reads the GPU's waking)
  const run = async (n) => { const a = performance.now(); for (let i = 0; i < n; i++) w.load(); await q.onSubmittedWorkDone(); return (performance.now() - a) / n; };
  await run(40); const alone = await run(40);
  q.submit = (l) => { if (w.fresh) { w.fresh = false; w.load(); } return own(l); };
  const tick = () => { w.fresh = true; __bh.touch(); requestAnimationFrame(tick); }; requestAnimationFrame(tick);
  return +alone.toFixed(2); })()`;
