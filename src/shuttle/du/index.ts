// The Shuttle's eleven displays (docs/PLAN-NAVETTE-HELICOPTERES.md, N9), drawn as a set (src/a320/du/set.ts): each the page its crew turned
// it to (pages.ts), its menu over its six keys. Dark when its power switch is off.

import { type Ctx, DisplaySet, type DuDisplay } from "../../a320/du/set";
import { drawObcSurface } from "../../obc/fb-renderer";
import { obc } from "../../obc/runtime";
import { BODY_FLAP } from "../pose";
import { DISPLAY_BUS } from "../systems";
import { Counters, type Strips } from "./counters";
import type { MedsData } from "./data";
import { crossed, Dps } from "./dps";
import { Hud } from "./hud";
import { HydApu, menu, OmsMps, OrbitPfd, Pfd, Spi } from "./meds";
import { IDP, litKey, MENUS, type MduShow } from "./pages";

/** The body flap's angle [rad] as the crew reads it: 0 % full up, 34 % trailing the hull, 100 % full down. */
export function flapPercent(rad: number): number {
  const [up, down] = [BODY_FLAP.up, BODY_FLAP.down];
  return Math.min(Math.max(((rad - up) / (down - up)) * 100, 0), 100);
}

/** the Linux on-board computer's page on a display [px of its 1 024]: over the menu's title and keys (main.ts gives the pointer there) */
export const OBC_ON_MDU = { x: 12, y: 12, w: 1000, h: 896 } as const;

const DRAW: Record<Exclude<MduShow, "dps">, { draw(x: Ctx, d: MedsData): void }> = {
  pfd: new Pfd(),
  orbit: new OrbitPfd(),
  oms: new OmsMps(),
  hyd: new HydApu(),
  spi: new Spi(),
  obc: {
    draw(x) {
      const { x: l, y, w, h } = OBC_ON_MDU;
      drawObcSurface(x, obc.drawSource(), l, y, w, h, "interstellar", { footer: true, hint: "EDGE KEY 2 ORDERS · 3 PICTURE" });
    },
  },
};
const DPS = new Dps();

class Mdu implements DuDisplay<MedsData> {
  hz = 20;
  constructor(private name: string) {}
  ready() {
    return true;
  }
  draw(x: Ctx, d: MedsData) {
    const s = d.pages.mdu[this.name]!;
    // (what flies read 20 times a second, the surfaces 10, the systems and the computers 4)
    this.hz = s.show === "pfd" || s.show === "orbit" ? 20 : s.show === "spi" || s.show === "obc" ? 10 : 4;
    if (s.show === "dps") DPS.draw(x, d, IDP[this.name] ?? 1);
    // (the flight instruments: the flight computers' figures; the subsystems' come by their own converters)
    else if (!d.gpc.fly && (s.show === "pfd" || s.show === "orbit")) crossed(x);
    else DRAW[s.show].draw(x, d);
    const m = MENUS[s.menu];
    menu(x, s.show === "dps" ? "" : m.title, m.keys, litKey(s));
    // (its knob, 0…10: a tenth the least one reads)
    const lit = Number(d.deck[`sim/model/shuttle/controls/PFD/mode${KNOBS.indexOf(this.name) + 1}`] ?? 10) / 10;
    if (lit < 1) {
      x.fillStyle = `rgba(0, 0, 0, ${(1 - lit ** 1.6).toFixed(3)})`;
      x.fillRect(0, 0, 1024, 1024);
    }
  }
}
/** the displays' brightness knobs, in FlightGear's order (« PFD/mode1 » … 11) */
const KNOBS = ["L1", "L2", "C1", "C2", "C3", "C4", "C5", "R1", "R2", "A6", "R11"];

/** the head-up displays' picture, in the atlas's last cell (ship.wgsl fsHud) */
const HUD_CELL: [number, number, number, number] = [0.75, 0.5, 0.25, 0.25];

export class ShuttleDu extends DisplaySet<MedsData> {
  // (its head-up glass, its counters' windows: dark)
  protected override wordsAt(name: string) {
    return name === "HUD" || name === "WIN" ? null : super.wordsAt(name);
  }
  /** `strips`: the counters' windows in their cell, « WIN » */
  constructor(cells: Record<string, [number, number, number, number]>, strips: Strips, atlas: number) {
    super(
      { ...cells, HUD: HUD_CELL },
      { ...Object.fromEntries(Object.keys(IDP).map((k) => [k, () => new Mdu(k)])), HUD: () => new Hud(), WIN: () => new Counters(strips) },
      atlas,
      Promise.resolve(),
      // (its switch, its main bus: the head-up displays on any of the three)
      (d, name) =>
        Number(d.deck[`fdm/jsbsim/systems/electrical/display/${name}-pwr-switch`] ?? 1) > 0 &&
        (name in DISPLAY_BUS ? d.power.main[DISPLAY_BUS[name] as 0]! > 24 : d.power.main.some((v) => v > 24)),
      "Shuttle display",
    );
  }
}
