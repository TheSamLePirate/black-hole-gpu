import { afterEach, beforeEach, expect, jest, test } from "bun:test";
import { NetClient } from "../src/net/client";
import type { Link, Payload } from "../src/net/transport";

// The room taken back after a cut (src/net/client.ts lost, retryLater, takeBack): joined once, however long the server was out of reach — two to
// five times until 30 Dec 2026, the others seeing us leave and come back each time, a docking lost by it —; and never a room left meanwhile.
// The clock ours, the server a few lines here: what it is asked, in order. (The real one: tests/net-rooms.test.ts.)

beforeEach(() => void jest.useFakeTimers());
afterEach(() => void jest.useRealTimers());

const server = { up: true, iceMs: 5, said: [] as string[], refuses: "" };

class FakeLink implements Link {
  onmessage: ((m: Payload) => void) | null = null;
  onopen: (() => void) | null = null;
  onclose: ((why: string) => void) | null = null;
  readonly bytes = { up: 0, down: 0 };
  open = false;
  private gone = false;
  constructor() {
    setTimeout(() => {
      if (this.gone) return;
      if (!server.up) return this.drop("1006");
      this.open = true;
      this.onopen?.();
    }, 20);
  }
  drop(why: string) {
    if (this.gone) return;
    this.gone = true;
    this.open = false;
    this.onclose?.(why);
  }
  close() {
    this.open = false;
    setTimeout(() => this.drop("bye"), 1);
  }
  private answer(m: object, ms = 5) {
    setTimeout(() => !this.gone && this.onmessage?.(JSON.stringify(m)), ms);
  }
  send(m: Payload) {
    if (!this.open || typeof m !== "string") return;
    const q = JSON.parse(m) as { type: string; id: number; code: string; c: number };
    if (q.type === "hello") this.answer({ type: "welcome", v: 1, build: "test" });
    else if (q.type === "ping") this.answer({ type: "pong", c: q.c, s: q.c });
    else if (q.type === "ice") this.answer({ type: "ice", re: q.id, servers: [] }, server.iceMs);
    else if (q.type === "leave") server.said.push("leave");
    else if (q.type === "join" && q.code === server.refuses) {
      server.said.push(`refused ${q.code}`);
      this.answer({ type: "error", re: q.id, code: "unknown-room", msg: "No such room" });
    } else if (q.type === "join") {
      server.said.push(`join ${q.code}`);
      const clock = { t0: 0, h0: 0, warp: 1 };
      this.answer({
        type: "joined",
        re: q.id,
        code: q.code,
        name: q.code,
        slot: 1,
        clock,
        members: [{ slot: 1, name: "Ben", role: "pilot" }],
      });
    }
  }
}

/** `s` seconds go by, a hundredth at a time, what was promised kept in between */
const pass = async (s: number) => {
  for (let i = 0; i < s * 100; i++) {
    jest.advanceTimersByTime(10);
    for (let k = 0; k < 12; k++) await Promise.resolve();
  }
};
const cutNow = (n: NetClient) => (n as unknown as { link: FakeLink }).link.drop("1006");

/** Ben in room A, the server about to be out of reach */
const inRoom = async () => {
  Object.assign(server, { up: true, iceMs: 5, refuses: "" });
  const n = new NetClient({
    url: "ws://fake",
    build: "test",
    id: { device: "ben", name: "Ben", colour: "#ff8800" },
    link: () => new FakeLink(),
  });
  const r = n.join("A");
  await pass(0.2);
  expect((await r).code).toBe("A");
  server.said = [];
  return n;
};

for (const s of [0.2, 1, 2, 4, 8, 60])
  test(`${s} s out of reach: the room taken back once, within three seconds of the server's return`, async () => {
    const n = await inRoom();
    server.up = false;
    cutNow(n);
    expect(n.status).toBe("offline");
    await pass(s);
    expect([n.room?.code, server.said]).toEqual(["A", []]);
    server.up = true;
    await pass(3.2);
    expect([n.status, n.room?.code, server.said]).toEqual(["online", "A", ["join A"]]);
    await pass(40);
    expect(server.said).toEqual(["join A"]);
    n.close();
  });

test("cut again just after its return: taken back once more", async () => {
  const n = await inRoom();
  for (let i = 1; i <= 3; i++) {
    cutNow(n);
    await pass(2);
    expect([n.status, server.said.length]).toEqual(["online", i]);
  }
  n.close();
});

test("the link lost while the room is being taken back: tried again, and taken back", async () => {
  const n = await inRoom();
  server.iceMs = 300;
  cutNow(n);
  await pass(0.6);
  expect(server.said).toEqual(["join A"]);
  cutNow(n);
  await pass(5);
  expect([n.status, n.room?.code, server.said]).toEqual(["online", "A", ["join A", "join A"]]);
  n.close();
});

// (when he leaves: the tries under way — the server still away —, the link opening, the room asked for, its answer come but not taken in yet)
for (const how of ["leave", "close"] as const)
  for (const [when, up, at] of [
    ["the server out of reach", false, 3],
    ["the link opening", true, 0.51],
    ["the room asked for", true, 0.54],
    ["the room given back, the direct links' servers awaited", true, 0.7],
  ] as const)
    test(`the room left (${how}) with ${when}: never back in it`, async () => {
      const n = await inRoom();
      Object.assign(server, { up, iceMs: 1000 });
      cutNow(n);
      await pass(at);
      n[how]();
      expect(n.room).toBeNull();
      server.up = true;
      const rooms: unknown[] = [];
      n.on("room", (r) => rooms.push(r));
      await pass(60);
      expect([n.room, rooms]).toEqual([null, []]);
      // (nor for the server: asked for before he left, left since)
      expect(["join A", "refused A"]).not.toContain(server.said.at(-1) ?? "nothing");
      n.close();
    });

test("another room asked for during the cut: in that one, the first not taken back over it", async () => {
  const n = await inRoom();
  server.iceMs = 1500;
  cutNow(n);
  await pass(0.1);
  const r = n.join("B");
  await pass(30);
  expect([(await r).code, n.room?.code, server.said]).toEqual(["B", "B", ["join B"]]);
  n.close();
});

test("another room asked for during the cut, refused: the first taken back", async () => {
  const n = await inRoom();
  server.refuses = "B";
  cutNow(n);
  await pass(0.1);
  const said = n.join("B").then(
    () => "",
    (e: Error) => e.message,
  );
  await pass(30);
  expect([await said, n.room?.code, server.said]).toEqual(["No such room", "A", ["refused B", "join A"]]);
  n.close();
});
