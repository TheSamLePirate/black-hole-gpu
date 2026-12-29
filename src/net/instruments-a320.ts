// The A320's pedestal as the crew's console reads it (docs/PLAN-CREW-TOUS-APPAREILS.md L5): its levers' places. Filled by ui/crew-a320.ts.
import { flag, int, maybe, num, type Of } from "./instruments-shape";

export const readA320 = maybe(
  { flaps: int(0, 4), brake: num(0, 1), armed: flag, auto: int(0, 3), park: flag, reverse: flag, ground: flag },
  "flaps",
);
export type InstrumentA320 = NonNullable<Of<typeof readA320>>;
