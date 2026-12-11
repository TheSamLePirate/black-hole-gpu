// The Parrot Flypad as a game pad (input/flypad.ts — Sam, 11 Dec 2026): Flypad Studio's protocol (protocol 1, its README) read by
// the link from a fake Flypad Studio (a Bun WebSocket server speaking it: hello, link, battery, state), turned into the standard
// mapping, listed with the browser's pads (gamepad.ts), its taps held for a frame, a stale or a lost pad dropped, the server lost
// and found again; the drone's throttle on its stick (controller/lens.ts); __bh.flypad.
import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { GamepadInput } from "../src/gamepad";
import {
  FLYPAD_DEFAULT_URL,
  FLYPAD_ID,
  FLYPAD_STALE_MS,
  FLYPAD_TAP_MS,
  FLYPAD_TO_STANDARD,
  type FlypadState,
  FlypadLink,
  flypadLink,
  flypadToStandard,
  flypadUrl,
  setFlypadUrl,
} from "../src/input/flypad";

const rest = (o: Partial<FlypadState> = {}): FlypadState => ({
  connected: true,
  left: { x: 0, y: 0 },
  right: { x: 0, y: 0 },
  buttons: { A: false, B: false, "1": false, "2": false, L1: false, L2: false, R1: false, R2: false, Start: false },
  down: [],
  up: [],
  ...o,
});

describe("the Flypad on the standard mapping (pure)", () => {
  test("its sticks: x as they are, y turned (standard: down +); its buttons where an Xbox pad has them", () => {
    const m = flypadToStandard(rest({ left: { x: 0.5, y: 1 }, right: { x: -1, y: -0.25 }, buttons: { A: true, "1": true, R2: true } }));
    expect(m.axes).toEqual([0.5, -1, -1, 0.25]);
    expect(m.buttons.length).toBe(17);
    const on = m.buttons.flatMap((b, i) => (b.pressed ? [i] : []));
    expect(on).toEqual([0, 2, 7]);
    expect(m.buttons[7]).toEqual({ pressed: true, value: 1 });
    expect(Object.values(FLYPAD_TO_STANDARD).sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 9]);
  });

  test("out of range or missing: bounded, zero; a tap read as held; no −0", () => {
    const m = flypadToStandard({ connected: true, left: { x: 3, y: Number.NaN }, right: undefined as never, buttons: {} }, new Set(["B"]));
    expect(m.axes).toEqual([1, 0, 0, 0]);
    expect(Object.is(m.axes[1], -0)).toBe(false);
    expect(m.buttons[1]!.pressed).toBe(true);
  });
});

// (a fake Flypad Studio: the messages it sends on connecting, then what the test pushes)
let server: ReturnType<typeof Bun.serve>;
const clients = new Set<import("bun").ServerWebSocket<unknown>>();
let onOpen: (ws: import("bun").ServerWebSocket<unknown>) => void = () => {};
beforeAll(() => {
  server = Bun.serve({
    port: 0,
    fetch(req, srv) {
      return srv.upgrade(req, { data: undefined }) ? undefined : new Response("no", { status: 400 });
    },
    websocket: {
      open(ws) {
        clients.add(ws);
        onOpen(ws);
      },
      close(ws) {
        clients.delete(ws);
      },
      message() {},
    },
  });
});
afterAll(() => {
  void server.stop(true);
});
const url = () => `ws://localhost:${server.port}/ws`;
const send = (m: object) => {
  for (const c of clients) c.send(JSON.stringify(m));
};
const until = async (f: () => boolean, ms = 2000) => {
  const t0 = Date.now();
  while (!f()) {
    if (Date.now() - t0 > ms) throw new Error("timed out");
    await Bun.sleep(10);
  }
};
const links: FlypadLink[] = [];
afterEach(() => {
  for (const L of links.splice(0)) L.stop();
  flypadLink.stop();
  onOpen = () => {};
});
const linked = async () => {
  const L = new FlypadLink();
  links.push(L);
  onOpen = (ws) => {
    ws.send(JSON.stringify({ type: "hello", protocol: 1, buttons: ["L2", "L1", "R1", "R2", "1", "2", "A", "B", "Start"] }));
    ws.send(JSON.stringify({ type: "link", status: "connected", device: "FLYPAD_1" }));
    ws.send(JSON.stringify({ type: "battery", level: 87 }));
  };
  L.set(url());
  await until(() => L.status !== "connecting");
  return L;
};

describe("the link to Flypad Studio (a fake one)", () => {
  test("off by default; linked: the server, then the pad live once a state comes", async () => {
    const off = new FlypadLink();
    expect(off.status).toBe("off");
    expect(off.read()).toBeNull();
    const L = await linked();
    expect(L.status).toBe("server");
    expect(L.read()).toBeNull();
    send({ type: "state", ...rest({ left: { x: 0.3, y: 0.6 } }) });
    await until(() => L.states > 0);
    expect(L.status).toBe("connected");
    expect([L.link, L.battery]).toEqual(["connected", 87]);
    const p = L.read()!;
    expect(p.id).toBe(FLYPAD_ID);
    expect(p.mapping).toBe("standard");
    expect(p.axes[0]).toBeCloseTo(0.3, 6);
    expect(p.axes[1]).toBeCloseTo(-0.6, 6);
  });

  test("a press shorter than a frame held FLYPAD_TAP_MS, then let go", async () => {
    const L = await linked();
    send({ type: "state", ...rest({ down: ["A"], up: ["A"] }) });
    await until(() => L.states > 0);
    expect(L.read()!.buttons[0]!.pressed).toBe(true);
    await Bun.sleep(FLYPAD_TAP_MS + 20);
    expect(L.read()!.buttons[0]!.pressed).toBe(false);
  });

  test("its witnesses: the pad lost by the server, a state too old, the pad not connected — none read; a state again — read", async () => {
    const L = await linked();
    send({ type: "state", ...rest() });
    await until(() => L.states > 0);
    expect(L.read()).not.toBeNull();
    send({ type: "link", status: "scanning" });
    await until(() => L.link === "scanning");
    expect(L.read()).toBeNull();
    expect(L.status).toBe("server");
    send({ type: "link", status: "connected" });
    send({ type: "state", ...rest({ connected: false }) });
    await until(() => L.states > 1);
    expect(L.read()).toBeNull();
    // (the clock moved past FLYPAD_STALE_MS without a state)
    let t = 0;
    const S = new FlypadLink(undefined, () => t);
    links.push(S);
    onOpen = (ws) => ws.send(JSON.stringify({ type: "state", ...rest() }));
    S.set(url());
    await until(() => S.states > 0);
    expect(S.read()).not.toBeNull();
    t += FLYPAD_STALE_MS + 1;
    expect(S.read()).toBeNull();
  });

  test("the server gone: retried, found again; stopped: let go for good", async () => {
    const L = await linked();
    send({ type: "state", ...rest() });
    await until(() => L.states > 0);
    for (const c of clients) c.close();
    await until(() => L.status === "connecting");
    expect(L.read()).toBeNull();
    await until(() => L.status !== "connecting", 3000);
    send({ type: "state", ...rest() });
    await until(() => L.status === "connected");
    L.stop();
    expect(L.status).toBe("off");
    await Bun.sleep(400);
    expect(clients.size).toBe(0);
  });

  test("listed with the game's pads while live; never while off", async () => {
    const G = new GamepadInput();
    expect(G.list().some((p) => p.id === FLYPAD_ID)).toBe(false);
    onOpen = (ws) => {
      ws.send(JSON.stringify({ type: "link", status: "connected" }));
      ws.send(JSON.stringify({ type: "state", ...rest({ buttons: { Start: true } }) }));
    };
    flypadLink.set(url());
    await until(() => flypadLink.status === "connected");
    const pad = G.list().find((p) => p.id === FLYPAD_ID)!;
    expect(pad).toBeDefined();
    const st = G.poll()!;
    expect(st.id).toBe(FLYPAD_ID);
    expect(st.actions).toContain("settings");
    // (an Xbox pad on beside it: the Flypad still read — the player linked it; its witness: let go, the Xbox pad read)
    const nav = globalThis.navigator as unknown as { getGamepads?: () => unknown[] };
    const was = nav.getGamepads;
    const xbox = {
      id: "Xbox Wireless Controller",
      index: 0,
      connected: true,
      mapping: "standard",
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
    };
    nav.getGamepads = () => [xbox];
    try {
      // (a fresh reader — none remembered: the Xbox pad listed first, the Flypad chosen)
      expect(new GamepadInput().poll()!.id).toBe(FLYPAD_ID);
      flypadLink.set(null);
      expect(G.poll()!.id).toBe("Xbox Wireless Controller");
    } finally {
      nav.getGamepads = was;
    }
    flypadLink.set(null);
    expect(G.list().some((p) => p.id === FLYPAD_ID)).toBe(false);
  });
});

describe("its address", () => {
  test("ws:// or wss:// only; the default when none kept", () => {
    expect(flypadUrl()).toBe(FLYPAD_DEFAULT_URL);
    expect(setFlypadUrl("http://x")).toBe(false);
    expect(setFlypadUrl("ws://10.77.0.1:4747/ws")).toBe(true);
    expect(setFlypadUrl(null)).toBe(true);
  });
});
