import { afterAll, afterEach, beforeEach, describe, expect, setDefaultTimeout, test } from "bun:test";
import { checkShuttle } from "../src/controller/craftsave";
import { fleet } from "../src/fleet";
import { ourGroundPose, ourOrbitPose } from "../src/game/place";
import { heliApi } from "../src/heli/api";
import { runBot } from "../src/net/bot";
import { EVENT_MAX, NetClient } from "../src/net/client";
import type { NetEvent } from "../src/net/proto";
import { setGroundRelief } from "../src/system/our-surface";
import { M_SECONDS } from "../src/units";
import { flight, resetFlights } from "./helpers/flight";
import { page, pilotSession, startRooms, until } from "./verify/room-world";

// PLAN-RESEAU-APPAREILS A5, on the real room server and the real session: the Space Shuttle handed over with all that is hers — her bay open,
// her arm out with Hubble on its berth, her tanks —, in one event the server lets through; an older page's, without it, still taken. What a
// helicopter, a drone and the Shuttle answer when asked to keep a place on a wing, or to go beside one who flies too fast for them.
setDefaultTimeout(60_000);
const { url, stop } = startRooms("helm");
afterAll(stop);
beforeEach(resetFlights);
afterEach(() => {
  setGroundRelief("earth", null);
  resetFlights();
});

let devices = 0;
const client = (name: string) => new NetClient({ url, build: "test", id: { device: `helm-${++devices}`, name, colour: "#ff8800" } });
const orbit = () => ourOrbitPose({ body: "earth", altKm: 400, inc: 28.5 }, 0);
interface Inside {
  handOver(slot: number): string;
  takeHelm(from: number, x: unknown): string;
}

describe("the Shuttle handed over", () => {
  test("her bay, her arm and what it holds, her tanks with her; an older page's: as before", async () => {
    const run = flight(orbit(), false, "shuttle");
    const net = client("Ana");
    await net.create("HELM", run.c.nowTime() * M_SECONDS);
    const ns = pilotSession(run, net);
    const { c } = run;
    c.shuttleBay = true;
    Object.assign(c.arm.state, { out: 1, q: [-60, 70, -65, 10, 20, 0], load: "berth" });
    for (const k of Object.keys(fleet.shuttle.kg) as (keyof typeof fleet.shuttle.kg)[]) fleet.shuttle.kg[k] *= 0.4;
    const kg = { ...fleet.shuttle.kg };
    const sent: NetEvent[] = [];
    const real = net.event.bind(net);
    net.event = (e) => (sent.push(JSON.parse(JSON.stringify(e))), real(e));
    expect((ns as unknown as Inside).handOver(5)).toContain("Controls handed");
    const ev = sent.find((e) => e.kind === "helm") as unknown as { st: { shuttle: Parameters<typeof checkShuttle>[0] } };
    const size = JSON.stringify(ev).length;
    console.log(`  the event: ${size} characters`);
    expect(size).toBeLessThan(EVENT_MAX - 1000);
    expect(checkShuttle(ev.st.shuttle)).toBe(true);
    net.close();

    // ---- the one who rode with her, in a Ranger until now
    for (const [st, all] of [
      [ev.st, true],
      [{ ...ev.st, shuttle: undefined }, false],
      [{ ...ev.st, shuttle: { ...ev.st.shuttle, engines: "none" } }, false],
    ] as const) {
      resetFlights();
      const his = flight(orbit(), false, "ranger");
      // (his world's own Shuttle, coasting somewhere, as every page's)
      fleet.setFree("shuttle", his.c.activePoseNow()!, his.c.nowTime());
      const other = client("Ben");
      await other.create("HELM2", 0);
      const bs = pilotSession(his, other);
      (bs as unknown as { d: { tools: unknown } }).d.tools = {
        placings: 0,
        set: (k: string, v: never) => {
          (his.c.s as unknown as Record<string, unknown>)[k] = v;
          his.c.switchVessel(his.c.s.vessel);
        },
        // (as the game's placing: a flight begun anew)
        placeAt: () => his.c.newFlight(),
      };
      expect((bs as unknown as Inside).takeHelm(1, st)).toContain("You have the controls");
      expect(fleet.active).toBe("shuttle");
      expect(his.c.shuttleBay).toBe(all);
      expect(his.c.arm.state.load).toBe(all ? "berth" : "none");
      if (all) {
        expect(his.c.arm.state.q[1]).toBe(70);
        expect(fleet.shuttle.kg).toEqual(kg);
      }
      await Bun.sleep(300);
      expect(his.c.shuttleBay).toBe(all);
      other.close();
    }
  });
});

describe("the Shuttle left in a room, taken back", () => {
  /** a browser's storage stood in for */
  const G = globalThis as { localStorage?: unknown };
  const had = G.localStorage;
  const kept = new Map<string, string>();
  beforeEach(() => {
    kept.clear();
    G.localStorage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) };
  });
  afterEach(() => {
    G.localStorage = had;
  });
  const KEY = "net.shuttles";

  /** her bay open, her arm out, Hubble berthed, two fifths of her tanks, told to the room; left; a flight anew elsewhere; back in the room */
  const back = async (between: (code: string) => void = () => {}) => {
    const run = flight(orbit(), false, "shuttle");
    const { c } = run;
    const net = client("Ana");
    const { code } = await net.create("KEPT", c.nowTime() * M_SECONDS);
    const ns = pilotSession(run, net);
    c.shuttleBay = true;
    Object.assign(c.arm.state, { out: 1, q: [-60, 70, -65, 10, 20, 0], load: "berth" });
    for (const k of Object.keys(fleet.shuttle.kg) as (keyof typeof fleet.shuttle.kg)[]) fleet.shuttle.kg[k] *= 0.4;
    const left = { kg: { ...fleet.shuttle.kg }, systems: structuredClone(c.orbiter.state) };
    // (told to the room, and kept with it)
    let told: Parameters<typeof net.sendCraft>[0] | null = null;
    net.sendCraft = (s) => void (told = s);
    (ns as unknown as { lastSend: number }).lastSend = -Infinity;
    page(() => ns.frame(1 / 60));
    expect(told).not.toBeNull();
    expect(kept.has(KEY)).toBe(true);
    // (as the panel's « Leave the room » does)
    ns.keepShuttle();
    between(code);
    // (the game's placing: a flight begun anew — what emptied her)
    const D = (ns as unknown as { d: { tools: unknown }; timedRoom: string }).d;
    D.tools = { placings: 0, set: () => {}, placeAt: () => c.newFlight() };
    (ns as unknown as { timedRoom: string }).timedRoom = code;
    expect(await until(() => net.clock.synced, 3000)).toBe(true);
    net.mine = { ...told!, slot: net.room!.slot, seq: 1, t: c.nowTime() * M_SECONDS };
    const said = ns.resume();
    net.close();
    return { c, said, left };
  };

  test("her bay, her arm and what it holds, her tanks, her systems as she was left", async () => {
    const { c, said, left } = await back();
    expect(said).toBe("Back to your craft");
    expect(c.shuttleBay).toBe(true);
    expect(c.arm.state.load).toBe("berth");
    expect(c.arm.state.q[1]).toBe(70);
    expect(fleet.shuttle.kg).toEqual(left.kg);
    expect(c.orbiter.state).toEqual(left.systems);
  });

  test("kept for another room, or unreadable: a flight's own beginning, no error", async () => {
    for (const spoil of [
      () => kept.clear(),
      (code: string) => kept.set(KEY, (kept.get(KEY) ?? "").replaceAll(code, "OTHER")),
      () => kept.set(KEY, "{"),
      () => kept.set(KEY, (kept.get(KEY) ?? "").replace('"engines":"both"', '"engines":"none"')),
    ]) {
      const { c, said } = await back(spoil);
      expect(said).toBe("Back to your craft");
      expect([c.shuttleBay, c.arm.state.load as string]).toEqual([false, "none"]);
    }
  });

  test("another craft flown, or another player followed: nothing kept; eight rooms' at most", async () => {
    const run = flight(orbit(), false, "shuttle");
    const net = client("Ana");
    await net.create("KEPT", 0);
    const ns = pilotSession(run, net);
    ns.follow = { slot: 5, why: "spectate" };
    kept.clear();
    ns.keepShuttle();
    expect(kept.size).toBe(0);
    ns.follow = null;
    fleet.active = "ranger";
    ns.keepShuttle();
    expect(kept.size).toBe(0);
    fleet.active = "shuttle";
    kept.set(KEY, JSON.stringify(Object.fromEntries([...Array(10)].map((_, k) => [`R${k}`, { at: k, own: null }]))));
    ns.keepShuttle();
    expect(Object.keys(JSON.parse(kept.get(KEY)!))).toEqual([net.room!.code, "R9", "R8", "R7", "R6", "R5", "R4", "R3"]);
    net.close();
  });
});

describe("a place on a wing asked", () => {
  /** Ben by a player without a screen: her F-35 on its circle at 150 m/s or so */
  const beside = async (vessel: "f35" | "h145" | "drone" | "shuttle") => {
    setGroundRelief("earth", () => 700);
    const g = ourGroundPose("earth", 34.905, -117.884, 0);
    const run = flight({ ...g, landed: g.landed }, false, "f35");
    run.c.onJetStart = () => {};
    run.fly(0.1);
    if (vessel === "h145") expect(heliApi(run.c).fly("h145")).toBeNull();
    else if (vessel !== "f35") {
      run.s.vessel = vessel;
      fleet.active = vessel;
    }
    const net = client("Ben");
    const { code } = await net.create("WING", run.c.nowTime() * M_SECONDS);
    const bot = await runBot({ url, room: code, name: "Ana" });
    const slot = bot.net.room!.slot;
    expect(await until(() => net.clock.synced && !!net.remotes.track(slot), 3000)).toBe(true);
    const ns = pilotSession(run, net);
    const T = (ns as unknown as { d: { sceneTime: () => number } }).d;
    T.sceneTime = () => net.roomNow();
    await until(() => !!ns.others().find((x) => x.slot === slot)?.state, 3000);
    const said = ns.formation(slot);
    bot.stop();
    net.close();
    return { said, on: ns.formSlot() };
  };
  test("a helicopter on a jet: too fast, said with the most it holds; nothing engaged", async () => {
    const w = await beside("h145");
    expect(w.said).toContain("too fast for a helicopter");
    expect(w.on).toBeNull();
  });
  test("a drone, the Shuttle: why not", async () => {
    expect((await beside("drone")).said).toContain("flown by hand");
    expect((await beside("shuttle")).said).toContain("glides");
  });
});
