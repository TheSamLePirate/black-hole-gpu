// The GIS viewer's examples (docs/PLAN-GIS-VIEWER-AAA.md G4-3D, fourth lot): 3D objects shipped with the game, set at their real
// place (scripts/build-gis-samples.ts — their sources, places and poses), each added as a file would be (kept in the project,
// offline) and looked at from a chosen point of view.
import eiffelUrl from "../../assets/gis-samples/tour-eiffel.kmz";

export interface GisSample {
  id: string;
  /** its title (English: the panel translates it) */
  title: string;
  /** its file's name in the project */
  file: string;
  url: string;
  /** where it is looked at from once added: a place and a point aimed at, each with its height over the ground [m] */
  view: { from: { lat: number; lon: number; agl: number }; aim: { lat: number; lon: number; agl: number } };
  credit: string;
}

export const GIS_SAMPLES: readonly GisSample[] = [
  {
    id: "tour-eiffel",
    title: "Eiffel Tower (3D model, Paris)",
    file: "tour-eiffel.kmz",
    url: eiffelUrl,
    // (from the Trocadéro's terrace, 1.1 km north-west, at 60 m — the tower whole, its second floor at the centre)
    view: { from: { lat: 48.8636, lon: 2.2868, agl: 60 }, aim: { lat: 48.858256, lon: 2.2945, agl: 115 } },
    credit: "« Eiffel Tower model 3D with best quality », shatlykxfree (Sketchfab), CC BY 4.0",
  },
];

/** A sample's bytes (the game's own file). */
export async function sampleBytes(s: GisSample): Promise<ArrayBuffer> {
  const r = await fetch(s.url);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.arrayBuffer();
}
