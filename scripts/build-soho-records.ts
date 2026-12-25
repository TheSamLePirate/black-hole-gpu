// Packs what SOHO measured, day by day, for its visit: bun scripts/build-soho-records.ts → assets/soho/records.bin (gzip)
// Sources (SOHO_DATA):
//   pm/crn/*.html        CELIAS/MTOF proton monitor, hourly solar wind by Carrington rotation (https://space.umd.edu/pm/crn/)
//   costep/day.l3i       COSTEP/EPHIN level 3, daily intensities (http://ulysses.physik.uni-kiel.de/costep/level3/l3i/1440min/)
//   cme/univ_all.txt     the SOHO/LASCO CME catalogue (https://cdaw.gsfc.nasa.gov/CME_list/) — generated and maintained at the CDAW
//                        Data Center by NASA and The Catholic University of America with the Naval Research Laboratory
// Out: "SOHR", u32 version 1, u32 first day (days since 1970), u32 days, u32 storm hours, u32 storm start [h since 1970], u32 CMEs;
//   per day: u16 wind speed [km/s], u16 density [0.1 /cm³] (0: none), u16 protons 25 – 41 MeV [log10 × 1000 + 10 000] (0: none),
//   u16 CMEs seen that day; storm hours (26 October – 6 November 2003): u16 speed, u16 density;
//   per CME: u32 its instant [min since 1970], u16 its speed [km/s] (0: none), u16 its width [°], u16 its angle [°] (400: a halo).

import { gzipSync } from "bun";
import { readdirSync } from "node:fs";
const ROOT = new URL("..", import.meta.url).pathname;
const SRC = process.env.SOHO_DATA ?? `${process.env.HOME}/Documents/DEV/soho-data`;
const MON = "JanFebMarAprMayJunJulAugSepOctNovDec";
const D0 = Math.floor(Date.UTC(1995, 11, 2) / 86400e3);
const D1 = Math.floor(Date.UTC(2026, 11, 25) / 86400e3);
const N = D1 - D0 + 1;
const H0 = Date.UTC(2003, 9, 26) / 3600e3;
const HN = 12 * 24;

const sum = Array.from({ length: N }, () => [0, 0, 0]);
const storm = Array.from({ length: HN }, () => [0, 0, 0]);
let hours = 0;
for (const f of readdirSync(`${SRC}/pm/crn`)) {
  for (const l of (await Bun.file(`${SRC}/pm/crn/${f}`).text()).split("\n")) {
    const m = /^\s*(\d\d)\s+([A-Z][a-z]{2})\s+(\d+)\s+\d+:(\d\d):\d\d:\d\d\s+(-?[\d.]+)\s+(-?[\d.]+)/.exec(l);
    if (!m) continue;
    const y = +m[1]! > 50 ? 1900 + +m[1]! : 2000 + +m[1]!;
    const ms = Date.UTC(y, MON.indexOf(m[2]!) / 3, +m[3]!, +m[4]!);
    const v = +m[5]!;
    const n = +m[6]!;
    if (!(v > 150 && v < 3000 && n >= 0 && n < 500)) continue;
    hours++;
    const d = sum[Math.floor(ms / 86400e3) - D0];
    if (d) (d[0]! += v), (d[1]! += n), d[2]!++;
    const h = storm[ms / 3600e3 - H0];
    if (h) (h[0]! += v), (h[1]! += n), h[2]!++;
  }
}
const protons = new Float64Array(N);
let pdays = 0;
for (const l of (await Bun.file(`${SRC}/costep/day.l3i`).text()).split("\n")) {
  const c = l.trim().split(/\s+/);
  if (!/^\d{4}$/.test(c[0]!)) continue;
  const d = Math.floor(Date.UTC(+c[0]!, +c[1]! - 1, +c[2]!) / 86400e3) - D0;
  // (int_p25: 25 – 41 MeV, /(cm² s sr MeV))
  const p = +c[10]!;
  if (d >= 0 && d < N && p > 0) {
    protons[d] = p;
    pdays++;
  }
}
const cmes: [number, number, number, number][] = [];
const perDay = new Uint16Array(N);
for (const l of (await Bun.file(`${SRC}/cme/univ_all.txt`).text()).split("\n")) {
  const m = /^(\d{4})\/(\d\d)\/(\d\d)\s+(\d\d):(\d\d):\d\d\s+(\S+)\s+(\d+)\s+(\S+)/.exec(l);
  if (!m) continue;
  const ms = Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!);
  const d = Math.floor(ms / 86400e3) - D0;
  if (d >= 0 && d < N) perDay[d]!++;
  cmes.push([Math.round(ms / 60e3), Number(m[8]) || 0, +m[7]!, m[6] === "Halo" ? 400 : Number(m[6]) || 0]);
}
const buf = new DataView(new ArrayBuffer(28 + 8 * N + 4 * HN + 10 * cmes.length));
new Uint8Array(buf.buffer).set(new TextEncoder().encode("SOHR"));
[1, D0, N, HN, H0, cmes.length].forEach((v, i) => buf.setUint32(4 + 4 * i, v, true));
let o = 28;
const u16 = (v: number) => {
  buf.setUint16(o, Math.max(0, Math.min(65535, Math.round(v))), true);
  o += 2;
};
for (let d = 0; d < N; d++) {
  const s = sum[d]!;
  u16(s[2] ? s[0]! / s[2]! : 0);
  u16(s[2] ? (10 * s[1]!) / s[2]! : 0);
  u16(protons[d]! > 0 ? 10000 + 1000 * Math.log10(protons[d]!) : 0);
  u16(perDay[d]!);
}
for (const s of storm) {
  u16(s[2] ? s[0]! / s[2]! : 0);
  u16(s[2] ? (10 * s[1]!) / s[2]! : 0);
}
for (const c of cmes) {
  buf.setUint32(o, c[0], true);
  o += 4;
  u16(c[1]);
  u16(c[2]);
  u16(c[3]);
}
const gz = gzipSync(new Uint8Array(buf.buffer), { level: 9 });
await Bun.write(`${ROOT}assets/soho/records.bin`, gz);
console.log(
  `${N} days, wind ${hours} hours (${sum.filter((s) => s[2]).length} days), protons ${pdays} days, ${cmes.length} CMEs, storm ${storm.filter((s) => s[2]).length} h, ${(gz.length / 1e3).toFixed(0)} kB`,
);
