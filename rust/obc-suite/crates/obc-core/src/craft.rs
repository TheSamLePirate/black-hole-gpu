//! The flown craft as the host describes it (`/obc/craft.json`, `src/obc/craft.ts`): its name, its orders; and the traffic about it.

use crate::bus::AvionicsBus;
use serde::Deserialize;
use serde_json::{Value, json};
use std::fs;

pub const CRAFT_PATH: &str = "/obc/craft.json";

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct OrderValue {
    pub min: f64,
    pub max: f64,
    pub unit: String,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct Order {
    pub id: String,
    pub says: String,
    /// The number it takes, with its bounds; `None`: it takes none.
    pub value: Option<OrderValue>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct CraftSheet {
    pub vessel: String,
    pub name: String,
    pub orders: Vec<Order>,
}

/// One aircraft about the craft (the game's `traffic` tool).
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Track {
    pub id: String,
    pub brg_deg: f64,
    pub dist_km: f64,
    pub alt_m: f64,
    pub hostile: bool,
}

/// The tracks of a `traffic list` answer: `{ count, nearest: [{ name, bearingDeg, distM, altM, iff }] }`.
#[must_use]
pub fn parse_tracks(v: &Value) -> Vec<Track> {
    let num = |x: &Value, k: &str| x.get(k).and_then(Value::as_f64).unwrap_or(0.0);
    v.get("nearest").and_then(Value::as_array).map_or_else(Vec::new, |list| {
        list.iter()
            .map(|x| Track {
                id: x.get("name").and_then(Value::as_str).unwrap_or("TRK").to_string(),
                brg_deg: num(x, "bearingDeg"),
                dist_km: num(x, "distM") * 1e-3,
                alt_m: num(x, "altM"),
                hostile: x.get("iff").and_then(Value::as_str) == Some("hostile"),
            })
            .collect()
    })
}

impl CraftSheet {
    /// The sheet of the craft flown now, or `prev` while the host writes it.
    #[must_use]
    pub fn read_or_keep(prev: &Self) -> Self {
        fs::read_to_string(CRAFT_PATH)
            .ok()
            .and_then(|s| serde_json::from_str(s.trim()).ok())
            .unwrap_or_else(|| prev.clone())
    }
}

impl AvionicsBus {
    /// One of the craft's own orders, with its number when it takes one: what the game answers.
    ///
    /// # Errors
    /// Why it was refused: no such order on this craft, a number out of bounds, the pilot has the controls.
    pub fn order(&self, id: &str, value: Option<f64>) -> Result<String, String> {
        let mut req = json!({ "op": "order", "name": id });
        if let Some(v) = value {
            req["value"] = json!(v);
        }
        let v = self.rpc_result(req, 8000)?;
        Ok(v.as_str().map_or_else(|| v.to_string(), str::to_string))
    }

    /// The nearest aircraft, at most `n`.
    #[must_use]
    pub fn tracks(&self, n: u32) -> Vec<Track> {
        self.tars_tool("traffic", &json!({ "action": "list", "n": n }))
            .map_or_else(Vec::new, |v| parse_tracks(&v))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_traffic_as_the_game_says_it() {
        let v = json!({ "count": 2, "nearest": [
            { "name": "AFR63PD", "bearingDeg": 239, "distM": 8900, "altM": 207, "iff": "friend" },
            { "name": "BANDIT 1", "bearingDeg": 10, "distM": 42000, "altM": 6100, "iff": "hostile" } ] });
        let t = parse_tracks(&v);
        assert_eq!(t.len(), 2);
        assert_eq!(t[0].id, "AFR63PD");
        assert!((t[0].dist_km - 8.9).abs() < 1e-9 && (t[0].brg_deg - 239.0).abs() < 1e-9);
        assert!(!t[0].hostile && t[1].hostile);
        // (the field names of before: nothing read)
        assert!(parse_tracks(&json!({ "aircraft": [{ "callsign": "X" }] })).is_empty());
    }

    #[test]
    fn reads_a_craft_sheet() {
        let s: CraftSheet = serde_json::from_str(
            r#"{"vessel":"h145","name":"H145","block":"helicopter","orders":[{"id":"hdg","says":"Hold a heading","value":{"min":0,"max":360,"unit":"deg"}},{"id":"land","says":"Land here"}]}"#,
        )
        .unwrap();
        assert_eq!(s.orders.len(), 2);
        assert_eq!(s.orders[0].value.as_ref().unwrap().unit, "deg");
        assert!(s.orders[1].value.is_none());
    }
}
