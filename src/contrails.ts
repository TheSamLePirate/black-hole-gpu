// Condensation trails: what the engines and the wingtips leave in the air.
//
// An engine's exhaust carries water vapour; mixed with the cold air behind the craft it saturates and
// freezes into a trail when the air is cold enough — the Schmidt–Appleman criterion: the mixing line
// of the exhaust and the air touches the saturation curve below a threshold temperature that rises with
// the pressure (Earth: above ~7–8 km in the standard atmosphere, at the ground in a polar winter; Titan,
// everywhere; Venus's hot deep air, never). A rocket's exhaust is wetter than a jet's (more water per
// kilogram burnt): its threshold is warmer. The trail widens (the wake's vortices, then the air's
// turbulence) and thins as it does, then sublimates — here within a few minutes.
//
// A wing pulling hard in moist warm air drops the pressure in its tip vortices below saturation: short
// white spirals from the wingtips, gone in a few seconds. Harder still, the air over its upper surface
// condenses in a sheet that lives a fraction of a second (a fighter's high-g vapour, kind 2).
//
// The trails are kept in the body's frame (SI, centred on it), fixed to the air: carried round with the
// ground on our side's turning worlds, at rest in the frames of Gargantua's. Each frame they are handed to
// the renderer in the ship's frame, relative to its origin (ship.ts draws them).

export type V3 = [number, number, number];

/** A source this step: where it is (body frame [m]), what kind (0: an engine, 1: a wingtip, 2: a wing's
 *  vapour sheet, 3: a fighter's wingtip — a thread, 4: a missile's smoke), how
 *  strongly it makes a trail (0 … 1). The key names it from step to step (one trail per key). A column — `to`, its
 *  other end: an engine's inlet vortex standing from the ground — drawn whole each step, not left behind. */
export interface ContrailSource {
  key: string;
  p: V3;
  kind: TrailKind;
  str: number;
  to?: V3;
  /** a column's bend: the curve's control point (none: straight) */
  mid?: V3;
  /** a sheet's span (a unit vector, the body's frame): the ribbon laid along it — a wing's vapour over its upper skin — rather than
   *  turned to the eye */
  side?: V3;
}

interface Pt {
  p: V3;
  /** born [s of the scene] */
  t: number;
  str: number;
  /** the distance along the trail from its start [m] (where its puffs are: they stay put) */
  s: number;
  /** its source's span, a sheet's (ContrailSource.side) */
  side?: V3;
  /** a puff's radius [m] (kind 11: each point a puff of its own, not a ribbon's end) */
  r?: number;
}
/** A smoke of puffs (kind 11): so many rise along its curve at once, each for so long [s], from so wide to so wide [m]. */
export const PUFFS = { n: 64, for: 15, r0: 0.45, r1: 4.6 };
/** a hash 0…1 of an emission's rank and a column */
const hash = (j: number, c: number) => {
  const x = Math.sin(((j % 4096) + 1) * 12.9898 + c * 78.233) * 43758.5453;
  return x - Math.floor(x);
};
/** Its puffs at `now` along the curve p → mid → to: born one after the other at its foot, carried, swelling, wandering, thinning. */
function puffs(s: ContrailSource, M: V3, now: number): Pt[] {
  const { n: N, for: T, r0, r1 } = PUFFS;
  const beat = (now / T) * N;
  const first = Math.floor(beat);
  const out: Pt[] = [];
  // (the oldest first: the young, dense ones over them)
  for (let k = N - 1; k >= 0; k--) {
    const j = first - k;
    const f = (beat - j) / N;
    const id = ((j % 1000) + 1000) % 1000;
    const r = (r0 + (r1 - r0) * f ** 0.8) * (0.75 + 0.5 * hash(id, 1));
    const u = Math.min(f ** 0.85, 1);
    const p = [0, 1, 2].map(
      (c) => (1 - u) * (1 - u) * s.p[c]! + 2 * u * (1 - u) * M[c]! + u * u * s.to![c]! + (hash(id, 2 + c) - 0.5) * 1.5 * (r - r0 * 0.6),
    ) as V3;
    out.push({ p, t: now, str: s.str * Math.min(f / 0.03, 1) * (1 - f) ** 1.3 * (0.7 + 0.6 * hash(id, 6)), s: id, r });
  }
  return out;
}

export interface Trail {
  key: string;
  kind: TrailKind;
  pts: Pt[];
  /** still drawn out by its source */
  open: boolean;
}

/** The kinds: how long a point lives [s], its width at birth [m] and how it spreads, its optical
 *  depth across at birth (at a reference width), the time it takes to condense [s]. */
const KIND = [
  { life: 150, w0: 3, spread: 3.2, tau: 2.2, wRef: 6, form: 0.35 },
  { life: 3.5, w0: 0.6, spread: 0.7, tau: 1.2, wRef: 0.8, form: 0.05 },
  // (a wing's vapour sheet: one per wing, laid over the upper skin along the span — `side` —, as wide as the wing's outer part, torn off
  // the trailing edge and gone within a few metres; thinning from its birth. Until 3 Dec 2026, six ribbons turned to the eye, living
  // 0.2 s and fading over their last 0.09 s: slabs trailing 40 m behind the wings, striped, ending on a hard edge — PROBLEMES-A-REGLER)
  { life: 0.12, w0: 1.9, spread: 1.2, tau: 0.9, wRef: 1.9, form: 0.01 },
  { life: 2.2, w0: 0.22, spread: 0.35, tau: 0.9, wRef: 0.3, form: 0.03 },
  // (a missile's motor smoke: dense, white, spreading, gone in half a minute)
  { life: 30, w0: 1.4, spread: 3.2, tau: 2.2, wRef: 1.6, form: 0.04 },
  // (a flare's smoke — PLAN-RADAR-AAA RD8a —: a thick white rope behind the burning magnesium, curling down, a dozen
  // seconds)
  { life: 12, w0: 0.5, spread: 2.4, tau: 2.6, wRef: 1, form: 0.03 },
  // (a chaff bundle blooming: a grey-silver puff that spreads fast and thins out in a few seconds)
  { life: 4, w0: 2.5, spread: 9, tau: 1.8, wRef: 3, form: 0.02 },
  // (the spray a wet runway throws up — PLAN-A320 A13 —: a low white mist, dense, gone in a second or two)
  { life: 1.6, w0: 0.7, spread: 3.2, tau: 1.6, wRef: 1.2, form: 0.04 },
  // (a tyre's smoke as it spins up at the touchdown: a grey puff spreading, drifting off in a few seconds)
  { life: 1.5, w0: 0.6, spread: 2.2, tau: 1.2, wRef: 1.2, form: 0.03 },
  // (an airliner's wing condensing over its flaps on a humid approach: a white veil, torn off within a second)
  { life: 0.3, w0: 0.7, spread: 1.3, tau: 0.3, wRef: 1.2, form: 0.03 },
  // (an engine on fire, a craft hit — PLAN-GUERRE-AAA W4 —: black smoke, soot, thick and billowing, drifting off over forty seconds)
  { life: 40, w0: 1.6, spread: 4, tau: 2.8, wRef: 1.8, form: 0.03 },
  // (a distress signal's orange smoke — a helicopter's rescue, controller/helitask.ts —: a plume drawn whole each step)
  { life: 0.3, w0: 1.1, spread: 0, tau: 2.4, wRef: 1.1, form: 0.01 },
  // (a short burst's white smoke — an ejection seat's rocket, a second long —: balls, one a point, swelling where they are)
  { life: 14, w0: 0.8, spread: 1.7, tau: 2.2, wRef: 1.2, form: 0.04 },
] as const;

/** The trails' kinds: 0 an engine's, 1 a wingtip's, 2 a wing's vapour sheet, 3 a fighter's wingtip thread, 4 a
 *  missile's (or a fire's) smoke, 5 a flare's smoke, 6 a chaff bundle's cloud, 7 a wet runway's spray, 8 a tyre's
 *  smoke, 9 an airliner's wing's veil, 10 a burning engine's black smoke (W4), 11 a distress signal's orange smoke,
 *  12 a short burst's white smoke. */
export type TrailKind = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;

/** The most points a trail keeps, the most segments drawn. */
const MAX_PTS = 700;
export const MAX_SEGMENTS = 4096;
/** Floats per segment: its ends (ship frame) and widths [m]; their optical depths and distances along
 *  the trail (mod 10 km); the kind. */
export const SEG_FLOATS = 16;

/** (Q8 C8) An engine trail's life [s]: 150 s in dry air; in air supersaturated over ice — the high cirrus a sign of it — the
 *  trail persists and spreads into cirrus, here up to half an hour (in the sky, hours) */
export const PERSISTENT_LIFE = 1800;
export function trailLife(kind: TrailKind, persist = 0): number {
  return kind === 0 ? KIND[0].life + (PERSISTENT_LIFE - KIND[0].life) * Math.min(Math.max(persist, 0), 1) : KIND[kind].life;
}
/** (Q8 C8) How persistent the engines' trails are, 0…1, from the weather there: the model's high clouds' cover, else the cover
 *  of the layers based over 6 000 m (the cirrus) — the ice-supersaturated air the models do not give, judged by the cirrus it
 *  breeds: plausible, never measured */
export function contrailPersistence(
  w: { layers?: { base: number; cover: number }[]; model?: { high?: number } } | null | undefined,
): number {
  const s = (x: number) => {
    const t = Math.min(Math.max((x - 0.1) / 0.5, 0), 1);
    return t * t * (3 - 2 * t);
  };
  if (w?.model && typeof w.model.high === "number") return s(w.model.high);
  const high = Math.max(0, ...(w?.layers ?? []).filter((l) => l.base >= 6000).map((l) => l.cover));
  return s(high);
}

/** A trail point's width [m] and optical depth across its middle, at an age [s]; persist: an engine trail's persistence */
export function trailLook(kind: TrailKind, age: number, str: number, persist = 0): { w: number; tau: number } {
  const K = { ...KIND[kind], life: trailLife(kind, persist) };
  const w = K.w0 + K.spread * Math.max(age, 0) ** 0.7;
  const form = Math.min(Math.max(age / K.form, 0), 1);
  // (a vapour sheet thinning from its birth — the condensation evaporating as the pressure comes back behind the wing —; the others
  // whole until past half their life)
  const fade = 1 - smooth(kind === 2 ? 0 : 0.55 * K.life, K.life, age);
  return { w, tau: K.tau * str * Math.min(1, K.wRef / w) * form * form * (3 - 2 * form) * fade };
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};

/**
 * The Schmidt–Appleman threshold [K] at a pressure [Pa] for a rocket's exhaust: the mixing line's slope
 * G [Pa/K] — the water emitted per kilogram burnt (methalox's ~2.25 kg, a jet's 1.25), the heat
 * released, the air's heat capacity — then the threshold's fit (Schumann 1996): T [°C] = −46.46 +
 * 9.43 ln(G − 0.053) + 0.72 ln²(G − 0.053).
 */
export function contrailThreshold(p: number): number {
  const G = 3.0 * (p / 25000);
  const x = Math.max(Math.log(Math.max(G - 0.053, 1e-9)), -4);
  return 273.15 - 46.46 + 9.43 * x + 0.72 * x * x;
}

/** How strongly an engine at a throttle makes a trail in air of a density [kg/m³], temperature [K]
 *  and gas constant (0 … 1): the colder below the threshold the surer, none in the thinnest air. */
export function engineTrail(throttle: number, rho: number, T: number, R: number): number {
  if (!(throttle > 0.02) || !(rho > 0)) return 0;
  const Tc = contrailThreshold(rho * R * T);
  return Math.min(1, throttle * 1.4) * smooth(Tc + 2, Tc - 8, T) * smooth(2e-5, 5e-4, rho);
}

/** How strongly a wingtip's vortex condenses (0 … 1): a high lift coefficient in dense, not frozen,
 *  air at speed. */
export function tipTrail(cl: number, rho: number, T: number, speed: number): number {
  return smooth(0.7, 1.05, cl) * smooth(0.45, 0.9, rho) * smooth(255, 268, T) * smooth(40, 80, speed);
}

/** How strongly the air over a wing condenses in a sheet (0 … 1): a lift coefficient past ~0.6 at speed in
 *  dense, warm air — the high-g vapour (a fighter's turn, a pull-up low over the sea). */
export function sheetTrail(cl: number, rho: number, T: number, speed: number): number {
  return smooth(0.55, 0.95, cl) * smooth(0.6, 1.0, rho) * smooth(268, 280, T) * smooth(90, 150, speed);
}

/** The trails as they are at a moment (the replay's — game/replay.ts —: played on from it). */
export interface ContrailSnap {
  trails: Trail[];
  tLast: number;
  body: string;
}

/** One step's inputs (the replay plays the trails again from them): the time, the body, the air's carry, the
 *  sources; the ship's origin and axes in the body frame (for their view). */
export interface ContrailStep {
  now: number;
  body: string;
  carry: (p: V3, dt: number) => V3;
  src: ContrailSource[];
  x: V3;
  ax: [V3, V3, V3];
  /** (3 Dec 2026) a body-frame vector in the camera's local axes, its length kept (with it, `ax` the ship's local axes) — view's `local` */
  local?: (d: V3) => V3;
}

const copyTrails = (T: Trail[]): Trail[] => T.map((tr) => ({ ...tr, pts: tr.pts.map((q) => ({ ...q, p: [...q.p] as V3 })) }));

export class Contrails {
  /** (Q8 C8) the engines' trails' persistence, 0…1 (contrailPersistence): set each step from the weather there */
  persist = 0;
  trails: Trail[] = [];
  private tLast = NaN;
  private body = "";

  /** A copy of the trails now. */
  snapshot(): ContrailSnap {
    return { trails: copyTrails(this.trails), tLast: this.tLast, body: this.body };
  }

  /** The trails put back as a snapshot had them (copied: the snapshot stays as it was). */
  restore(s: ContrailSnap) {
    this.trails = copyTrails(s.trails);
    this.tLast = s.tLast;
    this.body = s.body;
  }

  clear() {
    this.trails = [];
    this.tLast = NaN;
  }

  /**
   * A step at a time of the scene [s]: the air's motion carried (`carry`: a point after dt [s] — the
   * body's turn), the sources drawn on (a point every few metres; the head follows the source), the old
   * points gone. A new body: the trails dropped.
   */
  step(now: number, body: string, carry: (p: V3, dt: number) => V3, src: ContrailSource[]) {
    if (body !== this.body) {
      this.clear();
      this.body = body;
    }
    const dt = Number.isFinite(this.tLast) ? now - this.tLast : 0;
    this.tLast = now;
    // (time back — a saved game, a rewind —: the trails dropped)
    if (dt < 0) this.clear();
    if (dt > 0) for (const tr of this.trails) for (const q of tr.pts) q.p = carry(q.p, dt);
    const live = new Set<string>();
    for (const s of src) {
      if (!(s.str > 0.01)) continue;
      live.add(s.key);
      let tr = this.trails.find((x) => x.key === s.key && x.open);
      // (its source jumped further than anything flies in the step — a craft placed elsewhere: a place or time picked, a film's
      // cut —: that trail ended there and another begun, not one segment from where it was to where it is (found looking for a white
      // sheet behind the F-35 on the carrier's final after a film's cut, PLAN-VIDEOS-PROMO PV4, 2 Dec 2026 — not that sheet's cause)
      const last = tr?.pts[tr.pts.length - 1];
      if (tr && last && !s.to && dist(last.p, s.p) > JUMP_M + JUMP_SPEED * dt) tr.open = false;
      if (!tr?.open) this.trails.push((tr = { key: s.key, kind: s.kind, pts: [], open: true }));
      // (a column: its points from one end to the other, formed — a little wavering, by the step's clock)
      if (s.to) {
        const N = 10;
        const form = KIND[s.kind].form * 1.5;
        const L = dist(s.p, s.to);
        const M = s.mid ?? ([0, 1, 2].map((c) => (s.p[c]! + s.to![c]!) / 2) as V3);
        if (s.kind === 11) {
          tr.pts = puffs(s, M, now);
          continue;
        }
        tr.pts = Array.from({ length: N }, (_, k) => {
          const f = k / (N - 1);
          return {
            p: [0, 1, 2].map((c) => (1 - f) * (1 - f) * s.p[c]! + 2 * f * (1 - f) * M[c]! + f * f * s.to![c]!) as V3,
            t: now - form - 0.002 * k,
            str: s.str * (0.6 + 0.4 * f) * (0.85 + 0.15 * Math.sin(now * 7 + k * 1.3)),
            s: L * f,
          };
        });
        continue;
      }
      const P = tr.pts;
      const head = P[P.length - 1];
      const prev = P[P.length - 2];
      // (a new point when the head is far enough from the one before it — else the head moved on)
      const step =
        s.kind === 0
          ? 12
          : s.kind === 2 || s.kind === 9
            ? 0.8
            : s.kind === 12
              ? 2.5
              : s.kind === 4 || s.kind === 10
                ? 8
                : s.kind === 5
                  ? 2
                  : s.kind === 8
                    ? 1
                    : 1.5;
      if (!head || !prev || dist(head.p, prev.p) > step || now - prev.t > 0.5)
        P.push({ p: s.p, t: now, str: s.str, s: head ? head.s + dist(head.p, s.p) : 0, side: s.side });
      else {
        head.p = s.p;
        head.t = now;
        head.str = s.str;
        head.side = s.side;
        head.s = prev.s + dist(prev.p, s.p);
      }
      if (P.length === 1) P.push({ p: s.p, t: now, str: s.str, s: 0, side: s.side });
      // (too many: the older half thinned, one point in two — far from the craft, coarser is enough)
      if (P.length > MAX_PTS) {
        const half = P.length >> 1;
        const kept = P.slice(0, half).filter((_, i) => i % 2 === 0);
        P.splice(0, half, ...kept);
      }
    }
    for (const tr of this.trails) {
      if (tr.open && !live.has(tr.key)) tr.open = false;
      const life = trailLife(tr.kind, this.persist);
      let k = 0;
      while (k < tr.pts.length && now - tr.pts[k]!.t > life) k++;
      if (k) tr.pts.splice(0, k);
    }
    this.trails = this.trails.filter((tr) => tr.pts.length > 1);
  }

  /**
   * The segments to draw (ship frame — `x` the ship's origin, `ax` its axes in the body frame —: each
   * end, its width and optical depth, the kind), at most MAX_SEGMENTS: each trail first its share from its head (the nearest
   * trails' first), then what is left of the budget to the nearest trails' older parts. (Before 2 Dec 2026 the trails were
   * served in the order they were born: two jets' engine trails — 150 s each — took the whole budget and a trail born last,
   * a shot-down wreck's smoke, was never drawn — PROBLEMES-A-REGLER.)
   */
  view(now: number, x: V3, ax: [V3, V3, V3], out: Float32Array, local?: (d: V3) => V3): number {
    let n = 0;
    // (3 Dec 2026 — PROBLEMES « Missile : sa traînée … se décalent ») with `local` — the body frame to the camera's local axes, as the
    // view places everything on the Earth (netcraft.ts earthView's toCam: unit(toRep) × length) — and `ax` the ship's local axes: the
    // body frame's own axes (fromLocal through repToHomeVec, stretched along the wormhole's normal) are not orthogonal, their dot
    // products bent every vector from the craft some 1.8e-4: a missile's smoke 0.57 m beside its body 3 km out
    const L = local ?? ((d: V3) => d);
    const toShip = (p: V3): V3 => {
      const d: V3 = L([p[0] - x[0], p[1] - x[1], p[2] - x[2]]);
      return [
        d[0] * ax[0][0] + d[1] * ax[0][1] + d[2] * ax[0][2],
        d[0] * ax[1][0] + d[1] * ax[1][1] + d[2] * ax[1][2],
        d[0] * ax[2][0] + d[1] * ax[2][1] + d[2] * ax[2][2],
      ];
    };
    // (a direction from the body's frame into the ship's: a sheet's span)
    const dirShip = (v0: V3 | undefined): V3 => {
      const v = v0 && L(v0);
      return v
        ? [
            v[0] * ax[0][0] + v[1] * ax[0][1] + v[2] * ax[0][2],
            v[0] * ax[1][0] + v[1] * ax[1][1] + v[2] * ax[1][2],
            v[0] * ax[2][0] + v[1] * ax[2][1] + v[2] * ax[2][2],
          ]
        : [0, 0, 0];
    };
    const order = this.trails
      .filter((tr) => tr.pts.length > 1)
      .map((tr) => ({ tr, d: dist(tr.pts[tr.pts.length - 1]!.p, x), i: tr.pts.length - 2 }))
      .sort((p, q) => p.d - q.d);
    const share = Math.max(16, Math.floor(MAX_SEGMENTS / Math.max(order.length, 1)));
    // (from the head back: the youngest, nearest part kept when there are too many — `upTo` pairs looked at)
    const emit = (e: (typeof order)[number], upTo: number) => {
      const tr = e.tr;
      const P = tr.pts;
      if (e.i < 0) return;
      // (a short burst's smoke, kind 12: a ball at each of its points, swelling and thinning with its age — the oldest first)
      if (tr.kind === 12) {
        for (const q of P) {
          if (n >= MAX_SEGMENTS) break;
          const look = trailLook(12, now - q.t, q.str);
          if (look.tau < 1e-3) continue;
          const c = toShip(q.p);
          const id = Math.round(q.s * 10) % 997;
          out.set([...c, look.w, ...c, look.w, look.tau, look.tau, 4 * id, 4 * id + 2, 12, 0, 0, 0], n++ * SEG_FLOATS);
        }
        e.i = -1;
        return;
      }
      // (a smoke's puffs: one each, turned to the eye — ship.wgsl trailVs; its rank and where across it, in one figure)
      if (tr.kind === 11) {
        for (const q of P) {
          if (n >= MAX_SEGMENTS) break;
          const c = toShip(q.p);
          const w = q.r ?? 1;
          out.set([...c, w, ...c, w, KIND[11].tau * q.str, KIND[11].tau * q.str, 4 * q.s, 4 * q.s + 2, 11, 0, 0, 0], n++ * SEG_FLOATS);
        }
        e.i = -1;
        return;
      }
      let a = toShip(P[e.i + 1]!.p);
      let la = trailLook(tr.kind, now - P[e.i + 1]!.t, P[e.i + 1]!.str, this.persist);
      const stop = e.i - upTo;
      let i = e.i;
      for (; i >= 0 && i > stop && n < MAX_SEGMENTS; i--) {
        const b = toShip(P[i]!.p);
        const lb = trailLook(tr.kind, now - P[i]!.t, P[i]!.str, this.persist);
        if (la.tau > 1e-3 || lb.tau > 1e-3) {
          const sd = dirShip(P[i + 1]!.side);
          out.set(
            [
              a[0],
              a[1],
              a[2],
              la.w,
              b[0],
              b[1],
              b[2],
              lb.w,
              la.tau,
              lb.tau,
              P[i + 1]!.s % 1e4,
              (P[i + 1]!.s % 1e4) - (P[i + 1]!.s - P[i]!.s),
              tr.kind,
              sd[0],
              sd[1],
              sd[2],
            ],
            n * SEG_FLOATS,
          );
          n++;
        }
        a = b;
        la = lb;
      }
      e.i = i;
    };
    for (const e of order) emit(e, share);
    for (const e of order) if (n < MAX_SEGMENTS) emit(e, Number.POSITIVE_INFINITY);
    return n;
  }
}

const dist = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** A source moved further than this in a step [m, plus m/s × the step]: a jump, its trail ended (a missile flies 1 000 m/s). */
export const JUMP_M = 300;
export const JUMP_SPEED = 3000;
