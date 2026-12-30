import { expect, test } from "bun:test";
import { stopRender } from "./e2e/lib/render-chip";

const page = (clickable: boolean, offline: boolean) => ({
  click: async () => {
    if (!clickable) throw new Error("[data-testid=tb-render-stop] is not clickable: canvas#view");
  },
  js: async <T>() => offline as T,
});

test("the render's ✕ clicked: stopped", async () => {
  expect(await stopRender(page(true, true))).toBe("stopped");
});

test("the capture ended while the test reached for its ✕: no fault", async () => {
  expect(await stopRender(page(false, false))).toBe("ended by itself");
});

test("the ✕ out of reach, the render still on: the fault is said", async () => {
  await expect(stopRender(page(false, true))).rejects.toThrow("not clickable");
});
