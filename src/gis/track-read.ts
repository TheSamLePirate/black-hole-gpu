// Timed tracks from other tools (docs/PLAN-DRONE-AAA.md D0): a GPX track whose points carry their `time`, a KML `gx:Track` (its
// `when`, `gx:coord`, `gx:angles`) — each made a track (gis/track.ts) the GIS can draw at its height and play, its quality said:
// heights over the sea (GPX `ele`, KML absolute: the geoid N added — EGM2008 for KML's EGM96, as the GIS's marks), or over the ground
// (KML relative: the ground added when it is known), or none (on the ground); attitudes recorded (gx:angles) or made along the way.
// A file without any timed track gives none (its lines stay the GIS's ordinary lines). Pure, under `bun test`.

import { makeTrack, type Track, TrackError } from "./track";
import { attr, child, descendants, kids, parseXml, text, type XmlNode } from "./xml";

/** the geoid's height over the ellipsoid at a place [m] (geoid.ts geoidN, once its map is in) */
export type GeoidN = (latDeg: number, lonDeg: number) => number;

export interface TrackRead {
  tracks: Track[];
  /** what was left out and why */
  notes: string[];
}

const timeOf = (s: string): number => {
  const v = Date.parse(s.trim());
  return Number.isFinite(v) ? v : Number.NaN;
};

/**
 * The timed tracks of a GPX document: each `trk` whose points have their time one track (its segments one after the other: the
 * pause between them a gap). Heights: `ele` over the sea, the geoid added; without `ele` on every point, the track lies on the ground.
 */
export function tracksFromGpx(src: string, geoidN: GeoidN): TrackRead {
  const root = parseXml(src);
  const gpx = root.local === "gpx" ? root : root.children.find((c) => c.local === "gpx");
  if (!gpx) return { tracks: [], notes: ["not a GPX document"] };
  const tracks: Track[] = [];
  const notes: string[] = [];
  kids(gpx, "trk").forEach((trk, k) => {
    const name = text(child(trk, "name")) || `track ${k + 1}`;
    const segs = kids(trk, "trkseg").map((s) => kids(s, "trkpt"));
    const pts = segs.flat();
    // (where a segment ends, the track breaks: a pause, a lost signal — never bridged; within one, a sparse step is no gap)
    const ends = new Set<XmlNode>(segs.filter((s) => s.length).map((s) => s[s.length - 1]!));
    const breaks: number[] = [];
    const t: number[] = [],
      lat: number[] = [],
      lon: number[] = [],
      ele: number[] = [];
    let untimed = 0,
      noEle = 0;
    for (const p of pts) {
      if (ends.has(p) && t.length) breaks.push(t.length - 1 + (Number.isFinite(timeOf(text(child(p, "time")))) ? 1 : 0));
      const la = Number(attr(p, "lat")),
        lo = Number(attr(p, "lon"));
      const tm = timeOf(text(child(p, "time")));
      if (!Number.isFinite(la) || !Number.isFinite(lo)) continue;
      if (!Number.isFinite(tm)) {
        untimed++;
        continue;
      }
      const e = text(child(p, "ele"));
      if (!e || !Number.isFinite(Number(e))) noEle++;
      t.push(tm);
      lat.push(la);
      lon.push(lo);
      ele.push(Number(e));
    }
    if (t.length < 2) {
      if (pts.length) notes.push(`${name}: ${untimed ? "its points have no time" : "fewer than two points"} — drawn as a line, not played`);
      return;
    }
    if (untimed) notes.push(`${name}: ${untimed} points without a time left out`);
    const onGround = noEle > 0;
    if (onGround) notes.push(`${name}: points without a height — the track lies on the ground`);
    const t0 = t[0]!;
    try {
      tracks.push(
        makeTrack({
          id: `gpx-${k}`,
          name,
          start: t0,
          source: "gpx",
          heights: onGround ? "ground" : "sea",
          gapS: Number.POSITIVE_INFINITY,
          breaks,
          t: t.map((x) => (x - t0) / 1000),
          lat,
          lon,
          h: onGround ? lat.map(() => 0) : ele.map((e, i) => e + geoidN(lat[i]!, lon[i]!)),
        }),
      );
    } catch (e) {
      if (!(e instanceof TrackError)) throw e;
      notes.push(`${name}: ${e.message}`);
    }
  });
  return { tracks, notes };
}

/**
 * The `gx:Track`s of a KML document (in a Placemark, or a `gx:MultiTrack`'s): its `when` and `gx:coord` (longitude, latitude, height),
 * its `gx:angles` (heading, tilt, roll — read as yaw, pitch up, roll right: the workshop writes them so; another tool's, approached).
 * Heights by its altitude mode: absolute over the sea (the geoid added), relative over the ground, else on the ground.
 */
export function tracksFromKml(src: string, geoidN: GeoidN): TrackRead {
  const root = parseXml(src);
  const tracks: Track[] = [];
  const notes: string[] = [];
  // (every gx:Track in the document's order — the numbers the KML reader gives them, gis/kml.ts `track`: the id `kml-<k>` joins
  // them —, each with its Placemark's name and, inside a gx:MultiTrack, the mode it gives its tracks)
  const named = new Map<XmlNode, { name: string; outer: string }>();
  for (const pm of descendants(root, "Placemark")) {
    const name = text(child(pm, "name"));
    for (const m of descendants(pm, "MultiTrack"))
      for (const x of kids(m, "Track")) named.set(x, { name, outer: text(child(m, "altitudeMode")) });
    for (const x of descendants(pm, "Track")) if (!named.has(x)) named.set(x, { name, outer: "" });
  }
  const all = descendants(root, "Track").map((x) => ({ x, ...(named.get(x) ?? { name: "", outer: "" }) }));
  all.forEach(({ x, name: pmName, outer }, k) => {
    const name = pmName || `track ${k + 1}`;
    const mode = text(child(x, "altitudeMode")) || outer;
    const whens = kids(x, "when").map((w) => timeOf(text(w)));
    const coords = kids(x, "coord").map((c) => text(c).split(/\s+/).map(Number));
    const angles = kids(x, "angles").map((c) => text(c).split(/\s+/).map(Number));
    if (whens.length !== coords.length) {
      notes.push(`${name}: ${whens.length} times for ${coords.length} places — not read`);
      return;
    }
    const ok = whens.map((w, i) => Number.isFinite(w) && coords[i]!.length >= 2 && coords[i]!.slice(0, 2).every(Number.isFinite));
    const idx = ok.flatMap((g, i) => (g ? [i] : []));
    if (idx.length < 2) {
      notes.push(`${name}: fewer than two timed places — not played`);
      return;
    }
    if (idx.length < whens.length) notes.push(`${name}: ${whens.length - idx.length} samples without a time or a place left out`);
    const hasAngles =
      angles.length === whens.length && idx.every((i) => angles[i]!.length >= 3 && angles[i]!.slice(0, 3).every(Number.isFinite));
    // (absolute: over the sea; relative: over the ground, its heights kept; else on the ground — heights 0 over it)
    const heights = mode === "absolute" ? "sea" : "ground";
    const onGround = mode !== "absolute" && mode !== "relativeToGround";
    const t0 = whens[idx[0]!]!;
    const lat = idx.map((i) => coords[i]![1]!),
      lon = idx.map((i) => coords[i]![0]!);
    const alt = idx.map((i) => (onGround ? 0 : (coords[i]![2] ?? 0)));
    try {
      tracks.push(
        makeTrack({
          id: `kml-${k}`,
          name,
          start: t0,
          source: "kml",
          heights,
          // (a KML's samples are often simplified — irregular by nature —: its gaps are its gx:MultiTrack's pieces, never a long step)
          gapS: Number.POSITIVE_INFINITY,
          t: idx.map((i) => (whens[i]! - t0) / 1000),
          lat,
          lon,
          h: heights === "sea" ? alt.map((a, j) => a + geoidN(lat[j]!, lon[j]!)) : alt,
          ...(hasAngles
            ? {
                yaw: idx.map((i) => angles[i]![0]!),
                pitch: idx.map((i) => angles[i]![1]!),
                roll: idx.map((i) => angles[i]![2]!),
              }
            : {}),
        }),
      );
    } catch (e) {
      if (!(e instanceof TrackError)) throw e;
      notes.push(`${name}: ${e.message}`);
    }
  });
  return { tracks, notes };
}
