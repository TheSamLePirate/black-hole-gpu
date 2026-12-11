// A Betaflight CLI `diff` (or `diff all`, `dump`) read into the drone's settings, and the settings written as one (PLAN-DRONE-SIM-AAA
// §4.6, DS6: « Import d'un diff Betaflight pour les rates, les PID et les filtres : le joueur retrouve son drone »). The format is
// Betaflight's CLI text (cli.c: `set <name> = <value>` lines under `# master`, `profile <n>`, `rateprofile <n>`; `diff all` lists
// every profile, then selects the active ones again at its end — « # restore original profile selection »). Read here, not run:
// no Betaflight code (DS-S2).
//
// What is taken: each setting of the drone's table that names a Betaflight setting (drone/tuning.ts `bf`), from the master section
// and the ACTIVE pid and rate profiles; `rates_type` by its lookup name; the loop from `pid_process_denom` (the gyro at 8 kHz: 1 →
// 8 kHz, 2 → 4 kHz, more → 4 kHz, the game's slowest). A diff lists only what differs from Betaflight's defaults: what it does not
// name is Betaflight's default, so a read starts from them (the airframe and the camera, not Betaflight's, are kept). Every other
// line is reported, never silently dropped: a setting the game does not model, an out-of-range value (clamped, as Betaflight's own
// validation does), a line not understood. Pure.

import { type DroneTuning, TUNING_DEFAULTS, TUNING_NUMBERS, type TuningNumberKey, clampTuning } from "./tuning";
import { RATES_TYPES, type RatesType } from "./fc/rates";

/** What a read took and what it left. */
export interface DiffRead {
  /** the settings taken (Betaflight's defaults where the diff is silent; airframe and camera as they were) */
  tuning: DroneTuning;
  /** the settings the diff named and the game took, by game key */
  taken: string[];
  /** Betaflight settings it named that the game does not model (their names) */
  unknown: string[];
  /** values out of range, clamped: `name = value → clamped` */
  clamped: string[];
  /** lines not understood (not a comment, a section, a `set`, nor a known command) */
  rejected: string[];
  /** the active profiles read (their indices) */
  pidProfile: number;
  rateProfile: number;
  /** the firmware's version line, if any (`# Betaflight / … 4.5.1 …`) */
  version: string | null;
}

const BY_BF = new Map(TUNING_NUMBERS.filter((t) => t.bf).map((t) => [t.bf!, t]));
/** the commands a diff carries besides `set` that are not settings (board, resources, features, modes…): not reported as rejected */
const COMMANDS = new Set([
  "board_name",
  "manufacturer_id",
  "mcu_id",
  "signature",
  "resource",
  "timer",
  "dma",
  "feature",
  "serial",
  "aux",
  "adjrange",
  "rxrange",
  "vtxtable",
  "vtx",
  "led",
  "color",
  "mode_color",
  "beeper",
  "beacon",
  "map",
  "mixer",
  "mmix",
  "smix",
  "servo",
  "rxfail",
  "save",
  "defaults",
  "batch",
  "osd_layout",
  "vtx_info",
  "simplified_tuning",
  "name",
]);

/** Settings read from a diff's text. Never throws: what it cannot take, it reports. */
export function readDiff(text: string, base: DroneTuning = TUNING_DEFAULTS): DiffRead {
  // (each section's `set`s: master, or a pid/rate profile by index)
  type Sets = Map<string, string>;
  const master: Sets = new Map();
  const pid = new Map<number, Sets>();
  const rate = new Map<number, Sets>();
  // (a battery profile's settings — its cells' voltages, its capacity: Betaflight's, not the game's airframe — read apart, reported)
  const other: Sets = new Map();
  let into: Sets = master;
  let pidSel = 0;
  let rateSel = 0;
  let version: string | null = null;
  const rejected: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("#")) {
      const v = /^#\s*(Betaflight\s*\/.*)$/i.exec(line);
      if (v && !version) version = v[1]!.trim();
      if (/^#\s*master\b/i.test(line)) into = master;
      continue;
    }
    const word = line.split(/\s+/, 1)[0]!.toLowerCase();
    if (word === "battery_profile") {
      into = other;
      continue;
    }
    if (word === "profile" || word === "rateprofile") {
      const n = Number.parseInt(line.slice(word.length).trim(), 10);
      if (!Number.isInteger(n) || n < 0) {
        rejected.push(line);
        continue;
      }
      const book = word === "profile" ? pid : rate;
      if (!book.has(n)) book.set(n, new Map());
      into = book.get(n)!;
      if (word === "profile") pidSel = n;
      else rateSel = n;
      continue;
    }
    if (word === "set") {
      const m = /^set\s+([a-z0-9_]+)\s*=\s*(.*)$/i.exec(line);
      if (!m) {
        rejected.push(line);
        continue;
      }
      into.set(m[1]!.toLowerCase(), m[2]!.trim());
      continue;
    }
    if (!COMMANDS.has(word)) rejected.push(line);
  }
  // (the active profiles: the last selected — `diff all` restores them at its end; a plain `diff` prints the active one only)
  const sets = new Map([...master, ...(pid.get(pidSel) ?? []), ...(rate.get(rateSel) ?? [])]);
  // (from Betaflight's defaults where the diff is silent; the airframe and the camera, not Betaflight's, as they were)
  const tuning = { ...base } as DroneTuning;
  for (const t of TUNING_NUMBERS) if (t.bf) tuning[t.key] = TUNING_DEFAULTS[t.key];
  tuning.droneRatesType = TUNING_DEFAULTS.droneRatesType;
  tuning.droneLoopKhz = TUNING_DEFAULTS.droneLoopKhz;
  const taken: string[] = [];
  const unknown: string[] = [...other.keys()];
  const clamped: string[] = [];
  for (const [name, value] of sets) {
    if (name === "rates_type") {
      const ty = value.toLowerCase() as RatesType;
      if (RATES_TYPES.includes(ty)) {
        tuning.droneRatesType = ty;
        taken.push("droneRatesType");
      } else rejected.push(`set ${name} = ${value}`);
      continue;
    }
    if (name === "pid_process_denom") {
      const d = Number.parseInt(value, 10);
      if (!Number.isInteger(d) || d < 1) {
        rejected.push(`set ${name} = ${value}`);
        continue;
      }
      tuning.droneLoopKhz = d === 1 ? "8" : "4";
      if (d > 2) clamped.push(`${name} = ${value} → 2 (4 kHz, the game's slowest loop)`);
      taken.push("droneLoopKhz");
      continue;
    }
    const t = BY_BF.get(name);
    if (!t) {
      unknown.push(name);
      continue;
    }
    const v = Number(value);
    if (!Number.isFinite(v)) {
      rejected.push(`set ${name} = ${value}`);
      continue;
    }
    const c = clampTuning(t.key, v);
    if (c !== v) clamped.push(`${name} = ${value} → ${c}`);
    tuning[t.key] = c;
    taken.push(t.key);
  }
  return { tuning, taken, unknown, clamped, rejected, pidProfile: pidSel, rateProfile: rateSel, version };
}

/**
 * The settings as a Betaflight diff (what differs from Betaflight's defaults, its sections, its lookup names), to paste into its
 * CLI: the master section (the loop, the gyro's filter), the PID profile, the rate profile. The airframe and camera are not
 * Betaflight's: written as comments, for the reader.
 */
export function writeDiff(t: DroneTuning): string {
  const lines = ["# diff — written by the game (PLAN-DRONE-SIM-AAA DS6): the drone's Betaflight settings", "", "# master"];
  const set = (name: string, v: string | number) => lines.push(`set ${name} = ${v}`);
  if (t.droneLoopKhz !== TUNING_DEFAULTS.droneLoopKhz) set("pid_process_denom", t.droneLoopKhz === "8" ? 1 : 2);
  const of = (part: (k: TuningNumberKey) => boolean) => {
    for (const x of TUNING_NUMBERS)
      if (x.bf && part(x.key) && clampTuning(x.key, t[x.key]) !== TUNING_DEFAULTS[x.key]) set(x.bf, clampTuning(x.key, t[x.key]));
  };
  of((k) => k === "droneGyroLpfHz");
  lines.push("", "profile 0", "");
  of((k) => TUNING_NUMBERS.find((x) => x.key === k)!.part !== "rates" && k !== "droneGyroLpfHz");
  lines.push("", "rateprofile 0", "");
  if (t.droneRatesType !== TUNING_DEFAULTS.droneRatesType) set("rates_type", t.droneRatesType.toUpperCase());
  of((k) => TUNING_NUMBERS.find((x) => x.key === k)!.part === "rates");
  lines.push("", "# the airframe (not Betaflight's settings: the game's)");
  for (const x of TUNING_NUMBERS) if (!x.bf) lines.push(`# ${x.key} = ${t[x.key]}`);
  return `${lines.join("\n")}\n`;
}
