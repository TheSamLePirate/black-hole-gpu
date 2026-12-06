// The mission editor (docs/PLAN-AVIATION-AAA.md, P3 — game/missionedit.ts): a mission made on the map — a tool
// chosen, a click places it: the start, a place to reach, to land at, an escort's destination, a SAM, a truck, a
// bunker, a drone, a fighter, an airliner, a real flight (its callsign), a carrier —, each dragged where it should
// be; beside, the mission's words and its conditions (the hour there, the weather, the F-35's variant and stores, the
// time allowed, the objectives one after the other), each unit's objectives (destroy, identify, escort, protect, land
// aboard), its side, when it appears, each place's, the messages along the way. Flown at once, shared as a link,
// kept among one's missions, exported as JSON or one pasted.

import "./missioneditor.css";
import type { CameraController } from "../controls";
import { type Action, checkMission, type MissionSpec, type Objective } from "../game/mission";
import { FORMATION_IDS, FORMATIONS } from "../game/formations";
import {
  type Draft,
  type DraftPlace,
  type DraftUnit,
  draftToSpec,
  GROUND_ROAD,
  missionToHash,
  newDraft,
  specToDraft,
  type UnitRole,
} from "../game/missionedit";
import { lang, t, tf, tr } from "../i18n";
import { onEscapePriority } from "./keys";
import { WAR_TEMPLATES } from "../game/war-templates";
import { measure, preview, snapRoad, timeline } from "../game/missiontools";
import { geocode } from "../game/geocode";
import { SITES } from "../game/sites";
import { fieldByCode } from "../world/runways";
import ROUTES from "../game/war-routes.json";
import { store } from "../util/storage";
import { button, el as h, modal } from "./kit";
import { MapView, type ToScreen } from "./mapview";

export interface EditorHost {
  camera: CameraController;
  toast(s: string): void;
  /** the mission flown (its briefing first) */
  fly(spec: MissionSpec): void;
  /** (W11d) the game's own view over a place (the editor set aside meanwhile); why not, or null */
  view?(lat: number, lon: number, o: { altM?: number; heading?: number }): string | null;
  /** (W11c) the mission simulated: every craft on the war autopilot, followed as a spectator, faster */
  simulate?(spec: MissionSpec): void;
}

type Tool = "start" | "reach" | "land" | "dest" | "route" | "measure" | DraftUnit["kind"];
const AIR = new Set<DraftUnit["kind"]>(["drone", "fighter", "airliner", "traffic"]);
const TOOLS: Tool[] = [
  "start",
  "route",
  "measure",
  "reach",
  "dest",
  "land",
  "sam",
  "tank",
  "truck",
  "bunker",
  "aaa",
  "ship",
  "drone",
  "fighter",
  "airliner",
  "traffic",
  "carrier",
];
const ROLES: UnitRole[] = ["destroy", "identify", "escort", "protect", "land"];

/** One's own missions, kept in this browser. */
const MINE_KEY = "missions.mine";
export const myMissions = (): MissionSpec[] => store.getJSON<MissionSpec[]>(MINE_KEY, []);
export function keepMission(spec: MissionSpec) {
  const all = myMissions().filter((m) => m.id !== spec.id);
  all.unshift(spec);
  store.set(MINE_KEY, JSON.stringify(all.slice(0, 50)));
}
export function dropMission(id: string) {
  store.set(MINE_KEY, JSON.stringify(myMissions().filter((m) => m.id !== id)));
}

/** A mission's link (the page's address with it). */
export const missionLink = (spec: MissionSpec) => `${location.origin}${location.pathname}${missionToHash(spec)}`;

const COL: Record<string, string> = {
  hostile: "#ff4a3a",
  friend: "#5fc8ff",
  neutral: "#f2f4f6",
  carrier: "#4f8dff",
  reach: "#ffb03a",
  land: "#7fe08a",
  dest: "#c58bff",
  start: "#4dff7a",
};

/** a time [s] as m:ss (h:mm:ss past an hour) */
function fmtTime(s: number) {
  if (!Number.isFinite(s)) return "—";
  const x = Math.max(0, Math.round(s));
  const hh = Math.floor(x / 3600),
    mm = Math.floor((x % 3600) / 60),
    ss = x % 60;
  return hh ? `${hh}:${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}` : `${mm}:${String(ss).padStart(2, "0")}`;
}

/** a JSON file given to the player to save */
function download(name: string, x: unknown) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(x, null, 2)], { type: "application/json" }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const KIND_NAMES: Record<string, () => string> = {
  reach: () => t("Reach"),
  destroy: () => t("Destroy"),
  escort: () => t("Escort"),
  protect: () => t("Protect"),
  identify: () => t("Identify"),
  land: () => t("Land"),
  qual: () => t("Qualification"),
  show: () => t("Display"),
  route: () => t("Low route"),
  eclipse: () => t("Eclipse"),
  formation: () => t("Formation"),
};

export class MissionEditor {
  private map: MapView | null = null;
  private close: (() => void) | null = null;
  private side: HTMLElement | null = null;
  private d: Draft = newDraft({ lat: 45, lon: 6 });
  private tool: Tool | null = null;
  private sel: string | null = null;
  private seq = 1;
  /** (W11b) the side's tab; a place asked on the map (the next click its, not a tool's) */
  tab: "map" | "objectives" | "triggers" | "start" | "library" = "map";
  private pick: ((lat: number, lon: number) => void) | null = null;
  /** (W11d) the ruler's points; the preview's time [s] and whether it plays; the undo and redo stacks (the draft as JSON); the search */
  ruler: { lat: number; lon: number }[] = [];
  rulerSpeed = 250;
  previewT: number | null = null;
  private playing = 0;
  private undoStack: string[] = [];
  private redoStack: string[] = [];
  private lastSnap = "";
  private found: { name: string; detail: string; lat: number; lon: number }[] = [];
  private frame: HTMLElement | null = null;
  private unEscapePrio: (() => void) | null = null;

  constructor(private host: EditorHost) {}

  get isOpen() {
    return !!this.close;
  }
  /** the draft (the tests, the automation) */
  get draft() {
    return this.d;
  }

  /** The editor opened on a mission (a copy edited), else on a new one about the craft. */
  open(spec?: MissionSpec) {
    if (this.close) this.close();
    const c = this.host.camera;
    const g = c.geoNow();
    this.d = spec
      ? specToDraft(spec)
      : newDraft(g ? { lat: g.lat, lon: g.lon, alt: g.alt, hdg: (g.track * 180) / Math.PI } : { lat: 45.85, lon: 6.75 });
    if (spec && !spec.id.startsWith("m-")) this.d.id = `${spec.id}-${Date.now().toString(36).slice(-4)}`;
    this.tool = null;
    this.sel = null;
    const map = (this.map ??= new MapView());
    map.setBody("earth");
    map.overlay = (ctx, to) => this.overlay(ctx, to);
    map.onPick = (lat, lon) => this.place(lat, lon);
    map.grab = (px, py) => this.grab(px, py);
    map.onDrop = () => this.refresh();
    const root = h("div", "me");
    const stage = h("div", "me-map");
    stage.append(map.canvas);
    const side = h("div", "me-side");
    this.side = side;
    root.append(stage, side);
    const m = modal({
      title: t("Mission editor"),
      body: [root],
      cls: "me-frame",
      testid: "mission-editor",
      onClose: () => {
        this.close = this.side = null;
        cancelAnimationFrame(this.playing);
        this.playing = 0;
        removeEventListener("keydown", this.keys);
        this.unEscapePrio?.();
        this.unEscapePrio = null;
      },
    });
    this.unEscapePrio = onEscapePriority(() => {
      if (!this.tool) return false;
      this.tool = null;
      this.refresh();
      return true;
    });
    this.close = m.close;
    this.frame = root.closest(".k-modal") as HTMLElement | null;
    this.undoStack = [];
    this.redoStack = [];
    this.lastSnap = "";
    addEventListener("keydown", this.keys);
    // (the draft's start read at that frame, not now: a mission loaded meanwhile — `open()` then `load(spec)`, the library's — kept its
    // place; read at the opening, the map went back to the craft's own, the mission off screen — PV4's editor clip, 2 Dec 2026)
    requestAnimationFrame(() => map.flyTo(this.d.start.lat, this.d.start.lon, 7.5, 1));
    this.refresh();
  }

  // ------------------------------------------------------------------ the map

  /** Everything placed, with its point and colour. */
  private things(): { key: string; lat: number; lon: number; col: string; label: string; r?: number }[] {
    const d = this.d;
    return [
      { key: "start", lat: d.start.lat, lon: d.start.lon, col: COL.start!, label: t("Start") },
      ...d.places.map((p) => ({
        key: p.id,
        lat: p.lat,
        lon: p.lon,
        col: COL[p.role]!,
        label: p.name || this.placeRole(p.role),
        r: p.radius,
      })),
      ...d.units.map((u) => ({
        key: u.id,
        lat: u.lat,
        lon: u.lon,
        col: u.kind === "carrier" ? COL.carrier! : COL[u.side]!,
        label: u.name || u.callsign || this.kindName(u.kind),
      })),
    ];
  }

  private overlay(ctx: CanvasRenderingContext2D, to: ToScreen) {
    const d = this.d;
    ctx.save();
    ctx.font = "600 11px var(--mono, monospace)";
    ctx.lineJoin = ctx.lineCap = "round";
    const label = (s: string, x: number, y: number, col: string) => {
      ctx.lineWidth = 3;
      ctx.strokeStyle = "rgba(0,0,0,0.8)";
      ctx.strokeText(s, x, y);
      ctx.fillStyle = col;
      ctx.fillText(s, x, y);
    };
    const rpx = (lat: number, lon: number, r: number) => Math.abs(to(lat + r / 111_195, lon)[1] - to(lat, lon)[1]);
    for (const p of d.places) {
      const [x, y] = to(p.lat, p.lon);
      ctx.strokeStyle = COL[p.role]!;
      ctx.lineWidth = p.id === this.sel ? 3.5 : 2;
      ctx.setLineDash(p.role === "dest" ? [6, 5] : []);
      ctx.beginPath();
      ctx.arc(x, y, Math.max(rpx(p.lat, p.lon, p.radius), 7), 0, 2 * Math.PI);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    // (the start: an arrow on its heading; the units: their shapes, an aircraft's way)
    const [sx, sy] = to(d.start.lat, d.start.lon);
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate((d.start.hdg * Math.PI) / 180);
    ctx.fillStyle = COL.start!;
    ctx.strokeStyle = "rgba(0,0,0,0.8)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -12);
    ctx.lineTo(8, 9);
    ctx.lineTo(0, 4);
    ctx.lineTo(-8, 9);
    ctx.closePath();
    ctx.stroke();
    ctx.fill();
    ctx.restore();
    for (const u of d.units) {
      const [x, y] = to(u.lat, u.lon);
      const col = u.kind === "carrier" ? COL.carrier! : COL[u.side]!;
      ctx.strokeStyle = col;
      ctx.fillStyle = col;
      ctx.lineWidth = u.id === this.sel ? 3.5 : 2.5;
      ctx.beginPath();
      const k = 8;
      if (u.kind === "carrier") ctx.rect(x - 5, y - 11, 10, 22);
      else if (u.side === "friend") ctx.arc(x, y, k, Math.PI, 2 * Math.PI);
      else if (u.side === "neutral") ctx.rect(x - k * 0.8, y - k * 0.8, k * 1.6, k * 1.6);
      else {
        ctx.moveTo(x, y - k);
        ctx.lineTo(x + k, y);
        ctx.lineTo(x, y + k);
        ctx.lineTo(x - k, y);
        ctx.closePath();
      }
      ctx.stroke();
      // (its flight plan — W11: dashed from it through its points)
      if (u.route?.length) {
        ctx.save();
        ctx.setLineDash([5, 5]);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(x, y);
        for (const p of u.route) ctx.lineTo(...to(p.lat, p.lon));
        ctx.stroke();
        ctx.restore();
        for (const p of u.route) {
          const [px, py] = to(p.lat, p.lon);
          ctx.strokeRect(px - 3, py - 3, 6, 6);
        }
      }
      if (u.kind === "drone" || u.kind === "fighter" || u.kind === "airliner" || u.kind === "traffic" || u.kind === "carrier") {
        const a = (u.hdg * Math.PI) / 180;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + Math.sin(a) * 20, y - Math.cos(a) * 20);
        ctx.stroke();
      }
    }
    for (const th of this.things()) {
      const [x, y] = to(th.lat, th.lon);
      label(th.label, x + 11, y - 9, th.col);
    }
    // (W11d — the ruler: its legs, each its distance and bearing, the total at the end)
    if (this.ruler.length) {
      const M = measure(this.ruler, this.rulerSpeed);
      ctx.strokeStyle = "#ffe066";
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 4]);
      ctx.beginPath();
      this.ruler.forEach((p, i) => (i ? ctx.lineTo(...to(p.lat, p.lon)) : ctx.moveTo(...to(p.lat, p.lon))));
      ctx.stroke();
      ctx.setLineDash([]);
      this.ruler.forEach((p, i) => {
        const [x, y] = to(p.lat, p.lon);
        ctx.beginPath();
        ctx.arc(x, y, 4, 0, 2 * Math.PI);
        ctx.fillStyle = "#ffe066";
        ctx.fill();
        const L = M.legs[i - 1];
        if (L) {
          const [px, py] = to(this.ruler[i - 1]!.lat, this.ruler[i - 1]!.lon);
          label(`${(L.d / 1000).toFixed(1)} km · ${Math.round(L.brg)}°`, (x + px) / 2 + 6, (y + py) / 2 - 6, "#ffe066");
        }
      });
      const last = this.ruler.at(-1)!;
      const [lx, ly] = to(last.lat, last.lon);
      if (this.ruler.length > 1)
        label(`Σ ${(M.total / 1000).toFixed(1)} km · ${fmtTime(M.time)} @ ${this.rulerSpeed} m/s`, lx + 10, ly + 16, "#ffe066");
    }
    // (W11d — the preview: each unit where it is then, a ghost on its heading)
    if (this.previewT !== null) {
      for (const g of preview(d, this.previewT)) {
        if (!g.shown) continue;
        const u = d.units.find((v) => v.id === g.id)!;
        const [x, y] = to(g.lat, g.lon);
        const col = u.kind === "carrier" ? COL.carrier! : COL[u.side]!;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate((g.hdg * Math.PI) / 180);
        ctx.fillStyle = col;
        ctx.globalAlpha = 0.85;
        ctx.beginPath();
        ctx.moveTo(0, -9);
        ctx.lineTo(6, 7);
        ctx.lineTo(0, 3);
        ctx.lineTo(-6, 7);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      const [x0, y0] = to(d.start.lat, d.start.lon);
      label(`T+${fmtTime(this.previewT)}`, x0 - 20, y0 + 26, "#ffffff");
    }
    ctx.restore();
  }

  /** (W11d) the keys while the editor is open: ⌘/Ctrl+Z undo, ⇧⌘/Ctrl+Y redo, Échap drops the tool */
  private keys = (e: KeyboardEvent) => {
    if (!this.close || (e.target as HTMLElement)?.closest?.("input,textarea,select")) return;
    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.key.toLowerCase() === "z") {
      e.preventDefault();
      e.stopPropagation();
      if (e.shiftKey) this.redo();
      else this.undo();
    } else if (mod && e.key.toLowerCase() === "y") {
      e.preventDefault();
      e.stopPropagation();
      this.redo();
    } else if (e.key === "Escape" && this.tool) {
      e.stopPropagation();
      this.tool = null;
      this.refresh();
    }
  };

  /** the change before the last undone (its draft as it was) */
  undo() {
    if (this.undoStack.length < 2) return;
    this.redoStack.push(this.undoStack.pop()!);
    this.d = JSON.parse(this.undoStack.at(-1)!) as Draft;
    this.lastSnap = this.undoStack.at(-1)!;
    this.refresh(false);
  }
  redo() {
    const s = this.redoStack.pop();
    if (!s) return;
    this.undoStack.push(s);
    this.d = JSON.parse(s) as Draft;
    this.lastSnap = s;
    this.refresh(false);
  }

  /** A click: the tool's thing placed there (else what is under it selected). */
  private place(lat: number, lon: number) {
    const d = this.d;
    // (a place asked by a field — W11b: a zone's centre, a gate, a course's point)
    if (this.pick) {
      const f = this.pick;
      this.pick = null;
      f(lat, lon);
      this.map?.request();
      this.refresh();
      return;
    }
    const tool = this.tool;
    if (!tool) {
      const map = this.map!;
      const [px, py] = map.toScreen(lat, lon);
      const hit = this.things().find((th) => {
        const [x, y] = map.toScreen(th.lat, th.lon);
        return Math.hypot(x - px, y - py) < 14;
      });
      this.sel = hit?.key ?? null;
      this.refresh();
      return;
    }
    const id = `${tool}${this.seq++}`;
    // (W11 — a flight plan: a point added to the selected aircraft's, at its height)
    if (tool === "route") {
      const u = d.units.find((v) => v.id === this.sel);
      if (!u || !AIR.has(u.kind)) return;
      (u.route ??= []).push({ lat, lon, alt: u.alt });
      this.map?.request();
      this.refresh();
      return;
    }
    // (W11d — the ruler: a point added; its legs measured on the ellipsoid)
    if (tool === "measure") {
      this.ruler.push({ lat, lon });
      this.map?.request();
      this.refresh();
      return;
    }
    if (tool === "start") Object.assign(d.start, { lat, lon });
    else if (tool === "reach" || tool === "land" || tool === "dest") {
      if (tool === "dest") d.places = d.places.filter((p) => p.role !== "dest");
      d.places.push({ id, lat, lon, radius: tool === "reach" ? 3000 : tool === "land" ? 4000 : 15_000, role: tool, name: "" });
    } else {
      const air = tool === "drone" || tool === "fighter" || tool === "airliner" || tool === "traffic";
      const toStart = (Math.atan2((d.start.lon - lon) * Math.cos((lat * Math.PI) / 180), d.start.lat - lat) * 180) / Math.PI;
      const u: DraftUnit = {
        id,
        kind: tool,
        name: tool === "sam" ? "SA-6" : tool === "fighter" ? "Bandit" : "",
        lat,
        lon,
        alt: tool === "drone" ? 4000 : tool === "fighter" ? 6000 : tool === "airliner" || tool === "traffic" ? 10_000 : 0,
        hdg: air ? Math.round((toStart + 360) % 360) : 0,
        side: tool === "airliner" || tool === "traffic" ? "neutral" : "hostile",
        carrier: tool === "carrier" ? "ford" : undefined,
        roles: tool === "carrier" ? ["land"] : tool === "airliner" || tool === "traffic" ? ["identify"] : ["destroy"],
      };
      // (W11d — a vehicle dropped near a war road: on it, a convoy's — its place along it, its heading)
      if (GROUND_ROAD.has(tool)) {
        const r = snapRoad({ lat, lon });
        if (r) {
          u.road = { id: r.id, s: Math.round(r.s), speed: 9, convoy: r.id };
          u.lat = r.lat;
          u.lon = r.lon;
          this.host.toast(tf("On the road {0}, {1} m along", r.id, Math.round(r.s)));
        }
      }
      d.units.push(u);
    }
    this.sel = tool === "start" ? "start" : id;
    this.map?.request();
    this.refresh();
  }

  /** A press on something placed: it dragged. */
  private grab(px: number, py: number) {
    const map = this.map!;
    const hit = this.things().find((th) => {
      const [x, y] = map.toScreen(th.lat, th.lon);
      return Math.hypot(x - px, y - py) < 12;
    });
    if (!hit) return null;
    const d = this.d;
    const obj: { lat: number; lon: number } | undefined =
      hit.key === "start" ? d.start : (d.places.find((p) => p.id === hit.key) ?? d.units.find((u) => u.id === hit.key));
    if (!obj) return null;
    this.sel = hit.key;
    return (lat: number, lon: number) => {
      obj.lat = lat;
      obj.lon = lon;
    };
  }

  // ------------------------------------------------------------------ the side

  private kindName(k: DraftUnit["kind"]): string {
    const n: Record<DraftUnit["kind"], string> = {
      sam: t("SAM"),
      tank: t("Tank"),
      truck: t("Truck"),
      bunker: t("Bunker"),
      drone: t("Drone"),
      fighter: t("Fighter"),
      airliner: t("Airliner"),
      traffic: t("Real flight"),
      carrier: t("Carrier"),
      ship: t("Enemy ship"),
      aaa: t("Anti-aircraft gun"),
    };
    return n[k];
  }
  private placeRole(r: DraftPlace["role"]) {
    return r === "reach" ? t("Place to reach") : r === "land" ? t("Airfield to land at") : t("Escort's destination");
  }
  private toolName(tl: Tool) {
    return tl === "start"
      ? t("Start")
      : tl === "reach"
        ? t("Place to reach")
        : tl === "land"
          ? t("Airfield to land at")
          : tl === "dest"
            ? t("Escort's destination")
            : tl === "route"
              ? t("Flight plan point")
              : tl === "measure"
                ? t("Measure")
                : this.kindName(tl);
  }

  private input(value: string | number, on: (v: string) => void, o: { type?: string; cls?: string; place?: string; testid?: string } = {}) {
    const i = h("input", `me-in ${o.cls ?? ""}`);
    i.type = o.type ?? "text";
    i.value = String(value);
    if (o.place) i.placeholder = o.place;
    if (o.testid) i.dataset.testid = o.testid;
    i.onchange = () => {
      on(i.value);
      this.map?.request();
    };
    return i;
  }
  private select<T extends string>(value: T, opts: [T, string][], on: (v: T) => void) {
    const s = h("select", "me-in me-sel");
    for (const [v, l] of opts) {
      const o = h("option", "", l);
      o.value = v;
      o.selected = v === value;
      s.append(o);
    }
    s.onchange = () => {
      on(s.value as T);
      this.map?.request();
      this.refresh();
    };
    return s;
  }
  private check(on0: boolean, label: string, on: (v: boolean) => void) {
    const l = h("label", "me-check");
    const c = h("input");
    c.type = "checkbox";
    c.checked = on0;
    c.onchange = () => {
      on(c.checked);
      this.refresh();
    };
    l.append(c, document.createTextNode(` ${label}`));
    return l;
  }
  private row(label: string, ...els: (HTMLElement | Text)[]) {
    const r = h("div", "me-row");
    r.append(h("span", "me-lbl", label), ...els);
    return r;
  }

  private refresh(snapshot = true) {
    const S = this.side;
    if (!S) return;
    const d = this.d;
    // (W11d — each change a step back: the draft as JSON, kept when it differs from the last)
    if (snapshot) {
      const j = JSON.stringify(d);
      if (j !== this.lastSnap) {
        this.undoStack.push(j);
        if (this.undoStack.length > 120) this.undoStack.shift();
        this.redoStack = [];
        this.lastSnap = j;
      }
    }
    const parts: HTMLElement[] = [];
    // (W11b — every option, in tabs: the map and its units, the objectives, the triggers, the start and its conditions, the library)
    parts.push(this.tabBar());
    parts.push(this.toolbar());
    if (this.tab === "map") {
      parts.push(...this.mapTools());
      parts.push(
        this.row(
          t("Title"),
          this.input(d.title, (v) => (d.title = v), { place: t("A name for it"), testid: "me-title" }),
        ),
      );
      const brief = h("textarea", "me-in me-brief");
      brief.value = d.brief;
      brief.placeholder = t("The briefing (else its objectives)");
      brief.onchange = () => (d.brief = brief.value);
      parts.push(brief);
      // the tools
      parts.push(h("h4", "me-h", t("Place on the map")));
      const tools = h("div", "me-tools");
      for (const tl of TOOLS)
        tools.append(
          button({
            label: this.toolName(tl),
            on: this.tool === tl,
            testid: `me-tool-${tl}`,
            onClick: () => {
              this.tool = this.tool === tl ? null : tl;
              this.refresh();
            },
          }),
        );
      parts.push(tools);
      parts.push(
        h(
          "p",
          "me-note",
          this.tool === "route"
            ? t("Select an aircraft, then click the map: its flight plan's next point.")
            : this.tool
              ? tf("Click the map: {0}. Drag what is placed.", this.toolName(this.tool))
              : t("A tool, then a click on the map. Drag what is placed; a click selects."),
        ),
      );
      // the conditions
      // the units and the places
      parts.push(h("h4", "me-h", t("Units and places")));
      if (!d.units.length && !d.places.length) parts.push(h("p", "me-note", t("Nothing placed yet.")));
      for (const u of d.units) parts.push(this.unitCard(u));
      for (const p of d.places) parts.push(this.placeCard(p));
    }
    if (this.tab === "start") {
      parts.push(h("h4", "me-h", t("Conditions")));
      parts.push(
        this.row(
          t("Start"),
          this.input(Math.round(d.start.alt), (v) => (d.start.alt = Math.max(0, +v || 0)), { type: "number", cls: "me-num" }),
          h("span", "me-unit", "m"),
          this.input(Math.round(d.start.hdg), (v) => (d.start.hdg = ((+v % 360) + 360) % 360), { type: "number", cls: "me-num" }),
          h("span", "me-unit", "°"),
          this.input(Math.round(d.start.speed), (v) => (d.start.speed = Math.max(0, +v || 0)), { type: "number", cls: "me-num" }),
          h("span", "me-unit", "m/s"),
        ),
        this.row(
          t("F-35"),
          this.select(
            d.variant,
            [
              ["B", "F-35B"],
              ["C", "F-35C"],
            ],
            (v) => (d.variant = v),
          ),
          this.select(
            d.loadout,
            [
              ["aa", t("air-to-air")],
              ["ag", t("air-to-ground")],
              ["gun", t("gun only")],
              ["as", t("anti-ship")],
            ],
            (v) => (d.loadout = v),
          ),
        ),
        this.row(
          t("Hour"),
          this.input(d.hour ?? "", (v) => (d.hour = v === "" ? undefined : Math.max(0, Math.min(23.99, +v))), {
            type: "number",
            cls: "me-num",
            place: t("now"),
          }),
          h("span", "me-unit", t("h local")),
          this.select(
            d.weather,
            [
              ["fair", t("fair")],
              ["cloudy", t("cloudy")],
              ["overcast", t("overcast")],
              ["rain", t("rain")],
              ["storm", t("storm")],
              ["fog", t("fog")],
              ["windy", t("windy")],
            ],
            (v) => (d.weather = v),
          ),
        ),
        this.row(
          t("Time allowed"),
          this.input(d.limit, (v) => (d.limit = Math.max(1, +v || 30)), { type: "number", cls: "me-num" }),
          h("span", "me-unit", "min"),
        ),
        this.check(d.chain, t("Objectives one after the other"), (v) => (d.chain = v)),
        // (W11 — the fleet: the AI wingmen with the player; a carrier's deck to start from)
        this.row(
          t("Wingmen"),
          this.select(
            String(d.startMore?.wingmen ?? 0) as "0",
            [
              ["0", "0"],
              ["1", "1"],
              ["2", "2"],
              ["3", "3"],
            ],
            (v) => {
              d.startMore = { ...(d.startMore ?? {}), wingmen: +v || undefined };
            },
          ),
          this.select(
            (d.startMore?.carrier ?? "") as string,
            [
              ["", t("in the air")],
              ...d.units
                .filter((u) => u.kind === "carrier")
                .map((u) => [u.id, tf("on the deck of {0}", u.name || this.kindName("carrier"))] as [string, string]),
            ],
            (v) => (d.startMore = { ...(d.startMore ?? {}), carrier: v || undefined }),
          ),
        ),
      );
      parts.push(...this.startMore());
    }
    if (this.tab === "objectives") {
      parts.push(...this.objectivesTab());
    }
    if (this.tab === "triggers") {
      // the messages
      parts.push(h("h4", "me-h", t("Messages")));
      d.msgs.forEach((m, i) => {
        const del = button({ icon: "close", title: t("Remove"), onClick: () => (d.msgs.splice(i, 1), this.refresh()) });
        parts.push(
          this.row(
            "",
            this.input(m.at, (v) => (m.at = Math.max(0, +v || 0)), { type: "number", cls: "me-num" }),
            h("span", "me-unit", "s"),
            this.input(m.text, (v) => (m.text = v), { cls: "me-grow" }),
            del,
          ),
        );
      });
      parts.push(button({ label: t("Add a message"), onClick: () => (d.msgs.push({ at: 30, text: "" }), this.refresh()) }));
      parts.push(...this.triggersTab());
    }
    if (this.tab === "library") {
      // (W11 — the war's templates: a mission begun from one, edited from there)
      parts.push(h("h4", "me-h", t("War templates")));
      const tpl = h("div", "me-tools");
      for (const T of WAR_TEMPLATES)
        tpl.append(
          button({
            label: tr(T.title),
            testid: `me-tpl-${T.id}`,
            onClick: () => {
              this.d = specToDraft(T.make());
              this.d.id = `m-${Date.now().toString(36)}`;
              this.sel = null;
              this.map?.request();
              this.refresh();
            },
          }),
        );
      parts.push(tpl);
      parts.push(...this.libraryTab());
    }
    // what is wrong; the actions
    const { errors } = draftToSpec(d);
    if (errors.length) parts.push(h("p", "me-err", errors.join(" · ")));
    const acts = h("div", "me-acts");
    acts.append(
      button({ label: t("Fly it"), kind: "primary", testid: "me-fly", onClick: () => this.act("fly") }),
      button({ label: t("Simulate"), testid: "me-simulate", onClick: () => this.act("simulate") }),
      button({ label: t("Copy the link"), testid: "me-link", onClick: () => this.act("link") }),
      button({ label: t("Keep"), testid: "me-keep", onClick: () => this.act("keep") }),
      button({ label: t("Export JSON"), onClick: () => this.act("json") }),
      button({ label: t("Paste JSON"), onClick: () => this.paste() }),
    );
    parts.push(acts);
    S.replaceChildren(...parts);
    this.map?.request();
  }

  // ------------------------------------------------------------------ W11d: the tools (Sam, 2 Dec 2026: « tous les outils nécessaires pour
  // prévisualiser, planifier, mesurer, placer des objets… afin de pouvoir facilement créer des missions »)

  /** undo, redo (⌘Z, ⇧⌘Z) — always at hand above the tabs' contents */
  private toolbar() {
    const bar = h("div", "me-acts me-bar");
    bar.append(
      button({ label: "↶", title: t("Undo (⌘Z)"), testid: "me-undo", onClick: () => this.undo() }),
      button({ label: "↷", title: t("Redo (⇧⌘Z)"), testid: "me-redo", onClick: () => this.redo() }),
      h(
        "span",
        "me-unit",
        tf("{0} unit(s) · {1} place(s) · {2} trigger(s)", this.d.units.length, this.d.places.length, this.d.extra.length),
      ),
    );
    return bar;
  }

  /** the map's tools: a place searched, the ruler, the preview in time, the game's view over what is selected */
  private mapTools(): HTMLElement[] {
    const out: HTMLElement[] = [];
    // (a place, an airfield by its code, an address: found, the map flown there; « here » sets the start or adds a place to reach)
    const q = this.input("", () => {}, { cls: "me-grow", place: t("A place, an airfield (LFTH), an address…"), testid: "me-search" });
    const go = button({ label: t("Search"), testid: "me-search-go", onClick: () => void this.search(q.value) });
    q.onkeydown = (e) => e.key === "Enter" && void this.search(q.value);
    out.push(this.row(t("Find"), q, go));
    for (const f of this.found.slice(0, 5)) {
      const r = this.row(
        "",
        h("b", "me-grow", f.detail ? `${f.name} — ${f.detail}` : f.name),
        button({ label: t("Go"), onClick: () => this.map?.flyTo(f.lat, f.lon, 10, 0.6) }),
        button({ label: t("Start here"), onClick: () => (Object.assign(this.d.start, { lat: f.lat, lon: f.lon }), this.refresh()) }),
        button({
          label: t("Place to reach"),
          onClick: () => (
            this.d.places.push({ id: `reach${this.seq++}`, lat: f.lat, lon: f.lon, radius: 3000, role: "reach", name: f.name }),
            this.refresh()
          ),
        }),
      );
      r.classList.add("me-found");
      out.push(r);
    }
    // (the ruler: its total, its time at a speed — the « Measure » tool adds its points)
    if (this.ruler.length) {
      const M = measure(this.ruler, this.rulerSpeed);
      out.push(
        this.row(
          t("Ruler"),
          h("b", "", `${(M.total / 1000).toFixed(2)} km`),
          h("span", "me-unit", `${M.legs.length} ${t("legs")} · ${fmtTime(M.time)} @`),
          this.input(this.rulerSpeed, (v) => ((this.rulerSpeed = Math.max(1, +v || 250)), this.refresh()), {
            type: "number",
            cls: "me-num",
          }),
          h("span", "me-unit", "m/s"),
          button({ label: t("Clear"), testid: "me-ruler-clear", onClick: () => ((this.ruler = []), this.map?.request(), this.refresh()) }),
        ),
      );
    }
    // (the preview: every unit where it is at a time of the mission — its flight plan, its road, its heading —, played at ×30)
    const lim = this.d.limit * 60;
    const sl = h("input", "me-in me-grow");
    sl.type = "range";
    sl.min = "0";
    sl.max = String(lim);
    sl.step = "5";
    sl.value = String(this.previewT ?? 0);
    sl.dataset.testid = "me-preview";
    sl.oninput = () => {
      this.previewT = +sl.value;
      this.map?.request();
      out0.textContent = `T+${fmtTime(this.previewT)}`;
    };
    const out0 = h("span", "me-unit", this.previewT === null ? t("off") : `T+${fmtTime(this.previewT)}`);
    const play = button({
      label: this.playing ? "❚❚" : "▶",
      title: t("Play the preview"),
      testid: "me-preview-play",
      onClick: () => {
        if (this.playing) {
          cancelAnimationFrame(this.playing);
          this.playing = 0;
          this.refresh(false);
          return;
        }
        let last = performance.now();
        this.previewT ??= 0;
        const step = (now: number) => {
          this.previewT = Math.min(lim, (this.previewT ?? 0) + ((now - last) / 1000) * 30);
          last = now;
          sl.value = String(this.previewT);
          out0.textContent = `T+${fmtTime(this.previewT)}`;
          this.map?.request();
          this.playing = this.previewT < lim ? requestAnimationFrame(step) : 0;
        };
        this.playing = requestAnimationFrame(step);
        this.refresh(false);
      },
    });
    const stop = button({
      label: "■",
      title: t("Preview off"),
      onClick: () => (
        (this.previewT = null), cancelAnimationFrame(this.playing), (this.playing = 0), this.map?.request(), this.refresh(false)
      ),
    });
    out.push(this.row(t("Preview"), play, stop, sl, out0));
    // (the game's own view over what is selected: the editor set aside, a button brings it back)
    const sel =
      this.d.units.find((u) => u.id === this.sel) ??
      this.d.places.find((p) => p.id === this.sel) ??
      (this.sel === "start" ? this.d.start : null);
    if (sel && this.host.view)
      out.push(
        this.row(
          t("Selected"),
          button({
            label: t("See it in the game"),
            testid: "me-view",
            onClick: () => {
              const u = sel as { lat: number; lon: number; alt?: number; hdg?: number };
              const why = this.host.view!(u.lat, u.lon, { altM: Math.max(400, (u.alt ?? 0) + 600), heading: u.hdg });
              if (why) this.host.toast(why);
              else this.aside();
            },
          }),
        ),
      );
    return out;
  }

  /** the editor set aside (the game's view seen), a button to come back */
  private aside() {
    const F = this.frame;
    if (!F) return;
    F.style.display = "none";
    const back = button({ label: t("Back to the editor"), kind: "primary", testid: "me-back" });
    back.classList.add("me-back");
    back.onclick = () => {
      F.style.display = "";
      back.remove();
      this.map?.request();
    };
    document.body.append(back);
  }

  /** places found: an airfield by its code, the game's sites, then the atlas's search */
  async search(text: string) {
    const q = text.trim();
    if (q.length < 2) return;
    const out: typeof this.found = [];
    const n = q.toLowerCase();
    for (const s of SITES)
      if (s.body === "earth" && (s.icao?.toLowerCase() === n || s.name.toLowerCase().includes(n)))
        out.push({ name: s.icao ?? s.name, detail: s.name, lat: s.lat, lon: s.lon });
    if (/^[A-Za-z0-9-]{3,7}$/.test(q)) {
      const f = await fieldByCode(q).catch(() => null);
      if (f) out.push({ name: f.icao || f.ident, detail: f.name ?? "", lat: f.lat, lon: f.lon });
    }
    // (an airfield or a site found by its code or name: that one alone — the address search's near-namesakes, « Lith », « Littlefield »,
    // only drowned it)
    if (out.length === 0) {
      const mv = this.map;
      const mid = mv ? mv.placeAt(mv.canvas.clientWidth / 2, mv.canvas.clientHeight / 2) : null;
      const c = mid ? { lat: mid[0], lon: mid[1] } : this.d.start;
      const g = await geocode(q, { lang: lang === "fr" ? "fr" : "en", near: { lat: c.lat, lon: c.lon }, limit: 5 }).catch(() => []);
      out.push(...g.map((x) => ({ name: x.name, detail: x.detail, lat: x.lat, lon: x.lon })));
    }
    this.found = out;
    if (out[0]) this.map?.flyTo(out[0].lat, out[0].lon, 10, 0.6);
    else this.host.toast(t("Nothing found"));
    this.refresh(false);
  }

  /** (the triggers' tab) the timeline: the appearances, the messages, the timed triggers on the mission's time */
  private timelineBar() {
    const T = timeline(this.d);
    const lim = Math.max(60, this.d.limit * 60);
    const bar = h("div", "me-timeline");
    bar.dataset.testid = "me-timeline";
    for (const e of T) {
      const m = h("span", `me-tl me-tl-${e.kind}`);
      m.style.left = `${Math.min(100, (e.t / lim) * 100)}%`;
      m.title = `T+${fmtTime(e.t)} ${e.label}`;
      bar.append(m);
    }
    const legend = h("div", "me-tl-legend");
    legend.append(
      h("span", "me-tl-k me-tl-appear", t("appears")),
      h("span", "me-tl-k me-tl-say", t("message")),
      h("span", "me-tl-k me-tl-trigger", t("trigger")),
      h("span", "me-unit", `0 → ${fmtTime(lim)}`),
    );
    const box = h("div", "me-card");
    box.append(bar, legend);
    return box;
  }

  // ------------------------------------------------------------------ W11b: every option (Sam, 2 Dec 2026: « un éditeur de mission AAA
  // avec toutes les options, afin de créer n'importe quelle mission », « avec possibilité de sauvegarder, exporter/importer des missions »)

  private tabBar() {
    const bar = h("div", "me-tabs");
    const tabs: [MissionEditor["tab"], string][] = [
      ["map", t("Map")],
      ["objectives", t("Objectives")],
      ["triggers", t("Triggers")],
      ["start", t("Start")],
      ["library", t("Library")],
    ];
    for (const [k, label] of tabs) {
      const b = button({ label, on: this.tab === k, testid: `me-tab-${k}`, onClick: () => ((this.tab = k), this.refresh()) });
      bar.append(b);
    }
    return bar;
  }

  /** a zone's fields: its centre (typed, or the next click on the map) and radius */
  private zoneRow(label: string, z: { lat: number; lon: number; radius: number }) {
    return this.row(
      label,
      this.input(z.lat.toFixed(4), (v) => (z.lat = +v || z.lat), { cls: "me-num" }),
      this.input(z.lon.toFixed(4), (v) => (z.lon = +v || z.lon), { cls: "me-num" }),
      this.input(Math.round(z.radius / 100) / 10, (v) => (z.radius = Math.max(200, (+v || 1) * 1000)), { type: "number", cls: "me-num" }),
      h("span", "me-unit", "km"),
      button({
        label: "⌖",
        title: t("On the map"),
        on: !!this.pick,
        onClick: () => {
          this.pick = (lat, lon) => Object.assign(z, { lat, lon });
          this.host.toast(t("Click the map: the place"));
        },
      }),
    );
  }

  /** the start's other options: the fuel, the formation; the date in UTC; the weather's wind, clouds, swell, aurora; a team's roles */
  private startMore(): HTMLElement[] {
    const d = this.d;
    const S = (d.startMore ??= {});
    const W = (d.weatherMore ??= {});
    const out: HTMLElement[] = [];
    out.push(
      this.row(
        t("Fuel"),
        this.input(Math.round((S.fuel ?? 1) * 100), (v) => (S.fuel = Math.min(1, Math.max(0.05, (+v || 100) / 100))), {
          type: "number",
          cls: "me-num",
        }),
        h("span", "me-unit", "%"),
        this.select(
          (S.formation ?? "") as string,
          [["", t("formation: default")], ...FORMATION_IDS.map((f) => [f, tr(FORMATIONS[f])] as [string, string])],
          (v) => (S.formation = v || undefined),
        ),
      ),
      this.row(
        t("Date (UTC)"),
        this.input(d.utc ?? "", (v) => (d.utc = v.trim() || undefined), { cls: "me-grow", place: "2026-08-12T18:30:00Z" }),
      ),
      this.row(
        t("Wind"),
        this.select(
          String(W.wind ?? 1) as "1",
          [
            ["0", t("calm")],
            ["1", t("light")],
            ["2", t("strong")],
            ["3", t("gale")],
          ],
          (v) => (W.wind = +v as 0 | 1 | 2 | 3),
        ),
        h("span", "me-unit", t("clouds")),
        this.input(W.clouds ?? "", (v) => (W.clouds = v === "" ? undefined : Math.min(1, Math.max(0, +v))), {
          type: "number",
          cls: "me-num",
          place: "0…1",
        }),
      ),
      this.row(
        t("Sea swell"),
        this.input(W.swell ?? "", (v) => (W.swell = v === "" ? undefined : Math.min(1, Math.max(0, +v))), {
          type: "number",
          cls: "me-num",
          place: "0…1",
        }),
        h("span", "me-unit", t("aurora")),
        this.input(W.aurora ?? "", (v) => (W.aurora = v === "" ? undefined : Math.min(1, Math.max(0, +v))), {
          type: "number",
          cls: "me-num",
          place: "0…1",
        }),
      ),
    );
    // (a team mission's roles — S1: the first pilot flies the first, the next ones the others)
    out.push(h("h4", "me-h", t("Team roles")));
    const roles = (d.roles ??= []);
    roles.forEach((r, i) => {
      out.push(
        this.row(
          `${i + 1}`,
          this.input(r.name, (v) => (r.name = v), { cls: "me-grow", place: t("its name") }),
          this.input(r.brief ?? "", (v) => (r.brief = v || undefined), { cls: "me-grow", place: t("what it is told") }),
          button({ icon: "close", title: t("Remove"), onClick: () => (roles.splice(i, 1), this.refresh()) }),
        ),
      );
    });
    out.push(button({ label: t("Add a role"), onClick: () => (roles.push({ id: `r${roles.length + 1}`, name: "" }), this.refresh()) }));
    return out;
  }

  /** the objectives as the mission will have them: each its points, the one it waits for, its role; the special ones added here */
  private objectivesTab(): HTMLElement[] {
    const d = this.d;
    const out: HTMLElement[] = [];
    const { spec } = draftToSpec(d);
    const objs = spec?.objectives ?? [];
    out.push(
      h(
        "p",
        "me-note",
        t("The units' and the places' objectives come from their cards; set here what each is worth, what it waits for, whose it is."),
      ),
    );
    const meta = (d.objMeta ??= {});
    for (const o of objs) {
      const m = (meta[o.id] ??= {});
      const card = h("div", "me-card");
      card.append(
        this.row(KIND_NAMES[o.kind]?.() ?? o.kind, h("b", "me-grow", o.text)),
        this.row(
          t("Points"),
          this.input(m.points ?? o.points ?? "", (v) => (m.points = v === "" ? undefined : Math.max(0, +v)), {
            type: "number",
            cls: "me-num",
          }),
          this.select(
            (m.after ?? o.after ?? "") as string,
            [
              ["", t("from the start")],
              ...objs.filter((x) => x.id !== o.id).map((x) => [x.id, tf("after: {0}", x.text.slice(0, 28))] as [string, string]),
            ],
            (v) => (m.after = v),
          ),
          ...(d.roles?.length
            ? [
                this.select(
                  (m.role ?? o.role ?? "") as string,
                  [["", t("everyone's")], ...d.roles.map((r) => [r.id, r.name || r.id] as [string, string])],
                  (v) => (m.role = v),
                ),
              ]
            : []),
        ),
      );
      out.push(card);
    }
    // (the special ones — a carrier qualification, a display, a low route, an eclipse, a formation held)
    out.push(h("h4", "me-h", t("Special objectives")));
    const keep = (d.keepObjs ??= []);
    keep.forEach((o, i) => out.push(this.specialCard(o, () => (keep.splice(i, 1), this.refresh()))));
    const add = h("div", "me-tools");
    const c = d.start;
    const mk: [Objective["kind"], () => Objective][] = [
      ["qual", () => ({ id: `q${this.seq++}`, kind: "qual", qual: "day", passes: 3, text: t("Carrier qualification") })],
      [
        "show",
        () => ({
          id: `s${this.seq++}`,
          kind: "show",
          at: { lat: c.lat, lon: c.lon, radius: 2000 },
          below: 300,
          passes: 3,
          text: t("Display before the crowd"),
        }),
      ],
      ["route", () => ({ id: `r${this.seq++}`, kind: "route", gates: [], below: 300, text: t("The low route") })],
      ["eclipse", () => ({ id: `e${this.seq++}`, kind: "eclipse", seconds: 60, text: t("In the eclipse's totality") })],
      ["formation", () => ({ id: `f${this.seq++}`, kind: "formation", wingmen: 1, seconds: 120, text: t("Formation held") })],
    ];
    for (const [k, make] of mk)
      add.append(button({ label: KIND_NAMES[k]!(), testid: `me-add-${k}`, onClick: () => (keep.push(make()), this.refresh()) }));
    out.push(add);
    return out;
  }

  private specialCard(o: Objective, del: () => void) {
    const card = h("div", "me-card");
    card.append(
      this.row(
        KIND_NAMES[o.kind]?.() ?? o.kind,
        this.input(o.text, (v) => (o.text = v), { cls: "me-grow" }),
        button({ icon: "close", title: t("Remove"), onClick: del }),
      ),
    );
    const num = (v: number, set: (x: number) => void, unit: string) => [
      this.input(v, (x) => set(Math.max(0, +x || 0)), { type: "number", cls: "me-num" }),
      h("span", "me-unit", unit),
    ];
    if (o.kind === "qual")
      card.append(
        this.row(
          t("Kind"),
          this.select(
            o.qual,
            [
              ["day", t("day")],
              ["night", t("night")],
              ["sea", t("heavy sea")],
            ],
            (v) => (o.qual = v),
          ),
          ...num(o.passes ?? 3, (x) => (o.passes = x), t("passes")),
          this.check(!!o.auto, t("on the autopilot"), (v) => (o.auto = v || undefined)),
        ),
      );
    else if (o.kind === "show")
      card.append(
        this.zoneRow(t("Crowd"), o.at),
        this.row(
          t("Below"),
          ...num(o.below, (x) => (o.below = x), "m"),
          ...num(o.passes, (x) => (o.passes = x), t("passes")),
          ...num(o.wingmen ?? 0, (x) => (o.wingmen = x || undefined), t("wingmen")),
        ),
      );
    else if (o.kind === "route") {
      o.gates.forEach((g, i) => card.append(this.zoneRow(tf("Gate {0}", i + 1), g)));
      card.append(
        this.row(
          t("Below"),
          ...num(o.below ?? 0, (x) => (o.below = x || undefined), "m"),
          button({
            label: t("Add a gate on the map"),
            onClick: () => {
              this.pick = (lat, lon) => o.gates.push({ lat, lon, radius: 1500 });
              this.host.toast(t("Click the map: the place"));
            },
          }),
        ),
      );
    } else if (o.kind === "eclipse") card.append(this.row(t("Totality"), ...num(o.seconds, (x) => (o.seconds = x), "s")));
    else if (o.kind === "formation")
      card.append(
        this.row(t("Held"), ...num(o.wingmen, (x) => (o.wingmen = x), t("wingmen")), ...num(o.seconds, (x) => (o.seconds = x), "s")),
      );
    return card;
  }

  /** the mission's triggers: when (a time, an objective done, a unit near, a zone entered), then what (said, set, turned, changing side,
   *  its transponder, the mission failed or won) */
  private triggersTab(): HTMLElement[] {
    const d = this.d;
    const out: HTMLElement[] = [h("h4", "me-h", t("Timeline")), this.timelineBar(), h("h4", "me-h", t("Triggers"))];
    const units = d.units.map((u) => [u.id, u.name || u.callsign || u.id] as [string, string]);
    const { spec } = draftToSpec(d);
    const objs = (spec?.objectives ?? []).map((o) => [o.id, o.text.slice(0, 32)] as [string, string]);
    d.extra.forEach((tr0, i) => {
      const card = h("div", "me-card");
      const W = tr0.when;
      const wk = "time" in W ? "time" : "done" in W ? "done" : "near" in W ? "near" : "enter";
      card.append(
        this.row(
          t("When"),
          this.select(
            wk as string,
            [
              ["time", t("at a time")],
              ["done", t("an objective done")],
              ["near", t("a unit near")],
              ["enter", t("a zone entered")],
            ],
            (v) => {
              tr0.when =
                v === "time"
                  ? { time: 60 }
                  : v === "done"
                    ? { done: objs[0]?.[0] ?? "" }
                    : v === "near"
                      ? { near: { unit: units[0]?.[0] ?? "", within: 10_000 } }
                      : { enter: { lat: d.start.lat, lon: d.start.lon, radius: 5000 } };
            },
          ),
          button({ icon: "close", title: t("Remove"), onClick: () => (d.extra.splice(i, 1), this.refresh()) }),
        ),
      );
      if ("time" in W)
        card.append(
          this.row(
            "",
            this.input(W.time, (v) => (W.time = Math.max(0, +v || 0)), { type: "number", cls: "me-num" }),
            h("span", "me-unit", "s"),
          ),
        );
      else if ("done" in W)
        card.append(
          this.row(
            "",
            this.select(W.done, objs, (v) => (W.done = v)),
          ),
        );
      else if ("near" in W)
        card.append(
          this.row(
            "",
            this.select(W.near.unit, units, (v) => (W.near.unit = v)),
            this.input(Math.round(W.near.within / 100) / 10, (v) => (W.near.within = Math.max(100, (+v || 1) * 1000)), {
              type: "number",
              cls: "me-num",
            }),
            h("span", "me-unit", "km"),
            this.select(W.near.of ?? "", [["", t("of me")], ...units], (v) => (W.near.of = v || undefined)),
          ),
        );
      else card.append(this.zoneRow(t("Zone"), W.enter));
      tr0.do.forEach((a, j) =>
        card.append(
          this.actionRow(
            a,
            units,
            () => (tr0.do.splice(j, 1), this.refresh()),
            (b) => (tr0.do[j] = b),
          ),
        ),
      );
      card.append(
        this.row(
          t("Then"),
          this.select(
            "" as string,
            [
              ["", t("add an action…")],
              ["say", t("say")],
              ["spawn", t("set a unit")],
              ["course", t("turn a unit")],
              ["side", t("change a unit's side")],
              ["squawk", t("transponder")],
              ["fail", t("fail the mission")],
              ["win", t("win the mission")],
            ],
            (v) => {
              const u = units[0]?.[0] ?? "";
              const a: Action | null =
                v === "say"
                  ? { say: "" }
                  : v === "spawn"
                    ? { spawn: u }
                    : v === "course"
                      ? { course: { unit: u, hdg: 0 } }
                      : v === "side"
                        ? { side: { unit: u, side: "hostile" } }
                        : v === "squawk"
                          ? { squawk: { unit: u, off: true } }
                          : v === "fail"
                            ? { fail: "" }
                            : v === "win"
                              ? { win: true }
                              : null;
              if (a) tr0.do.push(a);
            },
          ),
        ),
      );
      out.push(card);
    });
    out.push(
      button({
        label: t("Add a trigger"),
        testid: "me-add-trigger",
        onClick: () => (d.extra.push({ id: `t${this.seq++}`, when: { time: 60 }, do: [] }), this.refresh()),
      }),
    );
    return out;
  }

  private actionRow(a: Action, units: [string, string][], del: () => void, set: (b: Action) => void) {
    const x = button({ icon: "close", title: t("Remove"), onClick: del });
    if ("say" in a)
      return this.row(
        t("Say"),
        this.input(a.say, (v) => set({ say: v }), { cls: "me-grow" }),
        x,
      );
    if ("spawn" in a)
      return this.row(
        t("Appears"),
        this.select(a.spawn, units, (v) => set({ spawn: v })),
        x,
      );
    if ("course" in a) {
      const C = a.course;
      return this.row(
        t("Turn"),
        this.select(C.unit, units, (v) => (C.unit = v)),
        this.input(C.hdg ?? "", (v) => (C.hdg = v === "" ? undefined : ((+v % 360) + 360) % 360), {
          type: "number",
          cls: "me-num",
          place: "°",
        }),
        this.input(C.alt ?? "", (v) => (C.alt = v === "" ? undefined : Math.max(0, +v)), { type: "number", cls: "me-num", place: "m" }),
        this.input(C.speed ?? "", (v) => (C.speed = v === "" ? undefined : Math.max(0, +v)), {
          type: "number",
          cls: "me-num",
          place: "m/s",
        }),
        button({
          label: "⌖",
          title: t("Toward a place on the map"),
          onClick: () => {
            this.pick = (lat, lon) => (C.to = { lat, lon, alt: C.alt });
            this.host.toast(t("Click the map: the place"));
          },
        }),
        x,
      );
    }
    if ("side" in a)
      return this.row(
        t("Side"),
        this.select(a.side.unit, units, (v) => (a.side.unit = v)),
        this.select(
          a.side.side,
          [
            ["hostile", t("hostile")],
            ["friend", t("friend")],
            ["neutral", t("neutral")],
          ],
          (v) => (a.side.side = v),
        ),
        x,
      );
    if ("squawk" in a)
      return this.row(
        t("Transponder"),
        this.select(a.squawk.unit, units, (v) => (a.squawk.unit = v)),
        this.check(a.squawk.off, t("off"), (v) => (a.squawk.off = v)),
        x,
      );
    if ("fail" in a)
      return this.row(
        t("Fail"),
        this.input(a.fail, (v) => set({ fail: v }), { cls: "me-grow", place: t("why") }),
        x,
      );
    return this.row(t("Win"), x);
  }

  /** one's missions kept in this browser — opened, flown, exported, removed —; a file imported, all exported */
  private libraryTab(): HTMLElement[] {
    const out: HTMLElement[] = [h("h4", "me-h", t("My missions"))];
    const mine = myMissions();
    if (!mine.length) out.push(h("p", "me-note", t("None kept yet: « Keep » keeps the one edited here.")));
    for (const m of mine) {
      const card = h("div", "me-card");
      card.dataset.testid = `me-lib-${m.id}`;
      card.append(
        this.row(
          "",
          h("b", "me-grow", m.title),
          button({ label: t("Open"), onClick: () => this.load(m) }),
          button({ label: t("Fly it"), onClick: () => (this.close?.(), this.host.fly(m)) }),
          button({ label: t("Export"), onClick: () => download(`${m.id}.json`, m) }),
          button({ icon: "close", title: t("Remove"), onClick: () => (dropMission(m.id), this.refresh()) }),
        ),
      );
      out.push(card);
    }
    const file = h("input");
    file.type = "file";
    file.accept = ".json,application/json";
    file.multiple = true;
    file.hidden = true;
    file.dataset.testid = "me-import-file";
    file.onchange = async () => {
      const n = await this.importFiles([...(file.files ?? [])]);
      file.value = "";
      this.host.toast(tf("{0} mission(s) imported", n));
      this.refresh();
    };
    const acts = h("div", "me-acts");
    acts.append(
      file,
      button({ label: t("Import a file…"), testid: "me-import", onClick: () => file.click() }),
      button({ label: t("Paste JSON"), onClick: () => this.paste() }),
      button({ label: t("Export all"), onClick: () => download("missions.json", mine) }),
    );
    out.push(acts);
    return out;
  }

  /** a mission opened in the editor (its draft) */
  load(spec: MissionSpec) {
    this.d = specToDraft(spec);
    this.sel = null;
    this.tab = "map";
    this.refresh();
    this.map?.flyTo(this.d.start.lat, this.d.start.lon, 7.5, 1);
  }

  /** missions from files (one each, or a list): checked, kept; how many */
  async importFiles(files: File[]): Promise<number> {
    let n = 0;
    for (const f of files) {
      try {
        const x = JSON.parse(await f.text()) as unknown;
        for (const one of Array.isArray(x) ? x : [x]) {
          const r = checkMission(one);
          if (r.spec) {
            keepMission(r.spec);
            n++;
          } else this.host.toast(`${f.name}: ${r.errors.slice(0, 2).join(" · ")}`);
        }
      } catch (e) {
        this.host.toast(`${f.name}: ${String((e as Error).message ?? e)}`);
      }
    }
    return n;
  }

  private unitCard(u: DraftUnit) {
    const d = this.d;
    const card = h("div", `me-card${u.id === this.sel ? " me-on" : ""}`);
    const del = button({ icon: "close", title: t("Remove"), onClick: () => ((d.units = d.units.filter((v) => v !== u)), this.refresh()) });
    // (W11d — a copy beside it, 500 m east: a pair, a group)
    const dup = button({
      icon: "copy",
      title: t("Duplicate"),
      onClick: () => {
        const c = JSON.parse(JSON.stringify(u)) as DraftUnit;
        c.id = `${u.kind}${this.seq++}`;
        c.lon += 500 / (111_320 * Math.cos((u.lat * Math.PI) / 180));
        if (c.road) c.road.s = Math.max(0, c.road.s - 50);
        d.units.push(c);
        this.sel = c.id;
        this.refresh();
      },
    });
    card.append(
      this.row(
        this.kindName(u.kind),
        this.input(u.name, (v) => (u.name = v), { cls: "me-grow", place: t("its name") }),
        dup,
        del,
      ),
    );
    if (u.kind === "traffic")
      card.append(
        this.row(
          t("Callsign"),
          this.input(u.callsign ?? "", (v) => (u.callsign = v.trim().toUpperCase() || undefined), {
            cls: "me-grow",
            place: t("else the nearest flight"),
          }),
        ),
      );
    if (u.kind === "carrier")
      card.append(
        this.row(
          t("Carrier"),
          this.select(
            u.carrier ?? "ford",
            [
              ["ford", "Gerald R. Ford"],
              ["kiev", "Kiev"],
              ["implacable", "Implacable"],
              ["cdg", "Charles de Gaulle"],
            ],
            (v) => (u.carrier = v),
          ),
        ),
      );
    else
      card.append(
        this.row(
          t("Side"),
          this.select(
            u.side,
            [
              ["hostile", t("hostile")],
              ["friend", t("friend")],
              ["neutral", t("neutral")],
            ],
            (v) => (u.side = v),
          ),
        ),
      );
    const air = u.kind === "drone" || u.kind === "fighter" || u.kind === "airliner" || u.kind === "traffic";
    if (air || u.kind === "carrier")
      card.append(
        this.row(
          t("Way"),
          ...(air
            ? [
                this.input(Math.round(u.alt), (v) => (u.alt = Math.max(100, +v || 0)), { type: "number", cls: "me-num" }),
                h("span", "me-unit", "m"),
              ]
            : []),
          this.input(Math.round(u.hdg), (v) => (u.hdg = ((+v % 360) + 360) % 360), { type: "number", cls: "me-num" }),
          h("span", "me-unit", "°"),
        ),
      );
    const roles = h("div", "me-roles");
    for (const r of ROLES) {
      if (r === "land" ? u.kind !== "carrier" : u.kind === "carrier") continue;
      roles.append(
        this.check(u.roles.includes(r), this.roleName(r), (on) => {
          u.roles = on ? [...u.roles, r] : u.roles.filter((x) => x !== r);
        }),
      );
    }
    card.append(roles);
    // (W11 — the war's: an airliner's job, a fighter's prey, a vehicle's road, an aircraft's flight plan)
    if (u.kind === "airliner")
      card.append(
        this.row(
          t("Job"),
          this.select(
            u.tanker ? "tanker" : u.fleet ? "cargo" : "liner",
            [
              ["liner", t("airliner")],
              ["cargo", t("cargo of the fleet")],
              ["tanker", t("tanker (TEXACO)")],
            ],
            (v) => {
              u.fleet = v === "cargo" || undefined;
              u.tanker = v === "tanker" || undefined;
            },
          ),
        ),
      );
    if (u.kind === "fighter")
      card.append(
        this.row(
          t("Goes after"),
          this.select(
            u.prey ?? "",
            [
              ["", t("the player")],
              ...d.units
                .filter((v) => v !== u && v.kind !== "carrier")
                .map((v) => [v.id, v.name || v.callsign || v.id] as [string, string]),
            ],
            (v) => (u.prey = v || undefined),
          ),
        ),
      );
    if (GROUND_ROAD.has(u.kind))
      card.append(
        this.row(
          t("Road"),
          this.select(u.road?.id ?? "", [["", t("none")], ...Object.keys(ROUTES).map((r) => [r, r] as [string, string])], (v) => {
            u.road = v ? { id: v, s: u.road?.s ?? 0, speed: u.road?.speed ?? 10, convoy: u.road?.convoy ?? "c1" } : undefined;
            this.refresh();
          }),
          ...(u.road
            ? [
                this.input(Math.round(u.road.s), (v) => (u.road!.s = Math.max(0, +v || 0)), { type: "number", cls: "me-num" }),
                h("span", "me-unit", "m"),
                this.input(u.road.speed ?? 10, (v) => (u.road!.speed = Math.max(0, +v || 0)), { type: "number", cls: "me-num" }),
                h("span", "me-unit", "m/s"),
                this.input(u.road.convoy ?? "", (v) => (u.road!.convoy = v.trim() || undefined), { cls: "me-num", place: t("convoy") }),
              ]
            : []),
        ),
      );
    if (AIR.has(u.kind) && u.kind !== "traffic")
      card.append(
        this.row(
          t("Flight plan"),
          h("span", "me-unit", tf("{0} point(s)", u.route?.length ?? 0)),
          button({ label: t("Clear"), onClick: () => ((u.route = undefined), this.map?.request(), this.refresh()) }),
        ),
      );
    card.append(
      this.row(
        t("Appears at"),
        this.input(u.appear ?? 0, (v) => (u.appear = +v > 0 ? +v : undefined), { type: "number", cls: "me-num" }),
        h("span", "me-unit", "s"),
        this.check(!!u.optional, t("bonus"), (v) => (u.optional = v || undefined)),
      ),
    );
    card.onclick = (e) => {
      if ((e.target as HTMLElement).closest("input,select,button,label")) return;
      this.sel = u.id;
      this.map?.request();
    };
    return card;
  }

  private roleName(r: UnitRole) {
    return r === "destroy"
      ? t("destroy")
      : r === "identify"
        ? t("identify")
        : r === "escort"
          ? t("escort")
          : r === "protect"
            ? t("protect")
            : t("land aboard");
  }

  private placeCard(p: DraftPlace) {
    const d = this.d;
    const card = h("div", `me-card${p.id === this.sel ? " me-on" : ""}`);
    const del = button({
      icon: "close",
      title: t("Remove"),
      onClick: () => ((d.places = d.places.filter((v) => v !== p)), this.refresh()),
    });
    card.append(
      this.row(
        this.placeRole(p.role),
        this.input(p.name, (v) => (p.name = v), { cls: "me-grow", place: t("its name") }),
        del,
      ),
      this.row(
        t("Radius"),
        this.input(Math.round(p.radius / 100) / 10, (v) => (p.radius = Math.max(200, (+v || 1) * 1000)), { type: "number", cls: "me-num" }),
        h("span", "me-unit", "km"),
        ...(p.role === "dest" ? [] : [this.check(!!p.optional, t("bonus"), (v) => (p.optional = v || undefined))]),
      ),
    );
    return card;
  }

  /** The mission flown, linked, kept or exported. */
  act(what: "fly" | "link" | "keep" | "json" | "simulate"): string | null {
    const { spec, errors } = draftToSpec(this.d);
    if (!spec) {
      this.host.toast(errors.join(" · "));
      return null;
    }
    if (what === "fly") {
      keepMission(spec);
      this.close?.();
      this.host.fly(spec);
    } else if (what === "simulate") {
      // (W11c — « simuler la mission, avec les pilotes automatiques war »: flown for us, watched, faster; its debrief the result)
      this.close?.();
      this.host.simulate?.(spec);
    } else if (what === "link") {
      const url = missionLink(spec);
      void navigator.clipboard?.writeText(url).catch(() => {});
      this.host.toast(t("The mission's link is copied"));
      return url;
    } else if (what === "keep") {
      keepMission(spec);
      this.host.toast(tf("Kept among your missions: {0}", spec.title));
    } else download(`${spec.id}.json`, spec);
    return null;
  }

  /** A mission pasted as JSON: edited. */
  private paste() {
    const ta = h("textarea", "me-in me-paste");
    ta.placeholder = '{ "v": 1, "title": … }';
    const m = modal({ title: t("Paste JSON"), body: [ta], cls: "me-frame-small" });
    const row = h("div", "me-acts");
    row.append(
      button({
        label: t("Edit it"),
        kind: "primary",
        onClick: () => {
          try {
            const x = JSON.parse(ta.value);
            const d = specToDraft(x as MissionSpec);
            m.close();
            this.d = d;
            this.refresh();
            this.map?.flyTo(d.start.lat, d.start.lon, 7.5, 1);
          } catch (e) {
            this.host.toast(String((e as Error).message ?? e));
          }
        },
      }),
    );
    ta.after(row);
  }
}
