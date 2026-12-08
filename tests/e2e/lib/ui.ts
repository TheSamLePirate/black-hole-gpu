// The interface's e2e: proofs of the state the measures are taken in (docs/E2E.md, « Les e2e de l'interface : pièges »).
//
// V5c's first run (8 Dec 2026, kerr-mini) measured 40 surfaces and 144 pairs with the title screen open behind them — its
// setup had "left the title" by a wait on a class that went, while the title stayed (Sam saw it in the kiosk window). Every
// figure after it was a figure over the title. A UI measure now proves, before it starts and between its probes, that the game
// is in play — no title, no pause, no settings, no entry veil —, and stops saying what is up when it is not: a measure taken
// over a menu is not reported as one taken in the game. tests/e2e-ui-guard.test.ts keeps every e2e that opens surfaces through
// __bh.ui calling it (or saying in its header which menus it measures over on purpose: `UI-STATE:`).
import type { App } from "./app";

export interface MenusState {
  title: string | null;
  pause: string | null;
  settings: string | null;
  entry: boolean;
}

/** The menus up now (`__bh.menu.state()`): their names — empty: the game is in play. */
export async function menusUp(app: App): Promise<string[]> {
  const m = await app.js<MenusState>("__bh.menu.state()");
  const up: string[] = [];
  if (m.title !== null) up.push(`title (${m.title})`);
  if (m.pause !== null) up.push(`pause (${m.pause})`);
  if (m.settings !== null) up.push(`settings (${m.settings})`);
  if (m.entry) up.push("the entry's veil");
  return up;
}

/** Proof the game is in play before a UI measure: throws, saying what is up and where, when a menu is. */
export async function assertInGame(app: App, where: string): Promise<void> {
  const up = await menusUp(app);
  if (up.length)
    throw new Error(
      `${where}: not in play — ${up.join(", ")} up: the measures would be taken over it (docs/E2E.md, pièges des e2e de l'interface)`,
    );
}
