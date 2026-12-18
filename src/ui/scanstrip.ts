// PLAN-SCANNER-AAA SC7 — the scanner's strip: while the scan shows, a thin band under the top bar says what it is — its mode, the
// pulse or the held scan — and its legend: the load mode's states with their tiles counted (renderer.scanLoad), the relief's and the
// identification's colours, the structure's and the space's lines. Its colours are the shader's (shaders/scanner.wgsl loadColour,
// identClass, topoInk, spaceInk).
//
// The model is pure (scanStripModel — tested under Bun); the DOM rewritten only when it changes.

import { t } from "../i18n";
import type { ScanMode, ScanView } from "../scanner/state";

export interface ScanStripItem {
  /** a CSS colour (its swatch); none: text only */
  colour?: string;
  text: string;
  count?: number;
}

export interface ScanStripModel {
  mode: ScanMode;
  /** "pulse" or "held" */
  how: "pulse" | "held";
  legend: ScanStripItem[];
}

const rgb = (r: number, g: number, b: number) => `rgb(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)})`;

/** the mode the strip names: the held scan's while it shows, else the pulse's */
export function scanStripModel(view: ScanView | null, load: Record<string, number> | null): ScanStripModel | null {
  if (!view?.active) return null;
  const held = view.held > 0;
  const mode = held ? view.mode : (view.wave?.mode ?? view.mode);
  const legend: ScanStripItem[] = [];
  switch (mode) {
    case "load": {
      const L = load ?? {};
      legend.push(
        { colour: rgb(0.2, 0.95, 0.55), text: t("drawn"), count: L.fine ?? 0 },
        { colour: rgb(0.95, 0.9, 0.25), text: t("stand-in"), count: L.coarse ?? 0 },
        { colour: rgb(1, 0.72, 0.15), text: t("waiting"), count: L.waiting ?? 0 },
        { colour: rgb(1, 0.25, 0.85), text: t("on its way"), count: L.inFlight ?? 0 },
        { colour: rgb(1, 0.18, 0.12), text: t("in error"), count: L.failed ?? 0 },
      );
      break;
    }
    case "topo":
      legend.push(
        { colour: rgb(0.18, 0.52, 0.3), text: "0 m" },
        { colour: rgb(0.78, 0.62, 0.32), text: "800 m" },
        { colour: rgb(0.5, 0.38, 0.34), text: "2 800 m" },
        { colour: rgb(1, 0.65, 0.1), text: t("slope > 15°") },
        { colour: rgb(1, 0.12, 0.08), text: t("above the craft") },
      );
      break;
    case "ident":
      legend.push(
        { colour: rgb(1, 0.35, 0.85), text: t("building") },
        { colour: rgb(1, 0.72, 0.2), text: t("bridge") },
        { colour: rgb(1, 0.92, 0.25), text: t("pylon") },
        { colour: rgb(0.7, 1, 1), text: t("turbine") },
        { colour: rgb(0.3, 1, 0.4), text: t("tree") },
        { colour: rgb(0.25, 0.55, 1), text: t("water") },
      );
      break;
    case "space":
      legend.push(
        { colour: rgb(0.35, 0.85, 1), text: t("orbit") },
        { colour: rgb(0.4, 1, 0.5), text: t("prograde") },
        { colour: rgb(1, 0.75, 0.25), text: t("sphere of influence") },
        { colour: rgb(1, 0.6, 0.2), text: t("shadow") },
      );
      break;
    default:
      legend.push(
        { colour: rgb(0.85, 0.97, 1), text: t("mesh") },
        { colour: rgb(1, 0.7, 0.3), text: t("edges") },
        { colour: rgb(1, 0.92, 0.7), text: t("coasts") },
      );
  }
  return { mode, how: held ? "held" : "pulse", legend };
}

/** The strip's element: under the top bar, centred; shown while the scan shows. */
export class ScanStrip {
  readonly el: HTMLDivElement;
  private key = "";
  constructor(
    parent: HTMLElement,
    private names: (m: ScanMode) => string,
  ) {
    const el = document.createElement("div");
    el.id = "scan-strip";
    el.setAttribute("role", "status");
    el.style.cssText =
      "position:fixed;left:50%;top:86px;transform:translateX(-50%);z-index:22;pointer-events:none;display:none;" +
      "font:600 11px/1 var(--mono, ui-monospace, monospace);letter-spacing:.06em;color:#e8f6ff;" +
      "background:rgba(4,12,20,.62);border:1px solid rgba(124,214,255,.45);border-radius:3px;padding:5px 10px;" +
      "box-shadow:0 0 12px rgba(124,214,255,.18);white-space:nowrap";
    parent.append(el);
    this.el = el;
  }
  /** `shown`: the scanner's labels on (settings.scannerLabels — its texts: the labels and this strip) */
  update(view: ScanView | null, load: Record<string, number> | null, shown = true): void {
    const m = shown ? scanStripModel(view, load) : null;
    const key = m ? JSON.stringify(m) + this.names(m.mode) : "";
    if (key === this.key) return;
    this.key = key;
    if (!m) {
      this.el.style.display = "none";
      this.el.dataset.mode = "";
      return;
    }
    this.el.style.display = "block";
    this.el.dataset.mode = m.mode;
    this.el.dataset.how = m.how;
    const head = `<span style="color:#7cd6ff">◉ ${t("SCANNER")}</span> · ${this.names(m.mode).toUpperCase()} · ${m.how === "held" ? t("HELD") : t("PULSE")}`;
    const items = m.legend
      .map(
        (i) =>
          `<span style="margin-left:10px;opacity:.92">${i.colour ? `<i style="display:inline-block;width:8px;height:8px;margin-right:4px;background:${i.colour};vertical-align:-1px"></i>` : ""}${i.text}${i.count !== undefined ? ` <b>${i.count}</b>` : ""}</span>`,
      )
      .join("");
    this.el.innerHTML = head + items;
  }
}
