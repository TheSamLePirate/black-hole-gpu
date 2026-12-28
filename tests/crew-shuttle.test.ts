// The Space Shuttle at the crew (docs/PLAN-CREW-TOUS-APPAREILS.md L3): its orders carried out by the real executor on the real controllers —
// each « ✓ » only when it is done, each refusal the game's own —, and what its console then reads and draws: on its pad, climbing, in orbit
// under Hubble, gliding to its runway; the autopilot's card beside.
import { afterEach, expect, setDefaultTimeout, test } from "bun:test";
import type { CameraController } from "../src/controls";
import { gameTools } from "../src/ai/game-tools";
import { part } from "../src/crew/craft/shuttle";
import { drawGuide, ticks } from "../src/crew/draw/guide";
import { flow } from "../src/crew/draw/gauges";
import { Pen } from "../src/crew/draw/kit";
import type { Scene } from "../src/crew/draw/scene";
import { type CrewLang, setLang } from "../src/crew/lang";
import type { CrewView } from "../src/crew/profile";
import { unitsOf } from "../src/crew/units";
import { rangerStatus } from "../src/game/status";
import { ACTS, type CrewAck, readCrewCmd, sayOf } from "../src/net/crewcmd";
import { STS_ACTS } from "../src/net/crewcmd-shuttle";
import { type InstrumentSnapshot, readInstruments } from "../src/net/instruments";
import { CrewExec, RUN } from "../src/ui/crew-exec";
import { crewShuttle, STS_RUN, STS_SWITCHES } from "../src/ui/crew-exec-shuttle";
import { crewFamilies, crewSnapshot, fitSnapshot } from "../src/ui/crew-feed";
import { launched } from "./helpers/climb";
import { flight, resetFlights } from "./helpers/flight";
import { glideFrom } from "./helpers/glide";
import { shuttleByHubble } from "./helpers/hubble";
import { ourGroundPose } from "../src/game/place";

setDefaultTimeout(300_000);
afterEach(() => {
  resetFlights();
  setLang("en");
});

/** what the console receives: made, fitted under the room's limit, sent as JSON, read back */
function sent(c: CameraController): InstrumentSnapshot {
  const info = c.flightInfo();
  const raw = JSON.stringify(fitSnapshot(crewSnapshot(c, info, rangerStatus(c.s, c, info, c.nowTime()), c.nowTime(), true)).data);
  expect(raw.length).toBeLessThan(16_384);
  return readInstruments(JSON.parse(raw))!;
}
function crew(c: CameraController) {
  const tools = gameTools({
    ...{ settings: c.s, camera: c, tools: {}, log: () => [], autoWhy: () => "" },
    ...{ pilotAuto: () => "", pilotHold: () => {}, releaseControls: () => void c.releaseFlight(), key: () => {} },
    // (the one setting an order changes here: « set_settings » is the page's)
  } as never).map((x) =>
    x.name === "set_settings"
      ? {
          ...x,
          run: async (a: Record<string, unknown>) => {
            for (const { key, value } of a.changes as { key: string; value: string }[])
              (c.s as unknown as Record<string, unknown>)[key] = value === "true";
            return {};
          },
        }
      : x,
  );
  const acks: CrewAck[] = [];
  const net = {
    room: { slot: 0, role: "pilot", members: [{ slot: 2, role: "instruments", name: "Ann" }] },
    event: (e: CrewAck & { kind: string }) => void (e.kind === "crew-ack" && acks.push(e)),
  };
  const exec = new CrewExec({
    ...{ camera: c, settings: c.s, tools: () => tools as never, toast: () => {}, nameOf: () => "Ann" },
    families: () => crewFamilies(c),
  });
  let n = 0;
  const order = async (act: string, args: Record<string, unknown> = {}, lang = "en") => {
    // (at a person's pace: four a second — net/crewcmd.ts)
    await Bun.sleep(255);
    await exec.handle(net as never, 2, { kind: "crew-cmd", v: 1, id: `s${n++}`, to: 0, act, args, lang });
    return acks.at(-1)!;
  };
  const yes = async (act: string, args: Record<string, unknown> = {}) => {
    const r = await order(act, args);
    if (!r.ok) throw new Error(`${act} ${JSON.stringify(args)}: ${r.msg}`);
    return r;
  };
  const no = async (act: string, args: Record<string, unknown> = {}) => {
    const r = await order(act, args);
    expect([act, args, r.ok]).toEqual([act, args, false]);
    expect(r.msg.length).toBeGreaterThan(5);
    return r.msg;
  };
  return { order, yes, no };
}
/** the words a view writes, in a language; a figure that is not one is a fault */
function words(s: InstrumentSnapshot, l: CrewLang, view: CrewView, w = 1100, hgt = 700) {
  setLang(l);
  const out: string[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (t, k) => {
      if (k === "fillText") return (x: string) => out.push(x);
      if (k === "measureText") return (x: string) => ({ width: x.length * 7 });
      if (k === "createLinearGradient" || k === "createRadialGradient") return () => ({ addColorStop() {} });
      return k in t ? t[k as string] : () => {};
    },
    set: (t, k, v) => ((t[k as string] = v), true),
  });
  const sc = { snap: s, u: unitsOf("metric"), s: { hdg: 0 }, now: 0, own: null } as unknown as Scene;
  const r = { x: 0, y: 0, w, h: Math.max(hgt, part.tall?.[view]?.(w, sc) ?? 0) };
  if (view === "guide") drawGuide(new Pen(ctx as never), r, sc);
  else part.views![view]!(new Pen(ctx as never), r, sc);
  for (const x of out) expect(x).not.toMatch(/NaN|undefined|null|Infinity|\[object/);
  return out;
}

test("the catalogue: every order of the Shuttle's said both ways, taken by its schema, carried out; none of a stick", () => {
  for (const k of Object.keys(STS_ACTS)) {
    expect(ACTS[k as keyof typeof ACTS].fam).toBe("shuttle");
    expect(STS_RUN[k as keyof typeof STS_RUN]).toBe(RUN[k as keyof typeof RUN]);
    expect(k).not.toMatch(/\.(pitch|roll|yaw|stick)/i);
  }
  const cmd = (act: string, args: Record<string, unknown>) => readCrewCmd({ kind: "crew-cmd", v: 1, id: "a", to: 0, act, args });
  expect(cmd("sts.pad", { do: "start", from: 120 })).toMatchObject({ ok: true, cmd: { act: "sts.pad" } });
  expect(JSON.stringify(cmd("sts.pad", { do: "explode" }))).toMatch(/error/);
  expect(JSON.stringify(cmd("sts.lever", { at: 3 }))).toMatch(/error/);
  const say = sayOf("sts.pad", { do: "start", from: 120 }, unitsOf("metric"));
  expect(say).toEqual({ fr: "compte à rebours lancé (T−2:00)", en: "count started (T−2:00)" });
});

test("another craft: every order of the Shuttle's refused, nothing touched", async () => {
  const { c } = flight(ourGroundPose("earth", 34.905, -117.884, 0), false, "f35");
  const { no } = crew(c);
  await no("sts.bay", { open: true });
  expect(c.shuttleBay).toBe(false);
  expect(sent(c).sts).toBeUndefined();
  expect(crewShuttle(c).sw).toEqual({});
});

test("from the pad to the climb: set down, its count, its engines, an abort — ordered, then read on the console", async () => {
  const w = launched();
  const { c } = w;
  const { yes, no } = crew(c);
  await yes("sts.pad", { do: "place", pad: "lc39b" });
  w.fly(0.2);
  let s = sent(c);
  expect(s.sts?.phase).toBe("pad");
  expect(s.sts?.pad?.n).toBe(2);
  expect(s.sts?.pad?.t).toBeNull();
  await no("sts.pad", { do: "resume" });
  await yes("sts.pad", { do: "lights-on" });
  await yes("sts.pad", { do: "rss-open" });
  await yes("sts.pad", { do: "start", from: 31 });
  await yes("sts.pad", { do: "hold" });
  s = sent(c);
  expect(s.sts?.pad?.running).toBe(false);
  expect(s.sts!.pad!.t!).toBeLessThan(-29);
  expect(words(s, "fr", "launch").join(" ")).toMatch(/T−0:3\d/);
  expect(words(s, "fr", "launch")).toContain("COMPTE SUSPENDU");
  expect(words(s, "en", "launch")).toContain("COUNT HELD");
  await no("sts.climb", { do: "engineOut" });
  await no("sts.abort", { mode: "tal" });
  await no("sts.rms", { do: "deploy" });
  await no("sts.bail", { confirm: true });
  await yes("sts.pad", { do: "resume" });
  // (off its pad)
  await w.on(80, () => (c.ascent?.t ?? -1) >= 30);
  s = sent(c);
  expect(s.sts?.asc?.stage).toBe("boosters");
  expect(s.sts!.asc!.h).toBeGreaterThan(2000);
  expect(s.sts!.asc!.h).toBeWithin(c.ascentNow()!.height - 2, c.ascentNow()!.height + 2);
  expect(s.guide?.graph?.kind).toBe("climb");
  const fr = words(s, "fr", "launch");
  expect(fr).toContain("BOOSTERS");
  expect(fr.join(" ")).toMatch(/T\+0:3\d/);
  await no("sts.climb", { do: "srb" });
  // (its lever: the climb's power by hand, then the computers')
  await yes("sts.lever", { at: 1 });
  expect(sent(c).sts?.lever).toBe(1);
  await yes("sts.lever");
  await yes("sts.climb", { do: "engineOut" });
  expect(sent(c).sts?.asc?.lost).toHaveLength(1);
  // (the boosters gone: the abort its crew chooses)
  await w.on(160, () => c.ascentNow()?.stage === "engines");
  await yes("sts.abort", { mode: "rtls" });
  s = sent(c);
  expect(s.sts?.asc?.abort).toBe("rtls");
  expect(words(s, "en", "launch").join(" ")).toMatch(/RTLS abort: back to Kennedy/);
});

test("in orbit under Hubble: its propulsion, its autopilot's buttons, its arm, its television, its switches", async () => {
  const H = shuttleByHubble();
  const { c } = H;
  H.step(1 / 30);
  const { yes, no, order } = crew(c);
  let s = sent(c);
  expect(s.sts?.arm?.load).toBe("free");
  expect(s.sts!.arm!.hub!.d).toBeWithin(10, 40);
  expect(s.sts?.plans).toContain("hubble");
  for (const v of ["arm", "eecom", "entry", "launch"] as const)
    for (const [w, hh] of [
      [1100, 700],
      [360, 420],
    ] as const) {
      expect(words(s, "fr", v, w, hh).length).toBeGreaterThan(8);
      words(s, "en", v, w, hh);
    }
  await yes("sts.engines", { use: "left" });
  await yes("sts.oms", { side: "right", on: false });
  for (const b of ["b", "vern", "lowz", "inrtl", "lvlh", "yaw-pulse", "x-pulse", "free", "a", "pri", "normz", "yaw-disc"])
    await yes("sts.dap", { b });
  s = sent(c);
  expect(s.sts?.prop).toMatchObject({ engines: "left", set: "A", jets: "pri", z: "norm" });
  expect(s.sts?.prop?.armed[1]).toBe(false);
  await yes("sts.tv", { n: 2, cam: "elbow" });
  await yes("sts.sight", { at: "aft" });
  await yes("sts.sight", { at: "off" });
  await no("sts.tv", { n: 2, cam: "attic" });
  expect(sent(c).sts?.tv[1]).toBe("elbow");
  // the arm: out, stopped; an order it cannot follow says why
  await no("sts.rms", { do: "release" });
  await no("sts.rms", { do: "point" });
  await no("sts.rms", { do: "deploy" });
  await yes("sts.rms", { do: "stow" });
  H.step(1);
  s = sent(c);
  expect(s.sts?.arm?.task).toBe("stow");
  expect(words(s, "fr", "arm")).toContain("RANGEMENT");
  await yes("sts.rms", { do: "halt" });
  expect(sent(c).sts?.arm?.task).toBe("");
  // (asked twice, a switch is not flipped back)
  await yes("sts.rms", { do: "power", on: true });
  await yes("sts.rms", { do: "power", on: true });
  expect(c.arm.state.power).toBe(true);
  // its systems
  const id = STS_SWITCHES[0];
  await yes("sts.switch", { id, at: 1 });
  expect(crewShuttle(c).sw[id]).toBe(1);
  expect(Object.keys(crewShuttle(c).sw)).toHaveLength(STS_SWITCHES.length);
  await no("sts.switch", { id: "no/such", at: 1 });
  await no("sts.switch", { id: "constructor", at: 1 });
  await yes("sts.engineer", { on: false });
  expect(sent(c).sts?.sys?.engineer).toBe(false);
  await yes("sts.engineer", { on: true });
  await yes("sts.halon", { bay: 2 });
  await no("sts.halon", { bay: 2 });
  await yes("sts.fwd", { do: "off" });
  await no("sts.chute");
  await no("sts.bail", { confirm: false });
  // by itself: begun; the same asked again goes on; stopped
  await yes("sts.self", { plan: "hubble" });
  await yes("sts.self", { plan: "hubble" });
  s = sent(c);
  expect(s.sts?.self?.plan).toBe("hubble");
  expect(s.sts!.self!.say.fr).not.toBe("");
  await yes("sts.self", { plan: "stop" });
  expect(sent(c).sts?.self).toBeNull();
  // (the refusal in the console's language)
  const r = await order("sts.chute", {}, "fr");
  expect(r.msg).toMatch(/arachute/);
});

test("gliding home: how far its runway, off its axis, its energy, its brake — the approach's own figures", async () => {
  const g = glideFrom({ alongKm: -40, acrossKm: 3, hKm: 14, speed: 260, vs: -60, psiDeg: 0 }, "shuttle");
  const c = g.c;
  g.fly(4);
  const s = sent(c);
  const E = s.sts?.ent;
  expect(E?.site).toMatch(/Edwards/);
  expect(E?.along).toBeLessThan(-20_000);
  expect(E!.along!).toBeWithin(c.entryInfo()!.app!.along - 1, c.entryInfo()!.app!.along + 1);
  expect(E!.range!).toBeWithin(30_000, 50_000);
  const fr = words(s, "fr", "entry");
  expect(fr).toContain("PLANÉ VERS LA PISTE");
  expect(fr.join(" ")).toMatch(/Avant le seuil/);
  expect(words(s, "en", "guide").length).toBeGreaterThan(6);
  const { yes, no } = crew(c);
  await yes("sts.lever", { at: 0.4 });
  expect(sent(c).sts?.lever).toBe(0.4);
  await yes("sts.entryJets", { on: false });
  await no("sts.bay", { open: true });
  expect(c.shuttleBay).toBe(false);
});

test("the pages' own reckoning: the axes' round marks, the cards' places in every width", () => {
  expect(ticks(0, 100, 5)).toEqual([0, 20, 40, 60, 80, 100]);
  expect(ticks(-3, 3, 3)).toEqual([-2, 0, 2]);
  expect(ticks(5, 5)).toEqual([]);
  expect(ticks(0, Number.POSITIVE_INFINITY)).toEqual([]);
  const cards = [1, 2, 1, 1, 1].map((span) => ({ title: "", h: 100, span, draw() {} }));
  for (const w of [320, 500, 800, 1200]) {
    const F = flow(w, cards, 300);
    expect(F.h).toBeGreaterThanOrEqual(300);
    F.at.forEach((a, i) => {
      expect(a.x).toBeGreaterThanOrEqual(0);
      expect(a.x + a.w).toBeLessThanOrEqual(w + 1e-6);
      expect(a.y + a.h).toBeLessThanOrEqual(F.h + 1e-6);
      // (none over another)
      for (const b of F.at.slice(i + 1))
        expect(a.x + a.w <= b.x + 1e-6 || b.x + b.w <= a.x + 1e-6 || a.y + a.h <= b.y + 1e-6 || b.y + b.h <= a.y + 1e-6).toBe(true);
    });
  }
});
