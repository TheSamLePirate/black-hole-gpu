// The GIS viewer's examples (docs/PLAN-GIS-VIEWER-AAA.md G4-3D; docs/PLAN-GIS-LUNE-MARS-AAA.md LM5): 3D objects shipped with
// the game, set at their real place (Earth, Moon, Mars), each added as a file would be (kept in the project, offline) and
// looked at from a chosen point of view.
import apolloLmUrl from "../../assets/gis-samples/apollo11-lm.kmz";
import marsRoverUrl from "../../assets/gis-samples/perseverance-ingenuity.kmz";
import eiffelUrl from "../../assets/gis-samples/tour-eiffel.kmz";
import cranesUrl from "../../assets/gis-samples/osm-tower-cranes.kmz";
import monumentsUrl from "../../assets/gis-samples/world-monuments.kmz";
import type { GisBody } from "./body";

export interface GisSample {
  id: string;
  /** (LM5) which body this sample sits on (absent: `"earth"`) */
  body?: GisBody;
  /** its title (English: the panel translates it) */
  title: string;
  /** its file's name in the project */
  file: string;
  url: string;
  defaultOn?: true;
  /** where it is looked at from once added: a place and a point aimed at, each with its height over the ground [m] */
  view: { from: { lat: number; lon: number; agl: number }; aim: { lat: number; lon: number; agl: number } };
  credit: string;
  /** (20 Dec 2026) left out of the GitHub Pages site — too heavy for its 1 GB —: fetched from the game's server when the
   *  page's own origin has no copy (sampleBytes) */
  offPages?: true;
}

/** the game's server: the same build's files, the Pages site's samples left out of it among them (deploy/nginx.conf serves its
 *  KMZ to other origins) */
export const SAMPLES_SERVER = "https://samlepirate.org/";

export const GIS_SAMPLES: readonly GisSample[] = [
  {
    id: "tour-eiffel",
    body: "earth",
    defaultOn: true,
    title: "Eiffel Tower (3D model, Paris)",
    file: "tour-eiffel.kmz",
    url: eiffelUrl,
    // (from the Trocadéro's terrace, 1.1 km north-west, at 60 m — the tower whole, its second floor at the centre)
    view: { from: { lat: 48.8636, lon: 2.2868, agl: 60 }, aim: { lat: 48.858256, lon: 2.2945, agl: 115 } },
    credit: "« Eiffel Tower model 3D with best quality », shatlykxfree (Sketchfab), CC BY 4.0",
  },
  {
    id: "osm-tower-cranes",
    body: "earth",
    defaultOn: true,
    title: "Cranes of the World (OpenStreetMap, animated)",
    file: "osm-tower-cranes.kmz",
    url: cranesUrl,
    // Hirtshals shipyard: OSM node 4762276268 gives the location, a height of 41 m and a working radius of 60 m.
    view: { from: { lat: 57.71593, lon: 10.58819, agl: 34 }, aim: { lat: 57.7167204, lon: 10.588, agl: 23 } },
    credit: "© OpenStreetMap contributors (ODbL 1.0) · https://www.openstreetmap.org/copyright",
  },
  {
    // (scripts/build-gis-monuments.ts, docs/MONUMENTS.md: each modelled from its dimensions or made from a CC BY model, set on
    // its OSM footprint)
    id: "world-monuments",
    body: "earth",
    defaultOn: true,
    title: "Monuments of the World (3D models)",
    file: "world-monuments.kmz",
    url: monumentsUrl,
    // (34.6 MB: the Pages site past its 900 MB guard with it — Sam, 20 Dec 2026 —, its copy on the game's server)
    offPages: true,
    // (Giza: from the plateau 1.1 km south-west of the Great Pyramid, at 120 m — the three pyramids in a row, Khufu at the centre)
    view: { from: { lat: 29.9705, lon: 31.1245, agl: 120 }, aim: { lat: 29.97917, lon: 31.13417, agl: 60 } },
    credit:
      "Models from documented dimensions, and CC BY 4.0 models from Sketchfab credited in each monument (docs/MONUMENTS.md) · footprints © OpenStreetMap contributors (ODbL 1.0)",
  },
  {
    id: "apollo11-lm",
    body: "moon",
    title: "Apollo 11 LM Eagle (Moon, Tranquility Base)",
    file: "apollo11-lm.kmz",
    url: apolloLmUrl,
    // (22 m south-west of Tranquility Base, 8 m over the regolith, looking at the ascent stage at 3.5 m)
    view: { from: { lat: 0.67365, lon: 23.4726, agl: 8 }, aim: { lat: 0.67416, lon: 23.47314, agl: 3.5 } },
    credit: "NASA 3D Resources — Apollo Lunar Module (Public Domain)",
  },
  {
    id: "perseverance-ingenuity",
    body: "mars",
    title: "Perseverance & Ingenuity (Mars, Jezero Crater)",
    file: "perseverance-ingenuity.kmz",
    url: marsRoverUrl,
    // (30 Dec 2026: 8.5 MB, the Pages site at its 900 MB guard again; the Eiffel Tower, loaded at the first launch, stays)
    offPages: true,
    // (16 m south-west of Octavia E. Butler Landing, 5 m over Jezero, framing Perseverance and Ingenuity together)
    view: { from: { lat: 18.4445, lon: 77.45065, agl: 5 }, aim: { lat: 18.4447, lon: 77.45085, agl: 1.2 } },
    credit: "NASA 3D Resources — Mars 2020 Perseverance Rover & Ingenuity Helicopter (Public Domain)",
  },
];

/** A sample's bytes (the game's own file) — one left out of the Pages site, from the game's server when the page's origin has
 *  none (404): the same build's file, by its hashed name. */
export async function sampleBytes(s: GisSample): Promise<ArrayBuffer> {
  let r = await fetch(s.url);
  if (r.status === 404 && s.offPages) r = await fetch(new URL(s.url.split("/").pop()!, SAMPLES_SERVER).href);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.arrayBuffer();
}
