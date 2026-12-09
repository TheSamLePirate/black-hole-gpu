// The app on a real iPad, driven by Safari's own WebDriver (safaridriver, W3C) from the Mac the iPad is
// plugged into by USB — docs/IPAD-TESTS.md. Usually run there through scripts/remote.ts:
//
//   bun scripts/remote.ts run --cpu --name ipad-check -- bun scripts/ipad.ts check
//   bun scripts/remote.ts run --cpu --name ipad-flight -- bun scripts/ipad.ts flight --site Bourget --inc 52
//
//   check     the session, WebGPU, the boot, a scene flying: its frame rate, its errors, screenshots (~1 min)
//   flight    a whole return flown live: orbit → the entry autopilot → a runway, every 10 s (1 s in the last
//             400 m, 2 s on the runway), a screenshot at each phase; ends 0 stopped on the runway (~15 min)
//   settings  the app's settings, its tier and the screen, as JSON (to diff against another browser)
//   diag      the adapter (info, every WebGPU limit, features) and the app's GPU diagnostic report — the
//             last session's too when it ended unexpectedly (a crash, a lost device) —, as JSON; then,
//             with --scene <s>, that scene loaded and watched --watch <s> seconds (60), the report re-read;
//             --direct: the scene loaded at once (no title page first); --eval <js> run once it is up (e.g. "__bh.game.flyAt(43.1, 6.15, 300, 90, 120)");
//             a `window.__diagProbe = () => ({ … })` the eval sets is read at each poll, its value printed as the line's `probe`
//
//   --url <u>     the site (default: the deployed one — WebGPU wants HTTPS: a LAN http:// server has none)
//   --scene <s>   check's scene (game:artemis)      --site <name>  flight's runway (Bourget)
//   --inc <deg>   flight's orbit inclination (52: over Paris; ≥ the site's latitude)
//   --max-min <m> flight's cap (60)                 --out <dir>    the screenshots (remote-results/ipad-<time>)
//   --no-shots    no screenshots (a full-resolution one is 3180 × 2384: memory the iPad's Safari may lack)
//   the iPad's own view (scripts/ipad-device.ts, pymobiledevice3 on kerr-mini): DEVICE before/after, GPU (load, the driver's
//   allocations, the screen's fps), APP (the apps' state changes), MEM (Safari's processes, the device's available memory),
//   SYSLOG (jetsam), CRASH-NEW — --no-device, --no-mem, --no-syslog turn them off
//   --kill-leftover     Safari's heavy page processes (the pages earlier runs left) stopped first — opt-in, authorised by Sam;
//   --kill-leftover-mib <m> heavy: m MiB or more (256)
//   --leftover-wait <s> waits up to s seconds for those pages to go (240; 0: not waited)
//   --clean             every app stopped first (never without asking Sam: he uses the iPad meanwhile)
//
// Ends 0 on success, 1 otherwise; prints the page's errors as they come.
import { mkdirSync } from "node:fs";
import {
  battery,
  crashReports,
  followApps,
  followFps,
  followGpu,
  PMD3 as PMD3_PATH,
  processes,
  safariOf,
  systemMemory,
} from "./ipad-device";

const argv = process.argv.slice(2);
const cmd = argv[0];
const arg = (k: string, d: string) => {
  const i = argv.indexOf(`--${k}`);
  return i >= 0 ? argv[i + 1]! : d;
};
const URL = arg("url", "https://thesamlepirate.github.io/black-hole-gpu/");
const d = new Date();
const p2 = (n: number) => String(n).padStart(2, "0");
const stamp = `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}`;
const OUT = arg("out", `remote-results/ipad-${stamp}-${cmd}`);
const SHOTS = !argv.includes("--no-shots");
const PORT = 4700 + Math.floor(Math.random() * 100);

const t0 = Date.now();
const clock = () => {
  const s = Math.round((Date.now() - t0) / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};
const say = (s: string) => console.log(`[${clock()}] ${s}`);

// (the iPad as devicectl and libimobiledevice name it — its UDID; IPAD_UDID for another one)
const IPAD_UDID = process.env.IPAD_UDID ?? "00008103-001915CC1A53001E";
const BREW = "/opt/homebrew/bin";

/**
 * The iPad cleaned before a run (Sam, 9 Dec 2026): Safari and every installed app stopped through devicectl — the GPU loss
 * was jetsam, the device's free memory the limit, what other apps and Safari's kept windows hold counting against the game.
 * Kept: Tailscale (the run's way to the server) and NordVPN. Only with --clean (Sam uses the iPad meanwhile: 9 Dec 2026, a run stopped his T3 Code, YouTube, Notes — never by default).
 */
function cleanIpad() {
  const r = Bun.spawnSync(["xcrun", "devicectl", "device", "info", "processes", "--device", IPAD_UDID], { stderr: "ignore" });
  const stopped: string[] = [];
  for (const line of r.stdout.toString().split("\n")) {
    const m = line.match(/^(\d+)\s+(\/\S.*?)\s*$/);
    if (!m) continue;
    const path = m[2]!;
    // (an app's own executable — not its extensions —: …/Bundle/Application/<id>/<Name>.app/<exe>)
    if (!/\/Bundle\/Application\/[^/]+\/[^/]+\.app\/[^/]+$/.test(path) || /Tailscale|NordVPN/.test(path)) continue;
    Bun.spawnSync(["xcrun", "devicectl", "device", "process", "terminate", "--device", IPAD_UDID, "--pid", m[1]!], {
      stdout: "ignore",
      stderr: "ignore",
    });
    stopped.push(path.split("/").pop()!);
  }
  say(`iPad cleaned: ${stopped.length ? stopped.join(", ") : "no app running"} stopped`);
}

/**
 * The iPad's system log followed during the run (idevicesyslog, libimobiledevice on kerr-mini): jetsam's kills, the
 * processes over their memory limits, the GPU process's exits, and the device's free memory (memorystatus_available_pages,
 * pages of 16 KiB) — PLAN-REGLAGES-MACHINES M2: the loss read from the system, not guessed. --no-syslog: not followed.
 */
const sys = { lines: [] as string[], freeMin: Number.POSITIVE_INFINITY, freeLast: 0, kill: null as (() => void) | null };
function followSyslog() {
  let p: ReturnType<typeof Bun.spawn>;
  try {
    p = Bun.spawn([`${BREW}/idevicesyslog`, "-u", IPAD_UDID], { stdout: "pipe", stderr: "ignore" });
  } catch {
    say("system log: idevicesyslog missing (brew install libimobiledevice) — not followed");
    return;
  }
  sys.kill = () => p.kill();
  void (async () => {
    const dec = new TextDecoder();
    let rest = "";
    for await (const chunk of p.stdout as ReadableStream<Uint8Array>) {
      const text = rest + dec.decode(chunk);
      const ls = text.split("\n");
      rest = ls.pop() ?? "";
      for (const l of ls) {
        const free = l.match(/memorystatus_available_pages:? (\d+)/);
        if (free) {
          sys.freeLast = Number(free[1]);
          sys.freeMin = Math.min(sys.freeMin, sys.freeLast);
        }
        if (
          /memorystatus: (killing process|killing_highwater|.*WebKit.*exceeded mem limit)|gpuProcessExited|WebProcessProxy::didClose/.test(
            l,
          )
        ) {
          sys.lines.push(l.replace(/^(\w+ +\d+ [\d:.]+) /, "$1 ").slice(0, 260));
          say(`SYSLOG ${l.slice(0, 220)}`);
        }
      }
    }
  })();
}
/**
 * Safari's processes' memory sampled through the run (pymobiledevice3's sysmon over its tunnel — `sudo pymobiledevice3 remote
 * tunneld` on kerr-mini, a venv in ~/.venvs/pmd3 —, Sam 9 Dec 2026): each process's physical footprint, the figure jetsam
 * judges (the GPU process killed over its 300 MB soft limit). One snapshot ~3 s; a line MEM per sample, peaks at the end.
 * Without the tunnel: said once, nothing sampled. --no-mem: not sampled.
 */
const PMD3 = PMD3_PATH;
const mem = {
  last: "",
  peak: { gpu: 0, content: 0, safari: 0 },
  on: false,
  samples: 0,
  failed: 0,
  free: undefined as number | undefined,
  freeMin: Number.POSITIVE_INFINITY,
  swap: undefined as number | undefined,
};
/**
 * The iPad's own view of the run (scripts/ipad-device.ts — 9 Dec 2026, Sam: « l'outil parfait pour faire des e2e sur l'iPad »):
 * the GPU's load and its driver's allocations and the screen's frame rate (DVT graphics, fps — a GPU line every ~5 s), the apps'
 * state changes (an APP line each: Sam opening an app, Safari sent to the background), the iPad kept awake (a power assertion);
 * before and after, its state (DEVICE) and the crash reports new since the start (CRASH-NEW). --no-device: none of it.
 */
const dev = {
  stops: [] as { stop(): void }[],
  n: 0,
  fps: [] as number[],
  util: [] as number[],
  allocPeak: 0,
  recoveries: -1,
  crashes: null as string[] | null,
  wake: null as ReturnType<typeof Bun.spawn> | null,
};
async function deviceLine(when: string) {
  const [sm, bat, ps] = [await systemMemory(), await battery(), await processes()];
  const s = ps ? safariOf(ps) : null;
  const apps = ps ? ps.filter((p) => p.app && /\.app\/[^/]+$/.test(p.exec)).map((p) => p.exec.split("/").pop()) : [];
  say(
    `DEVICE ${when}: ${sm ? `${sm.availMiB} MiB available (est.), ${sm.freeMiB} free, ${sm.compressedMiB} compressed, ${sm.swapMiB} swapped` : "memory ?"} · ${
      bat ? `battery ${bat.tempC.toFixed(1)} °C ${bat.charge} %` : "battery ?"
    } · ${s ? `Safari pages ${s.pages.map((p) => p.footprint).join("+") || "none"} MiB, GPU process ${s.gpu.map((p) => p.footprint).join("+") || "none"} MiB` : "Safari ?"} · apps ${apps.join(", ") || "none"}`,
  );
}
async function followDevice() {
  dev.crashes = await crashReports();
  await deviceLine("before");
  dev.wake = Bun.spawn([PMD3, "power-assertion", "PreventUserIdleSystemSleep", "kerr-e2e", "3600"], {
    stdout: "ignore",
    stderr: "ignore",
  });
  let fps = 0;
  dev.stops.push(
    followFps((x) => {
      fps = x;
      dev.fps.push(x);
    }),
    followGpu((g) => {
      dev.util.push(g.util);
      dev.allocPeak = Math.max(dev.allocPeak, g.allocMiB);
      if (dev.recoveries < 0) dev.recoveries = g.recoveries;
      else if (g.recoveries > dev.recoveries) say(`GPU-RECOVERY the iPad's GPU reset (${g.recoveries} since boot)`);
      if (dev.n++ % 5 === 0) console.log(`GPU ${clock()} busy=${g.util}% alloc=${g.allocMiB} screen=${fps}fps`);
    }),
    followApps((e) => {
      if (e.app) console.log(`APP ${clock()} ${e.app} ${e.pid} ${e.state}`);
    }),
  );
}
async function endDevice() {
  for (const s of dev.stops) s.stop();
  dev.wake?.kill();
  if (dev.util.length) {
    const avg = (a: number[]) => Math.round(a.reduce((x, y) => x + y, 0) / a.length);
    const sorted = [...dev.fps].sort((a, b) => a - b);
    say(
      `GPU-PEAK the driver's allocations ${dev.allocPeak} MiB · busy ${avg(dev.util)} % on average · screen ${dev.fps.length ? `${avg(dev.fps)} fps on average, 5th percentile ${sorted[Math.floor(sorted.length * 0.05)]}` : "?"} (${dev.util.length} samples)`,
    );
  }
  await deviceLine("after");
  const now = await crashReports();
  if (now && dev.crashes) for (const c of now.filter((c) => !dev.crashes!.includes(c))) say(`CRASH-NEW ${c}`);
}
/** Safari's page processes now [MiB of physical footprint, pid], or null without the tunnel. */
async function pagesWithPids(): Promise<{ mib: number; pid: number }[] | null> {
  const ps = await processes();
  return ps ? safariOf(ps).pages.map((p) => ({ mib: p.footprint, pid: p.pid })) : null;
}
async function pagesNow(): Promise<number[] | null> {
  return (await pagesWithPids())?.map((p) => p.mib) ?? null;
}
/**
 * --kill-leftover: Safari's heavy page processes stopped before the run — the game's pages the runs before left alive (a WebDriver
 * window closed on the iPad keeps its page: 1.5–2 GiB for minutes, measured 9 Dec 2026); heavy: --kill-leftover-mib (256 — Sam,
 * 9 Dec: « arrêter toutes les pages lourdes, pas que celles de plus de 1 Go »: an 823 MiB one was left in a measure). Authorised by
 * Sam: a page process only, never an app; one of his tabs that heavy would be reloaded. Never by default.
 */
async function killLeftover() {
  const pages = await pagesWithPids();
  if (!pages) return say("kill-leftover: no snapshot (pymobiledevice3's tunnel) — nothing stopped");
  const min = Number(arg("kill-leftover-mib", "256"));
  const big = pages.filter((p) => p.mib >= min && p.pid > 0);
  for (const p of big)
    Bun.spawnSync(["xcrun", "devicectl", "device", "process", "terminate", "--device", IPAD_UDID, "--pid", String(p.pid)], {
      stdout: "ignore",
      stderr: "ignore",
    });
  say(`kill-leftover: ${big.length ? big.map((p) => `page ${p.pid} (${p.mib} MiB)`).join(", ") : `no page of ${min} MiB or more`} stopped`);
  if (big.length) await Bun.sleep(3000);
}
/**
 * Waits until no page of a run before weighs 500 MiB or more (at most --leftover-wait s, 240 by default; 0: not waited). The A/B of
 * 9 Dec 2026: the last run's game page lived on 1.5–1.8 GiB for minutes into the next run, and the kills followed its size — 7 in 9
 * with 1.4 GiB or more left, 1 in 9 under 1 GiB —, whatever was measured.
 */
async function waitLeftover() {
  const max = Number(arg("leftover-wait", "240"));
  if (!(max > 0)) return;
  const t = Date.now();
  let first: number[] | null = null;
  for (;;) {
    const pages = await pagesNow();
    if (!pages) return say("leftover: no snapshot (pymobiledevice3's tunnel) — not waited");
    first ??= pages;
    const big = pages.filter((m) => m >= 500);
    const s = Math.round((Date.now() - t) / 1000);
    if (!big.length)
      return say(`LEFTOVER none ≥ 500 MiB (pages ${pages.join("+") || "none"} MiB; at first ${first.join("+") || "none"}; waited ${s} s)`);
    if (s >= max) return say(`LEFTOVER still ${big.join("+")} MiB after ${s} s (at first ${first.join("+")}) — the run goes on with it`);
    await Bun.sleep(5000);
  }
}
function followMemory() {
  mem.on = true;
  void (async () => {
    let k = 0;
    while (mem.on) {
      const ps = await processes();
      // (the whole device's free memory every other sample — sysmon system; the syslog's memorystatus lines come only near the
      //  limits)
      const sm = k++ % 2 === 0 ? await systemMemory() : null;
      if (sm) {
        mem.free = sm.availMiB;
        mem.freeMin = Math.min(mem.freeMin, sm.availMiB);
        mem.swap = sm.swapMiB;
      }
      if (ps) {
        const s = safariOf(ps);
        const gpu = Math.max(0, ...s.gpu.map((p) => p.footprint));
        const contents = s.pages.map((p) => p.footprint);
        const content = Math.max(0, ...contents);
        const safari = Math.max(0, ...s.safari.map((p) => p.footprint));
        mem.peak.gpu = Math.max(mem.peak.gpu, gpu);
        mem.peak.content = Math.max(mem.peak.content, content);
        mem.peak.safari = Math.max(mem.peak.safari, safari);
        mem.samples++;
        mem.last = `GPU process ${gpu} MiB · page ${content} MiB (${contents.length} content process(es): ${contents.join("+")}) · Safari ${safari} MiB`;
        console.log(
          `MEM ${clock()} gpu=${gpu} content=${content} contents=${contents.join("+")} safari=${safari} avail=${mem.free ?? ""} swap=${mem.swap ?? ""}`,
        );
      } else {
        // (a first snapshot can fail while the tunnel wakes: 9 Dec 2026 — given up only after 3 failures in a row before any sample)
        if (mem.samples === 0 && ++mem.failed >= 3) {
          say("memory: no snapshot from pymobiledevice3 (its tunnel: sudo pymobiledevice3 remote tunneld on kerr-mini) — not sampled");
          mem.on = false;
        }
      }
      await Bun.sleep(2000);
    }
  })();
}
const freeMiB = (pages: number) => (Number.isFinite(pages) ? `${Math.round((pages * 16) / 1024)} MiB` : "?");

/** A WebDriver session on the iPad's Safari: its JavaScript, its URL, its screenshots. */
class IPad {
  private n = 0;
  private constructor(
    private base: string,
    private sid: string,
    private drv: ReturnType<typeof Bun.spawn>,
  ) {}

  static async open() {
    const drv = Bun.spawn(["safaridriver", "-p", String(PORT)], { stdout: "ignore", stderr: "ignore" });
    const base = `http://127.0.0.1:${PORT}`;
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
    // (the last session lingers on the iPad a while after its end: asked again for up to 2 min)
    for (let k = 0; ; k++) {
      try {
        const s = await req(base, "POST", "/session", caps);
        const c = s.capabilities ?? {};
        say(`session on ${c["safari:deviceName"] ?? "the iPad"} (Safari ${c.browserVersion}, iOS ${c["safari:platformVersion"] ?? "?"})`);
        const ipad = new IPad(base, s.sessionId, drv);
        await ipad.wd("POST", "/timeouts", { script: 60000, pageLoad: 180000 });
        return ipad;
      } catch (e) {
        // (just started, safaridriver has not yet looked the iPad over: "could not be used", no reason given)
        const early = /could not be used:\\n"/.test(String(e)) && k < 10;
        if (early) {
          await Bun.sleep(1000);
          continue;
        }
        // (and, just after a session, the iPad may call itself "not paired" for a while: asked again too)
        // (and Safari just stopped by the cleaning — devicectl —: "timed out while connecting to a Safari instance", asked again)
        if (!/already paired|not paired|timed out while connecting/.test(String(e)) || k >= 24) {
          drv.kill();
          throw e;
        }
        if (k === 0) say("the iPad still holds the last session — waiting");
        await Bun.sleep(5000);
      }
    }
  }

  wd(method: string, path: string, body?: unknown) {
    return req(this.base, method, `/session/${this.sid}${path}`, body);
  }
  // biome-ignore lint/suspicious/noExplicitAny: what the page returns, typed at the call
  js<T = any>(body: string): Promise<T> {
    return this.wd("POST", "/execute/sync", { script: body, args: [] });
  }
  /** A page load (a scene is read at the load: a new one, never a hash change). */
  async go(hash = "") {
    await this.wd("POST", "/url", { url: `${URL}${URL.includes("?") ? "&" : "?"}ipad=${Date.now()}${hash ? `#${hash}` : ""}` });
  }
  /** The app up: __bh, the scene flying, the splash lifted (and the Earth's relief, when asked). */
  async scene(relief = false, maxS = 600) {
    for (let i = 0; i < maxS; i++) {
      const s = await this.js(`const L = document.getElementById("loading");
        return { bh: !!window.__bh, piloting: !!(window.__bh && __bh.camera && __bh.camera.piloting),
          loading: L ? (L.classList.contains("done") ? "done" : (L.querySelector(".ld-stage")?.textContent || "") + " " + (L.querySelector(".ld-pct")?.textContent || "")) : "done",
          relief: window.__bh && __bh.relief ? __bh.relief("earth", 34.905, -117.884) : 0 };`).catch(() => null);
      if (s?.piloting && s.loading === "done" && (!relief || s.relief > 100)) return;
      if (i % 15 === 0 && s)
        say(`  loading: ${s.bh ? (s.loading === "done" ? (relief ? "the Earth's relief…" : "the scene…") : s.loading) : s.loading}`);
      await Bun.sleep(1000);
    }
    throw new Error(`the scene never came up (${maxS} s)`);
  }
  /** The page's errors from here on (window errors, rejections, console.error), read by errors(). */
  async watchErrors() {
    await this.js(`window.__ipad = { errors: [] };
      addEventListener("error", (e) => __ipad.errors.push(String(e.message)), true);
      addEventListener("unhandledrejection", (e) => __ipad.errors.push(String(e.reason)));
      const ce = console.error.bind(console);
      console.error = (...a) => { __ipad.errors.push("console.error: " + a.map(String).join(" ").slice(0, 300)); ce(...a); };
      return 1;`);
  }
  private seen = 0;
  async errors() {
    const all: string[] = await this.js("return window.__ipad ? __ipad.errors : []").catch(() => []);
    const fresh = all.slice(this.seen);
    this.seen = all.length;
    for (const e of fresh) say(`PAGE ERROR: ${e}`);
    return fresh;
  }
  async shot(name: string) {
    if (!SHOTS) return;
    try {
      const b64 = await this.wd("GET", "/screenshot");
      mkdirSync(OUT, { recursive: true });
      const f = `${OUT}/${String(++this.n).padStart(2, "0")}-${name}.png`;
      await Bun.write(f, Buffer.from(b64, "base64"));
      say(`  screenshot ${f}`);
    } catch (e) {
      say(`  screenshot failed: ${String(e).slice(0, 120)}`);
    }
  }
  /** The game's tab emptied then closed before the session ends — Sam, 9 Dec 2026: every run left its Safari tab open,
   *  the game still loaded in it (its memory, its GPU device) beside the next run's, on an 8 GB iPad that loses its GPU. */
  /** The session's windows closed, the session kept (leftover: what a closed window leaves). */
  async closeWindow() {
    const handles = ((await this.wd("GET", "/window/handles").catch(() => [])) as string[]) ?? [];
    for (const h of handles) {
      await this.wd("POST", "/window", { handle: h }).catch(() => {});
      await this.wd("DELETE", "/window").catch((e) => say(`close window: ${String(e).slice(0, 120)}`));
    }
  }
  async close() {
    // (each step said when it fails — Sam, 9 Dec 2026: every run left a new Safari window on the iPad)
    const step = (what: string, p: Promise<unknown>) =>
      p.then(
        (v) => v,
        (e) => say(`close: ${what} failed — ${String(e).slice(0, 160)}`),
      );
    const handles = (await step("window handles", this.wd("GET", "/window/handles"))) as string[] | undefined;
    // (no about:blank first: Safari kept the game's page in its back-forward cache, 1.5 GiB alive minutes into the next run —
    //  9 Dec 2026; the window closed, its page goes — pagehide, not persisted, releases the GPU all the same)
    // (every tab of the session's window closed — a page reloaded after a GPU loss may have opened none, but be sure)
    for (const h of handles ?? [null]) {
      if (h) await step("switch", this.wd("POST", "/window", { handle: h }));
      await step("close window", this.wd("DELETE", "/window"));
    }
    await step("end session", req(this.base, "DELETE", `/session/${this.sid}`));
    say(`closed (${handles?.length ?? "?"} window handle(s))`);
    this.drv.kill();
  }
}

async function req(base: string, method: string, path: string, body?: unknown) {
  const r = await fetch(base + path, {
    method,
    headers: { "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  // biome-ignore lint/suspicious/noExplicitAny: WebDriver's values, typed at the call
  const j = (await r.json()) as { value: any };
  if (!r.ok) throw new Error(`${method} ${path}: ${JSON.stringify(j.value).slice(0, 300)}`);
  return j.value;
}

const PERF = `let p = null; try { p = __bh.game.perf(); } catch {}
  return p && { fps: p.loopFps, render: p.renderFps, worst: p.worstLoopMs, gpuMs: p.gpuFrameMs, image: p.image, quality: p.quality, tier: p.tier && p.tier.label };`;

async function check(ipad: IPad) {
  const scene = arg("scene", "game:artemis");
  await ipad.go();
  say(`loaded ${URL}`);
  const env = await ipad.js(
    `return { gpu: !!navigator.gpu, secure: isSecureContext, lang: navigator.language, w: innerWidth, h: innerHeight, dpr: devicePixelRatio, touch: navigator.maxTouchPoints };`,
  );
  say(`env: ${JSON.stringify(env)}`);
  if (!env.gpu || !env.secure) throw new Error("no WebGPU here (navigator.gpu missing or not a secure context — HTTPS?)");
  for (let i = 0; i < 600 && !(await ipad.js("return !!(window.__bh && __bh.game)")); i++) await Bun.sleep(1000);
  say("the app is up (the title)");
  await ipad.shot("title");
  await ipad.go(`scene=${scene}`);
  await ipad.scene();
  await ipad.watchErrors();
  say(`${scene} flying, the splash lifted`);
  await Bun.sleep(3000);
  await ipad.shot(scene.replace(/[^a-z0-9]+/gi, "-"));
  const fps = await ipad.wd("POST", "/execute/async", {
    script: `const done = arguments[arguments.length - 1]; let n = 0; const t = performance.now();
      const f = () => { n++; if (performance.now() - t < 5000) requestAnimationFrame(f); else done(n / ((performance.now() - t) / 1000)); };
      requestAnimationFrame(f);`,
    args: [],
  });
  const st = await ipad.js(`const s = __bh.game.status(); return { status: s.label, altKm: s.altKm };`);
  say(`frames: ${fps.toFixed(1)} /s over 5 s · app: ${JSON.stringify(await ipad.js(PERF))} · ${JSON.stringify(st)}`);
  const errs = await ipad.errors();
  return errs.length === 0;
}

async function settings(ipad: IPad) {
  await ipad.go("scene=game:artemis");
  await ipad.scene();
  console.log(
    await ipad.js(`const o = {}; for (const [k, v] of Object.entries(__bh.settings)) if (v === null || ["number", "string", "boolean"].includes(typeof v)) o[k] = v;
      let tier = null; try { tier = __bh.game.perf().tier; } catch {}
      return JSON.stringify({ settings: o, tier, touch: navigator.maxTouchPoints, dpr: devicePixelRatio, w: innerWidth, h: innerHeight });`),
  );
  return true;
}

async function flight(ipad: IPad) {
  const { RUNWAY_LENGTH, SITES } = await import("../src/game/sites");
  const name = arg("site", "Bourget");
  const site = SITES.find((q) => q.runway && q.name.toLowerCase().includes(name.toLowerCase()));
  if (!site)
    throw new Error(
      `no runway "${name}" — ${SITES.filter((q) => q.runway)
        .map((q) => q.name)
        .join(", ")}`,
    );
  const inc = Number(arg("inc", String(Math.ceil(Math.abs(site.lat)) + 3)));
  const maxMin = Number(arg("max-min", "60"));
  await ipad.go("scene=game:artemis");
  await ipad.scene(true);
  say("Artemis flying, the splash lifted, the Earth's relief in");
  await ipad.watchErrors();
  const from = await ipad.js(`const g = __bh.game, c = __bh.camera;
    g.orbit("earth", { altKm: 400, inc: ${inc} });
    window.__ipad.msgs = [];
    const prev = c.onPilotMessage;
    c.onPilotMessage = (t) => { __ipad.msgs.push(t); prev?.(t); };
    c.entrySite = ${JSON.stringify(site)};
    c.pilot.setAuto("entry");
    const st = g.status();
    return st.label + ", " + st.altKm.toFixed(0) + " km, inc " + (st.orbit?.incDeg ?? 0).toFixed(1) + "°";`);
  say(`entry autopilot engaged to ${site.name} — from ${from}`);
  await Bun.sleep(3000);
  await ipad.shot("orbit");

  let seen = 0,
    touched = 0,
    every = 10_000,
    stopped = 0,
    lastPhase = "",
    lastAlong: number | null = null;
  for (;;) {
    await Bun.sleep(every);
    const r = await ipad.js(`const c = __bh.camera, st = __bh.game.status(), R = c.entryRun;
      const Msec = 4.925490947e-6 * __bh.settings.massSolar;
      let rwy = null; try { rwy = c.runwayView ? c.runwayView() : null; } catch {}
      let fps = null, worst = null; try { const p = __bh.game.perf(); fps = p.loopFps; worst = p.worstLoopMs; } catch {}
      return { msgs: __ipad.msgs, phase: R ? R.phase : null, label: st.label, altKm: st.altKm, vVert: st.vVert,
        warp: __bh.settings.timeSpeed * Msec, fps, worst, auto: c.pilot.auto, landed: !!c.ourLanded,
        fail: c.airFlight ? c.airFlight.failure : null,
        app: R && R.app ? { along: R.app.along, across: R.app.across, agl: R.app.agl } : null,
        rwy: rwy ? { along: rwy.along, across: rwy.across } : null };`);
    for (const m of r.msgs.slice(seen)) say(`» ${m}`);
    seen = r.msgs.length;
    await ipad.errors();
    // (no speed here: the status's is against the Earth's centre — its turning ground's 300 m/s in it)
    const where = r.app
      ? `${(r.app.along / 1000).toFixed(1)} km along, ${r.app.across.toFixed(0)} m across, ${r.app.agl.toFixed(0)} m up`
      : `${r.altKm.toFixed(1)} km up`;
    say(
      `${r.phase ?? r.auto} · ${r.label} · ${where} · ${r.vVert.toFixed(1)} m/s vertical · ×${r.warp.toFixed(0)} · ${r.fps?.toFixed(0) ?? "?"} fps (worst ${r.worst ?? "?"} ms)`,
    );
    if (!touched && r.app && r.app.agl < 400) every = 1000;
    // (the messages follow the page's language: "Touchdown" / "Toucher")
    if (!touched && r.msgs.some((m: string) => /^(Touchdown|Toucher)/.test(m))) {
      touched = Date.now();
      every = 2000;
      await ipad.shot("touchdown");
    }
    const phase = r.phase ?? (touched ? "rollout" : r.auto);
    if (phase !== lastPhase) {
      lastPhase = phase;
      await ipad.shot(phase);
    }
    if (r.fail) {
      say(`FAILED: ${r.fail}`);
      await ipad.shot("failed");
      return false;
    }
    // (stopped: by its place along the runway)
    const gs = touched && r.rwy && lastAlong !== null ? Math.abs(r.rwy.along - lastAlong) / (every / 1000) : null;
    if (touched && r.rwy)
      say(
        `  rollout: ${r.rwy.along.toFixed(0)} m past the threshold, ${r.rwy.across.toFixed(1)} m off its axis${gs === null ? "" : `, ${gs.toFixed(1)} m/s`}`,
      );
    lastAlong = r.rwy ? r.rwy.along : null;
    if (gs !== null && gs < 0.25) {
      if (++stopped >= 2) {
        const on = Math.abs(r.rwy.across) < 45 && r.rwy.along > 0 && r.rwy.along < RUNWAY_LENGTH;
        say(
          `STOPPED ${on ? "on" : "OFF"} the runway: ${r.rwy.along.toFixed(0)} m past the threshold (of ${RUNWAY_LENGTH}), ${r.rwy.across.toFixed(1)} m off its axis`,
        );
        await ipad.shot("stopped");
        return on;
      }
    } else stopped = 0;
    if (touched && Date.now() - touched > 5 * 60_000) {
      say("still rolling 5 min after the touchdown — stopped");
      return false;
    }
    if (!touched && !r.phase && r.auto !== "entry" && !r.landed) {
      say("the entry autopilot let go before the ground");
      await ipad.shot("let-go");
      return false;
    }
    if (Date.now() - t0 > maxMin * 60_000) {
      say(`over ${maxMin} min — stopped`);
      return false;
    }
  }
}

/** The adapter as Safari gives it, and the app's own GPU diagnostic (gpu-diagnostics.ts, kept in localStorage). */
const ADAPTER = `const done = arguments[arguments.length - 1];
  (async () => {
    const a = navigator.gpu && (await navigator.gpu.requestAdapter({ powerPreference: "high-performance" }));
    if (!a) return done({ adapter: null });
    const limits = {}; for (const k in a.limits) limits[k] = a.limits[k];
    const info = a.info ? { vendor: a.info.vendor, architecture: a.info.architecture, device: a.info.device, description: a.info.description } : null;
    done({ info, features: [...a.features].sort(), limits, isFallback: !!a.isFallbackAdapter,
      ua: navigator.userAgent, mem: navigator.deviceMemory ?? null, cores: navigator.hardwareConcurrency,
      screen: { w: screen.width, h: screen.height, dpr: devicePixelRatio, inner: [innerWidth, innerHeight] } });
  })().catch((e) => done({ error: String(e) }));`;
const REPORT = `const r = {}; try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.endsWith("kerr.gpu-diagnostic.v1")) r[k] = JSON.parse(localStorage.getItem(k)); } } catch {}
  let live = null; try { live = window.__bh && __bh.graphicsDiagnostic ? __bh.graphicsDiagnostic() : null; } catch (e) { live = { error: String(e) }; }
  return { stored: r, live };`;

/** The last diag's outcome — held, lost (when), invalid — for a series' summary (--repeat). */
let diagOutcome = "";

async function diag(ipad: IPad) {
  diagOutcome = "held";
  // (--direct: the scene's page loaded at once — no title page booting its own device first, then left 1.5 s later)
  const direct = argv.includes("--direct");
  // (--vram: the app's allocation hook on — `#vram` —, its total each poll, its census by label printed at the loss and the end;
  //  --until-loss: stop at the first GPU loss — no reload chain)
  const vramOn = argv.includes("--vram");
  const untilLoss = argv.includes("--until-loss");
  const sceneHash = (s: string) => `scene=${s}${vramOn ? "&vram" : ""}`;
  await ipad.go(direct ? sceneHash(arg("scene", "game:artemis")) : "");
  say(`loaded ${URL}${direct ? " (the scene at once)" : ""}`);
  // (before the app boots: the report left by the last session, untouched)
  await Bun.sleep(1500);
  const before = await ipad.js(REPORT).catch((e) => ({ error: String(e) }));
  console.log(`DIAG-STORED ${JSON.stringify(before)}`);
  const adapter = await ipad.wd("POST", "/execute/async", { script: ADAPTER, args: [] });
  console.log(`DIAG-ADAPTER ${JSON.stringify(adapter)}`);
  const scene = arg("scene", "");
  if (!scene) return true;
  if (!direct) await ipad.go(sceneHash(scene));
  const watch = Number(arg("watch", "60"));
  const t = Date.now();
  let up = false;
  let titleRetried = false;
  // biome-ignore lint/suspicious/noExplicitAny: the page's census, printed as it came
  let census: any = null;
  const printCensus = (when: string) => {
    if (!census) return;
    console.log(`DIAG-CENSUS ${when}`);
    for (const e of census as { label: string; kind: string; n: number; mib: number; peakMiB: number }[])
      console.log(`  ${e.mib.toFixed(1).padStart(8)} MiB (peak ${e.peakMiB.toFixed(1)}) ×${e.n} ${e.kind} ${e.label}`);
  };
  await ipad.watchErrors().catch(() => {});
  while (Date.now() - t < watch * 1000) {
    const s = await ipad
      .js(`const L = document.getElementById("loading"); let p = null; try { p = __bh.game.perf(); } catch {}
        let pr; try { pr = typeof window.__diagProbe === "function" ? window.__diagProbe() : undefined; } catch (e) { pr = "probe: " + String(e).slice(0, 120); }
        let d = null; try { d = __bh.graphicsDiagnostic(); } catch {} let v = null; try { v = __bh.bench.vram(); } catch {} let pend = null; try { const c = __bh.renderer.compileReport(); pend = Array.isArray(c.pending) ? c.pending.length : c.pending; } catch {}
        return { loading: L ? (L.classList.contains("done") ? "done" : (L.querySelector(".ld-stage")?.textContent || "") + " " + (L.querySelector(".ld-pct")?.textContent || "")) : "done",
          vram: v, pending: pend, frozen: !!window.__ipadFrozen, ap: (() => { try { const m = __bh.camera.jetModes; const g = __bh.camera.geoNow(); return { said: window.__ap ?? null, alt: m && m.alt, spd: m && m.spd, h: g && Math.round(g.alt) }; } catch { return null; } })(), shade: window.__bh && __bh.renderer ? __bh.renderer.shadeDispatched : null, fps: p && p.loopFps, gpuMs: p && p.gpuFrameMs, tier: p && p.tier && p.tier.label, stage: d && d.stage, status: d && d.status,
          events: d && d.events ? d.events.length : 0, last: d && d.events && d.events.length ? d.events[d.events.length - 1] : null, probe: pr };`)
      .catch((e) => ({ lost: String(e).slice(0, 200) }));
    say(`  ${JSON.stringify(s)}${sys.freeLast ? ` · iPad free ${freeMiB(sys.freeLast)}` : ""}${mem.last ? ` · ${mem.last}` : ""}`);
    if (!s || typeof s !== "object" || "lost" in s) {
      diagOutcome = "session lost";
      break;
    }
    const lostNow = s.status === "failed" || /^device-lost/.test(String(s.last?.kind ?? ""));
    if (lostNow) {
      diagOutcome = `GPU lost at ${Math.round((Date.now() - t) / 1000)} s`;
      printCensus("before the loss (the last poll's)");
      // (the last WebGPU calls the page made — `#vram` — and the loss's time on the same clock, performance.now)
      if (vramOn) {
        const o = await ipad
          .js(`let ops = null; try { ops = __bh.bench.gpuOps(); } catch {} let lostAt = null;
            try { const d = __bh.graphicsDiagnostic(); const e = d.events.find((x) => /^device-lost/.test(x.kind)); lostAt = e ? e.atMs : null; } catch {}
            return { ops, lostAt, now: Math.round(performance.now()), diagNow: (() => { try { return __bh.graphicsDiagnostic().elapsedMs; } catch { return null; } })() };`)
          .catch(() => null);
        if (o?.ops) {
          console.log(
            `DIAG-OPS the last ${o.ops.length} WebGPU calls (page clock now ${o.now} ms; the loss at ${o.lostAt} ms of the diagnostic, whose clock reads ${o.diagNow} now)`,
          );
          // (the allocations of 1 MiB or more over the whole log — their churn —, then the last calls)
          const line = (x: { at: number; op: string; size: number; label: string }) =>
            console.log(`  ${String(x.at).padStart(7)} ${x.op} ${x.size} ${x.label}`);
          console.log("DIAG-OPS allocations ≥ 1 MiB");
          for (const x of o.ops) if (/^create(Buffer|Texture)/.test(x.op) && x.size >= 1 << 20) line(x);
          // (the rare calls of the whole log — all but the frame's submissions, uniforms and tile uploads)
          console.log("DIAG-OPS rare calls");
          for (const x of o.ops)
            if (x.op !== "submit" && !/writeUniform|^orthophotos$|^earth tiles$/.test(x.label) && !/^write/.test(x.op)) line(x);
          console.log("DIAG-OPS the last 160");
          for (const x of o.ops.slice(-160)) line(x);
        }
      }
      if (untilLoss) break;
    }
    if (vramOn) census = await ipad.js("try { return __bh.bench.vramCensus(30); } catch { return null; }").catch(() => census);
    if (!up && s.loading === "done") {
      // (the scene's, not the title's — Sam, 9 Dec 2026: a page reloaded by Safari at the start, its address without the scene,
      //  showed the title and the run measured nothing; said INVALID and stopped)
      const title = await ipad.js(`const n = document.querySelector(".tt-name"); return !!(n && n.offsetParent);`).catch(() => false);
      // (once, the scene asked again: the first load after a new build is reloaded by the service worker onto the address the app
      //  had already cleaned of its scene — the title then —; a second title is the run's failure)
      if (title && !titleRetried) {
        titleRetried = true;
        say("the title screen, not the scene (the service worker's reload onto a new build?) — the scene asked again");
        await ipad.go(sceneHash(scene));
        continue;
      }
      if (title) {
        say("INVALID: the title screen is showing, not the scene (the page reloaded without its address?) — nothing measured");
        diagOutcome = "INVALID (title)";
        await ipad.shot("invalid-title");
        return false;
      }
      up = true;
      await ipad.shot(scene.replace(/[^a-z0-9]+/gi, "-"));
      // (--eval <js>: run once the scene is up — a place, a craft, a setting —, its answer printed)
      const js = arg("eval", "");
      if (js) {
        say(`  eval: ${JSON.stringify(await ipad.js(`return (${js});`).catch((e) => String(e).slice(0, 300)))}`);
        await Bun.sleep(8000);
        await ipad.shot("after-eval");
      }
    }
    await ipad.errors().catch(() => {});
    await Bun.sleep(5000);
  }
  printCensus("at the end");
  // (a write into a destroyed resource, with its caller — src/bench/vram.ts —: printed loss or not)
  const intoGone = (await ipad
    .js(`return (window.__bh?.bench?.gpuOps?.() ?? []).filter((o) => / INTO A DESTROYED /.test(o.op))`)
    .catch(() => [])) as { at: number; op: string; label: string }[];
  for (const o of intoGone.slice(0, 20)) console.log(`DIAG-DESTROYED-WRITE ${o.at} ms ${o.op} ${o.label}`);
  const after = await ipad.js(REPORT).catch((e) => ({ error: String(e) }));
  console.log(`DIAG-AFTER ${JSON.stringify(after)}`);
  return up;
}

/** When Safari gives an adapter (9 Dec 2026: none came for 8 s after a loss, the recovery gave up): on a light page of the
 *  site (version.json, no game), a sequence of asks — two in a row, one beside a live device, after its destroy, later. */
async function adapters(ipad: IPad) {
  await ipad.wd("POST", "/url", { url: `${URL}version.json?ipad=${Date.now()}` });
  const r = await ipad.wd("POST", "/execute/async", {
    script: `const done = arguments[arguments.length - 1];
      (async () => {
        const out = [];
        const ask = async (what, o) => { const t = performance.now(); let a = null, e = null;
          try { a = await navigator.gpu.requestAdapter(o); } catch (x) { e = String(x); }
          out.push({ what, ok: !!a, ms: Math.round(performance.now() - t), e }); return a; };
        const a1 = await ask("first");
        const a2 = await ask("second, the first unused");
        let d1 = null; try { d1 = await a1.requestDevice(); out.push({ what: "device from the first", ok: !!d1 }); } catch (x) { out.push({ what: "device from the first", ok: false, e: String(x) }); }
        await ask("beside a live device");
        let d2 = null; try { d2 = await a2.requestDevice(); out.push({ what: "device from the second, the first live", ok: !!d2 }); } catch (x) { out.push({ what: "device from the second", ok: false, e: String(x) }); }
        if (d1) { d1.destroy(); const i = await d1.lost; out.push({ what: "first destroyed", reason: i.reason, message: i.message }); }
        if (d2) d2.destroy();
        await ask("just after the destroy");
        let d3 = null; try { d3 = await a1.requestDevice(); out.push({ what: "device again from the used adapter", ok: !!d3 }); } catch (x) { out.push({ what: "device again from the used adapter", ok: false, e: String(x) }); }
        await new Promise((r) => setTimeout(r, 2000));
        await ask("2 s later");
        await ask("2 s later, low-power", { powerPreference: "low-power" });
        return out;
      })().then(done, (e) => done([{ error: String(e) }]));`,
    args: [],
  });
  for (const x of r) console.log(`ADAPTER ${JSON.stringify(x)}`);
  return true;
}

/**
 * What the game's page keeps once left (Sam, 9 Dec 2026: « ce que la page garde en cache après fermeture (~1,5 Go) »): the scene
 * flown --watch s (60), then the tab sent to another page of the site (Safari's back-forward cache may keep the game's), then the
 * window closed — Safari's page processes sampled every 5 s through each stage (--hold s, 90). A LEFT line a sample: every page
 * process's footprint [MiB], the game's own told apart by its pid.
 */
async function leftover(ipad: IPad) {
  const hold = Number(arg("hold", "90"));
  const pages = async () => (await processes().then((ps) => (ps ? safariOf(ps).pages : null))) ?? [];
  // (the GPU driver's allocations alongside: whether what the page frees at pagehide goes back to the GPU)
  let alloc = 0;
  const gpu = followGpu((g) => {
    alloc = g.allocMiB;
  });
  const show = async (stage: string, game: number | null) => {
    const l = await pages();
    const g = l.find((p) => p.pid === game);
    console.log(
      `LEFT ${clock()} ${stage}: the game's page ${g ? `${g.footprint} MiB` : "gone"} · GPU driver ${alloc} MiB · all pages ${l.map((p) => `${p.pid}:${p.footprint}`).join(" ") || "none"}`,
    );
    return g?.footprint ?? 0;
  };
  const before = new Set((await pages()).map((p) => p.pid));
  await ipad.go(`scene=${arg("scene", "game:artemis")}`);
  await ipad.scene();
  const ev = arg("eval", "");
  if (ev) await ipad.js(`return (${ev}, 1)`).catch((e) => say(`eval: ${e}`));
  // (the game's page: the heaviest page process — Safari keeps a small one ready beside it, 8 MiB: picked by mistake on 9 Dec)
  await Bun.sleep(10_000);
  const now = (await pages()).sort((a, b) => b.footprint - a.footprint);
  const game = (now.find((p) => !before.has(p.pid)) && now[0]?.pid) || null;
  say(`the game's page: process ${game}`);
  const watch = Number(arg("watch", "60"));
  let flying = 0;
  for (let t = 0; t < watch; t += 10) {
    flying = Math.max(flying, await show("flying", game));
    await Bun.sleep(10_000);
  }
  // (left for another page of the site: pagehide — persisted when Safari keeps it — and the game's release)
  await ipad.wd("POST", "/url", { url: `${URL}version.json?left=${Date.now()}` });
  // (the game's own word on its leaving — its GPU report, same origin: « page-left », kept in the cache or not)
  const said = await ipad
    .js(
      `try { const r = JSON.parse(localStorage.getItem("kerr.gpu-diagnostic.v1") || "{}"); return (r.events || []).filter((e) => e.kind === "page-left").slice(-1); } catch (e) { return String(e); }`,
    )
    .catch((e) => String(e));
  say(`the game at its leaving: ${JSON.stringify(said).slice(0, 240)}`);
  let cached = 0;
  for (let t = 0; t < hold; t += 5) {
    cached = await show("another page", game);
    await Bun.sleep(5000);
  }
  // (the window closed: what a closed WebDriver window leaves)
  await ipad.closeWindow();
  let closed = 0;
  for (let t = 0; t < hold; t += 5) {
    closed = await show("window closed", game);
    await Bun.sleep(5000);
  }
  say(
    `LEFT-SUMMARY the game's page: ${flying} MiB flying · ${cached} MiB ${hold} s after another page · ${closed} MiB ${hold} s after the window closed`,
  );
  gpu.stop();
  return true;
}
const COMMANDS: Record<string, (ipad: IPad) => Promise<boolean>> = { check, flight, settings, diag, adapters, leftover };
const run = COMMANDS[cmd ?? ""];
if (!run) {
  console.error("bun scripts/ipad.ts check | flight | settings [options] — see the header of scripts/ipad.ts");
  process.exit(2);
}
let ok = false;
let ipad: IPad | null = null;
try {
  if (argv.includes("--clean")) {
    cleanIpad();
    // (the apps' processes gone before a session asks Safari to start again)
    await Bun.sleep(4000);
  }
  if (!argv.includes("--no-syslog")) followSyslog();
  if (argv.includes("--kill-leftover")) await killLeftover();
  await waitLeftover();
  if (!argv.includes("--no-device")) await followDevice();
  if (!argv.includes("--no-mem")) followMemory();
  ipad = await IPad.open();
  // (--repeat <n>: n runs in the one session — Sam, 9 Dec 2026: iPadOS keeps a Safari window for every WebDriver session, closing
  //  its tab is not enough; and a GPU loss on the iPad is random, judged on a series, never on one run)
  const repeat = Math.max(1, Number(arg("repeat", "1")));
  const outcomes: string[] = [];
  for (let k = 1; k <= repeat; k++) {
    if (repeat > 1) say(`=== run ${k}/${repeat}`);
    ok = (await run(ipad)) || ok;
    if (cmd === "diag") outcomes.push(diagOutcome);
    if (k < repeat) {
      await ipad.wd("POST", "/url", { url: "about:blank" }).catch(() => {});
      await Bun.sleep(5000);
    }
  }
  if (repeat > 1) say(`DIAG-SERIES ${outcomes.map((o, i) => `${i + 1}: ${o}`).join(" · ")}`);
} catch (e) {
  say(`ERROR: ${(e as Error).message}`);
} finally {
  await ipad?.close();
  if (mem.samples)
    say(`MEM-PEAK GPU process ${mem.peak.gpu} MiB · page ${mem.peak.content} MiB · Safari ${mem.peak.safari} MiB (${mem.samples} samples)`);
  mem.on = false;
  if (Number.isFinite(mem.freeMin))
    say(
      `MEM-FREE the iPad's available memory at least ${mem.freeMin} MiB (estimate: free + inactive + purgeable pages, sysmon; jetsam's own count in the SYSLOG lines)`,
    );
  if (!argv.includes("--no-device")) await endDevice();
  if (sys.kill) {
    say(
      `SYSLOG-SUMMARY the iPad's free memory: least ${freeMiB(sys.freeMin)}, last ${freeMiB(sys.freeLast)}; ${sys.lines.length} kill/limit/exit line(s)`,
    );
    for (const l of sys.lines) console.log(`  ${l}`);
    sys.kill();
  }
}
process.exit(ok ? 0 : 1);
