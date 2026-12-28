//! The flown craft's own picture (`obc-craft-fb`): the Shuttle's flight on its speed–height plane with its tanks, a helicopter's
//! torque, rotor and drift, the drone's motors, pack and way home. The other craft: the primary flight display.

use crate::FbRunOpts;
use crate::pfd::render_pfd;
use anyhow::Result;
use obc_core::{AvionicsBus, Drone, Framebuffer, Helicopter, RawKey, RawKeyReader, Shuttle, Telemetry, UnitSys, rgb};
use std::fmt::Write as _;
use std::time::Instant;

const BG: u32 = rgb(4, 10, 16);
const PANEL: u32 = rgb(9, 21, 32);
const EDGE: u32 = rgb(36, 82, 108);
const DIM: u32 = rgb(116, 152, 172);
const WHITE: u32 = rgb(238, 246, 252);
const CYAN: u32 = rgb(98, 230, 255);
const GREEN: u32 = rgb(96, 236, 140);
const AMBER: u32 = rgb(255, 190, 60);
const RED: u32 = rgb(255, 82, 74);

/// The way flown on the Shuttle's plane: (speed [km/s], height [km]), a point a second at most.
#[derive(Default)]
pub struct Trail {
    pts: Vec<(f64, f64)>,
}

impl Trail {
    pub fn add(&mut self, v: f64, h: f64) {
        let far = self.pts.last().is_none_or(|p| (p.0 - v).abs() > 0.03 || (p.1 - h).abs() > 0.4);
        if far {
            if self.pts.len() >= 900 {
                self.pts.remove(0);
            }
            self.pts.push((v, h));
        }
    }
}

fn panel(fb: &mut Framebuffer, (x, y, w, h): (i32, i32, i32, i32), title: &str) {
    fb.fill_rect(x, y, w, h, PANEL);
    fb.stroke_rect(x, y, w, h, EDGE);
    fb.draw_text(x + 8, y + 7, title, DIM, 1);
}

/// A level: its name, its share 0…1, its figure; amber under `low`, red under half of it.
fn level(fb: &mut Framebuffer, (x, y, w): (i32, i32, i32), name: &str, share: f64, figure: &str, low: f64) {
    let c = if share < low * 0.5 {
        RED
    } else if share < low {
        AMBER
    } else {
        GREEN
    };
    fb.draw_text(x, y, name, DIM, 1);
    fb.draw_text(x + w - 6 * figure.len() as i32, y, figure, WHITE, 1);
    fb.fill_rect(x, y + 11, w, 7, BG);
    fb.fill_rect(x, y + 11, (f64::from(w) * share.clamp(0.0, 1.0)).round() as i32, 7, c);
    fb.stroke_rect(x, y + 11, w, 7, EDGE);
}

/// A dial from 225° to −45°: its share of `full` (red past `red`), its name under it, its figure in it.
fn dial(fb: &mut Framebuffer, (cx, cy, r): (i32, i32, i32), name: &str, (v, full, red): (f64, f64, f64), figure: &str) {
    let at = |share: f64, k: f64| {
        let a = (225.0 - 270.0 * share.clamp(0.0, 1.0)).to_radians();
        (cx + (f64::from(r) * k * a.cos()).round() as i32, cy - (f64::from(r) * k * a.sin()).round() as i32)
    };
    let hot = v > red;
    // (pixel by pixel: the limit's thin ring outside, the figure's band inside)
    for dy in -r..=r {
        for dx in -r..=r {
            let k = f64::from(dx * dx + dy * dy).sqrt() / f64::from(r);
            let s = (225.0 - f64::from(-dy).atan2(f64::from(dx)).to_degrees()).rem_euclid(360.0) / 270.0;
            if s > 1.0 {
                continue;
            }
            if (0.94..=1.0).contains(&k) {
                fb.set_px(cx + dx, cy + dy, if s * full > red { RED } else { EDGE });
            } else if (0.76..=0.89).contains(&k) {
                let on = s * full <= v;
                fb.set_px(cx + dx, cy + dy, if !on { PANEL } else if hot { RED } else { GREEN });
            }
        }
    }
    let (p, q) = (at(v / full, 0.30), at(v / full, 0.98));
    fb.line(p.0, p.1, q.0, q.1, WHITE);
    fb.draw_text_centered(cx, cy + r / 3, figure, if hot { RED } else { WHITE }, 2);
    fb.draw_text_centered(cx, cy + r - 4, name, DIM, 1);
}

fn clock(s: f64, out: &mut String) {
    let a = s.abs().round() as u64;
    out.clear();
    let _ = write!(out, "{}{:02}:{:02}:{:02}", if s < 0.0 { "T-" } else { "T+" }, a / 3600, a / 60 % 60, a % 60);
}

fn head(fb: &mut Framebuffer, left: &str, right: &str, c: u32) {
    let w = fb.width as i32;
    fb.fill_rect(0, 0, w, 40, PANEL);
    fb.hline(0, w - 1, 40, EDGE);
    fb.draw_text(12, 13, left, c, 2);
    fb.draw_text(w - 12 - 12 * right.len() as i32, 13, right, WHITE, 2);
}

pub fn render_shuttle(fb: &mut Framebuffer, t: &Telemetry, s: &Shuttle, trail: &Trail, scratch: &mut String) {
    let (w, h) = (fb.width as i32, fb.height as i32);
    fb.clear(BG);
    if let Some(c) = s.clock_s {
        clock(c, scratch);
    } else {
        scratch.clear();
        let _ = write!(scratch, "DAP {}", s.dap.to_uppercase());
    }
    let hot = s.phase == "abort" || s.engines_out > 0.0;
    head(fb, &s.phase.to_uppercase(), scratch, if hot { RED } else { GREEN });

    // the flight's plane: speed across, height up; the way flown
    let (px, py, pw, ph) = (12, 52, w - 24, h * 48 / 100);
    panel(fb, (px, py, pw, ph), "HEIGHT KM / SPEED KM/S");
    let (gx, gy, gw, gh) = (px + 34, py + 24, pw - 46, ph - 46);
    let at = |v: f64, k: f64| {
        (
            gx + (f64::from(gw) * (v / 8.0).clamp(0.0, 1.0)).round() as i32,
            gy + gh - (f64::from(gh) * (k / 130.0).clamp(0.0, 1.0)).round() as i32,
        )
    };
    for k in (0..=120).step_by(20) {
        let y = at(0.0, f64::from(k)).1;
        fb.hline(gx, gx + gw, y, rgb(18, 40, 54));
        scratch.clear();
        let _ = write!(scratch, "{k}");
        fb.draw_text(gx - 22, y - 3, scratch, DIM, 1);
    }
    for v in 0..=8 {
        let x = at(f64::from(v), 0.0).0;
        fb.vline(x, gy, gy + gh, rgb(18, 40, 54));
        scratch.clear();
        let _ = write!(scratch, "{v}");
        fb.draw_text(x - 2, gy + gh + 6, scratch, DIM, 1);
    }
    for p in trail.pts.windows(2) {
        let (a, b) = (at(p[0].0, p[0].1), at(p[1].0, p[1].1));
        fb.line(a.0, a.1, b.0, b.1, CYAN);
    }
    let (v, k) = (shown_speed(t) * 1e-3, t.position.altitude_msl_m * 1e-3);
    let here = at(v, k);
    fb.fill_circle(here.0, here.1, 4, AMBER);
    scratch.clear();
    let _ = write!(scratch, "{k:.1} KM  {v:.2} KM/S  M{:.1}", t.flight.mach);
    fb.draw_text(gx + 8, gy + 6, scratch, WHITE, 1);

    // its tanks, its systems
    let y0 = py + ph + 10;
    let col = (w - 36) / 2;
    panel(fb, (12, y0, col, h - y0 - 12), "PROPELLANT");
    let mut y = y0 + 24;
    let mut f = String::with_capacity(24);
    if s.stage.is_some() {
        let _ = write!(f, "{:.0}%", s.tank_frac * 100.0);
        level(fb, (22, y, col - 20), "EXTERNAL TANK", s.tank_frac, &f, 0.02);
        y += 26;
        f.clear();
        let _ = write!(f, "{:.0}%", s.engine_power_pct);
        level(fb, (22, y, col - 20), "ENGINES", s.engine_power_pct / 109.0, &f, 0.0);
        y += 26;
    }
    for (name, x) in [("OMS LEFT", s.oms_left_frac), ("OMS RIGHT", s.oms_right_frac), ("RCS FORWARD", s.rcs_fwd_frac)] {
        if y > h - 34 {
            break;
        }
        f.clear();
        let _ = write!(f, "{:.0}%", x * 100.0);
        level(fb, (22, y, col - 20), name, x, &f, 0.2);
        y += 26;
    }
    let x1 = 24 + col;
    panel(fb, (x1, y0, col, h - y0 - 12), "SYSTEMS");
    let mut row = y0 + 24;
    let mut line = |fb: &mut Framebuffer, k: &str, v: &str, c: u32| {
        if row < h - 22 {
            fb.draw_text(x1 + 10, row, k, DIM, 1);
            fb.draw_text(x1 + col - 10 - 6 * v.len() as i32, row, v, c, 1);
            row += 15;
        }
    };
    if let Some(st) = &s.stage {
        line(fb, "STAGE", st, WHITE);
    }
    f.clear();
    let _ = write!(f, "{:.0}", s.engines_out);
    line(fb, "ENGINES OUT", &f, if s.engines_out > 0.0 { RED } else { WHITE });
    line(fb, "BAY DOORS", if s.bay_doors_open { "OPEN" } else { "CLOSED" }, WHITE);
    f.clear();
    let _ = write!(f, "{:.1} KW", s.fuel_cells_kw);
    line(fb, "FUEL CELLS", &f, WHITE);
    f.clear();
    let _ = write!(f, "{:.1} DAYS", s.reactants_days);
    line(fb, "REACTANTS", &f, if s.reactants_days < 2.0 { AMBER } else { WHITE });
    f.clear();
    let _ = write!(f, "{:.0}/3", s.hydraulics);
    line(fb, "HYDRAULICS", &f, WHITE);
    line(fb, "COMPUTERS", if s.computers_fly { "FLYING" } else { "NOT FLYING" }, if s.computers_fly { GREEN } else { RED });
    if let Some(p) = &s.plan {
        line(fb, "BY ITSELF", &p.to_uppercase(), GREEN);
    }
}

/// The Shuttle's speed: over the ground in the air, on its orbit out of it.
fn shown_speed(t: &Telemetry) -> f64 {
    if t.position.altitude_msl_m > 120_000.0 {
        t.orbit.as_ref().map_or(t.flight.true_airspeed_mps, |o| o.speed_mps)
    } else {
        t.flight.true_airspeed_mps
    }
}

pub fn render_helicopter(fb: &mut Framebuffer, t: &Telemetry, he: &Helicopter, u: UnitSys, scratch: &mut String) {
    let (w, h) = (fb.width as i32, fb.height as i32);
    fb.clear(BG);
    let right = u.f_spd(t.flight.true_airspeed_mps).to_uppercase();
    head(fb, &format!("MODE {}", he.mode.to_uppercase()), &right, if he.lost.is_some() { RED } else { GREEN });

    let r = w / 7;
    let y = 40 + r + 16;
    let pct = |x: f64| format!("{:.0}%", x * 100.0);
    dial(fb, (w / 6, y, r), "ROTOR", (he.rotor_frac, 1.2, 1.06), &pct(he.rotor_frac));
    dial(fb, (w / 2, y, r), "TORQUE 1", (he.torque_1, 1.2, 1.0), &pct(he.torque_1));
    match he.torque_2 {
        Some(q) => dial(fb, (w * 5 / 6, y, r), "TORQUE 2", (q, 1.2, 1.0), &pct(q)),
        None => dial(fb, (w * 5 / 6, y, r), "FUEL", (t.systems.fuel_frac, 1.0, 9.0), &pct(t.systems.fuel_frac)),
    }

    // the drift over the ground, the nose up: rings of 5 m/s
    let y0 = y + r + 14;
    let side = (h - y0 - 12).min(w / 2);
    panel(fb, (12, y0, side, h - y0 - 12), "DRIFT  RINGS 5 M/S");
    let (cx, cy) = (12 + side / 2, y0 + (h - y0 - 12) / 2 + 6);
    let rr = side / 2 - 18;
    for k in 1..=2 {
        fb.circle(cx, cy, rr * k / 2, EDGE);
    }
    fb.line(cx - rr, cy, cx + rr, cy, rgb(18, 40, 54));
    fb.line(cx, cy - rr, cx, cy + rr, rgb(18, 40, 54));
    let m = he.ahead_mps.hypot(he.right_mps);
    let k = f64::from(rr) / 10.0 * if m > 10.0 { 10.0 / m } else { 1.0 };
    let tip = (cx + (he.right_mps * k).round() as i32, cy - (he.ahead_mps * k).round() as i32);
    for d in -1..=1 {
        fb.line(cx + d, cy, tip.0 + d, tip.1, CYAN);
    }
    fb.fill_circle(tip.0, tip.1, 4, CYAN);
    fb.stroke_rect(cx - 4, cy - 4, 9, 9, AMBER);

    let x1 = 24 + side;
    let pw = w - x1 - 12;
    panel(fb, (x1, y0, pw, h - y0 - 12), "FLIGHT");
    let mut row = y0 + 26;
    let mut line = |fb: &mut Framebuffer, k: &str, v: &str, c: u32| {
        if row < h - 24 {
            fb.draw_text(x1 + 10, row, k, DIM, 1);
            fb.draw_text(x1 + pw - 10 - 6 * v.len() as i32, row, v, c, 1);
            row += 17;
        }
    };
    let ra = he.radio_altitude_m.map_or_else(|| "---".into(), |a| u.f_alt(a).to_uppercase());
    line(fb, "RADIO ALT", &ra, if he.radio_altitude_m.is_some_and(|a| a < 15.0) { AMBER } else { WHITE });
    line(fb, "SEA ALT", &u.f_alt(t.position.altitude_msl_m).to_uppercase(), WHITE);
    line(fb, "CLIMB", &u.f_vs(t.flight.vertical_speed_mps).to_uppercase(), WHITE);
    scratch.clear();
    let _ = write!(scratch, "{:03.0}", t.heading_wrapped());
    line(fb, "HEADING", scratch, WHITE);
    scratch.clear();
    let _ = write!(scratch, "{:.0} KG", he.mass_kg);
    line(fb, "MASS", scratch, WHITE);
    scratch.clear();
    let _ = write!(scratch, "{:.0} KG", t.systems.fuel_kg.unwrap_or(0.0));
    line(fb, "FUEL", scratch, if t.systems.fuel_frac < 0.15 { AMBER } else { WHITE });
    if he.vortex_ring > 0.05 {
        line(fb, "VORTEX RING", &pct(he.vortex_ring), RED);
    }
    if let Some(l) = &he.load {
        line(fb, "LOAD", &l.to_uppercase(), CYAN);
    }
    if let Some(g) = &he.going_to {
        line(fb, "GOING TO", &g.to_uppercase().chars().take(18).collect::<String>(), GREEN);
    }
    if !he.lamps.is_empty() {
        line(fb, "LAMPS", &he.lamps.to_uppercase().chars().take(22).collect::<String>(), AMBER);
    }
}

pub fn render_drone(fb: &mut Framebuffer, t: &Telemetry, d: &Drone, u: UnitSys, scratch: &mut String) {
    let (w, h) = (fb.width as i32, fb.height as i32);
    fb.clear(BG);
    head(
        fb,
        if d.armed { "ARMED" } else { "DISARMED" },
        &d.mode.to_uppercase(),
        if d.armed { AMBER } else { GREEN },
    );
    // the four motors on their arms (Betaflight's order: 1 rear right, 2 front right, 3 rear left, 4 front left)
    let side = w / 2;
    panel(fb, (12, 52, side - 18, side - 18), "MOTORS  RPM");
    let (cx, cy) = (12 + (side - 18) / 2, 52 + (side - 18) / 2 + 6);
    let arm = side / 4;
    let top = [d.motor_1_rpm, d.motor_2_rpm, d.motor_3_rpm, d.motor_4_rpm].into_iter().fold(8000.0_f64, f64::max);
    for (rpm, sx, sy) in [(d.motor_1_rpm, 1, 1), (d.motor_2_rpm, 1, -1), (d.motor_3_rpm, -1, 1), (d.motor_4_rpm, -1, -1)] {
        let (x, y) = (cx + sx * arm, cy + sy * arm);
        fb.line(cx, cy, x, y, EDGE);
        let r = side / 9;
        fb.circle(x, y, r, EDGE);
        fb.fill_circle(x, y, (f64::from(r - 3) * (rpm / top).clamp(0.0, 1.0)).round() as i32, if rpm > 1.0 { GREEN } else { PANEL });
        scratch.clear();
        let _ = write!(scratch, "{rpm:.0}");
        fb.draw_text_centered(x, y - 3, scratch, if rpm > top * 0.5 { BG } else { WHITE }, 1);
    }
    fb.fill_triangle((cx, cy - 9), (cx - 6, cy + 5), (cx + 6, cy + 5), AMBER);

    // home: its way off the nose, how far
    let hx = side + 6;
    panel(fb, (hx, 52, w - hx - 12, side - 18), "HOME");
    let (qx, qy) = (hx + (w - hx - 12) / 2, 52 + (side - 18) / 2 + 2);
    let hr = side / 4;
    fb.circle(qx, qy, hr, EDGE);
    if let (Some(m), Some(b)) = (d.home_m, d.home_bearing_deg) {
        let a = b.to_radians();
        let p = |k: f64, da: f64| {
            (
                qx + (f64::from(hr) * k * (a + da).sin()).round() as i32,
                qy - (f64::from(hr) * k * (a + da).cos()).round() as i32,
            )
        };
        fb.fill_triangle(p(0.9, 0.0), p(0.5, 0.35), p(0.5, -0.35), CYAN);
        fb.draw_text_centered(qx, qy + hr + 12, &u.f_dist(m, 2).to_uppercase(), WHITE, 2);
    } else {
        fb.draw_text_centered(qx, qy - 3, "NO FIX", AMBER, 1);
    }

    // the pack, the flight
    let y0 = 52 + side - 6;
    panel(fb, (12, y0, w - 24, h - y0 - 12), "PACK AND FLIGHT");
    let left = if d.capacity_mah > 0.0 { (1.0 - d.used_mah / d.capacity_mah).clamp(0.0, 1.0) } else { 0.0 };
    scratch.clear();
    let _ = write!(scratch, "{:.1} V  {:.2} V/CELL  {:.0}%", d.battery_v, d.cell_v, left * 100.0);
    level(fb, (24, y0 + 24, w - 48), "BATTERY", left, scratch, 0.3);
    let mut y = y0 + 58;
    let rows = [
        ("OVER HOME", u.f_alt(d.height_over_home_m)),
        ("SPEED", u.f_spd(t.flight.ground_speed_mps)),
        ("CLIMB", u.f_vs(t.flight.vertical_speed_mps)),
        ("PROPELLERS", format!("{:.0}%  {:.0} STRIKES", d.worst_prop * 100.0, d.strikes)),
        ("HEIGHT HOLD", if d.altitude_hold { "ON".into() } else { "OFF".into() }),
        ("CANNOT ARM", d.arming_disabled.clone()),
    ];
    for (k, v) in rows.iter().filter(|r| !r.1.is_empty()) {
        if y > h - 26 {
            break;
        }
        fb.draw_text(24, y, k, DIM, 1);
        let v = v.to_uppercase();
        fb.draw_text(w - 24 - 6 * v.len() as i32, y, &v, if *k == "CANNOT ARM" { AMBER } else { WHITE }, 1);
        y += 16;
    }
}

/// The picture of the craft flown, whichever it is.
pub fn render(fb: &mut Framebuffer, t: &Telemetry, trail: &mut Trail, fps: f64, scratch: &mut String) {
    let u = t.unit_sys();
    if let Some(s) = &t.shuttle {
        trail.add(shown_speed(t) * 1e-3, t.position.altitude_msl_m * 1e-3);
        render_shuttle(fb, t, s, trail, scratch);
    } else if let Some(h) = &t.helicopter {
        render_helicopter(fb, t, h, u, scratch);
    } else if let Some(d) = &t.drone {
        render_drone(fb, t, d, u, scratch);
    } else {
        render_pfd(fb, t, fps, scratch);
    }
}

pub fn run(args: &[String]) -> Result<()> {
    let opts = FbRunOpts::from_args(args);
    let mut fb = Framebuffer::open()?;
    let mut bus = AvionicsBus::new();
    let keys = RawKeyReader::enter();
    let mut scratch = String::with_capacity(128);
    let mut trail = Trail::default();
    let start = Instant::now();
    let (mut frames, mut fps, mut win) = (0u32, 0.0, Instant::now());
    while opts.seconds.is_none_or(|s| start.elapsed().as_secs_f64() < s) {
        let at = Instant::now();
        let t = bus.telemetry().clone();
        render(&mut fb, &t, &mut trail, fps, &mut scratch);
        fb.present()?;
        frames += 1;
        let ew = win.elapsed().as_secs_f64();
        if ew >= 0.5 {
            fps = f64::from(frames) / ew;
            frames = 0;
            win = Instant::now();
        }
        // (the telemetry is written four times a second: ten pictures a second show it, and leave the craft its processor)
        let wait = (100_i32 - at.elapsed().as_millis() as i32).clamp(1, 100);
        if let Some(RawKey::Char('q' | 'Q') | RawKey::Esc | RawKey::CtrlC) = keys.poll(wait) {
            break;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn picture(t: &Telemetry) -> Vec<u32> {
        let mut fb = Framebuffer::offscreen(512, 512);
        render(&mut fb, t, &mut Trail::default(), 10.0, &mut String::new());
        std::mem::take(&mut fb.pixels)
    }

    #[test]
    fn each_craft_has_its_own_picture_and_it_follows_its_figures() {
        let pfd = picture(&Telemetry::default());
        let heli = |q: f64| Telemetry { helicopter: Some(Helicopter { torque_1: q, torque_2: Some(0.5), ..Helicopter::default() }), ..Telemetry::default() };
        let drone = Telemetry { drone: Some(Drone { home_m: Some(120.0), home_bearing_deg: Some(-40.0), ..Drone::default() }), ..Telemetry::default() };
        let shuttle = Telemetry { shuttle: Some(Shuttle { phase: "climb".into(), stage: Some("first".into()), tank_frac: 0.6, ..Shuttle::default() }), ..Telemetry::default() };
        let all = [pfd, picture(&heli(0.6)), picture(&drone), picture(&shuttle)];
        for i in 0..all.len() {
            for j in 0..i {
                assert_ne!(all[i], all[j]);
            }
        }
        // (over the limit: its dial red)
        let red = |p: &[u32]| p.iter().filter(|c| **c == RED).count();
        assert!(red(&picture(&heli(1.1))) > red(&all[1]) + 200);
    }

    #[test]
    fn the_way_flown_is_kept_bounded() {
        let mut t = Trail::default();
        for i in 0..5000 {
            t.add(f64::from(i) * 0.05, 10.0);
        }
        assert_eq!(t.pts.len(), 900);
        t.add(t.pts[899].0, 10.0);
        assert_eq!(t.pts.len(), 900);
    }
}
