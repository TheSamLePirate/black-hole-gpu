// The GPU memory the page allocates, summed from its createTexture / createBuffer calls (less the
// destroyed): WebGPU tells no VRAM figure. Same estimate as scripts/bench.ts. Two parts:
// - the census (`installVramCensus`): every page since 17 Dec 2026, installed before the renderer exists (load/trace-boot.ts) — the
//   Labo's loads debugger and TARS's `loads trace` read it; its cost, a few arithmetic per allocation (an unlabelled texture: its
//   caller read from a stack, once at its creation);
// - the WebGPU calls' log (`gpuOps`, wrapping the queue's writes and submissions): on the benchmark's page (#bench) and #vram only.

const BYTES: Record<string, number> = {
  rgba8unorm: 4,
  "rgba8unorm-srgb": 4,
  bgra8unorm: 4,
  "bgra8unorm-srgb": 4,
  rgba16float: 8,
  rgba32float: 16,
  r32float: 4,
  rg32float: 8,
  r16float: 2,
  rg16float: 4,
  r8unorm: 1,
  rg8unorm: 2,
  depth32float: 4,
  depth24plus: 4,
  "depth24plus-stencil8": 4,
  r32uint: 4,
  rg32uint: 8,
  rgb10a2unorm: 4,
  rg11b10ufloat: 4,
  "bc7-rgba-unorm": 1,
  "bc7-rgba-unorm-srgb": 1,
  "bc5-rg-unorm": 1,
  "bc4-r-unorm": 0.5,
  "bc6h-rgb-ufloat": 1,
  "astc-4x4-unorm": 1,
  "astc-4x4-unorm-srgb": 1,
};

let total = 0;
let peak = 0;
/** (of `total`) the textures the GPU writes itself — render attachments, storage —, never uploaded by the page */
let gpuWritten = 0;
let installed = false;
/** the WebGPU calls' log on (#bench, #vram): it wraps the census, one more frame in an unlabelled texture's stack */
let opLogged = false;

/** The page's GPU allocations now and at their peak [MiB], and of them the textures the GPU writes (render targets, storage:
 *  `gpuWrittenMiB` — on the iPad, 9 Dec 2026, the suspects of the GPU process's own memory, a buffer or texture the page writes
 *  counting in the page's) (null: the hook not installed). */
export function vram(): { mib: number; peakMiB: number; gpuWrittenMiB: number } | null {
  return installed ? { mib: total / 2 ** 20, peakMiB: peak / 2 ** 20, gpuWrittenMiB: gpuWritten / 2 ** 20 } : null;
}

/** One kind of allocation in the census: its label (or, unlabelled, its kind and format/usage), how many live, their bytes. */
export interface VramEntry {
  label: string;
  kind: "texture" | "buffer";
  n: number;
  mib: number;
  /** the most of this entry at once [MiB] */
  peakMiB: number;
}
const byLabel = new Map<string, VramEntry & { bytes: number; peakBytes: number }>();

/**
 * The census of the live allocations by label, largest first (PLAN-REGLAGES-MACHINES M1/M2, 9 Dec 2026: what fills the
 * iPad's GPU memory before it is lost) — `top` entries, null without the hook. Estimated from the descriptors (format
 * bytes × texels × layers × samples, ×4/3 with mips; buffers by size), as `vram()`.
 */
export function vramCensus(top = 40): VramEntry[] | null {
  if (!installed) return null;
  return [...byLabel.values()]
    .filter((e) => e.n > 0 || e.peakBytes > 0)
    .sort((a, b) => b.bytes - a.bytes || b.peakBytes - a.peakBytes)
    .slice(0, top)
    .map((e) => ({ label: e.label, kind: e.kind, n: e.n, mib: e.bytes / 2 ** 20, peakMiB: e.peakBytes / 2 ** 20 }));
}

/** the census and the WebGPU calls' log (#bench, #vram) */
export function installVramHook() {
  installVramCensus();
  if (opLogged || !installed) return;
  opLogged = true;
  installOpLog();
}

/** the allocations' census alone (every page, load/trace-boot.ts) */
export function installVramCensus() {
  if (installed || typeof GPUDevice === "undefined") return;
  installed = true;
  const live = new WeakMap<object, { n: number; key: string; gpu: boolean }>();
  const add = (o: object, n: number, kind: "texture" | "buffer", key: string, gpu = false) => {
    live.set(o, { n, key, gpu });
    total += n;
    if (gpu) gpuWritten += n;
    peak = Math.max(peak, total);
    let e = byLabel.get(key);
    if (!e) byLabel.set(key, (e = { label: key, kind, n: 0, mib: 0, peakMiB: 0, bytes: 0, peakBytes: 0 }));
    e.n++;
    e.bytes += n;
    e.peakBytes = Math.max(e.peakBytes, e.bytes);
  };
  const P = GPUDevice.prototype;
  const ct = P.createTexture,
    cb = P.createBuffer;
  P.createTexture = function (d: GPUTextureDescriptor) {
    const t = ct.call(this, d);
    const s = d.size as GPUExtent3DDict & number[];
    const w = s.width ?? s[0] ?? 1,
      h = s.height ?? s[1] ?? 1,
      l = s.depthOrArrayLayers ?? s[2] ?? 1;
    const mips = (d.mipLevelCount ?? 1) > 1 ? 4 / 3 : 1;
    // (written by the GPU — a render attachment, a storage texture —: marked « gpu »; an unlabelled one named by its size and its
    // caller, the 18 rgba16float of the iPad's census, 9 Dec 2026, told apart)
    const gpu = (d.usage & (GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.STORAGE_BINDING)) !== 0;
    add(
      t,
      w * h * l * (BYTES[d.format] ?? 4) * mips * Math.max(1, d.sampleCount ?? 1),
      "texture",
      `${d.label || `texture ${d.format} ${w}×${h}${l > 1 ? `×${l}` : ""} ${callerOf()}`}${gpu ? " · gpu" : ""}`,
      gpu,
    );
    return t;
  };
  P.createBuffer = function (d: GPUBufferDescriptor) {
    const b = cb.call(this, d);
    add(b, d.size, "buffer", d.label || `buffer usage ${d.usage}`);
    return b;
  };
  for (const C of [GPUTexture, GPUBuffer] as unknown as { prototype: { destroy(): void } }[]) {
    const ds = C.prototype.destroy;
    C.prototype.destroy = function () {
      gone.add(this);
      const a = live.get(this);
      if (a !== undefined) {
        total -= a.n;
        if (a.gpu) gpuWritten -= a.n;
        live.delete(this);
        const e = byLabel.get(a.key);
        if (e) {
          e.n--;
          e.bytes -= a.n;
        }
      }
      return ds.call(this);
    };
  }
}

/** One WebGPU call in the log: when [ms since the page's start], what, its label, its size [bytes or texels]. */
export interface GpuOp {
  at: number;
  op: string;
  label: string;
  size: number;
}
const OPS_MAX = 4000;
/** (the resources destroyed: a write into one is logged with its caller, whatever its size — the iPad, 9 Dec 2026: four
 *  « writeTexture: destination texture is destroyed » with no name) */
const gone = new WeakSet<object>();
const stackOf = () =>
  `@${(new Error().stack ?? "")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && l !== "Error")
    .slice(2, 6)
    .join(" < ")
    .replace(/https?:\/\/[^/]+\//g, "")}`;
/** (in the census's createTexture) its caller: past stackOf's own frames, the census's wrapper's, and the op log's when it is wrapped
 *  over it (installOpLog, #vram — until 17 Dec 2026 its wrapper was named instead of the caller there) */
const callerOf = () => {
  const f = stackOf().slice(1).split(" < ");
  return `@${f[opLogged ? 2 : 1] ?? f.at(-1) ?? ""}`;
};
const ops: GpuOp[] = [];
const note = (op: string, label: string | undefined, size = 0) => {
  // (the frame's small writes — uniforms — left out; consecutive submissions counted in one entry: the log keeps what is rare)
  if ((op === "writeBuffer" || op === "writeTexture") && size < 65536) return;
  const last = ops[ops.length - 1];
  if (op === "submit" && last?.op === "submit") {
    last.size++;
    last.label = `until ${Math.round(performance.now())}`;
    return;
  }
  ops.push({ at: Math.round(performance.now()), op, label: label || "", size: op === "submit" ? 1 : size });
  if (ops.length > OPS_MAX) ops.shift();
};

/**
 * The last OPS_MAX WebGPU calls the page made — allocations, uploads, pipelines, submissions — with `#vram` (PLAN-REGLAGES-MACHINES
 * M2, 9 Dec 2026: Safari's GPU process crashes on the iPad with no report; the page's JavaScript lives on after the loss, so what it
 * was sending just before is read here). Null without the hook.
 */
export function gpuOps(): GpuOp[] | null {
  return opLogged ? ops.slice() : null;
}

function installOpLog() {
  const P = GPUDevice.prototype as unknown as Record<string, (...a: unknown[]) => unknown>;
  const Q = GPUQueue.prototype as unknown as Record<string, (...a: unknown[]) => unknown>;
  const wrap = (
    proto: Record<string, (...a: unknown[]) => unknown>,
    name: string,
    info: (a: unknown[]) => [string | undefined, number],
  ) => {
    const f = proto[name];
    if (typeof f !== "function") return;
    proto[name] = function (this: unknown, ...a: unknown[]) {
      try {
        const dst = (
          name === "writeBuffer"
            ? a[0]
            : name === "writeTexture"
              ? (a[0] as { texture?: object })?.texture
              : name === "copyExternalImageToTexture"
                ? (a[1] as { texture?: object })?.texture
                : undefined
        ) as { label?: string } | undefined;
        if (dst && gone.has(dst)) {
          const kind = name === "writeBuffer" ? "buffer" : "texture";
          ops.push({
            at: Math.round(performance.now()),
            op: `${name} INTO A DESTROYED ${kind}`,
            label: `${dst.label || ""} ${stackOf()}`,
            size: 1,
          });
          if (ops.length > OPS_MAX) ops.shift();
        }
        const [label, size] = info(a);
        // (an unlabelled call named by its caller — the stack's first frame out of this file —: the iPad's 1 MiB writes had no name)
        const who =
          label ||
          (name !== "submit" && size >= 65536
            ? `@${(new Error().stack ?? "")
                .split("\n")
                .map((l) => l.trim())
                .filter((l) => l && l !== "Error")
                .slice(1, 4)
                .join(" < ")
                .replace(/https?:\/\/[^/]+\//g, "")}`
            : label);
        note(name, who, size);
      } catch {}
      return f.apply(this, a);
    };
  };
  type D = { label?: string; size?: unknown; code?: string };
  const extent = (s: unknown) => {
    const e = s as GPUExtent3DDict & number[];
    return (e.width ?? e[0] ?? 1) * (e.height ?? e[1] ?? 1) * (e.depthOrArrayLayers ?? e[2] ?? 1);
  };
  wrap(P, "createTexture", (a) => [(a[0] as D).label, extent((a[0] as D).size)]);
  wrap(P, "createBuffer", (a) => [(a[0] as D).label, Number((a[0] as D).size)]);
  wrap(P, "createShaderModule", (a) => [(a[0] as D).label, (a[0] as D).code?.length ?? 0]);
  for (const n of ["createComputePipeline", "createComputePipelineAsync", "createRenderPipeline", "createRenderPipelineAsync"])
    wrap(P, n, (a) => [(a[0] as D).label, 0]);
  wrap(Q, "writeBuffer", (a) => [(a[0] as D).label, (a[2] as ArrayBufferView | ArrayBuffer).byteLength ?? 0]);
  wrap(Q, "writeTexture", (a) => [
    ((a[0] as { texture?: D }).texture as D)?.label,
    (a[1] as ArrayBufferView | ArrayBuffer).byteLength ?? 0,
  ]);
  wrap(Q, "copyExternalImageToTexture", (a) => [((a[1] as { texture?: D }).texture as D)?.label, extent(a[2])]);
  wrap(Q, "submit", (a) => [String((a[0] as unknown[]).length), 0]);
  // (the destructions too — a buffer freed while a submitted frame still reads it is a suspect of the iPad's crash)
  const destroyed = (proto: Record<string, (...a: unknown[]) => unknown>, kind: string) => {
    const f = proto.destroy;
    if (typeof f !== "function") return;
    proto.destroy = function (this: { label?: string; size?: number; width?: number; height?: number }) {
      try {
        const size = this.size ?? (this.width ?? 0) * (this.height ?? 0);
        if (size >= 65536) note(`destroy${kind}`, this.label, size);
      } catch {}
      return f.apply(this);
    };
  };
  destroyed(GPUBuffer.prototype as unknown as Record<string, (...a: unknown[]) => unknown>, "Buffer");
  destroyed(GPUTexture.prototype as unknown as Record<string, (...a: unknown[]) => unknown>, "Texture");
}
