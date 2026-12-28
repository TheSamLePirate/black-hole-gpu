// Shared types for the embedded Linux On-Board Computer (OBC) — docs/PLAN-LINUX-OBC.md.
// Pure types (no DOM / WebGPU / unkernel runtime imports) so crew/, tests/, and main share one contract.

export type ObcPhase = "off" | "booting" | "ready" | "suspended" | "error";

export type ObcTheme = "interstellar" | "f35" | "a320" | "amber";

export type ObcViewMode = "term" | "fb" | "split";

export type ObcDistro = "alpine" | "debian";

export type ObcMemoryMiB = 512 | 1024 | 2048 | 4096;

export type ObcCpuCount = 1 | 2 | 4;

export type ObcWispMode = "auto" | "prod" | "local" | "custom" | "off";

/** Swap: none; zram, a compressed disk in memory; zswap, the same in front of a file on the saved disk. */
export type ObcSwap = "off" | "zram" | "zswap";

export type ObcDiskSize = 4 | 8 | 16 | 32;

export const OBC_DISK_OPTIONS: readonly ObcDiskSize[] = [4, 8, 16, 32];

export const OBC_MEMORY_OPTIONS: readonly ObcMemoryMiB[] = [512, 1024, 2048, 4096];

export const OBC_CPU_OPTIONS: readonly ObcCpuCount[] = [1, 2, 4];

export type ObcToolchainProfile = "python" | "node" | "bun" | "rust" | "claude" | "pi" | "full" | "all";

export interface ObcConfig {
  /** Linux rootfs distribution ("alpine" = Alpine 3.24 musl, "debian" = Debian 13 Trixie glibc) */
  distro: ObcDistro;
  /** Guest RAM in MiB (512, 1024, 2048 default, or 4096) */
  memoryMiB: ObcMemoryMiB;
  /** SMP vCPU count requested from Unkernel (1, 2, or 4; requires crossOriginIsolated for >1) */
  cpus: ObcCpuCount;
  /** Virtual /dev/fb0 width & height [px] */
  fbWidth: number;
  fbHeight: number;
  /** Enable kwemu Wasm JIT compiler */
  jit: boolean;
  /** Enable /dev/kwshm host-guest shared memory device */
  shm: boolean;
  /** Enable Unkernel guest CPU sampler (`vm.profile()`) */
  profile: boolean;
  /** Keep the /data disk (and /home/pilot) from one start to the next: OPFS, else IndexedDB */
  persistData: boolean;
  /** The saved disk's size [GiB]: grown to it, never shrunk (it takes in the browser only what is written) */
  diskGiB: ObcDiskSize;
  /** Swap, for programs larger than the memory */
  swap: ObcSwap;
  /** Wisp v1 relay selection mode */
  wispMode: ObcWispMode;
  /** Subtle CRT scanlines & cockpit phosphor glow FX */
  crtFx: boolean;
  /** Forward guest /dev/dsp & ALSA audio to WebAudio */
  soundEnabled: boolean;
  /** Allow mouse clicks/scroll/drag reporting to mouse-aware TUIs (bare hover floods always suppressed) */
  termMouse: boolean;
  /** Visual palette override ("auto" matches active craft) */
  theme: "auto" | ObcTheme;
  /** Sim-clock behavior when simulator is frozen/paused */
  syncMode: "interactive" | "strict";
  /** Terminal font size [px] (11..16) */
  fontSize: number;
  /** HUD console panel background opacity (0.72..1.0) */
  panelOpacity: number;
}

export const DEFAULT_OBC_CONFIG: ObcConfig = {
  distro: "alpine",
  memoryMiB: 2048,
  cpus: 4,
  fbWidth: 512,
  fbHeight: 512,
  jit: true,
  shm: false,
  profile: false,
  persistData: true,
  diskGiB: 4,
  swap: "off",
  wispMode: "auto",
  crtFx: true,
  soundEnabled: false,
  termMouse: true,
  theme: "auto",
  syncMode: "interactive",
  fontSize: 13,
  panelOpacity: 0.94,
};

export type ObcWarmupState = "idle" | "warming" | "ready";

export interface ObcTerminalTabInfo {
  id: string;
  title: string;
  kind: "main" | "pty";
  pid: number | null;
  running: boolean;
  exitCode: number | null;
  cmd: string | null;
  active: boolean;
}

export interface ObcTelemetry {
  /** Protocol schema version */
  v: 1;
  /** Wall timestamp [ms] */
  wall_ms: number;
  /** Simulation time [s] since epoch */
  sim_time_s: number;
  /** Simulation step [s] (0 when paused/frozen) */
  sim_dt: number;
  /** Time warp multiplier */
  warp: number;
  /** Whether the simulation is paused or frozen */
  frozen: boolean;
  /** Relativistic time dilation d(tau)/dt near Kerr black hole / gravity well */
  dtau_dt: number;
  /** Ship proper time [s] */
  proper_time_s: number;
  /** The craft (vessels.ts VesselId: "ranger", "lander", "endurance", "shuttle", "f35", "a320", "h145", "ec130", "drone") */
  vessel_id: string;
  /** Its kind; "free": none flown (the free camera, on foot) */
  vessel_kind: "spacecraft" | "aircraft" | "helicopter" | "drone" | "free";
  /** What the player does: flies it, looks round freely, walks, watches it fly on, is carried in one he does not fly — another player's he
   *  rides or follows, his own abandoned — (the computer then reads, it commands nothing) */
  activity: "flight" | "free" | "foot" | "spectator" | "passenger";
  /** The computer's flight commands taken; false: cut by the pilot (Backspace) until he gives them back, or no craft flown */
  commands: boolean;
  /** Reference celestial body ("earth", "moon", "gargantua", "miller", etc.) */
  body: string;
  /** The player's display units (`settings.units`, `src/ui/unitsys.ts`): metric by default, imperial as the option. Guest apps
   * show heights, speeds and distances in them; the other fields stay SI. */
  units: "metric" | "imperial";
  /** Geodetic WGS84 position (Earth) or planetocentric lat/lon/height */
  position: {
    lat_deg: number;
    lon_deg: number;
    /** Height above WGS84 ellipsoid [m] */
    height_ellipsoid_m: number;
    /** Altitude above mean sea level (geoid) [m] */
    altitude_msl_m: number;
    /** True height above ground relief AGL [m] */
    height_over_ground_m: number;
  };
  /** Vehicle attitude [deg] */
  attitude: {
    heading_deg: number;
    pitch_deg: number;
    roll_deg: number;
  };
  /** Velocity & atmospheric flight figures */
  flight: {
    true_airspeed_mps: number;
    ground_speed_mps: number;
    vertical_speed_mps: number;
    mach: number;
    dynamic_pressure_pa: number;
    alpha_deg: number;
    beta_deg: number;
    g_load: number;
    stalled: boolean;
    on_ground: boolean;
    hull_temp_k: number;
  };
  /** Keplerian orbital elements around current primary (null if unavailable) */
  orbit: {
    body: string;
    apoapsis_m: number;
    periapsis_m: number;
    semi_major_m: number;
    eccentricity: number;
    inclination_deg: number;
    period_s: number;
    speed_mps: number;
    altitude_m: number;
  } | null;
  /** Vehicle systems & controls readback */
  systems: {
    throttle: number;
    fuel_frac: number;
    fuel_kg: number | null;
    gear: number;
    flaps: number;
    sas: boolean;
    autopilot: string;
    hold: string;
    rcs_mode: string;
  };
  /** Active navigation target or runway approach summary */
  nav: {
    target: string | null;
    runway: {
      ident: string;
      name: string;
      dist_m: number;
      loc_deg: number;
      gs_deg: number;
      elev_m: number;
    } | null;
  };
  // ---- the craft's own block (src/obc/craft.ts says which; src/obc/craft-telemetry.ts fills it), null for the others. SI; lists as "a,b".
  /** the Ranger, the Lander, the Endurance: their systems */
  space: {
    battery_frac: number;
    battery_kw: number;
    oxygen_h: number | null;
    scrubber_days: number;
    crew: number;
    engine_health: number;
    thruster_health: number;
    failures: string;
    docked_to: string | null;
    ring_rpm: number | null;
    ring_g: number | null;
  } | null;
  /** the Space Shuttle: "pad", "climb", "abort", "orbit", "entry", "glide", "rollout", "landed" */
  shuttle: {
    phase: string;
    clock_s: number | null;
    count_running: boolean;
    count_held: string | null;
    next_event: string | null;
    next_event_s: number | null;
    stage: string | null;
    engine_power_pct: number;
    tank_frac: number;
    cutoff_s: number | null;
    engines_out: number;
    abort: string | null;
    ascent_apoapsis_m: number | null;
    ascent_periapsis_m: number | null;
    oms_dv_mps: number;
    oms_left_frac: number;
    oms_right_frac: number;
    rcs_fwd_frac: number;
    dap: string;
    bay_doors_open: boolean;
    arm: string | null;
    drag_chute: string;
    speed_brake_frac: number;
    computers_fly: boolean;
    fuel_cells_kw: number;
    reactants_days: number;
    hydraulics: number;
    lights: string;
    plan: string | null;
    plan_stage: string | null;
  } | null;
  /** the F-35 */
  jet: {
    variant: string;
    thrust_n: number;
    afterburner: number;
    fuel_flow_kgps: number;
    bingo_kg: number | null;
    g_limit: number;
    stovl: string | null;
    ap_alt_m: number | null;
    ap_heading_deg: number | null;
    ap_speed_mps: number | null;
    nav_lateral: boolean;
    nav_vertical: boolean;
    radar_mode: string;
    lock: string | null;
    weapon: string | null;
    armed: boolean;
    stores: string;
    damage: number;
  } | null;
  /** the A320: its FCU's windows, its FMA */
  airliner: {
    ap: string;
    autothrust: boolean;
    speed_mps: number | null;
    mach: number | null;
    speed_managed: boolean;
    heading_deg: number | null;
    heading_managed: boolean;
    altitude_m: number | null;
    vertical_mps: number | null;
    fma_thrust: string;
    fma_vertical: string;
    fma_vertical_armed: string;
    fma_lateral: string;
    fma_lateral_armed: string;
    flight_phase: string;
    flap_lever: number;
    speed_brake_frac: number;
    parking_brake: boolean;
  } | null;
  /** the H145, the EC130 (torque 1: 100 %) */
  helicopter: {
    mode: string;
    hold_place: boolean;
    hold_height: boolean;
    hold_heading: boolean;
    rotor_frac: number;
    torque_1: number;
    torque_2: number | null;
    torque_over: number;
    engines_running: number;
    engines: number;
    radio_altitude_m: number | null;
    ahead_mps: number;
    right_mps: number;
    vortex_ring: number;
    mass_kg: number;
    ap_heading_deg: number | null;
    ap_airspeed_mps: number | null;
    ap_altitude_m: number | null;
    ap_climb_mps: number | null;
    ap_height_m: number | null;
    going_to: string | null;
    going_phase: string | null;
    going_m: number | null;
    load: string | null;
    load_from: string | null;
    load_pull_n: number;
    cable_m: number;
    doors: number;
    searchlight: boolean;
    floats: string;
    lamps: string;
    lost: string | null;
    task: string | null;
  } | null;
  /** the flown drone (Betaflight's modes; its pack is its fuel) */
  drone: {
    airframe: string;
    armed: boolean;
    mode: string;
    flying: string;
    arming_disabled: string;
    battery_v: number;
    cell_v: number;
    used_mah: number;
    capacity_mah: number;
    armed_s: number;
    motor_1_rpm: number;
    motor_2_rpm: number;
    motor_3_rpm: number;
    motor_4_rpm: number;
    worst_prop: number;
    strikes: number;
    height_over_home_m: number;
    home_m: number | null;
    home_bearing_deg: number | null;
    altitude_hold: boolean;
    gimbal_deg: number | null;
    photo: boolean;
    race: string | null;
    lesson: string | null;
  } | null;
}

export interface ObcTauInfo {
  dtau_dt: number;
  proper_time_s: number;
  sim_time_s: number;
  warp: number;
  frozen: boolean;
  body: string;
}

/** Validated command from Linux guest (via /obc/cmd or AF_VSOCK:4747) to the simulator. */
export type ObcCommand =
  | { kind: "throttle"; value: number }
  | { kind: "stick"; pitch?: number; roll?: number; yaw?: number; duration_ms?: number }
  | { kind: "autopilot"; mode: string }
  | { kind: "hold"; mode: string }
  | { kind: "sas"; on: boolean }
  | { kind: "gear"; down: boolean }
  | { kind: "flaps"; value: number }
  /** one of the craft's own orders (craft.ts OBC_CRAFT), with its number when it takes one */
  | { kind: "order"; id: string; value?: number }
  | { kind: "say"; text: string }
  | { kind: "ping"; id?: string | number };

export interface ObcCommandResult {
  ok: boolean;
  msg: string;
  id?: string | number;
}

export interface ObcScriptMeta {
  id: string;
  name: string;
  label: string;
  desc: string;
  cmd: string;
  category?: "cli" | "tui" | "fb";
  lang?: "sh" | "python" | "node" | "rust";
  graphical?: boolean;
}

export interface ObcStatus {
  phase: ObcPhase;
  bootMs: number | null;
  memoryMiB: number;
  distro: string;
  arch: string;
  worker: boolean;
  transport: string;
  fbActive: boolean;
  fbWidth: number;
  fbHeight: number;
  fbFps: number;
  hasSnapshot: boolean;
  /** the unkernel release it runs */
  release: string;
  /** where its saved disk is, while it runs; why it is not saved, or not where it should be */
  disk: { backend: "opfs" | "idb" | "memory" | null; notice: string | null };
  wispUrl: string;
  netEnabled: boolean;
  lastError: string | null;
  vsockClients: number;
  commandsHandled: number;
  consoleOpen: boolean;
  viewMode: ObcViewMode;
  activeScript: string | null;
  config: ObcConfig;
}

/** Snapshot of OBC state suitable for Crew console relay (lightweight, JSON-serializable). */
export interface ObcCrewSnapshot {
  phase: ObcPhase;
  distro: string;
  fbActive: boolean;
  dtauDt: number;
  activeScript: string | null;
  lines: string[];
  cursorRow: number;
  cursorCol: number;
  seq: number;
}

/** Live Unkernel VM & host hardware telemetry for the Linux Machine Manager. */
export interface ObcKernelTelemetry {
  running: boolean;
  uptimeMs: number;
  compileMs: number;
  cpus: number;
  memoryMiB: number;
  memory64: boolean;
  cmdline: string;
  transport: string;
  crossOriginIsolated: boolean;
  cpuBlocker: string | null;
  /** why it runs on fewer CPUs than asked for (unkernel's own reason); null: as asked */
  cpuLimit: string | null;
  activeWispUrl: string;
  switches: number;
  idles: number;
  yields: number;
  jit: { enabled: boolean; requested: boolean; compiled: number; live: number; maxLive: number; freed: number; failed: number } | null;
  block: { reads: number; writes: number; flushes: number; discards: number; bytesRead: number; bytesWritten: number } | null;
  net: { rx: number; tx: number; tcpOpened: number; dns: number } | null;
  vsock: { open: number; accepted: number; connected: number; bytesIn: number; bytesOut: number; resets: number } | null;
  display: { attaches: number; detaches: number; width: number; height: number; fps: number } | null;
  sound: { opens: number; starts: number; chunks: number; frames: number; playing: boolean } | null;
  shm: { open: number; reads: number; writes: number; bytesRead: number; bytesWritten: number } | null;
}

/** The saved /data disk & the browser's storage. */
export interface ObcDiskInfo {
  persistData: boolean;
  /** where it is: OPFS, IndexedDB, in memory only; null: none yet */
  backend: "opfs" | "idb" | "memory" | null;
  notice: string | null;
  /** what it takes in the browser [bytes] */
  savedBytes: number | null;
  /** the copy left in IndexedDB by its move to OPFS, until the new one has been started from again [bytes] */
  oldCopyBytes: number | null;
  storageUsageBytes: number | null;
  storageQuotaBytes: number | null;
  lastSyncAt: number | null;
  hasSnapshot: boolean;
}

export interface ObcGuestProcess {
  pid: number;
  user: string;
  mem: string;
  cmd: string;
}

export interface ObcGuestMount {
  fs: string;
  size: string;
  used: string;
  avail: string;
  pct: string;
  mount: string;
}

/** Live OS telemetry gathered inside the Linux guest via a single fast probe. */
export interface ObcGuestProbe {
  uname: string;
  distro: string;
  uptime: string;
  loadAvg: string;
  memTotalMiB: number;
  memUsedMiB: number;
  memAvailMiB: number;
  tools: Record<string, string>;
  processes: ObcGuestProcess[];
  mounts: ObcGuestMount[];
}

/** Persisted draggable & resizable geometry of the HUD OBC console window. */
export interface ObcWindowBounds {
  left: number;
  top: number;
  width: number;
  height: number;
  maximized: boolean;
}
