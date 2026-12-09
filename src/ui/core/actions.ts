// Unified UI Action Registry & Side-Effect Tracer (Lot L0).
// Single source of truth for buttons, shortcuts, window.__bh.ui, and TARS interface actions:
// every action declares its allowed modes, optional guard (explicit refusal reason), and expected
// side effects; every dispatch is recorded in a bounded ring buffer for unit tests and e2e proofs.

export type ActionSource = "ui" | "key" | "wheel" | "bh" | "tars" | "system";

export interface UiSnapshot {
  mode: string;
  held: boolean;
  openSurfaces: string[];
}

export interface UiActionEffects {
  opensSurface?: string;
  closesSurface?: string;
  togglesSurface?: string;
  holdsSim?: "always" | "solo-only" | "never";
}

export interface UiActionSpec {
  id: string;
  label: string;
  surfaceId?: string;
  modes?: readonly string[] | "all";
  /** Return a non-null refusal message to block execution cleanly. */
  guard?: () => string | null;
  effects?: UiActionEffects;
  /** a string returned: the action refused there, with that reason (the surface that would not open says why) */
  run: (arg?: unknown) => string | null | undefined | void;
}

export interface UiTraceEntry {
  t: number;
  id: string;
  source: ActionSource;
  ok: boolean;
  refused?: string;
  before: UiSnapshot;
  after: UiSnapshot;
}

export interface UiDispatchResult {
  ok: boolean;
  refused?: string;
  before: UiSnapshot;
  after: UiSnapshot;
}

export interface UiSurfaceHandle {
  id: string;
  isOpen: () => boolean;
  /** a string returned: not opened, with that reason (the sky's events off the Earth…) */
  open: (arg?: unknown) => string | null | undefined | void;
  close: () => void;
  /** the selector of its element when open — the verification reads its real layer (z) there (V5c) */
  sel?: string;
}

const MAX_TRACE = 200;

export class UiActionRegistry {
  private actions = new Map<string, UiActionSpec>();
  private surfaces = new Map<string, UiSurfaceHandle>();
  private entries: UiTraceEntry[] = [];
  private snapshotFn: () => { mode: string; held: boolean };

  constructor(snapshotFn: () => { mode: string; held: boolean } = () => ({ mode: "free", held: false })) {
    this.snapshotFn = snapshotFn;
  }

  setSnapshotProvider(fn: () => { mode: string; held: boolean }) {
    this.snapshotFn = fn;
  }

  registerSurface(handle: UiSurfaceHandle) {
    this.surfaces.set(handle.id, handle);
    this.register({
      id: `surface.open:${handle.id}`,
      label: `Open ${handle.id}`,
      surfaceId: handle.id,
      effects: { opensSurface: handle.id },
      run: (arg) => handle.open(arg),
    });
    this.register({
      id: `surface.close:${handle.id}`,
      label: `Close ${handle.id}`,
      surfaceId: handle.id,
      effects: { closesSurface: handle.id },
      run: () => handle.close(),
    });
    this.register({
      id: `surface.toggle:${handle.id}`,
      label: `Toggle ${handle.id}`,
      surfaceId: handle.id,
      effects: { togglesSurface: handle.id },
      run: (arg) => (handle.isOpen() ? handle.close() : handle.open(arg)),
    });
  }

  register(spec: UiActionSpec) {
    this.actions.set(spec.id, spec);
  }

  has(id: string): boolean {
    return this.actions.has(id);
  }

  hasSurface(id: string): boolean {
    return this.surfaces.has(id);
  }

  /** The selector of a surface's element (null: none declared) — for the verification (tests/e2e/ui-explore). */
  surfaceSel(id: string): string | null {
    return this.surfaces.get(id)?.sel ?? null;
  }

  list(): string[] {
    return [...this.actions.keys()].sort();
  }

  listSurfaces(): string[] {
    return [...this.surfaces.keys()].sort();
  }

  state(): UiSnapshot {
    const base = this.snapshotFn();
    const openSurfaces: string[] = [];
    for (const [id, h] of this.surfaces) {
      try {
        if (h.isOpen()) openSurfaces.push(id);
      } catch {
        // ignore uninitialized surface query
      }
    }
    openSurfaces.sort();
    return { mode: base.mode, held: base.held, openSurfaces };
  }

  dispatch(id: string, arg?: unknown, source: ActionSource = "ui"): UiDispatchResult {
    const before = this.state();
    const spec = this.actions.get(id);
    if (!spec) {
      const entry: UiTraceEntry = { t: Date.now(), id, source, ok: false, refused: `Unknown UI action "${id}"`, before, after: before };
      this.pushTrace(entry);
      return { ok: false, refused: entry.refused, before, after: before };
    }
    if (spec.modes && spec.modes !== "all" && !spec.modes.includes(before.mode)) {
      const refused = `Action "${id}" not available in mode "${before.mode}"`;
      const entry: UiTraceEntry = { t: Date.now(), id, source, ok: false, refused, before, after: before };
      this.pushTrace(entry);
      return { ok: false, refused, before, after: before };
    }
    const reason = spec.guard?.() ?? null;
    if (reason) {
      const entry: UiTraceEntry = { t: Date.now(), id, source, ok: false, refused: reason, before, after: before };
      this.pushTrace(entry);
      return { ok: false, refused: reason, before, after: before };
    }
    // (a refusal said by the action itself — before 9 Dec 2026 dropped: the sky's events refused off the Earth answered « ok » to
    //  __bh and TARS, nothing open — the e2e ui-explore saw it never opened, V10 lot 11)
    const said = spec.run(arg);
    if (typeof said === "string" && said) {
      const after = this.state();
      this.pushTrace({ t: Date.now(), id, source, ok: false, refused: said, before, after });
      return { ok: false, refused: said, before, after };
    }
    const after = this.state();
    this.pushTrace({ t: Date.now(), id, source, ok: true, before, after });
    return { ok: true, before, after };
  }

  open(surfaceId: string, arg?: unknown, source: ActionSource = "bh"): UiDispatchResult {
    return this.dispatch(`surface.open:${surfaceId}`, arg, source);
  }

  close(surfaceId: string, source: ActionSource = "bh"): UiDispatchResult {
    return this.dispatch(`surface.close:${surfaceId}`, undefined, source);
  }

  toggle(surfaceId: string, arg?: unknown, source: ActionSource = "bh"): UiDispatchResult {
    return this.dispatch(`surface.toggle:${surfaceId}`, arg, source);
  }

  trace(limit = 50): UiTraceEntry[] {
    return this.entries.slice(-Math.max(0, limit));
  }

  clearTrace() {
    this.entries.length = 0;
  }

  private pushTrace(e: UiTraceEntry) {
    this.entries.push(e);
    if (this.entries.length > MAX_TRACE) this.entries.splice(0, this.entries.length - MAX_TRACE);
  }
}
