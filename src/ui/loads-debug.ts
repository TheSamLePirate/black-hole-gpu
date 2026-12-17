// The Labo's loads debugger — what the game prepares, seen as it happens (the Labo's ⋯ menu, ⇧F10, __bh.loads.debug, TARS's
// interface.open:loads). A window of the WindowManager's, for the expert:
// - on top, the timeline: the frames' strip (each column the frame that hurt most in it, coloured by its class I/V/A/B, the budget's
//   line), then one lane per family of work — the tracer's kernels, the other pipelines, the predictions, the load stages, the network,
//   the textures, the tiles, the workers —, each work a bar from its start to its end (striped while it runs, red when it failed, a
//   prediction coloured by its outcome), the marks as ticks; the last 15 s, 60 s or 5 min, paused at will; hover a bar for its detail,
//   click it to keep it in the inspector;
// - below, seven cards: the image, the compiles, the predictions, the player's wait, the tiles and textures, the assets and workers, the
//   GPU's time and memory — each with its tone, its figure and its rows (load/loads-debug-model.ts, tested under Bun).
// Read ten times a second while open (the timeline twenty), nothing while closed. Its sources: load/trace.ts (the works) and main.ts's
// (the renderer's compiles, the anticipation queue, the wait state, the tiles…).

import "./loads-debug.css";
import { tr } from "../i18n";
import {
  type Card,
  DEBUG_WINDOWS,
  type DebugSources,
  type DebugWindow,
  debugCards,
  frameBuckets,
  frameHeight,
  LANE_NAMES,
  overallTone,
  spanLines,
  spanTone,
  type Tone,
  tickStep,
} from "../load/loads-debug-model";
import { type LoadTrace, packRows, TRACE_LANES, type TraceLane, type TraceSpan } from "../load/trace";
import { h } from "./kit";
import { onEscape } from "./keys";
import { wm } from "./wm/window-manager";

export interface LoadsDebugDeps {
  trace: LoadTrace;
  /** the systems' states now (main.ts) */
  sources: () => DebugSources;
  /** the trace and the memory as JSON, for the clipboard (the same as __bh.loads.trace()) */
  dump: () => unknown;
}

/** each lane's colour (its bars when done; the tones override: running striped, failed red, a prediction's outcome) */
const LANE_COLOUR: Record<TraceLane, string> = {
  kernels: "#b48cff",
  pipelines: "#7c9dff",
  ahead: "#3ddc84",
  stages: "#ffd166",
  network: "#5ad1e6",
  textures: "#ff8fc8",
  tiles: "#7cd6ff",
  workers: "#c7d36f",
};
const TONE_COLOUR: Record<Tone, string> = { idle: "#6d7c8f", ok: "#3ddc84", busy: "#7cd6ff", warn: "#ffb547", bad: "#ff5a5a" };
const CLASS_COLOUR = { I: "#3ddc84", V: "#7cd6ff", A: "#ffb547", B: "#ff5a5a" } as const;

const LABEL_W = 148;
const AXIS_H = 18;
const STRIP_H = 44;
const ROW_H = 8;
const ROW_GAP = 2;
const LANE_PAD = 5;
const MAX_ROWS = 5;

interface Hit {
  x: number;
  y: number;
  w: number;
  h: number;
  span: TraceSpan;
}

export class LoadsDebugWindow {
  readonly el: HTMLElement;
  private canvas = h("canvas", { class: "ld-canvas", dataset: { testid: "loads-debug-timeline" } }) as HTMLCanvasElement;
  private tip = h("div", { class: "ld-tip", hidden: true, role: "tooltip" });
  private inspector = h("div", { class: "ld-inspector", dataset: { testid: "loads-debug-inspector" } });
  private cardsEl = h("div", { class: "ld-cards", dataset: { testid: "loads-debug-cards" } });
  private light = h("i", { class: "ld-light", "aria-hidden": "true" });
  private titleEl = h("b", { class: "ld-title" });
  private subEl = h("span", { class: "ld-sub" });
  private winBtns = new Map<DebugWindow, HTMLButtonElement>();
  private pauseBtn: HTMLButtonElement;
  private copyBtn: HTMLButtonElement;
  private clearBtn: HTMLButtonElement;
  private closeBtn: HTMLButtonElement;
  private legend = h("div", { class: "ld-legend" });
  private unEscape?: () => void;
  private raf = 0;
  private lastDraw = 0;
  private lastCards = 0;
  private cardsKey = "";
  private windowS: DebugWindow = 60;
  /** paused: the time the timeline holds [ms, the page's clock]; null: live */
  private frozenAt: number | null = null;
  private hits: Hit[] = [];
  private hover: TraceSpan | null = null;
  private pinned: TraceSpan | null = null;
  /** the frame budget the strip's line shows (the sources' last read) [ms] */
  private budgetMs = 0;
  private resize = new ResizeObserver(() => (this.lastDraw = 0));

  constructor(private d: LoadsDebugDeps) {
    const btn = (cls: string, testid: string, onclick: () => void) =>
      h("button", { type: "button", class: `ld-btn ${cls}`, dataset: { testid }, onclick }) as HTMLButtonElement;
    for (const w of DEBUG_WINDOWS) {
      const b = btn("ld-seg", `loads-debug-window-${w}`, () => this.setWindow(w));
      b.textContent = w < 60 ? `${w} s` : `${w / 60} min`;
      this.winBtns.set(w, b);
    }
    this.pauseBtn = btn("ld-pause", "loads-debug-pause", () => this.setPaused(this.frozenAt === null));
    this.copyBtn = btn("", "loads-debug-copy", () => void this.copy());
    this.clearBtn = btn("", "loads-debug-clear", () => this.clear());
    this.closeBtn = btn("ld-close", "loads-debug-close", () => this.toggle(false));
    this.closeBtn.textContent = "×";
    this.el = h(
      "section",
      {
        id: "loads-debug",
        class: "loads-debug",
        hidden: true,
        dataset: { testid: "loads-debug", window: "60", paused: "0" },
        role: "dialog",
      },
      h(
        "header",
        { class: "ld-head" },
        this.light,
        h("div", { class: "ld-names" }, this.titleEl, this.subEl),
        h("div", { class: "ld-segs", role: "group" }, ...this.winBtns.values()),
        this.pauseBtn,
        this.copyBtn,
        this.clearBtn,
        this.closeBtn,
      ),
      h("div", { class: "ld-timeline" }, this.canvas, this.tip),
      this.inspector,
      this.legend,
      this.cardsEl,
    );
    // (the game's keys not taken while the pointer works here: the window's own keys only — Escape closes it, through the stack)
    this.el.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") e.stopPropagation();
    });
    this.canvas.addEventListener("pointermove", (e) => this.onMove(e));
    this.canvas.addEventListener("pointerleave", () => {
      this.hover = null;
      this.tip.hidden = true;
    });
    this.canvas.addEventListener("click", (e) => {
      const s = this.spanAt(e);
      this.pinned = s && this.pinned?.id !== s.id ? s : null;
      this.inspect();
    });
    document.body.append(this.el);
    wm.attach({ id: "loads-debug", el: this.el, handle: ".ld-head", minW: 560, minH: 360, lazyPosition: true, isOpen: () => this.isOpen });
    this.resize.observe(this.canvas);
  }

  get isOpen() {
    return !this.el.hidden;
  }

  toggle(open = !this.isOpen) {
    if (open === this.isOpen) {
      if (open) wm.focus("loads-debug");
      return;
    }
    this.el.hidden = !open;
    this.unEscape?.();
    this.unEscape = open ? onEscape(() => this.toggle(false), this.el) : undefined;
    cancelAnimationFrame(this.raf);
    if (!open) return;
    wm.focus("loads-debug");
    this.words();
    this.inspect();
    this.lastDraw = 0;
    this.lastCards = 0;
    const tick = (t: number) => {
      this.frame(t);
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  setWindow(w: DebugWindow) {
    this.windowS = w;
    this.el.dataset.window = String(w);
    for (const [k, b] of this.winBtns) b.classList.toggle("on", k === w);
    this.lastDraw = 0;
  }

  setPaused(p: boolean) {
    this.frozenAt = p ? performance.now() : null;
    this.el.dataset.paused = p ? "1" : "0";
    this.words();
    this.lastDraw = 0;
  }

  /** what the window shows now, for __bh and the e2e: its window, its pause, its cards' tones, the spans drawn */
  state() {
    return {
      open: this.isOpen,
      windowS: this.windowS,
      paused: this.frozenAt !== null,
      tone: this.el.dataset.tone ?? "idle",
      cards: Object.fromEntries([...this.cardsEl.querySelectorAll<HTMLElement>(".ld-card")].map((c) => [c.dataset.card, c.dataset.tone])),
      spansDrawn: this.hits.length,
      pinned: this.pinned?.label ?? null,
      // (each lane's last 8 bars drawn: their lane, name, whether running, their middle on the page [CSS px] — for a real pointer in
      // the e2e)
      bars: (() => {
        const r = this.canvas.getBoundingClientRect();
        const per = new Map<TraceLane, Hit[]>();
        for (const b of this.hits) per.set(b.span.lane, [...(per.get(b.span.lane) ?? []), b].slice(-8));
        return [...per.values()].flat().map((b) => ({
          lane: b.span.lane,
          label: b.span.label,
          running: b.span.end === null,
          x: Math.round(r.left + b.x + b.w / 2),
          y: Math.round(r.top + b.y + b.h / 2),
        }));
      })(),
    };
  }

  // ———————————————————————————————— the loop

  private frame(t: number) {
    if (t - this.lastCards >= 100) {
      this.lastCards = t;
      this.cards();
    }
    if (t - this.lastDraw >= 50) {
      this.lastDraw = t;
      this.draw();
    }
  }

  /** the words in the language of the moment (the window is built once) */
  private words() {
    this.titleEl.textContent = tr({ fr: "Chargements · débogueur", en: "Loads · debugger" });
    this.subEl.textContent = tr({
      fr: "compilations, prédictions, préchargements, tuiles, textures, workers, mémoire",
      en: "compiles, predictions, preloads, tiles, textures, workers, memory",
    });
    this.pauseBtn.textContent = this.frozenAt === null ? tr({ fr: "Figer", en: "Freeze" }) : tr({ fr: "Reprendre", en: "Resume" });
    this.pauseBtn.classList.toggle("on", this.frozenAt !== null);
    this.copyBtn.textContent = tr({ fr: "Copier la trace", en: "Copy trace" });
    this.copyBtn.title = tr({
      fr: "La trace entière en JSON (comme __bh.loads.trace())",
      en: "The whole trace as JSON (as __bh.loads.trace())",
    });
    this.clearBtn.textContent = tr({ fr: "Effacer", en: "Clear" });
    this.clearBtn.title = tr({ fr: "Vide la trace (les travaux en cours restent)", en: "Empties the trace (works running stay)" });
    this.closeBtn.title = tr({ fr: "Fermer (Échap)", en: "Close (Esc)" });
    for (const [k, b] of this.winBtns) b.classList.toggle("on", k === this.windowS);
    this.legend.replaceChildren(
      ...(
        [
          ["busy", { fr: "en cours", en: "running" }],
          ["ok", { fr: "fini · prête à temps", en: "done · ready in time" }],
          ["warn", { fr: "en retard", en: "late" }],
          ["bad", { fr: "échec · bloqué > 60 s", en: "failed · stuck > 60 s" }],
          ["idle", { fr: "abandonnée", en: "dropped" }],
        ] as const
      ).map(([tone, words]) => h("span", { class: `ld-key ld-${tone}` }, h("i", {}), tr(words))),
      h(
        "span",
        { class: "ld-key-note" },
        tr({
          fr: "voies : 2▸ en cours · total · ✕ échecs · +n masquées — mémoire GPU estimée à la création",
          en: "lanes: 2▸ running · total · ✕ failures · +n hidden — GPU memory estimated at creation",
        }),
      ),
    );
  }

  private async copy() {
    const text = JSON.stringify(this.d.dump(), null, 1);
    try {
      await navigator.clipboard.writeText(text);
      this.copyBtn.textContent = tr({ fr: "Copiée ✓", en: "Copied ✓" });
    } catch {
      this.copyBtn.textContent = tr({ fr: "Presse-papiers refusé", en: "Clipboard refused" });
    }
    setTimeout(() => this.words(), 1500);
  }

  clear() {
    // (the works running stay: their ends are still to come)
    const running = this.d.trace.running();
    this.d.trace.reset();
    for (const s of running) this.d.trace.span(s.lane, s.label, s.start, s.start, true, { ...s.detail, note: "cleared while running" });
    this.pinned = null;
    this.inspect();
    this.lastDraw = 0;
  }

  // ———————————————————————————————— the cards

  private cards() {
    const s = this.d.sources();
    this.budgetMs = s.budgetMs;
    const cards = debugCards(s);
    const tone = overallTone(cards);
    this.el.dataset.tone = tone;
    this.light.style.setProperty("--ld-tone", TONE_COLOUR[tone]);
    const key = JSON.stringify(cards) + tr({ fr: "fr", en: "en" });
    if (key === this.cardsKey) return;
    this.cardsKey = key;
    this.cardsEl.replaceChildren(...cards.map((c) => this.card(c)));
  }

  private card(c: Card): HTMLElement {
    const v = (x: Card["rows"][number]["v"]) => (typeof x === "string" ? x : tr(x));
    return h(
      "article",
      { class: `ld-card ld-${c.tone}`, dataset: { card: c.id, tone: c.tone, testid: `loads-debug-card-${c.id}` } },
      h("header", {}, h("i", { class: "ld-dot" }), h("span", {}, tr(c.title))),
      h("div", { class: "ld-big" }, h("b", {}, c.big), h("small", {}, tr(c.unit))),
      h("div", { class: "ld-csub" }, tr(c.sub)),
      c.meter === null ? null : h("div", { class: "ld-meter" }, h("b", { style: `width:${Math.round(c.meter * 100)}%` })),
      h(
        "dl",
        {},
        ...c.rows.flatMap((r) => [h("dt", { title: tr(r.k) }, tr(r.k)), h("dd", { class: r.tone ? `ld-t-${r.tone}` : "" }, v(r.v))]),
      ),
    );
  }

  // ———————————————————————————————— the timeline

  private draw() {
    const cv = this.canvas;
    const now = this.frozenAt ?? performance.now();
    // (a page younger than the window: the timeline from its start — the boot's works across the whole width, not in its last tenth)
    const spanS = Math.min(this.windowS, Math.max(5, now / 1000));
    const t0 = now - spanS * 1000;
    const win = this.d.trace.window(t0, now);
    const packed = packRows(win.spans, now, MAX_ROWS);
    const lanes = TRACE_LANES.map((lane) => ({ lane, rows: packed.get(lane)?.rows ?? [], hidden: packed.get(lane)?.hidden ?? 0 }));
    const laneH = (n: number) => LANE_PAD * 2 + Math.max(1, n) * (ROW_H + ROW_GAP) - ROW_GAP;
    const cssW = Math.max(320, cv.clientWidth || 640);
    const cssH = AXIS_H + STRIP_H + lanes.reduce((a, l) => a + laneH(l.rows.length), 0) + 4;
    const dpr = Math.min(2, devicePixelRatio || 1);
    if (cv.width !== Math.round(cssW * dpr) || cv.height !== Math.round(cssH * dpr)) {
      cv.width = Math.round(cssW * dpr);
      cv.height = Math.round(cssH * dpr);
      cv.style.height = `${cssH}px`;
    }
    const g = cv.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, cssW, cssH);
    const plotW = cssW - LABEL_W - 8;
    const X = (t: number) => LABEL_W + ((t - t0) / (now - t0)) * plotW;
    g.font = "10px ui-monospace, SFMono-Regular, Menlo, monospace";
    g.textBaseline = "middle";

    // (the axis: its ticks back from now, a faint grid down the lanes)
    const step = tickStep(spanS);
    g.fillStyle = "rgba(190, 215, 240, 0.55)";
    g.strokeStyle = "rgba(160, 210, 255, 0.07)";
    g.lineWidth = 1;
    for (let s = 0; s <= spanS; s += step) {
      const x = Math.round(X(now - s * 1000)) + 0.5;
      g.beginPath();
      g.moveTo(x, AXIS_H - 4);
      g.lineTo(x, cssH);
      g.stroke();
      const label = s === 0 ? tr({ fr: "maintenant", en: "now" }) : s >= 60 && s % 60 === 0 ? `−${s / 60} min` : `−${s} s`;
      g.textAlign = s === 0 ? "right" : "center";
      g.fillText(label, s === 0 ? x - 3 : x, AXIS_H / 2);
    }

    // (the frames' strip: each column the frame that hurt most, its class's colour; the budget's line)
    let y = AXIS_H;
    g.fillStyle = "rgba(0, 0, 0, 0.28)";
    g.fillRect(LABEL_W, y, plotW, STRIP_H);
    this.label(g, tr({ fr: "Images", en: "Frames" }), `${win.frames.length}`, y, STRIP_H);
    const cols = Math.max(1, Math.floor(plotW / 2));
    const buckets = frameBuckets(win.frames, t0, now, cols);
    for (let i = 0; i < cols; i++) {
      const b = buckets[i];
      if (!b) continue;
      const hh = Math.max(1, frameHeight(b.ms) * (STRIP_H - 4));
      g.fillStyle = CLASS_COLOUR[b.cls];
      g.globalAlpha = b.cls === "I" ? 0.55 : 0.95;
      g.fillRect(LABEL_W + i * (plotW / cols), y + STRIP_H - 2 - hh, Math.max(1, plotW / cols - 0.5), hh);
    }
    g.globalAlpha = 1;
    const budget = this.budgetMs;
    if (budget > 0) {
      const by = y + STRIP_H - 2 - frameHeight(budget) * (STRIP_H - 4);
      g.setLineDash([4, 3]);
      g.strokeStyle = "rgba(255, 255, 255, 0.45)";
      g.beginPath();
      g.moveTo(LABEL_W, Math.round(by) + 0.5);
      g.lineTo(LABEL_W + plotW, Math.round(by) + 0.5);
      g.stroke();
      g.setLineDash([]);
    }
    y += STRIP_H;

    // (the lanes: their name and counts, their rows of bars, the marks)
    const counts = this.d.trace.laneCounts();
    const hits: Hit[] = [];
    const phase = (performance.now() / 40) % 8;
    for (const [li, L] of lanes.entries()) {
      const H = laneH(L.rows.length);
      if (li % 2 === 0) {
        g.fillStyle = "rgba(255, 255, 255, 0.025)";
        g.fillRect(0, y, cssW, H);
      }
      const c = counts[L.lane];
      this.label(
        g,
        tr(LANE_NAMES[L.lane].name),
        `${c.running ? `${c.running}▸ ` : ""}${c.begun}${c.failed ? ` ✕${c.failed}` : ""}${L.hidden ? ` +${L.hidden}` : ""}`,
        y,
        H,
        LANE_COLOUR[L.lane],
      );
      for (const [ri, row] of L.rows.entries()) {
        const ry = y + LANE_PAD + ri * (ROW_H + ROW_GAP);
        for (const s of row) {
          const x0 = Math.max(LABEL_W, X(s.start));
          const x1 = Math.min(LABEL_W + plotW, X(s.end ?? now));
          const w = Math.max(2, x1 - x0);
          const tone = spanTone(s, now);
          const colour =
            tone === "bad"
              ? TONE_COLOUR.bad
              : L.lane === "ahead" || tone === "warn" || tone === "idle"
                ? TONE_COLOUR[tone]
                : LANE_COLOUR[L.lane];
          g.fillStyle = colour;
          g.globalAlpha = s.end === null ? 0.9 : tone === "idle" ? 0.45 : 0.78;
          this.bar(g, x0, ry, w, ROW_H);
          if (s.end === null && w > 6) this.stripes(g, x0, ry, w, ROW_H, phase);
          if (s.id === this.pinned?.id || s.id === this.hover?.id) {
            g.globalAlpha = 1;
            g.strokeStyle = "#ffffff";
            g.lineWidth = 1.5;
            g.strokeRect(x0 - 1, ry - 1, w + 2, ROW_H + 2);
          }
          g.globalAlpha = 1;
          // (its name inside a bar long enough to hold it)
          if (w > 70) {
            g.fillStyle = "rgba(6, 10, 18, 0.88)";
            g.textAlign = "left";
            g.fillText(this.fit(g, s.label, w - 6), x0 + 3, ry + ROW_H / 2 + 0.5);
          }
          hits.push({ x: x0, y: ry, w, h: ROW_H, span: s });
        }
      }
      // (the lane's marks: a tick on its top)
      g.fillStyle = LANE_COLOUR[L.lane];
      for (const m of win.marks) if (m.lane === L.lane) g.fillRect(Math.round(X(m.t)), y + 1, 1.5, 3);
      y += H;
    }
    this.hits = hits;
    this.canvas.dataset.spans = String(hits.length);
    this.canvas.dataset.frames = String(win.frames.length);

    // (now: a line at the right edge, glowing while live)
    const nx = Math.round(X(now)) - 0.5;
    g.strokeStyle = this.frozenAt === null ? "rgba(124, 214, 255, 0.9)" : "rgba(255, 181, 71, 0.9)";
    g.shadowColor = g.strokeStyle;
    g.shadowBlur = 6;
    g.beginPath();
    g.moveTo(nx, AXIS_H);
    g.lineTo(nx, cssH);
    g.stroke();
    g.shadowBlur = 0;
    if (this.pinned) this.inspect();
  }

  private label(g: CanvasRenderingContext2D, name: string, count: string, y: number, hh: number, colour?: string) {
    g.textAlign = "left";
    if (colour) {
      g.fillStyle = colour;
      g.fillRect(6, y + hh / 2 - 3, 6, 6);
    }
    g.fillStyle = "rgba(225, 238, 252, 0.92)";
    g.font = "600 10.5px system-ui, sans-serif";
    g.fillText(this.fit(g, name, LABEL_W - 60), colour ? 17 : 6, y + hh / 2);
    g.font = "10px ui-monospace, SFMono-Regular, Menlo, monospace";
    g.fillStyle = "rgba(160, 190, 220, 0.8)";
    g.textAlign = "right";
    g.fillText(count, LABEL_W - 8, y + hh / 2);
  }

  private bar(g: CanvasRenderingContext2D, x: number, y: number, w: number, hh: number) {
    const r = Math.min(3, w / 2, hh / 2);
    g.beginPath();
    g.roundRect(x, y, w, hh, r);
    g.fill();
  }

  /** a running work's moving stripes */
  private stripes(g: CanvasRenderingContext2D, x: number, y: number, w: number, hh: number, phase: number) {
    g.save();
    g.beginPath();
    g.roundRect(x, y, w, hh, Math.min(3, hh / 2));
    g.clip();
    g.strokeStyle = "rgba(255, 255, 255, 0.35)";
    g.lineWidth = 2;
    for (let sx = x - hh + phase - 8; sx < x + w; sx += 8) {
      g.beginPath();
      g.moveTo(sx, y + hh);
      g.lineTo(sx + hh, y);
      g.stroke();
    }
    g.restore();
  }

  private fit(g: CanvasRenderingContext2D, s: string, w: number): string {
    if (g.measureText(s).width <= w) return s;
    let lo = 0,
      hi = s.length;
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (g.measureText(`${s.slice(0, m)}…`).width <= w) lo = m;
      else hi = m - 1;
    }
    return lo ? `${s.slice(0, lo)}…` : "";
  }

  private spanAt(e: MouseEvent): TraceSpan | null {
    const r = this.canvas.getBoundingClientRect();
    const x = e.clientX - r.left,
      y = e.clientY - r.top;
    // (the last drawn on top: the latest)
    for (let i = this.hits.length - 1; i >= 0; i--) {
      const hb = this.hits[i]!;
      if (x >= hb.x - 2 && x <= hb.x + hb.w + 2 && y >= hb.y - 1 && y <= hb.y + hb.h + 1) return hb.span;
    }
    return null;
  }

  private onMove(e: PointerEvent) {
    const s = this.spanAt(e);
    this.hover = s;
    this.canvas.style.cursor = s ? "pointer" : "default";
    if (!s) {
      this.tip.hidden = true;
      return;
    }
    const now = this.frozenAt ?? performance.now();
    const { title, lines } = spanLines(s, now);
    this.tip.replaceChildren(h("b", {}, title), ...lines.map((l) => h("div", {}, tr(l))));
    this.tip.hidden = false;
    const r = this.canvas.getBoundingClientRect();
    const x = e.clientX - r.left,
      y = e.clientY - r.top;
    const tw = this.tip.offsetWidth;
    this.tip.style.left = `${Math.min(Math.max(4, x + 14), r.width - tw - 4)}px`;
    this.tip.style.top = `${y + 16}px`;
  }

  /** the pinned work's detail under the timeline, kept up to date while it runs */
  private inspect() {
    const s = this.pinned;
    this.inspector.dataset.pinned = s ? "1" : "0";
    if (!s) {
      this.inspector.textContent = tr({
        fr: "Survolez une barre pour son détail ; cliquez-la pour la garder ici.",
        en: "Hover a bar for its detail; click it to keep it here.",
      });
      return;
    }
    const { title, lines } = spanLines(s, this.frozenAt ?? performance.now());
    this.inspector.replaceChildren(
      h("i", { class: "ld-dot", style: `background:${LANE_COLOUR[s.lane]}` }),
      h("b", {}, title),
      ...lines.map((l) => h("span", {}, tr(l))),
    );
  }
}
