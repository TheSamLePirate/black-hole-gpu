// A spacecraft's views, apart from the console's start (docs/PLAN-CREW-TOUS-APPAREILS.md L5): its orbit, its attitude,
// its docking, its budget, its systems, its descent — every spacecraft's, the Shuttle's own beside them (craft/shuttle.ts). Fetched when a
// spacecraft is followed: an aeroplane's console, a helicopter's, a drone's never needs them.
import { drawDescent } from "../draw/descent";
import { drawNavball } from "../draw/navball";
import { drawOrbit } from "../draw/orbit";
import { drawBudget, drawDock, drawEecom, drawGround, drawRelativity, drawTimeline } from "../draw/spaceviews";
import { timeBetween } from "../orbitmath";
import type { CraftPart } from "./host";

const space = {
  ...{ drawBudget, drawDescent, drawDock, drawEecom, drawGround, drawNavball, drawOrbit, drawRelativity, drawTimeline },
  timeBetween,
};
export type SpaceViews = typeof space;
export const part: CraftPart & { space: SpaceViews } = { space };
