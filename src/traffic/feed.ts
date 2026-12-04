// The real traffic as a page reads it (docs/PLAN-AVIATION-AAA.md, T1, T2): the aircraft and ships about the
// traffic's focus (traffic/focus.ts: the flown craft, else the view's own eye — the free camera with no craft too),
// asked of the relay (server/traffic.ts: the dev server's own, else the room server's) — the air every 15 s within
// 120 km (the sources' pace; up to 160 km from high up), the sea every 10 s within 60 km (up to 90); the aircraft
// followed (a formation's lead, the radar's lock, the camera's subject) its own quarter of an hour's trace every 15 s —;
// off when the setting says so or the page is offline. Each aircraft kept with its reports of the last quarter of an
// hour: T2 draws it some 30 s behind the real time, between two of them (controller/traffic.ts). Its sources'
// attribution kept to be shown.

import type { Plane, Ship } from "../../server/traffic";
import { geoidDeg } from "../system/geoid-grid";
import { surfaceM } from "./focus";

export type { Plane, Ship };

/** A tracked aircraft: its last report and the one before, its reports in time's order (the last quarter of an
 *  hour), when we heard it [s, the page's clock]. */
export interface TrackedPlane {
  origin?: "synthetic";
  groundPose?: import("./ground-path").GroundPose;
  p: Plane;
  prev: Plane | null;
  hist: Plane[];
  heard: number;
}
/** A tracked ship: its last report, its reports in time's order (the last quarter of an hour), when heard. */
export interface TrackedShip {
  s: Ship;
  hist: Ship[];
  heard: number;
}

/** the relay: the dev server's own (localhost), else the room server's */
export function trafficBase(loc: { hostname: string; protocol: string; host: string } = location): string {
  if (/^(localhost|127\.0\.0\.1)$/.test(loc.hostname)) return `${loc.protocol}//${loc.host}`;
  return "https://stream.samlepirate.org";
}

export const FEED = {
  /** the asks' periods [s] and radii [km] (the focus's when it gives them); the followed one's trace's period [s]; an
   *  aircraft dropped unheard this long [s]; the history kept [s] */
  airEvery: 15,
  seaEvery: 10,
  traceEvery: 15,
  airR: 120,
  seaR: 60,
  keep: 120,
  history: 900,
  /** the focus jumped (traffic/focus.ts): its new place asked at once — no sooner than this after the last ask [s] (the
   *  air: adsb.lol's pace at the relay, 10 s; the sea's) —; what lies beyond this share of its radii dropped */
  jumpAir: 10,
  jumpSea: 5,
  beyond: 1.6,
  /** the reports' upkeep (the unheard, the far) every this [s] — not each frame */
  upkeep: 1,
} as const;

/** A report's missing track and vertical speed derived from the one before (`q`, older or newer): the bearing between them when it moved
 *  30 m or more, else the one before's track; the height's rate over 3 s or more in the air; else the placeholders, said kept. */
export function derive(p: Plane, q: Plane | null) {
  if (!q || q.t === p.t) return;
  const a = q.t < p.t ? q : p,
    b = q.t < p.t ? p : q;
  if (p.noTrk) {
    const dn = (b.lat - a.lat) * 111_320,
      de = (b.lon - a.lon) * 111_320 * Math.cos((a.lat * Math.PI) / 180);
    if (Math.hypot(dn, de) >= 30) p.trk = ((Math.atan2(de, dn) * 180) / Math.PI + 360) % 360;
    else if (!q.noTrk) p.trk = q.trk;
  }
  if (p.noVs && !p.gnd && !q.gnd && Math.abs(b.t - a.t) >= 3 && !p.baro === !q.baro) p.vs = (b.alt - a.alt) / (b.t - a.t);
}

/** How long an aircraft is kept past its last report heard [s]: the feed's own, or the delay it is drawn behind and the 120 s a landing made
 *  up through the gap needs after its last report (the final's ~20 s, the rollout's ~45 s, their margins). */
export function keepFor(delay: number): number {
  return Math.max(FEED.keep, Math.max(0, delay) + 120);
}

/** Where the traffic is asked: a place over the Earth [°], its radii [km] (FEED's when none), its focus's jumps so far. */
export interface FeedAt {
  lat: number;
  lon: number;
  airR?: number;
  seaR?: number;
  jumps?: number;
}

/**
 * A report on the ground though its source does not say so. adsb.lol says "ground" only when the transponder sets its
 * flag; many parked or taxiing aircraft send a numeric barometric altitude instead (N796UA, a 777 parked at SFO: 0.7 kt,
 * alt_baro −200 ft — drawn 23 m under the ground, 24 Nov 2026). Slow — under `gsMax` [m/s], 35 kt, below any
 * aircraft's flying speed but a rotorcraft's, a balloon's, a glider's or a drone's (their categories left as reported)
 * —, level, and at or below the nearby airfield's ground plus a margin: on the ground. The margin [m] wide for a
 * barometric altitude (its pressure altitude: QNH 980…1045 hPa puts it ±270 m off), narrow for a geometric one.
 */
export const GROUNDED = { gsMax: 18, vsMax: 3, marginGeom: 60, marginBaro: 270 } as const;
/** the categories that fly slowly (ADS-B's A7 rotorcraft, B1 glider, B2 lighter than air, B3 parachutist, B4
 *  ultralight, B6 drone, B7 space; OpenSky's 8–12, 14, 15): left as their source says */
const SLOW_FLYERS = /^(A7|B[1-467]|cat(8|9|10|11|12|14|15))$/;

/**
 * Whether a report is on the ground: its source's flag, else (see GROUNDED) slow, level and at the ground of the
 * airfield about it — `fieldH` that ground's height over the WGS84 ellipsoid [m] (null: no airfield known there);
 * `baro`: its altitude was barometric (raised by the geoid since, its margin the wider).
 */
export function groundedReport(p: Pick<Plane, "gnd" | "gs" | "vs" | "alt" | "cat">, fieldH: number | null, baro: boolean): boolean {
  if (p.gnd) return true;
  if (fieldH === null || !Number.isFinite(fieldH)) return false;
  if (!(p.gs < GROUNDED.gsMax) || Math.abs(p.vs) > GROUNDED.vsMax || SLOW_FLYERS.test(p.cat)) return false;
  return p.alt <= fieldH + (baro ? GROUNDED.marginBaro : GROUNDED.marginGeom);
}

export class TrafficFeed {
  readonly planes = new Map<string, TrackedPlane>();
  readonly ships = new Map<number, TrackedShip>();
  /** the sources' credits (the air's, the sea's); the state: off, waiting, live, the last error */
  credit: { air?: string; sea?: string } = {};
  status: "off" | "waiting" | "live" | "error" | "offline" = "off";
  error = "";
  /** one aircraft followed (a formation's lead, the radar's lock): its recent trace asked every 15 s */
  focus: string | null = null;
  /** the air's asking period [s] (FEED.airEvery; the airport view's 10 — main.ts: its movements' reports as often as the relay has them) */
  airEvery: number = FEED.airEvery;
  /** the delay the traffic is drawn behind the real time [s] (settings.trafficDelay — main.ts): an aircraft kept that long past its last
   *  report and the reconstruction's time after it (PLAN-AEROPORT-AAA D1: kept 120 s, the delay's own 120 s — gone on short final) */
  delay = 0;
  /** how far the traffic drawn lags the page's clock [s] — a film filmed frame by frame (`__bh.film`), its clock slower than the wall's:
   *  the unheard aircraft and the histories kept that much longer, those its frames still draw not let go (VIDEOS-PROMO §10); 0 in play */
  lag = 0;
  /** where it was last asked about (null: off) */
  at: FeedAt | null = null;
  /** the asks sent so far (a meter: the relay's pace kept) */
  readonly asks = { air: 0, sea: 0, trace: 0 };
  private focusAt = -1e9;
  private airAt = -1e9;
  private seaAt = -1e9;
  private keptAt = -1e9;
  private jumps: number | undefined = undefined;
  /** the focus jumped: its new place to ask as soon as the pace allows */
  private hurry = { air: false, sea: false };
  /** a new place (the first ask, a jump of the focus): its first air ask asks the relay's kept minutes too */
  private fresh = true;
  /** the aircraft whose recent traces are to be asked (`backfill`), each once; when the last was asked [s] */
  private backlog: string[] = [];
  private backed = new Set<string>();
  private backAt = -1e9;

  /** Their recent traces asked, one at a time (each aircraft once a session — a launch's queue, history short of the moment drawn). */
  backfill(ids: readonly string[]) {
    for (const id of ids) {
      if (this.backed.has(id)) continue;
      this.backed.add(id);
      this.backlog.push(id);
    }
    if (this.backed.size > 2000) this.backed.clear();
  }
  private busy = { air: false, sea: false, plane: false };

  constructor(
    private base: () => string = () => trafficBase(),
    private get: (url: string) => Promise<Response> = (url) => fetch(url),
    private online: () => boolean = () => typeof navigator === "undefined" || navigator.onLine !== false,
    /** the ground of the airfield about a place: its height over the WGS84 ellipsoid [m] (its elevation over the sea
     *  raised by the geoid), null when none is known there (main.ts: world/runways.ts's tiles) */
    private fieldAt: (lat: number, lon: number) => number | null = () => null,
  ) {}

  /** Drops everything (the setting off, far from the Earth). */
  clear() {
    this.planes.clear();
    this.ships.clear();
    this.credit = {};
    this.at = null;
    this.jumps = undefined;
    this.hurry = { air: false, sea: false };
  }

  /**
   * A frame: `now` [s, the page's clock], `at` the traffic's focus over the Earth (traffic/focus.ts — the flown craft,
   * else the view's eye; null: none near the Earth), `on` the setting. The air and the sea asked when due — at once when
   * the focus has jumped, within the sources' pace —; the old reports and those left far behind dropped, once a second.
   */
  tick(now: number, at: FeedAt | null, on: boolean) {
    if (!on || !at) {
      if (this.status !== "off") this.clear();
      this.status = "off";
      return;
    }
    if (!this.online()) {
      this.status = "offline";
      return;
    }
    if (this.status === "off") this.status = "waiting";
    this.at = at;
    // (the focus jumped — a teleport, a voyage, the view gone from the craft —: its new place asked now, what lies far
    // behind let go; the first focus is none)
    if (at.jumps !== undefined && this.jumps !== undefined && at.jumps !== this.jumps) {
      this.dropBeyond(at);
      this.hurry.air = this.hurry.sea = true;
      this.fresh = true;
    }
    this.jumps = at.jumps;
    if (now - this.airAt >= (this.hurry.air ? FEED.jumpAir : this.airEvery) && !this.busy.air) {
      this.airAt = now;
      this.hurry.air = false;
      void this.ask("air", at, now);
    }
    if (this.focus && now - this.focusAt >= FEED.traceEvery && !this.busy.plane) {
      this.focusAt = now;
      void this.askTrace(this.focus, now);
    } else if (this.backlog.length && now - this.backAt >= FEED.traceEvery && !this.busy.plane) {
      // (the traces asked for those whose history does not reach the moment drawn — the airport view's queue at its launch, one at a time
      // at the relay's pace: PLAN-AEROPORT-AAA D7)
      this.backAt = now;
      const id = this.backlog.shift()!;
      if (this.planes.has(id)) void this.askTrace(id, now);
    }
    if (now - this.seaAt >= (this.hurry.sea ? FEED.jumpSea : FEED.seaEvery) && !this.busy.sea) {
      this.seaAt = now;
      this.hurry.sea = false;
      void this.ask("sea", at, now);
    }
    if (now - this.keptAt >= FEED.upkeep) {
      this.keptAt = now;
      const keep = keepFor(this.delay) + this.lag;
      for (const [k, v] of this.planes) if (now - v.heard > keep) this.planes.delete(k);
      for (const [k, v] of this.ships) if (now - v.heard > FEED.keep * 3) this.ships.delete(k);
      this.dropBeyond(at);
    }
  }

  /** What lies beyond FEED.beyond of the radii from the focus let go (the aircraft followed kept: its trace is asked). */
  private dropBeyond(at: FeedAt) {
    const ra = FEED.beyond * (at.airR ?? FEED.airR) * 1e3,
      rs = FEED.beyond * (at.seaR ?? FEED.seaR) * 1e3;
    for (const [k, v] of this.planes) if (k !== this.focus && surfaceM(at, v.p) > ra) this.planes.delete(k);
    for (const [k, v] of this.ships) if (Number.isFinite(v.s.lat) && surfaceM(at, v.s) > rs) this.ships.delete(k);
  }

  /** The credits to show: those of the sources that gave something now. */
  get attribution(): string[] {
    return [this.planes.size ? this.credit.air : undefined, this.ships.size ? this.credit.sea : undefined].filter((x): x is string => !!x);
  }

  /** A report taken: kept if newer than the one we have, the one before kept for the turn and the climb; what a
   *  poorer source leaves out (OpenSky: the registration, the type) kept from before. */
  private merge(p: Plane, now: number) {
    // (a barometric altitude — over the sea —: over the ellipsoid, as the geometric ones and our places, by the geoid)
    const baro = !!p.baro;
    if (p.baro) {
      p.alt += geoidDeg(p.lat, p.lon);
      p.baro = false;
    }
    // (on the ground though its source did not flag it — parked, taxiing —: on the airfield's ground; GROUNDED)
    if (!p.gnd && p.gs < GROUNDED.gsMax) {
      const h = this.fieldAt(p.lat, p.lon);
      if (groundedReport(p, h, baro)) {
        p.gnd = true;
        p.alt = h!;
        p.vs = 0;
      }
    }
    const T = this.planes.get(p.id);
    // (a track or a climb not reported: from the report before — its bearing to this one when it moved, else its own track; the height's
    // change over the time — never the relay's placeholders, north and level; PLAN-AEROPORT-AAA D3)
    derive(p, T?.p ?? null);
    if (T) {
      p.reg ||= T.p.reg;
      p.type ||= T.p.type;
      p.cat ||= T.p.cat;
      p.cs ||= T.p.cs;
    }
    // (into its history, in time's order — a trace's older points too —, one point a quarter second at most)
    const hist = T?.hist ?? [];
    if (!hist.some((q) => Math.abs(q.t - p.t) < 0.25)) {
      let i = hist.length;
      while (i > 0 && hist[i - 1]!.t > p.t) i--;
      hist.splice(i, 0, p);
      const last = hist.at(-1)!.t;
      while (hist.length > 2 && last - hist[0]!.t > FEED.history + this.lag) hist.shift();
    }
    const newest = hist.at(-1) ?? p;
    // (nothing newer — a tile served again stale, its planes' times unchanged —: not heard; before 2 Dec 2026 a stale tile kept its
    // aircraft for good, frozen in the air past the 30 s it is carried on — PLAN-AEROPORT-AAA D2. A trace's older points: their history
    // grown, the aircraft's freshness its newest report's)
    if (T && newest.t <= T.p.t) return;
    this.planes.set(p.id, { p: newest, prev: hist.length > 1 ? hist.at(-2)! : (T?.p ?? null), hist, heard: now });
  }

  /** A ship's report taken: into its history (in time's order, a report a second at most), its name, type and size
   *  kept from before when a report leaves them out. */
  private mergeShip(s: Ship, now: number) {
    const T = this.ships.get(s.mmsi);
    if (T) {
      s.name ||= T.s.name;
      s.type ||= T.s.type;
      s.len ||= T.s.len;
      s.beam ||= T.s.beam;
      s.dest ||= T.s.dest;
    }
    const hist = T?.hist ?? [];
    if (Number.isFinite(s.lat) && !hist.some((q) => Math.abs(q.t - s.t) < 1)) {
      let i = hist.length;
      while (i > 0 && hist[i - 1]!.t > s.t) i--;
      hist.splice(i, 0, s);
      const last = hist.at(-1)!.t;
      while (hist.length > 2 && last - hist[0]!.t > FEED.history) hist.shift();
    }
    const newest = hist.at(-1) ?? s;
    this.ships.set(s.mmsi, { s: { ...newest, name: s.name, type: s.type, len: s.len, beam: s.beam, dest: s.dest }, hist, heard: now });
  }

  private async askTrace(id: string, now: number) {
    this.busy.plane = true;
    this.asks.trace++;
    try {
      const res = await this.get(`${this.base()}/traffic/trace?id=${encodeURIComponent(id)}`);
      if (res.ok) {
        const j = (await res.json()) as { trace?: Plane[] };
        const T = this.planes.get(id);
        for (const q of j.trace ?? []) {
          // (a trace's points named as the aircraft is known)
          if (T) {
            q.cs ||= T.p.cs;
            q.reg ||= T.p.reg;
            q.type ||= T.p.type;
          }
          this.merge(q, now);
        }
      }
    } catch {
      /* the next one's */
    } finally {
      this.busy.plane = false;
    }
  }

  private async ask(what: "air" | "sea", at: FeedAt, now: number) {
    this.busy[what] = true;
    this.asks[what]++;
    try {
      const r = what === "air" ? (at.airR ?? FEED.airR) : (at.seaR ?? FEED.seaR);
      // (the air's first ask about a place — none known yet —: the minutes before, the relay's kept reports — PLAN-AEROPORT-AAA D7)
      const since = what === "air" && this.fresh ? `&since=${Math.floor(Date.now() / 1000 - FEED.history)}` : "";
      if (what === "air") this.fresh = false;
      const res = await this.get(`${this.base()}/traffic/${what}?lat=${at.lat.toFixed(4)}&lon=${at.lon.toFixed(4)}&r=${r}${since}`);
      if (!res.ok) throw new Error(`${what} ${res.status}`);
      const j = (await res.json()) as { planes?: Plane[]; history?: Plane[]; ships?: Ship[]; attribution?: string };
      if (what !== "air") for (const s of j.ships ?? []) this.mergeShip(s, now);
      if (what === "air") {
        // (the kept reports first, oldest first — each aircraft's history before its report now)
        for (const p of [...(j.history ?? [])].sort((a, b) => a.t - b.t)) this.merge(p, now);
        for (const p of j.planes ?? []) this.merge(p, now);
      }
      if (j.attribution) this.credit[what] = j.attribution;
      this.status = "live";
      this.error = "";
    } catch (e) {
      this.status = "error";
      this.error = String(e);
    } finally {
      this.busy[what] = false;
    }
  }
}
