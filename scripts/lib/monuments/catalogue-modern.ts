// The world's monuments: the towers and modern landmarks (docs/MONUMENTS.md).
import { spec as atomium } from "./models/atomium";
import { spec as burjAlArab } from "./models/burj-al-arab";
import { spec as chrysler } from "./models/chrysler-building";
import { spec as cnTower } from "./models/cn-tower";
import { spec as empireState } from "./models/empire-state-building";
import { spec as gherkin } from "./models/gherkin";
import { spec as marinaBaySands } from "./models/marina-bay-sands";
import { spec as orientalPearl } from "./models/oriental-pearl-tower";
import { spec as petronas } from "./models/petronas-towers";
import { spec as spaceNeedle } from "./models/space-needle";
import { spec as taipei101 } from "./models/taipei-101";
import { spec as theShard } from "./models/the-shard";
import { spec as tokyoTower } from "./models/tokyo-tower";
import { spec as gatewayArch } from "./models/gateway-arch";
import type { MonumentSpec } from "./spec";

export const MODERN: MonumentSpec[] = [
  petronas,
  empireState,
  chrysler,
  taipei101,
  marinaBaySands,
  theShard,
  gherkin,
  burjAlArab,
  gatewayArch,
  atomium,
  cnTower,
  spaceNeedle,
  orientalPearl,
  tokyoTower,
];
