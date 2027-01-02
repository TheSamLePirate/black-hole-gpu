// PLAN-RENDU-VIDEO-AAA RV6 — the Studio's sub-images (D3): a film's frame as the mean of K images drawn within its shutter's opening,
// each the live image as shown (the display's tone mapping, its temporal upsampling where it ran — renderer.ts displayedTexture), summed
// on the GPU in linear light (the sRGB curve undone) at the film's size, each film pixel the exact area mean of the image's pixels it
// covers (the ratio's supersampling brought down there, not by the browser's canvas filter); its mean then given the sRGB curve back,
// dithered to 8 bits (a triangular noise of one step: no banding in a sky averaged from 8-bit-like gradients). Two passes, the
// renderer's (GRAPHICS-PIPELINE: `studio accumulate`, `studio accumulate: resolve`), only while a film with sub-images renders.

export const STUDIO_ACCUMULATE_WGSL = /* wgsl */ `
struct U { src: vec2u, out: vec2u, n: f32, seed: u32, pad: vec2u };
@group(0) @binding(0) var img: texture_2d<f32>;
@group(0) @binding(1) var<storage, read_write> sum: array<vec4f>;
@group(0) @binding(2) var<uniform> u: U;
@group(0) @binding(3) var outTex: texture_storage_2d<rgba8unorm, write>;

fn toLinear(c: vec3f) -> vec3f {
  let lo = c / 12.92;
  let hi = pow((c + 0.055) / 1.055, vec3f(2.4));
  return select(hi, lo, c <= vec3f(0.04045));
}
fn toSrgb(c: vec3f) -> vec3f {
  let x = clamp(c, vec3f(0.0), vec3f(1.0));
  let lo = x * 12.92;
  let hi = 1.055 * pow(x, vec3f(1.0 / 2.4)) - 0.055;
  return select(hi, lo, x <= vec3f(0.0031308));
}
fn hash(p: vec3u) -> f32 {
  var h = p.x * 1664525u + p.y * 22695477u + p.z * 2891336453u + 1013904223u;
  h ^= h >> 16u; h *= 2246822519u; h ^= h >> 13u; h *= 3266489917u; h ^= h >> 16u;
  return f32(h) / 4294967296.0;
}

// one film pixel: the image's pixels its footprint covers, each weighed by the area it covers, in linear light, added to the sum
@compute @workgroup_size(8, 8)
fn add(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= u.out.x || g.y >= u.out.y) { return; }
  let r = vec2f(u.src) / vec2f(u.out);
  let a = vec2f(g.xy) * r;
  let b = a + r;
  var c = vec3f(0.0);
  var w = 0.0;
  let y1 = min(u32(ceil(b.y)), u.src.y);
  let x1 = min(u32(ceil(b.x)), u.src.x);
  for (var y = u32(floor(a.y)); y < y1; y++) {
    let wy = min(b.y, f32(y + 1u)) - max(a.y, f32(y));
    for (var x = u32(floor(a.x)); x < x1; x++) {
      let wx = min(b.x, f32(x + 1u)) - max(a.x, f32(x));
      let k = wx * wy;
      c += k * toLinear(textureLoad(img, vec2u(x, y), 0).rgb);
      w += k;
    }
  }
  let i = g.y * u.out.x + g.x;
  sum[i] += vec4f(c / max(w, 1e-6), 1.0);
}

// the sum's mean, the sRGB curve given back, dithered to 8 bits
@compute @workgroup_size(8, 8)
fn resolve(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= u.out.x || g.y >= u.out.y) { return; }
  let s = sum[g.y * u.out.x + g.x];
  let c = toSrgb(s.rgb / max(s.a, 1.0));
  let d = (hash(vec3u(g.xy, u.seed)) + hash(vec3u(g.yx, u.seed + 7u)) - 1.0) / 255.0;
  textureStore(outTex, g.xy, vec4f(clamp(c + d, vec3f(0.0), vec3f(1.0)), 1.0));
}
`;

/** a sum's pixels (linear rgb, the images added) as their mean, the sRGB curve given back (the shader's resolve, without its dithering) */
export function meanSrgb(sum: Float32Array): Float32Array {
  const out = new Float32Array(sum.length);
  for (let i = 0; i < sum.length; i += 4) {
    const n = Math.max(sum[i + 3]!, 1);
    for (let c = 0; c < 3; c++) {
      const x = Math.min(Math.max(sum[i + c]! / n, 0), 1);
      out[i + c] = x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055;
    }
    out[i + 3] = 1;
  }
  return out;
}

/** The sum of a film's sub-images (rgba32 a pixel: linear rgb, the images added), at the film's size. */
export class StudioAccumulator {
  private add: GPUComputePipeline;
  private resolve: GPUComputePipeline;
  private sum: GPUBuffer;
  private out: GPUTexture;
  private uni: GPUBuffer;
  /** the images added since the last reset */
  n = 0;
  constructor(
    private device: GPUDevice,
    readonly width: number,
    readonly height: number,
  ) {
    const module = device.createShaderModule({ code: STUDIO_ACCUMULATE_WGSL, label: "studio accumulate" });
    this.add = device.createComputePipeline({ label: "studio accumulate", layout: "auto", compute: { module, entryPoint: "add" } });
    this.resolve = device.createComputePipeline({
      label: "studio accumulate: resolve",
      layout: "auto",
      compute: { module, entryPoint: "resolve" },
    });
    this.sum = device.createBuffer({
      label: "studio accumulate: sum",
      size: width * height * 16,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
    });
    this.out = device.createTexture({
      label: "studio accumulate: image",
      size: [width, height],
      format: "rgba8unorm",
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_SRC,
    });
    this.uni = device.createBuffer({
      label: "studio accumulate: uniform",
      size: 32,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
  }
  /** its GPU memory [bytes] (the sum, the 8-bit image) */
  get bytes() {
    return this.width * this.height * 20;
  }

  private write(src: [number, number], seed: number) {
    const b = new ArrayBuffer(32);
    const u = new Uint32Array(b);
    const f = new Float32Array(b);
    u[0] = src[0];
    u[1] = src[1];
    u[2] = this.width;
    u[3] = this.height;
    f[4] = this.n;
    u[5] = seed >>> 0;
    this.device.queue.writeBuffer(this.uni, 0, b);
  }

  /** The sum emptied (a new frame's first sub-image comes). */
  reset(enc: GPUCommandEncoder) {
    enc.clearBuffer(this.sum);
    this.n = 0;
  }

  /** One sub-image added: `img` the image as shown (sRGB, any size — brought to the film's by area). */
  encodeAdd(enc: GPUCommandEncoder, img: GPUTexture, pass: (label: string) => GPUComputePassDescriptor) {
    this.write([img.width, img.height], 0);
    const p = enc.beginComputePass(pass("studio accumulate"));
    p.setPipeline(this.add);
    p.setBindGroup(
      0,
      this.device.createBindGroup({
        layout: this.add.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: img.createView() },
          { binding: 1, resource: { buffer: this.sum } },
          { binding: 2, resource: { buffer: this.uni } },
        ],
      }),
    );
    p.dispatchWorkgroups(Math.ceil(this.width / 8), Math.ceil(this.height / 8));
    p.end();
    this.n++;
  }

  /** The mean of the images added, 8-bit sRGB (dithered), into its image texture; returned for reading. */
  encodeResolve(enc: GPUCommandEncoder, seed: number, pass: (label: string) => GPUComputePassDescriptor): GPUTexture {
    this.write([this.width, this.height], seed);
    const p = enc.beginComputePass(pass("studio accumulate: resolve"));
    p.setPipeline(this.resolve);
    p.setBindGroup(
      0,
      this.device.createBindGroup({
        layout: this.resolve.getBindGroupLayout(0),
        entries: [
          { binding: 1, resource: { buffer: this.sum } },
          { binding: 2, resource: { buffer: this.uni } },
          { binding: 3, resource: this.out.createView() },
        ],
      }),
    );
    p.dispatchWorkgroups(Math.ceil(this.width / 8), Math.ceil(this.height / 8));
    p.end();
    return this.out;
  }

  /** The mean of the images added, read back: sRGB-coded RGBA, 0 … 1, not rounded to 8 bits. */
  async read(): Promise<Float32Array> {
    const stage = this.device.createBuffer({
      label: "studio accumulate: read",
      size: this.sum.size,
      usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
    });
    const enc = this.device.createCommandEncoder();
    enc.copyBufferToBuffer(this.sum, 0, stage, 0, this.sum.size);
    this.device.queue.submit([enc.finish()]);
    await stage.mapAsync(GPUMapMode.READ);
    const out = meanSrgb(new Float32Array(stage.getMappedRange()));
    stage.destroy();
    return out;
  }

  destroy() {
    this.sum.destroy();
    this.out.destroy();
    this.uni.destroy();
  }
}
