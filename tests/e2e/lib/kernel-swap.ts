// Two kernels of the ground in one page, exchanged while it runs: the game's own, the same without the land behind a shore's triangle
// (trace.wgsl shoreBehind), and the game's own compiled once more (the A/A). Separate runs of one code part by more than a millisecond; here
// nothing changes between two figures but the kernel.

/** The kernel's text without the rule: its call and what hangs on it taken out. Throws when the rule is not in it. Page code too: no import. */
export function withoutShoreBehind(code: string): string {
  const main = code.indexOf("fn shadeLite("),
    at = main < 0 ? -1 : code.slice(main).search(/if\s*\(\s*wat\.x\s*>\s*0\.0\s*&&\s*wat\.y\s*<=\s*0\.0\s*&&\s*hG\s*-/);
  if (at < 0) throw new Error("kernel-swap: the rule is not in this kernel");
  const from = main + at;
  let depth = 0,
    i = code.indexOf("{", from);
  for (; i < code.length; i++) {
    if (code[i] === "{") depth++;
    else if (code[i] === "}" && --depth === 0) break;
  }
  return code.slice(0, from) + code.slice(i + 1);
}

/** The witness's kernel: the rule's walk done four times by every pixel of the ground, all its steps, its answer kept for nothing (never under
 *  zero) — a cost to be seen on any view (once, it was lost in a shared Mac's noise). A kernel without the walk (the near sea's own) is given back as it is. Page code too: no import. */
export function withShoreBehindEverywhere(code: string): string {
  const main = code.indexOf("fn shadeLite("),
    at = main < 0 ? -1 : code.slice(main).search(/if\s*\(\s*wat\.x\s*>\s*0\.0\s*&&\s*wat\.y\s*<=\s*0\.0\s*&&\s*hG\s*-/);
  if (at < 0) throw new Error("kernel-swap: the rule is not in this kernel");
  const call = code.slice(main + at).match(/shoreBehind\((\w+),\s*(\w+),\s*hG,\s*(\w+),\s*([^;]+)\);/);
  if (!call) return code;
  const walk = `shoreBehind(${call[1]}, ${call[2]}, 1e6, ${call[3]} * (1.0 + 0.1 * f32(iWit)), ${call[4]}).x`;
  return `${code.slice(0, main + at)}var sWit = 0.0; for (var iWit = 0u; iWit < 4u; iWit++) { sWit += ${walk}; } if (sWit < -1.0) { return; }\n${code.slice(main + at)}`;
}

/** Page code, before all: `__rest(true)`, no image asked of the page any more, the GPU truly idle (a held image is still drawn, over and over:
 *  1 Jan 2027, a « pause » of 150 s at 100 % of the GPU); `__rest(false)`, the images that waited come. */
export const REST = `(() => { const real = globalThis.requestAnimationFrame?.bind(globalThis); if (!real) return; let on = false, kept = [];
  const give = (f) => real((t) => (on ? kept.push(f) : f(t)));
  globalThis.requestAnimationFrame = give; globalThis.__rest = (b) => { on = b; if (!b) { const k = kept; kept = []; k.forEach(give); } return 1; }; })()`;

/** page code, before all: the pipelines remembered with their text; `__swap(way)`: "new", "old", "same" or "more" in every pass from now on */
export const SWAP = `(() => { const D = globalThis.GPUDevice?.prototype, E = globalThis.GPUComputePassEncoder?.prototype; if (!D) return; const without = ${withoutShoreBehind.toString()}, more = ${withShoreBehindEverywhere.toString()};
  const text = new WeakMap(), desc = new WeakMap(), other = new WeakMap(), used = new Set(); let way = "new", listening = false;
  const module = D.createShaderModule; D.createShaderModule = function (d) { const m = module.call(this, d); text.set(m, d.code); return m; };
  const make = D.createComputePipelineAsync; D.createComputePipelineAsync = async function (d) { const p = await make.call(this, d); if (/^trace shadeLite(Bare|Under)? /.test(d.label ?? "")) desc.set(p, { d, dev: this }); return p; };
  const set = E.setPipeline; E.setPipeline = function (p) { if (listening && desc.has(p)) used.add(p); const o = way === "new" ? null : other.get(p); return set.call(this, o ? o[way] : p); };
  // (the kernels a second of images used, each compiled three times more; their names)
  globalThis.__swapReady = async () => { used.clear(); listening = true; for (const t = performance.now(); performance.now() - t < 1000; ) { __bh.touch(); await new Promise((r) => requestAnimationFrame(r)); } listening = false; const names = [];
    for (const p of used) { const { d, dev } = desc.get(p), code = text.get(d.compute.module), one = async (c) => make.call(dev, { ...d, label: d.label + " swap", compute: { ...d.compute, module: module.call(dev, { code: c }) } });
      if (!other.has(p)) other.set(p, { old: await one(without(code)), same: await one(code + "\\n// the same, compiled again"), more: await one(more(code)) }); names.push(d.label.split(" ")[1] + " " + code.length + " → " + without(code).length); } return names; };
  globalThis.__swap = (w) => ((way = w), 1); })()`;
