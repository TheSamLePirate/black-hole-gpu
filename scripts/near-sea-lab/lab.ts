// The bench's page: see server.ts. What it draws itself is what the game would hand over — nothing here is shipped.
import type { NearCamera, NearFrame, NearSeaQuality, Vec3 } from "../../src/sea/near/frame";
import type { createNearSea as Create } from "../../src/sea/near/host";

const q = new URLSearchParams(location.search);
const num = (k: string, d: number) => (q.has(k) ? Number(q.get(k)) : d);
const status = document.getElementById("s")!;
const canvas = document.querySelector("canvas")!;

// ---- the beach of ~/Documents/DEV/overclock-plage
const hash = (i: number, j: number) => {
  let h = Math.imul(i, 374761393) + Math.imul(j, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const noise = (x: number, z: number) => {
  const i = Math.floor(x),
    j = Math.floor(z),
    u = x - i,
    v = z - j;
  const a = u * u * (3 - 2 * u),
    b = v * v * (3 - 2 * v);
  return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b;
};
const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const bump = (v: number, w: number) => Math.exp(-(v * v) / (w * w));
const shoreAt = (x: number) => 26 * Math.sin(x / 210 + 0.6) + 9 * Math.sin(x / 71) + 1.1 * Math.sin(x / 13.5);
export function height(x: number, z: number) {
  const s = z - shoreAt(x);
  if (s < 0) {
    const d = -s;
    let depth = Math.min(0.075 * d, 0.15 * d ** (2 / 3) + 0.02);
    depth += 0.55 * bump(d - 48, 16) - 1.05 * (0.75 + 0.5 * noise(x / 70 + 9, 3.5)) * bump(d - 88, 20);
    return -depth;
  }
  const crest = 52 + 16 * noise(x / 60, 1.7);
  return 2.1 * (1 - Math.exp((-0.075 * s) / 2.1)) + 0.012 * s + smooth(crest - 22, crest + 14, s) * (3 + 5.5 * noise(x / 34, z / 34));
}
const ground = {
  height,
  async read(
    { origin, cell, width, height: h }: { origin: [number, number]; cell: number; width: number; height: number },
    work?: { turn(): Promise<void> },
  ) {
    const out = new Float32Array(width * h);
    for (let j = 0, c = 0; j < h; j++) {
      for (let i = 0; i < width; i++, c++) out[c] = height(origin[0] + (i + 0.5) * cell, origin[1] + (j + 0.5) * cell);
      await work?.turn();
    }
    return out;
  },
};
// place [x, metres inland of the shore, height], heading from north to the east, pitch
const VIEWS: [Vec3, number, number][] = [
  [[0, 9, 1.7], 24, -7],
  [[-20, 5, 1.5], -68, -8],
  [[6, -66, 1.5], 62, -1],
  [[-10, -112, 2.4], 150, -4],
  [[-34, 66, 1.8], 8, -9],
  [[0, 60, 75], 12, -34],
  [[60, 6, 1.9], 52, -9],
  [[-30, -132, -2.3], 28, 3],
];
let view = num("view", 1) - 1;
function cameraNow(): NearCamera {
  const [[x, off, up], yaw, pitch] = VIEWS[view]!;
  const z = shoreAt(x) + off,
    a = (yaw * Math.PI) / 180,
    b = (pitch * Math.PI) / 180;
  const ahead: Vec3 = [Math.sin(a) * Math.cos(b), Math.sin(b), -Math.cos(a) * Math.cos(b)];
  const right: Vec3 = [Math.cos(a), 0, Math.sin(a)];
  const u: Vec3 = [-Math.sin(a) * Math.sin(b), Math.cos(b), Math.cos(a) * Math.sin(b)];
  return {
    position: [x, up + Math.max(height(x, z), up > 0 && up < 10 && off > 0 ? -9 : 0), z],
    right,
    up: u,
    ahead,
    fov: (58 * Math.PI) / 180,
    jitter: [0, 0],
  };
}
const elevation = (num("sun", 32) * Math.PI) / 180,
  side = (num("side", -100) * Math.PI) / 180;
const sun: Vec3 = [Math.cos(elevation) * Math.sin(side), Math.sin(elevation), -Math.cos(elevation) * Math.cos(side)];

const adapter = (await navigator.gpu.requestAdapter({ powerPreference: "high-performance" }))!;
const L = adapter.limits;
const device = await adapter.requestDevice({
  requiredFeatures: (["timestamp-query", "texture-compression-bc", "texture-compression-astc"] as GPUFeatureName[]).filter((f) =>
    adapter.features.has(f),
  ),
  requiredLimits: {
    maxSampledTexturesPerShaderStage: Math.min(38, L.maxSampledTexturesPerShaderStage),
    maxStorageBuffersPerShaderStage: Math.min(num("buffers", 9), L.maxStorageBuffersPerShaderStage),
    maxSamplersPerShaderStage: Math.min(num("samplers", 16), L.maxSamplersPerShaderStage),
    maxBufferSize: L.maxBufferSize,
    maxStorageBufferBindingSize: L.maxStorageBufferBindingSize,
  },
});
const errors: string[] = [];
device.addEventListener("uncapturederror", (e) => {
  const m = (e as GPUUncapturedErrorEvent).error.message;
  if (errors.length < 6 && !errors.includes(m)) {
    errors.push(m);
    console.error("GPU: " + m.slice(0, 900));
  }
});
// ---- each pass's time, by its label
const N = 256,
  sums: Record<string, number> = {};
let labels: string[] = [],
  timing = false,
  frames = 0;
const qs = device.features.has("timestamp-query") ? device.createQuerySet({ type: "timestamp", count: 2 * N }) : null;
const rb = device.createBuffer({ size: 16 * N, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC });
for (const k of ["beginComputePass", "beginRenderPass"] as const) {
  const was = GPUCommandEncoder.prototype[k] as (d?: object) => unknown;
  (GPUCommandEncoder.prototype as unknown as Record<string, unknown>)[k] = function (
    this: GPUCommandEncoder,
    d: Record<string, unknown> = {},
  ) {
    if (timing && qs && labels.length < N && !d.timestampWrites) {
      const i = labels.length;
      labels.push(String(d.label || (k === "beginRenderPass" ? "render ?" : "compute ?")));
      d = { ...d, timestampWrites: { querySet: qs, beginningOfPassWriteIndex: 2 * i, endOfPassWriteIndex: 2 * i + 1 } };
    }
    return was.call(this, d);
  };
}
const ctx = canvas.getContext("webgpu")!,
  format = navigator.gpu.getPreferredCanvasFormat();
ctx.configure({ device, format });
const W = num("w", 1280),
  H = num("h", 720);
canvas.width = W;
canvas.height = H;

// ---- the stand-ins: the opaque image (the land marched, no sea), the sky
const S = 1024,
  CELL = 1,
  X0 = -512,
  Z0 = -160;
const land = device.createTexture({ size: [S, S], format: "r32float", usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
{
  const h = new Float32Array(S * S);
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) h[j * S + i] = height(X0 + i * CELL, Z0 + j * CELL);
  device.queue.writeTexture({ texture: land }, h, { bytesPerRow: S * 4 }, [S, S]);
}
const image = (w: number, h: number) =>
  device.createTexture({
    size: [w, h],
    format: "rgba16float",
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_SRC,
  });
const opaque = image(W, H),
  equirect = image(256, 128);
const common = /* wgsl */ `
struct P { eye: vec4f, right: vec4f, up: vec4f, ahead: vec4f, sun: vec4f }
@group(0) @binding(0) var<uniform> p: P;
fn sky(d: vec3f) -> vec3f {
  let y = max(d.y, 0.0);
  let low = saturate(p.sun.y * 3.0);
  var c = mix(vec3f(0.62, 0.74, 0.86), vec3f(0.13, 0.27, 0.58), pow(y, 0.45)) * (0.15 + 0.85 * low);
  c += vec3f(1.0, 0.75, 0.5) * 0.5 * pow(saturate(dot(d, p.sun.xyz)), 12.0) * (1.4 - low);
  return select(c, vec3f(0.12, 0.13, 0.13), d.y < -0.02) * 1.0;
}`;
const module = device.createShaderModule({
  code: /* wgsl */ `${common}
@group(0) @binding(1) var land: texture_2d<f32>;
@group(0) @binding(2) var out: texture_storage_2d<rgba16float, write>;
fn h(q: vec2f) -> f32 {
  let g = (q - vec2f(${X0}.0, ${Z0}.0)) / ${CELL}.0; let i = clamp(vec2i(floor(g)), vec2i(0), vec2i(${S - 2})); let f = saturate(g - vec2f(i));
  let a = mix(textureLoad(land, i, 0).x, textureLoad(land, i + vec2i(1, 0), 0).x, f.x);
  let b = mix(textureLoad(land, i + vec2i(0, 1), 0).x, textureLoad(land, i + vec2i(1, 1), 0).x, f.x);
  return mix(a, b, f.y);
}
@compute @workgroup_size(8, 8) fn scene(@builtin(global_invocation_id) id: vec3u) {
  let size = vec2f(textureDimensions(out));
  if (any(vec2f(id.xy) >= size)) { return; }
  let uv = (vec2f(id.xy) + 0.5) / size * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0);
  let d = normalize(p.ahead.xyz + p.right.xyz * uv.x * p.eye.w * size.x / size.y + p.up.xyz * uv.y * p.eye.w);
  var t = 0.05; var hit = -1.0; var last = 0.0;
  for (var i = 0; i < 220 && t < 900.0; i++) {
    let q = p.eye.xyz + d * t; let gap = q.y - h(q.xz);
    if (gap < 0.0) { var a = last; var b = t; for (var k = 0; k < 9; k++) { let m = 0.5 * (a + b); let r = p.eye.xyz + d * m; if (r.y < h(r.xz)) { b = m; } else { a = m; } } hit = b; break; }
    last = t; t += max(gap * 0.45, 0.012 + 0.006 * t);
  }
  var c = sky(d);
  if (hit > 0.0) {
    let q = p.eye.xyz + d * hit;
    if (q.y < 0.0) { hit = -1.0; c = vec3f(0.02, 0.08, 0.12); }
    else { let n = normalize(vec3f(h(q.xz - vec2f(1.0, 0.0)) - h(q.xz + vec2f(1.0, 0.0)), 2.0, h(q.xz - vec2f(0.0, 1.0)) - h(q.xz + vec2f(0.0, 1.0))));
      c = vec3f(0.50, 0.40, 0.27) / 3.14159 * (max(dot(n, p.sun.xyz), 0.0) * p.sun.w * vec3f(1.0, 0.95, 0.88) + 1.1 * sky(vec3f(0.0, 1.0, 0.0)) * 2.2); }
  }
  textureStore(out, id.xy, vec4f(c, hit));
}
@compute @workgroup_size(8, 8) fn dome(@builtin(global_invocation_id) id: vec3u) {
  let uv = (vec2f(id.xy) + 0.5) / vec2f(textureDimensions(out));
  // Three's equirect: u from atan2(z, x), v up
  let a = (uv.x - 0.5) * 6.2831853; let b = (0.5 - uv.y) * 3.14159265;
  textureStore(out, id.xy, vec4f(sky(vec3f(cos(b) * cos(a), sin(b), cos(b) * sin(a))), 1.0));
}`,
});
const show = device.createShaderModule({
  code: /* wgsl */ `
@group(0) @binding(0) var img: texture_2d<f32>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0); }
fn aces(x: vec3f) -> vec3f { return saturate(x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14)); }
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f { return vec4f(pow(aces(textureLoad(img, vec2i(p.xy), 0).rgb * 0.75), vec3f(1.0 / 2.2)), 1.0); }`,
});
const u = device.createBuffer({ size: 80, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
const pipe = (entryPoint: string) => device.createComputePipeline({ layout: "auto", compute: { module, entryPoint } });
const scenePipe = pipe("scene"),
  domePipe = pipe("dome");
const showPipe = device.createRenderPipeline({
  layout: "auto",
  vertex: { module: show },
  fragment: { module: show, targets: [{ format }] },
});
const sceneBind = device.createBindGroup({
  layout: scenePipe.getBindGroupLayout(0),
  entries: [
    { binding: 0, resource: { buffer: u } },
    { binding: 1, resource: land.createView() },
    { binding: 2, resource: opaque.createView() },
  ],
});
const domeBind = device.createBindGroup({
  layout: domePipe.getBindGroupLayout(0),
  entries: [
    { binding: 0, resource: { buffer: u } },
    { binding: 2, resource: equirect.createView() },
  ],
});
const SUNLIGHT = 4;
function tell(c: NearCamera) {
  device.queue.writeBuffer(
    u,
    0,
    new Float32Array([...c.position, Math.tan(c.fov / 2), ...c.right, 0, ...c.up, 0, ...c.ahead, 0, ...sun, SUNLIGHT]),
  );
}
try {
  const t0 = performance.now();
  const { createNearSea } = (await import(/* @vite-ignore */ String("/near-sea/index.js"))) as { createNearSea: typeof Create };
  const sea = await createNearSea(device, {
    ground,
    quality: (q.get("quality") ?? "medium") as NearSeaQuality,
    camera: cameraNow(),
    tideMost: 1.2,
    sea: {
      wind: [1.5, 5.5],
      swell: [{ height: num("swell", 1.9), period: 10.5, towards: [0.16, 1], spread: 9 }],
      look: { absorption: [0.36, 0.062, 0.034], scattering: [0.008, 0.015, 0.019] },
    },
    onProgress: (s, a, b) => {
      status.textContent = `${s} ${a}/${b}`;
    },
  });
  tell(cameraNow());
  const e = device.createCommandEncoder(),
    pass = e.beginComputePass();
  pass.setPipeline(domePipe);
  pass.setBindGroup(0, domeBind);
  pass.dispatchWorkgroups(32, 16);
  pass.end();
  device.queue.submit([e.finish()]);
  sea.sky(equirect);
  const loaded = ((performance.now() - t0) / 1000).toFixed(1);
  let last = 0,
    ms = 0,
    busy = false,
    cpu = 0;
  const loop = (now: number) => {
    requestAnimationFrame(loop);
    if (busy) return;
    const c = cameraNow(),
      begun = performance.now();
    tell(c);
    const enc = device.createCommandEncoder(),
      a = enc.beginComputePass({ label: "bench: the land" });
    a.setPipeline(scenePipe);
    a.setBindGroup(0, sceneBind);
    a.dispatchWorkgroups(Math.ceil(W / 8), Math.ceil(H / 8));
    a.end();
    device.queue.submit([enc.finish()]);
    const f: NearFrame = {
      camera: c,
      width: W,
      height: H,
      time: 40 + (now - t0) / 1000,
      sun,
      sunlight: [SUNLIGHT, SUNLIGHT * 0.95, SUNLIGHT * 0.88],
      scale: 1,
      scene: opaque,
    };
    sea.render(f);
    const out = sea.output,
      e2 = device.createCommandEncoder();
    if (out && q.get("raw") === null) {
      const r = e2.beginRenderPass({
        label: "bench: shown",
        colorAttachments: [{ view: ctx.getCurrentTexture().createView(), loadOp: "clear", storeOp: "store" }],
      });
      r.setPipeline(showPipe);
      r.setBindGroup(
        0,
        device.createBindGroup({ layout: showPipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: out.createView() }] }),
      );
      r.draw(3);
      r.end();
    }
    const timed = labels;
    if (timed.length && qs) {
      e2.resolveQuerySet(qs, 0, 2 * timed.length, rb, 0);
    }
    device.queue.submit([e2.finish()]);
    cpu += (performance.now() - begun - cpu) * 0.1;
    if (timed.length) {
      labels = [];
      busy = true;
      const read = device.createBuffer({ size: 16 * timed.length, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }),
        e3 = device.createCommandEncoder();
      e3.copyBufferToBuffer(rb, 0, read, 0, 16 * timed.length);
      device.queue.submit([e3.finish()]);
      void read.mapAsync(GPUMapMode.READ).then(() => {
        const t = new BigInt64Array(read.getMappedRange());
        timed.forEach((k, i) => {
          sums[k] = (sums[k] ?? 0) + Number(t[2 * i + 1]! - t[2 * i]!) / 1e6;
        });
        frames++;
        read.destroy();
        busy = false;
      });
    }
    ms += (now - last - ms) * 0.05;
    last = now;
    status.textContent = `loaded ${loaded} s · ${ms.toFixed(1)} ms a frame · cpu ${cpu.toFixed(1)} ms · view ${view + 1} · under ${sea.under?.toFixed(2)}${errors.length ? `\n${errors[0]!.slice(0, 300)}` : ""}`;
  };
  requestAnimationFrame(loop);
  Object.assign(window, {
    lab: {
      sea,
      ready: true,
      look: (v: number) => {
        view = v - 1;
      },
      time: (on: boolean) => {
        timing = on;
        if (on) {
          for (const k in sums) delete sums[k];
          frames = 0;
        }
      },
      sums: () => ({ frames, sums }),
    },
  });
} catch (error) {
  console.error(error);
  status.textContent = String((error as Error).stack ?? error);
  Object.assign(window, { lab: { ready: true, failed: true } });
}
