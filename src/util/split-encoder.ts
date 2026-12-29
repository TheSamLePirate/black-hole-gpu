// A frame's command encoder that can hand what it holds to the queue and go on: a guest that submits its own commands (the near sea's
// host, src/sea/near/host.ts) falls in its place in the frame's order. Everything else sees one GPUCommandEncoder.
const METHODS = [
  "beginRenderPass",
  "beginComputePass",
  "copyBufferToBuffer",
  "copyBufferToTexture",
  "copyTextureToBuffer",
  "copyTextureToTexture",
  "clearBuffer",
  "resolveQuerySet",
  "pushDebugGroup",
  "popDebugGroup",
  "insertDebugMarker",
] as const;

export interface SplitEncoder {
  /** what the frame's passes are handed */
  encoder: GPUCommandEncoder;
  /** the commands so far to the queue; the next go into a new encoder */
  split(): void;
}
export function splitEncoder(device: Pick<GPUDevice, "createCommandEncoder" | "queue">, label = "frame"): SplitEncoder {
  let now = device.createCommandEncoder({ label });
  const front: Record<string, unknown> = { label, finish: (d?: GPUCommandBufferDescriptor) => now.finish(d) };
  for (const m of METHODS) front[m] = (...a: unknown[]) => (now[m] as (...b: unknown[]) => unknown).apply(now, a);
  return {
    encoder: front as unknown as GPUCommandEncoder,
    split() {
      device.queue.submit([now.finish()]);
      now = device.createCommandEncoder({ label });
    },
  };
}
