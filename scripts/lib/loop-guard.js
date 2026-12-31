// Page code, run before the game's (scripts/orbit-cdp.ts --guard): which loop of a shader never ends, or which pass holds the card.
//   the guard   a counter in every loop of every module: past LIMIT turns in one thread the loop is left, and the tracer's « main » writes
//               its number into the image's buffer (accum), read back by __loops.read() — the loop said by its line and its words
//   the stub    __STUB__, functions of these names give back nothing at once (zero): the card kept, one of them held it
//   no barrier  __NO_BARRIER__: the threads of the tracer's main no longer wait for each other
//   (all three in the modules whose label holds ONLY alone: a guard in every one took the L4 more than 2 min to compile)
//   the cut     __loops.cut = /words/ : the compute passes whose pipeline's name matches are not dispatched
// Its own faults are told: __loops.failed (a module left as it was). Needs nothing of the game but renderer.live.accum.
(() => {
  const LIMIT = __LIMIT__;
  const MARK = -777;
  const ONLY = __ONLY__;
  const SWITCHES = __SWITCHES__;
  const SHOW_CUTS = __SHOW_CUTS__;
  let CUT = __CUT__;

  const GUARD_IN = __GUARD_IN__;
  const FIX = __FIX__;
  const WITNESS = __WITNESS__;
  const STUB = __STUB__;
  const NUMBERS = __NUMBERS__;
  const NO_BARRIER = __NO_BARRIER__;
  const L = (window.__loops = { on: __GUARD__, cut: null, loops: [null], modules: 0, left: [], failed: [], names: new Map(), seen: new Map() });
  /** the code with its comments blanked, its places kept */
  const bare = (s) => s.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " "));
  const close = (s, i, a, b) => {
    for (let n = 0; i < s.length; i++) {
      if (s[i] === a) n++;
      else if (s[i] === b && --n === 0) return i;
    }
    return -1;
  };
  /** what a type gives back for nothing, where zero would erase what goes with it: an air that lets all the light through — its zero is
   *  opaque, the ground multiplied by it for the compiler to drop: two things taken out in one try */
  const NOTHING = { EarthAir: "EarthAir(vec3f(1.0), vec3f(0.0), vec3f(0.0), vec3f(1.0), vec3f(0.0))" };
  /** (a share of light: none taken away, or the ground goes black and the try proves nothing — 30 Dec 2026, step 09) */
  const LIT = ["earthTerrainShadow", "earthHorizonLight", "sceneryShadow", "shipShadow", "sunSeen"];
  /** the pieces of the Earth's ground behind a switch read at run time (scripts/lib/orbit-search.ts PIECES, in its order): the bit, the
   *  functions, what each gives back once cut — a ground still lit and drawn, or nothing would be learnt. The word is P.jet2.w (the jet's
   *  vector's unused place): the bits this kernel reads there itself (15, 20, 31), those the game sets (22, 26, 29) and the exponent's top
   *  (30) left alone; bit 28 always on, for the word to be a plain number, never one so small that a card takes it for zero */
  L.PIECES = [
    ["relief-map", 0, { earthRelief: "vec4f(0.5, 0.5, 0.0, 0.0)" }],
    ["imagery", 1, { earthImageryAniso: "TileImage(vec4f(0.0), 0.0, 0.0)" }],
    ["surface-image", 2, { surfaceImage: "SurfaceImage(vec3f(0.0), 0.0, 0u)" }],
    ["normal", 3, { earthNormalAt: "q" }],
    ["slope-fine", 4, { earthSlopeFine: "vec3f(0.0)" }],
    ["cover", 5, { earthCover: "vec3f(1.0)" }],
    ["snow", 6, { seasonSnow: "0.0" }],
    ["material", 7, { surfaceMaterial: "vec3f(1.0)" }],
    ["cloud-shadow", 8, { earthCloud: "vec2f(0.0, 1.0)" }],
    ["eclipse", 9, { sunSeen: "1.0" }],
    ["sun-through-air", 10, { sunThrough: "vec3f(0.8)" }],
    ["ship-shadow", 11, { shipShadow: "1.0" }],
    ["terrain-shadow", 12, { earthTerrainShadow: "1.0" }],
    ["fine-noise", 13, { tfbmF: "0.0" }],
    ["sky", 14, { skySeen: "1.0", skyFlat: "E * 0.05" }],
    ["sky-on-face", 16, { skyOnFace: "sky" }],
    ["moonlight", 17, { earthMoonlight: "vec3f(0.0)" }],
    ["sea", 18, { seaShade: "under", seaDepthAt: "vec2f(1e4, 0.0)" }],
    ["city", 19, { cityTint: "vec3f(1.0)" }],
    ["tile-heights", 21, { earthH: "vec2f(0.0, 1000.0)" }],
    ["relief-detail", 23, { earthDetail: "0.0" }],
    ["warp", 24, { earthWarp: "vec3f(0.0)" }],
    ["geoid", 25, { geoidN: "0.0" }],
    ["whole-ground", 27, { earthGround: "vec3f(0.02)" }],
  ];
  L.switched = (code) => {
    for (const [, bit, fns] of L.PIECES)
      for (const [name, back] of Object.entries(fns)) {
        const s = bare(code);
        const m = new RegExp(`\\bfn\\s+${name}\\s*\\(`).exec(s);
        if (!m) {
          L.failed.push(`switches: no function ${name}`);
          continue;
        }
        const open = s.indexOf("{", close(s, m.index + m[0].length - 1, "(", ")"));
        // (SHOW_CUTS, the switches' own witness — orbit-switches.ts —: a cut met on the way to a ground's colour turns that ground grey)
        const mark = SHOW_CUTS && name !== "earthGround" ? "gdHit = 1u; " : "";
        code = `${code.slice(0, open + 1)} if ((gdCuts() & ${2 ** bit}u) != 0u) { ${mark}return ${back}; } ${code.slice(open + 1)}`;
      }
    if (SHOW_CUTS) {
      const m = /\bfn\s+earthGround\s*\(/.exec(bare(code));
      const end = close(bare(code), m.index + m[0].length - 1, "(", ")");
      const params = code.slice(m.index + m[0].length, end);
      const names = [...bare(params).matchAll(/(\w+)\s*:/g)].map((x) => x[1]);
      code = `${code.slice(0, m.index)}fn earthGroundCut(${code.slice(m.index + m[0].length)}
var<private> gdHit: u32 = 0u;
fn earthGround(${params}) -> vec3f { let c = earthGroundCut(${names.join(", ")}); return select(c, vec3f(0.02), gdHit != 0u); }`;
    }
    return `${code}\nfn gdCuts() -> u32 { return bitcast<u32>(P.jet2.w); }\n`;
  };
  /** the word of a set of pieces */
  L.word = (names) => names.reduce((w, n) => (w | (1 << (L.PIECES.find((p) => p[0] === n)?.[1] ?? 28))) >>> 0, 2 ** 28);
  L.setCut = (names) => ((CUT = names), L.word(names));
  /** functions that give back nothing; a name not found is told */
  L.stubbed = (code) => {
    for (const name of STUB) {
      const s = bare(code);
      const m = new RegExp(`\\bfn\\s+${name}\\s*\\(`).exec(s);
      if (!m) {
        L.failed.push(`stub: no function ${name}`);
        continue;
      }
      const end = close(s, m.index + m[0].length - 1, "(", ")");
      const open = s.indexOf("{", end);
      const type = s.slice(end + 1, open).replace("->", "").trim();
      code = `${code.slice(0, open + 1)} return${type ? ` ${LIT.includes(name) ? `${type}(1.0)` : (NOTHING[type] ?? `${type}()`)}` : ""}; ${code.slice(open + 1)}`;
    }
    // (the group's count of the threads at work read without them waiting is 0 for most: they would trace nothing — a black picture, a
    // card kept for a wrong reason —: each at work on its own)
    return NO_BARRIER ? code.replace(/workgroupBarrier\(\);/g, "").replace(/atomicLoad\(&wgActive\)\s*>\s*0u/g, "true") : code;
  };
  /** the numbers these functions are given, looked at in their bits (a compiler may take a test on a NaN as it likes, not one on whole
   *  numbers): the first that is not a number, or is infinite, tells its function and its name as a loop does its line */
  L.numbers = (code, label) => {
    const add = [];
    const s = bare(code);
    for (const name of NUMBERS) {
      const m = new RegExp(`\\bfn\\s+${name}\\s*\\(`).exec(s);
      if (!m) {
        L.failed.push(`numbers: no function ${name}`);
        continue;
      }
      const end = close(s, m.index + m[0].length - 1, "(", ")");
      let checks = "";
      for (const [, p, type] of s.slice(m.index + m[0].length, end).matchAll(/(\w+)\s*:\s*(f32|vec[234]f)\b/g)) {
        L.loops.push({ module: label, fn: name, line: code.slice(0, m.index).split("\n").length, words: `number ${p}` });
        const k = L.loops.length - 1;
        for (const c of type === "f32" ? [""] : [".x", ".y", ".z", ".w"].slice(0, Number(type[3]))) checks += ` gdNum(${k}u, ${p}${c});`;
      }
      add.push([s.indexOf("{", end) + 1, checks]);
    }
    add.sort((a, b) => b[0] - a[0]);
    for (const [at, checks] of add) code = code.slice(0, at) + checks + code.slice(at);
    return `${code}\nfn gdNum(k: u32, x: f32) { let b = bitcast<u32>(x) & 0x7fffffffu; if (b >= 0x7f800000u && (gdWho == 0u || (b > 0x7f800000u && gdKind != 1u))) { gdWho = k; gdKind = select(2u, 1u, b > 0x7f800000u); } }\n`;
  };
  /** the remedy tried on the site as it is: the octaves' loops stopped by a whole number (the same words as trace.wgsl's since 30 Dec
   *  2026, tests/loop-guard.test.ts); in every shader that has them, told in L.fixed */
  L.fixed = [];
  /** the shaders given by the site with the loops as they were: which game this page holds, whatever is done to it here */
  L.fractional = [];
  L.fix = (code, label) => {
    if (!/f32\(i\) < oct; i\+\+/.test(code)) return code;
    let n = 0;
    code = code.replace(/for \(var i = ([^;]+); f32\(i\) < oct; i\+\+\)/g, (_, from) => (n++, `let turns = octaveTurns(oct);\n  for (var i = ${from}; i < turns; i++)`));
    code = code.replace(/return max\((i32\(floor\(log2\(lam0 \/ \(3\.0 \* res\)\) \/ 1\.0215\)\) \+ 1), 0\);/, "return clamp($1, 0, OCTAVES_MAX);");
    L.fixed.push(`${label}: ${n}`);
    return `${code}\nconst OCTAVES_MAX = 16;\nfn octaveTurns(oct: f32) -> i32 { return clamp(i32(ceil(oct)), 0, OCTAVES_MAX); }\n`;
  };
  L.instrument = (given, label) => {
    const odd = NUMBERS.length > 0 && /fn main\(/.test(given);
    // (its witness: a root of less than nothing in one thread, a division by nothing in another, given to a function of its own)
    if (odd && WITNESS) {
      given += "\nfn gdOddRoot(odd: f32) { }\nfn gdOddShare(odd: f32) { }\nfn gdWitness(p: vec2u) { if (all(p == vec2u(40u))) { gdOddRoot(sqrt(-f32(p.x))); } if (all(p == vec2u(48u))) { gdOddShare(1.0 / f32(p.x - 48u)); } }\n";
      if (!NUMBERS.includes("gdOddRoot")) NUMBERS.push("gdOddRoot", "gdOddShare");
    }
    if (odd) given = L.numbers(given, label);
    // (the witness: in one thread of the tracer's main, a loop without an end — the guard must leave it and tell it; in a function of its
    // own, main's having a barrier)
    const witness = WITNESS && /fn main\(/.test(given);
    const code = witness && !odd ? `${given}\nfn gdWitness(p: vec2u) { if (all(p == vec2u(40u))) { var gdQ = 0u; while (gdQ < 1u) { } } }\n` : given;
    const s = bare(code);
    const at = [];
    // (a function that needs all its threads at the same place — a barrier, a texture read by the neighbours' steps — refuses a loop left by
    // one of them: left as it is, counted in L.left)
    const kept = [];
    for (const m of s.matchAll(/\bfn\s+\w+\s*\(/g)) {
      const from = s.indexOf("{", close(s, m.index + m[0].length - 1, "(", ")"));
      const to = close(s, from, "{", "}");
      if (/\b(workgroupBarrier|storageBarrier|workgroupUniformLoad|textureSample|textureSampleBias|textureSampleCompare|dpdx|dpdy|fwidth)\s*\(/.test(s.slice(from, to)))
        kept.push([from, to]);
    }
    for (const m of s.matchAll(/\b(for|while|loop)\b/g)) {
      let i = m.index + m[0].length;
      if (m[1] === "for") i = close(s, s.indexOf("(", i), "(", ")") + 1;
      const open = s.indexOf("{", i);
      if (open < 0) continue;
      // (a counter in these functions' loops only, `not:` every other's — scripts/lib/orbit-search.ts LOOPS)
      const own = [...s.slice(0, m.index).matchAll(/\bfn\s+(\w+)/g)].at(-1)?.[1];
      if (GUARD_IN && !(GUARD_IN.in.includes(own) || (GUARD_IN.rest && !GUARD_IN.known.includes(own)))) continue;
      if (kept.some(([a, b]) => open > a && open < b)) {
        L.left.push(`${label}:${code.slice(0, m.index).split("\n").length}`);
        continue;
      }
      at.push(open + 1);
      const fn = [...s.slice(0, m.index).matchAll(/\bfn\s+(\w+)/g)].at(-1)?.[1];
      L.loops.push({ module: label, fn, line: code.slice(0, m.index).split("\n").length, words: code.slice(m.index, m.index + 110).replace(/\s+/g, " ") });
    }
    if (!at.length) return given;
    const first = L.loops.length - at.length;
    let out = "";
    let from = 0;
    at.forEach((p, k) => {
      out += `${code.slice(from, p)} if (gdN > ${LIMIT}u) { if (gdWho == 0u) { gdWho = ${first + k}u; } break; } gdN += 1u; `;
      from = p;
    });
    out += code.slice(from);
    // (the tracer's main and its light probe, env, told apart: their own bodies kept, called by an entry that writes the loop's number
    // after them, into the buffer each writes)
    for (const [entry, into] of [
      ["main", "accum"],
      ["env", "envBuf"],
    ]) {
      const e = new RegExp(`@compute\\s+@workgroup_size\\(([^)]*)\\)\\s*fn ${entry}\\(([\\s\\S]*?)\\)\\s*\\{`).exec(out);
      if (!e || !new RegExp(`var<storage,\\s*read_write>\\s+${into}\\b`).test(bare(out))) continue;
      const names = [...bare(e[2]).matchAll(/(\w+)\s*:\s*[\w<>]+\s*(?:,|$)/g)].map((m) => m[1]);
      const plain = e[2].replace(/@builtin\(\w+\)/g, "");
      const w = witness && entry === "main" ? "gdWitness(gid.xy); " : "";
      out = `${out.slice(0, e.index)}fn gd_${entry}(${plain}) {${out.slice(e.index + e[0].length)}
@compute @workgroup_size(${e[1]}) fn ${entry}(${e[2]}) { ${w}gd_${entry}(${names.join(", ")}); if (gdWho != 0u) { ${into}[gdWho] = vec4f(f32(gdWho), f32(select(gdN, gdKind, gdKind > 0u)), 0.0, ${MARK}.0); } }`;
    }
    const v = "\nvar<private> gdN: u32 = 0u;\nvar<private> gdWho: u32 = 0u;\nvar<private> gdKind: u32 = 0u;\n";
    return out + v;
  };
  const D = GPUDevice.prototype;
  const make = D.createShaderModule;
  D.createShaderModule = function (d) {
    if (/f32\(i\) < oct; i\+\+/.test(d.code)) L.fractional.push(d.label ?? "");
    if (FIX) d = { ...d, code: L.fix(d.code, d.label ?? "") };
    if (!(d.label ?? "").includes(ONLY)) return make.call(this, d);
    let code = d.code;
    try {
      if (SWITCHES) code = L.switched(code);
      if (STUB.length || NO_BARRIER) code = L.stubbed(code);
      if (L.on) code = L.instrument(code, d.label ?? "");
      L.modules++;
    } catch (e) {
      L.failed.push(`${d.label}: ${e}`);
    }
    const m = make.call(this, { ...d, code });
    if (code !== d.code)
      m.getCompilationInfo?.().then((i) => {
        const bad = i.messages.filter((x) => x.type === "error");
        if (bad.length) L.failed.push(`${d.label}: ${bad[0].message.slice(0, 200)} (line ${bad[0].lineNum})`);
      });
    return m;
  };
  // the pipelines' names: their label, else their module's and their entry's
  const named = (p, d) => (L.names.set(p, d.label || `${d.compute?.module?.label ?? ""} ${d.compute?.entryPoint ?? ""}`.trim()), p);
  const sync = D.createComputePipeline;
  const later = D.createComputePipelineAsync;
  D.createComputePipeline = function (d) {
    return named(sync.call(this, d), d);
  };
  D.createComputePipelineAsync = function (d) {
    return later.call(this, d).then((p) => named(p, d));
  };
  /** what the card is given beside the same image again and again: a kernel's first run or another size of it, a texture or a buffer
   *  written — [ms, images drawn, words], drained by the script (scripts/orbit-cdp.ts, events.jsonl) */
  L.log = [];
  const told = (words) => L.log.length < 20000 && L.log.push([Math.round(performance.now()), window.__bh?.renderer?.frameTelemetry?.completedFrames ?? -1, words]);
  const Q = globalThis.GPUQueue?.prototype;
  if (Q) {
    // (the switches put in the game's own parameters as they leave, from the first image on: their buffer known by its size)
    const write = Q.writeBuffer;
    L.masked = 0;
    Q.writeBuffer = function (b, at, data, ...rest) {
      if (SWITCHES && at === 0 && data.byteLength === 788 * 4 && !rest.length) {
        const words = new Uint32Array(data.buffer ?? data, data.byteOffset ?? 0, 788);
        // (over the game's own bits alone: the same array again, the last set's left in it)
        words[16 * 4 + 3] = ((words[16 * 4 + 3] & 0x64400000) | L.word(CUT)) >>> 0;
        L.masked++;
      }
      return write.call(this, b, at, data, ...rest);
    };
    const tex = (t) => `${t?.label || "?"} ${t?.width}x${t?.height}`;
    for (const [k, to] of [["writeTexture", (a) => `texture ${tex(a[0].texture)} level ${a[0].mipLevel ?? 0} at ${JSON.stringify(a[0].origin ?? 0)} ${JSON.stringify(a[3])}`], ["copyExternalImageToTexture", (a) => `image ${tex(a[1].texture)} at ${JSON.stringify(a[1].origin ?? 0)}`]]) {
      const real = Q[k];
      Q[k] = function (...a) {
        told(to(a));
        return real.apply(this, a);
      };
    }
    const E = GPUCommandEncoder.prototype;
    for (const k of ["copyBufferToTexture", "copyTextureToTexture"]) {
      const real = E[k];
      E[k] = function (...a) {
        const d = a[1].texture;
        // (the frame's own copies, each image, are not news)
        if (!L.usual?.has(d.label)) told(`${k} ${tex(d)} at ${JSON.stringify(a[1].origin ?? 0)}`);
        return real.apply(this, a);
      };
    }
  }
  const sizes = new Map();
  const C = GPUComputePassEncoder.prototype;
  const now = new WeakMap();
  const set = C.setPipeline;
  C.setPipeline = function (p) {
    now.set(this, L.names.get(p) ?? "?");
    return set.call(this, p);
  };
  for (const k of ["dispatchWorkgroups", "dispatchWorkgroupsIndirect"]) {
    const real = C[k];
    C[k] = function (...a) {
      const n = now.get(this) ?? "?";
      const cut = L.cut && L.cut.test(n);
      const x = L.seen.get(n) ?? { run: 0, cut: 0 };
      L.seen.set(n, x);
      x[cut ? "cut" : "run"]++;
      const size = k === "dispatchWorkgroups" ? a.join("x") : "indirect";
      if (sizes.get(n) !== size) {
        sizes.set(n, size);
        told(`kernel ${n} ${size}`);
      }
      if (!cut) real.apply(this, a);
    };
  }
  /** the loops left at the limit since the last reading: their numbers in the image's buffer, one reading at a time */
  let busy = false;
  const found = new Map();
  L.read = async () => {
    const r = window.__bh?.renderer;
    if (busy) return [...found.values()];
    busy = true;
    try {
     for (const b of [r?.live?.accum, r?.ship?.envBuf]) {
      if (!b) continue;
      const n = Math.min(b.size, 16 * Math.max(L.loops.length, 16));
      const to = r.device.createBuffer({ size: n, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
      const e = r.device.createCommandEncoder();
      e.copyBufferToBuffer(b, 0, to, 0, n);
      r.device.queue.submit([e.finish()]);
      await to.mapAsync(GPUMapMode.READ);
      const f = new Float32Array(to.getMappedRange());
      for (let i = 1; i < n / 16; i++)
        if (f[4 * i + 3] === MARK && f[4 * i] === i && !found.has(i)) found.set(i, { id: i, turns: f[4 * i + 1], ...L.loops[i] });
      to.unmap();
      to.destroy();
     }
    } finally {
      busy = false;
    }
    return [...found.values()];
  };
})();
