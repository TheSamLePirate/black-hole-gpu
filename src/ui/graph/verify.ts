// Pure TypeScript formal verifier & finite state-space explorer for UiGraph.
// Implements 10 invariants (Lean/TLC-style checks with minimal counterexamples),
// baseline ratcheting (so no new regression can slip in while fixing the current state),
// and Mermaid graph generation.

import { Z_TIER_RANGE, Z_TIER_RANGE_TARGET, type UiGraph } from "./schema.ts";

export type InvariantId =
  | "INV-1:GRAPH-INTEGRITY"
  | "INV-2:REACHABILITY-AND-RETURN"
  | "INV-3:MODE-TAXONOMY"
  | "INV-4:Z-INDEX-MONOTONICITY"
  | "INV-5:WINDOWING-UNIFORMITY"
  | "INV-6:ESCAPE-STACK-SAFETY"
  | "INV-7:KEYBOARD-ISOLATION"
  | "INV-8:TOPBAR-MODE-CONSISTENCY"
  | "INV-9:SCREEN-ZONE-COLLISIONS"
  | "INV-10:AUTOMATION-COVERAGE"
  | "INV-11:TOPBAR-INVARIANT-ANCHORS"
  | "INV-12:SCREEN-LAYOUT-AND-GRID"
  | "INV-13:TOPBAR-BUDGET-AND-STABILITY"
  | "INV-14:USER-CONTROL-AND-COLLAPSIBILITY"
  | "INV-15:STATE-DEPENDENCY-DECLARATION";

export type Severity = "error" | "warn";

export interface Violation {
  /** Stable deterministic ID for baseline ratcheting & diffing. */
  id: string;
  invariant: InvariantId;
  severity: Severity;
  subject: string;
  detail: string;
  counterexample?: string;
}

export interface VerificationReport {
  version: string;
  surfaceCount: number;
  topbarCount: number;
  transitionCount: number;
  reachableFromTitle: readonly string[];
  reachableFromGame: readonly string[];
  byInvariant: Record<InvariantId, Violation[]>;
  violations: Violation[];
}

const ALL_INVARIANTS: readonly InvariantId[] = [
  "INV-1:GRAPH-INTEGRITY",
  "INV-2:REACHABILITY-AND-RETURN",
  "INV-3:MODE-TAXONOMY",
  "INV-4:Z-INDEX-MONOTONICITY",
  "INV-5:WINDOWING-UNIFORMITY",
  "INV-6:ESCAPE-STACK-SAFETY",
  "INV-7:KEYBOARD-ISOLATION",
  "INV-8:TOPBAR-MODE-CONSISTENCY",
  "INV-9:SCREEN-ZONE-COLLISIONS",
  "INV-10:AUTOMATION-COVERAGE",
  "INV-11:TOPBAR-INVARIANT-ANCHORS",
  "INV-12:SCREEN-LAYOUT-AND-GRID",
  "INV-13:TOPBAR-BUDGET-AND-STABILITY",
  "INV-14:USER-CONTROL-AND-COLLAPSIBILITY",
  "INV-15:STATE-DEPENDENCY-DECLARATION",
];

function bfsReachable(graph: UiGraph, roots: readonly string[]): Set<string> {
  const adj = new Map<string, string[]>();
  for (const t of graph.transitions) {
    const list = adj.get(t.from) ?? [];
    list.push(t.to);
    adj.set(t.from, list);
  }
  const seen = new Set<string>(roots);
  const queue = [...roots];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const next of adj.get(cur) ?? []) {
      if (!seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  return seen;
}

/** Runs all 11 formal invariants over a UiGraph and returns a structured report. */
export function verifyUiGraph(
  graph: UiGraph,
  opts: { zScale?: "legacy" | "target"; requireInvariantAnchors?: readonly string[] } = {},
): VerificationReport {
  const zRange = opts.zScale === "target" ? Z_TIER_RANGE_TARGET : Z_TIER_RANGE;
  const byInvariant = Object.fromEntries(ALL_INVARIANTS.map((k) => [k, [] as Violation[]])) as Record<InvariantId, Violation[]>;
  const push = (v: Violation) => byInvariant[v.invariant].push(v);

  const surfaceIds = new Set(graph.surfaces.map((s) => s.id));
  const validNodes = new Set<string>(["boot", "game", ...surfaceIds]);

  // INV-1: GRAPH-INTEGRITY (unique IDs, zero dangling references)
  const seenSurface = new Set<string>();
  for (const s of graph.surfaces) {
    if (seenSurface.has(s.id)) {
      push({
        id: `inv1:dup-surface:${s.id}`,
        invariant: "INV-1:GRAPH-INTEGRITY",
        severity: "error",
        subject: s.id,
        detail: `Duplicate surface id "${s.id}".`,
      });
    }
    seenSurface.add(s.id);
  }
  for (const tb of graph.topbar) {
    if (tb.opensSurface && !surfaceIds.has(tb.opensSurface)) {
      push({
        id: `inv1:dangling-topbar:${tb.id}`,
        invariant: "INV-1:GRAPH-INTEGRITY",
        severity: "error",
        subject: tb.id,
        detail: `Topbar action "${tb.id}" opens unknown surface "${tb.opensSurface}".`,
      });
    }
  }
  for (const t of graph.transitions) {
    if (!validNodes.has(t.from) || !validNodes.has(t.to)) {
      push({
        id: `inv1:dangling-transition:${t.id}`,
        invariant: "INV-1:GRAPH-INTEGRITY",
        severity: "error",
        subject: t.id,
        detail: `Transition "${t.id}" references unknown node (${t.from} -> ${t.to}).`,
      });
    }
    if (t.returnTo && !validNodes.has(t.returnTo)) {
      push({
        id: `inv1:dangling-return:${t.id}`,
        invariant: "INV-1:GRAPH-INTEGRITY",
        severity: "error",
        subject: t.id,
        detail: `Transition "${t.id}" returnTo references unknown node "${t.returnTo}".`,
      });
    }
  }
  for (const col of graph.screenCollisions) {
    for (const sid of col.surfaces) {
      if (!surfaceIds.has(sid)) {
        push({
          id: `inv1:dangling-collision:${col.id}:${sid}`,
          invariant: "INV-1:GRAPH-INTEGRITY",
          severity: "error",
          subject: col.id,
          detail: `Screen collision "${col.id}" references unknown surface "${sid}".`,
        });
      }
    }
  }

  // INV-2: REACHABILITY-AND-RETURN (BFS from title & game; return path consistency)
  const fromTitle = bfsReachable(graph, ["title"]);
  const fromGame = bfsReachable(graph, ["game"]);
  const reachableAll = new Set<string>([...fromTitle, ...fromGame]);

  for (const s of graph.surfaces) {
    if (!s.userFacing || s.passiveChrome || s.id === "title" || s.id === "intro") continue;
    if (!reachableAll.has(s.id)) {
      push({
        id: `inv2:unreachable:${s.id}`,
        invariant: "INV-2:REACHABILITY-AND-RETURN",
        severity: "error",
        subject: s.id,
        detail: `User-facing surface "${s.id}" is unreachable from both Title and Game.`,
        counterexample: `BFS({title, game}) does not contain "${s.id}".`,
      });
    }
    // Check primary-nav reachability (Title/Pause/Topbar vs wheel-only)
    const incoming = graph.transitions.filter((t) => t.to === s.id);
    if (incoming.length > 0 && incoming.every((t) => t.triggerKind === "wheel") && s.id === "views-exception") {
      push({
        id: `inv2:wheel-only-orphan:${s.id}`,
        invariant: "INV-2:REACHABILITY-AND-RETURN",
        severity: "warn",
        subject: s.id,
        detail: `Surface "${s.id}" is absent from Title, Pause, Topbar, and Labo (only reachable via radial wheel).`,
        counterexample: `No transition from {title, pause, game} to "${s.id}".`,
      });
    }
    // Check return path exists
    const hasExit =
      s.escape === "stack" ||
      s.escape === "mode-pause" ||
      incoming.some((t) => t.reversible && Boolean(t.returnTo)) ||
      graph.transitions.some((t) => t.from === s.id);
    if (!hasExit) {
      push({
        id: `inv2:no-exit:${s.id}`,
        invariant: "INV-2:REACHABILITY-AND-RETURN",
        severity: "error",
        subject: s.id,
        detail: `Surface "${s.id}" has no declared exit/return path.`,
      });
    }
  }
  // Broken returnTo symmetry (e.g., player-settings -> pads-screen returns to controls-screen)
  for (const t of graph.transitions) {
    if (
      t.reversible &&
      t.returnTo &&
      t.returnTo !== t.from &&
      t.from !== "title" &&
      t.from !== "radial-wheel" &&
      t.to !== "lab-panel" &&
      t.to !== "live-capture" &&
      t.to !== "video-preview"
    ) {
      push({
        id: `inv2:asymmetric-return:${t.id}`,
        invariant: "INV-2:REACHABILITY-AND-RETURN",
        severity: "warn",
        subject: t.id,
        detail: `Transition ${t.from} -> ${t.to} returns to "${t.returnTo}" instead of "${t.from}".`,
        counterexample: `${t.from} --[${t.trigger}]--> ${t.to} --[Back]--> ${t.returnTo} != ${t.from}`,
      });
    }
  }

  // INV-3: MODE-TAXONOMY (Title, Pause, Topbar mode lists aligned; no hidden implicit modes)
  const pauseSet = new Set<string>(graph.taxonomies.pause);
  for (const m of graph.taxonomies.title) {
    if (!pauseSet.has(m)) {
      push({
        id: `inv3:pause-missing-mode:${m}`,
        invariant: "INV-3:MODE-TAXONOMY",
        severity: "error",
        subject: m,
        detail: `Mode "${m}" exists on Title screen but is missing from Pause › Change mode.`,
        counterexample: `title.modes includes "${m}", pause.modes = [${graph.taxonomies.pause.join(", ")}]`,
      });
    }
  }
  const topbarSet = new Set<string>(graph.taxonomies.topbar);
  for (const m of graph.taxonomies.title) {
    if (!topbarSet.has(m)) {
      push({
        id: `inv3:topbar-missing-mode:${m}`,
        invariant: "INV-3:MODE-TAXONOMY",
        severity: "warn",
        subject: m,
        detail: `Title mode "${m}" is not a first-class mode in Topbar/modes.ts ([${graph.taxonomies.topbar.join(", ")}]).`,
      });
    }
  }
  if (graph.taxonomies.implicit.length > 0) {
    push({
      id: "inv3:implicit-body-modes",
      invariant: "INV-3:MODE-TAXONOMY",
      severity: "warn",
      subject: "body.*",
      detail: `${graph.taxonomies.implicit.length} implicit UI modes (${graph.taxonomies.implicit.join(", ")}) are driven by ad-hoc body classes instead of a unified state machine.`,
    });
  }

  // INV-4: Z-INDEX-MONOTONICITY (every surface zIndex within its expected Z_TIER_RANGE)
  for (const s of graph.surfaces) {
    if (s.zIndex === null) continue;
    const [minZ, maxZ] = zRange[s.expectedTier];
    if (s.zIndex < minZ || s.zIndex > maxZ) {
      push({
        id: `inv4:z-out-of-tier:${s.id}`,
        invariant: "INV-4:Z-INDEX-MONOTONICITY",
        severity: "error",
        subject: s.id,
        detail: `Surface "${s.id}" has z-index ${s.zIndex}, outside expected "${s.expectedTier}" tier [${minZ}..${maxZ}].`,
        counterexample: `z(${s.id})=${s.zIndex} violates ${s.expectedTier} in [${minZ}, ${maxZ}]`,
      });
    }
  }

  // INV-5: WINDOWING-UNIFORMITY (floating windows must share 1 implementation, use store, reclamp, bringToFront)
  const floatImpls = new Set<string>();
  for (const s of graph.surfaces) {
    if (s.windowing.draggable || s.windowing.resizable !== "none") {
      floatImpls.add(s.windowing.implementation);
      if (s.windowing.persistence === "raw-localStorage") {
        push({
          id: `inv5:raw-localstorage:${s.id}`,
          invariant: "INV-5:WINDOWING-UNIFORMITY",
          severity: "warn",
          subject: s.id,
          detail: `Window "${s.id}" persists geometry to raw localStorage instead of src/util/storage.ts.`,
        });
      }
      if (!s.windowing.reclampOnResize) {
        push({
          id: `inv5:no-reclamp:${s.id}`,
          invariant: "INV-5:WINDOWING-UNIFORMITY",
          severity: "warn",
          subject: s.id,
          detail: `Window "${s.id}" does not re-clamp its position on window resize.`,
        });
      }
      if (!s.windowing.bringToFront) {
        push({
          id: `inv5:no-bring-to-front:${s.id}`,
          invariant: "INV-5:WINDOWING-UNIFORMITY",
          severity: "warn",
          subject: s.id,
          detail: `Window "${s.id}" has no click-to-focus / bring-to-front z-index stacking.`,
        });
      }
    }
  }
  if (floatImpls.size > 1) {
    push({
      id: "inv5:multiple-window-impls",
      invariant: "INV-5:WINDOWING-UNIFORMITY",
      severity: "error",
      subject: "windowing",
      detail: `${floatImpls.size} bespoke drag/resize implementations coexist (${[...floatImpls].join(", ")}) with zero shared windowing kit.`,
    });
  }

  // INV-6: ESCAPE-STACK-SAFETY (no shadowed Escape; dismissible floating surfaces participate in onEscape)
  for (const s of graph.surfaces) {
    if (s.escape === "shadowed") {
      push({
        id: `inv6:escape-shadowed:${s.id}`,
        invariant: "INV-6:ESCAPE-STACK-SAFETY",
        severity: "error",
        subject: s.id,
        detail: `Surface "${s.id}" has an internal Escape handler shadowed by ui/keys.ts capture stack.`,
      });
    } else if (s.userFacing && !s.passiveChrome && (s.escape === "none" || s.escape === "input-only")) {
      push({
        id: `inv6:escape-missing:${s.id}`,
        invariant: "INV-6:ESCAPE-STACK-SAFETY",
        severity: "warn",
        subject: s.id,
        detail: `User-facing surface "${s.id}" has escape="${s.escape}" instead of participating cleanly in onEscape stack.`,
      });
    }
  }

  // INV-7: KEYBOARD-ISOLATION (no leaking handlers, no missing typing guard, no shortcut collision)
  for (const kr of graph.keyRules) {
    if (kr.conflict) {
      push({
        id: `inv7:${kr.conflict.kind}:${kr.id}`,
        invariant: "INV-7:KEYBOARD-ISOLATION",
        severity: kr.conflict.kind === "leaks-to-lower-layer" || kr.conflict.kind === "shadowed-by-capture" ? "error" : "warn",
        subject: `${kr.file} (${kr.key})`,
        detail: kr.conflict.detail,
        counterexample: `${kr.id} <-> ${kr.conflict.withId}`,
      });
    }
  }

  // INV-8: TOPBAR-MODE-CONSISTENCY (shownInModes must match semanticModes and opened surface's modesAllowed)
  const surfaceById = new Map(graph.surfaces.map((s) => [s.id, s]));
  for (const tb of graph.topbar) {
    const sem = new Set(tb.semanticModes);
    const shown = new Set(tb.shownInModes);
    const extra = tb.shownInModes.filter((m) => !sem.has(m));
    if (extra.length > 0) {
      push({
        id: `inv8:topbar-overexposed:${tb.id}`,
        invariant: "INV-8:TOPBAR-MODE-CONSISTENCY",
        severity: "warn",
        subject: tb.id,
        detail: `Topbar button "${tb.domId}" is shown in [${extra.join(", ")}] although semantically scoped to [${tb.semanticModes.join(", ")}].`,
      });
    }
    const missing = tb.semanticModes.filter((m) => !shown.has(m));
    if (missing.length > 0) {
      push({
        id: `inv8:topbar-underexposed:${tb.id}`,
        invariant: "INV-8:TOPBAR-MODE-CONSISTENCY",
        severity: "warn",
        subject: tb.id,
        detail: `Topbar button "${tb.domId}" is missing from [${missing.join(", ")}] although semantically scoped to [${tb.semanticModes.join(", ")}].`,
      });
    }
    if (tb.opensSurface) {
      const targetSurface = surfaceById.get(tb.opensSurface);
      if (targetSurface && targetSurface.modesAllowed !== "all") {
        const allowed = new Set(targetSurface.modesAllowed);
        const badModes = tb.shownInModes.filter((m) => !allowed.has(m));
        if (badModes.length > 0) {
          push({
            id: `inv8:topbar-surface-mode-mismatch:${tb.id}`,
            invariant: "INV-8:TOPBAR-MODE-CONSISTENCY",
            severity: "error",
            subject: tb.id,
            detail: `Topbar button "${tb.domId}" is shown in [${badModes.join(", ")}] but opens surface "${targetSurface.id}" restricted to [${targetSurface.modesAllowed.join(", ")}].`,
          });
        }
      }
    }
  }

  // INV-9: SCREEN-ZONE-COLLISIONS (explicitly declared + automatically computed fixed/non-draggable overlaps per zone)
  for (const col of graph.screenCollisions) {
    push({
      id: `inv9:collision:${col.id}`,
      invariant: "INV-9:SCREEN-ZONE-COLLISIONS",
      severity: "error",
      subject: `${col.zone} (${col.surfaces.join(" × ")})`,
      detail: col.detail,
    });
  }
  {
    const fixedByZone = new Map<string, (typeof graph.surfaces)[number][]>();
    for (const s of graph.surfaces) {
      // Only non-draggable, non-fullscreen, non-modal elements that anchor to a fixed screen edge/corner can collide silently.
      // Exclude the root topbar (publishes --tb-bottom), transient button-anchored popovers, and elements managed by a CSS flex rail (layout.railId).
      if (
        s.id === "topbar" ||
        s.windowing.draggable ||
        s.layout?.railId ||
        s.screenZone === "fullscreen" ||
        s.screenZone === "embedded" ||
        s.kind === "modal" ||
        s.kind === "fullscreen" ||
        s.kind === "popover" ||
        s.kind === "wheel" ||
        s.expectedTier === "tip"
      ) {
        continue;
      }
      const list = fixedByZone.get(s.screenZone) ?? [];
      list.push(s);
      fixedByZone.set(s.screenZone, list);
    }
    const allModes = graph.taxonomies.topbar;
    for (const [zone, list] of [...fixedByZone.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      if (list.length < 2) continue;
      // Check if at least 2 elements in this fixed zone can appear in the same mode
      const coOccur = new Set<string>();
      for (const m of allModes) {
        const active = list.filter((s) => s.modesAllowed === "all" || s.modesAllowed.includes(m));
        if (active.length >= 2) {
          for (const a of active) coOccur.add(a.id);
        }
      }
      if (coOccur.size >= 2) {
        const ids = [...coOccur].sort();
        push({
          id: `inv9:zone-overlap:${zone}`,
          invariant: "INV-9:SCREEN-ZONE-COLLISIONS",
          severity: "warn",
          subject: `${zone} (${ids.length} fixed elements)`,
          detail: `${ids.length} non-draggable elements share fixed zone "${zone}" without a shared layout rail: ${ids.join(", ")}.`,
        });
      }
    }
  }

  // INV-10: AUTOMATION-COVERAGE (every interactive surface & topbar action reachable via __bh AND TARS)
  for (const s of graph.surfaces) {
    if (!s.userFacing || s.passiveChrome) continue;
    if (!s.automation.bh && !s.automation.tars) {
      push({
        id: `inv10:dom-only-surface:${s.id}`,
        invariant: "INV-10:AUTOMATION-COVERAGE",
        severity: "error",
        subject: s.id,
        detail: `Surface "${s.id}" is DOM-only (missing from both __bh and TARS).`,
      });
    } else if (!s.automation.bh) {
      push({
        id: `inv10:missing-bh-surface:${s.id}`,
        invariant: "INV-10:AUTOMATION-COVERAGE",
        severity: "warn",
        subject: s.id,
        detail: `Surface "${s.id}" is reachable in TARS (${s.automation.tars}) but missing from __bh.`,
      });
    }
  }
  for (const tb of graph.topbar) {
    if (tb.opensSurface) continue; // already tracked on surface
    if (tb.readOnly) continue; // a reading (the ship's clocks), not an action
    if (!tb.automation.bh && !tb.automation.tars) {
      push({
        id: `inv10:dom-only-topbar:${tb.id}`,
        invariant: "INV-10:AUTOMATION-COVERAGE",
        severity: "error",
        subject: tb.id,
        detail: `Topbar action "${tb.domId}" is DOM-only (missing from both __bh and TARS).`,
      });
    }
  }

  // INV-11: TOPBAR-INVARIANT-ANCHORS (Sam's rule: Time & Camera always in the same fixed slot across all modes)
  if (opts.requireInvariantAnchors?.length) {
    const allTopbarModes = graph.taxonomies.topbar;
    for (const anchorId of opts.requireInvariantAnchors) {
      const tb = graph.topbar.find((x) => x.id === anchorId);
      if (!tb) {
        push({
          id: `inv11:missing-anchor:${anchorId}`,
          invariant: "INV-11:TOPBAR-INVARIANT-ANCHORS",
          severity: "error",
          subject: anchorId,
          detail: `Required invariant topbar anchor "${anchorId}" is missing.`,
        });
        continue;
      }
      const missingModes = allTopbarModes.filter((m) => !tb.shownInModes.includes(m));
      if (missingModes.length > 0) {
        push({
          id: `inv11:anchor-missing-in-modes:${anchorId}`,
          invariant: "INV-11:TOPBAR-INVARIANT-ANCHORS",
          severity: "error",
          subject: anchorId,
          detail: `Topbar anchor "${anchorId}" must be visible in ALL modes, but is missing in [${missingModes.join(", ")}].`,
        });
      }
    }
  }

  // INV-12: SCREEN-LAYOUT-AND-GRID (every element's layout/visibility/window-grid contract is self-consistent)
  for (const s of graph.surfaces) {
    if (!s.layout) continue;
    if (!s.layout.appearCondition.trim()) {
      push({
        id: `inv12:empty-appear-condition:${s.id}`,
        invariant: "INV-12:SCREEN-LAYOUT-AND-GRID",
        severity: "error",
        subject: s.id,
        detail: `Surface "${s.id}" declares layout but has an empty appearCondition.`,
      });
    }
    if (s.windowing.draggable && s.layout.windowGrid !== "wm-grid") {
      push({
        id: `inv12:draggable-outside-wm-grid:${s.id}`,
        invariant: "INV-12:SCREEN-LAYOUT-AND-GRID",
        severity: "error",
        subject: s.id,
        detail: `Draggable surface "${s.id}" must use windowGrid="wm-grid" (found "${s.layout.windowGrid}").`,
      });
    }
  }

  // INV-13: TOPBAR-BUDGET-AND-STABILITY (UX rule: at most 14 direct topbar actions visible in any single mode; slot="more" lives in ⋯)
  const MAX_TOPBAR_PER_MODE = 14;
  for (const m of graph.taxonomies.topbar) {
    // (the resting bar: an entry shown only while something runs — the render's chip, shownWhen — is not counted)
    // (in a menu — ⋯, Monde ▾, Image ▾ — an entry is not on the bar; a group is its elements, a reading — the clocks — no
    //  action; one group per craft — PLAN-MENU-HAUT MH4, Sam's M1 —: counted for each craft, the fullest one reported)
    let worst = { n: 0, craft: "" };
    for (const craft of ["ranger", "f35", "a320"] as const) {
      const visible = graph.topbar.filter(
        (tb) =>
          !["more", "world", "image"].includes(tb.slot) &&
          !tb.shownWhen &&
          !tb.group &&
          !tb.readOnly &&
          (!tb.crafts || tb.crafts.includes(craft)) &&
          tb.shownInModes.includes(m),
      );
      if (visible.length > worst.n) worst = { n: visible.length, craft };
    }
    if (worst.n > MAX_TOPBAR_PER_MODE) {
      push({
        id: `inv13:topbar-overloaded:${m}`,
        invariant: "INV-13:TOPBAR-BUDGET-AND-STABILITY",
        severity: "warn",
        subject: `topbar @ ${m} (${worst.n}/${MAX_TOPBAR_PER_MODE}, ${worst.craft})`,
        detail: `Topbar shows ${worst.n} actions in mode "${m}" with the ${worst.craft} (budget ≤ ${MAX_TOPBAR_PER_MODE}), causing wrap/overflow instability.`,
      });
    }
  }

  // INV-14: USER-CONTROL-AND-COLLAPSIBILITY (UX rule: no persistent HUD/assistance overlay without user control)
  for (const s of graph.surfaces) {
    if (!s.passiveChrome) continue;
    if (s.kind !== "hud" && s.kind !== "overlay") continue;
    if (s.screenZone === "fullscreen" || s.expectedTier === "tip" || s.expectedTier === "toast") continue;
    const uc = s.layout?.userControl;
    const hasSettingOrControl = Boolean(uc && (uc.collapsible || uc.hideable || uc.settingKey));
    const hasAutomationSetting = s.automation.tars === "set_settings" || s.automation.bh === "__bh.settings";
    if (!hasSettingOrControl && !hasAutomationSetting) {
      push({
        id: `inv14:no-user-control:${s.id}`,
        invariant: "INV-14:USER-CONTROL-AND-COLLAPSIBILITY",
        severity: "warn",
        subject: s.id,
        detail: `HUD/overlay "${s.id}" (${s.screenZone}) has no declared user control (not collapsible, not hideable, and no Paramètres/Labo setting).`,
      });
    }
  }

  // INV-15: STATE-DEPENDENCY-DECLARATION (UX rule: surfaces with layout specs must declare explicit stateDeps)
  for (const s of graph.surfaces) {
    if (s.layout && (!s.layout.stateDeps || s.layout.stateDeps.length === 0)) {
      push({
        id: `inv15:missing-state-deps:${s.id}`,
        invariant: "INV-15:STATE-DEPENDENCY-DECLARATION",
        severity: "warn",
        subject: s.id,
        detail: `Surface "${s.id}" declares layout.appearCondition ("${s.layout.appearCondition}") without structured stateDeps[].`,
      });
    }
  }

  const violations = ALL_INVARIANTS.flatMap((k) => byInvariant[k]);
  return {
    version: graph.version,
    surfaceCount: graph.surfaces.length,
    topbarCount: graph.topbar.length,
    transitionCount: graph.transitions.length,
    reachableFromTitle: [...fromTitle].sort(),
    reachableFromGame: [...fromGame].sort(),
    byInvariant,
    violations,
  };
}

export interface RatchetDiff {
  newViolations: Violation[];
  resolvedBaselineIds: string[];
  stillOpenCount: number;
}

/** Compares current violations against a known baseline set of violation IDs (ratchet). */
export function diffAgainstBaseline(report: VerificationReport, baselineIds: readonly string[]): RatchetDiff {
  const known = new Set(baselineIds);
  const current = new Set(report.violations.map((v) => v.id));
  return {
    newViolations: report.violations.filter((v) => !known.has(v.id)),
    resolvedBaselineIds: baselineIds.filter((id) => !current.has(id)),
    stillOpenCount: report.violations.filter((v) => known.has(v.id)).length,
  };
}

/** Exports the UI state-transition graph as a Mermaid flowchart. */
export function toMermaid(graph: UiGraph): string {
  const lines = ["flowchart LR"];
  for (const t of graph.transitions) {
    const label = t.trigger.replace(/"/g, "'");
    const arrow = t.reversible ? "<-->" : "-->";
    lines.push(`  ${t.from.replace(/-/g, "_")} ${arrow}|"${label}"| ${t.to.replace(/-/g, "_")}`);
  }
  return lines.join("\n");
}
