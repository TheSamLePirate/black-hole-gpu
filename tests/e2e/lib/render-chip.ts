// The render running behind the game, stopped by its chip's ✕ (Sam's M5). A capture that converges saves its picture, ends and takes its
// chip away by itself: between the look at the chip and the click, it may be gone (the mini, 29 Dec 2026, ranger/photo at 100 % — « not
// clickable », nothing in the player's way). Gone with its render ended: that is the end asked for. The render still on: the
// button is really out of reach, and the click's error stands.

export interface ChipPage {
  click(selector: string): Promise<unknown>;
  js<T>(code: string): Promise<T>;
}

export async function stopRender(app: ChipPage): Promise<"stopped" | "ended by itself"> {
  try {
    await app.click("[data-testid=tb-render-stop]");
    return "stopped";
  } catch (e) {
    if (await app.js<boolean>(`document.body.classList.contains("offline")`)) throw e;
    return "ended by itself";
  }
}
