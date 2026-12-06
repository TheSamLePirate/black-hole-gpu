// Complete offline catalog of all 110 Messier deep-sky objects (J2000 ICRS),
// pre-converted once to the game's home frame (J2000 ecliptic via eclOf),
// plus coordinate parsing/formatting (HMS/DMS and decimal degrees).

import type { Vec3 } from "../physics";
import { eclOf } from "../system/orientation";

const D = Math.PI / 180;

export type MessierType = "galaxy" | "nebula" | "globular" | "open" | "planetary" | "remnant" | "other";

export interface MessierObject {
  /** e.g. "M42" */
  id: string;
  /** 1..110 */
  num: number;
  /** NGC/IC designation */
  ngc: string;
  /** English common name (or catalog name if none) */
  name: string;
  /** French common name */
  nameFr: string;
  type: MessierType;
  /** 3-letter IAU constellation */
  con: string;
  /** J2000 Right Ascension [deg, 0..360) */
  raDeg: number;
  /** J2000 Declination [deg, -90..90] */
  decDeg: number;
  /** Apparent visual magnitude */
  mag: number;
  /** Apparent major-axis diameter [arcmin] */
  sizeArcmin: number;
  /** ICRS unit direction vector */
  icrs: Vec3;
  /** Game home-frame (J2000 ecliptic) unit direction vector */
  v: Vec3;
  /** Apparent angular radius [rad] */
  angRad: number;
}

/** Converts J2000 RA/Dec [deg] to a unit ICRS vector. */
export function raDecToIcrs(raDeg: number, decDeg: number): Vec3 {
  const ra = raDeg * D;
  const dec = decDeg * D;
  const cd = Math.cos(dec);
  return [cd * Math.cos(ra), cd * Math.sin(ra), Math.sin(dec)];
}

/** Converts J2000 RA/Dec [deg] to a game home-frame (J2000 ecliptic) unit vector. */
export function raDecToHome(raDeg: number, decDeg: number): Vec3 {
  return eclOf(raDecToIcrs(raDeg, decDeg));
}

// Compact raw tuple: [num, ngc, name, nameFr, type, con, raDeg, decDeg, mag, sizeArcmin]
type RawMessier = [number, string, string, string, MessierType, string, number, number, number, number];

const RAW_MESSIER: RawMessier[] = [
  [1, "NGC 1952", "Crab Nebula", "Nébuleuse du Crabe", "remnant", "Tau", 83.6331, 22.0145, 8.4, 6.0],
  [2, "NGC 7089", "M2 Globular Cluster", "Amas globulaire M2", "globular", "Aqr", 323.3626, -0.8233, 6.5, 16.0],
  [3, "NGC 5272", "M3 Globular Cluster", "Amas globulaire M3", "globular", "CVn", 205.5484, 28.3773, 6.2, 18.0],
  [4, "NGC 6121", "M4 Globular Cluster", "Amas globulaire M4", "globular", "Sco", 245.8968, -26.5257, 5.6, 36.0],
  [5, "NGC 5904", "M5 Globular Cluster", "Amas globulaire M5", "globular", "Ser", 229.6384, 2.081, 5.6, 23.0],
  [6, "NGC 6405", "Butterfly Cluster", "Amas du Papillon", "open", "Sco", 265.0833, -32.2533, 4.2, 25.0],
  [7, "NGC 6475", "Ptolemy Cluster", "Amas de Ptolémée", "open", "Sco", 268.4625, -34.7928, 3.3, 80.0],
  [8, "NGC 6523", "Lagoon Nebula", "Nébuleuse de la Lagune", "nebula", "Sgr", 270.9042, -24.3867, 6.0, 90.0],
  [9, "NGC 6333", "M9 Globular Cluster", "Amas globulaire M9", "globular", "Oph", 259.7991, -18.5163, 7.7, 12.0],
  [10, "NGC 6254", "M10 Globular Cluster", "Amas globulaire M10", "globular", "Oph", 254.2877, -4.1003, 6.6, 20.0],
  [11, "NGC 6705", "Wild Duck Cluster", "Amas du Canard sauvage", "open", "Sct", 282.7667, -6.27, 6.3, 14.0],
  [12, "NGC 6218", "M12 Globular Cluster", "Amas globulaire M12", "globular", "Oph", 251.8091, -1.9485, 6.7, 16.0],
  [13, "NGC 6205", "Hercules Globular Cluster", "Grand Amas d'Hercule", "globular", "Her", 250.4235, 36.4613, 5.8, 20.0],
  [14, "NGC 6402", "M14 Globular Cluster", "Amas globulaire M14", "globular", "Oph", 264.4004, -3.2459, 7.6, 11.0],
  [15, "NGC 7078", "Great Pegasus Cluster", "Amas de Pégase", "globular", "Peg", 322.493, 12.167, 6.2, 18.0],
  [16, "NGC 6611", "Eagle Nebula", "Nébuleuse de l'Aigle", "nebula", "Ser", 274.7, -13.8067, 6.4, 35.0],
  [17, "NGC 6618", "Omega Nebula", "Nébuleuse Oméga (du Cygne)", "nebula", "Sgr", 275.1958, -16.1767, 6.0, 46.0],
  [18, "NGC 6613", "Black Swan Cluster", "Amas ouvert M18", "open", "Sgr", 274.9917, -17.1017, 7.5, 9.0],
  [19, "NGC 6273", "M19 Globular Cluster", "Amas globulaire M19", "globular", "Oph", 255.6575, -26.268, 6.8, 17.0],
  [20, "NGC 6514", "Trifid Nebula", "Nébuleuse Trifide", "nebula", "Sgr", 270.675, -23.03, 6.3, 28.0],
  [21, "NGC 6531", "Webb's Cross", "Amas ouvert M21", "open", "Sgr", 271.0542, -22.49, 6.5, 13.0],
  [22, "NGC 6656", "Sagittarius Cluster", "Grand Amas du Sagittaire", "globular", "Sgr", 279.0998, -23.9047, 5.1, 32.0],
  [23, "NGC 6494", "M23 Open Cluster", "Amas ouvert M23", "open", "Sgr", 269.2667, -18.985, 6.9, 27.0],
  [24, "IC 4715", "Sagittarius Star Cloud", "Nuage d'étoiles du Sagittaire", "other", "Sgr", 274.225, -18.55, 4.6, 90.0],
  [25, "IC 4725", "M25 Open Cluster", "Amas ouvert M25", "open", "Sgr", 277.9458, -19.1167, 4.6, 32.0],
  [26, "NGC 6694", "M26 Open Cluster", "Amas ouvert M26", "open", "Sct", 281.325, -9.3833, 8.0, 15.0],
  [27, "NGC 6853", "Dumbbell Nebula", "Nébuleuse de l'Haltère", "planetary", "Vul", 299.9015, 22.7212, 7.5, 8.0],
  [28, "NGC 6626", "M28 Globular Cluster", "Amas globulaire M28", "globular", "Sgr", 276.1367, -24.8698, 6.8, 11.2],
  [29, "NGC 6913", "Cooling Tower Cluster", "Amas ouvert M29", "open", "Cyg", 305.9833, 38.5233, 7.1, 7.0],
  [30, "NGC 7099", "M30 Globular Cluster", "Amas globulaire M30", "globular", "Cap", 325.0922, -23.1799, 7.2, 12.0],
  [31, "NGC 224", "Andromeda Galaxy", "Galaxie d'Andromède", "galaxy", "And", 10.6847, 41.2687, 3.4, 178.0],
  [32, "NGC 221", "M32 Dwarf Galaxy", "Galaxie naine M32", "galaxy", "And", 10.6743, 40.8652, 8.1, 8.7],
  [33, "NGC 598", "Triangulum Galaxy", "Galaxie du Triangle", "galaxy", "Tri", 23.4621, 30.6599, 5.7, 73.0],
  [34, "NGC 1039", "Spiral Cluster", "Amas ouvert M34", "open", "Per", 40.5333, 42.7617, 5.5, 35.0],
  [35, "NGC 2168", "Shoe-Buckle Cluster", "Amas ouvert M35", "open", "Gem", 92.275, 24.3333, 5.3, 28.0],
  [36, "NGC 1960", "Pinwheel Cluster (Aur)", "Amas ouvert M36", "open", "Aur", 84.0833, 34.14, 6.3, 12.0],
  [37, "NGC 2099", "Salt and Pepper Cluster", "Amas ouvert M37", "open", "Aur", 88.075, 32.5533, 6.2, 24.0],
  [38, "NGC 1912", "Starfish Cluster", "Amas de l'Étoile de mer", "open", "Aur", 82.1667, 35.8483, 7.4, 21.0],
  [39, "NGC 7092", "M39 Open Cluster", "Amas ouvert M39", "open", "Cyg", 322.95, 48.4333, 4.6, 32.0],
  [40, "Winnecke 4", "Winnecke 4 Double Star", "Étoile double Winnecke 4", "other", "UMa", 185.5521, 58.0829, 8.4, 0.8],
  [41, "NGC 2287", "Little Beehive Cluster", "Amas ouvert M41", "open", "CMa", 101.5042, -20.7567, 4.5, 38.0],
  [42, "NGC 1976", "Orion Nebula", "Nébuleuse d'Orion", "nebula", "Ori", 83.8221, -5.3911, 4.0, 65.0],
  [43, "NGC 1982", "De Mairan's Nebula", "Nébuleuse de De Mairan", "nebula", "Ori", 83.8808, -5.2703, 9.0, 20.0],
  [44, "NGC 2632", "Beehive Cluster (Praesepe)", "Amas de la Crèche", "open", "Cnc", 130.1, 19.6667, 3.7, 95.0],
  [45, "Melotte 22", "Pleiades", "Les Pléiades", "open", "Tau", 56.75, 24.1167, 1.6, 110.0],
  [46, "NGC 2437", "M46 Open Cluster", "Amas ouvert M46", "open", "Pup", 115.4458, -14.81, 6.0, 27.0],
  [47, "NGC 2422", "M47 Open Cluster", "Amas ouvert M47", "open", "Pup", 114.15, -14.4833, 4.4, 30.0],
  [48, "NGC 2548", "M48 Open Cluster", "Amas ouvert M48", "open", "Hya", 123.4292, -5.75, 5.5, 54.0],
  [49, "NGC 4472", "M49 Elliptical Galaxy", "Galaxie elliptique M49", "galaxy", "Vir", 187.445, 8.0004, 8.4, 10.2],
  [50, "NGC 2323", "Heart-Shaped Cluster", "Amas ouvert M50", "open", "Mon", 105.7, -8.3383, 5.9, 16.0],
  [51, "NGC 5194", "Whirlpool Galaxy", "Galaxie du Tourbillon", "galaxy", "CVn", 202.4696, 47.1953, 8.4, 11.2],
  [52, "NGC 7654", "Scorpion Cluster", "Amas ouvert M52", "open", "Cas", 351.2, 61.5933, 5.0, 13.0],
  [53, "NGC 5024", "M53 Globular Cluster", "Amas globulaire M53", "globular", "Com", 198.2302, 18.1682, 7.6, 13.0],
  [54, "NGC 6715", "M54 Globular Cluster", "Amas globulaire M54", "globular", "Sgr", 283.7638, -30.4799, 7.6, 12.0],
  [55, "NGC 6809", "Specter Cluster", "Amas globulaire M55", "globular", "Sgr", 294.9988, -30.9647, 6.3, 19.0],
  [56, "NGC 6779", "M56 Globular Cluster", "Amas globulaire M56", "globular", "Lyr", 289.1482, 30.1835, 8.3, 8.8],
  [57, "NGC 6720", "Ring Nebula", "Nébuleuse de l'Anneau", "planetary", "Lyr", 283.3962, 33.0291, 8.8, 1.4],
  [58, "NGC 4579", "M58 Spiral Galaxy", "Galaxie spirale M58", "galaxy", "Vir", 189.4317, 11.8181, 9.7, 5.9],
  [59, "NGC 4621", "M59 Elliptical Galaxy", "Galaxie elliptique M59", "galaxy", "Vir", 190.5096, 11.6469, 9.6, 5.4],
  [60, "NGC 4649", "M60 Elliptical Galaxy", "Galaxie elliptique M60", "galaxy", "Vir", 190.9167, 11.5526, 8.8, 7.4],
  [61, "NGC 4303", "Swelling Spiral Galaxy", "Galaxie spirale M61", "galaxy", "Vir", 185.4789, 4.4738, 9.7, 6.5],
  [62, "NGC 6266", "Flickering Globular", "Amas globulaire M62", "globular", "Oph", 255.3033, -30.1137, 6.5, 15.0],
  [63, "NGC 5055", "Sunflower Galaxy", "Galaxie du Tournesol", "galaxy", "CVn", 198.9555, 42.0293, 8.6, 12.6],
  [64, "NGC 4826", "Black Eye Galaxy", "Galaxie de l'Œil noir", "galaxy", "Com", 194.1821, 21.6827, 8.5, 10.7],
  [65, "NGC 3623", "Leo Triplet M65", "Galaxie M65 (Triplet du Lion)", "galaxy", "Leo", 169.7332, 13.0922, 9.3, 9.8],
  [66, "NGC 3627", "Leo Triplet M66", "Galaxie M66 (Triplet du Lion)", "galaxy", "Leo", 170.0626, 12.9915, 8.9, 9.1],
  [67, "NGC 2682", "King Cobra Cluster", "Amas ouvert M67", "open", "Cnc", 132.825, 11.8167, 6.1, 30.0],
  [68, "NGC 4590", "M68 Globular Cluster", "Amas globulaire M68", "globular", "Hya", 189.8666, -26.7441, 7.8, 11.0],
  [69, "NGC 6637", "M69 Globular Cluster", "Amas globulaire M69", "globular", "Sgr", 277.8463, -32.3481, 7.6, 9.8],
  [70, "NGC 6681", "M70 Globular Cluster", "Amas globulaire M70", "globular", "Sgr", 280.8032, -32.2921, 7.9, 8.0],
  [71, "NGC 6838", "Angelfish Cluster", "Amas globulaire M71", "globular", "Sge", 298.4437, 18.7792, 8.2, 7.2],
  [72, "NGC 6981", "M72 Globular Cluster", "Amas globulaire M72", "globular", "Aqr", 313.3654, -12.5373, 9.3, 6.6],
  [73, "NGC 6994", "M73 Asterism", "Astérisme M73", "other", "Aqr", 314.7458, -12.6333, 9.0, 2.8],
  [74, "NGC 628", "Phantom Galaxy", "Galaxie du Fantôme", "galaxy", "Psc", 24.1739, 15.7837, 9.4, 10.5],
  [75, "NGC 6864", "M75 Globular Cluster", "Amas globulaire M75", "globular", "Sgr", 301.5198, -21.9212, 8.5, 6.8],
  [76, "NGC 650", "Little Dumbbell Nebula", "Petite Haltère", "planetary", "Per", 25.5819, 51.5754, 10.1, 2.7],
  [77, "NGC 1068", "Cetus A", "Galaxie M77 (Cetus A)", "galaxy", "Cet", 40.6696, -0.0133, 8.9, 7.1],
  [78, "NGC 2068", "M78 Reflection Nebula", "Nébuleuse par réflexion M78", "nebula", "Ori", 86.6917, 0.0792, 8.3, 8.0],
  [79, "NGC 1904", "M79 Globular Cluster", "Amas globulaire M79", "globular", "Lep", 81.0441, -24.5243, 7.7, 9.6],
  [80, "NGC 6093", "M80 Globular Cluster", "Amas globulaire M80", "globular", "Sco", 244.26, -22.9761, 7.3, 10.0],
  [81, "NGC 3031", "Bode's Galaxy", "Galaxie de Bode", "galaxy", "UMa", 148.8882, 69.0653, 6.9, 26.9],
  [82, "NGC 3034", "Cigar Galaxy", "Galaxie du Cigare", "galaxy", "UMa", 148.9685, 69.6797, 8.4, 11.2],
  [83, "NGC 5236", "Southern Pinwheel Galaxy", "Galaxie du Moulinet du Sud", "galaxy", "Hya", 204.2538, -29.8658, 7.5, 12.9],
  [84, "NGC 4374", "M84 Lenticular Galaxy", "Galaxie lenticulaire M84", "galaxy", "Vir", 186.2656, 12.887, 9.1, 6.5],
  [85, "NGC 4382", "M85 Lenticular Galaxy", "Galaxie lenticulaire M85", "galaxy", "Com", 186.3502, 18.1911, 9.1, 7.1],
  [86, "NGC 4406", "M86 Lenticular Galaxy", "Galaxie lenticulaire M86", "galaxy", "Vir", 186.5492, 12.946, 8.9, 8.9],
  [87, "NGC 4486", "Virgo A (M87)", "Galaxie M87 (Virgo A)", "galaxy", "Vir", 187.7059, 12.3911, 8.6, 8.3],
  [88, "NGC 4501", "M88 Spiral Galaxy", "Galaxie spirale M88", "galaxy", "Com", 187.9967, 14.4204, 9.6, 6.9],
  [89, "NGC 4552", "M89 Elliptical Galaxy", "Galaxie elliptique M89", "galaxy", "Vir", 188.9162, 12.5563, 9.8, 5.1],
  [90, "NGC 4569", "M90 Spiral Galaxy", "Galaxie spirale M90", "galaxy", "Vir", 189.2076, 13.1629, 9.5, 9.5],
  [91, "NGC 4548", "M91 Barred Spiral", "Galaxie spirale barrée M91", "galaxy", "Com", 188.8602, 14.4963, 10.2, 5.4],
  [92, "NGC 6341", "M92 Globular Cluster", "Amas globulaire M92", "globular", "Her", 259.2808, 43.1359, 6.4, 14.0],
  [93, "NGC 2447", "Critter Cluster", "Amas ouvert M93", "open", "Pup", 116.125, -23.8567, 6.0, 22.0],
  [94, "NGC 4736", "Cat's Eye Galaxy", "Galaxie de l'Œil de crocodile", "galaxy", "CVn", 192.7211, 41.1205, 8.2, 11.2],
  [95, "NGC 3351", "M95 Barred Spiral", "Galaxie spirale barrée M95", "galaxy", "Leo", 160.9906, 11.7037, 9.7, 7.4],
  [96, "NGC 3368", "M96 Spiral Galaxy", "Galaxie spirale M96", "galaxy", "Leo", 161.6906, 11.8199, 9.2, 7.6],
  [97, "NGC 3587", "Owl Nebula", "Nébuleuse du Hibou", "planetary", "UMa", 168.6988, 55.019, 9.9, 3.4],
  [98, "NGC 4192", "M98 Spiral Galaxy", "Galaxie spirale M98", "galaxy", "Com", 183.4512, 14.9003, 10.1, 9.8],
  [99, "NGC 4254", "Coma Pinwheel Galaxy", "Galaxie spirale M99", "galaxy", "Com", 184.7068, 14.4165, 9.9, 5.4],
  [100, "NGC 4321", "Mirror Galaxy", "Galaxie spirale M100", "galaxy", "Com", 185.7289, 15.8223, 9.3, 7.4],
  [101, "NGC 5457", "Pinwheel Galaxy", "Galaxie du Moulinet", "galaxy", "UMa", 210.8024, 54.3488, 7.9, 28.8],
  [102, "NGC 5866", "Spindle Galaxy", "Galaxie du Fuseau", "galaxy", "Dra", 226.6232, 55.7632, 9.9, 4.7],
  [103, "NGC 581", "M103 Open Cluster", "Amas ouvert M103", "open", "Cas", 23.3417, 60.6583, 7.4, 6.0],
  [104, "NGC 4594", "Sombrero Galaxy", "Galaxie du Sombrero", "galaxy", "Vir", 189.9976, -11.6231, 8.0, 8.7],
  [105, "NGC 3379", "M105 Elliptical Galaxy", "Galaxie elliptique M105", "galaxy", "Leo", 161.9567, 12.5816, 9.3, 5.4],
  [106, "NGC 4258", "M106 Spiral Galaxy", "Galaxie spirale M106", "galaxy", "CVn", 184.7396, 47.3037, 8.4, 18.6],
  [107, "NGC 6171", "Crucifix Cluster", "Amas globulaire M107", "globular", "Oph", 248.1328, -13.0538, 7.9, 13.0],
  [108, "NGC 3556", "Surfboard Galaxy", "Galaxie de la Planche de surf", "galaxy", "UMa", 167.879, 55.6741, 10.0, 8.7],
  [109, "NGC 3992", "Vacuum Cleaner Galaxy", "Galaxie spirale barrée M109", "galaxy", "UMa", 179.3999, 53.3745, 9.8, 7.6],
  [110, "NGC 205", "M110 Dwarf Galaxy", "Galaxie naine M110", "galaxy", "And", 10.0919, 41.6854, 8.5, 21.9],
];

export const MESSIER: MessierObject[] = RAW_MESSIER.map(([num, ngc, name, nameFr, type, con, raDeg, decDeg, mag, sizeArcmin]) => {
  const icrs = raDecToIcrs(raDeg, decDeg);
  return {
    id: `M${num}`,
    num,
    ngc,
    name,
    nameFr,
    type,
    con,
    raDeg,
    decDeg,
    mag,
    sizeArcmin,
    icrs,
    v: eclOf(icrs),
    angRad: (sizeArcmin / 2) * (D / 60),
  };
});

export const MESSIER_BY_ID = new Map<string, MessierObject>(MESSIER.map((m) => [m.id, m]));

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

/** Formats RA [deg] as sexagesimal "05h 35m 17.3s". */
export function fmtRaHms(raDeg: number, decimals = 1): string {
  const norm = ((raDeg % 360) + 360) % 360;
  const totalSec = (norm / 15) * 3600;
  const h = Math.floor(totalSec / 3600) % 24;
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const sStr = decimals > 0 ? s.toFixed(decimals).padStart(3 + decimals, "0") : String(Math.floor(s)).padStart(2, "0");
  return `${String(h).padStart(2, "0")}h ${String(m).padStart(2, "0")}m ${sStr}s`;
}

/** Formats Dec [deg] as sexagesimal "−05° 23′ 28″". */
export function fmtDecDms(decDeg: number, decimals = 0): string {
  const sign = decDeg < 0 ? "−" : "+";
  const a = Math.min(90, Math.abs(decDeg));
  const totalSec = a * 3600;
  const d = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const sStr = decimals > 0 ? s.toFixed(decimals).padStart(3 + decimals, "0") : String(Math.round(s)).padStart(2, "0");
  return `${sign}${String(d).padStart(2, "0")}° ${String(m).padStart(2, "0")}′ ${sStr}″`;
}

/**
 * Parses a user-entered RA/Dec coordinate string in either sexagesimal or decimal degrees:
 * - "05h35m17s -05°23'28\"" / "5h 35.3m -5d 23m" / "05:35:17 -05:23:28"
 * - "83.822 -5.391" / "83.822, -5.391"
 */
export function parseRaDec(input: string): { raDeg: number; decDeg: number } | null {
  const s = input.trim().replace(/[−–]/g, "-").replace(/[′']/g, "m").replace(/[″"]/g, "s").replace(/°/g, "d");
  if (!s) return null;

  // Sexagesimal HMS + DMS (explicit h/m/s or colon-separated)
  const hmsDms = s.match(
    /^(\d{1,2})\s*(?:h|:)\s*(\d{1,2}(?:\.\d+)?)\s*(?:m|:)?\s*(\d{1,2}(?:\.\d+)?)?\s*s?[\s,;]+([+-]?\d{1,2})\s*(?:d|:)\s*(\d{1,2}(?:\.\d+)?)\s*(?:m|:)?\s*(\d{1,2}(?:\.\d+)?)?\s*s?$/i,
  );
  if (hmsDms) {
    const rh = Number(hmsDms[1]);
    const rm = Number(hmsDms[2]);
    const rs = hmsDms[3] ? Number(hmsDms[3]) : 0;
    const ddStr = hmsDms[4]!;
    const sign = ddStr.startsWith("-") ? -1 : 1;
    const dd = Math.abs(Number(ddStr));
    const dm = Number(hmsDms[5]);
    const ds = hmsDms[6] ? Number(hmsDms[6]) : 0;
    const raDeg = (rh + rm / 60 + rs / 3600) * 15;
    const decDeg = sign * (dd + dm / 60 + ds / 3600);
    if (raDeg >= 0 && raDeg < 360 && decDeg >= -90 && decDeg <= 90) return { raDeg, decDeg };
    return null;
  }

  // Decimal degrees: "83.822 -5.391" or "83.822, -5.391"
  const decPair = s.match(/^([+-]?\d+(?:\.\d+)?)d?[\s,;]+([+-]?\d+(?:\.\d+)?)d?$/i);
  if (decPair) {
    const raDeg = ((Number(decPair[1]) % 360) + 360) % 360;
    const decDeg = Number(decPair[2]);
    if (Number.isFinite(raDeg) && Number.isFinite(decDeg) && decDeg >= -90 && decDeg <= 90) {
      return { raDeg, decDeg };
    }
  }
  return null;
}

/** Finds a single Messier object by id ("M42", "m 42"), NGC, or English/French common name. */
export function findMessier(query: string): MessierObject | null {
  const q = fold(query);
  if (!q) return null;
  const mMatch = q.match(/^m\s*0*(\d{1,3})$/);
  if (mMatch) {
    const num = Number(mMatch[1]);
    return MESSIER_BY_ID.get(`M${num}`) ?? null;
  }
  return (
    MESSIER.find((m) => fold(m.id) === q || fold(m.ngc) === q || fold(m.name) === q || fold(m.nameFr) === q) ??
    MESSIER.find((m) => fold(m.name).includes(q) || fold(m.nameFr).includes(q) || fold(m.ngc).includes(q)) ??
    null
  );
}

/** Searches Messier objects matching a query (id, NGC, FR/EN name, constellation, type). */
export function searchMessier(query: string): MessierObject[] {
  const q = fold(query);
  if (!q) return MESSIER;
  const mMatch = q.match(/^m\s*0*(\d{1,3})$/);
  if (mMatch) {
    const exact = MESSIER_BY_ID.get(`M${Number(mMatch[1])}`);
    if (exact) return [exact];
  }
  return MESSIER.filter(
    (m) => fold(m.id).includes(q) || fold(m.ngc).includes(q) || fold(m.name).includes(q) || fold(m.nameFr).includes(q) || fold(m.con) === q,
  );
}
