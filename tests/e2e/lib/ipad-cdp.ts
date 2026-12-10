// The e2e on a real iPad (E2E_DEVICE=ipad — PLAN-REGLAGES-MACHINES M2, 9 Dec 2026, Sam: « un pilote iPad qui ouvre la page par
// WebDriver puis la conduit par CDP, pour lancer nos e2e sur l'iPad »): the same `Cdp` the tests get from Chrome (lib/cdp.ts), its
// page a tab of the iPad's Safari.
//
//  1. Safari's WebDriver (safaridriver, on the Mac the iPad is plugged into — kerr-mini) opens a session and a light page of the
//     site marked with a token (version.json?ipadcdp=<token>);
//  2. pymobiledevice3's Web Inspector bridge (`webinspector cdp`) serves that tab over the DevTools protocol; the tab is found by
//     its token and driven as Chrome's page is: Page.navigate, Runtime.evaluate, the console's events, the screenshots;
//  3. at the close, the session ended; with E2E_IPAD_KILL_LEFTOVER=1 (authorised by Sam, never by default) Safari's page processes
//     of 256 MiB or more (E2E_IPAD_KILL_LEFTOVER_MIB) stopped before the session — the pages earlier runs left alive (a closed WebDriver window keeps its page).
//
// Needs: E2E_URL (the lab's HTTPS address — WebGPU wants it: https://mac-mini-de-olivier.taile8d75d.ts.net:8443/), the tunnel
// `sudo pymobiledevice3 remote tunneld` for the memory reads. Not the iPad's: Emulation (its screen is its own, 1590 × 1106 CSS
// px at 2×), the network's emulation (offline, throttle — they throw), Fetch's interception (so E2E_EARTH_DATA is set off: the
// lab's server serves the Earth's data). Page.addScriptToEvaluateOnNewDocument is tried, and its scripts are also run on the
// current page of the same origin before each navigation (what the boot sets there — localStorage — is then in place).
// docs/IPAD-TESTS.md.
import { cleanApps, followSyslog, IPAD_UDID, processes, safariOf, systemMemory } from "../../../scripts/ipad-device";
import type { Cdp } from "./cdp";

const PMD3 = `${process.env.HOME}/.venvs/pmd3/bin/pymobiledevice3`;
const CDP_TIMEOUT_S = Number(process.env.E2E_CDP_TIMEOUT || 300);
/** Web Inspector's Network domain on (E2E_IPAD_NETWORK=1): off by default — enabled, WebKit keeps the responses' contents in the
 *  page's memory for the inspector (its own buffer — its size on the iPad not measured), the Earth's thousands of tiles among them;
 *  the A320's landing at KLAX lost Safari's GPU process with it on, 9 Dec 2026, where the same page without the bridge held (ipad.ts
 *  diag). Off: no network events (the page's errors still come by Runtime). */
const NETWORK = process.env.E2E_IPAD_NETWORK === "1";
/** Safari's memory followed through the session (E2E_IPAD_MEM=0 to leave it off): a line `ipad: MEM` every ~5 s — its GPU process, the
 *  page, the device's available memory —, the last one said with a loss, the peaks at the close. The 8th landing at KLAX (10 Dec 2026)
 *  was killed with the A320 still frozen, nothing saying which process had grown; ipad.ts diag's MEM lines, now in the e2e too. */
const MEM = process.env.E2E_IPAD_MEM !== "0";
const MEM_EVERY_MS = Number(process.env.E2E_IPAD_MEM_MS || 5000);
const say = (s: string) => console.log(`ipad: ${s}`);

async function wd(base: string, method: string, path: string, body?: unknown) {
  const r = await fetch(base + path, {
    method,
    headers: { "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  // biome-ignore lint/suspicious/noExplicitAny: WebDriver's values
  const j = (await r.json()) as { value: any };
  if (!r.ok) throw new Error(`WebDriver ${method} ${path}: ${JSON.stringify(j.value).slice(0, 300)}`);
  return j.value;
}

/** The pages earlier runs left (Safari page processes ≥ 256 MiB, E2E_IPAD_KILL_LEFTOVER_MIB) stopped — E2E_IPAD_KILL_LEFTOVER=1 only. */
async function killLeftover() {
  const ps = await processes();
  if (!ps) return say("leftover: no snapshot (the tunnel?) — nothing stopped");
  // (heavy: E2E_IPAD_KILL_LEFTOVER_MIB, 256 — Sam, 9 Dec 2026: every heavy page, not only those over 1 GiB)
  const big = safariOf(ps).pages.filter((p) => p.footprint >= Number(process.env.E2E_IPAD_KILL_LEFTOVER_MIB || 256));
  for (const p of big)
    Bun.spawnSync(["xcrun", "devicectl", "device", "process", "terminate", "--device", IPAD_UDID, "--pid", String(p.pid)], {
      stdout: "ignore",
      stderr: "ignore",
    });
  say(`leftover: ${big.map((p) => `page ${p.pid} (${p.footprint} MiB)`).join(", ") || "none heavy"} stopped`);
  if (big.length) await Bun.sleep(3000);
}

/** A WebDriver session on the iPad (the last one lingers a while: asked again for up to 2 min). */
async function session(port: number) {
  const drv = Bun.spawn(["safaridriver", "-p", String(port)], { stdout: "ignore", stderr: "ignore" });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 50; i++) {
    if (
      await fetch(`${base}/status`).then(
        (r) => r.ok,
        () => false,
      )
    )
      break;
    await Bun.sleep(100);
  }
  const caps = { capabilities: { alwaysMatch: { platformName: "iOS", "safari:deviceType": "iPad" } } };
  for (let k = 0; ; k++) {
    try {
      const s = await wd(base, "POST", "/session", caps);
      say(`session on ${s.capabilities?.["safari:deviceName"] ?? "the iPad"} (Safari ${s.capabilities?.browserVersion})`);
      return { drv, base, sid: s.sessionId as string };
    } catch (e) {
      const again = /could not be used|already paired|not paired|timed out while connecting/.test(String(e));
      if (!again || k >= 30) {
        drv.kill();
        throw e;
      }
      await Bun.sleep(k < 10 ? 1000 : 5000);
    }
  }
}

export async function launchIpad(): Promise<Cdp> {
  const site = process.env.E2E_URL;
  if (!site) throw new Error("E2E_DEVICE=ipad needs E2E_URL: the lab's HTTPS address the iPad loads (WebGPU wants HTTPS)");
  // (no Fetch interception on the iPad: the Earth's data from the lab's server)
  process.env.E2E_EARTH_DATA ??= "off";
  if (process.env.E2E_IPAD_KILL_LEFTOVER === "1") await killLeftover();
  // (E2E_IPAD_CLEAN=1: every app stopped first, Safari with them — Sam's leave, 9 Dec 2026 —; E2E_IPAD_MIN_AVAIL_MIB: then waited for
  // until the device's available memory is back to that much, 5 min at most — after a loss it comes back over minutes: 3.3 to 4.7 GiB
  // at the start of runs minutes apart, the margin of a whole landing at KLAX; the start's memory said either way)
  if (process.env.E2E_IPAD_CLEAN === "1") {
    const stopped = cleanApps();
    say(`cleaned: ${stopped.length ? stopped.join(", ") : "no app running"} stopped`);
  }
  const want = Number(process.env.E2E_IPAD_MIN_AVAIL_MIB || 0);
  // (not back after E2E_IPAD_MIN_AVAIL_WAIT_S — 480 s —: the test fails at once, saying so — the 9th, 11th and 13th KLAX landings,
  //  10 Dec 2026, went on from 3.2–3.5 GiB, the 4.3 asked, and were lost before the approach, minutes spent on a run lost before it
  //  began —; E2E_IPAD_MIN_AVAIL_GO=1 goes on anyway)
  const waitMs = Number(process.env.E2E_IPAD_MIN_AVAIL_WAIT_S || 480) * 1000;
  for (let t0 = Date.now(); ; ) {
    const m = await systemMemory().catch(() => null);
    if (!m) break;
    const short = m.availMiB < want;
    if (!short || Date.now() - t0 > waitMs) {
      say(
        `start: ${m.availMiB} MiB available (est.), ${m.freeMiB} free, ${m.compressedMiB} compressed${want ? ` — ${want} wanted` : ""}${short ? ` — not back after ${Math.round((Date.now() - t0) / 1000)} s` : ""}`,
      );
      if (short && process.env.E2E_IPAD_MIN_AVAIL_GO !== "1")
        throw new Error(
          `the iPad's memory not back: ${m.availMiB} MiB available (est.), ${want} wanted (E2E_IPAD_MIN_AVAIL_MIB) — the test not run; E2E_IPAD_MIN_AVAIL_GO=1 runs it anyway`,
        );
      break;
    }
    await Bun.sleep(10_000);
  }
  // (the iPad's system log through the session — jetsam's kills, Safari's GPU process gone —: a GPU lost in a test said with its
  // cause; the least memory jetsam counted, at the close)
  let least = Number.POSITIVE_INFINITY;
  // (Safari's GPU process killed — jetsam, or a crash —: the test fails at once with that cause, its calls under way and the next ones
  // refused; it waited minutes before on a page that had reloaded — Sam, 9 Dec 2026: « dommage les fois où le test dure hyper longtemps
  // alors qu'il a échoué dès le début »)
  let killed: string | null = null;
  // (the GPU process lost, the page lives on with a new one — the game reloaded: 2.1–2.8 GiB and the GPU at 77 % after the KLAX
  //  landings, 10 Dec 2026, the next run's memory short —: with E2E_IPAD_CLEAN=1 Safari stopped, once, 5 s on or at the close)
  let cleanedAfter = false;
  const afterLoss = () => {
    if (!killed || cleanedAfter || process.env.E2E_IPAD_CLEAN !== "1") return;
    cleanedAfter = true;
    say(`after the loss: ${cleanApps().join(", ") || "no app"} stopped`);
  };
  let onKilled: (() => void) | null = null;
  const syslog = followSyslog((line, avail) => {
    if (avail !== undefined) least = Math.min(least, avail);
    say(`SYSLOG ${line}`);
    if (
      !killed &&
      (/killing process \d+ \[com\.apple\.WebKit\.GPU\]/.test(line) ||
        /MobileSafari.*GPUProcessProxy::gpuProcessExited: reason=Crash/.test(line))
    ) {
      killed = `the iPad's GPU process was killed (${/killing process/.test(line) ? "jetsam, the device's memory" : "crash"}) — ${line.slice(0, 160)}${mem.last ? ` — last MEM ${mem.last}` : ""}`;
      say(`LOST ${killed}`);
      onKilled?.();
      // (the system log's last lines of WebKit, the GPU, Metal and the memory, 5 s on — what came after the loss too —, kept in the
      //  run's results: the cause of a GPU process gone without a jetsam line)
      const file = `remote-results/ipad-syslog-${new Date().toISOString().replace(/[:.]/g, "-")}.txt`;
      const dump = (end: boolean) =>
        void Bun.write(file, `${syslog.recent().join("\n")}\n`).then(
          () => end && say(`the system log's last WebKit/GPU/memory lines: ${file}`),
          () => {},
        );
      dump(false);
      // (Safari stopped once the log is kept — afterLoss)
      setTimeout(() => {
        dump(true);
        afterLoss();
      }, 5000);
      // (a wait that swallows the refused calls and polls on — the 10th KLAX landing's, 10 Dec 2026, 90 s after the loss —: the run
      //  ended 30 s after the loss whatever it does, its cause said)
      setTimeout(() => {
        say(`ended 30 s after the loss: ${killed}`);
        process.exit(1);
      }, 30_000).unref?.();
    }
  });
  const mem = { on: MEM, last: "", t0: Date.now(), peak: { gpu: 0, page: 0 }, least: Number.POSITIVE_INFINITY, avail: 0 };
  if (mem.on)
    void (async () => {
      for (let k = 0; mem.on; k++) {
        const t = Date.now();
        const ps = await processes().catch(() => null);
        const sm = k % 2 === 0 ? await systemMemory().catch(() => null) : null;
        if (sm) {
          mem.avail = sm.availMiB;
          mem.least = Math.min(mem.least, sm.availMiB);
        }
        if (ps && mem.on) {
          const sf = safariOf(ps);
          const gpu = Math.max(0, ...sf.gpu.map((p) => p.footprint));
          const pages = sf.pages.map((p) => p.footprint);
          const page = Math.max(0, ...pages);
          mem.peak.gpu = Math.max(mem.peak.gpu, gpu);
          mem.peak.page = Math.max(mem.peak.page, page);
          mem.last = `${Math.round((t - mem.t0) / 1000)} s: GPU process ${gpu} MiB · page ${page} MiB (${pages.join("+") || "none"}) · ${mem.avail} MiB available`;
          say(`MEM ${mem.last}`);
        }
        await Bun.sleep(Math.max(500, MEM_EVERY_MS - (Date.now() - t)));
      }
    })();
  const s = await session(4500 + Math.floor(Math.random() * 400));
  const token = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  await wd(s.base, "POST", `/session/${s.sid}/url`, { url: `${site}version.json?ipadcdp=${token}` });

  // the Web Inspector's DevTools bridge, the tab found by its token
  const port = 9400 + Math.floor(Math.random() * 400);
  const bridge = Bun.spawn([PMD3, "webinspector", "cdp", "--port", String(port)], { stdout: "ignore", stderr: "ignore" });
  type Target = { id: string; url: string; webSocketDebuggerUrl: string };
  const find = async (by: (t: Target) => boolean) => {
    for (let i = 0; i < 60; i++) {
      const l = await fetch(`http://127.0.0.1:${port}/json`)
        .then((r) => r.json() as Promise<Target[]>)
        .catch(() => [] as Target[]);
      const t = l.find(by);
      if (t) return t;
      await Bun.sleep(500);
    }
    return null;
  };
  const target = await find((t) => t.url.includes(`ipadcdp=${token}`));
  if (!target) {
    bridge.kill();
    await wd(s.base, "DELETE", `/session/${s.sid}`).catch(() => {});
    s.drv.kill();
    throw new Error("the iPad's tab never showed in Web Inspector's bridge (pymobiledevice3 webinspector cdp)");
  }
  say(`tab ${target.id} driven over CDP (bridge :${port})`);

  const errors: string[] = [];
  const listeners = new Map<string, Set<(params: Record<string, unknown>, sessionId?: string) => void>>();
  const pending = new Map<number, { ok: (v: unknown) => void; fail: (e: Error) => void; timer: Timer }>();
  const onNewDocument: string[] = [];
  let id = 0;
  let gone: string | null = null;
  let ws: WebSocket;
  const failAll = (why: string) => {
    for (const [k, p] of pending) {
      clearTimeout(p.timer);
      p.fail(new Error(why));
      pending.delete(k);
    }
  };
  onKilled = () => failAll(killed ?? "the iPad's GPU process was killed");
  const connect = async (url: string) => {
    ws = new WebSocket(url);
    await new Promise((ok, no) => {
      ws.onopen = ok;
      ws.onerror = () => no(new Error("the bridge refused the tab"));
    });
    ws.onclose = () => failAll("the iPad's DevTools connection closed");
    ws.onmessage = (m) => {
      const d = JSON.parse(String(m.data));
      if (d.method) for (const fn of listeners.get(d.method) ?? []) fn(d.params, d.sessionId);
      if (d.id) {
        const p = pending.get(d.id);
        if (p) {
          clearTimeout(p.timer);
          pending.delete(d.id);
          if (d.error) p.fail(new Error(`${d.error.message} (the iPad's bridge)`));
          else p.ok(d.result ?? d);
        }
      } else if (d.method === "Runtime.exceptionThrown")
        errors.push(d.params.exceptionDetails?.exception?.description ?? d.params.exceptionDetails?.text);
      else if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error")
        errors.push(d.params.args.map((a: { value?: unknown; description?: string }) => a.value ?? a.description).join(" "));
    };
  };
  await connect(target.webSocketDebuggerUrl);
  const raw = <T>(method: string, params: object = {}, timeoutS = CDP_TIMEOUT_S) =>
    new Promise<T>((ok, fail) => {
      if (gone) return fail(new Error(gone));
      if (killed) return fail(new Error(killed));
      const k = ++id;
      const timer = setTimeout(() => {
        pending.delete(k);
        fail(new Error(`DevTools ${method} unanswered after ${timeoutS} s on the iPad`));
      }, timeoutS * 1000);
      pending.set(k, { ok: ok as (v: unknown) => void, fail, timer });
      ws.send(JSON.stringify({ id: k, method, params }));
    });
  await raw("Runtime.enable");
  await raw("Page.enable");
  if (NETWORK) await raw("Network.enable").catch(() => {});

  const send = async <T>(method: string, params: object = {}, timeoutS?: number): Promise<T> => {
    // (the iPad's screen is its own)
    if (method.startsWith("Emulation.")) return {} as T;
    // (the Network domain left off unless asked — NETWORK above)
    if (!NETWORK && method.startsWith("Network.")) return {} as T;
    if (method === "Page.addScriptToEvaluateOnNewDocument") {
      const src = (params as { source: string }).source;
      onNewDocument.push(src);
      return raw<T>(method, params, 10).catch(() => ({ identifier: `ipad-${onNewDocument.length}` }) as T);
    }
    if (method === "Page.navigate") {
      // (the boot's scripts run on the page there now, same origin: what they set — localStorage — is in place for the next)
      for (const src of onNewDocument) await raw("Runtime.evaluate", { expression: src }, 10).catch(() => {});
    }
    return raw<T>(method, params, timeoutS);
  };
  const close = () => {
    syslog.stop();
    // (the test ended within the 5 s: Safari stopped now — the 13th KLAX landing's ended at once, the reloaded game left running,
    //  2.8 GiB, the next run's start short)
    afterLoss();
    if (mem.on) {
      mem.on = false;
      say(
        `MEM-PEAK GPU process ${mem.peak.gpu} MiB · page ${mem.peak.page} MiB · least available (sampled) ${Number.isFinite(mem.least) ? mem.least : "?"} MiB`,
      );
    }
    if (Number.isFinite(least)) say(`the iPad's available memory (jetsam's count) at least ${least} MiB`);
    if (gone) return;
    gone = "closed";
    try {
      ws.close();
    } catch {}
    bridge.kill();
    // (the window closed, the session ended — its page may live on a while: E2E_IPAD_KILL_LEFTOVER at the next launch)
    void (async () => {
      await wd(s.base, "DELETE", `/session/${s.sid}/window`).catch(() => {});
      await wd(s.base, "DELETE", `/session/${s.sid}`).catch(() => {});
      s.drv.kill();
    })();
  };
  process.on("exit", close);
  const unsupported = (what: string) => () =>
    Promise.reject(new Error(`${what}: not on the iPad (Web Inspector's bridge has no network emulation)`));
  return {
    send,
    fatal: () => killed,
    sendTo: () => Promise.reject(new Error("sendTo: no attached targets on the iPad")),
    errors,
    port,
    on: (method, fn) => {
      if (!listeners.has(method)) listeners.set(method, new Set());
      listeners.get(method)!.add(fn);
      return () => listeners.get(method)?.delete(fn);
    },
    offline: unsupported("offline"),
    throttle: unsupported("throttle"),
    quit: async () => close(),
    close,
  };
}
