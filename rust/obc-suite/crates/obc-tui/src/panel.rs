//! The player's own panel (`obc-craft panel`): an Arduino, an ESP32, a home cockpit on the serial port the player connected
//! (`/dev/ttyACM0`, src/obc/serial.ts). Ten times a second it is sent the flight in a line; each line it sends is an order of the craft.
//!
//!   to the panel    KERR craft=h145 alt=3400 agl=812 tas=45.2 vs=0.1 hdg=330 pitch=1.2 roll=0.0 g=1.00 mach=0.13 thr=0.52 fuel=0.81
//!                   gear=1 flaps=0.00 ground=0 ap=alt cmd=1
//!   from the panel  do gear_down        do hdg 270
//!   answered        OK …                NO …

use anyhow::{Context, Result};
use obc_core::{AvionicsBus, Telemetry};
use std::fs::OpenOptions;
use std::io::{BufRead, BufReader, Write};
use std::sync::mpsc;
use std::time::Duration;

const PORT: &str = "/dev/ttyACM0";
/// A line of the panel's longer than this is no order.
const LINE_MAX: usize = 80;

/// The flight in one line of plain figures (SI, degrees, fractions), for a microcontroller's `strtok`.
pub fn line(t: &Telemetry) -> String {
    let f = &t.flight;
    let s = &t.systems;
    let on = u8::from;
    let word = |w: &str| if w.is_empty() { "-".to_owned() } else { w.split_whitespace().collect::<Vec<_>>().join("_") };
    format!(
        "KERR craft={} alt={:.0} agl={:.0} tas={:.1} vs={:.1} hdg={:.0} pitch={:.1} roll={:.1} g={:.2} mach={:.2} thr={:.2} fuel={:.2} gear={} flaps={:.2} ground={} ap={} cmd={}\n",
        word(&t.vessel_id),
        t.position.altitude_msl_m,
        t.position.height_over_ground_m,
        f.true_airspeed_mps,
        f.vertical_speed_mps,
        t.attitude.heading_deg,
        t.attitude.pitch_deg,
        t.attitude.roll_deg,
        f.g_load,
        f.mach,
        s.throttle,
        s.fuel_frac,
        on(s.gear > 0.5),
        s.flaps,
        on(f.on_ground),
        word(&s.autopilot),
        on(t.commands),
    )
}

/// An order written by the panel: `do <order> [number]`; nothing else is one.
pub fn order(l: &str) -> Option<(String, Option<f64>)> {
    if l.len() > LINE_MAX {
        return None;
    }
    let mut w = l.split_whitespace();
    if w.next()? != "do" {
        return None;
    }
    let id = w.next()?;
    if !id.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '_') {
        return None;
    }
    let value = match w.next() {
        Some(v) => Some(v.parse::<f64>().ok().filter(|v| v.is_finite())?),
        None => None,
    };
    w.next().is_none().then(|| (id.to_owned(), value))
}

pub fn run(args: &[String]) -> Result<()> {
    let port = args.first().map_or(PORT, String::as_str);
    let mut out = OpenOptions::new()
        .read(true)
        .write(true)
        .open(port)
        .with_context(|| format!("{port}: no panel — connect it from the console's manager, System tab"))?;
    let _ = std::process::Command::new("stty").args(["-F", port, "115200", "raw", "-echo"]).status();
    let from = BufReader::new(out.try_clone()?);
    let (tx, rx) = mpsc::channel::<String>();
    std::thread::spawn(move || {
        for l in from.lines().map_while(Result::ok) {
            if tx.send(l).is_err() {
                break;
            }
        }
    });
    println!("panel on {port}: the flight ten times a second, its orders obeyed (Ctrl+C ends it)");
    let mut bus = AvionicsBus::new();
    loop {
        let text = line(bus.telemetry());
        out.write_all(text.as_bytes()).context("the panel is gone")?;
        loop {
            let l = match rx.try_recv() {
                Ok(l) => l,
                Err(mpsc::TryRecvError::Empty) => break,
                Err(mpsc::TryRecvError::Disconnected) => anyhow::bail!("the panel is gone"),
            };
            let Some((id, value)) = order(l.trim()) else {
                continue;
            };
            let said = match bus.order(&id, value) {
                Ok(m) => format!("OK {}\n", m.replace('\n', " ")),
                Err(e) => format!("NO {}\n", e.replace('\n', " ")),
            };
            print!("{id}: {said}");
            out.write_all(said.as_bytes()).context("the panel is gone")?;
        }
        std::thread::sleep(Duration::from_millis(100));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_flight_is_one_line_a_figure_a_word() {
        let mut t = Telemetry { vessel_id: "h145".into(), commands: true, ..Telemetry::default() };
        t.position.altitude_msl_m = 3400.4;
        t.systems.autopilot = "HDG ALT".into();
        let l = line(&t);
        assert!(l.starts_with("KERR craft=h145 alt=3400 ") && l.ends_with(" ap=HDG_ALT cmd=1\n"), "{l}");
        assert_eq!(l.matches('\n').count(), 1);
        assert!(l.trim().split(' ').skip(1).all(|w| w.split('=').count() == 2), "{l}");
        assert!(l.len() < 250, "{}", l.len());
    }

    #[test]
    fn an_order_is_a_name_and_one_number_at_most() {
        assert_eq!(order("do gear_down"), Some(("gear_down".into(), None)));
        assert_eq!(order("do hdg 270"), Some(("hdg".into(), Some(270.0))));
        let long = format!("do {}", "a".repeat(LINE_MAX));
        for l in ["", "do", "gear_down", "do hdg east", "do hdg nan", "do hdg 1 2", "do ../x", "do Gear;rm", &long] {
            assert_eq!(order(l), None, "{l}");
        }
    }
}
