import { describe, expect, test } from "bun:test";
import { checkSetting, findSettings } from "../../src/ai/settings-tools";
import { defaultSettings, type Settings } from "../../src/settings";
import { OWN_SURFACE, VOYAGE_NUM, VOYAGE_WALLS } from "../../src/settings/bounds";
import { type ControlDef, SCHEMA, SCHEMA_BY_KEY } from "../../src/ui/schema";

// The settings' parity between the ways in (docs/PLAN-VERIFICATION-REELLE.md V9; CLAUDE.md: every action consistent through the
// UI, `__bh` and TARS). The UI's controls are the schema's (ui/schema.ts: a slider within min…max, a toggle, a choice among its
// options, a colour); TARS changes a setting through ai/settings-tools.ts checkSetting, then the Lab's own setSettings (its
// history). Each of the 405 settings, by the REAL checker, at its edges:
//   PAR-1  what the UI can set, TARS can: a number's min, max and middle; each option, by value and by its label; both toggles;
//          a colour; and each setting's default;
//   PAR-2  what the UI cannot, TARS cannot: a number just outside its range, an option not offered, a non-colour, a non-toggle;
//   PAR-3  a setting outside the schema is bounded exactly as its own surface bounds it (settings/bounds.ts — the camera panel's
//          voyage reads the same), or refused and sent to its surface; none takes « any value of its type »;
//   PAR-4  TARS finds each schema setting by its own key (find_settings), so none is out of its reach.
// (`__bh.settings` is the raw state — the automation's handle, as a test writes it —: not a way in for a player, judged nowhere
// here; __bh.tars runs TARS's own tools, the path judged.)

const s = defaultSettings();
const KEYS = Object.keys(s) as (keyof Settings)[];

type V = { id: string; why: string };

function judge(check: typeof checkSetting): V[] {
  const v: V[] = [];
  const ok = (id: string, key: string, value: unknown, want: boolean) => {
    const r = check(key, value, s);
    if (r.ok !== want)
      v.push({ id, why: `${key} = ${JSON.stringify(value)}: ${r.ok ? "accepted" : `refused (${(r as { error: string }).error})`}` });
  };
  for (const d of SCHEMA as ControlDef[]) {
    ok("PAR-1:UI-SETTABLE", d.key, s[d.key], true);
    switch (d.type) {
      case "number": {
        for (const x of [d.min, d.max, (d.min + d.max) / 2]) ok("PAR-1:UI-SETTABLE", d.key, x, true);
        const span = Math.max(Math.abs(d.max - d.min), 1e-12);
        ok("PAR-2:UI-UNSETTABLE", d.key, d.min - span * 1e-3 - 1e-12, false);
        ok("PAR-2:UI-UNSETTABLE", d.key, d.max + span * 1e-3 + 1e-12, false);
        ok("PAR-2:UI-UNSETTABLE", d.key, "not a number", false);
        break;
      }
      case "toggle":
        ok("PAR-1:UI-SETTABLE", d.key, true, true);
        ok("PAR-1:UI-SETTABLE", d.key, false, true);
        ok("PAR-2:UI-UNSETTABLE", d.key, "maybe", false);
        break;
      case "choice":
        for (const o of d.options) {
          ok("PAR-1:UI-SETTABLE", d.key, o.value, true);
          ok("PAR-1:UI-SETTABLE", d.key, o.label, true);
        }
        ok("PAR-2:UI-UNSETTABLE", d.key, "__no such option__", false);
        break;
      case "color":
        ok("PAR-1:UI-SETTABLE", d.key, "#12ab9f", true);
        ok("PAR-2:UI-UNSETTABLE", d.key, "blue", false);
        break;
    }
  }
  // PAR-3
  for (const key of KEYS) {
    if (SCHEMA_BY_KEY.has(key)) continue;
    const n = VOYAGE_NUM[key as keyof typeof VOYAGE_NUM];
    if (n) {
      ok("PAR-3:OWN-SURFACE", key, n.min, true);
      ok("PAR-3:OWN-SURFACE", key, n.max, true);
      ok("PAR-3:OWN-SURFACE", key, n.max * 5 + 1, false);
      ok("PAR-3:OWN-SURFACE", key, n.min - Math.abs(n.min) - 1, false);
    } else if (key === "voyageWall") {
      for (const w of VOYAGE_WALLS) ok("PAR-3:OWN-SURFACE", key, w, true);
      ok("PAR-3:OWN-SURFACE", key, 37, false);
    } else if (OWN_SURFACE[key]) {
      ok("PAR-3:OWN-SURFACE", key, s[key], false);
      ok("PAR-3:OWN-SURFACE", key, "banana", false);
    } else if (typeof s[key] === "boolean") {
      ok("PAR-3:OWN-SURFACE", key, true, true);
      ok("PAR-3:OWN-SURFACE", key, 42, false);
    } else v.push({ id: "PAR-3:OWN-SURFACE", why: `${key}: outside the schema, no bound and no surface declared` });
  }
  return v;
}

describe("the settings' parity: what the UI can set, TARS can — no more", () => {
  test("every setting at its edges, by the real checker (PAR-1..3)", () => {
    const v = judge(checkSetting);
    const by = new Map<string, number>();
    for (const x of v) by.set(x.id, (by.get(x.id) ?? 0) + 1);
    console.log(
      `  ${KEYS.length} settings, ${SCHEMA.length} in the schema; ${[...by].map(([k, n]) => `${k} ×${n}`).join(", ") || "0 violation"}`,
    );
    for (const x of v.slice(0, 15)) console.log(`  ✗ ${x.id}: ${x.why}`);
    expect(v).toEqual([]);
  });

  test("every schema setting found by TARS by its own key (PAR-4)", () => {
    const lost = SCHEMA.filter((d) => !findSettings(d.key, s, 40).some((x) => x.key === d.key)).map((d) => d.key);
    expect(lost).toEqual([]);
  });

  test("positive witness: the checker as it was before V9 — any value of the type outside the schema — is caught (PAR-3)", () => {
    const before: typeof checkSetting = (key, value, st) =>
      SCHEMA_BY_KEY.has(key as keyof Settings)
        ? checkSetting(key, value, st)
        : typeof value === typeof st[key as keyof Settings]
          ? { ok: true, value }
          : { ok: false, error: "type" };
    const v = judge(before);
    expect(v.some((x) => x.id === "PAR-3:OWN-SURFACE" && x.why.startsWith("voyageBeta"))).toBe(true);
    // (and a checker that lets a number past its range: PAR-2)
    const loose: typeof checkSetting = (key, value, st) => {
      const d = SCHEMA_BY_KEY.get(key as keyof Settings);
      return d?.type === "number" && typeof value === "number" ? { ok: true, value } : checkSetting(key, value, st);
    };
    expect(judge(loose).some((x) => x.id === "PAR-2:UI-UNSETTABLE")).toBe(true);
  });

  test("negative witness (A/A): the real checker judged twice, the same", () => {
    expect(judge(checkSetting)).toEqual(judge(checkSetting));
  });
});
