// The iPad itself, read from the Mac it is plugged into (kerr-mini) — what Safari's WebDriver cannot say: its apps and their
// states, every process's memory, the whole device's memory, the GPU's own allocations and load, the screen's real frame rate,
// its battery and temperature, its crash reports, Safari's open tabs. Through pymobiledevice3 (~/.venvs/pmd3; its developer
// services through the tunnel `sudo pymobiledevice3 remote tunneld`, which runs as root on kerr-mini) and Xcode's devicectl.
// Read-only: nothing here stops a process or an app (scripts/ipad.ts --clean / --kill-leftover do, opt-in — Sam's iPad is in use
// during the runs). PLAN-REGLAGES-MACHINES M2, 9 Dec 2026; docs/IPAD-TESTS.md.

export const IPAD_UDID = process.env.IPAD_UDID ?? "00008103-001915CC1A53001E";
export const PMD3 = `${process.env.HOME}/.venvs/pmd3/bin/pymobiledevice3`;
const TUNNEL = ["--tunnel", ""];
const MiB = (n?: number) => Math.round((n ?? 0) / 2 ** 20);
/** a VM page of the iPad (16 KiB) in MiB */
const PAGE_MIB = 16 / 1024;

async function once(args: string[], ms: number): Promise<string | null> {
  const p = Bun.spawn([PMD3, ...args], { stdout: "pipe", stderr: "ignore" });
  const timer = setTimeout(() => p.kill(), ms);
  try {
    const out = await new Response(p.stdout).text();
    return (await p.exited) === 0 ? out : null;
  } finally {
    clearTimeout(timer);
  }
}
/** (the DVT service takes one new connection at a time: two started together, the second failed — kerr-mini, 9 Dec 2026; a stream
 *  running beside a snapshot is fine. Its calls queued here, a stream's start too) */
let dvtQueue: Promise<unknown> = Promise.resolve();
export function dvtTurn<T>(f: () => Promise<T>): Promise<T> {
  const r = dvtQueue.then(f, f);
  dvtQueue = r.then(
    () => Bun.sleep(300),
    () => Bun.sleep(300),
  );
  return r;
}
/** A pymobiledevice3 command's stdout, or null when it fails (twice for a DVT call) or outlasts `ms`. */
export async function pmd3(args: string[], ms = 20_000): Promise<string | null> {
  if (args[1] !== "dvt") return once(args, ms);
  return dvtTurn(async () => (await once(args, ms)) ?? (await Bun.sleep(1000), once(args, ms)));
}
async function pmd3Json<T>(args: string[], ms?: number): Promise<T | null> {
  const out = await pmd3(args, ms);
  try {
    return out ? (JSON.parse(out) as T) : null;
  } catch {
    return null;
  }
}

export interface Proc {
  pid: number;
  name: string;
  /** its physical footprint, what jetsam judges [MiB] */
  footprint: number;
  /** its peak footprint so far [MiB]: lifetime max, from the kernel */
  peak: number;
  resident: number;
  compressed: number;
  cpu: number;
  /** an app's own executable (…/Bundle/Application/…/X.app/…) */
  app: boolean;
  exec: string;
}
/** Every process now, by footprint (heaviest first). */
export async function processes(): Promise<Proc[] | null> {
  const keys = ["pid", "name", "physFootprint", "memAnonPeak", "memResidentSize", "memCompressed", "cpuUsage", "execName"];
  type Row = {
    pid: number;
    name: string;
    physFootprint?: number;
    memAnonPeak?: number;
    memResidentSize?: number;
    memCompressed?: number;
    cpuUsage?: number;
    execName?: string;
  };
  const rows = await pmd3Json<Row[]>(["developer", "dvt", "sysmon", "process", "single", ...TUNNEL, ...keys.flatMap((k) => ["-k", k])]);
  if (!rows) return null;
  return rows
    .map((r) => ({
      pid: r.pid,
      name: r.name,
      footprint: MiB(r.physFootprint),
      peak: MiB(r.memAnonPeak),
      resident: MiB(r.memResidentSize),
      compressed: MiB(r.memCompressed),
      cpu: Math.round(r.cpuUsage ?? 0),
      app: /\/Bundle\/Application\/[^/]+\/[^/]+\.app\//.test(r.execName ?? ""),
      exec: r.execName ?? "",
    }))
    .sort((a, b) => b.footprint - a.footprint);
}

/** Safari's own processes in a list: the GPU process, the page processes (one a tab or a kept page), Safari itself. */
export function safariOf(ps: Proc[]) {
  return {
    gpu: ps.filter((p) => p.name === "com.apple.WebKit.GPU"),
    pages: ps.filter((p) => p.name === "com.apple.WebKit.WebContent"),
    safari: ps.filter((p) => p.name === "MobileSafari"),
    net: ps.filter((p) => p.name === "com.apple.WebKit.Networking"),
  };
}

export interface SystemMemory {
  totalMiB: number;
  /** the free pages alone (iOS keeps them low: 32 MiB seen in a flight) */
  freeMiB: number;
  /** free + inactive + purgeable + speculative pages — an estimate of what jetsam counts as available (its
   *  memorystatus_available_pages, which the syslog gives exactly near the limits; ~900 MiB at the kills seen) */
  availMiB: number;
  /** what the compressor holds (its pages) */
  compressedMiB: number;
  swapMiB: number;
  wiredMiB: number;
  cpuLoad: number;
}
/**
 * Every app of the iPad stopped (devicectl; Safari with them), but Tailscale and NordVPN (the run's way to the lab): the GPU's loss is
 * jetsam's, the device's available memory its limit, what other apps hold counting against the game. Sam's leave since the evening of
 * 9 Dec 2026 (« full control on iPad »); before, never without asking. The apps stopped, by name.
 */
export function cleanApps(): string[] {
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
  return stopped;
}

/** The whole device's memory now (sysmon system). */
export async function systemMemory(): Promise<SystemMemory | null> {
  const out = await pmd3(["developer", "dvt", "sysmon", "system", ...TUNNEL]);
  if (!out) return null;
  const v = (k: string) => Number(out.match(new RegExp(`^${k}: (\\S+)`, "m"))?.[1] ?? Number.NaN);
  return {
    totalMiB: Math.round(v("physMemSize") * PAGE_MIB),
    freeMiB: Math.round(v("vmFreeCount") * PAGE_MIB),
    availMiB: Math.round((v("vmFreeCount") + v("vmInactiveCount") + v("vmPurgeableCount") + v("vmSpeculativeCount")) * PAGE_MIB),
    compressedMiB: Math.round(v("vmCompressorPageCount") * PAGE_MIB),
    swapMiB: MiB(v("__vmSwapUsage")),
    wiredMiB: Math.round(v("vmWireCount") * PAGE_MIB),
    cpuLoad: Math.round(v("CPU_TotalLoad")),
  };
}

export interface GpuSample {
  /** the GPU's load [%] */
  util: number;
  /** what the GPU driver has allocated in system memory — the WebGPU resources live there [MiB] */
  allocMiB: number;
  inUseMiB: number;
  /** Core Animation's frames per second (the screen's composition) */
  caFps: number;
  /** the GPU's recoveries (a hang reset) since boot */
  recoveries: number;
}
const gpuOf = (j: Record<string, number>): GpuSample => ({
  util: j["Device Utilization %"] ?? 0,
  allocMiB: MiB(j["Alloc system memory"]),
  inUseMiB: MiB(j["In use system memory"]),
  caFps: j.CoreAnimationFramesPerSecond ?? 0,
  recoveries: j.recoveryCount ?? 0,
});

/** A long-running pymobiledevice3 stream, one JSON object a line, until stopped. */
export function stream(args: string[], onLine: (j: unknown) => void): { stop(): void } {
  let p: ReturnType<typeof Bun.spawn> | null = null;
  let stopped = false;
  // (started in the DVT's turn, the turn held 1.5 s while it connects)
  void dvtTurn(async () => {
    if (stopped) return;
    p = Bun.spawn([PMD3, ...args], { stdout: "pipe", stderr: "ignore" });
    void read(p.stdout as ReadableStream<Uint8Array>);
    await Bun.sleep(1500);
  });
  const read = async (out: ReadableStream<Uint8Array>) => {
    const dec = new TextDecoder();
    let buf = "";
    const reader = out.getReader();
    for (;;) {
      const { done, value: chunk } = await reader.read();
      if (done) break;
      buf += dec.decode(chunk, { stream: true });
      let i = buf.indexOf("\n");
      while (i >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (line)
          try {
            onLine(JSON.parse(line));
          } catch {}
        i = buf.indexOf("\n");
      }
    }
  };
  return {
    stop: () => {
      stopped = true;
      p?.kill();
    },
  };
}
/** The GPU's samples (~1 a second): its load, its allocations, the screen's composition rate. */
export function followGpu(on: (s: GpuSample) => void) {
  return stream(["developer", "dvt", "graphics", ...TUNNEL], (j) => on(gpuOf(j as Record<string, number>)));
}
/** The display's frame rate (~1 a second): what reaches the screen, whatever the page counts. */
export function followFps(on: (fps: number) => void) {
  return stream(["developer", "dvt", "fps", ...TUNNEL], (j) => on((j as { fps: number }).fps));
}
/** The apps' state changes (Running, Suspended, …) and the memory notifications, as they come. */
export function followApps(on: (e: { kind: string; app?: string; pid?: number; state?: string; raw: unknown }) => void) {
  return stream(["developer", "dvt", "notifications", ...TUNNEL], (j) => {
    const [kind, list] = j as [string, Record<string, unknown>[]];
    for (const x of list ?? [])
      on({
        kind: kind.replace(/:$/, ""),
        app: x.appName as string | undefined,
        pid: x.pid as number | undefined,
        state: x.state_description as string | undefined,
        raw: x,
      });
  });
}
/**
 * The iPad's system log (idevicesyslog, libimobiledevice): its memory lines — jetsam's kills, a WebKit process over its limit,
 * Safari's GPU process or a page gone — each to `on`, with jetsam's own count of the available memory when a line has it [MiB].
 */
export function followSyslog(on: (line: string, availMiB?: number) => void): { stop(): void; recent(): string[] } {
  let p: ReturnType<typeof Bun.spawn>;
  // (the last lines of WebKit, the GPU, Metal and the memory, whatever they say: a GPU process gone without a jetsam line — the 9th
  //  landing at KLAX, 10 Dec 2026: « gpuProcessExited: reason=Crash », 2.2 GiB available — read in them afterwards)
  const ring: string[] = [];
  const RING = 400;
  try {
    p = Bun.spawn(["/opt/homebrew/bin/idevicesyslog", "-u", IPAD_UDID], { stdout: "pipe", stderr: "ignore" });
  } catch {
    return { stop() {}, recent: () => [] };
  }
  void (async () => {
    const dec = new TextDecoder();
    const reader = (p.stdout as ReadableStream<Uint8Array>).getReader();
    let rest = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const ls = (rest + dec.decode(value, { stream: true })).split("\n");
      rest = ls.pop() ?? "";
      for (const l of ls) {
        // (the processes' own lines — the kernel, WebKit's, Safari's, the crash reporter's —; not the services that only relay their
        //  states, nor the sandbox's refusals, nor our own DVT reads: 400 lines of those filled 4 s, the 10th KLAX landing)
        if (
          /^\S+ +\d+ [\d:.]+ (kernel|com\.apple\.WebKit\.(GPU|WebContent)|MobileSafari|ReportCrash|osanalyticshelper)\b/.test(l) &&
          !/Sandbox|DTServiceHub|ResourceLoader|WebLoaderStrategy|NetworkResourceLoader|AudioNode|AudioParam/.test(l)
        ) {
          ring.push(l.slice(0, 400));
          if (ring.length > RING) ring.shift();
        }
        if (
          !/memorystatus: (killing process|killing_highwater|.*WebKit.*exceeded mem limit)|gpuProcessExited|WebProcessProxy::didClose/.test(
            l,
          )
        )
          continue;
        const pages = l.match(/memorystatus_available_pages:? (\d+)/);
        on(l.slice(0, 240), pages ? Math.round(Number(pages[1]) * PAGE_MIB) : undefined);
      }
    }
  })();
  return { stop: () => p.kill(), recent: () => ring.slice() };
}

/** One GPU sample now (the stream's first). */
export async function gpuNow(ms = 15_000): Promise<GpuSample | null> {
  return new Promise((done) => {
    const s = followGpu((g) => {
      s.stop();
      clearTimeout(t);
      done(g);
    });
    const t = setTimeout(() => {
      s.stop();
      done(null);
    }, ms);
  });
}

/** The battery: its temperature [°C], charge [%], charging. */
export async function battery(): Promise<{ tempC: number; charge: number; charging: boolean } | null> {
  const out = await pmd3(["diagnostics", "battery", "single"]);
  if (!out) return null;
  const n = (k: string) => Number(out.match(new RegExp(`"${k}": (-?[\\d.]+)`))?.[1] ?? Number.NaN);
  return { tempC: n("Temperature") / 100, charge: n("CurrentCapacity"), charging: /"IsCharging": (true|1)/.test(out) };
}

/** The crash reports' names (newest last) — WebKit's GPU process killed leaves ExcUserFault_com.apple.WebKit.GPU-<time>.ips. */
export async function crashReports(filter = /WebKit|Safari|jetsam|JetsamEvent/i): Promise<string[] | null> {
  const out = await pmd3(["crash", "ls"], 30_000);
  return out
    ? out
        .split("\n")
        .map((l) => l.trim())
        .filter((l) => filter.test(l))
        .sort()
    : null;
}

/** Safari's open tabs (Web Inspector): each one's id, title and address — the pages the runs leave behind among them. */
export async function tabs(): Promise<string | null> {
  return pmd3(["webinspector", "opened-tabs"], 30_000);
}

/** The apps running (their executables), from a process list. */
export function appsOf(ps: Proc[]) {
  return ps
    .filter((p) => p.app && /\.app\/[^/]+$/.test(p.exec))
    .map((p) => ({ name: p.exec.split("/").pop()!, pid: p.pid, mib: p.footprint }));
}

/** Everything at once: the iPad's state before or after a run. */
export async function deviceState() {
  const [ps, sys, gpu, bat] = await Promise.all([processes(), systemMemory(), gpuNow(), battery()]);
  return { processes: ps, system: sys, gpu, battery: bat, safari: ps ? safariOf(ps) : null, apps: ps ? appsOf(ps) : null };
}

const hms = () => new Date().toISOString().slice(11, 19);

// ——— the command line: bun scripts/ipad-device.ts state [--json] | watch [s] | tabs | crashes (on kerr-mini, or through remote.ts)
if (import.meta.main) {
  const [cmd, a1] = process.argv.slice(2);
  if (cmd === "state") {
    const s = await deviceState();
    const sys = s.system;
    console.log(
      sys
        ? `memory: ${sys.availMiB} MiB available (est.), ${sys.freeMiB} free of ${sys.totalMiB}, ${sys.compressedMiB} compressed, ${sys.swapMiB} swapped, ${sys.wiredMiB} wired; CPU ${sys.cpuLoad} %`
        : "memory: no snapshot (the tunnel: sudo pymobiledevice3 remote tunneld)",
    );
    if (s.gpu)
      console.log(
        `GPU: ${s.gpu.util} % busy, ${s.gpu.allocMiB} MiB allocated (${s.gpu.inUseMiB} in use), screen ${s.gpu.caFps} fps, ${s.gpu.recoveries} recoveries`,
      );
    if (s.battery) console.log(`battery: ${s.battery.tempC.toFixed(1)} °C, ${s.battery.charge} %${s.battery.charging ? ", charging" : ""}`);
    if (s.safari) {
      const f = (l: Proc[]) => l.map((p) => `${p.pid}:${p.footprint}`).join(" ") || "none";
      console.log(`Safari: app ${f(s.safari.safari)} · GPU process ${f(s.safari.gpu)} · pages ${f(s.safari.pages)} (pid:MiB)`);
    }
    if (s.apps) console.log(`apps running: ${s.apps.map((a) => `${a.name} ${a.pid} (${a.mib} MiB)`).join(", ") || "none"}`);
    if (s.processes) {
      console.log("heaviest processes:");
      for (const p of s.processes.slice(0, 12)) console.log(`  ${String(p.footprint).padStart(5)} MiB  ${p.pid}  ${p.name}`);
    }
    if (process.argv.includes("--json")) console.log(JSON.stringify(s));
  } else if (cmd === "watch") {
    let fps = 0;
    const f = followFps((x) => {
      fps = x;
    });
    const g = followGpu((x) => console.log(`${hms()} GPU ${x.util} % · ${x.allocMiB} MiB · screen ${fps} fps`));
    const a = followApps((e) =>
      console.log(`${hms()} ${e.kind} ${e.app ?? ""} ${e.pid ?? ""} ${e.state ?? JSON.stringify(e.raw).slice(0, 160)}`),
    );
    await Bun.sleep(Number(a1 ?? 60) * 1000);
    for (const s of [f, g, a]) s.stop();
  } else if (cmd === "tabs") console.log((await tabs()) ?? "no answer from Web Inspector");
  else if (cmd === "crashes") for (const c of (await crashReports()) ?? ["no answer"]) console.log(c);
  else {
    console.error("bun scripts/ipad-device.ts state [--json] | watch [s] | tabs | crashes");
    process.exit(2);
  }
  process.exit(0);
}
