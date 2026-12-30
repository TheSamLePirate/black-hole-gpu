// A 2D canvas copied to a texture (the cockpits' displays, ship.ts — docs/ETUDE-COPIE-ECRANS-COCKPIT.md). `copyExternalImageToTexture`
// from a canvas kept on the GPU stays on the GPU everywhere but in Chrome on Linux: there it reads the whole canvas back to memory, waiting
// for the GPU process, whatever the rectangle asked (Chrome 159; kerr-cloud, 30 Dec 2026: 12 ms a copy for the F-35's display, up to three
// an image in the A320's cockpit). The same canvas handed over as a VideoFrame takes Chrome's other way, on the GPU: 0.4 ms there, the same
// picture texel for texel. Each still crosses to WebGPU: a flight deck's displays of one image go together, side by side on one canvas
// (CanvasBoard — the A320 there: 10 images a second, 20 to 25 one by one, 34 together, 38 with no copy at all). On the Macs that way
// costs twice the plain one: Linux alone takes it.

/** `direct`: the canvas itself; `frame`: the canvas as a VideoFrame. */
export type CanvasWay = "direct" | "frame";

/** The way for a browser: a VideoFrame in Chrome on a Linux desktop (Android and ChromeOS have their own), the canvas elsewhere. */
export function canvasWay(userAgent: string, hasVideoFrame: boolean): CanvasWay {
  return hasVideoFrame && /\bLinux\b/.test(userAgent) && !/Android|CrOS/.test(userAgent) && /Chrome\/\d/.test(userAgent)
    ? "frame"
    : "direct";
}

/** Copies `size` of the canvas from `from` to the destination; false: the VideoFrame was refused, the plain way taken (once and for all:
 *  the caller keeps to it). */
export function copyCanvas(
  queue: GPUQueue,
  way: CanvasWay,
  source: OffscreenCanvas | HTMLCanvasElement,
  from: { x: number; y: number },
  destination: GPUCopyExternalImageDestInfo,
  size: [number, number],
): boolean {
  let taken = true;
  if (way === "frame") {
    let frame: VideoFrame | null = null;
    try {
      frame = new VideoFrame(source, {
        timestamp: 0,
        visibleRect: { x: from.x, y: from.y, width: size[0], height: size[1] },
        displayWidth: size[0],
        displayHeight: size[1],
      });
      queue.copyExternalImageToTexture({ source: frame }, destination, size);
      return true;
    } catch (e) {
      console.warn("A display's VideoFrame refused, its canvas copied instead:", e);
      taken = false;
    } finally {
      frame?.close();
    }
  }
  queue.copyExternalImageToTexture({ source, origin: { x: from.x, y: from.y } }, destination, size);
  return taken;
}

/** A canvas to be set in its place on a texture, whole. */
export interface CanvasPart {
  src: OffscreenCanvas | HTMLCanvasElement;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Several canvases set on one texture by a single crossing: drawn side by side on a board, the board copied as one VideoFrame, each then
 *  copied to its place on the GPU. `cell`: the largest side of a canvas; `most`: how many a crossing takes (more: several crossings). */
export class CanvasBoard {
  private canvas: OffscreenCanvas;
  private pen: OffscreenCanvasRenderingContext2D;
  private texture: GPUTexture;
  constructor(
    private device: GPUDevice,
    format: GPUTextureFormat,
    private cell = 1024,
    private most = 3,
  ) {
    this.canvas = new OffscreenCanvas(cell * most, cell);
    this.pen = this.canvas.getContext("2d")!;
    // (its picture replaces what was there, clear pixels too: no blending)
    this.pen.globalCompositeOperation = "copy";
    this.texture = device.createTexture({
      label: "displays set side by side",
      size: [cell * most, cell],
      format,
      usage: GPUTextureUsage.COPY_SRC | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
    });
  }

  /** false: the VideoFrame was refused (the board still came over, the plain way). */
  copy(parts: readonly CanvasPart[], to: GPUTexture): boolean {
    const { cell, most, pen } = this;
    let taken = true;
    for (let k = 0; k < parts.length; k += most) {
      const some = parts.slice(k, k + most);
      some.forEach((p, i) => {
        // (« copy » clears all it is not clipped from)
        pen.save();
        pen.beginPath();
        pen.rect(i * cell, 0, cell, cell);
        pen.clip();
        pen.drawImage(p.src, 0, 0, p.w, p.h, i * cell, 0, p.w, p.h);
        pen.restore();
      });
      taken =
        copyCanvas(this.device.queue, "frame", this.canvas, { x: 0, y: 0 }, { texture: this.texture }, [some.length * cell, cell]) && taken;
      const e = this.device.createCommandEncoder({ label: "displays to their places" });
      some.forEach((p, i) => {
        e.copyTextureToTexture({ texture: this.texture, origin: [i * cell, 0] }, { texture: to, origin: [p.x, p.y] }, [p.w, p.h]);
      });
      this.device.queue.submit([e.finish()]);
    }
    return taken;
  }
}
