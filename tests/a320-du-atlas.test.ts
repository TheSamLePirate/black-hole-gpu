import { afterAll, beforeAll, expect, test } from "bun:test";

// (the globals stubbed here given back: the other files of a run see none of them)
const G = globalThis as Record<string, unknown>;
const saved = { OffscreenCanvas: G.OffscreenCanvas, FontFace: G.FontFace, document: G.document };
afterAll(() => {
  for (const [k, v] of Object.entries(saved)) {
    if (v === undefined) delete G[k];
    else G[k] = v;
  }
});

// PLAN-REGLAGES-MACHINES M2 — lightCockpitScreens (Sam's decision of 9 Dec 2026, small machines only): the A320's displays' atlas at
// 2048², each display drawn at 1024² then brought down to its 512² cell. Positive witness: at 2048 the cells are halved, at the same
// fractions, and the part copied is the reduced picture; negative: at 4096 (the standard) the cells and the parts are as before.

type Rec = { w: number; h: number; draws: number };
beforeAll(() => {
  const ctx = (rec: Rec) =>
    new Proxy(
      {},
      {
        get: (_, k) =>
          k === "drawImage"
            ? () => {
                rec.draws++;
              }
            : k === "measureText"
              ? () => ({ width: 10 })
              : () => {},
        set: () => true,
      },
    );
  (globalThis as { OffscreenCanvas?: unknown }).OffscreenCanvas = class {
    rec: Rec;
    constructor(
      public width: number,
      public height: number,
    ) {
      this.rec = { w: width, h: height, draws: 0 };
    }
    getContext() {
      return ctx(this.rec);
    }
  };
  (globalThis as { FontFace?: unknown }).FontFace ??= class {
    load() {
      return Promise.resolve(this);
    }
  };
  const g = globalThis as { document?: { fonts?: { add(f: unknown): void }; documentElement?: { lang?: string } } };
  g.document ??= {};
  g.document.fonts ??= { add() {} };
  // (src/i18n.ts tells the page its language)
  g.document.documentElement ??= {};
});

const CELLS: Record<string, [number, number, number, number]> = { PFD1: [0, 0, 0.25, 0.25], ND1: [0.25, 0.5, 0.25, 0.25] };

type Unit = { name: string; cell: number[]; small: { canvas: { width: number } } | null };
const units = (s: object) => (s as { units: Unit[] }).units;

test("at 2048² (lightCockpitScreens): the cells halved at the same places, each display brought down to 512² (positive)", async () => {
  const { DuSet } = await import("../src/a320/du/index");
  const s = new DuSet(CELLS, [], undefined, 2048);
  expect(s.atlas).toBe(2048);
  const u = units(s);
  expect(u.find((x) => x.name === "PFD1")?.cell).toEqual([0, 0, 512, 512]);
  expect(u.find((x) => x.name === "ND1")?.cell).toEqual([512, 1024, 512, 512]);
  for (const x of u) expect(x.small?.canvas.width).toBe(512);
});

test("another player's cockpit: every display dark with the words, once; then its own pictures again; another craft's atlas: all again", async () => {
  const { DisplaySet } = await import("../src/a320/du/set");
  let drawn = 0;
  const one = () => ({ hz: 10, ready: () => true, draw: () => void drawn++ });
  class Three extends DisplaySet<object> {
    protected override wordsAt(name: string) {
      return name === "GLASS" ? null : super.wordsAt(name);
    }
  }
  const C = { A: [0, 0, 0.25, 0.25], B: [0.25, 0, 0.25, 0.25], GLASS: [0.5, 0, 0.25, 0.25] } as Record<
    string,
    [number, number, number, number]
  >;
  const s = new Three(C, { A: one, B: one, GLASS: one }, 4096, Promise.resolve(), () => true, "test");
  await Promise.resolve();
  expect(s.frame(1, {}).length).toBe(3);
  expect(drawn).toBe(3);
  // (told: the three at once, whatever their rates, no picture of ours drawn; not again while the words are the same)
  expect(s.tell(["NOT RECEIVED", "Ana's displays"]).length).toBe(3);
  expect(s.tell(["NOT RECEIVED", "Ana's displays"])).toEqual([]);
  expect(s.tell(["NOT RECEIVED", "Ben's displays"]).length).toBe(3);
  expect(drawn).toBe(3);
  // (ours again: at once, not a period later)
  expect(s.frame(1.001, {}).length).toBe(3);
  expect(drawn).toBe(6);
  // (another craft's displays came on the atlas between: all drawn again — told or ours)
  s.stale();
  expect(s.frame(1.003, {}).length).toBe(3);
  s.tell(["x"]);
  s.stale();
  expect(s.tell(["x"]).length).toBe(3);
});

test("at 4096² (the standard): the cells and the canvases as before, nothing reduced (negative)", async () => {
  const { DuSet } = await import("../src/a320/du/index");
  const s = new DuSet(CELLS, []);
  expect(s.atlas).toBe(4096);
  const u = units(s);
  expect(u.find((x) => x.name === "ND1")?.cell).toEqual([1024, 2048, 1024, 1024]);
  for (const x of u) expect(x.small).toBeNull();
});
