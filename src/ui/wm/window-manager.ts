// Unified AAA WindowManager (Lot L1):
//   - Single drag + 8-edge resize + fold + maximize + dock/grid + bring-to-front manager
//   - Unified persistence via src/util/storage.ts (kerr.wm.v1:<id>)
//   - Automatic viewport re-clamp on window.resize for every attached window
//   - Exposed on window.__bh.ui.wm for e2e & TARS layout control

import { store } from "../../util/storage";
import { Z } from "../layers";
import { escapeLink } from "./escape-link";
import { applyEdgeResize, clampRect, gridTileRects, snapRect, WM_EDGES, type WmDockZone, type WmRect } from "./geometry";

export interface WmAttachSpec {
  id: string;
  el: HTMLElement;
  /** Drag handle selector or element inside `el` (defaults to first header / .k-modal-head / el). */
  handle?: HTMLElement | string | null;
  minW?: number;
  minH?: number;
  /** Default dock zone when first opened without saved geometry. */
  defaultZone?: WmDockZone;
  /** If true, keeps existing CSS positioning until the user drags/resizes/docks/tiles it. */
  lazyPosition?: boolean;
  /** If true, skips mounting the 8-way resize handles (e.g. if the surface already has its own or is fixed-size). */
  noResize?: boolean;
  /** If true, skips attaching drag listener (e.g. if the surface keeps a custom drag grip). */
  noDrag?: boolean;
  /** If true, participates in bring-to-front z-index stacking (default true). */
  manageZ?: boolean;
  /** Optional visibility predicate (defaults to connected && !hidden && offsetWidth > 0). */
  isOpen?: () => boolean;
}

interface PersistedWin {
  x: number;
  y: number;
  w: number;
  h: number;
  maximized?: boolean;
  folded?: boolean;
}

interface ManagedWin {
  spec: WmAttachSpec;
  rect: WmRect | null;
  maximized: boolean;
  folded: boolean;
  z: number;
  applied: boolean;
}

const STORE_PREFIX = "kerr.wm.v1:";
// Window z-index tier: [40..47] (ui/layers.ts — under the top bar 48 and its menus 49, the modals 50, alerts 60, toasts
// 70, tips 72: Sam's M3, PLAN-MENU-HAUT MH1); bumped to [200..299] in L2.
const Z_BASE = Z.windowMin;
const Z_MAX = Z.windowMax;

function topInsetPx(): number {
  if (typeof document === "undefined") return 58;
  const raw = getComputedStyle(document.documentElement).getPropertyValue("--tb-bottom").trim();
  const n = Number.parseFloat(raw);
  return Number.isFinite(n) && n > 0 ? Math.ceil(n) + 8 : 58;
}

function viewport(): { w: number; h: number } {
  return typeof window === "undefined" ? { w: 1440, h: 900 } : { w: window.innerWidth, h: window.innerHeight };
}

export class WindowManager {
  private wins = new Map<string, ManagedWin>();
  private zCursor: number = Z_BASE;
  private resizeWired = false;

  constructor() {
    // (a window that opens — registered on the Escape stack with its element — is brought to the front: ui/keys.ts)
    escapeLink.windowOpened = (el) => {
      for (const [id, w] of this.wins) if (w.spec.el === el) return this.focus(id);
    };
  }

  attach(spec: WmAttachSpec): () => void {
    this.ensureResizeListener();
    const saved = this.load(spec.id);
    const entry: ManagedWin = {
      spec,
      rect: saved ? { x: saved.x, y: saved.y, w: saved.w, h: saved.h } : null,
      maximized: Boolean(saved?.maximized),
      folded: Boolean(saved?.folded),
      z: Z_BASE,
      applied: false,
    };
    this.wins.set(spec.id, entry);

    const root = spec.el;
    root.classList.add("wm-win");
    root.dataset.wmId = spec.id;

    // 1. Click-to-focus bring-to-front
    const onFocus = () => this.focus(spec.id);
    if (spec.manageZ !== false) {
      root.addEventListener("pointerdown", onFocus, true);
      this.focus(spec.id);
    }

    // 2. Drag via handle
    const handleEl =
      typeof spec.handle === "string"
        ? (root.querySelector(spec.handle) as HTMLElement | null)
        : (spec.handle ?? (root.querySelector(".k-modal-head, header, .cp-head, .mp-head, .sp-head") as HTMLElement | null));

    const cleanups: (() => void)[] = [];
    if (!spec.noDrag && handleEl) {
      handleEl.classList.add("wm-handle");
      const onDragDown = (e: PointerEvent) => {
        if (e.button !== 0) return;
        if ((e.target as HTMLElement | null)?.closest("button, input, select, textarea, a")) return;
        e.preventDefault();
        this.focus(spec.id);
        if (entry.maximized) this.maximize(spec.id, false);
        const start = this.ensureRect(entry);
        const sx = e.clientX;
        const sy = e.clientY;
        handleEl.setPointerCapture(e.pointerId);
        const onMove = (ev: PointerEvent) => {
          const vp = viewport();
          entry.rect = clampRect(
            { x: start.x + ev.clientX - sx, y: start.y + ev.clientY - sy, w: start.w, h: start.h },
            vp,
            spec.minW ?? 280,
            spec.minH ?? 180,
            topInsetPx(),
          );
          this.apply(entry);
        };
        const onUp = () => {
          handleEl.removeEventListener("pointermove", onMove);
          handleEl.removeEventListener("pointerup", onUp);
          handleEl.removeEventListener("pointercancel", onUp);
          this.save(entry);
        };
        handleEl.addEventListener("pointermove", onMove);
        handleEl.addEventListener("pointerup", onUp);
        handleEl.addEventListener("pointercancel", onUp);
      };
      const onDblClick = (e: MouseEvent) => {
        if ((e.target as HTMLElement | null)?.closest("button, input, select, textarea, a")) return;
        this.maximize(spec.id, !entry.maximized);
      };
      handleEl.addEventListener("pointerdown", onDragDown);
      handleEl.addEventListener("dblclick", onDblClick);
      cleanups.push(() => {
        handleEl.removeEventListener("pointerdown", onDragDown);
        handleEl.removeEventListener("dblclick", onDblClick);
      });
    }

    // 3. 8-way resize grips
    const grips: HTMLElement[] = [];
    if (!spec.noResize) {
      for (const edge of WM_EDGES) {
        const g = document.createElement("div");
        g.className = `wm-rz wm-rz-${edge}`;
        g.dataset.wmEdge = edge;
        g.addEventListener("pointerdown", (e: PointerEvent) => {
          if (e.button !== 0) return;
          e.preventDefault();
          e.stopPropagation();
          this.focus(spec.id);
          if (entry.maximized) this.maximize(spec.id, false);
          const start = this.ensureRect(entry);
          const sx = e.clientX;
          const sy = e.clientY;
          g.setPointerCapture(e.pointerId);
          const onMove = (ev: PointerEvent) => {
            entry.rect = applyEdgeResize(
              start,
              edge,
              ev.clientX - sx,
              ev.clientY - sy,
              viewport(),
              spec.minW ?? 280,
              spec.minH ?? 180,
              topInsetPx(),
            );
            this.apply(entry);
          };
          const onUp = () => {
            g.removeEventListener("pointermove", onMove);
            g.removeEventListener("pointerup", onUp);
            g.removeEventListener("pointercancel", onUp);
            this.save(entry);
          };
          g.addEventListener("pointermove", onMove);
          g.addEventListener("pointerup", onUp);
          g.addEventListener("pointercancel", onUp);
        });
        root.append(g);
        grips.push(g);
      }
    }

    if (saved && !spec.lazyPosition) {
      this.apply(entry);
    }

    return () => {
      if (spec.manageZ !== false) root.removeEventListener("pointerdown", onFocus, true);
      for (const fn of cleanups) fn();
      for (const g of grips) g.remove();
      this.wins.delete(spec.id);
    };
  }

  /** Elevates window `id` to the top of the WindowManager z-index band [Z_BASE..Z_MAX]. */
  focus(id: string) {
    const target = this.wins.get(id);
    if (!target || target.spec.manageZ === false) return;
    if (this.zCursor >= Z_MAX) {
      // Rebase all managed windows cleanly in ascending z order starting at Z_BASE
      const ordered = [...this.wins.values()].filter((w) => w.spec.manageZ !== false).sort((a, b) => a.z - b.z);
      let next = Z_BASE;
      for (const w of ordered) {
        w.z = Math.min(Z_MAX - 1, next++);
        w.spec.el.style.zIndex = String(w.z);
      }
      this.zCursor = Math.min(Z_MAX - 1, next);
    }
    target.z = this.zCursor++;
    if (target.z > Z_MAX) target.z = Z_MAX;
    target.spec.el.style.zIndex = String(target.z);

    for (const [k, w] of this.wins) {
      w.spec.el.classList.toggle("wm-focused", k === id);
    }
  }

  dock(id: string, zone: WmDockZone) {
    const entry = this.wins.get(id);
    if (!entry) return;
    entry.maximized = false;
    entry.folded = false;
    entry.rect = snapRect(zone, viewport(), topInsetPx());
    this.apply(entry);
    this.focus(id);
    this.save(entry);
  }

  maximize(id: string, on = true) {
    const entry = this.wins.get(id);
    if (!entry) return;
    entry.maximized = on;
    entry.spec.el.classList.toggle("wm-maximized", on);
    if (on) {
      const vp = viewport();
      const top = topInsetPx();
      this.applyRect(entry.spec.el, { x: 10, y: top, w: vp.w - 20, h: vp.h - top - 10 });
    } else if (entry.rect) {
      this.apply(entry);
    }
    this.save(entry);
  }

  fold(id: string, on = true) {
    const entry = this.wins.get(id);
    if (!entry) return;
    entry.folded = on;
    entry.spec.el.classList.toggle("wm-folded", on);
    this.save(entry);
  }

  /** Arranges all currently open managed windows into a clean non-overlapping grid. */
  tile(): string[] {
    const open = [...this.wins.values()].filter((w) => this.isWinOpen(w));
    const rects = gridTileRects(open.length, viewport(), topInsetPx());
    for (let i = 0; i < open.length; i++) {
      const w = open[i]!;
      w.maximized = false;
      w.folded = false;
      w.rect = rects[i]!;
      this.apply(w);
      this.save(w);
    }
    return open.map((w) => w.spec.id);
  }

  /** Resets saved geometry for one or all managed windows. */
  reset(id?: string) {
    const list = id ? [this.wins.get(id)].filter((x): x is ManagedWin => Boolean(x)) : [...this.wins.values()];
    for (const w of list) {
      w.rect = null;
      w.maximized = false;
      w.folded = false;
      w.applied = false;
      w.spec.el.classList.remove("wm-positioned", "wm-maximized", "wm-folded");
      w.spec.el.style.left = "";
      w.spec.el.style.top = "";
      w.spec.el.style.width = "";
      w.spec.el.style.height = "";
      w.spec.el.style.right = "";
      w.spec.el.style.bottom = "";
      w.spec.el.style.transform = "";
      store.remove(`${STORE_PREFIX}${w.spec.id}`);
    }
  }

  /** Re-clamps every positioned window to the current viewport. */
  reclampAll() {
    const vp = viewport();
    const top = topInsetPx();
    for (const w of this.wins.values()) {
      if (w.maximized) {
        this.applyRect(w.spec.el, { x: 10, y: top, w: vp.w - 20, h: vp.h - top - 10 });
      } else if (w.rect && w.applied) {
        w.rect = clampRect(w.rect, vp, w.spec.minW ?? 280, w.spec.minH ?? 180, top);
        this.apply(w);
      }
    }
  }

  list(): string[] {
    return [...this.wins.keys()].sort();
  }

  state() {
    return [...this.wins.values()].map((w) => ({
      id: w.spec.id,
      open: this.isWinOpen(w),
      z: w.z,
      rect: w.rect,
      maximized: w.maximized,
      folded: w.folded,
    }));
  }

  private isWinOpen(w: ManagedWin): boolean {
    if (w.spec.isOpen) return w.spec.isOpen();
    const el = w.spec.el;
    return el.isConnected && !el.hidden && el.offsetWidth > 0;
  }

  private ensureRect(entry: ManagedWin): WmRect {
    if (entry.rect && entry.applied) return entry.rect;
    const b = entry.spec.el.getBoundingClientRect();
    const vp = viewport();
    const raw: WmRect =
      b.width > 40 && b.height > 40
        ? { x: b.left, y: b.top, w: b.width, h: b.height }
        : snapRect(entry.spec.defaultZone ?? "center", vp, topInsetPx());
    entry.rect = clampRect(raw, vp, entry.spec.minW ?? 280, entry.spec.minH ?? 180, topInsetPx());
    return entry.rect;
  }

  private apply(entry: ManagedWin) {
    if (!entry.rect) return;
    entry.applied = true;
    entry.spec.el.classList.add("wm-positioned");
    entry.spec.el.classList.toggle("wm-maximized", entry.maximized);
    entry.spec.el.classList.toggle("wm-folded", entry.folded);
    this.applyRect(entry.spec.el, entry.rect);
  }

  private applyRect(el: HTMLElement, r: WmRect) {
    el.style.position = "fixed";
    el.style.left = `${r.x}px`;
    el.style.top = `${r.y}px`;
    el.style.width = `${r.w}px`;
    el.style.height = `${r.h}px`;
    el.style.right = "auto";
    el.style.bottom = "auto";
    el.style.transform = "none";
    el.style.maxWidth = "none";
    el.style.maxHeight = "none";
  }

  private load(id: string): PersistedWin | null {
    const raw = store.get(`${STORE_PREFIX}${id}`);
    if (!raw) return null;
    try {
      const p = JSON.parse(raw) as Partial<PersistedWin>;
      if (typeof p.x === "number" && typeof p.y === "number" && typeof p.w === "number" && typeof p.h === "number") {
        return { x: p.x, y: p.y, w: p.w, h: p.h, maximized: Boolean(p.maximized), folded: Boolean(p.folded) };
      }
    } catch {
      // ignore corrupted entry
    }
    return null;
  }

  private save(entry: ManagedWin) {
    if (!entry.rect) return;
    store.set(
      `${STORE_PREFIX}${entry.spec.id}`,
      JSON.stringify({
        x: entry.rect.x,
        y: entry.rect.y,
        w: entry.rect.w,
        h: entry.rect.h,
        maximized: entry.maximized,
        folded: entry.folded,
      }),
    );
  }

  private ensureResizeListener() {
    if (this.resizeWired || typeof window === "undefined") return;
    this.resizeWired = true;
    window.addEventListener("resize", () => this.reclampAll());
  }
}

export const wm = new WindowManager();
