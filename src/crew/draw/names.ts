// The bodies' names in the console's language (out of draw/orbit.ts as they were: the console's start needs them, not the orbits' views).
import { lang } from "../lang";

export const BODY_FR: Record<string, string> = {
  sun: "Soleil",
  mercury: "Mercure",
  venus: "Vénus",
  earth: "Terre",
  moon: "Lune",
  mars: "Mars",
  phobos: "Phobos",
  deimos: "Déimos",
  jupiter: "Jupiter",
  io: "Io",
  europa: "Europe",
  ganymede: "Ganymède",
  callisto: "Callisto",
  saturn: "Saturne",
  titan: "Titan",
  enceladus: "Encelade",
  uranus: "Uranus",
  neptune: "Neptune",
  triton: "Triton",
  pluto: "Pluton",
  wormhole: "Trou de ver",
  gargantua: "Gargantua",
  mouth: "Bouche du trou de ver",
  miller: "Miller",
  mann: "Mann",
  edmunds: "Edmunds",
  k2: "K2 (étoile)",
};
const BODY_EN: Record<string, string> = {
  wormhole: "Wormhole",
  mouth: "Wormhole mouth",
  k2: "K2 (star)",
  jwst: "JWST",
  soho: "SOHO",
  iss: "ISS",
};
/** a body's name in the console's language (English: its own name, capitalised) */
export const bodyName = (id: string): string => {
  const m = /^lag:([a-z0-9]+):([1-5])$/.exec(id);
  if (m) {
    const sec = m[1]!;
    const idx = m[2]!;
    const pri =
      sec === "moon"
        ? "earth"
        : sec === "io" || sec === "europa" || sec === "ganymede" || sec === "callisto"
          ? "jupiter"
          : sec === "titan"
            ? "saturn"
            : sec === "charon"
              ? "pluto"
              : "sun";
    return `${bodyName(pri)}–${bodyName(sec)} L${idx}`;
  }
  return (lang() === "fr" ? BODY_FR[id] : BODY_EN[id]) ?? (id ? id[0]!.toUpperCase() + id.slice(1) : "—");
};
