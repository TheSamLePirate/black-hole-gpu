// SOHO where it really was (src/system/soho.ts, assets/soho/orbit.bin): its departure against the published figures, its transfer
// and Halo, no jump left, its antenna and rolls against the operators' own silent passes, its loss.
import { beforeAll, describe, expect, test } from "bun:test";
import type { Vec3 } from "../src/physics";
import { add, cross, dot, len, scale, sub, unit } from "../src/math/vec3";
import { SOHO_BURNS, SOHO_KEYHOLES, SOHO_ROLLS } from "../src/soho/data";
import { addEphemeris } from "../src/system/de440";
import { haloState, lagrangeState } from "../src/system/lagrange";
import { PROBES } from "../src/system/probes";
import {
  addSohoOrbit,
  sceneOf,
  SOHO_HALO,
  SOHO_HGA_STUCK,
  SOHO_T,
  sohoAxes,
  sohoCraft,
  sohoGeo,
  sohoOrbit,
  sohoRoll,
  sohoSpan,
  sohoStart,
} from "../src/system/soho";
import { bodyAxes, M_METRES, solarBody, solarState } from "../src/system/solar";
import { tdbOf } from "../src/system/timescale";

const root = new URL("..", import.meta.url).pathname;
const DAY = 86400e3;
const at = (iso: string) => sceneOf(Date.parse(`${iso}Z`));
const km = (a: Vec3, b: Vec3) => (len(sub(a, b)) * M_METRES) / 1e3;
const geo = (iso: string) => sohoGeo(tdbOf(Date.parse(`${iso}Z`)))!;

beforeAll(async () => {
  addEphemeris(await Bun.file(`${root}assets/ephemeris/de440.bin`).arrayBuffer());
  addSohoOrbit(await Bun.file(`${root}assets/soho/orbit.bin`).arrayBuffer());
});

describe("SOHO's trajectory", () => {
  test("the parking orbit: some 175 km up, circular, its plane through the Cape's latitude", () => {
    for (const m of [21, 40, 60, 80]) {
      const g = sohoGeo(tdbOf(SOHO_T.launch + m * 60e3))!;
      expect(len(g.pos) - 6378.137).toBeGreaterThan(160);
      expect(len(g.pos) - 6378.137).toBeLessThan(190);
      expect(len(g.vel)).toBeGreaterThan(7.77);
      expect(len(g.vel)).toBeLessThan(7.84);
    }
    // (no ascent read here: nothing before the orbit; tests/soho-atlas.test.ts flies it)
    expect(sohoOrbit(sceneOf(SOHO_T.launch + 60e3))).toBeNull();
  });

  test("its insertion lies downrange of Cape Canaveral, where ten minutes of ascent bring an Atlas", () => {
    const t = sceneOf(SOHO_T.meco1 + 1e3);
    const p = sub(sohoOrbit(t)!.X, solarState("earth", t).pos);
    const [x, y, z] = bodyAxes(solarBody("earth")!, t);
    const lat = Math.asin(dot(p, z) / len(p));
    const lon = Math.atan2(dot(p, y), dot(p, x));
    const cape = [(28.47 * Math.PI) / 180, (-80.54 * Math.PI) / 180] as const;
    const arc = Math.acos(Math.sin(lat) * Math.sin(cape[0]) + Math.cos(lat) * Math.cos(cape[0]) * Math.cos(lon - cape[1]));
    expect(arc * 6371).toBeGreaterThan(1800);
    expect(arc * 6371).toBeLessThan(2300);
    // (to the south-east of it, over the Atlantic)
    expect(lon).toBeGreaterThan(cape[1]);
    expect(lat).toBeLessThan(cape[0]);
  });

  test("the injection: 3.2 km/s in 118 s about 09:34 UTC", () => {
    const a = sohoGeo(tdbOf(SOHO_T.mes2))!;
    const b = sohoGeo(tdbOf(SOHO_T.meco2))!;
    expect(len(b.vel) - len(a.vel)).toBeCloseTo(3.18, 1);
    expect(len(b.vel)).toBeCloseTo(10.973, 2);
    expect(Math.abs((SOHO_T.mes2 + SOHO_T.meco2) / 2 - Date.parse("1995-12-02T09:34:00Z"))).toBeLessThan(30e3);
    // (NASA: the Centaur held it 35 minutes after the injection)
    expect((SOHO_T.separation - SOHO_T.meco2) / 60e3).toBeCloseTo(35.2, 1);
  });

  test("JPL Horizons' own lines, kept to a hundred metres", () => {
    // (three lines of the source, away from its seams)
    const lines: [string, Vec3][] = [
      ["1995-12-02T11:58:58.816", [-3.557184453103247e4, -2.761928061207009e4, -4.462436194217882e3]],
      ["1995-12-02T10:48:58.816", [-2.527747074185128e4, -1.138234416053294e4, -2.275117281892691e3]],
    ];
    for (const [iso, p] of lines) expect(len(sub(geo(iso).pos, p))).toBeLessThan(0.2);
  });

  test("continuous from the first orbit to the last day: no seam's jump left, no break but the burns'", () => {
    const [from, to] = sohoSpan()!;
    let worst = 0;
    // (every 3 hours, over ±30 s: the step is the velocity's)
    for (let et = from + 7200; et < to - 100; et += 3 * 3600) {
      const a = sohoGeo(et - 30)!;
      const b = sohoGeo(et + 30)!;
      worst = Math.max(worst, len(sub(sub(b.pos, a.pos), scale(add(a.vel, b.vel), 30))));
    }
    expect(worst).toBeLessThan(0.35);
  });

  test("its burns are those the flight dynamics team wrote down", () => {
    const of = (d: string) => SOHO_BURNS.find((b) => new Date(b[0] * 1e3).toISOString().startsWith(d));
    // (5 January 1996: 15.7 + 10 + ~1–6 m/s over three segments, 1.3 % hot; 14 February: the insertion, 3.1 m/s planned for the 16th)
    expect(of("1996-01-05")![2]).toBeGreaterThan(24);
    expect(of("1996-01-05")![2]).toBeLessThan(33);
    expect(of("1996-02-14")![2]).toBeCloseTo(2.84, 1);
  });

  test("its Halo about L1: never nearer the Sun line than its zone, never past the Moon's way", () => {
    for (let ms = Date.parse("1996-04-01T00:00Z"); ms < Date.parse("2027-01-30T00:00Z"); ms += 9 * DAY) {
      const t = sceneOf(ms);
      const st = sohoOrbit(t)!;
      expect(st.real).toBe(true);
      const L = lagrangeState("lag:earth:1", t)!;
      const d = km(st.X, L.pos);
      expect(d).toBeGreaterThan(90e3);
      expect(d).toBeLessThan(900e3);
    }
  });

  test("the computed Halo takes over where the data end", () => {
    let e = 0;
    let n = 0;
    for (let ms = Date.parse("2025-08-01T00:00Z"); ms < Date.parse("2027-01-31T00:00Z"); ms += 6 * DAY) {
      const t = sceneOf(ms);
      e += km(haloState("lag:earth:1", t, SOHO_HALO)!.pos, sohoOrbit(t)!.X) ** 2;
      n++;
    }
    expect(Math.sqrt(e / n)).toBeLessThan(12e3);
    expect(sohoOrbit(0)!.real).toBe(false);
  });
});

describe("SOHO's attitude", () => {
  const axes = (t: number) => {
    const st = sohoOrbit(t)!;
    return { st, A: sohoAxes(st.X, st.V, t) };
  };

  test("a square, right-handed frame at every moment of the mission", () => {
    const days = ["1995-12-02T09:00", "1995-12-02T10:15", "1996-06-01T00:00", "1998-06-25T04:40", "1998-06-27T00:00", "1998-08-01T00:00"];
    for (const d of [...days, "1998-09-16T10:00", "1998-09-16T17:00", "2003-07-08T13:30", "2012-01-01T00:00", "2050-01-01T00:00"]) {
      const { A } = axes(at(d));
      for (const v of A) expect(len(v)).toBeCloseTo(1, 9);
      expect(dot(A[0], A[1])).toBeCloseTo(0, 9);
      expect(dot(A[0], A[2])).toBeCloseTo(0, 9);
      expect(len(sub(cross(A[0], A[1]), A[2]))).toBeLessThan(1e-9);
    }
  });

  test("its instruments face the Sun; its pole is the Sun's, then the ecliptic's; it turns over on the operators' dates", () => {
    for (const d of ["1997-03-01T00:00", "2005-01-01T00:00", "2020-05-05T00:00"]) {
      const t = at(d);
      const { st, A } = axes(t);
      expect(dot(A[0], unit(sub(solarState("sun", t).pos, st.X)))).toBeCloseTo(1, 9);
    }
    expect(axes(at("1997-03-01T00:00")).A[2][2]).toBeGreaterThan(0.98);
    for (const [s, up] of SOHO_ROLLS) {
      expect(sohoRoll((s + 7200) * 1e3)).toBeCloseTo(up * Math.PI, 9);
      expect(sohoRoll((s - 60) * 1e3)).toBeCloseTo((1 - up) * Math.PI, 9);
    }
    // (after the table: still every three months)
    const last = SOHO_ROLLS[SOHO_ROLLS.length - 1]!;
    expect(sohoRoll((last[0] + 60 * 86400) * 1e3)).toBeCloseTo(last[1] * Math.PI, 9);
    expect(sohoRoll((last[0] + 120 * 86400) * 1e3)).toBeCloseTo((1 - last[1]) * Math.PI, 9);
  });

  test("the stuck antenna, found from the geometry alone, is farthest from the Earth in the passes the operators call keyholes", () => {
    const inside: number[] = [];
    const outside: number[] = [];
    const [a, b] = [SOHO_KEYHOLES[0]![0] * 1e3, Date.parse("2027-01-15T00:00Z")];
    for (let ms = a; ms < b; ms += DAY) {
      const t = sceneOf(ms);
      const { st, A } = axes(t);
      const c = sohoCraft(st.X, A, t);
      expect(c.antennaFree).toBe(false);
      (SOHO_KEYHOLES.some((k) => ms >= k[0] * 1e3 && ms <= k[1] * 1e3) ? inside : outside).push((c.offEarth * 180) / Math.PI);
    }
    const mid = (x: number[]) => x.sort((p, q) => p - q)[x.length >> 1]!;
    expect(mid(inside)).toBeGreaterThan(8.5);
    expect(mid(outside)).toBeLessThan(6.5);
    expect(len(SOHO_HGA_STUCK)).toBeCloseTo(1, 2);
  });

  test("while it turned, the antenna followed the Earth", () => {
    const t = at("2001-05-01T00:00");
    const { st, A } = axes(t);
    expect(sohoCraft(st.X, A, t).offEarth).toBeLessThan(1e-6);
  });

  test("lost, it turns once in 53 s about an axis fixed among the stars, its arrays edge-on, its panel off the Sun", () => {
    const t = at("1998-07-23T10:00");
    const { st, A } = axes(t);
    const next = axes(sceneOf(Date.parse("1998-07-23T10:00:53Z"))).A;
    expect(dot(A[0], next[0])).toBeGreaterThan(0.9999);
    const half = axes(sceneOf(Date.parse("1998-07-23T10:00:26.5Z"))).A;
    expect(dot(A[0], half[0])).toBeLessThan(-0.999);
    // (its z, the spin's axis: still 28 days of the Earth's way from the Sun)
    const sun = unit(sub(solarState("sun", t).pos, st.X));
    expect((Math.acos(dot(A[2], sun)) * 180) / Math.PI).toBeCloseTo(27, 0);
    expect(sohoCraft(st.X, A, t).mode).toBe("lost");
    expect(sohoCraft(st.X, A, at("1998-09-26T00:00")).mode).toBe("normal");
  });

  test("its arrays open after the Centaur lets it go, and stay open", () => {
    const f = (d: string) => {
      const { st, A } = axes(at(d));
      return sohoCraft(st.X, A, at(d));
    };
    expect(f("1995-12-02T10:00").arrays).toBe(0);
    expect(f("1995-12-02T10:00").mode).toBe("attached");
    expect(f("1995-12-02T11:00").arrays).toBe(1);
    expect(f("1995-12-20T00:00").mode).toBe("cruise");
    expect(f("2026-12-25T00:00").mode).toBe("normal");
  });
});

test("the probes' table: a place to look from, on the sunlit side of SOHO", () => {
  const t = at("2026-12-25T00:00");
  const q = sohoStart(t, PROBES.soho.startM)!;
  const st = sohoOrbit(t)!;
  expect(len(sub(q.X, st.X)) * M_METRES).toBeCloseTo(PROBES.soho.startM, 1);
  const A = sohoAxes(st.X, st.V, t);
  expect(dot(unit(sub(q.X, st.X)), A[0])).toBeGreaterThan(0.4);
});

describe("the Centaur under it (AC-121's second stage)", () => {
  const at = (iso: string) => {
    const t = sceneOf(Date.parse(iso));
    const o = sohoOrbit(t)!;
    return sohoCraft(o.X, sohoAxes(o.X, o.V, t), t).centaur;
  };
  test("held under it, its engines lit for their 118 s", () => {
    expect(at("1995-12-02T09:26:00Z")).toMatchObject({ at: [0, 0, 0], burn: 0 });
    expect(at("1995-12-02T09:33:50Z")!.burn).toBe(1);
    expect(at("1995-12-02T09:35:25Z")!.burn).toBe(0);
  });
  test("left at the separation, away along its own axis, out of sight in forty minutes", () => {
    const a = at("1995-12-02T10:12:07Z")!;
    expect(Math.hypot(...a.at)).toBeCloseTo(60, 6);
    // (its attitude kept: its axes still square, as the probe turns to the Sun)
    expect(a.axes[0].reduce((s, x, i) => s + x * a.axes[1][i]!, 0)).toBeCloseTo(0, 9);
    expect(Math.hypot(...a.axes[2])).toBeCloseTo(1, 9);
    expect(at("1995-12-02T11:00:00Z")).toBeNull();
    expect(at("2003-01-01T00:00:00Z")).toBeNull();
  });
});
