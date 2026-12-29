// The player's serial panel on the on-board computer (src/obc/serial.ts, docs/PLAN-LINUX-OBC.md OBC-26): off by default, opened by his
// click and the browser's chooser alone, one port, closed with the machine — and out of the reach of the guest, TARS, Crew and `__bh`.
import { afterEach, expect, test } from "bun:test";
import { pupitreApi } from "../src/pupitre/page";
import { readFileSync } from "node:fs";
import { gameTools } from "../src/ai/game-tools";
import { handleBhRpc, RPC_ROOTS } from "../src/obc/bh-rpc";
import { PlayerSerial, type SerialPage, type SerialSlots } from "../src/obc/serial";

function bench(o: { gesture?: boolean; browser?: boolean; ready?: boolean; choose?: () => Promise<unknown> } = {}) {
  let ready = o.ready ?? true;
  let on: unknown = null;
  let asked = 0;
  const slots: SerialSlots = {
    attach: (b, slot = 0) => ((on = b), slot),
    detach: async () => void (on = null),
    state: () => ({ attached: on !== null, info: { label: "USB 2341:0043" }, phase: "closed", bytesIn: 3, bytesOut: 5 }),
  };
  const page: SerialPage = {
    requestPort: o.browser === false ? null : ((() => (asked++, (o.choose ?? (async () => ({})))())) as SerialPage["requestPort"]),
    gesture: () => o.gesture ?? true,
  };
  const S = new PlayerSerial(
    () => (ready ? slots : null),
    async (p) => p as never,
    page,
  );
  return { S, asked: () => asked, stop: () => void (ready = false) };
}

test("a click, the browser's chooser, then /dev/ttyACM0; never a second one; let go", async () => {
  const { S, asked } = bench();
  expect(S.state()).toMatchObject({ supported: true, connected: false, label: null });
  expect(await S.connect()).toEqual({ ok: true, msg: "Panel connected: /dev/ttyACM0" });
  expect(S.state()).toMatchObject({ connected: true, label: "USB 2341:0043", bytesIn: 3 });
  expect((await S.connect()).ok).toBe(false);
  expect(asked()).toBe(1);
  await S.disconnect();
  expect(S.state().connected).toBe(false);
});

test("without a gesture of the player's, a browser that can, a machine started: the chooser is not even asked", async () => {
  for (const o of [{ gesture: false }, { browser: false }, { ready: false }]) {
    const { S, asked } = bench(o);
    expect({ o, ok: (await S.connect()).ok, asked: asked() }).toEqual({ o, ok: false, asked: 0 });
  }
});

test("the chooser closed, refused; the machine stopped while it was open: nothing connected", async () => {
  const none = bench({ choose: async () => Promise.reject(Object.assign(new Error("no port"), { name: "NotFoundError" })) });
  expect(await none.S.connect()).toEqual({ ok: false, msg: "No port chosen" });
  const denied = bench({ choose: async () => Promise.reject(Object.assign(new Error("denied"), { name: "SecurityError" })) });
  expect(await denied.S.connect()).toEqual({ ok: false, msg: "denied" });
  const late = bench({ choose: async () => (late.stop(), {}) });
  expect((await late.S.connect()).ok).toBe(false);
  expect(late.S.state().connected).toBe(false);
});

const g = globalThis as { __bh?: unknown };
const was = g.__bh;
afterEach(() => {
  g.__bh = was;
});
test("nobody else can: no tool of TARS's, no root of the guest's, no word of `__bh`, Crew's or a room's reaches it", async () => {
  // biome-ignore lint/suspicious/noExplicitAny: the tools' schemas alone are read
  const obc = gameTools({ log: () => [] } as any).find((t) => t.name === "obc")!;
  expect(JSON.stringify(obc.params)).not.toMatch(/serial|ttyACM/i);
  expect(RPC_ROOTS.has("obc")).toBe(false);
  g.__bh = { obc: { serial: { connect: () => "open" } }, settings: {} };
  for (const expr of ["bh.obc.serial.connect()", 'bh["obc"].serial.connect()'])
    expect({ expr, ok: (await handleBhRpc({ op: "eval", expr })).ok }).toEqual({ expr, ok: false });
  // (in the code: its one caller is the manager's button)
  const root = `${import.meta.dir}/..`;
  const callers = [...new Bun.Glob("{src,server}/**/*.ts").scanSync(root), "server.ts"].filter((f) =>
    /PlayerSerial|requestPort|runtime\.serial|obc\.serial/.test(readFileSync(`${root}/${f}`, "utf8")),
  );
  // (and the game's own panel, the Circuit Playground: its port asked for in one place, by one button — the next test)
  expect(callers.sort()).toEqual([
    "src/obc/runtime.ts",
    "src/obc/serial.ts",
    "src/pupitre/host.ts",
    "src/pupitre/web-serial.ts",
    "src/ui/obc-manager.ts",
  ]);
});

test("the game's own panel neither: its port opened by its screen's button alone; one port, one owner", async () => {
  // biome-ignore lint/suspicious/noExplicitAny: the tools' schemas alone are read
  const panel = gameTools({ log: () => [] } as any).find((t) => t.name === "panel")!;
  expect((panel.params!.action as unknown as { enum: string[] }).enum).toEqual(["status", "pages", "page", "test"]);
  expect(RPC_ROOTS.has("pupitre")).toBe(false);
  expect(Object.keys(pupitreApi({} as never)).sort()).toEqual(["page", "pages", "status", "test"]);
  const root = `${import.meta.dir}/..`;
  const callers = [...new Bun.Glob("{src,server}/**/*.ts").scanSync(root)].filter((f) =>
    /\bP\.connect\(|pupitre\.connect\(/.test(readFileSync(`${root}/${f}`, "utf8")),
  );
  expect(callers).toEqual(["src/ui/settings/pupitre.ts"]);
});
