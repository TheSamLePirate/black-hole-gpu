// The loads' trace wired to the page (load/trace.ts): two wrappers that see every work of their kind without a producer having to
// say it — the network's fetches, the workers' messages. Installed once (load/trace-boot.ts, main.ts's first import); their cost when
// nothing reads the trace: a span pushed into a bounded ring. (The GPU device's pipelines and shader modules: its one tracker,
// gpu-pipelines.ts trackPipelines, puts them in the trace; its textures and buffers: the VRAM census, bench/vram.ts.)
// - fetch: each request a span — its family (load/trace.ts urlKind: the tiles in the tiles' lane, the textures in theirs, the models
//   and data in the network's), its status, its size when the server says it (Content-Length);
// - Worker: per script, the messages sent and received — a request answered by one reply is a span from the one to the other (the
//   oldest unanswered: an approximation, said so in the panel), the count still unanswered;

import { loadTrace, type TraceLane, urlKind } from "./trace";

let fetchWired = false;
/** the page's fetch traced (once) */
export function traceFetch() {
  if (fetchWired || typeof globalThis.fetch !== "function") return;
  fetchWired = true;
  const real = globalThis.fetch.bind(globalThis);
  const traced = (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const kind = urlKind(url);
    const lane: TraceLane = kind === "tiles" ? "tiles" : kind === "textures" ? "textures" : "network";
    const name = decodeURIComponent(url.split("?")[0]!.split("/").slice(-3).join("/")).slice(-64);
    const id = loadTrace.begin(lane, name, { kind, url: url.slice(0, 200) });
    return real(input, init).then(
      (r) => {
        const len = Number(r.headers.get("content-length")) || 0;
        loadTrace.end(id, r.ok, { status: r.status, ...(len ? { kb: Math.round(len / 1024) } : {}) });
        return r;
      },
      (e) => {
        loadTrace.end(id, false, { error: String((e as Error)?.message ?? e).slice(0, 120) });
        throw e;
      },
    );
  };
  globalThis.fetch = Object.assign(traced, real) as typeof fetch;
}

let workersWired = false;
/** the workers' messages traced (once): every Worker made after it */
export function traceWorkers() {
  if (workersWired || typeof Worker === "undefined") return;
  workersWired = true;
  const Real = Worker;
  class TracedWorker extends Real {
    constructor(url: string | URL, options?: WorkerOptions) {
      super(url, options);
      const name = (options?.name || String(url).split("?")[0]!.split("/").pop() || "worker").replace(/-[0-9a-z]{8,}\.js$/, ".js");
      const asked: number[] = [];
      const post = this.postMessage.bind(this) as (m: unknown, t?: unknown) => void;
      this.postMessage = ((m: unknown, t?: unknown) => {
        asked.push(loadTrace.begin("workers", name));
        // (a page that posts without ever being answered: its oldest let go past 64, said given up)
        if (asked.length > 64) loadTrace.end(asked.shift()!, false, { note: "no answer" });
        return t === undefined ? post(m) : post(m, t);
      }) as Worker["postMessage"];
      this.addEventListener("message", () => {
        const id = asked.shift();
        if (id !== undefined) loadTrace.end(id, true);
        else loadTrace.mark("workers", `${name} (message)`);
      });
      this.addEventListener("error", () => {
        const id = asked.shift();
        if (id !== undefined) loadTrace.end(id, false, { note: "worker error" });
      });
    }
  }
  (globalThis as { Worker: typeof Worker }).Worker = TracedWorker;
}
