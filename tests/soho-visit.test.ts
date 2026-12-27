// SOHO's visit: its words and its data hold together (soho/chapters.ts, instruments.ts, timeline.ts, images.ts, records.ts, pose.ts) —
// what a wrong id, a date out of order, a missing translation or a part misplaced would break on the screen.
import { beforeAll, describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { SohoApi, type SohoGame } from "../src/soho/api";
import { CHAPTERS } from "../src/soho/chapters";
import { SOHO_IMAGES } from "../src/soho/images";
import { cardOfPart, SOHO_CARDS, sohoCard } from "../src/soho/instruments";
import { ARRAY, SOHO_LAYOUT, SOHO_PARTS } from "../src/soho/parts";
import { PARTS_FLOATS, partAt, partPlacements, SOHO_LOOK, writeParts } from "../src/soho/pose";
import { LIVE_LAYERS, liveLayer, liveUrl, noPicture } from "../src/soho/live";
import { SohoRecords } from "../src/soho/records";
import { eventAt, SOHO_EVENTS } from "../src/soho/timeline";
import { addSohoOrbit, sceneOf, SOHO_T, sohoAxes, sohoCraft, sohoOrbit } from "../src/system/soho";
import { SEEN } from "../src/soho/visit";
import { addSohoAscent, LAUNCH_MS, PAD_FROM_MS } from "../src/system/soho-launch";
import { solarState } from "../src/system/solar";
import { discLeft, sunLeft } from "../src/system/sunshade";

const ROOT = `${import.meta.dir}/..`;
let rec: SohoRecords;
beforeAll(async () => {
  try {
    addSohoOrbit(await Bun.file(`${ROOT}/assets/soho/orbit.bin`).arrayBuffer());
    addSohoAscent(await Bun.file(`${ROOT}/assets/soho/ascent.bin`).arrayBuffer());
  } catch {
    // (already in)
  }
  rec = new SohoRecords(
    Bun.gunzipSync(new Uint8Array(await Bun.file(`${ROOT}/assets/soho/records.bin`).arrayBuffer())).buffer as ArrayBuffer,
  );
});
const shots = CHAPTERS.flatMap((c) => c.shots.map((s) => ({ c, s })));

describe("its words", () => {
  test("eleven chapters, every shot with its line in both languages, one id each", () => {
    expect(CHAPTERS.length).toBe(11);
    for (const { c, s } of shots) {
      expect(s.say.fr.length, `${c.id}/${s.id}`).toBeGreaterThan(20);
      expect(s.say.en.length, `${c.id}/${s.id}`).toBeGreaterThan(20);
      expect(new Set(c.shots.map((x) => x.id)).size).toBe(c.shots.length);
    }
    expect(new Set(CHAPTERS.map((c) => c.id)).size).toBe(CHAPTERS.length);
  });
  test("every date is one, in its order, with the probe in space", () => {
    for (const { c, s } of shots) {
      const a = s.at === "now" ? Date.UTC(2026, 11, 25) : Date.parse(s.at);
      expect(a, `${c.id}/${s.id}`).toBeGreaterThanOrEqual(c.id === "launch" ? PAD_FROM_MS : SOHO_T.meco1);
      if (s.to) expect(Date.parse(s.to), `${c.id}/${s.id}`).toBeGreaterThan(a);
      expect(sohoOrbit(sceneOf(a)), `${c.id}/${s.id}`).not.toBeNull();
    }
  });
  test("every card, part and set of pictures named exists", () => {
    for (const { c, s } of shots) {
      const at = `${c.id}/${s.id}`;
      if (s.card) expect(sohoCard(s.card), at).toBeTruthy();
      for (const p of s.shown ?? []) expect(SOHO_PARTS as readonly string[], at).toContain(p);
      for (const cam of [s.from, s.end]) if (typeof cam?.look === "string") expect(SOHO_PARTS as readonly string[], at).toContain(cam.look);
      if (s.img) expect(SOHO_IMAGES[s.img]?.length, at).toBeGreaterThan(0);
      if (s.frame !== "eye") expect(Math.min(s.from.dist, s.end?.dist ?? 9), at).toBeGreaterThan(1);
    }
  });
  test("each of the twelve instruments has its card, shown in the visit; each part one card at most", () => {
    const twelve = ["golf", "virgo", "mdi", "sumer", "cds", "eit", "uvcs", "lasco", "swan", "celias", "costep", "erne"];
    for (const id of twelve) {
      const card = sohoCard(id)!;
      expect(card, id).toBeTruthy();
      expect(
        shots.some(({ s }) => s.shown?.some((p) => card.parts.includes(p))),
        id,
      ).toBe(true);
      expect(cardOfPart(card.parts[0]!)?.id).toBe(id);
    }
    const parts = SOHO_CARDS.flatMap((c) => c.parts);
    expect(new Set(parts).size).toBe(parts.length);
    for (const c of SOHO_CARDS) for (const x of [c.full, c.what, c.found, c.by, ...c.facts]) expect(x.fr && x.en, c.id).toBeTruthy();
  });
  test("the chronology in its order", () => {
    for (let i = 1; i < SOHO_EVENTS.length; i++) expect(Date.parse(SOHO_EVENTS[i]!.at)).toBeGreaterThan(Date.parse(SOHO_EVENTS[i - 1]!.at));
    expect(eventAt(Date.UTC(1990, 0, 1))).toBe(-1);
    expect(SOHO_EVENTS[eventAt(Date.UTC(1998, 6, 1))]!.text.en).toBe("No more telemetry");
  });
});

describe("its pictures", () => {
  test("every file is there, each set in its order", () => {
    for (const [name, set] of Object.entries(SOHO_IMAGES)) {
      for (const i of set) expect(existsSync(i.url), i.url).toBe(true);
      if (name !== "day") for (let k = 1; k < set.length; k++) expect(set[k]!.t, name).toBeGreaterThanOrEqual(set[k - 1]!.t);
    }
  });
});

describe("its picture of any date (soho/live.ts)", () => {
  const eit = liveLayer("eit195")!;
  test("asked of Helioviewer by the hour, its side the instrument's field", () => {
    const u = new URL(liveUrl(eit, Date.UTC(2010, 7, 1, 0, 20))!);
    expect(u.host).toBe("api.helioviewer.org");
    expect(u.searchParams.get("layers")).toBe("[1,1,100]");
    expect(u.searchParams.get("date")).toBe("2010-08-01T00:00:00Z");
    expect(Number(u.searchParams.get("imageScale")) * Number(u.searchParams.get("width"))).toBeCloseTo(eit.field, 0);
    expect(liveUrl(eit, Date.UTC(2010, 7, 1, 0, 25))).toBe(u.href.replaceAll("%5B", "[").replaceAll("%5D", "]"));
  });
  test("none before its instrument, after its end, nor while the probe was lost", () => {
    const mdi = liveLayer("mdiInt")!;
    expect(noPicture(mdi, Date.UTC(1996, 0, 1))).toBe("before");
    expect(noPicture(mdi, Date.UTC(2015, 0, 1))).toBe("after");
    expect(noPicture(eit, Date.UTC(1998, 6, 10))).toBe("off");
    expect(noPicture(eit, Date.UTC(1999, 0, 10))).toBe("off");
    expect(noPicture(eit, Date.UTC(2026, 11, 1))).toBeNull();
    expect(liveUrl(mdi, Date.UTC(2015, 0, 1))).toBeNull();
    expect(liveLayer("xray")).toBeNull();
    expect(new Set(LIVE_LAYERS.map((l) => l.source)).size).toBe(8);
  });
});

describe("its records", () => {
  test("the Halloween storm of 2003 as it was measured", () => {
    // (LASCO's catalogue: 28 Oct 2003 11:30, a halo at 2 459 km/s)
    const c = rec.recent(Date.UTC(2003, 9, 28, 12), 2, 9).find((x) => x.speed === 2459);
    expect(c?.angle).toBeNull();
    // (its protons ten thousand times the quiet's; the days before it calm)
    expect(rec.day(Date.UTC(2003, 9, 29))!.protons! / rec.day(Date.UTC(2003, 9, 15))!.protons!).toBeGreaterThan(1e3);
    expect(rec.cmesUntil(Date.UTC(2003, 9, 28))).toBeGreaterThan(8000);
  });
  test("silent while it was lost, empty out of the mission", () => {
    expect(rec.day(Date.UTC(1998, 7, 1))?.protons ?? null).toBeNull();
    expect(rec.day(Date.UTC(1990, 0, 1))).toBeNull();
    expect(rec.wind(Date.UTC(1990, 0, 1))).toBeNull();
    expect(rec.cmesUntil(Date.UTC(1990, 0, 1))).toBe(0);
  });
});

describe("its parts' places", () => {
  const whole = { arrays: 1, antenna: [-1, 0, 0] as [number, number, number] };
  test("whole and open, each stands where it was built", () => {
    for (const m of partPlacements(whole, 0)) {
      expect(m[0][0]).toBeCloseTo(1, 6);
      expect(Math.hypot(...m[3])).toBeLessThan(1e-6);
    }
    expect(partAt("mdi", whole, 0)).toEqual(SOHO_LAYOUT.mdi.at);
  });
  test("folded, the wings are against its sides (3.7 m across: the fairing's)", () => {
    const f = partPlacements({ ...whole, arrays: 0 }, 0);
    const at = (part: (typeof SOHO_PARTS)[number], p: [number, number, number]) => {
      const m = f[SOHO_PARTS.indexOf(part)]!;
      return [0, 1, 2].map((k) => m[0][k]! * p[0] + m[1][k]! * p[1] + m[2][k]! * p[2] + m[3][k]!);
    };
    for (const s of [1, -1] as const) {
      const [yoke, inner, outer] = (s > 0 ? ["yokeP", "innerP", "outerP"] : ["yokeM", "innerM", "outerM"]) as (typeof SOHO_PARTS)[number][];
      const y = (p: (typeof SOHO_PARTS)[number], a: number) => s * at(p, [ARRAY.x, s * a, 0])[1]!;
      expect(y(outer!, ARRAY.tip)).toBeLessThan(1.9);
      // (one on the other, out from its side, none through another)
      expect(y(inner!, 2.6) - y(yoke!, 1.7)).toBeGreaterThan(0.03);
      expect(y(outer!, 4) - y(inner!, 2.6)).toBeGreaterThan(0.03);
      expect(y(yoke!, 1.7)).toBeGreaterThan(1.3);
    }
  });
  test("apart, each instrument is moved, away from the others", () => {
    const seen = SOHO_CARDS.filter((c) => c.kind !== "craft").map((c) => partAt(c.parts[0]!, whole, 1));
    for (let i = 0; i < seen.length; i++)
      for (let j = 0; j < i; j++) expect(Math.hypot(...seen[i]!.map((x, k) => x - seen[j]![k]!))).toBeGreaterThan(0.35);
  });
  test("a part shown keeps its light, the others give some of theirs", () => {
    const u = new Float32Array(PARTS_FLOATS);
    writeParts(u, 0, whole, { ...SOHO_LOOK, shown: ["mdi"], glow: 0.5, others: 0.6 });
    const look = (p: (typeof SOHO_PARTS)[number]) => [...u.subarray(16 * SOHO_PARTS.indexOf(p) + 12, 16 * SOHO_PARTS.indexOf(p) + 14)];
    expect(look("mdi")).toEqual([0.5, 1]);
    expect(look("golf")[0]).toBe(0);
    expect(look("golf")[1]).toBeCloseTo(0.6, 5);
  });
});

describe("the Earth's shadow on it (system/sunshade.ts)", () => {
  test("the share of a disc behind another", () => {
    expect(discLeft(1, 1, 3)).toBe(1);
    expect(discLeft(1, 2, 0.5)).toBe(0);
    // (the Sun behind the Earth seen from low: wholly dark, no rounding left of it)
    expect(discLeft(0.00465, 1.3, 0.5)).toBe(0);
    expect(discLeft(2, 1, 0.5)).toBeCloseTo(0.75, 9);
    expect(discLeft(1, 100, 100)).toBeCloseTo(0.5, 1);
    // (one within the other, their centres nearly together; just touching; far apart)
    expect(discLeft(1, 3, 0)).toBe(0);
    expect(discLeft(3, 1, 0)).toBeCloseTo(8 / 9, 9);
    expect(discLeft(1, 1, 1.999)).toBeLessThan(1);
    expect(discLeft(1, 1, 1.999)).toBeGreaterThan(0.999);
    expect(discLeft(1, 1, 50)).toBe(1);
    // (behind the Sun: the Earth, farther, hides none of it)
    const t = sceneOf(Date.UTC(2003, 5, 20));
    const S = solarState("sun", t).pos;
    const E = solarState("earth", t).pos;
    expect(sunLeft(S.map((s, i) => s - 0.5 * (E[i]! - s)) as [number, number, number], t)).toBe(1);
  });
  test("dark on its parking orbit over the Pacific's night, lit since", () => {
    const at = (iso: string) => {
      const t = sceneOf(Date.parse(iso));
      return sunLeft(sohoOrbit(t)!.X, t);
    };
    expect(at("1995-12-02T09:26:00Z")).toBe(0);
    expect(at("1995-12-02T10:17:00Z")).toBe(1);
    expect(at("2003-06-20T12:00:00Z")).toBe(1);
    const t = sceneOf(Date.UTC(2003, 5, 20));
    expect(sohoCraft(sohoOrbit(t)!.X, sohoAxes(sohoOrbit(t)!.X, sohoOrbit(t)!.V, t), t).arrays).toBe(1);
  });
});

describe("its verbs (soho/api.ts)", () => {
  const game = (o: Partial<SohoGame> = {}) => {
    const log: string[] = [];
    let time = 0;
    const g: SohoGame = {
      time: () => time,
      orbit: async () => log.push("orbit"),
      model: async () => log.push("model"),
      records: async () => rec,
      refused: () => null,
      clock: (ms) => {
        time = sceneOf(ms);
      },
      pace: () => {},
      eye: () => {},
      look: () => {},
      expose: () => {},
      say: () => log.push("say"),
      hush: () => {},
      speaking: () => false,
      enter: () => log.push("enter"),
      leave: () => log.push("leave"),
      ...o,
    };
    return { api: new SohoApi(g), log };
  };
  test("begins once its data are in, at a chapter by number, id or title", async () => {
    const { api, log } = game();
    expect(await api.start("loss")).toBeNull();
    expect(log).toEqual(["orbit", "model", "enter", "say"]);
    expect(api.state().chapterId).toBe("loss");
    expect(await api.start("4")).toBeNull();
    expect(api.state().chapterId).toBe("instruments");
    expect(await api.start(3)).toBeNull();
    expect(api.state().chapterId).toBe("probe");
    expect(await api.start("Lost")).toBeNull();
    expect(api.state().chapterId).toBe("loss");
    expect(await api.start("Leaving the Earth")).toBeNull();
    expect(api.state().chapterId).toBe("departure");
    expect(await api.goDate(SOHO_T.meco1)).toBeNull();
    expect(await api.start("nowhere")).toContain("no chapter");
    api.visit.stop();
    expect(log.filter((x) => x === "leave").length).toBe(1);
  });
  test("asked twice while its data come, it begins once; a render begun meanwhile stops it", async () => {
    let go = () => {};
    let busy: string | null = null;
    const { api, log } = game({ orbit: () => new Promise<void>((r) => (go = r)), refused: () => busy });
    const first = api.start();
    expect(api.state().loading).toBe(true);
    expect(await api.start()).toBeNull();
    go();
    expect(await first).toBeNull();
    expect(api.state().loading).toBe(false);
    expect(log.filter((x) => x === "enter").length).toBe(1);
    expect(log.filter((x) => x === "say").length).toBe(1);
    // (its measurements came by themselves)
    expect(api.state().records).toBe(true);
    api.visit.stop();
    const again = api.start();
    busy = "a render";
    go();
    expect(await again).toBe("a render");
    expect(api.state().on).toBe(false);
    expect(await api.show("mdi")).toBe("a render");
    expect(await api.goDate(Date.UTC(2010, 0, 1))).toBe("a render");
    expect(api.state().on).toBe(false);
    // (under way, a chapter asked is gone to: nothing to refuse)
    busy = null;
    const third = api.start();
    go();
    await third;
    busy = "a render";
    expect(await api.start("sun")).toBeNull();
    expect(api.state().chapterId).toBe("sun");
  });
  test("each card has the place it is seen from", () => {
    for (const c of SOHO_CARDS) expect(SEEN[c.id]?.dist, c.id).toBeGreaterThan(1.5);
  });
  test("refused, it says why and touches nothing; its model missing, it begins all the same", async () => {
    const no = game({ refused: () => "a render" });
    expect(await no.api.start()).toBe("a render");
    expect(no.log).toEqual([]);
    const bare = game({ model: () => Promise.reject(new Error("no mesh")), records: () => Promise.reject(new Error("no records")) });
    expect(await bare.api.start()).toBeNull();
    expect(bare.api.state().on).toBe(true);
  });
  test("from the probe to its rocket and back, the eye where each is seen, at once", async () => {
    let looks = 0;
    const { api } = game({ look: () => looks++ });
    await api.start("probe");
    await api.goDate(Date.UTC(2010, 0, 1));
    const before = looks;
    expect(await api.goDate(LAUNCH_MS - 60e3)).toBeNull();
    // (shown on its new date without waiting for a frame)
    expect(looks).toBe(before + 1);
    expect(api.visit.free.dist).toBeGreaterThan(60);
    api.visit.turn(0, 0, 1.5);
    const mine = api.visit.free.dist;
    expect(mine).toBeGreaterThan(90);
    expect(await api.goDate(Date.UTC(2013, 10, 28))).toBeNull();
    expect(api.visit.free.dist).toBe(11);
  });
  test("a touch is not a drag; a drag takes the camera as the shot showed it, its parts still apart", async () => {
    const { api } = game({ speaking: () => true });
    const k = CHAPTERS.findIndex((c) => c.shots.some((s) => s.explode && s.explode[1] > 0));
    const n = CHAPTERS[k]!.shots.findIndex((s) => s.explode && s.explode[1] > 0);
    await api.start(CHAPTERS[k]!.id);
    for (let i = 0; i < n; i++) api.visit.next();
    const s = CHAPTERS[k]!.shots[n]!;
    api.visit.tick(s.d);
    expect(api.visit.shownExplode).toBeCloseTo(s.explode![1], 5);
    api.visit.turn(0.05, 0.05);
    expect(api.visit.mode).toBe("guided");
    api.visit.turn(5, 0);
    expect(api.visit.mode).toBe("free");
    expect(api.visit.explode).toBeCloseTo(s.explode![1], 5);
    // (left and begun again: whole)
    api.visit.stop();
    expect(api.visit.shownExplode).toBe(0);
  });
  test("a line longer than its shot: held on its last picture, the clock at its own pace; begun again after three seconds", async () => {
    const paces: number[] = [];
    let speaking = true;
    const { api } = game({ speaking: () => speaking, pace: (p) => paces.push(p) });
    const k = CHAPTERS.findIndex((c) => c.shots[0]!.to);
    const s = CHAPTERS[k]!.shots[0]!;
    await api.start(CHAPTERS[k]!.id);
    paces.length = 0;
    api.visit.tick(s.d);
    expect(paces).toEqual([1]);
    api.visit.tick(1);
    expect(paces).toEqual([1]);
    api.visit.toggle();
    api.visit.toggle();
    expect(paces).toEqual([1, 0, 1]);
    speaking = false;
    api.visit.tick(0);
    expect(api.visit.shot).toBe(1);
    api.visit.tick(4);
    api.visit.prev();
    expect(api.visit.shot).toBe(1);
    api.visit.prev();
    expect(api.visit.shot).toBe(0);
  });
  test("an instrument, a date, what a date had", async () => {
    const { api } = game();
    expect(await api.show("toaster")).toContain("no part");
    expect(await api.show("lasco")).toBeNull();
    expect(api.state().card).toBe("lasco");
    expect(await api.goDate(Date.UTC(1990, 0, 1))).toContain("before its launch");
    expect(await api.goDate(Number.NaN)).toBe("not a date");
    expect(await api.goDate(Date.UTC(2013, 10, 28))).toBeNull();
    expect(await api.sun(Date.UTC(2010, 7, 1), "xray")).toContain("no layer");
    expect(await api.sun(Date.UTC(2010, 7, 1), "c2")).toBeNull();
    expect(api.state().sun).toBe("c2");
    expect(api.state().utc.slice(0, 10)).toBe("2010-08-01");
    expect(await api.sun()).toBeNull();
    const d = await api.at(Date.UTC(2003, 9, 29, 12));
    expect(d.trajectory).toBe("real");
    expect(d.event).toContain("2003-10-28");
    expect(d.cmesSinceLaunch).toBeGreaterThan(8000);
    expect((await api.at(Date.UTC(1990, 0, 1))).trajectory).toBe("none");
  });
});
