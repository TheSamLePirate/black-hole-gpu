/**
 * Unified HUD Flex Rails (UX-2 — resolves INV-9 fixed-zone collisions).
 *
 * Mounts 6 non-blocking CSS flex rails (top-left, top-center, top-right,
 * bottom-left, bottom-center, bottom-right) so fixed HUD meters, exit pills,
 * captions, and license banners stack cleanly with `gap: 6px` and NEVER overlap
 * regardless of which combination of game modes/flags is active.
 */

export type HudRailId = "rail-tl" | "rail-tc" | "rail-tr" | "rail-bl" | "rail-bc" | "rail-br";

export const HUD_RAIL_IDS: readonly HudRailId[] = ["rail-tl", "rail-tc", "rail-tr", "rail-bl", "rail-bc", "rail-br"];

export type HudRails = Record<HudRailId, HTMLDivElement>;

let cached: HudRails | null = null;

/** Mounts (once) and returns the 6 unified HUD flex rails on document.body. */
export function getHudRails(): HudRails {
  if (cached) return cached;
  const out = {} as HudRails;
  for (const id of HUD_RAIL_IDS) {
    const existing = document.getElementById(id) as HTMLDivElement | null;
    if (existing) {
      out[id] = existing;
      continue;
    }
    const el = document.createElement("div");
    el.id = id;
    el.className = `hud-rail hud-${id}`;
    el.dataset.testid = id;
    document.body.append(el);
    out[id] = el;
  }
  cached = out;
  return out;
}
