// PLAN-SCANNER-AAA SC5 — the scanner's « ident » labels: the named things of the view (the overlay's marks — the real traffic, the
// ships, the map's objects: controller/traffic.ts TrafficMark) the scan has reached, at most SCAN_LABELS_MAX, the nearest first,
// each with its class and its distance. A label comes in as the pulse's front passes its distance (it shines, then settles), or as
// the held scan's front does; it goes with the scan. The overlay draws them (ui/overlay.ts drawScanLabels) — brackets round the
// object, its class over its name.
//
// Pure (scanLabels — tested under Bun).

import type { ScanMode, ScanView } from "./state";

/** the labels the scan shows at most */
export const SCAN_LABELS_MAX = 12;

/** a named thing of the view: its id (its kind by its prefix: `sea:` a ship, `gis:` a map's object, `lh:` a lighthouse — PLAN-PHARES-AAA
 *  PH7 —, else an aircraft), its distance
 *  from the eye [m], its name, its look now (0 … 1: hidden behind the scene, 1 seen) */
export interface ScanMarkIn {
  id: string;
  dist: number;
  label: string;
  seen: number;
  /** its class when its id does not say it (SC4 a summit, SC5 a building — the samples read back: scanner/samples.ts) */
  cls?: ScanLabelClass;
  /** the mode that shows it (default ident; a summit, the topo mode) */
  mode?: ScanMode;
  /** SC5: the F-35's radar's word on it — locked, designated (radar/picture.ts lock, selected) */
  tag?: "lock" | "designated";
}

export type ScanLabelClass = "aircraft" | "ship" | "object" | "building" | "summit" | "lighthouse";

export interface ScanLabel {
  id: string;
  cls: ScanLabelClass;
  /** 0 … 1 */
  alpha: number;
  /** the front's flash as it reaches it (0 … 1) */
  flash: number;
  name: string;
  dist: number;
  tag?: "lock" | "designated";
}

/** the fronts this frame (scanner/pass.ts scanInputs: the pulse's radius and age, the held scan's radius and level) */
export interface ScanFronts {
  waveR: number;
  waveWidth: number;
  heldR: number;
}

export const scanLabelClass = (id: string): ScanLabelClass =>
  id.startsWith("sea:") ? "ship" : id.startsWith("gis:") ? "object" : id.startsWith("lh:") ? "lighthouse" : "aircraft";

/**
 * The labels this frame: the marks within the reach of the ident mode's fronts — the pulse's (while it runs: its trail fading with
 * it) or the held scan's (eased in by its front, held, dissolved with its level) —, seen, the nearest SCAN_LABELS_MAX.
 */
export function scanLabels(marks: readonly ScanMarkIn[], view: ScanView, f: ScanFronts, max = SCAN_LABELS_MAX): ScanLabel[] {
  const out: ScanLabel[] = [];
  for (const m of marks) {
    const mode = m.mode ?? "ident";
    const wave = view.wave?.mode === mode ? view.wave : null;
    const held = view.held > 0 && view.mode === mode ? view.held : 0;
    if (!wave && !held) continue;
    if (!(m.dist >= 0) || m.seen <= 0.02) continue;
    let a = 0;
    let flash = 0;
    if (wave && m.dist <= f.waveR) {
      // (the pulse's end fades it — as the shader's: smoothstep(0.82, 1, k))
      const t = Math.min(1, Math.max(0, (wave.k - 0.82) / 0.18));
      a = 1 - t * t * (3 - 2 * t);
      flash = Math.exp(-Math.max(f.waveR - m.dist, 0) / (3 * Math.max(f.waveWidth, 1)));
    }
    if (held && m.dist <= f.heldR) a = Math.max(a, view.heldPhase === "out" ? held : 1);
    if (a <= 0.01) continue;
    out.push({
      id: m.id,
      cls: m.cls ?? scanLabelClass(m.id),
      alpha: a * m.seen,
      flash: flash * a,
      name: m.label,
      dist: m.dist,
      ...(m.tag ? { tag: m.tag } : {}),
    });
  }
  // (the radar's own first — locked, designated —, then the nearest)
  out.sort((p, q) => (p.tag ? 0 : 1) - (q.tag ? 0 : 1) || p.dist - q.dist);
  return out.slice(0, max);
}

/** how much a mode shows this frame (0 … 1): its pulse's (fading at its end, as the shader's) or its held scan's level — the aimed
 *  point's reticle in the structure mode (SC2) */
export function scanModeAlpha(view: ScanView, mode: ScanMode): number {
  let a = 0;
  if (view.wave?.mode === mode) {
    const t = Math.min(1, Math.max(0, (view.wave.k - 0.82) / 0.18));
    a = 1 - t * t * (3 - 2 * t);
  }
  if (view.held > 0 && view.mode === mode) a = Math.max(a, view.held);
  return a;
}
