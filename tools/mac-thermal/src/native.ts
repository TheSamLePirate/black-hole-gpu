// The light sources read in this process (bun:ffi) instead of three commands a sample. ioreg alone spent 208 M
// instructions listing the whole GPU node for six numbers; the same six cost under 1 M here (M1 Max, 30 Dec 2026).
// Each reader answers in its command's own words, so legacy.ts keeps one parser per source, and returns null where
// the system refuses: service.ts then runs the command.
//   gpuRegistry  ioreg -r -d 1 -l -c AGXAccelerator       IOKit's registry
//   pmset        pmset -g therm                           IOPMCopyCPUPowerStatus (public, <IOKit/pwr_mgt/IOPMLib.h>)
//   osPressure   notifyutil -g …thermalpressurelevel      notifyd's state
import { dlopen, FFIType } from "bun:ffi";
import { PRESSURE_KEY } from "./legacy.ts";

const { ptr, cstring, i32, u32, i64 } = FFIType;
// A CF object is a 64-bit reference, never a `ptr`: short strings and numbers are tagged pointers, whose value lies in
// the high bits, and a `ptr` goes through a JS number that keeps 53 of them (a crash in CFRetain).
const ref = FFIType.u64;
type Ref = bigint;
const UTF8 = 0x08000100;
const SINT64 = 4; // kCFNumberSInt64Type
const NOT_FOUND = 0xe00002f0 | 0; // kIOReturnNotFound: no CPU limit was ever published
const GPU_COUNTERS = ["Device Utilization %", "Renderer Utilization %", "Tiler Utilization %",
  "In use system memory", "Alloc system memory", "recoveryCount"];
const CPU_LIMITS = ["CPU_Speed_Limit", "CPU_Available_CPUs", "CPU_Scheduler_Limit"];

function open() {
  const cf = dlopen("/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation", {
    CFStringCreateWithCString: { args: [ref, cstring, u32], returns: ref },
    CFStringGetCString: { args: [ref, ptr, i64, u32], returns: FFIType.bool },
    CFDictionaryGetValue: { args: [ref, ref], returns: ref },
    CFNumberGetValue: { args: [ref, i64, ptr], returns: FFIType.bool },
    CFGetTypeID: { args: [ref], returns: FFIType.u64 },
    CFNumberGetTypeID: { args: [], returns: FFIType.u64 },
    CFDictionaryGetTypeID: { args: [], returns: FFIType.u64 },
    CFStringGetTypeID: { args: [], returns: FFIType.u64 },
    CFRelease: { args: [ref], returns: FFIType.void },
  }).symbols;
  const io = dlopen("/System/Library/Frameworks/IOKit.framework/IOKit", {
    IOServiceMatching: { args: [cstring], returns: ref },
    IOServiceGetMatchingService: { args: [u32, ref], returns: u32 },
    IORegistryEntryCreateCFProperty: { args: [u32, ref, ref, u32], returns: ref },
    IOPMCopyCPUPowerStatus: { args: [ptr], returns: i32 },
  }).symbols;
  const sys = dlopen("/usr/lib/libSystem.B.dylib", {
    notify_register_check: { args: [cstring, ptr], returns: u32 },
    notify_get_state: { args: [i32, ptr], returns: u32 },
  }).symbols;
  const c = (s: string) => Buffer.from(`${s}\0`);
  // (the keys: a fixed set, made once, kept for the process)
  const names = new Map<string, Ref>();
  const key = (s: string) => {
    let k = names.get(s);
    if (!k) {
      k = cf.CFStringCreateWithCString(0n, c(s), UTF8);
      if (!k) throw new Error("CFString");
      names.set(s, k);
    }
    return k;
  };
  const types = { number: cf.CFNumberGetTypeID(), dictionary: cf.CFDictionaryGetTypeID(), string: cf.CFStringGetTypeID() };
  const out = new BigInt64Array(1);
  const number = (v: Ref) =>
    v && cf.CFGetTypeID(v) === types.number && cf.CFNumberGetValue(v, SINT64, out) ? Number(out[0]) : null;
  /** `"key"=n` for each key of the dictionary that holds a number */
  const numbers = (d: Ref, keys: string[]) =>
    keys.flatMap(k => { const n = number(cf.CFDictionaryGetValue(d, key(k))); return n === null ? [] : [[k, n] as const]; });
  /** a registry property handed to `use`, then released */
  const property = <T>(entry: number, name: string, use: (v: Ref) => T): T | null => {
    const v = entry ? io.IORegistryEntryCreateCFProperty(entry, key(name), 0n, 0) : 0n;
    if (!v) return null;
    try { return use(v); } finally { cf.CFRelease(v); }
  };

  // (IOServiceGetMatchingService consumes the matching dictionary; the entry is kept for the process)
  const gpu = io.IOServiceGetMatchingService(0, io.IOServiceMatching(c("AGXAccelerator")));
  const text = Buffer.alloc(256);
  const model = property(gpu, "model", v => cf.CFGetTypeID(v) === types.string && cf.CFStringGetCString(v, text, 256, UTF8)
    ? text.toString("utf8", 0, text.indexOf(0)) : null);
  const cores = property(gpu, "gpu-core-count", number);
  const token = new Int32Array(1);
  const registered = sys.notify_register_check(c(PRESSURE_KEY), token) === 0;
  const state = new BigUint64Array(1);
  const status = new BigUint64Array(1);

  return {
    gpuRegistry(): string | null {
      const n = property(gpu, "PerformanceStatistics", v => cf.CFGetTypeID(v) === types.dictionary ? numbers(v, GPU_COUNTERS) : []);
      if (!n?.length) return null;
      return `${model ? `"model" = "${model}"\n` : ""}${cores === null ? "" : `"gpu-core-count" = ${cores}\n`}"PerformanceStatistics" = {${n.map(([k, x]) => `"${k}"=${x}`).join(",")}}\n`;
    },
    pmset(): string | null {
      status[0] = 0n;
      const code = io.IOPMCopyCPUPowerStatus(status);
      if (code === NOT_FOUND) return "Note: No CPU power status has been recorded\n";
      if (code !== 0 || !status[0]) return null;
      const d = status[0]!;
      try { return numbers(d, CPU_LIMITS).map(([k, x]) => `\t${k} \t= ${x}\n`).join(""); } finally { cf.CFRelease(d); }
    },
    osPressure(): string | null {
      return registered && sys.notify_get_state(token[0]!, state) === 0 ? `${PRESSURE_KEY} ${state[0]}\n` : null;
    },
  };
}

export type LightSource = "gpuRegistry" | "pmset" | "osPressure";
let opened: ReturnType<typeof open> | null | undefined;
/** The source's text as its command prints it, or null: ask the command. */
export function readNative(source: LightSource): string | null {
  if (opened === undefined) {
    try { opened = process.platform === "darwin" ? open() : null; } catch { opened = null; }
  }
  try { return opened?.[source]() ?? null; } catch { return null; }
}
