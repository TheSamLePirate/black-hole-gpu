// The player's drone profiles (PLAN-DRONE-SIM-AAA §4.6, DS6: « les châssis du joueur sont gardés par profil et s'exportent ou
// s'importent en JSON »): a named copy of every drone setting (drone/tuning.ts), kept in the browser (`kerr.droneProfiles`, as the
// radios' profiles are kept in `kerr.radios`), taken back into the game's settings in one go, written to and read from a JSON file.
//
// Every read is checked as a save is (game/save.ts checkSave): a profile not an object is dropped; each number brought into its
// setting's range (clamped, as Betaflight's validation); a missing or unknown setting its default, an unknown key dropped — said,
// never silent. Pure but for the storage handed in.

import { DRONE_LOOP_KHZ, DRONE_PRESET_IDS, type DroneTuning, TUNING_DEFAULTS, TUNING_NUMBER_KEYS, clampTuning } from "./tuning";
import { RATES_TYPES } from "./fc/rates";

export const PROFILES_KEY = "kerr.droneProfiles";
/** the JSON file's own name for itself and its version */
export const PROFILES_FORMAT = "kerr-drone-profiles";
export const PROFILES_VERSION = 1;
/** a name's length bounds */
export const NAME_MAX = 40;

/** Where profiles are kept (localStorage in the game; a map in tests). */
export interface ProfileStore {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
}

/** A value read as a drone's settings: each one checked, what was repaired said. Null: not an object. */
export function checkTuning(x: unknown): { tuning: DroneTuning; fixed: string[] } | null {
  if (!x || typeof x !== "object" || Array.isArray(x)) return null;
  const o = x as Record<string, unknown>;
  const fixed: string[] = [];
  const tuning = { ...TUNING_DEFAULTS } as DroneTuning;
  if (RATES_TYPES.includes(o.droneRatesType as never)) tuning.droneRatesType = o.droneRatesType as DroneTuning["droneRatesType"];
  else fixed.push("droneRatesType");
  if (DRONE_LOOP_KHZ.includes(o.droneLoopKhz as never)) tuning.droneLoopKhz = o.droneLoopKhz as DroneTuning["droneLoopKhz"];
  else fixed.push("droneLoopKhz");
  if (DRONE_PRESET_IDS.includes(o.dronePreset as never)) tuning.dronePreset = o.dronePreset as DroneTuning["dronePreset"];
  else fixed.push("dronePreset");
  for (const k of TUNING_NUMBER_KEYS) {
    const v = o[k];
    if (typeof v !== "number" || !Number.isFinite(v)) {
      fixed.push(k);
      continue;
    }
    const c = clampTuning(k, v);
    if (c !== v) fixed.push(k);
    tuning[k] = c;
  }
  for (const k of Object.keys(o))
    if (k !== "droneRatesType" && k !== "droneLoopKhz" && k !== "dronePreset" && !(TUNING_NUMBER_KEYS as readonly string[]).includes(k))
      fixed.push(k);
  return { tuning, fixed };
}

/** A profile's name, trimmed and bounded; null if empty. */
export function profileName(name: string): string | null {
  const n = String(name ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, NAME_MAX);
  return n ? n : null;
}

/** The profiles kept, each checked (a broken store reads as none). */
export function readProfiles(store: ProfileStore): Map<string, DroneTuning> {
  const out = new Map<string, DroneTuning>();
  let raw: unknown;
  try {
    raw = JSON.parse(store.getItem(PROFILES_KEY) ?? "{}");
  } catch {
    return out;
  }
  const book = (raw as { profiles?: unknown })?.profiles;
  if (!book || typeof book !== "object") return out;
  for (const [name, x] of Object.entries(book as Record<string, unknown>)) {
    const n = profileName(name);
    const c = checkTuning(x);
    if (n && c) out.set(n, c.tuning);
  }
  return out;
}

function write(store: ProfileStore, book: Map<string, DroneTuning>) {
  store.setItem(PROFILES_KEY, JSON.stringify({ v: PROFILES_VERSION, profiles: Object.fromEntries(book) }));
}

/** Keeps the settings under a name (an existing one replaced). The name kept, or null (empty). */
export function saveProfile(store: ProfileStore, name: string, t: DroneTuning): string | null {
  const n = profileName(name);
  if (!n) return null;
  const book = readProfiles(store);
  book.set(n, checkTuning(t)!.tuning);
  write(store, book);
  return n;
}

/** Forgets a profile; whether it was there. */
export function deleteProfile(store: ProfileStore, name: string): boolean {
  const book = readProfiles(store);
  const n = profileName(name);
  if (!n || !book.delete(n)) return false;
  write(store, book);
  return true;
}

/** The profiles (all, or those named) as a JSON file's text. */
export function exportProfiles(store: ProfileStore, names?: readonly string[]): string {
  const book = readProfiles(store);
  const pick = names ? [...book].filter(([n]) => names.includes(n)) : [...book];
  return JSON.stringify({ format: PROFILES_FORMAT, v: PROFILES_VERSION, profiles: Object.fromEntries(pick) }, null, 1);
}

/** A JSON file's profiles kept (one of the same name replaced): those taken, and what was wrong with the rest or repaired. */
export function importProfiles(store: ProfileStore, text: string): { imported: string[]; problems: string[] } {
  const problems: string[] = [];
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { imported: [], problems: ["not JSON"] };
  }
  const o = raw as { format?: unknown; v?: unknown; profiles?: unknown };
  if (!o || o.format !== PROFILES_FORMAT) return { imported: [], problems: ["not a drone profiles file"] };
  if (typeof o.v !== "number" || o.v > PROFILES_VERSION) return { imported: [], problems: [`version ${String(o.v)} not read`] };
  if (!o.profiles || typeof o.profiles !== "object") return { imported: [], problems: ["no profiles"] };
  const book = readProfiles(store);
  const imported: string[] = [];
  for (const [name, x] of Object.entries(o.profiles as Record<string, unknown>)) {
    const n = profileName(name);
    const c = checkTuning(x);
    if (!n || !c) {
      problems.push(`${name}: not a profile`);
      continue;
    }
    if (c.fixed.length) problems.push(`${n}: ${c.fixed.join(", ")} repaired`);
    book.set(n, c.tuning);
    imported.push(n);
  }
  write(store, book);
  return { imported, problems };
}
