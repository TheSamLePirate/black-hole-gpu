// Web Worker for ACT Luxembourg LiDAR 2024 MNS COG decoding & EPSG:2169 projection (PLAN-LUXEMBOURG-AAA review #3).
// Moves LZW decompression and 65k–262k wgs84ToLuref projections per HLOD tile (23–90 ms) off the main thread.

import { luxHlodIfd, luxMnsCog } from "./cog";

interface SurfaceReq {
  id: number;
  kind: "surface";
  z: number;
  x: number;
  y: number;
  n: number;
}
interface AbortReq {
  id: number;
  kind: "abort";
}
type Req = SurfaceReq | AbortReq;

const inflight = new Map<number, AbortController>();

self.onmessage = async (ev: MessageEvent<Req>) => {
  const msg = ev.data;
  if (msg.kind === "abort") {
    inflight.get(msg.id)?.abort();
    inflight.delete(msg.id);
    return;
  }
  const ac = new AbortController();
  inflight.set(msg.id, ac);
  try {
    const grid = await luxMnsCog.sampleWebMercator(msg.z, msg.x, msg.y, msg.n, luxHlodIfd(msg.z), ac.signal);
    inflight.delete(msg.id);
    if (ac.signal.aborted) return;
    if (grid) {
      (self as unknown as Worker).postMessage({ id: msg.id, grid }, [grid.buffer]);
    } else {
      (self as unknown as Worker).postMessage({ id: msg.id, grid: null });
    }
  } catch {
    inflight.delete(msg.id);
    if (!ac.signal.aborted) (self as unknown as Worker).postMessage({ id: msg.id, grid: null });
  }
};
