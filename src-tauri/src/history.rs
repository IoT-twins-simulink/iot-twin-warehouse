//! 遥测历史库（SQLite）
//!
//! 每一帧 JSON 里的数值字段都会按标准别名归一化（canonical_metric）后落行：
//!   ts / device / zone / metric / value / raw
//! 供右侧曲线、历史统计与 CSV 导出使用。

use rusqlite::{params, Connection};
use serde::Serialize;
use serde_json::Value;
use std::sync::{Mutex, OnceLock};
use tauri::{AppHandle, Manager};

static DB: OnceLock<Mutex<Connection>> = OnceLock::new();

fn db() -> Option<&'static Mutex<Connection>> {
    DB.get()
}

/// 将设备厂商字段别名归一化为标准指标名
pub fn canonical_metric(key: &str) -> &str {
    match key {
        "temp" | "temperature" | "temp_a" | "t" => "temp",
        "cold" | "temp_b" | "cold_temp" => "cold",
        "humidity" | "hum" | "rh" => "humidity",
        "pm25" | "pm2_5" | "pm" => "pm25",
        "co2" | "CO2" => "co2",
        "level" | "liquid" => "level",
        "smoke" | "smk" => "smoke",
        "flame" | "fire" => "flame",
        "gas" | "lpg" | "ch4" => "gas",
        "access_fail" | "rfid_fail" => "access_fail",
        "emergency" | "evacuate" => "emergency",
        other => other,
    }
}

#[derive(Serialize)]
pub struct HistoryPoint {
    pub ts: String,
    pub value: f64,
}

#[derive(Serialize)]
pub struct HistoryRow {
    pub id: i64,
    pub ts: String,
    pub device: String,
    pub zone: String,
    pub metric: String,
    pub value: f64,
}

#[derive(Serialize)]
pub struct HistoryStats {
    pub count: i64,
    pub min: f64,
    pub max: f64,
    pub avg: f64,
}

pub fn init(app: &AppHandle) {
    let dir = match app.path().app_data_dir() {
        Ok(d) => d,
        Err(e) => {
            eprintln!("[IOT] 历史库目录解析失败：{}", e);
            return;
        }
    };
    if let Err(e) = std::fs::create_dir_all(&dir) {
        eprintln!("[IOT] 历史库目录创建失败：{}", e);
        return;
    }
    let path = dir.join("history.db");
    let conn = match Connection::open(&path) {
        Ok(c) => c,
        Err(e) => {
            eprintln!("[IOT] 历史库打开失败：{}", e);
            return;
        }
    };
    let _ = conn.execute_batch(
        "PRAGMA journal_mode=WAL;
         PRAGMA synchronous=NORMAL;
         CREATE TABLE IF NOT EXISTS telemetry (
             id      INTEGER PRIMARY KEY AUTOINCREMENT,
             ts      TEXT NOT NULL,
             device  TEXT,
             zone    TEXT,
             metric  TEXT NOT NULL,
             value   REAL,
             raw     TEXT
         );
         CREATE INDEX IF NOT EXISTS idx_telemetry_metric_ts ON telemetry(metric, ts);
         CREATE INDEX IF NOT EXISTS idx_telemetry_device_ts ON telemetry(device, ts);",
    );
    if DB.set(Mutex::new(conn)).is_ok() {
        println!("[IOT] 历史库就绪：{}", path.display());
    }
}

fn text_of(v: &Value, keys: &[&str]) -> String {
    for k in keys {
        if let Some(s) = v.get(*k).and_then(|x| x.as_str()) {
            if !s.is_empty() {
                return s.to_string();
            }
        }
    }
    String::new()
}

/// 落库一帧 JSON 遥测（只记录数值字段，并归一化指标别名）
pub fn record(text: &str) {
    let Some(db) = db() else { return };
    let Ok(v) = serde_json::from_str::<Value>(text) else { return };
    let Some(obj) = v.as_object() else { return };

    let device = text_of(&v, &["device", "dev", "deviceId", "id"]);
    let zone = text_of(&v, &["zone", "area", "zoneId"]);
    let ts = chrono::Local::now().format("%Y-%m-%d %H:%M:%S%.3f").to_string();

    let mut rows: Vec<(String, f64)> = Vec::new();
    for (k, val) in obj {
        if rows.len() >= 32 {
            break;
        }
        if let Some(n) = val.as_f64() {
            rows.push((canonical_metric(k).to_string(), n));
        }
    }
    if rows.is_empty() {
        return;
    }

    let Ok(conn) = db.lock() else { return };
    let Ok(mut stmt) = conn.prepare_cached(
        "INSERT INTO telemetry (ts, device, zone, metric, value, raw) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
    ) else {
        return;
    };
    for (metric, value) in rows {
        let _ = stmt.execute(params![ts, device, zone, metric, value, text]);
    }
}

/// 某指标最近 N 分钟的曲线（按时间正序）
pub fn query(metric: &str, minutes: u32, limit: u32) -> Vec<HistoryPoint> {
    let Some(db) = db() else { return Vec::new() };
    let Ok(conn) = db.lock() else { return Vec::new() };
    let Ok(mut stmt) = conn.prepare_cached(
        "SELECT ts, value FROM telemetry
         WHERE metric = ?1 AND ts >= datetime('now','localtime', ?2)
         ORDER BY id DESC LIMIT ?3",
    ) else {
        return Vec::new();
    };
    let canon = canonical_metric(metric);
    let window = format!("-{} minutes", minutes.max(1));
    let mut rows: Vec<HistoryPoint> = stmt
        .query_map(params![canon, window, limit.max(1)], |r| {
            Ok(HistoryPoint { ts: r.get(0)?, value: r.get(1)? })
        })
        .map(|it| it.filter_map(|x| x.ok()).collect())
        .unwrap_or_default();
    rows.reverse();
    rows
}

/// 最近若干条明细
pub fn recent(limit: u32) -> Vec<HistoryRow> {
    let Some(db) = db() else { return Vec::new() };
    let Ok(conn) = db.lock() else { return Vec::new() };
    let Ok(mut stmt) = conn.prepare_cached(
        "SELECT id, ts, device, zone, metric, value FROM telemetry ORDER BY id DESC LIMIT ?1",
    ) else {
        return Vec::new();
    };
    stmt.query_map(params![limit.max(1)], |r| {
        Ok(HistoryRow {
            id: r.get(0)?,
            ts: r.get(1)?,
            device: r.get::<_, Option<String>>(2)?.unwrap_or_default(),
            zone: r.get::<_, Option<String>>(3)?.unwrap_or_default(),
            metric: r.get(4)?,
            value: r.get(5)?,
        })
    })
    .map(|it| it.filter_map(|x| x.ok()).collect())
    .unwrap_or_default()
}

/// 统计信息（min / max / avg）
pub fn stats(metric: &str, minutes: u32) -> HistoryStats {
    let empty = HistoryStats { count: 0, min: 0.0, max: 0.0, avg: 0.0 };
    let Some(db) = db() else { return empty };
    let Ok(conn) = db.lock() else { return empty };
    let canon = canonical_metric(metric);
    let window = format!("-{} minutes", minutes.max(1));
    let row = conn.query_row(
        "SELECT COUNT(*), COALESCE(MIN(value),0), COALESCE(MAX(value),0), COALESCE(AVG(value),0)
         FROM telemetry WHERE metric = ?1 AND ts >= datetime('now','localtime', ?2)",
        params![canon, window],
        |r| Ok(HistoryStats { count: r.get(0)?, min: r.get(1)?, max: r.get(2)?, avg: r.get(3)? }),
    );
    row.unwrap_or(empty)
}

fn format_csv_row(ts: &str, device: &str, zone: &str, metric: &str, value: f64) -> String {
    format!("{},{},{},{},{}\r\n", ts, device, zone, metric, value)
}

/// 导出最近 N 分钟为 CSV，返回写入行数
pub fn export_csv(path: &str, minutes: u32) -> Result<usize, String> {
    let Some(db) = db() else { return Err("历史库未初始化".into()) };
    let ext = std::path::Path::new(path)
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_lowercase();
    if ext != "csv" {
        return Err("只允许导出 .csv 文件".into());
    }
    let conn = db.lock().map_err(|e| e.to_string())?;
    let window = format!("-{} minutes", minutes.max(1));
    let mut stmt = conn
        .prepare("SELECT ts, device, zone, metric, value FROM telemetry WHERE ts >= datetime('now','localtime', ?1) ORDER BY id ASC")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(params![window], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, Option<String>>(1)?.unwrap_or_default(),
                r.get::<_, Option<String>>(2)?.unwrap_or_default(),
                r.get::<_, String>(3)?,
                r.get::<_, f64>(4)?,
            ))
        })
        .map_err(|e| e.to_string())?;

    let mut out = String::from("\u{feff}时间,设备,区域,指标,数值\r\n");
    let mut n = 0usize;
    for row in rows.flatten() {
        out.push_str(&format_csv_row(&row.0, &row.1, &row.2, &row.3, row.4));
        n += 1;
    }
    std::fs::write(path, out).map_err(|e| e.to_string())?;
    Ok(n)
}

/// 清空历史（切换数据源时使用）
pub fn clear() {
    let Some(db) = db() else { return };
    if let Ok(conn) = db.lock() {
        let _ = conn.execute("DELETE FROM telemetry", []);
    }
}

#[cfg(test)]
mod tests {
    use super::{canonical_metric, format_csv_row};

    #[test]
    fn normalizes_metric_aliases() {
        assert_eq!(canonical_metric("temperature"), "temp");
        assert_eq!(canonical_metric("temp_a"), "temp");
        assert_eq!(canonical_metric("temp_b"), "cold");
        assert_eq!(canonical_metric("rh"), "humidity");
        assert_eq!(canonical_metric("pm2_5"), "pm25");
        assert_eq!(canonical_metric("CO2"), "co2");
        assert_eq!(canonical_metric("liquid"), "level");
        assert_eq!(canonical_metric("smk"), "smoke");
        assert_eq!(canonical_metric("custom_val"), "custom_val");
    }

    #[test]
    fn formats_csv_row() {
        let row = format_csv_row("2026-12-17 10:00:00.000", "TEMP-A01", "A", "temp", 24.5);
        assert_eq!(row, "2026-12-17 10:00:00.000,TEMP-A01,A,temp,24.5\r\n");
    }
}
