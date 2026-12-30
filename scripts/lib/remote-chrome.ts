// A Chrome driven over DevTools from here, wherever it runs (kerr-cloud through an SSH tunnel): one tab of ours, opened and closed, the
// page's answers, its images, Chrome's own traces, and the card it draws with. scripts/screen-copy-cdp.ts and scripts/orbit-cdp.ts.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromeLock } from "./chrome-lock";

type Answer = { result?: Record<string, unknown>; error?: { message: string } };
type Traced = { name: string; ph: string; dur?: number };
/** the card lost, or another than the one expected: no figure after it is worth anything (the scripts leave with 3) */
export class CardError extends Error {}
export type Card = { page: string; now: string; lost: unknown };

const T0 = Date.now();
export const seconds = () => (Date.now() - T0) / 1000;
export const say = (s: string) => console.log(`${seconds().toFixed(0).padStart(4)} s  ${s}`);

export class RemoteChrome {
  private id = 0;
  private waiting = new Map<number, (m: Answer) => void>();
  private traced: Traced[] = [];
  private tracingDone: (() => void) | null = null;
  /** the page's or its GPU process's end, as Chrome says it */
  crashed: string | null = null;
  readonly cards: (Card & { when: string })[] = [];

  private constructor(
    private ws: WebSocket,
    private base: string,
    private tab: string,
    private out: string,
    private gpu: string,
  ) {
    ws.onmessage = (e) => {
      const m = JSON.parse(String(e.data)) as Answer & { id?: number; method?: string; params?: { value?: Traced[] } };
      if (m.id !== undefined) this.waiting.get(m.id)?.(m);
      else if (m.method === "Tracing.dataCollected") this.traced.push(...(m.params?.value ?? []));
      else if (m.method === "Tracing.tracingComplete") this.tracingDone?.();
      else if (m.method === "Inspector.targetCrashed") this.crashed = "the page crashed";
    };
    ws.onclose = () => (this.crashed ??= "DevTools closed");
  }

  /** `out`: where the images go; `gpu`: the card's vendor expected ("" for any) */
  static async open(port: string, out: string, gpu: string): Promise<RemoteChrome> {
    const base = `http://127.0.0.1:${port}`;
    const tab = (await (await fetch(`${base}/json/new?about:blank`, { method: "PUT" })).json()) as {
      id: string;
      webSocketDebuggerUrl: string;
    };
    const ws = new WebSocket(tab.webSocketDebuggerUrl);
    await new Promise((ok, no) => ((ws.onopen = ok), (ws.onerror = no)));
    const c = new RemoteChrome(ws, base, tab.id, out, gpu);
    await c.send("Page.enable");
    await c.send("Inspector.enable");
    await c.send("Page.bringToFront");
    await c.send("Page.addScriptToEvaluateOnNewDocument", {
      source: `try { for (const [k, v] of [["kerr.hint-seen", "1"], ["kerr.lowrate-refused", "1"], ["kerr.lang", "en"], ["kerr.intro.seen", "1"]]) localStorage.setItem(k, v); } catch {}`,
    });
    return c;
  }

  send(method: string, params: object = {}, ms = 0): Promise<Record<string, unknown>> {
    return new Promise((ok, no) => {
      const n = ++this.id;
      const late = ms ? setTimeout(() => (this.waiting.delete(n), no(new Error(`${method}: no answer in ${ms} ms`))), ms) : null;
      this.waiting.set(n, (m) => {
        this.waiting.delete(n);
        if (late) clearTimeout(late);
        m.error ? no(new Error(`${method}: ${m.error.message}`)) : ok(m.result ?? {});
      });
      this.ws.send(JSON.stringify({ id: n, method, params }));
    });
  }

  /** `ms`: a page that no longer answers throws after it (0: waited for ever) */
  async js<T>(expression: string, ms = 0): Promise<T> {
    const r = (await this.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, ms)) as {
      result?: { value?: T };
      exceptionDetails?: { text: string; exception?: { description?: string } };
    };
    if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception?.description ?? r.exceptionDetails.text).slice(0, 400));
    return r.result?.value as T;
  }

  /** Waits for a condition; what it lacked is said, and the caller goes on or not. */
  async until(what: string, cond: string, ms: number): Promise<boolean> {
    for (const t = Date.now(); Date.now() - t < ms && !this.crashed; await Bun.sleep(500))
      if (await this.js<boolean>(`!!(${cond})`, 5000).catch(() => false)) return true;
    say(`NOT MET in ${ms / 1000} s: ${what}`);
    return false;
  }

  async shot(name: string): Promise<void> {
    const r = (await this.send("Page.captureScreenshot", { format: "jpeg", quality: 85 }, 15_000)) as { data: string };
    await Bun.write(`${this.out}/${name}.jpg`, Buffer.from(r.data, "base64"));
    say(`image: ${this.out}/${name}.jpg`);
  }

  /** The game opened on a scene, its first image drawn and its loading page gone; then the settings of a measure. */
  async game(url: string, scene: string, ready: string, ms = 240_000): Promise<void> {
    await this.send("Page.navigate", { url: `${url}?e2e=1#scene=${encodeURIComponent(scene)}` });
    // (the page of a start that failed: said at once, not waited out)
    const failed = `!!document.querySelector("#error:not([hidden]) .sf-page")`;
    const up = `(${failed}) || typeof __bh !== "undefined" && __bh.renderer.firstFrameDoneAt > 0 && !document.querySelector("#loading:not(.done)") && (${ready})`;
    if (!(await this.until(`the game's start on ${scene}`, up, ms)) || (await this.js<boolean>(failed, 5000).catch(() => true))) {
      await this.shot("start-failed").catch(() => {});
      throw new Error("the game did not start");
    }
    await this.js(
      `(Object.assign(__bh.settings, { autosave: false, dynamicResolution: false, fpsCap: "off", weather: "clear", traffic: false, showFps: true }), 1)`,
    );
  }

  /** what this start asked of the game's own server, and of the others [MiB as transferred, files] */
  loads(): Promise<unknown> {
    return this.js(
      `(() => { const o = {}; for (const e of performance.getEntriesByType("resource").concat(performance.getEntriesByType("navigation"))) { const h = new URL(e.name).host, x = (o[h] ??= { files: 0, MiB: 0 }); x.files++; x.MiB += (e.transferSize || e.encodedBodySize || 0) / 1048576; } for (const x of Object.values(o)) x.MiB = +x.MiB.toFixed(1); return o; })()`,
    );
  }

  machine(): Promise<unknown> {
    return this.js(
      `(async () => ({ ua: navigator.userAgent, gpu: __bh.renderer.adapter?.description || __bh.renderer.adapter?.vendor, atlas: __bh.renderer.ship.duAtlas, copy: __bh.renderer.ship.screenCopy, ratio: devicePixelRatio, size: [innerWidth, innerHeight], isolated: crossOriginIsolated, script: document.querySelector("script[src]")?.src, version: await fetch("/version.json").then((r) => r.json()).catch(() => null) }))()`,
    );
  }

  /** The card the page draws with: throws when it is not the one expected, or lost. */
  async card(when: string): Promise<void> {
    const c = await this.js<Card>(
      `(async () => { const i = (a) => a ? [a.vendor, a.architecture, a.description].filter(Boolean).join(" ") : "none"; const a = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" }); return { page: i(__bh.renderer.adapter), now: i(a?.info), lost: __bh.renderer.lost ?? null }; })()`,
      15_000,
    );
    say(`card, ${when}: ${JSON.stringify(c)}`);
    this.cards.push({ when, ...c });
    if (c.lost || (this.gpu && (!c.page.toLowerCase().includes(this.gpu) || !c.now.toLowerCase().includes(this.gpu))))
      throw new CardError(
        `the card is not the one expected (${when}): ${JSON.stringify(c)} — stopped, no figure after this is worth anything`,
      );
  }

  /** What Chrome itself says it read back while `run` went on: how many times, how long in all [ms]. */
  async readbacks(run: () => Promise<unknown>): Promise<{ n: number; ms: number; median: number; events: number }> {
    this.traced = [];
    await this.send("Tracing.start", { transferMode: "ReportEvents", traceConfig: { includedCategories: ["gpu"] } });
    await run();
    const end = new Promise<void>((q) => (this.tracingDone = q));
    await this.send("Tracing.end");
    await end;
    const d = this.traced
      .filter((e) => e.name === "RasterImplementation::ReadbackImagePixels" && e.ph === "X")
      .map((e) => (e.dur ?? 0) / 1000);
    const all = {
      n: d.length,
      ms: d.reduce((a, b) => a + b, 0),
      median: d.sort((a, b) => a - b)[d.length >> 1] ?? 0,
      events: this.traced.length,
    };
    this.traced = [];
    return all;
  }

  async close(): Promise<void> {
    this.ws.close();
    await fetch(`${this.base}/json/close/${this.tab}`).catch(() => {});
  }
}

/** The whole chain tried on this machine before a rented one is switched on: the game's server here, a Chrome of our own. */
export async function rehearsal(
  label: string,
  o: { software?: boolean; size?: string; log?: string } = {},
): Promise<{ port: string; url: string; stop(): Promise<void> }> {
  const free = await chromeLock(`${label} (rehearsal)`);
  const dir = mkdtempSync(join(tmpdir(), "kerr-rehearse-"));
  const env = { ...process.env, PORT: "3477", NODE_ENV: "production", KERR_PARENT_PID: String(process.pid) };
  const server = Bun.spawn(["bun", "server.ts"], { env, stdout: "ignore", stderr: "inherit" });
  const chrome = Bun.spawn(
    [
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
      "--headless=new",
      "--use-mock-keychain",
      "--remote-debugging-port=19333",
      `--user-data-dir=${dir}`,
      "--no-first-run",
      `--window-size=${o.size ?? "1920,1080"}`,
      // (the processor in the card's place, never cut for being slow: a loop without an end seen as one)
      ...(o.software
        ? [
            "--enable-unsafe-webgpu",
            "--use-webgpu-adapter=swiftshader",
            "--enable-unsafe-swiftshader",
            "--ignore-gpu-blocklist",
            "--disable-gpu-watchdog",
            "--enable-logging=stderr",
          ]
        : []),
      "--mute-audio",
      "about:blank",
    ],
    // (its own words kept: a graphics process that ends says why there)
    { stdout: "ignore", stderr: o.log ? Bun.file(o.log) : "ignore" },
  );
  const stop = async () => {
    chrome.kill();
    server.kill();
    await Promise.all([chrome.exited, server.exited]);
    free();
    rmSync(dir, { recursive: true, force: true });
  };
  for (const u of ["http://127.0.0.1:19333/json/version", "http://localhost:3477/"]) {
    let up = false;
    for (let i = 0; i < 120 && !up; i++) {
      up = await fetch(u).then(
        (r) => r.ok,
        () => false,
      );
      if (!up) await Bun.sleep(250);
    }
    if (!up) {
      await stop();
      throw new Error(`rehearsal: ${u} did not answer in 30 s`);
    }
  }
  return { port: "19333", url: "http://localhost:3477/", stop };
}
