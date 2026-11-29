import { geodeticToCart, cartToGeodetic, WGS84_A, WGS84_F } from "../../src/system/ellipsoid";
import { waysOf } from "../../src/controller/airportview";
import { fromOpenSkyTrack } from "../../server/traffic";
import { airframeOf } from "../../src/game/airtypes";
import { runwayFrame } from "../../src/game/sites";
import { observedDeparture } from "../../src/traffic/observed-motion";
import { loadGeoid, geoidDeg } from "../../src/system/geoid";
const root = "docs/progress/airport-klax-2026-11-28",
  D = Math.PI / 180;
await loadGeoid(async () => new Response(await Bun.file("assets/earth/geoid-egm2008-15.bin").arrayBuffer()));
const sum = await Bun.file(root + "/summary.json").json(),
  points = await Bun.file(root + "/positions.json").json(),
  field = await Bun.file(root + "/runways.json").json(),
  input = await Bun.file(root + "/replay-input.json").json();
const rows = await Bun.file(root + "/replay.json").json();
const ways = waysOf(field);
const projection = (p: any) => {
  const w = ways.find((w) => w.name === "KLAX 25R")!,
    q = fixed(p).map((v, i) => v - w.o[i]!);
  return { alongM: q.reduce((s, v, i) => s + v * w.d[i]!, 0), crossM: q.reduce((s, v, i) => s + v * w.r[i]!, 0) };
};
const fixed = (p: any) => geodeticToCart(WGS84_A, WGS84_F, p.lat * D, p.lon * D, 0);
const distance = (p: any) => Math.hypot(...fixed(p).map((v, i) => v - fixed(field)[i]!));
const quant = (a: number[]) => {
  a = a.filter(Number.isFinite).sort((a, b) => a - b);
  return {
    n: a.length,
    p50: a[Math.floor((a.length - 1) * 0.5)] ?? null,
    p95: a[Math.floor((a.length - 1) * 0.95)] ?? null,
    max: a.at(-1) ?? null,
  };
};
const read = async (f: string) =>
  (await Bun.file(root + "/" + f).text())
    .trim()
    .split("\n")
    .map((l) => JSON.parse(l));
const R = await read("raw.jsonl"),
  A = await read("direct-raw.jsonl");
const paired = A.map((a) => ({
  a,
  r: R.reduce((x, y) =>
    Math.abs(Date.parse(y.receivedAt) - Date.parse(a.receivedAt)) < Math.abs(Date.parse(x.receivedAt) - Date.parse(a.receivedAt)) ? y : x,
  ),
})).filter((p) => Math.abs(Date.parse(p.r.receivedAt) - Date.parse(p.a.receivedAt)) <= 8000);
const common: any = {
  pairedPolls: paired.length,
  maxPairTimeDifferenceSeconds: Math.max(...paired.map((p) => Math.abs(Date.parse(p.r.receivedAt) - Date.parse(p.a.receivedAt)) / 1000)),
};
for (const source of ["relay", "direct"]) {
  const lists = paired.map((pair) =>
    source === "relay"
      ? pair.r.data.planes
      : pair.a.data.ac.filter((p: any) => Number.isFinite(p.lat) && Number.isFinite(p.lon) && distance(p) <= 45000),
  );
  common[source] = {
    aircraftPerPoll: quant(lists.map((p) => p.length)),
    groundPerPoll: quant(lists.map((p) => p.filter((p: any) => (source === "relay" ? p.gnd : p.alt_baro === "ground")).length)),
  };
}
const coverage: any = {};
for (const src of ["relay", "direct"]) {
  const p = points.filter((p: any) => p.source === src),
    keys = [...new Set(p.flatMap((p: any) => Object.keys(p.raw)))].sort() as string[];
  coverage[src] = {
    records: p.length,
    fields: Object.fromEntries(
      keys.map((k) => [k, p.filter((p: any) => p.raw[k] !== null && p.raw[k] !== undefined && p.raw[k] !== "").length]),
    ),
  };
}
const replays = rows.map((c: any) => {
  const raw = input.cases.find((x: any) => x.label === c.label);
  const values = c.rows.map((p: any) => {
    const g = cartToGeodetic(WGS84_A, WGS84_F, p.p);
    return {
      ...p,
      lat: g.lat / D,
      lon: g.lon / D,
      speed3DKt: Math.hypot(...p.v) / 0.514444,
      speedKt:
        Math.sqrt(
          Math.max(
            0,
            Math.hypot(...p.v) ** 2 -
              (p.v[0] * Math.cos(g.lat) * Math.cos(g.lon) + p.v[1] * Math.cos(g.lat) * Math.sin(g.lon) + p.v[2] * Math.sin(g.lat)) ** 2,
          ),
        ) / 0.514444,
      ...projection({ lat: g.lat / D, lon: g.lon / D }),
    };
  });
  const checkpoints = raw.h
    .filter((p: any) => p.t >= raw.start && p.t <= raw.end)
    .map((p: any) => {
      const q = values.reduce((x: any, y: any) => (Math.abs(x.t - p.t) < Math.abs(y.t - p.t) ? x : y));
      return {
        sourceTime: p.t,
        renderTime: q.t,
        deltaTimeSeconds: q.t - p.t,
        positionDifferenceM: Math.hypot(...fixed(p).map((v, i) => v - fixed(q)[i]!)),
        altitudeDifferenceM: p.gnd ? null : q.msl - (p.alt - geoidDeg(p.lat, p.lon)),
        sourceGround: p.gnd,
        renderGround: q.gnd,
        sourceSpeedKt: p.gs / 0.514444,
        renderSpeedKt: q.speedKt,
        render3DSpeedKt: q.speed3DKt,
        renderCross25RM: q.crossM,
        renderAlong25RM: q.alongM,
        provenance: q.provenance,
      };
    });
  return {
    label: c.label,
    frames: values.length,
    first: values[0],
    last: values.at(-1),
    firstAirTime: values.find((p: any) => !p.gnd)?.t ?? null,
    groundFrames: values.filter((p: any) => p.gnd).length,
    phases: [...new Set(values.map((p: any) => p.phase))],
    provenances: [...new Set(values.map((p: any) => p.provenance))],
    checkpoints,
    network: c.network,
  };
});
const { a, b } = input.departure,
  T = b.t - a.t;
const rawA = points.find((p: any) => p.source === "direct" && p.id === a.id && Math.abs(p.t - a.t) < 0.01),
  rawB = points.find((p: any) => p.source === "direct" && p.id === b.id && Math.abs(p.t - b.t) < 0.01);
const frames = field.runways.map((r: any) =>
  runwayFrame(
    { body: "earth", name: "KLAX " + r.le, lat: r.lat1, lon: r.lon1, rwy: r.hdg, elev: (r.elev1 + r.elev2) / 2, runway: true },
    r.len,
    r.wid / 2,
  ),
);
const nearest = frames.find((f: any) => f.site.name.includes("7L"));
const rest = (lat: number, lon: number) => nearest.elev + geoidDeg(lat, lon) + 3.9;
const accepted = !!observedDeparture([a, b], a.t + 1, frames, rest);
const length = rawB.alongM - rawA.alongM;
const depGate = {
  gapSeconds: T,
  distanceAlongM: length,
  speed0Mps: a.gs,
  speed1Mps: b.gs,
  accelerationStart: (6 * length) / (T * T) - (4 * a.gs + 2 * b.gs) / T,
  accelerationEnd: (-6 * length) / (T * T) + (2 * a.gs + 4 * b.gs) / T,
  limitMps2: 4,
  accepted,
  heightOverRest: b.alt - rest(b.lat, b.lon),
  groundRestAssumption: "published runway-end average MSL + shipped geoid + 3.9m representative wheel rest; not renderer ground truth",
};
const N = geoidDeg(field.lat, field.lon);
const traceWitness = fromOpenSkyTrack("a87319", {
  callsign: "AUDIT",
  path: [
    [100, field.lat, field.lon, 1000, 263, false],
    [110, field.lat, field.lon - 0.01, 1010, 263, false],
  ],
})[0]!;
const defects = {
  geoidAtKLAX: N,
  traceDatum: {
    inputAltitudeMSL: 1000,
    outputAltitude: traceWitness.alt,
    outputBaro: traceWitness.baro ?? null,
    expectedEllipsoid: 1000 + N,
    currentEllipsoid: traceWitness.alt,
    datumDifferenceM: traceWitness.alt - (1000 + N),
  },
  surfaceVehicle: {
    id: "a53b77",
    callsign: "B07",
    category: "C2",
    records: points.filter((p: any) => p.source === "direct" && p.id === "a53b77").length,
    model: airframeOf("", "C2").mesh,
  },
  lowQualityLastDeparture: points.filter((p: any) => p.source === "direct" && p.id === "a657f4").at(-1)?.raw,
};
await Bun.write(root + "/details.json", JSON.stringify({ common, coverage, replays, depGate, defects }, null, 2));
const columns = [
  "case",
  "t",
  "lat",
  "lon",
  "msl",
  "over",
  "speed3DKt",
  "groundSpeedKt",
  "verticalSpeedMps",
  "phase",
  "gnd",
  "gear",
  "pitchDeg",
  "bankDeg",
  "provenance",
];
let csv = columns.join(",") + "\n";
for (const c of rows)
  for (const p of c.rows) {
    const g = cartToGeodetic(WGS84_A, WGS84_F, p.p);
    const vu = p.v[0] * Math.cos(g.lat) * Math.cos(g.lon) + p.v[1] * Math.cos(g.lat) * Math.sin(g.lon) + p.v[2] * Math.sin(g.lat);
    csv +=
      [
        c.label,
        p.t,
        g.lat / D,
        g.lon / D,
        p.msl,
        p.over,
        Math.hypot(...p.v) / 0.514444,
        Math.sqrt(Math.max(0, Math.hypot(...p.v) ** 2 - vu * vu)) / 0.514444,
        vu,
        p.phase,
        p.gnd,
        p.gear,
        p.pitch / D,
        p.bank / D,
        p.provenance,
      ]
        .map((v) => JSON.stringify(v))
        .join(",") + "\n";
  }
await Bun.write(root + "/rendered-positions.csv", csv);
console.log(
  JSON.stringify(
    {
      common,
      depGate,
      defects,
      replays: replays.map((r: any) => ({
        label: r.label,
        firstAirTime: r.firstAirTime,
        ground: r.groundFrames,
        phases: r.phases,
        checkpoints: r.checkpoints,
      })),
    },
    null,
    2,
  ),
);
