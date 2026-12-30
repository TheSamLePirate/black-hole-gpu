// The comparisons near-cost.js can make at a view (NEAR_AB=aa,dose1,scale75 …): each a state and the one it is held against.
(() => {
  const N = __bh.renderer.nearSea,
    d = __bh.renderer.device;
  // a cost known beforehand: so many turns of a loop on the GPU, in a pass of the frame's own that the profiler times as the others
  const module = d.createShaderModule({
    code: `@group(0) @binding(0) var<storage, read_write> o: array<f32>; override turns = 100u;
      @compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) { var x = f32(g.x) * 0.001 + f32(g.y);
        for (var i = 0u; i < turns; i++) { x = fract(sin(x) * 43.7 + x * 1.37); } o[(g.x + g.y * 512u) % 4096u] = x; }`,
  });
  const out = d.createBuffer({ size: 16384, usage: GPUBufferUsage.STORAGE });
  let turns = 0;
  const made = {};
  const encode = N.encode.bind(N);
  N.encode = (enc, split, t, v, pass, timed) => {
    encode(enc, split, t, v, pass, timed);
    if (!turns) return;
    const p = (made[turns] ??= d.createComputePipeline({ layout: "auto", compute: { module, entryPoint: "main", constants: { turns } } }));
    const c = enc.beginComputePass(pass("witness"));
    c.setPipeline(p);
    c.setBindGroup(0, d.createBindGroup({ layout: p.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: out } }] }));
    c.dispatchWorkgroups(64, 64);
    c.end();
  };
  const dose = (n) => ({ a: () => (turns = n), b: () => (turns = 0), end: () => (turns = 0) });
  const scale = (s) => ({ a: () => (N.scale = s), b: () => (N.scale = 1), end: () => (N.scale = null) });
  const ONOFF = { a: () => (N.on = true), b: () => (N.on = false) };
  // (vendor/overclock water.js WATER_QUALITY.medium)
  const MEDIUM = { cells: 384, cell: 0.1667, still: [0.6667, 2.667, 10.667], quad: 0.1667, rings: 8, foam: 1024, most: 3, ripples: 384, spray: 16384, clumps: 6000 };
  const SMALL = { ...MEDIUM, cells: 256, still: [1, 4, 16] };
  /** the water made anew with other sizes, and drawn whole */
  const again = async (quality) => {
    const R = __bh.renderer,
      was = N.sea,
      t = performance.now();
    R.nearSeaQuality = quality;
    while (performance.now() - t < 60000 && !(N.sea !== was && N.state === "drawn" && N.share >= 1)) {
      __bh.touch();
      await new Promise((q) => requestAnimationFrame(q));
    }
    if (N.sea === was) throw new Error("the water was not made anew");
  };
  globalThis.__nears = {
    sea: ONOFF,
    // (the same with the moving water's square 43 m wide instead of 64, its cells as fine; the squares about it as wide as they were — 256 m, then
    // 1 and 4 km —, their cells half as wide again: with their cells kept the sea ended at 1.3 km, before the game's took over at 1.5)
    small: { ...ONOFF, before: () => again(SMALL) },
    smaller: { ...ONOFF, before: () => again({ ...SMALL, ripples: 256, foam: 512, clumps: 3000 }) },
    // (the lots together: the small square, the image at a share of the game's)
    all75: { a: () => ((N.scale = 0.75), (N.on = true)), b: () => (N.on = false), before: () => again(SMALL) },
    all60: { a: () => ((N.scale = 0.6), (N.on = true)), b: () => (N.on = false), before: () => again(SMALL) },
    // (the player's three resolutions, each against the sea off)
    res100: { a: () => ((N.scale = 1), (N.on = true)), b: () => (N.on = false), end: () => (N.scale = null) },
    res75: { a: () => ((N.scale = 0.75), (N.on = true)), b: () => (N.on = false), end: () => (N.scale = null) },
    res60: { a: () => ((N.scale = 0.6), (N.on = true)), b: () => (N.on = false), end: () => (N.scale = null) },
    aa: { a: () => (N.on = true), b: () => (N.on = true) },
    dose1: dose(3000),
    dose2: dose(6000),
    scale75: scale(0.75),
    scale60: scale(0.6),
  };
  return 1;
})()
