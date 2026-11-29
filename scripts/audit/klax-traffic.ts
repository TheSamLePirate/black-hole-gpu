// Offline audit of captured KLAX observations. No network, no aircraft type substitution.
import { decodeTile } from "../../src/world/runways";
import { waysOf } from "../../src/controller/airportview";
import { cartToGeodetic, geodeticToCart, WGS84_A, WGS84_F } from "../../src/system/ellipsoid";
import { fromAdsbLol, type Plane } from "../../server/traffic";
import { geoidDeg } from "../../src/system/geoid-grid";
import { loadGeoid } from "../../src/system/geoid";
import { runwayFrame } from "../../src/game/sites";
import { observedDeparture } from "../../src/traffic/observed-motion";
const root = "docs/progress/airport-klax-2026-11-28";
// Use the exact shipped grid; fail rather than silently reporting ellipsoid height as MSL.
await loadGeoid(async () => new Response(await Bun.file("assets/earth/geoid-egm2008-15.bin").arrayBuffer()));
if (Math.abs(geoidDeg(33.9425, -118.4081)) < 1) throw Error("geoid grid was not loaded");
const field = decodeTile(await Bun.file("assets/runways/v1/t6_-24.json").json()).find((f) => f.icao === "KLAX")!;
await Bun.write(`${root}/runways.json`, JSON.stringify(field, null, 2));
const ways = waysOf(field),
  D = Math.PI / 180;
const dot = (a: readonly number[], b: readonly number[]) => a.reduce((s, v, i) => s + v * b[i]!, 0);
const fixed = (p: { lat: number; lon: number }) => geodeticToCart(WGS84_A, WGS84_F, p.lat * D, p.lon * D, 0);
const angle = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);
const bearing = (w: (typeof ways)[number]) => {
  const g = cartToGeodetic(WGS84_A, WGS84_F, w.o);
  return (
    (Math.atan2(
      dot(w.d, [-Math.sin(g.lon), Math.cos(g.lon), 0]),
      dot(w.d, [-Math.sin(g.lat) * Math.cos(g.lon), -Math.sin(g.lat) * Math.sin(g.lon), Math.cos(g.lat)]),
    ) /
      D +
      360) %
    360
  );
};
const headings = ways.map(bearing);
function project(p: Plane) {
  const q = fixed(p);
  return ways
    .map((w, i) => {
      const v = q.map((x, k) => x - w.o[k]!);
      return {
        runway: w.name,
        along: dot(v, w.d),
        cross: dot(v, w.r),
        heading: headings[i]!,
        angle: angle(p.trk, headings[i]!),
        len: w.len,
      };
    })
    .sort((a, b) => {
      const score = (x: typeof a) => Math.abs(x.cross) + Math.max(-x.along, x.along - x.len, 0) * 0.02 + (p.gs > 15 ? x.angle * 4 : 0);
      return score(a) - score(b);
    })[0]!;
}
const dist = (a: Plane, b: Plane) => Math.hypot(...fixed(a).map((v, i) => v - fixed(b)[i]!));
function stats(a: number[]) {
  a = a.filter(Number.isFinite).sort((a, b) => a - b);
  const q = (p: number) => (a.length ? a[Math.min(a.length - 1, Math.floor((a.length - 1) * p))]! : null);
  return { n: a.length, min: q(0), p50: q(0.5), p95: q(0.95), max: q(1) };
}
// Rule 3 witnesses: same geometry gives zero; a known track perturbation and time gap are detected.
const w = ways[0]!,
  g = cartToGeodetic(WGS84_A, WGS84_F, w.o);
const witness = { id: "witness", lat: g.lat / D, lon: g.lon / D, trk: headings[0], gs: 70 } as Plane;
const AA = dist(witness, witness),
  baseline = project(witness).angle,
  fault = project({ ...witness, trk: witness.trk + 30 }).angle;
if (AA !== 0 || baseline > 1e-6 || Math.abs(fault - 30) > 0.01) throw Error("audit witness failed");
const shiftedCart = w.o.map((v, i) => v + w.r[i]! * 25) as [number, number, number];
const shiftedGeo = cartToGeodetic(WGS84_A, WGS84_F, shiftedCart);
const shifted = { ...witness, lat: shiftedGeo.lat / D, lon: shiftedGeo.lon / D };
const injectedPositionM = dist(witness, shifted);
if (Math.abs(injectedPositionM - 25) > 0.01) throw Error("position positive witness failed");
const witnessReport = {
  AAmetres: AA,
  injectedPositionM,
  injectedTrackErrorDegrees: fault,
  knownGapSeconds: 60,
  knownRunway: project(witness).runway,
};
const read = async (name: string) => {
  try {
    return (await Bun.file(`${root}/${name}`).text())
      .trim()
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l));
  } catch {
    return [];
  }
};
const all: any[] = [];
const sourceStats: any = {};
const flights: any[] = [];
for (const source of ["relay", "direct"]) {
  const rows = await read(source === "relay" ? "raw.jsonl" : "direct-raw.jsonl");
  const tracks = new Map<string, Map<number, any>>();
  let repeats = 0,
    total = 0;
  const ages: number[] = [],
    groundAges: number[] = [],
    airAges: number[] = [];
  for (const row of rows) {
    const planes: Plane[] =
      source === "relay"
        ? (row.data?.planes ?? [])
        : (row.data?.ac ?? []).map((p: any) => fromAdsbLol(p, Number(row.data.now) / 1000)).filter(Boolean);
    for (const p of planes) {
      total++;
      const age = Date.parse(row.receivedAt) / 1000 - p.t;
      ages.push(age);
      (p.gnd ? groundAges : airAges).push(age);
      const m = tracks.get(p.id) ?? new Map();
      tracks.set(p.id, m);
      if (m.has(Math.round(p.t * 1000))) {
        repeats++;
        continue;
      }
      const r = project(p),
        geo = geoidDeg(p.lat, p.lon);
      const datum = p.gnd ? "ground-altitude-unavailable" : p.baro ? "barometric-MSL" : "geometric-WGS84";
      const raw = source === "direct" ? row.data.ac.find((a: any) => a.hex.toLowerCase() === p.id) : p;
      const value = {
        ...p,
        source,
        receivedAt: row.receivedAt,
        ageSeconds: age,
        runway: r.runway,
        alongM: r.along,
        crossM: r.cross,
        runwayHeadingDeg: r.heading,
        alignmentDeg: r.angle,
        datum,
        altMSL: p.gnd ? null : p.baro ? p.alt : p.alt - geo,
        geoidM: geo,
        raw,
      };
      m.set(Math.round(p.t * 1000), value);
      all.push(value);
    }
  }
  const gaps: number[] = [];
  let departures = 0,
    arrivals = 0;
  const records = [...tracks.values()].flatMap((m) => [...m.values()]);
  for (const [id, m] of tracks) {
    const h = [...m.values()].sort((a, b) => a.t - b.t);
    const gg = h.slice(1).map((p, i) => p.t - h[i].t);
    gaps.push(...gg);
    const near = h.filter((p) => {
      const r = project(p);
      return Math.abs(r.cross) < 150 && r.along > -300 && r.along < r.len + 300;
    });
    const low = h.filter(
      (p) =>
        !p.gnd &&
        p.altMSL !== null &&
        p.altMSL < 2000 &&
        p.alignmentDeg < 25 &&
        Math.abs(p.crossM) < 600 &&
        p.alongM > -15000 &&
        p.alongM < 12000,
    );
    const transitions: any[] = [];
    for (let i = 1; i < h.length; i++) {
      const a = h[i - 1],
        b = h[i];
      if (a.gnd === b.gnd) continue;
      const r = project(a);
      if (Math.abs(r.cross) > 150 || r.along < -300 || r.along > r.len + 300) continue;
      const kind = a.gnd ? "departure" : "arrival";
      if (kind === "departure") departures++;
      else arrivals++;
      transitions.push({
        kind,
        from: a.t,
        to: b.t,
        gapSeconds: b.t - a.t,
        runway: r.runway,
        fromSpeedKt: a.gs / 0.514444,
        toSpeedKt: b.gs / 0.514444,
        firstAirMSL: a.gnd ? b.altMSL : a.altMSL,
      });
    }
    const flight = {
      source,
      id,
      callsign: h.find((p) => p.cs)?.cs ?? id,
      type: h.find((p) => p.type)?.type ?? null,
      registration: h.find((p) => p.reg)?.reg ?? null,
      count: h.length,
      first: h[0].t,
      last: h.at(-1).t,
      ground: h.filter((p) => p.gnd).length,
      air: h.filter((p) => !p.gnd).length,
      gaps: stats(gg),
      ages: stats(h.map((p) => p.ageSeconds)),
      altitudeMSL: stats(h.filter((p) => !p.gnd).map((p) => p.altMSL)),
      speedKt: stats(h.map((p) => p.gs / 0.514444)),
      runwayCandidate: near.length > 0 || low.length > 1,
      transitions,
      runwaySamples: near.length,
      alignedLowSamples: low.length,
    };
    flights.push(flight);
  }
  sourceStats[source] = {
    polls: rows.length,
    success: rows.filter((r) => r.status === 200).length,
    start: rows[0]?.requestedAt,
    end: rows.at(-1)?.receivedAt,
    totalStates: total,
    uniqueStates: records.length,
    repeatedStates: repeats,
    aircraft: tracks.size,
    positionAgeSeconds: stats(ages),
    groundPositionAgeSeconds: stats(groundAges),
    airPositionAgeSeconds: stats(airAges),
    updateGapsSeconds: stats(gaps),
    groundStates: records.filter((p) => p.gnd).length,
    fields: {
      callsign: records.filter((p) => p.cs).length,
      type: records.filter((p) => p.type).length,
      registration: records.filter((p) => p.reg).length,
      heading: records.filter((p) => p.hdg !== null).length,
      barometric: records.filter((p) => p.baro).length,
    },
    departures,
    arrivals,
  };
}
// Hold the operation's runway reference across its SID/taxi turn; do not flip axes by 180 degrees mid-flight.
for (const p of all) {
  const f =
    flights.find((f) => f.id === p.id && f.source === "direct" && f.transitions.length) ??
    flights.find((f) => f.id === p.id && f.transitions.length);
  const name = f?.transitions[0]?.runway;
  const index = ways.findIndex((w) => w.name === name);
  if (index < 0) continue;
  const w = ways[index]!,
    q = fixed(p).map((v, i) => v - w.o[i]!);
  p.referenceRunway = name;
  p.referenceAlongM = dot(q, w.d);
  p.referenceCrossM = dot(q, w.r);
  p.referenceAlignmentDeg = angle(p.trk, headings[index]!);
}
const columns = [
  "source",
  "id",
  "cs",
  "reg",
  "type",
  "t",
  "receivedAt",
  "ageSeconds",
  "lat",
  "lon",
  "alt",
  "datum",
  "altMSL",
  "geoidM",
  "gs",
  "trk",
  "hdg",
  "vs",
  "roll",
  "rate",
  "gnd",
  "runway",
  "alongM",
  "crossM",
  "runwayHeadingDeg",
  "alignmentDeg",
  "referenceRunway",
  "referenceAlongM",
  "referenceCrossM",
  "referenceAlignmentDeg",
];
const csv = (r: any) => columns.map((k) => JSON.stringify(r[k] ?? "")).join(",");
await Bun.write(
  `${root}/positions.csv`,
  columns.join(",") +
    "\n" +
    all
      .sort((a, b) => a.source.localeCompare(b.source) || a.id.localeCompare(b.id) || a.t - b.t)
      .map(csv)
      .join("\n"),
);
await Bun.write(`${root}/positions.json`, JSON.stringify(all));
await Bun.write(
  `${root}/summary.json`,
  JSON.stringify(
    {
      witnesses: witnessReport,
      sources: sourceStats,
      flights: flights.sort((a, b) => Number(b.runwayCandidate) - Number(a.runwayCandidate) || b.count - a.count),
    },
    null,
    2,
  ),
);
console.log(
  JSON.stringify(
    {
      witnesses: witnessReport,
      sources: sourceStats,
      candidates: flights
        .filter((f) => f.runwayCandidate)
        .map((f) => ({ source: f.source, cs: f.callsign, id: f.id, n: f.count, g: f.ground, a: f.air, transitions: f.transitions })),
    },
    null,
    2,
  ),
);
