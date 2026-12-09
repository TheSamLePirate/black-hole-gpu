import { describe, expect, test } from "bun:test";
import { UiActionRegistry } from "../src/ui/core/actions.ts";

describe("UiActionRegistry (Lot L0)", () => {
  test("registers surfaces, dispatches open/close/toggle, and records side-effect traces", () => {
    let mode = "free";
    let held = false;
    let gisOpen = false;
    const reg = new UiActionRegistry(() => ({ mode, held }));

    reg.registerSurface({
      id: "gis-panel",
      isOpen: () => gisOpen,
      open: () => {
        gisOpen = true;
      },
      close: () => {
        gisOpen = false;
      },
    });

    expect(reg.hasSurface("gis-panel")).toBe(true);
    expect(reg.state()).toEqual({ mode: "free", held: false, openSurfaces: [] });

    const r1 = reg.open("gis-panel", undefined, "bh");
    expect(r1.ok).toBe(true);
    expect(r1.before.openSurfaces).toEqual([]);
    expect(r1.after.openSurfaces).toEqual(["gis-panel"]);

    const r2 = reg.toggle("gis-panel", undefined, "tars");
    expect(r2.ok).toBe(true);
    expect(r2.after.openSurfaces).toEqual([]);

    const trace = reg.trace();
    expect(trace.length).toBe(2);
    expect(trace[0]!.source).toBe("bh");
    expect(trace[1]!.source).toBe("tars");

    mode = "ship";
    held = true;
    expect(reg.state()).toEqual({ mode: "ship", held: true, openSurfaces: [] });
  });

  test("enforces mode constraints and explicit guard refusals without side effects", () => {
    let calls = 0;
    const reg = new UiActionRegistry(() => ({ mode: "photo", held: false }));
    reg.register({
      id: "gis.open",
      label: "Open GIS",
      modes: ["free"],
      run: () => {
        calls++;
      },
    });
    reg.register({
      id: "guarded.act",
      label: "Guarded",
      guard: () => "Not on ground",
      run: () => {
        calls++;
      },
    });

    const badMode = reg.dispatch("gis.open", undefined, "ui");
    expect(badMode.ok).toBe(false);
    expect(badMode.refused).toContain("photo");

    const badGuard = reg.dispatch("guarded.act", undefined, "tars");
    expect(badGuard.ok).toBe(false);
    expect(badGuard.refused).toBe("Not on ground");

    const unknown = reg.dispatch("does.not.exist", undefined, "bh");
    expect(unknown.ok).toBe(false);
    expect(calls).toBe(0);
    expect(reg.trace().length).toBe(3);
  });

  test("a surface that refuses to open says why: not ok, its reason — not « ok » with nothing open (V10 lot 11)", () => {
    const reg = new UiActionRegistry();
    let open = false;
    reg.registerSurface({ id: "sky", isOpen: () => open, open: () => "Stand on the Earth first", close: () => (open = false) });
    const r = reg.open("sky", undefined, "tars");
    expect([r.ok, r.refused, r.after.openSurfaces]).toEqual([false, "Stand on the Earth first", []]);
    reg.registerSurface({ id: "ok", isOpen: () => open, open: () => void (open = true), close: () => (open = false) });
    expect(reg.open("ok").ok).toBe(true);
  });
});
