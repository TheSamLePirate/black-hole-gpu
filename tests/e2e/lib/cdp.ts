// A headless Chrome over the DevTools protocol, no dependency (WebSocket is Bun's): launched with
// WebGPU on (SwiftShader on Linux), the page's exceptions and console errors collected.
// How it shows: each Mac's own choice, once (~/.kerr-lab/config.json {"chrome": "headless" | "window" | "kiosk"}:
// scripts/lib/chrome-lock.ts, labConfig) — the lab's: headless on the main Mac, full screen (kiosk: no tabs, no
// address bar) on kerr-mini, so who sits at it sees it is in use. E2E_HEADED=1 forces kiosk, E2E_HEADED=0
// headless (the remote runner's --headless). A window is to watch a test, not to measure one (its frames
// follow the display's). In kiosk the page is the screen's size at 1:1; headless or in a window, the size
// the test asked. docs/E2E.md.
// E2E_HOLD=<s>: each Chrome left open <s> seconds at its close, to see where the test left it.
import { readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromeLock, labConfig } from "../../../scripts/lib/chrome-lock";
import { CHROME, endChrome, WINDOWS } from "../../../scripts/lib/procs";

export interface Cdp {
  /** a DevTools call: its answer, or an error once Chrome is gone or `timeoutS` passed (E2E_CDP_TIMEOUT, 300 s) */
  send<T = Record<string, unknown>>(method: string, params?: object, timeoutS?: number): Promise<T>;
  /** a DevTools call on an attached target's session — a dedicated worker's (Target.setAutoAttach, flatten): PLAN-J8 J8-0 (b),
   *  the scenery worker's CPU profile */
  sendTo<T = Record<string, unknown>>(sessionId: string, method: string, params?: object, timeoutS?: number): Promise<T>;
  errors: string[];
  /** Chrome's remote debugging port (its targets listed at /json: the Service Worker's — lib/earth-cache.ts attaches it) */
  readonly port: number;
  /** a DevTools event listened to (Page.screencastFrame, Runtime.consoleAPICalled, …): the listener's removal. `sessionId`: the
   *  attached target's it came from (a dedicated worker's — Target.setAutoAttach, flatten), none for the page's own */
  on(method: string, fn: (params: Record<string, unknown>, sessionId?: string) => void): () => void;
  close(): void;
  /** a loss that ends the test, whatever waits on the page (the iPad's GPU process killed — lib/ipad-cdp.ts): its cause, or null;
   *  the waits that retry a failed call (App.waitFor) stop on it */
  fatal?(): string | null;
  /**
   * The network cut — or given back — for the page **and its Service Worker**. `Network.emulateNetworkConditions` on the
   * page's session alone leaves the worker online (another DevTools target: measured 10 Nov 2026, a tile never loaded came
   * back 200 through the worker, navigator.onLine false): an "offline" test then proved nothing of what the game does with
   * no network. The worker's targets are held attached while offline (their emulation ends with their session); one started
   * meanwhile — a reload — is cut at the next call: call it again after `load`. The count of workers cut.
   */
  offline(on: boolean): Promise<number>;
  /**
   * (CM0) A slower link for the page **and its Service Worker** — `mbps` down (and a quarter of it up), `latencyMs` added to
   * each request —, or (null) the link as it is. Same targets as `offline`: call it again after a reload. The count of workers
   * slowed.
   */
  throttle(mbps: number | null, latencyMs?: number): Promise<number>;
  /** Chrome asked to quit and given time to (its disk caches written — the shader cache of a kept profile), then closed */
  quit(): Promise<void>;
}

const requestedDisplay = process.env.E2E_HEADED;
const displays = { "1": "kiosk", "0": "headless", window: "window" } as const;
export const SHOW =
  requestedDisplay === "1" || requestedDisplay === "0" || requestedDisplay === "window"
    ? displays[requestedDisplay]
    : (labConfig().chrome ?? "headless");
const HOLD = Number(process.env.E2E_HOLD || 0);
const CDP_TIMEOUT_S = Number(process.env.E2E_CDP_TIMEOUT || 300);
const GPU =
  process.platform === "linux"
    ? [
        "--no-sandbox",
        "--enable-unsafe-webgpu",
        "--enable-features=Vulkan",
        "--use-vulkan=swiftshader",
        "--use-webgpu-adapter=swiftshader",
        // (the newer Chromes give SwiftShader's adapter only when asked so — the CI's runner image of 14 Dec 2026; headless-gpu.ts too)
        "--enable-unsafe-swiftshader",
      ]
    : ["--enable-unsafe-webgpu", "--enable-gpu", "--ignore-gpu-blocklist"];

// (every Chrome this process started and not yet closed: killed when it ends however it ends — a test that never closed
// its own, a boot that failed, a run stopped — else each stayed, headless, on the GPU for good)
const running = new Map<number, () => void>();
const killRunning = () => {
  for (const kill of running.values()) kill();
  running.clear();
};
process.on("exit", killRunning);
// (bun test — 1.3.14 — never runs the "exit" handlers: a test that failed or timed out with its Chrome open left it running,
// adopted by launchd, on the GPU for good — three found a quarter of an hour on, 2 Nov 2026. Under bun test, each file's end
// kills them too; outside it — the scripts —, bun:test is not there)
if (process.env.NODE_ENV === "test" || Bun.argv.includes("test"))
  try {
    const { afterAll } = await import("bun:test");
    afterAll(killRunning);
  } catch {
    /* (not inside a test run) */
  }
for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"] as const)
  process.on(sig, () => {
    killRunning();
    process.exit(128 + (sig === "SIGINT" ? 2 : sig === "SIGTERM" ? 15 : 1));
  });

export async function launch(
  o: {
    width?: number;
    height?: number;
    dpr?: number;
    args?: string[];
    profile?: string;
    /** full screen as the player's own: no size nor scale set on the page — the display's size at its own scale (a Retina screen's
     *  ×2). The Kerr Bench's (scripts/bench.ts, 18 Dec 2026): the lab's kiosk otherwise sets the page 1:1 */
    native?: boolean;
  } = {},
): Promise<Cdp> {
  // (E2E_DEVICE=ipad: the page a tab of the real iPad's Safari, driven over Web Inspector's DevTools bridge — lib/ipad-cdp.ts)
  if (process.env.E2E_DEVICE === "ipad") return (await import("./ipad-cdp")).launchIpad();
  const W = o.width ?? 1440,
    H = o.height ?? 900;
  // (one Chrome at a time on this machine: scripts/lib/chrome-lock.ts — waits its turn here)
  const release = await chromeLock();
  // (Windows: profiles an ended Chrome still held at their test's close, EBUSY, removed now — the lock is ours, no
  // other test Chrome runs)
  if (WINDOWS)
    for (const d of readdirSync(tmpdir()).filter((d) => /^kerr-e2e-\d+$/.test(d)))
      try {
        rmSync(join(tmpdir(), d), { recursive: true, force: true });
      } catch {
        /* (still held: the next launch's) */
      }
  const port = 9600 + Math.floor(Math.random() * 300);
  // (its own profile, removed on close: a run leaves nothing behind — they were 300 MB each; o.profile: that one, kept —
  // a second launch on it finds Chrome's caches as a returning player does)
  const profile = o.profile ?? `${tmpdir()}/kerr-e2e-${port}`;
  const dropProfile = () => {
    // (Windows lets go of an ended Chrome's files a moment after taskkill: longer retries there; a profile it still
    // holds is left in the temp folder rather than failing the test)
    if (!o.profile)
      try {
        rmSync(profile, { recursive: true, force: true, maxRetries: WINDOWS ? 20 : 5, retryDelay: WINDOWS ? 250 : 200 });
      } catch (e) {
        console.error(`e2e: the profile ${profile} not removed — ${(e as Error).message}`);
      }
  };
  const proc = Bun.spawn(
    [
      CHROME,
      // (a window asks the login keychain for its profile's key — a dialog that blocks it; headless never does.
      // Not --app=…: with it Chrome opens a second, ordinary window too — the one the tests then drove)
      ...(SHOW === "kiosk"
        ? ["--kiosk", "--use-mock-keychain"]
        : SHOW === "window"
          ? ["--use-mock-keychain", "--window-position=60,40"]
          : ["--headless=new"]),
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${profile}`,
      ...GPU,
      `--window-size=${W},${H}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--mute-audio",
      "--hide-scrollbars",
      "--disable-background-timer-throttling",
      "--disable-renderer-backgrounding",
      "--disable-backgrounding-occluded-windows",
      // (a test's own: a fake microphone playing a file, …)
      ...(o.args ?? []),
      "about:blank",
    ],
    { stdout: "ignore", stderr: "ignore" },
  );
  running.set(port, () => {
    endChrome(proc, port);
    dropProfile();
  });
  let page: { webSocketDebuggerUrl: string } | undefined;
  for (let i = 0; i < 300 && !page; i++) {
    page = await fetch(`http://127.0.0.1:${port}/json`)
      .then((r) => r.json() as Promise<{ type: string; webSocketDebuggerUrl: string }[]>)
      .then((l) => l.find((t) => t.type === "page"))
      .catch(() => undefined);
    if (!page) await Bun.sleep(100);
  }
  if (!page) {
    running.delete(port);
    proc.kill();
    dropProfile();
    release();
    throw new Error(`Chrome did not start (${CHROME})`);
  }
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((ok) => (ws.onopen = ok));
  let id = 0;
  // (every call answered, failed or timed out — a page that hangs, a Chrome that dies, never a test or a
  // campaign waiting for ever: E2E_CDP_TIMEOUT [s], 300 by default; a call may ask for more)
  const pending = new Map<number, { ok: (v: unknown) => void; fail: (e: Error) => void; timer: Timer }>();
  const failAll = (why: string) => {
    for (const [k, p] of pending) {
      clearTimeout(p.timer);
      p.fail(new Error(why));
      pending.delete(k);
    }
  };
  let gone: string | null = null;
  ws.onclose = () => failAll((gone ??= "Chrome's DevTools connection closed"));
  void proc.exited.then((code) => failAll((gone ??= `Chrome exited (code ${code})`)));
  const errors: string[] = [];
  const listeners = new Map<string, Set<(params: Record<string, unknown>, sessionId?: string) => void>>();
  /** the Service Worker's DevTools sessions held while the network is cut (offline) */
  const workers = new Map<string, WebSocket>();
  ws.onmessage = (m) => {
    const d = JSON.parse(String(m.data));
    if (d.method) for (const fn of listeners.get(d.method) ?? []) fn(d.params, d.sessionId);
    if (d.id) {
      const p = pending.get(d.id);
      if (p) {
        clearTimeout(p.timer);
        pending.delete(d.id);
        p.ok(d.result ?? d);
      }
    } else if (d.method === "Runtime.exceptionThrown")
      errors.push(d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text);
    else if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error")
      errors.push(d.params.args.map((a: { value?: unknown; description?: string }) => a.value ?? a.description).join(" "));
  };
  const send = <T>(method: string, params: object = {}, timeoutS = CDP_TIMEOUT_S, sessionId?: string) =>
    new Promise<T>((ok, fail) => {
      if (gone) return fail(new Error(gone));
      const k = ++id;
      const timer = setTimeout(() => {
        pending.delete(k);
        fail(new Error(`DevTools ${method} unanswered after ${timeoutS} s (the page hung?)`));
      }, timeoutS * 1000);
      pending.set(k, { ok: ok as (v: unknown) => void, fail, timer });
      ws.send(JSON.stringify(sessionId ? { id: k, method, params, sessionId } : { id: k, method, params }));
    });
  await send("Runtime.enable");
  await send("Page.enable");
  // (full screen — kiosk —: the page is the display's own size at 1:1, whatever size the test asked — the
  // lab's choice: a test seen on the mini fills its screen; a test that resizes the page itself mid-run, to
  // try a narrow window, still does. Headless or in a window: the size asked, 1440 × 900 by default)
  let vw = W,
    vh = H;
  if (SHOW === "kiosk") {
    // (the display's size — not the window's: kiosk goes full screen a moment after the start)
    const r = await send<{ result: { value: [number, number] } }>("Runtime.evaluate", {
      expression: "[screen.width, screen.height]",
      returnByValue: true,
    });
    const [w, h] = r.result.value;
    if (w > 0 && h > 0) [vw, vh] = [w, h];
  }
  if (!(o.native && SHOW === "kiosk"))
    await send("Emulation.setDeviceMetricsOverride", {
      width: vw,
      height: vh,
      deviceScaleFactor: SHOW === "kiosk" ? 1 : (o.dpr ?? 1),
      mobile: false,
    });
  return {
    // (a screenshot on a Chrome one sees: the e2e's banner — lib/banner.ts — hidden for it, put back after)
    send: async <T>(method: string, params?: object, timeoutS?: number) => {
      // (E2E_BANNER_SHOTS=1: the banner kept in the captures — to show who watches what it says)
      if (method !== "Page.captureScreenshot" || SHOW === "headless" || process.env.E2E_BANNER_SHOTS === "1")
        return send<T>(method, params, timeoutS);
      const vis = (v: string) =>
        send("Runtime.evaluate", {
          expression: `(() => { const b = document.getElementById("e2e-banner"); if (b) b.style.visibility = "${v}"; return 1; })()`,
        }).catch(() => {});
      await vis("hidden");
      try {
        return await send<T>(method, params, timeoutS);
      } finally {
        await vis("visible");
      }
    },
    sendTo: <T>(sessionId: string, method: string, params?: object, timeoutS?: number) =>
      send<T>(method, params ?? {}, timeoutS ?? CDP_TIMEOUT_S, sessionId),
    errors,
    port,
    on: (method, fn) => {
      if (!listeners.has(method)) listeners.set(method, new Set());
      listeners.get(method)!.add(fn);
      return () => listeners.get(method)?.delete(fn);
    },
    offline: (on: boolean) => emulate({ offline: on, latency: 0, downloadThroughput: -1, uploadThroughput: -1 }, on),
    throttle: (mbps: number | null, latencyMs = 40) =>
      emulate(
        mbps === null
          ? { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 }
          : { offline: false, latency: latencyMs, downloadThroughput: (mbps * 1e6) / 8, uploadThroughput: (mbps * 1e6) / 32 },
        mbps !== null,
      ),
    quit: async () => {
      // (Windows ends a Chrome with taskkill /F: its GPU disk cache never written — a kept profile's second launch met
      // none of its compiles. Browser.close on the browser's own endpoint, its exit awaited, then the usual close)
      try {
        const v = (await (await fetch(`http://127.0.0.1:${port}/json/version`)).json()) as { webSocketDebuggerUrl: string };
        const b = new WebSocket(v.webSocketDebuggerUrl);
        await new Promise((ok) => (b.onopen = ok));
        b.send(JSON.stringify({ id: 1, method: "Browser.close" }));
        await Promise.race([proc.exited, Bun.sleep(30_000)]);
      } catch {
        /* (gone already) */
      }
      close();
    },
    close: () => close(),
  };
  /** network conditions on the page's session and every Service Worker's target (held attached while `hold`) */
  async function emulate(conditions: object, hold: boolean): Promise<number> {
    await send("Network.emulateNetworkConditions", conditions);
    for (const w of workers.values()) w.close();
    workers.clear();
    if (!hold) return 0;
    const targets = await fetch(`http://127.0.0.1:${port}/json`)
      .then((r) => r.json() as Promise<{ id: string; type: string; webSocketDebuggerUrl: string }[]>)
      .catch(() => []);
    for (const t of targets.filter((t) => t.type === "service_worker")) {
      const w = new WebSocket(t.webSocketDebuggerUrl);
      await new Promise((ok, no) => {
        w.onopen = ok;
        w.onerror = () => no(new Error("the Service Worker's DevTools target refused"));
      });
      const done = new Promise<void>((ok) => {
        w.onmessage = (m) => {
          if (JSON.parse(String(m.data)).id === 2) ok();
        };
      });
      w.send(JSON.stringify({ id: 1, method: "Network.enable" }));
      w.send(JSON.stringify({ id: 2, method: "Network.emulateNetworkConditions", params: conditions }));
      await Promise.race([done, Bun.sleep(5000)]);
      workers.set(t.id, w);
    }
    return workers.size;
  }
  function close() {
    for (const w of workers.values()) w.close();
    if (HOLD) Bun.sleepSync(HOLD * 1000);
    gone ??= "closed";
    running.delete(port);
    ws.close();
    endChrome(proc, port);
    dropProfile();
    release();
  }
}
