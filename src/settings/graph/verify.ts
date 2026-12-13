/**
 * Settings Graph & Formal Verifier (Pilier 3 — docs/VERIFICATION-FORMELLE.md).
 *
 * Guarantees that EVERY key in `src/settings.ts` (401 keys) has an explicit,
 * grounded UI destination (Player Settings, Lab, Dedicated UI panel, or
 * explicitly justified internal state), valid bounds/types, real consumers in
 * the codebase, and zero silent drift.
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { defaultSettings, QUALITY, SETTING_KIND, type SettingKind, type Settings } from "../../settings";
import { GROUP_SWITCH, SCHEMA, SCHEMA_BY_KEY, WEATHER_CONTROLS, type ControlDef } from "../../ui/schema";
import { LAB_ONLY, PLAYER_MENU, playerKeys } from "../../ui/settings/menu";

export type SettingDestination = "player-settings" | "lab" | "dedicated-ui" | "internal-state";

export interface DedicatedUiEntry {
  key: keyof Settings;
  surface: string;
  file: string;
  note: string;
}

export interface InternalStateEntry {
  key: keyof Settings;
  reason: string;
}

/**
 * Settings intentionally controlled by a dedicated UI surface rather than a generic Lab/Settings row.
 * Each entry is grounded against its real source file on disk (SET-5).
 */
export const DEDICATED_UI_SETTINGS: DedicatedUiEntry[] = [
  {
    key: "quality",
    surface: "Player Settings (@quality preset row)",
    file: "src/ui/settings/menu.ts",
    note: "Top preset selector in Graphics tab",
  },
  { key: "weather", surface: "Weather Panel", file: "src/ui/weatherpanel.ts", note: "Dedicated weather preset & real-METAR panel" },
  { key: "voyageBy", surface: "Camera Panel (Voyage tab)", file: "src/ui/camerapanel.ts", note: "Voyage parameter mode selector" },
  { key: "voyageBeta", surface: "Camera Panel (Voyage tab)", file: "src/ui/camerapanel.ts", note: "Voyage peak speed [c]" },
  { key: "voyageSeconds", surface: "Camera Panel (Voyage tab)", file: "src/ui/camerapanel.ts", note: "Voyage duration [s]" },
  { key: "voyageG", surface: "Camera Panel (Voyage tab)", file: "src/ui/camerapanel.ts", note: "Voyage proper acceleration [g]" },
  { key: "voyageWall", surface: "Camera Panel (Voyage tab)", file: "src/ui/camerapanel.ts", note: "Voyage playback length [s]" },
  { key: "voyageWho", surface: "Camera Panel (Voyage tab)", file: "src/ui/camerapanel.ts", note: "Voyage observer/ship frame" },
  { key: "subjectView", surface: "Camera Panel", file: "src/ui/camerapanel.ts", note: "Spectator / subject camera view selector" },
  { key: "issView", surface: "Camera Panel / ISS Live", file: "src/ui/camerapanel.ts", note: "ISS live camera feed selector" },
  {
    key: "cockpitPages",
    surface: "F-35 Panoramic Cockpit Display",
    file: "src/ui/cockpitscreens.ts",
    note: "Persisted 8-portal PCD page assignment",
  },
];

/**
 * Keys in `Settings` that are NOT user-facing settings (explicitly justified internal/legacy state).
 */
export const INTERNAL_STATE_SETTINGS: InternalStateEntry[] = [
  { key: "flowPeriod", reason: "Legacy GPU clock wrap period (commented 'no longer a setting' in src/settings.ts)" },
];

export type SettingInvariantId =
  | "SET-1:EXHAUSTIVE-UI-COVERAGE"
  | "SET-2:KIND-AND-SCHEMA-INTEGRITY"
  | "SET-3:DEFAULT-BOUNDS-AND-TYPES"
  | "SET-4:REAL-CODEBASE-CONSUMERS"
  | "SET-5:DEDICATED-UI-GROUNDING"
  | "SET-6:TARS-AND-PRESET-REACHABILITY";

export interface SettingViolation {
  id: string;
  invariant: SettingInvariantId;
  severity: "error" | "warn";
  key?: string;
  message: string;
}

export interface SettingNode {
  key: keyof Settings;
  kind: SettingKind;
  destination: SettingDestination;
  surface: string;
  inSchema: boolean;
  inPlayerSettings: boolean;
  inGroupSwitch: boolean;
}

export interface SettingsVerificationReport {
  totalKeys: number;
  counts: Record<SettingDestination, number>;
  byKind: Record<SettingKind, number>;
  nodes: SettingNode[];
  violations: SettingViolation[];
  summary: Record<SettingInvariantId, { pass: boolean; errors: number; warns: number }>;
}

export interface VerifySettingsInput {
  repoRoot?: string;
  defaults?: Record<string, unknown>;
  settingKind?: Record<string, SettingKind>;
  schema?: ControlDef[];
  groupSwitch?: Record<string, string>;
  playerMenuKeys?: string[];
  labOnlyKeys?: string[];
  dedicatedUi?: DedicatedUiEntry[];
  internalState?: InternalStateEntry[];
  skipConsumerScan?: boolean;
}

const ALL_INVARIANTS: SettingInvariantId[] = [
  "SET-1:EXHAUSTIVE-UI-COVERAGE",
  "SET-2:KIND-AND-SCHEMA-INTEGRITY",
  "SET-3:DEFAULT-BOUNDS-AND-TYPES",
  "SET-4:REAL-CODEBASE-CONSUMERS",
  "SET-5:DEDICATED-UI-GROUNDING",
  "SET-6:TARS-AND-PRESET-REACHABILITY",
];

function walkTs(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    const st = statSync(p);
    if (st.isDirectory()) walkTs(p, out);
    else if (p.endsWith(".ts")) out.push(p);
  }
  return out;
}

export function verifySettingsGraph(input: VerifySettingsInput = {}): SettingsVerificationReport {
  const repoRoot = input.repoRoot ?? resolve(import.meta.dir, "../../..");
  const defaults = input.defaults ?? (defaultSettings() as unknown as Record<string, unknown>);
  const kindMap = input.settingKind ?? (SETTING_KIND as Record<string, SettingKind>);
  const schema = input.schema ?? SCHEMA;
  const groupSwitch = input.groupSwitch ?? (GROUP_SWITCH as Record<string, string>);
  const pKeys = input.playerMenuKeys ?? (playerKeys() as string[]);
  const labOnly = input.labOnlyKeys ?? (LAB_ONLY as string[]);
  const dedicated = input.dedicatedUi ?? DEDICATED_UI_SETTINGS;
  const internal = input.internalState ?? INTERNAL_STATE_SETTINGS;

  const violations: SettingViolation[] = [];
  const allKeys = Object.keys(defaults) as (keyof Settings)[];
  const schemaByKey = new Map<string, ControlDef>();
  const dupSchema = new Set<string>();
  for (const c of schema) {
    if (schemaByKey.has(c.key)) dupSchema.add(c.key);
    schemaByKey.set(c.key, c);
  }
  const groupSwitchKeys = new Set<string>(Object.values(groupSwitch));
  const playerSet = new Set<string>(pKeys);
  const labOnlySet = new Set<string>(labOnly);
  const dedicatedMap = new Map<string, DedicatedUiEntry>(dedicated.map((d) => [d.key, d]));
  const internalMap = new Map<string, InternalStateEntry>(internal.map((i) => [i.key, i]));

  const weatherKeys = new Set<string>();
  for (const key of Object.values(WEATHER_CONTROLS).flat()) {
    const control = schemaByKey.get(key);
    if (!control || control.type === "color" || weatherKeys.has(key)) {
      violations.push({
        id: `set5-weather:${key}`,
        invariant: "SET-5:DEDICATED-UI-GROUNDING",
        severity: "error",
        key,
        message: "Weather panel requires one supported schema control per setting",
      });
    }
    weatherKeys.add(key);
  }

  // ---- SET-1: Exhaustive UI coverage & classification
  const counts: Record<SettingDestination, number> = {
    "player-settings": 0,
    lab: 0,
    "dedicated-ui": 0,
    "internal-state": 0,
  };
  const byKind: Record<SettingKind, number> = { scene: 0, pref: 0, carried: 0 };
  const nodes: SettingNode[] = [];

  for (const k of allKeys) {
    const kind = kindMap[k];
    if (kind) byKind[kind]++;
    else {
      violations.push({
        id: `set2-missing-kind:${k}`,
        invariant: "SET-2:KIND-AND-SCHEMA-INTEGRITY",
        severity: "error",
        key: k,
        message: `Settings key "${k}" has no entry in SETTING_KIND`,
      });
    }

    const inPlayer = playerSet.has(k);
    const inSchema = schemaByKey.has(k);
    const inGroup = groupSwitchKeys.has(k);
    const ded = dedicatedMap.get(k);
    const int = internalMap.get(k);

    let destination: SettingDestination;
    let surface: string;
    if (inPlayer) {
      destination = "player-settings";
      surface = "Settings + Lab";
    } else if (inSchema || inGroup) {
      destination = "lab";
      surface = inGroup ? "Lab (group switch)" : `Lab (${schemaByKey.get(k)!.section} / ${schemaByKey.get(k)!.group})`;
    } else if (ded) {
      destination = "dedicated-ui";
      surface = ded.surface;
    } else if (int) {
      destination = "internal-state";
      surface = `Internal (${int.reason})`;
    } else {
      destination = "internal-state";
      surface = "ORPHAN";
      violations.push({
        id: `set1-orphan:${k}`,
        invariant: "SET-1:EXHAUSTIVE-UI-COVERAGE",
        severity: "error",
        key: k,
        message: `Settings key "${k}" (${kind ?? "?"}) is not exposed in Player Settings, Lab (SCHEMA/GROUP_SWITCH), DEDICATED_UI_SETTINGS, or INTERNAL_STATE_SETTINGS`,
      });
    }
    counts[destination]++;
    nodes.push({
      key: k,
      kind: kind ?? "scene",
      destination,
      surface: weatherKeys.has(k) ? `${surface} / Weather Panel` : surface,
      inSchema,
      inPlayerSettings: inPlayer,
      inGroupSwitch: inGroup,
    });
  }

  // ---- SET-2: Kind & Schema integrity
  for (const k of dupSchema) {
    violations.push({
      id: `set2-dup-schema:${k}`,
      invariant: "SET-2:KIND-AND-SCHEMA-INTEGRITY",
      severity: "error",
      key: k,
      message: `Duplicate key "${k}" in SCHEMA`,
    });
  }
  if (playerSet.size !== pKeys.length) {
    violations.push({
      id: "set2-dup-player-menu",
      invariant: "SET-2:KIND-AND-SCHEMA-INTEGRITY",
      severity: "error",
      message: `PLAYER_MENU contains duplicate keys (${pKeys.length} entries, ${playerSet.size} unique)`,
    });
  }
  for (const k of playerSet) {
    if (!schemaByKey.has(k)) {
      violations.push({
        id: `set2-player-not-in-schema:${k}`,
        invariant: "SET-2:KIND-AND-SCHEMA-INTEGRITY",
        severity: "error",
        key: k,
        message: `PLAYER_MENU references "${k}" which is missing from SCHEMA`,
      });
    }
  }
  for (const k of labOnlySet) {
    if (!schemaByKey.has(k)) {
      violations.push({
        id: `set2-labonly-not-in-schema:${k}`,
        invariant: "SET-2:KIND-AND-SCHEMA-INTEGRITY",
        severity: "error",
        key: k,
        message: `LAB_ONLY references "${k}" which is missing from SCHEMA`,
      });
    }
    if (playerSet.has(k)) {
      violations.push({
        id: `set2-labonly-in-player:${k}`,
        invariant: "SET-2:KIND-AND-SCHEMA-INTEGRITY",
        severity: "error",
        key: k,
        message: `Key "${k}" is in both PLAYER_MENU and LAB_ONLY`,
      });
    }
  }
  for (const c of schema) {
    if (!(c.key in defaults)) {
      violations.push({
        id: `set2-schema-not-in-settings:${c.key}`,
        invariant: "SET-2:KIND-AND-SCHEMA-INTEGRITY",
        severity: "error",
        key: c.key,
        message: `SCHEMA control "${c.key}" does not exist in defaultSettings()`,
      });
    }
    if (c.section === "game" && !playerSet.has(c.key) && !labOnlySet.has(c.key)) {
      violations.push({
        id: `set2-game-unranked:${c.key}`,
        invariant: "SET-2:KIND-AND-SCHEMA-INTEGRITY",
        severity: "error",
        key: c.key,
        message: `SCHEMA game control "${c.key}" is neither in PLAYER_MENU nor LAB_ONLY`,
      });
    }
  }

  // ---- SET-3: Default bounds & types
  const HEX = /^#[0-9a-fA-F]{6}$/;
  for (const c of schema) {
    const v = defaults[c.key];
    if (c.type === "number") {
      if (typeof v !== "number" || !Number.isFinite(v) || v < c.min - 1e-9 || v > c.max + 1e-9) {
        violations.push({
          id: `set3-number-bounds:${c.key}`,
          invariant: "SET-3:DEFAULT-BOUNDS-AND-TYPES",
          severity: "error",
          key: c.key,
          message: `Default ${c.key}=${String(v)} is outside SCHEMA range [${c.min}, ${c.max}]`,
        });
      }
    } else if (c.type === "choice") {
      if (!c.options.some((o) => o.value === v)) {
        violations.push({
          id: `set3-choice-invalid:${c.key}`,
          invariant: "SET-3:DEFAULT-BOUNDS-AND-TYPES",
          severity: "error",
          key: c.key,
          message: `Default ${c.key}=${JSON.stringify(v)} is not among SCHEMA options`,
        });
      }
    } else if (c.type === "toggle") {
      if (typeof v !== "boolean") {
        violations.push({
          id: `set3-toggle-type:${c.key}`,
          invariant: "SET-3:DEFAULT-BOUNDS-AND-TYPES",
          severity: "error",
          key: c.key,
          message: `Default ${c.key}=${String(v)} is not a boolean`,
        });
      }
    } else if (c.type === "color") {
      if (typeof v !== "string" || !HEX.test(v)) {
        violations.push({
          id: `set3-color-type:${c.key}`,
          invariant: "SET-3:DEFAULT-BOUNDS-AND-TYPES",
          severity: "error",
          key: c.key,
          message: `Default ${c.key}=${String(v)} is not a #rrggbb hex color`,
        });
      }
    }
  }

  // ---- SET-4: Real codebase consumers (every non-internal setting must be used outside src/settings.ts)
  if (!input.skipConsumerScan) {
    const srcDir = resolve(repoRoot, "src");
    const files = walkTs(srcDir).filter((f) => !f.endsWith("/src/settings.ts") && !f.includes("/src/settings/graph/"));
    const corpus = files.map((f) => readFileSync(f, "utf8")).join("\n");
    for (const k of allKeys) {
      if (internalMap.has(k)) continue;
      if (!new RegExp(`\\b${k}\\b`).test(corpus)) {
        violations.push({
          id: `set4-dead-setting:${k}`,
          invariant: "SET-4:REAL-CODEBASE-CONSUMERS",
          severity: "error",
          key: k,
          message: `Settings key "${k}" has zero consumers outside src/settings.ts`,
        });
      }
    }
  }

  // ---- SET-5: Dedicated UI grounding
  for (const d of dedicated) {
    const full = resolve(repoRoot, d.file);
    if (!existsSync(full)) {
      violations.push({
        id: `set5-missing-file:${d.key}`,
        invariant: "SET-5:DEDICATED-UI-GROUNDING",
        severity: "error",
        key: d.key,
        message: `Dedicated UI file "${d.file}" for "${d.key}" does not exist on disk`,
      });
    } else {
      const content = readFileSync(full, "utf8");
      if (!new RegExp(`\\b${d.key}\\b`).test(content)) {
        violations.push({
          id: `set5-ungrounded-key:${d.key}`,
          invariant: "SET-5:DEDICATED-UI-GROUNDING",
          severity: "error",
          key: d.key,
          message: `Dedicated UI file "${d.file}" does not reference "${d.key}"`,
        });
      }
    }
  }

  // ---- SET-6: Quality presets & TARS reachability
  for (const [presetName, patch] of Object.entries(QUALITY)) {
    for (const k of Object.keys(patch)) {
      if (!(k in defaults)) {
        violations.push({
          id: `set6-quality-unknown:${presetName}:${k}`,
          invariant: "SET-6:TARS-AND-PRESET-REACHABILITY",
          severity: "error",
          key: k,
          message: `QUALITY.${presetName} sets unknown key "${k}"`,
        });
      }
    }
  }
  // Ensure PLAYER_MENU has @quality & @language special rows
  const allMenuEntries = PLAYER_MENU.flatMap((g) => g.keys);
  for (const special of ["@quality", "@language"] as const) {
    if (!allMenuEntries.includes(special)) {
      violations.push({
        id: `set6-missing-special:${special}`,
        invariant: "SET-6:TARS-AND-PRESET-REACHABILITY",
        severity: "error",
        message: `PLAYER_MENU is missing required special row "${special}"`,
      });
    }
  }
  // Ensure SCHEMA_BY_KEY (used by TARS set_settings) stays in sync with SCHEMA
  if (SCHEMA_BY_KEY.size !== SCHEMA.length && input.schema === undefined) {
    violations.push({
      id: "set6-schema-map-mismatch",
      invariant: "SET-6:TARS-AND-PRESET-REACHABILITY",
      severity: "error",
      message: `SCHEMA_BY_KEY size (${SCHEMA_BY_KEY.size}) != SCHEMA length (${SCHEMA.length})`,
    });
  }

  const summary = {} as SettingsVerificationReport["summary"];
  for (const inv of ALL_INVARIANTS) {
    const matching = violations.filter((v) => v.invariant === inv);
    const errors = matching.filter((v) => v.severity === "error").length;
    const warns = matching.filter((v) => v.severity === "warn").length;
    summary[inv] = { pass: errors === 0, errors, warns };
  }

  return { totalKeys: allKeys.length, counts, byKind, nodes, violations, summary };
}
