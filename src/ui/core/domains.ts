/**
 * Formal UI Functional Domains, Strategic Screen Zones & Live DOM Geometry Auditor (AAA UI Refacto).
 *
 * Single source of truth for:
 *   - The 6 canonical functional domains (grouping Date/Calendar/Warp/Eclipses under TIME_SKY, etc.)
 *   - The 6 strategic screen zones and their non-overlapping flex rails
 *   - `auditLiveScreenRects()`: real browser pixel-overlap & TopBar geometry auditor exposed on `__bh.ui.auditLayout()`
 */

export type UiDomainId = "MODE" | "TIME_SKY" | "CAMERA_OPTICS" | "WORLD_NAV" | "CAPTURE_STUDIO" | "SYSTEM_COMPANION";

export interface UiDomainSpec {
  id: UiDomainId;
  label: { fr: string; en: string };
  description: string;
  topbarIds: readonly string[];
}

export const UI_DOMAINS: readonly UiDomainSpec[] = [
  {
    id: "MODE",
    label: { fr: "Mode de jeu", en: "Game Mode" },
    description: "Switch between Ship (F1), On Foot (F2), Free Camera (F3), Photo (F4), and Airport Broadcast.",
    topbarIds: [],
  },
  {
    id: "TIME_SKY",
    label: { fr: "Temps, Calendrier & Ciel", en: "Time, Calendar & Sky" },
    description: "Unified pole grouping Date/Calendar, Transport/Warp, Eclipses, Sky Chart, and Sky Events.",
    topbarIds: ["tb-time", "btn-eclipses", "btn-sky", "btn-skyevents"],
  },
  {
    id: "CAMERA_OPTICS",
    label: { fr: "Caméra & Optique", en: "Camera & Optics" },
    description: "Unified pole grouping CameraPanel (4 tabs), Telescope/Observatory, Tripod, Director, and Airport Live.",
    topbarIds: ["btn-camera", "btn-observe", "btn-tripod"],
  },
  {
    id: "WORLD_NAV",
    label: { fr: "Monde & Navigation", en: "World & Navigation" },
    description: "Atlas, Place craft/walker, Weather/METAR, GIS Explorer & GIS in flight, and Scenes.",
    topbarIds: ["btn-atlas", "btn-place", "btn-weather", "btn-gis", "btn-gis-flight", "btn-scenes"],
  },
  {
    id: "CAPTURE_STUDIO",
    label: { fr: "Capture & Studio", en: "Capture & Studio" },
    description: "PNG Capture, Offline Render / Video Studio, and Multiple Exposure.",
    topbarIds: ["btn-capture", "btn-render", "btn-multiexposure"],
  },
  {
    id: "SYSTEM_COMPANION",
    label: { fr: "Système & TARS", en: "System & TARS" },
    description: "TARS companion, Sound/Music, Player Settings, Labo, Help, Linux OBC, and Dev Tools.",
    topbarIds: ["topbar-tars", "btn-sound", "btn-mixer", "btn-music", "btn-settings", "btn-info", "btn-help", "btn-obc", "btn-tools"],
  },
];

export interface LiveRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LiveOverlap {
  a: string;
  b: string;
  areaPx: number;
  rectA: LiveRect;
  rectB: LiveRect;
}

export interface LiveLayoutAudit {
  viewport: { w: number; h: number };
  mode: string;
  topbar: {
    present: boolean;
    hidden: boolean;
    wrapped: boolean;
    compact: boolean;
    height: number;
    visibleDirectButtons: number;
    moreVisible: boolean;
    timeRect: LiveRect | null;
    cameraRect: LiveRect | null;
  };
  rails: Record<string, { visibleChildren: number; rect: LiveRect | null }>;
  visibleSurfaces: { id: string; rect: LiveRect }[];
  overlaps: LiveOverlap[];
}

function rectOf(el: Element | null): LiveRect | null {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return null;
  const cs = getComputedStyle(el);
  if (cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) < 0.05) return null;
  return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
}

function overlapArea(a: LiveRect, b: LiveRect): number {
  const ox = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const oy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  return ox * oy;
}

/**
 * Measures actual rendered bounding boxes in the live browser DOM and detects
 * real pixel-level overlaps (> 16 px²) between visible non-nested UI chrome/HUD surfaces.
 */
export function auditLiveScreenRects(): LiveLayoutAudit {
  const tb = document.getElementById("topbar");
  const tbRect = rectOf(tb);
  const directBtns = tb
    ? [...tb.querySelectorAll<HTMLElement>(".tb-act, .tb-tars, .tb-invariant button, .tb-free button")].filter((el) => rectOf(el) !== null)
    : [];
  const moreBtn = tb?.querySelector<HTMLElement>('[data-testid="topbar-more"]') ?? null;

  const railIds = ["rail-tl", "rail-tc", "rail-tr", "rail-bl", "rail-bc", "rail-br"];
  const rails: Record<string, { visibleChildren: number; rect: LiveRect | null }> = {};
  for (const id of railIds) {
    const r = document.getElementById(id);
    const visKids = r ? [...r.children].filter((c) => rectOf(c) !== null).length : 0;
    rails[id] = { visibleChildren: visKids, rect: rectOf(r) };
  }

  // Candidate top-level fixed UI elements to check for pairwise pixel overlap
  const selectors: [string, string][] = [
    ["topbar", "#topbar"],
    ["hud-details", "#hud"],
    ["lab-panel", "#panel:not(.collapsed)"],
    ["camera-panel", "#cam-pop:not([hidden])"],
    ["photo-bar", '[data-testid="photo"]:not([hidden])'],
    ["navball", '[data-testid="fl-navball-cluster"]:not([hidden])'],
    ["key-hints", ".kh.show"],
    ["eots-head-exit", '[data-testid="eots-head-exit"]:not([hidden])'],
    ["airport-caption", '[data-testid="airport-caption"]:not([hidden])'],
    ["rail-tl", "#rail-tl"],
    ["rail-tc", "#rail-tc"],
    ["rail-tr", "#rail-tr"],
    ["rail-bl", "#rail-bl"],
    ["rail-bc", "#rail-bc"],
    ["rail-br", "#rail-br"],
  ];

  const found: { id: string; el: Element; rect: LiveRect }[] = [];
  for (const [id, sel] of selectors) {
    const el = document.querySelector(sel);
    const r = rectOf(el);
    if (el && r) found.push({ id, el, rect: r });
  }

  const overlaps: LiveOverlap[] = [];
  for (let i = 0; i < found.length; i++) {
    for (let j = i + 1; j < found.length; j++) {
      const A = found[i]!;
      const B = found[j]!;
      // Skip parent/child containment (e.g., rail-br containing scenery-credit)
      if (A.el.contains(B.el) || B.el.contains(A.el)) continue;
      const area = overlapArea(A.rect, B.rect);
      if (area > 16) {
        overlaps.push({ a: A.id, b: B.id, areaPx: area, rectA: A.rect, rectB: B.rect });
      }
    }
  }

  return {
    viewport: { w: innerWidth, h: innerHeight },
    mode: document.body.dataset.mode ?? "unknown",
    topbar: {
      present: !!tb,
      hidden: tb ? tb.hidden : true,
      wrapped: tb ? tb.classList.contains("tb-wrap") : false,
      compact: tb ? tb.classList.contains("tb-compact") : false,
      height: tbRect?.h ?? 0,
      visibleDirectButtons: directBtns.length,
      moreVisible: moreBtn ? !moreBtn.hidden : false,
      timeRect: rectOf(tb?.querySelector(".tb-time") ?? null),
      cameraRect: rectOf(document.getElementById("btn-camera")),
    },
    rails,
    visibleSurfaces: found.map(({ id, rect }) => ({ id, rect })),
    overlaps,
  };
}
