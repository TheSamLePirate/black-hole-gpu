// The GIS viewer's models' worker (gis-model-worker.js — gis/model-work.ts workerWork): a model's file read into a mesh, a mesh made
// into the craft pass's vertices, off the page's thread. Its arrays handed back, not copied.

import { meshTransfer, parseModel, vertsInline, type WorkReply, type WorkRequest } from "./model-work";

self.onmessage = async (e: MessageEvent<WorkRequest>) => {
  const q = e.data;
  try {
    if (q.op === "parse") {
      const mesh = await parseModel(q.bytes);
      (self as unknown as Worker).postMessage({ id: q.id, mesh } satisfies WorkReply, meshTransfer(mesh));
    } else {
      const core = vertsInline(q.mesh, q.ask);
      (self as unknown as Worker).postMessage({ id: q.id, core } satisfies WorkReply, [
        ...new Set(
          [core.verts.buffer, core.idx.buffer, core.foot.buffer, core.footY.buffer, core.outline?.buffer].filter(
            (b): b is ArrayBuffer => !!b,
          ),
        ),
      ]);
    }
  } catch (err) {
    (self as unknown as Worker).postMessage({ id: q.id, error: (err as Error).message } satisfies WorkReply);
  }
};
