// The world's monuments (docs/MONUMENTS.md): every one the build makes, in the KML's order.
import { MODERN } from "./catalogue-modern";
import { spec as ahuTongariki } from "./models/ahu-tongariki";
import { khafre, khufu, menkaure, sphinx } from "./models/giza";
import { IMPORTED } from "./models/imported";
import { spec as louvrePyramid } from "./models/louvre-pyramid";
import { spec as pantheon } from "./models/pantheon";
import { spec as parthenon } from "./models/parthenon";
import { spec as washington } from "./models/washington";
import type { MonumentSpec } from "./spec";

export const MONUMENTS: MonumentSpec[] = [
  khufu,
  khafre,
  menkaure,
  sphinx,
  washington,
  ...IMPORTED,
  ...MODERN,
  parthenon,
  pantheon,
  ahuTongariki,
  louvrePyramid,
];
