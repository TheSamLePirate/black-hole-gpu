//! The flown craft's own console (`obc-craft-tui`), any craft: its figures (the telemetry's block that is its own) and its orders
//! (`/obc/craft.json`). It follows the player from one craft to the next.

use crate::{TuiApp, TuiRunOpts, run_tui};
use anyhow::Result;
use crossterm::event::{KeyCode, KeyEvent};
use obc_core::{AvionicsBus, CraftSheet, Drone, Helicopter, Order, OrderValue, Shuttle, Telemetry, UnitSys};
use ratatui::Frame;
use ratatui::layout::{Constraint, Direction, Layout};
use ratatui::style::{Color, Modifier, Style};
use ratatui::text::{Line, Span};
use ratatui::widgets::{Block, BorderType, Borders, List, ListItem, ListState, Paragraph, Row, Table};

const C_OK: Color = Color::Rgb(75, 227, 138);
const C_CYN: Color = Color::Rgb(92, 228, 255);
const C_AMB: Color = Color::Rgb(255, 196, 56);
const C_RED: Color = Color::Rgb(255, 96, 88);
const C_DIM: Color = Color::Rgb(130, 158, 176);

/// How a figure is to be read.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Mark {
    Plain,
    Good,
    Caution,
    Warning,
}

pub type Figure = (&'static str, String, Mark);

fn warn(bad: bool, m: Mark) -> Mark {
    if bad { m } else { Mark::Plain }
}
fn or_none(s: Option<&String>) -> String {
    s.filter(|x| !x.is_empty()).map_or_else(|| "none".into(), Clone::clone)
}
fn clock(s: f64) -> String {
    let a = s.abs().round() as u64;
    let sign = if s < 0.0 { "T-" } else { "T+" };
    format!("{sign}{:02}:{:02}:{:02}", a / 3600, a / 60 % 60, a % 60)
}

/// The number an order takes, after its words.
fn range(o: &Order) -> String {
    o.value.as_ref().map_or_else(String::new, |v| format!("  {}…{} {}", v.min, v.max, v.unit).trim_end().to_owned())
}
fn label(o: &Order) -> String {
    format!("{}{}", o.says, range(o))
}

/// What every craft has.
fn common(t: &Telemetry, u: UnitSys) -> Vec<Figure> {
    let high = t.position.altitude_msl_m > 100_000.0;
    let alt = if high {
        format!("{:.1} km", t.position.altitude_msl_m * 1e-3)
    } else {
        format!("{} (ground {})", u.f_alt(t.position.altitude_msl_m), u.f_alt(t.position.height_over_ground_m))
    };
    vec![
        ("POSITION", format!("{:.4}° {:.4}°", t.position.lat_deg, t.position.lon_deg), Mark::Plain),
        ("ALTITUDE", alt, Mark::Plain),
        ("ATTITUDE", format!("HDG {:03.0}° PITCH {:+.1}° ROLL {:+.1}°", t.heading_wrapped(), t.attitude.pitch_deg, t.attitude.roll_deg), Mark::Plain),
        (
            "SPEED",
            t.orbital_speed().map_or_else(
                || format!("{}  V/S {}  M{:.2}", u.f_spd(t.flight.true_airspeed_mps), u.f_vs(t.flight.vertical_speed_mps), t.flight.mach),
                |v| format!("{:.3} km/s in orbit  V/S {}", v * 1e-3, u.f_vs(t.flight.vertical_speed_mps)),
            ),
            Mark::Plain,
        ),
        ("LOAD", format!("{:+.2} G  {}", t.flight.g_load, if t.flight.on_ground { "ON THE GROUND" } else { "" }), Mark::Plain),
    ]
}

fn shuttle(s: &Shuttle, u: UnitSys) -> Vec<Figure> {
    let mut out = vec![("PHASE", s.phase.to_uppercase(), if s.phase == "abort" { Mark::Warning } else { Mark::Good })];
    if let Some(c) = s.clock_s {
        let held = s.count_held.as_ref().map_or_else(String::new, |h| format!("  HELD ({h})"));
        out.push(("CLOCK", format!("{}{held}", clock(c)), warn(!held.is_empty(), Mark::Caution)));
    }
    if let (Some(e), Some(at)) = (&s.next_event, s.next_event_s) {
        out.push(("NEXT", format!("{e} in {at:.0} s"), Mark::Plain));
    }
    if let Some(stage) = &s.stage {
        out.push(("STAGE", format!("{stage}  engines {:.0} %  tank {:.0} %", s.engine_power_pct, s.tank_frac * 100.0), Mark::Plain));
        out.push(("ENGINES OUT", s.engines_out.to_string(), warn(s.engines_out > 0.0, Mark::Warning)));
        if let Some(c) = s.cutoff_s {
            out.push(("CUTOFF IN", format!("{c:.0} s"), Mark::Plain));
        }
    }
    if let (Some(a), Some(p)) = (s.ascent_apoapsis_m, s.ascent_periapsis_m) {
        out.push(("PATH", format!("apo {:.0} km  peri {:.0} km", a * 1e-3, p * 1e-3), Mark::Plain));
    }
    out.push((
        "OMS",
        format!("{:.0} m/s  L {:.0} %  R {:.0} %", s.oms_dv_mps, s.oms_left_frac * 100.0, s.oms_right_frac * 100.0),
        warn(s.oms_dv_mps < 100.0, Mark::Caution),
    ));
    out.push(("RCS FORWARD", format!("{:.0} %", s.rcs_fwd_frac * 100.0), warn(s.rcs_fwd_frac < 0.1, Mark::Caution)));
    out.push(("DAP", s.dap.to_uppercase(), Mark::Plain));
    out.push(("BAY DOORS", if s.bay_doors_open { "OPEN".into() } else { "CLOSED".into() }, Mark::Plain));
    out.push(("ARM", or_none(s.arm.as_ref()), Mark::Plain));
    out.push((
        "POWER",
        format!("{:.1} kW  {:.1} days of reactants", s.fuel_cells_kw, s.reactants_days),
        warn(s.reactants_days < 2.0, Mark::Caution),
    ));
    out.push(("HYDRAULICS", format!("{:.0} of 3", s.hydraulics), Mark::Plain));
    out.push(("DRAG CHUTE", s.drag_chute.clone(), Mark::Plain));
    out.push(("COMPUTERS", if s.computers_fly { "flying".into() } else { "NOT FLYING".into() }, warn(!s.computers_fly, Mark::Warning)));
    out.push(("LIGHTS", or_none(Some(&s.lights)), warn(!s.lights.is_empty(), Mark::Caution)));
    if let Some(p) = &s.plan {
        out.push(("BY ITSELF", format!("{p}: {}", or_none(s.plan_stage.as_ref())), Mark::Good));
    }
    let _ = u;
    out
}

fn helicopter(h: &Helicopter, u: UnitSys, fuel: &str) -> Vec<Figure> {
    let torque = |x: f64| format!("{:.0} %", x * 100.0);
    let mut held = Vec::new();
    for (on, name) in [(h.hold_place, "place"), (h.hold_height, "height"), (h.hold_heading, "heading")] {
        if on {
            held.push(name);
        }
    }
    let mut out = vec![
        ("MODE", format!("{}  holds {}", h.mode.to_uppercase(), if held.is_empty() { "nothing".into() } else { held.join(", ") }), Mark::Good),
        ("ROTOR", format!("{:.0} %", h.rotor_frac * 100.0), warn(h.rotor_frac < 0.95, Mark::Caution)),
        (
            "TORQUE",
            h.torque_2.map_or_else(|| torque(h.torque_1), |b| format!("{}  {}", torque(h.torque_1), torque(b))),
            warn(h.torque_1 > 1.0 || h.torque_2.unwrap_or(0.0) > 1.0, Mark::Warning),
        ),
        ("ENGINES", format!("{:.0} of {:.0} running", h.engines_running, h.engines), warn(h.engines_running < h.engines, Mark::Caution)),
        ("RADIO ALT", h.radio_altitude_m.map_or_else(|| "---".into(), |a| u.f_alt(a)), Mark::Plain),
        ("DRIFT", format!("ahead {:+.1} m/s  right {:+.1} m/s", h.ahead_mps, h.right_mps), Mark::Plain),
        ("MASS / FUEL", format!("{:.0} kg  {fuel}", h.mass_kg), Mark::Plain),
    ];
    if h.vortex_ring > 0.05 {
        out.push(("VORTEX RING", format!("{:.0} %", h.vortex_ring * 100.0), Mark::Warning));
    }
    let mut ap = Vec::new();
    if let Some(x) = h.ap_heading_deg {
        ap.push(format!("HDG {x:03.0}°"));
    }
    if let Some(x) = h.ap_airspeed_mps {
        ap.push(format!("IAS {}", u.f_spd(x)));
    }
    if let Some(x) = h.ap_altitude_m {
        ap.push(format!("ALT {}", u.f_alt(x)));
    }
    if let Some(x) = h.ap_height_m {
        ap.push(format!("HEIGHT {}", u.f_alt(x)));
    }
    out.push(("UPPER MODES", if ap.is_empty() { "none".into() } else { ap.join("  ") }, Mark::Plain));
    if let Some(to) = &h.going_to {
        let far = h.going_m.map_or_else(String::new, |m| u.f_dist(m, 1));
        out.push(("GOING TO", format!("{to}  {far}  {}", or_none(h.going_phase.as_ref())), Mark::Good));
    }
    if let Some(l) = &h.load {
        out.push(("LOAD", format!("{l} on the {}  cable {:.0} m  pull {:.1} kN", or_none(h.load_from.as_ref()), h.cable_m, h.load_pull_n * 1e-3), Mark::Plain));
    }
    out.push(("LAMPS", or_none(Some(&h.lamps)), warn(!h.lamps.is_empty(), Mark::Caution)));
    if let Some(x) = &h.lost {
        out.push(("LOST", x.clone(), Mark::Warning));
    }
    out
}

fn drone(d: &Drone, u: UnitSys) -> Vec<Figure> {
    let left = if d.capacity_mah > 0.0 { (1.0 - d.used_mah / d.capacity_mah).clamp(0.0, 1.0) } else { 0.0 };
    let mut out = vec![
        ("STATE", if d.armed { "ARMED".into() } else { "DISARMED".into() }, if d.armed { Mark::Caution } else { Mark::Good }),
        ("MODE", format!("{} ({})", d.mode, d.flying), Mark::Plain),
        (
            "PACK",
            format!("{:.1} V  {:.2} V a cell  {:.0} % left", d.battery_v, d.cell_v, left * 100.0),
            if d.cell_v < 3.3 { Mark::Warning } else { warn(d.cell_v < 3.5, Mark::Caution) },
        ),
        ("MOTORS", format!("{:.0} {:.0} {:.0} {:.0} rpm", d.motor_1_rpm, d.motor_2_rpm, d.motor_3_rpm, d.motor_4_rpm), Mark::Plain),
        ("PROPELLERS", format!("worst {:.0} %  {:.0} strikes", d.worst_prop * 100.0, d.strikes), warn(d.worst_prop < 0.95, Mark::Caution)),
        ("OVER HOME", u.f_alt(d.height_over_home_m), Mark::Plain),
        (
            "HOME",
            d.home_m.map_or_else(|| "---".into(), |m| format!("{}  {}", u.f_dist(m, 2), d.home_bearing_deg.map_or_else(String::new, |b| format!("{b:+.0}° off the nose")))),
            Mark::Plain,
        ),
        ("ARMED FOR", format!("{:.0} s", d.armed_s), Mark::Plain),
        ("HEIGHT HOLD", if d.altitude_hold { "ON".into() } else { "off".into() }, Mark::Plain),
    ];
    if !d.arming_disabled.is_empty() {
        out.push(("CANNOT ARM", d.arming_disabled.clone(), Mark::Caution));
    }
    if let Some(g) = d.gimbal_deg {
        out.push(("GIMBAL", format!("{g:+.0}°"), Mark::Plain));
    }
    if let Some(r) = &d.race {
        out.push(("RACE", r.clone(), Mark::Good));
    }
    out
}

/// The flown craft's figures, its own block first.
#[must_use]
pub fn figures(t: &Telemetry) -> Vec<Figure> {
    let u = t.unit_sys();
    let mut out = Vec::new();
    if let Some(s) = &t.shuttle {
        out = shuttle(s, u);
    } else if let Some(h) = &t.helicopter {
        let fuel = t.systems.fuel_kg.map_or_else(String::new, |k| format!("{k:.0} kg ({:.0} %)", t.systems.fuel_frac * 100.0));
        out = helicopter(h, u, &fuel);
    } else if let Some(d) = &t.drone {
        out = drone(d, u);
    } else if let Some(s) = &t.space {
        out = vec![
            ("BATTERY", format!("{:.0} %  {:+.1} kW", s.battery_frac * 100.0, s.battery_kw), warn(s.battery_frac < 0.2, Mark::Caution)),
            ("OXYGEN", s.oxygen_h.map_or_else(|| "endless".into(), |h| format!("{h:.0} h")), Mark::Plain),
            ("SCRUBBER", format!("{:.1} days  crew {:.0}", s.scrubber_days, s.crew), Mark::Plain),
            ("ENGINE / RCS", format!("{:.0} % / {:.0} %", s.engine_health * 100.0, s.thruster_health * 100.0), warn(s.engine_health < 0.99, Mark::Caution)),
            ("FAILURES", or_none(Some(&s.failures)), warn(!s.failures.is_empty(), Mark::Warning)),
            ("DOCKED TO", or_none(s.docked_to.as_ref()), Mark::Plain),
        ];
        if let (Some(r), Some(g)) = (s.ring_rpm, s.ring_g) {
            out.push(("RING", format!("{r:.2} rpm  {g:.2} g"), Mark::Plain));
        }
    } else if let Some(j) = &t.jet {
        out = vec![
            ("VARIANT", format!("F-35{}", j.variant), Mark::Plain),
            ("THRUST", format!("{:.0} kN  fuel {:.2} kg/s", j.thrust_n * 1e-3, j.fuel_flow_kgps), Mark::Plain),
            ("RADAR", format!("{}  lock {}", j.radar_mode, or_none(j.lock.as_ref())), Mark::Plain),
            ("STORES", or_none(Some(&j.stores)), Mark::Plain),
        ];
    } else if let Some(a) = &t.airliner {
        out = vec![
            ("AUTOPILOT", format!("{}  A/THR {}", or_none(Some(&a.ap)), if a.autothrust { "on" } else { "off" }), Mark::Plain),
            ("FMA", format!("{} | {} | {}", a.fma_thrust, a.fma_vertical, a.fma_lateral), Mark::Good),
            ("PHASE", a.flight_phase.clone(), Mark::Plain),
        ];
    }
    out.extend(common(t, u));
    out
}

pub struct CraftTuiApp {
    bus: AvionicsBus,
    sheet: CraftSheet,
    list: ListState,
    /// A number being typed for the order chosen.
    typing: Option<String>,
    said: (String, Mark),
    tick_count: u32,
    online: bool,
}

impl CraftTuiApp {
    #[must_use]
    pub fn new() -> Self {
        let mut a = Self::offline();
        a.online = true;
        a.sheet = CraftSheet::read_or_keep(&CraftSheet::default());
        a
    }

    #[must_use]
    pub fn offline() -> Self {
        let mut list = ListState::default();
        list.select(Some(0));
        Self {
            bus: AvionicsBus::new(),
            sheet: CraftSheet {
                vessel: "h145".into(),
                name: "H145".into(),
                orders: vec![
                    Order { id: "land".into(), says: "Land here".into(), value: None },
                    Order {
                        id: "hdg".into(),
                        says: "Hold a heading".into(),
                        value: Some(OrderValue { min: 0.0, max: 360.0, unit: "deg".into() }),
                    },
                ],
            },
            list,
            typing: None,
            said: ("Choose an order, Enter gives it".into(), Mark::Plain),
            tick_count: 0,
            online: false,
        }
    }

    fn chosen(&self) -> Option<&Order> {
        self.sheet.orders.get(self.list.selected().unwrap_or(0))
    }

    fn step(&mut self, by: isize) {
        let n = self.sheet.orders.len() as isize;
        if n > 0 {
            let i = self.list.selected().unwrap_or(0) as isize;
            self.list.select(Some((i + by).rem_euclid(n) as usize));
            self.typing = None;
        }
    }

    fn give(&mut self, value: Option<f64>) {
        let Some(id) = self.chosen().map(|o| o.id.clone()) else {
            return;
        };
        self.typing = None;
        if !self.online {
            return;
        }
        self.said = match self.bus.order(&id, value) {
            Ok(m) => (format!("{id}: {m}"), Mark::Good),
            Err(e) => (format!("{id} REFUSED: {e}"), Mark::Warning),
        };
    }

    fn enter(&mut self) {
        let takes = self.chosen().is_some_and(|o| o.value.is_some());
        match (&self.typing, takes) {
            (None, true) => self.typing = Some(String::new()),
            (None, false) => self.give(None),
            // (an empty number: the order's usual one, when it has one — else the game says it needs it)
            (Some(s), _) => {
                let v = s.parse::<f64>().ok();
                self.give(v);
            }
        }
    }
}

impl Default for CraftTuiApp {
    fn default() -> Self {
        Self::new()
    }
}

impl TuiApp for CraftTuiApp {
    fn tick(&mut self) {
        if !self.online {
            return;
        }
        let _ = self.bus.telemetry();
        self.tick_count = self.tick_count.wrapping_add(1);
        if self.tick_count % 4 == 0 {
            let s = CraftSheet::read_or_keep(&self.sheet);
            if s.vessel != self.sheet.vessel {
                self.list.select(Some(0));
                self.typing = None;
            }
            self.sheet = s;
        }
    }

    fn on_key(&mut self, key: KeyEvent) -> bool {
        if let Some(s) = &mut self.typing {
            match key.code {
                KeyCode::Esc => self.typing = None,
                KeyCode::Enter => self.enter(),
                KeyCode::Backspace => {
                    s.pop();
                }
                KeyCode::Char(c) if (c.is_ascii_digit() || c == '.' || c == '-') && s.len() < 9 => s.push(c),
                KeyCode::Up => self.step(-1),
                KeyCode::Down => self.step(1),
                _ => {}
            }
            return false;
        }
        match key.code {
            KeyCode::Char('q' | 'Q') | KeyCode::Esc => return true,
            KeyCode::Up => self.step(-1),
            KeyCode::Down => self.step(1),
            KeyCode::PageUp | KeyCode::Left => self.step(-8),
            KeyCode::PageDown | KeyCode::Right => self.step(8),
            KeyCode::Enter => self.enter(),
            _ => {}
        }
        false
    }

    fn draw(&mut self, frame: &mut Frame) {
        let t = self.bus.cached().clone();
        let style = |m: Mark| match m {
            Mark::Plain => Style::default(),
            Mark::Good => Style::default().fg(C_OK),
            Mark::Caution => Style::default().fg(C_AMB),
            Mark::Warning => Style::default().fg(C_RED).add_modifier(Modifier::BOLD),
        };
        let rows = Layout::default()
            .direction(Direction::Vertical)
            .constraints([Constraint::Min(8), Constraint::Length(3), Constraint::Length(1)])
            .split(frame.area());
        let known = figures(&t);
        // (a cockpit's narrow display: the orders under the figures, both in full width)
        let narrow = frame.area().width < 76;
        let cols = if narrow {
            let want = u16::try_from(known.len()).unwrap_or(u16::MAX).saturating_add(2);
            Layout::default()
                .direction(Direction::Vertical)
                .constraints([Constraint::Length(want.min(rows[0].height * 3 / 5)), Constraint::Min(5)])
                .split(rows[0])
        } else {
            // (the orders whole, the figures the rest: 50 columns at least)
            let longest = self.sheet.orders.iter().map(|o| label(o).chars().count()).max().unwrap_or(0);
            let orders = u16::try_from(longest).unwrap_or(u16::MAX).saturating_add(4).clamp(30, frame.area().width.saturating_sub(50).max(30));
            Layout::default()
                .direction(Direction::Horizontal)
                .constraints([Constraint::Min(46), Constraint::Length(orders)])
                .split(rows[0])
        };

        let table = Table::new(
            known
                .into_iter()
                .map(|(k, v, m)| Row::new([Span::styled(k, Style::default().fg(C_DIM)), Span::styled(v, style(m))])),
            [Constraint::Length(12), Constraint::Min(20)],
        )
        .block(
            Block::default()
                .title(format!(" OBC-CRAFT-TUI · {} · {} ", self.sheet.name.to_uppercase(), t.activity.to_uppercase()))
                .borders(Borders::ALL)
                .border_type(BorderType::Rounded)
                .border_style(Style::default().fg(C_CYN)),
        );
        frame.render_widget(table, cols[0]);

        let items: Vec<ListItem> = self
            .sheet
            .orders
            .iter()
            .map(|o| {
                ListItem::new(Line::from(vec![Span::raw(o.says.clone()), Span::styled(range(o), Style::default().fg(C_DIM))]))
            })
            .collect();
        let list = List::new(items)
            .block(
                Block::default()
                    .title(if t.commands { " ORDERS " } else { " ORDERS · READ ONLY " })
                    .borders(Borders::ALL)
                    .border_type(BorderType::Rounded)
                    .border_style(Style::default().fg(if t.commands { C_OK } else { C_AMB })),
            )
            .highlight_symbol("▶ ")
            .highlight_style(Style::default().bg(Color::Rgb(16, 54, 72)).fg(C_AMB).add_modifier(Modifier::BOLD));
        frame.render_stateful_widget(list, cols[1], &mut self.list);

        let line = match (&self.typing, self.chosen()) {
            (Some(s), Some(o)) => {
                let v = o.value.clone().unwrap_or_default();
                Line::from(vec![
                    Span::styled(format!(" {} [{}…{} {}]: ", o.says, v.min, v.max, v.unit), Style::default().fg(C_CYN)),
                    Span::styled(format!("{s}_"), Style::default().fg(C_AMB).add_modifier(Modifier::BOLD)),
                ])
            }
            _ => Line::from(Span::styled(format!(" {}", self.said.0), style(self.said.1))),
        };
        frame.render_widget(
            Paragraph::new(line).block(Block::default().borders(Borders::ALL).border_type(BorderType::Rounded)),
            rows[1],
        );
        let key = Style::default().fg(C_AMB).add_modifier(Modifier::BOLD);
        frame.render_widget(
            Paragraph::new(Line::from(vec![
                Span::styled(" [↑↓] ", key),
                Span::raw("Order "),
                Span::styled("[Enter] ", key),
                Span::raw("Give it "),
                Span::styled(if narrow { "[0-9] " } else { "[0-9 . -] " }, key),
                Span::raw(if narrow { "Number " } else { "Its number " }),
                Span::styled("[q] ", key),
                Span::raw("Quit"),
            ])),
            rows[2],
        );
    }
}

pub fn run(args: &[String]) -> Result<()> {
    let opts = TuiRunOpts::from_args(args);
    let mut app = CraftTuiApp::new();
    run_tui(&mut app, opts, 200)
}

/// `obc-craft`: the same from the shell. Exit code 1: refused, with why.
pub fn cli(args: &[String]) -> Result<()> {
    let mut bus = AvionicsBus::new();
    let sheet = CraftSheet::read_or_keep(&CraftSheet::default());
    match args.first().map_or("status", String::as_str) {
        "status" => {
            let t = bus.telemetry().clone();
            println!("{} · {}{}", sheet.name, t.activity, if t.commands { "" } else { " · read only" });
            for (k, v, m) in figures(&t) {
                let c = match m {
                    Mark::Plain => "",
                    Mark::Good => "\x1b[32m",
                    Mark::Caution => "\x1b[33m",
                    Mark::Warning => "\x1b[1;31m",
                };
                println!("  {k:<13} {c}{v}\x1b[0m");
            }
        }
        "json" => println!("{}", serde_json::to_string_pretty(bus.telemetry())?),
        "orders" => {
            for o in &sheet.orders {
                let n = o.value.as_ref().map_or_else(String::new, |v| format!(" <{}…{} {}>", v.min, v.max, v.unit));
                println!("  {:<34} {}", format!("{}{n}", o.id), o.says);
            }
        }
        "do" => {
            let Some(id) = args.get(1) else {
                anyhow::bail!("obc-craft do <order> [number] (obc-craft orders lists them)");
            };
            let value = match args.get(2) {
                Some(v) => Some(v.parse::<f64>().map_err(|_| anyhow::anyhow!("\"{v}\" is not a number"))?),
                None => None,
            };
            match bus.order(id, value) {
                Ok(m) => println!("{m}"),
                Err(e) => anyhow::bail!("refused: {e}"),
            }
        }
        "panel" => return crate::panel::run(&args[1..]),
        _ => anyhow::bail!("usage: obc-craft [status] | orders | do <order> [number] | json | panel [port]"),
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use obc_core::{Attitude, Orbit, Position};
    use crate::render_snapshot;
    use crossterm::event::KeyModifiers;

    fn press(a: &mut CraftTuiApp, c: KeyCode) -> bool {
        a.on_key(KeyEvent::new(c, KeyModifiers::NONE))
    }

    #[test]
    fn a_number_is_typed_for_an_order_that_takes_one() {
        let mut a = CraftTuiApp::offline();
        press(&mut a, KeyCode::Down);
        press(&mut a, KeyCode::Enter);
        for c in "270x".chars() {
            press(&mut a, KeyCode::Char(c));
        }
        assert_eq!(a.typing.as_deref(), Some("270"));
        assert!(render_snapshot(&mut a, 100, 30).contains("270_"));
        assert!(!press(&mut a, KeyCode::Esc), "Esc leaves the number, not the console");
        assert!(a.typing.is_none());
        assert!(press(&mut a, KeyCode::Esc));
    }

    #[test]
    fn a_narrow_display_puts_the_orders_under_the_figures() {
        let mut a = CraftTuiApp::offline();
        let at = |s: &str, w: &str| s.lines().position(|l| l.contains(w));
        let wide = render_snapshot(&mut a, 100, 30);
        assert_eq!(at(&wide, "OBC-CRAFT-TUI"), at(&wide, " ORDERS"));
        for (c, r) in [(60, 38), (60, 23)] {
            let s = render_snapshot(&mut a, c, r);
            assert!(at(&s, " ORDERS") > at(&s, "OBC-CRAFT-TUI"), "{s}");
            assert!(s.contains("[q] Quit"), "{s}");
        }
    }

    #[test]
    fn the_shuttle_s_display_cuts_neither_its_figures_nor_its_orders() {
        let mut a = CraftTuiApp::offline();
        a.sheet.orders[0].says = "Abort: back to the launch site".into();
        let t = Telemetry {
            shuttle: Some(Shuttle { fuel_cells_kw: 14.3, reactants_days: 14.3, rcs_fwd_frac: 1.0, oms_dv_mps: 375.0, ..Shuttle::default() }),
            orbit: Some(Orbit { speed_mps: 7700.0, ..Orbit::default() }),
            position: Position { altitude_msl_m: 340_000.0, ..Position::default() },
            attitude: Attitude { heading_deg: 62.0, pitch_deg: -12.3, roll_deg: -123.4 },
            ..Telemetry::default()
        };
        a.bus = AvionicsBus::holding(t);
        let s = render_snapshot(&mut a, 84, 36);
        for w in ["Abort: back to the launch site", "14.3 days of reactants", "ROLL -123.4°", "7.700 km/s in orbit", "RCS FORWARD"] {
            assert!(s.contains(w), "{w}\n{s}");
        }
    }

    #[test]
    fn each_craft_has_its_own_figures() {
        let has = |t: &Telemetry, k: &str| figures(t).iter().any(|f| f.0 == k);
        let mut t = Telemetry { shuttle: Some(Shuttle { phase: "pad".into(), clock_s: Some(-31.0), ..Shuttle::default() }), ..Telemetry::default() };
        assert!(has(&t, "OMS") && !has(&t, "TORQUE"));
        assert!(figures(&t).iter().any(|f| f.1 == "T-00:00:31"));
        t.shuttle = None;
        t.helicopter = Some(Helicopter { torque_1: 1.08, torque_2: Some(0.6), ..Helicopter::default() });
        assert!(has(&t, "TORQUE") && !has(&t, "OMS"));
        assert!(figures(&t).iter().any(|f| f.0 == "TORQUE" && f.2 == Mark::Warning));
        t.helicopter = None;
        t.drone = Some(Drone { cell_v: 3.2, ..Drone::default() });
        assert!(figures(&t).iter().any(|f| f.0 == "PACK" && f.2 == Mark::Warning));
    }
}
