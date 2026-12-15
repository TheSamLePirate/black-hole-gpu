/**
 * Dashboard backend for the « Profils » view (`/api/profiles`) — PLAN-REGLAGES-MACHINES RM13: for each machine class, the profile it
 * takes in each environment (src/quality/profiles-data.ts, written by scripts/profiles.ts from the cost sheets), the last time D's big
 * e2e played it against the floor (docs/progress/reglages-machines/profils/<machine>-<date>.json), and the nights since
 * (nightly-profiles.jsonl, the mini's nightly bench). Read only: the files the repository holds.
 */

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { MACHINE_CLASSES } from "../../src/quality/profiles";
import { PROFILES } from "../../src/quality/profiles-data";
import type { ProfileNight } from "../nightly-bench";

const ROOT = join(import.meta.dir, "..", "..");
const DIR = join(ROOT, "docs", "progress", "reglages-machines");

export interface PlayedEnv {
  /** the view (the matrix's id), the environment the game read, images a second, the intervals' p95 [ms], the floor held */
  id: string;
  env: string | null;
  fps: number;
  ivP95: number;
  holds: boolean;
  missing: string[];
}
export interface ProfilesSnapshot {
  machines: {
    id: string;
    label: string;
    floorFps: number;
    aimFps: number;
    /** each environment's profile: its settings, the frame's p95 measured and estimated [ms], its source */
    profiles: { env: string; settings: Record<string, unknown>; p95: number; p95Estimated: number; source: string }[];
    /** D's big e2e, its latest: when, and each view */
    played: { at: string; commit: string; envs: PlayedEnv[] } | null;
  }[];
  /** the nights, the latest last */
  nights: ProfileNight[];
}

/** the latest sheet of D's big e2e for a machine (profils/<id>-<date>.json), null: none */
function latestPlayed(dir: string, id: string): ProfilesSnapshot["machines"][number]["played"] {
  if (!existsSync(dir)) return null;
  const last = readdirSync(dir)
    .filter((f) => new RegExp(`^${id}-\\d{4}-\\d{2}-\\d{2}\\.json$`).test(f))
    .sort()
    .at(-1);
  if (!last) return null;
  const s = JSON.parse(readFileSync(join(dir, last), "utf8")) as {
    at: string;
    commit: string;
    envs: { id: string; env: string | null; holds: boolean; missing: string[]; play: { fps: number; ivP95: number } }[];
  };
  return {
    at: s.at,
    commit: s.commit,
    envs: s.envs.map((e) => ({ id: e.id, env: e.env, fps: e.play.fps, ivP95: e.play.ivP95, holds: e.holds, missing: e.missing })),
  };
}

export function profilesSnapshot(dir = DIR): ProfilesSnapshot {
  const nightsFile = join(dir, "nightly-profiles.jsonl");
  const nights = existsSync(nightsFile)
    ? readFileSync(nightsFile, "utf8")
        .split("\n")
        .filter(Boolean)
        .map((l) => JSON.parse(l) as ProfileNight)
    : [];
  return {
    machines: MACHINE_CLASSES.map((c) => ({
      id: c.id,
      label: c.label,
      floorFps: c.floorFps,
      aimFps: c.aimFps,
      profiles: PROFILES.filter((p) => p.machine === c.id).map((p) => ({
        env: p.env,
        settings: p.settings as Record<string, unknown>,
        p95: p.p95,
        p95Estimated: p.p95Estimated,
        source: p.source,
      })),
      played: latestPlayed(join(dir, "profils"), c.id),
    })),
    nights,
  };
}
