// The A320's levers of the centre pedestal at the crew's (docs/PLAN-CREW-TOUS-APPAREILS.md L5): what its first officer sets on the captain's
// call — the flaps by their five notches, the speed brake, the ground spoilers armed, the autobrake, the parking brake, the reversers —, the
// cockpit's own levers (src/a320/deckgame.ts, its wheel). Its thrust levers are the CK5's (« fly.lever »), its FCU the CK2's (« ap.fcu »).
import type { ActSpec } from "./crewcmd";

const W = (fr: string, en: string) => ({ fr, en });
const BOOL = { type: "boolean" } as const;
export const A320_FLAPS = ["0", "1", "2", "3", "FULL"] as const;
export const A320_AUTOBRAKE = ["OFF", "LO", "MED", "MAX"] as const;
export const A320_ACTS = {
  "a32.flaps": {
    fam: "a320",
    params: { lever: { type: "number", minimum: 0, maximum: 4, integer: true } },
    required: ["lever"],
    say: (a) => W(`volets ${A320_FLAPS[Number(a.lever)]}`, `flaps ${A320_FLAPS[Number(a.lever)]}`),
  },
  "a32.speedBrake": {
    fam: "a320",
    params: { pos: { type: "number", minimum: 0, maximum: 1 } },
    required: ["pos"],
    say: (a) =>
      Number(a.pos) === 0
        ? W("aérofreins rentrés", "speed brake in")
        : W(`aérofreins ${Math.round(Number(a.pos) * 100)} %`, `speed brake ${Math.round(Number(a.pos) * 100)} %`),
  },
  "a32.spoilers": {
    fam: "a320",
    params: { arm: BOOL },
    required: ["arm"],
    say: (a) => (a.arm ? W("spoilers sol armés", "ground spoilers armed") : W("spoilers sol désarmés", "ground spoilers disarmed")),
  },
  "a32.autobrake": {
    fam: "a320",
    params: { at: { type: "number", minimum: 0, maximum: 3, integer: true } },
    required: ["at"],
    say: (a) => W(`autofrein ${A320_AUTOBRAKE[Number(a.at)]}`, `autobrake ${A320_AUTOBRAKE[Number(a.at)]}`),
  },
  "a32.park": {
    fam: "a320",
    params: { on: BOOL },
    required: ["on"],
    say: (a) => (a.on ? W("frein de parc serré", "parking brake set") : W("frein de parc desserré", "parking brake released")),
  },
  "a32.reverse": {
    fam: "a320",
    params: { on: BOOL },
    required: ["on"],
    say: (a) => (a.on ? W("inverseurs déployés", "reversers out") : W("inverseurs rentrés", "reversers stowed")),
  },
} satisfies Record<string, ActSpec>;
