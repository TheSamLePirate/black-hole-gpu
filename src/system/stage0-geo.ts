// D32 (PLAN-REGLAGES-MACHINES — Sam, 16 Dec 2026: « et si c'est la Terre, montrer grossièrement les formes des continents, pays sur le
// maillage »): the Earth's outlines on stage 0's wireframe — the coastlines and the land borders of Natural Earth 1:50 M (public
// domain), simplified to 0.01° and cut into cells (scripts/build-stage0-geo.ts writes them, gzipped). Fetched and unpacked off the
// frame once the device starts, two storage buffers; the stage draws without them until they come (empty stand-ins).

import url from "../../assets/stage0/earth-outline-segments.bin" with { type: "file" };

/** the cells: SEG_CELL ° a side (row 0 from the north pole, column 0 from 180° W), a margin of SEG_MARGIN ° of latitude round each
 *  (its pieces reach that far past it — in longitude segMarginLon, at most 0.5°) and the pieces' ends in SEG_UNIT ° from its centre */
export const SEG_CELL = 1;
export const SEG_COLS = 360 / SEG_CELL;
export const SEG_ROWS = 180 / SEG_CELL;
export const SEG_MARGIN = 0.1;
export const SEG_UNIT = 1e-4;
/** a row's margin in longitude: SEG_MARGIN of latitude's length at its poleward edge, at most 0.5° */
export function segMarginLon(row: number): number {
  const lat = Math.max(Math.abs(90 - row * SEG_CELL), Math.abs(90 - (row + 1) * SEG_CELL));
  return Math.min(SEG_MARGIN / Math.max(Math.cos((lat * Math.PI) / 180), 1e-3), 0.5);
}

/** the file (scripts/build-stage0-geo.ts encodeSegs) as two storage arrays: the cells' first pieces (2 × cells + 1: the coasts' cells
 *  then the borders'), and the pieces (two u32 each: their ends' int16 pairs, longitude in the low half) */
export function decodeSegs(file: Uint8Array): { cells: Uint32Array<ArrayBuffer>; pieces: Uint32Array<ArrayBuffer> } {
  const n = 2 * SEG_COLS * SEG_ROWS;
  const counts = new Uint16Array(file.buffer.slice(file.byteOffset, file.byteOffset + 2 * n));
  const cells = new Uint32Array(n + 1);
  for (let i = 0; i < n; i++) cells[i + 1] = cells[i]! + counts[i]!;
  const pieces = new Uint32Array(file.buffer.slice(file.byteOffset + 2 * n, file.byteOffset + file.length) as ArrayBuffer);
  if (pieces.length !== cells[n]! * 2) throw new Error(`${pieces.length} words for ${cells[n]} pieces`);
  return { cells, pieces };
}

/** the outlines' two storage buffers, or null if they could not be had; resolves once */
export async function loadStage0Geo(device: GPUDevice): Promise<{ cells: GPUBuffer; pieces: GPUBuffer } | null> {
  try {
    const r = await fetch(url);
    if (!r.ok || !r.body) throw new Error(`${r.status}`);
    const file = new Uint8Array(await new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
    const { cells, pieces } = decodeSegs(file);
    const buffer = (label: string, data: Uint32Array<ArrayBuffer>) => {
      const b = device.createBuffer({
        label,
        size: Math.max(16, data.byteLength),
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
      });
      device.queue.writeBuffer(b, 0, data);
      return b;
    };
    return { cells: buffer("stage 0 outline cells", cells), pieces: buffer("stage 0 outline pieces", pieces) };
  } catch (e) {
    console.warn("stage 0: the Earth's outlines not loaded", e);
    return null;
  }
}
