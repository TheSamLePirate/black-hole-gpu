// The console's units: the game's own (ui/unitsys.ts), their figures written as its language writes them — « 0,5 m » in French, as the tiles.
import { type Units, unitsOf as gameUnits, type UnitSys } from "../ui/unitsys";
import { lang } from "./lang";

const FR = new Map<UnitSys, Units>();
export function unitsOf(sys: UnitSys): Units {
  const u = gameUnits(sys);
  if (lang() !== "fr") return u;
  let w = FR.get(sys);
  if (!w) {
    // (its figures' point alone: « 12.4 km » — never a word's)
    w = Object.fromEntries(
      Object.entries(u).map(([k, f]) => [
        k,
        /^f[A-Z]/.test(k) && typeof f === "function"
          ? (...a: unknown[]) => String((f as (...a: unknown[]) => unknown)(...a)).replace(/(\d)\.(?=\d)/g, "$1,")
          : f,
      ]),
    ) as unknown as Units;
    FR.set(sys, w);
  }
  return w;
}
