// The passes « shore lights » (docs/GRAPHICS-PIPELINE.md « Les lumières du rivage sur l'eau »): the finished image's lights gathered round the
// eye, then laid on the sea (shaders/shore-lights.wgsl). Made at the first night by the sea; the frame never waits for them.

import shader from "../../shaders/shore-lights.wgsl" with { type: "text" };
import { MAX_SHIP_LAMPS, RING_BINS, RING_LEVELS, RING_SIZE, type ShipLamp, type ShoreSea } from "./lights";

const STEPS = ["clear", "gather", "tell", "keep", ...Array.from({ length: RING_LEVELS - 1 }, (_, k) => `half${k + 1}`)] as const;
/** what each step reads and writes (the bindings its layout holds) */
const READS: Record<string, number[]> = { clear: [4], gather: [0, 1, 2, 3, 4], tell: [0, 2, 4, 7], keep: [0, 4, 5] };

export interface ShoreFrame {
  /** the image the lights are read in and laid on, its depths, its marks */
  target: GPUTexture;
  depth: GPUBuffer;
  marks: GPUBuffer;
  depthSize: readonly [number, number];
  sea: ShoreSea;
  ships: readonly ShipLamp[];
  /** the camera's vertical field [°], the depth's unit [m], the image's units a cd/m², the haze's extinction [1/m] */
  fov: number;
  mPerM: number;
  nit: number;
  haze: number;
  /** the eye from the view's origin, on the camera's axes [m] */
  eye: readonly number[];
}

export class ShoreLightRenderer {
  private made: { steps: Map<string, GPUComputePipeline>; draw: GPURenderPipeline } | null = null;
  private pending = false;
  private buffers: { uniform: GPUBuffer; sums: GPUBuffer; ring: GPUBuffer; told: GPUBuffer } | null = null;
  constructor(private device: GPUDevice) {}
  get ready() {
    return !!this.made;
  }
  private make() {
    if (this.pending) return;
    this.pending = true;
    const d = this.device;
    const module = d.createShaderModule({ code: shader, label: "shore lights" });
    void Promise.all([
      Promise.all(
        STEPS.map(
          async (entryPoint) =>
            [
              entryPoint,
              await d.createComputePipelineAsync({ label: `shore lights ${entryPoint}`, layout: "auto", compute: { module, entryPoint } }),
            ] as const,
        ),
      ),
      d.createRenderPipelineAsync({
        label: "shore lights",
        layout: "auto",
        vertex: { module, entryPoint: "vs" },
        fragment: {
          module,
          entryPoint: "fs",
          targets: [
            {
              format: "rgba16float",
              blend: {
                color: { srcFactor: "one", dstFactor: "one", operation: "add" },
                alpha: { srcFactor: "zero", dstFactor: "one", operation: "add" },
              },
            },
          ],
        },
        primitive: { topology: "triangle-list" },
      }),
    ]).then(
      ([steps, draw]) => {
        this.made = { steps: new Map(steps), draw };
      },
      (e) => console.error("shore lights:", e),
    );
    const S = GPUBufferUsage.STORAGE;
    this.buffers = {
      uniform: d.createBuffer({ label: "shore lights", size: 96, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }),
      sums: d.createBuffer({ label: "shore lights sums", size: 2 * RING_BINS * 32, usage: S }),
      ring: d.createBuffer({ label: "shore lights ring", size: RING_SIZE * 32, usage: S | GPUBufferUsage.COPY_SRC }),
      told: d.createBuffer({ label: "shore lights ships", size: MAX_SHIP_LAMPS * 32, usage: S | GPUBufferUsage.COPY_DST }),
    };
  }
  /** the ring, for a test that reads it back */
  get ring(): GPUBuffer | null {
    return this.buffers?.ring ?? null;
  }
  encode(enc: GPUCommandEncoder, f: ShoreFrame, stamps: { gathered?: GPURenderPassTimestampWrites; over?: GPURenderPassTimestampWrites }) {
    if (!this.made) return this.make();
    const d = this.device,
      B = this.buffers!,
      { steps, draw } = this.made;
    const tan = Math.tan((f.fov * Math.PI) / 360),
      { width, height } = f.target;
    const h = f.sea.h + f.eye[0]! * f.sea.up[0] + f.eye[1]! * f.sea.up[1] + f.eye[2]! * f.sea.up[2];
    const ships = f.ships.slice(0, MAX_SHIP_LAMPS);
    d.queue.writeBuffer(
      B.uniform,
      0,
      // biome-ignore format: a row a vector
      new Float32Array([
        (tan * width) / height, tan, width, height,
        ...f.depthSize, f.mPerM, f.nit,
        ...f.sea.up, h,
        ...f.sea.north, f.sea.R,
        ...f.sea.east, f.sea.slope2,
        f.sea.share, f.haze, ships.length, 0,
      ]),
    );
    if (ships.length)
      d.queue.writeBuffer(B.told, 0, new Float32Array(ships.flatMap((l) => [...l.at.map((x, k) => x - f.eye[k]!), l.cd, ...l.rgb, 0])));
    const image = f.target.createView({ baseMipLevel: 0, mipLevelCount: 1 });
    const all: GPUBindingResource[] = [
      { buffer: B.uniform },
      image,
      { buffer: f.depth },
      { buffer: f.marks },
      { buffer: B.sums },
      { buffer: B.ring },
      { buffer: B.ring },
      { buffer: B.told },
    ];
    const group = (p: GPUComputePipeline | GPURenderPipeline, names: number[]) =>
      d.createBindGroup({ layout: p.getBindGroupLayout(0), entries: names.map((binding) => ({ binding, resource: all[binding]! })) });
    const read = enc.beginComputePass({ label: "shore lights gathered", timestampWrites: stamps.gathered });
    const run = (name: string, x: number, y = 1) => {
      const p = steps.get(name)!;
      read.setPipeline(p);
      read.setBindGroup(0, group(p, READS[name] ?? [5]));
      read.dispatchWorkgroups(x, y);
    };
    run("clear", (16 * RING_BINS) / 64);
    run("gather", Math.ceil(width / 8), Math.ceil(height / 8));
    if (ships.length) run("tell", 1);
    run("keep", (2 * RING_BINS) / 64);
    for (let l = 1; l < RING_LEVELS; l++) run(`half${l}`, Math.max((2 * (RING_BINS >> l)) / 64, 1));
    read.end();
    const over = enc.beginRenderPass({
      label: "shore lights",
      colorAttachments: [{ view: image, loadOp: "load", storeOp: "store" }],
      timestampWrites: stamps.over,
    });
    over.setPipeline(draw);
    over.setBindGroup(0, group(draw, [0, 2, 3, 6]));
    over.draw(3);
    over.end();
  }
}
