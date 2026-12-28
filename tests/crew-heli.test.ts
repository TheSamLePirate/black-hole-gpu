// The crew's orders to a helicopter (docs/PLAN-CREW-TOUS-APPAREILS.md L2), carried out by the real executor and the real game tool on the
// real controller: each answered « ✓ » only when it is done, each refusal the game's own and nothing changed.
import { afterEach, beforeEach, expect, setDefaultTimeout, test } from "bun:test";
import { gameTools } from "../src/ai/game-tools";
import { ourGroundPose } from "../src/game/place";
import { heliApi } from "../src/heli/api";
import { ACTS, type CrewAck, readCrewCmd, sayOf } from "../src/net/crewcmd";
import { HELI_ACTS } from "../src/net/crewcmd-heli";
import { setGroundRelief } from "../src/system/our-surface";
import { CrewExec, RUN } from "../src/ui/crew-exec";
import { crewHeli, HELI_RUN } from "../src/ui/crew-exec-heli";
import { crewFamilies } from "../src/ui/crew-feed";
import { flight, resetFlights, type Run } from "./helpers/flight";

setDefaultTimeout(60_000);
const EDW = { lat: 34.905, lon: -117.884 };
let run: Run;
beforeEach(() => {
  resetFlights();
  setGroundRelief("earth", () => 702);
  run = flight(ourGroundPose("earth", EDW.lat, EDW.lon, 0), false, "f35");
  run.fly(0.3);
});
afterEach(() => {
  setGroundRelief("earth", null);
  resetFlights();
});

/** Ann's console and the pilot's executor: an order in, its answer out */
function crew() {
  const c = run.c;
  const heli = heliApi(c);
  const tools = gameTools({
    ...{ settings: c.s, camera: c, tools: {}, log: () => [], autoWhy: () => "", heli },
    ...{ pilotAuto: () => "", pilotHold: () => {}, releaseControls: () => void c.releaseFlight(), key: () => {} },
  } as never);
  const acks: CrewAck[] = [];
  const net = {
    room: { slot: 0, role: "pilot", members: [{ slot: 2, role: "instruments", name: "Ann" }] },
    event: (e: CrewAck & { kind: string }) => void (e.kind === "crew-ack" && acks.push(e)),
  };
  const exec = new CrewExec({
    ...{ camera: c, settings: c.s, tools: () => tools, toast: () => {}, nameOf: () => "Ann" },
    families: () => crewFamilies(c),
  });
  let n = 0;
  const order = async (act: string, args: Record<string, unknown> = {}, lang = "en") => {
    // (at a person's pace: the gate gives back an order each quarter second of the wall's clock)
    await Bun.sleep(130);
    await exec.handle(net as never, 2, { kind: "crew-cmd", v: 1, id: `h${n++}`, to: 0, act, args, lang });
    return acks.at(-1)!;
  };
  return { heli, order, now: () => c.heliNow()! };
}
const aloft = (h: ReturnType<typeof heliApi>, kind: "h145" | "ec130" = "h145", speed = 0, up = 60) => {
  h.fly(kind);
  h.air({ ...EDW, h: 702 + up, hdg: 90, speed });
  run.fly(1);
};

test("its catalogue: every act has its way of being done, its words both ways, bounded arguments — and never a stick", () => {
  expect(Object.keys(HELI_RUN).sort()).toEqual(Object.keys(HELI_ACTS).sort());
  for (const k of Object.keys(HELI_ACTS)) {
    expect(ACTS[k as keyof typeof ACTS]).toBeDefined();
    const w = sayOf(k as keyof typeof ACTS, {});
    expect(w.fr.length * w.en.length).toBeGreaterThan(0);
  }
  const ok = (act: string, args: Record<string, unknown>) => readCrewCmd({ v: 1, id: "a", to: 0, act, args }).ok;
  expect(ok("heli.ap", { ias: 40 })).toBe(true);
  expect(ok("heli.ap", { ias: 400 })).toBe(false);
  expect(ok("heli.line", { do: "cut" })).toBe(true);
  expect(ok("heli.line", { do: "swing" })).toBe(false);
  expect(ok("heli.go", { lat: 45 })).toBe(false);
  expect(Object.keys(HELI_ACTS).join(" ")).not.toMatch(/stick|cyclic|collective|pedal|lever/);
});

test("its autopilot: each axis held as asked, let go alone; all as now, twice the same; let go", async () => {
  const { heli, order, now } = crew();
  aloft(heli, "h145", 40, 300);
  expect(await order("heli.ap", { hdg: 180 })).toMatchObject({ ok: true });
  expect(now().ap!.hdg!).toBeCloseTo(180, 0);
  expect(await order("heli.ap", { ias: 35 })).toMatchObject({ ok: true });
  expect(await order("heli.ap", { alt: 1100 })).toMatchObject({ ok: true });
  expect(now().ap).toMatchObject({ ias: 35 });
  expect(now().ap!.alt!).toBeCloseTo(1100, 0);
  run.fly(20);
  expect(Math.abs(((now().heading - 180 + 540) % 360) - 180)).toBeLessThan(8);
  expect(await order("heli.ap", { free: "hdg" })).toMatchObject({ ok: true });
  expect(now().ap!.hdg).toBeNull();
  expect(now().ap!.ias).toBe(35);
  for (let k = 0; k < 2; k++) {
    expect(await order("heli.ap", { now: true })).toMatchObject({ ok: true });
    expect(now().ap!.hdg).not.toBeNull();
  }
  expect(await order("heli.fly", { to: "stop" })).toMatchObject({ ok: true });
  expect(now().ap).toBeNull();
});

test("on the ground its autopilot holds nothing: refused, said why in the console's language", async () => {
  const { heli, order, now } = crew();
  heli.fly("h145");
  run.fly(1);
  const a = await order("heli.ap", { hdg: 180 }, "fr");
  expect(a.ok).toBe(false);
  expect(a.msg).toMatch(/vol/i);
  expect(now().ap).toBeNull();
  // (nor a flight plan it has not, nor a ship)
  expect((await order("heli.fly", { to: "plan" })).ok).toBe(false);
  expect((await order("heli.fly", { to: "ship" })).ok).toBe(false);
  expect(now().go).toBeNull();
});

test("it flies itself: up to a hover, to a place, round one, steadied, home", async () => {
  const { heli, order, now } = crew();
  heli.fly("ec130");
  run.fly(1);
  expect(await order("heli.fly", { to: "takeoff" })).toMatchObject({ ok: true });
  run.fly(25);
  expect(now().agl).toBeGreaterThan(3);
  expect(await order("heli.go", { lat: 34.92, lon: -117.87, name: "North", land: true })).toMatchObject({ ok: true });
  expect(now().go).toMatchObject({ name: "North", land: true });
  expect(await order("heli.tour", { r: 300, left: true })).toMatchObject({ ok: true });
  expect(now().tour!.r).toBe(300);
  expect(now().go).toBeNull();
  expect(await order("heli.tour", { off: true })).toMatchObject({ ok: true });
  expect(await order("heli.fly", { to: "recover" })).toMatchObject({ ok: true });
  expect(await order("heli.fly", { to: "home" })).toMatchObject({ ok: true });
  expect(await order("heli.release")).toMatchObject({ ok: true });
  expect(now().go).toBeNull();
});

test("its hoist: the rescuer down, stopped, up; the cable cut; the EC130 has none", async () => {
  const { heli, order, now } = crew();
  aloft(heli, "h145", 0, 25);
  expect((await order("heli.line", { do: "stop" })).ok).toBe(false);
  expect(await order("heli.line", { do: "out" })).toMatchObject({ ok: true });
  run.fly(4);
  expect(now().line!.length).toBeGreaterThan(1);
  expect(await order("heli.line", { do: "stop" })).toMatchObject({ ok: true });
  const L = now().line!.length;
  run.fly(2);
  expect(now().line!.length).toBeCloseTo(L, 0);
  expect(await order("heli.line", { do: "in" })).toMatchObject({ ok: true });
  run.fly(1);
  expect(await order("heli.line", { do: "cut" })).toMatchObject({ ok: true });
  expect((await order("heli.line", { do: "out" })).ok).toBe(false);
});
test("the EC130: no hoist, one engine — asked for more, refused", async () => {
  const { heli, order } = crew();
  aloft(heli, "ec130", 0, 25);
  expect((await order("heli.line", { do: "out" })).ok).toBe(false);
  expect((await order("heli.engine", { n: 2, on: false })).ok).toBe(false);
  expect((await order("heli.fire", { n: 2, do: "cut" })).ok).toBe(false);
});

test("its hook, its light, its doors, its floats, its help, its protections", async () => {
  const { heli, order, now } = crew();
  aloft(heli, "h145", 0, 10);
  run.fly(3);
  expect(await order("heli.line", { do: "crate" })).toMatchObject({ ok: true });
  expect(await order("heli.line", { do: "drop" })).toMatchObject({ ok: true });
  for (const on of [true, true, false]) {
    expect(await order("heli.light", { on })).toMatchObject({ ok: true });
    expect(now().search).toBe(on);
  }
  expect(await order("heli.doors", { open: true })).toMatchObject({ ok: true });
  expect((await order("heli.floats", { do: "out" })).ok).toBe(false);
  expect(await order("heli.floats", { do: "arm" })).toMatchObject({ ok: true });
  expect(now().armed).toBe(true);
  expect(await order("heli.floats", { do: "out" })).toMatchObject({ ok: true });
  for (const mode of ["att", "sas", "gtc"]) {
    expect(await order("heli.mode", { mode })).toMatchObject({ ok: true });
    expect(now().mode as string).toBe(mode);
  }
  expect(await order("heli.guard", { on: false })).toMatchObject({ ok: true });
  expect(now().guard).toBe(false);
  expect(await order("heli.guard", { on: true })).toMatchObject({ ok: true });
});

test("its engines, its fire handles, its bottles, its switches", async () => {
  const { heli, order, now } = crew();
  heli.fly("h145");
  run.fly(1);
  expect(await order("heli.engine", { n: 1, on: false })).toMatchObject({ ok: true });
  run.fly(1);
  expect(now().engines).toEqual([false, true]);
  expect(await order("heli.engine", { n: 1, on: true })).toMatchObject({ ok: true });
  // (a bottle before its handle: refused; the handle twice: cut, not open again)
  expect((await order("heli.fire", { n: 2, do: "bottle" })).ok).toBe(false);
  for (let k = 0; k < 2; k++) expect(await order("heli.fire", { n: 2, do: "cut" })).toMatchObject({ ok: true });
  expect(run.c.heliRun!.sys.emer[1]).toBe(true);
  expect(await order("heli.fire", { n: 2, do: "bottle" })).toMatchObject({ ok: true });
  expect(await order("heli.fire", { n: 2, do: "open" })).toMatchObject({ ok: true });
  expect(run.c.heliRun!.sys.emer[1]).toBe(false);
  const told = crewHeli(run.c);
  expect(told.switches.length).toBeGreaterThan(20);
  const s = told.switches.find((x) => x.id === "beacon")!;
  expect(s.l.fr).not.toBe(s.l.en);
  expect(await order("heli.switch", { id: "beacon", at: s.at ? 0 : 1 })).toMatchObject({ ok: true });
  expect(crewHeli(run.c).switches.find((x) => x.id === "beacon")!.at).toBe(s.at ? 0 : 1);
  expect((await order("heli.switch", { id: "ejector", at: 1 })).ok).toBe(false);
});

test("its school: the lessons told in both languages, one flown and left; a rescue refused to the EC130", async () => {
  const { heli, order, now } = crew();
  heli.fly("h145");
  run.fly(1);
  const told = crewHeli(run.c);
  const lesson = told.tasks.find((x) => x.kind === "lesson")!;
  const rescue = told.tasks.find((x) => x.kind === "rescue")!;
  expect(lesson.l.fr).not.toBe(lesson.l.en);
  expect(JSON.stringify(told).length).toBeLessThan(15_000);
  expect(await order("heli.task", { id: lesson.id })).toMatchObject({ ok: true });
  expect(now().task!.id).toBe(lesson.id as never);
  expect(await order("heli.taskStop")).toMatchObject({ ok: true });
  expect(now().task).toBeNull();
  expect((await order("heli.task", { id: "moonwalk" })).ok).toBe(false);
  heli.fly("ec130");
  run.fly(1);
  expect((await order("heli.task", { id: rescue.id })).ok).toBe(false);
});

test("witness: an order answered by its words alone would lie — a cable's cut refused by the game, said « ✓ » without the judge", async () => {
  const { heli, order } = crew();
  aloft(heli, "h145", 0, 25);
  const was = RUN["heli.line"];
  RUN["heli.line"] = (_a, x) => x.tool("helicopter", { action: "hoist", order: "cut" });
  try {
    expect((await order("heli.line", { do: "cut" })).ok).toBe(true);
  } finally {
    RUN["heli.line"] = was;
  }
  expect((await order("heli.line", { do: "cut" })).ok).toBe(false);
});
