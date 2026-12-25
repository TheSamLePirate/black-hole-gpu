// What SOHO measured, day by day (assets/soho/records.bin, scripts/build-soho-records.ts): the solar wind (CELIAS), the protons
// (COSTEP), the eruptions (the LASCO catalogue). Read by the visit's panel, __bh.soho and TARS.
import url from "../../assets/soho/records.bin" with { type: "file" };

export interface SohoDay {
  /** UTC ms of its start */
  ms: number;
  /** the wind's speed [km/s] and density [/cm³], null: not measured */
  speed: number | null;
  density: number | null;
  /** protons of 25 – 41 MeV [/(cm² s sr MeV)], null: not measured */
  protons: number | null;
  /** coronal mass ejections catalogued that day */
  cmes: number;
}
export interface SohoCme {
  ms: number;
  /** its speed [km/s] (null: not measured), its width [°], its angle from the north [°], null: all around — a halo */
  speed: number | null;
  width: number;
  angle: number | null;
}
const HEAD = 28;

export class SohoRecords {
  private d: DataView;
  readonly day0: number;
  readonly days: number;
  private hours: number;
  private hour0: number;
  readonly cmes: number;
  private cum: Uint32Array;

  constructor(buf: ArrayBuffer) {
    const d = (this.d = new DataView(buf));
    if (new TextDecoder().decode(new Uint8Array(buf, 0, 4)) !== "SOHR" || d.getUint32(4, true) !== 1) throw new Error("not SOHO's records");
    this.day0 = d.getUint32(8, true);
    this.days = d.getUint32(12, true);
    this.hours = d.getUint32(16, true);
    this.hour0 = d.getUint32(20, true);
    this.cmes = d.getUint32(24, true);
    this.cum = new Uint32Array(this.days + 1);
    for (let i = 0; i < this.days; i++) this.cum[i + 1] = this.cum[i]! + d.getUint16(HEAD + 8 * i + 6, true);
  }
  /** A day of the mission (null: out of it). */
  day(ms: number): SohoDay | null {
    const i = Math.floor(ms / 86400e3) - this.day0;
    if (!(i >= 0 && i < this.days)) return null;
    const o = HEAD + 8 * i;
    const v = this.d.getUint16(o, true);
    const n = this.d.getUint16(o + 2, true);
    const p = this.d.getUint16(o + 4, true);
    return {
      ms: (i + this.day0) * 86400e3,
      speed: v || null,
      density: v ? n / 10 : null,
      protons: p ? 10 ** ((p - 10000) / 1000) : null,
      cmes: this.d.getUint16(o + 6, true),
    };
  }
  /** The wind at an hour: hourly in the storm of autumn 2003, else its day's */
  wind(ms: number): { speed: number; density: number } | null {
    const h = Math.floor(ms / 3600e3) - this.hour0;
    if (h >= 0 && h < this.hours) {
      const o = HEAD + 8 * this.days + 4 * h;
      const v = this.d.getUint16(o, true);
      if (v) return { speed: v, density: this.d.getUint16(o + 2, true) / 10 };
    }
    const d = this.day(ms);
    return d?.speed ? { speed: d.speed, density: d.density! } : null;
  }
  /** Eruptions catalogued up to a date */
  cmesUntil(ms: number): number {
    const i = Math.floor(ms / 86400e3) - this.day0;
    return this.cum[Math.min(this.days, Math.max(0, i))]!;
  }
  private cme(i: number): SohoCme {
    const o = HEAD + 8 * this.days + 4 * this.hours + 10 * i;
    const v = this.d.getUint16(o + 4, true);
    const a = this.d.getUint16(o + 8, true);
    return { ms: this.d.getUint32(o, true) * 60e3, speed: v || null, width: this.d.getUint16(o + 6, true), angle: a === 400 ? null : a };
  }
  /** The eruptions seen within `hours` before a date, the latest first (their catalogue in the order of time) */
  recent(ms: number, hours = 24, most = 6): SohoCme[] {
    let a = 0;
    let b = this.cmes;
    while (b - a > 0) {
      const m = (a + b) >> 1;
      if (this.cme(m).ms <= ms) a = m + 1;
      else b = m;
    }
    const out: SohoCme[] = [];
    for (let i = a - 1; i >= 0 && out.length < most; i--) {
      const c = this.cme(i);
      if (c.ms < ms - hours * 3600e3) break;
      out.push(c);
    }
    return out;
  }
}

let kept: Promise<SohoRecords> | null = null;
/** The records, fetched once. */
export function sohoRecords(get: (u: string) => Promise<Response> = fetch): Promise<SohoRecords> {
  kept ??= get(url)
    .then((r) => new Response(r.body!.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer())
    .then((b) => new SohoRecords(b))
    .catch((e) => {
      kept = null;
      throw e;
    });
  return kept;
}
