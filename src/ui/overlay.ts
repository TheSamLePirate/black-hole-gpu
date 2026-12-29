// The overlay over the view (a 2D canvas the size of the image): the target's lock or its brackets, the
// body under the pointer, the ship seen from outside, the telescope's lens, the free flight's
// crosshair, the sky chart's words and the shadow guide's critical curve. Redrawn only when what it
// shows moved (a key of everything drawn).
import type { CameraController } from "../controls";
import type { Renderer } from "../renderer";
import type { Settings, Target } from "../settings";
import { cameraFrame } from "../camera";
import { criticalCurveDirections, projectLook } from "../shadow";
import { BODY_NAMES, targetShown } from "../targeting";
import { shipToCamera } from "../mounts";
import { VESSELS } from "../vessels";
import { lookOf, type ChartFrame } from "../skychart";
import { drawChartLabels } from "./skylabels";
import { drawTelescope, type ReticleStyle, type TelescopeView } from "./telescope";
import { BODY_COLOURS } from "./camerapanel";
import { drawLock, lockKey } from "./targethud";
import { FONT, MONO } from "./hudkit";
import { t } from "../i18n";
import { safeFrame } from "./hud/safe";
import type { NetTag } from "./netsession";
import type { TrafficMark } from "../controller/traffic";
import { type ScanLabel, type ScanMarkIn, scanLabels, scanModeAlpha } from "../scanner/labels";
import { aimOf, latLonText, levelOf, scanBuildings, scanSummits, summitReach } from "../scanner/samples";
import { unitsFor } from "./unitsys";

/** The interface hidden: H, or the airport view's (ui/airportui.ts — its own panel only, no labels over the picture). */
const uiHidden = () => document.body.classList.contains("hide-ui") || document.body.classList.contains("airport-mode");

export class ViewOverlay {
  private key = "";
  /** SC5: the F-35's radar's locked and designated tracks (main.ts: camera.radar.lock, camera.pictureSelected) — tagged in the scan */
  scanRadar: { lock: string | null; selected: string | null } = { lock: null, selected: null };
  /** the others' name tags (ui/netsession.ts — docs/PLAN-RESEAU.md R1) */
  netTags: NetTag[] = [];
  /** the real traffic's labels and lights (controller/traffic.ts — docs/PLAN-AVIATION-AAA.md T2) */
  trafficMarks: TrafficMark[] = [];
  /** PLAN-PHARES-AAA PH7: the lighthouses about the view (controller/lighthouses.ts lighthouseMarks) — the scanner's ident labels only */
  lighthouseMarks: TrafficMark[] = [];
  /** optional AAA telescope eyepiece overlay provider (reticle, measures, vignette, cleanView, night vision, split curtain, celestial compass) */
  telescopeExtras:
    | ((cam: ReturnType<typeof cameraFrame>) => {
        reticle: ReticleStyle;
        showMeasures: boolean;
        vignette: boolean;
        cleanView: boolean;
        nightVision: boolean;
        splitX: number;
        northAngleRad: number | null;
        eastAngleRad: number | null;
        domHud: boolean;
      })
    | null = null;
  /** each mark's opacity now (its occlusion faded — trafficDrawn) and the clock of its last step */
  private labelAlpha = new Map<string, number>();
  private labelClock = 0;
  constructor(
    private overlay: HTMLCanvasElement,
    _settings: Settings,
    private main: CameraController,
    private renderer: Renderer,
  ) {}
  /** the view's controller and settings: a spectator's when one is out (its locks, brackets, telescope) */
  private get camera() {
    return this.main.viewController();
  }
  private get settings() {
    return this.camera.s;
  }

  /** Draws the overlay, if anything on it changed. `sky`: the sky chart's labels (`skyKey`: their version). */
  draw(sky: ChartFrame | null, skyKey: string) {
    const cam = cameraFrame(this.settings);
    const guide = this.settings.shadowGuide && cam.region === "hole";
    // (the targeting: around what is locked — the target, or the station clicked; the old brackets only
    // where it gives nothing)
    const lock = this.lockDraw();
    const marker = lock ? null : this.targetMarker();
    const hover = this.camera.hover;
    const ship = this.shipMarker();
    const tele = this.telescopeView(cam);
    const tags = this.netTagsDrawn();
    const traffic = this.trafficDrawn();
    const scan = tele ? [] : this.scanLabelsDrawn();
    const aim = tele ? null : this.scanAimDrawn();
    const mag = this.renderer.offlineActive || uiHidden() ? [] : this.renderer.magnetoLabels;
    const key =
      guide ||
      this.camera.flyMode ||
      marker ||
      lock ||
      hover ||
      ship ||
      tele ||
      sky ||
      tags.length ||
      traffic.length ||
      mag.length ||
      scan.length ||
      aim
        ? [
            aim ? `${aim.lines.join("|")}${aim.alpha.toFixed(2)}${aim.x},${aim.y}` : "",
            scan
              .map((l) => `${l.x.toFixed(0)},${l.y.toFixed(0)},${l.s.toFixed(0)},${l.alpha.toFixed(2)},${l.flash.toFixed(2)},${l.id}`)
              .join(";"),
            mag.map((m) => `${m.x.toFixed(3)},${m.y.toFixed(3)},${m.text}${m.note ?? ""}`).join(";"),
            traffic
              .map(
                (m) =>
                  `${m.x.toFixed(0)},${m.y.toFixed(0)},${m.alpha.toFixed(2)},${m.label ?? ""}${m.tag ? `${m.tag.title}${m.tag.sub}${m.tag.tone}` : ""}:${m.lights.map((l) => `${l.x.toFixed(1)},${l.y.toFixed(1)},${l.r.toFixed(1)},${l.colour}`).join(";")}`,
              )
              .join(";"),
            tags.map((g) => `${g.slot}:${g.x.toFixed(0)},${g.y.toFixed(0)},${g.label}`).join(";"),
            lock
              ? lockKey(lock.v, this.overlay.width, this.overlay.height, Math.tan((this.settings.fov * Math.PI) / 360)) +
                lock.alpha.toFixed(2)
              : "",
            this.settings.spin,
            cam.r,
            cam.theta,
            cam.phi,
            this.settings.yaw,
            this.settings.pitch,
            this.settings.roll,
            this.settings.fov,
            cam.speed,
            this.overlay.width,
            this.overlay.height,
            this.camera.flyMode,
            marker?.key,
            hover?.body,
            hover?.x,
            hover?.y,
            ship?.key,
            tele && [
              tele.target?.name,
              tele.target?.ndc?.map((x) => x.toFixed(4)),
              tele.target?.dist?.toPrecision(5) ?? "",
              tele.tracking,
              tele.reticle,
              tele.showMeasures,
              tele.vignette,
              tele.nightVision,
              tele.splitX?.toFixed(3) ?? "",
              tele.northAngleRad?.toFixed(3) ?? "",
            ],
            sky ? skyKey : "",
          ].join()
        : "off";
    if (key === this.key) return;
    this.key = key;
    const ctx = this.overlay.getContext("2d")!;
    ctx.clearRect(0, 0, this.overlay.width, this.overlay.height);
    this.overlay.dataset.tags = "0";
    if (key === "off") return;
    if (sky) drawChartLabels(ctx, sky.labels, this.overlay.width, this.overlay.height, devicePixelRatio);
    if (this.camera.flyMode) this.drawCrosshair(ctx);
    if (tele) drawTelescope(ctx, this.overlay.width, this.overlay.height, devicePixelRatio, tele);
    if (marker && !tele) this.drawMarker(ctx, marker);
    if (lock && !tele) {
      const k = devicePixelRatio;
      drawLock(
        ctx,
        lock.v,
        this.overlay.width,
        this.overlay.height,
        Math.tan((this.settings.fov * Math.PI) / 360),
        k,
        lock.alpha,
        // (clear of the mission bar and the hub — or of the dock on foot: hud/safe.ts)
        { top: safeFrame().top * k, bottom: safeFrame().bottom * k },
      );
    }
    if (hover && hover.body !== marker?.body && !(lock && hover.body === this.settings.target)) this.drawHover(ctx, hover);
    if (ship) this.drawShipMarker(ctx, ship);
    if (traffic.length && !tele) this.drawTraffic(ctx, traffic);
    if (scan.length) this.drawScanLabels(ctx, scan);
    if (aim) this.drawScanAim(ctx, aim);
    if (mag.length && !tele) this.drawMagneto(ctx, mag);
    if (tags.length && !tele) this.drawNetTags(ctx, tags);
    if (!guide) return;
    const tanH = Math.tan((this.settings.fov * Math.PI) / 360);
    const aspect = this.overlay.width / this.overlay.height;
    const W = this.overlay.width;
    const H = this.overlay.height;
    ctx.lineWidth = Math.max(1.2, devicePixelRatio * 1.1);
    ctx.strokeStyle = "rgba(90, 255, 160, 0.9)";
    ctx.setLineDash([6 * devicePixelRatio, 4 * devicePixelRatio]);
    for (const line of criticalCurveDirections(cam, this.settings.spin)) {
      ctx.beginPath();
      let pen = false;
      for (const d of line) {
        const p = projectLook(cam, d, tanH, aspect);
        if (!p) {
          pen = false;
          continue;
        }
        const x = ((p[0] + 1) / 2) * W;
        const y = ((1 - p[1]) / 2) * H;
        if (pen) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
        pen = true;
      }
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.fillStyle = "rgba(90, 255, 160, 0.9)";
    ctx.font = `${11 * devicePixelRatio}px ${MONO}`;
    ctx.fillText("critical curve (analytic)", 16 * devicePixelRatio, H - 16 * devicePixelRatio);
  }

  /**
   * Outside the ship (the Around and Free views): where it is on the screen and how far, once it is a
   * few pixels long — a diamond and its distance; off-screen, an arrow at the edge towards it.
   */
  private shipMarker() {
    if (!this.settings.ship || !this.camera.outsideView() || this.renderer.offlineActive || uiHidden()) return null;
    const t = shipToCamera(this.camera.shipPose(), this.settings.shipLookYaw, this.settings.shipLookPitch).t;
    const d = Math.hypot(...t);
    const W = this.overlay.width,
      H = this.overlay.height;
    const tanH = Math.tan((this.settings.fov * Math.PI) / 360);
    const size = (26 / Math.max(d, 1) / tanH) * (H / 2); // (its length on the screen, px)
    if (size > 60) return null;
    const alpha = Math.min(1, (60 - size) / 30);
    let px = W / 2,
      py = H / 2,
      onScreen = false;
    if (t[2] > 1e-6) {
      px = ((t[0] / t[2] / (tanH * (W / H)) + 1) / 2) * W;
      py = ((1 - t[1] / t[2] / tanH) / 2) * H;
      onScreen = px > 0 && px < W && py > 0 && py < H;
    }
    const label = `${VESSELS[this.settings.vessel].name.toUpperCase()} · ${d < 1e3 ? `${d.toFixed(0)} m` : `${(d / 1e3).toFixed(d < 1e4 ? 2 : 1)} km`}`;
    const dir = Math.atan2(-t[1], t[0]);
    return {
      px,
      py,
      onScreen,
      dir,
      alpha,
      label,
      key: [px.toFixed(1), py.toFixed(1), onScreen, dir.toFixed(3), alpha.toFixed(2), label].join(),
    };
  }
  private drawShipMarker(ctx: CanvasRenderingContext2D, m: NonNullable<ReturnType<ViewOverlay["shipMarker"]>>) {
    const k = devicePixelRatio;
    ctx.save();
    ctx.globalAlpha = m.alpha;
    ctx.strokeStyle = "rgba(120, 255, 200, 0.95)";
    ctx.fillStyle = "rgba(120, 255, 200, 0.95)";
    ctx.lineWidth = 1.5 * k;
    ctx.font = `${11 * k}px ${MONO}`;
    ctx.textAlign = "center";
    if (m.onScreen) {
      const r = 7 * k;
      ctx.beginPath();
      ctx.moveTo(m.px, m.py - r);
      ctx.lineTo(m.px + r, m.py);
      ctx.lineTo(m.px, m.py + r);
      ctx.lineTo(m.px - r, m.py);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(m.px, m.py, 1.6 * k, 0, 2 * Math.PI);
      ctx.fill();
      ctx.fillText(m.label, m.px, m.py + r + 14 * k);
    } else {
      // (off the screen: an arrow at its edge, towards it)
      const W = this.overlay.width,
        H = this.overlay.height,
        e = 34 * k;
      const c = Math.cos(m.dir),
        s2 = Math.sin(m.dir);
      const f = Math.min((W / 2 - e) / Math.max(Math.abs(c), 1e-6), (H / 2 - e) / Math.max(Math.abs(s2), 1e-6));
      const x = W / 2 + c * f,
        y = H / 2 + s2 * f;
      ctx.translate(x, y);
      ctx.rotate(m.dir);
      ctx.beginPath();
      ctx.moveTo(10 * k, 0);
      ctx.lineTo(-6 * k, -7 * k);
      ctx.lineTo(-6 * k, 7 * k);
      ctx.closePath();
      ctx.fill();
      ctx.rotate(-m.dir);
      ctx.fillText(m.label, 0, 22 * k);
    }
    ctx.restore();
  }

  /**
   * The others' name tags where they are drawn (docs/PLAN-RESEAU.md R1): on screen, over the craft (its size
   * on the screen lifts the tag clear of it); off it, at the edge towards it with an arrow. Their name, the
   * craft and the distance; "signal lost" when its samples stopped.
   */
  private netTagsDrawn() {
    if (!this.netTags.length || this.renderer.offlineActive || uiHidden()) return [];
    const W = this.overlay.width,
      H = this.overlay.height,
      k = devicePixelRatio;
    const tanH = Math.tan((this.settings.fov * Math.PI) / 360);
    const fmt = (d: number) => (d < 1000 ? `${Math.round(d)} m` : `${(d / 1000).toFixed(d < 10_000 ? 1 : 0)} km`);
    return this.netTags.map((g) => {
      const [x, y, z] = g.at;
      const label = `${g.name} · ${g.kind} · ${g.ghost ? "…" : fmt(g.dist)}`;
      if (z > 1) {
        const px = ((x / z / (tanH * (W / H)) + 1) / 2) * W,
          py = ((1 - y / z / tanH) / 2) * H;
        // (lifted by the craft's half-size on the screen: some 7 m)
        const lift = Math.min(160 * k, Math.max(14 * k, (7 / z / tanH) * (H / 2)));
        if (px > 0 && px < W && py > 0 && py < H) return { ...g, x: px, y: py - lift, label, on: true, dir: 0 };
      }
      const dir = Math.atan2(-y, x);
      const m = 40 * k;
      const r = Math.min((W / 2 - m) / Math.abs(Math.cos(dir) || 1e-9), (H / 2 - m) / Math.abs(Math.sin(dir) || 1e-9));
      return { ...g, x: W / 2 + Math.cos(dir) * r, y: H / 2 + Math.sin(dir) * r, label, on: false, dir };
    });
  }

  /** The traffic on the screen: each aircraft's lights lit now and, within 40 km, its label over it. */
  private trafficDrawn() {
    if (!this.trafficMarks.length || this.renderer.offlineActive) {
      this.renderer.labelAsk = null;
      return [];
    }
    const W = this.overlay.width,
      H = this.overlay.height,
      k = devicePixelRatio;
    const tanH = Math.tan((this.settings.fov * Math.PI) / 360);
    const pr = (v: readonly number[]): [number, number] | null => {
      const [x, y, z] = v as [number, number, number];
      if (z < 1) return null;
      const px = ((x / z / (tanH * (W / H)) + 1) / 2) * W,
        py = ((1 - y / z / tanH) / 2) * H;
      return px > -20 && px < W + 20 && py > -20 && py < H + 20 ? [px, py] : null;
    };
    // (each mark from the craft, the camera standing off it — the eye's place: as the renderer places the meshes)
    const s = this.settings;
    const eye = s.ship && this.renderer.shipPose ? shipToCamera(this.renderer.shipPose, s.shipLookYaw, s.shipLookPitch).t : [0, 0, 0];
    const ofEye = (v: readonly number[]) => [v[0]! + eye[0]!, v[1]! + eye[1]!, v[2]! + eye[2]!];
    const out: {
      x: number;
      y: number;
      label: string | null;
      lights: { x: number; y: number; colour: string; r: number }[];
      alpha: number;
      /** the airport view's tag (drawn instead of the label) and the aircraft's own point under it */
      tag: TrafficMark["tag"];
      ax: number;
      ay: number;
    }[] = [];
    // (each mark tested against the scene — renderer.labelSeen, its occlusion depth read back at the object —: hidden behind a
    // building, a hill, a cloud, its label and lights fade out over a fifth of a second, and back in)
    this.renderer.labelAsk = {
      marks: this.trafficMarks.map((m) => ({ id: m.id, at: ofEye(m.at), r: m.r ?? 25 })),
      fov: this.settings.fov,
      mPerM: 1476.625 * (s.massSolar || 1),
    };
    const now = performance.now();
    const dt = Math.min(Math.max((now - this.labelClock) / 1000, 0), 0.25);
    this.labelClock = now;
    const seenNow = new Map<string, number>();
    for (const m of this.trafficMarks) {
      const want = this.renderer.labelSeen.get(m.id) === false ? 0 : 1;
      const was = this.labelAlpha.get(m.id) ?? want;
      const a = was + (want - was) * Math.min(1, dt / 0.2);
      seenNow.set(m.id, a);
      const c = pr(ofEye(m.at));
      if (!c || a < 0.02) continue;
      // (each light a glow some 1.5 m across, never under two pixels)
      const lights = m.lights
        .filter((l) => l.on)
        .map((l) => {
          const p = pr(ofEye(l.at));
          // (a lamp's glow some 35 cm across its lens, a point of light far off — never a ball near)
          const r = Math.min(9 * k * l.size, Math.max(1.6 * k * Math.sqrt(l.size), ((0.35 * l.size) / m.dist / tanH) * (H / 2)));
          return p ? { x: p[0], y: p[1], colour: l.colour, r } : null;
        })
        .filter((l): l is NonNullable<typeof l> => !!l);
      const lift = Math.min(120 * k, Math.max(12 * k, (20 / m.dist / tanH) * (H / 2)));
      // (the airport view's tags: its own overlay's — shown under body.airport-mode, hidden with the rest by H)
      const tag = m.tag && !document.body.classList.contains("hide-ui") && m.dist < 25_000 ? m.tag : null;
      out.push({
        x: c[0],
        y: c[1] - lift,
        label: !uiHidden() && m.dist < 40_000 ? m.label : null,
        lights,
        alpha: a,
        tag,
        ax: c[0],
        ay: c[1],
      });
    }
    this.labelAlpha = seenNow;
    return out;
  }

  /** the magnetosphere diagram's labels (AM7 — renderer.magnetoLabels): a dot at each anchor, a hairline up, the name */
  private drawMagneto(ctx: CanvasRenderingContext2D, labels: Renderer["magnetoLabels"]) {
    const W = this.overlay.width,
      H = this.overlay.height,
      k = devicePixelRatio;
    ctx.save();
    ctx.font = `500 ${11 * k}px ${FONT}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.shadowColor = "rgba(0,0,0,0.85)";
    ctx.shadowBlur = 0;
    ctx.shadowOffsetX = ctx.shadowOffsetY = 1 * k;
    // (decluttered: a label within 110 px of one drawn before it — the renderer's order, the boundaries first — left out)
    const placed: [number, number][] = [];
    for (const l of labels) {
      const x = ((l.x + 1) / 2) * W,
        y = ((1 - l.y) / 2) * H;
      if (placed.some(([px, py]) => Math.hypot(px - x, py - y) < 110 * k)) continue;
      placed.push([x, y]);
      ctx.fillStyle = l.colour;
      ctx.strokeStyle = l.colour;
      ctx.lineWidth = 1 * k;
      ctx.beginPath();
      ctx.arc(x, y, 2.2 * k, 0, 2 * Math.PI);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x, y - 4 * k);
      ctx.lineTo(x + 10 * k, y - 18 * k);
      ctx.stroke();
      // (a note's figures after the name; its source word translated)
      const note = l.note ? l.note.replace(/typical$|NOAA \(old\)$/, (m) => t(m)) : "";
      ctx.fillText(t(l.text) + note, x + 13 * k, y - 18 * k);
    }
    ctx.restore();
  }

  private drawTraffic(ctx: CanvasRenderingContext2D, marks: ReturnType<ViewOverlay["trafficDrawn"]>) {
    const k = devicePixelRatio;
    ctx.save();
    ctx.globalCompositeOperation = "source-over";
    ctx.font = `600 ${10 * k}px ${MONO}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    let tags = 0;
    for (const m of marks) {
      if (m.tag) {
        ctx.globalAlpha = m.alpha;
        drawAirportTag(ctx, m.tag, m.x, m.y, m.ax, m.ay, k);
        tags++;
        continue;
      }
      if (!m.label) continue;
      ctx.globalAlpha = m.alpha;
      const w = ctx.measureText(m.label).width + 8 * k;
      ctx.fillStyle = "rgba(4, 8, 14, 0.55)";
      ctx.fillRect(m.x - w / 2, m.y - 14 * k, w, 14 * k);
      ctx.fillStyle = "rgba(230, 236, 244, 0.95)";
      ctx.fillText(m.label, m.x, m.y - 2 * k);
    }
    // (the airport view's tags drawn: its e2e's probe — tests/e2e/airport-ui)
    this.overlay.dataset.tags = String(tags);
    ctx.restore();
  }

  /** PLAN-SCANNER-AAA SC5: the scanner's ident labels on the screen (scanner/labels.ts) — each mark the scan reached, where it stands
   *  from the eye, its brackets' half-size [px] from its radius */
  private scanLabelsDrawn(): (ScanLabel & { x: number; y: number; s: number })[] {
    const v = this.renderer.scan;
    const f = this.renderer.scanFronts;
    if (!v?.active || !f || !this.settings.scannerLabels || this.renderer.offlineActive || uiHidden()) return [];
    const W = this.overlay.width,
      H = this.overlay.height,
      k = devicePixelRatio;
    const tanH = Math.tan((this.settings.fov * Math.PI) / 360);
    const s = this.settings;
    const eye = s.ship && this.renderer.shipPose ? shipToCamera(this.renderer.shipPose, s.shipLookYaw, s.shipLookPitch).t : [0, 0, 0];
    const at = new Map([...this.trafficMarks, ...this.lighthouseMarks].map((m) => [m.id, m]));
    const R = this.scanRadar;
    const marks: ScanMarkIn[] = this.trafficMarks.map((m) => ({
      id: m.id,
      dist: m.dist,
      label: m.label,
      seen: this.labelAlpha.get(m.id) ?? 1,
      ...(m.id === R.lock ? { tag: "lock" as const } : m.id === R.selected ? { tag: "designated" as const } : {}),
    }));
    // (PLAN-PHARES-AAA PH7: the lighthouses about the view, their name and light — over the eye's horizon, by their geographic range)
    for (const m of this.lighthouseMarks) marks.push({ id: m.id, dist: m.dist, label: m.label, seen: 1, cls: "lighthouse" });
    // (SC4, SC5: the summits and the buildings the pass read back — where their samples stand on the screen)
    const u = unitsFor(this.settings);
    const sm = this.renderer.scanSamples;
    const onScreen = new Map<string, { x: number; y: number }>();
    if (sm && Number.isFinite(sm.aim?.lat ?? sm.grid.find((g) => g)?.lat ?? Number.NaN)) {
      for (const [i, p] of scanSummits(sm.grid, 6, summitReach(this.renderer.scanPass?.floats)).entries()) {
        const id = `scan:summit:${i}`;
        onScreen.set(id, p);
        marks.push({ id, dist: p.d, label: `▲ ${u.fAlt(p.h)}`, seen: 1, cls: "summit", mode: "topo" });
      }
    }
    if (sm)
      for (const b of scanBuildings(sm.grid)) {
        const id = `scan:building:${b.id}`;
        onScreen.set(id, b);
        marks.push({ id, dist: b.d, label: b.height !== null ? `↕ ${u.fAlt(b.height)}` : "", seen: 1, cls: "building" });
      }
    if (!marks.length) return [];
    const labels = scanLabels(marks, v, f);
    const out: (ScanLabel & { x: number; y: number; s: number })[] = [];
    for (const l of labels) {
      const q = onScreen.get(l.id);
      if (q) {
        out.push({ ...l, x: q.x * W, y: q.y * H, s: 7 * k });
        continue;
      }
      const m = at.get(l.id)!;
      const x = m.at[0] + eye[0]!,
        y = m.at[1] + eye[1]!,
        z = m.at[2] + eye[2]!;
      if (z < 1) continue;
      const px = ((x / z / (tanH * (W / H)) + 1) / 2) * W,
        py = ((1 - y / z / tanH) / 2) * H;
      if (px < -40 || px > W + 40 || py < -40 || py > H + 40) continue;
      out.push({ ...l, x: px, y: py, s: Math.min(90 * k, Math.max(9 * k, ((m.r ?? 25) / z / tanH) * (H / 2))) });
    }
    // (their texts never over one another: in the labels' order — the radar's, then the nearest —, one whose text would cover a kept
    // one's left out)
    const kept: typeof out = [];
    for (const l of out) {
      const tx = l.x + l.s + 6 * k,
        ty = l.y - l.s - 6 * k;
      if (kept.some((q) => Math.abs(q.x + q.s + 6 * k - tx) < 130 * k && Math.abs(q.y - q.s - 6 * k - ty) < 28 * k)) continue;
      kept.push(l);
    }
    return kept;
  }

  /** SC2: the aimed point in the structure mode — the samples' screen centre: its latitude and longitude, its distance, its height,
   *  the ground's detail there (the relief's and the imagery's tile levels, and whether that tile is drawn or stood in for) */
  private scanAimDrawn(): { lines: string[]; alpha: number; x: number; y: number } | null {
    const v = this.renderer.scan;
    if (!v?.active || !this.settings.scannerLabels || this.renderer.offlineActive || uiHidden()) return null;
    const alpha = scanModeAlpha(v, "structure");
    const sm = this.renderer.scanSamples;
    const a = sm ? aimOf(sm) : null;
    if (alpha <= 0.01 || !a || !Number.isFinite(a.lat)) return null;
    const u = unitsFor(this.settings);
    const lv = (x: number, name: string) => {
      const l = levelOf(x);
      return l ? `${name} z${l.z}${l.state === 5 ? "" : l.state === 4 ? "↓" : "…"}` : "";
    };
    const lod = [lv(a.reliefZ, t("relief")), lv(a.orthoZ, t("imagery"))].filter(Boolean).join(" · ");
    return {
      lines: [
        latLonText(a.lat, a.lon),
        `${u.dist(a.d).toFixed(a.d < 10_000 ? 2 : 1)} ${u.distName} · ${u.fAlt(a.h)}`,
        ...(lod ? [lod] : []),
      ],
      alpha,
      x: a.x,
      y: a.y,
    };
  }

  private drawScanAim(ctx: CanvasRenderingContext2D, aim: { lines: string[]; alpha: number; x: number; y: number }) {
    const k = devicePixelRatio;
    const x = aim.x * this.overlay.width,
      y = aim.y * this.overlay.height;
    ctx.save();
    ctx.globalAlpha = Math.min(1, aim.alpha);
    ctx.strokeStyle = "rgba(150, 230, 255, 0.95)";
    ctx.lineWidth = 1.3 * k;
    const r = 9 * k;
    ctx.beginPath();
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      ctx.moveTo(x + dx * r * 0.45, y + dy * r * 0.45);
      ctx.lineTo(x + dx * r * 1.6, y + dy * r * 1.6);
    }
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 2 * Math.PI);
    ctx.stroke();
    ctx.font = `600 ${10 * k}px ${MONO}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    const tx = x + r * 2.2;
    let ty = y + r * 2.2;
    for (const line of aim.lines) {
      const w = ctx.measureText(line).width + 6 * k;
      ctx.fillStyle = "rgba(4, 10, 16, 0.6)";
      ctx.fillRect(tx - 3 * k, ty - 10 * k, w, 13 * k);
      ctx.fillStyle = "rgba(205, 242, 255, 0.96)";
      ctx.fillText(line, tx, ty);
      ty += 14 * k;
    }
    ctx.restore();
  }

  /** SC5: each label — four corner brackets round the object, a hairline up to its class over its name and distance; the front's
   *  flash as it reached it */
  private drawScanLabels(ctx: CanvasRenderingContext2D, labels: ReturnType<ViewOverlay["scanLabelsDrawn"]>) {
    const k = devicePixelRatio;
    const u = unitsFor(this.settings);
    const CLS: Record<ScanLabel["cls"], string> = {
      aircraft: t("AIRCRAFT"),
      ship: t("SHIP"),
      object: t("OBJECT"),
      building: t("BUILDING"),
      summit: t("SUMMIT"),
      lighthouse: t("LIGHTHOUSE"),
    };
    const TONE: Record<ScanLabel["cls"], string> = {
      aircraft: "124, 214, 255",
      ship: "120, 170, 255",
      object: "255, 196, 92",
      building: "255, 110, 220",
      summit: "255, 226, 150",
      lighthouse: "255, 244, 196",
    };
    const TAG = { lock: t("LOCKED"), designated: t("DESIGNATED") };
    ctx.save();
    ctx.lineWidth = 1.4 * k;
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    for (const l of labels) {
      const c = TONE[l.cls];
      ctx.globalAlpha = Math.min(1, l.alpha);
      ctx.strokeStyle = `rgba(${c}, ${0.85 + 0.15 * l.flash})`;
      const s = l.s * (1 + 0.35 * l.flash);
      const e = Math.max(4 * k, s * 0.4);
      ctx.beginPath();
      for (const [sx, sy] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ] as const) {
        ctx.moveTo(l.x + sx * s, l.y + sy * (s - e));
        ctx.lineTo(l.x + sx * s, l.y + sy * s);
        ctx.lineTo(l.x + sx * (s - e), l.y + sy * s);
      }
      // (the hairline up and right to the text)
      const tx = l.x + s + 6 * k;
      const ty = l.y - s - 6 * k;
      ctx.moveTo(l.x + s, l.y - s);
      ctx.lineTo(tx, ty);
      ctx.lineTo(tx + 14 * k, ty);
      ctx.stroke();
      if (l.flash > 0.02) {
        ctx.fillStyle = `rgba(${c}, ${0.25 * l.flash})`;
        ctx.fillRect(l.x - s, l.y - s, 2 * s, 2 * s);
      }
      const dist = `${u.dist(l.dist).toFixed(l.dist < 10_000 ? 1 : 0)} ${u.distName}`;
      ctx.font = `700 ${9 * k}px ${MONO}`;
      ctx.fillStyle = `rgba(${c}, 0.95)`;
      ctx.fillText(`${l.tag ? `${TAG[l.tag]} · ` : ""}${CLS[l.cls]} · ${dist}`, tx + 2 * k, ty - 3 * k);
      if (l.tag) {
        // (the radar's own: a second, red bracket round it)
        ctx.strokeStyle = l.tag === "lock" ? "rgba(255, 80, 70, 0.95)" : "rgba(255, 200, 80, 0.95)";
        ctx.strokeRect(l.x - s - 3 * k, l.y - s - 3 * k, 2 * s + 6 * k, 2 * s + 6 * k);
      }
      ctx.font = `600 ${11 * k}px ${MONO}`;
      ctx.fillStyle = "rgba(236, 246, 255, 0.96)";
      ctx.fillText(l.name, tx + 2 * k, ty + 12 * k);
    }
    ctx.restore();
  }

  private drawNetTags(ctx: CanvasRenderingContext2D, tags: ReturnType<ViewOverlay["netTagsDrawn"]>) {
    const k = devicePixelRatio;
    ctx.save();
    ctx.font = `600 ${11 * k}px ${MONO}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    for (const g of tags) {
      ctx.globalAlpha = g.ghost ? 0.45 : 1;
      ctx.fillStyle = g.colour;
      ctx.strokeStyle = g.colour;
      ctx.lineWidth = 1.5 * k;
      if (g.on) {
        // (a caret pointing down at the craft, the tag above it)
        ctx.beginPath();
        ctx.moveTo(g.x - 5 * k, g.y - 6 * k);
        ctx.lineTo(g.x, g.y);
        ctx.lineTo(g.x + 5 * k, g.y - 6 * k);
        ctx.stroke();
      } else {
        ctx.save();
        ctx.translate(g.x, g.y);
        ctx.rotate(g.dir);
        ctx.beginPath();
        ctx.moveTo(10 * k, 0);
        ctx.lineTo(-5 * k, -6 * k);
        ctx.lineTo(-5 * k, 6 * k);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      const w = ctx.measureText(g.label).width + 10 * k;
      const ty = g.on ? g.y - 9 * k : g.y - 12 * k;
      ctx.fillStyle = "rgba(4, 8, 14, 0.62)";
      ctx.fillRect(g.x - w / 2, ty - 15 * k, w, 16 * k);
      ctx.fillStyle = g.colour;
      ctx.fillText(g.label, g.x, ty);
    }
    ctx.restore();
  }

  /**
   * The targeting HUD's figures (ui/targethud.ts): flying, always there; else while the camera is
   * handled, then fading, as the brackets did.
   */
  private lockDraw() {
    if (this.renderer.offlineActive || uiHidden()) return null;
    const idle = (performance.now() - this.camera.activity) / 1000;
    const alpha = this.settings.ship ? 1 : idle < 1.6 ? 1 : Math.max(0, 1 - (idle - 1.6) / 0.8);
    if (alpha <= 0) return null;
    // (on the approach, under 20 km over a runway: the eyes on the runway — no far target in the middle
    // of the view down to the flare)
    const rw = this.camera.piloting ? this.camera.runwayView() : null;
    if (rw && rw.agl < 20e3) return null;
    // (a craft that never leaves the Earth: no body to aim at — a fighter's radar and its own symbology mark what matters)
    if (this.camera.piloting && !targetShown(this.settings)) return null;
    const v = this.camera.lockView();
    if (!v || !v.dir.every(Number.isFinite)) return null;
    return { v: { ...v, colour: v.colour || BODY_COLOURS[v.id as Target] || "" }, alpha };
  }

  /**
   * The target's marker: corner brackets around its apparent image (lensed and light-delayed), or an
   * arrow at the edge of the view when it is off-screen. Shown while the camera is handled, then fades.
   */
  private targetMarker() {
    if (this.renderer.offlineActive || uiHidden()) return null;
    const idle = (performance.now() - this.camera.activity) / 1000;
    const alpha = idle < 1.6 ? 1 : Math.max(0, 1 - (idle - 1.6) / 0.8);
    if (alpha <= 0) return null;
    if (this.camera.piloting && !targetShown(this.settings)) return null;
    const info = this.camera.targetInfo();
    if (!info) return null;
    const W = this.overlay.width;
    const H = this.overlay.height;
    const tanH = Math.tan((this.settings.fov * Math.PI) / 360);
    const { cam, look } = info;
    const f = look[0] * cam.fwd[0] + look[1] * cam.fwd[1] + look[2] * cam.fwd[2];
    const x = look[0] * cam.right[0] + look[1] * cam.right[1] + look[2] * cam.right[2];
    const y = look[0] * cam.up[0] + look[1] * cam.up[1] + look[2] * cam.up[2];
    let px = NaN;
    let py = NaN;
    let onScreen = false;
    if (f > 1e-3) {
      px = ((x / f / (tanH * (W / H)) + 1) / 2) * W;
      py = ((1 - y / f / tanH) / 2) * H;
      onScreen = px > 0 && px < W && py > 0 && py < H;
    }
    const radius = Math.max(14 * devicePixelRatio, (Math.tan(info.ang) / tanH) * (H / 2) * 1.25);
    const riding = info.body === "star" ? this.camera.riding : 0;
    const label = `${this.settings.rotation === "orbit" ? "↻ " : ""}${info.name.toUpperCase()} · ${info.dist < 1e4 ? info.dist.toFixed(info.dist < 10 ? 2 : 1) : "∞"} M${riding > 0.5 ? " · co-moving" : ""}`;
    const dir = Math.atan2(-y, x); // screen direction of the target (off-screen arrow)
    return {
      body: info.body,
      px,
      py,
      radius,
      onScreen,
      dir,
      alpha,
      label,
      key: [info.body, px.toFixed(1), py.toFixed(1), radius.toFixed(1), onScreen, dir.toFixed(3), alpha.toFixed(2), label].join(),
    };
  }

  private drawMarker(ctx: CanvasRenderingContext2D, m: NonNullable<ReturnType<ViewOverlay["targetMarker"]>>) {
    const k = devicePixelRatio;
    const c = BODY_COLOURS[m.body];
    ctx.save();
    ctx.globalAlpha = m.alpha;
    ctx.strokeStyle = `rgba(${c}, 0.9)`;
    ctx.fillStyle = `rgba(${c}, 0.95)`;
    ctx.lineWidth = 1.4 * k;
    ctx.font = `600 ${12 * k}px ${FONT}`;
    ctx.shadowColor = "rgba(0,0,0,0.8)";
    // (a crisp drop shadow, not a blurred one: a blur is a GPU pass per draw — it cost the tracer
    // 23 → 9 fps once)
    ctx.shadowBlur = 0;
    ctx.shadowOffsetX = ctx.shadowOffsetY = 1 * k;
    if (m.onScreen && m.body === "barycentre") {
      // a point: ⊕
      const r = 9 * k;
      ctx.beginPath();
      ctx.arc(m.px, m.py, r, 0, 2 * Math.PI);
      ctx.moveTo(m.px - 1.6 * r, m.py);
      ctx.lineTo(m.px + 1.6 * r, m.py);
      ctx.moveTo(m.px, m.py - 1.6 * r);
      ctx.lineTo(m.px, m.py + 1.6 * r);
      ctx.stroke();
      ctx.textAlign = "center";
      ctx.fillText(m.label, m.px, Math.min(m.py + 2.4 * r + 8 * k, this.overlay.height - 8 * k));
    } else if (m.onScreen) {
      const r = m.radius;
      const l = Math.min(r * 0.45, 12 * k);
      ctx.beginPath();
      for (const [sx, sy] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ] as const) {
        ctx.moveTo(m.px + sx * r, m.py + sy * (r - l));
        ctx.lineTo(m.px + sx * r, m.py + sy * r);
        ctx.lineTo(m.px + sx * (r - l), m.py + sy * r);
      }
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(m.px, m.py, 1.6 * k, 0, 2 * Math.PI);
      ctx.fill();
      ctx.textAlign = "center";
      ctx.fillText(m.label, m.px, Math.min(m.py + r + 15 * k, this.overlay.height - 8 * k));
    } else {
      // arrow on an ellipse inset from the edges, pointing at the target
      const W = this.overlay.width;
      const H = this.overlay.height;
      const ax = W / 2 + Math.cos(m.dir) * (W / 2 - 36 * k);
      const ay = H / 2 + Math.sin(m.dir) * (H / 2 - 36 * k);
      ctx.translate(ax, ay);
      ctx.rotate(m.dir);
      ctx.beginPath();
      ctx.moveTo(12 * k, 0);
      ctx.lineTo(-6 * k, -8 * k);
      ctx.lineTo(-2 * k, 0);
      ctx.lineTo(-6 * k, 8 * k);
      ctx.closePath();
      ctx.fill();
      ctx.rotate(-m.dir);
      ctx.textAlign = Math.cos(m.dir) > 0.3 ? "right" : Math.cos(m.dir) < -0.3 ? "left" : "center";
      const tx = Math.cos(m.dir) > 0.3 ? -16 * k : Math.cos(m.dir) < -0.3 ? 16 * k : 0;
      const ty = Math.sin(m.dir) > 0.3 ? -16 * k : 20 * k;
      ctx.fillText(m.label, tx, ty);
    }
    ctx.restore();
  }

  /** Name of the body under the pointer (click: select, double-click: fly to it). */
  private drawHover(ctx: CanvasRenderingContext2D, h: NonNullable<CameraController["hover"]>) {
    const k = devicePixelRatio;
    const c = BODY_COLOURS[h.body];
    ctx.save();
    ctx.font = `600 ${12 * k}px ${FONT}`;
    ctx.fillStyle = `rgba(${c}, 0.95)`;
    ctx.shadowColor = "rgba(0,0,0,0.85)";
    // (a crisp drop shadow, not a blurred one: a blur is a GPU pass per draw — it cost the tracer
    // 23 → 9 fps once)
    ctx.shadowBlur = 0;
    ctx.shadowOffsetX = ctx.shadowOffsetY = 1 * k;
    ctx.textAlign = "left";
    const hint = h.body === this.settings.target ? t("double-click: fly to") : t("click: target");
    ctx.fillText(`${BODY_NAMES[h.body]}`, (h.x + 14) * k, (h.y + 22) * k);
    ctx.fillStyle = "rgba(255,255,255,0.6)";
    ctx.font = `500 ${11 * k}px ${FONT}`;
    ctx.fillText(hint, (h.x + 14) * k, (h.y + 35) * k);
    ctx.restore();
  }

  /** The telescope's overlay (ui/telescope.ts): the lens, the target where it is, the tracking. */
  private telescopeView(cam: ReturnType<typeof cameraFrame>): TelescopeView | null {
    if (!this.settings.telescope || this.renderer.offlineActive || uiHidden()) return null;
    const tanH = Math.tan((this.settings.fov * Math.PI) / 360);
    const aspect = this.overlay.width / Math.max(this.overlay.height, 1);
    const rig = this.camera.rig;
    let target: TelescopeView["target"] = null;
    if (rig.star) {
      const look = lookOf(this.settings, cam, rig.star);
      const ndc = projectLook(cam, look, tanH, aspect);
      target = { name: rig.starName || "Sidereal", ang: rig.starAng, ndc: ndc ? [ndc[0], ndc[1]] : null };
    } else if (this.settings.lookAt) {
      const info = this.camera.targetInfo();
      const ndc = info ? projectLook(cam, info.look, tanH, aspect) : null;
      target = info ? { name: info.name, ang: info.seen, dist: info.dist, ndc: ndc ? [ndc[0], ndc[1]] : null } : null;
    }
    const ex = this.telescopeExtras?.(cam);
    const clean = !!ex?.cleanView;
    return {
      fov: this.settings.fov,
      mPerM: 1476.625 * this.settings.massSolar,
      tracking: !!rig.star || this.settings.lookAt,
      spot: this.settings.telescopeSpot && this.settings.autoExposure && !rig.star,
      target,
      reticle: clean ? "off" : (ex?.reticle ?? "cross"),
      showMeasures: clean ? false : (ex?.showMeasures ?? true),
      vignette: clean ? false : (ex?.vignette ?? true),
      nightVision: ex?.nightVision ?? false,
      northAngleRad: ex?.northAngleRad ?? null,
      eastAngleRad: ex?.eastAngleRad ?? null,
      splitX: ex?.splitX ?? -1,
      domHud: ex?.domHud ?? false,
    };
  }

  private drawCrosshair(ctx: CanvasRenderingContext2D) {
    const x = this.overlay.width / 2;
    const y = this.overlay.height / 2;
    const k = devicePixelRatio;
    ctx.strokeStyle = "rgba(255,255,255,0.55)";
    ctx.lineWidth = 1.2 * k;
    ctx.beginPath();
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      ctx.moveTo(x + dx! * 5 * k, y + dy! * 5 * k);
      ctx.lineTo(x + dx! * 12 * k, y + dy! * 12 * k);
    }
    ctx.stroke();
  }
}

/** the airport view's tones (ui/airportui.css): on final, rolling, waiting, done, about the airport, the one filmed */
const TAG_TONE: Record<string, string> = {
  final: "#6fe3a1",
  roll: "#63c8ff",
  wait: "#ffb35c",
  done: "#9aa6b6",
  other: "#c3b2ff",
  filmed: "#ffb35c",
};

/**
 * An airport view's tag (PLAN-AEROPORT-AAA AAA-3): a hairline from the aircraft up to a small plate — its airline's colour on its left
 * edge, its callsign, its type and status under it in its tone; the one filmed outlined in amber and a little larger.
 */
function drawAirportTag(
  ctx: CanvasRenderingContext2D,
  g: NonNullable<TrafficMark["tag"]>,
  x: number,
  y: number,
  ax: number,
  ay: number,
  k: number,
) {
  const big = g.tone === "filmed" ? 1.15 : 1;
  const tone = TAG_TONE[g.tone] ?? "#c3b2ff";
  ctx.save();
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.font = `600 ${11 * k * big}px ${MONO}`;
  const w1 = ctx.measureText(g.title).width;
  ctx.font = `500 ${9 * k * big}px ${MONO}`;
  const w2 = ctx.measureText(g.sub).width;
  const pad = 6 * k,
    bar = 3 * k;
  const w = Math.max(w1, w2) + 2 * pad + bar,
    hgt = 28 * k * big;
  const bx = x - w / 2,
    by = y - hgt - 6 * k;
  // (the hairline down to the aircraft, a dot at it)
  ctx.strokeStyle = g.tone === "filmed" ? tone : "rgba(230,236,244,0.55)";
  ctx.lineWidth = 1 * k;
  ctx.beginPath();
  ctx.moveTo(x, by + hgt);
  ctx.lineTo(ax, ay - 4 * k);
  ctx.stroke();
  ctx.fillStyle = ctx.strokeStyle;
  ctx.beginPath();
  ctx.arc(ax, ay - 2 * k, 2 * k, 0, 2 * Math.PI);
  ctx.fill();
  // (the plate)
  ctx.fillStyle = "rgba(7, 11, 18, 0.78)";
  ctx.fillRect(bx, by, w, hgt);
  ctx.fillStyle = `rgb(${g.colour[0]},${g.colour[1]},${g.colour[2]})`;
  ctx.fillRect(bx, by, bar, hgt);
  if (g.tone === "filmed") {
    ctx.strokeStyle = tone;
    ctx.lineWidth = 1.5 * k;
    ctx.strokeRect(bx + 0.5, by + 0.5, w - 1, hgt - 1);
  }
  ctx.fillStyle = "rgba(240, 244, 250, 0.97)";
  ctx.font = `600 ${11 * k * big}px ${MONO}`;
  ctx.fillText(g.title, bx + bar + pad, by + 12.5 * k * big);
  ctx.fillStyle = tone;
  ctx.font = `500 ${9 * k * big}px ${MONO}`;
  ctx.fillText(g.sub, bx + bar + pad, by + 23.5 * k * big);
  ctx.restore();
}
