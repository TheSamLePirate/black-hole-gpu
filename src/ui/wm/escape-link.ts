// The link between the Escape stack (ui/keys.ts) and the WindowManager (ui/wm/window-manager.ts), in a module of its own with no
// import: keys.ts reaches the WindowManager through its imports, and the two would otherwise read each other half-initialised.

/** A window registered on the Escape stack with its element: the WindowManager brings it to the front (set by it). */
export const escapeLink = { windowOpened: (_el: Element) => {} };
