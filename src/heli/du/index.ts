// The H145's six displays (docs/PLAN-NAVETTE-HELICOPTERES.md, H4), drawn as a set (src/a320/du/set.ts): the three tall ones, each the page its
// pilot turned it to (pages.ts), its keys' labels beside them; the standby instrument; the two touch navigators.

import { type Ctx, DisplaySet, type DuDisplay } from "../../a320/du/set";
import { drawObcSurface } from "../../obc/fb-renderer";
import { obc } from "../../obc/runtime";
import type { HeliDuData } from "./data";
import { box, C, text, W } from "./draw";
import { drawFnd } from "./fnd";
import { drawGtn } from "./gtn";
import { drawMapPage } from "./map";
import { keysOf, type Mfd } from "./pages";
import { drawStby } from "./stby";
import { drawVms } from "./vms";

/** each key's place on the picture: over, under, beside */
const ROW = [84, 200, 318, 436, 554, 670];
const COL = [206, 316, 428, 560, 676, 790];
export function drawKeys(x: Ctx, m: Mfd) {
  for (const [name, k] of Object.entries(keysOf(m))) {
    const i = Number(name[1]) - 1;
    const side = name[0]!;
    const w = 14 + 15 * k.text.length;
    const col = k.on ? C.green : C.white;
    if (side === "T" || side === "B") {
      const y = side === "T" ? 30 : 1000;
      box(x, ROW[i]! - w / 2, y - 18, w, 36, k.on ? "#10291a" : C.box, k.on ? C.green : C.line, 2);
      text(x, k.text, ROW[i]!, y + 1, 21, col);
    } else {
      const px = side === "L" ? 6 : W - 6;
      const lines = k.text.split(" ");
      box(x, side === "L" ? 4 : W - 60, COL[i]! - 32, 56, 64, k.on ? "#10291a" : C.box, k.on ? C.green : C.line, 2);
      lines.forEach((s, n) =>
        text(x, s, side === "L" ? px + 26 : px - 26, COL[i]! + (n - (lines.length - 1) / 2) * 24, s.length > 4 ? 16 : 19, col),
      );
    }
  }
}

/** the Linux on-board computer's page on a tall display [px]: between its keys' rows (main.ts gives the pointer there) */
export const OBC_ON_MFD = { x: 8, y: 56, w: W - 16, h: 916 } as const;

class MfdDisplay implements DuDisplay<HeliDuData> {
  hz = 20;
  constructor(private k: 0 | 1 | 2) {}
  ready() {
    return true;
  }
  draw(x: Ctx, d: HeliDuData) {
    const m = shown(d, this.k);
    // (what flies read 20 times a second, the maps 10, the vehicle 5)
    this.hz = m.page === "FND" ? 20 : m.page === "VMS" ? 5 : 10;
    x.save();
    x.beginPath();
    x.rect(0, 0, W, 1024);
    x.clip();
    if (m.page === "FND") drawFnd(x, d);
    else if (m.page === "VMS") drawVms(x, d);
    else if (m.page === "OBC") {
      box(x, 0, 0, W, 1024, "#04090d");
      const { x: l, y, w, h } = OBC_ON_MFD;
      drawObcSurface(x, obc.drawSource(), l, y, w, h, "a320", { footer: true, hint: "ORDERS · PICTURE" });
    } else drawMapPage(x, d, m, m.page === "DMAP");
    drawKeys(x, m);
    x.restore();
    if (m.bright < 1) {
      x.fillStyle = `rgba(0, 0, 0, ${(1 - m.bright ** 1.6).toFixed(3)})`;
      x.fillRect(0, 0, 1024, 1024);
    }
  }
}
/** a display as it shows: the copilot's by the console's selector (MFD COPILOT: NORM, FND, VMD) */
export function shown(d: Pick<HeliDuData, "pages" | "sys">, k: 0 | 1 | 2): Mfd {
  const m = d.pages.mfd[k];
  const by = k === 2 ? d.sys.sw.copilotDisplay : 0;
  return by === 1 ? { ...m, page: "FND" } : by === 3 ? { ...m, page: "VMS" } : m;
}
const plain = (hz: number, draw: (x: Ctx, d: HeliDuData) => void): DuDisplay<HeliDuData> => ({ hz, ready: () => true, draw });

export class HeliDu extends DisplaySet<HeliDuData> {
  protected override wordsAt(name: string): [number, number, number] | null {
    return name.startsWith("MFD") ? [W / 2, 512, 76] : super.wordsAt(name);
  }
  constructor(cells: Record<string, [number, number, number, number]>, atlas: number) {
    super(
      cells,
      {
        ...Object.fromEntries(([0, 1, 2] as const).map((k) => [`MFD${k}`, () => new MfdDisplay(k)])),
        STBY: () => plain(20, drawStby),
        GTN0: () => plain(8, (x, d) => drawGtn(x, d, 0)),
        GTN1: () => plain(8, (x, d) => drawGtn(x, d, 1)),
      },
      atlas,
      Promise.resolve(),
      lit,
      "H145 display",
    );
  }
}
/** Whether a display has its power: the pilot's and the first navigator on the first bus, the copilot's on the second, the middle one on
 *  either; the standby one on its own battery too. */
export function lit(d: HeliDuData, name: string): boolean {
  const [a, b] = d.power;
  if (name === "STBY") return d.sys.sw.standbyBattery > 0 || d.bus[0] || d.bus[1];
  if (name.startsWith("GTN")) return (name === "GTN0" ? a : b) && true;
  const k = Number(name[3]) as 0 | 1 | 2;
  if (!d.pages.mfd[k].on || (k === 2 && d.sys.sw.copilotDisplay === 2)) return false;
  return k === 0 ? a : k === 2 ? b : a || b;
}
