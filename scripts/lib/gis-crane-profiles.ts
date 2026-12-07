import type { CranePaint, CraneShape } from "./gis-crane-showcase";

interface CraneProfile {
  shape: CraneShape;
  form: string;
  source: string;
  reference?: string;
  height?: { metres: number; source: string; overridesOsm?: true };
  reach?: { metres: number; source: string };
  paint?: CranePaint;
  startsPaused?: boolean;
  placement?: { lat: number; lon: number; heading: number; source: string };
  replacesBuilding?: true;
}

const FINNIESTON = "https://portal.historicenvironment.scot/designation/LB33285";
const BREMERTON = "https://www.navsea.navy.mil/home/shipyards/psns-imf/";
const HENSEN = "https://www.kranenprojekt.nl/Resources/Nieuwsbrief%202018-2%20NEDSEK%20compr.pdf#page=3";
const WOLFF = "https://www.wolffkran.com/resources/ecics_222.pdf#page=1";
const LIEBHERR = "https://www.liebherr.com/en-pt/group/about-liebherr/history/1949-1960-5968907";

const FIXED: CraneProfile = { shape: "modern", form: "Flat-top tower crane", source: "Generic tower crane" };
const RAIL: CraneProfile = {
  shape: "rail",
  form: "Rail-mounted tower crane",
  source: "OSM crane:mobile=rail; portal dimensions estimated",
};
const SITE: Record<string, CraneProfile> = {
  "relation/7279150": {
    shape: "finnieston",
    form: "Finnieston cantilever crane",
    source: "Historic Environment Scotland LB33285",
    reference: FINNIESTON,
    startsPaused: true,
    // Historic Environment Scotland grid reference NS 57103 65151 in WGS84. The east-southeast arm is drawn by OSM way 226389554.
    placement: { lat: 55.8582995, lon: -4.2845663, heading: 201, source: "HES OS grid location; jib bearing from the OSM outline" },
    replacesBuilding: true,
  },
  "way/949893537": {
    shape: "bremerton",
    form: "Bremerton Hammerhead Crane 28",
    source: "NAVSEA archival description and photographs",
    reference: BREMERTON,
    height: { metres: 76.2, source: "NAVSEA (250 ft)", overridesOsm: true },
    startsPaused: true,
    // The widened neck in OSM way 949893537 is the tower; the longer arm heads west.
    placement: { lat: 47.5580808, lon: -122.63021, heading: 0, source: "Tower and west arm estimated from the OSM outline" },
  },
  "node/12862557788": {
    shape: "hensen",
    form: "Hensen dockyard crane on rails",
    source: "NedSEK, Willemsoord dock II",
    reference: HENSEN,
    reach: { metres: 37.5, source: "NedSEK, Willemsoord dock II" },
    startsPaused: true,
  },
};

function shapeFor(key: string, tags: Record<string, string>): CraneProfile {
  const match = SITE[key];
  if (match) return match;
  const name = `${tags.model ?? ""} ${tags.name ?? ""}`;
  if (/^wolffkran$/i.test(tags.manufacturer ?? "") && /\b8060\b/.test(name)) {
    return {
      shape: "wolff",
      form: "WOLFF 8060 Cross (illustrative jib configuration)",
      source: "OSM model identification and WOLFFKRAN drawings",
      reference: WOLFF,
      reach: { metres: 60, source: "Estimated (illustrative configuration)" },
    };
  }
  if (/^liebherr$/i.test(tags.manufacturer ?? "") && /^TK\s*16$/i.test(tags.model ?? "") && tags.historic === "yes") {
    return {
      shape: "vintage",
      form: "Early mobile tower crane (period interpretation)",
      source: "OSM Liebherr TK 16; silhouette based on the documented early TK family",
      reference: LIEBHERR,
      startsPaused: true,
      height: { metres: 18, source: "Estimated (period model)" },
      reach: { metres: 16, source: "Estimated (period model)" },
    };
  }
  return tags["crane:mobile"] === "rail" ? RAIL : FIXED;
}

// OSM uses named colours and semicolon-separated values. Use only combinations the meshes can represent.
export function craneProfile(key: string, tags: Record<string, string>): CraneProfile {
  const colour = tags.colour?.trim().toLowerCase();
  const paint: CranePaint | undefined =
    colour === "yellow"
      ? "yellow"
      : colour === "gray" || colour === "grey"
        ? "grey"
        : colour === "red"
          ? "red"
          : colour === "green"
            ? "green"
            : colour && /^(red\s*(;|and)\s*white|white\s*(;|and)\s*red)$/.test(colour)
              ? "red-white"
              : undefined;
  return { ...shapeFor(key, tags), paint };
}
