// SOHO's own pictures for its visit (assets/soho/images/, src/soho/images.ts): bun scripts/fetch-soho-images.ts
//
// From the Helioviewer Project's API (https://api.helioviewer.org — ESA/NASA; the images courtesy of SOHO/EIT, SOHO/LASCO and
// SOHO/MDI consortia: SOHO is a project of international cooperation between ESA and NASA). Each: the layer's image nearest the date
// asked, its own instant and scale written down, cut to the instrument's field, 768 px, WebP. The originals are kept in SOHO_DATA/hv.

import { mkdirSync } from "node:fs";
const ROOT = new URL("..", import.meta.url).pathname;
const SRC = `${process.env.SOHO_DATA ?? `${process.env.HOME}/Documents/DEV/soho-data`}/hv`;
const OUT = `${ROOT}assets/soho/images`;
mkdirSync(SRC, { recursive: true });
mkdirSync(OUT, { recursive: true });

/** Helioviewer's source, the field kept [arcsec], the picture's side [px] */
const LAYERS = {
  eit171: [0, 2700, 768],
  eit195: [1, 2700, 768],
  eit284: [2, 2700, 768],
  eit304: [3, 2700, 768],
  c2: [4, 12186, 768],
  c3: [5, 57344, 768],
  mdiMag: [6, 2200, 768],
  mdiInt: [7, 2200, 768],
} as const;
type Layer = keyof typeof LAYERS;

const iso = (ms: number) => `${new Date(ms).toISOString().slice(0, 19)}Z`;
const every = (l: Layer, from: string, to: string, min: number): [Layer, string][] => {
  const out: [Layer, string][] = [];
  for (let t = Date.parse(from); t <= Date.parse(to); t += min * 60e3) out.push([l, iso(t)]);
  return out;
};
const WANT: Record<string, [Layer, string][]> = {
  // the four temperatures and the surface, one day of 2001's maximum
  day: (["eit304", "eit171", "eit195", "eit284", "mdiInt", "mdiMag", "c2", "c3"] as Layer[]).map((l) => [l, "2001-03-29T07:00:00Z"]),
  // thirty years of the Sun: twice a year
  cycle: Array.from({ length: 61 }, (_, i) => ["eit195", `${1996 + Math.floor(i / 2)}-${i % 2 ? "10" : "04"}-15T12:00:00Z`]) as [
    Layer,
    string,
  ][],
  // 28 October 2003
  halloweenC2: every("c2", "2003-10-28T10:30:00Z", "2003-10-28T12:54:00Z", 24),
  halloweenC3: every("c3", "2003-10-28T10:42:00Z", "2003-10-28T16:42:00Z", 36),
  halloweenEit: every("eit195", "2003-10-28T10:24:00Z", "2003-10-28T11:48:00Z", 12),
  // two comets: McNaught (January 2007), ISON (28 – 30 November 2013)
  mcnaught: every("c3", "2007-01-12T06:00:00Z", "2007-01-15T18:00:00Z", 360),
  ison: every("c3", "2013-11-28T06:00:00Z", "2013-11-30T06:00:00Z", 240),
  isonC2: every("c2", "2013-11-28T16:00:00Z", "2013-11-29T02:00:00Z", 100),
  // the last days before its silence, the first after
  loss: [
    ["eit195", "1998-06-24T12:00:00Z"],
    ["eit195", "1998-10-15T12:00:00Z"],
  ],
  first: [
    ["eit195", "1996-01-15T20:51:00Z"],
    ["eit304", "1996-01-15T22:00:00Z"],
    ["c2", "1997-02-21T01:00:00Z"],
  ],
};

interface Img {
  file: string;
  set: string;
  layer: Layer;
  /** its own instant [UTC s] */
  t: number;
  /** its side on the sky [arcsec] */
  field: number;
}
const jobs = Object.entries(WANT).flatMap(([set, l]) => l.map(([layer, d]) => ({ set, layer, d })));
const out = new Map<string, Img>();
let k = 0;
let bad = 0;
const API = "https://api.helioviewer.org/v2";
const get = async (u: string) => {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(u, { signal: AbortSignal.timeout(45_000) });
      if (r.ok) return r;
    } catch {}
    await Bun.sleep(800 * (i + 1));
  }
  return null;
};
async function one() {
  while (k < jobs.length) {
    const { set, layer, d } = jobs[k++]!;
    const [id, field, px] = LAYERS[layer];
    const meta = `${SRC}/${layer}-${d.replace(/[:]/g, "")}.json`;
    let m = (await Bun.file(meta).exists()) ? ((await Bun.file(meta).json()) as { date: string }) : null;
    if (!m) {
      const r = await get(`${API}/getClosestImage/?date=${d}&sourceId=${id}`);
      if (!r) {
        bad++;
        continue;
      }
      m = (await r.json()) as { date: string };
      await Bun.write(meta, JSON.stringify(m));
    }
    const at = Date.parse(`${m.date.replace(" ", "T")}Z`);
    const name = `${layer}-${new Date(at).toISOString().slice(0, 16).replace(/[-:T]/g, "")}`;
    const png = `${SRC}/${name}.png`;
    if (!(await Bun.file(png).exists())) {
      const r = await get(
        `${API}/takeScreenshot/?imageScale=${field / px}&layers=${encodeURIComponent(`[${id},1,100]`)}&date=${iso(at)}&x0=0&y0=0&width=${px}&height=${px}&display=true&watermark=false`,
      );
      if (!r) {
        bad++;
        continue;
      }
      await Bun.write(png, await r.arrayBuffer());
    }
    const file = `${name}.webp`;
    if (!(await Bun.file(`${OUT}/${file}`).exists()))
      await Bun.$`magick ${png} -background black -alpha remove -quality ${layer.startsWith("eit") ? 74 : 68} ${`${OUT}/${file}`}`.quiet();
    // (a blank image of the archive: left out)
    if (Bun.file(`${OUT}/${file}`).size < 3000) {
      console.log("blank:", name);
      continue;
    }
    out.set(`${set}/${file}`, { file, set, layer, t: Math.round(at / 1e3), field });
  }
}
await Promise.all([one(), one(), one(), one()]);
const rows = [...out.values()].sort((a, b) => a.set.localeCompare(b.set) || a.t - b.t);
const files = [...new Set(rows.map((r) => r.file))];
const id = (f: string) => `i_${f.replace(/\W/g, "_")}`;
await Bun.write(
  `${ROOT}src/soho/images.ts`,
  `// Generated by scripts/fetch-soho-images.ts — do not edit. SOHO's own pictures (assets/soho/images), courtesy of the SOHO/EIT,
// SOHO/LASCO and SOHO/MDI consortia, through the Helioviewer Project: SOHO is a project of international cooperation between ESA and NASA.
${files.map((f) => `import ${id(f)} from "../../assets/soho/images/${f}" with { type: "file" };`).join("\n")}

export type SohoLayer = ${Object.keys(LAYERS)
    .map((l) => `"${l}"`)
    .join(" | ")};
export interface SohoImage {
  url: string;
  layer: SohoLayer;
  /** its own instant [UTC s], its side on the sky [arcsec] */
  t: number;
  field: number;
}
/** The visit's pictures, by what they show, each set in its order of time */
export const SOHO_IMAGES = {
${Object.keys(WANT)
  .map(
    (s) =>
      `  ${s}: [\n${rows
        .filter((r) => r.set === s)
        .map((r) => `    { url: ${id(r.file)}, layer: "${r.layer}", t: ${r.t}, field: ${r.field} },`)
        .join("\n")}\n  ],`,
  )
  .join("\n")}
} satisfies Record<string, SohoImage[]>;
export type SohoImageSet = keyof typeof SOHO_IMAGES;
`,
);
console.log(rows.length, "pictures,", files.length, "files,", bad, "missed");
