// The game's buildings kept with the GIS project (docs/PLAN-GIS-VIEWER-AAA.md G5, 5th lot): the building selected — its J8 cell, rank,
// generation, source and place — and the layers joined to the buildings (how, coloured by what) written with the project
// (gis/service.ts keepBuildings) as they change, and put back when the project is read again: the building selected again (its card
// read from its source anew — a cell made since says it stale, and its tint waits for a drawn cell of its generation), the layers
// joined again. And the way back to it: the free camera framed on its place from wherever it went.

import type { BuildingJoins } from "./building-join";
import type { BuildingPick, BuildingSelection } from "./buildings";
import type { GisBuildingsKept } from "./model";

export interface KeepHost {
  buildings: GisBuildingsKept;
  keepBuildings(k: GisBuildingsKept): void;
  layers: { has(id: string): boolean };
  look(from: { lat: number; lon: number; agl: number }, aim: { lat: number; lon: number; agl: number }): string | null;
}

/** the kept form of a pick */
const pickOf = (s: NonNullable<GisBuildingsKept["selected"]>): BuildingPick => ({
  x: s.x,
  y: s.y,
  rank: s.rank,
  generation: s.generation,
  source: s.source,
});
const samePick = (a: BuildingPick | null, b: BuildingPick | null) =>
  !!a && !!b && a.x === b.x && a.y === b.y && a.rank === b.rank && a.generation === b.generation;

/** The selection and the joins written with the project as they change; `restore()` puts back what the project read holds. */
export class BuildingKeep {
  private restoring = false;
  /** restores done (the tests' and the state's measure) */
  restored = { selected: false, joins: 0, failed: 0 };
  constructor(
    private g: KeepHost,
    private sel: BuildingSelection,
    private joins: BuildingJoins,
  ) {
    sel.listen(() => this.write());
    joins.listen(() => this.write());
  }

  /** what the selection and the joins are now, as the project keeps it */
  now(): GisBuildingsKept {
    const p = this.sel.pick;
    const before = this.g.buildings.selected;
    const at = this.sel.card?.at ?? (before && p && samePick(pickOf(before), p) ? before.at : null);
    return {
      selected: p ? { x: p.x, y: p.y, rank: p.rank, generation: p.generation, source: p.source, at: at ? { ...at } : null } : null,
      joins: [...this.joins.joins.values()].map((J) => ({ layerId: J.layerId, by: J.opts.by ?? "auto", field: J.opts.field ?? null })),
    };
  }

  private write() {
    if (this.restoring) return;
    this.g.keepBuildings(this.now());
  }

  /** The project's building selected again and its layers joined again (after the project is read). */
  async restore() {
    const k = this.g.buildings;
    this.restoring = true;
    try {
      if (k.selected && !this.sel.pick) {
        await this.sel.select(pickOf(k.selected));
        this.restored.selected = true;
      }
      for (const j of k.joins) {
        if (!this.g.layers.has(j.layerId) || this.joins.joins.has(j.layerId)) continue;
        try {
          await this.joins.join(j.layerId, { by: j.by, field: j.field ?? null });
          this.restored.joins++;
        } catch (e) {
          this.restored.failed++;
          console.warn("[gis] join not put back", j.layerId, e);
        }
      }
    } finally {
      this.restoring = false;
    }
    // (the card read: its place kept)
    this.write();
  }

  /** the selected building's place (its card's, else the one kept), null without one */
  place(): { lat: number; lon: number } | null {
    const p = this.sel.pick;
    if (!p) return null;
    if (this.sel.card?.at) return this.sel.card.at;
    const k = this.g.buildings.selected;
    return k && samePick(pickOf(k), p) ? k.at : null;
  }

  /** « Back to the building »: the free camera 200 m south of it, 120 m up, looking at it — why not, or null */
  goBack(): string | null {
    const at = this.place();
    if (!at) return this.sel.pick ? "its place is not known yet" : "no building selected";
    return this.g.look({ lat: at.lat - 0.0018, lon: at.lon, agl: 120 }, { lat: at.lat, lon: at.lon, agl: 10 });
  }
}
