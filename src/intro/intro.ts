// The intro (PLAN-TITRE-AAA E1, docs/PLAN-AVANT-JEU-AAA.md), in place of the old loading screen: its sequence plays from the page's
// first paint — the words in CSS (index.html, intro.css), the black hole in its Worker, which index.html starts (src/intro/worker.ts)
// —; this takes both over: follows the boot's stages (the orb's state, the stage, the percentage, the detail on a click), lets a
// key, a click or a touch pass the sequence, hands the name over to the title's logo when the sequence ends, and lifts once the
// game's first image and the assets it needs (its sky) are in — or on "Enter now". The black hole then stays behind the title, if
// one is open (keepBehind), until the title closes: the game's own scene is there under it. Afterwards, assets loaded on demand
// show in a small pill.

import markUrl from "../../assets/title/kerr-mark.webp";
import milkyWayUrl from "../../assets/title/milkyway-soft.webp";
import { t, tf } from "../i18n";
import { loading, type Stage } from "../loading";
import { store } from "../util/storage";
import { drawOrb, type OrbState, orbStateFor } from "./orb";
import { IntroPainter } from "./painter";
import { IDLE_S } from "./path";
import type { IntroMessage } from "./worker";

/** the sequence's lengths [ms] (intro.css and path.ts keep the same clock: the full one's last move ends at 6.3 s, the short one's
 *  at 1.6 s) */
export const FULL_MS = 6400;
export const SHORT_MS = 1500;
/** after the first image: at most this long for the remaining assets [ms] */
const MAX_WAIT = 12000;
/** the orb's size in CSS pixels (intro.css .in-orb) */
const ORB_PX = 44;
/** the mark kept once the full intro was seen, and the build it was seen in */
const SEEN = "kerr.intro.seen";
const SEEN_BUILD = "kerr.intro.build";

/** what says the player is there, on the title */
const WAKES = ["pointermove", "pointerdown", "keydown", "wheel", "focusin"] as const;

const fmtMB = (b: number) => (b / 1048576).toFixed(b < 10 * 1048576 ? 1 : 0);

/** what index.html's script left: the Worker started, since when, what it draws with (its "ready", if it came before this) */
interface Started {
  since: number;
  worker: Worker | null;
  mode: string | null;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string) {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

/** The build now (version.json's): a mark seen in another build is cleared — the next start plays it whole. */
export function introBuild(build: string) {
  const before = store.get(SEEN_BUILD);
  if (before && before !== build) store.remove(SEEN);
  store.set(SEEN_BUILD, build);
}

export class Intro {
  private root: HTMLElement;
  private stageEl: HTMLElement;
  private pctEl: HTMLElement;
  /** the thin line at the page's foot: how far the loading is */
  private barEl: HTMLElement | null = null;
  private steps: HTMLElement;
  private orbBtn: HTMLButtonElement;
  private enter: HTMLButtonElement;
  private note: HTMLElement;
  private gpu: HTMLElement;
  private rows = new Map<string, { li: HTMLElement; info: HTMLElement }>();
  private shown = 0;
  private imageAt = 0;
  private lifted = false;
  private ended = false;
  private docked = false;
  private skipWanted = false;
  private orb: OrbState | null = null;
  private worker: Worker | null = null;
  private painter: IntroPainter | null = null;
  private pill = new AssetPill();
  private resolveGone!: () => void;
  private resolvePlayed!: () => void;
  /** resolved when the intro has gone (messages wait for it) */
  readonly gone = new Promise<void>((r) => (this.resolveGone = r));
  /** resolved when the sequence has played (or was passed): the title may show */
  readonly played = new Promise<void>((r) => (this.resolvePlayed = r));
  /** what drew the background: the Worker's word ("webgl2", "2d", "none"), "page" when drawn here, null: not yet */
  private bgMode: string | null = null;

  /** Where it stands (__bh.intro(): the tests). */
  status() {
    // (the GPU's time: asked of the Worker now, said at the next call)
    this.tell({ type: "stats" });
    return {
      bg: this.bgMode,
      orb: this.orb,
      ended: this.ended,
      skipped: this.root.classList.contains("skip"),
      docked: this.docked,
      lifted: this.lifted,
      short: document.documentElement.classList.contains("intro-short"),
      behindTitle: this.behindTitle,
      gpuMs: this.gpuMs,
    };
  }

  /** the element the black hole stays behind once the intro has gone (the title's), or null: none open — it stops */
  keepBehind: () => HTMLElement | null = () => null;
  private kept: HTMLCanvasElement | null = null;
  private bg: HTMLCanvasElement | null = null;

  /** whether the black hole is what one sees behind the title: the game's own scene hidden under it */
  get behindTitle() {
    return this.kept !== null;
  }

  /** The title closed for a moment (its settings): the black hole put aside, not drawn — taken back when it opens again. */
  putAside() {
    if (!this.kept) return;
    this.kept.remove();
    this.aside = this.kept;
    this.kept = null;
    this.restBackdrop(true);
  }
  private aside: HTMLCanvasElement | null = null;
  /** The title open again: the black hole put aside behind it (none: nothing). */
  takeBack(host: HTMLElement) {
    if (!this.aside) return;
    this.kept = this.aside;
    this.aside = null;
    host.prepend(this.kept);
    this.restBackdrop(false);
  }
  /** …or never taken back (a game begun from there): ended. */
  get putBy() {
    return this.aside !== null;
  }

  /** The title closed: its black hole gone towards us as the game comes (Continue; a launch: under the entry's veil already), then
   *  stopped, the Worker ended. */
  dropBackdrop() {
    if (this.aside) {
      this.aside = null;
      removeEventListener("pointermove", this.onLook);
      return this.endPainter();
    }
    const sky = this.kept;
    if (!sky) return;
    this.kept = null;
    removeEventListener("pointermove", this.onLook);
    const end = () => {
      sky.remove();
      this.endPainter();
    };
    if (document.querySelector(".en-veil") || document.documentElement.classList.contains("intro-still")) return end();
    sky.className = "tt-sky going";
    document.body.append(sky);
    void sky.offsetWidth;
    sky.classList.add("gone");
    setTimeout(end, 750);
  }

  /** someone is there: said twice a second at most (nobody for IDLE_S: the picture stops, the GPU rests — src/intro/path.ts) */
  private wokenAt = 0;
  /** behind the title, nobody there: its picture stopped (or stopping) */
  get idle() {
    return this.kept !== null && performance.now() - this.wokenAt > IDLE_S * 1000;
  }
  private onWake = () => {
    const now = performance.now();
    if (now - this.wokenAt < 500) return;
    this.wokenAt = now;
    this.tell({ type: "wake" });
  };

  /** the pointer over the title: the camera leans towards it (a finger's touch: no) */
  private onLook = (e: PointerEvent) => {
    if (e.pointerType === "touch") return;
    this.tell({ type: "look", x: (2 * e.clientX) / innerWidth - 1, y: 1 - (2 * e.clientY) / innerHeight });
  };

  /** A page of the title over the whole black hole (nothing drawn meanwhile), or not any more. */
  restBackdrop(on: boolean) {
    this.tell({ type: "rest", on });
  }

  private tell(m: IntroMessage) {
    if (this.worker) this.worker.postMessage(m);
    else if (this.painter) {
      if (m.type === "size") this.painter.size(m.w, m.h, m.dpr);
      else if (m.type === "orb") this.painter.setOrb(m.state);
      else if (m.type === "skip") this.painter.skip();
      else if (m.type === "dock") this.painter.dock();
      else if (m.type === "look") this.painter.look(m.x, m.y);
      else if (m.type === "wake") this.painter.wake();
      else if (m.type === "rest") this.painter.rest(m.on);
    }
  }

  private endPainter() {
    removeEventListener("resize", this.onResize);
    for (const type of WAKES) removeEventListener(type, this.onWake, { capture: true });
    this.worker?.postMessage({ type: "stop" } satisfies IntroMessage);
    this.worker = null;
    this.painter?.stop();
    this.painter = null;
  }

  /** where the name and the emblem glide at the sequence's end (the title's), or null: no title open */
  dockTo: () => { name: HTMLElement | null; mark: HTMLElement | null } | null = () => null;

  constructor(root: HTMLElement) {
    this.root = root;
    const q = <T extends HTMLElement>(s: string) => root.querySelector<T>(s);
    if (!q(".in-bg")) {
      // (no intro — a hot reload after it was lifted: nothing to show)
      this.stageEl = this.pctEl = this.steps = this.note = this.gpu = document.createElement("div");
      this.orbBtn = this.enter = document.createElement("button");
      this.lifted = this.ended = this.docked = true;
      this.resolvePlayed();
      this.resolveGone();
      this.pill.start();
      return;
    }
    this.stageEl = q(".ld-stage")!;
    this.pctEl = q(".ld-pct")!;
    this.barEl = q(".in-bar");
    this.steps = q(".in-steps")!;
    this.orbBtn = q<HTMLButtonElement>(".in-orb-btn")!;
    this.enter = q<HTMLButtonElement>(".in-enter")!;
    this.note = q(".in-note")!;
    this.gpu = q(".in-gpu") ?? document.createElement("p");
    document.body.classList.add("intro-play");
    this.startPainter(q<HTMLCanvasElement>(".in-bg")!, q<HTMLCanvasElement>(".in-orb")!);
    const html = document.documentElement.classList;
    setTimeout(() => this.endSequence(), html.contains("intro-still") ? 0 : html.contains("intro-short") ? SHORT_MS : FULL_MS);
    // (passing it: any key, a click, a touch — taken here, not given to the title under it)
    addEventListener("keydown", this.onKey, true);
    root.addEventListener("pointerdown", () => this.skip());
    this.orbBtn.onclick = (e) => {
      e.stopPropagation();
      const open = this.steps.hidden;
      this.steps.hidden = !open;
      this.orbBtn.setAttribute("aria-expanded", String(open));
    };
    this.orbBtn.title = t("The loading's detail");
    this.enter.onclick = (e) => {
      e.stopPropagation();
      this.wantLift();
    };
    // (during a slow compile one can queue entry: acted on at the first image — never a black page over an
    // unwired HUD, plan §2.1-D)
    setTimeout(() => {
      if (this.lifted || this.imageAt) return;
      this.enter.textContent = t("Enter when the first image is ready");
      this.enter.hidden = false;
    }, 9000);
    loading.on(() => this.renderSteps());
    requestAnimationFrame(this.tick);
  }

  /** The black hole and the orb: in the Worker index.html started, else in the page. */
  private startPainter(bg: HTMLCanvasElement, orb: HTMLCanvasElement) {
    this.bg = bg;
    const began = (window as unknown as { __intro?: Started }).__intro;
    const ready = (mode: string) => {
      this.bgMode = this.root.dataset.bg = mode;
      if (!mode.includes("webgl2")) this.showMark();
    };
    if (began?.worker) {
      const w = began.worker;
      this.worker = w;
      w.onmessage = (e: MessageEvent<{ type: string; mode?: string; gpuMs?: number }>) => {
        if (e.data.type === "ready") ready(e.data.mode ?? "none");
        else if (e.data.type === "stats") this.gpuMs = e.data.gpuMs ?? 0;
      };
      w.onerror = (e) => {
        console.warn("The intro's Worker failed — its background stays black:", e.message);
        ready("none");
      };
      if (began.mode) ready(began.mode);
      // (its Milky Way, now that the page's own script is in)
      this.tell({ type: "sky", url: new URL(milkyWayUrl, location.href).href });
    } else {
      const html = document.documentElement.classList;
      const version = html.contains("intro-still") ? "still" : html.contains("intro-short") ? "short" : "full";
      const since = began?.since ?? performance.timeOrigin + performance.now();
      const size = { w: innerWidth, h: innerHeight, dpr: devicePixelRatio || 1 };
      this.painter = new IntroPainter({ bg, orb, ...size, orbPx: ORB_PX, version, since });
      this.painter.run();
      ready(`page ${this.painter.mode}`);
    }
    addEventListener("resize", this.onResize);
  }

  /** the GPU's time for the black hole [ms], as last asked (status) */
  private gpuMs = 0;

  /** Where the hole cannot be drawn: the emblem's picture over the name. */
  private showMark() {
    const mark = this.root.querySelector<HTMLElement>(".in-mark");
    if (!mark || mark.firstChild) return;
    for (const cls of ["in-mark-glow", "in-mark-img"]) {
      const img = el("img", cls);
      img.src = markUrl;
      img.alt = "";
      mark.append(img);
    }
  }

  private onResize = () => {
    this.tell({ type: "size", w: innerWidth, h: innerHeight, dpr: devicePixelRatio || 1 });
  };

  private setOrb(state: OrbState | null) {
    if (state === this.orb) return;
    this.orb = state;
    // (on the element too: the tests read it before __bh is there)
    this.root.dataset.orb = state ?? "";
    this.tell({ type: "orb", state });
  }

  private onKey = (e: KeyboardEvent) => {
    if (this.ended || e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    this.skip();
  };

  /** The sequence passed: its end state at once. */
  skip() {
    if (this.ended) return;
    this.root.classList.add("skip");
    this.tell({ type: "skip" });
    this.endSequence();
  }

  private endSequence() {
    if (this.ended) return;
    this.ended = true;
    removeEventListener("keydown", this.onKey, true);
    if (!document.documentElement.classList.contains("intro-still")) store.set(SEEN, "1");
    document.body.classList.remove("intro-play");
    this.dock();
    this.resolvePlayed();
  }

  /**
   * The name handed over to the title's logo (it glides there; the logo, the line and the foot go): at the
   * sequence's end, or when the title opens after it. Nothing while the sequence plays, or with no title open.
   */
  dock() {
    if (!this.ended || this.docked || this.lifted) return;
    const target = this.dockTo();
    if (!target?.name) return;
    this.docked = true;
    this.tell({ type: "dock" });
    document.body.classList.add("intro-docking");
    this.root.classList.add("docking");
    // (each glides and scales onto its place: the same type, the same picture — they match there)
    const glide = (from: HTMLElement | null, to: HTMLElement | null) => {
      if (!from || !to) return;
      const a = from.getBoundingClientRect();
      const b = to.getBoundingClientRect();
      if (!a.width) return;
      from.style.transformOrigin = "0 0";
      from.style.transition = "transform 1.1s cubic-bezier(0.62, 0, 0.12, 1)";
      from.style.transform = `translate(${(b.left - a.left).toFixed(1)}px, ${(b.top - a.top).toFixed(1)}px) scale(${(b.width / a.width).toFixed(4)})`;
    };
    glide(this.root.querySelector<HTMLElement>(".in-name"), target.name);
    if (this.root.querySelector(".in-mark-img")) glide(this.root.querySelector<HTMLElement>(".in-mark"), target.mark);
    setTimeout(() => {
      this.root.classList.add("docked");
      this.root.dataset.docked = "1";
      document.body.classList.remove("intro-docking");
    }, 1100);
  }

  /** A launch chosen on the title before the game is there: said under the orb until it runs (null: no more). */
  launching(label: string | null) {
    if (this.lifted) return;
    this.note.textContent = label ? tf("Launching: {0} — as soon as the game is ready", label) : "";
    this.note.hidden = !label;
  }

  /** A Windows laptop on its integrated GPU (gpu-choice.ts): said under the orb while the shaders compile — the wait is
   *  where it matters, minutes on such a chip — with the way out (null: nothing, or no more: the help put away). Its own
   *  line: the launch's and the slow start's notes do not overwrite it. */
  gpuNote(text: { title: string; body: string } | null) {
    if (this.lifted && text) return;
    this.gpu.replaceChildren();
    if (text) {
      const b = document.createElement("b");
      b.textContent = text.title;
      this.gpu.append(b, document.createTextNode(` — ${text.body}`));
    }
    this.gpu.hidden = !text;
  }

  /** "Enter now" (or before the first image: as soon as it is there). */
  private wantLift() {
    if (this.imageAt) return this.lift();
    this.skipWanted = true;
    this.enter.disabled = true;
    this.enter.textContent = t("Entering as soon as the first image is ready…");
  }

  /** No first image after 3 min (main.ts): the graphics card is still compiling the tracer — said under the orb.
   *  No reload offered: a compile cut short is not cached, a reload would start it over. */
  slowStart() {
    if (this.lifted || this.imageAt) return;
    this.note.textContent = t(
      "Still compiling the ray tracer for this graphics card. The first time can take several minutes (Windows especially); the next starts reuse the browser's cache.",
    );
    this.note.hidden = false;
    this.enter.hidden = false;
  }

  /** The first image is on screen. */
  firstImage() {
    if (this.imageAt) return;
    this.imageAt = performance.now();
    this.enter.disabled = false;
    this.enter.textContent = t("Enter now");
    loading.done("pipelines");
    if (this.skipWanted) this.lift();
  }

  private tick = () => {
    if (this.lifted) return;
    const now = performance.now();
    const p = loading.progress(now);
    // (never backwards — a stage registered late lowers the true fraction)
    this.shown = Math.max(this.shown, Math.min(p, this.imageAt ? 1 : 0.97));
    const pct = Math.floor(this.shown * 100);
    this.pctEl.textContent = `${pct} %`;
    this.barEl?.style.setProperty("transform", `scaleX(${this.shown.toFixed(4)})`);
    this.root.setAttribute("aria-valuenow", String(pct));
    this.renderInfo(now);
    if (this.imageAt) {
      const waiting = loading.pending.length > 0;
      this.enter.hidden = !waiting;
      // (in once the sequence has played, the image is there and its assets — its sky — too)
      if (this.ended && (!waiting || now - this.imageAt > MAX_WAIT)) {
        this.pctEl.textContent = "100 %";
        this.barEl?.style.setProperty("transform", "scaleX(1)");
        this.lift();
        return;
      }
    }
    requestAnimationFrame(this.tick);
  };

  private lift() {
    if (this.lifted) return;
    this.lifted = true;
    if (!this.ended) this.skip();
    // (behind the title from now on: the canvas moved there, at the same place — or gone with the rest)
    const host = this.keepBehind();
    if (host && this.bg && this.bgMode?.includes("webgl2")) {
      this.kept = this.bg;
      this.bg.className = "tt-sky";
      host.prepend(this.bg);
      addEventListener("pointermove", this.onLook, { passive: true });
      this.wokenAt = performance.now();
      for (const type of WAKES) addEventListener(type, this.onWake, { capture: true, passive: true });
      this.root.classList.add("bare");
    }
    this.root.classList.add("done");
    this.setOrb(null);
    this.pill.start();
    setTimeout(() => this.resolveGone(), 700);
    setTimeout(() => {
      if (!this.kept) this.endPainter();
      this.root.remove();
    }, 1300);
  }

  private renderSteps() {
    if (this.lifted) return;
    const list = loading.list();
    for (const s of list) {
      let row = this.rows.get(s.id);
      if (!row) {
        const li = el("li", "in-step");
        li.append(el("b", ""), el("span", "", s.label));
        const info = el("small", "");
        li.append(info);
        this.steps.append(li);
        row = { li, info };
        this.rows.set(s.id, row);
      }
      row.li.dataset.state = s.state;
      if (s.state === "failed") row.li.title = s.error ?? "";
    }
    const active = list.filter((s) => s.state === "active");
    // (the heaviest stage still running names the wait)
    const lead = [...active].sort((a, b) => b.weight - a.weight)[0];
    this.stageEl.textContent = lead ? `${lead.label}…` : this.imageAt ? t("Ready") : t("Almost there…");
    this.setOrb(
      orbStateFor(
        active.map((s) => s.id),
        !!this.imageAt,
      ),
    );
  }

  private renderInfo(now: number) {
    if (this.steps.hidden) return;
    for (const s of loading.list()) {
      const row = this.rows.get(s.id);
      if (row) row.info.textContent = info(s, now);
    }
  }
}

function info(s: Stage, now: number) {
  if (s.state === "failed") return t("unavailable");
  if (s.state === "done") return s.total ? `${fmtMB(s.total)} MB` : "✓";
  if (s.total) return `${fmtMB(s.loaded)} / ${fmtMB(s.total)} MB`;
  if (s.loaded) return `${fmtMB(s.loaded)} MB`;
  return loading.describe(s, now);
}

/** Assets loaded on demand, after the start: a small pill with their progress — the loading orb at its head
 *  (PLAN-TITRE-AAA E10: the intro's orb, its state from the stages: a compile solving, a download searching). */
class AssetPill {
  private root = el("div", "asset-pill");
  private label = el("span", "ap-label");
  private bar = el("i", "");
  private orb = document.createElement("canvas");
  private orbCtx: CanvasRenderingContext2D | null = null;
  private on = false;
  private raf = 0;
  private t0 = performance.now();

  constructor() {
    this.root.setAttribute("role", "status");
    this.root.setAttribute("aria-live", "polite");
    const track = el("span", "ap-bar");
    track.append(this.bar);
    this.orb.className = "ap-orb";
    this.orb.width = this.orb.height = 40;
    this.orbCtx = this.orb.getContext("2d");
    this.root.append(this.orb, this.label, track);
  }

  start() {
    document.body.append(this.root);
    loading.on(() => this.update());
    this.update();
  }

  private update() {
    const pending = loading.pending;
    const show = pending.length > 0;
    if (show === this.on && !show) return;
    this.on = show;
    this.root.classList.toggle("show", show);
    // (hidden, its text emptied: left in the page — a status, aria-live — it still said "Compiling the ray tracer for this scene · 2 s"
    // over a ready tracer, read by a screen reader and by the A320's e2e as a compile going on — audit 1feb2f7f, 14 Nov 2026)
    if (!show) this.label.textContent = "";
    if (show && !this.raf) this.raf = requestAnimationFrame(this.frame);
  }

  private frame = () => {
    this.raf = 0;
    const pending = loading.pending;
    if (!pending.length) {
      this.root.classList.remove("show");
      this.label.textContent = "";
      this.on = false;
      return;
    }
    const s = pending[0]!;
    const now = performance.now();
    if (this.orbCtx) {
      this.orbCtx.clearRect(0, 0, 40, 40);
      drawOrb(
        this.orbCtx,
        orbStateFor(
          pending.map((x) => x.id),
          false,
        ),
        0,
        0,
        40,
        (now - this.t0) / 1000,
      );
    }
    this.label.textContent = `${s.label} · ${info(s, now)}`;
    this.bar.style.transform = `scaleX(${loading.fracOf(s, now).toFixed(3)})`;
    this.raf = requestAnimationFrame(this.frame);
  };
}
