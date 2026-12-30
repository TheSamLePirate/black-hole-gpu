import { afterEach, expect, test } from "bun:test";
import { CanvasBoard, canvasWay, copyCanvas } from "../src/canvas-copy";

// The cockpits' displays copied to the GPU (src/canvas-copy.ts): Chrome on Linux alone hands them over as VideoFrames; the Macs, Windows,
// the phones keep the plain copy. A refused VideoFrame leaves the picture copied the plain way, and closes what it opened.

const UA = {
  linux: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36",
  mac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36",
  windows: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36",
  android: "Mozilla/5.0 (Linux; Android 16; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36",
  chromeos: "Mozilla/5.0 (X11; CrOS x86_64 16000.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36",
  firefoxLinux: "Mozilla/5.0 (X11; Linux x86_64; rv:148.0) Gecko/20100101 Firefox/148.0",
  safari: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Safari/605.1.15",
};

test("Chrome on Linux alone takes the VideoFrame", () => {
  expect(
    Object.entries(UA)
      .filter(([, ua]) => canvasWay(ua, true) === "frame")
      .map(([k]) => k),
  ).toEqual(["linux"]);
  expect(canvasWay(UA.linux, false)).toBe("direct");
});

const kept = (globalThis as { VideoFrame?: unknown }).VideoFrame;
afterEach(() => {
  (globalThis as { VideoFrame?: unknown }).VideoFrame = kept;
});
type Call = { source: unknown; origin?: { x: number; y: number }; size: unknown };
const queue = (calls: Call[], refuse?: (s: unknown) => boolean) =>
  ({
    copyExternalImageToTexture: (s: { source: unknown; origin?: { x: number; y: number } }, _d: unknown, size: unknown) => {
      if (refuse?.(s.source)) throw new Error("refused");
      calls.push({ ...s, size });
    },
  }) as unknown as GPUQueue;
const canvas = {} as OffscreenCanvas;
const to = {} as GPUCopyExternalImageDestInfo;

test("the frame shows the rectangle asked, at its size, and is closed; the plain way gives the canvas and its origin", () => {
  const made: { init: VideoFrameInit; closed: boolean }[] = [];
  class Frame {
    closed = false;
    constructor(
      readonly source: unknown,
      readonly init: VideoFrameInit,
    ) {
      made.push(this);
    }
    close() {
      this.closed = true;
    }
  }
  (globalThis as { VideoFrame?: unknown }).VideoFrame = Frame;
  const calls: Call[] = [];
  expect(copyCanvas(queue(calls), "frame", canvas, { x: 516, y: 58 }, to, [501, 579])).toBe(true);
  expect(made).toHaveLength(1);
  expect(made[0]!.init).toMatchObject({ visibleRect: { x: 516, y: 58, width: 501, height: 579 }, displayWidth: 501, displayHeight: 579 });
  expect(made[0]!.closed).toBe(true);
  expect(calls).toEqual([{ source: made[0], size: [501, 579] }]);
  calls.length = 0;
  expect(copyCanvas(queue(calls), "direct", canvas, { x: 516, y: 58 }, to, [501, 579])).toBe(true);
  expect(made).toHaveLength(1);
  expect(calls).toEqual([{ source: canvas, origin: { x: 516, y: 58 }, size: [501, 579] }]);
  // (a frame the queue refuses: closed, the canvas copied, said)
  calls.length = 0;
  expect(
    copyCanvas(
      queue(calls, (s) => s !== canvas),
      "frame",
      canvas,
      { x: 0, y: 0 },
      to,
      [8, 8],
    ),
  ).toBe(false);
  expect(made[1]!.closed).toBe(true);
  expect(calls).toEqual([{ source: canvas, origin: { x: 0, y: 0 }, size: [8, 8] }]);
});

test("no VideoFrame to be had: the canvas copied, said", () => {
  (globalThis as { VideoFrame?: unknown }).VideoFrame = class {
    constructor() {
      throw new Error("no");
    }
  };
  const calls: Call[] = [];
  expect(copyCanvas(queue(calls), "frame", canvas, { x: 0, y: 0 }, to, [8, 8])).toBe(false);
  expect(calls).toHaveLength(1);
});

test("a board: three canvases a crossing, each to its place; a fourth takes a second one", () => {
  const drawn: unknown[][] = [];
  const pen = { save() {}, restore() {}, beginPath() {}, rect() {}, clip() {}, drawImage: (...a: unknown[]) => drawn.push(a) };
  const g = globalThis as { OffscreenCanvas?: unknown; VideoFrame?: unknown; GPUTextureUsage?: unknown };
  const was = [g.OffscreenCanvas, g.GPUTextureUsage];
  g.OffscreenCanvas = class {
    getContext() {
      return pen;
    }
  };
  g.GPUTextureUsage = { COPY_SRC: 1, COPY_DST: 2, RENDER_ATTACHMENT: 16 };
  g.VideoFrame = class {
    close() {}
  };
  try {
    const calls: Call[] = [];
    const placed: unknown[] = [];
    const device = {
      queue: Object.assign(queue(calls), { submit() {} }),
      createTexture: () => "board",
      createCommandEncoder: () => ({
        copyTextureToTexture: (from: { origin: number[] }, to: { origin: number[] }, size: number[]) =>
          placed.push([from.origin, to.origin, size]),
        finish() {},
      }),
    } as unknown as GPUDevice;
    const src = ["a", "b", "c", "d"] as unknown as OffscreenCanvas[];
    const parts = src.map((s, i) => ({ src: s, x: 1024 * i, y: 2048, w: 1024, h: 1000 }));
    expect(new CanvasBoard(device, "rgba8unorm-srgb").copy(parts, {} as GPUTexture)).toBe(true);
    expect(calls.map((c) => c.size)).toEqual([
      [3072, 1024],
      [1024, 1024],
    ]);
    expect(drawn.map((a) => [a[0], a[5]])).toEqual([
      ["a", 0],
      ["b", 1024],
      ["c", 2048],
      ["d", 0],
    ]);
    expect(placed).toEqual([
      [
        [0, 0],
        [0, 2048],
        [1024, 1000],
      ],
      [
        [1024, 0],
        [1024, 2048],
        [1024, 1000],
      ],
      [
        [2048, 0],
        [2048, 2048],
        [1024, 1000],
      ],
      [
        [0, 0],
        [3072, 2048],
        [1024, 1000],
      ],
    ]);
  } finally {
    [g.OffscreenCanvas, g.GPUTextureUsage] = was;
  }
});
