import { expect, test } from "bun:test";
import { dvText, fleetRows, orderAsk, orderPlan, proximity, rangeText, spaceTelOf, whereText } from "../src/net/spacefleet";

// PLAN-VAISSEAUX N1: the room's fleet of spacecraft — a pilot's craft heard checked, said; the fleet's rows (us first,
// then the nearest); an order's autopilot by how far; the proximity warning by range and closing.

const T = { vsl: "ranger", body: "earth", alt: 412.3, st: "orbit", dv: 1830, fails: 1, docked: false, o2h: 52.4, bat: 0.81, side: "ours" };

test("a craft heard: checked (a wrong one refused), said where and how it flies", () => {
  expect(spaceTelOf(T)).toEqual(T as never);
  expect(spaceTelOf({ ...T, vsl: "f35" })).toBeNull();
  expect(spaceTelOf({ ...T, body: "<script>" })).toBeNull();
  expect(spaceTelOf({ ...T, bat: 2 })).toBeNull();
  expect(spaceTelOf({ ...T, dv: null, o2h: null, bat: null })?.dv).toBeNull();
  expect(whereText(spaceTelOf(T)!)).toBe("in orbit · the Earth · 412 km");
  expect(whereText(spaceTelOf({ ...T, st: "landed", body: "moon" })!)).toBe("landed · the Moon");
  expect(whereText(spaceTelOf({ ...T, docked: true })!)).toBe("docked · the Earth");
  expect(rangeText(180)).toBe("180 m");
  expect(rangeText(2345)).toBe("2.35 km");
  expect(rangeText(45_000)).toBe("45 km");
  expect(dvText(1830.4)).toBe("1830 m/s");
  expect(dvText(89_809_794)).toBe("89,810 km/s");
  expect(dvText(null)).toBe("∞");
});

test("the fleet's rows: the pilots in spacecraft only, us first, then by distance; their figures said", () => {
  const members = [
    { slot: 0, name: "Ana", colour: "#f00", role: "pilot" },
    { slot: 1, name: "Ben", colour: "#0f0", role: "pilot" },
    { slot: 2, name: "Cal", colour: "#00f", role: "pilot" },
    { slot: 3, name: "Dee", colour: "#ff0", role: "pilot" },
    { slot: 4, name: "Eve", colour: "#0ff", role: "instruments" },
  ];
  const tel = new Map([
    [0, spaceTelOf(T)!],
    [1, spaceTelOf({ ...T, vsl: "endurance", fails: 0 })!],
    [2, spaceTelOf({ ...T, vsl: "lander", body: "moon", alt: 12 })!],
    [4, spaceTelOf(T)!],
  ]);
  const near = new Map([
    [1, { range: 5200, closing: -0.4 }],
    [2, { range: 380, closing: 1.2 }],
  ]);
  const R = fleetRows(members, tel, 1, near);
  expect(R.map((r) => r.name)).toEqual(["Ben", "Cal", "Ana"]);
  expect(R[0]!.me).toBe(true);
  expect(R[0]!.range).toBeNull();
  expect(R[1]).toMatchObject({ craft: "Lander", where: "in orbit · the Moon · 12.0 km", range: 380, closing: 1.2 });
  expect(R[2]).toMatchObject({ dv: "1830 m/s", life: "O₂ 52.4 h · battery 81 %", fails: 1, range: null });
});

test("an order: asked in words; its autopilot within the docking autopilot's reach only", () => {
  expect(orderAsk("dock", "Ana")).toBe("Ana asks you to dock to their craft");
  expect(orderPlan("dock", 800).auto).toBe("dock");
  expect(orderPlan("dock", 12_000).auto).toBeNull();
  expect(orderPlan("hold", 2000).auto).toBe("keep");
  expect(orderPlan("come", null)).toEqual({ auto: null, say: "Their craft targeted: plan the rendezvous (the map)" });
});

test("proximity: near and closing warned, the further and slower a caution, moving apart nothing", () => {
  expect(proximity(150, 1.5)).toBe("warning");
  expect(proximity(800, 20)).toBe("warning");
  expect(proximity(1500, 10)).toBe("caution");
  expect(proximity(150, -2)).toBe("none");
  expect(proximity(5000, 30)).toBe("none");
  expect(proximity(150, 0.5)).toBe("none");
});

test("sharing (N2): the giver keeps his reserve, gives no more than asked; amounts said in their units", async () => {
  const { amountOf, amountText, giveAmount, roomFor } = await import("../src/net/spaceshare");
  expect(giveAmount(2000, 2000, 50)).toBe(50);
  expect(giveAmount(600, 2000, 300)).toBe(100);
  expect(giveAmount(400, 2000, 300)).toBe(0);
  expect(giveAmount(400, 2000, -3)).toBe(0);
  expect(roomFor(10, 60)).toBe(50);
  expect(roomFor(70, 60)).toBe(0);
  expect(amountText("prop", 3240)).toBe("3.2 t of propellant");
  expect(amountText("prop", 420)).toBe("420 kg of propellant");
  expect(amountText("power", 50)).toBe("50 kWh");
  expect(amountText("o2", 4.25)).toBe("4.3 kg of oxygen");
  expect(amountOf(12)).toBe(12);
  expect(amountOf(-1)).toBeNull();
  expect(amountOf("12")).toBeNull();
  expect(amountOf(Number.POSITIVE_INFINITY)).toBeNull();
});

test("the room's board (N4): results checked; each pilot's best per thing flown; a challenge ranked by its result", async () => {
  const { board, refTitle, resultOf, resultText } = await import("../src/net/roomboard");
  const R = (slot: number, name: string, x: Record<string, unknown>, at: number) =>
    resultOf({ kind: "challenge", title: "Défi · X", letter: "A", ...x }, slot, name, at)!;
  expect(resultOf({ kind: "challenge", title: "x", score: 25, letter: "A" }, 0, "A", 0)).toBeNull();
  expect(resultOf({ kind: "hack", title: "x", score: 10, letter: "A" }, 0, "A", 0)).toBeNull();
  expect(resultOf({ kind: "lesson", title: "x", score: 10, letter: "B", ref: "lesson:<b>" }, 0, "A", 0)?.ref).toBeNull();
  const res = [
    R(0, "Ana", { ref: "challenge:dock-clock", score: 15, medal: "silver", metric: { value: 150, text: "2 min 30" } }, 1),
    R(1, "Ben", { ref: "challenge:dock-clock", score: 20, medal: "gold", metric: { value: 95, text: "1 min 35" } }, 2),
    R(0, "Ana", { ref: "challenge:dock-clock", score: 20, medal: "gold", metric: { value: 90, text: "1 min 30" } }, 3),
    R(1, "Ben", { kind: "landing", title: "Landing · Moon", score: 17, letter: "A" }, 4),
  ];
  const B = board(res);
  expect(B.map((s) => s.key)).toEqual(["title:Landing · Moon", "challenge:dock-clock"]);
  expect(B[1]!.title).toBe("Challenge · Docking against the clock");
  expect(B[1]!.rows.map((r) => `${r.rank} ${r.name} ${r.metric?.text}`)).toEqual(["1 Ana 1 min 30", "2 Ben 1 min 35"]);
  expect(resultText(B[1]!.rows[0]!)).toBe("20.0/20 · 🥇 1 min 30");
  expect(refTitle({ ref: "mission:iss", title: "x" })).toBe("Mission · To the ISS");
  expect(refTitle({ ref: "mission:coop-moon", title: "x" })).toBe("Co-op · The Moon together");
});

test("a helicopter's exercise on the board (A6): each name back to its exercise, by its mark; the Shuttle's landing by the marks lost", async () => {
  const { HELI_TASKS } = await import("../src/heli/tasks");
  const { board, heliChallenge, heliOfChallenge, refTitle, resultOf } = await import("../src/net/roomboard");
  for (const x of HELI_TASKS) {
    const ref = `challenge:${heliChallenge(x.id)}`;
    expect(heliOfChallenge(heliChallenge(x.id))).toBe(x.id);
    expect(refTitle({ ref, title: "?" })).toBe(`Helicopter · ${x.title.en}`);
    const heard = resultOf({ kind: "challenge", ref, title: x.title.en, score: 18.4, letter: "A" }, 2, "Ana", 1);
    expect(heard?.ref).toBe(ref);
  }
  for (const id of ["dock-clock", "heli-", "heli-war"]) expect(heliOfChallenge(id)).toBeNull();
  const R = (slot: number, score: number) =>
    resultOf({ kind: "challenge", ref: "challenge:heli-sea", title: "x", score, letter: "B" }, slot, `P${slot}`, slot)!;
  expect(board([R(0, 12), R(1, 18.4), R(2, 15)])[0]!.rows.map((r) => r.slot)).toEqual([1, 2, 0]);
  const { SPACE_CHALLENGES, medalOf, scoreText } = await import("../src/game/spacechallenges");
  const G = SPACE_CHALLENGES.find((x) => x.id === "shuttle-glide")!;
  expect([scoreText(G, 1.8), medalOf(G, 1.8), medalOf(G, 12)]).toEqual(["18.2/20", "gold", null]);
});

test("a visit to the Shuttle (A6): the Ranger's start by hers; docked counts on both sides", async () => {
  const { COOP_MISSIONS, roleMission } = await import("../src/game/coopmissions");
  const M = COOP_MISSIONS.find((m) => m.id === "coop-shuttle")!;
  for (const R of M.roles) {
    expect(roleMission(M, R.id)!.objectives.length).toBe(2);
    if (R.near) expect(M.roles.some((x) => x.id === R.near!.role && x.id !== R.id)).toBe(true);
  }
  expect(M.roles.filter((r) => r.near).map((r) => r.id)).toEqual(["ranger"]);
});

test("co-op missions (N5): each role a mission of its own; won when every role is done, lost when one ends short", async () => {
  const { COOP_MISSIONS, coopVerdict, freeRoles, roleMission } = await import("../src/game/coopmissions");
  const M = COOP_MISSIONS.find((m) => m.id === "coop-moon")!;
  const L = roleMission(M, "lander")!;
  expect(L.id).toBe("coop:coop-moon:lander");
  expect(L.start.vessel).toBe("lander");
  expect(L.budget).toEqual({ timeS: 3600 });
  expect(roleMission(M, "nobody")).toBeNull();
  const st = (slot: number | null, i: number, n: number, ended = false, ok = false) => ({ slot, i, n, ended, ok });
  expect(
    coopVerdict(
      new Map([
        ["a", st(0, 1, 2)],
        ["b", st(1, 2, 2, true, true)],
      ]),
    ),
  ).toBe("on");
  expect(
    coopVerdict(
      new Map([
        ["a", st(0, 2, 2, true, true)],
        ["b", st(1, 2, 2, true, true)],
      ]),
    ),
  ).toBe("won");
  expect(
    coopVerdict(
      new Map([
        ["a", st(0, 1, 2, true, false)],
        ["b", st(1, 2, 2, true, true)],
      ]),
    ),
  ).toBe("lost");
  expect(
    freeRoles(
      new Map([
        ["a", st(null, 0, 2)],
        ["b", st(1, 0, 2)],
        ["c", st(null, 2, 2, true, true)],
      ]),
    ),
  ).toEqual(["a"]);
});

test("the crew's map (N6): the room's other craft read bounded, their colour checked", async () => {
  const { readSpace, SPACE_BOUNDS } = await import("../src/net/instruments-space");
  const others = Array.from({ length: 12 }, (_, i) => ({
    name: `P${i}`,
    colour: i === 1 ? "red;x" : "#7fd4ff",
    vessel: "Ranger",
    r: [6771, i, 0],
  }));
  const S = readSpace({ others: [...others, { name: "bad", r: [1, 2] }] });
  expect(S.others!.length).toBe(SPACE_BOUNDS.others);
  expect(S.others![0]).toEqual({ name: "P0", colour: "#7fd4ff", vessel: "Ranger", r: [6771, 0, 0] });
  expect(S.others![1]!.colour).toBe("#cccccc");
});
