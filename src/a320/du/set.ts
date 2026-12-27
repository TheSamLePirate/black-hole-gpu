// A flight deck's displays as a set (docs/PLAN-A320.md, A7; the Space Shuttle's the same — src/shuttle/du): each drawn on its own 1024²
// canvas at its own rate, three a frame at most — whoever waited longest first —, then copied into its cell of the displays' atlas
// (ship.ts updateDu — the deck's screens sample it: deck.ts screens). `T`: the data they are drawn from.

export type Ctx = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

export interface DuPart {
  src: OffscreenCanvas;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** What a set draws: a display's rate [Hz], whether it can be drawn yet, its picture. */
export interface DuDisplay<T> {
  hz: number;
  ready(): boolean;
  draw(ctx: Ctx, data: T, now: number): void;
}

interface Unit<T> {
  name: string;
  d: DuDisplay<T>;
  canvas: OffscreenCanvas;
  ctx: Ctx;
  cell: [number, number, number, number];
  due: number;
  /** (lightCockpitScreens) the display's picture brought down to its cell's size — the atlas under 4096² —, null at full size */
  small: { canvas: OffscreenCanvas; ctx: OffscreenCanvasRenderingContext2D } | null;
}

const SIZE = 1024;

export class DisplaySet<T> {
  private units: Unit<T>[] = [];
  private fontReady = false;
  /** the displays drawn last frame (tests, captures) */
  drawn: string[] = [];
  /** the time spent drawing [ms] by display (smoothed — captures, tests) */
  readonly cost: Record<string, number> = {};
  /** each display its name, its top marked, its corners coloured (the cells' orientation checked: captures) */
  testPattern = false;

  /**
   * `cells`: each display's place in the atlas (0…1); `atlas`: its side [px] — 4096, or 2048 with lightCockpitScreens (ship.ts updateDu
   * makes it that size: PLAN-REGLAGES-MACHINES M2, Sam's decision of 9 Dec 2026, small machines only: each display still drawn on its
   * 1024² canvas, the same lines and texts, then brought down to its cell; the cells' places the same fractions, the deck's UVs unchanged);
   * `font`: awaited before the first picture; `lit`: whether a display has its power.
   */
  constructor(
    cells: Record<string, [number, number, number, number]>,
    make: Record<string, () => DuDisplay<T>>,
    readonly atlas: number,
    font: Promise<unknown>,
    private lit: (data: T, name: string) => boolean,
    private label: string,
  ) {
    const k = atlas / 4096;
    for (const [name, c] of Object.entries(cells)) {
      const f = make[name];
      if (!f) continue;
      const canvas = new OffscreenCanvas(SIZE, SIZE);
      let small: Unit<T>["small"] = null;
      if (k < 1) {
        const cv = new OffscreenCanvas(Math.round(SIZE * k), Math.round(SIZE * k));
        const ctx = cv.getContext("2d")!;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        small = { canvas: cv, ctx };
      }
      const cell = c.map((v) => Math.round(v * atlas)) as Unit<T>["cell"];
      this.units.push({ name, d: f(), canvas, ctx: canvas.getContext("2d")!, cell, due: 0, small });
    }
    void font.then(() => (this.fontReady = true));
  }

  /** The displays due now drawn (three at most — two before the PFDs and the ISIS went to 30 Hz, audit FX-19; the latest first,
   *  by their periods — the PFDs' short: a slow frame rate starves none): their canvases and cells for the atlas. */
  frame(now: number, data: T | null, most = 3): DuPart[] {
    this.drawn = [];
    if (!this.fontReady) return [];
    const late = (u: Unit<T>) => (now - u.due) * u.d.hz;
    const due = this.units
      .filter((u) => now >= u.due && u.d.ready())
      .sort((a, b) => late(b) - late(a))
      .slice(0, most);
    const out: DuPart[] = [];
    for (const u of due) {
      // (its next due a period after this one, not after now: a 30 Hz display drawn at 76 frames a second kept its 30 — counted from now,
      // a period rounded up to whole frames, it fell to 22; never caught up past a period — a pause, a slow frame)
      u.due = Math.max(u.due + 1 / u.d.hz, now);
      const ctx = u.ctx;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, SIZE, SIZE);
      if (this.testPattern) testPattern(ctx, u.name);
      else if (data && this.lit(data, u.name)) {
        try {
          const t0 = performance.now();
          u.d.draw(ctx, data, now);
          this.cost[u.name] = (this.cost[u.name] ?? 0) * 0.8 + (performance.now() - t0) * 0.2;
        } catch (e) {
          console.error(this.label, u.name, e);
        }
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const [x, y, w, h] = u.cell;
      if (u.small) {
        const s = u.small;
        s.ctx.clearRect(0, 0, s.canvas.width, s.canvas.height);
        s.ctx.drawImage(u.canvas, 0, 0, s.canvas.width, s.canvas.height);
        out.push({ src: s.canvas, x, y, w: Math.min(w, s.canvas.width), h: Math.min(h, s.canvas.height) });
      } else out.push({ src: u.canvas, x, y, w: Math.min(w, SIZE), h: Math.min(h, SIZE) });
      this.drawn.push(u.name);
    }
    return out;
  }

  /** a display's canvas (tests, captures) */
  canvasOf(name: string): OffscreenCanvas | null {
    return this.units.find((u) => u.name === name)?.canvas ?? null;
  }
}

function testPattern(ctx: Ctx, name: string) {
  ctx.strokeStyle = "#fff";
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, SIZE - 16, SIZE - 16);
  const corner = (x: number, y: number, c: string) => {
    ctx.fillStyle = c;
    ctx.fillRect(x, y, 120, 120);
  };
  corner(0, 0, "#f00");
  corner(SIZE - 120, 0, "#0f0");
  corner(0, SIZE - 120, "#00f");
  corner(SIZE - 120, SIZE - 120, "#ff0");
  ctx.fillStyle = "#fff";
  ctx.font = "bold 140px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(name, SIZE / 2, SIZE / 2);
  ctx.beginPath();
  ctx.moveTo(SIZE / 2, 150);
  ctx.lineTo(SIZE / 2 - 80, 300);
  ctx.lineTo(SIZE / 2 + 80, 300);
  ctx.fill();
}
