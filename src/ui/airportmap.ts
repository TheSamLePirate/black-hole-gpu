import type { AirportNet } from "../game/airportnet";
import { local } from "../game/airportnet";
import { cartToGeodetic, WGS84_A, WGS84_F } from "../system/ellipsoid";
import type { TrafficCraft } from "../controller/traffic";
import type { RunwayWay } from "../cine/airport";
import { tr } from "../i18n";

/** Persistent canvas instrument: metres east/north, no independent traffic or selection clock. */
export class AirportMap {
  readonly root = document.createElement("section");
  readonly canvas = document.createElement("canvas");
  private note = document.createElement("small");
  private picks: { id: string; x: number; y: number }[] = [];
  private zoom = 1;
  private pan = [0, 0];
  private drag?: { x: number; y: number; moved: boolean };
  private at = -Infinity;
  private code = "";
  private selected: string | null = null;
  private groundOnly = false;
  private net?: AirportNet | null;
  private lines: { a: number[]; b: number[]; runway: boolean; name: string }[] = [];
  private trails = new Map<string, number[][]>();
  private centre = [0, 0];
  private extent = 2000;
  constructor(private follow: (id: string) => void) {
    this.root.className = "au-map";
    this.root.dataset.testid = "airport-map";
    const header = document.createElement("div");
    header.className = "au-map-head";
    const label = document.createElement("span");
    label.textContent = tr({ fr: "PLAN AÉROPORT", en: "AIRPORT PLAN" });
    header.append(label);
    const button = (text: string, title: string, fn: () => void) => {
      const b = document.createElement("button");
      b.textContent = text;
      b.title = title;
      b.setAttribute("aria-label", title);
      b.onclick = fn;
      header.append(b);
      return b;
    };
    button("−", tr({ fr: "Dézoomer", en: "Zoom out" }), () => (this.zoom = Math.max(0.5, this.zoom / 1.4)));
    button("+", tr({ fr: "Zoomer", en: "Zoom in" }), () => (this.zoom = Math.min(8, this.zoom * 1.4)));
    button("⌖", tr({ fr: "Recentrer", en: "Recenter" }), () => {
      this.zoom = 1;
      this.pan = [0, 0];
    });
    const filter = button(tr({ fr: "Sol", en: "Ground" }), tr({ fr: "Filtrer le trafic au sol", en: "Filter ground traffic" }), () => {
      this.groundOnly = !this.groundOnly;
      filter.setAttribute("aria-pressed", String(this.groundOnly));
    });
    filter.setAttribute("aria-pressed", "false");
    const fold = button("▾", tr({ fr: "Replier/déplier le plan", en: "Fold/unfold map" }), () => {
      const hidden = !this.canvas.hidden;
      this.canvas.hidden = this.note.hidden = hidden;
      fold.setAttribute("aria-expanded", String(!hidden));
    });
    this.canvas.hidden = this.note.hidden = innerHeight < 780 || (innerWidth > 620 && innerWidth < 1000);
    fold.setAttribute("aria-expanded", String(!this.canvas.hidden));
    this.canvas.setAttribute("role", "img");
    this.canvas.setAttribute(
      "aria-label",
      tr({
        fr: "Plan de l’aéroport et position des vols ; sélection également disponible dans les listes",
        en: "Airport plan and flight positions; flight selection is also available in the lists",
      }),
    );
    this.canvas.dataset.testid = "airport-map-canvas";
    this.root.append(header, this.canvas, this.note);
    this.canvas.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        this.zoom = Math.max(0.5, Math.min(8, this.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15)));
      },
      { passive: false },
    );
    this.canvas.onpointerdown = (e) => {
      this.drag = { x: e.clientX, y: e.clientY, moved: false };
      this.canvas.setPointerCapture(e.pointerId);
    };
    this.canvas.onpointermove = (e) => {
      if (!this.drag) return;
      const dx = e.clientX - this.drag.x,
        dy = e.clientY - this.drag.y;
      if (Math.hypot(dx, dy) > 3 || this.drag.moved) {
        this.pan[0]! += dx;
        this.pan[1]! += dy;
        this.drag.moved = true;
        this.drag.x = e.clientX;
        this.drag.y = e.clientY;
      }
    };
    this.canvas.onpointerup = (e) => {
      if (this.drag && !this.drag.moved) {
        const r = this.canvas.getBoundingClientRect(),
          x = e.clientX - r.left,
          y = e.clientY - r.top;
        const hit = this.picks.map((p) => ({ ...p, d: Math.hypot(p.x - x, p.y - y) })).sort((a, b) => a.d - b.d)[0];
        if (hit && hit.d < 16) this.follow(hit.id);
      }
      this.drag = undefined;
    };
    this.canvas.onpointercancel = () => (this.drag = undefined);
  }
  update(
    now: number,
    code: string,
    lat: number,
    lon: number,
    ways: readonly RunwayWay[],
    net: AirportNet | null,
    craft: readonly TrafficCraft[],
    selected: string | null,
  ) {
    if (now - this.at < 100 || this.canvas.hidden) return;
    this.at = now;
    const origin = { lat, lon };
    const fixed = (p: readonly number[]) => {
      const g = cartToGeodetic(WGS84_A, WGS84_F, p as [number, number, number]);
      return local(origin, (g.lat * 180) / Math.PI, (g.lon * 180) / Math.PI);
    };
    if (code !== this.code || net !== this.net) {
      this.code = code;
      this.net = net;
      this.pan = [0, 0];
      this.zoom = 1;
      this.trails.clear();
      this.lines = [];
      if (net)
        for (const e of net.edges) {
          const a = net.nodes.get(e.a),
            b = net.nodes.get(e.b);
          if (!a || !b) continue;
          this.lines.push({
            a: local(origin, a.lat, a.lon),
            b: local(origin, b.lat, b.lon),
            runway: e.kind === "runway",
            name: e.name ?? "",
          });
        }
      for (const w of ways.filter((_, i) => i % 2 === 0))
        this.lines.push({
          a: fixed(w.o),
          b: fixed(w.o.map((v, i) => v + w.d[i]! * w.len)),
          runway: true,
          name: w.name.split(" ").slice(1).join(" "),
        });
      const pts = this.lines.flatMap((l) => [l.a, l.b]);
      if (pts.length) {
        const xs = pts.map((p) => p[0]!),
          ys = pts.map((p) => p[1]!);
        this.centre = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
        this.extent = Math.max(2000, Math.max(...xs) - Math.min(...xs), (Math.max(...ys) - Math.min(...ys)) * 1.65) * 1.2;
      }
    }
    this.selected = selected;
    this.canvas.dataset.subject = selected ?? "";
    const width = this.canvas.clientWidth || 320,
      height = this.canvas.clientHeight || 190,
      dpr = Math.min(devicePixelRatio || 1, 2);
    if (this.canvas.width !== Math.round(width * dpr) || this.canvas.height !== height * dpr) {
      this.canvas.width = Math.round(width * dpr);
      this.canvas.height = height * dpr;
    }
    const ctx = this.canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const scale = (width / this.extent) * this.zoom;
    const point = (p: number[]) => [
      width / 2 + (p[0]! - this.centre[0]!) * scale + this.pan[0]!,
      height / 2 - (p[1]! - this.centre[1]!) * scale + this.pan[1]!,
    ];
    const accent = getComputedStyle(this.root).getPropertyValue("--accent").trim() || "#ffb35c";
    ctx.strokeStyle = "#b6c8d51a";
    ctx.lineWidth = 1;
    for (let x = 0; x < width; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = 0; y < height; y += 40) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
    const selectedCraft = craft.find((c) => c.id === selected);
    const selectedRunway = selectedCraft?.runway?.key.split(" ").slice(1).join(" ").replace(">", "");
    const labels = new Set<string>();
    const boxes: { x: number; y: number; w: number }[] = [{ x: 0, y: 0, w: 35 }];
    ctx.font = "9px monospace";
    for (const line of this.lines) {
      const a = point(line.a),
        b = point(line.b);
      ctx.strokeStyle = line.runway ? (selectedRunway && line.name.includes(selectedRunway) ? accent : "#c7d4df") : "#8098a9";
      ctx.lineWidth = line.runway ? 5 : 1.2;
      ctx.beginPath();
      ctx.moveTo(a[0]!, a[1]!);
      ctx.lineTo(b[0]!, b[1]!);
      ctx.stroke();
      if (line.name && (line.runway || this.zoom > 2) && !labels.has(line.name)) {
        ctx.fillStyle = line.runway ? accent : "#9cabb9";
        const w = ctx.measureText(line.name).width;
        const x = Math.max(4, Math.min(width - w - 4, a[0]! + 4)),
          y = Math.max(25, Math.min(height - 28, a[1]! - 6));
        if (!boxes.some((b) => x < b.x + b.w + 5 && x + w + 5 > b.x && Math.abs(y - b.y) < 14)) {
          ctx.fillText(line.name, x, y);
          boxes.push({ x, y, w });
          labels.add(line.name);
        }
      }
    }
    if (net)
      for (const n of net.nodes.values())
        if (n.hold) {
          const p = point(local(origin, n.lat, n.lon));
          ctx.strokeStyle = accent;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(p[0]!, p[1]!, 2, 0, Math.PI * 2);
          ctx.stroke();
        }
    if (net && this.zoom > 1.5)
      for (const stand of net.stands) {
        const p = point(local(origin, stand.lat, stand.lon));
        ctx.fillStyle = "#94a7b5";
        ctx.fillRect(p[0]! - 1, p[1]! - 1, 3, 3);
      }
    this.picks = [];
    const present = new Set(craft.map((c) => c.id));
    for (const id of this.trails.keys()) if (!present.has(id)) this.trails.delete(id);
    for (const c of craft) {
      if (this.groundOnly && !c.gnd) continue;
      const p = point(fixed(c.p)),
        x = Math.max(9, Math.min(width - 9, p[0]!)),
        y = Math.max(12, Math.min(height - 12, p[1]!));
      const location = fixed(c.p),
        trail = this.trails.get(c.id) ?? [];
      if (!trail.length || Math.hypot(location[0]! - trail.at(-1)![0]!, location[1]! - trail.at(-1)![1]!) > 10) trail.push(location);
      if (trail.length > 16) trail.shift();
      this.trails.set(c.id, trail);
      if (c.id === selected && trail.length > 1) {
        ctx.strokeStyle = accent;
        ctx.globalAlpha = 0.4;
        ctx.lineWidth = 1;
        ctx.beginPath();
        trail.forEach((q, i) => {
          const xy = point(q);
          if (i === 0) ctx.moveTo(xy[0]!, xy[1]!);
          else ctx.lineTo(xy[0]!, xy[1]!);
        });
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      const chosen = c.id === this.selected,
        outside = x !== p[0] || y !== p[1];
      if (outside && !chosen) continue;
      const ahead = point(fixed(c.p.map((v, i) => v + c.fwd[i]! * 100))),
        angle = Math.atan2(ahead[1]! - p[1]!, ahead[0]! - p[0]!);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(outside ? Math.atan2(p[1]! - height / 2, p[0]! - width / 2) : angle);
      ctx.fillStyle = chosen ? accent : c.provenance === "synthetic" ? "#8199ae" : c.gnd ? "#c6d2dd" : "#8ed9ca";
      ctx.beginPath();
      ctx.moveTo(7, 0);
      ctx.lineTo(-5, -4);
      ctx.lineTo(-2, 0);
      ctx.lineTo(-5, 4);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      if (chosen) {
        ctx.strokeStyle = accent;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(x, y, 10, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = accent;
        ctx.fillText(c.cs || c.id, Math.min(width - 90, x + 12), Math.max(12, y - 10));
      }
      this.picks.push({ id: c.id, x, y });
    }
    ctx.fillStyle = "#bdcbd7";
    ctx.fillText("N ↑", 8, 14);
    const metres = 1000 / this.zoom;
    const bar = metres * scale;
    ctx.strokeStyle = "#bdcbd7";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(8, height - 12);
    ctx.lineTo(8 + bar, height - 12);
    ctx.stroke();
    ctx.fillText(`${Math.round(metres)} m`, 8, height - 18);
    this.note.textContent = net
      ? `© OpenStreetMap · ${tr({ fr: "Sol", en: "Ground" })} / ${tr({ fr: "Vol", en: "Air" })} · ${craft.length}`
      : tr({ fr: "Pistes seules · réseau de roulage indisponible", en: "Runways only · ground network unavailable" });
  }
}
