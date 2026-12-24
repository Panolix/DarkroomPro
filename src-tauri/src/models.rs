use rust_decimal::Decimal;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct Film {
    pub name: String,
    #[serde(default)]
    pub manufacturer: String,
    #[serde(default)]
    pub iso: u32,
    #[serde(rename = "type")]
    pub film_type: FilmType,
    #[serde(default)]
    pub process: String,
    pub year_released: Option<u32>,
    #[serde(default)]
    pub current_production: bool,
    pub price_35mm_usd: Option<Decimal>,
    #[serde(default)]
    pub alternative_names: Vec<String>,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub grain: String,
    #[serde(default)]
    pub contrast: String,
    #[serde(default)]
    pub iso_note: Option<String>,
    #[serde(default)]
    pub process_note: Option<String>,
    /// Cross-processing gate policy (e.g. Kodak VISION3 in C-41 chemistry).
    #[serde(default)]
    pub cross_process: Option<serde_json::Value>,
    pub push_restriction: Option<String>,
    pub push_restriction_url: Option<String>,
    #[serde(default)]
    pub best_uses: Vec<String>,
    #[serde(default)]
    pub developers: HashMap<String, DeveloperData>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DilutionInfo {
    pub ratio: String,
    pub description: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct Developer {
    pub name: String,
    pub manufacturer: String,
    #[serde(rename = "type")]
    pub developer_type: String,
    #[serde(default)]
    pub film_types: Vec<String>,
    #[serde(default)]
    pub year_introduced: Option<u32>,
    #[serde(default)]
    pub current_production: bool,
    #[serde(default)]
    pub price_per_liter_usd: Option<Decimal>,
    #[serde(default)]
    pub capacity_rolls_per_liter: Option<u32>,
    #[serde(default)]
    pub alternative_names: Vec<String>,
    pub description: String,
    pub characteristics: String,
    #[serde(default)]
    pub mixing_ratio: String,
    #[serde(default)]
    pub stock_life_months: Option<u32>,
    #[serde(default)]
    pub working_life_hours: Option<u32>,
    #[serde(default)]
    pub dilutions: HashMap<String, DilutionInfo>,
    #[serde(default)]
    pub best_for: Vec<String>,
    #[serde(default)]
    pub safety_notes: Option<String>,
    #[serde(default)]
    pub temperature_compensation: HashMap<String, Decimal>,
    #[serde(default)]
    pub temperature_compensation_source: Option<String>,
    /// Per-batch roll compensation, kept as raw JSON so the UI can read the
    /// manufacturer-published rule without duplicating the schema in Rust.
    #[serde(default)]
    pub roll_compensation: Option<serde_json::Value>,
    /// Exact manufacturer temperature/stop table (for example CineStill CS41).
    #[serde(default)]
    pub exact_schedule: Option<serde_json::Value>,
    #[serde(default)]
    pub allowed_push_temperatures_c: Vec<Decimal>,
    #[serde(default)]
    pub one_shot_temperatures_c: Vec<Decimal>,
    #[serde(default)]
    pub temperature_shift_stops: Option<serde_json::Value>,
    pub push_pull_sheet: Option<serde_json::Value>,
    #[serde(default)]
    pub agitation_adjustment: Option<serde_json::Value>,
    #[serde(default)]
    pub kit_mixing: Option<serde_json::Value>,
    // Preserve the UI's structured kit instructions in the load_database response.
    pub process_steps: Option<serde_json::Value>,
    pub volume_rules: Option<serde_json::Value>,
    pub default_volume_ml: Option<u32>,
    pub minimum_concentrate: Option<serde_json::Value>,
    pub shelf_life: Option<serde_json::Value>,
    /// Human-readable capacity wording when a single number would mislead
    /// (e.g. one-shot yield vs reused roll count).
    #[serde(default)]
    pub capacity_note: Option<String>,
    /// Method/push combinations withheld by the source (e.g. E100 rotary Push 1).
    #[serde(default)]
    pub method_restrictions: Option<serde_json::Value>,
    /// Simultaneous-load / film-format kit use tables (e.g. Tetenal E-6 p.5).
    #[serde(default)]
    pub load_rules: Option<serde_json::Value>,
    /// Kit edition selector rules (e.g. Bellini KITC41/1 editions).
    #[serde(default)]
    pub edition_rules: Option<serde_json::Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct DeveloperData {
    #[serde(default)]
    pub dilution: Option<String>,
    pub time_minutes: Option<Decimal>,
    pub time: Option<Decimal>,
    #[serde(default)]
    pub temperature_c: Option<Decimal>,
    #[serde(default)]
    pub agitation_initial_seconds: u32,
    #[serde(default)]
    pub agitation_interval_seconds: u32,
    #[serde(default)]
    pub agitation_frequency_minutes: f64,

    // Push/Pull times for B&W
    pub push_1_stop_minutes: Option<Decimal>,
    pub push_2_stop_minutes: Option<Decimal>,
    pub push_3_stop_minutes: Option<Decimal>,
    pub pull_1_stop_minutes: Option<Decimal>,
    pub pull_2_stop_minutes: Option<Decimal>,

    // Color negative specific
    pub developer_time_minutes: Option<Decimal>,
    pub push_1_stop_dev_time: Option<Decimal>,
    pub push_2_stop_dev_time: Option<Decimal>,
    #[serde(default)]
    pub push_3_stop_dev_time: Option<Decimal>,
    pub pull_1_stop_dev_time: Option<Decimal>,
    #[serde(default)]
    pub pull_2_stop_dev_time: Option<Decimal>,

    // Slide film specific
    pub first_dev_time_minutes: Option<Decimal>,
    pub push_1_stop_first_dev_time: Option<Decimal>,
    pub push_2_stop_first_dev_time: Option<Decimal>,
    #[serde(default)]
    pub push_3_stop_first_dev_time: Option<Decimal>,
    pub pull_1_stop_first_dev_time: Option<Decimal>,
    #[serde(default)]
    pub pull_2_stop_first_dev_time: Option<Decimal>,

    // Multi-bath process steps
    #[serde(default)]
    pub reversal_time_minutes: Option<Decimal>,
    #[serde(default)]
    pub reversal_temp_c: Option<Decimal>,
    #[serde(default)]
    pub color_dev_time_minutes: Option<Decimal>,
    #[serde(default)]
    pub color_dev_temp_c: Option<Decimal>,
    #[serde(default)]
    pub bleach_time_minutes: Option<Decimal>,
    #[serde(default)]
    pub bleach_temp_c: Option<Decimal>,
    #[serde(default)]
    pub blix_time_minutes: Option<Decimal>,
    #[serde(default)]
    pub blix_temp_c: Option<Decimal>,
    #[serde(default)]
    pub fixer_time_minutes: Option<Decimal>,
    #[serde(default)]
    pub fixer_temp_c: Option<Decimal>,
    #[serde(default)]
    pub stabilizer_time_minutes: Option<Decimal>,
    #[serde(default)]
    pub stabilizer_temp_c: Option<Decimal>,

    // Kit process temperatures
    #[serde(default)]
    pub developer_temp_c: Option<Decimal>,
    #[serde(default)]
    pub first_dev_temp_c: Option<Decimal>,
    #[serde(default)]
    pub temperature_tolerance_c: Option<Decimal>,
    #[serde(default)]
    pub special_notes: Option<String>,

    // Recipe-level exact schedule (e.g. Kodak F-4017/F-4016/F-4043/F-4001)
    #[serde(default)]
    pub exact_schedule: Option<serde_json::Value>,

    // Data provenance
    #[serde(default)]
    pub source: Option<String>,
    #[serde(default)]
    pub source_url: Option<String>,
    #[serde(default)]
    pub verified_date: Option<String>,

    // Additional fields
    pub dilution_ratio: Option<String>,
    pub ei_caveat: Option<String>,
    pub roll_compensation: Option<serde_json::Value>,
    /// Withheld legacy community rows (unverified / not recommended) kept only
    /// to show why no calculation is available.
    #[serde(default)]
    pub withheld: Option<serde_json::Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum FilmType {
    #[default]
    BlackWhite,
    ColorNegative,
    Slide,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Database {
    pub films: HashMap<String, Film>,
    pub developers: HashMap<String, Developer>,
    pub temperature_compensation: HashMap<String, Decimal>,
    #[serde(default)]
    pub processes: serde_json::Value,
    #[serde(default)]
    pub agitation_patterns: serde_json::Value,
    #[serde(default)]
    pub calculation_formulas: serde_json::Value,
    pub metadata: DatabaseMetadata,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DatabaseMetadata {
    pub version: String,
    pub last_updated: String,
    pub film_count: u32,
    pub developer_count: u32,
    pub total_combinations: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CalculationRequest {
    pub film_key: String,
    pub developer_key: String,
    pub temperature: Decimal,
    pub push_pull: i32,
    #[serde(default)]
    pub rotary: bool,
    /// Declared stock generation/backing for films with a cross_process policy.
    #[serde(default)]
    pub film_generation: Option<String>,
    /// Explicit user confirmation for cross-processing in non-native chemistry.
    #[serde(default)]
    pub cross_process_opt_in: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProcessStep {
    pub name: String,
    #[serde(default)]
    pub kind: String,
    #[serde(default)]
    pub time_minutes: Option<Decimal>,
    #[serde(default)]
    pub temperature_c: Option<Decimal>,
    #[serde(default)]
    pub note: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CalculationResult {
    pub time_minutes: Decimal,
    pub time_formatted: String,
    pub temperature: Decimal,
    pub push_pull: i32,
    pub film_type: FilmType,
    pub film_name: String,
    pub developer_name: String,
    pub notes: Vec<String>,
    #[serde(default)]
    pub steps: Vec<ProcessStep>,
    #[serde(default)]
    pub basis: Option<String>,
    #[serde(default)]
    pub source: Option<String>,
    #[serde(default)]
    pub warning: Option<String>,
    #[serde(default)]
    pub has_method_schedule: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExportData {
    pub calculation: CalculationResult,
    pub timestamp: String,
    pub format: ExportFormat,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ExportFormat {
    Pdf,
    Csv,
    Json,
}
