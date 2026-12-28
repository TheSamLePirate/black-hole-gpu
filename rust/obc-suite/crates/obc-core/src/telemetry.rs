//! Strongly-typed OBC avionics telemetry matching `src/obc/types.ts` (`ObcTelemetry` v1).
//! The field names are checked against the TypeScript, Python and Node schemas by
//! `tests/obc-telemetry-contract.test.ts`: a field added on one side only fails that test.

use crate::units::UnitSys;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::Path;

pub const TELEMETRY_PATH: &str = "/obc/telemetry.json";
pub const TAU_PATH: &str = "/obc/tau";

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Position {
    pub lat_deg: f64,
    pub lon_deg: f64,
    pub height_ellipsoid_m: f64,
    pub altitude_msl_m: f64,
    pub height_over_ground_m: f64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Attitude {
    pub heading_deg: f64,
    pub pitch_deg: f64,
    pub roll_deg: f64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Flight {
    pub true_airspeed_mps: f64,
    pub ground_speed_mps: f64,
    pub vertical_speed_mps: f64,
    pub mach: f64,
    pub dynamic_pressure_pa: f64,
    pub alpha_deg: f64,
    pub beta_deg: f64,
    pub g_load: f64,
    pub stalled: bool,
    pub on_ground: bool,
    pub hull_temp_k: f64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Orbit {
    pub body: String,
    pub apoapsis_m: f64,
    pub periapsis_m: f64,
    pub semi_major_m: f64,
    pub eccentricity: f64,
    pub inclination_deg: f64,
    pub period_s: f64,
    pub speed_mps: f64,
    pub altitude_m: f64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Systems {
    pub throttle: f64,
    pub fuel_frac: f64,
    pub fuel_kg: Option<f64>,
    pub gear: f64,
    pub flaps: f64,
    pub sas: bool,
    pub autopilot: String,
    pub hold: String,
    pub rcs_mode: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct RunwayNav {
    pub ident: String,
    pub name: String,
    pub dist_m: f64,
    pub loc_deg: f64,
    pub gs_deg: f64,
    pub elev_m: f64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Nav {
    pub target: Option<String>,
    pub runway: Option<RunwayNav>,
}

/// The Ranger's, the Lander's, the Endurance's systems.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Space {
    pub battery_frac: f64,
    pub battery_kw: f64,
    pub oxygen_h: Option<f64>,
    pub scrubber_days: f64,
    pub crew: f64,
    pub engine_health: f64,
    pub thruster_health: f64,
    pub failures: String,
    pub docked_to: Option<String>,
    pub ring_rpm: Option<f64>,
    pub ring_g: Option<f64>,
}

/// The Space Shuttle.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Shuttle {
    pub phase: String,
    pub clock_s: Option<f64>,
    pub count_running: bool,
    pub count_held: Option<String>,
    pub next_event: Option<String>,
    pub next_event_s: Option<f64>,
    pub stage: Option<String>,
    pub engine_power_pct: f64,
    pub tank_frac: f64,
    pub cutoff_s: Option<f64>,
    pub engines_out: f64,
    pub abort: Option<String>,
    pub ascent_apoapsis_m: Option<f64>,
    pub ascent_periapsis_m: Option<f64>,
    pub oms_dv_mps: f64,
    pub oms_left_frac: f64,
    pub oms_right_frac: f64,
    pub rcs_fwd_frac: f64,
    pub dap: String,
    pub bay_doors_open: bool,
    pub arm: Option<String>,
    pub drag_chute: String,
    pub speed_brake_frac: f64,
    pub computers_fly: bool,
    pub fuel_cells_kw: f64,
    pub reactants_days: f64,
    pub hydraulics: f64,
    pub lights: String,
    pub plan: Option<String>,
    pub plan_stage: Option<String>,
}

/// The F-35.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Jet {
    pub variant: String,
    pub thrust_n: f64,
    pub afterburner: f64,
    pub fuel_flow_kgps: f64,
    pub bingo_kg: Option<f64>,
    pub g_limit: f64,
    pub stovl: Option<String>,
    pub ap_alt_m: Option<f64>,
    pub ap_heading_deg: Option<f64>,
    pub ap_speed_mps: Option<f64>,
    pub nav_lateral: bool,
    pub nav_vertical: bool,
    pub radar_mode: String,
    pub lock: Option<String>,
    pub weapon: Option<String>,
    pub armed: bool,
    pub stores: String,
    pub damage: f64,
}

/// The A320: its FCU's windows, its FMA.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Airliner {
    pub ap: String,
    pub autothrust: bool,
    pub speed_mps: Option<f64>,
    pub mach: Option<f64>,
    pub speed_managed: bool,
    pub heading_deg: Option<f64>,
    pub heading_managed: bool,
    pub altitude_m: Option<f64>,
    pub vertical_mps: Option<f64>,
    pub fma_thrust: String,
    pub fma_vertical: String,
    pub fma_vertical_armed: String,
    pub fma_lateral: String,
    pub fma_lateral_armed: String,
    pub flight_phase: String,
    pub flap_lever: f64,
    pub speed_brake_frac: f64,
    pub parking_brake: bool,
}

/// The H145, the EC130 (torque 1.0: 100 %).
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Helicopter {
    pub mode: String,
    pub hold_place: bool,
    pub hold_height: bool,
    pub hold_heading: bool,
    pub rotor_frac: f64,
    pub torque_1: f64,
    pub torque_2: Option<f64>,
    pub torque_over: f64,
    pub engines_running: f64,
    pub engines: f64,
    pub radio_altitude_m: Option<f64>,
    pub ahead_mps: f64,
    pub right_mps: f64,
    pub vortex_ring: f64,
    pub mass_kg: f64,
    pub ap_heading_deg: Option<f64>,
    pub ap_airspeed_mps: Option<f64>,
    pub ap_altitude_m: Option<f64>,
    pub ap_climb_mps: Option<f64>,
    pub ap_height_m: Option<f64>,
    pub going_to: Option<String>,
    pub going_phase: Option<String>,
    pub going_m: Option<f64>,
    pub load: Option<String>,
    pub load_from: Option<String>,
    pub load_pull_n: f64,
    pub cable_m: f64,
    pub doors: f64,
    pub searchlight: bool,
    pub floats: String,
    pub lamps: String,
    pub lost: Option<String>,
    pub task: Option<String>,
}

/// The flown drone (its pack is its fuel).
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Drone {
    pub airframe: String,
    pub armed: bool,
    pub mode: String,
    pub flying: String,
    pub arming_disabled: String,
    pub battery_v: f64,
    pub cell_v: f64,
    pub used_mah: f64,
    pub capacity_mah: f64,
    pub armed_s: f64,
    pub motor_1_rpm: f64,
    pub motor_2_rpm: f64,
    pub motor_3_rpm: f64,
    pub motor_4_rpm: f64,
    pub worst_prop: f64,
    pub strikes: f64,
    pub height_over_home_m: f64,
    pub home_m: Option<f64>,
    pub home_bearing_deg: Option<f64>,
    pub altitude_hold: bool,
    pub gimbal_deg: Option<f64>,
    pub photo: bool,
    pub race: Option<String>,
    pub lesson: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct Telemetry {
    pub v: u32,
    pub wall_ms: f64,
    pub sim_time_s: f64,
    pub sim_dt: f64,
    pub warp: f64,
    pub frozen: bool,
    pub dtau_dt: f64,
    pub proper_time_s: f64,
    pub vessel_id: String,
    /// "spacecraft", "aircraft", "helicopter", "drone", or "free": none flown.
    pub vessel_kind: String,
    /// "flight", "free" (looking round), "foot", "spectator", "passenger" (a craft he does not fly).
    pub activity: String,
    /// False: the computer's flight commands are refused (cut by the pilot, or no craft flown).
    pub commands: bool,
    pub body: String,
    /// The player's display units (`"metric"` default | `"imperial"`), `settings.units` in the simulator.
    pub units: String,
    pub position: Position,
    pub attitude: Attitude,
    pub flight: Flight,
    pub orbit: Option<Orbit>,
    pub systems: Systems,
    pub nav: Nav,
    // the craft's own block, `None` for the other craft (src/obc/craft.ts)
    pub space: Option<Space>,
    pub shuttle: Option<Shuttle>,
    pub jet: Option<Jet>,
    pub airliner: Option<Airliner>,
    pub helicopter: Option<Helicopter>,
    pub drone: Option<Drone>,
}

impl Default for Telemetry {
    fn default() -> Self {
        Self {
            v: 1,
            wall_ms: 0.0,
            sim_time_s: 0.0,
            sim_dt: 0.0,
            warp: 1.0,
            frozen: false,
            dtau_dt: 1.0,
            proper_time_s: 0.0,
            vessel_id: "unknown".into(),
            vessel_kind: "free".into(),
            activity: "free".into(),
            commands: false,
            body: "earth".into(),
            units: "metric".into(),
            position: Position::default(),
            attitude: Attitude::default(),
            flight: Flight::default(),
            orbit: None,
            systems: Systems::default(),
            nav: Nav::default(),
            space: None,
            shuttle: None,
            jet: None,
            airliner: None,
            helicopter: None,
            drone: None,
        }
    }
}

/// The host's file is one page, written over in place four times a second and more (src/obc/bridge.ts).
#[cfg(target_os = "linux")]
#[repr(align(4096))]
struct LivePage([u8; 4096]);

/// The file as the host has it now. A plain read is given the page the kernel kept, for a second (the mount's metatimeout=1000):
/// `O_DIRECT` asks the host. `None` where it cannot (another file system, a file of another size): read plainly then.
#[cfg(target_os = "linux")]
fn read_live(path: &Path) -> Option<String> {
    use std::io::Read;
    use std::os::unix::fs::OpenOptionsExt;
    let mut page = LivePage([0; 4096]);
    let n = fs::OpenOptions::new().read(true).custom_flags(libc::O_DIRECT).open(path).ok()?.read(&mut page.0).ok()?;
    (n == page.0.len()).then(|| String::from_utf8(page.0.to_vec()).ok())?
}
#[cfg(not(target_os = "linux"))]
const fn read_live(_path: &Path) -> Option<String> {
    None
}

impl Telemetry {
    /// Read and parse `/obc/telemetry.json`, falling back to `prev` on transient 9p read races.
    #[must_use]
    pub fn read_or_keep(path: impl AsRef<Path>, prev: &Self) -> Self {
        let Some(raw) = read_live(path.as_ref()).or_else(|| fs::read_to_string(path).ok()) else {
            return prev.clone();
        };
        let trimmed = raw.trim_end_matches(['\0', ' ', '\n', '\r', '\t']);
        serde_json::from_str::<Self>(trimmed).unwrap_or_else(|_| prev.clone())
    }

    /// The speed along the orbit [m/s], once above the air; `None` below, where the airspeed is the one to show.
    #[must_use]
    pub fn orbital_speed(&self) -> Option<f64> {
        self.orbit.as_ref().filter(|_| self.position.altitude_msl_m > 120_000.0).map(|o| o.speed_mps)
    }

    /// True if the craft flies in the air only (F-35, A320, helicopters, the drone).
    #[must_use]
    pub fn is_aircraft(&self) -> bool {
        matches!(self.vessel_kind.as_str(), "aircraft" | "helicopter" | "drone")
            || self.vessel_id.starts_with("f35")
            || self.vessel_id.starts_with("a320")
    }

    /// Wrapped compass heading in `[0, 360)`.
    #[must_use]
    pub fn heading_wrapped(&self) -> f64 {
        self.attitude.heading_deg.rem_euclid(360.0)
    }

    /// The display units: the player's choice (metric unless imperial), `OBC_UNITS` overriding it.
    #[must_use]
    pub fn unit_sys(&self) -> UnitSys {
        UnitSys::resolve(&self.units)
    }

    /// True airspeed in knots (imperial displays; prefer `unit_sys().spd(..)`).
    #[must_use]
    pub fn tas_knots(&self) -> f64 {
        self.flight.true_airspeed_mps * 1.943_844_492_44
    }

    /// Altitude MSL in feet.
    #[must_use]
    pub fn alt_msl_feet(&self) -> f64 {
        self.position.altitude_msl_m * 3.280_839_895
    }

    /// Vertical speed in feet per minute.
    #[must_use]
    pub fn vs_fpm(&self) -> f64 {
        self.flight.vertical_speed_mps * 196.850_393_7
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_padded_telemetry_json() {
        let raw = format!(
            "{}{}",
            r#"{"v":1,"vessel_id":"f35b","vessel_kind":"aircraft","body":"earth","attitude":{"heading_deg":241.3,"pitch_deg":-5.6,"roll_deg":-29.9},"flight":{"true_airspeed_mps":205.78,"mach":0.62,"g_load":1.15},"position":{"altitude_msl_m":1828.8,"height_over_ground_m":1750.0},"systems":{"throttle":0.65,"fuel_frac":0.92,"gear":0,"autopilot":"ap"}}"#,
            " ".repeat(256)
        );
        let dir = std::env::temp_dir().join("obc_core_tel_test.json");
        fs::write(&dir, raw).unwrap();
        let t = Telemetry::read_or_keep(&dir, &Telemetry::default());
        let _ = fs::remove_file(&dir);
        assert!(t.is_aircraft());
        assert!((t.heading_wrapped() - 241.3).abs() < 1e-6);
        assert!((t.attitude.roll_deg - (-29.9)).abs() < 1e-6);
        assert!((t.tas_knots() - 400.0).abs() < 0.2);
        assert!((t.alt_msl_feet() - 6000.0).abs() < 1.0);
        // No "units" in the frame (an older host): metric.
        assert_eq!(t.units, "metric");
    }

    #[test]
    fn units_follow_the_telemetry() {
        let mut t: Telemetry = serde_json::from_str(r#"{"v":1,"units":"imperial"}"#).unwrap();
        if std::env::var("OBC_UNITS").is_err() {
            assert_eq!(t.unit_sys(), UnitSys::Imperial);
            t.units = "metric".into();
            assert_eq!(t.unit_sys(), UnitSys::Metric);
        }
    }
}
