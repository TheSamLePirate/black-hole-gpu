// The loads' trace installed before anything else of the page (main.ts's first import — modules are evaluated in their order): the
// page's fetch and its workers traced from their first use (load/trace-wire.ts), the GPU's allocations counted from the first (the VRAM
// census, bench/vram.ts — the Labo's loads debugger's memory card, TARS's `loads trace`). The GPU device is wired by the renderer.
import { installVramCensus } from "../bench/vram";
import { traceFetch, traceWorkers } from "./trace-wire";

traceFetch();
traceWorkers();
installVramCensus();
