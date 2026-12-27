// The propellant of each craft of the fleet (docs/PLAN-VAISSEAUX-AAA.md, X2b), from the rapidity its engines spent
// (fleet.spent) and the scene's tanks (exhaust speed, mass ratio — engine.ts): its mass left [kg], and back — moved from one
// docked craft to another by controller/refuel.ts (the Endurance refuelling the Ranger and the Lander). Pure.

export interface Tanks {
  exhaust: number;
  massRatio: number;
}

/** A craft's propellant left [kg] (its full mass, the rapidity spent), and its tank's whole [kg]. */
export function propellantKg(mass: number, T: Tanks, spent: number): { kg: number; full: number } {
  const dry = 1 / Math.max(T.massRatio, 1);
  const budget = T.exhaust * Math.log(Math.max(T.massRatio, 1));
  const left = Math.exp(-Math.min(Math.max(spent, 0), budget) / T.exhaust);
  return { kg: Math.max(0, mass * (left - dry)), full: mass * (1 - dry) };
}

/** The rapidity spent that leaves a craft `kg` of propellant (its full mass). */
export function spentFor(mass: number, T: Tanks, kg: number): number {
  const dry = 1 / Math.max(T.massRatio, 1);
  const frac = Math.min(Math.max(dry + kg / mass, dry), 1);
  return Math.max(0, -T.exhaust * Math.log(frac));
}
