import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createRooms, publicId, type Rooms } from "../server/rooms";
import { NetClient } from "../src/net/client";
import { emptyVisual } from "../src/net/proto";

// PLAN-RESEAU R0: the room server for real (a Bun server, real WebSockets): rooms created, joined, their
// members and limits, the samples passed on, a reconnection taking its slot back, the owner's delete, the
// rooms kept across a restart.

let rooms: Rooms;
let server: ReturnType<typeof Bun.serve>;
let url = "";
const file = `/tmp/kerr-rooms-${process.pid}.sqlite`;

const start = () => {
  rooms = createRooms({ db: file, build: "test" });
  server = Bun.serve({
    port: 0,
    fetch: (req, srv) => rooms.upgrade(req, srv as never),
    websocket: rooms.websocket,
  });
  url = `ws://127.0.0.1:${server.port}/`;
};
const stop = () => {
  rooms.close();
  server.stop(true);
};
const client = (name: string, device = name) => new NetClient({ url, build: "test", id: { device, name, colour: "#ff8800" } });
/** the message a request failed with ("" if it did not) — (bun:test's rejects dropped another page's link) */
const failure = (p: Promise<unknown>) => p.then(() => "").catch((e: Error) => e.message);
const until = async (f: () => boolean, ms = 3000) => {
  const t0 = Date.now();
  while (!f()) {
    if (Date.now() - t0 > ms) throw new Error("timeout");
    await Bun.sleep(10);
  }
};

describe("the room server", () => {
  beforeAll(start);
  afterAll(async () => {
    stop();
    await Bun.$`rm -f ${file} ${file}-wal ${file}-shm`.nothrow();
  });

  test("create, join, the roster on both; the clock synced; leave", async () => {
    const a = client("Ana");
    const b = client("Ben");
    const { code, owner, room } = await a.create("Patrol", 1000);
    expect(code).toMatch(/^[A-Z2-9]{6}$/);
    expect(owner.length).toBe(64);
    expect(room.slot).toBe(0);
    const rb = await b.join(code.toLowerCase());
    expect(rb.slot).toBe(1);
    await until(() => a.room?.members.length === 2);
    expect(a.room!.members.map((m) => m.name).sort()).toEqual(["Ana", "Ben"]);
    await until(() => a.clock.synced && b.clock.synced);
    // (one machine: the two pages read the same room time)
    expect(Math.abs(a.roomNow() - b.roomNow())).toBeLessThan(0.005);
    expect(a.roomNow()).toBeGreaterThanOrEqual(1000);
    b.leave();
    await until(() => a.room?.members.length === 1);
    a.close();
    b.close();
  });

  test("the room's warp (R6): a slowdown at once for all, a speed-up only once every pilot asks for it", async () => {
    const a = client("Ana");
    const b = client("Ben");
    const c = client("Cid");
    const { code } = await a.create("Warp", 0);
    await b.join(code);
    await c.join(code, "spectator");
    await until(() => a.clock.synced && b.clock.synced && c.clock.synced);
    expect(a.room!.clock.warp).toBe(1);
    // (Ana asks ×100: Ben still asks ×1 — the room stays at ×1, her ask seen by all)
    a.warp(100);
    await until(() => b.room!.wants[0] === 100);
    expect(b.room!.clock.warp).toBe(1);
    // (Ben accepts: ×100 for all, the clock carried on from where it was — no jump)
    const before = b.roomNow();
    b.warp(100);
    await until(() => a.room!.clock.warp === 100 && c.room!.clock.warp === 100);
    expect(Math.abs(b.roomNow() - before)).toBeLessThan(5);
    await Bun.sleep(200);
    expect(Math.abs(a.roomNow() - b.roomNow())).toBeLessThan(0.5);
    // (Ben slows to ×10: at once for all; a spectator's ask counts for nothing)
    c.warp(1e6);
    b.warp(10);
    await until(() => a.room!.clock.warp === 10);
    // (Ben gone: Ana alone asks ×100 — the room at her pace)
    b.leave();
    await until(() => a.room!.clock.warp === 100);
    // (nobody left: the world runs on at ×1)
    a.leave();
    c.leave();
    await Bun.sleep(50);
    const d = client("Dan");
    const rd = await d.join(code);
    expect(rd.clock.warp).toBe(1);
    for (const x of [a, b, c, d]) x.close();
  });

  test("out of view (NET-14): the others told; his ask of the pace not counted meanwhile — a paused pilot away no more holds the room", async () => {
    const a = client("Ana");
    const b = client("Ben");
    const { code } = await a.create("Away", 0);
    await b.join(code);
    await until(() => a.clock.synced && b.clock.synced && a.room!.members.length === 2);
    expect(a.server.f).toContain("presence");
    // (Ben pauses: the room paused — the slowest ask)
    b.warp(0);
    await until(() => a.room!.clock.warp === 0);
    // (Ben's tab put aside: the room goes on at Ana's pace, Ben marked out of view for all)
    expect(b.presence(true)).toBe(true);
    await until(() => a.room!.clock.warp === 1 && !!a.room!.members.find((m) => m.name === "Ben")?.away);
    await until(() => !!b.room!.members.find((m) => m.name === "Ben")?.away);
    // (back: his ask counts again — paused still, the room with him)
    b.presence(false);
    await until(() => a.room!.clock.warp === 0 && !a.room!.members.find((m) => m.name === "Ben")?.away);
    // (out of view again, then gone and back: a new join is in view)
    b.presence(true);
    await until(() => a.room!.clock.warp === 1);
    b.leave();
    await until(() => a.room!.members.length === 1);
    await b.join(code);
    await until(() => a.room!.members.length === 2);
    expect(a.room!.members.find((m) => m.name === "Ben")?.away).toBeUndefined();
    a.close();
    b.close();
  });

  test("the same device in two tabs (NET-05): the newest keeps the room, the other leaves it — no expulsion loop", async () => {
    const a = client("Ana", "same-device");
    const b = client("Ana", "same-device");
    const { code } = await a.create("Two tabs", 0);
    await until(() => a.clock.synced);
    let rosters = 0;
    a.on("roster", () => rosters++);
    b.on("roster", () => rosters++);
    await b.join(code);
    // (3 s: a loop at ~2 Hz would replace one by the other again and again — a roster each time)
    await Bun.sleep(3000);
    const r = { a: a.room?.code ?? null, b: b.room?.code ?? null, rosters, aStatus: a.status };
    console.log(`  after 3 s: the first tab in ${r.a}, the second in ${r.b}, rosters ${r.rosters}, the first's status ${r.aStatus}`);
    expect(r.b).toBe(code);
    expect(r.a).toBeNull();
    expect(r.rosters).toBeLessThan(4);
    a.close();
    b.close();
  });

  test("the persistent world (R7): a craft left where its pilot went, shown to the others; his again when he is back", async () => {
    const a = client("Ana", "dev-ana-world");
    const b = client("Ben", "dev-ben-world");
    const { code } = await a.create("World", 0);
    await b.join(code);
    await until(() => a.clock.synced && b.clock.synced);
    for (let k = 0; k < 5; k++) {
      a.sendCraft({
        frame: 1,
        body: 0,
        kind: 0,
        flags: 16,
        p: [6_771_000 + k, 0, 0],
        v: [0, 7672, 0],
        q: [0, 0, 0, 1],
        w: [0, 0, 0],
        a: [0, 0, 0],
        vis: emptyVisual(),
      });
      await Bun.sleep(30);
    }
    a.leave();
    await until(() => b.away.length === 1);
    expect(b.away[0]!.name).toBe("Ana");
    expect(b.away[0]!.sample.p[0]).toBeCloseTo(6_771_004, 0);
    expect(b.away[0]!.sample.frame).toBe(1);
    // (Ana back: her craft hers again — no longer away)
    await a.join(code);
    await until(() => !!a.mine && b.away.length === 0);
    expect(a.mine!.p[0]).toBeCloseTo(6_771_004, 0);
    a.close();
    b.close();
  });

  test("a craft's sample passed on to the others, its slot stamped; read back", async () => {
    const a = client("Ana");
    const b = client("Ben");
    const { code } = await a.create("Samples", 0);
    await b.join(code);
    await until(() => a.clock.synced && b.clock.synced);
    for (let k = 0; k < 10; k++) {
      a.sendCraft({
        frame: 0,
        body: 0,
        kind: 3,
        flags: 0,
        p: [k * 10, 0, 1000],
        v: [300, 0, 0],
        q: [0, 0, 0, 1],
        w: [0, 0, 0],
        a: [0, 0, 0],
        vis: emptyVisual(),
      });
      await Bun.sleep(33);
    }
    await until(() => (b.remotes.track(0)?.samples.length ?? 0) >= 9);
    expect(b.remotes.track(1)).toBeUndefined();
    const s = b.remotes.states(b.roomNow())[0]!;
    expect(s.slot).toBe(0);
    expect(s.kind).toBe(3);
    // (the sender's own samples never come back)
    expect(a.remotes.tracks.size).toBe(0);
    a.close();
    b.close();
  });

  test("limits: 4 pilots, 8 devices; the password", async () => {
    const owner = client("Own");
    const { code } = await owner.create("Full", 0, "secret");
    expect(await failure(client("X").join(code, "pilot", "nope"))).toMatch(/password/i);
    const pilots = [owner];
    for (let k = 0; k < 3; k++) {
      const c = client(`P${k}`);
      await c.join(code, "pilot", "secret");
      pilots.push(c);
    }
    expect(await failure(client("P4").join(code, "pilot", "secret"))).toMatch(/pilots/i);
    const spect: NetClient[] = [];
    for (let k = 0; k < 4; k++) {
      const c = client(`S${k}`);
      await c.join(code, "spectator", "secret");
      spect.push(c);
    }
    expect(await failure(client("S5").join(code, "spectator", "secret"))).toMatch(/full/i);
    for (const c of [...pilots, ...spect]) c.close();
  });

  test("the same device back takes its slot; the owner alone deletes", async () => {
    const a = client("Ana");
    const { code, owner } = await a.create("Back", 0);
    const b = client("Ben", "dev-ben");
    await b.join(code);
    const b2 = client("Ben again", "dev-ben");
    const r = await b2.join(code);
    expect(r.slot).toBe(1);
    await until(() => a.room?.members.length === 2 && a.room.members.some((m) => m.name === "Ben again"));
    expect(await failure(b2.remove(code, "0".repeat(64)))).toMatch(/owner/i);
    await a.remove(code, owner);
    await until(() => b2.room === null);
    expect(await failure(client("Late").join(code))).toMatch(/no such room/i);
    a.close();
    b.close();
    b2.close();
  });

  test("the room's light delay (AUDIT-CREW priority 6): its owner's alone, his token never passed on, told to newcomers", async () => {
    const a = client("Ana");
    const b = client("Ben");
    const { code, owner } = await a.create("Delay", 0);
    await b.join(code);
    await until(() => a.server.f.includes("room-delay") && b.room?.members.length === 2);
    const heard: Record<string, unknown>[] = [];
    b.on("event", ({ ev }) => heard.push(ev as never));
    const errors: string[] = [];
    b.on("error", ({ code: c }) => errors.push(c));
    // (Ben, not its owner: refused)
    b.event({ kind: "room-delay", value: "off", owner: "nope" } as never);
    await until(() => errors.length === 1);
    expect(errors).toEqual(["owner"]);
    // (Ana, its owner: passed on without her token)
    a.event({ kind: "room-delay", value: "tenth", owner } as never);
    await until(() => heard.some((e) => e.kind === "room-delay"));
    expect(heard.find((e) => e.kind === "room-delay")).toEqual({ kind: "room-delay", value: "tenth" });
    // (a newcomer told at once)
    const c = client("Cid");
    const late: Record<string, unknown>[] = [];
    c.on("event", ({ ev }) => late.push(ev as never));
    await c.join(code, "instruments");
    await until(() => late.some((e) => e.kind === "room-delay"));
    expect(late.find((e) => e.kind === "room-delay")).toEqual({ kind: "room-delay", value: "tenth" });
    a.close();
    b.close();
    c.close();
  });

  test("rooms kept across a restart, their clock carried on", async () => {
    const a = client("Ana");
    const { code } = await a.create("Persistent", 5000);
    a.close();
    await Bun.sleep(50);
    stop();
    start();
    const c = client("Cy");
    const r = await c.join(code);
    expect(r.name).toBe("Persistent");
    await until(() => c.clock.synced);
    expect(c.roomNow()).toBeGreaterThan(5000);
    const info = await c.info([code, "ZZZZZZ"]);
    expect(info.map((i) => i.code)).toEqual([code]);
    expect(rooms.health().peers).toBe(1);
    c.close();
  });
});

describe("the TURN relay's credentials", () => {
  test("STUN alone without a secret; with one, a username of an expiry and the member's public id, its HMAC-SHA1", async () => {
    const r = createRooms({ db: ":memory:", turn: { secret: "s3cret", urls: ["turn:example.org:3478"] } });
    const srv = Bun.serve({ port: 0, fetch: (req, s) => r.upgrade(req, s as never), websocket: r.websocket });
    const c = new NetClient({ url: `ws://127.0.0.1:${srv.port}/`, build: "t", id: { device: "dev-1", name: "T", colour: "#ffffff" } });
    const { code } = await c.create("Ice", 0);
    expect(code.length).toBe(6);
    const S = c.iceServers!;
    expect(S[0]!.urls).toContain("stun:");
    const T = S.find((x) => String(x.urls).includes("turn:"))!;
    // (the public id, not the device — RD2: the device, the key to a member's slot, is never sent out)
    expect(T.username).toBe(`${T.username!.split(":")[0]}:${publicId("dev-1")}`);
    const want = new Bun.CryptoHasher("sha1", "s3cret").update(T.username!).digest("base64");
    expect(T.credential).toBe(want);
    expect(Number(T.username!.split(":")[0]) * 1000 - Date.now()).toBeGreaterThan(5 * 3600 * 1000);
    c.close();
    r.close();
    srv.stop(true);
  });
});

describe("a reconnection refused (NET-12)", () => {
  test("the room gone while the link was cut: back out of it, said — not flying on « in the room » alone", async () => {
    // (a server of its own, on a port kept: stopped, then up again without the room — a room deleted, a server's data lost)
    const dbA = `/tmp/kerr-rooms-net12a-${process.pid}.sqlite`;
    const dbB = `/tmp/kerr-rooms-net12b-${process.pid}.sqlite`;
    let r = createRooms({ db: dbA, build: "test" });
    let srv = Bun.serve({ port: 0, fetch: (req, s) => r.upgrade(req, s as never), websocket: r.websocket });
    const port = srv.port;
    const u = `ws://127.0.0.1:${port}/`;
    const a = new NetClient({ url: u, build: "test", id: { device: "net12-a", name: "Ana", colour: "#ff8800" } });
    const b = new NetClient({ url: u, build: "test", id: { device: "net12-b", name: "Ben", colour: "#00ff88" } });
    const errors: string[] = [];
    b.on("error", (e: { code: string }) => errors.push(e.code));
    const { code } = await a.create("Gone", 0);
    await b.join(code);
    a.close();
    r.close();
    srv.stop(true);
    await until(() => b.status === "offline");
    r = createRooms({ db: dbB, build: "test" });
    srv = Bun.serve({ port, fetch: (req, s) => r.upgrade(req, s as never), websocket: r.websocket });
    try {
      // (its retries: 0.5 s, 1 s, 2 s… — the link back within a few seconds; then its rejoin refused: no such room)
      await until(() => b.status !== "offline", 8000);
      await Bun.sleep(400);
      console.log(`  after the reconnection: status ${b.status}, room ${b.room?.code ?? "none"}, said ${JSON.stringify(errors)}`);
      expect(b.room).toBeNull();
      expect(errors.length).toBeGreaterThan(0);
    } finally {
      b.close();
      r.close();
      srv.stop(true);
      await Bun.$`rm -f ${dbA} ${dbA}-wal ${dbA}-shm ${dbB} ${dbB}-wal ${dbB}-shm`.nothrow();
    }
  }, 60_000);
});

describe("slots kept across a common cut (NET-13)", () => {
  test("a restart, the second pilot back first: each takes his own slot back, not the first free", async () => {
    const db = `/tmp/kerr-rooms-net13-${process.pid}.sqlite`;
    let r = createRooms({ db, build: "test" });
    let srv = Bun.serve({ port: 0, fetch: (req, s) => r.upgrade(req, s as never), websocket: r.websocket });
    const port = srv.port;
    const u = `ws://127.0.0.1:${port}/`;
    const mk = (device: string, name: string) => new NetClient({ url: u, build: "test", id: { device, name, colour: "#ff8800" } });
    const a = mk("net13-a", "Ana");
    const b = mk("net13-b", "Ben");
    try {
      const { code } = await a.create("Slots", 0);
      await b.join(code);
      expect([a.room?.slot, b.room?.slot]).toEqual([0, 1]);
      a.close();
      b.close();
      await Bun.sleep(50);
      r.close();
      srv.stop(true);
      r = createRooms({ db, build: "test" });
      srv = Bun.serve({ port, fetch: (req, s) => r.upgrade(req, s as never), websocket: r.websocket });
      // (the same devices, in the other order)
      const b2 = mk("net13-b", "Ben");
      const a2 = mk("net13-a", "Ana");
      await b2.join(code);
      await a2.join(code);
      console.log(`  after the restart: Ben ${b2.room?.slot}, Ana ${a2.room?.slot}`);
      expect(b2.room?.slot).toBe(1);
      expect(a2.room?.slot).toBe(0);
      // (a newcomer takes a slot no one recently held)
      const c = mk("net13-c", "Cy");
      await c.join(code);
      expect(c.room?.slot).toBe(2);
      a2.close();
      b2.close();
      c.close();
    } finally {
      r.close();
      srv.stop(true);
      await Bun.$`rm -f ${db} ${db}-wal ${db}-shm`.nothrow();
    }
  }, 60_000);
});

describe("a member cut, not gone (NET-11)", () => {
  test("a socket lost without « leave »: kept in the roster as cut a while — the others keep his track and their direct link —, taken back at his return; a leave said: gone at once", async () => {
    const db = `/tmp/kerr-rooms-net11-${process.pid}.sqlite`;
    const r = createRooms({ db, build: "test", cutGraceMs: 1500 });
    const srv = Bun.serve({ port: 0, fetch: (req, s) => r.upgrade(req, s as never), websocket: r.websocket });
    const u = `ws://127.0.0.1:${srv.port}/`;
    const mk = (device: string, name: string) => new NetClient({ url: u, build: "test", id: { device, name, colour: "#ff8800" } });
    const a = mk("net11-a", "Ana");
    const b = mk("net11-b", "Ben");
    try {
      const { code } = await a.create("Cut", 0);
      await b.join(code);
      await until(() => b.room?.members.length === 2);
      // (Ana's socket lost — no « leave »)
      (a as unknown as { link: { close(): void } }).link.close();
      await until(() => !!b.room?.members.find((m) => m.slot === 0)?.cut, 3000);
      const during = b.room!.members.map((m) => `${m.name}${m.cut ? " (cut)" : ""}`);
      // (her way back: the same slot, no longer cut)
      await until(() => a.status === "online" && !!a.room, 8000);
      await until(() => b.room?.members.length === 2 && !b.room.members.some((m) => m.cut), 3000);
      expect(a.room?.slot).toBe(0);
      // (a leave said: gone at once, not held)
      a.close();
      await until(() => b.room?.members.length === 1, 3000);
      console.log(`  during the cut, Ben's roster: ${during.join(", ")}; Ana back at slot ${0}; her leave: gone at once`);
      expect(during).toContain("Ana (cut)");
      // (a cut never back: gone after the grace)
      const c = mk("net11-c", "Cy");
      await c.join(code);
      await until(() => b.room?.members.length === 2);
      (c as unknown as { link: { close(): void }; closed: boolean }).closed = true;
      (c as unknown as { link: { close(): void } }).link.close();
      await until(() => !!b.room?.members.find((m) => m.name === "Cy")?.cut, 3000);
      await until(() => b.room?.members.length === 1, 4000);
      b.close();
    } finally {
      r.close();
      srv.stop(true);
      await Bun.$`rm -f ${db} ${db}-wal ${db}-shm`.nothrow();
    }
  }, 60_000);
});

describe("the server out of reach a second", () => {
  // (expected to fail: each try missed sets two more — the link's close, then the try's own refusal —, one of them no longer cancelled; the
  // room is joined again seconds after the return, and the others see him gone and back: docs/PROBLEMES-A-REGLER.md, 30 Dec 2026)
  test.failing("the room taken back once: the others never see him gone", async () => {
    const db = `/tmp/kerr-rooms-back-${process.pid}.sqlite`;
    const r = createRooms({ db, build: "test" });
    const srv = Bun.serve({ port: 0, fetch: (req, s) => r.upgrade(req, s as never), websocket: r.websocket });
    const mk = (name: string) =>
      new NetClient({ url: `ws://127.0.0.1:${srv.port}/`, build: "test", id: { device: `back-${name}`, name, colour: "#ff8800" } });
    const a = mk("Ana");
    const b = mk("Ben");
    try {
      const { code } = await a.create("Back", 0);
      await b.join(code);
      await until(() => a.room?.members.length === 2);
      const seen: number[] = [];
      a.on("roster", (m) => seen.push((m as unknown[]).length));
      const n = b as unknown as { o: { url: string }; link: { close(): void } };
      const { url: there } = n.o;
      n.o.url = "ws://127.0.0.1:9/";
      n.link.close();
      await Bun.sleep(1000);
      n.o.url = there;
      await until(() => b.status === "online" && !a.room!.members.some((m) => m.cut), 5000);
      await Bun.sleep(1500);
      expect(seen).not.toContain(1);
    } finally {
      a.close();
      b.close();
      r.close();
      srv.stop(true);
      await Bun.$`rm -f ${db} ${db}-wal ${db}-shm`.nothrow();
    }
  }, 60_000);
});

describe("a half-dead link (NET-23)", () => {
  test("the server's pongs no longer coming: the link judged dead, closed, tried again — not « online » until a TCP error", async () => {
    const db = `/tmp/kerr-rooms-net23-${process.pid}.sqlite`;
    const r = createRooms({ db, build: "test" });
    // (a server whose answers to pings can be stopped: its other messages pass)
    let deaf = false;
    const ws = {
      ...r.websocket,
      message: (sock: unknown, msg: string | Buffer) => {
        if (deaf && typeof msg === "string" && msg.includes('"type":"ping"')) return;
        return (r.websocket.message as (s: unknown, m: string | Buffer) => unknown)(sock, msg);
      },
    };
    const srv = Bun.serve({ port: 0, fetch: (req, s) => r.upgrade(req, s as never), websocket: ws as never });
    const a = new NetClient({
      url: `ws://127.0.0.1:${srv.port}/`,
      build: "test",
      id: { device: "net23-a", name: "Ana", colour: "#ff8800" },
    });
    const seen: string[] = [];
    a.on("status", (s: string) => seen.push(s));
    try {
      await a.create("Deaf", 0);
      await until(() => a.clock.count >= 30, 6000);
      deaf = true;
      const t0 = Date.now();
      await until(() => a.status !== "online", 12_000).catch(() => {});
      const judged = a.status !== "online" ? Date.now() - t0 : -1;
      console.log(`  pongs stopped: judged dead after ${judged} ms; statuses ${seen.slice(-4).join(" → ")}`);
      expect(judged).toBeGreaterThan(0);
      expect(judged).toBeLessThan(10_000);
    } finally {
      a.close();
      r.close();
      srv.stop(true);
      await Bun.$`rm -f ${db} ${db}-wal ${db}-shm`.nothrow();
    }
  }, 60_000);

  test("the page held longer than that (a long compile, a tab behind): its pongs only wait — the link kept, the room not left", async () => {
    const db = `/tmp/kerr-rooms-held-${process.pid}.sqlite`;
    const r = createRooms({ db, build: "test" });
    const srv = Bun.serve({ port: 0, fetch: (req, s) => r.upgrade(req, s as never), websocket: r.websocket as never });
    // (the page's clock, put 20 s on in one go: what a frame that long does)
    let skip = 0;
    const a = new NetClient({
      url: `ws://127.0.0.1:${srv.port}/`,
      build: "test",
      id: { device: "held-a", name: "Ana", colour: "#ff8800" },
      now: () => performance.now() + skip,
    });
    const seen: string[] = [];
    try {
      await a.create("Held", 0);
      await until(() => a.clock.count >= 10, 6000);
      a.on("status", (s: string) => seen.push(s));
      skip = 20_000;
      const n = a.clock.count;
      await until(() => a.clock.count >= n + 5, 3000);
      expect(seen).toEqual([]);
      expect(a.status).toBe("online");
    } finally {
      a.close();
      r.close();
      srv.stop(true);
      await Bun.$`rm -f ${db} ${db}-wal ${db}-shm`.nothrow();
    }
  }, 30_000);

  test("a link piled up: our relayed samples skipped, not stacked behind (the direct links' rule, 64 kB)", () => {
    const sent: number[] = [];
    const link = {
      open: true,
      bytes: { up: 0, down: 0 },
      buffered: 500_000,
      onmessage: null,
      onopen: null,
      onclose: null,
      send: (m: ArrayBuffer | string) => void sent.push(typeof m === "string" ? m.length : m.byteLength),
      close() {},
    };
    const c = new NetClient({
      url: "ws://x/",
      build: "test",
      id: { device: "net23-b", name: "B", colour: "#fff" },
      link: () => link as never,
      p2p: false,
    });
    const C = c as unknown as { link: unknown; room: unknown };
    C.link = link;
    C.room = {
      code: "X",
      name: "x",
      slot: 0,
      role: "pilot",
      clock: { t0: 0, h0: 0, warp: 1 },
      members: [{ slot: 0 }, { slot: 1 }],
      wants: {},
    };
    const s = {
      frame: 0,
      body: 0,
      kind: 0,
      flags: 0,
      p: [0, 0, 0],
      v: [0, 0, 0],
      q: [0, 0, 0, 1],
      w: [0, 0, 0],
      a: [0, 0, 0],
      vis: emptyVisual(),
      t: 1,
    };
    c.sendCraft(s as never);
    expect(sent).toEqual([]);
    link.buffered = 0;
    c.sendCraft(s as never);
    expect(sent.length).toBe(1);
  });
});

describe("a craft left in the air (NET-18)", () => {
  test("a pilot gone while flying in the air: his craft not left frozen there in the others' world; landed or in orbit, kept", async () => {
    const db = `/tmp/kerr-rooms-net18-${process.pid}.sqlite`;
    const r = createRooms({ db, build: "test" });
    const srv = Bun.serve({ port: 0, fetch: (req, s) => r.upgrade(req, s as never), websocket: r.websocket });
    const u = `ws://127.0.0.1:${srv.port}/`;
    const mk = (device: string, name: string) =>
      new NetClient({ url: u, build: "test", id: { device, name, colour: "#ff8800" }, p2p: false });
    const sample = (frame: number, flags: number) => ({
      frame,
      body: 0,
      kind: 3,
      flags,
      p: [6_400_000, 0, 0],
      v: [0, 200, 0],
      q: [0, 0, 0, 1],
      w: [0, 0, 0],
      a: [0, 0, 0],
      vis: emptyVisual(),
    });
    const b = mk("net18-b", "Ben");
    try {
      const { code } = await b.create("Air", 0);
      const leaveWith = async (device: string, name: string, frame: number, flags: number) => {
        const p = mk(device, name);
        await p.join(code);
        await until(() => p.clock.synced, 4000);
        for (let i = 0; i < 3; i++) {
          p.sendCraft(sample(frame, flags) as never);
          await Bun.sleep(60);
        }
        await Bun.sleep(150);
        p.close();
        await Bun.sleep(300);
      };
      await leaveWith("net18-air", "Air", 0, 0); // flying, the Earth's fixed frame, not on the ground
      await leaveWith("net18-gnd", "Ground", 0, 1); // landed
      await leaveWith("net18-orb", "Orbit", 1, 0); // in orbit (the inertial frame: carried on by Kepler)
      const names = b.away.map((x) => x.name).sort();
      console.log(`  the world's crafts left, as Ben sees them: ${names.join(", ")}`);
      expect(names).toEqual(["Ground", "Orbit"]);
      b.close();
    } finally {
      r.close();
      srv.stop(true);
      await Bun.$`rm -f ${db} ${db}-wal ${db}-shm`.nothrow();
    }
  }, 60_000);
});

describe("a hard event said during a cut (NET-10)", () => {
  test("an undock said while the link is down: sent once it is back — not lost; the soft ones (telemetry) not kept", async () => {
    const db = `/tmp/kerr-rooms-net10-${process.pid}.sqlite`;
    const r = createRooms({ db, build: "test" });
    const srv = Bun.serve({ port: 0, fetch: (req, s) => r.upgrade(req, s as never), websocket: r.websocket });
    const u = `ws://127.0.0.1:${srv.port}/`;
    const mk = (device: string, name: string) =>
      new NetClient({ url: u, build: "test", id: { device, name, colour: "#ff8800" }, p2p: false });
    const a = mk("net10-a", "Ana");
    const b = mk("net10-b", "Ben");
    const heard: string[] = [];
    a.on("event", (x: { from: number; ev: { kind: string } }) => heard.push(x.ev.kind));
    try {
      const { code } = await a.create("Hard", 0);
      await b.join(code);
      await until(() => a.room?.members.length === 2);
      (b as unknown as { link: { close(): void } }).link.close();
      await until(() => b.status !== "online", 3000);
      b.event({ kind: "undock", to: 0 });
      b.event({ kind: "tel", v: { alt: 1 } });
      await until(() => b.status === "online" && !!b.room, 8000);
      await Bun.sleep(400);
      console.log(`  Ana heard after Ben's return: ${JSON.stringify(heard)}`);
      expect(heard).toContain("undock");
      expect(heard).not.toContain("tel");
    } finally {
      a.close();
      b.close();
      r.close();
      srv.stop(true);
      await Bun.$`rm -f ${db} ${db}-wal ${db}-shm`.nothrow();
    }
  }, 60_000);
});

describe("the instruments' snapshots addressed (NET-19)", () => {
  test("a pilot's instruments snapshot goes to the crew screens only — not to the other pilots, who threw it away", async () => {
    const db = `/tmp/kerr-rooms-net19-${process.pid}.sqlite`;
    const r = createRooms({ db, build: "test" });
    const srv = Bun.serve({ port: 0, fetch: (req, s) => r.upgrade(req, s as never), websocket: r.websocket });
    const u = `ws://127.0.0.1:${srv.port}/`;
    const mk = (device: string, name: string) =>
      new NetClient({ url: u, build: "test", id: { device, name, colour: "#ff8800" }, p2p: false });
    const a = mk("net19-a", "Ana");
    const b = mk("net19-b", "Ben");
    const c = mk("net19-c", "Crew");
    const got = { b: 0, c: 0, bOther: 0 };
    b.on("event", (x: { ev: { kind: string } }) => (x.ev.kind === "instruments" ? got.b++ : got.bOther++));
    c.on("event", (x: { ev: { kind: string } }) => x.ev.kind === "instruments" && got.c++);
    try {
      const { code } = await a.create("Instr", 0);
      await b.join(code);
      await c.join(code, "instruments");
      await until(() => a.room?.members.length === 3);
      for (let i = 0; i < 3; i++) a.event({ kind: "instruments", data: "x".repeat(100) });
      a.event({ kind: "result", r: {} });
      await Bun.sleep(400);
      console.log(`  instruments heard: the other pilot ${got.b}, the crew screen ${got.c}; other events to the pilot ${got.bOther}`);
      expect(got.c).toBe(3);
      expect(got.b).toBe(0);
      expect(got.bOther).toBeGreaterThan(0);
    } finally {
      a.close();
      b.close();
      c.close();
      r.close();
      srv.stop(true);
      await Bun.$`rm -f ${db} ${db}-wal ${db}-shm`.nothrow();
    }
  }, 60_000);
});
