// The flight plan beside the full-screen chart (docs/PLAN-CARTES-AAA.md C5 — the « Flight plan » window and the mission map before it): the
// mission's objectives; the plan's points, each with its leg, its height and its speed, moved, taken out, flown direct to; new points
// laid by clicking the map while the plan is traced; the cruise, the fuel it takes of the tank, the reserve, the bingo; NAV that flies it.

import type { CameraController } from "../../controls";
import { cruiseBurn } from "../../f35/cruise";
import { fleet } from "../../fleet";
import { FIELD_PATTERN, fuelPlan, gcCourse, gcDist, legs, type Waypoint } from "../../game/flightplan";
import { t, tf, tr } from "../../i18n";
import { isHeli, VESSELS } from "../../vessels";
import { type Airfield } from "../../world/runways";
import { worldSite } from "../../world/fieldsite";
import { numField } from "../fc/dial";
import { el as h } from "../kit";
import { unitsFor } from "../unitsys";

export interface PlanHost {
  camera: CameraController;
  toast(s: string): void;
  /** the chart taken to a place */
  show(lat: number, lon: number): void;
}

const D = Math.PI / 180;
const deg3 = (r: number) => String(((Math.round(r / D) % 360) + 360) % 360).padStart(3, "0");
export const clockOf = (s: number) =>
  !Number.isFinite(s)
    ? "—"
    : s < 3600
      ? `${Math.floor(s / 60)} min ${String(Math.floor(s % 60)).padStart(2, "0")}`
      : `${Math.floor(s / 3600)} h ${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}`;

/** The next free number for a point laid by hand: WP01, WP02 … (those taken out not given again while higher ones stay). */
export function nextName(wps: readonly { name: string }[]): string {
  const n = Math.max(0, ...wps.map((w) => Number(/^WP(\d+)$/.exec(w.name)?.[1] ?? 0))) + 1;
  return `WP${String(n).padStart(2, "0")}`;
}

/** An airfield of the world as a point of the plan: its longest paved runway the field's (PLAN-RADAR-AAA RD13). */
export function fieldPoint(f: Airfield): Waypoint {
  const s = worldSite(f, 600);
  const code = f.icao || f.ident;
  return {
    name: code,
    lat: s?.lat ?? f.lat,
    lon: s?.lon ?? f.lon,
    ...(s ? { field: { icao: code, elev: s.elev ?? f.elev, rwy: s.rwy } } : {}),
  };
}

export class ChartPlan {
  readonly el = h("div", "jm-side");
  /** the point opened (−1: none): the next ones go after it */
  sel = -1;
  /** a click on the map lays a point */
  private trace = false;
  private key = "";
  private at = 0;
  private more = false;

  constructor(private host: PlanHost) {}

  private get route() {
    return this.host.camera.nav.route;
  }
  /** Whether the plan may be edited (a helicopter's too: it flies it by its own way). */
  get editable() {
    return !this.host.camera.followsOther;
  }
  get tracing() {
    return this.trace && this.editable;
  }
  setTracing(on: boolean) {
    this.trace = on;
    this.redo();
  }
  private redo() {
    this.key = "";
    this.at = 0;
  }
  private changed() {
    this.host.camera.routeChanged();
    this.redo();
  }

  /** A point put in after the one opened (else at the end); a plan begun with one starts from here. */
  add(w: Waypoint) {
    const W = this.route.wps;
    const g = this.host.camera.geoNow();
    if (!W.length && g) W.push({ name: "PPOS", lat: g.lat, lon: g.lon });
    const at = this.sel >= 0 && this.sel < W.length ? this.sel + 1 : W.length;
    W.splice(at, 0, w);
    if (this.sel >= 0) this.sel = at;
    this.changed();
  }
  addPlace(lat: number, lon: number, name?: string) {
    this.add({ name: name?.trim().slice(0, 12) || nextName(this.route.wps), lat, lon });
  }
  select(i: number) {
    this.sel = this.sel === i ? -1 : i;
    this.redo();
  }
  remove(i: number) {
    this.route.wps.splice(i, 1);
    if (this.sel >= this.route.wps.length) this.sel = -1;
    this.changed();
  }
  move(i: number, at: { lat: number; lon: number; done: boolean }) {
    const w = this.route.wps[i];
    if (!w) return;
    w.lat = at.lat;
    w.lon = at.lon;
    delete w.field;
    // (the guidance made again once it is let go, not under the hand)
    if (at.done) this.changed();
  }
  direct(i: number) {
    const c = this.host.camera;
    const w = this.route.wps[i];
    const g = c.geoNow();
    if (!w || !g) return;
    if (!c.nav.lnav) c.routeChanged();
    c.nav.lnav?.directTo(i, g);
    this.host.toast(tf("Direct to {0}", w.name));
    this.redo();
  }

  /** A few times a second: what changed drawn again (never under a pressed button or a field being typed in). */
  sync(now: number) {
    if (now - this.at < 300) return;
    this.at = now;
    this.named(this.el.offsetWidth > 0);
    if (this.el.matches(":active") || (this.el.contains(document.activeElement) && document.activeElement instanceof HTMLInputElement))
      return;
    const c = this.host.camera;
    const N = c.nav,
      R = N.route;
    const act = N.last.l?.active ?? N.lnav?.active ?? -1;
    const g = c.geoNow();
    const M = c.mission;
    const U = unitsFor(c.s);
    const first = act >= 0 && act < R.wps.length ? act : 0;
    const L = legs(R);
    let total = 0;
    const rows = R.wps.map((w, i) => {
      const from = i === first && g ? g : i > 0 ? R.wps[i - 1]! : g;
      const past = i < first;
      const dist = from ? gcDist(from, w) : 0;
      if (!past) total += dist;
      const v = g && g.gs > 30 ? g.gs : R.cruiseSpd;
      return { w, i, past, dist, course: from ? gcCourse(from, w) : 0, eta: past ? "" : clockOf(total / v) };
    });
    const jet = !!VESSELS[fleet.active].turbofan;
    const f = jet && L.length ? fuelPlan(R, cruiseBurn) : null;
    const tank = fleet.fuel[fleet.active] ?? 0;
    const bingo = jet ? c.routeBingo() : null;
    const on = N.on.l || N.on.v;
    const key = JSON.stringify([
      M && [M.run.spec.id, M.run.state],
      rows.map((r) => [r.w.name, r.w.alt, r.w.spd, r.i === act, Math.round(r.dist / 400), r.eta.slice(0, -3)]),
      this.sel,
      this.trace,
      this.more,
      on,
      f && Math.round(tank / 20),
      R.cruiseAlt,
      R.cruiseSpd,
      R.reserveKg,
      U.sys,
      this.editable,
    ]);
    if (key === this.key) return;
    this.key = key;
    const scroll = this.el.scrollTop;
    const out: HTMLElement[] = [];
    if (M) {
      out.push(h("h4", "", M.run.spec.title));
      for (const o of M.run.spec.objectives) out.push(h("div", `jm-obj ${M.run.state[o.id]}${o.optional ? " opt" : ""}`, o.text));
    }
    const head = h("h4", "", t("Flight plan"));
    if (rows.length > 1) head.append(h("small", "", `${U.fDist(total, 0)} · ${rows.at(-1)!.eta}`));
    out.push(head);
    if (rows.length) {
      const nav = this.key_(
        "NAV",
        tr({ fr: "Le pilote automatique suit le plan (⇧M)", en: "The autopilot flies the plan (⇧M)" }),
        "rp-nav",
        () => {
          // (a helicopter flies it by its own way — ⇧M's: controller/heliflight.ts)
          this.host.toast(isHeli(fleet.active) ? c.heliSystem("plan") : c.navToggle());
        },
      );
      nav.className = `jm-nav${on ? " lit" : ""}`;
      nav.textContent = on
        ? tr({ fr: "NAV suit le plan", en: "NAV flies the plan" })
        : tr({ fr: "Suivre le plan (NAV)", en: "Fly the plan (NAV)" });
      nav.prepend(h("i"));
      out.push(nav);
    }
    if (!rows.length)
      out.push(
        h(
          "p",
          "jm-none",
          this.trace
            ? tr({ fr: "Cliquez la carte : chaque clic pose un point.", en: "Click the map: each click lays a point." })
            : tr({
                fr: "Cliquez un lieu ou un aérodrome pour y aller ou l'ajouter au plan.",
                en: "Click a place or an airfield to fly there or add it to the plan.",
              }),
        ),
      );
    for (const r of rows) out.push(this.row(r, r.i === act, U));
    if (this.editable) out.push(this.tools(rows.length > 0));
    if (rows.length > 1) out.push(this.cruise(U, f, tank, bingo));
    this.el.replaceChildren(...out);
    this.el.scrollTop = scroll;
  }

  /** The page finds the plan by its name while it shows (__bh.ui's surface, the tests). */
  named(shown: boolean) {
    if (shown) this.el.dataset.testid = "route-panel";
    else delete this.el.dataset.testid;
  }

  private key_(label: string, tip: string, id: string, f: () => void, cls = "") {
    const b = h("button", cls, label) as HTMLButtonElement;
    b.type = "button";
    b.dataset.tip = tip;
    b.dataset.testid = id;
    b.setAttribute("aria-label", tip);
    b.onclick = () => {
      f();
      this.redo();
    };
    return b;
  }

  private row(
    r: { w: Waypoint; i: number; past: boolean; dist: number; course: number; eta: string },
    active: boolean,
    U: ReturnType<typeof unitsFor>,
  ) {
    const { w, i } = r;
    const open = this.sel === i;
    const e = h("div", `jm-wp${active ? " on" : ""}${r.past ? " past" : ""}${open ? " open" : ""}`);
    e.dataset.testid = `rp-wp-${i}`;
    const line = h("div", "jm-wp-l");
    const name = this.key_("", tr({ fr: "Ouvrir ce point", en: "Open this point" }), `jm-wp-${i}`, () => this.select(i), "jm-wp-n");
    name.removeAttribute("aria-label");
    const held = [w.alt !== undefined ? U.fAlt(w.alt) : "", w.spd !== undefined ? U.fSpd(w.spd) : ""].filter(Boolean).join(" · ");
    name.append(h("b", "", w.name), h("small", "", `${deg3(r.course)}° · ${U.fDist(r.dist, 1)}${r.eta ? ` · ${r.eta}` : ""}`));
    if (held) name.append(h("small", "held", held));
    line.append(name);
    if (this.editable) {
      if (!active)
        line.append(
          this.key_(
            "→",
            tr({ fr: "Direct vers ce point", en: "Direct to this point" }),
            `jm-wp-direct-${i}`,
            () => this.direct(i),
            "jm-wp-a",
          ),
        );
      line.append(this.key_("×", t("Remove"), `jm-wp-remove-${i}`, () => this.remove(i), "jm-wp-a"));
    }
    e.append(line);
    if (open && this.editable) e.append(this.opened(w, i, U));
    return e;
  }

  /** A point opened: its name, its height and speed (or the cruise's), its place in the plan. */
  private opened(w: Waypoint, i: number, U: ReturnType<typeof unitsFor>) {
    const R = this.route;
    const box = h("div", "jm-wp-b");
    const name = h("input", "jm-wp-name") as HTMLInputElement;
    name.value = w.name;
    name.maxLength = 12;
    name.setAttribute("aria-label", t("Name"));
    name.onkeydown = (e) => {
      e.stopPropagation();
      if (e.key === "Enter") name.blur();
    };
    name.onchange = () => {
      w.name = name.value.trim().toUpperCase().slice(0, 12) || w.name;
      this.changed();
    };
    const imperial = U.sys === "imperial";
    /** a figure held at this point, or the plan's own: its key takes one for the other */
    const held = (
      label: string,
      unit: string,
      step: number,
      get: () => number | undefined,
      own: number,
      set: (v: number | undefined) => void,
      to: (v: number) => number,
    ) => {
      const v = get();
      const line = h("div", "jm-held");
      const sw = this.key_(
        label,
        tr({ fr: "Imposer cette valeur à ce point, ou laisser celle du plan", en: "Hold this figure at this point, or leave the plan's" }),
        "",
        () => {
          set(v === undefined ? own : undefined);
          this.changed();
        },
        `jm-toggle${v !== undefined ? " on" : ""}`,
      );
      line.append(sw);
      if (v !== undefined) {
        const k = to(1);
        line.append(
          numField(
            label,
            v * k,
            unit,
            step,
            (x) => {
              set(x / k);
              this.changed();
            },
            { min: 0 },
          ).el,
        );
      }
      return line;
    };
    const at = w.field ? w.field.elev + FIELD_PATTERN : R.cruiseAlt;
    const order = h("div", "jm-keys");
    const swap = (d: number) => {
      const W = R.wps,
        j = i + d;
      if (j < 0 || j >= W.length) return;
      [W[i], W[j]] = [W[j]!, W[i]!];
      this.sel = j;
      this.changed();
    };
    order.append(
      this.key_("↑", t("Up"), "", () => swap(-1)),
      this.key_("↓", t("Down"), "", () => swap(1)),
      this.key_(tr({ fr: "Voir", en: "Show" }), tr({ fr: "La carte sur ce point", en: "The map on this point" }), "", () =>
        this.host.show(w.lat, w.lon),
      ),
    );
    box.append(
      name,
      held(
        t("Altitude"),
        imperial ? "ft" : "m",
        imperial ? 500 : 100,
        () => w.alt,
        at,
        (v) => (w.alt = v),
        U.alt,
      ),
      held(
        t("Speed"),
        imperial ? "kt" : "m/s",
        5,
        () => w.spd,
        R.cruiseSpd,
        (v) => (w.spd = v),
        U.spd,
      ),
      order,
    );
    return box;
  }

  private tools(any: boolean) {
    const R = this.route;
    const c = this.host.camera;
    const e = h("div", "jm-keys");
    e.append(
      this.key_(
        tr({ fr: "Tracer", en: "Trace" }),
        tr({
          fr: "Chaque clic sur la carte pose un point, après le point ouvert",
          en: "Each click on the map lays a point, after the one opened",
        }),
        "rp-trace",
        () => (this.trace = !this.trace),
        this.trace ? "on" : "",
      ),
      this.key_(tr({ fr: "D'ici", en: "From here" }), t("The plan starts where the craft is"), "rp-here", () => {
        const g = c.geoNow();
        if (!g) return this.host.toast(t("Not over the Earth"));
        const p: Waypoint = { name: "PPOS", lat: g.lat, lon: g.lon };
        if (R.wps[0]?.name === p.name) R.wps[0] = p;
        else R.wps.unshift(p);
        this.changed();
      }),
    );
    if (any)
      e.append(
        this.key_(tr({ fr: "Retour", en: "Reverse" }), t("The route flown back"), "rp-reverse", () => {
          R.wps.reverse();
          this.changed();
        }),
        this.key_(
          tr({ fr: "Procédures", en: "Procedures" }),
          t("The departure's and the arrival's fixes; the plan's end flown as an ILS approach"),
          "rp-procs",
          () => {
            this.host.toast(c.routeProcedures());
            this.changed();
          },
        ),
        this.key_(tr({ fr: "Effacer", en: "Clear" }), tr({ fr: "Tout le plan effacé", en: "The whole plan cleared" }), "rp-clear", () => {
          R.wps.length = 0;
          this.sel = -1;
          this.changed();
        }),
      );
    return e;
  }

  /** The cruise, and what the plan takes of the tank. */
  private cruise(U: ReturnType<typeof unitsFor>, f: { fuel: number; time: number } | null, tank: number, bingo: number | null) {
    const R = this.route;
    const box = h("div", "jm-cruise");
    if (f) {
      const left = tank - f.fuel;
      const full = Math.max(tank, f.fuel + R.reserveKg, 1);
      const bar = h("div", `jm-fuel${left < R.reserveKg ? " short" : ""}`);
      const used = h("i", "u"),
        res = h("i", "r");
      used.style.width = `${(100 * Math.min(f.fuel, tank)) / full}%`;
      res.style.left = `${(100 * f.fuel) / full}%`;
      res.style.width = `${(100 * R.reserveKg) / full}%`;
      bar.append(used, res);
      const said = h("div", "jm-fuelr");
      said.append(
        h("b", "", `${Math.round(left)} kg`),
        h("span", "", tr({ fr: "à l'arrivée", en: "on arrival" })),
        h("span", "", bingo !== null ? `bingo ${Math.round(bingo)} kg` : ""),
      );
      box.append(h("h4", "", tr({ fr: "Carburant", en: "Fuel" })), bar, said);
    }
    const d = h("details") as HTMLDetailsElement;
    d.open = this.more;
    d.ontoggle = () => (this.more = d.open);
    d.append(h("summary", "", `${tr({ fr: "Croisière", en: "Cruise" })} · ${U.fAlt(R.cruiseAlt)} · ${U.fSpd(R.cruiseSpd)}`));
    const imperial = U.sys === "imperial";
    const kA = U.alt(1),
      kV = U.spd(1);
    d.append(
      numField(
        t("Cruise level"),
        R.cruiseAlt * kA,
        imperial ? "ft" : "m",
        imperial ? 500 : 100,
        (v) => ((R.cruiseAlt = v / kA), this.changed()),
        { min: 0 },
      ).el,
      numField(
        t("Cruise speed"),
        R.cruiseSpd * kV,
        imperial ? "kt" : "m/s",
        5,
        (v) => ((R.cruiseSpd = Math.max(v / kV, 60)), this.changed()),
        { min: 60 * kV },
      ).el,
      numField(t("Reserve"), R.reserveKg, "kg", 50, (v) => ((R.reserveKg = v), this.changed()), { min: 0 }).el,
    );
    box.append(d);
    return box;
  }
}
