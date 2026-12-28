// The system's map in 3D, apart (docs/PLAN-CREW-TOUS-APPAREILS.md L5): the scene of the worlds, their paths, its WebGPU renderer — fetched
// when a spacecraft's console opens it, or once it is idle.
import { drawSystemMap } from "../draw/system";
import { SystemRenderer } from "../sys3d/gpu";
import type { CraftPart } from "./host";

const sysmap = { drawSystemMap, renderer: (ready: () => void) => new SystemRenderer(ready) };
export type SystemMapView = typeof sysmap;
export const part: CraftPart & { sysmap: SystemMapView } = { sysmap };
