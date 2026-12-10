// « Voir depuis la photo » (docs/PLAN-DRONE-AAA.md D3): a drone's photo over the game's view taken from where the photo was — the
// picture fitted whole in the window (its shape kept: bands where the window is wider or taller), faded by its opacity, cut by a
// sliding curtain (left of it the photo, right of it the game) — the tool that lines the game up with the world. Its little bar:
// opacity, curtain, ✕; Escape closes it. The camera's pose and field are the caller's (main.ts placeEye): this only draws.

import { t } from "../i18n";
import { onEscape } from "./keys";

export class PhotoView {
  private root: HTMLDivElement | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private bitmap: ImageBitmap | null = null;
  private unEscape: (() => void) | null = null;
  /** the photo shown (its feature), its opacity 0…1, its curtain 0…1 (the photo's share from the left) */
  id: string | null = null;
  opacity = 0.5;
  wipe = 1;
  /** the picture's box in the window (CSS px) — the e2e measure it */
  box: { x: number; y: number; w: number; h: number } | null = null;
  constructor(private onClose: () => void) {}

  /** The photo shown over the view. */
  show(id: string, bitmap: ImageBitmap, o: { opacity?: number; wipe?: number } = {}) {
    this.id = id;
    this.bitmap = bitmap;
    if (o.opacity !== undefined) this.opacity = Math.max(0, Math.min(1, o.opacity));
    if (o.wipe !== undefined) this.wipe = Math.max(0, Math.min(1, o.wipe));
    if (!this.root) this.make();
    this.root!.hidden = false;
    // (Escape's layer the modals', not its element's: a window of the WindowManager climbs to the band's top as it is focused —
    // the GIS panel at 40…49 took Escape from it, e2e drone-photos 10 Dec —; the photo seen from is closed first, the panel after)
    this.unEscape ??= onEscape(() => this.close());
    this.draw();
  }
  /** Its opacity and curtain set. */
  set(o: { opacity?: number; wipe?: number }) {
    if (o.opacity !== undefined) this.opacity = Math.max(0, Math.min(1, o.opacity));
    if (o.wipe !== undefined) this.wipe = Math.max(0, Math.min(1, o.wipe));
    this.draw();
  }
  /** Closed (✕, Escape, another view): the caller gives the camera back. */
  close() {
    if (!this.id) return;
    this.id = null;
    this.bitmap = null;
    this.box = null;
    if (this.root) this.root.hidden = true;
    this.unEscape?.();
    this.unEscape = null;
    this.onClose();
  }

  private make() {
    const root = document.createElement("div");
    root.className = "photo-view";
    root.dataset.testid = "photo-view";
    // (the popovers' top, z 47 — UI graph INV-4 —: a focused window may stand over it, as the GIS panel; Escape is taken by layer,
    // in show())
    root.style.cssText = "position:fixed;inset:0;z-index:47;pointer-events:none";
    const cv = document.createElement("canvas");
    cv.style.cssText = "position:absolute;inset:0;width:100%;height:100%";
    const bar = document.createElement("div");
    bar.style.cssText =
      "position:absolute;left:50%;bottom:18px;transform:translateX(-50%);display:flex;gap:10px;align-items:center;pointer-events:auto;" +
      "background:rgba(14,16,20,.82);color:#e8e8ea;border:1px solid rgba(255,255,255,.14);border-radius:10px;padding:8px 12px;font:12px system-ui";
    const slider = (label: string, testid: string, get: () => number, set: (v: number) => void) => {
      const l = document.createElement("label");
      l.style.cssText = "display:flex;gap:6px;align-items:center";
      const s = document.createElement("input");
      s.type = "range";
      s.min = "0";
      s.max = "100";
      s.value = String(Math.round(get() * 100));
      s.dataset.testid = testid;
      s.oninput = () => set(Number(s.value) / 100);
      s.onkeydown = (e) => e.stopPropagation();
      l.append(label, s);
      return l;
    };
    const close = document.createElement("button");
    close.textContent = "✕";
    close.title = t("Back to the camera before");
    close.dataset.testid = "photo-view-close";
    close.style.cssText = "background:none;border:0;color:inherit;font-size:14px;cursor:pointer";
    close.onclick = () => this.close();
    bar.append(
      slider(
        t("Opacity"),
        "photo-view-opacity",
        () => this.opacity,
        (v) => this.set({ opacity: v }),
      ),
      slider(
        t("Curtain"),
        "photo-view-wipe",
        () => this.wipe,
        (v) => this.set({ wipe: v }),
      ),
      close,
    );
    root.append(cv, bar);
    document.body.append(root);
    addEventListener("resize", () => this.draw());
    this.root = root;
    this.canvas = cv;
  }

  /** The picture drawn fitted whole, centred, faded and cut by the curtain. */
  private draw() {
    const cv = this.canvas,
      bm = this.bitmap;
    if (!cv || !bm) return;
    const dpr = devicePixelRatio || 1;
    const W = innerWidth,
      H = innerHeight;
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
    // (the bar's sliders as the state is — set by TARS or __bh as well as by them)
    for (const [k, v] of [
      ["photo-view-opacity", this.opacity],
      ["photo-view-wipe", this.wipe],
    ] as const) {
      const s = this.root?.querySelector<HTMLInputElement>(`[data-testid="${k}"]`);
      if (s && document.activeElement !== s) s.value = String(Math.round(v * 100));
    }
    const g = cv.getContext("2d");
    if (!g) return;
    g.clearRect(0, 0, cv.width, cv.height);
    const a = bm.width / bm.height;
    const w = W / H > a ? H * a : W,
      h = W / H > a ? H : W / a;
    const x = (W - w) / 2,
      y = (H - h) / 2;
    this.box = { x, y, w, h };
    g.globalAlpha = this.opacity;
    g.save();
    g.beginPath();
    g.rect(x * dpr, y * dpr, w * this.wipe * dpr, h * dpr);
    g.clip();
    g.imageSmoothingQuality = "high";
    g.drawImage(bm, x * dpr, y * dpr, w * dpr, h * dpr);
    g.restore();
    // (the curtain's edge: a thin line where it cuts)
    if (this.wipe > 0 && this.wipe < 1) {
      g.globalAlpha = 0.9;
      g.fillStyle = "#ffffff";
      g.fillRect((x + w * this.wipe) * dpr - 1, y * dpr, 2, h * dpr);
    }
  }
}
