// A Windows machine of the lab's heat (louis-pc — docs/THERMAL.md « Le PC Windows »): its CPU's and GPU's temperature, power, clocks,
// and whether either is throttled, read every 5 s from what is already there — Windows' own performance counters, nvidia-smi —: nothing
// installed, no driver, no service. scripts/remote-runner.ts samples it while a GPU job runs there, waits for a hot machine to cool
// before the next, and ends a job that throttles it or nears its limit; scripts/thermal.ts reads it over ssh.
//
// What it samples is written as the Macs' thermal service writes theirs (lib/thermal.ts THERMAL_LATEST, THERMAL_LOG), so that the lab's
// monitor, the dashboard and the e2e's summaries read it alike: pressure Nominal, Moderate (warm: near its limit), Heavy (throttled).
import { appendFileSync, mkdirSync, renameSync, statSync, writeFileSync } from "node:fs";
import { THERMAL_DIR, THERMAL_LATEST, THERMAL_LOG } from "./thermal";

export interface WinHeat {
  /** ms since the epoch */
  t: number;
  /** the ACPI thermal zone beside the processor [°C] (louis-pc: critical at 100) */
  cpuC: number | null;
  /** Windows' passive cooling: 100 none, less the processor slowed to cool */
  passive: number;
  /** the zone's throttle reasons (0 none) */
  why: number;
  /** the processor's performance over its nominal clock [%] (over 100: turbo) and the limit set on it (100 none) */
  perf: number | null;
  limit: number;
  /** the processor's package power [W] */
  cpuW: number | null;
  gpuC: number | null;
  gpuW: number | null;
  gpuMHz: number | null;
  gpuMaxMHz: number | null;
  gpuUtil: number | null;
  /** nvidia-smi's clocks_event_reasons.active */
  gpuWhy: number;
}

/** the processor's limit [°C]: 4 under louis-pc's critical trip; the GPU's: its maximum operating temperature */
export const CPU_STOP_C = 96;
export const GPU_STOP_C = 87;
/** warm from here: said, nothing stopped */
export const CPU_WARM_C = 92;
export const GPU_WARM_C = 84;
/** a job waits for the machine under these, COOL_MAX_MS at most */
export const CPU_COOL_C = 80;
export const GPU_COOL_C = 70;
export const COOL_MAX_MS = 5 * 60_000;
/** samples in a row over a limit before a job is ended (~5 s each): a spike is not a throttle */
export const STOP_AFTER = 3;
// (hardware slowdown, software thermal slowdown, hardware thermal slowdown, hardware power brake — not 4, the software power cap: a
// laptop's GPU at its power limit all the time, by design)
const GPU_THROTTLE = 0x08 | 0x40 | 0x80;
// (the software thermal slowdown believed of a hot GPU alone: louis-pc's raises it idle at 49 °C too, 23 Dec 2026)
const GPU_SOFT_SLOW = 0x20;
const GPU_SOFT_SLOW_C = 75;

/** The PowerShell that prints a sample a line, `n` times (0: until ended, or until what started it is gone — a job cancelled, an ssh
 *  dropped). Language-independent: the counters' CIM classes, not their translated names. */
export function samplerScript(n = 0, everyS = 4) {
  return `$ErrorActionPreference = "SilentlyContinue"; $ProgressPreference = "SilentlyContinue"
$i = 0
$up = (Get-CimInstance Win32_Process -Filter "ProcessId=$PID").ParentProcessId
while (Get-Process -Id $up) {
  $z = Get-CimInstance Win32_PerfFormattedData_Counters_ThermalZoneInformation | Sort-Object HighPrecisionTemperature -Descending | Select-Object -First 1
  $c = Get-CimInstance Win32_PerfFormattedData_Counters_ProcessorInformation -Filter "Name='_Total'"
  $e = Get-CimInstance Win32_PerfFormattedData_PowerMeterCounter_EnergyMeter -Filter "Name='RAPL_Package0_PKG'"
  $g = nvidia-smi --query-gpu=temperature.gpu,power.draw,clocks.sm,clocks.max.sm,utilization.gpu,clocks_event_reasons.active --format=csv,noheader,nounits | Select-Object -First 1
  "HEAT;{0};{1};{2};{3};{4};{5};{6};{7}" -f [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds(), $z.HighPrecisionTemperature, $z.PercentPassiveLimit, $z.ThrottleReasons, $c.PercentProcessorPerformance, $c.PercentPerformanceLimit, $e.Power, $g
  [Console]::Out.Flush()
  $i++
  if (${n} -gt 0 -and $i -ge ${n}) { break }
  Start-Sleep -Seconds ${everyS}
}`;
}

/** powershell's arguments for a script (UTF-16LE in base64: no quoting through ssh, cmd or a task). */
export const powershellArgs = (script: string) => ["-NoProfile", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")];

/** A sampler's line → the sample, null for any other line. A sensor that did not answer: null, never a zero taken as cold. */
export function parseHeat(line: string): WinHeat | null {
  const f = line.trim().split(";");
  if (f[0] !== "HEAT" || f.length < 9) return null;
  const num = (s: string | undefined) => (s === undefined || s.trim() === "" || Number.isNaN(Number(s)) ? null : Number(s));
  const g = f[8]!.split(",");
  const t = num(f[1]);
  if (t === null) return null;
  const dK = num(f[2]);
  const mW = num(f[7]);
  return {
    t,
    cpuC: dK ? Math.round(dK - 2731.5) / 10 : null,
    passive: num(f[3]) ?? 100,
    why: num(f[4]) ?? 0,
    perf: num(f[5]),
    limit: num(f[6]) ?? 100,
    cpuW: mW ? Math.round(mW / 100) / 10 : null,
    gpuC: num(g[0]),
    gpuW: num(g[1]),
    gpuMHz: num(g[2]),
    gpuMaxMHz: num(g[3]),
    gpuUtil: num(g[4]),
    gpuWhy: num(g[5]) ?? 0,
  };
}

/** What throttles the machine now, or null. */
export function throttled(h: WinHeat): string | null {
  const why: string[] = [];
  if (h.passive < 100) why.push(`Windows slows the CPU to cool it (passive limit ${h.passive} %)`);
  if (h.why !== 0) why.push(`CPU throttle reasons ${h.why}`);
  if (h.limit < 100) why.push(`CPU held at ${h.limit} % of its performance`);
  if (h.gpuWhy & GPU_THROTTLE || (h.gpuWhy & GPU_SOFT_SLOW && (h.gpuC ?? 0) >= GPU_SOFT_SLOW_C))
    why.push(`GPU slowed for its heat (0x${h.gpuWhy.toString(16)})`);
  return why.length ? why.join(", ") : null;
}

export type Verdict = { level: "ok" | "warm" | "hot" | "stop"; why: string | null };

/** The rule over a job's samples: "stop" once STOP_AFTER samples in a row are throttled or at a limit, or once the temperatures stop
 *  being read (a guard that sees nothing does not guard). */
export class HeatGuard {
  private hot = 0;
  private blind = 0;
  n = 0;
  throttledN = 0;
  cpuMaxC: number | null = null;
  gpuMaxC: number | null = null;
  cpuMaxW: number | null = null;
  gpuMaxW: number | null = null;
  readonly cpuStop: number;
  /** maxCpu: a lower limit than CPU_STOP_C, never a higher one (0: CPU_STOP_C) */
  constructor(maxCpu = 0) {
    this.cpuStop = maxCpu > 0 ? Math.min(maxCpu, CPU_STOP_C) : CPU_STOP_C;
  }
  add(h: WinHeat): Verdict {
    const max = (a: number | null, b: number | null) => (a === null ? b : b === null ? a : Math.max(a, b));
    this.n++;
    this.cpuMaxC = max(this.cpuMaxC, h.cpuC);
    this.gpuMaxC = max(this.gpuMaxC, h.gpuC);
    this.cpuMaxW = max(this.cpuMaxW, h.cpuW);
    this.gpuMaxW = max(this.gpuMaxW, h.gpuW);
    const slow = throttled(h);
    if (slow) this.throttledN++;
    const over =
      slow ??
      (h.cpuC !== null && h.cpuC >= this.cpuStop
        ? `CPU at ${h.cpuC} °C (limit ${this.cpuStop})`
        : h.gpuC !== null && h.gpuC >= GPU_STOP_C
          ? `GPU at ${h.gpuC} °C (limit ${GPU_STOP_C})`
          : null);
    this.hot = over ? this.hot + 1 : 0;
    this.blind = h.cpuC === null && h.gpuC === null ? this.blind + 1 : 0;
    if (this.hot >= STOP_AFTER) return { level: "stop", why: over };
    if (this.blind >= 2 * STOP_AFTER) return { level: "stop", why: "no temperature read any more" };
    if (over) return { level: "hot", why: over };
    if ((h.cpuC ?? 0) >= CPU_WARM_C || (h.gpuC ?? 0) >= GPU_WARM_C) return { level: "warm", why: `CPU ${h.cpuC} °C, GPU ${h.gpuC} °C` };
    return { level: "ok", why: null };
  }
  summary() {
    if (!this.n) return "heat: no sample";
    return `heat: CPU ≤ ${this.cpuMaxC ?? "?"} °C ${this.cpuMaxW ?? "?"} W, GPU ≤ ${this.gpuMaxC ?? "?"} °C ${this.gpuMaxW ?? "?"} W, ${this.throttledN ? `THROTTLED in ${this.throttledN} of ${this.n} samples` : `never throttled (${this.n} samples)`}`;
  }
}

/** Cool enough to start a job. Not read: not known cool. */
export const cool = (h: WinHeat) => h.cpuC !== null && h.gpuC !== null && h.cpuC < CPU_COOL_C && h.gpuC < GPU_COOL_C && !throttled(h);

export function heatLine(h: WinHeat) {
  const slow = throttled(h);
  return `CPU ${h.cpuC ?? "?"} °C ${h.cpuW ?? "?"} W, ${h.perf ?? "?"} % of its nominal clock · GPU ${h.gpuC ?? "?"} °C ${h.gpuW ?? "?"} W, ${h.gpuMHz ?? "?"}/${h.gpuMaxMHz ?? "?"} MHz, busy ${h.gpuUtil ?? "?"} % · ${slow ? `THROTTLED: ${slow}` : "not throttled"}`;
}

/** The sample as the thermal service's snapshot (lib/thermal.ts brief). */
export function snapshotOf(h: WinHeat) {
  const m = (value: number | null) => ({ value });
  const warm = (h.cpuC ?? 0) >= CPU_WARM_C || (h.gpuC ?? 0) >= GPU_WARM_C;
  return {
    timestamp: new Date(h.t).toISOString(),
    metrics: {
      "gpu.macmon_frequency_mhz": m(h.gpuMHz),
      "gpu.maximum_frequency_mhz": m(h.gpuMaxMHz),
      "gpu.scaled_percent": m(h.gpuUtil),
      "gpu.temperature_c": m(h.gpuC),
      "cpu.temperature_c": m(h.cpuC),
      "gpu.macmon_power_w": m(h.gpuW),
      "cpu.power_w": m(h.cpuW),
    },
    thermal: { state: null, pressure: throttled(h) ? "Heavy" : warm ? "Moderate" : "Nominal", pressureSource: "os" as const },
  };
}

/** The sample kept where the lab's tools read a machine's heat (the log turned over at 8 MiB). */
export function keepHeat(h: WinHeat) {
  try {
    mkdirSync(THERMAL_DIR, { recursive: true });
    const line = JSON.stringify(snapshotOf(h));
    writeFileSync(`${THERMAL_LATEST}.tmp`, line);
    renameSync(`${THERMAL_LATEST}.tmp`, THERMAL_LATEST);
    try {
      if (statSync(THERMAL_LOG).size > 8 * 1024 * 1024) renameSync(THERMAL_LOG, `${THERMAL_LOG}.1`);
    } catch {
      /* (none yet) */
    }
    appendFileSync(THERMAL_LOG, `${line}\n`);
  } catch {
    /* (a reader holds it: the next sample's) */
  }
}

/** A stream's lines, as they come. */
export async function* linesOf(stream: AsyncIterable<Uint8Array | string>) {
  const dec = new TextDecoder();
  let buf = "";
  for await (const c of stream) {
    buf += typeof c === "string" ? c : dec.decode(c, { stream: true });
    const ls = buf.split(/\r?\n/);
    buf = ls.pop()!;
    yield* ls;
  }
  if (buf) yield buf;
}
