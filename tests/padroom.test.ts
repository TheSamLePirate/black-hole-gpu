import { afterEach, describe, expect, test } from "bun:test";

import { netFrame, type NetShip } from "../src/controller/netcraft";
import { padFrames } from "../src/controller/launchpad";
import {
  besidePad,
  lent,
  padClock,
  padFree,
  padKey,
  type PadTold,
  padYield,
  readPadTold,
  RoomPads,
  standsAt,
} from "../src/controller/padroom";
import type { CameraController } from "../src/controls";
import { VEHICLE } from "../src/launch/layout";
import { PAD_CLEAR, PAD_CLOSED } from "../src/launch/parts";
import { toEarth } from "../src/launch/sites";
import { M_SECONDS } from "../src/units";

// The launch pads in a room, their rules on their own (docs/PLAN-RESEAU-APPAREILS.md A2 — src/controller/padroom.ts): what another page says
// read or refused, one Shuttle a pad, who gives way, the count shown, where the others stand to watch. Played whole, through the real
// server: tests/verify/room-pads-explore.test.ts.

const told = (o: Partial<PadTold> = {}): PadTold => ({
  ...{ id: "lc39a", who: "flown", pose: { ...PAD_CLOSED }, goal: { ...PAD_CLOSED }, t: null, lift: null },
  ...o,
});
/** the controller as these rules read it: its pads, its clock [s] */
const world = (on: PadTold["id"] | null = null, s = 1000) => {
  const room = new RoomPads();
  room.me = 2;
  room.nameOf = (k) => ["Ana", "Bob", "Us"][k] ?? `#${k}`;
  const placed: string[] = [];
  const pads = { on, count: null as { running: boolean } | null, room };
  const c = { pads, nowTime: () => s / M_SECONDS, padPlace: (id: string) => void placed.push(id) } as unknown as CameraController;
  return { c, room, pads, placed };
};
/** a Shuttle of another's: `up` metres over a pad's vehicle place */
const ship = (o: { slot?: number; pad?: number; up?: number; east?: number; ground?: boolean; tank?: boolean; block?: boolean } = {}) =>
  ({
    ...{ slot: o.slot ?? 0, id: "shuttle", ghost: false },
    state: {
      ...{ frame: 0, body: 0, flags: o.ground === false ? 0 : 1 },
      p: toEarth(padFrames()[o.pad ?? 0]!, [VEHICLE[0] + (o.east ?? 0), VEHICLE[1], VEHICLE[2] + (o.up ?? 0)]),
      vis: o.block === false ? {} : { shuttle: { tank: o.tank ?? true } },
    },
  }) as unknown as NetShip;
afterEach(() => {
  netFrame.ships = [];
});

describe("a pad as a page tells it", () => {
  test("read whole; anything else refused", () => {
    const v = told({ who: "gone", t: -31.5, lift: 1234.5 });
    expect(readPadTold(JSON.parse(JSON.stringify(v)))).toEqual(v);
    const bad: unknown[] = [
      ...[null, undefined, 3, "lc39a", {}, { ...v, id: "lc40" }, { ...v, who: "me" }],
      ...[
        { ...v, pose: { ...v.pose, rss: 1.2 } },
        { ...v, pose: { ...v.pose, rss: -0.1 } },
        { ...v, goal: { ...v.goal, hood: "1" } },
      ],
      ...[
        { ...v, goal: null },
        { ...v, pose: 1 },
        { ...v, t: "0" },
        { ...v, t: 2e4 },
        { ...v, lift: 1e14 },
        { ...v, t: undefined },
      ],
    ];
    for (const x of bad) expect({ x, read: readPadTold(x) }).toEqual({ x, read: null });
    // (nothing more than what it holds goes in)
    expect(readPadTold({ ...v, more: "x".repeat(10) })).toEqual(v);
  });
  test("said again as it moves, its parts go on from where they are; another pad, another way: as said", () => {
    const { room } = world();
    const goal = { ...PAD_CLOSED, rss: 1 };
    const here = { ...PAD_CLOSED, rss: 0.42 };
    room.hear(0, told({ pose: here, goal }));
    room.hear(0, told({ pose: { ...here, rss: 0.38 }, goal }));
    expect(room.told.get(0)!.pose.rss).toBe(0.42);
    room.hear(0, told({ pose: { ...here, rss: 0.6 }, goal }));
    expect(room.told.get(0)!.pose.rss).toBe(0.6);
    room.hear(0, told({ pose: { ...here, rss: 0.58 }, goal: { ...PAD_CLEAR } }));
    expect(room.told.get(0)!.pose.rss).toBe(0.58);
    room.hear(0, told({ id: "lc39b", pose: { ...here, rss: 0.56 }, goal: { ...PAD_CLEAR } }));
    expect(room.told.get(0)!.pose.rss).toBe(0.56);
    room.hear(0, null);
    expect(room.told.size).toBe(0);
    room.hear(0, told());
    room.hear(1, told());
    room.drop(0);
    expect([...room.told.keys()]).toEqual([1]);
    room.clear();
    expect(room.told.size).toBe(0);
  });
  test("said at once when it changes; not for its clock's own running, nor its parts' way", () => {
    const a = told({ lift: 500.2, goal: { ...PAD_CLEAR } });
    expect(padKey({ ...a, lift: 500.3, pose: { ...PAD_CLEAR } })).toBe(padKey(a));
    for (const o of [{ id: "lc39b" }, { who: "gone" }, { goal: { ...PAD_CLOSED } }, { lift: 510 }, { lift: null }, { t: -31 }] as const)
      expect(padKey({ ...a, ...o } as PadTold)).not.toBe(padKey(a));
    expect(padKey(null)).toBe("");
  });
});

describe("one Shuttle a pad", () => {
  test("free: the one asked; another's there: the other; both taken: neither, who said; one that has left is free", () => {
    const { c, room } = world();
    expect(padFree(c, "lc39a")).toEqual({ id: "lc39a", say: null });
    room.hear(0, told());
    expect(padFree(c, "lc39b")).toEqual({ id: "lc39b", say: null });
    const to = padFree(c, "lc39a");
    expect(to.id).toBe("lc39b");
    expect(to.say).toContain("Ana");
    room.hear(1, told({ id: "lc39b", who: "parked" }));
    const no = padFree(c, "lc39a");
    expect(no.id).toBeNull();
    expect(no.say).toContain("Ana");
    expect(no.say).toContain("Bob");
    room.hear(1, told({ id: "lc39b", who: "gone" }));
    expect(padFree(c, "lc39a").id).toBe("lc39b");
    room.hear(0, told({ who: "gone" }));
    expect(padFree(c, "lc39a")).toEqual({ id: "lc39a", say: null });
    // (the one that stands before the one that left, the lowest slot first)
    room.hear(1, told());
    expect(room.at("lc39a")!.slot).toBe(1);
    room.hear(0, told());
    expect(room.at("lc39a")!.slot).toBe(0);
  });
  test("two on one pad: the later comer gives way — not the first, not with its count running, not with nowhere to go", () => {
    const { c, room, pads, placed } = world("lc39a");
    expect(padYield(c)).toBeNull();
    room.hear(3, told());
    expect(padYield(c)).toBeNull();
    room.hear(1, told({ who: "gone" }));
    expect(padYield(c)).toBeNull();
    room.hear(1, told());
    pads.count = { running: true };
    expect(padYield(c)).toBeNull();
    room.hear(0, told({ id: "lc39b" }));
    pads.count = { running: false };
    expect(padYield(c)).toBeNull();
    expect(placed).toEqual([]);
    room.drop(0);
    expect(padYield(c)).toContain("Bob");
    expect(placed).toEqual(["lc39b"]);
    pads.on = null;
    expect(padYield(c)).toBeNull();
  });
  test("its count in the name's tag: running on the room's clock, or held; none after the lift-off, none standing", () => {
    const { c, room } = world(null, 1000);
    const clock = () => padClock(c, 0);
    expect(clock()).toBeNull();
    room.hear(0, told());
    expect(clock()).toBeNull();
    room.hear(0, told({ lift: 1045 }));
    expect(clock()).toMatch(/0?0:45$/);
    room.hear(0, told({ t: -31 }));
    expect(clock()).toMatch(/0?0:31 · /);
    room.hear(0, told({ lift: 990 }));
    expect(clock()).toBeNull();
    expect(room.count(c, 0)).toBeCloseTo(10, 6);
    room.hear(0, told({ who: "parked", t: -31 }));
    expect(clock()).toBeNull();
  });
});

describe("a frame of the room's pads", () => {
  const was = { ...lent };
  afterEach(() => void Object.assign(lent, was));
  /** another's Shuttle in the air, inertial, its stack as asked */
  const up = (o: { srb?: number; boosters?: boolean; tank?: boolean; block?: boolean; throttle?: number } = {}) =>
    ({
      ...{ slot: 0, id: "shuttle", ghost: false, X: [0, 0, 0], axesHome: [] },
      state: {
        ...{ frame: 1, body: 0, flags: 0, p: [0, 0, 0], v: [1, 2, 3] },
        vis: {
          throttle: o.throttle ?? 0,
          ...(o.block === false ? {} : { shuttle: { tank: o.tank ?? true, boosters: o.boosters ?? true, srb: o.srb ?? 1 } }),
        },
      },
    }) as unknown as NetShip;
  const heard = () => {
    const out: string[] = [];
    lent.bang = (_c, kind, by) => void out.push(`${kind} ${by}`);
    lent.parts = (_c, id, _x, v, _ax, by) => void out.push(`${id} ${by} ${v}`);
    return out;
  };
  test("its towers go on their way, no further, none while the clock stands", () => {
    const { c, room } = world();
    room.hear(0, told({ pose: { ...PAD_CLOSED, rss: 0 }, goal: { ...PAD_CLOSED, rss: 1 } }));
    const rss = () => room.told.get(0)!.pose.rss;
    room.step(c, 0);
    expect(rss()).toBe(0);
    room.step(c, 10);
    const part = rss();
    expect(part).toBeGreaterThan(0);
    expect(part).toBeLessThan(1);
    for (let k = 0; k < 400; k++) room.step(c, 10);
    expect(rss()).toBe(1);
  });
  test("its boosters heard lighting once; let go, then its tank: once each", () => {
    const { c, room } = world();
    const out = heard();
    const go = (o?: Parameters<typeof up>[0]) => {
      netFrame.ships = [up(o)];
      room.step(c, 1 / 60);
      return out.splice(0);
    };
    // (met already lit: not heard lighting)
    expect(go()).toEqual([]);
    expect(go({ srb: 0 })).toEqual([]);
    expect(go({ srb: 1 })).toEqual(["boosters 0"]);
    expect(go({ srb: 0.9 })).toEqual([]);
    expect(go({ srb: 0, boosters: false })).toEqual(["shuttle-srb 0 1,2,3", "separation 0"]);
    expect(go({ srb: 0, boosters: false })).toEqual([]);
    expect(go({ srb: 0, boosters: false, tank: false })).toEqual(["shuttle-tank 0 1,2,3", "tank 0"]);
    expect(go({ srb: 0, boosters: false, tank: false })).toEqual([]);
  });
  test("another craft taken in between, its page older, gone: what it had is forgotten — nothing falls", () => {
    for (const away of [[], [up({ block: false })], [{ ...up(), id: "f35" } as NetShip], [{ ...up(), ghost: true } as NetShip]]) {
      const { c, room } = world();
      const out = heard();
      netFrame.ships = [up()];
      room.step(c, 1 / 60);
      netFrame.ships = away;
      room.step(c, 1 / 60);
      netFrame.ships = [up({ srb: 0, boosters: false })];
      room.step(c, 1 / 60);
      expect(out).toEqual([]);
    }
  });
});

describe("beside another's Shuttle", () => {
  const F = padFrames();
  test("on its pad: 500 m south of it, side by side; climbing: not there; without its tank, or another craft: as any", () => {
    netFrame.ships = [ship()];
    expect(standsAt(F[0]!)?.slot).toBe(0);
    expect(standsAt(F[1]!)).toBeNull();
    const at = [0, 1, 2, 3, 4, 5].map((k) => besidePad(netFrame.ships[0]!, F, k));
    for (const p of at) {
      if (!p || p === "climbing") throw new Error("no place at the pad's foot");
      expect(p.pad).toBe("lc39a");
      expect(p.lat).toBeLessThan(F[0]!.site.lat - 0.004);
      expect(p.lat).toBeGreaterThan(F[0]!.site.lat - 0.0055);
      expect(Math.abs(p.lon - F[0]!.site.lon)).toBeLessThan(0.0011);
      expect(p.away).toBeGreaterThan(450);
      expect(p.away).toBeLessThan(620);
    }
    const lons = at.map((p) => (p as { lon: number }).lon);
    // (45 m apart, eight players on five places at most)
    for (let k = 1; k < 5; k++) expect((lons[k]! - lons[k - 1]!) * 111_320 * Math.cos(0.4993)).toBeCloseTo(45, 0);
    expect(lons[5]).toBe(lons[0]!);
    netFrame.ships = [ship({ up: 4000, ground: false })];
    expect(besidePad(netFrame.ships[0]!, F, 0)).toBe("climbing");
    netFrame.ships = [ship({ up: 4000, ground: false, tank: false })];
    expect(besidePad(netFrame.ships[0]!, F, 0)).toBeNull();
    netFrame.ships = [ship({ block: false })];
    expect(besidePad(netFrame.ships[0]!, F, 0)).toBeNull();
    netFrame.ships = [{ ...ship(), id: "h145" } as NetShip];
    expect(besidePad(netFrame.ships[0]!, F, 0)).toBeNull();
    expect(standsAt(F[0]!)).toBeNull();
    // (a ghost, one landed a hundred metres off: not the pad's)
    netFrame.ships = [{ ...ship(), ghost: true } as NetShip];
    expect(standsAt(F[0]!)).toBeNull();
    netFrame.ships = [ship({ east: 100 })];
    expect(standsAt(F[0]!)).toBeNull();
  });
});
