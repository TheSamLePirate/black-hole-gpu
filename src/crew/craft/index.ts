// The craft's own parts of the console, loaded when one is followed (docs/PLAN-CREW-TOUS-APPAREILS.md L2): a helicopter's, … — an aeroplane's
// and a spacecraft's are the console itself. All of them are fetched once the console is idle in a room, so that a craft changed in flight, a
// weak link or a site put on line meanwhile finds them here. One that cannot be had is said, never an empty screen: the console was updated
// (reloaded, back in its room), or the network is out (asked again when it returns).
import type { PartId } from "../craft-table";
import type { CraftPart } from "./host";

export type PartState = "none" | "loading" | "ready" | "offline" | "outdated";
type Load = () => Promise<{ part: CraftPart }>;

export const PARTS: Record<PartId, Load> = {
  heli: () => import("./heli"),
  shuttle: () => import("./shuttle"),
  drone: () => import("./drone"),
  foot: () => import("./foot"),
  // (every craft's: its exercises)
  school: () => import("./school"),
  // (every spacecraft's views)
  space: () => import("./space"),
  sysmap: () => import("./sysmap"),
};

export class CraftParts {
  private had = new Map<PartId, CraftPart>();
  private at = new Map<PartId, PartState>();
  private under = new Map<PartId, Promise<void>>();
  constructor(
    private changed: (p: PartId) => void,
    /** whether the site now serves another console than this one (null: it cannot be reached) */
    private newer: () => Promise<boolean | null>,
    private parts: Partial<Record<PartId, Load>> = PARTS,
  ) {}
  get(p: PartId | null): CraftPart | null {
    return (p && this.had.get(p)) || null;
  }
  state(p: PartId | null): PartState {
    if (!p || !this.parts[p]) return "none";
    return this.at.get(p) ?? "loading";
  }
  /** a craft's part fetched, if it is not here yet (asked again after it failed) */
  want(p: PartId): Promise<void> {
    const load = this.parts[p];
    if (!load || this.had.has(p)) return Promise.resolve();
    const now = this.under.get(p);
    if (now) return now;
    this.at.set(p, "loading");
    const run = load()
      .then(
        (m) => {
          this.had.set(p, m.part);
          this.at.set(p, "ready");
        },
        async () => void this.at.set(p, (await this.newer()) ? "outdated" : "offline"),
      )
      .then(() => {
        this.under.delete(p);
        this.changed(p);
      });
    this.under.set(p, run);
    return run;
  }
  /** all of them, one after the other */
  async all() {
    for (const p of Object.keys(this.parts) as PartId[]) await this.want(p);
  }
}

/** Whether the page now served names another script than the one running (`src`: this console's): the site was updated. */
export async function siteChanged(page: string, src: string | undefined, get: typeof fetch = fetch): Promise<boolean | null> {
  try {
    const r = await get(page, { cache: "no-store" });
    if (!r.ok) return null;
    return !!src && !(await r.text()).includes(src);
  } catch {
    return null;
  }
}
