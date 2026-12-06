/**
 * Actions & Controls Graph & Formal Verifier (Pilier 4 — docs/VERIFICATION-FORMELLE.md).
 *
 * Verifies all 131 remappable actions, 114 keymap bindings, bilingual labels,
 * zero unintended same-context key conflicts, mode coherence, real handler
 * grounding, and TARS action reachability (ACT-1..ACT-5).
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { remappables, type Remappable } from "../../input/bindings";
import { BINDINGS, type Binding } from "../../input/keymap";

export type ActionInvariantId =
  | "ACT-1:UNIQUE-IDS-AND-BILINGUAL-LABELS"
  | "ACT-2:ZERO-KEY-CONFLICTS"
  | "ACT-3:KEYMAP-BINDINGS-GROUNDED"
  | "ACT-4:TARS-ACTION-REACHABILITY"
  | "ACT-5:MODE-COHERENCE";

export interface ActionViolation {
  id: string;
  invariant: ActionInvariantId;
  severity: "error" | "warn";
  actionId?: string;
  message: string;
}

export interface ActionsVerificationReport {
  totalRemappables: number;
  totalBindings: number;
  byGroup: Record<string, number>;
  violations: ActionViolation[];
  summary: Record<ActionInvariantId, { pass: boolean; errors: number; warns: number }>;
}

/**
 * Explicitly justified same-context key overlaps where a higher-priority layer shadows a lower one.
 * Key format: `<context>::<modifiers+code/key>`.
 */
export const ALLOWED_CONTEXT_OVERRIDES: Record<string, { winner: string; shadowed: string; reason: string }> = {
  "foot::Space": {
    winner: "character:characterJump::Space",
    shadowed: "time:playPause::Space",
    reason: "In on-foot mode Space jumps (character layer shadows time playPause); pause stays reachable via P/Escape",
  },
};

export interface VerifyActionsInput {
  repoRoot?: string;
  actions?: Remappable[];
  bindings?: Binding[];
  allowedOverrides?: typeof ALLOWED_CONTEXT_OVERRIDES;
  skipGrounding?: boolean;
}

const ALL_INVARIANTS: ActionInvariantId[] = [
  "ACT-1:UNIQUE-IDS-AND-BILINGUAL-LABELS",
  "ACT-2:ZERO-KEY-CONFLICTS",
  "ACT-3:KEYMAP-BINDINGS-GROUNDED",
  "ACT-4:TARS-ACTION-REACHABILITY",
  "ACT-5:MODE-COHERENCE",
];

function keySignature(r: Remappable): string {
  const mods = `${r.shift ? "S+" : ""}${r.ctrl ? "C+" : ""}${r.alt ? "A+" : ""}`;
  const k = r.def?.code ?? r.def?.key ?? "";
  return k ? `${mods}${k}` : "";
}

export function verifyActionsGraph(input: VerifyActionsInput = {}): ActionsVerificationReport {
  const repoRoot = input.repoRoot ?? resolve(import.meta.dir, "../../..");
  const actions = input.actions ?? remappables();
  const bindings = input.bindings ?? BINDINGS;
  const allowedOverrides = input.allowedOverrides ?? ALLOWED_CONTEXT_OVERRIDES;

  const violations: ActionViolation[] = [];
  const byGroup: Record<string, number> = {};

  // ---- ACT-1: Unique IDs & bilingual FR/EN labels
  const seenIds = new Set<string>();
  for (const a of actions) {
    byGroup[a.group] = (byGroup[a.group] ?? 0) + 1;
    if (seenIds.has(a.id)) {
      violations.push({
        id: `act1-dup-id:${a.id}`,
        invariant: "ACT-1:UNIQUE-IDS-AND-BILINGUAL-LABELS",
        severity: "error",
        actionId: a.id,
        message: `Duplicate action id "${a.id}"`,
      });
    }
    seenIds.add(a.id);

    if (!a.label?.fr?.trim() || !a.label?.en?.trim()) {
      violations.push({
        id: `act1-missing-label:${a.id}`,
        invariant: "ACT-1:UNIQUE-IDS-AND-BILINGUAL-LABELS",
        severity: "error",
        actionId: a.id,
        message: `Action "${a.id}" is missing a French or English label`,
      });
    }
    if (!a.ctx || a.ctx.length === 0) {
      violations.push({
        id: `act1-empty-ctx:${a.id}`,
        invariant: "ACT-1:UNIQUE-IDS-AND-BILINGUAL-LABELS",
        severity: "error",
        actionId: a.id,
        message: `Action "${a.id}" declares no active context`,
      });
    }
  }

  // ---- ACT-2: Zero unintended same-context default key conflicts
  const byCtxSig = new Map<string, string[]>();
  for (const a of actions) {
    const s = keySignature(a);
    if (!s) continue;
    for (const c of a.ctx) {
      const k = `${c}::${s}`;
      const list = byCtxSig.get(k) ?? [];
      list.push(a.id);
      byCtxSig.set(k, list);
    }
  }
  for (const [k, ids] of byCtxSig.entries()) {
    if (ids.length <= 1) continue;
    const allowed = allowedOverrides[k];
    if (allowed && ids.length === 2 && ids.includes(allowed.winner) && ids.includes(allowed.shadowed)) continue;
    violations.push({
      id: `act2-conflict:${k}`,
      invariant: "ACT-2:ZERO-KEY-CONFLICTS",
      severity: "error",
      message: `Key conflict in ${k}: [${ids.join(", ")}]`,
    });
  }

  // ---- ACT-3: Keymap bindings integrity & handler grounding
  const dispatchCorpus = input.skipGrounding
    ? ""
    : ["src/main.ts", "src/ai/game-tools.ts", "src/ui/core/actions.ts"]
        .map((rel) => {
          const p = resolve(repoRoot, rel);
          return existsSync(p) ? readFileSync(p, "utf8") : "";
        })
        .join("\n");

  const seenDo = new Set<string>();
  for (let i = 0; i < bindings.length; i++) {
    const b = bindings[i]!;
    if (!b.do || !b.layer || (!b.key && !b.code)) {
      violations.push({
        id: `act3-malformed-binding:${i}`,
        invariant: "ACT-3:KEYMAP-BINDINGS-GROUNDED",
        severity: "error",
        message: `Malformed BINDINGS[${i}] entry (missing do, layer, or key/code)`,
      });
      continue;
    }
    if (!input.skipGrounding && !seenDo.has(b.do)) {
      seenDo.add(b.do);
      if (!new RegExp(`\\b${b.do}\\b`).test(dispatchCorpus)) {
        violations.push({
          id: `act3-ungrounded-do:${b.do}`,
          invariant: "ACT-3:KEYMAP-BINDINGS-GROUNDED",
          severity: "error",
          actionId: b.do,
          message: `Keymap action "${b.do}" (layer=${b.layer}) is not referenced in main.ts / game-tools.ts`,
        });
      }
    }
  }

  // ---- ACT-4: TARS action & UI registry reachability
  if (!input.skipGrounding) {
    const gtPath = resolve(repoRoot, "src/ai/game-tools.ts");
    const gt = existsSync(gtPath) ? readFileSync(gtPath, "utf8") : "";
    for (const requiredAnchor of ["KEYMAP", "flight_action", "set_settings", "controls", "interface"]) {
      if (!gt.includes(requiredAnchor)) {
        violations.push({
          id: `act4-tars-missing:${requiredAnchor}`,
          invariant: "ACT-4:TARS-ACTION-REACHABILITY",
          severity: "error",
          message: `TARS game-tools.ts is missing expected action/tool anchor "${requiredAnchor}"`,
        });
      }
    }
  }

  // ---- ACT-5: Mode coherence
  for (const a of actions) {
    if ((a.group === "fly" || a.group === "fly-held") && (a.ctx.includes("free") || a.ctx.includes("foot"))) {
      violations.push({
        id: `act5-fly-in-nonfly:${a.id}`,
        invariant: "ACT-5:MODE-COHERENCE",
        severity: "error",
        actionId: a.id,
        message: `Flight action "${a.id}" (group=${a.group}) leaks into non-flight context [${a.ctx.join(", ")}]`,
      });
    }
    if (a.group === "free" && a.ctx.includes("fly")) {
      violations.push({
        id: `act5-free-in-fly:${a.id}`,
        invariant: "ACT-5:MODE-COHERENCE",
        severity: "error",
        actionId: a.id,
        message: `Free-camera action "${a.id}" leaks into fly context`,
      });
    }
  }

  const summary = {} as ActionsVerificationReport["summary"];
  for (const inv of ALL_INVARIANTS) {
    const matching = violations.filter((v) => v.invariant === inv);
    const errors = matching.filter((v) => v.severity === "error").length;
    const warns = matching.filter((v) => v.severity === "warn").length;
    summary[inv] = { pass: errors === 0, errors, warns };
  }

  return {
    totalRemappables: actions.length,
    totalBindings: bindings.length,
    byGroup,
    violations,
    summary,
  };
}
