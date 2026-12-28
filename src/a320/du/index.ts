// The A320's displays (docs/PLAN-A320.md, A7): the PFDs, the NDs, the E/WD, the SD, the ISIS, the DCDUs — drawn as
// a set (set.ts), the MCDUs' screens with them.

import ecamFont from "../../../assets/a320/fonts/ECAMFontRegular.ttf";
import type { DuData } from "./data";
import { ECAM_FONT } from "./display";
import { DisplaySet } from "./set";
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

export type { DuPart } from "./set";

/** The A320's displays, by the deck's cells; its texts' slots — the FCU's windows, the radios, the clock — a cell of their own. */
export class DuSet extends DisplaySet<DuData> {
  protected override wordsAt(name: string) {
    return name === "TEXTS" ? null : super.wordsAt(name);
  }
  constructor(
    cells: Record<string, [number, number, number, number]>,
    texts: DeckText[] = [],
    /** the MCDUs (src/a320/mcdu): the captain's, the first officer's — their screens drawn when given */
    mcdus?: [Mcdu, Mcdu],
    atlas = 4096,
  ) {
    super(
      texts.length ? { ...cells, TEXTS: [0.75, 0.5, 0.25, 0.25] } : cells,
      {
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
        TEXTS: () => new DeckTexts(texts, [3072, 2048]),
      },
      atlas,
      loadFont(),
      (d, name) => d.powered && duPowered(d.deck, name),
      "A320 display",
    );
  }
}
