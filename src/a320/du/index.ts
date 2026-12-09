// The A320's displays (docs/PLAN-A320.md, A7): the PFDs, the NDs, the E/WD, the SD, the ISIS, the DCDUs — each drawn on
// its own 1024² canvas at its own rate (three a frame at most: the PFDs first, then whoever waited longest), then
// copied into its cell of the displays' atlas (ship.ts updateDu — the deck's screens sample it: deck.ts screens).
// The MCDUs' come with A9.

import ecamFont from "../../../assets/a320/fonts/ECAMFontRegular.ttf";
import type { DuData } from "./data";
import { type Ctx, type Display, ECAM_FONT } from "./display";
import { Dcdu } from "./dcdu";
import { Ewd } from "./ewd";
import { Isis } from "./isis";
import { Nd } from "./nd";
import { Pfd } from "./pfd";
import { Sd } from "./sd";
import { DeckTexts } from "./texts";
import { McduDisplay } from "./mcdu";
import type { Mcdu } from "../mcdu/mcdu";
import type { DeckText } from "../deck";
import type { Props } from "../rig";

const SIZE = 1024;

export interface DuPart {
  src: OffscreenCanvas;
  x: number;
  y: number;
  w: number;
  h: number;
}

let fontLoaded: Promise<void> | null = null;
/** the ECAM font, once */
function loadFont(): Promise<void> {
  return (fontLoaded ??= (async () => {
    try {
      const f = new FontFace(ECAM_FONT, `url(${ecamFont})`);
      await f.load();
      (document.fonts as unknown as { add(f: FontFace): void }).add(f);
    } catch (e) {
      console.error("A320 ECAM font:", e);
    }
  })());
}

/** Each display's bus (the A320's: the captain's PFD and the E/WD on AC ESS, the first officer's and the SD on AC 2, the
 *  ISIS on DC ESS, the FCU's windows on DC ESS — src/a320/systems): dark while it is not powered. */
const BUS: Record<string, string> = {
  PFD1: "ac-ess",
  ND1: "ac-1",
  UECAM: "ac-ess",
  LECAM: "ac-2",
  ND2: "ac-2",
  PFD2: "ac-2",
  IESI: "dc-ess",
  DCDU1: "dc-1",
  DCDU2: "dc-2",
  MCDU1: "ac-ess-shed",
  MCDU2: "ac-2",
  TEXTS: "dc-ess",
};

/** a display's bus powered (none given — no systems run —: powered) */
export function duPowered(P: Props | undefined, name: string): boolean {
  const b = BUS[name];
  const v = b ? P?.[`systems/electrical/bus/${b}`] : undefined;
  return v === undefined || Number(v) > (b!.startsWith("dc") ? 20 : 100);
}

export class DuSet {
  private units: {
    name: string;
    d: Display;
    canvas: OffscreenCanvas;
    ctx: Ctx;
    cell: [number, number, number, number];
    due: number;
    /** (lightCockpitScreens) the display's picture brought down to its cell's size — the atlas under 4096² —, null at full size */
    small: { canvas: OffscreenCanvas; ctx: OffscreenCanvasRenderingContext2D } | null;
  }[] = [];
  /** the atlas's side [px]: 4096, or 2048 with lightCockpitScreens (ship.ts updateDu makes it that size) */
  readonly atlas: number;
  private fontReady = false;
  /** the displays drawn last frame (tests, captures) */
  drawn: string[] = [];
  /** the time spent drawing [ms] by display (smoothed — captures, tests) */
  readonly cost: Record<string, number> = {};
  /** each display its name, its top marked, its corners coloured (the cells' orientation checked: captures) */
  testPattern = false;

  constructor(
    cells: Record<string, [number, number, number, number]>,
    texts: DeckText[] = [],
    /** the MCDUs (src/a320/mcdu): the captain's, the first officer's — their screens drawn when given */
    mcdus?: [Mcdu, Mcdu],
    atlas = 4096,
  ) {
    this.atlas = atlas;
    // (lightCockpitScreens — PLAN-REGLAGES-MACHINES M2, Sam's decision of 9 Dec 2026, small machines only —: each display still drawn
    // on its 1024² canvas, the same lines and texts, then brought down to its cell — 512² in a 2048² atlas — before the copy; the cells'
    // places the same fractions of the atlas, the deck's UVs unchanged)
    const k = atlas / 4096;
    const shrink = (side: number) => {
      if (k >= 1) return null;
      const canvas = new OffscreenCanvas(Math.round(side * k), Math.round(side * k));
      const ctx = canvas.getContext("2d")!;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      return { canvas, ctx };
    };
    const make: Record<string, () => Display> = {
      PFD1: () => new Pfd(0),
      PFD2: () => new Pfd(1),
      ND1: () => new Nd(0),
      ND2: () => new Nd(1),
      UECAM: () => new Ewd(),
      LECAM: () => new Sd(),
      IESI: () => new Isis(),
      DCDU1: () => new Dcdu(0),
      DCDU2: () => new Dcdu(1),
      ...(mcdus ? { MCDU1: () => new McduDisplay(mcdus[0]), MCDU2: () => new McduDisplay(mcdus[1]) } : {}),
    };
    for (const [name, c] of Object.entries(cells)) {
      const f = make[name];
      if (!f) continue;
      const canvas = new OffscreenCanvas(SIZE, SIZE);
      const ctx = canvas.getContext("2d")!;
      this.units.push({
        name,
        d: f(),
        canvas,
        ctx,
        cell: [Math.round(c[0] * atlas), Math.round(c[1] * atlas), Math.round(c[2] * atlas), Math.round(c[3] * atlas)],
        due: 0,
        small: shrink(SIZE),
      });
    }
    // (the deck's texts — the FCU's windows, the radios, the clock —: their slots' cell)
    if (texts.length) {
      const canvas = new OffscreenCanvas(SIZE, SIZE);
      this.units.push({
        name: "TEXTS",
        d: new DeckTexts(texts, [3072, 2048]),
        canvas,
        ctx: canvas.getContext("2d")!,
        cell: [Math.round(3072 * k), Math.round(2048 * k), Math.round(SIZE * k), Math.round(SIZE * k)],
        due: 0,
        small: shrink(SIZE),
      });
    }
    void loadFont().then(() => (this.fontReady = true));
  }

  /** The displays due now drawn (three at most — two before the PFDs and the ISIS went to 30 Hz, audit FX-19; the latest first,
   *  by their periods — the PFDs' short: a slow frame rate starves none): their canvases and cells for the atlas. */
  frame(now: number, data: DuData | null, most = 3): DuPart[] {
    this.drawn = [];
    if (!this.fontReady) return [];
    const late = (u: (typeof this.units)[number]) => (now - u.due) * u.d.hz;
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
      else if (data?.powered && duPowered(data.deck, u.name)) {
        try {
          const t0 = performance.now();
          u.d.draw(ctx, data, now);
          this.cost[u.name] = (this.cost[u.name] ?? 0) * 0.8 + (performance.now() - t0) * 0.2;
        } catch (e) {
          console.error("A320 display", u.name, e);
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
  ctx.font = `bold 140px ${ECAM_FONT}, sans-serif`;
  ctx.textAlign = "center";
  ctx.fillText(name, SIZE / 2, SIZE / 2);
  ctx.beginPath();
  ctx.moveTo(SIZE / 2, 150);
  ctx.lineTo(SIZE / 2 - 80, 300);
  ctx.lineTo(SIZE / 2 + 80, 300);
  ctx.fill();
}
