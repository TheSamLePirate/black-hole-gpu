// The player's own settings as kept (src/game/prefs.ts): the Game quality by default since 26 Dec 2026 (Sam), the old default — High, kept by
// everyone without a choice — taken for it once, what a player changed left as it is.
import { afterAll, beforeEach, expect, test } from "bun:test";
import { OLD_DEFAULT, readPrefs, writePrefs } from "../src/game/prefs";
import { automaticQuality } from "../src/quality-policy";
import { defaultSettings, QUALITY, type Settings } from "../src/settings";

const kept = new Map<string, string>();
const real = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
    removeItem: (k: string) => void kept.delete(k),
  },
});
afterAll(() => {
  if (real) Object.defineProperty(globalThis, "localStorage", real);
  else delete (globalThis as { localStorage?: unknown }).localStorage;
});
beforeEach(() => kept.clear());

const ratio = (most: number) => Math.min(globalThis.devicePixelRatio ?? 1, most);
const old = (o: Partial<Settings> = {}) =>
  kept.set("kerr.prefs", JSON.stringify({ ...defaultSettings(), ...OLD_DEFAULT, pixelRatio: ratio(1.5), ...o }));
const now = () => ({ ...defaultSettings(), ...readPrefs() }) as Settings;

test("a new player: the Game quality, its figures, governed — the machine's profile applies", () => {
  const d = now();
  expect(d.quality).toBe("game");
  expect(d).toMatchObject(QUALITY.game);
  expect(automaticQuality(d)).toBe(true);
});

test("the old default kept, not chosen: Game, once; High chosen since stays", () => {
  old({ units: "imperial" });
  const s = now();
  expect(s).toMatchObject({ ...QUALITY.game, quality: "game", units: "imperial" });
  Object.assign(s, QUALITY.high, { quality: "high" });
  writePrefs(s);
  expect(now()).toMatchObject({ ...QUALITY.high, quality: "high" });
});

test("a quality chosen or changed by hand before: left as it is", () => {
  for (const o of [{ ...QUALITY.ultra, quality: "ultra" }, { realtimeBudget: 45 }, { dynamicResolution: true }] as Partial<Settings>[]) {
    kept.clear();
    old(o);
    expect(now()).toMatchObject({ quality: "high", ...o });
  }
});
