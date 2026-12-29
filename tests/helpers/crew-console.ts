// A crew's console against a real flight, with no page (docs/PLAN-CREW-TOUS-APPAREILS.md): its orders given to the real executor and the real
// game tools; what it receives — made, fitted, sent as JSON, read back —; the words its views write.
import { expect } from "bun:test";
import { gameTools } from "../../src/ai/game-tools";
import type { CameraController } from "../../src/controls";
import type { CraftPart } from "../../src/crew/craft/host";
import { Pen } from "../../src/crew/draw/kit";
import type { Scene } from "../../src/crew/draw/scene";
import { type CrewLang, setLang } from "../../src/crew/lang";
import type { CrewView } from "../../src/crew/profile";
import { unitsOf } from "../../src/crew/units";
import { rangerStatus } from "../../src/game/status";
import { type CrewAck, CrewGate } from "../../src/net/crewcmd";
import { type InstrumentSnapshot, readInstruments } from "../../src/net/instruments";
import { CrewExec } from "../../src/ui/crew-exec";
import { crewFamilies, crewSnapshot, fitSnapshot } from "../../src/ui/crew-feed";

export function sent(c: CameraController): InstrumentSnapshot {
  const info = c.flightInfo();
  const raw = JSON.stringify(fitSnapshot(crewSnapshot(c, info, rangerStatus(c.s, c, info, c.nowTime()), c.nowTime(), true)).data);
  expect(raw.length).toBeLessThan(16_384);
  return readInstruments(JSON.parse(raw))!;
}

/** Ann's console and the pilot's executor; `host`: the game's handles the tools need (the drone's, the helicopter's) */
export function console_(
  c: CameraController,
  host: Record<string, unknown> = {},
  { rush, ...o }: { patience?: number; rush?: boolean } = {},
) {
  const tools = gameTools({
    ...{ settings: c.s, camera: c, tools: {}, log: () => [], autoWhy: () => "" },
    ...{ pilotAuto: () => "", pilotHold: () => {}, releaseControls: () => void c.releaseFlight(), key: () => {} },
    ...host,
  } as never).map((x) =>
    // (« set_settings » is the page's: the settings alone here)
    x.name === "set_settings"
      ? {
          ...x,
          run: async (a: Record<string, unknown>) => {
            for (const { key, value } of a.changes as { key: string; value: string }[])
              (c.s as unknown as Record<string, unknown>)[key] = value === "true" ? true : value === "false" ? false : value;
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
    ...o,
  });
  let n = 0;
  const order = async (act: string, args: Record<string, unknown> = {}, lang = "en") => {
    // (at a person's pace: four a second — net/crewcmd.ts)
    if (!rush) await Bun.sleep(255);
    // (an explorer's: no wait, its pace's count new at each order — refused « too many », nothing would be tried — and one name for all,
    //  a world put back answering as the first)
    else (exec as unknown as { gate: CrewGate }).gate = new CrewGate(4);
    await exec.handle(net as never, 2, { kind: "crew-cmd", v: 1, id: rush ? "o" : `o${n++}`, to: 0, act, args, lang });
    return acks.at(-1)!;
  };
  return {
    order,
    /** done */
    async yes(act: string, args: Record<string, unknown> = {}) {
      const r = await order(act, args);
      if (!r.ok) throw new Error(`${act} ${JSON.stringify(args)}: ${r.msg}`);
      return r;
    },
    /** refused, in words */
    async no(act: string, args: Record<string, unknown> = {}) {
      const r = await order(act, args);
      expect([act, args, r.ok]).toEqual([act, args, false]);
      expect(r.msg.length).toBeGreaterThan(5);
      return r.msg;
    },
  };
}

/** the words a view of a craft's part writes; a figure that is not one is a fault */
export function wordsOf(
  s: InstrumentSnapshot,
  l: CrewLang,
  draw: CraftPart | ((p: Pen, r: { x: number; y: number; w: number; h: number }, sc: Scene) => void),
  view: CrewView,
  w = 1100,
  height = 700,
  /** given: the texts written over, or against, one another — filled in */
  glued: string[] = [],
  units: "metric" | "imperial" = "metric",
) {
  const boxes: { x: string; y: number; from: number; to: number }[] = [];
  setLang(l);
  const out: string[] = [];
  // (a fixed-width face: 0.6 of its size a letter)
  const wide = (x: string, t: Record<string, unknown>) => x.length * 0.6 * Number(/([\d.]+)px/.exec(String(t.font))?.[1] ?? 12);
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (t, k) => {
      if (k === "fillText")
        return (x: string, px: number, py: number) => {
          out.push(x);
          const n = wide(x, t);
          const from = t.textAlign === "right" ? px - n : t.textAlign === "center" ? px - n / 2 : px;
          for (const b of boxes) if (Math.abs(b.y - py) < 6 && from < b.to + 2 && from + n > b.from - 2) glued.push(`${b.x} | ${x}`);
          boxes.push({ x, y: py, from, to: from + n });
        };
      if (k === "measureText") return (x: string) => ({ width: wide(x, t) });
      if (k === "createLinearGradient" || k === "createRadialGradient") return () => ({ addColorStop() {} });
      return k in t ? t[k as string] : () => {};
    },
    set: (t, k, v) => ((t[k as string] = v), true),
  });
  const sc = { snap: s, u: unitsOf(units), s: { hdg: 0 }, now: 0, own: null } as unknown as Scene;
  const part = typeof draw === "function" ? null : draw;
  const r = { x: 0, y: 0, w, h: Math.max(height, part?.tall?.[view]?.(w, sc) ?? 0) };
  (part ? part.views![view]! : (draw as (p: Pen, r: object, sc: Scene) => void))(new Pen(ctx as never), r, sc);
  if (process.env.GLUED) for (const x of glued) console.log("GLUED", view, w, x);
  for (const x of out) expect(x).not.toMatch(/NaN|undefined|null|Infinity|\[object/);
  return out;
}
