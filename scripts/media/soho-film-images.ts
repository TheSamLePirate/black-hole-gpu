// SOHO's own pictures for its documentary film (scripts/media/promo-soho.e2e.test.ts), denser and larger than the visit's (scripts/fetch-soho-images.ts:
// 132 of 768 px): whole sequences at the instruments' 1024 px, kept out of the repository in SOHO_FILM (~/Documents/DEV/soho-data/film/img), one
// folder a sequence, its manifest.json (each picture's own instant, its field on the sky). From the Helioviewer Project's API, courtesy of the
// SOHO/EIT, SOHO/LASCO and SOHO/MDI consortia: SOHO is a project of international cooperation between ESA and NASA.
//
//   bun scripts/media/soho-film-images.ts [sequence…]      (what is there already is kept; ~10 min whole)
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const OUT = process.env.SOHO_FILM ?? `${process.env.HOME}/Documents/DEV/soho-data/film/img`;
const API = "https://api.helioviewer.org/v2";
/** Helioviewer's source, the field kept [arcsec] */
const LAYERS = {
  eit171: [0, 2690],
  eit195: [1, 2690],
  eit284: [2, 2690],
  eit304: [3, 2690],
  c2: [4, 12186],
  c3: [5, 57344],
  mdiMag: [6, 2030],
  mdiInt: [7, 2030],
} as const;
type Layer = keyof typeof LAYERS;
const every = (from: string, to: string, min: number) => {
  const out: number[] = [];
  for (let t = Date.parse(from); t <= Date.parse(to); t += min * 60e3) out.push(t);
  return out;
};
const at = (...d: string[]) => d.map((x) => Date.parse(x));
const SETS: Record<string, [Layer, number[]]> = {
  // a rotation of the Sun in 2001, its largest spots of the cycle crossing it (AR 9393)
  tour304: ["eit304", every("2001-03-14T01:19:00Z", "2001-04-10T13:19:00Z", 360)],
  tourMag: ["mdiMag", every("2001-03-22T00:00:00Z", "2001-04-04T12:00:00Z", 288)],
  // the same face each time: a picture a rotation seen from the Earth (27.2753 days), 1996 – 2026
  cycle: ["eit195", every("1996-02-08T12:00:00Z", "2026-12-28T13:00:00Z", 27.2753 * 1440)],
  eruptionEit: ["eit195", every("2003-10-28T09:00:00Z", "2003-10-28T14:00:00Z", 12)],
  eruptionC2: ["c2", every("2003-10-28T09:30:00Z", "2003-10-28T15:30:00Z", 12)],
  eruptionC3: ["c3", every("2003-10-28T10:00:00Z", "2003-10-29T12:00:00Z", 18)],
  ampoule: ["c2", every("2000-02-26T21:00:00Z", "2000-02-27T05:00:00Z", 12)],
  mcnaught: ["c3", every("2007-01-12T00:00:00Z", "2007-01-16T04:00:00Z", 42)],
  lovejoy: ["c3", every("2011-12-14T18:00:00Z", "2011-12-17T06:00:00Z", 24)],
  isonC3: ["c3", every("2013-11-27T20:00:00Z", "2013-11-30T14:00:00Z", 24)],
  isonC2: ["c2", every("2013-11-28T14:00:00Z", "2013-11-29T04:00:00Z", 12)],
  // one day of 2001, each eye
  jour171: ["eit171", at("2001-03-29T07:00:00Z")],
  jour195: ["eit195", at("2001-03-29T07:00:00Z")],
  jour284: ["eit284", at("2001-03-29T07:00:00Z")],
  jour304: ["eit304", at("2001-03-29T07:00:00Z")],
  jourInt: ["mdiInt", at("2001-03-29T07:00:00Z")],
  jourMag: ["mdiMag", at("2001-03-29T07:00:00Z")],
  jourC2: ["c2", at("2001-03-29T07:00:00Z")],
  jourC3: ["c3", at("2001-03-29T07:00:00Z")],
  // its first, the last before its silence, the first after
  premiere: ["eit195", at("1996-01-15T20:51:00Z")],
  avant: ["eit195", at("1998-06-24T12:00:00Z")],
  apres: ["eit195", every("1998-10-12T00:00:00Z", "1998-10-20T00:00:00Z", 720)],
  // yesterday's
  hier: ["eit195", at("2026-12-28T13:14:00Z")],
  hierC2: ["c2", at("2026-12-28T12:00:00Z")],
  hierC3: ["c3", at("2026-12-28T12:00:00Z")],
};
const only = process.argv.slice(2);
const iso = (ms: number) => `${new Date(ms).toISOString().slice(0, 19)}Z`;
async function get(u: string) {
  for (let i = 0; i < 4; i++) {
    try {
      const r = await fetch(u, { signal: AbortSignal.timeout(45_000) });
      if (r.ok) return r;
    } catch {}
    await Bun.sleep(1000 * (i + 1));
  }
  return null;
}
type Pic = { file: string; t: number };
const found: Record<string, Pic[]> = {};
const jobs = Object.entries(SETS)
  .filter(([s]) => !only.length || only.includes(s))
  .flatMap(([set, [layer, dates]]) => dates.map((d) => ({ set, layer, d })));
let k = 0,
  missed = 0,
  said = Date.now();
async function one() {
  while (k < jobs.length) {
    const { set, layer, d } = jobs[k++]!;
    if (Date.now() - said > 20_000) {
      said = Date.now();
      console.log(`${k}/${jobs.length} · ${set}`);
    }
    const [id, field] = LAYERS[layer];
    const dir = join(OUT, set);
    mkdirSync(join(dir, "meta"), { recursive: true });
    const meta = join(dir, "meta", `${d}.json`);
    let m = existsSync(meta) ? ((await Bun.file(meta).json()) as { date: string }) : null;
    if (!m) {
      const r = await get(`${API}/getClosestImage/?date=${iso(d)}&sourceId=${id}`);
      m = r ? ((await r.json()) as { date: string }) : null;
      if (!m?.date) {
        missed++;
        continue;
      }
      await Bun.write(meta, JSON.stringify(m));
    }
    const t = Date.parse(`${m.date.replace(" ", "T")}Z`);
    const file = `${new Date(t).toISOString().slice(0, 19).replace(/[-:T]/g, "")}.webp`;
    const list = (found[set] ??= []);
    if (list.some((p) => p.t === t)) continue;
    list.push({ file, t });
    if (existsSync(join(dir, file))) continue;
    const r = await get(
      `${API}/takeScreenshot/?imageScale=${field / 1024}&layers=${encodeURIComponent(`[${id},1,100]`)}&date=${iso(t)}&x0=0&y0=0&width=1024&height=1024&display=true&watermark=false`,
    );
    const png = join(dir, `${file}.png`);
    if (r) await Bun.write(png, await r.arrayBuffer());
    const p = r && Bun.spawnSync(["magick", png, "-background", "black", "-alpha", "remove", "-quality", "92", join(dir, file)]);
    if (!p || p.exitCode !== 0) {
      missed++;
      list.splice(
        list.findIndex((x) => x.t === t),
        1,
      );
    }
    await Bun.file(png)
      .delete()
      .catch(() => {});
  }
}
await Promise.all(Array.from({ length: 8 }, one));
for (const [set, list] of Object.entries(found)) {
  const [layer] = SETS[set]!;
  // (an empty picture of the archive — a few kilobytes — left out)
  const pics = list.filter((p) => Bun.file(join(OUT, set, p.file)).size > 6000).sort((a, b) => a.t - b.t);
  await Bun.write(join(OUT, set, "manifest.json"), `${JSON.stringify({ layer, field: LAYERS[layer][1], pics })}\n`);
  console.log(`${set}: ${pics.length} pictures (${list.length - pics.length} empty)`);
}
console.log(`${missed} missed`);
