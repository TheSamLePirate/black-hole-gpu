// The Kerr Bench's « Apply » (17 Dec 2026): the profiles the optimiser drew from this machine's own costs (the bench's complete run —
// src/bench/runner.ts propose, quality/profiles.ts optimise), kept in the browser for this machine alone and taken by Game's automatic
// mode in each environment (quality/machine.ts), in place of the lab's class or of none. Precision only, as every profile (Sam's D6);
// reversible: « Remove » (the bench's screen, `__bh.bench.localProfile.clear()`, TARS's `kerr_bench` remove) gives the
// game back its own choice.
//
// Kept with the machine's identity (the adapter's vendor and architecture, the cores, the pixel ratio): another machine, or this one
// with another screen, does not take it. Read through its schema (`cleanLocal`): a stored value the game does not know is dropped.

import type { Settings } from "../settings";
import type { EnvId } from "./environment";
import { MACHINE_CLASSES, type MachineClass, type MachineFingerprint, type Profile } from "./profiles";
import { KNOBS } from "./knobs";

export const LOCAL_FORMAT = "kerr-local-profile";
export const LOCAL_VERSION = 1;
export const LOCAL_KEY = "bh.localProfile";

export interface LocalProfile {
  format: typeof LOCAL_FORMAT;
  version: number;
  /** the machine it was measured on */
  machine: { vendor: string; architecture: string; cores: number; dpr: number };
  /** the class it plays as: its floor and aim (the lab's, or the kit's proposal) */
  class: { id: string; label: string; floorFps: number; aimFps: number };
  profiles: Profile[];
  /** the bench run it comes from (its id, date, build) */
  source: string;
  /** ISO, UTC */
  appliedAt: string;
}

/** does the stored profile belong to this machine */
export function matches(lp: LocalProfile, fp: MachineFingerprint): boolean {
  return (
    lp.machine.vendor === fp.vendor &&
    lp.machine.architecture === fp.architecture &&
    lp.machine.cores === fp.cores &&
    lp.machine.dpr === fp.dpr
  );
}

/** the class the game plays the stored profile as (recognised by the machine's identity) */
export function localClass(lp: LocalProfile): MachineClass {
  return {
    id: lp.class.id,
    label: lp.class.label,
    floorFps: lp.class.floorFps,
    aimFps: lp.class.aimFps,
    // (the lab's class's cap, when the bench recognised one — the cap is the class's, not a measure)
    fpsCap: MACHINE_CLASSES.find((c) => c.id === lp.class.id)?.fpsCap,
    match: { cores: lp.machine.cores, dpr: lp.machine.dpr },
  };
}

/** a profile's values kept only if they are precision knobs of the game (and the governors' budget) */
function precisionOnly(s: Record<string, unknown>): Partial<Settings> {
  const out: Record<string, number | boolean | string> = {};
  for (const [k, v] of Object.entries(s)) {
    if (k !== "realtimeBudget" && KNOBS[k as keyof typeof KNOBS]?.cls !== "precision") continue;
    if (typeof v === "number" && Number.isFinite(v)) out[k] = v;
    else if (typeof v === "boolean" || (typeof v === "string" && v.length <= 24)) out[k] = v;
  }
  return out as Partial<Settings>;
}

const ENV = /^E-[A-Z]{2,8}$/;

/** a stored value rebuilt from the schema (null: not one, or a newer one) */
export function cleanLocal(raw: unknown): LocalProfile | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  if (o.format !== LOCAL_FORMAT || o.version !== LOCAL_VERSION) return null;
  const m = (o.machine ?? {}) as Record<string, unknown>;
  const c = (o.class ?? {}) as Record<string, unknown>;
  const str = (v: unknown, n = 80) => (typeof v === "string" ? v.slice(0, n) : "");
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
  const profiles: Profile[] = [];
  for (const p of Array.isArray(o.profiles) ? o.profiles.slice(0, 16) : []) {
    const x = (p ?? {}) as Record<string, unknown>;
    if (typeof x.env !== "string" || !ENV.test(x.env)) continue;
    profiles.push({
      machine: str(c.id, 60),
      env: x.env as EnvId,
      settings: precisionOnly((x.settings ?? {}) as Record<string, unknown>),
      p95: num(x.p95),
      p95Estimated: num(x.p95Estimated),
      governorsMs: num(x.governorsMs),
      source: str(x.source, 160),
    });
  }
  const floorFps = num(c.floorFps);
  const aimFps = num(c.aimFps);
  if (!profiles.length || floorFps <= 0 || aimFps <= 0) return null;
  return {
    format: LOCAL_FORMAT,
    version: LOCAL_VERSION,
    machine: { vendor: str(m.vendor, 60), architecture: str(m.architecture, 60), cores: num(m.cores), dpr: num(m.dpr) },
    class: { id: str(c.id, 60), label: str(c.label, 80), floorFps, aimFps },
    profiles,
    source: str(o.source, 160),
    appliedAt: str(o.appliedAt, 40),
  };
}

/** the stored profile made from a bench's proposal on this machine (null: nothing to apply) */
export function fromProposal(
  fp: MachineFingerprint | null,
  proposed: { classId: string; floorFps: number; aimFps: number; profiles: Profile[] } | null,
  label: string,
  source: string,
  now = new Date(),
): LocalProfile | null {
  if (!fp || !proposed?.profiles.length) return null;
  return cleanLocal({
    format: LOCAL_FORMAT,
    version: LOCAL_VERSION,
    machine: { vendor: fp.vendor, architecture: fp.architecture, cores: fp.cores, dpr: fp.dpr },
    class: { id: proposed.classId, label, floorFps: proposed.floorFps, aimFps: proposed.aimFps },
    profiles: proposed.profiles.map((p) => ({ ...p, machine: proposed.classId })),
    source,
    appliedAt: now.toISOString(),
  });
}
