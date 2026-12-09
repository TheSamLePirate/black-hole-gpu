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
  const g = globalThis as { document?: { fonts?: { add(f: unknown): void } } };
  g.document ??= {};
  g.document.fonts ??= { add() {} };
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

test("at 4096² (the standard): the cells and the canvases as before, nothing reduced (negative)", async () => {
  const { DuSet } = await import("../src/a320/du/index");
  const s = new DuSet(CELLS, []);
  expect(s.atlas).toBe(4096);
  const u = units(s);
  expect(u.find((x) => x.name === "ND1")?.cell).toEqual([1024, 2048, 1024, 1024]);
  for (const x of u) expect(x.small).toBeNull();
});
