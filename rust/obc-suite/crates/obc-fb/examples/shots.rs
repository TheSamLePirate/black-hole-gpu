//! The craft's pictures drawn off screen from a telemetry file, as raw XRGB8888 (`cargo run --example shots -- in.json out.raw`):
//! what `obc-craft-fb` shows, looked at without starting Linux.
use obc_core::{Framebuffer, Telemetry};
use obc_fb::craft::{Trail, render};
use std::fs;

fn main() -> anyhow::Result<()> {
    let a: Vec<String> = std::env::args().collect();
    let t: Telemetry = serde_json::from_str(&fs::read_to_string(&a[1])?)?;
    let mut fb = Framebuffer::offscreen(512, 512);
    let mut trail = Trail::default();
    if t.shuttle.is_some() {
        for i in 0..60 {
            let k = f64::from(i) / 60.0;
            trail.add(k * k * 3.1, 78.0 * k.powf(0.8));
        }
    }
    render(&mut fb, &t, &mut trail, 10.0, &mut String::new());
    let raw: Vec<u8> = fb.pixels.iter().flat_map(|p| p.to_le_bytes()).collect();
    Ok(fs::write(&a[2], raw)?)
}
